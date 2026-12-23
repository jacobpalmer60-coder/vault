'use strict';
const assert=require('node:assert/strict');
const {loadVault}=require('./lib-market');
const {identityIndex,quotePrior}=require('./market-history/historical-identity.cjs');
const V=loadVault(),plain=x=>JSON.parse(JSON.stringify(x));
const event=(id,at,sent,received,kind='trade')=>({id,at,sent,received,kind,owner:1});
const stamp=(y,m,d)=>Date.UTC(y,m,d);
const origin=event('start',stamp(2025,7,30),['player:paid'],['player:x','pick:2026-2-1']);
const flip=event('flip',stamp(2026,1,1),['player:x'],['player:y']);
const draft=event('draft',stamp(2026,4,1),['pick:2026-2-1'],['player:z'],'draft');
const mixed=event('mixed',stamp(2026,7,1),['player:y','player:outside'],['player:w']);
const now=stamp(2026,11,1);
const evidence=[2025,2026].map((year,i)=>({season:year,through:1,settings:{start_week:1},rosterByOwner:new Map([['1',i+1]]),
 matchups:new Map([[1,[{roster_id:i+1,starters:[i?'z':'x'],players:[i?'z':'x'],players_points:i?{z:12}:{x:8}}]]])}));
const held=new Map([['player:z',2200],['player:w',3500]]);
const args=[origin,origin.received,origin.at,held];
const index=V.lineageEventIndex([draft,mixed,flip,origin]);
const connection=V.connectedTradeReturn(index,...args);
assert.deepEqual(plain(connection),plain(V.connectedTradeReturn([draft,mixed,flip,origin],...args)));
assert.deepEqual(plain(connection.retained),[{asset:'player:z',held:true,value:2200}]);
assert.equal(connection.total,null);
assert.equal(connection.mixed.length,1);
connection.spells.push(connection.spells[0]); // repeated graph node never earns extra points
const account=V.lineageAccount(connection,[{value:1800}],evidence,1,now);
assert.deepEqual(plain(account),{investment:1800,starts:2,scoredStarts:2,points:20,bySeason:[[2025,8],[2026,12]],partial:true});
const grade={tx:{transaction_id:'trade',season:'2026'},teamA:{rosterId:1},competitiveContext:{A:{spots:6,prior:{place:12,weeks:9,eliminated:true},title:'not champion'}},marketReturn:{A:{swing:700}}};
assert.deepEqual(plain(V.managerObjectiveResults([grade,grade],1,{byTrade:{trade:{weeks:1,points:-3,head:0,median:-.5}}})),[
 {year:2026,objective:'eliminated',trades:1,modeled:1,points:-3,wins:-.5,marked:1,swing:700,bracket:null,title:'not champion'}
]);
const timing={base:{value:90},range:{high:100},horizons:[{days:90,mature:true,value:{at:1,date:'2026-01-01',value:45},change:-50}]};
const sale=V.historicalSaleEvidence(timing);
assert.equal(sale.base,90);assert.equal(sale.belowPriorHigh,true);
assert.equal(sale.horizons.length,1);assert.equal(sale.horizons[0].days,90);assert.equal(sale.horizons[0].change,-50);
assert.equal(sale.horizons[0].avoided,45);assert.equal(sale.horizons[0].missed,0);
const multi=V.historicalSaleEvidence({base:{value:100},horizons:[{days:90,mature:true,value:{value:50},change:-50},{days:30,mature:true,value:{value:110},change:10},{days:7,mature:true,value:{value:95},change:-5}]});
assert.deepEqual(multi.horizons.map(h=>h.days),[90,30,7]);
assert.deepEqual(multi.horizons.map(h=>[h.avoided,h.missed]),[[50,0],[0,10],[5,0]]);
assert.equal(V.historicalSaleEvidence({...timing,horizons:[]}),null);
const h={dates:['2026-12-01','2026-12-02','2026-12-03'],players:{alias:[0,100,null,-20]}};
assert.deepEqual(quotePrior(h,'alias','2026-12-03'),{date:'2026-12-01',value:100});
assert.deepEqual(quotePrior(h,'alias','2026-12-04'),{date:'2026-12-03',value:80});
assert.equal(quotePrior(h,'alias','2026-12-18'),null);
const resolve=identityIndex({1:{position:'QB',first_name:'X'},2:{position:'RB',first_name:'X'},3:{position:'WR',first_name:'Y'}},s=>s.toLowerCase());
assert.deepEqual(resolve(1),{reason:'ambiguous-name'});
assert.deepEqual(resolve(3),{name:'y'});
console.log('PASS ownership spells, unique production, manager coverage, mature sales and dated identity');
