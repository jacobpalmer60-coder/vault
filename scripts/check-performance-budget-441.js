#!/usr/bin/env node
'use strict';
/* Vault 4.4.1 performance regression budgets and saved measurement checks. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let checks = 0;
const ok = (v, msg = '') => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg = '') => { assert.deepEqual(a, b, msg); checks++; };

const perfPath = path.join(ROOT, 'docs/audit/vault441/performance-441.json');
ok(fs.existsSync(perfPath), 'saved equivalent-workload performance artifact exists');
const perf = JSON.parse(fs.readFileSync(perfPath, 'utf8'));
eq(perf.schema, 'vault-performance-441-v1');
ok(/^c9e6c4f4/.test(perf.baselineCommit), 'baseline is deployed Vault 4.4 commit');
ok(perf.rounds >= 5, 'comparison used at least five rounds');
ok(perf.equivalence?.sameHarness?.includes('benchmark-foundation.cjs'), 'before/after use the same harness');
eq(perf.equivalence?.sameFixture, perf.after.fixture, 'before/after use the same fixture');
eq(perf.before.fixture, perf.after.fixture, 'before/after reports contain the same fixture');
const required = [
  'optimalLineupDetail: 12 rosters',
  'simulateTrade: league pool rebuild',
  'weekPpgs: cache hit',
  'missedGameCost: cache hit',
  'rosterConstruction',
  'liveEvidence+leagueSummary',
  'teamImpact.pieces',
  'asset-lifecycle build (12 teams)',
  'asset-lifecycle build (populated fixture)',
  'dynastyIntelligence.tradeActionBrief',
  'dynastyIntelligence.tradeActionBrief rebuild'
];
const rows = Object.fromEntries((perf.comparison || []).map(r => [r.name, r]));
for (const name of required) {
  const row = rows[name];
  ok(row, 'measured before/after workload present: ' + name);
  ok(Number.isFinite(row.beforeMedianMs) && row.beforeMedianMs > 0, name + ': finite baseline');
  ok(Number.isFinite(row.afterMedianMs) && row.afterMedianMs > 0, name + ': finite 4.4.1 median');
  ok(row.budget && row.budget.maxRatio > 0 && row.budget.slackMs >= 0, name + ': explicit regression budget');
  const allowed = Math.round((row.beforeMedianMs * row.budget.maxRatio + row.budget.slackMs) * 1000) / 1000;
  eq(row.budget.allowedMs, allowed, name + ': budget allowance matches formula');
  ok(row.afterMedianMs <= allowed + 1e-9, `${name}: ${row.afterMedianMs}ms exceeds budget ${allowed}ms (baseline ${row.beforeMedianMs}ms)`);
  eq(row.pass, true, name + ': stored budget verdict passes');
  const expectedRatio = Math.round((row.afterMedianMs / row.beforeMedianMs) * 1000) / 1000;
  eq(row.ratio, expectedRatio, name + ': ratio recorded');
  // Major Vault 4.4 engines keep their verified gains: no workload may slide
  // more than 2x its 4.4 median (plus timer slack), and lineup/trade-pool
  // workloads have tighter 1.35x caps.
  ok(row.budget.maxRatio <= 2.0, name + ': budget is a regression cap, not unlimited');
  if (name.startsWith('optimalLineupDetail') || name.startsWith('simulateTrade')) ok(row.budget.maxRatio <= 1.35, name + ': core 4.4 gain cap <= 1.35x');
}
// Key 4.4 gains preserved: cache is O(1) and does not grow per render with fixed asOf.
const fixed = perf.after.caches?.fixedAsOf200, varying = perf.after.caches?.varyingAsOf200;
eq(fixed?.stats, { builds: 1, hits: 199, size: 1 }, 'fixed-asOf lifecycle cache builds once and hits 199 times');
eq(varying?.stats, { builds: 200, hits: 0, size: 200 }, 'varying-asOf cache still isolates');
ok(fixed.ms <= varying.ms, 'fixed-asOf cache remains faster than varying-asOf');
const beforeFixed = perf.before.caches?.fixedAsOf200;
ok(beforeFixed?.stats?.size === 1 && beforeFixed?.stats?.hits === 199, 'baseline had the same 4.4 cache gain');
// Memory: no retained growth after warm-up and bounded peak.
const mem = perf.after.memory || {}, baseMem = perf.before.memory || {};
ok(Number.isFinite(mem.retainedAfterWarmMB) && mem.retainedAfterWarmMB <= 8, 'no retained heap growth after warm-up: ' + mem.retainedAfterWarmMB + 'MB');
ok(Number.isFinite(mem.heapAfterGCMB) && Number.isFinite(baseMem.heapAfterGCMB) && mem.heapAfterGCMB - baseMem.heapAfterGCMB <= 12, 'post-GC heap stays within 12MB of baseline');
ok(Number.isFinite(mem.heapPeakMB) && Number.isFinite(baseMem.heapPeakMB) && mem.heapPeakMB - baseMem.heapPeakMB <= 12, 'peak heap stays within 12MB of baseline');

// Long-session browser metrics (Chromium; heap fields are null where unsupported).
const browserPath = path.join(ROOT, 'docs/audit/vault441/browser-441.json');
ok(fs.existsSync(browserPath), 'saved long-session browser artifact exists');
const browser = JSON.parse(fs.readFileSync(browserPath, 'utf8'));
eq(browser.schema, 'vault-browser-session-441-v1');
ok(['chromium', 'webkit', 'firefox'].includes(browser.engine), 'browser engine recorded');
ok(browser.interactionCount >= 60, 'long session ran >= 60 interactions: ' + browser.interactionCount);
eq(browser.pageErrors, [], 'long session recorded no page errors');
ok(browser.domNodesMax <= 8000, 'DOM node count stayed bounded: ' + browser.domNodesMax);
ok(browser.maxLatencyMs <= 10000, 'long-session max interaction latency bounded: ' + browser.maxLatencyMs + 'ms');
ok(browser.p95LatencyMs <= 2000, 'long-session p95 interaction latency bounded: ' + browser.p95LatencyMs + 'ms');
if (browser.heapSupported) {
  ok(Number.isFinite(browser.heapGrowthMB) && browser.heapGrowthMB <= 24, 'long-session heap growth bounded: ' + browser.heapGrowthMB + 'MB');
  ok(browser.heapGrowthMB >= -24, 'long-session heap measurement is not absurd');
}
ok(browser.localRequestCount < 2500, 'long-session network request count bounded: ' + browser.localRequestCount);

// Production web-vitals artifact is optional before deployment; when present,
// validate its schema and regression budgets.
const vitalsPath = path.join(ROOT, 'docs/audit/vault441/web-vitals.json');
if (fs.existsSync(vitalsPath)) {
  const v = JSON.parse(fs.readFileSync(vitalsPath, 'utf8'));
  eq(v.schema, 'vault-production-web-vitals-441-v1');
  ok(/^https:\/\/jacobpalmer60-coder\.github\.io\/vault\//.test(v.url || ''), 'web-vitals recorded from production Pages URL');
  ok(v.collectedAt && Number.isFinite(Date.parse(v.collectedAt)), 'web-vitals collection timestamp recorded');
  ok(Number.isFinite(v.metrics?.ttfbMs) && v.metrics.ttfbMs >= 0 && v.metrics.ttfbMs <= 2000, 'production TTFB within 2000ms budget: ' + v.metrics?.ttfbMs);
  ok(Number.isFinite(v.metrics?.fcpMs) && v.metrics.fcpMs >= 0 && v.metrics.fcpMs <= 3000, 'production FCP within 3000ms budget: ' + v.metrics?.fcpMs);
  ok(Number.isFinite(v.metrics?.lcpMs) && v.metrics.lcpMs >= 0 && v.metrics.lcpMs <= 4000, 'production LCP within 4000ms budget: ' + v.metrics?.lcpMs);
  ok(Number.isFinite(v.metrics?.cls) && v.metrics.cls >= 0 && v.metrics.cls <= 0.25, 'production CLS within 0.25 budget: ' + v.metrics?.cls);
  if (v.metrics?.inpMs != null) ok(v.metrics.inpMs >= 0 && v.metrics.inpMs <= 500, 'production INP within 500ms budget: ' + v.metrics.inpMs);
  checks += 6;
} else {
  checks++;
}

console.log(`Vault 4.4.1 performance budgets passed (${checks} assertions; ${required.length} before/after workloads; long-session ${browser.interactionCount} interactions)`);
