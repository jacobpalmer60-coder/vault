// Public read-only evidence cache. Never accepts league IDs, roster data or arbitrary URLs.
const ORIGIN='https://jacobpalmer60-coder.github.io';
const BASE=ORIGIN+'/vault/data/market-history/';
const FILES={'team-outcomes':'team-outcomes.json','crawl':'crawl-stats.json','recovery':'historical-recovery-coverage.json','collection':'league-pull-coverage.json','market':'trade-lab-current.json','players':'player-history.json','recent-sf':'recent-sf.json','recent-oneQB':'recent-oneQB.json'};
const FRESH=600000, HISTORICAL_FRESH=3600000, STALE=86400000, BACKOFF_SECONDS=60;
export default {async fetch(req,env,ctx){
  const u=new URL(req.url), origin=req.headers.get('origin');
  const cors={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Expose-Headers':'X-Vault-Cache, X-Vault-Fetched-At','Vary':'Origin'};
  const json=(code,value)=>new Response(JSON.stringify(value),{status:code,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(origin&&origin!==ORIGIN)return json(403,{error:'origin'});
  if(req.method!=='GET'||u.search)return json(400,{error:'read-only fixed routes'});
  if(u.pathname==='/v1/status')return json(200,{service:'vault-public-data',version:3,policy:'free-tier',cacheFreshSeconds:600,historicalFreshSeconds:3600,cacheMaximumAgeSeconds:86400,browserFreshSeconds:60,conditionalRevalidation:true,originFailureBackoffSeconds:60});
  const key=u.pathname.slice('/v1/data/'.length);
  const match=key.match(/^(archive|comparable)-(20[0-9]{2})$/),year=match?.[2];
  const file=Object.hasOwn(FILES,key)?FILES[key]:year&&Number(year)>=2024&&Number(year)<=new Date().getUTCFullYear()+1?(match[1]==='archive'?'archive-lookup/':'comparables/')+year+'.json':null;
  if(!u.pathname.startsWith('/v1/data/')||!file)return json(404,{error:'not found'});
  const cache=caches.default, cacheKey=new Request(u.origin+u.pathname), now=Date.now();
  const backoffKey=new Request(u.origin+'/_internal/origin-backoff/'+key);
  const fresh=year&&Number(year)<new Date(now).getUTCFullYear()?HISTORICAL_FRESH:FRESH;
  let hit=null;
  try{hit=await cache.match(cacheKey)}catch{}
  const saved=Number(hit?.headers.get('X-Vault-Fetched-At')),age=now-saved;
  function answer(res,source){
    const h=new Headers(res.headers);
    for(const [k,v] of Object.entries(cors))h.set(k,v);
    h.set('X-Vault-Cache',source);h.set('Cache-Control',source==='stale'?'no-store':'public, max-age=60');
    return new Response(res.body,{status:200,headers:h});
  }
  const usable=hit&&Number.isFinite(age)&&age>=0&&age<=STALE;
  if(usable&&age<fresh)return answer(hit,'hit');
  // An origin outage should not trigger one failing fetch per visitor. Cache is
  // local to each edge location; no global quota or durable state is implied.
  try{if(await cache.match(backoffKey))return usable?answer(hit,'stale'):json(503,{error:'source temporarily unavailable; try GitHub directly'})}catch{}
  try{
    const headersForOrigin=new Headers({Accept:'application/json'});
    // Revalidate instead of downloading the same large archive repeatedly.
    if(hit&&age>=0&&age<=STALE){
      const tag=hit.headers.get('ETag'),modified=hit.headers.get('Last-Modified');
      if(tag)headersForOrigin.set('If-None-Match',tag);
      if(modified)headersForOrigin.set('If-Modified-Since',modified);
    }
    const upstream=await fetch(BASE+file,{redirect:'error',headers:headersForOrigin,signal:AbortSignal.timeout(12000)});
    if(upstream.status===304&&hit&&age>=0&&age<=STALE&&(headersForOrigin.has('If-None-Match')||headersForOrigin.has('If-Modified-Since'))){
      const headers=new Headers(hit.headers);
      headers.set('X-Vault-Fetched-At',String(now));
      headers.set('Cache-Control','public, max-age=86400');
      const renewed=new Response(hit.body,{headers});
      ctx.waitUntil(cache.put(cacheKey,renewed.clone()).catch(()=>{}));
      return answer(renewed,'hit');
    }
    if(!upstream.ok||!upstream.headers.get('content-type')?.includes('json'))throw Error('source unavailable');
    // Stream public JSON unchanged. Avoid parsing large trade datasets in 10 ms CPU budget.
    const headers={'Content-Type':'application/json','X-Vault-Fetched-At':String(now),'Cache-Control':'public, max-age=86400'};
    for(const name of ['ETag','Last-Modified']){const value=upstream.headers.get(name);if(value)headers[name]=value;}
    const res=new Response(upstream.body,{headers});
    ctx.waitUntil(cache.put(cacheKey,res.clone()).catch(()=>{}));
    return answer(res,'origin');
  }catch{
    ctx.waitUntil(cache.put(backoffKey,new Response('origin temporarily unavailable',{headers:{'Cache-Control':'public, max-age='+BACKOFF_SECONDS}})).catch(()=>{}));
    if(usable)return answer(hit,'stale');
    return json(503,{error:'source unavailable; try GitHub directly'});
  }
}};
