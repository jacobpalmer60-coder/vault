/* Run with Node and four read-only checkout paths. Results go to stdout. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const argv=process.argv.slice(2);
const later=argv[0]==='--later';
if(later)argv.shift();
if(argv.length!==4)throw Error('Supply four pinned checkout paths.');
const [baseline,deployed,candidate,values]=argv.map(p=>path.resolve(p));
const pins = ['27bd9afde0f056b4d6715f3560763f44b4d65b55','ed37442b41e803550c3d92a1e3ae33d0f2985631','01e3824c7cb5633fae63fec98a3087e74e755a87','dcaba1c4e2053238bb23485df8ac265b25505e18'];
if(later){
  pins[1]='986dec069c35aea61ae56ec7e0af5a2ae707fe1b';
  pins[3]='fad80a33461f5db06bb314db26b3b6b5738f0de4';
}
const results = [];
function same(a,b) {
  if (typeof a==='number' && typeof b==='number') return Number.isFinite(b) && Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a));
  if (Array.isArray(a) && Array.isArray(b)) return a.length===b.length && a.every((x,i)=>same(x,b[i]));
  return a===b;
}
function record(revision,id,input,expected,observed) {
  results.push({revision,id,input,expected,observed,agrees:same(expected,observed)});
}
for (const [i,root] of [baseline,deployed,candidate,values].entries()) {
  const sha=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
  if(sha!==pins[i]) throw Error('Source mismatch at '+root);
}
const slotsAllowed={WR:['WR'],QB:['QB'],TE:['TE'],FLEX:['RB','WR','TE'],SUPER_FLEX:['QB','RB','WR','TE'],REC_FLEX:['WR','TE']};
// Enumerate legal assignments by asset identity, including the empty choice.
function exhaustive(players,slots,used=new Set()) {
  if(!slots.length) return 0;
  const [slot,...remaining]=slots;
  let best=exhaustive(players,remaining,used);
  for(const player of players) {
    if(used.has(player.id)||!slotsAllowed[slot].includes(player.pos)||!Number.isFinite(player.ppg))continue;
    best=Math.max(best,player.ppg+exhaustive(players,remaining,new Set([...used,player.id])));
  }
  return best;
}
for(const [index,root] of [baseline,deployed,candidate].entries()) {
  const emit=(id,input,ref,actual)=>record(pins[index],id,input,ref,actual);
  const V=require(path.join(root,'scripts/lib-market')).loadVault();
  const policy=require(path.join(root,'trade-policy'));
  const price=require(path.join(root,'package-pricing'));
  for(const [gap,fitA,fitB,label] of [[13.999,0,0,'Fair'],[14,2,2,'Lopsided'],[40.999,-2,0,'Lopsided'],[41,2,2,'Unfair'],[0,2,-2,'Fair'],[0,2,2,'Great'],[null,0,0,null],['bad',2,2,null],[-1,0,0,null]]) {
    emit('absolute gap grade',[gap,fitA,fitB],label,V.fairnessBucket(gap,fitA,fitB));
  }
  for(const [will,ask,drops,available,expected] of [[5,5,1,true,true],[5,5,2,true,false],[5,5,0,false,false],[null,0,0,true,false],[4,5,0,true,false]]) {
    emit('willingness boundary',[will,ask,drops,available],expected,policy.receiverDecision({will,ask,drops,available}).accepts);
  }
  for(const [a,b] of [[[3,4],[5]],[[30,40],[50]],[[5],[3,4]],[[0],[4]],[[],[5]]]) {
    const result=price.compare(a,b);
    emit('research power-two gap',[a,b],a.length&&a.every(x=>x>0)?0:null,result?.signedPct??null);
  }
  const assets=xs=>xs.map(value=>({value,type:'player'}));
  const official=(a,b)=>V.marketSideValues(assets(a),assets(b),{market:false});
  for(const [a,b] of [[[1000],[2000]],[[5000,5000],[9000]],[[900],[500,500]],[[5000,null],[9000]]]) {
    const f=official(a,b), r=official(b,a);
    emit('official oriented totals invariant',[a,b],[0,0],[f.valueA-r.valueB,f.valueB-r.valueA]);
    emit('official knownness',[a,b],!a.includes(null),f.priced);
    if(a.length===1&&b.length===1)emit('official singleton',[a,b],[1000,2000],[f.valueA,f.valueB]);
  }
  for (const [priceGap,roster,timeline,expected] of [[10,60,60,25],[40,-60,-60,40],[-10,-60,-60,-25],[1,-60,-60,-17.3],[0,60,-60,0]]) {
    const grade=V.todayGrade({valuedAt:'trade',todaySignedPctDiff:priceGap,fairness:{roster,timeline},combinedFitA:0,combinedFitB:0});
    emit('today weighted magnitude',[priceGap,roster,timeline],expected,grade.signed);
  }
  const pool=[['q','QB',8],['r','RB',3],['w','WR',9],['t','TE',7],['n','WR',-3],['u','TE',null]].map(([id,pos,ppg])=>({id,pos,ppg}));
  for(const roster of [[],pool,pool.concat(pool[2])])for(const slots of [['WR','REC_FLEX','SUPER_FLEX'],['WR','WR','FLEX'],['QB','TE','REC_FLEX']]){
    emit('legal lineup by identity',{players:roster,slots},exhaustive(roster,slots),V.optimalLineup(roster,slots));
  }
  // Unanimity game. Only trades 0,1,2 contribute, symmetrically; all others are dummies.
  for(const n of [3,8,9]) {
    const evaluate=mask=>({points:(mask&7)===7?0:12,head:0,median:0});
    const observed=V.allocateTradeMarginals(n,evaluate);
    emit('joint allocation symmetry',{n,rule:'12 lost only when all first three reversed'},Array.from({length:n},(_,i)=>i<3?4:0),observed.alloc.map(x=>x.points));
    emit('joint conservation',{n},12,observed.alloc.reduce((sum,x)=>sum+x.points,0));
  }
  const tx={roster_ids:[1,2],adds:{a:1,b:2},created:1750000000000};
  const teams=[{rosterId:1,teamName:'Alpha'},{rosterId:2,teamName:'Beta'}];
  const g=V.gradeTrade(tx,new Map(teams.map(t=>[t.rosterId,t])),{},new Map(),new Map(),teams,new Map(),[],{},null,null);
  const page=fs.readFileSync(path.join(root,'trade_grades.html'),'utf8');
  const readPrice=vm.runInNewContext(page.slice(page.indexOf('function priceRead('),page.indexOf('// Same fairness bar'))+';priceRead',{Vault:V});
  const display=readPrice('at today’s values',g.bucket,g.fairness.overallSigned).replace(/<[^>]+>/g,'');
  emit('unpriced transaction to Trade Grades',tx,'unavailable',display);
  const coachLine=fs.readFileSync(path.join(root,'coach.js'),'utf8').split('\n').find(line=>line.startsWith('const coachTvPct ='));
  const coach=vm.runInNewContext(coachLine+';coachTvPct',{Vault:V});
  emit('Coach unpriced gap',tx,null,coach(assets([null]),assets([null])));
  emit('Coach signed singleton gap',[6,9],40,coach(assets([6]),assets([9])));
  const draft=require(path.join(root,'draft-rules'));
  for(const [style,expected] of [['linear',[2,2,2,2]],['snake',[2,5,2,5]],['3rr',[2,5,5,2]]]){
    emit('six-team pick slot across rounds',{original:2,style},expected,[1,2,3,4].map(round=>draft.orderInRound(2,round,6,style)));
  }
  const strength=new Map([['a',6],['b',11],['c',4],['d',9]]);
  emit('zero-noise bracket',Array.from(strength),'b',V.simulateBracket(['a','b','c','d'],strength,0,()=>0));
  const keep=V.futureLineupValue([{type:'pick',value:4000,season:2029}],['WR'],1,{WR:{22:[.8]}},2026);
  emit('future pick before eligibility',{pickYear:2029,asOf:2026,ahead:1},0,keep);
  // Read three actual estimators, using their source declarations rather than reimplementing observed outputs.
  function isolated(file,start,stop,name){
    const text=fs.readFileSync(path.join(root,file),'utf8');
    return vm.runInNewContext(text.slice(text.indexOf(start),text.indexOf(stop,text.indexOf(start)))+';'+name);
  }
  const medianLine=fs.readFileSync(path.join(root,'scripts/build-grade-values.js'),'utf8').split('\n').find(line=>line.startsWith('const median ='));
  const lower=vm.runInNewContext(medianLine+';median');
  const upper=isolated('market-data.js','const marketQuantile =','// Every real trade','marketQuantile');
  emit('six even-cohort marks publisher and Market',[0,0,2,10,12,12],[2,10],[lower([0,0,2,10,12,12]),upper([0,0,2,10,12,12],0.5)]);
  // Identical 100-point pieces versus 200: base p=1.2 at the low-price knots
  // on either side of closeness .5. Recalibration gives p=1.25.
  const balanced=official([100,100],[200]);
  const rawEquivalent=200*2**(1-1/1.25);
  // Independent scalar bisection of the cap for this equal-raw-total orientation.
  const forward=x=>x*(.1*(x/10099)**1.4+.7*(x/210)**1.25+.2);
  const target=Math.floor(forward(200)-2*forward(100));
  let low=0,high=200;
  for(let j=0;j<50;j++){const mid=(low+high)/2;if(forward(mid)<target)low=mid;else high=mid;}
  emit('official bounded two-for-one',[100,100,200],[200,Math.min(rawEquivalent,200+Math.round(high))],[balanced.valueA,balanced.valueB]);
  for (const v of [100,1000,4000]) {
    const trade=official([v,v],[2*v]);
    results.push({revision:pins[index],id:'absolute-scale sensitivity',input:{pair:[v,v],single:2*v},observed:{pair:trade.valueA,single:trade.valueB,ratio:trade.valueB/trade.valueA}});
  }
  for(const [team,mode] of [[{arch:'Contender'},'contend'],[{arch:'Contender',playoffEliminated:true},'flexible'],[{arch:'Teardown'},'rebuild']]){
    emit('window rule under elimination',team,mode,V.strategicProfile(team).mode);
  }
  const premiums=Object.entries(JSON.parse(fs.readFileSync(path.join(root,'data/grade-values.json'))).formats).map(([format,book])=>{
    const xs=Object.values(book).sort((a,b)=>a-b);
    return {format,n:xs.length,min:xs[0],max:xs.at(-1),over100:xs.filter(x=>x>100).length};
  });
  results.push({revision:pins[index],id:'published premiums percent',observed:premiums});
}
const emit=(id,input,ref,actual)=>record(pins[2],id,input,ref,actual);
const lib=file=>require(path.join(candidate,file));
const T=lib('commissioner-transition');
for(const mark of [undefined,null,0,'',false]) {
  const s=T.emptyState();
  s.rookies=[{id:'rook',pickKey:'pick:2027-1-1',ppg:mark,age:mark,value:mark}];
  const built=T.buildTransition(T.parseState(T.serializeState(s)).state,{});
  const p=built.transition.rookieDraftBeforeDispersal[0].player;
  emit('saved rookie inputs',{mark:mark===undefined?'omitted':mark},[0,1,2].map(()=>mark===0?0:null),[p.age??null,p.value??null,p.ppg??null]);
}
const D=lib('dynasty-intelligence'),L=lib('league-intelligence');
const S=lib('strategy-core')(lib('scripts/lib-market').loadVault(),lib('vault-contracts'),{});
const wk=S.playerEvidence({id:'w',pos:'WR',ppg:9,value:1000},{weeklyPoints:[0,2,4,10],starterThreshold:4,replacementLevel:2}).production.weekly;
emit('weekly observed distribution',[0,2,4,10],[4,3,1.5,8.2,4.32,2,4],[wk.ppg,wk.median,wk.floorQ25,wk.ceilingQ90,wk.sd,wk.mad,wk.games]);
const seasons=[[2024,40,50,2],[2025,5,10,1]].map(([season,started,optimal,weeks])=>({season,lineup:{started,optimal,weeks,status:'known'}}));
emit('lineup efficiency ratio of totals',seasons,75,D.lineupSeasonAggregate(seasons).efficiencyPct);
const pick={season:2027,round:1,original:1,value:1000};
for(const duplicate of [false,true]){
  const teams=[{rosterId:1,picks:duplicate?[pick]:[]},{rosterId:2,picks:[pick]}];
  const flows=L.draftCapitalFlows(teams);
  emit('pick ownership conservation',teams,duplicate?[0,0]:[-1000,1000],flows.teams.map(x=>x.netPickValueVsOriginal));
}
const auc={recipientIds:['a','b'],budgets:{a:10,b:10},minBid:2};
for(const [bids,valid] of [[[2,8],true],[[2,9],false],[[0,9],false]]){
  const assignments=bids.map((price,i)=>({key:String(i),to:'a',price}));
  emit('dispersal budget',{...auc,assignments},valid,T.validateAuctionRules({...auc,assignments}).ok);
}
const O=lib('trade-outcomes');
for(const valuedAt of ['trade','today']){
  const grade={valuedAt,toA:[{value:6}],toB:[{value:4}],toAToday:[{value:3}],toBToday:[{value:8}]};
  const side=O.sideResult(grade,'A');
  emit('as-of versus current advantage',grade,[valuedAt==='trade'?2:null,-5],[side.initial,side.today.edge]);
}
for(const scales of [[1,3],[10,30]]){
  const assets=scales.map((value,i)=>({type:i?'pick':'player',value}));
  const mix=lib('package-pricing').mix(assets);
  emit('package concentration',assets,[0.625,75,75],[mix.hhi,mix.topSharePct,mix.pickSharePct]);
}
const mixed=[{type:'player',value:4},{type:'pick',value:6}];
for(const [name,fn] of [['outcomes',O.packageMix],['price',lib('package-pricing').mix],['policy',lib('trade-policy').mix]]){
 const q=fn(mixed);
 emit('cross-engine package mix '+name,mixed,[10,4,6,60,.52],[q.total,q.playerValue,q.pickValue,q.pickSharePct,q.hhi]);
}
const luck=[{season:2024,actualWins:5,expectedWins:3,luck:2},{season:2025,actualWins:2,expectedWins:3,luck:-1}];
emit('two-season luck mean',luck,0.5,D.luckSeasonAggregate(luck).meanLuck);
const leagueTeams=['a','b'].map((id,i)=>({rosterId:i+1,teamName:id,plist:[{id,name:id,pos:'WR',value:1000,ppg:8}],picks:[]}));
for(const [giveA,expected] of [[['player:a'],true],[['player:b'],false],[['player:a','player:a'],false]]){
  const offer={teamAId:1,teamBId:2,giveA,giveB:['player:b']};
  emit('owned unique offer',offer,expected,S.validateTrade(leagueTeams,offer,{slots:['WR']}).valid);
}
const membership={startAssets:[{id:'a',value:3},{id:'b',value:7}],currentAssets:[{id:'a',value:4},{id:'c',value:5}]};
const holdings=D.inheritedRosterDecomposition(membership);
emit('capital roll-forward',membership,[10,1,-7,5,9,0],[holdings.startValue,holdings.inheritedHoldingChange,holdings.inheritedAttrition,holdings.acquiredValue,holdings.currentValue,holdings.identityResidual]);
const life=fs.readFileSync(path.join(candidate,'asset-lifecycle.js'),'utf8');
const summarize=vm.runInNewContext('('+life.slice(life.indexOf('function lifecycleProductionSummary('),life.indexOf('function lifecycleProductionText(')).trim()+')',{finite:Number.isFinite});
const spells=[{assetType:'player',production:{status:'known',starts:1,bench:1,points:12,benchPoints:3}},{assetType:'player',production:{status:'unavailable'}}];
const summary=summarize(spells);
emit('partial custody production',spells,['partial',12,3,false,1],[summary.status,summary.starterPoints,summary.benchPoints,summary.complete,summary.missingSpells]);
const dims=['lineupDelta','depthDelta','futureDelta','capitalDelta','youthDelta','marketValueDelta'];
// Isolate the candidate's private function by executing its exact source. The reference uses hand-ordered vectors.
const source=fs.readFileSync(path.join(candidate,'strategy-optimizer.js'),'utf8');
const body=source.slice(source.indexOf('function computePareto('),source.indexOf('function summaryDoNothing('));
const frontier=vm.runInNewContext('('+body.trim()+')',{isNum:Number.isFinite});
for(const missingFlag of [false,true]){
 const vectors=[[2,1],[1,2],[1,1],[null,5]];
 const rows=vectors.map(([x,y],i)=>({id:String(i),valid:true,utility:1,objectiveUtility:1,evidenceComplete:true,outcomeVectorMissing:i===3&&missingFlag,outcome:Object.fromEntries(dims.map((k,j)=>[k,j===0?x:j===1?y:0]))}));
 emit('measured Pareto set',{vectors,missingFlag},['0','1'],Array.from(frontier(rows).frontier));
}
const {Model}=require(path.join(values,'src/model'));
const trades=[{week:0,a:['a','b'],b:['c']},{week:0,a:['d'],b:['d']},{week:1,a:['future'],b:['a']}];
const u=[0,-0.5,-0.1,1];
for(const knots of [false,true]){
  const m=new Model(trades,{keys:['a','b','c','d','future'],p:2,pKnots:knots?[[500,1],[9999,3]]:null,trainUntilWeek:1,lambda:0,ridge:0,delta:2});
  m.u.set(u);
  const grad=new Float64Array(4);const productionLoss=m.lossAndGrad(grad);
  function objective(v){
    const relative=9999*Math.exp(Math.max(...v.slice(0,3))-Math.max(...v));
    const p=knots?1+2*Math.log(relative/500)/Math.log(9999/500):2;
    const residual=Math.log((Math.exp(v[0]*p)+Math.exp(v[1]*p))**(1/p))-v[2];
    return residual**2/2; // Both fixture residuals are in the quadratic Huber region.
  }
  const numerical=u.map((_,i)=>{
    const plus=u.slice(),minus=u.slice();plus[i]+=1e-5;minus[i]-=1e-5;
    return (objective(plus)-objective(minus))/2e-5;
  });
  record(pins[3],'trade loss',{knots,u},objective(u),productionLoss);
  record(pins[3],'gradient of stated objective',{knots,u},numerical,Array.from(grad));
  record(pins[3],'strict training cutoff',{week:1,asset:'future'},null,m.logValue('future',1));
}
// Singleton self-trades cancel the data residual. Penalties can then be audited in isolation.
const self=[0,1].map(week=>({a:['x'],b:['x'],week}));
const penalty=new Model(self,{minTrades:1,lambda:3,ridge:.5,kappa:2,prior:new Map([['x',1]])});
penalty.u.set([1,2]);
const pg=new Float64Array(2);
record(pins[3],'two-week regularizers',{u:[1,2],lambda:3,ridge:.5,kappa:2,prior:1},7.5,penalty.lossAndGrad(pg));
record(pins[3],'two-week penalty derivatives',{u:[1,2]},[-5,12],Array.from(pg));
const publicBook=JSON.parse(fs.readFileSync(path.join(values,'out/values-sf.json')));
record(pins[3],'public normalization maximum',{format:'sf',rows:publicBook.values.length},9999,Math.max(...publicBook.values.map(x=>x.value)));
// Recount accepted transactions using only published public aggregates; no fresh collection.
const historical=[];
for (const year of [2024,2025,2026,2027]){
 const book=JSON.parse(fs.readFileSync(path.join(deployed,'data/market-history/comparables',year+'.json')));
 for(const [i,format] of book.formats.entries()){
   const rows=book.rows.filter(r=>r[1]===i);
   for(const [h,days] of book.horizons.entries()){
     let observed=0,decisive=0,agreement=0,absoluteError=0;
     for(const row of rows){
       if(!row[6]||!row[7][h])continue;
       const [a,b]=row[6];
       const initial=Math.round(2000*(a-b)/(a+b))/10;
       const later=row[7][h][2];observed++;absoluteError+=Math.abs(later-initial);
       if(initial===0||later===0)continue;
       decisive++;if(Math.sign(later)===Math.sign(initial))agreement++;
     }
     historical.push({season:year,format,days,sampled:rows.length,observed,decisive,agreement,meanAbsoluteGapChange:observed?absoluteError/observed:null});
   }
 }
}
console.log(JSON.stringify({pins,node:process.version,results,historical},null,2));
