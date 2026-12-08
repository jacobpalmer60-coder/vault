#!/usr/bin/env node
'use strict';
// Exact local search of existing gzip archives, no new API calls or identifier export.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
const [directory,asset,opposite='',qbArg='any',outArg]=process.argv.slice(2);
const validAsset=x=>/^(?:[0-9]{1,24}|p20[0-9]{2}-[0-9]{1,2})$/.test(x);
if(!directory||!validAsset(asset)||opposite&&!validAsset(opposite)||asset===opposite||!['any','1','2'].includes(qbArg)||!outArg)throw Error('Usage: node scripts/market-history/search-completed-archive.js <raw-directory> <Sleeper asset ID or pYYYY-round> <opposite ID or empty> <any|1|2> <output.json>');
const out=path.resolve(outArg);if(!out.endsWith('.json'))throw Error('Output must be JSON');
const files=fs.readdirSync(directory).filter(x=>/^20[0-9]{2}\.json\.gz$/.test(x)&&Number(x.slice(0,4))>=2024).sort();
if(!files.length)throw Error('No 2024+ season archives found');
const matches=new Map(),years=[],started=Date.now(),CAP=200;
let raw=0,invalid=0,duplicates=0,conflicts=0;
for(const [i,file] of files.entries()){
 console.log('[archive '+(i+1)+'/'+files.length+'] Reading '+file);
 const d=JSON.parse(z.gunzipSync(fs.readFileSync(path.join(directory,file))));
 if(Number(d.season)!==Number(file.slice(0,4))||!d.trades||!d.leagues)throw Error('Invalid archive '+file);
 const total=Object.keys(d.trades).length,begin=Date.now();let done=0,last=0,n=0,excluded=0;
 for(const id in d.trades){
  done++;raw++;const now=Date.now();if(now-last>=10000||done===total){last=now;const seconds=Math.max(.001,(now-begin)/1000),speed=done/seconds;console.log(file+' '+done.toLocaleString()+'/'+total.toLocaleString()+' ('+(100*done/Math.max(1,total)).toFixed(1)+'%) · '+speed.toFixed(0)+'/s · '+seconds.toFixed(0)+'s elapsed · ETA '+((total-done)/speed).toFixed(0)+'s · '+n+' matches · '+excluded+' excluded')}
  const t=d.trades[id];if(!Array.isArray(t)||t.length<4){invalid++;excluded++;continue}
  const [date,l,a,b]=t,f=d.leagues[l];
  if(!Array.isArray(a)||!Array.isArray(b)||!a.length||!b.length||!Array.isArray(f)||f.length<4||![1,2].includes(f[0])||!f.slice(1,4).every(Number.isFinite)||!/^\d{4}-\d{2}-\d{2}$/.test(date)){invalid++;excluded++;continue}
  if(qbArg!=='any'&&f[0]!==Number(qbArg))continue;
  if(!((a.includes(asset)&&(!opposite||b.includes(opposite)))||(b.includes(asset)&&(!opposite||a.includes(opposite)))))continue;
  n++;
  // Identity stays local. If the same transaction occurs in multiple archives,
  // count an identical observation once; conflicting matching rows are withheld.
  const sides=[a.slice().sort(),b.slice().sort()].sort((x,y)=>JSON.stringify(x).localeCompare(JSON.stringify(y)));
  const row=[date,f.slice(0,4),sides[0],sides[1]],sig=JSON.stringify(row);
  const prev=matches.get(id);
  if(prev){duplicates++;if(prev.sig!==sig&&!prev.conflict){prev.conflict=true;conflicts++}}
  else matches.set(id,{sig,row,conflict:false});
 }
 years.push({archiveSeason:Number(file.slice(0,4)),scanned:done,matchingObservations:n,excluded});
}
let exact=0,straight=0;const samples=[];
for(const {row,conflict} of matches.values())if(!conflict){exact++;if(row[2].length===1&&row[3].length===1)straight++;samples.push(row);if(samples.length>CAP*2){samples.sort((a,b)=>b[0].localeCompare(a[0]));samples.length=CAP}}
samples.sort((a,b)=>b[0].localeCompare(a[0]));samples.length=Math.min(CAP,samples.length);
const result={schema:1,kind:'local-exact-archive-search',builtAt:new Date().toISOString(),query:{asset,opposite:opposite||null,qb:qbArg},coverage:{raw,invalid,duplicates,conflicts,years},matchingUniqueTransactions:exact,oneForOne:straight,examples:samples,limitations:['Exact within valid matching observations of supplied archives; conflicting matching duplicate rows withheld. A conflicting nonmatching duplicate is not detected.','No private league, manager or transaction identifiers exported. Examples are bounded to most recent 200. No trade-day price or acceptance prediction.']};
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out+'.tmp',JSON.stringify(result,null,2));fs.renameSync(out+'.tmp',out);console.log('Wrote '+out+' · '+exact+' unique matching trades · '+Math.round((Date.now()-started)/1000)+'s');
