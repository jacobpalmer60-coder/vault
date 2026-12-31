#!/usr/bin/env node
'use strict';
/* Low-volume public native calculator probe for the Vault 5.0 competitive benchmark.
   Reads the two nativeProbe scenarios from docs/audit/vault50/competitive-benchmark.json,
   runs one public calculator interaction per provider/scenario where the public UI is
   usable without login/API key, and writes frozen timestamped output to
   docs/audit/vault50/competitive-native-results.json. Also records two low-volume public
   Roster Audit Gold league-history metadata probes (managers/seasons; no key/login).
   No bulk requests, no data writes, no production pricing/grading changes. */

const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/audit/vault50/competitive-native-results.json');
const read = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const round = (x, d = 2) => typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null;
const signedPct = (a, b) => Number.isFinite(a) && Number.isFinite(b) && a + b > 0 ? 200 * (a - b) / (a + b) : null;
const favored = (a, b) => !Number.isFinite(a) || !Number.isFinite(b) ? null : a > b ? 'A' : b > a ? 'B' : 'tie';
const num = s => { const v = Number(String(s || '').replace(/[^0-9.-]/g, '')); return Number.isFinite(v) ? v : null; };

(async () => {
  const benchmark = read('docs/audit/vault50/competitive-benchmark.json');
  const probes = (benchmark.historicalTradeScenarios?.scenarios || []).filter(s => s.nativeProbe === true);
  if (probes.length < 2) throw new Error('Expected two historical nativeProbe scenarios in competitive-benchmark.json; run the benchmark first. Found ' + probes.length);
  const { chromium } = await import('playwright');
  const localLibs = '/tmp/browserlibs/usr/lib/x86_64-linux-gnu';
  if (fs.existsSync(localLibs) && !(process.env.LD_LIBRARY_PATH || '').includes(localLibs)) process.env.LD_LIBRARY_PATH = [localLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  if (fs.existsSync('/tmp/browserlibs/fonts.conf') && !process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = '/tmp/browserlibs/fonts.conf';
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const results = [];

  const providerUrls = { ktc: 'https://keeptradecut.com/trade-calculator', dynastyDaddy: 'https://dynasty-daddy.com/trade-calculator', rosterAudit: 'https://rosteraudit.com/trade-calculator/' };
  const base = (scenario, provider, url, settings) => ({
    scenarioId: scenario.id, scenarioFormat: scenario.format, provider, url,
    source: url || providerUrls[provider] || null,
    sideA: scenario.sideA.map(x => x.name), sideB: scenario.sideB.map(x => x.name),
    settings, outputKind: 'unavailable'
  });

  async function collectScenario(scenario, provider, fn) {
    const t0 = new Date().toISOString();
    try {
      const out = await fn();
      if (!out || !(out.valueA > 0) || !(out.valueB > 0)) throw new Error('No positive side totals extracted: ' + JSON.stringify(out));
      results.push({
        ...base(scenario, provider, out.url, out.settings),
        outputKind: 'native-calculator',
        method: 'Headless Chromium interaction with public calculator UI; one interaction per scenario; no login or API key',
        executedAt: t0, sourceTimestamp: t0,
        valueA: round(out.valueA), valueB: round(out.valueB),
        signedPct: round(signedPct(out.valueA, out.valueB)),
        favoredSide: favored(out.valueA, out.valueB),
        verdict: out.verdict || null,
        grade: out.grade || null,
        notes: 'Live public site output at executedAt; may differ from frozen 2026-12-30 snapshot values. Not a correctness or accuracy claim.'
      });
    } catch (e) {
      results.push({
        ...base(scenario, provider, null, null),
        outputKind: 'unavailable',
        method: 'Native public UI probe attempted; value unavailable and not invented',
        executedAt: t0, sourceTimestamp: t0,
        reason: String(e && e.message || e).slice(0, 300),
        notes: 'No native value invented; frozen reconstructed snapshot read remains available in providerReads.'
      });
    }
  }

  async function ktcNative(scenario) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await page.goto('https://keeptradecut.com/trade-calculator', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(3500);
      await page.evaluate(() => {
        const modal = document.getElementById('ssTCModal');
        if (modal && getComputedStyle(modal).display !== 'none') {
          const dk = modal.querySelector('#startsit-dont-know,#dont-know');
          if (dk) dk.click();
        }
      });
      await page.waitForTimeout(500);
      async function add(sel, name) {
        await page.evaluate(([s, n]) => { window.jQuery(s).val(n).trigger(window.jQuery.Event('keyup', { keyCode: 66, which: 66 })); }, [sel, name]);
        await page.waitForTimeout(650);
        const container = sel === '#team-one-player-select' ? '#eac-container-team-one-player-select' : '#eac-container-team-two-player-select';
        const clicked = await page.evaluate(([c, n]) => {
          const items = [...document.querySelectorAll(c + ' ul li .eac-item')];
          const item = items.find(x => new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(x.textContent || '')) || items[0];
          if (item) { item.click(); return true; }
          return false;
        }, [container, name]);
        if (!clicked) throw new Error('KTC autocomplete match not found for ' + name);
        await page.waitForTimeout(900);
      }
      await add('#team-one-player-select', scenario.sideA[0].name);
      await add('#team-two-player-select', scenario.sideB[0].name);
      const info = await page.evaluate(() => ({
        t1: document.getElementById('team-one-total')?.textContent,
        t2: document.getElementById('team-two-total')?.textContent,
        body: document.body.innerText.replace(/\s+/g, ' '),
        chips: [...document.querySelectorAll('.settings-chip')].map(x => (x.textContent || '').trim()).filter(Boolean),
        leagueSize: document.getElementById('league-size-slider')?.value || null
      }));
      if (!info.t1 || !info.t2) throw new Error('KTC totals missing');
      const verdictMatch = info.body.match(/Favors Team ([12])/);
      const verdict = verdictMatch ? 'Favors Team ' + verdictMatch[1] : (/Even|Fair Trade/i.test(info.body) ? 'Even / Fair' : null);
      return {
        url: 'https://keeptradecut.com/trade-calculator',
        valueA: num(info.t1), valueB: num(info.t2), verdict,
        settings: { format: 'Superflex', tePremium: 'Off', teams: info.leagueSize || '12', valueSource: info.chips.includes('Tradesourced') ? 'Tradesourced' : 'Crowdsourced', observedChips: info.chips }
      };
    } finally { await page.close().catch(() => {}); }
  }

  async function ddNative(scenario) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await page.goto('https://dynasty-daddy.com/trade-calculator', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2500);
      await page.evaluate(() => {
        const pop = document.querySelector('app-wrapped-launch-popup');
        if (pop) pop.remove();
      });
      if (scenario.format === 'oneQB') {
        const qb = page.getByText('1 QB', { exact: true }).first();
        if (await qb.count()) await qb.click({ force: true });
        await page.waitForTimeout(600);
      }
      async function add(idx, name) {
        const inp = page.locator('#mat-input-' + idx);
        await inp.click({ force: true });
        await inp.fill(name);
        await page.waitForTimeout(900);
        const opt = page.locator('mat-option').first();
        if (!(await opt.count())) throw new Error('Dynasty Daddy option not found for ' + name);
        await opt.click({ force: true });
        await page.waitForTimeout(700);
      }
      await add(0, scenario.sideA[0].name);
      await add(1, scenario.sideB[0].name);
      await page.waitForTimeout(1000);
      const info = await page.evaluate(() => ({
        body: document.body.innerText.replace(/\s+/g, ' '),
        selected: [...document.querySelectorAll('.dd-segment-slide-toggle__option--selected')].map(x => x.textContent.trim()),
        verdict: document.querySelector('.trade-fairness-meter__flag-label')?.textContent?.trim() || null
      }));
      const m1 = info.body.match(/Team 1:\s*([\d,]+)/), m2 = info.body.match(/Team 2:\s*([\d,]+)/);
      if (!m1 || !m2) throw new Error('Dynasty Daddy side totals missing');
      return {
        url: 'https://dynasty-daddy.com/trade-calculator',
        valueA: num(m1[1]), valueB: num(m2[1]), verdict: info.verdict,
        settings: { format: info.selected.includes('1 QB') ? '1QB' : 'Superflex', tePremium: 'No TEP', teams: '12 (public calculator default/unlinked)', valueSource: 'Dynasty Daddy public calculator' }
      };
    } finally { await page.close().catch(() => {}); }
  }

  async function raNative(scenario) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      await page.goto('https://rosteraudit.com/trade-calculator/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(2500);
      if (scenario.format === 'oneQB') {
        await page.evaluate(() => {
          const btn = [...document.querySelectorAll('button.ra-toggle-option')].find(x => (x.textContent || '').trim() === '1QB');
          if (btn) btn.click();
        });
        await page.waitForTimeout(500);
      }
      const inputs = page.locator('.ra-tc-search-input');
      async function add(idx, name) {
        await inputs.nth(idx).fill(name);
        await page.waitForTimeout(800);
        const row = page.locator('.ra-player-row').first();
        if (!(await row.count())) throw new Error('Roster Audit row not found for ' + name);
        await row.click();
        await page.waitForTimeout(600);
      }
      await add(0, scenario.sideA[0].name);
      await add(1, scenario.sideB[0].name);
      await page.waitForTimeout(1200);
      const info = await page.evaluate(() => ({
        body: document.body.innerText.replace(/\s+/g, ' '),
        totals: [...document.querySelectorAll('.ra-tc-side-total-num')].map(x => x.textContent.trim()),
        activeToggles: [...document.querySelectorAll('button.ra-toggle-option.active')].map(x => x.textContent.trim()),
        teams: (document.querySelector('.ra-tep-dd-btn')?.textContent || '12').replace(/[^0-9]/g, '') || '12'
      }));
      if (info.totals.length < 2) throw new Error('Roster Audit side totals missing');
      const vmatch = info.body.match(/ROBBERY\s*(.{0,80}?)\s*Share/);
      const verdict = vmatch ? vmatch[1].trim() : null;
      return {
        url: 'https://rosteraudit.com/trade-calculator/',
        valueA: num(info.totals[0]), valueB: num(info.totals[1]), verdict,
        settings: { format: info.activeToggles[0] || (scenario.format === 'oneQB' ? '1QB' : 'SF'), tePremium: info.activeToggles[1] || 'Off', teams: info.teams || '12', startup: info.activeToggles[2] || 'Off', valueSource: 'Roster Audit public calculator (no key/login)' }
      };
    } finally { await page.close().catch(() => {}); }
  }

  for (const scenario of probes) {
    if (scenario.format === 'sf') {
      await collectScenario(scenario, 'ktc', () => ktcNative(scenario));
    } else {
      results.push({
        ...base(scenario, 'ktc', 'https://keeptradecut.com/trade-calculator', null),
        outputKind: 'unavailable',
        method: 'Native public UI probe not executed for 1QB in this low-volume run',
        executedAt: new Date().toISOString(), sourceTimestamp: new Date().toISOString(),
        reason: 'KTC public calculator default is Superflex/no-TEP; 1QB toggle not exercised in this low-volume run. Reconstructed snapshot read remains available.',
        notes: 'No native 1QB KTC value invented. SF native probe covers KTC public UI behavior.'
      });
    }
    await collectScenario(scenario, 'dynastyDaddy', () => ddNative(scenario));
    await collectScenario(scenario, 'rosterAudit', () => raNative(scenario));
  }
  await browser.close();

  const publicLeagueProbes = [];
  async function probe(name, url, parse) {
    const t0 = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'TheVault/1.0 (competitor benchmark; low-volume public read; attribution to providers)' }, signal: AbortSignal.timeout(15000) });
      const text = await res.text();
      let parsedSummary = null;
      try { parsedSummary = parse(text); } catch { parsedSummary = null; }
      publicLeagueProbes.push({ name, url, status: res.status, ok: res.ok, ms: round(Date.now() - t0, 1), bytes: text.length, fetchedAt: new Date().toISOString(), parsedSummary });
    } catch (e) {
      publicLeagueProbes.push({ name, url, status: null, ok: false, ms: round(Date.now() - t0, 1), fetchedAt: new Date().toISOString(), error: String(e.message || e) });
    }
  }
  await probe('Roster Audit public Gold league-history managers', 'https://rosteraudit.com/wp-json/ra/v1/league-history/1313454100225990656/managers', txt => {
    const o = JSON.parse(txt);
    return { leagueGroupId: o.league_group_id || null, managers: Array.isArray(o.managers) ? o.managers.length : null, sampleFields: Array.isArray(o.managers) && o.managers[0] ? Object.keys(o.managers[0]).slice(0, 12) : [] };
  });
  await probe('Roster Audit public Gold league-history seasons', 'https://rosteraudit.com/wp-json/ra/v1/league-history/1313454100225990656/seasons', txt => {
    const o = JSON.parse(txt);
    return { seasons: Array.isArray(o.seasons) ? o.seasons.map(s => ({ season: s.season, leagueName: s.league_name, rosters: s.total_rosters, sleeperLeagueId: s.sleeper_league_id })) : null };
  });

  const out = {
    schema: 'vault50-competitive-native-results-v1',
    kind: 'frozen-native-calculator-and-public-league-probes',
    collectedAt: new Date().toISOString(),
    method: 'Low-volume public browser UI interactions and two keyless public GET probes; no login/API key/bulk access; output frozen for offline reproducible benchmark reads.',
    limitations: [
      'Native public calculator outputs are timestamped at collection and may differ from frozen 2026-12-30 snapshot values; no native value replaces frozen snapshot comparisons.',
      'Probe set is small (two player-only historical trade scenarios; KTC SF only; Dynasty Daddy and Roster Audit SF/1QB no-TEP defaults); no picks, authenticated endpoints, login-league context or full settings matrix.',
      'Agreement between native and reconstructed outputs is a consistency check, not correctness or accuracy.',
      'Roster Audit public managers/seasons endpoints return metadata only; no roster/trade analysis output is returned.'
    ],
    nativeCalculatorResults: results,
    publicLeagueProbes
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  console.log('Native calculator probe: ' + results.filter(r => r.outputKind === 'native-calculator').length + ' native executions, ' + results.filter(r => r.outputKind !== 'native-calculator').length + ' unavailable; public league probes ' + publicLeagueProbes.map(p => p.name + '=' + p.status).join(', ') + '. Wrote docs/audit/vault50/competitive-native-results.json');
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
