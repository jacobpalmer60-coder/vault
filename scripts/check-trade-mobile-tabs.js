#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'..','trade.html'),'utf8');
const ids=['teamImpact','stressWrap','seasonWrap','tradeDetails'];
for(const id of ids){
 assert.match(html,new RegExp('<details id="'+id+'"[^>]*>\\s*<summary\\b'),id+' has native accessible disclosure');
 assert.doesNotMatch(html,new RegExp('<details id="'+id+'"[^>]*\\bopen(?:\\s|>)'),id+' collapsed by default');
}
assert.ok(!html.includes('id="tradeTabs"'),'old mobile tabs removed');
assert.ok(!html.includes('id="quickAdd"'),'redundant league-wide search removed');
assert.ok(html.includes('id="coachLauncher"')&&html.includes("openCoach('best')"),'Coach still available');
assert.ok(html.includes('id="tradeVerdict"')&&html.includes('id="diffLabel"'),'persistent verdict present');
assert.ok(html.includes('teamImpactLedgerHtml(impactBySide[side])'),'both side cards share impact facts');
assert.ok(html.includes('VaultTradeImpact.explain(impactBySide[side], res.mode)'),'both team explanations share function');
assert.ok(html.includes('Vault.strategicBarsHtml'),'price, roster and timeline evidence preserved');
assert.ok(html.includes('renderTradeSelection(teamA, teamB)'),'selected assets render independently of verdict');
for(const id of ['giveA','giveB','addA','addB','teamA','teamB']){
 assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id+' appears once');
 assert.ok(html.indexOf('id="'+id+'"')<html.indexOf('id="tradeBar"'),id+' remains outside verdict');
}
for(let i=1;i<=4;i++){
 assert.ok(html.includes('data-wizard-panel="'+i+'"'),'guided panel '+i);
 assert.ok(html.includes('data-wizard-nav="'+i+'"'),'guided navigation '+i);
}
assert.ok(html.includes('wizardLimit()')&&html.includes('wizardOpenLoaded()'),'guarded steps and imported-offer review');
const begin=html.indexOf('function tradeTab(tab) {'),end=html.indexOf('function cornerstoneWarningsHtml',begin);
assert.ok(begin>0&&end>begin,'compatibility controller exists');
const panels=Object.fromEntries(ids.map(id=>[id,{open:false}]));
const document={getElementById:id=>panels[id]};
const ctx=vm.createContext({document});
vm.runInContext(html.slice(begin,end),ctx);
for(const [tab,id] of Object.entries({teams:'teamImpact',stress:'stressWrap',season:'seasonWrap',details:'tradeDetails'})){
 ctx.tradeTab(tab);assert.equal(panels[id].open,true,tab+' disclosure opens');
}
ctx.tradeTab('invalid');assert.ok(ids.every(id=>panels[id].open),'invalid input ignored');
ctx.tradeTab('verdict');assert.ok(ids.every(id=>!panels[id].open),'return to quick answer closes details');
console.log('PASS persistent verdict, native disclosures, Coach, nonduplicate search, compact editable builder and two-team explanations');
