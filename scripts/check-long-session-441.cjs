#!/usr/bin/env node
'use strict';
/* Vault 4.4.1 repeated-interaction / long-session browser check.
   Runs deterministic local routes only (no real league or external calls), exercises
   repeated filters, archive searches, diagnostics panels and cross-page navigation,
   and records heap/DOM/latency metrics where the browser supports them. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'chromium';
const outArgIndex = process.argv.indexOf('--out');
const outPath = outArgIndex >= 0 ? process.argv[outArgIndex + 1] : null;
const root = path.resolve(__dirname, '..');
const leagueId = '123', season = String(new Date().getUTCFullYear());
const origin = 'http://127.0.0.1:5191';

async function launch() {
  const pw = require('playwright');
  const launchOpts = engine === 'chromium'
    ? { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] }
    : {};
  return pw[engine].launch(launchOpts);
}

async function run() {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(25000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.addInitScript(() => { try { localStorage.setItem('vault_my_team_123', '1'); } catch {} });
  const format = [2, 0, 1, 10], trade = ['2025-02-01', 'L', ['11'], ['22']];
  await page.route('**/*', async route => {
    const u = new URL(route.request().url()), p = u.pathname;
    if (u.origin === origin) requests.push(p);
    const json = data => route.fulfill({ json: data, headers: { 'Access-Control-Allow-Origin': '*' } });
    if (u.hostname === 'api.sleeper.app') {
      const id = p.split('/')[3];
      if (p === '/v1/state/nfl') return json({ season, week: 1 });
      if (p.endsWith('/users')) return json([]);
      if (p.endsWith('/rosters')) return json(Array.from({ length: 10 }, (_, i) => ({ roster_id: i + 1, owner_id: null, players: [String(i + 1)], starters: [], settings: { wins: 0, ties: 0, losses: 0, fpts: 0 } })));
      if (p === '/v1/league/' + id) return json({ league_id: id, name: 'QA ' + id, season, status: 'pre_draft', total_rosters: 10, settings: { type: 2, playoff_teams: 6, playoff_week_start: 15, draft_rounds: 4 }, roster_positions: ['QB', 'SUPER_FLEX', 'BN'], scoring_settings: { rec: 1 } });
      return json([]);
    }
    if (u.origin !== origin) return route.abort();
    if (p.endsWith('/data/market-history/recent-sf.json')) return json({ names: { 11: ['First Receiver'], 22: ['Second Player'] }, trades: [['2025-02-01', [['11', 100]], [['22', 120]], [2, 0, 10]]] });
    if (p.endsWith('/data/market-history/player-history.json')) return json({ players: { 'first receiver': { pos: 'WR', m: [['2025-01', 2, 1, null]] }, 'second player': { pos: 'RB', m: [['2024-01', 1, 1, 5]] } } });
    if (p.includes('/archive-lookup/')) return json({ schema: 1, season: p.slice(-9, -5), assets: { 11: [null, [1, [[trade[0], format, ...trade.slice(2)]]]], 22: [null, [1, []]] }, counterparties: { schema: 1, assets: ['11', '22'], rows: [[0, 1, 0, 0, 1, 1]] } });
    const file = path.resolve(root, '.' + p);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    return route.fulfill({ path: file });
  });
  const l = s => page.locator(s);
  const click = s => l(s).click();
  const wait = async (s, t) => {
    try { await page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [s, t]); }
    catch (e) { throw new Error(s + ' expected ' + t + ', got ' + (await l(s).textContent()).slice(0, 160) + ' errors=' + errors.join(' | '), { cause: e }); }
  };
  const sample = async () => page.evaluate(() => {
    if (typeof window.gc === 'function') { try { window.gc(); } catch {} }
    const m = performance.memory;
    return {
      heapMB: m && Number.isFinite(m.usedJSHeapSize) ? Math.round((m.usedJSHeapSize / 1048576) * 100) / 100 : null,
      domNodes: document.querySelectorAll('*').length,
      textChars: document.body ? document.body.innerText.length : 0
    };
  });
  const latencies = [];
  const timed = async fn => { const t0 = performance.now(); await fn(); const ms = performance.now() - t0; latencies.push(ms); return ms; };
  const samples = [];
  const go = (file) => page.goto(origin + '/' + file + '.html?league_id=' + leagueId, { waitUntil: 'domcontentloaded' });

  // Warm route and first page.
  await timed(() => go('trade_database'));
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Updated'));
  await l('#archiveA').fill('First Receiver');
  await l('#archiveB').fill('Second Player');
  await l('#archiveFormat').selectOption('sf');
  await timed(() => click('#archiveGo'));
  await wait('#archiveStatus', '1 matching');
  samples.push(await sample());

  // Sustained same-page interactions: filters, archive searches and team-size toggles.
  const CYCLES = 12;
  for (let cycle = 0; cycle < CYCLES; cycle++) {
    for (const v of ['Pick', '7000', '3']) await timed(() => click(`#dbFilters [data-v="${v}"]`));
    await l('#archiveTeams').selectOption('12');
    await timed(() => click('#archiveGo'));
    await wait('#archiveStatus', '0 matching');
    await l('#archiveTeams').selectOption('10');
    await timed(() => l('#archiveA').press('Enter'));
    await wait('#archiveStatus', '1 matching');
    await timed(() => l('#dbFilters [aria-pressed="true"][data-v]:not([data-v=""])').first().click());
    if (cycle % 4 === 3) samples.push(await sample());
  }

  // Cross-page navigation and repeated diagnostics panel interactions.
  for (let cycle = 0; cycle < 4; cycle++) {
    await timed(() => go('status'));
    await wait('#status', 'Counts checked');
    for (const key of ['values', 'trades', 'formats', 'research']) {
      await timed(() => click(`[data-diagnostic="${key}"]>summary`));
      await wait(`[data-diagnostic="${key}"]>p`, 'Checked');
      await timed(() => click(`[data-diagnostic="${key}"]>summary`));
    }
    await timed(() => go('trade_database'));
    await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Updated'));
    await l('#archiveA').fill('First Receiver');
    await l('#archiveB').fill('Second Player');
    await l('#archiveFormat').selectOption('sf');
    await timed(() => click('#archiveGo'));
    await wait('#archiveStatus', 'matching');
    if (cycle % 2 === 1) samples.push(await sample());
  }
  samples.push(await sample());
  const heaps = samples.map(s => s.heapMB).filter(v => v != null);
  const heapStart = heaps.length ? heaps[0] : null;
  const heapMin = heaps.length ? Math.min(...heaps) : null;
  const heapEnd = heaps.length ? heaps[heaps.length - 1] : null;
  const heapGrowth = heaps.length ? Math.round((heapEnd - heapMin) * 100) / 100 : null;
  const domNodesMax = Math.max(...samples.map(s => s.domNodes));
  const textCharsMax = Math.max(...samples.map(s => s.textChars));
  const maxLatencyMs = Math.round(Math.max(...latencies));
  const p95LatencyMs = Math.round([...latencies].sort((a, b) => a - b)[Math.floor(latencies.length * 0.95)]);
  const interactionCount = latencies.length;
  const totalMs = Math.round(latencies.reduce((a, b) => a + b, 0));
  const result = {
    schema: 'vault-browser-session-441-v1',
    generated: new Date().toISOString(),
    engine, url: origin + '/trade_database.html?league_id=' + leagueId,
    fixture: 'deterministic local routes; no real league or external calls',
    cycles: CYCLES, navigationCycles: 4, interactionCount,
    totalInteractionMs: totalMs, p95LatencyMs, maxLatencyMs,
    domNodesMax, textCharsMax,
    heapSupported: heaps.length > 0, heapStartMB: heapStart, heapMinMB: heapMin, heapEndMB: heapEnd, heapGrowthMB: heapGrowth,
    samples, pageErrors: errors, localRequestCount: requests.length,
    budgets: { maxDomNodes: 8000, maxHeapGrowthMB: 24, maxInteractionMs: 10000, maxPageErrors: 0 }
  };
  try { assert.equal(errors.length, 0, 'page errors: ' + errors.join(' | ')); assert.ok(domNodesMax <= 8000, 'DOM nodes bounded: ' + domNodesMax); assert.ok(textCharsMax <= 300000, 'rendered text bounded: ' + textCharsMax); if (heapGrowth != null) assert.ok(heapGrowth <= 24, 'heap growth bounded: ' + heapGrowth + 'MB'); assert.ok(maxLatencyMs <= 10000, 'interaction latency bounded: ' + maxLatencyMs + 'ms'); assert.ok(interactionCount >= 60, 'sustained interactions executed'); assert.ok(requests.length < 2500, 'network requests bounded: ' + requests.length); } finally { await browser.close(); }
  if (outPath) { fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true }); fs.writeFileSync(path.resolve(outPath), JSON.stringify(result, null, 2) + '\n'); }
  console.log(`PASS ${engine} long-session: ${interactionCount} interactions, p95 ${p95LatencyMs}ms, max ${maxLatencyMs}ms, DOM max ${domNodesMax}, heap ${heapStart == null ? 'not supported' : heapStart + 'MB -> ' + heapEnd + 'MB (growth ' + heapGrowth + 'MB)'}, errors 0`);
}

run().catch(e => { console.error(e); process.exit(1); });
