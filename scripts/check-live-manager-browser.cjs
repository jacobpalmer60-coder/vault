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
   await page.locator(selector).first().waitFor({timeout:120000});
   const body=await page.locator('#status').innerText();
   assert.ok(!/could not load|failed to load|unexpected error/i.test(body),url+' error '+body);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.ok(overflow<=2,url+' has document horizontal overflow '+overflow+'px');
   console.log('Loaded',url,'in',((Date.now()-start)/1000).toFixed(1),'seconds:',body.slice(0,160));
  };
  await load('managers.html','#yourRecord .mp-summary');
  const managerEvidenceDest=page.locator('#yourRecord [data-mp-dest="evidence"]');
  if(await managerEvidenceDest.isVisible().catch(()=>false)){
   await managerEvidenceDest.click(); await page.waitForTimeout(400);
  }
  await page.locator('#tradeEvidence:not(.hidden)').waitFor({state:'visible',timeout:120000});
  await page.waitForFunction(()=>!!window._assetLifecycleModel,{timeout:60000});
  for (const view of ['market','outcomes']) {
   await page.locator('#managerView-'+view).click();
   const buttons=page.locator('.manager-mobile-sort button');
   for(let i=0;i<await buttons.count();i++){
    const button=buttons.nth(i);
    for(let j=0;j<2;j++){
     await button.click();
     assert.equal(await button.getAttribute('aria-pressed'),'true');
     assert.ok(await button.evaluate(el=>document.activeElement===el),'Keep focus on visible sort');
     const sorted=await page.evaluate(()=>{
      const {key,dir}=glanceSort;
      const rows=Array.from(document.querySelectorAll('.manager-comparison-row button[id^="manager-toggle-"]'),
       el=>glanceData.rows.find(r=>el.id==='manager-toggle-'+r.rosterId));
      const values=rows.map(r=>{
       if(key==='teamName'||key==='trades')return r[key];
       if(key.startsWith('impact'))return managerImpact(r.rosterId)?.[{impactWins:'wins',impactWeeks:'weeks',impactPpg:'ppg'}[key]];
       if(key==='avgFit'?!r.fitTrades:!r.pricedTrades)return null;
       return r[({wlThen:'won',wlNow:'wonNow'})[key]||key];
      });
      return values.length>0&&values.every((v,i)=>!i||v==null||(values[i-1]!=null&&dir*(key==='teamName'?v.localeCompare(values[i-1]):v-values[i-1])>=0));
     });
     assert.ok(sorted,await button.innerText());
    }
   }
  }
  const toggle=page.locator('#manager-toggle-'+rosterId);
  assert.equal(await toggle.count(),1,'Expected TURBONUTZ manager row must appear');
  // Phone focused views: Trades lists completed deals; Evidence holds the verified ledger.
  await page.locator('#yourRecord .mp-panel[data-mp-panel="evidence"] .m-back').click(); await page.waitForTimeout(300);
  await page.locator('#yourRecord [data-mp-dest="trades"]').click(); await page.waitForTimeout(300);
  const recentTarget=page.locator('#yourRecord .mp-panel[data-mp-panel="trades"] [data-recent-trade="'+target+'"]');
  await recentTarget.first().waitFor({timeout:15000});
  assert.ok((await page.locator('#yourRecord .mp-panel[data-mp-panel="trades"]').innerText()).includes(target),'Recent completed trade '+target+' missing from Manager Trades view');
  await page.locator('#yourRecord .mp-panel[data-mp-panel="trades"] .m-back').click(); await page.waitForTimeout(300);
  await page.locator('#yourRecord [data-mp-dest="evidence"]').click(); await page.waitForTimeout(300);
  const managerLedger=await page.locator('#yourRecord .mp-panel[data-mp-panel="evidence"] [data-investment-ledger="verified"]').first().innerText();
  assert.ok(managerLedger.includes('Investment ledger · verified accounting') && /observed period|lifetime/.test(managerLedger) && managerLedger.includes('Original capital introduced') && managerLedger.includes('Reconciled identity'),'Verified investment ledger missing from manager detail');
  assert.match(managerLedger,/reconciled and complete/,'Manager verified ledger is not reconciled');
  if(managerLedger.includes('observed period')){
   assert.ok(managerLedger.includes('Net lifetime nominal return') && managerLedger.includes('— · withheld'),'Observed-period manager ledger must disclose withheld lifetime return');
   assert.ok(managerLedger.includes('first-observed original-own-pick baseline'),'Observed-period manager ledger must disclose first-observed original-own-pick roots');
  }
  // These views intentionally hide *grades* lacking historical prices.
  // Their raw count must still be displayed; not every trade should get a
  // fabricated grade just to make the UI look complete.
  await load('trade_grades.html','#list > button');
  const phoneEvidenceBtn=page.locator('#phoneEvidenceBtn');
  if(await phoneEvidenceBtn.isVisible().catch(()=>false)){
   await phoneEvidenceBtn.click();
   await page.locator('#tradeEvidence:not(.hidden)').waitFor({state:'visible',timeout:120000});
   await page.locator('#phoneEvidenceBack').click(); await page.waitForTimeout(400);
  }else{
   await page.locator('#tradeEvidence:not(.hidden)').waitFor({state:'visible',timeout:120000});
  }
  await page.waitForFunction(()=>!!window._assetLifecycleModel,{timeout:60000});
  assert.ok((await page.locator('#status').innerText()).includes('reliably graded of'));
  if(await page.locator('#list > button').count()){
   await page.locator('#list > button').first().click();
   await page.getByRole('tab',{name:'See price history',exact:true}).click();
   const panel=page.getByRole('region',{name:'Historical trade evaluation'});
   await panel.waitFor({timeout:15000});
   for(const factor of ['Price','Roster','Timeline'])assert.equal(await panel.locator('[data-strategic-bar="'+factor+'"]').count(),1);
   if((await panel.innerText()).includes('only price can be graded'))for(const factor of ['Roster','Timeline'])assert.equal(await panel.locator('[data-strategic-bar="'+factor+'"] [aria-label="Unavailable; no score or marker"]').count(),1);
   assert.ok(await panel.getByText('Raw asset totals',{exact:true}).isVisible());
   console.log('PASS real completed trade detail and shared strategy bars');
  }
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
    const result={graded:allGraded.length,strategicSides:0,priceOnlySides:0,missingRoster:0,missingTimeline:0,partialWindow:0,pickSides:0,byMode:{},decisions:{},violations:[]};
    for(const g of allGraded)for(const k of ['A','B']){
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
      if(s.strategicRevision!=='roster-utility-v5')issue.push('wrong strategy revision: '+s.strategicRevision);
      if(Number.isFinite(s.rosterCredit)&&!s.rosterComponents)issue.push('missing roster decomposition');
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
