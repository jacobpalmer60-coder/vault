/* Read-only Step 3 data integrity probe.
   Usage: node docs/audit/comprehensive/probes/step3-integrity-probe.cjs <repoRoot> [outFile]
   Reads files only; never writes to the repository unless outFile is given. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const ROOT = path.resolve(process.argv[2] || '.');
const OUT = process.argv[3] || null;
const read = p => fs.readFileSync(path.join(ROOT, p));
const json = p => JSON.parse(read(p));
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const gitBlob = buf => crypto.createHash('sha1').update('blob ' + buf.length + '\0').update(buf).digest('hex');
const finite = v => typeof v === 'number' && Number.isFinite(v);
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) && !Number.isNaN(Date.parse(s));
const R = {};
function section(name, fn) { try { R[name] = fn(); } catch (e) { R[name] = { error: String(e && e.stack || e) }; } }
function inc(v) { return Number.isFinite(v) ? v : 0; }
function gitShow(rel) { try { return execFileSync('git', ['-C', ROOT, 'show', 'HEAD:' + rel], { maxBuffer: 64 * 1024 * 1024 }); } catch { return null; } }
function commitExists(sha) { try { execFileSync('git', ['-C', ROOT, 'cat-file', '-e', sha + '^{commit}'], { stdio: 'ignore' }); return true; } catch { return false; } }
function commitDate(sha) { try { return execFileSync('git', ['-C', ROOT, 'show', '-s', '--format=%cI', sha], { encoding: 'utf8' }).trim(); } catch { return null; } }

R.meta = { root: ROOT, auditedAt: new Date().toISOString(), node: process.version, head: execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() };

section('inventory', () => {
  const files = [];
  const walk = d => { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const rel = path.posix.join(d, f.name); if (f.isDirectory()) walk(rel); else { const st = fs.statSync(path.join(ROOT, rel)); files.push({ path: rel, bytes: st.size }); } } };
  walk('data');
  for (const f of files) {
    if (!f.path.endsWith('.json')) continue;
    try { const j = JSON.parse(read(f.path)); f.validJson = true; f.topKeys = Array.isArray(j) ? ['<array ' + j.length + '>'] : Object.keys(j).slice(0, 12); } catch (e) { f.validJson = false; f.error = String(e).slice(0, 100); }
    f.sha256_16 = sha256(read(f.path)).slice(0, 16);
  }
  return { fileCount: files.length, invalidJson: files.filter(f => f.validJson === false), files: files.filter(f => f.validJson === false || /grade-values|grade-values-history|market-history\/(.*\.json)$|ktc-values|projections|sleeper-players|player-history|pick-value-history|dynasty-daddy|roster-audit|injury-details/.test(f.path)).map(f => ({ path: f.path, bytes: f.bytes, sha256_16: f.sha256_16, topKeys: f.topKeys })) };
});

section('ktcValues', () => {
  const d = json('data/ktc-values.json');
  const names = new Map(); d.players.forEach(p => { const k = p.name.toLowerCase(); names.set(k, (names.get(k) || 0) + 1); });
  const ids = new Map(); d.players.forEach(p => ids.set(p.ktcId, (ids.get(p.ktcId) || 0) + 1));
  const fields = ['oneQB', 'oneQB_tep', 'oneQB_tepp', 'sf', 'sf_tep', 'sf_tepp'];
  const invalid = { players: 0, picks: 0 };
  for (const p of d.players) for (const f of fields) if (!(finite(p[f]) && p[f] > 0)) invalid.players++;
  for (const p of d.picks) for (const f of fields) if (!(finite(p[f]) && p[f] > 0)) invalid.picks++;
  return {
    source: d.source, valueSource: d.valueSource, sourceVersion: d.sourceVersion, updated: d.updated, count: d.count,
    players: d.players.length, picks: d.picks.length, countMatches: d.count === d.players.length,
    duplicateNames: [...names].filter(([, n]) => n > 1).slice(0, 20), duplicateKtcIds: [...ids].filter(([, n]) => n > 1).slice(0, 20),
    invalidFormatValues: invalid, picksSample: d.picks.slice(0, 4).map(p => ({ name: p.name, season: p.season, round: p.round, slot: p.slot, oneQB: p.oneQB, sf: p.sf })),
    pickSlots: [...new Set(d.picks.map(p => p.slot))], negative: d.players.filter(p => fields.some(f => finite(p[f]) && p[f] < 0)).length
  };
});

section('ktcTrades', () => {
  const out = {};
  for (const f of ['oneQB', 'sf']) {
    const d = json(`data/ktc-trades-${f}.json`);
    const qbsExpected = f === 'sf' ? 2 : 1;
    const decoded = d.trades.map(([di, teams, ppr, tep, starters, t1, t2]) => ({ date: d.dates[di], teams, ppr, tep, starters, t1, t2 }));
    const dup = new Set(), dupCount = (() => { let c = 0; for (const t of decoded) { const k = JSON.stringify(t); if (dup.has(k)) c++; else dup.add(k); } return c; })();
    const dates = decoded.map(t => String(t.date).slice(0, 10)).sort();
    const tep = {}; decoded.forEach(t => tep[t.tep] = (tep[t.tep] || 0) + 1);
    const badSides = decoded.filter(t => !Array.isArray(t.t1) || !Array.isArray(t.t2) || !t.t1.length || !t.t2.length).length;
    const invalidVals = decoded.reduce((s, t) => s + [...(t.t1 || []), ...(t.t2 || [])].filter(x => !finite(Number(x))).length, 0);
    const badDateIdx = d.trades.filter(t => !d.dates[t[0]]).length;
    out[f] = { updated: d.updated, declaredTotal: d.total, stored: d.trades.length, fileQbs: d.qbs, qbs: qbsExpected, datesCount: d.dates.length, tepCounts: tep, dateFirst: dates[0], dateLast: dates.at(-1), distinctDates: new Set(dates).size, duplicateRows: dupCount, emptySides: badSides, badDateIdx, nonNumericPieceIds: invalidVals };// eslint-disable-line
  }
  return out;
});

section('recentTrades', () => {
  const out = {};
  for (const f of ['oneQB', 'sf']) {
    const d = json(`data/market-history/recent-${f}.json`);
    const dates = d.trades.map(t => t[0]).sort();
    const dup = new Set(); let dupCount = 0; let bad = 0; const missingNames = new Set(); let zeroVals = 0;
    for (const t of d.trades) {
      const s = JSON.stringify(t); if (dup.has(s)) dupCount++; else dup.add(s);
      if (!Array.isArray(t[1]) || !Array.isArray(t[2]) || !t[1].length || !t[2].length) { bad++; continue; }
      for (const [id, v] of [...t[1], ...t[2]]) { if (id[0] === 'p') { if (!/^p\d{4}-\d$/.test(id)) bad++; } else if (!d.names[id]) missingNames.add(id); if (!(finite(v) && v > 0)) zeroVals++; }
    }
    out[f] = { updated: d.updated, trades: d.trades.length, capReached: d.trades.length >= 30000, names: Object.keys(d.names || {}).length, dateFirst: dates[0], dateLast: dates.at(-1), distinctDates: new Set(dates).size, duplicateRows: dupCount, malformed: bad, zeroOrInvalidValues: zeroVals, missingNameRefs: missingNames.size, sampleMissing: [...missingNames].slice(0, 5), sampleTrade: d.trades[0] };
  }
  return out;
});

section('comparables', () => {
  const out = {};
  let totals = { rows: 0, observed: { 90: 0, 365: 0 }, decisive: { 90: 0, 365: 0 }, agree: { 90: 0, 365: 0 }, absErr: { 90: 0, 365: 0 } };
  for (const y of [2024, 2025, 2026, 2027]) {
    const b = json(`data/market-history/comparables/${y}.json`);
    const built = Date.parse(b.builtAt);
    const perFmt = {}, perFmtHorizon = {}, bad = { rows: 0, dateBad: 0, futureDate: 0, valueBad: 0, formatIndexBad: 0, dup: 0 };
    const seen = new Set();
    for (let i = 0; i < b.formats.length; i++) {
      const rows = b.rows.filter(r => r[1] === i);
      perFmt[b.formats[i]] = rows.length;
      for (const [h, days] of b.horizons.entries()) {
        let observed = 0, decisive = 0, agree = 0, err = 0;
        for (const row of rows) {
          if (!row[6] || !row[7] || !row[7][h]) continue;
          const [a, c] = row[6];
          if (!(finite(a) && finite(c) && a + c !== 0)) { bad.valueBad++; continue; }
          const initial = Math.round(2000 * (a - c) / (a + c)) / 10;
          const later = row[7][h][2];
          if (!finite(later)) { bad.valueBad++; continue; }
          observed++; const e = Math.abs(later - initial); err += e;
          if (initial === 0 || later === 0) continue;
          decisive++; if (Math.sign(later) === Math.sign(initial)) agree++;
        }
        const cell = { sampled: rows.length, observed, decisive, agreement: agree, pct: decisive ? +(100 * agree / decisive).toFixed(2) : null, meanAbsErr: observed ? +(err / observed).toFixed(4) : null };
        perFmtHorizon[`${b.formats[i]}|${days}`] = cell;
        if (y !== 2027) { totals.observed[days] += observed; totals.decisive[days] += decisive; totals.agree[days] += agree; totals.absErr[days] += err; }
      }
    }
    for (const row of b.rows) {
      const s = JSON.stringify(row); if (seen.has(s)) bad.dup++; else seen.add(s);
      if (!isDate(row[0])) bad.dateBad++; else if (Date.parse(row[0]) > built) bad.futureDate++;
      if (!(row[1] >= 0 && row[1] < b.formats.length)) bad.formatIndexBad++;
    }
    out[y] = { builtAt: b.builtAt, season: b.season, selector: b.selector, formats: b.formats, horizons: b.horizons, omitted: b.omitted, rows: b.rows.length, perFmt, perFmtHorizon, bad, firstDate: b.rows.map(r => r[0]).sort()[0], lastDate: b.rows.map(r => r[0]).sort().at(-1), sourceSha: b.sourceSha, fingerprint: b.fingerprint, auditPopulation: Array.isArray(b.audit) ? b.audit.map(a => ({ format: a.format, population: a.population, oversize: a.oversize, sample: a.sample, priced: a.priced, mature: a.mature, observed: a.observed })) : null };
    totals.rows += b.rows.length;
  }
  out.totals = { rows: totals.rows, observed: totals.observed, decisive: totals.decisive, agree: totals.agree, pct90: +(100 * totals.agree[90] / totals.decisive[90]).toFixed(1), pct365: +(100 * totals.agree[365] / totals.decisive[365]).toFixed(1), meanAbsErr90: +(totals.absErr[90] / totals.observed[90]).toFixed(4), meanAbsErr365: +(totals.absErr[365] / totals.observed[365]).toFixed(4) };
  out.denominatorQualification = (() => {
    const b = json('data/market-history/comparables/2026.json');
    const popped = b.audit.reduce((s, a) => s + a.population, 0), oversize = b.audit.reduce((s, a) => s + a.oversize, 0), sampled = b.audit.reduce((s, a) => s + a.sample, 0), priced = b.audit.reduce((s, a) => s + a.priced, 0);
    return { population2026: popped, oversize2026: oversize, sampled, priced, pricedPct: +(100 * priced / sampled).toFixed(2), populationPct: +(100 * sampled / popped).toFixed(3) };
  })();
  return out;
});

section('teamOutcomes', () => {
  const d = json('data/market-history/team-outcomes.json');
  const dupKey = new Map(); let dup = 0;
  for (const r of d.rows) { const k = [r.season, r.format, r.horizon, r.shape].join('|'); if (dupKey.has(k)) dup++; else dupKey.set(k, 1); }
  const byHorizon = {};
  for (const r of d.rows) {
    const h = (byHorizon[r.horizon] ||= { rows: 0, sides: 0, leagues: 0, wDppg: 0, wWin: 0, wPpgBefore: 0, wWinBefore: 0, shapes: new Set() });
    h.rows++; h.sides += r.sides || 0; h.leagues += r.leagues || 0; h.wDppg += (r.deltaPPG || 0) * (r.sides || 0); h.wWin += (r.deltaWinRate || 0) * (r.sides || 0); h.wPpgBefore += (r.beforePPG || 0) * (r.sides || 0); h.wWinBefore += (r.beforeWinRate || 0) * (r.sides || 0); h.shapes.add(r.shape);
  }
  for (const h of Object.values(byHorizon)) { h.weightedDeltaPPG = +(h.wDppg / h.sides).toFixed(3); h.weightedDeltaWinRate = +(h.wWin / h.sides).toFixed(3); h.weightedBeforePPG = +(h.wPpgBefore / h.sides).toFixed(3); h.weightedBeforeWinRate = +(h.wWinBefore / h.sides).toFixed(3); h.shapeCount = h.shapes.size; delete h.shapes; }
  return { builtAt: d.builtAt, years: d.years, coverage: d.coverage, suppressed: d.suppressed, rows: d.rows.length, duplicateCohortKeys: dup, byHorizon, formats: [...new Set(d.rows.map(r => r.format))], limitations: d.limitations };
});

section('fullStudy', () => {
  const d = json('data/market-history/dynasty-intelligence-full-study.json');
  const c = d.census;
  const sum = k => c.reduce((s, x) => s + x[k], 0);
  const iv = d.indexedVsLongitudinal || {};
  const pc = d.indexedVsLongitudinal?.packageCohorts || d.packageCohorts || null;
  const found = JSON.stringify(d).includes('packageCohorts');
  const inv = Object.keys(d);
  // locate package cohorts wherever nested
  function findObj(o, pred, p = '') { if (!o || typeof o !== 'object') return null; if (pred(o)) return { path: p, obj: o }; for (const k of Object.keys(o)) { const r = findObj(o[k], pred, p + '.' + k); if (r) return r; } return null; }
  const pk = findObj(d, o => o && finite(o.packages) && finite(o.qualified) && finite(o.missingBase));
  const fp = d.provenance?.inputFingerprints || {};
  const fpCheck = [];
  for (const [file, hash] of Object.entries(fp)) {
    let actual = null; try { actual = sha256(read(file)); } catch { }
    fpCheck.push({ file, recorded: String(hash).slice(0, 16), actual: actual ? actual.slice(0, 16) : 'MISSING', match: actual === hash });
  }
  const sums = {
    entries: sum('entries'), valid: sum('valid'), invalid: sum('invalid'), priced: sum('priced'), missingPrice: sum('missingPrice'),
    playerOnly: sum('playerOnly'), containsPicks: sum('containsPicks'), pricedPct: +(100 * sum('priced') / sum('valid')).toFixed(2),
    pricedPctOfEntries: +(100 * sum('priced') / sum('entries')).toFixed(2),
    validPlusInvalid: sum('valid') + sum('invalid') === sum('entries'), pricedPlusMissing: sum('priced') + sum('missingPrice') === sum('valid'), playerOnlyPlusPicks: sum('playerOnly') + sum('containsPicks') === sum('valid')
  };
  const coverage = findObj(d, o => o && finite(o.qualified) && finite(o.missingPrior));
  let cohortCheck = null;
  if (coverage) {
    const o = coverage.obj;
    cohortCheck = { path: coverage.path, packages: o.packages, balance: o.missingBase + o.missingPrior + o.weakSignal + o.qualified + inc(o.suppressed), balancesToPackages: o.missingBase + o.missingPrior + o.weakSignal + o.qualified + inc(o.suppressed) === o.packages, qualifiedPct: +(100 * o.qualified / o.packages).toFixed(2), impliesPriced: o.packages - o.missingBase, byMix: o.byMix };
  }
  return { generatedAt: d.generatedAt, sourceSha: d.provenance?.sourceSha, census: c, sums, cohortCheck, laterPickComparables: d.laterPickComparables, summaryCorrection: d.summaryCorrection, findings: d.findings, validation: d.validation, fingerprintMismatches: fpCheck.filter(x => !x.match), fingerprintChecked: fpCheck.length };
});

section('assetLifecycleResearch', () => {
  const d = json('data/market-history/asset-lifecycle-research.json');
  const inv = d.recordInventory;
  const mismatches = [], missing = [];
  for (const f of inv.files) {
    try { const buf = read(f.path); const h = sha256(buf).slice(0, 16); if (h !== f.sha256_16) mismatches.push({ path: f.path, recorded: f.sha256_16, actual: h, bytesRecorded: f.bytes, bytesActual: buf.length }); } catch { missing.push(f.path); }
  }
  const idx = d.indexedVsLongitudinal?.indexedAggregate?.olderIndexedTradeCrawl;
  const fs = d.indexedVsLongitudinal?.indexedAggregate?.fullArchiveStudy;
  const byCat = {}; for (const f of inv.files) byCat[f.category] = (byCat[f.category] || 0) + 1;
  const eligibleBytes = inv.files.filter(f => f.eligibleForPopulation).reduce((s, f) => s + f.bytes, 0);
  return {
    builtAt: d.builtAt, scope: d.scope, totals: inv.totals, fileCount: inv.files.length, byCat, eligibleBytes, eligible: inv.files.filter(f => f.eligibleForPopulation).map(f => f.path),
    hashMismatches: mismatches, missingFiles: missing,
    olderIndexed: idx ? { totals: idx.totals, sums: { trades: idx.seasons.reduce((s, x) => s + x.trades, 0), leagues: idx.seasons.reduce((s, x) => s + x.leagues, 0) }, updated: idx.updated } : null,
    fullArchive: fs ? { totals: fs.totals || fs.censusTotals, packageCohorts: fs.packageCohorts } : null,
    longitudinalTotals: d.indexedVsLongitudinal?.longitudinalTotals,
    noSideEffects: d.noSideEffects,
    questionClaims: Object.fromEntries(Object.entries(d.researchQuestions || {}).map(([k, v]) => [k, { evidenceStatus: v.evidenceStatus, claim: v.claim, findings: v.findings && Object.fromEntries(Object.entries(v.findings).slice(0, 4).map(([a, b]) => [a, b])) }])),
    populationLimits: d.populationLimits
  };
});

section('lifecycleGold', () => {
  const d = json('data/market-history/asset-lifecycle-gold.json');
  const il = d.investmentLedger || {};
  const cov = il.coverage || {};
  const checks = Object.entries(il.independentChecks || {}).map(([k, v]) => ({ k, v: typeof v === 'object' ? v : v }));
  const ol = (d.otherLeagues || []).map(o => ({ key: o.key, name: o.name, seasons: o.coverage?.seasons ?? o.seasons, transactions: o.coverage?.transactions, trades: o.coverage?.trades, drafts: o.coverage?.drafts, selections: o.coverage?.selections, startupSelections: o.coverage?.startupSelections, rookieSelections: o.coverage?.rookieSelections, spells: o.coverage?.spells, franchises: o.coverage?.franchises, integrityCounts: o.integrity?.counts || o.integrityCounts || null, investmentCoverage: o.investmentLedger?.coverage || null, verifiedTotal: o.investmentLedger?.verifiedTotal ?? null, approximateTotal: o.investmentLedger?.approximateTotal ?? null, allTotal: o.investmentLedger?.allTotal ?? null, coverageKeys: o.coverage ? Object.keys(o.coverage) : [] }));
  const sk = d.skatPack || {};
  const trades = sk.allTrades || [];
  const un = d.unpricedEvidence || {};
  const pe = d.pickLedgerEvidence || {};
  const ce = d.custodyEvidence || {};
  return {
    builtAt: d.builtAt, league: d.leagueName, leagueId: d.leagueId, asOfIso: d.asOfIso, passed: d.passed, checks: d.checks, requests: d.requests, performance: d.performance,
    coverage: d.coverage,
    integrity: { status: d.integrity?.status, counts: d.integrity?.counts, issueTotal: d.integrity?.issues?.length, issueCodes: d.integrity?.issues ? d.integrity.issues.reduce((m, i) => (m[i.code] = (m[i.code] || 0) + 1, m), {}) : null, draftOwnerReconciliations: d.integrity?.draftOwnerReconciliations ? (Array.isArray(d.integrity.draftOwnerReconciliations) ? { count: d.integrity.draftOwnerReconciliations.length, sample: d.integrity.draftOwnerReconciliations.slice(0, 2) } : { count: Object.keys(d.integrity.draftOwnerReconciliations).length }) : null, conflictIds: d.integrity?.conflictTransactionIds },
    investmentLedger: { coverage: cov, verifiedTotal: il.verifiedTotal, approximateTotal: il.approximateTotal, allTotal: il.allTotal, crossComponentReacquisitions: il.crossComponentReacquisitions, independentChecks: checks, componentSummariesType: Array.isArray(il.componentSummaries) ? 'array ' + il.componentSummaries.length : typeof il.componentSummaries, componentSummariesKeys: Array.isArray(il.componentSummaries) ? Object.keys(il.componentSummaries[0] || {}) : Object.keys(il.componentSummaries || {}).slice(0, 12), componentSummariesSample: Array.isArray(il.componentSummaries) ? il.componentSummaries.slice(0, 2) : null },
    sums: { verifiedPlusApprox: inc(cov.verifiedComponents) + inc(cov.approximateComponents), components: cov.components, match: inc(cov.verifiedComponents) + inc(cov.approximateComponents) === cov.components, lifetimeEligible: inc(cov.verifiedCompleteLifetimeComponents) + inc(cov.verifiedObservedPeriodOnlyComponents) + inc(cov.approximateComponents) === cov.components },
    unpriced: un,
    pickLedger: { observed: pe.observed, integrity: pe.integrity || pe.checks || null, keys: Object.keys(pe) },
    custody: { season: ce.season, weeksObserved: ce.weeksObserved, cases: Array.isArray(ce.cases) ? ce.cases.length : ce.cases, keys: Object.keys(ce) },
    skatPack: { summary: sk.summary, allTradesCount: trades.length, allTradesKeys: trades[0] ? Object.keys(trades[0]) : null, benchmarkAssets: sk.benchmarkAssets, priorities: sk.priorities, investmentLedger: sk.investmentLedger?.coverage || null, investmentLedgerKeys: sk.investmentLedger ? Object.keys(sk.investmentLedger) : null },
    otherLeagues: ol, otherLeaguesKeys: d.otherLeagues?.[0] ? Object.keys(d.otherLeagues[0]) : null,
    materialChecks: d.materialChecks, limitations: d.limitations,
    jtNicoTrade: d.jtNicoTrade, allocatedOutcomeAuditKeys: d.allocatedOutcomeAudit ? Object.keys(d.allocatedOutcomeAudit) : null
  };
});

section('dynastyIntelligence', () => {
  const g = json('data/market-history/dynasty-intelligence-gold.json');
  const seasons = (g.seasons || []).map(s => ({ keys: Object.keys(s), leagueId: s.leagueId, season: s.season, name: s.name || s.leagueName, format: s.format, teams: s.teams ?? s.leagueSize, trades: s.trades ?? s.tradeCount, transactions: s.transactions ?? s.transactionCount, records: s.records, picks: s.picks, standings: s.standings ? true : false, focus: s.focus, errors: s.errors }));
  return { builtAt: g.builtAt, cutoff: g.cutoff, source: g.source, requests: g.requests, fetchFailures: g.fetchFailures, checks: g.checks, chains: g.chains, seasonsCount: g.seasons?.length, seasons };
});

section('gradePublication', () => {
  const cur = json('data/grade-values.json');
  const hist = {}, rec = {};
  for (const f of ['sf', 'sf_tep', 'sf_tepp', 'oneQB', 'oneQB_tep', 'oneQB_tepp']) {
    const h = json(`data/grade-values-history/${f}.json`);
    const vals = Object.values(cur.formats[f] || {});
    hist[f] = { dates: h.dates.length, first: h.dates[0], last: h.dates.at(-1), tables: h.tables.length, lengthsMatch: h.dates.length === h.tables.length, datesStrictlyIncreasing: h.dates.every((x, i) => i === 0 || x > h.dates[i - 1]), lastTommy: h.tables.at(-1)['n:tommy devito'], anyInvalid: h.tables.some(t => Object.values(t).some(v => !finite(v) || v < -100)), currentEntries: vals.length, currentMin: Math.min(...vals), currentMax: Math.max(...vals), currentOver100: vals.filter(v => v > 100).length };
    const r = json(`data/grade-values-history/recorded-${f}.json`);
    const commits = [...new Set(r.map(x => x.sourceCommit))];
    rec[f] = {
      entries: r.length, firstRecordedAt: r[0].recordedAt, lastRecordedAt: r.at(-1).recordedAt, lastUpdated: r.at(-1).updated, lastPremiumEntries: Object.keys(r.at(-1).premiums || {}).length,
      recordedAtSorted: r.every((x, i) => i === 0 || x.recordedAt >= r[i - 1].recordedAt),
      updatedNondecreasing: r.every((x, i) => i === 0 || x.updated >= r[i - 1].updated),
      commitsPresent: commits.filter(commitExists).length, commitsTotal: commits.length, missingCommits: commits.filter(c => !commitExists(c)).slice(0, 5),
      latestSourceCommitDate: commitDate(r.at(-1).sourceCommit), latestTommy: r.at(-1).premiums?.['n:tommy devito'],
      matchesUpdatedVsCurrent: r.at(-1).updated === cur.updated
    };
  }
  return { updated: cur.updated, formats: Object.fromEntries(Object.entries(cur.formats).map(([k, v]) => [k, Object.keys(v).length])), history: hist, recorded: rec };
});

section('historyFiles', () => {
  const out = {};
  for (const f of ['sf', 'sf_tep', 'sf_tepp', 'oneQB', 'oneQB_tep', 'oneQB_tepp']) {
    const d = json(`data/history/players-${f}.json`);
    const dates = d.dates;
    const pk = Object.keys(d.players || {});
    out[f] = { updated: d.updated, dates: dates.length, firstDate: dates[0], lastDate: dates.at(-1), sorted: dates.every((x, i) => i === 0 || x > dates[i - 1]), players: pk.length, samplePlayerKeys: Object.keys(d.players[pk[0]] || {}).slice(0, 4), missingDates: dates.some(x => !isDate(x)), valuesNonNumeric: pk.reduce((s, k) => s + Object.values(d.players[k] || {}).filter(v => !(finite(v) || v === null)).length, 0) };
  }
  const ps = json('data/history/player-stats.json');
  const pk = Object.keys(ps.players || {});
  let stats = { players: pk.length, dates: ps.dates.length, firstDate: ps.dates[0], lastDate: ps.dates.at(-1), sorted: ps.dates.every((x, i) => i === 0 || x > ps.dates[i - 1]), nonFinite: 0, emptyPlayers: 0 };
  for (const k of pk) { const seasons = ps.players[k]; if (!seasons || !Object.keys(seasons).length) stats.emptyPlayers++; for (const s of Object.values(seasons || {})) for (const v of Object.values(s || {})) if (!finite(v)) stats.nonFinite++; }
  return { formats: out, playerStats: stats, injuriesIndex: json('data/history/injuries-index.json') };
});

section('weekly', () => {
  const out = {};
  for (const y of [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
    const d = json(`data/weekly/${y}.json`);
    const players = Object.keys(d.players || {});
    const weeks = new Set(); let nonFinite = 0, badRows = 0, playerWeekRows = 0;
    for (const p of Object.values(d.players || {})) {
      if (p.season !== undefined && p.season !== d.season) { }
      for (const [wk, arr] of Object.entries(p.w || {})) {
        weeks.add(Number(wk)); playerWeekRows++;
        if (!Array.isArray(arr) || arr.length < 20) { badRows++; continue; }
        for (const v of arr.slice(2)) if (typeof v === 'string') continue; else if (!finite(v)) nonFinite++;
      }
    }
    out[y] = { season: d.season, updated: d.updated, keys: Array.isArray(d.keys) ? d.keys.length : Object.keys(d.keys || {}).length, players: players.length, teams: Object.keys(d.teams || {}).length, weeks: [...weeks].sort((a, b) => a - b), playerWeekRows, nonFinite, shortRows: badRows, samplePlayer: players[0] };
  }
  return out;
});

section('projections', () => {
  const d = json('data/projections.json');
  const sp = json('data/sleeper-players.json');
  const ids = Object.keys(d.players); const keys = Object.keys(sp);
  const missingInSleeper = ids.filter(id => !sp[id]);
  const nonFinite = [], pos = {}, statFields = new Set();
  for (const [id, p] of Object.entries(d.players)) {
    pos[p.pos] = (pos[p.pos] || 0) + 1;
    for (const [k, v] of Object.entries(p.stats || {})) { statFields.add(k); if (!finite(v)) nonFinite.push(id + '.' + k); }
    if (!p.name || !p.pos) nonFinite.push(id + '.meta');
  }
  return { source: d.source, season: d.season, fromWeek: d.fromWeek, updated: d.updated, count: d.count, actual: ids.length, countMatches: d.count === ids.length, positions: pos, statFields: statFields.size, nonFinite: nonFinite.slice(0, 10), nonFiniteCount: nonFinite.length, missingInSleeper: missingInSleeper.length, sleeperPlayers: keys.length };
});

section('playerMasterAndInjuries', () => {
  const sp = json('data/sleeper-players.json');
  const entries = Object.entries(sp);
  const byName = new Map();
  let missingPos = 0, missingTeam = 0, dupNames = 0;
  for (const [id, p] of entries) {
    if (!p.position) missingPos++;
    if (!p.team) missingTeam++;
    const n = ((p.first_name || '') + ' ' + (p.last_name || '')).trim().toLowerCase(); if (n) { if (byName.has(n)) dupNames++; else byName.set(n, id); }
  }
  const inj = json('data/injury-details.json');
  const statuses = {}; let missingInSleeper = 0;
  for (const [id, p] of Object.entries(inj.players)) { if (!sp[id]) missingInSleeper++; const t = String(p.type || 'unknown'); statuses[t] = (statuses[t] || 0) + 1; }
  const injLines = read('data/history/injuries-2026.jsonl').toString().trim().split('\n').filter(Boolean);
  let badLines = 0, parsed = []; for (const l of injLines) { try { parsed.push(JSON.parse(l)); } catch { badLines++; } }
  return { sleeperPlayers: entries.length, missingPos, missingTeam, duplicateNames: dupNames, activeStatuses: statuses, injuryPlayers: Object.keys(inj.players).length, injuryUpdated: inj.updated, injuryMissingInSleeper: missingInSleeper, injuriesJsonl: { lines: injLines.length, badLines, sample: parsed[0] } };
});

section('marketSeries', () => {
  const out = {};
  for (const f of ['daily-oneQB', 'daily-sf', 'monthly-oneQB', 'monthly-sf']) {
    const d = json(`data/market-history/${f}.json`);
    const keys = Object.keys(d.players || {});
    let nonFinite = 0, dupDays = 0, rows = 0;
    for (const pts of Object.values(d.players || {})) { const seen = new Set(); for (const p of pts) { rows++; if (!Array.isArray(p) || !finite(p[1]) || !finite(p[2])) nonFinite++; if (seen.has(p[0])) dupDays++; else seen.add(p[0]); } }
    out[f] = { from: d.from, players: keys.length, rows, nonFinite, duplicateDays: dupDays };
  }
  const pv = json('data/pick-value-history.json');
  const s = pv.snapshots;
  out.pickValueHistory = { snapshots: s.length, first: s[0].date, last: s.at(-1).date, sorted: s.every((x, i) => i === 0 || x.date > s[i - 1].date), pickKeys: Object.keys(s[0].picks).length, lastPickKeys: Object.keys(s.at(-1).picks).length };
  const g = json('data/market-history/glance-oneQB.json');
  out.glance = { updated: g.updated, from: g.from, to: g.to, rows: Array.isArray(g.rows) ? g.rows.length : typeof g.rows, keys: Object.keys(g), shapes: g.shapes };
  const age = json('data/market-history/age-curve.json');
  out.ageCurve = { updated: age.updated, keys: Object.keys(age) };
  return out;
});

section('otherProviders', () => {
  const dd = json('data/dynasty-daddy-values.json');
  const ddKeys = dd.players ? Object.keys(dd.players) : [];
  let ddSample = dd.players ? (Array.isArray(dd.players) ? dd.players.slice(0, 2) : Object.entries(dd.players).slice(0, 2)) : dd;
  const ra = json('data/roster-audit-values.json');
  return { dynastyDaddy: { source: dd.source, updated: dd.updated, count: dd.count, playersType: Array.isArray(dd.players) ? 'array ' + dd.players.length : typeof dd.players, picksType: Array.isArray(dd.picks) ? 'array ' + dd.picks.length : typeof dd.picks, keys: Object.keys(dd), playersKeysSample: Object.keys(dd.players || {}).slice(0, 12), sample: JSON.stringify(ddSample).slice(0, 400) }, rosterAudit: { source: ra.source, attribution: ra.attribution, fetchedAt: ra.fetchedAt, formats: Object.fromEntries(Object.entries(ra.formats || {}).map(([k, v]) => [k, Array.isArray(v) ? v.length : (typeof v === 'object' ? Object.keys(v).length : typeof v)])), picks: ra.picks, topKeys: Object.keys(ra) } };
});

section('archiveLookups', () => {
  const out = {};
  const builderSha = sha256(read('scripts/archive-recorded-market.js'));
  for (const y of [2024, 2025, 2026, 2027]) {
    const a = json(`data/market-history/archive-lookup/${y}.json`);
    out[y] = { builtAt: a.builtAt, season: a.season, sourceSha256: a.sourceSha256, builderSha256: a.builderSha256, currentBuilderSha256: builderSha, builderMatches: a.builderSha256 === builderSha, sourceTrades: a.sourceTrades, indexedTrades: a.indexedTrades, omittedTrades: a.omittedTrades, arithmetic: a.indexedTrades + a.omittedTrades === a.sourceTrades, firstDate: a.firstDate, lastDate: a.lastDate, sampleLimit: a.sampleLimit, counterpartiesSample: Array.isArray(a.counterparties) ? a.counterparties.slice(0, 2) : Object.entries(a.counterparties || {}).slice(0, 2), packagesSample: Array.isArray(a.packages) ? a.packages.slice(0, 2) : Object.entries(a.packages || {}).slice(0, 2) };
  }
  return out;
});

section('manifests', () => {
  const cm = json('data/market-history/control-source-manifest.json');
  const control = [];
  for (const [p, h] of Object.entries(cm.files)) { let actual = 'MISSING'; try { actual = gitBlob(read(p)); } catch { } control.push({ path: p, match: actual === h, manifest: h, tree: actual }); }
  const pm = json('data/market-history/public-manifest.json');
  const map = { 'archive-2024': 'data/market-history/archive-lookup/2024.json', 'archive-2025': 'data/market-history/archive-lookup/2025.json', 'archive-2026': 'data/market-history/archive-lookup/2026.json', 'archive-2027': 'data/market-history/archive-lookup/2027.json', 'comparable-2024': 'data/market-history/comparables/2024.json', 'comparable-2025': 'data/market-history/comparables/2025.json', 'comparable-2026': 'data/market-history/comparables/2026.json', 'comparable-2027': 'data/market-history/comparables/2027.json', 'team-outcomes': 'data/market-history/team-outcomes.json' };
  const pub = Object.entries(pm.files).map(([k, v]) => { let actual = 'MISSING'; try { actual = gitBlob(read(map[k])); } catch { } return { key: k, path: map[k], match: actual === v.hash, manifest: v.hash, tree: actual }; });
  const recorded = [];
  for (const f of ['sf', 'sf_tep', 'sf_tepp', 'oneQB', 'oneQB_tep', 'oneQB_tepp']) {
    const r = json(`data/grade-values-history/recorded-${f}.json`);
    const last = r.at(-1);
    let treeAtCommit = null;
    try { treeAtCommit = JSON.parse(gitShow('data/grade-values.json')).formats[f]; } catch { }
    recorded.push({ format: f, lastUpdated: last.updated, recordedAt: last.recordedAt, sourceCommit: last.sourceCommit, sourceCommitDate: commitDate(last.sourceCommit), recordedEntries: Object.keys(last.premiums || {}).length, recordedMatchesCurrentCommit: treeAtCommit ? JSON.stringify(treeAtCommit) === JSON.stringify(last.premiums) : null });
  }
  return { control: { mismatches: control.filter(x => !x.match), total: control.length, modelCheck: cm.modelCheck }, public: { mismatches: pub.filter(x => !x.match), total: pub.length }, recorded };
});

section('healthAndCoverage', () => {
  const h = json('data/market-history/health-summary.json');
  const cs = json('data/market-history/crawl-stats.json');
  const kv = json('data/ktc-values.json');
  const gv = json('data/grade-values.json');
  const pr = json('data/projections.json');
  const inj = json('data/injury-details.json');
  const ph = json('data/history/players-oneQB.json');
  const sp = json('data/sleeper-players.json');
  const rec = json('data/market-history/recent-oneQB.json'), recsf = json('data/market-history/recent-sf.json');
  const dy = json('data/market-history/dynasty-intelligence-full-study.json');
  const tl = json('data/market-history/trade-lab.json');
  const tlc = json('data/market-history/trade-lab-current.json');
  const seasons = cs.seasons || {};
  const sumTrades = Object.values(seasons).reduce((s, x) => s + inc(x.trades), 0);
  const sumLeagues = Object.values(seasons).reduce((s, x) => s + inc(x.leagues), 0);
  return {
    health: h,
    checks: {
      healthValuesPlayers: h.values?.prices?.players === kv.players.length, healthPicks: h.values?.prices?.picks === kv.picks.length,
      healthGradesSf: h.values?.grades?.sf === Object.keys(gv.formats.sf).length, healthGradesOneQB: h.values?.grades?.oneQB === Object.keys(gv.formats.oneQB).length,
      healthGradesUpdated: h.values?.grades?.updated === gv.updated,
      healthProjections: h.values?.projections?.players === pr.count, healthProjectionsUpdated: h.values?.projections?.updated === pr.updated,
      healthInjury: h.values?.injury?.players === Object.keys(inj.players).length, healthInjuryUpdated: h.values?.injury?.updated === inj.updated,
      healthHistoryPlayers: h.values?.history?.players === Object.keys(ph.players).length, healthHistoryDays: h.values?.history?.days === ph.dates.length, healthHistoryEnd: h.values?.history?.end === ph.dates.at(-1),
      healthSleeper: h.values?.sleeper === Object.keys(sp).length,
      healthRecent: JSON.stringify(h.trades?.recent) === JSON.stringify([rec.trades.length, recsf.trades.length]),
      healthResearchCrawled: h.research?.crawled === tl.trades, healthResearchPriced: h.research?.priced === dy.indexedVsLongitudinal?.packageCohorts?.packages ? false : undefined
    },
    crawlStats: { updated: cs.updated, totals: cs.totals, sumSeasonTrades: sumTrades, sumSeasonLeagues: sumLeagues, tradesMatch: sumTrades === cs.totals?.trades, leaguesMatch: sumLeagues === cs.totals?.leagueSeasons, deferredFormats: cs.deferredFormats, queue: cs.queue, settings: cs.settings, runsStored: cs.runs?.length, lastRun: cs.runs?.[0], seasonsList: Object.keys(seasons) },
    tradeLab: { updated: tl.updated, trades: tl.trades, sides: tl.sides, seasons: tl.seasons, outcomeSeasons: tl.outcomeSeasons, leagues: tl.leagues, keys: Object.keys(tl).slice(0, 20) },
    tradeLabCurrent: { sourceUpdated: tlc.sourceUpdated, crawled: tlc.crawled, priced: tlc.priced, formats: tlc.formats, scope: tlc.scope, pricingCoverage: tlc.pricingCoverage, researchCoverage: tlc.researchCoverage },
    researchDates: h.research?.dates, healthSourceUpdated: h.research?.sourceUpdated, crawlUpdated: cs.updated
  };
});

section('topLevelOtherData', () => {
  const out = {};
  for (const [name, p] of [['playerHistory', 'data/player-history.json'], ['rookie2026', 'data/rookie-production/2026.json'], ['rookie2021', 'data/rookie-production/2021.json']]) {
    const d = json(p);
    out[name] = { keys: Object.keys(d), generatedAt: d.generatedAt, seasons: d.seasons ? (Array.isArray(d.seasons) ? d.seasons.length : Object.keys(d.seasons)) : undefined, players: d.players ? (Array.isArray(d.players) ? d.players.length : Object.keys(d.players).length) : undefined, year: d.year, drafts: d.drafts, eligible: d.eligible, results: d.results };
    if (name === 'rookie2026') out[name] = d;
    if (name === 'playerHistory') out[name].samplePlayer = Object.entries(d.players || {})[0]?.slice(0, 120);
    if (name === 'rookie2021') out[name] = { year: d.year, source: d.source, drafts: Array.isArray(d.drafts) ? d.drafts.length : d.drafts, eligible: d.eligible, resultsKeys: Array.isArray(d.results) ? d.results.length : Object.keys(d.results || {}).slice(0, 8), firstResult: Array.isArray(d.results) ? d.results[0] : Object.entries(d.results || {})[0] };
  }
  return out;
});

const text = JSON.stringify(R, null, 1);
if (OUT) { fs.writeFileSync(OUT, text); console.error('wrote', OUT); } else { process.stdout.write(text); }
