// Private GitHub-to-D1 coordinator. Authenticated by a short-lived GitHub OIDC token.
const ISS='https://token.actions.githubusercontent.com', AUD='vault-historical-registry-v1';
const REPO='jacobpalmer60-coder/vault', REPO_ID='1357599236';
const WORKFLOW=REPO+'/.github/workflows/crawl-sleeper.yml@refs/heads/main';
const HEX=/^[a-f0-9]{64}$/, DIGITS=/^[0-9]{1,24}$/;
const ASSET=/^[A-Za-z0-9._-]{1,180}$/;
const enc=new TextEncoder(), dec=new TextDecoder();
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const str=(x,re)=>typeof x==='string'&&re.test(x);
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
let keys=null,keysAt=0;
async function authenticate(req){
 const token=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_.-]{1,18000})$/)?.[1];
 if(!token)throw Error('auth');
 const p=token.split('.');if(p.length!==3)throw Error('auth');
 const h=JSON.parse(dec.decode(decode(p[0]))),c=JSON.parse(dec.decode(decode(p[1])));
 const now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||c.iss!==ISS||c.aud!==AUD||String(c.repository_id)!==REPO_ID||c.repository!==REPO||c.ref!=='refs/heads/main'||c.workflow_ref!==WORKFLOW||!['push','schedule','workflow_dispatch'].includes(c.event_name)||!integer(c.exp,now+1,now+900)||!integer(c.nbf,now-900,now+30)||!integer(c.iat,now-900,now+30)||!str(c.run_id,DIGITS)||!str(c.run_number,DIGITS)||!str(c.run_attempt,DIGITS))throw Error('auth');
 if(!keys||Date.now()-keysAt>3600000||!keys.some(x=>x.kid===h.kid)){
   const r=await fetch(ISS+'/.well-known/jwks',{signal:AbortSignal.timeout(4000)});
   if(!r.ok)throw Error('auth');keys=(await r.json()).keys;keysAt=Date.now();
 }
 const jwk=keys?.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256'));if(!jwk)throw Error('auth');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(p[2]),enc.encode(p[0]+'.'+p[1])))throw Error('auth');
 const order=Number(c.run_number)*1000+Number(c.run_attempt);
 if(!integer(order,1,Number.MAX_SAFE_INTEGER)||Number(c.run_attempt)>=1000)throw Error('auth');
 return {run:c.run_id,attempt:c.run_attempt,order};
}
async function body(req){
 if(!req.body||!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>65536)throw Error('body');
 const reader=req.body.getReader();let bytes=0,s='';
 const d=new TextDecoder();
 for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>65536){await reader.cancel();throw Error('body')}s+=d.decode(value,{stream:true})}
 return JSON.parse(s+d.decode());
}
const timestamp=x=>typeof x==='string'&&x.length<=40&&Number.isFinite(Date.parse(x));
const states=new Set(['planned','collected','unresolved','deferred']);
const kinds=new Set(['sealed-league','raw-trades','raw-backup','repair-plan','research']);
const validRow=x=>Array.isArray(x)&&x.length===10&&integer(x[0],2024,2100)&&str(x[1],HEX)&&states.has(x[2])&&integer(x[3],0,127)&&integer(x[4],0,262143)&&integer(x[5],0,131071)&&integer(x[6],0,1)&&(x[7]===null||integer(x[7],0,9007199254740991))&&integer(x[8],0,100000)&&(x[9]===null||str(x[9],ASSET));
const validAsset=x=>Array.isArray(x)&&x.length===8&&str(x[0],DIGITS)&&str(x[1],ASSET)&&str(x[2],ASSET)&&integer(x[3],0,3000000000)&&timestamp(x[4])&&(x[5]===null||integer(x[5],2000,2100))&&kinds.has(x[6])&&(x[7]===null||str(x[7],/^sha256:[a-f0-9]{64}$/));
const registrySQL=`INSERT INTO repair_registry(plan_tag,season,league_key,state,fields,tx_mask,matchup_mask,full_pull,retry_after,attempts,archive_asset,source_order,source_run,updated_at)
 SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]'),json_extract(value,'$[8]'),json_extract(value,'$[9]'),?,?,? FROM json_each(?) WHERE 1
 ON CONFLICT(plan_tag,season,league_key) DO UPDATE SET state=excluded.state,fields=excluded.fields,tx_mask=excluded.tx_mask,matchup_mask=excluded.matchup_mask,full_pull=excluded.full_pull,retry_after=excluded.retry_after,attempts=excluded.attempts,archive_asset=COALESCE(excluded.archive_asset,repair_registry.archive_asset),source_order=excluded.source_order,source_run=excluded.source_run,updated_at=excluded.updated_at WHERE excluded.source_order>=repair_registry.source_order`;
const archiveSQL=`INSERT INTO archive_assets(asset_id,release_tag,name,bytes,updated_at,season,kind,digest,seen_order,active)
 SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]'),?,1 FROM json_each(?) WHERE 1
 ON CONFLICT(asset_id) DO UPDATE SET release_tag=excluded.release_tag,name=excluded.name,bytes=excluded.bytes,updated_at=excluded.updated_at,season=excluded.season,kind=excluded.kind,digest=excluded.digest,seen_order=excluded.seen_order,active=1 WHERE excluded.seen_order>=archive_assets.seen_order`;
const reserve=(db,a,b,n,day)=>db.prepare('INSERT OR IGNORE INTO registry_batches(batch_id,run_id,day,row_count) VALUES(?,?,?,?)').bind(a.run+':'+a.attempt+':'+b,a.run,day,n);
export default {async fetch(req,env){
 const send=(status,obj)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(!env.DB||env.REGISTRY_ENABLED!=='true')return send(503,{error:'disabled'});
 const u=new URL(req.url);if(req.method!=='POST'||!['/v1/state','/v1/records','/v1/archives','/v1/finish-archives','/v1/coverage'].includes(u.pathname)||u.search)return send(404,{error:'not found'});
 let a;try{a=await authenticate(req)}catch{return send(401,{error:'unauthorized'})}
 let x;try{x=await body(req)}catch{return send(400,{error:'invalid body'})}
 const db=env.DB,day=new Date().toISOString().slice(0,10),at=new Date().toISOString();
 try{
  if(u.pathname==='/v1/state'){
   if(x.plan!==null&&!str(x.plan,HEX))return send(400,{error:'invalid plan'});
   const rows=await db.batch([db.prepare('SELECT cursor FROM registry_cursor WHERE plan_tag=?').bind(x.plan||''),db.prepare("SELECT value FROM registry_meta WHERE name='archive_day'"),db.prepare('SELECT rows_reserved FROM write_budget WHERE day=?').bind(day),db.prepare('SELECT rows_reserved FROM registry_runs WHERE run_id=?').bind(a.run)]);
   return send(200,{cursor:rows[0].results[0]?.cursor||'',archiveDay:rows[1].results[0]?.value||null,remaining:Math.max(0,Math.min(15000-(rows[2].results[0]?.rows_reserved||0),2500-(rows[3].results[0]?.rows_reserved||0)))});
  }
  if(!str(x.batch,/^[A-Za-z0-9_-]{1,64}$/))return send(400,{error:'invalid batch'});
  const statements=[];
  if(u.pathname==='/v1/records'){
   if(!str(x.plan,HEX)||!Array.isArray(x.rows)||x.rows.length<1||x.rows.length>100||!x.rows.every(validRow)||!(x.cursor===null||str(x.cursor,/^(?:|[0-9]{4}:[a-f0-9]{64})$/)))return send(400,{error:'invalid records'});
   statements.push(reserve(db,a,x.batch,x.rows.length,day),db.prepare(registrySQL).bind(x.plan,a.order,a.run,at,JSON.stringify(x.rows)));
   if(x.cursor!==null)statements.push(db.prepare('INSERT INTO registry_cursor(plan_tag,cursor,source_order) VALUES(?,?,?) ON CONFLICT(plan_tag) DO UPDATE SET cursor=excluded.cursor,source_order=excluded.source_order WHERE excluded.source_order>=registry_cursor.source_order').bind(x.plan,x.cursor,a.order));
  }else if(u.pathname==='/v1/archives'){
   if(!Array.isArray(x.rows)||x.rows.length<1||x.rows.length>100||!x.rows.every(validAsset))return send(400,{error:'invalid archives'});
   statements.push(reserve(db,a,x.batch,x.rows.length,day),db.prepare(archiveSQL).bind(a.order,JSON.stringify(x.rows)));
  }else if(u.pathname==='/v1/finish-archives'){
   if(!integer(x.count,1,2000))return send(400,{error:'invalid count'});
   const actual=await db.prepare('SELECT COUNT(*) AS n FROM archive_assets WHERE seen_order=? AND active=1').bind(a.order).first();
   if(actual?.n!==x.count)return send(409,{error:'incomplete archive inventory'});
   const missing=await db.prepare('SELECT COUNT(*) AS n FROM archive_assets WHERE active=1 AND seen_order<?').bind(a.order).first();
   if(missing.n>199)return send(409,{error:'archive inventory requires owner reconciliation'});
   statements.push(reserve(db,a,x.batch,missing.n+1,day),db.prepare('UPDATE archive_assets SET active=0 WHERE active=1 AND seen_order<?').bind(a.order),db.prepare("INSERT INTO registry_meta(name,value) VALUES('archive_day',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").bind(day));
  }else if(u.pathname==='/v1/coverage'){
   if(!Array.isArray(x.rows)||x.rows.length<1||x.rows.length>20||!x.rows.every(v=>Array.isArray(v)&&v.length===3&&integer(v[0],2024,2100)&&timestamp(v[1])&&v[2]&&typeof v[2]==='object'&&!Array.isArray(v[2])&&Object.values(v[2]).every(n=>integer(n,0,100000000))))return send(400,{error:'invalid coverage'});
   statements.push(reserve(db,a,x.batch,x.rows.length,day));
   for(const v of x.rows)statements.push(db.prepare('INSERT INTO coverage_seasons(season,generated,payload) VALUES(?,?,?) ON CONFLICT(season) DO UPDATE SET generated=excluded.generated,payload=excluded.payload WHERE excluded.generated>=coverage_seasons.generated').bind(v[0],v[1],JSON.stringify(v[2])));
  }
  await db.batch(statements);
  return send(200,{accepted:true});
 }catch{return send(503,{error:'registry unavailable or reserved allowance reached'})}
}};
