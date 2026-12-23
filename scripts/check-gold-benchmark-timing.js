'use strict';
/* Independent verification of League of Gold transaction 1435045049179045888.
   Reads raw dated player and pick history directly. Does not call the timing
   engine to derive expected values; the shared engine is only compared after
   the independent arithmetic is complete. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api=require('../trade-outcomes.js');
const DAY=86400000;
const TRADE_MS=Date.parse('2026-12-06T01:57:49.401Z');
const CUTOFF_MS=Date.parse('2026-12-23T23:59:59.999Z');
const near=(a,b,tol=1e-9,msg='')=>assert.ok(Math.abs(a-b)<=tol,(msg||'value')+' '+a+' != '+b);
const root=path.join(__dirname,'..');
const playerDoc=JSON.parse(fs.readFileSync(path.join(root,'data/history/players-sf_tep.json'),'utf8'));
const pickDoc=JSON.parse(fs.readFileSync(path.join(root,'data/pick-value-history.json'),'utf8'));

function decodePlayer(name){
  const row=playerDoc.players[name];if(!row)throw Error('Missing player '+name);
  const vals=new Map();let i=row[0],v=row[1];vals.set(playerDoc.dates[i],v);
  for(let k=2;k<row.length;k++){i++;if(i>=playerDoc.dates.length)break;if(row[k]===null)continue;v+=row[k];vals.set(playerDoc.dates[i],v);}
  return vals;
}
function decodePick(key){
  const vals=new Map();
  for(const snap of pickDoc.snapshots){const v=snap.picks?.[key]?.sf_tep;if(Number.isFinite(v)&&v>0)vals.set(snap.date,v);}
  return vals;
}
// Same 7-day observation window convention, computed here from the raw files.
function observe(series,targetMs){
  let best=null;
  for(const [date,value] of series){
    const at=Date.parse(date+'T23:59:59.999Z');
    if(!Number.isFinite(at)||at>=targetMs||targetMs-at>7*DAY)continue;
    if(!best||at>best.at)best={at,date,value};
  }
  return best;
}
const assets=[
  {key:'charb',name:'Zach Charbonnet',type:'player',id:'9753',player:'zach charbonnet',side:'A'},
  {key:'p27',name:'2027 3rd',type:'pick',season:2027,round:3,original:8,tier:'early',side:'A'},
  {key:'p28',name:'2028 2nd',type:'pick',season:2028,round:2,original:8,tier:'early',side:'A'},
  {key:'rice',name:'Rashee Rice',type:'player',id:'10229',player:'rashee rice',side:'B'},
  {key:'gainwell',name:'Kenny Gainwell',type:'player',id:'7567',player:'kenneth gainwell',side:'B'}
];
for(const a of assets){
  a.series=a.type==='player'?decodePlayer(a.player):decodePick(a.season+'-'+a.round+'-'+a.tier);
  a.base=observe(a.series,TRADE_MS);
  a.prior=observe(a.series,TRADE_MS-30*DAY);
  a.h7=observe(a.series,TRADE_MS+7*DAY);
  a.h30=observe(a.series,TRADE_MS+30*DAY);
  assert(a.base&&a.prior&&a.h7,'missing benchmark observation for '+a.key);
  assert.equal(a.base.date,'2026-12-05',a.key+' base date');
  assert.equal(a.prior.date,'2026-11-05',a.key+' prior date');
  assert.equal(a.h7.date,'2026-12-12',a.key+' 7d observation date');
}
const byKey=Object.fromEntries(assets.map(a=>[a.key,a]));
const baseA=byKey.charb.base.value+byKey.p27.base.value+byKey.p28.base.value;
const baseB=byKey.rice.base.value+byKey.gainwell.base.value;
const afterA7=byKey.charb.h7.value+byKey.p27.h7.value+byKey.p28.h7.value;
const afterB7=byKey.rice.h7.value+byKey.gainwell.h7.value;
assert.equal(baseA,9210);assert.equal(baseB,6582);
assert.equal(afterA7,9748);assert.equal(afterB7,6462);
assert.deepEqual([byKey.charb.base.value,byKey.p27.base.value,byKey.p28.base.value,byKey.rice.base.value,byKey.gainwell.base.value],[3557,2453,3200,4174,2408]);

const gap=(a,b)=>200*(a-b)/(a+b);
const changePct=(base,after)=>100*(after/base-1);
const initial=gap(baseA,baseB);
const gap7=gap(afterA7,afterB7);
const swing7=gap7-initial;
near(initial,33.28267477203647,1e-9,'initial gap');
near(gap7,40.54287476866135,1e-9,'7d gap');
near(swing7,7.26019999662485,1e-9,'7d swing');
const priorA=byKey.charb.prior.value+byKey.p27.prior.value+byKey.p28.prior.value;
const priorB=byKey.rice.prior.value+byKey.gainwell.prior.value;
const momentumA=changePct(priorA,baseA),momentumB=changePct(priorB,baseB);
near(momentumA,3.2742767436645,1e-9,'A prior 30d return');
near(momentumB,-3.65925058548009,1e-9,'B prior 30d return');
const moves={
  charbNet:byKey.charb.h7.value-byKey.charb.base.value,
  riceNet:byKey.rice.h7.value-byKey.rice.base.value,
  gainwellNet:byKey.gainwell.h7.value-byKey.gainwell.base.value,
  p27Net:byKey.p27.h7.value-byKey.p27.base.value,
  p28Net:byKey.p28.h7.value-byKey.p28.base.value
};
assert.deepEqual(moves,{charbNet:538,riceNet:-67,gainwellNet:-53,p27Net:13,p28Net:-13});
// Outgoing A = Gainwell + Rice. Outgoing B = Charbonnet + 2027 3rd + 2028 2nd.
const outgoingA={
  base:baseB,after:afterB7,avoided:53+67,missed:0,
  net:afterB7-baseB,netPct:100*(afterB7-baseB)/baseB
};
const outgoingB={
  base:baseA,after:afterA7,avoided:13,missed:538+13,
  net:afterA7-baseA,netPct:100*(afterA7-baseA)/baseA
};
assert.equal(outgoingA.avoided,120);assert.equal(outgoingA.missed,0);assert.equal(outgoingA.net,-120);
near(outgoingA.netPct,-1.82315405651778,1e-9,'A net return');
assert.equal(outgoingB.avoided,13);assert.equal(outgoingB.missed,551);assert.equal(outgoingB.net,538);
near(outgoingB.netPct,5.8414766558089,1e-9,'B net return');
near(100*outgoingB.avoided/outgoingB.base,0.141151,1e-5,'B avoided percentage uses full package base');
near(100*outgoingB.missed/outgoingB.base,5.982627,1e-5,'B missed percentage uses full package base');

// Build dated marks only from the independent observations, then compare the
// production shared engine against the arithmetic above.
function markFor(a){
  const base=a.base;
  const prior30=a.prior?changePct(a.prior.value,base.value):null;
  const rangeObs=[...a.series].map(([date,value])=>({at:Date.parse(date+'T23:59:59.999Z'),value}))
    .filter(x=>Number.isFinite(x.at)&&x.at<TRADE_MS&&x.at>TRADE_MS-90*DAY);
  let range=null;
  if(rangeObs.length>=45&&rangeObs.at(-1).at-rangeObs[0].at>=70*DAY){
    const low=Math.min(...rangeObs.map(x=>x.value)),high=Math.max(...rangeObs.map(x=>x.value));
    if(high>low)range={low,high,days:rangeObs.length,position:100*(base.value-low)/(high-low)};
  }
  const horizons=[7,30,90,365,730].map(days=>{
    const target=TRADE_MS+days*DAY,mature=target<=CUTOFF_MS;
    const value=mature?observe(a.series,target):null;
    return {days,mature,value,change:value?changePct(base.value,value.value):null};
  });
  return {id:a.type==='player'?a.id:[a.season,a.round,a.original].join('-'),name:a.name,
    base,latest:null,change:null,prior30,priorDate:a.prior?.date??null,priorAt:a.prior?.at??null,range,horizons,
    ...(a.type==='pick'?{slot:{season:a.season,round:a.round,tier:a.tier,basis:null,original:a.original,fixed:true,slotChangesIncluded:false}}:{})};
}
const asset=(a)=>a.type==='player'?{type:'player',id:a.id,name:a.name}:
  {type:'pick',season:a.season,round:a.round,original:a.original,name:a.name,historicalPickSlot:{round:a.round,tier:a.tier}};
const g={
  created:TRADE_MS,tx:{transaction_id:'1435045049179045888',season:'2026',created:TRADE_MS,roster_ids:['1','8']},
  teamA:{rosterId:'1',teamName:'Skat Pack'},teamB:{rosterId:'8',teamName:'Salt Factory'},
  toA:[asset(byKey.charb),asset(byKey.p27),asset(byKey.p28)],
  toB:[asset(byKey.rice),asset(byKey.gainwell)],
  marketTiming:{A:[markFor(byKey.charb)],B:[markFor(byKey.rice),markFor(byKey.gainwell)]},
  pickTiming:{A:[markFor(byKey.p27),markFor(byKey.p28)],B:[]},
  assetLineage:{A:{roots:[
    {asset:'pick:2027-3-8',status:'no-recorded-exit'},
    {asset:'pick:2028-2-8',status:'no-recorded-exit'},
    {asset:'player:9753',status:'no-recorded-exit'}
  ]},B:{roots:[{asset:'player:10229',status:'no-recorded-exit'},{asset:'player:7567',status:'no-recorded-exit'}]}}
};
const td=api.timingDetail(g);
assert.equal(td.available,true);assert.equal(td.mixed,true);assert.deepEqual(td.dateMismatches,[]);
for(const side of ['A','B']){assert.equal(td.sides[side].outgoing.baseSameDate,true);assert.ok(td.sides[side].outgoing.horizons.every(h=>h.status==='observation-date-mismatch'||h.assets.every(a=>a.status!=='observed'||a.observedDate==='2026-12-12')))}
near(td.initial,initial,1e-9,'engine initial gap');
near(td.momentum[0],momentumA,1e-9,'engine A momentum');
near(td.momentum[1],momentumB,1e-9,'engine B momentum');
near(td.horizons.find(h=>h.days===7).swing,swing7,1e-9,'engine 7d swing');
assert.equal(td.horizons.find(h=>h.days===30).mature,false);

const oa=td.sides.A.outgoing;assert.equal(oa.base,6582);assert.equal(oa.observed,true);
const oa7=oa.horizons.find(h=>h.days===7);
assert.equal(oa7.complete,true);assert.equal(oa7.days,7);assert.deepEqual(oa7.observedDates,['2026-12-12']);
assert.equal(oa7.avoidedLoss,120);assert.equal(oa7.missedGain,0);assert.equal(oa7.netChange,-120);
near(oa7.netReturnPct,-1.82315405651778,1e-9,'engine A net pct');
near(oa7.avoidedLossPct,1.82315405651778,1e-9,'engine A avoided pct');
assert.equal(oa7.missedGainPct,0);
assert.deepEqual(oa7.assets.map(x=>[x.name,Math.round(x.change*1e9)/1e9,x.avoided,x.missed,x.observedDate]),[
  ['Rashee Rice',-1.605174892,67,0,'2026-12-12'],
  ['Kenny Gainwell',-2.200996678,53,0,'2026-12-12']
]);
const oa30=oa.horizons.find(h=>h.days===30);assert.equal(oa30.complete,false);assert.equal(oa30.status,'pending');assert.equal(oa30.base,null);

const ob=td.sides.B.outgoing;assert.equal(ob.base,9210);assert.equal(ob.observed,true);
const ob7=ob.horizons.find(h=>h.days===7);
assert.equal(ob7.complete,true);assert.deepEqual(ob7.observedDates,['2026-12-12']);
assert.equal(ob7.avoidedLoss,13);assert.equal(ob7.missedGain,551);assert.equal(ob7.netChange,538);
near(ob7.netReturnPct,5.8414766558089,1e-9,'engine B net pct');
near(ob7.avoidedLossPct,100*13/9210,1e-9,'engine B avoided pct');
near(ob7.missedGainPct,100*551/9210,1e-9,'engine B missed pct');
assert.deepEqual(ob7.assets.map(x=>[x.name,Math.round(x.change*1e9)/1e9,x.avoided,x.missed]),[
  ['Zach Charbonnet',15.125105426,0,538],
  ['2027 3rd',0.52996331,0,13],
  ['2028 2nd',-0.40625,13,0]
]);
assert.equal(ob.horizons.find(h=>h.days===30).status,'pending');

const pickRows=td.assets.filter(a=>a.type==='pick');
assert.equal(pickRows.length,2);
for(const p of pickRows){
  assert.equal(p.fixedSlot.slotChangesIncluded,false);assert.equal(p.fixedSlot.fixed,true);
  assert.equal(p.fixedSlot.tier,'early');
  assert.ok(p.slotLabel.startsWith('Fixed trade-date slot: '+p.fixedSlot.season+' round '+p.fixedSlot.round+' '+p.fixedSlot.tier+' tier'));
  assert.equal(p.pick.status,'outstanding');assert.equal(p.pick.label,'Unresolved draft right');
}
const outgoing=api.outgoingHtml(g),assetHtml=api.assetTimingHtml(g),comparison=api.comparisonHtml(g);
for(const expected of ['Avoided depreciation','missed appreciation','net market return','observed 2026-12-12','30d: pending']){
  assert.ok(outgoing.includes(expected),'outgoing missing '+expected);
}
assert.ok(assetHtml.includes('projected slot changes excluded'));
assert.ok(assetHtml.includes('Fixed trade-date slot: 2027 round 3 early tier'));
assert.ok(comparison.includes('Outgoing 7d'));
for(const html of [outgoing,assetHtml,comparison])assert.ok(!/undefined|NaN/.test(html),'unexpected undefined/NaN in rendered HTML');

console.log('PASS Gold benchmark independent verification: 9210 vs 6582, initial '+initial.toFixed(4)+' pp, 7d '+gap7.toFixed(4)+' pp, swing '+swing7.toFixed(4)+' pp; outgoing A avoided 120/net -120, outgoing B avoided 13/missed 551/net +538.');
