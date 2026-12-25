#!/usr/bin/env node
'use strict';
/* Vault 4.4.1 independent foundation-hardening checks.
   Each section demonstrates a correction independently of the existing suites. */
const assert = require('assert');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const { loadVault } = require('./lib-market.js');
const V = loadVault();
const AL = require(path.join(ROOT, 'asset-lifecycle.js'));

let checks = 0;
function ok(value, msg) { assert.ok(value, msg); checks++; }
function eq(actual, expected, msg) { assert.deepStrictEqual(actual, expected, msg); checks++; }
function close(actual, expected, eps, msg) { assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= eps, (msg || 'close') + ': got ' + actual + ', expected ' + expected); checks++; }
const noBad = (text, label) => {
  ok(!/\bundefined\b/.test(text), label + ' has no undefined');
  ok(!/\bNaN\b/.test(text), label + ' has no NaN');
  ok(!/\[object Object\]/.test(text), label + ' has no [object Object]');
};

/* ---------- 1. Strict shared contracts ---------- */
eq(C.numberOrNull('0x10'), null, 'hex strings are not numbers');
eq(C.numberOrNull('0b10'), null, 'binary strings are not numbers');
eq(C.numberOrNull('0o17'), null, 'octal strings are not numbers');
eq(C.numberOrNull('1_000'), null, 'underscore numeric strings are rejected');
eq(C.numberOrNull('Infinity'), null, 'Infinity string is rejected');
eq(C.numberOrNull('12px'), null, 'unit-suffixed strings are rejected');
eq(C.numberOrNull(''), null); eq(C.numberOrNull('   '), null); eq(C.numberOrNull(null), null); eq(C.numberOrNull(true), null); eq(C.numberOrNull([]), null); eq(C.numberOrNull({}), null); eq(C.numberOrNull(Infinity), null); eq(C.numberOrNull(NaN), null);
ok(Object.is(C.numberOrNull('-0'), 0), '-0 normalizes to valid zero');
eq(C.numberOrNull('0'), 0, 'zero numeric string stays valid zero'); eq(C.numberOrNull(0), 0); eq(C.numberOrNull(' 12.5 '), 12.5); eq(C.numberOrNull('.5'), 0.5); eq(C.numberOrNull('1e3'), 1000);
eq(C.positiveNumber(0), null); eq(C.nonNegativeNumber(0), 0); eq(C.integerOrNull(0), 0); eq(C.integerOrNull('0'), 0); eq(C.positiveInteger(0), null); eq(C.positiveInteger('01'), 1); eq(C.positiveInteger(1.5), null);
eq(C.seasonOrNull('2026'), 2026); eq(C.seasonOrNull(2026.5), null); eq(C.seasonOrNull(1899), null); eq(C.seasonOrNull(2201), null); eq(C.seasonOrNull(0), null);
eq(C.timestampOrNull(1700000000000), 1700000000000); eq(C.timestampOrNull('1700000000000'), 1700000000000);
eq(C.timestampOrNull(1700000000000.5), null, 'fractional timestamp is rejected'); eq(C.timestampOrNull(0), null); eq(C.timestampOrNull(-1), null); eq(C.timestampOrNull(Number.MAX_SAFE_INTEGER + 1), null);
for (const [d, want] of [['2024-02-29', true], ['2025-02-29', false], ['2026-12-31', true], ['2026-1-1', false], ['0000-01-01', false], ['2026-13-01', false], [20260101, false], [' 2026-01-01 ', false]]) eq(C.validIsoDate(d), want, 'ISO date contract ' + d);
eq(C.parsePlayerKey('player:123'), { playerId: '123' }); eq(C.parsePlayerKey('player:abc_1-x.y'), { playerId: 'abc_1-x.y' });
for (const bad of [' player:123', 'player:123 ', 'player:', 'player:a b', 'player:a/b', 'player:a:b', 'PLAYER:123', '123', null]) eq(C.parsePlayerKey(bad), null, 'invalid player key ' + JSON.stringify(bad));
eq(C.parsePickKey('pick:2027-3-8'), { season: 2027, round: 3, originalHandle: '8' });
for (const bad of [' pick:2027-3-8', 'pick:2027-3-8 ', 'pick:1899-1-A', 'pick:2201-1-A', 'pick:2027-0-A', 'pick:2027-01-A', 'pick:2027-1-', 'pick:2027-1-A B', 'pick:2027-1-A/B', 'pick:2027-1-A:B', 'pick:2027-1-<x>', null]) eq(C.parsePickKey(bad), null, 'invalid pick key ' + JSON.stringify(bad));
eq(C.parseAssetKey('player:P1').type, 'player'); eq(C.parseAssetKey('pick:2027-1-A').type, 'pick'); eq(C.parseAssetKey(' pick:2027-1-A'), null);

/* ---------- 2. Dynasty action brief: unknown, gross/net and objective-aware ---------- */
const beforeA = { opt: 100, total: 3000, picksValue: 1000 };
const afterSame = { opt: 100, total: 3000, picksValue: 1000 };
const unknownDelta = {
  before: { A: beforeA }, after: { A: afterSame },
  resA: { dPicks: null, dDepth: 0, dAge: 0, dVorp: 0, mode: 'rebuild' }
};
const unknownBrief = DI.tradeActionBrief(unknownDelta, 'A', { improvement: { level: 'tossup' }, give: [{ type: 'player', value: 1000 }], get: [{ type: 'player', value: 1000 }] });
eq(unknownBrief.retainVsSpend.pickSpent, null, 'unknown picksDelta never becomes zero pickSpent');
eq(unknownBrief.retainVsSpend.picksDelta, null, 'unknown picksDelta stays null in retainVsSpend');
eq(unknownBrief.retainVsSpend.netDraftCapitalKnown, false);
eq(unknownBrief.draftCapital.picksDelta, null); eq(unknownBrief.draftCapital.picksDeltaStatus, 'unknown'); eq(unknownBrief.draftCapital.netChange, null); eq(unknownBrief.draftCapital.netChangeSource, 'unknown'); eq(unknownBrief.draftCapital.grossPricedDifference, 0); eq(unknownBrief.retainVsSpend.netDraftCapitalKnown, false);
eq(unknownBrief.proposed.picksDelta, null, 'proposed picksDelta stays unknown');
ok(/unavailable/i.test(unknownBrief.retainVsSpend.text) && /picksDelta is unknown/i.test(unknownBrief.retainVsSpend.text), 'unknown retain text says unavailable');
ok(!/No net draft capital is spent/i.test(unknownBrief.retainVsSpend.text), 'unknown never claims no net draft capital spent');
noBad(JSON.stringify(unknownBrief), 'unknown action JSON');
const unknownHtml = DI.renderTradeActionComparisonHtml(unknownBrief, { title: 'Unknown' });
noBad(unknownHtml, 'unknown action HTML');
ok(unknownHtml.includes('Gross draft capital spent') && unknownHtml.includes('Gross draft capital received') && unknownHtml.includes('Pick capital change'), 'HTML exposes gross spent, gross received and net change');

const zeroBrief = DI.tradeActionBrief({ ...unknownDelta, resA: { ...unknownDelta.resA, dPicks: 0 } }, 'A', { improvement: { level: 'tossup' }, give: [{ type: 'player', value: 1000 }], get: [{ type: 'player', value: 1000 }] });
eq(zeroBrief.retainVsSpend.pickSpent, 0, 'known zero picksDelta gives valid zero pickSpent');
eq(zeroBrief.draftCapital.picksDeltaStatus, 'known'); eq(zeroBrief.draftCapital.netChange, 0); eq(zeroBrief.draftCapital.netChangeSource, 'analysis-picksDelta');
ok(/Net draft capital spent is zero/i.test(zeroBrief.retainVsSpend.text), 'known zero is labelled zero, not unknown');

const grossDelta = {
  before: { A: beforeA }, after: { A: { opt: 100, total: 4000, picksValue: 1500 } },
  resA: { dPicks: null, dDepth: 0, dAge: 0, dVorp: 0, mode: 'rebuild' }
};
const typedGive = [{ type: 'pick', round: 1, value: 500 }, { type: 'player', value: 1000 }];
const typedGet = [{ type: 'pick', round: 2, value: 300 }, { type: 'pick', round: 1, value: 700 }];
const grossBrief = DI.tradeActionBrief(grossDelta, 'A', { improvement: { level: 'tossup' }, give: typedGive, get: typedGet });
eq(grossBrief.draftCapital.picksDeltaStatus, 'unknown', 'analysis picksDelta stays unknown');
eq(grossBrief.draftCapital.grossSpent.status, 'known'); eq(grossBrief.draftCapital.grossSpent.value, 500); eq(grossBrief.draftCapital.grossSpent.count, 1); eq(grossBrief.draftCapital.grossSpent.pricedCount, 1); eq(grossBrief.draftCapital.grossSpent.unpricedCount, 0);
eq(grossBrief.draftCapital.grossReceived.value, 1000); eq(grossBrief.draftCapital.grossReceived.count, 2);
eq(grossBrief.retainVsSpend.grossDraftCapitalSpent, 500); eq(grossBrief.retainVsSpend.grossDraftCapitalReceived, 1000);
eq(grossBrief.retainVsSpend.pickSpent, null, 'net pickSpent remains unknown when picksDelta is unknown');
eq(grossBrief.retainVsSpend.netDraftCapitalChange, null, 'unknown analysis picksDelta keeps net draft capital unknown'); eq(grossBrief.retainVsSpend.netDraftCapitalSource, 'unknown'); eq(grossBrief.retainVsSpend.netDraftCapitalKnown, false);
eq(grossBrief.draftCapital.netChange, null); eq(grossBrief.draftCapital.grossPricedDifference, 500, 'gross-package difference is a separately labelled diagnostic');
eq(grossBrief.retainVsSpend.grossPricedPackageDifference, 500);
eq(grossBrief.retainVsSpend.firstsSpent, 1); eq(grossBrief.retainVsSpend.firstsReceived, 1);
ok(/gross sent 1 pick, 500 value/i.test(grossBrief.retainVsSpend.text) || /gross sent.*500/i.test(grossBrief.retainVsSpend.text), 'retain text names gross sent');
ok(/gross received 2 picks, 1,000 value/i.test(grossBrief.retainVsSpend.text), 'retain text names gross received');
ok(/not substituted for missing picksDelta/i.test(grossBrief.retainVsSpend.text), 'gross difference is not substituted for unknown net');
ok(/Net draft-capital change is unavailable/i.test(grossBrief.retainVsSpend.text) && !/No net draft capital is spent/i.test(grossBrief.retainVsSpend.text));
eq(grossBrief.decision, 'no-clear-lineup-gain', 'unknown net pick change is not invented as a rebuild gain');

const partialGross = DI.tradeActionBrief(grossDelta, 'A', { improvement: { level: 'tossup' }, give: [{ type: 'pick', round: 1, value: null }], get: typedGet });
eq(partialGross.draftCapital.grossSpent.status, 'partial'); eq(partialGross.draftCapital.grossSpent.value, null); eq(partialGross.draftCapital.grossSpent.count, 1); eq(partialGross.draftCapital.grossSpent.unpricedCount, 1);
eq(partialGross.retainVsSpend.grossDraftCapitalSpent, null); eq(partialGross.draftCapital.grossReceived.value, 1000); eq(partialGross.draftCapital.netChange, null, 'unpriced side keeps net unavailable');
eq(partialGross.retainVsSpend.pickSpent, null); ok(/unpriced/i.test(partialGross.retainVsSpend.text) && /unavailable/i.test(partialGross.retainVsSpend.text), 'unpriced gross disclosed without inventing value');
noBad(JSON.stringify(partialGross), 'partial gross JSON'); noBad(DI.renderTradeActionComparisonHtml(partialGross), 'partial gross HTML');

// Missing prices, projections, depth and objective information.
const missingAll = DI.tradeActionBrief({
  before: { A: {} }, after: { A: {} },
  resA: { dPicks: null, dDepth: null, dAge: null, dVorp: null, mode: null }
}, 'A', { give: [{ type: 'player', value: null }, { type: 'pick', value: NaN, round: 1 }], get: [{ value: '0x10' }] });
eq(missingAll.status, 'ok');
eq(missingAll.decision, 'no-clear-lineup-gain', 'missing projections/objective do not invent a gain or decline');
eq(missingAll.proposed.lineupDelta, null); eq(missingAll.proposed.depthDelta, null); eq(missingAll.costs.netMarketEdge, null); eq(missingAll.mode, null);
eq(missingAll.risk.outgoing.missing, 2); eq(missingAll.risk.outgoing.total, null); eq(missingAll.risk.incoming.missing, 1); eq(missingAll.risk.incoming.total, null);
eq(missingAll.retainVsSpend.pickSpent, null); eq(missingAll.draftCapital.grossReceived.status, 'unavailable'); eq(missingAll.draftCapital.grossSpent.status, 'partial');
ok(missingAll.retainVsSpend.text.includes('picksDelta is unknown') && !/No net draft capital is spent/.test(missingAll.retainVsSpend.text));
ok(missingAll.layers.longTermInvestment.summary.includes('net pick value unavailable'));
ok(missingAll.summary.includes('lineup change unavailable') && missingAll.summary.includes('depth change unavailable'));
noBad(JSON.stringify(missingAll), 'missing all JSON'); noBad(DI.renderTradeActionComparisonHtml(missingAll), 'missing all HTML');
eq(missingAll.alternatives.length, 1, 'unknown net spend does not invent a retain-picks priced alternative');

// Objective-aware ordering: same lineup sacrifice is acceptable in rebuild, declined in contend.
const sacrificeBase = {
  before: { A: beforeA }, after: { A: { opt: 96, total: 2950, picksValue: 1600 } },
  resA: { dPicks: 600, dDepth: -0.5, dAge: 0, dVorp: -1, mode: 'rebuild' }
};
const rebuildLoss = DI.tradeActionBrief(sacrificeBase, 'A', { improvement: { level: 'good' } });
eq(rebuildLoss.decision, 'pursue', 'rebuilding pick gain remains pursue despite immediate lineup loss');
ok(/Rebuilding objective/i.test(rebuildLoss.reason) && /not penalized by itself/i.test(rebuildLoss.reason) && /Rebuilding/.test(rebuildLoss.reason));
const rebuildLossTossup = DI.tradeActionBrief(sacrificeBase, 'A', { improvement: { level: 'tossup' } });
eq(rebuildLossTossup.decision, 'conditional', 'tossup rebuild sacrifice is conditional, not declined');
const rebuildLossBad = DI.tradeActionBrief(sacrificeBase, 'A', { improvement: { level: 'bad' } });
eq(rebuildLossBad.decision, 'decline', 'bad verdict still declines in rebuild');
const contendLoss = DI.tradeActionBrief({ ...sacrificeBase, resA: { ...sacrificeBase.resA, mode: 'contend' } }, 'A', { improvement: { level: 'good' } });
eq(contendLoss.decision, 'decline', 'contender declines the same immediate production sacrifice');
ok(/does not beat the unchanged roster/i.test(contendLoss.reason));
const youthRebuild = DI.tradeActionBrief({
  before: { A: beforeA }, after: { A: { opt: 96, total: 2900, picksValue: 1000 } },
  resA: { dPicks: 0, dDepth: -0.5, dAge: -1.5, dVorp: -1, mode: 'rebuild' }
}, 'A', { improvement: { level: 'tossup' } });
eq(youthRebuild.decision, 'conditional', 'rebuild youth gain is objective-aware even without pick gain');
ok(/years younger/i.test(youthRebuild.reason) && !/does not beat the unchanged roster/i.test(youthRebuild.reason));
const rebuildNoFutureGain = DI.tradeActionBrief({ ...sacrificeBase, resA: { ...sacrificeBase.resA, dPicks: 0, dAge: 0.5, mode: 'rebuild' } }, 'A', { improvement: { level: 'good' } });
eq(rebuildNoFutureGain.decision, 'decline', 'rebuild decline only when no future asset gain justifies sacrifice');
ok(/does not add net pick value or youth/i.test(rebuildNoFutureGain.reason));
const missingObjectiveLoss = DI.tradeActionBrief({ ...sacrificeBase, resA: { ...sacrificeBase.resA, dPicks: 0, mode: null } }, 'A', { improvement: { level: 'tossup' } });
eq(missingObjectiveLoss.decision, 'decline', 'missing objective cannot be assumed rebuild');
ok(/does not beat the unchanged roster/i.test(missingObjectiveLoss.reason));

/* ---------- 3. Asset lifecycle fixtures ---------- */
const DAY = 86400000;
const ASOF = Date.UTC(2026, 11, 31);
const LASTQ = Date.UTC(2026, 11, 28);
const D0 = Date.UTC(2026, 0, 30);
const T = Date.UTC(2026, 1, 1);
function makeQuote(series) {
  return (pid, ms) => {
    const arr = series[pid]; if (!arr) return null;
    let best = null;
    for (const [at, value] of arr) if (at <= ms && (!best || at >= best.at)) best = { at, value };
    return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
  };
}
function makePickQuote(series) {
  return (season, round, original, ms) => {
    if (Number(season) !== 2027 || Number(round) !== 1 || String(original) !== 'A') return null;
    let best = null; for (const [at, value] of series) if (at <= ms && (!best || at >= best.at)) best = { at, value };
    return best ? { value: best.value, at: best.at, date: new Date(best.at).toISOString().slice(0, 10) } : null;
  };
}
function baseSeason(year, owners, finalRosters, transactions, selections, drafts, evidence) {
  return {
    leagueId: 'LF441', season: year, owners, finalRosters, transactions,
    drafts: drafts || [], selections: selections || [],
    evidence: evidence || { season: year, through: 0, playoffThrough: 0, matchups: new Map(), missingWeeks: [], settings: { start_week: 1 }, rosterByOwner: new Map(Object.values(owners).map(o => [o.primary, o.localRosterId])) },
    settings: { start_week: 1 }, slots: ['QB', 'RB', 'WR', 'TE'], draftRounds: 1
  };
}
function pickFixture({ freshTradeQuote, quoteFreshnessDays = 10 } = {}) {
  const info = {
    P1: { id: 'P1', name: 'Pick Fixture QB', position: 'QB', fantasyPos: V.fantasyPos('QB', 'Pick Fixture QB'), yearsExp: 1 },
    P2: { id: 'P2', name: 'Pick Fixture RB', position: 'RB', fantasyPos: V.fantasyPos('RB', 'Pick Fixture RB'), yearsExp: 1 }
  };
  const p2 = [[D0, 50], ...(freshTradeQuote ? [[T, 60]] : []), [LASTQ, 70]];
  const series = { P1: [[D0, 100], [T, 120], [LASTQ, 150]], P2: p2 };
  const selections = [
    { season: 2026, leagueId: 'LF441', draftId: 'LD441', draftKind: 'startup', round: 1, slot: 1, overall: 1, originalHandle: 'A', selectingHandle: 'A', playerId: 'P1', playerName: info.P1.name, position: 'QB', yearsExp: 1, at: D0, pickedAt: D0, atBasis: 'pick timestamp', draftStart: D0 - 1000, draftLastPicked: D0 },
    { season: 2026, leagueId: 'LF441', draftId: 'LD441', draftKind: 'startup', round: 1, slot: 2, overall: 2, originalHandle: 'B', selectingHandle: 'B', playerId: 'P2', playerName: info.P2.name, position: 'RB', yearsExp: 1, at: D0, pickedAt: D0, atBasis: 'pick timestamp', draftStart: D0 - 1000, draftLastPicked: D0 }
  ];
  const trade = {
    transactionId: 'TRPICK1', type: 'trade', status: 'complete', at: T, rosterIds: ['A', 'B'], rosterCount: 2, multiTeam: false,
    adds: [{ playerId: 'P2', toHandle: 'A', fromHandle: 'B' }], drops: [{ playerId: 'P2', fromHandle: 'B' }],
    draftPicks: [{ season: 2027, round: 1, originalHandle: 'A', previousOwnerHandle: 'A', ownerHandle: 'B', key: 'pick:2027-1-A', slot: { round: 1, tier: 'Mid', rank: 2, basis: 'test slot' } }],
    waiverBudget: 0, uncertain: false
  };
  const owners = {
    A: { primary: 'MA', coOwners: [], year: 2026, localRosterId: 1, teamName: 'A' },
    B: { primary: 'MB', coOwners: [], year: 2026, localRosterId: 2, teamName: 'B' }
  };
  const finalRosters = { A: ['P1', 'P2'], B: [] };
  const lc = {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: 'L-F441', leagueName: 'Foundation 4.4.1 Pick Fixture', currentSeason: 2026, isSF: false, teamCount: 2, draftRounds: 1,
    builtAt: ASOF, settings: { draft_rounds: 1 }, scoringSettings: {}, slots: ['QB', 'RB', 'WR', 'TE'],
    seasons: [baseSeason(2026, owners, finalRosters, [trade], selections, [{ draftId: 'LD441', kind: 'startup', season: 2026, startTime: D0 - 1000, lastPicked: D0 }])],
    drafts: [{ draftId: 'LD441', kind: 'startup', season: 2026, startTime: D0 - 1000, lastPicked: D0 }], selections, excludedDrafts: [], ambiguousDraftKeys: [],
    currentPicks: [{ assetKey: 'pick:2027-1-A', season: 2027, round: 1, originalHandle: 'A', ownerHandle: 'B', value: 300 }],
    currentTeams: [{ handle: 'A', rosterId: 1, teamName: 'A', rosterPlayers: finalRosters.A }, { handle: 'B', rosterId: 2, teamName: 'B', rosterPlayers: finalRosters.B }],
    franchiseNames: { A: 'A', B: 'B' }, playerInfo: info, replacementLevels: { QB: 10, RB: 8, WR: 6, TE: 4 },
    pricingMeta: { quoteFreshnessDays, source: 'synthetic dated quotes' },
    playerQuote: makeQuote(series), pickQuote: makePickQuote([[T, 200], [LASTQ, 300]])
  };
  return { lifecycle: lc, allGraded: [], managerPortfolio: new Map(), managerPlayoffPortfolio: new Map(), seasonMetricsByFranchise: new Map() };
}
function spellOf(model, assetKey, predicate) {
  const items = model.assets[assetKey]?.spells || [];
  for (const item of items) {
    const id = typeof item === 'string' ? item : item?.spellId;
    const sp = (id ? AL.getSpellById(model, id) : null) || (typeof item === 'object' ? item : null);
    if (sp && predicate(sp)) return sp;
  }
  return null;
}

// 3a. Original-own-pick first-observed baseline is verified observed-period only.
const pickModel = AL.buildLifecycle(pickFixture({ freshTradeQuote: true }), { vault: V, asOf: ASOF });
const p2A = spellOf(pickModel, 'player:P2', s => s.owner === 'A');
ok(p2A, 'P2 acquired spell exists for A');
const pickCompA = AL.investmentComponentForSpell(pickModel, p2A.spellId);
ok(pickCompA, 'pick fixture component exists');
eq(pickCompA.verified, true, 'observed-period component with dated marks is verified for accounting');
eq(pickCompA.returnScope, 'observed-period'); eq(pickCompA.openingComplete, false); eq(pickCompA.lifetimeComplete, false);
eq(pickCompA.completeness, 'verified-observed-period');
eq(pickCompA.roots.length, 1); eq(pickCompA.roots[0].isOpeningOwnPick, true); eq(pickCompA.roots[0].openingObserved, false);
eq(pickCompA.roots[0].openingBasis, 'first-observed-post-acquisition-pick-value'); eq(pickCompA.roots[0].openingValue, 200); eq(pickCompA.roots[0].observedFrom, '2026-02-01');
eq(pickCompA.originalCapitalIntroduced, 200); eq(pickCompA.additionalCapitalIntroduced, 0); eq(pickCompA.totalCapitalIntroduced, 200);
close(pickCompA.holdingPeriodAppreciation, 10, 0.01, 'holding observed after first dated pick baseline'); close(pickCompA.tradeExecutionGainsLosses, -140, 0.01, 'common-date trade execution'); close(pickCompA.currentDescendantValue, 70, 0.01);
close(pickCompA.reconciliation.computedEndingValue, 70, 0.01); close(pickCompA.reconciliation.residual, 0, 0.01); ok(pickCompA.reconciliation.reconciled && pickCompA.reconciliation.complete, 'observed-period identity still reconciles');
eq(pickCompA.lifetimeNominalReturn, null, 'complete lifetime return withheld'); eq(pickCompA.lifetimeFlowReturn, null); eq(pickCompA.lifetimeNominalReturnPct, null, 'complete lifetime pct withheld');
close(pickCompA.observedPeriodNominalReturn, -130, 0.01); close(pickCompA.observedPeriodFlowReturn, -130, 0.01); close(pickCompA.observedPeriodReturnPct, -65, 0.0001);
eq(pickCompA.returns.scope, 'observed-period'); eq(pickCompA.returns.lifetimeNominalReturn, null); eq(pickCompA.returns.observedPeriodNominalReturn, -130);
const tradeEventA = pickCompA.intermediateTransactions.find(e => e.kind === 'trade');
ok(tradeEventA && tradeEventA.executionObservationDate === '2026-02-01' && tradeEventA.observationDates.length === 1 && tradeEventA.observationDates[0] === '2026-02-01', 'trade execution records common observation date');
ok(tradeEventA.sent.every(x => x.observationDate === '2026-02-01') && tradeEventA.received.every(x => x.observationDate === '2026-02-01'), 'each trade leg carries its observation date');
close(tradeEventA.tradeExecutionGain, -140, 0.01);

// Manager aggregate: one complete-lifetime component (P1) plus one observed-only component (pick/P2).
const mgrA = pickModel.franchises.A.investmentLedger;
eq(mgrA.verified.componentCount, 2, 'A has P1 and pick/P2 verified components');
eq(mgrA.verified.observedPeriodOnlyComponentCount, 1); eq(mgrA.verified.lifetimeCompleteComponentCount, 1); eq(mgrA.verified.returnScope, 'mixed-observed-period');
eq(mgrA.verified.lifetimeNominalReturn.value, null, 'mixed population withholds complete lifetime return'); eq(mgrA.verified.lifetimeNominalReturn.reportedValue, 50);
eq(mgrA.verified.lifetimeNominalReturnPct, null, 'lifetime percentage withheld for unmatched mixed population');
eq(mgrA.verified.lifetimePctPopulation.matchedComponents, 1); eq(mgrA.verified.lifetimePctPopulation.unmatchedComponents, 1);
close(mgrA.verified.observedPeriodNominalReturn.value, -80, 0.01); close(mgrA.verified.observedPeriodReturnPct, -26.6667, 0.001, 'observed return pct uses matched population: -80 / 300');
eq(mgrA.verified.observedPeriodPctPopulation.matchedComponents, 2); eq(mgrA.verified.observedPeriodPctPopulation.unmatchedComponents, 0);
eq(mgrA.verified.reconciliation.lifetimeComplete, false, 'verified layer is not complete-lifetime');
eq(pickModel.coverage.investmentLedger.verifiedObservedPeriodOnlyComponents, 1); eq(pickModel.coverage.investmentLedger.verifiedCompleteLifetimeComponents, 2, 'A P1 and B packed-pick components are complete lifetime');
ok(pickModel.coverage.investmentLedger.rootsWithFirstObservedOpeningOnly >= 1);
const pickHtmlMgr = AL.renderManagerLifecycleHtml(pickModel, 'A');
ok(pickHtmlMgr.includes('Investment ledger · verified accounting · observed period') && pickHtmlMgr.includes('Net observed-period nominal return') && pickHtmlMgr.includes('Net lifetime nominal return') && pickHtmlMgr.includes('— · withheld') && pickHtmlMgr.includes('observed-period only'), 'manager HTML distinguishes observed-period and withheld lifetime');
ok(!pickHtmlMgr.includes('zero pre-observation holding appreciation'), 'HTML no longer claims unobserved pre-baseline appreciation');
noBad(pickHtmlMgr, 'pick manager HTML');
const pickHtmlIns = AL.renderInspectorHtml(pickModel, p2A.spellId);
ok(pickHtmlIns.includes('Observed-period investment summary · verified') && pickHtmlIns.includes('Return scope: observed period from 2026-02-01') && pickHtmlIns.includes('complete-lifetime return and percentage are withheld') && pickHtmlIns.includes('— · withheld'), 'component inspector distinguishes observed period and withheld lifetime');
ok(!pickHtmlIns.includes('Complete lifetime investment summary'), 'observed component is not labelled complete lifetime');
noBad(pickHtmlIns, 'pick inspector HTML');

// 3b. Trade execution with individually dated marks is rejected, not silently matched.
const staleModel = AL.buildLifecycle(pickFixture({ freshTradeQuote: false }), { vault: V, asOf: ASOF });
const p2AStale = spellOf(staleModel, 'player:P2', s => s.owner === 'A');
const staleComp = AL.investmentComponentForSpell(staleModel, p2AStale.spellId);
eq(staleComp.verified, false, 'differently dated trade marks keep component approximate');
eq(staleComp.returnScope, 'observed-period');
ok(staleComp.issueCounts['trade-execution-observation-date-mismatch'] >= 1, 'date mismatch is an explicit issue');
eq(staleComp.tradeExecutionGainsLosses, null, 'trade execution gain withheld on date mismatch');
eq(staleComp.lifetimeNominalReturn, null); eq(staleComp.observedPeriodNominalReturn, null); eq(staleComp.observedPeriodReturnPct, null);
eq(staleComp.reconciliation.reconciled, false); eq(staleComp.originalCapitalIntroduced, 200); close(staleComp.currentDescendantValue, 70, 0.01);
eq(staleComp.tradeExecutionGainsLosses, null, 'no fabricated execution gain from mismatched dates');
const staleTrade = staleComp.intermediateTransactions.find(e => e.kind === 'trade');
ok(staleTrade && staleTrade.tradeExecutionGain === null && staleTrade.executionObservationDate === null, 'trade event withholds execution gain and common date');
ok(staleTrade.observationDates.length === 2 && staleTrade.observationDates.includes('2026-01-30') && staleTrade.observationDates.includes('2026-02-01'), 'trade event exposes the two distinct mark dates');
const staleMgr = staleModel.franchises.A.investmentLedger;
ok(staleMgr.approximate.componentIds.includes(staleComp.componentId), 'date-mismatched component moves to approximate segment');
ok(!staleMgr.verified.componentIds.includes(staleComp.componentId), 'date-mismatched component excluded from verified segment');
// P1 alone remains verified complete-lifetime, so its pct is -? P1 root 100, terminal 150 = +50 (50%).
close(staleMgr.verified.lifetimeNominalReturnPct, 50, 0.001, 'verified segment contains only the fully dated P1 component');
eq(staleMgr.verified.observedPeriodOnlyComponentCount, 0);

// 3c. Tenure attribution, residual and ownership conservation on a two-season fixture.
function tenureFixture() {
  const H = Date.UTC(2025, 5, 1), LQ = LASTQ;
  const info = { P1: { id: 'P1', name: 'Tenure WR', position: 'WR', fantasyPos: V.fantasyPos('WR', 'Tenure WR'), yearsExp: 1 } };
  const owners25 = { A: { primary: 'M1', coOwners: [], year: 2025, localRosterId: 1, teamName: 'A' }, B: { primary: 'MB', coOwners: [], year: 2025, localRosterId: 2, teamName: 'B' } };
  const owners26 = { ...owners25, A: { ...owners25.A, primary: 'M2', year: 2026 } };
  const addP1 = { transactionId: 'TEN1', type: 'free_agent', status: 'complete', at: H, rosterIds: ['A'], rosterCount: 1, multiTeam: false, adds: [{ playerId: 'P1', toHandle: 'A', fromHandle: null }], drops: [], draftPicks: [], waiverBudget: 0, uncertain: false };
  const final = { A: ['P1'], B: [] };
  const lc = {
    schema: 'vault-asset-lifecycle-input-v1', leagueId: 'L-TEN441', leagueName: 'Tenure Fixture', currentSeason: 2026, isSF: false, teamCount: 2, draftRounds: 1,
    builtAt: ASOF, settings: { draft_rounds: 1 }, scoringSettings: {}, slots: ['QB', 'RB', 'WR', 'TE'],
    seasons: [baseSeason(2025, owners25, final, [addP1], [], []), baseSeason(2026, owners26, final, [], [], [])],
    drafts: [], selections: [], excludedDrafts: [], ambiguousDraftKeys: [], currentPicks: [],
    currentTeams: [{ handle: 'A', rosterId: 1, teamName: 'A', rosterPlayers: final.A }, { handle: 'B', rosterId: 2, teamName: 'B', rosterPlayers: final.B }],
    franchiseNames: { A: 'A', B: 'B' }, playerInfo: info, replacementLevels: { QB: 0, RB: 0, WR: 0, TE: 0 },
    pricingMeta: { quoteFreshnessDays: 10, source: 'synthetic dated quotes' },
    playerQuote: makeQuote({ P1: [[H, 100], [LQ, 150]] }), pickQuote: () => null
  };
  return { lifecycle: lc, allGraded: [], managerPortfolio: new Map(), managerPlayoffPortfolio: new Map(), seasonMetricsByFranchise: new Map() };
}
const tenModel = AL.buildLifecycle(tenureFixture(), { vault: V, asOf: ASOF });
const tenSpell = spellOf(tenModel, 'player:P1', s => s.owner === 'A');
eq(tenSpell.acquisitionManagerId, 'M1', '2025 acquisition attributed to the 2025 manager');
eq(tenSpell.managerCategory, 'inherited', 'prior-manager acquisition is inherited by current manager');
const tenComp = AL.investmentComponentForSpell(tenModel, tenSpell.spellId);
eq(tenComp.verified, true); eq(tenComp.returnScope, 'complete-lifetime'); eq(tenComp.openingComplete, true);
eq(tenComp.originalCapitalIntroduced, 100); close(tenComp.holdingPeriodAppreciation, 50, 0.01); close(tenComp.currentDescendantValue, 150, 0.01);
close(tenComp.reconciliation.residual, 0, 0.01); ok(tenComp.reconciliation.reconciled && tenComp.reconciliation.complete);
close(tenComp.lifetimeNominalReturn, 50, 0.01); close(tenComp.lifetimeNominalReturnPct, 50, 0.001);
const tenA = tenModel.franchises.A;
eq(tenA.currentManagerId, 'M2'); eq(tenA.tenureStartSeason, 2026); eq(tenA.currentManagerInvestments.spellsCount, 0, 'prior-manager acquisition is not attributed to current manager');
eq(tenA.inherited.openCount, 1); close(tenA.inherited.openValue, 150, 0.01);
// Ownership conservation: every spell and root appears once; verified residual reconciles.
const tenLedger = AL.investmentLedgerFor(tenModel);
const allSpellIds = tenLedger.components.flatMap(c => c.spellIds), allRootIds = tenLedger.components.flatMap(c => c.roots.map(r => r.spellId));
eq(new Set(allSpellIds).size, allSpellIds.length, 'each ownership spell conserved in one component');
eq(new Set(allRootIds).size, allRootIds.length, 'each capital root conserved once');
eq(tenLedger.components.length, 1); eq(tenLedger.components[0].rootCount, 1);
const tenBad = AL.buildLifecycle(tenureFixture(), { vault: V, asOf: ASOF });
const tenSpell2 = spellOf(tenBad, 'player:P1', s => s.owner === 'A');
eq(tenBad.__spells.size, 1, 'cache-independent rebuild keeps spell count');
ok(tenSpell2.spellId !== tenSpell.spellId || tenBad !== tenModel, 'separate model instance');

console.log('Vault 4.4.1 foundation checks passed (' + checks + ' assertions)');
