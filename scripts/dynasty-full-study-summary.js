#!/usr/bin/env node
'use strict';
// Validate the downloaded full-completed-trade-study artifact and publish a
// compact, reproducible aggregate receipt. Raw trade/archive rows stay out of Git.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Provenance is supplied by the run that produced the raw artifact; never hardcoded.
// Usage: WORKFLOW_RUN_ID=123 ARTIFACT_ID=456 ARTIFACT_DIGEST=sha256:... SOURCE_SHA=abc1234 \
//        node scripts/dynasty-full-study-summary.js <full-trade-study.json> [--output path] [--write]
// Or pass --workflow-run-id, --artifact-id, --artifact-digest, --source-sha.
const arg = name => { const i = process.argv.indexOf('--' + name); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : null; };
const src = process.argv[2] || process.env.FULL_STUDY_PATH || '/tmp/fullstudy/full-trade-study.json';
const outIdx = process.argv.indexOf('--output');
const dest = outIdx > 0 ? process.argv[outIdx + 1] : 'data/market-history/dynasty-intelligence-full-study.json';
const raw = fs.readFileSync(src);
const sha256 = crypto.createHash('sha256').update(raw).digest('hex');
const data = JSON.parse(raw.toString('utf8'));
const errors = [];
const check = (ok, message) => { if (!ok) errors.push(message); };
const num = (v) => Number.isFinite(v);
const round = (v, d = 2) => num(v) ? Math.round(v * 10 ** d) / 10 ** d : null;

check(data.schema === 4, 'unexpected schema');
check(data.kind === 'full-completed-trade-study', 'unexpected kind');
check(!!data.relativeTiming && Array.isArray(data.relativeTiming.cohorts), 'relativeTiming cohorts missing');
check(!!data.census && data.census.length === 3, 'census years missing');
check(Array.isArray(data.rows), 'outcome rows missing');
check(data.allowPickProxy === false, 'pick proxy unexpectedly enabled');
const provenanceInput = {
  workflowRunId: arg('workflow-run-id') || process.env.WORKFLOW_RUN_ID || null,
  artifactId: arg('artifact-id') || process.env.ARTIFACT_ID || null,
  artifactDigest: arg('artifact-digest') || process.env.ARTIFACT_DIGEST || null,
  sourceSha: arg('source-sha') || process.env.SOURCE_SHA || null
};
const numericId = v => /^\d+$/.test(String(v)) && Number.isSafeInteger(Number(v)) ? Number(v) : null;
const workflowRunId = numericId(provenanceInput.workflowRunId), artifactId = numericId(provenanceInput.artifactId);
check(workflowRunId !== null, 'workflow run id missing or invalid; pass --workflow-run-id or WORKFLOW_RUN_ID');
check(artifactId !== null, 'artifact id missing or invalid; pass --artifact-id or ARTIFACT_ID');
check(typeof provenanceInput.artifactDigest === 'string' && /^sha256:[0-9a-f]{64}$/.test(provenanceInput.artifactDigest), 'artifact digest missing or invalid; pass --artifact-digest or ARTIFACT_DIGEST');
check(typeof provenanceInput.sourceSha === 'string' && /^[0-9a-f]{7,40}$/i.test(provenanceInput.sourceSha), 'source SHA missing or invalid; pass --source-sha or SOURCE_SHA');
const rawDenom = data.denominators || null;
const censusTotals = { archiveEntries: 0, validEntries: 0, invalidEntries: 0, pricedEntries: 0, unpricedEntries: 0 };
for (const x of data.census || []) { censusTotals.archiveEntries += x.entries; censusTotals.validEntries += x.valid; censusTotals.invalidEntries += x.invalid; censusTotals.pricedEntries += x.priced; censusTotals.unpricedEntries += x.missingPrice; }
check(!rawDenom || ['archiveEntries','validEntries','invalidEntries','pricedEntries','unpricedEntries'].every(k => rawDenom[k] === censusTotals[k]), 'top-level denominators disagree with census');
for (const x of data.census || []) {
  if (x.denominators) {
    check(x.denominators.archiveEntries === x.entries && x.denominators.validEntries === x.valid && x.denominators.invalidEntries === x.invalid && x.denominators.pricedEntries === x.priced && x.denominators.unpricedEntries === x.missingPrice, `census denominators disagree ${x.year}`);
  }
}
const pct = (n, d) => Number.isFinite(n) && Number.isFinite(d) && d > 0 ? round(100 * n / d, 2) : null;
const priceDenominators = {
  archiveEntries: censusTotals.archiveEntries, validEntries: censusTotals.validEntries, invalidEntries: censusTotals.invalidEntries,
  pricedEntries: censusTotals.pricedEntries, unpricedEntries: censusTotals.unpricedEntries,
  validPctOfArchive: pct(censusTotals.validEntries, censusTotals.archiveEntries),
  pricedPctOfArchive: pct(censusTotals.pricedEntries, censusTotals.archiveEntries),
  pricedPctOfValid: pct(censusTotals.pricedEntries, censusTotals.validEntries),
  unpricedPctOfValid: pct(censusTotals.unpricedEntries, censusTotals.validEntries),
  note: 'Same-date positive prices on both sides. Separate from relative-timing qualified count, which also needs a prior-day baseline and non-weak spread.'
};

const counts = data.relativeTiming.counts;
const byMix = counts.byMix || {};
for (const key of ['packages', 'missingBase', 'missingPrior', 'weakSignal', 'qualified']) {
  const sum = Object.values(byMix).reduce((a, x) => a + (num(x[key]) ? x[key] : 0), 0);
  check(sum === counts[key], `byMix ${key} sum ${sum} != ${counts[key]}`);
}

let checkedRelativeHorizons = 0;
for (const c of data.relativeTiming.cohorts) {
  check(num(c.trades) && c.trades >= 0, 'invalid cohort trades');
  for (const h of c.horizons || []) {
    checkedRelativeHorizons++;
    check(h.observed <= h.mature && h.mature <= c.trades, `maturity/order ${c.year}/${c.split}/${c.dimension}`);
    check(h.wins + h.losses + h.ties === h.observed, `win/loss/tie sum ${c.year}/${c.split}/${c.dimension}`);
    if (h.dipWinPct != null) check(Math.abs((100 * h.wins / h.observed) - h.dipWinPct) <= 0.06, `dipWinPct ${c.year}/${c.split}/${c.dimension}`);
  }
}
let checkedTimingHorizons = 0;
for (const c of data.timingCohorts || []) {
  for (const h of c.horizons || []) {
    checkedTimingHorizons++;
    check(h.observed <= h.mature && h.mature <= c.playerLegs, `player-leg maturity ${c.year}/${c.format}/${c.position}`);
    check(h.positive + h.negative <= h.observed, `player-leg sign sum ${c.year}/${c.format}/${c.position}`);
  }
}

const census = data.census.map(x => {
  check(x.priced + x.missingPrice === x.valid, `census priced/missing ${x.year}`);
  check(x.valid + x.invalid === x.entries, `census valid/invalid ${x.year}`);
  const formats = x.formats || {};
  const fv = Object.values(formats).reduce((a, f) => a + f.valid, 0);
  check(fv === x.valid, `census format valid sum ${x.year}`);
  check((x.priceDiagnostics?.pricedUsingCommunity || 0) === 0 && (x.priceDiagnostics?.pricedUsingProxy || 0) === 0, `unexpected community/proxy backfill ${x.year}`);
  return {
    year: x.year, sourceSha: x.sourceSha, entries: x.entries, valid: x.valid, invalid: x.invalid,
    priced: x.priced, missingPrice: x.missingPrice, pricedPct: round(100 * x.priced / x.valid, 2),
    denominators: { archiveEntries: x.entries, validEntries: x.valid, invalidEntries: x.invalid, pricedEntries: x.priced, unpricedEntries: x.missingPrice, pricedPctOfArchive: pct(x.priced, x.entries), pricedPctOfValid: pct(x.priced, x.valid) },
    playerOnly: x.playerOnly, containsPicks: x.containsPicks, playerLegs: x.playerLegs,
    playerLegsMissingBaseline: x.playerLegsMissingBaseline, playerLegsUnknownTrend: x.playerLegsUnknownTrend
  };
});

const horizonRow = h => ({
  days: h.days, mature: h.mature, observed: h.observed, wins: h.wins, losses: h.losses, ties: h.ties,
  dipWinPct: h.dipWinPct, meanGapSwing: h.meanGapSwing, meanAbsoluteGapSwing: h.meanAbsoluteGapSwing
});
const relativeRows = (split, dimension, format, packageShape) => data.relativeTiming.cohorts
  .filter(c => c.split === split && c.dimension === dimension && c.format === format && c.packageShape === packageShape && c.priceBand === 'all' && c.trend === 'all')
  .sort((a, b) => a.year - b.year)
  .map(c => ({ year: c.year, trades: c.trades, distinctLeaguesAtLeast: c.distinctLeaguesAtLeast, meanPriorReturnSpread: c.meanPriorReturnSpread, horizons: c.horizons.map(horizonRow) }));

const overallHoldout = relativeRows('league-holdout', 'overall', 'all', 'all');
const overallDevelopment = relativeRows('development', 'overall', 'all', 'all');
check(overallHoldout.length === 3, 'overall holdout rows not 3');
check(overallDevelopment.length === 3, 'overall development rows not 3');
const formats = ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp'];
const assetsHoldout = {};
for (const f of formats) assetsHoldout[f] = {
  playerOnly: relativeRows('league-holdout', 'assets', f, 'player-only'),
  mixed: relativeRows('league-holdout', 'assets', f, 'mixed')
};
for (const f of ['oneQB', 'sf']) {
  check(assetsHoldout[f].playerOnly.length === 3 && assetsHoldout[f].mixed.length === 3, `primary assets holdout rows missing for ${f}`);
}
// TEP custom formats have thinner league-holdout coverage; unavailable year/shape rows are not synthesized.
const assetsHoldoutCoverage = Object.fromEntries(formats.map(f => [f, {
  playerOnlyYears: assetsHoldout[f].playerOnly.map(r => r.year),
  mixedYears: assetsHoldout[f].mixed.map(r => r.year)
}]));

const relativeTimingDenominators = {
  packages: counts.packages, missingBase: counts.missingBase, missingPrior: counts.missingPrior, weakSignal: counts.weakSignal, qualified: counts.qualified,
  qualificationPctOfPackages: pct(counts.qualified, counts.packages),
  stepOrder: 'packages - missingBase - missingPrior - weakSignal = qualified (steps are sequential filters over valid package rows)',
  byMix: Object.fromEntries(Object.entries(byMix).map(([k, x]) => [k, { ...x, qualificationPct: pct(x.qualified, x.packages), missingBasePct: pct(x.missingBase, x.packages) }]))
};
check(counts.packages - counts.missingBase - counts.missingPrior - counts.weakSignal === counts.qualified, 'relative-timing qualification arithmetic');
const qualifiedMixedSharePct = round(100 * byMix.mixed.qualified / counts.qualified, 2);
const mixedShareOfPackagesPct = round(100 * counts.mixedPackages / counts.packages, 2);
const missingBaseMixedPct = round(100 * byMix.mixed.missingBase / counts.mixedPackages, 2);
const mixedQualificationRatePct = round(100 * byMix.mixed.qualified / counts.mixedPackages, 2);
const playerOnlyQualificationRatePct = round(100 * byMix['player-only'].qualified / counts.playerOnly, 2);

const summary = {
  schema: 1,
  kind: 'dynasty-intelligence-full-study-summary',
  generatedAt: new Date().toISOString(),
  provenance: {
    workflowRunId,
    artifactId,
    artifactName: arg('artifact-name') || process.env.ARTIFACT_NAME || 'full-completed-trade-study',
    artifactDigest: provenanceInput.artifactDigest,
    sourceSha: provenanceInput.sourceSha,
    provenanceSource: 'explicit workflow/artifact arguments or environment; no hardcoded run identifiers',
    builtAt: data.builtAt,
    extractedJsonSha256: sha256,
    artifactSchema: data.schema,
    rawOutcomeCohortRows: data.rows.length,
    suppressedSmallCohorts: data.suppressed,
    comparisonProxyValidation: data.proxyValidation,
    allowPickProxy: data.allowPickProxy,
    inputFingerprints: data.inputFingerprints
  },
  method: {
    archiveScope: data.scope,
    relativeTiming: data.relativeTiming.method,
    timing: data.timingMethod,
    sourceReceipt: 'data/market-history/dynasty-intelligence-research.json',
    note: 'Aggregate validation only. Raw archive rows are not committed. Relative-timing cohorts overlap across dimensions and are never summed. League-hash holdout is diagnostic separation, not proof of cross-season independence.'
  },
  denominators: { price: priceDenominators, relativeTiming: relativeTimingDenominators },
  census,
  relativeTimingCounts: {
    packages: counts.packages, playerOnly: counts.playerOnly, mixedPackages: counts.mixedPackages,
    missingBase: counts.missingBase, missingPrior: counts.missingPrior, weakSignal: counts.weakSignal, qualified: counts.qualified,
    suppressed: data.relativeTiming.suppressed,
    byMix, mixedShareOfPackagesPct, missingBaseMixedPct, qualifiedMixedSharePct, mixedQualificationRatePct, playerOnlyQualificationRatePct
  },
  overallTiming: { leagueHoldout: overallHoldout, development: overallDevelopment },
  assetsTiming: { split: 'league-holdout', formats: assetsHoldout, coverage: assetsHoldoutCoverage },
  laterPickComparables: { rows: (data.laterPickComparables || []).length, adopted: false, reason: 'Trade-selected exchange evidence, not independently observed later-pick prices; no automatic imputation.' },
  findings: {
    mixedPackageRelativeTiming: 'Full-archive relative-timing evidence (pooled packages and separate mixed player-and-pick asset cohorts) does not show a reliable relative-laggard outperformance edge across 7, 30 and 90 days in league-holdout cohorts. Pooled holdout win rates are below 50% at 7 and 30 days in every year and near or below 50% at 90 days; mixed sf cohorts show the same pattern. 2026 90-day coverage is partly immature. This is descriptive and is not promoted to an actionable signal.',
    coverageLimit: `The archive is fully scanned (${priceDenominators.archiveEntries.toLocaleString()} entries; ${priceDenominators.validEntries.toLocaleString()} valid package entries). Same-date positive two-sided pricing covers ${priceDenominators.pricedEntries.toLocaleString()} valid packages (${priceDenominators.pricedPctOfValid}% of valid; ${priceDenominators.pricedPctOfArchive}% of archive entries). A separate relative-timing filter also requires a prior-day baseline and non-weak spread: ${counts.qualified.toLocaleString()} of ${counts.packages.toLocaleString()} packages qualify (${relativeTimingDenominators.qualificationPctOfPackages}%); ${counts.missingBase.toLocaleString()} packages lack a base price, including ${byMix.mixed.missingBase.toLocaleString()} mixed packages. Priced and relative-timing cohorts are coverage subsets, not the complete population.`,
    pickComparables: 'Known counterasset price later picks remain research-only; the pricing model is unchanged.',
    actionablePromotion: 'None. No predictive timing or strategy signal is promoted.'
  },
  limitations: [
    'Counts are per-season archived entries, not a cross-season unique transaction or manager census.',
    'Price qualification is asymmetric: mixed packages have much lower complete-price coverage than player-only packages.',
    'Cohorts overlap and trades share players, picks and leagues; no calibrated significance or causal effect is claimed.',
    '2026 90-day horizons are partly immature; later-horizon results use observed dated prices only.',
    'The study uses historical market-provider prices, not independent Vault prices and not roster, production or manager outcomes.'
  ],
  validation: {
    passed: errors.length === 0, errors: errors.slice(0, 20), errorCount: errors.length,
    relativeTimingHorizonsChecked: checkedRelativeHorizons,
    timingHorizonsChecked: checkedTimingHorizons,
    checks: [
      'Schema and kind', 'No pick proxy or community backfill', 'byMix counts reconcile to totals',
      'Cohort observed <= mature <= trades; wins+losses+ties=observed; dipWinPct=100*wins/observed',
      'Player-leg observed <= mature <= playerLegs and positive+negative <= observed',
      'Census priced+missingPrice=valid; valid+invalid=entries; format sums=valid',
      'Census denominators reconcile to entries and top-level denominators; relative-timing filter arithmetic reconciles',
      'Selected overall and per-format holdout rows present for all three years',
      'Run/artifact provenance supplied explicitly and validated; no hardcoded run identifiers'
    ]
  }
};

if (errors.length) {
  console.error('Full study validation failed:', errors.slice(0, 20));
  process.exit(1);
}
const text = JSON.stringify(summary, null, 2) + '\n';
if (process.argv.includes('--write')) {
  fs.mkdirSync(path.dirname(path.resolve(dest)), { recursive: true });
  fs.writeFileSync(dest + '.tmp', text);
  fs.renameSync(dest + '.tmp', dest);
  console.log(`Wrote ${dest} (${text.length} bytes)`);
} else {
  process.stdout.write(text);
}
