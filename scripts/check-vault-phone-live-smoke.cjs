#!/usr/bin/env node
'use strict';
/* Read-only League of Gold smoke for the Vault phone redesign at 390px.
   Run: node scripts/check-vault-phone-live-smoke.cjs chromium
   Opens public Sleeper data, never submits a trade. Saves review screenshots
   under docs/vault-phone/screenshots and measurements under docs/vault-phone/. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const ROOT = path.join(__dirname, '..'), SHOTS = path.join(ROOT, 'docs', 'vault-phone', 'screenshots');
const LEAGUE = '1313454100225990656', TEAM = '1';
const engine = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

(async () => {
  let browser, server;
  fs.mkdirSync(SHOTS, { recursive: true });
  const report = { engine, league: LEAGUE, team: TEAM, startedAt: new Date().toISOString(), checks: {}, screenshots: {} };
  try {
    server = http.createServer((req, res) => {
      try {
        const route = decodeURIComponent((req.url || '/').split('?')[0]);
        const target = path.resolve(ROOT, '.' + route);
        if (!target.startsWith(ROOT + path.sep) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream' });
        res.end(fs.readFileSync(target));
      } catch { try { res.writeHead(404); res.end(); } catch {} }
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await pw[engine].launch(engine === 'chromium'
      ? { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] }
      : { headless: true });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(([lid, tid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); } catch {} }, [LEAGUE, TEAM]);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && /ReferenceError|TypeError|is not defined|Cannot read/.test(m.text())) errors.push('console: ' + m.text()); });
    const shot = async (name) => { const p = path.join(SHOTS, name + '-390.png'); await page.screenshot({ path: p }); report.screenshots[name] = path.relative(ROOT, p); };
    const noOverflow = async label => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'horizontal overflow: ' + label);

    // A. League home (live).
    await page.goto(origin + '/today.html?league_id=' + LEAGUE + '&team=' + TEAM, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#body:not(.hidden)').waitFor({ timeout: 60000 });
    await page.locator('#weeklyProduction svg').waitFor({ timeout: 90000 });
    await page.waitForTimeout(900);
    const league = await page.evaluate(() => {
      const q = s => { const el = document.querySelector(s); return (el?.innerText ?? el?.textContent ?? '').replace(/\s+/g, ' ').trim(); };
      const r = document.querySelector('#weeklyProduction')?.getBoundingClientRect(), nav = document.querySelector('.vn-bar')?.getBoundingClientRect();
      return { title: q('#title'), kicker: q('#leagueKicker'), status: q('#status'), tiles: q('#tiles'), note: q('#wpScoreNote'), chart: q('#weeklyProduction').slice(0, 320), chartRect: r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null, navTop: Math.round(nav?.top || 0), chartSvg: !!document.querySelector('#weeklyProduction svg'), rangeAll: document.querySelector('#weeklyProduction [data-wp-range="all"]')?.getAttribute('aria-pressed'), rangeRecent: document.querySelector('#weeklyProduction [data-wp-range="last6"]')?.getAttribute('aria-pressed'), recentLabel: document.querySelector('#weeklyProduction [data-wp-range="last6"]')?.innerText.trim(), bars: document.querySelectorAll('#weeklyProduction [data-wp-bar]').length, weekOptions: document.querySelectorAll('#wpWeekSelect option').length - 1, subtitle: q('#weeklyProduction .ds-chart-sub'), avgLabel: q('#weeklyProduction .ds-chart-avg-label'), links: ['linkTeamOverview', 'linkManagers', 'linkStandings', 'linkDraft'].map(id => ({ id, text: q('#' + id).slice(0, 90) })), tabs: [...document.querySelectorAll('.vn-bar a')].map(a => a.innerText.trim()) };
    });
    report.checks.A = league;
    assert.match(league.kicker, /League/i);
    assert.ok(league.title && league.title !== 'Your Team Today', 'selected team name is shown');
    assert.match(league.tiles, /Team record/i); assert.match(league.tiles, /Roster value/i);
    assert.match(league.tiles, /2,408/); assert.match(league.tiles, /172\.0 PPG · 14 regular weeks \(W1–W14\)/);
    assert.match(league.note, /PPG: 2,408 pts ÷ 14 regular weeks \(W1–W14\), not 28 H2H \+ median decisions/);
    assert.match(league.note, /W18 excluded \(no scores\)/);
    assert.ok(league.chartSvg, 'live inline weekly production chart rendered');
    assert.equal(league.rangeAll, 'true', 'full season is the default chart range on first load');
    assert.equal(league.rangeRecent, 'false', 'recent weeks is the secondary view');
    assert.equal(league.recentLabel, 'Recent 6');
    assert.equal(league.bars, 17, 'every week with scores is drawn in the full-season default; all-zero W18 is excluded');
    assert.equal(league.weekOptions, 17, 'all 17 scored weeks can be inspected');
    assert.match(league.subtitle, /Showing Full season \(W1–W17\) · 17 weeks with scores · Season average 164\.2 pts/);
    assert.match(league.avgLabel, /^Season avg 164\.2$/);
    assert.ok(league.chartRect && league.chartRect.bottom <= league.navTop, 'live full-season chart fits above the bottom bar: ' + JSON.stringify([league.chartRect, league.navTop]));
    assert.deepEqual(league.tabs, ['League', 'Trade', 'Players', 'Market']);
    await noOverflow('live league');
    await shot('live-league');
    assert.ok(!(await page.locator('#wpWeekSelect option').allTextContents()).some(t => /Week 18/.test(t)), 'all-zero Week 18 is not offered as a scored week');
    await page.locator('#wpWeekSelect').selectOption('16');
    await page.waitForTimeout(200);
    const week17 = await page.locator('#wpReadout').innerText();
    assert.match(week17, /Week 17/); assert.match(week17, /vs season avg 164\.2/);
    await shot('live-league-week17');
    await page.locator('#weeklyProduction [data-wp-range="last6"]').click();
    await page.waitForTimeout(250);
    const recent = await page.evaluate(() => ({
      bars: document.querySelectorAll('#weeklyProduction [data-wp-bar]').length,
      weekOptions: document.querySelectorAll('#wpWeekSelect option').length - 1,
      subtitle: document.querySelector('#weeklyProduction .ds-chart-sub')?.innerText.replace(/\s+/g, ' ').trim(),
      all: document.querySelector('#weeklyProduction [data-wp-range="all"]')?.getAttribute('aria-pressed'),
      recent: document.querySelector('#weeklyProduction [data-wp-range="last6"]')?.getAttribute('aria-pressed'),
      avgLabel: document.querySelector('#weeklyProduction .ds-chart-avg-label')?.textContent.trim()
    }));
    report.checks.A.recentView = recent;
    assert.equal(recent.bars, 6, 'recent view shows the last 6 recorded weeks');
    assert.equal(recent.weekOptions, 6);
    assert.equal(recent.all, 'false'); assert.equal(recent.recent, 'true');
    assert.match(recent.subtitle, /Showing Recent weeks \(W12–W17\) · last 6 of 17 weeks with scores · Season average 164\.2 pts/);
    assert.equal(recent.avgLabel, 'Season avg 164.2');
    await noOverflow('live league recent weeks');
    await shot('live-league-recent');
    await page.locator('#weeklyProduction [data-wp-range="all"]').click();
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#weeklyProduction [data-wp-bar]').count(), 17, 'full season returns after recent view');
    assert.equal(await page.locator('#weeklyProduction [data-wp-range="all"]').getAttribute('aria-pressed'), 'true');

    // B. Trade chooser (live).
    await page.locator('.vn-bar a[data-destination="Trade"]').click();
    await page.waitForURL('**/trade_home.html?**');
    await page.locator('.trade-menu-card').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(400);
    report.checks.B = { menu: await page.locator('.trade-menu-card').evaluateAll(els => els.slice(0, 4).map(e => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 80))) };
    await noOverflow('live trade menu');
    await shot('live-trade-menu');

    // C/E. Waller trade: list takeaway, every first-level explanation tab, expanded evidence.
    await page.goto(origin + '/trade_grades.html?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 120000 });
    await page.locator('#list > button').first().waitFor({ timeout: 120000 });
    await page.locator('#leagueTradesSearch').fill('Waller');
    await page.waitForTimeout(500);
    const wallerCard = page.locator('#list > button').filter({ hasText: 'Darren Waller' }).first();
    await wallerCard.waitFor({ state: 'visible', timeout: 30000 });
    const wallerTakeaway = norm(await wallerCard.locator('.grade-takeaway').innerText());
    const wallerCardText = norm(await wallerCard.innerText());
    assert.match(wallerTakeaway, /acquired Darren Waller from .+ for /i, 'Waller card has a plain-language takeaway: ' + wallerTakeaway);
    const wallerImpactTakeaway = norm(await wallerCard.locator('.grade-impact-takeaway').innerText());
    assert.ok(wallerImpactTakeaway.length > 20, 'Waller card has one evidence-backed takeaway');
    assert.equal(await wallerCard.locator('.grade-impact').count(), 0, 'cards stop repeating win numbers');
    assert.doesNotMatch(wallerCardText, /Direct reversal/i, 'old direct reversal wording is gone');
    report.checks.C = { wallerImpactTakeaway };
    await wallerCard.scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
    await shot('live-waller-list');

    async function inspectTrade(name, openCard, expected) {
      await openCard.click();
      await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 20000 });
      await page.waitForTimeout(500);
      const title = norm(await page.locator('#vaultPopupTitle').innerText());
      const why = norm(await page.locator('.grade-why').innerText());
      const hero = await page.evaluate(() => {
        const w = document.querySelector('.grade-why')?.getBoundingClientRect(), body = document.getElementById('vaultPopupBody')?.getBoundingClientRect();
        return { whyVisible: !!w && w.height > 0 && w.top < body.bottom, whyTop: Math.round(w?.top || 0), bodyTop: Math.round(body?.top || 0) };
      });
      const tabs = await page.locator('.grade-tabs [data-grade-tab]').evaluateAll(bs => bs.map(b => ({ label: b.innerText.trim(), visible: !!b.offsetParent, selected: b.getAttribute('aria-selected') === 'true' })));
      const tabPanels = {};
      for (const key of ['overview', 'price', 'timing', 'production', 'competition', 'evidence']) {
        await page.locator('[data-grade-tab="' + key + '"]').click();
        const panel = page.locator('#gradePanel-' + key);
        await panel.waitFor({ state: 'visible' });
        const summary = norm(await panel.innerText()).slice(0, 260);
        let details = panel.locator('details:visible').first();
        let expanded = null;
        if (await details.count()) {
          if (!(await details.evaluate(el => el.open))) await details.locator('summary').first().click();
          expanded = norm(await details.innerText()).slice(0, 180);
        }
        tabPanels[key] = { summary, expanded, overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2) };
        assert.equal(tabPanels[key].overflow, false, name + ' overflow in tab ' + key);
      }
      await page.locator('[data-grade-tab="overview"]').click();
      await page.waitForTimeout(150);
      if (expected.assertWhy) assert.match(why, expected.assertWhy, name + ' Why this grade');
      if (name === 'Waller') {
        await page.locator('[data-grade-tab="competition"]').click();
        const comp = page.locator('#gradePanel-competition');
        const first = comp.locator('details:visible').first();
        if (await first.count() && !(await first.evaluate(el => el.open))) await first.locator('summary').first().click();
        await page.waitForTimeout(250);
        await shot('live-waller-competition-expanded');
        await page.locator('[data-grade-tab="overview"]').click();
      }
      if (name === 'Rice') {
        await shot('live-rice-overview');
        await page.locator('[data-grade-tab="competition"]').click();
        await page.waitForTimeout(250);
        await shot('live-rice-competition');
        await page.locator('[data-grade-tab="overview"]').click();
      }
      return { title, why: why.slice(0, 5000), hero, tabs, tabPanels };
    }

    Object.assign(report.checks.C, { wallerTakeaway });
    report.checks.E = { waller: await inspectTrade('Waller', wallerCard, { assertWhy: /Allocated wins unavailable/i }) };
    const whyW = report.checks.E.waller.why;
    assert.match(whyW, /Estimated wins changed by this trade[\s\S]{0,80}0\.0 · est\./i, 'Waller zero win estimate shown separately');
    assert.match(whyW, /Allocated wins unavailable/i, 'Waller allocated wins shown unavailable');
    assert.match(whyW, /Estimated wins changed by this trade[\s\S]{0,80}Unavailable/i);
    assert.match(whyW, /Observed starter points:[\s\S]*Darren Waller: 0 starts/i);
    assert.match(whyW, /Owner-provided context:/i);
    assert.doesNotMatch(whyW, /Direct reversal/i);
    assert.ok(report.checks.E.waller.tabs.every(t => t.visible), 'all grade tabs visible without horizontal scrolling');
    assert.equal(report.checks.E.waller.hero.whyVisible, true, 'Why this grade visible on opening');
    await shot('live-waller-overview');
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 10000 });

    // December Rice: rounded nonzero stays labeled, all first-level explanations open.
    await page.locator('#leagueTradesSearch').click();
    await page.locator('#leagueTradesSearch').fill('Rashee');
    await page.waitForTimeout(500);
    const riceDec = page.locator('#list > button').filter({ hasText: 'Dec 6, 2026' }).filter({ hasText: 'Rashee Rice' }).first();
    await riceDec.waitFor({ state: 'visible', timeout: 30000 });
    const riceDecText = norm(await riceDec.innerText());
    const riceDecImpact = norm(await riceDec.locator('.grade-impact-takeaway').innerText());
    assert.ok(riceDecImpact.length > 20, 'December Rice card has one evidence-backed takeaway');
    assert.equal(await riceDec.locator('.grade-impact').count(), 0, 'cards stop repeating win numbers');
    assert.match(riceDecImpact, /Rashee|rounded nonzero|Lineup points changed|Skat Pack|observed/i);
    assert.doesNotMatch(riceDecText, /Direct reversal/i);
    report.checks.C.riceDecTakeaway = norm(await riceDec.locator('.grade-takeaway').innerText());
    report.checks.C.riceDecImpact = riceDecImpact;
    report.checks.E.riceDec = await inspectTrade('Rice', riceDec, { assertWhy: /rounded nonzero/i });
    assert.match(report.checks.E.riceDec.why, /Allocated wins[\s\S]{0,80}≈\+0\.0/);
    assert.match(report.checks.E.riceDec.why, /rounded nonzero/i);
    assert.match(report.checks.E.riceDec.why, /Estimated wins changed by this trade/i);
    assert.doesNotMatch(report.checks.E.riceDec.why, /Direct reversal/i);
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 10000 });

    // Follow assets from the June trade's Overview list opens the focused lineage chain without opening full evidence.
    await page.locator('#leagueTradesSearch').click();
    await page.locator('#leagueTradesSearch').fill('Rashee');
    await page.waitForTimeout(500);
    const june = page.locator('#list > button').filter({ hasText: 'Jun 29, 2026' }).filter({ hasText: 'Rashee Rice' }).first();
    await june.scrollIntoViewIfNeeded();
    await june.click();
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 20000 });
    const followRice = page.locator('#gradePanel-overview a.grade-follow-link[aria-label="Follow assets: Rashee Rice"]').first();
    await followRice.scrollIntoViewIfNeeded();
    const followHref = await followRice.getAttribute('href');
    assert.ok(/section=lineage/.test(followHref), 'Follow assets carries section=lineage: ' + followHref);
    await followRice.click();
    await page.waitForURL(/section=lineage/);
    await page.locator('#lineageView:not(.hidden)').waitFor({ timeout: 20000 });
    await page.locator('#lineageTimeline .tl-event').first().waitFor({ timeout: 90000 });
    await page.locator('.lineage-focus').waitFor({ timeout: 20000 });
    const focus = norm(await page.locator('.lineage-focus').innerText());
    assert.match(focus, /Rashee Rice/i, 'lineage opens focused on Rashee Rice');
    assert.equal(await page.locator('#lineageExploreWrap').isVisible(), false, 'full 575-asset directory stays out of the focused timeline');
    const lineageText = norm(await page.locator('#lineageTimeline').innerText());
    assert.match(lineageText, /Jun 29, 2026/); assert.match(lineageText, /Dec 6, 2026/);
    assert.match(lineageText, /9 starts · 94\.6 starter points/);
    assert.match(lineageText, /Zach Charbonnet/); assert.match(lineageText, /Pick unresolved/i);
    assert.ok(/[?&]team=/.test(followHref), 'Follow assets carries the selected team: ' + followHref);
    await page.waitForTimeout(400);
    await noOverflow('live lineage');
    report.checks.lineage = { followHref, focus, timelineFirst: lineageText.slice(0, 320) };
    await shot('live-lineage-rice');

    // Managers (live): manager record, takeaway, inline chart before evidence, Sent+Received together.
    await page.goto(origin + '/today.html?league_id=' + LEAGUE + '&team=' + TEAM, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#body:not(.hidden)').waitFor({ timeout: 60000 });
    await page.locator('#linkManagers').scrollIntoViewIfNeeded();
    await page.locator('#linkManagers').click();
    await page.waitForURL('**/managers.html?**');
    await page.locator('.manager-brief').waitFor({ timeout: 90000 });
    await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 90000 });
    await page.waitForTimeout(700);
    const managers = await page.evaluate(() => {
      const brief = document.querySelector('.manager-brief'), ev = document.getElementById('tradeEvidence');
      const chart = brief?.querySelector('.manager-chart-svg');
      const cr = chart?.getBoundingClientRect(), nav = document.querySelector('.vn-bar')?.getBoundingClientRect();
      return { text: brief?.innerText.replace(/\s+/g, ' ').slice(0, 600), briefTop: Math.round((brief?.getBoundingClientRect().top || 0) + scrollY), evTop: Math.round((ev?.getBoundingClientRect().top || 0) + scrollY), evInLanding: !!ev?.offsetParent, chart: !!chart, chartRect: cr ? { top: Math.round(cr.top), bottom: Math.round(cr.bottom) } : null, navTop: Math.round(nav?.top || 0), sent: brief?.querySelectorAll('.mrt-label.is-sent').length || 0, received: brief?.querySelectorAll('.mrt-label.is-received').length || 0, viewTrade: brief?.querySelectorAll('.mrt-action.is-primary').length || 0, follow: [...(brief?.querySelectorAll('.mrt-action') || [])].filter(a => /Follow assets/.test(a.innerText)).length };
    });
    report.checks.managers = managers;
    assert.match(managers.text, /Manager overview/i); assert.match(managers.text, /Skat Pack/i);
    assert.equal(managers.evInLanding, false, 'full league evidence is not appended to the manager overview landing');
    assert.ok(managers.briefTop > 0, 'manager summary is in the landing view');
    assert.ok(managers.chart, 'live inline manager chart rendered');
    assert.equal(await page.locator('#yourRecord [data-mp-dest]').count(), 4, 'Trades, Results, Roster and Evidence destinations');
    await noOverflow('live managers');
    await shot('live-managers');
    // Trades is a named destination with Sent / Received, View trade and Follow assets.
    await page.locator('#yourRecord [data-mp-dest="trades"]').click();
    await page.waitForTimeout(600);
    const tradesPanel = page.locator('#yourRecord .mp-panel[data-mp-panel="trades"]');
    await tradesPanel.waitFor({ state: 'visible', timeout: 15000 });
    const liveTrades = await page.evaluate(() => ({
      sent: document.querySelectorAll('#yourRecord .mp-panel[data-mp-panel="trades"] .mrt-label.is-sent').length,
      received: document.querySelectorAll('#yourRecord .mp-panel[data-mp-panel="trades"] .mrt-label.is-received').length,
      viewTrade: document.querySelectorAll('#yourRecord .mp-panel[data-mp-panel="trades"] .mrt-action.is-primary').length,
      follow: [...document.querySelectorAll('#yourRecord .mp-panel[data-mp-panel="trades"] .mrt-action')].filter(a => /Follow assets/.test(a.innerText)).length
    }));
    report.checks.managers.trades = liveTrades;
    assert.ok(liveTrades.sent > 0 && liveTrades.received > 0, 'Sent and Received shown together in manager Trades');
    assert.ok(liveTrades.viewTrade > 0, 'View trade shown beside manager trade');
    assert.ok(liveTrades.follow > 0, 'Follow assets shown beside manager trade');
    await noOverflow('live manager trades');
    await shot('live-managers-trades');
    await tradesPanel.locator('.m-back').click();
    await page.waitForTimeout(500);
    assert.ok(await page.locator('.manager-brief').isVisible(), 'Back from Trades restores the manager summary');
    // Evidence is a named destination; Back returns to the manager summary.
    await page.locator('#yourRecord [data-mp-dest="evidence"]').click();
    await page.waitForTimeout(500);
    const evPanel = page.locator('#yourRecord .mp-panel[data-mp-panel="evidence"]');
    await evPanel.waitFor({ state: 'visible', timeout: 15000 });
    assert.ok(await page.locator('#tradeEvidence').isVisible(), 'Evidence destination shows the league evidence report');
    assert.match(norm(await evPanel.innerText()).slice(0, 400), /Evidence|League evidence|Trade evidence/i);
    await evPanel.locator('.m-back').click();
    await page.waitForTimeout(500);
    assert.ok(await page.locator('.manager-brief').isVisible(), 'Back from Evidence restores the manager summary');
    assert.equal(await page.locator('#yourRecord .mp-panel:visible').count(), 0, 'no manager report panel remains open after Back');

    assert.deepEqual(errors, [], 'Live smoke JavaScript errors: ' + errors.join(' | '));
    report.endedAt = new Date().toISOString();
    const out = path.join(ROOT, 'docs', 'vault-phone', 'live-smoke-' + engine + '.json');
    fs.writeFileSync(out, JSON.stringify(report, null, 2));
    console.log('PASS live League of Gold phone smoke at 390px (' + engine + ' ' + await browser.version() + ')');
    console.log(JSON.stringify({ league: { title: league.title, chartRect: league.chartRect, navTop: league.navTop }, wallerTakeaway: report.checks.C.wallerTakeaway, riceDecTakeaway: report.checks.C.riceDecTakeaway, lineageFocus: focus, managers: { chart: managers.chart, sent: managers.sent, received: managers.received, briefTop: managers.briefTop, evTop: managers.evTop } }, null, 1));
    console.log('Wrote ' + path.relative(ROOT, out));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
  }
})().catch(e => { console.error(e && e.stack || e); process.exitCode = 1; });
