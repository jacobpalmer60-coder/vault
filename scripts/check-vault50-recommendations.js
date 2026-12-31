#!/usr/bin/env node
/* Vault 5.0 recommendation policy, objective normalization, evidence and transition
   status checks. Writes docs/audit/vault50/recommendations.json (new Vault 5.0 receipt;
   never overwrites Vault 4.5/4.6 receipts). */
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
const LEAGUE = { season: 2026, league_id: 'vault50-recommendations', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const clone = x => JSON.parse(JSON.stringify(x));

let passed = 0, failed = 0; const failures = []; const results = [];
function check(name, fn) {
  try { const detail = fn(); passed++; results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { failed++; failures.push({ name, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); results.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const close = (a, b, eps = 1e-3, m) => { if (!(typeof a === 'number' && Math.abs(a - b) <= eps)) throw new Error((m || 'not close') + `: got ${a}, expected ${b}`); };

function run(teams, input = {}) {
  const { options = {}, ...rest } = input;
  return S.optimizeTrades({ teams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { maxPerSide: 2, maxPackageSize: 2, weekly: false, ...options }, ...rest });
}

/* Fixture A: extreme market imbalance (Dallas Goedert 2,737 for Jahmyr Gibbs 11,620 + 2027 first 3,000).
   Synthetic fixture values only; not a price update or grading change. */
const GOEDERT = {
  teams: [
    { rosterId: 1, teamName: 'Mine', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('goedert', 'Dallas Goedert', 'TE', 30, 11, 2737), P('m-qb', 'Mine QB', 'QB', 27, 22, 5200), P('m-rb1', 'Mine RB1', 'RB', 26, 16, 4200), P('m-rb2', 'Mine RB2', 'RB', 24, 13, 3000),
      P('m-wr1', 'Mine WR1', 'WR', 27, 17, 5600), P('m-wr2', 'Mine WR2', 'WR', 25, 15, 4400), P('m-wr3', 'Mine WR3', 'WR', 23, 11, 2600), P('m-te2', 'Mine TE2', 'TE', 24, 7, 900)
    ], picks: [K(2027, 1, 1, 3000), K(2027, 2, 1, 1100), K(2028, 1, 1, 2500)] },
    { rosterId: 2, teamName: 'Partner', ownerId: 'u2', strategySeason: 2026, record: { wins: 8, losses: 4, ties: 0, fpts: 1550, fptsAgainst: 1400 }, plist: [
      P('gibbs', 'Jahmyr Gibbs', 'RB', 24, 20, 11620), P('p-qb', 'Partner QB', 'QB', 28, 21, 5000), P('p-rb2', 'Partner RB2', 'RB', 27, 11, 2200), P('p-wr1', 'Partner WR1', 'WR', 26, 16, 5200),
      P('p-wr2', 'Partner WR2', 'WR', 24, 13, 3600), P('p-wr3', 'Partner WR3', 'WR', 22, 9, 1800), P('p-te1', 'Partner TE1', 'TE', 27, 10, 2400)
    ], picks: [K(2027, 1, 2, 3000), K(2027, 2, 2, 1200), K(2028, 1, 2, 2600)] },
    { rosterId: 3, teamName: 'Other', ownerId: 'u3', strategySeason: 2026, record: { wins: 3, losses: 9, ties: 0, fpts: 1250, fptsAgainst: 1520 }, plist: [
      P('o-qb', 'Other QB', 'QB', 29, 18, 3500), P('o-rb1', 'Other RB1', 'RB', 28, 14, 3200), P('o-rb2', 'Other RB2', 'RB', 23, 10, 1800), P('o-wr1', 'Other WR1', 'WR', 27, 14, 4000), P('o-wr2', 'Other WR2', 'WR', 24, 10, 2200), P('o-te1', 'Other TE1', 'TE', 31, 9, 1800)
    ], picks: [K(2027, 1, 3, 3300), K(2028, 1, 3, 2800)] }
  ],
  proposed: { give: ['player:goedert'], get: ['player:gibbs', 'pick:2027-1-2'] }
};

/* Fixture B: fair both-gain package (T1 WR2 for T2 WR2; market gap 8.47% = Fair). */
const FAIR = {
  teams: [
    { rosterId: 1, teamName: 'T1', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('t1-qb0', 'T1 QB0', 'QB', 29, 20.4, 8160), P('t1-rb0', 'T1 RB0', 'RB', 23, 16.3, 6590), P('t1-rb1', 'T1 RB1', 'RB', 29, 8.2, 2790), P('t1-rb2', 'T1 RB2', 'RB', 25, 15.3, 5920), P('t1-wr0', 'T1 WR0', 'WR', 24, 9.2, 3940), P('t1-wr1', 'T1 WR1', 'WR', 23, 10.2, 4450), P('t1-wr2', 'T1 WR2', 'WR', 25, 13.9, 5430), P('t1-te0', 'T1 TE0', 'TE', 27, 6.4, 2480)
    ], picks: [K(2027, 1, 1, 3000)] },
    { rosterId: 2, teamName: 'T2', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('t2-qb0', 'T2 QB0', 'QB', 29, 17.6, 7180), P('t2-rb0', 'T2 RB0', 'RB', 27, 7.8, 2970), P('t2-rb1', 'T2 RB1', 'RB', 29, 9.2, 3140), P('t2-rb2', 'T2 RB2', 'RB', 24, 12.1, 4960), P('t2-wr0', 'T2 WR0', 'WR', 28, 8.6, 3090), P('t2-wr1', 'T2 WR1', 'WR', 23, 7.8, 3610), P('t2-wr2', 'T2 WR2', 'WR', 29, 17.1, 5910), P('t2-te0', 'T2 TE0', 'TE', 30, 8.6, 2770)
    ], picks: [K(2027, 1, 2, 3000)] }
  ],
  options: { maxPerSide: 1, maxPackageSize: 1 },
  packageKey: 'player:t1-wr2=>player:t2-wr2'
};
const fairOpts = extra => ({ ...FAIR.options, ...extra });

/* Transition fixture: three active teams; team 3 is dissolved with two picks and one player. */
function transitionTeams() {
  return [
    { rosterId: 1, teamName: 'One', ownerId: 'u1', record: { wins: 8, losses: 4, ties: 0 }, strategySeason: 2026, plist: [P('one-a', 'One A', 'QB', 27, 20, 5000), P('one-b', 'One B', 'WR', 25, 14, 4000)], picks: [K(2027, 1, 1, 3000), K(2028, 1, 1, 2600)] },
    { rosterId: 2, teamName: 'Two', ownerId: 'u2', record: { wins: 6, losses: 6, ties: 0 }, strategySeason: 2026, plist: [P('two-a', 'Two A', 'RB', 26, 16, 4800), P('two-b', 'Two B', 'TE', 24, 9, 2000)], picks: [K(2027, 1, 2, 3100), K(2028, 1, 2, 2700)] },
    { rosterId: 3, teamName: 'Three', ownerId: 'u3', record: { wins: 2, losses: 10, ties: 0 }, strategySeason: 2026, plist: [P('three-a', 'Three A', 'WR', 30, 11, 2200)], picks: [K(2027, 1, 3, 3200), K(2028, 2, 3, 900)] }
  ];
}
function transition(extra = {}) {
  return S.transitionPlan({ teams: transitionTeams(), slots: SLOTS, league: LEAGUE, transition: extra });
}

/* 1. Defaults, modes and objective policy metadata */
check('default recommendation mode is balanced and default objective policy is bounded', () => {
  eq(S.DEFAULT_OBJECTIVE_POLICY, 'vault50-bounded-v1');
  eq(S.RECOMMENDATION_POLICY_VERSION, 'vault50-recommendation-modes-v1');
  eq(S.normalizeRecommendationMode(undefined).id, 'balanced');
  eq(S.normalizeRecommendationMode('benefits').id, 'balanced');
  eq(S.normalizeRecommendationMode('max_benefit').id, 'max-benefit');
  eq(S.normalizeRecommendationMode('strategic opportunities').id, 'strategic');
  const a = run(GOEDERT.teams);
  const b = run(GOEDERT.teams, { recommendationMode: 'balanced' });
  eq(a.recommendationMode.id, 'balanced'); eq(a.objectivePolicy.id, 'vault50-bounded-v1');
  eq(a.recommendation.mode, 'balanced'); eq(a.recommendation.objectivePolicy, 'vault50-bounded-v1');
  eq(b.recommendation.candidateId, a.recommendation.candidateId);
  eq(a.search.globalOptimalityClaimed, false);
  assert(Array.isArray(a.limitations) && a.limitations.some(x => /balanced/i.test(x)), 'balanced limitation disclosed');
  return { defaultMode: a.recommendationMode.id, policy: a.objectivePolicy.id, candidate: a.recommendation.candidateId };
});

/* 2. Goedert/Gibbs+first fixture: balanced never recommends; strategic excludes extreme; max-benefit discloses downside */
check('Goedert/Gibbs+first fixture: balanced returns no suitable, strategic excludes Unfair, max-benefit discloses partner downside', () => {
  const balanced = run(GOEDERT.teams, { proposed: GOEDERT.proposed });
  eq(balanced.recommendation.action, 'do-nothing');
  eq(balanced.recommendation.noSuitableOpportunity, true);
  eq(balanced.alternatives.length, 0);
  assert(balanced.modeFilter.baseRecommendable > 0 && balanced.modeFilter.eligibleRecommendable === 0, 'measured candidates exist but none eligible');
  assert(balanced.modeFilter.excludedReasonCounts['market-price-outside-validated-fair-band'] > 0, 'fair-band exclusion counted');
  assert(balanced.modeFilter.excludedReasonCounts['two-sided-not-mutual'] > 0, 'not-mutual exclusion counted');
  assert(/No suitable opportunity/.test(balanced.recommendation.rationale), 'no-suitable rationale present');
  const pbal = balanced.proposed;
  assert(pbal && pbal.key === 'player:goedert=>pick:2027-1-2|player:gibbs', 'proposed package resolved: ' + (pbal && pbal.key));
  eq(pbal.decision.marketPrice.complete, true);
  eq(pbal.decision.marketPrice.giveValue, 2737);
  eq(pbal.decision.marketPrice.getValue, 14620);
  eq(pbal.decision.marketPrice.netValue, 11883);
  close(pbal.decision.marketPrice.pctApart, 136.9246, 0.01, 'pct apart');
  eq(pbal.decision.marketPrice.fairnessBucket, 'Unfair');
  assert(/never a grading change/.test(pbal.decision.marketPrice.fairnessBandSource), 'policy band separated from grading');
  eq(pbal.decision.recommendationEligibility.eligible, false);
  assert(pbal.decision.recommendationEligibility.reasons.includes('market-price-outside-validated-fair-band'), 'balanced rejects Unfair package');
  assert(pbal.decision.recommendationEligibility.reasons.includes('no-measured-partner-benefit'), 'balanced rejects partner-negative package');
  eq(pbal.decision.recommendationEligibility.partnerDownsideDisclosed, false);

  const strategic = run(GOEDERT.teams, { recommendationMode: 'strategic', proposed: GOEDERT.proposed });
  assert(strategic.modeFilter.excludedReasonCounts['market-imbalance-beyond-validated-lopsided-boundary'] > 0, 'strategic excludes extreme imbalance');
  eq(strategic.proposed.decision.recommendationEligibility.eligible, false);
  assert(strategic.proposed.decision.recommendationEligibility.reasons.includes('market-imbalance-beyond-validated-lopsided-boundary'), 'strategic proposed package excluded');
  assert(strategic.recommendation.action === 'do-nothing' || strategic.recommendation.candidateId !== strategic.proposed.id, 'strategic never recommends the Unfair proposed package');
  assert(!strategic.alternatives.some(c => c.key === strategic.proposed.key), 'Unfair proposed package absent from strategic alternatives');
  assert(strategic.alternatives.every(c => c.decision && c.decision.marketPrice && c.decision.marketPrice.fairnessBucket !== 'Unfair'), 'no Unfair package in strategic alternatives');
  if (strategic.recommendation.action === 'trade') {
    const srec = strategic.alternatives[0];
    assert(srec && srec.decision.recommendationEligibility.eligible === true, 'strategic top alternative is mode eligible');
    assert(srec.decision.marketPrice.pctApart < 41, 'strategic top alternative stays inside the non-extreme boundary');
    eq(strategic.recommendation.partnerDownsideDisclosed, srec.partner.utility == null || srec.partner.utility <= 0.01, 'partner cost disclosed when partner does not measurably benefit');
  }
  assert(strategic.modeFilter.feasibleFrontierRescuedFromDiagnosticDomination > 0, 'strategic frontier includes packages rescued from domination by mode-ineligible packages');

  const max = run(GOEDERT.teams, { recommendationMode: 'max-benefit', proposed: GOEDERT.proposed });
  eq(max.recommendation.action, 'trade');
  eq(max.recommendation.mode, 'max-benefit');
  eq(max.recommendation.objectivePolicy, 'vault50-bounded-v1');
  eq(max.recommendation.partnerDownsideDisclosed, true);
  assert(max.recommendation.partnerDisclosure && max.recommendation.partnerDisclosure.partnerDownsideDisclosed === true, 'recommendation partner disclosure present');
  assert(max.recommendation.twoSidedCategory !== 'benefits-both' && max.recommendation.twoSidedCategory !== 'competing-strategic-benefits', 'never labeled mutual/balanced');
  assert(/Maximum personal benefit exploration/i.test(max.recommendation.rationale), 'exploration label in rationale');
  assert(!/balanced opportunity/i.test(max.recommendation.rationale), 'no balanced label in exploration rationale');
  eq(max.modeFilter.mode, 'max-benefit');
  eq(max.modeFilter.excludedRecommendable, 0);
  const pkg = max.proposed;
  eq(pkg.decision.recommendationEligibility.eligible, true);
  eq(pkg.decision.recommendationEligibility.partnerDownsideDisclosed, true);
  assert(pkg.decision.recommendationEligibility.partnerDownside === 'measured-unfavorable-partner', 'explicit partner downside label');
  assert(/Exploration mode only/i.test(pkg.decision.recommendationEligibility.note), 'exploration note');
  return {
    balanced: { action: balanced.recommendation.action, noSuitable: balanced.recommendation.noSuitableOpportunity, excluded: balanced.modeFilter.excludedReasonCounts },
    strategic: { action: strategic.recommendation.action, candidateKey: strategic.alternatives[0] ? strategic.alternatives[0].key : null, excluded: strategic.modeFilter.excludedReasonCounts, rescued: strategic.modeFilter.feasibleFrontierRescuedFromDiagnosticDomination },
    maxBenefit: { action: max.recommendation.action, candidate: max.recommendation.candidateId, category: max.recommendation.twoSidedCategory, partnerDownsideDisclosed: max.recommendation.partnerDownsideDisclosed },
    proposedMarket: { giveValue: 2737, getValue: 14620, netValue: 11883, pctApart: pbal.decision.marketPrice.pctApart, bucket: pbal.decision.marketPrice.fairnessBucket }
  };
});

/* 3. Balanced default can recommend a fair both-gain package with complete evidence */
check('balanced default recommends a fair both-gain package on complete evidence', () => {
  const out = run(FAIR.teams, { options: fairOpts() });
  eq(out.recommendationMode.id, 'balanced');
  eq(out.objectivePolicy.id, 'vault50-bounded-v1');
  eq(out.recommendation.action, 'trade');
  const rec = out.recommendation;
  assert(rec.twoSidedCategory === 'competing-strategic-benefits' || rec.twoSidedCategory === 'benefits-both', 'mutual or competing both-gain category: ' + rec.twoSidedCategory);
  assert(rec.managerUtility > 0.01 && rec.partnerUtility > 0.01, 'both measured utilities positive');
  eq(rec.partnerDownsideDisclosed, false);
  eq(rec.partnerDisclosure && rec.partnerDisclosure.evidenceComplete, true);
  assert(rec.partnerDisclosure.partnerUtility > 0.01, 'partner disclosure reports measured benefit');
  assert(out.modeFilter.eligibleRecommendable >= 1, 'at least one eligible package');
  assert(out.alternatives.length >= 1, 'at least one eligible alternative');
  for (const c of out.alternatives) {
    assert(c.decision.marketPrice.fairnessBucket === 'Fair', 'alternative inside Fair band');
    assert(c.decision.marketPrice.pctApart < 14, 'alternative pctApart under Fair threshold');
    assert(c.partner.utility > 0.01 && c.utility > 0.01, 'alternative benefits both sides');
    assert(c.decision.recommendationEligibility.eligible === true, 'alternative mode eligible');
    assert(!c.partner.damagesPartner, 'alternative not partner-damaging');
    assert((c.guardrails || []).length === 0, 'alternative has no hard guardrails');
  }
  const target = out.alternatives.find(c => c.key === FAIR.packageKey);
  assert(target, 'fair package present among balanced alternatives: ' + out.alternatives.map(c => c.key).join(','));
  close(target.decision.marketPrice.pctApart, 8.4656, 0.02, 'fair pct apart');
  eq(target.decision.marketPrice.fairnessBucket, 'Fair');
  eq(rec.candidateId, target.id);
  return { candidate: rec.candidateId, key: target.key, utility: rec.managerUtility, partnerUtility: rec.partnerUtility, pctApart: target.decision.marketPrice.pctApart, category: rec.twoSidedCategory, eligible: out.modeFilter.eligibleRecommendable };
});

/* 4. Strategic mode: allows non-extreme measured trade and discloses partner cost */
check('strategic mode allows measured partner cost inside the non-extreme boundary and never claims mutual benefit when partner is unfavorable', () => {
  const out = run(FAIR.teams, { recommendationMode: 'strategic', options: fairOpts() });
  eq(out.recommendation.action, 'trade');
  eq(out.recommendation.mode, 'strategic');
  assert(out.alternatives.every(c => c.decision.marketPrice.fairnessBucket !== 'Unfair'), 'no Unfair package in strategic alternatives');
  assert(out.modeFilter.excludedReasonCounts['market-imbalance-beyond-validated-lopsided-boundary'] > 0, 'extreme packages excluded');
  const rec = out.recommendation;
  if (rec.partnerUtility != null && rec.partnerUtility <= 0.01) {
    assert(rec.twoSidedCategory !== 'benefits-both' && rec.twoSidedCategory !== 'competing-strategic-benefits', 'non-mutual package not labeled mutual');
    eq(rec.partnerDownsideDisclosed, true);
  }
  return { candidate: rec.candidateId, category: rec.twoSidedCategory, bucket: out.alternatives[0] && out.alternatives[0].decision.marketPrice.fairnessBucket, partnerDownsideDisclosed: rec.partnerDownsideDisclosed };
});

/* 5. Incomplete partner evidence: excluded in balanced, disclosed subtotal only in strategic, never zero */
check('incomplete partner evidence is excluded in balanced and allowed in strategic only with disclosed known subtotal, never measured zero', () => {
  const inc = clone(FAIR.teams);
  const missing = inc[1].plist.find(p => p.id === 't2-wr0');
  delete missing.value; delete missing.age; delete missing.ppg; delete missing.projected;
  const opts = fairOpts();
  const balanced = run(inc, { proposed: { give: ['player:t1-wr2'], get: ['player:t2-wr2'] }, options: opts });
  eq(balanced.recommendation.action, 'do-nothing');
  eq(balanced.recommendation.noSuitableOpportunity, true);
  assert(balanced.modeFilter.excludedReasonCounts['partner-evidence-incomplete'] > 0, 'balanced excludes incomplete partner evidence');
  const pb = balanced.proposed;
  eq(pb.decision.recommendationEligibility.eligible, false);
  assert(pb.decision.recommendationEligibility.reasons.includes('partner-evidence-incomplete'), 'incomplete partner reason');
  eq(pb.partner.evidenceComplete, false);
  eq(pb.partner.knownSubtotal, true);
  eq(pb.partner.utility, null);
  eq(pb.partner.measuredBenefit, null);
  assert(pb.partner.costComponents.length >= 0, 'known measured cost components list exists');

  const strategic = run(inc, { recommendationMode: 'strategic', proposed: { give: ['player:t1-wr2'], get: ['player:t2-wr2'] }, options: opts });
  eq(strategic.recommendation.action, 'trade');
  eq(strategic.recommendation.mode, 'strategic');
  eq(pb.decision.recommendationEligibility.eligible, false);
  const ps = strategic.proposed;
  eq(ps.decision.recommendationEligibility.eligible, true);
  eq(ps.decision.recommendationEligibility.partnerDownsideDisclosed, true);
  eq(ps.decision.recommendationEligibility.partnerDownside, 'partner-evidence-incomplete');
  eq(ps.partner.evidenceComplete, false);
  eq(ps.partner.knownSubtotal, true);
  eq(ps.partner.utility, null);
  eq(ps.decision.twoSidedCategory, 'partner-impact-incomplete');
  assert(!/mutual/i.test(ps.decision.twoSidedLabel), 'incomplete partner package never labeled mutual');
  const rec = strategic.recommendation;
  eq(rec.partnerDownsideDisclosed, true);
  eq(rec.partnerDisclosure.knownSubtotal, true);
  eq(rec.partnerDisclosure.partnerUtility, null);
  assert(rec.twoSidedCategory === 'partner-impact-incomplete' || rec.twoSidedCategory === 'benefits-you-partner-unfavorable', 'strategic incomplete recommendation category is not mutual: ' + rec.twoSidedCategory);
  assert(!(rec.partnerDisclosure.evidenceComplete === true && rec.partnerDisclosure.knownSubtotal === true), 'completeness flags are not contradictory');
  return { balanced: { action: balanced.recommendation.action, reasons: pb.decision.recommendationEligibility.reasons }, strategic: { action: rec.action, candidate: rec.candidateId, category: rec.twoSidedCategory, knownSubtotal: rec.partnerDisclosure.knownSubtotal, partnerUtility: rec.partnerDisclosure.partnerUtility } };
});

/* 6. Constraints and unknown manager evidence */
check('protected assets are never recommended and incomplete manager evidence blocks recommendation', () => {
  const protectedOut = run(FAIR.teams, { options: fairOpts({ constraints: { protectPlayerKeys: ['player:t1-wr2'] } }) });
  const all = [...(protectedOut.alternatives || []), ...(protectedOut.proposed && protectedOut.proposed.valid ? [protectedOut.proposed] : []), ...(protectedOut.recommendation && protectedOut.recommendation.give ? [protectedOut.recommendation] : [])];
  assert(!all.some(c => (c.give || []).some(a => a.key === 'player:t1-wr2')), 'protected asset never appears in recommended or alternative packages');
  assert(!protectedOut.alternatives.some(c => c.key === FAIR.packageKey), 'fair package blocked when its outgoing asset is protected');
  assert(protectedOut.constraints.protectPlayerKeys.includes('player:t1-wr2'), 'constraint echoed in result');

  const incMine = clone(FAIR.teams);
  const p = incMine[0].plist.find(x => x.id === 't1-wr2');
  delete p.value; delete p.age; delete p.ppg; delete p.projected;
  const out = run(incMine, { options: fairOpts() });
  eq(out.recommendation.action, 'do-nothing');
  assert(out.recommendation.rationale && /evidence|complete|unknown/i.test(out.recommendation.rationale + ' ' + out.limitations.join(' ')), 'evidence limitation disclosed');
  if (out.proposed && out.proposed.valid) eq(out.proposed.evidenceComplete, false);
  return { protectedBlocked: true, blockedKey: !protectedOut.alternatives.some(c => c.key === FAIR.packageKey), managerIncompleteAction: out.recommendation.action, constraints: protectedOut.constraints.protectPlayerKeys };
});

/* 7. Objective normalization: raw vs bounded saturation relation and policy parity */
check('bounded objective policy saturates each raw component with c/(1+|c|) and changes ranking handle without changing weights', () => {
  const legacy = run(FAIR.teams, { objectivePolicy: 'vault46-provisional', recommendationMode: 'max-benefit', options: fairOpts() });
  const bounded = run(FAIR.teams, { objectivePolicy: 'vault50-bounded-v1', recommendationMode: 'max-benefit', options: fairOpts() });
  eq(legacy.objectivePolicy.id, 'vault46-provisional');
  eq(bounded.objectivePolicy.id, 'vault50-bounded-v1');
  assert(legacy.objectivePolicy.transform !== bounded.objectivePolicy.transform, 'policy transforms differ');
  const lc = legacy.alternatives[0] || legacy.proposed;
  const bc = bounded.alternatives[0] || bounded.proposed;
  assert(lc && bc, 'candidate available for policy parity');
  const raw = bc.rawComponents || {};
  const norm = bc.components || {};
  let compared = 0;
  for (const k of Object.keys(raw)) {
    if (typeof raw[k] === 'number' && typeof norm[k] === 'number') {
      close(norm[k], raw[k] / (1 + Math.abs(raw[k])), 5e-3, 'vault50 bounded transform for ' + k);
      compared++;
    }
  }
  assert(compared >= 5, 'compared at least five components: ' + compared);
  if (lc.rawComponents) {
    for (const k of Object.keys(lc.rawComponents)) {
      if (typeof lc.rawComponents[k] === 'number' && typeof lc.components[k] === 'number') close(lc.components[k], lc.rawComponents[k], 5e-3, 'legacy policy keeps raw component ' + k);
    }
  }
  const weights = legacy.objective.weights;
  function weightedSum(components) {
    let u = 0, miss = false;
    for (const k of ['lineup', 'depth', 'future', 'capital', 'youth', 'depreciation', 'undervalued']) {
      const v = components && components[k];
      if (typeof v !== 'number') { miss = true; continue; }
      u += (weights[k] || 0) * v;
    }
    return miss ? null : u;
  }
  const b0 = (bounded.alternatives[0] || bounded.proposed);
  if (b0 && typeof b0.utility === 'number') close(b0.utility, weightedSum(b0.components), 0.02, 'bounded utility recomputed from normalized components');
  const l0 = (legacy.alternatives[0] || legacy.proposed);
  if (l0 && typeof l0.utility === 'number') close(l0.utility, weightedSum(l0.components), 0.02, 'legacy utility recomputed from raw components');
  const boundedWeights = bounded.objective.weights;
  eq(JSON.stringify(boundedWeights), JSON.stringify(weights), 'objective weights identical across policies');
  return { comparedComponents: compared, legacyTop: legacy.alternatives[0] && legacy.alternatives[0].key, boundedTop: bounded.alternatives[0] && bounded.alternatives[0].key, legacyUtility: legacy.recommendation.managerUtility, boundedUtility: bounded.recommendation.managerUtility, legacyTransform: legacy.objectivePolicy.transform, boundedTransform: bounded.objectivePolicy.transform };
});

/* 8. Transition lifecycle statuses, schema and future-pick right rule */
check('transitionPlan v2 statuses distinguish ready, structurally-valid, assignments-incomplete, rules-incomplete, invalid-plan and conservation-failure', () => {
  const empty = transition({});
  eq(empty.schemaVersion, 'vault-league-transition-v2');
  eq(empty.structurallyValid, true);
  eq(empty.status, 'structurally-valid');
  eq(empty.readyForHypotheticalExecution, true);
  eq(empty.ok, true);

  const noDispersal = transition({ contraction: { dissolveRosterIds: [3], toTeams: 2 } });
  eq(noDispersal.structurallyValid, true);
  eq(noDispersal.status, 'rules-incomplete');
  eq(noDispersal.readyForHypotheticalExecution, false);
  eq(noDispersal.ok, false);
  assert(noDispersal.requiresRules.some(r => r.rule === 'dispersal-rule-missing' || r.rule === 'dispersal-assignments-missing' || /dispersal/.test(r.rule)), 'missing dispersal rule listed: ' + noDispersal.requiresRules.map(r => r.rule).join(','));

  const partial = transition({ contraction: { dissolveRosterIds: [3], toTeams: 2 }, dispersal: { method: 'allocation', assignments: [{ assetKey: 'player:three-a', toRosterId: 1 }] } });
  eq(partial.schemaVersion, 'vault-league-transition-v2');
  eq(partial.structurallyValid, true);
  eq(partial.status, 'assignments-incomplete');
  eq(partial.readyForHypotheticalExecution, false);
  eq(partial.ok, false);
  assert(partial.completeness.unresolvedAssets > 0, 'unresolved assets counted: ' + partial.completeness.unresolvedAssets);
  assert(partial.completeness.requiresRules === 0, 'no rules missing for full explicit partial dispersal');

  const ready = transition({ contraction: { dissolveRosterIds: [3], toTeams: 2 }, dispersal: { method: 'allocation', assignments: [
    { assetKey: 'player:three-a', toRosterId: 1 },
    { assetKey: 'pick:2027-1-3', toRosterId: 2 },
    { assetKey: 'pick:2028-2-3', toRosterId: 1 }
  ] } });
  eq(ready.structurallyValid, true);
  eq(ready.status, 'ready-for-hypothetical-execution');
  eq(ready.readyForHypotheticalExecution, true);
  eq(ready.ok, true);
  eq(ready.errors.length, 0);
  eq(ready.completeness.requiresRules, 0);
  eq(ready.completeness.unresolvedAssets, 0);
  eq(ready.completeness.unresolvedFuturePickRights, 0);

  const future = transitionTeams();
  future[0].picks.push(K(2028, 2, 3, 950)); // team 1 owns a future pick whose original franchise (3) dissolves
  future[2].picks = future[2].picks.filter(p => !(p.season === 2028 && p.round === 2));
  const futurePlan = S.transitionPlan({ teams: future, slots: SLOTS, league: LEAGUE, transition: { contraction: { dissolveRosterIds: [3], toTeams: 2 }, dispersal: { method: 'allocation', assignments: [
    { assetKey: 'player:three-a', toRosterId: 1 }, { assetKey: 'pick:2027-1-3', toRosterId: 2 }
  ] } } });
  eq(futurePlan.structurallyValid, true);
  eq(futurePlan.status, 'rules-incomplete');
  eq(futurePlan.readyForHypotheticalExecution, false);
  eq(futurePlan.ok, false);
  assert(futurePlan.requiresRules.some(r => r.rule === 'future-pick-right-treatment'), 'future pick right treatment required: ' + futurePlan.requiresRules.map(r => r.rule).join(','));
  assert(futurePlan.completeness.unresolvedFuturePickRights >= 1, 'unresolved future rights counted without inventing ownership');
  const treated = S.transitionPlan({ teams: future, slots: SLOTS, league: LEAGUE, transition: { contraction: { dissolveRosterIds: [3], toTeams: 2 }, dispersal: { method: 'allocation', assignments: [
    { assetKey: 'player:three-a', toRosterId: 1 }, { assetKey: 'pick:2027-1-3', toRosterId: 2 }
  ] }, pickTreatment: { mode: 'void', pickKeys: ['pick:2028-2-3'] } } });
  eq(treated.status, 'ready-for-hypothetical-execution');
  eq(treated.readyForHypotheticalExecution, true);
  eq(treated.ok, true);
  eq(treated.completeness.unresolvedFuturePickRights, 0);

  const invalid = transition({ contraction: { dissolveRosterIds: [3], toTeams: 2 }, dispersal: { method: 'auction', budgets: { 1: 100, 2: 100 }, assignments: [{ assetKey: 'player:three-a', toRosterId: 1 }] } });
  eq(invalid.structurallyValid, false);
  eq(invalid.status, 'invalid-plan');
  eq(invalid.ok, false);
  assert(invalid.errors.some(e => e.code === 'dispersal-price-missing'), 'auction price required error present');

  const badTeams = transitionTeams(); badTeams[1].plist.push(clone(badTeams[0].plist[0])); // duplicate player ownership
  const conflict = S.transitionPlan({ teams: badTeams, slots: SLOTS, league: LEAGUE, transition: {} });
  eq(conflict.structurallyValid, false);
  eq(conflict.status, 'conservation-failure');
  eq(conflict.readyForHypotheticalExecution, false);
  eq(conflict.ok, false);
  eq(conflict.validation.assetCounts.conserved, false);
  return { statuses: ['structurally-valid', 'rules-incomplete', 'assignments-incomplete', 'ready-for-hypothetical-execution', 'invalid-plan', 'conservation-failure'], schema: empty.schemaVersion, partialCompleteness: partial.completeness, readyCompleteness: ready.completeness };
});

/* 9. Sync/job parity and determinism */
check('synchronous and incremental optimizer produce the same balanced mode candidate and recommendations are deterministic', () => {
  const input = { teams: FAIR.teams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { ...fairOpts(), weekly: false } };
  const sync = S.optimizeTrades(input);
  const job = S.createOptimizerJob(input);
  let steps = 0, last;
  do { last = job.step({ maxMs: 4, maxEvaluations: 4 }); steps++; } while (!last.done && steps < 1000);
  const asyncRes = job.result();
  eq(asyncRes.recommendation.candidateId, sync.recommendation.candidateId, 'same balanced candidate');
  eq(asyncRes.recommendation.mode, 'balanced');
  eq(asyncRes.objectivePolicy.id, sync.objectivePolicy.id);
  eq(asyncRes.alternatives.map(a => a.key).join('|'), sync.alternatives.map(a => a.key).join('|'), 'same alternative ordering');
  const again = S.optimizeTrades(input);
  eq(JSON.stringify(again.recommendation), JSON.stringify(sync.recommendation), 'deterministic recommendation');
  eq(JSON.stringify(again.alternatives.map(a => a.key)), JSON.stringify(sync.alternatives.map(a => a.key)), 'deterministic alternative order');
  eq(sync.search.globalOptimalityClaimed, false);
  return { steps, candidate: sync.recommendation.candidateId, mode: sync.recommendation.mode, policy: sync.objectivePolicy.id, evaluations: sync.search.evaluations };
});

const outPath = path.join(ROOT, 'docs', 'audit', 'vault50', 'recommendations.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const receipt = {
  schemaVersion: 'vault50-recommendations-check-v1',
  generatedAt: new Date().toISOString(),
  engine: { strategyVersion: S.VERSION || null, recommendationPolicyVersion: S.RECOMMENDATION_POLICY_VERSION, defaultObjectivePolicy: S.DEFAULT_OBJECTIVE_POLICY },
  status: failed === 0 ? 'pass' : 'fail',
  assertions: { passed, failed, total: passed + failed },
  failures,
  scope: 'Default balanced recommendations, strategic and max-benefit mode boundaries, market fairness banding (Vault.fairnessBucket), bounded objective normalization parity, incomplete-evidence semantics, constraints, transitionPlan v2 statuses, sync/job parity and determinism. Fixture values are synthetic; no pricing or grading weight was changed.',
  fixtureValuesChanged: false,
  officialPricingChanged: false,
  officialGradingWeightsChanged: false,
  sleeperWrites: false,
  checks: results
};
fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'ok   ' : 'FAIL ') + r.name);
if (failed) { console.log(JSON.stringify(failures, null, 2)); }
console.log(JSON.stringify({ passed, failed, total: passed + failed, receipt: 'docs/audit/vault50/recommendations.json' }));
process.exit(failed ? 1 : 0);
