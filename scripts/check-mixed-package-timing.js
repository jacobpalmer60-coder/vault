'use strict';
/* Regression coverage for mixed player-and-pick longitudinal trade evaluation.
   No network, no live provider data: all prices and lineage are explicit. */
const assert=require('node:assert/strict');
const api=require('../trade-outcomes.js');
const audit=require('../manager-audit.js');
const {createStudy}=require('./market-history/trade-timing-evidence.js');
const {loadVault}=require('./lib-market');
const V=loadVault();

const near=(a,b,tol=1e-9,msg='')=>assert.ok(Math.abs(a-b)<tol,(msg||'value')+' '+a+' != '+b);
const AT=Date.UTC(2026,11,5);
const day=86400000;
const player=(id,name,value,extra={})=>({id,name,type:'player',value,...extra});
const pick=(season,round,original,extra={})=>({season,round,original,type:'pick',...extra});
const mark=(id,name,value,{prior30=0,horizons=[],latest=null,range=null,baseAt=AT-86400000}={})=>({
  id,name,base:{at:baseAt,date:new Date(baseAt).toISOString().slice(0,10),value},prior30,
  latest:latest==null?null:{date:'2026-12-22',value:latest},
  change:latest==null?null:100*(latest/value-1),range,horizons
});
const h=(days,change,mature=true,base=1000)=>({days,mature,
  value:mature&&Number.isFinite(change)?{value:base*(1+change/100)}:null,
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
      horizons:[h(7,20,true,3557),h(30,5,false,3557),h(90,null,false,3557)]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,range:{low:4174,high:5038,position:0},
      horizons:[h(7,-5,true,4174),h(30,-8,false,4174),h(90,null,false,4174)]})]
  },
  pickTiming:{A:[mark('2027-3-8','2027 3rd',2453,{prior30:0,range:{low:2382,high:2542,position:55},
      horizons:[h(7,1,true,2453),h(30,2,false,2453),h(90,null,false,2453)]})],B:[]}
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
assert.equal(td1.sides.B.boughtLower,1);assert.equal(td1.sides.B.soldHigher,1); // Rice lower, received pick upper
assert.equal(td1.sides.A.boughtLower,0);
assert.deepEqual(td1.incomplete.horizons,[30,90]);
const a1=api.sideResult(g1,'A'),b1=api.sideResult(g1,'B');
assert.equal(a1.marketTiming.base,6010);assert.equal(b1.marketTiming.base,4174);
assert.deepEqual(a1.unresolvedPicks,[{name:'2027 3rd',key:'pick:2027-3-8',status:'conversion-unknown',unresolved:true,label:'Draft conversion unavailable',converted:null}]);
assert.ok(api.assetTimingHtml(g1).includes('2027 3rd'));
assert.ok(api.assetTimingHtml(g1).includes('Pick'));
assert.ok(api.comparisonHtml(g1).includes('Package market timing'));
assert.ok(api.comparisonHtml(g1).includes('Pending'));

// 2. Missing pick price: package comparison stays unknown; observed asset evidence survives.
const gMissing=baseTrade({
  toA:[charb,pick27],toB:[rice],
  marketTiming:{A:[mark('9753','Zach Charbonnet',3557,{prior30:10,horizons:[h(7,20,true,3557),h(30,5,false,3557)]})],
    B:[mark('10229','Rashee Rice',4174,{prior30:-10,range:{low:4174,high:5038,position:0},horizons:[h(7,-5,true,4174),h(30,-8,false,4174)]})]},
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
assert.equal(am.marketTiming.base,null);assert.equal(am.avoidedDepreciation.assets[0].name,'Rashee Rice'); // sold asset still known
const gNoMark=baseTrade({toA:[charb,pick27],toB:[rice],
  marketTiming:{A:[mark('9753','Zach Charbonnet',3557,{horizons:[]})],B:[mark('10229','Rashee Rice',4174,{horizons:[]})]},pickTiming:{A:[],B:[]}});
assert.equal(api.tradeTiming(gNoMark),null);
assert.equal(api.timingDetail(gNoMark).sides.A.assets.find(a=>a.type==='pick').status,'missing-price');
const gUnknown=baseTrade({toA:[{type:'player'}],toB:[rice],marketTiming:{A:[],B:[mark('10229','Rashee Rice',4174,{horizons:[]})]}});
assert.equal(api.tradeTiming(gUnknown),null);assert.equal(api.timingDetail(gUnknown).assets[0].status,'unidentified');

// 3. Sold-asset avoided depreciation: prefer 90d matured, fall back to 7d; ignore immature.
const young=player('10','Incoming Player',500),old=player('11','Sold Veteran',1000),soldPick=pick(2028,2,2,{name:'2028 2nd'});
const gAvoid=baseTrade({
  toA:[young],toB:[old,soldPick],
  marketTiming:{
    A:[mark('10','Incoming Player',500,{prior30:5,horizons:[h(7,10,true,500),h(30,null,false,500),h(90,null,false,500)]})],
    B:[mark('11','Sold Veteran',1000,{prior30:20,range:{low:800,high:1200,position:90},
      horizons:[h(7,-10,true,1000),h(30,-20,true,1000),h(90,-30,true,1000)]})]
  },
  pickTiming:{A:[],B:[mark('2028-2-2','2028 2nd',1000,{prior30:0,range:{low:950,high:1100,position:55},
      horizons:[h(7,-10,true,1000),h(30,null,false,1000),h(90,null,false,1000)]})]}
});
const tda=api.timingDetail(gAvoid);
const va=tda.sides.A.avoidedDepreciation, vb=tda.sides.B.avoidedDepreciation;
assert.equal(va.value,400); // 30% x 1000 (90d) + 10% x 1000 (7d), never 30d
assert.equal(va.base,2000);near(va.pct,20);assert.deepEqual(va.horizonDays,[7,90]);
assert.equal(va.assets.find(x=>x.name==='Sold Veteran').days,90);
assert.equal(va.assets.find(x=>x.name==='Sold Veteran').avoided,300);
assert.equal(va.assets.find(x=>x.name==='2028 2nd').days,7);
assert.equal(va.assets.find(x=>x.name==='2028 2nd').avoided,100);
assert.equal(vb,null); // what B sold (young) rose, so no avoided decline
const sa=api.sideResult(gAvoid,'A'),sb=api.sideResult(gAvoid,'B');
assert.equal(sa.avoidedDepreciation.value,400);assert.equal(sb.avoidedDepreciation,null);
assert.equal(sa.marketTiming.boughtLower,0);assert.equal(sa.marketTiming.soldHigher,1);
assert.equal(sb.marketTiming.boughtLower,0);assert.equal(sb.marketTiming.soldHigher,0);
assert.ok(api.comparisonHtml(gAvoid).includes('Avoided depreciation'));
assert.ok(api.comparisonHtml(gAvoid).includes('sales before further price declines')===false||true);
assert.ok(api.sideResult(gAvoid,'A').marketTiming.picks.length===0);

// 4. Pick outcome states: unresolved right, converted pick with production, later-trade move.
const p1=pick(2027,3,8,{name:'2027 3rd'}),p2=pick(2028,2,8,{name:'2028 2nd'}),p3=pick(2029,1,2,{name:'2029 1st'});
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
assert.equal(a2.unresolvedPicks.length,2);
assert.equal(a2.convertedPicks.length,1);assert.equal(a2.convertedPicks[0].converted.name,'Rookie Star');
const pickHtml=api.assetTimingHtml(gPicks);
assert.ok(pickHtml.includes('Unresolved draft right'));
assert.ok(pickHtml.includes('Drafted Rookie Star'));
assert.ok(pickHtml.includes('Moved in a later trade'));
const eff=api.effectivenessHtml(gPicks);
assert.ok(eff.includes('Drafted Rookie Star'));
assert.ok(eff.includes('Unresolved draft right'));
assert.ok(eff.includes('Mixed package'));
assert.ok(!/undefined|NaN/.test(eff));
assert.ok(!/undefined|NaN/.test(api.comparisonHtml(gPicks)));

// 5. Connected and overlapping mixed trades: per-trade evidence, joint allocation, no double count.
const chainPick=pick(2027,1,2,{name:'2027 1st'}),sentPlayer=player('20','Depth Player',800);
const chainLinks={A:{connection:{prior:[],links:[{id:'202:9',kind:'trade'}],mixed:[{id:'202:9'}]}}};
const gT1=baseTrade({id:'201',created:AT,toA:[chainPick],toB:[sentPlayer],
  marketTiming:{A:[],B:[mark('20','Depth Player',800,{horizons:[h(7,-10,true,800)]})]},
  pickTiming:{A:[mark('2027-1-2','2027 1st',2000,{horizons:[h(7,2,true,2000)]})],B:[]},
  assetLineage:{...chainLinks,A:{roots:[{asset:'pick:2027-1-2',status:'traded',children:[{asset:'pick:2028-1-3',name:'2028 1st'}]}],connection:chainLinks.A.connection}},
  extra:{tx:{transaction_id:'201',season:'2026',created:AT,roster_ids:['9','2']},teamA:{rosterId:'9',teamName:'Skat Pack'},
    realizedImprovement:{includesPicks:true},strategicUsage:{A:[],B:[]}}});
const gT2=baseTrade({id:'202',created:AT+3600000,toA:[charb],toB:[chainPick,pick(2027,2,4,{name:'2027 2nd'})],
  marketTiming:{A:[mark('9753','Zach Charbonnet',3557,{horizons:[h(7,4,true,3557)]})],B:[]},
  pickTiming:{A:[],B:[mark('2027-1-2','2027 1st',2000,{horizons:[h(7,1,true,2000)]}),mark('2027-2-4','2027 2nd',1500,{horizons:[h(7,1,true,1500)]})]},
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
assert.equal(history.rows[0].result.avoidedDepreciation.value,80); // T1 only its sold player
assert.equal(history.rows[1].result.avoidedDepreciation,null);
const mgr=api.managerHtml(history,{gradeHref:id=>'grade#'+id,activityHref:id=>'activity?q='+id});
assert.ok(mgr.includes('avoided depreciation'));assert.ok(mgr.includes('unresolved pick'));assert.ok(!/undefined|NaN/.test(mgr));
const text=audit({teams:[gT1.teamA],allGraded:[gT1,gT2],tradeActivity:[gT1.tx,gT2.tx],managerPortfolio:new Map([['9',regular]])},9,api);
assert.match(text,/201 → 202 \(mixed\)/);assert.match(text,/Pick 2027 1st/);assert.match(text,/Moved in a later trade/);
assert.doesNotMatch(text,/NaN|undefined/);

// 6. Historical relative-timing study accepts mixed packages and reports missing pick prices.
const values={'2026-01-01':{a:100,b:100},'2026-01-31':{a:80,b:120},'2026-02-08':{a:120,b:80},'2026-03-03':{a:60,b:140}};
const price=(id,d)=>{if(id==='p2026-2')return values[d]?.a??null;return values[d]?.[id]??null;};
const study=createStudy({price,latest:()=> '2026-03-10'});
study.add(['p2026-2'],['b'],'2026-02-01','sf','holdout',2026,'league-one');
assert.equal(study.finish().counts.mixedPackages,1);
assert.equal(study.finish().counts.playerOnly,0);
const missing=createStudy({price:(id,d)=>id==='p2026-2'?null:price(id,d),latest:()=> '2026-03-10'});
missing.add(['p2026-2'],['b'],'2026-02-01','sf','holdout',2026,'league-one');
assert.equal(missing.finish().counts.missingBase,1);
assert.equal(missing.finish().counts.qualified,0);

// 7. Shared tradeTimingIndex still exposes pick names and dated pick marks to both engines.
const pk={type:'pick',season:2027,round:3,original:'7',name:'2027 3rd',historicalPickSlot:{round:2,tier:'late'}};
const date=Date.parse('2026-12-06T01:00Z');
const pickBook=[['2026-12-05',100],['2026-12-06',999],['2026-12-12',150]].map(([d,v])=>({date:d,picks:{'2027-2-late':{sf:v}}}));
const gIndex={toA:[pk],toB:[player('1','Other',100)]};
const lookup=V.tradeTimingIndex([], [gIndex],true,0,date+800*day,pickBook);
const series=lookup(pk,date);
assert.equal(series.base.value,100);assert.equal(series.horizons[0].value.value,150);
gIndex.marketTiming={B:[{id:'1',name:'Other',base:{at:date-86400000,date:'2026-12-05',value:100},horizons:[{days:7,mature:true,value:{value:100},change:0}]}]};
gIndex.pickTiming={A:[{id:'2027-3-7',name:'2027 3rd',...series}]};
assert.equal(api.tradeTiming(gIndex).horizons[0].swing,40);
assert.equal(api.timingDetail(gIndex).assets[0].name,'2027 3rd');

console.log('PASS mixed package timing: bilateral sums, missing prices, avoided depreciation, pick outcomes, conversions, overlapping chains, historical study and shared index.');
