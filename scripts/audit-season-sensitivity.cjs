'use strict';
// Synthetic integration checks only. No fitted parameters, production data
// or public-league identifiers. All reported differences are percentage points.
const V=require('./lib-market').loadVault(), assert=require('node:assert/strict');
const mean=xs=>xs.reduce((s,x)=>s+x,0)/xs.length;
const rms=xs=>Math.sqrt(mean(xs.map(x=>x*x)));
const summary=xs=>({mean:mean(xs),sd:Math.sqrt(xs.length/(xs.length-1))*rms(xs.map(x=>x-mean(xs)))});
const seeds=Array.from({length:10},(_,i)=>20261219+i*1301),trials=4000;
const labels=['playoffPct','byePct','championshipPct'];
const report={trials,seeds,exchangeable:[]};
for(const [spots,type,start,reseed] of [[4,0,15,0],[6,1,15,1],[8,2,13,0]]){
  const n=12,teams=Array.from({length:n},(_,i)=>({rosterId:i,opt:120,record:{wins:0,ties:0,losses:0,fpts:0}}));
  const settings={start_week:start-1,playoff_teams:spots,playoff_round_type:type,playoff_week_start:start,playoff_seed_type:reseed};
  const schedule=[{week:start-1,pairs:Array.from({length:n/2},(_,i)=>[i,11-i])}];
  const counts=[spots,spots===6?2:0,1];
  const sims=seeds.map(seed=>[...V.simulateSeason(teams,{settings},schedule,{seed,trials}).values()]);
  const result={spots,type,reseed};
  for(const [i,key] of labels.entries()){
    for(const sim of sims) assert(Math.abs(sim.reduce((s,x)=>s+x[key],0)-100*counts[i])<1e-7);
    const baseline=100*counts[i]/n;
    const error=sims.flatMap(rows=>rows.map(t=>t[key]-baseline));
    result[key]={baseline,rmse:rms(error),maxAbs:Math.max(...error.map(Math.abs))};
  }
  report.exchangeable.push(result);
}
// Two finalists, no games left before the final. A selected starter missing
// costs 24 PPG net of substitution. Marginal absence probability 1/4 for each.
// Compare independent absences against perfectly coupled absences, integrating
// over all four states. Reuse the same random draws across states.
const outcomes=seeds.map(seed=>{
  const simulate=(x,y)=>V.simulateSeason([{rosterId:0,opt:x},{rosterId:1,opt:y}],
    {settings:{playoff_teams:2,playoff_week_start:17}},[],{seed,trials,rawResearch:true}).get(0).championshipPct;
  const a=simulate(140,115), b=simulate(116,115), c=simulate(140,91), d=simulate(116,91);
  const independent=(9*a+3*b+3*c+d)/16, shared=(3*a+d)/4;
  return {healthy:a,focalOut:b,independent,shared,pairedChange:b-a,dependence:shared-independent};
});
report.final=Object.fromEntries(Object.keys(outcomes[0]).map(k=>[k,summary(outcomes.map(x=>x[k]))]));
// Continuous normal difference reference via composite midpoint integration.
// The simulator additionally rounds to cents and floors negative team points.
const z=(140-115)/(.22*Math.hypot(140,115));
let cdf=.5;
for(let i=0;i<10000;i++)cdf+=Math.exp(-.5*((i+.5)*z/10000)**2)*z/10000/Math.sqrt(2*Math.PI);
report.final.normalReference=100*cdf;
assert(Math.abs(report.final.healthy.mean-report.final.normalReference)<1);
console.log(JSON.stringify(report,(k,v)=>typeof v==='number'?+v.toFixed(4):v,2));
