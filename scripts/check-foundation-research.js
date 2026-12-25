#!/usr/bin/env node
'use strict';
/* Research publication and provenance guards. Runs scripts in isolated temp files;
   no network, no private data, no raw archive required. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..');
let checks = 0;
const ok = (v, m) => { checks++; assert.ok(v, m); };
const eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-foundation-research-'));
const cleanEnv = { ...process.env };
for (const k of ['WORKFLOW_RUN_ID', 'ARTIFACT_ID', 'ARTIFACT_DIGEST', 'SOURCE_SHA', 'FULL_STUDY_PATH']) delete cleanEnv[k];
function run(script, args, env = cleanEnv) {
  const r = spawnSync(process.execPath, [path.join(ROOT, script), ...args], { encoding: 'utf8', env, cwd: ROOT });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}
const write = (name, data) => { const p = path.join(tmp, name); fs.writeFileSync(p, typeof data === 'string' ? data : JSON.stringify(data)); return p; };

/* 1. Prospective control report publication: valid, zero-row and inconsistent reports. */
const paired = (over = {}) => ({ n: 1000, leagues: 60, delta: 0.01, approximate95CI: [-1, -0.2], ...over });
const packageComparisons = Object.fromEntries(['raw-additive', 'archived-vault-additive', 'confidence-additive', 'estimated-vba', 'raw-power-2'].map(k => [k, paired()]));
const formatBlock = (n = 1000) => ({
  n, days: 20,
  versusRaw: paired({ n }), versusLive: paired({ n }),
  package: { n, days: 20, leagues: 60, comparisons: packageComparisons }
});
const controlReport = {
  kind: 'confidence-shadow-evaluation', generated: '2026-12-24T00:00:00Z', start: '2026-11-01', end: '2026-12-01',
  formats: { sf: formatBlock(), oneQB: formatBlock() },
  coverage: {
    sf: { sampled: 1200, noSnapshot: 100, missingPrice: 100, complete: 1000 },
    oneQB: { sampled: 1200, noSnapshot: 100, missingPrice: 100, complete: 1000 }
  }
};
const controlSrc = write('control-valid.json', controlReport), controlOut = path.join(tmp, 'control-out.json');
let r = run('scripts/publish-control-research.js', [controlSrc, controlOut]);
eq(r.code, 0, 'valid control report publishes: ' + r.err);
const published = JSON.parse(fs.readFileSync(controlOut, 'utf8'));
eq(published.kind, 'control-price-shadow'); eq(published.formats.sf.eligible, true); eq(published.formats.sf.package.eligible, true);
eq(published.formats.sf.coverage.complete, 1000); eq(published.scope.includes('No automatic promotion'), true);

const zero = JSON.parse(JSON.stringify(controlReport));
zero.formats.sf.n = 0; zero.formats.sf.versusRaw.n = 0; zero.formats.sf.versusLive.n = 0; zero.formats.sf.package.n = 0;
zero.coverage.sf = { sampled: 100, noSnapshot: 100, missingPrice: 0, complete: 0 };
r = run('scripts/publish-control-research.js', [write('control-zero.json', zero), path.join(tmp, 'zero-out.json')]);
ok(r.code !== 0 && /Zero-row research report/.test(r.err), 'zero-row control report is rejected');

const zeroPkg = JSON.parse(JSON.stringify(controlReport));
zeroPkg.formats.sf.package.n = 0;
r = run('scripts/publish-control-research.js', [write('control-zero-pkg.json', zeroPkg), path.join(tmp, 'zero-pkg-out.json')]);
ok(r.code !== 0 && /Zero-row package report/.test(r.err), 'zero-row package report is rejected');

const badSum = JSON.parse(JSON.stringify(controlReport));
badSum.coverage.sf.noSnapshot = 200;
r = run('scripts/publish-control-research.js', [write('control-bad-sum.json', badSum), path.join(tmp, 'bad-sum-out.json')]);
ok(r.code !== 0 && /Invalid coverage/.test(r.err), 'inconsistent coverage is rejected');

const badRange = JSON.parse(JSON.stringify(controlReport));
badRange.start = '2026-12-02'; badRange.end = '2026-12-01';
r = run('scripts/publish-control-research.js', [write('control-bad-range.json', badRange), path.join(tmp, 'bad-range-out.json')]);
ok(r.code !== 0 && /date range/.test(r.err), 'reversed date range is rejected');

/* 2. Contextual validation runner: explicit row denominators and no uncomputed baseline claim. */
const ctxFile = write('contextual.jsonl', JSON.stringify({ season: 2026, tradeId: 't', leagueId: 'l', rosterId: 'r' }) + '\n');
r = run('scripts/validate-contextual-decisions.js', [ctxFile, '2025']);
const ctx = JSON.parse(r.out);
eq(r.code, 1, 'no scored rows exits nonzero');
eq(ctx.rows, 0); eq(ctx.totalRows, 1); eq(ctx.otherSeasonRows, 1); eq(ctx.scoredRows, 0);
ok(ctx.notes.some(n => n.includes('does not compute a matched non-trading baseline')), 'baseline limitation is explicit');
ok(!ctx.notes.some(n => /compare against comparable non-trading teams/i.test(n)), 'no uncomputed non-trading baseline claim');

/* 3. Full-study summary: provenance must be explicit; no hardcoded workflow/artifact ids; denominators. */
const rawStudy = {
  schema: 4, kind: 'full-completed-trade-study', allowPickProxy: false, builtAt: '2026-12-23T00:00:00Z',
  scope: 'fixture scope', timingMethod: 'fixture timing method', suppressed: 0, rows: [], laterPickComparables: [], proxyValidation: {}, inputFingerprints: {},
  relativeTiming: {
    method: 'fixture relative method', suppressed: 0,
    counts: {
      packages: 6, playerOnly: 3, mixedPackages: 3, missingBase: 2, missingPrior: 0, weakSignal: 2, qualified: 2,
      byMix: {
        'player-only': { packages: 3, missingBase: 1, missingPrior: 0, weakSignal: 1, qualified: 1 },
        mixed: { packages: 3, missingBase: 1, missingPrior: 0, weakSignal: 1, qualified: 1 }
      }
    },
    cohorts: [
      { year: 2024, split: 'league-holdout', dimension: 'overall', format: 'all', packageShape: 'all', priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] },
      { year: 2025, split: 'league-holdout', dimension: 'overall', format: 'all', packageShape: 'all', priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] },
      { year: 2026, split: 'league-holdout', dimension: 'overall', format: 'all', packageShape: 'all', priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] },
      { year: 2024, split: 'development', dimension: 'overall', format: 'all', packageShape: 'all', priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] },
      { year: 2025, split: 'development', dimension: 'overall', format: 'all', packageShape: 'all', priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] },
      { year: 2026, split: 'development', dimension: 'overall', format: 'all', packageShape: 'all', priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] }
    ]
  },
  timingCohorts: [],
  census: [2024, 2025, 2026].map(year => ({
    year, sourceSha: 'fixture', entries: 2, valid: 2, invalid: 0, priced: 1, missingPrice: 1,
    playerOnly: 1, containsPicks: 1, playerLegs: 0, playerLegsMissingBaseline: 0, playerLegsUnknownTrend: 0,
    formats: { oneQB: { valid: 2, priced: 1, missingPrice: 1 } }, priceDiagnostics: { pricedUsingCommunity: 0, pricedUsingProxy: 0 }
  }))
};
// Add the minimum asset-shape rows required by the summary contract (oneQB/sf, player-only and mixed).
for (const f of ['oneQB', 'sf']) for (const shape of ['player-only', 'mixed']) for (const year of [2024, 2025, 2026]) {
  rawStudy.relativeTiming.cohorts.push({ year, split: 'league-holdout', dimension: 'assets', format: f, packageShape: shape, priceBand: 'all', trend: 'all', trades: 2, distinctLeaguesAtLeast: 2, meanPriorReturnSpread: 0, horizons: [] });
}
const rawPath = write('raw-study.json', rawStudy);
r = run('scripts/dynasty-full-study-summary.js', [rawPath]);
ok(r.code !== 0 && /workflow run id missing or invalid/.test(r.err), 'summary rejects missing provenance');
ok(/artifact id missing or invalid/.test(r.err) && /artifact digest missing or invalid/.test(r.err) && /source SHA missing or invalid/.test(r.err), 'all provenance fields are required');

const summaryOut = path.join(tmp, 'summary.json');
const digest = 'sha256:' + 'a'.repeat(64), sourceSha = 'b'.repeat(40);
r = run('scripts/dynasty-full-study-summary.js', [rawPath, '--output', summaryOut, '--write', '--workflow-run-id', '123', '--artifact-id', '456', '--artifact-digest', digest, '--source-sha', sourceSha]);
eq(r.code, 0, 'valid summary fixture writes: ' + r.err);
const sum = JSON.parse(fs.readFileSync(summaryOut, 'utf8'));
eq(sum.provenance.workflowRunId, 123); eq(sum.provenance.artifactId, 456); eq(sum.provenance.artifactDigest, digest); eq(sum.provenance.sourceSha, sourceSha);
eq(sum.validation.passed, true); eq(sum.validation.errorCount, 0);
eq(sum.denominators.price.archiveEntries, 6); eq(sum.denominators.price.validEntries, 6);
eq(sum.denominators.price.pricedEntries, 3); eq(sum.denominators.price.unpricedEntries, 3);
eq(sum.denominators.price.pricedPctOfValid, 50); eq(sum.denominators.price.pricedPctOfArchive, 50);
eq(sum.denominators.relativeTiming.qualified, 2); eq(sum.denominators.relativeTiming.qualificationPctOfPackages, 33.33);
ok(sum.findings.coverageLimit.includes('3 valid packages') && sum.findings.coverageLimit.includes('2 of 6 packages qualify'), 'coverage text separates paid price coverage from qualification');
const summarySource = fs.readFileSync(path.join(ROOT, 'scripts/dynasty-full-study-summary.js'), 'utf8');
ok(!summarySource.includes('51457011238') && !summarySource.includes('17714643022') && !summarySource.includes('e3809ebaf7ab7a89deb42fe01593ccec36cd26d6a834ca630a68f0175a746f2e') && !summarySource.includes('d9e8eb824cabbb08997e70244a7aa040d20d4ca9'), 'summary generator has no hardcoded run/artifact provenance');

const receipt = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/market-history/dynasty-intelligence-full-study.json'), 'utf8'));
const censusTotal = receipt.census.reduce((a, x) => ({ entries: a.entries + x.entries, valid: a.valid + x.valid, invalid: a.invalid + x.invalid, priced: a.priced + x.priced, missingPrice: a.missingPrice + x.missingPrice }), { entries: 0, valid: 0, invalid: 0, priced: 0, missingPrice: 0 });
eq(receipt.denominators.price.pricedEntries, censusTotal.priced, 'published receipt price denominator matches census');
eq(receipt.denominators.price.unpricedEntries, censusTotal.missingPrice);
eq(censusTotal.priced + censusTotal.missingPrice, censusTotal.valid, 'published census priced + unpriced = valid');
const c = receipt.relativeTimingCounts;
eq(c.packages - c.missingBase - c.missingPrior - c.weakSignal, c.qualified, 'relative-timing filter arithmetic');
eq(receipt.denominators.relativeTiming.qualified, c.qualified);
ok(receipt.findings.coverageLimit.includes(censusTotal.priced.toLocaleString() + ' valid packages') && receipt.findings.coverageLimit.includes('not the complete population'), 'receipt separates same-date priced coverage from relative-timing qualification');
ok(receipt.findings.coverageLimit.includes(c.qualified.toLocaleString() + ' of ' + c.packages.toLocaleString() + ' packages qualify'), 'receipt labels qualified count as a filtered subset');

console.log('PASS research publication, denominator and provenance checks (' + checks + ' assertions)');
