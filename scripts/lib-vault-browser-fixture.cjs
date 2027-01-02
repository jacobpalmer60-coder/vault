'use strict';
/* Deterministic populated 10-team Superflex Sleeper fixture for browser tests.
   Built only from checked-in KTC/player/projection data; no external network.
   Shared by browser acceptance tests that need a complete-evidence league. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

function buildFixture() {
  const sleeper = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'sleeper-players.json'), 'utf8'));
  const ktc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ktc-values.json'), 'utf8'));
  const projections = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'projections.json'), 'utf8'));
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const byName = new Map();
  for (const [id, p] of Object.entries(sleeper)) {
    if (!['QB', 'RB', 'WR', 'TE'].includes(p.position)) continue;
    const key = norm((p.first_name || '') + (p.last_name || ''));
    if (key && !byName.has(key)) byName.set(key, { id, p });
  }
  const pools = { QB: [], RB: [], WR: [], TE: [] };
  for (const k of Object.values(ktc.players || {})) {
    const hit = byName.get(norm(k.name));
    if (!hit || hit.p.position !== k.pos) continue;
    pools[k.pos].push({ id: hit.id, name: k.name, pos: k.pos, team: hit.p.team || k.team || 'FA', age: hit.p.age || k.age || 25, value: k.sf ?? k.oneQB ?? 0, ppg: null });
  }
  for (const pos of Object.keys(pools)) {
    pools[pos].sort((a, b) => b.value - a.value);
    const seen = new Set();
    pools[pos] = pools[pos].filter(x => !seen.has(x.id) && seen.add(x.id));
  }
  const teams = 10, needs = { QB: 2, RB: 5, WR: 6, TE: 3 };
  const rosters = Array.from({ length: teams }, (_, i) => ({ roster_id: i + 1, owner_id: 'u' + (i + 1), players: [] }));
  for (const [pos, need] of Object.entries(needs)) {
    const pool = pools[pos].slice(0, teams * need);
    let k = 0;
    for (let round = 0; round < need; round++) {
      const order = Array.from({ length: teams }, (_, i) => i);
      if (round % 2) order.reverse();
      for (const ti of order) if (pool[k]) rosters[ti].players.push(pool[k++].id);
    }
  }
  const valueOf = id => { const p = sleeper[id]; if (!p) return 0; const key = norm((p.first_name || '') + (p.last_name || '')); for (const posPool of Object.values(pools)) { const hit = posPool.find(x => norm(x.name) === key); if (hit) return hit.value; } return 0; };
  const projOf = id => {
    const p = projections.players && projections.players[String(id)];
    const base = p && p.stats ? (p.stats.pass_yd || 0) / 25 + (p.stats.pass_td || 0) * 4 + (p.stats.rush_yd || 0) / 10 + (p.stats.rush_td || 0) * 6 + (p.stats.rec || 0) * 1 + (p.stats.rec_yd || 0) / 10 + (p.stats.rec_td || 0) * 6 : 0;
    if (base > 0) return Math.round(base * 10) / 10;
    const pos = sleeper[id]?.position;
    const w = valueOf(id);
    return Math.max(0, Math.round((w / 1100 + (pos === 'QB' ? 13 : pos === 'TE' ? 5 : 7)) * 10) / 10);
  };
  const starterSlots = ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];
  const flex = new Set(['RB', 'WR', 'TE']), sf = new Set(['QB', 'RB', 'WR', 'TE']);
  for (const r of rosters) {
    const available = r.players.map(id => ({ id, pos: sleeper[id]?.position, ppg: projOf(id) }));
    const used = new Set(), starters = [];
    for (const slot of starterSlots) {
      let best = null;
      for (let i = 0; i < available.length; i++) {
        if (used.has(available[i].id)) continue;
        const ok = slot === 'FLEX' ? flex.has(available[i].pos) : slot === 'SUPER_FLEX' ? sf.has(available[i].pos) : available[i].pos === slot;
        if (ok && (!best || available[i].ppg > best.ppg)) best = available[i];
      }
      if (best) { used.add(best.id); starters.push(best.id); }
    }
    r.starters = starters;
    r.reserve = r.players.filter(id => !used.has(id)).slice(0, 1);
    r.taxi = [];
  }
  const teamNames = ["Skat Pack", "The Gambler", "Vacant roster 7", "Salt Factory", "Scrooge McDucks", "Super bo or bust", "TURBONUTZ", "Bye Week", "Mean Machine", "Big Nix Energy"];
  const users = rosters.map((r, i) => ({ user_id: r.owner_id, display_name: teamNames[i], metadata: { team_name: teamNames[i] } }));
  const weekPoint = (id, week) => {
    const p = sleeper[id] || {}; const ppg = projOf(id);
    if ((Number(id) + week) % 19 === 0) return 0;
    const wave = 1 + 0.22 * Math.sin((Number(id) % 31 + week * 1.7));
    return Math.max(0, Math.round(ppg * wave * 10) / 10);
  };
  const matchups = {}, wins = Array(teams).fill(0), losses = Array(teams).fill(0), ties = Array(teams).fill(0), fpts = Array(teams).fill(0);
  for (let week = 1; week <= 18; week++) {
    const rows = rosters.map((r, i) => {
      const points = {}; let total = 0;
      for (const id of r.players) { const v = weekPoint(id, week); points[id] = v; if (r.starters.includes(id)) total += v; }
      const opp = i % 2 === 0 ? i + 1 : i - 1;
      return { roster_id: r.roster_id, matchup_id: Math.floor(i / 2) + 1, points: Math.round(total * 100) / 100, custom_points: Math.round(total * 100) / 100, starters: r.starters, players: r.players, players_points: points, opponent: rosters[opp].roster_id };
    });
    matchups[week] = rows;
    if (week <= 14) {
      for (const row of rows) {
        const i = row.roster_id - 1, opp = rows.find(x => x.roster_id === row.opponent);
        fpts[i] += row.points;
        if (row.points > opp.points) wins[i]++; else if (row.points < opp.points) losses[i]++; else ties[i]++;
      }
    }
  }
  rosters.forEach((r, i) => { r.settings = { wins: wins[i], losses: losses[i], ties: ties[i], fpts: Math.round(fpts[i]), fpts_decimal: Math.round((fpts[i] % 1) * 100), waiver_position: i + 1, waiver_budget_used: (i * 7) % 100 }; });
  const traded = [];
  for (let season = 2027; season <= 2029; season++) for (let round = 1; round <= 4; round++) for (let orig = 1; orig <= teams; orig++) {
    let owner = orig;
    if (season === 2027 && round === 1 && orig === 2) owner = 1;
    if (season === 2027 && round === 2 && orig === 5) owner = 3;
    if (season === 2028 && round === 1 && orig === 4) owner = 2;
    traded.push({ season: String(season), round, roster_id: orig, original_roster_id: orig, previous_owner_id: orig, owner_id: owner });
  }
  const pickPlayers = Object.entries(sleeper).filter(([id, p]) => ['QB', 'RB', 'WR', 'TE'].includes(p.position) && !rosters.some(r => r.players.includes(id))).slice(0, 40);
  const draftPicks = pickPlayers.map(([id, p], i) => ({ pick_no: i + 1, round: Math.floor(i / teams) + 1, draft_slot: (i % teams) + 1, roster_id: (i % teams) + 1, picked_by: 'u' + ((i % teams) + 1), player_id: id, metadata: { first_name: p.first_name, last_name: p.last_name, position: p.position, team: p.team || 'FA' } }));
  const drafts = [{ draft_id: 'D123', season: '2026', status: 'complete', type: 'linear', settings: { teams, rounds: 4 }, start_time: Date.parse('2026-05-01T12:00:00Z') }];
  const league = {
    league_id: '123', name: 'Vault Audit Fixture Dynasty', season: '2026', status: 'in_season', sport: 'nfl', total_rosters: teams,
    previous_league_id: null,
    roster_positions: ['QB', 'RB', 'RB', 'WR', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'BN', 'BN', 'BN', 'BN', 'IR', 'TAXI'],
    scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, pass_yd: 0.04, rush_yd: 0.1, rec_yd: 0.1, bonus_rec_te: 0 },
    settings: { type: 2, playoff_teams: 4, league_average_match: 1, trade_deadline_week: 11, start_week: 1, playoff_week_start: 15, draft_rounds: 4, taxi_slots: 2, reserve_slots: 2, num_teams: teams }
  };
  const pick = (rosterId, round) => rosters[rosterId - 1].players[round === 1 ? 2 : round === 2 ? 5 : 7];
  const trade = (id, week, a, b, pa, pb, season, round) => ({
    transaction_id: id, type: 'trade', status: 'complete', roster_ids: [a, b], created: Date.parse('2026-09-01T12:00:00Z') + week * 7 * 86400000,
    creator: 'u' + a, adds: { [pa]: b, [pb]: a }, drops: { [pa]: a, [pb]: b },
    draft_picks: [{ season: String(season), round, roster_id: b, previous_owner_id: b, owner_id: a }]
  });
  const transactions = {};
  for (let w = 0; w <= 18; w++) transactions[w] = [];
  transactions[2] = [trade('T1000000000000000002', 2, 1, 2, pick(1, 2), pick(2, 2), 2028, 2), { transaction_id: 'W1000000000000000001', type: 'waiver', status: 'complete', roster_ids: [3], creator: 'u3', adds: { [pick(3, 1)]: 3 }, drops: { [pick(3, 2)]: 3 }, settings: { waiver_bid: 17 }, created: Date.parse('2026-09-18T12:00:00Z') }];
  transactions[6] = [trade('T1000000000000000006', 6, 3, 5, pick(3, 2), pick(5, 2), 2028, 1)];
  transactions[10] = [trade('T1000000000000000010', 10, 1, 4, pick(1, 2), pick(4, 2), 2027, 2), { transaction_id: 'F1000000000000000010', type: 'free_agent', status: 'complete', roster_ids: [7], creator: 'u7', adds: { [pick(7, 1)]: 7 }, drops: { [pick(7, 2)]: 7 }, created: Date.parse('2026-11-12T12:00:00Z') }];
  const allIds = rosters.flatMap(r => r.players);
  const statsWeek = Object.fromEntries(allIds.map(id => [id, { gp: 1 }]));
  const schedule = [];
  const nflTeams = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WAS'];
  for (let w = 1; w <= 18; w++) for (let i = 0; i < nflTeams.length; i += 2) {
    const date = new Date(Date.UTC(2026, 8, 10 + (w - 1) * 7)).toISOString().slice(0, 10);
    schedule.push({ week: w, home: nflTeams[i], away: nflTeams[(i + 1) % nflTeams.length], date });
  }
  const bracket = [
    { r: 1, m: 1, t1: 1, t2: 4, w: 1, l: 4, p: 1 },
    { r: 1, m: 2, t1: 2, t2: 3, w: 2, l: 3, p: 2 },
    { r: 2, m: 3, t1: 1, t2: 2, w: 1, l: 2, p: 1 }
  ];
  return { league, users, rosters, traded_picks: traded, drafts, draftPicks, transactions, matchups, bracket, statsWeek, schedule, players: sleeper, sleeper, ids: { pick1: rosters[0].players[1], pick2: rosters[1].players[2] } };
}

function fixtureRoute(fixture, origin) {
  return async route => {
    const req = route.request();
    const url = req.url();
    try {
      if (url.startsWith(origin)) return route.continue();
      if (!url.startsWith('https://api.sleeper.app/')) return route.abort();
      const u = new URL(url), p = u.pathname, lid = String(fixture.league?.league_id || '123');
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }, body: JSON.stringify(data) });
      if (p === '/schedule/nfl/regular/2026') return json(fixture.schedule);
      if (/^\/v1\/stats\/nfl\/regular\/2026\/\d+$/.test(p)) return json(fixture.statsWeek);
      if (p === '/v1/state/nfl') return json({ season: '2026', week: 17, season_type: 'regular', leg: 17 });
      if (p === '/v1/players/nfl') return json(fixture.players);
      if (p === '/v1/league/' + lid) return json(fixture.league);
      if (p === '/v1/league/999' || p.startsWith('/v1/league/999/')) return json({ error: 'not found' }, 404);
      if (p === '/v1/league/' + lid + '/users') return json(fixture.users);
      if (p === '/v1/league/' + lid + '/rosters') return json(fixture.rosters);
      if (p === '/v1/league/' + lid + '/traded_picks') return json(fixture.traded_picks);
      if (p === '/v1/league/' + lid + '/drafts') return json(fixture.drafts);
      if (p === '/v1/draft/D123/picks') return json(fixture.draftPicks);
      if (p === '/v1/league/' + lid + '/winners_bracket' || p === '/v1/league/' + lid + '/losers_bracket') return json(fixture.bracket);
      if (new RegExp('^/v1/league/' + lid + '/transactions/\\d+$').test(p)) { const w = Number(p.split('/').pop()); return json(fixture.transactions[w] || []); }
      if (new RegExp('^/v1/league/' + lid + '/matchups/\\d+$').test(p)) { const w = Number(p.split('/').pop()); return json(fixture.matchups[w] || []); }
      return json({ error: 'unmocked ' + p }, 404);
    } catch { return route.abort(); }
  };
}

module.exports = { buildFixture, fixtureRoute, FIXTURE_LEAGUE: '123', FIXTURE_TEAM: '1' };
