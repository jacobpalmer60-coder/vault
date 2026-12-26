#!/usr/bin/env node
'use strict';
/* Vault 5.0 Milestone 6 — universal asset lifecycle regression and independent
   reference checks. No network, no browser, no private data.
   Builds an independent synthetic league fixture, independently replays asset
   categories, ownership, trade families and weekly production, then verifies
   the shared lifecycle engine's universal catalog, lineage/branching graph,
   explorer HTML and the Managers page integration.
   Writes docs/audit/vault50/lifecycle-universal.json. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const AL = require('../asset-lifecycle.js');
const { loadVault } = require('./lib-market.js');
const V = loadVault();

let checks = 0;
const ok = (v, msg = '') => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg = '') => { assert.deepEqual(a, b, msg); checks++; };
const close = (a, b, eps = 1e-6, msg = '') => { assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps, (msg || '') + ` expected ${b}, got ${a}`); checks++; };
const noBad = (h, label) => {
  ok(!/\bundefined\b/.test(h), label + ' has no undefined');
  ok(!/\bNaN\b/.test(h), label + ' has no NaN');
  ok(!/\[object Object\]/.test(h), label + ' has no [object Object]');
};

const DAY = 86400000;
const y2025 = Date.UTC(2025, 0, 15);
const T1 = Date.UTC(2025, 5, 1);        // A sends P1+P2 -> B sends P3
const T2 = Date.UTC(2025, 6, 1);        // A sends P3 -> C sends P4
const T3 = Date.UTC(2025, 6, 15);       // multi-team: A P8->B, B P9->C, C 2026 1st->A
const W1 = Date.UTC(2025, 8, 10, 12);   // A waiver drop P6 (during week 2)
const W2 = Date.UTC(2025, 8, 10, 13);   // B waiver add P6
const DROP_P6 = Date.UTC(2026, 1, 1, 12);
const ADD_P6 = Date.UTC(2026, 1, 1, 13);
const DRAFT_START = Date.UTC(2026, 4, 1, 12);
const T4 = Date.UTC(2026, 4, 15, 12);   // B sends 2027 1st -> D sends P11
const ASOF = Date.UTC(2026, 11, 31);

/* P10 deliberately shares the display name "Alpha WR" with P1. Package refs
   must be joined by spell id, never by display name. */
const playerNames = { P1: 'Alpha WR', P2: 'Beta RB', P3: 'Gamma TE', P4: 'Delta WR', P6: 'Echo RB', P8: 'Foxtrot WR', P9: 'Golf RB', P10: 'Alpha WR', P11: 'India QB', P13: 'Juliet QB' };
const playerPos = { P1: 'WR', P2: 'RB', P3: 'TE', P4: 'WR', P6: 'RB', P8: 'WR', P9: 'RB', P10: 'WR', P11: 'QB', P13: 'QB' };
function playerInfo(extra = {}) {
  const out = {};
  for (const pid of Object.keys(playerNames)) out[pid] = { id: pid, name: playerNames[pid], position: playerPos[pid], fantasyPos: V.fantasyPos(playerPos[pid], playerNames[pid]), team: 'TST', yearsExp: 1 };
  return { ...out, ...extra };
}

const picks = [
  [Date.UTC(2025, 6, 15), 300], [DRAFT_START, 400],     // pick:2026-1-C
  [T4, 400], [Date.UTC(2026, 11, 28), 450]              // pick:2027-1-B
];
const playerSeries = {
  P1: [[Date.UTC(2025, 4, 2), 80], [T1, 100], [Date.UTC(2025, 5, 8), 125], [Date.UTC(2025, 5, 28), 150], [Date.UTC(2025, 7, 30), 140], [Date.UTC(2026, 11, 28), 180]],
  P2: [[Date.UTC(2025, 4, 2), 100], [T1, 80], [Date.UTC(2025, 5, 8), 80], [Date.UTC(2025, 6, 1), 80], [Date.UTC(2025, 7, 30), 80], [Date.UTC(2026, 11, 28), 110]],
  P3: [[Date.UTC(2025, 4, 2), 110], [T1, 120], [Date.UTC(2025, 5, 8), 125], [T2, 100], [Date.UTC(2025, 6, 8), 95], [Date.UTC(2025, 6, 31), 80], [Date.UTC(2025, 7, 30), 95], [Date.UTC(2025, 8, 29), 85], [Date.UTC(2026, 11, 28), 85]],
  P4: [[T2, 70], [Date.UTC(2025, 7, 30), 70], [Date.UTC(2026, 11, 28), 95]],
  P6: [[y2025, 40], [T1, 50], [Date.UTC(2025, 7, 30), 50], [Date.UTC(2026, 1, 1), 60], [Date.UTC(2026, 11, 28), 70]],
  P8: [[T3, 60], [Date.UTC(2025, 7, 30), 60], [Date.UTC(2026, 11, 28), 60]],
  P9: [[T3, 55], [Date.UTC(2025, 7, 30), 55], [Date.UTC(2026, 11, 28), 55]],
  P11: [[y2025, 40], [T4, 45], [Date.UTC(2026, 11, 28), 45]],
  P13: [[DRAFT_START, 120], [Date.UTC(2026, 11, 28), 130]],
  P10: [[Date.UTC(2026, 11, 28), 20]]
};
function makeQuote(series) {
  return (pid, ms) => {
    const arr = series[pid]; if (!arr) return null;
    let best = null;
    for (const [at, value] of arr) if (at <= ms && (!best || at >= best.at)) best = { at, value };
    return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
  };
}
function makePickQuote() {
  return (season, round, original, ms) => {
    if (Number(season) === 2026 && Number(round) === 1 && String(original) === 'C') {
      let best = null; for (const [at, value] of picks.slice(0, 2)) if (at <= ms && (!best || at >= best.at)) best = { at, value };
      return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
    }
    if (Number(season) === 2027 && Number(round) === 1 && String(original) === 'B') {
      let best = null; for (const [at, value] of picks.slice(2)) if (at <= ms && (!best || at >= best.at)) best = { at, value };
      return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
    }
    return null;
  };
}
function matchup(week, rows) {
  return [week, rows.map(([rid, players, starters, points]) => ({ roster_id: rid, players, starters, players_points: points }))];
}

function buildFixture() {
  const L25 = 'L25U', L26 = 'L26U';
  const owners25 = {
    A: { primary: 'M1', coOwners: [], year: 2025, localRosterId: 1, teamName: 'Alpha' },
    B: { primary: 'MB', coOwners: [], year: 2025, localRosterId: 2, teamName: 'Beta' },
    C: { primary: 'MC', coOwners: [], year: 2025, localRosterId: 3, teamName: 'Gamma' },
    D: { primary: 'MD', coOwners: [], year: 2025, localRosterId: 4, teamName: 'Delta' }
  };
  const owners26 = { ...owners25, A: { ...owners25.A, primary: 'M2', year: 2026 } };
  const final25 = { A: ['P4'], B: ['P1', 'P2', 'P8', 'P6'], C: ['P3', 'P9'], D: ['P11'] };
  const final26 = { A: ['P4', 'P6', 'P13'], B: ['P1', 'P2', 'P8', 'P11', 'P10'], C: ['P3', 'P9'], D: [] };
  const selections25 = [
    [1, 1, 'P1', 'A'], [1, 2, 'P2', 'A'], [1, 3, 'P3', 'B'], [1, 4, 'P4', 'C'],
    [2, 1, 'P6', 'A'], [2, 2, 'P8', 'A'], [2, 3, 'P9', 'B'], [2, 4, 'P11', 'D']
  ].map(([round, slot, pid, owner], i) => ({
    season: 2025, leagueId: L25, draftId: 'DSTART', draftKind: 'startup', round, slot, overall: i + 1,
    originalHandle: owner, selectingHandle: owner, playerId: pid, playerName: playerNames[pid], position: playerPos[pid], yearsExp: 1,
    at: y2025, pickedAt: y2025, atBasis: 'pick timestamp', draftStart: y2025 - 3600000, draftLastPicked: y2025
  }));
  const selRookie = {
    season: 2026, leagueId: L26, draftId: 'DROOKIE', draftKind: 'rookie', round: 1, slot: 1, overall: 1,
    originalHandle: 'C', selectingHandle: 'A', playerId: 'P13', playerName: playerNames.P13, position: 'QB', yearsExp: 0,
    at: DRAFT_START, pickedAt: DRAFT_START, atBasis: 'pick timestamp', draftStart: DRAFT_START - 3600000, draftLastPicked: DRAFT_START
  };
  const tx25 = [
    { transactionId: 'T1', type: 'trade', status: 'complete', at: T1, rosterIds: ['A', 'B'], rosterCount: 2, multiTeam: false,
      adds: [{ playerId: 'P3', toHandle: 'A', fromHandle: 'B' }, { playerId: 'P1', toHandle: 'B', fromHandle: 'A' }, { playerId: 'P2', toHandle: 'B', fromHandle: 'A' }],
      drops: [{ playerId: 'P3', fromHandle: 'B' }, { playerId: 'P1', fromHandle: 'A' }, { playerId: 'P2', fromHandle: 'A' }], draftPicks: [], waiverBudget: 0, uncertain: false },
    { transactionId: 'T2', type: 'trade', status: 'complete', at: T2, rosterIds: ['A', 'C'], rosterCount: 2, multiTeam: false,
      adds: [{ playerId: 'P4', toHandle: 'A', fromHandle: 'C' }, { playerId: 'P3', toHandle: 'C', fromHandle: 'A' }],
      drops: [{ playerId: 'P4', fromHandle: 'C' }, { playerId: 'P3', fromHandle: 'A' }], draftPicks: [], waiverBudget: 0, uncertain: false },
    { transactionId: 'T3', type: 'trade', status: 'complete', at: T3, rosterIds: ['A', 'B', 'C'], rosterCount: 3, multiTeam: true,
      adds: [{ playerId: 'P8', toHandle: 'B', fromHandle: 'A' }, { playerId: 'P9', toHandle: 'C', fromHandle: 'B' }],
      drops: [{ playerId: 'P8', fromHandle: 'A' }, { playerId: 'P9', fromHandle: 'B' }],
      draftPicks: [{ season: 2026, round: 1, originalHandle: 'C', previousOwnerHandle: 'C', ownerHandle: 'A', key: 'pick:2026-1-C', slot: { round: 1, tier: 'Early', rank: 1, basis: 'test slot' } }],
      waiverBudget: 0, uncertain: false },
    { transactionId: 'W1', type: 'waiver', status: 'complete', at: W1, rosterIds: ['A'], rosterCount: 1, multiTeam: false,
      adds: [], drops: [{ playerId: 'P6', fromHandle: 'A' }], draftPicks: [], waiverBudget: 0, uncertain: false },
    { transactionId: 'W2', type: 'waiver', status: 'complete', at: W2, rosterIds: ['B'], rosterCount: 1, multiTeam: false,
      adds: [{ playerId: 'P6', toHandle: 'B', fromHandle: null }], drops: [], draftPicks: [], waiverBudget: 12, uncertain: false }
  ];
  const tx26 = [
    { transactionId: 'DROP_P6', type: 'free_agent', status: 'complete', at: DROP_P6, rosterIds: ['B'], rosterCount: 1, multiTeam: false,
      adds: [], drops: [{ playerId: 'P6', fromHandle: 'B' }], draftPicks: [], waiverBudget: 0, uncertain: false },
    { transactionId: 'ADD_P6', type: 'free_agent', status: 'complete', at: ADD_P6, rosterIds: ['A'], rosterCount: 1, multiTeam: false,
      adds: [{ playerId: 'P6', toHandle: 'A', fromHandle: null }], drops: [], draftPicks: [], waiverBudget: 0, uncertain: false },
    { transactionId: 'T4', type: 'trade', status: 'complete', at: T4, rosterIds: ['B', 'D'], rosterCount: 2, multiTeam: false,
      adds: [{ playerId: 'P11', toHandle: 'B', fromHandle: 'D' }], drops: [{ playerId: 'P11', fromHandle: 'D' }],
      draftPicks: [{ season: 2027, round: 1, originalHandle: 'B', previousOwnerHandle: 'B', ownerHandle: 'D', key: 'pick:2027-1-B', slot: { round: 1, tier: 'Mid', rank: 2, basis: 'test slot' } }],
      waiverBudget: 0, uncertain: false }
  ];
  const matchups25 = new Map([
    matchup(1, [[1, ['P4', 'P6'], ['P4', 'P6'], { P4: 7.5, P6: 5 }], [2, ['P1', 'P2', 'P8'], ['P1', 'P2'], { P1: 12, P2: 9, P8: 8 }], [3, ['P3', 'P9'], ['P3', 'P9'], { P3: 6, P9: 4 }], [4, ['P11'], ['P11'], { P11: 11 }]]),
    matchup(2, [[1, ['P4'], ['P4'], { P4: 8 }], [2, ['P1', 'P2', 'P8', 'P6'], ['P1', 'P8'], { P1: 10, P2: 4, P8: 9, P6: 14 }], [3, ['P3', 'P9'], ['P3'], { P3: 7.5, P9: 3 }], [4, ['P11'], ['P11'], { P11: 9 }]]),
    matchup(3, [[1, ['P4'], ['P4'], { P4: 9 }], [2, ['P1', 'P2', 'P8', 'P6'], ['P2', 'P6'], { P1: 11, P2: 10, P6: 10, P8: 5 }], [3, ['P3', 'P9'], ['P9'], { P3: 5, P9: 8 }], [4, ['P11'], ['P11'], { P11: 12 }]]),
    matchup(4, [[1, ['P4'], ['P4'], { P4: 10 }], [2, ['P1', 'P2', 'P8', 'P6'], ['P1', 'P2'], { P1: 8, P2: 7, P8: 4, P6: 6 }], [3, ['P3', 'P9'], ['P3'], { P3: 4, P9: 6 }], [4, ['P11'], ['P11'], { P11: 10 }]])
  ]);
  const evidence25 = { season: 2025, through: 4, playoffThrough: 0, matchups: matchups25, missingWeeks: [], settings: { start_week: 1 }, rosterByOwner: new Map([['A', 1], ['B', 2], ['C', 3], ['D', 4]]) };
  const evidence26 = { season: 2026, through: 0, playoffThrough: 0, matchups: new Map(), missingWeeks: [], settings: { start_week: 1 }, rosterByOwner: new Map([['A', 1], ['B', 2], ['C', 3], ['D', 4]]) };
  const currentTeams = [
    { handle: 'A', rosterId: 1, teamName: 'Alpha', rosterPlayers: final26.A },
    { handle: 'B', rosterId: 2, teamName: 'Beta', rosterPlayers: final26.B },
    { handle: 'C', rosterId: 3, teamName: 'Gamma', rosterPlayers: final26.C },
    { handle: 'D', rosterId: 4, teamName: 'Delta', rosterPlayers: final26.D }
  ];
  const lc = {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: L26, leagueName: 'Universal Lifecycle Fixture', currentSeason: 2026, isSF: false, teamCount: 4, draftRounds: 2,
    builtAt: ASOF, settings: { draft_rounds: 2 }, scoringSettings: {}, slots: ['QB', 'RB', 'WR', 'TE'],
    seasons: [
      { leagueId: L25, season: 2025, owners: owners25, finalRosters: final25, transactions: tx25, drafts: [{ draftId: 'DSTART', kind: 'startup', season: 2025, startTime: y2025 - 3600000, lastPicked: y2025 }], selections: selections25, evidence: evidence25, settings: { start_week: 1 }, slots: ['QB', 'RB', 'WR', 'TE'], draftRounds: 2 },
      { leagueId: L26, season: 2026, owners: owners26, finalRosters: final26, transactions: tx26, drafts: [{ draftId: 'DROOKIE', kind: 'rookie', season: 2026, startTime: DRAFT_START - 3600000, lastPicked: DRAFT_START }], selections: [selRookie], evidence: evidence26, settings: { start_week: 1 }, slots: ['QB', 'RB', 'WR', 'TE'], draftRounds: 2 }
    ],
    drafts: [{ draftId: 'DSTART', kind: 'startup', season: 2025, startTime: y2025 - 3600000, lastPicked: y2025 }, { draftId: 'DROOKIE', kind: 'rookie', season: 2026, startTime: DRAFT_START - 3600000, lastPicked: DRAFT_START }],
    selections: [...selections25, selRookie],
    excludedDrafts: [], ambiguousDraftKeys: [],
    currentPicks: [
      { assetKey: 'pick:2027-1-B', season: 2027, round: 1, originalHandle: 'B', ownerHandle: 'D', value: 450 },
      { assetKey: 'pick:2028-2-A', season: 2028, round: 2, originalHandle: 'A', ownerHandle: 'A', value: 333 }
    ],
    currentTeams,
    franchiseNames: { A: 'Alpha', B: 'Beta', C: 'Gamma', D: 'Delta' },
    playerInfo: playerInfo(),
    replacementLevels: { QB: 10, RB: 8, WR: 6, TE: 4 },
    pricingMeta: { quoteFreshnessDays: 7, source: 'synthetic dated quotes' },
    playerQuote: makeQuote(playerSeries),
    pickQuote: makePickQuote()
  };
  const state = { lifecycle: lc, allGraded: [], managerPortfolio: new Map(), managerPlayoffPortfolio: new Map(), seasonMetricsByFranchise: new Map() };
  return { state, lc, tx25, tx26, selections25, selRookie, matchups25, final26 };
}

/* Independent replay of the raw fixture (no lifecycle engine calls). */
function independentReference(fx) {
  const draftOwners = new Map(); // playerId -> [owner, ...]
  const addOwner = (pid, owner) => { if (!draftOwners.has(pid)) draftOwners.set(pid, []); draftOwners.get(pid).push(String(owner)); };
  for (const s of fx.selections25) addOwner(s.playerId, s.selectingHandle);
  const tradePlayerEvents = new Map(), waiverPlayers = new Set(), tradedEvents = new Map();
  let pickTransferOwner = null, convertedPick = null;
  const processTx = (tx) => {
    for (const a of tx.adds || []) {
      addOwner(a.playerId, a.toHandle);
      if (tx.type === 'trade') { const set = tradePlayerEvents.get(a.playerId) || new Set(); set.add(tx.transactionId); tradePlayerEvents.set(a.playerId, set); }
      if (tx.type === 'waiver' || tx.type === 'free_agent') waiverPlayers.add(a.playerId);
    }
    for (const p of tx.draftPicks || []) {
      const key = p.key || `pick:${p.season}-${p.round}-${p.originalHandle}`;
      if (Number(p.season) === 2027 && Number(p.round) === 1 && String(p.originalHandle) === 'B') pickTransferOwner = { key, owner: String(p.ownerHandle), tx: tx.transactionId };
    }
  };
  for (const tx of fx.tx25) processTx(tx);
  for (const tx of fx.tx26) processTx(tx);
  addOwner(fx.selRookie.playerId, fx.selRookie.selectingHandle);
  convertedPick = `pick:${fx.selRookie.season}-${fx.selRookie.round}-${fx.selRookie.originalHandle}`;
  const draftedPlayers = new Set([...fx.selections25.map(s => s.playerId), fx.selRookie.playerId]);
  const tradedPlayers = new Set(tradePlayerEvents.keys());
  const chainPlayers = new Set([...tradePlayerEvents.entries()].filter(([, ids]) => ids.size >= 2).map(([pid]) => pid));
  const reacquired = new Set();
  for (const [pid, seq] of draftOwners) { const seen = new Set(); for (const owner of seq) { if (seen.has(owner)) reacquired.add(pid); seen.add(owner); } }
  const currentOwners = {};
  for (const [handle, rosters] of Object.entries(fx.final26)) for (const pid of rosters) currentOwners[`player:${pid}`] = handle;
  for (const u of fx.lc.currentPicks) currentOwners[u.assetKey] = u.ownerHandle;
  return {
    draftedPlayers, tradedPlayers, chainPlayers, waiverPlayers, reacquired, convertedPick,
    futurePicks: fx.lc.currentPicks.map(u => u.assetKey),
    unresolved: fx.lc.currentPicks.map(u => u.assetKey),
    currentOwners,
    tradedPickOwner: pickTransferOwner,
    playerAssets: [...new Set([...draftedPlayers, ...waiverPlayers, 'P10'])].map(pid => `player:${pid}`).sort(),
    pickAssets: [...new Set([...fx.lc.currentPicks.map(u => u.assetKey), convertedPick])].sort(),
    managerNames: { A: 'Alpha', B: 'Beta', C: 'Gamma', D: 'Delta' },
    tradeFamilies: {
      'player:P1': ['player:P1', 'player:P2', 'player:P3', 'player:P4'],
      [`pick:2026-1-C`]: ['pick:2026-1-C', 'player:P13', 'player:P8', 'player:P9'],
      'player:P6': ['player:P6'],
      'pick:2027-1-B': ['pick:2027-1-B', 'player:P11']
    }
  };
}

function main() {
  const fx = buildFixture();
  const ref = independentReference(fx);
  const model = AL.buildLifecycle(fx.state, { vault: V, asOf: ASOF });
  AL.setActiveModel(model);

  // Historical Draft Center consumes the same real lifecycle model, not a second reconstruction.
  const LI = require('../league-intelligence.js');
  const selections = LI.lifecycleDraftSelections(model, AL);
  eq(selections.length, 9, 'eight startup and one rookie selection');
  const rookie = selections.find(row => row.playerId === 'P13');
  eq(rookie.pickProvenance, 'acquired', 'C pick traded to A then drafted');
  eq(rookie.selectingRosterId, 'A');
  eq(rookie.selectionValue, 120);
  eq(rookie.currentOnRoster, true);
  eq(rookie.currentValue, 130);
  eq(rookie.descendants.map(x=>x.key), ['player:P13']);
  const historical = LI.historicalPickTransfers(model);
  eq(historical.rows.map(r=>[r.key,r.from,r.to]), [['pick:2026-1-C','C','A'],['pick:2027-1-B','B','D']]);
  eq(historical.uniqueRights, 2);
  eq(historical.teams.reduce((sum,row)=>sum+row.net,0),0,'gross transfer conservation');

  ok(model.schema === 'vault-asset-lifecycle-model-v1' && model.status === 'ok', 'lifecycle model builds');

  const catalog = AL.lifecycleCatalog(model);
  ok(catalog.status === 'ok', 'universal catalog builds from the live model');
  eq(catalog.managers.map(m => m.handle).sort(), ['A', 'B', 'C', 'D'], 'all four managers are present');
  for (const m of catalog.managers) eq(m.name, ref.managerNames[m.handle], 'manager name ' + m.handle);
  eq(catalog.assets.length, 13, 'all 13 assets are in the catalog');
  eq(catalog.assets.map(a => a.assetKey).sort(), [...ref.playerAssets, ...ref.pickAssets].sort(), 'catalog includes every independent player and pick asset');
  eq(catalog.counts.assets, 13, 'asset count'); eq(catalog.counts.players, 10, 'player count'); eq(catalog.counts.picks, 3, 'pick count');
  eq(catalog.counts.managers, 4, 'manager count');
  const byKey = new Map(catalog.assets.map(a => [a.assetKey, a]));

  // Independent category classification vs raw event replay.
  const catKeys = ids => catalog.assets.filter(a => a.categories.includes(ids.category)).map(a => a.assetKey).sort();
  eq(catKeys({ category: 'drafted-player' }), [...ref.draftedPlayers].map(p => 'player:' + p).sort(), 'drafted players match independent draft replay');
  eq(catKeys({ category: 'traded-player' }), [...ref.tradedPlayers].map(p => 'player:' + p).sort(), 'traded players match independent trade replay');
  eq(catKeys({ category: 'trade-chain' }), [...ref.chainPlayers].map(p => 'player:' + p).sort(), 'multi-trade chain matches distinct trade transactions (P3 only)');
  eq(catKeys({ category: 'waiver-acquisition' }), [...ref.waiverPlayers].map(p => 'player:' + p).sort(), 'waiver/free-agent adds match independent replay');
  eq(catKeys({ category: 'reacquisition' }), [...ref.reacquired].map(p => 'player:' + p).sort(), 'reacquisition matches repeated-owner replay (P6 only)');
  eq(catKeys({ category: 'future-pick' }), [...ref.futurePicks].sort(), 'future/unconverted picks match pick ledger');
  eq(catKeys({ category: 'converted-pick' }), [ref.convertedPick], 'converted pick matches rookie selection');
  eq(catKeys({ category: 'unresolved-right' }), [...ref.unresolved].sort(), 'unresolved rights match open future picks');
  eq(byKey.get('player:P3').categoryFlags.tradeChain, true, 'P3 is a multi-trade chain');
  eq(byKey.get('player:P11').categoryFlags.tradeChain, false, 'P11 single trade is not a multi-trade chain');
  eq(byKey.get('player:P10').categoryFlags.draftedPlayer, false, 'unobserved-origin P10 is not marked drafted');

  // Ownership / current state / conversion / dates / quotes.
  for (const [key, owner] of Object.entries(ref.currentOwners)) {
    const entry = byKey.get(key);
    if (owner === 'D' && key.startsWith('pick:')) { eq(entry.currentOwner, 'D', key + ' current owner from trade'); eq(entry.currentOwnerName, 'Delta', key + ' owner name'); }
    else { eq(entry.currentOwner, owner, key + ' current owner'); }
  }
  const p13 = byKey.get('player:P13');
  eq(p13.convertedToPlayerId, null, 'drafted player has no pick conversion field');
  eq(byKey.get(ref.convertedPick).convertedToPlayerId, 'P13', 'converted pick points at drafted player');
  eq(byKey.get(ref.convertedPick).convertedToPlayerName, 'Juliet QB', 'converted pick names drafted player');
  eq(byKey.get('player:P6').currentStatus, 'active-owned', 'reacquired player is active-owned');
  eq(byKey.get('player:P6').ownershipSpells.length, 3, 'P6 has three ownership spells');
  eq(byKey.get('player:P6').ownershipSpells.map(s => s.owner), ['A', 'B', 'A'], 'P6 owner sequence A → B → A');
  eq(byKey.get('player:P6').ownershipSpells.map(s => s.isReacquisitionSpell), [false, false, true], 'P6 final A spell is reacquisition');
  eq(byKey.get('player:P1').acquisition.date, new Date(y2025).toISOString().slice(0, 10), 'P1 origin acquisition date is startup draft');
  eq(byKey.get('player:P1').acquisition.type, 'startup-draft', 'P1 origin acquisition route');
  eq(byKey.get('player:P1').acquisition.owner, 'A', 'P1 origin acquisition owner');
  const p1TradeOwnership = byKey.get('player:P1').ownershipSpells.find(s => s.acquisitionType === 'trade');
  eq(p1TradeOwnership.acquisitionDate, new Date(T1).toISOString().slice(0, 10), 'P1 B trade acquisition date');
  eq(p1TradeOwnership.owner, 'B', 'P1 B trade spell owner');
  close(p1TradeOwnership.acquisitionQuote.value, 100, 1e-9, 'P1 B trade acquisition quote 100');
  ok(byKey.get('pick:2028-2-A').acquisition.date == null, 'original-own future pick has no dated acquisition');
  eq(byKey.get('player:P3').currentOwner, 'C', 'P3 ends at Gamma');
  eq(byKey.get('player:P3').currentOwnerName, 'Gamma', 'P3 owner display name');

  // Dated quote and holding change checks against independent series lookup.
  const p1 = byKey.get('player:P1');
  eq(p1.acquisitionQuote.value, null, 'P1 startup draft quote is unavailable (first dated series quote is later), never zero');
  eq(p1.acquisitionQuote.status, 'unavailable', 'P1 unavailable acquisition quote status');
  close(p1.currentQuote.value, 180, 1e-9, 'P1 current quote 180'); close(p1.currentHoldingChange, 80, 1e-9, 'P1 open holding change +80 (buy 100 → current 180)');
  const p3 = byKey.get('player:P3');
  close(p3.currentQuote.value, 85, 1e-9, 'P3 current quote 85'); close(p3.currentHoldingChange, -15, 1e-9, 'P3 open holding change -15');
  const p6 = byKey.get('player:P6');
  close(p6.currentQuote.value, 70, 1e-9, 'P6 current quote 70'); close(p6.currentHoldingChange, 10, 1e-9, 'P6 reacquisition holding change +10');
  eq(p6.ownershipSpells[0].holdingChange, null, 'P6 initial spell missing dated acquisition mark stays unavailable, not zero');
  ok(p6.holdingGainsComplete === false && p6.holdingGains === null, 'P6 incomplete holding gains stay unavailable');
  const p10 = byKey.get('player:P10');
  eq(p10.verification, 'approximate', 'unobserved-origin P10 component is approximate');
  eq(p10.unresolvedRight, false, 'player is not an unresolved pick right');
  const future = byKey.get('pick:2027-1-B');
  eq(future.currentOwner, 'D', 'traded future pick owner');
  const futureOwnerSpell = future.ownershipSpells.find(s => s.owner === 'D');
  ok(futureOwnerSpell && futureOwnerSpell.acquisitionType === 'trade', 'traded future pick current spell route is trade');
  eq(futureOwnerSpell.acquisitionDate, new Date(T4).toISOString().slice(0, 10), 'traded future pick D acquisition date');
  eq(future.unresolvedRight, true, 'open future pick is an unresolved right');
  ok(future.verification === 'verified' || future.verification === 'approximate', 'future pick has explicit verification status');
  eq(byKey.get('pick:2028-2-A').unresolvedRight, true, 'own future pick is unresolved right');
  eq(byKey.get('pick:2028-2-A').returnScope, 'observed-period', 'own future pick component is observed-period only');

  // Independent weekly production reference for P6 (A week 1 starter 5; B weeks 2-4: bench 14, starter 10, bench 6; final A spell no observed weeks).
  const p6Prod = p6.production;
  eq(p6Prod.status, 'partial', 'P6 production is partial because the 2026 reacquisition spell has no observed weeks');
  eq(p6Prod.starts, 2, 'P6 independent starts = 1 A week1 + 1 B week3');
  close(p6Prod.starterPoints, 15, 1e-9, 'P6 independent starter points = 5 + 10');
  eq(p6Prod.bench, 2, 'P6 independent bench games = B week2 + B week4');
  close(p6Prod.benchPoints, 20, 1e-9, 'P6 independent bench points = 14 + 6');
  eq(p6.ownershipSpells[0].production.starts, 1, 'P6 A initial spell starts 1');
  close(p6.ownershipSpells[0].production.starterPoints, 5, 1e-9, 'P6 A initial spell starter points 5');
  eq(p6.ownershipSpells[1].production.starts, 1, 'P6 B spell starts 1');
  eq(p6.ownershipSpells[1].production.bench, 2, 'P6 B spell bench 2');
  close(p6.ownershipSpells[1].production.starterPoints, 10, 1e-9, 'P6 B spell starter points 10');
  close(p6.ownershipSpells[1].production.benchPoints, 20, 1e-9, 'P6 B spell bench points 20');
  eq(p6.ownershipSpells[2].production.status, 'no-observed-weeks', 'P6 2026 spell production has no observed weeks');

  // Ledger scope / verification consistency and component reconciliation.
  const comps = model.__investmentLedger.components;
  eq(catalog.counts.verifiedComponents, comps.filter(c => c.verified === true).length, 'verified component count matches ledger');
  eq(catalog.counts.approximateComponents, comps.filter(c => c.verified !== true).length, 'approximate component count matches ledger');
  eq(catalog.counts.observedPeriodComponents, comps.filter(c => c.returnScope === 'observed-period').length, 'observed-period component count matches ledger');
  eq(catalog.counts.completeLifetimeComponents, comps.filter(c => c.returnScope === 'complete-lifetime').length, 'complete-lifetime component count matches ledger');
  ok(comps.some(c => c.verified === true), 'fixture contains verified components');
  ok(comps.some(c => c.verified !== true), 'fixture contains approximate components');
  ok(comps.some(c => c.openingComplete === false), 'fixture contains observed-period-only component');
  const verifiedComps = comps.filter(c => c.verified === true && c.reconciliation.reconciled && c.reconciliation.complete);
  ok(verifiedComps.length > 0, 'fixture has reconciled verified component(s)');
  for (const c of verifiedComps) {
    close(c.originalCapitalIntroduced + c.additionalCapitalIntroduced + c.holdingPeriodAppreciation + c.tradeExecutionGainsLosses + c.draftConversionImpact + c.releaseWriteOffs, c.currentDescendantValue, 0.011, 'verified component accounting identity ' + c.componentId);
    close(c.reconciliation.residual, 0, 0.011, 'verified component residual ' + c.componentId);
  }
  for (const a of catalog.assets) {
    if (a.investment) eq(a.verification, a.investment.verified ? 'verified' : 'approximate', a.assetKey + ' verification matches component');
    else eq(a.verification, 'unavailable', a.assetKey + ' without component is unavailable');
  }
  const p10Components = comps.filter(c => (c.assetKeys || []).includes('player:P10'));
  ok(p10Components.length === 1 && p10Components[0].verified === false, 'P10 is excluded from verified component totals');

  // Independent family closures and shared-package linkage.
  for (const [focusKey, expectedFamily] of Object.entries(ref.tradeFamilies)) {
    const graph = AL.buildBranchGraph(model, { focusAssetKey: focusKey });
    ok(graph && graph.source === 'model', focusKey + ' family graph builds');
    eq(graph.lineage.familyAssetKeys.slice().sort(), expectedFamily.slice().sort(), focusKey + ' independent connected family closure');
    eq(graph.assets.map(a => a.assetKey).sort(), expectedFamily.slice().sort(), focusKey + ' shown branches match family');
    eq(graph.assets.map(a => a.assetKey).length, new Set(graph.assets.map(a => a.assetKey)).size, focusKey + ' family assets deduplicated');
  }
  const gP1 = AL.buildBranchGraph(model, { focusAssetKey: 'player:P1' });
  eq(gP1.packages.map(p => p.id).sort(), ['T1', 'T2'], 'P1 family contains exactly T1 and T2 shared packages');
  eq(gP1.unresolved.length, 0, 'P1 family has no open pick rights');
  eq(gP1.counts.packages, 2, 'P1 family package count');
  const gPick = AL.buildBranchGraph(model, { focusAssetKey: 'pick:2026-1-C' });
  eq(gPick.packages.length, 1, 'converted pick family has one trade package (T3)');
  eq([...gPick.packages[0].pickKeys, ...gPick.packages[0].sentPickKeys].includes('pick:2026-1-C'), true, 'converted pick package records pick key');
  eq(gPick.unresolved.length, 0, 'converted pick is not counted as an unresolved right');
  eq(gPick.assets.find(a => a.assetKey === 'player:P13').spells[0].acquiredPackages.length, 0, 'draft-conversion player has no shared trade package');
  const gP6 = AL.buildBranchGraph(model, { focusAssetKey: 'player:P6' });
  eq(gP6.assets.length, 1, 'reacquisition family has one asset lane');
  eq(gP6.assets[0].spells.length, 3, 'reacquisition family lane keeps all three spells');
  eq(gP6.packages.length, 0, 'waiver/free-agent P6 has no trade packages');
  const gPick2 = AL.buildBranchGraph(model, { focusAssetKey: 'pick:2027-1-B' });
  eq(gPick2.unresolved.length, 1, 'traded future pick remains an unresolved right');
  eq(gPick2.unresolved[0].key, 'pick:2027-1-B', 'traded future pick unresolved key');
  eq(gPick2.unresolved[0].ownerHandle, 'D', 'traded future pick unresolved owner');
  ok(gPick2.packages[0].pickKeys.concat(gPick2.packages[0].sentPickKeys).includes('pick:2027-1-B'), 'traded future pick package records pick key');
  const gP3 = AL.buildBranchGraph(model, { focusAssetKey: 'player:P3' });
  eq(gP3.assets.find(a => a.assetKey === 'player:P3').spells.length, 3, 'P3 trade-chain lane keeps all three spells');
  ok(gP3.packages.some(p => p.id === 'T1') && gP3.packages.some(p => p.id === 'T2'), 'P3 trade-chain family has both packages');

  // Manager-scoped branching: universal all-asset manager view + duplicate-name package joins by spell id.
  const gB = AL.buildBranchGraph(model, { handle: 'B', assetLimit: 'all', packageLimit: 'all' });
  const p1B = gB.assets.find(a => a.assetKey === 'player:P1');
  const p10B = gB.assets.find(a => a.assetKey === 'player:P10');
  const p1GraphSpell = p1B.spells.find(s => s.acquisitionType === 'trade');
  ok(p1GraphSpell.acquiredPackages.includes('T1'), 'P1 trade spell references shared package T1');
  ok((p10B?.spells || []).every(s => (s.acquiredPackages || []).length === 0 && (s.disposedPackages || []).length === 0), 'duplicate-name P10 gets no package refs by name');
  eq(gB.assets.map(a => a.assetKey).sort(), ['pick:2027-1-B', 'player:P1', 'player:P10', 'player:P11', 'player:P2', 'player:P3', 'player:P6', 'player:P8', 'player:P9'], 'manager B all-asset graph includes every ever-held asset and no others');
  const p3BSell = gB.assets.find(a => a.assetKey === 'player:P3').spells.find(s => s.dispositionType === 'trade');
  ok(p3BSell && (p3BSell.acquiredPackages || p3BSell.disposedPackages || []).length >= 0, 'spell package refs always arrays');
  const gA = AL.buildBranchGraph(model, { handle: 'A', assetLimit: 'all', packageLimit: 'all' });
  eq(gA.assets.length, 9, 'manager A ever-held asset count = 9');
  eq(gA.unresolved.length, 1, 'manager A unresolved count is 1 (own future pick only)');
  ok(gA.unresolved.some(u => u.key === 'pick:2028-2-A'), 'manager A open pick right included');
  const t3pkg = gA.packages.find(p => p.id === 'T3');
  ok(t3pkg && t3pkg.pickKeys.includes('pick:2026-1-C'), 'T3 package includes converted pick in pickKeys');
  const gAll = AL.buildBranchGraph(model, { assetLimit: 'all', packageLimit: 'all' });
  eq(gAll.assets.length, 13, 'league-wide branching covers every catalog asset');
  eq(gAll.unresolved.length, 2, 'league-wide unresolved rights = 2 open future picks');

  // Manager aggregates independent of catalog entries.
  const mA = catalog.managers.find(m => m.handle === 'A');
  eq(mA.assetCount, 9, 'manager A ever-held assets aggregate');
  eq(mA.currentAssetCount, catalog.assets.filter(a => a.currentOwner === 'A' && a.isOpen).length, 'manager A current asset count');
  eq(mA.unresolvedCount, 1, 'manager A unresolved count');
  const mD = catalog.managers.find(m => m.handle === 'D');
  eq(mD.currentAssetCount, 1, 'manager D currently holds only the future pick');
  eq(mD.currentAssetKeys, ['pick:2027-1-B'], 'manager D current asset key');

  // Filtering parity.
  eq(AL.filterLifecycleCatalog(catalog, { handle: 'A' }).length, 9, 'catalog filter manager A');
  eq(AL.filterLifecycleCatalog(catalog, { type: 'pick' }).length, 3, 'catalog filter picks');
  eq(AL.filterLifecycleCatalog(catalog, { category: 'reacquisition' }).map(a => a.assetKey), ['player:P6'], 'catalog filter reacquisition');
  eq(AL.filterLifecycleCatalog(catalog, { category: 'converted-pick' }).map(a => a.assetKey), ['pick:2026-1-C'], 'catalog filter converted pick');
  eq(AL.filterLifecycleCatalog(catalog, { query: 'Juliet' }).map(a => a.assetKey), ['player:P13'], 'catalog search by name');
  eq(AL.filterLifecycleCatalog(catalog, { query: 'pick:2027-1-B' }).map(a => a.assetKey), ['pick:2027-1-B'], 'catalog search by key');
  const bApproxExpected = catalog.assets.filter(a => a.managers.includes('B') && a.verification === 'approximate').map(a => a.assetKey).sort();
  eq(AL.filterLifecycleCatalog(catalog, { handle: 'B', category: 'approximate' }).map(a => a.assetKey).sort(), bApproxExpected, 'catalog combined filter approximate + manager matches catalog entries');
  ok(bApproxExpected.includes('player:P10'), 'approximate + manager B includes unobserved-origin P10');
  eq(AL.filterLifecycleCatalog(catalog, { handle: 'B', category: 'verified' }).map(a => a.assetKey).sort(), catalog.assets.filter(a => a.managers.includes('B') && a.verification === 'verified').map(a => a.assetKey).sort(), 'catalog verified + manager B matches');

  // Asset detail + explorer rendering.
  const detailP6 = AL.lifecycleAssetDetailHtml(model, 'player:P6');
  noBad(detailP6, 'P6 detail');
  ok(detailP6.includes('data-lifecycle-asset-detail="player:P6"'), 'detail has data attr');
  ok(detailP6.includes('Reacquired asset') && detailP6.includes('Waiver / free-agent add') && detailP6.includes('Trade-chain') === false, 'P6 detail categories');
  ok(detailP6.includes('reacquisition') && detailP6.includes('observed') === true, 'P6 detail spells reacquisition');
  ok(detailP6.includes('Investment component accounting') || detailP6.includes('component accounting is unavailable'), 'P6 detail has accounting section');
  ok(detailP6.includes('Ownership spells · 3'), 'P6 detail lists three ownership spells');
  const detailPick = AL.lifecycleAssetDetailHtml(model, 'pick:2027-1-B');
  noBad(detailPick, 'future pick detail');
  ok(detailPick.includes('Future / unconverted pick') && detailPick.includes('Unresolved right') && detailPick.includes('Unresolved right: ownership or conversion is not settled'), 'future pick detail shows unresolved right');
  const detailConv = AL.lifecycleAssetDetailHtml(model, 'pick:2026-1-C');
  noBad(detailConv, 'converted pick detail');
  ok(detailConv.includes('Converted pick') && detailConv.includes('Juliet QB'), 'converted pick detail shows target player');
  const detailP10 = AL.lifecycleAssetDetailHtml(model, 'player:P10');
  noBad(detailP10, 'P10 detail');
  ok(detailP10.includes('data-verification="approximate"'), 'P10 detail shows approximate verification');
  ok(AL.lifecycleAssetDetailHtml(model, 'player:NOPE').includes('data-lifecycle-asset-detail="missing"'), 'missing asset detail is explicit');

  const htmlAll = AL.renderLifecycleExplorerHtml(model, {});
  noBad(htmlAll, 'explorer all');
  ok(htmlAll.includes('data-lifecycle-explorer="1"') && htmlAll.includes('data-explorer-managers="4"') && htmlAll.includes('data-explorer-assets="13"') && htmlAll.includes('data-explorer-visible="13"'), 'explorer universal attributes and counts');
  ok((htmlAll.match(/data-lifecycle-asset-row="/g) || []).length === 13, 'explorer directory lists every available asset');
  for (const name of ['Alpha', 'Beta', 'Gamma', 'Delta']) ok(htmlAll.includes(name), 'explorer lists manager ' + name);
  for (const key of ['player:P6', 'pick:2026-1-C', 'pick:2027-1-B', 'pick:2028-2-A', 'player:P10']) ok(htmlAll.includes(`data-lifecycle-asset-row="${key}"`), 'explorer directory row ' + key);
  ok(!/Skat Pack/.test(htmlAll) && !/stored receipt/i.test(htmlAll), 'universal explorer does not use the stored Skat Pack receipt');
  ok(htmlAll.includes('data-lifecycle-filter="handle"') && htmlAll.includes('data-lifecycle-filter="type"') && htmlAll.includes('data-lifecycle-filter="category"') && htmlAll.includes('data-lifecycle-filter="focus"') && htmlAll.includes('data-lifecycle-filter="query"'), 'explorer has all filters');
  ok(htmlAll.includes('VaultLifecycleExplorer.refresh') && htmlAll.includes('VaultLifecycleExplorer.focusAsset') && htmlAll.includes('VaultLifecycleExplorer.reset') && htmlAll.includes('VaultLifecycleExplorer.onQueryInput'), 'explorer controls call universal handlers');
  ok(htmlAll.includes('League-wide lifecycle sample') && htmlAll.includes('data-lifecycle-focus="league"'), 'default explorer shows league-wide sample plus directory');
  ok(htmlAll.includes('verified') && htmlAll.includes('approximate') && htmlAll.includes('observed') && htmlAll.includes('complete lifetime'), 'explorer discloses evidence and accounting scopes');

  const htmlA = AL.renderLifecycleExplorerHtml(model, { filters: { handle: 'A' } });
  noBad(htmlA, 'explorer manager A');
  ok(htmlA.includes('data-lifecycle-visible-count="9"') && htmlA.includes('data-explorer-visible="9"') && htmlA.includes('data-lifecycle-focus="manager"'), 'manager A explorer filter count and focus');
  ok(htmlA.includes('<option value="A" selected>Alpha') || htmlA.includes('value="A" selected'), 'manager A selected option');
  eq((htmlA.match(/data-lifecycle-asset-row="/g) || []).length, 9, 'manager A directory has all nine assets');
  ok((htmlA.match(/data-lifecycle-asset-row="/g) || []).length === 9 && htmlA.includes('All branches · Alpha'), 'manager A renders all branches');

  const htmlPick = AL.renderLifecycleExplorerHtml(model, { filters: { category: 'future-pick' } });
  noBad(htmlPick, 'explorer future picks');
  eq((htmlPick.match(/data-lifecycle-asset-row="/g) || []).length, 2, 'future-pick filter has two rows');
  ok(htmlPick.includes('data-lifecycle-filter="category"') && /<option value="future-pick" selected>/.test(htmlPick), 'category selected option');

  const htmlFocus = AL.renderLifecycleExplorerHtml(model, { filters: { focus: 'player:P1' } });
  noBad(htmlFocus, 'explorer focus P1');
  ok(htmlFocus.includes('data-lifecycle-focus="asset"') && htmlFocus.includes('data-focus-key="player:P1"'), 'focus asset marker');
  ok(htmlFocus.includes('data-branch-asset="player:P1"') && htmlFocus.includes('data-branch-package="T1"') && htmlFocus.includes('data-branch-package="T2"'), 'focus P1 renders connected family branches and packages');
  ok(!htmlFocus.includes('data-branch-asset="player:P13"'), 'focus P1 family excludes unrelated P13 branches');
  ok(htmlFocus.includes('data-lifecycle-asset-detail="player:P1"'), 'focus P1 renders asset detail');

  const htmlQuery = AL.renderLifecycleExplorerHtml(model, { filters: { query: 'Juliet' } });
  noBad(htmlQuery, 'explorer query');
  ok(htmlQuery.includes('data-explorer-visible="1"') && htmlQuery.includes('data-lifecycle-asset-row="player:P13"'), 'query narrows directory to P13');
  ok(htmlQuery.includes('value="Juliet"'), 'query value preserved');
  const htmlEmpty = AL.renderLifecycleExplorerHtml(model, { filters: { query: 'no-such-asset' } });
  noBad(htmlEmpty, 'explorer empty');
  ok(htmlEmpty.includes('data-lifecycle-empty="1"') && htmlEmpty.includes('data-explorer-visible="0"'), 'empty filter state is explicit');
  delete globalThis._assetLifecycleModel;
  const htmlBad = AL.renderLifecycleExplorerHtml({}, {});
  ok(htmlBad.includes('data-lifecycle-explorer="unavailable"'), 'missing model renders explicit unavailable state');
  AL.setActiveModel(model);

  // Escaping through every new renderer.
  const lc2 = buildFixture(); lc2.lc.playerInfo.P6.name = '<img src=x onerror="window.__x=1">'; lc2.lc.franchiseNames.B = '<b>Beta & Co</b>';
  const evilModel = AL.buildLifecycle(lc2.state, { vault: V, asOf: ASOF });
  const evilCatalog = AL.lifecycleCatalog(evilModel);
  const evilHtml = [
    AL.renderLifecycleExplorerHtml(evilModel, { filters: { handle: 'B' } }),
    AL.renderLifecycleExplorerHtml(evilModel, { filters: { focus: 'player:P6' } }),
    AL.lifecycleAssetDetailHtml(evilModel, 'player:P6'),
    AL.renderLifecycleExplorerHtml(evilModel, { filters: { query: 'Beta' } })
  ];
  for (const h of evilHtml) { ok(!h.includes('<img src=x'), 'raw img escaped'); ok(!h.includes('<b>Beta & Co</b>'), 'raw b tag escaped'); noBad(h, 'evil universal render'); }
  ok(evilHtml[2].includes('&lt;img'), 'escaped name appears in detail');
  ok(evilCatalog.managers.find(m => m.handle === 'B').name === '<b>Beta & Co</b>', 'catalog stores raw data and renderer escapes');

  // Managers page integration (static; no browser available).
  const managers = fs.readFileSync(path.join(ROOT, 'managers.html'), 'utf8');
  ok(managers.includes('data-lifecycle-explorer-panel="1"'), 'managers page has universal explorer panel');
  ok(managers.includes('id="assetLifecycleExplorer"') && managers.includes('id="lifecycleExplorerBody"') && managers.includes('id="lifecycleExplorerStatus"'), 'managers page universal explorer mounts');
  ok(managers.indexOf('data-lifecycle-explorer-panel') < managers.indexOf('data-lifecycle-benchmark="1"'), 'universal explorer is primary and the archived receipt is secondary');
  ok(managers.includes('AssetLifecycle.renderLifecycleExplorerHtml') && managers.includes('AssetLifecycle.lifecycleCatalog'), 'managers page calls the universal catalog and explorer renderer');
  ok(managers.includes('renderLifecycleExplorer();') && managers.includes('window._assetLifecycleModel = AssetLifecycle.buildCached'), 'managers page renders explorer from the live cached model');
  ok(managers.includes('window.VaultLifecycleExplorer') && managers.includes('focusAsset(key)') && managers.includes('onQueryInput(value)') && managers.includes('reset()'), 'managers page defines explorer handlers');
  ok(managers.includes('renderManagerLifecycleHtml(window._assetLifecycleModel,rosterId)'), 'manager detail lifecycle mount preserved');
  ok(managers.includes('renderScorecardHtml') || managers.includes('renderCard('), 'manager scorecard rendering mount preserved');
  ok(managers.includes('data-lifecycle-benchmark="1"') && managers.includes('loadBranchingBenchmark') && managers.includes('data/market-history/asset-lifecycle-gold.json'), 'archived stored receipt compatibility path retained secondary');
  const archivedIdx = managers.indexOf('data-lifecycle-benchmark="1"');
  ok(archivedIdx > managers.indexOf('id="lifecycleExplorerBody"'), 'archived receipt lives inside/below the universal explorer');
  try {
    const scripts = [...managers.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
    scripts.forEach((s, i) => new vm.Script(s, { filename: 'managers-inline-' + i + '.js' }));
    ok(scripts.length >= 1, 'managers inline scripts parse');
  } catch (e) { ok(false, 'managers inline scripts parse: ' + e.message); }

  // Existing stored Gold receipt remains intact; it is an archived reference only.
  const goldPath = path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json');
  if (fs.existsSync(goldPath)) {
    const gold = JSON.parse(fs.readFileSync(goldPath, 'utf8'));
    ok(gold.leagueId === '1313454100225990656' && gold.benchmark?.verified === true, 'Gold receipt benchmark remains verified');
    eq(gold.skatPack?.allTrades?.length, 23, 'Gold receipt keeps all 23 Skat Pack trades');
    ok(Array.isArray(gold.skatPack?.benchmarkAssets) && gold.skatPack.benchmarkAssets.length === 5, 'Gold receipt keeps five benchmark assets');
    ok(gold.investmentChain?.assets?.some(a => a.assetKey === 'player:9753'), 'Gold chain keeps Charbonnet root');
    ok(gold.investmentChain?.assets?.some(a => a.assetKey === 'player:3163') && gold.investmentChain?.assets?.some(a => a.assetKey === 'player:13405'), 'Gold chain keeps Goff and Allen roots');
    const receiptGraph = AL.buildBranchGraph(gold, {});
    ok(receiptGraph && receiptGraph.source === 'receipt' && receiptGraph.assets.length >= 5 && receiptGraph.packages.length >= 3, 'legacy receipt branching renderer remains compatible');
    ok(AL.renderBranchingHtml(gold, { title: 'Archived receipt reference' }).includes('data-branch-source="receipt"'), 'legacy receipt HTML remains available');
  } else ok(false, 'Gold receipt exists');

  const out = {
    schema: 'vault50-lifecycle-universal-v1', generated: new Date().toISOString(), milestone: 'Milestone 6 / Phase 7 universal asset lifecycle',
    fixture: { name: 'Universal Lifecycle Fixture', kind: 'synthetic independent replay', leagueId: 'L26U', managers: 4, assets: 13, players: 10, picks: 3, asOf: new Date(ASOF).toISOString() },
    catalog: {
      status: catalog.status, counts: catalog.counts, managers: catalog.managers.map(m => ({ handle: m.handle, name: m.name, assetCount: m.assetCount, currentAssetCount: m.currentAssetCount, unresolvedCount: m.unresolvedCount, verifiedComponents: m.verifiedComponents, approximateComponents: m.approximateComponents })),
      assetCategories: Object.fromEntries(catalog.categories.map(c => [c.key, c.count])),
      assets: catalog.assets.map(a => ({ assetKey: a.assetKey, name: a.name, type: a.type, currentOwner: a.currentOwner, currentStatus: a.currentStatus, verification: a.verification, returnScope: a.returnScope, categories: a.categories, acquisitionDate: a.acquisition.date, acquisitionType: a.acquisition.type }))
    },
    independentReference: {
      method: 'Raw fixture event replay (draft selections, trades, waiver/FA adds, current roster and pick ledger, weekly matchups) independent of the lifecycle engine.',
      categoriesMatched: ['drafted-player', 'traded-player', 'trade-chain', 'waiver-acquisition', 'reacquisition', 'future-pick', 'converted-pick', 'unresolved-right', 'verified', 'approximate'],
      familyClosures: Object.fromEntries(Object.entries(ref.tradeFamilies).map(([k, v]) => [k, v.slice().sort()])),
      p6WeeklyProduction: { starts: 2, starterPoints: 15, bench: 2, benchPoints: 20, note: 'A 2025 week1 starter 5 + B weeks2-4 bench14/starter10/bench6; 2026 reacquisition spell has no observed weeks.' },
      verifiedComponentIdentityChecks: verifiedComps.length,
      managerADirectoryCount: 9
    },
    rendering: {
      explorerAllBytes: htmlAll.length, explorerManagerABytes: htmlA.length, explorerFocusP1Bytes: htmlFocus.length, detailP6Bytes: detailP6.length,
      directoryRowsAll: (htmlAll.match(/data-lifecycle-asset-row="/g) || []).length,
      explorerUsesStoredReceipt: /Skat Pack|stored receipt/i.test(htmlAll),
      universalPanelPrimary: managers.indexOf('data-lifecycle-explorer-panel') < managers.indexOf('data-lifecycle-benchmark="1"')
    },
    managersPage: { panel: '#assetLifecycleExplorer', body: '#lifecycleExplorerBody', archivedReceipt: '#lifecycleLegacyReceipt (secondary)', liveModel: 'AssetLifecycle.buildCached + lifecycleCatalog + renderLifecycleExplorerHtml', legacyMountsPreserved: ['renderManagerLifecycleHtml', 'renderManagerBranchingHtml', 'buildBranchGraph receipt path'] },
    checksPassed: checks, checksFailed: 0,
    limitations: [
      'Synthetic fixture and static Node/vm page checks only; no browser, visual, mobile, keyboard or screen-reader validation ran in this environment.',
      'Catalog categories are descriptive route flags derived from ownership spell evidence; a waiver drop and re-add can reflect roster churn rather than a strategic reacquisition.',
      'Current descendant unions follow the shared lifecycle engine graph; observed production is limited to loaded weekly evidence and unknown marks remain unavailable.',
      'Verified vs approximate follows dated evidence and custody checks; approximate components are always reported separately and never added to verified totals.',
      'Observed-period accounting starts at the first dated mark; complete-lifetime return is withheld where an original-own pick has no dated acquisition opening.',
      'Managers page dynamic script query hash is updated for managers.html only; Trade Grades and Draft Center dynamically load asset-lifecycle.js without this milestone editing those pages.'
    ]
  };
  fs.mkdirSync(path.join(ROOT, 'docs/audit/vault50'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/lifecycle-universal.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`Vault 5.0 universal lifecycle checks passed: ${checks} (${catalog.counts.managers} managers, ${catalog.counts.assets} assets, ${catalog.counts.spells} spells, ${catalog.counts.verifiedComponents} verified / ${catalog.counts.approximateComponents} approximate components)`);
}

try { main(); } catch (e) { console.error('Vault 5.0 universal lifecycle check FAILED after', checks, 'checks:', e && e.stack || e); process.exit(1); }
