#!/usr/bin/env node
'use strict';
/* Step 5 focused investigation of the known failing lifecycle browser test (A01).
   Read-only local server + Playwright Chromium + live public League of Gold Sleeper reads.
   Does not modify repository code; does not send any Sleeper mutation. */
const fs = require('fs'), path = require('path'), http = require('http'), zlib = require('zlib');
const pw = require('playwright');
const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const args = Object.fromEntries(process.argv.slice(2).map(a => { const m = a.match(/^--([^=]+)=?(.*)$/); return m ? [m[1], m[2] || '1'] : [a, true]; }));
const ROOT = path.resolve(args.root || '.audit-tmp/pr90');
const LABEL = args.label || 'pr90';
const OUT = path.resolve(args.out || path.join(ROOT_DIR, 'docs/audit/comprehensive/probes/results', `step5-lifecycle-${LABEL}.json`));
const LEAGUE = '1313454100225990656', TEAM = '1';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
(async () => {
  const server = http.createServer((req, res) => {
    try {
      const route = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const target = path.resolve(ROOT, route);
      if (!target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
      const ext = path.extname(target).toLowerCase(); const body = fs.readFileSync(target);
      const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' };
      if (['.html', '.js', '.css', '.json'].includes(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && body.length > 1024) { headers['Content-Encoding'] = 'gzip'; res.writeHead(200, headers); res.end(zlib.gzipSync(body)); }
      else { res.writeHead(200, headers); res.end(body); }
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  await ctx.addInitScript(([lid, team]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, team); localStorage.setItem('vault_analytics_off', '1'); } catch {} }, [LEAGUE, TEAM]);
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === origin) return route.continue();
    if (u.hostname === 'vault-public-data.jacob-palmer60.workers.dev') return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"audit forced edge unavailable"}' });
    if (/fonts\.googleapis\.com|fonts\.gstatic\.com|cloudflareinsights\.com|google-analytics\.com|gstatic\.com/.test(u.hostname)) return route.abort();
    if (u.hostname === 'api.sleeper.app') return route.continue();
    return route.abort();
  });
  const page = await ctx.newPage();
  const pageErrors = [], consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e.message || e).slice(0, 240)));
  page.on('console', m => { if (m.type() === 'error' && !/CORS|ERR_FAILED|workers\.dev|Failed to load resource|net::ERR|status of 4\d\d|status of 5\d\d|the server responded/i.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
  const result = { schema: 'vault-audit-step5-lifecycle-v1', label: LABEL, root: ROOT, generatedAt: new Date().toISOString(), browser: browser.version(), league: LEAGUE, page: 'managers.html', viewport: { width: 390, height: 844 } };
  await page.goto(origin + '/managers.html?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => /League of Gold/i.test(document.body?.innerText || ''), null, { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => !/(Loading|Reading every season)/i.test(document.body?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  result.detailsInventory = await page.evaluate(() => [...document.querySelectorAll('details')].map(d => ({ id: d.id || null, open: d.open, summary: (d.querySelector('summary')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 90), hasLoadButton: !!d.querySelector('#loadLifecycleBenchmark') })));
  result.harnessTarget = await page.evaluate(() => ({ lifecycleBranchingBenchmark: !!document.getElementById('lifecycleBranchingBenchmark'), legacyReceipt: !!document.getElementById('lifecycleLegacyReceipt'), buttonCount: document.querySelectorAll('#loadLifecycleBenchmark').length, buttonVisible: (() => { const b = document.getElementById('loadLifecycleBenchmark'); if (!b) return null; const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; })() }));
  // Replicate the harness step exactly: it opens only #lifecycleBranchingBenchmark and then requires the button to be clickable.
  let harnessClick;
  try {
    await page.evaluate(() => { const d = document.getElementById('lifecycleBranchingBenchmark'); if (d) d.open = true; });
    const btn = page.locator('#loadLifecycleBenchmark');
    await btn.click({ timeout: 2500 });
    harnessClick = { ok: true };
  } catch (e) { harnessClick = { ok: false, error: String(e.message || e).split('\n')[0].slice(0, 200), visible: await page.evaluate(() => { const b = document.getElementById('loadLifecycleBenchmark'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: r.width, h: r.height }; }) }; }
  result.harnessStepWithExistingScriptSelector = harnessClick;
  // Now open every details that contains the target button (the actual user interaction).
  result.openedDetailsForButton = await page.evaluate(() => { let opened = 0; for (const d of document.querySelectorAll('details')) if (d.querySelector('#loadLifecycleBenchmark')) { if (!d.open) { d.open = true; opened++; } } return opened; });
  await page.waitForTimeout(200);
  const btn = page.locator('#loadLifecycleBenchmark');
  result.buttonVisibleAfterUserOpen = await btn.isVisible().catch(() => false);
  try { await btn.click({ timeout: 5000 }); result.manualClick = { ok: true }; } catch (e) { result.manualClick = { ok: false, error: String(e.message || e).split('\n')[0].slice(0, 200) }; }
  // Wait specifically for the archived receipt body (the first [data-lifecycle-branching] on PR90 is the new live explorer, not the receipt).
  const legacyRendered = await page.waitForFunction(() => !!document.querySelector('#lifecycleBenchmarkBody [data-lifecycle-branching]'), null, { timeout: 20000 }).then(() => true).catch(() => false);
  result.legacyRendered = legacyRendered;
  const evalBranch = sel => page.evaluate(s => {
    const b = document.querySelector(s); if (!b) return null; const t = b.textContent.replace(/\s+/g, ' ');
    return { source: b.getAttribute('data-branch-source'), text: t.slice(0, 500), length: t.length, assets: b.querySelectorAll('[data-branch-asset]').length, nodes: b.querySelectorAll('[data-branch-node]').length, packages: b.querySelectorAll('[data-branch-package]').length, unresolved: b.querySelectorAll('[data-unresolved-rights]').length, evidence: b.querySelectorAll('[data-evidence-class]').length, bad: /\bundefined\b|\bNaN\b/.test(t), names: ['Goff', 'Allen', 'Rice', 'Gainwell', 'Charbonnet'].filter(n => t.includes(n)), scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
  }, sel);
  result.legacyBranching = await evalBranch('#lifecycleBenchmarkBody [data-lifecycle-branching]');
  result.legacyStatus = await page.evaluate(() => (document.getElementById('lifecycleBenchmarkStatus')?.innerText || '').slice(0, 200));
  const legacy = result.legacyBranching;
  result.legacyAcceptanceEquivalent = { existsAndLong: !!(legacy && legacy.length > 500), fiveNames: !!(legacy && legacy.names.length === 5), packageEvidenceUnresolved: !!(legacy && legacy.packages >= 1 && legacy.evidence >= 10 && legacy.unresolved >= 1), noBadOrOverflow: !!(legacy && !legacy.bad && legacy.scrollWidth <= legacy.innerWidth + 1) };
  const rendered = await page.waitForFunction(() => !!document.querySelector('[data-lifecycle-branching]'), null, { timeout: 20000 }).then(() => true).catch(() => false);
  result.rendered = rendered;
  result.branching = await page.evaluate(() => {
    const b = document.querySelector('[data-lifecycle-branching]'); if (!b) return null; const t = b.textContent.replace(/\s+/g, ' ');
    return { text: t.slice(0, 500), length: t.length, assets: b.querySelectorAll('[data-branch-asset]').length, nodes: b.querySelectorAll('[data-branch-node]').length, packages: b.querySelectorAll('[data-branch-package]').length, unresolved: b.querySelectorAll('[data-unresolved-rights]').length, evidence: b.querySelectorAll('[data-evidence-class]').length, bad: /\bundefined\b|\bNaN\b/.test(t), names: ['Goff', 'Allen', 'Rice', 'Gainwell', 'Charbonnet'].filter(n => t.includes(n)), scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
  });
  result.acceptanceEquivalent = (() => { const lc = result.branching; return { existsAndLong: !!(lc && lc.length > 500), fiveNames: !!(lc && lc.names.length === 5), packageEvidenceUnresolved: !!(lc && lc.packages >= 1 && lc.evidence >= 10 && lc.unresolved >= 1), noBadOrOverflow: !!(lc && !lc.bad && lc.scrollWidth <= lc.innerWidth + 1) }; })();
  result.pageErrors = pageErrors; result.consoleErrors = consoleErrors;
  const shotPath = path.join(ROOT_DIR, 'docs/audit/comprehensive/screenshots', `lifecycle-${LABEL}-390.png`);
  try { if (result.branching) { await page.evaluate(() => document.querySelector('[data-lifecycle-branching]')?.scrollIntoView({ block: 'start' })); } await page.screenshot({ path: shotPath, fullPage: false }); result.screenshot = path.relative(ROOT_DIR, shotPath); } catch {}
  await browser.close().catch(() => {}); await new Promise(r => server.close(r));
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ harness: harnessClick, rendered, acceptance: result.acceptanceEquivalent, branching: result.branching && { len: result.branching.length, names: result.branching.names, packages: result.branching.packages, evidence: result.branching.evidence, unresolved: result.branching.unresolved, bad: result.branching.bad } }, null, 1));
})().catch(e => { console.error('LIFECYCLE PROBE ERROR', e && e.stack || e); process.exit(1); });
