#!/usr/bin/env node
/* Vault 5.0 Milestone 2: independent reference checks for player analytics.
   Writes docs/audit/vault50/player-analytics.json (new Vault 5.0 receipt).
   Synthetic fixtures are independent hand calculations. The real-data fixture
   uses the repository's static weekly/projection/KTC files, not a live league. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const ROOT = path.resolve(__dirname, '..');
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const C = require(path.join(ROOT, 'vault-contracts.js'));
const S = require(path.join(ROOT, 'strategy-core.js'))(V, C, {});

// stat-catalog.js is a browser IIFE exposing window.StatCatalog; run it in a sandbox.
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'stat-catalog.js'), 'utf8'), sandbox);
const StatCatalog = sandbox.window.StatCatalog;

let passed = 0, failed = 0; const failures = []; const results = {};
function check(name, fn) {
  try { const detail = fn(); passed++; results[name] = { ok: true, detail }; }
  catch (e) { failed++; failures.push(name + ': ' + (e && e.message || e)); results[name] = { ok: false, error: String(e && e.message || e) }; }
}
const close = (a, b, eps, msg) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps, `${msg || ''} expected ${b}, got ${a}`);

// Independent reference helpers (do not call strategy-core internals).
const refSum = xs => xs.reduce((a, b) => a + b, 0);
const refMean = xs => refSum(xs) / xs.length;
const refSorted = xs => [...xs].sort((a, b) => a - b);
const refMedian = xs => { const s = refSorted(xs), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const refQuantile = (xs, q) => { const s = refSorted(xs), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const refSampleSd = xs => { const m = refMean(xs); return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)); };

const WEEKS = [20, 4, 15, 8, 18, 6, 11, 0, 22, 9, 14, 7];
const SEASONS = {
  2021: { ppg: 10, gp: 17, points: 170, posRank: 20, overallRank: 80 },
  2022: { ppg: 12, gp: 16, points: 192, posRank: 16, overallRank: 60 },
  2023: { ppg: 11, gp: 17, points: 187, posRank: 17, overallRank: 62 },
  2024: { ppg: 15, gp: 15, points: 225, posRank: 10, overallRank: 30 },
  2025: { ppg: 18, gp: 12, points: 216, posRank: 4, overallRank: 9 }
};
const POOL = [18, 15, 12, 9, 6].map((ppg, i) => ({ name: `WR${i}`, pos: 'WR', age: 25, value: 3000 - i * 200, ppg }));
const TREND = [
  { date: '2026-01-01', value: 100 }, { date: '2026-01-05', value: 110 },
  { date: '2026-01-09', value: 500, estimated: true }, { date: '2026-01-13', value: 105 },
  { date: '2026-02-10', value: 120 }, { date: '2026-02-20', value: 90 },
  { date: '2026-03-01', value: 100 }
];
const BASE = { id: 'pl1', name: 'Fixture WR', pos: 'WR', age: 26, value: 4000, ppg: 14, healthyPpg: 15, vorp: 5, currentSeason: 2025, seasonHistory: SEASONS };
const CTX = {
  currentSeason: 2025, weeklyPoints: WEEKS, starterThreshold: 12, replacementLevel: 10, teamGames: 17,
  trendSeries: TREND, playerPool: POOL, starterDemand: 2, tradeStats: { count: 8, windowDays: 30 },
  comparables: [{ name: 'Peer A', age: 26, value: 3900 }], acquisition: { consideration: 3000, date: '2025-05-01' }
};

check('weekly distribution matches independent median, quantiles, MAD, IQR, mean and sample SD', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const wk = ev.production.weekly;
  const mean = refMean(WEEKS), sd = refSampleSd(WEEKS), med = refMedian(WEEKS);
  const q25 = refQuantile(WEEKS, 0.25), q75 = refQuantile(WEEKS, 0.75), q90 = refQuantile(WEEKS, 0.90), mad = refMedian(WEEKS.map(x => Math.abs(x - med)));
  assert.strictEqual(wk.games, 12);
  assert.strictEqual(wk.median, +med.toFixed(2));
  assert.strictEqual(wk.floorQ25, +q25.toFixed(2));
  assert.strictEqual(wk.ceilingQ90, +q90.toFixed(2));
  assert.strictEqual(wk.sd, +sd.toFixed(2));
  assert.strictEqual(wk.mad, +mad.toFixed(2));
  assert.strictEqual(wk.iqr, +(q75 - q25).toFixed(2));
  assert.strictEqual(wk.ppg, +mean.toFixed(2));
  assert.strictEqual(wk.aboveMedianWeeks, WEEKS.filter(x => x > med).length);
  assert.strictEqual(wk.aboveMedianRate, +(WEEKS.filter(x => x > med).length / WEEKS.length).toFixed(3));
  assert.strictEqual(ev.production.consistency.weeklySd, +sd.toFixed(2));
  assert.strictEqual(ev.production.consistency.median, +med.toFixed(2));
  assert.ok(ev.production.consistency.basis.includes('sample SD'));
  return { games: wk.games, mean: wk.ppg, median: wk.median, floor: wk.floorQ25, ceiling: wk.ceilingQ90, sd: wk.sd, mad: wk.mad, iqr: wk.iqr };
});

check('starter-quality weeks and rate use supplied threshold or replacement level, with basis', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const count = WEEKS.filter(x => x >= 12).length;
  assert.strictEqual(ev.production.starterQualityWeeks, count);
  assert.strictEqual(ev.production.starterQualityRate, +(count / WEEKS.length).toFixed(3));
  assert.strictEqual(ev.production.weekly.starterThreshold, 12);
  assert.ok(ev.production.weekly.starterThresholdBasis.includes('supplied'));
  const derived = S.playerEvidence(BASE, { ...CTX, starterThreshold: undefined, replacementLevel: 10 });
  assert.strictEqual(derived.production.weekly.starterThreshold, 10);
  assert.strictEqual(derived.production.weekly.starterQualityWeeks, WEEKS.filter(x => x >= 10).length);
  assert.ok(derived.production.weekly.starterThresholdBasis.includes('replacement'));
  const none = S.playerEvidence(BASE, { ...CTX, starterThreshold: undefined, replacementLevel: undefined, playerPool: undefined, starterDemand: undefined });
  assert.strictEqual(none.production.starterQualityWeeks, null);
  assert.strictEqual(none.production.weekly.starterQualityStatus, 'threshold-not-supplied');
  return { supplied: ev.production.starterQualityWeeks, derived: derived.production.starterQualityWeeks };
});

check('availability-adjusted production separates per-game rate from missed games', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const total = refSum(WEEKS), avail = total / 17, mean = refMean(WEEKS);
  assert.strictEqual(ev.production.weekly.ppg, +mean.toFixed(2));
  assert.strictEqual(ev.production.weekly.observedAvailabilityShare, +(12 / 17).toFixed(3));
  assert.strictEqual(ev.production.weekly.missedGames, 5);
  assert.strictEqual(ev.production.weekly.availabilityAdjustedPoints, total);
  assert.strictEqual(ev.production.weekly.availabilityAdjustedPpg, +avail.toFixed(2));
  const av = ev.production.availability;
  assert.strictEqual(av.observedGames, 12);
  assert.strictEqual(av.observedTeamGames, 17);
  assert.strictEqual(av.observedMissedGames, 5);
  assert.strictEqual(av.observedAvailabilityPct, +(12 / 17 * 100).toFixed(1));
  assert.strictEqual(av.observedAvailabilityAdjustedPpg, +avail.toFixed(2));
  // Projected availability share: healthy PPG * gamesLeft/weeksLeft.
  const proj = S.playerEvidence(BASE, { ...CTX, weeklyPoints: null, gamesLeft: 9, weeksLeft: 18 });
  assert.strictEqual(proj.production.projected.availabilityShare, 0.5);
  assert.strictEqual(proj.production.projected.availabilityAdjustedPpg, 7.5);
  assert.strictEqual(proj.production.availability.expectedPpgPerTeamWeek, 7.5);
  // played:false rows are explicit missed opportunities, not 0-point games.
  const dnp = S.playerEvidence(BASE, { ...CTX, weeklyPoints: [{ points: 10, played: true }, { played: false }, { points: 20, played: true }], teamGames: 4, starterThreshold: 12 });
  assert.strictEqual(dnp.production.weekly.games, 2);
  assert.strictEqual(dnp.production.weekly.dnpRows, 1);
  assert.strictEqual(dnp.production.weekly.ppg, 15);
  assert.strictEqual(dnp.production.weekly.missedGames, 2);
  assert.strictEqual(dnp.production.weekly.availabilityAdjustedPpg, 7.5);
  assert.strictEqual(dnp.production.starterQualityWeeks, 1);
  return { mean: ev.production.weekly.ppg, availabilityAdjusted: ev.production.weekly.availabilityAdjustedPpg, projectedExpected: proj.production.projected.availabilityAdjustedPpg, dnpAdjusted: dnp.production.weekly.availabilityAdjustedPpg };
});

check('replacement-adjusted production covers healthy, availability-adjusted and observed weekly edges', () => {
  const ev = S.playerEvidence(BASE, { ...CTX, gamesLeft: 9, weeksLeft: 18 });
  const rep = ev.production.replacementAdjusted;
  assert.strictEqual(rep.value, 5, 'legacy Vorp field preserved');
  assert.strictEqual(rep.healthyValue, 5, 'healthy PPG 15 minus replacement 10');
  assert.strictEqual(rep.availabilityAdjustedValue, 2.5, '(15-10)*0.5 availability');
  const obs = rep.observedWeekly;
  assert.strictEqual(obs.replacementLevel, 10);
  assert.strictEqual(obs.aboveReplacementWeeks, WEEKS.filter(x => x >= 10).length);
  assert.strictEqual(obs.totalEdge, refSum(WEEKS.map(x => x - 10)));
  assert.strictEqual(obs.meanEdgePerPlayedGame, +(refMean(WEEKS) - 10).toFixed(2));
  assert.strictEqual(obs.edgePerTeamGame, +(refSum(WEEKS.map(x => x - 10)) / 17).toFixed(2));
  assert.strictEqual(ev.positionalScarcity.vorp, 5, 'healthy projected 15 minus supplied replacement 10');
  return { legacy: rep.value, healthy: rep.healthyValue, availabilityAdjusted: rep.availabilityAdjustedValue, observedTotalEdge: obs.totalEdge, observedEdgePerTeamGame: obs.edgePerTeamGame };
});

check('production relative to market price is calculated independently and never zero-filled', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const p = ev.productionRelativeToPrice;
  assert.strictEqual(p.status, 'known');
  assert.strictEqual(p.ppg, 15, 'healthy projected PPG 15 is the production rate');
  assert.strictEqual(p.pointsPer1000Value, +(15 / 4000 * 1000).toFixed(3));
  assert.strictEqual(p.valuePerPpg, +(4000 / 15).toFixed(1));
  assert.strictEqual(p.replacementEdgePer1000Value, +((15 - 10) / 4000 * 1000).toFixed(3));
  assert.strictEqual(p.actualPointsPer1000Value, +(15 / 4000 * 1000).toFixed(3), 'latest completed season 2024 (15 PPG), current 2025 excluded');
  assert.strictEqual(ev.production.actual.season, 2024, '2025 current season excluded from completed actual');
  const noPrice = S.playerEvidence({ ...BASE, value: 0 }, CTX);
  assert.strictEqual(noPrice.marketValue.status, 'missing');
  assert.strictEqual(noPrice.productionRelativeToPrice.status, 'unavailable');
  assert.strictEqual(noPrice.productionRelativeToPrice.pointsPer1000Value, undefined);
  return { pointsPer1000: p.pointsPer1000Value, valuePerPpg: p.valuePerPpg, replacementEdgePer1000: p.replacementEdgePer1000Value };
});

check('positional scarcity derives replacement level from pool and starter demand', () => {
  const ev = S.playerEvidence(BASE, { ...CTX, replacementLevel: undefined });
  const sc = ev.positionalScarcity;
  assert.strictEqual(sc.replacementLevel, 12, 'third-highest WR when demand is 2');
  assert.ok(sc.replacementLevelSource.includes('derived'));
  assert.strictEqual(sc.starterDemand, 2);
  assert.strictEqual(sc.positionPoolSize, 5);
  assert.strictEqual(sc.positionTopPpg, 18);
  assert.strictEqual(sc.positionMedianPpg, 12);
  assert.strictEqual(sc.vorp, 3, 'healthy projected 15 - derived replacement 12');
  assert.strictEqual(sc.replacementPctOfTop, +(12 / 18).toFixed(3));
  assert.strictEqual(sc.replacementEdgePctOfTop, +((18 - 12) / 18).toFixed(3));
  const supplied = S.playerEvidence(BASE, { ...CTX, replacementLevel: 10, starterDemand: undefined });
  assert.strictEqual(supplied.positionalScarcity.replacementLevel, 10);
  return { replacement: sc.replacementLevel, top: sc.positionTopPpg, vorp: sc.vorp, pctOfTop: sc.replacementPctOfTop };
});

check('historical production trajectory uses completed seasons, OLS slope and excludes current season', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const t = ev.productionTrajectory;
  const ys = [10, 12, 11, 15], xs = [2021, 2022, 2023, 2024];
  const mx = refMean(xs), my = refMean(ys);
  const slope = xs.reduce((n, x, i) => n + (x - mx) * (ys[i] - my), 0) / xs.reduce((n, x) => n + (x - mx) ** 2, 0);
  assert.strictEqual(t.status, 'known');
  assert.strictEqual(t.seasons, 4);
  assert.strictEqual(t.latestSeason, 2024, 'current 2025 season excluded from completed trajectory');
  assert.strictEqual(t.firstPpg, 10);
  assert.strictEqual(t.latestPpg, 15);
  assert.strictEqual(t.deltaPpg, 5);
  assert.strictEqual(t.pctChange, 50);
  assert.strictEqual(t.slopePpgPerSeason, +slope.toFixed(2));
  assert.strictEqual(t.peakPpg, 15);
  assert.strictEqual(t.peakSeason, 2024);
  assert.strictEqual(t.posRankChange, 10 - 20);
  assert.strictEqual(t.gamesTotal, 65);
  const one = S.playerEvidence({ ...BASE, seasonHistory: { 2024: { ppg: 12, gp: 17 } } }, { currentSeason: 2026 });
  assert.strictEqual(one.productionTrajectory.status, 'insufficient-seasons');
  return { seasons: t.seasons, delta: t.deltaPpg, slope: t.slopePpgPerSeason, peak: t.peakPpg, posRankChange: t.posRankChange };
});

check('market appreciation and observed volatility exclude estimated marks and are not annualized', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const tr = ev.historicalMarket, vol = tr.volatility;
  const obs = [100, 110, 105, 120, 90, 100];
  const rets = obs.slice(1).map((v, i) => v / obs[i] - 1);
  const sd = refSampleSd(rets);
  assert.strictEqual(tr.totalChange, 0);
  assert.strictEqual(tr.totalPct, 0);
  assert.strictEqual(tr.observedPoints, 6);
  assert.strictEqual(tr.estimatedPoints, 1);
  assert.strictEqual(vol.status, 'known');
  assert.strictEqual(vol.pairs, 5);
  assert.strictEqual(vol.estimatedExcluded, 1);
  assert.strictEqual(vol.returnSdPct, +(sd * 100).toFixed(2));
  assert.strictEqual(vol.maxUpPct, +(Math.max(...rets) * 100).toFixed(2));
  assert.strictEqual(vol.maxDownPct, +(Math.min(...rets) * 100).toFixed(2));
  assert.strictEqual(vol.maxDrawdownPct, 25);
  assert.strictEqual(vol.rangePct, 30);
  assert.ok(vol.basis.includes('not annualized'));
  assert.ok(S.trendFromSeries([{ date: '2026-01-01', value: 100 }, { date: '2026-01-02', value: 101, estimated: true }]).volatility.status === 'insufficient-observations');
  return { totalPct: tr.totalPct, returnSdPct: vol.returnSdPct, maxDrawdownPct: vol.maxDrawdownPct, observedPoints: vol.observedPoints, estimatedExcluded: vol.estimatedExcluded };
});

check('roster marginal usefulness is exact legal-lineup loss and separate from player quality', () => {
  const roster = [
    { id: 'a', name: 'WR A', pos: 'WR', ppg: 20, healthyPpg: 20, projected: true, value: 6000, vorp: 10 },
    { id: 'b', name: 'WR B', pos: 'WR', ppg: 19, healthyPpg: 19, projected: true, value: 5600, vorp: 9 },
    { id: 'c', name: 'WR C', pos: 'WR', ppg: 18, healthyPpg: 18, projected: true, value: 5000, vorp: 8 },
    { id: 'd', name: 'WR D', pos: 'WR', ppg: 17, healthyPpg: 17, projected: true, value: 4500, vorp: 7 },
    { id: 'e', name: 'RB E', pos: 'RB', ppg: 10, healthyPpg: 10, projected: true, value: 2500, vorp: 1 },
    { id: 'f', name: 'RB F', pos: 'RB', ppg: 9, healthyPpg: 9, projected: true, value: 2000, vorp: 0 }
  ];
  const slots = ['WR', 'WR', 'RB', 'FLEX'];
  const wrd = S.playerEvidence(roster[3], { roster, slots, weeks: [], replacementLevel: 10, starterThreshold: 10 });
  assert.strictEqual(wrd.rosterUsefulness.status, 'known');
  assert.strictEqual(wrd.rosterUsefulness.marginalLineupPpg, 0, 'WR D does not enter the optimal lineup');
  assert.strictEqual(wrd.rosterUsefulness.roleSignal, 'quality-without-marginal-starting-value');
  assert.strictEqual(wrd.rosterUsefulness.strandedQualityEdge, 7);
  const wrc = S.playerEvidence(roster[2], { roster, slots, weeks: [], replacementLevel: 10 });
  assert.strictEqual(wrc.rosterUsefulness.marginalLineupPpg, 1, 'WR C starts in FLEX (18) over WR D (17)');
  assert.strictEqual(wrc.rosterUsefulness.baseLineupPpg, 67, 'A20+B19+RB E10+FLEX C18');
  assert.strictEqual(wrc.rosterUsefulness.roleSignal, 'adds-starting-lineup-value');
  assert.strictEqual(wrc.rosterUsefulness.strandedQualityEdge, null);
  const wrcWithout = S.lineupMarginal(roster, roster[2], { slots, weeks: [] });
  assert.strictEqual(wrcWithout.withoutPlayerLineupPpg, 66, 'without C: A20+B19+RB E10+FLEX WR D17');
  // Independent base: 20+19+10+18 = 67. Without C: 20+19+10+17 = 66. Difference 1.
  return { wrcMarginal: wrc.rosterUsefulness.marginalLineupPpg, wrcBase: wrc.rosterUsefulness.baseLineupPpg, strandedEdge: wrd.rosterUsefulness.strandedQualityEdge };
});

check('cross-engine parity: stat-catalog swing and quantiles match shared player evidence engine', () => {
  const ev = S.playerEvidence(BASE, CTX);
  const A = { wk: WEEKS.map(pts => ({ pts, finish: 1 })), gp: WEEKS.length, s: {}, mx: {}, tm: {}, games: [] };
  const swing = StatCatalog.byId.get('swing').calc(A);
  const median = StatCatalog.byId.get('median').calc(A);
  const floor = StatCatalog.byId.get('floor').calc(A);
  const ceiling = StatCatalog.byId.get('ceiling').calc(A);
  assert.strictEqual(+swing.toFixed(2), ev.production.weekly.sd);
  assert.strictEqual(+median.toFixed(2), ev.production.weekly.median);
  assert.strictEqual(+floor.toFixed(2), ev.production.weekly.floorQ25);
  assert.strictEqual(+ceiling.toFixed(2), ev.production.weekly.ceilingQ90);
  // Swing is sample SD (n-1): verify it differs from a population denominator.
  const m = refMean(WEEKS);
  const pop = Math.sqrt(WEEKS.reduce((a, x) => a + (x - m) ** 2, 0) / WEEKS.length);
  assert.ok(Math.abs(swing - pop) > 0.05);
  return { swing: +swing.toFixed(3), engineSd: ev.production.weekly.sd, median: +median.toFixed(2), floor: +floor.toFixed(2), ceiling: +ceiling.toFixed(2), populationSd: +pop.toFixed(3) };
});

check('real static data: real weekly player distribution independently recomputed', () => {
  const weekly = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/weekly/2026.json'), 'utf8'));
  const proj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/projections.json'), 'utf8'));
  const ktc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ktc-values.json'), 'utf8'));
  const scoring = { rec: 1, pass_yd: 0.04, pass_td: 4, pass_int: -2, rush_yd: 0.1, rush_td: 6, rec_yd: 0.1, rec_td: 6, fum_lost: -2, bonus_rec_te: 0.5 };
  const ppgMap = V.buildProjectedPpgMapByName(proj, scoring);
  const keys = weekly.keys;
  // Pick the skill player with the most weekly games and a KTC price.
  const candidates = Object.entries(weekly.players).filter(([, p]) => ['QB', 'RB', 'WR', 'TE'].includes(p.p));
  candidates.sort((a, b) => Object.keys(b[1].w).length - Object.keys(a[1].w).length);
  let chosen = null, fallback = null;
  for (const [pid, pl] of candidates) {
    const k = ktc.players.find(x => x.name.toLowerCase() === String(pl.n).toLowerCase());
    if (!k || !(k.sf > 0)) continue;
    if (!fallback) fallback = { pid, pl, k };
    const weeks = new Set();
    Object.values(pl.w).forEach(arr => { if (arr[0] && weekly.teams?.[arr[0]]) Object.keys(weekly.teams[arr[0]]).forEach(w => weeks.add(w)); });
    if (Object.keys(pl.w).length >= 10 && weeks.size > Object.keys(pl.w).length) { chosen = { pid, pl, k }; break; }
  }
  chosen = chosen || fallback;
  assert.ok(chosen, 'found a real player with weekly rows and KTC price');
  const { pid, pl, k } = chosen;
  const played = [], teamWeeks = new Set(), teams = new Set();
  Object.entries(pl.w).forEach(([week, arr]) => {
    const st = {}; keys.forEach((key, i) => { const v = arr[3 + i]; if (v) st[key] = v; });
    played.push(V.scoreStats(st, scoring));
    if (arr[0] && weekly.teams?.[arr[0]]) { teams.add(arr[0]); Object.keys(weekly.teams[arr[0]]).forEach(k => teamWeeks.add(k)); }
  });
  // Union of team weeks (correct for players traded mid-season: games can exceed one team's weeks).
  const teamGames = teamWeeks.size || null;
  const ppg = ppgMap.get(V.normName ? V.normName(pl.n) : V.normalizeName(pl.n)) ?? null;
  const ev = S.playerEvidence({ pid, name: pl.n, pos: pl.p, value: k.sf, ppg, healthyPpg: ppg, age: k.age, currentSeason: 2026, trendSeries: [] }, {
    currentSeason: 2026, weeklyPoints: played, teamGames, replacementLevel: 10, starterThreshold: 10
  });
  const mean = refMean(played), median = refMedian(played), sd = played.length > 1 ? refSampleSd(played) : null;
  const floor = refQuantile(played, 0.25), ceiling = refQuantile(played, 0.9);
  assert.strictEqual(ev.production.weekly.games, played.length);
  assert.strictEqual(ev.production.weekly.ppg, +mean.toFixed(2));
  assert.strictEqual(ev.production.weekly.median, +median.toFixed(2));
  assert.strictEqual(ev.production.weekly.floorQ25, +floor.toFixed(2));
  assert.strictEqual(ev.production.weekly.ceilingQ90, +ceiling.toFixed(2));
  if (sd != null) assert.strictEqual(ev.production.weekly.sd, +sd.toFixed(2));
  assert.strictEqual(ev.production.weekly.availabilityAdjustedPpg, teamGames ? +(refSum(played) / teamGames).toFixed(2) : null);
  assert.strictEqual(ev.productionRelativeToPrice.pointsPer1000Value, +(ppg / k.sf * 1000).toFixed(3));
  return {
    player: pl.n, pid, pos: pl.p, teams: [...teams], value: k.sf, projectedPpg: ppg, games: played.length, teamGames,
    mean: ev.production.weekly.ppg, median: ev.production.weekly.median, floor: ev.production.weekly.floorQ25,
    ceiling: ev.production.weekly.ceilingQ90, sd: ev.production.weekly.sd,
    availabilityAdjustedPpg: ev.production.weekly.availabilityAdjustedPpg,
    starterQualityWeeks: ev.production.starterQualityWeeks, pointsPer1000Value: ev.productionRelativeToPrice.pointsPer1000Value,
    season: weekly.season, source: 'static data/weekly/2026.json + data/projections.json + data/ktc-values.json'
  };
});

check('missing evidence stays unknown and rendered evidence is HTML-safe', () => {
  const miss = S.playerEvidence({ name: 'Ghost <RB>', pos: 'RB' }, {});
  assert.strictEqual(miss.marketValue.status, 'missing');
  assert.strictEqual(miss.production.weekly.status, 'unavailable');
  assert.strictEqual(miss.productionRelativeToPrice.status, 'unavailable');
  assert.strictEqual(miss.productionTrajectory.status, 'insufficient-seasons');
  assert.strictEqual(miss.rosterUsefulness.status, 'unavailable');
  assert.strictEqual(miss.positionalScarcity.status, 'unavailable');
  const ev = S.playerEvidence({ ...BASE, name: 'Test <WR>' }, CTX);
  const html = S.renderPlayerEvidenceHtml(ev);
  assert.ok(html.includes('data-player-evidence="1"'));
  assert.ok(!html.includes('<WR>'));
  assert.ok(!html.includes('NaN'));
  assert.ok(!html.includes('undefined'));
  assert.ok(html.includes('Weekly distribution'));
  assert.ok(html.includes('Production vs price'));
  assert.ok(html.includes('Roster usefulness'));
  assert.ok(html.includes('Trajectory'));
  return { limitations: miss.limitations.length, htmlLength: html.length };
});

check('consumer integration: evidence UI, compare line and team usefulness render new metrics safely', () => {
  const code = fs.readFileSync(path.join(ROOT, 'strategy-evidence-ui.js'), 'utf8');
  const win = { VaultStrategyCore: S, Vault: V };
  vm.runInNewContext(code, { window: win, Vault: V, console: { warn() {} } });
  const ui = win.VaultStrategyUI;
  assert.ok(ui && typeof ui.playerEvidenceHtml === 'function');
  const cardHtml = ui.playerEvidenceHtml({ pid: 'pl1', player: 'Fixture <WR>', pos: 'WR', age: 26, value: 4000, ppg: 14, healthyPpg: 15, vorp: 5, seasonHistory: SEASONS, trendSeries: TREND, replacementLevel: 10 }, {
    currentSeason: 2025, weeklyPoints: WEEKS, teamGames: 17, starterThreshold: 12, playerPool: POOL, tradeStats: { count: 8, windowDays: 30 }
  });
  assert.ok(cardHtml.includes('Week'));
  assert.ok(cardHtml.includes('Weekly distribution'));
  assert.ok(cardHtml.includes('Production vs price'));
  assert.ok(!cardHtml.includes('NaN') && !cardHtml.includes('undefined') && !cardHtml.includes('<WR>'));
  const line = ui.compareEvidenceLine({ pid: 'pl1', name: 'Fixture WR', pos: 'WR', age: 26, value: 4000, ppg: 14, healthyPpg: 15, vorp: 5, seasons: {} }, {
    currentSeason: 2025, weeklyPoints: WEEKS, teamGames: 17, replacementLevel: 10, trendSeries: TREND, playerPool: POOL, score: () => null
  });
  assert.ok(line.includes('median')); assert.ok(line.includes('pts/$1k')); assert.ok(!line.includes('NaN'));
  const P = (id, pos, ppg, value, age = 25) => ({ id, name: id, pos, ppg, healthyPpg: ppg, projected: true, value, age, vorp: ppg - 10 });
  const slots = ['WR', 'WR', 'RB', 'FLEX'];
  const t = { rosterId: 1, teamName: 'Team One', ownerId: 'u1', strategySeason: 2026, record: { wins: 8, losses: 4, ties: 0 }, plist: [P('w1', 'WR', 20, 6000), P('w2', 'WR', 19, 5600), P('w3', 'WR', 18, 5000), P('w4', 'WR', 17, 4500), P('r1', 'RB', 10, 2500), P('t1', 'TE', 7, 1500)], picks: [{ season: 2027, round: 1, original: 1, value: 3000 }] };
  const league = { season: 2026, roster_positions: slots.concat(['BN']), scoring_settings: { rec: 1 } };
  const teamHtml = ui.teamAssessmentHtml(t, [t], { slots, league, href: 'trade.html' });
  assert.ok(teamHtml.includes('data-roster-usefulness="1"'), 'team analyzer usefulness block rendered');
  assert.ok(teamHtml.includes('Quality without current starting value') && teamHtml.includes('w4'), 'stranded quality names roster-specific redundant asset');
  assert.ok(!teamHtml.includes('NaN') && !teamHtml.includes('undefined'));
  return { cardHtmlLength: cardHtml.length, compareLineLength: line.length, teamHtmlLength: teamHtml.length, teamUsefulness: teamHtml.includes('data-roster-usefulness="1"') };
});

const receipt = {
  schemaVersion: 'vault50-player-analytics-v1',
  generatedAt: new Date().toISOString(),
  milestone: 'Milestone 2 — Player Analytics',
  engine: 'strategy-core.js player evidence + player-card.js + strategy-evidence-ui.js + stat-catalog.js + compare.html + market.html + player_rankings.html',
  passed, failed, failures, results
};
fs.mkdirSync(path.join(ROOT, 'docs/audit/vault50'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/player-analytics.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(`Vault 5.0 player analytics checks: ${passed} passed, ${failed} failed`);
if (failed) { console.error(failures.join('\n')); process.exit(1); }
