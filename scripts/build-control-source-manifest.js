#!/usr/bin/env node
'use strict';
// Public file identities only. No raw research, secrets, or league identifiers.
const fs=require('node:fs'),cp=require('node:child_process');
const year=new Date().getUTCFullYear();
const paths=['data/market-history/crawl-stats.json','data/market-history/historical-recovery-coverage.json','data/market-history/trade-lab-current.json','data/grade-values.json','data/market-history/archive-lookup/'+year+'.json','data/market-history/comparables/'+year+'.json','data/market-history/team-outcomes.json','status.html','data/market-history/control-price-shadow.json','data/market-history/control-research-summary.json','vault-core.js','trade.html','coach.js','data/market-history/control-model-priorities.json'];
const tree=cp.execFileSync('git',['ls-tree','-r','HEAD','--',...paths],{encoding:'utf8'});
const blobs=new Map(tree.trim().split('\n').filter(Boolean).map(line=>{const [meta,p]=line.split('\t');return [p,meta.split(' ')[2]]}));
const dest='data/market-history/control-source-manifest.json';
let modelCheck=null;
try{const old=JSON.parse(fs.readFileSync(dest,'utf8'));if(old.schema===1)modelCheck=old.modelCheck||null}catch{}
try{
 const raw=cp.execFileSync('gh',['api','repos/'+process.env.GITHUB_REPOSITORY+'/actions/workflows/check-site.yml/runs?branch=main&status=completed&per_page=1'],{encoding:'utf8',timeout:15000});
 const v=JSON.parse(raw).workflow_runs?.[0];
 if(v&&Number.isSafeInteger(v.id)&&/^[a-f0-9]{40}$/.test(v.head_sha)&&typeof v.conclusion==='string'&&Number.isFinite(Date.parse(v.updated_at)))modelCheck={id:v.id,sha:v.head_sha,conclusion:v.conclusion,updatedAt:v.updated_at};
}catch{console.warn('Code-check receipt unavailable; retaining previous receipt (if any).')}
const doc={schema:1,year,files:Object.fromEntries(paths.map(p=>[p,blobs.get(p)||null])),modelCheck};
const json=JSON.stringify(doc);
if(fs.existsSync(dest)&&fs.readFileSync(dest,'utf8')===json){console.log('Source identities unchanged');process.exit(0)}
fs.mkdirSync('data/market-history',{recursive:true});fs.writeFileSync(dest+'.tmp',json);fs.renameSync(dest+'.tmp',dest);console.log('Published source identities for '+paths.length+' public paths');
