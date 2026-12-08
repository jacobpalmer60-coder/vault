/* Read-only public research data, not used for live roster or valuation decisions. */
(() => {
  const BASE='https://vault-public-data.jacob-palmer60.workers.dev/v1';
  const FILES={crawl:'crawl-stats.json',recovery:'historical-recovery-coverage.json',collection:'league-pull-coverage.json',market:'trade-lab-current.json',players:'player-history.json','recent-sf':'recent-sf.json','recent-oneQB':'recent-oneQB.json'};
  const pending=new Map(),memory=new Map(),FRESH=600000;
  const parse=async(r,key)=>{
    if(!r.ok)throw Error('Source '+r.status);
    const data=await r.json();
    if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid '+key);
    if(key.startsWith('recent-')&&(!Array.isArray(data.trades)||!data.names))throw Error('Invalid trade data');
    if(key==='players'&&!data.players)throw Error('Invalid player data');
    if(key.startsWith('archive-')&&(data.schema!==1||String(data.season)!==key.slice(8)||!data.assets))throw Error('Invalid historical index');
    return data;
  };
  async function load(key){
    const y=key.match(/^archive-(20[0-9]{2})$/)?.[1];
    const file=Object.hasOwn(FILES,key)?FILES[key]:y&&Number(y)>=2024&&Number(y)<=new Date().getUTCFullYear()+1?'archive-lookup/'+y+'.json':null;
    if(!file)throw Error('Unknown public data key');
    const direct='data/market-history/'+file;
    let stale=null;
    try{
      const res=await fetch(BASE+'/data/'+key,{credentials:'omit',signal:AbortSignal.timeout(6500)});
      const data=await parse(res,key),kind=res.headers.get('X-Vault-Cache');
      const at=Number(res.headers.get('X-Vault-Fetched-At'))||Date.now();
      if(kind==='stale')stale={data,source:'cached fallback',fetchedAt:at,stale:true};
      else return {data,source:kind==='hit'?'edge cache':'GitHub via edge',fetchedAt:at,stale:false};
    }catch{}
    try{
      const res=await fetch(direct,{cache:'no-cache',signal:AbortSignal.timeout(12000)});
      return {data:await parse(res,key),source:'GitHub direct',fetchedAt:Date.now(),stale:false};
    }catch(e){if(stale)return stale;throw e}
  }
  async function read(key){
    const m=memory.get(key);
    if(m&&Date.now()-m.loaded<FRESH)return m.result;
    if(!pending.has(key))pending.set(key,load(key).then(result=>{memory.set(key,{loaded:Date.now(),result});return result}).finally(()=>pending.delete(key)));
    return pending.get(key);
  }
  async function status(){
    const r=await fetch(BASE+'/status',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!r.ok)throw Error('Edge unavailable');return r.json();
  }
  function describe(result){
    const date=result.data?.updated||result.data?.generated||result.data?.sourceUpdated||result.data?.builtAt;
    return (result.stale?'Cached fallback · may be outdated':result.source)+(date?' · published '+date:'');
  }
  window.VaultPublicData={read,status,describe};
})();
