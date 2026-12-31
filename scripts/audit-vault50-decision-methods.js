#!/usr/bin/env node
'use strict';
/* Independent decision method, normalization and search-quality experiment.
   No production policy selected; full synthetic measured pool, explicit diagnostics. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {performance}=require('node:perf_hooks');
const C=require('../vault-contracts'),V=require('./lib-market').loadVault(),DI=require('../dynasty-intelligence');
const S=require('../strategy-engine')(V,C,{DynastyIntelligence:DI});
const P = (id, name, pos, age, ppg, value) => ({ id, name, pos, age, ppg, value, projected: true });
const K = (season, round, original, value) => ({ season, round, original, value, ktcRound: round, ktcTier: 'mid' });
const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX'];
const LEAGUE = { season: 2026, league_id: 'vault50-policy-audit', roster_positions: SLOTS.concat(Array(8).fill('BN')), scoring_settings: { rec: 1, pass_td: 4, rush_td: 6, rec_td: 6, bonus_rec_te: 0 } };
const COMPONENTS = ['lineup', 'depth', 'future', 'capital', 'youth', 'depreciation', 'undervalued'];
const round = (v, d = 4) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null;
const saturate = v => typeof v === 'number' ? v / (1 + Math.abs(v)) : v;
const logCurve = v => typeof v === 'number' ? Math.sign(v) * Math.log1p(Math.abs(v)) : v;
const weighted = (c, w, transform) => {
  let u = 0, missing = false;
  for (const k of COMPONENTS) {
    const v = c.components && c.components[k];
    if (typeof v !== 'number') { missing = true; continue; }
    u += (w[k] || 0) * transform(v);
  }
  return missing ? null : u;
};

const fairTeams = [
  { rosterId: 1, teamName: 'T1', ownerId: 'u1', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
    P('t1-qb0', 'T1 QB0', 'QB', 29, 20.4, 8160), P('t1-rb0', 'T1 RB0', 'RB', 23, 16.3, 6590), P('t1-rb1', 'T1 RB1', 'RB', 29, 8.2, 2790), P('t1-rb2', 'T1 RB2', 'RB', 25, 15.3, 5920), P('t1-wr0', 'T1 WR0', 'WR', 24, 9.2, 3940), P('t1-wr1', 'T1 WR1', 'WR', 23, 10.2, 4450), P('t1-wr2', 'T1 WR2', 'WR', 25, 13.9, 5430), P('t1-te0', 'T1 TE0', 'TE', 27, 6.4, 2480)
  ], picks: [K(2027, 1, 1, 3000)] },
  { rosterId: 2, teamName: 'T2', ownerId: 'u2', strategySeason: 2026, record: { wins: 7, losses: 5, ties: 0, fpts: 1480, fptsAgainst: 1450 }, plist: [
    P('t2-qb0', 'T2 QB0', 'QB', 29, 17.6, 7180), P('t2-rb0', 'T2 RB0', 'RB', 27, 7.8, 2970), P('t2-rb1', 'T2 RB1', 'RB', 29, 9.2, 3140), P('t2-rb2', 'T2 RB2', 'RB', 24, 12.1, 4960), P('t2-wr0', 'T2 WR0', 'WR', 28, 8.6, 3090), P('t2-wr1', 'T2 WR1', 'WR', 23, 7.8, 3610), P('t2-wr2', 'T2 WR2', 'WR', 29, 17.1, 5910), P('t2-te0', 'T2 TE0', 'TE', 30, 8.6, 2770)
  ], picks: [K(2027, 1, 2, 3000)] }
];

const peers=Array.from({length:6},(_,i)=>{
  const base=fairTeams[i%2],id=i+3;
  return {...base,rosterId:id,ownerId:'u'+id,teamName:'Peer '+id,
    plist:base.plist.map(p=>({...p,id:'peer'+id+'-'+p.id,name:'Peer '+id+' '+p.name,ppg:p.ppg*(.72+.10*i),value:Math.round(p.value*(.8+.08*i)),age:p.age+(i%3)-1})),
    picks:[K(2027,1,id,2000+i*400)]};
});
const levels={QB:12,RB:6,WR:6,TE:4};
const teams=[...fairTeams,...peers].map(t=>({...t,plist:t.plist.map(p=>({...p,vorp:p.ppg-levels[p.pos]}))}));
const base={teams,slots:SLOTS,league:LEAGUE,myRosterId:1,partnerRosterId:2,objective:'contend',recommendationMode:'balanced',objectivePolicy:'vault50-bounded-v1'};
const options={maxPerSide:1,maxPackageSize:1,weekly:false,deadlineMs:120000,maxEvaluations:1000,exhaustive:true,auditCandidates:true};
const exact=S.optimizeTrades({...base,options});
assert.equal(exact.search.searchComplete,true);
assert.equal(exact.search.evaluations,81);
assert.equal(exact.auditCandidates.length,81);
assert(!Object.hasOwn(S.optimizeTrades({...base,options:{...options,auditCandidates:false}}),'auditCandidates'));
const measured=exact.auditCandidates.filter(c=>c.evidenceComplete&&!c.outcomeVectorMissing&&Number.isFinite(c.utility));
const feasible=measured.filter(c=>c.market?.fairnessBucket==='Fair'&&c.partner.evidenceComplete&&c.partner.utility>.01&&c.modeEligible&&!c.hardGuardrail);
const dims=['lineupDelta','depthDelta','futureDelta','capitalDelta','youthDelta','marketValueDelta'];
const zero={key:'do-nothing',utility:0,partner:{utility:0},outcome:Object.fromEntries(dims.map(k=>[k,0])),rawComponents:Object.fromEntries(COMPONENTS.map(k=>[k,0]))};
const dom=(a,b,vec)=>{const x=vec(a),y=vec(b);return x.every((v,i)=>v>=y[i]-1e-9)&&x.some((v,i)=>v>y[i]+1e-9)};
const front=(rows,vec)=>rows.filter(x=>!rows.some(y=>y!==x&&dom(y,x,vec)));
const managerFront=front([...feasible,zero],c=>dims.map(k=>c.outcome[k])).filter(c=>c.key!==zero.key);
assert.deepEqual(managerFront.map(c=>c.key).sort(),exact.pareto.feasible.frontierKeys.slice().sort());
const both=feasible.filter(c=>c.utility>.02);
const utilityFront=front([...both,zero],c=>[c.utility,c.partner.utility]).filter(c=>c.key!==zero.key);
const order=(rows,score,secondary=()=>0)=>rows.map(c=>({key:c.key,manager:c.utility,partner:c.partner.utility,score:score(c),second:secondary(c)})).filter(c=>Number.isFinite(c.score)).sort((a,b)=>b.score-a.score||b.second-a.second||a.key.localeCompare(b.key));
const methods={
  managerFeasiblePareto:order(managerFront.filter(c=>c.utility>.02),c=>c.utility),
  mutualUtilityFrontier:order(utilityFront,c=>c.utility+c.partner.utility),
  maxMin:order(both,c=>Math.min(c.utility,c.partner.utility),c=>c.utility+c.partner.utility),
  lexicographicPartnerFirst:order(both,c=>c.partner.utility,c=>c.utility),
  lexicographicManagerFirst:order(both,c=>c.utility,c=>c.partner.utility),
  product:order(both,c=>c.utility*c.partner.utility)
};
for(const rows of Object.values(methods))for(const r of rows)assert(both.some(c=>c.key===r.key));
if(exact.recommendation.action==='trade')assert.equal(methods.managerFeasiblePareto[0].key,exact.alternatives[0].key);
const weights=exact.objective.weights;
const score=(c,transform)=>COMPONENTS.every(k=>Number.isFinite(c.rawComponents[k]))?COMPONENTS.reduce((sum,k)=>sum+weights[k]*transform(c.rawComponents[k],k,c),0):null;
const dist=Object.fromEntries(COMPONENTS.map(k=>[k,measured.map(c=>Math.abs(c.rawComponents[k])).filter(Number.isFinite)]));
const percentile=(v,k)=>{if(v===0)return 0;const xs=dist[k]; return xs.length?Math.sign(v)*(xs.filter(x=>x<Math.abs(v)).length+.5*xs.filter(x=>x===Math.abs(v)).length)/xs.length:NaN};
const metrics=S.assessLeague(teams,{slots:SLOTS,league:LEAGUE,weekly:false}).map(t=>t.metrics);
const before=metrics.find(m=>String(m.teamId)==='1');
const spread=fn=>{const v=metrics.map(fn).filter(Number.isFinite);if(v.length<4)return null;const mean=v.reduce((a,b)=>a+b,0)/v.length;const sd=Math.sqrt(v.reduce((a,b)=>a+(b-mean)**2,0)/(v.length-1));return sd>1e-9?sd:null};
const scales={lineup:spread(m=>m.lineupComplete?m.lineupPpg:null),depth:spread(m=>m.depth.complete?m.depth.reserve-.5*m.depth.loss:null),future:spread(m=>m.future.productionComplete?m.future.production:null),capital:spread(m=>m.capital.valueComplete?m.capital.knownValue:null),youth:spread(m=>m.age.complete?m.age.weighted:null),market:spread(m=>m.market.totalKnownValueComplete?m.market.totalKnownValue:null)};
const sat=v=>v/(1+Math.abs(v));
const leagueTransform=(v,k,c)=>{
  const a=c.afterMy;
  if(!a)return NaN;
  const numerator={lineup:c.outcome.lineupDelta,depth:c.outcome.depthDelta,future:a.future.production-before.future.production,capital:c.outcome.capitalDelta,youth:before.age.weighted-a.age.weighted,depreciation:v*Math.max(1000,before.market.totalKnownValue*.05),undervalued:v*Math.max(1000,before.market.totalKnownValue*.05)};
  const den=scales[k==='depreciation'||k==='undervalued'?'market':k];
  return Number.isFinite(numerator[k])&&Number.isFinite(den)?sat(numerator[k]/den):NaN;
};
const replacement=(v,k,c)=>k==='lineup'?Number.isFinite(before.replacementAdjusted)&&Number.isFinite(c.outcome.replacementAdjustedDelta)&&Math.abs(before.replacementAdjusted)>0?sat(c.outcome.replacementAdjustedDelta/Math.abs(before.replacementAdjusted)):NaN:sat(v);
const curves={linear:v=>v,bounded:sat,log:v=>Math.sign(v)*Math.log1p(Math.abs(v)),signedPercentile:percentile,leagueSpread:leagueTransform,replacementRelativeLineup:replacement};
// Compare sensitivity against exactly the same score/penalty as final ranking.
const strategic=S.optimizeTrades({...base,recommendationMode:'strategic',options});
const rankedStrategic=strategic.auditCandidates.filter(c=>c.modeEligible&&!c.hardGuardrail&&c.feasiblePareto&&c.utility>.02).sort((a,b)=>(b.utility-(b.partner.damagesPartner?.05:0))-(a.utility-(a.partner.damagesPartner?.05:0))||a.key.localeCompare(b.key));
assert.equal(rankedStrategic[0]?.key,strategic.alternatives[0]?.key);
if(rankedStrategic.length>1){const rank=c=>c.utility-(c.partner.damagesPartner?.05:0);assert(Math.abs(strategic.sensitivity.baselineMargin-(rank(rankedStrategic[0])-rank(rankedStrategic[1])))<.000011);}
const absent=S.optimizeTrades({...base,options:{...options,maxEvaluations:1,exhaustive:false},constraints:{protectPlayerKeys:fairTeams[0].plist.map(p=>'player:'+p.id),protectPickKeys:['pick:2027-1-1']}});
assert.equal(absent.recommendation.action,'do-nothing');assert.equal(absent.sensitivity.evaluated,false);assert.equal(absent.sensitivity.recommendationStable,null);assert.equal(absent.sensitivity.nearTie,null);
const tieTeams=structuredClone(teams);
tieTeams[1].plist.push({...tieTeams[1].plist.find(p=>p.id==='t2-wr2'),id:'t2-wr2-twin',name:'T2 WR2 twin'});
const tie=S.optimizeTrades({...base,teams:tieTeams,recommendationMode:'max-benefit',options});
assert.equal(tie.sensitivity.nearTie,true,'identical incoming twins yield near-tie ranking');
assert(tie.sensitivity.baselineMargin<=.01);
assert(fs.readFileSync(path.join(__dirname,'../strategy-ui.js'),'utf8').includes('data-sensitivity-near-tie="true"'));
const conflict=[{key:'manager-heavy',utility:.8,partner:{utility:.1}},{key:'equal',utility:.4,partner:{utility:.4}},{key:'partner-heavy',utility:.1,partner:{utility:.8}}];
const conflictMethods={maxMin:order(conflict,c=>Math.min(c.utility,c.partner.utility))[0].key,managerFirst:order(conflict,c=>c.utility)[0].key,partnerFirst:order(conflict,c=>c.partner.utility)[0].key};
assert.deepEqual(conflictMethods,{maxMin:'equal',managerFirst:'manager-heavy',partnerFirst:'partner-heavy'});
const norm=Object.fromEntries(Object.entries(curves).map(([k,fn])=>[k,order(both,c=>score(c,fn))]));
for(const c of measured.filter(c=>!c.hardGuardrail))assert(Math.abs(score(c,sat)-c.objectiveUtility)<.001,'bounded utility arithmetic');
assert(norm.replacementRelativeLineup.length>0,'explicit replacement fixture scores');
assert.equal(percentile(0,'lineup'),0);
assert.equal(percentile(-2,'lineup'),-percentile(2,'lineup'));
assert.equal(sat(-2),-2/3);
const run=(mode,limit,ms)=>{const t=performance.now();const r=S.optimizeTrades({...base,recommendationMode:mode,options:{...options,exhaustive:false,maxEvaluations:limit,deadlineMs:ms,auditCandidates:false}});return {elapsedMs:performance.now()-t,evaluations:r.search.evaluations,key:r.alternatives[0]?.key??'do-nothing',utility:r.alternatives[0]?.utility??0,front:r.pareto.feasible.frontierKeys,searchComplete:r.search.searchComplete}};
const fairKey='player:t1-wr2=>player:t2-wr2';
const referenceRow=exact.auditCandidates.find(c=>c.key===fairKey);
const stressRows=[];
function stress(label,mutate,extra={}){
 const t=structuredClone(teams);mutate(t);
 const result=S.optimizeTrades({...base,teams:t,options:{...options,...extra},proposed:{give:['player:t1-wr2'],get:['player:t2-wr2']}});
 const c=result.auditCandidates.find(x=>x.key===fairKey);
 assert(c,'proposed candidate captured in '+label);
 const row={label,action:result.recommendation.action,selectedKey:result.alternatives[0]?.key??null,evidenceComplete:c.evidenceComplete,market:c.market?.fairnessBucket??null,utility:c.utility,outcome:c.outcome,raw:c.rawComponents,guardrail:c.hardGuardrail,baselineDepth:result.assessment.myTeam.metrics.depth,baselineReplacementAdjusted:result.assessment.myTeam.metrics.replacementAdjusted};
 stressRows.push(row);return row;
}
const replacementShock=stress('replacement threshold +2 for WR',t=>{for(const x of t)for(const p of x.plist)if(p.pos==='WR')p.vorp-=2;});
assert.equal(replacementShock.outcome.lineupDelta,referenceRow.outcome.lineupDelta);
assert.notEqual(replacementShock.baselineReplacementAdjusted,before.replacementAdjusted);
const available=stress('incoming WR unavailable for both projected weeks',t=>{for(const x of t)for(const p of x.plist)p.avail='1'.repeat(18);t[1].plist.find(p=>p.id==='t2-wr2').avail='00'+'1'.repeat(16);},{weeks:[1,2]});
assert(available.outcome.lineupDelta!==referenceRow.outcome.lineupDelta||available.evidenceComplete===false);
const thin=stress('remove one reserve WR from own roster',t=>{t[0].plist=t[0].plist.filter(p=>p.id!=='t1-wr0');});
assert.notDeepEqual(thin.baselineDepth,exact.assessment.myTeam.metrics.depth,'reserve evidence changes even if trade delta cancels');
const aged=stress('incoming WR four years older',t=>{t[1].plist.find(p=>p.id==='t2-wr2').age+=4;});
assert.notEqual(aged.raw.future,referenceRow.rawComponents.future);

const comparisons=[];
for(const mode of ['balanced','strategic','max-benefit']){
 const ref=S.optimizeTrades({...base,recommendationMode:mode,options});
 const keys=new Set(ref.pareto.feasible.frontierKeys),best=ref.alternatives[0]?.utility??0;
 const point=(type,budget,ms)=>{const samples=[run(mode,budget,ms),run(mode,budget,ms),run(mode,budget,ms)].sort((a,b)=>a.elapsedMs-b.elapsedMs);const m=samples[1];return {type,budget,deadlineMs:ms,...m,utilityGap:best-m.utility,regret:Math.max(0,best-m.utility),selectedOnReferenceFrontier:m.key==='do-nothing'?null:keys.has(m.key),frontierRecall:keys.size?m.front.filter(k=>keys.has(k)).length/keys.size:null};};
 comparisons.push({mode,reference:{key:ref.alternatives[0]?.key??'do-nothing',best,frontier:keys.size,evaluations:ref.search.evaluations},runs:[point('equal-evaluation',16,120000),point('equal-evaluation',40,120000),point('equal-time',1000,30),point('equal-time',1000,100)]});
}
const report={schema:'vault50-decision-method-research-v1',generatedAt:new Date().toISOString(),fixture:'8 synthetic teams, 81 one-for-one packages, complete enumeration',counts:{measured:measured.length,feasible:feasible.length,managerFrontier:managerFront.length,mutualUtilityFrontier:utilityFront.length},methods,conflictMethods,sensitivity:{strategicMargin:strategic.sensitivity.baselineMargin,noRecommendation:absent.sensitivity,nearTie:tie.sensitivity,nearTieKeys:tie.alternatives.slice(0,2).map(x=>x.key)},normalization:norm,leagueScales:scales,fixtureReplacementLevels:levels,replacementBaseline:before.replacementAdjusted,stress:{baseline:referenceRow,outcomes:stressRows},comparisons,limitations:['Synthetic fixed pool; utilities are provisional and not interpersonal welfare or acceptance probabilities. The comparison uses the same market and evidence eligibility before selecting any alternative.','Signed percentile uses empirical magnitude ranks across the measured candidate pool, anchored at zero; it is candidate-set dependent. League spread uses sample SD of 8 pre-trade synthetic rosters, and simplified future/age/capital components; zero dispersion withholds scores. Replacement-relative substitutes only lineup component with synthetic fixture replacement-adjusted change / absolute baseline; the per-position levels are explicit assumed inputs. These are research alternatives, not production policies.','Three median-wall runs per mode/budget; timings depend on machine and cooperative deadlines. No larger-league or historical population claim.']};
fs.writeFileSync(path.join(__dirname,'../docs/audit/vault50/decision-method-research.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({counts:report.counts,methods:Object.fromEntries(Object.entries(methods).map(([k,v])=>[k,v[0]??null])),normalization:Object.fromEntries(Object.entries(norm).map(([k,v])=>[k,v[0]??null])),comparisons},null,2));
