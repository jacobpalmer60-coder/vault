// Accountless, opt-in research ingestion. No public read endpoint.
const MAX_BODY=65536, MAX_RECORD=24000;
const digest=x=>token(x,/^[a-f0-9]{64}$/);
const enc=new TextEncoder();
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const token=(x,re)=>typeof x==='string'&&re.test(x)?x:null;
const num=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e9?x:null;
const ident=x=>token(x,/^[0-9]{1,24}$/);
const key=x=>token(x,/^(p_[a-zA-Z0-9_-]{1,32}|k_[0-9]{4}-[0-9]{1,2}-[0-9]{1,24})$/);
const short=x=>token(x,/^[a-zA-Z0-9_-]{1,64}$/);
const numericFields=(x,fields)=>Object.fromEntries(fields.map(k=>[k,num(x?.[k])]));
const list=(x,max,fn)=>{if(!Array.isArray(x)||x.length>max)throw Error('invalid array');return x.map(fn)};
const player=p=>{
  if(!obj(p)||!token(p.id,/^[a-zA-Z0-9_-]{1,32}$/))throw Error('invalid player');
  return {id:p.id,pos:short(p.pos),...numericFields(p,['age','ppg','availability','value'])};
};
const asset=a=>{
  if(!obj(a)||!key(a.key))throw Error('invalid asset');
  return {key:a.key,...numericFields(a,['value','ktcPrice','age','ppg','availability'])};
};
const flag=(x,k)=>x?.[k]===true;
const timestamp=x=>token(x,/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z)?$/);
const profile=p=>obj(p)?{
  arch:token(p.arch,/^[a-zA-Z -]{1,32}$/),mode:short(p.mode),out:flag(p,'out'),
  ...numericFields(p,['current','veteran','young','picks','windowStart','windowEnd']),
  future:Array.isArray(p.future)?list(p.future,8,num):null,
  competitiveYears:Array.isArray(p.competitiveYears)?list(p.competitiveYears,20,num):null
}:null;
const context=p=>obj(p)?{
  ...numericFields(p,['baseline','rosterBaseline','current','rosterNow','remaining','pickShare','season']),
  mode:short(p.mode),outOfRace:flag(p,'outOfRace'),hasPicks:flag(p,'hasPicks'),reservePartial:flag(p,'reservePartial'),
  future:Array.isArray(p.future)?list(p.future,8,num):null,
  profile:profile(p.profile),
  assetFit:obj(p.assetFit)?{...numericFields(p.assetFit,['credit','incoming','outgoing']),partial:flag(p.assetFit,'partial')}:null,
  resourceFit:obj(p.resourceFit)?{...numericFields(p.resourceFit,['credit','incoming','outgoing']),partial:flag(p.resourceFit,'partial')}:null
}:null;
const grade=g=>{
  if(!obj(g))throw Error('invalid grade');
  return {...numericFields(g,['score','pricePct','valuePct','rosterCredit','timelineCredit','currentWeight','ptsPerWeek','credit','rosterFit','timelineFit']),
    model:short(g.model),mode:short(g.mode),strategicRevision:short(g.strategicRevision),decisionModel:short(g.decisionModel),decision:short(g.decision),objective:short(g.objective),priceBand:short(g.priceBand),focus:short(g.focus),
    ordinal:g.ordinal===true,outOfRace:g.outOfRace===true,futureAvailable:g.futureAvailable===true,assetPartial:g.assetPartial===true,
    provisional:context(g.provisional),
    futureWeights:Array.isArray(g.futureWeights)?list(g.futureWeights,8,num):null};
};
function clean(x){
  if(!obj(x)||x.schema!==1||!ident(x.league)||!Number.isSafeInteger(x.at)||x.at<Date.now()-30*86400000||x.at>Date.now()+300000||!short(x.engine))throw Error('invalid record');
  const sides=list(x.sides,2,s=>{
    if(!obj(s)||!ident(s.id))throw Error('invalid side');
    return {id:s.id,plan:short(s.plan),received:list(s.received,50,asset),roster:list(s.roster,120,player),grade:grade(s.grade)};
  });
  if(sides.length!==2||sides[0].id===sides[1].id||sides.some(s=>!s.received.length))throw Error('invalid trade');
  return {schema:1,auditVersion:x.auditVersion===3?3:x.auditVersion===2?2:1,submissionId:token(x.submissionId,/^[a-f0-9]{32}$/),archiveConsent:x.archiveConsent===true,outcomeConsent:x.outcomeConsent===true,engineDigest:digest(x.engineDigest),inputDigest:digest(x.inputDigest),feedDigests:obj(x.feedDigests)?{ktc:digest(x.feedDigests.ktc),projections:digest(x.feedDigests.projections),grade:digest(x.feedDigests.grade)}:null,league:x.league,at:x.at,engine:x.engine,priceModel:short(x.priceModel),marketUpdated:timestamp(x.marketUpdated),season:num(x.season),week:num(x.week),priceSigned:num(x.priceSigned),band:num(x.band),slots:list(x.slots,50,s=>{if(!short(s))throw Error('invalid slot');return s}),sides};
}
async function body(req){
  if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>MAX_BODY||!req.body)throw Error('invalid body');
  const reader=req.body.getReader(),decoder=new TextDecoder();let n=0,s='';
  while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>MAX_BODY){await reader.cancel();throw Error('body too large')}s+=decoder.decode(value,{stream:true})}
  return JSON.parse(s+decoder.decode());
}
async function verify(env,value){
  if(typeof value!=='string'||value.length>2048||!env.TURNSTILE_SECRET)return false;
  const res=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:value}),signal:AbortSignal.timeout(6000)});
  if(!res.ok)return false;const v=await res.json();
  return v.success===true&&v.hostname===new URL(env.ALLOWED_ORIGIN).hostname&&v.action==='vault-research';
}
export default {async fetch(req,env){
  const origin=req.headers.get('origin'),allowed=origin===env.ALLOWED_ORIGIN;
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin',...(allowed?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Expose-Headers':'Retry-After'}:{})};
  const send=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
  if(!allowed)return send(403,{error:'origin'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  const path=new URL(req.url).pathname;
  const ready=env.COLLECTION_ENABLED==='true'&&!!env.TURNSTILE_SECRET&&!!env.TURNSTILE_SITE_KEY&&!!env.DB;
  if(path==='/v1/config'&&req.method==='GET')return send(200,{enabled:ready,eraseAvailable:!!env.DB&&!!env.TURNSTILE_SECRET&&!!env.TURNSTILE_SITE_KEY,siteKey:env.TURNSTILE_SECRET?env.TURNSTILE_SITE_KEY:null});
  if(req.method!=='POST'||!['/v1/evaluations','/v1/erase'].includes(path))return send(404,{error:'not found'});
  if(!env.DB||!env.TURNSTILE_SECRET||(!ready&&path!=='/v1/erase'))return send(503,{error:'unavailable'});
  let input,records=[],receipts=[];
  try{
    input=await body(req);
    if(!token(input.eraseKey,/^[a-f0-9]{64}$/))throw Error('invalid receipt key');
    if(path==='/v1/evaluations'){
      if(!Array.isArray(input.records)||!input.records.length||input.records.length>4)throw Error('invalid batch');
      for(const [index,raw] of input.records.entries()){
        try{
          const record=clean(raw);if(enc.encode(JSON.stringify(record)).length>MAX_RECORD)throw Error('too large');
          records.push({index,record});
        }catch{receipts.push({index,status:'invalid'})}
      }
    }
  }catch{return send(400,{error:'invalid submission'})}
  try{
    if(!await verify(env,input.challenge))return send(403,{error:'verification required'});
    const owner=await hash(input.eraseKey);
    if(path==='/v1/erase'){
      await env.DB.batch([
        env.DB.prepare('INSERT INTO erasures(owner_hash,erased_at) VALUES(?,?) ON CONFLICT(owner_hash) DO UPDATE SET erased_at=excluded.erased_at').bind(owner,Date.now()),
        env.DB.prepare('DELETE FROM evaluations WHERE owner_hash=?').bind(owner)
      ]);
      return send(200,{erased:true});
    }
    // No raw deletion key, IP, username, email or team name is stored.
    const erased=await env.DB.prepare('SELECT 1 AS erased FROM erasures WHERE owner_hash=?').bind(owner).first();
    if(erased)return send(410,{error:'receipt revoked'});
    const stmts=[];
    for(const {index,record} of records){
      const payload=JSON.stringify(record),id=await hash(owner+'\n'+(record.submissionId?'submission:'+record.submissionId:payload));
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO evaluations(id,owner_hash,received_at,payload,archive_consent) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM erasures WHERE owner_hash=?)').bind(id,owner,Date.now(),payload,record.archiveConsent?1:0,owner));
      receipts.push({index,status:'accepted',id});
    }
    if(stmts.length)await env.DB.batch(stmts);
    if(await env.DB.prepare('SELECT 1 AS erased FROM erasures WHERE owner_hash=?').bind(owner).first())return send(410,{error:'receipt revoked'});
    return send(200,{accepted:records.length,receipts:receipts.sort((a,b)=>a.index-b.index)});
  }catch(e){
    if(path==='/v1/evaluations'&&String(e?.message||e).includes('research daily allowance reached')){
      const now=Date.now(),seconds=Math.ceil((86400000-now%86400000)/1000);
      return send(429,{error:'daily research allowance reached'},{'Retry-After':String(seconds)});
    }
    return send(503,{error:'research storage temporarily unavailable'});
  }
}};
