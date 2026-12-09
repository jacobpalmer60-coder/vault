// Private GitHub-to-D1 coordinator. Authenticated by a short-lived GitHub OIDC token.
const ISS='https://token.actions.githubusercontent.com', AUD='vault-research-archive-v1';
const REPO='jacobpalmer60-coder/vaultvalues', REPO_ID='1408032758';
const WORKFLOW=REPO+'/.github/workflows/calculator-archive.yml@refs/heads/main';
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
 if(h.alg!=='RS256'||typeof h.kid!=='string'||c.iss!==ISS||c.aud!==AUD||String(c.repository_id)!==REPO_ID||c.repository!==REPO||c.repository_visibility!=='private'||c.ref!=='refs/heads/main'||c.workflow_ref!==WORKFLOW||!['schedule','workflow_dispatch'].includes(c.event_name)||!integer(c.exp,now+1,now+900)||!integer(c.nbf,now-900,now+30)||!integer(c.iat,now-900,now+30)||!str(c.run_id,DIGITS)||!str(c.run_number,DIGITS)||!str(c.run_attempt,DIGITS))throw Error('auth');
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

export default {async fetch(req,env){
 const send=(status,obj)=>new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 const route=new URL(req.url);
 if(req.method!=='POST'||route.search||!['/v1/start','/v1/page','/v1/confirm'].includes(route.pathname))return send(404,{error:'not found'});
 if(!env.DB||env.ARCHIVE_ENABLED!=='true')return send(503,{error:'disabled'});
 try{await authenticate(req)}catch{return send(401,{error:'unauthorized'})}
 let x;try{x=await body(req)}catch{return send(400,{error:'invalid request'})}
 const db=env.DB;
 try{
  if(route.pathname==='/v1/start'){
   const revision=await db.prepare('SELECT revision FROM archive_revision WHERE id=1').first();
   return send(200,{cutoff:Date.now(),revision:revision.revision});
  }
  if(!integer(x.cutoff,Date.now()-3600000,Date.now())||!integer(x.revision,0,Number.MAX_SAFE_INTEGER))return send(400,{error:'invalid snapshot'});
  const revision=await db.prepare('SELECT revision FROM archive_revision WHERE id=1').first();
  if(revision.revision!==x.revision)return send(409,{error:'erasure during snapshot; rebuild'});
  if(route.pathname==='/v1/confirm')return send(200,{confirmed:true});
  if(!['evaluations','erasures'].includes(x.kind)||!(x.cursor===''||str(x.cursor,HEX)))return send(400,{error:'invalid page'});
  const query=x.kind==='evaluations'?
   'SELECT e.id,e.owner_hash,e.received_at,e.payload,q.state AS match_state,q.completed_tx_id,q.completed_at,q.checked_rounds,q.checked_at,(SELECT json_group_array(json(o.payload)) FROM research_outcome_observations o WHERE o.evaluation_id=e.id AND o.observed_at<=?) AS outcome_observations FROM evaluations e LEFT JOIN research_match_queue q ON q.evaluation_id=e.id WHERE e.archive_consent=1 AND e.id>? AND e.received_at<=? ORDER BY e.id LIMIT 20':
   'SELECT owner_hash,erased_at FROM erasures WHERE owner_hash>? AND erased_at<=? ORDER BY owner_hash LIMIT 100';
  const page=await (x.kind==='evaluations'?db.prepare(query).bind(x.cutoff,x.cursor,x.cutoff):db.prepare(query).bind(x.cursor,x.cutoff)).all();
  const rows=page.results||[],last=rows[rows.length-1];
  return send(200,{rows,next:last?(x.kind==='evaluations'?last.id:last.owner_hash):null,done:rows.length<(x.kind==='evaluations'?20:100)});
 }catch{return send(503,{error:'snapshot temporarily unavailable'})}
}};
