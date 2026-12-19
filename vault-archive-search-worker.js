/* Search user-selected public archive files locally. No fetch or uploads. */
'use strict';
const MAX_COMPRESSED=100*1024*1024,MAX_INFLATED=512*1024*1024,MAX_CANDIDATES=1000000,MAX_EXAMPLES=200;
const asset=x=>typeof x==='string'&&/^(?:[0-9]{1,24}|p20[0-9]{2}-[0-9]{1,2})$/.test(x);
function rowOf(t,leagues){
 if(!Array.isArray(t)||t.length<4)return null;
 const [date,l,a,b]=t,f=leagues[l];
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!Array.isArray(f)||f.length<4||![1,2].includes(f[0])||!f.slice(1,4).every(Number.isFinite)||!Array.isArray(a)||!Array.isArray(b)||!a.length||!b.length||!a.every(asset)||!b.every(asset))return null;
 const sides=[a.slice().sort(),b.slice().sort()].sort((x,y)=>JSON.stringify(x).localeCompare(JSON.stringify(y)));
 return [date,f.slice(0,4),...sides];
}
const send=(id,phase,extra={})=>self.postMessage({id,kind:'progress',phase,...extra});
let token=0, pendingRead=null;
function readChunk(id,index,offset,end){
 return new Promise(resolve=>{
  pendingRead={id,token:++token,resolve};
  self.postMessage({kind:'read',id,token,index,offset,end});
 });
}
async function decode(file,id,phase){
 if(file.size>MAX_COMPRESSED)throw Error('Archive exceeds 100 MiB compressed; use the owner-local SQLite index for larger files.');
 send(id,phase+' · '+file.name+' · decompressing');
 // Read one bounded slice at a time. This also avoids relying on a
 // transferred File's native stream implementation in WebKit workers.
 let offset=0;
 const source=new ReadableStream({async pull(controller){
  if(offset>=file.size){controller.close();return}
  const end=Math.min(file.size,offset+256*1024);
  const chunk=new Uint8Array(await readChunk(id,file.index,offset,end));
  if(chunk.byteLength!==end-offset)throw Error('Incomplete archive input');
  offset=end;controller.enqueue(chunk);
 }});
 const reader=source.pipeThrough(new DecompressionStream('gzip')).getReader(),decoder=new TextDecoder(),parts=[];
 let bytes=0,last=performance.now();
 try{
  for(;;){const r=await reader.read();if(r.done)break;bytes+=r.value.byteLength;
   if(bytes>MAX_INFLATED)throw Error('Archive exceeds 512 MiB decoded; use the owner-local SQLite index.');
   parts.push(decoder.decode(r.value,{stream:true}));
   if(performance.now()-last>=10000){last=performance.now();send(id,phase+' · '+file.name+' · decoding',{decodedMiB:Math.round(bytes/1048576)})}
  }
  parts.push(decoder.decode());send(id,phase+' · '+file.name+' · parsing archive');
  const text=parts.join('');parts.length=0;const d=JSON.parse(text);
  if(Number(d.season)!==Number(file.name.slice(0,4))||Array.isArray(d.trades)||!d.trades||typeof d.trades!=='object'||!d.leagues||typeof d.leagues!=='object')throw Error('Archive schema does not match '+file.name);
  return d;
 }catch(error){
  if(bytes>MAX_INFLATED)throw error;
  throw Error('Cannot read '+file.name+' ('+error.name+', '+bytes+' decoded bytes). Download it again and retry.');
 }finally{try{await reader.cancel()}catch{}}
}
function progress(id,phase,total){const start=performance.now();let last=0;return (n,extra={})=>{const t=performance.now();if(n!==total&&t-last<10000)return;last=t;const elapsed=Math.max(.001,(t-start)/1000),rate=n/elapsed;send(id,phase,{done:n,total,elapsed:Math.round(elapsed),rate:Math.round(rate),eta:rate?Math.round((total-n)/rate):null,...extra})}}
self.onmessage=async({data:m})=>{
 const id=m?.id;
 if(m?.kind==='chunk'){
  if(pendingRead && id===pendingRead.id && m.token===pendingRead.token){
   const {resolve}=pendingRead;pendingRead=null;resolve(m.bytes);
  }
  return;
 }
 try{
  if(m?.kind!=='search'||!asset(m.asset)||(m.opposite&&!asset(m.opposite))||m.asset===m.opposite||!['any','1','2'].includes(m.qb)||!Array.isArray(m.files)||!m.files.length||m.files.length>12)throw Error('Choose valid assets, QB format and archive files.');
  if(typeof DecompressionStream==='undefined')throw Error('Browser does not support gzip streams; use the local Node search.');
  const files=m.files.slice().sort((a,b)=>a.name.localeCompare(b.name));
  if(files.some(f=>!/^20[0-9]{2}\.json\.gz$/.test(f.name)||Number(f.name.slice(0,4))<2024)||new Set(files.map(f=>f.name)).size!==files.length)throw Error('Choose distinct YYYY.json.gz season archives from 2024 onward.');
  const candidates=new Map(),coverage={raw:0,invalid:0,duplicates:0,conflicts:0,years:[]},started=performance.now();
  for(const [i,file] of files.entries()){
   let d=await decode(file,id,'Scan '+(i+1)+'/'+files.length);
   const total=Object.keys(d.trades).length,report=progress(id,'Scan '+file.name,total);let n=0,matches=0,invalid=0;
   for(const k in d.trades){n++;coverage.raw++;const t=d.trades[k];
    // Most rows do not involve the selected asset. Validate only candidates
    // here; the total is explicitly a raw observation count, not valid count.
    const a=t?.[2],b=t?.[3],f=d.leagues[t?.[1]];
    if(!Array.isArray(a)||!Array.isArray(b)||!Array.isArray(f)){invalid++;coverage.invalid++;report(n,{matches,invalid});continue}
    if((m.qb==='any'||Number(m.qb)===f[0])&&((a.includes(m.asset)&&(!m.opposite||b.includes(m.opposite)))||(b.includes(m.asset)&&(!m.opposite||a.includes(m.opposite))))){
     const row=rowOf(t,d.leagues);
     if(!row){invalid++;coverage.invalid++}
     else{matches++;const sig=JSON.stringify(row);const prior=candidates.get(k);if(prior){if(prior.sig!==sig)prior.conflict=true}else candidates.set(k,{sig,row,conflict:false,observations:0});
      if(candidates.size>MAX_CANDIDATES)throw Error('More than one million candidate IDs; narrow the search or use the local SQLite index.')}
    }
    report(n,{matches,invalid});
   }
   coverage.years.push({archiveSeason:Number(file.name.slice(0,4)),scanned:n,matchingObservations:matches,excludedDuringScan:invalid});
   d=null;
  }
  // Reconcile every observation of each candidate across ALL selected archives.
  // This catches nonmatching and malformed duplicate rows as well as matches.
  if(files.length>1&&candidates.size){
   for(const [i,file] of files.entries()){
    let d=await decode(file,id,'Reconcile '+(i+1)+'/'+files.length),n=0;const report=progress(id,'Reconcile '+file.name,candidates.size);
    for(const [k,c] of candidates){
     n++;if(Object.hasOwn(d.trades,k)){c.observations++;const row=rowOf(d.trades[k],d.leagues);if(!row||JSON.stringify(row)!==c.sig)c.conflict=true}
     report(n);
    }
    d=null;
   }
  }else for(const c of candidates.values())c.observations=1;
  let exact=0,oneForOne=0,examples=[];
  for(const c of candidates.values()){
   coverage.duplicates+=Math.max(0,c.observations-1);
   if(c.conflict||!c.observations){coverage.conflicts++;continue}
   exact++;if(c.row[2].length===1&&c.row[3].length===1)oneForOne++;
   examples.push(c.row);if(examples.length>2*MAX_EXAMPLES){examples.sort((a,b)=>b[0].localeCompare(a[0]));examples.length=MAX_EXAMPLES}
  }
  examples.sort((a,b)=>b[0].localeCompare(a[0]));examples.length=Math.min(MAX_EXAMPLES,examples.length);
  self.postMessage({id,kind:'result',report:{schema:1,kind:'local-exact-archive-search',builtAt:new Date().toISOString(),query:{asset:m.asset,opposite:m.opposite||null,qb:m.qb},coverage,matchingUniqueTransactions:exact,oneForOne,examples,limitations:['Exact within supplied selected snapshots; all observations of matching candidate IDs reconciled; conflicting candidates withheld. Exclusions count detected malformed rows, not a full validation of nonmatching rows.','Examples limited to 200 newest. No transaction, league or manager identifiers exported. Files processed on this device only.'],elapsedSeconds:Math.round((performance.now()-started)/1000)}});
 }catch(e){self.postMessage({id,kind:'error',message:String(e.message||'Local archive search failed').slice(0,220)})}
};
