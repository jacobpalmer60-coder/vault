'use strict';
const assert=require('node:assert/strict');
const V=require('./lib-market').loadVault();
const plain=x=>JSON.parse(JSON.stringify(x));
const trade=(id,prior,delta,picks=[])=>({tx:{transaction_id:id,season:'2026',draft_picks:picks},teamA:{rosterId:1},teamB:{rosterId:2},
 competitiveContext:{A:{prior,spots:6}},historicalStrategy:{A:{healthyDelta:delta}},
 valuedAt:'trade',toA:[{value:200}],toB:[{value:250}]});
const a=trade('a',{place:1,weeks:8},4),b=trade('b',{place:12,weeks:12,eliminated:true},-3,[{owner_id:1,previous_owner_id:2,round:1}]);
const [profile]=plain(V.managerSeasonStrategy([a,a,b,trade('c',{place:7,weeks:8},null),trade('d',null,null)],1));
assert.deepEqual(profile.windows,{'contending window':1,'rebuild window':1,'transition window':1,unknown:1});
assert.equal(profile.trades,4);
assert.equal(profile.starterTrades,2);
assert.equal(profile.starterDelta,1);
assert.equal(profile.netPicks,1);
assert.equal(profile.earlyPicks,1);
assert.equal(profile.priceEdge,-200);
const later={links:[{id:'t',kind:'trade'},{id:'t',kind:'trade'},{id:'d',kind:'draft'},{id:'bad',kind:'draft',uncertain:true}],account:{points:18}};
assert.deepEqual(plain(V.tradeChainEvidence(later,{edge:-100})),{tradeCount:1,selections:1,review:true});
assert.equal(V.tradeChainEvidence({...later,partial:true},{edge:-100}).review,false);
const fs=require('node:fs'),vm=require('node:vm');
const coach=fs.readFileSync(require.resolve('../coach.js'),'utf8');
const box={module:{exports:{}}};
vm.runInNewContext(coach.slice(coach.lastIndexOf('function coachRealityCheck(')),box);
const {coachOfferNumbers}=box.module.exports;
const numbers=coachOfferNumbers({dOpt:1,dDepth:0,dPicks:800},{mode:'rebuild'},[{type:'pick'},{type:'player',pos:'RB'}],[{type:'player',pos:'TE'}]);
assert.deepEqual(plain(numbers),{starter:1,depth:0,draft:800,pickCount:1,adds:['RB'],sends:['TE'],window:'building for later'});
console.log('PASS pre-trade season context, unique deals and chain events, uncertain conversion and quantified offer sides');
