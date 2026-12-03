#!/usr/bin/env node
'use strict';
// Read-only local review of the actual Trade Grades page. No data uploads.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const [league,output]=process.argv.slice(2);
assert.match(league||'',/^\d+$/,'Specify a Sleeper league ID');
assert.ok(output,'Specify a report path outside the checkout');
const root=path.resolve(__dirname,'..'),dest=path.resolve(output);
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.gz':'application/gzip','.svg':'image/svg+xml','.woff2':'font/woff2'};
(async()=>{
 const server=http.createServer((req,res)=>{
  try{
   const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
   if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
   const st=fs.statSync(file);if(!st.isFile())throw Error('not file');
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':st.size});
   fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch{res.writeHead(404);res.end('not found');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(id=>{localStorage.setItem('vault_league_id',id);localStorage.setItem('vault_my_team_'+id,'1');},league);
  console.log('Loading actual Trade Grades page for league '+league);
  await page.goto('http://127.0.0.1:'+server.address().port+'/trade_grades.html?league_id='+league,{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#tradeEvidence:not(.hidden)').waitFor({timeout:300000});
  const report=await page.evaluate(()=>{
   const rows=allGraded.map(g=>({
    id:String(g.tx.transaction_id),season:g.tx.season,date:new Date(g.created).toISOString(),
    teams:[g.teamA?.teamName,g.teamB?.teamName],
    receivedA:(g.toA||[]).map(a=>({name:a.name,type:a.type,value:a.value,year:a.season,round:a.round,tier:a.historicalPickSlot?.tier??null})),
    receivedB:(g.toB||[]).map(a=>({name:a.name,type:a.type,value:a.value,year:a.season,round:a.round,tier:a.historicalPickSlot?.tier??null})),
    priceBasis:g.valuedAt,historicalEvidence:g.historicalEvidence??{reason:'not-evaluated'},sides:['A','B'].map(k=>{
     const s=g.historicalStrategy?.[k],price=k==='A'?-g.signedPctDiff:g.signedPctDiff;
     if(!s)return {side:k,price,gradeBasis:'price only',roster:null,timeline:null};
     const issues=[];
     const h=g.historicalEvidence;
     if(h?.forecastInputs?.some(p=>p.basis==='rookie age-position cohort proxy')&&s.decision==='beneficial')issues.push('uncalibrated rookie benefit');
     if(h?.portfolio?.complete&&h.portfolio.before?.length!==2)issues.push('incomplete portfolio marked complete');
     if(h?.portfolio?.complete&&h.portfolio.after?.length!==2)issues.push('incomplete portfolio after snapshot');
     if(s.strategicRevision!=='roster-window-v2')issues.push('unexpected strategy revision');
     if(s.profile?.out&&s.currentWeight!==0)issues.push('eliminated team current-season weight');
     if(s.priceBand==='severe-overpay'&&s.decision!=='avoid')issues.push('overpay safeguard');
     if(s.decision==='beneficial'&&(s.rosterCredit===null||s.timelineCredit===null||(!s.pickTrade&&s.windowPartial)))issues.push('beneficial with unavailable evidence');
     if(s.timelineYears?.some(y=>s.profile?.windowStart!=null&&(y<s.profile.windowStart||y>s.profile.windowEnd)))issues.push('out-of-window year');
     if(s.standing?.completed===0&&s.standing.rank!==null)issues.push('preseason rank invented');
     if(s.standing?.completed>0&&(!Number.isInteger(s.standing.rank)||s.standing.rank<1))issues.push('invalid standings rank');
     if(s.profile?.out&&s.profile?.competitiveYears?.includes(Number(g.tx.season)))issues.push('eliminated current window');
     if(s.profile?.windowBasis==='historical production-only proxy'&&s.profile?.windowMargins?.length!==5)issues.push('missing window margins');
     if(s.profile?.competitiveYears?.length&&s.timelineYears?.some(y=>!s.profile.competitiveYears.includes(y)))issues.push('noncompetitive timeline year');
     return {side:k,price,gradeBasis:'estimated strategy',revision:s.strategicRevision,roster:s.rosterCredit,playerRoster:s.playerRosterCredit,draftRoster:s.draftRosterCredit,timeline:s.timelineCredit,timelineBasis:s.timelineBasis,windowKnown:s.windowKnown,windowBasis:s.profile?.windowBasis,competitiveYears:s.profile?.competitiveYears,windowMargins:s.profile?.windowMargins,noProjectedWindow:s.profile?.noProjectedWindow,timelineYears:s.timelineYears,score:s.score,decision:s.decision,objective:s.objective,reason:s.reason,mode:s.mode,arch:s.profile?.arch,historicalCapital:s.profile?.historicalCapital,historicalDirection:s.profile?.historicalDirection,historicalPriorTrades:s.profile?.historicalPriorTrades,focus:s.focus,eliminated:s.profile?.out,standing:s.standing,windowStart:s.profile?.windowStart,windowEnd:s.profile?.windowEnd,currentWeight:s.currentWeight,current:s.provisional?.current,future:s.provisional?.future,rosterPartial:s.rosterPartial,windowPartial:s.windowPartial,assetPartial:s.assetPartial,pickTrade:s.pickTrade,issues};
    })
   }));
   const sides=rows.flatMap(r=>r.sides),estimated=sides.filter(s=>s.gradeBasis==='estimated strategy');
   const evidence=rows.map(r=>r.historicalEvidence),portfolios=evidence.filter(h=>h.portfolio),forecasts=evidence.flatMap(h=>h.forecastInputs||[]);
   const phaseCoverage={draftRewindTrades:evidence.filter(h=>h.rewoundDrafts>0).length,draftRewindStrategicTrades:evidence.filter(h=>h.rewoundDrafts>0&&h.reason==='estimated').length,portfolioTrades:portfolios.length,completeScopedPortfolios:portfolios.filter(h=>h.portfolio.complete).length,currentYearPortfolios:portfolios.filter(h=>h.portfolio.currentYearIncluded).length,rookieProxyTrades:evidence.filter(h=>h.forecastInputs?.some(p=>p.basis==='rookie age-position cohort proxy')).length,limitedSampleTrades:evidence.filter(h=>h.forecastInputs?.some(p=>p.basis==='limited sample + prior cohort')).length,forecastInputs:forecasts.reduce((m,p)=>(m[p.basis]=(m[p.basis]||0)+1,m),{}),injurySnapshotTrades:evidence.filter(h=>h.injurySnapshot).length,observedRebuildSides:estimated.filter(s=>s.historicalDirection?.direction==='rebuild').length,observedContendSides:estimated.filter(s=>s.historicalDirection?.direction==='contend').length};
   return {status:document.getElementById('status').innerText,evidence:document.getElementById('tradeEvidence').innerText,recordedTradeCount,gradedTrades:rows.length,strategicSides:estimated.length,priceOnlySides:sides.length-estimated.length,missingRoster:estimated.filter(s=>s.roster===null).length,missingTimeline:estimated.filter(s=>s.timeline===null).length,explicitWindowSides:estimated.filter(s=>s.windowKnown===true).length,productionProxySides:estimated.filter(s=>s.windowBasis==='historical production-only proxy').length,unavailableReasons:rows.filter(r=>r.historicalEvidence.reason!=='estimated').reduce((m,r)=>(m[r.historicalEvidence.reason]=(m[r.historicalEvidence.reason]||0)+1,m),{}),phaseCoverage,verifiedPickTransfers:rows.reduce((n,r)=>n+(r.historicalEvidence.draftCapital?.verified??0),0),windowPatterns:estimated.reduce((m,s)=>{const key=s.competitiveYears?.join(',')||'none or unavailable';m[key]=(m[key]||0)+1;return m;},{}),partialEvidence:estimated.filter(s=>s.rosterPartial||s.windowPartial||s.assetPartial).length,decisions:estimated.reduce((m,s)=>(m[s.decision]=(m[s.decision]||0)+1,m),{}),violations:rows.flatMap(r=>r.sides.filter(s=>s.issues?.length).map(s=>({id:r.id,side:s.side,issues:s.issues}))),rows};
  });
  const result={kind:'vault-local-roster-timeline-audit',commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),generated:new Date().toISOString(),league,errors,...report};
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,JSON.stringify(result,null,2)+'\n');
  const {rows,...summary}=result;console.log(JSON.stringify(summary,null,2));console.log('Report: '+dest);
  if(!result.gradedTrades||result.violations.length||errors.length||result.missingRoster||result.missingTimeline)process.exitCode=1;
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
