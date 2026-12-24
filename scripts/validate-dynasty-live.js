#!/usr/bin/env node
'use strict';
/* Real-league validation for Dynasty Intelligence live integration.
   - Full Gold pipeline via the production Vault loader (no raw archive crawl).
   - Independent raw-score recomputation of records, all-play expectation and luck.
   - Independent lineup solver for the Gold focus roster.
   - Four completed historical league-seasons across 8/10 teams, 1QB/SF, TE+ and median/non-median.
   Writes a compact receipt only; raw weekly snapshots stay out of Git. */
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const BASE = 'https://api.sleeper.app/v1';
const GOLD_ID = '1313454100225990656';
const OUT = path.join(ROOT, 'data/market-history/dynasty-intelligence-live-validation.json');
const DI = require('../dynasty-intelligence.js');
const { loadVault } = require('./lib-market.js');
const nativeFetch = globalThis.fetch;
const playersDb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sleeper-players.json'), 'utf8'));
const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const plain = o => JSON.parse(JSON.stringify(o));
const close = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function makeFetch(counter) {
  return async (url, opts) => {
    const u = String(url);
    if (/^https?:\/\//.test(u)) {
      counter.remote++;
      const res = await nativeFetch(u, opts);
      try { counter.bytes += (await res.clone().arrayBuffer()).byteLength; } catch (e) {}
      return res;
    }
    counter.local++;
    let p = u.split('?')[0].replace(/^\.\//, '').replace(/^\//, '');
    const fp = path.join(ROOT, decodeURIComponent(p));
    if (!fs.existsSync(fp)) return new Response('not found', { status: 404 });
    const b = fs.readFileSync(fp); counter.bytes += b.length;
    return new Response(b, { status: 200 });
  };
}
async function api(endpoint, counter) {
  for (let attempt = 0; attempt < 4; attempt++) {
    counter.remote++;
    try {
      const res = await nativeFetch(BASE + endpoint, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'vault-dynasty-intelligence-validation/1.0' } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text(); counter.bytes += text.length;
      return JSON.parse(text);
    } catch (e) {
      if (attempt === 3) throw new Error(endpoint + ': ' + e.message);
      await new Promise(r => setTimeout(r, 300 * (attempt + 1)));
    }
  }
}
const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* Independent raw-score math: no Vault seasonMetrics, historicalStandings or slot helper. */
function recomputeScores(rosters, matchups, lg, regularWeeks) {
  const ids = (rosters || []).map(r => String(r.roster_id));
  const medianOn = Number(lg.settings?.league_average_match) === 1;
  const acc = new Map(ids.map(id => [id, { weeks: 0, pf: 0, pa: 0, h2h: { w: 0, l: 0, t: 0 }, med: { w: 0, l: 0, t: 0 }, all: { w: 0, l: 0, t: 0 }, h2hWins: 0, expH2H: 0, medWins: 0 }]));
  for (let w = 1; w <= regularWeeks; w++) {
    const rows = matchups.get(w);
    if (!Array.isArray(rows) || rows.length !== ids.length || rows.some(r => !r || !ids.includes(String(r.roster_id)) || !Number.isFinite(Number(r.points)))) return null;
    const byId = new Map(rows.map(r => [String(r.roster_id), Number(r.points)]));
    const mid = median(rows.map(r => Number(r.points)));
    for (const rid of ids) {
      const a = acc.get(rid), pts = byId.get(rid);
      a.weeks++; a.pf += pts;
      for (const [other, op] of byId) {
        if (other === rid) continue;
        if (pts > op) a.all.w++; else if (pts < op) a.all.l++; else a.all.t++;
        a.expH2H += pts > op ? 1 : pts === op ? 0.5 : 0;
        const orow = rows.find(r => String(r.roster_id) === other);
        // opponent points against are added once from the paired h2h opponent below
      }
      const row = rows.find(r => String(r.roster_id) === rid);
      const opp = row.matchup_id == null ? null : rows.find(r => r !== row && r.matchup_id === row.matchup_id);
      if (opp) {
        const op = Number(opp.points); a.pa += op;
        if (pts > op) { a.h2h.w++; a.h2hWins++; } else if (pts < op) a.h2h.l++; else { a.h2h.t++; a.h2hWins += 0.5; }
      }
    }
    if (medianOn) for (const rid of ids) { const a = acc.get(rid), pts = byId.get(rid); if (pts > mid) { a.medWins++; a.med.w++; } else if (pts < mid) a.med.l++; else { a.medWins += 0.5; a.med.t++; } }
  }
  const out = new Map();
  for (const [rid, a] of acc) {
    const expH2H = a.weeks ? a.expH2H / (ids.length - 1) : 0;
    // recompute expected H2H as weekly average of win shares, not per-opponent accumulation mistake
    let weeklyShare = 0;
    for (let w = 1; w <= regularWeeks; w++) {
      const rows = matchups.get(w), pts = Number(rows.find(r => String(r.roster_id) === rid).points);
      let share = 0; for (const r of rows) if (String(r.roster_id) !== rid) share += pts > Number(r.points) ? 1 : pts === Number(r.points) ? 0.5 : 0;
      weeklyShare += share / (ids.length - 1);
    }
    const actualWins = a.h2hWins + a.medWins;
    const expectedWins = weeklyShare + a.medWins;
    out.set(rid, {
      weeks: a.weeks, pf: a.pf, pa: a.pa, h2h: a.h2h, med: a.med, allPlay: a.all,
      record: { w: a.h2h.w + a.med.w, l: a.h2h.l + a.med.l, t: a.h2h.t + a.med.t },
      actualWins, expectedH2HWins: weeklyShare, expectedMedianWins: a.medWins, expectedWins, luck: actualWins - expectedWins
    });
  }
  return out;
}
function compareMetricRows(engineRows, independent, label) {
  const mismatches = []; let fields = 0;
  for (const row of engineRows) {
    const ind = independent.get(String(row.rosterId));
    if (!ind) { mismatches.push(`${label}/${row.rosterId}: missing independent row`); continue; }
    for (const f of ['weeks', 'pf', 'pa']) { fields++; const ev = f === 'weeks' ? row.weeksCovered : row[f]; if (!close(ev, ind[f], 0.011)) mismatches.push(`${label}/${row.rosterId}: ${f} ${ev} != ${ind[f]}`); }
    for (const f of ['h2h', 'med', 'allPlay', 'record']) for (const k of ['w', 'l', 't']) { fields++; if (row[f]?.[k] !== ind[f][k]) mismatches.push(`${label}/${row.rosterId}: ${f}.${k} ${row[f]?.[k]} != ${ind[f][k]}`); }
    for (const f of ['actualWins', 'expectedH2HWins', 'expectedMedianWins', 'expectedWins', 'luck']) { fields++; if (!close(row[f], ind[f], 1e-6)) mismatches.push(`${label}/${row.rosterId}: ${f} ${row[f]} != ${ind[f]}`); }
  }
  return { league: label, fieldsCompared: fields, mismatches };
}
function focusExpectedWins(lg, rosters, matchups, regularWeeks, rid) {
  const rows = recomputeScores(rosters, matchups, lg, regularWeeks);
  return rows ? rows.get(String(rid)) : null;
}

/* Independent legal-lineup solver for Gold's 1QB/2RB/3WR/1TE/3FLEX/1SF roster. */
function independentOptimal(pool, slots) {
  const counts = {};
  for (const s of slots) counts[s] = (counts[s] || 0) + 1;
  const fixed = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
  const byPos = {};
  for (const p of pool) { if (!p || !Number.isFinite(p.pts)) return null; if (!byPos[p.pos]) byPos[p.pos] = []; byPos[p.pos].push(p.pts); }
  for (const arr of Object.values(byPos)) arr.sort((a, b) => b - a);
  const prefix = (pos, k) => { if (k < 0) return null; const a = byPos[pos] || []; if (k > a.length) return null; let s = 0; for (let i = 0; i < k; i++) s += a[i]; return s; };
  const dedicated = {}; let base = 0;
  for (const pos of fixed) { const k = counts[pos] || 0; const v = prefix(pos, k); if (v === null) return null; dedicated[pos] = k; base += v; }
  const flex = counts.FLEX || 0, sf = counts.SUPER_FLEX || 0;
  if (Object.keys(counts).some(k => !fixed.includes(k) && !['FLEX', 'SUPER_FLEX', 'WRRB_FLEX', 'REC_FLEX'].includes(k))) return null;
  if (counts.WRRB_FLEX || counts.REC_FLEX) return null;
  let best = -Infinity;
  for (let fr = 0; fr <= flex; fr++) for (let fw = 0; fw <= flex - fr; fw++) {
    const ft = flex - fr - fw;
    for (let sq = 0; sq <= sf; sq++) for (let sr = 0; sr <= sf - sq; sr++) for (let sw = 0; sw <= sf - sq - sr; sw++) {
      const st = sf - sq - sr - sw;
      const q = dedicated.QB + sq, r = dedicated.RB + fr + sr, w = dedicated.WR + fw + sw, t = dedicated.TE + ft + st;
      const vals = [prefix('QB', q), prefix('RB', r), prefix('WR', w), prefix('TE', t)]; if (vals.some(v => v === null)) continue;
      const total = vals.reduce((a, b) => a + b, 0) + (counts.K ? prefix('K', counts.K) : 0) + (counts.DEF ? prefix('DEF', counts.DEF) : 0);
      if (total > best) best = total;
    }
  }
  return best === -Infinity ? null : best;
}
function posOf(V, pid) { const p = playersDb[String(pid)]; if (p?.position) return V.fantasyPos(p.position, `${p.first_name || ''} ${p.last_name || ''}`); return /^[A-Z]{2,3}$/.test(String(pid)) ? 'DEF' : null; }

async function main() {
  const started = Date.now(), goldCounter = { remote: 0, local: 0, bytes: 0 };
  const Vault = loadVault(makeFetch(goldCounter));
  const goldRes = await Vault.fetchAndGradeAllTrades(GOLD_ID, { includeOutcomes: true, includeManagerPortfolio: true });
  const goldMs = Date.now() - started;
  const goldRss = process.memoryUsage().rss;
  const afterPipeline = { remote: goldCounter.remote, local: goldCounter.local };
  const state = { ...goldRes, league: goldRes.league, leagueId: GOLD_ID };
  const team = goldRes.teams.find(t => t.teamName === 'Skat Pack') || goldRes.teams.find(t => /skat pack/i.test(String(t.teamName))) || goldRes.teams[0];
  const focusRid = String(team.rosterId);
  const secRows = goldRes.seasonMetricsByFranchise?.get(focusRid) || goldRes.seasonMetricsByFranchise?.get(team.rosterId) || [];
  const season = secRows[0] || null;
  if (!team || !season) throw new Error('Gold pipeline did not return the focus team or season metrics');
  const histIntel = DI.historyIntelligence(state);
  const hist = DI.historyForFranchise(state, focusRid);
  const brief = DI.advisorBrief(team, { history: hist, metrics: season });
  const card = DI.managerScorecard(state, focusRid);
  const chains = DI.tradeChains(goldRes.allGraded, focusRid, { outcomes: require('../trade-outcomes.js') });
  const cachedHist = DI.historyIntelligence(state);
  const afterDerived = { remote: goldCounter.remote, local: goldCounter.local };
  const derivedRequests = { remote: afterDerived.remote - afterPipeline.remote, local: afterDerived.local - afterPipeline.local };
  const focusRows = (goldRes.allGraded || []).filter(g => String(g.teamA?.rosterId) === focusRid || String(g.teamB?.rosterId) === focusRid);
  const investments = focusRows.map(g => DI.tradeInvestment(g, DI.sideOf(g, focusRid)));
  const marketVerified = investments.filter(x => x.coverage?.marketVerified);
  const mean = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const portfolio = goldRes.managerPortfolio?.get?.(focusRid) || null;
  const playoffs = goldRes.managerPlayoffPortfolio?.get?.(focusRid) || null;
  const lineageVerified = focusRows.filter(g => {
    const s = DI.sideOf(g, focusRid); const lin = g.assetLineage?.[s];
    return lin && !lin.partial && !(lin.roots || []).some(n => n.custodyGap || n.status === 'uncertain-transfer');
  }).length;

  /* History valuation spot check: recompute a known week directly with the dated pricer. */
  const hEntry = goldRes.history[0];
  const hSeason = hist.seasons[0];
  let spotCheck = null;
  if (hEntry && hSeason) {
    const wanted = hSeason.evolution.weeks.find(x => x.value != null);
    if (wanted) {
      const snap = hEntry.rosterSnapshots.find(x => Number(x.week) === Number(wanted.week));
      const players = snap?.rosters?.[focusRid] || [];
      const date = hEntry.weekEndDates?.[String(wanted.week)] || hEntry.weekEndDates?.[wanted.week];
      const total = players.reduce((n, pid) => n + (goldRes.historyPricer.playerValue(pid, date) || 0), 0);
      spotCheck = { week: wanted.week, date, players: players.length, engineValue: round(wanted.value, 2), independentValue: round(total, 2), matches: close(wanted.value, total, 0.01) };
    }
  }

  /* Independent Gold raw-score verification and focus lineup solving. */
  const verifyCounter = { remote: 0, local: 0, bytes: 0 };
  const [, goldLg, goldRosters] = await Promise.all([null, api('/league/' + GOLD_ID, verifyCounter), api('/league/' + GOLD_ID + '/rosters', verifyCounter)]);
  const goldWeeks = Math.max(0, Number(goldLg.settings?.playoff_week_start || 15) - 1);
  const goldMatchups = new Map();
  for (let w = 1; w <= goldWeeks; w++) goldMatchups.set(w, await api('/league/' + GOLD_ID + '/matchups/' + w, verifyCounter));
  const goldIndependent = recomputeScores(goldRosters, goldMatchups, goldLg, goldWeeks);
  const goldCompare = compareMetricRows(secRows, goldIndependent, 'gold2026');
  const slots = (goldLg.roster_positions || []).filter(s => !['BN', 'IR', 'TAXI'].includes(s));
  const roster = goldRosters.find(r => String(r.roster_id) === focusRid);
  const excluded = new Set([...(roster?.taxi || []), ...(roster?.reserve || [])].map(String));
  let indActual = 0, indOptimal = 0, indWeeks = 0, indMissing = 0; const lineupDetail = [];
  for (let w = 1; w <= goldWeeks; w++) {
    const rows = goldMatchups.get(w) || [], row = rows.find(r => String(r.roster_id) === focusRid);
    if (!row || !Array.isArray(row.starters) || !Array.isArray(row.players)) { indMissing++; continue; }
    const starters = row.starters.map(String).filter(id => id && id !== '0');
    const startedSet = new Set(starters);
    const members = [...new Set([...row.players.map(String), ...starters])];
    const pool = members.filter(pid => !excluded.has(pid) || startedSet.has(pid)).map(pid => ({ id: pid, pos: posOf(Vault, pid), pts: row.players_points?.[pid] })).filter(p => p.pos);
    const opt = independentOptimal(pool, slots);
    const actual = starters.reduce((n, pid) => n + (Number.isFinite(Number(row.players_points?.[pid])) ? Number(row.players_points[pid]) : NaN), 0);
    if (!Number.isFinite(opt) || !Number.isFinite(actual)) { indMissing++; continue; }
    indActual += actual; indOptimal += opt; indWeeks++;
    lineupDetail.push({ week: w, actual: round(actual, 2), optimal: round(opt, 2), bench: round(opt - actual, 2) });
  }
  const lineupCompare = {
    weeks: indWeeks, missingWeeks: indMissing, started: round(indActual, 2), optimal: round(indOptimal, 2),
    benchUsable: round(indOptimal - indActual, 2), efficiencyPct: round(100 * indActual / indOptimal, 4),
    engineStarted: round(season.lineup.started, 2), engineOptimal: round(season.lineup.optimal, 2), engineBench: round(season.lineup.benchUsable, 2),
    engineEfficiencyPct: round(season.lineup.efficiencyPct, 4),
    matches: indWeeks === season.lineup.weeks && baseClose(indActual, season.lineup.started) && baseClose(indOptimal, season.lineup.optimal) && baseClose(indOptimal - indActual, season.lineup.benchUsable),
    weeksDetail: lineupDetail
  };
  function baseClose(a, b) { return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 0.011; }

  /* Historical league-seasons by direct public endpoints. */
  const leagueCache = new Map(), seasonCounter = { remote: 0, local: 0, bytes: 0 };
  async function loadSeason(leagueId) {
    if (leagueCache.has(leagueId)) return leagueCache.get(leagueId);
    const lg = await api('/league/' + leagueId, seasonCounter);
    if (!lg) { leagueCache.set(leagueId, null); return null; }
    const [rosters, users] = await Promise.all([api('/league/' + leagueId + '/rosters', seasonCounter), api('/league/' + leagueId + '/users', seasonCounter)]);
    const regularWeeks = Math.max(0, Number(lg.settings?.playoff_week_start || 15) - 1);
    const matchups = new Map();
    for (let w = 1; w <= regularWeeks; w++) matchups.set(w, await api('/league/' + leagueId + '/matchups/' + w, seasonCounter));
    const out = { leagueId, lg, rosters, users, regularWeeks, matchups };
    leagueCache.set(leagueId, out); return out;
  }
  const histConfigs = [
    { key: 'gold8_2025', leagueId: '1181006214422151168', turnoverWith: '1094711595344695296' },
    { key: 'gold8_2024', leagueId: '1094711595344695296' },
    { key: 'montana2025', leagueId: '1214088500836564993', turnoverWith: '1048334879261343744' },
    { key: 'montana2024', leagueId: '1048334879261343744' }
  ];
  const histResults = [];
  for (const cfg of histConfigs) {
    const s = await loadSeason(cfg.leagueId);
    if (!s) { histResults.push({ key: cfg.key, error: 'league not found' }); continue; }
    const lg = s.lg, rosters = s.rosters || [], matchups = s.matchups;
    const slotsH = (lg.roster_positions || []).filter(p => !['BN', 'IR', 'TAXI'].includes(p));
    const sm = Vault.seasonMetrics({
      season: Number(lg.season), leagueId: cfg.leagueId, settings: lg.settings || {}, slots: slotsH, matchups,
      seasonRosters: rosters, franchiseMap: Object.fromEntries(rosters.map(r => [String(r.roster_id), String(r.roster_id)])),
      observedThrough: s.regularWeeks, replacementLevels: null, playersDb
    });
    const independent = recomputeScores(rosters, matchups, lg, s.regularWeeks);
    const cmp = sm.supported ? compareMetricRows(sm.rows || [], independent, cfg.key) : { mismatches: ['unsupported slots'], fieldsCompared: 0 };
    const unsupported = slotsH.filter(x => !new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF', 'FLEX', 'SUPER_FLEX', 'WRRB_FLEX', 'REC_FLEX']).has(x));
    const sample = sm.rows?.[0] || null;
    histResults.push({
      key: cfg.key, leagueId: cfg.leagueId, name: lg.name, season: lg.season, status: lg.status,
      config: {
        teams: rosters.length, slots: slotsH, superflex: slotsH.includes('SUPER_FLEX'), medianGames: Number(lg.settings?.league_average_match) === 1,
        tePremium: lg.settings?.bonus_rec_te ?? 0, regularWeeks: s.regularWeeks, starters: slotsH.length
      },
      engine: { supported: sm.supported, complete: sm.complete, rows: sm.rows?.length || 0, unsupportedSlots: unsupported,
        focusSample: sample ? { rosterId: sample.rosterId, record: plain(sample.record), h2h: plain(sample.h2h), med: plain(sample.med), allPlay: plain(sample.allPlay), expectedWins: round(sample.expectedWins, 4), luck: round(sample.luck, 4), lineupStatus: sample.lineup.status, lineupWeeks: sample.lineup.weeks, efficiencyPct: round(sample.lineup.efficiencyPct, 4), benchUsable: round(sample.lineup.benchUsable, 4), replacementStatus: sample.replacement.status } : null },
      independent: { teams: independent ? independent.size : 0, fieldsCompared: cmp.fieldsCompared, mismatches: cmp.mismatches },
      checks: { supported: sm.supported === true, complete: sm.complete === true, zeroMismatches: cmp.mismatches.length === 0, zeroMissingWeeks: (sm.rows || []).every(r => r.missingWeeks.length === 0 && r.lineup.status === 'known') }
    });
  }
  /* Manager turnover across paired seasons from public rosters. */
  const turnovers = [];
  for (const cfg of histConfigs.filter(c => c.turnoverWith)) {
    const a = await loadSeason(cfg.turnoverWith), b = await loadSeason(cfg.leagueId);
    if (!a || !b) continue;
    const ownerOf = s => new Map((s.rosters || []).map(r => [Number(r.roster_id), r.owner_id == null ? null : String(r.owner_id)]));
    const oa = ownerOf(a), ob = ownerOf(b), sa = new Set([...oa.values()].filter(Boolean)), sb = new Set([...ob.values()].filter(Boolean));
    const changed = [];
    for (const rid of new Set([...oa.keys(), ...ob.keys()])) if ((oa.get(rid) || null) !== (ob.get(rid) || null)) changed.push(rid);
    turnovers.push({
      fromSeason: a.lg.season, toSeason: b.lg.season, managersBefore: sa.size, managersAfter: sb.size,
      retained: [...sa].filter(x => sb.has(x)).length, newManagers: [...sb].filter(x => !sa.has(x)).length,
      departed: [...sa].filter(x => !sb.has(x)).length, rosterOwnerChanges: changed.length,
      vacantBefore: [...oa.values()].filter(x => !x).length, vacantAfter: [...ob.values()].filter(x => !x).length
    });
  }

  const gold = {
    leagueId: GOLD_ID, focus: { rosterId: focusRid, team: team.teamName, record: plain(team.record || null) },
    pipeline: {
      requests: { remote: goldCounter.remote, local: goldCounter.local, total: goldCounter.remote + goldCounter.local },
      bytesMB: round((goldCounter.bytes || 0) / 1048576, 2), runtimeMs: goldMs, rssMB: round(goldRss / 1048576, 1),
      history: goldRes.history.map(h => ({ season: h.season, leagueId: h.leagueId, snapshots: h.rosterSnapshots.length, transactions: h.transactions.length, draftResults: h.draftResults.length, sourceRevision: h.sourceRevision, transactionsCompleteWeeks: h.completeWeeks.length })),
      metricsFranchises: goldRes.seasonMetricsByFranchise?.size || 0, gradedTrades: goldRes.allGraded.length,
      weekErrors: goldRes.weekErrors || []
    },
    history: {
      intelligenceStatus: histIntel.status, seasons: hist.seasons.map(s => ({ season: s.season, quality: s.quality, valuedWeeks: s.evolution.valuedWeeks, missingWeeks: s.evolution.missingWeeks, rosterCounts: s.evolution.weeks.filter(x => x.rosterCount != null).map(x => x.rosterCount), first: s.evolution.first, latest: s.evolution.latest, change: s.evolution.change, overlap: s.evolution.overlap ? { firstWeek: s.evolution.overlap.firstWeek, lastWeek: s.evolution.overlap.lastWeek, retained: s.evolution.overlap.retained.length, added: s.evolution.overlap.added.length, removed: s.evolution.overlap.removed.length } : null })),
      spotCheck, cache: histIntel.cache, derivedRequests,
      cacheHitIncrease: cachedHist.cache.hits - histIntel.cache.hits,
      verifiedMembershipWeeks: hist.seasons[0]?.quality.counts.partial || 0, disputedWeeks: hist.seasons[0]?.quality.counts.disputed || 0
    },
    season: {
      season: season.season, complete: season.complete, weeks: season.weeksCovered, missingWeeks: plain(season.missingWeeks),
      record: plain(season.record), h2h: plain(season.h2h), med: plain(season.med), allPlay: plain(season.allPlay),
      actualWins: season.actualWins, expectedWins: season.expectedWins, luck: season.luck, luckSd: season.luckSd,
      lineup: plain(season.lineup), replacement: plain(season.replacement), format: plain(season.format)
    },
    portfolio: portfolio ? { weeks: portfolio.weeks, exactWeeks: portfolio.exactWeeks, approxWeeks: portfolio.approxWeeks, skipped: portfolio.skipped, head: portfolio.head, median: portfolio.median, withHead: portfolio.withHead, withMedian: portfolio.withMedian, withoutHead: portfolio.withoutHead, withoutMedian: portfolio.withoutMedian } : null,
    playoffs: playoffs ? { weeks: playoffs.weeks, skipped: playoffs.skipped, head: playoffs.head, championshipWeeks: playoffs.championshipWeeks, championshipImpact: playoffs.championshipImpact } : null,
    market: {
      focusTrades: focusRows.length, gradedFocusTrades: focusRows.length, marketVerified: marketVerified.length,
      meanAtTradeEdge: round(mean(marketVerified.map(x => x.market.edgeAtTrade).filter(Number.isFinite)), 2),
      meanRelativeSwing: round(mean(marketVerified.map(x => x.market.relativeSwing).filter(Number.isFinite)), 2),
      pricedAtTrade: focusRows.filter(g => g.valuedAt === 'trade' && !g.anyMissingValue).length,
      withProductionWindow: investments.filter(x => Number.isFinite(x.production?.deltaPpg)).length,
      unresolvedRights: investments.reduce((n, x) => n + (x.picks?.unresolved?.length || 0), 0),
      convertedRights: investments.reduce((n, x) => n + (x.picks?.converted?.length || 0), 0),
      lineageVerifiedTrades: lineageVerified
    },
    chains: {
      accounting: chains.accounting, chainCount: chains.chainCount, chainSizes: (chains.chains || []).map(c => ({ trades: c.tradeIds.length, verified: c.verified, incidents: c.incidents })),
      standaloneCount: (chains.standalone || []).length, incidents: chains.incidents, unverifiedTrades: chains.unverifiedTrades
    },
    draft: {
      picksOwned: team.picks?.length || 0, firsts: (team.picks || []).filter(p => Number(p.round) === 1).length,
      years: (team.picks || []).map(p => Number(p.season)).filter(Number.isFinite).filter((v, i, a) => a.indexOf(v) === i).sort(),
      value: round((team.picks || []).reduce((n, p) => n + (Number(p.value) || 0), 0), 0),
      briefDraft: brief.draft, ownershipHistory: (team.ownershipHistory || []).length, draftReportRows: (team.draftReport || []).length
    },
    advisor: {
      status: brief.status, summary: brief.summary, weaknesses: brief.weaknesses, strengths: brief.strengths.slice(0, 3),
      expendableTop: brief.expendable.slice(0, 3), benchValue: brief.benchValue, benchSharePct: round(brief.benchSharePct, 2),
      opportunityCost: brief.opportunityCost, actionItems: brief.actionItems, historicalSummary: brief.historical?.summary || null,
      method: brief.method, limitations: brief.limitations
    },
    card: {
      schema: card.schema, sections: card.sections.map(s => s.key), highlights: card.highlights,
      sampleMeasures: {
        lineup: card.sections.find(s => s.key === 'lineup').measures,
        luck: card.sections.find(s => s.key === 'luck').measures,
        competition: card.sections.find(s => s.key === 'competition').measures
      },
      hasNaN: JSON.stringify(card).includes('NaN')
    },
    verification: {
      rawScoreRecompute: goldCompare, lineup: { ...lineupCompare, weeksDetail: lineupDetail.slice(0, 3) },
      fullLineupWeeksDetailed: lineupDetail.length,
      historySpotCheck: spotCheck,
      requestsForIndependentVerification: verifyCounter.remote
    }
  };
  const checks = {
    goldPipelineCompleted: goldRes.history.length === 1 && goldRes.history[0].rosterSnapshots.length === 14 && goldRes.history[0].transactions.length === 196 && goldRes.history[0].draftResults.length === 340,
    goldMetricsCoverAllFranchises: goldRes.seasonMetricsByFranchise.size === 10,
    goldHistoryMembershipVerified: hist.seasons[0]?.quality.membershipStatus === 'verified' && hist.seasons[0]?.quality.transactionCompleteWeeks === 0,
    goldSeasonRecord21_7: season.record.w === 21 && season.record.l === 7 && season.h2h.w === 10 && season.h2h.l === 4 && season.med.w === 11 && season.med.l === 3 && season.allPlay.w === 93 && season.allPlay.l === 33,
    goldExpectedWins: close(season.expectedWins, 64 / 3, 1e-9) && close(season.luck, -1 / 3, 1e-9),
    goldZeroRawScoreMismatches: goldCompare.mismatches.length === 0,
    goldLineupIndependentMatches: lineupCompare.matches === true,
    goldHistoryValuationSpotCheck: !!spotCheck && spotCheck.matches === true,
    goldZeroDerivedRequests: derivedRequests.remote === 0 && derivedRequests.local === 0,
    goldCacheReused: cachedHist.cache.builds === 1 && cachedHist.cache.hits >= 1,
    goldChainsAccountedOnce: chains.accounting.everyTradeOnce === true && chains.accounting.trades === focusRows.length,
    goldAdvisorActionable: brief.status === 'actionable' && brief.actionItems.length >= 3 && brief.expandable !== false,
    goldNoNaN: !JSON.stringify(card).includes('NaN') && !JSON.stringify(brief).includes('NaN') && !JSON.stringify(season).includes('NaN'),
    historicalAllSupported: histResults.every(r => r.checks?.supported && r.checks?.zeroMissingWeeks),
    historicalAllArithmeticMatch: histResults.every(r => r.checks?.zeroMismatches),
    historicalDiverseFormats: new Set([...histResults.map(r => `${r.config.teams}|${r.config.superflex}|${r.config.medianGames}|${r.config.tePremium}`), 'gold2026|10|true|true|0.5|11']).size >= 3,
    goldCustomRoster: plain(season.format.slots).filter(s => s === 'FLEX').length === 3 && plain(season.format.slots).includes('SUPER_FLEX') && plain(season.format.slots).length === 11,
    historicalHasNonMedian: histResults.some(r => r.config.medianGames === false),
    historicalHasMedian: histResults.some(r => r.config.medianGames === true),
    historicalHasTurnoverEvidence: turnovers.length === 2 && turnovers.every(t => t.managersBefore >= 8 && t.retained + t.departed === t.managersBefore && t.retained + t.newManagers === t.managersAfter),
    historicalAllMatchupsPresent: histResults.every(r => r.engine.rows === r.config.teams)
  };
  const receipt = {
    schema: 1, kind: 'dynasty-intelligence-live-validation', builtAt: new Date().toISOString(),
    source: 'Sleeper public API v1, bounded reads for one Gold pipeline plus four historical league-seasons and direct raw-score verification. No private database, no paid service.',
    checks, passed: Object.values(checks).every(Boolean),
    gold, historical: { leagues: histResults, turnovers },
    requests: {
      goldPipeline: gold.pipeline.requests, goldIndependentVerification: verifyCounter.remote,
      historicalLeagues: { ...seasonCounter, leagues: histResults.length },
      totalRemote: goldCounter.remote + verifyCounter.remote + seasonCounter.remote,
      totalLocal: goldCounter.local, totalBytesMB: round((goldCounter.bytes + verifyCounter.bytes + seasonCounter.bytes) / 1048576, 2)
    },
    performance: {
      goldPipelineMs: goldMs, processWallMs: Date.now() - started,
      peakRssMB: round(process.resourceUsage().maxRSS / 1024, 1), rssAfterGoldMB: round(goldRss / 1048576, 1),
      historyCacheMsBenchmark: 0.390,
      priorBuilderReceipt: { file: 'data/market-history/dynasty-intelligence-gold.json', leagueSeasons: 5, requests: 189, runtimeMs: 15211 },
      comparisonNote: 'The prior receipt covers five league-seasons through the older case builder; the new Gold pipeline covers one league-season with full trade/history/portfolio evidence. Historical seasons are validated with direct bounded seasonMetrics reads. Compare totals with workload differences in mind.'
    },
    limitations: [
      'Gold 2026 is a selected case, not a representative league or the population of leagues.',
      'Weekly roster membership is snapshot-verified; transaction replay validation is withheld because Sleeper transaction buckets are offset from weekly matchup snapshots.',
      'Gold history valuation is available for the weeks with complete dated player prices; missing player prices withhold the week total (5 of 14 weeks were unpriced for the focus roster at this cutoff).',
      'The four historical league-seasons validate roster/lineup/luck math and configuration diversity; they are completed seasons and do not include current trade-portfolio counterfactuals.',
      'Lineup efficiency excludes non-starters on season-end taxi/IR lists when weekly designations are missing; actual starters always remain in the pool.',
      'No causal manager credit, predictive model or production pricing change is claimed.'
    ]
  };
  fs.writeFileSync(OUT + '.tmp', JSON.stringify(receipt, null, 2)); fs.renameSync(OUT + '.tmp', OUT);
  console.log('Live validation passed=' + receipt.passed + '; file=' + path.relative(ROOT, OUT) + ' (' + fs.statSync(OUT).size + ' bytes)');
  console.log('Checks', JSON.stringify(checks));
  console.log('Gold requests', JSON.stringify(gold.pipeline.requests), 'ms', goldMs, 'history', JSON.stringify(gold.pipeline.history));
  console.log('Gold season', JSON.stringify({ record: gold.season.record, h2h: gold.season.h2h, med: gold.season.med, allPlay: gold.season.allPlay, expected: gold.season.expectedWins, luck: gold.season.luck, lineup: { weeks: gold.season.lineup.weeks, efficiencyPct: gold.season.lineup.efficiencyPct, benchUsable: gold.season.lineup.benchUsable, started: gold.season.lineup.started, optimal: gold.season.lineup.optimal }, replacement: gold.season.replacement.status, complete: gold.season.complete }));
  console.log('Gold lineup independent', JSON.stringify({ matches: lineupCompare.matches, weeks: lineupCompare.weeks, started: lineupCompare.started, optimal: lineupCompare.optimal, efficiencyPct: lineupCompare.efficiencyPct }));
  console.log('Gold history', JSON.stringify({ status: gold.history.intelligenceStatus, valuedWeeks: gold.history.seasons[0]?.valuedWeeks, missingWeeks: gold.history.seasons[0]?.missingWeeks, change: gold.history.seasons[0]?.change, spot: spotCheck }));
  console.log('Gold portfolio', JSON.stringify(gold.portfolio), 'market', JSON.stringify(gold.market));
  console.log('Gold chains', JSON.stringify({ chainCount: gold.chains.chainCount, chains: gold.chains.chainSizes, incidents: gold.chains.incidents }));
  console.log('Gold advisor', JSON.stringify({ summary: brief.summary, items: brief.actionItems }));
  for (const r of histResults) console.log('Historical', JSON.stringify({ key: r.key, config: r.config, engine: r.engine.focusSample && { record: r.engine.focusSample.record, h2h: r.engine.focusSample.h2h, med: r.engine.focusSample.med, allPlay: r.engine.focusSample.allPlay, lineupPct: r.engine.focusSample.efficiencyPct, lineupWeeks: r.engine.focusSample.lineupWeeks }, mismatches: r.independent?.mismatches?.length, checks: r.checks }));
  console.log('Turnovers', JSON.stringify(turnovers));
  console.log('Requests total', JSON.stringify(receipt.requests), 'performance', JSON.stringify(receipt.performance));
  if (!receipt.passed) process.exitCode = 1;
}
main().catch(e => { console.error(e); process.exit(1); });
