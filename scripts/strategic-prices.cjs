// Offline diagnostic for the trailing range rule. The two published feeds are
// capped, date-spread samples. They contain no league or roster identifiers.
'use strict';
const V=require('./lib-market').loadVault();
const day=86400000;
V.publicDataResponse=async file=>({ok:true,json:async()=>require('../'+file)});
async function evaluate(qb) {
  const {names,trades}=require('../data/market-history/recent-'+qb+'.json');
  const isSF=qb==='sf',counts={entries:trades.length,excludedPackage:0,missing:0,other:0,opposite:0};
  const horizons=[7,30,90].map(days=>({days,pending:0,missing:0,observed:0,wins:0,totalPP:0}));
  const first=Math.min(...trades.map(t=>Date.parse(t[0])));
  const keys=new Set(),ambiguous=new Set();
  for(const [name] of Object.values(names)){
    const k=V.normalizeName(name);
    if(keys.has(k))ambiguous.add(k);
    keys.add(k);
  }
  for(const bonus of [0,.5,1]){
    const suffix=V.ktcTepSuffix(bonus);
    const selected=trades.filter(t=>V.ktcTepSuffix(t[3]?.[1])===suffix);
    if(!selected.length)continue;
    const {snapshots}=await V.fetchPlayerValueHistory(isSF,bonus);
    const end=Date.parse(snapshots.at(-1).date)+day-1000;
    const assets=Object.values(names).map(([name])=>({name,type:'player'}));
    const read=V.tradeTimingIndex(snapshots.filter(s=>Date.parse(s.date)>=first-91*day),[{toA:assets}],isSF,bonus,end);
    const cache=new Map();
    const lookup=(id,at)=>{
      const key=id+'/'+at;
      if(!cache.has(key))cache.set(key,read(names[id][0],at));
      return cache.get(key);
    };
    for(const [date,a,b] of selected){
      const ids=[...a,...b].map(x=>x[0]);
      if(!a.length||!b.length||new Set(ids).size!==ids.length||ids.some(id=>!names[id]||ambiguous.has(V.normalizeName(names[id][0])))){
        counts.excludedPackage++;continue;
      }
      const sides=[a,b].map(side=>side.map(([id])=>lookup(id,Date.parse(date))));
      if(sides.flat().some(x=>!Number.isFinite(x.range?.position)||x.range.low===x.range.high)){counts.missing++;continue;}
      const low=sides.find(s=>s.every(x=>x.range.position<=25));
      const high=sides.find(s=>s.every(x=>x.range.position>=75));
      if(!low||!high){counts.other++;continue;}
      counts.opposite++;
      horizons.forEach((h,i)=>{
        const all=sides.flat();
        if(all.some(x=>!x.horizons[i].mature)){h.pending++;return;}
        if(all.some(x=>!x.horizons[i].value)){h.missing++;return;}
        const ret=side=>side.reduce((sum,x)=>sum+x.horizons[i].value.value,0)/side.reduce((sum,x)=>sum+x.base.value,0);
        const pp=100*(ret(low)-ret(high));
        h.observed++;h.wins+=Number(pp>0);h.totalPP+=pp;
      });
    }
  }
  if(counts.entries!==counts.excludedPackage+counts.missing+counts.other+counts.opposite)throw Error('Unclassified trade');
  return {qb,counts,horizons};
}
(async()=>{for(const qb of ['oneQB','sf'])console.log(JSON.stringify(await evaluate(qb)));})().catch(err=>{console.error(err);process.exitCode=1;});
