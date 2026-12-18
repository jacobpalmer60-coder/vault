// Private offline census. Input is one serialized Managers state per file,
// with Maps written as objects. No network, sampling or league allowlist.
'use strict';
const fs = require('node:fs');
const {strategicSide} = require('../manager-audit');
const Vault = require('./lib-market').loadVault();

function census(states, trials=2000) {
  const seen=new Set(), groups={}, coverage={unique:0,duplicates:0,uncertain:0,unsupported:0,sides:0};
  for (const state of states) {
    const grades=new Map(state.allGraded.map(g=>[String(g.tx.transaction_id),g]));
    for (const tx of state.tradeActivity) {
      if (!tx.seasonLeagueId || !tx.transaction_id) throw Error('Missing season league or transaction key');
      const key=tx.seasonLeagueId+'/'+tx.transaction_id;
      if(seen.has(key)){coverage.duplicates++;continue;}
      seen.add(key);
      coverage.unique++;
      const g=grades.get(String(tx.transaction_id));
      if(tx._ownerAttributionUncertain || g?.tx._ownerAttributionUncertain){coverage.uncertain++;continue;}
      if(!g || tx.roster_ids.length!==2){coverage.unsupported++;continue;}
      const odds=Vault.strategicOdds(g.titleOutlookInput,trials);
      for (const side of ['A','B']) {
        const d=strategicSide(g,side,odds);
        coverage.sides++;
        const group=[tx.season,d.mode||'unknown'].join('/');
        const row=groups[group]??={sides:0};
        row.sides++;
        function add(field,value) {
          if(!Number.isFinite(value))return;
          const x=row[field]??={n:0,total:0};
          x.n++;x.total+=value;
        }
        // Each side has one independently allocated share. Never add a
        // descendant's results to its ancestor or count follow-up scores as gains.
        const a=g.allocatedOutcome?.[side]?.regular;
        add('points',a?.points);
        add('head',a?.head);
        if(g.gameLedger?.[side]?.weekly?.some(w=>w.kind==='median'))add('median',a?.median);
        add('relativeReturnPP',d.gap);
        add('healthyLineup',d.now);
        d.future?.forEach((v,i)=>add('playerDepthY'+(i+1),v));
        add('picksIn',d.picksIn.length);add('picksOut',d.picksOut.length);
        for(const x of d.timing)if(x.position!=null)add(x.buy?'lowBuy':'highSale',Number(x.buy?x.position<=25:x.position>=75));
        if(d.odds)for(const k of ['playoffs','bye','title'])add(k+'PP',d.odds[k][1]-d.odds[k][0]);
      }
    }
  }
  for(const row of Object.values(groups))for(const x of Object.values(row)){
    if(typeof x==='object'){x.mean=x.total/x.n;delete x.total;}
  }
  return {coverage,groups};
}
module.exports=census;
if(require.main===module){
  if(process.argv.length<3)throw Error('Pass private Managers JSON files in newest-first order');
  function* states(){for(const file of process.argv.slice(2))yield JSON.parse(fs.readFileSync(file,'utf8'));}
  console.log(JSON.stringify(census(states()),null,2));
}
