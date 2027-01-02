'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),api=require('../trade-outcomes.js');
const g=(year,week,actual,without,kind='head-to-head',phase='regular')=>({year,week,actual,without,kind,phase});
const games=[g(2025,3,1,0),g(2025,3,1,.5,'median'),g(2025,4,0,1),g(2025,4,0,1),g(2026,1,1,0),g(2026,1,1,0,'median')];
assert.equal(api.summarize(games).games,5);assert.equal(api.summarize(games).net,2.5);
assert.deepEqual(api.weeklySeries(games).map(w=>w.cumulative),[1.5,.5,2]);
assert.equal(api.summarize([g(2025,3,1,0),g(2025,3,0,1)]),null);
assert.equal(api.summarize([g(2025,3,null,1)]),null);
const weekly=(year,week,head,without,median=1,medWithout=0)=>({year,week,hasMedian:true,with:{head,median},without:{head:without,median:medWithout}});
const regular={weekly:[weekly(2026,4,1,0),weekly(2026,5,0,1),weekly(2025,13,1,1)],byTrade:{'101':{weeks:2,head:.5,median:.5},'102':{weeks:1,head:0,median:1}}},
playoffs={weekly:[{...weekly(2026,16,1,0),championship:true}],byTrade:{'102':{weeks:1,head:1,titleWeeks:1,titleHead:1}}};
assert.equal(api.summarize(api.portfolioGames(regular,playoffs)).games,7);assert.equal(api.summarize(api.portfolioGames(regular,playoffs)).titleNet,1);
const player=(id,name,value)=>({id,type:'player',name,value});
const t=(id,year,at,owner='9')=>({tx:{transaction_id:id,season:String(year),created:at,roster_ids:[owner,'2']},created:at,teamA:{rosterId:owner,teamName:'Skat <Pack>'},teamB:{rosterId:'2',teamName:'Salt Factory'},valuedAt:'trade',fairness:{overallPct:5},toA:[player('1','Rice',500)],toB:[player('2','Charbonnet',600)],gameLedger:{A:{weekly:[g(year,4,1,0)]}},marketReturn:{A:{edgeNow:-300,swing:-200},B:{edgeNow:300,swing:200}},allocatedOutcome:{A:{regular:{weeks:1,head:.5,median:0}}},assetLineage:{A:{connection:{prior:[],links:[],mixed:[]}}}});
const a=t('101',2025,10),b=t('102',2026,20),c=t('103',2026,30),foreign=t('104',2026,40,'8');
a.assetLineage.A.connection.links=[{id:'102:9',kind:'trade'}];b.assetLineage.A.connection.prior=[{id:'101:9',kind:'trade'}];b.assetLineage.A.connection.links=[{id:'103:9',kind:'trade'},{id:'104:8',kind:'trade'}];b.assetLineage.A.connection.mixed=[{id:'103:9'}];c.anyMissingValue=true;
const h=api.managerHistory([a,b,c,foreign,a],[a.tx,b.tx,c.tx,foreign.tx,{transaction_id:'105',season:'2026',created:50,roster_ids:['9','3']},{transaction_id:'106',season:'2026',created:60,roster_ids:['9'],_ownerAttributionUncertain:true}],9,regular,playoffs);
assert.equal(h.rows.length,4);assert.deepEqual(h.seasons.map(x=>x.year),[2026,2025]);assert.equal(h.chains.length,1);assert.equal(h.chains[0].rows.length,3);assert.equal(h.chains[0].edges.length,2);assert.equal(h.chains[0].share,3);assert.equal(h.chains[0].covered,2);assert(h.chains[0].edges.some(e=>e.mixed));assert.equal(h.rows.find(r=>r.id==='103').result.initial,null);
const h2=api.managerHistory([a,b,c,foreign],[a.tx,b.tx,c.tx,foreign.tx],'8',null,null);assert.equal(h2.rows.length,1);assert.equal(h2.chains.length,0);
const x=api.sideResult(a,'A');assert.equal(x.initial,-100);assert.equal(x.direct.net,1);assert.equal(x.share.total,.5);assert.equal(x.swing,-200);
assert.equal(api.sideResult({...a,tx:{...a.tx,_ownerAttributionUncertain:true}},'A').direct,null);
a.marketTiming={A:[{id:'1',base:{value:500,date:'2026-12-05'},prior30:-10,priorDate:'2026-11-05',horizons:[{days:7,mature:true,value:{value:600,date:'2026-12-12'}},{days:30,mature:true,value:null},{days:90,mature:false}]}],B:[{id:'2',base:{value:600,date:'2026-12-05'},prior30:10,priorDate:'2026-11-05',horizons:[{days:7,mature:true,value:{value:500,date:'2026-12-12'}},{days:30,mature:true,value:{value:500,date:'2027-01-04'}},{days:90,mature:false}]}]};
const ti=api.tradeTiming(a);assert(Math.abs(ti.momentum[0]+10)<1e-9);assert(ti.horizons[0].swing>0);assert.equal(ti.horizons[1].swing,null);assert.equal(ti.horizons[2].mature,false);
const undated=api.tradeTiming({...a,marketTiming:{A:[{id:'1',base:{value:500},prior30:-10,horizons:[{days:7,mature:true,value:{value:600}}]}],B:[{id:'2',base:{value:600},prior30:10,horizons:[{days:7,mature:true,value:{value:500}}]}]}});
assert.equal(undated.initial,null);assert.equal(undated.momentum,null);assert.deepEqual(undated.horizons,[{days:7,mature:true,swing:null}]);
assert.equal(api.tradeTiming({...a,toA:[{type:'pick'}]}),null);
const html=api.comparisonHtml(a);assert(html.includes('Skat &lt;Pack&gt;'));assert(html.includes('Actual covered record'));assert(html.includes('Pending'));assert(html.includes('gave up market value'));
assert(html.includes('Historical player-only research'));assert(html.includes('does not include mixed player-and-pick packages'));assert(html.includes('Research receipt (player-only)'));
const mgr=api.managerHtml(h,{gradeHref:id=>'grade#'+id,activityHref:id=>'activity?q='+id});assert(mgr.includes('2026 · 3 recorded trades'));assert(mgr.includes('grade#101'));assert(mgr.includes('activity?q=105'));assert(mgr.includes('mixed proceeds'));assert(mgr.includes('Running net'));
for(const p of ['trade_grades.html','managers.html']){
 const html=fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new Function(m[1]);
 assert(html.includes('trade-outcomes.js?v='));
}
console.log('PASS universal outcomes: weekly records, ties/median, season resets, playoffs, duplicate/conflicting evidence, unknowns, connected chains, timing, both pages parse.');

const audit = require('../manager-audit.js');
const report = audit({
  teams:[a.teamA], allGraded:[a,b,c,foreign,a],
  tradeActivity:[a.tx,b.tx,c.tx,foreign.tx,{transaction_id:'106',roster_ids:[9],_ownerAttributionUncertain:true}],
  managerPortfolio:new Map([['9',regular]]), managerPlayoffPortfolio:new Map([['9',playoffs]]),
  weekErrors:[{season:2026,weeks:[6]}]
},9,api);
assert.match(report,/Franchise trades: 3/);
assert.match(report,/102 → 103 \(mixed\)/);
assert.match(report,/106 \| uncertain ownership/);
assert.match(report,/Missing transaction weeks 2026: 6/);
assert.match(report,/Playoffs \| 16/);
assert.doesNotMatch(report,/\| 104\b|NaN|undefined/);
console.log('PASS manager audit export across seasons, partial evidence and mixed chains');

// The price signal must not depend on subsequent moves or later prices.
const V=require('./lib-market').loadVault();
const {strategicSide}=audit;
const day=86400000,at=Date.UTC(2025,9,8);
const snaps=Array.from({length:91},(_,i)=>({date:new Date(at+(i-90)*day).toISOString().slice(0,10),players:{rice:{sf:1000-i},charbonnet:{sf:1000+i}}}));
const sample={...a,created:at};
const timingAt=()=>{
 const read=V.tradeTimingIndex(snaps,[a],true,0,at+10*day);
 return {A:[read('Rice',at)],B:[read('Charbonnet',at)]};
};
const direction=()=>strategicSide({...sample,marketTiming:timingAt()},'A').timing;
const original=direction();
assert.deepEqual(original.map(x=>x.signal),['lower quarter','upper quarter']);
snaps.at(-1).players={rice:{sf:20000},charbonnet:{sf:1}}; // end of completion day is still in the future
assert.deepEqual(direction(),original);
assert.equal(strategicSide({...a,tx:{...a.tx,_ownerAttributionUncertain:true}},'A'),null);
const pick={asset:'pick:2025-2-1',status:'drafted',children:[{asset:'player:1',acquiredAt:Date.UTC(2025,5,1),
  status:'traded',production:{usage:[{season:2025,week:1,started:false,points:0}]},
  children:[{asset:'player:2',production:{usage:[]}}]}]};
const drafted={...a,assetLineage:{A:{roots:[pick]}}};
const books=new Map([[2025,{season:2025,keys:['gp'],players:{1:{w:{1:['A','B',0,1]}}}}]]);
const ev={season:2025,through:3,matchups:new Map([[1,[{players_points:{1:0}}]],[2,[{players_points:{1:5}},{players_points:{1:7}}]]])};
drafted.strategicUsage={A:V.strategicUsage(drafted,'A',books,ev)};
const players=strategicSide(drafted,'A').players;
assert.equal(players.length,1);
assert.equal(players[0].played,1);
assert.equal(players[0].starts,0);
assert.equal(players[0].followScored,1);
assert.equal(players[0].followUnknown,2);
assert.equal(players[0].followPoints,0);
const teams=Array.from({length:10},(_,i)=>({rosterId:String(i+1),opt:120,record:{wins:4,losses:2,ties:0,fpts:360}}));
const schedule=[{week:4,pairs:[['1','2'],['3','4'],['5','6'],['7','8'],['9','10']]}];
const input={teams,schedule,settings:{playoff_teams:6,league_average_match:1},participants:['1','2'],deltas:[0,0],weeks:3};
const sim=V.strategicOdds(input,200);
for(const k of ['playoffs','bye','title'])assert.equal(sim.A[k][0],sim.A[k][1]);
for(const spots of [4,6,8]){
 const all=[...V.simulateSeason(teams,{settings:{playoff_teams:spots}},schedule,{seed:8,trials:200,rawResearch:true}).values()];
 for(const [key,n] of [['playoffPct',spots],['byePct',spots===6?2:0],['championshipPct',1]]){
   assert.ok(Math.abs(all.reduce((n,t)=>n+t[key],0)-100*n)<1e-6);
 }
}
const census=require('./strategic-replay.cjs');
const fixture=(league,year)=>{const tx={...a.tx,seasonLeagueId:league,season:year};return {tradeActivity:[tx],allGraded:[{...a,tx,historicalStrategy:{A:{mode:'rebuild'},B:{mode:'contend'}}}]};};
const study=census([fixture('x',2024),fixture('x',2024),fixture('y',2025)]);
assert.equal(study.coverage.sides,4);
assert.equal(study.coverage.duplicates,1);
assert.equal(study.groups['2024/rebuild'].sides,1);
assert.equal(study.groups['2025/contend'].sides,1);
console.log('PASS timing cutoff, drafted player windows, partial observations, bracket totals and multileague replay');
const prior=Object.fromEntries(teams.map(t=>[t.rosterId,[[4,120],[5,120],[6,120],[7,120]]]));
const injuryScenario={...input,availability:{date:'2025-10-01',before:prior,playoffWeeks:[5,6,7],
  delta:[[[4,300],[5,300],[6,300],[7,300]],[[4,0],[5,0],[6,0],[7,0]]]}};
const injured=V.strategicOdds(injuryScenario,200);
assert.equal(injured.A.injuryDate,'2025-10-01');
assert.ok(injured.A.title[1]>injured.A.title[0]);
assert.equal(V.strategicOdds(null),null);

// A record tie uses points for and then points against. A tie in a
// matchup is half a win and weekly PF is counted only once.
const six={playoff_teams:6,playoff_week_start:15,playoff_round_type:0,playoff_seed_type:1};
const finalTeams=[[4,6,0,200],[5,5,0,201],[4,4,2,210],[6,4,0,190],[3,7,0,212],[2,8,0,220],[1,9,0,285],[0,10,0,240]]
  .map(([wins,losses,ties,fpts],i)=>({rosterId:i+1,opt:100,record:{wins,losses,ties,fpts,division:i<4?1:2}}));
const replay=settings=>V.simulateSeason(finalTeams,{settings},[],{rawResearch:true,trials:20,seed:19});
assert.equal(replay(six).get(3).byePct,100);
assert.equal(replay(six).get(2).byePct,0);
assert.equal(replay({...six,divisions:2}).get(5).byePct,100);
assert.equal(replay({...six,playoff_teams:0}).get(3).championshipPct,null);
assert.equal(replay({...six,playoff_seed_type:7}).get(3).championshipPct,null);
assert.equal(replay({...six,playoff_byes:1}).get(3).byePct,null);
assert.equal(V.strategicOdds({...input,schedule:[{week:4,pairs:[['1','1']]}]}),null);
const prevWeeks=new Map([[2,[100,100,80,120].map((points,i)=>({points,roster_id:i+1,matchup_id:1+Math.floor(i/2)}))]]);
const records=V.historicalStandings([1,2,3,4],prevWeeks,2,{...six,start_week:2,playoff_teams:2,league_average_match:1});
assert.equal(records.get('1').ties,2);assert.equal(records.get('1').points,100);assert.equal(records.get('1').against,100);
assert.equal(records.get('1').completed,1);
assert.equal(records.get('4').wins,2);
assert.equal(records.get('3').losses,2);
assert.ok(V.standingsOrder({wins:3,ties:0,losses:3,points:50,against:80},{wins:2,ties:2,losses:2,points:50,against:70})<0);

// Seed 6 upsets seed 3. In the next round seed 1 faces 6 only if reseeded.
const bracket=(settings,values)=>{
 const seeds=Array.from({length:settings.playoff_teams},(_,i)=>i+1);
 const byWeek=new Map(values.map((week,i)=>[settings.playoff_week_start+i,new Map(week.map((v,j)=>[j+1,v]))]));
 return V.simulateBracket(seeds,new Map(),0,()=>0,V.postseasonRules(settings,10),byWeek);
};
const bracketValues=[[0,0,5,12,9,11],[11,9,0,10,0,12],[20,0,0,18,0,10]];
assert.equal(bracket(six,bracketValues),4);
assert.equal(bracket({...six,playoff_seed_type:0},bracketValues),1);
assert.equal(bracket({...six,playoff_teams:2,playoff_round_type:1},[[120,100],[80,130]]),2);
assert.equal(bracket({...six,playoff_teams:2,playoff_round_type:1},[[120,100],[80,100]]),1);
assert.equal(bracket({...six,playoff_week_start:13,playoff_teams:4,playoff_round_type:2},
 [[120,90,80,100],[60,110,90,110],[0,100,0,90],[0,100,0,150]]),4);
assert.equal(V.postseasonRules({...six,playoff_round_type:2},10),null);
assert.equal(V.postseasonRules({...six,playoff_teams:5},10).byes,3);

// A whole slot permutation is a hypothesis only. One inconsistent
// round or an unverified transaction week prevents the inference.
const draftTime=Date.UTC(2025,4,5),draft=new Map(),pickRows=[1,2].map(roster_id=>({roster_id,players:[]}));
for(const origin of [1,2])for(const round of [1,2,3]){
 const pid=origin+'p'+round;
 draft.set('2025-'+round+'-'+origin,{pid,recipient:origin,name:pid,at:draftTime});
 pickRows[2-origin].players.push(pid);
}
const source={ownershipEvidence:{season:2025,through:1,expectedRosters:2,matchups:new Map([[1,pickRows]]),rosterByOwner:new Map([['1',1],['2',2]])},lineageEvents:[]};
const slotMap=()=>V.draftAlternatives(draft,source,[],Number);
assert.equal(slotMap().get('2025-1-1').name,'2p1');
const gap=V.draftCustody(draft.get('2025-1-1'),source.ownershipEvidence,[]);
assert.equal(gap.observed,2);
const draftEvent={kind:'draft',at:draftTime,owner:1,id:'draft1',sent:['pick:2025-1-1'],received:['player:1p1'],custodyGap:gap};
const lineage=V.traceTradeAssets([draftEvent],1,draftEvent.sent,draftTime-1);
assert.equal(lineage.roots[0].children[0].status,'custody-gap');
assert.equal(V.connectedTradeReturn([draftEvent],{id:'t'},draftEvent.sent,draftTime-1,new Map([['player:1p1',45]])).total,null);
source.ownershipEvidence.missingWeeks=[2];assert.equal(slotMap().size,0);
source.ownershipEvidence.missingWeeks=[];pickRows[0].players.push('1p1');assert.equal(slotMap().size,0);
assert.equal((html.match(/data-measure=/g)||[]).length,5);
assert.equal((html.match(/data-measure="[^"]+" open>/g)||[]).length,1);
assert.match(html,/data-measure="Competition" open>/);
for(const key of ['Price','Timing','Production','Legacy'])assert.ok(html.includes('data-measure="'+key+'"><summary'));
assert.match(mgr,/data-effect-id="101"/);
assert.doesNotMatch(html,/unfavorable|favorable|undefined|NaN/i);
// Waller-for-a-2027-fourth: unavailable allocation is named, not painted as zero.
const wallerLike={...a,tx:{...a.tx,transaction_id:'waller'},toA:[player('w','Darren Waller',2205)],toB:[{id:'pick',type:'pick',name:'2027 4th',value:1845}],allocatedOutcome:{},gameLedger:{A:{games:1,weekly:[g(2026,14,0,0)]},B:{games:0,weekly:[]}},marketReturn:{},competitiveContext:null};
const wallerA=api.sideResult(wallerLike,'A'),wallerB=api.sideResult(wallerLike,'B');
assert.equal(wallerA.share.total,null);assert.equal(wallerA.direct.net,0);assert.equal(wallerB.share.total,null);assert.equal(wallerB.direct,null);
const wallerHtml=api.effectivenessHtml(wallerLike,'A'),wallerCmp=api.comparisonHtml(wallerLike);
assert(wallerHtml.includes('Allocated wins unavailable'),'unavailable allocation uses the exact label');
assert(wallerHtml.includes('Estimated wins changed by this trade · est. (Vault replays the lineup without this one trade; other trades held fixed)'));
assert(wallerHtml.includes('Estimated zero'),'direct reversal zero stays separate from unavailable allocation');
assert(wallerCmp.includes('Allocated wins unavailable'));
assert(!/undefined|NaN|Infinity/.test(wallerHtml+wallerCmp));
// Rounded nonzero allocation keeps its stored value and is not shown as exact zero.
const roundedLike={...a,allocatedOutcome:{A:{regular:{weeks:3,head:0.0384615,median:0,weekly:[]}}},gameLedger:{A:{games:3,weekly:[]}}};
const roundedA=api.sideResult(roundedLike,'A');
assert(Math.abs(roundedA.share.total-0.0384615)<1e-12,'underlying rounded nonzero allocation is unchanged');
const roundedHtml=api.effectivenessHtml(roundedLike,'A');
assert(roundedHtml.includes('+0.04'),'nonzero allocation displays its real value at two decimals');
assert(roundedHtml.includes('≈+0.0 allocated wins'),'one-decimal summary marks a nonzero value that rounds to zero');
assert(!/undefined|NaN|Infinity/.test(roundedHtml));
const tinyLike={...a,allocatedOutcome:{A:{regular:{weeks:3,head:0.0038,median:0,weekly:[]}}},gameLedger:{A:{games:3,weekly:[]}}};
const tinyHtml=api.effectivenessHtml(tinyLike,'A');
assert(tinyHtml.includes('≈+0.00'),'tiny nonzero allocation keeps the approximation mark');
assert(tinyHtml.includes('Rounded nonzero'),'rounded-nonzero note is preserved');
assert(!/undefined|NaN|Infinity/.test(tinyHtml));
console.log('PASS precise win labels: unavailable allocation, separate direct reversal and rounded nonzero');
assert.match(api.changedResults([{...games[0],opponent:8,scoreActual:100,scoreWithout:95,targetActual:97,targetWithout:98}]),/roster 8.*W 100.00 vs 97.00 → L 95.00 vs 98.00/);
console.log('PASS ties, divisions, playoffs, reseeding, two-week finals, draft conflicts and five measures');
const entries=Array.from({length:8},(_,i)=>({roster_id:i+1,matchup_id:1+Math.floor(i/2),points:120-i}));
const proof={season:2025,through:1,playoffThrough:1,settings:{...six,playoff_week_start:2},
 expectedRosters:8,matchups:new Map([[1,entries]]),rosterByOwner:new Map([['9',1],['2',6]]),
 bracket:[{r:1,t1:3,t2:6},{r:1,t1:4,t2:5},{r:2,t1:1},{r:2,t1:2}]};
assert.equal(V.tradeSeasonContext(a,proof).A.bracket,'First-round bye');
assert.equal(V.tradeSeasonContext(a,proof).B.bracket,'First round');
assert.equal(V.tradeSeasonContext(a,{...proof,bracket:proof.bracket.slice(1)}).A.bracket,null);
const twoLeg={...proof,playoffThrough:3,settings:{...proof.settings,playoff_teams:2,playoff_round_type:1},
 bracket:[{r:1,p:1,t1:1,t2:6,w:1,l:6}],matchups:new Map(proof.matchups)};
twoLeg.matchups.set(2,[{roster_id:1,matchup_id:1,points:120},{roster_id:6,matchup_id:1,points:80}]);
twoLeg.matchups.set(3,[{roster_id:1,matchup_id:1,points:90},{roster_id:6,matchup_id:1,points:105}]);
assert.equal(V.tradeSeasonContext(a,twoLeg).A.title,'champion');
twoLeg.matchups.delete(2);
assert.equal(V.tradeSeasonContext(a,twoLeg).A.title,null);
assert.equal(V.strategicOdds({...input,settings:{...input.settings,playoff_seed_type:77}}),null);
assert.doesNotMatch(report,/favorable/i);
console.log('PASS recorded byes, incomplete brackets, multi-week title validation and neutral timing');

// Repeated days, disputed quotes and collisions cannot support a timing signal.
const fewDays=[snaps[1],...Array(50).fill(snaps[89])];
const clock=(series,grades=[a])=>V.tradeTimingIndex(series,grades,true,0,at+10*day)('Rice',at);
assert.equal(clock(fewDays).range,null);
const disputed={date:snaps[89].date,players:{rice:{sf:5}}};
assert.equal(clock([...fewDays,disputed]).base,null);
assert.equal(clock([disputed,...fewDays]).base,null);
const collisionGrades=[{toA:[{type:'player',id:'1',name:'Rice'}],toB:[{type:'player',id:'2',name:'Rice'}]}];
assert.equal(clock(snaps,collisionGrades).base,null);
assert.equal(clock([snaps[89]]).horizons[0].value,null);
console.log('PASS distinct timing days, identity and price conflicts, genuine post-trade marks');

// Vault 4.2: weekly joint-allocation detail keeps observed lineup, counterfactual and marginal share separate.
const weeklyRows = [
  { year: 2026, week: 1, phase: 'regular', method: 'exact', jointTrades: 1, championship: false, hasMedian: true, head: 0.5, median: 0, totalWins: 0.5, points: 12.5, jointDelta: { head: 0.5, median: 0, points: 12.5 }, with: { head: 1, median: 1, points: 120 }, without: { head: 0, median: 1, points: 108 } },
  { year: 2026, week: 2, phase: 'regular', method: 'approx', jointTrades: 2, championship: false, hasMedian: true, head: -0.25, median: 0, totalWins: -0.25, points: -4, jointDelta: { head: -0.5, median: 0, points: -8 }, with: { head: 0, median: 0, points: 100 }, without: { head: 1, median: 0, points: 104 } },
  { year: 2026, week: 15, phase: 'playoff', method: 'exact', jointTrades: 1, championship: true, hasMedian: false, head: 1, median: 0, totalWins: 1, points: 5, jointDelta: { head: 1, points: 5 }, with: { head: 1, points: 130 }, without: { head: 0, points: 125 } }
];
const weeklyHtml = api.allocatedWeeklyHtml({ allocatedWeekly: weeklyRows });
for (const label of ['Joint portfolio allocation = +1.3 win equivalents across 3 covered week(s) (2 exact · 1 approximate balanced-order split)', 'Counterfactual estimate only, not a causal fact', 'data-allocated-week="1"', 'W1', 'changed result', 'joint 1 trade', 'lineup 120.00 → 108.00 (+12.00 pts)', 'H2H W → L', 'median W → W', 'this trade share +0.50 wins (H2H +0.50 + median 0.00), +12.50 pts', 'W2', 'joint 2 trades', 'lineup 100.00 → 104.00 (-4.00 pts)', 'H2H L → W', 'median L → L', 'this trade share -0.25 wins (H2H -0.25 + median 0.00), -4.00 pts', 'approximate split', 'W15 · title', 'H2H W → L']) assert.ok(weeklyHtml.includes(label), 'weekly allocation HTML has ' + label);
assert.doesNotMatch(weeklyHtml, /undefined|NaN/);
assert.ok(api.allocatedWeeklyHtml({ allocatedWeekly: [] }).includes('Estimated wins changed by this trade above is separate and is not added to joint credit'));
const sideWithWeekly = api.sideResult({ tx: { _ownerAttributionUncertain: false }, allocatedOutcome: { A: { regular: { weeks: 2, head: 0.25, median: 0, approxWeeks: 1, weekly: weeklyRows.slice(0, 2) }, playoff: { weeks: 1, head: 1, titleWeeks: 1, titleHead: 1, weekly: weeklyRows.slice(2) } } } }, 'A');
assert.equal(sideWithWeekly.allocatedWeekly.length, 3);
assert.equal(sideWithWeekly.allocatedWeekly[0].phase, 'regular');
assert.equal(sideWithWeekly.allocatedWeekly[2].phase, 'playoff');
assert.equal(sideWithWeekly.allocatedWeekly[2].championship, true);
assert.ok(api.sideResult({ tx: { _ownerAttributionUncertain: true }, allocatedOutcome: { A: { regular: { weeks: 2, head: 1, median: 0, weekly: weeklyRows } } } }, 'A').allocatedWeekly.length === 0, 'uncertain attribution hides joint allocations');
console.log('PASS weekly joint-allocation rows separate actual lineup, without-covered-trades and marginal trade share');

// Playoff-bye coverage regression (independent worked example): a first-round
// playoff bye has no game, so its lineup must not be counted as a covered week.
// Team A acquired New Back (RB) before Week 15. In the bye week New Back would
// have started for 20 instead of Old Back's 5 (+15 lineup points), but no game
// was played. Week 16 is a real 50–80 loss either way (+5 lineup points, 0 wins).
const byeDb={
  qb1:{position:'QB',first_name:'Q',last_name:'One'},rbOld:{position:'RB',first_name:'Old',last_name:'Back'},wr1:{position:'WR',first_name:'W',last_name:'One'},te1:{position:'TE',first_name:'T',last_name:'One'},
  qb2:{position:'QB',first_name:'Q',last_name:'Two'},rb2:{position:'RB',first_name:'R',last_name:'Two'},wr2:{position:'WR',first_name:'W',last_name:'Two'},te2:{position:'TE',first_name:'T',last_name:'Two'},
  rbNew:{position:'RB',first_name:'New',last_name:'Back'}
};
const byeRow=(rid,starters,pts,mid)=>({roster_id:rid,matchup_id:mid,starters,players:Object.keys(pts),players_points:pts,points:Object.values(pts).reduce((a,b)=>a+b,0)});
const byePtsA15={qb1:20,rbOld:5,wr1:10,te1:10,rbNew:20},byePtsB15={qb2:20,rb2:20,wr2:20,te2:20};
const byePtsA16={qb1:20,rbNew:10,wr1:10,te1:10,rbOld:5},byePtsB16={qb2:20,rb2:20,wr2:20,te2:20};
const byeEvidence={season:2026,playoffs:true,fromWeek:15,through:16,expectedRosters:2,
  rosterByOwner:new Map([['1',1],['2',2]]),settings:{start_week:1,league_average_match:0,playoff_week_start:15,playoff_teams:2},bracket:[],
  matchups:new Map([
    [15,[byeRow(1,['qb1','rbOld','wr1','te1'],byePtsA15,null),byeRow(2,['qb2','rb2','wr2','te2'],byePtsB15,null)]],
    [16,[byeRow(1,['qb1','rbNew','wr1','te1'],byePtsA16,1),byeRow(2,['qb2','rb2','wr2','te2'],byePtsB16,1)]]
  ])};
const byeTrade={teamA:{rosterId:'1'},teamB:{rosterId:'2'},created:Date.UTC(2026,11,10),tx:{season:'2026',adds:{rbNew:'1'},drops:{rbNew:'2'},draft_picks:[]}};
const byeReplay=V.realizedTradeImprovement(byeTrade,byeEvidence,[],byeDb,['QB','RB','WR','TE']);
assert.equal(byeReplay.weeks,1,'playoff bye week is not counted as a covered lineup week');
assert.equal(byeReplay.weekly.length,1);assert.equal(byeReplay.weekly[0].week,16,'only the played playoff week is in the replay');
assert.ok(Math.abs(byeReplay.A.totalDelta-5)<1e-9,'bye-week +15 lineup points are excluded');
assert.equal(byeReplay.A.record.actual.losses,1,'the played Week 16 game is recorded');
const byeDetail=byeReplay.weekly[0].details.A;
assert.ok(byeDetail.incoming.some(x=>x.name==='New Back'&&x.actualStarter&&x.withStarter&&x.displaced.some(d=>d.name==='Old Back')),'weekly detail records actual starter and modeled replacement');
assert.ok(byeDetail.actualStarters.some(x=>x.name==='New Back'&&x.points===10),'weekly detail records actual starter points');
console.log('PASS replay playoff bye coverage and weekly starter/replacement detail');
