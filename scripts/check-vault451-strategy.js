#!/usr/bin/env node
/* Vault 4.5.1 strategy correctness and optimization-quality regression checks.
   Independent fixtures for foundation contracts, optimizer quality, simulator integrity,
   contraction conservation and stored League of Gold receipts.
   Run: node scripts/check-vault451-strategy.js [--json] */
'use strict';
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
/* Vault 4.5.1 receipt semantics: pin the Vault 4.6 linear policy and the explicit
   maximum-personal-benefit exploration mode. Vault 5.0 default balanced and bounded
   policy behavior is covered separately by scripts/check-vault50-recommendations.js. */
const OPT = input => S.optimizeTrades({ recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', ...input });
const JOB = input => S['createOptimizerJob']({ recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', ...input });
const results = [];
function check(group, name, fn) {
  try { const detail = fn(); results.push({ group, name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { results.push({ group, name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 5).join('\n') : String(e) }); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const close = (a, b, eps = 1e-6, m) => { if (!(Math.abs(a - b) <= eps)) throw new Error((m || 'not close') + `: got ${a}, expected ${b}`); };
const clone = x => JSON.parse(JSON.stringify(x));
const P = (id, name, pos, age, ppg, value, extra = {}) => ({ id, name, pos, age, ppg, value, projected: true, ...extra });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: round === 1 ? 'mid' : 'mid' });
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
const LEAGUE = { season: 2026, roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };

function makeOptFixture() {
  const teams = [
    { rosterId: 1, teamName: 'Alpha', ownerId: 'u1', strategySeason: 2026, record: { wins: 6, losses: 6, ties: 0, fpts: 1450, fptsAgainst: 1450 },
      plist: [P('t1-qb1', 'Alpha QB1', 'QB', 26, 20, 5000), P('t1-qb2', 'Alpha QB2', 'QB', 24, 12, 1500), P('t1-rb1', 'Alpha RB1', 'RB', 28, 9, 2000), P('t1-rb2', 'Alpha RB2', 'RB', 26, 8, 1800), P('t1-rb3', 'Alpha RB3', 'RB', 24, 7, 1200),
        P('t1-wr1', 'Alpha WR1', 'WR', 25, 16, 6500), P('t1-wr2', 'Alpha WR2', 'WR', 24, 14, 5000), P('t1-wr3', 'Alpha WR3', 'WR', 23, 13, 4500), P('t1-wr4', 'Alpha WR4', 'WR', 22, 11, 3000), P('t1-te1', 'Alpha TE1', 'TE', 25, 10, 2500), P('t1-te2', 'Alpha TE2', 'TE', 24, 6, 1000)],
      picks: [K(2027, 1, 1, 3000), K(2027, 2, 1, 1000), K(2028, 1, 1, 2000)] },
    { rosterId: 2, teamName: 'Beta', ownerId: 'u2', strategySeason: 2026, record: { wins: 9, losses: 3, ties: 0, fpts: 1580, fptsAgainst: 1400 },
      plist: [P('t2-qb1', 'Beta QB1', 'QB', 27, 19, 4800), P('t2-qb2', 'Beta QB2', 'QB', 23, 11, 1200), P('t2-rb1', 'Beta RB1', 'RB', 26, 17, 6000), P('t2-rb2', 'Beta RB2', 'RB', 24, 15, 5200), P('t2-rb3', 'Beta RB3', 'RB', 22, 12, 3200),
        P('t2-wr1', 'Beta WR1', 'WR', 26, 12, 3500), P('t2-wr2', 'Beta WR2', 'WR', 25, 9, 2200), P('t2-wr3', 'Beta WR3', 'WR', 24, 8, 1800), P('t2-wr4', 'Beta WR4', 'WR', 22, 7, 1200), P('t2-te1', 'Beta TE1', 'TE', 26, 9, 2200), P('t2-te2', 'Beta TE2', 'TE', 24, 5, 900)],
      picks: [K(2027, 1, 2, 3200), K(2027, 2, 2, 1100), K(2028, 1, 2, 2100)] },
    { rosterId: 3, teamName: 'Gamma', ownerId: 'u3', strategySeason: 2026, record: { wins: 4, losses: 8, ties: 0, fpts: 1320, fptsAgainst: 1520 },
      plist: [P('t3-qb1', 'Gamma QB1', 'QB', 29, 18, 3600), P('t3-qb2', 'Gamma QB2', 'QB', 22, 10, 1400), P('t3-rb1', 'Gamma RB1', 'RB', 29, 15, 3800), P('t3-rb2', 'Gamma RB2', 'RB', 25, 12, 2800), P('t3-rb3', 'Gamma RB3', 'RB', 22, 9, 1700),
        P('t3-wr1', 'Gamma WR1', 'WR', 28, 15, 4200), P('t3-wr2', 'Gamma WR2', 'WR', 24, 11, 2600), P('t3-wr3', 'Gamma WR3', 'WR', 23, 9, 2000), P('t3-wr4', 'Gamma WR4', 'WR', 21, 7, 1200), P('t3-te1', 'Gamma TE1', 'TE', 27, 8, 1600), P('t3-te2', 'Gamma TE2', 'TE', 22, 6, 900)],
      picks: [K(2027, 1, 3, 3300), K(2027, 2, 3, 1200), K(2028, 1, 3, 2300)] },
    { rosterId: 4, teamName: 'Delta', ownerId: 'u4', strategySeason: 2026, record: { wins: 2, losses: 10, ties: 0, fpts: 1210, fptsAgainst: 1600 },
      plist: [P('t4-qb1', 'Delta QB1', 'QB', 34, 17, 2000), P('t4-qb2', 'Delta QB2', 'QB', 22, 11, 1800), P('t4-rb1', 'Delta RB1', 'RB', 30, 13, 1500), P('t4-rb2', 'Delta RB2', 'RB', 23, 10, 2000), P('t4-rb3', 'Delta RB3', 'RB', 21, 8, 1600),
        P('t4-wr1', 'Delta WR1', 'WR', 31, 13, 1600), P('t4-wr2', 'Delta WR2', 'WR', 24, 10, 2000), P('t4-wr3', 'Delta WR3', 'WR', 22, 8, 1500), P('t4-wr4', 'Delta WR4', 'WR', 21, 6, 1000), P('t4-te1', 'Delta TE1', 'TE', 30, 7, 800), P('t4-te2', 'Delta TE2', 'TE', 21, 5, 900)],
      picks: [K(2027, 1, 4, 3400), K(2027, 2, 4, 1300), K(2028, 1, 4, 2400)] }
  ];
  return { teams, league: { ...LEAGUE, league_id: 'vault451-opt', scoring_settings: LEAGUE.scoring_settings }, slots: SLOTS };
}
function makeContractionFixture(n = 10) {
  const teams = [];
  for (let t = 1; t <= n; t++) {
    const plist = [];
    for (const [pos, count, base] of [['QB', 2, 18], ['RB', 2, 13], ['WR', 2, 12], ['TE', 2, 8]]) {
      for (let i = 0; i < count; i++) plist.push(P(`c${t}-${pos}-${i}`, `Team ${t} ${pos} ${i}`, pos, 22 + ((t + i) % 8), base - i * 2 + (t % 3), 1000 + t * 100 + i * 100));
    }
    const picks = [K(2027, 1, t, 2500 + t * 20), K(2027, 2, t, 900 + t * 10), K(2028, 1, t, 2000 + t * 15)];
    teams.push({ rosterId: t, teamName: 'Franchise ' + t, ownerId: 'u' + t, strategySeason: 2026, record: { wins: 2 + ((t * 3) % 9), losses: 12 - (2 + ((t * 3) % 9)), ties: 0, fpts: 1300 + t * 31, fptsAgainst: 1480 - t * 11 }, plist, picks });
  }
  return { teams, league: { ...LEAGUE, league_id: 'vault451-contract-' + n }, slots: SLOTS };
}
function ownerMap(teams) {
  const m = new Map();
  for (const t of teams) { for (const p of [...t.plist, ...t.picks]) m.set(p._key || p.key || ('player:' + p.id), String(t.rosterId)); }
  return m;
}
function pickAsset(p) { return p; }
function teamAssetKeys(t) { return { players: (t.plist || []).map(p => 'player:' + p.id).sort(), picks: (t.picks || []).map(p => p._key || p.key).filter(Boolean).sort() }; }

/* 1. Foundation contract parity fixtures. */
check('foundation', 'unknown values never become zero; explicit known zero is preserved', () => {
  const t = S.normalizeTeam({ rosterId: 9, teamName: 'Unknowns', plist: [P('u-missing', 'Missing', 'WR', undefined, undefined, undefined), P('u-zero', 'Known Zero', 'WR', 24, 0, 0, { valueKnown: true, ppgKnown: true })], picks: [{ season: 2027, round: 2, original: 9 }] }, SLOTS, LEAGUE, {});
  const miss = t.plist.find(p => p.id === 'u-missing'), zero = t.plist.find(p => p.id === 'u-zero');
  eq(miss.value, null, 'missing value stays null'); eq(miss.valueKnown, false); eq(miss.ppg, null); eq(miss.ppgKnown, false); eq(miss.age, null); eq(miss.ageKnown, false);
  eq(zero.value, 0, 'known zero value preserved'); eq(zero.valueKnown, true); eq(zero.ppg, 0); eq(zero.ppgKnown, true);
  assert(t.picks[0].value === null && t.picks[0].valueKnown === false, 'unpriced pick stays unknown');
  return { missingValue: miss.value, knownZero: zero.value };
});
check('foundation', 'null lineup totals never enter arithmetic as zero', () => {
  const teams = makeOptFixture().teams.slice(0, 2).map(clone);
  teams[0].plist = teams[0].plist.map(p => ({ ...p, ppg: null, ppgKnown: false }));
  teams[0].record = null;
  const norm = S.normalizeTeams(teams, SLOTS, LEAGUE, { weekly: false });
  const m = S.computeTeamMetrics(norm[0], norm, SLOTS, LEAGUE, { weekly: false });
  assert(m.lineupComplete === false, 'lineup completeness false'); assert(m.lineupCoverageKnown === false || m.unfilledSlots > 0, 'coverage/unfilled reported');
  assert(m.lineupPpg === null || Number.isFinite(m.lineupPpg), 'no NaN lineup total');
  assert(!Number.isNaN(m.replacementAdjusted) && !Number.isNaN(m.future.production), 'derived arithmetic null-safe');
  const rows = S.assessLeague(teams, { slots: SLOTS, league: LEAGUE, weekly: false });
  assert(rows.every(r => !Number.isNaN(r.metrics.lineupPpg) && r.assessment && S.OBJECTIVES[r.assessment.recommendedObjective]), 'league assessment null-safe');
  return { lineupPpg: m.lineupPpg, lineupComplete: m.lineupComplete, unfilledSlots: m.unfilledSlots };
});
check('foundation', 'missing depth/future/capital/age evidence is unknown, not substituted with zero', () => {
  const t = S.normalizeTeam({ rosterId: 8, teamName: 'Opaque', rosterKnown: false, pickInventoryKnown: false, teamName: 'Opaque', plist: [], picks: [] }, SLOTS, LEAGUE, {});
  const m = S.computeTeamMetrics(t, [t], SLOTS, LEAGUE, { weekly: false });
  eq(t.rosterKnown, false); eq(t.pickInventoryKnown, false);
  eq(m.depth.complete, false); eq(m.future.complete, false); eq(m.capital.complete, false); eq(m.age.complete, false); eq(m.evidenceComplete, false);
  assert(m.depth.reserve === null || m.depth.reserve === undefined, 'unknown depth is not a zero reserve'); assert(m.future.production === null || m.future.production === undefined, 'unknown future is not zero'); assert(m.capital.knownValue === null || m.capital.unpricedPicks > 0 || m.capital.pickCount === 0, 'capital subtotal disclosed as incomplete');
  assert(m.age.weighted === null || m.age.weighted === undefined, 'unknown age is not zero');
  return { depthComplete: m.depth.complete, futureComplete: m.future.complete, ageComplete: m.age.complete, evidenceComplete: m.evidenceComplete };
});
check('foundation', 'incomplete market-value and draft-capital populations stay partial subtotals', () => {
  const f = makeOptFixture(); const t4 = f.teams[3];
  t4.plist[0] = { id: t4.plist[0].id, name: t4.plist[0].name, pos: t4.plist[0].pos }; // no value/age/ppg
  t4.picks.push({ season: 2028, round: 2, original: 4 }); // unpriced pick
  const norm = S.normalizeTeams(f.teams, SLOTS, f.league, { weekly: false });
  const m = S.computeTeamMetrics(norm[3], norm, SLOTS, f.league, { weekly: false });
  eq(m.market.playerValueComplete, false, 'market population incomplete'); eq(m.capital.valueComplete, false, 'pick value population incomplete'); assert(m.capital.unpricedPicks >= 1); assert(m.capital.pickCount >= 4);
  assert(m.capital.knownValue > 0, 'known subtotal retained'); assert(m.evidence.capital.valueComplete === false && m.evidence.market.playerValueComplete === false, 'evidence flags explicit');
  return { marketComplete: m.market.playerValueComplete, capitalValueComplete: m.capital.valueComplete, knownSubtotal: m.capital.knownValue, unpricedPicks: m.capital.unpricedPicks };
});
check('foundation', 'missing age evidence is not used as youth production', () => {
  const f = makeOptFixture(); const t4 = f.teams[3]; for (const p of t4.plist) { delete p.age; p.ageKnown = false; }
  const norm = S.normalizeTeams(f.teams, SLOTS, f.league, { weekly: false });
  const m = S.computeTeamMetrics(norm[3], norm, SLOTS, f.league, { weekly: false });
  eq(m.age.complete, false); assert(m.age.weighted === null || m.age.weighted === undefined, 'no age weighted total'); eq(m.evidence.age.complete, false);
  return { ageComplete: m.age.complete, ageWeighted: m.age.weighted };
});
check('foundation', 'incomplete own/package evidence is never rewarded as measured improvement', () => {
  const f = makeOptFixture(); const t1 = f.teams[0]; t1.plist[0] = { id: t1.plist[0].id, name: t1.plist[0].name, pos: t1.plist[0].pos };
  const opt = OPT({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { weekly: false, maxEvaluations: 40, deadlineMs: 300 } });
  eq(opt.recommendation.action, 'do-nothing', 'no recommendation from incomplete own evidence'); eq(opt.alternatives.length, 0, 'no incomplete alternative ranked');
  assert(opt.search.evidenceBlockedAttempts > 0, 'blocked attempts counted'); assert(opt.limitations.some(x => /incomplete|unknown/i.test(x)), 'limitation disclosed');
  assert(opt.alternatives.every(c => c.evidenceComplete === true), 'every alternative measured');
  return { action: opt.recommendation.action, evidenceBlockedAttempts: opt.search.evidenceBlockedAttempts, evaluations: opt.search.evaluations };
});
check('foundation', 'incomplete partner bench evidence stays a disclosed known subtotal, never measured zero benefit', () => {
  const f = makeOptFixture(); const t4 = f.teams[3]; t4.plist[0] = { id: t4.plist[0].id, name: t4.plist[0].name, pos: t4.plist[0].pos };
  const opt = OPT({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 4, objective: 'contend', options: { weekly: false, maxEvaluations: 180, deadlineMs: 900 } });
  assert(opt.recommendation.action === 'trade', 'priced package with complete manager evidence remains recommendable: ' + opt.recommendation.rationale);
  assert(opt.alternatives.length > 0, 'measured non-dominated alternatives exist');
  for (const c of opt.alternatives) {
    assert(c.valid === true && c.evidenceComplete === true && c.utility > 0.02 && c.paretoEfficient === true && !(c.dominatedBy || []).length, 'manager utility measured on complete evidence and non-dominated');
    assert(c.partner && c.partner.evidenceComplete === false && c.partner.knownSubtotal === true, 'partner evidence gap disclosed');
    eq(c.partner.utility, null, 'unknown partner utility stays null'); eq(c.partner.measuredBenefit, null, 'unknown partner benefit not measured as zero');
    assert(Array.isArray(c.partner.evidenceMissing) && c.partner.evidenceMissing.length > 0, 'partner missing evidence named');
    assert(c.partner.benefitComponents.every(x => Number.isFinite(x.value)) && c.partner.costComponents.every(x => Number.isFinite(x.value)), 'disclosed partner components are measured values only');
  }
  const optP = OPT({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 4, objective: 'contend', proposed: { give: ['player:t1-wr4'], get: ['player:' + t4.plist[0].id] }, options: { weekly: false, maxEvaluations: 20, deadlineMs: 300 } });
  assert(optP.proposed && optP.proposed.valid === false && (optP.proposed.errors || []).length > 0, 'explicit package with an unpriced player is rejected (pruned before ranking)');
  return { action: opt.recommendation.action, alternatives: opt.alternatives.length, partnerKnownSubtotal: opt.alternatives[0].partner.knownSubtotal, partnerEvidenceMissing: opt.alternatives[0].partner.evidenceMissing, unpricedProposedRejected: true };
});
check('foundation', 'stale roster-derived fields are recomputed after hypothetical trades', () => {
  const f = makeOptFixture(); f.teams[0].opt = 999; f.teams[0].lineupPpg = 999; f.teams[0].posCount = { QB: 99 }; f.teams[0].posPpg = { QB: 999 }; f.teams[0].overall = 999999; f.teams[0].age = { weighted: 99 };
  const norm = S.normalizeTeams(f.teams, SLOTS, f.league, { weekly: false });
  const before = S.computeTeamMetrics(norm[0], norm, SLOTS, f.league, { weekly: false });
  assert(before.lineupPpg !== 999 && before.age.weighted !== 99, 'stale normalization fields ignored'); assert(before.positions.QB.count !== 99, 'stale position count ignored');
  const res = S.applyTrade(f.teams, { teamAId: 1, teamBId: 2, giveA: ['player:t1-wr3'], giveB: ['player:t2-rb3'] }, { slots: SLOTS, league: f.league, weekly: false });
  assert(res.ok, JSON.stringify(res.errors));
  const staleA = clone(res.after.A); staleA.opt = 1; staleA.lineupPpg = 1; staleA.posPpg = { QB: 1 }; staleA.overall = 1;
  const freshNorm = S.normalizeTeams(res.after.teams || [res.after.A, res.after.B], SLOTS, f.league, { weekly: false });
  const freshA = freshNorm.find(t => String(t.rosterId) === '1');
  const freshM = S.computeTeamMetrics(freshA, freshNorm, SLOTS, f.league, { weekly: false });
  close(res.after.A.opt, freshM.lineupPpg, 1e-9, 'after lineup matches recomputed roster');
  assert(res.after.A.opt !== 1 && res.after.A.posPpg.QB !== 1, 'stale fields gone after trade');
  const sc = S.createScenario({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, options: { weekly: false } });
  sc.teams[0].opt = 4242; sc.teams[0].lineupPpg = 4242; sc.teams[0].posPpg = { QB: 4242 };
  const ev = S.evaluateScenario(sc);
  assert(ev.current.metrics.lineupPpg !== 4242, 'scenario evaluation ignores stale cached roster fields');
  close(ev.current.metrics.lineupPpg, before.lineupPpg, 1e-9, 'scenario baseline recalculated from actual roster');
  return { beforeLineup: before.lineupPpg, afterLineup: res.after.A.opt, recomputed: freshM.lineupPpg };
});
check('foundation', 'unknown roster membership and pick inventories are rejected explicitly', () => {
  const f = makeOptFixture(); f.teams[0].rosterKnown = false; f.teams[1].pickInventoryKnown = false;
  const norm = S.normalizeTeams(f.teams, SLOTS, f.league, { weekly: false });
  const val = S.validateTrade(norm, { teamAId: 1, teamBId: 2, giveA: ['player:t1-wr3'], giveB: ['player:t2-rb3'] }, { slots: SLOTS, league: f.league });
  assert(!val.valid, 'unknown membership/inventory cannot validate'); assert(val.errors.some(e => e.code === 'roster-membership-unknown'), 'roster unknown code'); assert(val.errors.some(e => e.code === 'pick-inventory-unknown'), 'pick inventory unknown code');
  const sc = S.createScenario({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, options: { weekly: false } });
  const ap = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: ['player:t1-wr3'], get: ['player:t2-rb3'] });
  assert(!ap.ok && ap.errors.some(e => /roster-membership-unknown|pick-inventory-unknown/.test(e.code)), 'scenario rejects unknown ownership evidence');
  return { errors: val.errors.map(e => e.code) };
});

/* 2. Optimizer quality and controls. */
check('optimizer', 'recommended packages are legal, measured, non-dominated, beat do-nothing and disclose partner benefit/cost', () => {
  const f = makeOptFixture();
  const opt = OPT({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', proposed: { give: ['player:t1-wr3'], get: ['player:t2-rb3'] }, options: { weekly: false, maxEvaluations: 240, deadlineMs: 350 } });
  const proposed = opt.proposed;
  assert(proposed && proposed.valid === true, 'proposed legal trade valid: ' + JSON.stringify(proposed && proposed.errors));
  assert(proposed.evidenceComplete === true && proposed.utility > 0, 'proposed mutual trade beats doing nothing');
  assert(opt.recommendation.action === 'trade', 'recommended trade exists: ' + opt.recommendation.rationale);
  assert(opt.recommendation.acceptanceAssumption === false, 'no acceptance assumption');
  assert(opt.search.globalOptimalityClaimed === false && opt.search.searchComplete === false, 'bounded search never claims optimality');
  for (const c of opt.alternatives) {
    assert(c.valid === true && c.evidenceComplete === true && c.utility > 0.02 && c.paretoEfficient === true && !(c.dominatedBy || []).length, 'alternative measured/non-dominated');
    assert(c.partner && c.partner.measuredBenefit != null && Array.isArray(c.partner.benefitComponents) && Array.isArray(c.partner.costComponents), 'partner benefit/cost disclosed');
    const total = c.partner.benefitComponents.reduce((n, x) => n + x.value, 0) + c.partner.costComponents.reduce((n, x) => n + x.value, 0);
    assert(Number.isFinite(total), 'partner components finite');
  }
  const rec = opt.alternatives.find(a => a.id === opt.recommendation.candidateId);
  if (rec) assert(!rec.dominatedBy.length, 'recommended alternative not dominated');
  const dom = opt.alternatives.some(a => opt.alternatives.some(b => b !== a && b.outcome && ['lineupDelta', 'depthDelta', 'futureDelta', 'capitalDelta', 'youthDelta', 'marketValueDelta'].every(k => Number.isFinite(b.outcome[k]) && Number.isFinite(a.outcome[k]) && b.outcome[k] >= a.outcome[k] - 1e-9) && ['lineupDelta', 'depthDelta', 'futureDelta', 'capitalDelta', 'youthDelta', 'marketValueDelta'].some(k => b.outcome[k] > a.outcome[k] + 1e-9)));
  assert(!dom, 'no recommended alternative dominates another');
  return { action: opt.recommendation.action, evaluations: opt.search.evaluations, alternatives: opt.alternatives.length, proposedUtility: proposed.utility, partnerDisclosure: opt.recommendation.partnerDisclosure && { measuredBenefit: opt.recommendation.partnerDisclosure.measuredBenefit, benefitCount: opt.recommendation.partnerDisclosure.benefitComponents.length, costCount: opt.recommendation.partnerDisclosure.costComponents.length } };
});
check('optimizer', 'explicit constraints protect assets, cap sacrifice and complexity, require target/position and lineup gain', () => {
  const f = makeOptFixture();
  const base = { teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend' };
  const c1 = { protectPlayerKeys: ['player:t1-wr3'], targetPlayerKeys: ['player:t2-rb3'], maxTotalAssets: 2, maxMarketValueSacrifice: 0, minLineupImprovement: 0.5, preserveDepth: true, requireKnownValuations: true };
  const o1 = OPT({ ...base, proposed: { give: ['player:t1-wr3'], get: ['player:t2-rb3'] }, options: { weekly: false, maxEvaluations: 120, deadlineMs: 500, constraints: c1 } });
  assert(o1.proposed && o1.proposed.valid === false, 'protected proposed trade rejected');
  assert(o1.constraints.protectPlayerKeys.includes('player:t1-wr3') && o1.constraints.maxTotalAssets === 2, 'constraints normalized and applied');
  for (const c of o1.alternatives) {
    assert(!(c.give || []).some(a => a.key === 'player:t1-wr3'), 'protected player never given');
    assert((c.get || []).some(a => a.key === 'player:t2-rb3'), 'target player acquired');
    assert((c.give || []).length + (c.get || []).length <= 2, 'package complexity capped');
    assert(c.outcome.marketValueDelta == null || c.outcome.marketValueDelta >= -1e-6, 'market-value sacrifice capped at zero');
    assert(c.outcome.lineupDelta == null || c.outcome.lineupDelta >= 0.5 - 1e-9, 'minimum lineup improvement enforced');
  }
  const c2 = { protectPickYears: [2027], protectPickRounds: [1], targetPositions: ['RB'], maxTotalAssets: 2, requireKnownValuations: true };
  const o2 = OPT({ ...base, options: { weekly: false, maxEvaluations: 120, deadlineMs: 500, constraints: c2 } });
  assert(o2.constraints.protectPickYears.includes(2027), 'pick year constraint present');
  for (const c of o2.alternatives) {
    assert(!(c.give || []).some(a => a.type === 'pick' && (a.season === 2027 || a.round === 1)), 'protected pick year/round never given');
    assert((c.get || []).some(a => a.type === 'player' && a.pos === 'RB'), 'target position RB acquired');
  }
  const c3 = { preserveDepth: true, requireKnownValuations: true };
  const o3 = OPT({ ...base, objective: 'consolidate', options: { weekly: false, maxEvaluations: 80, deadlineMs: 400, constraints: c3 } });
  for (const c of o3.alternatives) { assert(c.evidenceComplete === true, 'depth constraints verified on complete evidence'); assert((c.guardrails || []).every(g => g.code !== 'unfilled-lineup-slot'), 'no uncovered lineup'); }
  return { constrained1: { evals: o1.search.evaluations, alternatives: o1.alternatives.length }, constrained2: { evals: o2.search.evaluations, alternatives: o2.alternatives.length }, preserveDepthAlternatives: o3.alternatives.length };
});
check('optimizer', 'search presets, constraints and incremental job match synchronous search and cancel cleanly', () => {
  const f = makeOptFixture(); const opts = { weekly: false, maxEvaluations: 30, deadlineMs: 5000 };
  const sync = OPT({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', searchPreset: 'fast', options: opts });
  const job = JOB({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', searchPreset: 'fast', options: opts });
  let steps = 0, last;
  do { last = job.step({ maxMs: 4, maxEvaluations: 4 }); steps++; } while (!last.done && steps < 1000);
  const asyncRes = job.result();
  assert(steps > 0 && asyncRes && asyncRes.search.evaluations === sync.search.evaluations, 'incremental job evaluates same count: ' + steps + ' steps, ' + (asyncRes && asyncRes.search.evaluations) + ' vs ' + sync.search.evaluations);
  eq(asyncRes.recommendation.candidateId, sync.recommendation.candidateId, 'same recommendation candidate');
  eq(asyncRes.alternatives.map(a => a.key).join('|'), sync.alternatives.map(a => a.key).join('|'), 'same alternative ordering');
  eq(asyncRes.search.globalOptimalityClaimed, false);
  const job2 = JOB({ teams: f.teams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', searchPreset: 'thorough', options: { weekly: false } });
  const first = job2.step({ maxMs: 2, maxEvaluations: 2 }); assert(first.done === false && job2.progress.evaluations >= 1, 'job progresses incrementally');
  job2.cancel(); const cancelRes = job2.result();
  assert(cancelRes && cancelRes.search.cancelled === true && cancelRes.search.searchComplete === false, 'cancelled search incomplete');
  eq(cancelRes.recommendation.action, 'do-nothing', 'cancelled job makes no partial recommendation');
  eq(Object.keys(S.SEARCH_PRESETS).join(','), 'fast,balanced,thorough'); eq(S.normalizeConstraints({}).requireKnownValuations, true, 'known valuations required by default');
  assert(S.SEARCH_PRESETS.fast.maxEvaluations < S.SEARCH_PRESETS.balanced.maxEvaluations && S.SEARCH_PRESETS.balanced.maxEvaluations < S.SEARCH_PRESETS.thorough.maxEvaluations, 'bounded effort ordering');
  return { steps, evaluations: asyncRes.search.evaluations, recommendation: asyncRes.recommendation.action, cancelledComplete: cancelRes.search.searchComplete };
});
check('optimizer', 'exhaustive small/medium comparison and bounded quality baseline', () => {
  const f = makeOptFixture();
  // Medium pools: use only a legal starting lineup plus one pick per team? Keep full rosters for legality,
  // but cap package size to 2 on 8-asset pools trimmed to non-essential depth while keeping slot coverage.
  function trimTeam(team, keepPlayers) {
    const t = clone(team); const must = new Set(); const slotsCopy = SLOTS;
    for (const sl of slotsCopy) { if (['QB', 'RB', 'WR', 'TE'].includes(sl)) { const p = t.plist.find(x => x.pos === sl); if (p) must.add(p.id); } }
    const extra = t.plist.filter(p => !must.has(p.id));
    t.plist = t.plist.filter(p => must.has(p.id) || extra.indexOf(p) < Math.max(0, keepPlayers - must.size));
    t.picks = t.picks.slice(0, 1);
    return t;
  }
  const smallTeams = [trimTeam(f.teams[0], 4), trimTeam(f.teams[1], 4)];
  const nC = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  const countSpace = (a, b, max) => { const sum = (n) => { let s = 0; for (let k = 1; k <= max; k++) s += nC(n, k); return s; }; return sum(a) * sum(b); };
  const smallA = smallTeams[0].plist.length + smallTeams[0].picks.length, smallB = smallTeams[1].plist.length + smallTeams[1].picks.length;
  const exSmall = OPT({ teams: smallTeams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { weekly: false, exhaustive: true, maxPackageSize: 2, maxEvaluations: 5000, deadlineMs: 15000 } });
  const spaceSmall = countSpace(smallA, smallB, 2);
  assert(exSmall.search.exhaustive === true && exSmall.search.searchComplete === true && exSmall.search.globalOptimalityClaimed === false, 'small exhaustive complete without optimality claim');
  eq(exSmall.search.evaluations, spaceSmall, 'exhaustive evaluations equal independent combination count: ' + smallA + 'x' + smallB);
  const boundedSmall = OPT({ teams: smallTeams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { weekly: false, maxPackageSize: 2, maxEvaluations: 80, deadlineMs: 1000 } });
  const exBest = exSmall.alternatives[0] ? exSmall.alternatives[0].utility : 0, boundedBest = boundedSmall.alternatives[0] ? boundedSmall.alternatives[0].utility : 0;
  assert(boundedBest <= exBest + 1e-9, 'bounded best utility cannot exceed exhaustive best');
  assert(boundedSmall.search.globalOptimalityClaimed === false, 'bounded never claims global optimality');

  const mediumTeams = [0, 1, 2, 3].map(i => { const t = clone(f.teams[i]); t.plist = t.plist.slice(0, 6); t.picks = t.picks.slice(0, 2); return t; });
  const mA = mediumTeams[0].plist.length + mediumTeams[0].picks.length, mB = mediumTeams[1].plist.length + mediumTeams[1].picks.length;
  const exMed = OPT({ teams: mediumTeams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { weekly: false, exhaustive: true, maxPackageSize: 2, maxEvaluations: 5000, deadlineMs: 20000 } });
  const spaceMed = countSpace(mA, mB, 2);
  eq(exMed.search.evaluations, spaceMed, 'medium exhaustive count: ' + mA + 'x' + mB);
  assert(exMed.search.searchComplete === true, 'medium exhaustive complete');
  const boundedMed = OPT({ teams: mediumTeams, slots: SLOTS, league: f.league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { weekly: false, maxPackageSize: 2, searchPreset: 'balanced' } });
  const exMedBest = exMed.alternatives[0] ? exMed.alternatives[0].utility : 0, bMedBest = boundedMed.alternatives[0] ? boundedMed.alternatives[0].utility : 0;
  assert(bMedBest <= exMedBest + 1e-9, 'medium bounded best <= exhaustive best');
  assert(boundedMed.search.searchComplete === false || boundedMed.search.evaluations === spaceMed, 'medium bounded truncated or complete consistently');
  return { small: { assets: [smallA, smallB], space: spaceSmall, exhaustiveEvals: exSmall.search.evaluations, exhaustiveBest: exBest, boundedBest, boundedEvals: boundedSmall.search.evaluations, runtimeMs: exSmall.search.runtimeMs }, medium: { assets: [mA, mB], space: spaceMed, exhaustiveEvals: exMed.search.evaluations, exhaustiveBest: exMedBest, boundedBest: bMedBest, boundedEvals: boundedMed.search.evaluations, runtimeMs: exMed.search.runtimeMs } };
});
check('optimizer', 'large-league bounded search reports coverage, runtime and limitations without global optimality claim', () => {
  const c = makeContractionFixture(14);
  const largeSlots = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
  const largeLeague = { ...c.league, roster_positions: largeSlots.concat(Array(8).fill('BN')) };
  const t0 = Date.now();
  const opt = OPT({ teams: c.teams, slots: largeSlots, league: largeLeague, myRosterId: 1, partnerRosterId: 2, searchPreset: 'thorough', options: { weekly: false, searchPreset: 'thorough' } });
  const wallMs = Date.now() - t0;
  assert(opt.search.evaluations > 0 && opt.search.runtimeMs >= 0, 'bounded search ran'); assert(opt.search.searchComplete === false, 'large search incomplete'); eq(opt.search.globalOptimalityClaimed, false, 'no global optimality claim');
  assert(opt.search.evaluations <= S.SEARCH_PRESETS.thorough.maxEvaluations, 'preset evaluation bound respected');
  assert(opt.limitations.some(x => /bounded|global optimality/i.test(x)), 'limitation disclosed'); assert(opt.search.searchScope && /bounded/.test(opt.search.searchScope), 'scope disclosed');
  const pi = S.partnerIntelligence({ teams: c.teams, slots: largeSlots, league: largeLeague, myRosterId: 1, searchPreset: 'fast', options: { weekly: false } });
  eq(pi.summary.eligibleFranchisesEvaluated, 13, 'all eligible partners evaluated'); assert(pi.summary.withIncompleteEvidence === 0 || typeof pi.summary.withIncompleteEvidence === 'number', 'incomplete evidence count reported');
  return { teams: 14, evaluations: opt.search.evaluations, runtimeMs: opt.search.runtimeMs, wallMs, truncated: opt.search.truncated, searchComplete: opt.search.searchComplete, searchScope: opt.search.searchScope, partners: pi.summary.eligibleFranchisesEvaluated, partnerEvaluations: pi.search.evaluations };
});

/* 3. Simulator integrity. */
check('scenario', 'long sequence preserves exact asset identities through apply/undo/reset/saved reload and validates revisions', () => {
  const f = makeOptFixture(); const base = f.teams;
  const sc = S.createScenario({ teams: base, slots: SLOTS, league: f.league, myRosterId: 1, options: { weekly: false } });
  const normBase = S.normalizeTeams(base, SLOTS, f.league, { weekly: false });
  // Expected asset owner map updated independently from actual trade steps.
  const expected = new Map();
  for (const t of normBase) for (const a of [...t.plist, ...t.picks]) expected.set(a._key || a.key, String(t.rosterId));
  const history = [];
  for (let k = 0; k < 8; k++) {
    const partnerId = [2, 3, 4, 2, 3, 4, 2, 3][k];
    const A0 = sc.teams.find(t => String(t.rosterId) === '1'), B0 = sc.teams.find(t => String(t.rosterId) === String(partnerId));
    // Choose the last bench player on each side that is not a starter-priority star; preserve slot coverage.
    const giveP = (A0.plist || []).find(p => ['t1-rb3', 't1-qb2', 't1-te2', 't1-wr4', 't1-rb1', 't1-wr2', 't1-wr1', 't1-qb1'].includes(p.id));
    const getP = (B0.plist || []).find(p => p.pos === giveP.pos) || B0.plist[B0.plist.length - 1];
    const giveKey = 'player:' + giveP.id, getKey = 'player:' + getP.id;
    const res = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: partnerId, give: [giveKey], get: [getKey] });
    assert(res.ok, 'step ' + (k + 1) + ' failed: ' + JSON.stringify(res.errors));
    expected.set(giveKey, String(partnerId)); expected.set(getKey, '1');
    const actual = ownerMap(sc.teams);
    for (const [key, owner] of expected) eq(actual.get(key), owner, 'exact owner of ' + key + ' after step ' + (k + 1));
    eq(actual.size, expected.size, 'no asset lost or duplicated');
    eq(new Set([...sc.teams.flatMap(t => [...t.plist.map(p => p._key || p.key), ...t.picks.map(p => p._key || p.key)])]).size, expected.size, 'unique active assets');
    history.push({ keys: [giveKey, getKey], partnerId });
    // Evaluation must come from the actual hypothetical roster, not cached fields.
    sc.teams[0].opt = 7777; sc.teams[0].lineupPpg = 7777;
    const ev = S.evaluateScenario(sc);
    assert(ev && ev.status !== 'unavailable', 'scenario evaluable');
    const fresh = S.normalizeTeams(sc.teams.map(t => { const x = clone(t); delete x.opt; delete x.lineupPpg; delete x._strategyNormalized; delete x._strategyCacheKey; return x; }), SLOTS, f.league, { weekly: false });
    const fm = S.computeTeamMetrics(fresh[0], fresh, SLOTS, f.league, { weekly: false });
    close(ev.current.metrics.lineupPpg, fm.lineupPpg, 1e-9, 'scenario evaluation recalculated from actual roster at step ' + (k + 1));
  }
  eq(sc.steps.length, 8, 'eight sequential trades');
  // Save/validate/reload.
  const saved = { schemaVersion: S.limits.savedScenarioSchema, label: 'Eight trades', steps: histSteps(sc), sourceRevision: sc.sourceRevision, savedAt: '2026-12-25T00:00:00.000Z' };
  const valid = S.validateSavedScenario(saved, { teams: base, slots: SLOTS, league: f.league, options: { weekly: false } });
  assert(valid.valid, 'saved scenario validates: ' + JSON.stringify(valid.errors));
  const reloaded = S.replayScenario({ teams: base, slots: SLOTS, league: f.league, myRosterId: 1, options: { weekly: false }, steps: saved.steps, sourceRevision: saved.sourceRevision, requireSourceRevision: true });
  assert(!reloaded.replayError && reloaded.steps.length === 8, 'saved reload replays all steps'); eq(JSON.stringify(ownerMap(reloaded.teams)), JSON.stringify(ownerMap(sc.teams)), 'reloaded exact ownership matches');
  // Undo 3, reset and replay.
  for (let i = 0; i < 3; i++) { const u = S.undoScenario(sc); assert(u.ok, 'undo ' + i); }
  eq(sc.steps.length, 5, 'undo restores five steps');
  const keys5 = ownerMap(sc.teams);
  const re5 = S.replayScenario({ teams: base, slots: SLOTS, league: f.league, myRosterId: 1, options: { weekly: false }, steps: saved.steps.slice(0, 5), sourceRevision: saved.sourceRevision });
  eq(JSON.stringify(ownerMap(re5.teams)), JSON.stringify(keys5), 'undo state equals replay of first five steps');
  S.resetScenario(sc); eq(sc.steps.length, 0); eq(JSON.stringify(ownerMap(sc.teams)), JSON.stringify(ownerMap(normBase)), 'reset restores exact baseline ownership');
  return { steps: 8, savedValid: valid.valid, undoSteps: 5, resetAssets: ownerMap(sc.teams).size };
  function histSteps(s) { return s.steps.map(x => ({ teamAId: x.teamAId, teamBId: x.teamBId, give: x.giveAKeys || [], get: x.giveBKeys || [] })); }
});
check('scenario', 'malformed saved scenarios, stale source revisions and duplicate/conflicting ownership are rejected', () => {
  const f = makeOptFixture(); const base = f.teams; const opts = { weekly: false };
  const sc = S.createScenario({ teams: base, slots: SLOTS, league: f.league, myRosterId: 1, options: opts });
  const res = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: ['player:t1-wr3'], get: ['player:t2-rb3'] }); assert(res.ok);
  const saved = { schemaVersion: S.limits.savedScenarioSchema, label: 'Saved', steps: [{ teamAId: 1, teamBId: 2, give: ['player:t1-wr3'], get: ['player:t2-rb3'] }], sourceRevision: sc.sourceRevision };
  const changed = clone(base); changed[0].plist.find(p => p.id === 't1-wr1').value += 100;
  const stale = S.validateSavedScenario(saved, { teams: changed, slots: SLOTS, league: f.league, options: opts });
  assert(!stale.valid && stale.errors.some(e => e.code === 'stale-source-revision'), 'stale source revision rejected');
  const staleReplay = S.replayScenario({ teams: changed, slots: SLOTS, league: f.league, myRosterId: 1, options: opts, steps: saved.steps, sourceRevision: saved.sourceRevision });
  assert(staleReplay.replayError && staleReplay.replayError.code === 'stale-source-revision', 'stale replay rejected');
  const oldSchema = S.validateSavedScenario({ label: 'Old', steps: saved.steps, savedAt: '2026-01-01' }, { teams: base, slots: SLOTS, league: f.league });
  assert(!oldSchema.valid && oldSchema.errors.some(e => e.code === 'unsupported-saved-scenario-schema'), 'old schema rejected'); assert(oldSchema.errors.some(e => e.code === 'missing-source-revision'), 'missing revision rejected');
  const bad1 = S.validateSavedScenario({ schemaVersion: S.limits.savedScenarioSchema, steps: [{ teamAId: 1, teamBId: 2, give: 'not-an-array', get: [] }], sourceRevision: sc.sourceRevision }, { teams: base, slots: SLOTS, league: f.league });
  assert(!bad1.valid && bad1.errors.some(e => e.code === 'malformed-scenario-step'), 'malformed step rejected');
  const bad2 = S.replayScenario({ teams: base, slots: SLOTS, league: f.league, myRosterId: 1, options: opts, steps: [{ teamAId: 1, teamBId: 2, give: [null], get: ['player:t2-rb3'] }], sourceRevision: sc.sourceRevision, requireSourceRevision: true });
  assert(bad2.replayError && bad2.replayError.code === 'malformed-asset-reference', 'malformed asset reference rejected');
  const missingRev = S.replayScenario({ teams: base, slots: SLOTS, league: f.league, myRosterId: 1, options: opts, steps: saved.steps, requireSourceRevision: true });
  assert(missingRev.replayError && missingRev.replayError.code === 'missing-source-revision', 'replay without source revision rejected when required');
  // Duplicate player ownership and conflicting pick rights in source snapshot.
  const dupPlayer = clone(base); dupPlayer[1].plist.push(clone(dupPlayer[0].plist[0]));
  const dupP = S.createScenario({ teams: dupPlayer, slots: SLOTS, league: f.league, myRosterId: 1, options: opts });
  assert(dupP.ownershipValid === false && dupP.ownershipErrors.some(e => e.code === 'conflicting-asset-ownership'), 'duplicate player ownership detected');
  const dupSc = S.evaluateScenario(dupP); eq(dupSc.status, 'unavailable', 'conflicted scenario unavailable');
  const dupApply = S.applyScenarioTrade(dupP, { teamAId: 1, teamBId: 2, give: ['player:t1-wr3'], get: ['player:t2-rb3'] });
  assert(!dupApply.ok && dupApply.errors.some(e => /duplicate|conflict/.test(e.code)), 'apply rejected on conflicted baseline');
  const dupPick = clone(base); dupPick[1].picks.push({ ...clone(dupPick[0].picks[0]), original: 1 });
  const dupK = S.createScenario({ teams: dupPick, slots: SLOTS, league: f.league, myRosterId: 1, options: opts });
  assert(dupK.ownershipValid === false && dupK.ownershipErrors.some(e => /pick|conflict|duplicate/.test(e.code)), 'conflicting pick rights detected');
  return { stale: stale.errors.map(e => e.code), malformed: bad1.errors.map(e => e.code), dupPlayer: dupP.ownershipErrors.map(e => e.code), dupPick: dupK.ownershipErrors.map(e => e.code) };
});

/* 4. 10-to-8 contraction and dispersal conservation. */
check('contraction', '10-to-8 canonical conservation covers rookies, assigned/unassigned players, active/dissolved picks, voiding and historical snapshots', () => {
  const f = makeContractionFixture(10); const base = f.teams;
  // Team 9 already traded its 2027 first to team 1 before contraction.
  const moved = base[8].picks.find(p => p._key === 'pick:2027-1-9' || (p.season === 2027 && p.round === 1 && p.original === 9));
  base[8].picks = base[8].picks.filter(p => p !== moved); base[0].picks.push(moved);
  const dissolved = [base[8], base[9]];
  const assignments = []; let n = 0;
  for (const t of dissolved) for (const p of t.plist) { if (n % 9 === 8) continue; assignments.push({ assetKey: 'player:' + p.id, toRosterId: 1 + (n % 8) }); n++; }
  assignments.push({ assetKey: 'pick:2027-2-9', toRosterId: 2 }, { assetKey: 'pick:2027-1-10', toRosterId: 3 }, { assetKey: 'pick:2028-1-10', toRosterId: 4 });
  // pick:2027-2-10 remains unassigned; pick:2028-1-9 is explicitly voided; picks of dissolved origin now held by active teams stay active.
  const transition = {
    rookieDraftBeforeDispersal: [{ pickKey: 'pick:2027-1-1', player: { id: 'rookie451', name: 'Rookie 451', pos: 'RB', age: 21, ppg: 11, value: 2600 } }],
    contraction: { dissolveRosterIds: [9, 10], toTeams: 8 },
    dispersal: { method: 'explicit-assignments', assignments, order: [1, 2, 3, 4, 5, 6, 7, 8], rounds: 4 },
    pickTreatment: { mode: 'void', pickKeys: ['pick:2028-1-9'] }
  };
  const raw = clone(base);
  const res = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition });
  eq(JSON.stringify(base), JSON.stringify(raw), 'contraction input unmodified');
  assert(res.structurallyValid === true && res.status === 'assignments-incomplete' && res.readyForHypotheticalExecution === false && res.errors.length === 0, 'partial 10-to-8 dispersal is structurally valid and assignments incomplete: ' + JSON.stringify(res.errors));
  eq(res.afterTeamCount, 8, 'ten to eight'); eq(res.inactiveFranchises.length, 2, 'two inactive franchise histories');
  assert(!res.teams.some(t => ['9', '10'].includes(String(t.rosterId))), 'dissolved teams absent from active ownership');
  eq(res.appliedRookieSelections.length, 1, 'rookie conversion applied before dispersal'); assert(res.teams.find(t => String(t.rosterId) === '1').plist.some(p => p.id === 'rookie451'), 'rookie on team 1'); assert(!res.teams.find(t => String(t.rosterId) === '1').picks.some(p => (p._key || p.key) === 'pick:2027-1-1'), 'converted pick consumed');
  assert(res.teams.find(t => String(t.rosterId) === '1').picks.some(p => (p._key || p.key) === 'pick:2027-1-9'), 'previously traded pick of dissolved origin remains active'); assert(res.teams.find(t => String(t.rosterId) === '2').picks.some(p => (p._key || p.key) === 'pick:2027-2-9'), 'assigned dissolved pick moved'); assert(!res.teams.some(t => t.picks.some(p => (p._key || p.key) === 'pick:2028-1-9')), 'explicitly voided pick not active');
  const ac = res.validation.assetCounts; assert(ac.conserved === true && ac.playersConserved === true && ac.picksConserved === true, 'canonical conservation passed');
  eq(ac.convertedRookiePicks, 1, 'one converted rookie pick'); eq(ac.rookiesAdded, 1, 'one rookie player added');
  eq(ac.expectedPlayers, ac.beforePlayers + ac.rookiesAdded + ac.expansionPlayers, 'expected player universe includes rookies exactly once');
  eq(ac.expectedPicks, ac.beforePicks + ac.expansionPicks - ac.convertedRookiePicks, 'expected pick universe removes converted pick exactly once');
  eq(ac.afterActivePlayers + ac.unresolvedDissolvedPlayers, ac.expectedPlayers, 'players partition active + unresolved');
  eq(ac.afterActivePicks + ac.unresolvedPicks + ac.voidedPicks, ac.expectedPicks, 'picks partition active + unresolved + explicit void');
  eq(ac.inactiveSnapshotPlayers > 0, true, 'historical snapshot lists dissolved assets'); eq(res.validation.inactiveSnapshot.excludedFromActiveCounts, true); eq(res.validation.inactiveSnapshot.historicalOnly, true);
  for (const snap of res.inactiveFranchises) { eq(snap.historicalSnapshot, true); eq(snap.activeOwnership, false); assert(!Array.isArray(snap.plist) && !Array.isArray(snap.picks), 'inactive snapshot has no active ownership arrays'); }
  eq(res.validation.historyPreserved, true);
  assert(res.unresolvedAssets.some(a => a.assetKey === 'pick:2027-2-10' && a.type === 'pick'), 'unassigned dissolved pick remains unresolved'); assert(res.unresolvedAssets.some(a => a.type === 'player'), 'unassigned players listed, not dropped');
  assert(res.pickActions.some(a => a.action === 'explicit-void' && a.pickKey === 'pick:2028-1-9'), 'explicit void recorded');
  return { afterTeams: res.afterTeamCount, counts: { beforePlayers: ac.beforePlayers, rookiesAdded: ac.rookiesAdded, expectedPlayers: ac.expectedPlayers, activePlayers: ac.afterActivePlayers, unresolvedPlayers: ac.unresolvedDissolvedPlayers, beforePicks: ac.beforePicks, expectedPicks: ac.expectedPicks, activePicks: ac.afterActivePicks, unresolvedPicks: ac.unresolvedPicks, voidedPicks: ac.voidedPicks }, conserved: ac.conserved, inactiveSnapshots: res.validation.inactiveSnapshot };
});
check('contraction', 'invalid, incomplete and contradictory assignments/ownership cannot produce a successful transition', () => {
  const f = makeContractionFixture(6); const base = f.teams; const dissolve = [5, 6];
  const assignments = []; for (const t of base.slice(4)) for (const p of t.plist) assignments.push({ assetKey: 'player:' + p.id, toRosterId: 1 });
  const baseTx = { contraction: { dissolveRosterIds: dissolve, toTeams: 4 }, dispersal: { method: 'explicit-assignments', assignments } };
  const good = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: baseTx });
  assert(good.structurallyValid === true && good.status === 'assignments-incomplete' && good.readyForHypotheticalExecution === false && good.errors.length === 0, 'baseline contraction structurally valid with unresolved assignments: ' + JSON.stringify(good.errors));
  const dup = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: { ...baseTx, dispersal: { ...baseTx.dispersal, assignments: [...assignments, { assetKey: assignments[0].assetKey, toRosterId: 2 }] } } });
  assert(!dup.ok && dup.errors.some(e => e.code === 'dispersal-duplicate-asset'), 'duplicate assignment rejected');
  const notPool = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: { ...baseTx, dispersal: { ...baseTx.dispersal, assignments: [...assignments, { assetKey: 'player:c1-QB-0', toRosterId: 2 }] } } });
  assert(!notPool.ok, 'assignment of active asset rejected');
  const missingTarget = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: { ...baseTx, dispersal: { ...baseTx.dispersal, assignments: [...assignments, { assetKey: 'player:c5-TE-1', toRosterId: 99 }] } } });
  assert(!missingTarget.ok, 'assignment to unknown active team rejected');
  const incomplete = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: { ...baseTx, dispersal: { ...baseTx.dispersal, assignments: [{ assetKey: 'player:c5-QB-0' }] } } });
  assert(!incomplete.ok, 'assignment missing destination rejected');
  const contradictory = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: { ...baseTx, pickTreatment: { mode: 'void', pickKeys: ['pick:2028-1-6'], assignments: { 'pick:2028-1-6': 2 } } } });
  assert(!contradictory.ok && contradictory.errors.some(e => /contradictory-pick-treatment/.test(e.code)), 'pick reassignment plus void contradiction rejected');
  const conflicting = clone(base); conflicting[1].picks.push({ ...clone(conflicting[0].picks[0]), original: 1 });
  const conf = S.transitionPlan({ teams: conflicting, slots: SLOTS, league: f.league, transition: baseTx });
  assert(!conf.ok && conf.status === 'conservation-failure' && conf.structurallyValid === false, 'conflicting baseline pick rights fail transition with conservation failure'); assert(conf.validation.assetCounts.conserved === false, 'conservation reports failure'); assert(conf.validation.conservation.picksConserved === false, 'pick conservation false'); assert(conf.errors.length > 0, 'failure errors present');
  const dupPlayer = clone(base); dupPlayer[1].plist.push(clone(dupPlayer[0].plist[0]));
  const dp = S.transitionPlan({ teams: dupPlayer, slots: SLOTS, league: f.league, transition: baseTx });
  assert(!dp.ok && dp.status === 'conservation-failure' && dp.validation.assetCounts.conserved === false, 'duplicate player ownership prevents success');
  // Roster-ID change keeps exact assets and historical history while contraction runs.
  const ren = S.transitionPlan({ teams: base, slots: SLOTS, league: f.league, transition: { ...baseTx, rosterIdChanges: [{ fromRosterId: 1, toRosterId: 11 }], dispersal: { ...baseTx.dispersal, assignments: assignments.map(a => ({ ...a, toRosterId: a.toRosterId === 1 ? 11 : a.toRosterId })) } } });
  assert(ren.structurallyValid === true && ren.status === 'assignments-incomplete' && ren.readyForHypotheticalExecution === false && ren.errors.length === 0, 'roster-ID change plus contraction structurally valid with unresolved assignments: ' + JSON.stringify(ren.errors));
  const t11 = ren.teams.find(t => String(t.rosterId) === '11'); assert(t11 && t11.formerRosterIds.includes('1'), 'renamed roster keeps former ID'); eq(t11.history ? JSON.stringify(t11.history) : JSON.stringify(t11.record), JSON.stringify(base[0].history || base[0].record), 'history preserved across rename');
  assert(ren.teams.some(t => t.plist.some(p => p.id === 'c5-QB-0')), 'assigned asset follows renamed roster'); eq(ren.validation.assetCounts.conserved, true);
  return { rejected: { duplicate: dup.errors.map(e => e.code), activeAsset: notPool.errors.map(e => e.code), missingTarget: missingTarget.errors.map(e => e.code), incomplete: incomplete.errors.map(e => e.code), contradiction: contradictory.errors.map(e => e.code), conflicting: conf.errors.map(e => e.code), duplicatePlayer: dp.errors.map(e => e.code) }, renamedConserved: ren.validation.assetCounts.conserved };
});

/* 5. Stored real-league receipt preservation. */
check('gold', 'League of Gold Goff/Allen/Rice/Gainwell/Charbonnet accounting and Skat Pack portfolio preserved', () => {
  const receipt = require(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'));
  const v = S.validateGoldReceipt(receipt);
  assert(v.passed === true, 'Gold receipt validates');
  for (const k of ['startupGoff', 'rookieAllen', 'startupGainwell', 'trade1GoffAllenForRice', 'trade2RiceGainwellForCharbonnetAndPicks', 'separateEarlierCharbonnetSpell']) assert(v.checks[k] === true, 'receipt check ' + k);
  eq(v.chain.counts.assets, 5); eq(v.chain.counts.spells, 12); eq(v.chain.counts.components, 4); eq(v.chain.counts.trades, 3);
  eq(v.chain.earlierCharbonnetSpell.dispositionDate, '2026-04-13'); eq(v.chain.laterCharbonnetSpell.acquisitionDate, '2026-12-06'); eq(v.chain.laterCharbonnetSpell.status, 'open');
  const sp = S.evaluateSkatPackPortfolio(receipt);
  assert(sp.chain.passed === true, 'portfolio chain valid'); close(sp.portfolio.jtNicoJointAllocatedRegularWins, 5.3928, 1e-4, 'JT/Nico allocated share'); close(sp.portfolio.nonJtAllocatedNetRegularWins, -5.3928, 1e-4, 'non-JT allocated share'); eq(sp.portfolio.offsettingTrades.length, 7, 'seven offsetting trades');
  eq(sp.jtNico.directReversal.computedChangedWeeks, 4); eq(sp.jtNico.directReversal.computedHeadChangedWeeks, 3); eq(sp.jtNico.directReversal.computedMedianChangedWeeks, 2); eq(sp.jtNico.directReversal.totalWins, 5);
  eq(sp.marketValueSacrifice.tradesWithPositiveMarketValueSacrifice, 12); eq(sp.marketValueSacrifice.totalAtTradeMarkSacrifice, 15887); eq(sp.marketValueSacrifice.jtNicoSacrifice, 6014);
  eq(sp.contemporaneousFit.status, 'partial-unavailable-for-full-roster-needs'); eq(sp.contemporaneousFit.futureInfoExcluded, true);
  return { chain: v.chain.counts, earlier: v.chain.earlierCharbonnetSpell.dispositionDate, later: v.chain.laterCharbonnetSpell.acquisitionDate, jtAllocated: sp.portfolio.jtNicoJointAllocatedRegularWins, jtDirectTotalWins: sp.jtNico.directReversal.totalWins, sacrificeTrades: sp.marketValueSacrifice.tradesWithPositiveMarketValueSacrifice, sacrificeTotal: sp.marketValueSacrifice.totalAtTradeMarkSacrifice };
});

const failed = results.filter(r => !r.ok);
const summary = { passed: results.length - failed.length, failed: failed.length, total: results.length, groups: [...new Set(results.map(r => r.group))] };
if (process.argv.includes('--json')) {
  const dir = path.join(ROOT, 'docs/audit/vault451'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'strategy-correctness-check.json'), JSON.stringify({ date: '2026-12-25', summary, results }, null, 2) + '\n');
}
for (const r of results) { if (!r.ok) console.error('FAIL [' + r.group + '] ' + r.name + '\n' + r.error); else console.log('ok   [' + r.group + '] ' + r.name + (r.detail ? ' ' + JSON.stringify(r.detail) : '')); }
console.log(JSON.stringify(summary));
process.exit(failed.length ? 1 : 0);
