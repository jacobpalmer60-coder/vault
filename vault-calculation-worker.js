/* Browser calculation worker; not a Cloudflare Worker. Same lineup algorithm as live UI. */
importScripts('vault-core.js?v=perf-20261208-3','trade-stress.js?v=sitewide20261129');
self.onmessage=({data:m})=>{
  try{
    if(m.kind!=='stress')throw Error('unknown job');
    Vault._lineupWeeks=m.weeks;
    const options={...m.options,spreadFor:()=>null,lineupOf:(players,positions)=>Vault.seasonLineupDetail(players,positions).total};
    const start=performance.now();
    const stress=VaultTradeStress.evaluate(options);
    const base=VaultTradeStress.evaluate({...options,decline:0,missed:0,tier:'current'});
    self.postMessage({id:m.id,stress,base,ms:performance.now()-start});
  }catch{self.postMessage({id:m.id,error:'Calculation unavailable'})}
};
