// Lightweight public-data audits, never private research or live grading.
// Only scheduled invocations can write. All outbound targets are fixed.
const ORIGIN='https://jacobpalmer60-coder.github.io',BASE=ORIGIN+'/vault/';
const MAX=65536,PERIOD=900000,DAY=86400000;
const CHECKS=['crawl','recovery','market','valuation','archive','comparable','team-outcomes','website','model-checks'];
const count=x=>Number.isSafeInteger(x)&&x>=0;
const sum=o=>Object.values(o||{}).reduce((n,v)=>n+(count(v)?v:NaN),0);
function freshness(at,hours,now){
 const t=Date.parse(at);
 if(!Number.isFinite(t)||t>now+300000)return 'invalid';
 return now-t>hours*3600000?'stale':'ok';
}
const r=(state,detail,sourceAt=null,metric=null)=>({state,detail,sourceAt,metric});
async function small(file,base=BASE){
 const response=await fetch(base+file,{redirect:'error',headers:{Accept:'application/json','User-Agent':'Vault-Control-Audit'},signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error('http '+response.status);
 if(!response.headers.get('content-type')?.includes('json'))throw Error('not json');
 if(Number(response.headers.get('content-length'))>MAX)throw Error('oversize');
 const reader=response.body?.getReader();if(!reader)throw Error('empty body');
 let n=0,s='',decoder=new TextDecoder();
 for(;;){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>MAX){await reader.cancel();throw Error('oversize')}s+=decoder.decode(v.value,{stream:true})}
 const doc=JSON.parse(s+decoder.decode());if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('invalid document');return doc;
}
async function exists(file,optional=false,html=false){
 const response=await fetch(BASE+file,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(7000)});
 if(response.status===404&&optional)return r('pending','Publication not available at this URL');
 if(!response.ok)return r('unavailable','HTTP '+response.status);
 const type=response.headers.get('content-type')||'';
 if(!(html?type.includes('html'):type.includes('json')))return r('invalid','Unexpected content type');
 return r('available','HTTP publication reachable; contents and source age not validated',null,null);
}
async function audit(key,now){
 const year=new Date(now).getUTCFullYear();
 if(key==='valuation')return exists('data/grade-values.json');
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
  const d=await small('data/market-history/trade-lab-current.json'),formats=Object.values(d.formats||{});
  if(d.schemaVersion!==1||!count(d.crawled)||!count(d.priced)||d.priced>d.crawled||formats.length!==6||!formats.every(f=>count(f.crawled)&&count(f.priced)&&f.priced<=f.crawled)||formats.reduce((n,x)=>n+x.crawled,0)!==d.crawled||formats.reduce((n,x)=>n+x.priced,0)!==d.priced)return r('invalid','Market totals or format counts do not reconcile');
  if(d.pricingCoverage?.status==='complete'&&sum(d.pricingCoverage.byReason)!==d.crawled-d.priced)return r('invalid','Unpriced reason counts do not reconcile');
  const state=freshness(d.sourceUpdated,24,now);
  return r(state,state==='ok'?'Six-format pricing counts reconcile':'Pricing counts reconcile; source timestamp stale or invalid',String(d.sourceUpdated||'').slice(0,40),d.priced);
 }
 return r('invalid','Unknown audit');
}
async function run(env,scheduledTime){
 const now=Date.now(),slot=Math.floor(scheduledTime/PERIOD),key=CHECKS[slot%CHECKS.length],day=Math.floor(scheduledTime/DAY),utc=new Date(day*DAY).toISOString().slice(0,10);
 let v;try{v=await audit(key,now)}catch(e){const message=String(e.message||'');v=r('unavailable',/^http \d+$/.test(message)?message:message==='oversize'?'Summary exceeds safe parsing limit':'Source unavailable or invalid JSON')}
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
   const [latest,daily]=await env.DB.batch([env.DB.prepare('SELECT check_id,checked_at,state,detail,source_at,metric,duration_ms FROM audit_latest ORDER BY check_id LIMIT 9'),env.DB.prepare('SELECT check_id,utc_day,checked_at,state,metric FROM audit_daily WHERE utc_day>=? ORDER BY utc_day,check_id LIMIT 72').bind(cutoff)]);
   const response=new Response(JSON.stringify({schema:1,generatedAt:new Date(now).toISOString(),checks:latest.results||[],history:daily.results||[],expected:CHECKS,intervalMinutes:135,retentionDays:30}),{headers:{...headers,'Cache-Control':'public, max-age=300'}});
   ctx.waitUntil(cache.put(cacheKey,response.clone()).catch(()=>{}));return response;
  }catch{return answer(503,{error:'audit data unavailable'})}
 }
};
