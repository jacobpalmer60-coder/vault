#!/usr/bin/env node
/* Vault 5.0 Phase 4: independent fixtures for all eight strategy objectives.
   Writes docs/audit/vault50/objectives.json (new Vault 5.0 receipt; never
   overwrites Vault 4.5/4.6 receipts). Fixture values are synthetic. */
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
const LEAGUE = { season: 2026, league_id: 'vault50-objectives', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const clone = x => JSON.parse(JSON.stringify(x));

/* Independent balanced-contender fixture: both teams 7-5, complete evidence. */
function fixtureTeams() {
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

function run(teams, objective) {
  return S.optimizeTrades({
    teams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective,
    recommendationMode: 'max-benefit',
    options: { maxPerSide: 2, maxPackageSize: 2, maxEvaluations: 400, deadlineMs: 120000, weekly: false }
  });
}

let passed = 0, failed = 0; const failures = []; const results = [];
function check(name, fn) {
  try { const detail = fn(); passed++; results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { failed++; failures.push({ name, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); results.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };

const ids = Object.keys(S.OBJECTIVES);
const base = {};
for (const id of ids) base[id] = run(fixtureTeams(), id);

/* 1. All eight objectives exist with distinct preference vectors and versioned policy metadata */
check('all eight objectives expose distinct provisional preference vectors and the versioned objective policy', () => {
  eq(ids.length, 8, 'objective count');
  const weightVectors = new Set(ids.map(id => JSON.stringify(S.OBJECTIVES[id].weights)));
  eq(weightVectors.size, 8, 'all eight weight vectors distinct');
  for (const id of ids) {
    const o = S.OBJECTIVES[id], r = base[id];
    assert(o.label && typeof o.label === 'string', id + ' has label');
    eq(JSON.stringify(r.objective.weights), JSON.stringify(o.weights), id + ' weights exposed unchanged');
    eq(r.objective.selected, id);
    eq(r.objective.source, 'manager-selected');
    eq(r.objective.objectivePolicy, 'vault50-bounded-v1');
    eq(r.objective.weightsStatus, 'provisional policy weights, not calibrated probabilities');
    eq(r.objective.policyStatus, 'provisional-policy-not-calibrated');
  }
  return { objectives: ids, weightVectors: weightVectors.size };
});

/* 2. Each objective produces a ranked measured result under exploration mode without acceptance probabilities */
check('each objective ranks measured outcomes with sensitivity, non-dominance and no acceptance probability', () => {
  const out = {};
  for (const id of ids) {
    const r = base[id];
    eq(r.recommendation.action, 'trade', id + ' trade recommendation');
    const top = r.alternatives[0];
    assert(top && top.key, id + ' has top alternative');
    assert(top.utility > 0.01, id + ' top utility above required margin');
    assert(typeof top.partner.utility === 'number', id + ' partner utility measured');
    assert(top.decision.recommendationEligibility.eligible === true, id + ' top eligible in max-benefit');
    assert(top.decision.marketPrice && top.decision.marketPrice.complete === true, id + ' market price complete');
    assert(top.outcome && typeof top.outcome === 'object', id + ' outcome dimensions exposed');
    assert(top.components && typeof top.components === 'object', id + ' normalized components exposed');
    assert(top.rawComponents && typeof top.rawComponents === 'object', id + ' raw components exposed');
    assert(r.alternatives.every(a => !a.dominatedBy || a.dominatedBy.length === 0), id + ' alternatives are non-dominated');
    assert(r.alternatives.every(a => a.decision.recommendationEligibility.eligible === true), id + ' alternatives eligible in max-benefit');
    eq(r.alternatives[0].id, r.recommendation.candidateId, id + ' recommendation matches first ranked alternative');
    eq(r.recommendation.acceptanceAssumption, false);
    assert(!Object.prototype.hasOwnProperty.call(r.recommendation, 'acceptanceProbability'), id + ' no acceptanceProbability in recommendation');
    assert(!Object.prototype.hasOwnProperty.call(r.recommendation, 'acceptanceLikelihood'), id + ' no acceptanceLikelihood in recommendation');
    assert(!Object.prototype.hasOwnProperty.call(top, 'acceptanceProbability'), id + ' no acceptanceProbability in candidate');
    assert(r.sensitivity && r.sensitivity.status === 'provisional-policy-sensitivity', id + ' sensitivity present');
    eq(r.sensitivity.perturbation, 0.25);
    eq(r.search.globalOptimalityClaimed, false);
    assert(Array.isArray(r.limitations) && r.limitations.some(x => /No acceptance probability|not acceptance/i.test(x)), id + ' acceptance limit disclosed');
    out[id] = { topKey: top.key, utility: top.utility, partnerUtility: top.partner.utility, components: Object.keys(top.components).filter(k => typeof top.components[k] === 'number').sort(), sensitivityStable: r.sensitivity.recommendationStable };
  }
  return out;
});

/* 3. Manager-selected objective is kept separate from engine assessment */
check('engine assessment stays fixed while manager-selected objective changes ranking context', () => {
  const assessed = ids.map(id => base[id].assessment.myTeam.assessment.recommendedObjective);
  const unique = new Set(assessed);
  eq(unique.size, 1, 'engine assessment recommends the same objective for every manager selection');
  for (const id of ids) {
    const r = base[id];
    eq(r.assessment.myTeam.assessment.selectedObjective, null, 'engine assessment row keeps no manager selection');
    eq(r.objective.selected, id);
    eq(r.objective.source, 'manager-selected');
    eq(r.objective.label, S.OBJECTIVES[id].label);
    assert(r.assessment.myTeam.assessment.selectionNote && /separate from a manager-selected/i.test(r.assessment.myTeam.assessment.selectionNote), 'assessment separation note');
  }
  return { engineRecommendedObjective: assessed[0], managerSelections: ids };
});

/* 4. Objective conflicts and legitimate agreement are grouped and explained */
check('objective conflicts produce different packages and legitimate agreement groups share multi-dimension packages', () => {
  const groups = {};
  for (const id of ids) { const key = base[id].alternatives[0].key; (groups[key] = groups[key] || []).push(id); }
  const keys = Object.keys(groups);
  assert(keys.length >= 2, 'at least two distinct top packages across objectives');
  assert(base.contend.alternatives[0].key !== base.rebuild.alternatives[0].key, 'contend and rebuild disagree');
  assert(groups[base.contend.alternatives[0].key].includes('consolidate') && groups[base.contend.alternatives[0].key].includes('acquire_undervalued'), 'contend/consolidate/acquire_undervalued share the win-now guard upgrade');
  assert(groups[base.rebuild.alternatives[0].key].includes('retool') && groups[base.rebuild.alternatives[0].key].includes('accumulate_picks') && groups[base.rebuild.alternatives[0].key].includes('sell_depreciating') && groups[base.rebuild.alternatives[0].key].includes('maintain'), 'retool/rebuild/maintain/accumulate_picks/sell_depreciating share the veteran-for-pick-and-RB package');
  const explanation = 'Agreement among retool, rebuild, maintain, accumulate_picks and sell_depreciating is legitimate: the shared package (T1 RB1 for 2027 1st + T2 RB2) improves future, capital, youth and depreciation dimensions together, whose weights dominate those objectives. Agreement among contend, consolidate and acquire_undervalued is legitimate: their shared package (T1 WR0 for T2 RB2 + T2 WR2) improves lineup and consolidation/undervalued utility. Contend versus rebuild is a real conflict and selects different packages.';
  return { groups, explanation };
});

/* 5. Changed inputs change all eight objectives; at least four change their top package */
check('input changes alter measured utility for all eight objectives and change the top package for most', () => {
  const aged = fixtureTeams();
  for (const t of aged) for (const p of t.plist) p.age += 4;
  const changed = {}, topChanged = [];
  let topChangeCount = 0;
  for (const id of ids) {
    const before = base[id], after = run(aged, id);
    const bTop = before.alternatives[0], aTop = after.alternatives[0];
    const utilityChanged = JSON.stringify(before.alternatives.map(a => [a.key, a.utility])) !== JSON.stringify(after.alternatives.map(a => [a.key, a.utility]));
    const keyChanged = bTop.key !== aTop.key;
    assert(utilityChanged, id + ' measured ranking responds to age input');
    if (keyChanged) { topChangeCount++; topChanged.push(id); }
    changed[id] = { keyChanged, beforeKey: bTop.key, afterKey: aTop.key, beforeUtility: bTop.utility, afterUtility: aTop.utility };
  }
  assert(topChangeCount >= 4, 'at least four objectives change top package after aging core: ' + topChangeCount);
  return { agedByYears: 4, topChangeCount, topChanged, changed };
});

/* 6. Incomplete manager evidence blocks all eight objectives without zero substitution */
check('incomplete manager evidence blocks every objective and stays unknown instead of zero', () => {
  const inc = fixtureTeams();
  const p = inc[0].plist.find(x => x.id === 't1-wr2');
  delete p.value; delete p.age; delete p.ppg; delete p.projected;
  const out = {};
  for (const id of ids) {
    const r = run(inc, id);
    eq(r.recommendation.action, 'do-nothing', id + ' blocked on incomplete manager evidence');
    eq(r.alternatives.length, 0, id + ' no alternatives ranked with incomplete manager evidence');
    const text = (r.recommendation.rationale || '') + ' ' + (r.limitations || []).join(' ');
    assert(/evidence|complete|unknown/i.test(text), id + ' evidence limitation disclosed');
    assert(r.recommendation.acceptanceAssumption === false, id + ' no acceptance assumption');
    out[id] = { action: r.recommendation.action, noSuitableOpportunity: r.recommendation.noSuitableOpportunity, rationale: r.recommendation.rationale };
  }
  return out;
});

/* 7. Policy safeguards: no official pricing/grading or Vault Values changes */
check('objective support stays inside the versioned provisional policy and never claims official pricing or grading changes', () => {
  for (const id of ids) {
    const r = base[id];
    assert(r.limitations.some(x => /No official pricing, grading weights or Vault Values are changed/i.test(x)), id + ' official-change limit disclosed');
    eq(r.objective.objectivePolicy, 'vault50-bounded-v1');
    eq(r.objectivePolicy.id, 'vault50-bounded-v1');
    eq(r.recommendation.objectivePolicy, 'vault50-bounded-v1');
    eq(r.objectivePolicy.status, 'provisional-policy-not-calibrated');
  }
  return { objectivePolicy: 'vault50-bounded-v1', weightsChanged: false, officialPricingChanged: false, officialGradingWeightsChanged: false, vaultValuesChanged: false };
});


/* Separate edge-case proposals, not a claim the optimizer chooses these trades.
 * Each fixture modifies only named owned assets; the independent references use
 * explicit arithmetic or sign/guardrail conditions rather than top-key matching. */
const edgeCases=[
 {id:'contend',give:['player:t1-wr2'],get:['player:t2-wr2'],test:c=>eq(c.outcome.lineupDelta,3.2,'exact starter PPG gain')},
 {id:'retool',give:['player:t1-wr2'],get:['player:t2-wr2'],edit:t=>Object.assign(t[1].plist.find(p=>p.id==='t2-wr2'),{age:21,ppg:13.9,value:5430}),test:c=>{eq(c.outcome.lineupDelta,0);assert(c.rawComponents.youth>0,'same production, younger core');}},
 {id:'rebuild',give:['player:t1-rb0'],get:['player:t2-rb2','pick:2027-1-2'],edit:t=>Object.assign(t[1].plist.find(p=>p.id==='t2-rb2'),{age:21}),test:c=>{assert(c.outcome.lineupDelta<0,'current output sacrificed');assert(c.rawComponents.capital>0,'future capital received');}},
 {id:'maintain',give:['player:t1-wr2'],get:['player:t2-wr2'],edit:t=>Object.assign(t[1].plist.find(p=>p.id==='t2-wr2'),{age:25,ppg:13.9,value:5430}),test:c=>{eq(c.outcome.lineupDelta,0);eq(c.outcome.marketValueDelta,0);assert(Math.abs(c.utility)<0.01,'identical swap has no measured gain');}},
 {id:'consolidate',give:['player:t1-rb1','player:t1-wr0'],get:['player:t2-wr2'],test:c=>{assert(c.outcome.lineupDelta>0,'bench consolidation improves starter lineup');assert(c.rawComponents.depth<0,'fewer reserve assets exposes depth cost');}},
 {id:'accumulate_picks',give:['pick:2027-1-1'],get:['pick:2027-1-2'],edit:t=>{t[0].picks[0].value=2000;t[1].picks[0].value=4500;},test:c=>{eq(c.outcome.lineupDelta,0);eq(c.outcome.marketValueDelta,2500);assert(c.rawComponents.capital>0,'pick-only capital gain');}},
 {id:'sell_depreciating',give:['player:t1-rb1'],get:['player:t2-rb1'],edit:t=>Object.assign(t[1].plist.find(p=>p.id==='t2-rb1'),{age:21,ppg:8.2,value:2790}),test:c=>{eq(c.outcome.lineupDelta,0);assert(c.rawComponents.depreciation>0,'old RB removed');assert(c.rawComponents.youth>0,'age improves');}},
 {id:'acquire_undervalued',give:['player:t1-wr2'],get:['player:t2-wr2'],edit:t=>Object.assign(t[1].plist.find(p=>p.id==='t2-wr2'),{age:25,ppg:17.1,value:2200}),test:c=>{assert(c.rawComponents.undervalued>0,'productive low-price WR improves positional price rate');eq(c.outcome.lineupDelta,3.2);}}
];
for(const f of edgeCases)check('isolated objective edge: '+f.id,()=>{
 const t=fixtureTeams();if(f.edit)f.edit(t);
 const r=S.optimizeTrades({teams:t,slots:SLOTS,league:LEAGUE,myRosterId:1,partnerRosterId:2,objective:f.id,recommendationMode:'max-benefit',proposed:{give:f.give,get:f.get},options:{maxPerSide:2,maxPackageSize:2,maxEvaluations:8,deadlineMs:120000,weekly:false}});
 const c=r.proposed;
 assert(c&&c.valid&&c.evidenceComplete,'proposed package measured');
 f.test(c);
 return {key:c.key,outcome:c.outcome,rawComponents:c.rawComponents,utility:c.utility};
});

const outPath = path.join(ROOT, 'docs', 'audit', 'vault50', 'objectives.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const receipt = {
  schemaVersion: 'vault50-objectives-check-v1',
  generatedAt: new Date().toISOString(),
  engine: { strategyVersion: S.VERSION || null, recommendationPolicyVersion: S.RECOMMENDATION_POLICY_VERSION, defaultObjectivePolicy: S.DEFAULT_OBJECTIVE_POLICY },
  status: failed === 0 ? 'pass' : 'fail',
  assertions: { passed, failed, total: passed + failed },
  failures,
  scope: 'Phase 4 independent fixtures for all eight strategy objectives (contend, retool, rebuild, maintain, consolidate, accumulate_picks, sell_depreciating, acquire_undervalued): distinct provisional weight vectors, measured ranking and sensitivity, manager-selected objective separation from engine assessment, conflict/agreement explanation, input-response checks, incomplete-evidence blocking and no official pricing/grading changes. Synthetic fixture values only.',
  mode: 'max-benefit exploration mode with bounded policy (vault50-bounded-v1), fixed maxEvaluations=400 and deadlineMs=120000 for deterministic checks; bounded search still claims no global optimality.',
  fixtureValuesChanged: false,
  officialPricingChanged: false,
  officialGradingWeightsChanged: false,
  vaultValuesChanged: false,
  sleeperWrites: false,
  checks: results
};
fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'ok   ' : 'FAIL ') + r.name);
if (failed) console.log(JSON.stringify(failures, null, 2));
console.log(JSON.stringify({ passed, failed, total: passed + failed, receipt: 'docs/audit/vault50/objectives.json' }));
process.exit(failed ? 1 : 0);
