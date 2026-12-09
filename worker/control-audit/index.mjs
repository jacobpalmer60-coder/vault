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
const RAW='https://raw.githubusercontent.com/jacobpalmer60-coder/vault/main/';
async function blobHash(bytes){
 const prefix=new TextEncoder().encode('blob '+bytes.length+'\0'),input=new Uint8Array(prefix.length+bytes.length);input.set(prefix);input.set(bytes,prefix.length);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',input)),x=>x.toString(16).padStart(2,'0')).join('');
}
function sourcePath(key,year){
 const root='data/market-history/';
 return {crawl:root+'crawl-stats.json',recovery:root+'historical-recovery-coverage.json',market:root+'trade-lab-current.json',valuation:'data/grade-values.json',archive:root+'archive-lookup/'+year+'.json',comparable:root+'comparables/'+year+'.json','team-outcomes':root+'team-outcomes.json',website:'status.html','price-shadow':root+'control-price-shadow.json','research-coverage':root+'control-research-summary.json','deploy-core':'vault-core.js','deploy-trade':'trade.html','deploy-coach':'coach.js','deploy-price-data':'data/grade-values.json','model-priorities':root+'control-model-priorities.json'}[key]||null;
}
const manifestPath='data/market-history/control-source-manifest.json';
function validateManifest(d,now){
 const year=new Date(now).getUTCFullYear();
 if(d?.schema!==1||d.year!==year||!d.files||typeof d.files!=='object'||Array.isArray(d.files))throw Error('Invalid source manifest');
 for(const k of CHECKS){const p=sourcePath(k,year);if(p&&(!Object.hasOwn(d.files,p)||(d.files[p]!==null&&!/^[a-f0-9]{40}$/.test(d.files[p]))))throw Error('Incomplete source manifest')}
 const v=d.modelCheck;if(v!==null&&(!v||!Number.isSafeInteger(v.id)||!/^[a-f0-9]{40}$/.test(v.sha)||typeof v.conclusion!=='string'||!Number.isFinite(Date.parse(v.updatedAt))))throw Error('Invalid code-check receipt');
 return d;
}
function fingerprint(key,m){
 if(!m)return null;
 if(key==='model-checks')return m.modelCheck?'run:'+m.modelCheck.id+':'+m.modelCheck.conclusion+':'+m.modelCheck.updatedAt:null;
 const p=sourcePath(key,m.year);return p?'file:'+p+':'+(m.files[p]??'missing'):null;
}
const OPTIONAL=new Set(['archive','comparable','team-outcomes','price-shadow','research-coverage','model-priorities']);
const absent=(key,m)=>m&&OPTIONAL.has(key)&&m.files[sourcePath(key,m.year)]===null;
async function small(file,base=BASE,expected=null){
 const response=await fetch(base+file,{redirect:'manual',headers:{Accept:'application/json','User-Agent':'Vault-Control-Audit','Cache-Control':'no-cache'},signal:AbortSignal.timeout(7000)});
 if(!response.ok)throw Error('http '+response.status);
 const mime=response.headers.get('content-type')||'';
 if(!mime.includes('json')&&!(base==='https://raw.githubusercontent.com/jacobpalmer60-coder/vault/main/'&&mime.includes('text/plain')))throw Error('not json');
 if(Number(response.headers.get('content-length'))>MAX)throw Error('oversize');
 const reader=response.body?.getReader();if(!reader)throw Error('empty body');
 let n=0,s='',decoder=new TextDecoder();
 for(;;){const v=await reader.read();if(v.done)break;n+=v.value.byteLength;if(n>MAX){await reader.cancel();throw Error('oversize')}s+=decoder.decode(v.value,{stream:true})}
 s+=decoder.decode();if(expected&&await blobHash(new TextEncoder().encode(s))!==expected)throw Error('source version not published');
 let doc;try{doc=JSON.parse(s)}catch{throw Error('malformed JSON')}if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('invalid document');return doc;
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
async function digest(url,expected=null){
 const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(7000),headers:{'Cache-Control':'no-cache'}});
 if(!response.ok)throw Error('http '+response.status);
 const cap=1048576,reader=response.body?.getReader();
 if(!reader||Number(response.headers.get('content-length'))>cap)throw Error('oversize');
 const chunks=[];let size=0;
 for(;;){const v=await reader.read();if(v.done)break;size+=v.value.byteLength;if(size>cap){await reader.cancel();throw Error('oversize')}chunks.push(v.value)}
 const bytes=new Uint8Array(size);let p=0;for(const c of chunks){bytes.set(c,p);p+=c.length}
 if(expected&&await blobHash(bytes)!==expected)throw Error('source version not published');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function optionalSmall(file){
 try{return await small(file)}catch(e){if(e.message==='http 404')return null;throw e}
}
async function audit(key,now,manifest=null){
 const year=new Date(now).getUTCFullYear(),path=sourcePath(key,year),expected=manifest?.files[path]||null;
 const read=(file,base=BASE)=>small(file,base,expected);
 const optionalRead=async file=>{try{return await read(file)}catch(e){if(e.message==='http 404'&&!expected)return null;throw e}};
 if(absent(key,manifest))return r('pending','Source manifest confirms publication is absent; waiting for a new file identity');
 if(manifest&&path&&manifest.files[path]===null)return r('invalid','Required source is absent from GitHub main');
 const reachable=async(file,html=false)=>{
  const v=await exists(file,!expected&&!html,html);
  if(expected&&v.state==='unavailable'&&v.detail==='HTTP 404')return r('audit-error','Source version exists on GitHub; Pages publication not reachable yet');
  return v;
 };
 if(key==='valuation'){
  const d=await read('data/grade-values.json');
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
  const [published,source]=await Promise.all([digest(BASE+file),digest(raw,expected)]);
  return r(published===source?'ok':'review',published===source?'Published bytes match GitHub main · SHA-256 '+source.slice(0,16):'Published bytes differ from GitHub main; deployment may be propagating · live '+published.slice(0,12)+' / main '+source.slice(0,12));
 }
 if(key==='price-shadow'){
  const d=await optionalRead('data/market-history/control-price-shadow.json');
  if(!d)return r('pending','Prospective aggregate not yet published');
  if(d.schema!==1||d.kind!=='control-price-shadow'||!['sf','oneQB'].every(f=>count(d.formats?.[f]?.n)&&count(d.formats[f].days)&&typeof d.formats[f].eligible==='boolean'&&typeof d.formats[f].package?.eligible==='boolean'))return r('invalid','Malformed prospective research summary');
  const state=freshness(d.generated,48,now),a=d.formats.sf,b=d.formats.oneQB;
  const ready=[a,b].filter(x=>x.eligible).length,packages=[a,b].filter(x=>x.package.eligible).length;
  return r(state==='ok'&&(ready<2||packages<2)?'review':state,'Price gates '+ready+'/2; package gates '+packages+'/2; SF n='+a.n+', 1QB n='+b.n+'. Completed-price parity only; no automatic promotion.',String(d.generated||'').slice(0,40),a.n+b.n);
 }
 if(key==='model-priorities'){
  const d=await optionalRead('data/market-history/control-model-priorities.json');
  if(!d)return r('pending','Model research backlog not published');
  if(d.schema!==1||d.kind!=='control-model-priorities'||!Array.isArray(d.priorities)||!Array.isArray(d.cohorts)||!Array.isArray(d.gradeFormats)||d.priorities.some(x=>!['review','invalid','pending'].includes(x.state))||d.cohorts.some(x=>!count(x.crawled)||!count(x.priced)||x.priced>x.crawled||x.excluded!==x.crawled-x.priced))return r('invalid','Malformed model priority report');
  const states=[freshness(d.builtAt,24,now),freshness(d.sourceAt?.market,24,now),freshness(d.sourceAt?.grade,30,now),freshness(d.sourceAt?.recovery,6,now)];
  const n=d.priorities.filter(x=>x.state==='review').length,p=d.priorities.filter(x=>x.state==='pending').length,i=d.priorities.filter(x=>x.state==='invalid').length;
  return r(i||states.includes('invalid')?'invalid':states.includes('stale')?'stale':n||p?'review':'ok',n+' review leads; '+p+' missing evidence items; '+i+' integrity issues. See the model research backlog for details. No automatic formula changes.',String(d.builtAt||'').slice(0,40),n);
 }
 if(key==='research-coverage'){
  const d=await optionalRead('data/market-history/control-research-summary.json');
  if(!d)return r('pending','Compact historical research audit not yet published');
  if(d.schema!==1||d.kind!=='control-research-summary'||!Array.isArray(d.comparables)||!Array.isArray(d.issues)||d.comparables.some(x=>!count(x.sample)||!count(x.priced)||x.priced>x.sample||!Array.isArray(x.observed)||!x.observed.every(count)))return r('invalid','Malformed historical coverage summary');
  const state=freshness(d.builtAt,8*24,now),observed=d.comparables.reduce((n,x)=>n+(x.observed[1]||0),0),missing=d.comparables.length<(year-2023)*6||!d.team?.cohorts;
  return r(state==='ok'&&(missing||d.issues.length)?'review':state,d.comparables.length+' format-season samples; '+observed+' observed 365-day player-package outcomes; '+(d.team?.cohorts||0)+' team outcome cohorts; '+d.issues.length+' coverage issues. Timeline and roster prediction remain unverified.',String(d.builtAt||'').slice(0,40),observed);
 }
 if(key==='archive')return reachable('data/market-history/archive-lookup/'+year+'.json');
 if(key==='comparable')return reachable('data/market-history/comparables/'+year+'.json');
 if(key==='team-outcomes')return reachable('data/market-history/team-outcomes.json');
 if(key==='website')return reachable('status.html',true);
 if(key==='model-checks'){
  if(!manifest)return r('pending','Waiting for the publication monitor’s first valid code-check receipt; direct GitHub API polling disabled');
  const receipt=manifest.modelCheck;const v=receipt?{head_sha:receipt.sha,conclusion:receipt.conclusion,updated_at:receipt.updatedAt}:null;
  if(!v)return r('pending','No completed code-check workflow returned');
  const sha=/^[a-f0-9]{40}$/.test(v.head_sha||'')?v.head_sha.slice(0,8):'unknown';
  const state=v.conclusion==='success'?'ok':v.conclusion==='cancelled'||v.conclusion==='skipped'?'pending':'invalid';
  const conclusion=['success','failure','cancelled','skipped','timed_out','action_required','neutral','stale'].includes(v.conclusion)?v.conclusion:'unknown';
  return r(state,'Latest completed code-check workflow: '+conclusion+' · commit '+sha+'; not proof of live deployment or predictive accuracy',String(v.updated_at||'').slice(0,40));
 }
 if(key==='crawl'){
  const d=await read('data/market-history/crawl-stats.json'),total=d.totals?.trades;
  if(!count(total)||!d.seasons||!Object.values(d.seasons).every(s=>count(s.trades))||sum(Object.fromEntries(Object.entries(d.seasons).map(([k,v])=>[k,v.trades])))!==total)return r('invalid','Published season counts do not reconcile to trade total');
  const state=freshness(d.updated,6,now);
  return r(state,state==='ok'?'Published trade totals reconcile':'Trade totals reconcile; source timestamp stale or invalid',String(d.updated||'').slice(0,40),total);
 }
 if(key==='recovery'){
  const d=await read('data/market-history/historical-recovery-coverage.json'),rows=Object.values(d.historical||{});
  if(!rows.length||!rows.every(s=>count(s.planned)&&count(s.completed)&&count(s.remainingTarget)&&s.completed<=s.planned&&s.completed+s.remainingTarget===s.planned))return r('invalid','Recovery counts do not reconcile');
  const left=rows.reduce((n,x)=>n+x.remainingTarget,0),state=freshness(d.generated,6,now);
  return r(state,state==='ok'?'Recovery accounting reconciles; collected is not verified':'Recovery counts reconcile; source timestamp stale or invalid',String(d.generated||'').slice(0,40),left);
 }
 if(key==='market'){
  const file='data/market-history/trade-lab-current.json';let d,usedFallback=false;
  try{d=await read(file)}catch{d=await read(file,RAW);usedFallback=true}
  const formats=Object.values(d.formats||{});
  if(d.schemaVersion!==1||!count(d.crawled)||!count(d.priced)||d.priced>d.crawled||formats.length!==6||!formats.every(f=>count(f.crawled)&&count(f.priced)&&f.priced<=f.crawled)||formats.reduce((n,x)=>n+x.crawled,0)!==d.crawled||formats.reduce((n,x)=>n+x.priced,0)!==d.priced)return r('invalid','Market totals or format counts do not reconcile');
  if(d.pricingCoverage?.status==='complete'&&sum(d.pricingCoverage.byReason)!==d.crawled-d.priced)return r('invalid','Unpriced reason counts do not reconcile');
  const state=freshness(d.sourceUpdated,24,now);
  return r(state==='ok'&&usedFallback?'review':state,(usedFallback?'GitHub main fallback; published Pages source unavailable or invalid. ':'')+(state==='ok'?'Six-format pricing counts reconcile':'Pricing counts reconcile; source timestamp stale or invalid'),String(d.sourceUpdated||'').slice(0,40),d.priced);
 }
 return r('invalid','Unknown audit');
}
// Regular slots remain :07/:22/:37/:52. Extra five-minute ticks bootstrap
// missing observations and retry transient failures, never run live grading.
const TICK=300000,BOOT_BATCH=4,MAX_RETRIES=2;
const nextTick=now=>Math.floor((now-120000)/TICK+1)*TICK+120000;
function nextRegular(key,now){
 let slot=Math.floor(now/PERIOD);
 for(let i=0;i<=CHECKS.length;i++,slot++){
  const at=slot*PERIOD+420000;
  if(at>now&&CHECKS[slot%CHECKS.length]===key)return at;
 }
 return null;
}
const legacy=x=>x?.state==='unavailable'&&x.duration_ms===0&&x.retry_updated==null;
const bootstrap=x=>!x||legacy(x);
const HEALTHY=new Set(['ok','available']);
// A healthy result is not eligible for another audit until its evidence expires.
// Timestamped sources retain their own freshness contract; reachability and
// deployment observations without source timestamps are last verified for 24h.
const sourceHours={crawl:6,recovery:6,market:24,valuation:30,'price-shadow':48,'research-coverage':192,'model-priorities':6};
function healthyUntil(key,x){
 if(!HEALTHY.has(x?.state)||!Number.isFinite(x.checked_at))return null;
 const hours=sourceHours[key],source=Date.parse(x.source_at);
 return hours&&Number.isFinite(source)?source+hours*3600000:x.checked_at+DAY;
}
function parked(key,x,now){const until=healthyUntil(key,x);return until!==null&&until>now}
function eligibleRegular(key,x,now){return !parked(key,x,now)}
const retryable=v=>v?.state==='audit-error'||(v?.state==='unavailable'&&(/HTTP (408|425|429|5[0-9]{2})/.test(v.detail)||/timed out|network/i.test(v.detail)));
function failure(e){
 const message=String(e?.message||'');
 if(/^http [0-9]+$/.test(message))return r('unavailable',message.toUpperCase());
 if(message==='not json'||message==='malformed JSON'||message==='invalid document')return r('invalid','Source returned unexpected or malformed JSON');
 if(message==='source version not published')return r('audit-error','GitHub source version has changed; matching published bytes not visible yet');
 if(message==='oversize')return r('audit-error','Source exceeds this audit’s bounded parsing limit; not a source outage');
 if(e?.name==='TimeoutError'||e?.name==='AbortError')return r('unavailable','Source request timed out');
 return r('audit-error','Audit execution or response-read error; source availability not established');
}
async function observations(env){
 const q=await env.DB.prepare('SELECT l.check_id,l.checked_at,l.state,l.detail,l.source_at,l.metric,l.duration_ms,r.attempts AS retry_attempts,r.retry_at,r.updated_at AS retry_updated FROM audit_latest l LEFT JOIN audit_retry r ON l.check_id=r.check_id').all();
 return new Map((q.results||[]).map(x=>[x.check_id,x]));
}
async function runOne(env,key,scheduledTime,mode,previous,manifest){
 const began=Date.now(),day=Math.floor(scheduledTime/DAY),utc=new Date(day*DAY).toISOString().slice(0,10);
 let v;try{v=await audit(key,began,manifest)}catch(e){v=failure(e)}
 const checked=Date.now(),duration=checked-began;
 const attempts=mode==='retry'?Math.min(MAX_RETRIES,(previous?.retry_attempts||0)+1):0;
 const retryAt=retryable(v)&&attempts<MAX_RETRIES?checked+(attempts===0?5:15)*60000:null;
 // Preserve actual observations. Retries are bounded per normal audit cycle.
 const fp=fingerprint(key,manifest);
 const versionWrites=fp?[env.DB.prepare('INSERT INTO audit_source_version VALUES (?,?,?,?) ON CONFLICT(check_id) DO UPDATE SET fingerprint=excluded.fingerprint,verified=excluded.verified,observed_at=excluded.observed_at WHERE excluded.observed_at>=audit_source_version.observed_at').bind(key,fp,['audit-error','unavailable','available'].includes(v.state)?0:1,checked)]:[];
 await env.DB.batch([
  ...versionWrites,
  env.DB.prepare('INSERT INTO audit_latest (check_id,checked_at,state,detail,source_at,metric,duration_ms) VALUES (?,?,?,?,?,?,?) ON CONFLICT(check_id) DO UPDATE SET checked_at=excluded.checked_at,state=excluded.state,detail=excluded.detail,source_at=excluded.source_at,metric=excluded.metric,duration_ms=excluded.duration_ms WHERE excluded.checked_at>=audit_latest.checked_at').bind(key,checked,v.state,v.detail,v.sourceAt,v.metric,duration),
  env.DB.prepare('INSERT INTO audit_daily VALUES (?,?,?,?,?,?) ON CONFLICT(check_id,day_slot) DO UPDATE SET utc_day=excluded.utc_day,checked_at=excluded.checked_at,state=excluded.state,metric=excluded.metric WHERE excluded.checked_at>=audit_daily.checked_at').bind(key,day%30,utc,checked,v.state,v.metric),
  env.DB.prepare('INSERT INTO audit_retry VALUES (?,?,?,?) ON CONFLICT(check_id) DO UPDATE SET attempts=excluded.attempts,retry_at=excluded.retry_at,updated_at=excluded.updated_at WHERE excluded.updated_at>=audit_retry.updated_at').bind(key,attempts,retryAt,checked)
 ]);
}
async function sourceSnapshot(env,now,poll){
 let row=await env.DB.prepare('SELECT document,fetched_at,attempted_at,error FROM audit_source_manifest WHERE id=1').first();
 if(poll&&(!row||now-row.attempted_at>=14*60000)){
  try{
   let d;try{d=validateManifest(await small(manifestPath,RAW),now)}catch{d=validateManifest(await small(manifestPath,BASE),now)}
   const json=JSON.stringify(d);
   await env.DB.prepare('INSERT INTO audit_source_manifest VALUES(1,?,?,?,NULL) ON CONFLICT(id) DO UPDATE SET document=excluded.document,fetched_at=excluded.fetched_at,attempted_at=excluded.attempted_at,error=NULL').bind(json,now,now).run();
   row={document:json,fetched_at:now,attempted_at:now,error:null};
  }catch{
   const msg='Source receipt unavailable; using time-based fallback';
   await env.DB.prepare('INSERT INTO audit_source_manifest VALUES(1,?,0,?,?) ON CONFLICT(id) DO UPDATE SET attempted_at=excluded.attempted_at,error=excluded.error').bind('{}',now,msg).run();
   row={...row,attempted_at:now,error:msg};
  }
 }
 let doc=null;try{if(now-row.fetched_at<=3600000)doc=validateManifest(JSON.parse(row.document),now)}catch{}
 return {doc,fetchedAt:row?.fetched_at||null,error:row?.error||null};
}
async function versions(env){const q=await env.DB.prepare('SELECT check_id,fingerprint,verified,observed_at FROM audit_source_version').all();return new Map((q.results||[]).map(x=>[x.check_id,x]))}
function planFor(key,x,version,manifest,now){
 const fp=fingerprint(key,manifest),changed=!!(fp&&(version?fp!==version.fingerprint:!parked(key,x,now))),validUntil=healthyUntil(key,x);
 const healthy=parked(key,x,now),knownMissing=absent(key,manifest)&&x?.state==='pending'&&version?.fingerprint===fp;
 // A recorded research review is not a transient failure. Unchanged optional
 // absences and review/integrity findings wait for a publication event or expiry.
 const unchangedFinding=!!(fp&&version?.fingerprint===fp&&['review','invalid','pending','stale'].includes(x?.state));
 const fallbackAt=unchangedFinding?x.checked_at+DAY:null;
 const backoff=Number.isFinite(x?.retry_at)&&x.retry_at>now;
 const needsRetry=Number.isFinite(x?.retry_at)&&x.retry_at<=now&&(x.retry_attempts||0)<MAX_RETRIES;
 const initial=bootstrap(x);
 const next=initial||changed||needsRetry?nextTick(now):backoff?x.retry_at:knownMissing?null:nextRegular(key,Math.max(now,(healthy&&!changed?validUntil: fallbackAt)||now)-1);
 return {changed,initial,healthy:healthy&&!changed,knownMissing,unchangedFinding,validUntil,backoff,needsRetry,fallbackAt,next,fp};
}
async function run(env,scheduledTime){
 const now=Date.now(),slot=Math.floor(scheduledTime/PERIOD),regular=new Date(scheduledTime).getUTCMinutes()%15===7?CHECKS[slot%CHECKS.length]:null;
 const [rows,vs,ss]=await Promise.all([observations(env),versions(env),sourceSnapshot(env,now,true)]);
 const m=ss.doc,jobs=[],used=new Set();
 const add=(key,mode)=>{if(used.has(key)||jobs.length>=BOOT_BATCH)return;used.add(key);jobs.push({key,mode})};
 // Establish a watch baseline for pre-existing healthy results without
 // pretending their old observation was verified against the new receipt.
 for(const key of CHECKS){
  const x=rows.get(key),fp=fingerprint(key,m);
  if(fp&&!vs.has(key)&&parked(key,x,now)){
   await env.DB.prepare('INSERT OR IGNORE INTO audit_source_version VALUES (?,?,0,?)').bind(key,fp,now).run();vs.set(key,{fingerprint:fp,verified:0,observed_at:now});
  }
 }
 for(const key of CHECKS)if(bootstrap(rows.get(key)))add(key,'bootstrap');
 for(const key of CHECKS){const x=rows.get(key),p=planFor(key,x,vs.get(key),m,now);if(p.needsRetry&&!p.changed)add(key,'retry')}
 for(const key of CHECKS){
  const x=rows.get(key),p=planFor(key,x,vs.get(key),m,now);
  // Each attempted fingerprint is recorded, including failed attempts; only a
  // genuinely different publication starts a new retry cycle.
  if(p.changed)add(key,'changed');
 }
 if(regular){
  const x=rows.get(regular),p=planFor(regular,x,vs.get(regular),m,now);
  if(!p.healthy&&!p.knownMissing&&!p.backoff&&(!p.unchangedFinding||p.fallbackAt<=now))add(regular,'regular');
 }
 for(const job of jobs)await runOne(env,job.key,scheduledTime,job.mode,rows.get(job.key),m);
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
   const [latest,daily]=await env.DB.batch([env.DB.prepare('SELECT l.check_id,l.checked_at,l.state,l.detail,l.source_at,l.metric,l.duration_ms,r.attempts AS retry_attempts,r.retry_at,r.updated_at AS retry_updated FROM audit_latest l LEFT JOIN audit_retry r ON l.check_id=r.check_id ORDER BY l.check_id LIMIT 16'),env.DB.prepare('SELECT check_id,utc_day,checked_at,state,metric FROM audit_daily WHERE utc_day>=? ORDER BY utc_day,check_id LIMIT 128').bind(cutoff)]);
   const rows=new Map((latest.results||[]).map(x=>[x.check_id,x]));
   const [vs,ss]=await Promise.all([versions(env),sourceSnapshot(env,now,false)]);const m=ss.doc;
   const checks=[...rows.values()].map(x=>legacy(x)?{...x,state:'audit-error',detail:'Earlier audit execution failed; source availability not established. Bootstrap recheck queued.'}:x);
   const schedule=Object.fromEntries(CHECKS.map(key=>{
    const x=rows.get(key),version=vs.get(key),p=planFor(key,x,version,m,now);
    return [key,{regularAt:p.next,healthyUntil:p.validUntil,paused:p.healthy,bootstrap:p.initial,changed:p.changed,waitingPublication:p.knownMissing,unchangedFinding:p.unchangedFinding,versionVerified:version?.verified===1&&version.fingerprint===p.fp,retryAt:Number.isFinite(x?.retry_at)?x.retry_at:null,retriesUsed:x?.retry_attempts||0,nextEligibleAt:p.next}];
   }));
   const response=new Response(JSON.stringify({schema:1,generatedAt:new Date(now).toISOString(),checks,history:daily.results||[],expected:CHECKS,intervalMinutes:240,tickMinutes:5,bootstrapRemaining:CHECKS.filter(key=>bootstrap(rows.get(key))).length,healthyPaused:Object.values(schedule).filter(x=>x.paused).length,sourceMonitor:{available:!!m,lastReceiptAt:ss.fetchedAt,error:ss.error,initializing:!ss.fetchedAt&&!ss.error,changed:Object.values(schedule).filter(x=>x.changed).length},schedule,retentionDays:30,budget:{scheduledInvocationsPerDay:288,sourceReceiptPollsPerDay:96,maxChecksPerTick:4,maxRetriesPerCycle:2,maxOriginRequestsPerInvocation:10,maxRetainedDailyRows:480,accountUsage:'not measured'}}),{headers:{...headers,'Cache-Control':'public, max-age=60'}});
   ctx.waitUntil(cache.put(cacheKey,response.clone()).catch(()=>{}));return response;
  }catch{return answer(503,{error:'audit data unavailable'})}
 }
};
