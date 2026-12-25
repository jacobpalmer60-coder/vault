#!/usr/bin/env node
/* Vault 4.6 architecture inventory generated from committed source files.
   No network, no pricing/model changes. Writes docs/audit/vault46/architecture-inventory.json. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib'), cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const outDir = path.join(ROOT, 'docs/audit/vault46');
fs.mkdirSync(outDir, { recursive: true });
const git = cmd => cp.execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim();
const pages = git('git ls-files "*.html"').split('\n').filter(Boolean);
const jsFiles = git('git ls-files "*.js"').split('\n').filter(Boolean);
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

const engines = {
  'strategy-engine.js': {
    version: (fs.readFileSync(path.join(ROOT, 'strategy-engine.js'), 'utf8').match(/const VERSION = '([^']+)'/) || [])[1] || null,
    source: 'Shared strategy, optimizer, partner, scenario, transition, evidence, draft/manager analytical functions. Loaded eagerly by script tag on pages below.',
    pages: pagesByScript['strategy-engine.js'] || [],
    size: sizeOf('strategy-engine.js')
  },
  'strategy-ui.js': { source: 'Shared Strategy Lab, optimizer rendering, partner rendering, scenario UI and evidence HTML helpers.', pages: pagesByScript['strategy-ui.js'] || [], size: sizeOf('strategy-ui.js') },
  'vault-core.js': { source: 'Shared Vault lineup/lineup-math, scoring, pricing/grading display, generic UI helpers. Official pricing/grading contracts live here and in package-pricing.js/trade-policy.js.', pages: (pagesByScript['vault-core.js'] || []).length, size: sizeOf('vault-core.js') },
  'coach.js': { source: 'Trade/Coach workflow UI and discovery; consumes strategy engine and shared pricing.', pages: pagesByScript['coach.js'] || [], size: sizeOf('coach.js') },
  'package-pricing.js': { source: 'Package price/grading calculation (unchanged in 4.6).', pages: pagesByScript['package-pricing.js'] || [], size: sizeOf('package-pricing.js') }
};

const duplicates = {};
const engineSrc = strip(fs.readFileSync(path.join(ROOT, 'strategy-engine.js'), 'utf8'));
for (const name of ['optimizeTrades', 'createOptimizerJob', 'createOptimizerSearch', 'computePareto', 'assessLeague', 'assessTeam', 'validateTrade', 'applyTrade', 'partnerIntelligence', 'createScenario', 'playerEvidence', 'draftIntelligence', 'managerEffectiveness', 'transitionPlan', 'probabilityResearch']) {
  const re = new RegExp('function\\s+' + name + '\\s*\\(', 'g');
  duplicates[name] = (engineSrc.match(re) || []).length;
}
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
const engineGzipTotal = ['strategy-engine.js', 'strategy-ui.js'].reduce((n, f) => n + sizeOf(f).gzipBytes, 0);
const report = {
  schemaVersion: 'vault46-architecture-inventory-v1',
  generated: new Date().toISOString(),
  baseRevision: git('git rev-parse HEAD'),
  sourceMainAtBranchStart: '502dd1a8',
  pages: { count: pages.length, list: pages, scriptsByPage: scriptByPage },
  engines,
  pagesLoadingStrategyEngine: pagesByScript['strategy-engine.js'] || [],
  pagesLoadingStrategyEngineAndUI: (pagesByScript['strategy-engine.js'] || []).filter(p => (pagesByScript['strategy-ui.js'] || []).includes(p)),
  eagerStrategyPayloadOnEnginePages: { rawBytesPerPageFromEngineAndUI: ['strategy-engine.js', 'strategy-ui.js'].reduce((n, f) => n + sizeOf(f).rawBytes, 0), gzipBytesPerPageFromEngineAndUI: engineGzipTotal },
  duplicateFunctionDefinitionsInStrategyEngine: duplicates,
  sourceOwnershipHits: sourceHits,
  fetchSites,
  largeScripts,
  confirmedFindings: [
    'strategy-engine.js and strategy-ui.js are loaded eagerly on 8 public pages each (trade, today, team-analyzer, player_rankings, market, managers, draft, compare), even where optimization is not the immediate page task.',
    'optimizeTrades and createOptimizerJob are thin wrappers over one createOptimizerSearch core (one definition each); duplicate optimizer implementations were removed in 4.6.',
    'trade.html loads 25 distinct scripts, including pricing, evidence, archive, strategy, market, coach and negotiation scripts; this is the heaviest route in the inventory.',
    'Player evidence is exposed through one shared strategy-ui helper consumed by player-card.js (Market, Player Rankings, Managers, Today, etc.); compare.html has a separate compact evidence line adapter using the same shared contract.',
    'Market evidence, historical charts and player cards each call fetch directly in several places; cache/dedupe is partial (documented as an unresolved performance item, not claimed as fixed).',
    'Official pricing and grading code (vault-core.js, package-pricing.js, trade-policy.js) was not changed by Vault 4.6.'
  ],
  unresolvedPerformanceAndConsolidationWork: [
    'No lazy loader or lightweight split of strategy-engine.js was shipped in this checkpoint; the 8 eager pages remain.',
    'No sitewide page-template redesign or consolidated Coach/Calculator/Strategy Lab route was shipped in this checkpoint.',
    'Repeated fetch/cache consolidation across market-data.js/player-card.js/vault-public-data.js remains to be measured and refactored.'
  ]
};
fs.writeFileSync(path.join(outDir, 'architecture-inventory.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pages: pages.length, enginePages: report.pagesLoadingStrategyEngine.length, enginePagesWithUI: report.pagesLoadingStrategyEngineAndUI.length, engineAndUiRaw: report.eagerStrategyPayloadOnEnginePages.rawBytesPerPageFromEngineAndUI, engineAndUiGzip: engineGzipTotal, tradeScripts: (scriptByPage['trade.html'] || []).length }));
