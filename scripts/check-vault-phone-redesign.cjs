#!/usr/bin/env node
'use strict';
/* Vault phone redesign acceptance with a deterministic populated Sleeper fixture.
   Run: node scripts/check-vault-phone-redesign.cjs chromium
        node scripts/check-vault-phone-redesign.cjs webkit
        VAULT_WIDTHS=320,390,430,1280 node scripts/check-vault-phone-redesign.cjs chromium
   Covers tasks A, B, E (fixture trade detail) and F plus Market, Managers, lineage
   reachability, the four-tab navigation, the verdict dock/inline result and no overflow.
   Live League of Gold read-only smoke for Waller/Rice is scripts/check-trade-back-browser.cjs
   and scripts/check-vault-phone-live-smoke.cjs. Never submits a Sleeper trade. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const { buildFixture, fixtureRoute } = require('./lib-vault-browser-fixture.cjs');
const ROOT = path.join(__dirname, '..'), SHOTS = path.join(ROOT, 'docs', 'vault-phone', 'screenshots');
const LID = '123456789012';
const engine = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
const WIDTHS = (process.env.VAULT_WIDTHS || '320,390,430,1280').split(',').map(Number);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

async function goTab(page, dest, width) {
  const map = { League: 'today', Trade: width < 768 ? 'trade_home' : 'trade', Players: 'players', Market: 'market' };
  if (width < 768) {
    const tab = page.locator('.vn-bar a[data-destination="' + dest + '"]');
    assert.equal(await tab.count(), 1, 'bottom tab ' + dest);
    await tab.click();
  } else {
    const link = page.locator('.vn-sidebar a[data-workspace-key="' + map[dest] + '"]');
    assert.equal(await link.count(), 1, 'sidebar destination ' + dest);
    await link.click();
  }
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(400);
}
async function navChecks(page, width, active) {
  if (width < 768) {
    assert.ok(await page.locator('.vn-bar').isVisible(), 'four-tab bottom navigation visible');
    const labels = await page.locator('.vn-bar a span').allTextContents();
    assert.deepEqual(labels, ['League', 'Trade', 'Players', 'Market']);
    assert.equal(await page.locator('.vn-bar a[aria-current="page"]').count(), 1, 'one active mobile destination');
    assert.equal(norm(await page.locator('.vn-bar a[aria-current="page"]').innerText()), active);
    const style = await page.locator('.vn-bar a[aria-current="page"]').evaluate(el => {
      const active = getComputedStyle(el), before = getComputedStyle(el, '::before');
      const inactiveEl = [...el.parentElement.children].find(x => x !== el), inactive = getComputedStyle(inactiveEl);
      const r = el.getBoundingClientRect();
      return { h: r.height, bg: active.backgroundColor, ibg: inactive.backgroundColor, fw: active.fontWeight, ifw: inactive.fontWeight, bar: before.content, barH: before.height };
    });
    assert.ok(style.h >= 44, 'bottom tab touch height ' + style.h);
    assert.ok(style.bar && style.bar !== 'none' && parseFloat(style.barH) > 0, 'active tab has a visible marker besides color');
    assert.ok(style.bg !== style.ibg || style.fw !== style.ifw, 'active tab differs by more than color');
  } else {
    assert.equal(await page.locator('.vn-bar').isVisible(), false, 'desktop uses the sidebar');
    assert.ok(await page.locator('.vn-sidebar').isVisible());
    const keys = await page.locator('.vn-sidebar a[data-workspace-key]').evaluateAll(els => els.map(e => e.dataset.workspaceKey));
    for (const key of ['today', 'overview', 'managers', 'activity', 'playoffs', 'draft', 'transition', 'trade', 'market', 'database', 'lab', 'status', 'method']) assert.ok(keys.includes(key), 'desktop sidebar destination ' + key);
    for (const key of ['trade_home', 'players']) assert.ok(!keys.includes(key), 'mobile-only destination stays out of desktop sidebar: ' + key);
    assert.deepEqual(await page.locator('.vn-sidebar .v2-nav-section h2').allTextContents(), ['Home', 'League', 'Trade', 'Market', 'More']);
    assert.equal(await page.locator('.vn-sidebar a[aria-current="page"]').count(), 1, 'one active desktop sidebar destination');
    const widthNow = await page.locator('.vn-sidebar').evaluate(el => Math.round(el.getBoundingClientRect().width));
    const padLeft = await page.evaluate(() => parseFloat(getComputedStyle(document.body).paddingLeft));
    assert.ok(Math.abs(widthNow - 218) <= 1 && Math.abs(padLeft - 218) <= 1, 'deployed PC sidebar width/padding: ' + widthNow + '/' + padLeft);
    assert.equal(norm(await page.locator('#v2DirectoryOpen').innerText()), 'More Alt K');
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'horizontal overflow at ' + width + ' on ' + (await page.title()));
}
async function desktopChecks(page, origin, run, shot, LID, expectedRecord) {
  // League: deployed PC order and phone-only chart/cards hidden.
  await page.goto(origin + '/today.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
  await page.locator('#body:not(.hidden)').waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  await navChecks(page, 1280, 'League');
  const league = await page.evaluate(() => {
    const q = s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() || '';
    const top = s => { const el = document.querySelector(s); return el && el.offsetParent ? Math.round(el.getBoundingClientRect().top + scrollY) : null; };
    return { kicker: q('#leagueKicker'), status: q('#status'), tiles: q('#tiles'),
      chartDisplay: getComputedStyle(document.querySelector('#weeklyProduction')).display, linksDisplay: getComputedStyle(document.querySelector('#leagueLinks')).display,
      workspace: [...document.querySelectorAll('.vn-workspace-scope a')].map(a => a.textContent.trim()),
      order: { tiles: top('#tiles'), toolbar: top('.dashboard-toolbar'), quick: top('.dash-quick'), outlook: top('#teamOutlook') },
      quickCols: getComputedStyle(document.querySelector('.dash-quick .dash-quick-grid')).gridTemplateColumns.split(' ').length,
      overflow: document.documentElement.scrollWidth - innerWidth };
  });
  run.checks.desktopLeague = league;
  assert.equal(league.kicker, 'FRONT OFFICE / DASHBOARD');
  assert.match(league.status, /^Your team today · /);
  assert.match(league.tiles, new RegExp('Record .*' + expectedRecord, 'i'));
  assert.match(league.tiles, /Playoff odds .*(?:100|\d{1,2})%/i);
  assert.match(league.tiles, /Title odds .*(?:100|\d{1,2})%/i);
  assert.match(league.tiles, /Roster value rank .*1st.*of 10/i);
  assert.equal(league.chartDisplay, 'none', 'inline chart hidden on desktop');
  assert.equal(league.linksDisplay, 'none', 'phone link cards hidden on desktop');
  assert.deepEqual(league.workspace, ['Dashboard', 'Weekly recap']);
  assert.ok(league.order.tiles < league.order.toolbar && league.order.toolbar < league.order.quick && league.order.quick < league.order.outlook, 'deployed League order: ' + JSON.stringify(league.order));
  assert.equal(league.quickCols, 2, 'deployed League quick actions use two columns on desktop');
  assert.equal(league.overflow, 0);
  await shot('after-desktop-league');

  // Trade entry: sidebar links to the Calculator and the chooser URL redirects on desktop.
  const tradeHref = await page.locator('.vn-sidebar a[data-workspace-key="trade"]').getAttribute('href');
  assert.ok(/\/trade\.html\?/.test(tradeHref) && !/trade_home/.test(tradeHref), 'desktop sidebar Trade opens Calculator: ' + tradeHref);
  await page.goto(origin + '/trade_home.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
  await page.waitForURL('**/trade.html?**');
  await page.waitForFunction(() => document.getElementById('teamA')?.value === '1', null, { timeout: 30000 });
  await navChecks(page, 1280, 'Trade');
  const trade = await page.evaluate(() => ({
    path: location.pathname, query: location.search,
    tabs: [...document.querySelectorAll('.trade-desktop-tabs a')].map(a => a.textContent.trim()),
    desktopTabsVisible: !!document.querySelector('.trade-desktop-tabs')?.offsetParent,
    phoneTabsVisible: !!document.querySelector('.trade-phone-tabs')?.offsetParent,
    selectable: document.getElementById('teamA')?.value, overflow: document.documentElement.scrollWidth - innerWidth }));
  run.checks.desktopTrade = trade;
  assert.equal(trade.path, '/trade.html');
  assert.ok(trade.query.includes('league_id=' + LID));
  assert.ok(trade.desktopTabsVisible && !trade.phoneTabsVisible);
  assert.deepEqual(trade.tabs, ['Trade Calculator', 'Trade Coach', 'Trade Grades ↗', 'Managers ↗', 'Draft Center ↗', 'Activity ↗']);
  assert.equal(trade.selectable, '1');
  assert.equal(trade.overflow, 0);
  await shot('after-desktop-trade');

  // Managers: deployed order, no phone brief/chart, production scorecard and shortcuts restored.
  await page.goto(origin + '/managers.html?league_id=' + LID, { waitUntil: 'domcontentloaded' });
  await page.locator('#tradeEvidence:not(.hidden)').waitFor({ timeout: 60000 });
  await page.locator('#summary:not(.hidden)').waitFor({ timeout: 60000 });
  await page.locator('#yourRecord:not(.hidden) .manager-desktop-scorecard').waitFor({ timeout: 60000 });
  await page.waitForTimeout(500);
  await navChecks(page, 1280, 'League');
  const managers = await page.evaluate(() => {
    const q = s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() || '';
    const top = s => { const el = document.querySelector(s); return el && el.offsetParent ? Math.round(el.getBoundingClientRect().top + scrollY) : null; };
    return { briefDisplay: getComputedStyle(document.querySelector('.manager-brief')).display,
      scorecard: !!document.querySelector('#yourRecord .manager-desktop-scorecard')?.offsetParent,
      shortcuts: [...document.querySelectorAll('#managerShortcuts a')].map(a => a.textContent.trim()), shortcutsVisible: !!document.querySelector('#managerShortcuts')?.offsetParent,
      order: { evidence: top('#tradeEvidence'), lifecycle: top('#assetLifecycleExplorer'), shortcuts: top('#managerShortcuts'), search: top('#managerSearchTools'), summary: top('#summary'), record: top('#yourRecord'), market: top('#managerMarketDetails') },
      overflow: document.documentElement.scrollWidth - innerWidth };
  });
  run.checks.desktopManagers = managers;
  assert.equal(managers.briefDisplay, 'none', 'phone manager brief hidden on desktop');
  assert.ok(managers.scorecard, 'production manager scorecard restored on desktop');
  assert.ok(managers.shortcutsVisible);
  assert.deepEqual(managers.shortcuts, ['Trade Calculator ↗', 'Trade Coach ↗', 'Trade Grades ↗', 'Draft Center ↗', 'All league transactions ↗']);
  assert.ok(managers.order.evidence < managers.order.lifecycle && managers.order.lifecycle < managers.order.shortcuts && managers.order.shortcuts < managers.order.search && managers.order.search < managers.order.summary && managers.order.summary < managers.order.record && managers.order.record < managers.order.market, 'deployed Managers order: ' + JSON.stringify(managers.order));
  assert.equal(managers.overflow, 0);
  await shot('after-desktop-managers');

  // Market: deployed heading/labels and no phone intro or lookup hero.
  await page.goto(origin + '/market.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
  await page.locator('#marketTabs button').first().waitFor({ timeout: 30000 });
  await page.locator('#marketTabs button').filter({ hasText: 'All players' }).waitFor({ timeout: 30000 });
  await page.locator('#marketTabs button').filter({ hasText: /^All players$/ }).click();
  await page.locator('#allBody tr').first().waitFor({ timeout: 45000 });
  await page.waitForTimeout(400);
  await navChecks(page, 1280, 'Market');
  const market = await page.evaluate(() => ({
    introDisplay: getComputedStyle(document.querySelector('.vault-page-intro')).display,
    heroDisplay: getComputedStyle(document.querySelector('.market-lookup-hero')).display,
    tabs: [...document.querySelectorAll('#marketTabs button')].map(b => b.textContent.trim()),
    heading: document.querySelector('#allTitle')?.textContent.trim(),
    shortcut: document.querySelector('.vault-view-tabs a')?.textContent.trim(),
    workspaces: [...document.querySelectorAll('.vn-workspace-scope a')].map(a => a.textContent.trim()),
    overflow: document.documentElement.scrollWidth - innerWidth }));
  run.checks.desktopMarket = market;
  assert.equal(market.introDisplay, 'none', 'phone Market intro hidden on desktop');
  assert.equal(market.heroDisplay, 'none', 'phone Market lookup hero hidden on desktop');
  assert.ok(market.tabs.includes('All players') && !market.tabs.includes('Market overview'));
  assert.equal(market.heading, 'All players by market');
  assert.equal(market.shortcut, 'Completed trade search ↗');
  assert.deepEqual(market.workspaces, ['Player Market', 'Trade Database', 'Trade Lab', 'Market & profiles', 'Rankings', 'Compare players']);
  assert.equal(market.overflow, 0);
  await shot('after-desktop-market');
}
async function measure(page) { return page.evaluate(() => ({ scrollY: Math.round(window.scrollY), height: document.documentElement.scrollHeight, width: innerWidth })); }
async function scrollDistanceTo(page, locator) {
  return locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { scrollNeeded: Math.max(0, Math.round(r.top + window.scrollY - Math.min(innerHeight * 0.45, innerHeight - 120))), top: Math.round(r.top), bottom: Math.round(r.bottom) };
  });
}
async function dockSafety(page) {
  return page.evaluate(() => {
    const dock = document.getElementById('verdictDock');
    if (!dock) return { exists: false, ok: true };
    if (dock.classList.contains('hidden') || dock.getBoundingClientRect().height < 2) return { exists: true, visible: false, ok: true };
    const dr = dock.getBoundingClientRect(), overlap = (a, b) => !(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1);
    const hits = [];
    const nav = document.querySelector('.vn-bar'); if (nav && overlap(dr, nav.getBoundingClientRect())) hits.push('bottom navigation');
    const active = document.activeElement;
    if (active && active !== document.body && active.matches && active.matches('button,a,input,select,textarea,[tabindex]')) {
      const ar = active.getBoundingClientRect();
      if (ar.height > 0 && overlap(dr, ar)) hits.push('focused control');
    }
    for (const el of document.querySelectorAll('#rosterPanelA button,#rosterPanelB button,#rosterPanelA a,#rosterPanelB a,#rosterPanelA [role="button"],#rosterPanelB [role="button"],.trade-rosters input,.trade-rosters select,#tradeTabs button,.trade-analysis-actions button,.trade-analysis-actions a,.vn-bar a')) {
      if (!el.offsetParent) continue;
      const er = el.getBoundingClientRect();
      if (er.width < 2 || er.height < 2) continue;
      if (overlap(dr, er)) hits.push((el.id || el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 40));
    }
    return { exists: true, visible: true, ok: hits.length === 0, hits, rect: { top: Math.round(dr.top), bottom: Math.round(dr.bottom) } };
  });
}

(async () => {
  let browser, server;
  fs.mkdirSync(SHOTS, { recursive: true });
  const report = { engine, widths: WIDTHS, startedAt: new Date().toISOString(), runs: {} };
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
    const fixture = buildFixture();
    const { wins, losses, ties, fpts, fpts_decimal } = fixture.rosters.find(r => r.roster_id === 1).settings;
    const expectedRecord = [wins, losses, ...(ties ? [ties] : [])].join('-');
    const fixturePts = fpts + (fpts_decimal || 0) / 100;
    const expectedPpg = (fixturePts / 14).toFixed(1);
    const fixturePtsText = Math.round(fixturePts).toLocaleString('en-US');
    const scores = Object.values(fixture.matchups).map(rows => rows.find(r => r.roster_id === 1).points);
    const expectedAverage = (scores.reduce((sum, points) => sum + points, 0) / scores.length).toFixed(1);
    fixture.league.league_id = LID;
    fixture.drafts[0].season = '2026';
    fixture.drafts[0].status = 'complete';
    browser = await pw[engine].launch(engine === 'chromium'
      ? { executablePath: process.env.CHROMIUM_PATH || undefined, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] }
      : { headless: true });

    for (const width of WIDTHS) {
      const run = report.runs[width] = { screenshots: {}, checks: {} };
      const ctx = await browser.newContext({ viewport: { width, height: width >= 1280 ? 900 : 844 }, deviceScaleFactor: 1 });
      await ctx.route('**/*', fixtureRoute(fixture, origin));
      await ctx.addInitScript(([lid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, '1'); } catch {} }, [LID]);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' && /ReferenceError|TypeError|is not defined|Cannot read/.test(m.text())) errors.push('console: ' + m.text()); });
      const shot = async (name) => { const p = path.join(SHOTS, name + '-' + width + '.png'); await page.screenshot({ path: p }); run.screenshots[name] = path.relative(ROOT, p); };
      if (width >= 768) {
        await desktopChecks(page, origin, run, shot, LID, expectedRecord);
        assert.deepEqual(errors, [], 'Browser JavaScript errors at ' + width + ': ' + errors.join(' | '));
        run.errors = errors;
        await ctx.close();
        console.log('PASS ' + engine + ' at ' + width + 'px: deployed PC sidebar, League order, Trade entry, Managers order, Market labels');
        continue;
      }

      // ---------- A. League home ----------
      await page.goto(origin + '/today.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
      await page.locator('#body:not(.hidden)').waitFor({ timeout: 30000 });
      await page.locator('#weeklyProduction svg').waitFor({ timeout: 20000 });
      await page.waitForFunction(() => /6,847/.test(document.getElementById('wpScoreNote')?.innerText || ''), null, { timeout: 15000 });
      await page.waitForTimeout(500);
      await navChecks(page, width, 'League');
      const league = await page.evaluate(() => {
        const q = s => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() || '';
        const chart = document.querySelector('#weeklyProduction'), cr = chart?.getBoundingClientRect();
        const bars = [...document.querySelectorAll('#weeklyProduction .wp-plot rect')].map(r => r.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
        const navEl = document.querySelector('.vn-bar'), nvr = navEl?.getBoundingClientRect();
        const navTop = nvr && nvr.height > 2 ? Math.round(nvr.top) : innerHeight;
        const linksEl = document.getElementById('leagueLinks'), lr = linksEl?.getBoundingClientRect();
        return {
          title: q('#title'), kicker: q('#leagueKicker'), status: q('#status'), tiles: q('#tiles'), note: q('#wpScoreNote'),
          chart: q('#weeklyProduction'), chartRect: cr ? { top: Math.round(cr.top), bottom: Math.round(cr.bottom) } : null,
          bars: bars.length, chartText: q('#weeklyProduction'), height: innerHeight, navTop,
          pageHeight: document.documentElement.scrollHeight,
          linksBottom: lr ? Math.round(lr.bottom + scrollY) : null, linkCount: linksEl ? linksEl.querySelectorAll('a').length : 0,
          oldDashboardVisible: ['.dashboard-toolbar', '.dash-workspace', '#sinceVisit', '#coachLauncher'].filter(sel => { const el = document.querySelector(sel); return !!(el && el.offsetParent); }),
          links: ['linkTeamOverview', 'linkManagers', 'linkStandings', 'linkDraft'].map(id => { const el = document.getElementById(id), r = el?.getBoundingClientRect(); return { id, text: q('#' + id), href: el?.getAttribute('href') || '', top: r ? Math.round(r.top + scrollY) : null, scrollToReveal: r ? Math.max(0, Math.round(r.bottom + scrollY - navTop)) : null }; }),
          scrollY: Math.round(scrollY), overflow: document.documentElement.scrollWidth - innerWidth
        };
      });
      run.checks.A = { firstScreen: { scrollY: league.scrollY, height: league.height, pageHeight: league.pageHeight, chartRect: league.chartRect, navTop: league.navTop, bars: league.bars, scrollToShowChart: Math.max(0, Math.round((league.chartRect?.bottom || 0) - league.navTop)) }, links: league.links };
      assert.match(league.kicker, /League .*Vault Audit Fixture Dynasty/i);
      assert.equal(league.title, 'Skat Pack');
      assert.match(league.status, /Vault Audit Fixture Dynasty.*selected team/);
      assert.match(league.tiles, new RegExp('Team record ' + expectedRecord, 'i'));
      assert.match(league.tiles, /Roster value [1-9][\d,]*/i);
      assert.match(league.tiles, /1st of 10\b/i);
      // Scoring labels use the correct source: season points / regular weeks with scores, not decisions.
      assert.match(league.tiles, new RegExp(expectedPpg.replace('.', '\\.') + ' PPG'));
      assert.match(league.tiles, /14 regular weeks \(W1–W14\)/);
      const noteRe = new RegExp('PPG: ' + fixturePtsText.replace(',', ',') + ' pts ÷ 14 regular weeks \\(W1–W14\\), not 14 H2H \\+ median decisions');
      assert.match(league.note, noteRe);
      assert.match(league.note, /Chart avg: 18 scored weeks \(W1–W18\)/);
      assert.ok(league.bars >= 2, 'inline weekly production chart bars');
      assert.match(league.chartText, /Weekly production/i);
      assert.match(league.chartText, /season average/i);
      assert.ok(league.chartRect.top >= 0 && league.chartRect.bottom <= league.navTop + 1, 'chart fully visible in the first screen above the bottom navigation without scrolling: ' + JSON.stringify({ chart: league.chartRect, navTop: league.navTop }));
      // Phone League ends after the overview and exactly four shortcuts; the old dashboard is not appended below.
      assert.equal(league.linkCount, 4, 'exactly four League destinations');
      assert.deepEqual(league.oldDashboardVisible, [], 'old dashboard tabs, workspace and duplicate links are hidden on phones');
      assert.ok(league.pageHeight - league.linksBottom <= 130, 'page ends after the four shortcuts and bottom padding: ' + JSON.stringify({ pageHeight: league.pageHeight, linksBottom: league.linksBottom }));
      // Full season is the default view: all 18 scored fixture weeks fit without horizontal scroll and every week is inspectable.
      assert.equal(await page.locator('#weeklyProduction [data-wp-bar]').count(), 18, 'full-season default shows every scored week');
      assert.equal(await page.locator('#weeklyProduction [data-wp-range="all"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#weeklyProduction [data-wp-range="last6"]').getAttribute('aria-pressed'), 'false');
      assert.ok(league.chartText.includes('Showing Full season (W1–W18) · 18 weeks with scores · Season average ' + expectedAverage + ' pts'), league.chartText);
      assert.ok(league.chartText.includes('Season avg ' + expectedAverage), league.chartText);
      assert.equal(await page.locator('#wpWeekSelect option').count(), 19, 'week inspector lists all 18 scored weeks');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, 'no horizontal scroll with full season at ' + width);
      for (let i = 0; i < 18; i++) {
        await page.locator('#wpWeekSelect').selectOption(String(i));
        assert.match(norm(await page.locator('#wpReadout').innerText()), new RegExp('^Week ' + (i + 1) + ' · '), 'week ' + (i + 1) + ' inspectable at ' + width);
      }
      await page.locator('[data-wp-range="last6"]').click();
      assert.equal(await page.locator('#weeklyProduction [data-wp-bar]').count(), 6, 'recent toggle shows 6 weeks');
      assert.match(norm(await page.locator('#weeklyProduction .ds-chart-sub').innerText()), /Recent weeks \(W13–W18\) · last 6 of 18 weeks with scores/i);
      assert.equal(await page.locator('#wpWeekSelect option').count(), 7);
      if (width === 390) await shot('after-league-last6');
      await page.locator('[data-wp-range="all"]').click();
      assert.equal(await page.locator('#weeklyProduction [data-wp-bar]').count(), 18, 'full season returns');
      run.checks.A.fullSeason = { bars: 18, defaultRange: 'all', inspected: 18, recentBars: 6, last6Label: 'W13–W18', overflow: 0 };
      for (const l of league.links) { assert.ok(l.text, l.id + ' label'); assert.ok(l.href.includes('league_id=' + LID), l.id + ' carries league'); }
      assert.ok(league.links.find(l => l.id === 'linkManagers').href.includes('managers.html'));
      assert.ok(league.links.find(l => l.id === 'linkDraft').href.includes('draft.html'));
      assert.ok(!(await page.locator('#linkDraft').evaluate(el => el.classList.contains('is-upcoming'))), 'completed draft is not promoted');
      await shot('after-league');

      // Upcoming draft is prominent only with reliable pre_draft evidence.
      fixture.drafts[0].status = 'pre_draft';
      await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
      await page.goto(origin + '/today.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
      await page.locator('#body:not(.hidden)').waitFor({ timeout: 30000 });
      await page.locator('#linkDraft.is-upcoming').waitFor({ timeout: 15000 });
      assert.equal(await page.locator('#leagueLinks a').first().getAttribute('id'), 'linkDraft', 'upcoming Draft moves first');
      assert.match(norm(await page.locator('#linkDraft').innerText()), /Upcoming/);
      run.checks.A.upcomingDraft = norm(await page.locator('#linkDraft').innerText());
      if (width === 390) await shot('after-league-draft-upcoming');
      fixture.drafts[0].status = 'complete';

      // Managers inside League: compact selected-manager summary + chart; full report and trades are destinations.
      await page.goto(origin + '/today.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
      await page.locator('#body:not(.hidden)').waitFor({ timeout: 30000 });
      await navChecks(page, width, 'League');
      await page.locator('#linkManagers').scrollIntoViewIfNeeded();
      await page.locator('#linkManagers').click();
      await page.waitForURL('**/managers.html?**');
      await page.locator('.manager-brief').waitFor({ timeout: 45000 });
      await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 45000 });
      await page.waitForTimeout(500);
      await navChecks(page, width, 'League');
      const managers = await page.evaluate(() => {
        const brief = document.querySelector('.manager-brief'), ev = document.getElementById('tradeEvidence');
        return { text: brief?.innerText.replace(/\s+/g, ' ').slice(0, 700), briefTop: brief?.getBoundingClientRect().top + scrollY,
          chart: !!brief?.querySelector('.manager-chart-svg'),
          evVisible: !!(ev && ev.offsetParent),
          legacyVisible: ['#assetLifecycleExplorer', '#managerMarketDetails', '#managerShortcuts', '#summary', '#tradeEvidence', '.manager-desktop-scorecard'].filter(sel => { const el = document.querySelector(sel); return !!(el && el.offsetParent); }),
          dests: [...document.querySelectorAll('[data-mp-dest]')].map(b => ({ key: b.dataset.mpDest, text: b.innerText.replace(/\s+/g, ' ').trim() })) };
      });
      run.checks.managers = managers;
      assert.match(managers.text, /Manager overview/i);
      assert.match(managers.text, /Skat Pack/);
      assert.ok(managers.text.includes(expectedRecord), 'manager summary shows fixture record');
      assert.match(managers.text, /Allocated trade win impact/i);
      // The basic fixture has no covered trade weeks: the brief must say the chart and win impact are unavailable, never zero.
      assert.match(managers.text, /Chart unavailable: no season has covered trade weeks yet/i);
      assert.match(managers.text, /Missing outcomes are not shown as zero/i);
      assert.match(managers.text, /Unavailable/i);
      // One tap on a manager opens only the summary; the whole report is not revealed on arrival.
      assert.equal(managers.evVisible, false, 'league evidence is not appended to the manager phone landing');
      assert.deepEqual(managers.legacyVisible, [], 'old manager report sections stay hidden on the landing');
      assert.deepEqual(managers.dests.map(d => d.key), ['trades', 'results', 'roster', 'evidence']);
      await shot('after-managers');

      // Trades destination: Sent and Received shown together, with View trade and Follow assets.
      await page.locator('[data-mp-dest="trades"]').click();
      const mgrTradesPanel = page.locator('.mp-panel[data-mp-panel="trades"]');
      await mgrTradesPanel.waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(300);
      const managerTrades = await page.evaluate(() => ({
        sent: document.querySelectorAll('.mp-panel[data-mp-panel="trades"] .mrt-label.is-sent').length,
        received: document.querySelectorAll('.mp-panel[data-mp-panel="trades"] .mrt-label.is-received').length,
        viewTrade: document.querySelectorAll('.mp-panel[data-mp-panel="trades"] .mrt-action.is-primary').length,
        follow: [...document.querySelectorAll('.mp-panel[data-mp-panel="trades"] .mrt-action')].filter(a => /Follow assets/.test(a.innerText)).length,
        briefVisible: !!document.querySelector('.manager-brief')?.offsetParent
      }));
      run.checks.managerTrades = managerTrades;
      assert.ok(managerTrades.sent > 0 && managerTrades.received > 0, 'Sent and Received shown together in manager Trades');
      assert.ok(managerTrades.viewTrade > 0, 'View trade shown beside manager trade');
      assert.ok(managerTrades.follow > 0, 'Follow assets shown beside manager trade');
      assert.equal(managerTrades.briefVisible, false, 'manager summary yields to the focused Trades view');
      if (width === 390) await shot('after-managers-trades');
      await mgrTradesPanel.locator('.m-back').click();
      await page.waitForTimeout(450);
      assert.ok(await page.locator('.manager-brief').isVisible(), 'Back from Trades restores the manager summary');

      // Results and Evidence are focused destinations too; Back always returns to the summary.
      await page.locator('[data-mp-dest="results"]').click();
      const mgrResultsPanel = page.locator('.mp-panel[data-mp-panel="results"]');
      await mgrResultsPanel.waitFor({ state: 'visible', timeout: 15000 });
      assert.ok(norm(await mgrResultsPanel.innerText()).length > 80, 'Results destination has manager report content');
      await mgrResultsPanel.locator('.m-back').click();
      await page.waitForTimeout(400);
      await page.locator('[data-mp-dest="evidence"]').click();
      const mgrEvidencePanel = page.locator('.mp-panel[data-mp-panel="evidence"]');
      await mgrEvidencePanel.waitFor({ state: 'visible', timeout: 15000 });
      await page.locator('#tradeEvidence').waitFor({ state: 'visible', timeout: 15000 });
      assert.ok(await page.locator('#tradeEvidence').isVisible(), 'Evidence destination shows the full league evidence report');
      assert.ok(await page.locator('#assetLifecycleExplorer').isVisible(), 'Evidence destination includes the lifecycle explorer');
      await mgrEvidencePanel.locator('.m-back').click();
      await page.waitForTimeout(450);
      assert.ok(await page.locator('.manager-brief').isVisible(), 'Back from Evidence restores the manager summary');
      assert.equal(await page.locator('#yourRecord .mp-panel:visible').count(), 0, 'no manager report panel remains open on the summary');

      // ---------- B. Trade chooser, calculator, Skattebo offer, replacement, Back ----------
      await page.goto(origin + '/today.html?league_id=' + LID + '&team=1', { waitUntil: 'domcontentloaded' });
      await page.locator('#body:not(.hidden)').waitFor({ timeout: 30000 });
      await goTab(page, 'Trade', width);
      await page.waitForURL('**/trade_home.html?**');
      await navChecks(page, width, 'Trade');
      const chooser = await page.locator('.trade-menu-card').evaluateAll(els => els.slice(0, 4).map(e => ({ label: e.innerText.replace(/\s+/g, ' ').trim(), href: e.getAttribute('href') })));
      run.checks.B = { chooser };
      const chooserLabels = chooser.map(c => c.label.toLowerCase());
      for (const want of ['build a trade', 'trade grades', 'trade history', 'trade lineage']) assert.ok(chooserLabels.some(l => l.startsWith(want)), 'chooser names ' + want + ': ' + JSON.stringify(chooserLabels));
      for (const c of chooser) assert.ok(c.href.includes('league_id=' + LID), 'chooser link keeps league');
      assert.ok(chooser[2].href.includes('section=history') && chooser[3].href.includes('section=lineage'));
      assert.ok(await page.locator('#tradeCoachLink').getAttribute('href') && (await page.locator('#tradeCoachLink').getAttribute('href')).includes('coach=discover'));
      assert.ok(await page.locator('#strategyLabLink').isVisible());
      await shot('after-trade-menu');
      await page.locator('#buildTradeLink').click();
      await page.waitForURL('**/trade.html?**');
      await page.waitForFunction(() => document.getElementById('teamA')?.value === '1', null, { timeout: 30000 });
      await page.waitForTimeout(500);
      // Phone calculator arrival: offer action state first; the roster picker is a focused view, not appended.
      const tradeLanding = await page.evaluate(() => ({
        view: document.body.dataset.tradePhoneView, height: document.documentElement.scrollHeight,
        pickerVisible: !!document.querySelector('.trade-picker')?.offsetParent,
        actionsVisible: !!document.getElementById('tradePhoneOfferActions')?.offsetParent,
        addA: document.getElementById('tradeAddA')?.innerText.trim(), addB: document.getElementById('tradeAddB')?.innerText.trim(),
        dockVisible: !!document.getElementById('verdictDock')?.offsetParent
      }));
      run.checks.B.landing = tradeLanding;
      assert.equal(tradeLanding.view, 'offer');
      assert.equal(tradeLanding.pickerVisible, false, 'roster picker is not appended to the offer landing');
      assert.equal(tradeLanding.actionsVisible, true, 'offer actions are visible on arrival');
      assert.equal(tradeLanding.addA, 'Add your assets');
      assert.equal(tradeLanding.addB, 'Choose a trade partner');
      assert.equal(tradeLanding.dockVisible, false, 'floating verdict dock is not shown over the phone calculator');
      assert.ok(tradeLanding.height <= 900, 'empty phone calculator lands in about one screen: ' + tradeLanding.height);

      // Focused picker: choose partner and add the incoming asset.
      await page.locator('#tradeAddB').click();
      await page.waitForTimeout(350);
      assert.equal(await page.evaluate(() => location.hash), '#add-b');
      assert.equal(await page.evaluate(() => document.body.dataset.tradePhoneView), 'add-b');
      assert.ok(await page.locator('.trade-picker').isVisible(), 'focused roster picker opens for their assets');
      assert.ok(await page.locator('#rosterPanelB').isVisible());
      assert.ok(await page.locator('#rosterPanelA').isHidden(), 'only the active team roster is shown');
      assert.ok(await page.locator('#tradePhoneOfferActions').isHidden(), 'offer actions yield to the focused picker');
      const partner = page.getByRole('combobox', { name: 'Trade partner' });
      await partner.waitFor({ state: 'visible', timeout: 30000 });
      await partner.click(); await partner.fill('Salt Factory'); await page.waitForTimeout(300); await partner.press('Enter');
      await page.waitForFunction(() => document.getElementById('teamB')?.value === '4', null, { timeout: 5000 });
      await page.waitForTimeout(600);
      await page.locator('#rosterSearchB').fill('Skattebo'); await page.waitForTimeout(500);
      await page.locator('#playersB [data-asset-row] .trade-asset-row').filter({ hasText: 'Skattebo' }).first().click();
      await page.waitForFunction(() => /Cam Skattebo/.test(document.getElementById('tradePackage')?.innerText || ''), null, { timeout: 8000 });
      assert.equal(await page.locator('#rosterSearchB').inputValue(), 'Skattebo', 'partner search stays active');
      assert.match(norm(await page.locator('#playersB .trade-pinned-group').innerText()), /Skattebo/);

      // Focused picker: switch to your assets; per-team search, filters and pinned selection stay intact.
      await page.locator('#tradePickerPhoneBar [data-pick-side="A"]').click(); await page.waitForTimeout(350);
      assert.equal(await page.evaluate(() => location.hash), '#add-a');
      assert.equal(await page.evaluate(() => document.body.dataset.tradePhoneView), 'add-a');
      assert.ok(await page.locator('#rosterPanelA').isVisible());
      assert.ok(await page.locator('#rosterPanelB').isHidden());
      await page.locator('#rosterSearchA').fill('2027'); await page.waitForTimeout(500);
      const firstPick = page.locator('#playersA > [data-asset-row]').filter({ hasText: '2027' }).first();
      const firstKey = await firstPick.getAttribute('data-asset-row');
      const firstName = norm(await firstPick.locator('.ds-asset-name').innerText());
      await firstPick.locator('.trade-asset-row').click(); await page.waitForTimeout(800);
      assert.match(norm(await page.locator('#tradePackage').innerText()), new RegExp(firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      const secondPick = page.locator('#playersA > [data-asset-row]').filter({ hasText: '2027' }).first();
      assert.ok(await secondPick.count(), 'another matching asset remains under the filter');
      const secondName = norm(await secondPick.locator('.ds-asset-name').innerText());
      const secondKey = await secondPick.getAttribute('data-asset-row');
      assert.ok(firstKey && secondKey, 'each pick exposes its canonical asset key');
      assert.notEqual(secondKey, firstKey, 'replace a distinct pick even when display labels match');
      await secondPick.locator('.trade-asset-row').click(); await page.waitForTimeout(800);
      await page.locator('#playersA .trade-pinned-group [data-asset-row]') .and(page.locator('[data-asset-row=' + JSON.stringify(firstKey) + ']')).locator('.trade-asset-row').click();
      await page.waitForTimeout(900);
      assert.equal(await page.locator('#rosterSearchA').inputValue(), '2027', 'search stays active after replacement');
      const pinnedCount = await page.locator('#playersA .trade-pinned-group [data-asset-row]').count();
      assert.equal(pinnedCount, 1, 'only the replacement asset remains pinned');
      const pinnedText = norm(await page.locator('#playersA .trade-pinned-group').innerText());
      assert.match(pinnedText, new RegExp(secondName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'replacement asset pinned under the search');
      assert.match(pinnedText, /In this trade/i);
      const pkgText = norm(await page.locator('#tradePackage').innerText());
      assert.match(pkgText, new RegExp(secondName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.equal(await page.locator('#playersA .trade-pinned-group [data-asset-row]').getAttribute('data-asset-row'), secondKey, 'only the replacement key remains selected');
      assert.ok(await page.locator('#playersA .trade-pinned-group').isVisible());
      // Live result stays in reach in flow above the pinned selection while adding assets.
      await page.locator('#rosterSearchA').scrollIntoViewIfNeeded(); await page.locator('#playersA .trade-pinned-group').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
      const inline = await page.evaluate(() => {
        const a = document.getElementById('rosterVerdictA');
        const r = a?.getBoundingClientRect(), pr = document.querySelector('#playersA .trade-pinned-group')?.getBoundingClientRect(), sr = document.getElementById('rosterSearchA')?.getBoundingClientRect();
        return { aText: a?.innerText.replace(/\s+/g, ' ').trim(), visible: !!a && !a.classList.contains('hidden') && !!a.offsetParent && r.height > 0, rect: r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), docTop: Math.round(r.top + scrollY) } : null, scrollY: Math.round(scrollY), beforePinned: !!(r && pr && r.bottom <= pr.top + 2), belowSearch: !!(r && sr && r.top >= sr.bottom - 2), inView: !!r && r.top >= 0 && r.bottom <= innerHeight };
      });
      run.checks.B.result = { ...inline, scrollDistanceToResult: inline.inView ? 0 : (inline.rect ? Math.max(0, inline.rect.docTop - inline.scrollY) : null) };
      assert.ok(inline.visible && /for skat pack/i.test(inline.aText) && /for salt factory/i.test(inline.aText) && /verdict\s*&\s*why/i.test(inline.aText), 'inline live result visible near selected asset: ' + JSON.stringify(inline));
      assert.ok(inline.beforePinned && inline.belowSearch, 'inline result sits between search and pinned selection in normal flow');
      if (width === 390) await shot('after-trade-picker');
      // The floating dock is hidden on phones; bottom tabs never cover the picker bar or focused search.
      const pickerDock = await dockSafety(page);
      run.checks.B.dock = [pickerDock];
      assert.ok(pickerDock.ok, 'verdict dock covers a control/nav/focus in picker: ' + JSON.stringify(pickerDock));

      // Back from the picker lands on the offer with the Overall result visible together; Why this grade? stays beside the result.
      await page.locator('#tradePickerBack').click(); await page.waitForTimeout(700);
      const backOffer = await page.evaluate(() => {
        const rect = sel => { const el = document.querySelector(sel), r = el?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom) } : null; };
        return { hash: location.hash, view: document.body.dataset.tradePhoneView, pkg: rect('#tradePackage'), overall: rect('[data-strategic-bar="Overall"]'), nav: rect('.vn-bar'), pickerVisible: !!document.querySelector('.trade-picker')?.offsetParent,
          whyHeading: document.querySelector('.tp-why-heading')?.innerText.trim() || '', packageText: document.getElementById('tradePackage')?.innerText.replace(/\s+/g, ' ').trim() || '', scrollY: Math.round(scrollY) };
      });
      run.checks.B.backToOffer = { ...backOffer, packageText: backOffer.packageText.slice(0, 180) };
      assert.equal(backOffer.hash, '');
      assert.equal(backOffer.view, 'offer');
      assert.equal(backOffer.pickerVisible, false, 'picker closes on Back');
      assert.ok(backOffer.pkg && backOffer.pkg.top >= -2, 'offer is at the top of the landing view');
      assert.ok(backOffer.overall && backOffer.overall.top > backOffer.pkg.bottom && backOffer.overall.top < backOffer.nav.top, 'offer and Overall result are visible together after Back: ' + JSON.stringify(backOffer));
      assert.equal(backOffer.whyHeading, 'Why this grade?');
      assert.ok(backOffer.packageText.includes('Cam Skattebo') && backOffer.packageText.includes(secondName));
      await shot('after-trade-offer');
      // Browser Back from the picker URL also restores the offer with the result visible.
      await page.locator('#tradeAddA').click(); await page.waitForTimeout(350);
      assert.equal(await page.evaluate(() => location.hash), '#add-a');
      await page.goBack(); await page.waitForTimeout(650);
      const browserBack = await page.evaluate(() => { const nav = document.querySelector('.vn-bar')?.getBoundingClientRect(), overall = document.querySelector('[data-strategic-bar="Overall"]')?.getBoundingClientRect(); return { hash: location.hash, view: document.body.dataset.tradePhoneView, overallTop: overall ? Math.round(overall.top) : null, navTop: nav ? Math.round(nav.top) : null }; });
      run.checks.B.browserBackFromPicker = browserBack;
      assert.equal(browserBack.hash, ''); assert.equal(browserBack.view, 'offer');
      assert.ok(browserBack.overallTop != null && browserBack.overallTop < browserBack.navTop, 'browser Back also lands on offer with result visible: ' + JSON.stringify(browserBack));

      // Secondary view: full calculations, team plans and observed evidence live in the named Price & evidence view.
      await page.locator('#tradeTabs [data-tt="details"]').click(); await page.waitForTimeout(500);
      const details = await page.evaluate(() => ({
        visible: !!document.getElementById('tradeDetails')?.offsetParent,
        deepParent: document.getElementById('tradeDeepReport')?.parentElement?.id || '',
        plansParent: document.getElementById('packageEvidence')?.parentElement?.id || '',
        text: document.getElementById('tradeDetails')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 200) || ''
      }));
      run.checks.B.evidenceView = details;
      assert.equal(details.visible, true, 'Price & evidence view opens');
      assert.equal(details.deepParent, 'tradePlansFocus', 'team plans moved into Price & evidence on phones');
      assert.equal(details.plansParent, 'tradeEvidenceFocus', 'observed evidence moved into Price & evidence on phones');
      assert.ok(details.text.length > 80);
      await page.locator('#tradeTabs [data-tt="verdict"]').click(); await page.waitForTimeout(350);

      // Visit Players and return to the draft; saved offer resumes from the Trade chooser.
      await page.evaluate(() => window.scrollTo(0, 0));
      const offerBefore = norm(await page.locator('#tradePackage').innerText());
      await goTab(page, 'Players', width);
      await page.waitForURL('**/players.html?**'); await page.waitForTimeout(600);
      assert.ok(page.url().includes('league_id=' + LID));
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.waitForURL('**/trade.html?**');
      await page.waitForFunction(() => /Cam Skattebo/.test(document.getElementById('tradePackage')?.innerText || ''), null, { timeout: 15000 });
      const offerAfter = norm(await page.locator('#tradePackage').innerText());
      run.checks.B.backRestoresOffer = { before: offerBefore.slice(0, 160), after: offerAfter.slice(0, 160) };
      assert.ok(offerAfter === offerBefore && offerAfter.includes('Cam Skattebo') && offerAfter.includes(secondName), 'Back from Players restores the trade draft');
      await goTab(page, 'Trade', width);
      await page.waitForURL('**/trade_home.html?**'); await page.waitForTimeout(600);
      assert.ok(await page.locator('#resumeOffer').isVisible(), 'saved offer is easy to resume from Trade menu');
      assert.match(norm(await page.locator('#resumeOffer').innerText()), /Cam Skattebo|1 received/);
      const resumeHref = await page.locator('#resumeOfferLink').getAttribute('href');
      assert.ok(/[?&]a=1/.test(resumeHref) && /[?&]b=4/.test(resumeHref), 'resume keeps teams: ' + resumeHref);
      run.checks.B.resumeHref = resumeHref;
      await page.locator('#resumeOfferLink').click();
      await page.waitForURL('**/trade.html?**');
      await page.waitForFunction(() => /Cam Skattebo/.test(document.getElementById('tradePackage')?.innerText || ''), null, { timeout: 20000 });
      await page.waitForTimeout(500);
      assert.equal(await page.evaluate(() => document.body.dataset.tradePhoneView), 'offer', 'resumed offer opens the phone offer view');
      assert.equal(await page.locator('.trade-picker').isVisible(), false, 'resumed offer does not append both rosters');
      assert.ok(await page.locator('#tradePhoneOfferActions').isVisible());

      // ---------- C/E. Trade Grades list and first-level trade explanation (fixture) ----------
      await page.goto(origin + '/trade_grades.html?league_id=' + LID, { waitUntil: 'domcontentloaded' });
      await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 45000 });
      await page.locator('#list > button').first().waitFor({ timeout: 45000 });
      await navChecks(page, width, 'Trade');
      const gradeList = await page.evaluate(() => {
        const card = document.querySelector('#list > button'), ev = document.getElementById('tradeEvidence');
        return { takeaway: card?.querySelector('.grade-takeaway')?.innerText.replace(/\s+/g, ' ').trim() || '', card: card?.innerText.replace(/\s+/g, ' ').slice(0, 400) || '', cardTop: card?.getBoundingClientRect().top + scrollY,
          evVisible: !!(ev && ev.offsetParent), evidenceBtnVisible: !!document.getElementById('phoneEvidenceBtn')?.offsetParent, searchVisible: !!document.getElementById('leagueTradesSearch')?.offsetParent };
      });
      run.checks.C = gradeList;
      assert.match(gradeList.takeaway, /acquired .+ from .+ for /i, 'plain-language one-line takeaway: ' + gradeList.takeaway);
      assert.ok(gradeList.cardTop > 0 && gradeList.cardTop < 1400, 'compact trade list leads the mobile screen: ' + gradeList.cardTop);
      assert.equal(gradeList.searchVisible, true, 'search and filters are on the Trade Grades landing');
      assert.equal(gradeList.evidenceBtnVisible, true, 'League evidence opens from a named button');
      assert.equal(gradeList.evVisible, false, 'full league evidence is not appended to the phone trade list');
      await shot('after-grades');
      // League evidence opens as a focused view; Back returns to the list with search/filters intact.
      await page.locator('#phoneEvidenceBtn').click();
      await page.waitForTimeout(450);
      const evidenceView = await page.evaluate(() => ({
        hash: location.hash, open: document.getElementById('gradesView')?.classList.contains('phone-evidence-open'),
        evidenceVisible: !!document.getElementById('tradeEvidence')?.offsetParent,
        listVisible: !!document.getElementById('list')?.offsetParent,
        overviewVisible: !!document.getElementById('gradesOverview')?.offsetParent,
        headVisible: !!document.getElementById('phoneEvidenceHead')?.offsetParent,
        backText: document.getElementById('phoneEvidenceBack')?.innerText.trim() || ''
      }));
      run.checks.C.evidenceView = evidenceView;
      assert.equal(evidenceView.hash, '#evidence');
      assert.equal(evidenceView.open, true);
      assert.equal(evidenceView.evidenceVisible, true, 'League evidence is visible in its focused view');
      assert.equal(evidenceView.listVisible, false, 'trade list is not appended under the evidence view');
      assert.equal(evidenceView.overviewVisible, true, 'evidence view starts with the league performance summary');
      assert.equal(evidenceView.headVisible, true);
      assert.match(evidenceView.backText, /Back to trades/);
      if (width === 390) await shot('after-grades-evidence');
      await page.locator('#phoneEvidenceBack').click();
      await page.waitForTimeout(500);
      assert.equal(await page.evaluate(() => location.hash), '', 'Back closes the evidence view');
      assert.ok(await page.locator('#list').isVisible(), 'Back restores the trade list');
      assert.equal(await page.locator('#tradeEvidence').isVisible(), false, 'evidence leaves the landing after Back');
      await page.locator('#list > button').first().click();
      await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 20000 });
      await page.waitForTimeout(400);
      assert.ok(await page.locator('.grade-why').isVisible(), 'Why this grade is visible first');
      assert.match(norm(await page.locator('.grade-why').innerText()), /Why this grade/i);
      const tabs = await page.locator('.grade-tabs [data-grade-tab]').evaluateAll(bs => bs.map(b => b.innerText.trim()));
      assert.deepEqual(tabs, ['Overview', 'See price history', 'Timing', 'See weekly results', 'Competition', 'See full calculation']);
      const seeWeekly = page.locator('.grade-see-weekly');
      assert.ok(await seeWeekly.isVisible(), 'Why sheet exposes See weekly results');
      await seeWeekly.click();
      await page.locator('#gradePanel-production').waitFor({ state: 'visible' });
      assert.match(norm(await page.locator('#gradePanel-production').innerText()), /Lineup|weekly|player/i);
      await page.locator('[data-grade-tab="overview"]').click();
      await page.waitForTimeout(150);
      const detailPanels = { why: norm(await page.locator('.grade-why').innerText()).slice(0, 260) };
      for (const key of ['overview', 'price', 'timing', 'production', 'competition', 'evidence']) {
        await page.locator('[data-grade-tab="' + key + '"]').click();
        const panel = page.locator('#gradePanel-' + key);
        await panel.waitFor({ state: 'visible' });
        const text = norm(await panel.innerText());
        assert.ok(text.length > 20, 'panel ' + key + ' has explanation content');
        detailPanels[key] = text.slice(0, 260);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'detail panel overflow ' + key);
        if (width === 390 && (key === 'overview' || key === 'competition')) await shot('after-trade-detail-' + key);
        // First-level details expand, and second-level controls stay one tap deeper.
        const firstDetails = panel.locator('details:visible').first();
        if (await firstDetails.count()) {
          if (!(await firstDetails.evaluate(el => el.open))) await firstDetails.locator('summary').first().click();
          assert.ok(norm(await firstDetails.innerText()).length > norm(await firstDetails.locator('summary').first().innerText()).length, 'first-level explanation expands in ' + key);
        }
      }
      run.checks.E = { tabs, panels: detailPanels };
      // Follow assets beside details opens focused lineage directly.
      await page.locator('[data-grade-tab="overview"]').click();
      const follow = page.locator('#gradePanel-overview .grade-follow-link').first();
      await follow.scrollIntoViewIfNeeded();
      const followHref = await follow.getAttribute('href');
      assert.ok(followHref.includes('section=lineage') && /[?&]asset=/.test(followHref), 'Follow assets link opens lineage with asset: ' + followHref);
      await shot('after-trade-detail-expanded');
      await follow.click();
      await page.waitForURL(/section=lineage/);
      await page.locator('#lineageView:not(.hidden)').waitFor({ timeout: 15000 });
      await page.locator('#lineageTimeline .tl-item').first().waitFor({ timeout: 45000 });
      await page.locator('.lineage-focus').waitFor({ timeout: 15000 });
      const lineageFocusText = norm(await page.locator('.lineage-focus').innerText());
      assert.match(lineageFocusText, /Lineage chain for/i);
      assert.equal(await page.locator('#lineageExploreWrap').isVisible(), false, 'full directory stays hidden in focused lineage');
      await page.waitForTimeout(300);
      await navChecks(page, width, 'Trade');
      assert.ok(await page.locator('#lineageTradeSearch').isVisible(), 'trade search in dedicated lineage view');
      assert.ok(await page.locator('#lineageTimeline .tl-event').count() >= 1, 'focused timeline shows dated trade events');
      await shot('after-lineage');
      run.checks.lineage = { focus: lineageFocusText, href: followHref, events: await page.locator('#lineageTimeline .tl-event').count() };

      // ---------- F. Players, profile links, Market, return without losing search/filter/place ----------
      await goTab(page, 'Players', width);
      await page.waitForURL('**/players.html?**');
      await page.locator('#playersList .players-row').first().waitFor({ timeout: 30000 });
      await navChecks(page, width, 'Players');
      assert.ok(await page.locator('#playersMarketLink').isHidden(), 'no meaningless Market information action before selection');
      assert.ok((await page.locator('#playersRankingsLink').getAttribute('href')).includes('player_rankings.html'));
      assert.ok((await page.locator('#playersCompareLink').getAttribute('href')).includes('compare.html'));
      await shot('after-players');
      await page.locator('#playersSearch').fill('Rice'); await page.waitForTimeout(400);
      assert.ok(await page.locator('#playersList .players-row').count() >= 1, 'searchable player list');
      await page.locator('#playersClear').click(); await page.waitForTimeout(250);
      await page.getByRole('button', { name: 'WR', exact: true }).click(); await page.waitForTimeout(450);
      assert.equal(await page.locator('#playersList .players-row').count(), 40);
      await page.locator('#playersMore').click(); await page.waitForTimeout(350);
      assert.equal(await page.locator('#playersList .players-row').count(), 80, 'Show next adds a page of players');
      const row = page.locator('#playersList .players-row').nth(55);
      await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(350);
      const playerBefore = { name: norm(await row.locator('.p-name').innerText()), scrollY: Math.round(await page.evaluate(() => scrollY)), rowTop: Math.round(await row.evaluate(el => el.getBoundingClientRect().top)) };
      assert.ok(playerBefore.scrollY > 50, 'player list scrolled before opening profile');
      await row.click();
      const dialog = page.getByRole('dialog', { name: 'Player card' });
      await dialog.waitFor({ timeout: 20000 });
      await page.waitForTimeout(600);
      // Player profile: compact summary first; Stats opens as a focused in-card view with Back to Profile.
      const profileView = await page.evaluate(() => ({
        view: document.getElementById('playerCardBody')?.dataset.pcView || '',
        statsVisible: !!document.querySelector('.pc-action-stats')?.offsetParent,
        profileSummaryVisible: !!document.querySelector('#playerCardBody [data-pc-panel="profile"], #playerCardBody .pc-summary, #playerCardBody .pc-profile')?.offsetParent
      }));
      if (width === 390) await shot('after-player-card');
      const statsBtn = dialog.locator('.pc-action-stats');
      assert.equal(await statsBtn.count(), 1, 'Stats is the primary player profile action');
      await statsBtn.click();
      await page.waitForFunction(() => document.getElementById('playerCardBody')?.dataset.pcView === 'stats', null, { timeout: 10000 });
      await page.waitForTimeout(350);
      assert.ok(await page.locator('#playerCardBody[data-pc-view="stats"]').isVisible());
      assert.equal(await page.locator('#pcPpgChart').isVisible(), true, 'Stats view shows the player chart');
      if (width === 390) await shot('after-player-stats');
      await dialog.locator('.pc-back-profile').click();
      await page.waitForFunction(() => document.getElementById('playerCardBody')?.dataset.pcView === 'profile', null, { timeout: 10000 });
      await page.waitForTimeout(350);
      const marketLink = dialog.getByRole('link', { name: 'Market information' });
      const historyLink = dialog.getByRole('link', { name: 'Asset history' });
      assert.equal(await marketLink.count(), 1); assert.equal(await historyLink.count(), 1);
      assert.ok(await marketLink.isVisible(), 'Market information is visible from the player summary');
      assert.ok(await historyLink.isVisible(), 'Asset history is visible from the player summary');
      const cardLinks = { market: await marketLink.getAttribute('href'), history: await historyLink.getAttribute('href') };
      assert.ok(cardLinks.market.includes('market.html?league_id=' + LID) && /[?&]p=/.test(cardLinks.market));
      assert.ok(cardLinks.history.includes('trade_grades.html?league_id=' + LID) && cardLinks.history.includes('section=lineage') && /[?&]asset=/.test(cardLinks.history) && cardLinks.history.includes('asset_name='));
      await marketLink.click();
      await page.waitForURL('**/market.html?**');
      await page.locator('#lookupBody').filter({ hasText: playerBefore.name.split(' ')[0] }).waitFor({ timeout: 30000 });
      await page.waitForTimeout(700);
      await navChecks(page, width, 'Market');
      await page.goBack({ waitUntil: 'domcontentloaded' });
      await page.waitForURL('**/players.html?**');
      await page.waitForTimeout(1100);
      const afterBack = await page.evaluate(() => ({
        dialogOpen: !!document.querySelector('[role="dialog"][aria-label="Player card"]') && document.querySelector('[role="dialog"][aria-label="Player card"]').offsetParent !== null,
        search: document.getElementById('playersSearch')?.value, pos: [...document.querySelectorAll('#playersPos button')].find(b => b.getAttribute('aria-pressed') === 'true')?.textContent,
        rows: document.querySelectorAll('#playersList .players-row').length, scrollY: Math.round(scrollY),
        selected: document.getElementById('playersSelected')?.innerText.replace(/\s+/g, ' ').trim(),
        current: document.querySelector('#playersList .players-row[aria-current="true"] .p-name')?.textContent || '',
        rowTop: Math.round(document.querySelector('#playersList .players-row[aria-current="true"]')?.getBoundingClientRect().top ?? NaN)
      }));
      run.checks.F = { player: playerBefore, cardLinks, back: afterBack };
      assert.equal(afterBack.dialogOpen, false, 'Back from Market shows the player list, not the profile overlay');
      assert.equal(afterBack.search, '', 'search state preserved');
      assert.equal(afterBack.pos, 'WR', 'position filter preserved');
      assert.equal(afterBack.rows, 80, 'loaded list page size preserved');
      // The selected-player status line above the list can grow by a line on selection, so compare the row's viewport position (the list place the user sees) rather than raw scrollY alone.
      assert.ok(Math.abs(afterBack.rowTop - playerBefore.rowTop) <= 4, 'list position preserved: row top ' + playerBefore.rowTop + ' -> ' + afterBack.rowTop + ' (scrollY ' + playerBefore.scrollY + ' -> ' + afterBack.scrollY + ')');
      assert.equal(afterBack.current, playerBefore.name, 'selected player stays highlighted');
      assert.match(afterBack.selected, new RegExp(playerBefore.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

      // Market overview + obvious lookup (fresh visit; phones land on lookup + short overview + destinations).
      await page.evaluate(() => { try { localStorage.removeItem('vault_market_tab'); } catch {} });
      await goTab(page, 'Market', width);
      await page.waitForURL('**/market.html?**');
      await page.locator('#marketPhoneOverview').waitFor({ state: 'visible', timeout: 30000 });
      await navChecks(page, width, 'Market');
      const market = await page.evaluate(() => {
        const ov = document.getElementById('marketPhoneOverview');
        const input = document.querySelector('input[role="combobox"][aria-label="Look up a player or pick"]') || document.getElementById('marketLookupTop');
        const box = input?.closest('[data-field-box]')?.getBoundingClientRect();
        return {
          intro: document.querySelector('.vault-page-intro')?.innerText.replace(/\s+/g, ' ').trim() || '',
          lead: ov?.querySelector('.m-lead')?.innerText.replace(/\s+/g, ' ').trim() || '',
          heading: ov?.querySelector('h2')?.innerText.trim() || '',
          overviewVisible: !!ov?.offsetParent,
          tabsVisible: !!document.getElementById('marketTabs')?.offsetParent,
          lookupVisible: !!input?.offsetParent,
          lookupBox: box ? { h: Math.round(box.height), top: Math.round(box.top) } : null,
          lookupTop: Math.round(document.getElementById('marketLookupTop')?.closest('section')?.getBoundingClientRect().top + scrollY || 0),
          destTop: Math.round((ov?.getBoundingClientRect().top || 0) + scrollY),
          dests: [...(ov?.querySelectorAll('[data-market-go]') || [])].map(b => ({ key: b.dataset.marketGo, text: b.innerText.replace(/\s+/g, ' ').trim() })),
          lookupPanelVisible: !!document.getElementById('lookupBody')?.offsetParent,
          nudge: document.getElementById('marketNudge')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 160) || '',
          height: document.documentElement.scrollHeight, overflow: document.documentElement.scrollWidth - innerWidth
        };
      });
      run.checks.market = market;
      assert.match(market.intro, /what assets are worth, how prices have moved, and what comparable trades show/i);
      assert.match(market.lead, /Look up a player or pick above/i);
      assert.equal(market.heading, 'Choose a market view');
      assert.equal(market.overviewVisible, true, 'phone Market lands on the overview card');
      assert.equal(market.tabsVisible, false, 'crowded desktop tab row is hidden on phones');
      assert.equal(market.lookupVisible, true, 'lookup is the first task on phones');
      assert.ok(market.lookupBox && market.lookupBox.h >= 44, 'obvious lookup control at least 44px tall');
      assert.ok(market.lookupTop < market.destTop, 'lookup is above the market destinations');
      assert.equal(market.lookupPanelVisible, false, 'deeper pricing evidence is not appended to the landing');
      const destKeys = market.dests.map(d => d.key);
      for (const key of ['lookup', 'movers', 'comps', 'all', 'highs', 'positions', 'picks']) assert.ok(destKeys.includes(key), 'market destination ' + key);
      for (const label of ['Value history', 'Movers', 'Comparable trades']) assert.ok(market.dests.some(d => d.text.startsWith(label)), 'market destination label ' + label);
      assert.equal(market.overflow, 0);
      await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
      await shot('after-market-overview');

      // Lookup opens Value history; the selected asset travels to Comparable trades, Movers and back.
      const marketLookup = page.getByRole('combobox', { name: 'Look up a player or pick' });
      await marketLookup.click();
      await marketLookup.fill('Rashee Rice'); await page.waitForTimeout(400);
      await page.locator('[role="option"]').filter({ hasText: 'Rashee Rice' }).first().click();
      await page.locator('#lookupBody').filter({ hasText: 'Rashee Rice' }).waitFor({ timeout: 30000 });
      assert.equal(await page.locator('[data-tab="lookup"]').isVisible(), true, 'lookup opens the deeper pricing evidence panel');
      await page.waitForTimeout(500);
      const lookupState = await page.evaluate(() => ({
        view: document.body.dataset.marketView,
        lookupBodyVisible: !!document.getElementById('lookupBody')?.offsetParent,
        overviewVisible: !!document.getElementById('marketPhoneOverview')?.offsetParent,
        navVisible: !!document.getElementById('marketPhoneNav')?.offsetParent,
        url: location.href,
        stripVisible: !!document.getElementById('marketSelectedStrip')?.offsetParent
      }));
      run.checks.market.lookup = lookupState;
      assert.equal(lookupState.view, 'lookup', 'lookup opens the Value history view');
      assert.equal(lookupState.lookupBodyVisible, true);
      assert.equal(lookupState.overviewVisible, false, 'overview yields to the focused Value history view');
      assert.equal(lookupState.navVisible, true, 'focused view shows Back and the view chooser');
      assert.ok(/[?&]p=/.test(lookupState.url), 'selected asset is kept in the URL: ' + lookupState.url);
      await shot('after-market-lookup');

      await page.locator('#marketViewSelect').selectOption('comps');
      await page.waitForTimeout(600);
      const compsState = await page.evaluate(() => ({
        view: document.body.dataset.marketView,
        lookupBodyVisible: !!document.getElementById('lookupBody')?.offsetParent,
        compsVisible: !!document.getElementById('lookupComps')?.offsetParent,
        compsText: document.getElementById('lookupComps')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 260) || '',
        compsHead: document.getElementById('lookupPhoneCompsHead')?.innerText.replace(/\s+/g, ' ').trim() || '',
        url: location.href
      }));
      run.checks.market.comps = compsState;
      assert.equal(compsState.view, 'comps');
      assert.equal(compsState.compsVisible, true, 'Comparable trades opens as a focused view');
      assert.equal(compsState.lookupBodyVisible, false, 'Value history does not sit under Comparable trades');
      assert.match(compsState.compsText, /Rashee Rice|Comparable|No comparable|trades/i);
      assert.ok(/[?&]p=/.test(compsState.url), 'Comparable trades keeps the selected asset in the URL');
      if (width === 390) await shot('after-market-comps');

      await page.locator('#marketViewSelect').selectOption('movers');
      await page.waitForTimeout(900);
      const moversState = await page.evaluate(() => ({
        view: document.body.dataset.marketView,
        stripVisible: !!document.getElementById('marketSelectedStrip')?.offsetParent,
        stripName: document.getElementById('marketSelectedName')?.innerText.trim() || '',
        moversVisible: !!document.querySelector('[data-tab="movers"]')?.offsetParent,
        url: location.href
      }));
      run.checks.market.movers = moversState;
      assert.equal(moversState.view, 'movers');
      assert.equal(moversState.moversVisible, true, 'Movers is its own focused view');
      assert.equal(moversState.stripVisible, true, 'selected asset strip stays visible in Movers');
      assert.match(moversState.stripName, /Rashee Rice/);
      assert.ok(/[?&]p=/.test(moversState.url), 'Movers keeps the selected asset in the URL');

      await page.locator('#marketViewSelect').selectOption('lookup');
      await page.waitForTimeout(500);
      const lookupAgain = await page.evaluate(() => ({
        view: document.body.dataset.marketView,
        lookupBodyVisible: !!document.getElementById('lookupBody')?.offsetParent,
        lookupText: document.getElementById('lookupBody')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 200) || '',
        url: location.href
      }));
      run.checks.market.lookupAgain = lookupAgain;
      assert.equal(lookupAgain.view, 'lookup');
      assert.equal(lookupAgain.lookupBodyVisible, true, 'returning to Value history shows the same selected asset');
      assert.match(lookupAgain.lookupText, /Rashee Rice/);
      assert.ok(/[?&]p=/.test(lookupAgain.url));
      await page.locator('#marketBackBtn').click();
      await page.waitForTimeout(500);
      const marketBack = await page.evaluate(() => ({
        view: document.body.dataset.marketView,
        overviewVisible: !!document.getElementById('marketPhoneOverview')?.offsetParent,
        lookupVisible: !!document.getElementById('lookupBody')?.offsetParent,
        stripVisible: !!document.getElementById('marketSelectedStrip')?.offsetParent,
        stripName: document.getElementById('marketSelectedName')?.innerText.trim() || ''
      }));
      run.checks.market.back = marketBack;
      assert.equal(marketBack.view, 'overview');
      assert.equal(marketBack.overviewVisible, true, 'Back returns to the Market overview');
      assert.equal(marketBack.lookupVisible, false, 'Value history closes on Back');
      assert.equal(marketBack.stripVisible, true, 'overview keeps the selected asset shortcut');
      assert.match(marketBack.stripName, /Rashee Rice/);

      // Reduced motion and overflow at the end of the run.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.ok(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
      assert.deepEqual(errors, [], 'Browser JavaScript errors at ' + width + ': ' + errors.join(' | '));
      run.errors = errors;
      await ctx.close();
      console.log('PASS ' + engine + ' at ' + width + 'px: League, Managers, Trade chooser/calculator offer, Grades, Lineage, Players/Back, Market');
    }
    report.endedAt = new Date().toISOString();
    const out = path.join(ROOT, 'docs', 'vault-phone', 'walkthrough-' + engine + '.json');
    fs.writeFileSync(out, JSON.stringify(report, null, 2));
    console.log('Wrote ' + path.relative(ROOT, out) + ' (' + engine + ' ' + await browser.version() + ')');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
