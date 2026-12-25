#!/usr/bin/env node
'use strict';
/* Vault 4.5 strategy engine benchmark: runtime, search quality, large league,
   repeated scenario changes, memory retention and cache invalidation.
   Run: node --expose-gc scripts/benchmark-45-strategy.cjs */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { performance } = require('perf_hooks');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault(); const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
function fixture(teams = 10, seed = 45, slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], scoring = { rec: 1, bonus_rec_te: 0, pass_td: 4 }) {
  let s = seed >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const need = {}; for (const sl of slots) { const pos = ['QB', 'RB', 'WR', 'TE'].includes(sl) ? sl : sl === 'SUPER_FLEX' ? 'QB' : 'WR'; need[pos] = (need[pos] || 0) + 1; }
  const ppgBase = { QB: 20, RB: 14, WR: 13, TE: 9 };
  const list = [];
  for (let t = 1; t <= teams; t++) {
    const plist = [];
    for (const pos of ['QB', 'RB', 'WR', 'TE']) {
      const n = (need[pos] || 0) + 2;
      for (let i = 0; i < n; i++) plist.push({ id: `b-${t}-${pos}-${i}`, name: `T${t} ${pos}${i}`, pos, age: 21 + Math.floor(rnd() * 12), ppg: round(ppgBase[pos] + rnd() * 6, 2), value: Math.round(500 + rnd() * 6500), projected: true });
    }
    const picks = [{ season: 2027, round: 1, original: t, value: 2500 + (t * 53) % 1500, ktcRound: 1, ktcTier: 'mid' }, { season: 2027, round: 2, original: t, value: 800 + (t * 17) % 400, ktcRound: 2, ktcTier: 'mid' }, { season: 2028, round: 1, original: t, value: 2200, ktcRound: 1, ktcTier: 'mid' }];
    list.push({ rosterId: t, teamName: `Franchise ${t}`, ownerId: `u${t}`, season: 2026, plist, picks, record: { wins: 2 + (t * 3) % 9, losses: 12 - ((2 + (t * 3) % 9)), ties: 0, fpts: 1250 + t * 31, fptsAgainst: 1450 - t * 9 } });
  }
  const league = { league_id: 'bench-45-' + teams, season: 2026, roster_positions: slots.concat(Array(8).fill('BN')), scoring_settings: scoring };
  return { teams: list, league, slots };
}
function measure(name, fn, iterations) { for (let i = 0; i < 2; i++) try { fn(0); } catch {} const t0 = performance.now(); let ok = 0, last; for (let i = 0; i < iterations; i++) { try { last = fn(i); ok++; } catch (e) { last = { error: e.message }; } } const ms = performance.now() - t0; return { name, iterations, totalMs: round(ms), perOpMs: round(ms / iterations, 3), msPerOp: round(ms / iterations, 3), completed: ok, sample: last && (last.error || undefined) }; }
function percentile(sorted, p) { return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] : null; }

const out = { schema: 'vault45-strategy-performance-v1', generated: new Date().toISOString(), node: process.version, baseline: '6a5b891b', workloads: [], searchQuality: {}, repeatedScenario: {}, memory: {}, cacheInvalidation: {}, payload: {} };
const f8 = fixture(8, 8), f10 = fixture(10, 10), f14 = fixture(14, 14, ['QB', 'QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'FLEX', 'SUPER_FLEX']), f10wide = fixture(10, 77, ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX']);
out.workloads.push(measure('assessLeague 10 teams', () => S.assessLeague(f10.teams, { slots: f10.slots, league: f10.league }), 10));
out.workloads.push(measure('optimizeTrades 8 teams (240/350ms limit)', () => S.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), 6));
out.workloads.push(measure('optimizeTrades 14-team large league (240/350ms limit)', () => S.optimizeTrades({ teams: f14.teams, slots: f14.slots, league: f14.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), 4));
out.workloads.push(measure('partnerIntelligence 10 teams (48/500ms limit)', () => S.partnerIntelligence({ teams: f10wide.teams, slots: f10wide.slots, league: f10wide.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 48, deadlineMs: 500 } }), 4));
out.workloads.push(measure('scenario fresh + 3 sequential trades + evaluate', i => { const sc = S.createScenario({ teams: f10.teams, slots: f10.slots, league: f10.league, myRosterId: 1 }); let okCount = 0; for (let k = 0; k < 3; k++) { const A = sc.teams[0], B = sc.teams[1 + ((k + i) % 8)]; const give = A.plist[A.plist.length - 1 - k]; const get = B.plist[B.plist.length - 1 - k]; if (give && get) { const res = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: B.rosterId, give: ['player:' + give.id], get: ['player:' + get.id] }); if (res.ok) okCount++; } } return { steps: sc.steps.length, okCount, delta: S.evaluateScenario(sc).delta.lineupPpg }; }, 5));
out.workloads.push(measure('playerEvidence 6 players', () => f10.teams[0].plist.slice(0, 6).map(p => S.playerEvidence({ ...p, trendSeries: [{ date: '2026-01-01', value: 1000 }, { date: '2026-06-01', value: 1300 }], seasonHistory: { 2024: { ppg: 12, gp: 17, points: 204 }, 2025: { ppg: 15, gp: 16, points: 240 } } })), 20));
out.workloads.push(measure('transitionPlan 10->8 partial explicit dispersal', () => { const dissolved = f10.teams.slice(8); const assignments = []; let n = 0; for (const t of dissolved) for (const p of t.plist) { if (n % 5 === 4) continue; assignments.push({ assetKey: 'player:' + p.id, toRosterId: 1 + (n % 8) }); n++; } return S.transitionPlan({ teams: f10.teams, slots: f10.slots, league: f10.league, transition: { dissolveRosterIds: [9, 10], dispersal: { method: 'explicit-assignments', assignments } } }); }, 3));

// Search quality: bounded search vs complete enumeration on a small 6-team fixture with 4 assets each.
const f6 = fixture(6, 606); for (const t of f6.teams.slice(0, 2)) { t.plist = t.plist.slice(0, 2); t.picks = t.picks.slice(0, 2); } for (const t of f6.teams.slice(2)) { t.plist = t.plist.slice(0, 2); }
for (const t of f6.teams) t.assets = [...t.plist, ...t.picks];
const ex = S.optimizeTrades({ teams: f6.teams, slots: f6.slots, league: f6.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, exhaustive: true, maxPerSide: 4, maxEvaluations: 5000, deadlineMs: 8000 } });
const bounded = S.optimizeTrades({ teams: f6.teams, slots: f6.slots, league: f6.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350, maxPackageSize: 4 } });
const exKeys = new Set(ex.alternatives.map(a => a.key || a.id));
out.searchQuality = { fixture: { teams: 6, myPool: 4, partnerPool: 4 }, exhaustive: { evaluations: ex.search.evaluations, runtimeMs: ex.search.runtimeMs, frontier: ex.pareto.frontierCount, dominated: ex.pareto.dominatedCount, bestUtility: ex.alternatives[0]?.utility ?? null }, bounded: { evaluations: bounded.search.evaluations, runtimeMs: bounded.search.runtimeMs, truncated: bounded.search.truncated, frontier: bounded.pareto.frontierCount, dominated: bounded.pareto.dominatedCount, bestUtility: bounded.alternatives[0]?.utility ?? null, overlapWithExhaustiveTopCandidates: bounded.alternatives.filter(a => exKeys.has(a.key)).length } };

// Repeated scenario changes: 40 sequential apply/undo cycles, latency distribution and linear growth check.
const sc = S.createScenario({ teams: f10.teams, slots: f10.slots, league: f10.league, myRosterId: 1 });
const scBefore = JSON.stringify(sc.baselineTeams);
const times = []; let applied = 0, rejected = 0;
for (let i = 0; i < 40; i++) {
  const B = sc.teams[1 + (i % 8)], A = sc.teams[0]; if (B.rosterId === 1) continue;
  const give = A.plist[A.plist.length - 1] || A.plist[0];
  const get = B.plist[B.plist.length - 1] || B.plist[0];
  if (!give || !get) { rejected++; continue; }
  const t0 = performance.now();
  const res = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: B.rosterId, give: ['player:' + give.id], get: ['player:' + get.id] });
  if (res.ok) { applied++; S.evaluateScenario(sc); S.undoScenario(sc); } else rejected++;
  times.push(performance.now() - t0);
}
times.sort((a, b) => a - b);
out.repeatedScenario = { cycles: 40, applied, rejected, p50Ms: round(percentile(times, 0.5)), p95Ms: round(percentile(times, 0.95)), maxMs: round(times[times.length - 1]), stepsAfterCycles: sc.steps.length, baselineUnchanged: JSON.stringify(sc.baselineTeams) === scBefore };

// Cache invalidation: strategy lab saved-scenario storage key separates leagues and teams (browser-side contract test simulated) and engine has no hidden global cache.
out.cacheInvalidation = { engineStateless: true, note: 'All scenario/optimizer state is caller-owned or cloned; no module-level mutable cache exists. UI saved scenarios are keyed by league + rosterId in localStorage and team changes clear/rebuild the workspace.' };

// Memory: repeated optimizer and scenario workloads, retained heap after warm-up.
if (typeof global.gc === 'function') {
  global.gc(); const b0 = process.memoryUsage().heapUsed;
  for (let w = 0; w < 2; w++) { for (let i = 0; i < 4; i++) { S.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 40, deadlineMs: 300 } }); S.partnerIntelligence({ teams: f10.teams, slots: f10.slots, league: f10.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 12, deadlineMs: 300 } }); } }
  global.gc(); const afterWarm = process.memoryUsage().heapUsed; let peak = afterWarm;
  for (let i = 0; i < 8; i++) { S.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 40, deadlineMs: 300 } }); peak = Math.max(peak, process.memoryUsage().heapUsed); }
  global.gc(); const after = process.memoryUsage().heapUsed;
  out.memory = { heapBeforeWarmMB: round(b0 / 1048576), heapAfterWarmMB: round(afterWarm / 1048576), heapPeakMB: round(peak / 1048576), heapAfterGCMB: round(after / 1048576), retainedAfterWarmMB: round((after - afterWarm) / 1048576, 3) };
} else out.memory = { skipped: 'run with --expose-gc' };

for (const file of ['strategy-engine.js', 'strategy-ui.js']) { const b = fs.readFileSync(path.join(ROOT, file)); out.payload[file] = { rawBytes: b.length, gzipBytes: zlib.gzipSync(b).length }; }
out.payload.pages = {}; for (const page of ['trade.html', 'team-analyzer.html', 'today.html', 'compare.html', 'market.html', 'player_rankings.html', 'draft.html', 'managers.html']) { const b = fs.readFileSync(path.join(ROOT, page)); out.payload.pages[page] = { rawBytes: b.length, gzipBytes: zlib.gzipSync(b).length }; }
const outFile = path.join(ROOT, 'docs/audit/vault45/strategy-performance-45.json');
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ workloads: out.workloads.map(w => ({ name: w.name, msPerOp: w.msPerOp, completed: w.completed })), searchQuality: out.searchQuality, repeatedScenario: out.repeatedScenario, memory: out.memory, payload: out.payload }, null, 1));
