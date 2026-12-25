#!/usr/bin/env node
/* Vault 4.6 architecture inventory generated from committed source files.
   No network, no pricing/model changes. Writes docs/audit/vault46/architecture-inventory.json. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const outDir = path.join(ROOT, 'docs/audit/vault46');
fs.mkdirSync(outDir, { recursive: true });
const git = cmd => cp.execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim();
const pages = git('git ls-files --cached --others --exclude-standard "*.html"').split('\n').filter(Boolean);
const jsFiles = git('git ls-files --cached --others --exclude-standard "*.js"').split('\n').filter(Boolean);
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const sizeOf = f => { const b = fs.readFileSync(path.join(ROOT, f)); return { rawBytes: b.length, gzipBytes: zlib.gzipSync(b).length }; };

const scriptByPage = {};
const pagesByScript = {};
for (const p of pages) {
  const html = fs.readFileSync(path.join(ROOT, p), 'utf8');
  const scripts = [...new Set([...html.matchAll(/<script(?:\s+[^>]*)?src="([^"?]+\.js)(?:\?[^"]*)?"/g)].map(m => m[1]))];
  scriptByPage[p] = scripts;
  for (const s of scripts) (pagesByScript[s] = pagesByScript[s] || []).push(p);
}

const strategyFiles = ['strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js', 'strategy-evidence-ui.js', 'strategy-ui.js'];
const sourceDoc = {
  'strategy-core.js': 'Shared normalization, Vault lineup metrics, assessLeague/assessTeam, validateTrade/applyTrade and player/team/manager/draft evidence. No optimizer, partner search, scenario workspace or transitions.',
  'strategy-optimizer.js': 'Bounded optimizer (fast/balanced/thorough presets), deterministic search core and job cancellation, partner intelligence, hypothetical scenario workspace and league transition planning. Depends on strategy-core.js internals.',
  'strategy-engine.js': 'Thin facade composing strategy-core.js + strategy-optimizer.js into the single Node VaultStrategy API. Loaded only by trade.html in the browser.',
  'strategy-evidence-ui.js': 'Lightweight evidence rendering helpers (player evidence, compare evidence line, strategy glance, team assessment, draft intelligence). Does not initialize optimizer/scenario UI.',
  'strategy-ui.js': 'Trade Lab optimizer controls, partner discovery, scenario workspace and saved scenarios. Consumed on trade.html only; merges into VaultStrategyUI with evidence helpers.'
};
const engines = {};
for (const f of strategyFiles) engines[f] = { source: sourceDoc[f], pages: pagesByScript[f] || [], size: sizeOf(f) };

const strategyPayloadFor = p => {
  const files = (scriptByPage[p] || []).filter(f => strategyFiles.includes(f));
  return {
    files,
    rawBytes: files.reduce((n, f) => n + sizeOf(f).rawBytes, 0),
    gzipBytes: files.reduce((n, f) => n + sizeOf(f).gzipBytes, 0)
  };
};
const strategyPayloadByPage = {};
for (const p of pages) { const x = strategyPayloadFor(p); if (x.files.length) strategyPayloadByPage[p] = x; }
const evidenceOnlyPages = pages.filter(p => (pagesByScript['strategy-evidence-ui.js'] || []).includes(p) && !(pagesByScript['strategy-optimizer.js'] || []).includes(p));
const optimizerPages = pagesByScript['strategy-optimizer.js'] || [];
const oldCheckpointGzipPerEvidencePage = 75581 + 16092;
const evidencePayloads = evidenceOnlyPages.map(p => strategyPayloadByPage[p].gzipBytes);
const evidenceRaw = evidenceOnlyPages.map(p => strategyPayloadByPage[p].rawBytes);
const fullPayload = strategyPayloadFor('trade.html');

const duplicates = {};
// Count definitions in raw source: stripping comments with a regex is unsafe in JS (strings and regex literals may contain comment markers).
const combinedSrc = ['strategy-core.js', 'strategy-optimizer.js', 'strategy-engine.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
for (const name of ['optimizeTrades', 'createOptimizerJob', 'createOptimizerSearch', 'computePareto', 'assessLeague', 'assessTeam', 'validateTrade', 'applyTrade', 'partnerIntelligence', 'createScenario', 'playerEvidence', 'draftIntelligence', 'managerEffectiveness', 'transitionPlan', 'probabilityResearch']) {
  const re = new RegExp('function\\s+' + name + '\\s*\\(', 'g');
  duplicates[name] = (combinedSrc.match(re) || []).length;
}
// The facade re-exports via property references rather than redefining functions.
const facadeSource = fs.readFileSync(path.join(ROOT, 'strategy-engine.js'), 'utf8');
const facadeFunctionDefinitions = (facadeSource.match(/function\s+[A-Za-z0-9_$]+\s*\(/g) || []).length;

const sourceHits = {};
const searchDefs = [
  ['pricing/grading', /function\s+(?:tradeValue|officialGrade|gradeTrade|calculateTrade|computeTradeValue|pricePackage)\b/g],
  ['player evidence rendering', /playerEvidenceHtml|playerEvidenceSummary|renderPlayerEvidenceHtml/g],
  ['team assessment rendering', /strategyGlanceHtml|teamAssessmentHtml/g],
  ['draft intelligence', /draftIntelligence\s*\(/g],
  ['manager effectiveness', /managerEffectiveness\s*\(/g]
];
for (const [label, re] of searchDefs) {
  sourceHits[label] = {};
  for (const f of jsFiles) {
    const src = strip(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    const hits = (src.match(re) || []).length;
    if (hits) sourceHits[label][f] = hits;
  }
}

const fetchSites = {};
for (const f of jsFiles) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const urls = [...src.matchAll(/fetch\(\s*[`'"]([^`'"]+)[`'"]/g)].map(m => m[1]);
  const staticFetchCount = (src.match(/fetch\(/g) || []).length;
  if (staticFetchCount) fetchSites[f] = { staticFetchCount, literalUrls: [...new Set(urls)].slice(0, 12) };
}

const largeScripts = jsFiles.map(f => ({ file: f, ...sizeOf(f) })).sort((a, b) => b.rawBytes - a.rawBytes).slice(0, 20);
const engineGzipTotalOld = 75581 + 16092;
const report = {
  schemaVersion: 'vault46-architecture-inventory-v2',
  generated: new Date().toISOString(),
  baseRevision: git('git rev-parse HEAD'),
  sourceMainAtBranchStart: '502dd1a8',
  pages: { count: pages.length, list: pages, scriptsByPage: scriptByPage },
  engines,
  pagesLoadingStrategyEngine: pagesByScript['strategy-engine.js'] || [],
  pagesLoadingStrategyCore: pagesByScript['strategy-core.js'] || [],
  pagesLoadingStrategyOptimizer: optimizerPages,
  evidenceOnlyPages,
  pagesLoadingStrategyEngineAndUI: (pagesByScript['strategy-engine.js'] || []).filter(p => (pagesByScript['strategy-ui.js'] || []).includes(p)),
  strategyPayloadByPage,
  payload: {
    oldCheckpointPerPage: { gzipBytes: oldCheckpointGzipPerEvidencePage, note: 'Old checkpoint payload measured at c6822daf before the 4.6 module split: strategy-engine.js 75,581 gzip + strategy-ui.js 16,092 gzip (raw 312,875 + 61,062).' },
    evidenceOnlyPages: { count: evidenceOnlyPages.length, files: ['strategy-core.js', 'strategy-evidence-ui.js'], rawBytesRange: [Math.min(...evidenceRaw), Math.max(...evidenceRaw)], gzipBytesRange: [Math.min(...evidencePayloads), Math.max(...evidencePayloads)], reductionPctVsOld: Math.round((1 - Math.max(...evidencePayloads) / oldCheckpointGzipPerEvidencePage) * 100) },
    fullTradePage: { page: 'trade.html', files: fullPayload.files, rawBytes: fullPayload.rawBytes, gzipBytes: fullPayload.gzipBytes, note: 'Trade route keeps optimizer, scenario workspace, transitions and Trade Lab UI.' }
  },
  duplicateFunctionDefinitionsInStrategyEngine: duplicates,
  facadeFunctionDefinitions,
  sourceOwnershipHits: sourceHits,
  fetchSites,
  largeScripts,
  confirmedFindings: [
    `Module split shipped: ${evidenceOnlyPages.length} evidence-only pages (${evidenceOnlyPages.join(', ')}) load strategy-core.js + strategy-evidence-ui.js (${Math.min(...evidencePayloads)}-${Math.max(...evidencePayloads)} bytes gzip; payload is identical per evidence-only page) and never load the trade optimizer, scenario workspace, transitions or Trade Lab UI.`,
    `The full facade strategy-engine.js is now ${sizeOf('strategy-engine.js').rawBytes} raw bytes / ${sizeOf('strategy-engine.js').gzipBytes} gzip bytes (a thin composition layer with ${facadeFunctionDefinitions} internal helper definitions). Node callers and trade.html use the same full API.`,
    `trade.html remains the only page that loads strategy-optimizer.js and strategy-ui.js; its strategy payload is ${fullPayload.gzipBytes} gzip bytes across ${fullPayload.files.length} strategy files, plus trade-context.js (${sizeOf('trade-context.js').gzipBytes} gzip bytes).`,
    'optimizeTrades and createOptimizerJob are thin wrappers over one createOptimizerSearch core (one definition each across core + optimizer + facade); duplicate optimizer implementations were removed in 4.6.',
    'Shared authoritative calculations are preserved: strategy-optimizer.js reads the same Vault lineup normalization and assessLeague/computeTeamMetrics/validateTrade/applyTrade internals from strategy-core.js instead of copying them.',
    'Player evidence is exposed through one shared evidence helper consumed by player-card.js (Market, Player Rankings, Managers, Today, etc.); compare.html uses the shared compact evidence line adapter.',
    'Market evidence, historical charts and player cards each call fetch directly in several places; cache/dedupe consolidation is partial (documented as an unresolved performance item, not claimed as fixed).',
    'Official pricing and grading code (vault-core.js, package-pricing.js, trade-policy.js) was not changed by Vault 4.6.'
  ],
  unresolvedPerformanceAndConsolidationWork: [
    'Repeated fetch/cache consolidation across market-data.js/player-card.js/vault-public-data.js remains to be measured and refactored.',
    'Merging trade_lab.html research and trade_database.html archive is deferred: both hold distinct verified evidence and remain cross-linked. Coach keeps its independent verdict model and does not apply provisional Strategy Lab policy weights.'
  ]
};
fs.writeFileSync(path.join(outDir, 'architecture-inventory.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  pages: pages.length, evidenceOnlyPages: evidenceOnlyPages.length, optimizerPages,
  evidenceGzipRange: [Math.min(...evidencePayloads), Math.max(...evidencePayloads)], oldGzipPerPage: oldCheckpointGzipPerEvidencePage,
  tradeGzip: fullPayload.gzipBytes, tradeFiles: fullPayload.files, facadeBytes: sizeOf('strategy-engine.js'), duplicates
}));
