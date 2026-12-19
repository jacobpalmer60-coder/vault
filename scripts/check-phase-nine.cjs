'use strict';
const assert=require('node:assert/strict');
const V=require('./lib-market').loadVault();
const E=require('../trade-evidence');
const P=require('../roster-plan')(V,{QB:[30],WR:[27],RB:[26],TE:[28]});
const player=(pos,ppg,id=pos+ppg)=>({pos,ppg,id,value:100,age:24,name:id});
const pool=[player('QB',20),player('QB',14),player('RB',18),player('WR',16),player('TE',12),player('RB',7)];
// Independent assignment by exhaustive enumeration, with no Vault position helper.
const flex={SUPER_FLEX:['QB','RB','WR','TE'],FLEX:['RB','WR','TE'],REC_FLEX:['WR','TE'],WRRB_FLEX:['WR','RB']};
function best(players,slots){
 if(!slots.length)return 0;
 const [slot,...rest]=slots,allowed=flex[slot]||[slot];
 return Math.max(best(players,rest),...players.filter(p=>allowed.includes(p.pos))
   .map(p=>p.ppg+best(players.filter(q=>q!==p),rest)));
}
for(const slots of [['SUPER_FLEX','QB','FLEX'],['FLEX','RB','WR'],['REC_FLEX','WRRB_FLEX','TE'],['RB','WR','FLEX']]){
 const team={plist:pool},base=best(pool,slots),cost=V.missedGameCost(team,slots);
 const snap=P.snapshot(team,slots),healthy=V.productionBreakdown(pool,slots);
 assert.equal(snap.points,base);
 assert.equal(cost.drops.size,slots.length);
 let total=0;
 for(const [id,drop] of cost.drops){
   const loss=base-best(pool.filter(p=>p.id!==id),slots);
   assert.equal(drop.drop,loss);total+=loss;
 }
 assert.equal(healthy.loss,total/slots.length);
 assert.equal(snap.loss,healthy.loss);
 assert.equal(cost.perSeason,total*V.depthMissedGames(team));
}
const wr=[player('WR',20),player('WR',10)];
const base=V.productionBreakdown(wr,['WR']);
const extra=V.productionBreakdown([...wr,player('QB',40)],['WR']);
assert.equal(base.reserve,1.2);assert.equal(V.productionChange(base,extra).total,0);
const next=V.productionBreakdown([wr[0],player('WR',14)],['WR']);
const diff=V.productionChange(base,next);
assert.equal(diff.starters,0);assert.equal(diff.cover,4);
assert.ok(Math.abs(diff.total-1.48)<1e-9);
assert.equal(diff.total,-V.productionChange(next,base).total);
assert.equal(V.productionBreakdown([{...wr[0],projected:false,ppg:0}],['WR']).partial,true);
const alternating=[{...wr[0],avail:'10'},{...wr[1],avail:'01'}];
assert.equal(V.weeklyReserves(alternating,['WR'],[1,2]).total,0);
assert.equal(V.weeklyReserves([{...wr[0],avail:'10'},wr[1]],['WR'],[1,2]).total,.6);
const team={plist:alternating};
V._lineupWeeks=[];const slots=['WR'];V.missedGameCost(team,slots);
V._lineupWeeks=[2];assert.equal(V.missedGameCost(team,slots).hardest.name,wr[1].name);
V._lineupWeeks=[];
const profile=V.strategicProfile({arch:'Powerhouse',strategySeason:2026,competitiveYears:[2027,2029],windowStart:2027,windowEnd:2029});
const noWindow=V.strategicProfile({arch:'Powerhouse',strategySeason:2026});
assert.equal(profile.future[1],noWindow.future[1]);
assert.ok(profile.future[0]>noWindow.future[0]);
assert.equal(V.windowYearsText({startYear:2026,inWindow:[true,true,false,true,false]}),'2026–2027, 2029');
const pick={type:'pick',round:1,season:2028,ktcTier:'early',value:5000};
assert.equal(V.strategicAssetPriority(profile,pick,2026).fit,V.strategicAssetPriority(noWindow,pick,2026).fit);
assert.equal(V.draftOpportunity({...pick,historicalEvidence:true},2026).partial,true);
assert.equal(V.draftOpportunity(pick,null).resourceQuality,null);
const utility=V.rosterUsefulness(profile,wr,wr,['WR'],[pick],[pick],2026,[pick],[pick]);
const ctx={rosterUtility:utility,profile,season:2026,baseline:100,remaining:1,current:100,rosterNow:0,assetFit:{credit:0},future:[2,999,2,999]};
const score=more=>V.provisionalTradeScore(0,{...ctx,...more});
const g=score({});
assert.deepEqual(Array.from(g.timelineYears),[2027,2029]);
assert.equal(g.timelineCredit,score({future:[2,-999,2,-999]}).timelineCredit);
assert.equal(g.materialCurrent,false);
assert.equal(g.score,score({current:-100}).score);
assert.equal(score({remaining:0,profile:noWindow}).materialCurrent,false);
const empty=score({profile:{...noWindow,competitiveYears:[]}});
assert.equal(empty.timelineCredit,null);assert.equal(empty.decision,'review');
assert.equal(score({profile:noWindow}).timelineBasis,'strategy-weighted production');
const historical={tx:{transaction_id:1},valuedAt:'trade',fairness:{overallPct:0},signedPctDiff:null};
for(const side of ['A','B'])assert.equal(V.historicalPriceGrade(historical,side).label,'Unavailable');
for(const row of [historical,{...historical,signedPctDiff:7,valuedAt:'today'}])
 assert.equal(E.summarize({tradeActivity:[historical.tx],allGraded:[row]}).ungraded,1);
console.log('PASS exact flex losses, weekly reserves, neutral production, window gaps, expired seasons and dated price isolation');
// Exercise the live window and path construction. Give every player a unique id.
function club(rosterId,plist,slots,picks=[]){
 const lineup=V.seasonLineupDetail(plist,slots);
 return {rosterId,ownerId:String(rosterId),strategySeason:2026,playoffTeams:2,plist,
   lineup:lineup.starters,opt:lineup.total,optByWeek:lineup.byWeek,picks,
   total:plist.reduce((s,p)=>s+p.value,0),picksValue:picks.reduce((s,p)=>s+p.value,0)};
}
const young={...player('RB',17),age:22},old={...player('RB',20),age:33,value:1500};
const rb=club(1,[young,old],['RB']);rb.opt=15;
const curve=V.contentionWindow(rb,[rb]);
assert.equal(curve.projPPG[0],15);
assert.ok(curve.projPPG[1]>=17*V.researchProductionFactor('RB',22,1,2026));
const qb=club(1,[player('QB',1)],['QB'],[pick]);
assert.ok(V.contentionWindow(qb,[qb]).projPPG[2]===1,'pooled rookie cannot replace a QB-only slot');
const budget=club(1,[],['RB'],[{season:2027,round:1,synthetic:true,value:5000}]);
assert.equal(V.contentionWindow(budget,[budget]).projPPG[1],0);
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../timeline.js'),'utf8');
const env={window:{},Vault:V};
vm.runInNewContext(source.replace('window.Timeline = { init,','window.Timeline = { workOut, init,'),env);
const T=env.window.Timeline;
const partner=club(2,[{...player('RB',25),value:1600}],['RB']);
const me=club(1,[old],['RB'],[{...pick,value:1600,original:1}]);
V.planOverride[2]='rebuild';
T.init({teams:[me,partner],league:{season:2026},slots:['RB'],remainingWeeks:[]});
const paths=T.workOut(me).paths;
assert.equal(paths.reload.changed.length,2);
assert.equal(paths.reload.changed[1][1].plist[0].id,old.id);
assert.equal(paths.push.picksRank,2);
assert.equal(paths.push.moves[0].get.ppg,25);
assert.equal(paths.push.win.rankAt(0),1);
assert.equal(partner.plist[0].ppg,25);
V.planOverride[1]='flexible';
assert.equal(T.suggestFor(me).key,'reload');
V.planOverride[1]='rebuild';
assert.equal(T.suggestFor(me).key,'rebuild');
console.log('PASS declining starter succession, legal rookie slots, two-sided paths and saved objectives');
