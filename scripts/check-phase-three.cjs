'use strict';
// Independent small-state enumeration. No web reads and no production snapshots.
const assert=require('node:assert/strict'),{loadVault}=require('./lib-market');
const V=loadVault();
const simple={playoff_teams:2,start_week:3,playoff_week_start:5,league_average_match:1};
const line=['WRRB_FLEX','REC_FLEX'];
const pool=[['WR',20],['RB',19],['TE',2],['RB',1],['WR',0]].map(([pos,ppg],id)=>({id,pos,ppg,name:'asset'+id}));
const fill=(players,slots)=>V.leagueStarterFill({players},new Map(players.map(p=>[p.name,p.ppg])),slots,1);
const value=({byPos,used})=>Object.entries(used).reduce((s,[p,n])=>s+byPos[p].slice(0,n).reduce((a,b)=>a+b,0),0);
const table=(scores,override)=>scores.map((points,i)=>({roster_id:i+1,matchup_id:1+(i>>1),points,custom_points:i===0?override:null}));
const weeks=new Map([[3,table([120,90,110,80])],[4,table([100,95,75,90])]]);
const ids=[1,2,3,4],start=Date.UTC(2026,3,1);
const after=V.observedTradeImprovement(ids,weeks,simple,2026,start,4).rows[1].after;
const tieGame=table([.3,.1,.1,.1]);
tieGame.forEach((r,i)=>{r.players=r.starters=['p'+i];r.players_points={['p'+i]:r.points}});
const deal={created:start,teamA:{rosterId:1},teamB:{rosterId:3},tx:{adds:{p0:1,p2:3},season:2026,transaction_id:'99'}};
const evidence={settings:{league_average_match:1},expectedRosters:4,season:2026,through:1,matchups:new Map([[1,tieGame]]),rosterByOwner:new Map(ids.map(i=>[String(i),i]))};
const players=Object.fromEntries(ids.map(i=>['p'+(i-1),{position:'WR'}]));
const direct=V.realizedTradeImprovement(deal,evidence,[],players,['WR']);
const joint=V.managerTradePortfolio([{...deal,realizedImprovement:direct}],new Map([[2026,evidence]]),new Map([[2026,['WR']]]),players).get('1');
const checks={
 crossing:[value(fill(pool,line)),39],
 empty:[V.computeReplacementLevels({players:[]},new Map(),['QB'],2).QB,null],
 exhausted:[V.computeReplacementLevels({players:[pool[0]]},new Map([['asset0',20]]),['WR'],1).WR,null],
 games:[after.games,4],weeks:[after.weeks,2],ppg:[after.ppg,110],winRate:[after.winRate,1],
 lineupStart:[V.lineupWeeks({settings:simple},[{settings:{wins:1,losses:1}}])[0],4],
 manual:[V.historicalStandings(ids,new Map([[3,table([120,90,110,80],0)]]),3,simple).get('1').wins,0],
 jointTie:[joint.weekly[0].without.head,.5],jointMedian:[joint.weekly[0].without.median,.5],
 invalidGameCount:[V.gameLedgerSummary([{actual:null,without:1}]).games,0]
};
for(const [k,[got,want]] of Object.entries(checks)){
 console.log(k,got,'expected',want);
 if(got!==want)process.exitCode=1;
}

const read=file=>require('fs').readFileSync(require('path').join(__dirname,'..',file),'utf8');
const sr=read('season-report.js'),race=read('playoffs.html');
const {bestLineup,eligOf,scheduleMoments}=Function(sr.slice(sr.indexOf('const IDP_GROUP'),sr.indexOf('/* ---------- Which season'))+'; return {bestLineup,eligOf,scheduleMoments}')();
const {lockNeed,byeCount}=Function(race.slice(race.indexOf('function lockNeed'),race.indexOf('function weekPossibilities'))+'; return {lockNeed,byeCount}')();
assert.equal(byeCount(6,6),2);
assert.equal(lockNeed({w:7,pf:950},{w:6,pf:900},1).onPoints,1);
assert.equal(lockNeed({w:7,pf:950,pa:820},{w:7,pf:950,pa:810},0).onPoints,0);
assert.deepEqual(scheduleMoments(2,[1,2,2,3]),{p:.5,variance:.125});
assert.deepEqual(scheduleMoments(0,[0,0]),{p:.5,variance:0});
assert.equal(bestLineup([{id:1,elig:eligOf('DE'),v:20},{id:2,elig:eligOf('DT'),v:15}],['DL','DE']).total,35);
const options={FLEX:['RB','WR','TE'],SUPER_FLEX:['RB','WR','TE','QB'],WRRB_FLEX:['WR','RB'],REC_FLEX:['WR','TE']};
function brute(ps,[slot,...rest]){
 if(!slot)return 0;
 return Math.max(brute(ps,rest),...ps.filter(p=>(options[slot]||[slot]).includes(p.pos))
 .map(p=>p.ppg+brute(ps.filter(x=>x!==p),rest)));
}
let r=7799;
const random=n=>((r=Math.imul(1664525,r)+1013904223>>>0)%n);
const positions=['QB','WR','RB','TE'],slotNames=positions.concat(Object.keys(options));
for(let i=0;i<300;i++){
 const ps=Array.from({length:7},(_,id)=>({name:'player'+id,id,pos:positions[random(97)%4],ppg:random(29)+1}));
 const slots=Array.from({length:1+random(4)},()=>slotNames[random(101)%8]);
 const optimum=brute(ps,slots);
 assert.equal(V.optimalLineup(ps,slots),optimum);
 assert.equal(bestLineup(ps.map(p=>({id:p.id,elig:eligOf(p.pos),v:p.ppg})),slots).total,optimum);
 assert.equal(value(fill(ps,slots)),optimum,JSON.stringify({ps,slots}));
 const pieces=ps.map(p=>({type:'player',value:p.ppg*300}));
 const a=pieces.slice(0,3),b=pieces.slice(3);
 const f=V.marketSideValues(a,b,{market:false}),g=V.marketSideValues([...b].reverse(),[...a].reverse(),{market:false});
 assert(Math.abs(f.valueA-g.valueB)<1e-6&&Math.abs(f.valueB-g.valueA)<1e-6);
 assert.equal(f.rawA,a.reduce((s,p)=>s+p.value,0));
}
for(let n=1;n<=48;n++){
 const {round,tier}=V.ktcPickSlot(n);
 assert.equal(round,1+Math.floor((n-1)/12));
 assert.equal(tier,['early','mid','late'][Math.floor((n-1)/4)%3]);
}
const projections=V.buildProjectedPpgMapById({players:{t:{stats:{gp:2,rec:7,rec_yd:95,rec_td:1}},x:{stats:{gp:0}}}},{rec:1.5,rec_yd:.1,rec_td:6});
assert.equal(projections.get('t'),13);
assert(!projections.has('x'));
const teams=ids.map(rosterId=>({rosterId,opt:140-rosterId*10,record:{wins:0,losses:0,ties:0,fpts:0}}));
const league={settings:simple,status:'in_season',total_rosters:4},wk={week:3,pairs:[[1,2],[3,4]]};
const sim=(s=league,weeks=[wk],opts={sigmaPct:0,trials:3})=>V.simulateSeason(teams,s,weeks,opts);
assert.throws(()=>sim(league,[wk],{trials:0}));
assert.throws(()=>sim(league,[wk,wk]));
assert.throws(()=>sim(league,[{...wk,pairs:[[1,2],[1,4]]}]));
assert.equal(sim({settings:{...simple,playoff_custom_seeding:1}}).get(1).playoffPct,null);
assert.equal(sim().get(1).projWins,2);
assert.equal(sim().get(1).championshipPct,100);
(async()=>{
 for(const second of [[],[...weeks.get(4).slice(0,2)],table([1,2,3,4]).map(x=>({...x,roster_id:1}))]){
  const mock=loadVault(async url=>({ok:true,status:200,text:async()=>JSON.stringify(url.endsWith('/3')?weeks.get(3):second)}));
  await assert.rejects(mock.fetchRemainingSchedule('1',league,2),/schedule/i);
 }
 await assert.rejects(V.fetchRemainingSchedule('1',league,2),/schedule/i);
 const pre=await V.fetchRemainingSchedule('1',{...league,status:'pre_draft'},2);
 assert.equal(pre.length,2);assert(pre.every(x=>x.guessed&&x.pairs.length===2));
 const mock=loadVault(async url=>({ok:true,status:200,text:async()=>JSON.stringify(weeks.get(+url.split('/').pop()))}));
 assert.equal((await mock.fetchRemainingSchedule('1',league,2)).length,2);
 console.log('PASS reference lineups, packages, projections, picks, race, decisions and schedule failures');
})().catch(e=>{console.error(e);process.exitCode=1});
assert.throws(()=>sim(league,[{week:3,pairs:[[1,2]]}]),/Incomplete/);
assert.equal(V.playoffRace(teams,{settings:{...simple,playoff_custom_seeding:1}}).get('1'),null);
assert.equal(V.adjustedValue(5500),5500);
const graded=read('trade_grades.html'),fragment=graded.slice(graded.indexOf('function seasonHtml(')).split('\n}')[0]+'\n}';
const html=Function('seasonEffect',fragment+'; return seasonHtml({})')(()=>[{ppw:0,now:{playoffPct:null},without:{}}]);
assert.match(html,/unavailable/);
for(const n of [1,2,6,7,13]){
 const out=V.allocateTradeMarginals(n,k=>({head:k?0:1,median:k===(1<<n)-1?0:1,points:10-k.toString(2).split('1').length+1}));
 for(const row of out.alloc){
  assert(Math.abs(row.points-1)<1e-9&&Math.abs(row.head-1/n)<1e-9&&Math.abs(row.median-1/n)<1e-9);
 }
}
(async()=>{
 const calls=[],v=loadVault();
 v.sleeperJson=async u=>{calls.push(u);return []};v.fetchSleeperPlayers=async()=>({});
 v.isDynastyLeague=()=>true;
 const snap={league:{league_id:'1'},rosters:[],users:[]};
 const a=await v.fetchSleeperCore('1',snap);
 assert.equal(a.rosters,snap.rosters);
 assert.deepEqual(calls.map(u=>u.split('/').pop()),['traded_picks','drafts']);
 await assert.rejects(v.fetchSleeperCore('2',snap),/Mismatched/);
})().catch(e=>{console.error(e);process.exitCode=1});

for(const [x,label] of [[13.999,'Fair'],[14,'Lopsided'],[40.999,'Lopsided'],[41,'Unfair']])assert.equal(V.fairnessBucket(x,0,0),label);
assert(Math.abs(V.ownTradeRead(80,1,-1)-(42+.15*(6.17-10.47)))<1e-9);
const pricer=V.buildHistoricalPricer([{date:'2025-01-01',players:{aa:{sf:7000,sf_tep:8500}}},{date:'2025-01-02',players:{bb:{sf:9999}}}],[],true,.5);
const asOf=pricer.referenceMax(Date.parse('2025-01-02T12:00Z'));
assert.equal(asOf,8500);
assert.equal(pricer.referenceMax(Date.parse('2024-12-30')),null);
const marks=arr=>arr.map(value=>({value,type:'player'}));
const historical=max=>V.marketSideValues(marks([2408,4174]),marks([3557,2453,3200]),{market:false,referenceMax:max}).valueA;
const saved=V._globalMaxValue;
V._globalMaxValue=8500;
const old=historical();
V._globalMaxValue=9999;
assert.notEqual(historical(),old);
assert.equal(historical(asOf),old);
V._globalMaxValue=saved;

// Calculator ledger quotes from A's payment perspective. Coach quotes
// from A's receiving perspective. Their signs must be opposite, including
// for a preview with market premiums. Missing prices cannot be recommended.
const policy=require('../trade-policy');
const coach=read('coach.js');
const {coachTvPct,coachPriceFair}=Function('Vault','VAULT_CONFIG',coach.slice(coach.indexOf('const coachKtcPct ='),coach.indexOf('// Not asking for the other'))+';return {coachTvPct,coachPriceFair}')(V,{LOPSIDED_PCT:41,FAIR_PCT:14});
for(const [left,right] of [[[5000],[5000]],[[8000],[5300,2700]],[[3100,1000],[2700,1300]],[[2100,2000,1000],[3600]]]){
 const assets=(x,prefix)=>x.map((value,i)=>({id:prefix+i,name:prefix+i,value,type:'player',pos:'WR'}));
 const a=assets(left,'a'),b=assets(right,'b');
 for(const premium of [0,5]){
  V._gradeMarket=new Map([[V.gradeKey(a[0]),premium]]);
  const z=policy.priceAudit(V,a,b);
  const baseA=left.reduce((a,b)=>a+b)+left[0]*premium/100,baseB=right.reduce((a,b)=>a+b);
  assert(Math.abs(z.additive.signedPct-200*(baseA-baseB)/(baseA+baseB))<1e-6);
  assert(Math.abs(z.package.signedPct+coachTvPct(a,b))<1e-6);
  assert(Math.abs(z.package.signedPct+policy.priceAudit(V,b,a).package.signedPct)<1e-6);
 }
}
V._gradeMarket=null;
assert.equal(coachPriceFair(marks([0]),marks([0]),'shop'),false);
