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
    for(let attempt=0;attempt<6;attempt++){
      const res=await page.goto(base+'patch_notes.html?release='+(process.env.GITHUB_SHA || 'local')+'-'+attempt,{timeout:20000});
      const src=await page.locator('script[src]').evaluateAll(tags=>tags.map(t=>t.getAttribute('src')));
      if(res.ok() && scripts.every(s=>src.includes(s))) break;
      if(attempt===5) throw new Error('Pages has not served the release asset versions');
      await delay(15000);
    }
    await page.locator('#findNote').fill('zzzzzz-no-matches');
    assert.equal(await page.locator('#notes li').count(),0);
    await page.locator('#findNote').fill('');
    await page.locator('#moreNotes').click();
    assert.ok(await page.locator('#notes li').count()>24);
    assert.ok(await page.evaluate(()=>typeof Vault.buildTeamValueHistory==='function' && !!document.querySelector('#vault-nav header') && document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('PASS',base,'public navigation, search, pagination and release scripts',scripts);
  } finally {
    await browser.close();
  }
})().catch(e=>{ console.error(e);process.exitCode=1; });
