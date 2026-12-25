#!/usr/bin/env node
'use strict';
/* Historical evidence inventory for Dynasty Intelligence 3.0.
   Reads existing checked-in public files only. No network, no private DBs. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const text = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex');
const finite = Number.isFinite;
const issues = [];
const note = (source, msg) => issues.push({ source, issue: msg });
const iso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && finite(Date.parse(v));
const FORMATS = ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp'];
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/* Read player identity once. */
const sleeper = read('data/sleeper-players.json');
const skill = Object.entries(sleeper).filter(([, p]) => ['QB', 'RB', 'WR', 'TE'].includes(p.position));
const sleeperName = new Map(), nameToId = new Map();
for (const [id, p] of skill) {
  const name = norm((p.first_name || '') + ' ' + (p.last_name || ''));
  if (name) { sleeperName.set(String(id), name); if (!nameToId.has(name)) nameToId.set(name, String(id)); }
}
const sources = [];

/* 1. Archive lookup indexes. */
let lookupTotal = { seasons: 0, sourceTrades: 0, indexedTrades: 0, omittedTrades: 0, pickKeyOccurrences: 0, resolvedKeyOccurrences: 0, unresolvedPlayerKeyOccurrences: 0, malformedExamples: 0 };
for (const year of [2024, 2025, 2026, 2027]) {
  const file = 'data/market-history/archive-lookup/' + year + '.json';
  if (!fs.existsSync(path.join(ROOT, file))) continue;
  const d = read(file); lookupTotal.seasons++;
  if (d.schema !== 1 || d.season !== year) note('archive-lookup/' + year, 'schema or season mismatch');
  if (d.indexedTrades + d.omittedTrades !== d.sourceTrades) note('archive-lookup/' + year, 'indexedTrades + omittedTrades != sourceTrades');
  if (d.indexedTrades > d.sourceTrades) note('archive-lookup/' + year, 'indexed exceeds source');
  if (!iso(d.firstDate) || !iso(d.lastDate) || d.firstDate > d.lastDate) note('archive-lookup/' + year, 'invalid date range');
  lookupTotal.sourceTrades += d.sourceTrades; lookupTotal.indexedTrades += d.indexedTrades; lookupTotal.omittedTrades += d.omittedTrades;
  const assets = d.assets || {};
  for (const key of Object.keys(assets)) {
    const isPick = /^p20\d{2}-\d{1,2}$/.test(key);
    if (isPick) lookupTotal.pickKeyOccurrences++;
    if (isPick) lookupTotal.resolvedKeyOccurrences++;
    else if (sleeperName.has(String(key))) lookupTotal.resolvedKeyOccurrences++; else lookupTotal.unresolvedPlayerKeyOccurrences++;
    const buckets = Array.isArray(assets[key]) ? assets[key] : null;
    if (!buckets || !buckets.length) { lookupTotal.malformedExamples++; continue; }
    for (const bucket of buckets) {
      const examples = Array.isArray(bucket) && Array.isArray(bucket[1]) ? bucket[1] : null;
      if (!examples || !Number.isInteger(bucket[0]) || bucket[0] < examples.length) { lookupTotal.malformedExamples++; continue; }
      for (const ex of examples) {
        const sides = [ex?.[2], ex?.[3]];
        if (!Array.isArray(ex) || ex.length < 4 || !iso(ex[0]) || !Array.isArray(ex[1]) || ex[1].length < 4 || ex[1].slice(0, 4).some(v => !finite(v)) || !sides.every(Array.isArray)) lookupTotal.malformedExamples++;
      }
    }
  }
  sources.push({ id: 'archive-lookup-' + year, file, kind: 'capped trade example index', season: year, builtAt: d.builtAt, digest: sha(file).slice(0, 16), sourceTrades: d.sourceTrades, indexedTrades: d.indexedTrades, omittedTrades: d.omittedTrades, dateRange: [d.firstDate, d.lastDate], indexedAssets: Object.keys(assets).length, exampleLimit: d.sampleLimit, scope: 'Lookup examples only; not full raw transactions and no league identifiers.' });
}
if (lookupTotal.malformedExamples) note('archive-lookup', lookupTotal.malformedExamples + ' malformed example rows');
sources.push({ id: 'archive-lookup-total', kind: 'summary', seasons: lookupTotal.seasons, sourceTrades: lookupTotal.sourceTrades, indexedTrades: lookupTotal.indexedTrades, omittedTrades: lookupTotal.omittedTrades, pickKeyOccurrences: lookupTotal.pickKeyOccurrences, resolvedKeyOccurrences: lookupTotal.resolvedKeyOccurrences, unresolvedPlayerKeyOccurrences: lookupTotal.unresolvedPlayerKeyOccurrences, malformedExamples: lookupTotal.malformedExamples, note: 'Key counts are summed across the four season files; the same asset can appear in several seasons.' });

/* 2. Comparable evidence (bounded deterministic public sample). */
const comp = { files: 0, rows: 0, mixedRows: 0, playerOnlyRows: 0, pricedRows: 0, observedRows: 0, repeatedPackageDates: 0, auditMismatches: 0, playerAssetOccurrences: 0, resolvedPlayerNames: 0, unresolvedPlayerNames: 0, pickAssetOccurrences: 0, invalidRows: 0 };
const compIds = new Set();
for (const year of [2024, 2025, 2026]) {
  const file = 'data/market-history/comparables/' + year + '.json';
  if (!fs.existsSync(path.join(ROOT, file))) { note('comparables/' + year, 'file missing'); continue; }
  const d = read(file); comp.files++;
  if (d.schema !== 1 || d.season !== year || !iso(d.builtAt)) note('comparables/' + year, 'schema/season/builtAt invalid');
  const seen = new Set();
  for (const r of d.rows || []) {
    comp.rows++;
    if (!Array.isArray(r) || r.length !== 8 || !iso(r[0]) || !Number.isInteger(r[1]) || r[1] < 0 || r[1] > 5 || !finite(r[2]) || !Number.isInteger(r[3]) || !Array.isArray(r[4]) || !Array.isArray(r[5]) || !r[4].length || !r[5].length) { comp.invalidRows++; continue; }
    const pick = x => typeof x === 'string' && /^p20\d{2}-\d{1,2}$/.test(x);
    const mixed = [...r[4], ...r[5]].some(pick);
    if (mixed) comp.mixedRows++; else comp.playerOnlyRows++;
    if (r[6] && r[6].every(v => finite(v) && v > 0)) comp.pricedRows++;
    if (r[7] && r[7].some(v => Array.isArray(v))) comp.observedRows++;
    for (const id of [...r[4], ...r[5]]) {
      if (pick(id)) { comp.pickAssetOccurrences++; continue; }
      comp.playerAssetOccurrences++;
      if (sleeperName.has(String(id))) comp.resolvedPlayerNames++; else comp.unresolvedPlayerNames++;
      compIds.add(String(id));
    }
    if (r[6] && (!r[6].every(v => finite(v) && v > 0))) note('comparables/' + year, 'invalid base price row');
    if (r[7] && !(Array.isArray(r[7]) && r[7].every(v => v == null || (Array.isArray(v) && v.length === 3 && v.every(finite))))) comp.invalidRows++;
    const key = [r[0], r[1], r[3], [...r[4]].sort().join(','), [...r[5]].sort().join(',')].join('|');
    if (seen.has(key)) comp.repeatedPackageDates++; else seen.add(key);
  }
  for (const a of d.audit || []) {
    const bad = !a || a.sample > 2000 || a.priced > a.sample || !Array.isArray(a.mature) || !Array.isArray(a.observed) || a.observed.some((n, i) => n > a.mature[i] || n > a.priced) || a.mature.some(n => n > a.sample);
    if (bad) comp.auditMismatches++;
  }
  sources.push({ id: 'comparables-' + year, file, kind: 'bounded comparable sample (bottom-k per format)', season: year, builtAt: d.builtAt, digest: sha(file).slice(0, 16), rows: d.rows?.length || 0, selector: d.selector, populationByFormat: (d.audit || []).map(a => ({ format: a.format, population: a.population, sample: a.sample, priced: a.priced, mature: a.mature, observed: a.observed })), omissionCount: d.omitted });
}
if (comp.invalidRows) note('comparables', comp.invalidRows + ' invalid rows');
if (comp.auditMismatches) note('comparables', comp.auditMismatches + ' audit coverage mismatches');
sources.push({ id: 'comparables-total', kind: 'summary', files: comp.files, rows: comp.rows, mixedRows: comp.mixedRows, playerOnlyRows: comp.playerOnlyRows, pricedRows: comp.pricedRows, observedRows: comp.observedRows, repeatedPackageDatesPossibleNotProven: comp.repeatedPackageDates, playerAssetOccurrences: comp.playerAssetOccurrences, resolvedPlayerNames: comp.resolvedPlayerNames, unresolvedPlayerNames: comp.unresolvedPlayerNames, distinctPlayerIds: compIds.size, pickAssetOccurrences: comp.pickAssetOccurrences, scope: 'Sample is selected without future outcomes; repeated package-date pairs can be distinct trades because league identifiers are omitted.' });

/* 3. Historical player and pick prices. */
let ph = null;
for (const fmt of FORMATS) {
  const file = 'data/history/players-' + fmt + '.json';
  if (!fs.existsSync(path.join(ROOT, file))) { note('players-' + fmt, 'file missing'); continue; }
  const d = read(file), dates = d.dates || [];
  let ascending = true, nullDeltas = 0, invalidRows = 0, observations = 0;
  for (let i = 1; i < dates.length; i++) if (!(Date.parse(dates[i]) > Date.parse(dates[i - 1]))) ascending = false;
  for (const row of Object.values(d.players || {})) {
    if (!Array.isArray(row) || row.length < 2 || !Number.isInteger(row[0]) || row[0] < 0 || row[0] >= dates.length || !finite(row[1])) { invalidRows++; continue; }
    let idx = row[0]; observations++;
    for (let k = 2; k < row.length; k++) { idx++; if (idx >= dates.length) break; if (row[k] === null) { nullDeltas++; continue; } if (!finite(row[k])) invalidRows++; else observations++; }
  }
  if (!ascending) note('players-' + fmt, 'dates not strictly increasing');
  const info = { id: 'players-history-' + fmt, file, kind: 'dated player market price history', updated: d.updated, digest: sha(file).slice(0, 16), dates: dates.length, firstDate: dates[0], lastDate: dates.at(-1), players: Object.keys(d.players || {}).length, observations, nullDeltasSkipped: nullDeltas, invalidRows };
  sources.push(info);
  if (fmt === 'sf_tep') ph = { ...info, dateSet: new Set(dates) };
}
const pickDoc = read('data/pick-value-history.json'), snaps = pickDoc.snapshots || [];
let pickAsc = true, pickDup = 0, pickNull = 0, missingSfTep = 0;
const pDates = [];
for (let i = 0; i < snaps.length; i++) {
  if (!iso(snaps[i].date)) note('pick-value-history', 'invalid snapshot date');
  if (i && snaps[i].date === snaps[i - 1].date) pickDup++;
  if (i && Date.parse(snaps[i].date) < Date.parse(snaps[i - 1].date)) pickAsc = false;
  pDates.push(snaps[i].date);
  if (!Object.keys(snaps[i].picks || {}).length) pickNull++;
  if (!Object.values(snaps[i].picks || {}).some(v => finite(v?.sf_tep) && v.sf_tep > 0)) missingSfTep++;
}
if (!pickAsc) note('pick-value-history', 'snapshot dates not ascending');
if (pickDup) note('pick-value-history', pickDup + ' duplicate dates');
const pSet = new Set(pDates), first = Date.parse(pDates[0]), last = Date.parse(pDates.at(-1));
const missingPickDays = [];
for (let t = first; t <= last; t += 86400000) { const s = new Date(t).toISOString().slice(0, 10); if (!pSet.has(s)) missingPickDays.push(s); }
const pickNotInPlayer = pDates.filter(d => !ph?.dateSet?.has(d)).length;
sources.push({ id: 'pick-value-history', file: 'data/pick-value-history.json', kind: 'dated pick tier price history', digest: sha('data/pick-value-history.json').slice(0, 16), snapshots: snaps.length, firstDate: pDates[0], lastDate: pDates.at(-1), ascending: pickAsc, duplicateDates: pickDup, emptySnapshots: pickNull, snapshotsWithoutSfTepValue: missingSfTep, missingCalendarDays: missingPickDays.length, missingDayExamples: [...new Set(missingPickDays)].slice(-6), pickDatesMissingFromPlayerHistory: pickNotInPlayer });
if (missingPickDays.length) note('pick-value-history', missingPickDays.length + ' calendar days with no pick snapshot within range');
if (pickNotInPlayer) note('pick-value-history', pickNotInPlayer + ' pick snapshot dates absent from sf_tep player history');

/* 4. Absolute market, projections, injury, weekly and player-season data. */
const weekly = [];
const wIndex = read('data/weekly/index.json');
for (const season of wIndex.seasons || []) {
  const file = 'data/weekly/' + season + '.json';
  if (!fs.existsSync(path.join(ROOT, file))) { note('weekly-' + season, 'file missing'); continue; }
  const d = read(file), teamWeeks = new Set();
  for (const t of Object.values(d.teams || {})) for (const w of Object.keys(t || {})) teamWeeks.add(Number(w));
  weekly.push({ season, players: Object.keys(d.players || {}).length, teams: Object.keys(d.teams || {}).length, statKeys: (d.keys || []).length, weeksPresent: [...teamWeeks].sort((a, b) => a - b), maxWeek: Math.max(0, ...teamWeeks), updated: d.updated, digest: sha(file).slice(0, 16) });
  if (d.season !== season) note('weekly-' + season, 'season field mismatch');
  sources.push({ id: 'weekly-' + season, file, kind: 'weekly player and team stats', digest: sha(file).slice(0, 16), players: weekly.at(-1).players, teams: weekly.at(-1).teams, statKeys: weekly.at(-1).statKeys, weeks: weekly.at(-1).weeksPresent.length, maxWeek: weekly.at(-1).maxWeek, updated: d.updated });
}
let injury = { lines: 0, invalidLines: 0, dates: [], statuses: {} };
const injText = text('data/history/injuries-2026.jsonl').trim().split('\n').filter(Boolean);
for (const line of injText) {
  injury.lines++;
  try { const o = JSON.parse(line); if (!iso(o.date) || !o.s || typeof o.s !== 'object') throw Error('shape'); injury.dates.push(o.date); for (const v of Object.values(o.s)) injury.statuses[v] = (injury.statuses[v] || 0) + 1; }
  catch (e) { injury.invalidLines++; }
}
injury.dates.sort();
if (injury.invalidLines) note('injuries-2026', injury.invalidLines + ' invalid JSONL lines');
sources.push({ id: 'injuries-2026', file: 'data/history/injuries-2026.jsonl', kind: 'dated player status snapshots', lines: injury.lines, invalidLines: injury.invalidLines, firstDate: injury.dates[0], lastDate: injury.dates.at(-1), dates: new Set(injury.dates).size, statuses: injury.statuses });

const ktc = read('data/ktc-values.json');
sources.push({ id: 'ktc-values', file: 'data/ktc-values.json', kind: 'current player and pick market values', updated: ktc.updated, players: ktc.players?.length || 0, picks: ktc.picks?.length || 0, formats: ['oneQB', 'sf', 'tep', 'tepp'] });
const proj = read('data/projections.json');
sources.push({ id: 'projections', file: 'data/projections.json', kind: 'Sleeper weekly-sum or season projections', season: proj.season, fromWeek: proj.fromWeek, updated: proj.updated, players: Object.keys(proj.players || {}).length });
const playerHistory = read('data/player-history.json');
let statRows = 0, playersWithSeasons = 0, missingPos = 0;
for (const p of Object.values(playerHistory.players || {})) { const years = Object.keys(p.seasons || {}); if (years.length) playersWithSeasons++; statRows += years.length; if (!p.pos) missingPos++; }
sources.push({ id: 'player-history', file: 'data/player-history.json', kind: 'historical player season stats', generatedAt: playerHistory.generatedAt, seasons: playerHistory.seasons?.length || 0, firstSeason: playerHistory.seasons?.[0], lastSeason: playerHistory.seasons?.at(-1), players: Object.keys(playerHistory.players || {}).length, playersWithSeasons, statRows, missingPosition: missingPos });
const rookieFiles = fs.readdirSync(path.join(ROOT, 'data/rookie-production'));
sources.push({ id: 'rookie-production', kind: 'rookie draft production shards', files: rookieFiles.length, examples: rookieFiles.slice(0, 6) });

/* 5. Aggregate research receipts and coverage validation. */
const team = read('data/market-history/team-outcomes.json');
let teamBad = 0, teamArithmetic = 0;
for (const r of team.rows || []) {
  const valid = finite(r.season) && FORMATS.includes(r.format) && [2, 4, 6, 8].includes(r.horizon) && r.sides >= 100 && r.leagues >= 30 && [r.beforePPG, r.afterPPG, r.deltaPPG, r.beforeWinRate, r.afterWinRate, r.deltaWinRate, r.meanWinsBefore, r.meanWinsAfter].every(finite) && r.beforeWinRate >= 0 && r.beforeWinRate <= 100 && r.afterWinRate >= 0 && r.afterWinRate <= 100;
  if (!valid) teamBad++;
  if (Number.isFinite(r.afterPPG - r.beforePPG - r.deltaPPG) && Math.abs(r.afterPPG - r.beforePPG - r.deltaPPG) > 0.03) teamArithmetic++;
  if (Math.abs(r.afterWinRate - r.beforeWinRate - r.deltaWinRate) > 0.03) teamArithmetic++;
}
if (teamBad) note('team-outcomes', teamBad + ' invalid rows');
if (teamArithmetic) note('team-outcomes', teamArithmetic + ' rows fail before+delta=after arithmetic');
sources.push({ id: 'team-outcomes', file: 'data/market-history/team-outcomes.json', kind: 'aggregate observed team outcome cohorts', builtAt: team.builtAt, digest: sha('data/market-history/team-outcomes.json').slice(0, 16), years: team.years, rows: team.rows?.length || 0, invalidRows: teamBad, arithmeticMismatches: teamArithmetic, coverage: team.coverage, suppressed: team.suppressed, granularity: 'Aggregate cohort only. No roster IDs, league IDs, transaction IDs or raw weekly rows.' });

const rel = read('data/market-history/relative-timing-summary.json');
const relStale = rel.builtAt < '2026-12-23T00:00:00Z';
sources.push({ id: 'relative-timing-summary', file: 'data/market-history/relative-timing-summary.json', kind: 'player-only market timing research receipt', builtAt: rel.builtAt, sourceCommit: rel.sourceCommit, sourceRun: rel.sourceRun, digest: sha('data/market-history/relative-timing-summary.json').slice(0, 16), playerOnly: true, mixedPackagesIncluded: false, archiveEntries: rel.archiveEntries, strictlyPriced: rel.strictlyPriced, counts: rel.counts, label: 'Older player-only receipt. Not a mixed-package result.', staleVsExactDateChange: relStale });
const fullStudy = read('data/market-history/dynasty-intelligence-full-study.json');
if (!fullStudy.validation?.passed) note('full-study-summary', 'validation did not pass');
const fullProv = fullStudy.provenance || {};
const fullRunId = fullProv.workflowRunId ?? null;
if (!fullProv.workflowRunId || !fullProv.artifactId || !fullProv.artifactDigest || !fullProv.sourceSha || !iso(fullProv.builtAt)) note('full-study-summary', 'incomplete run/artifact provenance');
if (fullProv.workflowRunId == null) note('full-study-summary', 'run id unavailable');
const fullCensus = Array.isArray(fullStudy.census) ? fullStudy.census : [];
const fcTotals = fullCensus.reduce((a, x) => ({ entries: a.entries + (x.entries || 0), valid: a.valid + (x.valid || 0), invalid: a.invalid + (x.invalid || 0), priced: a.priced + (x.priced || 0), missingPrice: a.missingPrice + (x.missingPrice || 0) }), { entries: 0, valid: 0, invalid: 0, priced: 0, missingPrice: 0 });
const fullCounts = fullStudy.relativeTimingCounts || {};
const fullPricePct = (n, d) => Number.isFinite(n) && Number.isFinite(d) && d > 0 ? Math.round(1e6 * n / d) / 1e4 : null;
const fullPriceDenoms = { ...fcTotals, pricedPctOfValid: fullPricePct(fcTotals.priced, fcTotals.valid), pricedPctOfArchive: fullPricePct(fcTotals.priced, fcTotals.entries) };
const fullQualDenoms = { packages: fullCounts.packages ?? null, qualified: fullCounts.qualified ?? null, qualificationPct: fullPricePct(fullCounts.qualified, fullCounts.packages), missingBase: fullCounts.missingBase ?? null, missingPrior: fullCounts.missingPrior ?? null, weakSignal: fullCounts.weakSignal ?? null };
if (fullPriceDenoms.priced + fullPriceDenoms.missingPrice !== fullPriceDenoms.valid) note('full-study-summary', 'census priced/missing denominators do not reconcile');
if (fullQualDenoms.packages != null && fullQualDenoms.packages - fullQualDenoms.missingBase - fullQualDenoms.missingPrior - fullQualDenoms.weakSignal !== fullQualDenoms.qualified) note('full-study-summary', 'relative-timing qualification denominator does not reconcile');
sources.push({ id: 'full-completed-trade-study-summary', file: 'data/market-history/dynasty-intelligence-full-study.json', kind: 'validated aggregate summary of run ' + (fullRunId ?? 'unknown') + ' artifact', generatedAt: fullStudy.generatedAt, digest: sha('data/market-history/dynasty-intelligence-full-study.json').slice(0, 16), sourceRun: fullRunId, artifactId: fullProv.artifactId ?? null, artifactDigest: fullProv.artifactDigest ?? null, artifactBuiltAt: fullProv.builtAt ?? null, extractedJsonSha256: fullProv.extractedJsonSha256 ?? null, validationPassed: fullStudy.validation.passed === true, validationChecks: fullStudy.validation.checks || [], rawArchiveRowsCommitted: false, packages: fullCounts.packages ?? null, qualified: fullCounts.qualified ?? null, mixedPackages: fullCounts.mixedPackages ?? null, mixedQualified: fullCounts.byMix?.mixed?.qualified ?? null, priceDenominators: fullPriceDenoms, relativeTimingDenominators: fullQualDenoms, label: 'Full per-season archive scan aggregate. Same-date priced entries and relative-timing qualified entries are separate coverage subsets, not the complete population. No raw rows.' });

const findings = read('data/market-history/findings.json');
sources.push({ id: 'findings', file: 'data/market-history/findings.json', kind: 'older aggregate strategy research receipt', updated: findings.updated, seasons: (findings.crawled || []).map(c => c.season), trades: (findings.crawled || []).reduce((n, c) => n + c.trades, 0), leagues: (findings.crawled || []).reduce((n, c) => n + c.leagues, 0), pathCohorts: findings.paths?.length || 0, activityCohorts: findings.activity?.length || 0, overpayCohorts: findings.overpay?.length || 0, label: 'Aggregate descriptive receipt dated 2026-11-05; not a new mixed-package or causal result.' });

const peer = read('data/market-history/peer-baseline.json');
sources.push({ id: 'peer-baseline', file: 'data/market-history/peer-baseline.json', kind: 'peer percentile baseline grids', updated: peer.updated, formats: Object.keys(peer).filter(k => k !== 'updated'), keysPerFormat: Object.fromEntries(Object.entries(peer).filter(([k, v]) => k !== 'updated' && v && typeof v === 'object').map(([k, v]) => [k, Object.keys(v)])) });

const control = read('data/market-history/control-research-summary.json');
sources.push({ id: 'control-research-summary', file: 'data/market-history/control-research-summary.json', kind: 'public research freshness summary', builtAt: control.builtAt, comparables: control.comparables?.length || 0, issues: control.issues?.length || 0, scope: control.scope });

/* 6. Joins actually supported by checked-in evidence. */
const joins = [
  { join: 'Comparable/archive player ID -> Sleeper player name', available: true, evidence: comp.resolvedPlayerNames + '/' + comp.playerAssetOccurrences + ' sampled player occurrences resolved (' + comp.unresolvedPlayerNames + ' unresolved; ' + comp.pickAssetOccurrences + ' pick tokens).' },
  { join: 'Player ID -> dated player price history', available: true, evidence: 'Sleeper ID resolves to normalized name, then data/history/players-<format>.json. ' + (ph ? ph.players + ' players in sf_tep, ' + ph.dates + ' dates.' : 'History file missing.') },
  { join: 'Pick token pYYYY-R -> dated pick tier price history', available: true, partial: true, evidence: 'Pick tokens are round-level; historical snapshots carry early/mid/late tiers. Exact fixed-slot mapping requires trade-date slot evidence. ' + snaps.length + ' snapshots.' },
  { join: 'Transaction ID -> weekly roster/lineup/production', available: false, evidence: 'Raw Sleeper transactions, matchups and leagues are not checked in. Aggregate comparables have no transaction or league identifiers. A single public league case can be reconstructed through public Sleeper reads.' },
  { join: 'Transaction -> franchise ownership / manager spells', available: false, evidence: 'No raw owner history is checked in. Public roster/user snapshots can support one-league cases; franchise renewal requires corroborating evidence.' },
  { join: 'Weekly scoring -> lineup assignment -> counterfactual wins', available: false, evidence: 'Weekly player/team stats are checked in, but per-league rosters, matchups, slots and ownership are not. Use the browser league loader or a sourced single-league case.' },
  { join: 'Draft result -> rookie conversion -> production', available: 'partial', evidence: 'rookie-production shards and player-history exist; exact pick-to-draft custody is not in checked-in raw transactions. Keep unresolved rights withheld.' },
  { join: 'Coverage across formats, league sizes and scoring', available: 'partial', evidence: 'Comparables cover six formats; team-outcomes cover six formats. League sizes and median settings are represented only in aggregate team-outcome shapes, not raw joins.' }
];

const eligibility = {
  definitions: {
    A: 'Priced at trade date with dated market evidence, verified roster replay and verified competitive result. Supports market, lineup and result evidence separately.',
    B: 'Priced at trade date with dated market evidence and verified roster replay, without a verified title result. Supports market, timing and roster/production evidence.',
    C: 'Priced at trade date with dated market evidence only. Supports market retention/timing summaries; never claimed as lineup or causal evidence.',
    D: 'Unpriced, missing identity or undated evidence. Withheld from package comparisons and not counted as zero.'
  },
  publicEvidenceSupports: [
    'Cohort-level market retention and relative timing from bounded comparables, the older player-only receipt, and the validated aggregate summary of full run ' + (fullRunId ?? 'unknown') + ' (pooled and mixed-package coverage, league-holdout descriptive rates).',
    'Aggregate observed team scoring/win-rate changes from team-outcomes (association, not causal).',
    'Single-league roster timeline, trade chains, weekly roster evolution, lineup efficiency, schedule luck and report cards when loaded from public Sleeper data or supplied raw snapshots.',
    'Player season production context from player-history and weekly stats.'
  ],
  publicEvidenceCannotSupportAlone: [
    `Claims about unpriced archived entries: same-date positive two-sided pricing covers ${fullPriceDenoms.priced.toLocaleString()} of ${fullPriceDenoms.valid.toLocaleString()} valid packages (${fullPriceDenoms.pricedPctOfValid}%); a separate relative-timing filter also needs a prior-day baseline and non-weak spread, leaving ${(fullQualDenoms.qualified ?? 0).toLocaleString()} of ${(fullQualDenoms.packages ?? 0).toLocaleString()} packages qualified (${fullQualDenoms.qualificationPct}%). The full archive was scanned (${fullPriceDenoms.entries.toLocaleString()} entries), but raw rows are not checked in; priced and qualified outcome cohorts are coverage subsets.`,
    'Exact pick-to-player conversion for every archived trade without raw draft/custody records.',
    'Manager-specific credit from franchise totals without corroborated identity links.',
    'Causal win/title attribution from aggregate team-outcome deltas or from trade cohort timing.',
    'Mixed-package production, roster, manager or draft-conversion outcomes from the timing study; it contains relative market timing only, and no actionable timing signal is promoted.'
  ]
};

const output = {
  schema: 1,
  kind: 'dynasty-intelligence-evidence-audit',
  builtAt: new Date().toISOString(),
  coverageTiers: eligibility.definitions,
  sources, joins, eligibility,
  checks: { issues, issueCount: issues.length, missingRawArchives: true, fullArchiveAggregateValidated: fullStudy.validation?.passed === true, fullArchiveRunId: fullRunId, fullArchiveProvenanceComplete: !!(fullProv.workflowRunId && fullProv.artifactId && fullProv.artifactDigest && fullProv.sourceSha && iso(fullProv.builtAt)), fullArchivePriceDenominators: fullPriceDenoms, fullArchiveQualificationDenominators: fullQualDenoms, privateDatabasesPresent: false, checkedInSeasonArchives: 0, externalCalls: 0 },
  method: 'Directory inventory and schema checks of checked-in public files. Counts are descriptive; no sampling, no inferred joins and no fabricated coverage.'
};
const dest = path.join(ROOT, 'data/market-history/dynasty-intelligence-audit.json');
fs.writeFileSync(dest + '.tmp', JSON.stringify(output)); fs.renameSync(dest + '.tmp', dest);
console.log('Dynasty evidence audit: ' + sources.length + ' sources, ' + issues.length + ' issues, ' + comp.rows + ' comparable rows, ' + rel.counts.playerOnly + ' player-only receipt packages, ' + team.rows.length + ' team outcome cohorts.');
if (issues.length) { console.log('Issues:'); for (const x of issues.slice(0, 20)) console.log(' - ' + x.source + ': ' + x.issue); }
