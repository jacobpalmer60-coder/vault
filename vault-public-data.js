/* Read-only public research data, not used for live roster or valuation decisions. */
(() => {
  const BASE='https://vault-public-data.jacob-palmer60.workers.dev/v1';
  const FILES={'team-outcomes':'team-outcomes.json',crawl:'crawl-stats.json',recovery:'historical-recovery-coverage.json',collection:'league-pull-coverage.json',market:'trade-lab-current.json',players:'player-history.json','recent-sf':'recent-sf.json','recent-oneQB':'recent-oneQB.json'};
  const pending=new Map(),memory=new Map(),FRESH=600000,MAX_AGE=86400000;
  // Only small, explicitly public aggregate feeds are saved on this device.
  const offlineKeys=new Set(['crawl','recovery','collection','market']),PREFIX='vault_public_last_good_v2:',PAUSE='vault_public_edge_pause_v2';
  let pausedUntil=0;
  try{pausedUntil=Math.min(Number(sessionStorage.getItem(PAUSE))||0,Date.now()+60000)}catch{}
  function pause(){pausedUntil=Date.now()+60000;try{sessionStorage.setItem(PAUSE,String(pausedUntil))}catch{}}
  function save(key,result){if(!offlineKeys.has(key)||result.stale)return;try{const body=JSON.stringify(result);if(body.length<=131072)localStorage.setItem(PREFIX+key,body);else localStorage.removeItem(PREFIX+key)}catch{}}
  function fallback(key){if(!offlineKeys.has(key))return null;try{const raw=JSON.parse(localStorage.getItem(PREFIX+key)||'null'),age=Date.now()-raw?.fetchedAt;if(!raw||!raw.data||age<0||age>MAX_AGE||!Number.isFinite(age)){localStorage.removeItem(PREFIX+key);return null}return {...raw,source:'device fallback',stale:true}}catch{return null}}
  const parse=async(r,key)=>{
    if(!r.ok)throw Error('Source '+r.status);
    const data=await r.json();
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid '+key);
    if(key.startsWith('recent-')&&(!Array.isArray(data.trades)||!data.names))throw Error('Invalid trade data');
    if(key==='players'&&!data.players)throw Error('Invalid player data');
    if(key.startsWith('archive-')&&(data.schema!==1||String(data.season)!==key.slice(8)||!data.assets))throw Error('Invalid historical index');
    if(key.startsWith('comparable-')&&(data.schema!==1||String(data.season)!==key.slice(11)||!Array.isArray(data.rows)||!Array.isArray(data.audit)||!Array.isArray(data.formats)))throw Error('Invalid comparable evidence');
    if(key==='team-outcomes'&&(data.schema!==1||data.kind!=='observed-team-outcomes'||!Array.isArray(data.rows)||data.rows.some(r=>!Number.isInteger(r.season)||!['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'].includes(r.format)||![2,4,6,8].includes(r.horizon)||!(r.shape==='all'||/^[1-4][PMD]\|[1-4][PMD]$/.test(r.shape))||!Number.isInteger(r.sides)||r.sides<100||!Number.isInteger(r.leagues)||r.leagues<30||![r.beforePPG,r.afterPPG,r.deltaPPG,r.beforeWinRate,r.afterWinRate,r.deltaWinRate,r.meanWinsBefore,r.meanWinsAfter].every(Number.isFinite))))throw Error('Invalid aggregate outcome evidence');
    return data;
  };
  // Across-page public research cache. Manifest identities are checked against
  // downloaded bytes; the manifest is revalidated online. No live league or
  // pricing sheets enter this cache.
  const CONTENT_CACHE='vault-research-content-v1';
  let manifestPromise=null;
  function manifest(){
    if(!manifestPromise)manifestPromise=fetch('data/market-history/public-manifest.json',{cache:'no-cache',signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error('Manifest unavailable');return r.json()}).then(d=>d.schema===1&&d.algorithm==='git-blob-sha1'&&d.files?d.files:null).catch(()=>null);
    return manifestPromise;
  }
  async function contentRead(key,direct,refresh){
    if(refresh||!globalThis.caches||!globalThis.crypto?.subtle||!(/^(archive|comparable)-20[0-9]{2}$/.test(key)||key==='team-outcomes'))return null;
    const files=await manifest(),hash=files?.[key]?.hash;
    if(!/^[a-f0-9]{40}$/.test(hash||''))return null;
    const url=new URL(direct,location.href);url.searchParams.set('vault-content',hash);
    try{
      const cache=await caches.open(CONTENT_CACHE),hit=await cache.match(url.href);
      if(hit){try{return {data:await parse(hit,key),source:'verified content cache',fetchedAt:Date.now(),stale:false}}catch{await cache.delete(url.href)}}
      const response=await fetch(direct,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      if(!response.ok)return null;
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length>8*1024*1024)return null;
      const prefix=new TextEncoder().encode('blob '+bytes.length+'\0'),payload=new Uint8Array(prefix.length+bytes.length);
      payload.set(prefix);payload.set(bytes,prefix.length);
      const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',payload)),b=>b.toString(16).padStart(2,'0')).join('');
      if(actual!==hash)return null;
      const verified=new Response(bytes,{headers:{'Content-Type':'application/json'}});
      const data=await parse(verified.clone(),key);
      try{await cache.put(url.href,verified);const keys=await cache.keys();for(const old of keys){const u=new URL(old.url);if(u.pathname===url.pathname&&u.href!==url.href)await cache.delete(old)}const remaining=await cache.keys();for(const old of remaining.slice(0,Math.max(0,remaining.length-8)))await cache.delete(old)}catch{}
      return {data,source:'verified GitHub content',fetchedAt:Date.now(),stale:false};
    }catch{return null}
  }
  async function load(key,refresh=false){
    const match=key.match(/^(archive|comparable)-(20[0-9]{2})$/),y=match?.[2];
    const file=Object.hasOwn(FILES,key)?FILES[key]:y&&Number(y)>=2024&&Number(y)<=new Date().getUTCFullYear()+1?(match[1]==='archive'?'archive-lookup/':'comparables/')+y+'.json':null;
    if(!file)throw Error('Unknown public data key');
    const direct='data/market-history/'+file;
    const content=await contentRead(key,direct,refresh);if(content)return content;
    let stale=null;
    if(Date.now()>=pausedUntil)try{
      let res;
      try{res=await fetch(BASE+'/data/'+key,{credentials:'omit',signal:AbortSignal.timeout(6500)})}catch(e){pause();throw e}
      if(res.status===429||res.status===1015)pause();
      const data=await parse(res,key),kind=res.headers.get('X-Vault-Cache');
      const at=Number(res.headers.get('X-Vault-Fetched-At'))||Date.now();
      if(kind==='stale')stale={data,source:'cached fallback',fetchedAt:at,stale:true};
      else return {data,source:kind==='hit'?'edge cache':'GitHub via edge',fetchedAt:at,stale:false};
    }catch{}
    try{
      const res=await fetch(direct,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      return {data:await parse(res,key),source:'GitHub direct',fetchedAt:Date.now(),stale:false};
    }catch(e){const local=fallback(key);if(stale&&(!local||stale.fetchedAt>=local.fetchedAt))return stale;if(local)return local;throw e}
  }
  async function read(key,{refresh=false}={}){
    const m=memory.get(key);
    if(!refresh&&m&&Date.now()-m.loaded<(m.result.stale?30000:FRESH))return m.result;
    if(!pending.has(key))pending.set(key,load(key,refresh).then(result=>{memory.set(key,{loaded:Date.now(),result});save(key,result);return result}).finally(()=>pending.delete(key)));
    return pending.get(key);
  }
  async function status(){
    const r=await fetch(BASE+'/status',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw Error('Edge unavailable');return r.json();
  }
  function describe(result){
    const date=result.data?.updated||result.data?.generated||result.data?.sourceUpdated||result.data?.builtAt;
    return (result.stale?result.source+' · may be outdated':result.source)+(date?' · published '+date:'');
  }
  window.VaultPublicData={read,status,describe};
})();
