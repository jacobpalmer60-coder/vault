// Lightweight public-data audits, never private research or live grading.
// Only scheduled invocations can write. All outbound targets are fixed.
const ORIGIN='https://jacobpalmer60-coder.github.io',BASE=ORIGIN+'/vault/';
const MAX=65536,PERIOD=900000,DAY=86400000;
const CHECKS=['crawl','recovery','market','valuation','archive','comparable','team-outcomes','website','model-checks','price-shadow','research-coverage','deploy-core','deploy-trade','deploy-coach','deploy-price-data','model-priorities'];
const count=x=>Number.isSafeInteger(x)&&x>=0;
const sum=o=>Object.values(o||{}).reduce((n,v)=>n+(count(v)?v:NaN),0);
function freshness(at,hours,now){
 const t=Date.parse(at);
 if(!Number.isFinite(t)||t>now+300000)return 'invalid';
 return now-t>hours*3600000?'stale':'ok';
}
const r=(state,detail,sourceAt=null,metric=null)=>({state,detail,sourceAt,metric});
async function small(file,base=BASE){
 const response=await fetch(base+file,{redirect:'manual',headers:{Accept:'application/json','User-Agent':'Vault-Control-Audit'},signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error('http '+response.status);
 const mime=response.headers.get('content-type')||'';
 if(!mime.includes('json')&&!(base==='https://raw.githubusercontent.com/jacobpalmer60-coder/vault/main/'&&mime.includes('text/plain')))throw Error('not json');
 if(Number(response.headers.get('content-length'))>MAX)throw Error('oversize');
 const reader=response.body?.getReader();if(!reader)throw Error('empty body');
 let n=0,s='',decoder=new TextDecoder();
 for(;;){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>MAX){await reader.cancel();throw Error('oversize')}s+=decoder.decode(v.value,{stream:true})}
 let doc;try{doc=JSON.parse(s+decoder.decode())}catch{throw Error('malformed JSON')}if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('invalid document');return doc;
}
async function exists(file,optional=false,html=false){
 const response=await fetch(BASE+file,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(7000)});
 if(response.status===404&&optional)return r('pending','Publication not available at this URL');
 if(!response.ok)return r('unavailable','HTTP '+response.status);
 const type=response.headers.get('content-type')||'';
 if(!(html?type.includes('html'):type.includes('json')))return r('invalid','Unexpected content type');
 return r('available','HTTP publication reachable; contents and source age not validated',null,null);
}
const FORMATS=['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'];
const codeFiles={'deploy-core':'vault-core.js','deploy-trade':'trade.html','deploy-coach':'coach.js','deploy-price-data':'data/grade-values.json'};
async function digest(url){
 const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(7000),headers:{'Cache-Control':'no-cache'}});
 if(!response.ok)throw Error('http '+response.status);
 const cap=1048576,reader=response.body?.getReader();
 if(!reader||Number(response.headers.get('content-length'))>cap)throw Error('oversize');
 const chunks=[];let size=0;
 for(;;){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>cap){await reader.cancel();throw Error('oversize')}chunks.push(v.value)}
 const bytes=new Uint8Array(size);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.length}
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function optionalSmall(file){
 try{return await small(file)}catch(e){if(e.message==='http 404')return null;throw e}
}
async function audit(key,now){
 const year=new Date(now).getUTCFullYear();
 if(key==='valuation'){
  const d=await small('data/grade-values.json');
  if(!d.formats||Object.keys(d.formats).length!==6||!FORMATS.every(f=>d.formats[f]&&typeof d.formats[f]==='object'&&!Array.isArray(d.formats[f])&&Object.keys(d.formats[f]).length>0))return r('invalid','Missing or malformed grade-price format');
  let total=0,extreme=0;
  for(const f of FORMATS)for(const [k,v] of Object.entries(d.formats[f])){
   if(!/^(n:.+|k:20[0-9]{2}-[0-9]+)$/.test(k)||!Number.isFinite(v)||v<=-100)return r('invalid','Invalid grade premium key or nonpositive multiplier');
   total++;if(Math.abs(v)>=100)extreme++;
  }
  const state=freshness(d.updated,30,now);
  return r(state==='ok'&&extreme?'review':state,'Six format tables structurally valid; '+extreme+' of '+total+' premiums have absolute adjustment ≥100% (review, not automatic error)',String(d.updated||'').slice(0,40),extreme);
 }
 if(Object.hasOwn(codeFiles,key)){
  const file=codeFiles[key],raw='https://raw.githubusercontent.com/jacobpalmer60-coder/vault/main/'+file;
  const [published,source]=await Promise.all([digest(BASE+file),digest(raw)]);
  return r(published===source?'ok':'review',published===source?'Published bytes match GitHub main · SHA-256 '+source.slice(0,16):'Published bytes differ from GitHub main; deployment may be propagating · live '+published.slice(0,12)+' / main '+source.slice(0,12));
 }
 if(key==='price-shadow'){
  const d=await optionalSmall('data/market-history/control-price-shadow.json');
  if(!d)return r('pending','Prospective aggregate not yet published');
  if(d.schema!==1||d.kind!=='control-price-shadow'||!['sf','oneQB'].every(f=>count(d.formats?.[f]?.n)&&count(d.formats[f].days)&&typeof d.formats[f].eligible==='boolean'&&typeof d.formats[f].package?.eligible==='boolean'))return r('invalid','Malformed prospective research summary');
  const state=freshness(d.generated,48,now),a=d.formats.sf,b=d.formats.oneQB;
  const ready=[a,b].filter(x=>x.eligible).length,packages=[a,b].filter(x=>x.package.eligible).length;
  return r(state==='ok'&&(ready<2||packages<2)?'review':state,'Price gates '+ready+'/2; package gates '+packages+'/2; SF n='+a.n+', 1QB n='+b.n+'. Completed-price parity only; no automatic promotion.',String(d.generated||'').slice(0,40),a.n+b.n);
 }
 if(key==='model-priorities'){
  const d=await optionalSmall('data/market-history/control-model-priorities.json');
  if(!d)return r('pending','Model research backlog not published');
  if(d.schema!==1||d.kind!=='control-model-priorities'||!Array.isArray(d.priorities)||!Array.isArray(d.cohorts)||!Array.isArray(d.gradeFormats)||d.priorities.some(x=>!['review','invalid','pending'].includes(x.state))||d.cohorts.some(x=>!count(x.crawled)||!count(x.priced)||x.priced>x.crawled||x.excluded!==x.crawled-x.priced))return r('invalid','Malformed model priority report');
  const states=[freshness(d.builtAt,24,now),freshness(d.sourceAt?.market,24,now),freshness(d.sourceAt?.grade,30,now),freshness(d.sourceAt?.recovery,6,now)];
  const n=d.priorities.filter(x=>x.state==='review').length,p=d.priorities.filter(x=>x.state==='pending').length,i=d.priorities.filter(x=>x.state==='invalid').length;
  return r(i||states.includes('invalid')?'invalid':states.includes('stale')?'stale':n||p?'review':'ok',n+' review leads; '+p+' missing evidence items; '+i+' integrity issues. See the model research backlog for details. No automatic formula changes.',String(d.builtAt||'').slice(0,40),n);
 }
 if(key==='research-coverage'){
  const d=await optionalSmall('data/market-history/control-research-summary.json');
  if(!d)return r('pending','Compact historical research audit not yet published');
  if(d.schema!==1||d.kind!=='control-research-summary'||!Array.isArray(d.comparables)||!Array.isArray(d.issues)||d.comparables.some(x=>!count(x.sample)||!count(x.priced)||x.priced>x.sample||!Array.isArray(x.observed)||!x.observed.every(count)))return r('invalid','Malformed historical coverage summary');
  const state=freshness(d.builtAt,8*24,now),observed=d.comparables.reduce((n,x)=>n+(x.observed[1]||0),0),missing=d.comparables.length<(year-2023)*6||!d.team?.cohorts;
  return r(state==='ok'&&(missing||d.issues.length)?'review':state,d.comparables.length+' format-season samples; '+observed+' observed 365-day player-package outcomes; '+(d.team?.cohorts||0)+' team outcome cohorts; '+d.issues.length+' coverage issues. Timeline and roster prediction remain unverified.',String(d.builtAt||'').slice(0,40),observed);
 }
 if(key==='archive')return exists('data/market-history/archive-lookup/'+year+'.json',true);
 if(key==='comparable')return exists('data/market-history/comparables/'+year+'.json',true);
 if(key==='team-outcomes')return exists('data/market-history/team-outcomes.json',true);
 if(key==='website')return exists('status.html',false,true);
 if(key==='model-checks'){
  const d=await small('repos/jacobpalmer60-coder/vault/actions/workflows/check-site.yml/runs?per_page=1&status=completed','https://api.github.com/'),v=d.workflow_runs?.[0];
  if(!v)return r('pending','No completed code-check workflow returned');
  const sha=/^[a-f0-9]{40}$/.test(v.head_sha||'')?v.head_sha.slice(0,8):'unknown';
  const state=v.conclusion==='success'?'ok':v.conclusion==='cancelled'||v.conclusion==='skipped'?'pending':'invalid';
  const conclusion=['success','failure','cancelled','skipped','timed_out','action_required','neutral','stale'].includes(v.conclusion)?v.conclusion:'unknown';
  return r(state,'Latest completed code-check workflow: '+conclusion+' · commit '+sha+'; not proof of live deployment or predictive accuracy',String(v.updated_at||'').slice(0,40));
 }
 if(key==='crawl'){
  const d=await small('data/market-history/crawl-stats.json'),total=d.totals?.trades;
  if(!count(total)||!d.seasons||!Object.values(d.seasons).every(s=>count(s.trades))||sum(Object.fromEntries(Object.entries(d.seasons).map(([k,v])=>[k,v.trades])))!==total)return r('invalid','Published season counts do not reconcile to trade total');
  const state=freshness(d.updated,6,now);
  return r(state,state==='ok'?'Published trade totals reconcile':'Trade totals reconcile; source timestamp stale or invalid',String(d.updated||'').slice(0,40),total);
 }
 if(key==='recovery'){
  const d=await small('data/market-history/historical-recovery-coverage.json'),rows=Object.values(d.historical||{});
  if(!rows.length||!rows.every(s=>count(s.planned)&&count(s.completed)&&count(s.remainingTarget)&&s.completed<=s.planned&&s.completed+s.remainingTarget===s.planned))return r('invalid','Recovery counts do not reconcile');
  const left=rows.reduce((n,x)=>n+x.remainingTarget,0),state=freshness(d.generated,6,now);
  return r(state,state==='ok'?'Recovery accounting reconciles; collected is not verified':'Recovery counts reconcile; source timestamp stale or invalid',String(d.generated||'').slice(0,40),left);
 }
 if(key==='market'){
  const file='data/market-history/trade-lab-current.json';let d,usedFallback=false;
  try{d=await small(file)}catch{d=await small(file,'https://raw.githubusercontent.com/jacobpalmer60-coder/vault/main/');usedFallback=true}
  const formats=Object.values(d.formats||{});
  if(d.schemaVersion!==1||!count(d.crawled)||!count(d.priced)||d.priced>d.crawled||formats.length!==6||!formats.every(f=>count(f.crawled)&&count(f.priced)&&f.priced<=f.crawled)||formats.reduce((n,x)=>n+x.crawled,0)!==d.crawled||formats.reduce((n,x)=>n+x.priced,0)!==d.priced)return r('invalid','Market totals or format counts do not reconcile');
  if(d.pricingCoverage?.status==='complete'&&sum(d.pricingCoverage.byReason)!==d.crawled-d.priced)return r('invalid','Unpriced reason counts do not reconcile');
  const state=freshness(d.sourceUpdated,24,now);
  return r(state==='ok'&&usedFallback?'review':state,(usedFallback?'GitHub main fallback; published Pages source unavailable or invalid. ':'')+(state==='ok'?'Six-format pricing counts reconcile':'Pricing counts reconcile; source timestamp stale or invalid'),String(d.sourceUpdated||'').slice(0,40),d.priced);
 }
 return r('invalid','Unknown audit');
}
async function run(env,scheduledTime){
 const now=Date.now(),slot=Math.floor(scheduledTime/PERIOD),key=CHECKS[slot%CHECKS.length],day=Math.floor(scheduledTime/DAY),utc=new Date(day*DAY).toISOString().slice(0,10);
 let v;try{v=await audit(key,now)}catch(e){const message=String(e.message||'');v=r('unavailable',/^http \d+$/.test(message)?message:message==='oversize'?'Summary exceeds safe parsing limit':message==='not json'?'Unexpected response content type':message==='malformed JSON'||message==='invalid document'?'Malformed JSON document':e.name==='TimeoutError'||e.name==='AbortError'?'Source request timed out':'Source fetch or response read failed')}
 const checked=Date.now(),duration=checked-now;
 // Latest and one daily observation per check, rolling 30-day slots.
 // Older stored observation timestamps cannot overwrite newer ones.
 await env.DB.batch([
  env.DB.prepare('INSERT INTO audit_latest VALUES (?,?,?,?,?,?,?) ON CONFLICT(check_id) DO UPDATE SET checked_at=excluded.checked_at,state=excluded.state,detail=excluded.detail,source_at=excluded.source_at,metric=excluded.metric,duration_ms=excluded.duration_ms WHERE excluded.checked_at>=audit_latest.checked_at').bind(key,checked,v.state,v.detail,v.sourceAt,v.metric,duration),
  env.DB.prepare('INSERT INTO audit_daily VALUES (?,?,?,?,?,?) ON CONFLICT(check_id,day_slot) DO UPDATE SET utc_day=excluded.utc_day,checked_at=excluded.checked_at,state=excluded.state,metric=excluded.metric WHERE excluded.checked_at>=audit_daily.checked_at').bind(key,day%30,utc,checked,v.state,v.metric)
 ]);
}
export default {
 async scheduled(event,env,ctx){ctx.waitUntil(run(env,event.scheduledTime))},
 async fetch(request,env,ctx){
  const url=new URL(request.url),origin=request.headers.get('origin'),headers={'Access-Control-Allow-Origin':ORIGIN,'Vary':'Origin','Content-Type':'application/json','Cache-Control':'no-store'};
  const answer=(status,body)=>new Response(JSON.stringify(body),{status,headers});
  if(origin&&origin!==ORIGIN)return answer(403,{error:'origin'});
  if(request.method!=='GET'||url.search||url.pathname!=='/v1/status')return answer(404,{error:'fixed read-only route'});
  const cacheKey=new Request(url.origin+'/v1/status'),cache=caches.default;
  try{const hit=await cache.match(cacheKey);if(hit)return hit}catch{}
  try{
   const now=Date.now(),cutoff=new Date(now-7*DAY).toISOString().slice(0,10);
   const [latest,daily]=await env.DB.batch([env.DB.prepare('SELECT check_id,checked_at,state,detail,source_at,metric,duration_ms FROM audit_latest ORDER BY check_id LIMIT 16'),env.DB.prepare('SELECT check_id,utc_day,checked_at,state,metric FROM audit_daily WHERE utc_day>=? ORDER BY utc_day,check_id LIMIT 128').bind(cutoff)]);
   const response=new Response(JSON.stringify({schema:1,generatedAt:new Date(now).toISOString(),checks:latest.results||[],history:daily.results||[],expected:CHECKS,intervalMinutes:240,retentionDays:30,budget:{scheduledInvocationsPerDay:96,logicalWritesPerDay:192,maxOriginRequestsPerInvocation:2,maxRetainedDailyRows:480,accountUsage:'not measured'}}),{headers:{...headers,'Cache-Control':'public, max-age=300'}});
   ctx.waitUntil(cache.put(cacheKey,response.clone()).catch(()=>{}));return response;
  }catch{return answer(503,{error:'audit data unavailable'})}
 }
};
