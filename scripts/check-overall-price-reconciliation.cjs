#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../vault-core.js'),'utf8');
const end=source.indexOf('\n};',source.indexOf('const Vault ='));
assert.ok(end>0);
const V=vm.runInNewContext(source.slice(0,end+3)+'\nVault;',{console});
const Policy=require('../trade-policy.js');
const grade=(score,label)=>({score,label,ordinal:true,model:'provisional-pnd-v1',reason:'fixture',rosterCredit:4,timelineCredit:2});
const g=grade(15,'Good'),b=grade(-7,'Slight loss');
for(const [a,z,gap] of [[g,b,-3],[b,g,3],[b,b,0]]){
 const html=V.strategicBarsHtml({nameA:'Skat Pack',nameB:'Salt Factory',gradeA:a,gradeB:z});
 assert.ok(html.includes('data-overall-tier-gap="'+gap+'"'));
 assert.ok(html.includes('not measured benefit points'));
 assert.ok(html.includes('Equal tiers do not imply both teams benefit'));
}
assert.ok(!V.strategicBarsHtml({gradeA:g,gradeB:null}).includes('data-overall-tier-gap='));
const a=[{type:'player',name:'Eli Raridon',value:3184},{type:'pick',season:2027,round:4,tier:'late',value:1731},{type:'pick',season:2028,round:3,tier:'mid',value:2227}],c=[{type:'player',name:'Ollie Gordon II',value:3487}];
const k=V.consolidationAdjustment(a.map(x=>x.value),c.map(x=>x.value)),v=V.marketSideValues(a,c,{market:false}),audit=Policy.priceAudit(V,a,c);
assert.equal(v.rawA,7142);assert.equal(v.rawB,3487);
assert.ok(Math.abs(k.adjust2-1138)<5);
assert.ok(v.uncappedBonusB>3500);assert.ok(Math.abs(v.bonusB-k.adjust2)<1e-6);assert.ok(v.valueA-v.valueB>2500);
assert.ok(Math.abs(audit.market.signedPct)>40);assert.ok(Math.abs(audit.market.signedPct-audit.ktc.signedPct)<.1);
for(let i=0;i<500;i++){const a=Array.from({length:1+i%5},(_,j)=>({value:500+((i*317+j*1901)%9000)})),b=Array.from({length:1+(i+2)%4},(_,j)=>({value:500+((i*719+j*1237)%9000)}));const x=V.marketSideValues(a,b,{market:false}),y=V.marketSideValues(b,a,{market:false});assert.ok(Math.abs(x.valueA-y.valueB)<1e-6&&Math.abs(x.valueB-y.valueA)<1e-6);assert.ok(x.bonusA<=x.uncappedBonusA+1e-6&&x.bonusB<=x.uncappedBonusB+1e-6);}
const page=fs.readFileSync(path.join(__dirname,'../trade.html'),'utf8');
assert.ok(page.includes('Price disputed — review before accepting.'));
assert.ok(page.includes('${strategicSummary}<div id="verdictExplanation"></div>${conflictHtml}<details id="tradeOverviewExtras"'),'price conflict stays visible outside collapsed extras, alongside grades and bars');
assert.ok(page.indexOf('id="tradeBar"')<page.indexOf('id="rosterPanelA"'),'analysis precedes both roster panels');
console.log('PASS ordinal balance marker, missing evidence, screenshot package premium and visible disagreement disclosure');
