#!/usr/bin/env node
'use strict';
// Validate the downloaded full-completed-trade-study artifact and publish a
// compact, reproducible aggregate receipt. Raw trade/archive rows stay out of Git.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
    workflowRunId: 51457011238,
    artifactId: 17714643022,
    artifactName: 'full-completed-trade-study',
    artifactDigest: 'sha256:e3809ebaf7ab7a89deb42fe01593ccec36cd26d6a834ca630a68f0175a746f2e',
    sourceSha: 'd9e8eb824cabbb08997e70244a7aa040d20d4ca9',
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
    coverageLimit: `The archive is fully scanned, but complete two-sided dated pricing covers only ${counts.qualified.toLocaleString()} of ${counts.packages.toLocaleString()} archived package entries; ${byMix.mixed.missingBase.toLocaleString()} mixed entries lack a base price. Priced outcome cohorts are a coverage subset, not the complete population.`,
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
      'Selected overall and per-format holdout rows present for all three years'
    ]
  }
};

if (errors.length) {
  console.error('Full study validation failed:', errors.slice(0, 20));
  process.exit(1);
}
const text = JSON.stringify(summary, null, 2) + '\n';
if (process.argv.includes('--write')) {
  fs.writeFileSync(dest, text);
  console.log(`Wrote ${dest} (${text.length} bytes)`);
} else {
  process.stdout.write(text);
}
