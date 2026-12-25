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
const AL = require('../asset-lifecycle.js');
const LI = require('../league-intelligence.js');
const DI = require('../dynasty-intelligence.js');
const TI = require('../team-impact.js');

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
