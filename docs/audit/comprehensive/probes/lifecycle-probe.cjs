/* Read-only audit probe for stored lifecycle and ownership receipts.
   Usage: node docs/audit/comprehensive/probes/lifecycle-probe.cjs <repoRoot> */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(process.argv[2] || '.');
const J = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const close = (a, b, tol = 0.011) => Math.abs((a || 0) - (b || 0)) <= tol;
const out = {};

function auditLedger(name, ledger, coverage) {
  const comps = ledger.componentSummaries || [];
  const sums = k => comps.reduce((s, c) => s + (Number.isFinite(c[k]) ? c[k] : 0), 0);
  const keys = ['originalCapitalIntroduced', 'additionalCapitalIntroduced', 'holdingPeriodAppreciation', 'tradeExecutionGainsLosses', 'draftConversionImpact', 'releaseWriteOffs', 'currentDescendantValue', 'observedPeriodNominalReturn', 'lifetimeNominalReturn', 'residual'];
  const calc = {}; for (const k of keys) calc[k] = +sums(k).toFixed(4);
  const verified = comps.filter(c => c.verified === true), approx = comps.filter(c => c.verified !== true);
  const identityFail = [], reportedResidualBad = [], lifetimeScope = {};
  for (const c of comps) {
    const id = (c.originalCapitalIntroduced || 0) + (c.additionalCapitalIntroduced || 0) + (c.holdingPeriodAppreciation || 0) + (c.tradeExecutionGainsLosses || 0) + (c.draftConversionImpact || 0) + (c.releaseWriteOffs || 0) - (c.currentDescendantValue || 0);
    if (!close(id, c.residual, 0.011)) identityFail.push({ componentId: c.componentId, calcResidual: +id.toFixed(4), reported: c.residual });
    if (!close(c.observedPeriodNominalReturn || 0, (c.holdingPeriodAppreciation || 0) + (c.tradeExecutionGainsLosses || 0) + (c.draftConversionImpact || 0) + (c.releaseWriteOffs || 0), 0.011)) reportedResidualBad.push({ componentId: c.componentId, observedReturn: c.observedPeriodNominalReturn, parts: (c.holdingPeriodAppreciation || 0) + (c.tradeExecutionGainsLosses || 0) + (c.draftConversionImpact || 0) + (c.releaseWriteOffs || 0) });
    const sc = c.returnScope || 'unknown'; lifetimeScope[sc] = (lifetimeScope[sc] || 0) + 1;
  }
  const sumVerified = {}, sumApprox = {};
  for (const k of keys) { sumVerified[k] = +verified.reduce((s, c) => s + (c[k] || 0), 0).toFixed(4); sumApprox[k] = +approx.reduce((s, c) => s + (c[k] || 0), 0).toFixed(4); }
  const reported = {};
  for (const k of ['verifiedTotal', 'approximateTotal', 'allTotal']) reported[k] = ledger[k];
  function matchReported(rep, calcObj) { if (!rep || typeof rep !== 'object') return null; const m = {}; for (const k of keys) { if (rep[k] && typeof rep[k] === 'object' && 'value' in rep[k]) m[k] = { reported: rep[k].value, calc: calcObj[k], match: close(rep[k].value, calcObj[k], 0.011) }; } return m; }
  return {
    name, coverage,
    componentSummariesCount: comps.length, verifiedCount: verified.length, approximateCount: approx.length,
    coverageCounts: { components: coverage?.components, verified: coverage?.verifiedComponents, approximate: coverage?.approximateComponents },
    countMatchesCoverage: comps.length === coverage?.components && verified.length === coverage?.verifiedComponents && approx.length === coverage?.approximateComponents,
    calculatedTotalsVerified: sumVerified, calculatedTotalsApprox: sumApprox, calculatedTotalsAll: calc,
    reportedMatchesCalculated: { verified: matchReported(ledger.verifiedTotal, sumVerified), approximate: matchReported(ledger.approximateTotal, sumApprox), all: matchReported(ledger.allTotal, calc) },
    identityFailures: identityFail.length, identityFailureSample: identityFail.slice(0, 5),
    observedReturnMismatches: reportedResidualBad.length, observedReturnMismatchSample: reportedResidualBad.slice(0, 5),
    returnScopeCounts: lifetimeScope,
    residualNonZero: comps.filter(c => !close(c.residual, 0, 0.011)).length,
    lifetimeReturnFiniteForApprox: approx.filter(c => Number.isFinite(c.lifetimeNominalReturn)).length,
    independentChecks: ledger.independentChecks ? (Array.isArray(ledger.independentChecks) ? ledger.independentChecks : Object.entries(ledger.independentChecks).map(([k, v]) => ({ key: k, ...(typeof v === 'object' ? v : { value: v }) }))) : null,
    componentSummariesSampleKeys: comps[0] ? Object.keys(comps[0]) : null,
    issueCounts: coverage?.issueCounts
  };
}

try {
  const gold = J('data/market-history/asset-lifecycle-gold.json');
  out.gold = {
    builtAt: gold.builtAt, asOfIso: gold.asOfIso, passed: gold.passed, checkCount: Object.keys(gold.checks || {}).length, failedChecks: Object.entries(gold.checks || {}).filter(([, v]) => v !== true).map(([k]) => k),
    ledger: auditLedger('gold2026', gold.investmentLedger, gold.investmentLedger.coverage),
    skatPack: {
      summaryKeys: Object.keys(gold.skatPack.summary || {}),
      summary: gold.skatPack.summary,
      tradesCount: gold.skatPack.allTrades?.length,
      tradesSentReceivedCheck: (gold.skatPack.allTrades || []).map(t => ({ id: t.transactionId, date: t.date, sent: t.sent?.length, received: t.received?.length, atTime: t.atTime ? Object.keys(t.atTime) : null, eventual: t.eventual ? Object.keys(t.eventual) : null })).slice(0, 5),
      investmentLedgerCoverage: gold.skatPack.investmentLedger?.coverage,
      investmentLedgerScalars: gold.skatPack.investmentLedger ? Object.fromEntries(Object.entries(gold.skatPack.investmentLedger).filter(([, v]) => v === null || typeof v !== 'object' || Array.isArray(v))) : null,
      benchmarkAssetsCount: gold.skatPack.benchmarkAssets ? Object.keys(gold.skatPack.benchmarkAssets).length : null,
      priorities: gold.skatPack.priorities
    },
    otherLeagues: (gold.otherLeagues || []).map(o => ({
      key: o.key, name: o.name, supported: o.supported, error: o.error, expectedSeasons: o.expectedSeasons, seasonsLoaded: o.seasonsLoaded,
      coverage: o.coverage ? { seasons: o.coverage.seasons, transactions: o.coverage.transactions, trades: o.coverage.trades, drafts: o.coverage.drafts, selections: o.coverage.selections, startupSelections: o.coverage.startupSelections, rookieSelections: o.coverage.rookieSelections, spells: o.coverage.spells, playersTracked: o.coverage.playersTracked, picksTracked: o.coverage.picksTracked, convertedPicks: o.coverage.convertedPicks, franchises: o.coverage.franchises } : null,
      integrityCounts: o.integrity?.counts, pipeline: o.pipeline, checks: o.checks, caveats: o.caveats,
      ledger: o.investmentLedger ? auditLedger(o.key, o.investmentLedger, o.investmentLedger.coverage) : null
    })),
    pickLedger: { observed: gold.pickLedgerEvidence?.observed ? { tradedPicks: gold.pickLedgerEvidence.observed.tradedPicks, hops: gold.pickLedgerEvidence.observed.hops, chains: gold.pickLedgerEvidence.observed.chains?.length, ledgerRows: gold.pickLedgerEvidence.observed.leagueLedgerRows ?? gold.pickLedgerEvidence.observed.tradedPickLedgerRows ?? null, allLinked: gold.pickLedgerEvidence.observed.chains?.every(c => c.linked === true) } : null, integrity: gold.pickLedgerEvidence?.integrity || gold.pickLedgerEvidence?.checks || null, keys: Object.keys(gold.pickLedgerEvidence || {}) },
    custody: { season: gold.custodyEvidence?.season, weeks: gold.custodyEvidence?.weeksObserved?.length, cases: gold.custodyEvidence?.cases?.length, keys: Object.keys(gold.custodyEvidence || {}) },
    integrity: { status: gold.integrity?.status, counts: gold.integrity?.counts, issueTotal: gold.integrity?.issues?.length, reconciliations: gold.integrity?.draftOwnerReconciliations ? { type: Array.isArray(gold.integrity.draftOwnerReconciliations) ? 'array' : 'object', count: Array.isArray(gold.integrity.draftOwnerReconciliations) ? gold.integrity.draftOwnerReconciliations.length : Object.keys(gold.integrity.draftOwnerReconciliations).length } : null, conflicts: gold.integrity?.conflictTransactionIds },
    unpriced: gold.unpricedEvidence ? { approximateComponents: gold.unpricedEvidence.approximateComponents, postDraft: gold.unpricedEvidence.postDraftCustodyUnresolvedComponents, unobservedPriorPick: gold.unpricedEvidence.unobservedPriorPickTransferComponents, missingDatedMark: gold.unpricedEvidence.missingDatedMarkComponents, missingMarkIssueCounts: gold.unpricedEvidence.missingMarkIssueCounts } : null,
    coverage: gold.coverage, materialChecks: gold.materialChecks, limitations: gold.limitations,
    jtNico: gold.jtNicoTrade ? Object.keys(gold.jtNicoTrade) : null,
    allocatedOutcomeAudit: gold.allocatedOutcomeAudit ? (Array.isArray(gold.allocatedOutcomeAudit) ? { length: gold.allocatedOutcomeAudit.length } : { keys: Object.keys(gold.allocatedOutcomeAudit), length: gold.allocatedOutcomeAudit.sides?.length ?? gold.allocatedOutcomeAudit.rows?.length ?? null }) : null
  };
} catch (e) { out.gold = { error: String(e.stack || e) }; }

// Docs vs stored receipt numbers.
try {
  const doc = fs.readFileSync(path.join(ROOT, 'docs/asset-lifecycle.md'), 'utf8');
  const gold = J('data/market-history/asset-lifecycle-gold.json');
  const l = gold.investmentLedger, c = l.coverage;
  const pats = [
    ['components', /(\d+) components = (\d+) verified \+ (\d+) approximate/g],
    ['missing mark', /(\d+) missing-dated-mark components/g],
    ['gold8 verified', /Gold8 is (\d+) verified \/ (\d+) approximate/g],
    ['montana verified', /Montana is (\d+) \/ (\d+)/g],
    ['pick ledger', /traded-picks \((\d+) rows\).*?\((\d+) rows\)/gs]
  ];
  out.docCompare = { stored: { components: c.components, verified: c.verifiedComponents, approx: c.approximateComponents, missingDatedMark: gold.unpricedEvidence?.missingDatedMarkComponents, gold8: gold.otherLeagues?.find(o => /gold8/i.test(o.key))?.investmentLedger?.coverage, montana: gold.otherLeagues?.find(o => /montana/i.test(o.key))?.investmentLedger?.coverage }, mentions: {} };
  for (const [name, re] of pats) { const m = [...doc.matchAll(re)].map(x => x.slice(1).map(Number)); out.docCompare.mentions[name] = m.slice(0, 10); }
} catch (e) { out.docCompare = { error: String(e) }; }

// Search receipts for timing claim values.
try {
  const claims = ['32.99', '39.97', '47.02', '-3.73', '-8.61', '+0.51', '50.78', '54.56', '9.54', '6.45'];
  const files = ['data/market-history/asset-lifecycle-research.json', 'data/market-history/relative-timing-summary.json', 'data/market-history/dynasty-intelligence-full-study.json', 'data/market-history/findings.json', 'data/market-history/dynasty-intelligence-research.json'];
  out.claimSearch = {};
  for (const f of files) { const t = fs.readFileSync(path.join(ROOT, f), 'utf8'); out.claimSearch[f] = claims.filter(v => t.includes(v)); }
  const r = J('data/market-history/asset-lifecycle-research.json');
  out.timingPreservation = r.researchQuestions?.timingPreservation?.findings || null;
} catch (e) { out.claimSearch = { error: String(e) }; }

console.log(JSON.stringify(out, null, 1));
