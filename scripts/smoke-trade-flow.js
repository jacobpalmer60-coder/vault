#!/usr/bin/env node
'use strict';
/*
 Browser exercise for both sides of a real populated Vault trade.
 Start local site: npx serve -l 5191 .
 Install browser driver: npm i --no-save puppeteer-core
 Run: node scripts/smoke-trade-flow.js <Sleeper league ID>
 Optionally set BASE, CHROME, SHOTS (screenshot destination).
 This opens the REAL calculator; it does not fake server responses.
 */
const fs=require('node:fs'),path=require('node:path');
const puppeteer=require('puppeteer-core');
const leagueId=process.argv[2];
const base=process.env.BASE||'http://localhost:5191';
const browserPath=process.env.CHROME||[
 'C:/Program Files/Google/Chrome/Application/chrome.exe',
 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
 '/usr/bin/google-chrome',
 '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(p=>fs.existsSync(p));
if(!leagueId||!browserPath){console.error('Usage: node scripts/smoke-trade-flow.js <leagueId> (set CHROME if necessary)');process.exit(2)}
const sizes=[['desktop',1280,900],['phone',375,812],['small-phone',320,700]];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await puppeteer.launch({executablePath:browserPath,headless:true,args:['--no-sandbox','--disable-setuid-sandbox']});
 let failures=0;
 try{
  for(const [name,width,height] of sizes){
   const page=await browser.newPage();
   // Vault requires a saved league AND team before a tool can open. Each
   // viewport runs in a fresh browser page, so seed a temporary team id.
   // Actual teams and the chosen test trade are discovered from live rosters
   // below. Never depend on a user having completed the entry screen.
   await page.evaluateOnNewDocument(id=>{
    try{
     localStorage.setItem('vault_league_id',String(id));
     localStorage.setItem('vault_my_team_'+id,'1');
    }catch{}
   },leagueId);
   const errors=[];
   page.on('pageerror',e=>errors.push('page error: '+e.message));
   await page.setViewport({width,height,deviceScaleFactor:1,isMobile:width<600,hasTouch:width<600});
   try{
    await page.goto(base+'/trade.html?league_id='+encodeURIComponent(leagueId),{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>
      (typeof teams!=='undefined'&&teams.length>=2&&teams.some(t=>t.assets?.length)) ||
      (location.pathname==='/'&&new URLSearchParams(location.search).has('next')) ||
      !!document.querySelector('#status.text-red-400'),
      {timeout:60000});
    const loaded=await page.evaluate(()=>({
      ready:typeof teams!=='undefined'&&teams.length>=2&&teams.some(t=>t.assets?.length),
      url:location.pathname+location.search,status:document.getElementById('status')?.textContent||''
    }));
    if(!loaded.ready)throw Error('Trade calculator did not load teams at '+loaded.url+
      (loaded.status?' — '+loaded.status:'')+
      '. Check Sleeper connectivity and local Vault server.');
    const prepared=await page.evaluate(()=>{
      if(innerWidth<768)openTradePicker('B');
      if(!document.getElementById('setup').classList.contains('hidden')){
        document.getElementById('loadRostersBtn').click();
      }
      const options=teams.filter(t=>t.assets.some(a=>a.type==='player'&&a.value>0));
      if(options.length<2)return {error:'Not enough teams with priced players'};
      const [a,b]=options;
      const selA=document.getElementById('teamA'),selB=document.getElementById('teamB');
      if(!selA.closest('#rosterPanelA')||!selB.closest('#rosterPanelB'))return {error:'Team selectors are not inside their roster headers'};
      selB.value='';selB.dispatchEvent(new Event('change'));
      // Enhanced team selects retain a hidden native element and expose a visible combobox.
      const picker=selB.nextElementSibling?.matches('.vs-wrap')?selB.nextElementSibling.querySelector('[role="combobox"]'):selB;
      if(!picker?.getClientRects().length||!document.getElementById('rosterBodyB').classList.contains('hidden'))return {error:'Unselected partner must retain visible team selector and hide only roster body'};
      selA.value=String(a.rosterId);selA.dispatchEvent(new Event('change'));
      selB.value=String(b.rosterId);selB.dispatchEvent(new Event('change'));
      const aa=a.assets.find(x=>x.type==='player'&&x.value>0);
      const bb=b.assets.find(x=>x.type==='player'&&x.value>0);
      if(!aa||!bb)return {error:'No priced trade assets'};
      selectedA.add(aa.key);selectedB.add(bb.key);
      updateTrade();
      return {A:a.teamName,B:b.teamName};
    });
    if(prepared.error)errors.push(prepared.error);
    if(!prepared.error&&width<600){
      await page.evaluate(()=>closeTradePicker());
      await page.waitForFunction(()=>document.body.dataset.tradePhoneView==='offer',{timeout:5000}).catch(()=>{});
      await delay(250);
    }
    if(!errors.length){
      const search=await page.evaluate(()=>{
        const a=document.getElementById('rosterSearchA'),b=document.getElementById('rosterSearchB');
        const before=JSON.stringify({A:[...selectedA],B:[...selectedB]});
        const grade=document.getElementById('diffLabel').innerText;
        const bBefore=document.getElementById('playersB').innerHTML;
        const q=teamOf('A').assets.find(x=>x.type==='player').name;
        a.value=q;a.dispatchEvent(new Event('input',{bubbles:true}));
        const found=[...document.querySelectorAll('#playersA [aria-pressed]')].some(x=>x.getAttribute('aria-label').includes(q));
        const independent=b.value===''&&document.getElementById('playersB').innerHTML===bBefore;
        b.value='zzzz-no-such-player-987654';b.dispatchEvent(new Event('input',{bubbles:true}));
        const empty=document.getElementById('playersB').innerText.includes('No matching players or picks');
        const retainsA=a.value===q;
        const unchanged=grade===document.getElementById('diffLabel').innerText&&before===JSON.stringify({A:[...selectedA],B:[...selectedB]});
        document.getElementById('clearRosterSearchA').click();document.getElementById('clearRosterSearchB').click();
        return {found,independent,empty,retainsA,unchanged,cleared:!a.value&&!b.value};
      });
      if(Object.values(search).some(v=>!v))errors.push('Independent roster search: '+JSON.stringify(search));
      const values=await page.evaluate(()=>{
        const a=document.getElementById('rosterValueA'),b=document.getElementById('rosterValueB');
        const button=document.getElementById('rosterValueButtonA'),panel=document.getElementById('rosterValuePanelA');
        const before=JSON.stringify({A:[...selectedA],B:[...selectedB]});
        const grade=document.getElementById('diffLabel').innerText;
        const initialHidden=panel.hidden;
        button.click();
        const opened=!panel.hidden&&button.getAttribute('aria-expanded')==='true';
        const bBefore=document.getElementById('playersB').innerHTML;
        const set=(el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));};
        const selected=side=>side==='A'?selectedA:selectedB;
        const expected=(side,limit)=>teamOf(side).assets.filter(x=>!selected(side).has(x.key)&&Number.isFinite(x.value)&&Math.round(x.value)>0&&Math.round(x.value)<=limit).length;
        const rows=side=>[...document.querySelectorAll('#players'+side+' div[role="button"][aria-pressed]')];
        const count=side=>rows(side).filter(row=>!row.closest('[data-trade-pinned]')).length;
        const pinned=side=>rows(side).filter(row=>row.closest('[data-trade-pinned]')&&row.getAttribute('aria-pressed')==='true').length===selected(side).size;
        set(a,3000);
        const correct=count('A')===expected('A',3000);
        const independent=b.value===b.max&&document.getElementById('playersB').innerHTML===bBefore;
        document.getElementById('rosterValueButtonB').click();set(b,5000);
        const bCorrect=count('B')===expected('B',5000)&&a.value==='3000';
        button.click();
        const retained=panel.hidden&&a.value==='3000'&&count('A')===expected('A',3000)&&pinned('A')&&pinned('B');
        const unchanged=before===JSON.stringify({A:[...selectedA],B:[...selectedB]})&&grade===document.getElementById('diffLabel').innerText;
        document.getElementById('clearRosterSearchA').click();document.getElementById('clearRosterSearchB').click();
        return {initialHidden,opened,correct,independent,bCorrect,retained,unchanged,reset:a.value===a.max&&b.value===b.max};
      });
      if(Object.values(values).some(v=>!v))errors.push('Expandable roster value filters: '+JSON.stringify(values));
      await page.evaluate(()=>tradeTab('teams'));
      await delay(250);
      const report=await page.evaluate(()=>{
        const visible=id=>{const el=document.getElementById(id);return !!el&&!el.classList.contains('hidden')&&el.getClientRects().length>0};
        const text=id=>document.getElementById(id)?.innerText||'';
        const a=text('analysisA'),b=text('analysisB');
        const labels=['Roster impact','What changes for this team','Lineup PPG','Draft capital (today)','Player value','Total team value'];
        // innerText may reflect uppercase CSS headings; require labels on both sides.
        const missing=labels.filter(label=>!a.toLowerCase().includes(label.toLowerCase())||!b.toLowerCase().includes(label.toLowerCase()));
        return {visibleA:visible('analysisA'),visibleB:visible('analysisB'),
          missing,wide:document.documentElement.scrollWidth-innerWidth,
          aTeam:a.slice(0,100),bTeam:b.slice(0,100)};
      });
      if(!report.visibleA||!report.visibleB)errors.push('one trade-side card is not visible');
      if(report.missing.length)errors.push('missing impact labels in both cards: '+report.missing.join(', '));
      if(report.wide>1)errors.push('trade is '+report.wide+'px wider than '+width+'px viewport');
      await page.evaluate(()=>tradeTab('stress'));
      // Both opening the panel and changing its inputs start asynchronous work.
      const waitForScenario=()=>page.waitForFunction(
        ()=>document.getElementById('stressResults')?.innerText.includes('What-if only'),
        {timeout:20000});
      await waitForScenario();
      const baseline=await page.evaluate(()=>{
        const verdictFingerprint=()=>{const el=document.getElementById('diffLabel');if(!el)return '';const c=el.cloneNode(true);c.querySelectorAll('#scenarioSaveStatus,#tradeArchiveStatus').forEach(n=>n.remove());return c.innerHTML};
        const gradeBefore=verdictFingerprint();
        const tradeBefore=JSON.stringify({A:[...selectedA].sort(),B:[...selectedB].sort()});
        const coachBefore=typeof negContext==='undefined'?null:JSON.stringify(negContext);
        const evenBefore=typeof evenFix==='undefined'?null:JSON.stringify({at:evenFix?.at,baseA:evenFix?.baseA,baseB:evenFix?.baseB,nowA:evenFix?.nowA,nowB:evenFix?.nowB});
        const defaultStress=document.getElementById('stressResults')?.innerText||'';
        for (const [id,value] of [['stressDecline','30'],['stressMissed','4']]) {
          const input=document.getElementById(id);
          input.value=value;
          input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        return {gradeBefore,tradeBefore,coachBefore,evenBefore,defaultStress};
      });
      await waitForScenario();
      const stressReport=await page.evaluate(({gradeBefore,tradeBefore,coachBefore,evenBefore,defaultStress})=>{
        const panel=document.getElementById('stressResults');
        const output=panel?.innerText||'';
        const visible=!!panel?.getClientRects().length;
        const changedScenario=output!==defaultStress;
        const controls=document.getElementById('stressControls')?.innerText||'';
        const declineLabel=document.getElementById('stressDeclineLabel')?.textContent;
        const missedLabel=document.getElementById('stressMissedLabel')?.textContent;
        const c=document.getElementById('diffLabel')?.cloneNode(true);c?.querySelectorAll('#scenarioSaveStatus,#tradeArchiveStatus').forEach(n=>n.remove());
        const gradeAfter=c?.innerHTML||'';
        return {visible,both:output.includes(preparedTeamName('A'))&&output.includes(preparedTeamName('B')),
          declared:output.includes('What-if only')&&output.includes('Trade impact'),
          gradeSame:gradeBefore===gradeAfter,gradeAfter,
          changedScenario,
          scenarioLabelsCorrect:declineLabel==='30%'&&missedLabel==='4',
          exposesBothAssumptions:controls.includes('Player exposed to downside')&&output.includes('Official grading, Even It Out and Trade Coach are unaffected'),
          tradeSame:tradeBefore===JSON.stringify({A:[...selectedA].sort(),B:[...selectedB].sort()}),
          coachSame:coachBefore===(typeof negContext==='undefined'?null:JSON.stringify(negContext)),
          evenSame:evenBefore===(typeof evenFix==='undefined'?null:JSON.stringify({at:evenFix?.at,baseA:evenFix?.baseA,baseB:evenFix?.baseB,nowA:evenFix?.nowA,nowB:evenFix?.nowB})),
          overshoot:document.documentElement.scrollWidth-innerWidth};
        function preparedTeamName(side){return teamOf(side).teamName}
      },baseline);
      if(!stressReport.visible||!stressReport.both||!stressReport.declared)
       errors.push('What-if scenario does not show the full two-manager analysis');
      if(!stressReport.gradeSame){let i=0;while(i<baseline.gradeBefore.length&&baseline.gradeBefore[i]===stressReport.gradeAfter[i])i++;errors.push('What-if scenario changed the official verdict at char '+i+': before='+JSON.stringify(baseline.gradeBefore.slice(Math.max(0,i-50),i+90))+' after='+JSON.stringify(stressReport.gradeAfter.slice(Math.max(0,i-50),i+90)));}
      if(!stressReport.changedScenario)errors.push('What-if controls did not change the results');
      if(!stressReport.scenarioLabelsCorrect)errors.push('What-if labels did not reflect requested inputs');
      if(!stressReport.exposesBothAssumptions)errors.push('What-if assumptions and grading separation not visible');
      if(!stressReport.tradeSame)errors.push('What-if scenario mutated the assets selected for trade');
      if(!stressReport.coachSame)errors.push('What-if scenario mutated Trade Coach negotiation state');
      if(!stressReport.evenSame)errors.push('What-if scenario mutated Even It Out state');
      if(stressReport.overshoot>1)errors.push('What-if scenario overflows by '+stressReport.overshoot+'px');
      {
       for(const tab of ['teams','stress','season','details','verdict']){
        await page.evaluate(t=>tradeTab(t),tab);
        const state=await page.evaluate(t=>({
          selected:document.querySelector('#tradeTabs [data-tt="'+t+'"]')?.getAttribute('aria-selected'),
          current:document.getElementById('tradeBar')?.dataset.tab,
          wide:document.documentElement.scrollWidth-innerWidth
        }),tab);
        if(state.current!==tab||state.selected!=='true')errors.push('mobile tab '+tab+' did not activate correctly');
        if(state.wide>1)errors.push('horizontal overflow in mobile tab '+tab);
       }
      }
      // Overview stays concise; Pricing is a first-class tab with full evidence.
      await page.evaluate(()=>tradeTab('verdict'));
      if(width<768) await page.waitForSelector('[data-strategic-bar="Overall"]',{visible:true,timeout:10000});
      else await page.waitForSelector('#pricingShortcut',{visible:true,timeout:10000});
      const initialAdvanced=await page.evaluate(()=>({
        visible:!!document.getElementById('tradeDecisionLens')?.getClientRects().length,
        answer:document.getElementById('verdictExplanation').innerText.includes('Why it matters:') && !!(document.getElementById('forYou').compareDocumentPosition(document.querySelector('[data-strategic-bar="Overall"]')) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(document.querySelector('[data-strategic-bar="Timeline"]').compareDocumentPosition(document.getElementById('verdictExplanation')) & Node.DOCUMENT_POSITION_FOLLOWING)
      }));
      if(initialAdvanced.visible||!initialAdvanced.answer)errors.push('simple-first verdict is not the default: '+JSON.stringify(initialAdvanced));
      const packageBefore=await page.evaluate(()=>JSON.stringify({A:[...selectedA],B:[...selectedB]}));
      const pricingSelector='#tradeTabs [data-tt="details"]';
      await page.$eval(pricingSelector,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      // Wait for stable, unobstructed geometry, then perform a genuine input event.
      await page.waitForFunction(sel=>{
        const el=document.querySelector(sel),r=el?.getBoundingClientRect();
        if(!r||!r.width||!r.height)return false;
        const x=r.left+r.width/2,y=r.top+r.height/2;
        return x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&el.contains(document.elementFromPoint(x,y));
      },{timeout:5000},pricingSelector);
      const inputTrace=await page.evaluate(sel=>{
        const el=document.querySelector(sel),r=el.getBoundingClientRect();
        window.__pricingInputTrace=[];
        for(const type of ['pointerdown','touchstart','pointerup','touchend','click'])document.addEventListener(type,e=>{window.__pricingInputTrace.push({type,target:e.target.closest?.('button')?.outerHTML.slice(0,220)||e.target.tagName,scrollY,prevented:e.defaultPrevented})},{capture:true,once:true});
        return {x:r.left+r.width/2,y:r.top+r.height/2,scrollY,viewport:innerWidth,visualWidth:visualViewport.width,scale:visualViewport.scale};
      },pricingSelector);
      if(width<600)await page.tap(pricingSelector);else await page.click(pricingSelector);
      if(await page.evaluate(()=>document.getElementById('tradeBar').dataset.tab)!=='details')console.log('Pricing input diagnostics',JSON.stringify({before:inputTrace,events:await page.evaluate(()=>window.__pricingInputTrace)}));
      const expanded=await page.evaluate(()=>({
        tab:document.getElementById('tradeBar').dataset.tab,
        selected:document.querySelector('#tradeTabs [data-tt="details"]').getAttribute('aria-selected'),
        visible:!!document.getElementById('tradeDecisionLens')?.getClientRects().length,
        evidence:!!document.querySelector('#advancedVerdict .trade-advanced-content')?.innerText.trim(),
        unchanged:JSON.stringify({A:[...selectedA],B:[...selectedB]}),
        wide:document.documentElement.scrollWidth-innerWidth
      }));
      if(expanded.tab!=='details'||expanded.selected!=='true'||!expanded.visible||!expanded.evidence||expanded.unchanged!==packageBefore||expanded.wide>1)errors.push('Pricing tab failed or mutated trade: '+JSON.stringify(expanded));
      await page.evaluate(()=>tradeTab('verdict'));
      if(width>=768){
        await page.$eval('#pricingShortcut',el=>{el.focus({preventScroll:true});});
        await page.keyboard.press('Enter');
      }else{
        await page.$eval('#tradeTabs [data-tt="details"]',el=>el.focus({preventScroll:true}));
        await page.keyboard.press('Enter'); await delay(150);
      }
      const shortcut=await page.evaluate(()=>({tab:document.getElementById('tradeBar').dataset.tab,visible:!!document.getElementById('tradeDecisionLens')?.getClientRects().length,unchanged:JSON.stringify({A:[...selectedA],B:[...selectedB]})}));
      if(shortcut.tab!=='details'||!shortcut.visible||shortcut.unchanged!==packageBefore)errors.push('Pricing shortcut keyboard activation failed: '+JSON.stringify(shortcut));
      const compareVisible=await page.evaluate(phone=>phone
        ? !!document.getElementById('tradePackage')?.getClientRects().length && !!document.querySelector('#tradeTabs [data-tt="details"]')?.getClientRects().length
        : !!document.getElementById('siteStatus')?.getClientRects().length && [...document.querySelectorAll('.trade-provider-links a')].length===3 && !!document.getElementById('tradePackage')?.getClientRects().length, width<768);
      if(!compareVisible)errors.push('other calculator results or selected offer not accessible in pricing');
      await page.evaluate(()=>tradeTab('verdict'));
      const layout=await page.evaluate(()=>{const a=document.getElementById('tradeBar').getBoundingClientRect(),r1=document.getElementById('rosterPanelA').getBoundingClientRect(),r2=document.getElementById('rosterPanelB').getBoundingClientRect(),grades=document.querySelector('.trade-grade-bars').getBoundingClientRect(),sites=document.getElementById('siteStatus').getBoundingClientRect();return {packages:!!document.getElementById('tradePackage')?.getClientRects().length,analysisAbove:a.bottom<=r1.top+1&&a.bottom<=r2.top+1,grouped:innerWidth<1024||(grades.right<=sites.left+1&&Math.abs(grades.top-sites.top)<45),rosters:innerWidth<768||(r1.right<=r2.left+1&&Math.abs(r1.top-r2.top)<2&&r1.width>0&&r2.width>0),wide:document.documentElement.scrollWidth-innerWidth,physicalWidth:visualViewport.width,layoutWidth:innerWidth};});
      if(width<768){
        if(!layout.packages||layout.wide>1||Math.abs(layout.physicalWidth-layout.layoutWidth)>1)errors.push('phone workspace layout: '+JSON.stringify(layout));
      }else if(!layout.analysisAbove||!layout.grouped||!layout.rosters||layout.wide>1||Math.abs(layout.physicalWidth-layout.layoutWidth)>1)errors.push('workspace layout: '+JSON.stringify(layout));
      await page.evaluate(()=>tradeTab('verdict'));
      if(width>=1024){
        const sizing=await page.evaluate(()=>{
          const coach=document.getElementById('coachLauncher'),tools=document.getElementById('tools'),a=document.getElementById('playersA'),b=document.getElementById('playersB'),sites=document.getElementById('siteStatus');
          const grades=document.querySelector('.trade-grade-bars').getBoundingClientRect();
          return {compactCoach:coach.getBoundingClientRect().width<tools.getBoundingClientRect().width*.5,
            adjustableRosters:[a,b].every(el=>getComputedStyle(el).resize==='vertical'&&getComputedStyle(el).overflowY==='auto'),
            compactSites:sites.getBoundingClientRect().width<=270&&getComputedStyle(sites).resize==='vertical',
            widerBars:grades.width>sites.getBoundingClientRect().width};
        });
        if(Object.values(sizing).some(v=>!v))errors.push('Desktop pane sizing: '+JSON.stringify(sizing));
      }
      // Adjustment must not be trapped in optional details or the height-limited analysis.
      const adjustment=await page.evaluate(()=>{
        const panel=document.getElementById('workBoth'),button=panel?.querySelector('button[onclick="evenSearch()"]');
        const before=JSON.stringify({A:[...selectedA],B:[...selectedB]});
        const visible=()=>button?.getClientRects().length>0&&getComputedStyle(button).visibility==='visible';
        const overview=visible()&&!panel.closest('details')&&!panel.closest('#tradeAnswer')&&button.textContent.trim()==='Even It Out';
        tradeTab('details');const pricing=visible();tradeTab('verdict');
        button?.click();
        return {overview,pricing,unchanged:before===JSON.stringify({A:[...selectedA],B:[...selectedB]}),status:!!document.getElementById('evenLine')?.textContent};
      });
      if(Object.values(adjustment).some(v=>!v))errors.push('Visible Even It Out action: '+JSON.stringify(adjustment));
      // On every viewport check the new entry and disclosure. On desktop also
      // run the real bounded league-wide search, without editing the builder.
      const beforeDiscover=await page.evaluate(()=>JSON.stringify({A:[...selectedA],B:[...selectedB]}));
      await page.evaluate(()=>{coachFresh();openCoach('coach')});
      await page.waitForFunction(()=>document.getElementById('coachBody')?.innerText.includes('Discover trade opportunities'),{timeout:10000});
      if(width>=600){
        await page.evaluate(()=>coachDiscoverStart());
        try { await page.waitForFunction(()=>Array.isArray(coachFlow().aimRun?.list)||coachFlow().aimRun?.error,{timeout:180000}); }
        catch(error){ const state=await page.evaluate(()=>({step:coachFlow().step,aim:coachFlow().aim,done:coachFlow().aimRun?.done,of:coachFlow().aimRun?.of,hasError:!!coachFlow().aimRun?.error})); throw Error('Discover timed out: '+JSON.stringify(state)+'; '+error.message); }
        if(await page.evaluate(()=>!!coachFlow().aimRun?.error))throw Error('Discover search reported a runtime failure');
        const discovery=await page.evaluate(()=>({partners:coachFlow().aimRun.partners??coachFlow().aimRun.stats?.teams,expected:teams.length-1-(coachFlow().aimRun.stats?.orphaned||0),orphaned:coachFlow().aimRun.stats?.orphaned||0,
          pass:coachFlow().aimRun.list.every(x=>x.evidence.ok&&x.r.yes),text:document.getElementById('coachBody').innerText,
          unchanged:JSON.stringify({A:[...selectedA],B:[...selectedB]})}));
        if(discovery.partners!==discovery.expected||!discovery.pass||!discovery.text.includes('not confirmed')||discovery.unchanged!==beforeDiscover){
          const failed=await page.evaluate(()=>coachFlow().aimRun.list.filter(x=>!(x.evidence.ok&&x.r.yes)).slice(0,2).map(x=>({teams:[x.r?.giveTeam?.teamName||x.r?.partner?.teamName,x.r?.getTeam?.teamName],evidence:x.evidence,yes:x.r?.yes})));
          errors.push('Coach Discover coverage, two-team checks, disclosure or builder isolation failed: '+JSON.stringify({partners:discovery.partners,expected:discovery.expected,pass:discovery.pass,notConfirmed:discovery.text.includes('not confirmed'),unchanged:discovery.unchanged===beforeDiscover,failed}));
        }
        const offer=await page.$('#coachBody .coach-discover-card');
        if(offer){
          const initial=await page.evaluate(()=>({open:document.querySelector('.coach-offer-details').open,text:document.querySelector('.coach-discover-card').innerText}));
          if(initial.open||!initial.text.includes('You receive')||!initial.text.includes('You send')||!initial.text.includes('Review trade'))errors.push('Discover card default hierarchy failed');
          await page.click('#coachBody .coach-offer-details > summary');
          const detail=await page.evaluate(()=>({open:document.querySelector('.coach-offer-details').open,text:document.querySelector('.coach-offer-details').innerText,unchanged:JSON.stringify({A:[...selectedA],B:[...selectedB]})}));
          if(!detail.open||!detail.text.includes('KTC adjusted')||detail.unchanged!==beforeDiscover)errors.push('Discover evidence disclosure mutated or hid the offer');
        }
      }
      await page.evaluate(()=>setView('builder'));
      if(width>=600){
        const other=await page.evaluate(()=>({id:String(teams.find(t=>String(t.rosterId)!==String(Vault.getMyTeamId(Vault.getLeagueId()))).rosterId),saved:String(Vault.getMyTeamId(Vault.getLeagueId()))}));
        await page.goto(base+'/trade.html?league_id='+encodeURIComponent(leagueId)+'&coach=discover&coach_for='+encodeURIComponent(other.id),{waitUntil:'domcontentloaded',timeout:60000});
        await page.waitForFunction(()=>typeof teams!=='undefined'&&teams.length>1&&typeof coachOpen==='function'&&coachOpen(),{timeout:60000});
        const subject=await page.evaluate(()=>({id:String(teamOf('A').rosterId),saved:String(Vault.getMyTeamId(Vault.getLeagueId()))}));
        if(subject.id!==other.id||subject.saved!==other.saved)errors.push('other-team Discover link did not preserve the saved team');
        await page.evaluate(()=>setView('builder'));
      }
      if(process.env.SHOTS){
       fs.mkdirSync(process.env.SHOTS,{recursive:true});
       await page.screenshot({path:path.join(process.env.SHOTS,'trade-'+name+'.png'),fullPage:true});
      }
    }
   }catch(e){errors.push(String(e.message||e).slice(0,220))}
   if(errors.length){failures++;console.log('FAIL '+name);errors.forEach(e=>console.log('  '+e))}
   else console.log('PASS '+name+' both teams, impact ledger, and responsive tabs');
   await page.close();
  }
 }finally{await browser.close()}
 console.log(failures?failures+' viewport(s) failed':'All three trade viewport scenarios passed');
 process.exit(failures?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
