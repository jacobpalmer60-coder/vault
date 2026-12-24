#!/usr/bin/env node
'use strict';
/* Bounded real-league case builder for Dynasty Intelligence 3.0.
   Reads public Sleeper endpoints for one reference league and selected diverse
   leagues; writes aggregate receipts only. No private data, no bulk crawl. */
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '../..');
const BASE = 'https://api.sleeper.app/v1';
const OUT = path.join(ROOT, 'data/market-history/dynasty-intelligence-gold.json');
const players = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sleeper-players.json'), 'utf8'));
const { loadVault } = require('../lib-market.js');
const Vault = loadVault();
const round = (x, d = 2) => Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const iso = ms => Number.isFinite(Number(ms)) ? new Date(Number(ms)).toISOString() : null;
let requests = 0, failures = [];
async function get(endpoint) {
  requests++;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(BASE + endpoint, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'vault-dynasty-intelligence-case/1.0' } });
      if (res.status === 404) return null;
      if (!res.ok) throw Error('HTTP ' + res.status);
      return await res.json();
    } catch (e) {
      if (attempt === 2) { failures.push({ endpoint, error: String(e.message || e) }); throw e; }
      await new Promise(r => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}
const playerName = id => {
  const p = players[String(id)];
  if (!p) return 'Player ' + id;
  return [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Player ' + id;
};
const median = xs => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return null; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

async function buildSeason(cfg) {
  const lg = await get('/league/' + cfg.leagueId);
  if (!lg) { failures.push({ endpoint: '/league/' + cfg.leagueId, error: 'not found' }); return null; }
  const [rosters, users, tradedPicks, bracket] = await Promise.all([
    get('/league/' + cfg.leagueId + '/rosters'),
    get('/league/' + cfg.leagueId + '/users'),
    cfg.fetchPicks ? get('/league/' + cfg.leagueId + '/traded_picks') : Promise.resolve([])
  ]);
  const bracketData = await get('/league/' + cfg.leagueId + '/winners_bracket');
  const userMap = new Map((users || []).map(u => [String(u.user_id), u]));
  const rosterLabel = new Map(), ownerByRoster = new Map();
  for (const r of rosters || []) {
    const rid = Number(r.roster_id), uid = r.owner_id == null ? null : String(r.owner_id), u = uid ? userMap.get(uid) : null;
    const label = u ? (u.metadata?.team_name || u.display_name || ('Roster ' + rid)) : ('Vacant roster ' + rid);
    rosterLabel.set(rid, label); ownerByRoster.set(rid, uid);
  }
  const teamCount = rosters?.length || lg.total_rosters || 0;
  const regularWeeks = Math.max(0, Number(lg.settings?.playoff_week_start || 15) - 1);
  const leg = Math.min(18, Math.max(regularWeeks, Number(lg.settings?.leg || 17)));
  const weekNums = Array.from({ length: leg }, (_, i) => i + 1);
  const matchups = {}, transactionWeeks = {}, missingTxWeeks = [], missingMatchupWeeks = [];
  for (const w of weekNums) {
    const m = await get('/league/' + cfg.leagueId + '/matchups/' + w);
    if (Array.isArray(m)) matchups[w] = m; else missingMatchupWeeks.push(w);
    const tx = await get('/league/' + cfg.leagueId + '/transactions/' + w);
    if (Array.isArray(tx)) transactionWeeks[w] = tx; else missingTxWeeks.push(w);
  }
  const settings = lg.settings || {}, scoring = lg.scoring_settings || {};
  const starterPositions = (lg.roster_positions || []).filter(p => p !== 'BN' && p !== 'IR' && p !== 'TAXI');
  const rosterPositions = (lg.roster_positions || []).reduce((acc, p) => { acc[p] = (acc[p] || 0) + 1; return acc; }, {});
  const medianGames = !!(Number(settings.league_average_match) === 1 || settings.league_average_match === true);
  const teamWeekly = {};
  const tradeRows = [], txCounts = { all: 0, completeTrades: 0, pendingTrades: 0, failedTrades: 0, waiver: 0, freeAgent: 0, commissioner: 0 }, seenTx = new Set(), duplicateTx = [], tradeIds = new Set();
  const addRecords = {};
  const completedWeeks = [];
  const playerWeek = {}; // week -> { rosterId -> { points, starters, playersPoints } }
  for (const w of weekNums) {
    const rows = matchups[w] || [];
    for (const r of rows) {
      playerWeek[w] = playerWeek[w] || {};
      playerWeek[w][Number(r.roster_id)] = { points: Number(r.points), starters: r.starters || [], playersPoints: r.players_points || {} };
    }
    const weekComplete = rows.length > 0 && rows.every(r => Number.isFinite(Number(r.points))) && rows.some(r => Number(r.points) > 0);
    if (w <= regularWeeks && weekComplete) completedWeeks.push(w);
    if (w <= regularWeeks && weekComplete) {
      for (const r of rows) {
        const rid = Number(r.roster_id);
        teamWeekly[rid] = (teamWeekly[rid] || 0) + Number(r.points || 0);
      }
    }
    for (const tx of transactionWeeks[w] || []) {
      txCounts.all++;
      const id = String(tx.transaction_id || '');
      if (id && seenTx.has(id)) { duplicateTx.push(id); continue; }
      if (id) seenTx.add(id);
      const type = tx.type || 'unknown', status = tx.status || 'unknown';
      if (type === 'trade') {
        if (status === 'complete') txCounts.completeTrades++; else if (status === 'failed') txCounts.failedTrades++; else txCounts.pendingTrades++;
      } else if (type === 'waiver') txCounts.waiver++;
      else if (type === 'free_agent') txCounts.freeAgent++;
      else if (type === 'commissioner') txCounts.commissioner++;
      if (type === 'trade' && status === 'complete') {
        const tradeId = id;
        tradeIds.add(tradeId);
        const sides = {};
        for (const ridRaw of tx.roster_ids || []) {
          const rid = Number(ridRaw);
          sides[rid] = { rosterId: rid, team: rosterLabel.get(rid) || ('Roster ' + rid), received: [], sent: [], picksReceived: [], picksSent: [] };
        }
        for (const [pid, ridRaw] of Object.entries(tx.adds || {})) {
          const rid = Number(ridRaw);
          if (sides[rid]) sides[rid].received.push({ type: 'player', name: playerName(pid), id: String(pid) });
          addRecords[pid] = (addRecords[pid] || 0) + 1;
        }
        for (const [pid, ridRaw] of Object.entries(tx.drops || {})) {
          const rid = Number(ridRaw);
          if (sides[rid]) sides[rid].sent.push({ type: 'player', name: playerName(pid), id: String(pid) });
        }
        for (const p of tx.draft_picks || []) {
          const owner = Number(p.owner_id), prev = Number(p.previous_owner_id), orig = Number(p.roster_id || p.original_roster_id);
          const pick = { type: 'pick', season: Number(p.season), round: Number(p.round), originalTeam: rosterLabel.get(orig) || ('Roster ' + orig) };
          if (sides[owner]) sides[owner].picksReceived.push(pick);
          if (sides[prev]) sides[prev].picksSent.push(pick);
        }
        const sideList = Object.values(sides).map(s => ({ ...s, mixed: (s.received.length + s.picksReceived.length + s.sent.length + s.picksSent.length) > 0 && ((s.received.some(x => x.type === 'player') || s.sent.some(x => x.type === 'player')) && (s.picksReceived.length + s.picksSent.length > 0)) }));
        const mixed = sideList.some(s => s.picksReceived.length || s.picksSent.length) && sideList.some(s => s.received.length || s.sent.length);
        tradeRows.push({ transactionId: tradeId, week: w, created: iso(tx.created), status, rosterIds: (tx.roster_ids || []).map(Number), mixed, sides: sideList });
      }
    }
  }
  const tradeCount = tradeIds.size;
  const mixedTradeCount = tradeRows.filter(t => t.mixed).length;
  const pickTradeCount = tradeRows.filter(t => t.sides.some(s => s.picksReceived.length || s.picksSent.length)).length;
  /* Standings, H2H, median games and points read the existing verified Vault engine.
     Combined minus H2H isolates the median game record without a parallel replay. */
  const ids = (rosters || []).map(r => String(r.roster_id));
  const matchMap = new Map(weekNums.map(w => [w, matchups[w]]));
  const combinedRows = completedWeeks.length && completedWeeks.length === regularWeeks ? Vault.historicalStandings(ids, matchMap, regularWeeks, standardsBase(settings, medianGames)) : null;
  function standardsBase(s, median) { return { ...s, playoff_teams: Number(s.playoff_teams), playoff_week_start: Number(s.playoff_week_start || 15), start_week: Number(s.start_week ?? 1), league_average_match: median ? 1 : 0 }; }
  const h2hRows = completedWeeks.length && completedWeeks.length === regularWeeks ? Vault.historicalStandings(ids, matchMap, regularWeeks, standardsBase(settings, false)) : null;
  if (!combinedRows || !h2hRows) failures.push({ endpoint: '/league/' + cfg.leagueId + '/standings', error: 'Vault.historicalStandings unavailable or incomplete regular weeks' });
  const recOf = (rows, rid) => { const r = rows?.get(String(rid)); return r ? { w: r.wins, l: r.losses, t: r.ties } : null; };
  const standings = (rosters || []).map(r => {
    const rid = Number(r.roster_id), s = r.settings || {};
    const h = recOf(h2hRows, rid) || { w: 0, l: 0, t: 0 };
    const cRows = combinedRows?.get(String(rid));
    const c = cRows ? { w: cRows.wins, l: cRows.losses, t: cRows.ties } : null;
    const m = c ? { w: c.w - h.w, l: c.l - h.l, t: c.t - h.t } : null;
    const recorded = { wins: Number(s.wins || 0), losses: Number(s.losses || 0), ties: Number(s.ties || 0) };
    const rosterPoints = Number(s.fpts || r.fpts || 0) + Number(s.fpts_decimal ?? r.fpts_decimal ?? 0) / 100;
    const enginePoints = cRows ? round(cRows.points, 2) : null;
    return {
      rosterId: rid, team: rosterLabel.get(rid) || ('Roster ' + rid), ownerRecorded: ownerByRoster.get(rid) != null,
      wins: recorded.wins, losses: recorded.losses, ties: recorded.ties,
      computedRecord: c ? { h2h: h, median: medianGames ? m : null, combined: c } : null,
      recordMatchesSettings: !!c && recorded.wins === c.w && recorded.losses === c.l && recorded.ties === c.t,
      regularPoints: enginePoints, rosterPoints: round(rosterPoints, 2), pointsMatch: enginePoints != null && Math.abs(enginePoints - rosterPoints) <= 0.06,
      engineRank: cRows?.rank ?? null,
      rosterSize: (r.players || []).length, coOwners: (r.co_owners || []).length
    };
  }).sort((a, b) => (b.wins - a.wins) || ((b.regularPoints ?? -Infinity) - (a.regularPoints ?? -Infinity)));
  standings.forEach((s, i) => { s.regularRank = i + 1; });
  const h2hByRid = Object.fromEntries((rosters || []).map(r => { const rid = Number(r.roster_id); return [rid, recOf(h2hRows, rid) || { w: 0, l: 0, t: 0 }]; }));
  const combinedByRid = Object.fromEntries((rosters || []).map(r => { const rid = Number(r.roster_id); return [rid, recOf(combinedRows, rid)]; }));
  let champion = null, runnerUp = null, titleVerified = false;
  for (const b of bracketData || []) {
    if (Number(b.p) === 1 && b.w != null) { champion = rosterLabel.get(Number(b.w)) || ('Roster ' + b.w); runnerUp = b.l != null ? (rosterLabel.get(Number(b.l)) || ('Roster ' + b.l)) : null; titleVerified = true; }
  }
  const userDisplayCount = (users || []).length;
  let focus = null;
  if (cfg.focusTeam) {
    const target = standings.find(s => s.team === cfg.focusTeam) || standings.find(s => String(s.team).toLowerCase().includes(cfg.focusTeam.toLowerCase()));
    if (target) {
      const rid = target.rosterId;
      const focusTrades = tradeRows.filter(t => t.rosterIds.includes(rid));
      const h = h2hByRid[rid] || { w: 0, l: 0, t: 0 }, comb = combinedByRid[rid];
      const m = comb ? { w: comb.w - h.w, l: comb.l - h.l, t: comb.t - h.t } : { w: 0, l: 0, t: 0 };
      focus = {
        rosterId: rid, team: target.team, h2h: h, median: m, regularWeeks: completedWeeks.length,
        combinedRecord: comb ? { wins: comb.w, losses: comb.l, ties: comb.t } : { wins: h.w, losses: h.l, ties: h.t },
        regularPoints: target.regularPoints, regularRank: target.regularRank, tradesCount: focusTrades.length,
        tradeIds: focusTrades.map(t => t.transactionId), mixedTrades: focusTrades.filter(t => t.mixed).length,
        tradesByWeek: [...new Set(focusTrades.map(t => t.week))].sort((a, b) => a - b),
        draftRightsNote: 'Future picks remain unresolved rights until a verified draft conversion. No realized player production is assigned to unresolved picks.'
      };
    }
  }
  let tradedPickSummary = null, benchmark = null;
  if (cfg.fetchPicks) {
    const team = rid => rosterLabel.get(Number(rid)) || ('Roster ' + rid);
    tradedPickSummary = {
      rows: (tradedPicks || []).length,
      acquiredByFocus: [], soldByFocus: [],
      rights: (tradedPicks || []).map(p => ({ season: Number(p.season), round: Number(p.round), originalTeam: team(p.roster_id), owner: team(p.owner_id), previousOwner: team(p.previous_owner_id) }))
    };
    if (focus) {
      tradedPickSummary.acquiredByFocus = tradedPickSummary.rights.filter(p => p.owner === focus.team);
      tradedPickSummary.soldByFocus = tradedPickSummary.rights.filter(p => p.previousOwner === focus.team && p.owner !== focus.team);
    }
  }
  if (cfg.benchmarkTradeId) {
    const tr = tradeRows.find(t => t.transactionId === cfg.benchmarkTradeId);
    if (tr) {
      const w14 = playerWeek[14] || {};
      const ids = { charbonnet: '9753', rice: '10229', gainwell: '7567' };
      const tradeTeams = tr.rosterIds;
      const unit = (week, rid, pid) => {
        const row = playerWeek[week]?.[rid]; if (!row) return null;
        const points = row.playersPoints?.[pid];
        return { rosterId: rid, team: rosterLabel.get(rid), player: playerName(pid), points: Number.isFinite(Number(points)) ? round(Number(points), 2) : null, started: (row.starters || []).map(String).includes(String(pid)), week };
      };
      const w14Points = Object.values(w14).map(x => x.points).filter(Number.isFinite);
      const w14Median = median(w14Points);
      const mainRow = w14[focus.rosterId];
      const oppRow = (matchups[14] || []).find(x => Number(x.roster_id) !== focus.rosterId && mainRow && Number(x.matchup_id) === Number((matchups[14] || []).find(y => Number(y.roster_id) === focus.rosterId)?.matchup_id));
      const bench = {
        transaction: tr,
        mixedWeek: 13,
        mixedWeekNote: 'Week 13 is the transaction week; Sleeper credits mixed-week points outside a clean post-trade window. It is shown, not added to the full-week post-trade impact.',
        week13Points: { charbonnet: unit(13, focus.rosterId, ids.charbonnet), rice: unit(13, tradeTeams.find(id => id !== focus.rosterId), ids.rice), gainwell: unit(13, tradeTeams.find(id => id !== focus.rosterId), ids.gainwell) },
        week14: {
          focusTeam: focus.team, focusPoints: mainRow ? round(mainRow.points, 2) : null, opponentPoints: oppRow ? round(Number(oppRow.points), 2) : null,
          leagueMedian: round(w14Median, 2), focusAboveMedian: mainRow ? mainRow.points > w14Median : null,
          charbonnetForFocus: unit(14, focus.rosterId, ids.charbonnet),
          riceForCounterparty: unit(14, tradeTeams.find(id => id !== focus.rosterId), ids.rice),
          gainwellForCounterparty: unit(14, tradeTeams.find(id => id !== focus.rosterId), ids.gainwell)
        },
        unresolvedPicks: {
          acquiredByFocus: tradedPickSummary ? tradedPickSummary.acquiredByFocus.filter(p => (p.season === 2027 && p.round === 3) || (p.season === 2028 && p.round === 2)) : [],
          receivedInThisTrade: tr.sides.flatMap(s => s.picksReceived.map(p => ({ owner: s.team, ...p }))),
          note: 'Pick rights are unresolved future assets. They receive no realized production, no lineup points and no title credit at this cutoff.'
        }
      };
      benchmark = bench;
    } else failures.push({ endpoint: 'benchmark trade ' + cfg.benchmarkTradeId, error: 'not found in completed trades' });
  }
  const wantsDetailed = !!cfg.detailed;
  const output = {
    key: cfg.key, leagueId: cfg.leagueId, name: lg.name, season: lg.season, status: lg.status, priorLeagueId: lg.previous_league_id || null,
    config: {
      teams: teamCount, superflexSlots: (lg.roster_positions || []).filter(p => p === 'SUPER_FLEX').length,
      starters: starterPositions.length, rosterPositions, ppr: scoring.rec ?? null, tePremium: scoring.bonus_rec_te ?? 0,
      medianGames, passTd: scoring.pass_td ?? null, passInt: scoring.pass_int ?? null,
      playoffWeekStart: Number(settings.playoff_week_start || 15), leg, regularWeeks, draftRounds: Number(settings.draft_rounds || 0)
    },
    managers: {
      usersReturned: userDisplayCount, rostersWithOwner: (rosters || []).filter(r => r.owner_id != null).length,
      vacantRosters: (rosters || []).filter(r => r.owner_id == null).map(r => ({ rosterId: Number(r.roster_id), team: rosterLabel.get(Number(r.roster_id)) })),
      coOwnerRosters: (rosters || []).filter(r => (r.co_owners || []).length).length
    },
    requestsWeeks: { transactionWeeksFetched: leg, missingTransactionWeeks: missingTxWeeks, missingMatchupWeeks },
    transactions: { ...txCounts, tradeCount, mixedTradeCount, pickTradeCount, duplicateIds: duplicateTx, tradeWeeks: [...new Set(tradeRows.map(t => t.week))].sort((a, b) => a - b) },
    standings,
    title: { champion, runnerUp, verified: titleVerified, bracketSize: (bracketData || []).length },
    checks: {
      completedRegularWeeks: completedWeeks.length,
      allRegularWeeksComplete: completedWeeks.length === regularWeeks,
      recordMismatches: standings.filter(s => !s.recordMatchesSettings).map(s => s.rosterId),
      pointsMismatches: standings.filter(s => !s.pointsMatch).map(s => s.rosterId),
      duplicateTransactions: duplicateTx.length,
      weeklyMedianRounding: 'League median is the average of the two middle scores when team count is even; odd team counts use the middle score.',
      arithmeticMethod: 'Vault.historicalStandings replay on completed regular weeks: combined and H2H-only calls; median game record is combined minus H2H. Total is not an official Sleeper field.'
    },
    focus: focus,
    tradedPicks: tradedPickSummary ? { rows: tradedPickSummary.rows, acquiredByFocus: tradedPickSummary.acquiredByFocus, soldByFocus: tradedPickSummary.soldByFocus } : null,
    tradesDetailed: wantsDetailed ? tradeRows.slice().sort((a, b) => Date.parse(a.created) - Date.parse(b.created)) : undefined,
    benchmark
  };
  output._owners = Object.fromEntries([...ownerByRoster.entries()].map(([rid, uid]) => [String(rid), uid]));
  output._teamLabels = Object.fromEntries([...rosterLabel.entries()].map(([rid, label]) => [String(rid), label]));
  return output;
}

function turnover(before, after) {
  const ownersOf = x => new Map(Object.entries(x._owners || {}).map(([rid, uid]) => [Number(rid), uid]));
  const a = ownersOf(before), b = ownersOf(after);
  const setA = new Set([...a.values()].filter(Boolean)), setB = new Set([...b.values()].filter(Boolean));
  const retained = [...setA].filter(x => setB.has(x));
  const rosterIds = new Set([...a.keys(), ...b.keys()]);
  const changed = [];
  for (const rid of rosterIds) if ((a.get(rid) || null) !== (b.get(rid) || null)) changed.push({ rosterId: rid, teamBefore: before._teamLabels[String(rid)] || null, teamAfter: after._teamLabels[String(rid)] || null, beforeVacant: !a.get(rid), afterVacant: !b.get(rid) });
  return {
    from: before.season, to: after.season,
    managersBefore: setA.size, managersAfter: setB.size, retainedManagers: retained.length,
    newManagers: [...setB].filter(x => !setA.has(x)).length, departedManagers: [...setA].filter(x => !setB.has(x)).length,
    rosterOwnerChanges: changed
  };
}

(async () => {
  const started = Date.now();
  const configs = [
    { key: 'gold2026', leagueId: '1313454100225990656', focusTeam: 'Skat Pack', detailed: true, fetchPicks: true, benchmarkTradeId: '1435045049179045888' },
    { key: 'gold8_2025', leagueId: '1181006214422151168' },
    { key: 'gold8_2024', leagueId: '1094711595344695296' },
    { key: 'montana2025', leagueId: '1214088500836564993' },
    { key: 'montana2024', leagueId: '1048334879261343744' }
  ];
  const seasons = [];
  for (const cfg of configs) {
    const s = await buildSeason(cfg);
    if (s) seasons.push(s);
  }
  const find = key => seasons.find(s => s.key === key);
  const chains = [];
  if (find('gold8_2024') && find('gold8_2025')) chains.push(turnover(find('gold8_2024'), find('gold8_2025')));
  if (find('montana2024') && find('montana2025')) chains.push(turnover(find('montana2024'), find('montana2025')));
  const clean = seasons.map(s => { const { _owners, _teamLabels, ...rest } = s; return rest; });
  const focus = clean.find(s => s.key === 'gold2026')?.focus || null;
  const checks = {
    requestedLeagues: configs.length, returnedLeagues: clean.length,
    completedSeasons: clean.filter(s => s.status === 'complete').length,
    leagueSizes: [...new Set(clean.map(s => s.config.teams))].sort((a, b) => a - b),
    oneQbLeagues: clean.filter(s => s.config.superflexSlots === 0).length,
    superflexLeagues: clean.filter(s => s.config.superflexSlots > 0).length,
    medianLeagues: clean.filter(s => s.config.medianGames).length,
    nonMedianLeagues: clean.filter(s => !s.config.medianGames).length,
    tePremiumLevels: [...new Set(clean.map(s => s.config.tePremium))],
    missingTransactionWeeksTotal: clean.reduce((n, s) => n + s.requestsWeeks.missingTransactionWeeks.length, 0),
    recordMismatchTotal: clean.reduce((n, s) => n + s.checks.recordMismatches.length, 0),
    pointsMismatchTotal: clean.reduce((n, s) => n + s.checks.pointsMismatches.length, 0),
    duplicateTransactionIds: clean.reduce((n, s) => n + s.transactions.duplicateIds.length, 0),
    focusRecord: focus ? focus.combinedRecord : null,
    focusRecordReproduces21_7: focus ? focus.combinedRecord.wins === 21 && focus.combinedRecord.losses === 7 && focus.combinedRecord.ties === 0 : false,
    allRegularWeeksComplete: clean.every(s => s.checks.allRegularWeeksComplete),
    turnoverChains: chains.length
  };
  const output = {
    schema: 1, kind: 'dynasty-intelligence-real-league-case', builtAt: new Date().toISOString(), cutoff: new Date().toISOString(),
    source: 'Sleeper public API v1 (bounded single-season reads for five selected league-seasons). No private DB, no paid service, no raw archive crawl.',
    runtimeMs: Date.now() - started, requests, fetchFailures: failures,
    methodology: {
      rosterTimeline: 'Current roster snapshot plus transaction adds/drops as reported by Sleeper. A weekly event replay is supplied by dynasty-intelligence.js reconstructTimeline when matchups and transactions are passed; this receipt keeps per-season aggregate membership and trade sides to stay compact.',
      records: 'Vault.historicalStandings replay on completed regular-season weeks: combined and H2H-only calls; median game record is combined minus H2H.',
      picks: 'Traded-pick ownership rows reflect current Sleeper custody. Future drafted players are unknown; no future production or title credit is assigned.',
      market: 'The Rice/Gainwell/Charbonnet benchmark uses dated historical books through scripts/check-gold-benchmark-timing.js; this receipt records the API trade, resolved lineup points, and unresolved picks.',
      limitations: ['Selected leagues are case studies, not a representative sample.', 'Current roster snapshots cannot reconstruct mid-season rosters without additional daily snapshots; transaction sides and known weeks provide partial history.', 'Sleeper may return multiple drafts or mocks; no draft conversion is claimed here.', 'Gross lineup points are not causal win attribution.']
    },
    checks, chains, seasons: clean
  };
  fs.writeFileSync(OUT + '.tmp', JSON.stringify(output)); fs.renameSync(OUT + '.tmp', OUT);
  console.log('Real-league case: ' + clean.length + '/' + configs.length + ' league-seasons, ' + requests + ' requests, ' + output.runtimeMs + 'ms, ' + fs.statSync(OUT).size + ' bytes, failures ' + failures.length + '.');
  console.log('Checks ' + JSON.stringify(checks));
  for (const s of clean) console.log(' ' + s.key + ': ' + s.config.teams + ' teams, ' + (s.config.superflexSlots ? 'SF' : '1QB') + ', ' + s.config.starters + ' starters, TE+' + s.config.tePremium + ', median=' + s.config.medianGames + ', trades=' + s.transactions.tradeCount + ' (mixed ' + s.transactions.mixedTradeCount + '), champion=' + (s.title.champion || (s.title.verified ? 'unknown' : 'unresolved')) + ', record mismatches=' + s.checks.recordMismatches.length);
  if (failures.length) { console.log('Failures:'); for (const f of failures.slice(0, 10)) console.log(' - ' + f.endpoint + ': ' + f.error); }
  if (failures.length || checks.missingTransactionWeeksTotal || checks.recordMismatchTotal || checks.pointsMismatchTotal) process.exitCode = 1;
})().catch(e => { console.error(e); process.exit(1); });
