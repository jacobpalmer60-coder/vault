#!/usr/bin/env node
'use strict';
// Real-league UI acceptance, not a stubbed Sleeper fixture.
// Pages are served as static GitHub Pages assets from the checked-out commit.
const assert=require('node:assert/strict'),http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
const leagueId=process.env.VAULT_LIVE_LEAGUE_ID,rosterId=process.env.VAULT_LIVE_ROSTER_ID||'10';
const target=process.env.VAULT_EXPECT_TRADE_ID;
assert.match(leagueId||'',/^\d+$/);assert.match(target||'',/^\d+$/);
const ROOT=path.resolve(__dirname,'..');
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.png':'image/png'};
(async()=>{
 const server=http.createServer((req,res)=>{
  const p=path.resolve(ROOT,'.'+decodeURIComponent((req.url||'/').split('?')[0]));
  if(!p.startsWith(ROOT+path.sep)) {res.writeHead(403);res.end();return}
  try{const body=fs.readFileSync(p);res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(body);}
  catch {if(!res.headersSent)res.writeHead(404);res.end('not found')}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  const context=await browser.newContext({viewport:{width:390,height:850}});
  await context.addInitScript(({id,team})=>{
   localStorage.setItem('vault_league_id',id);
   localStorage.setItem('vault_my_team_'+id,team);
  },{id:leagueId,team:rosterId});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const load=async (url,selector)=>{
   const start=Date.now();
   await page.goto(origin+'/'+url+'?league_id='+leagueId,{waitUntil:'domcontentloaded',timeout:45000});
   await page.locator(selector).waitFor({timeout:120000});
   const body=await page.locator('#status').innerText();
   assert.ok(!/could not load|failed to load|unexpected error/i.test(body),url+' error '+body);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.ok(overflow<=2,url+' has document horizontal overflow '+overflow+'px');
   console.log('Loaded',url,'in',((Date.now()-start)/1000).toFixed(1),'seconds:',body.slice(0,160));
  };
  await load('managers.html','#tradeEvidence:not(.hidden)');
  const toggle=page.locator('#manager-toggle-'+rosterId);
  assert.equal(await toggle.count(),1,'Expected TURBONUTZ manager row must appear');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  const panel=await page.locator('#manager-detail-'+rosterId).innerText();
  assert.ok(panel.includes(target),'Recent completed trade '+target+' missing from Manager history');
  const impact=page.locator('#manager-detail-'+rosterId).getByRole('region',{name:'Team impact from trades'});
  assert.ok(await impact.isVisible(),'Manager details must expose team impact');
  assert.ok((await impact.innerText()).includes('Head-to-head wins gained'));
  await impact.getByText(/Individual trade outcomes/).click();
  assert.ok((await impact.innerText()).includes('Projected lineup')||(await impact.innerText()).includes('No attributable completed trades.'),'Individual outcomes must be inspectable');
  // These views intentionally hide *grades* lacking historical prices.
  // Their raw count must still be displayed; not every trade should get a
  // fabricated grade just to make the UI look complete.
  await load('trade_grades.html','#tradeEvidence:not(.hidden)');
  assert.ok((await page.locator('#status').innerText()).includes('reliably graded of'));
  if(await page.locator('#list > button').count()){
   await page.locator('#list > button').first().click();
   await page.getByRole('tab',{name:'Grade',exact:true}).click();
   const panel=page.getByRole('region',{name:'Historical trade evaluation'});
   await panel.waitFor({timeout:15000});
   for(const factor of ['Price','Roster','Timeline'])assert.equal(await panel.locator('[data-strategic-bar="'+factor+'"]').count(),1);
   if((await panel.innerText()).includes('only price can be graded'))for(const factor of ['Roster','Timeline'])assert.equal(await panel.locator('[data-strategic-bar="'+factor+'"] [aria-label="Unavailable; no score or marker"]').count(),1);
   assert.ok(await panel.getByText('Raw asset totals',{exact:true}).isVisible());
   await page.getByRole('tab',{name:'Outcomes',exact:true}).click();assert.ok(await page.locator('#grade-section-outcomes').isVisible());assert.ok(!(await panel.isVisible()));
   await page.getByRole('tab',{name:'Asset history',exact:true}).click();assert.ok(await page.locator('#grade-section-history').isVisible());
   await page.getByRole('tab',{name:'Overview',exact:true}).click();assert.ok(await page.locator('#grade-section-summary').isVisible());
   console.log('PASS real completed trade detail, shared strategy bars and separate detail tabs');
  }
  // Exercise an exact long-lived trade, not just the page's presence.
  const outcomeAudit=await page.evaluate(async()=>{
    const snapshot=await Vault.fetchLeagueAnalysis(Vault.getLeagueId());
    const rows=snapshot.outcomeTrades||[];
    const evidence=VaultTradeEvidence.summarize(snapshot);
    const grades=new Map(snapshot.allGraded.map(g=>[String(g.tx.transaction_id),g]));
    const outcomes=new Set(rows.map(g=>String(g.tx.transaction_id)));
    const teams=new Map(snapshot.teams.map(t=>[String(t.rosterId),t.teamName]));
    const excluded=snapshot.tradeActivity.filter(tx=>!evidence.pricedIds.has(String(tx.transaction_id))).map(tx=>{
      const id=String(tx.transaction_id),g=grades.get(id),rosters=tx.roster_ids||[];
      const reasons=[];
      if(tx._ownerAttributionUncertain)reasons.push('historical-manager-attribution-uncertain');
      if(rosters.some(r=>!teams.has(String(r))))reasons.push('unmapped-roster');
      if(rosters.length!==2)reasons.push('non-bilateral');
      if(!g)reasons.push('grade-record-not-built');
      else{
        if(g.anyMissingValue)reasons.push('missing-or-zero-asset-value');
        if(g.valuedAt!=='trade')reasons.push('no-complete-trade-date-prices');
        if(!Number.isFinite(g.fairness?.overallPct))reasons.push('invalid-price-comparison');
      }
      return {id,season:tx.season,created:tx.created,rosters,teams:rosters.map(r=>teams.get(String(r))||null),reasons,hasOutcome:outcomes.has(id),missingAssets:g?[...g.toA,...g.toB].filter(a=>!(a.value>0)).map(a=>({name:a.name,value:a.value})):[]};
    });
    const excludedAudit={total:evidence.total,reliable:evidence.graded,leagueGraded:evidence.leagueGraded,archivePriced:evidence.archivePriced,leagueUngraded:evidence.leagueUngraded,archiveIds:evidence.archivedGrades.map(g=>String(g.tx.transaction_id)),excluded};

    const byReason={};for(const g of rows){const reason=g.realizedImprovement?.weeks?'scored':g.realizedImprovement?.reason||'unavailable';byReason[reason]=(byReason[reason]||0)+1;}
    const sample=rows.find(g=>String(g.tx.transaction_id)==='1394925696073072640');
    return {excludedAudit,count:rows.length,byReason,unpriced:rows.filter(g=>g.outcomeOnly).length,sample:sample?{teams:[sample.teamA.teamName,sample.teamB.teamName],assets:[sample.toA.map(a=>a.name),sample.toB.map(a=>a.name)],realized:sample.realizedImprovement,usage:sample.tx._observedImprovement,allocation:sample.allocatedOutcome}:null};
  });
  console.log('LIVE EXCLUDED TRADE AUDIT '+JSON.stringify(outcomeAudit.excludedAudit));
  if(String(leagueId)==='1313454100225990656'){
    const recovered=['1401331720761933824','1399154925442732032','1348855456918929408','1327100247960215552','1327088105961828352'];
    for(const id of recovered)assert.ok(outcomeAudit.excludedAudit.archiveIds.includes(id)||!outcomeAudit.excludedAudit.excluded.some(t=>t.id===id),'Known former-owner trade not recoverable: '+id);
    const archiveId=outcomeAudit.excludedAudit.archiveIds[0];
    if(archiveId){
      await page.evaluate(id=>{teamFilter='';fairFilter='All';renderList();showGrade(shown.findIndex(g=>String(g.tx.transaction_id)===id));},archiveId);
      await page.getByRole('tab',{name:'Grade',exact:true}).click();
      const historical=page.getByRole('region',{name:'Historical trade evaluation'});
      assert.ok(await historical.isVisible());
      for(const factor of ['Roster','Timeline'])assert.equal(await historical.locator('[data-strategic-bar="'+factor+'"] [aria-label="Unavailable; no score or marker"]').count(),1);
      await page.getByRole('tab',{name:'Outcomes',exact:true}).click();
      assert.ok((await page.locator('#grade-section-outcomes').innerText()).includes('historical ownership is uncertain'));
      await page.goto(origin+'/trade_grades.html?league_id='+leagueId,{waitUntil:'domcontentloaded'});
      await page.locator('#tradeEvidence:not(.hidden)').waitFor();
    }
  }
  console.log('LIVE OUTCOME COVERAGE '+JSON.stringify(outcomeAudit));
  assert.ok(outcomeAudit.count>0,'Actual outcome dataset is empty');
  if(String(leagueId)==='1313454100225990656'){assert.ok(outcomeAudit.sample,'Taylor/Collins trade missing from outcome dataset');assert.ok(outcomeAudit.sample.assets.flat().some(n=>n.includes('Jonathan Taylor')));assert.ok(outcomeAudit.sample.assets.flat().some(n=>n.includes('Nico Collins')));}
  // Log objective components for the actual public league trades, not just a
  // page-load check. Match exact player IDs and the pair of team names.
  const cases=await page.evaluate(()=>allGraded.filter(g=>
    [g.teamA?.teamName,g.teamB?.teamName].includes('TURBONUTZ')&&
    [g.teamA?.teamName,g.teamB?.teamName].some(n=>n==='Salt Factory'||n==='The Gambler')&&
    (Object.hasOwn(g.tx.adds||{},'4881')||Object.hasOwn(g.tx.adds||{},'6794'))
  ).map(g=>({id:g.tx.transaction_id,date:new Date(g.created).toISOString(),teams:[g.teamA.teamName,g.teamB.teamName],
    sides:['A','B'].map(k=>{const s=g.historicalStrategy?.[k];return s?{price:k==='A'?-g.signedPctDiff:g.signedPctDiff,score:s.score,roster:s.rosterCredit,timeline:s.timelineCredit,decision:s.decision,objective:s.objective,focus:s.focus,priceBand:s.priceBand,reason:s.reason,ordinal:s.ordinal,arch:s.profile?.arch,mode:s.mode,standing:s.standing,model:s.decisionModel,rosterNow:s.rosterNow,assetFit:s.provisional?.assetFit,futurePartial:s.futurePartial,assetPartial:s.assetPartial}:null;})})));
  for(const c of cases){
    console.log('LIVE STRATEGY AUDIT '+JSON.stringify(c));
    for(const s of c.sides.filter(Boolean)){
      assert.equal(s.model,'contextual-v3');assert.equal(s.ordinal,true);assert.ok(s.reason&&s.decision);
    }
  }
  // Audit every loaded completed trade; unpriced or unreconstructed trades
  // remain evidence gaps. No current-roster substitutions for older trades.
  const audit=await page.evaluate(()=>{
    const result={graded:allGraded.filter(g=>!g.archiveOnly).length,archiveGrades:allGraded.filter(g=>g.archiveOnly).length,strategicSides:0,priceOnlySides:0,missingRoster:0,missingTimeline:0,partialWindow:0,pickSides:0,byMode:{},decisions:{},violations:[]};
    for(const g of allGraded.filter(g=>!g.archiveOnly))for(const k of ['A','B']){
      const s=g.historicalStrategy?.[k];
      if(!s){result.priceOnlySides++;continue;}
      result.strategicSides++;
      result.byMode[s.mode]=(result.byMode[s.mode]||0)+1;
      result.decisions[s.decision]=(result.decisions[s.decision]||0)+1;
      if(s.rosterCredit===null)result.missingRoster++;
      if(s.timelineCredit===null)result.missingTimeline++;
      if(s.windowPartial)result.partialWindow++;
      if(s.pickTrade)result.pickSides++;
      const issue=[];
      if(s.strategicRevision!=='roster-window-v2')issue.push('wrong strategy revision');
      if(s.profile?.out&&s.currentWeight!==0)issue.push('eliminated current weight');
      if(s.priceBand==='severe-overpay'&&s.decision!=='avoid')issue.push('severe overpay not avoided');
      if(s.decision==='beneficial'&&(s.rosterCredit===null||s.timelineCredit===null||(!s.pickTrade&&s.windowPartial)))issue.push('beneficial with unavailable evidence');
      if(s.timelineYears?.some(y=>s.profile?.windowStart!=null&&(y<s.profile.windowStart||y>s.profile.windowEnd)))issue.push('out of window year');
      if(issue.length)result.violations.push({id:g.tx.transaction_id,side:k,issue});
    }
    return result;
  });
  console.log('FULL LEAGUE STRATEGY AUDIT '+JSON.stringify(audit));
  assert.equal(audit.violations.length,0,'Real trade strategic invariant violations');
  assert.ok(audit.graded>0,'Real league audit must actually load graded trades');
  assert.deepEqual(errors,[],'Unhandled browser errors during real manager/grade pages');
  await context.close();
  console.log('PASS real league: manager trade ID, grades evidence, small-screen layout and no JS errors');
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1});
