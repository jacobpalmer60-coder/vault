// Public read-only evidence cache. Never accepts league IDs, roster data or arbitrary URLs.
const ORIGIN='https://jacobpalmer60-coder.github.io';
const BASE=ORIGIN+'/vault/data/market-history/';
const FILES={'crawl':'crawl-stats.json','recovery':'historical-recovery-coverage.json','collection':'league-pull-coverage.json','market':'trade-lab-current.json','players':'player-history.json','recent-sf':'recent-sf.json','recent-oneQB':'recent-oneQB.json'};
const FRESH=600000, STALE=86400000;
export default {async fetch(req,env,ctx){
  const u=new URL(req.url), origin=req.headers.get('origin');
  const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Expose-Headers':'X-Vault-Cache, X-Vault-Fetched-At','Vary':'Origin'};
  const json=(code,value)=>new Response(JSON.stringify(value),{status:code,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(origin&&origin!==ORIGIN)return json(403,{error:'origin'});
  if(req.method!=='GET'||u.search)return json(400,{error:'read-only fixed routes'});
  if(u.pathname==='/v1/status')return json(200,{service:'vault-public-data',version:1,policy:'free-tier',cacheFreshSeconds:600,cacheMaximumAgeSeconds:86400});
  const key=u.pathname.slice('/v1/data/'.length);
  const year=key.match(/^archive-(20[0-9]{2})$/)?.[1];
  const file=Object.hasOwn(FILES,key)?FILES[key]:year&&Number(year)>=2024&&Number(year)<=new Date().getUTCFullYear()+1?'archive-lookup/'+year+'.json':null;
  if(!u.pathname.startsWith('/v1/data/')||!file)return json(404,{error:'not found'});
  const cache=caches.default, cacheKey=new Request(u.origin+u.pathname), now=Date.now();
  let hit=null;
  try{hit=await cache.match(cacheKey)}catch{}
  const saved=Number(hit?.headers.get('X-Vault-Fetched-At')),age=now-saved;
  function answer(res,source){
    const h=new Headers(res.headers);
    for(const [k,v] of Object.entries(cors))h.set(k,v);
    h.set('X-Vault-Cache',source);h.set('Cache-Control','no-store');
    return new Response(res.body,{status:200,headers:h});
  }
  if(hit&&Number.isFinite(age)&&age>=0&&age<FRESH)return answer(hit,'hit');
  try{
    const upstream=await fetch(BASE+file,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
    if(!upstream.ok||!upstream.headers.get('content-type')?.includes('json'))throw Error('source unavailable');
    // Stream public JSON unchanged. Avoid parsing large trade datasets in 10 ms CPU budget.
    const headers={'Content-Type':'application/json','X-Vault-Fetched-At':String(now),'Cache-Control':'public, max-age=86400'};
    const res=new Response(upstream.body,{headers});
    ctx.waitUntil(cache.put(cacheKey,res.clone()).catch(()=>{}));
    return answer(res,'origin');
  }catch{
    if(hit&&Number.isFinite(age)&&age>=0&&age<=STALE)return answer(hit,'stale');
    return json(503,{error:'source unavailable; try GitHub directly'});
  }
}};
