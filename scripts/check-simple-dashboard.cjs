'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),today=read('today.html'),home=read('index.html');
const order=['id="tiles"','id="discoverLink"','id="teamOutlook"','id="actionBox"','id="teamDetails"'];
assert.ok(order.every((k,i)=>today.includes(k)&&(i===0||today.indexOf(k)>today.indexOf(order[i-1]))));
for(const k of ['Find a trade','Check a trade','Review my roster','Not enough data','No clear need','Suggested direction'])assert.ok(today.includes(k),k);
assert.ok(today.includes('vault_lastvisit_${Vault.getLeagueId()}_${me.rosterId}'));
assert.ok(today.includes("Vault.linkTo('trade.html',leagueId)+'&coach=discover'"));
assert.ok(today.includes('data-dashboard-section="overview"') && today.includes('data-dashboard-section="overview opportunities"'));
assert.ok(home.includes('<details id="leagueIdDetails"')&&home.includes('role="alert"'));
assert.ok(home.includes('request !== activation')&&home.includes('finally { loadBtn.disabled = false'));
assert.ok(home.includes("return Vault.linkTo('today.html', id)"));
console.log('PASS simple-first dashboard structure, quick actions, optional analysis, team-isolated visit history and onboarding request guards');

const css=read('vault.css'),trade=read('trade.html'),nav=read('vault-nav.js');
const stamp=f=>{const b=Buffer.from(read(f).replace(/\r\n/g,'\n'));return require('node:crypto').createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex').slice(0,8)};
for(const page of fs.readdirSync(path.join(__dirname,'..')).filter(x=>x.endsWith('.html'))){
 const html=read(page);
 if(html.includes('vault.css?'))assert.ok(html.includes('vault.css?v='+stamp('vault.css')),page+' shared visual version');
 if(html.includes('vault-nav.js?'))assert.ok(html.includes('vault-nav.js?v='+stamp('vault-nav.js')),page+' shared navigation version');
}
assert.ok(today.includes('dash-action-primary')&&today.includes('vault-dashboard'));
assert.ok(trade.indexOf('id="siteStatus"')>trade.indexOf('id="tradeAnswer"'));
assert.ok(trade.indexOf('class="trade-provider-links"')<trade.indexOf('id="tradeAnswer"'));
assert.ok(trade.includes('id="tradePackage"')&&trade.includes('id="tradeBuildColumn"'));
assert.ok(trade.includes('data-tab="details"] #siteStatus:not(.hidden)'));
assert.ok(trade.includes('id="advancedVerdict"')&&trade.includes('Pricing breakdown and team plans')&&trade.includes('Why it matters:'));
assert.ok(trade.includes("basis:'market'"),'no unsupported individual willingness claim in the verdict');
for(const group of ['League','Trade','Players','Market','More'])assert.ok(nav.includes("name:'"+group+"'"),'Missing workspace '+group);
assert.ok(nav.includes('repeat(4,minmax(0,1fr))')&&nav.includes('vn-sidebar')&&nav.includes("Vault.linkTo('today.html',leagueId)"));
for(const key of ['trade_home','trade_lineage','players','market'])assert.ok(nav.includes("key:'"+key+"'"),'Missing mobile destination '+key);
assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname,'..','trade_home.html'))&&require('node:fs').existsSync(require('node:path').join(__dirname,'..','players.html')),'Trade chooser and Players pages exist');
assert.ok(nav.includes('[RESEARCH,...INFO]')&&today.includes('myTradeResultsLink'));
const league=read('app.html');assert.ok(league.includes('leagueCardView')&&league.includes('leagueTableView')&&league.includes('vault_league_layout'));
assert.ok(css.includes('prefers-reduced-motion')&&css.includes('min-height:44px'));
console.log('PASS modern shared visual assets, task-led navigation and progressive trade evidence');

const analyzer=read('team-analyzer.html'),managers=read('managers.html'),rankings=read('player_rankings.html');
assert.ok(analyzer.includes('More roster statistics')&&analyzer.includes('Data and projection coverage'));
assert.ok(analyzer.includes('&coach=discover&coach_for=')&&trade.includes("setupA.value = coachFor"));
assert.ok(managers.includes('More trade stats')&&managers.includes('managerColumnsExpanded'));
assert.ok(managers.includes('managerSummaryTable')&&managers.includes('managerMarketDetails'));
assert.ok(rankings.includes('More player stats')&&rankings.includes('rankingTable')&&rankings.includes('data-columns="basic"'));
console.log('PASS all-roster Discover access, progressive roster statistics, manager columns and player ranking evidence');

assert.ok(analyzer.includes('id="tradePerformanceCard"')&&analyzer.includes('includeManagerPortfolio:true'));
assert.ok(managers.includes('manager-inspector')&&managers.includes('inspectorDesktop'));
assert.ok(trade.includes('id="pricingShortcut"')&&trade.includes('<section id="tradeDetails"')&&trade.indexOf('id="advancedVerdict"')>trade.indexOf('id="tradeDetails"'));
assert.ok(!trade.includes('disclosurePointer')&&!trade.includes('<details id="advancedVerdict"'),'Pricing must not depend on a nested disclosure or pointer timing');

assert.ok(trade.includes('.trade-workspace .trade-rosters{grid-template-columns:repeat(2,minmax(0,1fr))'),'desktop keeps both roster columns');
assert.ok(trade.includes('#tradeBar[data-tab="verdict"] #siteStatus{max-height:230px;overflow:auto'),'external comparison remains compact in Overview');

const searchStart=trade.indexOf('function rosterSearchMatches('),searchEnd=trade.indexOf('function clearRosterSearch(',searchStart);
assert.ok(searchStart>=0&&searchEnd>searchStart);
const matches=require('node:vm').runInNewContext(trade.slice(searchStart,searchEnd)+'\nrosterSearchMatches;');
assert.ok(matches({name:"Ja'Marr Chase",pos:'WR',team:'CIN',type:'player'},'chase wr'));
assert.ok(matches({name:'2027 Early 1st',type:'pick',year:2027,round:1},'2027 1st'));
assert.ok(matches({name:'José Example'},'jose'));
assert.ok(!matches({name:'Bijan Robinson',pos:'RB'},'chase'));
for(const side of ['A','B'])assert.ok(trade.includes('id="rosterSearch'+side+'"')&&trade.includes('id="clearRosterSearch'+side+'"'));
const filter=trade.slice(trade.indexOf('function filterRoster('),trade.indexOf('function render(side,'));
assert.ok(filter.includes('renderRosterAssets(side,team)')&&!filter.includes('updateTrade('));
assert.ok(trade.includes('.trade-page #main{max-width:none;width:100%}'));
console.log('PASS independent roster search matching, read-only filter path and fluid desktop width');

for(const side of ['A','B']){
 const start=trade.indexOf('id="rosterPanel'+side+'"'),end=trade.indexOf('</section>',start),panel=trade.slice(start,end);
 assert.ok(start>=0&&end>start&&panel.includes('id="team'+side+'"')&&panel.includes('id="rosterSearch'+side+'"')&&panel.indexOf('id="team'+side+'"')<panel.indexOf('id="rosterSearch'+side+'"'),'team selector belongs in its own roster header');
}
assert.ok(!trade.includes('<section class="trade-matchup"'),'no duplicate team-selection panel');
assert.ok(trade.includes("getElementById('rosterBodyB').classList.add('hidden')")&&!trade.includes("getElementById('rosterPanelB').classList.add('hidden')"),'partner selector stays available without a selected team');
assert.ok(trade.includes('#emptyState.hidden{display:none}'),'empty offer must not occupy space during a trade');
console.log('PASS roster header selectors, unselected partner availability and compact offer state');

const valueStart=trade.indexOf('function rosterValueMatches('),valueEnd=trade.indexOf('function rosterValueFilter(',valueStart);
const valueMatches=require('node:vm').runInNewContext(trade.slice(valueStart,valueEnd)+'\nrosterValueMatches;');
assert.ok(valueMatches({value:2999},'lt:3000'));
assert.ok(!valueMatches({value:3000},'lt:3000'));
assert.ok(valueMatches({value:3000},'gte:3000'));
assert.ok(!valueMatches({value:2999},'gte:3000'));
assert.ok(!valueMatches({value:null},'lt:3000'));
assert.ok(!valueMatches({value:0},'lt:3000'));
assert.ok(valueMatches({value:0},''));
assert.ok(!valueMatches({value:2999.9},'lt:3000'),'filter agrees with displayed rounded value');
assert.ok(valueMatches({value:3000},'lte:3000'));
assert.ok(!valueMatches({value:3001},'lte:3000'));
assert.ok(!valueMatches({value:1},'lte:0'));
for(const side of ['A','B'])assert.ok(trade.includes('id="rosterValue'+side+'" type="range"')&&trade.includes('id="rosterValuePanel'+side+'" class="trade-value-panel" hidden')&&trade.includes('id="rosterValueButton'+side+'"'));
for(const side of ['A','B'])assert.ok(trade.includes('id="rosterValue'+side+'"'));
assert.ok(trade.includes('rosterSearchMatches(a,query)&&rosterValueMatches(a,valueFilter)'));
console.log('PASS expandable value sliders, inclusive maximum, threshold boundaries and unknown values');

assert.ok(today.includes('class="dash-workspace"')&&today.includes('class="dash-rail"')&&today.includes('data-vault-page="trade_grades.html"'));
assert.ok(today.includes('id="dashboardLoading"')&&today.includes("finally { $('dashboardLoading').hidden=true; }"));
assert.ok(today.includes("tile('Team record'")&&today.includes("tile('Roster value'")&&today.includes("overviewTile('Roster value'"),'League home shows record and roster value first');
assert.ok(css.includes('.vault-dashboard .dash-kpis')&&css.includes('.vault-dashboard .dash-quick-grid')&&css.includes('.vault-dashboard .dash-rail'));
console.log('PASS immediately visible team metrics, compact actions, league trade shortcut, responsive dashboard and loading cleanup');

assert.ok(nav.includes('v2DirectorySearch')&&nav.includes('destinationSections')&&nav.includes("key:'managers',name:'Managers'"));
assert.ok(today.includes('mountStrengthBoard')&&today.includes('renderRosterMap')&&today.includes('ranks withheld'));
console.log('PASS Vault 2 workspace directory, evidence-first league strength and roster composition');

;(async()=>{
const vm=require('node:vm');
const html=read('app.html');
const start=html.indexOf("let leagueView='standings'"),end=html.indexOf("async function load()",start);
assert.ok(start>=0&&end>start,'League command-center functions exist');
const elements=new Map();
const element=id=>{if(!elements.has(id))elements.set(id,{scrollIntoView(){},hidden:false,textContent:'',innerHTML:'',setAttribute(k,v){this[k]=v;}});return elements.get(id)};
let calls=0,draws=0,release;
const ctx={document:{getElementById:element},Vault:{escapeHtml:s=>String(s),getLeagueId:()=> '123',linkTo:p=>p+'?league_id=123',buildTeamValueHistory:()=>{calls++;return new Promise(r=>release=r);}},teams:[{rosterId:1,teamName:'A',overall:100,actualPpg:110,projected:{championshipPct:30}},{rosterId:2,teamName:'B',overall:200,actualPpg:120,projected:{championshipPct:20}}],renderValueHistory:()=>draws++,updateScrollHint:()=>{},console};
vm.createContext(ctx);vm.runInContext(html.slice(start,end),ctx);
vm.runInContext("renderCommandSummary(teams,{season:2026})",ctx);
assert.ok(element('leagueCommandSummary').innerHTML.includes('120.0 PPG'));
assert.ok(element('leagueCommandSummary').innerHTML.includes('30.0%'));
vm.runInContext("teams[1].actualPpg=null;renderCommandSummary(teams,{season:2026})",ctx);
assert.ok(element('leagueCommandSummary').innerHTML.includes('Complete comparable data unavailable'));
assert.equal(calls,0,'No historical requests for standings');
vm.runInContext("setLeagueWorkspace('trends');setLeagueWorkspace('standings');setLeagueWorkspace('trends')",ctx);
assert.equal(calls,1,'Concurrent view changes reuse pending request');
release({snapshots:[1]});await new Promise(r=>setImmediate(r));
assert.equal(draws,1);vm.runInContext("setLeagueWorkspace('standings');setLeagueWorkspace('trends')",ctx);
assert.equal(calls,1,'Same snapshot does not reload history');
vm.runInContext("leagueLoadGeneration++;setLeagueWorkspace('trends')",ctx);assert.equal(calls,1,'No old-roster request during refresh');
vm.runInContext("leagueReadyGeneration=leagueLoadGeneration;setLeagueWorkspace('trends')",ctx);assert.equal(calls,2);
vm.runInContext("leagueLoadGeneration++",ctx);release({snapshots:[2]});await new Promise(r=>setImmediate(r));
assert.equal(draws,1,'Stale history never overwrites refreshed snapshot');
console.log('PASS league command summary, lazy value history, request coalescing and refresh isolation');
})().catch(e=>{console.error(e);process.exitCode=1;});
