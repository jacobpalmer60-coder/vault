#!/usr/bin/env node
'use strict';
// Public, bounded historical comparable sample and descriptive price-outcome audit.
// No private roster/manager data, no live model changes, no new collection.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DATA,RAW_DIR,seasonFiles,readSeason,formatOf,readSleeperPlayers,normalizeName}=require('./ktc-book');
const {datePlus,makeSeries}=require('./relative-growth');
const {pickAt}=require('./premium-validation');
function reportProgress(phase,total){const start=Date.now();let last=0;console.log(phase+' · 0/'+total.toLocaleString());return (done,extra='')=>{const now=Date.now();if(done!==total&&now-last<10000)return;last=now;const elapsed=Math.max(.001,(now-start)/1000),rate=done/elapsed;console.log(phase+' · '+done.toLocaleString()+'/'+total.toLocaleString()+' ('+(100*done/Math.max(1,total)).toFixed(1)+'%) · '+rate.toFixed(0)+'/s · '+elapsed.toFixed(0)+'s elapsed · ETA '+(rate?((total-done)/rate).toFixed(0)+'s':'unknown')+(extra?' · '+extra:''));};}
const formats=['oneQB','oneQB_tep','oneQB_tepp','sf','sf_tep','sf_tepp'],CAP=2000,MAX_BYTES=4*1024*1024,HORIZONS=[90,365],SELECTOR='bottom-k-v1-2000-per-format-max12';
const dest=path.join(DATA,'market-history','comparables');fs.mkdirSync(dest,{recursive:true});
const hash=()=>crypto.createHash('sha256');
const hashFile=(h,f)=>h.update(fs.readFileSync(f));
const common=hash();
for(const f of [__filename,require.resolve('./ktc-book'),require.resolve('./relative-growth'),require.resolve('./premium-validation'),path.join(DATA,'sleeper-players.json'),path.join(DATA,'pick-value-history.json'),...formats.map(f=>path.join(DATA,'history','players-'+f+'.json'))])hashFile(common,f);
const fingerprint=common.digest('hex');
const read=p=>JSON.parse(fs.readFileSync(path.join(DATA,p),'utf8'));
const books=Object.fromEntries(formats.map(f=>[f,makeSeries(read('history/players-'+f+'.json'))]));
const snaps=read('pick-value-history.json').snapshots||[],names=new Map(),duplicates=new Map();
for(const [id,p] of Object.entries(readSleeperPlayers()))if(['QB','RB','WR','TE'].includes(p.position)){
 const name=normalizeName((p.first_name||'')+' '+(p.last_name||''));if(name){names.set(id,name);duplicates.set(name,(duplicates.get(name)||0)+1)}
}
for(const [id,name] of names)if(duplicates.get(name)!==1)names.delete(id);
const pick=id=>/^p20\d{2}-\d{1,2}$/.test(id);
const asset=id=>typeof id==='string'&&(/^[0-9]{1,24}$/.test(id)||pick(id));
const shape=a=>Math.min(4,a.length)+(a.every(pick)?'D':a.some(pick)?'M':'P');
const sum=a=>a.reduce((n,x)=>n+x,0);
function prices(side,date,fmt,allowZero=false){
 const v=side.map(id=>pick(id)?pickAt(snaps,id,date,fmt)?.now:books[fmt].at(names.get(id),date));
 return v.every(x=>Number.isFinite(x)&&(allowZero?x>=0:x>0))?sum(v):null;
}
const gap=(a,b)=>a+b>0?Math.round(2000*(a-b)/(a+b))/10:null;
const pct=(a,b)=>Math.round(1000*(b/a-1))/10;
// Stable bottom-k per format. Heap keeps sample selection independent of price coverage.
function retain(heap,item){
 if(heap.length<CAP){let i=heap.push(item)-1;while(i){const p=(i-1)>>1;if(heap[p][0]>=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}return}
 if(item[0]>=heap[0][0])return;
 heap[0]=item;let i=0;while(true){let j=i*2+1;if(j>=heap.length)break;if(j+1<heap.length&&heap[j+1][0]>heap[j][0])j++;if(heap[i][0]>=heap[j][0])break;[heap[i],heap[j]]=[heap[j],heap[i]];i=j}
}
for(const file of seasonFiles(2024)){
 const season=Number(file.slice(0,4)),out=path.join(dest,season+'.json'),sourceSha=hashFile(hash(),path.join(RAW_DIR,file)).digest('hex');
 let prior=null;try{prior=JSON.parse(fs.readFileSync(out));if(prior.schema===1&&prior.sourceSha===sourceSha&&prior.fingerprint===fingerprint){console.log(season+': comparable evidence current');continue}}catch{}
 const heaps=formats.map(()=>[]),population=formats.map(()=>0),oversize=formats.map(()=>0);let omitted=0;
 // Reprice the frozen sample without decompressing an unchanged raw archive.
 // The selector version must change whenever eligibility or sampling changes.
 const reusable=prior?.schema===1&&prior.sourceSha===sourceSha&&prior.selector===SELECTOR&&prior.audit?.length===formats.length&&Array.isArray(prior.rows);
 if(reusable){
  for(let i=0;i<formats.length;i++){const c=prior.audit[i];if(c.format!==formats[i]||!Number.isSafeInteger(c.population)||!Number.isSafeInteger(c.oversize))throw Error('Invalid cached sample coverage');population[i]=c.population;oversize[i]=c.oversize}
  omitted=prior.omitted;
  for(const [date,fi,ppr,size,a,b] of prior.rows){if(!heaps[fi]||!Array.isArray(a)||!Array.isArray(b)||!a.every(asset)||!b.every(asset))throw Error('Invalid cached sample row');heaps[fi].push([String(heaps[fi].length).padStart(8,'0'),date,a,b,ppr,size])}
  for(let i=0;i<formats.length;i++)if(heaps[i].length!==prior.audit[i].sample||heaps[i].length>CAP)throw Error('Cached sample size mismatch');
 }else{
 console.log(season+': loading compressed archive');
 const doc=readSeason(file);if(Number(doc.season)!==season||!doc.trades||!doc.leagues)throw Error('Invalid archive '+file);
 const total=Object.keys(doc.trades).length,progress=reportProgress(season+' comparable sampling',total);let scanned=0;
 for(const id in doc.trades){
  scanned++;progress(scanned,'excluded '+omitted);
  const t=doc.trades[id];if(!Array.isArray(t)||t.length<4){omitted++;continue}
  const [date,league,a,b]=t,f=doc.leagues[league],fi=Array.isArray(f)&&[1,2].includes(f[0])&&f.slice(1,4).length===3&&f.slice(1,4).every(Number.isFinite)?formats.indexOf(formatOf(f)):-1;
  if(fi<0||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||!Array.isArray(a)||!Array.isArray(b)||!a.length||!b.length||!a.every(asset)||!b.every(asset)){omitted++;continue}
  population[fi]++;
  // Unusually large deals are counted as excluded, not silently truncated.
  if(a.length>12||b.length>12){oversize[fi]++;continue}
  const rank=hash().update('vault-comparable-v1:'+id).digest('hex');
  retain(heaps[fi],[rank,date,a,b,f[2],f[3]]);
 }
 }
 console.log(season+': repricing bounded sample and later outcomes');
 const audit=[],rows=[];
 for(let fi=0;fi<formats.length;fi++){
  const fmt=formats[fi],groups=new Map(),coverage={format:fmt,population:population[fi],oversize:oversize[fi],sample:heaps[fi].length,priced:0,mature:[0,0],observed:[0,0]};
  const progress=reportProgress(season+' '+fmt+' pricing',heaps[fi].length);let done=0;
  for(const [,date,a,b,ppr,size] of heaps[fi].sort((x,y)=>x[0].localeCompare(y[0]))){
   const prior=datePlus(date,-1),pa=prices(a,prior,fmt),pb=prices(b,prior,fmt),priced=pa>0&&pb>0,initial=priced?gap(pa,pb):null;
   if(priced)coverage.priced++;
   const playerOnly=![...a,...b].some(pick),outcomes=HORIZONS.map((days,i)=>{
    const target=datePlus(date,days);
    if(!playerOnly||target>books[fmt].latest)return null;
    coverage.mature[i]++;
    if(!priced)return null;
    const fa=prices(a,target,fmt,true),fb=prices(b,target,fmt,true);
    if(fa===null||fb===null)return null;
    const future=gap(fa,fb);if(future===null)return null;
    coverage.observed[i]++;
    return [pct(pa,fa),pct(pb,fb),future];
   });
   // Audit price advantage versus subsequent relative asset retention, not team outcomes.
   const key=[shape(a),shape(b)].sort().join('|'),g=groups.get(key)||{shape:key,sampled:0,priced:0,horizons:HORIZONS.map(days=>({days,n:0,decisive:0,agreement:0,gapAbsError:0}))};
   g.sampled++;if(priced)g.priced++;
   outcomes.forEach((o,i)=>{if(!o)return;const h=g.horizons[i];h.n++;h.gapAbsError+=Math.abs(o[2]-initial);if(Math.abs(initial)>0.05&&Math.abs(o[2])>0.05){h.decisive++;if(Math.sign(initial)===Math.sign(o[2]))h.agreement++}});
   groups.set(key,g);
   // No transaction IDs, league keys, managers or roster data are published.
   rows.push([date,fi,ppr,size,a,b,priced?[pa,pb]:null,outcomes]);progress(++done,'priced '+coverage.priced);
  }
  audit.push({...coverage,groups:[...groups.values()].map(g=>({...g,horizons:g.horizons.map(h=>({...h,gapAbsError:h.n?Math.round(h.gapAbsError/h.n*10)/10:null}))}))});
 }
 const data={schema:1,season,sourceSha,fingerprint,selector:SELECTOR,builtAt:new Date().toISOString(),formats,horizons:HORIZONS,omitted,method:'deterministic-bottom-k-per-format; prior-day additive KTC; player-only outcomes',audit,rows};
 const json=JSON.stringify(data);if(Buffer.byteLength(json)>MAX_BYTES)throw Error('Comparable evidence size cap exceeded '+season);
 fs.writeFileSync(out+'.tmp',json);fs.renameSync(out+'.tmp',out);console.log(season+': '+rows.length+' sampled completed trades');
}
