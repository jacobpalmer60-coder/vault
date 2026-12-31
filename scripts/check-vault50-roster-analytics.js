#!/usr/bin/env node
'use strict';
/* Vault 5.0 Milestone 3 — independent roster analytics reference.
   Exhaustive legal-lineup reference (not Vault's DP), hand-checkable weekly
   availability fixture, defect regressions, and production-consumer wiring. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadVault } = require('./lib-market');
const V = loadVault();
const decay = { QB: [30], RB: [26], WR: [27], TE: [28] };
const RosterPlan = require('../roster-plan.js')(V, decay);
const TeamImpact = require('../team-impact.js');

let checks = 0;
function ok(cond, msg) { assert.ok(cond, msg); checks++; }
function eq(actual, expected, msg) { assert.strictEqual(actual, expected, msg); checks++; }
function close(actual, expected, msg, tol = 1e-3) {
  if (actual == null || expected == null) { assert.strictEqual(actual, expected, msg); checks++; return; }
  assert.ok(Math.abs(actual - expected) <= tol, msg + ': got ' + actual + ', expected ' + expected); checks++;
}
const round4 = x => x == null ? null : Math.round(x * 1e4) / 1e4;
const sum = xs => xs.reduce((n, x) => n + x, 0);
const mean = xs => xs.length ? sum(xs) / xs.length : null;
const median = xs => {
  if (!xs.length) return null;
  const s = xs.slice().sort((a, b) => a - b), i = Math.floor(s.length / 2);
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
};
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/* ---------- Independent exhaustive lineup reference ---------- */
const ALLOWS = slot => ({ FLEX: ['RB', 'WR', 'TE'], SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'], WRRB_FLEX: ['RB', 'WR'], REC_FLEX: ['WR', 'TE'] }[slot] || [slot]);
const isFlex = slot => ALLOWS(slot).length > 1;
const eligibleRef = (p, slots) => slots.some(s => ALLOWS(s).includes(p.pos));

function refLineup(players, slots, scoreFn) {
  let best = { score: -Infinity, filled: -1, assign: [] };
  const cur = [];
  function visit(si, used, score, filled) {
    if (si === slots.length) {
      if (score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && filled > best.filled)) {
        best = { score, filled, assign: cur.slice() };
      }
      return;
    }
    cur.push(null);
    visit(si + 1, used, score, filled);
    cur.pop();
    for (let j = 0; j < players.length; j++) {
      if (used & (1 << j)) continue;
      if (!ALLOWS(slots[si]).includes(players[j].pos)) continue;
      const v = scoreFn(players[j]);
      if (v == null || !Number.isFinite(v) || v < 0) continue;
      cur.push(j);
      visit(si + 1, used | (1 << j), score + v, filled + 1);
      cur.pop();
    }
  }
  visit(0, 0, 0, 0);
  return best;
}

function refModel(players, slots, weeks) {
  const weekly = Array.isArray(weeks) && weeks.length > 0 && players.some(p => p.avail);
  const periods = weekly ? weeks : [null];
  const n = periods.length;
  const stat = new Map(players.map(p => [String(p.id), {
    id: String(p.id), name: p.name, pos: p.pos, starts: 0, pointsSum: 0,
    removalLossSum: 0, removalLossMax: 0, coverScenarios: 0, coverWeekSet: new Set()
  }]));
  const periodTotals = [];
  const losses = [], worst = [];
  const slotLossSum = slots.map(() => 0);
  const flexIndices = slots.map((s, i) => isFlex(s) ? i : -1).filter(i => i >= 0);
  const flexLossSum = flexIndices.map(() => 0);
  let dedicatedTotal = 0, total = 0;
  const posLossSum = {}, posLossPeriods = {};

  periods.forEach((w, pi) => {
    const scoreFn = weekly
      ? p => p.projected === false || !Number.isFinite(p.ppg) ? null : (!p.avail || p.avail[w - 1] !== '0' ? p.ppg : null)
      : p => p.projected === false || !Number.isFinite(p.ppg) ? null : p.ppg;
    const base = refLineup(players, slots, scoreFn);
    const baseTotal = Math.max(0, base.score);
    periodTotals.push(baseTotal); total += baseTotal;
    const starters = [];
    base.assign.forEach((j, si) => { if (j != null) starters.push({ j, slot: slots[si], pts: scoreFn(players[j]) }); });
    const baseIds = new Set(starters.map(r => String(players[r.j].id)));
    if (!starters.length) return;
    const risks = [];
    starters.forEach(row => {
      const p = players[row.j], st = stat.get(String(p.id));
      st.starts++; st.pointsSum += row.pts;
      const altPool = players.filter((_, idx) => idx !== row.j);
      const alt = refLineup(altPool, slots, scoreFn);
      const loss = Math.max(0, baseTotal - Math.max(0, alt.score));
      st.removalLossSum += loss; st.removalLossMax = Math.max(st.removalLossMax, loss);
      risks.push(loss);
      // alt.assign indexes the filtered pool, not the original roster.
      alt.assign.forEach(aj => {
        if (aj == null) return;
        const qid = String(altPool[aj].id);
        if (baseIds.has(qid)) return;
        const qst = stat.get(qid);
        qst.coverScenarios++; qst.coverWeekSet.add(pi);
      });
    });
    losses.push(sum(risks) / risks.length);
    worst.push(Math.max(...risks));
    slots.forEach((slot, si) => {
      const alt = refLineup(players, slots.filter((_, j) => j !== si), scoreFn);
      slotLossSum[si] += Math.max(0, baseTotal - Math.max(0, alt.score));
    });
    flexIndices.forEach((si, k) => {
      const alt = refLineup(players, slots.filter((_, j) => j !== si), scoreFn);
      flexLossSum[k] += Math.max(0, baseTotal - Math.max(0, alt.score));
    });
    dedicatedTotal += Math.max(0, refLineup(players, slots.filter(s => !isFlex(s)), scoreFn).score);
    const basePositions = [...new Set(starters.map(r => players[r.j].pos))];
    basePositions.forEach(pos => {
      const remove = new Set(starters.filter(r => players[r.j].pos === pos).map(r => r.j));
      const alt = refLineup(players.filter((_, idx) => !remove.has(idx)), slots, scoreFn);
      posLossSum[pos] = (posLossSum[pos] || 0) + Math.max(0, baseTotal - Math.max(0, alt.score));
      posLossPeriods[pos] = (posLossPeriods[pos] || 0) + 1;
    });
  });

  const playerRows = players.map(p => {
    const st = stat.get(String(p.id));
    const role = !eligibleRef(p, slots) ? 'not-lineup-eligible'
      : p.projected === false || !Number.isFinite(p.ppg) ? 'no-projection'
      : st.starts > 0 ? 'starter' : st.coverWeekSet.size > 0 ? 'cover' : 'no-lineup-path';
    return {
      ...st, value: p.value, role,
      marginalPpg: st.removalLossSum / n,
      absenceLossMeanPpg: st.starts ? st.removalLossSum / st.starts : null,
      absenceLossWorstPpg: st.starts ? st.removalLossMax : null,
      coverWeeks: st.coverWeekSet.size
    };
  });
  const priced = playerRows.filter(p => Number.isFinite(p.value) && p.value > 0);
  const val = roles => sum(priced.filter(p => roles.includes(p.role)).map(p => p.value));
  return {
    status: playerRows.every(p => p.id && p.id.length) ? 'ok' : 'invalid',
    periods: n, weeks: weekly ? weeks.length : 0,
    periodTotals,
    meanPoints: sum(periodTotals) / n,
    medianPoints: median(periodTotals),
    floorPoints: Math.min(...periodTotals),
    ceilingPoints: Math.max(...periodTotals),
    players: playerRows,
    value: {
      starterValue: val(['starter']), usefulBenchValue: val(['cover']),
      nonContributingValue: val(['no-lineup-path', 'no-projection', 'not-lineup-eligible'])
    },
    depth: {
      meanStarterLossPpg: losses.length ? sum(losses) / losses.length : null,
      worstStarterLossPpg: worst.length ? sum(worst) / worst.length : null,
      position: Object.fromEntries(Object.keys(posLossSum).map(pos => [pos, posLossSum[pos] / posLossPeriods[pos]]))
    },
    flex: {
      slots: flexIndices.length,
      premiumPpg: (total - dedicatedTotal) / n,
      opportunityCostPpg: flexIndices.length ? sum(flexLossSum) / n / flexIndices.length : null,
      slotMarginalPpg: flexIndices.map((si, k) => ({ slot: slots[si], marginalPpg: flexLossSum[k] / n })),
      allSlotMarginalPpg: slots.map((slot, si) => ({ slot, marginalPpg: slotLossSum[si] / n }))
    }
  };
}

function compareToReference(analysis, ref, label) {
  eq(analysis.status, 'ok', label + ': analysis status');
  close(analysis.lineup.meanPointsPpg, ref.meanPoints, label + ': mean lineup');
  close(analysis.lineup.medianPointsPpg, ref.medianPoints, label + ': median lineup');
  close(analysis.lineup.floorPointsPpg, ref.floorPoints, label + ': floor lineup');
  close(analysis.lineup.ceilingPointsPpg, ref.ceilingPoints, label + ': ceiling lineup');
  eq(analysis.players.length, ref.players.length, label + ': player count');
  for (const rp of ref.players) {
    const ap = analysis.players.find(p => String(p.id) === rp.id);
    ok(!!ap, label + ': player ' + rp.id + ' present');
    eq(ap.role, rp.role, label + ': role ' + rp.id);
    eq(ap.starts, rp.starts, label + ': starts ' + rp.id);
    eq(ap.coverWeeks, rp.coverWeeks, label + ': cover weeks ' + rp.id);
    eq(ap.coverScenarios, rp.coverScenarios, label + ': cover scenarios ' + rp.id);
    close(ap.marginalPpg, rp.marginalPpg, label + ': marginal ' + rp.id);
    close(ap.absenceLossMeanPpg, rp.absenceLossMeanPpg, label + ': absence mean ' + rp.id);
    close(ap.absenceLossWorstPpg, rp.absenceLossWorstPpg, label + ': absence worst ' + rp.id);
  }
  close(analysis.value.starterValue, ref.value.starterValue, label + ': starter value');
  close(analysis.value.usefulBenchValue, ref.value.usefulBenchValue, label + ': useful bench value');
  close(analysis.value.nonContributingValue, ref.value.nonContributingValue, label + ': non-contributing value');
  ok(analysis.value.accountingOk, label + ': value accounting identity');
  close(analysis.depth.meanStarterLossPpg, ref.depth.meanStarterLossPpg, label + ': mean absence loss');
  close(analysis.depth.worstStarterLossPpg, ref.depth.worstStarterLossPpg, label + ': worst absence loss');
  for (const [pos, loss] of Object.entries(ref.depth.position)) {
    close(analysis.depth.position[pos]?.absenceLossPpg, loss, label + ': position absence ' + pos);
  }
  eq(analysis.flex.slots, ref.flex.slots, label + ': flex slot count');
  close(analysis.flex.premiumPpg, ref.flex.premiumPpg, label + ': flex premium');
  close(analysis.flex.opportunityCostPpg, ref.flex.opportunityCostPpg, label + ': flex opportunity cost');
  ok(!('pointsInFlexSlotsPpg' in analysis.flex), label + ': non-invariant flex-slot point split omitted');
  for (let i = 0; i < ref.flex.allSlotMarginalPpg.length; i++) {
    close(analysis.flex.allSlotMarginalPpg[i].marginalPpg, ref.flex.allSlotMarginalPpg[i].marginalPpg, label + ': slot marginal ' + i);
  }
}

/* ---------- 1. Exhaustive overlapping-flex reference fixtures ---------- */
{
  V._lineupWeeks = [];
  const configs = [
    ['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'],
    ['RB', 'RB', 'WR', 'WR', 'FLEX', 'WRRB_FLEX'],
    ['QB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'REC_FLEX']
  ];
  const posSet = ['QB', 'RB', 'WR', 'TE'];
  let fixtureCount = 0;
  configs.forEach((slots, ci) => {
    for (let k = 0; k < 2; k++) {
      const rnd = lcg(9000 + ci * 101 + k * 37);
      const count = 6;
      const players = Array.from({ length: count }, (_, i) => ({
        id: 'f' + ci + '_' + k + '_' + i,
        name: 'Fixture ' + i,
        pos: posSet[Math.floor(rnd() * posSet.length)],
        ppg: Math.round((3 + rnd() * 26) * 100) / 100 + i * 0.011,
        projected: true,
        value: 500 + Math.round(rnd() * 60) * 100,
        age: 21 + Math.floor(rnd() * 10)
      }));
      const team = { rosterId: 1, teamName: 'Ref', plist: players };
      const analysis = RosterPlan.analyze(team, slots);
      const ref = refModel(players, slots, []);
      compareToReference(analysis, ref, 'exhaustive-' + ci + '-' + k);
      const vaultBest = V.bestSlotAssignment(players, slots, p => p.ppg);
      close(vaultBest.total, ref.meanPoints, 'shared lineup parity with exhaustive reference ' + ci + '-' + k);
      fixtureCount++;
    }
  });
  console.log('PASS independent exhaustive overlapping-flex lineup reference (' + fixtureCount + ' fixtures across 3 configurations)');
}

/* ---------- 2. Weekly availability + value/age/capital fixture ---------- */
{
  V._lineupWeeks = [1, 2, 3, 4];
  const p = (id, pos, ppg, avail, value, age) => ({ id, name: id, pos, ppg, projected: true, avail, value, age });
  const players = [
    p('qb1', 'QB', 20, '1111', 5000, 30), p('qb2', 'QB', 14, '1111', 1500, 24),
    p('rb1', 'RB', 18, '1110', 6000, 27), p('rb2', 'RB', 11, '1111', 2000, 23),
    p('wr1', 'WR', 16, '1101', 4500, 26), p('wr2', 'WR', 12, '1111', 2500, 25),
    p('wr3', 'WR', 8, '1111', 1000, 22), p('wr4', 'WR', 6, '1111', 800, 21),
    p('te1', 'TE', 15, '0111', 3000, 28), p('te2', 'TE', 7, '1111', 500, 24)
  ];
  const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX'];
  const team = {
    rosterId: 1, ownerId: 'u1', teamName: 'Weekly Fixture',
    picks: [{ season: 2027, round: 1, value: 3000 }, { season: 2028, round: 2, value: 1200 }],
    plist: players
  };
  const analysis = RosterPlan.analyze(team, slots);
  const ref = refModel(players, slots, [1, 2, 3, 4]);
  compareToReference(analysis, ref, 'weekly-hand-fixture');
  eq(analysis.basis, 'weekly-projections', 'weekly basis');
  eq(analysis.periods, 4, 'weekly periods');
  eq(analysis.weeks, 4, 'weekly weeks');
  close(analysis.lineup.meanPointsPpg, 76, 'weekly fixture mean lineup');
  close(analysis.lineup.medianPointsPpg, 75, 'weekly fixture median lineup');
  close(analysis.lineup.floorPointsPpg, 73, 'weekly fixture floor');
  close(analysis.lineup.ceilingPointsPpg, 81, 'weekly fixture ceiling');
  close(analysis.flex.premiumPpg, 11.75, 'weekly fixture flex premium');
  close(analysis.flex.opportunityCostPpg, 11.75, 'weekly fixture flex opportunity cost');
  close(analysis.value.pricedMarketValue, 26800, 'priced market value');
  close(analysis.value.starterValue, 23500, 'starter market value');
  close(analysis.value.usefulBenchValue, 2500, 'useful cover value');
  close(analysis.value.nonContributingValue, 800, 'non-contributing value');
  close(analysis.value.nonContributingSharePct, 3.0, 'non-contributing share');
  eq(analysis.value.accountingOk, true, 'value accounting');
  eq(analysis.players.find(x => x.id === 'wr4').role, 'no-lineup-path', 'wr4 has no lineup path');
  eq(analysis.players.find(x => x.id === 'qb2').role, 'cover', 'qb2 is useful cover');
  eq(analysis.players.find(x => x.id === 'qb2').coverWeeks, 4, 'qb2 covers four weeks');
  eq(analysis.players.find(x => x.id === 'wr3').coverWeeks, 2, 'wr3 covers two weeks');
  eq(analysis.players.find(x => x.id === 'te2').starts, 1, 'te2 starts week one');
  eq(analysis.availability.status, 'modeled-weekly', 'availability modeled');
  close(analysis.availability.fillRatePct, 100, 'filled slots rate');
  eq(analysis.availability.fullLineupPeriods, 4, 'full lineup weeks');
  close(analysis.availability.unfilledSlotsMean, 0, 'unfilled slots mean');
  eq(analysis.availability.reducedAvailabilityStarters, 3, 'reduced availability starters');
  close(analysis.availability.exposedStarterValue, 13500, 'exposed starter value');
  close(analysis.availability.projectedMissedStarterPeriods, 3, 'projected missed starter periods');
  close(analysis.depth.position.QB.absenceLossPpg, 6, 'QB position absence loss');
  close(analysis.depth.position.RB.absenceLossPpg, 11.5, 'RB position absence loss');
  close(analysis.concentration.top3SharePct, 57.8, 'top-3 concentration');
  close(analysis.concentration.hhi, round4((6000 ** 2 + 5000 ** 2 + 4500 ** 2 + 3000 ** 2 + 2500 ** 2 + 2000 ** 2 + 1500 ** 2 + 1000 ** 2 + 800 ** 2 + 500 ** 2) / 26800 ** 2), 'value HHI');
  close(analysis.concentration.weightedAge, round4((5000 * 30 + 1500 * 24 + 6000 * 27 + 2000 * 23 + 4500 * 26 + 2500 * 25 + 1000 * 22 + 800 * 21 + 3000 * 28 + 500 * 24) / 26800), 'value-weighted age');
  eq(analysis.ageExposure.atRiskCount, 3, 'age threshold flags');
  eq(analysis.ageExposure.agingStarterCount, 3, 'aging starters');
  close(analysis.ageExposure.atRiskPricedValue, 14000, 'aging value');
  eq(analysis.ageExposure.unknownAgePlayers, 0, 'unknown age count');
  close(analysis.capital.pickValue, 4200, 'pick value');
  eq(analysis.capital.firstRoundCount, 1, 'first-round count');
  close(analysis.capital.firstRoundValue, 3000, 'first-round value');
  close(analysis.capital.firstRoundSharePct, 71.4, 'first-round share');
  close(analysis.capital.totalValue, 31000, 'total player plus pick value');
  close(analysis.capital.pickSharePct, 13.5, 'pick share');
  // Unpriced pick withholds complete pick totals instead of treating it as zero.
  const partial = RosterPlan.analyze({ ...team, picks: [...team.picks, { season: 2029, round: 3 }] }, slots);
  eq(partial.capital.pickValue, null, 'unpriced pick withholds pickValue');
  close(partial.capital.pricedPickSubtotal, 4200, 'priced pick subtotal disclosed');
  eq(partial.capital.unpricedPicks, 1, 'unpriced pick count');
  eq(partial.capital.totalValue, null, 'total value withheld when picks incomplete');
  eq(partial.capital.pickSharePct, null, 'pick share withheld when picks incomplete');
  // Reserve/taxi flags are reported without changing the shared projected pool.
  const reserveTeam = { ...team, reserveIds: new Set(['wr4']), plist: players.map(x => x.id === 'wr4' ? { ...x, injury: 'IR', projected: false } : x) };
  const reserveAnalysis = RosterPlan.analyze(reserveTeam, slots);
  ok(reserveAnalysis.value.nonContributingValue >= 800, 'reserve/non-projected value remains disclosed');
  console.log('PASS weekly availability, value accounting, flex opportunity, age and capital reference');
}

/* ---------- 3. Confirmed defects and edge cases ---------- */
{
  V._lineupWeeks = [];
  // 3a. Static mode must not score an unprojected player as a zero-point starter.
  const missing = {
    rosterId: 1, plist: [
      { id: 'wr1', name: 'WR1', pos: 'WR', ppg: 12, projected: true, value: 1000 },
      { id: 'wr2', name: 'WR2', pos: 'WR', ppg: 0, projected: false, value: 500 }
    ]
  };
  const snap = RosterPlan.snapshot(missing, ['WR', 'WR', 'FLEX']);
  eq(snap.status, 'ok', 'missing projection roster is available');
  close(snap.points, 12, 'unprojected player cannot add a zero starter');
  const aMissing = RosterPlan.analyze(missing, ['WR', 'WR', 'FLEX']);
  close(aMissing.lineup.unfilledSlotsMean, 2, 'unprojected player leaves WR2 and FLEX unfilled (only one projected WR)');
  eq(aMissing.players.find(x => x.id === 'wr2').role, 'no-projection', 'unprojected role');
  eq(aMissing.players.find(x => x.id === 'wr2').starts, 0, 'unprojected starts zero');
  close(aMissing.value.nonContributingValue, 500, 'unprojected priced value is non-contributing');
  close(aMissing.value.accountingOk, true, 'accounting remains balanced');

  // 3b. Explicit zero projection is valid evidence, not missing.
  const zero = { rosterId: 1, plist: [{ id: 'z', name: 'Zero', pos: 'WR', ppg: 0, projected: true, value: 0 }] };
  const zs = RosterPlan.snapshot(zero, ['WR']);
  eq(zs.status, 'ok', 'explicit-zero roster is available');
  eq(zs.points, 0, 'explicit-zero lineup returns zero not null');
  const za = RosterPlan.analyze(zero, ['WR']);
  close(za.lineup.meanPointsPpg, 0, 'analysis mean zero');
  eq(za.players[0].starts, 1, 'explicit zero can start');

  // 3c. Empty future pool must withhold rank rather than rank at zero.
  const zeroTeam = { ...zero, rosterId: 1, playoffTeams: 1 };
  const positive = { rosterId: 2, playoffTeams: 1, plist: [{ id: 'good', name: 'Good', pos: 'WR', ppg: 5, projected: true, value: 100, age: 25 }] };
  const zField = [zeroTeam, positive].map(t => RosterPlan.snapshot(t, ['WR']));
  const zOutlook = RosterPlan.outlook(zField[0], zField, ['WR'], 2026);
  eq(zOutlook.rows[0].rank, 2, 'current zero roster ranks below positive roster');
  ok(zOutlook.rows.slice(1).every(r => r.rank === null), 'empty future pool withholds future ranks');

  // 3d. Missing or duplicate identities withhold id-based attribution.
  const dup = { rosterId: 1, plist: [{ id: 'x', pos: 'WR', ppg: 10, projected: true }, { id: 'x', pos: 'WR', ppg: 5, projected: true }] };
  const ds = RosterPlan.snapshot(dup, ['WR']);
  eq(ds.status, 'unavailable', 'duplicate ids withheld');
  eq(ds.points, null, 'duplicate ids point total withheld');
  ok(/duplicated/.test(ds.reason), 'duplicate id reason');
  const noId = RosterPlan.snapshot({ rosterId: 1, plist: [{ pos: 'WR', ppg: 10, projected: true }] }, ['WR']);
  eq(noId.status, 'unavailable', 'missing id withheld');
  ok(/missing or duplicated/.test(noId.reason), 'missing id reason');

  // 3e. Cover weeks versus removal scenarios are distinct.
  const coverTeam = {
    rosterId: 1, plist: [
      { id: 'w1', name: 'W1', pos: 'WR', ppg: 20, projected: true, value: 3000 },
      { id: 'w2', name: 'W2', pos: 'WR', ppg: 15, projected: true, value: 2000 },
      { id: 'w3', name: 'W3', pos: 'WR', ppg: 10, projected: true, value: 1000 }
    ]
  };
  const cs = RosterPlan.snapshot(coverTeam, ['WR', 'FLEX']);
  const ca = RosterPlan.analyze(coverTeam, ['WR', 'FLEX']);
  const w3 = ca.players.find(x => x.id === 'w3');
  eq(w3.coverWeeks, 1, 'cover counts distinct weeks');
  eq(w3.coverScenarios, 2, 'cover scenarios count both starter removals');
  eq(cs.usage.get('w3').cover, 2, 'legacy usage.cover keeps scenario count');
  eq(w3.role, 'cover', 'cover role');

  // 3f. Availability can switch the weekly basis in needs(); compare both
  // sides on the same basis instead of mixing static and weekly points.
  V._lineupWeeks = [1, 2, 3, 4];
  const own = {
    rosterId: 1, ownerId: 'u1', teamName: 'Own', plist: [
      { id: 'oq', name: 'OQ', pos: 'QB', ppg: 20, projected: true, value: 2000, age: 25 },
      { id: 'or', name: 'OR', pos: 'RB', ppg: 15, projected: true, value: 2000, age: 25 }
    ]
  };
  const rival = {
    rosterId: 2, ownerId: 'u2', teamName: 'Rival', plist: [
      { id: 'rw', name: 'RW', pos: 'WR', ppg: 10, projected: true, avail: '0001', value: 1000, age: 24 }
    ]
  };
  const ownSnap = RosterPlan.snapshot(own, ['QB', 'RB', 'FLEX']);
  const rivalSnap = RosterPlan.snapshot(rival, ['QB', 'RB', 'FLEX']);
  close(ownSnap.points, 35, 'static own roster points');
  close(rivalSnap.points, 2.5, 'weekly rival points over four weeks');
  close(rivalSnap.loss, 10, 'absence loss averages periods with a starter');
  eq(rivalSnap.analysis, null, 'snapshot without analytics option stays legacy-only');
  const needRows = RosterPlan.needs(ownSnap, [ownSnap, rivalSnap], ['QB', 'RB', 'FLEX']);
  const target = needRows.map(r => r.target).find(Boolean);
  ok(!!target, 'needs identifies a target');
  close(target.gain, 2.5, 'addition gain uses weekly basis on both sides');
  ok(Math.abs(target.gain - 10) > 1, 'static-basis overstated gain is avoided');

  // 3g. Absence stress averages only periods with a filled starter.
  close(RosterPlan.analyze(rival, ['QB', 'RB', 'FLEX']).depth.meanStarterLossPpg, 10, 'partial weekly absence depth');
  eq(RosterPlan.analyze(rival, ['QB', 'RB', 'FLEX']).depth.periodsWithStarters, 1, 'periods with starter count');

  // 3h. Incomplete ids/projections in analysis are explicit.
  const badProj = { rosterId: 1, plist: [{ id: 'p', pos: 'WR', ppg: NaN, projected: false }] };
  const bp = RosterPlan.analyze(badProj, ['WR']);
  eq(bp.status, 'unavailable', 'no projected starter yields unavailable');
  ok(!!bp.reason, 'unavailable reason present');
  console.log('PASS static/weekly defect regressions: zeros, missing projections, future pool, identities, cover denominator, basis parity');
}

/* ---------- 4. Marginal trade need: individual vs joint package loss ---------- */
{
  const optimize = list => Math.max(0, ...list.map(p => p.ppg));
  const before = {
    A: { opt: 12, plist: [{ id: 'old', ppg: 12 }, { id: 'keep', ppg: 2 }] }
  };
  const after = {
    A: { opt: 10, plist: [{ id: 'in1', ppg: 10 }, { id: 'in2', ppg: 9 }, { id: 'keep', ppg: 2 }] }
  };
  const giveA = [{ id: 'old', type: 'player' }];
  const giveB = [{ id: 'in1', type: 'player' }, { id: 'in2', type: 'player' }];
  const m = TeamImpact.marginalTradeNeed({ before, after }, giveA, giveB, 'A', optimize);
  ok(!!m, 'marginal trade need available');
  eq(m.incoming.length, 2, 'two incoming rows');
  eq(m.outgoing.length, 1, 'one outgoing row');
  close(m.incoming.find(x => /in1/.test(x.name) || x.loss === 1).loss, 1, 'in1 single absence loss');
  close(m.incoming.find(x => x.loss === 0).loss, 0, 'in2 single absence loss (overlapping slot)');
  close(m.jointIncomingLoss, 8, 'joint incoming absence loss');
  close(m.incomingIndividualSum, 1, 'individual sum understates overlapping package');
  close(m.incomingJointExcess, 7, 'joint excess over individual stress cases');
  close(m.outgoing[0].loss, 10, 'outgoing single absence loss');
  close(m.jointOutgoingLoss, 10, 'joint outgoing absence loss');
  close(m.outgoingJointExcess, 0, 'single outgoing package has no overlap excess');
  eq(TeamImpact.marginalTradeNeed({ before, after }, giveA, giveB, 'A', null), null, 'missing optimizer withheld');
  // Assessment HTML surfaces the joint package counterfactual.
  const src = fs.readFileSync(path.join(__dirname, '..', 'team-impact.js'), 'utf8');
  ok(src.includes('Joint incoming absence'), 'assessment HTML discloses joint incoming loss');
  ok(src.includes('simultaneous incoming absence exceeds the individual stress-case sum'), 'assessment HTML explains overlap excess');
  console.log('PASS individual versus joint marginal package contribution reference');
}

/* ---------- 5. Production consumer integration ---------- */
{
  const root = path.join(__dirname, '..');
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const rp = read('roster-plan.js');
  ok(/return \{snapshot,analyze,analyticsHtml,analyticsBodyHtml,lineTotal,needs,strategy,outlook,compare,render\}/.test(rp), 'RosterPlan exports analyze/analyticsHtml');
  ok(rp.includes('data-non-contributing-value'), 'analytics exposes non-contributing value marker');
  const ta = read('team-analyzer.html');
  ok(ta.includes('id="rosterAnalytics"') && ta.includes('RosterPlan.analyticsHtml(t,window._slots,window._league)'), 'Team Analyzer mounts roster analytics');
  ok(ta.includes('RosterPlan.render(construction.lastElementChild,t,all,window._slots,window._league)'), 'Team Analyzer keeps four-season plan renderer');
  const today = read('today.html');
  ok(today.includes('<script src="roster-plan.js?'), 'Today loads shared roster engine');
  ok(today.includes('id="v2BoardDepth"') && today.includes('Lineup cover'), 'Today Team Rankings adds lineup cover metric');
  ok(today.includes("RosterPlan.snapshot(t,slots)"), 'Today Team Rankings uses shared roster snapshot');
  ok(today.includes('mountStrengthBoard(teams,me,evidence,leagueId,slots)'), 'Today passes lineup slots to Team Rankings');
  const trade = read('trade.html');
  ok(trade.includes('VaultTradeImpact.assessment(analysis,aAssets,bAssets') && trade.includes('optimize:plist=>Vault.seasonLineupDetail(plist,slots).total'), 'Calculator passes shared optimizer to marginal need');
  ok(trade.includes('RosterPlan.compare(teams,pool,bef.rosterId,slots,+league.season,imp)'), 'Calculator construction panel uses RosterPlan.compare');
  const coach = read('coach.js');
  ok(coach.includes('coachRosterReadHtml') && coach.includes('data-roster-analytics="coach"'), 'Coach exposes roster analytics read');
  ok(coach.includes('marginalGain') && coach.includes("Vault.seasonLineupDetail([...me.plist, a], slots).total"), 'Coach ranks upgrades by marginal legal lineup gain');
  ok(coach.includes("optimize:typeof slots!=='undefined'"), 'Coach assessment supplies optimizer for marginal need');

  // Render and compare remain compatible with existing browser invariants.
  V._lineupWeeks = [];
  const teams = [1, 2].map(i => ({
    rosterId: i, ownerId: String(i), teamName: 'Test ' + i, playoffTeams: 1, picks: [],
    plist: [{ id: String(i), name: 'Player ' + i, pos: 'QB', age: 25, ppg: 10 * i, value: 100 }]
  }));
  const box = { innerHTML: '', querySelector() { return { onchange: null }; } };
  const oldLinkTo = V.linkTo;
  V.linkTo = (page) => page + '?league_id=123';
  try {
    RosterPlan.render(box, teams[0], teams, ['QB'], { season: 2026, roster_positions: ['QB'] });
  } finally { V.linkTo = oldLinkTo; }
  ok(box.innerHTML.includes('+10.0 pts/week'), 'render keeps upgrade gain text');
  ok(box.innerHTML.includes('data-roster-analytics="plan"'), 'render includes roster analytics block');
  ok(box.innerHTML.includes('Roster construction analytics'), 'render labels analytics block');
  const switched = teams.map((t, i) => ({ ...t, plist: teams[1 - i].plist }));
  const cmp = RosterPlan.compare(teams, switched, 1, ['QB'], 2026, {
    mode: 'flexible', timelineYears: [2027, 2029],
    provisional: { productionChange: { starters: 10, cover: -10, reserve: 0, total: 7.5 } }
  });
  ok(cmp.includes('Net starters +10.0 pts/week'), 'compare keeps net starters text');
  ok(cmp.includes('Healthy starters +10.0 · coverage credit -2.5'), 'compare keeps production change evidence');
  ok(cmp.includes('Useful cover market value') && cmp.includes('Market value with no lineup path'), 'compare adds new roster analytics lines');
  ok(cmp.includes('Flex premium (pts/week)') && cmp.includes('Draft capital'), 'compare adds flex and capital lines');
  // Release comparison keeps null rather than zero.
  const released = teams.map(t => t.rosterId === 1 ? { ...t, plist: t.plist.filter(p => String(p.id) !== '1') } : t);
  const rel = RosterPlan.compare(teams, released, 1, ['QB'], 2026);
  ok(rel.includes('Starter points/week · 10.0 → —'), 'release comparison shows unavailable instead of zero');
  // Malicious names stay escaped in standalone analytics.
  const evil = RosterPlan.analyticsHtml({ rosterId: 9, plist: [{ id: 'e', name: '<img src=x onerror=alert(1)>', pos: 'WR', ppg: 5, projected: true, value: 100 }] }, ['WR'], { season: 2026 });
  ok(!evil.includes('<img'), 'analytics HTML escapes player names');
  ok(evil.includes('data-roster-analytics="standalone"'), 'standalone analytics markup present');
  console.log('PASS production wiring: Player Team Analyzer/Today/Calculator/Coach plus escape and legacy text compatibility');
}

/* ---------- 6. Symmetry / no-op / determinism properties ---------- */
{
  V._lineupWeeks = [];
  const team = {
    rosterId: 3, picks: [{ season: 2027, round: 1, value: 2500 }],
    plist: [
      { id: 'a', name: 'A', pos: 'QB', ppg: 18, projected: true, value: 5000, age: 29 },
      { id: 'b', name: 'B', pos: 'RB', ppg: 14, projected: true, value: 3500, age: 25 },
      { id: 'c', name: 'C', pos: 'WR', ppg: 12, projected: true, value: 2500, age: 24 },
      { id: 'd', name: 'D', pos: 'WR', ppg: 7, projected: true, value: 900, age: 22 }
    ]
  };
  const slots = ['QB', 'RB', 'WR', 'FLEX'];
  const a1 = RosterPlan.analyze(team, slots), a2 = RosterPlan.analyze(team, slots);
  eq(JSON.stringify(a1), JSON.stringify(a2), 'analysis deterministic');
  const before = RosterPlan.snapshot(team, slots);
  const noop = RosterPlan.compare([team], [team], team.rosterId, slots, 2026);
  ok(/Starter points\/week · 51\.0 → 51\.0/.test(noop), 'no-op compare preserves points');
  ok(noop.includes('Useful cover market value · 0 → 0') || noop.includes('Useful cover market value · — → —'), 'no-op compare keeps analytic delta neutral');
  // Adding a weaker bench player cannot reduce optimal lineup points or change
  // existing starter roles (monotonicity of the optimal legal lineup).
  const weaker = { ...team, plist: [...team.plist, { id: 'e', name: 'E', pos: 'WR', ppg: 3, projected: true, value: 100, age: 21 }] };
  const wa = RosterPlan.analyze(weaker, slots);
  ok(wa.lineup.meanPointsPpg >= a1.lineup.meanPointsPpg - 1e-9, 'adding weaker player does not reduce optimal points');
  for (const id of ['a', 'b', 'c']) eq(wa.players.find(p => p.id === id).starts, a1.players.find(p => p.id === id).starts, 'monotone starter role ' + id);
  ok(wa.value.accountingOk && a1.value.accountingOk, 'accounting identity holds');
  eq(before.analysis, null, 'legacy snapshot does not pay for full analysis by default');
  console.log('PASS determinism, no-op and monotonicity properties');
}

V._lineupWeeks = [];
console.log('PASS Vault 5.0 roster analytics (' + checks + ' assertions)');

/* Receipt */
const receipt = {
  schema: 'vault50-roster-analytics-v1',
  generatedAt: new Date().toISOString(),
  milestone: 'Milestone 3 — Roster analytics',
  status: 'ok',
  defectsFixed: [
    'RosterPlan.snapshot scored unprojected/missing-projection players as zero in static mode via p.ppg||0, allowing them to fill lineup slots and enter usage. Fixed with an explicit NaN scorer; unprojected players remain unfilled and role=no-projection.',
    'RosterPlan.snapshot returned null points for an all-explicit-zero projected roster because of a total>0 guard. Fixed to distinguish unavailable projections from a legal zero-point lineup.',
    'RosterPlan.outlook returned a zero total and finite rank for future years when the positive-projection pool was empty. Fixed to withhold future rank when pool is empty.',
    'RosterPlan cover counters incremented per starter-removal scenario rather than per distinct week, overstating cover weeks. Fixed: coverWeeks counts distinct periods; legacy usage.cover keeps scenario count and coverScenarios is explicit.',
    'RosterPlan loss was withheld entirely unless every modeled week had a starter. Fixed to average single-absence loss over periods with a filled lineup and disclose periodsWithStarters.',
    'RosterPlan.needs compared added lineups on Vault.seasonLineupDetail basis (which can switch to weekly when the candidate has availability) against a static snapshot baseline. Fixed to compute both sides on the same weekly/static basis.',
    'Roster analysis mixed absent-slot replacement with package marginal contributions; TeamImpact.marginalTradeNeed now reports individual absence stress cases separately from joint package removal and the joint excess caused by overlapping replacements.',
    'Independent exhaustive reference showed that the projected points assigned to flex slots is tie-break dependent when a dedicated slot and a flex slot allow the same position (e.g., TE in TE versus FLEX). Removed pointsInFlexSlotsPpg; kept assignment-invariant flex premium (versus dedicated-only slots) and per-slot removal opportunity cost.'
  ],
  methodology: {
    lineup: 'Exact shared Vault.bestSlotAssignment over legal league slots; weekly mode uses Vault.weekPpgs availability/matchup rows when any roster player carries avail data.',
    marginalPlayer: 'marginalPpg = mean over modeled periods of (optimal lineup total - optimal legal lineup without player). absenceLossMeanPpg conditions on periods where the player started; absenceLossWorstPpg is the maximum period loss.',
    roles: 'starter (starts in at least one base optimal lineup), cover (never starts but enters at least one optimal lineup after removing one base starter in a period), no-lineup-path, no-projection, not-lineup-eligible.',
    valueAccounting: 'Positive-priced player market value partitioned into starterValue + usefulBenchValue (cover) + nonContributingValue (no projected lineup path / no projection / not eligible), with reserveTaxiValue disclosed. Accounting identity asserted.',
    flex: 'flexPremiumPpg = mean(optimal with flex slots - optimal dedicated slots only). flexOpportunityCostPpg = mean over flex slots and periods of points lost when one flex slot is removed; overlapping flex slots are not additive. allSlotMarginalPpg reports each slot removal. This is the opportunity cost of losing a flex slot, not a causal effect.',
    depth: 'meanStarterLossPpg averages single-starter removal losses over periods with a filled lineup. Position absenceLossPpg removes all base starters at that position together and refills legally.',
    availability: 'Weekly availability share from Vault.availShare; fillRatePct, fullLineupPeriods, unfilledSlotsMean, reduced-availability starters, exposed priced value, projected missed starter periods and observed injury flags (not probabilities).',
    concentration: 'Top-1/3/5 shares and HHI on positive-priced players; value-weighted age over priced players with known age; age-threshold flags use Vault position decline thresholds; unknown ages excluded.',
    capital: 'Complete priced pick totals; unpriced picks withhold pickValue/totalValue/share and disclose pricedPickSubtotal; first-round counts/value/share.',
    jointMarginal: 'TeamImpact.marginalTradeNeed reports per-player single-absence losses plus jointIncomingLoss/jointOutgoingLoss from removing the whole package at once; joint excess = joint loss - sum of individual stress cases.'
  },
  independentReference: {
    method: 'Independent exhaustive slot-assignment backtracking (not Vault DP) over 3 overlapping-flex league configurations x 2 deterministic fixtures (6 players each), plus a hand-checkable 10-player, 4-week weekly availability fixture with fixed expected values and complete analytical field parity.',
    exhaustiveFixtures: 6,
    overlapConfigs: 3,
    weeklyFixture: {
      periods: 4, meanPointsPpg: 76, medianPointsPpg: 75, floor: 73, ceiling: 81,
      flexPremiumPpg: 11.75, flexOpportunityCostPpg: 11.75,
      pricedMarketValue: 26800, starterValue: 23500, usefulBenchValue: 2500, nonContributingValue: 800,
      reducedAvailabilityStarters: 3, exposedStarterValue: 13500,
      top3SharePct: 57.8, agingStarters: 3, pickValue: 4200, pickSharePct: 13.5
    },
    jointMarginal: { in1Loss: 1, in2Loss: 0, individualSum: 1, jointIncomingLoss: 8, jointExcess: 7, outgoingLoss: 10, outgoingJointExcess: 0 },
    assertions: checks
  },
  consumers: [
    'team-analyzer.html: mounts RosterPlan.analyticsHtml in #rosterAnalytics; four-season plan uses enhanced RosterPlan.render.',
    'today.html: loads roster-plan.js; Team Rankings adds Lineup cover metric using RosterPlan.snapshot(t,slots).loss.',
    'trade.html Calculator: RosterPlan.compare shows useful cover value, non-contributing value, flex premium, fill rate, reduced-availability starters, concentration, aging starters, draft capital; Team Impact assessment receives shared optimizer for joint marginal need.',
    'coach.js: aim upgrade targets ranked by marginal legal lineup gain; Coach assessment supplies optimizer; roster model line shows optimal points, non-contributing market value, absence loss and flex value.'
  ],
  limitations: [
    'Absence stress cases hold other projections fixed; they are not injury probabilities or causal estimates.',
    'Market values are current model prices; non-contributing value describes projected lineup path only and is not trade value or realized cash.',
    'Weekly availability coverage depends on loaded Sleeper weekly projection rows; missing availability is unknown.',
    'Lineup calculations follow the shared projected roster pool; reserve/taxi players are flagged per player but not removed from the shared pool.',
    'No browser, visual, mobile or accessibility verification of the updated pages ran in this environment; HTML stamps were not regenerated by this workstream.'
  ],
  scriptsRun: [
    'node scripts/check-vault50-roster-analytics.js',
    'node scripts/check-decision-consistency.js',
    'node scripts/check-roster-evidence.js',
    'node scripts/check-team-impact.js',
    'node scripts/check-price-need-duration.js',
    'node scripts/check-foundation-parity.js',
    'node scripts/check-simple-dashboard.cjs',
    'node scripts/check-coach-discover.cjs',
    'node scripts/check-calculator-deep.js',
    'node scripts/check-trade-walkthrough-audit.js',
    'node scripts/check-coach-reality.cjs'
  ]
};
const outFile = path.join(__dirname, '..', 'docs', 'audit', 'vault50', 'roster-analytics.json');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(receipt, null, 2) + '\n');
console.log('Wrote docs/audit/vault50/roster-analytics.json');
