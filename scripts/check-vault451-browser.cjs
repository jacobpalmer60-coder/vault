#!/usr/bin/env node
'use strict';
/* Vault 4.5.1 browser acceptance for Strategy Lab, Calculator, Coach and Market history regression.
   Uses real League of Gold public Sleeper data (read-only). Run Chromium: node scripts/check-vault451-browser.cjs chromium
   Hosted WebKit: node scripts/check-vault451-browser.cjs webkit. Writes docs/audit/vault451/browser-451.json. */
const fs = require('fs'), path = require('path'), http = require('http');
const pw = require('playwright');
const ROOT = path.join(__dirname, '..'), engineArg = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
const OUT = path.join(ROOT, 'docs/audit/vault451/browser-451.json');
const LEAGUE = '1313454100225990656', TEAM = '1';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let browser = null, server = null;
(async () => {
  server = http.createServer((req, res) => {
    try { const route = decodeURIComponent((req.url || '/').split('?')[0]); const target = path.resolve(ROOT, '.' + route); if (!target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'text/plain' }); res.end(fs.readFileSync(target)); }
    catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await pw[engineArg].launch(engineArg === 'chromium' ? { headless: true, args: ['--no-sandbox'] } : { headless: true });
  const report = {
    schema: 'vault451-browser-acceptance-v1', generated: new Date().toISOString(), engine: engineArg, browserVersion: browser.version(), league: 'The League of Gold', myRosterId: TEAM,
    pages: {}, tradeLab: {}, marketHistoryRegression: {}, coach: {}, limitations: ['Local static server; request/byte counts are unminified local transfers, not CDN production web-vitals.', 'Single-run lab measurements; no physical devices or screen readers.', 'Hosted WebKit is also exercised by the Browser UI smoke workflow.']
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([lid, tid]) => { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); }, [LEAGUE, TEAM]);
  function watchErrors(page, name) { const errs = []; page.on('pageerror', e => errs.push((e.message || String(e)).slice(0, 200))); page.on('console', m => { if (m.type() === 'error' && !/CORS|ERR_FAILED|workers\.dev|Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text().slice(0, 200)); }); report.pages[name] = report.pages[name] || {}; report.pages[name].errors = errs; return errs; }
  const waitText = async (page, sel, text, timeout = 12000) => page.waitForFunction(([s, t]) => { const el = document.querySelector(s); return el && el.textContent.includes(t); }, [sel, text], { timeout }).catch(() => {});
  for (const width of [390, 1280]) {
    const page = await ctx.newPage(); await page.setViewportSize({ width, height: 900 }); const errs = watchErrors(page, 'trade-lab-' + width); let requests = 0, bytes = 0;
    page.on('response', async r => { requests++; try { const b = await r.body(); bytes += b.length; } catch {} });
    await page.goto(origin + '/trade.html?league_id=' + LEAGUE + (width < 768 ? '#strategy-lab' : ''), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#strategyLab:not(.hidden)', { timeout: 60000 }); await page.waitForTimeout(500);
    const partnerOpts = await page.$$eval('#strategyPartner option', os => os.map(o => o.value)); if (partnerOpts.length > 1) await page.selectOption('#strategyPartner', partnerOpts[1]); await page.waitForTimeout(200);
    // Advanced controls must be present but collapsed by default.
    const advanced = await page.evaluate(() => { const d = document.getElementById('strategyAdvanced'); return d ? { exists: true, open: d.open, controls: ['strategyPreset', 'cMaxSac', 'cMinLineup', 'cMaxAssets', 'cProtectYears', 'cProtectRounds', 'cPreserveDepth'].filter(id => !!document.getElementById(id)).length, protectBoxes: document.querySelectorAll('[data-constraint-protect-player]').length, targetBoxes: document.querySelectorAll('[data-constraint-target-player]').length } : { exists: false }; });
    await page.evaluate(() => { const d = document.getElementById('strategyAdvanced'); if (d) d.open = true; const s = document.getElementById('strategyPreset'); if (s) s.value = 'fast'; });
    // Incremental search must leave the UI responsive: count animation frames during the run.
    await page.evaluate(() => { window.__raf451 = 0; window.__rafStop = false; (function tick() { if (window.__rafStop) return; window.__raf451++; requestAnimationFrame(tick); })(); });
    const t0 = Date.now(); await page.getByRole('button', { name: 'Optimize with partner' }).click();
    await waitText(page, '#strategyOptResult', 'Trade optimizer', 12000); await page.waitForTimeout(250);
    const optWallMs = Date.now() - t0; const rafDuring = await page.evaluate(() => { window.__rafStop = true; return window.__raf451; });
    const opt = await page.evaluate(() => ({ text: document.getElementById('strategyOptResult').textContent.replace(/\s+/g, ' ').slice(0, 500), buttons: [...document.querySelectorAll('#strategyOptResult button')].map(b => b.textContent), status: document.getElementById('strategyJobStatus').textContent, scrollWidth: document.documentElement.scrollWidth, innerWidth, labWidth: Math.round(document.getElementById('strategyLab').getBoundingClientRect().width) }));
    // Recommendation link into the actual calculator.
    const calc = { selectedA: null, selectedB: null, teamB: null };
    const loadBtn = page.locator('#strategyOptResult button', { hasText: 'Load in calculator' }).first();
    if (await loadBtn.count()) { await loadBtn.click(); await page.waitForTimeout(700); Object.assign(calc, await page.evaluate(() => { let sa = null, sb = null; try { sa = typeof selectedA !== 'undefined' ? selectedA.size : null; sb = typeof selectedB !== 'undefined' ? selectedB.size : null; } catch {} return { selectedA: sa, selectedB: sb, teamB: document.getElementById('teamB') ? document.getElementById('teamB').value : null }; })); }
    // Partner scan.
    await page.getByRole('button', { name: 'Scan all partners' }).click(); await waitText(page, '#strategyPartnerResult', 'League-wide partner scan', 12000); await page.waitForTimeout(400);
    const scan = await page.evaluate(() => ({ partners: document.querySelectorAll('#strategyPartnerResult details').length, text: document.getElementById('strategyPartnerResult').textContent.replace(/\s+/g, ' ').slice(0, 200) }));
    // Add an optimizer candidate to the scenario, save/reload it and exercise undo/reset.
    await page.evaluate(() => { const b = [...document.querySelectorAll('#strategyOptResult button')].find(x => x.textContent.includes('Add to scenario')); if (b) b.click(); }); await page.waitForTimeout(500);
    const scenarioAfterAdd = await page.evaluate(() => ({ status: document.querySelector('#strategyScenario [role=status]')?.textContent || '', text: document.getElementById('strategyScenario').textContent.replace(/\s+/g, ' ').slice(0, 200) }));
    let saved = { saved: false, loaded: false, message: '' };
    if (scenarioAfterAdd.status.includes('Added hypothetical trade')) {
      await page.fill('#scenarioName', '451 ' + width + ' check').catch(() => {});
      await page.getByRole('button', { name: 'Save current' }).click(); await page.waitForTimeout(350);
      saved.saved = await page.locator('#savedScenarioSelect').count() > 0;
      if (saved.saved) { await page.getByRole('button', { name: 'Load', exact: true }).click(); await page.waitForTimeout(450); saved.message = await page.evaluate(() => document.querySelector('#strategyScenario [role=status]')?.textContent || ''); saved.loaded = /Loaded scenario|rejected|failed/i.test(saved.message); }
    }
    // Cancel a thorough search before it can finish: no partial recommendation is ranked.
    await page.evaluate(() => { const s = document.getElementById('strategyPreset'); if (s) s.value = 'thorough'; VaultStrategyUI.optimize(); const b = [...document.querySelectorAll('button')].find(x => x.textContent === 'Cancel search'); if (b) b.click(); });
    await page.waitForTimeout(700);
    const cancelled = await page.evaluate(() => ({ statusMessage: document.querySelector('#strategyScenario [role=status]')?.textContent || '', optText: document.getElementById('strategyOptResult').textContent.replace(/\s+/g, ' ').slice(0, 220), optimizingButton: [...document.querySelectorAll('button')].some(x => x.textContent === 'Cancel search') }));
    // Reset and run a quick fast search again for undo/reset cycles.
    await page.evaluate(() => { const s = document.getElementById('strategyPreset'); if (s) s.value = 'fast'; VaultStrategyUI.optimize(); }); await waitText(page, '#strategyOptResult', 'Trade optimizer', 12000); await page.waitForTimeout(300);
    const cycles = [];
    for (let i = 0; i < 10; i++) {
      await page.evaluate(() => { const b = [...document.querySelectorAll('#strategyOptResult button')].find(x => x.textContent.includes('Add to scenario')); if (b) b.click(); }); await page.waitForTimeout(180);
      const t = Date.now(); await page.evaluate(() => { const b = [...document.querySelectorAll('#strategyScenario button')].find(x => x.textContent === 'Undo'); if (b && !b.disabled) b.click(); }); await page.waitForTimeout(120); cycles.push(Date.now() - t);
    }
    await page.waitForTimeout(300);
    const afterCycles = await page.evaluate(() => ({ scenarioPresent: document.getElementById('strategyScenario').textContent.includes('Keep current roster'), resetButtonDisabled: [...document.querySelectorAll('#strategyScenario button')].find(x => x.textContent === 'Reset')?.disabled }));
    report.tradeLab[width] = { engine: engineArg, advanced, optWallMs, rafFramesDuringSearch: rafDuring, opt, candidates: opt.buttons.filter(x => x.includes('Load')).length, calculator: calc, scan, scenarioAfterAdd, saved, cancelled, repeatedCycles: { count: cycles.length, p50Ms: cycles.sort((a, b) => a - b)[Math.floor(cycles.length / 2)], maxMs: Math.max(...cycles) }, afterCycles, requests, bytes, errors: errs, scrollWidth: opt.scrollWidth, innerWidth: opt.innerWidth };
    await page.close();
  }
  // Market row click and player-card history regression (never bypasses the real handlers).
  {
    const page = await ctx.newPage(); await page.setViewportSize({ width: 390, height: 844 }); const errs = watchErrors(page, 'market-row-click-390');
    await page.goto(origin + '/market.html?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const allDest = page.locator('[data-market-go="all"]');
    if (await allDest.isVisible().catch(() => false)) { await allDest.click(); await page.waitForTimeout(400); }
    await page.waitForSelector('#allBody tr', { timeout: 30000 }); await page.waitForTimeout(500);
    const rowCount = await page.locator('#allBody tr').count();
    await page.locator('#allBody tr td').first().click({ timeout: 5000 }); await page.waitForTimeout(1800);
    const afterRow = await page.evaluate(() => ({ lookupText: (document.getElementById('lookupBody')?.textContent || '').replace(/\s+/g, ' ').slice(0, 180), hash: location.hash, hasParam: new URL(location.href).searchParams.has('p'), shadowed: (() => { try { return eval('typeof history'); } catch { return 'error'; } })() }));
    let card = { opened: false, closed: false };
    const link = page.locator('#lookupBody .player-link').first();
    if (await link.count()) { await link.click({ timeout: 5000 }); await page.waitForTimeout(900); card.opened = await page.locator('[role="dialog"][aria-label="Player card"]').isVisible().catch(() => false); if (card.opened) { await page.locator('#playerCardClose').click(); await page.waitForTimeout(400); card.closed = !(await page.locator('[role="dialog"][aria-label="Player card"]').isVisible().catch(() => false)); } }
    report.marketHistoryRegression = { engine: engineArg, rows: rowCount, afterRow, card, errors: errs, scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth), innerWidth: 390, note: 'Real row rank-cell click -> lookup -> player card open/close. The row player-name link opens the player card, so the rank cell is clicked to exercise openLookup. Market history is stored in valueHistory; window.history is explicit and player-card uses window.history.' };
    await page.close();
  }
  // Coach discover link from Strategy Lab context.
  {
    const page = await ctx.newPage(); await page.setViewportSize({ width: 390, height: 844 }); const errs = watchErrors(page, 'coach-discover-390');
    await page.goto(origin + '/trade.html?league_id=' + LEAGUE + '&coach=discover', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#coachPanel', { timeout: 45000 }).catch(() => {}); await page.waitForTimeout(1500);
    report.coach = { engine: engineArg, title: await page.locator('#coachTitle').first().textContent().catch(() => null), panelVisible: await page.locator('#coachPanel').first().isVisible().catch(() => false), excerpt: (await page.locator('#coachPanel').first().textContent().catch(() => '') || '').replace(/\s+/g, ' ').slice(0, 200), errors: errs, scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth), innerWidth: 390 };
    await page.close();
  }
  for (const [name, url, selector, waitMs] of [
    ['team-analyzer', '/team-analyzer.html?league_id=' + LEAGUE, '[data-strategy-assessment]', 6000],
    ['today', '/today.html?league_id=' + LEAGUE, '#teamOutlook [data-strategy-assessment]', 6000],
    ['compare', '/compare.html?league_id=' + LEAGUE, '[data-compare-evidence]', 6000],
    ['player_rankings', '/player_rankings.html?league_id=' + LEAGUE, null, 5000],
    ['draft', '/draft.html?league_id=' + LEAGUE, '[data-draft-intelligence]', 5000],
    ['managers', '/managers.html?league_id=' + LEAGUE, '[data-manager-effectiveness]', 9000]
  ]) {
    const page = await ctx.newPage(); await page.setViewportSize({ width: 390, height: 844 }); const errs = watchErrors(page, name + '-390');
    await page.goto(origin + url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (name === 'draft') { const more = page.locator('[data-draft-open="more"]'); if (await more.isVisible().catch(() => false)) { await more.click().catch(() => {}); await page.waitForTimeout(400); } const s = page.locator('#rookieEvidence summary'); if (await s.isVisible().catch(() => false)) { const open = await page.evaluate(() => !!document.getElementById('rookieEvidence')?.open); if (!open) await s.click().catch(() => {}); } await page.waitForSelector('#rookieResults [data-draft-intelligence]', { timeout: 8000 }).catch(() => {}); }
    await page.waitForTimeout(waitMs);
    let found = null; if (selector) found = await page.locator(selector).first().textContent({ timeout: 1800 }).catch(() => null);
    if (name === 'player_rankings') { const row = page.locator('tbody tr').first(); if (await row.count()) { await row.click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(2500); } found = await page.locator('[data-player-evidence]').first().textContent({ timeout: 2500 }).catch(() => null); }
    report.pages[name + '-390'] = { newSectionFound: !!found, excerpt: found ? found.replace(/\s+/g, ' ').slice(0, 160) : null, scrollWidth: await page.evaluate(() => document.documentElement.scrollWidth), innerWidth: 390, errors: errs };
    await page.close();
  }
  await browser.close(); await new Promise(r => server.close(r));
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ engine: engineArg, browser: report.browserVersion, tradeLab: report.tradeLab, marketHistoryRegression: report.marketHistoryRegression, coach: report.coach, pages: report.pages }, null, 1));
})().catch(async e => { console.error(e); try { if (browser) await browser.close(); } catch {} try { if (server) await new Promise(r => server.close(r)); } catch {} process.exit(1); });
