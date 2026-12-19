'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const c=fs.readFileSync(path.join(__dirname,'..','vault-core.js'),'utf8'),cut=(a,b)=>c.slice(c.indexOf(a),c.indexOf(b,c.indexOf(a)));
const Vault={gradedImprovement:()=>({label:'Value gained',tier:'slight',level:'good'})};
Object.assign(Vault,new Function('Vault','VAULT_CONFIG','return ({'+cut('  historicalDisplayGrade(','  // Compatibility for old external scripts;')+cut('  provisionalTradeScore(','  tradeImprovement(')+'})')(Vault,{FAIR_PCT:14,LOPSIDED_PCT:41}));
const ctx={baseline:100,current:-10,remaining:.5,future:[10,20],hasPicks:true,pickShare:.5};
const r=Vault.provisionalTradeScore(0,{...ctx,mode:'rebuild'}),a=Vault.provisionalTradeScore(0,{...ctx,mode:'contend'}),f=Vault.provisionalTradeScore(0,{...ctx,mode:'flexible'});
assert.equal(r.rosterCredit,a.rosterCredit);assert.equal(r.rosterCredit,f.rosterCredit);
for(const v of [r,a,f])assert.ok(Math.abs(v.credit-Math.max(-40,Math.min(40,v.rosterCredit+v.timelineCredit)))<1e-8);
assert.ok(Math.abs(r.credit-40)<1e-8);assert.ok(Math.abs(a.credit-14)<1e-8);assert.equal(r.currentWeight,0);
assert.equal(Vault.historicalDisplayGrade({historicalStrategy:{A:{score:16,label:'Good',decisionModel:'contextual-v3',ordinal:true}}},'A').gradeBasis,'estimated strategy');
assert.equal(Vault.historicalDisplayGrade({valuedAt:'trade'},'A').score,null);
assert.equal(Vault.historicalDisplayGrade({valuedAt:'today'},'A').label,'Unavailable');
const stress=require('../trade-stress.js'),pick={season:2028,round:1,original:8,ktcTier:'mid',value:4482,tierPrices:{early:5175,mid:4482,late:4168},type:'pick'};
const team={plist:[],picks:[pick],opt:0},empty={plist:[],picks:[],opt:0};
const out=stress.evaluate({before:{A:team,B:empty},after:{A:empty,B:team},tradeA:[pick],tradeB:[],pick:stress.pickId(pick),tier:'early'});
assert.equal(out.tierQuote.value,5175);
const coreBytes=Buffer.from(fs.readFileSync(path.join(__dirname,'..','vault-core.js'),'utf8').replace(/\r\n/g,'\n'),'utf8');
const expectedCoreStamp='?v='+require('node:crypto').createHash('sha1').update('blob '+coreBytes.length+'\0').update(coreBytes).digest('hex').slice(0,8);
for(const p of fs.readdirSync(path.join(__dirname,'..')).filter(x=>x.endsWith('.html'))){const s=fs.readFileSync(path.join(__dirname,'..',p),'utf8');for(const m of s.matchAll(/<script[^>]+src="vault-core\.js([^"]*)"/g))assert.equal(m[1],expectedCoreStamp,p);}

const cfg={ARCH_AGE_BANDS:{QB:{young:26,veteran:30},WR:{young:24,veteran:27}},VBA_REFERENCE:5500};
Object.assign(Vault,new Function('Vault','VAULT_CONFIG','return ({'+cut('  playoffRace(','  teamMode(')+cut('  recordEliminated(','  pickCapitalShare(')+'})')(Vault,cfg));
// Archived League of Gold regular-season standings, 22 decisions per team.
const ts=[18,3,13,19,17,5,15,14,2,4].map((wins,i)=>({rosterId:i+1,record:{wins,losses:22-wins,ties:0}}));
const race=Vault.playoffRace(ts,{settings:{playoff_teams:6,playoff_week_start:15,league_average_match:1}});
assert.deepEqual([...race].filter(([,out])=>out).map(([id])=>id),['2','6','9','10']);
assert.equal(Vault.playoffRace(ts,{settings:{playoff_teams:6,playoff_week_start:15,league_average_match:1,divisions:2}}).get('10'),null);
const strong=Vault.strategicProfile({arch:'Contender',playoffEliminated:true});
assert.equal(strong.mode,'flexible');assert.equal(strong.current,0);assert.equal(strong.arch,'Contender');
const win=Vault.strategicProfile({arch:'Going For It'}),power=Vault.strategicProfile({arch:'Powerhouse'});
const pick2={type:'pick',season:2028,round:1,ktcTier:'mid',value:4000},vet={type:'player',pos:'QB',age:35,ppg:18,availability:1,value:4000};
const f1=Vault.strategicAssetFit(win,[pick2],[vet],2026),f2=Vault.strategicAssetFit(power,[pick2],[vet],2026);
assert.ok(f2.credit>f1.credit);
assert.equal(Vault.strategicAssetFit(power,[pick2],[{...pick2,value:8000}],2026).credit,0);
const a1=Vault.provisionalTradeScore(0,{...ctx,profile:strong,assetFit:f2,outOfRace:true});
assert.equal(a1.currentWeight,0);assert.equal(a1.mode,'flexible');assert.equal(a1.assetCredit,f2.credit);
const long=Vault.provisionalTradeScore(0,{...ctx,future:[0,0,0,10],profile:power,assetFit:f2});assert.ok(long.rosterCredit!==0);assert.equal(long.futureWeights.length,4);

// Same starting lineup; a deep reserve improves the roster and timeline.
const lineup={starters:[{id:'starter'}]};
const before=[{id:'starter',pos:'QB',ppg:25},{id:'backup',pos:'QB',ppg:5}];
const after=[{id:'starter',pos:'QB',ppg:25},{id:'replacement',pos:'QB',ppg:12}];
const delta=Vault.reserveProduction(after,lineup).total-Vault.reserveProduction(before,lineup).total;
assert.ok(delta>0);
const benchA={type:'player',pos:'QB',age:29,ppg:12,value:3000,availability:1},benchB={...benchA,ppg:5,age:31};
const benchFit=Vault.strategicAssetFit(strong,[benchA],[benchB],2026);
assert.notEqual(benchFit.credit,0);
// The v5 scorer requires measured utility components in addition to PPG.
const utility=(pickDelta=0)=>({slots:10,coreDelta:0,pickDelta,weights:{production:1,core:.25,picks:.25}});
const benchScore=Vault.provisionalTradeScore(0,{...ctx,rosterUtility:utility(),profile:strong,current:delta,rosterNow:delta,future:[0,0,0,0],hasPicks:false,assetFit:benchFit,outOfRace:true,remaining:0});
assert.ok(benchScore.rosterCredit>0);assert.equal(benchScore.timelineCredit,0); // player-only forecast, not duplicate asset bonus
const pickEarly={...pick2,ktcTier:'early'},pickLate={...pick2,ktcTier:'late'};
assert.ok(Vault.rosterResourceFit([pickEarly],[pickLate],2026).credit>0);
assert.ok(Vault.strategicAssetFit(strong,[pickEarly],[pickLate],2026).credit>0);
assert.equal(Vault.rosterResourceFit([pickEarly],[pickEarly],2026).credit,0);
assert.equal(Vault.strategicAssetFit(strong,[benchA],[benchA],2026).credit,0);
assert.ok(Vault.strategicAssetFit(strong,[benchA,benchA],[benchA],2026).credit>0);
// Contextual-v3: a fair win-now purchase and future-focused sale can both benefit.
const wr=(age,ppg)=>({type:'player',pos:'WR',age,ppg,value:6845,availability:1});
const first={type:'pick',season:2027,round:1,ktcTier:'mid',value:5033},second={...first,season:2028,value:4533};
const futureFocus=Vault.strategicProfile({arch:'Lightweight',playoffEliminated:true});
assert.equal(futureFocus.mode,'rebuild');
const sell=Vault.strategicAssetFit(futureFocus,[first,second],[wr(27,20)],2026);
const buy=Vault.strategicAssetFit(power,[wr(27,20)],[first,second],2026);
const sold=Vault.provisionalTradeScore(-2.8,{...ctx,rosterUtility:{...utility(1),weights:{production:.1,core:.65,picks:1}},profile:futureFocus,rosterNow:-12,current:-12,hasPicks:true,future:[-12,-11,-10,-9],assetFit:sell,resourceFit:Vault.rosterResourceFit([first,second],[wr(27,20)],2026)});
const bought=Vault.provisionalTradeScore(2.8,{...ctx,rosterUtility:utility(-1),profile:power,rosterNow:12,current:12,hasPicks:true,future:[12,11,10,9],assetFit:buy,resourceFit:Vault.rosterResourceFit([wr(27,20)],[first,second],2026)});
assert.equal(sold.decisionModel,'contextual-v3');assert.ok(sold.rosterCredit>0);assert.ok(sold.timelineCredit>0);assert.ok(sold.score>0);assert.ok(bought.score>0);
assert.equal(sold.playerFuture,null);assert.equal(sold.futurePartial,true);
assert.equal(sold.score,Vault.provisionalTradeScore(-2.8,{...ctx,rosterUtility:{...utility(1),weights:{production:.1,core:.65,picks:1}},profile:futureFocus,rosterNow:-12,current:-12,hasPicks:true,future:null,assetFit:sell,resourceFit:Vault.rosterResourceFit([first,second],[wr(27,20)],2026)}).score);
assert.ok(Vault.provisionalTradeScore(-100,{...ctx,rosterUtility:{...utility(1),weights:{production:.1,core:.65,picks:1}},profile:futureFocus,rosterNow:-12,current:-12,hasPicks:true,future:null,assetFit:sell,resourceFit:Vault.rosterResourceFit([first,second],[wr(27,20)],2026)}).score< -6);
assert.equal(sold.ordinal,true);assert.equal(sold.weightPrice,undefined);assert.equal(sold.allowance,0);
assert.equal(sold.decision,'beneficial');
assert.equal(Vault.provisionalTradeScore(-16,{...ctx,rosterUtility:{...utility(1),weights:{production:.1,core:.65,picks:1}},profile:futureFocus,rosterNow:-12,current:-12,hasPicks:true,assetFit:sell,resourceFit:Vault.rosterResourceFit([first,second],[wr(27,20)],2026)}).decision,'counter');
const conflict=Vault.provisionalTradeScore(0,{...ctx,rosterUtility:utility(-1),profile:power,rosterNow:-12,current:-12,hasPicks:true,assetFit:buy,resourceFit:Vault.rosterResourceFit([wr(27,20)],[first,second],2026)});
assert.equal(conflict.objective,'harms');assert.equal(conflict.decision,'counter');
const noEvidence=Vault.provisionalTradeScore(0,{...ctx,profile:power,rosterNow:12,current:12,hasPicks:true,assetFit:null});
assert.equal(noEvidence.objective,'unknown');assert.equal(noEvidence.score,0);
assert.equal(Vault.provisionalTradeScore(0,{...ctx,profile:futureFocus,rosterNow:0,current:0,hasPicks:true,future:[0,0],assetFit:{credit:0}}).score,0);
console.log('PASS shared roster/timeline decomposition, archetype, historical labels, exact tier stress and core cache versions');

// Roster-level trade direction: age at completion, pick acquisition and recency.
Object.assign(Vault,new Function('Vault','VAULT_CONFIG','return ({'+cut('  tradeDirectionEvidence(','  /* Best-lineup PPG')+'})')(Vault,cfg));
Vault.ARCHETYPE_GRID={'bottom2,bottomHalf':'Limbo','top2,top2':'Powerhouse'};
Vault.ARCHETYPE_INFO={Limbo:{cls:'limbo'},Rebuilder:{cls:'rebuild'},Powerhouse:{cls:'power'},Balanced:{cls:'balanced'}};
const now=Date.UTC(2026,10,30),day=86400000;
const db={old:{position:'WR',birth_date:'1993-01-01'},young:{position:'WR',birth_date:'2003-01-01'}};
const tx=(id,days)=>({transaction_id:id,type:'trade',status:'complete',status_updated:now-days*day,roster_ids:[9,1],adds:{old:1,young:9},drops:{old:9,young:1}});
const gain={...tx('p',100),draft_picks:[{round:1,season:2027,owner_id:9,previous_owner_id:1},{round:1,season:2028,owner_id:9,previous_owner_id:1}]};
const weeks=Array.from({length:19},()=>[]);weeks[1]=[gain,tx('a',40),tx('a',40),tx('b',15),{...tx('pending',10),status:'pending'},tx('ancient',181)];
const evidence=Vault.tradeDirectionEvidence(weeks,db,2026,now);
const e=evidence.byRoster.get('9'),op=evidence.byRoster.get('1');
assert.equal(e.trades,3);assert.equal(e.rebuild,3);assert.equal(e.direction,'rebuild');assert.equal(op.direction,'contend');assert.equal(e.pickNet,-op.pickNet);
const weak={contendTier:'bottom2',longevityTier:'bottomHalf',pickZ:1.2,ageZ:-.2,playoffEliminated:true,tradeDirection:e};
Vault.applyArchetype(weak);assert.equal(weak.arch,'Rebuilder');assert.equal(weak.baseArch,'Limbo');assert.equal(weak.longevityTier,'bottomHalf');assert.equal(Vault.strategicProfile(weak).mode,'rebuild');
assert.equal(Vault.archetype({contendTier:'bottom2',longevityTier:'bottomHalf'})[0],'Limbo');
assert.equal(Vault.archetype({...weak,contendTier:'top2',longevityTier:'top2'})[0],'Powerhouse');
const missing=Vault.tradeDirectionEvidence([weeks[1],...Array(18).fill(null)],db,2026,now).byRoster.get('9');assert.equal(missing.direction,'unclear');
assert.equal(Vault.archetype({...weak,tradeDirection:missing})[0],'Limbo');
assert.equal(Vault.archetype({...weak,tradeDirection:op})[0],'Limbo');
console.log('PASS trade-direction evidence, symmetry, deduplication, pending/old exclusion, partial coverage and original roster profile');

assert.equal(Vault.historicalDisplayGrade({valuedAt:'trade',signedPctDiff:20,fitA:{posFit:999}},'A').label,'Value lost');
assert.equal(Vault.liveTradeImprovement({valuePct:10}).score,null);
assert.equal(Vault.liveTradeImprovement({valuePct:10,provisional:{baseline:100,current:5,remaining:1,mode:'contend'}}).model,'unavailable');
console.log('PASS live verdict cannot fall through to weighted research adapter');

for(const page of ['trade.html','coach.js','negotiation.js','managers.html']){
 const src=fs.readFileSync(path.join(__dirname,'..',page),'utf8');
 const active=src.split('\n').filter(l=>!['//','*','<!--'].some(p=>l.trim().startsWith(p))).join('\n');
 for(const name of ['tradeImprovement','gradedImprovement','ownTradeRead','blendedFairness','verdictValuePct','verdictValueTilt'])assert.ok(!active.includes('Vault.'+name+'('),page+' must not call retired scoring: '+name);
}
console.log('PASS legacy grading calls excluded from active production paths');

const tradeSource=fs.readFileSync(path.join(__dirname,'..','trade.html'),'utf8');
assert.ok(tradeSource.includes('bef.projectionSeasonMatches!==false'),'wrong-season projections withhold live strategic grade');
assert.ok(tradeSource.includes('const remain=Math.min(1,remaining/17)'),'empty season never treated as full year');
assert.ok(c.includes('t.projectionSeasonMatches=projectionSeasonMatches'),'projection provenance travels with team data');
const finished=Vault.provisionalTradeScore(0,{...ctx,profile:power,rosterNow:10,current:10,remaining:0,season:2026,hasPicks:true,assetFit:buy,resourceFit:Vault.rosterResourceFit([wr(27,20)],[first,second],2026)});
assert.equal(finished.focus,'future');assert.equal(finished.currentWeight,0);
console.log('PASS completed-season strategy cannot reward obsolete current-year production');

 // The shared grading path must use the same raw snapshot that built its teams.
const begin=c.indexOf('  async prepareTradeLoad(');
const end=c.indexOf('  /* ---------- Manager tendencies',begin);
assert.ok(begin>=0&&end>begin);
const pipeline=c.slice(begin,end);
assert.match(pipeline,/const built = await Vault\.buildLeagueTeams\(leagueId, \{ liveWeeks \}\)/);
assert.match(pipeline,/const load = prepared \|\| await Vault\.prepareTradeLoad\(leagueId, onProgress\)/);
assert.match(pipeline,/const \{ liveWeeks, built \} = load/);
assert.match(pipeline,/remainingWeeks, source } = built/);
assert.equal(pipeline.match(/Vault\.buildLeagueTeams\(/g).length,1);
assert.match(pipeline,/const { players: playersDb, ktcData, projData, rosters, traded } = source/);
assert.doesNotMatch(pipeline,/Vault\.fetch(?:SleeperPlayers|KtcValues|Projections)\(/);
assert.doesNotMatch(pipeline,/\$\{leagueId\}\/(?:rosters|traded_picks)\x60/);
assert.match(c,/teams: built, remainingWeeks, source: { rosters, traded, drafts, players, ktcData, projData, transactionWeeks }/);
console.log('PASS shared grading uses one league and pricing input snapshot');

(async()=>{
 const method=cut('  async sleeperJson(url, keepMinutes) {','  /* One meaning');
 const V={},assert=require('node:assert/strict');
 let calls=0,fail=false,options=[];
 const fakeFetch=async(u,opt)=>{calls++;options.push(opt);if(fail)throw Error('offline');return {ok:true,text:async()=>JSON.stringify({items:[1]})};};
 Object.assign(V,new Function('Vault','fetch','globalThis','caches','Response','return ({'+method+'})')(V,fakeFetch,{caches:true},{open:async()=>{throw Error('cache disabled');}},globalThis.Response));
 const [a,b]=await Promise.all([V.sleeperJson('/unit',5),V.sleeperJson('/unit',5)]);
 assert.equal(calls,1);a.items.push(2);assert.deepEqual(b.items,[1]);
 await Promise.all([V.sleeperJson('/unit',5),V.sleeperJson('/unit',0)]);
 assert.equal(calls,3);assert.equal(options.slice(1).filter(o=>o?.cache==='no-store').length,1);
 fail=true;await assert.rejects(V.sleeperJson('/unit',0));fail=false;
 assert.deepEqual(await V.sleeperJson('/unit',0),{items:[1]});
 assert.equal(calls,5);
 console.log('PASS browser request coalescing, isolated responses, cache failure fallback and retry after rejection');
})().catch(e=>{console.error(e);process.exitCode=1;});

 // Roster and timeline must not collapse into the same metric.
const early27={...pickEarly,season:2027},early30={...pickEarly,season:2030};
const nearWindow={...futureFocus,windowStart:2027,windowEnd:2028};
const farWindow={...futureFocus,windowStart:2029,windowEnd:2030};
const capitalSwap=Vault.rosterResourceFit([early27],[early30],2026);
assert.equal(capitalSwap.credit,0,'Same round/tier is the same neutral inventory opportunity, regardless of delivery year');
const fitNear=Vault.strategicAssetFit(nearWindow,[early27],[early30],2026);
assert.ok(fitNear.credit>0);
assert.ok(Vault.strategicAssetPriority(nearWindow,early30,2026).fit < Vault.strategicAssetPriority(farWindow,early30,2026).fit);
const pickGain=Vault.rosterResourceFit([early27,early30],[{...early27,round:3}],2026);
const pickLoss=Vault.rosterResourceFit([{...early27,round:3}],[early27,early30],2026);
assert.ok(pickGain.credit>0);assert.equal(pickGain.credit,-pickLoss.credit);
const capitalContext={rosterUtility:utility(1),baseline:100,current:0,rosterNow:0,remaining:0,season:2026,hasPicks:true,future:[0,0,0,0],assetFit:{credit:2},resourceFit:pickGain};
const rebuilt=Vault.provisionalTradeScore(0,{...capitalContext,profile:nearWindow});
const contending=Vault.provisionalTradeScore(0,{...capitalContext,profile:power});
assert.ok(rebuilt.rosterCredit>0);
assert.equal(rebuilt.rosterCredit,rebuilt.draftRosterCredit);
assert.equal(rebuilt.rosterCredit,contending.rosterCredit);
assert.equal(Vault.provisionalTradeScore(0,{...capitalContext,profile:nearWindow,rosterUtility:utility(-1),resourceFit:pickLoss}).rosterCredit,-rebuilt.rosterCredit);
assert.equal(Vault.provisionalTradeScore(0,{...capitalContext,profile:nearWindow,resourceFit:{credit:null,partial:true}}).rosterCredit,null);
assert.equal(Vault.rosterResourceFit([{...early27,round:undefined}],[early30],2026).credit,null);
assert.equal(Vault.rosterResourceFit([{...early27,ktcTier:null}],[early30],2026).partial,true);
const windowContext={rosterUtility:utility(),baseline:100,current:0,rosterNow:0,remaining:0,season:2026,hasPicks:false,future:[-10,-10,10,10],assetFit:{credit:0},resourceFit:{credit:0}};
const near=Vault.provisionalTradeScore(0,{...windowContext,profile:nearWindow});
const far=Vault.provisionalTradeScore(0,{...windowContext,profile:farWindow});
assert.equal(near.rosterCredit,far.rosterCredit);
assert.ok(near.timelineCredit<0&&far.timelineCredit>0);
assert.deepEqual(near.timelineYears,[2027,2028]);
assert.deepEqual(far.timelineYears,[2029,2030]);
const uncovered=Vault.provisionalTradeScore(0,{...windowContext,profile:{...nearWindow,windowStart:2031,windowEnd:2032}});
assert.equal(uncovered.timelineCredit,null);assert.equal(uncovered.windowPartial,true);
assert.equal(uncovered.decision,'review');
const partialWindow=Vault.provisionalTradeScore(0,{...windowContext,profile:{...nearWindow,windowStart:2030,windowEnd:2032}});
assert.equal(partialWindow.windowPartial,true);assert.deepEqual(partialWindow.timelineYears,[2030]);
assert.equal(Vault.provisionalTradeScore(-50,{...capitalContext,profile:nearWindow}).decision,'avoid');
console.log('PASS independent neutral roster resources, draft timing, competitive-window coverage, missing evidence and price safeguards');

const gapWindow=Vault.provisionalTradeScore(0,{...windowContext,profile:{...nearWindow,windowStart:2027,windowEnd:2030,competitiveYears:[2027,2030]},future:[-5,200,200,5]});
assert.deepEqual(gapWindow.timelineYears,[2027,2030]);
const winSeason={...power,windowStart:2026,windowEnd:2026};
const immediate={...windowContext,profile:winSeason,current:10,rosterNow:10,remaining:1,rosterBaseline:100};
const full=Vault.provisionalTradeScore(0,immediate),late=Vault.provisionalTradeScore(0,{...immediate,remaining:.1});
assert.equal(full.rosterCredit,late.rosterCredit);
assert.ok(full.timelineCredit>late.timelineCredit);
assert.ok(late.timelineCredit>0);
const hurt=Vault.provisionalTradeScore(0,{...immediate,current:-10});
assert.equal(full.rosterCredit,hurt.rosterCredit);
assert.ok(hurt.timelineCredit<0);
assert.ok(Vault.strategicAssetPriority(win,early27,2026).fit>0,'Win-now teams must not be rewarded simply for discarding a pick');
assert.equal(partialWindow.decision,'review');
assert.equal(Vault.provisionalTradeScore(0,{...capitalContext,profile:nearWindow,resourceFit:{credit:null,partial:true}}).decision,'review');
assert.equal(Vault.provisionalTradeScore(-50,{...capitalContext,profile:nearWindow,resourceFit:{credit:null,partial:true}}).decision,'avoid');
console.log('PASS calendar-independent roster, availability timing, exact competitive years, incomplete-window decision and positive pick utility');

const currentSecond={...pickEarly,round:2,season:2026},nextSecond={...currentSecond,season:2027};
const currentThird={...currentSecond,round:3},nextThird={...currentThird,season:2027};
const swapEarly=[currentSecond,currentThird],swapLate=[nextSecond,nextThird];
const timingGain=Vault.strategicAssetFit(power,swapEarly,swapLate,2026),timingLoss=Vault.strategicAssetFit(power,swapLate,swapEarly,2026);
assert.ok(timingGain.credit>0);assert.equal(timingGain.credit,-timingLoss.credit);
assert.equal(Vault.rosterResourceFit(swapEarly,swapLate,2026).credit,0);
const sameRound=Vault.provisionalTradeScore(-11.059,{...capitalContext,rosterUtility:utility(),profile:power,assetFit:timingGain,resourceFit:Vault.rosterResourceFit(swapEarly,swapLate,2026)});
assert.ok(sameRound.timelineCredit>0);assert.equal(sameRound.rosterCredit,0);
assert.equal(sameRound.windowKnown,false);assert.deepEqual(sameRound.timelineYears,[]);
const unspecified=Vault.provisionalTradeScore(0,{...windowContext,profile:power});
assert.equal(unspecified.timelineBasis,'strategy-weighted production');assert.equal(unspecified.windowKnown,false);
assert.equal(near.timelineBasis,'window production');assert.equal(near.windowKnown,true);
console.log('PASS same-year versus next-year draft timing, unchanged inventory quality and explicit historical window provenance');

require('./check-overall-price-reconciliation.cjs');
