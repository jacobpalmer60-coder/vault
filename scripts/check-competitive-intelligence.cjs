const assert = require('node:assert/strict');
const draft = require('../draft-rules.js');
const teams = [1,2,3,4].map(rosterId => ({rosterId}));
const bracket = [{p:1,w:1,l:2},{p:1,w:3,l:4}];
for (const order of [teams, [...teams].reverse()]) {
  const result = draft.build({teams:order, bracket, settings:{playoffCount:4}});
  assert.ok(result.rows.every(row => row.slot === null));
}
assert.equal(draft.orderInRound(3,0,12,'snake'),null);
const outcomes = require('../trade-outcomes.js');
const h = {year:2025,week:1,kind:'head-to-head',phase:'regular',actual:1,without:1};
const m = {...h,kind:'median',actual:.5};
assert.deepEqual(outcomes.opponentDraw([h,h,m,{...h,week:2}]),{weeks:1,delta:.5});
assert.equal(outcomes.opponentDraw([h,m,{...m,actual:0}]),null);
const player = {type:'player',id:'1'};
const mark = {id:'1',base:{value:100}};
assert.equal(outcomes.tradeTiming({toA:[player],toB:[player],marketTiming:{A:[mark],B:[mark]}}),null);
const first = {season:2027,round:1,original:1,value:2000};
const second = {...first,round:2};
const rights = draft.pickInventory([{rosterId:1,picks:[first,first,second]}, {rosterId:2,picks:[second,{...first,original:99}]}]);
assert.deepEqual(rights,{picks:[{year:2027,round:1,original:'1',holder:'1',value:2000}],unresolved:2});
const futureMark = (id,value) => ({id,base:{value:100},horizons:[{days:730,mature:true,value:{value}}]});
const paired = outcomes.tradeTiming({toA:[player],toB:[{type:'player',id:'2'}],marketTiming:{A:[futureMark('1',150)],B:[futureMark('2',50)]}});
assert.deepEqual(paired.horizons,[{days:730,mature:true,swing:100}]);
const credited = {year:2025,s:'A',share:{total:.5},g:{teamA:{rosterId:2},tx:{attribution:[{handle:2,managerId:'m',basis:'creator and prior activity',role:'co-owner'}]}}};
const reports = outcomes.creatorReports([credited,{...credited,g:{...credited.g,tx:{_ownerAttributionUncertain:true,attribution:credited.g.tx.attribution}}}]);
assert.deepEqual(reports[0].seasons.get(2025),{year:2025,trades:1,coManaged:1,covered:1,wins:.5});
