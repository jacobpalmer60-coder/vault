'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const core=fs.readFileSync(path.join(__dirname,'..','vault-core.js'),'utf8');
const cut=(a,b)=>core.slice(core.indexOf(a),core.indexOf(b,core.indexOf(a)));
const Vault={slotAllows:s=>[s],scoreStats:(s,w)=>Object.keys(w).reduce((n,k)=>n+(s[k]||0)*w[k],0),bestSlotAssignment:(p,s,fn)=>{const x=p.slice().sort((a,b)=>fn(b)-fn(a))[0];return {total:x?fn(x):0,starters:[{id:x?.id}]};},verdictTier:x=>({label:x>=6?'Good':'Fair',level:x>=6?'good':'tossup',key:'good'}),tradeCompletedAt:x=>x.created,ktcPickSlot:n=>({round:Math.ceil(n/12),tier:(n-1)%12<4?'early':(n-1)%12<8?'mid':'late'})};
const VAULT_CONFIG={ARCH_AGE_BANDS:{WR:{young:24,veteran:27}},VBA_REFERENCE:5500};
Object.assign(Vault,vm.runInNewContext('({'+cut('  historicalCompletedWeeks(','  async draftedPickPlayers(')+cut('  provisionalTradeScore(','  tradeImprovement(')+cut('  playoffRace(','  teamMode(')+'})',{Vault,VAULT_CONFIG}));
const ms=Date.UTC(2026,10,20),tx={status:'complete',type:'trade',created:ms,transaction_id:'t',roster_ids:[1,2],adds:{x:2,y:1},drops:{x:1,y:2},season:2026,leg:10};
tx._rosterReplay=Vault.replayTradeRosters([{roster_id:1,players:['y']},{roster_id:2,players:['x']}],[tx],{includeMembers:true}).get('t');
const week={season:'2026',keys:['rec'],players:{x:{p:'WR',w:{1:['A','B',0,5],18:['A','B',0,999]}},y:{p:'WR',w:{1:['B','A',0,10]}}}};
const g={tx,created:ms,valuedAt:'trade',toA:[{type:'player',id:'y',value:100}],toB:[{type:'player',id:'x',value:100}],signedPctDiff:0},players={x:{age:25},y:{age:25}},estimate=g=>Vault.historicalStrategicEstimate(g,players,week,null,{rec:1},['WR'],2026);
const r=estimate(g);assert.equal(r.A.healthyDelta,5);assert.equal(r.B.healthyDelta,-5);assert.equal(r.A.provisional.current,3.75);assert.equal(r.B.provisional.current,-3.75);assert.equal(r.A.futureAvailable,true);assert.equal(r.A.futureWeights.length,4);assert.equal(r.A.profile.historicalProxy,'standings only; roster archetype unavailable');assert.equal(estimate({...g,valuedAt:'today'}),null);assert.equal(estimate({...g,tx:{...tx,draft_picks:[{}]}}).A.futureAvailable,true);assert.equal(estimate({...g,tx:{...tx,_rosterReplay:{status:'partial'}}}),null);
console.log('PASS historical replay estimate, future-week exclusion and missing evidence guards');

const ids=[1,2,3,4],settings={playoff_teams:2,playoff_week_start:4,league_average_match:1};
const m=new Map([1,2,3].map(w=>[w,[{roster_id:1,matchup_id:1,points:100},{roster_id:2,matchup_id:1,points:10},{roster_id:3,matchup_id:2,points:90},{roster_id:4,matchup_id:2,points:20}]]));
const standings=Vault.historicalStandings(ids,m,3,settings);
assert.equal(standings.get('2').wins,0);assert.equal(standings.get('2').eliminated,true);assert.equal(standings.get('1').wins,6);assert.equal(Vault.historicalStandings(ids,new Map(),3,settings),null);
assert.equal(Vault.historicalPickSlot({roster_id:2,round:1,season:2027},2026,ids,standings).rank,1);
assert.equal(Vault.historicalPickSlot({roster_id:2,round:1,season:2028},2026,ids,standings).basis,'midpoint estimate');
const injury=[{date:'2026-11-19',s:{y:'Out'}},{date:'2026-11-20',s:{y:'Questionable'}}];
assert.equal(Vault.historicalInjurySnapshot(injury,ms).s.y,'Out');
const withInjury=Vault.historicalStrategicEstimate(g,players,week,null,{rec:1},['WR'],2026,injury);assert.equal(withInjury.A.injuryDelta,-5);
const eliminated=estimate({...g,tx:{...tx,_historicalContention:[null,{mode:'rebuild',eliminated:true}]}});assert.equal(eliminated.B.currentWeight,0);
console.log('PASS historical median standings, conservative elimination, pick owner/season and prior injury snapshot');

assert.equal(Vault.historicalCompletedWeeks(2026,Date.parse('2026-11-26T04:14:37.117Z'),11),11);
assert.equal(Vault.historicalCompletedWeeks(2026,Date.parse('2026-11-22T15:00:00Z'),11),10);
const actual=[19,18,17,15,14,13,5,4,3,2].map((wins,i)=>({id:String(i+1),wins,ties:0}));
assert.equal(Vault.recordEliminated(actual,actual[7],6,6),true);
assert.equal(Vault.recordEliminated(actual,actual[4],6,6),false);
assert.equal(Vault.historicalStandings(ids,m,3,{...settings,playoff_seed_type:1}).get('2').eliminated,true);
assert.equal(Vault.historicalStandings(ids,m,3,{...settings,divisions:2}).get('2').eliminated,false);
const ir=[{date:'2026-11-18',s:{y:'IR'}},{date:'2026-11-19',s:{y:'IR'}}];
assert.equal(Vault.historicalIRWeeks(ir,ir[1],'y',2026,ms),4);
const irTrade=Vault.historicalStrategicEstimate(g,players,week,null,{rec:1},['WR'],2026,ir);
assert.ok(irTrade.A.provisional.current<withInjury.A.provisional.current);
const capital=Vault.pickCapitalShare([{type:'pick',value:4500},{type:'player',value:2500}],[{type:'player',value:6000}]);
const ctx={baseline:100,current:0,remaining:.3,mode:'rebuild',future:[0,0],hasPicks:true,pickShare:capital};
assert.ok(Vault.provisionalTradeScore(-16,ctx).capitalCredit>5);
assert.equal(Vault.provisionalTradeScore(-16,{...ctx,mode:'contend'}).capitalCredit,0);
assert.equal(Vault.provisionalTradeScore(16,{...ctx,pickShare:-capital}).capitalCredit,-Vault.provisionalTradeScore(-16,ctx).capitalCredit);
console.log('PASS League of Gold date/record regression, IR horizon and rebuild pick credit');

const rows=[
 {id:'1',valid:true,years:[100,70,50,80,60]},
 {id:'2',valid:true,years:[90,80,70,60,80]},
 {id:'3',valid:true,years:[80,90,80,70,70]},
 {id:'4',valid:true,years:[70,60,60,90,90]}
];
const windows=Vault.historicalProductionWindows(rows,2026,2,new Map([['1',{eliminated:true}]]));
assert.equal(Array.from(windows.get('1').competitiveYears).join(','),'2029');
assert.equal(Array.from(windows.get('2').competitiveYears).join(','),'2026,2027,2028,2030');
assert.equal(Vault.historicalProductionWindows(rows,2026,0,null),null);
assert.equal(Vault.historicalProductionWindows(rows.map((r,i)=>i? r:{...r,valid:false}),2026,2,null),null);
assert.equal(Vault.historicalProductionWindows(rows.map((r,i)=>i? r:{...r,years:[1,2,3,4,NaN]}),2026,2,null),null);
const pick={season:2027,round:1,roster_id:1},move=(id,created,from,to,pk=pick)=>({transaction_id:id,created,status:'complete',draft_picks:[{...pk,previous_owner_id:from,owner_id:to}]});
const events=[move('a',1,1,2),move('b',2,2,3),move('old',3,1,2,{...pick,season:2026})];
const ledger=Vault.historicalFuturePickEvidence([1,2,3,4],2026,[{...pick,owner_id:3}],events);
assert.equal(ledger.get('a').verified,1);assert.equal(ledger.get('b').verified,1);
assert.equal(ledger.get('old').verified,0);
const conflict=Vault.historicalFuturePickEvidence([1,2,3,4],2026,[{...pick,owner_id:4}],events);
assert.equal(conflict.get('a').verified,0);assert.equal(conflict.get('b').verified,0);
assert.equal(Vault.historicalFuturePickEvidence([1,2,3,4],2026,null,events).size,0);
const sameTime=Vault.historicalFuturePickEvidence([1,2,3,4],2026,[{...pick,owner_id:3}],[move('a',1,1,2),move('b',1,2,3)]);
assert.equal(sameTime.get('b').verified,0);
const gap={...g,tx:{...tx,_rosterReplay:{status:'before-draft'}}};
assert.equal(estimate(gap),null);assert.equal(gap.historicalEvidence.reason,'roster-before-draft');
const rookie={...g};
assert.equal(Vault.historicalStrategicEstimate(rookie,{...players,y:{age:22,position:'WR',years_exp:0}},{...week,players:{x:week.players.x}},null,{rec:1},['WR'],2026),null);
assert.equal(rookie.historicalEvidence.reason,'traded-player-no-prior-production');
assert.equal(rookie.historicalEvidence.missingProduction[0].rookieCandidate,true);
console.log('PASS historical peer-window proxy, eliminated seasons, missing inputs, sparse pick ownership and rookie evidence diagnostics');

// Observed results do not use grade scores or present-day roster IDs. Week 2 is mixed and excluded.
const observedSettings={playoff_teams:2,playoff_week_start:5,league_average_match:1};
const observedWeeks=new Map([1,2,3,4].map(w=>[w,[{roster_id:1,matchup_id:1,points:w===1?40:100},{roster_id:2,matchup_id:1,points:60},{roster_id:3,matchup_id:2,points:80},{roster_id:4,matchup_id:2,points:20}]]));
const obs=Vault.observedTradeImprovement(ids,observedWeeks,observedSettings,2026,Date.UTC(2026,8,17),4);
assert.equal(obs.excludedWeek,2);assert.equal(obs.rows['1'].before.ppg,40);assert.equal(obs.rows['1'].after.ppg,100);assert.equal(obs.rows['1'].ppgDelta,60);assert.equal(obs.rows['1'].after.games,4);assert.equal(obs.rows['1'].before.wins,0);assert.equal(obs.rows['1'].after.wins,4);
assert.equal(Vault.observedTradeImprovement(ids,new Map(),observedSettings,2026,Date.UTC(2026,8,17),4),null);
const preseason=Vault.observedTradeImprovement(ids,observedWeeks,observedSettings,2026,Date.UTC(2026,8,1),4);assert.equal(preseason.rows['1'].before.ppg,null);assert.equal(preseason.rows['1'].after.weeks,4);assert.equal(preseason.rows['1'].ppgDelta,null);
console.log('PASS observed team points and median records, mixed-week exclusion and missing/preseason evidence');

// Generic asset lineage: veteran -> package -> rookie; package proceeds are shared.
const lineageEvents=[{owner:1,id:'t1',at:2,kind:'trade',sent:['player:vet','player:bench'],received:['pick:2027-1-2','player:rb']},{owner:1,id:'d1',at:3,kind:'draft',sent:['pick:2027-1-2'],received:['player:rookie']},{owner:1,id:'t2',at:4,kind:'trade',sent:['player:rookie'],received:['player:wr']},{owner:2,id:'wrong',at:3,kind:'trade',sent:['player:rb'],received:['player:wrong']}];
const lineage=Vault.traceTradeAssets(lineageEvents,1,['player:vet','player:bench'],1);
assert.equal(lineage.roots[0].status,'traded');assert.equal(lineage.roots[0].shared,true);assert.equal(lineage.roots[1].status,'shared-event-reference');assert.equal(lineage.roots[0].children[0].children[0].children[0].asset,'player:wr');assert.equal(lineage.roots[0].children[1].status,'no-recorded-exit');
assert.equal(Vault.traceTradeAssets([{owner:1,id:'drop',at:2,kind:'departure',sent:['player:vet'],received:[]}],1,['player:vet'],1).roots[0].status,'departed');
assert.equal(Vault.traceTradeAssets(lineageEvents,1,['player:vet'],5,{partial:true}).partial,true);
console.log('PASS generic veteran/pick/rookie asset lineage, shared package, owner isolation, and departures');

// Ownership windows preserve exact transfer dates and stop at the first exit.
assert.equal(lineage.roots[0].acquiredAt,1);assert.equal(lineage.roots[0].departedAt,2);assert.equal(lineage.roots[1].departedAt,2);assert.equal(lineage.roots[0].children[0].children[0].acquiredAt,3);
const ownWeeks=new Map([1,2,3,4].map(w=>[w,[{roster_id:1,starters:w===2?[]:['vet'],players:['vet'],players_points:{vet:w*10}}]]));
const ownSeason={season:2026,through:4,matchups:ownWeeks,missingWeeks:[],rosterByOwner:new Map([['1',1]])};
const own=Vault.ownershipProduction({asset:'player:vet',acquiredAt:Date.UTC(2026,7,16),departedAt:Date.UTC(2026,8,24),status:'traded'},1,[ownSeason],Date.UTC(2026,10,1));
assert.equal(own.starts,1);assert.equal(own.bench,1);assert.equal(own.points,10);assert.equal(own.covered,2);
const previous={...ownSeason,season:2025,through:1};
const multi=Vault.ownershipProduction({asset:'player:vet',acquiredAt:Date.UTC(2025,7,16),departedAt:Date.UTC(2026,8,24),status:'traded'},1,[ownSeason,previous],Date.UTC(2026,10,1));
assert.equal(multi.starts,2);assert.equal(multi.points,20);assert.equal(multi.bySeason.length,2);
const missingOwn=Vault.ownershipProduction({asset:'player:vet',acquiredAt:Date.UTC(2026,7,16),departedAt:Date.UTC(2026,8,24),status:'traded'},1,[{...ownSeason,missingWeeks:[1]}],Date.UTC(2026,10,1));assert.equal(missingOwn.points,null);assert.equal(missingOwn.partial,true);
console.log('PASS dated asset ownership, starter/bench accounting, multi-season windows and missing evidence');

// League-specific scores and median outcomes: both partners change simultaneously.
const rg={created:Date.UTC(2026,7,16),tx:{season:2026,adds:{x:2,y:1}},teamA:{rosterId:1},teamB:{rosterId:2}};
const rp={x:{position:'WR'},y:{position:'WR'},z:{position:'WR'},k:{position:'WR'}};
const rw=[{roster_id:1,matchup_id:1,points:20,players:['y'],starters:['y'],players_points:{y:20}},{roster_id:2,matchup_id:1,points:10,players:['x'],starters:['x'],players_points:{x:10}},{roster_id:3,matchup_id:2,points:17,players:['z'],starters:['z'],players_points:{z:17}},{roster_id:4,matchup_id:2,points:14,players:['k'],starters:['k'],players_points:{k:14}}];
const re={season:2026,through:1,settings:{league_average_match:1},expectedRosters:4,missingWeeks:[],matchups:new Map([[1,rw]]),rosterByOwner:new Map([['1',1],['2',2]])};
const rr=Vault.realizedTradeImprovement(rg,re,[],rp,['WR']);assert.equal(rr.A.deltaPpg,10);assert.equal(rr.B.deltaPpg,-10);assert.equal(rr.A.record.actual.wins,1);assert.equal(rr.A.record.without.losses,1);assert.equal(rr.A.record.actual.medianWins,1);assert.equal(rr.A.record.without.medianLosses,1);assert.equal(rr.B.record.without.wins,1);assert.equal(rr.weekly[0].recordA.opponentWithout,20);
const nomed=Vault.realizedTradeImprovement(rg,{...re,settings:{league_average_match:0}},[],rp,['WR']);assert.equal(nomed.A.record.actual.medianWins,0);
assert.equal(Vault.realizedTradeImprovement(rg,{...re,missingWeeks:[1]},[],rp,['WR']).weeks,0);
assert.equal(Vault.realizedTradeImprovement(rg,re,[{owner:1,at:Date.UTC(2026,8,8),sent:['player:y']}],rp,['WR']).weeks,0);
console.log('PASS league-scored realized lineup delta, simultaneous opponent replay, median wins, ownership cutoff and missing evidence');

// Two trades can independently flip the same win. The portfolio can only gain one.
const alloc=Vault.allocateTradeMarginals(2,mask=>({head:mask===0?1:0,median:mask===0?1:0,points:142-12*((mask&1?1:0)+(mask&2?1:0))}));
assert.equal(alloc.delta.head,1);assert.equal(alloc.alloc[0].head,.5);assert.equal(alloc.alloc[1].head,.5);assert.equal(alloc.delta.points,24);assert.equal(alloc.alloc[0].points,12);
const approx=Vault.allocateTradeMarginals(7,mask=>({head:mask===0?1:0,median:0,points:100-mask.toString(2).replace(/0/g,'').length}));assert.equal(approx.method,'balanced-order approximation');assert.ok(Math.abs(approx.alloc.reduce((s,v)=>s+v.head,0)-1)<1e-9);
const pg={...rg,tx:{...rg.tx,transaction_id:'t1'},realizedImprovement:rr};const portfolio=Vault.managerTradePortfolio([pg],new Map([[2026,re]]),new Map([[2026,['WR']]]),rp);assert.equal(portfolio.get('1').head,1);assert.equal(portfolio.get('1').median,1);assert.equal(portfolio.get('1').byTrade.t1.points,10);assert.equal(portfolio.get('2').head,-1);
console.log('PASS joint trade portfolio attribution, no double-counted wins, and exact/approximate reconciliation');

const eff=Vault.managerOutcomeEfficiency([{...pg,valuedAt:'trade',toA:[{type:'player',value:2000}],toB:[{type:'player',value:1000}],historicalStrategy:{A:{healthyDelta:8}},realizedImprovement:{...rr,weeks:3}}],1,{byTrade:{t1:{points:30,weeks:3}}});assert.equal(eff.pointsPer1000PerWeek,10);assert.equal(eff.forecastMae,2);assert.equal(eff.forecastBias,2);
const playoffEvidence={...re,settings:{playoff_week_start:1,playoff_round_type:0,playoff_teams:4},bracket:[{r:1,p:1,w:1,l:2}]};assert.equal(Vault.verifiedPlayoffMatch(1,1,playoffEvidence).championship,true);assert.equal(Vault.verifiedPlayoffMatch(1,1,{...playoffEvidence,settings:{...playoffEvidence.settings,playoff_round_type:2}}),null);assert.equal(Vault.verifiedPlayoffMatch(1,1,{...playoffEvidence,bracket:[{r:1,p:3,w:1,l:2}]}),null);
const pp=Vault.managerTradePortfolio([{...pg,playoffImprovement:rr}],new Map([[2026,playoffEvidence]]),new Map([[2026,['WR']]]),rp,{playoffs:true});assert.equal(pp.get('1').championshipImpact,1);assert.equal(pp.get('1').median,0);assert.equal(pp.get('2').championshipImpact,-1);
console.log('PASS price-normalized production, forecast residuals and verified single-week championship game impact');

const pendingResult=Vault.realizedTradeImprovement({...rg,created:Date.UTC(2026,10,25)}, {...re,through:12,settings:{...re.settings,playoff_week_start:15}}, [],rp,['WR']);assert.equal(pendingResult.reason,'pending-games');assert.match(Vault.tradeOutcomeReason(pendingResult),/Pending games/);assert.match(Vault.tradeOutcomeReason({reason:'no-scoreable-paired-weeks'}),/Missing data/);console.log('PASS pending games distinct from missing evidence');

// A trade lacking any market grade still has a measurable lineup outcome.
const rawOnly={...rg.tx,transaction_id:'unpriced',roster_ids:[1,2],created:rg.created};
const rawRecords=Vault.tradeOutcomeRecords([rawOnly],[],new Map([[1,rg.teamA],[2,rg.teamB]]),rp);assert.equal(rawRecords.length,1);assert.equal(rawRecords[0].outcomeOnly,true);assert.equal(Vault.realizedTradeImprovement(rawRecords[0],re,[],rp,['WR']).A.deltaPpg,10);
const archived={season:2026,keys:['rec'],players:Object.fromEntries(['x','y','z','k','bench'].map((id,i)=>[id,{p:'WR',w:{1:['A','B',0,[10,20,17,14,3][i]]}}]))};
const bookRows=rw.map((r,i)=>i?{...r}:{...r,players:['y','bench']});const scoreEvidence={...re,weeklyBook:archived,scoring:{rec:1}};
const scored=Vault.historicalWeekScores(bookRows,scoreEvidence,1);assert.equal(scored.recovered,1);assert.equal(scored.points.get('bench'),3);
assert.equal(Vault.historicalWeekScores(bookRows,{...scoreEvidence,scoring:{rec:2}},1).points.has('bench'),false);
const pool=Vault.historicalLineupPool({players:['y','bench','reserve'],starters:['y'],taxi:['bench'],reserve:['reserve']});assert.equal(pool.eligible.has('bench'),false);assert.equal(pool.eligible.has('reserve'),false);assert.equal(pool.eligible.has('y'),true);
assert.equal(Vault.ownershipProduction({asset:'player:vet',acquiredAt:rg.created,status:'trace-limit'},1,[ownSeason]).covered,0);
console.log('PASS unpriced outcome records, verified scoring recovery, explicit historical eligibility and bounded lineage');

// Separate trades can change a manager's opponent and the shared median.
const bothTrades=[pg,{...pg,tx:{...pg.tx,transaction_id:'t2',adds:{z:4,k:3}},teamA:{rosterId:3},teamB:{rosterId:4},realizedImprovement:{weeks:1,recordWeeks:1,weekly:[{week:1,recordA:{},recordB:{}}]}}];
const leaguePortfolio=Vault.managerTradePortfolio(bothTrades,new Map([[2026,{...re,rosterByOwner:new Map([['1',1],['2',2],['3',3],['4',4]])}]]),new Map([[2026,['WR']]]),rp);
assert.equal(leaguePortfolio.get('1').weekly[0].trades,2);assert.equal(leaguePortfolio.get('3').weekly[0].trades,2);assert.equal(Object.keys(leaguePortfolio.get('1').byTrade).join(','),'t1');assert.equal(leaguePortfolio.get('1').weekly[0].actualPoints,20);assert.equal(leaguePortfolio.get('1').weekly[0].withoutEligibleTrades,10);
const larger=Vault.allocateTradeMarginals(16,mask=>({head:mask===0?1:0,median:0,points:100-mask.toString(2).replace(/0/g,'').length}));assert.ok(Math.abs(larger.alloc.reduce((s,v)=>s+v.head,0)-larger.delta.head)<1e-9);
console.log('PASS shared league-week portfolio baseline, own-decision separation, weekly scores and larger bounded approximation');
