#!/usr/bin/env node
'use strict';
/* Nine-trade approximation decision. Independent order enumeration and
   deterministic weekly lineup games, no private/live data and no model promotion. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const V=require('./lib-market').loadVault();
const n=9,full=(1<<n)-1,keys=['head','median','points'];
const fields=()=>({head:0,median:0,points:0});
const close=(a,b)=>assert(Math.abs(a-b)<1e-7,a+' != '+b);
function reference(game){
 const table=Array.from({length:full+1},(_,m)=>game(m));
 const alloc=Array.from({length:n},fields);let orders=0;
 function walk(mask){
  if(mask===full){orders++;return;}
  // Count all permutations of the remaining players; each edge occurs
  // once per completion of the prefix. Here explicitly recurse over every order.
  for(let i=0;i<n;i++)if(!(mask&(1<<i))){
   const next=mask|(1<<i),before=orders;
   walk(next);
   const completions=orders-before;
   for(const k of keys)alloc[i][k]+=(table[mask][k]-table[next][k])*completions;
  }
 }
 walk(0);assert.equal(orders,362880);
 alloc.forEach(r=>keys.forEach(k=>r[k]/=orders));
 const bounds=alloc.map((_,i)=>Object.fromEntries(keys.map(k=>{
  const marginal=table.flatMap((a,m)=>m&(1<<i)?[]:[a[k]-table[m|(1<<i)][k]]);
  const lo=Math.min(...marginal),hi=Math.max(...marginal);
  return [k,{min:lo,max:hi,worstCaseError:hi-lo}];
 })));
 return {alloc,bounds,orders};
}
function run(game,exactLimit){
 const times=[];let result,calls;
 for(let j=0;j<5;j++){let count=0;const t=performance.now();result=V.allocateTradeMarginals(n,m=>{count++;return game(m)},{exactLimit});times.push(performance.now()-t);calls=count;}
 return {result,calls,medianMs:times.sort((a,b)=>a-b)[2]};
}
const win=(a,b)=>a>b?1:a<b?0:.5;
function lineupGame(mask){
 // Nine observed hypothetical WR transfers, fixed score for untraded players;
 // three WR starters for each trade partner, two independent league opponents.
 const sent=[4,6,9,14,18,22,7,12,17],received=[2,8,11,16,21,25,8,15,20];
 const a=[19,10,5],b=[17,13,9];
 for(let i=0;i<n;i++){const reversed=!!(mask&(1<<i));a.push(reversed?sent[i]:received[i]);b.push(reversed?received[i]:sent[i]);}
 const score=x=>x.sort((u,v)=>v-u).slice(0,3).reduce((p,q)=>p+q,0);
 const x=score(a),y=score(b),league=[x,y,60,72].sort((u,v)=>u-v),median=(league[1]+league[2])/2;
 return {head:win(x,y),median:win(x,median),points:x};
}
let seed=7,table;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let trial=0;trial<=11;trial++)table=Array.from({length:512},()=>Math.round(rnd()*1000)/10);
const arbitrary=mask=>({head:0,median:0,points:mask===0?100:table[mask]});
const results={};
for(const [name,game] of Object.entries({lineupGame,arbitrary})){
 const ref=reference(game),exact=run(game,9),approx=run(game,8);assert.equal(exact.result.method,'exact');assert.equal(approx.result.method,'balanced-order approximation');
 const maxAbsError=fields();let maxBound=fields();
 for(let i=0;i<n;i++)for(const k of keys){close(exact.result.alloc[i][k],ref.alloc[i][k]);const err=Math.abs(ref.alloc[i][k]-approx.result.alloc[i][k]),bound=ref.bounds[i][k].worstCaseError;assert(err<=bound+1e-7);maxAbsError[k]=Math.max(maxAbsError[k],err);maxBound[k]=Math.max(maxBound[k],bound);}
 for(const k of keys){close(approx.result.alloc.reduce((s,r)=>s+r[k],0),game(0)[k]-game(full)[k]);close(exact.result.alloc.reduce((s,r)=>s+r[k],0),game(0)[k]-game(full)[k]);}
 results[name]={independentOrders:ref.orders,exact:{scenarioCalls:exact.calls,medianMs:exact.medianMs,alloc:exact.result.alloc},approx:{scenarioCalls:approx.calls,medianMs:approx.medianMs,alloc:approx.result.alloc},maxAbsError,fixtureMarginalRangeBound:maxBound};
}
const report={schema:'vault50-shapley-nine-audit-v1',generatedAt:new Date().toISOString(),n,results,decision:'Production allocateTradeMarginals and managerTradePortfolio now default to exact Shapley through 12 active trades after the independent symmetry audit (explicit exactLimit 8 still reproduces the labeled balanced-order approximation compared here). Exact 9-trade work uses 512 subset scenarios; no representative live replay performance or error calibration was obtained. Do not present allocated shares as individual causal wins.',bounds:'Every exact and approximate share is a convex average of marginal differences. If every possible marginal is in [lo,hi], the error is <= hi-lo. For a single binary/tied win result the unconditional absolute error bound is 2 win units per trade per game; for points no universal bound follows from sampled masks alone. Fixture bounds use all 512 scenarios and are not bounds for unobserved leagues.',limitations:['Nine-trade lineup fixture uses 3 WR slots, deterministic scoring and no availability gaps. Arbitrary table is deliberately not a real lineup model.','Runtime is local synthetic CPU/wall timing only. Historical Gold receipts generated before the default change remain unchanged as historical receipts; browser workloads were not rerun here. No official formula, grading weight or Vault Value changed.']};
fs.writeFileSync(path.join(__dirname,'../docs/audit/vault50/shapley-nine-audit.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(Object.fromEntries(Object.entries(results).map(([k,v])=>[k,{exactCalls:v.exact.scenarioCalls,approxCalls:v.approx.scenarioCalls,exactMs:v.exact.medianMs,approxMs:v.approx.medianMs,error:v.maxAbsError,bound:v.fixtureMarginalRangeBound}])),null,2));
