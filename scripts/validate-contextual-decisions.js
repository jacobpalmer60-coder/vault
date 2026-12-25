#!/usr/bin/env node
'use strict';
// Read-only comparison of contextual-v3 and frozen objective-v2 on
// precomputed, trade-date team-side contexts. No outcome data enter scoring.
const fs=require('node:fs'),readline=require('node:readline');
const {loadVault}=require('./lib-market');
const Vault=loadVault();
const file=process.argv[2],holdout=Number(process.argv[3]);
if(!file||!Number.isInteger(holdout)){console.error('Usage: node scripts/validate-contextual-decisions.js <team-sides.jsonl> <holdout-season>');process.exit(2);}
const old=(price,c)=>{
 const p=c.profile,mode=p.mode,b=(x,s)=>40*Math.tanh(x/s);
 const roster=b(200*c.rosterNow/c.baseline,20);
 const asset=Number.isFinite(c.assetFit?.credit)?b(c.assetFit.credit,5):null;
 const weights=p.future||[.7,.5,.35,.25],f=c.future;
 const valid=Array.isArray(f)&&[2,4].includes(f.length)&&f.every(Number.isFinite);
 const future=!c.hasPicks&&valid?b(200/c.baseline*f.reduce((s,x,i)=>s+x*weights[i],0)/(weights.slice(0,f.length).reduce((s,x)=>s+x,0)||1),20):null;
 const timeline=asset===null?future:future===null?asset:.55*asset+.45*future;
 const rs=p.out?.05:mode==='rebuild'?.15:mode==='contend'?.6:.35;
 return .45*price+.55*rs*roster+.55*(1-rs)*(timeline??0);
};
const labels=['good','tossup','bad'],metrics=['laterValuePct','laterRosterPct','playoffResidual','titleResidual'];
const result={},seen=new Set();let count=0,invalid=0,excluded=0,totalRows=0;
function group(model,arch,tier,objective,outcome){
 for(const label of [arch,'all']){
  const key=JSON.stringify([model,label,tier,objective]);const g=result[key]??={n:0,outcomes:{}};
  g.n++;for(const m of metrics){if(!Number.isFinite(outcome[m]))continue;const a=g.outcomes[m]??={n:0,sum:0,positive:0,negative:0};a.n++;a.sum+=outcome[m];a.positive+=outcome[m]>0?1:0;a.negative+=outcome[m]<0?1:0;}
 }
}
(async()=>{
 for await(const line of readline.createInterface({input:fs.createReadStream(file),crlfDelay:Infinity})){
  if(!line.trim())continue;totalRows++;let x;try{x=JSON.parse(line)}catch{invalid++;continue}
  if(x.season!==holdout){excluded++;continue;}
  const c=x.context;
  if(!x.tradeId||!x.leagueId||!x.rosterId||!c?.profile||!Number.isFinite(c.rosterNow)||!Number.isFinite(x.price)||!x.outcomes||!Number.isFinite(Date.parse(x.asOf))||!Number.isFinite(Date.parse(x.outcomeAsOf))||Date.parse(x.outcomeAsOf)<=Date.parse(x.asOf)){invalid++;continue}
  const key=JSON.stringify([x.leagueId,x.tradeId,x.rosterId]);if(seen.has(key)){invalid++;continue;}seen.add(key);
  const next=Vault.provisionalTradeScore(x.price,c);if(next?.decisionModel!=='contextual-v3'){invalid++;continue}
  const prev=old(x.price,c);if(!Number.isFinite(prev)){invalid++;continue}
  const arch=c.profile.arch||'unknown',objective=c.profile.out?'eliminated':c.profile.mode;
  group('objective-v2',arch,Vault.verdictTier(prev).level,objective,x.outcomes);
  group('contextual-v3',arch,Vault.verdictTier(next.score).level,objective,x.outcomes);count++;
 }
 for(const g of Object.values(result))for(const a of Object.values(g.outcomes)){a.mean=a.sum/a.n;delete a.sum;}
 console.log(JSON.stringify({holdout,rows:count,totalRows,otherSeasonRows:excluded,invalidRows:invalid,scoredRows:count,groups:result,notes:['Separate outcome endpoints, no combined success target.','Observed outcomes are associations, not causal effects. This runner does not compute a matched non-trading baseline, so it makes no comparison with non-trading teams.','No fitted weights, no production updates. Input contexts must be frozen at trade date.']},null,2));
 if(!count)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
