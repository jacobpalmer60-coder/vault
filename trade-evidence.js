/* Shared league-wide evidence, independent of the viewer's saved team. */
(function(root){
 'use strict';
 const id=v=>String(v),finite=x=>typeof x==='number'&&Number.isFinite(x);
 function reliable(g){return !!(g&&g.tx&&g.tx.transaction_id!=null&&!g.anyMissingValue&&
   !g.tx._ownerAttributionUncertain&&finite(g.fairness?.overallPct));}
 function summarize({tradeActivity=[],allGraded=[],weekErrors=[]}={}){
   const activity=new Map();
   for(const tx of Array.isArray(tradeActivity)?tradeActivity:[]){
     if(!tx||tx.transaction_id==null)continue;
     const key=id(tx.transaction_id),old=activity.get(key);
     if(old)activity.set(key,{...old,...tx,_ownerAttributionUncertain:!!(old._ownerAttributionUncertain||tx._ownerAttributionUncertain)});
     else activity.set(key,tx);
   }
   const priceable=new Map();
   for(const g of Array.isArray(allGraded)?allGraded:[]){
     if(reliable(g)&&!activity.get(id(g.tx.transaction_id))?._ownerAttributionUncertain)priceable.set(id(g.tx.transaction_id),g);
   }
   const all=[...activity.values()],total=all.length;
   const graded=all.filter(tx=>priceable.has(id(tx.transaction_id))).length;
   const weekFailures=Array.isArray(weekErrors)?weekErrors:[];
   const excluded=all.filter(tx=>!priceable.has(id(tx.transaction_id)));
   const allGradeById=new Map((allGraded||[]).filter(g=>g?.tx?.transaction_id!=null).map(g=>[id(g.tx.transaction_id),g]));
   // A complete trade-date comparison survives loss of current owner identity.
   // Do not use today's prices or unverified asset routing to fill missing history.
   const archivedGrades=excluded.flatMap(tx=>{
     const a=tx.leagueArchive,p=a?.price,g=allGradeById.get(id(tx.transaction_id));
     if(!a||!Array.isArray(a.sides)||a.sides.length!==2||!a.sides.every(s=>s.assets?.length&&s.assets.every(x=>finite(x.value)&&x.value>0))||!finite(p?.receivedA)||!finite(p?.receivedB)||p.receivedA<=0||p.receivedB<=0)return [];
     const signed=200*(p.receivedB-p.receivedA)/(p.receivedA+p.receivedB);
     return [{tx:{...tx,_ownerAttributionUncertain:true},archiveOnly:true,created:a.created??tx.created,season:a.season,
       teamA:{rosterId:null,teamName:'Original roster '+a.sides[0].originalRosterId},
       teamB:{rosterId:null,teamName:'Original roster '+a.sides[1].originalRosterId},
       toA:a.sides[0].assets,toB:a.sides[1].assets,valuedAt:'trade',anyMissingValue:false,
       signedPctDiff:signed,pctDiff:Math.abs(signed),fairness:{overallPct:Math.abs(signed),overallSigned:signed,fitMovedIt:false},
       bandPct:g?.bandPct??null,archivePrice:p}];
   });
   const archivePriced=archivedGrades.length,leagueGraded=graded+archivePriced,leagueUngraded=total-leagueGraded;
   return {total,graded,ungraded:total-graded,
     excluded,archivePriced,archivedGrades,leagueGraded,leagueUngraded,ownerUncertain:all.filter(tx=>tx._ownerAttributionUncertain).length,
     missingWeeks:weekFailures.reduce((n,s)=>n+(Array.isArray(s.weeks)?s.weeks.length:0),0),
     weekFailures,pricedIds:new Set(priceable.keys()),
     reliableGrades:[...priceable.values()]};
 }
 function byManager(tradeActivity=[],teams=[]){
   const known=new Set(teams.map(t=>id(t.rosterId))),totals=new Map([...known].map(x=>[x,0]));
   const seen=new Set();
   for(const tx of tradeActivity||[]){
     if(!tx||tx.transaction_id==null||tx._ownerAttributionUncertain)continue;
     const key=id(tx.transaction_id);if(seen.has(key))continue;seen.add(key);
     for(const rid of new Set((tx.roster_ids||[]).filter(x=>x!=null).map(id)))if(known.has(rid))totals.set(rid,totals.get(rid)+1);
   }
   return totals;
 }
 function render(s,{activityHref='activity.html'}={}){
   const n=x=>Number(x).toLocaleString();
   const attr=String(activityHref).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
   const warning=s.missingWeeks>0||s.leagueUngraded>0;
   const entries=[
     [n(s.total),'Recorded trades','Completed Sleeper deals, including ones without a price'],
     [n(s.leagueGraded),'League price coverage','Priceable trades including archived former-manager transactions'],
     [n(s.graded),'Manager-attributed grades','Complete valuation and manager attribution'],
     [n(s.leagueUngraded),'Needs price evidence','Deals without an available complete price comparison'],
     [s.missingWeeks?n(s.missingWeeks):'None','Missing weeks','Transaction-week feeds that failed after retry']
   ];
   const note=(s.leagueUngraded?n(s.leagueUngraded)+' completed trade'+(s.leagueUngraded===1?'':'s')+' cannot receive a trustworthy verdict. ':'')+
     (s.archivePriced?n(s.archivePriced)+' additional historical price comparisons are included in league coverage but not in current manager grades. ':'')+
     (s.ownerUncertain?n(s.ownerUncertain)+' trade'+(s.ownerUncertain===1?' has':'s have')+' uncertain historical ownership. ':'')+
     (s.missingWeeks?n(s.missingWeeks)+' transaction week'+(s.missingWeeks===1?'':'s')+' failed to load; counts may be incomplete.':'No transaction-week fetch failures reported.');
   const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
   const archives=(s.excluded||[]).filter(tx=>tx.leagueArchive);
   const details=archives.length?'<details class="mt-3 text-[12px]"><summary class="cursor-pointer">Historical transactions without manager grades ('+archives.length+') · '+(s.archivePriced||0)+' archived price comparisons</summary><p class="mt-2">Original season roster numbers are not current manager identities. Archived prices are league-level evidence only; no manager grade or win credit is assigned here.</p>'+archives.map(tx=>{
     const a=tx.leagueArchive,p=a.price;
     const reason=tx._ownerAttributionUncertain?'Historical owner uncertain':tx.roster_ids?.some(r=>r==null)?'Historical roster not mapped':!tx.graded?'Grade unavailable':!tx.priced?'Incomplete valuation':'Grade evidence unavailable';
     return '<div class="border-t border-white/10 mt-2 pt-2"><strong>'+esc(a.season)+' · Sleeper #'+esc(tx.transaction_id)+'</strong><p>'+esc(reason)+'</p>'+a.sides.map((side,i)=>'<p class="mt-1">Original roster '+esc(side.originalRosterId)+' received '+esc(side.assets.map(x=>x.name+(finite(x.value)&&x.value>0?' ('+n(x.value)+')':' (price unavailable)')).join(', ')||'no listed assets')+(p?' · adjusted total '+n(i?p.receivedB:p.receivedA):'')+'</p>').join('')+(!p?'<p>Complete historical price comparison unavailable.</p>':'')+'</div>';
   }).join('')+'</details>':'';
   return '<div class="vault-evidence-header"><span class="vault-kicker">LEAGUE TRADE EVIDENCE</span>'+
     '<a class="vault-link" href="'+attr+'">View all activity</a></div>'+
     '<dl class="vault-evidence-metrics">'+entries.map(([value,label,meaning])=>'<div title="'+meaning+'"><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl>'+
     '<p class="vault-evidence-note'+(warning?' vault-evidence-caution':'')+'">'+note+'</p>'+details;
 }
 const api=Object.freeze({reliable,summarize,byManager,render});
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 root.VaultTradeEvidence=api;
})(typeof globalThis==='undefined'?this:globalThis);
