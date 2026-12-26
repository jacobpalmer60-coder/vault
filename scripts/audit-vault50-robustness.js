#!/usr/bin/env node
/* Vault 5.0 Phase 5: decision robustness stress matrix on a synthetic fair
   package. Writes docs/audit/vault50/robustness.json and robustness.md (new
   Vault 5.0 receipts; never overwrites Vault 4.5/4.6 receipts). */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const C = require(path.join(ROOT, 'vault-contracts.js'));
const { loadVault } = require(path.join(ROOT, 'scripts', 'lib-market.js'));
const V = loadVault();
const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
const S = require(path.join(ROOT, 'strategy-engine.js'))(V, C, { DynastyIntelligence: DI });

const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
const LEAGUE = { season: 2026, league_id: 'vault50-robustness', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const NEAR_TIE_THRESHOLD = 0.01;
const r5 = x => Math.round(x * 1e5) / 1e5;

function fixtureTeams() {
  return [
    { rosterId: 1, teamName: 'T1', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('t1-qb0', 'T1 QB0', 'QB', 29, 20.4, 8160), P('t1-rb0', 'T1 RB0', 'RB', 23, 16.3, 6590), P('t1-rb1', 'T1 RB1', 'RB', 29, 8.2, 2790), P('t1-rb2', 'T1 RB2', 'RB', 25, 15.3, 5920),
      P('t1-wr0', 'T1 WR0', 'WR', 24, 9.2, 3940), P('t1-wr1', 'T1 WR1', 'WR', 23, 10.2, 4450), P('t1-wr2', 'T1 WR2', 'WR', 25, 13.9, 5430), P('t1-te0', 'T1 TE0', 'TE', 27, 6.4, 2480)
    ], picks: [K(2027, 1, 1, 3000)] },
    { rosterId: 2, teamName: 'T2', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
      P('t2-qb0', 'T2 QB0', 'QB', 29, 17.6, 7180), P('t2-rb0', 'T2 RB0', 'RB', 27, 7.8, 2970), P('t2-rb1', 'T2 RB1', 'RB', 29, 9.2, 3140), P('t2-rb2', 'T2 RB2', 'RB', 24, 12.1, 4960),
      P('t2-wr0', 'T2 WR0', 'WR', 28, 8.6, 3090), P('t2-wr1', 'T2 WR1', 'WR', 23, 7.8, 3610), P('t2-wr2', 'T2 WR2', 'WR', 29, 17.1, 5910), P('t2-te0', 'T2 TE0', 'TE', 30, 8.6, 2770)
    ], picks: [K(2027, 1, 2, 3000)] }
  ];
}

function run(teams, extra = {}) {
  const { options = {}, ...rest } = extra;
  return S.optimizeTrades({
    teams, slots: SLOTS, league: LEAGUE, myRosterId: 1, partnerRosterId: 2, objective: 'contend',
    recommendationMode: 'balanced',
    options: { maxPerSide: 1, maxPackageSize: 1, weekly: false, maxEvaluations: 80, deadlineMs: 120000, ...options },
    ...rest
  });
}

function summarize(variant, out, base) {
  const top = out.alternatives[0] || null, second = out.alternatives[1] || null;
  const margin = top && second ? r5(top.utility - second.utility) : null;
  const row = {
    variant: variant.id, driver: variant.driver, description: variant.description,
    request: variant.request || {},
    action: out.recommendation.action,
    key: top ? top.key : null,
    candidateId: out.recommendation.candidateId,
    mode: out.recommendation.mode, policy: out.objectivePolicy.id,
    bucket: top ? top.decision.marketPrice.fairnessBucket : null,
    pctApart: top ? top.decision.marketPrice.pctApart : null,
    managerUtility: top ? top.utility : null,
    partnerUtility: top ? top.partner.utility : null,
    alternatives: out.alternatives.length,
    topTwoMargin: margin,
    evaluations: out.search.evaluations,
    truncated: out.search.truncated === true,
    searchComplete: out.search.searchComplete === true,
    noSuitableOpportunity: out.recommendation.noSuitableOpportunity === true,
    excludedReasonCounts: out.modeFilter.excludedReasonCounts,
    incompleteEvidence: variant.incompleteEvidence === true,
    rationale: out.recommendation.rationale || ''
  };
  row.classification = classify(row, base);
  return row;
}

/* Classification: compare a variant with the base recommendation. Near-tie is a
   property of the top-two utility margin against the documented threshold. */
function classify(row, base) {
  if (row.incompleteEvidence) return 'incomplete-evidence';
  if (row.topTwoMargin != null && row.topTwoMargin <= NEAR_TIE_THRESHOLD) return 'near-tied';
  if (row.action === 'do-nothing' && row.truncated && row.managerUtility == null) return 'search-budget-dependent';
  if (row.action === base.action && row.key === base.key) return 'robust';
  return 'assumption-dependent';
}

let passed = 0, failed = 0; const failures = []; const results = []; const rows = [];
function check(name, fn) {
  try { const detail = fn(); passed++; results.push({ name, ok: true, detail: detail === undefined ? null : detail }); }
  catch (e) { failed++; failures.push({ name, error: e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : String(e) }); results.push({ name, ok: false, error: String(e && e.message || e) }); }
}
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || 'not equal') + `: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const close = (a, b, eps = 1e-3, m) => { if (!(typeof a === 'number' && Math.abs(a - b) <= eps)) throw new Error((m || 'not close') + `: got ${a}, expected ${b}`); };

const baseOut = run(fixtureTeams());
  const base = summarize({ id: 'base', driver: 'baseline', description: 'Balanced default, bounded policy, complete fair fixture; feasible recommendation frontier computed after mode eligibility' }, baseOut, { action: 'trade', key: 'player:t1-wr2=>player:t2-wr2' });
rows.push(base);

const variants = [
  { id: 'prices-all-up-10', driver: 'price-mark', description: 'All player market values +10%', expected: 'robust', mutate: t => { for (const x of t) for (const p of x.plist) p.value = Math.round(p.value * 1.10); } },
  { id: 'prices-all-down-10', driver: 'price-mark', description: 'All player market values -10%', expected: 'robust', mutate: t => { for (const x of t) for (const p of x.plist) p.value = Math.round(p.value * 0.90); } },
  { id: 'projections-all-up-10', driver: 'projection', description: 'All player PPG projections +10%', expected: 'robust', mutate: t => { for (const x of t) for (const p of x.plist) p.ppg = Math.round(p.ppg * 1.10 * 100) / 100; } },
  { id: 'projections-all-down-10', driver: 'projection', description: 'All player PPG projections -10%', expected: 'robust', mutate: t => { for (const x of t) for (const p of x.plist) p.ppg = Math.round(p.ppg * 0.90 * 100) / 100; } },
  { id: 'picks-all-up-25', driver: 'draft-capital-mark', description: 'All draft pick market values +25%', expected: 'robust', mutate: t => { for (const x of t) for (const p of x.picks) p.value = Math.round(p.value * 1.25); } },
  { id: 'legacy-linear-policy', driver: 'policy', description: 'Explicit legacy linear objective policy vault46-provisional', expected: 'robust', request: { objectivePolicy: 'vault46-provisional' } },
  { id: 'price-give-up-10', driver: 'price-mark', description: 'Only outgoing T1 WR2 market value +10% (synthetic mark shock)', expected: 'robust-or-dependent', mutate: t => { t[0].plist.find(p => p.id === 't1-wr2').value = Math.round(5430 * 1.10); } },
  { id: 'price-give-down-10', driver: 'price-mark', description: 'Only outgoing T1 WR2 market value -10% (synthetic mark shock)', expected: 'dependent', mutate: t => { t[0].plist.find(p => p.id === 't1-wr2').value = Math.round(5430 * 0.90); } },
  { id: 'price-get-up-10', driver: 'price-mark', description: 'Only incoming T2 WR2 market value +10% (synthetic mark shock)', expected: 'dependent', mutate: t => { t[1].plist.find(p => p.id === 't2-wr2').value = Math.round(5910 * 1.10); } },
  { id: 'price-get-down-10', driver: 'price-mark', description: 'Only incoming T2 WR2 market value -10% (synthetic mark shock)', expected: 'robust-or-dependent', mutate: t => { t[1].plist.find(p => p.id === 't2-wr2').value = Math.round(5910 * 0.90); } },
  { id: 'mode-strategic', driver: 'mode', description: 'Strategic mode with the same complete evidence and pool', expected: 'dependent', request: { recommendationMode: 'strategic' } },
  { id: 'mode-max-benefit', driver: 'mode', description: 'Max-benefit exploration mode with the same complete evidence and pool', expected: 'dependent', request: { recommendationMode: 'max-benefit' } },
  { id: 'search-budget-8', driver: 'search-budget', description: 'Tight deterministic search budget: 8 evaluations', expected: 'search-budget-dependent', request: { options: { maxEvaluations: 8 } } },
  { id: 'search-budget-16', driver: 'search-budget', description: 'Tight deterministic search budget: 16 evaluations', expected: 'robust-or-truncated', request: { options: { maxEvaluations: 16 } } },
  { id: 'incomplete-partner-evidence', driver: 'evidence', description: 'T2 WR0 projection/age/value removed; proposed fair package supplied for disclosure', expected: 'incomplete-evidence', incompleteEvidence: true,
    request: { proposed: { give: ['player:t1-wr2'], get: ['player:t2-wr2'] } },
    mutate: t => { const p = t[1].plist.find(x => x.id === 't2-wr0'); delete p.value; delete p.age; delete p.ppg; delete p.projected; } }
];
const byId = {};
for (const v of variants) {
  const teams = fixtureTeams();
  if (v.mutate) v.mutate(teams);
  const out = run(teams, v.request || {});
  const row = summarize(v, out, base);
  row.expected = v.expected;
  byId[v.id] = { row, out };
  rows.push(row);
}

/* 1. Base case and determinism */
check('base balanced recommendation is the fair both-gain package and is deterministic at a fixed deadline', () => {
  eq(base.action, 'trade');
  eq(base.key, 'player:t1-wr2=>player:t2-wr2');
  eq(base.mode, 'balanced'); eq(base.policy, 'vault50-bounded-v1');
  eq(base.bucket, 'Fair'); close(base.pctApart, 8.4656, 0.02);
  eq(base.searchComplete, true); eq(base.truncated, false);
  eq(base.alternatives, 3);
  assert(base.managerUtility > 0.01 && base.partnerUtility > 0.01, 'both sides measured positive');
  close(base.topTwoMargin, 0.06285, 1e-4);
  assert(base.topTwoMargin > NEAR_TIE_THRESHOLD, 'base is not a near-tie');
  eq(base.classification, 'robust');
  const again = run(fixtureTeams());
  const repeat = summarize({ id: 'base-repeat', driver: 'baseline', description: 'repeat' }, again, base);
  eq(repeat.key, base.key); eq(repeat.candidateId, base.candidateId);
  eq(repeat.evaluations, base.evaluations); eq(repeat.managerUtility, base.managerUtility);
  eq(repeat.rationale, base.rationale);
  return { key: base.key, candidateId: base.candidateId, margin: base.topTwoMargin, evaluations: base.evaluations, pctApart: base.pctApart };
});

/* 2. Symmetric assumption stresses stay robust */
check('symmetric market, projection, pick and default-policy stresses keep the same balanced recommendation', () => {
  const ids = ['prices-all-up-10', 'prices-all-down-10', 'projections-all-up-10', 'projections-all-down-10', 'picks-all-up-25', 'legacy-linear-policy'];
  const summary = {};
  for (const id of ids) {
    const row = byId[id].row;
    eq(row.classification, 'robust', id + ' classification');
    eq(row.action, 'trade', id + ' remains a trade');
    eq(row.key, base.key, id + ' keeps the same package');
    eq(row.bucket, 'Fair', id + ' stays inside Fair band');
    assert(row.pctApart < 14, id + ' inside Fair threshold');
    eq(row.mode, 'balanced');
  }
  for (const id of ids) summary[id] = { key: byId[id].row.key, pctApart: byId[id].row.pctApart, utility: byId[id].row.managerUtility, classification: byId[id].row.classification };
  summary['legacy-linear-policy'].policy = byId['legacy-linear-policy'].row.policy;
  return summary;
});

/* 3. Asymmetric single-asset mark shocks can flip the recommendation */
check('asymmetric single-asset price shocks flip the recommendation for some shocks and are classified assumption-dependent', () => {
  const ids = ['price-give-up-10', 'price-give-down-10', 'price-get-up-10', 'price-get-down-10'];
  const changed = [];
  for (const id of ids) {
    const row = byId[id].row;
    eq(row.action, 'trade', id + ' still finds a trade');
    assert(row.bucket === 'Fair', id + ' alternative stays Fair');
    if (row.key !== base.key) { eq(row.classification, 'assumption-dependent', id + ' changed classification'); changed.push(id); }
    else eq(row.classification, 'robust', id + ' unchanged classification');
  }
  assert(changed.includes('price-get-up-10'), 'incoming +10% shock changes top choice');
  assert(changed.includes('price-give-down-10'), 'outgoing -10% shock changes top choice');
  return { changed, rows: Object.fromEntries(ids.map(id => [id, { key: byId[id].row.key, pctApart: byId[id].row.pctApart, classification: byId[id].row.classification }])) };
});

/* 4. Mode change changes which package is surfaced, and keeps mode labels honest */
check('changing recommendation mode changes the top package and preserves mode labels', () => {
  for (const id of ['mode-strategic', 'mode-max-benefit']) {
    const row = byId[id].row;
    eq(row.action, 'trade', id + ' action');
    assert(row.key && row.key !== base.key, id + ' surfaces a different package than balanced base: ' + row.key);
    eq(row.classification, 'assumption-dependent', id + ' classification');
    eq(row.mode, id === 'mode-strategic' ? 'strategic' : 'max-benefit');
  }
  eq(byId['mode-strategic'].out.recommendation.mode, 'strategic');
  eq(byId['mode-max-benefit'].out.recommendation.mode, 'max-benefit');
  assert(!/Balanced opportunity/i.test(byId['mode-max-benefit'].row.rationale), 'max-benefit rationale never says balanced');
  return { strategicKey: byId['mode-strategic'].row.key, maxBenefitKey: byId['mode-max-benefit'].row.key, balancedKey: base.key };
});

/* 5. Incomplete partner evidence blocks balanced and never substitutes zero */
check('incomplete partner evidence blocks balanced mode, discloses incomplete subtotal and never fabricates zero', () => {
  const { row, out } = byId['incomplete-partner-evidence'];
  eq(row.action, 'do-nothing', 'no recommendation on incomplete partner evidence');
  eq(row.noSuitableOpportunity, true);
  eq(row.classification, 'incomplete-evidence');
  eq(out.alternatives.length, 0);
  assert(out.modeFilter.excludedReasonCounts['partner-evidence-incomplete'] > 0, 'partner evidence exclusion counted');
  eq(out.recommendation.acceptanceAssumption, false);
  assert(out.limitations.some(x => /Missing player projections|never silently converted to zero/i.test(x)), 'unknown/zero limitation disclosed');
  const p = out.proposed;
  assert(p && p.decision, 'proposed fair package resolved for disclosure');
  eq(p.partner.evidenceComplete, false);
  eq(p.partner.knownSubtotal, true);
  eq(p.partner.utility, null, 'unknown partner utility stays null, not zero');
  eq(p.partner.measuredBenefit, null, 'unknown measured benefit stays null');
  assert(p.partner.costComponents.length >= 0, 'known measured components list exists');
  return { action: row.action, excludedReasons: row.excludedReasonCounts, proposedPartnerUtility: p.partner.utility, knownSubtotal: p.partner.knownSubtotal, evidenceComplete: p.partner.evidenceComplete };
});

/* 6. Low search budgets are disclosed honestly and never present incomplete slices as proof */
check('tight search budgets disclose truncation and do not claim that no suitable package exists in the full pool', () => {
  const b8 = byId['search-budget-8'];
  eq(b8.row.action, 'do-nothing');
  eq(b8.row.truncated, true); eq(b8.row.searchComplete, false);
  eq(b8.out.search.globalOptimalityClaimed, false);
  eq(b8.row.classification, 'search-budget-dependent');
  assert(/Search was truncated/i.test(b8.row.rationale), 'truncated rationale sentence present: ' + b8.row.rationale);
  assert(/does not prove that no suitable or better package exists/i.test(b8.row.rationale), 'non-proof disclosure present');
  assert(b8.out.limitations.some(x => /searchComplete is false whenever search is truncated/i.test(x)), 'generic bounded-search limitation present');
  const b16 = byId['search-budget-16'].row;
  eq(b16.truncated, true); eq(b16.searchComplete, false);
  eq(b16.key, base.key, '16-evaluation slice finds the fair package');
  assert(/bounded search slice/i.test(b16.rationale), '16-eval rationale says bounded slice, not completed');
  assert(!/completed search slice/i.test(b16.rationale), '16-eval rationale does not call truncated search completed');
  return { budget8: { action: b8.row.action, evaluations: b8.row.evaluations, truncated: b8.row.truncated, rationale: b8.row.rationale }, budget16: { action: b16.action, evaluations: b16.evaluations, truncated: b16.truncated, rationale: b16.rationale } };
});

/* 7. Classifier thresholds and overall summary */
check('robustness classifier distinguishes robust, assumption-dependent, near-tied, incomplete-evidence and search-budget-dependent outcomes', () => {
  const fake = { action: 'trade', key: base.key, managerUtility: 0.3, topTwoMargin: 0.2, truncated: false, incompleteEvidence: false };
  eq(classify(fake, base), 'robust');
  eq(classify({ ...fake, key: 'player:x=>player:y' }, base), 'assumption-dependent');
  eq(classify({ ...fake, topTwoMargin: 0.004 }, base), 'near-tied');
  eq(classify({ ...fake, incompleteEvidence: true }, base), 'incomplete-evidence');
  eq(classify({ ...fake, action: 'do-nothing', key: null, managerUtility: null, topTwoMargin: null, truncated: true }, base), 'search-budget-dependent');
  eq(NEAR_TIE_THRESHOLD, 0.01);
  const robustTo = rows.filter(r => r.classification === 'robust' && r.variant !== 'base').map(r => r.variant);
  const sensitiveTo = rows.filter(r => r.classification === 'assumption-dependent').map(r => r.variant);
  const overall = sensitiveTo.length ? 'assumption-dependent' : 'robust';
  assert(robustTo.length >= 6, 'at least six robust stress variants');
  assert(sensitiveTo.length >= 2, 'at least two assumption-dependent variants');
  eq(overall, 'assumption-dependent');
  return { nearTieThreshold: NEAR_TIE_THRESHOLD, overall, robustTo, sensitiveTo, completeSearchBase: base.searchComplete };
});

/* 8. Safeguards: no probability or global optimality claims */
check('robustness runs make no acceptance-probability or global-optimality claims', () => {
  for (const id of ['base', ...variants.map(v => v.id)]) {
    const out = id === 'base' ? baseOut : byId[id].out;
    assert(!Object.prototype.hasOwnProperty.call(out.recommendation, 'acceptanceProbability'), id + ' no acceptanceProbability');
    eq(out.recommendation.acceptanceAssumption, false);
    eq(out.search.globalOptimalityClaimed, false);
    assert(out.limitations.some(x => /No acceptance probability/i.test(x)), id + ' acceptance limit note');
  }
  return { variantsChecked: 1 + variants.length, acceptanceProbabilityProduced: false, globalOptimalityClaimed: false };
});

const robustTo = rows.filter(r => r.classification === 'robust' && r.variant !== 'base').map(r => r.variant);
const sensitiveTo = rows.filter(r => r.classification === 'assumption-dependent').map(r => r.variant);
const overall = sensitiveTo.length ? 'assumption-dependent' : 'robust';
const outPath = path.join(ROOT, 'docs', 'audit', 'vault50', 'robustness.json');
const mdPath = path.join(ROOT, 'docs', 'audit', 'vault50', 'robustness.md');
const receipt = {
  schemaVersion: 'vault50-robustness-v1',
  generatedAt: new Date().toISOString(),
  engine: { strategyVersion: S.VERSION || null, recommendationPolicyVersion: S.RECOMMENDATION_POLICY_VERSION, defaultObjectivePolicy: S.DEFAULT_OBJECTIVE_POLICY },
  status: failed === 0 ? 'pass' : 'fail',
  assertions: { passed, failed, total: passed + failed },
  failures,
  scope: 'Phase 5 decision robustness stress matrix for one synthetic fair balanced recommendation across price marks, projections, draft pick marks, policy version, single-asset mark shocks, recommendation mode, search budget and incomplete evidence. Deterministic fixed-evaluation budget (default 80) with deadlineMs=120000 to remove wall-clock variation.',
  fixture: 'Synthetic fair fixture (T1 WR2 5,430 for T2 WR2 5,910; 8.4656% apart, Fair); not a price update or real league.',
  nearTieThreshold: NEAR_TIE_THRESHOLD,
  overallClassification: overall,
  summary: { base: { key: base.key, pctApart: base.pctApart, bucket: base.bucket, topTwoMargin: base.topTwoMargin }, robustTo, sensitiveTo, incompleteEvidence: rows.filter(r => r.classification === 'incomplete-evidence').map(r => r.variant), searchBudgetDependent: rows.filter(r => r.classification === 'search-budget-dependent').map(r => r.variant) },
  safeguards: { officialPricingChanged: false, officialGradingWeightsChanged: false, vaultValuesChanged: false, sleeperWrites: false, acceptanceProbabilityProduced: false, globalOptimalityClaimed: false },
  checks: results,
  variants: rows
};
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2) + '\n');
const md = [
  '# Vault 5.0 decision robustness',
  '',
  `Generated: ${receipt.generatedAt}`,
  `Status: **${receipt.status.toUpperCase()}** — ${passed}/${passed + failed} checks pass.`,
  '',
  `Scope: ${receipt.scope}`,
  '',
  '## Summary',
  '',
  `- Base recommendation: \`${base.key}\` (${base.action}, ${base.bucket}, ${base.pctApart}% apart, top-two margin ${base.topTwoMargin}).`,
  `- Overall classification: **${overall}**. The base choice survives symmetric ±10% price/projection stresses, +25% pick marks and the legacy linear policy, but changes under single-asset ±10% mark shocks and mode changes; incomplete evidence blocks it; tight search budgets are disclosed as incomplete.`,
  `- Robust variants: ${robustTo.join(', ')}`,
  `- Assumption-dependent variants: ${sensitiveTo.join(', ')}`,
  `- Incomplete-evidence variants: ${rows.filter(r => r.classification === 'incomplete-evidence').map(r => r.variant).join(', ')}`,
  `- Search-budget-dependent variants: ${rows.filter(r => r.classification === 'search-budget-dependent').map(r => r.variant).join(', ')}`,
  '',
  'These are policy stress tests, not probabilities. No global optimality or acceptance probability is produced. No official pricing, grading weight or Vault Values changed.',
  '',
  '## Variants',
  '',
  '| Variant | Driver | Action | Top package | Bucket | Margin | Evaluations | Truncated | Classification |',
  '| --- | --- | --- | --- | --- | ---: | ---: | --- | --- |',
  ...rows.map(r => `| ${r.variant} | ${r.driver} | ${r.action} | ${r.key ? '`' + r.key + '`' : '—'} | ${r.bucket || '—'} | ${r.topTwoMargin == null ? '—' : r.topTwoMargin} | ${r.evaluations} | ${r.truncated ? 'yes' : 'no'} | ${r.classification} |`),
  '',
  '## Checks',
  '',
  ...results.map(r => `- ${r.ok ? 'PASS' : 'FAIL'} — ${r.name}`),
  ''
].join('\n');
fs.writeFileSync(mdPath, md + '\n');
for (const r of results) console.log((r.ok ? 'ok   ' : 'FAIL ') + r.name);
if (failed) console.log(JSON.stringify(failures, null, 2));
console.log(JSON.stringify({ passed, failed, total: passed + failed, overall, receipt: 'docs/audit/vault50/robustness.json', markdown: 'docs/audit/vault50/robustness.md' }));
process.exit(failed ? 1 : 0);
