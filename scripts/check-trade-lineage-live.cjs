#!/usr/bin/env node
'use strict';
/* Live read-only Trade Grades / Trade Lineage acceptance for League of Gold at 390px.
   Run: node scripts/check-trade-lineage-live.cjs [chromium|webkit]
   Public Sleeper reads only. Saves screenshots and a JSON report under docs/audit/. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const ROOT = path.join(__dirname, '..'), LEAGUE = '1313454100225990656', TEAM = '1';
const DEC = '1435045049179045888', JUN = '1376499959444049920', WALLER_TX = '1436539727191769088';
const engine = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
const SHOT_DIR = path.join(ROOT, 'docs', 'audit', 'screenshots');
const REPORT = path.join(ROOT, 'docs', 'audit', 'trade-grades-lineage-live.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  let browser, server;
  const errors = [];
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
    browser = await pw[engine].launch(engine === 'chromium' ? { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] } : { headless: true });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(([lid, tid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); } catch {} }, [LEAGUE, TEAM]);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource.*404/.test(m.text())) errors.push('console: ' + m.text()); });
    const shot = async (name, opts = {}) => {
      const file = path.join(SHOT_DIR, name);
      await page.screenshot(Object.assign({ path: file, animations: 'disabled' }, opts));
      return path.relative(ROOT, file);
    };
    const waitLoaded = async () => {
      await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 120000 });
      await page.waitForTimeout(500);
    };
    const noOverflow = async label => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'horizontal overflow: ' + label);
    const report = { engine, browser: await browser.version(), league: LEAGUE, team: 'Skat Pack (1)', checkedAt: new Date().toISOString(), checks: {}, screenshots: {}, measurements: {} };

    // ---------- A. Trade Grades landing ----------
    await page.goto(origin + '/trade_grades.html?league_id=' + LEAGUE + '&sort=impact', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await waitLoaded();
    await page.locator('#list > button').first().waitFor({ state: 'visible', timeout: 30000 });
    const landing = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#list > button')];
      return {
        cards: cards.length,
        takeaways: document.querySelectorAll('#list > button .grade-impact-takeaway').length,
        repeatedMeasures: document.querySelectorAll('#list > button .grade-impact').length,
        directReversal: /Direct reversal/.test(document.getElementById('list').innerText),
        firstTakeaway: cards[0]?.querySelector('.grade-impact-takeaway')?.innerText.replace(/\s+/g, ' ').trim() || '',
        overflow: document.documentElement.scrollWidth > innerWidth + 2,
        pageHeight: document.documentElement.scrollHeight
      };
    });
    assert.ok(landing.cards >= 6, 'landing renders trade cards');
    assert.equal(landing.takeaways, landing.cards, 'every visible card has one takeaway');
    assert.equal(landing.repeatedMeasures, 0, 'cards stop repeating per-team win measures');
    assert.equal(landing.directReversal, false, 'old wording removed from cards');
    assert.ok(landing.firstTakeaway.length > 20, 'card takeaway has plain-English substance');
    assert.equal(landing.overflow, false, 'landing overflows 390px');
    report.screenshots.landingViewport = await shot('trade-grades-landing-390.png');
    report.screenshots.landingFull = await shot('trade-grades-landing-390-full.png', { fullPage: true });
    report.checks.landing = landing;
    report.measurements.tapsToCardTakeaway = 0;
    report.measurements.tabsToAnswer = 1;

    // ---------- B. Waller Why? sheet ----------
    await page.locator('#leagueTradesSearch').fill('Waller');
    await page.waitForTimeout(350);
    const wallerCard = page.locator('#list > button').filter({ hasText: 'Darren Waller' }).first();
    await wallerCard.waitFor({ state: 'visible', timeout: 15000 });
    assert.equal(await wallerCard.locator('.grade-impact').count(), 0);
    assert.doesNotMatch(norm(await wallerCard.innerText()), /Direct reversal/);
    report.checks.wallerCard = { takeaway: norm(await wallerCard.locator('.grade-impact-takeaway').innerText()), text: norm(await wallerCard.innerText()).slice(0, 420) };
    await wallerCard.click();
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(250);
    const wallerWhy = norm(await page.locator('.grade-why').innerText());
    assert.match(wallerWhy, /Observed starter points:[\s\S]*Darren Waller: 0 starts · 3 bench · 0\.0 starter points \(observed\)/);
    assert.match(wallerWhy, /Owner-provided context:/);
    assert.match(wallerWhy, /Estimated wins changed by this trade 0\.0 · est\./);
    assert.match(wallerWhy, /Estimated wins changed by this trade Unavailable/);
    assert.match(wallerWhy, /Allocated wins Unavailable/);
    assert.match(wallerWhy, /Coverage: lineup replay 0 paired regular weeks; win estimate Skat Pack 1 covered game/);
    assert.match(wallerWhy, /Limitation that changes the takeaway|LIMITATION THAT CHANGES THE TAKEAWAY/i);
    assert.match(wallerWhy, /Waller was then out with a knee injury after the deal/i);
    assert.doesNotMatch(wallerWhy, /Direct reversal/);
    const whyBox = await page.locator('.grade-why').boundingBox();
    const whyMetrics = await page.evaluate(() => {
      const box = document.querySelector('.grade-why').getBoundingClientRect();
      const answer = document.querySelector('.grade-why-answer').getBoundingClientRect();
      const evidence = document.querySelector('.grade-why-evidence').getBoundingClientRect();
      const body = document.getElementById('vaultPopupBody');
      const see = document.querySelector('.grade-see-weekly');
      const act = document.querySelector('.grade-why-actions');
      return {
        sheetTop: box.top, sheetHeight: box.height, answerTop: answer.top, answerBottom: answer.bottom,
        keyEvidenceBottom: evidence.bottom, viewportH: innerHeight,
        answerVisibleWithoutScroll: answer.top >= 0 && answer.bottom <= innerHeight,
        keyEvidenceVisibleWithoutScroll: evidence.bottom <= innerHeight,
        popupScrollTop: body ? body.scrollTop : 0, seeWeeklyHeight: see ? see.getBoundingClientRect().height : 0,
        actionHeights: act ? [...act.querySelectorAll('button,a')].map(x => ({ text: x.innerText.trim().slice(0, 30), h: x.getBoundingClientRect().height })) : [],
        overflow: document.documentElement.scrollWidth > innerWidth + 2
      };
    });
    assert.ok(whyMetrics.answerVisibleWithoutScroll, 'Why answer is visible without scrolling');
    assert.ok(whyMetrics.seeWeeklyHeight >= 44, 'See weekly results is at least 44px tall');
    for (const a of whyMetrics.actionHeights) assert.ok(a.h >= 44, 'Why action target >= 44px: ' + a.text + ' ' + a.h);
    assert.equal(whyMetrics.overflow, false);
    report.screenshots.whyWallerViewport = await shot('trade-grades-why-waller-390.png');
    try {
      await page.locator('.grade-why').screenshot({ path: path.join(SHOT_DIR, 'trade-grades-why-waller-sheet-390.png'), animations: 'disabled' });
      report.screenshots.whyWallerSheet = 'docs/audit/screenshots/trade-grades-why-waller-sheet-390.png';
    } catch {}
    await page.evaluate(() => { const b = document.getElementById('vaultPopupBody'); if (b) b.scrollTop = b.scrollHeight; });
    await page.waitForTimeout(200);
    const limitsBox = await page.locator('.grade-why-limits').boundingBox();
    assert.ok(limitsBox && limitsBox.y < 844 && limitsBox.y + Math.min(limitsBox.height, 80) > 0, 'limitation section is reachable by scrolling inside the sheet');
    whyMetrics.limitationTopAfterScroll = limitsBox.y;
    report.screenshots.whyWallerLimits = await shot('trade-grades-why-waller-limits-390.png');
    report.checks.wallerWhy = { text: wallerWhy, box: whyBox };
    report.measurements.whySheet = whyMetrics;
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 8000 });
    // Keyboard opens the same trade sheet and reaches the same answer.
    await wallerCard.focus();
    await page.keyboard.press('Enter');
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ state: 'visible', timeout: 15000 });
    assert.match(norm(await page.locator('#vaultPopupTitle').innerText()), /Scrooge McDucks/);
    assert.match(norm(await page.locator('.grade-why').innerText()), /Observed starter points:[\s\S]*Darren Waller: 0 starts/);
    report.checks.keyboardOpen = true;
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 8000 });

    // ---------- C. Trade Lineage live acceptance ----------
    await page.goto(origin + '/trade_grades.html?league_id=' + LEAGUE + '&section=lineage', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await waitLoaded();
    await page.locator('#lineageTimeline .tl-event').first().waitFor({ state: 'visible', timeout: 30000 });
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#lineageExploreWrap').isVisible(), false, 'full asset directory stays behind Browse all assets');
    assert.ok(await page.locator('.lineage-focus').isVisible(), 'focused lineage timeline is shown');
    assert.equal(await page.locator('#lineageTeamSelect').inputValue(), '1', 'known team defaults to Skat Pack');
    assert.match(norm(await page.locator('#lineageTeamSelect option:checked').innerText()), /^Skat Pack/);
    const lineDefaults = await page.evaluate(() => ({ url: location.search, exploreHidden: document.getElementById('lineageExploreWrap').hidden, overflow: document.documentElement.scrollWidth > innerWidth + 2 }));
    assert.equal(lineDefaults.overflow, false, 'lineage default overflows 390px');
    report.checks.lineageDefaults = lineDefaults;

    const tlText = async () => norm(await page.locator('#lineageTimeline').innerText());
    const selectTeam = async name => {
      const val = await page.locator('#lineageTeamSelect').evaluate((sel, nm) => { const o = [...sel.options].find(x => x.textContent.trim().startsWith(nm)); return o ? o.value : ''; }, name);
      assert.ok(val, 'team option exists: ' + name);
      await page.locator('#lineageTeamSelect').selectOption(val);
      await page.waitForTimeout(450);
      return val;
    };
    const searchAsset = async (query, name) => {
      await page.locator('#lineageTradeSearch').fill(query);
      await page.waitForTimeout(350);
      const hit = page.locator('#lineageTradeResults .lineage-search-hit').filter({ has: page.locator('strong', { hasText: new RegExp('^' + name + '$') }) }).first();
      assert.ok(await hit.isVisible(), 'search result for ' + name);
      await hit.click();
      await page.waitForTimeout(550);
    };
    const decEvent = () => page.locator('#lineageTimeline .tl-event[data-trade-id="' + DEC + '"]');
    const junEvent = () => page.locator('#lineageTimeline .tl-event[data-trade-id="' + JUN + '"]');
    const impactText = async ev => norm(await ev.locator('.tl-impact-btn').innerText());

    // Search narrows results and opens focused Rice chain.
    await page.locator('#lineageTradeSearch').fill('Rashee Rice');
    await page.waitForTimeout(350);
    const searchHits = await page.locator('#lineageTradeResults .lineage-search-hit').allInnerTexts();
    assert.ok(searchHits.length > 0 && searchHits.length <= 12, 'search shows at most 8 assets and 4 trades');
    await page.locator('#lineageTradeResults .lineage-search-hit').filter({ has: page.locator('strong', { hasText: /^Rashee Rice$/ }) }).first().click();
    await page.waitForTimeout(600);
    assert.match(await page.evaluate(() => location.search), /asset=player%3A10229/);
    const riceText = await tlText();
    assert.match(riceText, /Jun 29, 2026 Trade Skat Pack acquired Rashee Rice from Allen’s Creamy Surprise for Jared Goff and Kaytron Allen\./);
    assert.match(riceText, /Skat Pack Jun 29, 2026 – Dec 6, 2026[\s\S]{0,220}9 starts · 94\.6 starter points \(observed while owned\)/);
    assert.match(riceText, /Dec 6, 2026 Trade Skat Pack acquired Zach Charbonnet, Round 3 pick \(2027, Salt Factory\) and Round 2 pick \(2028, Salt Factory\) from Salt Factory for Kenny Gainwell and Rashee Rice\./);
    const decBranches = norm(await decEvent().locator('.tl-branches').innerText());
    assert.match(decBranches, /Zach Charbonnet[\s\S]{0,90}3 starts · 51\.1 starter pts with Skat Pack from this trade \(observed\)/);
    assert.match(decBranches, /Round 3 pick \(2027, Salt Factory\)[\s\S]{0,140}Pick unresolved — future pick; no conversion is recorded in the available history\. Current holder: Skat Pack\./);
    assert.match(decBranches, /Round 2 pick \(2028, Salt Factory\)[\s\S]{0,140}Pick unresolved — future pick; no conversion is recorded in the available history\. Current holder: Skat Pack\./);
    assert.equal(await decEvent().locator('.tl-branch .tl-impact-btn').count(), 0, 'package impact stays on trade event, not branches');
    assert.match(await impactText(junEvent()), /-19\.2 lineup pts Modeled net lineup points · 12 covered regular weeks/);
    assert.match(await impactText(decEvent()), /\+4\.0 lineup pts Modeled net lineup points · 1 covered regular week/);
    report.checks.riceSearch = { hits: searchHits.length, url: await page.evaluate(() => location.search) };
    report.checks.riceSkatTimeline = { text: riceText, branches: decBranches };

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    report.screenshots.riceFocusedViewport = await shot('trade-lineage-rice-focused-390.png');
    report.screenshots.riceFocusedFull = await shot('trade-lineage-rice-focused-390-full.png', { fullPage: true });

    // Responsive spot checks while the focused chain is open.
    for (const w of [320, 430]) {
      await page.setViewportSize({ width: w, height: 760 });
      await page.waitForTimeout(200);
      await noOverflow('Rice timeline at ' + w);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);

    // Impact explanation: actual starts, modeled replacement, weeks, statuses.
    await decEvent().locator('.tl-impact-btn').click();
    await page.waitForTimeout(200);
    const decDetail = norm(await decEvent().locator('.tl-impact-detail').innerText());
    assert.match(decDetail, /HOW THIS VALUE IS MADE/i);
    assert.match(decDetail, /Regular lineup replay: Weeks 14–14 \(1 covered week\)\./);
    assert.match(decDetail, /Verified playoff games covered: Week 16\./);
    assert.match(decDetail, /Week 15 excluded from replay because no game was played \(bye or unverified slot\)\./);
    assert.match(decDetail, /Observed for Skat Pack \(not a net gain\): Zach Charbonnet: 3 starts, 51\.1 starter points\./);
    assert.match(decDetail, /Modeled replacement: Week 14 \(regular\): Zach Charbonnet was used in RB/);
    assert.match(decDetail, /Without the trade, Rashee Rice|Without the trade, Kenny Gainwell/);
    assert.match(decDetail, /Sleeper status snapshots \(not proof of a start decision\):/);
    report.checks.riceImpactExplanation = decDetail;
    await decEvent().locator('.tl-impact-btn').click();

    // From Skat Pack perspective, tap the 2027 third pick branch and Charbonnet branch; Back restores the Rice chain.
    await decEvent().locator('.tl-branch').filter({ hasText: 'Round 3 pick (2027, Salt Factory)' }).click();
    await page.waitForTimeout(500);
    const pickUrl = await page.evaluate(() => location.search);
    assert.match(pickUrl, /asset=pick%3A2027-3/);
    const pickText = await tlText();
    assert.match(pickText, /Round 3 pick \(2027, Salt Factory\)/);
    assert.match(pickText, /Pick unresolved — future pick; no conversion is recorded in the available history\./);
    assert.match(pickText, /Current holder:/);
    report.checks.pickBranch = { url: pickUrl, text: pickText.slice(0, 1800) };
    await page.goBack();
    await page.waitForTimeout(550);
    assert.match(await page.evaluate(() => location.search), /asset=player%3A10229/);
    assert.match(await tlText(), /Rashee Rice[\s\S]*9 starts · 94\.6 starter points/);
    await decEvent().locator('.tl-branch').filter({ hasText: 'Zach Charbonnet' }).click();
    await page.waitForTimeout(500);
    assert.match(await page.evaluate(() => location.search), /asset=player%3A9753/);
    const charbText = await tlText();
    assert.match(charbText, /Zach Charbonnet/);
    assert.match(charbText, /3 starts · 51\.1 starter pts with Skat Pack from this trade \(observed\)/);
    assert.match(charbText, /Skat Pack Dec 6, 2026 – present SELECTED TEAM REACQUIRED[\s\S]{0,220}2 starts · 24\.6 starter points \(observed while owned\)\./);
    assert.match(charbText, /Trade-week usage: Week 13 start · 26\.5 points credited to Skat Pack; shown with the trade event\./);
    report.checks.charbonnetBranch = { url: await page.evaluate(() => location.search), text: charbText.slice(0, 2000) };
    await page.goBack();
    await page.waitForTimeout(550);
    assert.match(await page.evaluate(() => location.search), /asset=player%3A10229/);
    assert.match(await tlText(), /Rashee Rice[\s\S]*9 starts · 94\.6 starter points/);

    // Switch team to Salt Factory: recomputed from Salt's side, not sign-flipped.
    const saltVal = await selectTeam('Salt Factory');
    assert.match(await page.evaluate(() => location.search), new RegExp('team=' + saltVal));
    const saltText = await tlText();
    assert.match(saltText, /Salt Factory Dec 6, 2026 – present[\s\S]{0,160}2 starts · 8\.2 starter points \(observed while owned\)/);
    assert.match(await impactText(decEvent()), /-11\.1 lineup pts Modeled net lineup points/);
    const saltBranches = norm(await decEvent().locator('.tl-branches').innerText());
    assert.match(saltBranches, /Rashee Rice · Following[\s\S]{0,100}2 starts · 8\.2 starter pts with Salt Factory from this trade \(observed\)/);
    assert.match(saltBranches, /Kenny Gainwell/);
    await decEvent().locator('.tl-impact-btn').click();
    await page.waitForTimeout(200);
    const saltDetail = norm(await decEvent().locator('.tl-impact-detail').innerText());
    assert.match(saltDetail, /Observed for Salt Factory \(not a net gain\): Kenny Gainwell: 0 starts, 0\.0 starter points; Rashee Rice: 2 starts, 8\.2 starter points\./);
    assert.match(saltDetail, /Modeled replacement:/);
    assert.match(saltDetail, /Without the trade, Zach Charbonnet/);
    report.checks.riceSaltPerspective = { text: saltText, branches: saltBranches, detail: saltDetail };
    await decEvent().locator('.tl-impact-btn').click();

    // Pick branch (2027 third) opens its own timeline; Back restores the Rice chain and perspective.
    await decEvent().locator('.tl-package').locator('..').locator('.tl-event-head').click();
    await page.waitForTimeout(200);
    const pkg = norm(await decEvent().locator('.tl-package').innerText());
    assert.match(pkg, /Salt Factory SELECTED TEAM/i);
    assert.match(pkg, /SENT/i); assert.match(pkg, /RECEIVED/i);
    assert.match(pkg, /Rashee Rice/); assert.match(pkg, /Kenny Gainwell/); assert.match(pkg, /Zach Charbonnet/);
    assert.match(pkg, /Round 3 pick \(2027, Salt Factory\)/); assert.match(pkg, /Round 2 pick \(2028, Salt Factory\)/);
    assert.ok(await decEvent().locator('.tl-package button', { hasText: 'Open linked trade' }).isVisible(), 'linked trade action visible in package');
    report.checks.decPackageSk = pkg;
    // Team never held the asset: explicit note and no invented impact.
    const otherTeam = await page.locator('#lineageTeamSelect').evaluate(sel => {
      const o = [...sel.options].find(x => !/Skat Pack|Salt Factory|Allen/.test(x.textContent));
      return o ? { value: o.value, label: o.textContent.trim() } : null;
    });
    assert.ok(otherTeam, 'another team option exists');
    await page.locator('#lineageTeamSelect').selectOption(otherTeam.value);
    await page.waitForTimeout(450);
    const neverNote = norm(await page.locator('.lineage-focus-note').innerText());
    assert.match(neverNote, new RegExp(otherTeam.label.split(' ')[0] + '[\\s\\S]{0,40}never held Rashee Rice'));
    assert.match(await impactText(decEvent()), /Unavailable|—/);
    report.checks.teamNeverHeld = { team: otherTeam, note: neverNote, impact: await impactText(decEvent()) };

    // Back to Salt Factory: open linked trade from the Dec package and verify Back restores perspective/chain/position.
    await selectTeam('Salt Factory');
    if (!(await decEvent().locator('.tl-package').isVisible())) {
      await decEvent().locator('.tl-event-head').click();
      await page.waitForTimeout(200);
    }
    const openBtn = decEvent().locator('.tl-package button', { hasText: 'Open linked trade' });
    await openBtn.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const beforeOpen = await page.evaluate(() => ({ y: window.scrollY, url: location.search, hash: location.hash, team: document.getElementById('lineageTeamSelect').value, open: !document.querySelector('.tl-event[data-trade-id="' + '1435045049179045888' + '"] .tl-package').hidden }));
    await openBtn.click();
    await page.waitForFunction(id => location.hash === '#trade-' + id, DEC, { timeout: 8000 });
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ state: 'visible', timeout: 15000 });
    const openedAtY = await page.evaluate(() => window.scrollY);
    const linkedTitle = norm(await page.locator('#vaultPopupTitle').innerText());
    assert.match(linkedTitle, /Skat Pack and Salt Factory/);
    report.checks.linkedTrade = { title: linkedTitle, beforeOpen, openedAtY };
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 8000 });
    await page.waitForTimeout(550);
    const afterBack = await page.evaluate(() => ({ y: window.scrollY, url: location.search, hash: location.hash, team: document.getElementById('lineageTeamSelect').value, text: document.getElementById('lineageTimeline').innerText.replace(/\s+/g, ' ').trim().slice(0, 500), open: !document.querySelector('.tl-event[data-trade-id="1435045049179045888"] .tl-package').hidden }));
    assert.equal(afterBack.team, beforeOpen.team, 'Back restores selected team');
    assert.match(afterBack.url, /asset=player%3A10229/);
    assert.equal(afterBack.hash, '', 'popup hash cleared on Back');
    assert.match(afterBack.text, /Rashee Rice/);
    assert.equal(afterBack.open, true, 'Dec package remains open after Back');
    assert.match(await impactText(decEvent()), /-11\.1 lineup pts/);
    assert.ok(Math.abs(afterBack.y - openedAtY) <= 40 || await decEvent().evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top <= innerHeight; }), 'Back restores timeline position near the opened trade: ' + openedAtY + ' vs ' + afterBack.y);
    report.checks.backRestore = { before: beforeOpen, openedAtY, after: afterBack };

    // Cam Skattebo route from Skat Pack perspective.
    await selectTeam('Skat Pack');
    await searchAsset('Cam Skattebo', 'Cam Skattebo');
    const skText = await tlText();
    assert.match(skText, /Jul 3, 2026 Trade Skat Pack acquired Cam Skattebo and Round 2 pick \(2027, The Gambler\) from The Gambler for Christian McCaffrey and Jordan Mason\./);
    assert.match(skText, /— Unavailable Net lineup points · Unavailable — no complete regular-season weeks after the trade/);
    assert.match(skText, /Observed for Skat Pack \(not a net gain\): Cam Skattebo: 10 starts, 107\.9 starter points\./);
    assert.match(skText, /Skat Pack Jul 3, 2026 – present[\s\S]{0,160}10 starts · 107\.9 starter points \(observed while owned\)/);
    const skEvent = page.locator('#lineageTimeline .tl-event').first();
    assert.match(norm(await skEvent.locator('.tl-branches').innerText()), /Round 2 pick \(2027, The Gambler\)[\s\S]{0,140}Pick unresolved — future pick; no conversion is recorded in the available history\. Current holder: Bye Week\./);
    assert.equal(await skEvent.locator('.tl-branch .tl-impact-btn').count(), 0);
    report.checks.skatteboRoute = { url: await page.evaluate(() => location.search), text: skText };
    await skEvent.locator('.tl-impact-btn').click();
    await page.waitForTimeout(200);
    const skDetail = norm(await skEvent.locator('.tl-impact-detail').innerText());
    assert.match(skDetail, /Regular lineup replay not available:/);
    assert.match(skDetail, /Observed for Skat Pack \(not a net gain\): Cam Skattebo: 10 starts, 107\.9 starter points\./);
    report.checks.skatteboImpactExplanation = skDetail;

    // Impact views: wins and market labels/units on the Rice Dec trade.
    await searchAsset('Rashee Rice', 'Rashee Rice');
    await page.locator('[data-lineage-view="wins"]').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('[data-lineage-view="wins"]').getAttribute('aria-pressed'), 'true');
    const winsImpact = await impactText(decEvent());
    assert.match(winsImpact, /0\.0 wins Estimated wins changed by this trade · 3 covered games/);
    assert.match(winsImpact, /lineup points changed, no game flipped/);
    await decEvent().locator('.tl-impact-btn').click();
    await page.waitForTimeout(200);
    const winsDetail = norm(await decEvent().locator('.tl-impact-detail').innerText());
    assert.match(winsDetail, /Estimated wins use 3 covered scored games/);
    report.checks.winsView = { impact: winsImpact, detail: winsDetail };
    await decEvent().locator('.tl-impact-btn').click();
    await page.locator('[data-lineage-view="market"]').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('[data-lineage-view="market"]').getAttribute('aria-pressed'), 'true');
    const marketImpact = await impactText(decEvent());
    assert.match(marketImpact, /Received package market change · Trade to now/);
    assert.match(marketImpact, /[+-]?\d[\d,]* market value/);
    report.checks.marketView = { impact: marketImpact };
    await page.locator('[data-lineage-view="lineup"]').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('[data-lineage-view="lineup"]').getAttribute('aria-pressed'), 'true');
    await noOverflow('lineage final 390');

    assert.deepEqual(errors, [], 'Browser JavaScript errors: ' + errors.join(' | '));
    report.result = 'PASS';
    fs.writeFileSync(REPORT, JSON.stringify(report, null, 1));
    console.log('PASS live League of Gold Trade Grades + Trade Lineage at 390px (' + engine + ' ' + report.browser + ')');
    console.log(JSON.stringify({
      screenshots: report.screenshots,
      measurements: report.measurements,
      landing: { cards: landing.cards, takeaways: landing.takeaways, tall: landing.pageHeight },
      wallerWhyHeight: Math.round(whyBox.height),
      rice: { impact: await impactText(junEvent()), decImpact: await impactText(decEvent()) },
      linkedTitle
    }, null, 1));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
  }
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
