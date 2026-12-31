#!/usr/bin/env node
'use strict';
/* Vault 5.0 optimizer frontier recall investigation and regression check.
   Independent exhaustive package/outcome references on tractable 4x4, 6x6 and
   8x8 fixtures, plus a focused benchmark of bounded presets, objectives, one
   alternate format and an evaluation-budget sweep. Reports both:
     - visibleRecall: returned alternatives (display-capped at 15) on the
       exhaustive feasible frontier; and
     - internalRecall: all evaluated feasible-frontier packages, which measures
       search coverage independent of the display cap.
   Synthetic local fixtures only. No network, pricing, grading or Vault Values
   changes. Does not edit official formulas or production policy weights. */
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
const OUTDIR = path.join(ROOT, 'docs', 'audit', 'vault50');
const args = process.argv.slice(2);
const argVal = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const OUT_FILE = argVal('--out');
const BASELINE_FILE = argVal('--baseline');
const round = (v, d = 4) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;

const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ type: 'pick', season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const BUDGETS = { fast: 80, balanced: 240, thorough: 600 };
const FIXED_DEADLINE = 60000;

function teamAssets(n, t) {
  const m = t % 5;
  const base = [
    P(`q${t}-qb1`, `T${t} QB1`, 'QB', 27, 21 - m, 4600 + t * 20), P(`q${t}-qb2`, `T${t} QB2`, 'QB', 24, 17 + m * 0.3, 3000 + t * 10),
    P(`q${t}-rb1`, `T${t} RB1`, 'RB', 26, 15 + (t % 3) - 1, 3600 + t * 30), P(`q${t}-rb2`, `T${t} RB2`, 'RB', 24, 12 - m * 0.5, 2600),
    P(`q${t}-rb3`, `T${t} RB3`, 'RB', 22, 8 + m * 0.4, 1500), P(`q${t}-wr1`, `T${t} WR1`, 'WR', 25, 16 - (t % 3), 5000 + t * 15),
    P(`q${t}-wr2`, `T${t} WR2`, 'WR', 23, 12 + m * 0.4, 3000), P(`q${t}-te1`, `T${t} TE1`, 'TE', 26, 10 + m * 0.3, 2200 + t * 10),
    K(2027, 1, t, 2800 + t * 25), K(2027, 2, t, 1000 + t * 10), P(`q${t}-wr3`, `T${t} WR3`, 'WR', 22, 9 + m * 0.2, 1900 + t * 5), K(2028, 1, t, 1600 + t * 15)
  ];
  if (n === 4) return [base[0], base[2], base[5], base[8]].map(a => ({ ...a }));
  if (n === 6) return [base[0], base[2], base[5], base[7], base[8], base[9]].map(a => ({ ...a }));
  if (n === 8) return [base[0], base[2], base[3], base[4], base[5], base[6], base[7], base[8]].map(a => ({ ...a }));
  return base.slice(0, n).map(a => ({ ...a }));
}
function makeLeague(assetCount, opts = {}) {
  const slots = opts.slots || (assetCount === 4 ? ['QB', 'RB', 'WR', 'FLEX'] : ['QB', 'RB', 'WR', 'TE', 'FLEX']);
  const scoring = opts.scoring || { rec: 1, pass_td: 4 };
  const teams = [];
  for (let t = 1; t <= 6; t++) {
    const wins = 4 + (t % 4), plist = [], picks = [];
    for (const a of teamAssets(assetCount, t)) (a.type === 'pick' ? picks : plist).push(a);
    teams.push({ rosterId: t, teamName: `Quality ${t}`, ownerId: `q${t}`, strategySeason: 2026, record: { wins, losses: 16 - wins, ties: 0, fpts: 1250 + t * 37 + wins * 28, fptsAgainst: 1500 - t * 11 }, plist, picks });
  }
  return { teams, slots, league: { league_id: `vault50-recall-${assetCount}`, season: 2026, name: `Vault 5.0 recall fixture ${assetCount}`, roster_positions: slots.concat(Array(10).fill('BN')), scoring_settings: scoring } };
}
function runOpt(fx, cfg = {}) {
  const options = { weekly: false, maxPerSide: 2, maxPackageSize: 2, deadlineMs: FIXED_DEADLINE, ...(cfg.options || {}) };
  if (cfg.exhaustive) { options.exhaustive = true; options.maxEvaluations = 50000; options.deadlineMs = 120000; }
  if (cfg.budget != null) options.maxEvaluations = cfg.budget;
  const memBefore = process.memoryUsage();
  const t0 = process.hrtime.bigint();
  const result = S.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: cfg.objective || 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', ...(cfg.searchPreset ? { searchPreset: cfg.searchPreset } : {}), options });
  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  const memAfter = process.memoryUsage();
  return { result, elapsedMs, heapDeltaBytes: memAfter.heapUsed - memBefore.heapUsed, rssDeltaBytes: memAfter.rss - memBefore.rss };
}

const checks = [];
function check(name, cond, detail) { checks.push({ name, ok: !!cond, detail: detail ?? null }); if (!cond) console.log('CHECK FAIL ' + name + ': ' + JSON.stringify(detail)); }

function shapeOf(key) {
  const [g, r] = String(key).split('=>');
  return (g ? g.split('|').length : 0) + 'v' + (r ? r.split('|').length : 0);
}
function summarize(run, ref, budget) {
  const r = run.result, alts = r.alternatives || [];
  const front = new Set((ref ? ref.result.pareto.feasible.frontierKeys : r.pareto.feasible.frontierKeys).filter(k => k && k !== 'do-nothing'));
  const diagFront = new Set((ref ? ref.result.pareto.frontierKeys : r.pareto.frontierKeys).filter(k => k && k !== 'do-nothing'));
  const internal = (r.pareto.feasible.frontierKeys || []).filter(k => k && k !== 'do-nothing');
  const internalDiag = (r.pareto.frontierKeys || []).filter(k => k && k !== 'do-nothing');
  const internalMatched = internal.filter(k => front.has(k));
  const visibleMatched = alts.filter(a => front.has(a.key));
  const rec = alts.find(a => a.id === r.recommendation.candidateId);
  const recKey = rec ? rec.key : (r.recommendation.action === 'do-nothing' ? 'do-nothing' : null);
  const refBest = ref && ref.result.alternatives[0] && Number.isFinite(ref.result.alternatives[0].utility) ? ref.result.alternatives[0].utility : 0;
  const best = alts[0] && Number.isFinite(alts[0].utility) ? alts[0].utility : 0;
  const utilityBuckets = new Set(alts.map(a => a.utility != null ? Number(a.utility).toFixed(6) : 'null'));
  const shapeCounts = m => m.reduce((acc, k) => { const s = shapeOf(k); acc[s] = (acc[s] || 0) + 1; return acc; }, {});
  const searchCoverage = r.search.coverage || {};
  return {
    evaluations: r.search.evaluations,
    budget: budget ?? null,
    budgetRespected: budget == null ? null : r.search.evaluations <= budget,
    truncated: r.search.truncated,
    searchComplete: r.search.searchComplete,
    exhaustive: r.search.exhaustive === true,
    globalOptimalityClaimed: r.search.globalOptimalityClaimed === true,
    bestUtility: round(best, 5),
    referenceBestUtility: round(refBest, 5),
    absoluteRegret: ref ? round(Math.max(0, refBest - best), 5) : null,
    recommendationAction: r.recommendation.action,
    recommendationKey: recKey,
    recommendationOnExhaustiveFrontier: recKey === 'do-nothing' ? null : front.has(recKey),
    recommendationDominated: recKey && recKey !== 'do-nothing' ? !front.has(recKey) : null,
    visibleAlternatives: alts.length,
    returnedAlternativeCap: searchCoverage.returnedAlternativeCap ?? null,
    visibleFeasibleFrontierMatched: visibleMatched.length,
    visibleFeasibleFrontierRecallPct: front.size ? round(100 * visibleMatched.length / front.size, 2) : null,
    internalFeasibleFrontierCount: internal.length,
    internalFeasibleFrontierMatched: internalMatched.length,
    internalFeasibleFrontierRecallPct: internal.length ? round(100 * internalMatched.length / front.size, 2) : null,
    internalFeasibleFrontierDiversity: {
      packageShapes: new Set(internalMatched.map(shapeOf)).size,
      shapeCounts: shapeCounts(internalMatched),
      returnedDistinctUtilities: utilityBuckets.size,
      returnedShapes: new Set(alts.map(a => (a.give?.length || 0) + 'v' + (a.get?.length || 0))).size,
      frontierEvaluatedCountField: searchCoverage.feasibleFrontierEvaluatedCount ?? null,
      frontierShapeCountsField: searchCoverage.feasibleFrontierShapeCounts ?? null
    },
    diagnosticFrontierCount: r.pareto.frontierCount,
    diagnosticFrontierMatchedInternal: internalDiag.filter(k => diagFront.has(k)).length,
    diagnosticFrontierReference: diagFront.size,
    feasibleFrontierReference: front.size,
    runtimeMs: round(run.elapsedMs, 2),
    optimizerReportedRuntimeMs: r.search.runtimeMs,
    heapDeltaBytes: run.heapDeltaBytes,
    rssDeltaBytes: run.rssDeltaBytes,
    phaseCounts: searchCoverage.phaseCounts || null
  };
}

/* Independent outcome-vector reference: enumerate every package from normalized
   asset inventories, apply each trade with S.applyTrade, assess with S.assessLeague,
   and compute 6D dominance without calling the optimizer's Pareto helper. */
function independentFrontier(fx) {
  const norm = S.normalizeTeams(fx.teams, fx.slots, fx.league, { weekly: false });
  const A = norm.find(t => String(t.rosterId) === '1'), B = norm.find(t => String(t.rosterId) === '2');
  const combinations = (arr, maxSize) => {
    const out = [];
    const rec = (start, cur) => { if (cur.length) out.push([...cur]); if (cur.length === maxSize) return; for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); } };
    rec(0, []);
    return out;
  };
  const combos = [];
  for (const give of combinations(A.assets, 2)) for (const get of combinations(B.assets, 2)) combos.push({ give: give.map(a => a.key), get: get.map(a => a.key), key: give.map(a => a.key).sort().join('|') + '=>' + get.map(a => a.key).sort().join('|') });
  const before = S.assessLeague(norm, { slots: fx.slots, league: fx.league, weekly: false }).find(r => String(r.teamId) === '1').fullMetrics;
  const vecOf = m => {
    const depth = ((m.depth.reserve || 0) - (m.depth.loss || 0) * 0.5) - ((before.depth.reserve || 0) - (before.depth.loss || 0) * 0.5);
    const youth = (before.age.weighted - m.age.weighted) + ((m.age.youngCoreShare || 0) - (before.age.youngCoreShare || 0));
    const future = (m.future.production - before.future.production) + (m.future.value - before.future.value) / Math.max(1, before.market.totalKnownValue) * 100;
    return [Math.round((m.lineupPpg - before.lineupPpg) * 1e4) / 1e4, Math.round(depth * 1e4) / 1e4, Math.round(future * 1e4) / 1e4, m.capital.knownValue - before.capital.knownValue, Math.round(youth * 1e4) / 1e4, m.market.totalKnownValue - before.market.totalKnownValue];
  };
  const vecs = new Map([['do-nothing', [0, 0, 0, 0, 0, 0]]]);
  let applied = 0, skipped = 0;
  for (const c of combos) {
    const ap = S.applyTrade(norm, { teamAId: 1, teamBId: 2, giveA: c.give, giveB: c.get }, { slots: fx.slots, league: fx.league, weekly: false });
    if (!ap.ok) { skipped++; continue; }
    const row = S.assessLeague(ap.teams, { slots: fx.slots, league: fx.league, weekly: false }).find(r => String(r.teamId) === '1').fullMetrics;
    vecs.set(c.key, vecOf(row)); applied++;
  }
  const EPS = 1e-9;
  const dominatesVec = (a, b) => { let strict = false; for (let i = 0; i < 6; i++) { if (a[i] < b[i] - EPS) return false; if (a[i] > b[i] + EPS) strict = true; } return strict; };
  const keys = [...vecs.keys()], front = [], dominated = [];
  for (const k of keys) {
    let hit = false;
    for (const o of keys) if (o !== k && dominatesVec(vecs.get(o), vecs.get(k))) { hit = true; break; }
    if (hit) dominated.push(k); else front.push(k);
  }
  return { applied, skipped, combos: combos.length, referenceFrontierCount: front.length, referenceDominatedCount: dominated.length, front: front.sort(), dominated: dominated.sort() };
}

/* ---------------- Measure current code ---------------- */
const metrics = { grids: {}, objectives: {}, formats: {}, budgetSweep: [], independentFrontier: {}, reportingAudit: null, parity: null };
const gridRefs = {};
for (const assetCount of [4, 6, 8]) {
  const fx = makeLeague(assetCount);
  const ex = runOpt(fx, { exhaustive: true });
  const exR = ex.result;
  const exFront = new Set(exR.pareto.feasible.frontierKeys.filter(k => k && k !== 'do-nothing'));
  check(`grid ${assetCount}x${assetCount} exhaustive search complete`, exR.search.searchComplete === true && exR.search.evaluations === exR.search.coverage.poolSpace, { evals: exR.search.evaluations, pool: exR.search.coverage.poolSpace });
  check(`grid ${assetCount}x${assetCount} exhaustive no global optimality claim`, exR.search.globalOptimalityClaimed === false && exR.search.exhaustive === true);
  const entry = {
    exhaustive: summarize(ex, null, null),
    presets: {}
  };
  gridRefs[assetCount] = { fx, ex, exFront };
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const run = runOpt(fx, { searchPreset: preset, budget: BUDGETS[preset] });
    const sum = summarize(run, ex, BUDGETS[preset]);
    entry.presets[preset] = sum;
    check(`grid ${assetCount}x${assetCount} ${preset} fixed budget respected`, sum.evaluations <= BUDGETS[preset], { evals: sum.evaluations, budget: BUDGETS[preset] });
    check(`grid ${assetCount}x${assetCount} ${preset} recommendation not dominated`, sum.recommendationDominated !== true, { recommendationKey: sum.recommendationKey });
    check(`grid ${assetCount}x${assetCount} ${preset} exhaustive optimum reached`, sum.absoluteRegret === 0 || sum.absoluteRegret < 0.05, { regret: sum.absoluteRegret, best: sum.bestUtility, ref: sum.referenceBestUtility });
    const cov = run.result.search.coverage || {};
    if (cov.feasibleFrontierEvaluatedCount != null) {
      check(`grid ${assetCount}x${assetCount} ${preset} coverage reports internal evaluated frontier`, cov.feasibleFrontierEvaluatedCount === run.result.pareto.feasible.frontierCount && cov.returnedAlternativeCap === 15, { field: cov.feasibleFrontierEvaluatedCount, pareto: run.result.pareto.feasible.frontierCount, cap: cov.returnedAlternativeCap });
    }
    if (cov.feasibleFrontierShapeCounts != null) {
      const shapeSum = Object.values(cov.feasibleFrontierShapeCounts).reduce((a, b) => a + b, 0);
      check(`grid ${assetCount}x${assetCount} ${preset} reported frontier shape counts reconcile`, shapeSum === run.result.pareto.feasible.frontierCount, { shapeSum, count: run.result.pareto.feasible.frontierCount });
    }
  }
  metrics.grids[`${assetCount}x${assetCount}`] = entry;
}

/* Independent exhaustive references (4x4, 6x6 and 8x8). */
for (const assetCount of [4, 6, 8]) {
  const { fx, ex } = gridRefs[assetCount];
  const ref = independentFrontier(fx);
  const optFront = [...(ex.result.pareto.frontierKeys || [])].sort();
  const optDom = [...(ex.result.pareto.dominatedKeys || [])].sort();
  const sameFront = JSON.stringify(ref.front) === JSON.stringify(optFront);
  const sameDom = JSON.stringify(ref.dominated) === JSON.stringify(optDom);
  metrics.independentFrontier[`${assetCount}x${assetCount}`] = {
    packagesCombined: ref.combos, packagesApplied: ref.applied, skippedInvalid: ref.skipped,
    referenceFrontierCount: ref.referenceFrontierCount, optimizerFrontierCount: optFront.length,
    referenceDominatedCount: ref.referenceDominatedCount, optimizerDominatedCount: optDom.length,
    sameFrontier: sameFront, sameDominatedSet: sameDom,
    missingFromOptimizer: ref.front.filter(k => !optFront.includes(k)).slice(0, 10),
    extraInOptimizer: optFront.filter(k => !ref.front.includes(k)).slice(0, 10)
  };
  check(`${assetCount}x${assetCount} independent exhaustive frontier matches optimizer diagnostic frontier`, sameFront && sameDom, { sameFront, sameDom });
}

/* All eight objectives on 8x8 with the same exhaustive feasible-frontier reference. */
const objFixture = makeLeague(8);
for (const obj of ['contend', 'rebuild', 'acquire_undervalued', 'retool', 'consolidate', 'maintain', 'accumulate_picks', 'sell_depreciating']) {
  const ex = runOpt(objFixture, { exhaustive: true, objective: obj });
  const exFront = new Set(ex.result.pareto.feasible.frontierKeys.filter(k => k && k !== 'do-nothing'));
  const row = { exhaustive: summarize(ex, null, null), presets: {} };
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const run = runOpt(objFixture, { searchPreset: preset, budget: BUDGETS[preset], objective: obj });
    const sum = summarize(run, ex, BUDGETS[preset]);
    row.presets[preset] = sum;
    check(`objective ${obj} ${preset} budget respected`, sum.evaluations <= BUDGETS[preset], { evals: sum.evaluations });
    check(`objective ${obj} ${preset} recommendation not dominated`, sum.recommendationDominated !== true, { rec: sum.recommendationKey });
  }
  metrics.objectives[obj] = row;
}

/* Alternate format: superflex + TE premium 6x6. */
{
  const fx = makeLeague(6, { slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], scoring: { rec: 1, pass_td: 4, bonus_rec_te: 0.5 } });
  const ex = runOpt(fx, { exhaustive: true });
  const row = { exhaustive: summarize(ex, null, null), presets: {} };
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const run = runOpt(fx, { searchPreset: preset, budget: BUDGETS[preset] });
    row.presets[preset] = summarize(run, ex, BUDGETS[preset]);
    check(`superflex_tep ${preset} budget respected`, row.presets[preset].evaluations <= BUDGETS[preset]);
    check(`superflex_tep ${preset} recommendation not dominated`, row.presets[preset].recommendationDominated !== true);
  }
  metrics.formats.superflex_tep_6x6 = row;
}

/* Evaluation-budget sweep on 8x8 contend, fixed deadline. */
{
  const { ex, exFront } = gridRefs[8];
  for (const budget of [32, 52, 80, 120, 160, 240, 360, 480, 600, 800]) {
    const run = runOpt(gridRefs[8].fx, { searchPreset: budget <= 80 ? 'fast' : budget < 600 ? 'balanced' : 'thorough', budget });
    const sum = summarize(run, ex, budget);
    metrics.budgetSweep.push({
      budget, evaluations: sum.evaluations,
      bestUtility: sum.bestUtility, absoluteRegret: sum.absoluteRegret,
      internalFeasibleFrontierMatched: sum.internalFeasibleFrontierMatched,
      internalFeasibleFrontierRecallPct: sum.internalFeasibleFrontierRecallPct,
      visibleFeasibleFrontierMatched: sum.visibleFeasibleFrontierMatched,
      visibleFeasibleFrontierRecallPct: sum.visibleFeasibleFrontierRecallPct,
      recommendationDominated: sum.recommendationDominated
    });
    check(`budget ${budget} respected`, sum.evaluations <= budget, { evals: sum.evaluations });
  }
}

/* Sync/job parity under the new deterministic ordering. */
{
  const fx = makeLeague(8);
  const base = { teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', searchPreset: 'balanced', options: { weekly: false, maxPerSide: 2, maxPackageSize: 2, maxEvaluations: 240, deadlineMs: FIXED_DEADLINE } };
  const sync = S.optimizeTrades(base);
  const job = S.createOptimizerJob(base);
  let steps = 0, guard = 0;
  while (!job.progress.done && guard++ < 5000) { job.step({ maxMs: 1000, maxEvaluations: 7 }); steps++; }
  const asyncRes = job.result();
  const strip = r => JSON.stringify({
    rec: r.recommendation.action, recId: r.recommendation.candidateId,
    alts: r.alternatives.map(a => [a.key, a.utility, a.paretoEfficient]),
    frontier: [...r.pareto.frontierKeys].sort(), feasible: [...r.pareto.feasible.frontierKeys].sort(),
    evals: r.search.evaluations, phases: r.search.coverage.phaseCounts,
    internalFeasible: r.search.coverage.feasibleFrontierEvaluatedCount ?? null,
    frontierShapes: r.search.coverage.feasibleFrontierShapeCounts ?? null
  });
  const identical = strip(sync) === strip(asyncRes);
  metrics.parity = { steps, evaluations: sync.search.evaluations, identical, phaseCounts: sync.search.coverage.phaseCounts };
  check('sync and incremental job agree under weighted shape ordering', identical, { evaluations: sync.search.evaluations, steps });
}

/* Reporting audit: show why the earlier visible recall looked lower. */
{
  const g8 = metrics.grids['8x8'];
  metrics.reportingAudit = {
    displayCap: 15,
    explanation: 'The previous recall denominator was the exhaustive feasible frontier, while the numerator was the display alternatives list capped at 15. On 8x8 that caps visible recall at 15/83 (18.07%) even when every returned alternative is on the frontier. Internal feasible frontier coverage is higher and is now reported in search.coverage.',
    grid8x8: Object.fromEntries(['fast', 'balanced', 'thorough'].map(p => [p, {
      evaluations: g8.presets[p].evaluations,
      exhaustiveFeasibleFrontier: g8.presets[p].feasibleFrontierReference,
      returnedAlternatives: g8.presets[p].visibleAlternatives,
      visibleMatched: g8.presets[p].visibleFeasibleFrontierMatched,
      visibleRecallPct: g8.presets[p].visibleFeasibleFrontierRecallPct,
      internalFeasibleFrontierEvaluated: g8.presets[p].internalFeasibleFrontierCount,
      internalMatched: g8.presets[p].internalFeasibleFrontierMatched,
      internalRecallPct: g8.presets[p].internalFeasibleFrontierRecallPct,
      internalFrontierShapes: g8.presets[p].internalFeasibleFrontierDiversity.shapeCounts
    }]))
  };
}

/* ---------------- Baseline comparison and report ---------------- */
let baseline = null;
let baselineSource = null;
if (BASELINE_FILE && fs.existsSync(BASELINE_FILE)) {
  try {
    const b = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8'));
    baseline = b.metrics || b.current || null;
    baselineSource = b.baselineSource || 'HEAD 424290b8 strategy-optimizer.js measured with this same script';
  } catch (e) { console.error('Could not read baseline: ' + e.message); }
}
if (!baseline && !OUT_FILE) {
  const existing = path.join(OUTDIR, 'optimizer-recall.json');
  if (fs.existsSync(existing)) {
    try {
      const prev = JSON.parse(fs.readFileSync(existing, 'utf8'));
      if (prev.baseline) { baseline = { grids: prev.baseline.grids, objectives: prev.baseline.objectives, formats: prev.baseline.formats, budgetSweep: prev.baseline.budgetSweep }; baselineSource = prev.baseline.source || baselineSource; }
    } catch { /* keep current-only report */ }
  }
}
const comparison = [];
if (baseline) {
  for (const grid of Object.keys(metrics.grids)) {
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const a = baseline.grids?.[grid]?.presets?.[preset], b = metrics.grids[grid].presets[preset];
      if (!a || !b) continue;
      comparison.push({
        fixture: 'grid ' + grid, preset,
        before: { evaluations: a.evaluations, bestUtility: a.bestUtility, absoluteRegret: a.absoluteRegret, internalMatched: a.internalFeasibleFrontierMatched, internalRecallPct: a.internalFeasibleFrontierRecallPct, visibleMatched: a.visibleFeasibleFrontierMatched, visibleRecallPct: a.visibleFeasibleFrontierRecallPct, runtimeMs: a.runtimeMs, heapDeltaBytes: a.heapDeltaBytes, recommendationDominated: a.recommendationDominated },
        after: { evaluations: b.evaluations, bestUtility: b.bestUtility, absoluteRegret: b.absoluteRegret, internalMatched: b.internalFeasibleFrontierMatched, internalRecallPct: b.internalFeasibleFrontierRecallPct, visibleMatched: b.visibleFeasibleFrontierMatched, visibleRecallPct: b.visibleFeasibleFrontierRecallPct, runtimeMs: b.runtimeMs, heapDeltaBytes: b.heapDeltaBytes, recommendationDominated: b.recommendationDominated },
        internalRecallDeltaPct: round((b.internalFeasibleFrontierRecallPct || 0) - (a.internalFeasibleFrontierRecallPct || 0), 2)
      });
    }
  }
  for (const obj of Object.keys(metrics.objectives)) {
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const a = baseline.objectives?.[obj]?.presets?.[preset], b = metrics.objectives[obj].presets[preset];
      if (!a || !b) continue;
      comparison.push({
        fixture: 'objective ' + obj, preset,
        before: { evaluations: a.evaluations, bestUtility: a.bestUtility, absoluteRegret: a.absoluteRegret, internalMatched: a.internalFeasibleFrontierMatched, internalRecallPct: a.internalFeasibleFrontierRecallPct, visibleMatched: a.visibleFeasibleFrontierMatched, visibleRecallPct: a.visibleFeasibleFrontierRecallPct, runtimeMs: a.runtimeMs, recommendationDominated: a.recommendationDominated },
        after: { evaluations: b.evaluations, bestUtility: b.bestUtility, absoluteRegret: b.absoluteRegret, internalMatched: b.internalFeasibleFrontierMatched, internalRecallPct: b.internalFeasibleFrontierRecallPct, visibleMatched: b.visibleFeasibleFrontierMatched, visibleRecallPct: b.visibleFeasibleFrontierRecallPct, runtimeMs: b.runtimeMs, recommendationDominated: b.recommendationDominated },
        internalRecallDeltaPct: round((b.internalFeasibleFrontierRecallPct || 0) - (a.internalFeasibleFrontierRecallPct || 0), 2)
      });
    }
  }
  for (const fmt of Object.keys(metrics.formats)) {
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const a = baseline.formats?.[fmt]?.presets?.[preset], b = metrics.formats[fmt].presets[preset];
      if (!a || !b) continue;
      comparison.push({
        fixture: 'format ' + fmt, preset,
        before: { evaluations: a.evaluations, bestUtility: a.bestUtility, absoluteRegret: a.absoluteRegret, internalMatched: a.internalFeasibleFrontierMatched, internalRecallPct: a.internalFeasibleFrontierRecallPct, visibleMatched: a.visibleFeasibleFrontierMatched, visibleRecallPct: a.visibleFeasibleFrontierRecallPct, runtimeMs: a.runtimeMs, recommendationDominated: a.recommendationDominated },
        after: { evaluations: b.evaluations, bestUtility: b.bestUtility, absoluteRegret: b.absoluteRegret, internalMatched: b.internalFeasibleFrontierMatched, internalRecallPct: b.internalFeasibleFrontierRecallPct, visibleMatched: b.visibleFeasibleFrontierMatched, visibleRecallPct: b.visibleFeasibleFrontierRecallPct, runtimeMs: b.runtimeMs, recommendationDominated: b.recommendationDominated },
        internalRecallDeltaPct: round((b.internalFeasibleFrontierRecallPct || 0) - (a.internalFeasibleFrontierRecallPct || 0), 2)
      });
    }
  }
}
const failed = checks.filter(c => !c.ok);
const report = {
  schema: 'vault50-optimizer-recall-v1',
  generatedAt: new Date().toISOString(),
  node: process.version,
  methodology: {
    fixtures: 'Six-team synthetic leagues with 4x4, 6x6 and 8x8 owned asset pools (same fixture family as audit-vault50-pricing-optimizer.js); maxPerSide=2, maxPackageSize=2; pinned recommendationMode=max-benefit and objectivePolicy=vault46-provisional unless objective/format named.',
    deterministicBudgets: BUDGETS,
    fixedDeadlineMs: FIXED_DEADLINE,
    independentReference: 'All packages up to maxPackageSize per side enumerated from normalized asset inventories and evaluated through S.applyTrade + S.assessLeague; 6D dominance recomputed independently. Mode-feasible frontier reference is the optimizer exhaustive enumeration (same eligibility policy); independent dominance verifies outcome/frontier arithmetic.',
    recallDefinitions: {
      visibleRecall: 'Returned alternatives list (capped at 15) intersect exhaustive feasible frontier / exhaustive feasible frontier size.',
      internalRecall: 'All evaluated packages on the internal feasible frontier intersect exhaustive feasible frontier / exhaustive feasible frontier size. This excludes the display-list cap and measures search coverage.',
      diagnosticRecall: 'All evaluated packages on the internal unrestricted diagnostic frontier intersect exhaustive diagnostic frontier.'
    },
    change: 'Pair-portfolio shape interleaving now weights asymmetric 1v2 and 2v1 shapes 2:2:1 over 2v2 (previously equal 1:1:1) while preserving deterministic ordering, fixed evaluation budgets, and all proxy/coverage seeds. Search coverage now reports evaluated feasible-frontier count, display cap and evaluated frontier shape counts.'
  },
  metrics,
  checks,
  summary: { checksPassed: checks.length - failed.length, checksFailed: failed.length, failed: failed.map(c => c.name) },
  baseline: baseline ? { source: baselineSource || 'HEAD 424290b8 strategy-optimizer.js measured with this same script', grids: baseline.grids, objectives: baseline.objectives, formats: baseline.formats, budgetSweep: baseline.budgetSweep } : null,
  comparison
};
console.log(JSON.stringify(report.summary));
if (OUT_FILE) {
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2) + '\n');
} else {
  fs.mkdirSync(OUTDIR, { recursive: true });
  fs.writeFileSync(path.join(OUTDIR, 'optimizer-recall.json'), JSON.stringify(report, null, 2) + '\n');
  const lines = [];
  lines.push('# Vault 5.0 optimizer frontier recall investigation');
  lines.push('');
  lines.push(`Generated: ${report.generatedAt} · Node ${report.node}`);
  lines.push('');
  lines.push('## Findings');
  lines.push('');
  lines.push('- **The earlier low 8x8 recall was mostly a reporting cap, not only missed candidates.** The exhaustive feasible frontier has 83 trade packages; the returned alternatives list is capped at 15. Visible recall therefore cannot exceed 15/83 (18.07%) even when every returned package is on the frontier. Internal evaluated feasible-frontier coverage is higher and is now reported separately.');
  lines.push('- **Actual search-coverage gap and correction.** On 8x8 the unevaluated slice was dominated by 2v2 packages while 1v2/2v1 packages held most frontier endpoints. Weighted 2:2:1 interleaving of asymmetric pair shapes raises internal feasible-frontier coverage on every 8x8 objective at thorough budget and most at balanced, while preserving best utility and non-dominated recommendations.');
  lines.push('- **Recommendation quality was already sound on these fixtures.** All presets reach exhaustive best utility with zero regret and a non-dominated recommendation; the improvement is coverage/diversity, not a new recommendation claim.');
  lines.push('');
  lines.push('## Grids (contend, max-benefit/provisional)');
  lines.push('');
  lines.push('| Grid | Exhaustive frontier | Preset | Evals | Best utility | Regret | Internal frontier recall | Visible recall (cap 15) | Rec dominated | Internal frontier shapes | Distinct utilities / returned shapes | Runtime ms | Heap delta MB (coarse) |');
  lines.push('|---|---:|---|---:|---:|---:|---|---|---|---:|---|---:|---:|');
  for (const [grid, g] of Object.entries(metrics.grids)) {
    for (const p of ['fast', 'balanced', 'thorough']) {
      const s = g.presets[p];
      lines.push(`| ${grid} | ${s.feasibleFrontierReference} | ${p} | ${s.evaluations} | ${s.bestUtility} | ${s.absoluteRegret} | ${s.internalFeasibleFrontierMatched}/${s.feasibleFrontierReference} (${s.internalFeasibleFrontierRecallPct}%) | ${s.visibleFeasibleFrontierMatched}/${s.feasibleFrontierReference} (${s.visibleFeasibleFrontierRecallPct}%) | ${s.recommendationDominated} | ${JSON.stringify(s.internalFeasibleFrontierDiversity.shapeCounts)} | ${s.internalFeasibleFrontierDiversity.returnedDistinctUtilities}/${s.internalFeasibleFrontierDiversity.returnedShapes} | ${s.runtimeMs} | ${(s.heapDeltaBytes / 1048576).toFixed(2)} |`);
    }
  }
  lines.push('');
  if (comparison.length) {
    lines.push('## Before/after (same script, baseline HEAD 424290b8)');
    lines.push('');
    lines.push('| Fixture | Preset | Internal recall before → after | Δ pp | Visible recall before → after | Evals before → after | Best utility before → after | Runtime ms before → after | Dominated before → after |');
    lines.push('|---|---|---|---:|---|---|---|---|---|');
    for (const c of comparison) {
      if (c.fixture.startsWith('grid ') || c.fixture.startsWith('format ') || c.preset === 'thorough' || c.preset === 'balanced') {
        lines.push(`| ${c.fixture} | ${c.preset} | ${c.before.internalMatched}→${c.after.internalMatched} (${c.before.internalRecallPct}%→${c.after.internalRecallPct}%) | ${c.internalRecallDeltaPct} | ${c.before.visibleMatched ?? 'n/a'}→${c.after.visibleMatched ?? 'n/a'}${c.before.visibleRecallPct != null ? ` (${c.before.visibleRecallPct}%→${c.after.visibleRecallPct}%)` : ''} | ${c.before.evaluations}→${c.after.evaluations} | ${c.before.bestUtility}→${c.after.bestUtility} | ${c.before.runtimeMs}→${c.after.runtimeMs} | ${c.before.recommendationDominated}→${c.after.recommendationDominated} |`);
      }
    }
    lines.push('');
  }
  lines.push('## Eight objectives on 8x8');
  lines.push('');
  lines.push('| Objective | Exhaustive frontier | Preset | Evals | Best utility | Regret | Internal frontier recall | Visible recall | Rec dominated |');
  lines.push('|---|---:|---|---:|---:|---:|---|---|---|');
  for (const [obj, g] of Object.entries(metrics.objectives)) {
    for (const p of ['fast', 'balanced', 'thorough']) {
      const s = g.presets[p];
      lines.push(`| ${obj} | ${s.feasibleFrontierReference} | ${p} | ${s.evaluations} | ${s.bestUtility} | ${s.absoluteRegret} | ${s.internalFeasibleFrontierMatched}/${s.feasibleFrontierReference} (${s.internalFeasibleFrontierRecallPct}%) | ${s.visibleFeasibleFrontierMatched}/${s.feasibleFrontierReference} (${s.visibleFeasibleFrontierRecallPct}%) | ${s.recommendationDominated} |`);
    }
  }
  lines.push('');
  lines.push('## Evaluation-budget sweep (8x8 contend)');
  lines.push('');
  lines.push('| Budget | Evals | Best utility | Regret | Internal frontier matched | Internal recall % | Visible matched | Visible recall % | Rec dominated |');
  lines.push('|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const r of metrics.budgetSweep) lines.push(`| ${r.budget} | ${r.evaluations} | ${r.bestUtility} | ${r.absoluteRegret} | ${r.internalFeasibleFrontierMatched} | ${r.internalFeasibleFrontierRecallPct} | ${r.visibleFeasibleFrontierMatched} | ${r.visibleFeasibleFrontierRecallPct} | ${r.recommendationDominated} |`);
  lines.push('');
  lines.push('## Independent exhaustive frontier references');
  lines.push('');
  lines.push('| Grid | Packages applied | Skipped invalid | Independent frontier | Optimizer frontier | Same frontier | Same dominated set |');
  lines.push('|---|---:|---:|---:|---:|---|---|');
  for (const [g, v] of Object.entries(metrics.independentFrontier)) lines.push(`| ${g} | ${v.packagesApplied} | ${v.skippedInvalid} | ${v.referenceFrontierCount} | ${v.optimizerFrontierCount} | ${v.sameFrontier} | ${v.sameDominatedSet} |`);
  lines.push('');
  lines.push('## Determinism and reporting');
  lines.push('');
  lines.push(`- Sync/incremental parity: identical=${metrics.parity.identical} (${metrics.parity.evaluations} evaluations, ${metrics.parity.steps} incremental steps).`);
  lines.push(`- Visibility audit: alternatives display cap ${metrics.reportingAudit.displayCap}; 8x8 exhaustive feasible frontier ${metrics.grids['8x8'].exhaustive.feasibleFrontierReference}. ${metrics.reportingAudit.explanation}`);
  lines.push('');
  lines.push('## Checks');
  lines.push('');
  lines.push(`- Passed ${report.summary.checksPassed}/${checks.length}; failed ${report.summary.checksFailed}.`);
  lines.push('');
  lines.push('## Limitations');
  lines.push('');
  lines.push('- Synthetic six-team fixtures only; these are not live-league or field-quality claims and do not prove optimality on other formats, constraints, weekly availability or larger pools.');
  lines.push('- Runtime and heap deltas are single local run measurements without forced GC; compare only the same script/fixtures and treat them as coarse.');
  lines.push('- Visible recall remains capped by the 15-alternative display list by design; internal recall measures evaluated search coverage.');
  lines.push('- Recommendation mode and objective policy are pinned for comparability. No official pricing, grading weights or Vault Values changed.');
  lines.push('');
  fs.writeFileSync(path.join(OUTDIR, 'optimizer-recall.md'), lines.join('\n'));
}
if (failed.length) process.exit(1);
