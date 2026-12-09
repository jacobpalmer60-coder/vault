/* Browser calculation worker; not a Cloudflare Worker. Same lineup algorithm as live UI. */
importScripts('vault-core.js?v=9991d1d1','trade-stress.js?v=65136d98');
self.onmessage=({data:m})=>{
  try{
    if(m.kind==='simulate'){
      const start=performance.now();
      // Full structured-clone snapshot; never read previous job state or live APIs.
      Vault._lineupWeeks=m.weeks;
      Vault._availById=new Map(m.availability);
      Vault.planOverride={...m.planOverride};
      Vault._cwRate=new WeakMap();Vault._cwProj=new WeakMap();
      const result=Vault.simulateTrade(m.teams,m.slots,m.teamAId,m.teamBId,m.giveA,m.giveB);
      self.postMessage({id:m.id,result,ms:performance.now()-start});return;
    }
    if(m.kind!=='stress')throw Error('unknown job');
    Vault._lineupWeeks=m.weeks;
    const options={...m.options,spreadFor:()=>null,lineupOf:(players,positions)=>Vault.seasonLineupDetail(players,positions).total};
    const start=performance.now();
    const stress=VaultTradeStress.evaluate(options);
    const base=VaultTradeStress.evaluate({...options,decline:0,missed:0,tier:'current'});
    self.postMessage({id:m.id,stress,base,ms:performance.now()-start});
  }catch{self.postMessage({id:m.id,error:'Calculation unavailable'})}
};
