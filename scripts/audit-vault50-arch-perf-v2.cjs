#!/usr/bin/env node
'use strict';
/* Vault 5.0 architecture/cache/performance audit v2.
 * Local static-server Playwright pages (external hosts aborted) plus Node measurements.
 * Usage: node scripts/audit-vault50-arch-perf-v2.cjs [--json=path] [--write]
 * Note: browser launch needs system Chromium libraries; in this environment set
 * FONTCONFIG_FILE and LD_LIBRARY_PATH for the locally extracted browser libraries.
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const cp = require('node:child_process');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');
const ROOT = path.join(__dirname, '..');
const PORT = 5291;
const LEAGUE = '1313454100225990656';
const PAGES = [
  ['index', '/index.html'],
  ['market', '/market.html?league_id=' + LEAGUE],
  ['player_rankings', '/player_rankings.html?league_id=' + LEAGUE],
  ['trade', '/trade.html?league_id=' + LEAGUE],
  ['managers', '/managers.html?league_id=' + LEAGUE]
];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

function median(xs) { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; }

async function cacheChecks() {
  const checks = [];
  const ok = (name, cond, detail) => checks.push({ name, ok: !!cond, detail: detail === undefined ? null : detail });
  {
    const { createPublicJsonCache } = require('../vault-data-cache');
    const calls = [];
    let now = 1000;
    const fixture = async (url, opts) => {
      calls.push(url);
      if (url.includes('fail')) { const e = new Error('network down'); throw e; }
      if (url.includes('503')) return new Response('unavailable', { status: 503, headers: { 'content-type': 'text/plain' } });
      return new Response(JSON.stringify({ url, n: calls.length }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const cache = createPublicJsonCache({ fetchImpl: fixture, now: () => now, ttlMs: 50, maxEntries: 2 });
    try {
      const [a, b, c] = await Promise.all([cache.response('a.json'), cache.response('a.json'), cache.response('a.json')]);
      const parsed = await Promise.all([a.json(), b.json(), c.json()]);
      ok('shared cache deduplicates concurrent requests', calls.filter(x => x === 'a.json').length === 1 && parsed.every(x => x.url === 'a.json'), { calls: calls.length });
      const d = await cache.json('a.json');
      ok('cached response bodies stay independent and parsed values match', d.url === 'a.json' && calls.filter(x => x === 'a.json').length === 1, { calls: calls.length });
      now += 51;
      await cache.json('a.json');
      ok('expired TTL entry refetches', calls.filter(x => x === 'a.json').length === 2, { calls: calls.length });
      await cache.json('b.json'); await cache.json('c.json');
      const before = calls.length;
      await cache.json('a.json');
      ok('bounded LRU evicts older entry', calls.length === before + 1 && cache.stats().entries <= 2, cache.stats());
      const f1 = calls.length;
      const r503 = await cache.response('503.json');
      await cache.response('503.json');
      ok('non-OK response is returned explicitly and not cached', r503.status === 503 && calls.length === f1 + 2, { calls: calls.length - f1 });
      let fail1 = false, fail2 = false;
      try { await cache.json('fail.json'); } catch { fail1 = true; }
      try { await cache.json('fail.json'); } catch { fail2 = true; }
      ok('network failure rejects and is retried, never cached', fail1 && fail2 && calls.filter(x => x === 'fail.json').length === 2, { calls: calls.filter(x => x === 'fail.json').length });
    } catch (e) { ok('shared cache contract checks executed', false, String(e && e.message || e)); }
    // market-data integration: Vault.fetchKtcTrades explicit unavailable + one in-flight request.
    try {
      const src = fs.readFileSync(path.join(ROOT, 'market-data.js'), 'utf8');
      const requested = [];
      let online = true;
      const fetchMock = async url => {
        requested.push(url);
        if (!online) return new Response('offline', { status: 503, headers: { 'content-type': 'text/plain' } });
        return new Response(JSON.stringify({ updated: '2026-12-31', total: 1, dates: ['2026-12-30'], trades: [[0, 12, 3, 0, 7, [1], [2]]] }), { status: 200, headers: { 'content-type': 'application/json' } });
      };
      const Vault = {
        _tradeEpoch: 0, tradeFormatSig: () => ({ qbs: 1 }), ktcTepSuffix: () => '',
        fetchGradeValues: async () => null, fetchKtcValues: async () => ({ players: [], picks: [] }),
        publicDataResponse: async () => { throw new Error('unused'); }
      };
      Vault.fetchKtcTrades = async qbs => {
        const url = 'data/ktc-trades-' + (qbs === 2 ? 'sf' : 'oneQB') + '.json';
        const res = await Vault.publicDataResponse(url);
        if (!res.ok) return { trades: [] };
        const s = await res.json();
        return { updated: s.updated, count: s.total, trades: s.trades.map(([d, teams, ppr, tep, starters, t1, t2]) => ({ date: s.dates[d], teams, qbs, ppr, tep, starters, t1: t1.map(String), t2: t2.map(String) })) };
      };
      const sandbox = { Vault, console, fetch: fetchMock, Response, Headers, AbortSignal, AbortController, Date, Math, Map, Set, JSON, Promise, Object, Array, Number, String, Error, WeakMap, WeakSet, Symbol, RegExp, Boolean, isFinite, parseFloat, parseInt, setTimeout, clearTimeout };
      vm.createContext(sandbox);
      vm.runInContext(src + '\n;this.__api={marketLoad,PublicJsonCache};', sandbox, { filename: 'market-data.js' });
      const [t1, t2] = await Promise.all([Vault.fetchKtcTrades(2), Vault.fetchKtcTrades(2)]);
      ok('wrapped fetchKtcTrades shares concurrent calls and preserves rows', t1.trades.length === 1 && t2.trades[0].date === '2026-12-30' && requested.filter(u => u.includes('ktc-trades-sf')).length === 1, { requested });
      Vault._tradeEpoch = 1; online = false;
      let explicit = false, msg = '';
      try { await Vault.fetchKtcTrades(2); } catch (e) { explicit = e && e.unavailable === true; msg = String(e && e.message || e); }
      ok('missing KTC trades throws explicit unavailable error instead of empty pool', explicit && /KTC trades unavailable/.test(msg), msg);
      online = true;
      const recovered = await Vault.fetchKtcTrades(2);
      ok('failed KTC trades call is not cached and recovers on retry', recovered.trades.length === 1, { requested: requested.filter(u => u.includes('ktc-trades-sf')).length });
      const beforeEpoch = requested.filter(u => u.includes('ktc-trades-sf')).length;
      Vault._tradeEpoch = 2;
      await Vault.fetchKtcTrades(2);
      ok('epoch refresh refetches KTC trades instead of serving stale cache', requested.filter(u => u.includes('ktc-trades-sf')).length === beforeEpoch + 1, { beforeEpoch });
      const [r1, r2] = await Promise.all([Vault.publicDataResponse('data/market-history/peer-baseline.json'), Vault.publicDataResponse('data/market-history/peer-baseline.json')]);
      const [j1, j2] = await Promise.all([r1.json(), r2.json()]);
      ok('publicDataResponse shares in-flight request and returns independent bodies', j1 && j2 && requested.filter(u => u.includes('peer-baseline')).length === 1, { requested: requested.filter(u => u.includes('peer-baseline')).length });
      const beforeRefresh = requested.filter(u => u.includes('peer-baseline')).length;
      Vault._tradeEpoch = 3;
      const refreshed = await Vault.publicDataResponse('data/market-history/peer-baseline.json');
      ok('epoch refresh invalidates cached public responses', refreshed.ok && requested.filter(u => u.includes('peer-baseline')).length === beforeRefresh + 1, { beforeRefresh });
    } catch (e) { ok('market-data cache integration checks executed', false, String(e && e.message || e)); }
  }
  return checks;
}

async function nodeMetrics() {
  const { loadVault } = require('./lib-market');
  const runs = [];
  for (let i = 0; i < 9; i++) {
    if (global.gc) global.gc();
    const before = process.memoryUsage().heapUsed;
    const t = performance.now();
    loadVault();
    const ms = performance.now() - t;
    const after = process.memoryUsage().heapUsed;
    runs.push({ ms: Math.round(ms * 1000) / 1000, heapDeltaMiB: Math.round((after - before) / 1048576 * 100) / 100 });
  }
  const parse = {};
  for (const f of ['data/grade-values.json', 'data/ktc-values.json', 'data/sleeper-players.json', 'data/market-history/recent-sf.json', 'data/market-history/peer-baseline.json', 'data/history/player-stats.json']) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    const bytes = fs.readFileSync(p);
    const times = [];
    let entries = 0;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      const doc = JSON.parse(bytes.toString('utf8'));
      times.push(performance.now() - t);
      entries = doc && typeof doc === 'object' ? Object.keys(doc).length : 0;
    }
    parse[f] = { rawBytes: bytes.length, gzipBytes: zlib.gzipSync(bytes).length, parseMedianMs: Math.round(median(times) * 1000) / 1000, topLevelKeys: entries };
  }
  const sizes = {};
  for (const f of ['vault-core.js', 'market-data.js', 'player-card.js', 'vault-public-data.js', 'vault-data-cache.js']) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) { const b = fs.readFileSync(p); sizes[f] = { rawBytes: b.length, gzipBytes: zlib.gzipSync(b).length }; }
  }
  return { node: process.version, loadVaultRuns: runs, loadVaultMedianMs: median(runs.map(r => r.ms)), loadVaultMedianHeapDeltaMiB: median(runs.map(r => r.heapDeltaMiB)), parse, moduleSizes: sizes };
}

async function main() {
  const jsonArg = process.argv.find(a => a.startsWith('--json='));
  const outPath = jsonArg ? jsonArg.slice('--json='.length) : null;
  const baselineArg = process.argv.find(a => a.startsWith('--baseline='));
  const baselineRef = baselineArg ? baselineArg.slice('--baseline='.length) : null;
  const baselineFiles = new Map();
  const baselineFile = rel => {
    if (!baselineRef) return null;
    if (!baselineFiles.has(rel)) {
      try { baselineFiles.set(rel, cp.execFileSync('git', ['show', baselineRef + ':' + rel], { cwd: ROOT, maxBuffer: 32 << 20 })); }
      catch { baselineFiles.set(rel, null); }
    }
    return baselineFiles.get(rel);
  };
  const write = process.argv.includes('--write');
  const node = await nodeMetrics();
  let chromium;
  try { ({ chromium } = require('playwright')); }
  catch (e) { throw new Error('Playwright is not installed. Run npm ci first.'); }
  const server = http.createServer((req, res) => {
    try {
      const route = decodeURIComponent((req.url || '/').split('?')[0]);
      const target = path.resolve(ROOT, '.' + route);
      if (!target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
      const rel = path.relative(ROOT, target).split(path.sep).join('/');
      const baselineBody = baselineFile(rel);
      const body = baselineBody != null ? baselineBody : fs.readFileSync(target);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'text/plain', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(PORT, '127.0.0.1', resolve); });
  const origin = 'http://127.0.0.1:' + PORT;
  const localLibs = '/tmp/browserlibs/usr/lib/x86_64-linux-gnu';
  if (fs.existsSync(localLibs) && !(process.env.LD_LIBRARY_PATH || '').includes(localLibs)) process.env.LD_LIBRARY_PATH = [localLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  if (fs.existsSync('/tmp/browserlibs/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/browserlibs/fonts.conf';
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const pages = {};
  try {
    for (const [name, url] of PAGES) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
      await ctx.addInitScript(([lid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, '1'); } catch {} }, [LEAGUE]);
      const page = await ctx.newPage();
      const requests = [];
      const errors = [];
      page.on('request', r => { const u = r.url(); if (u.startsWith(origin)) requests.push(u.replace(origin, '')); });
      page.on('pageerror', e => errors.push((e.message || String(e)).slice(0, 160)));
      await page.route('https://api.sleeper.app/**', r => r.abort());
      await page.route('https://fonts.googleapis.com/**', r => r.abort());
      await page.route('https://fonts.gstatic.com/**', r => r.abort());
      await page.route('https://vault-public-data.jacob-palmer60.workers.dev/**', r => r.abort());
      await page.goto(origin + url, { waitUntil: 'load', timeout: 30000 }).catch(e => errors.push('goto ' + e.message.slice(0, 80)));
      await page.waitForTimeout(1800);
      const beforeProbe = requests.length;
      const probe = await page.evaluate(async () => {
        const t0 = performance.now();
        const out = {};
        if (typeof Vault !== 'undefined' && Vault) {
          try {
            const vals = await Promise.all([Vault.fetchKtcValues(), Vault.fetchKtcValues(), Vault.fetchKtcTrades(2), Vault.fetchKtcTrades(2)]);
            out.ktcValues = vals.slice(0, 2).map(v => !!(v && (v.players || v.updated)));
            out.ktcTrades = vals.slice(2).map(v => Array.isArray(v && v.trades) ? v.trades.length : null);
            const pr = await Promise.all([Vault.publicDataResponse('data/market-history/peer-baseline.json'), Vault.publicDataResponse('data/market-history/peer-baseline.json'), Vault.publicDataResponse('data/market-history/peer-baseline.json')]);
            out.publicResponseBodies = await Promise.all(pr.map(r => r.json().then(j => !!(j && typeof j === 'object'))));
          } catch (e) { out.ktcError = String(e && e.message || e); }
        }
        out.ms = Math.round((performance.now() - t0) * 100) / 100;
        return out;
      }).catch(e => ({ error: String(e && e.message || e) }));
      await page.waitForTimeout(300);
      const dedupeRequests = requests.slice(beforeProbe);
      const metrics = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] || {};
        const res = performance.getEntriesByType('resource').filter(r => r.name.startsWith(location.origin));
        const byUrl = {};
        for (const r of res) {
          const key = r.name.replace(location.origin, '');
          byUrl[key] = byUrl[key] || { n: 0, transfer: 0, encoded: 0, decoded: 0 };
          byUrl[key].n++; byUrl[key].transfer += r.transferSize || 0; byUrl[key].encoded += r.encodedBodySize || 0; byUrl[key].decoded += r.decodedBodySize || 0;
        }
        let interactionMs = null;
        try {
          const btn = [...document.querySelectorAll('button,a[href]')].find(el => el.offsetParent !== null);
          if (btn) { const s = performance.now(); btn.click(); interactionMs = Math.round((performance.now() - s) * 100) / 100; }
        } catch {}
        return {
          dclMs: nav.domContentLoadedEventEnd || null, loadMs: nav.loadEventEnd || null,
          heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1024 / 1024 * 100) / 100 : null,
          resourceCount: res.length, encodedBytes: res.reduce((s, r) => s + (r.encodedBodySize || 0), 0), transferBytes: res.reduce((s, r) => s + (r.transferSize || 0), 0),
          byUrl, interactionMs, visibleText: (document.body && document.body.innerText || '').length
        };
      });
      const beforeProbeSet = new Set(requests.slice(0, beforeProbe));
      const duplicateRequests = Object.entries(requests.reduce((m, x) => (m[x] = (m[x] || 0) + 1, m), {})).filter(([, n]) => n > 1);
      const local = [...new Set(requests)].filter(x => !x.includes('/favicon'));
      pages[name] = {
        url, totalLocalDocs: requests.length, uniqueLocalDocs: local.length, jsDocs: local.filter(x => x.includes('.js')).length,
        jsonResources: Object.keys(metrics.byUrl).filter(x => x.includes('.json')).map(x => x.split('?')[0]).sort(),
        duplicateRequests, resourceCount: metrics.resourceCount, encodedBytes: metrics.encodedBytes, transferBytes: metrics.transferBytes,
        dclMs: metrics.dclMs, loadMs: metrics.loadMs, heapMB: metrics.heapMB, interactionMs: metrics.interactionMs, visibleText: metrics.visibleText,
        dedupeProbe: { ...probe, addedLocalRequests: dedupeRequests, addedUnique: [...new Set(dedupeRequests)].length },
        errors: errors.slice(0, 8), perResource: metrics.byUrl
      };
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  const result = {
    schema: 'vault50-arch-perf-v2', generatedAt: new Date().toISOString(), kind: 'local synthetic Node + Chromium static-server lab (external hosts aborted)',
    baselineRef: baselineRef || null,
    origin, viewport: { width: 1280, height: 900 }, browser: browser.version ? browser.version() : null,
    pages, node, checks: await cacheChecks(),
    limitations: [
      'Local static server; external Sleeper/fonts/Worker hosts aborted; pages load local assets and JSON only.',
      'Single-run local wall times, memory and interaction samples; not production field or CDN measurements.',
      'Synthetic fixed league id; not a live league acceptance or pricing change.',
      'Request counts include browser cache disabled by local Cache-Control: no-store. Pass --baseline=<git-ref> to serve that ref for every requested asset/page; compare separate before/after receipts.'
    ]
  };
  const json = JSON.stringify(result, null, 2) + '\n';
  if (outPath) fs.writeFileSync(outPath, json);
  if (write) fs.writeFileSync(path.join(ROOT, 'docs/audit/vault50/arch-perf-v2.json'), json);
  if (!outPath && !write) process.stdout.write(json);
  else console.log('Wrote ' + (outPath || 'docs/audit/vault50/arch-perf-v2.json'));
}
main().catch(e => { console.error(e); process.exit(1); });
