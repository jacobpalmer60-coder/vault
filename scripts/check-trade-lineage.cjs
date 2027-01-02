#!/usr/bin/env node
'use strict';
/* Deterministic Trade Lineage + Trade Grades card/Why regression using the
   offline Sleeper fixture. Run: node scripts/check-trade-lineage.cjs [chromium|webkit]
   Optional: VAULT_LINEAGE_WIDTHS=320,390,430,1280. No external network. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const { buildFixture, fixtureRoute } = require('./lib-vault-browser-fixture.cjs');
const ROOT = path.join(__dirname, '..'), LID = '123';
const engine = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
const WIDTHS = (process.env.VAULT_LINEAGE_WIDTHS || '320,390,430,1280').split(',').map(Number);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();

(async () => {
  let browser, server;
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
    browser = await pw[engine].launch(engine === 'chromium' ? { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] } : { headless: true });
    const makeCtx = async (width, height = 844) => {
      const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      await ctx.route('**/*', fixtureRoute(fixture, origin));
      await ctx.addInitScript(([lid, team]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, team); } catch {} }, [LID, '1']);
      return ctx;
    };
    const waitLineage = async page => {
      await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 60000 });
      await page.locator('#lineageTimeline .tl-item').first().waitFor({ timeout: 30000 });
    };
    const noOverflow = async (page, label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'horizontal overflow: ' + label);

    // ---------- Full control flow at 390px ----------
    const ctx = await makeCtx(390);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && /ReferenceError|TypeError|is not defined|Cannot read/.test(m.text())) errors.push('console: ' + m.text()); });
    await page.goto(origin + '/trade_grades.html?league_id=' + LID + '&section=lineage', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitLineage(page);
    assert.equal(await page.locator('#lineageExploreWrap').isVisible(), false, 'full directory stays hidden in focused lineage');
    assert.ok(await page.locator('#lineageTradeSearch').isVisible());
    assert.ok(await page.locator('#lineageTeamSelect').isVisible());
    assert.equal(await page.locator('#lineageTimeline .tl-event, #lineageTimeline .tl-nontrade').count() > 0, true, 'focused timeline starts with recorded events');
    await noOverflow(page, 'lineage default 390');

    // Search narrows results (max 8 assets + 4 trades), never 575 rows, then opens Dylan Sampson.
    await page.locator('#lineageTradeSearch').fill('Dylan Sampson');
    await page.waitForTimeout(250);
    const hitCount = await page.locator('#lineageTradeResults .lineage-search-hit').count();
    assert.ok(hitCount >= 1 && hitCount <= 12, 'search results stay short: ' + hitCount);
    assert.match(norm(await page.locator('#lineageTradeResults').innerText()), /Dylan Sampson/);
    await page.locator('#lineageTradeResults .lineage-search-hit').filter({ hasText: 'Dylan Sampson' }).first().click();
    await page.waitForFunction(() => lineageState && lineageState.assetKey === 'player:12469', null, { timeout: 10000 });
    await page.locator('#lineageTimeline .tl-event').first().waitFor({ timeout: 10000 });
    assert.match(norm(await page.locator('#lineageSummary').innerText()), /Lineage chain for Dylan Sampson/i);
    await noOverflow(page, 'lineage focused 390');

    const ev = page.locator('#lineageTimeline .tl-event').first();
    const evText = norm(await ev.innerText());
    assert.match(evText, /Trade/);
    assert.ok(await ev.locator('.tl-branch').count() >= 2, 'trade event lists player and pick branches');
    assert.match(norm(await ev.locator('.tl-impact-btn').innerText()), /lineup pts|Unavailable/i);
    assert.ok((await ev.locator('.tl-impact-btn').getAttribute('aria-label')).length > 20);
    await ev.locator('.tl-event-head').click();
    await page.waitForTimeout(200);
    assert.equal(await ev.locator('.tl-package').isVisible(), true, 'dated trade event opens Sent / Received package');
    const pkgText = norm(await ev.locator('.tl-package').innerText());
    assert.match(pkgText, /SENT/); assert.match(pkgText, /RECEIVED/); assert.match(pkgText, /Follow /);
    assert.ok(await ev.locator('.tl-pkg-actions button').count() === 1, 'package has Open linked trade');
    await ev.locator('.tl-impact-btn').click();
    await page.waitForTimeout(200);
    assert.equal(await ev.locator('.tl-impact-detail').isVisible(), true, 'impact label opens explanation');
    assert.match(norm(await ev.locator('.tl-impact-detail').innerText()), /How this value is made/i);

    // Tap the pick branch: continue to the pick timeline, then Back restores asset, team, package and position.
    const pickBranch = ev.locator('.tl-branch').filter({ hasText: /pick/i }).first();
    assert.ok(await pickBranch.count() === 1, 'pick branch exists');
    await pickBranch.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const scrollBeforeBranch = await page.evaluate(() => Math.round(window.scrollY));
    await pickBranch.click();
    await page.waitForFunction(() => lineageState && lineageState.assetKey.startsWith('pick:'), null, { timeout: 10000 });
    const pickState = await page.evaluate(() => ({ state: lineageState, url: location.href }));
    assert.equal(pickState.state.team, '1', 'team stays selected after branch');
    assert.ok(/asset=pick%3A/.test(pickState.url), 'pick branch deep-links the pick');
    assert.match(norm(await page.locator('#lineageTimeline').innerText()), /Pick unresolved|Pick converted/i);
    await noOverflow(page, 'pick timeline 390');
    await page.goBack();
    await page.waitForFunction(() => lineageState && lineageState.assetKey === 'player:12469' && lineageState.team === '1', null, { timeout: 10000 });
    await page.waitForTimeout(350);
    const restoredBranch = await page.evaluate(() => ({ scrollY: Math.round(window.scrollY), open: !document.querySelector('#lineageTimeline .tl-event .tl-package')?.hidden }));
    assert.ok(Math.abs(restoredBranch.scrollY - scrollBeforeBranch) <= 30, `Back restores position: ${scrollBeforeBranch} -> ${restoredBranch.scrollY}`);
    assert.equal(restoredBranch.open, true, 'Back restores open package');

    // Team switch keeps the asset and recomputes from the new team's perspective; never reverses a sign.
    await page.locator('#lineageTeamSelect').selectOption('2');
    await page.waitForTimeout(350);
    let state = await page.evaluate(() => ({ ...lineageState, url: location.href }));
    assert.equal(state.team, '2'); assert.equal(state.assetKey, 'player:12469');
    assert.match(state.url, /team=2/); assert.match(state.url, /asset=player%3A12469/);
    assert.match(norm(await page.locator('#lineageSummary').innerText()), /The Gambler perspective/i);
    const evTeam2 = page.locator('#lineageTimeline .tl-event').first();
    assert.match(norm(await evTeam2.innerText()), /The Gambler acquired/i);
    assert.match(norm(await evTeam2.locator('.tl-package').innerText()), /The Gambler[\s\S]*Selected team/i);
    await page.locator('#lineageTeamSelect').selectOption('3');
    await page.waitForTimeout(350);
    assert.match(norm(await page.locator('#lineageSummary').innerText()), /never held Dylan Sampson/i, 'team that never held asset is explained');
    assert.match(norm(await page.locator('#lineageTimeline .tl-event .tl-impact-btn').first().innerText()), /Selected team was not in this trade/i);
    await page.goBack();
    await page.waitForFunction(() => lineageState && lineageState.team === '2' && lineageState.assetKey === 'player:12469', null, { timeout: 10000 });
    await page.waitForTimeout(300);

    // Switch views; every trade event shows one measure for the selected team.
    for(const view of ['wins', 'market', 'lineup']) {
      await page.locator('[data-lineage-view="' + view + '"]').click();
      await page.waitForTimeout(250);
      assert.equal(await page.locator('[data-lineage-view="' + view + '"]').getAttribute('aria-pressed'), 'true');
      assert.equal((await page.evaluate(() => lineageState.view)), view);
      const label = norm(await page.locator('#lineageTimeline .tl-event .tl-impact-btn').first().innerText());
      if(view === 'wins') assert.match(label, /wins/i);
      if(view === 'market') assert.match(label, /market value/i);
      if(view === 'lineup') assert.match(label, /lineup pts|Unavailable/i);
    }

    // Open the linked trade, then Back: perspective, chain, package and scroll return.
    const ev2 = page.locator('#lineageTimeline .tl-event').first();
    if(!(await ev2.locator('.tl-package').isVisible())) await ev2.locator('.tl-event-head').click();
    if(!(await ev2.locator('.tl-package').isVisible())) await ev2.locator('.tl-event-head').click();
    await ev2.locator('.tl-pkg-actions button').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    const yBeforePopup = await page.evaluate(() => Math.round(window.scrollY));
    await ev2.locator('.tl-pkg-actions button').click();
    await page.locator('#vaultPopupPanel').waitFor({ timeout: 10000 });
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#vaultPopupPanel').isVisible(), true, 'linked trade opens');
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupPanel')?.offsetParent, null, { timeout: 10000 });
    await page.waitForTimeout(500);
    const afterPopupBack = await page.evaluate(() => ({ state: lineageState, url: location.href, scrollY: Math.round(window.scrollY), packageOpen: !document.querySelector('#lineageTimeline .tl-event .tl-package')?.hidden }));
    assert.equal(afterPopupBack.state.team, '2'); assert.equal(afterPopupBack.state.assetKey, 'player:12469');
    assert.ok(/team=2/.test(afterPopupBack.url) && /asset=player%3A12469/.test(afterPopupBack.url));
    assert.equal(afterPopupBack.packageOpen, true, 'Back keeps the package open');
    assert.ok(Math.abs(afterPopupBack.scrollY - yBeforePopup) <= 35, `Back restores lineage scroll: ${yBeforePopup} -> ${afterPopupBack.scrollY}`);

    // Browse all assets and the full accounting report stay separate from the focused timeline.
    await page.locator('#lineageBrowseBtn').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#lineageExploreWrap').isVisible(), true);
    assert.equal(await page.locator('#lineageTimeline').isVisible(), false);
    assert.match(norm(await page.locator('#lineageExplorer').innerText()), /Universal asset lifecycle/i);
    await noOverflow(page, 'browse all 390');
    await page.locator('#lineageBrowseBtn').click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#lineageTimeline').isVisible(), true);
    await page.locator('#lineageReportBtn').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#lineageReport').isVisible(), true);
    assert.equal(await page.locator('#lineageTimeline').isVisible(), false);
    assert.match(norm(await page.locator('#lineageReport').innerText()), /Full accounting report/i);
    assert.ok(norm(await page.locator('#lineageReport').innerText()).length > 80);
    await noOverflow(page, 'accounting report 390');
    await page.locator('#lineageReportBtn').click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('#lineageTimeline').isVisible(), true);

    // Pure impact state coverage: positive, negative, zero, offset, rounded nonzero, unavailable and not-party.
    const impacts = await page.evaluate(() => {
      const mk = over => Object.assign({ teamA: { rosterId: '1' }, teamB: { rosterId: '2' }, realizedImprovement: { weeks: 1, start: 1, end: 1, A: { totalDelta: 0 }, weekly: [{ week: 1, A: 0, B: 0 }] }, gameLedger: { A: { games: 1, net: 0, weekly: [{ phase: 'regular', week: 1 }] } }, marketReturn: { A: { change: 0 } } }, over);
      const pos = mk({ realizedImprovement: { weeks: 2, start: 1, end: 2, A: { totalDelta: 4.2 }, weekly: [] }, gameLedger: { A: { games: 2, net: 1, weekly: [] } }, marketReturn: { A: { change: 500 } } });
      const neg = mk({ realizedImprovement: { weeks: 2, start: 1, end: 2, A: { totalDelta: -3.4 }, weekly: [] }, gameLedger: { A: { games: 2, net: -1, weekly: [] } }, marketReturn: { A: { change: -485 } } });
      const zero = mk({});
      const offset = mk({ realizedImprovement: { weeks: 2, start: 1, end: 2, A: { totalDelta: 0 }, weekly: [{ week: 1, A: 0 }, { week: 2, A: 0 }] }, gameLedger: { A: { games: 2, net: 0, gained: 1, lost: 1, weekly: [{ phase: 'regular', week: 1 }, { phase: 'regular', week: 2 }] } }, marketReturn: { A: { change: 0 } } });
      const rounded = mk({ realizedImprovement: { weeks: 1, start: 1, end: 1, A: { totalDelta: 0.03 }, weekly: [] }, gameLedger: { A: { games: 2, net: 0.0384615, gained: 1, lost: 1, weekly: [{ phase: 'regular', week: 1 }, { phase: 'regular', week: 2 }] } }, marketReturn: { A: { change: 0.2 } } });
      const unavailable = mk({ realizedImprovement: { reason: 'no-complete-ownership-weeks', weeks: 0 }, gameLedger: { A: { games: 0, weekly: [] } }, playoffImprovement: null, marketReturn: null });
      return {
        posLineup: lineageImpact(pos, 'A', 'lineup'), negLineup: lineageImpact(neg, 'A', 'lineup'),
        posWins: lineageImpact(pos, 'A', 'wins'), negWins: lineageImpact(neg, 'A', 'wins'),
        zeroWins: lineageImpact(zero, 'A', 'wins'), offsetWins: lineageImpact(offset, 'A', 'wins'),
        roundedWins: lineageImpact(rounded, 'A', 'wins'), roundedLineup: lineageImpact(rounded, 'A', 'lineup'), roundedMarket: lineageImpact(rounded, 'A', 'market'),
        unavailableLineup: lineageImpact(unavailable, 'A', 'lineup'), unavailableWins: lineageImpact(unavailable, 'A', 'wins'), unavailableMarket: lineageImpact(unavailable, 'A', 'market'),
        posMarket: lineageImpact(pos, 'A', 'market'), negMarket: lineageImpact(neg, 'A', 'market'), notParty: lineageImpact(pos, null, 'lineup', true)
      };
    });
    assert.equal(impacts.posLineup.tone, 'pos'); assert.ok(impacts.posLineup.display.startsWith('+')); assert.equal(impacts.posLineup.unit, 'lineup pts'); assert.match(impacts.posLineup.meta, /2 covered regular weeks/);
    assert.equal(impacts.negLineup.tone, 'neg'); assert.ok(impacts.negLineup.display.startsWith('-'));
    assert.equal(impacts.posWins.tone, 'pos'); assert.equal(impacts.negWins.tone, 'neg');
    assert.equal(impacts.zeroWins.tone, 'neutral'); assert.equal(impacts.zeroWins.display, '0.0'); assert.match(impacts.zeroWins.meta, /no lineup or game change/);
    assert.equal(impacts.offsetWins.tone, 'neutral'); assert.match(impacts.offsetWins.meta, /wins gained and lost offset/);
    assert.equal(impacts.roundedWins.tone, 'pos'); assert.ok(impacts.roundedWins.display.startsWith('≈+')); assert.match(impacts.roundedWins.meta, /rounded nonzero/);
    assert.equal(impacts.roundedLineup.tone, 'pos'); assert.ok(impacts.roundedLineup.display.startsWith('≈+')); assert.match(impacts.roundedLineup.meta, /rounded nonzero/);
    assert.equal(impacts.roundedMarket.tone, 'pos'); assert.match(impacts.roundedMarket.meta, /rounded nonzero/);
    for(const k of ['unavailableLineup','unavailableWins','unavailableMarket']) { assert.equal(impacts[k].available, false); assert.equal(impacts[k].tone, 'neutral'); assert.equal(impacts[k].display, '—'); assert.match(impacts[k].unit, /Unavailable/); }
    assert.equal(impacts.posMarket.tone, 'pos'); assert.equal(impacts.posMarket.unit, 'market value'); assert.equal(impacts.negMarket.tone, 'neg'); assert.ok(impacts.negMarket.display.startsWith('-'));
    assert.match(impacts.notParty.meta, /not in this trade/);

    // Deep link preserves team, asset, originating trade and impact view; Back from linked trade restores them.
    await page.goto(origin + '/trade_grades.html?league_id=' + LID + '&section=lineage&team=2&asset=player%3A12469&asset_name=Dylan+Sampson&from_trade=T1000000000000000002&view=wins', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitLineage(page);
    await page.waitForFunction(() => lineageState && lineageState.view === 'wins', null, { timeout: 10000 });
    const deep = await page.evaluate(() => ({ state: lineageState, url: location.href, pressed: [...document.querySelectorAll('[data-lineage-view]')].map(b => [b.dataset.lineageView, b.getAttribute('aria-pressed')]), pkgOpen: !document.querySelector('#lineageTimeline .tl-event .tl-package')?.hidden, impact: document.querySelector('#lineageTimeline .tl-event .tl-impact-btn')?.innerText, overflow: document.documentElement.scrollWidth - innerWidth }));
    assert.equal(deep.state.team, '2'); assert.equal(deep.state.assetKey, 'player:12469'); assert.equal(deep.state.view, 'wins'); assert.equal(deep.state.tradeId, 'T1000000000000000002'); assert.equal(deep.state.openTrade, 'T1000000000000000002');
    assert.ok(/from_trade=T1000000000000000002/.test(deep.url) && /view=wins/.test(deep.url) && /team=2/.test(deep.url));
    assert.deepEqual(deep.pressed, [['lineup', 'false'], ['wins', 'true'], ['market', 'false']]);
    assert.equal(deep.pkgOpen, true, 'originating trade opens on deep link');
    assert.match(norm(deep.impact), /wins/i);
    assert.equal(deep.overflow, 0);
    await page.locator('#lineageTimeline .tl-event .tl-pkg-actions button').click();
    await page.locator('#vaultPopupPanel').waitFor({ timeout: 10000 });
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupPanel')?.offsetParent, null, { timeout: 10000 });
    await page.waitForTimeout(450);
    const deepBack = await page.evaluate(() => ({ state: lineageState, url: location.href, pkgOpen: !document.querySelector('#lineageTimeline .tl-event .tl-package')?.hidden }));
    assert.equal(deepBack.state.team, '2'); assert.equal(deepBack.state.assetKey, 'player:12469'); assert.equal(deepBack.state.view, 'wins'); assert.ok(/from_trade=T1000000000000000002/.test(deepBack.url) && /view=wins/.test(deepBack.url)); assert.equal(deepBack.pkgOpen, true);
    assert.deepEqual(errors, [], 'JavaScript errors: ' + errors.join(' | '));
    await ctx.close();

    // ---------- Width smoke: card + Why sheet + focused lineage ----------
    for(const width of WIDTHS){
      const c = await makeCtx(width, width >= 768 ? 900 : 844);
      const p = await c.newPage();
      const errs = [];
      p.on('pageerror', e => errs.push(e.message));
      await p.goto(origin + '/trade_grades.html?league_id=' + LID, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await p.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 60000 });
      await p.locator('#list > button').first().waitFor({ timeout: 30000 });
      assert.equal(await p.locator('#list > button .grade-impact').count(), 0, 'cards do not repeat per-team win measures at ' + width);
      assert.ok(await p.locator('#list > button .grade-impact-takeaway').count() > 0, 'cards show one impact takeaway at ' + width);
      await noOverflow(p, 'Trade Grades landing ' + width);
      await p.locator('#list > button').first().click();
      await p.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 15000 });
      await p.waitForTimeout(300);
      assert.ok(await p.locator('.grade-why').isVisible(), 'Why sheet visible first at ' + width);
      assert.match(norm(await p.locator('.grade-why').innerText()), /Answer:/);
      assert.match(norm(await p.locator('.grade-why').innerText()), /See weekly results/);
      await noOverflow(p, 'Why sheet ' + width);
      await p.goBack();
      await p.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 10000 });
      await p.goto(origin + '/trade_grades.html?league_id=' + LID + '&section=lineage&team=1&asset=player%3A12469&asset_name=Dylan+Sampson', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await waitLineage(p);
      await noOverflow(p, 'lineage ' + width);
      const targets = await p.evaluate(() => ['.tl-event-head', '.tl-impact-btn', '.tl-branch', '#lineageTeamSelect', '#lineageTradeSearch', '#lineageBrowseBtn', '#lineageReportBtn'].map(sel => { const el = document.querySelector(sel); return el ? { sel, h: Math.round(el.getBoundingClientRect().height), w: Math.round(el.getBoundingClientRect().width) } : { sel, missing: true }; }));
      for(const t of targets) { assert.ok(!t.missing, 'control exists ' + t.sel); assert.ok(t.h >= 44, `${t.sel} touch height ${t.h} at ${width}`); assert.ok(t.w >= 44, `${t.sel} touch width ${t.w} at ${width}`); }
      await p.locator('#lineageTradeSearch').fill('Dylan Sampson');
      await p.waitForTimeout(200);
      await noOverflow(p, 'lineage search results ' + width);
      assert.deepEqual(errs, [], 'JS errors at ' + width + ': ' + errs.join(' | '));
      await c.close();
    }
    console.log('PASS deterministic Trade Lineage controls, card/Why takeaways, impact states and widths (' + engine + ' ' + await browser.version() + ')');
  } finally {
    if(browser) await browser.close().catch(() => {});
    if(server) await new Promise(r => server.close(r));
  }
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
