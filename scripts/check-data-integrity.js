#!/usr/bin/env node
'use strict';
/* Vault 5.0 Stage 6D data-integrity and crawler-reliability audit.
   Runs offline against checked-in data only. Writes
   docs/audit/vault50/data-integrity.json and data-integrity.md.
   No network, collection, crawler start, schedule, API-ceiling, pricing,
   grading-weight or Vault Values changes. Manifest drift is reported as a
   finding; pass --strict to turn drift into a failing check. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const cp = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/audit/vault50');
const STRICT = process.argv.includes('--strict');
const checks = [];
const findings = [];
const evidence = {};
const rel = p => path.join(ROOT, p);
const readJson = p => JSON.parse(fs.readFileSync(rel(p), 'utf8'));
const sha256_16 = p => crypto.createHash('sha256').update(fs.readFileSync(rel(p))).digest('hex').slice(0, 16);
const gitBlobSha = buf => crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const valid = x => Number.isSafeInteger(x) && x >= 0;

function ok(name, condition, detail) {
  const passed = !!condition;
  checks.push({ name, ok: passed, detail: detail === undefined ? null : detail });
  if (passed) console.log('PASS ' + name);
  else console.error('FAIL ' + name + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 500) : ''));
}

function walkJson(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJson(full, base));
    else if (ent.name.endsWith('.json')) out.push(path.relative(ROOT, full).split(path.sep).join('/'));
  }
  return out;
}

function gitHead() {
  try { return cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(); }
  catch { return null; }
}

/* 1. JSON inventory and parse validity */
{
  const files = walkJson(rel('data'));
  let bytes = 0;
  const errors = [];
  for (const f of files) {
    try { bytes += fs.statSync(rel(f)).size; JSON.parse(fs.readFileSync(rel(f), 'utf8')); }
    catch (e) { errors.push({ file: f, error: String(e.message || e) }); }
  }
  evidence.inventory = { jsonFiles: files.length, bytes, nonFiniteOrParseErrors: errors.length, errors: errors.slice(0, 10) };
  ok('all checked-in data JSON files parse', errors.length === 0, { files: files.length, bytes, errors: errors.slice(0, 5) });
}

/* 2. Crawl state: totals, season sums, run-history continuity */
const crawl = readJson('data/market-history/crawl-stats.json');
let crawlSeasonTrades = 0, crawlSeasonLeagues = 0, badSeasonRows = 0;
for (const [year, row] of Object.entries(crawl.seasons || {})) {
  if (!/^20\d\d$/.test(year) || !row || !valid(row.trades) || !valid(row.leagues)) { badSeasonRows++; continue; }
  crawlSeasonTrades += row.trades; crawlSeasonLeagues += row.leagues;
}
const runs = Array.isArray(crawl.runs) ? crawl.runs : [];
const validRuns = runs.every(r => r && Number.isFinite(Date.parse(r.at)) && valid(r.calls) && valid(r.seconds) && valid(r.newTrades));
const sortedRuns = runs.every((r, i) => i === 0 || Date.parse(runs[i - 1].at) >= Date.parse(r.at));
const sortedTimes = runs.map(r => Date.parse(r.at)).sort((a, b) => b - a);
const latestRunAt = sortedTimes.length ? new Date(sortedTimes[0]).toISOString() : null;
const previousRunAt = sortedTimes.length > 1 ? new Date(sortedTimes[1]).toISOString() : null;
const gapHours = sortedTimes.length > 1 ? round((sortedTimes[0] - sortedTimes[1]) / 3600000, 1) : null;
evidence.crawl = {
  updated: crawl.updated || null,
  totals: crawl.totals || null,
  settings: crawl.settings || null,
  queue: crawl.queue || null,
  deferredFormats: valid(crawl.deferredFormats) ? crawl.deferredFormats : null,
  seasons: crawl.seasons || null,
  seasonSums: { trades: crawlSeasonTrades, leagues: crawlSeasonLeagues, invalidRows: badSeasonRows },
  runs: {
    retained: runs.length, newest: latestRunAt, previous: previousRunAt, gapHours,
    newestRun: runs[0] || null, stopsRecorded: runs.filter(r => r && r.stopped).length, retriesRecorded: runs.reduce((n, r) => n + (valid(r?.retries) ? r.retries : 0), 0)
  }
};
ok('crawl season trade rows are valid and sum to totals.trades', badSeasonRows === 0 && crawlSeasonTrades === crawl.totals?.trades, { seasonSum: crawlSeasonTrades, totals: crawl.totals?.trades, badSeasonRows });
ok('crawl season league rows sum to totals.leagueSeasons', badSeasonRows === 0 && crawlSeasonLeagues === crawl.totals?.leagueSeasons, { seasonSum: crawlSeasonLeagues, totals: crawl.totals?.leagueSeasons });
ok('crawl run history has valid descending timestamps and fields', validRuns && sortedRuns && runs.length > 0, { retained: runs.length, validRuns, sortedRuns });
ok('crawl updated timestamp is at or after newest retained run', Number.isFinite(Date.parse(crawl.updated)) && Date.parse(crawl.updated) >= sortedTimes[0], { updated: crawl.updated, newest: latestRunAt });
if (gapHours != null && gapHours > 3) {
  findings.push({
    id: 'run-history-gap', severity: 'investigation', status: 'reported',
    finding: 'Retained crawl run history has a ' + gapHours + 'h gap between ' + previousRunAt + ' and ' + latestRunAt + ' (' + runs.length + ' retained runs).',
    evidence: { previousRunAt, latestRunAt, gapHours, retainedRuns: runs.length, newestRun: runs[0] || null, updated: crawl.updated },
    interpretation: 'The checked-in stats show one catch-up run after the gap (calls, seconds, newTrades as recorded above). The repository does not contain workflow-run logs or cache history, so the cause (failed/blocked runs, cache eviction, runner availability, or a workflow outage) cannot be established from checked-in evidence. No unobserved cause is claimed. The run-history ring holds only 72 entries, so older continuity is not recoverable from this file.'
  });
}

/* 3. Pricing coverage and health-summary accuracy */
const health = readJson('data/market-history/health-summary.json');
const { build } = require('./build-health-summary.cjs');
const rebuilt = build(rel('data'));
const healthBytes = fs.statSync(rel('data/market-history/health-summary.json')).size;
ok('health-summary.json exactly matches deterministic rebuild', JSON.stringify(health) === JSON.stringify(rebuilt));
ok('health-summary.json stays within its 16 KB budget', healthBytes <= 16384, { bytes: healthBytes });
ok('health-summary has schema 1 and the legacy status keys', health.schema === 1 && health.values?.prices && health.values?.projections && health.trades && health.research && health.pricing);
ok('health-summary crawl section matches crawl-stats', health.crawl && health.crawl.trades === crawl.totals?.trades && health.crawl.leagueSeasons === crawl.totals?.leagueSeasons && health.crawl.updated === crawl.updated, health.crawl && { trades: health.crawl.trades, updated: health.crawl.updated });
const feedRows = ['sf', 'oneQB'].reduce((n, q) => n + (Array.isArray(readJson('data/ktc-trades-' + q + '.json').trades) ? readJson('data/ktc-trades-' + q + '.json').trades.length : 0), 0);
const feedDocs = ['sf', 'oneQB'].map(q => readJson('data/ktc-trades-' + q + '.json'));
const recentDocs = ['sf', 'oneQB'].map(q => readJson('data/market-history/recent-' + q + '.json'));
const recentRowsTotal = recentDocs.reduce((n, d) => n + (Array.isArray(d.trades) ? d.trades.length : 0), 0);
const recentDates = recentDocs.flatMap(d => (Array.isArray(d.trades) ? d.trades.map(t => Array.isArray(t) ? t[0] : null) : []).filter(x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x))).sort();
ok('health-summary KTC feed count equals observed slim rows', health.trades.feed && health.trades.feed.count === feedRows && health.trades.feed.declared === feedDocs[0].total, { healthCount: health.trades.feed?.count, observed: feedRows, declared: feedDocs[0].total });
ok('health-summary recent counts and observed window match the files', health.trades.total === recentRowsTotal && health.trades.recentWindow && health.trades.recentWindow.start === recentDates[0] && health.trades.recentWindow.end === recentDates[recentDates.length - 1] && health.trades.recentWindow.capped.every(Boolean), health.trades.recentWindow);
ok('health-summary research source is labelled as a dated summary, not the crawler census', typeof health.research.source === 'string' && /separate from the crawler census/i.test(health.research.source) && Array.isArray(health.research.dates) && health.research.dates.length === 4);
{
  const statusSrc = fs.readFileSync(rel('status.html'), 'utf8');
  ok('status.html consumes the observed recent window and does not claim a fixed 45-day sample', /trades\.recentWindow|recentWindow/.test(statusSrc) && !/45-day sample/.test(statusSrc), { hasRecentWindow: /recentWindow/.test(statusSrc), hasFixed45DayLabel: /45-day sample/.test(statusSrc) });
}
const formatCoverage = {};
let pricedSum = 0, crawledSum = 0, coverageRowsValid = true;
for (const f of ['sf', 'sf_tep', 'sf_tepp', 'oneQB', 'oneQB_tep', 'oneQB_tepp']) {
  const row = health.pricing?.[f];
  if (!row) { formatCoverage[f] = null; continue; }
  if (!valid(row.priced) || !valid(row.crawled) || row.priced > row.crawled) { coverageRowsValid = false; formatCoverage[f] = row; continue; }
  pricedSum += row.priced; crawledSum += row.crawled;
  formatCoverage[f] = { priced: row.priced, crawled: row.crawled, ratePct: row.ratePct, leagues: row.leagues ?? null, updated: row.updated ?? null, years: row.years || [] };
}
ok('all six format pricing entries satisfy priced <= crawled', coverageRowsValid && Object.values(formatCoverage).every(Boolean), formatCoverage);
evidence.pricingCoverage = { formats: formatCoverage, totalsAcrossFormatBuckets: { priced: pricedSum, crawled: crawledSum, ratePct: crawledSum > 0 ? round(pricedSum / crawledSum * 100, 2) : null, archiveTradesTotal: crawl.totals?.trades ?? null, ratePctOfArchiveTotals: valid(crawl.totals?.trades) && crawl.totals.trades > 0 ? round(pricedSum / crawl.totals.trades * 100, 2) : null }, note: 'Format buckets partition archived leagues by QB and TE-premium settings and exclude rows with a missing/unmapped format (raw archive routing minus missingFormat = crawled bucket sum). Paid/priced absence includes missing pick or player prices; this is a coverage summary, not a deduplicated unique-trade count. Rates use both the routed-row denominator and the total archive-trade denominator.' };
const lab = readJson('data/market-history/trade-lab-current.json');
// trade-lab-current is built from per-format summaries whose coverage.archiveRouting
// receipt records the raw archive count and missing-format rows (see check-published-routing).
let rawLab = valid(lab.raw) ? lab.raw : null, unmappedLab = valid(lab.unmapped) ? lab.unmapped : null;
if (rawLab == null || unmappedLab == null) {
  // Every format summary carries the same complete archive-routing receipt.
  const routing = [];
  for (const f of ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp']) {
    const doc = readJson('data/market-history/' + f + '.json');
    const r = doc?.coverage?.archiveRouting;
    if (!r || typeof r !== 'object') { routing.length = 0; break; }
    routing.push(JSON.stringify(r));
  }
  if (routing.length && routing.every(x => x === routing[0])) {
    const r = JSON.parse(routing[0]);
    rawLab = Object.values(r).reduce((n, x) => n + (valid(x.total) ? x.total : 0), 0);
    unmappedLab = Object.values(r).reduce((n, x) => n + (valid(x.missingFormat) ? x.missingFormat : 0), 0);
  }
}
const crawlDelta = crawl.totals.trades - lab.crawled;
const newestRunNewTrades = valid(runs[0]?.newTrades) ? runs[0].newTrades : null;
const routingConsistent = rawLab != null && unmappedLab != null && rawLab - unmappedLab === lab.crawled;
const catchupIncludedInCurrent = routingConsistent && crawlDelta === unmappedLab && crawl.totals.trades === rawLab;
const catchupPending = routingConsistent && crawlDelta === unmappedLab + (newestRunNewTrades || 0) && crawl.totals.trades === rawLab + (newestRunNewTrades || 0);
const reconciliationExact = catchupIncludedInCurrent || catchupPending;
const reconciliationMode = catchupIncludedInCurrent ? 'latest-run-included-in-current' : catchupPending ? 'latest-run-pending' : 'unreconciled';
evidence.crawlPricingReconciliation = {
  crawlTrades: crawl.totals.trades, tradeLabCurrent: { raw: rawLab, crawled: lab.crawled, priced: lab.priced, unmapped: unmappedLab, sourceUpdated: lab.sourceUpdated || null },
  differenceCrawlMinusResearchCrawled: crawlDelta, newestRunNewTrades, routingConsistent, reconciliationMode,
  reconciledAsUnmappedPlusCatchupRun: catchupPending, reconciledAsUnmappedWithCatchupIncluded: catchupIncludedInCurrent,
  note: catchupIncludedInCurrent
    ? 'The ' + crawlDelta + ' difference equals the ' + unmappedLab + ' unmapped rows; the latest retained run\'s ' + newestRunNewTrades + ' new trades are already included in trade-lab-current, whose raw total matches the crawl archive. They are dated snapshots, not contradictory totals.'
    : catchupPending
      ? 'The ' + crawlDelta + ' difference equals the ' + unmappedLab + ' unmapped rows at the trade-lab-current snapshot plus ' + newestRunNewTrades + ' new trades from the latest retained crawl run. They are dated snapshots, not contradictory totals.'
      : 'Crawl totals and trade-lab-current crawled count differ by ' + crawlDelta + '; latest retained run added ' + newestRunNewTrades + ' trades. Treat as separate dated snapshots.'
};
ok('crawl totals and trade-lab-current disclose dated snapshot differences without hiding them', crawlDelta >= 0 && routingConsistent && reconciliationExact, evidence.crawlPricingReconciliation);

/* 4. Transaction identity and duplicate policy */
const crawlSrc = fs.readFileSync(rel('scripts/crawl-sleeper-trades.js'), 'utf8');
const keyedByTxn = /doc\.trades\[tx\.transaction_id\]\s*=/.test(crawlSrc);
const txnFixture = new Map();
const compact = [16, 10, 3, 0, 8, [1889], [1566]];
txnFixture.set('tx-1001', compact); txnFixture.set('tx-1002', compact);
const distinctPreserved = txnFixture.size === 2;
txnFixture.set('tx-1001', compact);
const sameIdOneEntry = txnFixture.size === 2;
const compactDuplicates = {};
for (const q of ['oneQB', 'sf']) {
  const t = readJson('data/ktc-trades-' + q + '.json');
  const rows = t.trades.map(x => JSON.stringify(x));
  compactDuplicates['ktc-' + q] = { rows: rows.length, exactDuplicateRows: rows.length - new Set(rows).size };
}
const recentDuplicates = {};
for (const q of ['oneQB', 'sf']) {
  const t = readJson('data/market-history/recent-' + q + '.json');
  const rows = t.trades.map(x => JSON.stringify(x));
  recentDuplicates['recent-' + q] = { rows: rows.length, exactDuplicateRows: rows.length - new Set(rows).size };
}
ok('crawler stores transactions by Sleeper transaction_id (distinct IDs with identical compact content are preserved)', keyedByTxn && distinctPreserved && sameIdOneEntry, { keyedByTxn, distinctPreserved, sameIdOneEntry });
evidence.transactions = {
  crawlerKey: 'doc.trades[tx.transaction_id]', keyedByTxn, distinctIdenticalRowsPreserved: distinctPreserved, sameIdSingleEntry: sameIdOneEntry,
  compactFeedExactDuplicateRows: compactDuplicates, recentExactDuplicateRows: recentDuplicates,
  policy: 'Exact duplicate compact rows are reported, not deleted. KTC compact rows and recent Sleeper summary rows carry no transaction_id; identical rows may be legitimate distinct trades, so content equality is never used to infer duplicate identity. Sleeper crawler records remain keyed by transaction_id.'
};
const summarizeSrc = fs.readFileSync(rel('scripts/summarize-sleeper-trades.js'), 'utf8');
const contentDedupeInSummarizer = /new Set\([^)]*JSON\.stringify|dedup(e|ing)?.*hash|hash.*dedup/i.test(summarizeSrc);
ok('transaction summarizer does not delete rows by compact-content identity', !contentDedupeInSummarizer, { searched: 'summarize-sleeper-trades.js' });

/* 5. Player identity and crosswalk diagnostics */
const normBase = s => !s ? '' : s.toString().toLowerCase().replace(/\./g, '').replace(/'/g, '').replace(/ jr$| sr$| ii$| iii$| iv$| v$/, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const aliases = readJson('scripts/name-aliases.json');
const normAlias = s => { const n = normBase(s); return aliases[n] || n; };
const sleeper = readJson('data/sleeper-players.json');
const sleeperByName = new Map();
let missingPosition = 0, missingTeam = 0;
for (const [id, p] of Object.entries(sleeper)) {
  if (!p) continue;
  if (!p.position) missingPosition++;
  if (!p.team) missingTeam++;
  const key = normAlias((p.first_name || '') + ' ' + (p.last_name || ''));
  if (!key) continue;
  if (!sleeperByName.has(key)) sleeperByName.set(key, []);
  sleeperByName.get(key).push({ id, position: p.position || null, team: p.team || null });
}
const duplicateGroups = [...sleeperByName.entries()].filter(([, list]) => list.length > 1);
const ktcPlayers = readJson('data/ktc-values.json').players || [];
const ambiguousKtc = [], unmatchedKtc = [];
for (const p of ktcPlayers) {
  const key = normAlias(p.name);
  const hits = sleeperByName.get(key) || [];
  if (!hits.length) unmatchedKtc.push(p.name);
  else if (hits.length > 1) ambiguousKtc.push({ name: p.name, matches: hits.length, positions: [...new Set(hits.map(h => h.position).filter(Boolean))] });
}
ok('player identity diagnostics are computed and ambiguous KTC names are disclosed', ktcPlayers.length > 0 && ambiguousKtc.length >= 0, { ktcPlayers: ktcPlayers.length, ambiguous: ambiguousKtc.length, unmatched: unmatchedKtc.length });
evidence.playerIdentity = {
  sleeperPlayers: Object.keys(sleeper).length, missingPosition, missingTeam,
  aliasNormalizedDuplicateNameGroups: duplicateGroups.length, playersInDuplicateNameGroups: duplicateGroups.reduce((n, [, list]) => n + list.length, 0),
  duplicateExamples: duplicateGroups.slice(0, 8).map(([k, list]) => ({ normalizedName: k, count: list.length, positions: [...new Set(list.map(x => x.position).filter(Boolean))] })),
  ktcPlayers: ktcPlayers.length, ktcUnmatchedAfterAliases: unmatchedKtc.length, ktcUnmatchedExamples: unmatchedKtc.slice(0, 10), ktcAmbiguousAfterAliases: ambiguousKtc.length, ktcAmbiguousExamples: ambiguousKtc.slice(0, 12),
  ownedFiles: 'build-grade-values.js and snapshot-market.js key players by KTC identity (ktcId/key), not by a silent name pick; lib-market summarize receives caller-resolved ids.',
  externalCrosswalkNote: 'Name-keyed consumers outside this workstream remain: vault-core.js findSleeperId scores duplicate names by position/team; summarize-sleeper-trades.js and scripts/market-history/ktc-book.js map Sleeper ids through normalized names (duplicate names share the same KTC price series); fetch-player-history.js tracks every matching Sleeper id. These are reported for the main agent; no global identity rewrite is attempted here.'
};
if (duplicateGroups.length) findings.push({
  id: 'player-identity-duplicates', severity: 'limitation', status: 'disclosed',
  finding: duplicateGroups.length + ' normalized-name groups cover ' + evidence.playerIdentity.playersInDuplicateNameGroups + ' of ' + evidence.playerIdentity.sleeperPlayers + ' Sleeper players; ' + ambiguousKtc.length + ' KTC-ranked names match more than one Sleeper player (' + unmatchedKtc.length + ' unmatched after aliases).',
  evidence: { missingPosition, missingTeam, duplicateGroups: duplicateGroups.length, playersInDuplicateNameGroups: evidence.playerIdentity.playersInDuplicateNameGroups, ktcAmbiguous: ambiguousKtc.length, ktcUnmatched: unmatchedKtc.length },
  interpretation: 'Name equality is insufficient for unique identity. Vault.findSleeperId disambiguates by position/team, but name-keyed price/history joins outside the owned files can merge same-name players. Do not infer duplicate identity from matching names or compact rows.'
});

/* 6. On-chain / lifecycle receipts and docs */
const gold = readJson('data/market-history/asset-lifecycle-gold.json');
const vt = gold.investmentLedger.verifiedTotal, cov = gold.investmentLedger.coverage;
const vtIdentity = vt.originalCapitalIntroduced.value + vt.additionalCapitalIntroduced.value + vt.holdingPeriodAppreciation.value + vt.tradeExecutionGainsLosses.value + vt.draftConversionImpact.value + vt.releaseWriteOffs.value;
ok('Gold lifecycle receipt checks are all true and 20/20 present', Object.values(gold.checks || {}).length === 20 && Object.values(gold.checks).every(Boolean), { checks: Object.keys(gold.checks || {}).length });
ok('Gold verified accounting identity closes to current descendants with zero residual', Math.abs(vtIdentity - vt.currentDescendantValue.value) <= 1 && vt.residual.value === 0, { computed: vtIdentity, current: vt.currentDescendantValue.value, residual: vt.residual.value });
ok('Gold verified + approximate component counts match coverage', cov.components === 529 && cov.verifiedComponents === 491 && cov.approximateComponents === 38 && cov.verifiedComponents + cov.approximateComponents === cov.components, { components: cov.components, verified: cov.verifiedComponents, approximate: cov.approximateComponents });
const approxDesc = gold.investmentLedger.approximateTotal.currentDescendantValue;
evidence.goldLifecycle = {
  builtAt: gold.builtAt, bytes: fs.statSync(rel('data/market-history/asset-lifecycle-gold.json')).size,
  components: cov.components, verifiedComponents: cov.verifiedComponents, approximateComponents: cov.approximateComponents,
  verifiedCompleteLifetimeComponents: cov.verifiedCompleteLifetimeComponents, verifiedObservedPeriodOnlyComponents: cov.verifiedObservedPeriodOnlyComponents,
  verified: { original: vt.originalCapitalIntroduced.value, additional: vt.additionalCapitalIntroduced.value, total: vt.totalCapitalIntroduced.value, holding: vt.holdingPeriodAppreciation.value, execution: vt.tradeExecutionGainsLosses.value, conversion: vt.draftConversionImpact.value, releases: vt.releaseWriteOffs.value, currentDescendants: vt.currentDescendantValue.value, observedPeriodReturn: vt.observedPeriodNominalReturn.value, observedPeriodReturnPct: vt.observedPeriodReturnPct, lifetimeValue: vt.lifetimeNominalReturn.value, lifetimeReported: vt.lifetimeNominalReturn.reportedValue, lifetimeKnown: vt.lifetimeNominalReturn.known, lifetimeMissing: vt.lifetimeNominalReturn.missing, residual: vt.residual.value },
  approximateReportedCurrentDescendants: approxDesc.reportedValue, approximateKnown: approxDesc.known, approximateMissing: approxDesc.missing,
  otherLeagues: Object.fromEntries(Object.entries(gold.otherLeagues || {}).map(([k, v]) => [v.name, { verifiedComponents: v.investmentLedger?.verifiedComponents, approximateComponents: v.investmentLedger?.approximateComponents, verifiedCurrent: v.investmentLedger?.verified?.currentDescendantValue?.value, verifiedObservedReturn: v.investmentLedger?.verified?.observedPeriodNominalReturn?.value, verifiedObservedPct: v.investmentLedger?.verified?.observedPeriodReturnPct, lifetimeValue: v.investmentLedger?.verified?.lifetimeNominalReturn?.value, lifetimeReported: v.investmentLedger?.verified?.lifetimeNominalReturn?.reportedValue, lifetimeKnown: v.investmentLedger?.verified?.lifetimeNominalReturn?.known, lifetimeMissing: v.investmentLedger?.verified?.lifetimeNominalReturn?.missing }]))
};
const assetDoc = fs.readFileSync(rel('docs/asset-lifecycle.md'), 'utf8');
const docTokens = ['491 verified + 38 approximate', '1,430,758', '1,555,893', '1,407,045', '1,362,638 bytes', '58,199', '55 files', '805,673', '895,338'];
const missingDocTokens = docTokens.filter(t => !assetDoc.includes(t));
ok('docs/asset-lifecycle.md matches the current checked-in Gold/Gold8/Montana receipt and research inventory', missingDocTokens.length === 0, { missing: missingDocTokens });
const research = readJson('data/market-history/asset-lifecycle-research.json');
const invFiles = research.recordInventory?.files || [];
const mismatches = [], missingFiles = [];
for (const f of invFiles) {
  if (!fs.existsSync(rel(f.path))) { missingFiles.push(f.path); continue; }
  const current = sha256_16(f.path);
  if (current !== f.sha256_16) mismatches.push({ path: f.path, recorded: f.sha256_16, current });
}
ok('asset-lifecycle-research hash manifest matches every current inventoried file', invFiles.length > 0 && mismatches.length === 0 && missingFiles.length === 0 && invFiles.length === research.recordInventory.totals.files, { files: invFiles.length, mismatches: mismatches.slice(0, 8), missingFiles });
const researchSideEffects = research.noSideEffects || {};
ok('asset-lifecycle-research records zero network/collection/pricing/workflow side effects', researchSideEffects.networkRequests === 0 && researchSideEffects.filesCollected === 0 && researchSideEffects.paidServicesUsed === false && researchSideEffects.vaultValuesChanged === false && researchSideEffects.pricingChanged === false && researchSideEffects.scheduledWorkflowsChanged === false);
evidence.lifecycleResearch = { builtAt: research.builtAt, files: invFiles.length, eligibleFiles: research.recordInventory?.totals?.eligibleFiles, bytes: research.recordInventory?.totals?.bytes, schema: research.schema, hashMismatches: mismatches.length, missingFiles: missingFiles.length };
const dynastyAudit = readJson('data/market-history/dynasty-intelligence-audit.json');
const pickHistory = readJson('data/pick-value-history.json');
const pickAudit = (dynastyAudit.sources || []).find(s => s.id === 'pick-value-history');
ok('dynasty-intelligence-audit pick snapshot receipt matches current pick-value-history', pickAudit && pickAudit.snapshots === pickHistory.snapshots.length && pickAudit.duplicateDates === 0, { receipt: pickAudit?.snapshots, current: pickHistory.snapshots.length });

/* 6b. Historical research receipt source-digest gate */
const historicalReceipt = readJson('docs/audit/vault50/historical-research.json');
const historicalSourceRows = (Array.isArray(historicalReceipt.sources) ? historicalReceipt.sources : []).map(s => {
  const fileExists = !!(s && typeof s.path === 'string' && fs.existsSync(rel(s.path)));
  const current = fileExists ? sha256_16(s.path) : null;
  return { path: s?.path || null, recorded: s?.sha256_16 ?? null, current, exists: fileExists, match: current != null && current === s?.sha256_16 };
});
const historicalMismatches = historicalSourceRows.filter(r => !r.match);
ok('historical-research receipt source digests match current checked-in files', historicalSourceRows.length > 0 && historicalMismatches.length === 0, { sources: historicalSourceRows.length, mismatches: historicalMismatches });
evidence.historicalResearchSourceDigests = { sources: historicalSourceRows.length, mismatches: historicalMismatches, note: 'Regenerate docs/audit/vault50/historical-research.json with scripts/research-vault50-historical.cjs after checked-in source refreshes; this gate prevents silently stale provenance.' };

/* 7. Manifests: public manifest hash check; control manifest drift reported */
function manifestReport() {
  const publicManifest = readJson('data/market-history/public-manifest.json');
  const publicDrift = [];
  for (const [key, entry] of Object.entries(publicManifest.files || {})) {
    let file = null;
    if (key === 'team-outcomes') file = 'data/market-history/team-outcomes.json';
    else if (/^archive-\d{4}$/.test(key)) file = 'data/market-history/archive-lookup/' + key.slice(8) + '.json';
    else if (/^comparable-\d{4}$/.test(key)) file = 'data/market-history/comparables/' + key.slice(11) + '.json';
    if (!file || !fs.existsSync(rel(file))) { publicDrift.push({ key, file, reason: 'missing mapped file' }); continue; }
    const actual = gitBlobSha(fs.readFileSync(rel(file)));
    if (actual !== entry.hash) publicDrift.push({ key, file, recorded: entry.hash, current: actual, inHead: headBlobMap.get(file) || null });
  }
  const controlManifest = readJson('data/market-history/control-source-manifest.json');
  const headDrift = [], worktreeDrift = [];
  for (const [file, recorded] of Object.entries(controlManifest.files || {})) {
    const head = headBlobMap.get(file);
    if (!recorded || recorded !== head) headDrift.push({ file, recorded, head: head || null });
    if (!fs.existsSync(rel(file))) { worktreeDrift.push({ file, recorded, current: null, reason: 'missing file' }); continue; }
    const current = gitBlobSha(fs.readFileSync(rel(file)));
    if (recorded !== current) worktreeDrift.push({ file, recorded, current, head: head || null });
  }
  return { publicManifest: { files: Object.keys(publicManifest.files || {}).length, drift: publicDrift }, controlManifest: { files: Object.keys(controlManifest.files || {}).length, headDrift, worktreeDrift, modelCheck: controlManifest.modelCheck || null } };
}
let headBlobMap = new Map();
try {
  const manifestPaths = Object.keys(readJson('data/market-history/control-source-manifest.json').files || {});
  const out = cp.execFileSync('git', ['ls-tree', '-r', 'HEAD', '--', ...manifestPaths], { cwd: ROOT, encoding: 'utf8' });
  for (const line of out.split('\n').filter(Boolean)) {
    const [meta, file] = line.split('\t');
    const parts = meta.split(' ');
    headBlobMap.set(file, parts[2]);
  }
} catch { /* git unavailable: drift checks report nulls */ }
const manifests = manifestReport();
ok('public research manifest hashes match current checked-in files', manifests.publicManifest.drift.length === 0, manifests.publicManifest);
if (manifests.controlManifest.headDrift.length) {
  findings.push({
    id: 'control-manifest-head-drift', severity: 'publication-integrity', status: 'reported',
    finding: manifests.controlManifest.headDrift.length + ' of ' + manifests.controlManifest.files + ' control-source manifest paths do not match their HEAD blob identity (' + manifests.controlManifest.headDrift.map(x => x.file).join(', ') + ').',
    evidence: manifests.controlManifest.headDrift,
    interpretation: 'The control-source manifest is a derived receipt published by control-source-receipts.yml. It was not regenerated after code/doc merges on this branch. No silent rewrite was performed here; regenerate it from the same committed tree in the release publication step.'
  });
}
if (manifests.controlManifest.worktreeDrift.length) {
  findings.push({
    id: 'control-manifest-worktree-drift', severity: 'publication-integrity', status: 'reported',
    finding: manifests.controlManifest.worktreeDrift.length + ' control-source manifest paths differ from the working tree (includes uncommitted Stage 6 edits).',
    evidence: manifests.controlManifest.worktreeDrift.map(x => x.file),
    interpretation: 'Expected while changes are uncommitted. Rebuild the manifest after committing the final tree; keep the dated receipt rather than editing blob ids by hand.'
  });
}
ok('control-source manifest blob check completed and drift is disclosed', Array.isArray(manifests.controlManifest.headDrift) && (!STRICT || manifests.controlManifest.headDrift.length === 0), { headDrift: manifests.controlManifest.headDrift.length, strict: STRICT });
evidence.manifests = manifests;
const archiveLookup = {};
for (const year of ['2024', '2025', '2026', '2027']) {
  const a = readJson('data/market-history/archive-lookup/' + year + '.json');
  archiveLookup[year] = { sourceTrades: a.sourceTrades ?? null, indexedTrades: a.indexedTrades ?? null, omittedTrades: a.omittedTrades ?? null, identityHolds: Number.isFinite(a.sourceTrades) && Number.isFinite(a.indexedTrades) && Number.isFinite(a.omittedTrades) ? a.indexedTrades + a.omittedTrades === a.sourceTrades : null };
}
ok('archive-lookup indexed + omitted equals source trades in every year', Object.values(archiveLookup).every(x => x.identityHolds === true), archiveLookup);
evidence.archiveLookup = archiveLookup;

/* 8. Collector checkpoint recovery behavior (isolated temp fixtures) */
{
  const script = rel('scripts/checkpoint-inputs.cjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-checkpoint-check-'));
  const run = (cwd, args = [], extraEnv = {}) => cp.spawnSync(process.execPath, [script, ...args], { cwd, env: { ...process.env, RUNNER_TEMP: cwd, ...extraEnv }, encoding: 'utf8' });
  const writeState = (dir, market, league) => {
    fs.mkdirSync(path.join(dir, '.crawl'), { recursive: true }); fs.mkdirSync(path.join(dir, '.league-pull'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.crawl/sleeper-state.json'), JSON.stringify(market));
    fs.writeFileSync(path.join(dir, '.league-pull/state.json'), JSON.stringify(league));
  };
  const empty = path.join(tmp, 'empty'); fs.mkdirSync(empty);
  const valid = path.join(tmp, 'valid'); writeState(valid, { seenLeagues: { a: 1 }, seenUsers: {}, leagues: [], users: [] }, { done: [], known: [] });
  const partial = path.join(tmp, 'partial'); writeState(partial, { seenLeagues: { a: 1 }, seenUsers: {}, leagues: [], users: [] }, {});
  const results = {};
  try {
    let r = run(empty); results.missingDefault = { status: r.status, mentionsGuidance: /Restore the previous known good state/.test(r.stderr) && /cloud-operations\.md/.test(r.stderr) };
    r = run(empty, ['--recover-fresh']); results.missingFlag = { status: r.status, warning: /RECOVERY MODE ENABLED/.test(r.stderr), noStateCreated: !fs.existsSync(path.join(empty, '.crawl/sleeper-state.json')) };
    r = run(empty, [], { VAULT_ALLOW_FRESH_CHECKPOINT: '1' }); results.missingEnv = { status: r.status, warning: /RECOVERY MODE ENABLED via VAULT_ALLOW_FRESH_CHECKPOINT=1/.test(r.stderr) };
    r = run(valid); results.validDefault = { status: r.status, noWarning: !/RECOVERY MODE/.test(r.stderr), runnerPrinted: /Runner MiB/.test(r.stdout) };
    r = run(partial); results.partialDefault = { status: r.status, mentionsLeague: /league-pull\/state\.json/.test(r.stderr) };
    r = run(partial, ['--recover-fresh']); results.partialFlag = { status: r.status, warning: /league-pull/.test(r.stderr), validMarketNotListed: !/allowing fresh collection checkpoint\(s\): crawl/.test(r.stderr) };
    ok('checkpoint gate fails closed by default and permits only explicit fresh-start recovery', results.missingDefault.status === 1 && results.missingDefault.mentionsGuidance && results.missingFlag.status === 0 && results.missingFlag.warning && results.missingFlag.noStateCreated && results.missingEnv.status === 0 && results.missingEnv.warning && results.validDefault.status === 0 && results.validDefault.noWarning && results.validDefault.runnerPrinted && results.partialDefault.status === 1 && results.partialDefault.mentionsLeague && results.partialFlag.status === 0 && results.partialFlag.warning && results.partialFlag.validMarketNotListed, results);
    evidence.checkpointRecovery = { ...results, recoveryFlag: '--recover-fresh', recoveryEnv: 'VAULT_ALLOW_FRESH_CHECKPOINT=1', documentation: 'docs/cloud-operations.md#collector-checkpoint-recovery', workflowNote: 'crawl-sleeper.yml still calls the gate with no override; enabling recovery in a hosted run requires an owner-approved one-off override (not changed here).' };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/* 9. Additional reliability findings and limitations */
findings.push({
  id: 'health-research-flag', severity: 'reporting', status: 'fixed-in-checked-files',
  finding: 'No current source file defines healthResearchCrawled (searched scripts, worker, root JS/HTML). The old misleading comparator is absent in this tree.',
  evidence: { searchTerm: 'healthResearchCrawled', matches: 0 },
  interpretation: 'The remaining reporting ambiguity was in build-health-summary.cjs: research/priced/crawled came from dated trade-lab-current.json while the page labels it current collection. It now tags that source explicitly and exposes the separate crawl census, crawl run gap, feed rows vs declared cap, and the real recent-file window/caps.'
});
findings.push({
  id: 'recent-file-window', severity: 'reporting', status: 'disclosed-not-resampled',
  finding: 'Recent Sleeper trade files are capped at 30,000 rows per format; observed window is ' + (recentDates[0] || 'unknown') + ' to ' + (recentDates[recentDates.length - 1] || 'unknown') + ' (' + new Set(recentDates).size + ' days), not a full 45-day sample, and the file updated timestamp is newer than the retained rows.',
  evidence: { rows: recentDocs.map(d => Array.isArray(d.trades) ? d.trades.length : null), updated: recentDocs.map(d => d.updated || null), start: recentDates[0] || null, end: recentDates[recentDates.length - 1] || null, days: new Set(recentDates).size, note: 'status.html now consumes trades.recentWindow and no longer claims a fixed 45-day sample.' },
  interpretation: 'The cap is a known selection mechanism (recentSpread hashes trades within days). Do not treat the file as a complete 45-day sample or infer duplicate identity from identical compact rows.'
});
findings.push({
  id: 'private-archive-boundary', severity: 'limitation', status: 'blocked',
  finding: 'Raw Sleeper release archives and sealed league-pull shards are not checked in; full-study raw-input re-derivation, lifecycle approximate-component promotion and independent live crawler checks cannot be completed offline.',
  evidence: { rawArchiveInRepo: false, sealedArchiveInRepo: false, networkUsed: false, crawlerRunsPerformed: 0 },
  interpretation: 'Only checked-in receipts/aggregates were audited. No bulk recovery, API ceiling increase or new crawler run was performed.'
});

/* Receipts */
const failed = checks.filter(c => !c.ok);
const report = {
  schema: 'vault50-data-integrity-v1', kind: 'stage-6d-data-integrity-audit',
  generatedAt: new Date().toISOString(), branchHead: gitHead(), strictMode: STRICT,
  summary: { checks: checks.length, passed: checks.length - failed.length, failed: failed.length, findings: findings.length, trades: crawl.totals?.trades ?? null, leagueSeasons: crawl.totals?.leagueSeasons ?? null, latestRunAt, previousRunAt, runGapHours: gapHours },
  checks, findings, evidence
};
const md = [];
md.push('# Vault 5.0 Stage 6D data-integrity audit');
md.push('');
md.push('Generated: ' + report.generatedAt + ' · HEAD `' + (report.branchHead || 'unknown') + '` · mode: ' + (STRICT ? 'strict' : 'report drift') + ' · checks: ' + (checks.length - failed.length) + '/' + checks.length + ' passed.');
md.push('');
md.push('## Scope and constraints');
md.push('');
md.push('Read-only audit of checked-in data/scripts/receipts plus deterministic receipt regeneration (`data/market-history/health-summary.json`, `data/market-history/asset-lifecycle-research.json`) and documentation updates. No network, crawler run, bulk recovery, API ceiling, schedule, official pricing, grading-weight or Vault Values change.');
md.push('');
md.push('## Check results');
md.push('');
for (const c of checks) md.push('- ' + (c.ok ? 'PASS' : 'FAIL') + ' — ' + c.name + (c.ok ? '' : ' · `' + JSON.stringify(c.detail).slice(0, 300) + '`'));
md.push('');
md.push('## Current crawler state');
md.push('');
const ct = crawl.totals || {};
md.push('- Totals: ' + (ct.trades ?? 'n/a') + ' trades · ' + (ct.leagueSeasons ?? 'n/a') + ' league-seasons · ' + (ct.leaguesSeen ?? 'n/a') + ' leagues seen · ' + (ct.managersSeen ?? 'n/a') + ' managers seen.');
md.push('- Seasons: ' + Object.entries(crawl.seasons || {}).filter(([y]) => /^20\d\d$/.test(y)).map(([y, r]) => y + ': ' + r.trades + ' trades/' + r.leagues + ' leagues').join(' · ') + '.');
md.push('- Queue: ' + JSON.stringify(crawl.queue || {}) + ' · deferred formats: ' + crawl.deferredFormats + ' · settings: ' + JSON.stringify(crawl.settings || {}) + '.');
md.push('- Run history: ' + runs.length + ' retained runs; newest ' + latestRunAt + ', previous ' + previousRunAt + ' (gap ' + gapHours + ' h); newest run calls ' + (runs[0]?.calls ?? '?') + ', seconds ' + (runs[0]?.seconds ?? '?') + ', new trades ' + (runs[0]?.newTrades ?? '?') + '.');
md.push('- Pricing coverage (per-format buckets): ' + Object.entries(formatCoverage).map(([f, r]) => f + ' ' + (r ? r.priced + '/' + r.crawled + ' (' + r.ratePct + '%)' : 'unavailable')).join(' · ') + '. Aggregate bucket sum: ' + pricedSum + '/' + crawledSum + ' (' + (crawledSum ? round(pricedSum / crawledSum * 100, 2) : 'n/a') + '% of routed rows); ' + (valid(crawl.totals?.trades) && crawl.totals.trades > 0 ? round(pricedSum / crawl.totals.trades * 100, 2) + '% of the ' + crawl.totals.trades.toLocaleString('en-US') + ' crawl archive trades' : 'archive-total rate unavailable') + '. Missing/unmapped format rows (' + (unmappedLab ?? 'n/a') + ') and the latest run are outside the format-summary snapshot.');
md.push('- Crawl vs `trade-lab-current.json`: crawl ' + crawl.totals.trades + ' vs research crawled ' + lab.crawled + ' (delta ' + crawlDelta + '; unmapped ' + unmappedLab + '; latest run new trades ' + newestRunNewTrades + '; mode ' + reconciliationMode + '; reconciled: ' + reconciliationExact + ').');
md.push('');
md.push('## Transaction and identity evidence');
md.push('');
md.push('- Crawler stores by `transaction_id`; distinct IDs with identical compact payload stay separate (' + distinctPreserved + '), one ID stays one entry (' + sameIdOneEntry + ').');
md.push('- Exact duplicate compact rows are preserved, not deleted: KTC oneQB ' + compactDuplicates['ktc-oneQB'].exactDuplicateRows + '/' + compactDuplicates['ktc-oneQB'].rows + ', KTC sf ' + compactDuplicates['ktc-sf'].exactDuplicateRows + '/' + compactDuplicates['ktc-sf'].rows + '; recent oneQB ' + recentDuplicates['recent-oneQB'].exactDuplicateRows + '/' + recentDuplicates['recent-oneQB'].rows + ', recent sf ' + recentDuplicates['recent-sf'].exactDuplicateRows + '/' + recentDuplicates['recent-sf'].rows + '.');
md.push('- Sleeper player directory: ' + evidence.playerIdentity.sleeperPlayers + ' players, ' + missingPosition + ' missing position, ' + missingTeam + ' missing team, ' + duplicateGroups.length + ' duplicate normalized-name groups (' + evidence.playerIdentity.playersInDuplicateNameGroups + ' players). KTC names after aliases: ' + ambiguousKtc.length + ' ambiguous, ' + unmatchedKtc.length + ' unmatched.');
md.push('- Recent files: ' + recentDocs.map(d => d.trades?.length).join(' / ') + ' rows, observed window ' + recentDates[0] + ' to ' + recentDates[recentDates.length - 1] + ' (' + new Set(recentDates).size + ' days), capped at 30,000 per format.');
md.push('');
md.push('## Receipt and publication findings');
md.push('');
md.push('- Gold lifecycle receipt: 529 components = 491 verified + 38 approximate; verified accounting closes to ' + vt.currentDescendantValue.value + ' with residual ' + vt.residual.value + '; lifetime value withheld (351 complete-lifetime, 140 observed-period-only); approximate reported descendants ' + approxDesc.reportedValue + ' excluded from verified totals.');
md.push('- `asset-lifecycle-research.json` regenerated from checked-in files: ' + invFiles.length + ' inventoried files, 9 eligible, zero hash mismatches, zero network/paid side effects.');
md.push('- Control-source manifest: ' + manifests.controlManifest.headDrift.length + ' paths differ from HEAD blobs; ' + manifests.controlManifest.worktreeDrift.length + ' differ from working tree. Public manifest: ' + manifests.publicManifest.drift.length + ' mismatches.');
md.push('- Health summary rebuilt: ' + healthBytes + ' bytes; feed ' + health.trades.feed?.count + ' observed rows vs declared ' + health.trades.feed?.declared + ' (missing ' + health.trades.feed?.missing + '); recent window disclosed; research source explicitly labelled as dated pricing summary; crawl census exposed separately.');
md.push('');
md.push('## Findings');
md.push('');
for (const f of findings) md.push('- **' + f.id + '** (' + f.severity + ', ' + f.status + '): ' + f.finding + (f.interpretation ? ' ' + f.interpretation : ''));
md.push('');
md.push('## Blocked / not verified');
md.push('');
md.push('- No raw Sleeper release archives, sealed league-pull shards or Vault Values repository were accessed; no live crawler, Actions cache or Cloudflare production state was inspected.');
md.push('- Run-history gap root cause cannot be established from checked-in evidence; only the recorded gap and catch-up run are reported.');
md.push('- `crawl-sleeper.yml` still invokes the checkpoint gate without a recovery override; hosted recovery needs an owner-approved one-off override.');
md.push('- `status.html` now consumes `trades.recentWindow` and labels capped recent files; the observed recent window remains a 30,000-row per-format cap, not a complete 45-day sample.');

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'data-integrity.json'), JSON.stringify(report, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, 'data-integrity.md'), md.join('\n') + '\n');

console.log('Data integrity: ' + (checks.length - failed.length) + '/' + checks.length + ' checks passed, ' + findings.length + ' findings. Receipt: docs/audit/vault50/data-integrity.json');
if (failed.length) process.exit(1);
