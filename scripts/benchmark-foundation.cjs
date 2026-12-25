#!/usr/bin/env node
'use strict';
/* Deterministic foundation benchmark harness.
   Writes nothing unless --out <path> or --compare <baseline.json> is given.
   Run with: node --expose-gc scripts/benchmark-foundation.cjs [--out path] [--compare baseline] */
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { loadVault } = require('./lib-market');
const Vault = loadVault();
// VAULT_ENGINE_ROOT lets the 4.4.1 comparison harness run this exact workload
// against the frozen Vault 4.4 engine files extracted from the baseline commit.
const engineRoot = process.env.VAULT_ENGINE_ROOT ? path.resolve(process.env.VAULT_ENGINE_ROOT) : path.join(__dirname, '..');
const AL = require(path.join(engineRoot, 'asset-lifecycle.js'));
const LI = require(path.join(engineRoot, 'league-intelligence.js'));
const DI = require(path.join(engineRoot, 'dynasty-intelligence.js'));
const TI = require(path.join(engineRoot, 'team-impact.js'));

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const outPath = opt('--out');
const baselinePath = opt('--compare');
const rounds = Number(opt('--rounds') || 3);

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const slots = { QB: 1, RB: 2, WR: 2, TE: 1, FLEX: 2, SFLEX: 1 };
const slotList = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SFLEX'];
const positions = ['QB', 'RB', 'WR', 'TE', 'WR', 'RB', 'WR', 'QB', 'TE', 'RB', 'WR', 'RB', 'WR', 'TE', 'WR', 'RB', 'QB', 'WR'];

function makeFixture(teamCount = 12) {
  const rnd = seeded(20261224);
  const allPlayers = [];
  for (let i = 0; i < teamCount * 18; i++) {
    const pos = positions[i % positions.length];
    const value = Math.round(300 + rnd() * 6500);
    const ppg = Math.round((pos === 'QB' ? 16 + rnd() * 7 : pos === 'TE' ? 6 + rnd() * 9 : 9 + rnd() * 10) * 100) / 100;
    allPlayers.push({ id: 'p' + i, name: 'Player ' + i, pos, age: 21 + Math.floor(rnd() * 12), value, ppg, projected: true });
  }
  const ppgByName = new Map(allPlayers.map(p => [p.name.toLowerCase(), p.ppg]));
  const ktcData = { players: allPlayers.map(p => ({ name: p.name, value: p.value, position: p.pos, age: p.age })) };
  const rosters = Array.from({ length: teamCount }, (_, i) => ({ roster_id: i + 1, players: [] }));
  allPlayers.forEach((p, i) => rosters[i % teamCount].players.push(p.id));
  const teams = rosters.map((r, i) => {
    const plist = r.players.map(pid => allPlayers[Number(pid.slice(1))]);
    const lineup = Vault.optimalLineupDetail(plist, slotList);
    const picks = [
      { season: 2027, round: 1, original: i + 1, value: 1200 + (i * 173) % 2800 },
      { season: 2027, round: 2, original: i + 1, value: 500 + (i * 91) % 900 },
      { season: 2028, round: 1, original: i + 1, value: 900 + (i * 137) % 1800 },
      { season: 2028, round: 2, original: i + 1, value: 350 + (i * 53) % 500 }
    ];
    const total = plist.reduce((s, p) => s + p.value, 0);
    const picksValue = picks.reduce((s, p) => s + p.value, 0);
    const rep = {
      QB: { qb: 16, rb: 0, wr: 0, te: 0 }, RB: { qb: 0, rb: 12, wr: 0, te: 0 },
      WR: { qb: 0, rb: 0, wr: 12, te: 0 }, TE: { qb: 0, rb: 0, wr: 0, te: 8 }
    };
    const vorp = p => p.ppg - (rep[p.pos]?.[p.pos.toLowerCase()] || 8);
    const t = {
      rosterId: i + 1, roster_id: i + 1, ownerId: 'u' + (i + 1), teamName: 'Team ' + (i + 1),
      plist: plist.map(p => ({ ...p, vorp: vorp(p) })), picks, picksValue, total,
      lineup: (lineup.starters || []).map(s => ({ ...s, slot: s.slot || s.pos })),
      opt: lineup.total, age: 26, startable: { QB: 1, RB: 2, WR: 2, TE: 1 },
      posPpg: { qb: 22, rb: 28, wr: 30, te: 14 },
      posCount: { qb: 2, rb: 4, wr: 5, te: 2 },
      reserveIds: new Set()
    };
    return t;
  });
  return { teams, allPlayers, ktcData, ppgByName, slots: slotList, slotMap: slots };
}

function bench(name, fn, iterations) {
  for (let i = 0; i < Math.max(2, Math.ceil(iterations / 5)); i++) fn(i);
  const times = [];
  for (let r = 0; r < rounds; r++) {
    const t0 = performance.now();
    for (let i = 0; i < iterations; i++) fn(i);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const ms = times[Math.floor(times.length / 2)];
  return { name, iterations, medianMs: Math.round(ms * 1000) / 1000, msPerOp: Math.round((ms / iterations) * 1e6) / 1e6, runs: times.map(x => Math.round(x * 1000) / 1000) };
}

function makeLifecycleFixture() {
  const DAY = 86400000, ASOF = Date.UTC(2026, 11, 31), LASTQ = Date.UTC(2026, 11, 28), D0 = Date.UTC(2026, 0, 30), T = Date.UTC(2026, 1, 1);
  const info = {
    P1: { id: 'P1', name: 'Lifecycle Fixture QB', position: 'QB', fantasyPos: Vault.fantasyPos('QB', 'Lifecycle Fixture QB'), yearsExp: 1 },
    P2: { id: 'P2', name: 'Lifecycle Fixture RB', position: 'RB', fantasyPos: Vault.fantasyPos('RB', 'Lifecycle Fixture RB'), yearsExp: 1 }
  };
  const series = { P1: [[D0, 100], [T, 120], [LASTQ, 150]], P2: [[D0, 50], [T, 60], [LASTQ, 70]] };
  const playerQuote = (pid, ms) => {
    const arr = series[pid]; if (!arr) return null;
    let best = null; for (const [at, value] of arr) if (at <= ms && (!best || at >= best.at)) best = { at, value };
    return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
  };
  const pickSeries = [[T, 200], [LASTQ, 300]];
  const pickQuote = (season, round, original, ms) => {
    if (Number(season) !== 2027 || Number(round) !== 1 || String(original) !== 'A') return null;
    let best = null; for (const [at, value] of pickSeries) if (at <= ms && (!best || at >= best.at)) best = { at, value };
    return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
  };
  const selections = [
    { season: 2026, leagueId: 'LBENCH', draftId: 'LDBENCH', draftKind: 'startup', round: 1, slot: 1, overall: 1, originalHandle: 'A', selectingHandle: 'A', playerId: 'P1', playerName: info.P1.name, position: 'QB', yearsExp: 1, at: D0, pickedAt: D0, atBasis: 'pick timestamp', draftStart: D0 - 1000, draftLastPicked: D0 },
    { season: 2026, leagueId: 'LBENCH', draftId: 'LDBENCH', draftKind: 'startup', round: 1, slot: 2, overall: 2, originalHandle: 'B', selectingHandle: 'B', playerId: 'P2', playerName: info.P2.name, position: 'RB', yearsExp: 1, at: D0, pickedAt: D0, atBasis: 'pick timestamp', draftStart: D0 - 1000, draftLastPicked: D0 }
  ];
  const trade = {
    transactionId: 'TRBENCH1', type: 'trade', status: 'complete', at: T, rosterIds: ['A', 'B'], rosterCount: 2, multiTeam: false,
    adds: [{ playerId: 'P2', toHandle: 'A', fromHandle: 'B' }], drops: [{ playerId: 'P2', fromHandle: 'B' }],
    draftPicks: [{ season: 2027, round: 1, originalHandle: 'A', previousOwnerHandle: 'A', ownerHandle: 'B', key: 'pick:2027-1-A', slot: { round: 1, tier: 'Mid', rank: 2, basis: 'benchmark slot' } }],
    waiverBudget: 0, uncertain: false
  };
  const owners = {
    A: { primary: 'MA', coOwners: [], year: 2026, localRosterId: 1, teamName: 'A' },
    B: { primary: 'MB', coOwners: [], year: 2026, localRosterId: 2, teamName: 'B' }
  };
  const finalRosters = { A: ['P1', 'P2'], B: [] };
  const drafts = [{ draftId: 'LDBENCH', kind: 'startup', season: 2026, startTime: D0 - 1000, lastPicked: D0 }];
  const season = {
    leagueId: 'LBENCH', season: 2026, owners, finalRosters, transactions: [trade], drafts, selections,
    evidence: { season: 2026, through: 0, playoffThrough: 0, matchups: new Map(), missingWeeks: [], settings: { start_week: 1 }, rosterByOwner: new Map([['MA', 1], ['MB', 2]]) },
    settings: { start_week: 1 }, slots: ['QB', 'RB', 'WR', 'TE'], draftRounds: 1
  };
  return {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: 'L-BENCH441', leagueName: 'Lifecycle Benchmark Fixture', currentSeason: 2026, isSF: false, teamCount: 2, draftRounds: 1,
    builtAt: ASOF, settings: { draft_rounds: 1 }, scoringSettings: {}, slots: ['QB', 'RB', 'WR', 'TE'],
    seasons: [season], drafts, selections, excludedDrafts: [], ambiguousDraftKeys: [],
    currentPicks: [{ assetKey: 'pick:2027-1-A', season: 2027, round: 1, originalHandle: 'A', ownerHandle: 'B', value: 300 }],
    currentTeams: [{ handle: 'A', rosterId: 1, teamName: 'A', rosterPlayers: finalRosters.A }, { handle: 'B', rosterId: 2, teamName: 'B', rosterPlayers: finalRosters.B }],
    franchiseNames: { A: 'A', B: 'B' }, playerInfo: info, replacementLevels: { QB: 10, RB: 8, WR: 6, TE: 4 },
    pricingMeta: { quoteFreshnessDays: 10, source: 'synthetic dated quotes' }, playerQuote, pickQuote
  };
}

async function main() {
  if (typeof global.gc !== 'function' && !args.includes('--allow-no-gc')) {
    throw Error('Run with node --expose-gc (or pass --allow-no-gc).');
  }
  const { teams, allPlayers, slots: slotList } = makeFixture();
  Vault._lineupWeeks = [];

  const results = [];
  results.push(bench('optimalLineupDetail: 12 rosters', i => { Vault.optimalLineupDetail(teams[i % teams.length].plist, slotList); }, 120));
  results.push(bench('simulateTrade: league pool rebuild', i => { Vault.simulateTrade(teams, slotList, 1 + (i % 6), 7 + (i % 6), [{ type: 'player', ...teams[0].plist[0] }], [{ type: 'player', ...teams[6].plist[0] }]); }, 24));
  results.push(bench('weekPpgs: cache hit', () => { Vault.weekPpgs(allPlayers[0], [1, 2, 3, 4]); }, 300));
  results.push(bench('missedGameCost: cache hit', i => { Vault.missedGameCost(teams[i % 4], slotList); }, 200));
  results.push(bench('rosterConstruction', i => { DI.rosterConstruction(teams[i % teams.length], { season: 2026 }); }, 200));
  results.push(bench('liveEvidence+leagueSummary', () => { LI.leagueSummary(LI.liveEvidence(teams)); }, 80));
  results.push(bench('teamImpact.pieces', i => { TI.pieces(teams[i % teams.length].plist.slice(0, 3)); }, 500));
  results.push(bench('asset-lifecycle build (12 teams)', () => {
    const state = {
      schema: 'vault-asset-lifecycle-input-v1', leagueId: 'BENCH', leagueName: 'Benchmark', currentSeason: 2026,
      teamCount: 2, draftRounds: 1, builtAt: Date.UTC(2026, 9, 1), seasons: [], drafts: [], selections: [], currentPicks: [],
      currentTeams: [], franchiseNames: {}, playerInfo: {}, pricingMeta: { quoteFreshnessDays: 7 }
    };
    AL.buildLifecycle(state, { asOf: Date.UTC(2026, 9, 2) });
  }, 80));
  const lifecycleFixture = makeLifecycleFixture();
  results.push(bench('asset-lifecycle build (populated fixture)', () => {
    AL.buildLifecycle(lifecycleFixture, { vault: Vault, asOf: Date.UTC(2026, 11, 31) });
  }, 60));
  const actionBase = {
    before: { A: { opt: 100, total: 3000, picksValue: 1000 }, B: { opt: 98, total: 3200, picksValue: 1200 } },
    after: { A: { opt: 106, total: 3100, picksValue: 500 }, B: { opt: 94, total: 3100, picksValue: 1700 } },
    resA: { dDepth: 1.5, dPicks: -500, dAge: 1.2, dVorp: 2.1, mode: 'contend' },
    resB: { dDepth: -1, dPicks: 500, dAge: -1.2, dVorp: -2.1, mode: 'rebuild' }
  };
  const actionOpts = { teamName: 'Benchmark', improvement: { level: 'good' }, give: [{ value: 1000 }], get: [{ value: 1200 }] };
  results.push(bench('dynastyIntelligence.tradeActionBrief', () => {
    DI.tradeActionBrief(actionBase, 'A', actionOpts);
  }, 200));
  const rebuildBase = { ...actionBase, after: { ...actionBase.after, A: { ...actionBase.after.A, opt: 100, picksValue: 1600 } }, resA: { ...actionBase.resA, dDepth: 0, dPicks: 600, mode: 'rebuild' } };
  results.push(bench('dynastyIntelligence.tradeActionBrief rebuild', () => {
    DI.tradeActionBrief(rebuildBase, 'A', { ...actionOpts, improvement: { level: 'good' }, give: [{ type: 'pick', value: 1000 }], get: [{ type: 'pick', value: 1600 }] });
  }, 200));

  // Cache growth: the managers page previously passed Date.now() as asOf on every
  // render, so a new cache entry was allocated per render. Compare fixed vs varying.
  const state = {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: 'CACHE', leagueName: 'Cache', currentSeason: 2026,
    teamCount: 2, draftRounds: 1, builtAt: Date.UTC(2026, 9, 1), seasons: [], drafts: [], selections: [], currentPicks: [],
    currentTeams: [], franchiseNames: {}, playerInfo: {}, pricingMeta: { quoteFreshnessDays: 7 }
  };
  const cacheFixed = AL.createLifecycleCache();
  const tFixed0 = performance.now();
  for (let i = 0; i < 200; i++) AL.buildCached(cacheFixed, state, { asOf: state.builtAt + 86400000 });
  const fixedMs = performance.now() - tFixed0;
  const cacheVarying = AL.createLifecycleCache();
  const tVar0 = performance.now();
  for (let i = 0; i < 200; i++) AL.buildCached(cacheVarying, state, { asOf: state.builtAt + i + 1 });
  const varyingMs = performance.now() - tVar0;

  // Warm-up and post-GC heap: sustained UI-like analytical work.
  const memory = {};
  if (typeof global.gc === 'function') {
    global.gc();
    const before = process.memoryUsage().heapUsed;
    for (let warm = 0; warm < 2; warm++) {
      for (let i = 0; i < 120; i++) {
        Vault.optimalLineupDetail(teams[i % teams.length].plist, slotList);
        DI.rosterConstruction(teams[i % teams.length], { season: 2026 });
        LI.leagueSummary(LI.liveEvidence(teams));
      }
    }
    global.gc();
    const afterWarm = process.memoryUsage().heapUsed;
    let peak = afterWarm;
    for (let i = 0; i < 120; i++) {
      Vault.optimalLineupDetail(teams[i % teams.length].plist, slotList);
      DI.rosterConstruction(teams[i % teams.length], { season: 2026 });
      LI.leagueSummary(LI.liveEvidence(teams));
      peak = Math.max(peak, process.memoryUsage().heapUsed);
    }
    global.gc();
    const after = process.memoryUsage().heapUsed;
    memory.heapBeforeWarmMB = Math.round((before / 1048576) * 100) / 100;
    memory.heapAfterWarmMB = Math.round((afterWarm / 1048576) * 100) / 100;
    memory.heapPeakMB = Math.round((peak / 1048576) * 100) / 100;
    memory.heapAfterGCMB = Math.round((after / 1048576) * 100) / 100;
    memory.retainedAfterWarmMB = Math.round(((after - afterWarm) / 1048576) * 100) / 100;
  }
  const report = {
    schema: 'vault-foundation-benchmark-v1',
    generated: new Date().toISOString(),
    node: process.version,
    fixture: { teams: teams.length, players: allPlayers.length, picksPerTeam: 4, slots: slotList, seed: 20261224 },
    benchmarks: results,
    caches: {
      fixedAsOf200: { ms: Math.round(fixedMs * 100) / 100, stats: cacheFixed.stats() },
      varyingAsOf200: { ms: Math.round(varyingMs * 100) / 100, stats: cacheVarying.stats() }
    },
    memory
  };
  if (outPath) {
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  }
  if (baselinePath) {
    const base = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    for (const r of results) {
      const b = base.benchmarks.find(x => x.name === r.name);
      if (b) console.log(r.name.padEnd(38), (b.medianMs + 'ms -> ' + r.medianMs + 'ms'), ((r.medianMs / b.medianMs - 1) * 100).toFixed(1) + '%');
    }
    console.log('cache fixed/varying size:', base.caches.fixedAsOf200.stats.size, '/', base.caches.varyingAsOf200.stats.size, '->', report.caches.fixedAsOf200.stats.size, '/', report.caches.varyingAsOf200.stats.size);
    if (Object.keys(memory).length) console.log('heap after warm/peak/afterGC MB:', base.memory.heapAfterWarmMB, base.memory.heapPeakMB, base.memory.heapAfterGCMB, '->', memory.heapAfterWarmMB, memory.heapPeakMB, memory.heapAfterGCMB);
  } else {
    console.log(JSON.stringify(report, null, 2));
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
