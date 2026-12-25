#!/usr/bin/env node
'use strict';
/* Vault 4.6 before/after strategy benchmark.
   Baseline: Vault 4.5.1 main revision 502dd1a8 (strategy-engine.js from git).
   Deterministic synthetic fixtures for runtime/quality/memory; real League of Gold and
   Skat Pack stored receipts are reported separately. No network requests.
   Timing uses warm-up, paired/interleaved baseline-vs-after runs and reports both wall
   clock and process CPU time so shared-VM contention is visible. Quality is measured at
   equal evaluation budgets AND equal execution-time budgets, and reports frontier recall,
   objective regret, candidate diversity and dominance, not only the single best match.
   Run: node --expose-gc scripts/benchmark-vault46.cjs */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execFileSync } = require('child_process'), { performance } = require('perf_hooks');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault(); const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
let baselineFile = process.env.VAULT46_BASELINE_ENGINE || '';
if (!baselineFile || !fs.existsSync(baselineFile)) {
  const tmp = path.join(require('os').tmpdir(), 'vault46-baseline-strategy-engine.js');
  const rev = process.env.VAULT46_BASELINE_REV || '502dd1a8';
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
    list.push({ rosterId: t, teamName: `Franchise ${t}`, ownerId: `u${t}`, season: 2026, plist, picks, record: { wins: 2 + (t * 3) % 9, losses: 12 - ((2 + (t * 3) % 9)), ties: 0, fpts: 1250 + t * 31, fptsAgainst: 1450 - (t * 7) * 9 } });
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
    list.push({ rosterId: t, teamName: 'Quality ' + t, ownerId: 'q' + t, strategySeason: 2026, record: { wins: 4 + (t % 4), losses: 8 - (t % 4), ties: 0, fpts: 1400 + t * 21, fptsAgainst: 1450 - (t % 7) * 7 }, plist, picks: [K(2027, 1, t, 2800 + t * 25)] });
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
/* Paired timing helper: warm both functions, then alternate their order across pairs
   and report wall-clock and process CPU time (median of per-call samples). */
function measurePair(baseFn, afterFn, iterations = 3, capture = null) {
  const timed = fn => {
    const c0 = process.cpuUsage(); const t0 = performance.now();
    const res = fn();
    const t1 = performance.now(); const c1 = process.cpuUsage(c0);
    return { wallMs: t1 - t0, cpuMs: (c1.user + c1.system) / 1000, result: res };
  };
  try { baseFn(0); afterFn(0); } catch (e) { return { error: e.message }; }
  const base = [], after = [];
  for (let i = 0; i < iterations; i++) {
    if (i % 2 === 0) { base.push(timed(() => baseFn(i))); after.push(timed(() => afterFn(i))); }
    else { after.push(timed(() => afterFn(i))); base.push(timed(() => baseFn(i))); }
  }
  const stats = rows => {
    const w = rows.map(r => r.wallMs).sort((a, b) => a - b), c = rows.map(r => r.cpuMs).sort((a, b) => a - b);
    const med = xs => xs[Math.floor(xs.length / 2)];
    return { iterations, medianMs: round(med(w)), meanMs: round(w.reduce((a, b) => a + b, 0) / w.length), minMs: round(w[0]), maxMs: round(w[w.length - 1]), cpuMedianMs: round(med(c)), cpuMinMs: round(c[0]), cpuMaxMs: round(c[c.length - 1]) };
  };
  const out = { baseline: stats(base), after: stats(after), paired: { orderAlternated: true, pairCount: iterations } };
  if (capture) {
    try { out.meta = { baseline: capture(base[0].result), after: capture(after[0].result) }; } catch (e) { out.meta = { error: e.message }; }
  }
  return out;
}
function optimizeFixtureFor(engine, kind) {
  const f = kind === 'large14' ? fixture(14, 14, ['QB', 'QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'FLEX', 'SUPER_FLEX']) : fixture(kind === 'eight' ? 8 : 10, kind === 'eight' ? 8 : 10);
  const t0 = performance.now();
  const opt = engine.optimizeTrades({ teams: f.teams, slots: f.slots, league: f.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } });
  return { runtimeMs: performance.now() - t0, opt };
}
function summaryOpt(opt) {
  const rec = opt.recommendation && opt.recommendation.action === 'trade' ? opt.alternatives.find(a => a.id === opt.recommendation.candidateId) : null;
  return {
    evaluations: opt.search.evaluations, runtimeMs: opt.search.runtimeMs, truncated: opt.search.truncated, truncationReason: opt.search.truncationReason,
    searchComplete: opt.search.searchComplete === undefined ? null : opt.search.searchComplete,
    globalOptimalityClaimed: opt.search.globalOptimalityClaimed === undefined ? null : opt.search.globalOptimalityClaimed,
    frontier: opt.pareto.frontierCount, dominated: opt.pareto.dominatedCount,
    alternatives: opt.alternatives.length, bestUtility: opt.alternatives[0] ? opt.alternatives[0].utility : null,
    recommendation: opt.recommendation && opt.recommendation.action,
    recommendationCandidateId: opt.recommendation && opt.recommendation.candidateId,
    recommendationDominated: rec ? !!((rec.dominatedBy || []).length || rec.paretoEfficient === false) : null,
    partnerDisclosure: !!(opt.recommendation && opt.recommendation.partnerDisclosure),
    validCandidates: opt.search.validCandidates, evidenceBlocked: opt.search.evidenceBlockedAttempts === undefined ? null : opt.search.evidenceBlockedAttempts,
    diversity: opt.search.diversity ? { distinctOutgoingAssets: opt.search.diversity.distinctOutgoingAssets, distinctIncomingAssets: opt.search.diversity.distinctIncomingAssets, packageShapes: opt.search.diversity.packageShapes, packagesWithPicks: opt.search.diversity.packagesWithPicks, packagesWithThreeOrMoreAssets: opt.search.diversity.packagesWithThreeOrMoreAssets, alternativesOnFrontier: opt.search.diversity.alternativesOnFrontier } : null,
    coverage: opt.search.coverage ? { poolSpace: opt.search.coverage.poolSpace, eligiblePoolSpace: opt.search.coverage.eligiblePoolSpace, evaluated: opt.search.coverage.evaluated, phaseCounts: opt.search.coverage.phaseCounts } : { poolSpace: opt.search.smallPoolSpace == null ? null : opt.search.smallPoolSpace, note: 'baseline engine does not expose coverage; smallPoolSpace is its complete small-pool bound when present' }
  };
}
function qualityMetrics(opt, reference) {
  const refFrontier = new Set(reference.pareto.frontierKeys || []);
  const optFrontier = opt.pareto.frontierKeys || [];
  const matched = optFrontier.filter(k => refFrontier.has(k)).length;
  const refTopKeys = new Set((reference.alternatives || []).map(a => a.key || a.id));
  const best = opt.alternatives[0] ? opt.alternatives[0].utility : null;
  const refBest = reference.alternatives[0] ? reference.alternatives[0].utility : null;
  const overlap = opt.alternatives.filter(a => refTopKeys.has(a.key || a.id)).length;
  const summary = summaryOpt(opt);
  return {
    evaluations: summary.evaluations, runtimeMs: summary.runtimeMs, truncated: summary.truncated, truncationReason: summary.truncationReason,
    bestUtility: best,
    objectiveRegret: best != null && refBest != null ? round(Math.max(0, refBest - best), 5) : null,
    frontierRecall: { matched, referenceFrontier: refFrontier.size, fraction: refFrontier.size ? round(matched / refFrontier.size, 4) : null },
    frontierPrecisionPct: optFrontier.length ? round(100 * matched / optFrontier.length, 1) : null,
    exhaustiveTop15Overlap: { matched: overlap, of: Math.min(15, refTopKeys.size) },
    candidateFrontier: summary.frontier, candidateDominated: summary.dominated,
    recommendationDominated: summary.recommendationDominated,
    diversity: summary.diversity,
    coverage: summary.coverage,
    truncatedReason: summary.truncationReason
  };
}

const out = {
  schema: 'vault46-strategy-performance-v2', generated: new Date().toISOString(), node: process.version,
  baselineRevision: process.env.VAULT46_BASELINE_REV || '502dd1a8', baselineSource: baselineFile.includes('vault46-baseline') ? 'git show baseline revision' : baselineFile,
  engines: { baseline: Base.version || null, after: New.version || null },
  note: 'Synthetic fixtures are deterministic and separate from the stored real-league receipt workloads. Times are single-machine Node measurements (wall clock plus process CPU time, paired and order-alternated) and not production web-vitals. Runtime deadlines are cooperative wall-clock bounds inside each call; fixed-budget comparisons use effectively unbounded deadlines so wall-clock noise cannot change the candidate set. No global optimality is claimed for bounded or truncated searches.',
  synthetic: { workloads: {}, quality: {}, equalEvaluationBudget: {}, equalExecutionTime: {}, presets: {}, memory: {}, requests: { baselineNetworkRequests: 0, afterNetworkRequests: 0, note: 'Both engine builds are pure local computation; no fetch/XHR/API calls are made by these Node workloads.' } },
  realLeague: {}
};

/* ---------- Runtime workloads (paired baseline/new) ---------- */
const f8 = fixture(8, 8), f10 = fixture(10, 10), f14 = fixture(14, 14, ['QB', 'QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'FLEX', 'SUPER_FLEX']), f10wide = fixture(10, 77, ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX']);
const workloads = {};
const optMeta = opt => opt && opt.search ? { evaluations: opt.search.evaluations, truncated: opt.search.truncated, truncationReason: opt.search.truncationReason, bestUtility: opt.alternatives[0] ? opt.alternatives[0].utility : null, searchComplete: opt.search.searchComplete === undefined ? null : opt.search.searchComplete } : null;
function addWorkload(name, baseFn, afterFn, iterations = 3, capture = null) { workloads[name] = measurePair(baseFn, afterFn, iterations, capture); }
addWorkload('assessLeague 10 teams', () => Base.assessLeague(f10.teams, { slots: f10.slots, league: f10.league }), () => New.assessLeague(f10.teams, { slots: f10.slots, league: f10.league }), 5);
addWorkload('optimizeTrades 8 teams (240/350ms limit)', () => Base.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), () => New.optimizeTrades({ teams: f8.teams, slots: f8.slots, league: f8.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), 3, optMeta);
addWorkload('optimizeTrades 14-team large league (240/350ms limit)', () => Base.optimizeTrades({ teams: f14.teams, slots: f14.slots, league: f14.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), () => New.optimizeTrades({ teams: f14.teams, slots: f14.slots, league: f14.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } }), 3, optMeta);
addWorkload('partnerIntelligence 10 teams (48/500ms limit)', () => Base.partnerIntelligence({ teams: f10wide.teams, slots: f10wide.slots, league: f10wide.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 48, deadlineMs: 500 } }), () => New.partnerIntelligence({ teams: f10wide.teams, slots: f10wide.slots, league: f10wide.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 48, deadlineMs: 500 } }), 3);
function scenarioWork(engine, i) { const sc = engine.createScenario({ teams: f10.teams, slots: f10.slots, league: f10.league, myRosterId: 1 }); let ok = 0; for (let k = 0; k < 3; k++) { const A = sc.teams[0], B = sc.teams[1 + ((k + i) % 8)]; const give = A.plist[A.plist.length - 1 - k], get = B.plist[B.plist.length - 1 - k]; if (give && get) { const r = engine.applyScenarioTrade(sc, { teamAId: 1, teamBId: B.rosterId, give: ['player:' + give.id], get: ['player:' + get.id] }); if (r.ok) ok++; } } return { steps: sc.steps.length, ok, delta: engine.evaluateScenario(sc).delta.lineupPpg }; }
addWorkload('scenario fresh + 3 sequential trades + evaluate', i => scenarioWork(Base, i), i => scenarioWork(New, i), 5);
function transitionWork(engine) { const dissolved = f10.teams.slice(8); const assignments = []; let n = 0; for (const t of dissolved) for (const p of t.plist) { if (n % 5 === 4) continue; assignments.push({ assetKey: 'player:' + p.id, toRosterId: 1 + (n % 8) }); n++; } return engine.transitionPlan({ teams: f10.teams, slots: f10.slots, league: f10.league, transition: { dissolveRosterIds: [9, 10], dispersal: { method: 'explicit-assignments', assignments } } }); }
addWorkload('transitionPlan 10->8 partial explicit dispersal', () => transitionWork(Base), () => transitionWork(New), 5);
out.synthetic.workloads = workloads;

/* ---------- Exhaustive references ---------- */
// Small exhaustive: independent combination count is 14^2=196 for 4 assets each, maxPackageSize 3.
const tiny = tinyFixture();
const tinyExOptions = { exhaustive: true, maxPackageSize: 3, maxEvaluations: 5000, deadlineMs: 120000, weekly: false };
const tinyBase = Base.optimizeTrades({ teams: tiny.teams, slots: tiny.slots, league: tiny.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: tinyExOptions });
const tinyNew = New.optimizeTrades({ teams: tiny.teams, slots: tiny.slots, league: tiny.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: tinyExOptions });
const tinyIndependentCount = (() => { const sb = n => [1, 2, 3].reduce((s, k) => s + (k === 1 ? n : k === 2 ? n * (n - 1) / 2 : n * (n - 1) * (n - 2) / 6), 0); return sb(4) * sb(4); })();
out.synthetic.quality.smallExhaustive = {
  fixture: { teams: 2, assetsEach: 4, maxPackageSize: 3, independentCombinationCount: tinyIndependentCount },
  baseline: { ...summaryOpt(tinyBase), matchesIndependentCount: tinyBase.search.evaluations === tinyIndependentCount },
  after: { ...summaryOpt(tinyNew), matchesIndependentCount: tinyNew.search.evaluations === tinyIndependentCount, dominatedRecommendationExcluded: tinyNew.alternatives.every(a => !(a.dominatedBy || []).length && a.paretoEfficient === true), knownEvidenceAlternatives: tinyNew.alternatives.every(a => a.evidenceComplete === true) },
  topKeys: { baseline: tinyBase.alternatives.map(a => a.key || a.id), after: tinyNew.alternatives.map(a => a.key || a.id), overlap: tinyBase.alternatives.filter(a => tinyNew.alternatives.some(b => b.key === a.key)).length }
};
// Medium 8x8: 8 assets each, maxPackageSize 2 -> 36^2=1296 packages; exhaustive and bounded balanced.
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
  exhaustive: {
    baseline: { ...summaryOpt(medExBase), matchesIndependentCount: medExBase.search.evaluations === medCount },
    after: { ...summaryOpt(medExNew), matchesIndependentCount: medExNew.search.evaluations === medCount }
  },
  boundedBalanced: {
    baseline: { ...summaryOpt(medBBase), ...qualityMetrics(medBBase, medExNew) },
    after: { ...summaryOpt(medBNew), ...qualityMetrics(medBNew, medExNew), bestIsExhaustiveBest: !!(medBNew.alternatives[0] && medExNew.alternatives[0] && medBNew.alternatives[0].key === medExNew.alternatives[0].key), alternativesOnExhaustiveFrontier: medBNew.alternatives.filter(a => medExKeysNew.has(a.key)).length }
  }
};

/* ---------- Equal evaluation-budget quality and runtime ---------- */
function runBudget(engine, fx, objective, budget, extra = {}) {
  const opts = { maxPackageSize: 2, maxEvaluations: budget, deadlineMs: 60000, weekly: false, ...extra };
  const t0 = performance.now(); const c0 = process.cpuUsage();
  const outOpt = engine.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective, options: opts });
  const wallMs = performance.now() - t0; const c1 = process.cpuUsage(c0);
  return { opt: outOpt, wallMs: round(wallMs), cpuMs: round((c1.user + c1.system) / 1000) };
}
function qualityRow(result, reference) {
  const q = qualityMetrics(result.opt, reference);
  return { evaluations: result.opt.search.evaluations, wallMs: result.wallMs, cpuMs: result.cpuMs, ...q };
}
const eqEvalMedium = { reference: 'exhaustive 1296 packages (same 8x8 fixture, contend objective)', rows: [] };
for (const budget of [32, 52, 80, 120, 160, 240, 480]) {
  eqEvalMedium.rows.push({ budget, baseline: qualityRow(runBudget(Base, med, 'contend', budget), medExNew), after: qualityRow(runBudget(New, med, 'contend', budget), medExNew) });
}
out.synthetic.equalEvaluationBudget.medium8x8 = eqEvalMedium;

const eqEvalHard = { reference: 'bounded 2,000-evaluation after-engine run on the 8-team fixture (NOT exhaustive; regret is vs this bounded reference)', rows: [] };
const hardRef = runBudget(New, f8, 'contend', 2000).opt;
for (const budget of [40, 80, 120, 160, 240, 480]) {
  eqEvalHard.rows.push({ budget, baseline: qualityRow(runBudget(Base, f8, 'contend', budget), hardRef), after: qualityRow(runBudget(New, f8, 'contend', budget), hardRef) });
}
out.synthetic.equalEvaluationBudget.hard8team = eqEvalHard;

/* ---------- Equal execution-time budget quality ---------- */
function runDeadline(engine, fx, objective, deadlineMs) {
  const opts = { maxPackageSize: 2, maxEvaluations: 100000, deadlineMs, weekly: false };
  const t0 = performance.now();
  const outOpt = engine.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective, options: opts });
  const wallMs = performance.now() - t0;
  return { opt: outOpt, wallMs: round(wallMs) };
}
const eqTimeMedium = { reference: 'exhaustive 1296 packages (same 8x8 fixture, contend objective)', rows: [] };
for (const deadlineMs of [50, 100, 200, 350]) {
  eqTimeMedium.rows.push({ deadlineMs, baseline: qualityRow(runDeadline(Base, med, 'contend', deadlineMs), medExNew), after: qualityRow(runDeadline(New, med, 'contend', deadlineMs), medExNew) });
}
out.synthetic.equalExecutionTime.medium8x8 = eqTimeMedium;
const eqTimeHard = { reference: 'bounded 2,000-evaluation after-engine run on the 8-team fixture (NOT exhaustive)', rows: [] };
for (const deadlineMs of [80, 200, 350]) {
  eqTimeHard.rows.push({ deadlineMs, baseline: qualityRow(runDeadline(Base, f8, 'contend', deadlineMs), hardRef), after: qualityRow(runDeadline(New, f8, 'contend', deadlineMs), hardRef) });
}
out.synthetic.equalExecutionTime.hard8team = eqTimeHard;

/* ---------- Preset tradeoffs: fast / balanced / thorough ---------- */
const presetIds = ['fast', 'balanced', 'thorough'];
const presets = { fixtures: { medium8x8: '6 teams, 8 assets per side, maxPackageSize 2, exhaustive reference 1296', hard8team: '8-team fixture, bounded 2,000-evaluation reference (not exhaustive)' }, fixedBudget: {}, wallDeadline: {} };
for (const [fxName, fx, ref] of [['medium8x8', med, medExNew], ['hard8team', f8, hardRef]]) {
  presets.fixedBudget[fxName] = {};
  presets.wallDeadline[fxName] = {};
  for (const pid of presetIds) {
    const preset = New.SEARCH_PRESETS[pid];
    // Fixed evaluation budget and effectively unbounded deadline: deterministic quality comparison.
    const t0 = performance.now(); const c0 = process.cpuUsage();
    const optFixed = New.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', searchPreset: pid, options: { maxPackageSize: 2, maxEvaluations: preset.maxEvaluations, deadlineMs: 60000, weekly: false } });
    const wallFixed = performance.now() - t0; const c1 = process.cpuUsage(c0);
    presets.fixedBudget[fxName][pid] = { evaluations: optFixed.search.evaluations, wallMs: round(wallFixed), cpuMs: round((c1.user + c1.system) / 1000), ...qualityMetrics(optFixed, ref) };
    // Default wall deadline preset: actual UI behavior.
    const t1 = performance.now(); const optWall = New.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', searchPreset: pid, options: { maxPackageSize: 2, weekly: false } });
    presets.wallDeadline[fxName][pid] = { evaluations: optWall.search.evaluations, wallMs: round(performance.now() - t1), runtimeMs: optWall.search.runtimeMs, truncated: optWall.search.truncated, truncationReason: optWall.search.truncationReason, ...qualityMetrics(optWall, ref) };
  }
}
out.synthetic.presets = presets;

/* ---------- Memory ---------- */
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

/* ---------- Real-league stored receipt (not fresh live validation) ---------- */
const receipt = require(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'));
const real = {};
{
  const timed = fn => { try { fn(); } catch { return { error: true }; } const times = []; for (let i = 0; i < 3; i++) { const t0 = performance.now(); fn(); times.push(performance.now() - t0); } times.sort((a, b) => a - b); return { iterations: 3, medianMs: round(times[1]) }; };
  real.validateGoldReceipt = { baseline: timed(() => Base.validateGoldReceipt(receipt)), after: timed(() => New.validateGoldReceipt(receipt)) };
  real.evaluateSkatPackPortfolio = { baseline: timed(() => Base.evaluateSkatPackPortfolio(receipt)), after: timed(() => New.evaluateSkatPackPortfolio(receipt)) };
  const realBase = JSON.parse(JSON.stringify(Base.validateGoldReceipt(receipt))), realNew = JSON.parse(JSON.stringify(New.validateGoldReceipt(receipt)));
  out.realLeague = {
    source: 'data/market-history/asset-lifecycle-gold.json (The League of Gold / Skat Pack stored public receipt)',
    preserved: { chainPassedBaseline: realBase.passed, chainPassedAfter: realNew.passed, chainCountsEqual: JSON.stringify(realBase.chain.counts) === JSON.stringify(realNew.chain.counts), portfolioAllocatedEqual: Base.evaluateSkatPackPortfolio(receipt).portfolio.allocatedNetRegularWinsAllTrades === New.evaluateSkatPackPortfolio(receipt).portfolio.allocatedNetRegularWinsAllTrades },
    workloads: real,
    limitations: ['The stored Node receipt does not contain complete dated Gold rosters; optimizer runtime for real Gold rosters is therefore measured in the browser acceptance run (browser-46.json) against public Sleeper data, not synthesized here.', 'Real-league receipt timings validate preserved accounting, not optimizer recommendation quality.', 'This is a stored receipt parity check, not a fresh live-league validation.']
  };
}
out.payload = {};
for (const file of ['strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js', 'strategy-evidence-ui.js', 'strategy-ui.js']) { const b = fs.readFileSync(path.join(ROOT, file)); out.payload[file] = { rawBytes: b.length, gzipBytes: zlib.gzipSync(b).length }; }
out.payload.evidenceOnlyPage = { files: ['strategy-core.js', 'strategy-evidence-ui.js'], rawBytes: out.payload['strategy-core.js'].rawBytes + out.payload['strategy-evidence-ui.js'].rawBytes, gzipBytes: out.payload['strategy-core.js'].gzipBytes + out.payload['strategy-evidence-ui.js'].gzipBytes };
out.payload.tradePage = (() => { const files = ['strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js', 'strategy-evidence-ui.js', 'strategy-ui.js']; return { files, rawBytes: files.reduce((s, f) => s + out.payload[f].rawBytes, 0), gzipBytes: files.reduce((s, f) => s + out.payload[f].gzipBytes, 0) }; })();
out.payload.preSplitCheckpoint = { files: ['strategy-engine.js', 'strategy-ui.js'], rawBytes: 312875 + 61062, gzipBytes: 75581 + 16092, note: 'Measured at c6822daf before the 4.6 module split.' };
const outFile = path.join(ROOT, 'docs/audit/vault46/performance-46.json'); fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify({
  workloads: Object.fromEntries(Object.entries(workloads).map(([k, v]) => [k, { baselineMs: v.baseline && v.baseline.medianMs, afterMs: v.after && v.after.medianMs, baselineCpuMs: v.baseline && v.baseline.cpuMedianMs, afterCpuMs: v.after && v.after.cpuMedianMs }])),
  mediumBallast: out.synthetic.quality.medium.boundedBalanced, payload: out.payload,
  equalBudgetMedium: eqEvalMedium.rows.map(r => ({ budget: r.budget, baseBest: r.baseline.bestUtility, afterBest: r.after.bestUtility, baseMs: r.baseline.wallMs, afterMs: r.after.wallMs, afterRecall: r.after.frontierRecall.fraction })),
  equalTimeMedium: eqTimeMedium.rows.map(r => ({ deadlineMs: r.deadlineMs, baseBest: r.baseline.bestUtility, afterBest: r.after.bestUtility, baseEvals: r.baseline.evaluations, afterEvals: r.after.evaluations, baseMs: r.baseline.wallMs, afterMs: r.after.wallMs })),
  presetsFixed: Object.fromEntries(Object.entries(presets.fixedBudget).map(([fx, v]) => [fx, Object.fromEntries(Object.entries(v).map(([p, r]) => [p, { evals: r.evaluations, wallMs: r.wallMs, best: r.bestUtility, regret: r.objectiveRegret, recall: r.frontierRecall.fraction }]))]))
}, null, 1));
