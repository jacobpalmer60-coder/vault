#!/usr/bin/env node
'use strict';
/* Vault 5.0 representative workload benchmark (local synthetic lab, not field data).
   Measures shared core load, arithmetic throughput, public feed parse, static page
   script payload, optimizer fixture runtime/evaluations and duplicate fetch sites.
   Run: node scripts/benchmark-vault50-performance.cjs [--out path] */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { performance } = require('node:perf_hooks');
const ROOT = path.join(__dirname, '..');
const { loadVault } = require('./lib-market.js');
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 && process.argv[outArg + 1] ? path.resolve(process.argv[outArg + 1]) : path.join(ROOT, 'docs/audit/vault50/performance-v50.json');
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const read = rel => fs.readFileSync(path.join(ROOT, rel));

function timing(fn, runs = 5) {
  fn();
  const times = [];
  for (let i = 0; i < runs; i++) { const t = performance.now(); fn(); times.push(performance.now() - t); }
  return { runs, medianMs: round(median(times)), minMs: round(Math.min(...times)), maxMs: round(Math.max(...times)) };
}
function heapNow() {
  if (typeof global.gc === 'function') global.gc();
  return process.memoryUsage().heapUsed;
}

const report = {
  schema: 'vault50-performance-baseline-v1',
  kind: 'local synthetic Node lab measurement',
  generatedAt: new Date().toISOString(),
  node: process.version,
  platform: process.platform,
  note: 'Synthetic/local measurements only. Not transferable to production field performance (LCP/INP/CLS, CDN, devices). Rerun this script after refactors for equivalent before/after workloads.'
};

/* 1. Shared core VM load + retained heap. */
{
  const load = timing(() => loadVault(), 7);
  const before = heapNow();
  const V = loadVault();
  const after = heapNow();
  report.coreLoad = { ...load, retainedHeapDeltaMiB: round(Math.max(0, after - before) / 1048576, 2), scope: 'scripts/lib-market.js loadVault() in a fresh Node VM context' };

  /* 2. Pure arithmetic throughput. */
  const bucketRuns = [];
  for (let r = 0; r < 3; r++) {
    const t = performance.now(); let sum = 0;
    for (let i = 0; i < 200000; i++) sum += V.fairnessBucket(i % 100, 0, 0) === 'Unfair' ? 1 : 0;
    bucketRuns.push(200000 / ((performance.now() - t) / 1000));
  }
  const gradeRuns = [];
  const asset = { type: 'player', id: '4046', name: 'Test Player', pos: 'WR', value: 5000 };
  for (let r = 0; r < 3; r++) {
    const t = performance.now(); let sum = 0;
    const emptyGradeTable = new Map();
    for (let i = 0; i < 200000; i++) sum += V.gradeValue(asset, emptyGradeTable);
    gradeRuns.push(200000 / ((performance.now() - t) / 1000));
  }
  report.arithmetic = {
    fairnessBucket: { iterations: 200000, medianOpsPerSecond: Math.round(median(bucketRuns)) },
    gradeValueEmptyTable: { iterations: 200000, medianOpsPerSecond: Math.round(median(gradeRuns)) }
  };
}

/* 3. Core public feeds: raw/gzip size and parse time. */
{
  const feeds = [
    'data/market-history/recent-oneQB.json', 'data/market-history/recent-sf.json', 'data/sleeper-players.json',
    'data/ktc-trades-sf.json', 'data/projections.json', 'data/player-history.json', 'data/ktc-trades-oneQB.json',
    'data/ktc-values.json', 'data/grade-values.json', 'data/market-history/peer-baseline.json', 'data/weekly/2026.json'
  ];
  const files = [];
  let totalRaw = 0, totalGzip = 0, totalParse = 0;
  for (const rel of feeds) {
    if (!fs.existsSync(path.join(ROOT, rel))) { files.push({ file: rel, missing: true }); continue; }
    const buf = read(rel);
    const gz = zlib.gzipSync(buf, { level: 9 });
    const parse = timing(() => JSON.parse(buf.toString('utf8')), 3);
    files.push({ file: rel, rawBytes: buf.length, gzipBytes: gz.length, parseMedianMs: parse.medianMs });
    totalRaw += buf.length; totalGzip += gz.length; totalParse += parse.medianMs;
  }
  const t = performance.now();
  for (const rel of feeds) if (fs.existsSync(path.join(ROOT, rel))) JSON.parse(read(rel).toString('utf8'));
  report.coreFeeds = { files: files.length, totalRawBytes: totalRaw, totalGzipBytes: totalGzip, sumOfMedianParseMs: round(totalParse), sequentialParseMs: round(performance.now() - t), entries: files };
}

/* 4. Static page script payload. */
{
  const pages = ['index.html', 'trade.html', 'team-analyzer.html', 'managers.html', 'trade_grades.html', 'today.html', 'market.html', 'draft.html', 'transition.html', 'status.html', 'compare.html', 'player_rankings.html', 'trade_lab.html', 'trade_database.html'];
  const gzipCache = new Map();
  const gzipOf = rel => {
    if (!gzipCache.has(rel)) { const p = path.join(ROOT, rel); gzipCache.set(rel, fs.existsSync(p) ? zlib.gzipSync(fs.readFileSync(p), { level: 9 }).length : 0); }
    return gzipCache.get(rel);
  };
  const matrix = [];
  for (const page of pages) {
    const p = path.join(ROOT, page);
    if (!fs.existsSync(p)) continue;
    const html = fs.readFileSync(p, 'utf8');
    const srcs = [...html.matchAll(/<script(?=[^>]*\bsrc=)[^>]*\bsrc=["']([^"']+)["']/gi)]
      .map(m => m[1].split('?')[0].split('#')[0])
      .filter(s => !/^(?:https?:)?\/\//i.test(s) && !s.startsWith('data:'));
    let raw = 0, gz = 0; const top = [];
    for (const src of srcs) {
      const rel = src.replace(/^\.?\//, '');
      const fp = path.join(ROOT, rel);
      if (!fs.existsSync(fp)) continue;
      const rawBytes = fs.statSync(fp).size, gzipBytes = gzipOf(rel);
      raw += rawBytes; gz += gzipBytes; top.push({ script: rel, rawBytes, gzipBytes });
    }
    top.sort((a, b) => b.gzipBytes - a.gzipBytes);
    matrix.push({ page, scriptCount: srcs.length, rawBytes: raw, gzipBytes: gz, largest: top.slice(0, 3) });
  }
  report.pagePayload = { note: 'Sum of per-file gzip bytes as separate script requests; no HTTP headers or data JSON. Local unminified sources.', pages: matrix };
  report.moduleSizes = ['vault-core.js', 'vault-nav.js', 'strategy-core.js', 'strategy-optimizer.js', 'dynasty-intelligence.js', 'asset-lifecycle.js', 'coach.js', 'trade-outcomes.js', 'roster-plan.js'].filter(f => fs.existsSync(path.join(ROOT, f))).map(rel => {
    const b = read(rel); return { file: rel, rawBytes: b.length, gzipBytes: gzipOf(rel) };
  }).sort((a, b) => b.gzipBytes - a.gzipBytes);
}

/* 5. Optimizer fixture (small bounded search; deterministic options). */
{
  try {
    const C = require(path.join(ROOT, 'vault-contracts.js'));
    const DI = require(path.join(ROOT, 'dynasty-intelligence.js'));
    const makeStrategy = require(path.join(ROOT, 'strategy-engine.js'));
    const V = loadVault();
    const S = makeStrategy(V, C, { DynastyIntelligence: DI });
    const slots = ['QB', 'RB', 'WR', 'TE', 'FLEX'];
    let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const P = (id, name, pos, ppg, value, age = 26) => ({ id, name, pos, age, ppg, value, projected: true });
    const teams = [];
    for (let t = 1; t <= 8; t++) {
      const plist = [];
      for (const pos of ['QB', 'RB', 'WR', 'TE']) {
        const n = pos === 'QB' ? 2 : pos === 'RB' ? 3 : pos === 'WR' ? 4 : 2;
        for (let i = 0; i < n; i++) plist.push(P(`b-${t}-${pos}-${i}`, `T${t} ${pos}${i}`, pos, round(5 + rnd() * 18, 2), Math.round(400 + rnd() * 6500), 21 + Math.floor(rnd() * 12)));
      }
      teams.push({ rosterId: t, teamName: `Franchise ${t}`, ownerId: `u${t}`, season: 2026, strategySeason: 2026, record: { wins: 4 + (t % 5), losses: 12 - ((4 + (t % 5))), ties: 0, fpts: 1250 + t * 31, fptsAgainst: 1450 - t * 11 }, plist, picks: [{ season: 2027, round: 1, original: t, value: 2500 + t * 53, ktcRound: 1, ktcTier: 'mid' }, { season: 2028, round: 1, original: t, value: 2200, ktcRound: 1, ktcTier: 'mid' }] });
    }
    const opts = { teams, slots, league: { league_id: 'perf-fixture-8x8', season: 2026, roster_positions: slots.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, bonus_rec_te: 0 } }, myRosterId: 1, partnerRosterId: 2, objective: 'contend', recommendationMode: 'max-benefit', objectivePolicy: 'vault46-provisional', options: { maxPerSide: 2, maxPackageSize: 2, weekly: false, maxEvaluations: 120, deadlineMs: 250 } };
    let last = null;
    const run = () => { last = S.optimizeTrades(opts); };
    run();
    const before = heapNow();
    const t = performance.now(); for (let i = 0; i < 3; i++) run(); const elapsed = (performance.now() - t) / 3;
    const after = heapNow();
    report.optimizerFixture = {
      fixture: '8 teams x 11 players + 2 picks, 5 slots, 120 max evaluations / 250 ms deadline, legacy linear policy pinned for 4.6 comparability',
      runs: 3, medianRuntimeMs: round(elapsed),
      evaluations: last?.search?.evaluations ?? last?.alternatives?.[0]?.search?.evaluations ?? null,
      alternatives: Array.isArray(last?.alternatives) ? last.alternatives.length : null,
      recommendationAction: last?.recommendation?.action ?? null,
      globalOptimalityClaimed: last?.search?.globalOptimalityClaimed ?? null,
      retainedHeapDeltaMiB: round(Math.max(0, after - before) / 1048576, 2)
    };
  } catch (err) {
    report.optimizerFixture = { error: String(err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : err) };
  }
}

/* 6. Static fetch/cache implementation inventory. */
{
  const files = fs.readdirSync(ROOT).filter(f => f.endsWith('.js') && fs.statSync(path.join(ROOT, f)).isFile()).sort();
  const perFile = [];
  let direct = 0, sleeperJson = 0, publicDataResponse = 0, cacheOpen = 0;
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const fetchCalls = (s.match(/\bfetch\s*\(/g) || []).length;
    const sjson = (s.match(/Vault\.sleeperJson\s*\(/g) || []).length;
    const pdr = (s.match(/Vault\.publicDataResponse\s*\(/g) || []).length;
    const co = (s.match(/caches\.open\s*\(/g) || []).length;
    if (fetchCalls || sjson || pdr || co) perFile.push({ file: f, directFetchCalls: fetchCalls, sleeperJsonCalls: sjson, publicDataResponseCalls: pdr, cacheOpenCalls: co });
    direct += fetchCalls; sleeperJson += sjson; publicDataResponse += pdr; cacheOpen += co;
  }
  perFile.sort((a, b) => b.directFetchCalls - a.directFetchCalls || a.file.localeCompare(b.file));
  report.networkInventory = { rootJsFilesScanned: files.length, directFetchCalls: direct, sleeperJsonCalls: sleeperJson, publicDataResponseCalls: publicDataResponse, cacheOpenCalls: cacheOpen, filesWithDirectFetch: perFile.filter(x => x.directFetchCalls > 0).length, perFile };
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  out: path.relative(ROOT, OUT),
  coreLoadMs: report.coreLoad.medianMs,
  coreRetainedMiB: report.coreLoad.retainedHeapDeltaMiB,
  feedsRawBytes: report.coreFeeds.totalRawBytes,
  feedsGzipBytes: report.coreFeeds.totalGzipBytes,
  feedsParseMs: report.coreFeeds.sequentialParseMs,
  tradePageScripts: report.pagePayload.pages.find(p => p.page === 'trade.html')?.scriptCount,
  tradePageGzipBytes: report.pagePayload.pages.find(p => p.page === 'trade.html')?.gzipBytes,
  optimizerMs: report.optimizerFixture?.medianRuntimeMs,
  optimizerEvals: report.optimizerFixture?.evaluations,
  directFetchCalls: report.networkInventory.directFetchCalls,
  filesWithDirectFetch: report.networkInventory.filesWithDirectFetch
}, null, 2));
