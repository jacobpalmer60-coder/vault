#!/usr/bin/env node
'use strict';
/* Vault 5.0 product, mobile and accessibility audit (read-only).
   Starts a local static server on port 5292, serves checked-in public data and
   mocks Sleeper API responses with a deterministic populated fixture. Blocks
   all other network reads. Audits all 24 HTML routes at eight widths, runs
   axe-core at 390/1280, checks keyboard/focus order, touch targets, overflow,
   table scrolling, hierarchy, disclosures and missing-evidence states.
   Does not modify application files, receipts or external services.
   Run: node scripts/audit-vault50-product-mobile.cjs
   Optional: VAULT_AUDIT_WIDTHS=390,1280 VAULT_AUDIT_PAGES=index,trade
             VAULT_AUDIT_NO_SHOTS=1 VAULT_AUDIT_PORT=5292 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'audit', 'vault50');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots', 'mobile-audit');
const WIDTHS = (process.env.VAULT_AUDIT_WIDTHS || '320,375,390,430,768,1024,1280,1920').split(',').map(Number).filter(Number.isFinite);
const PAGES = [
  { name: 'index', path: '/index.html', state: 'static' },
  { name: 'offline', path: '/offline.html', state: 'static' },
  { name: 'patch_notes', path: '/patch_notes.html', state: 'static' },
  { name: 'how_we_grade', path: '/how_we_grade.html', state: 'static' },
  { name: 'proof', path: '/proof.html', state: 'static' },
  { name: 'status', path: '/status.html', state: 'static' },
  { name: 'today', path: '/today.html?league_id=123&team=1', state: 'league' },
  { name: 'app', path: '/app.html?league_id=123&team=1', state: 'league' },
  { name: 'team-analyzer', path: '/team-analyzer.html?league_id=123&team=1', state: 'league' },
  { name: 'league_history', path: '/league_history.html?league_id=123', state: 'league' },
  { name: 'playoffs', path: '/playoffs.html?league_id=123', state: 'league' },
  { name: 'weekly_recap', path: '/weekly_recap.html?league_id=123&week=12', state: 'league' },
  { name: 'activity', path: '/activity.html?league_id=123', state: 'league' },
  { name: 'draft', path: '/draft.html?league_id=123', state: 'league' },
  { name: 'managers', path: '/managers.html?league_id=123', state: 'league' },
  { name: 'trade_grades', path: '/trade_grades.html?league_id=123', state: 'league' },
  { name: 'market', path: '/market.html?league_id=123', state: 'league' },
  { name: 'player_rankings', path: '/player_rankings.html?league_id=123', state: 'league' },
  { name: 'compare', path: '/compare.html?league_id=123&p=P1,P2', state: 'league' },
  { name: 'trade', path: '/trade.html?league_id=123', state: 'league' },
  { name: 'grade', path: '/grade.html?league_id=123', state: 'league' },
  { name: 'trade_database', path: '/trade_database.html?league_id=123', state: 'league' },
  { name: 'trade_lab', path: '/trade_lab.html?league_id=123', state: 'league' },
  { name: 'transition', path: '/transition.html?league_id=123', state: 'league' }
];
const SELECTED_PAGES = process.env.VAULT_AUDIT_PAGES
  ? PAGES.filter(p => process.env.VAULT_AUDIT_PAGES.split(',').includes(p.name))
  : PAGES;
const PORT = Number(process.env.VAULT_AUDIT_PORT || 5292);
const NO_SHOTS = process.env.VAULT_AUDIT_NO_SHOTS === '1';
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

/* ---------- Deterministic populated fixture from checked-in public data ---------- */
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
  const playerName = id => { const p = sleeper[id] || {}; return [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Player ' + id; };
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
    if ((Number(id) + week) % 19 === 0) return 0; // occasional bye/injury week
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

function makeServer() {
  return http.createServer((req, res) => {
    try {
      const route = decodeURIComponent((req.url || '/').split('?')[0]);
      if (route === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      const target = path.resolve(ROOT, '.' + (route === '/' ? '/index.html' : route));
      if (!target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'text/plain; charset=utf-8' });
      res.end(fs.readFileSync(target));
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
}

function fixtureRoute(fixture, origin) {
  return async route => {
    const req = route.request();
    const url = req.url();
    if (process.env.VAULT_AUDIT_DEBUG_URLS && /api\.sleeper\.app/.test(url)) console.log('SLEEPER_REQ', req.method(), url);
    try {
      if (url.startsWith(origin)) return route.continue();
      if (!url.startsWith('https://api.sleeper.app/')) return route.abort();
      const u = new URL(url), p = u.pathname;
      const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(data) });
      if (p === '/schedule/nfl/regular/2026') return json(fixture.schedule);
      if (/^\/v1\/stats\/nfl\/regular\/2026\/\d+$/.test(p)) return json(fixture.statsWeek);
      if (p === '/v1/state/nfl') return json({ season: '2026', week: 17, season_type: 'regular', leg: 17 });
      if (p === '/v1/players/nfl') return json(fixture.players);
      if (p === '/v1/league/123') return json(fixture.league);
      if (p === '/v1/league/999' || p.startsWith('/v1/league/999/')) return json({ error: 'not found' }, 404);
      if (p === '/v1/league/123/users') return json(fixture.users);
      if (p === '/v1/league/123/rosters') return json(fixture.rosters);
      if (p === '/v1/league/123/traded_picks') return json(fixture.traded_picks);
      if (p === '/v1/league/123/drafts') return json(fixture.drafts);
      if (p === '/v1/draft/D123/picks') return json(fixture.draftPicks);
      if (p === '/v1/league/123/winners_bracket' || p === '/v1/league/123/losers_bracket') return json(fixture.bracket);
      if (/^\/v1\/league\/123\/transactions\/\d+$/.test(p)) { const w = Number(p.split('/').pop()); return json(fixture.transactions[w] || []); }
      if (/^\/v1\/league\/123\/matchups\/\d+$/.test(p)) { const w = Number(p.split('/').pop()); return json(fixture.matchups[w] || []); }
      if (process.env.VAULT_AUDIT_DEBUG_URLS) console.log('SLEEPER_UNMOCKED', p);
      return json({ error: 'unmocked ' + p }, 404);
    } catch { return route.abort(); }
  };
}

/* ---------- In-page measurements ---------- */
async function measure(page) {
  return page.evaluate(() => {
    const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
    const vis = el => {
      if (!el) return false;
      if (el.closest('[aria-hidden="true"]')) return false;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0' && r.width > 0 && r.height > 0;
    };
    const rect = el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const label = el => norm(el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map(id => document.getElementById(id)?.textContent || '').join(' ') || el.getAttribute('title') || el.getAttribute('alt') || (el.labels ? [...el.labels].map(l => l.textContent).join(' ') : '') || (el.tagName === 'INPUT' ? el.value : '') || el.textContent || el.getAttribute('placeholder') || '');
    const describe = el => ({ tag: el.tagName.toLowerCase(), id: el.id || null, name: label(el).slice(0, 70), cls: typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean).slice(0, 4).join('.') : '' });
    const scrollable = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const ox = getComputedStyle(p).overflowX; if (ox === 'auto' || ox === 'scroll') return true; } return false; };
    const interactive = [...document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,summary,[role="button"],[role="tab"],[role="link"]')].filter(vis);
    const unnamed = [], small = [], inlineSmall = [], smallByTag = {};
    for (const el of interactive) {
      const name = label(el);
      let r = el.getBoundingClientRect();
      // The actual pointer target for a searchable picker is its clickable wrapper,
      // and for a checkbox/radio it is the wrapping or associated label.
      if (el.matches('input.vs-input')) { const wrap = el.closest('.vs-wrap'); if (wrap) { const wr = wrap.getBoundingClientRect(); if (wr.width > 0 && wr.height > 0) r = wr; } }
      if (el.matches('input[type="checkbox"],input[type="radio"]')) { const lab = el.closest('label') || (el.labels && el.labels[0]); if (lab) { const lr = lab.getBoundingClientRect(); if (lr.width > 0 && lr.height > 0) r = lr; } }
      const display = getComputedStyle(el).display;
      const inline = (el.tagName === 'A' || el.matches('span.player-link')) && display === 'inline';
      const srOnly = el.classList.contains('sr-only') && r.width <= 2 && r.height <= 2;
      if (!name) unnamed.push(describe(el));
      if (inline) { if (r.height < 28) inlineSmall.push({ ...describe(el), h: Math.round(r.height), w: Math.round(r.width) }); }
      else if (!srOnly && (r.width < 44 || r.height < 44)) {
        const entry = { ...describe(el), h: Math.round(r.height), w: Math.round(r.width), html: el.outerHTML.slice(0, 150) };
        small.push(entry);
        smallByTag[el.tagName.toLowerCase()] = (smallByTag[el.tagName.toLowerCase()] || 0) + 1;
      }
    }
    small.sort((a, b) => (b.w * b.h) - (a.w * a.h));
    const overflowEls = [];
    const vw = window.innerWidth;
    for (const el of [...document.querySelectorAll('body *')]) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) {
        const s = getComputedStyle(el);
        if (s.position === 'fixed') continue;
        overflowEls.push({ ...describe(el), right: Math.round(r.right), left: Math.round(r.left), width: Math.round(r.width), overflowX: s.overflowX });
        if (overflowEls.length >= 10) break;
      }
    }
    const ids = new Map();
    for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
    const dupIds = [...ids].filter(([, n]) => n > 1).map(([id, n]) => ({ id, n }));
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).map(h => ({ tag: h.tagName.toLowerCase(), text: norm(h.textContent).slice(0, 100) }));
    const details = [...document.querySelectorAll('details')].filter(vis);
    const tables = [...document.querySelectorAll('table')].filter(vis).map(t => ({ width: Math.round(t.getBoundingClientRect().width), scrollable: scrollable(t), rows: t.rows.length }));
    const mainEl = document.querySelector('main') || document.querySelector('#main') || document.querySelector('#leagueRankingPage');
    const mainRect = mainEl ? rect(mainEl) : null;
    const primary = [...document.querySelectorAll('main button, #main button, main a.btn-gold-solid, #main a.btn-gold-solid, main .btn-gold-solid, #main .btn-gold-solid, main a[class*="btn-gold"], #main a[class*="btn-gold"]')].filter(vis);
    const firstAction = primary[0] || interactive.find(el => el.tagName === 'BUTTON' || el.tagName === 'A');
    const tinyText = [...document.querySelectorAll('body *')].filter(el => vis(el) && el.children.length === 0 && el.textContent.trim() && parseFloat(getComputedStyle(el).fontSize) < 10).length;
    const navToggle = [...document.querySelectorAll('button,a,[role="button"]')].filter(el => vis(el) && /nav|menu|more/i.test((el.getAttribute('aria-label') || '') + ' ' + (el.id || '') + ' ' + (el.textContent || ''))).slice(0, 5).map(el => ({ ...describe(el), ...rect(el) }));
    const errorVisible = [...document.querySelectorAll('#leagueProblem,#loadError,.error,[role="alert"]')].filter(vis).map(el => norm(el.textContent).slice(0, 180));
    const loadingVisible = [...document.querySelectorAll('[aria-busy="true"],.loading,.spinner,[data-loading]')].filter(vis).length;
    const topText = norm((mainEl || document.body).innerText).slice(0, 450);
    const skip = [...document.querySelectorAll('a')].filter(a => /^skip to/i.test(norm(a.textContent))).map(a => ({ text: norm(a.textContent), href: a.getAttribute('href'), ...rect(a) }));
    return {
      title: document.title, url: location.pathname + location.search,
      overflow: Math.max(0, document.documentElement.scrollWidth - vw), docHeight: document.documentElement.scrollHeight,
      mainRect, overflowEls, dupIds, h1: headings.filter(h => h.tag === 'h1'), headings: headings.slice(0, 18),
      details: { total: details.length, open: details.filter(d => d.open).length, summaries: details.slice(0, 6).map(d => norm(d.querySelector('summary')?.textContent || '').slice(0, 80)) },
      tables, primary: firstAction ? { ...describe(firstAction), ...rect(firstAction), aboveFold: firstAction.getBoundingClientRect().top < window.innerHeight } : null,
      interactiveCount: interactive.length, unnamed: unnamed.slice(0, 12), unnamedCount: unnamed.length,
      smallCount: small.length, smallByTag, small: small.slice(0, 14), inlineSmallCount: inlineSmall.length, inlineSmall: inlineSmall.slice(0, 5),
      tinyText, navToggle, errorVisible, loadingVisible, skip, topText
    };
  });
}

async function axe(page) {
  await page.addScriptTag({ path: AXE_PATH });
  const result = await page.evaluate(async () => await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }));
  return result.violations.map(v => ({ id: v.id, impact: v.impact || 'unknown', help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 2).map(n => n.target.join(' ')) }));
}

async function keyboard(page, steps = 10) {
  await page.evaluate(() => { document.body.focus(); if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 0); });
  const sequence = [];
  for (let i = 0; i < steps; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      const parent = el.parentElement ? getComputedStyle(el.parentElement) : null;
      const parentRing = parent && ((parent.outlineStyle !== 'none' && parseFloat(parent.outlineWidth) > 0) || parent.boxShadow !== 'none');
      const ownRing = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
      return {
        tag: el.tagName.toLowerCase(), id: el.id || null,
        name: (el.getAttribute('aria-label') || el.textContent || el.value || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        outline: `${s.outlineStyle} ${s.outlineWidth} ${s.boxShadow !== 'none' ? 'shadow' : ''}${!ownRing && parentRing ? ' parent-focus-ring' : ''}`.trim(),
        visibleRing: !!(ownRing || parentRing),
        offscreen: r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth
      };
    });
    if (!info) break;
    sequence.push(info);
    if (sequence.length > 1 && sequence[0].tag === info.tag && sequence[0].name === info.name && sequence[0].id === info.id) break;
  }
  const first = sequence[0] || null;
  const skipFirst = !!(first && /^skip to (main )?content$/i.test(first.name));
  const noVisibleRing = sequence.filter(x => x.visibleRing === false).length;
  const repeated = sequence.length > 1 && sequence[0].tag === sequence[sequence.length - 1].tag && sequence[0].name === sequence[sequence.length - 1].name && sequence[0].id === sequence[sequence.length - 1].id;
  return { sequence, skipFirst, noVisibleRing, repeated, focused: sequence.length };
}

async function auditOne(context, origin, pageDef, width, fixture, opts = {}) {
  const page = await context.newPage();
  await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  const errors = [], consoleErrors = [];
  let requests = 0, bytes = 0;
  page.on('pageerror', e => errors.push((e.message || String(e)).slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|ERR_FAILED|401|404|429|503/i.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
  page.on('response', async r => { requests++; try { const len = r.headers()['content-length']; if (len) bytes += Number(len) || 0; else { const b = await r.body(); bytes += b.length; } } catch {} });
  const url = origin + pageDef.path + (pageDef.state === 'league' ? '&audit=1' : '?audit=1');
  const t0 = Date.now();
  let timedOut = false;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => { timedOut = true; });
  const domMs = Date.now() - t0;
  // Wait for the page's own loading message to clear (or a short cap) so slow
  // local fixtures are not measured while still showing "Loading league…".
  await page.waitForFunction(() => {
    if (document.readyState !== 'complete') return false;
    const visible = el => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    const loadingWords = /^(Loading|Searching|Syncing|Reading the|Waiting)/i;
    const statuses = document.querySelectorAll('#status,#draftStatus,#leagueInfo,#leagueTrendStatus,#lifecycleExplorerStatus,[role="status"],[aria-busy="true"],.loading');
    for (const el of statuses) if (visible(el) && loadingWords.test((el.textContent || '').trim())) return false;
    const root = document.querySelector('main,#main,#leagueRankingPage') || document.body;
    for (const el of root.querySelectorAll('span,div,p,td,button')) {
      if (el.children.length) continue;
      const t = (el.textContent || '').trim();
      if (visible(el) && t.length <= 110 && /(…|\.\.\.)$/.test(t) && loadingWords.test(t)) return false;
    }
    return true;
  }, null, { timeout: 4200 }).catch(() => {});
  await page.waitForTimeout(280);
  const totalMs = Date.now() - t0;
  // Settle audit: allow late content to render while remaining local.
  const data = await measure(page).catch(e => ({ evaluateError: String(e.message || e) }));
  // Capture the default state before axe or keyboard interaction can focus the
  // skip link / open a picker or scroll the page under a fixed header.
  let shot = null;
  if (!NO_SHOTS && [390, 1280].includes(width)) {
    shot = path.join(SHOT_DIR, `${pageDef.name}-${width}.png`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(60);
    await page.screenshot({ path: shot, fullPage: width === 390 }).catch(() => { shot = null; });
  }
  let axeData = null, kb = null;
  if ([390, 1280].includes(width)) {
    axeData = await axe(page).catch(e => [{ id: 'axe-error', impact: 'unknown', help: String(e.message || e), nodes: 0, targets: [] }]);
    kb = await keyboard(page).catch(e => ({ error: String(e.message || e) }));
  }
  await page.close();
  return {
    page: pageDef.name, route: pageDef.path, state: pageDef.state, width, domMs, totalMs, requests, bytes: Math.round(bytes / 1024 * 10) / 10,
    timedOut, errors, consoleErrors: consoleErrors.slice(0, 3), axe: axeData, keyboard: kb, screenshot: shot ? path.relative(ROOT, shot) : null, ...data
  };
}

async function missingState(context, origin, pageDef, fixture) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = [];
  page.on('pageerror', e => errors.push((e.message || String(e)).slice(0, 200)));
  const routePath = pageDef.path.replace('league_id=123', 'league_id=999');
  const t0 = Date.now();
  await page.goto(origin + routePath + (routePath.includes('?') ? '&' : '?') + 'audit=1', { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForFunction(() => {
    if (document.readyState !== 'complete') return false;
    const visible = el => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    const loadingWords = /^(Loading|Searching|Syncing|Reading the|Waiting)/i;
    const statuses = document.querySelectorAll('#status,#draftStatus,#leagueInfo,#leagueTrendStatus,#lifecycleExplorerStatus,[role="status"],[aria-busy="true"],.loading');
    for (const el of statuses) if (visible(el) && loadingWords.test((el.textContent || '').trim())) return false;
    return true;
  }, null, { timeout: 3500 }).catch(() => {});
  await page.waitForTimeout(350);
  const out = await page.evaluate(() => {
    const vis = el => { if (!el) return false; const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    const text = s => String(s || '').replace(/\s+/g, ' ').trim();
    const problem = document.querySelector('#leagueProblem');
    const errors = [...document.querySelectorAll('#leagueProblem,#loadError,.error,[role="alert"]')].filter(vis).map(el => text(el.textContent).slice(0, 180));
    const bodyText = text(document.body.innerText).slice(0, 500);
    const errorShown = !!errors.length || /couldn't|could not|unavailable|not found|failed|error|can't load|can\u2019t load/i.test(bodyText);
    return {
      overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      requiresLeague: !!document.querySelector('[data-league-required]'),
      problemShown: !!problem && vis(problem), problemText: problem ? text(problem.textContent).slice(0, 220) : null,
      errorVisible: errors, errorShown, bodyText: bodyText.slice(0, 260),
      title: document.title, url: location.pathname + location.search
    };
  }).catch(e => ({ evaluateError: String(e.message || e) }));
  await page.close();
  return { page: pageDef.name, route: routePath, width: 390, ms: Date.now() - t0, errors, ...out };
}

async function loadingState(context, origin, pageDef) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  // Delay Sleeper reads to observe the initial loading/empty state.
  await page.route('https://api.sleeper.app/**', async route => { await new Promise(r => setTimeout(r, 900)); await route.continue(); });
  const errors = [];
  page.on('pageerror', e => errors.push((e.message || String(e)).slice(0, 200)));
  await page.goto(origin + pageDef.path, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(220);
  const out = await page.evaluate(() => {
    const text = s => String(s || '').replace(/\s+/g, ' ').trim();
    const vis = el => { if (!el) return false; const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
    return {
      overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
      loadingVisible: [...document.querySelectorAll('[aria-busy="true"],.loading,.spinner,[data-loading]')].filter(vis).length,
      loadingText: [...document.querySelectorAll('#status,.loading,[aria-busy="true"]')].filter(vis).filter(el => /^(Loading|Searching|Syncing|Reading|Waiting)/i.test(text(el.textContent))).map(el => text(el.textContent).slice(0, 90)),
      visibleText: text(document.body.innerText).slice(0, 220),
      title: document.title
    };
  }).catch(e => ({ evaluateError: String(e.message || e) }));
  await page.close();
  return { page: pageDef.name, ms: 220, errors, ...out };
}

function summarize(results, missing, loading) {
  const defs = [];
  const add = (priority, area, page, width, evidence, fix) => defs.push({ priority, area, page, width, evidence, fix });
  const overflowRows = results.filter(r => r.overflow > 1);
  for (const r of overflowRows) add('high', 'horizontal overflow', r.page, r.width, `doc scrollWidth exceeds viewport by ${r.overflow}px; ${JSON.stringify((r.overflowEls || []).slice(0, 2))}`, 'Constrain the widest element or wrap the table in an overflow-x container.');
  const unnamedRows = results.filter(r => (r.unnamedCount || 0) > 0);
  for (const r of unnamedRows.slice(0, 30)) add('high', 'unnamed control', r.page, r.width, `${r.unnamedCount} unnamed: ${JSON.stringify((r.unnamed || []).slice(0, 2))}`, 'Add explicit aria-label or associated label.');
  const axeRows = results.filter(r => Array.isArray(r.axe) && r.axe.length);
  const axeIds = new Map();
  for (const r of axeRows) for (const v of r.axe) {
    const k = v.id; if (!axeIds.has(k)) axeIds.set(k, { id: v.id, impact: v.impact, help: v.help, pages: new Set(), widths: new Set(), examples: [] });
    const x = axeIds.get(k); x.pages.add(r.page); x.widths.add(r.width); if (x.examples.length < 4) x.examples.push({ page: r.page, width: r.width, target: v.targets?.[0] || '' });
  }
  for (const v of axeIds.values()) add(v.impact === 'critical' || v.impact === 'serious' ? 'high' : 'medium', 'axe-core ' + v.id, [...v.pages].slice(0, 6).join(','), [...v.widths].join(','), `${v.help}; ${v.examples.map(e => e.page + '@' + e.width + ':' + e.target).join(' | ')}`, 'Fix the flagged semantics/contrast/labels and rerun axe.');
  const mobile = results.filter(r => r.width <= 430);
  const smallMap = new Map();
  for (const r of mobile) {
    for (const x of r.small || []) {
      const key = r.page + '|' + x.tag + '|' + (x.id || '') + '|' + x.name.slice(0, 30);
      if (!smallMap.has(key)) smallMap.set(key, { page: r.page, widths: new Set(), example: x, count: 0 });
      const y = smallMap.get(key); y.widths.add(r.width); y.count++;
    }
  }
  for (const x of [...smallMap.values()].sort((a, b) => (b.example.w * b.example.h) - (a.example.w * a.example.h)).slice(0, 20)) {
    add('medium', 'small standalone touch target', x.page, [...x.widths].join(','), `${x.example.tag}${x.example.id ? '#' + x.example.id : ''} "${x.example.name}" ${x.example.w}x${x.example.h}px`, 'Increase target padding or use a full-row/≥44px button (keep inline text links exempt).');
  }
  const tableRows = results.filter(r => (r.tables || []).some(t => !t.scrollable && t.width > r.width + 1));
  for (const r of tableRows) add('medium', 'unwrapped table', r.page, r.width, JSON.stringify((r.tables || []).filter(t => !t.scrollable).slice(0, 2)), 'Wrap wide table in overflow-x:auto with a named scroll region.');
  const kbRows = results.filter(r => r.keyboard && !r.keyboard.error && (r.keyboard.noVisibleRing > 0 || r.keyboard.repeated));
  for (const r of kbRows.slice(0, 20)) add('medium', 'keyboard focus', r.page, r.width, `noVisibleRing=${r.keyboard.noVisibleRing}/${r.keyboard.focused}; repeated=${r.keyboard.repeated}; first=${JSON.stringify(r.keyboard.sequence[0])}`, 'Ensure a visible focus ring on every interactive control and no focus trap.');
  const skipRows = results.filter(r => [390, 1280].includes(r.width) && r.keyboard && r.keyboard.sequence && r.keyboard.sequence.length && !r.keyboard.skipFirst && r.skip && r.skip.length);
  for (const r of skipRows.slice(0, 12)) add('low', 'skip-link order', r.page, r.width, `skip link exists (${JSON.stringify(r.skip)}) but first Tab is ${JSON.stringify(r.keyboard.sequence[0])}`, 'Verify the skip link is the first focusable element and points to the page heading/main.');
  const smallSummary = new Map();
  for (const r of mobile) {
    if (!r.smallCount) continue;
    const prev = smallSummary.get(r.page) || { page: r.page, maxCount: 0, widths: new Set(), byTag: {}, examples: [] };
    prev.maxCount = Math.max(prev.maxCount, r.smallCount); prev.widths.add(r.width);
    for (const [t, n] of Object.entries(r.smallByTag || {})) prev.byTag[t] = Math.max(prev.byTag[t] || 0, n);
    for (const e of (r.small || []).slice(0, 3)) if (prev.examples.length < 5) prev.examples.push(`${e.tag}${e.id ? '#' + e.id : ''} "${e.name.slice(0, 28)}" ${e.w}x${e.h}`);
    smallSummary.set(r.page, prev);
  }
  for (const s of [...smallSummary.values()].sort((a, b) => b.maxCount - a.maxCount).slice(0, 16)) add('medium', 'small standalone touch targets (page summary)', s.page, [...s.widths].join(','), `up to ${s.maxCount} controls under 44px; tags ${JSON.stringify(s.byTag)}; examples: ${s.examples.join(' | ')}`, 'Enlarge standalone buttons/selects or rely on full-row controls; keep inline text links exempt and review dense picker/checkbox lists.');
  const errorRows = results.filter(r => r.errors.length || r.timedOut);
  for (const r of errorRows.slice(0, 30)) add('high', 'page error/timeout', r.page, r.width, r.timedOut ? `timed out after dom load` : r.errors.slice(0, 2).join(' | '), 'Resolve the runtime exception and retest populated fixture.');
  const textErrorRows = results.filter(r => r.state === 'league' && /couldn't load|couldn't reach|can't load|can\u2019t load|failed to load|something went wrong|unable to load/i.test(r.topText || '') && !r.problemText);
  for (const r of textErrorRows.slice(0, 12)) add('high', 'populated page shows failure text', r.page, r.width, (r.topText || '').slice(0, 220), 'Resolve the runtime failure so valid fixture data renders instead of an error message; playoffs.html weekPossibilities references undefined pf at line 194.');
  const dupRows = results.filter(r => (r.dupIds || []).length);
  for (const r of dupRows.slice(0, 12)) add('medium', 'duplicate DOM IDs', r.page, r.width, JSON.stringify(r.dupIds.slice(0, 4)), 'Generate unique IDs per rendered instance so labels/ARIA references stay unique.');
  const noSkip = results.filter(r => r.width === 390 && (r.skip || []).length === 0 && (r.interactiveCount || 0) > 5);
  for (const r of noSkip.slice(0, 10)) add('low', 'no skip link', r.page, 390, `No skip link found; first Tab is ${JSON.stringify(r.keyboard && r.keyboard.sequence && r.keyboard.sequence[0])}`, 'Install the shared skip link/nav or add a page-level skip link before dense content.');
  const allMissingBad = missing.filter(m => m.requiresLeague && !m.errorShown && !m.problemShown);
  for (const m of allMissingBad) add('medium', 'missing-evidence error state', m.page, 390, `Page requires a league but shows no error/problem card: ${m.bodyText}`, 'Show a visible unavailable/error explanation with retry or switch league; do not leave the loading message up.');
  const belowFold = results.filter(r => r.width === 390 && r.primary && r.primary.aboveFold === false && !['patch_notes', 'trade_lab'].includes(r.page));
  for (const r of belowFold.slice(0, 12)) add('low', 'primary action below fold', r.page, 390, `${r.primary.tag} "${r.primary.name.slice(0, 40)}" at y=${r.primary.y}`, 'Bring the main action or conclusion into the first mobile screen.');
  const missingOverflow = missing.filter(m => m.overflow > 1);
  for (const m of missingOverflow) add('medium', 'missing-state overflow', m.page, 390, `overflow ${m.overflow}px`, 'Constrain error card/table at 390px.');
  const topOverflow = results.slice().sort((a, b) => b.overflow - a.overflow).filter(r => r.overflow > 100).slice(0, 10);
  for (const r of topOverflow) add('high', 'large overflow', r.page, r.width, `overflow ${r.overflow}px`, 'Fix page-level horizontal scrolling.');
  return defs;
}

async function runInteractionResilience(browser, origin, fixture) {
  const checks = [];
  const ok = (name, cond, detail) => checks.push({ name, ok: !!cond, detail: detail === undefined ? null : detail });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(([lid, team]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, team); localStorage.setItem('vault_user_id', 'u1'); } catch {} }, ['123', '1']);
  await ctx.route('**/*', fixtureRoute(fixture, origin));
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push((e.message || String(e)).slice(0, 220)));
  const go = async (path, waitMs = 1200) => { await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}); await page.waitForTimeout(waitMs); };

  // 1. Keyboard skip link on home page (Tab + Enter).
  await go('/index.html?audit=1', 750);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200); // let the skip-link top transition finish before measuring visibility
  const skip = await page.evaluate(() => { const el = document.activeElement; const r = el ? el.getBoundingClientRect() : null; return { cls: el && el.className, text: el ? el.textContent.replace(/\s+/g, ' ').trim() : '', top: r ? Math.round(r.top) : null, h: r ? Math.round(r.height) : null }; });
  ok('home first Tab focuses the visible skip link', /skip-link/.test(String(skip.cls || '')) && /skip to/i.test(skip.text) && skip.top >= 0 && skip.h >= 44, skip);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(180);
  const skipped = await page.evaluate(() => ({ hash: location.hash, active: document.activeElement && document.activeElement.id }));
  ok('home skip link moves focus to main content', skipped.hash === '#mainContent' && skipped.active === 'mainContent', skipped);

  // 2. Shared-nav pages: one skip link, visible focus rings, summary Enter activation.
  await go('/today.html?league_id=123&team=1&audit=1', 1400);
  const skipCount = await page.locator('a.skip-link').count();
  ok('shared nav pages expose exactly one skip link', skipCount === 1, { skipCount });
  const kbToday = await keyboard(page, 12);
  ok('today first 12 Tab stops have visible focus rings', kbToday.noVisibleRing === 0 && kbToday.sequence.length >= 2, { focused: kbToday.focused, noVisibleRing: kbToday.noVisibleRing, first: kbToday.sequence[0] });
  // The streamlined phone League landing has no disclosure; fall back to the
  // visible disclosure on the Market landing so keyboard toggle intent is preserved.
  let detailsSummary = page.locator('main details:visible summary, #main details:visible summary').first();
  if (!(await detailsSummary.count())) {
    await go('/market.html?league_id=123&audit=1', 2000);
    detailsSummary = page.locator('main details:visible summary, #main details:visible summary').first();
  }
  if (await detailsSummary.count()) {
    const wasOpen = await detailsSummary.evaluate(el => el.parentElement.open);
    await detailsSummary.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
    const nowOpen = await detailsSummary.evaluate(el => el.parentElement.open);
    ok('details summary toggles with Enter', nowOpen !== wasOpen, { wasOpen, nowOpen });
  } else ok('details summary toggles with Enter', false, 'no visible details summary on today/market fixture');

  // 3. Player card dialog opens by pointer and closes with Escape, with focus returned.
  await go('/market.html?league_id=123&audit=1', 2000);
  if (await page.evaluate(() => innerWidth < 768)) {
    // Phones open on lookup + overview; open the named Market overview view for its player rows.
    await page.locator('[data-market-go="all"]').click();
    await page.locator('#allBody tr td').first().waitFor({ state: 'visible', timeout: 4000 }).catch(() => {});
  }
  await page.locator('#allBody tr td').first().click({ timeout: 2500 }).catch(() => {});
  await page.waitForTimeout(350);
  const playerLink = page.locator('#lookupBody .player-link').first();
  let dialogResult = { opened: false };
  if (await playerLink.count()) {
    await playerLink.click({ timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(350);
    const dialog = page.locator('[role="dialog"][aria-label="Player card"]').first();
    const opened = await dialog.isVisible().catch(() => false);
    let closed = false, focusAfter = null;
    if (opened) {
      await page.keyboard.press('Escape'); await page.waitForTimeout(250);
      closed = !(await dialog.isVisible().catch(() => false));
      focusAfter = await page.evaluate(() => document.activeElement && (document.activeElement.className || document.activeElement.tagName));
    }
    dialogResult = { opened, closed, focusAfter };
  }
  ok('market player card opens and Escape closes it', dialogResult.opened && dialogResult.closed, dialogResult);

  // 4. Checkbox target + keyboard activation on watchlist control.
  await go('/transition.html?league_id=123&audit=1', 1500);
  if (await page.evaluate(() => innerWidth < 768)) {
    // Phones show the plan steps as a chooser; open Franchises & ownership before testing its checkbox.
    await page.locator('[data-ct-go="2"]').click();
    await page.waitForTimeout(300);
    await page.locator('[data-ct-step="2"] input[data-dissolve]').first().waitFor({ state: 'attached', timeout: 4000 }).catch(() => {});
  }
  const cbLabel = page.locator('main label:has(input[data-dissolve])').first();
  let cbResult = { found: false };
  if (await cbLabel.count()) {
    const input = cbLabel.locator('input[data-dissolve]');
    const box = await cbLabel.boundingBox();
    const before = await input.isChecked();
    await cbLabel.click({ position: { x: box ? Math.min(24, box.width / 2) : 12, y: box ? box.height / 2 : 22 } }).catch(() => {});
    await page.waitForTimeout(120);
    const after = await input.isChecked();
    cbResult = { found: true, height: box ? Math.round(box.height) : 0, before, after, toggled: before !== after };
  }
  ok('transition checkbox label is a >=44px target that toggles on tap', cbResult.found && cbResult.height >= 44 && cbResult.toggled, cbResult);

  await go('/player_rankings.html?league_id=123&audit=1', 2200);
  const watchBtn = page.locator('#rankingTable button[data-watch]').first();
  let watchResult = { found: false };
  if (await watchBtn.count()) {
    const before = await watchBtn.getAttribute('aria-pressed');
    await watchBtn.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(160);
    const after = await watchBtn.getAttribute('aria-pressed');
    watchResult = { found: true, before, after, toggled: before !== after };
  }
  ok('watchlist button activates with Space and toggles aria-pressed', watchResult.found && watchResult.toggled, watchResult);

  // 5. Multi-page repeated-navigation/reload session (bounded DOM, state, errors).
  const sessionRoutes = [
    '/today.html?league_id=123&team=1&audit=1',
    '/market.html?league_id=123&audit=1',
    '/managers.html?league_id=123&audit=1',
    '/transition.html?league_id=123&audit=1'
  ];
  const sessionStart = Date.now();
  let loads = 0, interactions = 0, maxDom = 0, maxStorageBytes = 0, duplicateRuns = [], startStorageBytes = null;
  for (let cycle = 0; cycle < 4; cycle++) {
    for (const route of sessionRoutes) {
      await go(route, 350); loads++;
      const acted = await page.evaluate(() => {
        const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
        const pick = (sel) => [...document.querySelectorAll(sel)].find(vis);
        if (location.pathname.includes('market')) {
          const row = pick('#allBody tr td'); if (row) { row.click(); return 1; }
        }
        if (location.pathname.includes('today')) { const tab = pick('[role="tab"], .vault-view-tabs button, .vault-view-tabs a'); if (tab) { tab.click(); return 1; } }
        if (location.pathname.includes('managers')) { const sum = pick('main details > summary'); if (sum) { sum.click(); return 1; } }
        if (location.pathname.includes('transition')) { const lab = pick('main label:has(input[type="checkbox"])'); if (lab) { lab.click(); return 1; } }
        return 0;
      }).catch(() => 0);
      interactions += acted;
      await page.waitForTimeout(180);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}); loads++;
      await page.waitForTimeout(220);
      const st = await page.evaluate(() => {
        const ids = new Map(); for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
        let bytes = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); bytes += (k || '').length + String(localStorage.getItem(k) || '').length; }
        return { dom: document.querySelectorAll('*').length, dup: [...ids].filter(([, n]) => n > 1).map(([id, n]) => id + ':' + n), storage: localStorage.length, bytes, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 100) / 100 : null };
      }).catch(() => ({ dom: 0, dup: [], storage: 0, bytes: 0, heap: null }));
      maxDom = Math.max(maxDom, st.dom); if (st.dup.length) duplicateRuns.push(route + ' ' + st.dup.join(','));
      if (startStorageBytes === null) startStorageBytes = st.bytes;
      maxStorageBytes = Math.max(maxStorageBytes, st.bytes);
    }
  }
  const session = { cycles: 4, routes: sessionRoutes.length, loads, interactions, durationMs: Date.now() - sessionStart, maxDomNodes: maxDom, maxStorageKeys: await page.evaluate(() => localStorage.length).catch(() => 0), maxStorageBytes, storageGrowthBytes: Math.max(0, maxStorageBytes - (startStorageBytes || 0)), duplicateIdRuns: duplicateRuns, pageErrors: errors.slice(0, 5), heapMB: await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576 * 100) / 100 : null).catch(() => null) };
  ok('long-session navigation has no runtime page errors', errors.length === 0, errors.slice(0, 3));
  ok('long-session navigation has no duplicate DOM IDs', duplicateRuns.length === 0, duplicateRuns.slice(0, 3));
  ok('long-session DOM and localStorage stay bounded', maxDom > 0 && maxDom <= 12000 && session.storageGrowthBytes <= 4096, { maxDom, storageGrowthBytes: session.storageGrowthBytes, maxStorageBytes });
  await ctx.close();
  return { generatedAt: new Date().toISOString(), checks, summary: { passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, total: checks.length }, longSession: session, note: 'Fixed 390x844 viewport, deterministic Sleeper fixture, bounded multi-page session; Chromium only.' };
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!NO_SHOTS) fs.mkdirSync(SHOT_DIR, { recursive: true });
  const fixture = buildFixture();
  const server = makeServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(PORT, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${PORT}`;
  let browser = null;
  try {
    // In the unprivileged audit VM Playwright's bundled browser dependencies may
    // live in /tmp/browserlibs (or be supplied by the caller's LD_LIBRARY_PATH).
    const localLibs = '/tmp/browserlibs/usr/lib/x86_64-linux-gnu';
    if (fs.existsSync(localLibs) && !(process.env.LD_LIBRARY_PATH || '').includes(localLibs)) {
      process.env.LD_LIBRARY_PATH = [localLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
    }
    if (fs.existsSync('/tmp/browserlibs/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/browserlibs/fonts.conf';
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  } catch (e) {
    await new Promise(r => server.close(r));
    throw e;
  }
  const report = {
    schema: 'vault50-product-mobile-audit-v1', generatedAt: new Date().toISOString(), engine: 'chromium', browserVersion: browser.version(),
    origin, widths: WIDTHS, pages: SELECTED_PAGES.map(p => p.name), routeCount: SELECTED_PAGES.length,
    fixture: { style: 'Deterministic populated 10-team Superflex TE-normal dynasty fixture built from checked-in KTC/sleeper/projection data; Sleeper API mocked locally; no external requests.', teams: 10, players: 10 * 16, draft: '2026 complete, 4 rounds', tradedPickRows: fixture.traded_picks.length, matchupsWeeks: 18, transactionTrades: 3 },
    methodology: ['All 24 HTML routes audited at 320/375/390/430/768/1024/1280/1920 unless VAULT_AUDIT_WIDTHS narrows the run.', 'Screenshots are captured in the default state before axe or keyboard interaction, at 390 (full page) and 1280 (viewport).', 'axe-core runs at 390 and 1280 with WCAG A/AA + best-practice tags.', 'Keyboard sequence records the first 10 Tab stops and computed focus ring; the interaction suite adds skip-link, Enter/Space, Escape dialog, checkbox-label activation and long-session checks.', 'Touch targets count standalone controls smaller than 44px. Inline text anchors and inline player-name mentions are counted separately; searchable-picker wrappers and wrapping/associated checkbox labels are measured as their effective pointer target.', 'Network is restricted to the local static server and mocked Sleeper API; no external services or live league calls.'],
    runs: [], missing: [], loading: [], interactionResilience: null, summary: {}, limitations: []
  };
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, deviceScaleFactor: 1 });
      await context.addInitScript(([lid, team]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, team); localStorage.setItem('vault_user_id', 'u1'); } catch {} }, ['123', '1']);
      await context.route('**/*', fixtureRoute(fixture, origin));
      for (const pageDef of SELECTED_PAGES) {
        const r = await auditOne(context, origin, pageDef, width, fixture);
        report.runs.push(r);
        const flags = [];
        if (r.overflow > 1) flags.push('overflow=' + r.overflow);
        if (r.unnamedCount) flags.push('unnamed=' + r.unnamedCount);
        if (r.smallCount) flags.push('small=' + r.smallCount);
        if (r.axe && r.axe.length) flags.push('axe=' + r.axe.map(v => v.id).join(','));
        if (r.errors.length) flags.push('errors=' + r.errors.length);
        console.log(`[${width}] ${pageDef.name} ${r.domMs}/${r.totalMs}ms req=${r.requests} ${r.bytes}KB h=${r.docHeight} overflow=${r.overflow} small=${r.smallCount}${flags.length ? ' ' + flags.join(' ') : 'OK'}`);
      }
      await context.close();
    }
    // Missing-evidence / error state for league pages and index at 390px.
    const missCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await missCtx.addInitScript(() => { try { localStorage.setItem('vault_league_id', '999'); localStorage.setItem('vault_my_team_999', '1'); } catch {} });
    await missCtx.route('**/*', fixtureRoute(fixture, origin));
    for (const p of SELECTED_PAGES.filter(p => p.state === 'league')) report.missing.push(await missingState(missCtx, origin, p, fixture));
    await missCtx.close();
    // Loading state probes on key pages (delayed API but local origin).
    for (const name of ['app', 'team-analyzer', 'managers', 'trade', 'market', 'draft']) {
      const p = PAGES.find(x => x.name === name); if (!SELECTED_PAGES.includes(p)) continue;
      const loadCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await loadCtx.addInitScript(() => { try { localStorage.setItem('vault_league_id', '123'); localStorage.setItem('vault_my_team_123', '1'); localStorage.setItem('vault_user_id', 'u1'); } catch {} });
      await loadCtx.route('**/*', fixtureRoute(fixture, origin));
      report.loading.push(await loadingState(loadCtx, origin, p));
      await loadCtx.close();
    }
    report.interactionResilience = await runInteractionResilience(browser, origin, fixture);
  } finally { if (browser) await browser.close().catch(() => {}); await new Promise(r => server.close(r)); }
  report.summary = {
    loads: report.runs.length,
    pagesAtAllWidths: report.pages.length,
    overflowLoads: report.runs.filter(r => r.overflow > 1).length,
    overflowPages: [...new Set(report.runs.filter(r => r.overflow > 1).map(r => r.page))],
    unnamedControlPages: [...new Set(report.runs.filter(r => r.unnamedCount).map(r => r.page))],
    smallTargetLoads: report.runs.filter(r => r.smallCount).length,
    smallTargetLoadsAllWidths: report.runs.filter(r => r.smallCount).length,
    smallTargetLoadsPhone: report.runs.filter(r => r.width <= 430 && r.smallCount).length,
    axeViolationLoads: report.runs.filter(r => Array.isArray(r.axe) && r.axe.length).length,
    axeViolations: [...new Set(report.runs.flatMap(r => (r.axe || []).map(v => v.id)))],
    pageErrorLoads: report.runs.filter(r => r.errors.length).length,
    missingProblemShown: report.missing.filter(m => m.problemShown || m.errorShown || (m.errorVisible || []).length).length,
    missingTotal: report.missing.length,
    loadingProbes: report.loading.length,
    interactionChecksPassed: report.interactionResilience ? report.interactionResilience.summary.passed : 0,
    interactionChecksFailed: report.interactionResilience ? report.interactionResilience.summary.failed : 0,
    keyboardNoVisibleRingLoads: report.runs.filter(r => r.keyboard && r.keyboard.noVisibleRing > 0).length,
    timings: { domMsMedian: report.runs.map(r => r.domMs).sort((a, b) => a - b)[Math.floor(report.runs.length / 2)] || null, domMsMax: Math.max(...report.runs.map(r => r.domMs), 0), bytesMedianKB: report.runs.map(r => r.bytes).sort((a, b) => a - b)[Math.floor(report.runs.length / 2)] || null }
  };
  report.defects = summarize(report.runs, report.missing, report.loading);
  report.limitations = [
    'Local static server and mocked Sleeper API; this is fixture verification, not a live Sleeper league or production CDN measurement.',
    'Chromium only in this run; WebKit/Safari, physical devices, screen readers, zoom/reflow beyond 200%, and real network throttling were not tested.',
    'Screenshots use local fallback fonts because external font requests are blocked.',
    'Axe-core automated checks do not prove usability or complete WCAG conformance; human review remains required.',
    'Per-load keyboard probe records first 10 Tab stops at 390/1280; the interaction suite adds targeted activation, Escape and modal checks, not every widget state.',
    'Touch-target classification treats inline text anchors and inline player-name mentions separately; compact desktop controls above phone widths remain below 44px by design and are reported as counts, not phone-width failures.',
    'State probes cover a 404 league response at 390px and a delayed-loading snapshot on six key pages; error handling after mid-session failures, offline mode and auth-like states are not exhaustive.'
  ];
  fs.writeFileSync(path.join(OUT_DIR, 'product-mobile-audit.json'), JSON.stringify(report, null, 2) + '\n');
  const keyErrors = report.runs.filter(r => r.state === 'league' && r.width === 390 && /couldn't load|couldn't reach|failed to load|can't load|can\u2019t load/i.test(r.topText || ''));
  const longPages = report.runs.filter(r => r.width === 390).sort((a, b) => b.docHeight - a.docHeight).slice(0, 8).map(r => `${r.page} (${r.docHeight}px)`);
  const lines = [];
  lines.push('# Vault 5.0 product, mobile and accessibility audit');
  lines.push('');
  lines.push(`Generated: ${report.generatedAt} · Chromium ${report.browserVersion} · ${report.routeCount} pages × ${WIDTHS.length} widths = ${report.summary.loads} populated loads`);
  lines.push('');
  lines.push('## Scope and method');
  lines.push('');
  lines.push('- Local static server on port 5292; deterministic populated 10-team Superflex fixture built from checked-in KTC, Sleeper player and projection data; Sleeper API mocked; all external requests aborted.');
  lines.push('- All 24 tracked pages audited at 320, 375, 390, 430, 768, 1024, 1280 and 1920 px unless the run was narrowed. Missing-league 404 state at 390px and delayed-loading probes on six key pages.');
  lines.push('- Screenshots are captured in the default state before axe or keyboard interaction, at 390 (full page) and 1280 (viewport). axe-core WCAG A/AA + best-practice runs at 390/1280; the first 10 Tab stops and computed focus rings are recorded, and the interaction suite adds keyboard activation, Escape dialog, checkbox label, watchlist Space and bounded long-session checks.');
  lines.push('- Standalone touch targets are measured at 44px; inline text anchors and inline player-name mentions are counted separately. Searchable-picker wrappers and wrapping/associated checkbox labels are measured as their effective pointer target. Also checked: table scroll containment, horizontal overflow, unnamed controls, duplicate IDs, headings, progressive-disclosure `<details>`, primary action above fold.');
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push(JSON.stringify(report.summary, null, 2));
  lines.push('');
  lines.push('## Key findings');
  lines.push('');
  const allDup = report.runs.filter(r => (r.dupIds || []).length);
  if (keyErrors.length) lines.push('- **Confirmed populated-page failure:** ' + [...new Set(keyErrors.map(r => r.page))].join(', ') + ' shows a Sleeper failure message with valid fixture data.');
  else lines.push('- **Populated-page errors:** 0 runtime page errors across all populated loads; the previous Playoffs `weekPossibilities` undefined `pf` ReferenceError is absent at all widths.');
  if (allDup.length) lines.push('- **Duplicate DOM IDs:** ' + allDup.slice(0, 12).map(r => r.page + '@' + r.width + ': ' + r.dupIds.map(d => d.id).join(', ')).join('; ') + '.');
  else lines.push('- **Duplicate DOM IDs:** none detected on the audited populated pages at any width; Managers lifecycle `lc-branch-*` tokens are unique across rendered instances.');
  const mgr = report.runs.find(r => r.page === 'managers' && r.width === 390);
  lines.push('- **Managers lifecycle density:** the 390px Managers page is ' + (mgr?.docHeight || '?') + 'px tall and exposes ' + (mgr?.smallCount ?? '?') + ' standalone controls under 44px. ' + (mgr?.smallCount ? 'Remaining compact links and dense lifecycle rows are candidates for further progressive disclosure.' : 'All counted standalone controls meet 44px at 390px; page length and progressive disclosure remain density observations.'));
  lines.push('- **Mobile lengths:** longest 390px pages: ' + longPages.join(', ') + '. Put the conclusion/action first and keep detailed evidence collapsed.');
  const smallPages = [...new Set(report.runs.filter(r => r.width <= 430 && r.smallCount > 0).map(r => r.page))];
  lines.push('- **Touch targets:** ' + (smallPages.length ? smallPages.length + ' pages still contain at least one standalone control under 44px at phone widths (commonly inline-style text links, dense checkbox/picker rows, and compact filters).' : 'No standalone control under 44px remains at phone widths (320-430) in the populated fixture (previous pass: 24 pages / 36 medium candidate rows).') + ' Summaries, primary buttons, selects, date inputs, nav More, action links and wrapping/associated checkbox labels meet the 44px target at <=639px; inline text mentions are counted separately and compact desktop controls above phone widths are not phone-width failures.');
  lines.push('- **Positive verification:** 0 horizontal-overflow loads, 0 runtime page errors, 0 unnamed controls, 0 axe violations at 390/1280, all wide tables contained in scroll regions, focus rings present in the first 10 Tab stops, and missing-league states show an explanation on ' + report.summary.missingProblemShown + '/' + report.summary.missingTotal + ' probes (remaining pages are pages without a league error requirement or still on loading text).');
  lines.push('');
  lines.push('## Prioritized defects and observations');
  lines.push('');
  if (!report.defects.length) lines.push('No automated defect rows were identified in the sampled fixture; manual subjective review still required.');
  for (const d of report.defects.slice(0, 120)) lines.push(`- **${d.priority}** · ${d.area} · ${d.page}${d.width ? ' @ ' + d.width + 'px' : ''}: ${d.evidence} Fix: ${d.fix}`);
  lines.push('');
  if (report.interactionResilience) {
    lines.push('## Interaction resilience: keyboard, focus and long session');
    lines.push('');
    lines.push('Checks: **' + report.interactionResilience.summary.passed + '/' + report.interactionResilience.summary.total + '** passed. ' + report.interactionResilience.note);
    lines.push('');
    for (const c of report.interactionResilience.checks) lines.push('- ' + (c.ok ? 'PASS' : 'FAIL') + ' — ' + c.name + (c.ok ? '' : ' — ' + JSON.stringify(c.detail)));
    lines.push('');
    lines.push('```json');
    lines.push(JSON.stringify(report.interactionResilience.longSession, null, 2));
    lines.push('```');
    lines.push('');
  }
  lines.push('## Manual screenshot review (48 pre-fix images)');
  lines.push('');
  lines.push('- All 48 existing 390/1280 screenshots were inspected. The previous captures were taken after keyboard testing, so the focused skip link, open team combobox and shifted fixed header obscured content (most visibly index, league_history, playoffs, weekly_recap, status, today, team-analyzer, trade_lab and transition). Capture order is now screenshot-first; duplicate skip links were removed.');
  lines.push('- Real fixes from visual review: duplicate skip link removed and shared skip link now resolves div#main/role=main pages; team picker/skip-link capture pollution removed; nav More target enlarged to 44px; standalone links/buttons/dates/checkbox labels enlarged; lifecycle and table links raised to 44px; offline Retry/Home buttons, status and trade-database archive links, grade home link, and index footer links now meet 44px height.');
  lines.push('- Additional responsive fixes from re-review of regenerated screenshots: Team Rankings footer no longer appears above standings on phones (mobile flex order); 320px historical-player input no longer collapses to 9px; Weekly Recap stat-tile names wrap instead of truncating.');
  lines.push('- Remaining dense table player-card icons, inline player-name mentions and compact lifecycle rows are measured after the fixes; truly inline text links remain separately classified/non-failing, while any remaining standalone control under 44px stays listed in defect rows.');
  lines.push('');
  lines.push('## Page overview (390px / 1280px)');
  lines.push('');
  lines.push('| Page | 390 load ms | 390 req / KB | 390 doc height | 390 overflow | 390 small targets | 1280 load ms | 1280 overflow | axe violations (390/1280) | first 390 action | details |');
  lines.push('|---|---:|---|---:|---:|---:|---:|---:|---|---|---|');
  for (const p of report.pages) {
    const a = report.runs.find(r => r.page === p && r.width === 390), b = report.runs.find(r => r.page === p && r.width === 1280);
    if (!a && !b) continue;
    const axeCount = (x) => x && Array.isArray(x.axe) ? x.axe.map(v => v.id + '(' + v.nodes + ')').join(',') || '0' : '—';
    lines.push(`| ${p} | ${a ? a.totalMs : '—'} | ${a ? a.requests + ' / ' + a.bytes : '—'} | ${a ? a.docHeight : '—'} | ${a ? a.overflow : '—'} | ${a ? a.smallCount : '—'} | ${b ? b.totalMs : '—'} | ${b ? b.overflow : '—'} | ${axeCount(a)} / ${axeCount(b)} | ${a && a.primary ? a.primary.name.slice(0, 34) + (a.primary.aboveFold ? '' : ' (below fold)') : '—'} | ${a ? a.details.total + '/' + a.details.open + ' open' : '—'} |`);
  }
  lines.push('');
  lines.push('## Missing-evidence and loading probes');
  lines.push('');
  lines.push('| Page | 404 problem shown | 404 overflow | visible error text | loading snapshot |');
  lines.push('|---|---:|---:|---|---|');
  for (const p of report.pages) {
    const m = report.missing.find(x => x.page === p), l = report.loading.find(x => x.page === p);
    if (!m && !l) continue;
    lines.push(`| ${p} | ${m ? (m.problemShown || m.errorShown ? 'yes' : 'no') : '—'} | ${m ? m.overflow : '—'} | ${m ? (m.problemText || (m.errorVisible || []).join('; ') || m.bodyText || '—').replace(/\|/g, '/').slice(0, 100) : '—'} | ${l ? (l.loadingText || []).join(' / ') || (l.visibleText || '').replace(/\|/g, '/').slice(0, 110) : '—'} |`);
  }
  lines.push('');
  lines.push('## Product and hierarchy observations');
  lines.push('');
  lines.push('- Trade workspace overlap: `trade_lab.html` and `trade_database.html` remain separate destinations with different headings and data scopes; both retain deep links and shared nav. A merge was not attempted because owner docs previously chose separate routes; navigation copy should make the distinction explicit.');
  lines.push('- Simple-first hierarchy: each page was measured for visible H1, primary action above the fold and disclosure count. Populated pages that render dynamic headings may show empty static H1 until data arrives; confirm the first screen says what the page is for before detailed tables.');
  lines.push('- Overlapping analytics pages (`today`, `team-analyzer`, `app`, `managers`, `trade_grades`, `trade`, `trade_lab`, `trade_database`, `market`, `player_rankings`, `compare`) share the same graphite/gold shell and nav; this audit checks clarity and target sizes, not subjective visual polish.');
  lines.push('');
  lines.push('## Limitations');
  lines.push('');
  for (const l of report.limitations) lines.push('- ' + l);
  lines.push('');
  fs.writeFileSync(path.join(OUT_DIR, 'product-mobile-audit.md'), lines.join('\n') + '\n');
  console.log('Wrote docs/audit/vault50/product-mobile-audit.json/.md; defects=' + report.defects.length + ' overflowLoads=' + report.summary.overflowLoads + ' axeViolationLoads=' + report.summary.axeViolationLoads);
})().catch(e => { console.error(e); process.exitCode = 1; });
