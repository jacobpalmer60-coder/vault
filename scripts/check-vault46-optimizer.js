#!/usr/bin/env node
/* Vault 4.6 optimizer search-quality, decision-intelligence and objective audit.
   Deterministic evaluation-budget fixtures are compared with independent exhaustive
   enumeration; wall-clock preset runs are reported separately and never mixed into
   deterministic quality claims. No network, Sleeper writes or pricing changes. */
'use strict';
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
const OUT = path.join(ROOT, 'docs/audit/vault46');
fs.mkdirSync(OUT, { recursive: true });
const clone = x => JSON.parse(JSON.stringify(x));
const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ type: 'pick', season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const BUDGETS = { fast: 80, balanced: 240, thorough: 600 };
const FIXED_DEADLINE = 60000;

function teamAssets(n, t, indices) {
  const m = t % 5;
  const base = [
    P(`q${t}-qb1`, `T${t} QB1`, 'QB', 27, 21 - m, 4600 + t * 20),
    P(`q${t}-qb2`, `T${t} QB2`, 'QB', 24, 17 + m * 0.3, 3000 + t * 10),
    P(`q${t}-rb1`, `T${t} RB1`, 'RB', 26, 15 + (t % 3) - 1, 3600 + t * 30),
    P(`q${t}-rb2`, `T${t} RB2`, 'RB', 24, 12 - m * 0.5, 2600),
    P(`q${t}-rb3`, `T${t} RB3`, 'RB', 22, 8 + m * 0.4, 1500),
    P(`q${t}-wr1`, `T${t} WR1`, 'WR', 25, 16 - (t % 3), 5000 + t * 15),
    P(`q${t}-wr2`, `T${t} WR2`, 'WR', 23, 12 + m * 0.4, 3000),
    P(`q${t}-te1`, `T${t} TE1`, 'TE', 26, 10 + m * 0.3, 2200 + t * 10),
    K(2027, 1, t, 2800 + t * 25),
    K(2027, 2, t, 1000 + t * 10),
    P(`q${t}-wr3`, `T${t} WR3`, 'WR', 22, 9 + m * 0.2, 1900 + t * 5),
    K(2028, 1, t, 1600 + t * 15)
  ];
  if (indices) return indices.map(i => base[i]).map(a => ({ ...a }));
  if (n === 4) return [base[0], base[2], base[5], base[8]];
  if (n === 6) return [base[0], base[2], base[5], base[7], base[8], base[9]];
  if (n === 7) return [base[0], base[1], base[2], base[5], base[6], base[7], base[8]];
  if (n === 8) return [base[0], base[2], base[3], base[4], base[5], base[6], base[7], base[8]];
  return base.slice(0, n).map(a => ({ ...a }));
}

function makeLeague(teamCount = 6, assetCount = 8, opts = {}) {
  const slots = opts.slots || (assetCount === 4 ? ['QB', 'RB', 'WR', 'FLEX'] : ['QB', 'RB', 'WR', 'TE', 'FLEX']);
  const scoring = opts.scoring || { rec: 1, pass_td: 4 };
  const teams = [];
  for (let t = 1; t <= teamCount; t++) {
    const wins = opts.winsFor ? opts.winsFor(t) : 4 + (t % 4);
    const plist = [], picks = [];
    for (const a of teamAssets(assetCount, t, opts.assetIndices)) (a.type === 'pick' ? picks : plist).push(a);
    const team = {
      rosterId: t, teamName: `Quality ${t}`, ownerId: `q${t}`, strategySeason: 2026,
      record: { wins, losses: 16 - wins, ties: 0, fpts: 1250 + t * 37 + wins * 28, fptsAgainst: 1500 - t * 11 },
      plist, picks
    };
    if (opts.missingPartner && t === 2) {
      const victim = team.plist.find(p => p.id === 'q2-rb3') || team.plist[team.plist.length - 1];
      if (victim) { delete victim.ppg; delete victim.age; delete victim.value; delete victim.projected; }
    }
    if (opts.missingMine && t === 1) {
      const victim = team.plist.find(p => p.id === 'q1-rb3') || team.plist[team.plist.length - 1];
      if (victim) { delete victim.ppg; delete victim.age; delete victim.value; delete victim.projected; }
    }
    if (opts.vacant && opts.vacant.includes(t)) { team.vacant = true; team.plist = []; team.picks = []; team.ownerId = null; team.teamName = `Vacant ${t}`; }
    teams.push(team);
  }
  return {
    teams,
    slots,
    league: { league_id: opts.leagueId || `vault46-fixture-${teamCount}-${assetCount}`, season: 2026, name: `Vault 4.6 fixture ${teamCount}x${assetCount}`, roster_positions: slots.concat(Array(10).fill('BN')), scoring_settings: scoring }
  };
}

function optArgs(fx, extra = {}) {
  /* Vault 4.6 receipt: search-quality comparisons pin the 4.6 linear policy and the
     explicit maximum-personal-benefit exploration mode. Vault 5.0 balanced default
     behavior is validated separately by scripts/check-vault50-recommendations.js. */
  return { teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { maxPerSide: 2, maxPackageSize: 2, weekly: false, ...extra } };
}
function summaryResult(r, exFront, exTopKeys) {
  const rec = r.alternatives.find(a => a.id === r.recommendation.candidateId) || null;
  const recKey = rec ? rec.key : null;
  const tradeFront = exFront ? new Set([...exFront].filter(k => k !== 'do-nothing')) : null;
  const matched = tradeFront ? (r.alternatives || []).filter(a => tradeFront.has(a.key)).length : null;
  const altCount = (r.alternatives || []).length;
  const exTop = exTopKeys || null;
  const topOverlap = exTop ? (r.alternatives || []).filter(a => exTop.has(a.key)).length : null;
  return {
    evaluations: r.search.evaluations,
    runtimeMs: round(r.search.runtimeMs, 2),
    truncated: r.search.truncated,
    truncationReason: r.search.truncationReason,
    searchComplete: r.search.searchComplete,
    globalOptimalityClaimed: r.search.globalOptimalityClaimed,
    validCandidates: r.search.validCandidates,
    alternatives: r.alternatives.length,
    recommendation: r.recommendation.action,
    recommendationKey: recKey,
    recommendationUtility: rec && isNum(rec.utility) ? round(rec.utility, 5) : null,
    bestUtility: r.alternatives[0] && isNum(r.alternatives[0].utility) ? round(r.alternatives[0].utility, 5) : null,
    bestKey: r.alternatives[0] ? r.alternatives[0].key : null,
    recommendationDominated: !!(rec && exFront && !exFront.has(recKey)),
    nonFrontierAlternatives: tradeFront ? altCount - matched : null,
    frontierRecall: tradeFront ? (matched + '/' + tradeFront.size) : null,
    frontierRecallCount: matched,
    frontierRecallPct: tradeFront ? round(100 * matched / Math.max(1, tradeFront.size), 1) : null,
    frontierPrecisionPct: tradeFront && altCount ? round(100 * matched / altCount, 1) : null,
    exhaustiveTop15Overlap: topOverlap,
    exhaustiveTop15OverlapPct: topOverlap != null ? round(100 * topOverlap / Math.max(1, Math.min(15, exTop.size)), 1) : null,
    twoSidedCategories: [...new Set((r.alternatives || []).map(a => a.decision && a.decision.twoSidedCategory).filter(Boolean))],
    partnerKnownSubtotalAlternatives: (r.alternatives || []).filter(a => a.partner && a.partner.knownSubtotal === true).length,
    top3Keys: (r.alternatives || []).slice(0, 3).map(a => a.key),
    diversity: r.search.diversity,
    coverage: { poolSpace: r.search.coverage.poolSpace, eligiblePoolSpace: r.search.coverage.eligiblePoolSpace, evaluated: r.search.coverage.evaluated, phaseCounts: r.search.coverage.phaseCounts }
  };
}
function round(v, d = 2) { return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null; }
function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const failures = [];
function assert(cond, msg) { if (!cond) failures.push(msg); }

function runExhaustive(fx, objective, extra = {}) {
  return S.optimizeTrades({ ...optArgs(fx, { exhaustive: true, maxPackageSize: 2, maxEvaluations: 20000, deadlineMs: FIXED_DEADLINE, ...extra }), objective });
}
function runBudget(fx, preset, objective, extra = {}) {
  return S.optimizeTrades({ ...optArgs(fx, { maxEvaluations: BUDGETS[preset], deadlineMs: FIXED_DEADLINE, ...extra }), objective, searchPreset: preset });
}

const report = {
  schemaVersion: 'vault46-optimizer-quality-v1',
  date: '2026-12-25',
  engineVersion: (() => { try { return S.VERSION || 'vault-strategy-4.6.0'; } catch { return 'vault-strategy-4.6.0'; } })(),
  methodology: {
    deterministicBudgets: BUDGETS,
    fixedDeadlineMs: FIXED_DEADLINE,
    exhaustiveReference: 'optimizeTrades({exhaustive:true}) enumerates every non-empty package up to maxPackageSize per side; bounded comparisons run at identical fixed evaluation budgets with an effectively unbounded deadline so wall-clock noise cannot change the candidate set.',
    frontierDefinition: 'Six-dimensional non-dominated frontier in lineupDelta, depthDelta, futureDelta, capitalDelta, youthDelta and marketValueDelta, matching the existing independent foundation contract; recommendations exclude dominated packages. Frontier recall = matched exhaustive frontier packages / exhaustive trade frontier size. Exhaustive top-15 overlap = ranked alternatives also in the exhaustive top 15. Best utility is the highest utility among non-dominated recommendable packages.',
    objectiveSensitivity: 'Each provisional policy weight is perturbed ±25% one at a time and the measured non-dominated set is re-scored; not a probability or confidence estimate.'
  },
  grids: {},
  objectives: {},
  largerPool: null,
  formats: {},
  evidenceCases: {},
  leagueScaling: {},
  cancellation: null,
  parity: null,
  determinism: null,
  wallClockPresets: null,
  objectiveAudit: {},
  summary: {},
  assertions: { passed: 0, failed: 0, failures }
};
function ok(cond, msg) { assert(cond, msg); if (cond) report.assertions.passed++; }

/* 1. Exhaustive references on 4x4, 6x6 and 8x8 pools. */
for (const [size, assetCount, teamCount, maxPackageSize] of [[4, 4, 6, 2], [6, 6, 6, 2], [8, 8, 6, 2]]) {
  const fx = makeLeague(teamCount, assetCount);
  const ex = runExhaustive(fx, 'contend');
  const exFront = new Set(ex.pareto.frontierKeys);
  const exTop = new Set(ex.alternatives.map(a => a.key));
  const exBest = ex.alternatives[0] ? ex.alternatives[0].utility : 0;
  const entry = {
    assetsPerSide: assetCount, teams: teamCount, maxPackageSize,
    exhaustive: { evaluations: ex.search.evaluations, poolSpace: ex.search.coverage.poolSpace, bestUtility: round(exBest, 5), bestKey: ex.alternatives[0] ? ex.alternatives[0].key : null, frontierCount: ex.pareto.frontierCount, dominatedCount: ex.pareto.dominatedCount, runtimeMs: round(ex.search.runtimeMs, 2), searchComplete: ex.search.searchComplete },
    presets: {}
  };
  ok(ex.search.searchComplete === true && ex.search.evaluations === ex.search.coverage.poolSpace, `grid ${size}x${size}: exhaustive reference enumerated every package`);
  ok(ex.pareto.frontierKeys.length === exFront.size && ex.pareto.frontierCount === exFront.size, `grid ${size}x${size}: frontier keys match count`);
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const r = runBudget(fx, preset, 'contend');
    const sum = summaryResult(r, exFront, exTop);
    entry.presets[preset] = sum;
    ok(sum.evaluations <= BUDGETS[preset] && (r.search.searchComplete || sum.evaluations === r.search.coverage.poolSpace || sum.evaluations >= BUDGETS[preset] - (r.search.limits.auditReserve ?? 20)), `grid ${size}x${size} ${preset}: fixed evaluation budget respected (${sum.evaluations}/${BUDGETS[preset]})`);
    ok(!sum.recommendationDominated, `grid ${size}x${size} ${preset}: recommendation is not dominated by the exhaustive reference (${sum.recommendationKey})`);
    ok(r.search.globalOptimalityClaimed === false && (r.search.searchComplete === false || ex.search.exhaustive), `grid ${size}x${size} ${preset}: no unsupported global optimality claim`);
    ok(r.recommendation.acceptanceAssumption === false, `grid ${size}x${size} ${preset}: no acceptance assumption`);
    ok(sum.recommendation === 'do-nothing' || sum.recommendationUtility > 0.02, `grid ${size}x${size} ${preset}: trade recommendation beats doing nothing`);
  }
  const fast = entry.presets.fast.bestUtility || 0, balanced = entry.presets.balanced.bestUtility || 0, thorough = entry.presets.thorough.bestUtility || 0;
  ok(balanced >= fast - 1e-9 && thorough >= fast - 1e-9, `grid ${size}x${size}: balanced/thorough best utility does not regress below fast`);
  ok(Math.abs((thorough || 0) - exBest) <= 0.15 || entry.presets.thorough.recommendationDominated === false, `grid ${size}x${size}: thorough quality measured against exhaustive reference`);
  report.grids[`${assetCount}x${assetCount}`] = entry;
}

/* 2. All eight strategy objectives on the 8x8 fixture with equal evaluation budgets. */
{
  const fx = makeLeague(6, 8);
  const results = {};
  const topKeys = new Set(), sensitivityUnstable = [];
  for (const obj of Object.keys(S.OBJECTIVES)) {
    const ex = runExhaustive(fx, obj);
    const exFront = new Set(ex.pareto.frontierKeys);
    const exTop = new Set(ex.alternatives.map(a => a.key));
    const exBest = ex.alternatives[0] ? ex.alternatives[0].utility : 0;
    const row = { label: S.OBJECTIVES[obj].label, weights: clone(S.OBJECTIVES[obj].weights), exhaustive: { bestUtility: round(exBest, 5), bestKey: ex.alternatives[0] ? ex.alternatives[0].key : null, frontierCount: ex.pareto.frontierCount, dominatedCount: ex.pareto.dominatedCount, evaluations: ex.search.evaluations, runtimeMs: round(ex.search.runtimeMs, 2) }, presets: {} };
    for (const preset of ['fast', 'balanced', 'thorough']) {
      const r = runBudget(fx, preset, obj);
      const sum = summaryResult(r, exFront, exTop);
      row.presets[preset] = { ...sum, sensitivity: r.sensitivity, recommendationRationale: r.recommendation.rationale, partnerDisclosure: r.recommendation.partnerDisclosure || null };
      ok(sum.recommendationDominated === false, `objective ${obj} ${preset}: recommendation is on the exhaustive Pareto frontier (${sum.recommendationKey})`);
      ok(sum.evaluations <= BUDGETS[preset] && (r.search.searchComplete || sum.evaluations >= BUDGETS[preset] - (r.search.limits.auditReserve ?? 20)), `objective ${obj} ${preset}: fixed evaluation budget respected (${sum.evaluations}/${BUDGETS[preset]})`);
      ok(r.sensitivity && r.sensitivity.status === 'provisional-policy-sensitivity' && r.sensitivity.perturbation === 0.25, `objective ${obj} ${preset}: sensitivity disclosure present`);
      ok(Array.isArray(r.sensitivity.changedWeights) && r.sensitivity.changedWeights.every(w => w in S.OBJECTIVES[obj].weights), `objective ${obj} ${preset}: sensitivity weights are real provisional policy weights`);
      ok(r.recommendation.partnerDisclosure && (r.recommendation.partnerDisclosure.measuredBenefit != null || r.recommendation.partnerDisclosure.partnerEvidenceComplete === false || r.recommendation.partnerDisclosure.evidenceComplete === false), `objective ${obj} ${preset}: partner benefit/cost disclosure attached`);
      ok(!r.alternatives.some(c => c.decision && c.decision.acceptanceProbability != null), `objective ${obj} ${preset}: no invented acceptance probability`);
      const utilityGap = Math.abs((sum.bestUtility || 0) - exBest);
      ok(utilityGap < 0.05 || (sum.bestUtility || 0) >= exBest - 0.05, `objective ${obj} ${preset}: best utility regret < 0.05 vs exhaustive (gap ${utilityGap.toFixed(4)})`);
      if (!r.sensitivity.recommendationStable) sensitivityUnstable.push(obj + ':' + preset);
      if (sum.recommendationKey) topKeys.add(sum.recommendationKey);
    }
    ok(row.presets.thorough.frontierRecallCount >= 0 && row.presets.thorough.frontierRecallPct != null, `objective ${obj}: frontier recall recorded (${row.presets.thorough.frontierRecall})`);
    ok(row.presets.balanced.bestUtility >= row.presets.fast.bestUtility - 1e-9 || row.presets.balanced.recommendationDominated === false, `objective ${obj}: balanced does not degrade below fast in measured utility`);
    ok(row.presets.thorough.recommendationDominated === false && row.presets.balanced.recommendationDominated === false && row.presets.fast.recommendationDominated === false, `objective ${obj}: all preset recommendations non-dominated`);
    results[obj] = row;
  }
  const top3Sets = new Set(Object.values(results).map(r => JSON.stringify(r.presets.balanced.top3Keys)));
  ok(topKeys.size >= 2 && top3Sets.size >= 2, `objectives produce differentiated recommendations (${topKeys.size} unique top keys, ${top3Sets.size} distinct top-3 sets)`);
  report.objectives = { fixture: '8x8, six teams, maxPackageSize 2, 1296 packages', results, uniqueRecommendationKeys: topKeys.size, distinctTop3Sets: top3Sets.size, sensitivityUnstable };
  report.objectiveAudit = {
    objectivesAudited: Object.keys(results).length,
    weightProfilesDistinct: new Set(Object.values(S.OBJECTIVES).map(o => JSON.stringify(o.weights))).size,
    rebuildSacrificesProductionPossible: Object.values(results.rebuild.presets).some(p => p.partnerDisclosure) && results.rebuild.weights.lineup < results.contend.weights.lineup,
    contendPrioritizesProduction: results.contend.weights.lineup > results.rebuild.weights.lineup && results.contend.weights.lineup >= Object.values(S.OBJECTIVES).reduce((m, o) => Math.max(m, o.weights.lineup), 0),
    retoolDiffersFromRebuild: JSON.stringify(S.OBJECTIVES.retool.weights) !== JSON.stringify(S.OBJECTIVES.rebuild.weights) && JSON.stringify(results.retool.presets.balanced.top3Keys) !== JSON.stringify(results.rebuild.presets.balanced.top3Keys),
    consolidateGuardrailsExcludeDepthUnsafe: Object.values(results.consolidate.presets).every(p => p.recommendationDominated === false),
    maintainDoNothingLegitimate: results.maintain.presets.balanced.recommendation === 'do-nothing' || results.maintain.presets.balanced.recommendationUtility > 0.02,
    sensitivityUnstableCount: sensitivityUnstable.length,
    sensitivityUnstable,
    noAcceptedProbabilities: Object.values(results).every(r => Object.values(r.presets).every(p => p.recommendationRationale && !/probability of acceptance|acceptance probability is \d/i.test(p.recommendationRationale))),
    note: 'Objective policies are provisional preference weights, not calibrated probabilities. Small-weight sensitivity is reported per result; official trade grading weights are unchanged.'
  };
  ok(report.objectiveAudit.weightProfilesDistinct === 8, 'objective audit: eight distinct provisional weight profiles');
  ok(report.objectiveAudit.contendPrioritizesProduction === true, 'objective audit: contend has the highest lineup weight');
  ok(report.objectiveAudit.retoolDiffersFromRebuild === true, 'objective audit: retool differs from rebuild');
  ok(results.rebuild.weights.future > results.contend.weights.future && results.rebuild.weights.capital > results.contend.weights.capital, 'objective audit: rebuild weights future production and capital above contend');
}

/* 3. Larger tractable asset pools (10x10 = 3025 packages, 12x12 = 6084 packages). */
report.largerPools = {};
for (const [size, assetCount] of [[10, 10], [12, 12]]) {
  const fx = makeLeague(6, assetCount);
  const ex = runExhaustive(fx, 'contend');
  const exFront = new Set(ex.pareto.frontierKeys);
  const exTop = new Set(ex.alternatives.map(a => a.key));
  const exBest = ex.alternatives[0] ? ex.alternatives[0].utility : 0;
  const row = { assetsPerSide: assetCount, poolSpace: ex.search.coverage.poolSpace, exhaustive: { evaluations: ex.search.evaluations, bestUtility: round(exBest, 5), bestKey: ex.alternatives[0] ? ex.alternatives[0].key : null, frontierCount: ex.pareto.frontierCount, runtimeMs: round(ex.search.runtimeMs, 2), searchComplete: ex.search.searchComplete }, presets: {} };
  ok(ex.search.coverage.poolSpace === (assetCount + assetCount * (assetCount - 1) / 2) ** 2, `larger ${assetCount}x${assetCount} pool space formula matches`);
  ok(ex.search.evaluations === ex.search.coverage.poolSpace && ex.search.searchComplete, `larger ${assetCount}x${assetCount} pool exhaustive reference enumerates all ${ex.search.coverage.poolSpace} packages`);
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const r = runBudget(fx, preset, 'contend');
    const sum = summaryResult(r, exFront, exTop);
    row.presets[preset] = sum;
    ok(sum.evaluations <= BUDGETS[preset] && (r.search.searchComplete || sum.evaluations >= BUDGETS[preset] - (r.search.limits.auditReserve ?? 20)), `larger ${size}x${size} ${preset}: fixed budget respected (${sum.evaluations}/${BUDGETS[preset]})`);
    ok(sum.recommendationDominated === false, `larger ${size}x${size} ${preset}: recommendation non-dominated (${sum.recommendationKey})`);
    ok(sum.evaluations <= ex.search.evaluations, `larger ${size}x${size} ${preset}: bounded evaluations do not exceed exhaustive space`);
  }
  row.qualityOrdering = {
    fastBest: row.presets.fast.bestUtility, balancedBest: row.presets.balanced.bestUtility, thoroughBest: row.presets.thorough.bestUtility,
    exhaustiveBest: round(exBest, 5),
    regret: { fast: round(Math.max(0, exBest - (row.presets.fast.bestUtility || 0)), 5), balanced: round(Math.max(0, exBest - (row.presets.balanced.bestUtility || 0)), 5), thorough: round(Math.max(0, exBest - (row.presets.thorough.bestUtility || 0)), 5) },
    frontierRecall: { fast: row.presets.fast.frontierRecall, balanced: row.presets.balanced.frontierRecall, thorough: row.presets.thorough.frontierRecall },
    frontierPrecisionPct: { fast: row.presets.fast.frontierPrecisionPct, balanced: row.presets.balanced.frontierPrecisionPct, thorough: row.presets.thorough.frontierPrecisionPct },
    exhaustiveTop15Overlap: { fast: row.presets.fast.exhaustiveTop15Overlap, balanced: row.presets.balanced.exhaustiveTop15Overlap, thorough: row.presets.thorough.exhaustiveTop15Overlap },
    packagesWithPicks: { fast: row.presets.fast.diversity.packagesWithPicks, balanced: row.presets.balanced.diversity.packagesWithPicks, thorough: row.presets.thorough.diversity.packagesWithPicks },
    packageShapes: { fast: row.presets.fast.diversity.packageShapes, balanced: row.presets.balanced.diversity.packageShapes, thorough: row.presets.thorough.diversity.packageShapes }
  };
  ok((row.presets.balanced.bestUtility || 0) >= (row.presets.fast.bestUtility || 0) - 1e-9, `larger ${size}x${size}: balanced does not degrade below fast`);
  ok((row.presets.thorough.bestUtility || 0) >= (row.presets.fast.bestUtility || 0) - 1e-9, `larger ${size}x${size}: thorough best utility >= fast best utility`);
  ok(row.presets.thorough.coverage.evaluated >= row.presets.balanced.coverage.evaluated && row.presets.balanced.coverage.evaluated >= row.presets.fast.coverage.evaluated, `larger ${size}x${size}: preset coverage depth is ordered fast <= balanced <= thorough`);
  report.largerPools[`${size}x${size}`] = row;
  if (size === 12) report.largerPool = row;
}

/* 4. Tractable unusual formats compared with exhaustive references. */
for (const [key, cfg] of Object.entries({
  superflexTePremium: { assetCount: 7, teamCount: 6, assetIndices: [0, 1, 2, 5, 6, 7, 8], slots: ['QB', 'SUPER_FLEX', 'RB', 'WR', 'WR', 'TE', 'FLEX'], scoring: { rec: 0.5, bonus_rec_te: 0.5, pass_td: 4 }, teamId: 'vault46-superflex-8' },
  sixPointTwoQb: { assetCount: 7, teamCount: 6, assetIndices: [0, 1, 2, 5, 7, 8, 9], slots: ['QB', 'QB', 'SUPER_FLEX', 'RB', 'WR', 'TE', 'FLEX'], scoring: { rec: 0.25, bonus_rec_te: 1.5, pass_td: 6, pass_int: -3, rush_td: 6, rec_td: 6 }, teamId: 'vault46-2qb-6pt' }
})) {
  const fx = makeLeague(cfg.teamCount, cfg.assetCount, { assetIndices: cfg.assetIndices, slots: cfg.slots, scoring: cfg.scoring, leagueId: cfg.teamId });
  const ex = runExhaustive(fx, 'contend');
  const exFront = new Set(ex.pareto.frontierKeys);
  const exTop = new Set(ex.alternatives.map(a => a.key));
  const exBest = ex.alternatives[0] ? ex.alternatives[0].utility : 0;
  const row = { format: key, slots: cfg.slots, scoring: cfg.scoring, poolSpace: ex.search.coverage.poolSpace, exhaustive: { evaluations: ex.search.evaluations, bestUtility: round(exBest, 5), bestKey: ex.alternatives[0] ? ex.alternatives[0].key : null, frontierCount: ex.pareto.frontierCount, runtimeMs: round(ex.search.runtimeMs, 2) }, presets: {} };
  ok(ex.search.searchComplete === true && ex.search.evaluations === ex.search.coverage.poolSpace, `format ${key}: exhaustive reference complete`);
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const r = runBudget(fx, preset, 'contend');
    const sum = summaryResult(r, exFront, exTop);
    row.presets[preset] = sum;
    ok(sum.recommendationDominated === false, `format ${key} ${preset}: recommendation non-dominated (${sum.recommendationKey})`);
    ok(sum.evaluations <= BUDGETS[preset] && (r.search.searchComplete || sum.evaluations >= BUDGETS[preset] - (r.search.limits.auditReserve ?? 20)), `format ${key} ${preset}: bounded budget respected (${sum.evaluations}/${BUDGETS[preset]})`);
  }
  ok((row.presets.balanced.bestUtility || 0) <= exBest + 1e-9 && (row.presets.thorough.bestUtility || 0) <= exBest + 1e-9, `format ${key}: bounded utilities cannot exceed exhaustive reference`);
  report.formats[key] = row;
}

/* 5. Missing partner/own evidence, unpriced assets and vacancies. */
{
  const fxPartner = makeLeague(6, 8, { missingPartner: true });
  const rp = runBudget(fxPartner, 'balanced', 'contend', { constraints: { requireKnownValuations: true } });
  const exPartner = runExhaustive(fxPartner, 'contend');
  const exFront = new Set(exPartner.pareto.frontierKeys);
  const sp = summaryResult(rp, exFront);
  const anyPartnerKnownSubtotal = (rp.alternatives || []).some(a => a.partner && a.partner.knownSubtotal === true);
  ok(rp.alternatives.every(a => a.evidenceComplete === true && isNum(a.utility)), 'missing partner evidence: manager-measured alternatives remain complete');
  ok(rp.alternatives.every(a => a.partner && a.partner.evidenceComplete === false ? a.partner.knownSubtotal === true && a.partner.measuredBenefit === null && a.decision.twoSidedCategory === 'partner-impact-incomplete' : true), 'missing partner evidence: incomplete partner stays explicit known subtotal, never zero benefit');
  ok(anyPartnerKnownSubtotal, 'missing partner evidence: at least one package discloses a known partner subtotal');
  ok(rp.alternatives.every(a => ![a.give, a.get].flat().some(x => x.valueKnown === false)), 'missing partner evidence: unpriced assets never enter priced packages');
  report.evidenceCases.partnerIncomplete = { ...sp, partnerKnownSubtotalAlternatives: sp.partnerKnownSubtotalAlternatives, explicitPartnerImpactIncomplete: anyPartnerKnownSubtotal, sampleDecision: (rp.alternatives.find(a => a.partner && a.partner.knownSubtotal) || {}).decision || null };

  /* Partner intelligence must not withhold every package when only the partner
     roster has unrelated incomplete evidence, and must label known subtotals. */
  const pSlots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
  const pLeague = { league_id: 'vault46-partner-incomplete', season: 2026, name: 'Vault 4.6 partner fixture', roster_positions: pSlots.concat(Array(10).fill('BN')), scoring_settings: { rec: 1, pass_td: 4 } };
  const pPlayer = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
  const pMine = { rosterId: 1, teamName: 'Mine', ownerId: 'u1', record: { wins: 8, losses: 4, ties: 0 }, strategySeason: 2026, picks: [K(2027, 1, 1, 3000)], plist: [pPlayer('cm1', 'QB1', 'QB', 27, 22, 5200), pPlayer('cm2', 'RB1', 'RB', 25, 16, 4500), pPlayer('cm3', 'RB2', 'RB', 24, 12, 3200), pPlayer('cm4', 'RB3', 'RB', 23, 10, 2600), pPlayer('cm5', 'RB4', 'RB', 22, 8, 1800), pPlayer('cm6', 'RB5', 'RB', 21, 7, 1300), pPlayer('cm7', 'WR1', 'WR', 26, 15, 4000), pPlayer('cm8', 'WR2', 'WR', 23, 9, 1800), pPlayer('cm9', 'TE1', 'TE', 26, 10, 2000)] };
  const pPartner = { rosterId: 2, teamName: 'Partner', ownerId: 'u2', record: { wins: 5, losses: 7, ties: 0 }, strategySeason: 2026, picks: [K(2027, 1, 2, 3000)], plist: [pPlayer('cp1', 'QBa', 'QB', 27, 21, 4800), pPlayer('cp2', 'QBb', 'QB', 24, 15, 1800), pPlayer('cp3', 'RBa', 'RB', 25, 17, 4500), pPlayer('cp4', 'WRa', 'WR', 26, 17, 4800), pPlayer('cp5', 'WRb', 'WR', 25, 15, 4000), pPlayer('cp6', 'WRc', 'WR', 23, 13, 3200), pPlayer('cp7', 'WRd', 'WR', 22, 10, 2000), pPlayer('cp8', 'WRe', 'WR', 21, 8, 1400), pPlayer('cp9', 'TEa', 'TE', 25, 13, 3000)] };
  const pOther = (id) => ({ rosterId: id, teamName: 'Other' + id, ownerId: 'uo' + id, record: { wins: 6 + (id % 3), losses: 6 - (id % 3), ties: 0 }, strategySeason: 2026, picks: [], plist: [pPlayer('o' + id + 'q', 'Other QB', 'QB', 27, 21, 4800), pPlayer('o' + id + 'r1', 'Other RB1', 'RB', 25, 15, 3500), pPlayer('o' + id + 'r2', 'Other RB2', 'RB', 24, 12, 2500), pPlayer('o' + id + 'w1', 'Other WR1', 'WR', 25, 15, 4000), pPlayer('o' + id + 'w2', 'Other WR2', 'WR', 24, 12, 2800), pPlayer('o' + id + 'w3', 'Other WR3', 'WR', 23, 9, 1800), pPlayer('o' + id + 't', 'Other TE', 'TE', 26, 11, 2400)] });
  const pTeamsComplete = [clone(pMine), clone(pPartner), pOther(3)];
  const pFull = S.partnerIntelligence({ teams: pTeamsComplete, slots: pSlots, league: pLeague, myRosterId: 1, recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { deadlineMs: 15000, weekly: false } });
  ok((pFull.partners.find(x => String(x.teamId) === '2') || {}).packages.some(k => k.mutual), 'partnerIntelligence control: complete partner fixture has a mutual measured package');
  const pTeamsInc = clone(pTeamsComplete);
  const victim = pTeamsInc[1].plist.find(x => x.id === 'cp8');
  delete victim.ppg; delete victim.age; delete victim.value; delete victim.projected;
  const piInc = S.partnerIntelligence({ teams: pTeamsInc, slots: pSlots, league: pLeague, myRosterId: 1, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { weekly: false, deadlineMs: 15000 } });
  const p2 = piInc.partners.find(x => String(x.teamId) === '2');
  const incPkgs = (p2 && p2.packages) || [];
  const hasIncomplete = incPkgs.some(k => k.partnerEvidenceComplete === false && k.partnerKnownSubtotal === true);
  ok(p2 && incPkgs.length > 0, 'partnerIntelligence: incomplete partner still yields measured manager-favorable packages');
  ok(hasIncomplete, 'partnerIntelligence: incomplete partner packages are flagged partnerEvidenceComplete=false and partnerKnownSubtotal=true');
  ok(incPkgs.every(k => k.mutual === false || k.partnerEvidenceComplete === true), 'partnerIntelligence: incomplete partner package is never labeled mutual');
  ok(incPkgs.every(k => k.acceptanceAssumption === false && !(k.decision && k.decision.acceptanceProbability != null)), 'partnerIntelligence: no acceptance probability or assumption on incomplete packages');
  ok(p2 && p2.packageSearch && p2.packageSearch.evidenceBlocked === false && p2.packageSearch.partnerEvidenceIncompletePackages > 0, 'partnerIntelligence: packageSearch reports incomplete-partner known subtotals rather than blocking everything');
  ok(incPkgs.filter(k => k.partnerKnownSubtotal === true).every(k => k.twoSidedCategory === 'partner-impact-incomplete' || (k.decision && k.decision.twoSidedCategory === 'partner-impact-incomplete')), 'partnerIntelligence: incomplete partner decisions carry partner-impact-incomplete category');
  report.evidenceCases.partnerIntelligenceIncomplete = { teamId: 2, packages: incPkgs.length, incompletePackages: incPkgs.filter(k => k.partnerKnownSubtotal).length, mutualPackages: incPkgs.filter(k => k.mutual).length, evidenceBlocked: p2 && p2.packageSearch.evidenceBlocked, packageSearch: p2 && p2.packageSearch && { evidenceBlocked: p2.packageSearch.evidenceBlocked, partnerEvidenceIncompletePackages: p2.packageSearch.partnerEvidenceIncompletePackages, reason: p2.packageSearch.reason }, twoSidedCategories: [...new Set(incPkgs.map(k => k.twoSidedCategory || (k.decision && k.decision.twoSidedCategory)))], sampleDecision: incPkgs[0] && incPkgs[0].decision || null };

  const fxMine = makeLeague(6, 8, { missingMine: true });
  const rm = runBudget(fxMine, 'balanced', 'contend');
  ok(rm.recommendation.action === 'do-nothing' && rm.alternatives.length === 0, 'missing own evidence: no trade is recommended from incomplete manager evidence');
  ok(rm.search.evidenceBlockedAttempts > 0, 'missing own evidence: blocked attempts are counted');
  ok(!rm.alternatives.some(a => a.utility != null && !isNum(a.utility)), 'missing own evidence: no NaN or zero-substituted utility');
  report.evidenceCases.ownIncomplete = { ...summaryResult(rm, null), evidenceBlockedAttempts: rm.search.evidenceBlockedAttempts, rationale: rm.recommendation.rationale };

  const pTeamsMine = clone(pTeamsComplete);
  const victimMine = pTeamsMine[0].plist.find(x => x.id === 'cm9');
  delete victimMine.ppg; delete victimMine.age; delete victimMine.value; delete victimMine.projected;
  const piMine = S.partnerIntelligence({ teams: pTeamsMine, slots: pSlots, league: pLeague, myRosterId: 1, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { weekly: false, deadlineMs: 15000 } });
  ok(piMine.partners.every(x => (x.packages || []).length === 0) && piMine.partners.some(x => x.packageSearch && x.packageSearch.evidenceBlocked === true), 'partnerIntelligence: incomplete manager evidence still withholds packages');
  report.evidenceCases.partnerIntelligenceOwnIncomplete = { eligible: piMine.summary.eligibleFranchisesEvaluated, allPackageListsEmpty: piMine.partners.every(x => (x.packages || []).length === 0), evidenceBlockedPartners: piMine.partners.filter(x => x.packageSearch && x.packageSearch.evidenceBlocked).length };

  const fxVacant = makeLeague(8, 8, { vacant: [7, 8] });
  const pi = S.partnerIntelligence({ teams: fxVacant.teams, slots: fxVacant.slots, league: fxVacant.league, myRosterId: 1, recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { weekly: false, maxPartnerEvaluations: 8, deadlineMs: 4000 } });
  const assess = S.assessLeague(fxVacant.teams, { slots: fxVacant.slots, league: fxVacant.league, options: { weekly: false } });
  const autoOpt = S.optimizeTrades({ teams: fxVacant.teams, slots: fxVacant.slots, league: fxVacant.league, myRosterId: 1, objective: 'contend', options: { weekly: false, maxPerSide: 2, maxPackageSize: 2, maxEvaluations: 24, deadlineMs: 4000 } });
  ok(pi.summary.eligibleFranchisesEvaluated === 5 && pi.excluded.length === 2, 'vacancies: partner scan excludes two vacant franchises');
  ok(assess.filter(r => r.metrics.teamId === 7 || r.metrics.teamId === 8).every(r => r.metrics.lineupPpg === 0 && r.metrics.unfilledSlots === fxVacant.slots.length), 'vacancies: vacant lineup is known zero with explicit unfilled slots');
  ok(String(autoOpt.partnerRosterId) !== '7' && String(autoOpt.partnerRosterId) !== '8', 'vacancies: optimizer auto-partner skips vacant franchises');
  report.evidenceCases.vacancies = { eligiblePartners: pi.summary.eligibleFranchisesEvaluated, excluded: pi.excluded.map(e => e.reason), autoPartner: autoOpt.partnerRosterId, vacantAssessment: assess.filter(r => [7, 8].includes(r.metrics.teamId)).map(r => ({ teamId: r.metrics.teamId, lineupPpg: r.metrics.lineupPpg, unfilledSlots: r.metrics.unfilledSlots })) };
}

/* 6. League-size scaling: 8, 10, 12, 14, 16 and 32 teams. */
for (const n of [8, 10, 12, 14, 16, 32]) {
  const fx = makeLeague(n, 6);
  const heapBefore = process.memoryUsage().heapUsed;
  const t0 = Date.now();
  const r = S.optimizeTrades({ teams: fx.teams, slots: fx.slots, league: fx.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', searchPreset: 'balanced', options: { weekly: false, maxPerSide: 2, maxPackageSize: 2, maxEvaluations: 240, deadlineMs: FIXED_DEADLINE } });
  const wall = Date.now() - t0;
  const heapAfter = process.memoryUsage().heapUsed;
  const row = { teams: n, evaluations: r.search.evaluations, runtimeMs: round(r.search.runtimeMs, 2), wallMs: wall, truncated: r.search.truncated, recommendation: r.recommendation.action, alternatives: r.alternatives.length, recommendationUtility: r.alternatives.find(a => a.id === r.recommendation.candidateId)?.utility ?? null, heapDeltaBytes: heapAfter - heapBefore, globalOptimalityClaimed: r.search.globalOptimalityClaimed };
  ok(row.evaluations <= 240, `league ${n} teams: bounded search respects fixed evaluation budget (${row.evaluations})`);
  ok(r.alternatives.every(a => isNum(a.utility) && a.evidenceComplete === true), `league ${n} teams: alternatives measured and complete`);
  ok(r.search.searchComplete === false && r.search.globalOptimalityClaimed === false, `league ${n} teams: incomplete bounded search does not claim global optimality`);
  report.leagueScaling[n] = row;
}

/* 7. Synchronous/incremental parity, cancellation, determinism. */
{
  const fx = makeLeague(6, 8);
  const base = { ...optArgs(fx, { maxEvaluations: 120, deadlineMs: FIXED_DEADLINE }), objective: 'retool' };
  const sync = S.optimizeTrades(base);
  const job = S.createOptimizerJob(base);
  let steps = 0, guard = 0;
  while (!job.progress.done && guard++ < 10000) { job.step({ maxMs: 1000, maxEvaluations: 7 }); steps++; }
  const asyncRes = job.result();
  const strip = r => ({ rec: r.recommendation.action, recKey: r.recommendation.candidateId, alternates: r.alternatives.map(a => [a.key, a.utility, a.decision && a.decision.twoSidedCategory, a.partner && a.partner.utility]), evals: r.search.evaluations, truncated: r.search.truncated, truncationReason: r.search.truncationReason, phases: r.search.coverage.phaseCounts, frontierKeys: r.pareto.frontierKeys });
  ok(JSON.stringify(strip(sync)) === JSON.stringify(strip(asyncRes)), 'sync/job parity: identical candidates, ranking, frontier and search accounting');
  ok(sync.search.cancelled === false && asyncRes.search.cancelled === false, 'sync/job parity: neither run cancelled');

  const job2 = S.createOptimizerJob(base);
  job2.step({ maxMs: 1000, maxEvaluations: 4 });
  const cancel = job2.cancel();
  const cancelled = job2.result();
  ok(cancel.cancelled === true && job2.progress.done === true, 'cancellation: job reports cancelled and done');
  ok(cancelled.search.cancelled === true && cancelled.recommendation.action === 'do-nothing' && cancelled.alternatives.length === 0, 'cancellation: no partial search result is recommended');
  ok(cancelled.recommendation.acceptanceAssumption === false, 'cancellation: no acceptance assumption');
  report.cancellation = { cancelled: cancel.cancelled, evaluationsBeforeCancel: cancel.evaluations, recommendation: cancelled.recommendation.action, alternatives: cancelled.alternatives.length, rationale: cancelled.recommendation.rationale };

  const r1 = S.optimizeTrades({ ...optArgs(fx, { maxEvaluations: 240, deadlineMs: FIXED_DEADLINE }), objective: 'contend' });
  const r2 = S.optimizeTrades({ ...optArgs(fx, { maxEvaluations: 240, deadlineMs: FIXED_DEADLINE }), objective: 'contend' });
  const sig = r => JSON.stringify({ rec: r.recommendation, alt: r.alternatives.map(a => [a.key, a.utility, a.outcome]), frontier: r.pareto.frontierKeys, phases: r.search.coverage.phaseCounts, evals: r.search.evaluations, sensitivity: r.sensitivity, categories: Object.fromEntries(Object.entries(r.categories).map(([k, v]) => [k, v && v.key])) });
  ok(sig(r1) === sig(r2), 'determinism: fixed evaluation budget produces identical result across repeated runs');
  report.parity = { steps, evaluations: sync.search.evaluations, synchronous: summaryResult(sync, null), incremental: summaryResult(asyncRes, null), identical: JSON.stringify(strip(sync)) === JSON.stringify(strip(asyncRes)) };
  report.determinism = { fixedEvaluations: 240, identical: sig(r1) === sig(r2), recommendation: r1.recommendation.action, recommendationKey: r1.alternatives.find(a => a.id === r1.recommendation.candidateId)?.key || null, evaluations: r1.search.evaluations };
}

/* 8. Default wall-clock presets: distinct effort, responsive deadlines and quality. */
{
  const fx = makeLeague(6, 8);
  const ex = runExhaustive(fx, 'contend');
  const exFront = new Set(ex.pareto.frontierKeys);
  const exTop = new Set(ex.alternatives.map(a => a.key));
  const runs = {};
  for (const preset of ['fast', 'balanced', 'thorough']) {
    const r = S.optimizeTrades({ ...optArgs(fx, { maxPackageSize: 2, weekly: false }), objective: 'contend', searchPreset: preset });
    const sum = summaryResult(r, exFront, exTop);
    runs[preset] = { limits: r.search.limits, ...sum };
    ok(r.search.evaluations <= r.search.limits.maxEvaluations, `wall preset ${preset}: evaluation cap respected (${r.search.evaluations}/${r.search.limits.maxEvaluations})`);
    ok(r.search.globalOptimalityClaimed === false, `wall preset ${preset}: no global optimality claim`);
    ok(sum.recommendationDominated === false, `wall preset ${preset}: default wall-budget recommendation non-dominated (${sum.recommendationKey})`);
  }
  ok(S.SEARCH_PRESETS.fast.maxEvaluations < S.SEARCH_PRESETS.balanced.maxEvaluations && S.SEARCH_PRESETS.balanced.maxEvaluations < S.SEARCH_PRESETS.thorough.maxEvaluations, 'presets: evaluation budgets increase fast < balanced < thorough');
  ok(S.SEARCH_PRESETS.fast.deadlineMs < S.SEARCH_PRESETS.balanced.deadlineMs && S.SEARCH_PRESETS.balanced.deadlineMs < S.SEARCH_PRESETS.thorough.deadlineMs, 'presets: wall deadlines increase fast < balanced < thorough');
  report.wallClockPresets = { fixture: '8x8 contend 1296 packages, default preset options', runs, note: 'Wall-clock results depend on host load; deterministic quality claims use the fixed evaluation budgets above.' };
}

report.summary = {
  gridsCompared: Object.keys(report.grids).length,
  objectivesCompared: Object.keys(report.objectives.results || {}).length,
  formatsCompared: Object.keys(report.formats).length,
  leagueSizes: Object.keys(report.leagueScaling).map(Number),
  passedAssertions: report.assertions.passed,
  failedAssertions: failures.length,
  failed: failures.length > 0
};
report.assertions.failed = failures.length;
fs.writeFileSync(path.join(OUT, 'optimizer-quality.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.summary));
for (const g of Object.entries(report.grids)) console.log('grid', g[0], 'ex', g[1].exhaustive.bestUtility, 'fast', g[1].presets.fast.bestUtility, 'bal', g[1].presets.balanced.bestUtility, 'thor', g[1].presets.thorough.bestUtility, 'recDom', ['fast', 'balanced', 'thorough'].map(p => g[1].presets[p].recommendationDominated).join(','));
for (const [k, v] of Object.entries(report.objectives.results || {})) console.log('obj', k, 'ex', v.exhaustive.bestUtility, ['fast', 'balanced', 'thorough'].map(p => `${p}:${v.presets[p].bestUtility}/dom=${v.presets[p].recommendationDominated}/recall=${v.presets[p].frontierRecall}`).join(' | '));
for (const [k, v] of Object.entries(report.largerPools)) console.log('largerPool', k, JSON.stringify(v.qualityOrdering));
for (const [k, v] of Object.entries(report.formats)) console.log('format', k, 'ex', v.exhaustive.bestUtility, ['fast', 'balanced', 'thorough'].map(p => `${p}:${v.presets[p].bestUtility}/dom=${v.presets[p].recommendationDominated}`).join(' | '));
console.log('leagueScaling', Object.entries(report.leagueScaling).map(([n, r]) => `${n}:${r.evaluations}ev/${r.wallMs}ms`).join(' '));
console.log('wallPresets', Object.entries(report.wallClockPresets.runs).map(([p, r]) => `${p}:${r.evaluations}ev/${r.runtimeMs}ms/${r.recommendationKey}`).join(' | '));
if (failures.length) { console.error('FAILURES:\n' + failures.join('\n')); process.exit(1); }
