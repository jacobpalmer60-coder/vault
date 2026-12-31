#!/usr/bin/env node
'use strict';
/* Vault 5.0 Milestone 4: independent trade-analytics reference checks.
   No network, no private data, no pricing or grading-weight changes. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const T=require('../trade-outcomes.js'),PP=require('../package-pricing.js'),Policy=require('../trade-policy.js');
const {loadVault}=require('./lib-market');
const V=loadVault();
const close=(got,want,eps=1e-9,msg='')=>assert.ok(Number.isFinite(got)&&Math.abs(got-want)<=eps,msg+' got '+got+' want '+want);
const P=(id,name,value)=>({type:'player',id,name,value});
const K=(id,name,value)=>({type:'pick',id,name,value,season:2027,round:1,original:'1'});
const checks=[];
const check=(name,fn)=>{fn();checks.push(name);console.log('PASS '+name);};

// One synthetic 2-for-1 where additive value and the official package curve point
// in opposite directions. Stored package fields are computed with Vault itself,
// exactly as gradeTrade stores them; the reference percentages are independent.
const toA=[P('1','Ace',4000),P('2','Side',1500)],toB=[P('3','Star',5000)];
const toAToday=[P('1','Ace',4500),P('2','Side',600)],toBToday=[P('3','Star',5200)];
const atPackage=V.marketSideValues(toB,toA,{market:false});
const todayPackage=V.marketSideValues(toBToday,toAToday,{market:false});
const atSigned=200*(atPackage.valueA-atPackage.valueB)/(atPackage.valueA+atPackage.valueB);
const todaySigned=200*(todayPackage.valueA-todayPackage.valueB)/(todayPackage.valueA+todayPackage.valueB);
const trade={
 tx:{transaction_id:'trade-1',season:2026,created:Date.UTC(2026,7,17)},created:Date.UTC(2026,7,17),
 teamA:{rosterId:'1',teamName:'Team A'},teamB:{rosterId:'2',teamName:'Team B'},
 valuedAt:'trade',anyMissingValue:false,
 toA,toB,toAToday,toBToday,
 signedPctDiff:atSigned,dValueAdjA:atPackage.valueB-atPackage.valueA,
 todaySignedPctDiff:todaySigned,dValueAdjAToday:todayPackage.valueB-todayPackage.valueA,
 fairness:{overallPct:Math.abs(atSigned)},bucket:'Lopsided',
 gameLedger:{A:{weekly:[]},B:{weekly:[]}},
 realizedImprovement:{weeks:0},allocatedOutcome:{}
};
const audit=T.tradeAudit(trade),a=audit.sides.A,b=audit.sides.B;

check('three horizons separate decision-time, post-trade and today without lookahead',()=>{
 // Independent additive references from the stored asset arrays.
 close(a.decisionTime.additive.received,5500);close(a.decisionTime.additive.sent,5000);
 close(a.decisionTime.additive.edge,500);
 close(a.decisionTime.additive.pct,200*(5500-5000)/(5500+5000));
 // Package orientation: positive favors this team's haul.
 close(a.decisionTime.package.edge,-(atPackage.valueA-atPackage.valueB));
 close(a.decisionTime.package.pct,-200*(atPackage.valueA-atPackage.valueB)/(atPackage.valueA+atPackage.valueB));
 close(b.decisionTime.additive.edge,-500);
 close(b.decisionTime.package.pct,-a.decisionTime.package.pct);
 assert.equal(a.decisionTime.agreement.directionAgrees,false);
 assert.equal(a.decisionTime.agreement.material,true,'additive +9.52% and package -16.75% disagree materially');
 assert.equal(a.decisionTime.officialGradeBucket,'Lopsided');
 // Today's values are computed independently even with different prices.
 close(a.today.additive.received,5100);close(a.today.additive.sent,5200);
 close(a.today.additive.edge,-100);
 close(a.today.package.pct,-200*(todayPackage.valueA-todayPackage.valueB)/(todayPackage.valueA+todayPackage.valueB));
 close(a.change.additiveEdge,-600);
 close(a.change.packagePct,a.today.package.pct-a.decisionTime.package.pct);
 // Mutating today's marks must not change decision-time evidence.
 const mutated=JSON.parse(JSON.stringify(trade));
 mutated.toAToday=[P('1','Ace',9999)];mutated.toBToday=[P('3','Star',1)];
 mutated.todaySignedPctDiff=99;mutated.dValueAdjAToday=123456;
 const mut=T.tradeAudit(mutated).sides.A;
 assert.deepEqual(mut.decisionTime,a.decisionTime,'decision time must not use post-trade marks');
 assert.deepEqual(mut.observed,a.observed,'observed after must not depend on today marks');
 close(mut.today.additive.received,9999);
});

check('missing trade-date prices leave decision-time unknown while today remains available',()=>{
 const currentOnly={...trade,valuedAt:'today',anyMissingValue:true,toA:toAToday,toB:toBToday,
  signedPctDiff:undefined,dValueAdjA:undefined,marketReturn:null,fairness:{overallPct:Math.abs(todaySigned)},bucket:'Fair'};
 const side=T.tradeAudit(currentOnly).sides.A;
 assert.equal(side.decisionTime.available,false);
 assert.equal(side.decisionTime.additive.edge,null);assert.equal(side.decisionTime.package.pct,null);
 assert.equal(side.decisionTime.officialFairnessPct,null,'today grade must not masquerade as decision time');
 assert.equal(side.decisionTime.officialGradeBucket,null);
 assert.equal(side.today.available,true);
 close(side.today.additive.edge,-100);
 close(side.today.package.pct,-200*(todayPackage.valueA-todayPackage.valueB)/(todayPackage.valueA+todayPackage.valueB));
 assert.equal(side.today.storedPriceOnlyFairnessPct,Math.abs(todaySigned));
 assert.equal(side.today.receivedChange,null);
 const r=T.sideResult(currentOnly,'A');
 assert.equal(r.initial,null,'no decision-time additive edge');
 assert.equal(r.swing,null,'no swing without decision-time edge');
 assert.equal(r.receivedValue,null);assert.equal(r.receivedNow,5100,'today value available');
 assert.equal(r.current,-100,'today additive edge available');
 const html=T.comparisonHtml(currentOnly);
 assert(!/undefined|NaN|Infinity/.test(html),'no non-finite text with unknown decision-time evidence');
 assert(html.includes('Decision time')&&html.includes('Today'));
});

check('proposed and completed trade price bases agree with Vault and package pricing',()=>{
 const pa=Policy.priceAudit(V,toA,toB),pb=Policy.priceAudit(V,toB,toA);
 close(a.decisionTime.additive.pct,pa.additive.signedPct,1e-9,'completed additive equals proposed additive');
 close(a.decisionTime.package.pct,pa.package.signedPct,1e-9,'completed package equals proposed package');
 close(pb.package.signedPct,-pa.package.signedPct,1e-9,'A/B mirror symmetry');
 close(pb.additive.signedPct,-pa.additive.signedPct,1e-9,'A/B additive symmetry');
 assert.equal(pa.directionAgrees,false);
 close(pa.concentration.A.hhi,(4000/5500)**2+(1500/5500)**2,1e-12);
 close(pa.concentration.B.topSharePct,100,1e-12);
 const today=Policy.priceAudit(V,toAToday,toBToday);
 close(a.today.additive.pct,today.additive.signedPct,1e-9,'today additive equals proposed today additive');
 close(a.today.package.pct,today.package.signedPct,1e-9,'today package equals proposed today package');
});

check('package concentration, draft capital and unknown propagation match independent reference',()=>{
 const assets=[P('p1','Player One',4000),P('p2','Player Two',1500),K('k1','2027 1st',500)];
 const m=T.packageMix(assets),p=PP.mix(assets),q=Policy.mix(assets);
 assert.deepEqual(m,p,'trade-outcomes and package-pricing mix agree');
 assert.deepEqual(m,q,'trade-policy mix agrees');
 const total=6000,shares=[4000/total,1500/total,500/total];
 close(m.total,total);close(m.playerValue,5500);close(m.pickValue,500);
 close(m.pickSharePct,100*500/6000);close(m.topSharePct,100*4000/6000);
 close(m.hhi,shares.reduce((s,x)=>s+x*x,0),1e-12);
 assert.equal(m.largest.name,'Player One');assert.equal(m.playerCount,2);assert.equal(m.pickCount,1);
 const unknown=T.packageMix([P('p1','Player One',4000),P('p2','Player Two',0),K('k1','2027 1st',500)]);
 assert.equal(unknown.valueKnown,false);assert.equal(unknown.count,3);assert.equal(unknown.pickCount,1);
 assert.equal(unknown.total,null);assert.equal(unknown.hhi,null,'zero/missing price is not a zero-value asset');
 const risk=T.tradeRisk({...trade,toA:[P('1','Ace',4000),K('k1','2027 1st',500)],toB:[P('3','Star',5000)]},'A');
 assert.equal(risk.atTrade.available,true);
 assert.equal(risk.atTrade.draftCapital.netPicks,1);
 close(risk.atTrade.draftCapital.netPickValue,500-0);
 close(risk.atTrade.concentration.receivedHhi,(4000/4500)**2+(500/4500)**2,1e-12);
 const todayRisk=T.tradeRisk(trade,'A');
 assert.equal(todayRisk.today.available,true);
 assert.equal(todayRisk.today.draftCapital.picksReceived,0);
});

check('priceAudit withholds price reads when any asset value is missing or zero',()=>{
 const known=Policy.priceAudit(V,[P('a','Known A',1000)],[P('b','Known B',900)]);
 assert.equal(known.priced,true);assert.ok(Number.isFinite(known.market.signedPct));
 const missing=Policy.priceAudit(V,[P('a','Known A',1000),{type:'player',id:'x',name:'Unknown',value:null}],[P('b','Known B',900)]);
 assert.equal(missing.priced,false);assert.equal(missing.missingA,1);assert.equal(missing.missingB,0);
 assert.equal(missing.listed.signedPct,null);assert.equal(missing.market.signedPct,null);
 assert.equal(missing.additive.signedPct,null);assert.equal(missing.package.signedPct,null);
 assert.equal(missing.materialDisagreement,null);assert.equal(missing.ktc,null);
 const zero=Policy.priceAudit(V,[P('a','Known A',1000)],[{type:'player',id:'z',name:'Zero',value:0}]);
 assert.equal(zero.priced,false);assert.equal(zero.missingB,1);assert.equal(zero.market.signedPct,null);
 const reversed=Policy.priceAudit(V,[P('b','Known B',900)],[P('a','Known A',1000)]);
 close(reversed.market.signedPct,-known.market.signedPct,1e-9,'known reversal symmetry');
});

check('decision-time strategy and observed outcomes stay distinct',()=>{
 const withStrategy={...trade,historicalStrategy:{A:{mode:'contend',healthyDelta:2.5,depthCredit:.5,label:'Good',tier:'good',estimatedHistorical:true,
  provisional:{lineupNow:2.5,rosterNow:3,current:2.75,future:[3,3.1],pickShare:.2,hasPicks:true,productionChange:{cover:1.2,reserve:.4,partial:false}}},
  B:{mode:'rebuild',healthyDelta:-2}}};
 const one=T.tradeAudit(withStrategy).sides.A;
 assert.equal(one.decisionTime.strategicUsefulness.mode,'contend');
 close(one.decisionTime.strategicUsefulness.healthyLineupDelta,2.5);
 close(one.decisionTime.depth.cover,1.2);
 close(one.decisionTime.rosterConstruction.current,2.75);
 assert.deepEqual(one.decisionTime.rosterConstruction.future,[3,3.1]);
 const changed={...withStrategy,realizedImprovement:{weeks:3,A:{deltaPpg:9},B:{deltaPpg:-9}},gameLedger:{A:{weekly:[{year:2026,week:1,phase:'regular',kind:'head-to-head',actual:1,without:0}]},B:{weekly:[]}}};
 const two=T.tradeAudit(changed).sides.A;
 assert.deepEqual(two.decisionTime,two.decisionTime);
 assert.deepEqual(two.decisionTime.strategicUsefulness,one.decisionTime.strategicUsefulness,'observed outcomes do not rewrite decision time');
 assert.equal(two.decisionTime.available,true);
 assert.equal(two.observed.lineupDeltaPpg,9);
 assert.equal(two.observed.directReversal.net,1);
 assert.equal(two.observed.directReversal.games,1);
 assert.equal(T.tradeAudit(trade).sides.A.observed.lineupDeltaPpg,null,'no realized improvement stays unknown');
});

check('production consumers render the three horizons and package mix cleanly',()=>{
 const html=T.comparisonHtml(trade),eff=T.effectivenessHtml(trade,'A');
 for(const text of ['Three horizons · decision time, observed, today','Decision time · only trade-date evidence','Observed afterward · counterfactual estimates','Today · current marks, unrealized','Official package edge at trade','Package mix at trade','bases disagree in direction']){
  assert(html.includes(text),'comparisonHtml missing '+text);
 }
 assert(eff.includes('Official package edge at trade'));assert(eff.includes('Package mix at trade'));
 assert(!/undefined|NaN|Infinity/.test(html)&&!/undefined|NaN|Infinity/.test(eff));
 const grades=fs.readFileSync(path.join(ROOT,'trade_grades.html'),'utf8');
 assert(grades.includes('VaultTradeOutcomes.comparisonHtml(g)'),'trade grades consumes comparisonHtml');
 const grade=fs.readFileSync(path.join(ROOT,'grade.html'),'utf8');
 assert(grade.includes('VaultPackagePricing.mix(send)')&&grade.includes('data-package-mix'),'grade page consumes package mix');
 for(const [file,txt] of [['trade_grades.html',grades],['grade.html',grade],['managers.html',fs.readFileSync(path.join(ROOT,'managers.html'),'utf8')]]){
  for(const m of txt.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new Function(m[1]);
 }
 const managers=fs.readFileSync(path.join(ROOT,'managers.html'),'utf8');
 assert(managers.includes('VaultTradeOutcomes.effectivenessHtml')&&managers.includes('VaultTradeOutcomes.managerHtml'),'managers page consumes shared outcome engine');
});

check('overlap interaction reporting separates standalone and joint counterfactuals',()=>{
 const row=(id,directWins,jointWins,method)=>({id,g:{tx:{}},result:{
  direct:{weekly:[{year:2026,week:1,phase:'regular',kind:'head-to-head',actual:directWins,without:0},{year:2026,week:1,phase:'regular',kind:'median',actual:0,without:0}]},
  allocatedWeekly:[{year:2026,week:1,phase:'regular',method,jointTrades:2,head:jointWins,median:0,totalWins:jointWins}]
 }});
 const rows=[row('a',1,.5,'exact'),row('b',0,.25,'approx')];
 const ix=T.overlapInteraction(rows,null,null);
 assert.equal(ix.pairedTradeWeeks,2);
 close(ix.standaloneSum,1);close(ix.jointSum,.75);close(ix.overlapAdjustment,-.25);
 assert.equal(ix.weeks.length,1);assert.equal(ix.weeks[0].trades,2);assert.equal(ix.weeks[0].approximate,true);
 const regular={weekly:[{year:2026,week:1,tradeIds:['a','b'],head:.5,median:0,with:{head:1,median:1},without:{head:0,median:1},hasMedian:true}]};
 const recon=T.overlapInteraction(rows,regular,null).reconciliation;
 assert.equal(recon.weeksChecked,1);close(recon.maxAbsResidual,.25);assert.equal(recon.allWithinTolerance,false);
 const goodRows=[row('a',1,.35,'exact'),row('b',0,.15,'exact')];
 const good=T.overlapInteraction(goodRows,regular,null).reconciliation;
 assert.equal(good.weeksChecked,1);assert.equal(good.allWithinTolerance,true);close(good.maxAbsResidual,0);
 const empty=T.overlapInteraction([],null,null);
 assert.equal(empty.standaloneSum,null);assert.equal(empty.overlapAdjustment,null);
});

check('legacy trade policy decisions remain unchanged',()=>{
 assert.equal(Policy.receiverDecision({will:100,ask:90,drops:0,level:'good'}).accepts,true);
 assert.equal(Policy.receiverDecision({will:100,ask:90,drops:0,level:'bad'}).gradeConflict,true);
 const pa=Policy.priceAudit(V,toA,toB);
 assert.equal(pa.primaryBasis,'vault-recalibrated-vba');
 assert.equal(pa.historicalCurveOnly,false);
 assert.equal(pa.materialDisagreement,pa.divergencePct>=15);
});

const receipt={
 schema:'vault50-trade-analytics-v1',generatedAt:new Date().toISOString(),
 scope:'Milestone 4 trade analytics: decision-time vs observed vs today, additive vs official package price basis, package concentration and draft capital, overlap reporting.',
 checks,
 reference:{
  syntheticTrade:[
   {side:'A',additiveEdgeAtTrade:500,additivePctAtTrade:200*(5500-5000)/10500,packagePctAtTrade:a.decisionTime.package.pct,packageEdgeAtTrade:a.decisionTime.package.edge,
    additiveEdgeToday:-100,packagePctToday:a.today.package.pct,todayPackageSignedPct:-todaySigned},
   {side:'B',additiveEdgeAtTrade:-500,packagePctAtTrade:b.decisionTime.package.pct}
  ],
  proposedCompletedParity:{additiveAbsDiff:Math.abs(a.decisionTime.additive.pct-Policy.priceAudit(V,toA,toB).additive.signedPct),
   packageAbsDiff:Math.abs(a.decisionTime.package.pct-Policy.priceAudit(V,toA,toB).package.signedPct)},
  packageMix:{total:6000,pickSharePct:100*500/6000,topSharePct:100*4000/6000,hhi:(4000/6000)**2+(1500/6000)**2+(500/6000)**2}
 },
 limitations:[
  'Historical strategy evidence is a reconstructed pre-trade estimate, not an archived forecast; absent roster snapshots stay unavailable.',
  'Official package-basis today fields use Vault stored todaySignedPctDiff/dValueAdjAToday; additive sums use stored toAToday/toBToday asset values.',
  'Concentration (HHI/top share) describes the traded package only, not the manager full roster or portfolio.',
  'Opportunity cost counts additive value surrendered at trade; comparable alternatives and willingness are unobserved.',
  'UI changes were not browser-verified in this environment.'
 ]
};
fs.writeFileSync(path.join(ROOT,'docs/audit/vault50/trade-analytics.json'),JSON.stringify(receipt,null,2)+'\n');
console.log('PASS Vault 5.0 trade analytics: '+checks.length+'/'+checks.length+' checks; receipt docs/audit/vault50/trade-analytics.json');
