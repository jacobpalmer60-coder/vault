#!/usr/bin/env node
// Runs AFTER encrypted release publication and crawler checkpoint save.
// All league-level keys are keyed hashes. Never log payloads, IDs or tokens.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),base='https://vault-historical-registry.jacob-palmer60.workers.dev/v1';
const pendingFile=path.join(root,'.registry-sync','pending.json');
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return d}};
const save=x=>{fs.mkdirSync(path.dirname(pendingFile),{recursive:true});const t=pendingFile+'.tmp';fs.writeFileSync(t,JSON.stringify(x),{mode:0o600});fs.renameSync(t,pendingFile)};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const now=Date.now(),day=new Date(now).toISOString().slice(0,10);
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const hex=/^[a-f0-9]{64}$/;
const configKey=process.env.REGISTRY_PLAN_KEY||'';
const rawKey=/^[a-f0-9]{64}$/i.test(configKey)?Buffer.from(configKey,'hex'):null;
const hmac=x=>crypto.createHmac('sha256',rawKey).update('vault-historical-registry-v1\0'+x).digest('hex');
let pending=read(pendingFile,[]);
if(!Array.isArray(pending))pending=[];
pending=pending.filter(x=>Array.isArray(x)&&x.length===2&&hex.test(x[0])&&Array.isArray(x[1])&&x[1].length===10&&hex.test(x[1][1]));
let token=null;
async function auth(){
 const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
 url.searchParams.set('audience','vault-historical-registry-v1');
 const r=await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('OIDC unavailable');const j=await r.json();if(!j.value)throw Error('OIDC unavailable');return j.value;
}
async function post(route,payload,retry=true){
 if(!token)token=await auth();
 const r=await fetch(base+route,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
 if(r.status===401&&retry){token=null;return post(route,payload,false)}
 if(!r.ok)throw Error('Registry '+route+' status '+r.status);
 return r.json();
}
let serial=0;
const batchId=()=>String(++serial)+'-'+crypto.randomBytes(8).toString('hex');
function manifest(){
 const gh=args=>cp.execFileSync('gh',['api','--paginate',...args],{encoding:'utf8',maxBuffer:16*1024*1024,timeout:45000,stdio:['ignore','pipe','ignore']}).trim().split('\n').filter(Boolean).map(x=>JSON.parse(x));
 const repo=process.env.GITHUB_REPOSITORY;
 if(repo!=='jacobpalmer60-coder/vault')throw Error('Unexpected repo');
 const releases=gh(['repos/'+repo+'/releases?per_page=100','--jq','.[] | {id,tag_name,draft}']).filter(x=>!x.draft);
 const rows=[];
 for(const release of releases){
   const tag=release.tag_name;
   if(!/^[A-Za-z0-9._-]{1,180}$/.test(tag))continue;
   const kind=tag==='sleeper-trades'?'raw-trades':tag==='sleeper-trades-backup'?'raw-backup':tag==='league-repair-plan-sealed'?'repair-plan':/^league-pull(?:-|$)/.test(tag)?'sealed-league':'research';
   for(const a of gh(['repos/'+repo+'/releases/'+release.id+'/assets?per_page=100','--jq','.[] | {id,name,size,updated_at,digest,state}'])){
     if(a.state!=='uploaded')continue;
     const season=a.name.match(/^(?:pull-)?(20\d\d)(?:[.-]|$)/)?.[1];
     rows.push([String(a.id),tag,a.name,a.size,a.updated_at,season?Number(season):null,kind,/^sha256:[a-f0-9]{64}$/.test(a.digest||'')?a.digest:null]);
   }
 }
 if(!rows.length||rows.length>2000||new Set(rows.map(x=>x[0])).size!==rows.length)throw Error('Invalid or oversized archive manifest');
 return rows;
}
async function main(){
 let planTag=null,all=[];
 const pfile=process.env.LEAGUE_REPAIR_PLAN,after=read(path.join(root,'.league-pull','state.json'),null),before=read(process.env.REGISTRY_BEFORE_FILE||'',null);
 if(rawKey&&pfile&&fs.existsSync(pfile)&&after?.repairPlan){
  const bytes=fs.readFileSync(pfile),digest=sha(bytes),plan=JSON.parse(zlib.gunzipSync(bytes));
  if(plan.schemaVersion===1&&after.repairPlan.digest===digest&&plan.seasons){
   planTag=hmac('plan:'+digest);
   const map=new Map(pending.map(x=>[x[0]+':'+x[1][0]+':'+x[1][1],x]));
   for(const [ys,tasks] of Object.entries(plan.seasons)){
    const y=Number(ys);if(!int(y,2024,2100))continue;
    const hist=after.repairPlan.history?.[ys]||{},done=new Set(hist.done||[]),skip=new Set(hist.skip||[]),retry=hist.retry||{};
    const sameBefore=before?.repairPlan?.digest===digest;
    const oldDone=new Set(sameBefore?before.repairPlan.history?.[ys]?.done||[]:[]);
    const exactArchive=process.env.REGISTRY_ARCHIVE_NAME;
    const confirmedArchive=exactArchive&&new RegExp('^pull-'+ys+'-w18-[0-9]+\\.bin$').test(exactArchive)&&before!==null;
    for(const [h,t] of Object.entries(tasks)){
     if(!/^[a-f0-9]{12}$/.test(h)||!Array.isArray(t)||t.length!==5||!int(t[0],0,127)||!int(t[1],0,262143)||!int(t[2],0,131071)||!int(t[4],0,1))continue;
     const key=hmac('league:'+ys+':'+h),status=done.has(h)?'collected':skip.has(h)?'unresolved':retry[h]?.after>now?'deferred':'planned';
     const attempt=int(retry[h]?.attempts,0,100000)?retry[h].attempts:0;
     const retryAt=int(retry[h]?.after,0,Number.MAX_SAFE_INTEGER)?retry[h].after:null;
     const row=[y,key,status,t[0],t[1],t[2],t[4],retryAt,attempt,null];
     // Only link newly completed checkpoints to the exact successfully uploaded shard.
     if(confirmedArchive&&done.has(h)&&!oldDone.has(h)){
      const linked=[...row];linked[9]=exactArchive;map.set(planTag+':'+y+':'+key,[planTag,linked]);
     }
     all.push({cursor:ys+':'+key,row});
    }
   }
   all.sort((a,b)=>a.cursor.localeCompare(b.cursor));pending=[...map.values()];
   if(pending.length>200000)throw Error('Registry pending capacity exceeded');
   save(pending);
  }
 }
 let state=await post('/state',{plan:planTag}),remaining=state.remaining,submitted=0;
 const sendRecords=async(tag,rows,cursor=null)=>{
   if(!rows.length)return;await post('/records',{plan:tag,rows,cursor,batch:batchId()});remaining-=rows.length;submitted+=rows.length;
 };
 const coverage=read(path.join(root,'data','market-history','historical-recovery-coverage.json'),null);
 if(coverage?.schemaVersion===3&&coverage.historical&&typeof coverage.generated==='string'){
  const rows=Object.entries(coverage.historical).filter(([y])=>Number(y)>=2024).map(([y,v])=>[Number(y),coverage.generated,Object.fromEntries(Object.entries(v).filter(([,n])=>int(n,0,100000000)))]);
  if(rows.length&&remaining>=rows.length){await post('/coverage',{rows,batch:batchId()});remaining-=rows.length}
 }
 // Send exact new archive links first; preserve unacknowledged links for later runs.
 let sent=0;
 while(pending.length&&remaining>0&&sent<1000){
   const tag=pending[0][0],chunk=pending.filter(x=>x[0]===tag).slice(0,Math.min(80,remaining,1000-sent));
   await sendRecords(tag,chunk.map(x=>x[1]));
   const keys=new Set(chunk.map(x=>x[0]+':'+x[1][0]+':'+x[1][1]));
   pending=pending.filter(x=>!keys.has(x[0]+':'+x[1][0]+':'+x[1][1]));save(pending);sent+=chunk.length;
 }
 // Refresh the catalog once a UTC day, only from a complete GitHub asset listing.
 if(state.archiveDay!==day&&remaining>=1000){
   const rows=manifest();
   if(remaining>=rows.length+200){
     for(let i=0;i<rows.length;i+=80){const part=rows.slice(i,i+80);await post('/archives',{rows:part,batch:batchId()});remaining-=part.length}
     await post('/finish-archives',{count:rows.length,batch:batchId()});remaining-=200;
   }
 }
 // Rotating bounded backfill of the existing repair plan, not a second Sleeper pull.
 // A cursor advances only in the same D1 transaction as acknowledged records.
 if(planTag&&all.length&&remaining>0){
   let start=all.findIndex(x=>x.cursor>state.cursor);if(start<0)start=0;
   const batch=all.slice(start,start+Math.min(400,remaining));
   for(let i=0;i<batch.length;i+=80){const part=batch.slice(i,i+80);await sendRecords(planTag,part.map(x=>x.row),part[part.length-1].cursor)}
 }
 console.log('Historical registry: '+submitted+' league rows submitted; '+pending.length+' exact archive links pending. No Sleeper requests.');
}
main().catch(()=>{console.error('Historical registry sync unavailable; original collector and encrypted checkpoint remain authoritative.');process.exitCode=1});
