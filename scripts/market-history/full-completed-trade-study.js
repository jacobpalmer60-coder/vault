#!/usr/bin/env node
'use strict';
// One-pass full archive census and descriptive outcome research. No network,
// no model mutation, no individual trades or league IDs in the output.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DATA,RAW_DIR,formatOf,readSleeperPlayers,normalizeName}=require('./ktc-book');
const zlib=require('node:zlib');
const archive=path.resolve(process.argv[3]||RAW_DIR);
const {datePlus,makeSeries,hash}=require('./relative-growth');
const {pickAt,pickExact}=require('./premium-validation');
const formats=['oneQB','oneQB_tep','oneQB_tepp','sf','sf_tep','sf_tepp'];
const out=process.argv[2]||path.join(DATA,'market-history','full-trade-study.json');
const read=f=>JSON.parse(fs.readFileSync(path.join(DATA,f),'utf8'));
const books=Object.fromEntries(formats.map(f=>[f,makeSeries(read('history/players-'+f+'.json'))]));
const snaps=read('pick-value-history.json').snapshots||[],players=readSleeperPlayers(),names=new Map(),freq=new Map();
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const approved=process.argv[4]?fs.readFileSync(process.argv[4]):null;
const approvedSha='e19716bf9d41f2a17f57bd69a6eb3f20f7bdcfe2e77bee01fd005fb1418fbb8c';
if(approved&&sha(approved)!==approvedSha)throw Error('Approved private pick source SHA mismatch');
const communityDoc=approved?JSON.parse(approved):null;
if(communityDoc&&communityDoc.status!=='approved-for-historical-research')throw Error('Unapproved source');
const community=communityDoc?.snapshots||[];
const allowPickProxy=process.argv.includes('--research-pick-proxy');
const proxyValidation={};
for(const snap of snaps)for(const [key,v] of Object.entries(snap.picks||{})){if(!/^\d{4}-[1-4]-mid$/.test(key))continue;for(const f of formats.filter(x=>x.includes('_tep'))){const a=v[f],b=v[f.replace(/_tepp?$/,'')];if(!(a>0&&b>0))continue;const k=snap.date.slice(0,4)+'|'+f,x=proxyValidation[k]??={n:0,identical:0,sumAbs:0};x.n++;x.identical+=Number(a===b);x.sumAbs+=Math.abs(a-b)}}
const inputFiles=['sleeper-players.json','pick-value-history.json',...formats.map(f=>'history/players-'+f+'.json')];
const inputFingerprints=Object.fromEntries(inputFiles.map(f=>[f,sha(fs.readFileSync(path.join(DATA,f)))]));
const inputSpans={picks:[snaps[0]?.date,snaps.at(-1)?.date],community:[community[0]?.date,community.at(-1)?.date],players:Object.fromEntries(formats.map(f=>{const d=read('history/players-'+f+'.json').dates;return [f,[d[0],d.at(-1)]]}))};
for(const [id,p] of Object.entries(players)){
 if(!['QB','RB','WR','TE'].includes(p.position))continue;
 const n=normalizeName((p.first_name||'')+' '+(p.last_name||''));
 if(n){names.set(id,n);freq.set(n,(freq.get(n)||0)+1)}
}
for(const [id,n] of names)if(freq.get(n)!==1)names.delete(id);
const pick=x=>/^p(20\d{2})-(\d{1,2})$/.exec(x),valid=x=>typeof x==='string'&&(/^[0-9]{1,24}$/.test(x)||!!pick(x));
const finite=Number.isFinite,rnd=x=>finite(x)?Math.round(x*100)/100:null;
const rate=(n,d)=>Number.isFinite(n)&&Number.isFinite(d)&&d>0?Math.round(1e6*n/d)/1e4:null;
const gap=(a,b)=>200*(a-b)/(a+b);
const priceBand=x=>x<6?'0–6%':x<14?'6–14%':x<25?'14–25%':x<41?'25–41%':'41%+';
const sizeBand=x=>x<=1000?'≤1000':x<=2500?'1000–2500':x<=5000?'2500–5000':x<=10000?'5000–10000':'10000+';
const pieceShape=a=>Math.min(4,a.length)+(a.every(pick)?'D':a.some(pick)?'M':'P');
const stats=new Map(),census=[],pickMemo=new Map(),days=new Map(),laterPickRatios=new Map(),timing=new Map(),timingMemo=new Map();
const horizons=[7,30,90];
const {createStudy}=require('./trade-timing-evidence');
const relativeSnapByDate=new Map(snaps.map(s=>[s.date,s])),communitySnapByDate=new Map(community.map(s=>[s.date,s]));
const exactPick=(list,id,d,f)=>{const m=pick(id);if(!m||+m[1]<Number(d.slice(0,4)))return null;const v=list.get(d)?.picks?.[m[1]+'-'+m[2]+'-mid']?.[f];return finite(v)&&v>0?v:null};
// Bilateral relative timing compares packages only on the requested observation
// date. An exact-date missing quote stays missing instead of using another day.
function relativePrice(id,d,f){
 if(!pick(id))return books[f].exact(names.get(id),d);
 let v=exactPick(relativeSnapByDate,id,d,f);if(v!==null)return v;
 v=exactPick(communitySnapByDate,id,d,f);if(v!==null)return v;
 if(allowPickProxy&&f.includes('_tep')){const base=f.replace(/_tepp?$/,'');
  v=exactPick(relativeSnapByDate,id,d,base);if(v!==null)return v;
  v=exactPick(communitySnapByDate,id,d,base);if(v!==null)return v;
 }
 return null;
}
const relativeTiming=createStudy({price:relativePrice,latest:f=>books[f].latest});
function timingEvidence(id,d,f){
 const key=f+'|'+id+'|'+d;
 if(timingMemo.has(key))return timingMemo.get(key);
 const book=books[f],name=names.get(id),base=book.at(name,datePlus(d,-1)),prior=book.at(name,datePlus(d,-31));
 const trend=base>0&&prior>0?100*(base/prior-1):null;
 const cohort=trend===null?'unknown':trend<=-10?'falling':trend>=10?'rising':'stable';
 const result={base,cohort,horizons:horizons.map(days=>{const target=datePlus(d,days),mature=target<=book.latest,after=mature?book.at(name,target):null;return {days,mature,returnPct:base>0&&finite(after)&&after>=0?100*(after/base-1):null};})};
 if(timingMemo.size>=100000)timingMemo.clear();
 timingMemo.set(key,result);return result;
}
function recordTiming(y,f,split,id,d,c){
 const x=timingEvidence(id,d,f);if(!(x.base>0))c.playerLegsMissingBaseline++;
 c.playerLegs++;if(x.cohort==='unknown')c.playerLegsUnknownTrend++;
 const pos=players[id]?.position||'unknown';
 for(const group of ['all',x.cohort]){const k=JSON.stringify([y,f,split,pos,group]);let g=timing.get(k);
  if(!g){g={n:0,priced:0,horizons:horizons.map(days=>({days,mature:0,observed:0,positive:0,negative:0,returns:0}))};timing.set(k,g)}
  g.n++;g.priced+=Number(x.base>0);
  for(let i=0;i<horizons.length;i++){const a=x.horizons[i],h=g.horizons[i];if(!a.mature)continue;h.mature++;if(a.returnPct===null)continue;h.observed++;h.positive+=Number(a.returnPct>0);h.negative+=Number(a.returnPct<0);h.returns+=a.returnPct;}
 }
}
function recordLaterPick(y,f,split,asset,other,d){const m=pick(asset);if(!m||+m[2]<5)return;const baseline=price('p'+m[1]+'-4',d,f),value=price(other,d,f);if(!(baseline>0&&value>0))return;const wait=+m[1]-Number(d.slice(0,4)),key=JSON.stringify([y,f,split,wait,pick(other)?'pick':'player']);let g=laterPickRatios.get(key);if(!g){g={n:0,hist:Array(202).fill(0)};laterPickRatios.set(key,g)}g.n++;g.hist[Math.min(201,Math.floor(100*value/baseline))]++}
function dateSet(d){if(!days.has(d))days.set(d,[datePlus(d,-1),datePlus(d,90),datePlus(d,365)]);return days.get(d)}
function pickEvidence(id,d,f){const key=f+'|'+id+'|'+d;if(!pickMemo.has(key)){let value=pickAt(snaps,id,d,f)?.now??null,source=value!==null?'site':'missing';if(value===null){value=pickAt(community,id,d,f)?.now??null;if(value!==null)source='community'}if(value===null&&allowPickProxy&&f.includes('_tep')){const base=f.replace(/_tepp?$/,'');value=pickAt(snaps,id,d,base)?.now??null;if(value!==null)source='site_base_proxy';else{value=pickAt(community,id,d,base)?.now??null;if(value!==null)source='community_base_proxy'}}pickMemo.set(key,{value,source})}return pickMemo.get(key)}
function price(id,d,f){
 if(pick(id))return pickEvidence(id,d,f).value;
 return books[f].at(names.get(id),d);
}
function total(ids,d,f,zero=false){
 let n=0;for(const id of ids){const x=price(id,d,f);if(!finite(x)||x<0||(!zero&&x===0))return null;n+=x}return n;
}
function bucket(y,f,split,dimension,cohort){
 const key=JSON.stringify([y,f,split,dimension,cohort]);
 if(!stats.has(key))stats.set(key,{year:y,format:f,split,dimension,cohort,n:0,priced:0,fair:0,meanGapSum:0,netAbsSum:0,horizons:[90,365].map(days=>({days,mature:0,observed:0,decisive:0,flip:0,gapChange:0,absoluteFutureGap:0,absoluteFutureNet:0,relativeReturnGap:0}))});
 return stats.get(key)
}
function add(g,p,fa,fb,futures){
 g.n++;if(!p)return;
 g.priced++;g.fair+=Number(Math.abs(p.gap)<14);g.meanGapSum+=Math.abs(p.gap);g.netAbsSum+=Math.abs(fa-fb);
 for(let i=0;i<2;i++){const x=futures[i],h=g.horizons[i];if(!x?.mature)continue;h.mature++;if(!x.observed)continue;h.observed++;h.gapChange+=Math.abs(x.gap-p.gap);h.absoluteFutureGap+=Math.abs(x.gap);h.absoluteFutureNet+=Math.abs(x.a-x.b);h.relativeReturnGap+=Math.abs(100*(x.a/fa-x.b/fb));if(Math.abs(p.gap)>.05&&Math.abs(x.gap)>.05){h.decisive++;h.flip+=Number(Math.sign(p.gap)!==Math.sign(x.gap))}}
}
const files=fs.readdirSync(archive).filter(f=>/^202[456]\.json\.gz$/.test(f)).sort();
console.log('Reading existing archive: '+archive);
if(!files.length)throw Error('No release archive files');
for(const file of files){
 const y=+file.slice(0,4),raw=fs.readFileSync(path.join(archive,file)),sourceSha=crypto.createHash('sha256').update(raw).digest('hex'),doc=JSON.parse(zlib.gunzipSync(raw));
 if(Number(doc.season)!==y||!doc.trades||!doc.leagues)throw Error('Invalid archive '+file);
 const c={year:y,sourceSha,entries:0,valid:0,invalid:0,priced:0,missingPrice:0,legacyInventoryOnly:0,playerOnly:0,containsPicks:0,playerLegs:0,playerLegsMissingBaseline:0,playerLegsUnknownTrend:0,formats:{}},start=Date.now();let last=start;
 for(const id in doc.trades){
  c.entries++;const t=doc.trades[id];
  const [d,league,a,b]=Array.isArray(t)?t:[];
  const lf=doc.leagues[league];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!finite(Date.parse(d))||!Array.isArray(lf)||![1,2].includes(lf[0])||lf.length<4||!lf.slice(0,4).every(finite)||lf[3]<=0||!Array.isArray(a)||!Array.isArray(b)||!a.length||!b.length||!a.every(valid)||!b.every(valid)){c.invalid++;continue}
  const f=formatOf(lf);if(!formats.includes(f)){c.invalid++;continue}
  c.valid++;const fc=c.formats[f]??={valid:0,priced:0,missingPrice:0};fc.valid++;
  const hasPicks=[...a,...b].some(pick);if(hasPicks)c.containsPicks++;else c.playerOnly++;
  // Keep all archived seasons in the census; historical calibration scope is
  // 2024 onward, as agreed. Old seasons are not silently treated as priced.
  if(y<2024){c.legacyInventoryOnly++;continue}
  const dates=dateSet(d),va=total(a,dates[0],f),vb=total(b,dates[0],f);
  const p=va>0&&vb>0?{gap:gap(va,vb),size:(va+vb)/2}:null;
  let missingPick=false,missingPlayer=false,zeroPlayer=false,communityUsed=false,proxyUsed=false,missingMetadata=false;
  for(const asset of [...a,...b]){if(pick(asset)){const x=pickEvidence(asset,dates[0],f);missingPick||=x.value===null;communityUsed||=x.source.startsWith('community');proxyUsed||=x.source.endsWith('_proxy')}else{const x=price(asset,dates[0],f);missingMetadata||=!names.has(asset);missingPlayer||=x===null;zeroPlayer||=x===0}}
  const diag=c.priceDiagnostics??={pricedUsingCommunity:0,pricedUsingProxy:0,pricedWithoutProxy:0,missingPick:0,missingPlayer:0,zeroPlayer:0,missingOrAmbiguousMetadata:0,exclusiveReasons:{}};
  if(p&&communityUsed)diag.pricedUsingCommunity++;
  if(p){if(proxyUsed)diag.pricedUsingProxy++;else diag.pricedWithoutProxy++;}
  if(!p){diag.missingPick+=Number(missingPick);diag.missingPlayer+=Number(missingPlayer);diag.zeroPlayer+=Number(zeroPlayer);diag.missingOrAmbiguousMetadata+=Number(missingMetadata);const reason=[missingPick?'missingPick':'',missingPlayer?'missingPlayer':'',zeroPlayer?'zeroPlayer':''].filter(Boolean).join('+')||'other';diag.exclusiveReasons[reason]=(diag.exclusiveReasons[reason]||0)+1}
  if(p){c.priced++;fc.priced++}else{c.missingPrice++;fc.missingPrice++}
  const split=hash(league)%5===0?'league-holdout':'development';
  for(const asset of [...a,...b])if(!pick(asset))recordTiming(y,f,split,asset,d,c);
  // Bilateral relative timing now includes mixed player-and-pick packages.
  // Pick tokens use the same dated midpoint history as pricing; missing pick
  // prices are counted as missing by asset mix instead of dropped silently.
  // One call per archived entry, no re-use across cohort dimensions. All
  // lookbacks and horizons use dated observations on or before their cutoff.
  relativeTiming.add(a,b,d,f,split,y,league);
  if(a.length===1&&b.length===1){recordLaterPick(y,f,split,a[0],b[0],dates[0]);recordLaterPick(y,f,split,b[0],a[0],dates[0])}
  const futures=[null,null];
  // Round-only pick tokens cannot establish actual rookie ownership/outcome.
  // Player retention is measured on the original package, not manager profits.
  if(p&&!hasPicks)for(let i=0;i<2;i++){
   const target=dates[i+1];if(target>books[f].latest)continue;
   const fa=total(a,target,f,true),fb=total(b,target,f,true);
   futures[i]={mature:true,observed:fa!==null&&fb!==null&&fa+fb>0,a:fa,b:fb,gap:fa!==null&&fb!==null&&fa+fb>0?gap(fa,fb):null};
  }
  const dims=[['all','all'],['shape',[pieceShape(a),pieceShape(b)].sort().join('|')]];
  if(p){dims.push(['size',sizeBand(p.size)],['size-price',sizeBand(p.size)+' | '+priceBand(Math.abs(p.gap))]);}
  if(a.length===1&&b.length===1){
   const pa=pick(a[0]),pb=pick(b[0]);if(!!pa!==!!pb){
    const pk=pa||pb,pl=players[pa?b[0]:a[0]],pos=['QB','RB','WR','TE'].includes(pl?.position)?pl.position:'unknown';
    const round=+pk[2],wait=+pk[1]-Number(d.slice(0,4));
    // Position is current metadata; age and injury at trade time are unknown.
    dims.push(['player-for-pick',pos+' | '+(round>=5?'R5+':'R'+round)+' | wait '+(wait<0?'past':Math.min(3,wait))]);
    if(p)dims.push(['player-for-pick-size',pos+' | '+(round>=5?'R5+':'R'+round)+' | '+sizeBand(p.size)]);
   }
  }
  if(p){const evidence=proxyUsed?'base-pick-proxy':'no-format-proxy';dims.push(['pricing-evidence',evidence],['size-price-evidence',sizeBand(p.size)+' | '+priceBand(Math.abs(p.gap))+' | '+evidence]);}
  for(const [dim,k] of dims)add(bucket(y,f,split,dim,k),p,va,vb,futures);
  if(Date.now()-last>=15000){last=Date.now();console.log(y+': '+c.entries.toLocaleString()+' scanned · '+c.priced.toLocaleString()+' priced · '+Math.round((last-start)/1000)+'s')}
 }
 c.denominators={archiveEntries:c.entries,validEntries:c.valid,invalidEntries:c.invalid,pricedEntries:c.priced,unpricedEntries:c.missingPrice,validPctOfArchive:rate(c.valid,c.entries),pricedPctOfArchive:rate(c.priced,c.entries),pricedPctOfValid:rate(c.priced,c.valid),unpricedPctOfValid:rate(c.missingPrice,c.valid)};
 census.push(c);console.log(JSON.stringify(c));pickMemo.clear();days.clear();timingMemo.clear();relativeTiming.clearMemo();
}
const rows=[];let suppressed=0;
for(const g of stats.values()){
 if(g.n<30){suppressed++;continue}
 const {meanGapSum,netAbsSum,...rest}=g;
 rows.push({...rest,meanAbsoluteInitialGap:g.priced?rnd(meanGapSum/g.priced):null,meanAbsoluteInitialValueDifference:g.priced?rnd(netAbsSum/g.priced):null,horizons:g.horizons.map(h=>({days:h.days,mature:h.mature,observed:h.observed,decisive:h.decisive,flips:h.flip,flipPct:h.decisive?rnd(100*h.flip/h.decisive):null,meanAbsoluteGapChange:h.observed?rnd(h.gapChange/h.observed):null,meanAbsoluteFutureGap:h.observed?rnd(h.absoluteFutureGap/h.observed):null,meanAbsoluteFutureValueDifference:h.observed?rnd(h.absoluteFutureNet/h.observed):null,meanAbsoluteRelativeReturnDifference:h.observed?rnd(h.relativeReturnGap/h.observed):null}))});
}
rows.sort((a,b)=>JSON.stringify([a.year,a.format,a.split,a.dimension,a.cohort]).localeCompare(JSON.stringify([b.year,b.format,b.split,b.dimension,b.cohort])));
const laterPickComparables=[...laterPickRatios].filter(([,g])=>g.n>=30).map(([k,g])=>{const [year,format,split,wait,exchangeType]=JSON.parse(k);const quantile=q=>{let n=0;for(let i=0;i<g.hist.length;i++){n+=g.hist[i];if(n>=Math.ceil(q*g.n))return i===201?'201%+':i+'–'+(i+1)+'%'}return null};return {year,format,split,wait,exchangeType,n:g.n,ratioP25:quantile(.25),ratioMedian:quantile(.5),ratioP75:quantile(.75)}});
const timingCohorts=[...timing].filter(([,g])=>g.n>=30).map(([k,g])=>{const [year,format,split,position,trend]=JSON.parse(k);return {year,format,split,position,trend,playerLegs:g.n,priced:g.priced,horizons:g.horizons.map(h=>({days:h.days,mature:h.mature,observed:h.observed,positive:h.positive,negative:h.negative,meanReturnPct:h.observed?rnd(h.returns/h.observed):null}))};});
const denominatorTotals={archiveEntries:0,validEntries:0,invalidEntries:0,pricedEntries:0,unpricedEntries:0,legacyInventoryOnly:0};
for(const c of census){denominatorTotals.archiveEntries+=c.entries;denominatorTotals.validEntries+=c.valid;denominatorTotals.invalidEntries+=c.invalid;denominatorTotals.pricedEntries+=c.priced;denominatorTotals.unpricedEntries+=c.missingPrice;denominatorTotals.legacyInventoryOnly+=c.legacyInventoryOnly;}
const denominators={...denominatorTotals,validPctOfArchive:rate(denominatorTotals.validEntries,denominatorTotals.archiveEntries),pricedPctOfArchive:rate(denominatorTotals.pricedEntries,denominatorTotals.archiveEntries),pricedPctOfValid:rate(denominatorTotals.pricedEntries,denominatorTotals.validEntries),unpricedPctOfValid:rate(denominatorTotals.unpricedEntries,denominatorTotals.validEntries),note:'Separate denominators: archiveEntries are every archived row scanned; validEntries are schema-valid package rows (legacyInventoryOnly excluded from price eligibility); pricedEntries have same-date positive prices on both sides; unpricedEntries are valid rows missing a price. Relative-timing qualified count additionally requires a prior-day baseline and non-weak spread and is reported under relativeTiming.counts, not here.'};
const result={schema:4,denominators,relativeTiming:relativeTiming.finish(),timingCohorts,timingMethod:'Every valid player trade leg, including mixed pick deals; prior-day price and 30-day momentum (rising ≥10%, falling ≤−10%, otherwise stable); 7/30/90-day observed returns, maturity and missing coverage. Buyer return is seller forgone return for the original player, not net package profit. No sampling or causal claims.',laterPickComparables,kind:'full-completed-trade-study',builtAt:new Date().toISOString(),inputFingerprints,inputSpans,communitySourceSha:approved?sha(approved):null,allowPickProxy,proxyValidation,census,rows,suppressed,scope:'Full per-season archive scan, not a sample. 2024–2026 only; prior-day additive KTC price and 90/365-day package retention (player-only), while bilateral relative timing also includes mixed player-and-pick packages with an assets dimension. Each archived entry enters relative timing once; counts are per-season archived entries and are not a cross-season unique transaction census. No selection uses future outcomes; missing pick prices, including unsupported later-round tokens, remain missing and are reported by asset mix. Base and prior prices use dated observations before the trade; future lookups use dated observations on or before the horizon cutoff, and horizons after the latest observation stay immature without a lookup. Pick prices exact year and format, mid-slot proxy, optional approved private community backfill. Optional explicit research-only premium pick proxy from matching base format; proxy coverage and same-date validation reported, no claim of observed older premium prices; pooled cohorts include proxy cases when enabled; no pick outcomes, causal effects, age-at-trade, roster or timeline grades inferred. League-hash split is for diagnostic separation, not proof of temporal or cross-season independence. Small cohorts suppressed; no model changes. R5+ means all rounds five and later. Later-pick comparables describe the known counterasset price as a percentage of the same draft-year fourth-round midpoint price; trade-selected exchange evidence, not independently observed later-pick prices. No automatic imputation.'};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out+'.tmp',JSON.stringify(result,null,2));fs.renameSync(out+'.tmp',out);
console.log('Full archive study: '+census.reduce((s,x)=>s+x.entries,0).toLocaleString()+' entries, '+census.reduce((s,x)=>s+x.priced,0).toLocaleString()+' priced, '+rows.length+' aggregate cohorts.');
