'use strict';
const assert=require('node:assert/strict');
const V=require('./lib-market').loadVault();
const P=require('../roster-plan')(V,{QB:[30],RB:[26],TE:[28],WR:[27]});
const player=(id,pos,ppg,age=24)=>({id,pos,ppg,age,value:100,name:id});
const team=(rosterId,plist)=>({rosterId,ownerId:String(rosterId),plist,playoffTeams:1,picks:[],record:{wins:4,losses:2,ties:0}});
const pool=[player('a','QB',22),player('b','QB',19),player('c','RB',16),player('d','WR',15),player('e','TE',14),player('f','RB',10)];
// Independent exhaustive assignment, including empty slots and non-overlapping eligibility.
function brute(pool,slots){
 if(!slots.length)return {total:0,ids:[]};
 const [slot,...tail]=slots,allowed={FLEX:['RB','WR','TE'],SUPER_FLEX:['RB','WR','QB','TE'],REC_FLEX:['TE','WR']}[slot]||[slot];
 let best=brute(pool,tail);
 for(const p of pool.filter(p=>allowed.includes(p.pos))){
   const alt=brute(pool.filter(q=>q!==p),tail);
   if(alt.total+p.ppg>best.total)best={total:alt.total+p.ppg,ids:[...alt.ids,p.id]};
 }
 return best;
}
for(const slots of [['QB','RB','FLEX'],['QB','SUPER_FLEX','FLEX','REC_FLEX'],['TE','FLEX','WR']]){
 const t=team(1,pool),s=P.snapshot(t,slots),b=brute(pool,slots);
 const losses=b.ids.map(id=>b.total-brute(pool.filter(p=>p.id!==id),slots).total);
 assert.equal(s.points,b.total);
 assert.equal(s.worst,Math.max(...losses));
 assert.equal(s.loss,losses.reduce((a,b)=>a+b)/losses.length);
 assert.equal(Object.values(s.positions).reduce((a,b)=>a+b),s.points);
 const peer=P.snapshot(team(2,[player('z','QB',21),player('w','WR',18)]),slots);
 for(const row of P.needs(s,[s,peer],slots).filter(r=>r.target))
   assert.equal(row.target.gain,brute([...pool,row.target.p],slots).total-b.total);
}
const proj=V.buildProjectedPpgMapById({players:{t:{stats:{gp:2,rec:10,bonus_rec_te:10,rec_yd:110}}}},{rec:1,bonus_rec_te:.75,rec_yd:.2});
assert.equal(proj.get('t'),19.75);
assert.equal(P.snapshot(team(1,[...pool,player('t','TE',proj.get('t'))]),['FLEX']).points,19.75);
V._lineupWeeks=[1,2];
const t=team(1,[{...pool[0],avail:'10'},pool[1]]);
const s=P.snapshot(t,['QB']);
assert.equal(s.points,20.5);assert.equal(s.loss,11);assert.equal(s.usage.get('b').cover,1);
assert.equal(s.points,V.seasonLineupDetail(t.plist,['QB']).total);
V._lineupWeeks=[];
for(const n of [8,10,12,14]){
 const field=Array.from({length:n},(_,i)=>P.snapshot(team(i,[player('q'+i,'QB',20),player('b'+i,'QB',10)]),['QB']));
 const a=P.snapshot(team(1,[player('q','QB',24),player('b','QB',20)]),['QB']);
 field[1]=a;
 assert.equal(P.strategy(a,field).mode,'contend');
 a.t.record.losses=6;
 assert.equal(P.strategy(a,field).mode,'flexible');
 const weak=P.snapshot({...team(1,[player('q','QB',14)]),record:a.t.record},['QB']);
 field[1]=weak;
 assert.equal(P.strategy(weak,field).mode,'rebuild');
 weak.t.ownerId=null;
 assert.equal(P.strategy(weak,field).mode,null);
}
const snap=(id,score,age)=>P.snapshot(team(id,[player('x'+id,'RB',score,age)]),['RB']);
const old=snap(1,20,31),young=snap(2,19,22),pair=[old,young];
assert.equal(P.outlook(old,pair,['RB'],2026).trend,'declining');
assert.equal(P.outlook(young,pair,['RB'],2026).trend,'opening');
assert.equal(P.outlook(old,pair,['RB'],2026).rows[0].risk.RB,1);
old.t.plist[0].age=0;
assert.equal(P.outlook(young,pair,['RB'],2026).trend,'uncertain');
assert.equal(P.snapshot({...t,projectionSeasonMatches:false},['QB']).points,null);
assert.equal(P.snapshot(team(1,[]),['QB']).points,null);
assert.equal(P.snapshot(team(1,[pool[0],pool[0]]),['QB']).points,null);
console.log('PASS Phase 10 assignment, weekly risk, scarcity, scoring, plans and windows');
