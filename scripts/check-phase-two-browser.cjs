'use strict';
// Reproducible local routes only. No real league, service calls, or archive uploads.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {gzipSync}=require('node:zlib');
const engine=process.argv[2]||'chromium',root=path.resolve(__dirname,'..');
const leagueId='123',season=String(new Date().getUTCFullYear());
const format=[2,0,1,10], trade=['2025-02-01','L',['11'],['22']];
function archive(year,trades){
  const json=JSON.stringify({season:year,leagues:{L:format},trades});
  // The second gzip crosses a 256 KiB read boundary in each scan.
  const buffer=year===2025?gzipSync(json+' '.repeat(270000),{level:0}):gzipSync(json);
  return {name:year+'.json.gz',mimeType:'application/gzip',buffer};
}
async function run(){
  const browser=await require('playwright')[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH||undefined}:{});
  // Some engines fetch worker scripts outside Playwright's page routes.
  // Bind a loopback port for that one file, keeping all data requests mocked.
  const server=require('node:http').createServer((req,res)=>{
    if(req.url.split('?')[0]!=='/vault-archive-search-worker.js')return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'application/javascript'});
    res.end(fs.readFileSync(path.join(root,'vault-archive-search-worker.js')));
  });
  try{
    await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
    const origin='http://127.0.0.1:'+server.address().port;
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,serviceWorkers:'block'});
    page.setDefaultTimeout(20000);
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      if(location.search.includes('456'))Object.defineProperty(window,'structuredClone',{value:undefined});
      localStorage.setItem('vault_my_team_123','1');
      localStorage.setItem('vault_my_team_456','3');
    });
    let skipReceipt=false,dropRecent=true;
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url()),p=u.pathname;
      if(u.origin===origin&&p==='/vault-archive-search-worker.js')return route.continue();
      requests.push(p);
      const json=data=>route.fulfill({json:data,headers:{'Access-Control-Allow-Origin':'*'}});
      if(u.hostname==='api.sleeper.app'){
        const id=p.split('/')[3];
        if(p==='/v1/state/nfl')return json({season,week:1});
        if(p.endsWith('/users'))return json([]);
        if(p.endsWith('/rosters'))return json(Array.from({length:10},(_,i)=>({
          roster_id:i+1,owner_id:null,players:[String(i+1)],starters:[],settings:{wins:0,ties:0,losses:0,fpts:0}
        })));
        if(p==='/v1/league/'+id)return json({league_id:id,name:'QA '+id,season,status:'pre_draft',total_rosters:10,
          settings:{type:2,playoff_teams:6,playoff_week_start:15,draft_rounds:4},roster_positions:['QB','SUPER_FLEX','BN'],scoring_settings:{rec:1}});
        return json([]);
      }
      if(u.origin!==origin)return route.abort();
      if(p.endsWith('/health-summary.json')&&skipReceipt)return route.abort('failed');
      if(p.endsWith('/recent-sf.json')){
        if(dropRecent){dropRecent=false;return route.fulfill({body:'{"trades":[',contentType:'application/json'})}
        return json({names:{11:['First Receiver'],22:['Second Player']},trades:[['2025-02-01',[['11',100]],[['22',120]],[2,0,10]]]});
      }
      if(p.endsWith('/market-history/player-history.json'))return json({players:{
        'first receiver':{pos:'WR',m:[['2025-01',2,1,null]]},
        'second player':{pos:'RB',m:[['2024-01',1,1,5]]}
      }});
      if(p.includes('/archive-lookup/'))return json({schema:1,season:p.slice(-9,-5),
        assets:{11:[null,[1,[[trade[0],format,...trade.slice(2)]]]],22:[null,[1,[]]]},
        counterparties:{schema:1,assets:['11','22'],rows:[[0,1,0,0,1,1]]}});
      const file=path.resolve(root,'.'+p);
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
      return route.fulfill({path:file});
    });
    const go=(file,id=leagueId)=>page.goto(origin+'/'+file+'.html?league_id='+id,{waitUntil:'domcontentloaded'});
    const l=s=>page.locator(s),click=s=>l(s).click(),wait=async(s,t)=>{
      try{await page.waitForFunction(([s,t])=>document.querySelector(s)?.textContent.includes(t),[s,t])}
      catch(e){throw Error(s+' expected '+t+', got '+(await l(s).textContent()).slice(0,160)+' '+errors.join(', '),{cause:e})}
    };
    const narrow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow');
    const count=key=>requests.filter(p=>p.endsWith(key)).length;
    await go('status');
    await wait('#status','Counts checked');
    assert.deepEqual(requests.filter(p=>p.startsWith('/data/')),['/data/market-history/health-summary.json']);
    await narrow();
    const statusPhone=await page.evaluate(()=>innerWidth<768);
    for(const key of ['values','trades','formats','research','crawl','services','jobs']){
      const panel='[data-diagnostic="'+key+'"]';
      if(statusPhone){
        await click('[data-status-go="'+key+'"]');
        await wait(panel+'>p','Checked');
        await click('#statusPhoneBack');
        await page.waitForFunction(()=>document.body.dataset.statusView==='landing');
      }else{
        await click(panel+'>summary');
        await wait(panel+'>p','Checked');
        await click(panel+'>summary');
      }
    }
    assert.equal(count('health-summary.json'),1);
    assert.equal(count('players-sf.json')+count('ktc-values.json')+count('projections.json'),0);
    skipReceipt=true;await click('#summaryRefresh');await wait('#status','may be stale');
    const stale=await l('#status').textContent();
    await l('#summaryRefresh').tap();
    await page.waitForFunction(()=>!document.querySelector('#summaryRefresh').disabled);
    assert.equal(await l('#status').textContent(),stale);
    skipReceipt=false;await click('#summaryRefresh');await wait('#status','Counts checked');
    assert.equal(count('health-summary.json'),4);
    console.log('PASS',engine,'progressive diagnostics, receipt cache, explicit refresh and recovery');

    requests.length=0;await go('trade_database');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Updated'));
    assert.equal(count('/league/123'),1);
    const zoom=await page.addStyleTag({content:'html{font-size:200% !important}'});
    await narrow();
    const pick=l('#dbFilters [data-v="Pick"]');
    await pick.press('Enter');
    assert.ok(await pick.evaluate(b=>b.matches(':focus')&&b.getAttribute('aria-pressed')==='true'));
    await l('#dbFilters [data-v="7000"]').tap();
    await l('#dbFilters [data-v="3"]').tap();
    assert.equal(await l('#dbFilters [aria-pressed="true"][data-v]:not([data-v=""])').count(),3);
    await narrow();await zoom.evaluate(el=>el.remove());
    if(await page.evaluate(()=>innerWidth<768)){
      await click('#dbPhoneArchiveBtn');
      await l('#archiveA').waitFor({state:'visible'});
      assert.equal(new URL(page.url()).hash,'#archive','phone archive research opens its focused view and link');
    }
    await l('#archiveA').fill('First Receiver');await l('#archiveB').fill('Second Player');
    await l('#archiveFormat').selectOption('sf');
    if(!count('/recent-sf.json')){await click('#archiveGo');await wait('#archiveStatus','unavailable')}
    await click('#archiveGo');await wait('#archiveStatus','1 matching');
    await l('#archiveTeams').selectOption('12');await click('#archiveGo');await wait('#archiveStatus','0 matching');
    await l('#archiveTeams').selectOption('10');await l('#archiveA').press('Enter');await wait('#archiveStatus','1 matching');
    assert.equal(count('/recent-sf.json'),2);
    await l('#historicalPlayer').evaluate(el=>el.closest('details').open=true);
    await l('#historicalPlayer').fill('First Receiver');
    await l('#historicalPlayer').press('Enter');
    await wait('#historicalResults','2 observed trades');
    await l('#historicalYear').selectOption('2024');
    await wait('#historicalResults','No published months');
    assert.doesNotMatch(await l('#historicalResults').textContent(),/0 observed trades/);
    await l('#historicalYear').selectOption('2025');
    await wait('#historicalResults','price unavailable');
    await l('#deepArchiveAsset').evaluate(el=>el.closest('details').open=true);
    await l('#deepArchiveAsset').fill('11');await l('#deepArchiveOther').fill('22');
    await l('#deepArchiveQB').selectOption('2');await click('#deepArchiveGo');
    await wait('#deepArchiveResults','1 completed trades on opposite sides');
    await click('#deepArchiveAll');await wait('#deepArchiveStatus','Compared');
    await l('#rawArchiveFiles').evaluate(el=>el.closest('details').open=true);
    const a=archive(2024,{same:trade,conflict:trade,invalid:['2025-02-30',...trade.slice(1)]});
    const b=archive(2025,{same:trade,conflict:[trade[0],'L',['11'],['33']]});
    await l('#rawArchiveFiles').setInputFiles([a,b]);
    // Check the selected filenames, compressed sizes and gzip headers.
    const files=await l('#rawArchiveFiles').evaluate(async el=>Promise.all([...el.files].map(async f=>[f.name,f.size,Array.from(new Uint8Array(await f.arrayBuffer()).slice(0,3))])));
    assert.deepEqual(files,[a,b].map(f=>[f.name,f.buffer.length,[31,139,8]]));
    await l('#rawArchiveFormat').selectOption('2');
    await page.evaluate(()=>{document.querySelector('#rawArchiveGo').click();document.querySelector('#rawArchiveCancel').click()});
    await wait('#rawArchiveProgress','cancelled');
    await click('#rawArchiveGo');await wait('#rawArchiveProgress','Completed');
    await wait('#localArchiveResult','1 unique matching');
    const download=page.waitForEvent('download');
    await click('#rawArchiveSave');
    const report=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
    await l('#rawArchiveFormat').selectOption('1');
    assert.ok(await l('#rawArchiveSave').isHidden());
    assert.equal(await l('#localArchiveResult').textContent(),'');
    await l('#rawArchiveFormat').selectOption('2');
    assert.equal(report.oneForOne,1);assert.equal(report.coverage.conflicts,1);assert.equal(report.coverage.invalid,1);
    await l('#rawArchiveFiles').setInputFiles({...a,buffer:a.buffer.subarray(0,-8)});
    await click('#rawArchiveGo');await wait('#rawArchiveProgress','Download it again');
    assert.ok(await l('#rawArchiveSave').isHidden());
    assert.equal(await l('#localArchiveResult').textContent(),'');
    await l('#rawArchiveFiles').setInputFiles(a);await click('#rawArchiveGo');await wait('#rawArchiveProgress','Completed');
    const openReport=d=>l('#localArchiveFile').setInputFiles({name:'report.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
    await openReport({...report,query:{...report.query,asset:'333'}});
    await wait('#localArchiveResult','do not match');
    await openReport(report);await wait('#localArchiveResult','1 unique matching');
    assert.ok(await l('#rawArchiveSave').isHidden());
    for(const width of [320,768,1280]){await page.setViewportSize({width,height:812});await narrow()}
    console.log('PASS',engine,'archive interruption, retry, filters, conflicts, cancellation, download and import');
    for (const id of ['123','456','123']) {
      requests.length=0;
      await go('trade',id);
      await page.waitForFunction(()=>typeof Negotiation!=='undefined'&&Negotiation.styles&&typeof teams!=='undefined'&&teams.length===10);
      assert.equal(await page.evaluate(()=>String(teamOf('A').rosterId)),id==='123'?'1':'3');
      const prefix='/v1/league/'+id;
      for(const suffix of ['','/rosters','/users','/drafts','/traded_picks',...Array.from({length:19},(_,i)=>'/transactions/'+i)])
        assert.equal(count(prefix+suffix),1,'fresh request '+suffix);
      assert.equal(await page.evaluate(()=>selectedA.size+selectedB.size),0);
      await page.evaluate(()=>selectedA.add('qa'));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',engine,'three calculator loads with isolated rosters, selections and requests');
  }finally{server.close();await browser.close()}
}
run().catch(e=>{console.error(e);if(process.env.GITHUB_ACTIONS)console.error('::error::'+String(e.stack).split('\n').slice(0,8).join(' '));process.exitCode=1});
