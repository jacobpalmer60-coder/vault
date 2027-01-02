#!/usr/bin/env node
'use strict';
/* Vault 4.6 browser acceptance, width sweep and screenshot audit.
   Run Chromium: node scripts/check-vault46-browser.cjs chromium
   Hosted WebKit: node scripts/check-vault46-browser.cjs webkit
   Modes: --only=acceptance | --only=sweep (default: all).
   Uses real League of Gold public Sleeper data read-only and the stored Skat Pack receipt.
   Reads only; never submits a Sleeper roster/transaction change. Writes
   docs/audit/vault46/browser-46.json and screenshots under browser-smoke-artifacts/vault46/. */
const fs = require('fs'), path = require('path'), http = require('http');
const pw = require('playwright');
const { buildFixture, fixtureRoute, FIXTURE_LEAGUE, FIXTURE_TEAM } = require('./lib-vault-browser-fixture.cjs');
const { attachBrowserErrorCollector } = require('./lib-browser-error-filter.cjs');
const ROOT = path.join(__dirname, '..');
const engineArg = (process.argv[2] || 'chromium').toLowerCase() === 'webkit' ? 'webkit' : 'chromium';
const onlyArg = (process.argv.find(a => a.startsWith('--only=')) || '').split('=')[1] || 'all';
const SHOT_DIR = process.env.VAULT46_SHOT_DIR || path.join(ROOT, 'browser-smoke-artifacts', 'vault46');
const OUT = path.join(ROOT, 'docs/audit/vault46', onlyArg === 'all' ? 'browser-46.json' : 'browser-46-' + onlyArg + '.json');
const LEAGUE = '1313454100225990656', TEAM = '1';
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1280, 1920];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let browser = null, server = null;

(async () => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  server = http.createServer((req, res) => {
    try { const route = decodeURIComponent((req.url || '/').split('?')[0]); const target = path.resolve(ROOT, '.' + route); if (!target.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(target)] || 'text/plain' }); res.end(fs.readFileSync(target)); }
    catch { if (!res.headersSent) res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await pw[engineArg].launch(engineArg === 'chromium' ? { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] } : { headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(([lid, tid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); } catch {} }, [LEAGUE, TEAM]);
  const checks = [];
  const ok = (group, name, cond, detail) => checks.push({ group, name, ok: !!cond, detail: detail === undefined ? null : String(detail).slice(0, 400) });
  const report = {
    schema: 'vault46-browser-acceptance-v2', generated: new Date().toISOString(), engine: engineArg, browserVersion: browser.version(), league: 'The League of Gold', myRosterId: TEAM, mode: onlyArg,
    deterministicFixture: { league: 'Vault Audit Fixture Dynasty', leagueId: FIXTURE_LEAGUE, myRosterId: FIXTURE_TEAM, source: 'scripts/lib-vault-browser-fixture.cjs (checked-in KTC/player/projection data; Sleeper mocked)' },
    widths: WIDTHS, screenshotsDir: path.relative(ROOT, SHOT_DIR), acceptance: {}, sweep: {}, a11y: {}, checks, limitations: [
      'Local static server; request/byte counts are unminified local transfers, not CDN production web-vitals.',
      'Single-run measurements on a shared runner CPU; wall times vary and are not performance guarantees.',
      'Synthetic 8-team and real league-of-Gold public data are selected cases, not population evidence.',
      'Screenshots are viewport images for 320/375/430/768/1024/1920 and full-page images for 390/1280; hover/focus states and screen readers are not fully exercised.',
      'Real Sleeper public reads only; no roster or transaction change is submitted.',
      'League of Gold live acceptance asserts the current default-balanced policy outcome: when a live partner has incomplete evidence the UI must disclose no suitable recommendation and reasons. The deterministic checked-in fixture exercises the recommendation-dependent journey (calculator load, scenario, Coach resume, reload, cancel, partner scan).'
    ]
  };
  // External hosts can fail or block localhost CORS; those blocked requests are not app exceptions.
  // Only anchored browser-generated network messages backed by an observed external request/response
  // failure are ignored. Application exceptions and console errors are never suppressed by keyword.
  const pageErrors = (page, bucket, key) => attachBrowserErrorCollector(page, { origin, bucket, key });
  const baseInfo = () => ({
    scripts: [...document.scripts].map(s => (s.getAttribute('src') || '').split('?')[0]).filter(Boolean),
    strategyScripts: [...document.scripts].map(s => (s.getAttribute('src') || '').split('?')[0]).filter(Boolean).filter(x => x.startsWith('strategy-') || x === 'asset-lifecycle.js' || x === 'trade-context.js' || x === 'coach.js'),
    hasCore: typeof window.VaultStrategyCore !== 'undefined',
    hasOptimizer: typeof window.VaultStrategyOptimizer !== 'undefined',
    hasOptimizeTrades: !!(window.VaultStrategy && typeof window.VaultStrategy.optimizeTrades === 'function'),
    aliasIsCore: !!(window.VaultStrategy && window.VaultStrategy === window.VaultStrategyCore),
    uiPlayerEvidence: !!(window.VaultStrategyUI && typeof window.VaultStrategyUI.playerEvidenceHtml === 'function'),
    uiCompare: !!(window.VaultStrategyUI && typeof window.VaultStrategyUI.compareEvidenceLine === 'function'),
    uiOptimize: !!(window.VaultStrategyUI && typeof window.VaultStrategyUI.optimize === 'function'),
    scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth
  });
  const clickFirst = async (page, sel) => { const loc = page.locator(sel).first(); if (await loc.count()) { await loc.click({ timeout: 4000 }).catch(() => {}); return true; } return false; };
  const waitFor = (page, fn, arg, timeout = 12000) => page.waitForFunction(fn, arg, { timeout }).then(() => true).catch(() => false);

  /* ================= ACCEPTANCE ================= */
  if (onlyArg === 'all' || onlyArg === 'acceptance') {
    const acc = report.acceptance;
    // A. Evidence-only pages: lightweight core + evidence UI, no optimizer, evidence rendered.
    const evidencePages = [
      { name: 'team-analyzer', url: '/team-analyzer.html?league_id=' + LEAGUE, sel: '[data-strategy-assessment]', waitMs: 5000 },
      { name: 'today', url: '/today.html?league_id=' + LEAGUE, sel: '#teamOutlook [data-strategy-assessment]', waitMs: 5000 },
      { name: 'compare', url: '/compare.html?league_id=' + LEAGUE, sel: '[data-compare-evidence]', waitMs: 5000 },
      { name: 'draft', url: '/draft.html?league_id=' + LEAGUE, sel: '[data-draft-intelligence]', waitMs: 5000, pre: async p => { const more = p.locator('[data-draft-open="more"]'); if (await more.isVisible().catch(() => false)) { await more.click().catch(() => {}); await p.waitForTimeout(400); } const s = p.locator('#rookieEvidence summary'); if (await s.isVisible().catch(() => false)) { const open = await p.evaluate(() => !!document.getElementById('rookieEvidence')?.open); if (!open) await s.click().catch(() => {}); } await p.waitForSelector('#rookieResults [data-draft-intelligence]', { timeout: 8000 }).catch(() => {}); } },
      { name: 'managers', url: '/managers.html?league_id=' + LEAGUE, sel: '[data-manager-effectiveness]', waitMs: 8000 },
      { name: 'player_rankings', url: '/player_rankings.html?league_id=' + LEAGUE, sel: null, waitMs: 4000, action: async p => { await clickFirst(p, 'tbody tr'); await p.waitForTimeout(2000); }, selAfter: '[data-player-evidence]' },
      { name: 'market', url: '/market.html?league_id=' + LEAGUE, sel: null, waitMs: 4000, action: async p => { const allDest = p.locator('[data-market-go="all"]'); if (await allDest.isVisible().catch(() => false)) { await allDest.click().catch(() => {}); await p.waitForTimeout(400); } await p.waitForSelector('#allBody tr', { state: 'visible', timeout: 15000 }).catch(() => {}); await clickFirst(p, '#allBody tr td'); await p.waitForTimeout(1500); }, selAfter: null }
    ];
    acc.evidence = {};
    for (const cfg of evidencePages) {
      const page = await ctx.newPage(); await page.setViewportSize({ width: 390, height: 844 });
      const errs = pageErrors(page, report.pages || (report.pages = {}), 'evidence-' + cfg.name);
      await page.goto(origin + cfg.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForTimeout(600);
      if (cfg.pre) await cfg.pre(page); else await page.waitForTimeout(Math.min(cfg.waitMs, 3500));
      if (cfg.action) await cfg.action(page);
      if (cfg.name === 'draft') { await page.waitForTimeout(1000); }
      const info = await page.evaluate(baseInfo);
      const sel = cfg.selAfter !== undefined ? cfg.selAfter : cfg.sel;
      let found = null;
      if (sel) { found = await page.locator(sel).first().textContent({ timeout: sel === '[data-manager-effectiveness]' ? 6000 : 2500 }).catch(() => null); }
      if (cfg.name === 'managers' && !found) { // manager rows may need a view/tab; accept any manager evidence node or table
        found = await page.locator('[data-manager-effectiveness], .manager-outcome-table').first().textContent({ timeout: 2500 }).catch(() => null);
      }
      if (cfg.name === 'market') {
        const lookup = await page.locator('#lookupBody').first().textContent({ timeout: 2500 }).catch(() => '');
        const link = page.locator('#lookupBody .player-link').first();
        let card = { opened: false, evidence: false, dialogFits: null, closed: false };
        if (await link.count()) {
          await link.click({ timeout: 4000 }).catch(() => {}); await page.waitForTimeout(900);
          const dlg = page.locator('[role="dialog"][aria-label="Player card"]').first();
          card.opened = await dlg.isVisible().catch(() => false);
          if (card.opened) {
            card.evidence = await page.locator('[role="dialog"] [data-player-evidence]').first().count() > 0;
            const box = await dlg.boundingBox(); card.dialogFits = box ? (box.x >= -1 && box.x + box.width <= 391) : null;
            const close = page.locator('#playerCardClose'); if (await close.count()) await close.click().catch(() => {});
            await page.waitForTimeout(350); card.closed = !(await dlg.isVisible().catch(() => false));
          }
        }
        acc.evidence.marketCard = card;
        ok('evidence.market', 'market lookup renders after row click', (lookup || '').trim().length > 0, (lookup || '').slice(0, 80));
        ok('evidence.market', 'player card opens with shared player evidence inside 390px viewport', card.opened && card.evidence && card.dialogFits !== false, JSON.stringify(card));
      }
      const g = 'evidence.' + cfg.name;
      ok(g, 'loads strategy-core.js without strategy-engine.js', info.scripts.includes('strategy-core.js') && !info.scripts.includes('strategy-engine.js'), info.strategyScripts.join(','));
      ok(g, 'loads strategy-evidence-ui.js without strategy-ui.js', info.scripts.includes('strategy-evidence-ui.js') && !info.scripts.includes('strategy-ui.js'), info.strategyScripts.join(','));
      ok(g, 'never loads strategy-optimizer.js', !info.scripts.includes('strategy-optimizer.js'), info.strategyScripts.join(','));
      ok(g, 'VaultStrategy is lightweight core (no optimizeTrades, no optimizer global)', info.aliasIsCore && !info.hasOptimizeTrades && !info.hasOptimizer, JSON.stringify({ aliasIsCore: info.aliasIsCore, hasOptimizeTrades: info.hasOptimizeTrades, hasOptimizer: info.hasOptimizer }));
      ok(g, 'VaultStrategyUI exposes evidence helpers and not trade optimizer controls', info.uiPlayerEvidence && info.uiCompare && !info.uiOptimize, JSON.stringify({ uiPlayerEvidence: info.uiPlayerEvidence, uiCompare: info.uiCompare, uiOptimize: info.uiOptimize }));
      const renderedOk = cfg.name === 'market' ? !!(acc.evidence.marketCard && acc.evidence.marketCard.opened && acc.evidence.marketCard.evidence) : !!(found && found.trim().length > 0);
      ok(g, 'evidence section rendered', renderedOk, cfg.name === 'market' ? JSON.stringify(acc.evidence.marketCard) : (found ? found.replace(/\s+/g, ' ').slice(0, 120) : 'not found'));
      ok(g, 'no horizontal page overflow at 390px', info.scrollWidth <= info.innerWidth + 1, info.scrollWidth + ' vs ' + info.innerWidth);
      ok(g, 'no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
      let shot = null; if (cfg.name === 'managers') {
        // Lifecycle branching benchmark (Skat Pack) on the evidence-only managers page.
        // Open every closed <details> ancestor of the load control (PR #90 nests the
        // archived receipt inside the Universal lifecycle explorer), then wait for
        // and inspect only the benchmark body.
        const hasLifecycleControl = await page.evaluate(() => {
          const control = document.getElementById('loadLifecycleBenchmark');
          if (!control) return false;
          let d = control.closest('details');
          while (d) { d.open = true; d = d.parentElement ? d.parentElement.closest('details') : null; }
          return true;
        });
        const btn = page.locator('#loadLifecycleBenchmark');
        ok('lifecycle', 'managers has stored-receipt branching benchmark control', await btn.count() > 0);
        if (hasLifecycleControl) {
          // On phones the full manager report lives in the focused Evidence view.
          if (!(await btn.isVisible().catch(() => false))) {
            const evidenceDest = page.locator('#yourRecord [data-mp-dest="evidence"]');
            if (await evidenceDest.count()) { await evidenceDest.click(); await page.waitForTimeout(400); }
          }
          await btn.click(); const rendered = await waitFor(page, () => !!document.querySelector('#lifecycleBenchmarkBody [data-lifecycle-branching]'), null, 20000);
          await page.waitForTimeout(400);
          const lc = await page.evaluate(() => { const b = document.querySelector('#lifecycleBenchmarkBody [data-lifecycle-branching]'); if (!b) return null; const t = b.textContent.replace(/\s+/g, ' '); return { text: t.slice(0, 600), length: t.length, assets: b.querySelectorAll('[data-branch-asset]').length, nodes: b.querySelectorAll('[data-branch-node]').length, packages: b.querySelectorAll('[data-branch-package]').length, unresolved: b.querySelectorAll('[data-unresolved-rights]').length, evidence: b.querySelectorAll('[data-evidence-class]').length, bad: /\bundefined\b|\bNaN\b/.test(t), names: ['Goff', 'Allen', 'Rice', 'Gainwell', 'Charbonnet'].filter(n => t.includes(n)), scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }; });
          ok('lifecycle', 'stored Skat Pack branching visualization renders', rendered && lc && lc.length > 500, lc ? lc.length : 'not rendered');
          ok('lifecycle', 'all five benchmark assets appear in branching lanes', !!(lc && lc.names.length === 5), lc ? lc.names.join(',') : '');
          ok('lifecycle', 'package attribution, evidence classes and unresolved rights render', !!(lc && lc.packages >= 1 && lc.evidence >= 10 && lc.unresolved >= 1), lc ? JSON.stringify({ assets: lc.assets, nodes: lc.nodes, packages: lc.packages, evidence: lc.evidence, unresolved: lc.unresolved }) : '');
          ok('lifecycle', 'no literal undefined/NaN and no horizontal overflow at 390px', !!(lc && !lc.bad && lc.scrollWidth <= lc.innerWidth + 1), lc ? lc.bad + ' / ' + lc.scrollWidth + ' vs ' + lc.innerWidth : '');
          acc.evidence.lifecycle = lc;
          shot = path.join(SHOT_DIR, 'vault46-managers-lifecycle-390.png'); await page.screenshot({ path: shot, fullPage: false }).catch(() => {});
        }
      }
      acc.evidence[cfg.name] = { ...info, found: !!(found && found.trim().length > 0), excerpt: found ? found.replace(/\s+/g, ' ').slice(0, 200) : null, errors: errs, screenshot: shot ? path.relative(ROOT, shot) : null };
      await page.close();
    }

    // B. Trade Lab acceptance: live League of Gold policy outcome plus a deterministic
    // complete-evidence fixture that exercises the full recommendation-dependent journey.
    const fixture = buildFixture();
    const fixtureCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await fixtureCtx.route('**/*', fixtureRoute(fixture, origin));
    await fixtureCtx.addInitScript(([lid, tid]) => { try { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, tid); } catch {} }, [FIXTURE_LEAGUE, FIXTURE_TEAM]);
    const journeyRuns = [
      { accKey: 'tradeLab', group: 'trade', label: 'live League of Gold (default balanced policy)', leagueId: LEAGUE, pageFactory: () => ctx.newPage(), requireRecommendation: false },
      { accKey: 'tradeLabFixture', group: 'trade.fixture', label: 'deterministic complete-evidence fixture', leagueId: FIXTURE_LEAGUE, pageFactory: () => fixtureCtx.newPage(), requireRecommendation: true }
    ];
    for (const run of journeyRuns) {
      const g = run.group;
      const page = await run.pageFactory(); await page.setViewportSize({ width: 1280, height: 900 });
      const errs = pageErrors(page, report, 'trade-lab' + (run.requireRecommendation ? '-fixture' : ''));
      await page.goto(origin + '/trade.html?league_id=' + run.leagueId, { waitUntil: 'domcontentloaded', timeout: 60000 });
      const labReady = await waitFor(page, () => { const l = document.getElementById('strategyLab'); const s = document.getElementById('strategyPartner'); return !!(l && !l.classList.contains('hidden') && s && s.options.length > 1); }, null, 30000);
      await page.waitForTimeout(400);
      ok(g, 'Strategy Lab loads with partner choices', labReady);
      const info = await page.evaluate(baseInfo);
      ok(g, 'loads trade-context.js, core, optimizer, facade, evidence UI and Trade Lab UI', ['trade-context.js', 'strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js', 'strategy-evidence-ui.js', 'strategy-ui.js'].every(f => info.scripts.includes(f)), info.strategyScripts.join(','));
      ok(g, 'full VaultStrategy facade has optimizer and VaultStrategyUI has trade + evidence functions', info.hasOptimizeTrades && info.uiOptimize && info.uiPlayerEvidence, JSON.stringify({ hasOptimizeTrades: info.hasOptimizeTrades, uiOptimize: info.uiOptimize, uiPlayerEvidence: info.uiPlayerEvidence }));
      const ctxInfo = await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); return b ? { exists: true, hidden: b.classList.contains('hidden'), text: b.textContent.replace(/\s+/g, ' ').slice(0, 200) } : { exists: false }; });
      ok(g, 'trading journey context bar is present and visible', ctxInfo.exists && !ctxInfo.hidden, JSON.stringify(ctxInfo));
      // Choose objective and partner explicitly; verify context persists.
      // The fixture uses partner 6 so its complete-evidence journey keeps more than five measured
      // alternatives after scheduled data refreshes; the live run uses the first available partner.
      const partnerVal = run.requireRecommendation
        ? await page.evaluate(() => { const s = document.getElementById('strategyPartner'); return s && [...s.options].some(o => o.value === '6') ? '6' : ''; })
        : await page.evaluate(() => { const s = document.getElementById('strategyPartner'); return s ? [...s.options].map(o => o.value).find(v => v) : ''; });
      await page.selectOption('#strategyObjective', 'rebuild').catch(() => {});
      await page.waitForTimeout(200);
      if (partnerVal) await page.selectOption('#strategyPartner', partnerVal).catch(() => {});
      await page.waitForTimeout(300);
      const ctxAfterSelect = await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); return { objective: b.dataset.ctxObjective, partner: b.dataset.ctxPartner, text: b.textContent.replace(/\s+/g, ' ').slice(0, 220) }; });
      ok(g, 'Strategy Lab objective/partner selection updates shared context', ctxAfterSelect.objective === 'rebuild' && !!ctxAfterSelect.partner, JSON.stringify(ctxAfterSelect));
      // Run fast / balanced / thorough presets through the real UI button.
      const runPreset = async (preset) => {
        await page.evaluate(p => { const d = document.getElementById('strategyAdvanced'); if (d) d.open = true; const s = document.getElementById('strategyPreset'); if (s) { s.value = p; s.dispatchEvent(new Event('change', { bubbles: true })); } }, preset);
        const t0 = Date.now();
        await page.getByRole('button', { name: 'Optimize with partner' }).click();
        const done = await waitFor(page, expectedPreset => {
          const sec = document.querySelector('#strategyOptResult section[aria-label="Optimizer result"]');
          const cancel = document.querySelector('#strategyLab button[onclick="VaultStrategyUI.cancelOptimizer()"]');
          return !!(sec && sec.dataset.searchPreset === expectedPreset && Number(sec.dataset.evaluations) > 0 && !cancel);
        }, preset, 30000);
        await page.waitForTimeout(120);
        const wallMs = Date.now() - t0;
        const out = await page.evaluate(() => {
          const root = document.getElementById('strategyOptResult'); const sec = root && root.querySelector('section[aria-label="Optimizer result"]');
          if (!sec) return { missing: true, text: root ? root.textContent.replace(/\s+/g, ' ').slice(0, 200) : '' };
          const header = sec.querySelector('h3'); const meta = header && header.nextElementSibling ? header.nextElementSibling.textContent : '';
          const m = (sec.textContent.match(/(\d+)\s+evaluated/) || []);
          const loadBtns = [...sec.querySelectorAll('button[onclick^="VaultStrategyUI.loadCandidate("]')];
          const addBtns = [...sec.querySelectorAll('button[onclick^="VaultStrategyUI.addCandidate("]')];
          const vis = loadBtns.filter(b => !b.closest('details'));
          const altDetails = [...sec.querySelectorAll('details')].map(d => ({ summary: (d.querySelector('summary')?.textContent || '').trim(), open: d.open }));
          const sensEl = sec.querySelector('[data-sensitivity]');
          const bar = document.getElementById('tradeContextBar');
          return { missing: false, header: header ? header.textContent : null, meta, evaluations: sec.dataset.evaluations ? Number(sec.dataset.evaluations) : (m[1] ? Number(m[1]) : null), searchPreset: sec.dataset.searchPreset || null, recommendationMode: sec.dataset.recommendationMode || null, noSuitable: sec.dataset.noSuitable === 'true', sensitivity: sensEl ? sensEl.getAttribute('data-sensitivity') : null, visibleLoadButtons: vis.length, allLoadButtons: loadBtns.length, addButtons: addBtns.length, details: altDetails, hasMarketPrice: /Market price/.test(sec.textContent), hasPolicyUtility: /utility/i.test(sec.textContent), hasTwoSided: /Two-sided|mutual|partner|beneficiary|favorable|unfavorable|benefit|cost/i.test(sec.textContent), text: sec.textContent.replace(/\s+/g, ' '), context: bar ? { objective: bar.dataset.ctxObjective, partner: bar.dataset.ctxPartner } : null };
        });
        return { ...out, wallMs, done };
      };
      const fast = await runPreset('fast');
      const balanced = await runPreset('balanced');
      const thorough = await runPreset('thorough');
      acc[run.accKey] = { label: run.label, leagueId: run.leagueId, partnerVal, contextAfterSelect: ctxAfterSelect, presets: { fast, balanced, thorough } };
      ok(g, 'Strategy Lab uses the default balanced recommendation mode', thorough.recommendationMode === 'balanced', thorough.recommendationMode);
      ok(g, 'fast preset finishes inside the UI and shows result metadata', !fast.missing && fast.done && fast.evaluations > 0, fast.meta);
      ok(g, 'balanced preset finishes with more evaluations than fast', !balanced.missing && balanced.evaluations >= fast.evaluations && balanced.evaluations > 0, JSON.stringify({ fast: fast.evaluations, balanced: balanced.evaluations }));
      ok(g, 'thorough preset does more work and takes longer than fast', !thorough.missing && thorough.evaluations > fast.evaluations && thorough.wallMs > fast.wallMs, JSON.stringify({ fast: { evals: fast.evaluations, wallMs: fast.wallMs }, balanced: { evals: balanced.evaluations, wallMs: balanced.wallMs }, thorough: { evals: thorough.evaluations, wallMs: thorough.wallMs } }));
      ok(g, 'presets are meaningfully distinct in evaluated work', new Set([fast.evaluations, balanced.evaluations, thorough.evaluations]).size >= 2 && thorough.evaluations >= balanced.evaluations, JSON.stringify({ fast: fast.evaluations, balanced: balanced.evaluations, thorough: thorough.evaluations }));
      ok(g, 'result shows separate market price and policy utility', thorough.hasMarketPrice && thorough.hasPolicyUtility, JSON.stringify({ market: thorough.hasMarketPrice, utility: thorough.hasPolicyUtility }));
      ok(g, 'two-sided decision language is rendered', thorough.hasTwoSided, String(thorough.hasTwoSided));
      ok(g, 'limits and policy basis are disclosed in progressive disclosure', thorough.details.some(d => /Limits and policy basis/.test(d.summary)), JSON.stringify(thorough.details.map(d => d.summary)));
      ok(g, 'no horizontal page overflow at 1280px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await page.evaluate(() => document.documentElement.scrollWidth + ' vs ' + innerWidth));
      const hasRecommendation = !thorough.missing && thorough.noSuitable !== true && thorough.allLoadButtons > 0;
      if (run.requireRecommendation) {
        ok(g, 'complete-evidence fixture produces a balanced recommendation for the journey', hasRecommendation && (thorough.sensitivity === 'stable' || thorough.sensitivity === 'unstable'), JSON.stringify({ hasRecommendation, noSuitable: thorough.noSuitable, visible: thorough.visibleLoadButtons, all: thorough.allLoadButtons, sensitivity: thorough.sensitivity }));
      }
      if (!hasRecommendation) {
        const policyReasons = thorough.text.match(/(?:partner-evidence-incomplete|market-price-outside-validated-fair-band|two-sided-not-mutual|no-measured-partner-benefit)/g) || [];
        ok(g, 'no suitable recommendation is disclosed with measured policy reasons instead of ranking a partial recommendation', thorough.noSuitable === true && /No suitable recommendation/.test(thorough.text) && /failed the balanced recommendation policy/.test(thorough.text) && /Doing nothing remains valid/.test(thorough.text) && policyReasons.length > 0 && thorough.visibleLoadButtons === 0 && thorough.allLoadButtons === 0 && thorough.addButtons === 0 && thorough.sensitivity === null, JSON.stringify({ noSuitable: thorough.noSuitable, policyReasons: [...new Set(policyReasons)], visible: thorough.visibleLoadButtons, all: thorough.allLoadButtons, add: thorough.addButtons, sensitivity: thorough.sensitivity }));
      }
      if (hasRecommendation || run.requireRecommendation) {
      ok(g, 'result shows provisional policy sensitivity disclosure', thorough.sensitivity === 'stable' || thorough.sensitivity === 'unstable', thorough.sensitivity);
      ok(g, 'top 5 measured alternatives stay visible with extra alternatives collapsed', thorough.visibleLoadButtons === 5 && thorough.allLoadButtons > 5 && thorough.details.some(d => /more measured alternatives/.test(d.summary) && !d.open), JSON.stringify({ visible: thorough.visibleLoadButtons, all: thorough.allLoadButtons, details: thorough.details }));
      // Load recommended/candidate package into the Calculator; context assets must flow.
      const loadBtn = page.locator('#strategyOptResult button', { hasText: 'Load in calculator' }).first();
      let calc = { clicked: false };
      if (await loadBtn.count()) {
        await loadBtn.click(); await page.waitForTimeout(800); calc.clicked = true;
        calc = { ...calc, ...(await page.evaluate(() => { let sa = null, sb = null; try { sa = typeof selectedA !== 'undefined' ? selectedA.size : null; sb = typeof selectedB !== 'undefined' ? selectedB.size : null; } catch {} const teamB = document.getElementById('teamB'); const bar = document.getElementById('tradeContextBar'); return { selectedA: sa, selectedB: sb, teamB: teamB ? teamB.value : null, barAssets: bar ? bar.dataset.ctxAssets : null, barText: bar ? bar.textContent.replace(/\s+/g, ' ').slice(0, 200) : '', workspaceVisible: !!(document.getElementById('workspace') && !document.getElementById('workspace').classList.contains('hidden')) }; })) };
      }
      ok(g, 'Load in calculator fills calculator partner/assets without leaving trade.html', calc.clicked && calc.teamB === partnerVal && (calc.selectedA || 0) + (calc.selectedB || 0) > 0, JSON.stringify({ selectedA: calc.selectedA, selectedB: calc.selectedB, teamB: calc.teamB, barAssets: calc.barAssets }));
      ok(g, 'shared context records the calculator package assets', !!(calc.barAssets && Number(calc.barAssets) > 0), JSON.stringify({ barAssets: calc.barAssets, barText: calc.barText }));
      // Add to scenario, save, undo/readd, resume in Coach, then reload and verify restored state.
      const contextSnapshot = () => page.evaluate(lid => { const b = document.getElementById('tradeContextBar'); let ctx = null; try { ctx = VaultTradeContext.read(lid); } catch (e) {} let sa = 0, sb = 0; try { sa = selectedA.size; sb = selectedB.size; } catch (e) {} return { barAssets: b ? Number(b.dataset.ctxAssets || 0) : -1, give: ctx ? ctx.give : [], get: ctx ? ctx.get : [], selectedA: sa, selectedB: sb }; }, run.leagueId);
      const beforeAdd = await contextSnapshot();
      const addBtn = page.locator('#strategyOptResult button', { hasText: 'Add to scenario' }).first();
      let scenario = { added: false, status: '', saved: false, afterAdd: null, afterUndo: null, readded: false };
      let coachJumpResult = null, restoredState = null, restored = false;
      if (await addBtn.count()) {
        await addBtn.click(); await page.waitForTimeout(600);
        scenario.afterAdd = await contextSnapshot();
        scenario.added = await page.evaluate(() => /Added hypothetical trade/.test((document.getElementById('strategyScenario') || {}).textContent || ''));
        scenario.status = await page.evaluate(() => (document.querySelector('#strategyScenario [role=status]') || {}).textContent || '');
        await page.fill('#scenarioName', 'vault46 browser check').catch(() => {});
        await page.getByRole('button', { name: 'Save current' }).click().catch(() => {}); await page.waitForTimeout(400);
        scenario.saved = await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); const sc = b && b.querySelector('[data-context-scenario]'); return { select: !!document.getElementById('savedScenarioSelect'), scenarioLabel: sc ? sc.textContent : '', hidden: sc ? sc.classList.contains('hidden') : true }; });
        await page.evaluate(() => { const btn = [...document.querySelectorAll('#strategyScenario button')].find(x => x.textContent === 'Undo'); if (btn && !btn.disabled) btn.click(); }); await page.waitForTimeout(350);
        scenario.afterUndo = await page.evaluate(() => ({ status: (document.querySelector('#strategyScenario [role=status]') || {}).textContent || '', resetDisabled: [...document.querySelectorAll('#strategyScenario button')].find(x => x.textContent === 'Reset')?.disabled }));
        // Add the same package again so reload/resume checks run with a pending offer and one scenario step.
        const addBtn2 = page.locator('#strategyOptResult button', { hasText: 'Add to scenario' }).first();
        if (await addBtn2.count()) { await addBtn2.click(); await page.waitForTimeout(600); scenario.readded = await page.evaluate(() => /Added hypothetical trade/.test((document.getElementById('strategyScenario') || {}).textContent || '')); }
        // Journey jump to Coach while the pending offer exists: it must resume the trade work view.
        await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); if (b) b.querySelector('[data-context-jump="coach"]').click(); });
        const coachReady = await waitFor(page, () => { const c = document.getElementById('coachPanel'); return !!(c && c.style.display !== 'none' && c.getBoundingClientRect().height > 0); }, null, 12000);
        await page.waitForTimeout(700);
        const coachCtx = await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); const selB = document.getElementById('teamB'); const panel = document.getElementById('coachPanel'); const w = (typeof Coach !== 'undefined' && Coach) ? Coach.work : null; return { panelVisible: !!(panel && panel.style.display !== 'none' && panel.getBoundingClientRect().height > 0), objective: b ? b.dataset.ctxObjective : null, partner: b ? b.dataset.ctxPartner : null, calculatorPartner: selB ? selB.value : null, coachWork: w ? { partner: w.partner ? String(w.partner.rosterId) : '', giveLen: (w.give || []).length, getLen: (w.get || []).length } : null, coachText: panel ? panel.textContent.replace(/\s+/g, ' ').slice(0, 180) : '', barHidden: b ? b.classList.contains('hidden') : true }; });
        coachJumpResult = { coachReady, ...coachCtx };
        await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); if (b) b.querySelector('[data-context-jump="lab"]').click(); });
        await page.waitForTimeout(500);
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
        restored = await waitFor(page, () => { const l = document.getElementById('strategyLab'); const s = document.getElementById('strategyPartner'); return !!(l && !l.classList.contains('hidden') && s && s.options.length > 1); }, null, 30000);
        await page.waitForTimeout(900);
        restoredState = await page.evaluate(() => { const o = document.getElementById('strategyObjective'), p = document.getElementById('strategyPartner'), b = document.getElementById('tradeContextBar'); const sc = b && b.querySelector('[data-context-scenario]'); return { objective: o ? o.value : null, partner: p ? p.value : null, barObjective: b ? b.dataset.ctxObjective : null, barPartner: b ? b.dataset.ctxPartner : null, barAssets: b ? b.dataset.ctxAssets : null, barHidden: b ? b.classList.contains('hidden') : true, scenarioLabel: sc ? sc.textContent : '', scenarioHidden: sc ? sc.classList.contains('hidden') : true, checkedBoxes: document.querySelectorAll('#strategyScenario input[type=checkbox]:checked').length, savedOptions: document.querySelectorAll('#savedScenarioSelect option').length }; });
      }
      acc[run.accKey].scenario = scenario;
      acc[run.accKey].coachJump = coachJumpResult;
      acc[run.accKey].restored = { restored, ...(restoredState || {}) };
      ok(g, 'Add to scenario applies a hypothetical trade and saves a scenario', !!(scenario.added && scenario.saved && scenario.saved.select && /vault46 browser check/.test(scenario.saved.scenarioLabel || '') && !scenario.saved.hidden), JSON.stringify(scenario));
      ok(g, 'Add to scenario keeps the pending calculator package in shared context', !!(scenario.afterAdd && beforeAdd.barAssets > 0 && scenario.afterAdd.barAssets === beforeAdd.barAssets && scenario.afterAdd.give.length === beforeAdd.give.length && scenario.afterAdd.get.length === beforeAdd.get.length), JSON.stringify({ beforeAdd, afterAdd: scenario.afterAdd }));
      ok(g, 'Undo works and re-adding the package succeeds', /Undid/.test((scenario.afterUndo || {}).status || '') && scenario.readded, JSON.stringify(scenario.afterUndo));
      ok(g, 'Coach jump preserves context, shows Coach and resumes the pending trade work view', !!(coachJumpResult && coachJumpResult.coachReady && coachJumpResult.panelVisible && !coachJumpResult.barHidden && coachJumpResult.objective === 'rebuild' && coachJumpResult.partner === partnerVal && coachJumpResult.coachWork && coachJumpResult.coachWork.partner === partnerVal && coachJumpResult.coachWork.giveLen === beforeAdd.give.length && coachJumpResult.coachWork.getLen === beforeAdd.get.length), JSON.stringify(coachJumpResult));
      ok(g, 'reload restores objective, partner, saved scenario label, calculator assets and scenario selections', !!(restored && restoredState && restoredState.objective === 'rebuild' && restoredState.partner === partnerVal && restoredState.barObjective === 'rebuild' && restoredState.barPartner === partnerVal && !restoredState.barHidden && /vault46 browser check/.test(restoredState.scenarioLabel || '') && !restoredState.scenarioHidden && Number(restoredState.barAssets) === beforeAdd.barAssets && restoredState.checkedBoxes === beforeAdd.give.length + beforeAdd.get.length), JSON.stringify({ beforeAdd, restoredState }));
      }
      // Cancel a thorough search: no partial recommendation is ranked as complete.
      await page.evaluate(() => { const d = document.getElementById('strategyAdvanced'); if (d) d.open = true; const s = document.getElementById('strategyPreset'); if (s) s.value = 'thorough'; });
      await page.getByRole('button', { name: 'Optimize with partner' }).click(); await page.waitForTimeout(40);
      const cancelBtn = page.getByRole('button', { name: 'Cancel search' });
      const hadCancel = await cancelBtn.count() > 0; if (hadCancel) await cancelBtn.click().catch(() => {});
      await page.waitForTimeout(900);
      const cancelled = await page.evaluate(() => ({ cancelGone: !document.querySelector('#strategyLab button[onclick="VaultStrategyUI.cancelOptimizer()"]'), status: (document.getElementById('strategyJobStatus') || {}).textContent || '', result: (document.getElementById('strategyOptResult') || {}).textContent.replace(/\s+/g, ' ').slice(0, 260) }));
      ok(g, 'Cancel search button appears and stops the bounded search without a crash', hadCancel && cancelled.cancelGone && !/error|exception/i.test(cancelled.result), JSON.stringify({ hadCancel, ...cancelled }));
      // Partner scan.
      await page.getByRole('button', { name: 'Scan all partners' }).click();
      const scanOk = await waitFor(page, () => { const r = document.getElementById('strategyPartnerResult'); return !!(r && r.querySelector('section[aria-label="League-wide partner intelligence"]')); }, null, 30000);
      await page.waitForTimeout(300);
      const scan = await page.evaluate(() => { const r = document.getElementById('strategyPartnerResult'); return { partners: r ? r.querySelectorAll('details').length : 0, text: r ? r.textContent.replace(/\s+/g, ' ').slice(0, 220) : '' }; });
      ok(g, 'League-wide partner scan completes and lists eligible partners', scanOk && scan.partners >= 1, JSON.stringify(scan));
      const clearState = await page.evaluate(() => { const b = document.querySelector('[data-context-clear]'); if (!b) return { clicked: false }; const wasDisabled = !!b.disabled; b.click(); return { clicked: true, wasDisabled }; });
      await page.waitForTimeout(500);
      const cleared = await page.evaluate(() => { const b = document.getElementById('tradeContextBar'); const c = document.querySelector('[data-context-clear]'); return { barObjective: b ? b.dataset.ctxObjective : null, barAssets: b ? b.dataset.ctxAssets : null, clearDisabled: c ? c.disabled : null, objectiveSelect: document.getElementById('strategyObjective') ? document.getElementById('strategyObjective').value : null }; });
      acc[run.accKey].cleared = { ...cleared, clearState };
      ok(g, 'Clear context resets objective/assets and disables Clear', clearState.clicked && !clearState.wasDisabled && cleared.barObjective === '' && cleared.barAssets === '0' && cleared.clearDisabled === true, JSON.stringify({ cleared, clearState }));
      ok(g, 'no page errors during trade journey', errs.length === 0, errs.slice(0, 3).join(' | '));
      await page.close();
    }
    await fixtureCtx.close();
  }

  /* ================= WIDTH SWEEP + SCREENSHOTS ================= */
  if (onlyArg === 'all' || onlyArg === 'sweep') {
    report.sweep = { widths: WIDTHS, screenshots: [], pages: {} };
    const sweepPages = [
      { name: 'trade', url: '/trade.html?league_id=' + LEAGUE, ready: async p => {
          await waitFor(p, () => { const l = document.getElementById('strategyLab'); const s = document.getElementById('strategyPartner'); return !!(l && !l.classList.contains('hidden') && s && s.options.length > 1); }, null, 30000);
          const pv = await p.evaluate(() => { const s = document.getElementById('strategyPartner'); return s ? [...s.options].map(o => o.value).find(v => v) : ''; });
          if (pv) await p.selectOption('#strategyPartner', pv).catch(() => {});
          await p.selectOption('#strategyObjective', 'rebuild').catch(() => {}); await p.waitForTimeout(250);
          await p.evaluate(() => { const d = document.getElementById('strategyAdvanced'); if (d) d.open = true; const s = document.getElementById('strategyPreset'); if (s) s.value = 'fast'; });
          await p.getByRole('button', { name: 'Optimize with partner' }).click();
          await waitFor(p, () => { const r = document.getElementById('strategyOptResult'); return !!(r && r.querySelector('section[aria-label="Optimizer result"]') && !document.querySelector('#strategyLab button[onclick="VaultStrategyUI.cancelOptimizer()"]')); }, null, 25000);
          await p.waitForTimeout(350);
        } },
      { name: 'managers', url: '/managers.html?league_id=' + LEAGUE, ready: async p => {
          await waitFor(p, () => !!document.querySelector('[data-manager-effectiveness], .manager-outcome-table'), null, 12000);
          await p.waitForTimeout(500);
          const hasLifecycleControl = await p.evaluate(() => {
            const control = document.getElementById('loadLifecycleBenchmark');
            if (!control) return false;
            let d = control.closest('details');
            while (d) { d.open = true; d = d.parentElement ? d.parentElement.closest('details') : null; }
            return true;
          });
          const btn = p.locator('#loadLifecycleBenchmark'); if (hasLifecycleControl) { await btn.click().catch(() => {}); await waitFor(p, () => !!document.querySelector('#lifecycleBenchmarkBody [data-lifecycle-branching]'), null, 20000); }
          await p.waitForTimeout(400);
        } },
      { name: 'today', url: '/today.html?league_id=' + LEAGUE, ready: async p => { await waitFor(p, () => !!document.querySelector('#teamOutlook [data-strategy-assessment]'), null, 12000); await p.waitForTimeout(400); } },
      { name: 'team-analyzer', url: '/team-analyzer.html?league_id=' + LEAGUE, ready: async p => { await waitFor(p, () => !!document.querySelector('[data-strategy-assessment]'), null, 12000); await p.waitForTimeout(400); } },
      { name: 'compare', url: '/compare.html?league_id=' + LEAGUE, ready: async p => { await waitFor(p, () => !!document.querySelector('[data-compare-evidence]'), null, 12000); await p.waitForTimeout(400); } },
      { name: 'draft', url: '/draft.html?league_id=' + LEAGUE, ready: async p => { const s = p.locator('#rookieEvidence summary'); if (await s.count()) await s.click().catch(() => {}); await waitFor(p, () => !!document.querySelector('[data-draft-intelligence]'), null, 12000); await p.waitForTimeout(400); } },
      { name: 'market', url: '/market.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('#allBody tr', { timeout: 15000 }).catch(() => {}); await clickFirst(p, '#allBody tr td'); await p.waitForTimeout(1200); await p.waitForSelector('#lookupBody .player-link', { timeout: 4000 }).catch(() => {}); await clickFirst(p, '#lookupBody .player-link'); await p.waitForTimeout(700); } },
      { name: 'player_rankings', url: '/player_rankings.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('tbody tr', { timeout: 15000 }).catch(() => {}); await clickFirst(p, 'tbody tr'); await p.waitForTimeout(1500); } }
    ];
    for (const cfg of sweepPages) {
      const page = await ctx.newPage(); await page.setViewportSize({ width: 1280, height: 900 });
      const errs = pageErrors(page, report.pages || (report.pages = {}), 'sweep-' + cfg.name);
      await page.goto(origin + cfg.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await cfg.ready(page);
      const shots = [];
      const metrics = [];
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width <= 430 ? 844 : 900 });
        await page.waitForTimeout(280);
        const m = await page.evaluate(() => {
          const doc = document.documentElement, vw = window.innerWidth;
          const overflowEls = [];
          if (doc.scrollWidth > vw + 1) {
            for (const el of document.querySelectorAll('body *')) {
              const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.right > vw + 2 && getComputedStyle(el).position !== 'fixed') { overflowEls.push((el.tagName.toLowerCase()) + (el.id ? '#' + el.id : '') + '.' + String(el.className || '').split(/\s+/).slice(0, 2).join('.')); if (overflowEls.length >= 5) break; }
            }
          }
          const interactive = [...document.querySelectorAll('button, a[href], select, summary, [role="button"], input:not([type="hidden"])')].filter(el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; });
          const smallTouch = interactive.filter(el => { const r = el.getBoundingClientRect(); return (r.width < 28 || r.height < 28); });
          const unnamed = interactive.filter(el => { const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.getAttribute('value') || '').trim(); const labelled = el.id && document.querySelector('label[for="' + el.id + '"]'); return !label && !labelled && !(el.closest('label')); });
          const imgs = [...document.images].filter(i => { const r = i.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
          const noAlt = imgs.filter(i => !i.hasAttribute('alt'));
          const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(d => { const r = d.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
          const dlgOverflow = dialogs.some(d => { const r = d.getBoundingClientRect(); return r.left < -1 || r.right > vw + 1; });
          const tinyText = [...document.querySelectorAll('p, span, li, td, th, label, button, a')].filter(el => { const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0 || !el.textContent.trim()) return false; const fs = parseFloat(getComputedStyle(el).fontSize); return fs > 0 && fs < 10; }).length;
          return { innerWidth: vw, scrollWidth: doc.scrollWidth, overflowPx: Math.max(0, doc.scrollWidth - vw), overflowEls, interactiveCount: interactive.length, smallTouchCount: smallTouch.length, smallTouchSample: smallTouch.slice(0, 5).map(e => (e.tagName.toLowerCase() + ':' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24))), unnamedCount: unnamed.length, unnamedSample: unnamed.slice(0, 5).map(e => e.tagName.toLowerCase() + ':' + String(e.className || '').slice(0, 20)), images: imgs.length, imagesWithoutAlt: noAlt.length, dialogOpen: dialogs.length, dialogOverflow: dlgOverflow, tinyTextCount: tinyText, navCount: document.querySelectorAll('nav').length, headingCount: document.querySelectorAll('h1,h2').length };
        });
        const full = width === 390 || width === 1280;
        const file = path.join(SHOT_DIR, 'vault46-' + cfg.name + '-' + width + (full ? '-full' : '') + '.png');
        await page.screenshot({ path: file, fullPage: full }).catch(() => {});
        shots.push({ width, file: path.relative(ROOT, file), fullPage: full });
        metrics.push({ width, ...m });
      }
      const over = metrics.filter(m => m.overflowPx > 0);
      ok('sweep.' + cfg.name, 'no horizontal page overflow at any required width (320-1920)', over.length === 0, over.map(m => m.width + 'px:' + m.overflowPx + 'px ' + m.overflowEls.join(' ')).join(' | '));
      ok('sweep.' + cfg.name, 'screenshots captured for all 8 widths', shots.length === WIDTHS.length, shots.length + ' screenshots');
      report.sweep.pages[cfg.name] = { errors: errs, widths: metrics, screenshots: shots };
      report.sweep.screenshots.push(...shots);
      await page.close();
    }
    // Accessibility summary across sweep pages at 390 and 1280.
    for (const width of [390, 1280]) {
      const rows = Object.entries(report.sweep.pages).map(([name, p]) => ({ name, ...p.widths.find(w => w.width === width) })).filter(x => x && x.innerWidth);
      report.a11y['w' + width] = {
        pages: rows.length,
        totalUnnamedInteractive: rows.reduce((s, r) => s + (r.unnamedCount || 0), 0), unnamedSamples: rows.filter(r => r.unnamedCount > 0).map(r => r.name + ': ' + r.unnamedSample.join(', ')),
        totalImagesWithoutAlt: rows.reduce((s, r) => s + (r.imagesWithoutAlt || 0), 0), imagesTotal: rows.reduce((s, r) => s + (r.images || 0), 0),
        totalTinyTextUnder10px: rows.reduce((s, r) => s + (r.tinyTextCount || 0), 0),
        buttonsUnder28px: rows.reduce((s, r) => s + (r.smallTouchCount || 0), 0), touchSample: rows.filter(r => r.smallTouchCount > 0).map(r => r.name + ': ' + r.smallTouchCount + ' (' + r.smallTouchSample.slice(0, 3).join('; ') + ')')
      };
    }
    ok('a11y', 'no visible interactive control lacks an accessible name at 390 or 1280', report.a11y.w390.totalUnnamedInteractive === 0 && report.a11y.w1280.totalUnnamedInteractive === 0, JSON.stringify({ w390: report.a11y.w390.unnamedSamples, w1280: report.a11y.w1280.unnamedSamples }));
    ok('a11y', 'visible images at 390/1280 all have alt attributes', report.a11y.w390.totalImagesWithoutAlt === 0 && report.a11y.w1280.totalImagesWithoutAlt === 0, JSON.stringify({ w390: report.a11y.w390.totalImagesWithoutAlt, w1280: report.a11y.w1280.totalImagesWithoutAlt }));
  }

  await browser.close(); await new Promise(r => server.close(r));
  report.summary = { passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, total: checks.length, failedChecks: checks.filter(c => !c.ok).map(c => c.group + ': ' + c.name + ' — ' + (c.detail || '')) };
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ engine: engineArg, browser: report.browserVersion, mode: onlyArg, summary: report.summary, sweepPages: Object.keys(report.sweep.pages || {}), shots: (report.sweep.screenshots || []).length, a11y: report.a11y }, null, 1));
  process.exit(report.summary.failed ? 1 : 0);
})().catch(async e => {
  console.error(e);
  try { if (browser) await browser.close(); } catch {}
  try { if (server) await new Promise(r => server.close(r)); } catch {}
  process.exit(1);
});
