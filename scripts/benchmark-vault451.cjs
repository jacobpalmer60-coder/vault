#!/usr/bin/env node
'use strict';
/* Vault 4.5.1 before/after strategy benchmark.
   Baseline: deployed Vault 4.5 revision b57f2d63 (strategy-engine.js from git).
   Deterministic synthetic fixtures for runtime/quality/memory; real League of Gold and
   Skat Pack stored receipts are reported separately. No network requests.
   Run: node --expose-gc scripts/benchmark-vault451.cjs */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execFileSync } = require('child_process'), { performance } = require('perf_hooks');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault(); const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
let baselineFile = process.env.VAULT451_BASELINE_ENGINE || '';
if (!baselineFile || !fs.existsSync(baselineFile)) {
  const tmp = path.join(require('os').tmpdir(), 'vault451-baseline-strategy-engine.js');
  const rev = process.env.VAULT451_BASELINE_REV || 'b57f2d63';
  const src = execFileSync('git', ['show', rev + ':strategy-engine.js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  fs.writeFileSync(tmp, src); baselineFile = tmp;
}
const newFactory = require(path.join(ROOT, 'strategy-engine.js'));
const baseFactory = require(baselineFile);
const New = newFactory(V, C, { DynastyIntelligence: DI });
const Base = baseFactory(V, C, { DynastyIntelligence: DI });
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });

function fixture(teams = 10, seed = 45, slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], scoring = { rec: 1, bonus_rec_te: 0, pass_td: 4 }) {
  let s = seed >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const need = {}; for (const sl of slots) { const pos = ['QB', 'RB', 'WR', 'TE'].includes(sl) ? sl : sl === 'SUPER_FLEX' ? 'QB' : 'WR'; need[pos] = (need[pos] || 0) + 1; }
  const ppgBase = { QB: 20, RB: 14, WR: 13, TE: 9 }; const list = [];
  for (let t = 1; t <= teams; t++) {
    const plist = [];
    for (const pos of ['QB', 'RB', 'WR', 'TE']) { const n = (need[pos] || 0) + 2; for (let i = 0; i < n; i++) plist.push({ id: `b-${t}-${pos}-${i}`, name: `T${t} ${pos}${i}`, pos, age: 21 + Math.floor(rnd() * 12), ppg: round(ppgBase[pos] + rnd() * 6, 2), value: Math.round(500 + rnd() * 6500), projected: true }); }
    const picks = [K(2027, 1, t, 2500 + (t * 53) % 1500), K(2027, 2, t, 800 + (t * 17) % 400), K(2028, 1, t, 2200)];
    list.push({ rosterId: t, teamName: `Franchise ${t}`, ownerId: `u${t}`, season: 2026, plist, picks, record: { wins: 2 + (t * 3) % 9, losses: 12 - ((2 + (t * 3) % 9)), ties: 0, fpts: 1250 + t * 31, fptsAgainst: 1450 - t * 9 } });
  }
  return { teams: list, league: { league_id: 'bench451-' + teams, season: 2026, roster_positions: slots.concat(Array(8).fill('BN')), scoring_settings: scoring }, slots };
}
function qualityFixture(teams = 6) {
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX'];
  const list = [];
  for (let t = 1; t <= teams; t++) {
    const k = t % 5;
    const plist = [
      P(`q${t}-qb1`, `T${t} QB1`, 'QB', 27, 21 - k, 4600 + t * 20),
      P(`q${t}-rb1`, `T${t} RB1`, 'RB', 26, 15 + (t % 3) - 1, 3600 + t * 30), P(`q${t}-rb2`, `T${t} RB2`, 'RB', 24, 12 - k * 0.5, 2600), P(`q${t}-rb3`, `T${t} RB3`, 'RB', 22, 8 + k * 0.4, 1500),
      P(`q${t}-wr1`, `T${t} WR1`, 'WR', 25, 16 - (t % 3), 5000 + t * 15), P(`q${t}-wr2`, `T${t} WR2`, 'WR', 23, 12 + k * 0.4, 3000),
      P(`q${t}-te1`, `T${t} TE1`, 'TE', 26, 10 + k * 0.3, 2200 + t * 10)
    ];
    list.push({ rosterId: t, teamName: 'Quality ' + t, ownerId: 'q' + t, strategySeason: 2026, record: { wins: 4 + (t % 4), losses: 8 - (t % 4), ties: 0, fpts: 1400 + t * 21, fptsAgainst: 1450 - t * 7 }, plist, picks: [K(2027, 1, t, 2800 + t * 25)] });
  }
  return { teams: list, league: { league_id: 'bench451-quality-' + teams, season: 2026, roster_positions: slots.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4 } }, slots };
}
function tinyFixture() {
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX']; const league = { season: 2026, roster_positions: slots.concat(Array(10).fill('BN')) };
  const teams = [
    { rosterId: 1, teamName: 'Alpha', ownerId: 'a', record: { wins: 7, losses: 5, ties: 0 }, strategySeason: 2026, plist: [P('a1', 'A QB', 'QB', 27, 19, 3000), P('a2', 'A RB', 'RB', 25, 16, 4000), P('a3', 'A WR', 'WR', 24, 12, 2500)], picks: [K(2027, 1, 1, 3200)] },
    { rosterId: 2, teamName: 'Beta', ownerId: 'b', record: { wins: 5, losses: 7, ties: 0 }, strategySeason: 2026, plist: [P('b1', 'B QB', 'QB', 28, 17, 2800), P('b2', 'B RB', 'RB', 26, 15, 3500), P('b3', 'B WR', 'WR', 25, 16, 4200), P('b4', 'B TE', 'TE', 24, 9, 1800)], picks: [] }
  ];
  return { teams, league, slots };
}
function timeIt(fn, iterations = 1) {
  try { fn(0); } catch (e) { return { error: e.message }; }
  const times = [];
  for (let i = 0; i < iterations; i++) { const t0 = performance.now(); try { fn(i); } catch (e) { return { error: e.message }; } times.push(performance.now() - t0); }
  times.sort((a, b) => a - b);
  const med = times[Math.floor(times.length / 2)];
  return { iterations, medianMs: round(med), meanMs: round(times.reduce((a, b) => a + b, 0) / times.length), minMs: round(times[0]), maxMs: round(times[times.length - 1]) };
}
function optimizeFixtureFor(engine, kind) {
  const f = kind === 'large14' ? fixture(14, 14, ['QB', 'QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'FLEX', 'SUPER_FLEX']) : fixture(kind === 'eight' ? 8 : 10, kind === 'eight' ? 8 : 10);
  const t0 = performance.now();
  const opt = engine.optimizeTrades({ teams: f.teams, slots: f.slots, league: f.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } });
  return { runtimeMs: performance.now() - t0, opt };
}
function summaryOpt(opt) {
  return {
    evaluations: opt.search.evaluations, runtimeMs: opt.search.runtimeMs, truncated: opt.search.truncated,
    searchComplete: opt.search.searchComplete === undefined ? null : opt.search.searchComplete,
    globalOptimalityClaimed: opt.search.globalOptimalityClaimed === undefined ? null : opt.search.globalOptimalityClaimed,
    frontier: opt.pareto.frontierCount, dominated: opt.pareto.dominatedCount,
    alternatives: opt.alternatives.length, bestUtility: opt.alternatives[0] ? opt.alternatives[0].utility : null,
    recommendation: opt.recommendation && opt.recommendation.action,
    recommendationCandidateId: opt.recommendation && opt.recommendation.candidateId,
    partnerDisclosure: !!(opt.recommendation && opt.recommendation.partnerDisclosure),
    validCandidates: opt.search.validCandidates, evidenceBlocked: opt.search.evidenceBlockedAttempts === undefined ? null : opt.search.evidenceBlockedAttempts
  };
}
const out = {
  schema: 'vault451-strategy-performance-v1', generated: new Date().toISOString(), node: process.version,
  baselineRevision: process.env.VAULT451_BASELINE_REV || 'b57f2d63', baselineSource: baselineFile.includes('vault451-baseline') ? 'git show baseline revision' : baselineFile,
  engines: { baseline: Base.version || null, after: New.version || null },
  note: 'Synthetic fixtures are deterministic and separate from the stored real-league receipt workloads. Times are single-machine Node measurements, not production web-vitals. Runtime deadlines are cooperative wall-clock bounds inside each call.',
  synthetic: { workloads: {}, quality: {}, memory: {}, requests: { baselineNetworkRequests: 0, afterNetworkRequests: 0, note: 'Both engine builds are pure local computation; no fetch/XHR/API calls are made by these Node workloads.' } },
  realLeague: {}
};

// Runtime workloads (interleaved baseline/new pairs where practical).
const f8 = fixture(8, 8), f10 = fixture(10, 10), f14 = fixture(14, 14, ['QB', 'QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'FLEX', 'SUPER_FLEX']), f10wide = fixture(10, 77, ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX']);
const workloads = {};
function addWorkload(name, baseFn, afterFn, iterations = 1) {
  workloads[name] = { baseline: timeIt(baseFn, iterations), after: timeIt(afterFn, iterations) };
}
addWorkload('assessLeague 10 teams', () => Base.assessLeague(f10.teams, { slots: f10.slots, league: f10.league }), () => New.assessLeague(f10.teams, { slots: f10.slots, league: f10.league }), 3);
addWorkload('optimizeTrades 8 teams (240/350ms limit)', () => Base.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), () => New.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), 2);
addWorkload('optimizeTrades 14-team large league (240/350ms limit)', () => Base.optimizeTrades({ teams: f14.teams, slots: f14.slots, league: f14.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), () => New.optimizeTrades({ teams: f14.teams, slots: f14.slots, league: f14.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), 2);
addWorkload('partnerIntelligence 10 teams (48/500ms limit)', () => Base.partnerIntelligence({ teams: f10wide.teams, slots: f10wide.slots, league: f10wide.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 48, deadlineMs: 500 } }), () => New.partnerIntelligence({ teams: f10wide.teams, slots: f10wide.slots, league: f10wide.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 48, deadlineMs: 500 } }), 2);
function scenarioWork(engine, i) { const sc = engine.createScenario({ teams: f10.teams, slots: f10.slots, league: f10.league, myRosterId: 1 }); let ok = 0; for (let k = 0; k < 3; k++) { const A = sc.teams[0], B = sc.teams[1 + ((k + i) % 8)]; const give = A.plist[A.plist.length - 1 - k], get = B.plist[B.plist.length - 1 - k]; if (give && get) { const r = engine.applyScenarioTrade(sc, { teamAId: 1, teamBId: B.rosterId, give: ['player:' + give.id], get: ['player:' + get.id] }); if (r.ok) ok++; } } return { steps: sc.steps.length, ok, delta: engine.evaluateScenario(sc).delta.lineupPpg }; }
addWorkload('scenario fresh + 3 sequential trades + evaluate', i => scenarioWork(Base, i), i => scenarioWork(New, i), 2);
function transitionWork(engine) { const dissolved = f10.teams.slice(8); const assignments = []; let n = 0; for (const t of dissolved) for (const p of t.plist) { if (n % 5 === 4) continue; assignments.push({ assetKey: 'player:' + p.id, toRosterId: 1 + (n % 8) }); n++; } return engine.transitionPlan({ teams: f10.teams, slots: f10.slots, league: f10.league, transition: { dissolveRosterIds: [9, 10], dispersal: { method: 'explicit-assignments', assignments } } }); }
addWorkload('transitionPlan 10->8 partial explicit dispersal', () => transitionWork(Base), () => transitionWork(New), 2);
out.synthetic.workloads = workloads;

// Small exhaustive quality comparison: independent combination count is 14^2=196 for 4 assets each, maxPackageSize 3.
const tiny = tinyFixture();
const tinyBase = Base.optimizeTrades({ teams: tiny.teams, slots: tiny.slots, league: tiny.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { exhaustive: true, maxPackageSize: 3, maxEvaluations: 5000, deadlineMs: 120000, weekly: false } });
const tinyNew = New.optimizeTrades({ teams: tiny.teams, slots: tiny.slots, league: tiny.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { exhaustive: true, maxPackageSize: 3, maxEvaluations: 5000, deadlineMs: 120000, weekly: false } });
const tinyIndependentCount = (() => { const sb = (n) => [1, 2, 3].reduce((s, k) => s + (k === 1 ? n : k === 2 ? n * (n - 1) / 2 : n * (n - 1) * (n - 2) / 6), 0); return sb(4) * sb(4); })();
out.synthetic.quality.smallExhaustive = {
  fixture: { teams: 2, assetsEach: 4, maxPackageSize: 3, independentCombinationCount: tinyIndependentCount },
  baseline: { ...summaryOpt(tinyBase), matchesIndependentCount: tinyBase.search.evaluations === tinyIndependentCount },
  after: { ...summaryOpt(tinyNew), matchesIndependentCount: tinyNew.search.evaluations === tinyIndependentCount, dominatedRecommendationExcluded: tinyNew.alternatives.every(a => !(a.dominatedBy || []).length && a.paretoEfficient === true), knownEvidenceAlternatives: tinyNew.alternatives.every(a => a.evidenceComplete === true) },
  topKeys: { baseline: tinyBase.alternatives.map(a => a.key || a.id), after: tinyNew.alternatives.map(a => a.key || a.id), overlap: tinyBase.alternatives.filter(a => tinyNew.alternatives.some(b => b.key === a.key)).length }
};
// Medium quality comparison: 8 assets each, maxPackageSize 2 -> 36^2=1296 packages; exhaustive and balanced bounded.
const med = qualityFixture(6);
const medExOptions = { exhaustive: true, maxPackageSize: 2, maxEvaluations: 5000, deadlineMs: 60000, weekly: false };
const medBoundOptions = { maxPackageSize: 2, maxEvaluations: 240, deadlineMs: 350, weekly: false };
const medExBase = Base.optimizeTrades({ teams: med.teams, slots: med.slots, league: med.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: medExOptions });
const medExNew = New.optimizeTrades({ teams: med.teams, slots: med.slots, league: med.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: medExOptions });
const medBBase = Base.optimizeTrades({ teams: med.teams, slots: med.slots, league: med.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: medBoundOptions });
const medBNew = New.optimizeTrades({ teams: med.teams, slots: med.slots, league: med.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: medBoundOptions });
const medCount = (() => { const n = 8; const sb = n + n * (n - 1) / 2; return sb * sb; })();
const medExKeysNew = new Set(medExNew.alternatives.map(a => a.key));
out.synthetic.quality.medium = {
  fixture: { teams: 6, assetsEach: 8, maxPackageSize: 2, independentCombinationCount: medCount },
  exhaustive: { baseline: { ...summaryOpt(medExBase), matchesIndependentCount: medExBase.search.evaluations === medCount }, after: { ...summaryOpt(medExNew), matchesIndependentCount: medExNew.search.evaluations === medCount } },
  boundedBalanced: { baseline: summaryOpt(medBBase), after: { ...summaryOpt(medBNew), bestIsExhaustiveBest: !!(medBNew.alternatives[0] && medExNew.alternatives[0] && medBNew.alternatives[0].key === medExNew.alternatives[0].key), alternativesOnExhaustiveFrontier: medBNew.alternatives.filter(a => medExKeysNew.has(a.key)).length } }
};

// Memory: repeat bounded optimizer + partner scans; baseline and after measured separately after GC.
function memoryFor(engine) {
  if (typeof global.gc !== 'function') return { skipped: 'run with --expose-gc' };
  const run = () => { engine.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 40, deadlineMs: 300 } }); engine.partnerIntelligence({ teams: f10.teams, slots: f10.slots, league: f10.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 12, deadlineMs: 300 } }); };
  global.gc(); const b0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < 2; i++) run();
  global.gc(); const afterWarm = process.memoryUsage().heapUsed; let peak = afterWarm;
  for (let i = 0; i < 8; i++) { run(); peak = Math.max(peak, process.memoryUsage().heapUsed); }
  global.gc(); const after = process.memoryUsage().heapUsed;
  return { heapBeforeWarmMB: round(b0 / 1048576), heapAfterWarmMB: round(afterWarm / 1048576), heapPeakMB: round(peak / 1048576), heapAfterGCMB: round(after / 1048576), retainedAfterWarmMB: round((after - afterWarm) / 1048576, 3) };
}
out.synthetic.memory = { baseline: memoryFor(Base), after: memoryFor(New) };

// Real league receipt workloads (not synthetic). No network.
const receipt = require(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'));
const real = {};
real.validateGoldReceipt = { baseline: timeIt(() => Base.validateGoldReceipt(receipt), 3), after: timeIt(() => New.validateGoldReceipt(receipt), 3) };
real.evaluateSkatPackPortfolio = { baseline: timeIt(() => Base.evaluateSkatPackPortfolio(receipt), 3), after: timeIt(() => New.evaluateSkatPackPortfolio(receipt), 3) };
const realBase = JSON.parse(JSON.stringify(Base.validateGoldReceipt(receipt))), realNew = JSON.parse(JSON.stringify(New.validateGoldReceipt(receipt)));
out.realLeague = {
  source: 'data/market-history/asset-lifecycle-gold.json (The League of Gold / Skat Pack stored public receipt)',
  preserved: { chainPassedBaseline: realBase.passed, chainPassedAfter: realNew.passed, chainCountsEqual: JSON.stringify(realBase.chain.counts) === JSON.stringify(realNew.chain.counts), portfolioAllocatedEqual: Base.evaluateSkatPackPortfolio(receipt).portfolio.allocatedNetRegularWinsAllTrades === New.evaluateSkatPackPortfolio(receipt).portfolio.allocatedNetRegularWinsAllTrades },
  workloads: real,
  limitations: ['The stored Node receipt does not contain complete dated Gold rosters; optimizer runtime for real Gold rosters is therefore measured in the browser acceptance run (browser-451.json) against public Sleeper data, not synthesized here.', 'Real-league receipt timings validate preserved accounting, not optimizer recommendation quality.']
};
out.payload = {};
for (const file of ['strategy-engine.js', 'strategy-ui.js']) { const b = fs.readFileSync(path.join(ROOT, file)); out.payload[file] = { rawBytes: b.length, gzipBytes: zlib.gzipSync(b).length }; }
const outFile = path.join(ROOT, 'docs/audit/vault451/strategy-performance-451.json'); fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({ workloads: Object.fromEntries(Object.entries(workloads).map(([k, v]) => [k, { baselineMs: v.baseline.medianMs, afterMs: v.after.medianMs }])), smallExhaustive: { baseline: out.synthetic.quality.smallExhaustive.baseline, after: out.synthetic.quality.smallExhaustive.after }, medium: out.synthetic.quality.medium, memory: out.synthetic.memory, realLeague: { validateGoldReceipt: real.validateGoldReceipt, evaluateSkatPackPortfolio: real.evaluateSkatPackPortfolio, preserved: out.realLeague.preserved }, payload: out.payload }, null, 1));
