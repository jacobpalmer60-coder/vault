'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),api=require('../trade-outcomes.js');
const g=(year,week,actual,without,kind='head-to-head',phase='regular')=>({year,week,actual,without,kind,phase});
const games=[g(2025,3,1,0),g(2025,3,1,.5,'median'),g(2025,4,0,1),g(2025,4,0,1),g(2026,1,1,0),g(2026,1,1,0,'median')];
assert.equal(api.summarize(games).games,5);assert.equal(api.summarize(games).net,2.5);
assert.deepEqual(api.weeklySeries(games).map(w=>w.cumulative),[1.5,.5,2]);
assert.equal(api.summarize([g(2025,3,1,0),g(2025,3,0,1)]),null);
assert.equal(api.summarize([g(2025,3,null,1)]),null);
const weekly=(year,week,head,without,median=1,medWithout=0)=>({year,week,hasMedian:true,with:{head,median},without:{head:without,median:medWithout}});
const regular={weekly:[weekly(2026,4,1,0),weekly(2026,5,0,1),weekly(2025,13,1,1)],byTrade:{'101':{weeks:2,head:.5,median:.5},'102':{weeks:1,head:0,median:1}}},
playoffs={weekly:[{...weekly(2026,16,1,0),championship:true}],byTrade:{'102':{weeks:1,head:1,titleWeeks:1,titleHead:1}}};
assert.equal(api.summarize(api.portfolioGames(regular,playoffs)).games,7);assert.equal(api.summarize(api.portfolioGames(regular,playoffs)).titleNet,1);
const player=(id,name,value)=>({id,type:'player',name,value});
const t=(id,year,at,owner='9')=>({tx:{transaction_id:id,season:String(year),created:at,roster_ids:[owner,'2']},created:at,teamA:{rosterId:owner,teamName:'Skat <Pack>'},teamB:{rosterId:'2',teamName:'Salt Factory'},valuedAt:'trade',fairness:{overallPct:5},toA:[player('1','Rice',500)],toB:[player('2','Charbonnet',600)],gameLedger:{A:{weekly:[g(year,4,1,0)]}},marketReturn:{A:{edgeNow:-300,swing:-200},B:{edgeNow:300,swing:200}},allocatedOutcome:{A:{regular:{weeks:1,head:.5,median:0}}},assetLineage:{A:{connection:{prior:[],links:[],mixed:[]}}}});
const a=t('101',2025,10),b=t('102',2026,20),c=t('103',2026,30),foreign=t('104',2026,40,'8');
a.assetLineage.A.connection.links=[{id:'102:9',kind:'trade'}];b.assetLineage.A.connection.prior=[{id:'101:9',kind:'trade'}];b.assetLineage.A.connection.links=[{id:'103:9',kind:'trade'},{id:'104:8',kind:'trade'}];b.assetLineage.A.connection.mixed=[{id:'103:9'}];c.anyMissingValue=true;
const h=api.managerHistory([a,b,c,foreign,a],[a.tx,b.tx,c.tx,foreign.tx,{transaction_id:'105',season:'2026',created:50,roster_ids:['9','3']},{transaction_id:'106',season:'2026',created:60,roster_ids:['9'],_ownerAttributionUncertain:true}],9,regular,playoffs);
assert.equal(h.rows.length,4);assert.deepEqual(h.seasons.map(x=>x.year),[2026,2025]);assert.equal(h.chains.length,1);assert.equal(h.chains[0].rows.length,3);assert.equal(h.chains[0].edges.length,2);assert.equal(h.chains[0].share,3);assert.equal(h.chains[0].covered,2);assert(h.chains[0].edges.some(e=>e.mixed));assert.equal(h.rows.find(r=>r.id==='103').result.initial,null);
const h2=api.managerHistory([a,b,c,foreign],[a.tx,b.tx,c.tx,foreign.tx],'8',null,null);assert.equal(h2.rows.length,1);assert.equal(h2.chains.length,0);
const x=api.sideResult(a,'A');assert.equal(x.initial,-100);assert.equal(x.direct.net,1);assert.equal(x.share.total,.5);assert.equal(x.swing,-200);
assert.equal(api.sideResult({...a,tx:{...a.tx,_ownerAttributionUncertain:true}},'A').direct,null);
a.marketTiming={A:[{id:'1',base:{value:500},prior30:-10,horizons:[{days:7,mature:true,value:{value:600}},{days:30,mature:true,value:null},{days:90,mature:false}]}],B:[{id:'2',base:{value:600},prior30:10,horizons:[{days:7,mature:true,value:{value:500}},{days:30,mature:true,value:{value:500}},{days:90,mature:false}]}]};
const ti=api.tradeTiming(a);assert(Math.abs(ti.momentum[0]+10)<1e-9);assert(ti.horizons[0].swing>0);assert.equal(ti.horizons[1].swing,null);assert.equal(ti.horizons[2].mature,false);
assert.equal(api.tradeTiming({...a,toA:[{type:'pick'}]}),null);
const html=api.comparisonHtml(a);assert(html.includes('Skat &lt;Pack&gt;'));assert(html.includes('Actual covered record'));assert(html.includes('Pending'));assert(html.includes('gave up market value'));
const mgr=api.managerHtml(h,{gradeHref:id=>'grade#'+id,activityHref:id=>'activity?q='+id});assert(mgr.includes('2026 · 3 recorded trades'));assert(mgr.includes('grade#101'));assert(mgr.includes('activity?q=105'));assert(mgr.includes('mixed proceeds'));assert(mgr.includes('Running net'));
for(const p of ['trade_grades.html','managers.html']){
 const html=fs.readFileSync(path.join(__dirname,'..',p),'utf8');
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new Function(m[1]);
 assert(html.includes('trade-outcomes.js?v='));
}
console.log('PASS universal outcomes: weekly records, ties/median, season resets, playoffs, duplicate/conflicting evidence, unknowns, connected chains, timing, both pages parse.');

const audit = require('../manager-audit.js');
const report = audit({
  teams:[a.teamA], allGraded:[a,b,c,foreign,a],
  tradeActivity:[a.tx,b.tx,c.tx,foreign.tx,{transaction_id:'106',roster_ids:[9],_ownerAttributionUncertain:true}],
  managerPortfolio:new Map([['9',regular]]), managerPlayoffPortfolio:new Map([['9',playoffs]]),
  weekErrors:[{season:2026,weeks:[6]}]
},9,api);
assert.match(report,/Attributed trades: 3/);
assert.match(report,/102 → 103 \(mixed\)/);
assert.match(report,/106 \| uncertain ownership/);
assert.match(report,/Missing transaction weeks 2026: 6/);
assert.match(report,/Playoffs \| 16/);
assert.doesNotMatch(report,/\| 104\b|NaN|undefined/);
console.log('PASS manager audit export across seasons, partial evidence and mixed chains');
