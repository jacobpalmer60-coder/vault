#!/usr/bin/env node
// Small derived lookup from existing raw trade archives. No Sleeper calls.
// Exact per-asset counts plus a bounded set of historical examples; no league,
// transaction or manager identifiers are published in this derivative.
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),source=path.join(root,'data','sleeper-trades'),dest=path.join(root,'data','market-history','archive-lookup');
function reportProgress(phase,total){const start=Date.now();let last=0;console.log(phase+' · 0/'+total.toLocaleString());return (done,extra='')=>{const now=Date.now();if(done!==total&&now-last<10000)return;last=now;const elapsed=Math.max(.001,(now-start)/1000),rate=done/elapsed;console.log(phase+' · '+done.toLocaleString()+'/'+total.toLocaleString()+' ('+(100*done/Math.max(1,total)).toFixed(1)+'%) · '+rate.toFixed(0)+'/s · '+elapsed.toFixed(0)+'s elapsed · ETA '+(rate?((total-done)/rate).toFixed(0)+'s':'unknown')+(extra?' · '+extra:''));};}
const CAP=8,MAX_BYTES=8*1024*1024,PAIR_ASSET_CAP=160;
const builderSha256=crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
fs.mkdirSync(dest,{recursive:true});
const asset=x=>typeof x==='string'&&/^(?:[0-9]{1,24}|[A-Za-z0-9_-]{1,24}|p20[0-9]{2}-[0-9]{1,2})$/.test(x);
const format=x=>Array.isArray(x)&&x.length>=4&&[1,2].includes(x[0])&&x.slice(1,4).every(Number.isFinite);
// Side shape: 1/2/3/4+ assets, then P=players, M=mixed, D=draft picks only.
const shape=side=>{const picks=side.filter(x=>/^p20[0-9]{2}-[0-9]+$/.test(x)).length;return Math.min(4,side.length)+(picks===0?'P':picks===side.length?'D':'M')};
const better=(a,b)=>a[0]>b[0]||(a[0]===b[0]&&a[1]>b[1]);
for(const name of fs.readdirSync(source).filter(x=>/^20[0-9]{2}\.json\.gz$/.test(x)).sort()){
 const y=Number(name.slice(0,4));if(y<2024)continue;
 const bytes=fs.readFileSync(path.join(source,name)),digest=crypto.createHash('sha256').update(bytes).digest('hex'),out=path.join(dest,y+'.json');
 try{const prev=JSON.parse(fs.readFileSync(out));if(prev.schema===1&&prev.sourceSha256===digest&&prev.builderSha256===builderSha256){console.log(y+': index already current');continue}}catch{}
 console.log(y+': decoding archive');const doc=JSON.parse(zlib.gunzipSync(bytes));if(Number(doc.season)!==y||!doc.trades||!doc.leagues)throw Error('Archive schema mismatch for '+y);
 const index=new Map();let valid=0,omitted=0,first=null,last=null;
 const eligible=t=>Array.isArray(t)&&t.length>=4&&typeof t[0]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t[0])&&format(doc.leagues[t[1]])&&Array.isArray(t[2])&&Array.isArray(t[3])&&t[2].length&&t[3].length&&t[2].every(asset)&&t[3].every(asset);
 const total=Object.keys(doc.trades).length,progress=reportProgress(y+' asset index',total);let scanned=0;
 for(const id in doc.trades){const t=doc.trades[id];progress(++scanned,'excluded '+omitted);
  if(!eligible(t)){omitted++;continue}
  valid++;if(!first||t[0]<first)first=t[0];if(!last||t[0]>last)last=t[0];
  const f=doc.leagues[t[1]].slice(0,4),row=[t[0],id,f,t[2],t[3]];
  for(const a of new Set([...t[2],...t[3]])){
   let v=index.get(a);if(!v)index.set(a,v=[{n:0,s:[]},{n:0,s:[]}]);
   const b=v[f[0]-1];b.n++;
   if(b.s.length<CAP)b.s.push(row);
   else{let min=0;for(let i=1;i<b.s.length;i++)if(better(b.s[min],b.s[i]))min=i;if(better(row,b.s[min]))b.s[min]=row}
  }
 }
 // Exact distinct-trade counts, not estimates from the recent examples. Bound the
 // universe so the static index remains small and does not need a D1 write per trade.
 const pairAssets=[...index].sort(([a,x],[b,y])=>(y[0].n+y[1].n)-(x[0].n+x[1].n)||a.localeCompare(b)).slice(0,PAIR_ASSET_CAP).map(([a])=>a);
 const pairIds=new Map(pairAssets.map((a,i)=>[a,i])),width=pairAssets.length,pairs=new Map();
 const shapeCounts=new Map(),soloCounts=new Map(),formatTotals=[0,0];
 const bump=(map,key,format)=>{let counts=map.get(key);if(!counts)map.set(key,counts=[0,0]);counts[format]++};
 const pairProgress=reportProgress(y+' pair and package index',total);scanned=0;
 for(const id in doc.trades){
  pairProgress(++scanned);
  if(!Object.hasOwn(doc.trades,id))continue;
  const t=doc.trades[id];if(!eligible(t))continue;
  const a=[...new Set(t[2].map(x=>pairIds.get(x)).filter(Number.isInteger))],b=[...new Set(t[3].map(x=>pairIds.get(x)).filter(Number.isInteger))],seen=new Set();
  const fmt=doc.leagues[t[1]][0]-1,offset=fmt*2,straight=t[2].length===1&&t[3].length===1;
  const sx=shape(t[2]),sy=shape(t[3]);formatTotals[fmt]++;
  bump(shapeCounts,[sx,sy].sort().join('|'),fmt);
  // Each tracked solo asset sale is counted once per trade side. Pick buckets
  // may be repeated across opposite sides; they are not unique draft slots.
  if(t[2].length===1&&pairIds.has(t[2][0]))bump(soloCounts,pairIds.get(t[2][0])+'|'+sy,fmt);
  if(t[3].length===1&&pairIds.has(t[3][0]))bump(soloCounts,pairIds.get(t[3][0])+'|'+sx,fmt);
  for(const x of a)for(const y of b){
   if(x===y)continue;
   const k=Math.min(x,y)*width+Math.max(x,y);if(seen.has(k))continue;seen.add(k);
   let v=pairs.get(k);if(!v)pairs.set(k,v=[0,0,0,0]);v[offset]++;if(straight)v[offset+1]++;
  }
 }
 // Each row: [assetIndexA, assetIndexB, 1QB all, 1QB straight, SF all, SF straight].
 const counterparties={schema:1,scope:'top-assets-by-observed-trades',assetLimit:PAIR_ASSET_CAP,assets:pairAssets,rows:[...pairs].sort((a,b)=>a[0]-b[0]).map(([k,v])=>[Math.floor(k/width),k%width,...v])};
 const packages={schema:1,formatTotals,shapeRows:[...shapeCounts].sort().map(([key,counts])=>[...key.split('|'),...counts]),soloRows:[...soloCounts].sort().map(([key,counts])=>{const [i,code]=key.split('|');return [Number(i),code,...counts]})};
 const payload=limit=>({schema:1,season:y,sourceSha256:digest,builderSha256,builtAt:new Date().toISOString(),sourceTrades:valid+omitted,indexedTrades:valid,omittedTrades:omitted,firstDate:first,lastDate:last,sampleLimit:limit,counterparties,packages,assets:Object.fromEntries([...index].sort(([a],[b])=>a.localeCompare(b)).map(([a,v])=>[a,v.map(b=>[b.n,b.s.sort((a,b)=>better(a,b)?-1:better(b,a)?1:0).slice(0,limit).map(r=>[r[0],r[2],r[3],r[4]])])]))});
 let limit=CAP,result=JSON.stringify(payload(limit));
 while(Buffer.byteLength(result)>MAX_BYTES&&limit>2){limit=Math.floor(limit/2);result=JSON.stringify(payload(limit))}
 if(Buffer.byteLength(result)>MAX_BYTES)throw Error('Lookup size cap exceeded for '+y+'; preserving previous index');
 fs.writeFileSync(out+'.tmp',result);fs.renameSync(out+'.tmp',out);
 console.log(y+': '+valid+' indexed completed trades; '+omitted+' excluded; '+index.size+' asset keys; '+limit+' examples per format; '+pairAssets.length+' tracked counterparty assets; '+pairs.size+' observed pairs');
}
