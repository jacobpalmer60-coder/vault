#!/usr/bin/env node
'use strict';
// Static responsibility and fetch-site inventory: does not measure network or cache hits.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const roles={
 'activity.html':'transaction activity','app.html':'league overview','compare.html':'player comparison',
 'draft.html':'draft and pick history','grade.html':'individual trade evaluation','how_we_grade.html':'methodology',
 'index.html':'entry and navigation','league_history.html':'historical league evidence','managers.html':'manager and investment evidence',
 'market.html':'market and player lookup','offline.html':'offline fallback','patch_notes.html':'release notes',
 'players.html':'player directory','player_rankings.html':'player rankings','playoffs.html':'playoff race','proof.html':'research validation',
 'status.html':'control and data coverage','team-analyzer.html':'roster construction','today.html':'team summary',
 'trade.html':'calculator, Coach and hypothetical strategy','trade_database.html':'observed trade archive',
 'trade_home.html':'mobile trade workspace chooser','trade_grades.html':'completed trade evaluation','trade_lab.html':'market trade research',
 'transition.html':'hypothetical league transition','weekly_recap.html':'weekly results'
};
const sites=s=>s.split(/\n/).flatMap((line,i)=>/\bfetch\s*\(/.test(line)?[{line:i+1,expressions:(line.match(/\bfetch\s*\(/g)||[]).length,source:line.trim().slice(0,240)}]:[]);
const pages=fs.readdirSync(root).filter(p=>p.endsWith('.html')).sort().map(p=>{
 const s=read(p),scripts=[...s.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m=>m[1]);
 return {page:p,responsibility:roles[p]||null,scripts,fetchSites:sites(s),strategyOptimizer:scripts.some(x=>x.startsWith('strategy-optimizer.js')),sharedPlayerCard:scripts.some(x=>x.startsWith('player-card.js'))};
});
if(pages.length!==Object.keys(roles).length||pages.some(p=>!p.responsibility))throw Error('Unclassified public page');
const modules=['vault-core.js','market-data.js','player-card.js','vault-public-data.js','trade-context.js'].map(file=>({file,sha256:crypto.createHash('sha256').update(read(file)).digest('hex'),fetchSites:sites(read(file))}));
const receipt={schema:'vault50-data-architecture-v1',pages,modules,scope:'Static source inventory, including dynamic fetch expressions. Not a runtime request or cache-hit count.',findings:[
 'Market trade research and observed trade archive serve distinct populations; retain deep links and do not collapse until behavior parity can be measured.',
 'Shared player card now uses Vault.fetchKtcValues for the search feed; weekly cache keyed by season, missing years not requested, failed loads retry.',
 'Market requested monthly and grade/history feeds retry after partial or null result; public content manifest failures retry without retaining a failed promise.',
 'Further work: cross-page journey glue, duplicate fetch ownership across all individual modules and service-worker behavior, runtime deduplication and latency/memory measurements.'
]};
fs.writeFileSync(path.join(root,'docs/audit/vault50/data-architecture.json'),JSON.stringify(receipt,null,2)+'\n');
console.log('PASS responsibilities',pages.length,'pages; fetch site inventory',modules.length,'modules; trade scripts',pages.find(x=>x.page==='trade.html').scripts.length);
