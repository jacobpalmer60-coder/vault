#!/usr/bin/env node
'use strict';
/* Before/after baseline measurement at 390px against the starting checkpoint 17ed69ec.
   Run from the redesigned worktree after creating /tmp/vault-before at 17ed69ec:
     node scripts/measure-baseline-phone.cjs
   Serves /tmp/vault-before with the shared deterministic fixture for A/B and reads
   live League of Gold public data (read-only) for the Waller trade. */
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const { buildFixture, fixtureRoute } = require('./lib-vault-browser-fixture.cjs');
const BEFORE = '/tmp/vault-before', ROOT = path.join(__dirname, '..'), SHOTS = path.join(ROOT, 'docs', 'vault-phone', 'screenshots');
const LID = '123456789012', LEAGUE = '1313454100225990656', TEAM = '1';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

(async () => {
  let browser, server;
  fs.mkdirSync(SHOTS, { recursive: true });
  const report = { checkpoint: require('child_process').execSync('git rev-parse --short HEAD', { cwd: BEFORE }).toString().trim(), engine: 'chromium', width: 390, checks: {}, screenshots: {} };
  const shot = async (page, name) => { const p = path.join(SHOTS, 'before-' + name + '-390.png'); await page.screenshot({ path: p }); report.screenshots[name] = path.relative(ROOT, p); };
  try {
    server = http.createServer((req, res) => {
      try {
        const route = decodeURIComponent((req.url || '/').split('?')[0]);
        const target = path.resolve(BEFORE, '.' + route);
        if (!target.startsWith(BEFORE + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream' });
        res.end(fs.readFileSync(target));
      } catch { try { res.writeHead(404); res.end(); } catch {} }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

    // ---------- A/B baseline with the shared deterministic fixture ----------
    const fixture = buildFixture();
    fixture.league.league_id = LID;
    fixture.drafts[0].season = '2026'; fixture.drafts[0].status = 'complete';
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await ctx.route('**/*', async route => {
      const u = route.request().url();
      if (u.startsWith(origin)) return route.continue();
      return fixtureRoute(fixture, origin)(route);
    });
    await ctx.addInitScript(([lid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, '1'); } catch {} }, [LID]);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));

    await page.goto(origin + '/today.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
    await page.locator('#body:not(.hidden)').waitFor({ timeout: 45000 });
    await page.locator('#weeklyProduction svg').waitFor({ timeout: 45000 });
    await page.waitForTimeout(900);
    const A = await page.evaluate(() => {
      const q = s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() || '';
      const nav = document.querySelector('.vn-bar')?.getBoundingClientRect();
      const navTop = nav && nav.height > 2 ? Math.round(nav.top) : innerHeight;
      const chart = document.querySelector('#weeklyProduction')?.getBoundingClientRect();
      const chartDoc = chart ? { top: Math.round(chart.top + scrollY), bottom: Math.round(chart.bottom + scrollY), height: Math.round(chart.height) } : null;
      const pageLinks = [...document.querySelectorAll('main a[href]')].filter(a => a.offsetParent).map(a => { const r = a.getBoundingClientRect(); return { text: a.innerText.replace(/\s+/g, ' ').trim().slice(0, 80), href: a.getAttribute('href'), top: Math.round(r.top + scrollY), visibleAtTop: r.top >= 0 && r.bottom <= (navTop || innerHeight) }; });
      const bar = [...document.querySelectorAll('.vn-bar a')].map(a => ({ text: a.innerText.trim(), href: a.getAttribute('href'), current: a.getAttribute('aria-current') === 'page' }));
      return {
        title: q('#title'), kicker: q('#leagueKicker'), tiles: q('#tiles'), chartDoc, navTop, scrollY: Math.round(scrollY), scrollToShowChart: chartDoc ? Math.max(0, Math.round(chartDoc.bottom - navTop)) : null, chartVisibleFirstScreen: !!chartDoc && chartDoc.bottom <= navTop,
        bar, managersOnPage: pageLinks.filter(l => /managers\.html/.test(l.href)), draftOnPage: pageLinks.filter(l => /draft\.html/.test(l.href)), pageLinksCount: pageLinks.length,
        topText: document.querySelector('main')?.innerText.replace(/\s+/g, ' ').slice(0, 260)
      };
    });
    report.checks.A = A;
    await shot(page, 'league');

    // B: baseline has no chooser; tap Trade from the old bar goes straight to the calculator.
    const tradeTab = page.locator('.vn-bar a').filter({ hasText: /^Trade$/ }).first();
    const chooserExists = fs.existsSync(path.join(BEFORE, 'trade_home.html'));
    let tradeTaps = 0;
    if (await tradeTab.count()) { await tradeTab.click(); tradeTaps++; } else { await page.goto(origin + '/trade.html?league_id=' + LID, { waitUntil: 'domcontentloaded' }); tradeTaps = 1; }
    await page.waitForURL('**/trade.html?**');
    await page.waitForFunction(() => document.getElementById('teamA')?.value === '1', null, { timeout: 30000 });
    const partner = page.getByRole('combobox', { name: 'Trade partner' });
    await partner.waitFor({ state: 'visible', timeout: 30000 });
    let actions = 0;
    await partner.click(); actions++; await partner.fill('Salt Factory'); await page.waitForTimeout(300); await partner.press('Enter'); actions++;
    await page.waitForFunction(() => document.getElementById('teamB')?.value === '4', null, { timeout: 8000 });
    await page.waitForTimeout(600);
    await page.locator('#rosterSearchB').fill('Skattebo'); await page.waitForTimeout(500);
    await page.locator('#playersB [data-asset-row] .trade-asset-row').filter({ hasText: 'Skattebo' }).first().click(); actions++;
    await page.waitForTimeout(900);
    await page.locator('#rosterSearchA').scrollIntoViewIfNeeded();
    await page.locator('#rosterSearchA').fill('2027'); await page.waitForTimeout(500);
    const firstPick = page.locator('#playersA [data-asset-row]').filter({ hasText: '2027' }).first();
    const firstName = norm(await firstPick.locator('.ds-asset-name').innerText());
    await firstPick.locator('.trade-asset-row').click(); actions++; await page.waitForTimeout(900);
    // Baseline keeps selected rows in the filtered results (no separate pinned group when they match).
    const secondPick = page.locator('#playersA [data-asset-row]').filter({ hasText: '2027' }).filter({ hasNot: page.locator('.is-selected') }).first();
    const secondName = norm(await secondPick.locator('.ds-asset-name').innerText());
    await secondPick.locator('.trade-asset-row').click(); actions++; await page.waitForTimeout(900);
    const removeFirst = page.locator('#playersA [data-asset-row]').filter({ hasText: firstName }).filter({ has: page.locator('.is-selected') }).first();
    const pinnedExists = await page.locator('#playersA .trade-pinned-group [data-asset-row]').count();
    await removeFirst.locator('.trade-asset-row').click(); actions++; await page.waitForTimeout(900);
    const B = await page.evaluate(() => {
      const nav = document.querySelector('.vn-bar')?.getBoundingClientRect(), navTop = nav && nav.height > 2 ? Math.round(nav.top) : innerHeight;
      const fy = document.getElementById('forYou');
      const fr = fy?.getBoundingClientRect();
      const firstAnswer = [...document.querySelectorAll('#forYou *, #verdictDock *')].find(el => /For Skat Pack/i.test(el.textContent || '') && el.children.length === 0);
      const ar = firstAnswer?.getBoundingClientRect();
      const inline = document.getElementById('rosterVerdictA');
      const ir = inline?.getBoundingClientRect();
      const y = Math.round(scrollY);
      return {
        scrollY: y, navTop, forYouDocTop: fr ? Math.round(fr.top + y) : null, forYouInView: !!fr && fr.height > 0 && fr.top < navTop && fr.bottom > 0,
        answerDocTop: ar ? Math.round(ar.top + y) : (fr ? Math.round(fr.top + y) : null),
        scrollUpToAnswer: fr && fr.height > 0 ? Math.max(0, Math.round(y - (fr.top + y) - 0) + (fr.top < 0 ? 0 : 0)) : null,
        answerVisible: !!fr && fr.height > 0 && fr.top >= 0 && fr.top < navTop,
        inlineVerdict: !!inline && !inline.classList.contains('hidden') && !!ir && ir.height > 0,
        dockVisible: !!document.getElementById('verdictDock') && !document.getElementById('verdictDock').classList.contains('hidden'),
        searchA: document.getElementById('rosterSearchA')?.value || '',
        pinnedCount: document.querySelectorAll('#playersA .trade-pinned-group [data-asset-row]').length,
        selectedRows: [...document.querySelectorAll('#playersA [data-asset-row]')].filter(r => r.querySelector('.trade-asset-row.is-selected')).map(r => r.innerText.replace(/\s+/g, ' ').trim().slice(0, 100)),
        pinnedText: document.querySelector('#playersA .trade-pinned-group')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 120) || '',
        packageText: document.getElementById('tradePackage')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 220) || ''
      };
    });
    // Distance from the last action's scroll position back up to the verdict tiles.
    B.scrollDistanceToResult = (B.forYouDocTop != null) ? Math.max(0, Math.round(B.scrollY - B.forYouDocTop)) : null;
    report.checks.B = { chooserExists, tradeTapsToCalculator: tradeTaps, actions, firstName, secondName, pinnedExistsBeforeReplace: !!pinnedExists, ...B };
    await shot(page, 'trade-calculator');
    report.errorsFixture = errors;

    // Saved-offer resume and Players destination are absent at the baseline.
    const zero = await ctx.newPage();
    await zero.goto(origin + '/trade_home.html?league_id=' + LID, { waitUntil: 'domcontentloaded' });
    report.checks.B.tradeHomeStatus = await zero.evaluate(() => ({ bodyHas404: /404|not found/i.test(document.body.innerText), title: document.title })).catch(() => null);
    await zero.close();
    await ctx.close();

    // ---------- C live Waller baseline (read-only League of Gold) ----------
    const lctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await lctx.addInitScript(([lid, tid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); } catch {} }, [LEAGUE, TEAM]);
    const lp = await lctx.newPage();
    const lerrors = [];
    lp.on('pageerror', e => lerrors.push(e.message));
    await lp.goto(origin + '/trade_grades.html?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await lp.locator('#tradeEvidence:not(.hidden)').waitFor({ timeout: 120000 });
    await lp.locator('#list > button').first().waitFor({ timeout: 120000 });
    await lp.locator('#leagueTradesSearch').fill('Waller');
    await lp.waitForTimeout(500);
    const wCard = lp.locator('#list > button').filter({ hasText: 'Darren Waller' }).first();
    await wCard.waitFor({ state: 'visible', timeout: 30000 });
    await wCard.scrollIntoViewIfNeeded(); await lp.waitForTimeout(250);
    const wallerList = await lp.evaluate(() => {
      const c = [...document.querySelectorAll('#list > button')].find(b => /Darren Waller/.test(b.innerText));
      const card = c?.getBoundingClientRect();
      return { cardText: c?.innerText.replace(/\s+/g, ' ').trim().slice(0, 600) || '', takeawayCount: c?.querySelectorAll('.grade-takeaway').length || 0, followCount: c?.querySelectorAll('.grade-follow-link').length || 0, cardHeight: card ? Math.round(card.height) : null };
    });
    await shot(lp, 'waller-list');
    await wCard.click();
    await lp.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 25000 });
    await lp.waitForTimeout(400);
    const wallerDetail = await lp.evaluate(() => ({
      title: document.getElementById('vaultPopupTitle')?.innerText.replace(/\s+/g, ' ').trim() || '',
      why: document.querySelector('.grade-why')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 800) || '',
      whyVisible: (() => { const r = document.querySelector('.grade-why')?.getBoundingClientRect(); const b = document.getElementById('vaultPopupBody')?.getBoundingClientRect(); return !!r && !!b && r.height > 0 && r.top < b.bottom; })(),
      tabs: [...document.querySelectorAll('.grade-tabs [data-grade-tab]')].map(b => b.innerText.trim()),
      followLinks: document.querySelectorAll('#gradePanel-overview .grade-follow-link').length,
      tabsScrollWidth: document.querySelector('.grade-tabs')?.scrollWidth || 0, tabsClientWidth: document.querySelector('.grade-tabs')?.clientWidth || 0
    }));
    await shot(lp, 'waller-overview');
    report.checks.C = { liveLeague: LEAGUE, wallerList, wallerDetail };
    report.errorsLive = lerrors;
    await lctx.close();

    fs.writeFileSync(path.join(ROOT, 'docs', 'vault-phone', 'walkthrough-before.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ A: { title: A.title, tiles: A.tiles.slice(0, 140), chartDoc: A.chartDoc, navTop: A.navTop, scrollToShowChart: A.scrollToShowChart, chartVisibleFirstScreen: A.chartVisibleFirstScreen, bar: A.bar, managersOnPage: A.managersOnPage.length, draftOnPage: A.draftOnPage.map(x => ({ top: x.top, text: x.text.slice(0, 40) })) }, B: report.checks.B, C: report.checks.C }, null, 1));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
  }
})().catch(e => { console.error(e && e.stack || e); process.exitCode = 1; });
