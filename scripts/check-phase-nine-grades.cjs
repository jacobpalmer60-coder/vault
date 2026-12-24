'use strict';
const assert=require('node:assert/strict');
const path=require('node:path'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(path.join(__dirname,'../trade_grades.html'),'utf8');
function section(start,end){
  const i=html.indexOf(start),j=html.indexOf(end,i);
  assert.ok(i>=0&&j>i);
  return html.slice(i,j);
}
const Vault=require('./lib-market').loadVault();
Vault.tradeTitleOutlook=Vault.tradeStarterReturn=()=>null;
const context={Vault};
vm.runInNewContext([
  section('function completePrices(', 'const todayGrade ='),
  section('function capPct(', '// Same fairness bar'),
  section('function historicalPricePanel(', 'function renderGrade('),
  section('function competitiveTradeSummary(', 'function creditedProductionHtml(')
].join('\n'),context);
const {historicalPricePanel:panel,competitiveTradeSummary:summary,capPct}=context;
assert.equal(capPct(13.96),13);
assert.equal(capPct(200*(90-10)/(90+10)),160);
const x={provisional:{rosterBaseline:80,productionChange:{cover:1.5,reserve:-2}},rosterCredit:4,rosterComponents:{production:6,core:-3,draft:1,weights:{production:1}},timelineYears:[2027,2029],timelineCredit:6,
  timelineBasis:'window production',windowPartial:true,healthyDelta:0,rosterPartial:true};
const g={teamA:{teamName:'A <test>'},teamB:{teamName:'B'},valuedAt:'trade',dValueAdjA:10,dValueAdjAToday:90,
  toA:[{value:90}],toB:[{value:10}],historicalStrategy:{A:x}};
const h=panel(g);
assert.match(h,/A &lt;test&gt;/);
assert.match(h,/Production \+6.0 · core -3.0 · draft \+1.0 → \+4.0 index points · partial evidence/);
assert.match(h,/seasons 2027, 2029 · incomplete window/);
assert.match(h,/B · Historical strategy unavailable/);
assert.match(h,/0.0 points per week .*80.0 → 80.0/);
assert.match(h,/loss reduction · \+1.5 points per absence/);
assert.match(h,/-2.0 reserve credit/);
assert.doesNotMatch(h,/NaN|undefined/);
assert.match(panel({...g,historicalStrategy:{A:{...x,pickTrade:true}}}),/Asset timing only/);
assert.doesNotMatch(panel({...g,historicalStrategy:{A:{...x,pickTrade:true}}}),/seasons 2027/);
assert.match(panel({...g,historicalStrategy:null,historicalEvidence:{reason:'traded-player-no-prior-production'}}),/no usable prior production/);
for(const absent of [{anyMissingValue:true},{valuedAt:'today'},{tx:{_ownerAttributionUncertain:true}}])
  assert.doesNotMatch(panel({...g,...absent}),/Roster and Timeline evidence/);
assert.match(summary(g,'B'),/Market value at trade<[^>]+><strong[^>]*>-10<\/strong>/);
assert.match(summary(g,'B'),/Market value today<[^>]+><strong[^>]*>—<\/strong>/);
assert.match(summary({...g,dValueAdjA:null},'B'),/Market value at trade<[^>]+><strong[^>]*>—<\/strong>/);
assert.match(summary({...g,toAToday:g.toA,toBToday:g.toB},'A'),/Market value today<[^>]+><strong[^>]*>\+90<\/strong>/);
const modal={...context,window:{},outcomeEvidenceById:new Map([['t',{...g,tx:{transaction_id:'t'},valuedAt:'today'}]]),
  VaultTradeOutcomes:{comparisonHtml:()=>''},projectedImprovementHtml:()=>'<p>Outcomes</p>',
  assetLineageHtml:()=>'',gradeHash:()=>'',history:{replaceState(){}}};
Vault.popup=o=>{modal.content=o.html};
vm.runInNewContext(section('function showUnpricedOutcome(', 'function missingTradeRow(')+";showUnpricedOutcome('t')",modal);
assert.match(modal.content,/No reliable historical grade.*Outcomes/);
assert.doesNotMatch(modal.content,/Roster and Timeline evidence/);
console.log('PASS Trade Grades dated explanations, partial windows, sign, percent and missing-price safeguards');
