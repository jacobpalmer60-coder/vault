#!/usr/bin/env node
'use strict';
/* Vault 4.6 reliability guardrails: league transitions and historical/research honesty.
   Deterministic Node checks, no network. Adds focused coverage beyond check-vault45-validation.js
   and check-vault451-strategy.js, and re-runs the existing historical research checks.
   Run: node scripts/check-vault46-guardrails.js
   Writes docs/audit/vault46/guardrails.json. */
const fs = require('fs'), path = require('path'), cp = require('child_process'), { performance } = require('perf_hooks');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });

let passed = 0, failed = 0; const failures = [], tests = [];
function ok(cond, msg) { if (cond) { passed++; return true; } failed++; failures.push(msg); return false; }
function eq(actual, expected, msg) { return ok(Object.is(actual, expected), `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`); }
function check(name, fn) {
  const start = passed + failed, startFail = failed; let detail = null;
  try { detail = fn(); } catch (e) { ok(false, `${name} threw: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`); }
  tests.push({ name, assertions: passed + failed - start, failed: failed - startFail, detail: detail === undefined ? null : detail });
  console.log(`${failed === startFail ? 'PASS' : 'FAIL'} ${name} (${passed + failed - start} assertions)`);
}
const SLOTS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
const LEAGUE = { season: 2026, roster_positions: SLOTS.concat(Array(8).fill('BN')) };
const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, ...(value != null ? { value } : {}), ktcRound: round, ktcTier: 'mid' });
const clone = x => JSON.parse(JSON.stringify(x));
/* Six-team fixture. Team 6 has one unpriced player (unknown value) and one pick with
   missing value; team 5 has one pick with missing value. Missing values must stay
   unknown (null / valueKnown:false), never become zero. */
function makeFixture() {
  const teams = [1, 2, 3, 4, 5, 6].map(t => ({
    rosterId: t, teamName: 'T' + t, ownerId: 'u' + t,
    record: { wins: 8 - t, losses: t, ties: 0, fpts: 1400 - t * 10, fptsAgainst: 1300 },
    history: { titles: 0, seasons: 1, label: 'hist-' + t },
    plist: [P('p' + t + '-qb', 'QB' + t, 'QB', 27, 20, 4000), P('p' + t + '-rb', 'RB' + t, 'RB', 25, 14, 3000), P('p' + t + '-wr', 'WR' + t, 'WR', 24, 13, 3200), P('p' + t + '-te', 'TE' + t, 'TE', 26, 9, 1500)],
    picks: [K(2027, 1, t, 2500), K(2028, 1, t, 2200)]
  }));
  teams[5].plist[0].value = null; teams[5].plist[0].valueKnown = false;
  delete teams[5].picks[1].value; delete teams[4].picks[1].value;
  return { teams, slots: SLOTS, league: LEAGUE };
}
function partialAssignments(teams, dissolvedIds = [5, 6]) {
  const asg = [];
  for (const t of teams.filter(x => dissolvedIds.includes(x.rosterId))) for (const p of t.plist.slice(0, 2)) asg.push({ assetKey: 'player:' + p.id, toRosterId: (p.id.charCodeAt(1) % 4) + 1 });
  return asg;
}
function deepFreeze(o) { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; }
const codes = r => (r.errors || []).map(e => e.code);
const reqRules = r => (r.requiresRules || []).map(x => x.rule);
const validTransition = (fx = makeFixture(), extra = {}) => S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: partialAssignments(fx.teams) }, ...extra } });

/* ---------- 1. Dispersal board ---------- */
check('dispersalBoard validates participants, rounds and preserves explicit-only meaning', () => {
  const empty = S.dispersalBoard({ rosterIds: [], rounds: 4 });
  ok(empty.ok === false && empty.slots.length === 0, 'empty board rejected');
  const dup = S.dispersalBoard({ rosterIds: ['1', '1'], rounds: 2 });
  ok(dup.ok === false && /unique/i.test(dup.error || ''), 'duplicate participants rejected');
  const tooMany = S.dispersalBoard({ rosterIds: ['1', '2'], rounds: 21 });
  ok(tooMany.ok === false && /20/.test(tooMany.error || ''), 'rounds bounded to 20');
  const snake = S.dispersalBoard({ rosterIds: ['1', '2'], rounds: 2, style: 'snake' });
  const linear = S.dispersalBoard({ rosterIds: ['1', '2'], rounds: 2, style: 'linear' });
  eq(snake.slots.map(s => s.rosterId).join(','), '1,2,2,1', 'snake order 1,2,2,1');
  eq(linear.slots.map(s => s.rosterId).join(','), '1,2,1,2', 'linear order 1,2,1,2');
  eq(snake.slots.length, 4, 'board slot count');
  ok(/no preference or prospect value is inferred/i.test(snake.note || ''), 'board note disclaims inferred preferences/values');
  return { snake: snake.slots.map(s => s.rosterId), linear: linear.slots.map(s => s.rosterId), errors: [empty.error, dup.error, tooMany.error] };
});

/* ---------- 2. Missing/invalid transition rules are reported, never guessed ---------- */
const missingRuleObservations = {};
check('missing transition rules report requiresRules and do not invent teams, owners or allocations', () => {
  const fx1 = makeFixture(), raw1 = JSON.stringify(fx1.teams);
  const countOnly = S.transitionPlan({ teams: fx1.teams, slots: fx1.slots, league: fx1.league, transition: { contraction: { toTeams: 4 } } });
  ok(reqRules(countOnly).includes('contraction-dissolved-franchises'), 'count-only contraction requires dissolve rules');
  eq(countOnly.afterTeamCount, 6, 'count-only contraction removes no teams');
  eq(JSON.stringify(fx1.teams), raw1, 'count-only contraction leaves input unchanged');
  eq(countOnly.unresolvedAssets.length, 0, 'count-only contraction invents no unresolved assets');
  missingRuleObservations.countOnlyContraction = { ok: countOnly.ok, requiresRules: reqRules(countOnly) };

  const fx2 = makeFixture(), raw2 = JSON.stringify(fx2.teams);
  const noDispersal = S.transitionPlan({ teams: fx2.teams, slots: fx2.slots, league: fx2.league, transition: { dissolveRosterIds: [5, 6] } });
  ok(reqRules(noDispersal).includes('dispersal-method'), 'dissolution without dispersal rules requires a method');
  eq(noDispersal.afterTeamCount, 4, 'dissolution still removes the explicit dissolved teams');
  eq(noDispersal.unresolvedAssets.length, 12, 'all 12 dissolved assets listed unresolved');
  eq(new Set(noDispersal.unresolvedAssets.map(a => a.assetKey)).size, 12, 'unresolved assets listed exactly once');
  ok(noDispersal.unresolvedAssets.every(a => a.status === 'unresolved-after-dispersal' && a.requiresRule === 'dispersal-assignment'), 'unresolved rows carry status and required rule');
  const unpricedPlayer = noDispersal.unresolvedAssets.find(a => a.assetKey === 'player:p6-qb');
  ok(!!unpricedPlayer && unpricedPlayer.valueKnown === false && unpricedPlayer.value === null, 'unpriced unresolved player stays unknown (null), not zero');
  const unpricedPick = noDispersal.unresolvedAssets.find(a => a.assetKey === 'pick:2028-1-5');
  ok(!!unpricedPick && unpricedPick.valueKnown === false && unpricedPick.value === null, 'unpriced unresolved pick stays unknown (null), not zero');
  ok(noDispersal.validation.assetCounts.conserved === true, 'unresolved assets still partition the canonical universe');
  eq(JSON.stringify(fx2.teams), raw2, 'dissolution without rules leaves input unchanged');
  missingRuleObservations.dissolutionWithoutDispersal = { ok: noDispersal.ok, requiresRules: reqRules(noDispersal), unresolvedAssets: noDispersal.unresolvedAssets.length };

  const fx3 = makeFixture(), raw3 = JSON.stringify(fx3.teams);
  const genericVacant = S.transitionPlan({ teams: fx3.teams, slots: fx3.slots, league: fx3.league, transition: { vacant: true } });
  ok(reqRules(genericVacant).includes('vacant-roster-ids'), 'generic vacant flag requires explicit roster IDs');
  eq(genericVacant.teams.map(t => t.ownerId).join(','), 'u1,u2,u3,u4,u5,u6', 'generic vacant flag does not vacate any franchise');
  eq(JSON.stringify(fx3.teams), raw3, 'generic vacant flag leaves input unchanged');

  const explicitVacant = S.transitionPlan({ teams: fx3.teams, slots: fx3.slots, league: fx3.league, transition: { vacantRosterIds: [2] } });
  const t2 = explicitVacant.teams.find(t => String(t.rosterId) === '2');
  ok(explicitVacant.ok === true, 'explicit vacancy valid');
  ok(t2.ownerId === null && t2.vacant === true, 'explicit vacancy clears owner and marks vacancy');
  eq(t2.plist.length, 4, 'vacancy retains roster assets');
  const vrec = explicitVacant.continuity.find(x => x.type === 'vacancy');
  ok(!!vrec && vrec.assetsRetained === true && vrec.historicalStatsPreserved === true && vrec.priorOwnerId === 'u2', 'vacancy records retained assets and preserved history');
  ok(explicitVacant.validation.assetCounts.conserved === true && explicitVacant.validation.historyPreserved === true, 'vacancy preserves conservation and history');

  const fx4 = makeFixture(), raw4 = JSON.stringify(fx4.teams);
  const countExpansion = S.transitionPlan({ teams: fx4.teams, slots: fx4.slots, league: fx4.league, transition: { expansion: { addTeams: 2 } } });
  ok(reqRules(countExpansion).includes('expansion-franchise-definition'), 'count-only expansion requires franchise rules');
  eq(countExpansion.afterTeamCount, 6, 'count-only expansion invents no franchises');
  ok(Array.isArray(countExpansion.unresolvedExpansion) && countExpansion.unresolvedExpansion.length === 1 && countExpansion.unresolvedExpansion[0].requestedAdditionalTeams === 2 && /rules-required/.test(countExpansion.unresolvedExpansion[0].status), 'count-only expansion lists unresolved request status');
  eq(JSON.stringify(fx4.teams), raw4, 'count-only expansion leaves input unchanged');
  missingRuleObservations.countOnlyExpansion = { ok: countExpansion.ok, requiresRules: reqRules(countExpansion), unresolvedExpansion: countExpansion.unresolvedExpansion };

  const explicitExpansion = S.transitionPlan({ teams: fx4.teams, slots: fx4.slots, league: fx4.league, transition: { expansion: [{ rosterId: 7, teamName: 'Expansion Seven', plist: [], picks: [] }] } });
  ok(explicitExpansion.ok === true && explicitExpansion.afterTeamCount === 7, 'explicit expansion adds one franchise');
  ok(explicitExpansion.teams.some(t => String(t.rosterId) === '7' && t.teamName === 'Expansion Seven'), 'explicit expansion franchise present');
  ok(explicitExpansion.validation.assetCounts.conserved === true && explicitExpansion.validation.historyPreserved === true, 'explicit expansion conserves assets and history');
  ok(explicitExpansion.continuity.some(x => x.type === 'expansion' && String(x.rosterId) === '7' && x.explicitRosterSupplied === true), 'explicit expansion recorded in continuity');
  return missingRuleObservations;
});

check('invalid expansion franchises fail explicitly without silent drops', () => {
  const fx = makeFixture();
  const dupId = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { expansion: [{ rosterId: 1, plist: [], picks: [] }] } });
  ok(dupId.ok === false && codes(dupId).includes('expansion-roster-id-collision'), 'duplicate expansion rosterId rejected');
  eq(dupId.afterTeamCount, 6, 'duplicate expansion adds no team');
  const dupAsset = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { expansion: [{ rosterId: 7, plist: [P('p1-qb', 'dup', 'QB', 27, 20, 4000)], picks: [] }] } });
  ok(dupAsset.ok === false && codes(dupAsset).includes('conflicting-asset-ownership'), 'expansion asset duplicating an active asset rejected');
  ok(dupAsset.validation.assetCounts.conserved === false, 'duplicate expansion asset reports conservation failure');
  const noId = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { expansion: [{ teamName: 'No id', plist: [], picks: [] }] } });
  ok(noId.ok === false && codes(noId).includes('invalid-expansion-franchise'), 'expansion franchise without rosterId rejected');
  return { duplicateRosterId: codes(dupId), duplicateAsset: codes(dupAsset), missingId: codes(noId) };
});

/* ---------- 3. Explicit dispersal assignment validation ---------- */
check('dispersal assignments reject unknown assets, active assets, unknown recipients and malformed rows', () => {
  const fx = makeFixture(), raw = JSON.stringify(fx.teams); const baseAsg = partialAssignments(fx.teams);
  const tx = extra => S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: extra } } });
  const ghost = tx([...baseAsg, { assetKey: 'player:ghost', toRosterId: 1 }]);
  ok(ghost.ok === false && codes(ghost).includes('dispersal-asset-not-in-dissolved-pool'), 'unknown asset rejected');
  const active = tx([...baseAsg, { assetKey: 'player:p1-qb', toRosterId: 2 }]);
  ok(active.ok === false && codes(active).includes('dispersal-asset-not-in-dissolved-pool'), 'active team asset rejected from dispersal');
  const badRecipient = tx([...baseAsg, { assetKey: 'player:p5-te', toRosterId: 99 }]);
  ok(badRecipient.ok === false && codes(badRecipient).includes('dispersal-recipient-invalid'), 'unknown recipient rejected');
  const dissolvedRecipient = tx([...baseAsg, { assetKey: 'player:p5-te', toRosterId: 5 }]);
  ok(dissolvedRecipient.ok === false && codes(dissolvedRecipient).includes('dispersal-recipient-invalid'), 'dissolved recipient rejected (must be remaining active franchise)');
  const missingDest = tx([...baseAsg, { assetKey: 'player:p5-te' }]);
  ok(missingDest.ok === false && codes(missingDest).includes('invalid-dispersal-assignment'), 'assignment without destination rejected');
  const missingKey = tx([...baseAsg, { toRosterId: 1 }]);
  ok(missingKey.ok === false && codes(missingKey).includes('invalid-dispersal-assignment'), 'assignment without asset key rejected');
  const notArray = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: { 'player:p5-qb': 1 } } } });
  ok(notArray.ok === false && codes(notArray).includes('invalid-dispersal-assignments'), 'non-array assignments rejected');
  eq(JSON.stringify(fx.teams), raw, 'failed assignments leave input teams unchanged');
  ok(ghost.validation.assetCounts.conserved === true && badRecipient.validation.assetCounts.conserved === true, 'rejected rows do not break asset partition accounting');
  return { codes: [...new Set([...codes(ghost), ...codes(active), ...codes(badRecipient), ...codes(dissolvedRecipient), ...codes(missingDest), ...codes(missingKey), ...codes(notArray)])] };
});

check('auction dispersal requires explicit prices, validates supplied budgets and never infers them', () => {
  const fx = makeFixture(); const firstKey = 'player:' + fx.teams[4].plist[0].id;
  const noPrice = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { auction: true, method: 'auction', assignments: [{ assetKey: firstKey, toRosterId: 1 }] } } });
  ok(noPrice.ok === false && codes(noPrice).includes('dispersal-price-missing'), 'auction bid without price rejected');
  // When a budgets map is supplied, every recipient needs an explicit budget.
  const noBudget = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { auction: true, method: 'auction', budgets: { 2: 100, 3: 100, 4: 100 }, assignments: [{ assetKey: firstKey, toRosterId: 1, price: 10 }] } } });
  ok(noBudget.ok === false && codes(noBudget).includes('dispersal-budget-missing'), 'auction recipient without budget rejected when budgets are supplied');
  const overBudget = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { auction: true, method: 'auction', budgets: { 1: 100, 2: 100, 3: 100, 4: 100 }, assignments: [{ assetKey: firstKey, toRosterId: 1, price: 101 }] } } });
  ok(overBudget.ok === false && codes(overBudget).includes('dispersal-budget-exceeded'), 'auction bid above recipient budget rejected');
  const negative = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { auction: true, method: 'auction', budgets: { 1: 100, 2: 100, 3: 100, 4: 100 }, assignments: [{ assetKey: firstKey, toRosterId: 1, price: -5 }] } } });
  ok(negative.ok === false && codes(negative).includes('dispersal-price-missing'), 'negative auction price rejected as missing/invalid');
  const valid = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { auction: true, method: 'auction', budgets: { 1: 100, 2: 100, 3: 100, 4: 100 }, assignments: [{ assetKey: firstKey, toRosterId: 1, price: 60 }] } } });
  ok(valid.structurallyValid === true && valid.status === 'assignments-incomplete' && valid.readyForHypotheticalExecution === false && valid.dispersal.budgetsUsed['1'] === 60, 'valid partial auction assignment records budget use and stays assignments-incomplete');
  ok(valid.explicitAssignments.some(a => a.assetKey === firstKey && a.price === 60 && a.toRosterId === 1), 'valid auction assignment records explicit price');
  // No budgets map: priced bids are accepted and recorded; the engine does not invent budgets.
  const noBudgetsMap = S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { auction: true, method: 'auction', assignments: [{ assetKey: firstKey, toRosterId: 1, price: 10 }] } } });
  ok(noBudgetsMap.structurallyValid === true && noBudgetsMap.status === 'assignments-incomplete' && noBudgetsMap.validation.assetCounts.conserved === true && noBudgetsMap.explicitAssignments.some(a => a.assetKey === firstKey && a.price === 10), 'auction without a budgets map records explicit price and invents no budget constraint');
  return { rejected: [...new Set([...codes(noPrice), ...codes(noBudget), ...codes(overBudget), ...codes(negative)])], budgetsUsed: valid.dispersal.budgetsUsed, budgetsSupplied: valid.structurallyValid === true };
});

/* ---------- 4. Pick rights and unresolved future draft rights ---------- */
check('pick treatment validates explicit reassignment/void and unresolved future rights stay listed and unpriced', () => {
  const fx = makeFixture(); const asg = partialAssignments(fx.teams);
  const run = extra => S.transitionPlan({ teams: fx.teams, slots: fx.slots, league: fx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: asg }, ...extra } });
  const unknown = run({ pickTreatment: { mode: 'void', pickKeys: ['pick:2029-1-1'] } });
  ok(unknown.ok === false && codes(unknown).includes('pick-treatment-not-found'), 'unknown pick void rejected');
  const dupVoid = run({ pickTreatment: { mode: 'void', pickKeys: ['pick:2028-1-5', 'pick:2028-1-5'] } });
  ok(dupVoid.ok === false && codes(dupVoid).includes('duplicate-pick-treatment'), 'duplicate void rejected');
  const incomplete = run({ pickTreatment: { assignments: null } });
  ok(incomplete.ok === false && codes(incomplete).includes('invalid-pick-treatment'), 'incomplete pick treatment rejected');
  const noop = run({ pickTreatment: { assignments: { 'pick:2027-1-1': 1 } } });
  ok(noop.ok === false && codes(noop).includes('pick-treatment-no-op'), 'reassigning active pick to current owner rejected');
  const badTarget = run({ pickTreatment: { assignments: { 'pick:2027-1-1': 5 } } });
  ok(badTarget.ok === false && codes(badTarget).includes('pick-treatment-recipient-invalid'), 'reassigning pick to dissolved/inactive team rejected');

  const reassigned = run({ pickTreatment: { assignments: { 'pick:2027-1-1': 3 } } });
  ok(reassigned.structurallyValid === true && reassigned.status === 'assignments-incomplete' && reassigned.readyForHypotheticalExecution === false, 'explicit active-pick reassignment structurally valid; unresolved assets keep it incomplete');
  ok(!reassigned.teams.find(t => String(t.rosterId) === '1').picks.some(p => p._key === 'pick:2027-1-1'), 'reassigned pick removed from prior owner');
  ok(reassigned.teams.find(t => String(t.rosterId) === '3').picks.some(p => p._key === 'pick:2027-1-1'), 'reassigned pick added to explicit recipient');
  ok(reassigned.pickActions.some(a => a.pickKey === 'pick:2027-1-1' && a.action === 'explicit-reassignment' && a.fromRosterId === 1 && a.toRosterId === 3), 'reassignment recorded in pickActions');
  ok(reassigned.validation.assetCounts.conserved === true, 'reassignment preserves pick conservation');

  const voided = run({ pickTreatment: { mode: 'void', pickKeys: ['pick:2027-1-1'] } });
  ok(voided.structurallyValid === true && voided.status === 'assignments-incomplete' && voided.readyForHypotheticalExecution === false && voided.validation.assetCounts.voidedPicks === 1, 'explicit void counted once; unresolved assets keep it incomplete');
  ok(!voided.teams.find(t => String(t.rosterId) === '1').picks.some(p => p._key === 'pick:2027-1-1'), 'voided pick removed from active ownership');
  ok(voided.pickActions.some(a => a.pickKey === 'pick:2027-1-1' && a.action === 'explicit-void' && a.fromRosterId === 1), 'void recorded in pickActions');
  ok(voided.validation.assetCounts.conserved === true && voided.validation.assetCounts.picksConserved === true, 'void preserves active + unresolved + voided partition');

  // A pick owned by an active team but whose original franchise dissolved stays listed with origin and current owner, never zeroed.
  const movedFx = makeFixture();
  const movedPick = movedFx.teams[5].picks[0]; movedFx.teams[5].picks = movedFx.teams[5].picks.slice(1); movedFx.teams[0].picks.push(movedPick);
  movedFx.teams[5].picks[0].value = null; // unpriced 2028 pick of dissolved origin, still on team 6 pool
  movedFx.teams[0].picks.push({ ...clone(movedFx.teams[5].picks[0]) }); // move unpriced 2028 pick to team 1 as well
  movedFx.teams[5].picks = movedFx.teams[5].picks.slice(1);
  const movedPlan = S.transitionPlan({ teams: movedFx.teams, slots: movedFx.slots, league: movedFx.league, transition: { dissolveRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: partialAssignments(movedFx.teams) } } });
  ok(movedPlan.validation.assetCounts.conserved === true, 'pre-traded picks of dissolved origin keep conservation');
  const r1 = movedPlan.unresolvedFuturePickRights.find(x => x.pickKey === 'pick:2027-1-6');
  ok(!!r1 && String(r1.originalFranchise) === '6' && String(r1.currentOwnerRosterId) === '1' && r1.season === 2027 && r1.round === 1 && r1.valueKnown === true && r1.value === 2500, 'traded future pick of dissolved origin listed with origin, owner and value');
  ok(!!r1 && r1.status === 'original-franchise-dissolved' && r1.treatment === 'ownership-rule-not-inferred', 'future-right treatment not inferred');
  ok(movedPlan.teams.find(t => String(t.rosterId) === '1').picks.some(p => p._key === 'pick:2027-1-6'), 'traded pick remains with its active owner');
  const r2 = movedPlan.unresolvedFuturePickRights.find(x => x.pickKey === 'pick:2028-1-6');
  ok(!!r2 && r2.valueKnown === false && r2.value === null, 'unpriced traded future pick stays value:null (never zero)');
  return { actions: [reassigned.pickActions, voided.pickActions], unresolvedFuturePickRights: movedPlan.unresolvedFuturePickRights, voidedPicks: voided.validation.assetCounts.voidedPicks };
});

/* ---------- 5. Exact conservation partition, inactive history and immutability ---------- */
check('partial dissolution partitions active + unresolved assets exactly and preserves inactive history', () => {
  const fx = makeFixture(), raw = JSON.stringify(fx.teams);   const r = validTransition(fx);
  ok(r.structurallyValid === true && r.status === 'assignments-incomplete' && r.readyForHypotheticalExecution === false && r.errors.length === 0, 'partial explicit dispersal plan structurally valid and assignments incomplete');
  const ac = r.validation.assetCounts;
  eq(r.afterTeamCount, 4, 'four active teams remain');
  ok(r.teams.every(t => !['5', '6'].includes(String(t.rosterId))), 'dissolved teams absent from active ownership');
  eq(ac.beforePlayers, 24, 'beforePlayers baseline count');
  eq(ac.expectedPlayers, 24, 'expectedPlayers count');
  eq(ac.afterActivePlayers + ac.unresolvedDissolvedPlayers, ac.expectedPlayers, 'players partition active + unresolved');
  eq(ac.afterActivePlayers, 20, 'active player count after partial assignments');
  eq(ac.unresolvedDissolvedPlayers, 4, 'unresolved player count');
  eq(ac.beforePicks, 12, 'beforePicks baseline count');
  eq(ac.expectedPicks, 12, 'expectedPicks count');
  eq(ac.afterActivePicks + ac.unresolvedPicks + ac.voidedPicks, ac.expectedPicks, 'picks partition active + unresolved + voided');
  eq(ac.afterActivePicks, 8, 'active pick count after partial assignments');
  eq(ac.unresolvedPicks, 4, 'unresolved pick count');
  ok(ac.conserved === true && ac.playersConserved === true && ac.picksConserved === true, 'conservation flags all true');
  ok(r.validation.conservation.inactiveSnapshotsHistoricalOnly === true && r.validation.conservation.inactiveSnapshotAssetsExcludedFromActive === true, 'inactive snapshot assets excluded from active conservation counts');
  eq(r.unresolvedAssets.length, 8, 'unresolved rows count');
  eq(new Set(r.unresolvedAssets.map(a => a.assetKey)).size, 8, 'unresolved keys unique');
  const activeKeys = new Set(r.teams.flatMap(t => [...t.plist.map(p => 'player:' + p.id), ...t.picks.map(p => p._key || ('pick:' + p.season + '-' + p.round + '-' + p.original))]));
  eq(activeKeys.size, 28, 'active player + pick keys unique across all active teams');
  ok(r.unresolvedAssets.every(a => !activeKeys.has(a.assetKey)), 'no unresolved asset is also active');
  eq(r.inactiveFranchises.length, 2, 'two inactive franchise snapshots');
  ok(r.inactiveFranchises.every(x => x.historicalSnapshot === true && x.activeOwnership === false && x.historyPreserved === true && !Array.isArray(x.plist) && !Array.isArray(x.picks) && x.assets === undefined), 'inactive snapshots are historical-only without active ownership arrays');
  ok(r.inactiveFranchises.every(x => x.assetsSnapshot.length === 6), 'inactive snapshots list each dissolved asset once');
  eq(r.validation.inactiveSnapshot.assetsListed, 12, 'inactive snapshot asset total');
  ok(r.inactiveFranchises.every(x => JSON.stringify(x.history) === JSON.stringify(fx.teams.find(t => t.rosterId === x.rosterId).history)), 'dissolved history preserved in inactive snapshots');
  for (const t of r.teams) { const before = fx.teams.find(b => String(b.rosterId) === String(t.rosterId)); ok(!!before && JSON.stringify(t.record) === JSON.stringify(before.record) && JSON.stringify(t.history) === JSON.stringify(before.history), 'active franchise history preserved: roster ' + t.rosterId); }
  eq(JSON.stringify(fx.teams), raw, 'successful plan leaves input teams unchanged');
  ok(r.preserved.sourceTeamsUnmodified === true && r.validation.historyPreserved === true, 'preserved flags true');
  ok(r.hypothetical === true && /Original league objects are not modified/.test(r.note || ''), 'hypothetical plan disclaimer present');
  return { assetCounts: ac, unresolvedAssets: r.unresolvedAssets.length, inactiveSnapshot: r.validation.inactiveSnapshot };
});

/* ---------- 6. Determinism, frozen inputs and applyDispersal parity ---------- */
check('transitions are deterministic, accept frozen inputs, and applyDispersal matches transitionPlan', () => {
  const a = makeFixture(), b = makeFixture();
  const r1 = validTransition(a), r2 = validTransition(b);
  ok(JSON.stringify(r1) === JSON.stringify(r2), 'identical inputs produce byte-identical plan output');
  const frozen = makeFixture(); deepFreeze(frozen.teams); deepFreeze(frozen.slots); deepFreeze(frozen.league);
  let frozenResult = null, frozenErr = null;
  try { frozenResult = S.transitionPlan({ teams: frozen.teams, slots: frozen.slots, league: frozen.league, transition: { dissolveRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: partialAssignments(frozen.teams) } } }); } catch (e) { frozenErr = e.message; }
  ok(frozenErr === null && frozenResult && frozenResult.structurallyValid === true && frozenResult.status === 'assignments-incomplete' && frozenResult.readyForHypotheticalExecution === false, 'transitionPlan does not mutate frozen input objects' + (frozenErr ? ' (' + frozenErr + ')' : ''));
  const raw = JSON.stringify(frozen.teams);
  const ad = S.applyDispersal({ teams: frozen.teams, slots: frozen.slots, league: frozen.league, dissolvedRosterIds: [5, 6], dispersal: { method: 'explicit-assignments', assignments: partialAssignments(frozen.teams) } });
  const sig = x => JSON.stringify({ ok: x.ok, teams: x.teams.map(t => [String(t.rosterId), t.plist.map(p => p.id).sort(), t.picks.map(p => p._key || ('pick:' + p.season + '-' + p.round + '-' + p.original)).sort()]), unresolved: x.unresolvedAssets.map(y => y.assetKey).sort(), ufpr: x.unresolvedFuturePickRights.map(y => y.pickKey).sort() });
  const tp = S.transitionPlan({ teams: frozen.teams, slots: frozen.slots, league: frozen.league, transition: { dissolveRosterIds: [5, 6], contraction: { dissolveRosterIds: [5, 6] }, dispersal: { method: 'explicit-assignments', assignments: partialAssignments(frozen.teams) } } });
  ok(sig(ad) === sig(tp), 'applyDispersal output matches equivalent transitionPlan output');
  ok(ad.structurallyValid === true && ad.status === 'assignments-incomplete' && ad.readyForHypotheticalExecution === false && ad.validation.assetCounts.conserved === true, 'applyDispersal result structurally valid, conserved and assignments incomplete');
  eq(JSON.stringify(frozen.teams), raw, 'applyDispersal leaves input teams unchanged');
  const missing = S.applyDispersal({ teams: makeFixture().teams, slots: SLOTS, league: LEAGUE, dissolvedRosterIds: [5, 6] });
  ok(reqRules(missing).includes('dispersal-method') && missing.unresolvedAssets.length === 12, 'applyDispersal without dispersal rules reports requiresRules and lists unresolved assets');
  return { deterministic: true, frozenInputAccepted: frozenErr === null, applyDispersalConserved: ad.validation.assetCounts.conserved };
});

/* ---------- 7. Historical research and honesty guardrails ---------- */
const historicalSuites = [];
for (const rel of ['scripts/check-historical-strategy.cjs', 'scripts/check-league-history.js', 'scripts/check-historical-price-panel.cjs']) {
  const t0 = performance.now();
  let exit = 0, out = '', err = '';
  try { out = cp.execFileSync(process.execPath, [path.join(ROOT, rel)], { cwd: ROOT, encoding: 'utf8', timeout: 120000 }); }
  catch (e) { exit = e.status == null ? 1 : e.status; out = (e.stdout || '').toString(); err = (e.stderr || '').toString(); }
  historicalSuites.push({ script: rel, exitCode: exit, passLines: (out.match(/^PASS/gm) || []).length, durationMs: Math.round(performance.now() - t0), outputTail: out.trim().split('\n').slice(-2).join(' | ').slice(0, 300), error: exit ? err.slice(0, 300) : null });
}
check('existing historical research checks pass (at-time isolation, future exclusion, missing evidence)', () => {
  for (const s of historicalSuites) { eq(s.exitCode, 0, s.script + ' exits 0'); ok(s.passLines >= 1, s.script + ' prints PASS lines'); }
  const hs = historicalSuites[0].outputTail || '';
  ok(historicalSuites[0].exitCode === 0, 'check-historical-strategy covers prior-week cutoff, future exclusion and missing evidence');
  return { suites: historicalSuites, historicalStrategyOutput: hs };
});

check('probability outputs remain deterministic and unvalidated probabilities stay offline', () => {
  const pr = S.probabilityResearch();
  eq(pr.status, 'new-probability-publication-offline', 'probability research status is offline');
  eq(pr.publishedNewPercentages, false, 'no new percentages published');
  ok(pr.deterministicOutlookAvailable === true, 'deterministic outlook is the published alternative');
  ok(/Keep new probability models offline/i.test(pr.decision || ''), 'decision keeps probability models offline');
  ok(pr.audit && Array.isArray(pr.audit.unresolved) && pr.audit.unresolved.length >= 3, 'unresolved calibrated probability gaps listed');
  ok(Array.isArray(pr.requirementsBeforePromotion) && pr.requirementsBeforePromotion.length >= 3, 'promotion requirements listed');
  const teams = [1, 2, 3, 4].map(t => ({ rosterId: t, teamName: 'T' + t, ownerId: 'u' + t, record: { wins: 8 - t, losses: t, ties: 0, fpts: 1400 - t * 10 }, plist: [P('o' + t + '-qb', 'QB' + t, 'QB', 27, 20, 4000), P('o' + t + '-rb', 'RB' + t, 'RB', 25, 14, 3000)], picks: [] }));
  const outlook = S.deterministicOutlook(teams, LEAGUE, 4, { weekly: false });
  eq(outlook.status, 'deterministic', 'outlook status deterministic');
  eq(outlook.sigmaPct, 0, 'outlook uses zero variance');
  eq(outlook.trials, 1, 'outlook uses one deterministic trial');
  ok(/not a probability/i.test(outlook.note || '') && /championship odds/i.test(outlook.note || ''), 'outlook explicitly disclaims probability/odds');
  ok(Array.isArray(outlook.rows) && outlook.rows.length === 4 && outlook.rows.every(r => !('probability' in r) && !('odds' in r)), 'outlook rows contain no probability fields');
  return { probabilityStatus: pr.status, outlook: { status: outlook.status, sigmaPct: outlook.sigmaPct, note: outlook.note } };
});

check('unknown player/manager evidence stays unavailable or ungraded, not zero or record-only judgment', () => {
  const pe = S.playerEvidence({ pid: 'unknown-46', name: 'Unknown Player', pos: 'WR', age: null, value: null, ppg: null }, { currentSeason: 2026 });
  eq(pe.production.actual.status, 'unavailable', 'unknown player production unavailable');
  ok(pe.production.projected.ppg === null && pe.production.replacementAdjusted.value === null, 'unknown projected/replacement values stay null');
  eq(pe.historicalMarket.status, 'unavailable', 'unknown historical market unavailable');
  ok(Array.isArray(pe.limitations) && pe.limitations.length > 0, 'player evidence limitations present');
  ok(!JSON.stringify(pe.limitations).includes('undefined'), 'limitations contain no undefined text');
  const me = S.managerEffectiveness({ teams: makeFixture().teams, league: LEAGUE, slots: SLOTS }, 1, { weekly: false });
  eq(me.noCompositeGrade, true, 'manager effectiveness creates no composite grade');
  eq(me.compositeGrade, null, 'manager composite grade is null');
  const lim = (me.limitations || []).join(' ');
  ok(/No arbitrary composite manager grade is created/.test(lim), 'manager limitations disclose no composite grade');
  ok(/Decision quality at the time of a move and eventual outcomes are reported separately/.test(lim), 'manager limitations separate decision quality from outcome');
  ok(/Missing FAAB, weekly waiver scoring and unverified outcomes stay u/i.test(lim), 'manager limitations keep missing evidence unknown');
  return { playerEvidence: { actual: pe.production.actual.status, projectedPpg: pe.production.projected.ppg, market: pe.historicalMarket.status }, manager: { noCompositeGrade: me.noCompositeGrade, compositeGrade: me.compositeGrade } };
});

check('historical research docs and receipts preserve limitations, as-of scope and selected-case status', () => {
  const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const evidenceDoc = read('docs/historical-strategy-evidence.md');
  ok(/not a calibrated contention probability/i.test(evidenceDoc), 'evidence doc disclaims calibrated contention probability');
  ok(/No projected year is invented/i.test(evidenceDoc), 'evidence doc forbids invented projected years');
  ok(/No rookie PPG is invented/i.test(evidenceDoc), 'evidence doc forbids invented rookie PPG');
  ok(/No model coefficient was changed/i.test(evidenceDoc), 'evidence doc records no coefficient change');
  const estimateDoc = read('docs/historical-strategy-estimate.md');
  ok(/not archived projections/i.test(estimateDoc), 'estimate doc says past-performance proxy is not archived projections');
  ok(/No future-first-price fallback/i.test(estimateDoc), 'estimate doc forbids future-first-price fallback');
  ok(/No new historical calibration/i.test(estimateDoc), 'estimate doc records no new calibration');
  ok(/omits future production credit|omit future production credit/i.test(estimateDoc), 'estimate doc discloses pick-trade future production omission');

  const lc = require(path.join(ROOT, 'data/market-history/asset-lifecycle-research.json'));
  ok(lc.noSideEffects && lc.noSideEffects.networkRequests === 0 && lc.noSideEffects.filesCollected === 0 && lc.noSideEffects.paidServicesUsed === false, 'lifecycle research receipt records no network/paid side effects');
  ok(lc.noSideEffects && lc.noSideEffects.vaultValuesChanged === false && lc.noSideEffects.pricingChanged === false && lc.noSideEffects.scheduledWorkflowsChanged === false, 'lifecycle research receipt records no values/pricing/workflow changes');
  ok(Array.isArray(lc.populationLimits) && lc.populationLimits.length >= 5, 'lifecycle research population limits present');
  ok(lc.chronologicalLeagueSeparatedValidation && Object.keys(lc.chronologicalLeagueSeparatedValidation).length > 0, 'chronological league-separated validation receipt present');
  const lcText = JSON.stringify(lc);
  ok(/selected/i.test(lcText) && /not a population|population census|population estimate/i.test(lcText), 'lifecycle research labels selected cases and population limits');

  const di = require(path.join(ROOT, 'data/market-history/dynasty-intelligence-research.json'));
  ok(Array.isArray(di.limitations) && di.limitations.length >= 4, 'dynasty intelligence research limitations present');
  const diLim = di.limitations.join(' ');
  ok(/bounded bottom-k sample/i.test(diLim) && /omit league identifiers/i.test(diLim), 'comparable sample limitations disclose sampling and missing league IDs');
  ok(/aggregate cohorts without league-level rows/i.test(diLim), 'team outcomes disclosed as aggregate cohorts');
  ok(/Associations do not prove/i.test(diLim), 'associations disclaimed as non-causal');

  const full = require(path.join(ROOT, 'data/market-history/dynasty-intelligence-full-study.json'));
  ok(Array.isArray(full.limitations) && full.limitations.length >= 4, 'full study limitations present');
  const fullLim = full.limitations.join(' ');
  ok(/not a cross-season unique transaction/i.test(fullLim), 'full study discloses per-season entries');
  ok(/no calibrated significance or causal effect is claimed/i.test(fullLim), 'full study disclaims calibrated significance/causality');
  ok(/partly immature/i.test(fullLim), 'full study discloses immature horizons');
  ok(/observed dated prices only/i.test(fullLim), 'full study uses observed dated prices only');

  const gold = require(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'));
  ok(Array.isArray(gold.limitations) && gold.limitations.length > 0, 'Gold receipt limitations present');
  const gv = S.validateGoldReceipt(gold);
  ok(gv.passed === true && /no future information are used/i.test(gv.note || ''), 'Gold receipt validation passes and states no future information is used');
  ok(/selected|not representative|not.*population/i.test(gold.limitations.join(' ')), 'Gold receipt states selected-case limitation');

  const lifecycleSrc = read('asset-lifecycle.js');
  ok(/At-time evidence only uses trade-date prices/i.test(lifecycleSrc), 'lifecycle code separates at-time evidence from eventual outcomes');
  ok(/never summed across overlapping counterfactuals/i.test(lifecycleSrc), 'lifecycle code prevents summing overlapping counterfactual allocations');
  ok(/unresolved/i.test(lifecycleSrc) && /unpriced/i.test(lifecycleSrc), 'lifecycle code carries unresolved and unpriced evidence labels');
  const managers = read('managers.html'), grades = read('trade_grades.html'), lab = read('trade_lab.html');
  ok(/Past trades show behavior, not availability, intent, or the probability of accepting an offer/.test(managers), 'managers page disclaims past-trade prediction');
  ok(/Past rosters or game data are missing, so only price can be graded/.test(grades), 'historical grades page discloses price-only fallback');
  ok(/descriptive, not proof of skill/.test(grades), 'historical manager outcomes labeled descriptive not proof of skill');
  ok(/This is not validation of production grades or a measure of team wins/.test(lab), 'Trade Lab research page disclaims production-grade/win validation');
  return {
    docs: ['historical-strategy-evidence.md', 'historical-strategy-estimate.md'],
    receipts: ['asset-lifecycle-research.json', 'dynasty-intelligence-research.json', 'dynasty-intelligence-full-study.json', 'asset-lifecycle-gold.json'],
    limitationsCounts: { lifecycleResearch: lc.populationLimits.length, dynastyResearch: di.limitations.length, fullStudy: full.limitations.length, gold: gold.limitations.length }
  };
});

/* ---------- Receipt ---------- */
const receipt = {
  schemaVersion: 'vault46-guardrails-v1', generated: new Date().toISOString(), engineVersion: S.version,
  assertions: { passed, failed, total: passed + failed },
  status: failed === 0 ? 'pass' : 'fail', failures,
  tests,
  existingHistoricalSuites: historicalSuites,
  coveredRequirements: [
    'Dispersal board validates participants/rounds and infers no preferences or prospect values.',
    'Missing transition rules (count-only contraction, missing dispersal method, generic vacancy flag, count-only expansion) are reported through requiresRules/unresolvedExpansion without inventing teams, owners or allocations.',
    'Explicit expansion franchises validate roster-ID collision, duplicate asset identity and missing identity; valid expansion conserves assets and history.',
    'Explicit dispersal assignments reject unknown/active assets, unknown/dissolved recipients, malformed rows, non-array assignments, missing/invalid auction prices and missing/exceeded budgets.',
    'Pick treatment rejects unknown picks, duplicate voids, incomplete rules, no-op reassignments and inactive recipients; explicit reassignment/void are recorded and conserved.',
    'Unresolved future draft rights whose original franchise dissolved remain listed with origin, current owner, season/round and value (or valueKnown:false/value:null when unpriced); ownership rules are never inferred.',
    'Partial dissolution partitions players into active + unresolved and picks into active + unresolved + explicitly voided with exact canonical-set equality; inactive franchise snapshots are historical-only and excluded from active counts; active/dissolved history fingerprints are preserved; input baseline is unchanged.',
    'transitionPlan is deterministic and accepts deep-frozen inputs; applyDispersal matches equivalent transitionPlan output and does not mutate inputs.',
    'Probability models stay offline; deterministicOutlook uses zero variance/one trial, disclaims probability/odds and returns no probability fields.',
    'Unknown player evidence stays unavailable/null; manager effectiveness creates no composite grade and separates decision quality from eventual outcomes; missing evidence stays unknown.',
    'Historical research docs/receipts preserve limitations, selected-case vs population status, no-side-effect declarations, at-time/eventual separation, no future-first-price fallback and UI disclaimers.',
    'Existing historical strategy, league-history discovery and historical price-panel checks pass.'
  ],
  contractObservations: [
    { area: 'auction dispersal budgets object optional', observation: 'When dispersal.budgets is omitted entirely, a priced auction assignment is accepted and budgetsUsed records the price; dispersal-budget-missing/budget-exceeded apply only when a budgets map is supplied. No budgets are inferred or invented; callers that need budget enforcement must supply budgets explicitly.', semantics: 'budgets is an optional explicit rule map, not an inferred constraint.' },
    { area: 'transitionPlan completion statuses (corrected in Vault 5.0)', observation: `Vault 4.6 returned ok:true while requiresRules was non-empty or assignments were unresolved. Vault 5.0 separates structurallyValid, ok/readyForHypotheticalExecution and status (rules-incomplete, assignments-incomplete, invalid-plan, conservation-failure, structurally-valid, ready-for-hypothetical-execution). Observed: count-only contraction ok=${missingRuleObservations.countOnlyContraction && missingRuleObservations.countOnlyContraction.ok}, afterTeamCount stayed 6; dissolution without dispersal ok=${missingRuleObservations.dissolutionWithoutDispersal && missingRuleObservations.dissolutionWithoutDispersal.ok}, 12 assets unresolved; count-only expansion ok=${missingRuleObservations.countOnlyExpansion && missingRuleObservations.countOnlyExpansion.ok}, unresolvedExpansion listed. Incomplete plans are now never ok.`, semantics: 'ok is true only when the plan is ready for hypothetical execution (or structurally valid with no requested change); requiresRules, unresolvedAssets and unresolvedExpansion block readiness.' }
  ],
  remainingGaps: [
    'No UI/browser rendering assertion for transition plans (engine outputs are covered; no page currently renders transitionPlan in the audited surface).',
    'Historical as-of isolation is covered by the existing deterministic historical strategy check and receipt contracts, not by replaying live Sleeper archives in this offline check.',
    'Guardrails do not validate a real league contraction/expansion against live Sleeper data; fixtures are deterministic synthetic cases.'
  ],
  notes: ['No network requests, no engine/math/pricing/weights changes; only new check script and audit receipt.']
};
const outDir = path.join(ROOT, 'docs/audit/vault46'); fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'guardrails.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({ status: receipt.status, assertions: receipt.assertions, failures: failures.slice(0, 10), existingHistoricalSuites: historicalSuites.map(s => ({ script: s.script, exit: s.exitCode, passLines: s.passLines })), observations: receipt.contractObservations.map(o => ({ area: o.area, observation: o.observation.slice(0, 240) })) }, null, 1));
process.exit(failed ? 1 : 0);
