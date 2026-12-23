'use strict';
/* Regression coverage for mixed player-and-pick longitudinal trade evaluation.
   No network, no live provider data: all prices and lineage are explicit. */
const assert=require('node:assert/strict');
const api=require('../trade-outcomes.js');
const audit=require('../manager-audit.js');
const {createStudy}=require('./market-history/trade-timing-evidence.js');
const {loadVault}=require('./lib-market');
const {pickAt,pickExact}=require('./market-history/premium-validation');
const {makeSeries}=require('./market-history/relative-growth');
const V=loadVault();

const near=(a,b,tol=1e-9,msg='')=>assert.ok(Math.abs(a-b)<tol,(msg||'value')+' '+a+' != '+b);
const AT=Date.UTC(2026,11,5);
const day=86400000;
const player=(id,name,value,extra={})=>({id,name,type:'player',value,...extra});
const pick=(season,round,original,extra={})=>({season,round,original,type:'pick',...extra});
const mark=(id,name,value,{prior30=0,horizons=[],latest=null,range=null,baseAt=AT-86400000,priorDate='2026-11-05',slot=null}={})=>({
  id,name,base:{at:baseAt,date:new Date(baseAt).toISOString().slice(0,10),value},prior30,
  priorDate,priorAt:Date.parse(priorDate+'T23:59:59.999Z'),
  latest:latest==null?null:{date:'2026-12-22',value:latest},
  change:latest==null?null:100*(latest/value-1),range,slot,horizons
});
const h=(days,change,mature=true,base=1000,date=null)=>({days,mature,
  value:mature&&Number.isFinite(change)?{value:base*(1+change/100),...(date?{date,at:Date.parse(date+'T23:59:59.999Z')}:{})}:null,
  change:mature&&Number.isFinite(change)?change:null});
const gap=(a,b)=>200*(a-b)/(a+b);
const baseTrade=({id='900',created=AT,toA,toB,marketTiming={},pickTiming={},assetLineage={},marketReturn=null,marketSales=null,extra={}})=>({
  tx:{transaction_id:id,season:'2026',created,roster_ids:['1','2']},created,
  teamA:{rosterId:'1',teamName:'Skat Pack'},teamB:{rosterId:'2',teamName:'Salt Factory'},
  valuedAt:'trade',fairness:{overallPct:5},toA,toB,marketTiming,pickTiming,assetLineage,
  marketReturn,marketSales,...extra
});

// 1. Mixed package: both sides priced, momentum and horizons computed on package sums.
const charb=player('9753','Zach Charbonnet',3557), pick27=pick(2027,3,8,{name:'2027 3rd'}), rice=player('10229','Rashee Rice',4174);
const g1=baseTrade({
  toA:[charb,pick27],toB:[rice],
  marketTiming:{
    A:[mark('9753','Zach Charbonnet',3557,{prior30:10,range:{low:3000,high:3600,position:100},
      horizons:[h(7,20,true,3557,'2026-12-12'),h(30,5,false,3557),h(90,null,false,3557)]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,range:{low:4174,high:5038,position:0},
      horizons:[h(7,-5,true,4174,'2026-12-12'),h(30,-8,false,4174),h(90,null,false,4174)]})]
  },
  pickTiming:{A:[mark('2027-3-8','2027 3rd',2453,{prior30:0,range:{low:2382,high:2542,position:55},
      horizons:[h(7,1,true,2453,'2026-12-12'),h(30,2,false,2453),h(90,null,false,2453)]})],B:[]}
});
assert.deepEqual(api.tradeTiming(g1),{ // independent arithmetic
  momentum:[100*(6010/(3557/1.1+2453)-1),100*(4174/(4174/0.9)-1)],
  initial:gap(6010,4174),
  horizons:[{days:7,mature:true,swing:gap(3557*1.2+2453*1.01,4174*0.95)-gap(6010,4174)},
    {days:30,mature:false,swing:null},{days:90,mature:false,swing:null}],
  mixed:true
});
const td1=api.timingDetail(g1);
assert.equal(td1.available,true);assert.equal(td1.mixed,true);assert.equal(td1.reason,null);
assert.equal(td1.sides.A.base,6010);assert.equal(td1.sides.B.base,4174);assert.equal(td1.sides.A.sentBase,4174);
assert.equal(td1.assets.find(a=>a.type==='pick').name,'2027 3rd');assert.equal(td1.assets.find(a=>a.type==='pick').markStatus,'observed');
assert.equal(td1.sides.B.boughtLower,1);assert.equal(td1.sides.B.soldHigher,1); // Rice lower, received Charbonnet upper
assert.equal(td1.sides.A.boughtLower,0);
assert.deepEqual(td1.incomplete.horizons,[30,90]);
const a1=api.sideResult(g1,'A'),b1=api.sideResult(g1,'B');
assert.equal(a1.marketTiming.base,6010);assert.equal(b1.marketTiming.base,4174);
assert.deepEqual(a1.unresolvedPicks,[{name:'2027 3rd',key:'pick:2027-3-8',status:'conversion-unknown',unresolved:true,label:'Draft conversion unavailable',converted:null,fixedSlot:{season:2027,round:3,tier:null,basis:null,original:8,fixed:true,slotChangesIncluded:false}}]);
const o1a=td1.sides.A.outgoing,o1b=td1.sides.B.outgoing;
assert.equal(o1a.base,4174);assert.equal(o1b.base,6010);
const o1a7=o1a.horizons.find(x=>x.days===7),o1b7=o1b.horizons.find(x=>x.days===7);
assert.equal(o1a7.complete,true);assert.equal(o1a7.status,'observed');assert.deepEqual(o1a7.observedDates,['2026-12-12']);
near(o1a7.avoidedLoss,208.7);assert.equal(o1a7.missedGain,0);near(o1a7.netChange,-208.7);
near(o1a7.avoidedLossPct,5);near(o1a7.missedGainPct,0);near(o1a7.netReturnPct,-5);
assert.equal(o1b7.complete,true);assert.equal(o1b7.avoidedLoss,0);
near(o1b7.missedGain,3557*0.2+2453*0.01,1e-9);near(o1b7.netChange,o1b7.missedGain,1e-9);
near(o1b7.netReturnPct,100*o1b7.netChange/6010,1e-9);
assert.equal(o1b.horizons.find(x=>x.days===30).status,'pending');
assert.equal(o1b.horizons.find(x=>x.days===30).complete,false);
assert.ok(!('avoidedDepreciation' in td1.sides.A));
assert.ok(api.assetTimingHtml(g1).includes('2027 3rd'));
assert.ok(api.assetTimingHtml(g1).includes('Pick'));
assert.ok(api.comparisonHtml(g1).includes('Package market timing'));
assert.ok(api.comparisonHtml(g1).includes('Pending'));
assert.ok(api.outgoingHtml(g1).includes('observed 2026-12-12'));
assert.ok(api.outgoingHtml(g1).includes('30d: pending'));

// 2. Missing pick price: package comparison stays unknown; observed outgoing evidence survives.
const gMissing=baseTrade({
  toA:[charb,pick27],toB:[rice],
  marketTiming:{A:[mark('9753','Zach Charbonnet',3557,{prior30:10,horizons:[h(7,20,true,3557,'2026-12-12'),h(30,5,false,3557)]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,range:{low:4174,high:5038,position:0},horizons:[h(7,-5,true,4174,'2026-12-12'),h(30,-8,false,4174)]})]},
  pickTiming:{A:[mark('2027-3-8','2027 3rd',null,{horizons:[]})],B:[]}
});
assert.equal(api.tradeTiming(gMissing),null);
const tdm=api.timingDetail(gMissing);
assert.equal(tdm.available,false);assert.equal(tdm.reason,'missing-or-unusable-price');
assert.equal(tdm.sides.A.base,null); // not zero
assert.equal(tdm.sides.B.base,4174);
const mp=tdm.assets.find(a=>a.type==='pick');assert.equal(mp.status,'missing-price');assert.equal(mp.evidence,null);
assert.deepEqual(tdm.incomplete.missingAssets,['2027 3rd']);
const am=api.sideResult(gMissing,'A');
assert.equal(am.marketTiming.base,null);
assert.equal(am.outgoing.base,4174); // complete outgoing package (Rice) is still known
assert.equal(am.outgoing.horizons.find(x=>x.days===7).complete,true);
assert.ok(Math.abs(am.outgoing.horizons.find(x=>x.days===7).avoidedLoss-208.7)<1e-9);
const gNoMark=baseTrade({toA:[charb,pick27],toB:[rice],
  marketTiming:{A:[mark('9753','Zach Charbonnet',3557,{horizons:[]})],B:[mark('10229','Rashee Rice',4174,{horizons:[]})]},pickTiming:{A:[],B:[]}});
assert.equal(api.tradeTiming(gNoMark),null);
assert.equal(api.timingDetail(gNoMark).sides.A.assets.find(a=>a.type==='pick').status,'missing-price');
const gUnknown=baseTrade({toA:[{type:'player'}],toB:[rice],marketTiming:{A:[],B:[mark('10229','Rashee Rice',4174,{horizons:[]})]}});
assert.equal(api.tradeTiming(gUnknown),null);assert.equal(api.timingDetail(gUnknown).assets[0].status,'unidentified');

// 3. Outgoing package reports every matured horizon with both gross components and one base.
const young=player('10','Incoming Player',500),old=player('11','Sold Veteran',1000),soldPick=pick(2028,2,2,{name:'2028 2nd'});
const gAvoid=baseTrade({
  toA:[young],toB:[old,soldPick],
  marketTiming:{
    A:[mark('10','Incoming Player',500,{prior30:5,range:{low:400,high:550,position:60},
      horizons:[h(7,10,true,500,'2026-12-12'),h(30,null,false,500),h(90,null,false,500)]})],
    B:[mark('11','Sold Veteran',1000,{prior30:20,range:{low:800,high:1200,position:90},
      horizons:[h(7,-10,true,1000,'2026-12-12'),h(30,-20,true,1000,'2027-01-04'),h(90,-30,true,1000,'2027-03-05')]})]
  },
  pickTiming:{A:[],B:[mark('2028-2-2','2028 2nd',1000,{prior30:0,range:{low:950,high:1100,position:55},
      horizons:[h(7,20,true,1000,'2026-12-12'),h(30,10,true,1000,'2027-01-04'),h(90,null,false,1000)]})]}
});
const tda=api.timingDetail(gAvoid);
const va=tda.sides.A.outgoing,vb=tda.sides.B.outgoing;
assert.ok(!('avoidedDepreciation' in tda.sides.A)); // no single preferred horizon
assert.deepEqual(va.horizons.map(x=>x.days),[7,30,90]);
assert.equal(va.base,2000);assert.equal(va.assetCount,2);assert.equal(va.observed,true);
const a7=va.horizons.find(x=>x.days===7),a30=va.horizons.find(x=>x.days===30),a90=va.horizons.find(x=>x.days===90);
assert.equal(a7.complete,true);assert.equal(a7.base,2000);assert.equal(a7.valueAfter,2100);
assert.equal(a7.avoidedLoss,100);assert.equal(a7.missedGain,200);assert.equal(a7.netChange,100);
near(a7.netReturnPct,5);near(a7.avoidedLossPct,5);near(a7.missedGainPct,10);
assert.deepEqual(a7.observedDates,['2026-12-12']);assert.equal(a7.sameDate,true);
assert.equal(a30.complete,true);assert.equal(a30.valueAfter,1900);
assert.equal(a30.avoidedLoss,200);assert.equal(a30.missedGain,100);assert.equal(a30.netChange,-100);
near(a30.netReturnPct,-5);near(a30.avoidedLossPct,10);near(a30.missedGainPct,5);
assert.deepEqual(a30.observedDates,['2027-01-04']);
assert.equal(a90.complete,false);assert.equal(a90.status,'pending');assert.equal(a90.base,null);
assert.equal(a90.avoidedLoss,null);assert.equal(a90.missedGain,null);
assert.equal(a90.assets.find(x=>x.name==='Sold Veteran').status,'observed');
assert.equal(a90.assets.find(x=>x.name==='2028 2nd').status,'pending');
// B sold only the young player. At 7d it rose, so missed appreciation is reported and avoided depreciation is zero.
assert.deepEqual(vb.horizons.map(x=>x.days),[7,30,90]);
const b7=vb.horizons.find(x=>x.days===7);
assert.equal(vb.base,500);assert.equal(b7.complete,true);assert.equal(b7.avoidedLoss,0);assert.equal(b7.missedGain,50);
assert.equal(b7.netChange,50);near(b7.netReturnPct,10);near(b7.missedGainPct,10);near(b7.avoidedLossPct,0);
assert.equal(vb.horizons.find(x=>x.days===30).status,'pending');
const sa=api.sideResult(gAvoid,'A'),sb=api.sideResult(gAvoid,'B');
assert.equal(sa.outgoing.base,2000);assert.equal(sb.outgoing.base,500);
assert.equal(sa.marketTiming.boughtLower,0);assert.equal(sa.marketTiming.soldHigher,1);
assert.equal(sb.marketTiming.boughtLower,0);assert.equal(sb.marketTiming.soldHigher,0);
const comparison=api.comparisonHtml(gAvoid);
for(const expected of ['Outgoing 7d','Outgoing 30d','avoided depreciation','missed appreciation','observed 2026-12-12'])assert.ok(comparison.includes(expected),'comparison missing '+expected);
const outHtml=api.outgoingHtml(gAvoid);
for(const expected of ['avoided depreciation','missed appreciation','net market return','observed 2026-12-12','90d: pending'])assert.ok(outHtml.includes(expected),'outgoing html missing '+expected);
assert.ok(!/undefined|NaN/.test(comparison+outHtml));

// 4. Pick outcome states and fixed-slot metadata.
const p1=pick(2027,3,8,{name:'2027 3rd'}),p2=pick(2028,2,8,{name:'2028 2nd',historicalPickSlot:{round:2,tier:'early',basis:'fixture slot'}}),p3=pick(2029,1,2,{name:'2029 1st'});
const gPicks=baseTrade({
  toA:[p1,p2,p3],toB:[rice],
  pickTiming:{A:[
    mark('2027-3-8','2027 3rd',1000,{horizons:[]}),
    mark('2028-2-8','2028 2nd',2000,{horizons:[]}),
    mark('2029-1-2','2029 1st',3000,{horizons:[]})
  ],B:[]},
  marketTiming:{A:[],B:[mark('10229','Rashee Rice',4174,{horizons:[]})]},
  assetLineage:{A:{roots:[
    {asset:'pick:2027-3-8',status:'no-recorded-exit'},
    {asset:'pick:2028-2-8',status:'drafted',children:[{asset:'player:99',name:'Rookie Star',status:'retained',
      production:{starts:2,points:24,covered:true}}]},
    {asset:'pick:2029-1-2',status:'traded',children:[{asset:'pick:2030-2-2',name:'2030 2nd'}]}
  ]},B:{roots:[]}},
  extra:{realizedImprovement:{includesPicks:true},strategicUsage:{A:[],B:[]}}
});
assert.equal(api.tradeTiming(gPicks).mixed,true);
const td2=api.timingDetail(gPicks),a2=api.sideResult(gPicks,'A');
const byName=Object.fromEntries(td2.assets.map(a=>[a.name,a]));
assert.equal(byName['2027 3rd'].pick.status,'outstanding');
assert.equal(byName['2027 3rd'].pick.label,'Unresolved draft right');
assert.equal(byName['2028 2nd'].pick.status,'converted');
assert.equal(byName['2028 2nd'].pick.label,'Drafted Rookie Star');
assert.deepEqual(byName['2028 2nd'].pick.converted,{asset:'player:99',name:'Rookie Star',production:{starts:2,points:24,covered:true}});
assert.equal(byName['2029 1st'].pick.label,'Moved in a later trade → 2030 2nd');
assert.deepEqual(byName['2028 2nd'].fixedSlot,{season:2028,round:2,tier:'early',basis:'fixture slot',original:8,fixed:true,slotChangesIncluded:false});
assert.ok(byName['2028 2nd'].slotLabel.includes('Fixed trade-date slot: 2028 round 2 early tier (fixture slot)'));
assert.ok(byName['2028 2nd'].slotLabel.includes('projected slot changes excluded'));
assert.deepEqual(byName['2027 3rd'].fixedSlot,{season:2027,round:3,tier:null,basis:null,original:8,fixed:true,slotChangesIncluded:false});
assert.equal(a2.unresolvedPicks.length,2);
assert.equal(a2.convertedPicks.length,1);assert.equal(a2.convertedPicks[0].converted.name,'Rookie Star');
assert.deepEqual(a2.convertedPicks[0].fixedSlot,{season:2028,round:2,tier:'early',basis:'fixture slot',original:8,fixed:true,slotChangesIncluded:false});
const pickHtml=api.assetTimingHtml(gPicks);
assert.ok(pickHtml.includes('Unresolved draft right'));
assert.ok(pickHtml.includes('Drafted Rookie Star'));
assert.ok(pickHtml.includes('Moved in a later trade'));
assert.ok(pickHtml.includes('projected slot changes excluded'));
const eff=api.effectivenessHtml(gPicks);
assert.ok(eff.includes('Drafted Rookie Star'));
assert.ok(eff.includes('Unresolved draft right'));
assert.ok(eff.includes('Mixed package'));
assert.ok(eff.includes('Fixed trade-date slot'));
assert.ok(eff.includes('projected slot changes excluded'));
assert.ok(!/undefined|NaN/.test(eff));
assert.ok(!/undefined|NaN/.test(api.comparisonHtml(gPicks)));

// 5. Connected and overlapping mixed trades: per-trade evidence, joint allocation, no double count.
const chainPick=pick(2027,1,2,{name:'2027 1st'}),sentPlayer=player('20','Depth Player',800);
const chainLinks={connection:{prior:[],links:[{id:'202:9',kind:'trade'}],mixed:[{id:'202:9'}]}};
const gT1=baseTrade({id:'201',created:AT,toA:[chainPick],toB:[sentPlayer],
  marketTiming:{A:[],B:[mark('20','Depth Player',800,{horizons:[h(7,-10,true,800,'2026-12-12')]})]},
  pickTiming:{A:[mark('2027-1-2','2027 1st',2000,{horizons:[h(7,2,true,2000,'2026-12-12')]})],B:[]},
  assetLineage:{B:{},A:{roots:[{asset:'pick:2027-1-2',status:'traded',children:[{asset:'pick:2028-1-3',name:'2028 1st'}]}],connection:chainLinks.connection}},
  extra:{tx:{transaction_id:'201',season:'2026',created:AT,roster_ids:['9','2']},teamA:{rosterId:'9',teamName:'Skat Pack'},
    realizedImprovement:{includesPicks:true},strategicUsage:{A:[],B:[]}}});
const gT2=baseTrade({id:'202',created:AT+3600000,toA:[charb],toB:[chainPick,pick(2027,2,4,{name:'2027 2nd'})],
  marketTiming:{A:[mark('9753','Zach Charbonnet',3557,{horizons:[h(7,4,true,3557,'2026-12-13')]})],B:[]},
  pickTiming:{A:[],B:[mark('2027-1-2','2027 1st',2000,{horizons:[h(7,1,true,2000,'2026-12-13')]}),mark('2027-2-4','2027 2nd',1500,{horizons:[h(7,1,true,1500,'2026-12-13')]})]},
  assetLineage:{A:{connection:{prior:[{id:'201:9',kind:'trade'}],links:[],mixed:[]},roots:[{asset:'player:9753',status:'no-recorded-exit'}]}},
  extra:{tx:{transaction_id:'202',season:'2026',created:AT+3600000,roster_ids:['9','3']},teamA:{rosterId:'9',teamName:'Skat Pack'},teamB:{rosterId:'3',teamName:'Third Team'},
    realizedImprovement:{includesPicks:true},strategicUsage:{A:[],B:[]}}});
// T1's received pick later moved away: T1 must not claim the later drafted player.
const t1d=api.timingDetail(gT1);assert.equal(t1d.sides.A.picks[0].unresolved,true);assert.equal(t1d.sides.A.picks[0].converted,null);
assert.equal(api.tradeTiming(gT1).mixed,true);assert.equal(api.tradeTiming(gT2).mixed,true);
assert.equal(api.timingDetail(gT2).sides.A.picks.length,0);
const regular={weeks:1,head:.5,median:.5,byTrade:{201:{weeks:1,head:.25,median:.25},202:{weeks:1,head:.25,median:.25}},
  weekly:[{year:2026,week:5,hasMedian:true,
    with:{head:1,median:1,points:110,opponent:2,opponentPoints:100,medianTarget:95},
    without:{head:.5,median:.5,points:100,opponent:2,opponentPoints:100,medianTarget:95}}]};
const history=api.managerHistory([gT1,gT2],[gT1.tx,gT2.tx],9,regular,null);
assert.equal(history.rows.length,2);
assert.equal(history.chains.length,1);assert.equal(history.chains[0].rows.length,2);
assert.equal(history.chains[0].share,1); // .5 + .5 from one joint result, never doubled to 2
assert.ok(history.chains[0].edges.some(e=>e.mixed));
const shares=history.rows.map(r=>r.share.total);assert.deepEqual(shares,[.5,.5]);
const h1=history.rows[0].result.outgoing.horizons.find(x=>x.days===7);
assert.equal(h1.complete,true);near(h1.avoidedLoss,80);assert.equal(h1.missedGain,0);near(h1.netChange,-80);
const h2=history.rows[1].result.outgoing.horizons.find(x=>x.days===7);
assert.equal(h2.complete,true);assert.equal(h2.avoidedLoss,0);near(h2.missedGain,35);near(h2.netChange,35);
assert.ok(history.rows.every(r=>!('avoidedDepreciation' in r.result)));
const mgr=api.managerHtml(history,{gradeHref:id=>'grade#'+id,activityHref:id=>'activity?q='+id});
assert.ok(mgr.includes('avoided depreciation'));assert.ok(mgr.includes('missed appreciation'));assert.ok(mgr.includes('unresolved pick'));assert.ok(!/undefined|NaN/.test(mgr));
const text=audit({teams:[gT1.teamA],allGraded:[gT1,gT2],tradeActivity:[gT1.tx,gT2.tx],managerPortfolio:new Map([['9',regular]])},9,api);
assert.match(text,/201 → 202 \(mixed\)/);assert.match(text,/Pick 2027 1st/);assert.match(text,/Moved in a later trade/);
assert.match(text,/outgoing 7d/);assert.match(text,/avoided depreciation/);assert.match(text,/missed appreciation/);assert.match(text,/Fixed trade-date slot/);
assert.doesNotMatch(text,/NaN|undefined/);

// 6. Historical relative-timing study accepts mixed packages, reports missing coverage by mix and never queries the future.
const values={'2026-01-01':{a:100,b:100},'2026-01-31':{a:80,b:120},'2026-02-08':{a:120,b:80},'2026-03-03':{a:60,b:140}};
const price=(id,d)=>{if(id==='p2026-2')return values[d]?.a??null;return values[d]?.[id]??null;};
const study=createStudy({price,latest:()=> '2026-03-10'});
study.add(['p2026-2'],['b'],'2026-02-01','sf','holdout',2026,'league-one');
const studyResult=study.finish();
assert.equal(studyResult.counts.mixedPackages,1);assert.equal(studyResult.counts.playerOnly,0);
assert.equal(studyResult.counts.byMix.mixed.qualified,1);assert.equal(studyResult.counts.byMix['player-only'].qualified,0);
const missing=createStudy({price:(id,d)=>id==='p2026-2'?null:price(id,d),latest:()=> '2026-03-10'});
missing.add(['p2026-2'],['b'],'2026-02-01','sf','holdout',2026,'league-one');
const missingResult=missing.finish();
assert.equal(missingResult.counts.missingBase,1);assert.equal(missingResult.counts.qualified,0);
assert.equal(missingResult.counts.byMix.mixed.missingBase,1);assert.equal(missingResult.counts.byMix.mixed.qualified,0);

// 7. Shared tradeTimingIndex exposes fixed estimated slot metadata and dated pick marks to both engines.
const pk={type:'pick',season:2027,round:3,original:'7',name:'2027 3rd',historicalPickSlot:{round:2,tier:'late'}};
const date=Date.parse('2026-12-06T01:00Z');
const pickBook=[['2026-12-05',100],['2026-12-06',999],['2026-12-12',150]].map(([d,v])=>({date:d,picks:{'2027-2-late':{sf:v}}}));
const gIndex={toA:[pk],toB:[player('1','Other',100)]};
const lookup=V.tradeTimingIndex([], [gIndex],true,0,date+800*day,pickBook);
const series=lookup(pk,date);
assert.equal(series.base.value,100);assert.equal(series.horizons[0].value.value,150);
assert.deepEqual(JSON.parse(JSON.stringify(series.slot)),{season:2027,round:2,tier:'late',basis:null,original:'7',fixed:true,slotChangesIncluded:false});
gIndex.marketTiming={B:[{id:'1',name:'Other',base:{at:date-86400000,date:'2026-12-05',value:100},horizons:[{days:7,mature:true,value:{value:100,date:'2026-12-12',at:Date.parse('2026-12-12T23:59:59.999Z')},change:0}]}]};
gIndex.pickTiming={A:[{id:'2027-3-7',name:'2027 3rd',...series}]};
assert.equal(api.tradeTiming(gIndex).horizons[0].swing,40);
const idx=api.timingDetail(gIndex).assets[0];
assert.equal(idx.name,'2027 3rd');
assert.deepEqual(idx.fixedSlot,{season:2027,round:2,tier:'late',basis:null,original:'7',fixed:true,slotChangesIncluded:false});
assert.ok(idx.slotLabel.includes('Fixed trade-date slot: 2027 round 2 late tier'));
assert.ok(idx.slotLabel.includes('projected slot changes excluded'));

// 8. No-lookahead guards for the two price functions used by the historical study.
const snapshots=[{date:'2026-01-25',picks:{'2026-2-mid':{sf:100}}},{date:'2026-02-10',picks:{'2026-2-mid':{sf:999}}}];
assert.equal(pickAt(snapshots,'p2026-2','2026-02-01','sf').now,100); // future snapshot ignored
assert.equal(pickAt([{date:'2026-02-10',picks:{'2026-2-mid':{sf:999}}}],'p2026-2','2026-02-01','sf'),null);
assert.equal(pickAt(snapshots,'p2025-2','2026-02-01','sf'),null); // past draft year not priced
assert.equal(pickExact(snapshots,'p2026-2','2026-01-25','sf'),100);
assert.equal(pickExact(snapshots,'p2026-2','2026-02-01','sf'),null); // a 7-day-old snapshot is not an exact-date quote
assert.equal(pickExact(snapshots,'p2026-2','2026-02-10','sf'),999);
assert.equal(pickExact(snapshots,'p2025-2','2026-02-01','sf'),null);
assert.equal(pickExact(snapshots,'p2026-2','2026-01-25','sf_tep'),null);
const book=makeSeries({dates:['2026-01-25','2026-02-10'],players:{p:[0,100,-10]}});
assert.equal(book.at('p','2026-02-01'),100); // later observation not carried backward
assert.equal(book.at('p','2026-01-24'),null);

// 9. Package comparisons require one shared observation date. A quote from a
// different day or older than the seven-day window stays unknown, not zero.
const gDateMix=baseTrade({
  toA:[charb,pick27],toB:[rice],
  marketTiming:{
    A:[mark('9753','Zach Charbonnet',3557,{prior30:10,horizons:[h(7,20,true,3557,'2026-12-12')]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,horizons:[h(7,-5,true,4174,'2026-12-12')]})]},
  pickTiming:{A:[mark('2027-3-8','2027 3rd',2453,{prior30:0,horizons:[h(7,1,true,2453,'2026-12-11')]})],B:[]}
});
const tDateMix=api.tradeTiming(gDateMix);
near(tDateMix.initial,gap(6010,4174));assert.ok(tDateMix.momentum);
assert.deepEqual(tDateMix.horizons,[{days:7,mature:true,swing:null}]); // mixed dates withhold the swing
const tdDateMix=api.timingDetail(gDateMix);
assert.equal(tdDateMix.available,true);
assert.deepEqual(tdDateMix.dateMismatches,[{checkpoint:'7d horizon',issue:'different',dates:['2026-12-11','2026-12-12']}]);
const outDateMix=tdDateMix.sides.B.outgoing,outDateMix7=outDateMix.horizons.find(x=>x.days===7);
assert.equal(outDateMix.base,6010);assert.equal(outDateMix.observed,true);assert.equal(outDateMix.baseSameDate,true);
assert.equal(outDateMix7.complete,false);assert.equal(outDateMix7.mature,false);assert.equal(outDateMix7.status,'observation-date-mismatch');
assert.deepEqual(outDateMix7.observedDates,['2026-12-11','2026-12-12']);
assert.equal(outDateMix7.observedFrom,'2026-12-11');assert.equal(outDateMix7.observedTo,'2026-12-12');assert.equal(outDateMix7.sameDate,false);
for(const key of ['base','valueAfter','netChange','avoidedLoss','missedGain','netReturnPct','avoidedLossPct','missedGainPct'])assert.equal(outDateMix7[key],null,key+' must stay null');
assert.equal(tdDateMix.sides.A.outgoing.horizons.find(x=>x.days===7).complete,true); // single-asset package has one date
const mixHtml=api.outgoingHtml(gDateMix),cmpMix=api.comparisonHtml(gDateMix);
assert.ok(mixHtml.includes('observation dates differ; comparison withheld'));
assert.ok(cmpMix.includes('Timing comparison withheld: observation dates are not verified or differ: 7d horizon (2026-12-11 vs 2026-12-12)'));
assert.ok(cmpMix.includes('Unavailable'));assert.ok(!/undefined|NaN/.test(mixHtml+cmpMix));

const gBaseMix=baseTrade({
  toA:[charb,pick27],toB:[rice],
  marketTiming:{
    A:[mark('9753','Zach Charbonnet',3557,{prior30:10,horizons:[h(7,20,true,3557,'2026-12-12')]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,horizons:[h(7,-5,true,4174,'2026-12-12')]})]},
  pickTiming:{A:[mark('2027-3-8','2027 3rd',2453,{prior30:0,baseAt:Date.parse('2026-12-03T23:59:59.999Z'),horizons:[h(7,1,true,2453,'2026-12-12')]})],B:[]}
});
const tBaseMix=api.tradeTiming(gBaseMix);
assert.equal(tBaseMix.initial,null);assert.equal(tBaseMix.momentum,null);assert.deepEqual(tBaseMix.horizons,[{days:7,mature:true,swing:null}]);
const tdBaseMix=api.timingDetail(gBaseMix);
assert.deepEqual(tdBaseMix.dateMismatches,[{checkpoint:'base price',issue:'different',dates:['2026-12-03','2026-12-04']}]);
assert.equal(tdBaseMix.sides.A.base,null);assert.equal(tdBaseMix.sides.B.base,4174);assert.equal(tdBaseMix.sides.A.observed,true);
const outBaseMix=tdBaseMix.sides.B.outgoing;
assert.equal(outBaseMix.base,null);assert.equal(outBaseMix.observed,false);assert.equal(outBaseMix.baseSameDate,false);
assert.deepEqual(outBaseMix.baseDates,['2026-12-03','2026-12-04']);
const outBaseMix7=outBaseMix.horizons.find(x=>x.days===7);
assert.equal(outBaseMix7.complete,false);assert.equal(outBaseMix7.status,'observation-date-mismatch');assert.equal(outBaseMix7.netChange,null);
const baseHtml=api.outgoingHtml(gBaseMix);
assert.ok(baseHtml.includes('Outgoing package base observations fall on different dates; no package total shown.'));
assert.ok(api.comparisonHtml(gBaseMix).includes('Timing comparison withheld: observation dates are not verified or differ: base price (2026-12-03 vs 2026-12-04)'));
assert.ok(!/undefined|NaN/.test(baseHtml+api.comparisonHtml(gBaseMix)));

const gPriorMix=baseTrade({
  toA:[charb,pick27],toB:[rice],
  marketTiming:{
    A:[mark('9753','Zach Charbonnet',3557,{prior30:10,horizons:[h(7,20,true,3557,'2026-12-12')]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,horizons:[h(7,-5,true,4174,'2026-12-12')]})]},
  pickTiming:{A:[mark('2027-3-8','2027 3rd',2453,{prior30:0,priorDate:'2026-11-04',horizons:[h(7,1,true,2453,'2026-12-12')]})],B:[]}
});
const tPriorMix=api.tradeTiming(gPriorMix);
assert.equal(tPriorMix.momentum,null);near(tPriorMix.initial,gap(6010,4174));assert.ok(Number.isFinite(tPriorMix.horizons[0].swing));
const tdPriorMix=api.timingDetail(gPriorMix);
assert.deepEqual(tdPriorMix.dateMismatches,[{checkpoint:'prior 30-day price',issue:'different',dates:['2026-11-04','2026-11-05']}]);
assert.equal(tdPriorMix.sides.A.momentum,null);

// Quotes older than seven days and absent horizon quotes stay unknown through the shared index.
const created=Date.parse('2026-12-06T01:00:00Z'),cutoff=Date.parse('2026-12-23T23:59:59Z');
const staleSnaps=[
  {date:'2026-11-05',players:{other:{sf:100},veteran:{sf:200}}},
  {date:'2026-12-05',players:{other:{sf:100},veteran:{sf:200}}},
  {date:'2026-12-12',players:{other:{sf:110}}}
];
const staleGrades=[{toA:[player('1','Other',100)],toB:[player('2','Veteran',200)]}];
const staleLookup=V.tradeTimingIndex(staleSnaps,staleGrades,true,0,cutoff);
const otherMark={id:'1',name:'Other',...staleLookup('Other',created)},veteranMark={id:'2',name:'Veteran',...staleLookup('Veteran',created)};
assert.equal(otherMark.base.value,100);assert.equal(otherMark.base.date,'2026-12-05');
assert.equal(otherMark.horizons[0].value.value,110);assert.equal(otherMark.horizons[0].value.date,'2026-12-12');assert.equal(otherMark.priorDate,'2026-11-05');
assert.equal(veteranMark.base.value,200);assert.equal(veteranMark.horizons[0].mature,true);assert.equal(veteranMark.horizons[0].value,null);assert.equal(veteranMark.horizons[0].change,null);
const gStale=baseTrade({toA:[player('1','Other',100)],toB:[player('2','Veteran',200)],
  marketTiming:{A:[otherMark],B:[veteranMark]},pickTiming:{A:[],B:[]}});
assert.deepEqual(api.tradeTiming(gStale).horizons.find(h=>h.days===7),{days:7,mature:true,swing:null});
const staleOut=api.timingDetail(gStale).sides.A.outgoing.horizons.find(x=>x.days===7);
assert.equal(staleOut.complete,false);assert.equal(staleOut.status,'missing-price');assert.equal(staleOut.netChange,null);
assert.equal(staleOut.assets[0].status,'missing-price');assert.equal(staleOut.assets[0].valueAfter,null);
// A quote nine days before completion cannot become the base.
const oldSnaps=[{date:'2026-11-27',players:{old:{sf:100}}}],oldGrades=[{toA:[player('3','Old',100)],toB:[player('1','Other',100)]}];
const oldMark=V.tradeTimingIndex(oldSnaps,oldGrades,true,0,cutoff)('Old',created);
assert.equal(oldMark.base,null);assert.equal(oldMark.prior30,null);assert.equal(oldMark.horizons[0].value,null);
const priorSnaps=[{date:'2026-10-20',players:{late:{sf:100}}},{date:'2026-12-05',players:{late:{sf:150}}}];
const lateMark=V.tradeTimingIndex(priorSnaps,[{toA:[player('4','Late',100)],toB:[player('1','Other',100)]}],true,0,cutoff)('Late',created);
assert.equal(lateMark.prior30,null);assert.equal(lateMark.priorDate,null);assert.equal(lateMark.base.value,150);
const gStalePrior=baseTrade({toA:[player('1','Other',100)],toB:[player('4','Late',100)],
  marketTiming:{A:[otherMark],B:[{id:'4',name:'Late',...lateMark}]},pickTiming:{A:[],B:[]}});
const tStalePrior=api.tradeTiming(gStalePrior);
assert.equal(tStalePrior.momentum,null);near(tStalePrior.initial,gap(100,150));assert.equal(tStalePrior.horizons[0].swing,null);

// 10. Entirely or partly undated historical package prices never form a package
// comparison. A missing observation date is withheld like a differing date.
const rawA=mark('9753','Zach Charbonnet',3557,{prior30:10,horizons:[h(7,20,true,3557,'2026-12-12')]});
const rawB=mark('10229','Rashee Rice',4174,{prior30:-10,horizons:[h(7,-5,true,4174,'2026-12-12')]});
const rawP=mark('2027-3-8','2027 3rd',2453,{prior30:0,horizons:[h(7,1,true,2453,'2026-12-12')]});
const stripDates=m=>{const c=JSON.parse(JSON.stringify(m));c.base={value:c.base.value};c.priorDate=null;c.priorAt=null;c.horizons=c.horizons.map(x=>({...x,value:x.value?{value:x.value.value}:null}));return c;};
const gUndated=baseTrade({toA:[charb,pick27],toB:[rice],
  marketTiming:{A:[stripDates(rawA)],B:[stripDates(rawB)]},pickTiming:{A:[stripDates(rawP)],B:[]}});
const tUndated=api.tradeTiming(gUndated);
assert.equal(tUndated.initial,null);assert.equal(tUndated.momentum,null);assert.deepEqual(tUndated.horizons,[{days:7,mature:true,swing:null}]);
const tdUndated=api.timingDetail(gUndated);
assert.deepEqual(tdUndated.dateMismatches,[
  {checkpoint:'base price',issue:'missing',dates:[]},
  {checkpoint:'prior 30-day price',issue:'missing',dates:[]},
  {checkpoint:'7d horizon',issue:'missing',dates:[]}
]);
assert.equal(tdUndated.sides.A.base,null);assert.equal(tdUndated.sides.B.base,null);
const outUndated=tdUndated.sides.B.outgoing,outUndated7=outUndated.horizons.find(x=>x.days===7);
assert.equal(outUndated.base,null);assert.equal(outUndated.baseDateIssue,'missing');assert.equal(outUndated.observed,false);
assert.equal(outUndated7.status,'observation-date-missing');assert.equal(outUndated7.netChange,null);assert.equal(outUndated7.valueAfter,null);
const undatedHtml=api.outgoingHtml(gUndated),undatedCmp=api.comparisonHtml(gUndated);
assert.ok(undatedHtml.includes('Outgoing package base has no verified observation date for every asset; no package total shown.'));
assert.ok(undatedHtml.includes('observation date missing; comparison withheld'));
assert.ok(undatedCmp.includes('Timing comparison withheld: observation dates are not verified or differ: base price (observation date missing)'));
assert.ok(undatedCmp.includes('prior 30-day price (observation date missing)'));
assert.ok(undatedCmp.includes('7d horizon (observation date missing)'));
assert.ok(!/undefined|NaN/.test(undatedHtml+undatedCmp));
// Partly undated: one dated asset cannot carry the package comparison either.
const gPartly=baseTrade({toA:[charb,pick27],toB:[rice],
  marketTiming:{A:[stripDates(rawA)],B:[rawB]},pickTiming:{A:[rawP],B:[]}});
assert.equal(api.tradeTiming(gPartly).initial,null);assert.equal(api.tradeTiming(gPartly).momentum,null);
assert.deepEqual(api.tradeTiming(gPartly).horizons,[{days:7,mature:true,swing:null}]);
const partOut=api.timingDetail(gPartly).sides.B.outgoing.horizons.find(x=>x.days===7);
assert.equal(partOut.status,'observation-date-missing');assert.equal(partOut.netChange,null);

console.log('PASS mixed package timing: bilateral sums, missing prices, per-horizon outgoing metrics, fixed pick slots, pick outcomes, conversions, overlapping chains, historical coverage, shared index, same-observation-date and undated-date withholding, stale-price guards and no-lookahead price checks.');
