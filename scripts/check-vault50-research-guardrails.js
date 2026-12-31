#!/usr/bin/env node
/* Vault 5.0 historical research and evidence guardrails audit.
 * Audits checked-in public receipts for population arithmetic, filter order,
 * coverage, horizon immaturity and stated research limits; writes a
 * pre-registered protocol without inventing unavailable archive results.
 * Run: node scripts/check-vault50-research-guardrails.js
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const results = [];
function check(name, fn) {
  try { const detail = fn(); results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { results.push({ name, ok: false, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(a, b, msg) { if (a !== b) throw new Error((msg || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
function close(a, b, eps, msg) { if (!(Math.abs(a - b) <= eps)) throw new Error((msg || 'not close') + `: got ${a}, expected ${b}`); }
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const json = rel => JSON.parse(read(rel));
const pct = (a, b) => b > 0 ? 100 * a / b : null;

const study = json('data/market-history/dynasty-intelligence-full-study.json');
const timing = json('data/market-history/relative-timing-summary.json');
const lifecycle = json('data/market-history/asset-lifecycle-research.json');
const gold = json('data/market-history/dynasty-intelligence-gold.json');
const studyDoc = read('docs/full-completed-trade-study.md');
const evidenceDoc = read('docs/historical-strategy-evidence.md');
const priceDoc = read('docs/PROSPECTIVE_PRICE_VALIDATION.md');

check('full-study census arithmetic and filter order reconcile independently', () => {
  eq(study.schema, 1); eq(study.kind, 'dynasty-intelligence-full-study-summary');
  assert(study.provenance && /^[a-f0-9]{40}$/.test(study.provenance.sourceSha || ''), 'source SHA provenance');
  assert(study.provenance.artifactDigest && study.provenance.artifactDigest.startsWith('sha256:'), 'artifact digest provenance');
  assert(Array.isArray(study.census) && study.census.length === 3, 'three season census rows');
  let entries = 0, valid = 0, invalid = 0, priced = 0, missingPrice = 0;
  for (const row of study.census) {
    eq(row.valid + row.invalid, row.entries, `valid+invalid=entries ${row.year}`);
    eq(row.priced + row.missingPrice, row.valid, `priced+missingPrice=valid ${row.year}`);
    close(row.pricedPct, pct(row.priced, row.valid), 0.02, `pricedPct ${row.year}`);
    entries += row.entries; valid += row.valid; invalid += row.invalid; priced += row.priced; missingPrice += row.missingPrice;
  }
  const d = study.denominators;
  eq(d.price.archiveEntries, entries, 'archive entries denominator');
  eq(d.price.validEntries, valid, 'valid entries denominator');
  eq(d.price.invalidEntries, invalid, 'invalid entries denominator');
  eq(d.price.pricedEntries, priced, 'priced entries denominator');
  eq(d.price.unpricedEntries, missingPrice, 'unpriced entries denominator');
  close(d.price.validPctOfArchive, pct(valid, entries), 0.02);
  close(d.price.pricedPctOfValid, pct(priced, valid), 0.02);
  const rt = study.relativeTimingCounts;
  eq(rt.packages, d.relativeTiming.packages, 'relative timing package denominator');
  eq(rt.packages - rt.missingBase - rt.missingPrior - rt.weakSignal, rt.qualified, 'sequential filter arithmetic');
  eq(rt.packages, rt.playerOnly + rt.mixedPackages, 'mix partition');
  for (const mix of ['player-only', 'mixed']) {
    const m = rt.byMix[mix], md = d.relativeTiming.byMix[mix];
    eq(m.packages - m.missingBase - m.missingPrior - m.weakSignal, m.qualified, `${mix} filter arithmetic`);
    eq(m.packages, md.packages, `${mix} package denominator`);
    eq(m.qualified, md.qualified, `${mix} qualified denominator`);
    close(100 * m.qualified / m.packages, md.qualificationPct, 0.02, `${mix} qualification rate`);
    close(100 * m.missingBase / m.packages, md.missingBasePct, 0.02, `${mix} missing base rate`);
  }
  eq(rt.byMix['player-only'].packages, rt.playerOnly);
  eq(rt.byMix.mixed.packages, rt.mixedPackages);
  eq(rt.byMix['player-only'].qualified + rt.byMix.mixed.qualified, rt.qualified);
  const expected = { packages: 6079976, qualified: 616652, priced: 2365814 };
  eq(rt.packages, expected.packages, 'documented package count');
  eq(rt.qualified, expected.qualified, 'documented qualified count');
  eq(d.price.pricedEntries, expected.priced, 'documented same-date priced count');
  return { archiveEntries: entries, validEntries: valid, pricedEntries: priced, pricedPctOfValid: d.price.pricedPctOfValid, relativeQualified: rt.qualified, qualificationPct: d.relativeTiming.qualificationPctOfPackages };
});

check('study limitations disclose dependence, mixed coverage, immaturity and non-causal scope', () => {
  assert(Array.isArray(study.limitations) && study.limitations.length >= 4, 'limitations list');
  const text = study.limitations.join(' ');
  assert(/per-season archived entries/i.test(text) && /not a cross-season unique/i.test(text), 'per-season census limitation');
  assert(/asymmetric/i.test(text) && /mixed packages/i.test(text), 'mixed package coverage disclosure');
  assert(/share players, picks and leagues/i.test(text) && /no calibrated significance or causal effect/i.test(text), 'dependence and non-causal disclosure');
  assert(/2026 90-day horizons are partly immature/i.test(text), 'immaturity disclosure');
  assert(/historical market-provider prices, not independent Vault prices/i.test(text), 'price provenance limitation');
  eq(study.validation && study.validation.passed, true, 'stored receipt validation passed');
  return { limitationCount: study.limitations.length };
});

check('older player-only relative-timing receipt is labelled distinct from schema-4 mixed study', () => {
  assert(timing && timing.kind, 'timing receipt kind');
  assert(/player-only/i.test(timing.scope || ''), 'player-only scope label');
  assert(/not independent Vault prices/i.test(timing.scope || ''), 'provider price distinction');
  assert(/descriptive results, no calibrated significance/i.test(timing.scope || ''), 'descriptive-only claim');
  assert(/Repeated players and leagues create dependence/i.test(timing.scope || ''), 'dependence disclosed');
  const c = timing.counts;
  eq(c.playerOnly, c.missingBase + c.missingPrior + c.weakSignal + c.qualified, 'player-only filter arithmetic');
  assert(timing.archiveEntries >= c.playerOnly, 'archive entries cover player-only count');
  assert(!study.relativeTimingCounts || study.provenance.artifactSchema === 4, 'mixed study schema 4 is separate from older receipt');
  assert(/published `relative-timing-summary\.json` receipt is older \*\*player-only\*\* research/i.test(studyDoc), 'documentation preserves old receipt label');
  assert(/must stay labeled player-only until the study is rerun/i.test(studyDoc), 'documentation forbids relabeling old receipt');
  return { olderReceiptQualifiedPlayerOnly: c.qualified, olderReceiptScope: 'player-only', currentMixedStudyQualified: study.relativeTimingCounts.qualified };
});

check('research methodology documents temporal guardrails and withheld conclusions', () => {
  assert(/Inclusion and orientation depend only on dated prior prices, never on future outcomes/i.test(studyDoc), 'pre-outcome inclusion rule');
  assert(/missing exact-date quote stays missing rather than borrowing a stale quote/i.test(studyDoc), 'exact-date lookup rule');
  assert(/Horizons after the latest available date stay immature/i.test(studyDoc), 'immaturity rule');
  assert(/not a cross-season unique transaction census/i.test(studyDoc), 'dependence rule');
  assert(/must not be counted as separate causal wins/i.test(studyDoc), 'overlap/causal guardrail');
  assert(/not a calibrated contention probability/i.test(evidenceDoc), 'historical strategy proxy disclaimer');
  assert(/No rookie PPG is invented/i.test(evidenceDoc), 'missing prospect production not imputed');
  assert(/using only a snapshot published before the trade UTC day/i.test(priceDoc), 'prospective price temporal rule');
  assert(/reject snapshots updated on or after the trade UTC day/i.test(priceDoc), 'prospective price leakage guard');
  assert(/Do not backfill old captures/i.test(priceDoc), 'prospective capture commitment');
  return { methodologyDocsChecked: 3 };
});

check('asset-lifecycle research inventory and chronological validation status are disclosed', () => {
  eq(lifecycle.schema, 'vault-asset-lifecycle-research-v1');
  const inv = lifecycle.recordInventory;
  assert(inv && inv.totals && Array.isArray(inv.files), 'record inventory');
  eq(inv.totals.files, inv.files.length, 'files count matches inventory rows');
  eq(Object.values(inv.totals.byCategory).reduce((a, b) => a + b, 0), inv.files.length, 'category totals sum');
  eq(inv.files.filter(f => f.eligibleForPopulation).length, inv.totals.eligibleFiles, 'eligible files count');
  assert(lifecycle.eligibleRecordsUsed != null, 'eligible records reported');
  assert(lifecycle.chronologicalLeagueSeparatedValidation != null, 'chronological validation status');
  assert(Array.isArray(lifecycle.populationLimits) && lifecycle.populationLimits.length > 0, 'population limits');
  assert(/No network requests|No network/i.test(lifecycle.scope || ''), 'no collection scope');
  assert(lifecycle.noSideEffects && lifecycle.noSideEffects.pricingChanged === false, 'no pricing side effects');
  return { inventoryFiles: inv.totals.files, eligibleFiles: inv.totals.eligibleFiles, chronological: lifecycle.chronologicalLeagueSeparatedValidation };
});

check('Gold dynasty receipt declares bounded read-only provenance and no future production', () => {
  assert(gold && /Sleeper public API v1/i.test(gold.source || ''), 'Gold source');
  assert(/bounded single-season reads/i.test(gold.source || ''), 'bounded reads');
  assert(/No private DB|no private DB/i.test(gold.source || ''), 'no private DB');
  assert(gold.methodology && /Future drafted players are unknown; no future production/i.test(gold.methodology.picks || ''), 'no invented future production');
  assert(/Current roster snapshot plus transaction adds\/drops/i.test(gold.methodology?.rosterTimeline || ''), 'roster timeline scope');
  return { goldSource: gold.source, schema: gold.schema };
});

// Pre-registered protocol: questions that can be answered with existing
// checked-in evidence are distinguished from archive-blocked questions.
const protocol = {
  schema: 'vault50-research-protocol-v1',
  registeredAt: new Date().toISOString(),
  purpose: 'Pre-registered descriptive research plan for Vault 5.0. No naive pooling, causal claims, backfilled captures or new bulk collection.',
  guardrails: [
    'Freeze decision-date inputs only; outcome horizons never choose eligibility or orientation.',
    'Use exact-date quotes where specified; missing prices stay missing and are never zero.',
    'Split chronologically by season and keep whole leagues together; do not pool across seasons without league-clustered uncertainty.',
    'Report coverage, missingness, maturity and repeated-asset dependence before estimates.',
    'Separate market evidence from roster/production/draft-conversion and causal win evidence.',
    'No new predictive or causal claims without chronological league-separated holdout validation.'
  ],
  verifiedEvidence: {
    fullStudy: {
      receipt: 'data/market-history/dynasty-intelligence-full-study.json',
      sourceSha: study.provenance.sourceSha,
      archiveEntries: study.denominators.price.archiveEntries,
      validPackages: study.denominators.price.validEntries,
      sameDatePricedPackages: study.denominators.price.pricedEntries,
      relativeTimingQualified: study.relativeTimingCounts.qualified,
      coverageNote: 'Per-season archived entries, not unique cross-season transactions; 2026 90-day horizons partly immature.'
    },
    olderPlayerOnlyReceipt: {
      receipt: 'data/market-history/relative-timing-summary.json',
      qualified: timing.counts.qualified,
      scope: 'player-only only; distinct from the schema-4 mixed study'
    },
    gold: {
      receipt: 'data/market-history/dynasty-intelligence-gold.json',
      source: gold.source
    }
  },
  plans: [
    { id: 'draft', question: 'Do draft classes or rookie selection profiles predict subsequent production?', status: 'archive-blocked', currentSupport: 'Historical draft/selection provenance is not in the checked-in compact archive.', requiredArchive: ['draft class', 'exact slot', 'selection-day market price', 'subsequent production and current descendants'], allowedClaims: 'descriptive only after coverage audit' },
    { id: 'championship-construction', question: 'Which observed roster construction features distinguish title teams?', status: 'archive-blocked', currentSupport: 'Compact trade archive lacks verified roster, lineup and playoff bracket snapshots.', requiredArchive: ['weekly rosters/starters', 'league scoring settings', 'playoff brackets', 'ownership tenure'], allowedClaims: 'descriptive association, no causal construction rule' },
    { id: 'trade-timing', question: 'Did packages with weaker prior returns outperform after trades?', status: 'published-descriptive', currentSupport: 'Schema-4 full study and older player-only receipt.', requiredArchive: ['already studied from archive'], allowedClaims: 'descriptive relative-timing outcome only, no causal or future-return guarantee' },
    { id: 'preservation', question: 'Did acquired assets retain market value across horizons?', status: 'published-descriptive', currentSupport: 'Market retention and timing receipts; exact lineage blocked where archive pick tokens are compact.', requiredArchive: ['exact pick lineage for lineage-specific claims'], allowedClaims: 'descriptive market evidence only' },
    { id: 'sacrifice', question: 'What market value did managers surrender relative to acquired packages?', status: 'published-descriptive', currentSupport: 'Same-date price denominators exist in full study; strategic sacrifice needs roster context.', requiredArchive: ['contemporaneous rosters and projections for strategic sacrifice'], allowedClaims: 'market sacrifice descriptive; no hindsight decision grading' },
    { id: 'competitive-improvement', question: 'How did trades change actual competitive outcomes?', status: 'archive-blocked', currentSupport: 'Public compact archive cannot supply verified lineups, matchups, schedule and scoring joins; modeled site counterfactuals are separate.', requiredArchive: ['verified rosters', 'lineups', 'matchups', 'playoff brackets'], allowedClaims: 'retrospective counterfactual only, never causal proof' },
    { id: 'manager-persistence', question: 'Does manager trade effectiveness persist across seasons?', status: 'archive-blocked', currentSupport: 'Requires continuous ownership tenure and league-clustered repeated manager observations.', requiredArchive: ['ownership history', 'continuous tenure', 'league-clustered panels'], allowedClaims: 'descriptive persistence only with uncertainty' },
    { id: 'rebuild', question: 'Did rebuilding trades improve later roster strength?', status: 'archive-blocked', currentSupport: 'Requires frozen pre-trade roster state, later lineup outcomes and pick conversions.', requiredArchive: ['pre-trade rosters', 'later rosters', 'pick conversions', 'draft capital'], allowedClaims: 'retrospective descriptive, no automatic rebuild grade' },
    { id: 'aging', question: 'How does production change with age across positions and formats?', status: 'archive-blocked', currentSupport: 'Checked-in age curve is a supporting model context, not a league-separated longitudinal validation.', requiredArchive: ['longitudinal player production with exposure and format controls'], allowedClaims: 'descriptive cohort curves only' },
    { id: 'replacement', question: 'What replacement level is appropriate by format and league size?', status: 'archive-blocked', currentSupport: 'Strategy fixtures define replacement via lineup demand; full-population league validation is not in checked-in archive.', requiredArchive: ['rosters', 'settings', 'weekly projections or outcomes across league sizes'], allowedClaims: 'definition-dependent replacement, not universal value' },
    { id: 'strategy', question: 'Which provisional strategy objective aligns with later outcomes?', status: 'archive-blocked', currentSupport: 'Vault 5.0 objective tests are synthetic fixtures; no chronological league-separated holdout exists.', requiredArchive: ['frozen pre-decision inputs', 'later outcomes', 'league-clustered splits'], allowedClaims: 'no new predictive strategy claims before holdout validation' }
  ],
  withheldConclusions: [
    'No causal effect of any individual trade on wins or championships.',
    'No empirically calibrated playoff/championship probability or dispersion estimate.',
    'No manager composite skill score or persistence claim.',
    'No future draft-class production or market-return forecast.',
    'No relabeling of the older player-only relative-timing receipt as mixed-package evidence.'
  ]
};
fs.mkdirSync(path.join(ROOT, 'docs/audit/vault50'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/research-protocol.json'), JSON.stringify(protocol, null, 2) + '\n');
const failed = results.filter(r => !r.ok);
const receipt = {
  schema: 'vault50-research-guardrails-v1',
  generatedAt: new Date().toISOString(),
  status: failed.length ? 'failed' : 'passed',
  checks: results,
  protocol: 'docs/audit/vault50/research-protocol.json',
  summary: {
    passed: results.length - failed.length, failed: failed.length,
    population: 'checked-in public receipts and methodology documents; no new collection or private archive access',
    claimsWithheld: protocol.withheldConclusions.length,
    archiveBlockedPlans: protocol.plans.filter(p => p.status === 'archive-blocked').length,
    publishedDescriptivePlans: protocol.plans.filter(p => p.status === 'published-descriptive').length
  }
};
fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/research-guardrails.json'), JSON.stringify(receipt, null, 2) + '\n');
for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name);
if (failed.length) { for (const f of failed) console.error(f.error || f.name); process.exit(1); }
console.log(`Vault 5.0 research guardrails: ${results.length}/${results.length} passed; wrote research-protocol.json and research-guardrails.json`);
