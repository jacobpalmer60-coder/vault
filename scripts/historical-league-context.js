'use strict';
// Private queue planning: public reports may emit summary only, never jobs or IDs.
function planArchive(doc,candidateIds,verified,hashId,fingerprint){
  if(!doc||!Number.isInteger(+doc.season)||!doc.trades||typeof doc.trades!=='object'||Array.isArray(doc.trades))throw Error('Invalid season archive');
  const groups=new Map();
  for(const [txid,t] of Object.entries(doc.trades)){
    if(!txid||!Array.isArray(t)||typeof t[1]!=='string'||!t[1])throw Error('Invalid archived trade row');
    if(!groups.has(t[1]))groups.set(t[1],[]);
    groups.get(t[1]).push(txid);
  }
  const ids=new Map();
  for(const id of candidateIds){
    const h=hashId(id);
    if(!groups.has(h))continue;
    if(!ids.has(h))ids.set(h,String(id));
    else if(ids.get(h)!==String(id))ids.set(h,null);
  }
  const summary={season:+doc.season,archiveTrades:0,tradedLeagueSeasons:groups.size,verifiedCollectedLeagues:0,verifiedCollectedTrades:0,pendingResolvableLeagues:0,pendingResolvableTrades:0,unresolvedLeagueIds:0,unresolvedTrades:0};
  const jobs=[];
  for(const [h,txids] of groups){
    txids.sort();
    const digest=fingerprint(txids);
    summary.archiveTrades+=txids.length;
    if(verified[h]===digest){summary.verifiedCollectedLeagues++;summary.verifiedCollectedTrades+=txids.length;continue;}
    const id=ids.get(h);
    if(!id){summary.unresolvedLeagueIds++;summary.unresolvedTrades+=txids.length;continue;}
    summary.pendingResolvableLeagues++;summary.pendingResolvableTrades+=txids.length;
    jobs.push({h,id,season:+doc.season,txids,digest});
  }
  jobs.sort((a,b)=>b.txids.length-a.txids.length||a.h.localeCompare(b.h));
  return {jobs,summary};
}
function matchesArchive(job,payload){
  if(!payload||payload.full!==true||payload.h!==job.h||+payload.league?.season!==job.season||
     !Array.isArray(payload.rosters)||!Array.isArray(payload.traded_picks)||!Array.isArray(payload.transactions)||
     !Array.isArray(payload.drafts)||!payload.draft_picks||!Array.isArray(payload.winners_bracket)||!Array.isArray(payload.losers_bracket))return false;
  if(!Array.from({length:18},(_,i)=>i+1).every(w=>Array.isArray(payload.matchups?.[w])))return false;
  if(payload.drafts.some(d=>!Array.isArray(payload.draft_picks[d.draft_id])))return false;
  const complete=new Set(payload.transactions.filter(t=>t.type==='trade'&&t.status==='complete'&&t.roster_ids?.length===2).map(t=>String(t.transaction_id)));
  return job.txids.every(id=>complete.has(id));
}
module.exports={planArchive,matchesArchive};
