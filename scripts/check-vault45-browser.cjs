#!/usr/bin/env node
'use strict';
/* Vault 4.5 browser acceptance + responsiveness artifact (real League of Gold, public data).
   Requires network access to the public Sleeper API and Playwright Chromium.
   Writes docs/audit/vault45/browser-45.json. Never writes league data.
   Run: node scripts/check-vault45-browser.cjs */
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'docs/audit/vault45/browser-45.json');
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const LEAGUE = '1313454100225990656', TEAM = '1';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
(async () => {
  const server = http.createServer((req, res) => {
    try { const route = decodeURIComponent((req.url || '/').split('?')[0]); const target = path.resolve(ROOT, '.' + route); if (!target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'text/plain' }); res.end(fs.readFileSync(target)); }
    catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const report = { schema: 'vault45-browser-acceptance-v1', generated: new Date().toISOString(), league: 'The League of Gold', myRosterId: TEAM, chromium: browser.version(), pages: {}, tradeLab: {}, repeatedScenario: {}, accessibility: {}, limitations: ['Chromium headless only here; hosted WebKit is run by the Browser UI smoke workflow.', 'Local static server without production compression/CDN; transfer counts are unminified local bytes and request counts.', 'Single-run lab measurements; no production field web-vitals claim.', 'No physical devices or screen readers.'] };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([lid, tid]) => { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); }, [LEAGUE, TEAM]);
  async function pageErrors(page, name) { const errs = []; page.on('pageerror', e => errs.push(e.message.slice(0, 180))); page.on('console', m => { if (m.type() === 'error' && !/CORS|ERR_FAILED|workers\.dev|Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 180)); }); report.pages[name] = report.pages[name] || {}; report.pages[name].errors = errs; return errs; }
  // Trade Lab interactions, responsiveness, repeated scenario changes and network counts.
  for (const width of [390, 1280]) {
    const page = await ctx.newPage(); await page.setViewportSize({ width, height: 900 }); const errs = await pageErrors(page, 'trade-lab-' + width); let requests = 0, bytes = 0;
    page.on('response', async r => { requests++; try { const b = await r.body(); bytes += b.length; } catch {} });
    await page.goto(origin + '/trade.html?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('#strategyLab:not(.hidden)', { timeout: 45000 }); await page.waitForTimeout(600);
    const opts = await page.$$eval('#strategyPartner option', os => os.map(o => o.value)); await page.selectOption('#strategyPartner', opts[1]); await page.waitForTimeout(250);
    const t0 = Date.now(); await page.getByRole('button', { name: 'Optimize with partner' }).click(); await page.waitForTimeout(500); const optWallMs = Date.now() - t0;
    const opt = await page.evaluate(() => ({ text: document.getElementById('strategyOptResult').textContent, buttons: [...document.querySelectorAll('#strategyOptResult button')].map(b => b.textContent), labWidth: Math.round(document.getElementById('strategyLab').getBoundingClientRect().width), scrollWidth: document.documentElement.scrollWidth, innerWidth }));
    await page.getByRole('button', { name: 'Scan all partners' }).click(); await page.waitForTimeout(700);
    const scan = await page.evaluate(() => ({ partners: document.querySelectorAll('#strategyPartnerResult details').length, text: document.getElementById('strategyPartnerResult').textContent.slice(0, 120) }));
    // Add first candidate then measure 20 undo/reset cycles through the real UI buttons.
    await page.evaluate(() => { const b = [...document.querySelectorAll('#strategyOptResult button')].find(x => x.textContent.includes('Add to scenario')); if (b) b.click(); }); await page.waitForTimeout(400);
    const scen0 = await page.evaluate(() => document.querySelector('#strategyScenario [role=status]')?.textContent || '');
    const cycles = [];
    for (let i = 0; i < 20; i++) {
      await page.evaluate(() => { const b = [...document.querySelectorAll('#strategyOptResult button')].find(x => x.textContent.includes('Add to scenario')); if (b) b.click(); }); await page.waitForTimeout(120);
      const t = Date.now(); await page.evaluate(() => { const b = [...document.querySelectorAll('#strategyScenario button')].find(x => x.textContent === 'Undo'); if (b && !b.disabled) b.click(); }); await page.waitForTimeout(80); cycles.push(Date.now() - t);
    }
    await page.waitForTimeout(300);
    const afterCycles = await page.evaluate(() => ({ stepsText: document.getElementById('strategyScenario').textContent.includes('Keep current roster'), baselineVisible: !!document.querySelector('#strategyScenario [role=status]') }));
    // Form validation + duplicate/illegal state via UI-visible status.
    await page.evaluate(() => { const d = [...document.querySelectorAll('#strategyScenario details')].find(x => x.textContent.includes('Build a hypothetical trade')); if (d) d.open = true; });
    await page.getByRole('button', { name: 'Apply hypothetical trade' }).click(); await page.waitForTimeout(200);
    const emptyMsg = await page.evaluate(() => document.querySelector('#strategyScenario [role=status]')?.textContent);
    await page.addScriptTag({ path: AXE_PATH });
    const axe = await page.evaluate(async () => { const r = await axe.run(document.getElementById('strategyLab'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }); return r.violations.map(v => v.id + ': ' + v.help); });
    report.tradeLab[width] = { optWallMs, optimizerText: opt.text.slice(0, 180), candidates: opt.buttons.filter(x => x.includes('Load')).length, scan, labWidth: opt.labWidth, innerWidth: opt.innerWidth, scrollWidth: opt.scrollWidth, initialScenarioMessage: scen0, repeatedCycles: { count: cycles.length, p50Ms: cycles.sort((a, b) => a - b)[Math.floor(cycles.length / 2)], maxMs: Math.max(...cycles) }, afterCycles, emptyFormMessage: emptyMsg, requests, bytes, errors: errs };
    if (width === 1280) report.accessibility['tradeLab-1280'] = axe; else report.accessibility['tradeLab-390'] = axe;
    await page.close();
  }
  // Modified pages at phone width: overflow, new section presence and errors.
  for (const [name, url, selector] of [
    ['team-analyzer', '/team-analyzer.html?league_id=' + LEAGUE, '[data-strategy-assessment]'],
    ['today', '/today.html?league_id=' + LEAGUE, '#teamOutlook [data-strategy-assessment]'],
    ['compare', '/compare.html?league_id=' + LEAGUE, '[data-compare-evidence]'],
    ['player_rankings', '/player_rankings.html?league_id=' + LEAGUE, null],
    ['market', '/market.html?league_id=' + LEAGUE, null],
    ['draft', '/draft.html?league_id=' + LEAGUE, '[data-draft-intelligence]'],
    ['managers', '/managers.html?league_id=' + LEAGUE, '[data-manager-effectiveness]']
  ]) {
    const page = await ctx.newPage(); await page.setViewportSize({ width: 390, height: 844 }); const errs = await pageErrors(page, name + '-390');
    await page.goto(origin + url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    if (name === 'draft') { await page.locator('#rookieEvidence summary').click(); await page.waitForSelector('[data-draft-intelligence]', { timeout: 20000 }).catch(() => {}); }
    await page.waitForTimeout(name === 'managers' ? 12000 : 8000);
    let found = null;
    if (selector) found = await page.locator(selector).first().textContent({ timeout: 1500 }).catch(() => null);
    if (name === 'player_rankings') { const row = page.locator('tbody tr').first(); if (await row.count()) { await row.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(3500); } found = await page.locator('[data-player-evidence]').first().textContent({ timeout: 2500 }).catch(() => null); }
    if (name === 'market') { await page.evaluate(() => { const key = [...byNorm.keys()].find(k => byNorm.get(k).pos !== 'Pick'); if (key) lookUp(key); }).catch(() => {}); found = await page.locator('[data-player-evidence]').first().textContent({ timeout: 8000 }).catch(() => null); }
    report.pages[name + '-390'] = { newSectionFound: !!found, excerpt: found ? found.replace(/\s+/g, ' ').slice(0, 160) : null, scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth), innerWidth: 390, errors: errs };
    await page.close();
  }
  await browser.close(); await new Promise(r => server.close(r));
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ tradeLab: report.tradeLab, pages: report.pages, accessibility: report.accessibility }, null, 1));
})().catch(e => { console.error(e); process.exitCode = 1; });
