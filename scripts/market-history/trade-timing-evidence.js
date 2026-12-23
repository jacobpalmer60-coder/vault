'use strict';
// Full-archive relative buy-low/sell-high diagnostic. No fitting, no causal claims.
// A transaction is counted ONCE, oriented toward the package with weaker prior
// return. A 10 percentage-point prior return gap is the predeclared signal.
const assert=require('node:assert/strict');
const H=[7,30,90], DAY=86400000;
const finite=Number.isFinite;
const plus=(d,n)=>new Date(Date.parse(d)+n*DAY).toISOString().slice(0,10);
const gap=(a,b)=>200*(a-b)/(a+b);
const round=x=>finite(x)?Math.round(x*100)/100:null;
const positive=x=>finite(x)&&x>0;
function totals(a,b,date,f,price,allowZero=false){
 const sides=[a,b].map(ids=>{let s=0;for(const id of ids){const v=price(id,date,f);if(!finite(v)||v<0||(!allowZero&&v===0))return null;s+=v;}return s;});
 return sides.every(finite)&&sides[0]+sides[1]>0?sides:null;
}
function classify(base,prior){
 if(!base?.every(positive)||!prior?.every(positive))return null;
 const returns=base.map((v,i)=>100*(v/prior[i]-1));
 const spread=Math.abs(returns[0]-returns[1]);
 if(spread<10)return null;
 const i=returns[0]<returns[1]?0:1;
 return {i,spread,trend:returns[i]<=-10?'absolute-dip':returns[i]>=10?'both-rising':'relative-lag',paidGap:gap(base[i],base[1-i])};
}
const isPickToken=id=>typeof id==='string'&&/^p20\d{2}-\d{1,2}$/.test(id);
const emptyMix=()=>({packages:0,missingBase:0,missingPrior:0,weakSignal:0,qualified:0});
function createStudy({price,latest,minimum=100}){
 const groups=new Map(),counts={packages:0,playerOnly:0,mixedPackages:0,missingBase:0,missingPrior:0,weakSignal:0,qualified:0,byMix:{'player-only':emptyMix(),mixed:emptyMix()}};
 let memo=new Map();const get=(id,d,f)=>{const k=f+'|'+id+'|'+d;if(!memo.has(k)){if(memo.size>=250000)memo.clear();memo.set(k,price(id,d,f));}return memo.get(k);};
 function add(a,b,d,f,split,year,league){
  const mixed=[...a,...b].some(isPickToken),mix=mixed?'mixed':'player-only',mc=counts.byMix[mix];
  // Each archived entry enters once, regardless of how many overlapping
  // cohort dimensions later include it. No selection on future outcomes.
  counts.packages++;mc.packages++;if(mixed)counts.mixedPackages++;else counts.playerOnly++;
  const base=totals(a,b,plus(d,-1),f,get);if(!base?.every(positive)){counts.missingBase++;mc.missingBase++;return;}
  const prior=totals(a,b,plus(d,-31),f,get);if(!prior?.every(positive)){counts.missingPrior++;mc.missingPrior++;return;}
  const sig=classify(base,prior);if(!sig){counts.weakSignal++;mc.weakSignal++;return;}counts.qualified++;mc.qualified++;
  const i=sig.i,edge=Math.abs(sig.paidGap)<14?'near-even':sig.paidGap<0?'received-less':'received-more';
  const shape=[a.length,b.length].sort((x,y)=>x-y).map(n=>n>=4?'4+':n).join('v');
  const assetMix=mixed?'mixed':'player-only';
  const outcomes=H.map(days=>{const target=plus(d,days);if(target>latest(f))return {mature:false};const next=totals(a,b,target,f,get,true);if(!next)return {mature:true};
   // Gap swing (percentage points) removes the starting advantage and remains
   // defined when one package's observed price reaches zero. Opportunity is
   // relative market value, NOT retained assets, actual lineup points or wins.
   return {mature:true,swing:gap(next[i],next[1-i])-sig.paidGap};});
  // Aggregate overall, by format, by package shape, asset mix and within
  // price-at-trade bands. No overlapping rows are summed as unique trades.
  const dimensions=[['overall','all','all','all'],['format',f,'all','all'],['shape',f,shape,'all'],['assets',f,assetMix,'all'],['price',f,'all',edge]];
  for(const [dimension,format,packageShape,priceBand] of dimensions){
   for(const trend of ['all',sig.trend]){
    const k=JSON.stringify([year,split,dimension,format,packageShape,priceBand,trend]);
    let g=groups.get(k);if(!g){g={n:0,spread:0,leagueHashes:new Set(),h:H.map(days=>({days,mature:0,observed:0,win:0,loss:0,tie:0,sum:0,absolute:0,leagues:new Set()}))};groups.set(k,g);}
    g.n++;g.spread+=sig.spread;
    // Only a bounded support check; no raw IDs in output. Saturates at minimum.
    if(g.leagueHashes.size<minimum)g.leagueHashes.add(league);
    outcomes.forEach((x,j)=>{const h=g.h[j];if(x.mature)h.mature++;if(!finite(x.swing))return;h.observed++;if(h.leagues.size<minimum)h.leagues.add(league);h.sum+=x.swing;h.absolute+=Math.abs(x.swing);if(x.swing>.05)h.win++;else if(x.swing<-.05)h.loss++;else h.tie++;});
   }
  }
 }
 function finish(){let suppressed=0;const cohorts=[];for(const [key,g] of groups){
  if(g.n<minimum||g.leagueHashes.size<30){suppressed++;continue;}
  const [year,split,dimension,format,packageShape,priceBand,trend]=JSON.parse(key);
  cohorts.push({year,split,dimension,format,packageShape,priceBand,trend,trades:g.n,distinctLeaguesAtLeast:g.leagueHashes.size,meanPriorReturnSpread:round(g.spread/g.n),horizons:g.h.map(h=>({days:h.days,mature:h.mature,observed:h.observed,observedLeaguesAtLeast:h.leagues.size,wins:h.win,losses:h.loss,ties:h.tie,meanGapSwing:(h.observed>=minimum&&h.leagues.size>=30)?round(h.sum/h.observed):null,meanAbsoluteGapSwing:(h.observed>=minimum&&h.leagues.size>=30)?round(h.absolute/h.observed):null,dipWinPct:(h.observed>=minimum&&h.leagues.size>=30)?round(100*h.win/h.observed):null}))});
 }
 return {kind:'relative-timing-full-census-v2',counts,suppressed,cohorts,method:'All archived packages enter once per archived entry: player-only and mixed player-and-pick packages, together in pooled cohorts and separately in the assets dimension. No selection uses future outcomes. Complete prior-day and 30-day historical prices on both sides are required; pick tokens use exact-year midpoint historical prices, and a missing or out-of-range pick price (including unsupported later-round tokens) stays missing rather than zero. Missing and weak-signal counts are reported by asset mix so coverage differences are visible; no outcome-based substitution. Orient once toward the package with weaker prior return; require >=10 percentage-point spread. Positive future symmetric package gap swing means relative laggard outperformed the other package, not necessarily increased in value. Compare held-out league groups, 7/30/90 calendar days, distinguish immature and missing outcomes; horizons after the latest observation are not queried. All price lookups use dated observations on or before each cutoff with no future observation carried backward. Prices use historical market-provider values, not independent Vault prices. Repeated players, picks and leagues create dependence; descriptive results, no calibrated significance or causal effect. Minimum 100 trades and 30 distinct league hashes per cohort; later horizons require at least 100 observations and 30 league hashes for rates. Counts are per-season archived entries; not a cross-season unique manager census. No roster, production, manager or draft-conversion results inferred. Cohort dimensions overlap; never sum them.'};}
 return {add,finish,clearMemo(){memo.clear();}};
}
function selfTest(){
 assert.equal(classify([80,120],[100,100]).i,0);assert.equal(classify([120,80],[100,100]).i,1);assert.equal(classify([100,104],[100,100]),null);assert.equal(classify([80,120],[100,100]).trend,'absolute-dip');
 const values={'2026-01-01':{a:100,b:100},'2026-01-31':{a:80,b:120},'2026-02-08':{a:120,b:80},'2026-03-03':{a:60,b:140}};
 const s=createStudy({price:(id,d)=>values[d]?.[id]??null,latest:()=> '2026-03-10'});
 for(let k=0;k<100;k++)s.add(k%2?['b']:['a'],k%2?['a']:['b'],'2026-02-01','sf','league-holdout',2026,'l'+k);
 s.add(['missing'],['b'],'2026-02-01','sf','league-holdout',2026,'x');
 const r=s.finish();assert.equal(r.counts.qualified,100);assert.equal(r.counts.missingBase,1);
 const price2=(id,d)=>{if(id==='p2026-2')return values[d]?.['a']??null;return values[d]?.[id]??null;};
 const mix=createStudy({price:price2,latest:()=> '2026-03-10'});
 mix.add(['p2026-2'],['b'],'2026-02-01','sf','league-holdout',2026,'l0');
 const mr=mix.finish();assert.equal(mr.counts.packages,1);assert.equal(mr.counts.mixedPackages,1);assert.equal(mr.counts.playerOnly,0);
 assert.equal(mr.counts.byMix.mixed.qualified,1);assert.equal(mr.counts.byMix['player-only'].qualified,0);
 // No future observation is requested once a horizon passes the latest date.
 const asked=[];
 const spy=createStudy({price:(id,d)=>{asked.push(d);return values[d]?.[id]??null;},latest:()=> '2026-03-10'});
 spy.add(['a'],['b'],'2026-02-01','sf','league-holdout',2026,'l0');
 assert.equal(spy.finish().counts.byMix['player-only'].qualified,1);
 assert.ok(asked.every(d=>d<='2026-03-03'),'future observation requested: '+asked.join(','));
 const g=r.cohorts.find(x=>x.dimension==='overall'&&x.trend==='all');assert.equal(g.trades,100);assert.equal(g.horizons[0].dipWinPct,100);assert.equal(g.horizons[0].meanGapSwing,80);assert.equal(g.horizons[1].dipWinPct,0);assert.equal(g.horizons[2].mature,0);
 assert.equal(JSON.stringify(r).includes('"l0"'),false);console.log('Trade timing evidence self-test passed');
}
if(require.main===module)selfTest();
module.exports={createStudy,classify};
