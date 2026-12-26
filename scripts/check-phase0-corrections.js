#!/usr/bin/env node
/* Phase 0 correction regression checks.
   Run: node scripts/check-phase0-corrections.js
   Covers: unknown stays unknown in trade grades and transition planning,
   lifecycle acceptance setup, receipt integrity, focusable scroll
   regions, summary target sizes and owner display names. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadVault } = require('./lib-market');
const root = path.join(__dirname, '..');
const V = loadVault();
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
let groups = 0;
const pass = name => { groups++; console.log('PASS ' + name); };
const strip = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/* ---- A03 / M01: unknown price or fit is never Fair ---- */
for (const [gap, fitA, fitB, expected] of [
  [13.999, 0, 0, 'Fair'], [14, 2, 2, 'Lopsided'], [40.999, -2, 0, 'Lopsided'], [41, 2, 2, 'Unfair'],
  [0, 2, -2, 'Fair'], [0, 2, 2, 'Great'], [null, 0, 0, null], ['bad', 2, 2, null], [-1, 0, 0, null],
  [NaN, 0, 0, null], [undefined, 0, 0, null], [5, NaN, 0, null], [5, 0, undefined, null], [5, null, 0, null]
]) {
  assert.equal(V.fairnessBucket(gap, fitA, fitB), expected, `fairnessBucket(${String(gap)}, ${String(fitA)}, ${String(fitB)})`);
}
for (const bad of [null, undefined, NaN, '', 'bad', 'Unavailable']) assert.equal(V.priceWord(bad), 'Unavailable', 'priceWord unknown ' + String(bad));
for (const [b, w] of [['Great', 'Fair'], ['Good', 'Fair'], ['Fair', 'Fair'], ['Lopsided', 'Lopsided'], ['Unfair', 'Unfair']]) assert.equal(V.priceWord(b), w, 'priceWord ' + b);
assert.ok(V.BUCKET_STYLE.Unavailable && V.BUCKET_STYLE.Unavailable.text, 'Unavailable bucket style exists');
const pill = V.gradePill(null);
assert.match(pill, />Unavailable</);
assert.ok(!/>Fair</.test(pill), 'unavailable pill never says Fair');
pass('fairnessBucket threshold/unknown fixtures, priceWord, gradePill');

const unpricedTx = { roster_ids: [1, 2], adds: { a: 1, b: 2 }, created: 1750000000000 };
const fixtureTeams = [{ rosterId: 1, teamName: 'Alpha' }, { rosterId: 2, teamName: 'Beta' }];
const unpriced = V.gradeTrade(unpricedTx, new Map(fixtureTeams.map(t => [t.rosterId, t])), {}, new Map(), new Map(), fixtureTeams, new Map(), [], {}, null, null);
assert.ok(unpriced, 'unpriced grade object returned');
for (const k of ['pctDiff', 'signedPctDiff', 'dValueAdjA', 'todaySignedPctDiff', 'dValueAdjAToday', 'bandPct']) assert.equal(unpriced[k], null, 'unpriced ' + k);
assert.equal(unpriced.bucket, null);
assert.equal(unpriced.anyMissingValue, true);
assert.equal(unpriced.fairness.overallSigned, null);
assert.equal(unpriced.fairness.overallPct, null);
assert.match(unpriced.verdict.label, /unavailable/i);
assert.equal(V.priceWord(unpriced.bucket), 'Unavailable');
assert.equal(V.todayGrade(unpriced), null);
pass('unpriced gradeTrade withholds grade: null gap/sign/bucket, needs evidence');

const teamA = { rosterId: 1, teamName: 'Team A', ownerId: 'ownerA', assets: [], plist: [], opt: 200 };
const teamB = { rosterId: 2, teamName: 'Team B', ownerId: 'ownerB', assets: [], plist: [], opt: 15 };
const teamById = new Map([[1, teamA], [2, teamB]]);
const people = { 1: { first_name: 'First', last_name: 'Example', position: 'WR', age: 25 }, 2: { first_name: 'Second', last_name: 'Example', position: 'WR', age: 26 } };
const values = new Map([['first example', 8000], ['second example', 4500]]);
const gradedTx = { roster_ids: [1, 2], adds: { 1: 2, 2: 1 }, draft_picks: [], created: 1740000000000, status_updated: 1740000000000 };
const grade = (trade, map = values) => V.gradeTrade(trade, teamById, people, map, new Map(), [teamA, teamB], new Map(), ['WR'], { WR: 0, wr: 0 }, null, null);
const priced = grade(gradedTx);
assert.ok(priced && ['Fair', 'Lopsided', 'Unfair'].includes(priced.bucket), 'priced trade still receives a price bucket');
assert.equal(priced.anyMissingValue, false);
assert.ok(Number.isFinite(priced.pctDiff) && Number.isFinite(priced.signedPctDiff) && Number.isFinite(priced.dValueAdjA));
assert.ok(Number.isFinite(priced.fairness.overallSigned) && Number.isFinite(priced.fairness.overallPct));
assert.ok(Number.isFinite(priced.todaySignedPctDiff) && Number.isFinite(priced.dValueAdjAToday));
const todayPriced = V.todayGrade({ ...priced, valuedAt: 'trade', todaySignedPctDiff: priced.todaySignedPctDiff, combinedFitA: 0, combinedFitB: 0, anyMissingValue: false });
assert.ok(todayPriced && todayPriced.bucket && Number.isFinite(todayPriced.signed), 'priced today re-grade still works');
const partial = grade(gradedTx, new Map([['first example', 8000]]));
assert.equal(partial.bucket, null);
assert.equal(partial.anyMissingValue, true);
assert.equal(partial.pctDiff, null);
assert.equal(partial.signedPctDiff, null);
assert.equal(partial.dValueAdjA, null);
assert.equal(partial.fairness.overallSigned, null);
assert.match(partial.verdict.label, /unavailable/i);
const oneSided = grade({ roster_ids: [1, 2], adds: { 2: 1 }, draft_picks: [], created: 1740000000000, status_updated: 1740000000000 });
assert.ok(oneSided && oneSided.bucket === null && oneSided.anyMissingValue === true, 'single-sided trade has no complete bilateral price');
pass('priced trade path unchanged; partial and single-sided prices withhold grades');

for (const bad of [
  { valuedAt: 'trade', todaySignedPctDiff: NaN, fairness: { roster: 0, timeline: 0 }, combinedFitA: 0, combinedFitB: 0 },
  { valuedAt: 'trade', todaySignedPctDiff: null, fairness: { roster: 0, timeline: 0 }, combinedFitA: 0, combinedFitB: 0 },
  { valuedAt: 'trade', todaySignedPctDiff: 5, fairness: { roster: null, timeline: 0 }, combinedFitA: 0, combinedFitB: 0 },
  { valuedAt: 'trade', todaySignedPctDiff: 5, fairness: { roster: 0, timeline: 0 }, combinedFitA: NaN, combinedFitB: 0 },
  { valuedAt: 'trade', todaySignedPctDiff: 5, fairness: { roster: 0, timeline: 0 }, combinedFitA: 0, combinedFitB: 0, anyMissingValue: true }
]) assert.equal(V.todayGrade(bad), null, 'todayGrade unknown fixture ' + JSON.stringify(bad));
pass('todayGrade null/NaN/undefined gap and fit fixtures return unknown');

const gradesPage = read('trade_grades.html');
const priceRead = vm.runInNewContext(gradesPage.slice(gradesPage.indexOf('function priceRead('), gradesPage.indexOf('// Same fairness bar')) + ';priceRead', { Vault: V });
for (const [label, bucket, signed] of [['at today’s values', null, null], ['then', 'Fair', NaN], ['then', undefined, 5]]) {
  const text = strip(priceRead(label, bucket, signed));
  assert.match(text, /unavailable/i, 'priceRead says unavailable: ' + text);
  assert.match(text, /needs evidence/i, 'priceRead asks for evidence: ' + text);
  assert.ok(!/fair/i.test(text), 'priceRead never says Fair for unknown price: ' + text);
}
const pricedRead = strip(priceRead('then', 'Lopsided', 30));
assert.match(pricedRead, /Lopsided/);
assert.ok(!/unavailable/i.test(pricedRead));
assert.match(gradesPage, /Price unavailable/);
assert.match(gradesPage, /Needs evidence/);
assert.match(gradesPage, /price unavailable — needs evidence/);
assert.match(gradesPage, /priceKnown/);
assert.match(gradesPage, /synopsisColor\(synopsisWord\)/);
pass('Trade Grades priceRead and card markup show unavailable/needs evidence, never Fair');

/* ---- A01 / P-01: lifecycle acceptance setup keeps all five assertions ---- */
const harness = read('scripts/check-vault46-browser.cjs');
assert.match(harness, /const control = document\.getElementById\('loadLifecycleBenchmark'\)/);
assert.match(harness, /let d = control\.closest\('details'\)/);
assert.match(harness, /#lifecycleBenchmarkBody \[data-lifecycle-branching\]/);
assert.ok(!/lifecycleBranchingBenchmark/.test(harness), 'obsolete detail ID removed from harness');
for (const name of [
  'managers has stored-receipt branching benchmark control',
  'stored Skat Pack branching visualization renders',
  'all five benchmark assets appear in branching lanes',
  'package attribution, evidence classes and unresolved rights render',
  'no literal undefined/NaN and no horizontal overflow at 390px'
]) assert.ok(harness.includes(name), 'lifecycle assertion kept: ' + name);
pass('lifecycle harness opens every details ancestor, scopes to body, keeps five assertions');

/* ---- S3-03 / S4-14: research receipt matches current snapshot count ---- */
if (fs.existsSync(path.join(root, 'data/market-history/dynasty-intelligence-audit.json'))) {
  const audit = JSON.parse(read('data/market-history/dynasty-intelligence-audit.json'));
  const pick = audit.sources.find(s => s.id === 'pick-value-history');
  const snapshots = JSON.parse(read('data/pick-value-history.json')).snapshots.length;
  assert.ok(pick, 'pick-value-history source present in receipt');
  assert.equal(pick.snapshots, snapshots, 'receipt snapshot count matches pick history');
  assert.equal(pick.missingCalendarDays, 4);
  assert.equal(pick.duplicateDates, 0);
  assert.ok(!Number.isNaN(Date.parse(audit.builtAt)), 'receipt has a valid builtAt');
  pass('dynasty research audit receipt matches current pick snapshots');
}

/* ---- P-04 / ACC-01 / ACC-02 / P-03 / VIS-01 ---- */
const di = read('dynasty-intelligence.js'), css = read('vault.css'), teamPage = read('team-analyzer.html');
assert.match(di, /class="vault-table-wrap mt-3" tabindex="0" role="region" aria-label="Position value shares table\. Scroll sideways to see all columns\."/);
assert.match(di, /class="vault-scroll-hint" hidden>Scroll sideways to see all columns →/);
assert.match(di, /function syncScrollRegions\(/);
assert.match(css, /\.vault-table-wrap:focus-visible/);
assert.match(css, /\.vault-scroll-hint \[hidden\]|\.vault-scroll-hint\[hidden\]/);
assert.match(css, /\.vault-scroll-hint \{/);
assert.match(teamPage, /DynastyIntelligence\.syncScrollRegions\(cpBox\)/);
assert.match(teamPage, /syncConstructionScrollHint/);
pass('scrollable table region, keyboard focus style and visible cue markup present');

if (fs.existsSync(path.join(root, 'commissioner-transition.js')) && fs.existsSync(path.join(root, 'transition.html'))) {
  const T = require(path.join(root, 'commissioner-transition.js'));
  const base = {
    teams: [{ rosterId: 1, teamName: 'Alpha', plist: [
      { id: 'a', name: 'Null', pos: 'RB', value: null }, { id: 'b', name: 'Bool', pos: 'WR', value: false },
      { id: 'c', name: 'Zero', pos: 'TE', value: 0 }, { id: 'd', name: 'ZeroStr', pos: 'QB', value: '0' },
      { id: 'e', name: 'Str', pos: 'WR', value: '1234' }
    ], picks: [{ season: 2027, round: 1, original: 1, value: null }] }],
    league: { season: 2026, roster_positions: ['QB', 'BN'] }, slots: ['QB']
  };
  const state = T.emptyState();
  state.rookies = [
    { pickKey: 'pick:2027-1-1', id: 'p1', name: 'Nulls', pos: 'RB', age: null, value: null, ppg: null },
    { pickKey: 'pick:2027-1-2', id: 'p2', name: 'Omitted', pos: 'WR' },
    { pickKey: 'pick:2027-1-3', id: 'p3', name: 'Zeros', pos: 'TE', age: 0, value: 0, ppg: 0 },
    { pickKey: 'pick:2027-1-4', id: 'p4', name: 'Strings', pos: 'QB', age: '25', value: '3000', ppg: '12.5' },
    { pickKey: 'pick:2027-1-5', id: 'p5', name: 'Empty', pos: 'QB', age: '', value: ' ', ppg: 'abc' }
  ];
  const round = T.parseState(T.serializeState(state));
  assert.equal(round.ok, true);
  assert.deepEqual(round.state.rookies[0], { pickKey: 'pick:2027-1-1', id: 'p1', name: 'Nulls', pos: 'RB', age: null, value: null, ppg: null });
  for (const key of ['age', 'value', 'ppg']) assert.equal(key in round.state.rookies[1], false, 'omitted stays absent: ' + key);
  assert.deepEqual(round.state.rookies[2], { pickKey: 'pick:2027-1-3', id: 'p3', name: 'Zeros', pos: 'TE', age: 0, value: 0, ppg: 0 });
  assert.deepEqual(round.state.rookies[4], { pickKey: 'pick:2027-1-5', id: 'p5', name: 'Empty', pos: 'QB', age: '', value: ' ', ppg: 'abc' });
  const built = T.buildTransition(round.state, base);
  const rookies = built.transition.rookieDraftBeforeDispersal;
  for (const key of ['age', 'value', 'ppg']) {
    assert.equal(key in rookies[0].player, false, 'null stays unknown: ' + key);
    assert.equal(key in rookies[1].player, false, 'omitted stays absent: ' + key);
    assert.equal(key in rookies[4].player, false, 'blank/word stays unknown: ' + key);
  }
  assert.equal(rookies[2].player.age, 0); assert.equal(rookies[2].player.value, 0); assert.equal(rookies[2].player.ppg, 0);
  assert.equal(rookies[3].player.age, 25); assert.equal(rookies[3].player.value, 3000); assert.equal(rookies[3].player.ppg, 12.5);
  state.dissolve = ['1'];
  assert.deepEqual(T.dissolvedAssets(base, state).map(a => ({ name: a.name, value: a.value })), [
    { name: 'Null', value: null }, { name: 'Bool', value: null }, { name: 'Zero', value: 0 },
    { name: 'ZeroStr', value: 0 }, { name: 'Str', value: 1234 }, { name: '2027 R1 · original 1', value: null }
  ]);
  assert.equal(T.parseState(T.serializeState(state)).state.rookies[0].age, null);
  assert.equal(T.parseState(T.serializeState(state)).state.rookies[2].age, 0);
  pass('transition missing-vs-zero fixture: null/omitted unknown, real 0 stays 0');

  const tr = read('transition.html');
  assert.match(tr, /<div id="ctBaselineTable" class="ct-table-wrap" tabindex="0" role="region" aria-label="Baseline snapshot table\. Scroll sideways to see all columns\." aria-live="off"><\/div>/);
  assert.match(tr, /<p class="ct-scroll-hint" id="ctBaselineScrollHint" hidden>Scroll sideways to see all columns →<\/p>/);
  assert.match(tr, /function ownerDisplay\(ownerId, ownerName\)/);
  assert.match(tr, /ownerName: t\.username \|\| ''/);
  assert.match(tr, /ownerDisplay\(t\.ownerId, t\.ownerName\)/);
  assert.match(tr, /ownerDisplay\(t\.ownerId, teamOwnerName\(t\.ownerId\)\)/);
  assert.match(tr, /if \(\/\^\\d\{12,\}\$\/\.test\(id\)\) return 'Manager name unavailable'/);
  assert.ok(!/esc\(t\.ownerId == null \? '—' : t\.ownerId\)/.test(tr), 'baseline no longer prints raw owner IDs');
  assert.ok(!/esc\(t\.ownerId == null \? 'vacant' : t\.ownerId\)/.test(tr), 'after table no longer prints raw owner IDs');
  assert.match(tr, /value="\$\{esc\(r\.age \?\? ''\)\}"/);
  assert.match(tr, /value="\$\{esc\(r\.value \?\? ''\)\}"/);
  assert.match(tr, /value="\$\{esc\(r\.ppg \?\? ''\)\}"/);
  assert.match(tr, /function syncScrollRegions\(/);
  assert.match(tr, /\.ct-table-wrap:focus-visible/);
  assert.match(tr, /\.ct-scroll-hint\[hidden\]/);
  const rp = read('roster-plan.js');
  assert.match(rp, /summary class="cursor-pointer text-zinc-300" style="min-height:28px;display:flex;align-items:center;padding:3px 0"/);
  pass('transition owner display names, scroll regions and >=24px detail summaries');
}

console.log(`Phase 0 corrections: ${groups} groups passed.`);
