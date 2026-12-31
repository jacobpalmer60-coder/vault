#!/usr/bin/env node
/* Vault 5.0 probability and simulation audit.
 * Independent references for bracket, deterministic season, median games,
 * reproducibility, coherence, convergence and publication guardrails.
 * Run: node scripts/check-vault50-probability-audit.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const Contracts = require(path.join(ROOT, 'vault-contracts.js'));
const Strategy = require(path.join(ROOT, 'strategy-engine.js'))(V, Contracts, {});
const results = [];
function check(name, fn) {
  try { const detail = fn(); results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { results.push({ name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
function close(a, b, eps = 1e-9, msg) { if (typeof a !== 'number' || !Number.isFinite(a) || typeof b !== 'number' || !Number.isFinite(b) || Math.abs(a - b) > eps) throw new Error((msg || 'not close') + `: got ${a}, expected ${b}`); }

// Independent single-elimination bracket reference (outside-in seeding, byes to
// the best seeds, optional reseeding by original seed). Does not call Vault.
function referenceBracket(seeds, strength, rounds = [[null]], reseed = false) {
  let remaining = seeds.slice(), round = 0;
  const seedIndex = new Map(seeds.map((id, i) => [id, i]));
  while (remaining.length > 1) {
    if (round && reseed) remaining.sort((a, b) => seedIndex.get(a) - seedIndex.get(b));
    const n = remaining.length, byes = 2 ** Math.ceil(Math.log2(n)) - n;
    const next = remaining.slice(0, byes);
    const weeks = rounds[round] || [null];
    for (let i = byes; i < (n + byes) / 2; i++) {
      const a = remaining[i], b = remaining[n + byes - 1 - i];
      let margin = 0;
      for (const w of weeks) {
        const sa = w != null ? (rounds.byWeek?.get?.(w)?.get?.(a) ?? strength.get(a) ?? 0) : (strength.get(a) ?? 0);
        const sb = w != null ? (rounds.byWeek?.get?.(w)?.get?.(b) ?? strength.get(b) ?? 0) : (strength.get(b) ?? 0);
        margin += Math.round(100 * Math.max(0, sa)) - Math.round(100 * Math.max(0, sb));
      }
      next.push(margin > 0 || margin === 0 && seedIndex.get(a) < seedIndex.get(b) ? a : b);
    }
    remaining = next; round++;
  }
  return remaining[0];
}

function seasonTeams(opts, records = {}) {
  return opts.map((opt, i) => ({
    rosterId: i, opt,
    record: { wins: 0, losses: 0, ties: 0, fpts: 0, fptsAgainst: 0, ...(records[i] || {}) }
  }));
}

check('simulated bracket: independent reference across sizes, byes, ties and reseeding', () => {
  const cases = [];
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const seeds = Array.from({ length: n }, (_, i) => `s${i + 1}`);
    const strengths = new Map(seeds.map((id, i) => [id, ((i * 7) % n) + 1]));
    const got = V.simulateBracket(seeds, strengths, 0, () => 0);
    const expected = referenceBracket(seeds, strengths);
    eq(got, expected, `bracket n=${n}`);
    cases.push({ n, champion: got });
  }
  const seeds = ['s1', 's2', 's3', 's4', 's5', 's6'];
  const tie = new Map(seeds.map(id => [id, 50]));
  eq(V.simulateBracket(seeds, tie, 0, () => 0), 's1', 'all ties award best seed');
  const strength = new Map(seeds.map((id, i) => [id, 10 + i]));
  const fixed = V.simulateBracket(seeds, strength, 0, () => 0, { reseed: false, rounds: [[15], [16], [17]] });
  const reseeded = V.simulateBracket(seeds, strength, 0, () => 0, { reseed: true, rounds: [[15], [16], [17]] });
  eq(fixed, referenceBracket(seeds, strength), 'fixed bracket reference');
  eq(reseeded, referenceBracket(seeds, strength, [[15], [16], [17]], true), 'reseeded bracket reference');
  return { sizes: cases.length, fixed, reseeded };
});

check('deterministic season with no remaining weeks follows records and strength', () => {
  const proportional = (opt, games) => opt * games;
  const teams = seasonTeams([100, 110, 90, 80], {
    0: { wins: 5, losses: 1, fpts: proportional(100, 6) }, 1: { wins: 4, losses: 2, fpts: proportional(110, 6) },
    2: { wins: 2, losses: 4, fpts: proportional(90, 6) }, 3: { wins: 1, losses: 5, fpts: proportional(80, 6) }
  });
  const league = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 0 } };
  const out = V.simulateSeason(teams, league, [], { trials: 1, sigmaPct: 0, rawResearch: true, seed: 11 });
  eq(out.get(0).playoffPct, 100); eq(out.get(1).playoffPct, 100);
  eq(out.get(2).playoffPct, 0); eq(out.get(3).playoffPct, 0);
  eq(out.get(1).championshipPct, 100, 'stronger finalist wins deterministic bracket');
  eq(out.get(0).championshipPct, 0);
  const sum = [...out.values()].reduce((s, r) => s + r.championshipPct, 0);
  close(sum, 100, 1e-9, 'single champion');
  return { playoff: [...out.values()].map(r => r.playoffPct), title: [...out.values()].map(r => r.championshipPct) };
});

check('median game reference: deterministic H2H + median outcomes and ties', () => {
  const league = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 1 } };
  const weeks = [{ week: 14, pairs: [[0, 3], [1, 2]] }];
  const teams = seasonTeams([100, 80, 60, 40]);
  const out = V.simulateSeason(teams, league, weeks, { trials: 1, sigmaPct: 0, rawResearch: true, seed: 7 });
  // Independent: scores 100/80/60/40; median = (80+60)/2 = 70.
  // H2H: 0>3, 1>2. Median: 0>70, 1>70, 2<70, 3<70. Seeds 0,1; title to 0.
  const expected = [[2, 0, 0, 100, 100], [2, 0, 0, 100, 0], [0, 2, 0, 0, 0], [0, 2, 0, 0, 0]];
  expected.forEach(([w, l, t, p, c], i) => {
    const row = out.get(i);
    eq(row.projWins, w); eq(row.projLosses, l); eq(row.projTies, t);
    eq(row.playoffPct, p); eq(row.championshipPct, c);
    close(row.projWins + row.projLosses + row.projTies, 2, 1e-9, 'two games per team-week');
  });
  // Equally scoring teams above/below the median 80: scores 100,80,80,40.
  const tie = V.simulateSeason(seasonTeams([100, 80, 80, 40]), league, weeks, { trials: 1, sigmaPct: 0, rawResearch: true, seed: 7 });
  // H2H 0>3, 1=2. Median 80: team 0 wins, 1 and 2 tie the median, 3 loses.
  eq(tie.get(0).projWins, 2);
  eq(tie.get(1).projTies, 2); eq(tie.get(2).projTies, 2);
  eq(tie.get(3).projLosses, 2);
  close(tie.get(1).projWins + tie.get(1).projLosses + tie.get(1).projTies, 2, 1e-9, 'tie games counted once');
  return { deterministic: expected, tieRows: [1, 2].map(i => tie.get(i)) };
});

check('seeded reproducibility, independent seed variation and invariant totals', () => {
  const teams = seasonTeams([120, 100, 85, 70]);
  const league = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 1 } };
  const weeks = [{ week: 14, pairs: [[0, 3], [1, 2]] }];
  const a = V.simulateSeason(teams, league, weeks, { trials: 400, sigmaPct: 0.22, rawResearch: true, seed: 2026 });
  const b = V.simulateSeason(teams, league, weeks, { trials: 400, sigmaPct: 0.22, rawResearch: true, seed: 2026 });
  eq(JSON.stringify([...a]), JSON.stringify([...b]), 'same seed identical');
  const c = V.simulateSeason(teams, league, weeks, { trials: 400, sigmaPct: 0.22, rawResearch: true, seed: 2027 });
  assert(JSON.stringify([...a]) !== JSON.stringify([...c]), 'different seed changes stochastic draws');
  for (const out of [a, b, c]) {
    const rows = [...out.values()];
    rows.forEach(r => {
      assert(r.playoffPct >= 0 && r.playoffPct <= 100, 'playoff bounds');
      assert(r.championshipPct >= 0 && r.championshipPct <= 100, 'title bounds');
      assert(r.byePct >= 0 && r.byePct <= 100, 'bye bounds');
      assert(Math.max(r.byePct, r.championshipPct) <= r.playoffPct + 1e-9, 'nested events');
      close(r.projWins + r.projLosses + r.projTies, 2, 1e-6, 'one week of head-to-head plus median');
    });
    close(rows.reduce((s, r) => s + r.playoffPct, 0), 200, 1e-6, 'two playoff spots');
    close(rows.reduce((s, r) => s + r.championshipPct, 0), 100, 1e-6, 'one champion');
    close(rows.reduce((s, r) => s + r.byePct, 0), 0, 1e-9, 'no byes for two spots');
  }
  return { seed2026: [...a.values()].map(r => r.playoffPct), seed2027: [...c.values()].map(r => r.playoffPct) };
});

check('Monte Carlo convergence across fixed seeds (descriptive, not calibrated)', () => {
  const teams = seasonTeams([120, 100, 85, 70]);
  const league = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 0 } };
  const weeks = [{ week: 14, pairs: [[0, 3], [1, 2]] }, { week: 15, pairs: [[0, 2], [1, 3]] }];
  // High-trial reference mean of team 0 playoff probability across seeds.
  const seeds = Array.from({ length: 20 }, (_, i) => 1000 + i * 37);
  const ref = seeds.reduce((sum, seed) => sum + V.simulateSeason(teams, league, weeks, { trials: 8000, sigmaPct: 0.22, rawResearch: true, seed }).get(0).playoffPct, 0) / seeds.length;
  const sample = trials => seeds.map(seed => V.simulateSeason(teams, league, weeks, { trials, sigmaPct: 0.22, rawResearch: true, seed }).get(0).playoffPct);
  const mae = vals => vals.reduce((s, v) => s + Math.abs(v - ref), 0) / vals.length;
  const rows = [50, 200, 1000].map(trials => { const vals = sample(trials); return { trials, mae: +mae(vals).toFixed(4), min: Math.min(...vals), max: Math.max(...vals) }; });
  assert(rows[2].mae < rows[0].mae, 'more trials reduces mean absolute error');
  assert(rows[2].mae < rows[1].mae, '1000 trials better than 200 on this fixed seed set');
  return { referenceTeam0PlayoffPct: +ref.toFixed(4), seeds: seeds.length, rows, defaultSigmaPct: 0.22 };
});

check('odds calibration preserves coherence and totals; raw differs only within bounds', () => {
  const teams = seasonTeams([120, 100, 85, 70]);
  const league = { settings: { playoff_week_start: 15, playoff_teams: 4, league_average_match: 1, playoff_byes: 0 } };
  const weeks = [{ week: 14, pairs: [[0, 3], [1, 2]] }];
  const raw = V.simulateSeason(teams, league, weeks, { trials: 600, sigmaPct: 0.22, rawResearch: true, seed: 99 });
  const calibrated = V.simulateSeason(teams, league, weeks, { trials: 600, sigmaPct: 0.22, rawResearch: false, seed: 99 });
  const rows = [...calibrated.values()];
  rows.forEach(r => {
    assert(r.playoffPct >= 0 && r.playoffPct <= 100 && r.championshipPct >= 0 && r.championshipPct <= 100);
    assert(Math.max(r.byePct, r.championshipPct) <= r.playoffPct + 1e-9, 'calibrated nesting');
  });
  close(rows.reduce((s, r) => s + r.playoffPct, 0), 400, 1e-6, 'calibrated playoff total');
  close(rows.reduce((s, r) => s + r.championshipPct, 0), 100, 1e-6, 'calibrated title total');
  const maxDelta = Math.max(...[...raw.entries()].map(([id, r]) => Math.abs(r.playoffPct - calibrated.get(id).playoffPct)));
  return { calibrationMaxPlayoffDeltaPts: +maxDelta.toFixed(4), rawPlayoff: [...raw.values()].map(r => +r.playoffPct.toFixed(2)), calibratedPlayoff: rows.map(r => +r.playoffPct.toFixed(2)) };
});

check('deterministic outlook and offline probability guardrails remain intact', () => {
  const teams = seasonTeams([100, 80, 60, 40]);
  const league = { settings: { playoff_week_start: 15, playoff_teams: 2, league_average_match: 1 } };
  const weeks = [{ week: 14, pairs: [[0, 3], [1, 2]] }];
  const raw = V.simulateSeason(teams, league, weeks, { trials: 1, sigmaPct: 0, rawResearch: true, seed: 20261225 });
  const outlook = Strategy.deterministicOutlook(teams, league, weeks, { seed: 20261225 });
  eq(outlook.status, 'deterministic'); eq(outlook.sigmaPct, 0); eq(outlook.trials, 1);
  assert(/not a probability/i.test(outlook.note) && /championship odds/i.test(outlook.note), 'outlook disclaimer');
  outlook.rows.forEach(r => {
    const ref = raw.get(r.rosterId);
    close(r.projWins, ref.projWins, 0.006); close(r.projLosses, ref.projLosses, 0.006); close(r.projTies, ref.projTies, 0.006);
    assert(!('playoffPct' in r) && !('championshipPct' in r) && !('byePct' in r), 'no probability fields in deterministic outlook');
  });
  const pr = Strategy.probabilityResearch();
  eq(pr.status, 'new-probability-publication-offline');
  eq(pr.publishedNewPercentages, false);
  assert(/Keep new probability models offline/i.test(pr.decision), 'offline decision');
  assert(pr.audit.findings.some(x => /fixed relative dispersion|sigmaPct/i.test(x) || /dispersion/i.test(x)), 'dispersion disclosure');
  assert(pr.audit.findings.some(x => /holdout/i.test(x)), 'holdout limitation disclosed');
  return { outlookStatus: outlook.status, probabilityStatus: pr.status };

});

const failed = results.filter(r => !r.ok);
const receipt = {
  schema: 'vault50-probability-audit-v1',
  generatedAt: new Date().toISOString(),
  status: failed.length ? 'failed' : 'passed',
  checks: results,
  summary: {
    passed: results.length - failed.length, failed: failed.length,
    population: 'synthetic small leagues (2-9 teams, deterministic and seeded Monte Carlo)',
    empiricalCalibration: 'not supported: no chronological league-separated holdout archive in repository',
    defaultSigmaPct: 0.22,
    note: 'This audit verifies mathematical mechanics and guards. It does not validate or promote a predictive probability model; existing live odds behavior is unchanged.'
  }
};
fs.mkdirSync(path.join(ROOT, 'docs/audit/vault50'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/probability-audit.json'), JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name);
if (failed.length) { for (const f of failed) console.error(f.error || f.name); process.exit(1); }
console.log(`Vault 5.0 probability audit: ${results.length}/${results.length} passed; receipt docs/audit/vault50/probability-audit.json`);
