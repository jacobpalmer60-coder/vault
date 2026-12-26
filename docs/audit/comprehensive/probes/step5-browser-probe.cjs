#!/usr/bin/env node
'use strict';
/* Step 5 browser audit probe (local static server + Playwright Chromium).
   Phases: sweep | populated | states. Output is a JSON fragment per invocation.
   Synthetic/local lab only: Sleeper reads are the public League of Gold via the browser;
   edge Worker calls are forced to 503 so the client falls back to local data files.
   No writes to Sleeper or any external service. */
const fs = require('fs'), path = require('path'), http = require('http'), zlib = require('zlib');
const pw = require('playwright');
const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const AXE = path.join(ROOT_DIR, 'node_modules', 'axe-core', 'axe.min.js');
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = a.match(/^--([^=]+)=?(.*)$/); return m ? [m[1], m[2] || '1'] : [a, true]; }));
const ROOT = path.resolve(args.root || '.audit-tmp/main');
const LABEL = args.label || 'main';
const PHASE = args.phase || 'sweep';
const OUT = path.resolve(args.out || path.join(ROOT_DIR, 'docs/audit/comprehensive/probes/results', `step5-${LABEL}-${PHASE}${args.width ? '-' + args.width : ''}.json`));
const SHOTS = args.shots ? path.resolve(args.shots) : null;
const ONLY_WIDTH = args.width ? Number(args.width) : null;
const LEAGUE = '1313454100225990656', TEAM = '1';
const ALL_WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1920];
const KEY = new Set(['index.html', 'today.html', 'trade.html', 'trade_grades.html', 'managers.html', 'team-analyzer.html', 'draft.html', 'app.html', 'transition.html']);
const SHOT_390 = new Set(['index.html', 'today.html', 'trade.html', 'trade_grades.html', 'managers.html', 'team-analyzer.html', 'draft.html', 'app.html', 'market.html', 'player_rankings.html', 'transition.html', 'compare.html']);
const SHOT_1280 = new Set(['index.html', 'today.html', 'trade.html', 'trade_grades.html', 'managers.html', 'transition.html']);
const NO_LEAGUE = new Set(['index.html', 'how_we_grade.html', 'proof.html', 'patch_notes.html', 'offline.html', 'status.html']);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.gz': 'application/gzip', '.webmanifest': 'application/manifest+json' };
const GZ_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml', '.webmanifest']);
const pages = fs.readdirSync(ROOT).filter(f => f.endsWith('.html')).sort();
const sleep = ms => new Promise(r => setTimeout(r, ms));

function staticServer(root) {
  const gzCache = new Map();
  const server = http.createServer((req, res) => {
    try {
      const route = decodeURIComponent((req.url || '/').split('?')[0]);
      let rel = route.replace(/^\/+/, '');
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const target = path.resolve(root, rel);
      if (!target.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
      const ext = path.extname(target).toLowerCase();
      const body = fs.readFileSync(target);
      const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' };
      if (GZ_EXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 1024) {
        let gz = gzCache.get(target);
        if (!gz) { gz = zlib.gzipSync(body, { level: 6 }); gzCache.set(target, gz); }
        headers['Content-Encoding'] = 'gzip'; headers['Vary'] = 'Accept-Encoding';
        res.writeHead(200, headers); res.end(gz);
      } else { res.writeHead(200, headers); res.end(body); }
    } catch { if (!res.headersSent) res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('not found'); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, origin: 'http://127.0.0.1:' + server.address().port })));
}

function metricsInPage() {
  const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const txt = el => (el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const desc = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const doc = document.documentElement;
  const bodyText = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
  const overflow = { scrollWidth: doc.scrollWidth, innerWidth: innerWidth, over: doc.scrollWidth > innerWidth + 1, offenders: [], offenderCount: 0 };
  if (overflow.over) {
    const cand = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.left < -1) cand.push({ sel: desc(el), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), text: txt(el).slice(0, 30) });
    }
    cand.sort((a, b) => Math.max(b.right - innerWidth, 0) - Math.max(a.right - innerWidth, 0));
    overflow.offenderCount = cand.length; overflow.offenders = cand.slice(0, 6);
  }
  const controls = [...document.querySelectorAll('button, summary, select, textarea, input:not([type="hidden"]), [role="button"], [role="tab"], [role="switch"]')].filter(vis);
  const small24 = [], small44 = [];
  for (const el of controls) {
    const r = el.getBoundingClientRect(); const item = { sel: desc(el), text: txt(el), w: Math.round(r.width), h: Math.round(r.height) };
    if (r.width < 24 || r.height < 24) small24.push(item);
    if (r.width < 44 || r.height < 44) small44.push(item);
  }
  const links = [...document.querySelectorAll('a[href]')].filter(vis);
  const linkSmall = [];
  let inlineExempt = 0;
  for (const el of links) {
    const r = el.getBoundingClientRect(); if (r.width >= 24 && r.height >= 24) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline' && el.closest('p, li, td, th, span, summary, label')) { inlineExempt++; continue; }
    linkSmall.push({ sel: desc(el), text: txt(el), w: Math.round(r.width), h: Math.round(r.height) });
  }
  let tiny = 0, tinySamples = [], textEls = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  while (walker.nextNode()) {
    const el = walker.currentNode; if (!el.tagName || !vis(el)) continue;
    let hasText = false; for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim().length > 1) { hasText = true; break; }
    if (!hasText) continue;
    textEls++;
    const fs = parseFloat(getComputedStyle(el).fontSize) || 0;
    if (fs < 12) { tiny++; if (tinySamples.length < 5) tinySamples.push({ sel: desc(el), fs: fs.toFixed(1), text: txt(el).slice(0, 30) }); }
  }
  const imgs = [...document.querySelectorAll('img')].filter(vis);
  const h1 = [...document.querySelectorAll('h1')].filter(vis).map(e => txt(e));
  const h2 = [...document.querySelectorAll('h2')].filter(vis).map(e => txt(e));
  const internal = [...new Set([...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h && !/^(https?:|mailto:|tel:|#|javascript:|data:)/i.test(h)).map(h => h.split(/[?#]/)[0]).filter(h => /\.html$/i.test(h)))];
  const staleWords = (bodyText.match(/\b(stale|device fallback|offline|unavailable|could not|couldn't|failed|error)\b/gi) || []).length;
  const loadingVisible = /(Loading…|Loading\.\.\.|Reading every season|Loading league|please wait)/i.test(bodyText);
  const small44sort = small44.slice(0, 10);
  const focusables = [...document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter(vis).length;
  return {
    title: document.title, lang: doc.lang || null, bodyTextLen: bodyText.length, nodes: document.getElementsByTagName('*').length,
    overflow, controls: controls.length, small24Count: small24.length, small24: small24.slice(0, 8), small44Count: small44.length, small44: small44sort,
    links: links.length, linkSmallCount: linkSmall.length, linkSmall: linkSmall.slice(0, 8), linkSmallInlineExempt: inlineExempt,
    tinyTextCount: tiny, tinyTextElements: textEls, tinySamples,
    h1, h2: h2.slice(0, 4), h1Count: h1.length, images: imgs.length, imagesNoAlt: imgs.filter(i => !i.hasAttribute('alt')).length,
    details: document.querySelectorAll('details').length, tables: document.querySelectorAll('table').length, canvases: document.querySelectorAll('canvas').length,
    ariaLive: document.querySelectorAll('[aria-live]').length, hasMain: !!document.querySelector('main,[role="main"]'), hasNav: !!document.querySelector('nav,[role="navigation"]'),
    focusables, staleWords, loadingVisible, internalLinks: internal,
    keywords: { LeagueOfGold: bodyText.includes('League of Gold'), draft: /Draft/i.test(bodyText), noLeague: /(Connect your league|Enter your league|no league|Choose a league)/i.test(bodyText), stale: /stale|device fallback/i.test(bodyText) },
    bodySample: bodyText.slice(0, 220)
  };
}

async function perfInPage() {
  const n = performance.getEntriesByType('navigation')[0] || {};
  const res = performance.getEntriesByType('resource');
  const byType = {}; let transfer = 0;
  for (const r of res) {
    const k = r.initiatorType || 'other'; byType[k] = byType[k] || { n: 0, transfer: 0 };
    byType[k].n++; const t = r.transferSize || 0; byType[k].transfer += t; transfer += t;
  }
  const m = performance.memory || {};
  return { dcl: Math.round(n.domContentLoadedEventEnd || 0), load: Math.round(n.loadEventEnd || 0), responseEnd: Math.round(n.responseEnd || 0), resources: res.length, transferBytes: transfer, navBytes: n.transferSize || 0, byType, heapUsed: m.usedJSHeapSize || null, heapTotal: m.totalJSHeapSize || null };
}

async function runAxe(page) {
  try {
    await page.addScriptTag({ path: AXE });
    return await page.evaluate(async () => {
      const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'] }, resultTypes: ['violations', 'incomplete'] });
      const map = v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ').slice(0, 120)) });
      return { violations: r.violations.map(map), incomplete: r.incomplete.map(map).slice(0, 15), incompleteCount: r.incomplete.length };
    });
  } catch (e) { return { error: String(e && e.message || e).slice(0, 200) }; }
}

function wire(page, rec) {
  page.on('pageerror', e => rec.pageErrors.push(String(e.message || e).slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error' && !/CORS|ERR_FAILED|workers\.dev|Failed to load resource|net::ERR|status of 4\d\d|status of 5\d\d|the server responded/i.test(m.text())) rec.consoleErrors.push(m.text().slice(0, 200)); });
  page.on('dialog', d => d.dismiss().catch(() => {}));
  page.on('request', r => { rec.requests++; const u = r.url(); if (u.startsWith('https://vault-public-data.') || u.includes('workers.dev')) rec.workerRequested = true; });
  page.on('requestfailed', r => { rec.failedRequests++; if (rec.failed.length < 8) rec.failed.push((r.url().split('?')[0]).slice(0, 120) + ' :: ' + (r.failure()?.errorText || '')); });
  page.on('response', r => { if (r.status() >= 400) { rec.httpErrors++; if (rec.httpErrorList.length < 8) rec.httpErrorList.push(r.status() + ' ' + r.url().split('?')[0].slice(0, 120)); } });
  return rec;
}
const newRec = () => ({ requests: 0, failedRequests: 0, httpErrors: 0, failed: [], httpErrorList: [], pageErrors: [], consoleErrors: [], workerRequested: false });

function routeExternal(route) {
  const u = new URL(route.request().url());
  if (u.hostname === 'vault-public-data.jacob-palmer60.workers.dev') return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"audit forced edge unavailable"}' });
  if (/fonts\.googleapis\.com|fonts\.gstatic\.com|cloudflareinsights\.com|google-analytics\.com|googletagmanager\.com|gstatic\.com/.test(u.hostname)) return route.abort();
  if (u.hostname === 'api.sleeper.app') return route.continue();
  if (u.hostname === 'jacobpalmer60-coder.github.io' && u.pathname.startsWith('/vault/')) {
    try { const rel = decodeURIComponent(u.pathname.slice('/vault/'.length)); const target = path.resolve(ROOT, rel); if (!target.startsWith(ROOT + path.sep)) return route.fulfill({ status: 403, body: '' }); const body = fs.readFileSync(target); const ext = path.extname(target).toLowerCase(); return route.fulfill({ status: 200, contentType: MIME[ext] || 'application/octet-stream', body }); }
    catch { return route.fulfill({ status: 404, body: '' }); }
  }
  return route.abort();
}

async function settle(page, isLeague, maxMs) {
  try { await page.waitForLoadState('domcontentloaded', { timeout: 15000 }); } catch {}
  try { await page.waitForLoadState('load', { timeout: 5000 }); } catch {}
  if (isLeague) {
    await page.waitForFunction(() => { const t = document.body?.innerText || ''; return t.length > 250 && /League of Gold/i.test(t); }, null, { timeout: maxMs || 8000 }).catch(() => {});
    await page.waitForFunction(() => { const t = document.body?.innerText || ''; return !/(Loading|Reading every season|Reading trade history|Checking)/i.test(t); }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1300);
  } else { await page.waitForTimeout(700); }
}

async function phaseSweep(browser, origin) {
  const out = { schema: 'vault-audit-step5-sweep-v1', label: LABEL, widths: ALL_WIDTHS, pages: {}, byWidth: {} };
  for (const w of ALL_WIDTHS) {
    if (ONLY_WIDTH && w !== ONLY_WIDTH) continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, locale: 'en-US' });
    await ctx.route('**/*', route => { const u = new URL(route.request().url()); if (u.origin === origin) return route.continue(); return route.abort(); });
    const widthPages = pages.filter(p => ALL_WIDTHS.includes(w) && (KEY.has(p) || [320, 768, 1280, 1920].includes(w)));
    out.byWidth[w] = { tested: widthPages.length, overflow: [] };
    for (const p of widthPages) {
      const rec = newRec(); const page = await ctx.newPage(); wire(page, rec);
      try {
        await page.goto(origin + '/' + p, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(350);
        const m = await page.evaluate(metricsInPage);
        out.pages[p] = out.pages[p] || {}; out.pages[p][w] = { overflow: m.overflow.scrollWidth > m.overflow.innerWidth + 1, scrollWidth: m.overflow.scrollWidth, innerWidth: m.overflow.innerWidth, top: m.overflow.offenders.slice(0, 3), links: m.links, controls: m.controls, textLen: m.bodyTextLen, loadingVisible: m.loadingVisible, pageErrors: rec.pageErrors.slice(0, 3), consoleErrors: rec.consoleErrors.slice(0, 2), overflowOffenders: m.overflow.offenders.slice(0, 2) };
        if (m.overflow.scrollWidth > m.overflow.innerWidth + 1) out.byWidth[w].overflow.push({ page: p, offenders: m.overflow.offenders.slice(0, 2), extra: m.overflow.offenderCount });
      } catch (e) { out.pages[p] = out.pages[p] || {}; out.pages[p][w] = { gotoError: String(e.message || e).split('\n')[0].slice(0, 180) }; }
      await page.close().catch(() => {});
    }
    await ctx.close();
  }
  return out;
}

async function runKeyboard(page, stops) {
  const seq = [];
  await page.evaluate(() => { try { document.body.focus(); } catch {} if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); window.scrollTo(0, 0); });
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body || el === document.documentElement) return { none: true };
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      const oStyle = cs.outlineStyle, oW = parseFloat(cs.outlineWidth) || 0, shadow = cs.boxShadow && cs.boxShadow !== 'none';
      return { sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''), text: (el.getAttribute('aria-label') || el.innerText || el.getAttribute('href') || el.getAttribute('type') || '').replace(/\s+/g, ' ').trim().slice(0, 40), indicator: (oStyle !== 'none' && oW > 0) || shadow, inViewport: r.top >= -2 && r.top < innerHeight, offscreenTop: Math.round(r.top) };
    });
    seq.push(info);
    if (info.none) break;
  }
  const reached = seq.filter(s => !s.none);
  return { stops: reached.length, indicatorMissing: reached.filter(s => !s.indicator).length, indicatorMissingSamples: reached.filter(s => !s.indicator).slice(0, 5), sequence: reached.map(s => s.sel + ' "' + s.text.slice(0, 22) + '"').slice(0, 12), offscreenStops: reached.filter(s => !s.inViewport).length };
}

async function phasePopulated(browser, origin) {
  const out = { schema: 'vault-audit-step5-populated-v1', label: LABEL, widths: ONLY_WIDTH ? [ONLY_WIDTH] : [390, 1280], pages: {}, keyboard: {}, interactions: {}, brokenInternalLinks: [], limitations: ['Local static server over loopback; HTTP gzip enabled; no CDN/network latency.', 'Sleeper reads are live public read-only calls for The League of Gold (single league); edge Worker forced to 503 so local fallback files are used.', 'Heap values from performance.memory are approximate and local-only.'] };
  for (const w of out.widths) {
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, locale: 'en-US' });
    await ctx.addInitScript(([lid, team]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, team); localStorage.setItem('vault_analytics_off', '1'); } catch {} }, [LEAGUE, TEAM]);
    await ctx.route('**/*', route => { const u = new URL(route.request().url()); if (u.origin === origin) return route.continue(); return routeExternal(route); });
    for (const p of pages) {
      const rec = newRec(); const page = await ctx.newPage(); wire(page, rec);
      out.pages[p] = out.pages[p] || {};
      try {
        await page.goto(origin + '/' + p + '?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await settle(page, !NO_LEAGUE.has(p), 9000);
        const m = await page.evaluate(metricsInPage);
        const perf = await page.evaluate(perfInPage);
        const linksBroken = m.internalLinks.filter(h => !fs.existsSync(path.resolve(ROOT, h)));
        for (const b of linksBroken) if (!out.brokenInternalLinks.find(x => x.href === b && x.page === p)) out.brokenInternalLinks.push({ page: p, href: b });
        const axe = await runAxe(page);
        const shotFile = SHOTS && ((w === 390 && SHOT_390.has(p)) || (w === 1280 && SHOT_1280.has(p))) ? path.join(SHOTS, `${LABEL}-${p.replace('.html', '')}-${w}.png`) : null;
        if (shotFile) { fs.mkdirSync(path.dirname(shotFile), { recursive: true }); await page.screenshot({ path: shotFile, fullPage: false }).catch(() => {}); }
        out.pages[p][w] = { metrics: m, perf, axe, rec, screenshot: shotFile ? path.basename(shotFile) : null };
        if (w === 1280 && KEY.has(p)) out.keyboard[p] = await runKeyboard(page, 22);
        if (KEY.has(p) || ['market.html', 'compare.html', 'trade_database.html'].includes(p)) {
          const before = rec.pageErrors.length;
          const inter = await page.evaluate(async () => {
            const isVis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden'; };
            const pick = [...document.querySelectorAll('[role="tab"]:not([aria-selected="true"])')].filter(isVis)[0] || [...document.querySelectorAll('main details:not([open]) > summary, .card details:not([open]) > summary')].filter(isVis)[0] || null;
            if (!pick) return { skipped: true, reason: 'no tab or closed summary found' };
            const label = (pick.getAttribute('aria-label') || pick.innerText || pick.tagName).trim().slice(0, 40);
            pick.scrollIntoView({ block: 'center' });
            const t0 = performance.now(); pick.click();
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            return { label, ms: Math.round((performance.now() - t0) * 10) / 10, tag: pick.tagName.toLowerCase(), role: pick.getAttribute('role') || null, openAfter: pick.parentElement && pick.parentElement.tagName === 'DETAILS' ? pick.parentElement.open : null };
          }).catch(e => ({ error: String(e.message || e).slice(0, 120) }));
          await page.waitForTimeout(250);
          inter.newPageErrors = rec.pageErrors.length - before;
          out.interactions[`${p}@${w}`] = inter;
        }
      } catch (e) { out.pages[p][w] = { gotoError: String(e.message || e).split('\n')[0].slice(0, 200), rec }; }
      await page.close().catch(() => {});
    }
    await ctx.close();
  }
  return out;
}

async function phaseStates(browser, origin) {
  const out = { schema: 'vault-audit-step5-states-v1', label: LABEL, unavailableLeague: {}, incompleteLeague: {}, invalidJson: {} };
  const statePages = ['today.html', 'app.html', 'trade.html', 'trade_grades.html', 'managers.html', 'draft.html', 'team-analyzer.html', 'weekly_recap.html', 'playoffs.html', 'league_history.html', 'activity.html', 'player_rankings.html', 'market.html', 'compare.html'].filter(p => pages.includes(p));
  // 1. Unavailable league: valid-shaped id that does not exist (Sleeper returns null/404).
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
    await ctx.addInitScript(() => { try { localStorage.setItem('vault_analytics_off', '1'); } catch {} });
    await ctx.route('**/*', route => { const u = new URL(route.request().url()); if (u.origin === origin) return route.continue(); return routeExternal(route); });
    for (const p of statePages) {
      const rec = newRec(); const page = await ctx.newPage(); wire(page, rec);
      try {
        await page.goto(origin + '/' + p + '?league_id=999999999999999999', { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(2200);
        const m = await page.evaluate(metricsInPage);
        out.unavailableLeague[p] = { textLen: m.bodyTextLen, overflow: m.overflow.over, loadingVisible: m.loadingVisible, keywords: m.keywords, bodySample: m.bodySample, pageErrors: rec.pageErrors.slice(0, 4), consoleErrors: rec.consoleErrors.slice(0, 3), failedRequests: rec.failedRequests, httpErrors: rec.httpErrors, httpErrorList: rec.httpErrorList.slice(0, 4) };
      } catch (e) { out.unavailableLeague[p] = { gotoError: String(e.message || e).split('\n')[0].slice(0, 150), rec }; }
      await page.close().catch(() => {});
    }
    await ctx.close();
  }
  // 2. Incomplete league fixture: league exists but required fields/endpoints are missing.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
    await ctx.addInitScript(() => { try { localStorage.setItem('vault_analytics_off', '1'); } catch {} });
    await ctx.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin === origin) return route.continue();
      if (u.hostname === 'api.sleeper.app') {
        if (/\/league\/1313454100225990656$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ league_id: LEAGUE, name: 'Incomplete Fixture League', season: '2026' }) });
        if (/\/user\/|state\/nfl/.test(u.pathname)) return route.continue();
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      }
      return routeExternal(route);
    });
    for (const p of ['today.html', 'app.html', 'trade.html', 'team-analyzer.html']) {
      if (!pages.includes(p)) continue;
      const rec = newRec(); const page = await ctx.newPage(); wire(page, rec);
      try {
        await page.goto(origin + '/' + p, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(2500);
        const m = await page.evaluate(metricsInPage);
        out.incompleteLeague[p] = { textLen: m.bodyTextLen, overflow: m.overflow.scrollWidth > m.overflow.innerWidth + 1, offender: m.overflow.offenders[0] || null, loadingVisible: m.loadingVisible, bodySample: m.bodySample, pageErrors: rec.pageErrors.slice(0, 5), consoleErrors: rec.consoleErrors.slice(0, 3) };
      } catch (e) { out.incompleteLeague[p] = { gotoError: String(e.message || e).split('\n')[0].slice(0, 150), rec }; }
      await page.close().catch(() => {});
    }
    await ctx.close();
  }
  // 3. Invalid JSON from Sleeper for the league endpoint.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
    await ctx.addInitScript(() => { try { localStorage.setItem('vault_analytics_off', '1'); } catch {} });
    await ctx.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.origin === origin) return route.continue();
      if (u.hostname === 'api.sleeper.app' && /\/league\/1313454100225990656$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"league_id": "' + LEAGUE + '", "name": ' });
      if (u.hostname === 'api.sleeper.app') return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
      return routeExternal(route);
    });
    for (const p of ['today.html', 'app.html', 'trade.html']) {
      const rec = newRec(); const page = await ctx.newPage(); wire(page, rec);
      try {
        await page.goto(origin + '/' + p + '?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForLoadState('load', { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(2500);
        const m = await page.evaluate(metricsInPage);
        out.invalidJson[p] = { textLen: m.bodyTextLen, loadingVisible: m.loadingVisible, bodySample: m.bodySample, pageErrors: rec.pageErrors.slice(0, 4), consoleErrors: rec.consoleErrors.slice(0, 3) };
      } catch (e) { out.invalidJson[p] = { gotoError: String(e.message || e).split('\n')[0].slice(0, 150), rec }; }
      await page.close().catch(() => {});
    }
    await ctx.close();
  }
  return out;
}

(async () => {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const { server, origin } = await staticServer(ROOT);
  const browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--enable-precise-memory-info'] });
  let result;
  try {
    const common = { generatedAt: new Date().toISOString(), label: LABEL, root: ROOT, browser: { name: 'chromium-headless-shell', version: browser.version() }, origin, node: process.version, environment: 'audit VM local static server; synthetic/lab measurements, not production field data' };
    if (PHASE === 'sweep') result = await phaseSweep(browser, origin);
    else if (PHASE === 'populated') result = await phasePopulated(browser, origin);
    else if (PHASE === 'states') result = await phaseStates(browser, origin);
    else throw Error('unknown phase ' + PHASE);
    result = { ...common, ...result };
  } finally {
    await browser.close().catch(() => {});
    await new Promise(r => server.close(r));
  }
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  const size = fs.statSync(OUT).size;
  console.log('wrote', OUT, size, 'bytes', 'pages=' + pages.length);
})().catch(e => { console.error('PROBE ERROR', e && e.stack || e); process.exit(1); });
