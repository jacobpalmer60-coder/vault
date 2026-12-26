#!/usr/bin/env node
'use strict';
/* Read-only Step 4 architecture and static performance probe.
   Usage: node probes/step4-architecture-probe.cjs [repoRoot] [outFile]
   Reads files and git metadata only; never writes to the audited tree. */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), cp = require('child_process'), vm = require('vm');
const ROOT = path.resolve(process.argv[2] || '.audit-tmp/main');
const OUT = process.argv[3] || path.join(__dirname, 'results', 'step4-architecture-main.json');
const R = p => path.join(ROOT, p);
const read = p => fs.readFileSync(R(p), 'utf8');
const git = (...a) => { try { return cp.execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', maxBuffer: 1e8 }).trim(); } catch { return ''; } };
const gz = p => { try { return zlib.gzipSync(fs.readFileSync(R(p))).length; } catch { return 0; } };
const raw = p => { try { return fs.statSync(R(p)).size; } catch { return 0; } };
const lines = p => { try { return read(p).split('\n').length; } catch { return 0; } };
const out = { meta: { root: ROOT, auditedAt: new Date().toISOString(), node: process.version, head: git('rev-parse', 'HEAD') } };

// 1. File and module inventory
const pages = fs.readdirSync(ROOT).filter(f => f.endsWith('.html')).sort();
const jsRoot = fs.readdirSync(ROOT).filter(f => f.endsWith('.js')).sort();
const scriptDir = fs.existsSync(R('scripts')) ? fs.readdirSync(R('scripts')).filter(f => /\.(js|cjs|mjs)$/.test(f)) : [];
const scriptMarket = fs.existsSync(R('scripts/market-history')) ? fs.readdirSync(R('scripts/market-history')).filter(f => /\.(js|cjs|mjs)$/.test(f)) : [];
const workerFiles = [];
(function walk(d) { if (!fs.existsSync(R(d))) return; for (const e of fs.readdirSync(R(d), { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else workerFiles.push(p); } })('worker');
const top = [...pages, ...jsRoot, ...scriptDir.map(f => 'scripts/' + f), ...scriptMarket.map(f => 'scripts/market-history/' + f), ...workerFiles, 'vault.css', 'vault-public-data.js', 'vault-sw.js']
  .filter(f => fs.existsSync(R(f))).map(f => ({ file: f, lines: lines(f), rawBytes: raw(f), gzipBytes: f.endsWith('.css') || f.endsWith('.js') || f.endsWith('.html') || f.endsWith('.mjs') ? gz(f) : null }));
out.inventory = {
  pages: pages.length, rootJsFiles: jsRoot.length, scriptsRoot: scriptDir.length, scriptsMarketHistory: scriptMarket.length, workerFiles: workerFiles.length,
  totalFilesInspected: top.length,
  topByLines: [...top].sort((a, b) => b.lines - a.lines).slice(0, 25),
  oversizedOver1000Lines: top.filter(f => f.lines > 1000).map(f => ({ file: f.file, lines: f.lines, rawBytes: f.rawBytes, gzipBytes: f.gzipBytes })),
  oversizedOver2000Lines: top.filter(f => f.lines > 2000).map(f => f.file)
};

// 2. Page script/payload matrix
const manifest = {};
try { manifest.parsed = JSON.parse(read('package.json')); } catch {}
const pageMatrix = [];
for (const p of pages) {
  const h = read(p);
  const srcs = [...new Set([...h.matchAll(/<script(?:\s+[^>]*)?src=["']([^"']+\.js)(?:\?[^"']*)?["']/g)].map(m => m[1]).filter(s => !/^https?:/.test(s)))];
  const dataRefs = [...new Set([...h.matchAll(/["'](data\/[A-Za-z0-9_./-]+\.(?:json|jsonl|csv|gz|txt))["']/g)].map(m => m[1]))];
  pageMatrix.push({
    page: p, scripts: srcs.length, scriptList: srcs,
    rawJsBytes: srcs.reduce((n, s) => n + raw(s), 0),
    summedGzipJsBytes: srcs.reduce((n, s) => n + gz(s), 0),
    htmlBytes: raw(p), inlineScriptBlocks: (h.match(/<script(?![^>]*\bsrc=)/g) || []).length,
    staticDataRefs: dataRefs
  });
}
out.pageMatrix = pageMatrix;

// 3. Unreferenced files
const allTextCache = new Map();
const txt = p => { if (!allTextCache.has(p)) allTextCache.set(p, read(p)); return allTextCache.get(p); };
const corpus = [...pages.map(txt), ...jsRoot.map(f => txt(f)), ...scriptDir.map(f => txt('scripts/' + f)), ...scriptMarket.map(f => txt('scripts/market-history/' + f)), ...workerFiles.filter(f => /\.(m?js|cjs)$/.test(f)).map(txt)];
out.unreferenced = {
  rootJsNotStaticallyInHtml: jsRoot.filter(f => !pages.some(p => txt(p).includes(f)) && !pages.some(p => txt(p).includes(f.replace(/\.js$/, ''))) && !corpus.some(t => t.includes(f))),
  scriptsNotReferencedInWorkflowsOtherScriptsOrHtml: (() => {
    const wf = fs.existsSync(R('.github/workflows')) ? fs.readdirSync(R('.github/workflows')).map(f => read('.github/workflows/' + f)).join('\n') : '';
    const refs = wf + '\n' + [...pages.map(txt), ...jsRoot.map(f => txt(f)), ...scriptDir.map(f => txt('scripts/' + f)), ...scriptMarket.map(f => txt('scripts/market-history/' + f))].join('\n') + '\n' + read('package.json');
    return scriptDir.filter(s => { const base = s.replace(/\.(c?js|mjs)$/, '').replace(/\.c$/, ''); return !refs.includes(s) && !refs.includes(base); });
  })()
};

// 4. Duplicate definitions / coupling / error handling
const defMap = {};
for (const f of [...jsRoot]) { const s = txt(f); for (const m of s.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm)) (defMap[m[1]] ||= new Set()).add(f); }
const dupFunctions = Object.entries(defMap).filter(([, s]) => s.size > 1).map(([name, s]) => ({ name, files: [...s] }));
const vRefs = {};
for (const f of [...jsRoot, ...scriptDir.map(s => 'scripts/' + s)]) { const s = txt(f); vRefs[f] = (s.match(/\bVault\./g) || []).length; }
out.duplicationAndCoupling = {
  duplicateTopLevelFunctionNamesAcrossRootJs: dupFunctions,
  vaultCoreMethodDefinitionsApprox: (txt('vault-core.js').match(/^  (?:async )?[A-Za-z_$][A-Za-z0-9_$]*\([^)]*\) \{/gm) || []).length,
  vaultReferencesByFileTop: Object.entries(vRefs).sort((a, b) => b[1] - a[1]).slice(0, 20),
  fetchCallCounts: Object.fromEntries(jsRoot.map(f => [f, (txt(f).match(/\bfetch\(/g) || []).length]).filter(([, n]) => n > 0)),
  emptyCatchCounts: Object.fromEntries(jsRoot.map(f => [f, (txt(f).match(/catch\s*(\([^)]*\))?\s*\{\s*\}/g) || []).length]).filter(([, n]) => n > 0)),
  innerHtmlCounts: Object.fromEntries(jsRoot.map(f => [f, (txt(f).match(/\.innerHTML\b/g) || []).length]).filter(([, n]) => n > 0)),
  comment: 'Top-level function duplicates exclude methods and IIFE-internal definitions; method duplication assessed by source ownership and Step 2 register.'
};

// 5. CommonJS require cycles
const graph = {};
const resolveReq = (from, spec) => {
  if (!spec.startsWith('.')) return null;
  let p = path.normalize(path.join(path.dirname(from), spec));
  for (const c of [p, p + '.js', p + '.cjs', p + '/index.js']) if (fs.existsSync(R(c))) return c;
  return null;
};
const nodeFiles = [...scriptDir.map(f => 'scripts/' + f), ...scriptMarket.map(f => 'scripts/market-history/' + f), ...jsRoot, ...workerFiles.filter(f => f.endsWith('.js'))];
for (const f of nodeFiles) {
  if (!fs.existsSync(R(f))) continue;
  const s = txt(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1'); const reqs = [...s.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)].map(m => resolveReq(f, m[1])).filter(Boolean);
  if (reqs.length) graph[f] = [...new Set(reqs)];
}
const cycles = []; const state = {};
const dfs = (n, stack) => { state[n] = 1; stack.push(n); for (const m of (graph[n] || [])) { if (state[m] === 1) cycles.push([...stack.slice(stack.indexOf(m)), m]); else if (!state[m]) dfs(m, stack); } stack.pop(); state[n] = 2; };
Object.keys(graph).forEach(n => { if (!state[n]) dfs(n, []); });
out.requireGraph = { nodes: Object.keys(graph).length, edges: Object.values(graph).reduce((n, a) => n + a.length, 0), cycles, cycleCount: cycles.length };

// 6. Workflows
const wfDir = R('.github/workflows');
const workflows = [];
for (const f of fs.readdirSync(wfDir).filter(f => f.endsWith('.yml')).sort()) {
  const t = fs.readFileSync(path.join(wfDir, f), 'utf8');
  const crons = [...t.matchAll(/cron:\s*["']([^"']+)/g)].map(m => m[1]);
  const triggers = ['push', 'pull_request', 'pull_request_target', 'schedule', 'workflow_dispatch', 'workflow_run', 'release', 'issues'].filter(tr => new RegExp('^  ' + tr + ':', 'm').test(t));
  const topPerms = (t.match(/^permissions:\s*\n((?:  .+\n)+)/m) || [])[1] || '';
  const jobPermBlocks = [...t.matchAll(/^    permissions:\s*\n((?:      .+\n)+)/gm)].map(m => m[1]);
  const writes = [...new Set([...topPerms.matchAll(/(\w[\w-]*):\s*write/g), ...[...jobPermBlocks.join('\n').matchAll(/(\w[\w-]*):\s*write/g)]].map(m => m[1]))];
  const uses = [...t.matchAll(/uses:\s*([^\s#]+)/g)].map(m => m[1]);
  const unpinned = uses.filter(a => !a.startsWith('./') && !/@[0-9a-f]{40}$/.test(a));
  const timeouts = [...t.matchAll(/timeout-minutes:\s*(\d+)/g)].map(m => +m[1]);
  const secrets = [...new Set([...t.matchAll(/secrets\.([A-Z0-9_]+)/g)].map(m => m[1]))];
  const concurrency = t.match(/concurrency:\s*\n\s*group:\s*(.+)\n\s*cancel-in-progress:\s*(\w+)/);
  const cronRunsMonth = crons.reduce((n, c) => { const p = c.split(/\s+/); const minute = p[0], hour = p[1], dom = p[2], mon = p[3], dow = p[4];
    if (minute.startsWith('*/')) return n + 30 * 1440 / (Number(minute.slice(2)) || 1) / (hour.includes('*') ? 1 : 1);
    if (hour.startsWith('*/')) return n + 30 * (24 / (Number(hour.slice(2)) || 1));
    if (hour === '*') return n + 30 * 24;
    if (dow !== '*') return n + 4.345;
    if (dom !== '*') return n + 1;
    return n + 30; }, 0);
  workflows.push({ file: f, name: (t.match(/^name:\s*(.+)$/m) || [])[1], triggers, crons, cronRunsPerMonth: Math.round(cronRunsMonth), topPermissions: topPerms.trim().replace(/\n\s*/g, '; '), writeScopes: writes, timeouts, maxTimeoutMinutes: timeouts.length ? Math.max(...timeouts) : null, concurrencyGroup: concurrency ? concurrency[1].trim() : null, cancelInProgress: concurrency ? concurrency[2] : null, actionUses: uses.length, unpinnedActions: unpinned, secrets });
}
const monthlyWorstMinutes = workflows.reduce((n, w) => n + w.cronRunsPerMonth * (w.maxTimeoutMinutes || 360), 0);
const pushWriteWorkflows = workflows.filter(w => w.writeScopes.length && (w.triggers.includes('push') || w.triggers.includes('pull_request')));
out.workflows = {
  count: workflows.length,
  list: workflows,
  scheduleRunsPerMonthSum: workflows.reduce((n, w) => n + w.cronRunsPerMonth, 0),
  monthlyWorstCaseMinutesIfAllTimeoutsHit: monthlyWorstMinutes,
  workflowsWithWriteScopeAndPushOrPrTrigger: pushWriteWorkflows.map(w => w.file),
  missingTimeoutMinutes: workflows.filter(w => w.maxTimeoutMinutes === null).map(w => w.file),
  unpinnedActionUses: workflows.flatMap(w => w.unpinnedActions.map(a => ({ workflow: w.file, action: a }))),
  secrets: [...new Set(workflows.flatMap(w => w.secrets))]
};

// 7. Node lab benchmark (synthetic; current VM)
const bench = {};
try {
  const { loadVault } = require(R('scripts/lib-market.js'));
  const loadTimes = []; let Vault = null;
  if (global.gc) global.gc(); const heap0 = process.memoryUsage().heapUsed;
  for (let i = 0; i < 5; i++) { const t = process.hrtime.bigint(); Vault = loadVault(); loadTimes.push(Number(process.hrtime.bigint() - t) / 1e6); }
  if (global.gc) global.gc(); const heap1 = process.memoryUsage().heapUsed;
  const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  bench.loadVault = { runs: 5, timesMs: loadTimes.map(x => +x.toFixed(2)), medianMs: +median(loadTimes).toFixed(2), heapDeltaBytes: heap1 - heap0, methodsPresent: typeof Vault?.tradeSideValues === 'function' && typeof Vault?.gradeValue === 'function' };
  const feeds = ['data/ktc-values.json', 'data/grade-values.json', 'data/ktc-trades-oneQB.json', 'data/ktc-trades-sf.json', 'data/market-history/recent-oneQB.json', 'data/market-history/recent-sf.json', 'data/sleeper-players.json', 'data/projections.json', 'data/market-history/peer-baseline.json', 'data/market-history/public-manifest.json', 'data/market-history/player-history.json'];
  const parsed = {}; let parseTotal = 0, rawTotal = 0, gzTotal = 0;
  if (global.gc) global.gc(); const h0 = process.memoryUsage().heapUsed;
  for (const f of feeds) {
    if (!fs.existsSync(R(f))) continue;
    const t = process.hrtime.bigint(); const obj = JSON.parse(read(f)); const ms = Number(process.hrtime.bigint() - t) / 1e6;
    parsed[f] = { parseMs: +ms.toFixed(1), rawBytes: raw(f), gzipBytes: gz(f) };
    parseTotal += ms; rawTotal += raw(f); gzTotal += gz(f);
  }
  if (global.gc) global.gc(); const h1 = process.memoryUsage().heapUsed;
  bench.jsonFeeds = { files: parsed, totalParseMs: +parseTotal.toFixed(1), totalRawBytes: rawTotal, totalGzipBytes: gzTotal, retainedHeapDeltaBytes: h1 - h0 };
  const gv = JSON.parse(read('data/grade-values.json'));
  const keys = Object.keys(gv.formats.oneQB);
  const t0 = process.hrtime.bigint(); let sum = 0;
  for (let i = 0; i < 200000; i++) sum += gv.formats.oneQB[keys[i % keys.length]];
  const lookupMs = Number(process.hrtime.bigint() - t0) / 1e6;
  bench.gradeValueLookup = { iterations: 200000, ms: +lookupMs.toFixed(2), perSecond: Math.round(200000 / (lookupMs / 1000)), checksum: +sum.toFixed(2) };
  const t1 = process.hrtime.bigint(); let bsum = 0;
  for (let i = 0; i < 200000; i++) bsum += Vault.fairnessBucket((i % 100) * 0.8, 0, 0) === 'Fair' ? 1 : 0;
  const bucketMs = Number(process.hrtime.bigint() - t1) / 1e6;
  bench.fairnessBucket = { iterations: 200000, ms: +bucketMs.toFixed(2), perSecond: Math.round(200000 / (bucketMs / 1000)), checksum: bsum };
  bench.units = 'synthetic Node VM lab on this audit VM; not production field data';
} catch (e) { bench.error = String(e && e.stack || e).split('\n').slice(0, 6).join('\n'); }
out.nodeBench = bench;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({
  out: OUT, head: out.meta.head,
  pages: out.inventory.pages, rootJs: out.inventory.rootJsFiles, scripts: out.inventory.scriptsRoot, marketScripts: out.inventory.scriptsMarketHistory, workers: out.inventory.workerFiles,
  oversizedOver2000: out.inventory.oversizedOver2000Lines,
  pageMatrix: out.pageMatrix.map(p => `${p.page}:${p.scripts}s/${Math.round(p.summedGzipJsBytes / 1024)}KBgz`).join(' '),
  unreferenced: out.unreferenced,
  dupFunctions: out.duplicationAndCoupling.duplicateTopLevelFunctionNamesAcrossRootJs.map(d => d.name),
  vaultRefsTop: out.duplicationAndCoupling.vaultReferencesByFileTop.slice(0, 5),
  requireGraph: { nodes: out.requireGraph.nodes, edges: out.requireGraph.edges, cycleCount: out.requireGraph.cycleCount, cycles: out.requireGraph.cycles.slice(0, 3) },
  workflows: { count: out.workflows.count, scheduleRunsPerMonthSum: out.workflows.scheduleRunsPerMonthSum, worstMinutes: out.workflows.monthlyWorstCaseMinutesIfAllTimeoutsHit, missingTimeout: out.workflows.missingTimeoutMinutes, unpinned: out.workflows.unpinnedActionUses.length, secrets: out.workflows.secrets, writePushPr: out.workflows.workflowsWithWriteScopeAndPushOrPrTrigger },
  nodeBench: { loadVault: bench.loadVault, totals: bench.jsonFeeds && { parseMs: bench.jsonFeeds.totalParseMs, rawMB: +(bench.jsonFeeds.totalRawBytes / 1048576).toFixed(2), gzMB: +(bench.jsonFeeds.totalGzipBytes / 1048576).toFixed(2), heapMB: +(bench.jsonFeeds.retainedHeapDeltaBytes / 1048576).toFixed(1) }, lookup: bench.gradeValueLookup, bucket: bench.fairnessBucket, error: bench.error }
}, null, 1));
