#!/usr/bin/env node
/* Vault 5.0 Milestone 1 regression: Pareto dominance must be computed after
   recommendation-mode eligibility for the feasible recommendation frontier, while
   the unrestricted diagnostic frontier stays separate over all measured packages.
   Also verifies package-size bounds and partnerIntelligence frontier separation.
   Writes docs/audit/vault50/pareto-frontiers.json (new Vault 5.0 receipt). */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });

const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
const LEAGUE = { season: 2026, league_id: 'vault50-pareto', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const clone = x => JSON.parse(JSON.stringify(x));

let passed = 0, failed = 0; const failures = [], results = [];
function check(name, fn) {
  try { const detail = fn(); passed++; results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { failed++; failures.push({ name, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); results.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const close = (a, b, eps = 1e-3, m) => { if (!(typeof a === 'number' && Math.abs(a - b) <= eps)) throw new Error((m || 'not close') + `: got ${a}, expected ${b}`); };

function fairTeams() {
  return [
    { rosterId: 1, teamName: 'T1', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('t1-qb0', 'T1 QB0', 'QB', 29, 20.4, 8160), P('t1-rb0', 'T1 RB0', 'RB', 23, 16.3, 6590), P('t1-rb1', 'T1 RB1', 'RB', 29, 8.2, 2790), P('t1-rb2', 'T1 RB2', 'RB', 25, 15.3, 5920),
      P('t1-wr0', 'T1 WR0', 'WR', 24, 9.2, 3940), P('t1-wr1', 'T1 WR1', 'WR', 23, 10.2, 4450), P('t1-wr2', 'T1 WR2', 'WR', 25, 13.9, 5430), P('t1-te0', 'T1 TE0', 'TE', 27, 6.4, 2480)
    ], picks: [K(2027, 1, 1, 3000)] },
    { rosterId: 2, teamName: 'T2', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('t2-qb0', 'T2 QB0', 'QB', 29, 17.6, 7180), P('t2-rb0', 'T2 RB0', 'RB', 27, 7.8, 2970), P('t2-rb1', 'T2 RB1', 'RB', 29, 9.2, 3140), P('t2-rb2', 'T2 RB2', 'RB', 24, 12.1, 4960),
      P('t2-wr0', 'T2 WR0', 'WR', 28, 8.6, 3090), P('t2-wr1', 'T2 WR1', 'WR', 23, 7.8, 3610), P('t2-wr2', 'T2 WR2', 'WR', 29, 17.1, 5910), P('t2-te0', 'T2 TE0', 'TE', 30, 8.6, 2770)
    ], picks: [K(2027, 1, 2, 3000)] }
  ];
}

function partnerTeams() {
  const mk = (id, name, arr) => ({ rosterId: id, teamName: name, ownerId: 'u' + id, record: { wins: id === 2 ? 5 : 8, losses: id === 2 ? 7 : 4, ties: 0 }, strategySeason: 2026, plist: arr.map(a => P(...a)), picks: [K(2027, 1, id, 3000)] });
  const mine = mk(1, 'Mine', [['cm1', 'QB1', 'QB', 27, 22, 5200], ['cm2', 'RB1', 'RB', 25, 16, 4500], ['cm3', 'RB2', 'RB', 24, 12, 3200], ['cm4', 'RB3', 'RB', 23, 10, 2600], ['cm5', 'RB4', 'RB', 22, 8, 1800], ['cm6', 'RB5', 'RB', 21, 7, 1300], ['cm7', 'WR1', 'WR', 26, 15, 4000], ['cm8', 'WR2', 'WR', 23, 9, 1800], ['cm9', 'TE1', 'TE', 26, 10, 2000]]);
  const partner = mk(2, 'Trade Partner', [['cp1', 'QBa', 'QB', 27, 21, 4800], ['cp2', 'QBb', 'QB', 24, 15, 1800], ['cp3', 'RBa', 'RB', 25, 17, 4500], ['cp4', 'WRa', 'WR', 26, 17, 4800], ['cp5', 'WRb', 'WR', 25, 15, 4000], ['cp6', 'WRc', 'WR', 23, 13, 3200], ['cp7', 'WRd', 'WR', 22, 10, 2000], ['cp8', 'WRe', 'WR', 21, 8, 1400], ['cp9', 'TEa', 'TE', 25, 13, 3000]]);
  const other = (id, letter) => ({ rosterId: id, teamName: 'Other' + letter, ownerId: 'uo' + id, record: { wins: 6 + (id % 3), losses: 6 - (id % 3), ties: 0 }, strategySeason: 2026, plist: [P('o' + id + 'q', 'Other QB', 'QB', 27, 21, 4800), P('o' + id + 'r1', 'Other RB1', 'RB', 25, 15, 3500), P('o' + id + 'r2', 'Other RB2', 'RB', 24, 12, 2500), P('o' + id + 'w1', 'Other WR1', 'WR', 25, 15, 4000), P('o' + id + 'w2', 'Other WR2', 'WR', 24, 12, 2800), P('o' + id + 'w3', 'Other WR3', 'WR', 23, 9, 1800), P('o' + id + 't', 'Other TE', 'TE', 26, 11, 2400)], picks: [] });
  return [mine, partner, other(3, 'A'), other(4, 'B')];
}

function opt(teams, extra = {}) {
  const { options = {}, ...rest } = extra;
  return S.optimizeTrades({ teams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', ...rest, options: { weekly: false, maxEvaluations: 5000, deadlineMs: 120000, ...options } });
}

/* Independent six-dimensional outcome vector using shared trade application and
   league assessment only (no optimizer search internals). */
function independentVectors(teams, combosList) {
  const norm = S.normalizeTeams(teams, SLOTS, LEAGUE, { weekly: false });
  const before = S.assessLeague(norm, { slots: SLOTS, league: LEAGUE, weekly: false }).find(r => String(r.teamId) === '1').fullMetrics;
  const vecOf = m => {
    const depth = ((m.depth.reserve || 0) - (m.depth.loss || 0) * 0.5) - ((before.depth.reserve || 0) - (before.depth.loss || 0) * 0.5);
    const youth = (before.age.weighted - m.age.weighted) + ((m.age.youngCoreShare || 0) - (before.age.youngCoreShare || 0));
    const future = (m.future.production - before.future.production) + (m.future.value - before.future.value) / Math.max(1, before.market.totalKnownValue) * 100;
    return [Math.round((m.lineupPpg - before.lineupPpg) * 1e4) / 1e4, Math.round(depth * 1e4) / 1e4, Math.round(future * 1e4) / 1e4, m.capital.knownValue - before.capital.knownValue, Math.round(youth * 1e4) / 1e4, m.market.totalKnownValue - before.market.totalKnownValue];
  };
  const out = new Map();
  out.set('do-nothing', [0, 0, 0, 0, 0, 0]);
  for (const c of combosList) {
    const ap = S.applyTrade(norm, { teamAId: 1, teamBId: 2, giveA: c.give, giveB: c.get }, { slots: SLOTS, league: LEAGUE, weekly: false });
    if (!ap.ok) continue;
    const row = S.assessLeague(ap.teams, { slots: SLOTS, league: LEAGUE, weekly: false }).find(r => String(r.teamId) === '1').fullMetrics;
    out.set(c.key, vecOf(row));
  }
  return out;
}
const EPS = 1e-9;
function dominates(a, b) {
  let strict = false;
  for (let i = 0; i < 6; i++) { if (a[i] < b[i] - EPS) return false; if (a[i] > b[i] + EPS) strict = true; }
  return strict;
}
function frontierOf(vecMap) {
  const keys = [...vecMap.keys()], front = [], dominated = [];
  for (const k of keys) {
    let hit = false;
    for (const o of keys) if (o !== k && dominates(vecMap.get(o), vecMap.get(k))) { hit = true; break; }
    if (hit) dominated.push(k); else front.push(k);
  }
  return { front: front.sort(), dominated: dominated.sort() };
}

/* Fixture A: one-for-one package pool (9x9 = 81 packages) enumerated exhaustively so
   the unrestricted diagnostic frontier has an exact independent reference. */
function singleCombos(teams) {
  const norm = S.normalizeTeams(teams, SLOTS, LEAGUE, { weekly: false });
  const A = norm.find(t => String(t.rosterId) === '1'), B = norm.find(t => String(t.rosterId) === '2');
  const out = [];
  for (const g of A.assets) for (const r of B.assets) out.push({ give: [g.key], get: [r.key], key: [g.key].sort().join('|') + '=>' + [r.key].sort().join('|') });
  return out;
}

const fair = fairTeams();
const fairCombos = singleCombos(fair);
const fairVecs = independentVectors(fair, fairCombos);
const fairRefDiag = frontierOf(fairVecs);
const oneByOne = { exhaustive: true, maxPerSide: 1, maxPackageSize: 1, maxEvaluations: 5000, deadlineMs: 120000 };

/* 1. Feasible frontier computed after mode eligibility; diagnostic frontier remains unrestricted */
check('balanced feasible frontier includes packages previously removed by mode-ineligible dominators', () => {
  const out = opt(fair, { options: oneByOne });
  eq(out.recommendationMode.id, 'balanced');
  eq(out.search.searchComplete, true, 'exhaustive one-for-one search complete');
  eq(out.pareto.scope, 'unrestricted-diagnostic');
  eq(out.pareto.feasible.scope, 'feasible-recommendation');
  eq(out.pareto.feasible.mode, 'balanced');
  assert(/eligibility/i.test(out.pareto.note || ''), 'diagnostic frontier note separates eligibility');
  assert(out.modeFilter.feasibleFrontierRescuedFromDiagnosticDomination > 0, 'rescued count reported: ' + out.modeFilter.feasibleFrontierRescuedFromDiagnosticDomination);
  assert(out.pareto.frontierCount > out.pareto.feasible.frontierCount, `diagnostic ${out.pareto.frontierCount} vs feasible ${out.pareto.feasible.frontierCount}`);
  const x = out.alternatives.find(c => c.paretoEfficient === true && c.diagnosticParetoEfficient === false);
  assert(x, 'rescued package present on balanced feasible frontier: ' + out.alternatives.map(c => c.key + ':' + c.diagnosticParetoEfficient + ':' + c.paretoEfficient).join(','));
  eq(x.paretoScope, 'feasible-recommendation');
  eq(x.dominatedBy.length, 0, 'no feasible dominator');
  eq(x.diagnosticParetoScope, 'unrestricted-diagnostic');
  assert(x.diagnosticDominatedBy.length > 0, 'diagnostic dominators recorded');
  eq(x.diagnosticDominatedByKeys.length, x.diagnosticDominatedBy.length, 'diagnostic dominator keys aligned');
  assert(x.diagnosticDominatedByKeys.every(k => typeof k === 'string' && k.includes('=>')), 'dominator keys resolved');
  assert(!out.pareto.frontierKeys.includes(x.key), 'rescued package absent from unrestricted diagnostic frontier');
  assert(out.pareto.feasible.frontierKeys.includes(x.key), 'rescued package on feasible frontier');
  for (const alt of out.alternatives) {
    eq(alt.paretoEfficient, true, 'alternative feasible efficient: ' + alt.key);
    eq(alt.dominatedBy.length, 0, 'alternative has no feasible dominator: ' + alt.key);
    eq(alt.recommendationEligibility.eligible, true, 'alternative mode-eligible: ' + alt.key);
    eq(alt.paretoScope, 'feasible-recommendation');
  }
  const feasibleAltKeys = out.alternatives.filter(a => a.utility > 0.02).map(a => a.key).sort();
  eq(JSON.stringify(feasibleAltKeys), JSON.stringify([...out.pareto.feasible.frontierKeys].sort()), 'feasible frontier equals eligible recommendation set on this fixture');
  return { diagnosticFrontierCount: out.pareto.frontierCount, feasibleFrontierCount: out.pareto.feasible.frontierCount, rescued: out.modeFilter.feasibleFrontierRescuedFromDiagnosticDomination, feasibleKeys: out.pareto.feasible.frontierKeys.sort(), rescuedPackage: x.key, rescuedDiagnosticDominators: x.diagnosticDominatedByKeys };
});

/* 2. Independent dominance reference over the full package pool and feasible set */
check('unrestricted diagnostic frontier matches independent enumeration; feasible packages are mutually non-dominated', () => {
  const out = opt(fair, { options: oneByOne });
  eq(fairVecs.size - 1, out.search.validCandidates, 'independent package count matches valid candidates');
  eq(JSON.stringify(fairRefDiag.front), JSON.stringify([...out.pareto.frontierKeys].sort()), 'diagnostic frontier matches independent dominance over all 81 packages plus do-nothing');
  eq(JSON.stringify(fairRefDiag.dominated), JSON.stringify([...out.pareto.dominatedKeys].sort()), 'diagnostic dominated set matches independent dominance');
  eq(out.pareto.doNothingParetoEfficient, fairRefDiag.front.includes('do-nothing'), 'do-nothing diagnostic status matches');
  eq(out.doNothing.paretoEfficient, fairRefDiag.front.includes('do-nothing'), 'categories do-nothing diagnostic status matches');
  eq(out.doNothing.recommendationParetoEfficient, out.pareto.feasible.doNothingParetoEfficient, 'do-nothing feasible status mirrored');
  const feasible = [...out.pareto.feasible.frontierKeys];
  assert(feasible.length >= 1, 'feasible frontier non-empty');
  for (const k of feasible) assert(fairVecs.has(k), 'feasible package in independent enumeration: ' + k);
  for (const a of feasible) for (const b of feasible) if (a !== b) assert(!dominates(fairVecs.get(b), fairVecs.get(a)), `feasible package ${a} must not be dominated by feasible package ${b}`);
  for (const k of feasible) assert(!dominates([0, 0, 0, 0, 0, 0], fairVecs.get(k)), 'feasible package must not be dominated by doing nothing: ' + k);
  const x = out.alternatives.find(c => c.paretoEfficient === true && c.diagnosticParetoEfficient === false);
  assert(x && x.diagnosticDominatedByKeys.length > 0, 'rescued package has diagnostic dominators');
  let verifiedDominators = 0;
  for (const domKey of x.diagnosticDominatedByKeys) {
    assert(fairVecs.has(domKey), 'dominator in independent enumeration: ' + domKey);
    assert(dominates(fairVecs.get(domKey), fairVecs.get(x.key)), `independent vector confirms ${domKey} dominates ${x.key}`);
    verifiedDominators++;
  }
  return { independentPackages: fairVecs.size, diagnosticFrontier: fairRefDiag.front.length, feasibleFrontier: feasible.length, verifiedDiagnosticDominators: verifiedDominators };
});

/* 3. Every diagnostic dominator of the rescued package is mode-ineligible */
check('diagnostic dominators of a rescued feasible package are mode-ineligible under balanced eligibility', () => {
  const out = opt(fair, { options: oneByOne });
  const x = out.alternatives.find(c => c.paretoEfficient === true && c.diagnosticParetoEfficient === false);
  assert(x, 'rescued package present');
  const checked = [];
  for (const domKey of x.diagnosticDominatedByKeys.slice(0, 6)) {
    const [givePart, getPart] = domKey.split('=>');
    const proposed = opt(fair, { proposed: { give: givePart.split('|'), get: getPart.split('|') }, options: oneByOne });
    assert(proposed.proposed && proposed.proposed.valid, 'dominator proposed package valid: ' + domKey);
    eq(proposed.proposed.decision.recommendationEligibility.eligible, false, 'dominator mode-ineligible: ' + domKey);
    assert(proposed.proposed.decision.recommendationEligibility.reasons.length > 0, 'dominator has recorded eligibility reasons');
    eq(proposed.proposed.paretoEfficient, false, 'ineligible dominator excluded from feasible frontier');
    eq(proposed.proposed.recommendationParetoExcluded, 'recommendation-mode-ineligible');
    eq(proposed.proposed.diagnosticParetoEfficient, true, 'dominator remains on unrestricted diagnostic frontier');
    checked.push({ key: domKey, reasons: proposed.proposed.decision.recommendationEligibility.reasons, bucket: proposed.proposed.decision.marketPrice.fairnessBucket });
  }
  assert(checked.length > 0, 'at least one diagnostic dominator checked');
  assert(checked.every(c => c.bucket !== 'Fair' || c.reasons.includes('no-measured-partner-benefit') || c.reasons.includes('two-sided-not-mutual')), 'dominator rejected by fairness or partner-benefit policy');
  return { checkedDominators: checked };
});

/* 4. Diagnostic frontier is mode/policy invariant; legacy pinned policy reproducible */
check('unrestricted diagnostic frontier is invariant across modes and policies; legacy pinned policy reproduces its utility scale', () => {
  const balanced = opt(fair, { options: oneByOne });
  const balancedLegacy = opt(fair, { recommendationMode: 'balanced', objectivePolicy: 'vault46-provisional', options: oneByOne });
  const maxLegacy = opt(fair, { recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: oneByOne });
  const maxLegacyAgain = opt(fair, { recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: oneByOne });
  eq(JSON.stringify([...balanced.pareto.frontierKeys].sort()), JSON.stringify([...maxLegacy.pareto.frontierKeys].sort()), 'diagnostic frontier invariant across balanced and max-benefit');
  eq(JSON.stringify([...balancedLegacy.pareto.frontierKeys].sort()), JSON.stringify([...maxLegacy.pareto.frontierKeys].sort()), 'diagnostic frontier invariant across objective policies');
  eq(maxLegacy.objectivePolicy.id, 'vault46-provisional');
  eq(balancedLegacy.objectivePolicy.id, 'vault46-provisional');
  eq(maxLegacy.recommendation.action, 'trade');
  eq(maxLegacy.recommendation.mode, 'max-benefit');
  assert(maxLegacy.alternatives.every(a => a.paretoEfficient === true && a.dominatedBy.length === 0), 'max-benefit alternatives are non-dominated on its feasible frontier');
  assert(maxLegacy.alternatives.every(a => a.recommendationEligibility && a.recommendationEligibility.eligible === true), 'max-benefit alternatives are mode-eligible');
  const w = S.OBJECTIVES.contend.weights;
  for (const alt of maxLegacy.alternatives.slice(0, 5)) {
    let u = 0;
    for (const k of Object.keys(w)) if (typeof alt.rawComponents[k] === 'number') u += w[k] * alt.rawComponents[k];
    close(alt.utility, u, 0.02, 'legacy linear utility recomputed from raw components for ' + alt.key);
    for (const k of Object.keys(alt.rawComponents)) if (typeof alt.components[k] === 'number') close(alt.components[k], alt.rawComponents[k], 1e-9, 'legacy policy keeps raw component ' + k);
  }
  eq(JSON.stringify(maxLegacy.recommendation), JSON.stringify(maxLegacyAgain.recommendation), 'legacy recommendation reproducible');
  eq(JSON.stringify(maxLegacy.alternatives.map(a => [a.key, a.utility])), JSON.stringify(maxLegacyAgain.alternatives.map(a => [a.key, a.utility])), 'legacy alternative ranking reproducible');
  return { diagnosticFrontierCount: balanced.pareto.frontierCount, maxBenefitFeasibleFrontier: maxLegacy.pareto.feasible.frontierCount, legacyRecommendation: maxLegacy.alternatives[0] && maxLegacy.alternatives[0].key, legacyUtility: maxLegacy.alternatives[0] && maxLegacy.alternatives[0].utility };
});

/* 5. Generated package bounds: one-for-one options never yield a two-for-one package */
check('generated packages respect maxPackageSize/maxPerSide bounds before recommendation frontier ranking', () => {
  const bounded = opt(fair, { options: { maxPerSide: 1, maxPackageSize: 1, maxEvaluations: 80, deadlineMs: 120000 } });
  eq(bounded.search.limits.maxPerSide, 1);
  eq(bounded.search.limits.maxPackageSize, 1);
  for (const c of bounded.alternatives) {
    assert(c.give.length <= 1 && c.get.length <= 1, `bounded alternative has at most one asset per side: ${c.key}`);
  }
  for (const k of bounded.pareto.feasible.frontierKeys) {
    const [g, r] = k.split('=>');
    assert(!g.includes('|') && !r.includes('|'), 'feasible frontier package respects one-per-side bound: ' + k);
  }
  const limited = opt(fair, { options: { exhaustive: true, maxPerSide: 2, maxPackageSize: 2, maxEvaluations: 5000, deadlineMs: 120000 } });
  for (const c of limited.alternatives) assert(c.give.length <= 2 && c.get.length <= 2, 'two-per-side alternatives respect bounds: ' + c.key);
  for (const k of limited.pareto.feasible.frontierKeys) { const [g, r] = k.split('=>'); assert(g.split('|').length <= 2 && r.split('|').length <= 2, 'two-per-side feasible frontier respects bounds: ' + k); }
  assert(limited.alternatives.some(c => c.give.length === 2 || c.get.length === 2), 'two-per-side search still generates multi-asset packages');
  return { oneForOneAlternatives: bounded.alternatives.map(c => c.key), twoPerSideHasMultiAsset: true, twoPerSideAlternatives: limited.alternatives.length };
});

/* 6. partnerIntelligence uses the same ordering and reports both frontiers */
function partnerIntel(mode) {
  return S.partnerIntelligence({ teams: partnerTeams(), slots: SLOTS.concat(['SUPER_FLEX']), league: { season: 2026, league_id: 'vault50-pareto-partner', roster_positions: SLOTS.concat(['SUPER_FLEX'], Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4 } }, myRosterId: 1, recommendationMode: mode, options: { weekly: false, deadlineMs: 30000, maxPartnerEvaluations: 600 }, searchPreset: 'thorough' });
}
check('partnerIntelligence computes its feasible recommendation frontier after mode eligibility and keeps the diagnostic frontier separate', () => {
  const pie = partnerIntel('balanced');
  const partner = pie.partners.find(p => String(p.teamId) === '2');
  assert(partner, 'partner row present');
  const ps = partner.packageSearch;
  assert(ps.diagnosticPareto && ps.feasiblePareto, 'both partner frontiers reported');
  eq(ps.diagnosticPareto.scope, 'unrestricted-diagnostic');
  eq(ps.feasiblePareto.scope, 'feasible-recommendation');
  eq(ps.feasiblePareto.mode, 'balanced');
  const rescued = partner.packages.find(p => p.key === 'player:cm5=>player:cp7');
  assert(rescued, 'rescued partner package listed: ' + partner.packages.map(p => p.key).join(','));
  eq(rescued.diagnosticParetoEfficient, false, 'rescued partner package diagnostic-dominated');
  eq(rescued.paretoEfficient, true, 'rescued partner package feasible-efficient');
  eq(rescued.paretoScope, 'feasible-recommendation');
  eq(rescued.dominatedBy.length, 0);
  eq(rescued.modeEligible, true);
  assert(rescued.diagnosticDominatedByKeys.includes('player:cm6=>player:cp7'), 'diagnostic dominator recorded: ' + rescued.diagnosticDominatedByKeys.join(','));
  assert(ps.diagnosticPareto.frontierKeys.includes('player:cm6=>player:cp7'), 'ineligible dominator stays on diagnostic frontier');
  assert(!ps.feasiblePareto.frontierKeys.includes('player:cm6=>player:cp7'), 'ineligible dominator absent from feasible frontier');
  assert(ps.feasiblePareto.frontierKeys.includes('player:cm5=>player:cp7'), 'rescued package on feasible frontier');
  assert(ps.feasibleFrontierRescuedFromDiagnosticDomination >= 1, 'rescued package count reported');
  for (const p of partner.packages) {
    assert(p.paretoEfficient === true && p.dominatedBy.length === 0, 'listed partner package feasible non-dominated: ' + p.key);
    assert(ps.feasiblePareto.frontierKeys.includes(p.key), 'listed partner package is on feasible frontier: ' + p.key);
    eq(p.diagnosticParetoEfficient !== undefined, true, 'diagnostic flag present on partner package');
  }
  /* Independently confirm dominance and ineligibility of the excluded dominator. */
  const teams = partnerTeams();
  const vecs = independentVectors(teams, [
    { give: ['player:cm5'], get: ['player:cp7'], key: 'player:cm5=>player:cp7' },
    { give: ['player:cm6'], get: ['player:cp7'], key: 'player:cm6=>player:cp7' }
  ]);
  assert(dominates(vecs.get('player:cm6=>player:cp7'), vecs.get('player:cm5=>player:cp7')), 'independent vectors confirm cm6=>cp7 dominates cm5=>cp7');
  const domRun = opt(teams, { proposed: { give: ['player:cm6'], get: ['player:cp7'] }, options: { maxPerSide: 1, maxPackageSize: 1, maxEvaluations: 80, deadlineMs: 120000 } });
  assert(domRun.proposed && domRun.proposed.valid, 'dominator package valid');
  eq(domRun.proposed.decision.recommendationEligibility.eligible, false, 'dominator ineligible in balanced');
  assert(domRun.proposed.decision.marketPrice.fairnessBucket === 'Unfair' || domRun.proposed.decision.recommendationEligibility.reasons.includes('no-measured-partner-benefit'), 'dominator ineligible by fairness or partner benefit');
  /* Max-benefit mode: every kept partner package is eligible, so feasible frontier equals diagnostic. */
  const pim = partnerIntel('max-benefit');
  const partnerM = pim.partners.find(p => String(p.teamId) === '2');
  const psm = partnerM.packageSearch;
  assert(psm.feasiblePareto && psm.diagnosticPareto, 'max-benefit partner frontiers reported');
  eq(JSON.stringify([...psm.feasiblePareto.frontierKeys].sort()), JSON.stringify([...psm.diagnosticPareto.frontierKeys].sort()), 'max-benefit feasible equals diagnostic when no kept package is guardrailed');
  assert(partnerM.packages.every(p => p.paretoEfficient === true && p.diagnosticParetoEfficient === true), 'max-benefit listed packages on both frontiers');
  return { balancedFeasible: ps.feasiblePareto.frontierKeys, balancedDiagnostic: ps.diagnosticPareto.frontierKeys, rescued: ps.feasibleFrontierRescuedFromDiagnosticDomination, dominatorReasons: domRun.proposed.decision.recommendationEligibility.reasons, dominatorBucket: domRun.proposed.decision.marketPrice.fairnessBucket, maxBenefitFeasibleEqualsDiagnostic: true };
});

/* 7. Sync/incremental parity with separated frontiers */
check('synchronous and incremental optimizers agree on both frontiers and the feasible recommendation', () => {
  const input = { teams: fairTeams(), slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'balanced', options: { weekly: false, maxPerSide: 2, maxPackageSize: 2, maxEvaluations: 120, deadlineMs: 120000 } };
  const sync = S.optimizeTrades(input);
  const job = S.createOptimizerJob(input);
  let steps = 0, last;
  do { last = job.step({ maxMs: 4, maxEvaluations: 7 }); steps++; } while (!last.done && steps < 2000);
  const inc = job.result();
  const keySig = r => JSON.stringify({ rec: r.recommendation.action, cand: r.recommendation.candidateId, alternates: r.alternatives.map(a => [a.key, a.utility, a.paretoEfficient, a.diagnosticParetoEfficient]), diagnostic: [...r.pareto.frontierKeys].sort(), feasible: [...r.pareto.feasible.frontierKeys].sort(), rescued: r.modeFilter.feasibleFrontierRescuedFromDiagnosticDomination, evals: r.search.evaluations });
  eq(keySig(sync), keySig(inc), 'sync/job parity for separated frontiers');
  assert(sync.pareto.feasible.frontierKeys.every(k => !sync.pareto.feasible.frontierKeys.includes(undefined)), 'feasible keys resolved');
  return { steps, evaluations: sync.search.evaluations, feasibleFrontierCount: sync.pareto.feasible.frontierCount, diagnosticFrontierCount: sync.pareto.frontierCount };
});

const outPath = path.join(ROOT, 'docs', 'audit', 'vault50', 'pareto-frontiers.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const receipt = {
  schemaVersion: 'vault50-pareto-frontiers-check-v1',
  generatedAt: new Date().toISOString(),
  engine: { strategyVersion: S.VERSION || null, recommendationPolicyVersion: S.RECOMMENDATION_POLICY_VERSION, defaultObjectivePolicy: S.DEFAULT_OBJECTIVE_POLICY },
  status: failed === 0 ? 'pass' : 'fail',
  assertions: { passed, failed, total: passed + failed },
  failures,
  scope: 'Milestone 1 regression for Pareto ordering: unrestricted diagnostic frontier vs feasible recommendation frontier, eligibility before dominance, independent exhaustive dominance reference, legacy pinned policy reproducibility, package-size bound enforcement and partnerIntelligence parity. Synthetic fixtures only; no pricing or grading change.',
  fixtureValuesChanged: false,
  officialPricingChanged: false,
  officialGradingWeightsChanged: false,
  sleeperWrites: false,
  checks: results
};
fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'ok   ' : 'FAIL ') + r.name);
if (failed) console.log(JSON.stringify(failures, null, 2));
console.log(JSON.stringify({ passed, failed, total: passed + failed, receipt: 'docs/audit/vault50/pareto-frontiers.json' }));
process.exit(failed ? 1 : 0);
