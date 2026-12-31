#!/usr/bin/env node
'use strict';
/* Vault 5.0 Milestone 5: independent competitive-impact reference checks.
   No network/private data. Direct reversal, joint allocation and stored Gold
   benchmarks stay separate. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const T=require('../trade-outcomes.js');
const {loadVault}=require('./lib-market');
const V=loadVault();
const close=(got,want,eps=1e-9,msg='')=>assert.ok(Number.isFinite(got)&&Math.abs(got-want)<=eps,msg+' got '+got+' want '+want);
const checks=[];
const check=(name,fn)=>{fn();checks.push(name);console.log('PASS '+name);};

// Independent exact Shapley by enumerating orders (not the subset-weight formula
// used by the production engine). Contributions measure each trade being present
// in the actual world, matching allocateTradeMarginals' removal-mask semantics.
function permutations(list){
 if(list.length<=1)return [list.slice()];
 const out=[];
 list.forEach((x,i)=>{for(const rest of permutations(list.filter((_,j)=>j!==i)))out.push([x,...rest]);});
 return out;
}
function independentShapley(n,f){
 const orders=permutations(Array.from({length:n},(_,i)=>i)),sum=Array.from({length:n},()=>({head:0,median:0,points:0}));
 for(const order of orders){
  let mask=0;
  for(const i of order){
   const next=mask|(1<<i),a=f(mask),b=f(next);
   for(const k of ['head','median','points'])sum[i][k]+=(a[k]-b[k])/orders.length;
   mask=next;
  }
 }
 return {alloc:sum};
}
const countBits=m=>{let c=0;for(let x=m;x;x&=x-1)c++;return c;};
// Overlapping, non-additive weekly game with interactions between trades 0/1 and 1/2.
const game=mask=>{
 const a=mask&1,b=mask&2,c=mask&4;
 return {head:(a||b)?0:1,median:(b&&c)?0:1,points:100-4*countBits(mask)-(a&&b?5:0)-(b&&c?3:0)};
};

check('exact Shapley matches independent full-permutation reference and axioms',()=>{
 for(const n of [2,3,4,5]){
  const exact=V.allocateTradeMarginals(n,game,{exactLimit:n}),ref=independentShapley(n,game);
  assert.equal(exact.method,'exact');
  for(let i=0;i<n;i++)for(const k of ['head','median','points'])close(exact.alloc[i][k],ref.alloc[i][k],1e-12,'n='+n+' i='+i+' '+k);
  for(const k of ['head','median','points']){
   const sum=exact.alloc.reduce((s,x)=>s+x[k],0);
   close(sum,exact.actual[k]-exact.without[k],1e-12,'efficiency '+k);
  }
 }
 // Symmetry, dummy and linearity on a small independent game.
 const sym=Array.from({length:4},(_,i)=>i),symGame=mask=>{
  const piv=sym.some(i=>mask&(1<<i));
  return {head:piv?0:1,median:0,points:piv?10:20};
 };
 const s=V.allocateTradeMarginals(4,symGame,{exactLimit:4});
 s.alloc.forEach(x=>{close(x.head,.25,1e-12);close(x.points,2.5,1e-12);});
 const dummy=Array.from({length:4},(_,i)=>i),dummyGame=mask=>{
  const piv=(mask&1)||(mask&2)||(mask&4);
  return {head:piv?0:1,median:0,points:piv?0:10};
 };
 const d=V.allocateTradeMarginals(4,dummyGame,{exactLimit:4});
 close(d.alloc[3].head,0,1e-12,'dummy gets zero head');
 close(d.alloc[3].points,0,1e-12,'dummy gets zero points');
 assert.equal(V.allocateTradeMarginals(8,game).method,'exact');
 assert.equal(V.allocateTradeMarginals(9,game).method,'exact');
 assert.equal(V.allocateTradeMarginals(13,game).method,'balanced-order approximation');
 assert.equal(V.allocateTradeMarginals(9,game,{exactLimit:8}).method,'balanced-order approximation');
});

check('overlapping weekly portfolio attribution matches independent 4-team reference',()=>{
 // Two trades involving manager 1 in the same week. Manager 1 starts two WRs;
 // either acquired WR is individually pivotal, but reversing both only loses the
 // matchup and median once. Every mask is evaluated explicitly.
 const playersDb={x:{position:'WR'},y:{position:'WR'},z:{position:'WR'},v:{position:'WR'},t:{position:'WR'},k:{position:'WR'}};
 const slots=['WR','WR'];
 const rows=[
  {roster_id:1,matchup_id:1,points:38,players:['y','z'],starters:['y','z'],players_points:{y:20,z:18}},
  {roster_id:2,matchup_id:1,points:22,players:['x','t'],starters:['x','t'],players_points:{x:10,t:12}},
  {roster_id:3,matchup_id:2,points:1,players:['v'],starters:['v'],players_points:{v:1}},
  {roster_id:4,matchup_id:2,points:8,players:['k'],starters:['k'],players_points:{k:8}}
 ];
 const ev={season:2026,through:1,settings:{league_average_match:1},expectedRosters:4,missingWeeks:[],
  matchups:new Map([[1,rows]]),rosterByOwner:new Map([['1',1],['2',2],['3',3],['4',4]])};
 const mk=(id,owners,adds)=>({created:Date.UTC(2026,7,16),
  tx:{season:2026,transaction_id:id,roster_ids:owners,adds},teamA:{rosterId:owners[0]},teamB:{rosterId:owners[1]},
  realizedImprovement:{weeks:1,recordWeeks:1,weekly:[{week:1,recordA:{},recordB:{}}]}});
 const grades=[mk('t1',[1,2],{y:1,x:2}),mk('t2',[1,3],{z:1,v:3})];
 const portfolio=V.managerTradePortfolio(grades,new Map([[2026,ev]]),new Map([[2026,slots]]),playersDb).get('1');
 // Independent explicit reference for manager 1: two legal WR slots, top two
 // available player points, observed lineup inefficiency held fixed.
 const pts={x:10,y:20,z:18,v:1,t:12,k:8};
 const basePool={1:['y','z'],2:['x','t'],3:['v'],4:['k']};
 const actualPoints={1:38,2:22,3:1,4:8};
 const f=mask=>{
  const pools={1:new Set(basePool[1]),2:new Set(basePool[2]),3:new Set(basePool[3]),4:new Set(basePool[4])};
  if(mask&1){pools[1].delete('y');pools[2].delete('x');pools[2].add('y');pools[1].add('x');}
  if(mask&2){pools[1].delete('z');pools[3].delete('v');pools[3].add('z');pools[1].add('v');}
  const best=rid=>[...pools[rid]].map(id=>pts[id]??0).sort((a,b)=>b-a).slice(0,2).reduce((s,x)=>s+x,0);
  const baseBest=rid=>basePool[rid].map(id=>pts[id]??0).sort((a,b)=>b-a).slice(0,2).reduce((s,x)=>s+x,0);
  const score={};for(const rid of ['1','2','3','4'])score[rid]=actualPoints[rid]+best(rid)-baseBest(rid);
  const win=(x,y)=>x>y?1:x<y?0:.5;
  const sorted=Object.values(score).slice().sort((a,b)=>a-b),median=(sorted[1]+sorted[2])/2;
  return {head:win(score[1],score[2]),median:win(score[1],median),points:score[1]};
 };
 const exact=independentShapley(2,f);
 assert.deepEqual([f(0).head,f(1).head,f(2).head,f(3).head],[1,0,0,0]);
 assert.deepEqual([f(0).median,f(1).median,f(2).median,f(3).median],[1,1,1,0]);
 assert.deepEqual([f(0).points,f(1).points,f(2).points,f(3).points],[38,28,21,11]);
 assert.equal(portfolio.weeks,1);assert.equal(portfolio.exactWeeks,1);assert.equal(portfolio.approxWeeks,0);
 close(portfolio.head,exact.alloc[0].head+exact.alloc[1].head,1e-12);
 close(portfolio.median,exact.alloc[0].median+exact.alloc[1].median,1e-12);
 close(portfolio.points,f(0).points-f(3).points,1e-12);
 assert.deepEqual([portfolio.withHead,portfolio.withoutHead],[1,0]);
 assert.deepEqual([portfolio.withMedian,portfolio.withoutMedian],[1,0]);
 assert.deepEqual([portfolio.withPoints,portfolio.withoutPoints],[38,11]);
 for(let i=0;i<2;i++){
  const key=i?'t2':'t1';
  for(const k of ['head','median','points'])close(portfolio.byTrade[key][k],exact.alloc[i][k],1e-12,key+' '+k);
 }
 close(portfolio.byTrade.t1.points,10,1e-12);close(portfolio.byTrade.t2.points,17,1e-12);
 close(portfolio.byTrade.t1.head+portfolio.byTrade.t2.head,portfolio.head,1e-12,'joint shares sum to portfolio head');
 close(portfolio.byTrade.t1.median+portfolio.byTrade.t2.median,portfolio.median,1e-12,'joint shares sum to portfolio median');
 close(portfolio.byTrade.t1.points+portfolio.byTrade.t2.points,portfolio.points,1e-12,'joint shares sum to portfolio points');
 // Standalone reversals double-count the flipped head-to-head win (2 vs 1) but
 // miss the jointly flipped median loss (0 vs 1): opposite-sign interactions.
 const standaloneHead=(f(0).head-f(1).head)+(f(0).head-f(2).head);
 const standaloneMedian=(f(0).median-f(1).median)+(f(0).median-f(2).median);
 assert.equal(standaloneHead,2);assert.equal(standaloneMedian,0);
 close(portfolio.head,1,1e-12,'joint portfolio counts overlapping head-to-head win once');
 close(portfolio.median,1,1e-12,'joint portfolio counts jointly flipped median win once');
 close(standaloneHead-portfolio.head,1,1e-12,'positive overlap: standalone head sum exceeds joint by one');
 close(portfolio.median-standaloneMedian,1,1e-12,'negative overlap: joint median exceeds standalone sum by one');
 assert.equal(T.cleanGames([]).length,0);
});

let approximationMaxDiff=null;
check('balanced-order approximation is labeled and bounded against exact reference',()=>{
 // Deterministic arbitrary 9-trade interaction table (not a lineup game) shows
 // the labeled approximation can differ from exact Shapley for higher-order
 // non-symmetric interactions. This is disclosure evidence, not a new engine result.
 let seed=7;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 let table=null;
 for(let trial=0;trial<=11;trial++){table=Array.from({length:512},()=>Math.round(rnd()*1000)/10);}
 const arbitrary=mask=>({head:0,median:0,points:mask===0?100:table[mask]});
 const exact=V.allocateTradeMarginals(9,arbitrary,{exactLimit:14}),approx=V.allocateTradeMarginals(9,arbitrary,{exactLimit:8});
 assert.equal(exact.method,'exact');assert.equal(approx.method,'balanced-order approximation');
 assert.equal(V.allocateTradeMarginals(9,arbitrary).method,'exact','default allocation is exact through n=12');
 let maxAbsDiff=0;
 for(let i=0;i<9;i++)for(const k of ['head','median','points'])maxAbsDiff=Math.max(maxAbsDiff,Math.abs(exact.alloc[i][k]-approx.alloc[i][k]));
 assert.ok(maxAbsDiff>1,'arbitrary higher-order fixture demonstrates approximation can differ');
 for(const k of ['head','median','points']){
  close(approx.alloc.reduce((s,x)=>s+x[k],0),approx.actual[k]-approx.without[k],1e-9,'approximation still reconciles '+k);
  close(exact.alloc.reduce((s,x)=>s+x[k],0),exact.actual[k]-exact.without[k],1e-12,'exact reconciles '+k);
 }
 // Pairwise edge-weight game stays exact under the balanced-order design.
 const edges=[[0,1,2],[0,5,5.1],[1,2,7.5],[1,4,7.1],[2,8,4.3],[3,5,1],[3,7,.2],[4,5,5.8],[4,7,7.9],[4,8,3.3],[7,8,9.4]];
 const pairGame=mask=>{let val=0;for(const [i,j,w] of edges)if((mask&(1<<i))&&(mask&(1<<j)))val+=w;return {head:0,median:0,points:mask?100-val:100};};
 const pExact=V.allocateTradeMarginals(9,pairGame,{exactLimit:14}),pApprox=V.allocateTradeMarginals(9,pairGame,{exactLimit:8});
 let pairMaxDiff=0;for(let i=0;i<9;i++)pairMaxDiff=Math.max(pairMaxDiff,Math.abs(pExact.alloc[i].points-pApprox.alloc[i].points));
 assert.ok(pairMaxDiff<1e-9,'pairwise interaction fixture agrees with exact reference');
 approximationMaxDiff={arbitraryHigherOrderMaxAbsDiff:maxAbsDiff,pairwiseMaxAbsDiff:pairMaxDiff};
});

check('Taylor/Nico and offsetting Skat Pack portfolio validation from stored Gold receipt',()=>{
 const receipt=require(path.join(ROOT,'data/market-history/asset-lifecycle-gold.json'));
 const jtId='1394925696073072640',trades=receipt.skatPack.allTrades;
 const allocated=trades.filter(t=>Number.isFinite(t.eventual?.allocatedRegularWins));
 const jt=trades.find(t=>String(t.transactionId)===jtId);
 assert(jt&&receipt.jtNicoTrade,'Gold receipt contains JT/Nico trade and benchmark');
 const jtAlloc=jt.eventual.allocatedRegularWins;
 const others=allocated.filter(t=>String(t.transactionId)!==jtId);
 const sumAll=allocated.reduce((s,t)=>s+t.eventual.allocatedRegularWins,0);
 const sumOthers=others.reduce((s,t)=>s+t.eventual.allocatedRegularWins,0);
 close(sumAll,0,1e-9,'allocated trades reconcile to net zero regular win credit');
 close(sumOthers,-jtAlloc,1e-9,'offsetting non-JT trades sum to negative JT share');
 assert.equal(allocated.length,15);assert.equal(others.filter(t=>t.eventual.allocatedRegularWins<-1e-9).length,7);
 // Independent Taylor/Nico weekly reference.
 const weekly=receipt.jtNicoTrade.weekly;
 assert.equal(weekly.length,14);
 const changes=weekly.filter(w=>w.directReversal?.headOutcomeChanged||w.directReversal?.medianOutcomeChanged);
 const direct=weekly.reduce((s,w)=>s+(w.directReversal?.totalWinChange||0),0);
 const headChanged=weekly.filter(w=>w.directReversal?.headOutcomeChanged).length;
 const medianChanged=weekly.filter(w=>w.directReversal?.medianOutcomeChanged).length;
 const jointHead=weekly.reduce((s,w)=>s+(w.jointAllocation?.allocatedHead||0),0);
 const jointMedian=weekly.reduce((s,w)=>s+(w.jointAllocation?.allocatedMedian||0),0);
 const jointTotal=weekly.reduce((s,w)=>s+(w.jointAllocation?.allocatedTotalWins||0),0);
 const jointPoints=weekly.reduce((s,w)=>s+(w.jointAllocation?.allocatedPoints||0),0);
 assert.equal(changes.length,4);assert.equal(headChanged,3);assert.equal(medianChanged,2);
 assert.equal(direct,5);close(jointHead,3.3336247086247086,1e-9);close(jointMedian,2.0591491841491845,1e-9);
 close(jointTotal,5.392773892773893,1e-9);close(jointPoints,170.09960295260294,1e-9);
 close(jointTotal,jtAlloc,1e-12,'weekly joint total equals stored trade allocation');
 assert.equal(receipt.jtNicoTrade.directReversalEstimate.totalWins,5);
 close(receipt.jtNicoTrade.jointAllocationEstimate.totalAllocatedWinEquivalents,5.3928,5e-5);
 assert.equal(weekly.filter(w=>w.jointAllocation?.method!=='exact').length,14,'all Gold weeks use labeled approximation');
 assert(weekly.every(w=>w.jointAllocation?.jointTrades>=9&&w.jointAllocation?.jointTrades<=13));
 assert.notEqual(direct,jointTotal,'direct reversal and joint allocation remain distinct');
 const observed=receipt.jtNicoTrade.observed;
 assert.equal(observed.directGameLedgerSummary.net,5);
 assert.equal(observed.portfolioRecord.withHead-observed.portfolioRecord.withoutHead,-1);
 assert.equal(observed.portfolioRecord.withMedian-observed.portfolioRecord.withoutMedian,1);
 assert.equal(observed.portfolioRecord.withTotalWins,observed.portfolioRecord.withoutTotalWins);
 assert.equal(receipt.skatPack.summary.competitive.regularPortfolio.totalWins,0);
 close(receipt.skatPack.summary.competitive.regularPortfolio.weeks,14);
 // Every allocated trade side is present in the audit receipt; JT is material positive.
 const jtAudit=receipt.allocatedOutcomeAudit.trades.find(t=>t.transactionId===jtId);
 const skatSide=jtAudit.sides.find(s=>s.side===receipt.jtNicoTrade.skatSide);
 assert.equal(skatSide.team,'Skat Pack');close(skatSide.allocatedRegular,5.3928,5e-5);
 assert.equal(skatSide.directNet,5);assert.equal(skatSide.material,true);
 return {jtDirect:direct,jtJoint:jointTotal,jtHead:jointHead,jtMedian:jointMedian,othersSum:sumOthers,offsettingNegative:7,allAllocated:allocated.length};
});

check('overlap reporting and manager consumer expose interaction diagnostics',()=>{
 const row={id:'t1',g:{tx:{}},result:{
  direct:{weekly:[{year:2026,week:1,phase:'regular',kind:'head-to-head',actual:1,without:0},
   {year:2026,week:1,phase:'regular',kind:'median',actual:1,without:1}]},
  allocatedWeekly:[{year:2026,week:1,phase:'regular',method:'exact',jointTrades:2,head:.5,median:.25,totalWins:.75}]
 }};
 const ix=T.overlapInteraction([row],null,null);
 assert.equal(ix.pairedTradeWeeks,1);close(ix.standaloneSum,1);close(ix.jointSum,.75);close(ix.overlapAdjustment,-.25);
 assert.match(ix.note,/not causal/);assert.match(ix.note,/not be added to either measure/);
 const grade={tx:{transaction_id:'t1',season:'2026',created:Date.UTC(2026,7,17),roster_ids:['1','2']},created:Date.UTC(2026,7,17),
  teamA:{rosterId:'1',teamName:'Team A'},teamB:{rosterId:'2',teamName:'Team B'},valuedAt:'trade',fairness:{overallPct:5},
  toA:[{type:'player',id:'a',name:'A',value:100}],toB:[{type:'player',id:'b',name:'B',value:100}],
  gameLedger:{A:{weekly:[{year:2026,week:1,phase:'regular',kind:'head-to-head',actual:1,without:0},
   {year:2026,week:1,phase:'regular',kind:'median',actual:1,without:1}]}},
  realizedImprovement:{A:{weekly:[]}},
  allocatedOutcome:{A:{regular:{weeks:1,head:.5,median:.25,weekly:[{year:2026,week:1,phase:'regular',method:'exact',jointTrades:2,head:.5,median:.25,totalWins:.75}]}}},
  assetLineage:{A:{connection:{prior:[],links:[],mixed:[]}}}};
 const history=T.managerHistory([grade],[grade.tx],'1',null,null);
 assert.equal(history.interactions.pairedTradeWeeks,1);close(history.interactions.standaloneSum,1);close(history.interactions.jointSum,.75);
 assert.equal(history.interactions.weeks[0].trades,1);
 const managerHtml=T.managerHtml(history,{gradeHref:id=>'g#'+id,activityHref:id=>'a?'+id});
 assert(managerHtml.includes('Overlapping trades · standalone vs joint'));
 assert(managerHtml.includes('not a causal effect'));
 assert(!/undefined|NaN|Infinity/.test(managerHtml));
 const callers=fs.readFileSync(path.join(ROOT,'managers.html'),'utf8');
 assert(callers.includes('VaultTradeOutcomes.managerHtml(VaultTradeOutcomes.managerHistory('));
 assert(callers.includes('VaultTradeOutcomes.effectivenessHtml(g,details.dataset.side)'));
});

const receipt={
 schema:'vault50-competitive-impact-v1',generatedAt:new Date().toISOString(),
 scope:'Milestone 5 competitive impact: exact/approximate overlap allocation investigation, independent 4-team two-trade reference, Taylor/Nico and Skat Pack offsetting portfolio validation.',
 checks,
 reference:{
  fourTeamOverlap:{manager:'1',trades:['t1','t2'],with:{head:1,median:1,points:38},without:{head:0,median:0,points:11},
   portfolioDelta:{head:1,median:1,points:27},jointShares:{t1:{head:.5,median:.5,points:10},t2:{head:.5,median:.5,points:17}},
   standaloneReversalSums:{head:2,median:0},interactions:{headStandaloneExcess:1,medianJointExcess:1},
   note:'Standalone reversal sums double-count the head-to-head win (2 vs joint 1) and miss the jointly flipped median loss (0 vs joint 1). Joint Shapley allocates each flipped game once (1 head, 1 median).'},
  approximation:{fixture:'arbitrary 9-trade higher-order interaction table (not lineup-driven) vs pairwise-edge game',...approximationMaxDiff},
  taylorNico:{transactionId:'1394925696073072640',changedWeeks:4,headChangedWeeks:3,medianChangedWeeks:2,directWins:5,
   jointHead:3.3336247086247086,jointMedian:2.0591491841491845,jointTotal:5.392773892773893,jointPoints:170.09960295260294,
   allocatedAtTrade:5.392773892773893,offsettingNegativeTrades:7,nonJtAllocatedSum:-5.392773892773892,allAllocatedTrades:15,portfolioNet:0}
 },
 limitations:[
  'Exact Shapley is used for up to twelve active trades per manager-week (default); larger overlapping sets use the labeled deterministic balanced-order approximation, which reconciles totals but can differ from exact Shapley on higher-order non-symmetric interactions.',
  'The arbitrary 9-trade approximation fixture is not a lineup-driven game and only demonstrates the size of possible approximation error; the stored Gold Skat Pack receipt was generated under the earlier 8-trade limit, so its 9-13 trade weeks remain labeled approximate as a historical receipt.',
  'Manager portfolios are evaluated from each manager own point of view; the two sides of one trade can receive different joint shares because their overlapping trade sets differ.',
  'Direct reversal, joint allocation and portfolio reconciliation are counterfactual scenario estimates, not causal effects.',
  'Gold/Skat Pack is a selected real-league case, not representative population evidence.'
 ]
};
fs.writeFileSync(path.join(ROOT,'docs/audit/vault50/competitive-impact.json'),JSON.stringify(receipt,null,2)+'\n');
console.log('PASS Vault 5.0 competitive impact: '+checks.length+'/'+checks.length+' checks; receipt docs/audit/vault50/competitive-impact.json');
