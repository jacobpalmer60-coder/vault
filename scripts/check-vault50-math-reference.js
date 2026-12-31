#!/usr/bin/env node
'use strict';
/* Vault 5.0 independent mathematical reference checks.
   Independent reference values/hand fixtures for player evidence, roster/lineup
   construction, competitive window, draft capital/selection outcomes, manager
   effectiveness and league simulation. Does not import engine internals as an
   oracle. Writes docs/audit/vault50/math-reference.json/.md and exits nonzero on
   any failed assertion (including confirmed engine/test defects). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.resolve(__dirname, '..');
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const Contracts = require(path.join(ROOT, 'vault-contracts.js'));
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-core.js'))(V, Contracts, { DynastyIntelligence: DI });
const RosterPlan = require(path.join(ROOT, 'roster-plan.js'))(V, { QB: [30], RB: [26], WR: [27], TE: [28] });
const TeamImpact = require(path.join(ROOT, 'team-impact.js'));
const LI = require(path.join(ROOT, 'league-intelligence.js'));
const DR = require(path.join(ROOT, 'draft-rules.js'));

const checks = [];
const sections = [];
function check(id, section, fn) {
  if (!sections.includes(section)) sections.push(section);
  try {
    const detail = fn();
    checks.push({ id, section, ok: true, detail: detail === undefined ? null : detail });
    console.log('PASS ' + id);
  } catch (e) {
    checks.push({ id, section, ok: false, error: e && e.message ? e.message : String(e), stack: e && e.stack ? e.stack.split('\n').slice(0, 5).join('\n') : null });
    console.log('FAIL ' + id + ' — ' + (e && e.message ? e.message : String(e)));
  }
}
function eq(got, want, msg) {
  if ((got && typeof got === 'object') || (want && typeof want === 'object')) { assert.deepEqual(got, want, msg); return; }
  assert.ok(Object.is(got, want) || got === want, (msg || 'equal') + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
}
function close(got, want, eps = 1e-6, msg = '') {
  assert.ok(typeof got === 'number' && Number.isFinite(got), (msg || 'close') + ': got non-finite ' + String(got));
  assert.ok(typeof want === 'number' && Number.isFinite(want), (msg || 'close') + ': expected non-finite ' + String(want));
  assert.ok(Math.abs(got - want) <= eps, (msg || 'close') + ': got ' + got + ', want ' + want + ' (tol ' + eps + ')');
}
function ok(v, msg) { assert.ok(v, msg || 'expected truthy'); }
function throws(fn, msg) { assert.throws(fn, msg); }

/* ---------------- independent reference helpers ---------------- */
const sum = xs => xs.reduce((a, b) => a + b, 0);
const mean = xs => xs.length ? sum(xs) / xs.length : null;
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const sortNum = xs => xs.slice().sort((a, b) => a - b);
function refQuantile(xs, q) {
  const s = sortNum(xs), i = (s.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
const refMedian = xs => refQuantile(xs, 0.5);
function refSampleSd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((n, x) => n + (x - m) ** 2, 0) / (xs.length - 1));
}
function refMad(xs) {
  const m = refMedian(xs);
  return refMedian(xs.map(x => Math.abs(x - m)));
}
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const SLOT_ALLOWS = { FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'] };
const allows = slot => SLOT_ALLOWS[slot] || [slot];
const isFlex = slot => allows(slot).length > 1;

/* Exhaustive legal lineup reference with distinct player indices (no duplicate use). */
function refBestLineup(players, slots, scoreFn) {
  const n = players.length;
  let best = { total: 0, filled: 0, assign: Array(slots.length).fill(null) };
  const assign = Array(slots.length).fill(null);
  function visit(si, usedMask, score, filled) {
    if (si === slots.length) {
      if (score > best.total + 1e-9 || (Math.abs(score - best.total) <= 1e-9 && filled > best.filled)) {
        best = { total: score, filled, assign: assign.slice() };
      }
      return;
    }
    // Leave slot empty.
    visit(si + 1, usedMask, score, filled);
    const allowed = allows(slots[si]);
    for (let i = 0; i < n; i++) {
      if (usedMask & (1 << i)) continue;
      const p = players[i];
      if (!p || !allowed.includes(p.pos)) continue;
      // Duplicate identities must never be placed twice. Callers pass unique IDs
      // for reference fixtures; if duplicates exist, require distinct id values.
      let dup = false;
      for (let j = 0; j < si; j++) {
        const k = assign[j];
        if (k != null && p.id != null && players[k]?.id != null && String(players[k].id) === String(p.id)) { dup = true; break; }
      }
      if (dup) continue;
      const v = scoreFn ? scoreFn(p, i) : p.ppg;
      if (v == null || !Number.isFinite(v) || v < 0) continue;
      assign[si] = i;
      visit(si + 1, usedMask | (1 << i), score + v, filled + 1);
      assign[si] = null;
    }
  }
  visit(0, 0, 0, 0);
  return best;
}

/* ---------------- A. Player production / replacement / availability ---------------- */
check('player: weekly distribution, quantiles, sample SD, starter quality and availability', 'player', () => {
  const WEEKS = [20, 4, 15, 8, 18, 6, 11, 0, 22, 9, 14, 7];
  const sorted = sortNum(WEEKS);
  const m = mean(WEEKS), sd = refSampleSd(WEEKS);
  const ev = S.playerEvidence(
    { id: 'p1', name: 'Parity WR', pos: 'WR', age: 26, value: 4000, ppg: 14, healthyPpg: 15, currentSeason: 2025, seasonHistory: { 2024: { ppg: 15, gp: 15, points: 225, posRank: 10 } } },
    { currentSeason: 2025, weeklyPoints: WEEKS, starterThreshold: 12, replacementLevel: 10, teamGames: 17 }
  );
  const w = ev.production.weekly;
  eq(w.status, 'known'); eq(w.games, 12); eq(w.points, 134); close(w.ppg, m, 0.011, 'ppg');
  close(w.median, refMedian(WEEKS), 0.011, 'median'); close(w.floorQ25, refQuantile(WEEKS, 0.25), 0.011, 'q25');
  close(w.ceilingQ90, refQuantile(WEEKS, 0.9), 0.011, 'q90'); eq(w.min, 0); eq(w.max, 22);
  close(w.sd, sd, 0.011, 'sample sd'); close(w.cv, sd / m, 0.001, 'cv');
  close(w.mad, refMad(WEEKS), 0.011, 'mad'); close(w.iqr, refQuantile(WEEKS, 0.75) - refQuantile(WEEKS, 0.25), 0.011, 'iqr');
  eq(w.aboveMedianWeeks, WEEKS.filter(v => v > refMedian(WEEKS)).length);
  close(w.aboveMedianRate, WEEKS.filter(v => v > refMedian(WEEKS)).length / 12, 0.001, 'above median rate');
  eq(w.starterQualityWeeks, WEEKS.filter(v => v >= 12).length);
  close(w.starterQualityRate, WEEKS.filter(v => v >= 12).length / 12, 0.001, 'starter rate');
  eq(w.teamGames, 17); eq(w.missedGames, 5);
  close(w.observedAvailabilityShare, 12 / 17, 0.001, 'observed availability');
  close(w.availabilityAdjustedPoints, 134, 0.011, 'availability adjusted points');
  close(w.availabilityAdjustedPpg, 134 / 17, 0.011, 'availability adjusted ppg');
  eq(ev.production.consistency.games, 12); close(ev.production.consistency.weeklySd, sd, 0.011, 'consistency sd');
  close(ev.production.consistency.weeklyCv, sd / m, 0.001, 'consistency cv');
  return { games: w.games, median: w.median, q25: w.floorQ25, q90: w.ceilingQ90, sampleSd: w.sd, availability: w.observedAvailabilityShare, independent: { mean: m, median: refMedian(WEEKS), q25: refQuantile(WEEKS, 0.25), q90: refQuantile(WEEKS, 0.9), sampleSd: sd } };
});

check('player: zero is a played game; null/NaN/missing are not zero; explicit DNP rows set availability denominator', 'player', () => {
  const input = [10, null, { pts: 5 }, { played: false }, NaN, { points: '15' }, { points: '8' }];
  const played = [10, 5, 15, 8];
  const ev = S.playerEvidence({ id: 'p2', name: 'Sparse', pos: 'RB', value: 1000, ppg: 9, currentSeason: 2026 }, { currentSeason: 2026, weeklyPoints: input });
  const w = ev.production.weekly;
  eq(w.status, 'known'); eq(w.games, 4); eq(w.points, 38); eq(w.entriesSupplied, 5); eq(w.dnpRows, 1);
  close(w.ppg, mean(played), 0.011, 'ppg'); close(w.median, refMedian(played), 0.011, 'median');
  close(w.floorQ25, refQuantile(played, 0.25), 0.011, 'q25'); close(w.ceilingQ90, refQuantile(played, 0.9), 0.011, 'q90');
  close(w.sd, refSampleSd(played), 0.011, 'sample sd');
  close(w.observedAvailabilityShare, 4 / 5, 0.001, 'availability denominator uses explicit rows when DNP rows exist');
  close(w.availabilityAdjustedPpg, 38 / 5, 0.011, 'availability adjusted ppg (4 played / 5 rows)');
  eq(w.teamGames, null); eq(w.missedGames, null); eq(w.starterThreshold, null); eq(w.starterQualityStatus, 'threshold-not-supplied');
  return { played: w.games, rowsSupplied: w.entriesSupplied, dnpRows: w.dnpRows, availability: w.observedAvailabilityShare, availabilityBasis: w.availabilityBasis };
});

check('player: sample SD vs population SD and average-of-two median convention', 'player', () => {
  const ev = S.playerEvidence({ id: 'p3', name: 'Two', pos: 'TE', value: 500, ppg: 5, currentSeason: 2026 }, { currentSeason: 2026, weeklyPoints: [0, 10], starterThreshold: 5 });
  const w = ev.production.weekly;
  close(w.sd, Math.sqrt(50), 0.011, 'sample SD n-1 for [0,10]');
  ok(Math.abs(w.sd - 5) > 1, 'must not use population SD 5');
  close(w.median, 5, 0.011, 'median of even cohort uses average of middle pair');
  const ev4 = S.playerEvidence({ id: 'p4', name: 'Four', pos: 'WR', value: 500, ppg: 2, currentSeason: 2026 }, { currentSeason: 2026, weeklyPoints: [1, 2, 3, 4] });
  close(ev4.production.weekly.median, 2.5, 0.011, 'median of [1,2,3,4]');
  return { sampleSd: w.sd, populationSd: 5, evenMedian: ev4.production.weekly.median };
});

check('player: projected availability, replacement edge and availability-adjusted value; explicit zero remains valid', 'player', () => {
  const ev = S.playerEvidence({ id: 'p5', name: 'Avail', pos: 'WR', value: 4000, ppg: 18, healthyPpg: 18, gamesLeft: 10, weeksLeft: 12, currentSeason: 2026 }, { currentSeason: 2026, replacementLevel: 10, teamGames: 10 });
  close(ev.production.projected.ppg, 18, 1e-9); close(ev.production.availability.availabilityShareProjected, 10 / 12, 0.001);
  close(ev.production.availability.projectedAvailabilityPct, 83.3, 0.05); close(ev.production.availability.expectedPpgPerTeamWeek, 15, 0.011);
  close(ev.production.replacementAdjusted.healthyValue, 8, 0.011); close(ev.production.replacementAdjusted.availabilityAdjustedValue, 8 * 10 / 12, 0.011);
  close(ev.production.replacementAdjusted.availabilityShareUsed, 10 / 12, 0.001);
  const zero = S.playerEvidence({ id: 'p6', name: 'ZeroPpg', pos: 'RB', value: 100, ppg: 0, currentSeason: 2026 }, { currentSeason: 2026, replacementLevel: 5 });
  close(zero.production.projected.ppg, 0, 1e-9, 'explicit zero ppg stays 0');
  close(zero.production.replacementAdjusted.value, -5, 1e-9, 'explicit zero minus replacement');
  const noPrice = S.playerEvidence({ id: 'p7', name: 'NoPrice', pos: 'WR', value: null, ppg: 10, currentSeason: 2026 }, { currentSeason: 2026, replacementLevel: 5 });
  eq(noPrice.marketValue.value, null); eq(noPrice.marketValue.status, 'missing'); eq(noPrice.productionRelativeToPrice.status, 'unavailable');
  const missingPpg = S.playerEvidence({ id: 'p8', name: 'Missing', pos: 'WR', value: 100, projected: false, ppg: 12, currentSeason: 2026 }, { currentSeason: 2026, replacementLevel: 5 });
  eq(missingPpg.production.projected.ppg, null); eq(missingPpg.production.projected.status, 'missing');
  return { projectedAvailability: ev.production.availability.projectedAvailabilityPct, availabilityAdjustedVorp: ev.production.replacementAdjusted.availabilityAdjustedValue, zeroPpgEdge: zero.production.replacementAdjusted.value, unpricedStatus: noPrice.productionRelativeToPrice.status };
});

check('player: positional scarcity from pool demand, supplied replacement precedence and unknown pool handling', 'player', () => {
  const pool = [{ pos: 'WR', ppg: 20 }, { pos: 'WR', ppg: 16 }, { pos: 'WR', ppg: 12 }, { pos: 'WR', ppg: 8 }, { pos: 'RB', ppg: 14 }];
  const ev = S.playerEvidence({ id: 'p9', name: 'Pooled', pos: 'WR', value: 2000, ppg: 12, currentSeason: 2026 }, { currentSeason: 2026, playerPool: pool, starterDemand: 2 });
  const sc = ev.positionalScarcity;
  const desc = [20, 16, 12, 8];
  eq(sc.replacementLevel, desc[2], 'replacement is best player outside demand of 2');
  eq(sc.positionPoolSize, 4); eq(sc.positionTopPpg, 20); eq(sc.positionMedianPpg, 14); eq(sc.vorp, 0);
  close(sc.replacementPctOfTop, 12 / 20, 0.001); close(sc.replacementEdgePctOfTop, 8 / 20, 0.001);
  eq(sc.replacementLevelSource, 'derived from supplied pool: best player outside starter demand');
  const supplied = S.playerEvidence({ id: 'p10', name: 'Supplied', pos: 'WR', value: 2000, ppg: 18, currentSeason: 2026 }, { currentSeason: 2026, playerPool: pool, starterDemand: 2, replacementLevel: 15 });
  eq(supplied.positionalScarcity.replacementLevel, 15); eq(supplied.positionalScarcity.replacementLevelSource, 'supplied replacement level');
  close(supplied.positionalScarcity.vorp, 3, 1e-9);
  const none = S.playerEvidence({ id: 'p11', name: 'NoPool', pos: 'TE', value: 500, ppg: 8, currentSeason: 2026 }, { currentSeason: 2026 });
  eq(none.positionalScarcity.replacementLevel, null); eq(none.positionalScarcity.vorp, null); eq(none.positionalScarcity.status, 'unavailable');
  return { derivedReplacement: sc.replacementLevel, poolSize: sc.positionPoolSize, suppliedReplacement: supplied.positionalScarcity.replacementLevel, suppliedVorp: supplied.positionalScarcity.vorp };
});

check('player: observed weekly replacement edge and team-game denominator', 'player', () => {
  const WEEKS = [20, 4, 15, 8, 18, 6, 11, 0, 22, 9, 14, 7];
  const ev = S.playerEvidence({ id: 'p12', name: 'Edge', pos: 'WR', value: 4000, ppg: 14, currentSeason: 2025 }, { currentSeason: 2025, weeklyPoints: WEEKS, replacementLevel: 10, teamGames: 17 });
  const rw = ev.production.replacementAdjusted.observedWeekly;
  eq(rw.replacementLevel, 10); eq(rw.aboveReplacementWeeks, WEEKS.filter(v => v >= 10).length);
  close(rw.totalEdge, sum(WEEKS.map(v => v - 10)), 0.011); close(rw.meanEdgePerPlayedGame, mean(WEEKS) - 10, 0.011);
  close(rw.edgePerTeamGame, sum(WEEKS.map(v => v - 10)) / 17, 0.011);
  return rw;
});

/* ---------------- B. Roster strength, construction, depth and lineup legality ---------------- */
const P = (id, pos, ppg, value, age = 26, extra = {}) => ({ id, name: id, pos, ppg, value, age, projected: true, ...extra });

check('roster: exhaustive flex lineup, depth, flex premium and value/HHI accounting', 'roster', () => {
  V._lineupWeeks = [];
  const plist = [
    P('QB1', 'QB', 20, 5000), P('RB1', 'RB', 16, 4000), P('RB2', 'RB', 12, 2500),
    P('WR1', 'WR', 15, 4200), P('WR2', 'WR', 10, 1500), P('WR3', 'WR', 9, 900), P('TE1', 'TE', 8, 1000)
  ];
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
  const team = { rosterId: '1', teamName: 'T', plist, picks: [], projectionSeasonMatches: true };
  const a = RosterPlan.analyze(team, slots);
  eq(a.status, 'ok');
  const ref = refBestLineup(plist, slots, p => p.ppg);
  close(a.lineup.meanPointsPpg, ref.total, 1e-4, 'lineup mean vs exhaustive');
  eq(a.lineup.filledSlotsMean, 6); eq(a.lineup.unfilledSlotsMean, 0); eq(a.lineup.fillRatePct, 100);
  const eng = V.bestSlotAssignment(plist, slots, p => p.ppg);
  close(eng.total, ref.total, 1e-9, 'engine total vs exhaustive');
  eq(eng.starters.filter(s => s.playerIndex != null).map(s => s.playerIndex).sort().join(','), ref.assign.slice().sort().join(','), 'starters unique and optimal assignment');
  close(sum(eng.starters.map(s => s.projectedPoints)), eng.total, 1e-9, 'starter points sum to total');
  // Independent marginals: remove a starter from the optimal base roster.
  const base = ref.total;
  const refMarginal = id => {
    const without = plist.filter(p => p.id !== id);
    return Math.max(0, base - refBestLineup(without, slots, p => p.ppg).total);
  };
  for (const row of a.players) close(row.marginalPpg, refMarginal(row.id), 1e-3, 'marginal ' + row.id);
  close(a.depth.meanStarterLossPpg, sum(V.bestSlotAssignment(plist, slots, p => p.ppg).starters.filter(s => s.playerIndex != null).map(s => refMarginal(s.id))) / 6, 1e-3, 'mean starter loss');
  close(a.depth.worstStarterLossPpg, Math.max(...eng.starters.filter(s => s.playerIndex != null).map(s => refMarginal(s.id))), 1e-3, 'worst starter loss');
  const value = a.value, values = plist.map(p => p.value), totalValue = sum(values);
  close(value.pricedMarketValue, totalValue, 0.01);
  close(value.starterValue + value.usefulBenchValue + value.nonContributingValue, totalValue, 0.01, 'value partition identity');
  eq(value.accountingOk, true);
  close(a.concentration.hhi, +values.reduce((n, v) => n + (v / totalValue) ** 2, 0).toFixed(4), 1e-9, 'HHI');
  close(a.concentration.top1SharePct, +(100 * Math.max(...values) / totalValue).toFixed(1), 1e-9, 'top1 share');
  close(a.concentration.weightedAge, values.reduce((n, v, i) => n + v * plist[i].age, 0) / totalValue, 1e-9, 'value weighted age');
  const dedicated = refBestLineup(plist, ['QB', 'RB', 'WR', 'TE'], p => p.ppg).total;
  close(a.flex.dedicatedOnlyPointsPpg, dedicated, 1e-3, 'dedicated only lineup');
  close(a.flex.premiumPpg, base - dedicated, 1e-3, 'flex premium');
  const flexLoss = [4, 5].map(i => base - refBestLineup(plist, slots.filter((_, j) => j !== i), p => p.ppg).total);
  close(a.flex.opportunityCostPpg, mean(flexLoss), 1e-3, 'flex opportunity cost');
  return { rosterPlanMean: a.lineup.meanPointsPpg, exhaustiveBest: base, flexPremium: a.flex.premiumPpg, flexOpportunityCost: a.flex.opportunityCostPpg, hhi: a.concentration.hhi, depthMean: a.depth.meanStarterLossPpg };
});

check('roster: randomized exhaustive legal-lineup checks across formats, vacancies, negatives and missing projections', 'roster', () => {
  V._lineupWeeks = [];
  const formats = [
    ['QB', 'RB', 'WR', 'TE', 'FLEX'],
    ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'],
    ['QB', 'WR', 'WR', 'WR', 'RB', 'TE', 'REC_FLEX', 'FLEX'],
    ['QB', 'RB', 'WR', 'WR', 'WRRB_FLEX'],
    ['SUPER_FLEX', 'RB', 'RB', 'WR', 'TE', 'FLEX']
  ];
  const positions = ['QB', 'RB', 'WR', 'TE'];
  const rnd = lcg(20261231);
  let compared = 0, totalGames = 0;
  for (let t = 0; t < 24; t++) {
    const slots = formats[t % formats.length];
    const nPlayers = Math.max(3, Math.min(8, Math.floor(rnd() * 6) + 3));
    const players = [];
    for (let i = 0; i < nPlayers; i++) {
      const pos = positions[Math.floor(rnd() * positions.length)];
      const r = rnd();
      const projected = r > 0.12;
      const ppgRaw = rnd() < 0.15 ? -1 - rnd() * 5 : rnd() * 22;
      players.push({ id: 'p' + i, name: 'P' + i, pos, ppg: projected ? Math.round(ppgRaw * 10) / 10 : NaN, value: 100 + Math.floor(rnd() * 5000), age: 22 + Math.floor(rnd() * 10), projected });
      totalGames++;
    }
    const scoreFn = p => p.projected === false || !Number.isFinite(p.ppg) ? NaN : p.ppg;
    const ref = refBestLineup(players, slots, scoreFn);
    const got = V.bestSlotAssignment(players, slots, scoreFn);
    close(got.total, ref.total, 1e-7, 'random lineup total t=' + t + ' slots=' + slots.join('/'));
    eq(got.unfilledSlots, slots.length - ref.filled, 'filled slots t=' + t);
    const used = got.starters.filter(s => s.playerIndex != null).map(s => s.playerIndex);
    eq(new Set(used).size, used.length, 'unique starters t=' + t);
    close(sum(got.starters.map(s => s.projectedPoints)), got.total, 1e-7, 'sum starters t=' + t);
    if (used.length) {
      const ids = used.map(i => String(players[i].id));
      eq(new Set(ids).size, ids.length, 'unique starter ids t=' + t);
    }
    // RosterPlan must agree with the same independent optimum on unique-id rosters.
    const rp = RosterPlan.analyze({ rosterId: 'r' + t, teamName: 'T' + t, plist: players.map(p => ({ ...p })), picks: [], projectionSeasonMatches: true }, slots);
    eq(rp.status, 'ok', 'roster plan status t=' + t);
    close(rp.lineup.meanPointsPpg, ref.total, 1e-4, 'roster plan mean t=' + t);
    eq(rp.lineup.filledSlotsMean, ref.filled, 'roster plan filled t=' + t);
    compared++;
  }
  return { fixtures: compared, playerRowsGenerated: totalGames, slugFormats: formats.length };
});

check('roster: weekly availability scoring and period statistics (18-character availability map)', 'roster', () => {
  const avail = '1'.repeat(18);
  const outWeek = (w) => avail.slice(0, w - 1) + '0' + avail.slice(w);
  const plist = [
    P('qb', 'QB', 20, 3000, 26, { avail: outWeek(16) }),
    P('wr1', 'WR', 15, 2000, 25, { avail }),
    P('wr2', 'WR', 10, 1000, 24, { avail: outWeek(15) }),
    P('rb1', 'RB', 12, 1200, 27, { avail }),
    P('rb2', 'RB', 8, 500, 28, { avail })
  ];
  const slots = ['QB', 'RB', 'WR', 'FLEX'];
  const weeks = [15, 16, 17];
  V._lineupWeeks = weeks;
  const perWeekScores = w => plist.map(p => p.projected === false ? NaN : (p.avail[w - 1] === '0' ? NaN : p.ppg));
  const refPeriods = weeks.map(w => refBestLineup(plist, slots, (p, i) => perWeekScores(w)[i]).total);
  const refLineup = { mean: mean(refPeriods), median: refMedian(refPeriods), floor: Math.min(...refPeriods), ceiling: Math.max(...refPeriods), sd: refSampleSd(refPeriods) };
  const a = RosterPlan.analyze({ rosterId: '1', teamName: 'T', plist, picks: [], projectionSeasonMatches: true }, slots);
  eq(a.status, 'ok'); eq(a.basis, 'weekly-projections'); eq(a.lineup.periods, 3); eq(a.lineup.weeks, 3);
  close(a.lineup.meanPointsPpg, refLineup.mean, 1e-3, 'weekly mean'); close(a.lineup.medianPointsPpg, refLineup.median, 1e-3, 'weekly median');
  close(a.lineup.floorPointsPpg, refLineup.floor, 1e-3, 'weekly floor'); close(a.lineup.ceilingPointsPpg, refLineup.ceiling, 1e-3, 'weekly ceiling');
  close(a.lineup.sdPointsPpg, refLineup.sd, 1e-3, 'weekly sample SD');
  close(a.lineup.filledSlotsMean, mean(weeks.map(w => refBestLineup(plist, slots, (p, i) => perWeekScores(w)[i]).filled)), 0.01, 'filled slots mean');
  eq(a.lineup.unfilledSlotsMean, +(mean(weeks.map(w => slots.length - refBestLineup(plist, slots, (p, i) => perWeekScores(w)[i]).filled))).toFixed(2));
  // Marginal for QB: independent loss averaged across weeks.
  const baseAvg = mean(refPeriods);
  let withoutSum = 0;
  for (const w of weeks) {
    const list = plist.filter(p => p.id !== 'qb');
    const fullScores = new Map(plist.map(p => [p.id, p.avail[w - 1] === '0' ? NaN : p.ppg]));
    withoutSum += refBestLineup(list, slots, p => fullScores.get(p.id)).total;
  }
  const qbRow = a.players.find(p => p.id === 'qb');
  close(qbRow.marginalPpg, Math.max(0, baseAvg - withoutSum / weeks.length), 1e-3, 'weekly QB marginal');
  eq(qbRow.starts, 2); // QB out week 16
  close(a.depth.position.QB.absenceLossPpg, 20, 0.011, 'QB absence loss is 20 in both weeks he starts');
  V._lineupWeeks = [];
  return { periods: refPeriods, lineup: refLineup, qbMarginal: qbRow.marginalPpg, qbStarts: qbRow.starts, fillRatePct: a.lineup.fillRatePct };
});

check('roster: missing projections, unpriced values and duplicate identity rejection semantics', 'roster', () => {
  V._lineupWeeks = [];
  const mixed = [
    P('good', 'WR', 12, 1000),
    { id: 'noproj', name: 'NoProj', pos: 'WR', projected: false, ppg: 99, value: 200, age: 24 },
    P('unpriced', 'RB', 10, null),
    P('zeroValue', 'TE', 0, 0)
  ];
  const a = RosterPlan.analyze({ rosterId: '1', teamName: 'T', plist: mixed, picks: [], projectionSeasonMatches: true }, ['WR', 'RB', 'TE']);
  eq(a.status, 'ok');
  eq(a.value.pricedPlayers, 2); eq(a.value.unpricedPlayers, 2);
  close(a.value.pricedMarketValue, 1200, 0.01, 'unpriced and explicit zero value are not positive priced value');
  close(a.value.starterValue + a.value.usefulBenchValue + a.value.nonContributingValue, 1200, 0.01, 'value accounting excludes unpriced and zero-value assets');
  const noproj = a.players.find(p => p.id === 'noproj'), unpriced = a.players.find(p => p.id === 'unpriced');
  eq(noproj.projected, false); eq(noproj.role, 'no-projection'); eq(noproj.starts, 0);
  eq(unpriced.value, null); eq(unpriced.priced, false);
  // Lineup optimum must ignore the unprojected player's stored ppg (12 WR + 10 RB + 0 TE).
  close(a.lineup.meanPointsPpg, 22, 0.01, 'unprojected player cannot enter the lineup');
  const none = RosterPlan.analyze({ rosterId: '1', teamName: 'T', plist: [{ id: 'np', name: 'NP', pos: 'WR', projected: false, ppg: 10, value: 100 }], picks: [], projectionSeasonMatches: true }, ['WR']);
  eq(none.status, 'unavailable'); ok(/projection/i.test(none.reason)); eq(none.lineup, null);
  const empty = RosterPlan.analyze({ rosterId: '1', teamName: 'T', plist: [], picks: [], projectionSeasonMatches: true }, ['WR']);
  eq(empty.status, 'unavailable');
  const dup = RosterPlan.analyze({ rosterId: '1', teamName: 'T', plist: [P('same', 'WR', 10, 100), P('same', 'WR', 10, 100)], picks: [], projectionSeasonMatches: true }, ['WR', 'WR']);
  eq(dup.status, 'unavailable'); ok(/duplicat/i.test(dup.reason));
  return { mixedStatus: a.status, pricedPlayers: a.value.pricedPlayers, unpricedPlayers: a.value.unpricedPlayers, noProjectionRole: noproj.role, duplicateRosterStatus: dup.status, duplicateReason: dup.reason };
});

check('team-impact: before/after pair arithmetic, pick keys and unknown handling', 'roster', () => {
  const beforeA = { rosterId: 'A', teamName: 'Alpha', total: 1000, picksValue: 500, overall: 1500, opt: 100, plist: [1, 2], picks: [{ season: 2027, round: 1, original: 'A' }] };
  const beforeB = { rosterId: 'B', teamName: 'Beta', total: 1200, picksValue: 300, overall: 1500, opt: 98, plist: [1], picks: [{ season: 2027, round: 1, original: 'B' }] };
  const afterA = { rosterId: 'A', teamName: 'Alpha', total: 900, picksValue: 800, overall: 1700, opt: 96, plist: [2], picks: [{ season: 2027, round: 1, original: 'B' }] };
  const afterB = { rosterId: 'B', teamName: 'Beta', total: 1300, picksValue: 0, overall: 1300, opt: 102, plist: [2], picks: [] };
  const givenA = [{ type: 'player', id: 'p1', value: 300 }, { type: 'pick', season: 2027, round: 1, original: 'A', value: 200 }];
  const givenB = [{ type: 'player', id: 'p2', value: 500 }, { type: 'pick', season: 2027, round: 1, original: 'B', value: 100 }];
  const pair = TeamImpact.pair({ A: beforeA, B: beforeB }, { A: afterA, B: afterB }, givenA, givenB);
  eq(pair.A.incoming.playerValue, 500); eq(pair.A.incoming.pickValue, 100); eq(pair.A.incoming.picks, 1);
  eq(pair.A.outgoing.playerValue, 300); eq(pair.A.outgoing.pickValue, 200);
  eq(pair.A.change.playerValue, -100); eq(pair.A.change.pickValue, 300); eq(pair.A.change.overall, 200); eq(pair.A.change.lineupPpg, -4);
  eq(pair.A.change.playerCount, -1); eq(pair.A.change.pickCount, 0);
  eq(pair.A.picksAdded, ['2027-1-B']); eq(pair.A.picksRemoved, ['2027-1-A']);
  eq(pair.B.change.playerValue, 100); eq(pair.B.change.pickValue, -300); eq(pair.B.change.lineupPpg, 4);
  // Symmetry: A incoming equals B outgoing.
  assert.deepEqual(pair.A.incoming, pair.B.outgoing); assert.deepEqual(pair.A.outgoing, pair.B.incoming);
  // Unknown/missing inputs remain null, not zero.
  const unk = TeamImpact.pair(
    { A: { ...beforeA, opt: null, total: null, projectionSeasonMatches: true, overall: null }, B: beforeB },
    { A: { ...afterA, opt: 90, projectionSeasonMatches: false }, B: afterB }, givenA, givenB
  );
  eq(unk.A.before.lineupPpg, null); eq(unk.A.after.lineupPpg, null); eq(unk.A.change.lineupPpg, null);
  const exp = TeamImpact.explain(unk.A, 'neutral').join(' | ');
  ok(/projections unavailable/i.test(exp), 'explain discloses unavailable lineup projections');
  ok(/market totals are unavailable/i.test(exp), 'explain discloses unknown totals');
  // rosterEvidence weekly independent reference + duplicate guard.
  const weeks = [15, 16];
  const players = [
    { id: 'a', pos: 'WR', ppg: 10, projected: true, avail: '1'.repeat(18) },
    { id: 'b', pos: 'WR', ppg: 8, projected: true, avail: '1'.repeat(18) },
    { id: 'c', pos: 'RB', ppg: 9, projected: true, avail: '1'.repeat(18) }
  ];
  const optimize = (pool, week) => {
    const ref = refBestLineup(pool, ['WR', 'FLEX'], p => p.ppg);
    return { points: ref.total, starters: ref.assign.filter(i => i != null).map(i => pool[i].id) };
  };
  const ev = TeamImpact.rosterEvidence(players, weeks, optimize);
  ok(ev);
  const base = refBestLineup(players, ['WR', 'FLEX'], p => p.ppg);
  const baseTotal = base.total;
  const starterIds = base.assign.filter(i => i != null).map(i => players[i].id);
  const refLosses = starterIds.map(id => baseTotal - refBestLineup(players.filter(p => p.id !== id), ['WR', 'FLEX'], p => p.ppg).total);
  close(ev.lineupPpg, baseTotal, 1e-9, 'rosterEvidence lineup');
  close(ev.meanStarterLoss, mean(refLosses), 1e-9, 'mean starter loss');
  close(ev.worstStarterLoss, Math.max(...refLosses), 1e-9, 'worst starter loss');
  eq(TeamImpact.rosterEvidence([...players, { ...players[0] }], weeks, optimize), null, 'duplicate roster identity rejected');
  return { pairA: pair.A.change, pairB: pair.B.change, picksAdded: pair.A.picksAdded, unknownLineup: unk.A.change.lineupPpg, rosterEvidence: { lineupPpg: ev.lineupPpg, meanStarterLoss: ev.meanStarterLoss, worstStarterLoss: ev.worstStarterLoss } };
});

check('DEFECT duplicate player identity fills multiple starting slots in Vault.bestSlotAssignment', 'roster', () => {
  V._lineupWeeks = [];
  const dup = [P('wr1', 'WR', 10, 1000), P('wr1', 'WR', 10, 1000)];
  const slots = ['WR', 'WR'];
  const res = V.bestSlotAssignment(dup, slots, p => p.ppg);
  const starters = res.starters.filter(s => s.id != null);
  // A single identity cannot occupy two starting slots; the second slot must stay open.
  eq(new Set(starters.map(s => String(s.id))).size, starters.length, 'starter identities must be unique');
  close(res.total, 10, 1e-9, 'only one distinct player can fill one slot');
  eq(res.unfilledSlots, 1);
  const lm = S.lineupMarginal(dup, dup[0], { slots, weeks: [] });
  close(lm.baseLineupPpg, 10, 1e-6, 'lineupMarginal base must not double count duplicate identity');
  return { starters: res.starters, total: res.total, unfilledSlots: res.unfilledSlots, marginalBase: lm.baseLineupPpg, source: 'vault-core.js bestSlotAssignment (~line 1936); strategy-core.js lineupMarginal (~line 862)' };
});

/* ---------------- C. Competitive window and archetype classification ---------------- */
check('window: rankBand quarter boundaries across league sizes', 'window', () => {
  const table = {
    4: [1, 2, 3, 4].map(r => V.rankBand(r, 4)),
    8: [1, 2, 3, 4, 5, 6, 7, 8].map(r => V.rankBand(r, 8)),
    10: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(r => V.rankBand(r, 10)),
    12: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(r => V.rankBand(r, 12))
  };
  eq(table[4].join(','), 'top2,topHalf,bottomHalf,bottom2');
  eq(table[8].join(','), 'top2,top2,topHalf,topHalf,bottomHalf,bottomHalf,bottom2,bottom2');
  eq(table[10].join(','), 'top2,top2,topHalf,topHalf,topHalf,bottomHalf,bottomHalf,bottomHalf,bottom2,bottom2');
  eq(table[12].join(','), 'top2,top2,topHalf,topHalf,topHalf,topHalf,bottomHalf,bottomHalf,bottomHalf,bottomHalf,bottom2,bottom2');
  return table;
});

check('window: archetype grid completeness, mirror asymmetry and class lookup', 'window', () => {
  const cells = Object.keys(V.ARCHETYPE_GRID);
  const tiers = ['top2', 'topHalf', 'bottomHalf', 'bottom2'];
  eq(cells.length, 16, 'all 16 contend x longevity cells defined');
  for (const a of tiers) for (const b of tiers) ok(V.ARCHETYPE_GRID[a + ',' + b], 'missing cell ' + a + ',' + b);
  for (const name of new Set(Object.values(V.ARCHETYPE_GRID))) ok(V.ARCHETYPE_INFO[name] && V.ARCHETYPE_INFO[name].cls, 'missing info ' + name);
  ok(V.ARCHETYPE_GRID['top2,bottomHalf'] !== V.ARCHETYPE_GRID['bottomHalf,top2'], 'mirror cells are intentionally different');
  const [name, cls] = V.archetype({ contendTier: 'top2', longevityTier: 'top2' });
  eq(name, 'Powerhouse'); ok(cls === V.ARCHETYPE_INFO.Powerhouse.cls);
  return { cells: cells.length, names: new Set(Object.values(V.ARCHETYPE_GRID)).size, top2top2: name, mirror: [V.ARCHETYPE_GRID['top2,bottomHalf'], V.ARCHETYPE_GRID['bottomHalf,top2']] };
});

check('window: rebuild direction requires observed evidence plus roster/race support; precedence checks', 'window', () => {
  const rebuildEvidence = { direction: 'rebuild', rebuild: 3, contend: 1, sufficient: true, coverage: 0.9, expected: 10 };
  const weak = V.directionProfile({ contendTier: 'bottomHalf', pickZ: 0.7, ageZ: 0, tradeDirection: rebuildEvidence });
  eq(weak.direction, 'rebuild'); eq(weak.weak, true); eq(weak.capital, true);
  const strong = V.directionProfile({ contendTier: 'top2', pickZ: 0.7, ageZ: 0, tradeDirection: rebuildEvidence });
  eq(strong.direction, 'unclear', 'strong roster rebuild claim is unsupported without elimination/youth/capital support');
  const eliminated = V.directionProfile({ contendTier: 'top2', pickZ: 0.2, ageZ: 0, playoffEliminated: true, tradeDirection: rebuildEvidence });
  eq(eliminated.direction, 'rebuild', 'eliminated team with observed rebuild is supported');
  const contend = V.directionProfile({ contendTier: 'bottomHalf', tradeDirection: { direction: 'contend', rebuild: 0, contend: 3, sufficient: true, coverage: 1, expected: 5 } });
  eq(contend.direction, 'contend');
  const insufficient = V.directionProfile({ contendTier: 'bottomHalf', pickZ: 0.9, tradeDirection: { direction: 'unclear', rebuild: 1, contend: 1, sufficient: false, coverage: 0.3, expected: 10 } });
  eq(insufficient.direction, 'unclear'); ok(/incomplete/i.test(insufficient.reason));
  const none = V.directionProfile({ contendTier: 'bottomHalf' });
  eq(none.direction, 'unclear'); ok(/unavailable/i.test(none.reason));
  // Override applies only to Balanced/Limbo/Lightweight base labels.
  eq(V.archetype({ contendTier: 'bottomHalf', longevityTier: 'bottomHalf', pickZ: 0.8, tradeDirection: rebuildEvidence })[0], 'Rebuilder');
  eq(V.archetype({ contendTier: 'top2', longevityTier: 'top2', pickZ: 0.8, tradeDirection: rebuildEvidence })[0], 'Powerhouse');
  eq(V.archetype({ contendTier: 'bottomHalf', longevityTier: 'bottom2', pickZ: 0.8, tradeDirection: rebuildEvidence })[0], 'Rebuilder');
  eq(V.archetype({ contendTier: 'bottomHalf', longevityTier: 'bottomHalf', pickZ: 0.8 })[0], 'Balanced');
  return { weak: weak.direction, strong: strong.direction, eliminated: eliminated.direction, contend: contend.direction, insufficient: insufficient.direction, override: V.archetype({ contendTier: 'bottomHalf', longevityTier: 'bottomHalf', pickZ: 0.8, tradeDirection: rebuildEvidence })[0] };
});

/* ---------------- D. Draft capital valuation and historical draft effectiveness ---------------- */
check('draft: linear, snake and 3rd-round-reversal order arithmetic', 'draft', () => {
  const count = 6;
  const expected = {
    linear: r => r === 1 ? 2 : r === 2 ? 2 : r === 3 ? 2 : r === 4 ? 2 : null,
    snake: r => r === 1 ? 2 : r === 2 ? count + 1 - 2 : r === 3 ? 2 : r === 4 ? count + 1 - 2 : null,
    '3rr': r => r === 1 ? 2 : r === 2 ? count + 1 - 2 : r === 3 ? count + 1 - 2 : r === 4 ? 2 : null
  };
  const table = {};
  for (const style of ['linear', 'snake', '3rr']) {
    table[style] = [1, 2, 3, 4, 5, 6].map(r => DR.orderInRound(2, r, count, style));
    for (let r = 1; r <= 6; r++) for (let slot = 1; slot <= 6; slot++) {
      const reverse = style === 'snake' ? r % 2 === 0 : style === '3rr' ? (r === 2 || (r >= 3 && r % 2 === 1)) : false;
      eq(DR.orderInRound(slot, r, count, style), reverse ? count + 1 - slot : slot, style + ' r' + r + ' s' + slot);
    }
  }
  eq(DR.orderInRound(0, 1, 6, 'linear'), null); eq(DR.orderInRound(7, 1, 6, 'linear'), null); eq(DR.orderInRound(1, 0, 6, 'linear'), null);
  eq(DR.orderInRound(1, 1, 6, 'unknown'), 1, 'unknown style defaults to linear without reversal');
  return table;
});

check('draft: max points for parsing with null and decimal semantics', 'draft', () => {
  eq(DR.mpfOf({ settings: { ppts: 1000, ppts_decimal: 50 } }), 1000.5);
  eq(DR.mpfOf({ settings: { ppts: '1000.5' } }), 1000.5);
  eq(DR.mpfOf({ settings: { ppts: 0, ppts_decimal: 0 } }), 0);
  eq(DR.mpfOf({ settings: { ppts: null } }), null);
  eq(DR.mpfOf({ settings: { ppts: '' } }), null);
  eq(DR.mpfOf({ settings: { ppts: 'abc' } }), null);
  eq(DR.mpfOf({}), null);
  return { ppts: 1000, pptsDecimal: 50, value: 1000.5 };
});

check('draft: pick inventory custody conflicts, malformed rights and slot application', 'draft', () => {
  const teams = [
    { rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }, { season: 2027, round: 2, original: 'B', value: 300 }] },
    { rosterId: 'B', picks: [{ season: 2027, round: 1, original: 'B', value: 1200 }, { season: 2028, round: 1, original: 'C', value: 400 }] },
    { rosterId: 'C', picks: [{ season: 2027, round: 2, original: 'C', value: 200 }, { season: null, round: 1, original: 'C', value: 1 }, { season: 2027, round: 0, original: 'C', value: 1 }, { season: 2027, round: 1, original: 'ZZ', value: 1 }] }
  ];
  const inv = DR.pickInventory(teams);
  eq(inv.picks.length, 5, 'five unambiguous rights');
  eq(inv.unresolved, 3, 'three malformed entries');
  // Conflicting holder for one key excludes it and counts unresolved.
  const conflict = DR.pickInventory([
    { rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }] },
    { rosterId: 'B', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }] }
  ]);
  eq(conflict.picks.length, 0); eq(conflict.unresolved, 1);
  // Same holder with differing values withholds value but keeps the holder (documented convention).
  const sameHolder = DR.pickInventory([{ rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 100 }, { season: 2027, round: 1, original: 'A', value: 200 }] }]);
  eq(sameHolder.picks.length, 1); eq(sameHolder.picks[0].holder, 'A'); eq(sameHolder.picks[0].value, null); eq(sameHolder.unresolved, 0);
  const order = { count: 4, rows: [{ rosterId: 'A', slot: 1 }, { rosterId: 'B', slot: 2 }, { rosterId: 'C', slot: 3 }, { rosterId: 'D', slot: 4 }] };
  const snakeTeams = [
    { rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }, { season: 2027, round: 2, original: 'B', value: 500 }] },
    { rosterId: 'B', picks: [{ season: 2027, round: 1, original: 'B', value: 900 }, { season: 2027, round: 2, original: 'A', value: 500 }] },
    { rosterId: 'C', picks: [] }, { rosterId: 'D', picks: [] }
  ];
  const applied = DR.applyPicks(snakeTeams, 2027, order, 'snake');
  // Round 1 normal: A overall 1, B overall 2. Round 2 snake reversed (4+1-slot): A(original B, slot2) => round slot 3 overall 4+3=7? B original B base slot2 -> roundSlot 3, overall 4+3=7.
  const aFirst = applied.find(p => p.round === 1 && p.original === 'A');
  const bSecond = applied.find(p => p.round === 2 && p.original === 'B');
  const aSecond = applied.find(p => p.round === 2 && p.original === 'A');
  eq(aFirst.roundSlot, 1); eq(aFirst.overall, 1); eq(aFirst.source, 'pending');
  eq(bSecond.roundSlot, 3); eq(bSecond.overall, 7);
  eq(aSecond.roundSlot, 4); eq(aSecond.overall, 8);
  return { picks: inv.picks.length, unresolved: inv.unresolved, conflictUnresolved: conflict.unresolved, sameHolderValue: sameHolder.picks[0].value, snakeOverall: applied.map(p => [p.round, p.original, p.overall]) };
});

check('draft: draft order build, qualifiers, placements, elimination band and manual slot collision', 'draft', () => {
  const teams = [
    { rosterId: '1', teamName: 'Alpha' }, { rosterId: '2', teamName: 'Beta' }, { rosterId: '3', teamName: 'Gamma' }, { rosterId: '4', teamName: 'Delta' }
  ];
  const rosters = [
    { roster_id: '1', settings: { ppts: 500 } }, { roster_id: '2', settings: { ppts: 400 } },
    { roster_id: '3', settings: { ppts: 300 } }, { roster_id: '4', settings: { ppts: 200 } }
  ];
  // Two-team playoff field between seeds 1 and 3; B/2 and D/4 miss the playoffs.
  const bracket = [{ r: 2, t1: 1, t2: 3, w: 1, l: 3, p: 1 }];
  const built = DR.build({ teams, rosters, bracket, league: { settings: { playoff_teams: 2 } }, settings: {} });
  eq(built.count, 4); eq(built.playoffCount, 2); eq(built.qualifierSource, 'sleeper-bracket');
  eq(built.qualifiers.slice().sort().join(','), '1,3');
  const row = id => built.rows.find(r => r.rosterId === id);
  eq(row('4').slot, 1); eq(row('2').slot, 2); // non-playoff slots ascending by Max Points For
  eq(row('3').slot, 3); eq(row('1').slot, 4); // runner-up placement 2 -> slot 3; winner placement 1 -> slot 4
  eq(row('1').source, 'sleeper-placement'); eq(row('4').source, 'mpf');
  ok(typeof built.complete === 'boolean', 'completeness is boolean');
  // Manual collision removes both claims without silently shifting.
  const collided = DR.build({ teams, rosters, bracket, league: { settings: { playoff_teams: 2 } }, settings: { manualSlots: { 4: 1, 2: 1 } } });
  ok(collided.warnings.some(w => /collision/i.test(w)), 'collision warning');
  eq(collided.rows.find(r => r.rosterId === '4').slot, null, 'colliding slot claim blocks the calculated slot 1 assignment');
  eq(collided.rows.find(r => r.rosterId === '2').slot, 2, 'non-colliding calculated slot is preserved');
  const slots = collided.rows.map(r => r.slot).filter(s => s != null);
  eq(new Set(slots).size, slots.length, 'no duplicate draft slots');
  return { rows: built.rows.map(r => [r.rosterId, r.slot, r.source]), warnings: built.warnings, qualifiers: built.qualifiers, collisionWarnings: collided.warnings };
});

check('draft: selection outcome denominators (production, market, provenance, descendants)', 'draft', () => {
  const rows = [
    { draftKind: 'rookie', selectingRosterId: 'A', originalRosterId: 'A', coveredWeeks: 10, starts: 4, starterPoints: 40, selectionValue: 500, currentValue: 900, sameAsset: true, currentOnRoster: true, assetId: 'player:p1', descendants: [{ key: 'pick:2028-1-A', value: 400 }, { key: 'player:p1', value: 900 }] },
    { draftKind: 'rookie', selectingRosterId: 'A', originalRosterId: 'B', coveredWeeks: 5, starts: 1, starterPoints: 8, selectionValue: 300, currentValue: 100, sameAsset: true, currentOnRoster: false, assetId: 'player:p2', descendants: [{ key: 'pick:2028-1-A', value: 500 }] },
    { draftKind: 'startup', selectingRosterId: 'A', originalRosterId: 'A', coveredWeeks: 2, starts: 0, starterPoints: 0, selectionValue: 100, currentValue: 100, sameAsset: true, currentOnRoster: true, assetId: 'player:p3' },
    { draftKind: 'other', coveredWeeks: null, starts: null, starterPoints: null, selectionValue: null, currentValue: null, assetId: 'player:p4' },
    { draftKind: 'rookie', selectingRosterId: 'A', originalRosterId: 'B', coveredWeeks: 4, starts: 2, starterPoints: 20, selectionValue: 200, currentValue: 50, sameAsset: false, assetId: 'player:p5' },
    { draftKind: 'rookie', selectingRosterId: 'A', originalRosterId: 'A', coveredWeeks: 0, starts: 0, starterPoints: 0, selectionValue: 50, currentValue: 50, sameAsset: true, currentOnRoster: true, assetId: 'player:p6' }
  ];
  const sel = LI.draftSelectionAnalysis(rows);
  eq(sel.selections, 6);
  eq(sel.production.coveredRows, 5); eq(sel.production.startRows, 5); eq(sel.production.coveredWeeks, 21);
  eq(sel.production.pairedRows, 5); eq(sel.production.pairedWeeks, 21); eq(sel.production.pairedStarts, 7);
  close(sel.production.starterRatePct, 100 * 7 / 21, 1e-9, 'selection starter rate uses paired covered weeks');
  eq(sel.production.scoredRows, 5); close(sel.production.pointsPerStart, (40 + 8 + 20) / (4 + 1 + 2), 1e-9, 'points per start');
  eq(sel.production.rowsMissingCoverage, 1); eq(sel.production.rowsMissingStarts, 1); eq(sel.production.rowsMissingPoints, 1);
  eq(sel.market.pricedSelections, 4); eq(sel.market.selectionValue, 950); eq(sel.market.currentValue, 1150);
  eq(sel.market.change, 200); close(sel.market.returnPct, 100 * 200 / 950, 1e-9);
  eq([sel.market.positive, sel.market.negative, sel.market.unchanged], [1, 1, 2]);
  eq(sel.market.rowsMissingSelectionValue, 1); eq(sel.market.rowsMissingCurrentValue, 2);
  eq(sel.provenance.knownProvenance, 5); eq(sel.provenance.unknownProvenance, 1);
  eq(sel.provenance.own.selections, 3); eq(sel.provenance.acquired.selections, 2);
  eq(sel.provenance.acquired.retained, 0); eq(sel.provenance.acquired.departed, 1); eq(sel.provenance.acquired.retentionUnknown, 1);
  eq(sel.descendants.uniqueDescendants, 2); eq(sel.descendants.valueConflicts, 1); eq(sel.descendants.overlapsSelectionAssetRefs, 1);
  eq(sel.descendants.status, 'partial'); // shared key has conflicting values -> withheld
  return { production: { coveredWeeks: sel.production.coveredWeeks, pairedStarts: sel.production.pairedStarts, starterRatePct: sel.production.starterRatePct, pointsPerStart: sel.production.pointsPerStart }, market: { pricedSelections: sel.market.pricedSelections, change: sel.market.change, returnPct: sel.market.returnPct }, provenance: { known: sel.provenance.knownProvenance, own: sel.provenance.own.selections, acquired: sel.provenance.acquired.selections }, descendants: sel.descendants };
});

check('draft: capital flows, rights valuation, concentration and team net values', 'draft', () => {
  const teams = [
    { rosterId: 'A', teamName: 'Alpha', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }, { season: 2027, round: 2, original: 'B', value: 300 }] },
    { rosterId: 'B', teamName: 'Beta', picks: [{ season: 2027, round: 1, original: 'B', value: 1200 }, { season: 2027, round: 2, original: 'A', value: 200 }] },
    { rosterId: 'C', teamName: 'Gamma', picks: [{ season: 2028, round: 1, original: 'C', value: null }] }
  ];
  const f = LI.draftCapitalFlows(teams);
  eq(f.league.rights, 5); eq(f.league.unresolved, 0); eq(f.league.movedRights, 2); eq(f.league.movedValue, 500);
  eq(f.league.unpricedRights, 1); eq(f.league.pricedTeams, 2); eq(f.league.totalPricedPickValue, 2700);
  close(f.league.pickCountHhi, (2 / 5) ** 2 + (2 / 5) ** 2 + (1 / 5) ** 2, 1e-12, 'pick count HHI');
  close(f.league.firstRoundCountHhi, 3 * (1 / 3) ** 2, 1e-12, 'first-round count HHI');
  close(f.league.pickValueHhi, (1300 / 2700) ** 2 + (1400 / 2700) ** 2, 1e-12, 'value HHI');
  eq(f.league.topHolder, { rosterId: 'B', value: 1400, sharePct: 100 * 1400 / 2700 });
  const A = f.teams.find(t => t.rosterId === 'A'), B = f.teams.find(t => t.rosterId === 'B'), C = f.teams.find(t => t.rosterId === 'C');
  eq([A.heldPicks, A.firstsHeld, A.heldPickValue], [2, 1, 1300]);
  eq([A.originalRights, A.originalFirsts, A.acquiredPicks, A.sentPicks], [2, 1, 1, 1]);
  eq([A.netPicksVsOriginal, A.netPickValueVsOriginal], [0, 100]);
  eq([B.heldPicks, B.heldPickValue, B.netPicksVsOriginal, B.netPickValueVsOriginal], [2, 1400, 0, -100]);
  eq([C.heldPicks, C.heldPickValue, C.unpricedHeldPicks, C.netPickValueVsOriginal], [1, null, 1, null]);
  eq(f.flows.map(x => [x.season, x.round, x.from, x.to, x.value]), [[2027, 2, 'A', 'B', 200], [2027, 2, 'B', 'A', 300]]);
  const conflict = LI.draftCapitalFlows([
    { rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }] },
    { rosterId: 'B', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }] }
  ]);
  eq(conflict.league.rights, 0); eq(conflict.league.unresolved, 1); eq(conflict.flows.length, 0);
  const missing = LI.draftCapitalFlows([
    { rosterId: 'A', picks: [{ season: 2027, round: 1, original: 'A', value: 1000 }] },
    { rosterId: 'B' }
  ]);
  eq(missing.league.missingInventoryTeams, 1); eq(missing.league.allInventoryKnown, false);
  eq(missing.teams.find(t => t.rosterId === 'B').heldPicks, null);
  eq(missing.teams.find(t => t.rosterId === 'A').originalRights, 1);
  eq(missing.teams.find(t => t.rosterId === 'A').netPicksVsOriginal, null);
  return { league: { rights: f.league.rights, movedRights: f.league.movedRights, movedValue: f.league.movedValue, pickValueHhi: f.league.pickValueHhi, topHolder: f.league.topHolder }, teamNet: { A: A.netPickValueVsOriginal, B: B.netPickValueVsOriginal, C: C.netPickValueVsOriginal } };
});

check('draft: draft outcome summary normal, zero-start and missing-pair fixtures', 'draft', () => {
  const rows = [
    { year: 2026, draftKind: 'startup', round: 1, covered: 10, starts: 4, points: 40 },
    { year: 2026, draftKind: 'rookie', round: 1, covered: 6, starts: 2, points: 18 },
    { year: 2025, draftKind: 'rookie', round: 2, covered: 4, starts: 0, points: 0 },
    { year: 2025, draftKind: 'rookie', round: 2, covered: null, starts: null, points: null },
    { year: 2025, round: 3, covered: 5, starts: 1, points: null }
  ];
  const ds = DI.draftOutcomeSummary(rows);
  eq(ds.rows, 5); eq(ds.all.coveredRows, 4); eq(ds.all.startRows, 4); eq(ds.all.pointRows, 3);
  eq(ds.all.coveredWeeks, 25); eq(ds.all.starts, 7);
  close(ds.all.starterRatePct, 100 * 7 / 25, 1e-9, 'all starter rate');
  eq(ds.all.starterPointsTotal, 58); close(ds.all.pointsPerStart, 58 / 6, 1e-9, 'all points per start');
  eq(ds.all.rowsMissingCoverage, 1); eq(ds.all.rowsMissingStarts, 1); eq(ds.all.rowsMissingPoints, 2);
  eq(ds.startup.rows, 1); close(ds.startup.starterRatePct, 40, 1e-9); close(ds.startup.pointsPerStart, 10, 1e-9);
  eq(ds.rookie.rows, 3); eq(ds.rookie.coveredWeeks, 10); eq(ds.rookie.starts, 2); close(ds.rookie.starterRatePct, 20, 1e-9);
  eq(ds.unspecified.rows, 1); close(ds.unspecified.starterRatePct, 20, 1e-9); eq(ds.unspecified.pointsPerStart, null);
  eq(ds.all.rounds.map(r => r.round), [1, 2, 3]);
  close(ds.all.rounds[0].starterRatePct, 100 * 6 / 16, 1e-9); close(ds.all.rounds[1].starterRatePct, 0, 1e-9); close(ds.all.rounds[2].starterRatePct, 20, 1e-9);
  const partial = DI.draftOutcomeSummary([{ draftKind: 'rookie', covered: 10, starts: null, points: null }]);
  eq(partial.all.coveredWeeks, 10); eq(partial.all.starts, null); eq(partial.all.starterRatePct, null);
  return { all: { coveredWeeks: ds.all.coveredWeeks, starts: ds.all.starts, starterRatePct: ds.all.starterRatePct, pointsPerStart: ds.all.pointsPerStart }, rounds: ds.all.rounds };
});

check('DEFECT draft outcome starter rate includes starts from rows without coverage', 'draft', () => {
  const ds = DI.draftOutcomeSummary([
    { draftKind: 'rookie', round: 1, covered: 10, starts: 1, points: 10 },
    { draftKind: 'rookie', round: 1, covered: null, starts: 3, points: 30 }
  ]);
  // Covered denominator = 10 weeks. Only 1 start belongs to a covered row.
  close(ds.all.starterRatePct, 100 * 1 / 10, 1e-9, 'starter rate must exclude starts from rows lacking coverage');
  close(ds.rookie.starterRatePct, 100 * 1 / 10, 1e-9, 'kind starter rate must exclude starts from rows lacking coverage');
  eq(ds.all.coveredWeeks, 10);
  return { observed: ds.all, source: 'dynasty-intelligence.js draftOutcomeSummary (~line 1244-1270); numerator sums all startRows while denominator sums coveredRows' };
});

check('DEFECT draft outcome points per start includes points from rows without starts', 'draft', () => {
  const ds = DI.draftOutcomeSummary([
    { draftKind: 'rookie', round: 1, covered: 10, starts: 4, points: 10 },
    { draftKind: 'rookie', round: 1, covered: 10, starts: null, points: 30 }
  ]);
  // Points per start = points on rows with known starts / starts on those rows = 10 / 4.
  close(ds.all.pointsPerStart, 10 / 4, 1e-9, 'points per start must exclude points without a known start count');
  close(ds.rookie.pointsPerStart, 10 / 4, 1e-9, 'rookie points per start must exclude points without a known start count');
  return { observed: ds.all, source: 'dynasty-intelligence.js draftOutcomeSummary (~line 1244-1270); pointRows sum all finite points, pointStarts sums starts only for rows with starts>0' };
});

/* ---------------- E. Manager effectiveness, tenure and aggregations ---------------- */
check('manager: tenure buckets separate verified actor, tenure season, prior and unknown', 'manager', () => {
  const team = {
    rosterId: '1', teamName: 'Tenure', ownerId: 'uC',
    ownershipHistory: [{ year: 2026, primary: 'uC' }, { year: 2025, primary: 'uC' }, { year: 2023, primary: 'uA' }]
  };
  const tradeRows = [
    { g: { tx: { transaction_id: 't1', season: '2026', attribution: [{ handle: '1', role: 'primary', managerId: 'uC' }] } } },
    { g: { tx: { transaction_id: 't2', season: '2025', attribution: [{ handle: '1', role: 'primary', managerId: 'uB' }] } } },
    { g: { tx: { transaction_id: 't3', season: '2023', attribution: [{ handle: '1', role: 'primary', managerId: 'uA' }] } } },
    { g: { tx: { transaction_id: 't4', attribution: [] } } }
  ];
  const activity = [
    { type: 'waiver', season: '2026', creator: 'uC', settings: {} },
    { type: 'waiver', season: '2026', creator: 'uC', settings: { is_commish: 1 } },
    { type: 'free_agent', season: '2026', creator: 'uX', settings: {} },
    { type: 'waiver', season: '2023', creator: 'uA', settings: {} },
    { type: 'waiver', creator: 'uC', settings: {} }
  ];
  const draft = [{ year: 2026, draftKind: 'rookie' }, { year: 2025, draftKind: 'rookie' }, { year: 2023, draftKind: 'rookie' }, { draftKind: 'rookie' }];
  const te = DI.managerTenureEvidence(team, { rosterId: '1', tradeRows, activity, draftReport: draft });
  eq(te.latestPrimary, 'uC'); eq(te.identityConflict, false);
  eq(te.currentTenure.seasons.join(','), '2025,2026'); eq(te.currentTenure.startSeason, 2025); eq(te.currentTenure.endSeason, 2026); eq(te.currentTenure.contiguous, true);
  eq(te.attribution.trades.franchise, 4); eq(te.attribution.trades.currentTenureSeason, 2); eq(te.attribution.trades.currentVerifiedActor, 1);
  eq(te.attribution.trades.actorUnconfirmedWithinCurrent, 1); eq(te.attribution.trades.priorTenure, 1); eq(te.attribution.trades.vacantOrUnknown, 1);
  eq(te.tradeBuckets.map(b => b.bucket), ['currentVerifiedActor', 'currentTenureSeason', 'priorTenure', 'vacantOrUnknown']);
  eq(te.attribution.waivers.franchise, 5); eq(te.attribution.waivers.currentTenureSeason, 3); eq(te.attribution.waivers.currentVerifiedActor, 1);
  eq(te.attribution.waivers.actorUnconfirmedWithinCurrent, 2); eq(te.attribution.waivers.priorTenure, 1); eq(te.attribution.waivers.vacantOrUnknown, 1);
  eq(te.attribution.draft.franchise, 4); eq(te.attribution.draft.currentTenureSeason, 2); eq(te.attribution.draft.currentVerifiedActor ?? 0, 0);
  eq(te.attribution.draft.actorUnconfirmedWithinCurrent, 2); eq(te.attribution.draft.priorTenure, 1); eq(te.attribution.draft.vacantOrUnknown, 1);
  // Identity conflict with latest owner must not create a tenure.
  const conflicted = DI.managerTenureEvidence({ ...team, ownerId: 'uX' }, { rosterId: '1', tradeRows: tradeRows.slice(0, 1) });
  eq(conflicted.identityConflict, true); eq(conflicted.currentTenure, null); eq(conflicted.attribution.trades.currentVerifiedActor, 0); eq(conflicted.attribution.trades.priorTenure, 1); eq(conflicted.attribution.trades.vacantOrUnknown, 0);
  // Ownership gap breaks contiguous tenure.
  const gap = DI.managerTenureEvidence({ ownershipHistory: [{ year: 2026, primary: 'uC' }, { year: 2024, primary: 'uC' }], rosterId: '1' }, { rosterId: '1' });
  eq(gap.currentTenure.seasons.join(','), '2026'); eq(gap.currentTenure.contiguous, false);
  return { currentTenure: te.currentTenure, tradeBuckets: te.attribution.trades, waiverBuckets: te.attribution.waivers, draftBuckets: te.attribution.draft, identityConflict: conflicted.currentTenure, gap: gap.currentTenure };
});

check('manager: inherited vs acquired decomposition identity, missing value and duplicate identity handling', 'manager', () => {
  const startAssets = [{ id: 'a', value: 100 }, { id: 'b', value: 200 }, { id: 'zero', value: 0 }];
  const currentAssets = [{ id: 'b', value: 250 }, { id: 'c', value: 400 }, { id: 'zero', value: 0 }];
  const dec = DI.inheritedRosterDecomposition({ startAssets, currentAssets });
  eq(dec.status, 'ok');
  eq(dec.startValue, 300); eq(dec.currentValue, 650); eq(dec.change, 350);
  eq(dec.retainedIds.join(','), 'b,zero'); eq(dec.departedIds.join(','), 'a'); eq(dec.acquiredIds.join(','), 'c');
  eq(dec.inheritedRetainedStartValue, 200); eq(dec.inheritedRetainedValue, 250); eq(dec.inheritedHoldingChange, 50);
  eq(dec.inheritedDepartedValue, 100); eq(dec.inheritedAttrition, -100); eq(dec.acquiredValue, 400);
  eq(dec.identityResidual, 0);
  close(dec.startValue + dec.inheritedHoldingChange + dec.inheritedAttrition + dec.acquiredValue, dec.currentValue, 1e-9, 'decomposition identity');
  close(dec.inheritedSharePct, 100 * 250 / 650, 1e-9); close(dec.acquiredSharePct, 100 * 400 / 650, 1e-9);
  const missing = DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: 100 }], currentAssets: [{ id: 'a', value: '' }] });
  eq(missing.status, 'incomplete'); eq(missing.currentValue, null); eq(missing.change, null); eq(missing.inheritedSharePct, null);
  eq(missing.missingCurrentIds.join(','), 'a');
  const boolMissing = DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: true }], currentAssets: [] });
  eq(boolMissing.status, 'incomplete'); eq(boolMissing.missingStartIds.join(','), 'a');
  const dup = DI.inheritedRosterDecomposition({ startAssets: [{ id: 'a', value: 1 }, { id: 'a', value: 2 }], currentAssets: [] });
  eq(dup.status, 'invalid'); ok(/duplicate/i.test(dup.reason));
  eq(DI.inheritedRosterDecomposition({}).status, 'unavailable');
  return { start: dec.startValue, current: dec.currentValue, change: dec.change, residual: dec.identityResidual, missingStatus: missing.status, duplicateStatus: dup.status };
});

check('manager: tenure baseline from dated verified snapshots flags misalignment and skips unverified/disputed weeks', 'manager', () => {
  const prices = { 'p1@2025-09-11': 100, 'p2@2025-09-11': 200, 'p2@2026-09-10': 250, 'p3@2026-09-10': 400, 'p9@2026-09-17': 999 };
  const state = {
    leagueId: 'L1',
    history: [
      {
        leagueId: 'L25', season: 2025, sourceRevision: 'r1', weeks: 1, completeWeeks: [], transactions: [],
        rosterSnapshots: [{ week: 1, rosters: { 4: ['p1', 'p2'], 3: ['p9'] } }],
        franchiseMap: { 4: '1', 3: '2' }, weekEndDates: { 1: '2025-09-11' }
      },
      {
        leagueId: 'L26', season: 2026, sourceRevision: 'r2', weeks: 1, completeWeeks: [], transactions: [],
        rosterSnapshots: [{ week: 1, rosters: { 1: ['p2', 'p3'], 2: ['p1'] } }],
        franchiseMap: { 1: '1', 2: '2' }, weekEndDates: { 1: '2026-09-10' }
      }
    ],
    historyPricer: { playerValue: (pid, date) => prices[pid + '@' + date] ?? null }
  };
  const tenure = { seasons: [2025, 2026], startSeason: 2025, endSeason: 2026, primary: 'uB', contiguous: true };
  const base = DI.tenureRosterBaseline(state, '1', tenure);
  eq(base.status, 'ok'); eq(base.baselineSeason, 2025); eq(base.latestSeason, 2026); eq(base.baselineAligned, true);
  eq(base.startValue, 300); eq(base.currentValue, 650); eq(base.change, 350); eq(base.identityResidual, 0);
  eq(base.retainedIds.join(','), 'p2'); eq(base.departedIds.join(','), 'p1'); eq(base.acquiredIds.join(','), 'p3');
  eq(base.inheritedHoldingChange, 50); eq(base.inheritedAttrition, -100); eq(base.acquiredValue, 400);
  const late = DI.tenureRosterBaseline(state, '1', { seasons: [2024, 2025, 2026], startSeason: 2024, endSeason: 2026, primary: 'uB', contiguous: true });
  ok(late.status === 'ok' && late.baselineAligned === false && /history begins after/i.test(late.alignmentNote), 'later history start flagged');
  eq(DI.tenureRosterBaseline(state, '1', null).status, 'unavailable');
  eq(DI.tenureRosterBaseline({}, '1', tenure).status, 'unavailable');
  const one = { ...state, history: [{ ...state.history[1], rosterSnapshots: [{ week: 1, rosters: { 1: ['p2', 'p3'], 2: ['p1'] } }], weekEndDates: { 1: '2026-09-10' } }] };
  eq(DI.tenureRosterBaseline(one, '1', tenure).status, 'insufficient-observations');
  return { status: base.status, baselineAligned: base.baselineAligned, startValue: base.startValue, currentValue: base.currentValue, lateAligned: late.baselineAligned, lateNote: late.alignmentNote };
});

check('manager: multi-season lineup and luck aggregates with partial and missing seasons', 'manager', () => {
  const seasons = [
    { season: 2026, complete: true, actualWins: 9, expectedWins: 8.5, luck: 0.5, lineup: { status: 'known', weeks: 14, started: 1400, optimal: 1500, benchUsable: 100 } },
    { season: 2025, complete: false, actualWins: 6, expectedWins: 7, luck: -1, lineup: { status: 'partial', weeks: 10, started: 900, optimal: 1100, benchUsable: 50 } },
    { season: 2024, complete: true, actualWins: 7, expectedWins: 7, luck: null, lineup: { status: 'unavailable', weeks: 14, started: 0, optimal: 0 } },
    { season: 2023, actualWins: null, expectedWins: 1, luck: 1, lineup: null }
  ];
  const la = DI.lineupSeasonAggregate(seasons);
  eq(la.status, 'partial'); eq(la.seasons, 2); eq(la.weeks, 24); eq(la.started, 2300); eq(la.optimal, 2600);
  eq(la.benchUsable, 150); close(la.efficiencyPct, 100 * 2300 / 2600, 1e-9); eq(la.partialSeasons, 1); eq(la.seasonYears.join(','), '2025,2026');
  const zeroOpt = DI.lineupSeasonAggregate([{ season: 2026, lineup: { status: 'known', weeks: 1, started: 0, optimal: 0, benchUsable: 0 } }]);
  eq(zeroOpt.efficiencyPct, null, 'zero optimal withholds efficiency rather than dividing by zero');
  eq(DI.lineupSeasonAggregate([]).status, 'unavailable');
  const lu = DI.luckSeasonAggregate(seasons);
  eq(lu.status, 'partial'); eq(lu.seasons, 2); close(lu.meanLuck, -0.25, 1e-9); eq(lu.minLuck, -1); eq(lu.maxLuck, 0.5);
  close(lu.meanActualWins, 7.5, 1e-9); close(lu.meanExpectedWins, 7.75, 1e-9); eq(lu.seasonYears.join(','), '2025,2026');
  const luNull = DI.luckSeasonAggregate([{ season: 2024, luck: null, actualWins: 3, expectedWins: 3 }]);
  eq(luNull.status, 'unavailable'); eq(luNull.meanLuck, null); eq(luNull.seasons, 0);
  return { lineup: { status: la.status, weeks: la.weeks, efficiencyPct: la.efficiencyPct, partialSeasons: la.partialSeasons }, luck: { status: lu.status, meanLuck: lu.meanLuck, min: lu.minLuck, max: lu.maxLuck, meanActualWins: lu.meanActualWins, meanExpectedWins: lu.meanExpectedWins } };
});

check('manager: report audit text preserves no-composite and unavailable discipline', 'manager', () => {
  const state = { allGraded: [], teams: [], tradeActivity: [], weekErrors: [] };
  const text = require(path.join(ROOT, 'manager-audit.js'))(state, '1', { managerHistory: () => ({ rows: [], seasons: [], chains: [] }) });
  ok(typeof text === 'string' && text.length > 0);
  ok(/Franchise totals include earlier managers/.test(text), 'tenure caveat present');
  ok(/A dash means unavailable/.test(text), 'missing evidence caveat present');
  ok(/do not establish causation/.test(text), 'causation caveat present');
  ok(/Never sum individual reversals/.test(text), 'portfolio aggregation caveat present');
  ok(/Prices are additive here/.test(text), 'price basis caveat present');
  ok(!/\bgrade\b/i.test(text) || !/composite grade of/i.test(text), 'no composite manager grade claim');
  return { lines: text.split('\n').length, firstLine: text.split('\n')[0], hasCausationCaveat: true, hasCompositeGrade: /composite grade of/i.test(text) };
});

/* ---------------- F. League simulation, brackets and calibration ---------------- */
function refBracket(seeds, strength, rounds = [[null]], reseed = false) {
  const seedIndex = new Map(seeds.map((id, i) => [id, i]));
  let remaining = seeds.slice(), round = 0;
  while (remaining.length > 1) {
    if (round && reseed) remaining = remaining.slice().sort((a, b) => seedIndex.get(a) - seedIndex.get(b));
    const n = remaining.length;
    let power = 1; while (power < n) power *= 2;
    const byes = power - n;
    const next = remaining.slice(0, byes);
    const play = remaining.slice(byes);
    const weeks = rounds[round] || [null];
    for (let i = 0; i < Math.floor(play.length / 2); i++) {
      const a = play[i], b = play[play.length - 1 - i];
      let margin = 0;
      for (const w of weeks) {
        const sa = w != null ? (rounds.byWeek?.get?.(w)?.get?.(a) ?? strength.get(a) ?? 0) : (strength.get(a) ?? 0);
        const sb = w != null ? (rounds.byWeek?.get?.(w)?.get?.(b) ?? strength.get(b) ?? 0) : (strength.get(b) ?? 0);
        margin += Math.round(100 * Math.max(0, sa)) - Math.round(100 * Math.max(0, sb));
      }
      next.push(margin > 0 || (margin === 0 && seedIndex.get(a) < seedIndex.get(b)) ? a : b);
    }
    remaining = next; round++;
  }
  return remaining[0];
}

check('simulation: bracket reference for sizes 2..9, byes, ties and reseeding', 'simulation', () => {
  const cases = [];
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const seeds = Array.from({ length: n }, (_, i) => 's' + (i + 1));
    const strength = new Map(seeds.map((id, i) => [id, ((i * 7 + 3) % n) + 1]));
    const got = V.simulateBracket(seeds, strength, 0, () => 0);
    const want = refBracket(seeds, strength);
    eq(got, want, 'bracket size ' + n);
    // Explicit seeded rounds preserve winning slot vs reseeding from original seed.
    const rounds = [[15], [16], [17], [18]];
    eq(V.simulateBracket(seeds, strength, 0, () => 0, { reseed: false, rounds }), refBracket(seeds, strength, rounds, false), 'fixed rounds n=' + n);
    eq(V.simulateBracket(seeds, strength, 0, () => 0, { reseed: true, rounds }), refBracket(seeds, strength, rounds, true), 'reseeded rounds n=' + n);
    cases.push({ n, champion: got });
  }
  const seeds6 = ['s1', 's2', 's3', 's4', 's5', 's6'];
  const tie = new Map(seeds6.map(id => [id, 50]));
  eq(V.simulateBracket(seeds6, tie, 0, () => 0), 's1', 'all ties award best seed');
  // Deterministic zero-noise draw with a seeded randn is reproducible and order independent when uniform.
  const st = new Map(seeds6.map((id, i) => [id, 10 + i]));
  const a = V.simulateBracket(seeds6, st, 0.2, V._seededRandn(123));
  const b = V.simulateBracket(seeds6, st, 0.2, V._seededRandn(123));
  eq(a, b, 'seeded bracket reproducible');
  return { cases, tiesChampion: 's1', seededReproducible: true };
});

check('simulation: deterministic median game, standings and single champion conservation', 'simulation', () => {
  const teams = [
    { rosterId: 0, opt: 100, record: { wins: 0, losses: 0, ties: 0, fpts: 0, fptsAgainst: 0 } },
    { rosterId: 1, opt: 80, record: { wins: 0, losses: 0, ties: 0, fpts: 0, fptsAgainst: 0 } },
    { rosterId: 2, opt: 60, record: { wins: 0, losses: 0, ties: 0, fpts: 0, fptsAgainst: 0 } },
    { rosterId: 3, opt: 40, record: { wins: 0, losses: 0, ties: 0, fpts: 0, fptsAgainst: 0 } }
  ];
  const league = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 1 } };
  const weeks = [{ week: 14, pairs: [[0, 3], [1, 2]] }];
  const out = V.simulateSeason(teams, league, weeks, { trials: 1, sigmaPct: 0, rawResearch: true, seed: 7 });
  eq(out.get(0).playoffPct, 100); eq(out.get(1).playoffPct, 100); eq(out.get(2).playoffPct, 0); eq(out.get(3).playoffPct, 0);
  eq(out.get(0).projWins, 2); eq(out.get(1).projWins, 2); eq(out.get(2).projWins, 0); eq(out.get(3).projWins, 0);
  eq(out.get(0).championshipPct, 100); eq(out.get(1).championshipPct, 0);
  // Non-median deterministic season from existing records (zero weeks left).
  const recTeams = [
    { rosterId: 0, opt: 120, record: { wins: 5, losses: 1, ties: 0, fpts: 600, fptsAgainst: 500, division: 'X' } },
    { rosterId: 1, opt: 100, record: { wins: 4, losses: 2, ties: 0, fpts: 500, fptsAgainst: 520, division: 'X' } },
    { rosterId: 2, opt: 90, record: { wins: 2, losses: 4, ties: 0, fpts: 450, fptsAgainst: 560 } },
    { rosterId: 3, opt: 80, record: { wins: 1, losses: 5, ties: 0, fpts: 400, fptsAgainst: 600 } }
  ];
  const lg2 = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 0 } };
  const done = V.simulateSeason(recTeams, lg2, [], { trials: 1, sigmaPct: 0, rawResearch: true, seed: 11 });
  eq(done.get(0).playoffPct, 100); eq(done.get(1).playoffPct, 100); eq(done.get(2).playoffPct, 0); eq(done.get(3).playoffPct, 0);
  eq(done.get(0).championshipPct, 100, 'strongest seed wins deterministic bracket');
  eq(done.get(1).championshipPct, 0);
  return { median: [...out.values()].map(r => ({ id: null, playoff: r.playoffPct, title: r.championshipPct, wins: r.projWins })), deterministic: [...done.values()].map(r => ({ playoff: r.playoffPct, title: r.championshipPct })) };
});

check('simulation: probability conservation, coherence, reproducibility and input validation', 'simulation', () => {
  const teams = Array.from({ length: 8 }, (_, i) => ({
    rosterId: i, opt: 90 + i * 4,
    record: { wins: i % 4, losses: 1 + (i % 3), ties: i === 7 ? 1 : 0, fpts: 500 + i * 30, fptsAgainst: 450 + i * 25 }
  }));
  const league = { settings: { playoff_week_start: 15, playoff_teams: 4, league_average_match: 1 } };
  const weeks = [
    { week: 14, pairs: [[0, 7], [1, 6], [2, 5], [3, 4]] },
    { week: 13, pairs: [[0, 1], [2, 3], [4, 5], [6, 7]] }
  ];
  const a = V.simulateSeason(teams, league, weeks, { trials: 300, sigmaPct: 0.22, seed: 42, rawResearch: true });
  const b = V.simulateSeason(teams, league, weeks, { trials: 300, sigmaPct: 0.22, seed: 42, rawResearch: true });
  const c = V.simulateSeason(teams, league, weeks, { trials: 300, sigmaPct: 0.22, seed: 43, rawResearch: true });
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7]) {
    assert.deepEqual(a.get(id), b.get(id), 'same seed reproducible id=' + id);
    ok(a.get(id).championshipPct <= a.get(id).playoffPct + 1e-9, 'title <= playoff id=' + id);
    ok((a.get(id).byePct ?? 0) <= a.get(id).playoffPct + 1e-9, 'bye <= playoff id=' + id);
    ok(a.get(id).playoffPct >= 0 && a.get(id).playoffPct <= 100, 'playoff bounds');
    ok(a.get(id).championshipPct >= 0 && a.get(id).championshipPct <= 100, 'title bounds');
  }
  close(sum([...a.values()].map(r => r.playoffPct)), 4 * 100, 1e-6, 'raw playoff probability conservation (4 spots x 100%)');
  close(sum([...a.values()].map(r => r.championshipPct)), 100, 1e-6, 'raw championship conservation');
  let differs = false;
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7]) if (a.get(id).playoffPct !== c.get(id).playoffPct || a.get(id).championshipPct !== c.get(id).championshipPct) differs = true;
  ok(differs, 'different seed changes stochastic simulation');
  // Calibrated path preserves totals and coherence.
  const cal = V.simulateSeason(teams, league, weeks, { trials: 300, sigmaPct: 0.22, seed: 42 });
  close(sum([...cal.values()].map(r => r.playoffPct)), 4 * 100, 1e-4, 'calibrated playoff probability conservation');
  close(sum([...cal.values()].map(r => r.championshipPct)), 100, 1e-4, 'calibrated championship conservation');
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7]) {
    ok(cal.get(id).championshipPct <= cal.get(id).playoffPct + 1e-6, 'calibrated title <= playoff id=' + id);
    ok((cal.get(id).byePct ?? 0) <= cal.get(id).playoffPct + 1e-6, 'calibrated bye <= playoff id=' + id);
  }
  // Zero strength delta equals baseline exactly.
  const zeroDelta = V.simulateSeason(teams, league, weeks, { trials: 100, sigmaPct: 0.22, seed: 9, strengthDelta: new Map([[0, 0]]) });
  const baseline = V.simulateSeason(teams, league, weeks, { trials: 100, sigmaPct: 0.22, seed: 9 });
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7]) assert.deepEqual(zeroDelta.get(id), baseline.get(id), 'zero strengthDelta identity id=' + id);
  // Invalid parameters and schedules throw rather than silently return zero.
  throws(() => V.simulateSeason(teams, league, weeks, { trials: 0 }));
  throws(() => V.simulateSeason(teams, league, weeks, { trials: 10, sigmaPct: -0.1 }));
  throws(() => V.simulateSeason(teams, league, [{ week: 14, pairs: [[0, 7], [1, 6], [2, 5], [3, 4]] }, { week: 14, pairs: [[0, 1], [2, 3], [4, 5], [6, 7]] }], { trials: 2, sigmaPct: 0 }));
  throws(() => V.simulateSeason(teams, league, [{ week: 14, pairs: [[0, 7], [1, 6], [2, 5]] }], { trials: 2, sigmaPct: 0 }));
  throws(() => V.simulateSeason([...teams, { ...teams[0] }], league, weeks, { trials: 2, sigmaPct: 0 }));
  return { rawPlayoffSum: sum([...a.values()].map(r => r.playoffPct)), rawTitleSum: sum([...a.values()].map(r => r.championshipPct)), calibratedPlayoffSum: sum([...cal.values()].map(r => r.playoffPct)), calibratedTitleSum: sum([...cal.values()].map(r => r.championshipPct)), seedDifference: true, zeroDeltaIdentity: true, invalidInputsThrow: true };
});

check('DEFECT probability audit close helper accepts NaN (NaN > eps is false)', 'simulation', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'check-vault50-probability-audit.js'), 'utf8');
  const m = src.match(/function close\(a, b, eps = 1e-9, msg\) \{[^\n]*\}/);
  ok(m, 'close helper found in probability audit');
  const helper = vm.runInNewContext('(' + m[0] + ')');
  throws(() => helper(NaN, 1), 'close(NaN, 1) must throw');
  throws(() => helper(1, NaN), 'close(1, NaN) must throw');
  return { source: 'scripts/check-vault50-probability-audit.js:22', helper: m[0] };
});

/* ---------------- finalize ---------------- */
const failed = checks.filter(c => !c.ok);
const bySection = {};
for (const c of checks) {
  const s = bySection[c.section] = bySection[c.section] || { total: 0, passed: 0, failed: 0 };
  s.total++; if (c.ok) s.passed++; else s.failed++;
}
const confirmedDefects = failed.map(c => ({ id: c.id, section: c.section, error: c.error, stack: c.stack }));
const report = {
  schema: 'vault50-math-reference-v1',
  generatedAt: new Date().toISOString(),
  node: process.version,
  source: { repo: 'jacobpalmer60-coder/vault', branchNote: 'current workspace branch after Vault 5 + Phase 0 merge' },
  method: 'Independent reference implementations, exhaustive legal-lineup enumeration and hand-derived arithmetic. Expected values do not call the engine functions under test.',
  summary: { total: checks.length, passed: checks.length - failed.length, failed: failed.length, sections: bySection, exitCode: failed.length ? 1 : 0 },
  checks,
  confirmedDefects,
  observations: [
    'RosterPlan.compute players[].projectedPpg keeps the stored finite ppg even when projected=false (roster-plan.js line 78); role no-projection, pool known filter and lineup/value math correctly exclude the player. Consumers should check projected/role before displaying projectedPpg.',
    'draft-rules.js pickInventory with the same holder and same pick key but differing values keeps the holder, withholds value (null) and leaves unresolved=0; league-intelligence.js draftCapitalFlows treats a same-key differing value as a conflict and excludes it (unresolved). These are different conventions and should be reconciled or documented.',
    'Strategy-core playerEvidence uses the average-of-two median for even weekly cohorts, while market-data.js and build-grade-values.js use a lower-middle median for pricing premiums; this is a documented cross-module convention difference (A04/M07), not a failure of the player-evidence reference.'
  ],
  limitations: [
    'Fixture-based verification: passing checks do not prove every input, format or real league. They establish the tested identities and edge cases.',
    'RosterPlan weekly fixture uses 18-character week availability maps indexed by NFL week (Vault contract); missing weekly rows remain unknown, not zero.',
    'Lineup reference requires unique player IDs; the independent reference skips duplicate IDs by design and the production duplicate-identity gap is reported as a confirmed defect.',
    'Draft outcome defects reflect starts/points on rows lacking coverage; these are denominated by covered weeks/starts on paired rows only.',
    'Competitive-window checks verify classification precedence and label policy, not whether any archetype maximizes future utility or predicts contention.',
    'League simulation checks verify mechanics, conservation, determinism and input validation; they do not calibrate future title probabilities or validate real-league forecasts.',
    'No paid services, network, private archive or Vault Values repository was accessed.'
  ]
};
const outDir = path.join(ROOT, 'docs', 'audit', 'vault50');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'math-reference.json'), JSON.stringify(report, null, 2) + '\n');
const lines = [];
lines.push('# Vault 5.0 independent mathematical reference checks');
lines.push('');
lines.push('Generated: ' + report.generatedAt + ' · Node ' + report.node);
lines.push('');
lines.push('Method: independent reference implementations, exhaustive legal-lineup enumeration and hand-derived arithmetic. Expected values do not call the production functions under test.');
lines.push('');
lines.push('## Summary');
lines.push('');
lines.push('- Checks: **' + report.summary.total + '** · passed **' + report.summary.passed + '** · failed **' + report.summary.failed + '**');
for (const [s, v] of Object.entries(bySection)) lines.push('- ' + s + ': ' + v.passed + '/' + v.total + ' passed');
lines.push('');
lines.push('## Confirmed defects found by this suite');
lines.push('');
if (!confirmedDefects.length) lines.push('None.');
else for (const d of confirmedDefects) {
  lines.push('### ' + d.id);
  lines.push('');
  lines.push('```');
  lines.push(d.error || '');
  if (d.stack) lines.push(d.stack);
  lines.push('```');
  lines.push('');
}
lines.push('## Observations (not failed assertions)');
lines.push('');
for (const o of report.observations) lines.push('- ' + o);
lines.push('');
lines.push('## Checks');
lines.push('');
for (const c of checks) {
  lines.push('### ' + (c.ok ? 'PASS' : 'FAIL') + ' · ' + c.id);
  lines.push('');
  if (c.ok) lines.push('```json\n' + JSON.stringify(c.detail, null, 2).slice(0, 1600) + '\n```');
  else lines.push('```\n' + (c.error || '') + '\n' + (c.stack || '') + '\n```');
  lines.push('');
}
lines.push('## Limitations');
lines.push('');
for (const l of report.limitations) lines.push('- ' + l);
lines.push('');
fs.writeFileSync(path.join(outDir, 'math-reference.md'), lines.join('\n'));
console.log(JSON.stringify(report.summary));
if (failed.length) { console.error('FAILED: ' + failed.map(f => f.id).join('; ')); process.exit(1); }
