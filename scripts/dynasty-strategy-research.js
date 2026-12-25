#!/usr/bin/env node
'use strict';
/* Descriptive Dynasty Intelligence 3.0 research over all existing checked-in
   eligible records. No network, no model promotion and no causal claims. */
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
const read = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, p))).digest('hex').slice(0, 16);
const finite = Number.isFinite, round = (x, d = 2) => finite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const FORMATS = ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp'];

/* ----- A. Observed team outcomes (aggregate cohorts) ----- */
const team = read('data/market-history/team-outcomes.json');
const validTeam = (team.rows || []).filter(r => finite(r.sides) && r.sides >= 100 && finite(r.leagues) && r.leagues >= 30 && [2, 4, 6, 8].includes(r.horizon) && FORMATS.includes(r.format) && [r.beforePPG, r.afterPPG, r.deltaPPG, r.beforeWinRate, r.afterWinRate, r.deltaWinRate, r.ppgImprovedPct, r.winRateImprovedPct].every(finite));
function weighted(rows, field, weight = 'sides') {
  let n = 0, v = 0;
  for (const r of rows) if (finite(r[field]) && finite(r[weight]) && r[weight] > 0) { n += r[weight]; v += r[field] * r[weight]; }
  return n ? v / n : null;
}
const teamOverall = [2, 4, 6, 8].map(horizon => {
  const rows = validTeam.filter(r => r.shape === 'all' && r.horizon === horizon);
  const sides = rows.reduce((n, r) => n + r.sides, 0), leaguesMin = rows.length ? Math.min(...rows.map(r => r.leagues)) : 0;
  return {
    horizonWeeks: horizon, cohorts: rows.length, sides, formats: rows.length,
    beforePPG: round(weighted(rows, 'beforePPG')), afterPPG: round(weighted(rows, 'afterPPG')),
    deltaPPG: round(weighted(rows, 'deltaPPG')), deltaWinRatePct: round(weighted(rows, 'deltaWinRate')),
    ppgImprovedPct: round(weighted(rows, 'ppgImprovedPct')), winRateImprovedPct: round(weighted(rows, 'winRateImprovedPct')),
    baseline: { noChangeDeltaPPG: 0, noChangeDeltaWinRatePct: 0, aboveBaselinePPG: weighted(rows, 'deltaPPG') > 0, aboveBaselineWinRate: weighted(rows, 'deltaWinRate') > 0 },
    note: 'Weighted descriptive mean across format cohorts with shape=all. Rows share underlying trades and are not independent.'
  };
});
const teamByFormat = validTeam.filter(r => r.shape === 'all').map(r => ({
  season: r.season, format: r.format, horizonWeeks: r.horizon, sides: r.sides, leaguesAtLeast: r.leagues,
  beforePPG: r.beforePPG, afterPPG: r.afterPPG, deltaPPG: r.deltaPPG,
  beforeWinRatePct: r.beforeWinRate, afterWinRatePct: r.afterWinRate, deltaWinRatePct: r.deltaWinRate,
  ppgImprovedPct: r.ppgImprovedPct, winRateImprovedPct: r.winRateImprovedPct
}));
const shapeRows = validTeam.filter(r => r.shape !== 'all');

/* ----- B. Strategy paths and overpay receipt (older aggregate) ----- */
const findings = read('data/market-history/findings.json');
const paths = (findings.paths || []).map(p => ({ record: p.record, path: p.path, n: p.n, playoffPct: p.playoffs, titlePct: p.title, winSharePct: p.winShare }));
const pathSummary = [...new Set(paths.map(p => p.record))].map(record => {
  const rows = paths.filter(p => p.record === record);
  const stay = rows.find(p => /Stay/i.test(p.path));
  const push = rows.find(p => /Push/i.test(p.path));
  const rebuild = rows.find(p => /Rebuild/i.test(p.path));
  const diff = (a, b, field) => a && b && finite(a[field]) && finite(b[field]) ? round(a[field] - b[field], 1) : null;
  return {
    record, paths: rows,
    pushVsStayPlayoffPct: diff(push, stay, 'playoffPct'), pushVsStayTitlePct: diff(push, stay, 'titlePct'),
    rebuildVsStayPlayoffPct: diff(rebuild, stay, 'playoffPct'), rebuildVsStayTitlePct: diff(rebuild, stay, 'titlePct'),
    baseline: 'Stay the course within the same record group. Aggregate receipt dated ' + findings.updated + '; no league-level uncertainty is available.'
  };
});
const overpay = (findings.overpay || []).map(x => ({ label: x.label, n: x.n, playoffPct: x.playoffs, titlePct: x.title, aheadNowPct: x.ahead, laterReturnPct: x.later }));
const overpayCmp = (() => {
  const paid = overpay.find(x => /10%\+ over/.test(x.label)), kept = overpay.find(x => /kept value/.test(x.label));
  return { paid10PlusVsKept: { playoffPctDiff: finite(paid?.playoffPct) && finite(kept?.playoffPct) ? round(paid.playoffPct - kept.playoffPct, 1) : null, titlePctDiff: finite(paid?.titlePct) && finite(kept?.titlePct) ? round(paid.titlePct - kept.titlePct, 1) : null, laterReturnDiff: finite(paid?.laterReturnPct) && finite(kept?.laterReturnPct) ? round(paid.laterReturnPct - kept.laterReturnPct, 1) : null }, baseline: 'kept value group' };
})();

/* ----- C. Comparable player-only market retention (all checked-in rows) ----- */
const compRows = [];
let compMixedRows = 0, compPlayerOnlyRows = 0, compPricedRows = 0;
for (const season of [2024, 2025, 2026]) {
  const file = 'data/market-history/comparables/' + season + '.json';
  if (!fs.existsSync(path.join(ROOT, file))) continue;
  const d = read(file);
  for (const r of d.rows || []) {
    if (!Array.isArray(r) || r.length !== 8) continue;
    const pick = x => typeof x === 'string' && /^p20\d{2}-\d{1,2}$/.test(x);
    const mixed = [...r[4], ...r[5]].some(pick);
    if (mixed) { compMixedRows++; continue; }
    compPlayerOnlyRows++;
    if (!(r[6] && r[6].every(v => finite(v) && v > 0))) continue;
    compPricedRows++;
    compRows.push({ season, date: r[0], format: d.formats?.[r[1]] ?? r[1], size: r[3], pa: r[6][0], pb: r[6][1], outcomes: r[7] || [null, null] });
  }
}
function compHorizon(daysIndex, days) {
  const bySeason = new Map(), byFormat = new Map(), byGapBand = new Map();
  let n = 0, decisive = 0, favHeld = 0, favNarrow = 0, favReversed = 0, closed = 0, lagNarrow = 0, lagReversed = 0, sumFutureAbsErr = 0, sumZeroErr = 0, sumAbsGap = 0;
  const push = (map, key, rec) => { if (!map.has(key)) map.set(key, { n: 0, decisive: 0, favHeld: 0, favNarrow: 0, favReversed: 0, closed: 0, lagNarrow: 0, lagReversed: 0, sumAbsGap: 0, sumErr: 0, sumZero: 0 }); const g = map.get(key); g.n++; if (rec.decisive) { g.decisive++; if (rec.favHeld) g.favHeld++; if (rec.favNarrow) g.favNarrow++; if (rec.favReversed) g.favReversed++; if (rec.closed) g.closed++; if (rec.lagNarrow) g.lagNarrow++; if (rec.lagReversed) g.lagReversed++; } g.sumAbsGap += rec.absInitial; g.sumErr += rec.absFuture; g.sumZero += rec.absFutureMinusInitial; };
  for (const r of compRows) {
    const o = r.outcomes[daysIndex];
    if (!Array.isArray(o) || o.length !== 3 || !o.every(finite)) continue;
    const initial = 200 * (r.pa - r.pb) / (r.pa + r.pb), future = o[2];
    if (!finite(initial) || !finite(future)) continue;
    const diff = future - initial;
    n++; sumAbsGap += Math.abs(initial); sumFutureAbsErr += Math.abs(future); sumZeroErr += Math.abs(diff);
    const rec = { n: 1, absInitial: Math.abs(initial), absFuture: Math.abs(future), absFutureMinusInitial: Math.abs(diff), decisive: false, favHeld: false, favNarrow: false, favReversed: false, closed: false, lagNarrow: false, lagReversed: false };
    const aI = Math.abs(initial), aF = Math.abs(future), deadband = 0.05;
    if (aI > deadband) {
      decisive++; rec.decisive = true;
      if (aF <= deadband) { closed++; rec.closed = true; }
      else if (Math.sign(future) === Math.sign(initial)) {
        favHeld++; rec.favHeld = true;
        if (aF < aI) { favNarrow++; rec.favNarrow = true; lagNarrow++; rec.lagNarrow = true; }
      } else {
        favReversed++; rec.favReversed = true; lagReversed++; rec.lagReversed = true;
      }
    }
    push(bySeason, r.season, rec); push(byFormat, r.format, rec);
    const band = Math.abs(initial) <= 14 ? 'near-even' : Math.abs(initial) <= 40 ? 'moderate' : 'wide';
    push(byGapBand, band, rec);
  }
  const finish = (map, keyName) => [...map.entries()].map(([key, g]) => ({
    [keyName]: key, n: g.n, decisive: g.decisive,
    decisiveInitialGap: g.decisive,
    favoriteHeldPct: g.decisive ? round(100 * g.favHeld / g.decisive, 2) : null,
    favoriteGapNarrowedNoReversalPct: g.decisive ? round(100 * g.favNarrow / g.decisive, 2) : null,
    favoriteReversedPct: g.decisive ? round(100 * g.favReversed / g.decisive, 2) : null,
    laggardClosedGapToNearEvenPct: g.decisive ? round(100 * g.closed / g.decisive, 2) : null,
    laggardNarrowedNoReversalPct: g.decisive ? round(100 * g.lagNarrow / g.decisive, 2) : null,
    laggardReversedPct: g.decisive ? round(100 * g.lagReversed / g.decisive, 2) : null,
    meanAbsInitialGap: round(g.sumAbsGap / g.n, 2),
    meanAbsFutureGap: round(g.sumErr / g.n, 2),
    baselineInitialGapMeanAbsError: round(g.sumZero / g.n, 2),
    baselineZeroGapMeanAbsError: round(g.sumErr / g.n, 2)
  }));
  return {
    days, observed: n, decisive, nearEvenOrTiedFuture: closed,
    definition: 'Decisive means trade-date gap |initial| > 0.05 percentage points; future |gap| <= 0.05 is closed/near-even. Narrowing (same favorite, smaller gap without reversing) is separate from reversing which package is ahead. Percentages use decisive as the denominator.',
    favoriteHeldPct: decisive ? round(100 * favHeld / decisive, 2) : null,
    favoriteGapNarrowedNoReversalPct: decisive ? round(100 * favNarrow / decisive, 2) : null,
    favoriteReversedPct: decisive ? round(100 * favReversed / decisive, 2) : null,
    laggardClosedGapToNearEvenPct: decisive ? round(100 * closed / decisive, 2) : null,
    laggardNarrowedNoReversalPct: decisive ? round(100 * lagNarrow / decisive, 2) : null,
    laggardReversedPct: decisive ? round(100 * lagReversed / decisive, 2) : null,
    meanAbsInitialGap: n ? round(sumAbsGap / n, 2) : null,
    meanAbsFutureGap: n ? round(sumFutureAbsErr / n, 2) : null,
    baselineInitialGapMeanAbsError: n ? round(sumZeroErr / n, 2) : null,
    baselineZeroGapMeanAbsError: n ? round(sumFutureAbsErr / n, 2) : null,
    baselineComparison: 'Initial-gap baseline assumes the trade-date gap persists; zero-gap baseline predicts no relative gap. Lower mean absolute error is better.',
    bySeason: finish(bySeason, 'season'), byFormat: finish(byFormat, 'format'), byInitialGapBand: finish(byGapBand, 'band')
  };
}
const comparablesStudy = {
  scope: 'All checked-in comparable rows for 2024-2026; deterministic bottom-k sample per season and format, not the full archive. Player-only outcomes only; mixed rows have no published future outcome in this file.',
  rowsTotal: compMixedRows + compPlayerOnlyRows, mixedRowsNoOutcome: compMixedRows, playerOnlyRows: compPlayerOnlyRows, playerOnlyPricedRows: compPricedRows,
  horizons: [compHorizon(0, 90), compHorizon(1, 365)],
  limitations: ['Sampled rows are selected without future outcomes, but repeated players, leagues and dates create dependence.', 'Favorites holding a lead is a descriptive continuation rate, not evidence that buying low or selling high causes wins. Laggard gap narrowing and lead reversal are reported separately and are not pooled as improvement.', 'No prior-return field is in comparables, so a prior-return buy-low cutoff cannot be tested from these public rows.']
};

/* ----- D. Older player-only relative timing receipt (explicitly labeled) ----- */
const rel = read('data/market-history/relative-timing-summary.json');
const relativeTiming = {
  label: 'OLDER PLAYER-ONLY RECEIPT — NOT A MIXED-PACKAGE RESULT',
  builtAt: rel.builtAt, sourceCommit: rel.sourceCommit, sourceRun: rel.sourceRun,
  scope: rel.scope, archiveEntries: rel.archiveEntries, strictlyPriced: rel.strictlyPriced, counts: rel.counts,
  holdout: rel.holdout, holdoutByYear: (rel.holdoutByYear || []).map(x => ({ year: x.year, trades: x.trades, horizons: x.horizons.map(h => ({ days: h.days, observed: h.observed, dipWinPct: h.dipWinPct, meanGapSwing: h.meanGapSwing })) })),
  mixedPackagesIncluded: false,
  baselineComparison: '50% coin-flip reference for relative laggard improvement; rates declined with horizon from 7d to 90d in this receipt.',
  limitations: ['Player-only packages; not the new mixed player-and-pick methodology.', 'Receipt predates exact-date lookup change and was not recomputed.', 'League-hash holdout reduces but does not remove dependence from repeated players and leagues.']
};

/* ----- E. Full-archive study summary (downloaded artifact, aggregate only) ----- */
const fullStudy = read('data/market-history/dynasty-intelligence-full-study.json');
const fullArchiveStudy = {
  file: 'data/market-history/dynasty-intelligence-full-study.json',
  digest: sha('data/market-history/dynasty-intelligence-full-study.json').slice(0, 16),
  generatedAt: fullStudy.generatedAt,
  provenance: fullStudy.provenance,
  validation: fullStudy.validation,
  counts: fullStudy.relativeTimingCounts,
  census: fullStudy.census,
  overallHoldout: fullStudy.overallTiming.leagueHoldout,
  assetsHoldout: fullStudy.assetsTiming.coverage,
  findings: fullStudy.findings,
  limitations: fullStudy.limitations
};

const fullCensusRows = Array.isArray(fullStudy.census) ? fullStudy.census : [];
const fullPricedEntries = fullCensusRows.reduce((n, x) => n + (Number.isFinite(x.priced) ? x.priced : 0), 0);
const fullValidEntries = fullCensusRows.reduce((n, x) => n + (Number.isFinite(x.valid) ? x.valid : 0), 0);
const fullArchiveEntries = fullCensusRows.reduce((n, x) => n + (Number.isFinite(x.entries) ? x.entries : 0), 0);
const fullCountsRow = fullStudy.relativeTimingCounts || {};
const fullPct = (n, d) => Number.isFinite(n) && Number.isFinite(d) && d > 0 ? (Math.round(1e4 * n / d) / 100) : null;
const output = {
  schema: 1, kind: 'dynasty-intelligence-strategy-research', builtAt: new Date().toISOString(),
  sources: {
    teamOutcomes: { file: 'data/market-history/team-outcomes.json', builtAt: team.builtAt, digest: sha('data/market-history/team-outcomes.json'), rows: team.rows.length, validRows: validTeam.length, shapeRowsNotSummed: shapeRows.length },
    findings: { file: 'data/market-history/findings.json', updated: findings.updated, digest: sha('data/market-history/findings.json'), seasons: findings.crawled },
    comparables: { files: ['2024', '2025', '2026'].map(y => 'data/market-history/comparables/' + y + '.json'), digest: ['2024', '2025', '2026'].map(y => sha('data/market-history/comparables/' + y + '.json')) },
    relativeTiming: { file: 'data/market-history/relative-timing-summary.json', digest: sha('data/market-history/relative-timing-summary.json') },
    fullArchiveStudy: { file: fullArchiveStudy.file, digest: fullArchiveStudy.digest, runId: fullStudy.provenance.workflowRunId, artifactId: fullStudy.provenance.artifactId }
  },
  methodology: {
    design: 'Descriptive synthesis of all eligible existing aggregate/comparable records. No new collection, no fitted production pricing model, no causal claim.',
    baselines: ['No change (0 PPG and 0 win-rate delta) for observed team outcomes.', 'Stay the course within record group for older strategic-path receipt.', 'Trade-date initial gap persists and zero-gap for comparable market retention.'],
    leakageGuards: ['Comparable selection uses deterministic hash ranks independent of future outcomes.', 'Comparable future outcomes use stored dated follow-ups; missing follow-ups stay absent.', 'Historical receipts keep their source date and label.'],
    uncertainty: 'Records are dependent through repeated assets, leagues and overlapping cohort dimensions. Results are descriptive and cannot be treated as independent trials or used as a probability model.'
  },
  findings: {
    teamOutcomes: { overall: teamOverall, byFormat: teamByFormat, shapeRowsCount: shapeRows.length, note: 'All 511 checked-in cohort rows were validated; only shape=all rows enter the overall weighted summary to avoid double counting shapes. Shape-level rows remain available for breakdown.' },
    strategicPaths: { sourceUpdated: findings.updated, byRecord: pathSummary, overpay, overpayComparison: overpayCmp, note: 'Older aggregate receipt; record groups may reflect roster quality and schedule as well as strategy. Push now, reload, rebuild and stay are association groups, not random assignments.' },
    comparables: comparablesStudy,
    relativeTimingPlayerOnly: relativeTiming,
    fullArchiveStudy
  },
  limitations: [
    'Public comparable rows are a bounded bottom-k sample and omit league identifiers; the full archive artifact is now represented only by a validated aggregate summary, not raw rows.',
    'Team outcomes are aggregate cohorts without league-level rows, so clustered uncertainty cannot be computed here.',
    'Strategic path and overpay receipts are older aggregates dated 2026-11-05 and may use a different sample or price vintage.',
    `The older relative-timing receipt is player-only. The new full-archive mixed-package summary is descriptive. Same-date positive two-sided pricing covers ${fullPricedEntries.toLocaleString()} of ${fullValidEntries.toLocaleString()} valid packages (${fullPct(fullPricedEntries, fullValidEntries)}% of valid; ${fullPct(fullPricedEntries, fullArchiveEntries)}% of ${fullArchiveEntries.toLocaleString()} archive entries); the separate relative-timing filter also requires a prior-day baseline and non-weak spread, leaving ${(fullCountsRow.qualified ?? 0).toLocaleString()} of ${(fullCountsRow.packages ?? 0).toLocaleString()} packages qualified (${fullPct(fullCountsRow.qualified, fullCountsRow.packages)}%). Neither is the complete population, and no reliable relative-timing edge is shown.`,
    'Associations do not prove that a management strategy caused championships. No model is promoted into production.'
  ]
};
const dest = path.join(ROOT, 'data/market-history/dynasty-intelligence-research.json');
fs.writeFileSync(dest + '.tmp', JSON.stringify(output)); fs.renameSync(dest + '.tmp', dest);
console.log('Dynasty strategy research: team cohorts ' + validTeam.length + '/' + team.rows.length + '; paths ' + paths.length + '; comparable priced rows ' + compPricedRows + '; observed 90d/365d ' + comparablesStudy.horizons.map(h => h.observed).join('/') + '.');
for (const h of comparablesStudy.horizons) console.log(' ' + h.days + 'd observed=' + h.observed + ' decisive=' + h.decisive + ' favoriteHeld=' + h.favoriteHeldPct + '% laggardNarrowed=' + h.laggardNarrowedNoReversalPct + '% closed=' + h.laggardClosedGapToNearEvenPct + '% reversed=' + h.laggardReversedPct + '% gapMAE=' + h.baselineInitialGapMeanAbsError + ' vs zeroGapMAE=' + h.baselineZeroGapMeanAbsError);
for (const h of teamOverall) console.log(' team ' + h.horizonWeeks + 'w sides=' + h.sides + ' deltaPPG=' + h.deltaPPG + ' deltaWinRatePct=' + h.deltaWinRatePct);
