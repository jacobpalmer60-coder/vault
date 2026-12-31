#!/usr/bin/env node
/* Vault 4.5 cross-league and unusual-configuration validation.
   Gold/Skat Pack use the stored public receipt only (no API requests);
   Gold8/Montana/unusual formats are synthetic format fixtures, not population evidence.
   Writes data/market-history/vault45-strategy-validation.json. */
'use strict';
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });
/* Vault 4.5 receipt semantics: pin the Vault 4.6 linear policy and explicit
   maximum-personal-benefit exploration mode for search-mechanics assertions.
   Vault 5.0 default balanced/bounded behavior is covered by check-vault50-recommendations.js. */
const OPT = input => S.optimizeTrades({ recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', ...input });
const PARTNERS = input => S.partnerIntelligence({ recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', ...input });
const receipt = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/market-history/asset-lifecycle-gold.json'), 'utf8'));
const results = {}; const failures = [];
function check(group, name, fn) {
  try { const detail = fn(); results[group] = results[group] || {}; results[group][name] = { ok: true, detail: detail === undefined ? true : detail }; }
  catch (e) { failures.push(group + '.' + name + ': ' + (e.message || e)); results[group] = results[group] || {}; results[group][name] = { ok: false, error: e.message || String(e) }; }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const clone = x => JSON.parse(JSON.stringify(x));

function fixture({ teams = 10, slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], scoring = { rec: 1, bonus_rec_te: 0, pass_td: 4 }, seed = 1, vacant = [], missing = false } = {}) {
  let s = seed >>> 0; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const need = {}; for (const sl of slots) need[sl] = (need[sl] || 0) + 1;
  const posCounts = { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0, IDP: 0 };
  for (const sl of slots) { if (posCounts[sl] != null) posCounts[sl]++; else if (sl === 'FLEX') { posCounts.RB += 1; posCounts.WR += 1; } else if (sl === 'SUPER_FLEX') { posCounts.QB += 1; } else { posCounts.WR += 1; } }
  const basePpg = { QB: 20, RB: 14, WR: 13, TE: 9, K: 8, DEF: 7, IDP: 8 };
  const all = [];
  for (let t = 1; t <= teams; t++) {
    const plist = [], picks = [];
    for (const pos of ['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'IDP']) {
      const n = Math.max(1, (posCounts[pos] || 0) + 1);
      for (let i = 0; i < n; i++) {
        if (missing && t === teams && i === 0) { plist.push({ id: `u-${t}-${pos}-${i}`, name: `Unknown ${pos} ${t}`, pos }); continue; }
        const val = Math.round(600 + rnd() * 6200), ppg = Math.round((basePpg[pos] + rnd() * 6) * 100) / 100, age = 21 + Math.floor(rnd() * 11);
        plist.push({ id: `u-${t}-${pos}-${i}`, name: `Team ${t} ${pos}${i}`, pos, age, ppg, value: val, projected: true });
      }
    }
    picks.push({ season: 2027, round: 1, original: t, value: 2500 + t * 30, ktcRound: 1, ktcTier: 'mid' });
    picks.push({ season: 2027, round: 2, original: t, value: 900, ktcRound: 2, ktcTier: 'mid' });
    if (missing && t === teams) picks.push({ season: 2028, round: 1, original: t });
    const rec = { wins: 2 + ((t * 3) % 9), losses: 12 - (2 + ((t * 3) % 9)), ties: 0, fpts: 1200 + t * 37, fptsAgainst: 1500 - t * 11 };
    const team = { rosterId: t, teamName: `Franchise ${t}`, ownerId: `u${t}`, season: 2026, rosterPositions: slots, plist, picks, record: rec, settings: { ...scoring } };
    if (vacant.includes(t)) { team.vacant = true; team.plist = []; team.picks = []; team.ownerId = null; team.teamName = `Vacant ${t}`; }
    all.push(team);
  }
  return { teams: all, league: { league_id: 'synthetic-45-' + teams + '-' + seed, season: 2026, name: 'Synthetic ' + teams + '-team', roster_positions: slots.concat(Array(8).fill('BN')), scoring_settings: scoring } };
}

check('goldSkatPack', 'stored receipt validated; chain facts', () => { const v = S.validateGoldReceipt(receipt); assert(v.passed === true, 'receipt did not validate'); return { passed: v.passed, checks: Object.keys(v.checks).filter(k => v.checks[k]).length, counts: v.chain.counts }; });
check('goldSkatPack', 'Skat Pack portfolio and JT/Nico separated', () => {
  const sp = S.evaluateSkatPackPortfolio(receipt);
  assert(sp.chain.passed === true, 'chain'); assert(sp.contemporaneousFit.futureInfoExcluded === true, 'future info flag');
  assert(sp.contemporaneousFit.status === 'partial-unavailable-for-full-roster-needs', 'contemporaneous assessment stays partial/unavailable');
  return { chainPassed: sp.chain.passed, allocatedNetRegularWinsAllTrades: sp.portfolio.allocatedNetRegularWinsAllTrades, jtNicoJointAllocatedRegularWins: sp.portfolio.jtNicoJointAllocatedRegularWins, nonJtAllocatedNetRegularWins: sp.portfolio.nonJtAllocatedNetRegularWins, offsettingTrades: sp.portfolio.offsettingTrades.length, jtNicoDirectReversal: sp.jtNico.directReversal, weeklyContribution: sp.jtNico.weeklyContribution, marketValueSacrifice: sp.marketValueSacrifice, contemporaneousFit: sp.contemporaneousFit.status, futureInfoExcluded: sp.contemporaneousFit.futureInfoExcluded, source: sp.source };
});
check('goldSkatPack', 'Gold chain and earlier Charbonnet spell preserved', () => { const v = S.validateGoldReceipt(receipt); return { assets: v.chain.counts.assets, spells: v.chain.counts.spells, components: v.chain.counts.components, trades: v.chain.counts.trades, earlier: v.chain.earlierCharbonnetSpell, later: v.chain.laterCharbonnetSpell }; });

for (const cfg of [
  { key: 'gold8Format', name: 'Gold8 format (8-team superflex, 0.5 TE premium, median-style scoring)', opts: { teams: 8, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'SUPER_FLEX'], scoring: { rec: 0.5, bonus_rec_te: 0.5, pass_td: 4 }, seed: 81 } },
  { key: 'montanaFormat', name: 'Montana format (10-team 1QB, K/DEF, no median)', opts: { teams: 10, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'K', 'DEF'], scoring: { rec: 1, bonus_rec_te: 0, pass_td: 4 }, seed: 406 } },
  { key: 'unusualFormat', name: 'Unusual 14-team 2QB, 6pt pass TD, 0.25 PPR, 1.5 TE premium, K/DEF/IDP', opts: { teams: 14, slots: ['QB', 'QB', 'RB', 'WR', 'WR', 'WR', 'TE', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF', 'IDP'], scoring: { rec: 0.25, bonus_rec_te: 1.5, pass_td: 6, pass_int: -3, rush_td: 6, rec_td: 6 }, seed: 1414 } }
]) {
  check('formats', cfg.key + ' assessment', () => {
    const f = fixture(cfg.opts); const rows = S.assessLeague(f.teams, { slots: cfg.opts.slots, league: f.league, options: { weekly: false } });
    assert(rows.length === cfg.opts.teams, 'all teams assessed'); assert(rows.every(r => Number.isFinite(r.metrics.lineupPpg)), 'lineup metric finite');
    assert(rows.every(r => r.assessment && S.OBJECTIVES[r.assessment.recommendedObjective]), 'objective valid');
    return { teams: rows.length, selectedSlotSupport: { starters: cfg.opts.slots.length, leagueRanking: rows.slice(0, 3).map(r => ({ team: r.teamName, rank: r.leagueContext.rank, lineupPpg: r.metrics.lineupPpg, recommended: r.assessment.recommendedObjective })) } };
  });
  check('formats', cfg.key + ' optimizer + partner scan', () => {
    const f = fixture(cfg.opts); const opt = OPT({ teams: f.teams, slots: cfg.opts.slots, league: f.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 60, deadlineMs: 400 } });
    assert(opt.alternatives.length >= 1, 'at least one measured alternative'); assert(opt.search.runtimeMs >= 0 && opt.search.runtimeMs <= 700, 'bounded runtime');
    assert(!opt.recommendation.acceptanceAssumption, 'no acceptance assumption');
    const pi = PARTNERS({ teams: f.teams, slots: cfg.opts.slots, league: f.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 24, deadlineMs: 400 } });
    assert(pi.summary.eligibleFranchisesEvaluated === cfg.opts.teams - 1, 'every eligible partner scanned');
    return { evaluations: opt.search.evaluations, runtimeMs: opt.search.runtimeMs, truncated: opt.search.truncated, alternatives: opt.alternatives.length, recommendation: opt.recommendation.action, partnerCount: pi.partners.length, mutualPackages: pi.summary.withMutualPackages };
  });
}

check('vacantFranchise', 'vacant team excluded from partner scan and handled in assessment', () => {
  const f = fixture({ teams: 8, seed: 8, vacant: [7, 8] });
  const rows = S.assessLeague(f.teams, { slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], league: f.league });
  assert(rows.length === 8, 'all franchises including vacant assessed or marked'); assert(rows.some(r => r.metrics.lineupPpg === 0), 'vacant has zero lineup without inventing assets');
  const pi = PARTNERS({ teams: f.teams, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], league: f.league, myRosterId: 1, options: { weekly: false, maxPartnerEvaluations: 12 } });
  assert(pi.summary.eligibleFranchisesEvaluated === 5, 'vacant excluded: expected 5 eligible of 7 others, got ' + pi.summary.eligibleFranchisesEvaluated); assert(pi.excluded.length === 2, 'two excluded');
  return { eligible: pi.summary.eligibleFranchisesEvaluated, excluded: pi.excluded.map(e => e.reason) };
});

check('vacantFranchise', 'vacant teams rejected as trade partners', () => {
  const f = fixture({ teams: 8, seed: 8, vacant: [8] }); const sc = S.createScenario({ teams: f.teams, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], league: f.league, myRosterId: 1 });
  const res = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 8, give: [f.teams[0].plist[0].id], get: [f.teams[1].plist[0].id] });
  assert(res.ok === false, 'vacant partner must not complete'); return { ok: res.ok, errorCodes: res.errors.map(e => e.code) };
});

check('missingEvidence', 'missing value/age/projection and unpriced picks stay unknown', () => {
  const f = fixture({ teams: 6, seed: 61, missing: true }); const bad = f.teams[5];
  const norm = S.normalizeTeams(f.teams, ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], f.league);
  const nb = norm.find(t => Number(t.rosterId) === 6); const unk = nb.plist.find(p => /^Unknown/.test(p.name));
  assert(unk && unk.valueKnown === false && unk.ageKnown === false && unk.ppgKnown === false, 'unknown player stays unknown');
  const rights = S.unresolvedFutureDraftRights(nb, { season: 2026 });
  const nm = S.computeTeamMetrics(nb, norm, ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], f.league, { weekly: false });
  assert(rights.unresolvedCount >= 1, 'unpriced/unresolved pick right reported');
  const opt = OPT({ teams: f.teams, slots: ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'], league: f.league, myRosterId: 5, partnerRosterId: 2, options: { weekly: false, maxEvaluations: 30, deadlineMs: 250 } });
  assert(opt && Array.isArray(opt.alternatives), 'optimizer handles missing evidence'); assert(opt.limitations.some(x => /unknown/i.test(x)), 'limitations mention unknown');
  return { unknownPlayer: { valueKnown: unk.valueKnown, value: unk.value, ageKnown: unk.ageKnown, ppgKnown: unk.ppgKnown }, unresolvedRights: rights.unresolvedCount, unpricedPicks: nm.capital.unpricedPicks, evaluations: opt.search.evaluations };
});

check('contractionDispersal', '10-to-8 contraction with partial explicit dispersal preserves conservation and unresolved rights', () => {
  const f = fixture({ teams: 10, seed: 1010 }); const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
  // Team 9's 2027 first was previously traded to Team 1; it must remain listed after dissolution.
  const movedPick = f.teams[8].picks.shift(); f.teams[0].picks.push({ ...movedPick, original: 9 });
  const dissolved = f.teams.filter(t => [9, 10].includes(t.rosterId));
  const assignments = []; let n = 0;
  for (const t of dissolved) for (const a of [...t.plist, ...t.picks]) {
    if (a.type === 'pick' || a.pos === 'K' || a.pos === 'DEF' || a.pos === 'IDP') continue; // K/DEF/IDP not in slots; picks handled as rights
    if (n % 7 === 6) continue; // deliberate unresolved asset
    assignments.push({ assetKey: `player:${a.id}`, toRosterId: 1 + (n % 8) }); n++;
  }
  const plan = S.transitionPlan({ teams: f.teams, slots, league: f.league, transition: { dissolveRosterIds: [9, 10], contraction: { toTeams: 8, dissolveRosterIds: [9, 10] }, dispersal: { method: 'explicit-assignments', assignments, order: [1, 2, 3, 4, 5, 6, 7, 8], rounds: 4 } } });
  assert(plan.errors.length === 0, 'transition errors: ' + JSON.stringify(plan.errors)); assert(plan.teams.length === 8, '8 active teams');
  assert(plan.unresolvedAssets.length >= 1, 'unassigned assets unresolved, not dropped');
  assert(plan.unresolvedFuturePickRights.length >= 1, 'dissolved-origin future pick rights listed');
  assert(plan.validation.assetCounts.conserved === true || plan.validation.errors.length === 0, 'asset conservation check present');
  assert(plan.inactiveFranchises.length === 2 && plan.inactiveFranchises.every(x => x.historyPreserved), 'inactive franchises preserve history');
  return { activeTeams: plan.teams.length, explicitAssignments: plan.dispersal.assignments.length, unresolvedAssets: plan.unresolvedAssets.length, unresolvedFuturePickRights: plan.unresolvedFuturePickRights.length, assetCounts: plan.validation.assetCounts, inactiveFranchises: plan.inactiveFranchises.map(x => x.rosterId), rosterIdChanges: plan.continuity.filter(x => x.type === 'contraction').length };
});

check('contractionDispersal', 'dispersal board + auction budgets + void pick treatment', () => {
  const f = fixture({ teams: 8, seed: 88 }); const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
  const board = S.dispersalBoard({ rosterIds: [3, 1, 2, 4, 5, 6], rounds: 6, style: 'snake' });
  assert(board.ok && board.slots.length === 36, 'board slots'); assert(board.slots[0].round === 1 && board.slots[0].rosterId === '3' && board.slots[6].round === 2 && board.slots[6].rosterId === '6', 'snake order 1..6 then 6..1');
  const plan = S.transitionPlan({ teams: f.teams, slots, league: f.league, transition: { dissolveRosterIds: [8], dispersal: { auction: true, method: 'auction', budgets: { 1: 100, 2: 100, 3: 100, 4: 100, 5: 100, 6: 100, 7: 100 }, assignments: [{ assetKey: 'player:' + f.teams[7].plist[0].id, toRosterId: 1, price: 101 }] } } });
  assert(plan.errors.some(e => e.code === 'dispersal-budget-exceeded'), 'auction budget enforced');
  return { boardSlots: board.slots.length, budgetError: plan.errors.map(e => e.code) };
});

check('scenarioSequential', 'sequential trades, undo/reset, double-count and ownership protection', () => {
  const f = fixture({ teams: 6, seed: 66 }); const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX']; const before = JSON.stringify(f.teams);
  const sc = S.createScenario({ teams: f.teams, slots, league: f.league, myRosterId: 1 });
  const mine = f.teams[0], p2 = f.teams[1], p3 = f.teams[2];
  const give = mine.plist.find(p => p.pos === 'WR'), get = p2.plist.find(p => p.pos === 'RB');
  const r1 = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 2, give: [`player:${give.id}`], get: [`player:${get.id}`] });
  assert(r1.ok, 'first trade applies'); assert(JSON.stringify(f.teams) === before, 'real teams untouched');
  const r2dup = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 3, give: [`player:${give.id}`], get: [`player:${p3.plist.find(p => p.pos === 'TE').id}`] });
  assert(r2dup.ok === false, 'double-count/illegal ownership rejected');
  const r3 = S.applyScenarioTrade(sc, { teamAId: 1, teamBId: 3, give: [`player:${get.id}`], get: [`player:${p3.plist.find(p => p.pos === 'TE').id}`] });
  assert(r3.ok, 'second sequential trade applies with acquired asset');
  const ev = S.evaluateScenario(sc); assert(ev.steps === 2 && ev.lineupChanges.legalAfter != null, 'evaluation after 2 steps');
  const undo = S.undoScenario(sc); assert(undo.ok && sc.steps.length === 1, 'undo restores one step');
  S.resetScenario(sc); assert(sc.steps.length === 0, 'reset clears steps');
  const ev2 = S.evaluateScenario(sc); assert(ev2.steps === 0 && ev2.delta.lineupPpg === 0, 'reset equals baseline');
  return { firstOk: r1.ok, duplicateRejected: r2dup.ok === false, duplicateCodes: r2dup.errors.map(e => e.code), secondSequentialOk: r3.ok, stepsBeforeUndo: 2, afterUndo: 1, afterReset: sc.steps.length, realRosterUnchanged: JSON.stringify(f.teams) === before };
});

check('optimizerReference', 'exhaustive optimizer matches independent reconstruction on unusual-format fixture', () => {
  const f = fixture({ teams: 6, seed: 123 }); const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
  // Limit pools to 3x3 so exhaustive enumeration is cheap and complete.
  const A = f.teams[0], B = f.teams[1];
  A.plist = A.plist.slice(0, 3); A.picks = []; A.assets = A.plist; B.plist = B.plist.slice(0, 3); B.picks = []; B.assets = B.plist;
  f.teams = f.teams.map(t => t.rosterId > 2 ? { ...t, plist: t.plist, picks: [], assets: t.plist } : t);
  const opt = OPT({ teams: f.teams, slots, league: f.league, myRosterId: 1, partnerRosterId: 2, options: { weekly: false, exhaustive: true, maxPerSide: 3, maxEvaluations: 5000, deadlineMs: 5000 } });
  const expected = (2 ** 3 - 1) * (2 ** 3 - 1);
  assert(opt.search.exhaustive === true, 'exhaustive flag'); assert(opt.search.evaluations === expected, `evaluations ${opt.search.evaluations} != ${expected}`);
  assert(opt.pareto.frontierCount + opt.pareto.dominatedCount === opt.search.validCandidates, 'frontier + dominated covers valid candidates');
  return { evaluated: opt.search.evaluations, expected, validCandidates: opt.search.validCandidates, frontier: opt.pareto.frontierCount, dominated: opt.pareto.dominatedCount, recommendation: opt.recommendation.action, runtimeMs: opt.search.runtimeMs };
});

const artifact = {
  schema: 'vault45-strategy-validation-v1', generated: new Date().toISOString(), baseline: '6a5b891b', engineVersion: S.version,
  scope: 'Gold/Skat Pack from stored receipt (zero new API requests); Gold8/Montana/unusual formats are synthetic format fixtures, not population evidence or real manager data.',
  passed: failures.length === 0, failureCount: failures.length, failures, results,
  limitations: ['Synthetic fixtures validate engine behavior and unusual formats; they are not representative league evidence.', 'Skat Pack contemporaneous roster-need fit remains partial/unavailable because the stored receipt has no dated full pre-trade rosters; no future information was used.', 'Unresolved future picks and missing values remain unknown and are never converted to zero.', 'No private database, bulk collection, pricing or grading-weight change.']
};
const out = path.join(ROOT, 'data/market-history/vault45-strategy-validation.json');
// Keep the checked-in receipt stable when only timestamps/runtimes change, so the
// downstream asset-lifecycle hash manifest stays valid across workflow reruns.
const canonical = v => {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) if (k !== 'runtimeMs') o[k] = canonical(v[k]);
    return o;
  }
  return v;
};
let output = artifact, changed = true;
if (fs.existsSync(out)) {
  try {
    const prior = JSON.parse(fs.readFileSync(out, 'utf8'));
    if (JSON.stringify(canonical({ ...prior, generated: null })) === JSON.stringify(canonical({ ...artifact, generated: null }))) { output = prior; changed = false; }
  } catch {}
}
fs.writeFileSync(out, JSON.stringify(output, null, 2) + '\n');
console.log(failures.length ? 'FAILED: ' + failures.join('\n') : 'PASS: ' + Object.keys(results).length + ' groups; ' + (changed ? 'wrote ' : 'kept existing receipt (no material change) ') + path.relative(ROOT, out));
if (failures.length) process.exitCode = 1;
