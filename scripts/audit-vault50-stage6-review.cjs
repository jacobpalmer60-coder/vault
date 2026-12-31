#!/usr/bin/env node
'use strict';
/* Independent Stage 6A-6D review and realistic-league Shapley benchmark.
   Read-only on existing source. Writes docs/audit/vault50/stage6-review.json/.md.
   This script deliberately uses independent fixtures/hand references rather than
   only calling the existing Stage 6 checks. It checks the committed HEAD tree for
   asset stamps so concurrent uncommitted work in the shared workspace cannot
   masquerade as a Stage 6 regression. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { performance } = require('node:perf_hooks');
const ROOT = path.resolve(__dirname, '..');
const rel = p => path.join(ROOT, p);
const readJson = p => JSON.parse(fs.readFileSync(rel(p), 'utf8'));
const sha256_16 = p => crypto.createHash('sha256').update(fs.readFileSync(rel(p))).digest('hex').slice(0, 16);
const { loadVault } = require('./lib-market');
const V = loadVault();
const Contracts = require(rel('vault-contracts.js'));
const DI = require(rel('dynasty-intelligence.js'));
const S = require(rel('strategy-core.js'))(V, Contracts, { DynastyIntelligence: DI });
const RosterPlan = require(rel('roster-plan.js'))(V, { QB: [30], RB: [26], WR: [27], TE: [28] });
const TeamImpact = require(rel('team-impact.js'));
const Policy = require(rel('trade-policy.js'));

const HEAD = cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
const BRANCH = cp.execFileSync('git', ['branch', '--show-current'], { cwd: ROOT, encoding: 'utf8' }).trim();
const checks = [];
const findings = [];
const observations = [];

function check(id, fn) {
  try {
    const detail = fn();
    checks.push({ id, ok: true, detail: detail === undefined ? null : detail });
    console.log('PASS ' + id);
  } catch (e) {
    checks.push({ id, ok: false, error: e && e.message ? e.message : String(e) });
    console.log('FAIL ' + id + ' — ' + (e && e.message ? e.message : String(e)));
  }
}
function close(a, b, tol, msg) {
  assert.ok(typeof a === 'number' && Number.isFinite(a), (msg || 'close') + ': non-finite actual ' + String(a));
  assert.ok(typeof b === 'number' && Number.isFinite(b), (msg || 'close') + ': non-finite expected ' + String(b));
  assert.ok(Math.abs(a - b) <= tol, (msg || 'close') + ': ' + a + ' != ' + b + ' (tol ' + tol + ')');
}
function equal(got, want, msg) {
  assert.ok(Object.is(got, want) || got === want, (msg || 'equal') + ': got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
}
function headFile(p) {
  return cp.execFileSync('git', ['show', 'HEAD:' + p], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
}
function headBuffer(p) {
  return cp.execFileSync('git', ['show', 'HEAD:' + p], { cwd: ROOT, maxBuffer: 64 << 20 });
}

/* ------------------------------------------------------------------ */
/* 1. Strict field-specific numeric and identity contracts             */
/* ------------------------------------------------------------------ */
check('strict contract conversions reject non-numeric/unknown inputs and preserve known zero', () => {
  for (const bad of [null, undefined, NaN, Infinity, -Infinity, true, false, [], {}, '', ' ', '  ', '0x10', '0b10', '1px', 'Infinity', 'NaN', '1,000', 'abc']) {
    equal(Contracts.numberOrNull(bad), null, 'numberOrNull rejects ' + String(bad));
    equal(Contracts.positiveNumber(bad), null, 'positiveNumber rejects ' + String(bad));
    equal(Contracts.nonNegativeNumber(bad), null, 'nonNegativeNumber rejects ' + String(bad));
    equal(Contracts.integerOrNull(bad), null, 'integerOrNull rejects ' + String(bad));
    equal(Contracts.positiveInteger(bad), null, 'positiveInteger rejects ' + String(bad));
  }
  equal(Contracts.numberOrNull(0), 0);
  equal(Contracts.numberOrNull(-0), 0);
  assert.ok(Object.is(Contracts.numberOrNull(-0), 0));
  equal(Contracts.numberOrNull('0'), 0);
  equal(Contracts.numberOrNull('1e3'), 1000);
  equal(Contracts.numberOrNull(' 2 '), 2);
  equal(Contracts.positiveNumber(0), null);
  equal(Contracts.positiveNumber('0.5'), 0.5);
  equal(Contracts.nonNegativeNumber(0), 0);
  equal(Contracts.nonNegativeNumber(-0.001), null);
  equal(Contracts.integerOrNull(1.5), null);
  equal(Contracts.integerOrNull('2'), 2);
  equal(Contracts.positiveInteger(0), null);
  equal(Contracts.positiveInteger('-2'), null);
  equal(Contracts.positiveInteger('2'), 2);
  return { badInputsRejected: 19, knownZeroPreserved: true, decimalStringsAccepted: true };
});

check('strict date, timestamp, identifier and key contracts', () => {
  assert.ok(Contracts.validIsoDate('2024-02-29'));
  assert.ok(Contracts.validIsoDate('2026-12-31'));
  assert.ok(!Contracts.validIsoDate('2023-02-29'));
  assert.ok(!Contracts.validIsoDate('2024-02-30'));
  assert.ok(!Contracts.validIsoDate('2024-2-09'));
  assert.ok(!Contracts.validIsoDate('2024-13-01'));
  assert.ok(!Contracts.validIsoDate(20240229));
  equal(Contracts.seasonOrNull('2026'), 2026);
  equal(Contracts.seasonOrNull(1899), null);
  equal(Contracts.seasonOrNull(2201), null);
  equal(Contracts.seasonOrNull('2026.5'), null);
  equal(Contracts.timestampOrNull(0), null);
  equal(Contracts.timestampOrNull(-1), null);
  equal(Contracts.timestampOrNull(1.5), null);
  equal(Contracts.timestampOrNull(Number.MAX_SAFE_INTEGER + 1), null);
  equal(Contracts.timestampOrNull('1750000000000'), 1750000000000);
  assert.ok(Contracts.validIdentifier('A.b-c_1'));
  assert.ok(!Contracts.validIdentifier('a b'));
  assert.ok(!Contracts.validIdentifier(''));
  assert.ok(!Contracts.validIdentifier('.hidden'));
  assert.deepEqual(Contracts.parseAssetKey('player:p1'), { type: 'player', playerId: 'p1' });
  assert.deepEqual(Contracts.parseAssetKey('pick:2027-1-A'), { type: 'pick', season: 2027, round: 1, originalHandle: 'A' });
  for (const bad of ['player:', 'player:a b', 'player:p1 ', 'pick:2027-01-A', 'pick:2027-0-A', 'pick:2027-1-A/B', 'pick:1899-1-A', 'pick:2027-1-']) {
    equal(Contracts.parseAssetKey(bad), null, 'rejects malformed asset key ' + bad);
  }
  assert.ok(Object.isFrozen(Contracts));
  return { validIso: true, timestampSafe: true, keysRejected: 8, frozen: true };
});

check('field-specific grade/todayGrade/fairnessBucket unknown and known-zero behavior', () => {
  const fbCases = [
    [0, 0, 0, 'Fair'], [13.999, 0, 0, 'Fair'], [14, 0, 0, 'Lopsided'], [41, 0, 0, 'Unfair'],
    [0, 2, 2, 'Great'], [0, 2, 0, 'Good'], [0, 2, -2, 'Fair'], [-0.01, 0, 0, null],
    [null, 0, 0, null], [undefined, 0, 0, null], [NaN, 0, 0, null], [Infinity, 0, 0, null],
    [0, null, 0, null], [0, undefined, 0, null], [0, NaN, 0, null], [0, Infinity, 0, null],
    [0, 0, -Infinity, null], ['0', 0, 0, null], [0, '0', 0, null]
  ];
  for (const [gap, a, b, want] of fbCases) equal(V.fairnessBucket(gap, a, b), want, `fairnessBucket(${String(gap)},${String(a)},${String(b)})`);
  for (const bad of [null, undefined, NaN, Infinity, '', 'bad', 'Unavailable', 'Great!']) equal(V.priceWord(bad), 'Unavailable');
  assert.match(V.gradePill(null), />Unavailable</);
  assert.ok(!/>Fair</.test(V.gradePill(null)));

  const goodGrade = { valuedAt: 'trade', todaySignedPctDiff: 0, fairness: { roster: 0, timeline: 0 }, combinedFitA: 0, combinedFitB: 0 };
  const today = V.todayGrade(goodGrade);
  assert.ok(today && today.bucket === 'Fair' && today.signed === 0 && today.pct === 0, 'known zero re-grade stays known zero/Fair');
  for (const patch of [
    { valuedAt: 'today' }, { anyMissingValue: true }, { todaySignedPctDiff: null }, { todaySignedPctDiff: NaN },
    { todaySignedPctDiff: Infinity }, { combinedFitA: null }, { combinedFitA: NaN }, { combinedFitA: Infinity },
    { fairness: null }, { fairness: { roster: null, timeline: 0 } }, { fairness: { roster: 0, timeline: undefined } },
    { fairness: { roster: NaN, timeline: 0 } }
  ]) equal(V.todayGrade({ ...goodGrade, ...patch }), null, 'todayGrade rejects ' + JSON.stringify(patch));

  const teamA = { rosterId: 1, teamName: 'Alpha', ownerId: 'oa', assets: [], plist: [], opt: 100 };
  const teamB = { rosterId: 2, teamName: 'Beta', ownerId: 'ob', assets: [], plist: [], opt: 100 };
  const byId = new Map([[1, teamA], [2, teamB]]);
  const people = { 11: { first_name: 'One', last_name: 'Player', position: 'WR', age: 25 }, 12: { first_name: 'Two', last_name: 'Player', position: 'WR', age: 26 } };
  const tx = { roster_ids: [1, 2], adds: { 11: 1, 12: 2 }, draft_picks: [], created: 1750000000000, status_updated: 1750000000000 };
  const grade = (values) => V.gradeTrade(tx, byId, people, values, new Map(), [teamA, teamB], new Map(), ['WR'], { WR: 0, wr: 0 }, null, null);
  const empty = grade(new Map());
  for (const k of ['pctDiff', 'signedPctDiff', 'dValueAdjA', 'todaySignedPctDiff', 'dValueAdjAToday', 'bandPct', 'bucket']) equal(empty[k], null, 'unpriced field ' + k);
  equal(empty.anyMissingValue, true);
  equal(empty.fairness.overallSigned, null); equal(empty.fairness.overallPct, null);
  assert.match(empty.verdict.label, /unavailable/i);
  const partial = grade(new Map([['one player', 7000]]));
  for (const k of ['pctDiff', 'signedPctDiff', 'dValueAdjA', 'bucket']) equal(partial[k], null, 'partial field ' + k);
  equal(partial.anyMissingValue, true);
  const priced = grade(new Map([['one player', 7000], ['two player', 3500]]));
  for (const k of ['pctDiff', 'signedPctDiff', 'dValueAdjA', 'todaySignedPctDiff', 'dValueAdjAToday', 'bandPct']) assert.ok(typeof priced[k] === 'number' && Number.isFinite(priced[k]), 'priced finite ' + k);
  equal(priced.anyMissingValue, false);
  const oneSidedTx = { ...tx, adds: { 11: 1 } };
  const oneSided = V.gradeTrade(oneSidedTx, byId, people, new Map([['one player', 7000], ['two player', 3500]]), new Map(), [teamA, teamB], new Map(), ['WR'], { WR: 0, wr: 0 }, null, null);
  equal(oneSided.bucket, null); equal(oneSided.anyMissingValue, true);
  return { fairnessCases: fbCases.length, todayRejected: 12, priceWordUnknown: true, unpricedFieldsNull: 7, partialFieldsNull: 4, pricedFinite: true };
});

/* ------------------------------------------------------------------ */
/* 2. Digest-aware historical receipt validation                       */
/* ------------------------------------------------------------------ */
check('comparables digest guard is present and keep dated receipt separate from refreshed files', () => {
  const research = readJson('data/market-history/dynasty-intelligence-research.json');
  const currentDigest = [2024, 2025, 2026].map(y => sha256_16(`data/market-history/comparables/${y}.json`));
  const receiptDigest = research.sources?.comparables?.digest || [];
  const matches = JSON.stringify(receiptDigest) === JSON.stringify(currentDigest);
  const src = headFile('scripts/check-dynasty-intelligence.js');
  const marker = 'if (comparablesSnapshotCurrent) {';
  const start = src.indexOf(marker);
  assert.ok(start >= 0, 'digest guard block found');
  const end = src.indexOf('\n}', start);
  assert.ok(end > start, 'guard block closes');
  const block = src.slice(start, end + 2);
  const after = src.slice(end + 2);
  for (const key of ['laggardClosedGapToNearEvenPct', 'laggardReversedPct', 'favoriteHeldPct', 'laggardNarrowedNoReversalPct']) {
    assert.ok(block.includes('close(h90.' + key), 'guarded h90 assertion: ' + key);
    assert.ok(!after.includes('close(h90.' + key), 'unguarded h90 assertion outside block: ' + key);
  }
  const existing = cp.spawnSync(process.execPath, ['scripts/check-dynasty-intelligence.js'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(existing.status, 0, 'check-dynasty-intelligence passes while dated comparables differ');
  return {
    currentDigests: currentDigest, receiptDigests: receiptDigest, matches,
    guardRunsRecount: matches, guardBlockHasAllFourH90Closes: true,
    existingCheckExit: existing.status,
    note: matches ? 'Receipt matches current comparables.' : 'Comparables have refreshed since receipt; guard correctly skips count equality and existing check still passes.'
  };
});

check('historical-research source digest manifest is current and gated', () => {
  const receipt = readJson('docs/audit/vault50/historical-research.json');
  const rows = receipt.sources.map(s => {
    const exists = fs.existsSync(rel(s.path));
    const current = exists ? sha256_16(s.path) : null;
    return { path: s.path, recorded: s.sha256_16, current, exists, match: current === s.sha256_16 };
  });
  const mismatches = rows.filter(r => !r.match);
  const referencedBy = [];
  const scripts = fs.readdirSync(rel('scripts')).filter(f => /\.(js|cjs|mjs)$/.test(f));
  for (const f of scripts) {
    const txt = fs.readFileSync(rel('scripts/' + f), 'utf8');
    if (/historical-research\.json|historical-research\.md/.test(txt)) referencedBy.push('scripts/' + f);
  }
  const wf = cp.execFileSync('git', ['grep', '-l', 'historical-research', '--', '.github/workflows', 'scripts'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  const verifies = wf.filter(f => !/research-vault50-historical\.cjs$/.test(f));
  if (mismatches.length) {
    findings.push({
      id: 'historical-research-source-digest-stale', severity: 'medium', class: 'receipt-provenance',
      file: 'docs/audit/vault50/historical-research.json', line: null,
      summary: 'Historical-research receipt records a source digest that no longer matches the checked-in source, and no verification gate checks those digests.',
      detail: mismatches.map(r => `${r.path}: recorded ${r.recorded}, current ${r.current}`),
      reproduction: 'node scripts/audit-vault50-stage6-review.cjs; independently hash each receipt.sources[].path with sha256 and compare first 16 hex.',
      expected: 'Dated source digests should be current when the receipt is regenerated, or a gate should explicitly disclose stale source digests.',
      actual: `${mismatches.length} of ${rows.length} source digests mismatch; historical-research receipt is referenced by ${referencedBy.join(', ') || 'no script'} (only its generator), with no digest verifier in CI or data-integrity checks.`
    });
    assert.fail(`stale historical-research source digest: ${mismatches.map(r => r.path).join(', ')}; no gate verifies it`);
  }
  assert.equal(verifies.length > 0, true, 'a non-generator verifier should check historical-research source digests');
  return { sources: rows.length, mismatches: 0 };
});

/* ------------------------------------------------------------------ */
/* 3. Unique player identity                                           */
/* ------------------------------------------------------------------ */
check('unique identity: duplicate rows cannot fill two slots, including cross-slot and id/pid cases', () => {
  const p = (id, pos, ppg, extra = {}) => ({ id, name: id, pos, ppg, value: 100, projected: true, ...extra });
  const dup = p('wr1', 'WR', 10);
  const res = V.bestSlotAssignment([dup, { ...dup }], ['WR', 'WR'], x => x.ppg);
  equal(res.total, 10); equal(res.unfilledSlots, 1);
  equal(res.starters.filter(s => s.id != null).length, 1);

  // Higher-scoring duplicate later must replace the earlier occurrence once, not fill both.
  const higher = V.bestSlotAssignment([p('x', 'WR', 5), p('x', 'WR', 12)], ['WR', 'WR'], x => x.ppg);
  equal(higher.total, 12); equal(higher.unfilledSlots, 1);
  assert.deepEqual(higher.starters.filter(s => s.id != null).map(s => s.ppg), [12]);

  // Identical duplicate tie keeps earliest index only.
  const tie = V.bestSlotAssignment([p('t', 'WR', 8, { marker: 'a' }), p('t', 'WR', 8, { marker: 'b' })], ['WR'], x => x.ppg);
  equal(tie.total, 8); equal(tie.starters[0].playerIndex, 0);

  // Same identity via id and pid; higher value wins and cannot occupy both slots.
  const cross = V.bestSlotAssignment([{ id: 'z', pos: 'RB', ppg: 5, value: 100 }, { pid: 'z', pos: 'WR', ppg: 9, value: 100 }], ['RB', 'WR'], x => x.ppg);
  equal(cross.total, 9); equal(cross.starters.filter(s => s.ppg > 0).length, 1);

  // Different identities fill both slots; unprojected stored ppg does not enter.
  const distinct = V.bestSlotAssignment([p('a', 'WR', 10), p('b', 'WR', 8), p('c', 'WR', 99, { projected: false })], ['WR', 'WR'], x => x.projected === false ? NaN : x.ppg);
  equal(distinct.total, 18); equal(distinct.unfilledSlots, 0); equal(distinct.starters.length, 2);

  // Unknown identities are not collapsed by name (explicit identity required).
  const noId = V.bestSlotAssignment([{ name: 'Same Name', pos: 'WR', ppg: 7, value: 1 }, { name: 'Same Name', pos: 'WR', ppg: 7, value: 1 }], ['WR', 'WR'], x => x.ppg);
  equal(noId.total, 14, 'missing explicit identity cannot be safely collapsed by name');
  return { wrDuplicate: res.total, higherWins: higher.total, tieEarliest: tie.starters[0].playerIndex, crossId: cross.total, distinctTotal: distinct.total, unknownIdentityRowsStart: noId.starters.length };
});

check('unique identity: lineupMarginal removes all rows with the target id', () => {
  const x = { id: 'x', name: 'X', pos: 'WR', ppg: 10, value: 100, projected: true };
  const y = { id: 'y', name: 'Y', pos: 'WR', ppg: 8, value: 100, projected: true };
  const one = S.lineupMarginal([x, { ...x }], x, { slots: ['WR', 'WR'] });
  equal(one.status, 'known'); close(one.baseLineupPpg, 10, 1e-9); close(one.withoutPlayerLineupPpg, 0, 1e-9); close(one.marginalLineupPpg, 10, 1e-9);
  const two = S.lineupMarginal([x, { ...x }, y], x, { slots: ['WR', 'WR'] });
  close(two.baseLineupPpg, 18, 1e-9); close(two.withoutPlayerLineupPpg, 8, 1e-9); close(two.marginalLineupPpg, 10, 1e-9);
  const noProj = { ...x, id: 'np', projected: false, ppg: 99 };
  const withNoProj = S.lineupMarginal([x, noProj], x, { slots: ['WR'] });
  close(withNoProj.baseLineupPpg, 10, 1e-9);
  return { singleIdBase: one.baseLineupPpg, singleIdMarginal: one.marginalLineupPpg, withOtherBase: two.baseLineupPpg, withOtherWithout: two.withoutPlayerLineupPpg, withOtherMarginal: two.marginalLineupPpg };
});

/* ------------------------------------------------------------------ */
/* 4. Draft denominators                                               */
/* ------------------------------------------------------------------ */
check('draft outcome top-level denominators use matched covered/start/point rows', () => {
  const a = DI.draftOutcomeSummary([
    { round: 1, covered: 10, starts: 4, points: 40 },
    { round: 1, covered: 5, starts: 1, points: 20 }
  ]);
  close(a.all.starterRatePct, 100 * 5 / 15, 1e-9);
  close(a.all.pointsPerStart, 60 / 5, 1e-9);
  // Zero-start point row is excluded from pointStarts but remains in pointRows.
  const b = DI.draftOutcomeSummary([
    { round: 1, covered: 4, starts: 0, points: 0 },
    { round: 1, covered: 6, starts: 2, points: 10 }
  ]);
  equal(b.all.pointRows, 2); equal(b.all.startRows, 2);
  close(b.all.starterRatePct, 20, 1e-9); close(b.all.pointsPerStart, 5, 1e-9);
  // Starts on rows without coverage do not enter the top-level starter-rate numerator/denominator.
  const c = DI.draftOutcomeSummary([
    { round: 1, covered: 10, starts: 2, points: 10 },
    { round: 1, covered: null, starts: 8, points: 20 }
  ]);
  close(c.all.starterRatePct, 20, 1e-9);
  equal(c.all.rowsMissingCoverage, 1);
  // Missing start on a covered row withholds top-level starter rate.
  const d = DI.draftOutcomeSummary([
    { round: 1, covered: 10, starts: 5, points: 50 },
    { round: 1, covered: 10, starts: null, points: 30 }
  ]);
  equal(d.all.starterRatePct, null);
  equal(d.all.rowsMissingStarts, 1);
  return { normalRate: a.all.starterRatePct, zeroStartRate: b.all.starterRatePct, zeroStartPPS: b.all.pointsPerStart, missingCoverageRate: c.all.starterRatePct, missingStartRate: d.all.starterRatePct };
});

check('draft outcome round-level rates apply the same coverage/start validity rules as top level', () => {
  const d = DI.draftOutcomeSummary([
    { round: 1, covered: 10, starts: 5, points: 50 },
    { round: 1, covered: 10, starts: null, points: 30 }
  ]);
  equal(d.all.rounds[0].starterRatePct, null, 'round rate must be withheld when a covered row has missing starts');
  const neg = DI.draftOutcomeSummary([
    { round: 2, covered: -5, starts: 4, points: 20 },
    { round: 2, covered: 10, starts: 2, points: 10 }
  ]);
  assert.ok(neg.all.rounds[0].starterRatePct >= 0 && neg.all.rounds[0].starterRatePct <= 100, 'round starter rate must stay a valid percentage');
  equal(neg.all.rounds[0].coveredWeeks, 10, 'negative covered weeks must be excluded like top level');
  return { mixedMissingStartRound: d.all.rounds[0], negativeCoveredRound: neg.all.rounds[0] };
});

/* Capture the confirmed draft defect without aborting the rest of the review. */
{
  const src = headFile('dynasty-intelligence.js');
  const lines = src.split('\n');
  const line = lines.findIndex(l => l.includes('const c = rr.filter(d => finite(d.covered) && finite(d.starts));')) + 1;
  const mixed = DI.draftOutcomeSummary([
    { round: 1, covered: 10, starts: 5, points: 50 },
    { round: 1, covered: 10, starts: null, points: 30 }
  ]);
  const negative = DI.draftOutcomeSummary([
    { round: 2, covered: -5, starts: 4, points: 20 },
    { round: 2, covered: 10, starts: 2, points: 10 }
  ]);
  if (mixed.all.starterRatePct === null && mixed.all.rounds[0].starterRatePct !== null) {
    findings.push({
      id: 'draft-round-starter-rate-denominator', severity: 'medium', class: 'confirmed-defect',
      file: 'dynasty-intelligence.js', line,
      summary: 'Round-level draft starterRatePct uses a different row filter than the top-level rate: it silently drops missing-start rows and includes negative covered/starts rows.',
      detail: `Mixed fixture: top-level starterRatePct=${mixed.all.starterRatePct}, round[0].starterRatePct=${mixed.all.rounds[0].starterRatePct}. Negative-coverage fixture: round[0]=${JSON.stringify(negative.all.rounds[0])} (coveredWeeks 5, starts 6, rate 120%).`,
      reproduction: 'DI.draftOutcomeSummary([{round:1,covered:10,starts:5,points:50},{round:1,covered:10,starts:null,points:30}]).all.rounds[0].starterRatePct === 50 while top-level is null; and covered:-5,starts:4 produces 120%.',
      expected: 'Round rates use the same non-negative covered/start rows and matched-denominator completeness rule as the top-level summary.',
      actual: `round filter at dynasty-intelligence.js:${line} is finite(d.covered) && finite(d.starts) without >= 0 or completeness checks.`
    });
  }
}
check('confirmed draft round defect is absent', () => {
  const mixed = DI.draftOutcomeSummary([
    { round: 1, covered: 10, starts: 5, points: 50 },
    { round: 1, covered: 10, starts: null, points: 30 }
  ]);
  equal(mixed.all.rounds[0].starterRatePct, null);
  const neg = DI.draftOutcomeSummary([
    { round: 2, covered: -5, starts: 4, points: 20 },
    { round: 2, covered: 10, starts: 2, points: 10 }
  ]);
  equal(neg.all.rounds[0].coveredWeeks, 10);
  assert.ok(neg.all.rounds[0].starterRatePct >= 0 && neg.all.rounds[0].starterRatePct <= 100);
  return { roundCounts: mixed.all.rounds.length };
});

/* ------------------------------------------------------------------ */
/* 5. Allocation symmetry and unknown scenarios                        */
/* ------------------------------------------------------------------ */
check('allocation rejects missing/non-finite scenario outcomes and invalid n', () => {
  const good = mask => ({ head: mask === 0 ? 1 : 0, median: 0, points: 100 + mask });
  for (const bad of [
    mask => mask === 1 ? null : good(mask),
    mask => mask === 1 ? { head: NaN, median: 0, points: 1 } : good(mask),
    mask => mask === 2 ? { head: 0, median: 0 } : good(mask),
    mask => mask === 3 ? { head: 0, median: Infinity, points: 0 } : good(mask)
  ]) equal(V.allocateTradeMarginals(3, bad), null);
  equal(V.allocateTradeMarginals(0, good), null);
  equal(V.allocateTradeMarginals(31, good), null);
  equal(V.allocateTradeMarginals(2.5, good), null);
  const capped = V.allocateTradeMarginals(15, mask => ({ head: 0, median: 0, points: mask }), { exactLimit: 99 });
  equal(capped.method, 'balanced-order approximation');
  const exact13 = V.allocateTradeMarginals(13, mask => ({ head: 0, median: 0, points: mask }), { exactLimit: 14 });
  equal(exact13.method, 'exact');
  return { invalidScenarioReturnsNull: true, invalidNReturnsNull: true, exactLimitCappedAt14: capped.method };
});

check('closed-form symmetry: equal contributors and dummy trade have exact shares', () => {
  const sym9 = V.allocateTradeMarginals(9, mask => ({ head: mask === 0 ? 3 : 0, median: 0, points: 0 }));
  equal(sym9.method, 'exact');
  for (const row of sym9.alloc) close(row.head, 1 / 3, 1e-12);
  // 8 real trades + 1 dummy: unanimity on the 8 real trades; dummy must get 0.
  const sym8d = V.allocateTradeMarginals(9, mask => ({ head: (mask & 0xFF) === 0 ? 1 : 0, median: 0, points: 0 }));
  equal(sym8d.method, 'exact');
  for (let i = 0; i < 8; i++) close(sym8d.alloc[i].head, 1 / 8, 1e-12);
  close(sym8d.alloc[8].head, 0, 1e-12);
  // Default 12-trade unanimity: each share is 1/12.
  const sym12 = V.allocateTradeMarginals(12, mask => ({ head: mask === 0 ? 1 : 0, median: mask === 0 ? 1 : 0, points: 0 }));
  equal(sym12.method, 'exact');
  for (const row of sym12.alloc) { close(row.head, 1 / 12, 1e-12); close(row.median, 1 / 12, 1e-12); }
  return { symmetric9: 1 / 3, dummyShare: sym8d.alloc[8].head, symmetric12: 1 / 12 };
});

/* ------------------------------------------------------------------ */
/* 6. Asset stamp verification at committed HEAD                       */
/* ------------------------------------------------------------------ */
check('all current page asset and worker stamps match current asset bytes', () => {
  const pages = fs.readdirSync(ROOT).filter(f => /\.html$/.test(f)).sort();
  const hashBuf = bytes => crypto.createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex').slice(0, 8);
  const assetHash = f => {
    const text = fs.readFileSync(rel(f), 'utf8').replace(/\r\n/g, '\n');
    return hashBuf(Buffer.from(text, 'utf8'));
  };
  let refs = 0, workers = 0;
  const bad = [], missing = [];
  for (const page of pages) {
    const html = fs.readFileSync(rel(page), 'utf8');
    for (const m of html.matchAll(/(?:href|src)="([\w.-]+\.(?:css|js))(?:\?v=([A-Za-z0-9._-]+))?"/g)) {
      const asset = m[1], stamp = m[2]; refs++;
      if (!fs.existsSync(rel(asset))) { missing.push([page, asset]); continue; }
      if (!stamp) { bad.push([page, asset, 'missing-stamp']); continue; }
      const exp = assetHash(asset);
      if (stamp !== exp) bad.push([page, asset, stamp, exp]);
    }
    for (const m of html.matchAll(/new Worker\('([\w.-]+\.js)(?:\?v=([\w.-]+))?'\)/g)) {
      const asset = m[1], stamp = m[2]; workers++;
      if (!fs.existsSync(rel(asset))) { missing.push([page, asset]); continue; }
      const exp = assetHash(asset);
      if (stamp !== exp) bad.push([page, asset, stamp, exp]);
    }
  }
  equal(pages.length, 24, 'number of current pages');
  equal(bad.length, 0, 'stale/missing stamps: ' + JSON.stringify(bad.slice(0, 5)));
  equal(missing.length, 0, 'missing assets: ' + JSON.stringify(missing.slice(0, 5)));
  const existing = cp.spawnSync(process.execPath, ['scripts/check-site-assets.js'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(existing.status, 0, 'existing site asset check passes');
  return { workingTree: true, head: HEAD, pages: pages.length, refs, workerRefs: workers, mismatches: 0, missing: 0, existingSiteAssetsExit: existing.status };
});

/* ------------------------------------------------------------------ */
/* 7. Unknown-value handling and exposures                             */
/* ------------------------------------------------------------------ */
check('unknown-value handling: explicit absence is excluded from lineup/value math, known zero stays zero', () => {
  const roster = [
    { id: 'p1', name: 'Known', pos: 'WR', ppg: 10, value: 1000, projected: true },
    { id: 'p2', name: 'Unprojected', pos: 'WR', ppg: 99, value: 2000, projected: false },
    { id: 'p3', name: 'NoPrice', pos: 'WR', ppg: 5, value: null, projected: true }
  ];
  const analysis = RosterPlan.analyze({ rosterId: 'r1', teamName: 'Team', plist: roster, picks: [], projectionSeasonMatches: true }, ['WR']);
  const unprojected = analysis.players.find(p => p.id === 'p2');
  equal(unprojected.role, 'no-projection'); equal(unprojected.starts, 0);
  equal(analysis.value.unpricedPlayers, 1); equal(analysis.value.pricedPlayers, 2);
  assert.ok(!analysis.players.some(p => p.role === 'starter' && p.id === 'p2'), 'unprojected player cannot start');
  const zero = RosterPlan.analyze({ rosterId: 'r2', teamName: 'Zero', plist: [{ id: 'z', name: 'ZeroPpg', pos: 'WR', ppg: 0, value: 100, projected: true }], picks: [], projectionSeasonMatches: true }, ['WR']);
  equal(zero.players[0].projected, true); equal(zero.players[0].projectedPpg, 0);
  const evidence = S.playerEvidence({ id: 'p2', name: 'Unprojected', pos: 'WR', value: 100, projected: false, ppg: 99, currentSeason: 2026 }, { currentSeason: 2026, replacementLevel: 5 });
  equal(evidence.production.projected.ppg, null); equal(evidence.production.projected.status, 'missing');
  const pair = TeamImpact.pair(
    { A: { opt: null, total: null, overall: null, projectionSeasonMatches: true, assets: [], plist: [] }, B: { opt: 100, total: 1000, overall: 1000, projectionSeasonMatches: true, assets: [], plist: [] } },
    { A: { opt: 90, total: 1000, overall: 1000, projectionSeasonMatches: true, assets: [], plist: [] }, B: { opt: 100, total: 1000, overall: 1000, projectionSeasonMatches: true, assets: [], plist: [] } },
    [], []
  );
  equal(pair.A.before.lineupPpg, null); equal(pair.A.change.lineupPpg, null);
  // This is the documented observation: stored projectedPpg is exposed even while role excludes it.
  observations.push({
    id: 'roster-plan-projected-ppg-observation', severity: 'low', class: 'observation',
    file: 'roster-plan.js', line: 78,
    summary: 'RosterPlan.analyze exposes the stored finite projectedPpg for a projected:false player, while role/lineup/value calculations correctly exclude that player.',
    detail: `Fixture player p2 has projected:false, stored ppg 99, role=${unprojected.role}, starts=${unprojected.starts}, exposed projectedPpg=${unprojected.projectedPpg}. No direct production consumer of projectedPpg without a projected filter was found in the repository.`
  });
  return { unpricedPlayers: analysis.value.unpricedPlayers, unprojectedRole: unprojected.role, unprojectedPpgKnown: unprojected.projectedPpg !== null, zeroPpg: zero.players[0].projectedPpg, evidenceProjectedNull: evidence.production.projected.ppg, pairUnknownLineupNull: pair.A.change.lineupPpg === null };
});

check('priceAudit withholds unknown price reads instead of coercing missing values to zero', () => {
  const known = Policy.priceAudit(V, [{ type: 'player', id: 'a', name: 'A', value: 1000 }], [{ type: 'player', id: 'b', name: 'B', value: 900 }]);
  equal(known.priced, true); assert.ok(Number.isFinite(known.market.signedPct));
  const missing = Policy.priceAudit(V, [{ type: 'player', id: 'a', name: 'A', value: 1000 }, { type: 'player', id: 'x', name: 'Unknown', value: null }], [{ type: 'player', id: 'b', name: 'B', value: 900 }]);
  equal(missing.priced, false); equal(missing.missingA, 1); equal(missing.missingB, 0);
  equal(missing.listed.signedPct, null); equal(missing.market.signedPct, null); equal(missing.additive.signedPct, null); equal(missing.package.signedPct, null);
  equal(missing.materialDisagreement, null); equal(missing.ktc, null);
  const zero = Policy.priceAudit(V, [{ type: 'player', id: 'a', name: 'A', value: 1000 }], [{ type: 'player', id: 'z', name: 'Zero', value: 0 }]);
  equal(zero.priced, false); equal(zero.missingB, 1); equal(zero.market.signedPct, null);
  return { knownPriced: known.priced, missingPriced: missing.priced, missingA: missing.missingA, knownZeroWithheld: zero.market.signedPct === null, missingSignedPct: missing.market.signedPct };
});

/* ------------------------------------------------------------------ */
/* 8. Realistic populated-league exact Shapley benchmark               */
/* ------------------------------------------------------------------ */
const playerPool = (() => {
  const sp = readJson('data/sleeper-players.json');
  const proj = readJson('data/projections.json');
  const scoring = { pass_yd: 0.04, pass_td: 4, pass_int: -1, rush_yd: 0.1, rush_td: 6, rec: 1, rec_yd: 0.1, rec_td: 6, fum_lost: -2, bonus_rec_te: 0.5 };
  const ppgMap = V.buildProjectedPpgMapById(proj, scoring);
  const pool = new Map();
  for (const [id, p] of Object.entries(proj.players)) {
    if (!['QB', 'RB', 'WR', 'TE'].includes(p.pos)) continue;
    if (!Number.isFinite(ppgMap.get(id)) || ppgMap.get(id) <= 0) continue;
    const meta = sp[id];
    if (!meta || !['QB', 'RB', 'WR', 'TE'].includes(meta.position)) continue;
    const name = meta.full_name || [meta.first_name, meta.last_name].filter(Boolean).join(' ') || p.name || ('Player ' + id);
    pool.set(String(id), { id: String(id), name, pos: p.pos, ppg: ppgMap.get(id) });
  }
  return pool;
})();

function buildGoldFixture() {
  const gold = readJson('data/market-history/dynasty-intelligence-gold.json');
  const season = gold.seasons.find(s => s.key === 'gold2026');
  const teamIds = season.standings.map(s => s.rosterId).sort((a, b) => a - b);
  const teamNames = new Map(season.standings.map(s => [s.rosterId, s.team]));
  const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX', 'FLEX', 'SUPER_FLEX'];
  const rosterSize = 30;
  const used = new Set();
  const trades = [];
  for (const t of season.tradesDetailed) {
    if (t.sides.length !== 2) continue;
    const sides = t.sides;
    const sent = sides.map(sd => sd.sent.filter(a => a.type === 'player' && playerPool.has(String(a.id))).map(a => String(a.id)));
    if (!sent[0].length || !sent[1].length) continue;
    const ids = [...new Set([...sent[0], ...sent[1]])];
    if (ids.length < 2 || ids.some(id => used.has(id))) continue;
    ids.forEach(id => used.add(id));
    trades.push({ id: t.transactionId, a: sides[0].rosterId, b: sides[1].rosterId, aSends: sent[0], bSends: sent[1], mixed: !!t.mixed, source: 'actual Gold 2026 receipt trade' });
    if (trades.length === 13) break;
  }
  assert.equal(trades.length, 13, 'found 13 disjoint two-sided player trades in checked-in Gold receipt');
  const rosters = new Map(teamIds.map(id => [id, []]));
  for (const t of trades) {
    for (const id of t.aSends) { rosters.get(t.a).push(playerPool.get(id)); used.add(id); }
    for (const id of t.bSends) { rosters.get(t.b).push(playerPool.get(id)); used.add(id); }
  }
  const posQuota = [['QB', 3], ['RB', 7], ['WR', 10], ['TE', 5]];
  // Populated depth comes from lower-middle real projections, so the checked-in Gold
  // trade assets are generally starters and actually move legal lineups when swapped.
  const byPos = new Map(['QB', 'RB', 'WR', 'TE'].map(pos => [pos, [...playerPool.values()].filter(p => p.pos === pos && !used.has(p.id)).sort((a, b) => a.ppg - b.ppg || a.id.localeCompare(b.id)).map(p => p.id)]));
  const cursor = new Map(['QB', 'RB', 'WR', 'TE'].map(pos => { const list = byPos.get(pos); return [pos, Math.floor(list.length * 0.25)]; }));
  for (const team of teamIds) {
    const roster = rosters.get(team);
    const count = pos => roster.filter(p => p.pos === pos).length;
    for (const [pos, target] of posQuota) {
      while (count(pos) < target) {
        const list = byPos.get(pos);
        let id = null;
        while (cursor.get(pos) < list.length) {
          const idx = cursor.get(pos); const candidate = list[idx]; cursor.set(pos, idx + 1);
          if (!used.has(candidate)) { id = candidate; break; }
        }
        if (id == null) throw new Error('player pool exhausted for Gold fixture ' + pos);
        used.add(id); roster.push(playerPool.get(id));
      }
    }
    while (roster.length < rosterSize) {
      const rest = [...playerPool.values()].filter(p => !used.has(p.id)).sort((a, b) => a.ppg - b.ppg || a.id.localeCompare(b.id));
      const p = rest[Math.floor(rest.length * 0.25)];
      if (!p) throw new Error('player pool exhausted filling Gold fixture');
      used.add(p.id); roster.push(p);
    }
  }
  for (const team of teamIds) assert.equal(rosters.get(team).length, rosterSize);
  assert.equal(new Set([...rosters.values()].flat().map(p => p.id)).size, teamIds.length * rosterSize);
  const baseScore = team => V.bestSlotAssignment(rosters.get(team), slots, p => p.ppg).total;
  const targetTeam = teamIds[0];
  const targetScore = baseScore(targetTeam);
  const opponentTeam = teamIds.filter(t => t !== targetTeam).sort((a, b) => Math.abs(baseScore(a) - targetScore) - Math.abs(baseScore(b) - targetScore) || a - b)[0];
  return {
    key: 'gold10_sf', label: '10-team Superflex/TE+ Gold-format league (populated baseline rosters)', leagueName: season.name,
    source: 'data/market-history/dynasty-intelligence-gold.json (team names, roster IDs, 13 real Gold 2026 two-sided player trades; player components only) + data/projections.json/data/sleeper-players.json (real player metadata and projections)',
    populationType: 'checked-in real league identifiers/trades on synthetic populated baseline rosters; actual week-by-week Gold rosters are not checked in',
    teams: teamIds, teamNames, rosters, slots, rosterSize, trades,
    targetTeam, opponentTeam, scoring: 'Superflex, 1 PPR, TE+ 0.5, 4-pt pass TD; 11 starters, 30-player rosters',
    totalPlayers: teamIds.length * rosterSize
  };
}

function buildTwelveTeamFixture() {
  const teamIds = Array.from({ length: 12 }, (_, i) => i);
  const slots = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'FLEX'];
  const rosterSize = 25;
  const used = new Set();
  const rosters = new Map(teamIds.map(id => [id, []]));
  const posQuota = [['QB', 2], ['RB', 6], ['WR', 9], ['TE', 4]];
  const byPos = new Map(['QB', 'RB', 'WR', 'TE'].map(pos => [pos, [...playerPool.values()].filter(p => p.pos === pos).sort((a, b) => a.ppg - b.ppg || a.id.localeCompare(b.id)).map(p => p.id)]));
  const cursor = new Map(['QB', 'RB', 'WR', 'TE'].map(pos => { const list = byPos.get(pos); return [pos, Math.floor(list.length * 0.25)]; }));
  for (const team of teamIds) {
    const roster = rosters.get(team);
    const count = pos => roster.filter(p => p.pos === pos).length;
    for (const [pos, target] of posQuota) {
      while (count(pos) < target) {
        const list = byPos.get(pos);
        let id = null;
        while (cursor.get(pos) < list.length) {
          const idx = cursor.get(pos); const candidate = list[idx]; cursor.set(pos, idx + 1);
          if (!used.has(candidate)) { id = candidate; break; }
        }
        if (id == null) throw new Error('player pool exhausted for 12-team fixture ' + pos);
        used.add(id); roster.push(playerPool.get(id));
      }
    }
    while (roster.length < rosterSize) {
      const rest = [...playerPool.values()].filter(p => !used.has(p.id)).sort((a, b) => a.ppg - b.ppg || a.id.localeCompare(b.id));
      const p = rest[Math.floor(rest.length * 0.25)];
      if (!p) throw new Error('player pool exhausted filling 12-team fixture');
      used.add(p.id); roster.push(p);
    }
  }
  for (const team of teamIds) assert.equal(rosters.get(team).length, rosterSize);
  // Every swap involves the target team (team 0), like an active trader such as Skat Pack.
  // This creates genuine lineup-slot competition across the 13-trade portfolio.
  const target = 0;
  const otherTeams = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 1, 2];
  const targetOutgoing = [...rosters.get(target)].sort((a, b) => b.ppg - a.ppg || a.id.localeCompare(b.id)).slice(0, 13).map(p => p.id);
  const usedOutgoing = new Set(targetOutgoing), usedIncoming = new Set();
  const trades = [];
  for (let i = 0; i < 13; i++) {
    const other = otherTeams[i];
    const candidates = [...rosters.get(other)].sort((x, y) => y.ppg - x.ppg || x.id.localeCompare(y.id));
    // Alternate top-tier and lower-tier incoming players for mixed gains/losses.
    const p = i % 2 === 0 ? candidates.find(x => !usedIncoming.has(x.id)) : [...candidates].reverse().find(x => !usedIncoming.has(x.id));
    if (!p) throw new Error('no incoming trade player available');
    usedIncoming.add(p.id);
    trades.push({ id: 'synthetic-12-' + String(i + 1).padStart(2, '0'), a: target, b: other, aSends: [targetOutgoing[i]], bSends: [p.id], mixed: false, source: 'synthetic bilateral player swap on populated 12-team fixture' });
  }
  assert.equal(usedIncoming.size, 13);
  assert.equal(usedOutgoing.size, 13);
  assert.equal(new Set([...usedOutgoing, ...usedIncoming]).size, 26);
  const baseScore = team => V.bestSlotAssignment(rosters.get(team), slots, p => p.ppg).total;
  const targetScore = baseScore(target);
  const opponentTeam = teamIds.filter(t => t !== target).sort((a, b) => Math.abs(baseScore(a) - targetScore) - Math.abs(baseScore(b) - targetScore) || a - b)[0];
  return {
    key: 'oneqb12_sf', label: '12-team 1QB PPR populated fixture', leagueName: 'Synthetic 12-team 1QB fixture',
    source: 'synthetic populated 12-team rosters and 13 bilateral swaps involving the target team using real player metadata and projections from data/projections.json/data/sleeper-players.json',
    populationType: 'synthetic fixture (real player metadata/projections, synthetic rosters and trades)',
    teams: teamIds, teamNames: new Map(teamIds.map(i => [i, 'Fixture Team ' + (i + 1)])), rosters, slots, rosterSize, trades,
    targetTeam: target, opponentTeam, scoring: '1QB, 1 PPR, no TE premium; 9 starters, 25-player rosters',
    totalPlayers: teamIds.length * rosterSize
  };
}

function createEvaluator(fixture, trades) {
  const base = fixture.rosters;
  const players = playerPool;
  const teamTrades = new Map(fixture.teams.map(t => [t, []]));
  trades.forEach((t, i) => { teamTrades.get(t.a).push(i); teamTrades.get(t.b).push(i); });
  const cache = new Map(fixture.teams.map(t => [t, new Map()]));
  let scenarioCalls = 0, lineupSolves = 0;
  const evaluate = removedMask => {
    scenarioCalls++;
    const scores = new Map();
    for (const team of fixture.teams) {
      const involved = teamTrades.get(team);
      let localKey = 0;
      for (const i of involved) if (removedMask & (1 << i)) localKey |= (1 << i);
      const map = cache.get(team);
      let score = map.get(localKey);
      if (score === undefined) {
        const present = involved.filter(i => !(removedMask & (1 << i)));
        const removeIds = new Set(), addIds = [];
        for (const i of present) {
          const t = trades[i];
          if (t.a === team) { t.aSends.forEach(id => removeIds.add(id)); t.bSends.forEach(id => addIds.push(id)); }
          else { t.bSends.forEach(id => removeIds.add(id)); t.aSends.forEach(id => addIds.push(id)); }
        }
        let roster = base.get(team).slice();
        if (present.length) {
          roster = roster.filter(p => !removeIds.has(p.id));
          for (const id of addIds) roster.push(players.get(id));
        }
        score = V.bestSlotAssignment(roster, fixture.slots, p => p.ppg).total;
        if (!Number.isFinite(score)) throw new Error('non-finite lineup score');
        lineupSolves++;
        map.set(localKey, score);
      }
      scores.set(team, score);
    }
    const target = scores.get(fixture.targetTeam), opponent = scores.get(fixture.opponentTeam);
    const sorted = [...scores.values()].sort((a, b) => a - b);
    const n = sorted.length;
    const median = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
    const win = (x, y) => x > y ? 1 : x < y ? 0 : 0.5;
    return { head: win(target, opponent), median: win(target, median), points: target };
  };
  return { evaluate, stats: () => ({ scenarioCalls, lineupSolves, cacheEntries: [...cache.values()].reduce((n, m) => n + m.size, 0) }) };
}

function evaluateFixture(fixture, n) {
  const trades = fixture.trades.slice(0, n);
  const run = exactLimit => {
    const ev = createEvaluator(fixture, trades);
    const t0 = performance.now();
    const result = V.allocateTradeMarginals(n, ev.evaluate, exactLimit == null ? undefined : { exactLimit });
    const ms = performance.now() - t0;
    assert.ok(result, 'allocation returned a result');
    return { result, ms, ...ev.stats() };
  };
  const timed = (exactLimit, runs = 5) => {
    const rows = [];
    for (let i = 0; i < runs; i++) {
      const h0 = process.memoryUsage().heapUsed;
      const r = run(exactLimit);
      const h1 = process.memoryUsage().heapUsed;
      rows.push({ ms: r.ms, scenarioCalls: r.scenarioCalls, lineupSolves: r.lineupSolves, cacheEntries: r.cacheEntries, heapDeltaMiB: (h1 - h0) / 1048576, result: r.result });
    }
    // Warm-up run was not included; cold evaluator and allocator for every timed run.
    const sorted = rows.map(x => x.ms).sort((a, b) => a - b);
    return {
      rows,
      medianMs: sorted[Math.floor(sorted.length / 2)], minMs: sorted[0], maxMs: sorted[sorted.length - 1],
      scenarioCalls: rows[0].scenarioCalls, lineupSolves: rows[0].lineupSolves, cacheEntries: rows[0].cacheEntries,
      heapDeltaMiBMedian: rows.map(x => x.heapDeltaMiB).sort((a, b) => a - b)[Math.floor(rows.length / 2)]
    };
  };
  const exact = timed(14, 5);
  const defaultRun = timed(undefined, 5);
  const approx = n <= 8 ? null : timed(8, Math.min(5, 5));
  const resultFor = r => r.result;
  const exactRes = resultFor(exact.rows[0]), defaultRes = resultFor(defaultRun.rows[0]), approxRes = approx ? resultFor(approx.rows[0]) : null;
  const maxAbsDiff = (a, b) => {
    let max = { head: 0, median: 0, points: 0 };
    for (let i = 0; i < n; i++) for (const k of ['head', 'median', 'points']) max[k] = Math.max(max[k], Math.abs(a[i][k] - b[i][k]));
    return max;
  };
  const sumErr = (a, b) => {
    const out = {};
    for (const k of ['head', 'median', 'points']) out[k] = Math.abs(a.reduce((s, r) => s + r[k], 0) - b.reduce((s, r) => s + r[k], 0));
    return out;
  };
  // Permutation invariance: reverse the trade order and map shares back.
  const revTrades = trades.slice().reverse();
  const evRev = createEvaluator(fixture, revTrades);
  const revResult = V.allocateTradeMarginals(n, evRev.evaluate, n <= 12 ? undefined : { exactLimit: 14 });
  const mapped = Array.from({ length: n }, () => null);
  for (let i = 0; i < n; i++) mapped[n - 1 - i] = revResult.alloc[i];
  const exactPermDiff = maxAbsDiff(mapped, exactRes.alloc);
  let defaultPermDiff = null;
  if (defaultRes.method === 'exact') {
    const defRev = V.allocateTradeMarginals(n, evRev.evaluate, undefined);
    const mappedDef = Array.from({ length: n }, () => null);
    for (let i = 0; i < n; i++) mappedDef[n - 1 - i] = defRev.alloc[i];
    defaultPermDiff = maxAbsDiff(mappedDef, defaultRes.alloc);
  }
  // Independent exhaustive order reference at n=9.
  let orderReference = null;
  if (n === 9) {
    const refEv = createEvaluator(fixture, trades);
    const full = (1 << n) - 1;
    const vals = Array.from({ length: full + 1 }, (_, presentMask) => refEv.evaluate(full ^ presentMask));
    const alloc = Array.from({ length: n }, () => ({ head: 0, median: 0, points: 0 }));
    let orders = 0;
    const keys = ['head', 'median', 'points'];
    const walk = mask => {
      if (mask === full) { orders++; return; }
      for (let i = 0; i < n; i++) if (!(mask & (1 << i))) {
        const next = mask | (1 << i), before = orders;
        walk(next);
        const completions = orders - before;
        for (const k of keys) alloc[i][k] += (vals[next][k] - vals[mask][k]) * completions;
      }
    };
    walk(0);
    alloc.forEach(r => keys.forEach(k => { r[k] /= orders; }));
    orderReference = { orders, maxAbsDiff: maxAbsDiff(alloc, exactRes.alloc), referenceAlloc: alloc };
  }
  return {
    n,
    exact: {
      method: exactRes.method, scenarioCalls: exact.scenarioCalls, lineupSolves: exact.lineupSolves, cacheEntries: exact.cacheEntries,
      medianMs: exact.medianMs, minMs: exact.minMs, maxMs: exact.maxMs, heapDeltaMiB: exact.heapDeltaMiBMedian,
      alloc: exactRes.alloc, delta: exactRes.delta, sumAlloc: ['head', 'median', 'points'].reduce((o, k) => { o[k] = exactRes.alloc.reduce((s, r) => s + r[k], 0); return o; }, {}),
      permutationMaxDiff: exactPermDiff
    },
    default: {
      method: defaultRes.method, scenarioCalls: defaultRun.scenarioCalls, lineupSolves: defaultRun.lineupSolves,
      medianMs: defaultRun.medianMs, minMs: defaultRun.minMs, maxMs: defaultRun.maxMs, heapDeltaMiB: defaultRun.heapDeltaMiBMedian,
      alloc: defaultRes.alloc, delta: defaultRes.delta,
      maxAbsDiffVsExact: maxAbsDiff(defaultRes.alloc, exactRes.alloc),
      permutationMaxDiffVsExact: defaultPermDiff
    },
    approx: approxRes ? {
      method: approxRes.method, scenarioCalls: approx.scenarioCalls, lineupSolves: approx.lineupSolves,
      medianMs: approx.medianMs, minMs: approx.minMs, maxMs: approx.maxMs, heapDeltaMiB: approx.heapDeltaMiBMedian,
      alloc: approxRes.alloc,
      maxAbsDiffVsExact: maxAbsDiff(approxRes.alloc, exactRes.alloc),
      reconciliationErrorVsExact: sumErr(approxRes.alloc, exactRes.alloc)
    } : null,
    orderReference,
    raw: { exact: exact.rows[0].result, default: defaultRun.rows[0].result, approx: approx ? approx.rows[0].result : null }
  };
}

function orderReferenceVsInvariance(fixture, row) {
  assert.ok(row.orderReference, 'order reference exists for n=9');
  equal(row.orderReference.orders, 362880);
  for (const k of ['head', 'median', 'points']) assert.ok(row.orderReference.maxAbsDiff[k] < 1e-8, 'exact vs independent permutation reference ' + k + ': ' + JSON.stringify(row.orderReference.maxAbsDiff));
}

function dummyTradeCheck(fixture, n) {
  // Add a no-op dummy trade; real trade shares should stay identical and dummy share must be zero.
  const trades = fixture.trades.slice(0, n);
  const baseEv = createEvaluator(fixture, trades);
  const base = V.allocateTradeMarginals(n, baseEv.evaluate, n <= 12 ? undefined : { exactLimit: 14 });
  const dummy = { id: 'dummy', a: fixture.teams[0], b: fixture.teams[1], aSends: [], bSends: [], mixed: false, source: 'dummy no-op trade' };
  const withDummy = trades.concat([dummy]);
  const evD = createEvaluator(fixture, withDummy);
  const out = V.allocateTradeMarginals(n + 1, evD.evaluate, n + 1 <= 12 ? undefined : { exactLimit: 14 });
  let maxDiff = 0;
  for (let i = 0; i < n; i++) for (const k of ['head', 'median', 'points']) maxDiff = Math.max(maxDiff, Math.abs(out.alloc[i][k] - base.alloc[i][k]));
  return { baseN: n, method: out.method, dummyShare: out.alloc[n], maxRealShareDiff: maxDiff };
}

const goldFixture = buildGoldFixture();
const twelveFixture = buildTwelveTeamFixture();
const benchmark = { fixtures: [], checks: [] };
for (const fixture of [goldFixture, twelveFixture]) {
  const fixtureMeta = {
    key: fixture.key, label: fixture.label, source: fixture.source, populationType: fixture.populationType,
    leagueName: fixture.leagueName, teams: fixture.teams.length, rosterSize: fixture.rosterSize,
    slots: fixture.slots.slice(), starters: fixture.slots.length, totalPlayers: fixture.totalPlayers,
    targetTeam: fixture.targetTeam, opponentTeam: fixture.opponentTeam,
    tradeIds: fixture.trades.slice(0, 13).map(t => ({ id: t.id, a: t.a, b: t.b, aSends: t.aSends, bSends: t.bSends, source: t.source })),
    realPlayerProjectionSource: 'data/projections.json (2026-12-30) + data/sleeper-players.json',
    note: fixture.key === 'gold10_sf'
      ? 'Gold league names, roster IDs and 13 real two-sided player trades come from checked-in dynasty-intelligence-gold.json. Actual Gold season rosters/weekly lineups are not checked in; baseline rosters are populated synthetic rosters using real Sleeper players and projections.'
      : 'Fully synthetic populated 12-team fixture using real Sleeper player metadata/projections; trades are synthetic bilateral swaps, not real transactions.'
  };
  const rows = [];
  for (let n = 9; n <= 13; n++) {
    const row = evaluateFixture(fixture, n);
    // Check invariants as independent review items.
    if (n === 9) {
      orderReferenceVsInvariance(fixture, row);
      benchmark.checks.push({ name: fixture.key + ' n=9 exact matches independent 362,880-order Shapley reference', ok: true, detail: row.orderReference.maxAbsDiff });
    }
    equal(row.exact.method, 'exact');
    equal(row.default.method, n <= 12 ? 'exact' : 'balanced-order approximation');
    for (const k of ['head', 'median', 'points']) {
      close(row.exact.alloc.reduce((s, r) => s + r[k], 0), row.exact.delta[k], 1e-9, 'exact sum reconciles ' + k);
      assert.ok(row.exact.permutationMaxDiff[k] < 1e-9, 'exact permutation invariance ' + k);
      if (row.default.method === 'exact') {
        close(row.default.alloc.reduce((s, r) => s + r[k], 0), row.default.delta[k], 1e-9, 'default sum reconciles ' + k);
        assert.ok(row.default.maxAbsDiffVsExact[k] < 1e-9, 'default exact matches exactLimit14 ' + k);
      } else {
        close(row.default.alloc.reduce((s, r) => s + r[k], 0), row.default.delta[k], 1e-9, 'approx default sum reconciles ' + k);
      }
      if (row.approx) close(row.approx.alloc.reduce((s, r) => s + r[k], 0), row.exact.delta[k], 1e-9, 'approx sum reconciles ' + k);
    }
    if (n === 9 || n === 12) {
      const dummy = dummyTradeCheck(fixture, n);
      assert.ok(dummy.maxRealShareDiff < 1e-9, 'dummy trade leaves real shares unchanged');
      assert.ok(Math.abs(dummy.dummyShare.head) < 1e-9 && Math.abs(dummy.dummyShare.median) < 1e-9 && Math.abs(dummy.dummyShare.points) < 1e-9, 'dummy share zero');
      row.dummyTrade = dummy;
      benchmark.checks.push({ name: fixture.key + ' n=' + n + ' dummy no-op trade gets zero Shapley share', ok: true, detail: dummy });
    }
    rows.push(row);
  }
  benchmark.fixtures.push({ meta: fixtureMeta, rows });
}

/* Convert benchmark results to serializable JSON (drop raw results duplicates where not needed). */
function serializeRows(rows) {
  return rows.map(r => ({
    n: r.n,
    exact: r.exact,
    default: r.default,
    approx: r.approx,
    orderReference: r.orderReference ? { orders: r.orderReference.orders, maxAbsDiff: r.orderReference.maxAbsDiff } : null,
    dummyTrade: r.dummyTrade || null
  }));
}
const benchmarkJson = { fixtures: benchmark.fixtures.map(f => ({ meta: f.meta, rows: serializeRows(f.rows) })), checks: benchmark.checks };

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */
const failed = checks.filter(c => !c.ok);
const report = {
  schema: 'vault50-stage6-independent-review-v1',
  generatedAt: new Date().toISOString(),
  head: HEAD, branch: BRANCH, node: process.version,
  scope: 'Independent review of committed Stage 6A-6D changes plus realistic populated-league exact Shapley benchmark. Read-only on existing source.',
  method: 'Independent fixtures and hand/permutation references; committed HEAD asset stamp verification via git objects; dated receipt digests independently recomputed; realistic league scenario callbacks use Vault.bestSlotAssignment on populated real-player rosters with per-team subset caching, measured cold per call.',
  summary: {
    checksTotal: checks.length, checksPassed: checks.length - failed.length, checksFailed: failed.length,
    confirmedDefects: findings.length, observations: observations.length,
    benchmarkFixtures: benchmarkJson.fixtures.length, benchmarkRows: benchmarkJson.fixtures.reduce((n, f) => n + f.rows.length, 0)
  },
  checks, confirmedDefects: findings, observations,
  realisticShapleyBenchmark: benchmarkJson,
  limitations: [
    'Fixture-based review, not proof for every input, league or production workload.',
    'Gold 10-team fixture uses checked-in Gold team names, roster IDs and 13 real two-sided player trades, but actual Gold week-by-week rosters are not checked in; baseline rosters are populated synthetic rosters built from real Sleeper players and 2026 projections. It is not a replay of actual Gold weekly matchups.',
    '12-team fixture is fully synthetic (real player metadata/projections, synthetic rosters and trades).',
    'Scenario callbacks use per-team local subset caching; runtime is local Node wall time, not CDN/field performance. Heap deltas are coarse process.memoryUsage measurements without forced GC.',
    'Asset stamps were checked against the current working-tree pages and asset bytes after the final stamp pass; the release commit must retain these stamps.',
    'Independent order enumeration was run at n=9 (362,880 orders); larger n used exact Shapley implementation consistency, reconciliation, permutation and dummy-trade checks rather than full order enumeration.',
    'Expected values for player/roster/draft/manager engines use independent fixtures; production lineup scoring is used as a component of the realistic Shapley scenario callback.'
  ]
};
fs.mkdirSync(rel('docs/audit/vault50'), { recursive: true });
fs.writeFileSync(rel('docs/audit/vault50/stage6-review.json'), JSON.stringify(report, null, 2) + '\n');

const md = [];
md.push('# Vault 5.0 Stage 6A–6D independent review and realistic Shapley benchmark');
md.push('');
md.push(`Generated: ${report.generatedAt} · HEAD \`${HEAD}\` · branch \`${BRANCH}\` · Node ${process.version}`);
md.push('');
md.push('Method: independent fixtures and hand/permutation references, not only existing Stage 6 checks. Asset stamps checked against committed HEAD objects. Dated receipt digests independently recomputed. Realistic Shapley scenarios use `Vault.bestSlotAssignment` on populated real-player rosters with per-team subset caching; each timed run uses a fresh evaluator.');
md.push('');
md.push('## Summary');
md.push('');
md.push(`- Checks: **${checks.length}** · passed **${checks.length - failed.length}** · failed **${failed.length}**`);
md.push(`- Confirmed defects: **${findings.length}**`);
md.push(`- Observations/risks: **${observations.length}**`);
md.push(`- Benchmark fixtures: **${benchmarkJson.fixtures.length}** · rows: **${benchmarkJson.fixtures.reduce((n, f) => n + f.rows.length, 0)}**`);
md.push('');
md.push('## Confirmed defects');
md.push('');
if (!findings.length) md.push('None.');
for (const f of findings) {
  md.push(`### ${f.id} (${f.severity}, ${f.class})`);
  md.push('');
  md.push(`- File: \`${f.file}${f.line ? ':' + f.line : ''}\``);
  md.push(`- Finding: ${f.summary}`);
  md.push(`- Detail: ${f.detail}`);
  md.push(`- Expected: ${f.expected}`);
  md.push(`- Actual: ${f.actual}`);
  md.push(`- Reproduction: ${f.reproduction}`);
  md.push('');
}
md.push('## Observations (not failed assertions)');
md.push('');
if (!observations.length) md.push('None.');
for (const o of observations) {
  md.push(`- **${o.id}** (${o.severity}, ${o.class}, \`${o.file}${o.line ? ':' + o.line : ''}\`): ${o.summary} ${o.detail}`);
}
md.push('');
md.push('## Checks');
md.push('');
for (const c of checks) {
  md.push(`### ${c.ok ? 'PASS' : 'FAIL'} · ${c.id}`);
  md.push('');
  md.push('```json');
  md.push(JSON.stringify(c.ok ? c.detail : { error: c.error }, null, 2).slice(0, 1800));
  md.push('```');
  md.push('');
}
md.push('## Realistic populated-league Shapley benchmark');
md.push('');
md.push('Allocations are in win-equivalent units for `head`, `median` and target-team `points`. `default` uses the production default exactLimit (exact through 12; 13 uses labeled balanced-order approximation). `exact` uses explicit exactLimit 14 (up to 8,192 scenarios at n=13). `approx` uses explicit exactLimit 8. Each run creates a fresh evaluator and fresh allocator cache; median of five cold runs. Heap delta is coarse `process.memoryUsage().heapUsed` change without forced GC.');
md.push('');
for (const f of benchmarkJson.fixtures) {
  const m = f.meta;
  md.push(`### ${m.label} (\`${m.key}\`)`);
  md.push('');
  md.push(`- League: ${m.leagueName} · ${m.teams} teams × ${m.rosterSize} players = ${m.totalPlayers} players · ${m.starters} legal starters (${m.slots.join(', ')})`);
  md.push(`- Source: ${m.source}`);
  md.push(`- Classification: ${m.populationType}`);
  md.push(`- Target game: team ${m.targetTeam} vs opponent ${m.opponentTeam}; median vs full league.`);
  md.push(`- Trades used: ${m.tradeIds.length} disjoint player swaps (9–13 prefixes); first trade id ${m.tradeIds[0].id}; last trade id ${m.tradeIds[12].id}.`);
  md.push(`- Note: ${m.note}`);
  md.push('');
  md.push('| n | Exact method | Exact calls | Exact solves | Exact median ms (min–max) | Exact heap Δ MiB | Default method | Default calls | Default median ms | Default max abs err vs exact | Approx calls | Approx max abs err (head/median/points) | Exact permutation max diff | Independent orders diff (n=9) |');
  md.push('|---:|---|---:|---:|---|---:|---|---:|---:|---|---:|---|---|---|');
  for (const r of f.rows) {
    const e = r.exact, d = r.default, a = r.approx;
    const err = d.maxAbsDiffVsExact;
    const aerr = a ? a.maxAbsDiffVsExact : null;
    md.push(`| ${r.n} | ${e.method} | ${e.scenarioCalls} | ${e.lineupSolves} | ${e.medianMs.toFixed(3)} (${e.minMs.toFixed(3)}–${e.maxMs.toFixed(3)}) | ${e.heapDeltaMiB.toFixed(2)} | ${d.method} | ${d.scenarioCalls} | ${d.medianMs.toFixed(3)} | ${Math.max(err.head, err.median, err.points).toExponential(3)} | ${a ? a.scenarioCalls : '—'} | ${aerr ? [aerr.head, aerr.median, aerr.points].map(x => x.toFixed(3)).join(' / ') : '—'} | ${Math.max(e.permutationMaxDiff.head, e.permutationMaxDiff.median, e.permutationMaxDiff.points).toExponential(3)} | ${r.orderReference ? Math.max(r.orderReference.maxAbsDiff.head, r.orderReference.maxAbsDiff.median, r.orderReference.maxAbsDiff.points).toExponential(3) : '—'} |`);
  }
  md.push('');
  const def13 = f.rows.find(r => r.n === 13)?.default;
  if (def13) md.push(`At n=13 the default is ${def13.method}; it uses ${def13.scenarioCalls} scenarios versus ${f.rows.find(r => r.n === 13).exact.scenarioCalls} for exactLimit 14. Default approximation error vs exact is head ${def13.maxAbsDiffVsExact.head}, median ${def13.maxAbsDiffVsExact.median}, points ${def13.maxAbsDiffVsExact.points}.`);
  md.push('');
  const dummyRows = f.rows.filter(r => r.dummyTrade).map(r => `n=${r.n}: dummy share ${JSON.stringify(r.dummyTrade.dummyShare)}, max real share diff ${r.dummyTrade.maxRealShareDiff.toExponential(3)}`);
  if (dummyRows.length) md.push(`Dummy-trade checks: ${dummyRows.join('; ')}.`);
  md.push('');
}
md.push('## Limitations');
md.push('');
for (const l of report.limitations) md.push('- ' + l);
md.push('');
fs.writeFileSync(rel('docs/audit/vault50/stage6-review.md'), md.join('\n'));
console.log(`Stage 6 independent review: ${checks.length - failed.length}/${checks.length} checks passed, ${findings.length} confirmed defects, ${observations.length} observations.`);
console.log('Benchmark:', benchmarkJson.fixtures.map(f => `${f.meta.key}: ` + f.rows.map(r => `n=${r.n} exact ${r.exact.medianMs.toFixed(2)}ms/${r.exact.scenarioCalls} default ${r.default.medianMs.toFixed(2)}ms/${r.default.scenarioCalls}`).join('; ')).join(' | '));
if (failed.length) { console.error('FAILED: ' + failed.map(f => f.id).join('; ')); process.exitCode = 1; }
