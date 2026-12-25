#!/usr/bin/env node
'use strict';
/* Historical research synthesis for universal asset lifecycle intelligence.
   Reads and inventories ONLY existing checked-in research receipts and market
   history files. It makes no network requests, starts no collection, uses no
   paid services and changes no Vault Values or pricing. All eligible aggregate
   rows are consumed (no sampling); earlier indexed-trade aggregates are kept
   separate from league-specific longitudinal records. Descriptive only: no
   causal or predictive claim is promoted. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'data/market-history');
const OUT = path.join(DIR, 'asset-lifecycle-research.json');
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16);
const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const pct = (num, den) => Number.isFinite(num) && Number.isFinite(den) && den > 0 ? round(100 * num / den, 2) : null;
const sum = (arr, key) => arr.reduce((n, x) => n + (Number.isFinite(Number(x?.[key])) ? Number(x[key]) : 0), 0);
const weighted = (rows, valueKey, weightKey = 'n') => {
  let w = 0, v = 0;
  for (const r of rows) { const rw = Number(r?.[weightKey]); const rv = Number(r?.[valueKey]); if (Number.isFinite(rw) && rw > 0 && Number.isFinite(rv)) { w += rw; v += rw * rv; } }
  return w > 0 ? v / w : null;
};
const compact = o => JSON.parse(JSON.stringify(o));

function describe(j) {
  if (Array.isArray(j)) return { shape: 'array', rows: j.length };
  if (!j || typeof j !== 'object') return { shape: typeof j, rows: null };
  const out = { shape: 'object', topLevelKeys: Object.keys(j).length };
  for (const k of ['rows', 'seasons', 'leagues', 'years', 'census', 'players', 'files']) {
    if (Array.isArray(j[k])) out[k] = j[k].length;
  }
  for (const k of ['schema', 'kind', 'updated', 'builtAt', 'generatedAt']) if (j[k] != null) out[k] = j[k];
  return out;
}

function walkJson(dir, base = DIR) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) { out.push(...walkJson(full, base)); continue; }
    if (!ent.name.endsWith('.json')) continue;
    const rel = path.relative(base, full).split(path.sep).join('/');
    out.push(rel);
  }
  return out;
}

const AGG = new Set(['findings.json', 'team-outcomes.json', 'dynasty-intelligence-full-study.json', 'dynasty-intelligence-research.json', 'dynasty-intelligence-audit.json', 'relative-timing-summary.json']);
const LONG = new Set(['dynasty-intelligence-gold.json', 'dynasty-intelligence-live-validation.json', 'asset-lifecycle-gold.json']);
const SUPPORT = new Set([
  'league-pull-coverage.json', 'historical-recovery-coverage.json', 'crawl-stats.json', 'control-research-summary.json', 'control-model-priorities.json',
  'control-price-shadow.json', 'control-source-manifest.json', 'control-strategy-validation.json', 'public-manifest.json', 'health-summary.json',
  'player-history-build.json', 'peer-baseline.json', 'seasonal.json', 'age-curve.json', 'insights.json', 'proof.json', 'rookies-oneQB.json', 'rookies-sf.json'
]);

function main() {
  const builtAt = new Date().toISOString();
  const findings = readJson(path.join(DIR, 'findings.json'));
  const teamOutcomes = readJson(path.join(DIR, 'team-outcomes.json'));
  const full = readJson(path.join(DIR, 'dynasty-intelligence-full-study.json'));
  const priorResearch = readJson(path.join(DIR, 'dynasty-intelligence-research.json'));
  const audit = readJson(path.join(DIR, 'dynasty-intelligence-audit.json'));
  const relative = readJson(path.join(DIR, 'relative-timing-summary.json'));
  const oldGold = readJson(path.join(DIR, 'dynasty-intelligence-gold.json'));
  const liveDI = readJson(path.join(DIR, 'dynasty-intelligence-live-validation.json'));
  const lcGold = readJson(path.join(DIR, 'asset-lifecycle-gold.json'));
  const fullCensusRows = Array.isArray(full.census) ? full.census : [];
  const fullPricedEntries = fullCensusRows.reduce((n, x) => n + (Number.isFinite(x.priced) ? x.priced : 0), 0);
  const fullValidEntries = fullCensusRows.reduce((n, x) => n + (Number.isFinite(x.valid) ? x.valid : 0), 0);
  const fullArchiveEntries = fullCensusRows.reduce((n, x) => n + (Number.isFinite(x.entries) ? x.entries : 0), 0);
  const fullCountsRow = full.relativeTimingCounts || {};

  // Complete recursive inventory of existing market-history records.
  const files = walkJson(DIR).filter(rel => rel !== 'asset-lifecycle-research.json');
  const inventory = [];
  for (const rel of files) {
    const fullPath = path.join(DIR, rel);
    let j = null, parseError = null;
    try { j = JSON.parse(fs.readFileSync(fullPath, 'utf8')); } catch (e) { parseError = String(e.message || e); }
    const base = path.basename(rel);
    let category, eligibleForPopulation, reason;
    if (rel === 'findings.json' || rel === 'team-outcomes.json' || rel === 'dynasty-intelligence-full-study.json' || rel === 'relative-timing-summary.json') {
      category = 'aggregate-indexed-trades'; eligibleForPopulation = true; reason = 'complete checked-in aggregate rows consumed; indexed corpus, not league-specific longitudinal records';
    } else if (rel === 'dynasty-intelligence-research.json' || rel === 'dynasty-intelligence-audit.json') {
      category = 'prior-research-synthesis'; eligibleForPopulation = true; reason = 'complete prior synthesis/audit consumed as supporting evidence and coverage limits';
    } else if (LONG.has(rel)) {
      category = 'league-specific-longitudinal'; eligibleForPopulation = true; reason = 'complete reconstruction receipts consumed; selected leagues/chains, not a population census';
    } else if (base.startsWith('control-') || SUPPORT.has(rel)) {
      category = 'supporting-model-or-market-context'; eligibleForPopulation = false; reason = 'context/model validation receipt; not a lifecycle population source for the six research questions';
    } else if (rel.startsWith('comparables/')) {
      category = 'bounded-comparable-sample'; eligibleForPopulation = false; reason = 'bounded bottom-k comparable sample without league identifiers; excluded from population inference per existing audit';
    } else if (/^(daily|monthly|glance|recent|oneQB|sf|player-history|team-outcomes|seasonal)/.test(base) || rel.includes('/')) {
      category = 'aggregate-market-or-player-price-index'; eligibleForPopulation = false; reason = 'aggregate market/player-price series; used for context only, no league-specific roster/draft/lineup rows';
    } else {
      category = 'other-market-history-record'; eligibleForPopulation = false; reason = 'not a direct lifecycle population source for the six questions';
    }
    inventory.push({ path: 'data/market-history/' + rel, bytes: fs.statSync(fullPath).size, sha256_16: sha(fullPath), category, eligibleForPopulation, reason, parsed: !parseError, summary: parseError ? { error: parseError } : describe(j) });
  }
  const inventoryTotals = {
    files: inventory.length, eligibleFiles: inventory.filter(x => x.eligibleForPopulation).length,
    bytes: inventory.reduce((n, x) => n + x.bytes, 0),
    byCategory: inventory.reduce((m, x) => { m[x.category] = (m[x.category] || 0) + 1; return m; }, {})
  };

  /* ---------- Indexed aggregate corpus vs league-specific longitudinal records ---------- */
  const findingsSeasons = priorResearch.sources?.findings?.seasons || [];
  const indexed = {
    olderIndexedTradeCrawl: {
      source: 'data/market-history/findings.json and data/market-history/dynasty-intelligence-research.json#sources.findings', updated: findings.updated, seasons: compact(findingsSeasons),
      totals: { trades: sum(findingsSeasons, 'trades'), leagues: sum(findingsSeasons, 'leagues'), seasonRows: findingsSeasons.length },
      note: 'Indexed aggregate trades and leagues by season from the older crawl. No league identifiers, rosters, drafts, lineups or transaction rows; cannot support longitudinal lifecycle reconstruction or clustered uncertainty.'
    },
    fullArchiveStudy: {
      source: 'data/market-history/dynasty-intelligence-full-study.json', generatedAt: full.generatedAt, runId: full.provenance?.workflowRunId ?? null,
      census: compact(full.census || []), censusTotals: {
        entries: sum(full.census || [], 'entries'), valid: sum(full.census || [], 'valid'), invalid: sum(full.census || [], 'invalid'),
        priced: sum(full.census || [], 'priced'), missingPrice: sum(full.census || [], 'missingPrice'),
        playerOnly: sum(full.census || [], 'playerOnly'), containsPicks: sum(full.census || [], 'containsPicks'),
        pricedPct: pct(sum(full.census || [], 'priced'), sum(full.census || [], 'valid'))
      },
      packageCohorts: compact(full.relativeTimingCounts || {}),
      laterPickComparables: compact(full.laterPickComparables || null),
      validation: compact({ passed: full.validation?.passed, errorCount: full.validation?.errorCount, errors: full.validation?.errors, relativeTimingHorizonsChecked: full.validation?.relativeTimingHorizonsChecked, timingHorizonsChecked: full.validation?.timingHorizonsChecked, checks: full.validation?.checks }),
      note: 'All three archived years and all package cohorts are used. The archive scan is complete, but complete two-sided dated pricing covers only the qualified subset; entries are per-season archived packages, not unique managers or all league transactions.'
    },
    teamOutcomes: {
      source: 'data/market-history/team-outcomes.json', builtAt: teamOutcomes.builtAt, years: compact(teamOutcomes.years || []), coverage: compact(teamOutcomes.coverage || {}),
      rows: teamOutcomes.rows?.length || 0, allRowsUsed: true, suppressed: teamOutcomes.suppressed ?? null,
      method: teamOutcomes.method, limitations: compact(teamOutcomes.limitations || []),
      note: 'All 511 checked-in aggregate rows are used. Rows are aggregate cohorts (season × format × horizon × package shape), not league-level longitudinal rows; no manager/team identifiers are present.'
    }
  };

  const otherChains = (lcGold.otherLeagues || []).map(x => ({
    key: x.key, name: x.name, requestedLeagueId: x.requestedLeagueId, format: x.format, cutoffDate: x.cutoffDate, supported: x.supported,
    seasonsLoaded: (x.seasonsLoaded || []).map(s => ({ season: s.season, leagueId: s.leagueId, transactions: s.transactions, selections: s.selections, drafts: s.drafts, finalRosters: s.finalRosters })),
    coverage: x.coverage, integrity: x.integrity ? { status: x.integrity.status, counts: x.integrity.counts, errorIssueCount: x.integrity.errorIssueCount } : null,
    checks: x.checks, caveats: x.caveats || []
  }));
  const goldLong = {
    key: 'gold2026', name: 'The League of Gold 2026', leagueId: lcGold.leagueId, supported: lcGold.passed === true && lcGold.benchmark?.verified === true,
    seasonsLoaded: [{ season: 2026, leagueId: lcGold.leagueId }], coverage: { ...compact(lcGold.coverage), franchises: lcGold.franchises?.length ?? null }, integrity: { status: lcGold.integrity?.status, counts: lcGold.integrity?.counts, draftOwnerReconciliations: lcGold.integrity?.draftOwnerReconciliations?.count },
    counts: compact(lcGold.benchmark?.counts || {}), benchmarkVerified: lcGold.benchmark?.verified === true,
    skatPack: {
      trades: lcGold.skatPack?.summary?.tradeCount ?? null, tradeClassifications: lcGold.skatPack?.summary?.tradeClassifications || {},
      market: { acquisitionValue: lcGold.skatPack?.summary?.market?.all?.acquisitionValue ?? null, totalChange: lcGold.skatPack?.summary?.market?.all?.totalChange ?? null, realizedChange: lcGold.skatPack?.summary?.market?.all?.realizedChange ?? null, unrealizedChange: lcGold.skatPack?.summary?.market?.all?.unrealizedChange ?? null, preservationPct: lcGold.skatPack?.summary?.market?.all?.preservationPct ?? null, currentHoldingsValue: lcGold.skatPack?.summary?.market?.currentHoldingsValue ?? null },
      production: { starts: lcGold.skatPack?.summary?.production?.all?.starts ?? null, bench: lcGold.skatPack?.summary?.production?.all?.bench ?? null, starterPointsReported: lcGold.skatPack?.summary?.production?.all?.starterPointsReported ?? null, benchPointsReported: lcGold.skatPack?.summary?.production?.all?.benchPointsReported ?? null, replacementAdjustedTotal: lcGold.skatPack?.summary?.production?.all?.replacementAdjusted?.total ?? null },
      titles: lcGold.skatPack?.summary?.competitive?.titles || [], record: lcGold.skatPack?.summary?.seasons?.[0]?.record || null, expectedWins: lcGold.skatPack?.summary?.seasons?.[0]?.expectedWins ?? null, luck: lcGold.skatPack?.summary?.seasons?.[0]?.luck ?? null, bracket: lcGold.skatPack?.summary?.seasons?.[0]?.bracket || null,
      unresolvedFutureInvestments: (lcGold.skatPack?.summary?.unresolvedFutureInvestments || []).length, currentHoldings: (lcGold.skatPack?.summary?.currentHoldings || []).length
    }
  };
  const oldGoldSeasons = (oldGold.seasons || []).map(s => ({ key: s.key, leagueId: s.leagueId, season: s.season, status: s.status, tradesDetailed: s.tradesDetailed?.length ?? null, tradesTransactionLog: s.transactions?.length ?? null, tradedPicks: s.tradedPicks?.length ?? null, benchmark: s.benchmark?.transaction?.transactionId ?? s.benchmark?.transactionId ?? null }));
  const longitudinal = {
    leagueChains: [goldLong, ...otherChains],
    oldCaseReceipt: {
      source: 'data/market-history/dynasty-intelligence-gold.json', builtAt: oldGold.builtAt, cutoff: oldGold.cutoff, runtimeMs: oldGold.runtimeMs, requestCount: oldGold.requests?.total ?? oldGold.requests ?? null,
      seasons: oldGoldSeasons, chains: compact(oldGold.chains || []), checks: compact(oldGold.checks || {}),
      note: 'Older five-league-season case-builder receipt (includes Gold 2026 and four completed historical seasons). Kept as a separate longitudinal receipt; it is not pooled with the new lifecycle chain receipts.'
    },
    chronologicalSeparation: {
      gold2026: 'single current season (startup + rookie drafts, 198 complete transactions, 32 league trades, 340 selections); owner reconciliation warnings only',
      gold8Chain: '2024 then 2025 (8-team superflex median format); completed seasons with cross-season roster relabeling warnings',
      montanaChain: '2023 then 2024 then 2025 (10-team 1QB K/DEF format); completed seasons with cross-season roster relabeling warnings'
    },
    longitudinalTotals: {
      chains: 1 + otherChains.length, reconstructedLeagueSeasons: 1 + otherChains.reduce((n, x) => n + (x.seasonsLoaded?.length || 0), 0),
      trades: (goldLong.counts?.leagueTrades || 0) + otherChains.reduce((n, x) => n + (x.coverage?.trades || 0), 0),
      transactions: (goldLong.coverage?.transactions || 0) + otherChains.reduce((n, x) => n + (x.coverage?.transactions || 0), 0),
      draftSelections: (goldLong.coverage?.selections || 0) + otherChains.reduce((n, x) => n + (x.coverage?.selections || 0), 0),
      franchiseRows: (goldLong.coverage?.franchises || 0) + otherChains.reduce((n, x) => n + (x.coverage?.franchises || 0), 0),
      note: 'Selected chains, not a random or representative league sample. Franchise rows can repeat a manager under different renewal labels and are not a unique-manager count.'
    }
  };

  /* ---------- Aggregate evidence by research question ---------- */
  const activityRows = findings.activity || [];
  const bucketWeighted = (pred) => {
    const rows = activityRows.filter(pred);
    return { rows: rows.length, n: sum(rows, 'n'), playoffRatePct: round(weighted(rows, 'playoffs'), 2), titleRatePct: round(weighted(rows, 'title'), 2) };
  };
  const byRecordGroup = {};
  for (const rec of [...new Set(activityRows.map(r => r.record))]) {
    const rows = activityRows.filter(r => r.record === rec);
    const passive = bucketWeighted(r => r.record === rec && String(r.trades) === '0');
    const active = bucketWeighted(r => r.record === rec && String(r.trades) !== '0');
    const heavy = bucketWeighted(r => r.record === rec && ['8-14', '15+'].includes(String(r.trades)));
    byRecordGroup[rec] = {
      allRows: rows.length, passive, active, heavy,
      activeMinusPassivePlayoffPct: active.playoffRatePct != null && passive.playoffRatePct != null ? round(active.playoffRatePct - passive.playoffRatePct, 2) : null,
      activeMinusPassiveTitlePct: active.titleRatePct != null && passive.titleRatePct != null ? round(active.titleRatePct - passive.titleRatePct, 2) : null
    };
  }
  const activeAll = bucketWeighted(r => String(r.trades) !== '0'), passiveAll = bucketWeighted(r => String(r.trades) === '0'), heavyAll = bucketWeighted(r => ['8-14', '15+'].includes(String(r.trades)));
  const qActive = {
    question: 'Do active traders outperform passive managers?',
    evidenceStatus: 'aggregate-indexed-associations-only; no league-separated chronological population test',
    sources: ['findings.json#activity (all 15 rows)', 'findings.json#overpay (all 3 rows)', 'findings.json#longView (all rows)', 'team-outcomes.json (all 511 rows)'],
    rowsUsed: { activityRows: activityRows.length, allActivityRowsUsed: true, teamOutcomeRows: teamOutcomes.rows?.length || 0 },
    baseline: { description: 'Zero-trade (passive) weighted rate within each activity table; overall passive benchmark', passiveAll },
    findings: {
      overall: { passive: passiveAll, active: activeAll, heavy: heavyAll, activeMinusPassivePlayoffPct: activeAll.playoffRatePct != null && passiveAll.playoffRatePct != null ? round(activeAll.playoffRatePct - passiveAll.playoffRatePct, 2) : null, activeMinusPassiveTitlePct: activeAll.titleRatePct != null && passiveAll.titleRatePct != null ? round(activeAll.titleRatePct - passiveAll.titleRatePct, 2) : null },
      byRecordGroup,
      overpayCohorts: compact(findings.overpay || []),
      teamOutcomeCohorts: 'team-outcomes.json rows are observed before/after trade-window changes, not a comparison of active vs passive managers; used in longTermCompounding/timing questions below.'
    },
    interpretation: 'Within each older aggregate record group, playoff and title rates are somewhat higher for traders than for zero-trade teams, but winning zero-trade teams already had a 65% playoff rate (similar to heavy traders at 65%) and record group dominates the raw difference. The older table has no season split or league identifiers and mixes record strength with activity, so it cannot establish that trading causes outperformance. No active-trading edge is promoted.',
    causalOrPredictiveClaim: false
  };

  const longEdge = (findings.longView?.edge || []).map(r => ({ label: r.label, n: r.n, aheadRatesPct: compact(r.ahead || []) }));
  const longAge = (findings.longView?.ageGap || []).map(r => ({ label: r.label, n: r.n, aheadRatesPct: compact(r.ahead || []), drift: compact(r.drift || []) }));
  const qCompounding = {
    question: 'Does long-term market compounding work?',
    evidenceStatus: 'descriptive aggregate associations; selected longitudinal case; no causal or return forecast',
    sources: ['findings.json#longView (all rows)', 'findings.json#skill (summary)', 'dynasty-intelligence-full-study.json#laterPickComparables', 'asset-lifecycle-gold.json#skatPack'],
    rowsUsed: { longViewEdgeRows: longEdge.length, longViewAgeGapRows: longAge.length, skillOwners: findings.skill?.owners ?? null, laterPickComparableRows: full.laterPickComparables?.rows ?? 0 },
    baseline: { edge: 'about even market-value gap (50% ahead baseline at each horizon)', age: 'about the same age (50% ahead baseline)' },
    findings: {
      valueEdgePersistence: longEdge, ageGapPersistence: longAge,
      skillPersistence: compact(findings.skill || null),
      laterPickComparables: compact(full.laterPickComparables || null),
      selectedLifecycleCase: {
        league: 'The League of Gold 2026 (Skat Pack, selected case)', market: goldLong.skatPack.market, production: goldLong.skatPack.production,
        draftSelections: lcGold.skatPack?.summary?.draftCapital?.selections ?? null, currentDescendantsFromSelections: lcGold.skatPack?.summary?.draftCapital?.currentDescendantsFromSelections || null,
        unresolvedFutureInvestments: goldLong.skatPack.unresolvedFutureInvestments,
        note: 'One selected league-season; market change is the sum of per-ownership-period dated value changes, not a compounded return, and cannot be generalized.'
      }
    },
    interpretation: 'Older aggregate receipt rows show that teams ahead at trade time tend to remain ahead over 1-4 horizons and younger acquisitions tend to improve in relative value, while same-owner value/skill persistence is modest (owner correlations 0.01-0.14 across all 155,062 owners). Later-pick comparables remain research-only (47 rows, not adopted). The selected Gold case shows +7,264 summed ownership-period market change on 280,236 dated acquisition value (2.59% preservation), not a compounded return. No reliable long-term compounding edge or predictive signal is established.',
    causalOrPredictiveClaim: false
  };

  const holdout = full.overallTiming?.leagueHoldout || [];
  const pooledHorizon = {};
  for (const y of holdout) for (const h of y.horizons || []) {
    const d = Number(h.days);
    if (!pooledHorizon[d]) pooledHorizon[d] = { days: d, rows: 0, mature: 0, observed: 0, wins: 0, losses: 0, ties: 0, weightedGapSwing: 0, weightedAbsGapSwing: 0 };
    const p = pooledHorizon[d]; p.rows++; p.mature += Number(h.mature) || 0; p.observed += Number(h.observed) || 0; p.wins += Number(h.wins) || 0; p.losses += Number(h.losses) || 0; p.ties += Number(h.ties) || 0;
    p.weightedGapSwing += (Number(h.meanGapSwing) || 0) * (Number(h.observed) || 0); p.weightedAbsGapSwing += (Number(h.meanAbsoluteGapSwing) || 0) * (Number(h.observed) || 0);
  }
  const timingPooled = Object.values(pooledHorizon).sort((a, b) => a.days - b.days).map(p => ({
    days: p.days, yearRows: p.rows, mature: p.mature, observed: p.observed, wins: p.wins, losses: p.losses, ties: p.ties,
    dipWinPct: pct(p.wins, p.observed), baselineNoEdgePct: 50, belowBaseline: pct(p.wins, p.observed) != null ? pct(p.wins, p.observed) < 50 : null,
    weightedMeanGapSwing: p.observed ? round(p.weightedGapSwing / p.observed, 2) : null, weightedMeanAbsoluteGapSwing: p.observed ? round(p.weightedAbsGapSwing / p.observed, 2) : null
  }));
  const timingHoldoutByYear = holdout.map(y => ({ year: y.year, trades: y.trades, distinctLeaguesAtLeast: y.distinctLeaguesAtLeast ?? null, meanPriorReturnSpread: y.meanPriorReturnSpread ?? null, horizons: (y.horizons || []).map(h => ({ days: h.days, mature: h.mature, observed: h.observed, wins: h.wins, losses: h.losses, ties: h.ties, dipWinPct: h.dipWinPct ?? pct(h.wins, h.observed), meanGapSwing: h.meanGapSwing ?? null, meanAbsoluteGapSwing: h.meanAbsoluteGapSwing ?? null })) }));
  const oldHoldout = (relative.holdoutByYear || []).filter(x => x.dimension === 'overall' && x.format === 'all').map(x => ({ year: x.year, split: x.split, trades: x.trades, distinctLeaguesAtLeast: x.distinctLeaguesAtLeast ?? null, horizons: (x.horizons || []).map(h => ({ days: h.days, mature: h.mature, observed: h.observed, wins: h.wins, dipWinPct: h.dipWinPct ?? h.winPct ?? pct(h.wins, h.observed) })) }));
  const qTiming = {
    question: 'Does timing improve asset preservation?',
    evidenceStatus: 'descriptive aggregate league-holdout evidence; complete two-sided price coverage is a minority subset; no actionable edge',
    sources: ['dynasty-intelligence-full-study.json#overallTiming.leagueHoldout (all years/horizons)', 'dynasty-intelligence-full-study.json#relativeTimingCounts', 'relative-timing-summary.json#holdoutByYear (overall rows)', 'asset-lifecycle-gold.json#benchmark (selected case)'],
    rowsUsed: { fullStudyOverallLeagueHoldoutYearRows: holdout.length, fullStudyOverallHorizonRows: holdout.reduce((n, y) => n + (y.horizons || []).length, 0), olderRelativeTimingOverallYearRows: oldHoldout.length, qualifiedPackages: full.relativeTimingCounts?.qualified ?? null, totalPackages: full.relativeTimingCounts?.packages ?? null },
    baseline: { noTimingEdgeDipWinPct: 50, fullStudyLeagueHoldout: 'Year-separated league-holdout cohorts; pooled values below are weighted by observed packages across all three years.' },
    findings: {
      coverage: { packages: full.relativeTimingCounts?.packages ?? null, qualified: full.relativeTimingCounts?.qualified ?? null, qualifiedPct: pct(full.relativeTimingCounts?.qualified, full.relativeTimingCounts?.packages), missingBase: full.relativeTimingCounts?.missingBase ?? null, missingPrior: full.relativeTimingCounts?.missingPrior ?? null, weakSignal: full.relativeTimingCounts?.weakSignal ?? null, byMix: compact(full.relativeTimingCounts?.byMix || null) },
      leagueHoldoutByYear: timingHoldoutByYear, pooledByHorizon: timingPooled,
      olderPlayerOnlyReceipt: { archiveEntries: relative.archiveEntries ?? null, strictlyPriced: relative.strictlyPriced ?? null, counts: compact(relative.counts || {}), overallHoldoutByYear: oldHoldout, note: 'Older player-only receipt; overlaps conceptually with the fuller archive study and is not added to it.' },
      selectedGoldTimingSummary: (() => {
        const cs = lcGold.skatPack?.summary?.tradeClassifications || {};
        const list = lcGold.skatPack?.summary?.valueSacrifice?.list || [];
        return { tradeClassifications: cs, knownOutcomeValueSacrificeTrades: list.filter(x => x.classification === 'value-sacrificed-for-competitive-gain' || x.classification === 'value-sacrificed-without-competitive-benefit').length, note: 'Gold 2026 selected case: 23 Skat Pack trades; classifications reuse existing joint portfolio allocation and at-trade marks. Not evidence of a timing edge.' };
      })()
    },
    interpretation: `Across all three league-holdout years, the weaker-prior-return package wins at below-50% rates at 7 and 30 days in every year and is near or below 50% at 90 days; pooled observed rates are below 50%. 2026 90-day coverage is partly immature. Same-date positive two-sided pricing covers ${fullPricedEntries.toLocaleString()} of ${fullValidEntries.toLocaleString()} valid archived packages (${pct(fullPricedEntries, fullValidEntries)}%; ${pct(fullPricedEntries, fullArchiveEntries)}% of ${fullArchiveEntries.toLocaleString()} archive entries). A separate relative-timing filter also needs a prior-day baseline and non-weak spread, leaving ${(fullCountsRow.qualified ?? 0).toLocaleString()} of ${(fullCountsRow.packages ?? 0).toLocaleString()} packages qualified (${pct(fullCountsRow.qualified, fullCountsRow.packages)}%); ${(fullCountsRow.missingBase ?? 0).toLocaleString()} packages lack a base price, including ${(fullCountsRow.byMix?.mixed?.missingBase ?? 0).toLocaleString()} mixed packages. Timing does not show a reliable preservation edge; missing prices are never treated as zero.`,
    causalOrPredictiveClaim: false
  };

  const overpay = (findings.overpay || []).map(r => ({ ...compact(r), baselineDeltaPlayoffsPct: null }));
  const kept = (findings.overpay || []).find(r => /kept value/i.test(String(r.label)));
  for (const r of overpay) if (kept && r !== overpay.find(x => x.label === kept.label)) r.baselineDeltaPlayoffsPct = r.playoffs != null && kept.playoffs != null ? round(r.playoffs - kept.playoffs, 2) : null;
  const pathRows = findings.paths || [];
  const pathGroups = {};
  for (const rec of [...new Set(pathRows.map(r => r.record))]) {
    const rows = pathRows.filter(r => r.record === rec);
    const stay = rows.find(r => /stay/i.test(String(r.path)));
    pathGroups[rec] = {
      rows: rows.map(r => ({ path: r.path, n: r.n, playoffsPct: r.playoffs, titlePct: r.title, winSharePct: r.winShare ?? null, deltaPlayoffsVsStayPct: stay && r !== stay && stay.playoffs != null && r.playoffs != null ? round(r.playoffs - stay.playoffs, 2) : null })),
      baselineStay: stay ? { n: stay.n, playoffsPct: stay.playoffs, titlePct: stay.title, winSharePct: stay.winShare ?? null } : null
    };
  }
  const teamOutRows = teamOutcomes.rows || [];
  const toHorizons = [...new Set(teamOutRows.map(r => Number(r.horizon)))].filter(Number.isFinite).sort((a, b) => a - b);
  const teamOutByHorizon = toHorizons.map(h => {
    const rows = teamOutRows.filter(r => Number(r.horizon) === h);
    const weightedMetric = key => { let w = 0, v = 0; for (const r of rows) { const rw = Number(r.sides); const rv = Number(r[key]); if (rv !== rv) continue; /* NaN guard */ if (Number.isFinite(rw) && rw > 0 && Number.isFinite(rv)) { w += rw; v += rw * rv; } } return w ? v / w : null; };
    return {
      horizonWeeks: h, rows: rows.length, sides: sum(rows, 'sides'), leagues: sum(rows, 'leagues'),
      weightedBeforePPG: round(weightedMetric('beforePPG'), 2), weightedAfterPPG: round(weightedMetric('afterPPG'), 2), weightedDeltaPPG: round(weightedMetric('deltaPPG'), 2),
      weightedDeltaWinRatePct: round(weightedMetric('deltaWinRate'), 2), weightedPPGImprovedPct: round(weightedMetric('ppgImprovedPct'), 2), weightedWinRateImprovedPct: round(weightedMetric('winRateImprovedPct'), 2),
      baselineNoChange: { deltaPPG: 0, deltaWinRatePct: 0, aboveBaselinePPG: weightedMetric('deltaPPG') > 0, aboveBaselineWinRatePct: weightedMetric('deltaWinRate') > 0 }
    };
  });
  const qSacrifice = {
    question: 'Does sacrificing value improve playoff probability?',
    evidenceStatus: 'older aggregate associations plus selected single-league case; no causal evidence',
    sources: ['findings.json#overpay (all 3 rows)', 'findings.json#paths (all rows)', 'findings.json#accuracy', 'team-outcomes.json (all 511 rows)', 'asset-lifecycle-gold.json#skatPack'],
    rowsUsed: { overpayRows: (findings.overpay || []).length, pathRows: pathRows.length, teamOutcomeRows: teamOutRows.length, goldSkatPackTrades: lcGold.skatPack?.summary?.tradeCount ?? null },
    baseline: { overpay: 'kept value cohort (playoff rate ' + (kept?.playoffs ?? 'n/a') + '%)', paths: 'stay the course within each record group', teamOutcomes: 'no change (0 delta PPG and 0 delta win-rate)' },
    findings: {
      overpayCohorts: overpay,
      pathsByRecordGroup: pathGroups,
      observedTeamOutcomeCohortsAllShapes: teamOutByHorizon,
      reportedAccuracy: compact(findings.accuracy || null),
      selectedGoldValueSacrifice: { classificationCounts: lcGold.skatPack?.summary?.tradeClassifications || {}, tradesAtLoss: (findings.overpay || []).map(r => r.label) }
    },
    interpretation: 'Older aggregate overpay cohorts show lower playoff rates for teams that paid 10%+ over (4.7%) or 2-10% over (5.8%) than for teams that kept value (6.4%), and teams labeled paid 10%+ over had negative later value drift (-14.1). These are descriptive associations without league identifiers or season separation. In Gold 2026, 2 of 23 Skat Pack trades were classified as value-sacrificed-for-competitive-gain and 5 as value-sacrificed-without-competitive-benefit, using existing joint portfolio allocation; Skat Pack did not win the title in that season. The aggregate team-outcome rows show before/after windows around trades with negative weighted PPG change at every horizon, while a small positive win-rate change appears at some horizons; overlapping windows and package shapes mean no causal playoff-probability effect is claimed.',
    causalOrPredictiveClaim: false
  };
  const qRebuild = {
    question: 'Do successful rebuilds follow recognizable patterns?',
    evidenceStatus: 'older aggregate path associations and selected league turnovers; no causal or predictive pattern',
    sources: ['findings.json#paths (all rows)', 'findings.json#longView.ageGap (all rows)', 'findings.json#overpay', 'dynasty-intelligence-gold.json#chains', 'dynasty-intelligence-live-validation.json#historical.turnovers', 'asset-lifecycle-gold.json#otherLeagues'],
    rowsUsed: { pathRows: pathRows.length, ageGapRows: longAge.length, oldGoldTurnoverChains: (oldGold.chains || []).length, liveHistoricalTurnovers: liveDI.historical?.turnovers?.length ?? 0 },
    baseline: { description: 'Stay the course within each older record group; about the same age for age-gap cohorts' },
    findings: {
      pathsByRecordGroup: pathGroups,
      ageGapPersistence: longAge,
      managerTurnoverEvidence: {
        oldCaseChains: compact(oldGold.chains || []), liveHistoricalTurnovers: compact(liveDI.historical?.turnovers || []),
        lifecycleOtherLeagueWarnings: otherChains.map(x => ({ key: x.key, seasonsLoaded: x.seasonsLoaded?.length ?? null, integrityStatus: x.integrity?.status, dropOwnerMismatch: x.integrity?.counts?.['drop-owner-mismatch'] ?? null, currentRosterMismatch: x.integrity?.counts?.['current-roster-mismatch'] ?? null, caveats: x.caveats || [] }))
      },
      reportedAccuracy: compact(findings.accuracy || null)
    },
    interpretation: 'Within the older aggregate record table, rebuild-labeled teams have lower playoff rates than stay-the-course teams in every record group (e.g., losing 32% vs 39%, middle 47% vs 53%), while push-now labels perform best in the losing and middle groups. These labels are descriptive of strategy/roster path and may be confounded by record and market timing. Age-gap cohorts show teams getting 3+ years younger gain relative value over later horizons, but this is an association in indexed trades, not evidence that a rebuild plan causes titles. Only two historical turnover chains and one current Gold season are available longitudinally; cross-season roster relabeling warnings prevent strong continuity claims.',
    causalOrPredictiveClaim: false
  };
  const chainEvidence = {
    skillSummary: compact(findings.skill || null), valueEdgePersistence: longEdge, pathsByRecordGroup: pathGroups,
    selectedLongitudinal: [goldLong, ...otherChains].map(x => ({ key: x.key, supported: x.supported, seasons: x.seasonsLoaded?.length ?? null, coverage: x.coverage ? { trades: x.coverage.trades, transactions: x.coverage.transactions, selections: x.coverage.selections, franchises: x.coverage.franchises } : null, integrityStatus: x.integrity?.status ?? null, errorIssueCount: x.integrity?.errorIssueCount ?? null })),
    goldChains: { chainCount: lcGold.longitudinal?.chainCount ?? null, checkedInOldCaseChainCount: (oldGold.chains || []).length, note: 'Chain reconstruction counts are feasibility evidence; no cross-league profitable-chain-to-title effectiveness estimate is supported.' }
  };
  const qChains = {
    question: 'Do profitable trade chains translate into competitive success?',
    evidenceStatus: 'insufficient for a cross-league population estimate; descriptive aggregate skill receipt plus selected longitudinal feasibility cases',
    sources: ['findings.json#skill (all owners summary)', 'findings.json#longView.edge (all rows)', 'asset-lifecycle-gold.json#skatPack and #otherLeagues', 'dynasty-intelligence-gold.json#chains'],
    rowsUsed: { skillOwners: findings.skill?.owners ?? null, longViewEdgeRows: longEdge.length, longitudinalChains: 1 + otherChains.length, oldCaseChainRows: (oldGold.chains || []).length },
    baseline: { description: 'No relationship baseline (zero persistence / no edge); about even 50% ahead baseline for value edge' },
    findings: chainEvidence,
    interpretation: 'Only 3 league chains (6 reconstructed league-seasons, 78 league trades) support longitudinal lifecycle reconstruction here, and only Gold 2026 has clean owner reconciliation without cross-season custody warnings. The older owner-level skill receipt covers 155,062 owners but reports only modest same/next-season price/later persistence (0.01-0.14), and profitable value-edge trades do not by themselves show competitive success. With no broad linked chain-to-title dataset, no claim that profitable chains translate into titles is supported.',
    causalOrPredictiveClaim: false
  };

  const research = {
    schema: 'vault-asset-lifecycle-research-v1', kind: 'asset-lifecycle-historical-research', builtAt,
    scope: 'Synthesis of all eligible existing checked-in market-history records for the six asset-lifecycle research questions. No network requests, no bulk collection, no paid services, no Vault Values or pricing changes.',
    recordInventory: { totals: inventoryTotals, files: inventory },
    eligibleRecordsUsed: {
      policy: 'Every eligible aggregate row and every eligible league-specific longitudinal receipt present in data/market-history is consumed in full; no arbitrary sample is taken. Non-eligible files are inventoried with the reason they cannot support these questions.',
      findings: { file: 'findings.json', activityRows: activityRows.length, overpayRows: (findings.overpay || []).length, pathRows: pathRows.length, longViewEdgeRows: longEdge.length, longViewAgeGapRows: longAge.length, timingPositionRows: (findings.timing?.byMonth || []).length, timingMonthRows: (findings.timing?.byMonth || []).reduce((n, x) => n + (x.months || []).length, 0), seasonsRows: findingsSeasons.length, allUsed: true },
      teamOutcomes: { file: 'team-outcomes.json', rows: teamOutRows.length, allUsed: true },
      fullStudy: { file: 'dynasty-intelligence-full-study.json', censusYears: (full.census || []).length, packageCohortRows: full.relativeTimingCounts ? 2 + Object.keys(full.relativeTimingCounts.byMix || {}).length : 0, overallHoldoutYears: holdout.length, overallHorizonRows: holdout.reduce((n, y) => n + (y.horizons || []).length, 0), assetsTimingSplitFormats: full.assetsTiming?.formats?.length ?? null, assetsTimingCoverageRows: full.assetsTiming?.coverage ? Object.keys(full.assetsTiming.coverage).length : null, laterPickComparableRows: full.laterPickComparables?.rows ?? 0, allUsed: true },
      relativeTiming: { file: 'relative-timing-summary.json', holdoutByYearRows: (relative.holdoutByYear || []).length, overallHoldoutRowsUsed: oldHoldout.length, allRelevantRowsUsed: true },
      priorResearch: { file: 'dynasty-intelligence-research.json', sources: Object.keys(priorResearch.sources || {}).length, methodologyUsed: true, limitationsUsed: true },
      audit: { file: 'dynasty-intelligence-audit.json', coverageTiers: Object.keys(audit.coverageTiers || {}).length, checks: compact(audit.checks || {}), eligibilityDefinitions: compact(audit.eligibility?.definitions || {}) },
      oldGoldCase: { file: 'dynasty-intelligence-gold.json', seasons: oldGoldSeasons.length, chains: (oldGold.chains || []).length, checks: compact(oldGold.checks || {}) },
      liveValidation: { file: 'dynasty-intelligence-live-validation.json', goldChecks: Object.keys(liveDI.checks || {}).length, historicalLeagues: liveDI.historical?.leagues?.length ?? 0, turnovers: liveDI.historical?.turnovers?.length ?? 0, passed: liveDI.passed },
      lifecycleGold: { file: 'asset-lifecycle-gold.json', otherLeagues: otherChains.length, allSkatPackTradesListed: lcGold.skatPack?.allTrades?.length ?? 0, benchmarkVerified: lcGold.benchmark?.verified === true }
    },
    indexedVsLongitudinal: {
      indexedAggregate: indexed,
      longitudinal,
      distinction: 'Indexed aggregates (6,079,976 archived package entries in the full study; older findings crawl trades by season; 511 team-outcome cohort rows) have no league identifiers, rosters, drafts, lineups or transaction rows and cannot be joined into league-specific asset lifecycles. League-specific longitudinal reconstruction is currently supported for 3 selected league chains / 6 league-seasons only, with all 78 league trades reconstructed and 918 draft selections loaded; only Gold 2026 has no cross-season custody mismatch warnings.'
    },
    researchQuestions: {
      activeVsPassive: qActive, longTermCompounding: qCompounding, timingPreservation: qTiming,
      valueSacrificeVsPlayoffProbability: qSacrifice, rebuildPatterns: qRebuild, profitableChainsVsCompetitiveSuccess: qChains
    },
    chronologicalLeagueSeparatedValidation: {
      aggregateYearly: {
        fullStudyLeagueHoldout: timingHoldoutByYear,
        olderRelativeTimingOverallHoldout: oldHoldout,
        note: 'Years are kept separate; pooled horizon values above are weighted descriptive summaries across year rows and overlapping cohorts. No cross-year significance or causal estimate is computed.'
      },
      leagueChains: [goldLong, ...otherChains],
      assessment: 'Chronological separation holds at the year level for aggregate league-holdout timing cohorts and at the chain level for the three selected longitudinal leagues. Gold 2026 is the only chain with clean owner custody (no drop-owner or current-roster mismatch warnings); historical chains carry disclosed cross-season roster relabeling warnings, so they validate engine feasibility and format handling, not clean multi-season custody continuity. No cross-league predictive model is fitted.'
    },
    populationLimits: [
      `The full archive scan is complete (${fullArchiveEntries.toLocaleString()} entries; ${fullValidEntries.toLocaleString()} valid packages). Same-date positive two-sided pricing covers ${fullPricedEntries.toLocaleString()} valid packages (${pct(fullPricedEntries, fullValidEntries)}% of valid; ${pct(fullPricedEntries, fullArchiveEntries)}% of archive entries). A separate relative-timing filter also needs a prior-day baseline and non-weak spread: ${(fullCountsRow.qualified ?? 0).toLocaleString()} of ${(fullCountsRow.packages ?? 0).toLocaleString()} packages qualify (${pct(fullCountsRow.qualified, fullCountsRow.packages)}%). ${(fullCountsRow.missingBase ?? 0).toLocaleString()} packages lack a base price, including ${(fullCountsRow.byMix?.mixed?.missingBase ?? 0).toLocaleString()} mixed packages.`,
      'Archived entries are per-season package rows, not a cross-season unique transaction or manager census; cohorts overlap and share players, picks and leagues.',
      'Aggregate findings/team-outcome receipts are older (findings updated 2026-11-05; team-outcomes built 2026-12-09; research receipts built 2026-12-23/24) and use different vintages; they are neither pooled nor treated as independent trials.',
      'Bounded comparables are bottom-k samples without league identifiers and are not used for population inference.',
      'League-specific longitudinal reconstruction covers only 3 selected chains / 6 league-seasons; it is not a representative league sample and franchise rows may repeat managers across renewal labels.',
      'Cross-season roster relabeling in the completed historical chains produces drop-owner and current-roster mismatch warnings; historical chain custody is approximate across seasons.',
      'No calibrated significance, causal effect, playoff-probability model or predictive timing/strategy signal is claimed. Missing prices/outcomes are withheld, never zeroed.',
      'No bulk collection, paid service, grading-weight change, production-pricing change, Vault Values change or scheduled collection workflow change is made.'
    ],
    noSideEffects: { networkRequests: 0, filesCollected: 0, paidServicesUsed: false, vaultValuesChanged: false, pricingChanged: false, scheduledWorkflowsChanged: false, mode: 'read-only synthesis of checked-in data/market-history receipts' }
  };

  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(OUT + '.tmp', JSON.stringify(compact(research), null, 2));
  fs.renameSync(OUT + '.tmp', OUT);
  console.log('Asset lifecycle research written=' + path.relative(ROOT, OUT) + ' (' + fs.statSync(OUT).size + ' bytes)');
  console.log('Inventory', JSON.stringify(inventoryTotals));
  console.log('Indexed totals', JSON.stringify({ olderTrades: indexed.olderIndexedTradeCrawl.totals, rawCensusEntries: indexed.fullArchiveStudy.censusTotals.entries, validEntries: indexed.fullArchiveStudy.censusTotals.valid, timingPackages: indexed.fullArchiveStudy.packageCohorts.packages, qualifiedPackages: indexed.fullArchiveStudy.packageCohorts.qualified, qualifiedPct: pct(indexed.fullArchiveStudy.packageCohorts.qualified, indexed.fullArchiveStudy.packageCohorts.packages), qualifiedOfValidPct: pct(indexed.fullArchiveStudy.packageCohorts.qualified, indexed.fullArchiveStudy.censusTotals.valid) }));
  console.log('Longitudinal totals', JSON.stringify(longitudinal.longitudinalTotals));
  console.log('Active vs passive', JSON.stringify({ passive: passiveAll, active: activeAll, heavy: heavyAll }));
  console.log('Timing pooled', JSON.stringify(timingPooled));
  console.log('Team outcomes horizons', JSON.stringify(teamOutByHorizon));
  console.log('Questions', JSON.stringify(Object.fromEntries(Object.entries(research.researchQuestions).map(([k, v]) => [k, { status: v.evidenceStatus, claim: v.causalOrPredictiveClaim }]))));
}
main();
