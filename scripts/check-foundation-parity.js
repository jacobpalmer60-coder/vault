#!/usr/bin/env node
'use strict';
/* Cross-engine parity tests. Shared definitions must give equivalent outputs
   for identical inputs across Calculator/Coach impact, Managers/Today evidence,
   Team Analyzer/Draft construction and the shared lifecycle engine. Reference
   expectations are calculated independently in this file. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadVault } = require('./lib-market');
const Vault = loadVault();
const DI = require('../dynasty-intelligence.js');
const LI = require('../league-intelligence.js');
const TI = require('../team-impact.js');

let checks = 0;
const eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };
const ok = (v, m) => { checks++; assert.ok(v, m); };
const close = (a, b, m, eps = 1e-9) => { checks++; assert.ok(Math.abs(a - b) <= eps, m + ': ' + a + ' vs ' + b); };

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/* 1. Today/Managers evidence and Team Analyzer/Draft construction use one roster contract. */
const team = {
  rosterId: 7, teamName: 'Parity', opt: 56.5,
  plist: [
    { id: 'qb', name: 'QB', pos: 'QB', value: 3200, age: 27, ppg: 22 },
    { id: 'rb', name: 'RB', pos: 'RB', value: 2500, age: 24, ppg: 16 },
    { id: 'wr', name: 'WR', pos: 'WR', value: 1800, age: 23, ppg: 13 },
    { id: 'te', name: 'TE', pos: 'TE', value: 900, age: 29, ppg: 9 },
    { id: 'k', name: 'K', pos: 'K', value: 100, age: 31, ppg: 8 },
    { id: 'def', name: 'DEF', pos: 'DEF', value: 50, age: 0, ppg: 7 }
  ],
  picks: [{ season: 2027, round: 1, value: 1400 }, { season: 2028, round: 2, value: 500 }],
  lineup: [{ id: 'qb', slot: 'QB', ppg: 22 }, { id: 'rb', slot: 'RB', ppg: 16 }, { id: 'wr', slot: 'WR', ppg: 13 }, { id: 'te', slot: 'TE', ppg: 9 }, { id: 'k', slot: 'K', ppg: 8 }]
};
const rc = DI.rosterConstruction(team, { season: 2026 });
const ev = LI.liveEvidence([team])[0];
const refPlayerValue = 3200 + 2500 + 1800 + 900 + 100 + 50;
const refPickValue = 1400 + 500;
const refAge = (3200 * 27 + 2500 * 24 + 1800 * 23 + 900 * 29 + 100 * 31) / (3200 + 2500 + 1800 + 900 + 100);
const refBench = 100 * 50 / refPlayerValue; // priced bench DEF share of roster value
eq(rc.playerValue, refPlayerValue, 'construction total includes all rostered positions');
eq(ev.playerValue, refPlayerValue, 'live evidence uses the same roster total');
eq(rc.pickValue, refPickValue); eq(ev.pickValue, refPickValue);
eq(rc.totalValue, refPlayerValue + refPickValue);
eq(rc.weightedAge, refAge); eq(ev.age, refAge);
eq(rc.weightedAge, refAge, 'known-age value weighted reference');
eq(rc.benchSharePct, refBench); eq(ev.benchSharePct, refBench);
eq(rc.pickSharePct, 100 * refPickValue / (refPlayerValue + refPickValue));
eq(ev.pickSharePct, rc.pickSharePct);
eq(rc.pricedPlayers, 6); eq(ev.pricedPlayers, 6); eq(rc.totalPlayers, 6); eq(ev.players, 6);
eq(rc.pricedPicks, 2); eq(ev.pricedPicks, 2); eq(rc.pickCount, 2); eq(ev.picks, 2);
eq(rc.pricingComplete, true); eq(ev.pricingComplete, true);
eq(rc.agedPlayers, 5); eq(ev.agedPlayers, 5);
// Explicit parity matrix on complete/partial synthetic rosters.
const rnd = seeded(4411);
for (let n = 0; n < 40; n++) {
  const size = 1 + Math.floor(rnd() * 8);
  const plist = Array.from({ length: size }, (_, i) => ({
    id: 'p' + n + '_' + i, pos: ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'][i % 6],
    value: rnd() < 0.2 ? null : Math.round(100 + rnd() * 4000),
    age: rnd() < 0.2 ? 0 : 21 + Math.floor(rnd() * 12), ppg: 5 + rnd() * 15
  }));
  const picks = rnd() < 0.15 ? undefined : Array.from({ length: Math.floor(rnd() * 4) }, (_, i) => ({
    season: 2027 + (i % 2), round: 1 + (i % 3), value: rnd() < 0.2 ? 0 : Math.round(200 + rnd() * 1500)
  }));
  const ids = plist.filter(p => p.id).map(p => p.id);
  const starter = ids.filter(() => rnd() < 0.7);
  const lineup = starter.map(id => ({ id, ppg: 10 }));
  const t = { rosterId: n + 1, teamName: 'P' + n, plist, ...(picks === undefined ? {} : { picks }), lineup, opt: 10 * starter.length };
  const c = DI.rosterConstruction(t, {});
  const e = LI.liveEvidence([t])[0];
  eq(c.playerValue, e.playerValue, 'parity playerValue case ' + n);
  eq(c.pickValue, e.pickValue, 'parity pickValue case ' + n);
  eq(c.weightedAge, e.age, 'parity weightedAge case ' + n);
  eq(c.benchSharePct, e.benchSharePct, 'parity benchSharePct case ' + n);
  eq(c.pickSharePct, e.pickSharePct, 'parity pickSharePct case ' + n);
  eq(c.pricingComplete, e.pricingComplete, 'parity pricingComplete case ' + n);
  eq(c.pricedPicks, e.pricedPicks, 'parity pricedPicks case ' + n);
  eq(c.pricedPlayers, e.pricedPlayers, 'parity pricedPlayers case ' + n);
}

/* 2. Calculator / Coach shared trade impact agrees with the shared simulation output. */
const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
function makeTeam(i, rndSeed) {
  const r = seeded(rndSeed + i * 17);
  const positions = ['QB', 'RB', 'WR', 'TE', 'RB', 'WR'];
  const plist = positions.map((pos, j) => ({
    id: 'p' + i + '_' + j, name: pos + ' ' + i + ' ' + j, pos, age: 22 + Math.floor(r() * 11),
    value: Math.round(800 + r() * 4000), ppg: Math.round((pos === 'QB' ? 18 + r() * 6 : 9 + r() * 10) * 10) / 10,
    projected: true, vorp: Math.round((r() * 14 - 2) * 10) / 10
  }));
  const picks = [
    { season: 2027, round: 1, original: i, value: 1500 + i * 50, ktcRound: 1, ktcTier: 'early' },
    { season: 2028, round: 2, original: i, value: 450 + i * 20, ktcRound: 2, ktcTier: 'mid' }
  ];
  const total = plist.reduce((s, p) => s + p.value, 0);
  const picksValue = picks.reduce((s, p) => s + p.value, 0);
  const lineup = Vault.optimalLineupDetail(plist, slots);
  return {
    rosterId: i, teamName: 'Team ' + i, plist, picks, picksValue, total, opt: lineup.total,
    lineup: lineup.starters.map(s => ({ ...s, slot: s.slot || s.pos })), age: 25,
    startable: { qb: 1, rb: 2, wr: 2, te: 1 }, posCount: { qb: 1, rb: 2, wr: 2, te: 1 },
    posPpg: { qb: 20, rb: 24, wr: 26, te: 12 }, reserveIds: new Set()
  };
}
const teams = [1, 2, 3, 4].map(i => makeTeam(i, 9200));
const originalA = JSON.parse(JSON.stringify(teams[0]));
const originalB = JSON.parse(JSON.stringify(teams[1]));
const giveA = [{ type: 'player', ...teams[0].plist[0] }, { type: 'pick', ...teams[0].picks[0] }];
const giveB = [{ type: 'player', ...teams[1].plist[1] }];
const sim = Vault.simulateTrade(teams, slots, 1, 2, giveA, giveB);
const afterA = sim.after.A, afterB = sim.after.B;
const impactA = TI.side(originalA, afterA, giveB, giveA);
const impactB = TI.side(originalB, afterB, giveA, giveB);
const refGiveAPlayers = giveA.filter(a => a.type === 'player').reduce((s, a) => s + a.value, 0);
const refGiveAPicks = giveA.filter(a => a.type === 'pick').reduce((s, a) => s + a.value, 0);
const refGiveBPlayers = giveB.filter(a => a.type === 'player').reduce((s, a) => s + a.value, 0);
eq(impactA.incoming.playerValue, refGiveBPlayers); eq(impactA.incoming.pickValue, 0);
eq(impactA.outgoing.playerValue, refGiveAPlayers); eq(impactA.outgoing.pickValue, refGiveAPicks);
eq(impactA.change.playerValue, afterA.total - originalA.total);
eq(impactA.change.pickValue, afterA.picksValue - originalA.picksValue);
close(impactA.change.lineupPpg, afterA.opt - originalA.opt, 'impact lineup delta matches simulation');
eq(impactB.incoming.playerValue, refGiveAPlayers); eq(impactB.incoming.pickValue, refGiveAPicks);
eq(impactB.outgoing.playerValue, refGiveBPlayers); eq(impactB.outgoing.pickValue, 0);
eq(impactB.change.playerValue, afterB.total - originalB.total);
eq(impactB.change.pickValue, afterB.picksValue - originalB.picksValue);
// Conservation across both sides: every moved asset is removed from one side and added to the other.
eq(sim.pool.reduce((s, t) => s + t.total, 0),
   originalA.total + originalB.total + teams[2].total + teams[3].total, 'package market value conserved across simulation pool');
eq(afterA.picksValue + afterB.picksValue, originalA.picksValue + originalB.picksValue, 'draft capital conserved across trade');
eq(afterA.plist.length, originalA.plist.length - 1 + 1, 'roster count conserved on side A');
const noop = TI.pair(originalA === originalA ? { A: originalA, B: originalB } : null, { A: afterA, B: afterB }, [], []);
eq(noop.A.incoming.players, 0); eq(noop.A.outgoing.players, 0);
// Missing prices on either side stay unknown in both simulation and impact ledger.
const badTeams = [makeTeam(1, 9200), makeTeam(2, 9200)];
const badGiveA = [{ type: 'player', ...badTeams[0].plist[0], value: null }];
const badGiveB = [{ type: 'player', ...badTeams[1].plist[0], value: 1000 }];
const badSim = Vault.simulateTrade(badTeams, slots, 1, 2, badGiveA, badGiveB);
const badImpact = TI.side(badTeams[1], badSim.after.B, badGiveA, badGiveB);
eq(badImpact.incoming.playerValue, null, 'unpriced incoming package unavailable in impact ledger');
const missingAfter = { ...badTeams[1], total: null, picksValue: null };
eq(TI.side(badTeams[1], missingAfter, badGiveA, badGiveB).change.playerValue, null, 'missing simulation total stays unknown');

/* 3. Shared lineup engine parity between core, roster-plan consumers and static/weekly paths. */
// Independent brute-force legal lineup reference (small synthetic rosters).
function bruteForceLineup(players, slotList) {
  const pool = players.filter(p => p && p.projected !== false && Number.isFinite(p.ppg));
  let best = { score: -Infinity, filled: -1, ids: [] };
  function visit(si, used, score, filled, ids) {
    if (si === slotList.length) {
      if (score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && filled > best.filled)) best = { score, filled, ids: ids.slice() };
      return;
    }
    visit(si + 1, used, score, filled, ids);
    const allows = Vault.slotAllows(slotList[si]);
    for (let i = 0; i < pool.length; i++) {
      if (used & (1 << i)) continue;
      if (!allows.includes(pool[i].pos)) continue;
      ids.push(pool[i].id);
      visit(si + 1, used | (1 << i), score + pool[i].ppg, filled + 1, ids);
      ids.pop();
    }
  }
  visit(0, 0, 0, 0, []);
  return best;
}
const posSet = ['QB', 'RB', 'WR', 'TE'];
for (const cfg of [
  ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'],
  ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX'],
  ['QB', 'RB', 'WR', 'TE', 'WRRB_FLEX', 'REC_FLEX']
]) {
  for (let n = 0; n < 6; n++) {
    const r = seeded(700 + n * 13 + cfg.length);
    const plist = Array.from({ length: 7 }, (_, i) => ({
      id: 'bf' + n + '_' + i, pos: posSet[Math.floor(r() * posSet.length)],
      ppg: Math.round(r() * 200) / 10, projected: r() < 0.9, vorp: Math.round(r() * 60 - 20) / 10
    }));
    const expected = bruteForceLineup(plist, cfg);
    const actual = Vault.optimalLineupDetail(plist, cfg);
    close(actual.total, expected.score, 'lineup optimal total vs brute force');
    eq(actual.starters.filter(s => s.id).length, expected.filled, 'lineup starter count vs brute force');
    eq(actual.unfilledSlots, cfg.length - expected.filled, 'lineup unfilled count');
    ok(actual.starters.every(s => !s.id || (s.ppg >= 0 && Vault.slotAllows(s.slot).includes(s.pos))), 'lineup slots legal and nonnegative');
    eq(actual.vorpComplete, actual.starters.every(s => !s.id || Number.isFinite(s.vorp)), 'vorp completeness disclosed');
  }
}
// Static vs weekly season lineup agree when every week has identical projections/availability.
const weeklyPlayers = [
  { id: 'a', name: 'A', pos: 'WR', ppg: 12, projected: true, vorp: 5, avail: '1'.repeat(18) },
  { id: 'b', name: 'B', pos: 'WR', ppg: 9, projected: true, vorp: 2, avail: '1'.repeat(18) },
  { id: 'c', name: 'C', pos: 'RB', ppg: 11, projected: true, vorp: 3, avail: '1'.repeat(18) }
];
const staticLineup = Vault.optimalLineupDetail(weeklyPlayers, ['WR', 'RB', 'FLEX']);
const weeklyLineup = Vault.seasonLineupDetail(weeklyPlayers, ['WR', 'RB', 'FLEX'], [1, 2, 3]);
close(weeklyLineup.total, staticLineup.total, 'week-by-week average equals static lineup when availability and scoring are constant');
close(weeklyLineup.vorpTotal, staticLineup.vorpTotal, 'week-by-week VORP equals static VORP');

/* 4. Replacement levels vs independent fill calculation (dedicated slots + flex). */
const replacementPlayers = [];
const addPool = (pos, ppgValues) => ppgValues.forEach((ppg, i) => replacementPlayers.push({ name: pos + ' ' + i, pos, ppg }));
addPool('QB', [30, 25, 20, 15, 10, 5]);
addPool('RB', [28, 24, 20, 16, 12, 8, 4, 2]);
addPool('WR', [27, 23, 19, 15, 11, 7, 3, 1]);
addPool('TE', [22, 18, 14, 10, 6, 2]);
const ktcData = { players: replacementPlayers.map(p => ({ name: p.name, pos: p.pos })) };
const ppgByName = new Map(replacementPlayers.map(p => [Vault.normalizeName(p.name), p.ppg]));
const fillSlots = ['QB', 'RB', 'WR', 'TE', 'FLEX'];
const sortedByPos = Object.fromEntries(['QB', 'RB', 'WR', 'TE'].map(pos => [pos, replacementPlayers.filter(p => p.pos === pos).sort((a, b) => b.ppg - a.ppg)]));
const used = {};
const dedicated = new Set();
for (const pos of ['QB', 'RB', 'WR', 'TE']) {
  used[pos] = fillSlots.filter(s => s === pos).length * 2;
  sortedByPos[pos].slice(0, used[pos]).forEach(p => dedicated.add(p));
}
const flexRemaining = replacementPlayers.filter(p => !dedicated.has(p) && ['RB', 'WR', 'TE'].includes(p.pos)).sort((a, b) => b.ppg - a.ppg);
for (let i = 0; i < 2; i++) used[flexRemaining[i].pos]++; // 2 FLEX slots across 2 teams
const referenceReplacement = {};
for (const pos of ['QB', 'RB', 'WR', 'TE']) referenceReplacement[pos] = sortedByPos[pos][used[pos]]?.ppg ?? null;
const engineReplacement = Vault.computeReplacementLevels(ktcData, ppgByName, fillSlots, 2);
for (const pos of ['QB', 'RB', 'WR', 'TE']) close(engineReplacement[pos], referenceReplacement[pos], 'replacement level ' + pos);

/* 5. Page/engine wiring: shared contracts load before dependent engines where used. */
const root = path.join(__dirname, '..');
for (const page of ['trade.html', 'trade_grades.html', 'managers.html', 'today.html', 'team-analyzer.html', 'draft.html']) {
  const src = fs.readFileSync(path.join(root, page), 'utf8');
  const contractsAt = src.indexOf('vault-contracts.js');
  ok(contractsAt >= 0, page + ' loads shared vault-contracts.js');
  for (const mod of ['league-intelligence.js', 'dynasty-intelligence.js', 'team-impact.js']) {
    const at = src.indexOf(mod);
    if (at >= 0) ok(contractsAt < at, page + ' loads contracts before ' + mod);
  }
}
const engineSources = Object.fromEntries(['team-impact.js', 'league-intelligence.js', 'dynasty-intelligence.js', 'asset-lifecycle.js'].map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
for (const [file, src] of Object.entries(engineSources)) ok(src.includes("require('./vault-contracts.js')") && src.includes('root.VaultContracts'), file + ' uses shared strict contract helpers');
const teSrc = fs.readFileSync(path.join(root, 'team-analyzer.html'), 'utf8');
const todaySrc = fs.readFileSync(path.join(root, 'today.html'), 'utf8');
const tradeSrc = fs.readFileSync(path.join(root, 'trade.html'), 'utf8');
ok(teSrc.includes('DynastyIntelligence.rosterConstruction') && teSrc.includes('renderConstructionProfileHtml'), 'Team Analyzer uses shared construction profile');
ok(todaySrc.includes('VaultLeagueIntelligence') || todaySrc.includes('LeagueIntelligence'), 'Today uses shared league evidence');
ok(tradeSrc.includes('VaultTradeImpact.pair') && tradeSrc.includes('teamImpactLedgerHtml'), 'Trade Calculator uses shared impact ledger');
ok(fs.readFileSync(path.join(root, 'draft-center.js'), 'utf8').includes('AssetLifecycle.buildLifecycle'), 'Draft Center uses shared lifecycle engine');
ok(fs.readFileSync(path.join(root, 'trade_grades.html'), 'utf8').includes('AssetLifecycle.buildLifecycle'), 'Trade Grades uses shared lifecycle engine');
ok(fs.readFileSync(path.join(root, 'managers.html'), 'utf8').includes('AssetLifecycle.buildCached'), 'Managers uses shared cached lifecycle engine');
const coachSrc = fs.readFileSync(path.join(root, 'coach.js'), 'utf8');
ok(coachSrc.includes('Vault.simulateTrade') || coachSrc.includes('optimalLineup') || coachSrc.includes('Vault.optimalLineupDetail'), 'Coach consumes shared lineup/trade simulation');

console.log('PASS cross-engine parity and independent reference checks (' + checks + ' assertions)');
