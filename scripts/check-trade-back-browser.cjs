#!/usr/bin/env node
'use strict';
/* Trade Grades regression at 390px using live League of Gold public data.
   Run: node scripts/check-trade-back-browser.cjs chromium
        node scripts/check-trade-back-browser.cjs webkit
   Visible controls only for navigation; read-only public Sleeper reads. */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const pw = require('playwright');
const ROOT = path.join(__dirname, '..');
const LEAGUE = '1313454100225990656';
const TEAM = '1';
const JUNE = '1376499959444049920', DEC = '1435045049179045888';
const engine = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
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
    browser = await pw[engine].launch(engine === 'chromium'
      ? { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] }
      : { headless: true });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await ctx.addInitScript(([lid, tid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); } catch {} }, [LEAGUE, TEAM]);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    await page.goto(origin + '/trade_grades.html?league_id=' + LEAGUE, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('#tradeEvidence:not(.hidden)').waitFor({ state: 'attached', timeout: 120000 });
    await page.waitForTimeout(1200);

    // List filters: visible team picker and Lopsided chip, then page until June 29 is shown.
    const teamValue = await page.locator('#teamFilterBar select').evaluate(sel => {
      const o = [...sel.options].find(x => x.textContent.trim().startsWith('Skat Pack'));
      return o ? o.value : '';
    });
    assert.ok(teamValue, 'Skat Pack must be a visible team filter option');
    await page.locator('#teamFilterBar select').selectOption(teamValue);
    await page.locator('#posFilter').getByRole('button', { name: 'Lopsided', exact: true }).click();
    await page.waitForTimeout(300);
    const june = page.locator('#list > button').filter({ hasText: 'Jun 29, 2026' }).filter({ hasText: 'Rashee Rice' }).first();
    let moreTaps = 0;
    for (let i = 0; i < 8 && await june.count() === 0; i++) {
      assert.ok(await page.locator('#moreGrades').isVisible(), 'June 29 trade must be reachable with Show next trades');
      await page.locator('#moreGrades').click();
      moreTaps++;
      await page.waitForTimeout(250);
    }
    await june.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    const listStateBefore = await page.evaluate(() => ({
      scrollY: Math.round(window.scrollY), cards: document.querySelectorAll('#list > button').length,
      team: document.querySelector('#teamFilterBar select')?.value,
      bucket: [...document.querySelectorAll('#posFilter button')].find(b => b.getAttribute('aria-pressed') === 'true')?.innerText.trim(),
      search: document.querySelector('#leagueTradesSearch')?.value
    }));
    assert.ok(listStateBefore.scrollY > 50, 'list scroll position must be measurable before opening the June trade');
    await june.click();
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 15000 });
    assert.match(norm(await page.locator('#vaultPopupTitle').innerText()), /Allen’s Creamy Surprise/);
    assert.equal(new URL(page.url()).hash, '#trade-' + JUNE);

    // Evidence: complete asset chain is one tap deeper, and the later-trade link stays in the compact summary.
    await page.locator('[data-grade-tab="evidence"]').click();
    const evidence = page.locator('#gradePanel-evidence');
    await evidence.waitFor({ state: 'visible' });
    const chainDetails = evidence.locator('details.grade-chain-details');
    assert.equal(await chainDetails.count(), 1, 'Evidence must have one complete asset chain disclosure');
    assert.equal(await chainDetails.evaluate(el => el.open), false, 'Complete asset chain must start collapsed');
    await chainDetails.locator('summary').first().click();
    assert.equal(await chainDetails.evaluate(el => el.open), true, 'Complete asset chain opens on tap');
    assert.ok(norm(await chainDetails.innerText()).includes('Show resulting assets'), 'Full chain renders resulting assets');
    await chainDetails.locator('summary').first().click();
    assert.equal(await chainDetails.evaluate(el => el.open), false, 'Complete asset chain collapses again');

    const body = page.locator('#vaultPopupBody');
    const decLink = evidence.locator('a[href*="#trade-' + DEC + '"]').first();
    await decLink.waitFor({ state: 'visible' });
    await decLink.scrollIntoViewIfNeeded();
    let juneScroll = await body.evaluate(el => Math.round(el.scrollTop));
    if (juneScroll === 0) {
      await body.evaluate(el => el.scrollTo(0, 80));
      await page.waitForTimeout(150);
      juneScroll = await body.evaluate(el => Math.round(el.scrollTop));
    }
    const visibleInBody = await page.evaluate(([sel, scroll]) => {
      const b = document.getElementById('vaultPopupBody'), a = document.querySelector('#gradePanel-evidence a[href*="#trade-' + sel + '"]');
      if (!a || !b) return false;
      const rb = b.getBoundingClientRect(), ra = a.getBoundingClientRect();
      return ra.top >= rb.top && ra.bottom <= rb.bottom;
    }, [DEC, juneScroll]);
    assert.ok(juneScroll > 0 && visibleInBody, 'June Evidence scroll must be nonzero and the December link visible: ' + juneScroll);
    const juneTab = await page.locator('[data-grade-tab][aria-selected="true"]').getAttribute('data-grade-tab');
    assert.equal(juneTab, 'evidence');
    await decLink.click();
    await page.waitForFunction(dec => location.hash === '#trade-' + dec, DEC, { timeout: 8000 });
    await page.waitForFunction(() => document.getElementById('vaultPopupTitle')?.textContent.includes('Salt Factory'), null, { timeout: 8000 });
    assert.equal(await page.locator('#vaultPopupBody').isVisible(), true);
    const afterFollow = await page.evaluate(() => ({
      title: document.getElementById('vaultPopupTitle')?.innerText.replace(/\s+/g, ' ').trim(),
      tab: document.querySelector('[data-grade-tab][aria-selected="true"]')?.dataset.gradeTab,
      scroll: Math.round(document.getElementById('vaultPopupBody')?.scrollTop || 0)
    }));
    assert.equal(afterFollow.tab, 'overview', 'Following a later-trade link opens the target Overview');

    // Back once: June trade, Evidence tab and its exact scroll position return.
    await page.goBack();
    await page.waitForFunction(id => location.hash === '#trade-' + id && document.getElementById('vaultPopupTitle')?.textContent.includes('Allen’s Creamy Surprise'), JUNE, { timeout: 8000 });
    const afterBack1 = await page.evaluate(() => ({
      title: document.getElementById('vaultPopupTitle')?.innerText.replace(/\s+/g, ' ').trim(),
      tab: document.querySelector('[data-grade-tab][aria-selected="true"]')?.dataset.gradeTab,
      evidenceVisible: !document.getElementById('gradePanel-evidence')?.hidden,
      open: !!document.getElementById('vaultPopupBody') && !document.getElementById('vaultPopupBody').closest('.fixed')?.classList.contains('hidden'),
      scroll: Math.round(document.getElementById('vaultPopupBody')?.scrollTop || 0)
    }));
    assert.equal(afterBack1.open, true, 'Back must keep the June popup open');
    assert.equal(afterBack1.tab, 'evidence', 'Back must restore the June Evidence tab');
    assert.equal(afterBack1.evidenceVisible, true, 'Back must show the Evidence panel');
    assert.ok(Math.abs(afterBack1.scroll - juneScroll) <= 2, 'Back must restore June scroll ' + juneScroll + ', got ' + afterBack1.scroll);

    // Back again: the list returns with filters, page size and scroll position intact.
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 8000 });
    await page.waitForTimeout(250);
    const listStateAfter = await page.evaluate(() => ({
      scrollY: Math.round(window.scrollY), cards: document.querySelectorAll('#list > button').length,
      team: document.querySelector('#teamFilterBar select')?.value,
      bucket: [...document.querySelectorAll('#posFilter button')].find(b => b.getAttribute('aria-pressed') === 'true')?.innerText.trim(),
      search: document.querySelector('#leagueTradesSearch')?.value,
      hash: location.hash, searchParams: location.search
    }));
    assert.equal(listStateAfter.hash, '', 'Back to list must not keep a trade hash');
    assert.equal(listStateAfter.team, listStateBefore.team, 'Back must restore the team filter');
    assert.equal(listStateAfter.bucket, listStateBefore.bucket, 'Back must restore the Lopsided filter');
    assert.equal(listStateAfter.search, listStateBefore.search, 'Back must restore the search filter');
    assert.equal(listStateAfter.cards, listStateBefore.cards, 'Back must restore the list page size');
    assert.ok(Math.abs(listStateAfter.scrollY - listStateBefore.scrollY) <= 2, 'Back must restore list scroll ' + listStateBefore.scrollY + ', got ' + listStateAfter.scrollY);
    assert.equal(new URLSearchParams(listStateAfter.searchParams).get('team'), teamValue);
    assert.equal(new URLSearchParams(listStateAfter.searchParams).get('bucket'), 'Lopsided');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'list exceeds 390px viewport');

    // List card and detail: rounded nonzero allocation (December Rice) stays nonzero, never painted as exact zero.
    await page.locator('#leagueTradesSearch').click();
    await page.locator('#leagueTradesSearch').fill('Rashee');
    await page.waitForTimeout(300);
    const decCard = page.locator('#list > button').filter({ hasText: 'Dec 6, 2026' }).filter({ hasText: 'Rashee Rice' }).first();
    await decCard.waitFor({ state: 'visible' });
    const decCardText = norm(await decCard.innerText());
    const decCardTakeaway = norm(await decCard.locator('.grade-impact-takeaway').innerText());
    assert.ok(decCardTakeaway.length > 20, 'card has one evidence-backed takeaway');
    assert.equal(await decCard.locator('.grade-impact').count(), 0, 'cards stop repeating per-team win measures');
    assert.doesNotMatch(decCardText, /Direct reversal/, 'old direct reversal wording is gone');
    assert.match(decCardTakeaway, /Skat Pack|Rashee|rounded nonzero|lineup points changed|observed/i);
    await decCard.click();
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 15000 });
    const decHero = norm(await page.locator('.grade-why').innerText());
    assert.match(decHero, /Allocated wins/, 'Why sheet keeps allocated wins separate');
    assert.match(decHero, /≈\+0\.0/, 'rounded nonzero allocation keeps ≈ in Why');
    assert.match(decHero, /rounded nonzero/i);
    assert.match(decHero, /Estimated wins changed by this trade/);
    assert.doesNotMatch(decHero, /Direct reversal/);
    assert.match(decHero, /Observed starter points:/);
    assert.match(decHero, /See weekly results/);
    await page.locator('#vaultPopupBody .grade-see-weekly').click();
    await page.locator('#vaultPopupBody #gradePanel-production').waitFor({ state: 'visible' });
    const decComp = page.locator('#gradePanel-production [data-measure="Competition"]');
    const decFull = decComp.locator('details.grade-subdetails').first();
    assert.equal(await decFull.evaluate(el => el.open), false, 'full win calculation starts one tap deeper');
    await decFull.locator('summary').first().click();
    const decCompText = norm(await decComp.innerText());
    assert.match(decCompText, /Allocated wins · shared across overlapping deals/);
    assert.match(decCompText, /\+0\.04/, 'underlying allocation value is preserved in the calculation');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'Rice detail exceeds 390px viewport');
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('vaultPopupBody')?.offsetParent, null, { timeout: 8000 });

    // Waller for a 2027 fourth: unavailable allocation and direct reversal are labeled separately.
    await page.locator('#leagueTradesSearch').click();
    await page.locator('#leagueTradesSearch').fill('Waller');
    await page.waitForTimeout(300);
    const wallerCard = page.locator('#list > button').filter({ hasText: 'Darren Waller' }).first();
    await wallerCard.waitFor({ state: 'visible' });
    const wallerCardText = norm(await wallerCard.innerText());
    const wallerTakeaway = norm(await wallerCard.locator('.grade-impact-takeaway').innerText());
    assert.ok(wallerTakeaway.length > 20, 'Waller card has one plain-English takeaway');
    assert.equal(await wallerCard.locator('.grade-impact').count(), 0, 'Waller card stops repeating win measures');
    assert.doesNotMatch(wallerCardText, /Direct reversal/);
    await wallerCard.click();
    await page.locator('#vaultPopupBody [data-grade-panel="overview"]').waitFor({ timeout: 15000 });
    assert.match(norm(await page.locator('#vaultPopupTitle').innerText()), /Scrooge McDucks/);
    const wallerHero = norm(await page.locator('.grade-why').innerText());
    assert.match(wallerHero, /Allocated wins unavailable/, 'hero names unavailable allocation');
    assert.match(wallerHero, /Estimated wins changed by this trade/, 'hero uses the plain win label');
    assert.match(wallerHero, /Estimated wins changed by this trade[\s\S]{0,80}0\.0 · est\./);
    assert.match(wallerHero, /Estimated wins changed by this trade[\s\S]{0,80}Unavailable/);
    assert.doesNotMatch(wallerHero, /Direct reversal/);
    assert.match(wallerHero, /Observed starter points:[\s\S]*Darren Waller: 0 starts/);
    assert.match(wallerHero, /Owner-provided context:/);
    assert.match(wallerHero, /See weekly results/);
    await page.locator('#vaultPopupBody .grade-see-weekly').click();
    await page.locator('#vaultPopupBody #gradePanel-production').waitFor({ state: 'visible' });
    const wallerComp = page.locator('#gradePanel-production [data-measure="Competition"]');
    assert.equal(await wallerComp.evaluate(el => el.open), true, 'Competition stays open as the first-level summary');
    const wallerFull = wallerComp.locator('details.grade-subdetails').first();
    assert.equal(await wallerFull.evaluate(el => el.open), false, 'Waller weekly/full calculation is one tap deeper');
    await wallerFull.locator('summary').first().click();
    const wallerCompText = norm(await wallerComp.innerText());
    assert.ok((wallerCompText.match(/Allocated wins unavailable/g) || []).length >= 2, 'both Waller sides label regular allocation unavailable');
    assert.match(wallerCompText, /Allocated playoff wins · est\. 0\.00/, 'underlying playoff allocation remains in the full calculation');
    assert.match(wallerCompText, /Estimated wins changed by this trade · est\. \(Vault replays the lineup without this one trade; other trades held fixed\) 0\.00/);
    assert.match(wallerCompText, /Estimated zero/);
    assert.match(wallerCompText, /Weekly lineup points and joint allocation share/);
    const wallerWeeklySummary = wallerComp.locator('summary').filter({ hasText: 'Weekly lineup points and joint allocation share' }).first();
    const wallerWeekly = wallerWeeklySummary.locator('..');
    assert.equal(await wallerWeekly.evaluate(el => el.open), false, 'weekly results are one tap deeper still');
    await wallerWeeklySummary.click();
    const wallerWeeklyText = norm(await wallerWeekly.innerText());
    assert.match(wallerWeeklyText, /Joint portfolio allocation = 0\.0 win equivalents across 1 covered week\(s\)/, 'weekly allocation detail stays available one tap deeper');
    assert.match(wallerWeeklyText, /this trade share 0\.00 wins/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), 'Waller detail exceeds 390px viewport');

    assert.deepEqual(errors, [], 'Browser JavaScript errors: ' + errors.join(' | '));
    console.log('PASS trade-to-trade Back and precise win labels at 390px (' + engine + ' ' + await browser.version() + ')');
    console.log(JSON.stringify({
      engine, browser: await browser.version(), moreTaps,
      listBefore: listStateBefore, listAfter: { ...listStateAfter, searchParams: undefined },
      juneRestored: afterBack1, follow: afterFollow
    }, null, 1));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
  }
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
