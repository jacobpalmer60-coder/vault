#!/usr/bin/env node
'use strict';
/* Vault 4.2 comparable local benchmark (Vault 4.1 baseline vs current).
   - page payload bytes: Vault 4.0 baseline (git ref main) vs this working tree
   - JS compile and JSON parse timings: baseline vs current shared files
   - synthetic 32-team league: draft model, activity feed, league summary, roster construction, HTML render
   - live Gold/historical request, runtime, memory and cache measurements copied from validation receipts
   Run: node scripts/benchmark-vault42.cjs [baselineRef] (default: main) */
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{performance}=require('node:perf_hooks');
const ROOT=path.join(__dirname,'..');
const BASELINE=process.argv[2]||'main';
const OUT=path.join(ROOT,'docs/audit/vault42/benchmarks.json');
const gitFile=(ref,file)=>{try{return execFileSync('git',['show',ref+':'+file],{cwd:ROOT,maxBuffer:30e6}).toString()}catch{return null}};
const loadRefModule=(ref,file)=>{const code=gitFile(ref,file);if(!code)return null;const m={exports:{}};try{new Function('module','exports',code)(m,m.exports);return m.exports}catch{return null}};
const median=a=>{const s=[...a].sort((x,y)=>x-y),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2};
const round=(x,d=3)=>x==null?null:+x.toFixed(d);
function time(fn,iterations=25){for(let i=0;i<3;i++)fn();const t=[];for(let i=0;i<iterations;i++){const s=performance.now();fn();t.push(performance.now()-s)}return round(median(t))}
const PAGES=['draft.html','activity.html','trade_grades.html','managers.html','trade.html','today.html','team-analyzer.html'];
function assetRefs(html){return [...new Set([...html.matchAll(/(?:src|href)="([^"?#]+\.(?:js|css))(?:\?[^"]*)?"/g)].map(m=>m[1].replace(/^\.\//,'')).filter(x=>!x.startsWith('http')))]}
function payloadFor(page,current){
  const html=current?fs.readFileSync(path.join(ROOT,page),'utf8'):gitFile(BASELINE,page);
  if(html==null)return null;
  const refs=assetRefs(html);let assetBytes=0,missing=[];
  for(const ref of refs){
    const buf=current?(fs.existsSync(path.join(ROOT,ref))?fs.readFileSync(path.join(ROOT,ref)):null):(()=>{const v=gitFile(BASELINE,ref);return v==null?null:Buffer.from(v)})();
    if(buf)assetBytes+=buf.length;else missing.push(ref);
  }
  return {htmlBytes:Buffer.byteLength(html),assetCount:refs.length,assetBytes,totalBytes:Buffer.byteLength(html)+assetBytes,missingAssets:missing};
}
const pagePayload={};
for(const page of PAGES)pagePayload[page]={before:payloadFor(page,false),after:payloadFor(page,true)};
const COMPILE_FILES=['vault-core.js','draft-center.js','activity.js','dynasty-intelligence.js','asset-lifecycle.js'];
const compile={};
for(const file of COMPILE_FILES){
  const cur=fs.readFileSync(path.join(ROOT,file),'utf8'),before=gitFile(BASELINE,file);
  compile[file]={bytesBefore:before?Buffer.byteLength(before):null,bytesAfter:Buffer.byteLength(cur),compileMsBefore:before?time(()=>new Function(before),20):null,compileMsAfter:time(()=>new Function(cur),20)};
}
const parse={};
for(const file of ['data/market-history/asset-lifecycle-gold.json','data/market-history/dynasty-intelligence-live-validation.json','data/rookie-production/2023.json']){
  const full=path.join(ROOT,file);if(!fs.existsSync(full))continue;
  const text=fs.readFileSync(full,'utf8');
  parse[file]={bytes:Buffer.byteLength(text),parseMs:time(()=>JSON.parse(text),60)};
}
// Synthetic large league: 32 teams, four future seasons, deep rosters and a busy transaction feed.
const DraftOrder=require('../draft-rules.js'),Activity=require('../activity-model.js'),LI=require('../league-intelligence.js'),DI=require('../dynasty-intelligence.js');
const posList=['QB','RB','RB','WR','WR','WR','TE','FLEX','FLEX','SUPER_FLEX','BN'];
const teams=Array.from({length:32},(_,i)=>{
  const rosterId=i+1,plist=Array.from({length:24},(_,j)=>({id:String(rosterId*100+j),name:'Player '+rosterId+'-'+j,pos:['QB','RB','WR','TE','WR','RB'][j%6],value:Math.max(50,Math.round(7000/(j+1)+((rosterId*37+j*53)%600))),age:21+(j*7+rosterId)%12,ppg:8+((j*11+rosterId)%80)/5}));
  plist.sort((a,b)=>b.value-a.value);
  const lineup=[];posList.slice(0,10).forEach((slot,k)=>lineup.push({...plist[k],slot,id:plist[k].id,ppg:plist[k].ppg,vorp:(k===0?-1.2:2.5+k/10)}));
  const picks=[];for(const season of [2027,2028,2029,2030])for(let r=1;r<=4;r++)picks.push({season,round:r,original:rosterId,value:Math.max(100,Math.round(6200/Math.pow(r,1.55)+((rosterId*29+r*71)%180)))});
  const starterPpg=lineup.reduce((n,p)=>n+p.ppg,0),playerValue=plist.reduce((n,p)=>n+p.value,0),pickValue=picks.reduce((n,p)=>n+p.value,0),weightedAge=plist.reduce((n,p)=>n+p.age*p.value,0)/playerValue;
  return {rosterId,teamName:'Team '+rosterId,username:'manager'+rosterId,complete:true,plist,lineup,picks,starterPpg,playerValue,pickValue,weightedAge,total:playerValue+pickValue,record:{wins:(rosterId*3)%14,losses:14-((rosterId*3)%14),ties:0}};
});
const rosters=teams.map(t=>({roster_id:t.rosterId,owner_id:'u'+t.rosterId,settings:{ppts:900+t.rosterId*23,ppts_decimal:(t.rosterId*17)%100}}));
const users=teams.map(t=>({user_id:'u'+t.rosterId,display_name:t.teamName,metadata:{team_name:t.teamName}}));
const players=Object.fromEntries(Array.from({length:600},(_,i)=>['p'+i,{first_name:'P',last_name:String(i),position:['QB','RB','WR','TE'][i%4],team:'FA'}]));
const weeks=Array.from({length:19},(_,w)=>Array.from({length:24},(_,k)=>{
  const a=1+((w*7+k*5)%32),b=1+((a+2+k)%32),trade=k%4===0,id='T'+w+'_'+k;
  return trade?{transaction_id:id,type:'trade',status:'complete',created:Date.UTC(2026,8,1)+w*864e5+k*1000,roster_ids:[a,b],adds:{['p'+(k%600)]:a,['p'+((k+7)%600)]:b}}:{transaction_id:id,type:k%3===0?'waiver':'free_agent',status:'complete',created:Date.UTC(2026,8,1)+w*864e5+k*1000,roster_ids:[a],adds:{['p'+((k*11)%600)]:a}};
}));
const draftPicks=Array.from({length:320},(_,i)=>({player_id:'p'+(i%600),pick_no:i+1,round:Math.floor(i/32)+1,draft_slot:i%32+1,roster_id:i%32+1,picked_at:Date.UTC(2026,4,1)+i*60000}));
const beforeMem=process.memoryUsage();
const draftBuildMs=time(()=>DraftOrder.build({teams,rosters,bracket:[],league:{season:'2026',settings:{playoff_teams:8}},settings:{roundStyle:'linear',playoffCount:8}}),20);
const order=DraftOrder.build({teams,rosters,bracket:[],league:{season:'2026',settings:{playoff_teams:8}},settings:{roundStyle:'linear',playoffCount:8}});
const inventory=DraftOrder.pickInventory(teams);
const applyPicksMs=time(()=>DraftOrder.applyPicks(teams,2027,order,'snake',inventory),40);
const applied=DraftOrder.applyPicks(teams,2027,order,'snake',inventory);
const activityBuildMs=time(()=>Activity.build({weeks,rosters,users,players,drafts:[{draft:{draft_id:'D1',start_time:Date.UTC(2026,4,1)},picks:draftPicks}],season:'2026',leagueId:'bench'}),8);
const feed=Activity.build({weeks,rosters,users,players,drafts:[{draft:{draft_id:'D1',start_time:Date.UTC(2026,4,1)},picks:draftPicks}],season:'2026',leagueId:'bench'});
const activityFilterMs=time(()=>Activity.filter(feed.events,{team:'7',kind:'all',status:'complete',q:''}),40);
const liveEvidence=LI.liveEvidence(teams);
const leagueProfile=LI.profileLeague(teams,'2026-12-24');
const leagueSummaryMs=time(()=>LI.leagueSummary(liveEvidence,teams),100);
const profileMs=time(()=>LI.profileLeague(teams,'2026-12-24'),30);
const focus=teams[0],construction=DI.rosterConstruction(focus,{season:'2026'});
const constructionMs=time(()=>DI.rosterConstruction(focus,{season:'2026'}),100);
const constructionHtml=DI.renderConstructionProfileHtml(construction);
const constructionRenderMs=time(()=>DI.renderConstructionProfileHtml(construction),100);
const brief=DI.advisorBrief(focus),advisorHtml=DI.renderAdvisorBriefHtml(brief);
const advisorRenderMs=time(()=>DI.renderAdvisorBriefHtml(brief),100);
const afterMem=process.memoryUsage();
// Same synthetic workloads on the baseline ref, for before/after comparison.
let syntheticBaseline=null;
{
  const B={DraftOrder:loadRefModule(BASELINE,'draft-rules.js'),Activity:loadRefModule(BASELINE,'activity-model.js'),LI:loadRefModule(BASELINE,'league-intelligence.js'),DI:loadRefModule(BASELINE,'dynasty-intelligence.js')};
  if(B.DraftOrder&&B.Activity&&B.LI&&B.DI&&typeof B.DI.advisorBrief==='function'){
    try{
      const bBefore=process.memoryUsage();
      const bOrder=B.DraftOrder.build({teams,rosters,bracket:[],league:{season:'2026',settings:{playoff_teams:8}},settings:{roundStyle:'linear',playoffCount:8}});
      const bInventory=B.DraftOrder.pickInventory(teams);
      const bDraftMs=time(()=>B.DraftOrder.build({teams,rosters,bracket:[],league:{season:'2026',settings:{playoff_teams:8}},settings:{roundStyle:'linear',playoffCount:8}}),20);
      const bPicksMs=time(()=>B.DraftOrder.applyPicks(teams,2027,bOrder,'snake',bInventory),40);
      const bFeed=B.Activity.build({weeks,rosters,users,players,drafts:[{draft:{draft_id:'D1',start_time:Date.UTC(2026,4,1)},picks:draftPicks}],season:'2026',leagueId:'bench'});
      const bActivityMs=time(()=>B.Activity.build({weeks,rosters,users,players,drafts:[{draft:{draft_id:'D1',start_time:Date.UTC(2026,4,1)},picks:draftPicks}],season:'2026',leagueId:'bench'}),8);
      const bFilterMs=time(()=>B.Activity.filter(bFeed.events,{team:'7',kind:'all',status:'complete',q:''}),40);
      const bEvidence=B.LI.liveEvidence(teams),bSummaryMs=time(()=>B.LI.leagueSummary(bEvidence,teams),100),bProfileMs=time(()=>B.LI.profileLeague(teams,'2026-12-24'),30);
      const bConstruction=B.DI.rosterConstruction(focus,{season:'2026'}),bConsMs=time(()=>B.DI.rosterConstruction(focus,{season:'2026'}),100),bConsHtml=B.DI.renderConstructionProfileHtml(bConstruction),bConsRenderMs=time(()=>B.DI.renderConstructionProfileHtml(bConstruction),100);
      const bBrief=B.DI.advisorBrief(focus),bBriefHtml=B.DI.renderAdvisorBriefHtml(bBrief),bBriefRenderMs=time(()=>B.DI.renderAdvisorBriefHtml(bBrief),100);
      const bAfter=process.memoryUsage();
      syntheticBaseline={draftBuildMs:bDraftMs,applyPicksMs:bPicksMs,activityBuildMs:bActivityMs,activityFilterMs:bFilterMs,leagueSummaryMs:bSummaryMs,leagueProfileMs:bProfileMs,rosterConstructionMs:bConsMs,rosterConstructionRenderMs:bConsRenderMs,advisorRenderMs:bBriefRenderMs,constructionHtmlBytes:Buffer.byteLength(bConsHtml),advisorHtmlBytes:Buffer.byteLength(bBriefHtml),rssBeforeMB:round(bBefore.rss/1048576,1),rssAfterMB:round(bAfter.rss/1048576,1),heapUsedAfterMB:round(bAfter.heapUsed/1048576,1)};
    }catch(e){syntheticBaseline={error:String(e&&e.message||e)}}
  }
}
let assetReceipt=null,dynastyReceipt=null;
try{assetReceipt=JSON.parse(fs.readFileSync(path.join(ROOT,'data/market-history/asset-lifecycle-gold.json'),'utf8'))}catch{}
try{dynastyReceipt=JSON.parse(fs.readFileSync(path.join(ROOT,'data/market-history/dynasty-intelligence-live-validation.json'),'utf8'))}catch{}
// Repeated interactions, shared-cache/helper reuse and memory stability (Vault 4.2 additions).
const TO=require('../trade-outcomes.js');
const actionInput={before:{A:{opt:100,total:3000,picksValue:1000},B:{opt:98,total:3200,picksValue:1200}},after:{A:{opt:106,total:3100,picksValue:500},B:{opt:94,total:3100,picksValue:1700}},resA:{dDepth:1.5,dPicks:-500,dAge:1.2,dVorp:2.1,mode:'contend'}};
const actionOpts={teamName:focus.teamName,brief,improvement:{level:'good'},give:[{value:1000}],get:[{value:1200}]};
const allocationRows=Array.from({length:14},(_,i)=>({year:2026,week:i+1,phase:'regular',method:i%3?'approx':'exact',jointTrades:3+i%9,hasMedian:true,head:i%4===0?.5:0,median:i%5===0?.25:0,totalWins:(i%4===0?.5:0)+(i%5===0?.25:0),points:4+i,with:{head:1,median:1,points:120+i},without:{head:i%4===0?0:1,median:i%5===0?0:1,points:116+i}}));
const repeat=(fn,iterations)=>{const first=fn(),sig=typeof first==='string'?first:JSON.stringify(first);const t0=performance.now();let out=first;for(let i=1;i<iterations;i++)out=fn();const ms=performance.now()-t0;const lastSig=typeof out==='string'?out:JSON.stringify(out);return{iterations,totalMs:round(ms,2),avgMs:round(ms/iterations,4),stable:sig===lastSig}};
const repeatedInteractions={
  draftOrderBuild:repeat(()=>DraftOrder.build({teams,rosters,bracket:[],league:{season:'2026',settings:{playoff_teams:8}},settings:{roundStyle:'linear',playoffCount:8}}),500),
  activityFilter:repeat(()=>Activity.filter(feed.events,{team:'7',kind:'all',status:'complete',q:''}),2000),
  rosterConstructionAndRender:repeat(()=>DI.renderConstructionProfileHtml(DI.rosterConstruction(focus,{season:'2026'})),500),
  advisorBriefAndRender:repeat(()=>DI.renderAdvisorBriefHtml(DI.advisorBrief(focus)),1000),
  tradeActionBriefAndRender:repeat(()=>DI.renderTradeActionComparisonHtml(DI.tradeActionBrief(actionInput,'A',actionOpts)),1000),
  allocatedWeeklyRender:repeat(()=>TO.allocatedWeeklyHtml({allocatedWeekly:allocationRows}),1000),
  lifecycleCacheHit:assetReceipt?.performance?.gold?.cache?{iterations:1,totalMs:assetReceipt.performance.gold.cache.hitMs,avgMs:assetReceipt.performance.gold.cache.hitMs,stable:true,source:'Gold validation receipt buildCached hit'}:null
};
const runMemoryBatch=()=>{for(let i=0;i<400;i++){
  const b=DI.advisorBrief(focus);
  DI.renderAdvisorBriefHtml(b);
  DI.renderConstructionProfileHtml(DI.rosterConstruction(focus,{season:'2026'}));
  DI.renderTradeActionComparisonHtml(DI.tradeActionBrief(actionInput,'A',actionOpts));
  TO.allocatedWeeklyHtml({allocatedWeekly:allocationRows});
  Activity.filter(feed.events,{team:'7',kind:'all',status:'complete',q:''});
}};
const memTestStart=process.memoryUsage();
runMemoryBatch();
const memBatch1=process.memoryUsage();
runMemoryBatch();
const memTestEnd=process.memoryUsage();
const memoryTest={iterationsPerHelper:400,batches:2,totalIterationsPerHelper:800,helpers:['advisorBrief+render','rosterConstruction+render','tradeActionBrief+render','allocatedWeeklyHtml','activityFilter'],heapUsedBeforeMB:round(memTestStart.heapUsed/1048576,1),heapUsedAfterBatch1MB:round(memBatch1.heapUsed/1048576,1),heapUsedAfterBatch2MB:round(memTestEnd.heapUsed/1048576,1),heapDeltaTotalMB:round((memTestEnd.heapUsed-memTestStart.heapUsed)/1048576,1),heapDeltaSecondBatchMB:round((memTestEnd.heapUsed-memBatch1.heapUsed)/1048576,1),rssBeforeMB:round(memTestStart.rss/1048576,1),rssAfterBatch1MB:round(memBatch1.rss/1048576,1),rssAfterBatch2MB:round(memTestEnd.rss/1048576,1),rssDeltaTotalMB:round((memTestEnd.rss-memTestStart.rss)/1048576,1),rssDeltaSecondBatchMB:round((memTestEnd.rss-memBatch1.rss)/1048576,1),note:'Two sequential batches of 400 helper interaction rounds in one process. The second-batch delta shows whether retained memory keeps growing after warm-up; allocator noise remains possible.'};
const result={
  generatedAt:new Date().toISOString(),node:process.version,baselineRef:BASELINE,
  note:'Lab measurements; single-run and machine-dependent. Page payload is uncompressed local bytes, not network transfer. Live pipeline values come from bounded validation receipts and include network variance.',
  pagePayload,compile,parse,
  synthetic32Team:{
    teams:teams.length,picks:applied.length,events:feed.events.length,pricedTeams:leagueSummaryCount(),
    draftBuildMs,applyPicksMs,activityBuildMs,activityFilterMs,leagueSummaryMs,leagueProfileMs:profileMs,
    rosterConstructionMs:constructionMs,rosterConstructionRenderMs:constructionRenderMs,advisorRenderMs,
    constructionHtmlBytes:Buffer.byteLength(constructionHtml),advisorHtmlBytes:Buffer.byteLength(advisorHtml),
    rssBeforeMB:round(beforeMem.rss/1048576,1),rssAfterMB:round(afterMem.rss/1048576,1),heapUsedAfterMB:round(afterMem.heapUsed/1048576,1)
  },
  liveReceipts:{
    assetLifecycle:assetReceipt?{passed:assetReceipt.passed,requests:assetReceipt.requests,performance:assetReceipt.performance,otherLeagues:assetReceipt.otherLeagues}:null,
    dynastyLive:dynastyReceipt?{passed:dynastyReceipt.passed,requests:dynastyReceipt.requests,performance:dynastyReceipt.performance,historical:dynastyReceipt.historical?.leagues?.map(l=>({key:l.key,config:l.config,engine:l.engine,mismatches:l.mismatches}))}:null
  }
};
let baselineAssetReceipt=null;
try{baselineAssetReceipt=JSON.parse(gitFile(BASELINE,'data/market-history/asset-lifecycle-gold.json'))}catch{}
const lifecycleCosts={
  baselineRef:BASELINE,
  baseline:baselineAssetReceipt?.performance?.gold||null,
  after:assetReceipt?.performance?.gold||null,
  deltas:baselineAssetReceipt?.performance?.gold&&assetReceipt?.performance?.gold?{
    modelBuildMs:round(assetReceipt.performance.gold.modelBuildMs-baselineAssetReceipt.performance.gold.modelBuildMs,1),
    cacheBuildMs:round(assetReceipt.performance.gold.cache.buildMs-baselineAssetReceipt.performance.gold.cache.buildMs,2),
    cacheHitMs:round(assetReceipt.performance.gold.cache.hitMs-baselineAssetReceipt.performance.gold.cache.hitMs,3),
    rssAfterModelMB:round(assetReceipt.performance.gold.rssAfterModelMB-baselineAssetReceipt.performance.gold.rssAfterModelMB,1)
  }:null,
  graphOptimizations:['Conversion edges indexed by investment component before the component loop (avoids scanning all edges per component).','Event lookup indexed by event id for draft conversion rows (avoids linear event scan per conversion).','Raw spell verification issues memoized per spell id across ledger/component/descendant renderers.','Lifecycle cache keyed by revision plus as-of cutoff; repeated managers/trade-grade renders reuse the model.'],
  lazyLoading:{
    removedStaticAssetLifecycleFrom:['draft.html','managers.html','trade_grades.html'],
    draft:'asset-lifecycle.js loads on demand in draft-center.js when the lifecycle panel is first opened.',
    managers:'asset-lifecycle.js loads after first paint, then rerenders the manager record with the verified ledger.',
    tradeGrades:'asset-lifecycle.js loads after first paint, then refreshes an open trade detail with the ledger.'
  },
  note:'Model/cache figures come from bounded Gold validation receipts (different runs, network/OS variance); page payload and synthetic/repeated results are local lab measurements on this machine.'
};
result.synthetic32TeamBaseline=syntheticBaseline;
result.lifecycleCosts=lifecycleCosts;
result.repeatedInteractions=repeatedInteractions;
result.memoryTest=memoryTest;
function leagueSummaryCount(){return LI.leagueSummary(liveEvidence,teams).pricedTeamCount}
fs.mkdirSync(path.dirname(OUT),{recursive:true});fs.writeFileSync(OUT,JSON.stringify(result,null,2)+'\n');
console.log('Wrote '+path.relative(ROOT,OUT));
for(const p of PAGES){const x=pagePayload[p];console.log('payload '+p+' '+(x.before?x.before.totalBytes:'n/a')+' -> '+x.after.totalBytes+' bytes ('+((x.after.totalBytes-(x.before?.totalBytes||0))/1024).toFixed(1)+' KB delta)');}
console.log('compile '+JSON.stringify(Object.fromEntries(Object.entries(compile).map(([k,v])=>[k,v.compileMsBefore+' -> '+v.compileMsAfter+' ms']))));
console.log('parse '+JSON.stringify(Object.fromEntries(Object.entries(parse).map(([k,v])=>[k,v.bytes+' bytes '+v.parseMs+' ms']))));
console.log('synthetic32 '+JSON.stringify(result.synthetic32Team));
console.log('synthetic32Before '+JSON.stringify(syntheticBaseline));
console.log('repeated '+JSON.stringify(repeatedInteractions));
console.log('memory '+JSON.stringify(memoryTest));
console.log('lifecycleCosts '+JSON.stringify(lifecycleCosts.deltas));
