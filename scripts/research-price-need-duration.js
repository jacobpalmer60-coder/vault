#!/usr/bin/env node
'use strict';
// Local only. No Sleeper calls or uploads. Full archive scan, no sampling.
// Results count exactly joined rows; legacy need is only a proxy, never a fitted duration.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),readline=require('node:readline');
const {DATA,readSleeperPlayers,seasonFiles,readSeason,formatOf,normalizeName}=require('./market-history/ktc-book');
const {makeSeries,datePlus}=require('./market-history/relative-growth');
const {pickAt}=require('./market-history/premium-validation');
const {orientation,observation}=require('../research/price-need-duration');
const {loadVault}=require('./lib-market');
const research=process.argv[2];if(!research||!fs.existsSync(path.join(research,'data')))throw Error('Pass local VaultValues checkout path');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const hash=id=>crypto.createHash('sha1').update(String(id)).digest('hex').slice(0,12);
const years=[2024,2025,2026];
const books={},ceiling=new Map(),players=readSleeperPlayers(),names=new Map(),counts=new Map();
for(const [id,p] of Object.entries(players))if(['QB','RB','WR','TE'].includes(p.position)){
 const n=normalizeName((p.first_name||'')+' '+(p.last_name||''));if(n){names.set(id,n);counts.set(n,(counts.get(n)||0)+1);}
}
for(const [id,n] of names)if(counts.get(n)!==1)names.delete(id);
const book=f=>books[f]||=(makeSeries(read(path.join(DATA,'history','players-'+f+'.json'))));
const snaps=read(path.join(DATA,'pick-value-history.json')).snapshots||[];
const Vault=loadVault();
function price(keys,date,fmt){
 const p=keys.map(k=>{k=String(k);return k.startsWith('p')?pickAt(snaps,k,date,fmt)?.now:book(fmt).at(names.get(k),date);});
 return p.every(v=>Number.isFinite(v)&&v>0)?p:null;
}
function gap(a,b,date,fmt){
 const key=fmt+'|'+date;
 if(!ceiling.has(key)){let max=0;for(const n of names.values()){const v=book(fmt).at(n,date);if(v>max)max=v;}ceiling.set(key,max);}
 Vault._globalMaxValue=ceiling.get(key);
 return Vault.ktcVerdict(a.map(value=>({value})),b.map(value=>({value}))).signed;
}
const coverage={},groups={},sources=[];
function add(o){const k=[o.year,o.format,o.provenance,o.competitiveness,o.need].join('|');const g=groups[k]||=( {n:0,sumPrice:0,sumNeed:0,overpay:0,largeOverpay:0,durationKnown:0} );g.n++;g.sumPrice+=o.priceEdge;g.sumNeed+=o.relativeGain;g.overpay+=Number(o.priceEdge<0);g.largeOverpay+=Number(o.priceEdge< -20);g.durationKnown+=Number(o.duration!==null);}
async function context(year){
 const map=new Map(),conflicts=new Set(),files=[];
 const dir=path.join(research,'data','calib',String(year));
 if(fs.existsSync(dir))for(const f of fs.readdirSync(dir))if(/^trades.*\.jsonl$/.test(f))files.push(path.join(dir,f));
 const live=path.join(research,'data','inseason','trades.json');
 const put=r=>{
  if(!r?.id||!r.league||!r.date)return;
  const key=r.id;
  if(conflicts.has(key))return;
  const old=map.get(key);
  if(old&&(old.league!==r.league||old.date!==r.date)){conflicts.add(key);map.delete(key);return;}
  // Prefer explicit strict provenance. Otherwise retain last file deterministically.
  if(!old||old.judged?.provenance!=='strict-v1'||r.judged?.provenance==='strict-v1')map.set(key,r);
 };
 for(const file of files.sort()){let n=0;for await(const line of readline.createInterface({input:fs.createReadStream(file),crlfDelay:Infinity})){if(!line.trim())continue;put(JSON.parse(line));n++;}sources.push({year,file:path.basename(file),rows:n});}
 if(year===2026&&fs.existsSync(live)){const rows=Object.values(read(live));rows.forEach(put);sources.push({year,file:'inseason/trades.json',rows:rows.length});}
 return {map,conflicts:conflicts.size};
}
(async()=>{
 const files=seasonFiles(2024);for(const year of years)if(!files.includes(year+'.json.gz'))throw Error('Missing '+year+' archive; download release assets before running');
 const seen=new Set();
 for(const year of years){
  const {map,conflicts}=await context(year),doc=readSeason(year+'.json.gz');
  const c=coverage[year]={archive:0,duplicates:0,invalid:0,priced:0,unpriced:0,contextRows:map.size,contextConflicts:conflicts,pricedContextMatched:0,joinMismatch:0,needUsable:0,strictNeedUsable:0,durationUsable:0};
  for(const id in doc.trades){
   c.archive++;if(seen.has(id)){c.duplicates++;continue;}seen.add(id);
   const tr=doc.trades[id],f=doc.leagues[tr?.[1]];if(!f||!tr[2]?.length||!tr[3]?.length||!Number.isFinite(Date.parse(tr[0]))){c.invalid++;continue;}
   const fmt=formatOf(f),date=datePlus(tr[0],-1);
   const a=price(tr[2],date,fmt),b=price(tr[3],date,fmt);
   if(!a||!b){c.unpriced++;continue;}c.priced++;
   const row=map.get(hash(id));if(!row)continue;
   const sides=orientation(tr,row);if(!sides){c.joinMismatch++;continue;}c.pricedContextMatched++;
   const provenance=row.judged?.provenance==='strict-v1'&&row.judged.completePrices?'strict':'legacy';
   const o=observation(sides,gap(a,b,date,fmt),fmt,year,provenance);
   if(!o)continue;c.needUsable++;if(provenance==='strict')c.strictNeedUsable++;
   o.forEach(add);
  }
  console.error('[price-need-duration] '+year+' '+JSON.stringify(c));
 }
 const output={schemaVersion:1,generated:new Date().toISOString(),coverage,sources,
  cohorts:Object.fromEntries(Object.entries(groups).filter(([,g])=>g.n>=20).map(([k,g])=>[k,{sides:g.n,meanMarketEdge:g.sumPrice/g.n,meanRelativeLineupGain:g.sumNeed/g.n,overpayRate:g.overpay/g.n,overpayAbove20Rate:g.largeOverpay/g.n,durationKnown:g.durationKnown}])),
  caveats:['No sampling. Exact-year, format-specific prior-day prices; counts may differ from earlier pricing audit.','Package price is reconstructed KTC VBA; pick midpoint proxy, not actual slot.','Need is legacy projected points change divided by starting lineup projection; not independent validated need.','Current playoff probability is competitiveness, not duration. Duration requires separate prospective multi-season evidence.','Accepted-trade concessions are observational; not acceptance probabilities, causal success, or calibrated grades.','Rows and identifiers stay local; output aggregates only; no final grade weights fitted.']};
 console.log(JSON.stringify(output,null,2));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
