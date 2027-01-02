/* Shared retrospective trade outcomes for any league, not a new grading formula.
   Keep actual games, modeled reversal, joint allocations and market returns separate. */
(function(root){
'use strict';
const finite=Number.isFinite,game=v=>[0,.5,1].includes(v),id=v=>v==null?'':String(v);
const ownerSide=(g,owner)=>g?.tx?._ownerAttributionUncertain?null:id(g?.teamA?.rosterId)===id(owner)?'A':id(g?.teamB?.rosterId)===id(owner)?'B':null;
const escape=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
// Display only: exact zero and missing stay distinct from a nonzero value that
// rounds to zero at this precision (shown with ≈ and its sign).
const signed=(v,d=1)=>{
 if(!finite(v))return '—';
 const eps=.5*10**(-d),zero=(0).toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d});
 if(v===0)return zero;
 if(Math.abs(v)<eps)return '≈'+(v>0?'+':'−')+zero;
 return (v>0?'+':'')+v.toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d});
};
// Keep estimated zero and rounded nonzero distinct without changing the stored value.
const measureNote=(v,{d=1,estimate=false,parts=[]}={})=>{
 if(!finite(v))return '';
 const eps=.5*10**(-d);
 if(Math.abs(v)>=eps)return '';
 if(v===0)return '<small class="impact-note">'+(estimate?'Estimated zero':'Actual zero')+'</small>';
 const nz=(parts||[]).filter(p=>finite(p)&&Math.abs(p)>=eps);
 if(nz.some(p=>p>0)&&nz.some(p=>p<0))return '<small class="impact-note">'+(estimate?'Estimated · ':'')+'Offsetting contributions · '+parts.map(p=>signed(p,d)).join(' / ')+'</small>';
 return '<small class="impact-note ds-evidence ds-evidence-partial">'+(estimate?'Estimated · ':'')+'Rounded nonzero · '+signed(v,d+2)+'</small>';
};
const num=v=>finite(v)?v.toLocaleString(undefined,{maximumFractionDigits:1}):'—';
// Regular-season allocated wins are unavailable when no covered regular weeks exist.
const regularAllocation=(g,s)=>{const a=g?.allocatedOutcome?.[s]?.regular;return a&&a.weeks>0&&finite(a.head)&&finite(a.median)?a.head+a.median:null;};
const color=v=>finite(v)&&v>.00001?'text-emerald-400':finite(v)&&v<-.00001?'text-rose-400':'text-zinc-300';
const formatRecord=r=>r?r.w+'–'+r.l+(r.t?'–'+r.t:''):'—';
const validWeek=x=>Number.isInteger(x.year)&&x.year>=2000&&Number.isInteger(x.week)&&x.week>=1&&x.week<=22;
const assetKey=a=>a?.type==='player'&&id(a.id)?'player:'+id(a.id):
 a?.type==='pick'&&[a.season,a.round,Number(a.original)].every(v=>Number.isInteger(v)&&v>0)?'pick:'+a.season+'-'+a.round+'-'+a.original:null;
const assetTitle=(a,mark)=>a?.name||mark?.name||(a?.type==='pick'?'Pick '+[a.season,a.round,a.original].filter(v=>v!=null).join(' '):'Asset');
const dateText=p=>p?.date||(finite(p?.at)?new Date(p.at).toISOString().slice(0,10):null);
// Additive package sums from stored asset values. Every listed asset needs a
// positive finite price; a missing or zero value makes the whole sum unknown.
const assetValueSum=list=>{
 if(!Array.isArray(list)||!list.length)return null;
 if(!list.every(a=>a&&typeof a.value==='number'&&finite(a.value)&&a.value>0))return null;
 return list.reduce((n,a)=>n+a.value,0);
};
const signedGap=(a,b)=>typeof a==='number'&&typeof b==='number'&&finite(a)&&finite(b)&&a>=0&&b>=0&&a+b>0?200*(a-b)/(a+b):null;
// Descriptive package mix and concentration. Counts stay known when prices are
// missing; value fields are withheld unless every asset is priced. Not a grade input.
function packageMix(list){
 const assets=Array.isArray(list)?list.filter(Boolean):[];
 const players=assets.filter(a=>a.type==='player').length,picks=assets.filter(a=>a.type==='pick').length;
 const valueKnown=assets.length>0&&assets.every(a=>typeof a.value==='number'&&finite(a.value)&&a.value>0);
 const counts={count:assets.length,playerCount:players,pickCount:picks,otherCount:assets.length-players-picks};
 if(!valueKnown)return {valueKnown:false,...counts,total:null,playerValue:null,pickValue:null,pickSharePct:null,topSharePct:null,hhi:null,largest:null};
 const total=assets.reduce((n,a)=>n+a.value,0),pickValue=assets.filter(a=>a.type==='pick').reduce((n,a)=>n+a.value,0);
 const shares=assets.map(a=>a.value/total),hhi=shares.reduce((n,x)=>n+x*x,0);
 const largest=assets.reduce((best,a)=>a.value>best.value?a:best,assets[0]);
 return {valueKnown:true,...counts,total,playerValue:total-pickValue,pickValue,
  pickSharePct:100*pickValue/total,topSharePct:100*Math.max(...shares),hhi,
  largest:{name:largest.name||null,type:largest.type||null,value:largest.value}};
}
// Today's package marks are independent of whether a trustworthy trade-date price
// exists. They read toAToday/toBToday (and the stored official package-curve fields
// when available); no trade-date value is inferred from them.
function todayPackage(g,side='A'){
 const s=side==='B'?'B':'A',other=s==='A'?'B':'A';
 const listA=g?.['to'+s+'Today'],listB=g?.['to'+other+'Today'];
 const received=assetValueSum(listA),sent=assetValueSum(listB);
 const complete=received!==null&&sent!==null;
 const pkgPct=finite(g?.todaySignedPctDiff)?(s==='A'?-g.todaySignedPctDiff:g.todaySignedPctDiff):null;
 const pkgEdge=finite(g?.dValueAdjAToday)?(s==='A'?g.dValueAdjAToday:-g.dValueAdjAToday):null;
 return {available:complete,received:complete?received:null,sent:complete?sent:null,
  edge:complete?received-sent:null,pct:complete?signedGap(received,sent):null,
  packageAvailable:pkgPct!==null||pkgEdge!==null,packagePct:pkgPct,packageEdge:pkgEdge};
}
function basisAgreement(additivePct,packagePct){
 if(!finite(additivePct)||!finite(packagePct))return null;
 const dir=x=>Math.abs(x)<0.5?0:Math.sign(x);
 const ad=dir(additivePct),pd=dir(packagePct);
 return {gapPct:Math.abs(additivePct-packagePct),directionAgrees:ad===pd,
  material:ad!==0&&pd!==0&&ad!==pd&&Math.abs(additivePct-packagePct)>=10};
}
// Same-price-basis evidence for decision time and today. Additive sums and the
// official package curve are separate measurements; never blend or relabel them.
function priceHorizons(g,side='A'){
 const s=side==='B'?'B':'A',other=s==='A'?'B':'A';
 const atTradeKnown=!!g&&g.valuedAt==='trade'&&!g.anyMissingValue;
 const recAt=atTradeKnown?assetValueSum(g?.['to'+s]):null,sentAt=atTradeKnown?assetValueSum(g?.['to'+other]):null;
 const additiveAt=recAt!==null&&sentAt!==null?{available:true,received:recAt,sent:sentAt,edge:recAt-sentAt,pct:signedGap(recAt,sentAt)}:{available:false,received:null,sent:null,edge:null,pct:null};
 const pkgPctAt=atTradeKnown&&finite(g?.signedPctDiff)?(s==='A'?-g.signedPctDiff:g.signedPctDiff):null;
 const pkgEdgeAt=atTradeKnown&&finite(g?.dValueAdjA)?(s==='A'?g.dValueAdjA:-g.dValueAdjA):null;
 const today=todayPackage(g,s);
 const additiveToday=today.available?{received:today.received,sent:today.sent,edge:today.edge,pct:today.pct}:null;
 return {side:s,additiveBasis:'sum of stored asset prices (additive)',packageBasis:'Vault official package curve (VBA)',
  atTrade:{available:additiveAt.available,additive:additiveAt,
   package:{available:pkgPctAt!==null||pkgEdgeAt!==null,pct:pkgPctAt,edge:pkgEdgeAt},
   agreement:basisAgreement(additiveAt.pct,pkgPctAt)},
  today:{available:today.available,additive:additiveToday,
   package:{available:today.packageAvailable,pct:today.packagePct,edge:today.packageEdge},
   agreement:basisAgreement(today.pct,today.packagePct)},
  change:{additiveEdge:additiveAt.available&&today.available?today.edge-additiveAt.edge:null,
   additivePct:additiveAt.available&&today.available?today.pct-additiveAt.pct:null,
   packagePct:pkgPctAt!==null&&today.packagePct!==null?today.packagePct-pkgPctAt:null,
   packageEdge:pkgEdgeAt!==null&&today.packageEdge!==null?today.packageEdge-pkgEdgeAt:null}};
}
function riskHorizon(receivedList,sentList){
 const received=packageMix(receivedList),sent=packageMix(sentList);
 const available=received.valueKnown&&sent.valueKnown;
 return {available,received,sent,
  draftCapital:{picksReceived:received.pickCount,picksSent:sent.pickCount,netPicks:received.pickCount-sent.pickCount,
   pickValueReceived:available?received.pickValue:null,pickValueSent:available?sent.pickValue:null,
   netPickValue:available?received.pickValue-sent.pickValue:null},
  concentration:available?{receivedHhi:received.hhi,sentHhi:sent.hhi,
   receivedTopSharePct:received.topSharePct,sentTopSharePct:sent.topSharePct}:null};
}
function tradeRisk(g,side='A'){
 const s=side==='B'?'B':'A',other=s==='A'?'B':'A';
 const atTradeKnown=!!g&&g.valuedAt==='trade'&&!g.anyMissingValue;
 return {side:s,
  atTrade:atTradeKnown?riskHorizon(g?.['to'+s],g?.['to'+other]):{available:false,reason:'Trade-date prices unavailable or incomplete',received:null,sent:null,draftCapital:null,concentration:null},
  today:riskHorizon(g?.['to'+s+'Today'],g?.['to'+other+'Today'])};
}
// Explicit three-horizon audit of one recorded trade. Decision-time evidence uses
// only trade-date inputs; observed evidence is post-trade and counterfactual;
// today's marks are unrealized. Nothing here rewrites the official grade or price.
function tradeAudit(g){
 const sides={};
 for(const side of ['A','B']){
  const r=sideResult(g,side),ph=priceHorizons(g,side),risk=tradeRisk(g,side);
  const strategy=g?.historicalStrategy?.[side]||null;
  const prov=strategy?.provisional||null,production=prov?.productionChange||null;
  const atTrade={available:ph.atTrade.available,
   additive:ph.atTrade.additive,package:ph.atTrade.package,agreement:ph.atTrade.agreement,
   officialFairnessPct:ph.atTrade.available&&finite(g?.fairness?.overallPct)?g.fairness.overallPct:null,
   officialGradeBucket:ph.atTrade.available&&g?.bucket?g.bucket:null,
   strategicUsefulness:strategy?{available:true,mode:strategy.mode||prov?.mode||null,
    healthyLineupDelta:finite(strategy.healthyDelta)?strategy.healthyDelta:null,label:strategy.label||null,tier:strategy.tier||null,
    estimatedHistorical:strategy.estimatedHistorical===true,basis:'reconstructed pre-trade evidence; not an archived forecast'}:{available:false,reason:g?.historicalEvidence?.reason||'historical strategic evidence unavailable'},
   rosterConstruction:prov?{lineupNow:finite(prov.lineupNow)?prov.lineupNow:null,rosterNow:finite(prov.rosterNow)?prov.rosterNow:null,
    current:finite(prov.current)?prov.current:null,future:Array.isArray(prov.future)?prov.future:null,pickShare:finite(prov.pickShare)?prov.pickShare:null,
    hasPicks:typeof prov.hasPicks==='boolean'?prov.hasPicks:null,productionChange:production||null}:null,
   startingLineup:strategy?{healthyDelta:finite(strategy.healthyDelta)?strategy.healthyDelta:null,
    injuryDelta:finite(strategy.injuryDelta)?strategy.injuryDelta:null,depthCredit:finite(strategy.depthCredit)?strategy.depthCredit:null}:null,
   depth:production?{cover:finite(production.cover)?production.cover:null,reserve:finite(production.reserve)?production.reserve:null,partial:production.partial===true}:null,
   draftCapital:risk.atTrade.draftCapital,concentration:risk.atTrade.concentration,
   opportunityCost:ph.atTrade.available?{additiveValueSent:ph.atTrade.additive.sent,additiveValueReceived:ph.atTrade.additive.received,
    netAdditiveEdge:ph.atTrade.additive.edge,valueSacrificedIfNegative:ph.atTrade.additive.edge<0?-ph.atTrade.additive.edge:0,
    note:'Additive market value surrendered at trade; comparable alternatives and manager willingness are not observed.'}:{available:false}};
  const today={available:ph.today.available,additive:ph.today.additive,package:ph.today.package,agreement:ph.today.agreement,
   storedPriceOnlyBucket:!g?.valuedAt||g.valuedAt==='today'?(g?.bucket||null):null,
   storedPriceOnlyFairnessPct:(!g?.valuedAt||g.valuedAt==='today')&&finite(g?.fairness?.overallPct)?g.fairness.overallPct:null,
   receivedChange:finite(r.receivedChange)?r.receivedChange:null,sentChange:finite(r.sentChange)?r.sentChange:null,
   receivedChangePct:finite(r.receivedChangePct)?r.receivedChangePct:null,sentChangePct:finite(r.sentChangePct)?r.sentChangePct:null,
   relativeSwing:finite(r.swing)?r.swing:ph.change.additiveEdge,
   draftCapital:risk.today.draftCapital,concentration:risk.today.concentration,
   note:'Current marks are unrealized and independent of whether decision-time prices were complete.'};
  const observed={lineupDeltaPpg:finite(r.ppg)?r.ppg:null,
   directReversal:r.direct?{games:r.direct.games,net:r.direct.net,actual:r.direct.actual,without:r.direct.without,rescued:r.direct.rescued,lost:r.direct.lost}:null,
   jointAllocation:finite(r.share?.total)?{total:r.share.total,regular:r.share.regular,playoff:r.share.playoff,approximate:r.share.approximate}:null,
   unresolvedPicks:r.unresolvedPicks?.length||0,convertedPicks:r.convertedPicks?.length||0,
   note:'Observed production and counterfactual results never replace decision-time evidence.'};
  sides[side]={decisionTime:atTrade,observed,today,change:ph.change,
   separation:{decisionTimeUsesPostTradeData:false,observedOverwritesDecisionTime:false,
    consistentBasis:{additive:'asset.value sums',package:'stored official package-curve fields'}}};
 }
 return {available:true,tradeId:id(g?.tx?.transaction_id)||null,valuedAt:g?.valuedAt||null,
  uncertainOwnership:!!g?.tx?._ownerAttributionUncertain,sides};
}
// A package figure is comparable only when every asset observation behind it
// carries a verified calendar date and all of those dates match. Entirely
// undated prices, partly undated prices and differing dates all withhold it.
function sameObservationDates(dates){
 return dates.length>0&&dates.every(Boolean)&&new Set(dates).size===1;
}
const distinctDates=dates=>[...new Set(dates.filter(Boolean))].sort();
function observationDateIssue(dates){
 if(!dates.length)return null;
 if(!dates.every(Boolean))return {issue:'missing',dates:distinctDates(dates)};
 const unique=distinctDates(dates);
 return unique.length===1?null:{issue:'different',dates:unique};
}
// A quote observation only describes what was known at each date. Missing and
// immature horizons stay unknown; no value is inferred from an absent quote.
function timingMark(mark){
 const base=mark?.base?.value;if(!finite(base)||base<=0)return null;
 const prior=finite(mark.prior30)?mark.prior30:null;
 const trend=prior===null?'unavailable':prior<=-10?'falling':prior>=10?'rising':'stable';
 const r=mark.range,rank=finite(r?.position)&&finite(r?.low)&&finite(r?.high)&&r.high>r.low?r.position:null;
 const range=rank===null?null:{low:r.low,high:r.high,position:rank,signal:rank<=25?'lower quarter':rank>=75?'upper quarter':'middle half'};
 const horizons=(mark.horizons||[]).map(h=>({days:h.days,mature:!!h.mature,
  value:finite(h.value?.value)?h.value.value:null,date:h.value?.date||null,at:h.value?.at??null,change:finite(h.change)?h.change:null}));
 const latest=finite(mark.latest?.value)?mark.latest.value:null;
 return {base,date:mark.base?.date||null,baseAt:mark.base?.at??null,latest,latestDate:mark.latest?.date||null,
  changePct:finite(mark.change)?mark.change:latest!==null?100*(latest/base-1):null,
  prior30:prior,priorDate:mark.priorDate||dateText({at:mark.priorAt}),priorAt:mark.priorAt??null,trend,range,horizons};
}
const dayMs=86400000;
// A pick mark is one fixed trade-date slot key. Show that slot plainly and
// never present price movement of the tier as a change in the projected slot.
function pickSlotInfo(asset,mark){
 if(asset?.type!=='pick'&&!mark?.slot)return null;
 const s=mark?.slot||asset?.historicalPickSlot||null;
 const round=Number.isInteger(s?.round)?s.round:Number.isInteger(asset?.round)?asset.round:null;
 const season=Number.isInteger(asset?.season)?asset.season:Number.isInteger(s?.season)?s.season:null;
 return {season,round,tier:['early','mid','late'].includes(s?.tier)?s.tier:null,basis:s?.basis||null,
  original:asset?.original??s?.original??null,fixed:true,slotChangesIncluded:false};
}
function pickSlotText(slot){
 if(!slot)return '';
 const label=[slot.season?String(slot.season):null,slot.round?'round '+slot.round:null,slot.tier?slot.tier+' tier':null].filter(Boolean).join(' ');
 return 'Fixed trade-date slot'+(label?': '+label:'')+(slot.basis?' ('+slot.basis+')':'')+' · price movement only; projected slot changes excluded';
}
function assetSaleHistory(mark){
 const t=timingMark(mark);if(!t)return null;
 const horizons=t.horizons.filter(h=>h.mature&&finite(h.change)&&h.value!==null).map(h=>({
  days:h.days,change:h.change,valueAtSale:t.base,valueAfter:h.value,
  avoided:h.change<0?t.base-h.value:0,missed:h.change>0?h.value-t.base:0,
  observedDate:h.date,observedAt:h.at,belowPriorHigh:!!t.range&&t.base<t.range.high
 }));
 if(!horizons.length)return null;
 return {base:t.base,belowPriorHigh:!!t.range&&t.base<t.range.high,horizons};
}
// Complete outgoing package at each supported horizon. All package metrics use
// the same outgoing base and the same horizon observation window. Declines are
// gross avoided depreciation; rises are gross missed appreciation; net combines both.
function outgoingAnalysis(g,soldRows){
 const baseComplete=soldRows.length>0&&soldRows.every(r=>r.evidence&&finite(r.evidence.base)&&r.evidence.base>0);
 const baseObservationDates=soldRows.map(r=>dateText(r.mark?.base));
 const baseDateIssue=baseComplete?observationDateIssue(baseObservationDates)?.issue||null:null;
 const baseSameDate=baseComplete&&baseDateIssue===null;
 const base=baseSameDate?soldRows.reduce((n,r)=>n+r.evidence.base,0):null;
 const daySet=new Set();
 for(const r of soldRows)for(const h of r.mark?.horizons||[])if(Number.isInteger(h?.days)&&h.days>0)daySet.add(h.days);
 const horizons=[...daySet].sort((a,b)=>a-b).map(days=>{
  const assets=soldRows.map(r=>{
   const e=r.evidence,h=e?.horizons?.find(x=>x.days===days);
   const matured=!!h?.mature;
   const observed=!!e&&matured&&h.value!==null&&finite(h.value)&&finite(h.change);
   const status=!e?'missing-price':!h?'horizon-missing':!matured?'pending':observed?'observed':'missing-price';
   return {name:r.name,type:r.type,base:e?.base??null,valueAfter:observed?h.value:null,
    change:observed?h.change:null,avoided:observed&&h.change<0?e.base-h.value:0,
    missed:observed&&h.change>0?h.value-e.base:0,observedDate:observed?h.date:null,
    observedAt:observed?h.at:null,status,belowPriorHigh:!!e?.range&&e.base<e.range.high};
  });
  const allObserved=assets.length>0&&assets.every(x=>x.status==='observed');
  const observationDates=assets.filter(x=>x.status==='observed').map(x=>x.observedDate);
  const dates=distinctDates(observationDates);
  const dateIssue=allObserved?observationDateIssue(observationDates):null;
  const sameDate=allObserved?dateIssue===null:dates.length<=1;
  const allMature=soldRows.length>0&&soldRows.every(r=>{const h=r.evidence?.horizons?.find(x=>x.days===days);return !!h?.mature;});
  const missingPrice=!baseComplete||assets.some(x=>['missing-price','horizon-missing'].includes(x.status));
  const dateMissing=baseComplete&&(baseDateIssue==='missing'||(allObserved&&dateIssue?.issue==='missing'));
  const dateDifferent=baseComplete&&(baseDateIssue==='different'||(allObserved&&dateIssue?.issue==='different'));
  const complete=baseSameDate&&allObserved&&sameDate;
  const status=complete?'observed':missingPrice?'missing-price':dateMissing?'observation-date-missing':dateDifferent?'observation-date-mismatch':allMature?'missing-price':'pending';
  const valueAfter=complete?assets.reduce((n,x)=>n+x.valueAfter,0):null;
  const avoidedLoss=complete?assets.reduce((n,x)=>n+x.avoided,0):null;
  const missedGain=complete?assets.reduce((n,x)=>n+x.missed,0):null;
  const netChange=complete?valueAfter-base:null;
  return {days,targetAt:finite(g.created)?g.created+days*dayMs:null,
   targetDate:finite(g.created)?new Date(g.created+days*dayMs).toISOString().slice(0,10):null,
   mature:complete,complete,status,base:complete?base:null,valueAfter,assetCount:soldRows.length,
   observedDates:dates,observedFrom:dates[0]||null,observedTo:dates[dates.length-1]||null,sameDate,
   avoidedLoss,avoidedLossPct:complete&&base>0?100*avoidedLoss/base:null,
   missedGain,missedGainPct:complete&&base>0?100*missedGain/base:null,
   netChange,netReturnPct:complete&&base>0?100*netChange/base:null,assets};
 });
 return {base,baseDates:distinctDates(baseObservationDates),baseDateIssue,baseSameDate,assetCount:soldRows.length,observed:baseSameDate,horizons};
}
function pickOutcome(asset,node){
 if(!asset||asset.type!=='pick')return null;
 if(!node)return {status:'conversion-unknown',unresolved:true,label:'Draft conversion unavailable',converted:null};
 if(node.custodyGap||(node.children||[]).some(c=>c.status==='custody-gap'))return {status:'custody-unverified',unresolved:true,label:'Draft conversion unverified',converted:null};
 if(node.status==='drafted'){
  const child=(node.children||[]).find(c=>c.asset?.startsWith('player:'));
  if(!child)return {status:'conversion-unknown',unresolved:true,label:'Draft conversion unavailable',converted:null};
  return {status:'converted',unresolved:false,label:'Drafted'+(child.name?' '+child.name:''),
   converted:{asset:child.asset,name:child.name||child.asset,production:child.production||null}};
 }
 if(['custody-gap','uncertain-transfer','trace-limit'].includes(node.status))return {status:'custody-unverified',unresolved:true,label:'Draft conversion unverified',converted:null};
 if(node.status==='traded'){
  const moved=(node.children||[]).map(c=>c.name||c.asset).filter(Boolean);
  return {status:'moved',unresolved:true,label:'Moved in a later trade'+(moved.length?' → '+moved.join(', '):''),converted:null};
 }
 if(node.status==='no-recorded-exit')return {status:'outstanding',unresolved:true,label:'Unresolved draft right',converted:null};
 return {status:'unknown',unresolved:true,label:'Outcome unavailable',converted:null};
}
// Complete per-asset longitudinal evidence for player and draft-pick packages.
// Package-level comparisons still require every asset price; per-asset evidence
// remains visible when one quote is missing instead of turning into zero.
function timingDetail(g){
 if(!g||!['A','B'].every(s=>Array.isArray(g['to'+s])&&g['to'+s].length))return null;
 const all=[...g.toA.map(asset=>({side:'A',asset})),...g.toB.map(asset=>({side:'B',asset}))];
 const keys=all.map(x=>assetKey(x.asset));
 const duplicate=new Set(keys.filter((k,i)=>k&&keys.indexOf(k)!==i));
 const roots={A:new Map((g.assetLineage?.A?.roots||[]).map(n=>[n.asset,n])),B:new Map((g.assetLineage?.B?.roots||[]).map(n=>[n.asset,n]))};
 const marks={A:new Map(),B:new Map()};
 for(const side of ['A','B'])for(const [type,list] of [['player',g.marketTiming?.[side]],['pick',g.pickTiming?.[side]]]){
  for(const mark of list||[]){const k=type+':'+mark.id;marks[side].set(k,marks[side].has(k)?null:mark);}
 }
 const rows=all.map(({side,asset})=>{
  const k=assetKey(asset);
  const row={side,asset,key:k,type:asset?.type||null,id:asset?.type==='player'?id(asset.id):k?k.slice(5):null,
   name:assetTitle(asset),markStatus:k?'missing-price':'unidentified',status:k?'missing-price':'unidentified',evidence:null};
  if(!k)return row;
  row.name=assetTitle(asset,marks[side].get(k));
  if(asset?.type==='pick'){
   row.fixedSlot=pickSlotInfo(asset,marks[side].get(k));
   row.slotLabel=pickSlotText(row.fixedSlot);
  }
  if(duplicate.has(k)){row.markStatus='duplicate-identity';row.status='duplicate-identity';return row;}
  const mark=marks[side].get(k);
  if(mark===undefined)return row;
  if(mark===null){row.markStatus='conflicting-quotes';row.status='conflicting-quotes';return row;}
  const evidence=timingMark(mark);row.mark=mark;row.evidence=evidence;
  if(!evidence){row.markStatus='missing-price';row.status='missing-price';return row;}
  row.markStatus='observed';row.status='observed';
  if(asset.type==='pick'){const outcome=pickOutcome(asset,roots[side].get(k));row.pick=outcome;row.pickStatus=outcome.label;}
  return row;
 });
 const sides={};
 for(const s of ['A','B']){
  const other=s==='A'?'B':'A',own=rows.filter(r=>r.side===s),sold=rows.filter(r=>r.side===other);
  const ownObs=own.filter(r=>r.evidence),soldObs=sold.filter(r=>r.evidence);
  const total=xs=>xs.length&&xs.every(r=>r.evidence)&&sameObservationDates(xs.map(r=>r.evidence.date))?xs.reduce((n,r)=>n+r.evidence.base,0):null;
  const sales=soldObs.map(r=>{const e=assetSaleHistory(r.mark);return e?{name:r.name,type:r.type,...e}:null;}).filter(Boolean);
  const outgoing=outgoingAnalysis(g,sold);
  const picks=own.filter(r=>r.type==='pick').map(r=>({name:r.name,key:r.key,
   status:r.pick?.status||'conversion-unknown',unresolved:r.pick?r.pick.unresolved:true,
   label:r.pick?.label||'Draft conversion unavailable',converted:r.pick?.converted||null,
   fixedSlot:r.fixedSlot||null}));
  sides[s]={assets:own,base:total(own),sentBase:total(sold),
   observed:own.every(r=>r.status==='observed')&&sold.every(r=>r.status==='observed'),
   sales,outgoing,picks,
   boughtLower:ownObs.filter(r=>r.evidence.range?.signal==='lower quarter').length,
   soldHigher:soldObs.filter(r=>r.evidence.range?.signal==='upper quarter').length};
 }
 const pkg=tradeTiming(g);
 const dateMismatches=[];
 if(rows.every(r=>r.evidence)&&rows.length){
  const add=(checkpoint,dates)=>{const issue=observationDateIssue(dates);if(issue)dateMismatches.push({checkpoint,...issue});};
  add('base price',rows.map(r=>r.evidence.date));
  if(rows.every(r=>finite(r.evidence.prior30)))add('prior 30-day price',rows.map(r=>r.evidence.priorDate));
  for(const h of pkg?.horizons||[]){
   if(!h.mature)continue;
   const hs=rows.map(r=>r.evidence.horizons.find(x=>x.days===h.days));
   if(hs.some(x=>!x?.mature))continue;
   add(h.days+'d horizon',hs.map(x=>x.date));
  }
 }
 const daysObserved=[...new Set(rows.flatMap(r=>(r.evidence?.horizons||[]).map(h=>h.days)))].filter(d=>Number.isInteger(d)&&d>0).sort((a,b)=>a-b);
 const horizons=pkg?pkg.horizons:daysObserved.map(days=>({days,mature:rows.length>0&&rows.every(r=>r.evidence?.horizons?.find(h=>h.days===days)?.mature),swing:null}));
 for(const s of ['A','B']){
  const i=s==='A'?0:1;
  sides[s].momentum=pkg?.momentum?{received:pkg.momentum[i],sent:pkg.momentum[1-i],relative:pkg.momentum[i]-pkg.momentum[1-i]}:null;
  sides[s].boughtLow=pkg?.momentum?pkg.momentum[i]<=pkg.momentum[1-i]-10:null;
  sides[s].soldHigh=pkg?.momentum?pkg.momentum[1-i]>=pkg.momentum[i]+10:null;
 }
 const unresolvedAssets=rows.filter(r=>r.status!=='observed').map(r=>({side:r.side,name:r.name,status:r.status}));
 const unresolvedPicks=rows.filter(r=>r.type==='pick'&&r.pick?.unresolved).map(r=>({side:r.side,name:r.name,status:r.pick.status,label:r.pick.label}));
 const converted=rows.filter(r=>r.type==='pick'&&r.pick?.converted).map(r=>({side:r.side,name:r.name,...r.pick.converted}));
 return {available:!!pkg,mixed:rows.some(r=>r.type==='pick'),initial:pkg?.initial??null,momentum:pkg?.momentum??null,
  horizons,assets:rows,sides,
  unresolved:{assets:unresolvedAssets,picks:unresolvedPicks},converted,
  incomplete:{horizons:horizons.filter(h=>!h.mature).map(h=>h.days),
   missingAssets:rows.filter(r=>r.status==='missing-price').map(r=>r.name)},dateMismatches,
  reason:pkg?null:rows.some(r=>r.status==='duplicate-identity')?'duplicate-identity':unresolvedAssets.length?'missing-or-unusable-price':'unavailable'};
}
// Only exact, valid recorded decisions, once per season/week/kind. A conflict
// makes that game unknown; it may not contribute twice (including across phases).
function cleanGames(input){
 const found=new Map(),bad=new Set();
 for(const x of input||[]){
  if(!x||!validWeek(x)||!['head-to-head','median'].includes(x.kind)||!['regular','playoff'].includes(x.phase)||!game(x.actual)||!game(x.without)||x.kind==='median'&&x.phase==='playoff')continue;
  const k=[x.year,x.week,x.kind].join('|'),p=found.get(k);
  if(p&&(p.actual!==x.actual||p.without!==x.without||p.phase!==x.phase||!!p.championship!==!!x.championship))bad.add(k);
  else if(!p)found.set(k,x);
 }
 return [...found].filter(([k])=>!bad.has(k)).map(([,v])=>v).sort((a,b)=>a.year-b.year||a.week-b.week||a.kind.localeCompare(b.kind));
}
function summarize(input){
 const games=cleanGames(input);if(!games.length)return null;
 const actual={w:0,l:0,t:0},without={w:0,l:0,t:0},record=(r,v)=>r[v===1?'w':v===0?'l':'t']++;
 let net=0,rescued=0,lost=0,ties=0,titleNet=0,titleGames=0,regular=0,playoff=0;
 for(const x of games){
  record(actual,x.actual);record(without,x.without);net+=x.actual-x.without;
  if(x.actual===1&&x.without===0)rescued++;if(x.actual===0&&x.without===1)lost++;
  if(x.actual!==x.without&&(x.actual===.5||x.without===.5))ties++;
  if(x.phase==='playoff')playoff++;else regular++;
  if(x.championship&&x.phase==='playoff'){titleGames++;titleNet+=x.actual-x.without;}
 }
 return {games:games.length,actual,without,net,rescued,lost,ties,titleGames,titleNet,regular,playoff,weekly:games};
}
function weeklySeries(input){
 const grouped=new Map();
 for(const x of cleanGames(input)){const k=x.year+'|'+x.week; if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(x);}
 const result=[];let current=null,cumulative=0;
 for(const rows of grouped.values()){
  const {year,week,phase,championship}=rows[0];
  if(year!==current){cumulative=0;current=year;}
  const s=summarize(rows);cumulative+=s.net;
  result.push({year,week,phase,championship:rows.some(x=>x.championship),...s,cumulative});
 }
 return result;
}
// Compare two observed results for the same score. Only paired regular weeks qualify.
function opponentDraw(input){
 const pairs=new Map();
 for(const g of cleanGames(input)){
  if(g.phase!=='regular')continue;
  const key=g.year+'|'+g.week;
  if(!pairs.has(key))pairs.set(key,{});
  pairs.get(key)[g.kind]=g.actual;
 }
 const covered=[...pairs.values()].filter(p=>game(p.median)&&game(p['head-to-head']));
 return covered.length?{weeks:covered.length,delta:covered.reduce((n,p)=>n+p['head-to-head']-p.median,0)}:null;
}
function portfolioGames(regular,playoffs){
 const out=[];
 for(const [p,phase] of [[regular,'regular'],[playoffs,'playoff']])for(const w of p?.weekly||[]){
  const common={year:w.year,week:w.week,phase,scoreActual:w.with?.points,scoreWithout:w.without?.points,championship:phase==='playoff'&&!!w.championship};
  out.push({...common,kind:'head-to-head',opponent:w.with?.opponent,targetActual:w.with?.opponentPoints,targetWithout:w.without?.opponentPoints,actual:w.with?.head,without:w.without?.head});
  if(phase==='regular'&&w.hasMedian)out.push({...common,kind:'median',targetActual:w.with?.medianTarget,targetWithout:w.without?.medianTarget,actual:w.with?.median,without:w.without?.median});
 }
 return cleanGames(out);
}
function allocated(regular,playoff){
 const reg=regular?.weeks>0&&finite(regular.head)&&finite(regular.median)?regular.head+regular.median:null;
 const post=playoff?.weeks>0&&finite(playoff.head)?playoff.head:null;
 return {approximate:!!(regular?.approxWeeks||playoff?.approxWeeks),regular:reg,playoff:post,total:reg===null&&post===null?null:(reg??0)+(post??0),title:playoff?.titleWeeks>0&&finite(playoff.titleHead)?playoff.titleHead:null};
}
const TITLE_VALUES=['champion','runner-up','not champion'];
function verifiedTitle(g,side){
 const ctx=g?.competitiveContext,year=Number(g?.tx?.season);
 if(!ctx||typeof ctx!=='object'||!Number.isInteger(year))return null;
 for(const s of ['A','B']){
  const c=ctx[s];
  if(!c||typeof c!=='object')return null;
  if(c.season!==undefined&&Number(c.season)!==year)return null;
  if(!TITLE_VALUES.includes(c.title))return null;
 }
 return ctx[side]?.title??null;
}
function sideResult(g,s){
 const uncertain=!!g?.tx?._ownerAttributionUncertain;
 const other=s==='A'?'B':'A';
 const own=g?.['to'+s]||[],sent=g?.['to'+other]||[];
 const total=a=>a.length&&a.every(x=>finite(x.value)&&x.value>0)?a.reduce((n,x)=>n+x.value,0):null;
 const a=total(own),b=total(sent),atTradeKnown=g?.valuedAt==='trade'&&!g?.anyMissingValue;
 const raw=atTradeKnown&&a!==null&&b!==null?a-b:null;
 const m=g?.marketReturn?.[s],sm=g?.marketReturn?.[other],direct=uncertain?null:summarize(g?.gameLedger?.[s]?.weekly);
 const today=uncertain?null:todayPackage(g,s);
 const share=uncertain?allocated(null,null):allocated(g?.allocatedOutcome?.[s]?.regular,g?.allocatedOutcome?.[s]?.playoff);
 const allocatedWeekly=uncertain?[]:[...(g?.allocatedOutcome?.[s]?.regular?.weekly||[]).map(w=>({...w,phase:'regular'})),...(g?.allocatedOutcome?.[s]?.playoff?.weekly||[]).map(w=>({...w,phase:'playoff'}))];
 const r=uncertain?null:g?.realizedImprovement?.[s];
 const detail=uncertain?null:timingDetail(g),ts=detail?.sides?.[s]||null;
 const receivedValue=finite(m?.then)?m.then:(atTradeKnown&&a!==null?a:null);
 const sentValue=finite(sm?.then)?sm.then:(atTradeKnown&&b!==null?b:null);
 const receivedNow=finite(m?.now)?m.now:(today?.available?today.received:null);
 const sentNow=finite(sm?.now)?sm.now:(today?.available?today.sent:null);
 const receivedChange=finite(m?.change)?m.change:(finite(receivedValue)&&finite(receivedNow)?receivedNow-receivedValue:null);
 const sentChange=finite(sm?.change)?sm.change:(finite(sentValue)&&finite(sentNow)?sentNow-sentValue:null);
 const current=finite(m?.edgeNow)?m.edgeNow:(today?.available?today.edge:null);
 const swing=finite(m?.swing)&&raw!==null?m.swing:(raw!==null&&today?.available?today.edge-raw:null);
 return {name:g?.['team'+s]?.teamName||'Unknown team',received:own.map(x=>x.name).filter(Boolean),sent:sent.map(x=>x.name).filter(Boolean),
 initial:raw,current,swing,
 receivedValue,receivedNow,receivedChange,
 receivedChangePct:finite(receivedValue)&&receivedValue>0&&finite(receivedChange)?100*receivedChange/receivedValue:null,
 sentValue,sentNow,sentChange,
 sentChangePct:finite(sentValue)&&sentValue>0&&finite(sentChange)?100*sentChange/sentValue:null,
 today:today?{available:today.available,received:today.received,sent:today.sent,edge:today.edge,pct:today.pct,packagePct:today.packagePct,packageEdge:today.packageEdge}:null,
 marketTiming:ts,outgoing:ts?.outgoing??null,
 unresolvedPicks:ts?.picks?.filter(p=>p.unresolved)??[],convertedPicks:ts?.picks?.filter(p=>p.converted)??[],
 direct,share,allocatedWeekly,ppg:finite(r?.deltaPpg)?r.deltaPpg:null,uncertain,
 title:uncertain?null:verifiedTitle(g,s)};
}
function tradeTiming(g){
 if(!g||!['A','B'].every(s=>g['to'+s]?.length))return null;
 const key=assetKey;
 const assets=[...g.toA,...g.toB],assetIds=assets.map(key);
 if(assetIds.includes(null)||new Set(assetIds).size!==assetIds.length)return null;
 const mixed=assets.some(a=>a.type==='pick');
 const sides=['A','B'].map(s=>{
  const rows=new Map();
  for(const [type,marks] of [['player',g.marketTiming?.[s]],['pick',g.pickTiming?.[s]]]){
   for(const mark of marks||[]){
    const k=type+':'+mark.id;
    rows.set(k,rows.has(k)?null:mark);
   }
  }
  const data=g['to'+s].map(a=>rows.get(key(a)));
  if(data.some(x=>!x||!finite(x.base?.value)||x.base.value<=0))return null;return data;
 });
 if(sides.some(s=>!s))return null;
 const all=sides.flat();
 // One package comparison must use one verified base date, one verified prior
 // date and one verified observation date per horizon across every asset on
 // both sides. An undated or partly dated package is withheld.
 const baseSame=sameObservationDates(all.map(x=>dateText(x.base)));
 const priorSame=sameObservationDates(all.map(x=>x.priorDate||dateText({at:x.priorAt})));
 const sum=a=>a.reduce((n,x)=>n+x,0),base=sides.map(xs=>sum(xs.map(x=>x.base.value)));
 const prior=sides.map(xs=>xs.every(x=>finite(x.prior30)&&x.prior30>-100)?sum(xs.map(x=>x.base.value/(1+x.prior30/100))):null);
 const gap=(a,b)=>200*(a-b)/(a+b),initial=baseSame?gap(...base):null;
 const momentum=baseSame&&priorSame&&prior.every(v=>finite(v)&&v>0)?base.map((v,i)=>100*(v/prior[i]-1)):null;
 const daysObserved=[...new Set(all.flatMap(x=>(x.horizons||[]).map(h=>h.days)))].filter(d=>Number.isInteger(d)&&d>0).sort((a,b)=>a-b);
 const horizons=daysObserved.map(days=>{
  const rows=all.map(x=>x.horizons?.find(h=>h.days===days)),mature=rows.every(h=>h?.mature);
  if(!mature)return {days,mature:false,swing:null};
  if(!baseSame||!sameObservationDates(rows.map(h=>dateText(h?.value))))return {days,mature:true,swing:null};
  const next=sides.map(xs=>{const vs=xs.map(x=>x.horizons.find(h=>h.days===days)?.value?.value);return vs.every(v=>finite(v)&&v>=0)?sum(vs):null;});
  return {days,mature:true,swing:next.every(finite)&&next[0]+next[1]>0?gap(...next)-initial:null};
 });
 return {momentum,initial,horizons,mixed};
}
// Paired standalone vs joint comparison for overlapping trades, plus an
// independent reconciliation of summed per-trade shares to the portfolio delta.
// Both are counterfactual estimates; the difference is not causal attribution.
function overlapInteraction(rows,regular,playoffs){
 const weeks=new Map(),allocatedIndex=new Map();
 let pairedTradeWeeks=0,unmatchedAllocated=0,unmatchedDirect=0;
 for(const row of rows||[]){
  const result=row?.result,tid=id(row?.id);
  if(!tid||!result||row?.g?.tx?._ownerAttributionUncertain)continue;
  const alloc=Array.isArray(result.allocatedWeekly)?result.allocatedWeekly:[];
  const directWeeks=new Map();
  for(const g of result.direct?.weekly||[]){
   const key=[g.year,g.week,g.phase].join('|');
   if(!directWeeks.has(key))directWeeks.set(key,{net:0});
   if(finite(g.actual)&&finite(g.without))directWeeks.get(key).net+=g.actual-g.without;
  }
  const seen=new Set();
  for(const w of alloc){
   const key=[w.year,w.week,w.phase].join('|');
   if(seen.has(key))continue;seen.add(key);
   if(!allocatedIndex.has(key))allocatedIndex.set(key,new Map());
   allocatedIndex.get(key).set(tid,{totalWins:finite(w.totalWins)?w.totalWins:null,method:w.method||null});
   if(!weeks.has(key))weeks.set(key,{year:w.year,week:w.week,phase:w.phase,directWins:0,jointWins:0,trades:0,tradeIds:[],approximate:false});
   const bucket=weeks.get(key);
   if(!bucket.tradeIds.includes(tid))bucket.tradeIds.push(tid);
   if(w.method&&w.method!=='exact')bucket.approximate=true;
   const direct=directWeeks.get(key);
   if(direct&&finite(w.totalWins)){
    bucket.directWins+=direct.net;bucket.jointWins+=w.totalWins;bucket.trades++;pairedTradeWeeks++;
   }else unmatchedAllocated++;
  }
  for(const key of directWeeks.keys())if(!seen.has(key))unmatchedDirect++;
 }
 const list=[...weeks.values()].filter(w=>w.trades>0).sort((a,b)=>a.year-b.year||a.week-b.week||a.phase.localeCompare(b.phase));
 const standaloneSum=pairedTradeWeeks?list.reduce((n,w)=>n+w.directWins,0):null;
 const jointSum=pairedTradeWeeks?list.reduce((n,w)=>n+w.jointWins,0):null;
 let weeksChecked=0,partialWeeks=0,maxAbsResidual=0,residualSum=0,inconsistentWeeks=0;
 for(const [p,phase] of [[regular,'regular'],[playoffs,'playoff']]){
  for(const w of p?.weekly||[]){
   const key=[w.year,w.week,phase].join('|');
   const ids=Array.isArray(w.tradeIds)?w.tradeIds.map(String):[];
   const index=allocatedIndex.get(key);
   if(!ids.length||!index){partialWeeks++;continue;}
   if(!ids.every(tid=>index.has(tid)&&finite(index.get(tid).totalWins))){partialWeeks++;continue;}
   let expected=null;
   if(finite(w.head))expected=finite(w.median)?w.head+w.median:null;
   if(expected===null&&finite(w.with?.head)&&finite(w.without?.head)){
    expected=w.with.head-w.without.head;
    if(w.hasMedian&&finite(w.with?.median)&&finite(w.without?.median))expected+=w.with.median-w.without.median;
   }
   if(expected===null){partialWeeks++;continue;}
   const shareSum=ids.reduce((n,tid)=>n+index.get(tid).totalWins,0),residual=expected-shareSum;
   weeksChecked++;residualSum+=residual;maxAbsResidual=Math.max(maxAbsResidual,Math.abs(residual));
   if(Math.abs(residual)>1e-8)inconsistentWeeks++;
  }
 }
 return {pairedTradeWeeks,unmatchedAllocatedTradeWeeks:unmatchedAllocated,unmatchedDirectTradeWeeks:unmatchedDirect,
  standaloneSum,jointSum,overlapAdjustment:standaloneSum===null||jointSum===null?null:jointSum-standaloneSum,
  approximatePairedWeeks:list.filter(w=>w.approximate).length,weeks:list,
  reconciliation:{weeksChecked,partialWeeks,residualSum,maxAbsResidual,allWithinTolerance:inconsistentWeeks===0,tolerance:1e-8,
   note:'Checks that summed per-trade joint shares equal the manager portfolio weekly delta on every fully covered week.'},
  note:'Standalone reversals and joint portfolio shares are separate counterfactual measures. Their difference describes overlap/interaction; it is not causal and must not be added to either measure.'};
}
function managerHistory(grades,activity,owner,regular,playoffs){
 const gs=new Map(),txs=new Map(),blocked=new Set(),key=id(owner);
 for(const tx of activity||[]){
  const k=id(tx?.transaction_id);if(!k)continue;
  if(tx._ownerAttributionUncertain){blocked.add(k);continue;}
  if((tx.roster_ids||[]).some(r=>id(r)===key))txs.set(k,tx);
 }
 for(const g of grades||[]){
  const k=id(g?.tx?.transaction_id);if(!k||blocked.has(k))continue;
  if(g.tx._ownerAttributionUncertain){blocked.add(k);gs.delete(k);continue;}
  if(ownerSide(g,key)){gs.set(k,g);if(!txs.has(k))txs.set(k,g.tx);}
 }
 const rows=[];
 for(const [k,tx] of txs){
  if(blocked.has(k))continue;
  const g=gs.get(k),s=ownerSide(g,key),result=s?sideResult(g,s):null,share=allocated(regular?.byTrade?.[k],playoffs?.byTrade?.[k]),year=Number(tx.season),at=Number(g?.created||tx.created||0);
  rows.push({id:k,g,s,result,share,year,at,priced:!!(g&&!g.anyMissingValue&&finite(g.fairness?.overallPct)),lineage:s?g.assetLineage?.[s]:null});
 }
 rows.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));const byId=new Map(rows.map(r=>[r.id,r]));
 const parent=new Map(rows.map(r=>[r.id,r.id])),find=x=>{let k=x;while(parent.get(k)!==k){k=parent.get(k);}while(parent.get(x)!==x){const p=parent.get(x);parent.set(x,k);x=p;}return k;};
 const edgeMap=new Map();
 function connect(a,b,mixed=false){
  const x=byId.get(a),y=byId.get(b);if(!x||!y||a===b||!(x.at>0&&y.at>x.at))return;
  const k=a+'|'+b,prev=edgeMap.get(k);edgeMap.set(k,{from:a,to:b,mixed:!!(prev?.mixed||mixed)});
  const rx=find(a),ry=find(b);if(rx!==ry)parent.set(ry,rx);
 }
 const eventId=e=>id(e?.id).split(':')[0];
 for(const r of rows){
  const c=r.lineage?.connection;if(!c)continue;
  for(const e of c.prior||[])if(e.kind==='trade')connect(eventId(e),r.id);
  const mixed=new Set((c.mixed||[]).map(eventId));
  for(const e of c.links||[])if(e.kind==='trade')connect(r.id,eventId(e),mixed.has(eventId(e)));
 }
 const groups=new Map();
 for(const r of rows){const k=find(r.id);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 const edgesByRoot=new Map();
 for(const edge of edgeMap.values()){
  const root=find(edge.from);
  if(!edgesByRoot.has(root))edgesByRoot.set(root,[]);
  edgesByRoot.get(root).push(edge);
 }
 const chains=[...groups.values()].filter(g=>g.length>1).map(g=>{
  const covered=g.filter(r=>finite(r.share.total));
  return {rows:g,edges:edgesByRoot.get(find(g[0].id))||[],partial:g.some(r=>!r.lineage||r.lineage.partial||r.lineage.connection?.partial),covered:covered.length,share:covered.length?covered.reduce((n,r)=>n+r.share.total,0):null};
 }).sort((a,b)=>b.rows.at(-1).at-a.rows.at(-1).at);
 const games=portfolioGames(regular,playoffs),weekRows=weeklySeries(games);
 const years=[...new Set([...rows.map(x=>x.year),...weekRows.map(x=>x.year)].filter(y=>Number.isInteger(y)&&y>=2000))].sort((a,b)=>b-a);
 const seasons=years.map(year=>{const trades=rows.filter(x=>x.year===year),titles=[...new Set(trades.map(x=>x.result?.title).filter(Boolean))];return {year,trades,weeks:weekRows.filter(x=>x.year===year),summary:summarize(games.filter(x=>x.year===year)),draw:opponentDraw(games.filter(x=>x.year===year)),title:titles.length===1?titles[0]:null};});
 return {rows,chains,seasons,unknownSeason:rows.filter(x=>!years.includes(x.year)).length,interactions:overlapInteraction(rows,regular,playoffs)};
}
const tile=(label,val,cls='text-zinc-200')=>'<div class="rounded-lg bg-white/5 border border-white/10 p-2 min-w-0"><p class="text-[11px] text-zinc-400">'+escape(label)+'</p><p class="text-[20px] font-semibold mono '+cls+'" style="overflow-wrap:anywhere">'+val+'</p></div>';
const summaryTiles=s=>s?'<div class="grid grid-cols-2 gap-2 mt-2">'+tile('Actual record',formatRecord(s.actual))+tile('Without trades · est.',formatRecord(s.without))+tile('Net win equivalents · est.',signed(s.net),color(s.net))+tile('Covered games',num(s.games))+'</div>':'<p class="text-[12px] text-zinc-400 mt-2">No completed games with enough evidence for a reversal. Unknown is not zero.</p>';
function weeklyTable(rows){
 if(!rows.length)return '';
 const max=Math.max(1,...rows.map(x=>Math.abs(x.cumulative)));
 return '<div class="mt-3 space-y-1" role="table" aria-label="Weekly net win impact"><div role="row" class="grid grid-cols-4 gap-1 text-[11px] text-zinc-400"><span role="columnheader">Week</span><span role="columnheader">With</span><span role="columnheader">Without</span><span role="columnheader">Running net</span></div>'+rows.map(w=>{
  const d=w.cumulative,b=Math.abs(d)/max*50;return '<div role="row" class="grid grid-cols-4 gap-1 border-t border-white/10 py-2 items-center text-[12px]"><span role="cell">W'+w.week+(w.championship?' · title':w.phase==='playoff'?' · playoffs':'')+'</span><span role="cell">'+formatRecord(w.actual)+'</span><span role="cell">'+formatRecord(w.without)+'</span><span role="cell" class="'+color(d)+' mono">'+signed(d)+'<span class="block relative h-1.5 rounded bg-white/10 mt-1" aria-hidden="true"><span class="absolute h-full '+(d<0?'bg-rose-400':'bg-emerald-400')+' rounded" style="left:'+(d<0?50-b:50)+'%;width:'+b+'%"></span></span></span></div>';
 }).join('')+'</div><p class="text-[11px] text-zinc-400 mt-1">Running net counts wins as 1 and ties as 0.5; starts at zero each season. Only covered weeks appear.</p>';
}
// Keep the two sides together. Objective and range are reconstructed at
// execution. Actual starts, alternative results and later marks stay distinct.
function changedResults(games){
 const changes=cleanGames(games).filter(r=>r.actual!==r.without);
 if(!changes.length)return games?.length?'No changed decisions in covered games.':'No scoreable decisions.';
 const score=x=>finite(x)?x.toFixed(2):'—';
 const result=(v,p,t)=>(v===1?'W':v===0?'L':'T')+' '+score(p)+' vs '+score(t);
 return changes.map(x=>'<p class="mt-1" data-changed-game="'+x.week+'">'+
  '<strong>W'+x.week+' · '+(x.kind==='median'?'Median':(x.phase==='playoff'?'Playoff':'Matchup')+(x.opponent!=null?' vs roster '+escape(x.opponent):''))+'</strong><br>'+
  result(x.actual,x.scoreActual,x.targetActual)+' → '+result(x.without,x.scoreWithout,x.targetWithout)+'</p>').join('');
}
const resultChar=v=>v===1?'W':v===0?'L':v===.5?'T':'—';
const pts=v=>finite(v)?v.toFixed(2):'—';
// Weekly joint allocation for one trade within the manager's covered portfolio.
// Actual lineup, counterfactual without all covered trades, and this trade's
// marginal share are separate facts; shares are estimates, not causal effects.
function allocatedWeeklyHtml(x){
 const rows=x?.allocatedWeekly||[];
 if(!rows.length)return '<p class="text-[11px] text-zinc-400 mt-1">No covered joint-allocation weeks for this trade. Estimated wins changed by this trade above is separate and is not added to joint credit.</p>';
 const exact=rows.filter(w=>w.method==='exact').length,approx=rows.length-exact;
 const total=rows.reduce((n,w)=>n+(finite(w.totalWins)?w.totalWins:0),0);
 return '<p class="text-[11px] text-zinc-400 mt-1">Joint portfolio allocation = '+signed(total)+' win equivalents across '+rows.length+' covered week(s) ('+exact+' exact'+(approx?' · '+approx+' approximate balanced-order split':'')+'). Each row reverses every covered trade active that week together; this trade receives its marginal share. Counterfactual estimate only, not a causal fact.</p>'+
  rows.map(w=>{
   const ptsDelta=finite(w.with?.points)&&finite(w.without?.points)?w.with.points-w.without.points:null;
   const changed=(w.with?.head!==w.without?.head)||(w.hasMedian&&w.with?.median!==w.without?.median);
   const phase=w.phase==='playoff'||w.championship?' · '+(w.championship?'title':'playoffs'):'';
   return '<p class="mt-1 py-1 border-t border-white/10 first:border-t-0 text-[12px]" data-allocated-week="'+escape(w.week)+'"><strong>W'+escape(w.week)+phase+'</strong>'+(changed?' <span class="text-amber-300">· changed result</span>':'')+' · joint '+escape(w.jointTrades||1)+' trade'+((w.jointTrades||1)===1?'':'s')+' · lineup '+pts(w.with?.points)+' → '+pts(w.without?.points)+' ('+signed(ptsDelta,2)+' pts) · H2H '+resultChar(w.with?.head)+' → '+resultChar(w.without?.head)+(w.hasMedian?' · median '+resultChar(w.with?.median)+' → '+resultChar(w.without?.median):'')+' · this trade share '+signed(w.totalWins,2)+' wins (H2H '+signed(w.head,2)+' + median '+signed(w.median,2)+'), '+signed(w.points,2)+' pts'+(w.method!=='exact'?' · approximate split':'')+'</p>';
  }).join('');
}
function legacyLines(tree){
 const retained=new Set((tree?.connection?.retained||[]).filter(x=>x.held).map(x=>x.asset));
 const visited=new Set();
 const describe=n=>{
  const name=escape(n.name||n.asset);
  if(n.status==='drafted')return name+' → '+(n.children||[]).map(describe).join(', ');
  if(n.custodyGap){
   const x=n.custodyGap;
   return name+' · drafted by roster '+escape(x.expected)+' · W'+escape(x.week)+(x.observed==null?' conflicting rosters':' on roster '+escape(x.observed))+' · missing transfer, credit withheld'+
    (x.alternative?'<br>Possible slot match · '+escape(x.alternative.name)+' ('+x.alternative.slots+' slots across '+x.alternative.rounds+' rounds). Excluded from totals.':'');
  }
  if(n.status==='shared-event-reference'||n.event&&visited.has(n.event))return name+' · same exchange';
  if(n.event)visited.add(n.event);
  if(n.status==='traded'){
   const when=finite(n.at)?new Date(n.at).toISOString().slice(0,10):'';
   return name+' · traded '+when+(n.shared?' in a package':'')+' → '+(n.children||[]).map(describe).join(', ');
  }
  if(n.status==='departed')return name+' · left roster';
  return name+(retained.has(n.asset)?' · held':' · custody unverified');
 };
 return tree?.roots?.length?tree.roots.map(describe).join('<br>')+(tree.partial?'<br>Partial history.':''):'Asset history unavailable.';
}
function outgoingLines(outgoing){
 if(!outgoing)return [];
 const rows=(outgoing.horizons||[]).map(h=>{
  if(h.complete)return h.days+'d: avoided depreciation '+signed(h.avoidedLoss,1)+' ('+signed(h.avoidedLossPct,1)+'%) · missed appreciation '+signed(h.missedGain,1)+' ('+signed(h.missedGainPct,1)+'%) · net market return '+signed(h.netChange,1)+' ('+signed(h.netReturnPct,1)+'%) · base '+num(h.base)+' → '+num(h.valueAfter)+' · observed '+(h.observedFrom===h.observedTo?h.observedFrom:(h.observedFrom||'—')+' to '+(h.observedTo||'—'));
  return h.days+'d: '+(h.status==='pending'?'pending':h.status==='observation-date-mismatch'?'observation dates differ; comparison withheld':h.status==='observation-date-missing'?'observation date missing; comparison withheld':'incomplete or missing price')+(h.targetDate?' · target '+h.targetDate:'');
 });
 if(!rows.length)return [outgoing.observed?'No horizon observations.':'Complete outgoing package base unavailable; no partial total shown.'];
 return rows;
}
function outgoingSummary(outgoing){return outgoingLines(outgoing).join(' | ');}
function outgoingHtml(g){
 const d=timingDetail(g);if(!d)return '';
 const blocks=['A','B'].map(s=>{
  const out=d.sides?.[s]?.outgoing;if(!out||!out.horizons?.length)return '';
  return '<div class="mt-2 text-[12px]"><strong>'+escape(g['team'+s]?.teamName||'Team '+s)+' outgoing package'+(out.base!==null?' · '+num(out.base)+' base':'')+'</strong>'+
   outgoingLines(out).map(x=>'<p class="text-zinc-300 mt-0.5">'+escape(x)+'</p>').join('')+
   (out.observed?'':'<p class="text-[11px] text-amber-300">'+(out.baseDateIssue==='different'?'Outgoing package base observations fall on different dates; no package total shown.':out.baseDateIssue==='missing'?'Outgoing package base has no verified observation date for every asset; no package total shown.':'Complete outgoing package base unavailable; no partial package total shown.')+'</p>')+'</div>';
 }).join('');
 return blocks?'<div class="mt-2 rounded-lg bg-white/5 p-2">'+blocks+'<p class="text-[11px] text-zinc-400 mt-1">Avoided depreciation and missed appreciation are gross components on the complete outgoing package base. Net market return combines both; it is not realized profit.</p></div>':'';
}
function assetTimingHtml(g){
 const d=timingDetail(g);if(!d||!d.assets.length)return '';
 const pctv=v=>finite(v)?signed(v,1)+'%':'—';
 const rows=d.assets.map(r=>{
  const e=r.evidence;
  const status={'missing-price':'Price unavailable','duplicate-identity':'Duplicate asset identity','conflicting-quotes':'Conflicting quotes','unidentified':'Unidentified asset'}[r.status]||'Observed';
  const horizons=e?(e.horizons||[]).map(h=>h.days+'d '+(h.mature?(h.change!==null?pctv(h.change)+(h.date?' ('+h.date+')':''):'unavailable'):'pending')).join(' · '):'';
  return '<div class="rounded-lg bg-white/5 p-2 min-w-0"><div class="flex justify-between gap-2 flex-wrap"><strong>'+escape(r.name)+'</strong><span class="text-[11px] text-zinc-400">'+(r.type==='pick'?'Pick':'Player')+' · to '+escape(g['team'+r.side]?.teamName||'')+'</span></div>'+
   (e?'<p class="mono text-[13px]">'+num(e.base)+' → '+(e.latest!==null?num(e.latest):'—')+' <span class="'+color(e.changePct)+'">'+pctv(e.changePct)+'</span></p><p class="text-[11px] text-zinc-400">Last pre-trade '+escape(e.date||'—')+' · prior 30d '+pctv(e.prior30)+(e.range?' · '+escape(e.range.signal)+' ('+num(e.range.low)+'–'+num(e.range.high)+')':' · 90d range unavailable')+'</p><p class="text-[11px] text-zinc-400">'+horizons+'</p>':'<p class="text-[11px] text-zinc-400">'+status+'. No base price used.</p>')+
   (r.slotLabel?'<p class="text-[11px] text-zinc-400">'+escape(r.slotLabel)+'</p>':'')+
   (r.pickStatus?'<p class="text-[11px] text-zinc-400">'+escape(r.pickStatus)+(r.pick?.unresolved?(typeof Vault!=='undefined'?' '+Vault.info('unresolvedDraftRight'):''):'')+'</p>':'')+'</div>';
 }).join('');
 return '<div class="grid sm:grid-cols-2 gap-2 mt-2">'+rows+'</div>';
}
function effectivenessHtml(g,first='A'){
 const sides=first==='B'?['B','A']:['A','B'];
 const core=typeof Vault==='undefined'?null:Vault;
 const analyze=typeof managerAudit!=='undefined'?managerAudit.strategicSide:typeof require==='function'?require('./manager-audit.js').strategicSide:null;
 const odds=g?.titleOutlookInput?core?.tradeTitleOutlook?.(g):null;
 const pct=x=>finite(x)?signed(x,1)+'%':'—',points=x=>finite(x)?x.toFixed(2):'—';
 const line=(label,value)=>'<p class="mt-1"><span class="text-zinc-400">'+label+'</span> '+value+'</p>';
 const timingData=timingDetail(g);
 const data=sides.map(s=>{
  const r=sideResult(g,s),d=analyze?.(g,s,odds),ts=timingData?.sides?.[s]||null;
  const unavailable='Insufficient evidence';
  const missing={name:r.name,objective:'Objective unavailable',Price:unavailable,Timing:unavailable,Production:unavailable,Competition:unavailable,Legacy:unavailable};
  if(!d)return missing;
  const grade=g.historicalStrategy?.[s],q=d.odds;
  const picks=(d.picksIn.length?'Received '+escape(d.picksIn.join(', '))+' ':'')+(d.picksOut.length?'Sent '+escape(d.picksOut.join(', ')):'');
  const next=d.future?.[0];
  const focus=d.mode==='rebuild'?'Rebuild':d.mode==='contend'?'Contend':'Flexible';
  const horizon=(name,n)=>name+' '+(finite(n)?signed(n,2)+' pts/week':'unavailable');
  const current=horizon('Healthy starters',d.now),future=horizon('Next year incl. depth',next);
  const direction=n=>!finite(n)?'uncertain':Math.abs(n)<.005?'flat':n>0?'up':'down';
  const emphasis=d.mode==='contend'?'Starter projection '+direction(d.now):d.mode==='rebuild'?'Next-year projection '+direction(next):'Compare both horizons';
  const objective=grade?'<strong>'+focus+' · estimated</strong><br>'+emphasis+'<br>'+(d.mode==='rebuild'?future+' · '+current:current+' · '+future)+(picks?'<br>'+picks:''):
   'Objective unavailable · '+escape((g.historicalEvidence?.reason||'insufficient prior evidence').replaceAll('-',' '));
  const disputed=['A','B'].some(k=>g.assetLineage?.[k]?.roots?.some(n=>n.custodyGap));
  const ph=priceHorizons(g,s),risk=tradeRisk(g,s);
  const pkgEdge=x=>finite(x)?signed(x,1)+'% (positive favors this team)':'unavailable';
  const agree=(x,y)=>x?.material||y?.material?line('Price-basis check','Additive and official package directions differ; both are shown separately and never blended.'):'';
  const mixText=m=>m&&m.valueKnown?'top asset '+m.topSharePct.toFixed(0)+'% · HHI '+m.hhi.toFixed(2)+' · draft-pick share '+m.pickSharePct.toFixed(0)+'%':'Price mix unavailable';
  const priceBrief=(finite(r.receivedValue)?line('Received at trade (additive)',points(r.receivedValue)):'')+line('Edge at trade (additive)',signed(r.initial,0))+
   (finite(r.receivedNow)?line('Received now (additive)',points(r.receivedNow)+' ('+pct(r.receivedChangePct)+')'):'Not yet priced')+
   line('Edge now (additive)',signed(r.current,0));
  const price=line('Received',escape(r.received.join(', ')||'—'))+line('Sent',escape(r.sent.join(', ')||'—'))+
   (finite(r.receivedValue)?line('Received at trade (additive)',points(r.receivedValue)):'')+line('Edge at trade (additive)',signed(r.initial,0))+
   line('Official package edge at trade',pkgEdge(ph.atTrade.package.pct))+
   line('Received now (additive)',finite(r.receivedNow)?points(r.receivedNow)+' ('+pct(r.receivedChangePct)+')':'Not yet priced')+
   line('Sent now (additive)',finite(r.sentNow)?points(r.sentNow)+' ('+pct(r.sentChangePct)+')':'Not yet priced')+
   line('Edge now (additive)',signed(r.current,0))+line('Change in edge (additive)',signed(r.swing,0))+
   line('Official package edge today',pkgEdge(ph.today.package.pct))+agree(ph.atTrade.agreement,ph.today.agreement)+
   line('Package mix at trade',risk.atTrade.available?mixText(risk.atTrade.received)+' received · '+mixText(risk.atTrade.sent)+' sent':'Unavailable without complete trade-date prices')+
   line('Received package return',pct(finite(d.received)?d.received:r.receivedChangePct))+(disputed?line('Draft conflict','Marks follow the recorded selection. Check Legacy for custody.'):'');
  const timingLines=d.timing.filter(t=>t.buy).map(t=>{
   const assetRow=timingData?.assets?.find(a=>a.side===s&&a.type===(t.type||'player')&&String(a.id)===String(t.id));
   const mark=assetRow?.evidence,slot=assetRow?.slotLabel?' · '+escape(assetRow.slotLabel):'';
   const range=finite(t.position)?t.signal+' · '+points(t.position)+'% of range':'Range unavailable';
   const returns=(mark?.horizons||[]).map(h=>h.days+'d '+(h.mature?(finite(h.change)?pct(h.change):'unavailable')+(h.date?' ('+h.date+')':''):'pending')).join(' · ');
   return line(escape(t.name)+(t.type==='pick'?' <span class="text-zinc-400">pick</span>':'')+slot,range+(t.date?' ('+escape(t.date)+')':'')+(returns?'<br>'+returns:''));
  }).join('')||'No asset range for this package.';
  const pkgMomentum=timingData?.momentum?line('Package prior 30-day return',pct(timingData.momentum[s==='A'?0:1])+' received · '+pct(timingData.momentum[s==='A'?1:0])+' sent · relative '+signed(timingData.momentum[s==='A'?0:1]-timingData.momentum[s==='A'?1:0],1)+' pp'):'';
  const outgoingRows=(ts?.outgoing?.horizons||[]).map(h=>line('Outgoing '+h.days+'d',h.complete?
    'avoided depreciation '+points(h.avoidedLoss)+' ('+pct(h.avoidedLossPct)+') · missed appreciation '+points(h.missedGain)+' ('+pct(h.missedGainPct)+') · net market return '+points(h.netChange)+' ('+pct(h.netReturnPct)+') · base '+points(h.base)+' → '+points(h.valueAfter)+' · observed '+escape(h.observedFrom===h.observedTo?String(h.observedFrom||'—'):(h.observedFrom||'—')+' to '+(h.observedTo||'—'))
    :escape(h.status==='pending'?'Pending'+(h.targetDate?' · target '+h.targetDate:''):h.status==='observation-date-mismatch'?'Observation dates differ; comparison withheld'+(h.targetDate?' · target '+h.targetDate:''):h.status==='observation-date-missing'?'Observation date missing; comparison withheld'+(h.targetDate?' · target '+h.targetDate:''):'Incomplete or missing price'+(h.targetDate?' · target '+h.targetDate:'')))).join('');
  const outgoingBase=line('Outgoing package base',ts?.outgoing?(ts.outgoing.base!==null?points(ts.outgoing.base):'Unavailable; no partial package total shown'):'Unavailable');
  const horizonLine=timingData?.horizons?.length?line('Package gap swing',timingData.horizons.map(h=>h.days+'d '+(h.mature?(h.swing!==null?signed(h.swing,1)+' pp':'unavailable'):'pending')).join(' · ')):'';
  const timing=pkgMomentum+outgoingBase+outgoingRows+horizonLine+timingLines;
  const timingBrief=(pkgMomentum+horizonLine)||'<p class="mt-1 text-zinc-400">No verified package timing signal. The full calculation lists asset ranges, dated returns and the outgoing package.</p>';
  const observed=g.tx?._observedImprovement?.[s],effect=g.realizedImprovement?.[s];
  const usage=d.players.filter(x=>x.buy).map(x=>line(escape(x.name)+(x.pick?' <span class="text-zinc-400">via pick</span>':''),x.covered?x.starts+' full-week starts · '+points(x.starterPoints)+' pts'+(x.partial?' · partial':''):x.custodyGap?'Custody unverified':'No full weeks')).join('');
  const converted=(ts?.picks||[]).filter(p=>p.converted).map(p=>line(escape(p.name),'Drafted '+escape(p.converted.name)+(p.converted.production&&finite(p.converted.production.points)?' · '+points(p.converted.production.points)+' starter pts ('+p.converted.production.starts+' starts'+(p.converted.production.partial?' · partial':'')+')':' · production unavailable'))).join('');
  const unresolved=(ts?.picks||[]).filter(p=>p.unresolved).map(p=>line(escape(p.name),escape(p.label)+(p.fixedSlot?' · '+escape(pickSlotText(p.fixedSlot)):''))).join('');
  const mixedNote=(g.realizedImprovement?.includesPicks||d.picksIn.length||d.picksOut.length)?line('Mixed package'+(core?.info?.('mixedPackage')||''),'Win and lineup estimates reverse directly exchanged players only. Draft picks stay separate in Price, Timing and Legacy.'):'';
  const mixed=g.tradeWeekUsage?.assets?.filter(a=>a.credited===s&&a.status==='started').map(a=>line('Mixed W'+g.tradeWeekUsage.week,escape(d.players.find(p=>p.id===a.id)?.name||a.id)+' · '+points(a.points)+' starter pts')).join('');
  const gross=core?.tradeStarterReturn?.(g,s);
  const total=finite(gross?.points)?line('Direct starters',points(gross.points)+' pts in '+gross.starts+' starts including confirmed trade weeks'+(gross.partial?' · partial':'')):'';
  const observedPpgLine=finite(observed?.ppgDelta)?line('Team scoring before → after',points(observed.before.ppg)+' → '+points(observed.after.ppg)+' ('+signed(observed.ppgDelta,2)+' pts/week)'):'';
  const effectLine=line('Modeled lineup change',finite(effect?.totalDelta)?signed(effect.totalDelta,2)+' pts in '+g.realizedImprovement.weeks+' full weeks':'unavailable');
  const production=total+(usage||'No verified player starts to compare.')+(converted||'')+(unresolved||'')+(mixed||'')+mixedNote+observedPpgLine+effectLine;
  const productionBrief=(total||'')+observedPpgLine+effectLine||'<p class="mt-1 text-zinc-400">Starts unavailable. The full calculation lists player usage and mixed-package notes.</p>';
  const chance=(label,vs)=>line(label,vs[0].toFixed(2)+'% → '+vs[1].toFixed(2)+'% ('+signed(vs[1]-vs[0],2)+' pp)');
  const actual=g.competitiveContext?.[s];
  const observedFinish=actual?.bracket?line('Recorded bracket',escape(actual.bracket)+' · regular rank '+num(actual.finalPlace)):'';
  const directValue=finite(r.direct?.net)?r.direct.net:null;
  const directText=directValue===null?'Estimated wins changed by this trade unavailable':signed(directValue,2)+(r.direct?(' · actual '+formatRecord(r.direct.actual)+' → without '+formatRecord(r.direct.without)+' · '+r.direct.rescued+' rescued / '+r.direct.lost+' lost'):'')+measureNote(directValue,{d:2,estimate:true});
  const allocValue=regularAllocation(g,s);
  const playoffValue=finite(r.share?.playoff)?r.share.playoff:null;
  const allocParts=g.allocatedOutcome?.[s]?.regular?.weeks?[g.allocatedOutcome[s].regular.head,g.allocatedOutcome[s].regular.median]:[];
  const allocText=allocValue===null?'Allocated wins unavailable':signed(allocValue,2)+(r.share.approximate?' · contains approximate split across overlapping trades':'')+measureNote(allocValue,{d:2,estimate:true,parts:allocParts});
  const playoffAllocLine=playoffValue===null?'':line('Allocated playoff wins · est.',signed(playoffValue,2)+(r.share.approximate?' · contains approximate split across overlapping trades':'')+measureNote(playoffValue,{d:2,estimate:true}));
  const observedLine=line('Observed actual record',g.competitiveContext?.[s]?.bracket?escape(g.competitiveContext[s].bracket)+' · regular rank '+num(g.competitiveContext[s].finalPlace):'recorded bracket unavailable');
  const directLine=line('Estimated wins changed by this trade · est. (Vault replays the lineup without this one trade; other trades held fixed)',directText);
  const allocLine=line('Allocated wins · shared across overlapping deals · est. (this trade’s share when covered trades reverse together)',allocText);
  const competitionNote='<p class="text-[11px] text-zinc-400 mt-1">Never add these measures. Estimated wins changed by this trade replays the lineup without this one trade. Allocated wins share estimated impact across overlapping deals and are that trade’s marginal share of a portfolio counterfactual. Neither is a causal effect.</p>';
  const competitionBrief=observedFinish+observedLine+directLine+allocLine+competitionNote;
  const competitionFull=(q?chance('Playoffs',q.playoffs)+(q.rules.byes?chance('First-round bye',q.bye):line('First-round byes','none'))+chance('Title',q.title):line('Postseason odds','unavailable for this evidence or format'))+playoffAllocLine+
    '<details class="mt-2 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[12px] font-medium">Weekly results and changed games · actual → without this trade</summary>'+changedResults(r.direct?.weekly)+'</details>'+
    '<details class="mt-2 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[12px] font-medium">Weekly lineup points and joint allocation share · est.</summary>'+allocatedWeeklyHtml(r)+'</details>';
  const competition=competitionBrief;
  const positions=d.timing.filter(t=>t.buy && finite(t.position));
  const roots=g.assetLineage?.[s]?.roots;
  const competitionSummary=(allocValue!==null?signed(allocValue,1)+' allocated wins · est.':'Allocated wins unavailable')+' · '+(directValue!==null?'Estimated wins changed by this trade '+signed(directValue,1)+' · est.':'Estimated wins changed by this trade unavailable');
  const summary={
    Price:finite(r.initial)?signed(r.initial,0)+' at trade':'Price unavailable',
    Timing:positions.length===1?escape(positions[0].name)+' · '+points(positions[0].position)+'% of range':
      positions.length?positions.length+' '+(timingData?.mixed?'asset':'player')+' ranges':'No range',
    Production:finite(gross?.points)?points(gross.points)+' starter pts'+(gross.partial?' · partial':''):'Starts unavailable',
    Competition:competitionSummary,
    Legacy:roots?.length?(roots.some(x=>x.custodyGap)?'Custody unverified':roots.length+' original asset'+(roots.length===1?'':'s')):'Lineage unavailable'
  };
  const legacy=legacyLines(g.assetLineage?.[s]);
  return {name:r.name,objective,summary,Price:priceBrief,Timing:timingBrief,Production:productionBrief,Competition:competition,Legacy:legacy,_full:{Price:price,Timing:timing,Production:production,Competition:competitionFull}};
 });
 // Native disclosures keep the two sides in a consistent reading order.
 // Weekly results and full calculations sit one tap deeper inside each measure.
 const group=(key,caption)=>'<details class="effect-measure mt-2 border-t border-white/10" data-measure="'+key+'"'+(key==='Competition'?' open':'')+'>'+
   '<summary class="cursor-pointer py-2" style="min-height:44px"><strong class="text-[14px] text-zinc-100">'+key+'</strong>'+
   '<span class="effect-preview grid grid-cols-2 gap-2 mt-1">'+data.map(x=>'<span class="min-w-0"><span class="sr-only">'+escape(x.name)+' </span>'+(x.summary?.[key]||'Insufficient evidence')+'</span>').join('')+'</span></summary>'+
   '<p class="text-[12px] text-zinc-400">'+caption+'</p>'+columns(key)+'</details>';
 const columns=key=>'<div class="grid '+(key==='objective'?'grid-cols-2':'sm:grid-cols-2')+' gap-2 mt-2">'+data.map(x=>{
   const nested=x._full?.[key]?'<details class="grade-subdetails mt-2"><summary class="cursor-pointer text-[12px] font-medium">Full '+key.toLowerCase()+' calculation'+(key==='Competition'?' · odds, changed games and weekly results':'')+'</summary><div class="mt-1">'+x._full[key]+'</div></details>':'';
   return '<div class="min-w-0 rounded-lg bg-white/5 p-2"><strong class="block text-zinc-100">'+escape(x.name)+'</strong>'+x[key]+nested+'</div>';
 }).join('')+'</div>';
 const q=odds?.A;
 const rules=q?' '+q.rules.spots+' seeds · '+(q.rules.reseed?'reseeding':'fixed bracket')+' · '+q.rules.rounds.map(x=>x.length).join('/')+' weeks per round · '+q.trials+' paired trials. Small shifts can reflect simulation noise.':' Odds need prior standings, rosters, at least three completed weeks and a supported schedule.';
 return '<section aria-label="Trade effectiveness" class="rounded-xl border border-white/10 p-3 mb-3 text-[12px] text-zinc-300" style="overflow-wrap:anywhere">'+
  '<h3 class="font-semibold text-[17px] text-zinc-100">Trade effectiveness</h3><p class="text-zinc-400">Goals are inferred from each roster at the trade date. Open a measure for evidence.</p>'+columns('objective')+
  group('Price','Received minus sent at each date. Original assets and drafted-pick conversions use additive market estimates.')+
  group('Timing','Each asset\'s position from low to high in the prior 90 days, followed by dated returns. Picks follow one fixed trade-date slot estimate; their returns show price movement of that fixed slot, not changes in the projected slot, and stop before the draft year. Outgoing package lines report avoided depreciation, missed appreciation and net market return separately for every matured horizon using one base. Package comparisons need a verified shared observation date on every asset; undated, differing, missing or immature prices stay unknown.')+
  group('Production','Actual starts for each recipient, including picks after conversion. Team scoring reflects all changes. The modeled alternative reverses only directly exchanged players.')+
  group('Competition','Wins include supported median and playoff decisions. Ties count half. Never sum standalone and joint results.'+rules)+
  group('Legacy','Follow each exchange once. Shared proceeds also depend on the other assets sent.')+'</section>';
}
function threeHorizonsHtml(g){
 const audit=tradeAudit(g);if(!audit?.available)return '';
 const esc=escape,num=v=>finite(v)?v.toLocaleString(undefined,{maximumFractionDigits:1}):'—';
 const pg=v=>finite(v)?signed(v,1)+'%':'—',eq=(v,s='')=>finite(v)?(v>0?'+':'')+v.toFixed(1)+s:'—';
 const agrees=a=>a?.material?' · bases disagree in direction':'';
 const draft=m=>m?m.picksReceived+' received / '+m.picksSent+' sent'+(finite(m.pickValueReceived)&&finite(m.pickValueSent)?' · pick value '+num(m.pickValueReceived)+' vs '+num(m.pickValueSent):''):'—';
 const conc=c=>c?'top asset '+c.receivedTopSharePct.toFixed(0)+'% received / '+c.sentTopSharePct.toFixed(0)+'% sent · HHI '+c.receivedHhi.toFixed(2)+' / '+c.sentHhi.toFixed(2):'—';
 const sideHtml=s=>{
  const x=audit.sides[s],d=x.decisionTime,o=x.observed,t=x.today;
  const strat=d.strategicUsefulness?.available?[(d.strategicUsefulness.mode||'mode unavailable'),finite(d.strategicUsefulness.healthyLineupDelta)?eq(d.strategicUsefulness.healthyLineupDelta,' pts/week healthy lineup'):'lineup delta unavailable'].join(' · '):'unavailable ('+esc(d.strategicUsefulness?.reason||'no evidence')+')';
  return '<div class="rounded-lg bg-white/5 p-2 min-w-0"><strong>'+esc(g?.['team'+s]?.teamName||'Team '+s)+'</strong>'+
   '<p class="mt-1 text-[11px] uppercase text-zinc-400">Decision time · only trade-date evidence</p>'+
   '<p class="text-[12px] text-zinc-300">Additive edge '+(finite(d.additive.edge)?signed(d.additive.edge,0):'unavailable')+' ('+(finite(d.additive.pct)?pg(d.additive.pct):'—')+') · official package edge '+(finite(d.package.pct)?pg(d.package.pct):'unavailable')+(finite(d.package.edge)?' · package value edge '+num(d.package.edge):'')+agrees(d.agreement)+'</p>'+
   '<p class="text-[12px] text-zinc-300">Strategic evidence: '+strat+' · depth cover '+eq(d.depth?.cover)+' · draft capital '+draft(d.draftCapital)+'</p>'+
   '<p class="text-[12px] text-zinc-300">Concentration: '+conc(d.concentration)+' · value surrendered '+(finite(d.opportunityCost?.valueSacrificedIfNegative)?num(d.opportunityCost.valueSacrificedIfNegative):'—')+' (additive)</p>'+
   '<p class="mt-1 text-[11px] uppercase text-zinc-400">Observed afterward · counterfactual estimates</p>'+
   '<p class="text-[12px] text-zinc-300">Lineup gain '+eq(o.lineupDeltaPpg,' pts/week')+' · '+(finite(o.directReversal?.net)?'Estimated wins changed by this trade '+eq(o.directReversal.net,' wins')+' (actual '+formatRecord(o.directReversal?.actual)+' vs without '+formatRecord(o.directReversal?.without)+')':'Estimated wins changed by this trade unavailable')+' · '+(finite(o.jointAllocation?.regular)?'allocated wins '+eq(o.jointAllocation.regular,' wins')+(o.jointAllocation?.approximate?' (approx.)':''):'Allocated wins unavailable')+'</p>'+
   '<p class="mt-1 text-[11px] uppercase text-zinc-400">Today · current marks, unrealized</p>'+
   '<p class="text-[12px] text-zinc-300">Received '+(finite(t.additive?.received)?num(t.additive.received):'unavailable')+' · sent '+(finite(t.additive?.sent)?num(t.additive.sent):'unavailable')+' · additive edge '+(finite(t.additive?.edge)?signed(t.additive.edge,0):'unavailable')+' · official package edge '+(finite(t.package?.pct)?pg(t.package.pct):'unavailable')+agrees(t.agreement)+'</p>'+
   '<p class="text-[12px] text-zinc-400">Received change '+(finite(t.receivedChange)?eq(t.receivedChange):'—')+(finite(t.receivedChangePct)?' ('+pg(t.receivedChangePct)+')':'')+' · sent change '+(finite(t.sentChange)?eq(t.sentChange):'—')+(finite(t.sentChangePct)?' ('+pg(t.sentChangePct)+')':'')+' · draft capital '+draft(t.draftCapital)+'</p>'+
   '<p class="text-[12px] text-zinc-400">Concentration today: '+conc(t.concentration)+'</p></div>';
 };
 return '<details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">Three horizons · decision time, observed, today</summary>'+
  '<p class="text-[12px] text-zinc-400 mt-2">Additive market prices and the official package curve are separate bases. Decision time uses only trade-date inputs; observed results are post-trade counterfactuals; today’s marks are unrealized. Missing prices stay unavailable, not zero.</p>'+
  '<div class="grid sm:grid-cols-2 gap-2 mt-2">'+['A','B'].map(sideHtml).join('')+'</div></details>';
}
function comparisonHtml(g){
 const a=sideResult(g,'A'),b=sideResult(g,'B'),fmt=(v,d=1)=>'<span class="'+color(v)+' mono">'+signed(v,d)+'</span>',r=v=>v?formatRecord(v):'—';
 const row=(label,x,y)=>'<tr class="border-t border-white/10"><th scope="row" class="text-left font-normal py-2 pr-1 text-zinc-400">'+escape(label)+'</th><td class="text-right py-2 px-1">'+x+'</td><td class="text-right py-2 pl-1">'+y+'</td></tr>';
 const names=v=>escape(v.received.join(', ')||'No listed assets');
 const title=v=>v==='champion'?'Champion':v==='runner-up'?'Runner-up':v==='not champion'?'Did not win title':'Unverified';
 const t=tradeTiming(g),td=timingDetail(g);
 const sideTiming=x=>{const ts=x.marketTiming;if(!ts)return '';const bits=[];
  if(ts.momentum) bits.push('Prior 30d received '+signed(ts.momentum.received)+'% vs sent '+signed(ts.momentum.sent)+'% (relative '+signed(ts.momentum.relative)+' pp)');
  const unresolved=ts.picks?.filter(p=>p.unresolved)||[];if(unresolved.length) bits.push(unresolved.length+' unresolved draft right'+(unresolved.length===1?'':'s')+': '+unresolved.map(p=>p.name).join(', '));
  const converted=ts.picks?.filter(p=>p.converted)||[];if(converted.length) bits.push('Converted: '+converted.map(p=>p.name+' → '+p.converted.name).join(', '));
  if(ts.boughtLower||ts.soldHigher) bits.push(ts.boughtLower+' received asset'+(ts.boughtLower===1?'':'s')+' in lower quarter · '+ts.soldHigher+' sold in upper quarter');
  return bits.length?'<p class="text-[12px] text-zinc-300 mt-1"><strong>'+escape(x.name)+':</strong> '+bits.join(' · ')+'</p>':'';};
 const timingBlock=td&&td.assets.length?'<details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">Package market timing · players and picks</summary>'+
  (t?'<p class="text-[12px] text-zinc-400 mt-2">Prior 30-day return: '+escape(a.name)+' '+(t.momentum?signed(t.momentum[0])+'%':'—')+' · '+escape(b.name)+' '+(t.momentum?signed(t.momentum[1])+'%':'—')+'</p><table class="w-full table-fixed text-[12px]"><thead><tr><th></th><th class="text-right">'+escape(a.name)+'</th><th class="text-right">'+escape(b.name)+'</th></tr></thead><tbody>'+t.horizons.map(h=>{const cell=v=>!h.mature?'Pending':h.swing===null||v===null?'<span class="text-zinc-400">Unavailable</span>':fmt(v);return row(h.days+'d relative swing',cell(h.swing),cell(h.swing===null?null:-h.swing));}).join('')+'</tbody></table>':
   '<p class="text-[12px] text-amber-300 mt-2">Package timing unavailable: '+escape(td.unresolved.assets.map(x=>x.name+' ('+x.status.replaceAll('-',' ')+')').join(', ')||'missing price')+'. Individual asset evidence below does not make a package comparison.</p>')+
  (td.dateMismatches?.length?'<p class="text-[12px] text-amber-300 mt-2">Timing comparison withheld: observation dates are not verified or differ: '+td.dateMismatches.map(x=>escape(x.checkpoint)+' ('+(x.issue==='missing'?'observation date missing':escape(x.dates.join(' vs ')))+')').join(' · ')+'.</p>':'')+
  '<p class="text-[11px] text-zinc-400 mt-1">Symmetric package gap change in percentage points. Package swings need a verified shared observation date across all assets. '+(td.mixed?'Pick marks follow one fixed trade-date slot estimate and stop before the draft year. They show price movement of that fixed slot only; changes in the projected slot are not inferred. An outstanding right has no realized player production. ':'')+'Positive means the received package improved relative to the other, not necessarily rose in absolute price.</p>'+
  sideTiming(a)+sideTiming(b)+outgoingHtml(g)+assetTimingHtml(g)+
  (td.incomplete.horizons.length?'<p class="text-[11px] text-zinc-400 mt-1">Incomplete observation periods (pending): '+td.incomplete.horizons.map(d=>d+'d').join(', ')+'.</p>':'')+
  ((!td.mixed&&t&&t.momentum&&Math.abs(t.momentum[0]-t.momentum[1])>=10)?'<p class="text-[12px] text-zinc-400 mt-2"><strong>Historical player-only research (older receipt, before mixed packages):</strong> across held-out leagues in the 2024–2026 archive, the relatively weaker player-only package subsequently improved its gap in 34.73% of 7-day, 41.25% of 30-day and 47.61% of 90-day observed comparisons (49,759 / 47,700 / 38,236 records). This benchmark covers player-only packages only; it does not include mixed player-and-pick packages. It is not an individual prediction or a win probability. <a class="vault-link" href="data/market-history/relative-timing-summary.json">Research receipt (player-only)</a>.</p>':'')+
  '</details>':'';
 const outRows=[...new Set(['A','B'].flatMap(s=>(td?.sides?.[s]?.outgoing?.horizons||[]).filter(h=>h.complete).map(h=>h.days)))].sort((x,y)=>x-y).map(days=>{
  const cell=s=>{const h=(td?.sides?.[s]?.outgoing?.horizons||[]).find(x=>x.days===days);if(!h?.complete)return '—';
   return fmt(h.avoidedLoss,0)+' avoided / '+fmt(h.missedGain,0)+' missed / '+fmt(h.netChange,0)+' net ('+fmt(h.netReturnPct,1)+'%)<br><span class="text-[11px] text-zinc-400">base '+num(h.base)+' · observed '+escape(h.observedFrom===h.observedTo?String(h.observedFrom||'—'):(h.observedFrom||'—')+' to '+(h.observedTo||'—'))+'</span>';};
  return row('Outgoing '+days+'d · avoided depreciation / missed appreciation / net',cell('A'),cell('B'));
 }).join('');
 return effectivenessHtml(g)+'<details class="mb-3"><summary class="cursor-pointer text-[13px] p-2">Full calculations · three horizons and weekly comparison</summary>'+threeHorizonsHtml(g)+'<section aria-label="Trade benefits summary" class="rounded-xl border border-white/10 p-3 mb-3"><h3 class="font-semibold text-[17px]">Trade benefits over time</h3><p class="text-[12px] text-zinc-400 mt-1">Market return and competitive results, side by side.</p><table class="w-full table-fixed text-[12px] mt-2" style="overflow-wrap:anywhere"><thead><tr><th scope="col" class="w-[36%]"></th><th scope="col" class="text-right text-[13px]">'+escape(a.name)+'</th><th scope="col" class="text-right text-[13px]">'+escape(b.name)+'</th></tr></thead><tbody>'+
 row('Received',names(a),names(b))+row('Sent',escape(a.sent.join(', ')||'—'),escape(b.sent.join(', ')||'—'))+row('Received value at trade',fmt(a.receivedValue,0),fmt(b.receivedValue,0))+row('Received value today',fmt(a.receivedNow,0),fmt(b.receivedNow,0))+row('Sent value at trade',fmt(a.sentValue,0),fmt(b.sentValue,0))+row('Sent value today',fmt(a.sentNow,0),fmt(b.sentNow,0))+row('Market edge at trade',fmt(a.initial,0),fmt(b.initial,0))+row('Market edge today',fmt(a.current,0),fmt(b.current,0))+row('Relative value swing',fmt(a.swing,0),fmt(b.swing,0))+outRows+row('Lineup PPG gain · est.',fmt(a.ppg),fmt(b.ppg))+row('Actual covered record',r(a.direct?.actual),r(b.direct?.actual))+row('Without trade · est.',r(a.direct?.without),r(b.direct?.without))+row('Wins rescued / lost · est.',a.direct?a.direct.rescued+' / '+a.direct.lost:'—',b.direct?b.direct.rescued+' / '+b.direct.lost:'—')+ row('Estimated wins changed by this trade · est.',a.direct?fmt(a.direct.net):'<span class="text-zinc-400">Estimated wins changed by this trade unavailable</span>',b.direct?fmt(b.direct.net):'<span class="text-zinc-400">Estimated wins changed by this trade unavailable</span>')+row('Allocated wins · est.',finite(a.share.regular)?fmt(a.share.regular):'<span class="text-zinc-400">Allocated wins unavailable</span>',finite(b.share.regular)?fmt(b.share.regular):'<span class="text-zinc-400">Allocated wins unavailable</span>')+(finite(a.share.playoff)||finite(b.share.playoff)?row('Allocated playoff wins · est.',finite(a.share.playoff)?fmt(a.share.playoff):'—',finite(b.share.playoff)?fmt(b.share.playoff):'—'):'')+row('Games compared',num(a.direct?.games),num(b.direct?.games))+row('Actual title result',title(a.title),title(b.title))+'</tbody></table>'+
 [a,b].map(x=>x.direct?.net>0&&x.initial!==null&&x.initial<0?'<p class="text-[12px] text-emerald-300 mt-2">'+escape(x.name)+' gave up market value at completion but gained estimated win equivalents in covered games.</p>':x.direct?.net>0&&x.swing!==null&&x.swing<0?'<p class="text-[12px] text-emerald-300 mt-2">'+escape(x.name)+' lost relative market value afterward but gained estimated win equivalents.</p>':'').join('')+
 (a.uncertain||b.uncertain?'<p class="text-[12px] text-amber-300 mt-2">Historical manager identity is uncertain; competitive attribution withheld.</p>':'')+
 '<p class="text-[11px] text-zinc-400 mt-2">Market differences are original-package price comparisons, not realized profit. Estimated wins changed by this trade replays the lineup without this one trade, holding other decisions fixed. Allocated wins share estimated impact across overlapping deals. Above twelve active trades in a week the individual shares are approximate. Never add these measures. Regular, median and supported playoff games are included only when verified.</p>'+
 timingBlock+
 '<details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">Weekly direct impact</summary>'+[a,b].map(x=>'<h4 class="font-semibold text-[13px] mt-3">'+escape(x.name)+'</h4>'+summaryTiles(x.direct)+weeklyTable(weeklySeries(x.direct?.weekly))).join('')+'</details></section></details>';
}
// Describe only the exchange shape supported by the recorded legs.
function draftExchange(received,sent){
 if(!Array.isArray(received)||!received.length||!Array.isArray(sent)||!sent.length)return null;
 const all=[...received,...sent];
 if(all.some(a=>!['player','pick'].includes(a?.type))||!all.some(a=>a.type==='pick'))return null;
 const picks=assets=>assets.filter(a=>a.type==='pick');
 const incoming=picks(received),outgoing=picks(sent);
 if(!incoming.length&&outgoing.length===sent.length)return 'Picks for players';
 if(!outgoing.length&&incoming.length===received.length)return 'Players for picks';
 if(all.some(a=>a.type==='player'))return 'Mixed player and pick package';
 if(incoming.length>outgoing.length)return 'Accumulated picks';
 if(incoming.length<outgoing.length)return 'Consolidated picks';
 if(incoming.length===1&&incoming[0].season===outgoing[0].season&&
    Number.isInteger(incoming[0].season)&&[incoming[0],outgoing[0]].every(a=>Number.isInteger(a.round)&&a.round>0)){
  if(incoming[0].round<outgoing[0].round)return 'Moved up a round';
  if(incoming[0].round>outgoing[0].round)return 'Moved down a round';
 }
 return 'Exchanged draft rights';
}
function draftDecisionHtml(rows){
 const groups=new Map();
 for(const row of rows){
  if(!row.s||!row.g||row.g.tx?._ownerAttributionUncertain)continue;
  const label=draftExchange(row.g['to'+row.s],row.g[row.s==='A'?'toB':'toA']);
  if(!label)continue;
  if(!groups.has(label))groups.set(label,{trades:0,covered:0,wins:0});
  const group=groups.get(label);group.trades++;
  if(finite(row.share?.total)){group.covered++;group.wins+=row.share.total;}
 }
 if(!groups.size)return '';
 return '<details class="mt-2"><summary>Draft capital decisions</summary><p class="text-[12px] text-zinc-400">Each trade is counted once. Win shares cover modeled lineup effects while future picks can remain unresolved.</p>'+[...groups].map(([label,g])=>
  '<p class="text-[12px] mt-1">'+label+' · '+g.trades+' trades · '+(g.covered?signed(g.wins)+' estimated wins across '+g.covered+' covered':'Allocated wins unavailable')+'</p>').join('')+'</details>';
}
function creatorReports(rows){
 const reports=new Map();
 for(const row of rows){
  const evidence=row.g?.tx?.attribution?.filter(a=>id(a.handle)===id(row.g?.['team'+row.s]?.rosterId));
  if(row.g?.tx?._ownerAttributionUncertain||evidence?.length!==1)continue;
  const {managerId,role,basis}=evidence[0];
  if(!managerId||basis!=='creator and prior activity'||!['primary','co-owner'].includes(role))continue;
  const key=String(managerId);
  if(!reports.has(key))reports.set(key,{managerId:key,seasons:new Map()});
  const seasons=reports.get(key).seasons;
  if(!seasons.has(row.year))seasons.set(row.year,{year:row.year,trades:0,coManaged:0,covered:0,wins:0});
  const season=seasons.get(row.year);
  season.trades++;if(role==='co-owner')season.coManaged++;
  if(finite(row.share?.total)){season.covered++;season.wins+=row.share.total;}
 }
 return [...reports.values()];
}
function careerReports(grades){
 const careers=new Map(),seen=new Set();
 for(const g of grades||[]){
  if(g.tx?._ownerAttributionUncertain||!g.tx?.transaction_id)continue;
  for(const side of ['A','B']){
   const team=g['team'+side],evidence=g.tx.attribution?.filter(a=>a.handle!=null&&id(a.handle)===id(team?.rosterId));
   if(evidence?.length!==1)continue;
   const {managerId,role,basis}=evidence[0];
   if(!managerId||basis!=='creator and prior activity'||!['primary','co-owner'].includes(role))continue;
   const key=[managerId,g.tx.transaction_id].join('|');
   if(seen.has(key))continue;
   seen.add(key);
   if(!careers.has(managerId))careers.set(managerId,{seasons:new Set(),handles:new Set(),initiated:0,covered:0,wins:0,paired:0,sacrifices:0});
   const c=careers.get(managerId),r=sideResult(g,side);
   c.seasons.add(g.tx.season);c.handles.add(String(team.rosterId));c.initiated++;
   if(finite(r.share.total)){
    c.covered++;c.wins+=r.share.total;
    if(finite(r.initial)){c.paired++;if(r.initial<0&&r.share.total>1e-8)c.sacrifices++;}
   }
  }
 }
 return careers;
}
function creatorHtml(rows){
 const reports=creatorReports(rows);
 if(!reports.length)return '';
 return '<details class="mt-3"><summary>Decisions with verified creator evidence</summary><p class="text-[12px] text-zinc-400">Only trades initiated by a listed manager with corroborating earlier activity on this franchise qualify. Win shares are estimates from the joint reversal.</p>'+reports.map(r=>
  '<h4 class="mt-2">Sleeper manager '+escape(r.managerId)+'</h4>'+[...r.seasons.values()].map(s=>
   '<p class="text-[12px]">'+escape(s.year)+' · '+s.trades+' initiated ('+s.coManaged+' as co-owner) · '+(s.covered?signed(s.wins)+' allocated wins from '+s.covered+' covered':'Allocated wins unavailable')+'</p>').join('')).join('')+'</details>';
}
function interactionHtml(x){
 if(!x)return '';
 const signedFix=(v,d=2)=>finite(v)?signed(v,d):'Unavailable';
 const rec=x.reconciliation;
 const recon=rec&&rec.weeksChecked?'Portfolio reconciliation: '+rec.weeksChecked+' week'+(rec.weeksChecked===1?'':'s')+' checked, '+(rec.allWithinTolerance?'all sums match within tolerance':'residual above tolerance; inspect weekly rows')+' (max |residual| '+rec.maxAbsResidual.toExponential(2)+'; tolerance '+rec.tolerance.toExponential(0)+')'+(rec.partialWeeks?' · '+rec.partialWeeks+' week'+(rec.partialWeeks===1?'':'s')+' not fully covered':'')+'.':'Portfolio reconciliation: no fully covered week with paired per-trade shares yet'+(rec&&rec.partialWeeks?' ('+rec.partialWeeks+' partial week'+(rec.partialWeeks===1?'':'s')+')':'')+'.';
 const rows=(x.weeks||[]).slice().sort((a,b)=>Math.abs((b.jointWins-b.directWins))-Math.abs((a.jointWins-a.directWins))||a.year-b.year||a.week-b.week).slice(0,12).map(w=>'<p class="py-1 border-t border-white/10" data-overlap-week="'+escape(w.year+'|'+w.week+'|'+w.phase)+'"><strong>'+escape(w.year)+' W'+escape(w.week)+(w.phase==='playoff'?' playoff':'')+'</strong> · '+w.trades+' paired trade-week'+(w.trades===1?'':'s')+' · standalone '+signedFix(w.directWins)+' vs joint '+signedFix(w.jointWins)+' · difference '+signedFix(w.jointWins-w.directWins)+(w.approximate?' · contains approximate split':'')+'</p>').join('');
 return '<details class="mt-3 rounded-lg border border-white/10 p-3"><summary class="cursor-pointer font-semibold">Overlapping trades · standalone vs joint</summary>'+
  '<p class="text-[12px] text-zinc-300 mt-2">Paired trade-weeks: '+(x.pairedTradeWeeks??0)+' · sum of standalone reversals '+signedFix(x.standaloneSum)+' vs sum of joint portfolio shares '+signedFix(x.jointSum)+' · difference '+signedFix(x.overlapAdjustment)+(x.approximatePairedWeeks?' · '+x.approximatePairedWeeks+' paired week'+(x.approximatePairedWeeks===1?'':'s')+' use balanced-order approximation':'')+'.</p>'+
  '<p class="text-[12px] text-zinc-400">'+escape(recon)+'</p>'+
  '<p class="text-[11px] text-zinc-400 mt-1">Standalone reversal removes one trade with all other decisions held fixed. Joint shares reverse every covered trade active that week together. The difference describes overlap and interaction; it is not a causal effect and never adds to either measure. Exact Shapley shares are used for up to twelve active trades; larger sets use a deterministic balanced-order approximation. Unmatched allocated or direct trade-weeks: '+escape(x.unmatchedAllocatedTradeWeeks)+' / '+escape(x.unmatchedDirectTradeWeeks)+'.</p>'+
  (rows?'<details class="mt-2"><summary class="cursor-pointer text-[12px]">Largest weekly overlap differences</summary>'+rows+'</details>':'')+'</details>';
}
function managerHtml(history,{gradeHref,activityHref,lineageHref}){
 const link=r=>escape(r.g&&gradeHref?gradeHref(r.id):activityHref(r.id,r.year));
 const date=r=>escape(r?.at?new Date(r.at).toLocaleDateString():'Date unavailable');
 const row=r=>{const out=outgoingSummary(r.result?.outgoing);const shareTag=finite(r.share.regular)?'<strong class="'+color(r.share.regular)+' mono">'+signed(r.share.regular)+(r.share.approximate?' allocated wins · uncertain split':' allocated wins')+measureNote(r.share.regular,{d:1,estimate:true})+'</strong>':'<strong class="text-zinc-400 text-[11px]">Allocated wins unavailable</strong>';const directTag=r.result?.direct?'Estimated wins changed by this trade '+signed(r.result.direct.net)+' · '+r.result.direct.games+' games':r.result?'Estimated wins changed by this trade unavailable':'';const followAsset=r.g?((r.s==='A'?r.g.toA:r.g.toB)||[]).find(a=>a&&a.name)||((r.s==='A'?r.g.toB:r.g.toA)||[]).find(a=>a&&a.name):null;const followLink=followAsset&&typeof lineageHref==='function'?'<a class="vault-link text-[12px] inline-flex items-center min-h-[36px] px-2 rounded-lg border border-white/10" href="'+escape(lineageHref(followAsset))+'">Follow assets</a>':'';return '<div class="border-t border-white/10 py-2 text-[12px]" data-manager-trade="'+escape(r.id)+'"><div class="flex justify-between gap-2 flex-wrap"><span class="text-zinc-200">'+escape(r.at?new Date(r.at).toLocaleDateString():'Date unavailable')+' · '+escape(r.result?.received.join(', ')||'Recorded trade')+'</span>'+shareTag+'</div><div class="text-zinc-400 mt-1">'+(r.result?.sent?.length?'Sent '+escape(r.result.sent.join(', '))+' · ':'')+'At-trade edge '+signed(r.result?.initial,0)+' · later swing '+signed(r.result?.swing,0)+(out?' · outgoing '+escape(out):'')+(r.result?.unresolvedPicks?.length?' · '+r.result.unresolvedPicks.length+' unresolved pick'+(r.result.unresolvedPicks.length===1?'':'s'):'')+(directTag?' · '+directTag:'')+'</div><div class="flex flex-wrap items-center gap-1.5 mt-1"><a class="vault-link text-[12px] inline-flex items-center min-h-[36px] px-2 rounded-lg border border-white/10" href="'+link(r)+'">View trade</a>'+followLink+'</div></div>';};
 const entry=r=>row(r)+(r.g?'<details class="mb-2" data-effect-id="'+escape(r.id)+'" data-side="'+r.s+'"><summary class="vault-link cursor-pointer text-[12px] py-2">Compare both sides</summary><div></div></details>':'<p class="text-[12px] text-zinc-400">Two-sided evidence unavailable.</p>');
 if(!history.seasons.length)return '<section class="mt-3 pt-3 border-t border-white/10"><h3 class="font-semibold">Trade benefits across seasons</h3><p class="text-[12px] text-zinc-400">No attributable completed trades or covered games yet.</p></section>';
 return '<section aria-label="Trade benefits across seasons" class="mt-3 pt-3 border-t border-white/10"><h3 class="text-[15px] font-semibold">Trade benefits across seasons</h3><p class="text-[12px] text-zinc-400 mt-1">Each week reverses the covered direct-player trades together. This is not the manager’s full-season record unless every game is covered.</p>'+
   creatorHtml(history.rows)+history.seasons.map((s,i)=>'<details class="mt-3 rounded-lg border border-white/10 p-3"><summary class="cursor-pointer font-semibold flex justify-between gap-2 flex-wrap"><span>'+s.year+' · '+s.trades.length+' recorded trades</span><span class="'+color(s.summary?.net)+' mono">'+signed(s.summary?.net)+' wins · est.</span></summary>'+summaryTiles(s.summary)+draftDecisionHtml(s.trades)+(s.draw?'<p class="text-[12px] text-zinc-400 mt-2">Actual head-to-head minus median wins: '+signed(s.draw.delta)+' across '+s.draw.weeks+' paired regular weeks. This measures opponent draw for the same lineup scores.</p>':'')+(s.title?'<p class="text-[12px] font-medium mt-2">Actual result: '+(s.title==='champion'?'Champion':s.title==='runner-up'?'Runner-up':'Did not win title')+'</p>':'')+(s.summary?'<p class="text-[12px] text-zinc-400 mt-2">'+s.summary.rescued+' wins rescued · '+s.summary.lost+' lost · '+s.summary.ties+' tie changes'+(s.summary.titleGames?' · title-game credit '+signed(s.summary.titleNet):'')+'</p>':'')+'<details class="mt-2"><summary class="cursor-pointer text-[12px] font-medium text-zinc-200">See changed weekly results</summary><div class="mt-2 text-[12px]"><strong>Changed results · actual → without covered trades</strong>'+changedResults(s.summary?.weekly)+'</div></details><details class="mt-3"><summary class="cursor-pointer text-[13px]">See weekly rows · running totals</summary>'+weeklyTable(s.weeks)+'</details><h4 class="mt-3 text-[13px] font-medium">All '+s.trades.length+' recorded trades</h4>'+s.trades.map(entry).join('')+'</details>').join('')+
 interactionHtml(history.interactions)+'<details class="mt-3 rounded-lg border border-white/10 p-3"><summary class="cursor-pointer font-semibold">Connected trade chains · '+history.chains.length+'</summary><p class="text-[12px] text-zinc-400 mt-2">Connected by recorded asset transfers, including drafted picks. Each trade appears in at most one chain; allocated win shares are counted once, not attributed in full to every ancestor.</p>'+
 (history.chains.length?history.chains.map(c=>'<details class="mt-2 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">'+c.rows.length+' linked trades · '+(finite(c.share)?signed(c.share)+' allocated wins ('+c.covered+' covered)':'Allocated wins unavailable')+(c.partial?' · partial':'')+'</summary>'+c.rows.map(row).join('')+'<div class="mt-2 text-[12px] text-zinc-400">'+c.edges.map(e=>{const a=c.rows.find(r=>r.id===e.from),b=c.rows.find(r=>r.id===e.to);return '<p class="py-1"><a class="vault-link" href="'+link(a)+'">'+date(a)+'</a> → <a class="vault-link" href="'+link(b)+'">'+date(b)+'</a>'+(e.mixed?' · mixed package':'')+'</p>';}).join('')+'</div><p class="text-[11px] text-zinc-400">'+c.edges.length+' recorded connections'+(c.edges.some(e=>e.mixed)?' · includes mixed proceeds':'')+'. Linked credit is part of, not additional to, the season totals.</p></details>').join(''):'<p class="text-[12px] text-zinc-400 mt-2">No verified connections between this manager’s recorded trades.</p>')+'</details>'+(history.unknownSeason?'<p class="text-[11px] text-zinc-400">'+history.unknownSeason+' trades have unknown seasons and cannot be assigned to a season.</p>':'')+'</section>';
}
const api=Object.freeze({careerReports,draftExchange,creatorReports,opponentDraw,cleanGames,summarize,weeklySeries,portfolioGames,allocated,sideResult,tradeTiming,timingDetail,assetTimingHtml,outgoingHtml,outgoingSummary,outgoingLines,pickSlotText,allocatedWeeklyHtml,managerHistory,overlapInteraction,comparisonHtml,managerHtml,effectivenessHtml,changedResults,packageMix,signedGap,todayPackage,priceHorizons,tradeRisk,tradeAudit});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.VaultTradeOutcomes=api;
})(typeof globalThis==='undefined'?this:globalThis);
