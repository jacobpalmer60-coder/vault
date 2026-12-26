#!/usr/bin/env node
/* Vault 5.0 hypothetical commissioner transition workspace checks.
 * Exercises the pure request connector and the production transitionPlan
 * engine against independent hand-computed conservation/budget fixtures,
 * plus static checks of transition.html and navigation integration.
 * Run: node scripts/check-vault50-transition-workspace.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const Contracts = require(path.join(ROOT, 'vault-contracts.js'));
const Strategy = require(path.join(ROOT, 'strategy-engine.js'))(V, Contracts, {});
const T = require(path.join(ROOT, 'commissioner-transition.js'));
const results = [];
function check(name, fn) {
  try { const detail = fn(); results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { results.push({ name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 5).join('\n') : String(e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
const clone = x => JSON.parse(JSON.stringify(x));
const SLOTS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN'];
const LEAGUE = { season: 2026, roster_positions: SLOTS, scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6 } };
const P = (id, pos, value) => ({ id, name: id, pos, value, ppg: 10, projected: true, age: 25 });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round });
function baseline() {
  const teams = [
    { rosterId: 1, teamName: 'Alpha', ownerId: 'u1', record: { wins: 1, losses: 0, ties: 0, fpts: 100 }, plist: [P('a-qb', 'QB', 3000)], picks: [K(2027, 1, 1, 3200), K(2028, 1, 3, 900)] },
    { rosterId: 2, teamName: 'Beta', ownerId: 'u2', record: { wins: 0, losses: 1, ties: 0, fpts: 80 }, plist: [P('b-rb', 'RB', 2500)], picks: [K(2027, 1, 2, 3000)] },
    { rosterId: 3, teamName: 'Gamma', ownerId: 'u3', record: { wins: 0, losses: 1, ties: 0, fpts: 60 }, plist: [P('c-wr', 'WR', 1800), P('c-te', 'TE', 700)], picks: [K(2027, 1, 3, 2800), K(2027, 2, 3, 400)] },
    { rosterId: 4, teamName: 'Delta', ownerId: 'u4', record: { wins: 1, losses: 0, ties: 0, fpts: 110 }, plist: [P('d-qb', 'QB', 4000)], picks: [K(2028, 2, 4, 500)] }
  ];
  return { schema: 'vault-transition-baseline-v1', teams, league: clone(LEAGUE), slots: SLOTS.slice() };
}
function completeAllocation(base, state) {
  const built = T.buildTransition(state, base);
  for (const [i, a] of built.dissolvedAssets.entries()) state.assignments[a.key] = { to: String([1, 2, 4][i % 3]), price: '' };
  for (const r of T.pickRightsAtRisk(base, state)) state.pickTreatment[r.key] = { mode: 'void' };
  return state;
}

check('allocation contraction: ready status, history, conservation and explicit moves', () => {
  const base = baseline(), raw = clone(base);
  const state = completeAllocation(base, Object.assign(T.emptyState(), { dissolve: ['3'] }));
  const built = T.buildTransition(state, base);
  const res = Strategy.transitionPlan(built.input);
  eq(JSON.stringify(base), JSON.stringify(raw), 'builder does not mutate baseline');
  eq(res.schemaVersion, 'vault-league-transition-v2');
  eq(res.status, 'ready-for-hypothetical-execution');
  eq(res.readyForHypotheticalExecution, true); eq(res.ok, true);
  eq(res.beforeTeamCount, 4); eq(res.afterTeamCount, 3);
  eq(res.validation.conservation.playersConserved, true);
  eq(res.validation.conservation.picksConserved, true);
  eq(res.validation.historyPreserved, true);
  eq(res.inactiveFranchises.length, 1); eq(String(res.inactiveFranchises[0].rosterId), '3');
  eq(res.inactiveFranchises[0].activeOwnership, false);
  eq(res.explicitAssignments.length, 4);
  assert(res.teams.some(t => String(t.rosterId) === '1' && t.plist.some(p => p.id === 'c-wr')), 'assigned player moved');
  assert(!res.teams.some(t => String(t.rosterId) === '3'), 'dissolved team inactive');
  assert(res.pickActions.some(a => a.action === 'explicit-void' && a.pickKey === 'pick:2028-1-3'), 'voided future pick right');
  return { status: res.status, afterTeams: res.afterTeamCount, assigned: res.explicitAssignments.length };
});

check('partial allocation and unresolved future pick right are never reported ready', () => {
  const base = baseline();
  const state = completeAllocation(base, Object.assign(T.emptyState(), { dissolve: ['3'] }));
  // Leave one dissolved asset unassigned; future pick treatment is complete.
  const firstKey = Object.keys(state.assignments)[0];
  delete state.assignments[firstKey];
  let built = T.buildTransition(state, base);
  let res = Strategy.transitionPlan(built.input);
  eq(res.structurallyValid, true);
  eq(res.status, 'assignments-incomplete');
  eq(res.readyForHypotheticalExecution, false); eq(res.ok, false);
  eq(res.unresolvedAssets.length, 1);
  // Remove pick treatment too: rules incomplete, not assignments-only.
  delete state.pickTreatment['pick:2028-1-3'];
  built = T.buildTransition(state, base);
  res = Strategy.transitionPlan(built.input);
  eq(res.status, 'rules-incomplete');
  assert(res.requiresRules.some(r => r.rule === 'future-pick-right-treatment'), 'future pick treatment required');
  assert(res.unresolvedFuturePickRights.some(r => r.pickKey === 'pick:2028-1-3'), 'future right listed');
  return { partial: 'assignments-incomplete', missingRule: 'rules-incomplete' };
});

check('auction rules: equal budgets, minimum bid, per-recipient budget and price required', () => {
  const base = baseline();
  const state = Object.assign(T.emptyState(), { dissolve: ['3'], method: 'auction' });
  state.auction.budget = 200; state.auction.minBid = 10;
  const assets = T.dissolvedAssets(base, state);
  const assigns = [
    { assetKey: assets[0].key, toRosterId: '1', price: 120 },
    { assetKey: assets[1].key, toRosterId: '1', price: 80 },
    { assetKey: assets[2].key, toRosterId: '2', price: 10 },
    { assetKey: assets[3].key, toRosterId: '4', price: 30 }
  ];
  const recipients = T.recipientIds(base, state);
  const budgets = T.auctionBudgets(recipients, 200);
  eq(JSON.stringify(budgets), JSON.stringify({ 1: 200, 2: 200, 4: 200 }), 'equal explicit budgets');
  const valid = T.validateAuctionRules({ recipientIds: recipients, budgets, minBid: 10, assignments: assigns });
  eq(valid.ok, true); eq(valid.spent['1'], 200); eq(valid.spent['2'], 10); eq(valid.spent['4'], 30);
  // Independent budget reference: team 1 uses exactly 200, team 2 has 190 left, team 4 has 170 left.
  for (const [i, a] of assets.entries()) state.assignments[a.key] = { to: assigns[i].toRosterId, price: String(assigns[i].price) };
  state.pickTreatment['pick:2028-1-3'] = { mode: 'void' };
  const built = T.buildTransition(state, base);
  const res = Strategy.transitionPlan(built.input);
  eq(res.status, 'ready-for-hypothetical-execution');
  assert(res.errors.length === 0, JSON.stringify(res.errors));
  const summary = T.summarize(base, state, res);
  eq(summary.budgets.find(b => b.rosterId === '1').remaining, 0);
  eq(summary.budgets.find(b => b.rosterId === '2').remaining, 190);
  eq(summary.budgets.find(b => b.rosterId === '4').remaining, 170);
  // Independent precheck failures.
  eq(T.validateAuctionRules({ recipientIds: recipients, budgets: { 1: 200, 2: 190, 4: 200 }, minBid: 10, assignments: assigns }).errors.some(e => e.code === 'auction-budgets-unequal'), true, 'unequal budgets rejected');
  eq(T.validateAuctionRules({ recipientIds: recipients, budgets, minBid: 10, assignments: [{ ...assigns[0], price: 5 }] }).errors.some(e => e.code === 'below-min-bid'), true, 'below minimum bid rejected');
  eq(T.validateAuctionRules({ recipientIds: recipients, budgets, minBid: 10, assignments: [{ ...assigns[0], price: 250 }] }).errors.some(e => e.code === 'budget-exceeded'), true, 'over budget rejected');
  eq(T.validateAuctionRules({ recipientIds: recipients, budgets, minBid: 10, assignments: [{ ...assigns[0], price: null }] }).errors.some(e => e.code === 'price-missing'), true, 'missing price rejected');
  // Engine enforces budget exceeded and missing auction price too.
  state.assignments[assets[0].key].price = '250';
  let bad = Strategy.transitionPlan(T.buildTransition(state, base).input);
  assert(bad.errors.some(e => e.code === 'dispersal-budget-exceeded'), 'engine budget exceeded');
  eq(bad.readyForHypotheticalExecution, false);
  state.assignments[assets[0].key].price = '';
  bad = Strategy.transitionPlan(T.buildTransition(state, base).input);
  assert(bad.errors.some(e => e.code === 'dispersal-price-missing'), 'engine requires explicit auction price');
  return { budgetRemaining: summary.budgets.map(b => [b.rosterId, b.remaining]), precheck: 'passed' };
});

check('vacancy, manager replacement, roster-ID change, expansion and rookie selection compose', () => {
  const base = baseline();
  let state = Object.assign(T.emptyState(), {
    vacant: ['2'],
    replacements: [{ rosterId: '1', ownerId: 'new-owner-1', effectiveDate: '2026-12-31' }],
    expansion: [{ rosterId: '6', teamName: 'Expansion Six', ownerId: 'u6' }]
  });
  let res = Strategy.transitionPlan(T.buildTransition(state, base).input);
  eq(res.status, 'ready-for-hypothetical-execution');
  eq(res.afterTeamCount, 5);
  const t2 = res.teams.find(t => String(t.rosterId) === '2');
  eq(t2.ownerId, null); eq(t2.vacant, true);
  const t1 = res.teams.find(t => String(t.rosterId) === '1');
  eq(t1.ownerId, 'new-owner-1');
  assert(res.continuity.some(c => c.type === 'manager-replacement' && String(c.rosterId) === '1' && c.priorOwnerId === 'u1' && c.newOwnerId === 'new-owner-1'), 'replacement continuity recorded');
  // Engine hook note: ownershipHistory is appended only when the baseline team already has that array; continuity always records the change.
  assert(res.teams.some(t => String(t.rosterId) === '6' && t.teamName === 'Expansion Six'), 'expansion created');
  // Missing replacement owner must fail rather than infer an owner.
  const missingOwner = Object.assign(T.emptyState(), { replacements: [{ rosterId: '1', ownerId: '' }] });
  const badOwner = Strategy.transitionPlan(T.buildTransition(missingOwner, base).input);
  assert(badOwner.errors.some(e => e.code === 'manager-replacement-owner-missing'), 'missing owner rejected');
  // Roster-ID change keeps franchise identity/history.
  state = Object.assign(T.emptyState(), { idChanges: [{ from: '2', to: '22' }] });
  res = Strategy.transitionPlan(T.buildTransition(state, base).input);
  assert(res.structurallyValid, 'roster-ID change structurally valid: ' + JSON.stringify(res.errors));
  const moved = res.teams.find(t => String(t.rosterId) === '22');
  assert(moved && moved.formerRosterIds.map(String).includes('2'), 'former roster ID preserved');
  eq(res.validation.historyPreserved, true);
  // Rookie draft before dispersal consumes an explicit pick and adds the rookie.
  state = Object.assign(T.emptyState(), { rookies: [{ pickKey: 'pick:2027-1-1', id: 'rook-1', name: 'Rookie One', pos: 'RB', age: '21', value: '2500', ppg: '12.5' }] });
  res = Strategy.transitionPlan(T.buildTransition(state, base).input);
  eq(res.appliedRookieSelections.length, 1);
  const owner = res.teams.find(t => String(t.rosterId) === '1');
  assert(owner.plist.some(p => p.id === 'rook-1'), 'rookie added to pick owner');
  assert(!owner.picks.some(p => (p._key || p.key) === 'pick:2027-1-1'), 'rookie pick consumed');
  eq(res.validation.conservation.picksConserved, true);
  // Missing pick fails.
  const badRookie = Object.assign(T.emptyState(), { rookies: [{ pickKey: 'pick:2029-1-9', id: 'r', name: 'R', pos: 'WR' }] });
  const badRookieRes = Strategy.transitionPlan(T.buildTransition(badRookie, base).input);
  assert(badRookieRes.errors.some(e => e.code === 'rookie-draft-pick-not-found'), 'unknown rookie pick rejected');
  return { expansionTeams: res.beforeTeamCount, vacancy: true, replacement: true, rosterIdMoved: true, rookieApplied: true };
});

check('dispersal board preview and saved-workspace round trip are deterministic', () => {
  const base = baseline();
  const state = completeAllocation(base, Object.assign(T.emptyState(), { dissolve: ['3'] }));
  state.auction.order = '4, 2, 1'; state.auction.rounds = '2'; state.auction.style = 'snake';
  const res = Strategy.transitionPlan(T.buildTransition(state, base).input);
  assert(res.dispersal.board && res.dispersal.board.ok, 'board included');
  // Independent snake board reference for 3 participants, 2 rounds: 4,2,1,4,2,1? No: reverse => 1,2,4.
  eq(res.dispersal.board.slots.map(s => s.rosterId).join(','), '4,2,1,1,2,4', 'snake order');
  state.auction.style = 'linear';
  const linear = Strategy.transitionPlan(T.buildTransition(state, base).input);
  eq(linear.dispersal.board.slots.map(s => s.rosterId).join(','), '4,2,1,4,2,1', 'linear order');
  const serialized = T.serializeState(state);
  const parsed = T.parseState(serialized);
  eq(parsed.ok, true);
  eq(JSON.stringify(parsed.state), JSON.stringify(T.cloneState(state)), 'state round trip');
  eq(T.parseState('{bad json').ok, false, 'invalid saved workspace rejected');
  return { snake: '4,2,1,1,2,4', linear: '4,2,1,4,2,1' };
});

check('transition page integrates authoritative engine, explicit disclosures and navigation', () => {
  const html = fs.readFileSync(path.join(ROOT, 'transition.html'), 'utf8');
  const nav = fs.readFileSync(path.join(ROOT, 'vault-nav.js'), 'utf8');
  assert(/<script src="strategy-engine\.js/.test(html), 'loads strategy engine');
  assert(/window\.VaultStrategy\.transitionPlan\(/.test(html), 'calls production transitionPlan');
  assert(/CommissionerTransition/.test(html) && /buildTransition/.test(html), 'uses pure connector');
  assert(/Nothing here is sent to Sleeper/.test(html), 'no-write disclosure');
  assert(/structurally valid, rules incomplete, assignments incomplete, ready for hypothetical execution and conservation failure/.test(html), 'status separation disclosed');
  assert(/Auction bidding strategies, preference and tie-break behaviour are not simulated/.test(html), 'auction limitation disclosed');
  assert(/id="ctSave"/.test(html) && /id="ctLoadSaved"/.test(html) && /id="ctUndo"/.test(html) && /id="ctReset"/.test(html), 'workspace save/load/undo/reset controls');
  assert(/id="ctBudget"/.test(html) && /id="ctMinBid"/.test(html) && /id="ctMethod"/.test(html), 'auction controls');
  assert(!/api\.sleeper\.app[^"']*\/(transactions|rosters|draft)[^"']*method=POST/i.test(html), 'no write endpoint');
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => s.trim());
  for (const s of scripts) new vm.Script(s, { filename: 'transition.html inline' });
  assert(/transition\.html/.test(nav) && /Commissioner transition/.test(nav), 'navigation entry');
  assert(/function installSkipLink/.test(nav), 'shared skip link');
  return { inlineScriptsParsed: scripts.length, nav: true };
});

const failed = results.filter(r => !r.ok);
const receipt = {
  schema: 'vault50-transition-workspace-v1',
  generatedAt: new Date().toISOString(),
  status: failed.length ? 'failed' : 'passed',
  checks: results,
  summary: {
    passed: results.length - failed.length, failed: failed.length,
    population: 'synthetic 4-team baseline with unique canonical picks; independent hand references for budgets, snake/linear board and conservation',
    browserVerification: 'not run (no Chromium/Playwright in sandbox)',
    note: 'The shared transitionPlan engine remains authoritative. The page is a hypothetical, read-only connector; no league or Sleeper writes exist.'
  }
};
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/transition-workspace.json'), JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name);
if (failed.length) { for (const f of failed) console.error(f.error || f.name); process.exit(1); }
console.log(`Vault 5.0 transition workspace: ${results.length}/${results.length} passed; receipt docs/audit/vault50/transition-workspace.json`);
