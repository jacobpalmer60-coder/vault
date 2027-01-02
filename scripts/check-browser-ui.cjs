#!/usr/bin/env node
'use strict';
// Headless real Chromium acceptance at phone/tablet/desktop widths, using a
// deterministic Sleeper fixture. Physical iOS/Android still require device QA.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const AXE_PATH=require.resolve('axe-core/axe.min.js');
async function runAxe(page,label){
  await page.addScriptTag({path:AXE_PATH});
  const res=await page.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}}));
  assert.equal(res.violations.length,0,label+' axe violations: '+res.violations.map(v=>v.id+': '+v.help+' ['+v.nodes.slice(0,2).map(n=>n.target.join(' ')).join('; ')+']').join(' | '));
}
const ROOT=path.join(__dirname,'..'),OUT=path.join(ROOT,'browser-smoke-artifacts');
const core=fs.readFileSync(path.join(ROOT,'vault-core.js'),'utf8');
const sharedBars=core.slice(core.indexOf('  strategicDisplay('),core.indexOf('  fairnessPanelHtml('));
const sharedHistoricalGrade=core.slice(core.indexOf('  historicalDisplayGrade('),core.indexOf('  gradedImprovement('));
const sharedLedger=core.slice(core.indexOf('  gameLedgerSummary('),core.indexOf('  // Only observations dated before completion;'));
const sharedEfficiency=core.slice(core.indexOf('  managerObjectiveResults('),core.indexOf('  managerTradePortfolio('));
const sharedNames=core.slice(core.indexOf('  _nameAlias:'),core.indexOf('  clean(v) {'));
const fixture=`
let historicalRosterAttempts=0;
const Vault={
  ${sharedNames}
  getLeagueId:()=> '123',getMyTeamId:()=>1,linkTo:(p,id)=>p+'?league_id='+(id||'123'),
  regularClock(s={},decisions=0){const first=Number(s.start_week??1),end=Number(s.playoff_week_start??15)-1,perWeek=Number(s.league_average_match)===1?2:1;const done=Math.min(end,first-1+Math.floor(decisions/perWeek));return {first,end,perWeek,done,left:Math.max(0,end-done)};},
  escapeHtml:s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'),
  buildLeagueTeams:async()=>({league:{name:'Fixture League',season:'2026',settings:{playoff_teams:4}},
    teams:Array.from({length:6},(_,i)=>({rosterId:i+1,teamName:'Team '+(i+1),record:{wins:i+1,losses:10-i},
    picks:[{season:2027,round:1,original:i+1,value:4000},{season:2027,round:2,original:i+1,value:1900}]}))}),
  sleeperJson:async u=>{
    if(u.includes('/league/122/rosters')&&historicalRosterAttempts++===0)throw Error('Temporary historical roster outage');
    if(u.includes('/winners_bracket'))return [{r:1,t1:3,t2:4,w:3,l:4,p:3},{r:2,t1:5,t2:6,w:6,l:5,p:1}];
    if(u.includes('/rosters'))return Array.from({length:6},(_,i)=>({roster_id:i+1,owner_id:'u'+(i+1),settings:{ppts:1000+i*10,ppts_decimal:25}}));
    if(u.includes('/users'))return Array.from({length:6},(_,i)=>({user_id:'u'+(i+1),display_name:'Team '+(i+1)}));
    if(u.includes('/league/123/drafts'))return [{draft_id:'D',start_time:1700000000000,status:'complete'}];
    if(u.includes('/draft/D/picks'))return [{pick_no:1,round:1,draft_slot:1,roster_id:3,player_id:'p3'}];
    if(u.includes('/league/123'))return {league_id:'123',name:'Fixture League',season:'2026',settings:{playoff_teams:4}};
    throw Error('Unmocked Sleeper URL '+u);
  },
  fetchSeasonChain:async()=>[{leagueId:'123',season:'2026'},{leagueId:'122',season:'2025'}],
  fetchSleeperPlayers:async()=>({p1:{first_name:'First'},p2:{first_name:'Second'},p3:{first_name:'Third'}}),
  fetchLeagueTradeWeeks:async(a,id,cb)=>{
    const m=new Map(),lid=String(a[0].leagueId);for(let i=0;i<19;i++)m.set(lid+':'+i,i===8?null:[]);
    m.set(lid+':0',[{transaction_id:'TRADE1',type:'trade',status:'complete',created:1700000000000,roster_ids:[2,3],adds:{p1:2,p2:3}},
    {transaction_id:'FREE1',type:'free_agent',status:'complete',created:1700000001000,roster_ids:[4],adds:{p3:4}}]);
    cb?.({done:19,total:19,failures:1});return m;
  }
};

const VAULT_CONFIG={FAIR_PCT:14,LOPSIDED_PCT:41};
const marketOverpay=()=>new Map();
const four=Array.from({length:4},(_,i)=>({rosterId:i+1,teamName:'Team '+(i+1),username:'manager'+(i+1),record:{wins:4+i,losses:8-i}}));
const graded=Array.from({length:31},(_,i)=>({
 tx:{transaction_id:'G'+i,roster_ids:[1,2],season:'2025',draft_picks:[]},
 teamA:{rosterId:1,teamName:'Team 1'},teamB:{rosterId:2,teamName:'Team 2'},
 created:1700000000000+i*500000, valuedAt:'trade',signedPctDiff:5,bucket:'fair',fairness:{overallPct:5,fitMovedIt:false},
 toA:[{name:'Player A'}],toB:[{name:'Player B'}],pctDiff:5,
 dValueAdjAToday:100,anyMissingValue:false
}));
const tradeRecords=graded.map(g=>({transaction_id:g.tx.transaction_id,roster_ids:[1,2],priced:true}))
 .concat([{transaction_id:'UNPRICED',roster_ids:[3,4],priced:false}]);
const reportStats=four.map((t,i)=>({
 ...t,trades:i<2?31:1,pricedTrades:i<2?31:0,
 won:0,wonNow:0,lost:0,lostNow:0,
 netValue:i<2?100:0,netValueToday:i<2?120:0,avgFit:0,fitTrades:0,
 fair:0,lopsided:0,unfair:0,fairNow:0,lopsidedNow:0,unfairNow:0,best:null,worst:null
}));
Object.assign(Vault,{
 getMyTeamId:()=>1,myTeam:teams=>teams[0],info:()=>'',term:(_,label)=>label,
 signed:(v,fn)=>v>0?'+'+fn(v):v<0?'-'+fn(-v):'0',
 managerProfile:()=>({style:'Observing',tone:'neutral',blurb:'Not enough priced trades to claim a trading tendency.'}),
 managerTendencyNotes:()=>[],
 gradedImprovement:()=>({tier:'slight',level:'tossup',label:'Toss-up'}),
 ${sharedHistoricalGrade}
 ${sharedEfficiency}
 ${sharedLedger}
 ${sharedBars}
 marketSideValues:(a,b)=>{const sum=xs=>xs.reduce((n,x)=>n+x.value,0),rawA=sum(a),rawB=sum(b);return {valueA:rawA,valueB:rawB,rawA,rawB};},
 VERDICT_TIER_TEXT:{slight:'text-emerald-300'},BUCKET_STYLE:{Fair:{text:'text-amber-200'}},
 priceWord:b=>b==='fair'?'Fair':b,fairnessBucket:()=> 'Fair',ktcTepSuffix:()=>'',loadError:e=>e.message,
 fairnessBarHtml:()=>'<div>Price gap</div>',ktcSideValues:(a,b)=>{const sum=xs=>xs.reduce((n,x)=>n+x.value,0);return {valueA:sum(a),valueB:sum(b),bonusA:0,bonusB:0};},
 popupOpen:()=>false,seasonReport:async()=>null,markOutOfRace:()=>false,
 fetchAndGradeAllTrades:async()=>({league:{name:'Fixture League'},isSF:true,teams:four,allGraded:graded,
   tradeActivity:tradeRecords,pendingTrades:[],weekErrors:[{season:'2025',weeks:[8]}],slots:[],remainingWeeks:[],
   managerPortfolio:new Map([['1',{weeks:4,head:1,median:.5,points:32,exactWeeks:4,approxWeeks:0,skipped:0,byTrade:{}}],['2',{weeks:3,head:-1,median:0,points:-9,exactWeeks:2,approxWeeks:1,skipped:0,byTrade:{}}]])}),
 buildManagerStats:()=>reportStats
});`;
// Exercise the production shell in isolation so route checks never load live leagues.
async function checkRoutes(browser,origin,width){
  const page=await browser.newPage({viewport:{width,height:850}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.origin!==origin)return r.abort();
    if(!u.pathname.endsWith('.html'))return r.continue();
    const file=path.basename(u.pathname);
    assert.ok(fs.readFileSync(path.join(ROOT,file),'utf8').includes('id="vault-nav"'),file);
    return r.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width">
      <link rel="stylesheet" href="tailwind.css"><link rel="stylesheet" href="vault.css">
      <div id="vault-nav"></div><main></main><script src="vault-core.js"></script>
      <script>Vault.setMyTeamId('123','1')</script><script src="vault-nav.js"></script>`});
  });
  const groups=width<768?{
    League:'today team-analyzer managers app draft playoffs league_history weekly_recap activity transition',
    Trade:'trade_home trade trade_grades trade_lab trade_database',
    Players:'players player_rankings compare',
    Market:'market',
    More:'how_we_grade proof patch_notes status'
  }:{
    Home:'today weekly_recap',
    League:'team-analyzer managers app draft playoffs league_history activity transition trade_grades',
    Trade:'trade',
    Market:'market player_rankings compare trade_lab trade_database',
    More:'how_we_grade proof patch_notes status'
  };
  for(const [area,files] of Object.entries(groups)){
    for(const file of files.split(' ')){
      const link=origin+'/'+file+'.html?league_id=123&team=2&p=17,31&trade_id=998#trade-998';
      await page.goto(link,{waitUntil:'domcontentloaded'});
      assert.equal(page.url(),link);
      assert.equal(await page.locator('.v2-sidebar [aria-current]').evaluate(a=>a.closest('section').getAttribute('aria-label')),area,file);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),file+' overflow '+width);
      if(file==='market'||file==='activity'){
        const key=file==='market'?'compare':'grades';
        await page.locator(width<768?'#vnAllTools':'#v2DirectoryOpen').click();
        if(width<768) await page.locator('#v2DirectoryResults a[data-workspace-key="'+key+'"]').click();
        else {
          await page.locator('#v2DirectorySearch').fill(file==='market'?'compare players':'trade grades');
          await page.locator('#v2DirectoryResults a:visible').first().click();
        }
        await page.waitForURL(file==='market'?'**/compare.html?**':'**/trade_grades.html?**');
        const dest=page.url();
        assert.equal(new URL(dest).searchParams.get('league_id'),'123');
        assert.equal(new URL(dest).searchParams.get(file==='market'?'p':'team'),file==='market'?'17,31':'2');
        await page.reload({waitUntil:'domcontentloaded'});
        assert.equal(page.url(),dest);
        await page.goBack({waitUntil:'domcontentloaded'});
        assert.equal(page.url(),link);
      }
    }
  }
  if(width>=768){
    await page.goto(origin+'/players.html?league_id=123&team=2',{waitUntil:'domcontentloaded'});
    assert.equal(page.url(),origin+'/players.html?league_id=123&team=2','existing Players URL still opens on desktop');
    await page.goto(origin+'/trade_home.html?league_id=123&team=2',{waitUntil:'domcontentloaded'});
    await page.waitForURL('**/trade.html?**');
    assert.equal(new URL(page.url()).searchParams.get('league_id'),'123','Desktop Trade chooser URL redirects to Calculator with league');
    assert.equal(new URL(page.url()).searchParams.get('team'),'2','Desktop Trade chooser URL keeps team');
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS shell routes, context, reload and Back at '+width);
}
async function checkConstruction(browser,origin,width){
  const page=await browser.newPage({viewport:{width,height:850}});
  await page.route(origin+'/plan-test**',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <link rel="stylesheet" href="tailwind.css"><main class="p-4"></main>
    <script src="vault-core.js"></script><script src="roster-plan.js"></script>`}));
  await page.goto(origin+'/plan-test?league_id=123');
  await page.evaluate(()=>{
    const teams=[1,2].map(i=>({rosterId:i,ownerId:String(i),teamName:'Test '+i,playoffTeams:1,picks:[],
      plist:[{id:String(i),name:'Player '+i,pos:'QB',age:25,ppg:10*i,value:100}]}));
    window.planTeams=teams;
    RosterPlan.render(document.querySelector('main'),teams[0],teams,['QB'],{season:2026,roster_positions:['QB']});
  });
  assert.match(await page.innerText('main'),/\+10\.0 pts\/week/);
  assert.match(await page.locator('main a').first().getAttribute('href'),/coach=player&coach_for=1&player=p_2/);
  await page.selectOption('[data-mode]','rebuild');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.vault_timeline_123)[1]),'rebuild');
  await page.selectOption('[data-cut]','1');
  assert.match(await page.innerText('[data-result]'),/Starter points\/week · 10\.0 → —/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.evaluate(()=>{
    const before=window.planTeams;
    const after=before.map((t,i)=>({...t,plist:before[1-i].plist}));
    const change=Vault.productionChange(...[before,after].map(ts=>Vault.productionBreakdown(ts[0].plist,['QB'])));
    document.querySelector('main').innerHTML=RosterPlan.compare(before,after,1,['QB'],2026,
      {mode:'flexible',timelineYears:[2027,2029],provisional:{productionChange:change}});
  });
  const evidence=await page.innerText('main');
  assert.match(evidence,/Net starters \+10.0 pts/);
  assert.match(evidence,/Healthy starters \+10.0 · coverage credit -2.5/);
  assert.match(evidence,/Timeline uses 2027, 2029/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.close();
  console.log('PASS roster plan, Coach target, objective and release at '+width);
}
async function checkDiscoverPreferences(browser,origin,width){
  const page=await browser.newPage({viewport:{width,height:850}});
  const coach=fs.readFileSync(path.join(ROOT,'coach.js'),'utf8');
  const setup=coach.slice(coach.indexOf('function coachDiscoverSettings('),coach.indexOf('function coachAimHtml('));
  await page.route(origin+'/discover-test',r=>r.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8">
    <meta name="viewport" content="width=device-width"><link rel="stylesheet" href="tailwind.css"><main class="p-4"></main>
    <script src="vault-core.js"></script><script>
      const flow={discoverControlsOpen:true}, Coach={mine:{keep:[]}},
        me={rosterId:1,assets:[{key:'p_1',name:'Starting quarterback'}]}, slots=['QB','FLEX'];
      const coachFlow=()=>flow, coachMe=()=>me, coachTheirOff=()=>false, coachEsc=Vault.escapeHtml;
      const coachSetPlan=mode=>{Vault.planOverride[1]=mode};
      const renderCoach=()=>{document.querySelector('main').innerHTML=coachDiscoverControls(me)};
      ${setup}
      renderCoach();
    </script>`}));
  await page.goto(origin+'/discover-test');
  await page.locator('[name=objective]').selectOption('rebuild');
  await page.locator('[name=position]').selectOption('WR');
  await page.locator('[name=picks]').uncheck();
  await page.getByText('Protect assets').click();
  await page.getByLabel('Starting quarterback').check();
  await page.getByRole('button',{name:'Search with these preferences'}).click();
  const result=await page.evaluate(()=>[Vault.planOverride[1],flow.discoverPos,flow.discoverPicks,flow.discoverProtected[0]]);
  assert.deepEqual(result,['rebuild','WR',false,'p_1']);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.close();
}
async function main(){
  fs.mkdirSync(OUT,{recursive:true});
  const server=http.createServer((req,res)=>{
    try{
      const route=decodeURIComponent((req.url||'/').split('?')[0]),target=path.resolve(ROOT,'.'+route);
      if(!target.startsWith(ROOT+path.sep)){res.writeHead(403);res.end();return}
      const ext=path.extname(target);
      res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'}[ext]||'text/plain'});
      res.end(fs.readFileSync(target));
    }catch(e){if(!res.headersSent)res.writeHead(404);res.end()}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox']});
  try{
    for(const width of (process.env.VAULT_WIDTHS?process.env.VAULT_WIDTHS.split(',').map(Number):[320,390,768,1280])){
      await checkConstruction(browser,origin,width);
      await checkDiscoverPreferences(browser,origin,width);
      await checkRoutes(browser,origin,width);
      const page=await browser.newPage({viewport:{width,height:850}});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/vault-core.js*',r=>r.fulfill({body:fixture,contentType:'text/javascript'}));
      await page.route('**/vault-nav.js*',r=>r.fulfill({body:"document.getElementById('vault-nav').innerHTML='<nav aria-label=\"Primary\">The Vault</nav>';",contentType:'text/javascript'}));
      await page.route('**/market-data.js*',r=>r.fulfill({body:'',contentType:'text/javascript'}));
      await page.route('**/player-card.js*',r=>r.fulfill({body:'',contentType:'text/javascript'}));
      await page.route('**/season-report.js*',r=>r.fulfill({body:'',contentType:'text/javascript'}));
      await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/,r=>r.abort());
      // First-time onboarding: real page logic, controlled Sleeper API.
      await page.route('**/api.sleeper.app/v1/**',r=>{
        const p=new URL(r.request().url()).pathname;
        const league={league_id:'123',name:'Fixture League',season:'2026',settings:{type:2}};
        const body=p==='/v1/league/123'?league:p==='/v1/league/123/users'?[{user_id:'u1',display_name:'Team One'},{user_id:'u2',display_name:'Team Two'}]:p==='/v1/league/123/rosters'?[{roster_id:1,owner_id:'u1'},{roster_id:2,owner_id:'u2'}]:null;
        return r.fulfill({json:body,status:body===null?404:200});
      });
      await page.route('**/vault-core.js*',r=>r.fulfill({body:fixture+"\nObject.assign(Vault,{isDynastyLeague:l=>l?.settings?.type===2,getSleeperUserId:()=>null,getMyTeamId:()=>null,teamLabel:(u,id)=>u.display_name||'Team '+id,setLeagueId:()=>{},setMyTeamId:()=>{}});",contentType:'text/javascript'}));
      await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
      await page.locator('#leagueIdDetails > summary').click();
      await page.locator('#directLeagueId').fill('abc');
      await page.locator('#directBtn').click();
      assert.ok((await page.locator('#errorMsg').innerText()).includes('numeric'));
      await page.locator('#directLeagueId').fill('123');
      await page.locator('#directBtn').click();
      await page.locator('#step-team:not(.hidden)').waitFor();
      assert.equal(await page.locator('#btnOverview').isEnabled(),false);
      await page.locator('#teamSelect').selectOption('2');
      assert.equal(await page.locator('#btnOverview').isEnabled(),true);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Onboarding overflow '+width);
      await page.screenshot({path:path.join(OUT,'onboarding-'+width+'.png'),fullPage:true});
      await page.unroute('**/vault-core.js*');
      await page.route('**/vault-core.js*',r=>r.fulfill({body:fixture,contentType:'text/javascript'}));
      // Dashboard: use actual rendering and shared league intelligence on a deterministic team.
      await page.unroute('**/vault-nav.js*');
      await page.unroute('**/vault-core.js*');
      await page.route('**/vault-core.js*',r=>r.fulfill({body:fixture+"\nObject.assign(Vault,{buildLeagueTeams:async()=>({league:{name:'Fixture League'},teams:four.map((t,i)=>({...t,overall:12000+i*1000,plist:[],lineup:[{id:'p'+i,ppg:15}],opt:90+i*5,qb:3000+i*100,rb:2000+i*100,wr:5000,te:2000,picksValue:1000,picks:[],projected:{playoffPct:60,championshipPct:15}})),source:{transactionWeeks:[null,[{transaction_id:'998',type:'trade',status:'complete',roster_ids:[1,2]}]]},remainingWeeks:[],isSF:true}),teamLabel:(u,id)=>u.display_name||'Team '+id,teamMode:()=> 'contend',positionalProfile:()=>({needs:['rb'],surpluses:[]}),tradePartnerSuggestions:()=>{window.screens=(window.screens||0)+1;return []},fatalFlaws:()=>[],fetchPlayerValueHistory:async()=>{window.historyLoads=(window.historyLoads||0)+1;return null},injuryText:()=>null});",contentType:'text/javascript'}));
      await page.goto(origin+'/today.html?league_id=123',{waitUntil:'domcontentloaded'});
      await page.locator('#body:not(.hidden)').waitFor();
      if(width<768) assert.deepEqual(await page.locator('.vn-bar > * span').allTextContents(),['League','Trade','Players','Market']);
      else assert.equal(await page.locator('.vn-bar').count(),0,'desktop uses the sidebar, not the phone bottom bar');
      const snapshotVersion=await page.evaluate(()=>{
        const league_id='123456789012';
        const teams=[1,2,3,4].map(rosterId=>({rosterId,overall:12000}));
        renderLeagueShift({league_id,season:'2026'},teams,teams.map(t=>({...t,players:3,pricedPlayers:3,picks:1,pricedPicks:1,lineup:95})));
        return JSON.parse(localStorage.getItem('vault_league_shift_v1:'+league_id))?.engine;
      });
      assert.equal(snapshotVersion,fs.readFileSync(path.join(ROOT,'today.html'),'utf8').match(/vault-core\.js\?v=(\w+)/)[1]);
      assert.equal(await page.evaluate(()=>window.screens),1);
      assert.equal(await page.evaluate(()=>window.historyLoads||0),0);
      if(width>=768){
        assert.match(await page.locator('#recentEvents a').getAttribute('href'),/trade_grades.html\?league_id=123#trade-998$/);
        assert.match(await page.locator('#recentEvents').innerText(),/Some weeks unavailable/);
        await page.locator('#weeklyMoves summary').click();
        await page.locator('#moveBox').filter({hasText:'unavailable'}).waitFor();
        assert.equal(await page.evaluate(()=>window.historyLoads),1);
        await page.locator('#weeklyMoves summary').click();
        assert.equal(await page.locator('#teamDetails').getAttribute('open'),null,'Optional details stay collapsed');
        assert.ok(await page.locator('.dash-league-links [data-vault-page="trade_grades.html"]').isVisible());
        assert.equal(await page.locator('#v2BoardRows .v2-board-row').count(),4);
        assert.equal(await page.locator('#v2BoardRows .is-mine').count(),1);
        assert.equal(await page.locator('#v2RosterMap .v2-position').count(),5);
        assert.equal(await page.locator('#v2RosterMap .v2-need').count(),1);
        await page.locator('#v2BoardLineup').click();
        assert.equal(await page.locator('#v2BoardLineup').getAttribute('aria-pressed'),'true');
        assert.ok((await page.locator('#v2BoardNote').innerText()).includes('not actual fantasy points'));
        await page.locator('#v2BoardValue').click();
      }else{
        assert.equal(await page.locator('#tiles > div').count(),4);
        assert.ok(await page.locator('#tiles').isVisible(),'Headline metrics visible without disclosure');
        assert.equal(await page.locator('.dashboard-toolbar:visible, .dash-workspace:visible, #sinceVisit:visible').count(),0,'old League dashboard is hidden on phones');
        assert.equal(await page.locator('#leagueLinks a').count(),4,'League phones end with four shortcuts');
        for(const id of ['linkTeamOverview','linkManagers','linkStandings','linkDraft'])assert.ok(await page.locator('#'+id).isVisible(),'phone League destination '+id);
        assert.equal(await page.locator('#dashboardLoading').isVisible(),false);
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Dashboard overflow '+width);
      await page.locator(width<768?'#vnAllTools':'#v2DirectoryOpen').click();
      await page.locator('#vnSettings').click();
      await page.waitForFunction(()=>document.activeElement?.id==='vnDensity');
      await page.keyboard.press('Escape');
      await page.locator(width<768?'#vnAllTools':'#v2DirectoryOpen').click();
      assert.ok(await page.locator('#v2Directory').isVisible(),'Workspace directory available '+width);
      assert.equal(await page.locator('#v2DirectoryResults a[data-workspace-key]:visible').count(),width<768?26:13,(width<768?'Unified mobile workspace directory ':'Deployed desktop workspace directory ')+width);
      for(const key of ['app','trade','managers','draft','market','trade_lab','transition'])assert.ok(await page.locator('#v2DirectoryResults a[href*="'+key+'.html"]').isVisible(),'Direct destination '+key+' '+width);
      await page.locator('#v2DirectorySearch').fill('trade grades');
      assert.equal(await page.locator('#v2DirectoryResults a:visible').count(),1);
      assert.ok((await page.locator('#v2DirectoryResults a:visible').getAttribute('href')).includes('trade_grades.html?league_id=123'));
      await page.locator('#v2DirectorySearch').fill('compare players');
      assert.equal(await page.locator('#v2DirectoryResults a:visible').count(),1);
      assert.ok((await page.locator('#v2DirectoryResults a:visible').getAttribute('href')).includes('compare.html?league_id=123'));
      await page.locator('#v2DirectorySearch').fill('dynasty value');
      assert.equal(await page.locator('#v2DirectoryResults a:visible').count(),1);
      assert.ok((await page.locator('#v2DirectoryResults a:visible').getAttribute('href')).includes('app.html?league_id=123'));
      await page.locator('#v2DirectorySearch').fill('manager center');
      assert.equal(await page.locator('#v2DirectoryResults a:visible').count(),1);
      assert.ok((await page.locator('#v2DirectoryResults a:visible').getAttribute('href')).includes('managers.html?league_id=123'));
      await page.locator('#v2DirectorySearch').fill('2027 round 1');
      await page.locator('#v3EntityResults a[href*="draft.html"]').waitFor({state:'visible'});
      await page.locator('#v2DirectorySearch').fill('zzzzzz');
      assert.ok(await page.locator('#v2DirectoryEmpty').isVisible());
      await page.keyboard.press('Escape');
      await page.locator('#v2Directory').waitFor({state:'hidden'});
      if(width>=1280){
        assert.ok(await page.locator('.v2-sidebar a[href*="trade.html"]').isVisible(),'Trade Center always reachable');
        assert.ok(await page.locator('.v2-sidebar a[href*="managers.html"]').isVisible(),'Manager center always reachable');
        await page.locator('#vnMore').click();
        await page.locator('#vnSidebarToggle').click();
        assert.equal(await page.locator('.v2-sidebar').isVisible(),false);
        await page.locator('#vnSidebarToggle').click();
        assert.ok(await page.locator('.v2-sidebar').isVisible());
        await page.keyboard.press('Escape');
      }
      await page.evaluate(()=>mountStrengthBoard([{rosterId:1,teamName:'Team 1',overall:12000},{rosterId:2,teamName:'Unknown'}],{rosterId:1},[{rosterId:1,lineup:90}],'123'));
      assert.ok((await page.locator('#v2BoardNote').innerText()).includes('ranks withheld'));
      assert.equal(await page.locator('#v2BoardRows .v2-board-rank').first().innerText(),'—');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('#body:not(.hidden)').waitFor();
      await page.screenshot({path:path.join(OUT,'dashboard-'+width+'.png'),fullPage:true});
      await page.route('**/vault-nav.js*',r=>r.fulfill({body:"document.getElementById('vault-nav').innerHTML='<nav aria-label=\"Primary\">The Vault</nav>';",contentType:'text/javascript'}));
      await page.unroute('**/vault-core.js*');
      await page.route('**/vault-core.js*',r=>r.fulfill({body:fixture,contentType:'text/javascript'}));
      await page.goto(origin+'/draft.html?league_id=123',{waitUntil:'domcontentloaded'});
      await page.locator('#draftContent:not(.hidden)').waitFor();
      if(width<640){
        assert.ok(await page.locator('#draftPhoneOverview').isVisible(),'Draft phone landing shows named tasks');
        assert.equal(await page.locator('#draftContent').getAttribute('data-draft-view'),'overview');
        assert.equal(await page.locator('#draftPhoneOverview [data-draft-open]').count(),8,'eight focused Draft tasks');
        assert.equal(await page.locator('#pickRows').isVisible(),false,'old pick table is not appended to the phone Draft landing');
        assert.ok((await page.locator('#draftSummary').innerText()).includes('Team 1'));
        await page.locator('[data-draft-open="order"]').click();
        await page.waitForFunction(()=>document.getElementById('draftContent')?.dataset.draftView==='order');
        assert.equal(await page.locator('#draftOrderPanel').evaluate(el=>el.open),true,'Draft order board opens in its focused phone view');
        assert.ok(await page.locator('#draftOrderPanel').isVisible(),'Draft order view is visible');
        await page.locator('#draftPhoneFocusHead [data-draft-back]').click();
        await page.waitForFunction(()=>document.getElementById('draftContent')?.dataset.draftView==='overview');
        assert.ok(await page.locator('#draftPhoneOverview').isVisible(),'Back from Draft order returns to the overview');
        await page.locator('[data-draft-open="picks"]').click();
        await page.waitForFunction(()=>document.getElementById('draftContent')?.dataset.draftView==='picks');
      }
      assert.equal(await page.locator('#orderRows tr').count(),6);
      const firstPickCount=width<640?6:12;
      assert.equal(await page.locator('#pickRows tr').count(),firstPickCount);
      if(width<640){
        assert.equal(await page.locator('#pickRows td[data-label="Current holder"]').count(),firstPickCount);
        assert.equal(await page.locator('#orderRows td[data-label="Placement basis"]').count(),6);
        assert.equal(await page.locator('#pickRows tr').first().evaluate(el=>getComputedStyle(el).display),'grid','Draft rows must be mobile cards '+width);
        const field=await page.locator('#pickRows td[data-label="Current holder"]').first().boundingBox();
        assert.ok(field&&field.x+field.width<=width+2,'Current pick owner is clipped '+width);
      }
      if(width<640){
        await page.locator('#morePicks').click();
        assert.equal(await page.locator('#pickRows tr').count(),12,'Draft pick pagination at '+width);
      }
      assert.ok((await page.locator('#draftSummary').innerText()).includes('Team 1'));
      assert.ok((await page.locator('#draftCapitalIntel').innerText()).includes('League draft-capital concentration'));
      if(width<640){
        const pickLink=await page.locator('#pickRows a.vault-link').first().boundingBox();
        assert.ok(pickLink&&pickLink.height>=30,'Draft dense link touch target '+width+': '+(pickLink&&pickLink.height));
      } else {
        assert.equal(await page.locator('#draftOrderPanel').evaluate(el=>el.open),true,'Draft boards stay open on desktop');
      }
      await page.locator('#teamFilter').selectOption('2');
      assert.ok((await page.locator('#draftSummary').innerText()).includes('Team 2'));
      assert.equal(new URL(page.url()).searchParams.get('team'),'2','Draft team filter is reflected in the URL');
      await page.goBack();
      await page.waitForFunction(()=>document.querySelector('#teamFilter')?.value==='all');
      assert.ok((await page.locator('#draftSummary').innerText()).includes('Team 1'),'Draft Back restores the previous team filter');
      await page.locator('#teamFilter').selectOption('all');
      if(width<640){
        if((await page.locator('#draftContent').getAttribute('data-draft-view'))!=='overview'){
          await page.locator('#draftPhoneFocusHead [data-draft-back]').click();
          await page.waitForFunction(()=>document.getElementById('draftContent')?.dataset.draftView==='overview');
        }
        await page.locator('[data-draft-open="more"]').click();
        await page.waitForFunction(()=>document.getElementById('draftContent')?.dataset.draftView==='more');
      }
      if(!(await page.locator('#draftFormatDetails').evaluate(el=>el.open))) await page.locator('#draftFormatDetails > summary').click();
      await page.locator('#roundStyle').selectOption('3rr');
      assert.equal(new URL(page.url()).searchParams.get('roundStyle'),null);
      assert.ok(new URL(page.url()).searchParams.get('rules')?.includes('3rr'),'Draft rule changes are deep-linkable');
      if(width<640){
        await page.locator('#draftPhoneFocusHead [data-draft-back]').click();
        await page.waitForFunction(()=>document.getElementById('draftContent')?.dataset.draftView==='overview');
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Draft overflow '+width);
      await runAxe(page,'Draft '+width);
      await page.screenshot({path:path.join(OUT,'draft-'+width+'.png'),fullPage:true});
      await page.goto(origin+'/activity.html?league_id=123',{waitUntil:'domcontentloaded'});
      await page.locator('#activityBody:not(.hidden)').waitFor({timeout:30000}).catch(async e=>{console.error('Activity debug',width,await page.locator('#activityStatusText').innerText().catch(()=>''),await page.locator('#loadError').innerText().catch(()=>''),errors);throw e});
      assert.equal(await page.locator('.vault-event-card').count(),3);
      assert.ok((await page.locator('#coverage').innerText()).includes('Missing weeks: 8'));
      await page.locator('[data-activity-quick="trade"]').click();
      assert.equal(await page.locator('#activityType').inputValue(),'trade');
      assert.equal(await page.locator('.vault-event-card').count(),1);
      assert.equal(await page.locator('[data-activity-quick="trade"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-activity-quick="all"]').click();
      assert.equal(await page.locator('.vault-event-card').count(),3);
      await page.locator('#activityTeam').selectOption('2');
      assert.equal(await page.locator('.vault-event-card').count(),1);
      assert.equal(new URL(page.url()).searchParams.get('team'),'2','Activity manager filter is reflected in the URL');
      await page.goBack();
      await page.waitForFunction(()=>document.querySelector('#activityTeam')?.value==='all');
      assert.equal(await page.locator('.vault-event-card').count(),3,'Activity Back restores the previous manager filter');
      await page.locator('#activityTeam').selectOption('4');
      assert.equal(await page.locator('.vault-event-card').count(),1);
      if(width<640){
        const eventLink=await page.locator('.vault-event-card a.vault-link').first().boundingBox();
        assert.ok(eventLink&&eventLink.height>=30,'Activity dense link touch target '+width+': '+(eventLink&&eventLink.height));
      }
      // A failed historical season must not hide the selector needed to recover.
      await page.locator('#activitySeason').selectOption('122');
      await page.locator('#loadError:not(.hidden)').waitFor();
      assert.ok(await page.locator('#activitySeason').isVisible(),'Season selector hidden during failure '+width);
      await page.locator('#activitySeason').selectOption('123');
      await page.locator('#activityBody:not(.hidden)').waitFor();
      await page.locator('#activitySeason').selectOption('122');
      await page.locator('#activityBody:not(.hidden)').waitFor();
      assert.ok((await page.locator('#coverage').innerText()).includes('Draft selection coverage incomplete'));
      const teamHref=await page.locator('.vault-event-team a').first().getAttribute('href');
      const gradeHref=await page.locator('.vault-event-detail').first().getAttribute('href');
      assert.ok(teamHref.includes('league_id=122'),'Historical team points at wrong season: '+teamHref);
      assert.ok(gradeHref.includes('league_id=123'),'Historical grade should search current dynasty chain: '+gradeHref);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Activity overflow '+width);
      await runAxe(page,'Activity '+width);
      await page.screenshot({path:path.join(OUT,'activity-'+width+'.png'),fullPage:true});
      // Managers must show raw and priced trades distinctly, with keyboard
      // expand/collapse and no invented zero for unpriced manager performance.
      await page.goto(origin+'/managers.html?league_id=123',{waitUntil:'domcontentloaded'});
      if(width<768){
        await page.locator('.manager-brief').waitFor({timeout:30000});
        await page.locator('#tradeEvidence:not(.hidden)').waitFor({state:'attached'});
        assert.equal(await page.locator('#tradeEvidence').isVisible(),false,'full manager evidence is not on the phone landing');
        const mgrLanding=await page.evaluate(()=>({height:document.documentElement.scrollHeight,brief:!!document.querySelector('.manager-brief')?.offsetParent,dests:[...document.querySelectorAll('#yourRecord [data-mp-dest]')].map(b=>b.dataset.mpDest),summaryVisible:!!document.getElementById('summary')?.offsetParent}));
        assert.deepEqual(mgrLanding.dests,['trades','results','roster','evidence'],'manager phone destinations');
        assert.equal(mgrLanding.brief,true);
        assert.equal(mgrLanding.summaryVisible,false,'manager report table stays out of the phone landing');
        await page.locator('#yourRecord [data-mp-dest="evidence"]').click();
        await page.locator('#tradeEvidence').waitFor({state:'visible',timeout:15000});
        await page.locator('#summary:not(.hidden)').waitFor({timeout:15000});
        await page.waitForTimeout(400);
      }else{
        await page.locator('#tradeEvidence:not(.hidden)').waitFor();
      }
      assert.ok((await page.locator('#tradeEvidence').innerText()).includes('31'),'Evidence strip hides priced trades '+width);
      assert.equal(await page.locator('#manager-toggle-4').count(),1);
      await page.locator('#managerSearch').fill('Team 4');
      assert.equal(await page.locator('#managerSummaryTable button.vault-manager-toggle').count(),1);
      assert.equal(await page.locator('#manager-toggle-4').count(),1);
      await page.locator('#managerSearch').fill('');
      assert.equal(await page.locator('#managerSummaryTable button.vault-manager-toggle').count(),4);
      assert.equal(await page.locator('#managerView-outcomes').getAttribute('aria-pressed'),'true');
      const gain=await page.locator('#manager-toggle-1').evaluate(el=>el.closest('tr').innerText);
      assert.ok(gain.includes('+1.5')&&gain.includes('+8.0'),'Covered wins and PPG must be distinct '+width+': '+gain);
      const loss=await page.locator('#manager-toggle-2').evaluate(el=>el.closest('tr').innerText);
      assert.ok(loss.includes('-1.0')&&loss.includes('-3.0'),'Negative results must retain direction '+width+': '+loss);
      const sortPrefix=width<640?'#manager-mobile-':'#manager-sort-';
      await page.locator(sortPrefix+'impactPpg').click();
      assert.equal(await page.locator('#managerSummaryTable .vault-manager-toggle').first().getAttribute('id'),'manager-toggle-1');
      await page.locator(sortPrefix+'impactPpg').click();
      assert.equal(await page.locator('#managerSummaryTable .vault-manager-toggle').first().getAttribute('id'),'manager-toggle-2');
      assert.equal(await page.locator('#managerSummaryTable .vault-manager-toggle').last().getAttribute('id'),'manager-toggle-4','Unknown evidence sorts last even when ascending');
      await page.locator('#managerView-market').click();
      assert.ok(await page.locator(sortPrefix+'netValueToday').isVisible());
      const fourth=page.locator('#manager-toggle-4');
      const tableRow=await fourth.evaluate(el=>el.closest('tr').innerText);
      assert.ok(tableRow.includes('—'),'Unpriced manager incorrectly receives a zero net '+width+': '+tableRow);
      if(width<640){
        assert.equal(await page.locator('#managerColumnsToggle').isVisible(),false);
        const value=page.locator('#manager-mobile-netValue');
        await value.click();
        assert.equal(await value.getAttribute('aria-pressed'),'true');
        assert.ok(await value.evaluate(el=>el===document.activeElement));
      }else{
        assert.equal(await page.locator('#manager-sort-netValue').isVisible(),false,'Advanced manager columns initially hidden');
        await page.locator('#managerColumnsToggle').click();
        assert.equal(await page.locator('#managerColumnsToggle').getAttribute('aria-expanded'),'true');
        await page.locator('#manager-sort-netValue').click();
        assert.equal(await page.locator('#manager-sort-netValue').evaluate(el=>document.activeElement===el),true,'Sort focus not restored '+width);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Expanded managers overflow '+width);
        await page.locator('#managerColumnsToggle').click();
        assert.equal(await page.locator('#manager-sort-netValue').isVisible(),false);
        assert.equal(await page.locator(sortPrefix+'netValueToday').evaluate(el=>el.closest('th').getAttribute('aria-sort')),'descending');
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Managers overflow '+width);
      await runAxe(page,'Managers '+width);
      await page.screenshot({path:path.join(OUT,'managers-'+width+'.png'),fullPage:true});
      if(width<768){
        // Picking a manager from the Evidence comparison selects the compact manager summary on phones;
        // it never reveals an inline full report row.
        await fourth.focus(); await fourth.press('Enter');
        await page.waitForTimeout(450);
        assert.ok(await page.locator('.manager-brief').isVisible(),'manager row returns to the compact summary on phones');
        assert.equal(await page.locator('#managerPhoneTeam').inputValue(),'4','selected manager follows the tapped row');
        assert.equal(await page.locator('#manager-detail-4').count(),0,'no inline full report is revealed on phones');
        await page.locator('#yourRecord [data-mp-dest="results"]').click();
        const resultsPanel=page.locator('#yourRecord .mp-panel[data-mp-panel="results"]');
        await resultsPanel.waitFor({state:'visible'});
        assert.ok((await resultsPanel.innerText()).length>80,'Results destination shows the selected manager report');
        await resultsPanel.locator('.m-back').click();
        await page.waitForTimeout(350);
        await page.locator('#yourRecord [data-mp-dest="evidence"]').click();
        await page.locator('#summary:not(.hidden)').waitFor({state:'visible'});
        await page.locator('#managerView-outcomes').click();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Manager outcomes overflow '+width);
        await page.screenshot({path:path.join(OUT,'manager-outcomes-'+width+'.png'),fullPage:true});
      }else{
        await fourth.focus();await fourth.press('Enter');
        assert.equal(await page.locator('#manager-toggle-4').getAttribute('aria-expanded'),'true');
        const detail=await page.locator(width>=1280?'#manager-detail-4':'#manager-detail-4 > td > div').boundingBox();
        assert.ok(detail&&detail.x+detail.width<=width+2,'Manager detail panel clipped '+width);
        assert.equal(await page.locator('#manager-toggle-4').evaluate(el=>document.activeElement===el),true,'Manager focus not restored '+width);
        await page.locator('#managerView-outcomes').click();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Manager outcomes overflow '+width);
        await page.screenshot({path:path.join(OUT,'manager-outcomes-'+width+'.png'),fullPage:true});
        const firstManager=page.locator('#manager-toggle-1');
        if(await firstManager.getAttribute('aria-expanded')!=='true')await firstManager.click();
        const strategy=page.locator('#manager-detail-1').getByText('2025 · 31 trades',{exact:true});
        await strategy.focus();
        await strategy.press('Enter');
        assert.match(await strategy.locator('..').innerText(),/31 unknown/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Season strategy overflow '+width);
      }

      // Grades list only priceable deals, progressively revealing old trades;
      // each manager filter receives the same complete-price rule.
      await page.goto(origin+'/trade_grades.html?league_id=123',{waitUntil:'domcontentloaded'});
      if(width<768){
        await page.locator('#tradeEvidence:not(.hidden)').waitFor({state:'attached'});
        assert.equal(await page.locator('#tradeEvidence').isVisible(),false,'league evidence is not appended to the phone Trade Grades landing');
      }else{
        await page.locator('#tradeEvidence:not(.hidden)').waitFor();
      }
      assert.ok((await page.locator('#status').innerText()).includes('31 reliably graded of 32'));
      const gradeSize=width<640?12:30;
      assert.equal(await page.locator('#list > button').count(),gradeSize,'Trade Grades first page count '+width);
      // The fixture supplies the price panel's actual inputs; the live
      // acceptance suite separately opens the real completed-trade dialog.
      await page.evaluate(()=>{
        const panel=document.createElement('div');panel.id='price-panel-test';
        panel.innerHTML=historicalPricePanel({teamA:{teamName:'Team 1'},teamB:{teamName:'Team 2'},toA:[{value:6085}],toB:[{value:2526},{value:4442}],bucket:'Fair',valuedAt:'trade',signedPctDiff:13.53,bandPct:9});
        document.body.append(panel);
      });
      const pricePanel=page.getByRole('region',{name:'Historical trade evaluation'});
      await pricePanel.waitFor();
      assert.ok((await pricePanel.innerText()).includes('only price can be graded'));
      for(const factor of ['Price','Roster','Timeline'])assert.equal(await pricePanel.locator('[data-strategic-bar="'+factor+'"]').count(),1);
      for(const factor of ['Roster','Timeline'])assert.equal(await pricePanel.locator('[data-strategic-bar="'+factor+'"] [aria-label="Unavailable; no score or marker"]').count(),1);
      await pricePanel.getByText('Raw asset totals',{exact:true}).click();
      assert.ok((await pricePanel.innerText()).includes('before VBA'));
      await page.locator('#price-panel-test').evaluate(el=>el.remove());
      await page.evaluate(()=>{
        const panel=document.createElement('div');panel.id='chain-panel-test';
        panel.innerHTML=assetLineageHtml({teamA:{teamName:'Team 1'},teamB:{teamName:'Team 2'},
          assetLineage:{A:{roots:[{name:'Future first',status:'drafted',children:[{name:'Selected rookie',status:'no-recorded-exit'}]}],
            connection:{prior:[],links:[{id:'draft:p',kind:'draft',at:1700000000000}],mixed:[],retained:[],total:null,account:{investment:3000,points:12,scoredStarts:1}}},
            B:{roots:[]}},marketReturn:{A:{edge:-200}}});
        document.body.append(panel);
      });
      const chain=page.locator('#chain-panel-test');
      assert.match(await chain.innerText(),/0 later exchanges · 1 draft conversions/);
      assert.match(await chain.innerText(),/connected assets later supplied verified starter points/);
      assert.equal(await chain.getByText('Selected rookie',{exact:false}).isVisible(),false);
      const completeChain=chain.getByText(/Complete asset chain/).first();
      await completeChain.focus();
      await completeChain.press('Enter');
      const branch=chain.getByText('Show resulting assets');
      await branch.focus();
      await branch.press('Enter');
      assert.equal(await chain.getByText('Selected rookie',{exact:false}).isVisible(),true,'Lineage branch must open by keyboard');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Trade chain overflow '+width);
      await chain.evaluate(el=>el.remove());

      await page.locator('#moreGrades').click();
      assert.equal(await page.locator('#list > button').count(),Math.min(31,gradeSize*2),'Show more must expose next page '+width);
      await page.locator('#teamFilterBar select').selectOption('4');
      assert.equal(new URL(page.url()).searchParams.get('team'),'4','Trade Grades team filter is reflected in the URL');
      assert.equal(await page.locator('#list > button').count(),0,'Unpriced manager should not receive fake grades '+width);
      assert.equal(await page.locator('#list [data-ungraded-trade="UNPRICED"]').count(),1,'All trades must retain ungraded records');
      await page.locator('#leagueTradesGraded').click();
      assert.ok(await page.locator('#empty').isVisible(),'Reliable grades view excludes unpriced records');
      await page.locator('#leagueTradesMissing').click();
      assert.equal(await page.locator('#list [data-ungraded-trade="UNPRICED"]').count(),1,'Missing evidence view preserves the record');
      await page.locator('#leagueTradesGraded').click();
      await page.locator('#teamFilterBar select').selectOption('');
      assert.equal(await page.locator('#list > button').count(),gradeSize,'Changing filter resets pagination '+width);
      if(width>=1200){
        const cols=await page.locator('#list').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
        assert.equal(cols,2,'Desktop Trade Grades uses two columns at '+width);
      }else{
        const cols=await page.locator('#list').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);
        assert.equal(cols,1,'Trade Grades stays single-column below 1200px at '+width);
      }
      await page.locator('#sortToggle button',{hasText:'Win impact'}).click();
      assert.equal(new URL(page.url()).searchParams.get('sort'),'impact','Trade Grades sort is reflected in the URL');
      await page.goBack();
      await page.waitForFunction(()=>new URL(location.href).searchParams.get('sort')===null);
      assert.equal(await page.locator('#sortToggle button[aria-pressed="true"]').innerText(),'Most Recent','Trade Grades Back restores sort');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Grades overflow '+width);
      await runAxe(page,'Trade Grades '+width);
      await page.screenshot({path:path.join(OUT,'grades-'+width+'.png'),fullPage:true});
      assert.deepEqual(errors,[],'Browser JavaScript errors '+width);
      await page.close();console.log('PASS Chromium at '+width+'px: draft, activity, evidence parity, keyboard managers, paginated grades and no overflow');
    }
  }finally{await browser.close();await new Promise(r=>server.close(r))}
}
main().catch(e=>{console.error(e);process.exitCode=1});
