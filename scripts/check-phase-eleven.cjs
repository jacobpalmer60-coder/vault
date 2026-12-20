'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const V=require('./lib-market').loadVault();
const code=fs.readFileSync(require.resolve('../coach.js'),'utf8');
const env={module:{exports:{}}};
vm.runInNewContext(code.slice(code.lastIndexOf('function coachRealityCheck(')),env);
const {coachDiscoverySnapshot,coachDiscoveryRank}=env.module.exports;
const p=(id,pos,ppg)=>({key:'p_'+id,id,pos,ppg,age:26,value:3500,type:'player'});
const pk={key:'k_2028-1-1',season:2028,round:1,original:1,value:3600,type:'pick',pos:'PICK',ktcTier:'mid'};
const team=(id,players,picks=[])=>({rosterId:id,ownerId:'u'+id,strategySeason:2027,
  plist:players,picks,assets:[...players,...picks],projectionSeasonMatches:true});
const a=team(1,[p('a','QB',21),p('b','RB',14),p('c','WR',20),p('d','TE',9)],[pk]);
const b=team(2,[p('e','QB',18),p('f','WR',25),p('g','RB',16),p('h','TE',18)]);
const orphan={...team(3,[p('orphan','QB',30)]),ownerId:null};
const opt={position:'TE',picks:false,protected:new Set(['p_a']),avoid:()=>false,needs:new Set(['TE'])};
const independent=(players,slots,score)=>{
  if(!slots.length)return 0;
  const [slot,...rest]=slots,eligible={FLEX:['RB','WR','TE'],SUPER_FLEX:['QB','RB','WR','TE']}[slot]||[slot];
  return Math.max(independent(players,rest,score),...players.filter(x=>eligible.includes(x.pos))
    .map(x=>score(x)+independent(players.filter(y=>y!==x),rest,score)));
};
for(const slots of [['QB','FLEX'],['QB','SUPER_FLEX','FLEX'],['WR','TE','FLEX']]){
  const snapshot=coachDiscoverySnapshot(a,[b,orphan],slots,opt,V);
  assert.equal(snapshot.peers.length,1);
  assert.equal(snapshot.orphaned,1);
  assert.equal(snapshot.canSend(a.assets[0]),false);
  assert.equal(snapshot.canSend(pk),false);
  assert.equal(snapshot.valid(a,b.assets[0]),false);
  for(const mode of ['contend','rebuild','flexible']){
    const list=snapshot.targets(b,mode);
    assert.equal(list.length,1);
    const asset=list[0].a;
    assert.equal(asset.pos,'TE');
    assert.equal(snapshot.gain(asset),independent([...a.plist,asset],slots,x=>x.ppg)-independent(a.plist,slots,x=>x.ppg));
  }
}
const config={...opt,position:'',picks:true};
V.planOverride[1]='rebuild';
const dup=team(4,[b.assets[0]]);
const missing=team(5,[{...p('notProjected','TE',40),projected:false},p('unpriced','TE',40)]);
missing.assets[1].value=NaN;
const s=coachDiscoverySnapshot(a,[b,dup,missing],['QB','FLEX'],config,V);
assert.equal(s.targets(missing,'rebuild').length,0);
assert.equal(s.valid(b,b.assets[0]),false);
assert.equal(s.picksLeft(a,[pk],[]),false);
assert.equal(s.picksLeft(a,[pk],[{...pk,original:2}]),true);
const make=(ppg,id,t=b)=>({t,give:[p(id,'WR',0)],get:[b.assets[1]],lead:'p_f',objective:'contend',mutual:6,
  prices:{active:3},evidence:{numbersA:{starter:ppg,depth:0,pickCount:0,draft:0},
    numbersB:{starter:2,depth:0,pickCount:0,draft:0}},
  measures:{a:{rosterCredit:5,timelineCredit:1},b:{rosterCredit:4,timelineCredit:2}}});
const qualified=coachDiscoveryRank([make(1,'a1'),make(2,'a2'),make(3,'a3',dup)],5);
assert.deepEqual(Array.from(qualified,x=>x.give[0].id),['a3','a2']);
console.log('PASS marginal assignment in one-QB, Superflex and premium TE slots, ownership, locks, draft shortage, missing inputs, dominance and diversity');
for(const size of [8,12,16]){
 const peers=Array.from({length:size-1},(_,i)=>team(i+2,[p('te'+i,'TE',10+i)]));
 const field=coachDiscoverySnapshot(a,peers,['QB','TE','FLEX'],opt,V);
 assert.equal(field.peers.length,size-1);
 for(const rival of field.peers)assert.equal(field.targets(rival,'contend').length,1);
}
console.log('PASS league coverage at 8, 12 and 16 teams');
