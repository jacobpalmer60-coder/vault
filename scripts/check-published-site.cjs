'use strict';
// Public Pages smoke check. No Sleeper reads, linked leagues, worker calls or analytics.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {setTimeout: delay} = require('node:timers/promises');

(async()=>{
  const base = process.argv.includes('--local') ? 'http://127.0.0.1:5197/' : 'https://jacobpalmer60-coder.github.io/vault/';
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:375,height:812},serviceWorkers:'block'});
    await page.route('**/*',route=>route.request().url().startsWith(base) ? route.continue() : route.abort());
    const scripts = ['vault-core.js','vault-nav.js'].map(file=>{
      const tag = fs.readFileSync('patch_notes.html','utf8').match(new RegExp(file.replace('.','\\.')+'[?]v=[a-f0-9]+'));
      assert.ok(tag, file+' version missing');
      return tag[0];
    });
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const tradeSource=fs.readFileSync('trade.html','utf8');
    const planTag=tradeSource.match(/roster-plan\.js\?v=[a-f0-9]+/)[0];
    const coachTag=tradeSource.match(/coach\.js\?v=[a-f0-9]+/)[0];
    const release=process.env.GITHUB_SHA||'local';
    for(let attempt=0;attempt<10;attempt++){
      const query='?release='+release+'-'+attempt;
      const res=await page.goto(base+'patch_notes.html'+query,{timeout:20000});
      const src=await page.locator('script[src]').evaluateAll(tags=>tags.map(t=>t.getAttribute('src')));
      if(res.ok()&&scripts.every(tag=>src.includes(tag))){
        // Data-only releases can publish the same core tags before Pages
        // finishes publishing the revised Calculator and Coach assets.
        const [trade,analyzer,coach]=await page.evaluate(async urls=>Promise.all(urls.map(async url=>{
          const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000)}).catch(()=>null);
          return res?.ok?res.text():'';
        })),[base+'trade.html'+query,base+'team-analyzer.html'+query,base+coachTag+'&release='+release+'-'+attempt]);
        if(trade.includes(coachTag)&&trade.includes(planTag)&&analyzer.includes(planTag)&&
          coach.includes('function coachDiscoverySnapshot')&&coach.includes('Open in Calculator'))break;
      }
      if(attempt===9)throw new Error('Pages has not served the matching Vault, planner and Coach releases');
      await delay(15000);
    }
    await page.addScriptTag({url:base+planTag});
    assert.deepEqual(await page.evaluate(()=>{
      const pool=[{id:'r',pos:'RB',ppg:20},{id:'w',pos:'WR',ppg:10},{id:'t',pos:'TE',ppg:6}];
      const slots=['FLEX','RB'];
      return [Vault.missedGameCost({plist:pool},slots).drops.get('w').drop,
        RosterPlan.snapshot({plist:pool},slots).points,
        Vault.windowYearsText({startYear:2026,inWindow:[true,false,true]})];
    }),[4,30,'2026, 2028']);
    // Verify the deployed arithmetic too. Synthetic evidence, no external reads.
    assert.deepEqual(await page.evaluate(()=>{
      const settings={start_week:3,playoff_week_start:5,league_average_match:1};
      return [Vault.regularClock(settings,2).done,Vault.scoredRows([{points:88,custom_points:0}])[0].points,
        Vault.computeReplacementLevels({players:[]},new Map(),['QB'],2).QB];
    }),[3,0,null]);
    await page.locator('#findNote').fill('zzzzzz-no-matches');
    assert.equal(await page.locator('#notes li').count(),0);
    await page.locator('#findNote').fill('');
    await page.locator('#moreNotes').click();
    assert.ok(await page.locator('#notes li').count()>24);
    assert.ok(await page.evaluate(()=>typeof Vault.buildTeamValueHistory==='function' && !!document.querySelector('#vault-nav header') && document.documentElement.scrollWidth<=innerWidth));
    await page.goto(base+'status.html?release='+(process.env.GITHUB_SHA || 'local'),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Counts checked'));
    assert.equal(await page.locator('[data-diagnostic][open]').count(),0);
    if(await page.evaluate(()=>innerWidth<768)) await page.locator('[data-status-go="values"]').click();
    await page.locator('[data-diagnostic="values"] summary').press('Enter');
    await page.waitForFunction(()=>document.querySelector('#values')?.textContent.includes('KTC values'));
    assert.ok(await page.evaluate(()=>typeof Vault.prepareTradeLoad==='function' && document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('PASS',base,'public navigation, search, pagination and release scripts',scripts);
  } finally {
    await browser.close();
  }
})().catch(e=>{ console.error(e);process.exitCode=1; });
