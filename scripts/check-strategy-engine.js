#!/usr/bin/env node
/* Vault 4.5 independent strategy-engine checks.
   Reference enumeration, scenario purity, transition conservation and stored receipt verification.
   Run: node scripts/check-strategy-engine.js */
'use strict';
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const makeStrategy = require(path.join(ROOT, 'strategy-engine.js'));
const S = makeStrategy(V, C, { DynastyIntelligence: DI });
const results = [];
function check(name, fn) {
  try { const detail = fn(); results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { results.push({ name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
function close(a, b, eps = 1e-6, msg) { if (!(Math.abs(a - b) <= eps)) throw new Error((msg || 'not close') + `: got ${a}, expected ${b}`); }
const clone = x => JSON.parse(JSON.stringify(x));
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
const LEAGUE = { season: 2026, roster_positions: SLOTS.concat(Array(9).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: round === 1 ? 'early' : 'mid' });
function makeLeague() {
  return [
    { rosterId: 1, teamName: 'Mine', ownerId: 'u1', record: { wins: 8, losses: 4, ties: 0, fpts: 1520, fptsAgainst: 1430 }, strategySeason: 2026,
      plist: [P('m-qb1', 'Mine QB1', 'QB', 27, 22, 5200), P('m-qb2', 'Mine QB2', 'QB', 24, 14, 1800), P('m-rb1', 'Mine RB1', 'RB', 26, 17, 4800), P('m-rb2', 'Mine RB2', 'RB', 23, 13, 3200), P('m-rb3', 'Mine RB3', 'RB', 21, 8, 1400),
        P('m-wr1', 'Mine WR1', 'WR', 27, 17, 5200), P('m-wr2', 'Mine WR2', 'WR', 25, 15, 4200), P('m-wr3', 'Mine WR3', 'WR', 23, 12, 2600), P('m-wr4', 'Mine WR4', 'WR', 22, 9, 1600), P('m-te1', 'Mine TE1', 'TE', 28, 8, 900), P('m-te2', 'Mine TE2', 'TE', 23, 6, 400)],
      picks: [K(2027, 1, 1, 3200), K(2027, 2, 1, 1200), K(2028, 1, 1, 2800)] },
    { rosterId: 2, teamName: 'Partner', ownerId: 'u2', record: { wins: 6, losses: 6, ties: 0, fpts: 1460, fptsAgainst: 1470 }, strategySeason: 2026,
      plist: [P('p-qb1', 'Partner QB1', 'QB', 29, 21, 4800), P('p-qb2', 'Partner QB2', 'QB', 25, 13, 1500), P('p-rb1', 'Partner RB1', 'RB', 29, 18, 4000), P('p-rb2', 'Partner RB2', 'RB', 27, 15, 2800), P('p-rb3', 'Partner RB3', 'RB', 25, 11, 1800),
        P('p-wr1', 'Partner WR1', 'WR', 24, 12, 2200), P('p-wr2', 'Partner WR2', 'WR', 22, 9, 1400), P('p-wr3', 'Partner WR3', 'WR', 21, 7, 800), P('p-te1', 'Partner TE1', 'TE', 26, 15, 4200), P('p-te2', 'Partner TE2', 'TE', 24, 9, 1500)],
      picks: [K(2027, 1, 2, 3000), K(2027, 2, 2, 1100), K(2028, 2, 2, 900)] },
    { rosterId: 3, teamName: 'Rebuilder', ownerId: 'u3', record: { wins: 2, losses: 10, ties: 0, fpts: 1210, fptsAgainst: 1530 }, strategySeason: 2026,
      plist: [P('r-qb1', 'Rebuild QB', 'QB', 34, 19, 2400), P('r-rb1', 'Rebuild RB1', 'RB', 30, 16, 1800), P('r-rb2', 'Rebuild RB2', 'RB', 29, 12, 1000), P('r-rb3', 'Rebuild RB3', 'RB', 21, 8, 1300),
        P('r-wr1', 'Rebuild WR1', 'WR', 31, 15, 1900), P('r-wr2', 'Rebuild WR2', 'WR', 30, 11, 1200), P('r-wr3', 'Rebuild WR3', 'WR', 22, 9, 1500), P('r-wr4', 'Rebuild WR4', 'WR', 21, 7, 1000), P('r-te1', 'Rebuild TE', 'TE', 31, 10, 1000), P('r-te2', 'Rebuild TE2', 'TE', 22, 6, 700)],
      picks: [K(2027, 1, 3, 3300), K(2027, 1, 4, 3000), K(2028, 1, 3, 2900), K(2028, 1, 4, 2700), K(2027, 2, 3, 1300)] },
    { rosterId: 4, teamName: 'Contender', ownerId: 'u4', record: { wins: 11, losses: 1, ties: 0, fpts: 1710, fptsAgainst: 1340 }, strategySeason: 2026,
      plist: [P('c-qb1', 'Contend QB1', 'QB', 28, 24, 6000), P('c-qb2', 'Contend QB2', 'QB', 23, 12, 1200), P('c-rb1', 'Contend RB1', 'RB', 25, 19, 5800), P('c-rb2', 'Contend RB2', 'RB', 24, 16, 4500), P('c-rb3', 'Contend RB3', 'RB', 22, 8, 1300),
        P('c-wr1', 'Contend WR1', 'WR', 26, 19, 6000), P('c-wr2', 'Contend WR2', 'WR', 25, 17, 5200), P('c-wr3', 'Contend WR3', 'WR', 23, 12, 2600), P('c-wr4', 'Contend WR4', 'WR', 22, 8, 1200), P('c-te1', 'Contend TE1', 'TE', 27, 16, 4800), P('c-te2', 'Contend TE2', 'TE', 23, 7, 900)],
      picks: [K(2027, 2, 4, 1000), K(2028, 3, 4, 400)] },
    { rosterId: 5, teamName: 'Vacant Five', ownerId: null, vacant: true, record: { wins: 0, losses: 0, ties: 0 }, plist: [], picks: [], strategySeason: 2026 }
  ];
}
const base = makeLeague();

check('normalization: missing values stay unknown; explicit known zero is preserved', () => {
  const t = S.normalizeTeam({ rosterId: 9, teamName: 'N', plist: [{ id: 'u1', name: 'Missing', pos: 'WR' }, { id: 'u2', name: 'KnownZero', pos: 'WR', value: 0, valueKnown: true, age: 0, ppg: 0, projected: true }, { id: 'u3', name: 'KnownAge', pos: 'WR', age: 24, ppg: 0, projected: true }], picks: [{ season: 2027, round: 2, original: 9 }] }, SLOTS, LEAGUE, {});
  eq(t.plist[0].valueKnown, false, 'missing value flagged unknown'); eq(t.plist[0].value, null, 'missing value stays null, never zero'); eq(t.plist[0].ageKnown, false); eq(t.plist[0].age, null); eq(t.plist[0].ppgKnown, false); eq(t.plist[0].ppg, null);
  eq(t.plist[1].valueKnown, true, 'explicit known zero value'); eq(t.plist[1].value, 0); eq(t.plist[1].ageKnown, false, 'age 0 unknown'); eq(t.plist[1].age, null); eq(t.plist[1].ppgKnown, true, 'known zero PPG'); eq(t.plist[1].ppg, 0);
  eq(t.plist[2].ageKnown, true); eq(t.plist[2].age, 24); eq(t.plist[2].valueKnown, false, 'missing value on second player stays unknown'); eq(t.plist[2].value, null);
  eq(t.picks[0].valueKnown, false, 'unpriced pick remains unknown'); eq(t.picks[0].value, null); eq(t.picks[0].original, '9'); eq(t.picks[0]._key, 'pick:2027-2-9');
  eq(t.assets.length, 4);
});

check('strategy engine: all eight objectives exposed with transparent weights', () => {
  eq(Object.keys(S.OBJECTIVES).length, 8);
  for (const [id, o] of Object.entries(S.OBJECTIVES)) { eq(o.id, id); assert(Object.keys(o.weights).length >= 7, 'weights present'); }
  assert(!Object.keys(S.OBJECTIVES).some(k => /probability|confidence/i.test(k)), 'no probability objective');
});

check('team assessment: relative league context, selected objective separate and record not sole classifier', () => {
  const res = S.assessLeague(base, { slots: SLOTS, league: LEAGUE, weekly: false });
  eq(res.length, base.length);
  const by = new Map(res.map(r => [String(r.teamId), r]));
  const mine = by.get('1'), reb = by.get('3'), cont = by.get('4'), vac = by.get('5');
  assert(mine.leagueContext && mine.leagueContext.rank >= 1 && mine.leagueContext.rank <= base.length, 'league rank');
  eq(cont.assessment.recommendedObjective, 'contend'); assert(['rebuild', 'accumulate_picks', 'sell_depreciating'].includes(reb.assessment.recommendedObjective), 'rebuilder recommendation');
  assert(vac.assessment.recommendedObjective, 'vacant still assessed');
  assert(cont.assessment.criteria.strongNow === true && reb.assessment.criteria.strongNow === false, 'strength signals'); assert(['rebuild', 'accumulate_picks', 'sell_depreciating'].includes(reb.assessment.recommendedObjective), 'aging low-capital roster receives future-oriented objective');
  assert(cont.assessment.recommendedObjective !== mine.assessment.recommendedObjective || cont.fullMetrics.lineupPpg > mine.fullMetrics.lineupPpg, 'relative strength');
  const sel = S.assessTeam(base[0], base, { slots: SLOTS, league: LEAGUE, objective: 'rebuild', weekly: false });
  eq(sel.assessment.selectedObjective, 'rebuild'); eq(sel.assessment.objectiveUsedForEvaluation, 'rebuild'); assert(sel.assessment.selectionNote.includes('separate'), 'selection note separates assessment and objective'); eq(sel.assessment.recommendedObjective, 'contend', 'engine assessment retained separately from manager selection');
  // Same win-loss record, different age/capital/quality must not yield identical criteria.
  const sameA = clone(base[3]); sameA.rosterId = 10; sameA.teamName = 'SameRecordStrong';
  const sameB = clone(base[2]); sameB.rosterId = 11; sameB.teamName = 'SameRecordWeak'; sameB.record = clone(sameA.record);
  const r2 = S.assessLeague(base.concat([sameA, sameB]), { slots: SLOTS, league: LEAGUE, weekly: false });
  const a = r2.find(r => String(r.teamId) === '10'), b = r2.find(r => String(r.teamId) === '11');
  eq(a.fullMetrics.record.wins, b.fullMetrics.record.wins, 'same baseline record');
  assert(a.assessment.recommendedObjective !== b.assessment.recommendedObjective || a.assessment.criteria.strongNow !== b.assessment.criteria.strongNow || a.fullMetrics.lineupPpg !== b.fullMetrics.lineupPpg, 'record alone does not determine classification');
});

check('trade validation: ownership, duplicates, picks, vacant team and roster cap', () => {
  const norm = S.normalizeTeams(base, SLOTS, LEAGUE, { weekly: false });
  const dup = S.validateTrade(norm, { teamAId: 1, teamBId: 2, giveA: ['player:m-te1', 'player:m-te1'], giveB: ['player:p-te1'] }, { slots: SLOTS, league: LEAGUE });
  assert(!dup.valid && dup.errors.some(e => e.code === 'duplicate-asset'), 'duplicate asset rejected');
  const notOwned = S.validateTrade(norm, { teamAId: 1, teamBId: 2, giveA: ['player:p-te1'], giveB: ['player:p-te1'] }, { slots: SLOTS, league: LEAGUE });
  assert(!notOwned.valid && notOwned.errors.some(e => e.code === 'asset-not-owned-or-unknown'), 'unowned asset rejected: ' + JSON.stringify(notOwned.errors));
  const vacant = S.validateTrade(norm, { teamAId: 1, teamBId: 5, giveA: ['player:m-te1'], giveB: ['pick:2027-1-5'] }, { slots: SLOTS, league: LEAGUE });
  assert(!vacant.valid && vacant.errors.some(e => e.code === 'vacant-franchise'), 'vacant team rejected');
  const same = S.validateTrade(norm, { teamAId: 1, teamBId: 1, giveA: ['player:m-te1'], giveB: ['player:m-te2'] }, { slots: SLOTS, league: LEAGUE });
  assert(!same.valid && same.errors.some(e => e.code === 'same-team'), 'same team rejected');
  const badPick = S.validateTrade(norm, { teamAId: 1, teamBId: 2, giveA: [{ season: 2027, round: 1 }], giveB: ['player:p-te1'] }, { slots: SLOTS, league: LEAGUE });
  assert(!badPick.valid, 'invalid pick identity rejected');
  const cap = S.validateTrade(norm, { teamAId: 1, teamBId: 2, giveA: ['player:m-te1'], giveB: ['player:p-te1', 'player:p-wr1'] }, { slots: SLOTS, league: LEAGUE, rosterCap: 11 });
  assert(!cap.valid && cap.errors.some(e => e.code === 'roster-limit'), 'roster cap enforced');
  const legal = S.validateTrade(norm, { teamAId: 1, teamBId: 2, giveA: ['player:m-te1'], giveB: ['player:p-te1'] }, { slots: SLOTS, league: LEAGUE });
  assert(legal.valid, 'legal trade valid: ' + JSON.stringify(legal.errors));
});

check('trade application: pure inputs, verified ownership and shared Vault lineup math', () => {
  const rawBefore = clone(base);
  const res = S.applyTrade(base, { teamAId: 1, teamBId: 2, giveA: ['player:m-te1', 'pick:2027-2-1'], giveB: ['player:p-te1'] }, { slots: SLOTS, league: LEAGUE, weekly: false });
  assert(res.ok, JSON.stringify(res.errors));
  eq(JSON.stringify(base), JSON.stringify(rawBefore), 'input teams unmodified');
  const a = res.after.A, b = res.after.B;
  assert(a.plist.some(p => p.id === 'p-te1') && !a.plist.some(p => p.id === 'm-te1'), 'A receives TE');
  assert(b.plist.some(p => p.id === 'm-te1'), 'B receives player');
  assert(b.picks.some(p => p._key === 'pick:2027-2-1' && p.original === '1'), 'pick moves with original origin preserved');
  assert(!a.picks.some(p => p._key === 'pick:2027-2-1'), 'pick removed from A');
  const keys = [...a.assets, ...b.assets].map(x => x.key);
  eq(new Set(keys).size, keys.length, 'no duplicate assets across both teams');
  const expectedA = V.seasonLineupDetail(a.plist, SLOTS, []).total;
  const expectedB = V.seasonLineupDetail(b.plist, SLOTS, []).total;
  close(a.opt, expectedA, 1e-9, 'A lineup total equals shared Vault lineup detail');
  close(b.opt, expectedB, 1e-9, 'B lineup total equals shared Vault lineup detail');
  const sim = V.simulateTrade(S.normalizeTeams(base, SLOTS, LEAGUE, { weekly: false }), SLOTS, 1, 2, S.normalizeTeams(base, SLOTS, LEAGUE, { weekly: false })[0].assets.filter(x => x.key === 'player:m-te1' || x.key === 'pick:2027-2-1'), S.normalizeTeams(base, SLOTS, LEAGUE, { weekly: false })[1].assets.filter(x => x.key === 'player:p-te1'));
  close(res.after.A.opt, sim.after.A.opt, 1e-9, 'same total as Vault.simulateTrade');
});

check('optimizer: independent exhaustive enumeration count, Pareto frontier and outcome vectors', () => {
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX'];
  const league = { season: 2026, roster_positions: slots.concat(Array(10).fill('BN')) };
  const teams = [
    { rosterId: 1, teamName: 'Alpha', ownerId: 'a', record: { wins: 7, losses: 5, ties: 0 }, strategySeason: 2026, plist: [P('a1', 'A QB', 'QB', 27, 19, 3000), P('a2', 'A RB', 'RB', 25, 16, 4000), P('a3', 'A WR', 'WR', 24, 12, 2500)], picks: [K(2027, 1, 1, 3200)] },
    { rosterId: 2, teamName: 'Beta', ownerId: 'b', record: { wins: 5, losses: 7, ties: 0 }, strategySeason: 2026, plist: [P('b1', 'B QB', 'QB', 28, 17, 2800), P('b2', 'B RB', 'RB', 26, 15, 3500), P('b3', 'B WR', 'WR', 25, 16, 4200), P('b4', 'B TE', 'TE', 24, 9, 1800)], picks: [] }
  ];
  const norm = S.normalizeTeams(teams, slots, league, { weekly: false });
  const A = norm[0], B = norm[1];
  const opt = S.optimizeTrades({ teams, slots, league, myRosterId: 1, partnerRosterId: 2, objective: 'contend', options: { exhaustive: true, maxPackageSize: 3, maxEvaluations: 5000, deadlineMs: 120000, weekly: false } });
  assert(opt.search.exhaustive === true, 'exhaustive flag'); eq(opt.search.truncated, false, 'not truncated'); eq(opt.search.invalidAttempts, 0, 'no invalid attempts');
  const combos = list => { const out = []; for (let k = 1; k <= Math.min(3, list.length); k++) { const rec = (start, cur) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let i = start; i <= list.length - (k - cur.length); i++) { cur.push(list[i]); rec(i + 1, cur); cur.pop(); } }; rec(0, []); } return out; };
  const myCombos = combos(A.assets), theirCombos = combos(B.assets);
  const expectedCount = myCombos.length * theirCombos.length;
  eq(opt.search.evaluations, expectedCount, 'every legal package evaluated once'); eq(opt.search.validCandidates, expectedCount, 'all packages valid');
  // Independent reconstruction of metrics and dominance from shared engine primitives.
  const beforeRow = S.assessLeague(teams, { slots, league, weekly: false }).find(r => String(r.teamId) === '1');
  const bm = beforeRow.fullMetrics;
  const vecOf = afterM => {
    const depthDelta = ((afterM.depth.reserve || 0) - (afterM.depth.loss || 0) * 0.5) - ((bm.depth.reserve || 0) - (bm.depth.loss || 0) * 0.5);
    const yd = (typeof bm.age.weighted === 'number' ? bm.age.weighted - afterM.age.weighted : 0) + ((afterM.age.youngCoreShare || 0) - (bm.age.youngCoreShare || 0));
    const fp = (typeof afterM.future.production === 'number' && typeof bm.future.production === 'number' ? afterM.future.production - bm.future.production : 0) + (typeof afterM.future.value === 'number' && typeof bm.future.value === 'number' ? (afterM.future.value - bm.future.value) / Math.max(1, bm.market.totalKnownValue || 1000) * 100 : 0);
    return [Math.round((afterM.lineupPpg - bm.lineupPpg) * 1e4) / 1e4, Math.round(depthDelta * 1e4) / 1e4, Math.round(fp * 1e4) / 1e4, afterM.capital.knownValue - bm.capital.knownValue, Math.round(yd * 1e4) / 1e4, afterM.market.totalKnownValue - bm.market.totalKnownValue];
  };
  const ref = new Map(); ref.set('do-nothing', { vec: [0, 0, 0, 0, 0, 0] });
  for (const g of myCombos) for (const r of theirCombos) {
    const key = g.map(x => x.key).sort().join('|') + '=>' + r.map(x => x.key).sort().join('|');
    const ap = S.applyTrade(teams, { teamAId: 1, teamBId: 2, giveA: g.map(x => x.key), giveB: r.map(x => x.key) }, { slots, league, weekly: false });
    assert(ap.ok, 'applyTrade in independent enumeration: ' + JSON.stringify(ap.errors));
    const row = S.assessLeague(ap.teams, { slots, league, weekly: false }).find(x => String(x.teamId) === '1');
    ref.set(key, { vec: vecOf(row.fullMetrics), ap });
  }
  eq(ref.size, expectedCount + 1);
  const keys = [...ref.keys()];
  const eps = 1e-9, dom = (a, b) => { let strict = false; for (let i = 0; i < 6; i++) { if (a[i] < b[i] - eps) return false; if (a[i] > b[i] + eps) strict = true; } return strict; };
  const refFront = new Set(), refDominated = new Set();
  for (const k of keys) { const hit = keys.some(o => o !== k && dom(ref.get(o).vec, ref.get(k).vec)); if (hit) refDominated.add(k); else refFront.add(k); }
  eq(new Set(opt.pareto.frontierKeys).size, opt.pareto.frontierKeys.length, 'frontier keys unique');
  eq(JSON.stringify([...refFront].sort()), JSON.stringify([...opt.pareto.frontierKeys].sort()), 'Pareto frontier matches independent dominance computation');
  eq(JSON.stringify([...refDominated].sort()), JSON.stringify([...opt.pareto.dominatedKeys].sort()), 'dominated set matches independent dominance computation');
  assert(refFront.has('do-nothing') === opt.pareto.doNothingParetoEfficient, 'do-nothing Pareto status matches');
  for (const alt of opt.alternatives) {
    const expected = ref.get(alt.key); assert(expected, 'alternative key found in independent enumeration');
    const o = alt.outcome;
    close(o.lineupDelta, expected.vec[0], 2e-4, 'reported lineupDelta matches independent metrics'); close(o.depthDelta, expected.vec[1], 3e-4, 'depthDelta'); close(o.futureDelta, expected.vec[2], 3e-4, 'futureDelta');
    eq(o.capitalDelta, expected.vec[3], 'capitalDelta'); close(o.youthDelta, expected.vec[4], 2e-4, 'youthDelta'); eq(o.marketValueDelta, expected.vec[5], 'marketValueDelta');
    assert(alt.acceptanceAssumption === false, 'never assumes acceptance');
  }
  assert(opt.limitations.some(x => /willingness|acceptance/i.test(x)), 'acceptance limitation disclosed');
  assert(opt.objective.weightsStatus.includes('not calibrated'), 'weights disclosed as provisional');
  return { evaluated: expectedCount, frontier: refFront.size, dominated: refDominated.size, alternativesChecked: opt.alternatives.length };
});

check('optimizer: default bounds, truncation flags and category discovery', () => {
  const small = S.optimizeTrades({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'consolidate', proposed: { give: ['player:m-te1', 'player:m-rb3'], get: ['player:p-te1', 'player:p-rb3'] }, options: { maxEvaluations: 18, deadlineMs: 30000, weekly: false } });
  assert(small.search.evaluations <= 18, 'evaluation bound respected'); eq(small.search.truncated, true, 'truncation flagged'); assert(small.search.truncationReason === 'max-evaluations' || small.search.truncationReason === 'deadline', 'reason reported');
  assert(small.search.runtimeMs >= 0 && Number.isFinite(small.search.runtimeMs), 'runtime reported');
  const full = S.optimizeTrades({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'consolidate', proposed: { give: ['player:m-te1', 'player:m-rb3'], get: ['player:p-te1', 'player:p-rb3'] }, options: { maxEvaluations: 400, deadlineMs: 60000, weekly: false } });
  assert(Object.keys(full.categories).length >= 13, 'categories present'); assert(full.proposed && full.proposed.tags.includes('proposed'), 'proposed handled');
  assert(full.categories['do-nothing'] && full.categories['do-nothing'].action === undefined && full.categories['do-nothing'].utility === 0, 'do nothing included');
  const withRemove = S.optimizeTrades({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, proposed: { give: ['player:m-te1', 'player:m-rb3'], get: ['player:p-te1', 'player:p-rb3'] }, options: { maxEvaluations: 400, deadlineMs: 60000, weekly: false } });
  assert(withRemove.categories['remove-compensation'] !== null, 'remove-compensation family generated');
  const doNothingChoice = S.optimizeTrades({ teams: base.concat([{ rosterId: 9, teamName: 'Peer', ownerId: 'u9', record: { wins: 8, losses: 4, ties: 0 }, plist: clone(base[0].plist), picks: clone(base[0].picks), strategySeason: 2026 }]), slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 9, options: { maxEvaluations: 120, deadlineMs: 60000, weekly: false } });
  assert(['trade', 'do-nothing'].includes(doNothingChoice.recommendation.action) && doNothingChoice.recommendation.acceptanceAssumption === false, 'recommendation action and no acceptance assumption');
  assert(doNothingChoice.recommendation.action === 'do-nothing' || doNothingChoice.recommendation.candidateId !== 'do-nothing', 'consistent recommendation id');
  assert(full.proposed.valid === true && full.proposed.acceptanceAssumption === false, 'proposed evaluated without acceptance assumption');
  return { evaluated: full.search.evaluations, runtimeMs: full.search.runtimeMs, truncatedBound: small.search.truncationReason };
});

check('partner intelligence: every eligible franchise, measured compatibility, mutual package and unknown willingness', () => {
  const P2 = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
  const mk = (id, name, arr) => ({ rosterId: id, teamName: name, ownerId: 'u' + id, record: { wins: id === 2 ? 5 : 8, losses: id === 2 ? 7 : 4, ties: 0 }, strategySeason: 2026, plist: arr.map(a => P2(...a)), picks: [K(2027, 1, id, 3000)] });
  const mine = mk(1, 'Mine', [['cm1', 'QB1', 'QB', 27, 22, 5200], ['cm2', 'RB1', 'RB', 25, 16, 4500], ['cm3', 'RB2', 'RB', 24, 12, 3200], ['cm4', 'RB3', 'RB', 23, 10, 2600], ['cm5', 'RB4', 'RB', 22, 8, 1800], ['cm6', 'RB5', 'RB', 21, 7, 1300], ['cm7', 'WR1', 'WR', 26, 15, 4000], ['cm8', 'WR2', 'WR', 23, 9, 1800], ['cm9', 'TE1', 'TE', 26, 10, 2000]]);
  const partner = mk(2, 'Trade Partner', [['cp1', 'QBa', 'QB', 27, 21, 4800], ['cp2', 'QBb', 'QB', 24, 15, 1800], ['cp3', 'RBa', 'RB', 25, 17, 4500], ['cp4', 'WRa', 'WR', 26, 17, 4800], ['cp5', 'WRb', 'WR', 25, 15, 4000], ['cp6', 'WRc', 'WR', 23, 13, 3200], ['cp7', 'WRd', 'WR', 22, 10, 2000], ['cp8', 'WRe', 'WR', 21, 8, 1400], ['cp9', 'TEa', 'TE', 25, 13, 3000]]);
  const o = (id, letter) => ({ rosterId: id, teamName: 'Other' + letter, ownerId: 'uo' + id, record: { wins: 6 + (id % 3), losses: 6 - (id % 3), ties: 0 }, strategySeason: 2026, plist: [P2('o' + id + 'q', 'Other QB', 'QB', 27, 21, 4800), P2('o' + id + 'r1', 'Other RB1', 'RB', 25, 15, 3500), P2('o' + id + 'r2', 'Other RB2', 'RB', 24, 12, 2500), P2('o' + id + 'w1', 'Other WR1', 'WR', 25, 15, 4000), P2('o' + id + 'w2', 'Other WR2', 'WR', 24, 12, 2800), P2('o' + id + 'w3', 'Other WR3', 'WR', 23, 9, 1800), P2('o' + id + 't', 'Other TE', 'TE', 26, 11, 2400)], picks: [] });
  const vacant = { rosterId: 9, teamName: 'No Assets', ownerId: null, vacant: true, record: { wins: 0, losses: 0, ties: 0 }, plist: [], picks: [], strategySeason: 2026 };
  const teams = [mine, partner, o(3, 'A'), o(4, 'B'), vacant];
  const pi = S.partnerIntelligence({ teams, slots: SLOTS, league: LEAGUE, myRosterId: 1, options: { deadlineMs: 15000, weekly: false } });
  eq(pi.myRosterId, 1); eq(pi.summary.eligibleFranchisesEvaluated, 3, 'all eligible franchises assessed'); eq(pi.summary.excluded, 1, 'vacant/no-asset excluded'); eq(pi.excluded[0].reason, 'vacant-or-archived-franchise'); eq(pi.summary.willingnessKnown, false);
  assert(pi.partners.every(x => x.compatibility.measuredOnly === true && x.compatibility.willingness === 'unknown'), 'measured vs unknown willingness separated');
  assert(pi.partners.every(x => x.packages.every(p => p.acceptanceAssumption === false)), 'packages never assume acceptance');
  assert(pi.partners.every(x => x.compatibility.score >= 0 && x.packages.every(p => !(p.partnerUtility < -0.15))), 'no package unnecessarily damaging partner');
  const top = pi.partners.find(x => String(x.teamId) === '2');
  assert(top && top.compatibility.components.swapDirections.length === 1 && top.compatibility.components.swapDirections[0].iSend === 'RB' && top.compatibility.components.swapDirections[0].iReceive === 'WR', 'complementary swap direction identified');
  assert(top.packages.some(p => p.mutual === true && p.outcome.lineupDelta > 0 && p.partnerOutcome.lineupDelta > 0), 'mutual package improves both measured lineups: ' + JSON.stringify(top.packages.map(p => ({ m: p.mutual, u: p.objectiveUtility, pu: p.partnerUtility, l: p.outcome.lineupDelta, pl: p.partnerOutcome.lineupDelta }))));
  assert(pi.summary.withMutualPackages >= 1, 'summary counts mutual packages'); assert(pi.summary.withMeasuredComplement >= 1, 'summary counts complements');
  assert(Number.isFinite(pi.search.runtimeMs) && pi.search.evaluations <= pi.search.limits.maxPartnerEvaluations, 'partner budget reported');
  return { eligible: pi.summary.eligibleFranchisesEvaluated, mutual: pi.summary.withMutualPackages, evaluations: pi.search.evaluations };
});

check('scenario simulator: sequential hypothetical trades, illegal trade rejection, undo/reset/replay and comparison', () => {
  const raw = clone(base);
  const sig = ts => ts.map(t => ({ id: String(t.rosterId), plist: (t.plist || []).map(p => String(p.id)).sort(), picks: (t.picks || []).map(p => p._key || p.key || ('pick:' + p['season'] + '-' + p.round + '-' + p.original)).sort() }));
  const rawSig = sig(raw);
  const sc = S.createScenario({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, options: { weekly: false } });
  eq(JSON.stringify(sig(base)), JSON.stringify(rawSig), 'createScenario does not modify input');
  const s1 = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: ['player:m-te1', 'player:m-rb3'], get: ['player:p-te1'] });
  assert(s1.ok, JSON.stringify(s1.errors));
  const s2 = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 3, give: ['pick:2027-1-1'], get: ['player:r-wr1'] });
  assert(s2.ok, JSON.stringify(s2.errors));
  eq(sc.steps.length, 2); eq(JSON.stringify(sig(base)), JSON.stringify(rawSig), 'input unchanged after trades'); eq(JSON.stringify(sig(sc.baselineTeams)), JSON.stringify(rawSig), 'baseline snapshot unchanged');
  assert(sc.teams[0].plist.some(p => p.id === 'p-te1') && sc.teams[0].plist.some(p => p.id === 'r-wr1'), 'acquired players on my hypothetical roster');
  assert(!sc.teams[0].picks.some(p => p.key === 'pick:2027-1-1') && sc.teams[2].picks.some(p => p.key === 'pick:2027-1-1'), 'pick moved to partner');
  const dup = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: ['player:m-rb1', 'player:m-rb1'], get: ['player:p-qb2'] });
  assert(!dup.ok && dup.errors.some(e => e.code === 'duplicate-asset'), 'duplicate rejected'); eq(sc.steps.length, 2, 'failed step not stored');
  const unowned = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: ['player:p-wr1'], get: ['player:p-qb1'] });
  assert(!unowned.ok && unowned.errors.some(e => e.code === 'asset-not-owned-or-unknown'), 'illegal ownership rejected');
  const stale = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: ['pick:2027-1-1'], get: ['player:p-qb2'] });
  assert(!stale.ok, 'already-moved pick cannot be traded twice');
  const badPick = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: [{ season: 2027, round: 1 }], get: ['player:p-qb2'] });
  assert(!badPick.ok, 'invalid pick movement rejected');
  const ev = S.evaluateScenario(sc);
  eq(ev.steps, 2); close(ev.delta.lineupPpg, ev.current.metrics.lineupPpg - ev.baseline.metrics.lineupPpg, 1e-9, 'delta derived from metrics');
  assert(ev.lineupChanges.changedSlots.length > 0 && ev.lineupChanges.legalAfter === true, 'legal lineup changes shown');
  assert(ev.needs && Array.isArray(ev.needs.before) && Array.isArray(ev.needs.after), 'needs shown'); assert(Array.isArray(ev.unresolvedFutureDraftRights));
  assert(ev.allTeams.length === base.length - 1, 'all other teams reported');
  assert(ev.limitations.some(x => /not changed|not execute|Hypothetical/i.test(x)), 'limitations disclosed');
  // Independent sequential application matches scenario state.
  const i1 = S.applyTrade(base, { teamAId: 1, teamBId: 2, giveA: ['player:m-te1', 'player:m-rb3'], giveB: ['player:p-te1'] }, { slots: SLOTS, league: LEAGUE, weekly: false });
  const i2 = S.applyTrade(i1.teams, { teamAId: 1, teamBId: 3, giveA: ['pick:2027-1-1'], giveB: ['player:r-wr1'] }, { slots: SLOTS, league: LEAGUE, weekly: false });
  assert(i2.ok); eq(sc.teams[0].plist.map(p => p.id).sort().join(','), i2.teams[0].plist.map(p => p.id).sort().join(','), 'roster matches independent sequential application');
  eq(sc.teams[0].picks.map(p => p.key).sort().join(','), i2.teams[0].picks.map(p => p.key).sort().join(','), 'picks match independent sequential application');
  const step1Only = S.undoScenario(sc); assert(step1Only.ok); eq(sc.steps.length, 1);
  assert(sc.teams[0].plist.some(p => p.id === 'p-te1') && !sc.teams[0].plist.some(p => p.id === 'r-wr1'), 'undo removes only last trade');
  assert(sc.teams[0].picks.some(p => p.key === 'pick:2027-1-1'), 'undo restores pick');
  const redo = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 3, give: ['pick:2027-1-1'], get: ['player:r-wr1'] }); assert(redo.ok);
  const replayed = S.replayScenario({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, options: { weekly: false }, steps: sc.steps });
  eq(replayed.steps.length, 2); eq(replayed.teams[0].plist.map(p => p.id).sort().join(','), sc.teams[0].plist.map(p => p.id).sort().join(','), 'replay reproduces state');
  const scSwitch = S.replayScenario({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, options: { weekly: false }, steps: [sc.steps[0]] });
  scSwitch.label = 'One trade'; sc.label = 'Two trades';
  const cmp = S.compareScenarios([sc, scSwitch]);
  eq(cmp.length, 2); assert(cmp[0].label === 'Two trades' && cmp[1].label === 'One trade' && cmp[0].steps === 2 && cmp[1].steps === 1, 'scenario switching comparison');
  assert(typeof cmp[0].lineupPpg === 'number' && typeof cmp[0].lineupDelta === 'number' && cmp[0].needs, 'comparison metrics');
  S.resetScenario(sc); eq(sc.steps.length, 0); eq(JSON.stringify(sc.teams.map(t => t.plist.map(p => p.id).sort())), JSON.stringify(sc.baselineTeams.map(t => t.plist.map(p => p.id).sort())), 'reset restores baseline');
  const limitSc = S.createScenario({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, options: { weekly: false } });
  limitSc.steps = new Array(24).fill({}); const over = S.applyScenarioTrade(limitSc, { give: ['player:m-te1'], get: ['player:p-te1'] });
  assert(!over.ok && over.errors.some(e => e.code === 'scenario-step-limit'), '24-step bound enforced');
  return { changedSlots: ev.lineupChanges.changedSlots.length, delta: ev.delta.lineupPpg, compared: cmp.length };
});

check('unified player evidence: descriptive contract, missingness and HTML escaping', () => {
  const ev = S.playerEvidence({ id: 'ev1', name: 'Test <WR>', pos: 'WR', age: 25, value: 4200, ppg: 14, healthyPpg: 13.5, vorp: 22, currentSeason: 2026,
    seasonHistory: { 2024: { ppg: 12, gp: 15, points: 180, posRank: 22 }, 2025: { ppg: 13.2, gp: 16, points: 211, posRank: 18 }, 2026: { ppg: 14, gp: 12, points: 168, posRank: 10 } } },
    { currentSeason: 2026, trendSeries: [{ date: '2026-11-01', value: 3600 }, { date: '2026-11-20', value: 4200 }], weeklyPoints: [20, 4, 15, 8, 18, 6], starterThreshold: 12, tradeStats: { count: 8, windowDays: 30 }, comparables: [{ name: 'Peer A', age: 25, value: 4000 }], acquisition: { consideration: 3000, date: '2025-05-01' } });
  eq(ev.schemaVersion, 'vault-player-evidence-v1'); eq(ev.marketValue.value, 4200); eq(ev.marketValue.status, 'known');
  close(ev.historicalMarket.windows[30].pct, 16.6667, 1e-3, '30d trend');
  eq(ev.production.actual.season, 2025, 'current season excluded from completed-season actual'); eq(ev.production.actual.currentSeasonIncluded, false);
  eq(ev.production.starterQualityWeeks, 3, 'weeks >= threshold'); eq(ev.production.weekly.sd, 6.71); eq(ev.production.replacementAdjusted.value, 22);
  eq(ev.observedTradeActivity.status, 'known'); eq(ev.observedTradeActivity.count, 8); eq(ev.observedTradeActivity.liquidity, 'active-observed-activity');
  eq(ev.performanceVsAcquisition.status, 'known'); close(ev.performanceVsAcquisition.pctChange, 40, 1e-9, 'market mark vs acquisition consideration');
  eq(ev.comparables.status, 'known'); eq(ev.comparables.peers.length, 1); eq(ev.positionalScarcity.positionalRank, 18);
  const html = S.renderPlayerEvidenceHtml(ev);
  assert(html.includes('data-player-evidence="1"') && !html.includes('<WR>') && !html.includes('undefined') && !html.includes('NaN'), 'HTML safe with no undefined/NaN');
  const miss = S.playerEvidence({ name: 'Ghost', pos: 'RB' }, {});
  eq(miss.marketValue.status, 'missing'); eq(miss.marketValue.value, null); eq(miss.production.actual.status, 'unavailable'); eq(miss.historicalMarket.status, 'unavailable'); eq(miss.observedTradeActivity.status, 'unavailable'); eq(miss.comparables.status, 'unavailable'); eq(miss.performanceVsAcquisition.status, 'unavailable'); assert(miss.limitations.length >= 4, 'missingness disclosed');
  const noZero = S.playerEvidence({ name: 'No Value', pos: 'WR', value: 0 }, {});
  eq(noZero.marketValue.status, 'missing'); eq(noZero.marketValue.value, null, 'zero value not silently substituted');
  const trend = S.trendFromSeries([{ date: '2026-10-01', value: 100 }, { date: '2026-11-20', value: 120 }]);
  close(trend.windows[90].pct, 20, 1e-9); eq(trend.windows[30].status, 'insufficient-observations'); assert(trend.basis.includes('descriptive') && trend.basis.includes('not a forecast'), 'descriptive basis');
  assert(typeof S.playerEvidenceSummary(ev) === 'string' && S.playerEvidenceSummary(ev).length > 10, 'summary line');
});

check('draft intelligence: independent weighted aggregation, missing dimensions and unresolved rights', () => {
  const books = [2021, 2022, 2023, 2024, 2025].map(y => require(path.join(ROOT, 'data/rookie-production/' + y + '.json')));
  const filter = { size: 10, qb: 1, ppr: 0.5, tep: 0 };
  const d = S.draftIntelligence({ books, filter, season: 2026, picks: [K(2027, 1, 1, 3200), { season: 2027, round: 2, original: 1, value: null }] });
  const rawRows = books.flatMap(b => b.results).filter(r => r.size === 10 && r.qb === 1 && r.ppr === 0.5 && r.tep === 0);
  const selSum = rawRows.reduce((n, r) => n + r.selections, 0), covSum = rawRows.reduce((n, r) => n + r.covered, 0);
  eq(d.production.totals.selections, selSum, 'selections match raw independent sum'); eq(d.production.totals.covered, covSum, 'covered match raw independent sum');
  eq(d.production.totals.sourceRows, books.reduce((n, b) => n + b.results.length, 0), 'source rows'); eq(d.production.rounds.length, 4, 'four draft rounds');
  for (const r of d.production.rounds) {
    close(r.coverageRate, r.selections ? r.covered / r.selections : null, 1e-4, 'round coverage rate');
    const rr = rawRows.filter(x => x.round === r.round);
    const num = rr.reduce((n, x) => n + (x.ppg != null ? x.ppg * x.covered : 0), 0), den = rr.reduce((n, x) => n + (x.covered || 0), 0);
    close(r.weightedPpg, num / den, 0.011, 'weighted PPG round ' + r.round);
  }
  eq(d.production.missingness.position.status, 'unavailable-in-source'); eq(d.production.missingness.slot.status, 'unavailable-in-source');
  assert(d.production.rounds[0].classes.some(c => c.year === 2025), '2025 class present');
  eq(d.concentration.pickCount, 2); eq(d.concentration.valuedCount, 1); eq(d.concentration.unpricedCount, 1); eq(d.concentration.firsts, 1); eq(d.concentration.knownValue, 3200);
  eq(d.unresolvedRights.totalPicks, 2); eq(d.unresolvedRights.unresolvedCount, 1, 'unpriced pick counts unresolved; priced pick with opportunity is valued'); eq(d.unresolvedRights.unpricedCount, 1); assert(d.unresolvedRights.rows.some(r => r.key === 'pick:2027-1-1' && r.valueKnown === true && r.unresolved === false), 'priced 2027 first has known opportunity');
  assert(d.unresolvedRights.rows.some(r => r.key === 'pick:2027-2-1' && r.valueKnown === false && r.value === null), 'unpriced pick remains unknown');
  assert(d.unsupported.some(u => /position/i.test(u.question) && u.status === 'unavailable-in-current-public-data'), 'unsupported questions explicit');
  assert(d.supported.some(x => /Rookie production/i.test(x.question) && x.status === 'supported-descriptive'), 'supported question descriptive');
  const noFormat = S.rookieProductionAnalysis(books, { size: 99, qb: 9 }); eq(noFormat.matched, false); eq(noFormat.totals.selections, 0); assert(noFormat.limitations.length > 0, 'filtered-out limitation');
  const teamPicks = S.draftCapitalConcentration([K(2027, 1, 1, 3200), K(2027, 1, 2, 3200), { season: 2028, round: 2, original: 1, value: null }]);
  eq(teamPicks.pickCount, 3); eq(teamPicks.firsts, 2); close(teamPicks.topTwoShare, 1, 1e-9); close(teamPicks.hhi, 0.5, 1e-9); eq(teamPicks.unpricedCount, 1);
  return { selections: selSum, rounds: d.production.rounds.length, unresolved: d.unresolvedRights.unresolvedCount };
});

check('manager effectiveness: real scorecard wrap, contribution bridge, no composite grade or FAIR-as-zero', () => {
  const state = { teams: [{ rosterId: 1, teamName: 'Mine', draftReport: [{ season: 2025, round: 1, covered: 3, starts: 2, points: 24.5 }], waiverMoves: [{ type: 'add', playerId: 'x', faab: 12 }, { type: 'drop', playerId: 'y' }] }], allGraded: [],
    managerPortfolio: new Map([['1', { weeks: 6, head: 0.9, median: 0.7, points: 330, byTrade: { t1: { weeks: 4, head: 1.5, median: 0.8, points: 310, exactWeeks: 4 }, t2: { weeks: 2, head: -0.5, median: -0.2, points: 20, exactWeeks: 2 } } }]]), managerPlayoffPortfolio: new Map() };
  const ev = S.managerEffectiveness(state, '1', {});
  eq(ev.noCompositeGrade, true); eq(ev.compositeGrade, null); assert(!('grade' in ev) || ev.grade == null, 'no composite grade');
  eq(ev.accounting.completeLifetime.status, 'unavailable', 'complete lifetime not inferred'); eq(ev.accounting.observedPeriod.status, 'separate');
  const b = ev.decisionVsOutcome.bridge; eq(b.positiveTrades, 1); eq(b.negativeTrades, 1); close(b.positiveContributionSum, 2.3, 1e-9); close(b.negativeContributionSum, -0.7, 1e-9); close(b.netAllocatedSum, 1.6, 1e-9);
  close(b.portfolioReportedNet, 1.6, 1e-9); close(b.reconciliationDifference, 0, 1e-9, 'positive and negative contributions reconcile to portfolio'); eq(b.standaloneReversalSumNotUsed, null, 'standalone reversals never summed');
  assert(ev.decisionVsOutcome.decisions && ev.decisionVsOutcome.outcomes && ev.decisionVsOutcome.bridge, 'decision and outcome separated');
  eq(ev.draft.status, 'descriptive'); eq(ev.draft.decisionQualityStatus, 'not-established'); eq(ev.draft.selectionsWithReport, 1);
  eq(ev.waivers.status, 'scorecard-section-only'); eq(ev.waivers.normalChurnPenalized, false); eq(ev.waivers.productionDuringOwnership.status, 'unavailable');
  const wa = S.managerEffectiveness(state, '1', { waiverActivity: [{ roster_ids: [1], settings: {}, adds: { wa1: 1 }, drops: {} }, { roster_ids: [1], settings: { waiver_bid: 20 }, adds: { wa2: 1 }, drops: { wa1: 1 } }] });
  eq(wa.waivers.status, 'descriptive'); eq(wa.waivers.transactions, 2); eq(wa.waivers.recordedFaabBids, 20, 'only recorded bid counted'); eq(wa.waivers.faabBidFieldTransactions, 1); eq(wa.waivers.recordedFaabEfficiency.status, 'descriptive'); eq(wa.waivers.recordedFaabEfficiency.transactionsWithMissingBid, 1, 'missing bid not treated as zero'); eq(wa.waivers.normalChurnPenalized, false); eq(wa.waivers.churn.note.includes('not penalized'), true);
  const html = S.renderManagerEffectivenessHtml(wa); assert(/no composite grade|no arbitrary composite/i.test(html), 'no-grade language rendered'); assert(!html.includes('NaN') && !html.includes('undefined'), 'clean HTML');
  const unavail = S.managerEffectiveness({ teams: [] }, '1', { DynastyIntelligence: null }); eq(unavail.noCompositeGrade, true); eq(unavail.compositeGrade, null);
  return { net: b.netAllocatedSum, reconciliation: b.reconciliationDifference, standaloneNotSummed: b.standaloneReversalSumNotUsed };
});

check('league transitions: vacancy, replacement, roster-ID change, expansion and history preservation', () => {
  const raw = clone(base); const before = S.transitionPlan({ teams: base, slots: SLOTS, league: LEAGUE, transition: { vacantRosterIds: [2], managerReplacements: [{ rosterId: 3, ownerId: 'new-owner-3', effectiveDate: '2026-02-01' }], rosterIdChanges: [{ fromRosterId: 1, toRosterId: 11 }] } });
  assert(before.ok, JSON.stringify(before.errors)); eq(JSON.stringify(base), JSON.stringify(raw), 'transition input unmodified');
  const t11 = before.teams.find(t => String(t.rosterId) === '11'); assert(t11 && t11.formerRosterIds.includes('1') && String(t11.franchiseId) === '1', 'roster ID change keeps franchise and former ID'); eq(t11.plist.length, base[0].plist.length, 'players follow roster ID'); eq(t11.picks.length, base[0].picks.length, 'picks follow roster ID');
  eq(t11.picks[0].original, '1', 'historical pick origin not silently remapped'); assert(before.warnings.some(w => /pick original/i.test(w)), 'origin preservation warning');
  eq(JSON.stringify(t11.record), JSON.stringify(base[0].record), 'historical record preserved');
  const tv = before.teams.find(t => String(t.rosterId) === '2'); eq(tv.vacant, true); eq(tv.ownerId, null); eq(tv.priorOwnerId, 'u2'); eq(tv.plist.length, base[1].plist.length, 'vacant roster assets retained');
  const tr = before.teams.find(t => String(t.rosterId) === '3'); eq(tr.ownerId, 'new-owner-3');
  assert(before.continuity.some(c => c.type === 'vacancy') && before.continuity.some(c => c.type === 'manager-replacement') && before.continuity.some(c => c.type === 'roster-id-change'), 'continuity records');
  eq(before.validation.historyPreserved, true, 'history preserved');
  const collision = S.transitionPlan({ teams: base, slots: SLOTS, league: LEAGUE, transition: { rosterIdChanges: [{ fromRosterId: 1, toRosterId: 2 }] } });
  assert(!collision.ok && collision.errors.some(e => e.code === 'roster-id-collision'), 'roster-ID collision rejected');
  const missingOwner = S.transitionPlan({ teams: base, slots: SLOTS, league: LEAGUE, transition: { managerReplacements: [{ rosterId: 3 }] } });
  assert(!missingOwner.ok && missingOwner.errors.some(e => e.code === 'manager-replacement-owner-missing'), 'missing replacement ownership not inferred');
  const genericVacant = S.transitionPlan({ teams: base, slots: SLOTS, league: LEAGUE, transition: { vacant: true } });
  assert(!genericVacant.ok && genericVacant.structurallyValid === true && genericVacant.status === 'rules-incomplete' && genericVacant.requiresRules.some(r => r.rule === 'vacant-roster-ids'), 'generic vacancy flag asks for explicit IDs and is not ready');
  const exp = S.transitionPlan({ teams: base, slots: SLOTS, league: LEAGUE, transition: { expansion: [{ rosterId: 6, teamName: 'Expansion Six', ownerId: 'u6', plist: [P('e1', 'Expansion QB', 'QB', 25, 12, 1500)], picks: [] }] } });
  assert(exp.ok && exp.afterTeamCount === base.length + 1 && exp.teams.some(t => String(t.rosterId) === '6'), 'explicit expansion franchise added');
  const expCount = S.transitionPlan({ teams: base, slots: SLOTS, league: LEAGUE, transition: { expansion: { addTeams: 2 } } });
  assert(!expCount.ok && expCount.structurallyValid === true && expCount.status === 'rules-incomplete' && expCount.afterTeamCount === base.length && expCount.requiresRules.some(r => r.rule === 'expansion-franchise-definition') && expCount.unresolvedExpansion.length === 1, 'count-only expansion invents no franchises and is not ready');
  return { teamCount: before.afterTeamCount, continuity: before.continuity.length };
});

check('contraction and dispersal: explicit assignments, auction budgets, pick treatment and unresolved rights', () => {
  const txTeams = makeLeague();
  txTeams[3].picks.push(K(2028, 2, 3, 900));
  const raw = clone(txTeams);
  const transition = { contraction: { dissolveRosterIds: [3], toTeams: 4 }, dispersal: { method: 'auction', budgets: { 1: 200, 2: 200, 4: 200 }, assignments: [
    { assetKey: 'player:r-rb1', toRosterId: 1, price: 120 }, { assetKey: 'player:r-wr1', toRosterId: 2, price: 80 }, { assetKey: 'pick:2027-1-3', toRosterId: 4, price: 30 }
  ] }, pickTreatment: { mode: 'void', pickKeys: ['pick:2027-1-3'] } };
  const res = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition });
  eq(JSON.stringify(txTeams), JSON.stringify(raw), 'contraction input unmodified');
  assert(res.structurallyValid === true && res.status === 'assignments-incomplete' && res.readyForHypotheticalExecution === false && res.errors.length === 0, 'partial explicit dispersal is structurally valid, assignments incomplete, not ready: ' + JSON.stringify(res.errors));
  eq(res.afterTeamCount, 4, 'dissolved team removed'); assert(!res.teams.some(t => String(t.rosterId) === '3'), 'dissolved franchise absent from active teams');
  assert(res.teams.find(t => String(t.rosterId) === '1').plist.some(p => p.id === 'r-rb1'), 'assignment to team 1'); assert(res.teams.find(t => String(t.rosterId) === '2').plist.some(p => p.id === 'r-wr1'), 'assignment to team 2');
  eq(res.explicitAssignments.length, 3);
  eq(res.dispersal.assignments.length, 3); eq(res.dispersal.budgetsUsed['1'], 120); eq(res.dispersal.budgetsUsed['2'], 80); eq(res.dispersal.budgetsUsed['4'], 30);
  assert(res.explicitAssignments.some(a => a.assetKey === 'pick:2027-1-3' && String(a.toRosterId) === '4'), 'assigned dissolved pick recorded as moved to active team');
  assert(res.pickActions.some(a => a.action === 'explicit-void' && a.pickKey === 'pick:2027-1-3'), 'explicit void only when rule supplied');
  assert(!res.teams.find(t => String(t.rosterId) === '4').picks.some(p => p.key === 'pick:2027-1-3'), 'voided pick removed from owner');
  eq(res.unresolvedAssets.filter(a => a.type === 'player').length, 8, 'unassigned players listed, not dropped'); eq(res.unresolvedAssets.filter(a => a.type === 'pick').length, 4, 'unassigned picks remain rights');
  assert(res.unresolvedFuturePickRights.some(r => r.originalFranchise === '3' && String(r.currentOwnerRosterId) === '4' && r.pickKey === 'pick:2028-2-3'), 'future pick of dissolved origin flagged unresolved, not zeroed');
  assert(res.warnings.some(w => /origin label/i.test(w)), 'unresolved pick-right warning');
  eq(res.inactiveFranchises.length, 1); eq(res.inactiveFranchises[0].historyPreserved, true); eq(res.validation.historyPreserved, true); eq(res.validation.assetCounts.conserved, true, 'all dissolved players accounted for');
  const moved = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { contraction: transition.contraction, dispersal: transition.dispersal } });
  assert(moved.structurallyValid === true && moved.status === 'rules-incomplete' && moved.requiresRules.some(r => r.rule === 'future-pick-right-treatment') && moved.readyForHypotheticalExecution === false && moved.teams.find(t => String(t.rosterId) === '4').picks.some(p => p.key === 'pick:2027-1-3'), 'assigned dissolved pick physically moved when not voided; unresolved future right rule and assets keep it incomplete');
  const dup = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { ...transition, dispersal: { ...transition.dispersal, assignments: [...transition.dispersal.assignments, { assetKey: 'player:r-rb1', toRosterId: 2, price: 10 }] } } });
  assert(!dup.ok && dup.errors.some(e => e.code === 'dispersal-duplicate-asset'), 'duplicate disbursement rejected');
  const over = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { ...transition, dispersal: { ...transition.dispersal, assignments: [{ assetKey: 'player:r-rb1', toRosterId: 1, price: 250 }] } } });
  assert(!over.ok && over.errors.some(e => e.code === 'dispersal-budget-exceeded'), 'auction budget enforced');
  const noMethod = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { contraction: { dissolveRosterIds: [3] } } });
  assert(!noMethod.ok && noMethod.status === 'rules-incomplete' && noMethod.requiresRules.some(r => r.rule === 'dispersal-method') && noMethod.unresolvedAssets.length > 0, 'no inferred dispersal allocation and not ready');
  const countOnly = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { contraction: { toTeams: 4 } } });
  assert(!countOnly.ok && countOnly.status === 'rules-incomplete' && countOnly.afterTeamCount === 5 && countOnly.requiresRules.some(r => r.rule === 'contraction-dissolved-franchises'), 'contraction count alone does not invent dissolved clubs and is not ready');
  const rookie = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { rookieDraftBeforeDispersal: [{ pickKey: 'pick:2027-1-1', player: { id: 'rook1', name: 'Rookie One', pos: 'RB', age: 21, value: 2500, ppg: 6 } }], contraction: { dissolveRosterIds: [3] }, dispersal: { assignments: [] } } });
  assert(rookie.structurallyValid === true && rookie.status === 'rules-incomplete' && rookie.readyForHypotheticalExecution === false && rookie.requiresRules.some(r => r.rule === 'future-pick-right-treatment') && rookie.appliedRookieSelections.length === 1 && rookie.teams.find(t => String(t.rosterId) === '1').plist.some(p => p.id === 'rook1'), 'rookie draft before dispersal applied; unresolved future right rule and empty dispersal keep it incomplete');
  assert(!rookie.teams.find(t => String(t.rosterId) === '1').picks.some(p => p.key === 'pick:2027-1-1'), 'rookie selection consumed pick');
  const badRookie = S.transitionPlan({ teams: txTeams, slots: SLOTS, league: LEAGUE, transition: { rookieDraftBeforeDispersal: [{ pickKey: 'pick:2027-4-9', player: { id: 'r', name: 'R', pos: 'WR' } }] } });
  assert(!badRookie.ok && badRookie.errors.some(e => e.code === 'rookie-draft-pick-not-found'), 'missing rookie pick rejected');
  const board = S.dispersalBoard({ rosterIds: ['1', '2', '3'], rounds: 2, style: 'snake' });
  assert(board.ok && board.slots.length === 6 && board.slots[3].rosterId === '3' && board.slots[4].rosterId === '2', 'snake dispersal board');
  assert(!S.dispersalBoard({ rosterIds: ['1', '1'] }).ok, 'duplicate board participants rejected');
  return { unresolvedAssets: res.unresolvedAssets.length, unresolvedPickRights: res.unresolvedFuturePickRights.length, conserved: res.validation.assetCounts.conserved };
});

check('League of Gold stored chain verification and Skat Pack portfolio independent recomputation', () => {
  const receipt = require(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'));
  const val = S.validateGoldReceipt(receipt);
  assert(val.passed === true, 'Gold chain receipt validates: ' + JSON.stringify(Object.entries(val.checks).filter(([, v]) => !v)));
  assert(val.checks.startupGoff && val.checks.rookieAllen && val.checks.startupGainwell && val.checks.trade1GoffAllenForRice && val.checks.trade2RiceGainwellForCharbonnetAndPicks, 'five benchmark chain facts');
  assert(val.checks.separateEarlierCharbonnetSpell && val.chain.earlierCharbonnetSpell.dispositionDate === '2026-04-13' && val.chain.laterCharbonnetSpell.acquisitionDate === '2026-12-06' && val.chain.laterCharbonnetSpell.status === 'open', 'earlier Charbonnet spell preserved separately');
  eq(val.chain.counts.assets, 5); eq(val.chain.counts.spells, 12); eq(val.chain.counts.components, 4); eq(val.chain.counts.trades, 3);
  const sp = S.evaluateSkatPackPortfolio(receipt);
  eq(sp.chain.passed, true); assert(sp.source.includes('zero new API requests'), 'no new requests');
  const trades = receipt.skatPack.allTrades; const allocated = trades.filter(t => Number.isFinite(t.eventual?.allocatedRegularWins));
  const manualTotal = allocated.reduce((n, t) => n + t.eventual.allocatedRegularWins, 0);
  close(sp.portfolio.allocatedNetRegularWinsAllTrades, manualTotal, 1e-4, 'allocated total independently summed'); eq(sp.portfolio.tradeCount, trades.length); eq(sp.portfolio.allocatedTradeCount, allocated.length);
  const jtTrade = trades.find(t => String(t.transactionId) === '1394925696073072640'); const manualJt = jtTrade ? jtTrade.eventual.allocatedRegularWins : null;
  close(sp.portfolio.jtNicoJointAllocatedRegularWins, manualJt, 1e-4, 'JT/Nico allocated share'); close(sp.portfolio.nonJtAllocatedNetRegularWins, manualTotal - manualJt, 1e-4, 'other trades sum kept separately');
  assert(sp.portfolio.offsettingTrades.length >= 1 && sp.portfolio.offsettingTrades.every(t => t.allocatedRegularWins < 0), 'offsetting negative trades listed'); assert(sp.portfolio.offsettingTrades.every(t => String(t.transactionId) !== '1394925696073072640'), 'JT/Nico excluded from offsetting list');
  if (sp.portfolio.reportedPortfolio && Number.isFinite(sp.portfolio.reportedPortfolio.totalWins)) close(sp.portfolio.reconciliation, manualTotal - sp.portfolio.reportedPortfolio.totalWins, 1e-4, 'portfolio reconciliation');
  const jt = receipt.jtNicoTrade; const wr = jt.weekly;
  const headChanged = wr.filter(w => w.directReversal?.headOutcomeChanged).length, medianChanged = wr.filter(w => w.directReversal?.medianOutcomeChanged).length;
  const changed = wr.filter(w => w.directReversal?.headOutcomeChanged || w.directReversal?.medianOutcomeChanged);
  const directWins = changed.reduce((n, w) => n + (w.directReversal.totalWinChange || 0), 0);
  eq(sp.jtNico.directReversal.computedHeadChangedWeeks, headChanged, 'head changed weeks independent count'); eq(sp.jtNico.directReversal.computedMedianChangedWeeks, medianChanged, 'median changed weeks independent count');
  eq(sp.jtNico.directReversal.computedChangedWeeks, changed.length, 'total changed weeks independent count'); close(sp.jtNico.directReversal.totalWins, directWins, 1e-6, 'direct reversal total wins'); eq(sp.jtNico.directReversal.totalWins, jt.directReversalEstimate.totalWins, 'matches receipt direct reversal');
  close(sp.jtNico.jointAllocation.totalAllocatedWinEquivalents, jt.jointAllocationEstimate.totalAllocatedWinEquivalents, 1e-6, 'joint allocation kept separate');
  assert(sp.jtNico.directReversal.totalWins !== sp.jtNico.jointAllocation.totalAllocatedWinEquivalents, 'direct and joint measures are distinct');
  eq(sp.jtNico.weeklyCompetitiveContribution.weeks, 14); eq(sp.jtNico.weeklyCompetitiveContribution.changedOutcomeWeeks, changed.length);
  assert(sp.jtNico.weeklyCompetitiveContribution.changedWeeks.every(w => w.allocatedTotalWins == null || Number.isFinite(w.allocatedTotalWins)), 'weekly rows keep both measures');
  eq(sp.contemporaneousFit.status, 'partial-unavailable-for-full-roster-needs'); eq(sp.contemporaneousFit.futureInfoExcluded, true); assert(sp.contemporaneousFit.unavailable.includes('dated pre-trade rosters'), 'full contemporaneous fit limitation explicit');
  assert(sp.marketValueSacrifice.totalAtTradeMarkSacrifice > 0 && sp.marketValueSacrifice.jtNicoSacrifice > 0, 'market-mark sacrifice reported separately'); assert(sp.marketValueSacrifice.note.includes('not a realized cash loss'), 'mark vs realized distinction');
  eq(S.validateGoldReceipt(null).passed, false); const empty = S.evaluateSkatPackPortfolio({}); eq(empty.portfolio.allocatedNetRegularWinsAllTrades, 0); eq(empty.chain.passed, false);
  return { allocatedNet: sp.portfolio.allocatedNetRegularWinsAllTrades, jtAllocated: sp.portfolio.jtNicoJointAllocatedRegularWins, jtDirectChangedGames: changed.length, jtDirectWins: directWins, offsettingCount: sp.portfolio.offsettingTrades.length };
});

check('probability research: audit stays offline; deterministic outlook publishes no new percentages', () => {
  const pr = S.probabilityResearch();
  assert(pr.status === 'new-probability-publication-offline' && pr.publishedNewPercentages === false, 'new probability publication offline'); assert(pr.audit && Array.isArray(pr.audit.findings) && pr.audit.findings.length >= 3, 'audit findings');
  assert(pr.decision.includes('deterministic'), 'deterministic decision'); assert(pr.requirementsBeforePromotion.length >= 3, 'promotion requirements');
  const teams = [1, 2, 3, 4].map(i => ({ rosterId: i, teamName: 'T' + i, record: { wins: 8 - i, losses: i, ties: 0, fpts: 1500 - i * 30 }, opt: 100 + i }));
  const weeks = [{ week: 15, pairs: [[1, 2], [3, 4]] }, { week: 16, pairs: [[1, 3], [2, 4]] }, { week: 17, pairs: [[1, 4], [2, 3]] }];
  const a = S.deterministicOutlook(teams, { settings: {} }, weeks, { seed: 7 }); const b = S.deterministicOutlook(teams, { settings: {} }, weeks, { seed: 7 });
  eq(a.status, 'deterministic'); eq(a.sigmaPct, 0); eq(a.trials, 1); eq(a.rows.length, 4); eq(JSON.stringify(a.rows), JSON.stringify(b.rows), 'seeded deterministic repetition');
  assert(a.note.includes('not a probability'), 'not probability disclosed'); assert(!a.rows.some(r => 'championshipOdds' in r || 'playoffOdds' in r), 'no odds fields');
  return { rows: a.rows.length, probabilitiesPublished: pr.publishedNewPercentages };
});

check('property: optimizer results never mutate source teams and always bound search', () => {
  for (const objective of Object.keys(S.OBJECTIVES)) {
    const raw = clone(base);
    const opt = S.optimizeTrades({ teams: base, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective, options: { maxEvaluations: 12, deadlineMs: 30000, weekly: false } });
    eq(JSON.stringify(base), JSON.stringify(raw), 'source teams unchanged for ' + objective);
    assert(opt.search.evaluations <= 12 && opt.search.runtimeMs >= 0 && Number.isFinite(opt.search.runtimeMs), 'bounded search for ' + objective);
    assert(opt.recommendation.acceptanceAssumption === false && opt.alternatives.every(a => a.acceptanceAssumption === false), 'no acceptance assumption for ' + objective);
    assert(opt.search.truncated === true || opt.search.evaluations <= 12, 'truncation reported for ' + objective);
    if (opt.recommendation.action === 'trade') {
      const hit = opt.alternatives.find(a => a.id === opt.recommendation.candidateId) || Object.values(opt.categories).find(c => c && c.id === opt.recommendation.candidateId);
      assert(hit && hit.valid === true, 'recommended candidate exists and valid for ' + objective);
      assert(hit.partner && hit.partner.measuredBenefit != null && Array.isArray(hit.partner.benefitComponents) && Array.isArray(hit.partner.costComponents), 'partner measured benefit and cost disclosed for ' + objective);
      if (hit.partner.damagesPartner) assert(hit.partner.classification === 'damages-partner-measured-outcomes', 'partner cost flagged when present for ' + objective);
    }
  }
});

let failed = 0;
for (const r of results) { if (!r.ok) { failed++; console.error('FAIL ' + r.name + '\n' + r.error); } else console.log('ok   ' + r.name + (r.detail ? ' ' + JSON.stringify(r.detail) : '')); }
const summary = { passed: results.filter(r => r.ok).length, failed, total: results.length };
console.log(JSON.stringify(summary));
if (process.argv.includes('--json')) { const dir = path.join(ROOT, 'docs/audit/vault45'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'strategy-engine-check.json'), JSON.stringify({ date: '2026-12-25', summary, results }, null, 2)); }
process.exit(failed ? 1 : 0);
