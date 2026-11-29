'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const c=fs.readFileSync(path.join(__dirname,'..','vault-core.js'),'utf8'),cut=(a,b)=>c.slice(c.indexOf(a),c.indexOf(b,c.indexOf(a)));
const Vault={gradedImprovement:()=>({label:'Value gained',tier:'slight',level:'good'})};
Object.assign(Vault,new Function('Vault','return ({'+cut('  historicalDisplayGrade(','  gradedImprovement(')+cut('  provisionalTradeScore(','  tradeImprovement(')+'})')(Vault));
const ctx={baseline:100,current:-10,remaining:.5,future:[10,20],hasPicks:true,pickShare:.5};
const r=Vault.provisionalTradeScore(0,{...ctx,mode:'rebuild'}),a=Vault.provisionalTradeScore(0,{...ctx,mode:'contend'}),f=Vault.provisionalTradeScore(0,{...ctx,mode:'flexible'});
assert.equal(r.rosterCredit,a.rosterCredit);assert.equal(r.rosterCredit,f.rosterCredit);
for(const v of [r,a,f])assert.ok(Math.abs(v.credit-Math.max(-40,Math.min(40,v.rosterCredit+v.timelineCredit)))<1e-8);
assert.ok(Math.abs(r.credit-40)<1e-8);assert.ok(Math.abs(a.credit-14)<1e-8);assert.equal(r.currentWeight,0);
assert.equal(Vault.historicalDisplayGrade({historicalStrategy:{A:{score:16,label:'Good'}}},'A').gradeBasis,'estimated strategy');
assert.equal(Vault.historicalDisplayGrade({valuedAt:'trade'},'A').score,null);
assert.equal(Vault.historicalDisplayGrade({valuedAt:'today'},'A').label,'Unavailable');
const stress=require('../trade-stress.js'),pick={season:2028,round:1,original:8,ktcTier:'mid',value:4482,tierPrices:{early:5175,mid:4482,late:4168},type:'pick'};
const team={plist:[],picks:[pick],opt:0},empty={plist:[],picks:[],opt:0};
const out=stress.evaluate({before:{A:team,B:empty},after:{A:empty,B:team},tradeA:[pick],tradeB:[],pick:stress.pickId(pick),tier:'early'});
assert.equal(out.tierQuote.value,5175);
for(const p of fs.readdirSync(path.join(__dirname,'..')).filter(x=>x.endsWith('.html'))){const s=fs.readFileSync(path.join(__dirname,'..',p),'utf8');for(const m of s.matchAll(/<script[^>]+src="vault-core\.js([^"]*)"/g))assert.equal(m[1],'?v=sitewide20261129',p);}
console.log('PASS shared roster/timeline decomposition, archetype, historical labels, exact tier stress and core cache versions');
