#!/usr/bin/env node
'use strict';
/* Measure equivalent Vault 4.4 (baseline commit) and Vault 4.4.1 (working tree)
   foundation workloads with the exact same harness/fixtures, then save a checked
   comparison artifact used by scripts/check-performance-budget-441.js. */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const baselineRef = opt('--baseline', 'c9e6c4f40a999ef000c44f35905e4a176e2c00d3');
const rounds = Number(opt('--rounds', '5'));
const pairs = Number(opt('--pairs', '3'));
const outPath = path.resolve(opt('--out', path.join(ROOT, 'docs/audit/vault441/performance-441.json')));
const ENGINE_FILES = ['vault-contracts.js', 'asset-lifecycle.js', 'dynasty-intelligence.js', 'league-intelligence.js', 'team-impact.js', 'trade-outcomes.js'];
const HARNESS = path.join(ROOT, 'scripts/benchmark-foundation.cjs');

function git(refOrArgs, input) {
  const r = spawnSync('git', refOrArgs, { cwd: ROOT, encoding: 'utf8', input, maxBuffer: 16 << 20 });
  if (r.status !== 0) throw new Error('git ' + refOrArgs.join(' ') + ' failed: ' + r.stderr);
  return r.stdout;
}
function runHarness(engineRoot, outFile) {
  const env = { ...process.env };
  if (engineRoot) env.VAULT_ENGINE_ROOT = engineRoot; else delete env.VAULT_ENGINE_ROOT;
  const r = spawnSync(process.execPath, ['--expose-gc', HARNESS, '--rounds', String(rounds), '--out', outFile], { cwd: ROOT, env, encoding: 'utf8', timeout: 240000 });
  if (r.status !== 0) throw new Error('benchmark failed: ' + r.stderr + '\n' + r.stdout);
  return JSON.parse(fs.readFileSync(outFile, 'utf8'));
}

function aggregate(reports) {
  const first = reports[0];
  const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const benchmarks = first.benchmarks.map(b => {
    const runs = reports.map(r => r.benchmarks.find(x => x.name === b.name));
    const medianMs = Math.round(median(runs.map(x => x.medianMs)) * 1000) / 1000;
    return { ...b, medianMs, msPerOp: b.iterations ? Math.round((medianMs / b.iterations) * 1e6) / 1e6 : null, pairRuns: runs.map(x => x.medianMs) };
  });
  const cacheAgg = key => {
    const vals = reports.map(r => r.caches[key]);
    return { ms: Math.round(median(vals.map(v => v.ms)) * 100) / 100, stats: first.caches[key].stats };
  };
  const memKeys = Object.keys(first.memory || {});
  const memory = Object.fromEntries(memKeys.map(k => [k, Math.round(median(reports.map(r => r.memory[k])) * 100) / 100]));
  return { fixture: first.fixture, benchmarks, caches: { fixedAsOf200: cacheAgg('fixedAsOf200'), varyingAsOf200: cacheAgg('varyingAsOf200') }, memory };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vault441-perf-'));
try {
  for (const file of ENGINE_FILES) {
    const content = git(['show', baselineRef + ':' + file]);
    fs.writeFileSync(path.join(tmp, file), content);
  }
  const baselineCommit = git(['rev-parse', baselineRef]).trim();
  // Alternate baseline and current runs so transient VM load hits both sides.
  const beforeRuns = [], afterRuns = [];
  for (let pair = 0; pair < pairs; pair++) {
    beforeRuns.push(runHarness(tmp, path.join(tmp, `before-${pair}.json`)));
    afterRuns.push(runHarness(null, path.join(tmp, `after-${pair}.json`)));
  }
  const before = aggregate(beforeRuns), after = aggregate(afterRuns);
  const beforeNames = before.benchmarks.map(b => b.name);
  const afterNames = after.benchmarks.map(b => b.name);
  for (const name of beforeNames) if (!afterNames.includes(name)) throw new Error('workload missing from after run: ' + name);

  // Regression budgets: maximum allowed median time relative to the frozen 4.4
  // baseline, plus a small absolute floor for sub-millisecond timer noise.
  const budgets = {
    'optimalLineupDetail: 12 rosters': { maxRatio: 1.35, slackMs: 1.0, reason: 'preserve 4.4 lineup cache gain; 1ms VM jitter floor' },
    'simulateTrade: league pool rebuild': { maxRatio: 1.35, slackMs: 2.0, reason: 'preserve 4.4 trade-pool reuse gain; 2ms VM jitter floor' },
    'weekPpgs: cache hit': { maxRatio: 2.0, slackMs: 0.3, reason: 'preserve cache hit O(1); sub-millisecond slack absorbs timer jitter' },
    'missedGameCost: cache hit': { maxRatio: 2.0, slackMs: 0.3, reason: 'preserve cache hit O(1); sub-millisecond slack absorbs timer jitter' },
    'rosterConstruction': { maxRatio: 1.6, slackMs: 2.0, reason: '4.4.1 contract validation budget; 2ms VM jitter floor' },
    'liveEvidence+leagueSummary': { maxRatio: 1.5, slackMs: 1.0, reason: 'unchanged league intelligence; VM jitter floor' },
    'teamImpact.pieces': { maxRatio: 1.75, slackMs: 0.1, reason: 'unchanged team impact' },
    'asset-lifecycle build (12 teams)': { maxRatio: 2.0, slackMs: 1.0, reason: 'new lifecycle ledger validation budget' },
    'asset-lifecycle build (populated fixture)': { maxRatio: 2.0, slackMs: 2.0, reason: 'new observed-period, tenure and ledger checks budget' },
    'dynastyIntelligence.tradeActionBrief': { maxRatio: 2.0, slackMs: 1.0, reason: 'new gross/net pick decomposition budget' },
    'dynastyIntelligence.tradeActionBrief rebuild': { maxRatio: 2.0, slackMs: 1.0, reason: 'new objective-aware rebuild check budget' }
  };
  for (const [name, budget] of Object.entries(budgets)) {
    if (!beforeNames.includes(name) || !afterNames.includes(name)) throw new Error('budget configured for missing workload: ' + name);
  }
  const beforeByName = Object.fromEntries(before.benchmarks.map(b => [b.name, b]));
  const afterByName = Object.fromEntries(after.benchmarks.map(b => [b.name, b]));
  const comparison = after.benchmarks.map(a => {
    const b = beforeByName[a.name], budget = budgets[a.name];
    return {
      name: a.name, beforeMedianMs: b.medianMs, afterMedianMs: a.medianMs,
      ratio: b.medianMs > 0 ? Math.round((a.medianMs / b.medianMs) * 1000) / 1000 : null,
      deltaPct: b.medianMs > 0 ? Math.round((a.medianMs / b.medianMs - 1) * 1000) / 10 : null,
      budget: budget ? { maxRatio: budget.maxRatio, slackMs: budget.slackMs, allowedMs: Math.round((b.medianMs * budget.maxRatio + budget.slackMs) * 1000) / 1000 } : null,
      pass: budget ? a.medianMs <= b.medianMs * budget.maxRatio + budget.slackMs : null
    };
  });

  const report = {
    schema: 'vault-performance-441-v1',
    generated: new Date().toISOString(),
    node: process.version,
    baselineCommit,
    baselineNote: 'before run extracts the frozen Vault 4.4 engine files at baselineCommit and runs the identical scripts/benchmark-foundation.cjs harness; vault-core.js is unchanged in benchmarked hot paths',
    engineFiles: ENGINE_FILES,
    rounds,
    pairs,
    equivalence: {
      sameHarness: 'scripts/benchmark-foundation.cjs',
      sameFixture: after.fixture,
      sameIterations: Object.fromEntries(after.benchmarks.map(b => [b.name, b.iterations])),
      engineSwap: 'VAULT_ENGINE_ROOT swaps asset-lifecycle.js, dynasty-intelligence.js, league-intelligence.js, team-impact.js and their shared contracts; benchmark Vault engine is identical'
    },
    budgets: Object.fromEntries(Object.entries(budgets).map(([k, v]) => [k, v])),
    comparison,
    before: { fixture: before.fixture, benchmarks: before.benchmarks, caches: before.caches, memory: before.memory },
    after: { fixture: after.fixture, benchmarks: after.benchmarks, caches: after.caches, memory: after.memory }
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  for (const row of comparison) {
    console.log(row.name.padEnd(46), `${row.beforeMedianMs}ms -> ${row.afterMedianMs}ms`, `${row.deltaPct == null ? '—' : (row.deltaPct >= 0 ? '+' : '') + row.deltaPct + '%'}`, row.pass === false ? 'BUDGET FAIL' : row.pass === true ? 'budget ok' : '');
  }
  console.log('cache fixed/varying:', JSON.stringify(before.caches.fixedAsOf200.stats), JSON.stringify(before.caches.varyingAsOf200.stats), '->', JSON.stringify(after.caches.fixedAsOf200.stats), JSON.stringify(after.caches.varyingAsOf200.stats));
  const failed = comparison.filter(r => r.pass === false);
  if (failed.length) { console.error('Performance budget failures: ' + failed.map(f => f.name).join('; ')); process.exitCode = 1; }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
