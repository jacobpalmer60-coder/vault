#!/usr/bin/env node
'use strict';
/* Deterministic property and adversarial tests. Each random case uses a fixed
   seed so a failing example can be reproduced exactly. */
const assert = require('node:assert/strict');
const { loadVault } = require('./lib-market');
const Vault = loadVault();
const AL = require('../asset-lifecycle.js');
const DI = require('../dynasty-intelligence.js');
const LI = require('../league-intelligence.js');
const TI = require('../team-impact.js');

let checks = 0;
const eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };
const ok = (v, m) => { checks++; assert.ok(v, m); };
const close = (a, b, m, eps = 1e-6) => { checks++; assert.ok(Math.abs(a - b) <= eps, m + ': ' + a + ' vs ' + b); };
function noNonFinite(value, label) {
  checks++;
  try {
    JSON.stringify(value, (k, v) => {
      if (typeof v === 'number' && !Number.isFinite(v)) throw Error('non-finite number at ' + k);
      return v;
    });
  } catch (e) { assert.fail(label + ': ' + e.message); }
}
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];

/* 1. Seeded synthetic leagues, custom scoring/slots, empty rosters, large league and determinism. */
function makeLeague(seed, teamCount, rosterSize, slots) {
  const r = seeded(seed);
  const teams = [];
  for (let i = 0; i < teamCount; i++) {
    const plist = [];
    for (let j = 0; j < rosterSize; j++) {
      const pos = POS[Math.floor(r() * POS.length)];
      const value = r() < 0.08 ? null : Math.round(100 + r() * 6000);
      const age = r() < 0.08 ? 0 : 20 + Math.floor(r() * 14);
      const projected = r() < 0.9;
      plist.push({ id: 'p' + i + '_' + j, name: pos + ' ' + i + ' ' + j, pos, age, value, ppg: projected ? Math.round((5 + r() * 20) * 10) / 10 : null, projected, vorp: projected ? Math.round((r() * 20 - 4) * 10) / 10 : null });
    }
    const picks = r() < 0.1 ? undefined : Array.from({ length: Math.floor(r() * 4) }, (_, j) => ({
      season: 2027 + (j % 2), round: 1 + (j % 3), original: i + 1,
      value: r() < 0.08 ? null : Math.round(150 + r() * 2000)
    }));
    const starters = plist.filter(p => p.projected && (p.pos === 'QB' || p.pos === 'RB' || p.pos === 'WR' || p.pos === 'TE')).slice(0, Math.min(plist.length, 5));
    const lineup = starters.map(p => ({ id: p.id, ppg: p.ppg, slot: p.pos }));
    const opt = Vault.optimalLineupDetail(plist, slots).total;
    teams.push({ rosterId: i + 1, teamName: i === teamCount - 1 ? 'Vacant ' + i : 'Team ' + i, ownerId: 'u' + (i + 1), plist, ...(picks === undefined ? {} : { picks }), lineup, opt });
  }
  return teams;
}
const customSlots = ['QB', 'QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'WRRB_FLEX', 'REC_FLEX', 'FLEX', 'SUPER_FLEX'];
for (const [seed, count, size] of [[1, 10, 12], [77, 16, 16], [90210, 32, 20]]) {
  const teams = makeLeague(seed, count, size, customSlots);
  const evidence = LI.liveEvidence(teams);
  const summary = LI.leagueSummary(evidence, teams);
  eq(evidence.length, count); eq(summary.teamCount, count);
  noNonFinite(evidence, 'evidence finite seed ' + seed);
  noNonFinite(summary, 'summary finite seed ' + seed);
  for (const t of teams.slice(0, 8)) {
    const rc = DI.rosterConstruction(t, { season: 2026 });
    noNonFinite(rc, 'roster construction finite seed ' + seed);
    const ev = evidence[t.rosterId - 1];
    eq(rc.playerValue, ev.playerValue, 'parity in synthetic league');
    eq(rc.pickValue, ev.pickValue, 'pick parity in synthetic league');
    eq(rc.weightedAge, ev.age, 'age parity in synthetic league');
  }
  // Deterministic replay: same seed, same inputs -> identical evidence.
  const repeat = LI.liveEvidence(makeLeague(seed, count, size, customSlots));
  eq(JSON.stringify(repeat), JSON.stringify(evidence), 'seed ' + seed + ' is deterministic');
  ok(summary.leaders.lineup === null || summary.leaders.lineup.value >= 0);
  ok(evidence.every(e => e.playerValue === null || e.playerValue >= 0));
}
// Empty rosters, vacant team, missing lineup/pick inventory and explicit invalid values.
const emptyTeams = [
  { rosterId: 1, teamName: 'Empty', ownerId: 'u1', plist: [], picks: [], lineup: [], opt: null },
  { rosterId: 2, teamName: 'Missing', ownerId: 'u2' },
  { rosterId: 3, teamName: 'Bad', ownerId: null, plist: [{ pos: 'WR', value: '', age: '24', ppg: 10 }], picks: [{ season: 2027, round: 1, value: true }], lineup: [{ id: 'x', ppg: NaN }], opt: Infinity },
  { rosterId: 4, teamName: 'Good', ownerId: 'u4', plist: [{ id: 'g', pos: 'RB', value: 500, age: 25, ppg: 12 }], picks: [], lineup: [{ id: 'g', ppg: 12 }], opt: 12 }
];
const emptyEv = LI.liveEvidence(emptyTeams);
eq(emptyEv[0].playerValue, null); eq(emptyEv[0].pickValue, 0); eq(emptyEv[0].pricingComplete, false);
eq(emptyEv[1].playerValue, null); eq(emptyEv[1].pickValue, null); eq(emptyEv[1].picks, null);
eq(emptyEv[2].playerValue, null); eq(emptyEv[2].pickValue, null); eq(emptyEv[2].lineup, null);
eq(emptyEv[3].playerValue, 500); eq(emptyEv[3].pricingComplete, true);
const emptySummary = LI.leagueSummary(emptyEv, emptyTeams);
noNonFinite(emptySummary, 'empty league summary finite');
eq(emptySummary.leaders.roster && emptySummary.leaders.roster.teamName, 'Good');
ok(emptySummary.insights.find(x => x.key === 'totalRoster').rows.every(r => r.teamName === 'Good'));
eq(DI.rosterConstruction(emptyTeams[0], {}).status, 'unavailable');
eq(DI.rosterConstruction({ ...emptyTeams[2] }, {}).playerValue, null);
eq(TI.pieces([{ type: 'player', value: '' }, { type: 'pick', value: true }]).playerValue, null);
eq(TI.pieces([{ type: 'player', value: '' }, { type: 'pick', value: true }]).pickValue, null);
ok(!JSON.stringify(emptySummary).includes('NaN'));

/* 2. Trade impact invariants: side symmetry, conservation, no-op and missing-value disclosure. */
const symmetryBefore = { A: { rosterId: 1, teamName: 'A', total: 5000, picksValue: 1000, opt: 100, plist: [1, 2], picks: [{ season: 2027, round: 1, original: 1 }] }, B: { rosterId: 2, teamName: 'B', total: 4000, picksValue: 500, opt: 90, plist: [3, 4], picks: [] } };
const symmetryAfter = { A: { ...symmetryBefore.A, total: 4200, picksValue: 1500, opt: 98 }, B: { ...symmetryBefore.B, total: 4800, picksValue: 0, opt: 94 } };
const swapped = TI.pair(symmetryBefore, symmetryAfter, [{ type: 'player', value: 800 }], [{ type: 'pick', value: 500 }]);
eq(swapped.A.change.playerValue, -800); eq(swapped.B.change.playerValue, 800);
eq(swapped.A.change.pickValue, 500); eq(swapped.B.change.pickValue, -500);
eq(swapped.A.incoming.playerValue, swapped.B.outgoing.playerValue);
eq(swapped.A.outgoing.playerValue, swapped.B.incoming.playerValue);
eq(swapped.A.incoming.pickValue, swapped.B.outgoing.pickValue);
const reverse = TI.pair(symmetryAfter, symmetryBefore, [{ type: 'pick', value: 500 }], [{ type: 'player', value: 800 }]);
eq(reverse.A.change.playerValue, -swapped.A.change.playerValue);
eq(reverse.A.change.pickValue, -swapped.A.change.pickValue);
const noop = TI.side(symmetryBefore.A, symmetryBefore.A, [], []);
eq(noop.change.playerValue, 0); eq(noop.change.pickValue, 0); eq(noop.change.lineupPpg, 0);
eq(TI.pieces([{ type: 'player', value: 500 }, { type: 'pick', value: 300 }]).playerValue + TI.pieces([{ type: 'player', value: 500 }, { type: 'pick', value: 300 }]).pickValue, 800);

/* 3. Historical value history: partial pricing and projections publish null, not partial totals. */
async function historyProperty() {
  const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const v = loadVault();
  const league = { league_id: 'foundation-history', season: day(0).slice(0, 4), roster_positions: ['QB', 'RB'], scoring_settings: {} };
  const rosters = [{ roster_id: 1, players: ['1', '2'] }, { roster_id: 2, players: ['3', '4'] }];
  const players = {
    1: { first_name: 'Priced', last_name: 'One', position: 'QB' },
    2: { first_name: 'Missing', last_name: 'Two', position: 'RB' },
    3: { first_name: 'Full', last_name: 'Three', position: 'WR' },
    4: { first_name: 'Full', last_name: 'Four', position: 'TE' }
  };
  const snapshot = { league, users: [], rosters, players, traded: [], drafts: [], projData: { players: {} } };
  const weeks = Array.from({ length: 19 }, () => []);
  weeks[0].push({ transaction_id: 'history-move', status: 'complete', type: 'trade', roster_ids: [1, 2], created: Date.parse(day(-3)) });
  v.fetchDirectionWeeks = async () => weeks;
  const entry = x => ({ sf: x, oneQB: x });
  v.fetchPlayerValueHistory = async () => ({ snapshots: [{ date: day(-1), players: { 'priced one': entry(1000), 'full three': entry(1000), 'full four': entry(500) } }] });
  const picks = {};
  for (let r = 1; r <= 4; r++) for (const t of ['early', 'mid', 'late']) picks[Number(league.season) + '-' + r + '-' + t] = entry(100);
  v.fetchPickValueHistory = async () => ({ snapshots: [{ date: day(-1), picks }] });
  const history = await v.buildTeamValueHistory('foundation-history', { snapshot });
  const last = history.snapshots.at(-1);
  const partial = last.teams.find(t => t.rosterId === 1), complete = last.teams.find(t => t.rosterId === 2);
  eq(partial.priced, 1); eq(partial.held, 2); eq(partial.playerValue, null, 'partially priced historical roster is unavailable');
  eq(partial.total, null); eq(partial.pricingComplete, false); eq(partial.projectionsComplete, false); eq(partial.optPpg, null);
  eq(complete.priced, 2); eq(complete.held, 2); eq(complete.playerValue, 1500);
  eq(complete.pricingComplete, true); eq(complete.total, 1500 + complete.picksValue);
  eq(complete.picksComplete, true); eq(complete.optPpg, null, 'missing projections are unavailable');
  eq(partial.picksValue, complete.picksValue);
  // Each snapshot total equals independently summed priced values, or null.
  for (const snap of history.snapshots) {
    for (const t of snap.teams) {
      if (t.total !== null) eq(t.total, t.playerValue + t.picksValue);
      else ok(t.playerValue === null || t.picksValue === null || t.optPpg === null);
    }
  }
  // A mutation while asynchronous history is loading must be rejected.
  v.fetchDirectionWeeks = async () => { snapshot.rosters[0].players.push('3'); return weeks; };
  await assert.rejects(() => v.buildTeamValueHistory('foundation-history', { snapshot }), /snapshot changed/);
}

/* 4. Absolute temporal boundaries for manager evidence; future/duplicate/attribution guard. */
function managerEvidenceProperty() {
  const now = Date.UTC(2026, 10, 24, 12, 0, 0), day = 86400000;
  const teams = [1, 2, 3, 4].map(i => ({ rosterId: i, ownerId: 'u' + i }));
  const tx = (id, created, extra = {}) => ({ transaction_id: id, roster_ids: [1, 2], created, ...extra });
  const activity = [
    tx('dup', now), tx('dup', now),
    tx('exact-now', now), tx('future', now + 1),
    tx('recent-edge', now - 180 * day), tx('prior-edge', now - 180 * day - 1),
    tx('prior-old-edge', now - 360 * day), tx('too-old', now - 360 * day - 1),
    tx('wrong-owner', now, { attribution: [{ handle: '1', role: 'primary', managerId: 'u2' }], seasonLeagueId: 'L' }),
    tx('right-owner', now, { attribution: [{ handle: '1', role: 'primary', managerId: 'u1' }], seasonLeagueId: 'L' })
  ];
  const ev = LI.managerEvidence(teams, [], activity, now);
  const recent = ev.find(x => String(x.rosterId) === '1').recent;
  const prior = ev.find(x => String(x.rosterId) === '1').prior;
  // Unique recent: dup, exact-now, recent-edge, right-owner = 4. Future, wrong-owner, prior/too-old excluded.
  eq(recent.completed, 4, 'recent boundary and dedupe counts');
  // Unique prior: prior-edge (just outside 180d), prior-old-edge (exactly 360d) = 2.
  eq(prior.completed, 2, 'prior window boundaries');
  eq(ev.find(x => String(x.rosterId) === '3').recent.completed, 0, 'uninvolved roster not counted');
  eq(ev.find(x => String(x.rosterId) === '1').coverage, 'loaded');
  assert.throws(() => LI.managerEvidence(teams, [], activity, null), /as-of timestamp/);
}

/* 5. Asset lifecycle: multi-team trade, reacquisition, waiver/release, duplicate and conflict handling. */
function lifecycleProperty() {
  const T0 = Date.UTC(2026, 7, 1), T1 = Date.UTC(2026, 8, 1), T2 = Date.UTC(2026, 8, 10), T3 = Date.UTC(2026, 8, 15), T4 = Date.UTC(2026, 8, 20);
  const BUILT = Date.UTC(2026, 9, 1);
  const owners = { A: { primary: 'uA' }, B: { primary: 'uB' }, C: { primary: 'uC' } };
  const evidence = { season: 2026, through: 0, playoffThrough: 0, matchups: new Map(), missingWeeks: [], settings: { start_week: 1 }, rosterByOwner: new Map([['A', 1], ['B', 2], ['C', 3]]) };
  const draftId = 'DSTART';
  const draft = { draftId, kind: 'startup', season: 2026, startTime: T0 - 3600000, lastPicked: T0 };
  const sel = (overall, pid, handle, pos) => ({ season: 2026, leagueId: 'MULTI', draftId, draftKind: 'startup', round: 1, slot: overall, overall, originalHandle: handle, selectingHandle: handle, playerId: pid, playerName: pid, position: pos, at: T0, pickedAt: T0, atBasis: 'pick timestamp', draftStart: T0 - 3600000, draftLastPicked: T0 });
  const selections = [sel(1, 'P1', 'A', 'WR'), sel(2, 'P2', 'B', 'RB'), sel(3, 'P3', 'C', 'TE'), sel(4, 'P4', 'A', 'QB')];
  const txBase = (id, type, at, rosterIds, adds, drops, draftPicks = []) => ({ transactionId: id, type, status: 'complete', at, rosterIds, adds, drops, draftPicks, waiverBudget: type === 'waiver' ? 25 : 0, uncertain: false });
  const tx1 = txBase('multi-trade', 'trade', T1, ['A', 'B', 'C'],
    [{ playerId: 'P1', toHandle: 'B', fromHandle: 'A' }, { playerId: 'P2', toHandle: 'C', fromHandle: 'B' }, { playerId: 'P3', toHandle: 'A', fromHandle: 'C' }],
    [{ playerId: 'P1', fromHandle: 'A' }, { playerId: 'P2', fromHandle: 'B' }, { playerId: 'P3', fromHandle: 'C' }],
    [{ key: 'pick:2027-1-C', originalHandle: 'C', previousOwnerHandle: 'C', ownerHandle: 'A' }]);
  const tx2 = txBase('reacquire', 'trade', T2, ['A', 'B'], [{ playerId: 'P1', toHandle: 'A', fromHandle: 'B' }], [{ playerId: 'P1', fromHandle: 'B' }]);
  const tx3 = txBase('waiver', 'waiver', T3, ['A', 'C'], [{ playerId: 'P4', toHandle: 'C', fromHandle: 'A' }], [{ playerId: 'P4', fromHandle: 'A' }]);
  const tx4 = txBase('release', 'free_agent', T4, ['C'], [], [{ playerId: 'P4', fromHandle: 'C' }]);
  const conflictA = txBase('conflict', 'trade', T3 + 1000, ['A', 'B'], [{ playerId: 'P3', toHandle: 'B', fromHandle: 'A' }], [{ playerId: 'P3', fromHandle: 'A' }]);
  const conflictB = txBase('conflict', 'trade', T3 + 1000, ['B', 'C'], [{ playerId: 'P3', toHandle: 'B', fromHandle: 'C' }], [{ playerId: 'P3', fromHandle: 'C' }]);
  const finalRosters = { A: ['P1', 'P3'], B: [], C: ['P2'] };
  const lc = {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: 'MULTI', leagueName: 'Multi-team Fixture', currentSeason: 2026,
    teamCount: 3, draftRounds: 1, builtAt: BUILT, settings: { start_week: 1, draft_rounds: 1 }, scoringSettings: {}, slots: ['QB', 'RB', 'WR', 'TE'],
    franchiseNames: { A: 'Alpha', B: 'Beta', C: 'Gamma' },
    playerInfo: { P1: { name: 'Player One', position: 'WR', fantasyPos: 'WR' }, P2: { name: 'Player Two', position: 'RB', fantasyPos: 'RB' }, P3: { name: 'Player Three', position: 'TE', fantasyPos: 'TE' }, P4: { name: 'Player Four', position: 'QB', fantasyPos: 'QB' } },
    seasons: [{
      leagueId: 'MULTI', season: 2026, owners, finalRosters, evidence, settings: { start_week: 1 }, slots: ['QB', 'RB', 'WR', 'TE'], draftRounds: 1,
      drafts: [draft], selections,
      transactions: [tx1, tx1, tx2, tx3, tx4, conflictA, conflictB]
    }],
    drafts: [draft], selections,
    currentPicks: [{ assetKey: 'pick:2027-1-C', season: 2027, round: 1, originalHandle: 'C', ownerHandle: 'A', value: 400 }],
    currentTeams: [{ handle: 'A', rosterId: 1, teamName: 'Alpha', rosterPlayers: ['P1', 'P3'] }, { handle: 'B', rosterId: 2, teamName: 'Beta', rosterPlayers: [] }, { handle: 'C', rosterId: 3, teamName: 'Gamma', rosterPlayers: ['P2'] }],
    pricingMeta: { quoteFreshnessDays: 7 }
  };
  const model = AL.buildLifecycle({ lifecycle: lc, allGraded: [], managerPortfolio: new Map(), managerPlayoffPortfolio: new Map(), seasonMetricsByFranchise: new Map() }, { asOf: BUILT });
  eq(model.status, 'ok'); const errorIssues = model.integrity.issues.filter(i => i.severity === 'error');
  eq(errorIssues.length, 1, 'conflicting duplicate is the only error: ' + JSON.stringify(errorIssues));
  ok(model.integrity.issues.some(i => i.code === 'conflicting-duplicate-transaction' && i.severity === 'error'));
  // Exact duplicate transaction applied once; conflicting duplicate applied zero times.
  eq(model.assets['player:P1'].spells.length, 3, 'startup -> B -> reacquire A; duplicate event not repeated');
  eq(model.assets['player:P1'].spells.map(s => s.owner), ['A', 'B', 'A']);
  const p1Spells = model.assets['player:P1'].spells.map(s => AL.getSpellById(model, s.spellId));
  eq(p1Spells.map(s => s.status), ['closed', 'closed', 'open']);
  eq(p1Spells[1].previousSpellId, p1Spells[0].spellId); eq(p1Spells[2].previousSpellId, p1Spells[1].spellId);
  eq(p1Spells[2].owner, 'A');
  eq(model.assets['player:P2'].spells.map(s => s.owner), ['B', 'C']);
  eq(model.assets['player:P2'].spells.map(s => AL.getSpellById(model, s.spellId).status), ['closed', 'open']);
  eq(model.assets['player:P3'].spells.map(s => s.owner), ['C', 'A'], 'conflicting duplicate cannot move P3');
  eq(model.assets['player:P3'].spells.map(s => AL.getSpellById(model, s.spellId).status), ['closed', 'open']);
  eq(model.assets['player:P4'].spells.map(s => s.owner), ['A', 'C']);
  eq(model.assets['player:P4'].spells.every(s => AL.getSpellById(model, s.spellId).status === 'closed'), true, 'waiver then release leaves no open spell');
  const pickSpells = model.assets['pick:2027-1-C'].spells.map(s => AL.getSpellById(model, s.spellId));
  eq(pickSpells.map(s => s.owner), ['C', 'A']);
  eq(pickSpells.map(s => s.status), ['closed', 'open']);
  eq(pickSpells[0].dispositionType, 'trade', 'pick converted custody from original to acquiring team');
  ok(pickSpells[1].snapshotVerified, 'open pick custody reconciles with current pick ledger');
  // Every asset has at most one open spell; no spell chain cycles; all owners present.
  const allSpells = new Map();
  for (const asset of Object.values(model.assets)) {
    const spells = asset.spells.map(s => AL.getSpellById(model, s.spellId));
    spells.forEach(s => allSpells.set(s.spellId, s));
    ok(spells.filter(s => s.status === 'open').length <= 1, asset.assetKey + ' has at most one open spell');
    for (const s of spells) {
      ok(s.owner != null && String(s.owner) !== '', 'spell owner present');
      if (s.previousSpellId) {
        const prev = allSpells.get(s.previousSpellId) || AL.getSpellById(model, s.previousSpellId);
        ok(prev && prev.spellId !== s.spellId, 'previous spell exists and is not self');
      }
    }
    const seen = new Set();
    for (let s = spells.at(-1); s; s = s.previousSpellId ? (allSpells.get(s.previousSpellId) || AL.getSpellById(model, s.previousSpellId)) : null) {
      ok(!seen.has(s.spellId), 'spell chain has no cycle');
      seen.add(s.spellId);
    }
  }
  // Graph edges never duplicate the exact same edge from copied transaction.
  const edges = model.graph.edges.filter(e => e.eventId === 'tx:multi-trade');
  // Whole-package trade links: A gives P1 for {P3, pick} (2), B gives P2 for P1 (1), C gives {P3, pick} for P2 (2).
  eq(edges.length, 5, 'multi-team trade package graph edges');
  eq(model.integrity.duplicateTransactions, 1, 'exact duplicate disclosed once'); eq(model.integrity.conflictingDuplicates, 1, 'conflicting duplicate disclosed once');
  const conflictEdges = model.graph.edges.filter(e => e.eventId === 'tx:conflict');
  eq(conflictEdges.length, 0, 'conflicting transaction produces no edges');
  // Current roster reconciliation reflects final owners.
  ok(model.franchises.A && model.franchises.B && model.franchises.C, 'all franchises represented');
  noNonFinite(model.integrity, 'lifecycle integrity finite');
}

/* 6. Independent expected-wins reference against shared season metrics. */
function scheduleProperty() {
  const ids = [1, 2, 3, 4];
  const row = (rid, mid, points) => ({ roster_id: rid, matchup_id: mid, points, starters: [], players: [], players_points: {} });
  const matchups = new Map([
    [1, [row(1, 1, 100), row(2, 1, 90), row(3, 2, 80), row(4, 2, 70)]],
    [2, [row(1, 3, 70), row(2, 4, 100), row(3, 3, 90), row(4, 4, 80)]]
  ]);
  const input = {
    season: 2026, leagueId: 'SCHED', settings: { start_week: 1, playoff_week_start: 3, league_average_match: 0 },
    slots: ['QB'], matchups, seasonRosters: ids.map(id => ({ roster_id: id })), franchiseMap: { 1: 'f1', 2: 'f2', 3: 'f3', 4: 'f4' }, observedThrough: 2,
    replacementLevels: { QB: 10, RB: 10, WR: 10, TE: 10 }, playersDb: {}
  };
  const sm = Vault.seasonMetrics(input);
  ok(sm.supported);
  const byRoster = Object.fromEntries(sm.rows.map(r => [r.rosterId, r]));
  // Independent all-play expectation over the two scheduled games:
  // team 1 beats all three week 1, loses to all three week 2 => expected 1, actual 1.
  close(byRoster['1'].expectedH2HWins, 1, 'team 1 expected H2H wins reference');
  eq(byRoster['1'].h2h.w, 1); close(byRoster['1'].luck, 0, 'team 1 schedule luck reference');
  // team 2: beats teams 3 and 4 in week 1 (2/3) and all three in week 2 (3/3) = 5/3; actual 1 (loss week 1, win week 2).
  close(byRoster['2'].expectedH2HWins, 5 / 3, 'team 2 expected H2H wins reference');
  eq(byRoster['2'].h2h.w, 1); close(byRoster['2'].luck, -2 / 3);
  // team 3: 1/3 week 1 + 2/3 week 2 = 1; actual 2 (win week 1 vs 4, win week 2 vs 1).
  close(byRoster['3'].expectedH2HWins, 1); eq(byRoster['3'].h2h.w, 2); close(byRoster['3'].luck, 1);
  // team 4: 0 week 1 + 1/3 week 2 (beats team 1 80>70, loses to 2,3) = 1/3; actual 0.
  close(byRoster['4'].expectedH2HWins, 1 / 3); eq(byRoster['4'].h2h.w, 0); close(byRoster['4'].luck, -1 / 3);
  eq(byRoster['4'].allPlay.w, 1); eq(byRoster['4'].allPlay.l, 5);
  // Total expected wins conserved across teams = number of games won per week (4 teams -> 2 games/week).
  const totalExpected = sm.rows.reduce((s, r) => s + r.expectedH2HWins, 0);
  close(totalExpected, 4, 'expected H2H wins conserved across league');
}

(async () => {
  await historyProperty();
  managerEvidenceProperty();
  lifecycleProperty();
  scheduleProperty();
  console.log('PASS foundation property and adversarial checks (' + checks + ' assertions; deterministic seeds)');
})().catch(e => { console.error(e); process.exitCode = 1; });
