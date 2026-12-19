'use strict';
const assert=require('node:assert/strict');
const V=require('./lib-market.js').loadVault();
const keys=['playoffPct','byePct','championshipPct'];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' differs from '+b);
function verify(out,spots,byes){
 const rows=[...out.values()];
 for(const t of rows){
  assert(t.playoffPct<=100&&t.championshipPct>=0&&t.byePct>=0);
  assert(Math.max(t.byePct,t.championshipPct)<=t.playoffPct);
 }
 keys.forEach((key,i)=>close(rows.reduce((s,t)=>s+t[key],0),[spots,byes,1][i]*100));
}
const teams=[200,120,80,45].map((opt,i)=>({rosterId:i,opt,optByWeek:new Map([[15,i===2?200:40]]),record:{wins:0,losses:0,fpts:0,ties:0}}));
const sim=rawResearch=>V.simulateSeason(teams,{settings:{playoff_week_start:15,playoff_round_type:0,playoff_teams:2}},[{week:14,pairs:[[0,3],[1,2]]}],{seed:1234,trials:2000,rawResearch});
const raw=sim(true),result=sim(false);
close(raw.get(2).playoffPct,11.35);close(raw.get(2).championshipPct,11.35);
close(result.get(2).playoffPct,14.078069175428238);
close(result.get(2).championshipPct,result.get(2).playoffPct);
verify(result,2,0);
// Independent finite frequency tables. Every outcome consists of a full
// field, a subset of byes and a single champion from that same field.
let seed=1309;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let j=0;j<500;j++){
 const n=4+2*(j%7),spots=Math.min(n,[2,4,6,8][j%4]),byes=spots===6?2:0;
 const rows=Array.from({length:n},()=>({playoffPct:0,byePct:0,championshipPct:0}));
 for(let trial=0;trial<100;trial++){
  const order=rows.map((r,i)=>[rand()*(i+1),r]).sort(([x],[y])=>x-y).map(a=>a[1]);
  for(const r of order.slice(0,spots))r.playoffPct++;
  for(const r of order.slice(0,byes))r.byePct++;
  order[Math.floor(rand()*spots)].championshipPct++;
 }
 const out=new Map(rows.entries());
 const initial=structuredClone(out);
 V.calibratePostseason(out);verify(out,spots,byes);
 for(const [i,r] of out)for(const k of keys){
  const old=initial.get(i)[k];if(old===0||old===100||k==='byePct')assert.equal(r[k],old);
 }
}
console.log('PASS nested championship and bye probabilities, raw reference and 500 finite fields');
