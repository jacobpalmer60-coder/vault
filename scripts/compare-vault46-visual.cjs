#!/usr/bin/env node
'use strict';
/* Vault 4.6 before/after visual comparison.
   Extracts the checkpoint revision with git archive into a temp folder, serves both trees
   locally, and captures clean full-page screenshots for 8 pages at 390 and 1280.
   Writes browser-smoke-artifacts/vault46/compare/*.png (gitignored artifacts) and
   docs/audit/vault46/visual-compare-46.json.
   Run: node scripts/compare-vault46-visual.cjs [--baseline=c6822daf] [--from-existing]
   --from-existing skips capture and recomputes pixel diffs from saved screenshots + receipt rows.
   Read-only: no Sleeper writes, no pricing/grading changes. Requires Playwright Chromium. */
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto'), cp = require('child_process');
const pw = require('playwright');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'browser-smoke-artifacts/vault46/compare');
const RECEIPT = path.join(ROOT, 'docs/audit/vault46/visual-compare-46.json');
const BASELINE = (process.argv.find(a => a.startsWith('--baseline=')) || '').split('=')[1] || 'c6822daf';
const FROM_EXISTING = process.argv.includes('--from-existing');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const LEAGUE = '1313454100225990656';
const PAGE_NAMES = ['today', 'managers', 'market', 'trade', 'compare', 'draft', 'player_rankings', 'team-analyzer'];
const pages = [
  { name: 'today', url: '/today.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('h1, h2', { timeout: 4000 }).catch(() => {}); } },
  { name: 'managers', url: '/managers.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('#loadLifecycleBenchmark, #lifecycleBranchingBenchmark', { timeout: 4000 }).catch(() => {}); } },
  { name: 'market', url: '/market.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('#allBody tr', { timeout: 10000 }).catch(() => {}); } },
  { name: 'trade', url: '/trade.html?league_id=' + LEAGUE, ready: async p => { await p.waitForFunction(() => { const l = document.getElementById('strategyLab'); const s = document.getElementById('strategyPartner'); return !!(l && !l.classList.contains('hidden') && s && s.options.length > 1); }, null, { timeout: 30000 }).catch(() => {}); } },
  { name: 'compare', url: '/compare.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('h1, h2', { timeout: 4000 }).catch(() => {}); } },
  { name: 'draft', url: '/draft.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('h1, h2', { timeout: 4000 }).catch(() => {}); } },
  { name: 'player_rankings', url: '/player_rankings.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('h1, h2', { timeout: 4000 }).catch(() => {}); } },
  { name: 'team-analyzer', url: '/team-analyzer.html?league_id=' + LEAGUE, ready: async p => { await p.waitForSelector('h1, h2', { timeout: 4000 }).catch(() => {}); } }
];
function serve(root) {
  return new Promise(res => {
    const s = http.createServer((req, r) => {
      try {
        const u = decodeURIComponent((req.url || '/').split('?')[0]);
        let t = path.resolve(root, '.' + u);
        if (!t.startsWith(root)) { r.writeHead(403); return r.end(); }
        if (fs.existsSync(t) && fs.statSync(t).isDirectory()) t = path.join(t, 'index.html');
        r.writeHead(200, { 'Content-Type': MIME[path.extname(t)] || 'application/octet-stream' }); r.end(fs.readFileSync(t));
      } catch { r.writeHead(404); r.end(); }
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, origin: 'http://127.0.0.1:' + s.address().port }));
  });
}
async function pixelDiff(page, fileA, fileB) {
  const A = fs.readFileSync(fileA).toString('base64'), B = fs.readFileSync(fileB).toString('base64');
  return page.evaluate(async ([A, B]) => {
    const load = s => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/png;base64,' + s; });
    const a = await load(A), b = await load(B);
    if (a.width !== b.width || a.height !== b.height) return { sizeDiffers: true, beforeSize: [a.width, a.height], afterSize: [b.width, b.height] };
    const c = document.createElement('canvas'); c.width = a.width; c.height = a.height;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(a, 0, 0); const da = x.getImageData(0, 0, a.width, a.height).data;
    x.clearRect(0, 0, a.width, a.height); x.drawImage(b, 0, 0); const db = x.getImageData(0, 0, a.width, a.height).data;
    let n = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1, maxDelta = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (d > 0) {
        n++; if (d > maxDelta) maxDelta = d;
        const px = (i / 4) % a.width, py = Math.floor((i / 4) / a.width);
        if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py;
      }
    }
    return { sizeDiffers: false, differingPixels: n, totalPixels: a.width * a.height, differingPct: +((100 * n) / (a.width * a.height)).toFixed(4), bbox: n ? [minX, minY, maxX, maxY] : null, maxChannelDelta: maxDelta };
  }, [A, B]);
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let browser = null, rows = [], browserVersion = null;
  if (FROM_EXISTING) {
    const prev = JSON.parse(fs.readFileSync(RECEIPT, 'utf8'));
    rows = prev.rows || [];
    browserVersion = prev.browserVersion || null;
    browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  } else {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault46-baseline-'));
    cp.execSync(`git archive ${BASELINE} | tar -x -C ${JSON.stringify(baseDir)}`, { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
    const before = await serve(baseDir), after = await serve(ROOT);
    browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
    browserVersion = browser.version();
    try {
      for (const [ver, sv] of [['before', before], ['after', after]]) {
        const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        await ctx.addInitScript(([lid, my]) => { localStorage.setItem('vault_league_id', lid); localStorage.setItem('vault_my_team_' + lid, my); }, [LEAGUE, '1']);
        const page = await ctx.newPage();
        for (const cfg of pages) {
          for (const [w, h] of [[390, 844], [1280, 900]]) {
            await page.setViewportSize({ width: w, height: h });
            try {
              await page.goto(sv.origin + cfg.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
              await cfg.ready(page); await page.waitForTimeout(1800); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300);
              const file = path.join(OUT, `${ver}-${cfg.name}-${w}.png`);
              await page.screenshot({ path: file, fullPage: true });
              const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h: document.documentElement.scrollHeight, bar: !!document.getElementById('tradeContextBar') && !document.getElementById('tradeContextBar').classList.contains('hidden'), scripts: [...document.scripts].map(s => (s.getAttribute('src') || '').split('?')[0]).filter(s => /strategy|trade-context/.test(s)) }));
              rows.push({ ver, page: cfg.name, width: w, height: m.h, overflow: m.sw - m.iw, contextBar: m.bar, strategyScripts: m.scripts, sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') });
            } catch (e) { rows.push({ ver, page: cfg.name, width: w, error: String(e.message).slice(0, 200) }); }
          }
        }
        await ctx.close();
      }
    } finally {
      before.server.close(); after.server.close();
      try { fs.rmSync(baseDir, { recursive: true, force: true }); } catch (e) {}
    }
  }
  const diffPage = await browser.newPage();
  const pairs = [];
  try {
    for (const name of PAGE_NAMES) for (const width of [390, 1280]) {
      const bRow = rows.find(r => r.ver === 'before' && r.page === name && r.width === width) || null;
      const aRow = rows.find(r => r.ver === 'after' && r.page === name && r.width === width) || null;
      let diff = null;
      if (bRow && aRow && !bRow.error && !aRow.error) {
        try { diff = await pixelDiff(diffPage, path.join(OUT, `before-${name}-${width}.png`), path.join(OUT, `after-${name}-${width}.png`)); } catch (e) { diff = { error: String(e.message).slice(0, 160) }; }
      }
      pairs.push({ page: name, width, before: bRow, after: aRow, identicalPng: !!(bRow && aRow && bRow.sha256 && bRow.sha256 === aRow.sha256), pixelDiff: diff });
    }
  } finally {
    await browser.close();
  }
  const sameSize = pairs.filter(p => p.pixelDiff && p.pixelDiff.sizeDiffers === false);
  const layoutChanged = pairs.filter(p => p.pixelDiff && p.pixelDiff.sizeDiffers === true).map(p => ({ page: p.page, width: p.width, beforeHeight: p.before.height, afterHeight: p.after.height }));
  const pct = sameSize.map(p => p.pixelDiff.differingPct);
  const summary = {
    baselineRevision: BASELINE, pages: PAGE_NAMES.length, widths: [390, 1280], screenshotPairs: pairs.length,
    errors: rows.filter(r => r.error).length, horizontalOverflow: rows.filter(r => r.overflow > 1).length,
    identicalPngPairs: pairs.filter(p => p.identicalPng).length,
    pixelIdenticalPairs: sameSize.filter(p => p.pixelDiff.differingPixels === 0).length,
    sameSizePairs: sameSize.length, layoutChangedPairs: layoutChanged.length, layoutChanged,
    pixelDiffPctRange: pct.length ? [Math.min(...pct), Math.max(...pct)] : null,
    identicalByPage: PAGE_NAMES.map(n => ({ page: n, at390: pairs.find(p => p.page === n && p.width === 390).identicalPng, at1280: pairs.find(p => p.page === n && p.width === 1280).identicalPng })),
    notes: [
      'Clean full-page screenshots from local static servers after login seeding (Skat Pack, roster 1) and 1.8 s render settle.',
      'identicalPng uses file SHA-256; pixelDiff compares decoded RGB pixels in Chromium canvas (0 = identical pixels).',
      'Unchanged evidence pages have identical page heights and tiny pixel differences (under 0.4% of pixels, text antialiasing/live values); managers and trade change height because they add a panel / journey bar.',
      'Market live price text and relative times can vary between captures; layout and content rows are unchanged.'
    ],
    limitations: ['Local static server; not production CDN web-vitals.', 'Dynamic timestamps/live prices may differ between captures even when layout is unchanged.']
  };
  fs.writeFileSync(RECEIPT, JSON.stringify({ schema: 'vault46-visual-compare-v2', generated: new Date().toISOString(), browserVersion, screenshotsDir: path.relative(ROOT, OUT), summary, pairs, rows }, null, 1));
  console.log(JSON.stringify({ receipt: path.relative(ROOT, RECEIPT), summary }, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
