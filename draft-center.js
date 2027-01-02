/* Draft Center browser controller. Uses VaultDraftOrder; never writes league data to Sleeper. */
(function(){
'use strict';
const $=id=>document.getElementById(id),esc=v=>Vault.escapeHtml(String(v??''));
const fmt=v=>v!=null&&v!==''&&Number.isFinite(+v)?(+v).toLocaleString(undefined,{maximumFractionDigits:2}):'—';
const ordinal=v=>v+((v%100>=11&&v%100<=13)?'th':({1:'st',2:'nd',3:'rd'}[v%10]||'th'));
const srcLabel={mpf:'MPF order', 'projected-mpf':'Projected playoff field', 'sleeper-placement':'Sleeper bracket',
 'manual-slot':'Manual override','playoff-pending':'Playoff finish TBD',pending:'Awaiting data',conflict:'Conflicting slot','elimination-band':'Elimination-round range'};
let inventory=null;
let draftLifecycleModel=null,draftLifecycleState='idle',draftLifecycleError='',assetLifecyclePromise=null,draftHistoryEvidence=null;
// The asset lifecycle engine is large and only used when the rookie asset
// lifecycle is requested. Load it on demand instead of on every Draft visit.
function ensureAssetLifecycle(){
 if(window.AssetLifecycle)return Promise.resolve(window.AssetLifecycle);
 if(!assetLifecyclePromise){
  assetLifecyclePromise=new Promise((resolve,reject)=>{
   const s=document.createElement('script');
   s.src='asset-lifecycle.js?v=df20115b';
   s.async=true;
   s.onload=()=>window.AssetLifecycle?resolve(window.AssetLifecycle):reject(Error('Asset lifecycle engine unavailable.'));
   s.onerror=()=>{assetLifecyclePromise=null;reject(Error('Asset lifecycle engine unavailable.'));};
   document.head.appendChild(s);
  });
 }
 return assetLifecyclePromise;
}
let league=null,teams=[],rosters=[],bracket=[],year=0,years=[],leagueId='',selected='all',settings={},model=null,bracketError='',shownPicks=0;
const pickPageSize=()=>window.innerWidth < 640 ? 6 : 12;
const storageKey=()=> 'vault_draft_rules_v2_'+leagueId+'_'+year;
const name=id=>teams.find(t=>String(t.rosterId)===String(id))?.teamName||'Roster '+id;
const href=(page,params={})=>{const u=new URL(Vault.linkTo(page),location.href);Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));return u.pathname.split('/').pop()+u.search;};
const teamLink=(id,label)=>'<a class="vault-link" href="'+href('team-analyzer.html',{team:id})+'">'+esc(label||name(id))+'</a>';
const pickUrl=id=>href('trade.html',{a:Vault.getMyTeamId(leagueId)||id,b:id});
const future=()=>year!==+league.season+1;
function defaults(){return {playoffCount:Number(league.settings?.playoff_teams??Math.min(6,teams.length)),roundStyle:'linear',playoffIds:[],manualSlots:{}};}
function loadRules(){
 const standard=defaults();try{
  const saved=JSON.parse(localStorage.getItem(storageKey())||'null');
  if(!saved||typeof saved!=='object')return standard;
  return {playoffCount:Number.isInteger(+saved.playoffCount)&&+saved.playoffCount<=teams.length?+saved.playoffCount:standard.playoffCount,
   roundStyle:['linear','snake','3rr'].includes(saved.roundStyle)?saved.roundStyle:'linear',
   playoffIds:Array.isArray(saved.playoffIds)?saved.playoffIds.map(String).filter(x=>teams.some(t=>String(t.rosterId)===x)):[],
   manualSlots:saved.manualSlots&&typeof saved.manualSlots==='object'?saved.manualSlots:{}};
 }catch{return standard}
}
function saveRules(){try{localStorage.setItem(storageKey(),JSON.stringify(settings))}catch{}}
const mobilePanel=()=>window.matchMedia('(max-width:639px)').matches;
function applyDraftPanelMode(){['draftOrderPanel','mpfPanel','capitalPanel'].forEach(id=>{const el=$(id);if(el)el.open=!mobilePanel();});}
function normaliseRules(parsed,base){
 if(!parsed||typeof parsed!=='object')return base;
 return {playoffCount:Number.isInteger(+parsed.playoffCount)&&+parsed.playoffCount<=teams.length?+parsed.playoffCount:base.playoffCount,
  roundStyle:['linear','snake','3rr'].includes(parsed.roundStyle)?parsed.roundStyle:base.roundStyle,
  playoffIds:Array.isArray(parsed.playoffIds)?parsed.playoffIds.map(String).filter(v=>teams.some(t=>String(t.rosterId)===v)):[],
  manualSlots:parsed.manualSlots&&typeof parsed.manualSlots==='object'?parsed.manualSlots:{}};
}
function sharedRules(){
 const raw=new URLSearchParams(location.search).get('rules'); if(!raw||raw.length>=4000)return null;
 try{return normaliseRules(JSON.parse(raw),defaults())}catch(e){console.warn('Shared draft rule link could not be read',e);return null}
}
function syncDraftUrl(mode='replace'){
 if(!league)return;
 const u=new URL(location.href);
 u.searchParams.set('season',String(year));
 if(selected&&selected!=='all')u.searchParams.set('team',selected);else u.searchParams.delete('team');
 u.searchParams.set('rules',JSON.stringify(settings));
 if(u.href!==location.href)history[mode==='push'?'pushState':'replaceState'](null,'',u);
}
function applyDraftUrlState(){
 if(!league||!years.length)return;
 const p=new URLSearchParams(location.search),requested=+p.get('season');
 if(years.includes(requested))year=requested;
 const team=p.get('team');selected=teams.some(t=>String(t.rosterId)===String(team))?String(team):'all';
 settings=sharedRules()||loadRules();shownPicks=0;
 $('season').value=String(year);$('teamFilter').value=selected;
 render();
}
function rulesChanged(key,value){settings[key]=value;saveRules();syncDraftUrl('push');render()}
const slotFormat=p=>p.roundSlot==null?'TBD':p.round+'.'+String(p.roundSlot).padStart(2,'0');
function compute(){
 model=VaultDraftOrder.build({teams,rosters:future()?[]:rosters,bracket:future()?[]:bracket,league,settings});
}
function renderDraftIntelligence(){
 const box=$('draftIntelBody'); if(!box)return;
 const LI=window.VaultLeagueIntelligence;
 if(!LI||typeof LI.draftCapitalFlows!=='function'){box.innerHTML='<p class="vault-meta">Draft intelligence engine unavailable.</p>';return;}
 try{
  const flows=LI.draftCapitalFlows(teams);
  const supply=LI.rosterPositionSupply(teams,Array.isArray(league.roster_positions)?league.roster_positions:[]);
  const historicalRows=draftLifecycleState==='ready'?draftHistoryEvidence?.selections??null:null;
  const currentSeason=draftLifecycleModel?.seasons?.find(s=>String(s.leagueId)===String(leagueId));
  const filterHandle=selected==='all'?null:Object.entries(currentSeason?.owners||{}).find(([handle,o])=>String(o?.localRosterId??'')===String(selected))?.[0]??String(selected);
  const draftRows=historicalRows!==null?historicalRows.filter(r=>selected==='all'||String(r.selectingRosterId)===filterHandle):(Array.isArray(teams)?teams:[]).flatMap(t=>Array.isArray(t.draftReport)?t.draftReport.map(d=>({season:d.year,draftKind:d.draftKind,round:d.round,coveredWeeks:d.covered,starts:d.starts,starterPoints:d.points,selectingRosterId:t.rosterId})):[]);
  const selection=draftRows.length?LI.draftSelectionAnalysis(draftRows):null;
  const ledger=draftLifecycleState==='ready'?draftHistoryEvidence?.ledger??null:null;
  const pct=v=>v==null?'—':v.toFixed(1)+'%';
  const num=v=>v==null?'—':fmt(v);
  const lg=flows.league;
  const top=lg.topHolder?name(lg.topHolder.rosterId)+' · '+num(lg.topHolder.value)+(lg.topHolder.sharePct==null?'':' ('+pct(lg.topHolder.sharePct)+' of priced picks)'):'—';
  const flowLines=flows.flows.slice().sort((a,b)=>(b.value??-1)-(a.value??-1)||a.season-b.season||a.round-b.round).slice(0,10).map(f=>'<div class="flex justify-between gap-2 border-t border-white/5 pt-1"><span>'+esc(f.season+' R'+f.round+' · '+name(f.from)+' → '+name(f.to))+'</span><span class="mono">'+esc(num(f.value))+'</span></div>').join('');
  const teamLines=flows.teams.slice().sort((a,b)=>(b.netPicksVsOriginal??-9999)-(a.netPicksVsOriginal??-9999)).map(t=>'<div class="flex justify-between gap-2 border-t border-white/5 pt-1"><span>'+esc(t.teamName)+'</span><span class="mono">'+esc((t.heldPicks==null?'—':t.heldPicks)+' picks · net '+((t.netPicksVsOriginal==null?'—':(t.netPicksVsOriginal>0?'+':'')+t.netPicksVsOriginal))+' · value '+num(t.heldPickValue))+'</span></div>').join('');
  const posLines=supply.positions.filter(p=>p.rosteredCount>0||p.demand>0).map(p=>'<div class="flex justify-between gap-2 border-t border-white/5 pt-1"><span>'+esc(p.pos)+' · '+esc(String(p.rosteredCount))+' rostered · '+esc(String(p.demand))+' base slot(s)</span><span class="mono">'+esc((p.bodiesPerBaseStarterSlot==null?'—':p.bodiesPerBaseStarterSlot.toFixed(2))+' per slot · '+pct(p.pricedValueSharePct)+' of priced value')+'</span></div>').join('');
  const selHtml=selection?'<div class="border-t border-white/10 mt-2 pt-2"><strong>Loaded selection evidence</strong><p class="vault-meta mt-1">'+esc(String(selection.selections))+' row(s) · startup '+esc(String(selection.byDraftKind.startup.selections))+' / rookie '+esc(String(selection.byDraftKind.rookie.selections))+' · starter share '+esc(pct(selection.production.starterRatePct))+' · points per verified start '+esc(selection.production.pointsPerStart==null?'—':selection.production.pointsPerStart.toFixed(2))+' · matched starts '+esc(String(selection.production.pairedStarts??'—'))+' / '+esc(String(selection.production.pairedWeeks??'—'))+' covered weeks · proven own/acquired rights '+esc(String(selection.provenance.own.selections))+'/'+esc(String(selection.provenance.acquired.selections))+' · other/unknown '+esc(String(selection.provenance.unknownProvenance))+' · dated paired market change '+esc(num(selection.market.change))+' · unique descendant value '+esc(num(selection.descendants.uniqueDescendantValue))+'</p></div>':'<div class="border-t border-white/10 mt-2 pt-2"><strong>Selection outcomes</strong><p class="vault-meta mt-1">Not loaded in this Draft Center snapshot. Startup/rookie selection outcomes, acquired-pick provenance, selection-day market values and current descendants are shown on Managers when the outcome pipeline is loaded, or when supplied to the shared draft selection engine.</p></div>';
  const historicalHtml=ledger?'<div class="border-t border-white/10 mt-2 pt-2" data-historical-pick-transfers="1"><strong>Observed historical pick transfers · league totals</strong><p class="vault-meta mt-1">'+esc(String(ledger.grossTransfers))+' transfers · '+esc(String(ledger.uniqueRights))+' distinct rights · '+esc(String(ledger.rejected.length))+' excluded observations. '+esc(ledger.note)+'</p><details class="mt-2"><summary>Gross acquisitions and departures by franchise</summary><div class="mt-1">'+ledger.teams.filter(t=>selected==='all'||String(t.rosterId)===filterHandle).map(t=>'<div class="flex justify-between gap-2 border-t border-white/5 pt-1"><span>'+esc(draftLifecycleModel.franchiseNames?.[t.rosterId]||name(t.rosterId))+'</span><span class="mono">'+esc(t.in+' in / '+t.out+' out · net '+t.net+' · firsts '+t.firstsIn+'/'+t.firstsOut)+'</span></div>').join('')+'</div></details><details class="mt-2"><summary>Transfer history (latest 50)</summary><div class="mt-1">'+ledger.rows.filter(t=>selected==='all'||String(t.from)===filterHandle||String(t.to)===filterHandle).slice(-50).reverse().map(t=>'<div class="border-t border-white/5 pt-1">'+esc(new Date(t.at).toISOString().slice(0,10)+' · '+t.season+' R'+t.round+' · '+(draftLifecycleModel.franchiseNames?.[t.from]||name(t.from))+' → '+(draftLifecycleModel.franchiseNames?.[t.to]||name(t.to)))+'</div>').join('')+'</div></details></div>':'<p class="vault-meta mt-2">Load rookie asset lifecycle to include historical selection provenance and observed pick transfers.</p>';
  const unsupported=[...(selection?selection.unsupported.filter(x=>!ledger||!x.startsWith('Historical pick trade-away')):['Startup/rookie selection outcomes are not loaded here.']),...(ledger?[]:['Historical cumulative pick movement is not inferred from today’s ownership snapshot.'])];
  box.innerHTML='<div class="grid sm:grid-cols-2 gap-3">'+
   '<div class="rounded-lg border border-white/10 p-3 min-w-0" data-draft-capital-flows="1"><strong>Current pick ownership and capital movement</strong>'+
   '<p class="vault-meta mt-1">'+esc(String(lg.rights))+' unambiguous rights across '+esc(String(lg.inventoryKnownTeams))+' teams · '+esc(String(lg.movedRights))+' held by a different team than original · '+esc(String(lg.unpricedRights))+' unpriced · '+esc(String(lg.unresolved))+' unresolved excluded.</p>'+
   '<p class="vault-meta mt-1">Top priced holder: '+esc(top)+' · pick value HHI '+esc(lg.pickValueHhi==null?'—':lg.pickValueHhi.toFixed(3))+' ('+esc(String(lg.pricedTeams))+' fully priced team(s)) · count HHI '+esc(lg.pickCountHhi==null?'—':lg.pickCountHhi.toFixed(3))+'.</p>'+
   '<details class="mt-2"><summary>Moved rights ('+esc(String(flows.flows.length))+(flows.flows.length>10?' · top 10 by value':'')+')</summary><div class="mt-1">'+(flowLines||'<p class="vault-meta">No moved rights in loaded picks.</p>')+'</div></details>'+
   '<details class="mt-2"><summary>Team net picks vs original rights ('+esc(String(flows.teams.length))+' teams)</summary><div class="mt-1">'+teamLines+'</div></details></div>'+
   '<div class="rounded-lg border border-white/10 p-3 min-w-0" data-draft-position-supply="1"><strong>Roster positional supply</strong>'+
   '<p class="vault-meta mt-1">'+esc(String(supply.rosterPlayers))+' rostered players across '+esc(String(supply.teamsWithRoster))+' teams · '+esc(String(supply.flexSlotCount))+' flex/superflex slot(s) counted separately, not assigned to a position · '+esc(String(supply.unpricedPlayers))+' unpriced player(s) excluded from value share.</p>'+posLines+
   '<p class="text-[11px] text-zinc-500 mt-1.5">Bodies per base starting slot is supply, not player quality or replacement production. Unknown positions: '+esc(String(supply.unknownPositionPlayers))+'.</p></div></div>'+
   selHtml+historicalHtml+
   '<details class="mt-2"><summary>Unsupported questions and limits</summary><ul class="list-disc pl-4 mt-1 vault-meta">'+[...new Set(unsupported),...flows.limitations,...supply.limitations.slice(0,2)].map(u=>'<li>'+esc(u)+'</li>').join('')+'</ul></details>';
 }catch(e){console.warn('Draft intelligence unavailable',e);box.innerHTML='<p class="vault-meta">Draft intelligence could not be calculated from the loaded evidence.</p>';}
}
function render(){
 if(!league)return;
 compute();
 inventory??=VaultDraftOrder.pickInventory(teams);
 const picks=VaultDraftOrder.applyPicks(teams,year,model,settings.roundStyle,inventory);
 const chosen=selected==='all'?null:selected;
 const summaryId=chosen||String(Vault.getMyTeamId(leagueId)||'');
 const subject=teams.find(t=>String(t.rosterId)===summaryId);
 const held=subject?picks.filter(p=>p.holder===summaryId):picks;
 const exact=held.filter(p=>p.roundSlot!=null).length;
 const tile=(label,value)=>'<div class="rounded-xl border border-white/10 bg-black/20 p-3 min-w-0"><div class="text-[12px] text-zinc-400">'+esc(label)+'</div><div class="text-[24px] font-semibold mt-1">'+esc(value)+'</div></div>';
 $('draftSummary').innerHTML='<h2 class="text-[18px] font-semibold">'+esc(subject?subject.teamName+' · '+year+' picks':'League · '+year+' picks')+'</h2><p class="text-[13px] text-zinc-400 mt-1">'+(chosen?'Selected manager holdings.':subject?'Your current holdings; the tables below include every manager.':'All available league picks.')+'</p><div class="grid grid-cols-3 gap-2 mt-3">'+tile('Picks held',held.length)+tile('First-round picks',held.filter(p=>p.round===1).length)+tile('Slots modeled',exact+' / '+held.length)+'</div><p class="text-[12px] text-zinc-400 mt-3">Modeled slots may be provisional or manually assigned; they are not an official draft order.</p>';
 const capByHolder=new Map();picks.forEach(p=>capByHolder.set(String(p.holder),(capByHolder.get(String(p.holder))||0)+(+p.value||0)));
 const capTotal=[...capByHolder.values()].reduce((a,b)=>a+b,0);
 const topCap=[...capByHolder.entries()].sort((a,b)=>b[1]-a[1])[0];
 const capHhi=capTotal>0?[...capByHolder.values()].reduce((sum,v)=>sum+Math.pow(v/capTotal,2),0):null;
 if(capTotal>0&&topCap)$('draftSummary').innerHTML+='<p class="vault-meta mt-3" id="draftCapitalIntel">League draft-capital concentration: '+esc(name(topCap[0]))+' controls '+((100*topCap[1]/capTotal).toFixed(1))+'% of '+fmt(capTotal)+' modeled pick value across '+picks.length+' tradable picks (HHI '+capHhi.toFixed(2)+'). Values are live pick estimates, not realized outcomes.</p>';
 if(subject){
  const holdings=inventory.picks.filter(p=>p.holder===summaryId);
  const classes=years.map(y=>{
   const rights=holdings.filter(p=>p.year===y);
   return '<li>'+esc(y)+' · '+rights.length+' known picks · '+rights.filter(p=>p.round===1).length+' firsts · '+rights.filter(p=>p.original!==summaryId).length+' from other teams</li>';
  });
  const profile=Vault.strategicProfile?.(subject);
  const plan=profile?'<p class="mt-2">'+esc(profile.description)+'</p>':'';
  const coach=href('trade.html',{coach:'discover',coach_for:summaryId});
  $('draftSummary').innerHTML+='<details class="mt-3"><summary>Multiyear draft capital</summary><ul class="mt-2 text-[13px]">'+classes.join('')+'</ul>'+plan+'<a class="vault-link" href="'+esc(coach)+'">Compare pick packages in Trade Coach</a></details>';
  if(typeof DynastyIntelligence!=='undefined' && DynastyIntelligence.advisorBrief && DynastyIntelligence.renderAdvisorBriefHtml){
   try{ $('draftSummary').innerHTML+=DynastyIntelligence.renderAdvisorBriefHtml(DynastyIntelligence.advisorBrief(subject),{title:subject.teamName+' · roster needs and draft capital'}); }catch(e){ console.warn('Roster brief unavailable',e); }
  }
  if(typeof DynastyIntelligence!=='undefined') $('draftSummary').innerHTML+=DynastyIntelligence.renderAdvisorNotesHtml({title:'Draft evidence guardrails'});
 }
 $('season').value=String(year);$('teamFilter').value=selected;
 $('roundStyle').value=settings.roundStyle;$('playoffCount').value=String(settings.playoffCount);
 $('draftStatus').textContent=league.name+' · '+teams.length+' managers · '+year+' picks';
 $('dataState').textContent=bracketError?'Playoff bracket unavailable; manual placements are possible.':future()?'Future draft season: current MPF and playoff finish cannot determine these slots.':model.qualifierSource==='sleeper-bracket'?'Playoff field verified against Sleeper bracket.':model.qualifierSource==='manual'?'Playoff field selected in this browser.':'Playoff field remains provisional.';
 const warnings=[...model.warnings];if(inventory.unresolved)warnings.push(inventory.unresolved+' invalid records or disputed rights excluded across draft classes.');if(future())warnings.unshift('For '+year+', automatic slots remain unknown until the preceding season; manual estimates are clearly labeled.');
 $('warnings').innerHTML=warnings.map(w=>'<p class="vault-warning">'+esc(w)+'</p>').join('');
 const mpf=teams.map(t=>({t,value:VaultDraftOrder.mpfOf(rosters.find(r=>String(r.roster_id)===String(t.rosterId)))}))
  .sort((a,b)=>(a.value??Infinity)-(b.value??Infinity)||a.t.teamName.localeCompare(b.t.teamName));
 $('mpfCoverage').textContent=mpf.filter(x=>x.value!=null).length+' of '+teams.length+' MPF totals available; figures are from this Sleeper season and may not be final.';
 $('mpfRows').innerHTML=mpf.map(({t,value},i)=>'<tr><td data-label="MPF rank">'+ (value==null?'—':i+1)+'</td><td data-label="Team">'+teamLink(t.rosterId,t.teamName)+'</td><td class="value" data-label="Sleeper MPF">'+(value==null?'—':fmt(value))+'</td></tr>').join('');
 $('orderRows').innerHTML=model.rows.map(r=>{
   const pick=picks.find(p=>p.original===r.rosterId&&p.round===1);
   const label=r.playoff===null?'Unknown':r.playoff?'Playoffs':'Non-playoff';
   return '<tr><td class="value" data-label="Pick">'+(r.slot!=null?r.slot:r.range?'Slots '+r.range.join('–'):'TBD')+'</td><td data-label="Original team">'+teamLink(r.rosterId,r.teamName)+'</td><td class="muted" data-label="Playoff field">'+label+'</td><td class="muted" data-label="Placement basis">'+(r.eliminatedRound?'Round '+r.eliminatedRound+' eliminated · ':'')+(srcLabel[r.source]||r.source)+'</td><td class="value" data-label="First-round slot">'+(pick?slotFormat(pick):'—')+'</td></tr>';
 }).join('');
 const capital=teams.map(t=>({t,picks:picks.filter(p=>p.holder===String(t.rosterId))}))
  .sort((a,b)=>b.picks.reduce((s,p)=>s+(+p.value||0),0)-a.picks.reduce((s,p)=>s+(+p.value||0),0));
 $('capitalRows').innerHTML=capital.map(({t,picks:ps})=>'<tr><td data-label="Manager">'+teamLink(t.rosterId,t.teamName)+'</td><td class="value" data-label="First-round picks">'+ps.filter(p=>p.round===1).length+'</td><td class="value" data-label="Total picks">'+ps.length+'</td><td class="value" data-label="Market value">'+fmt(ps.reduce((s,p)=>s+(+p.value||0),0))+'</td></tr>').join('');
 const filtered=picks.filter(p=>!chosen||chosen===p.original||chosen===p.holder);
 $('pickRows').innerHTML=filtered.length?filtered.slice(0,shownPicks||pickPageSize()).map(p=>'<tr><td class="value" data-label="Draft pick">'+(p.roundSlot==null?year+' '+ordinal(p.round):year+' '+slotFormat(p))+'</td><td data-label="Original team">'+teamLink(p.original)+'</td><td data-label="Current holder">'+teamLink(p.holder)+'</td><td class="value" data-label="Market value">'+fmt(p.value)+'</td><td class="muted" data-label="Evidence">'+(srcLabel[p.source]||'TBD')+'</td></tr>').join(''):
 '<tr><td colspan="5" class="muted">No future tradable picks match this filter.</td></tr>';
 const visible=Math.min(filtered.length,shownPicks||pickPageSize());
 $('morePicks').classList.toggle('hidden',visible>=filtered.length);
 $('morePicks').textContent='Show next '+Math.min(pickPageSize(),filtered.length-visible)+' picks · '+visible+' of '+filtered.length+' shown';
 $('manualRows').innerHTML=model.rows.map(r=>{
  const current=settings.manualSlots[r.rosterId]??'';
  const opts=['<option value="">Use source data</option>',...Array.from({length:teams.length},(_,i)=>'<option value="'+(i+1)+'" '+(String(current)===String(i+1)?'selected':'')+'>'+(i+1)+'</option>')].join('');
  const checked=(settings.playoffIds||[]).map(String).includes(r.rosterId);
  return '<div class="draft-rule-row"><label><input type="checkbox" data-playoff="'+esc(r.rosterId)+'" '+(checked?'checked':'')+'> '+esc(r.teamName)+'</label><select data-slot="'+esc(r.rosterId)+'" aria-label="Slot override for '+esc(r.teamName)+'">'+opts+'</select></div>';
 }).join('');
 $('selectedCount').textContent=(settings.playoffIds||[]).length+' selected of '+settings.playoffCount+' playoff teams. If the count is wrong, Sleeper bracket or projected standings will be used.';
   $('draftReady').textContent=model.complete?'All draft-order slots calculated from available inputs.':'Some slots remain projected or unresolved. No official order is claimed.';
 renderDraftIntelligence();
 $('draftContent').classList.remove('hidden');
 renderDraftLifecycle();
}
const cohortBooks=new Map();
async function renderRookieProduction(){
 const select=$('rookieClass'),box=$('rookieResults');
 const cls=select.value;
 box.textContent='Loading class outcomes…';
 try{
  if(!cohortBooks.has(cls))cohortBooks.set(cls,fetch('data/rookie-production/'+cls+'.json').then(r=>{
   if(!r.ok)throw Error();return r.json();
  }).catch(e=>{cohortBooks.delete(cls);throw e;}));
  const classes=[2025,2024,2023,2022,2021];
  const books=await Promise.all(classes.map(c=>{ if(!cohortBooks.has(c))cohortBooks.set(c,fetch('data/rookie-production/'+c+'.json').then(r=>{if(!r.ok)throw Error();return r.json();}).catch(e=>{cohortBooks.delete(c);throw e;})); return cohortBooks.get(c); }));
  if(select.value!==cls)return;
  const book=books[classes.indexOf(+cls)]||cohortBooks.get(cls);
  if(!book)return;
  const scoring=league.scoring_settings||{},qb=league.roster_positions?.includes('SUPER_FLEX')||league.roster_positions?.filter(s=>s==='QB').length>1?2:1;
  const rows=book.results.filter(r=>r.size===teams.length&&r.qb===qb&&r.ppr===(scoring.rec??0)&&r.tep===(scoring.bonus_rec_te??0)).sort((a,b)=>a.year-b.year||a.round-b.round);
  let intel='';
  if(window.VaultStrategy&&window.VaultStrategyUI){
   try{
    const subject=selected!=='all'?teams.find(t=>String(t.rosterId)===selected):Vault.myTeam(teams);
    const report=VaultStrategy.draftIntelligence({books,filter:{size:teams.length,qb,ppr:scoring.rec??0,tep:scoring.bonus_rec_te??0},season:+league.season,team:subject||undefined});
    intel=VaultStrategyUI.draftIntelHtml(report,{teamName:subject?subject.teamName:'Selected team'});
   }catch(e){console.warn('Draft intelligence unavailable',e);}
  }
  box.innerHTML=(rows.length?rows.map(r=>'<p class="vault-meta">'+esc(r.year)+' · round '+esc(r.round)+' · '+esc(r.ppg??'—')+' points/game · '+esc(r.useful??'—')+' useful weeks per covered selection · '+esc(r.covered)+'/'+esc(r.selections)+' selections covered</p>').join(''):'No matching completed production season with verified selections.')+intel;
 }catch{if(select.value===cls)box.textContent='Class evidence unavailable.';}
}
function renderDraftLifecycle(){
 const box=$('draftLifecycleBody'); if(!box)return;
 const btn=$('loadDraftLifecycle'); if(btn){btn.disabled=draftLifecycleState==='loading';btn.textContent=draftLifecycleState==='ready'?'Refresh rookie asset lifecycle':'Load rookie asset lifecycle';}
 if(draftLifecycleState==='idle'){ box.innerHTML='<p class="text-[12px] text-zinc-400">Not loaded yet. The button runs the bounded Vault trade, draft and lineup history load for this league, then shows every rookie selection for the selected manager (or all managers), including pick provenance and current descendants.</p>'; return; }
 if(draftLifecycleState==='loading'){ box.innerHTML='<p class="text-[12px] text-zinc-400">Loading transaction, draft and lineup evidence for the selected league…</p>'; return; }
 if(draftLifecycleState==='error'){ box.innerHTML='<p class="text-[12px] text-rose-400">'+esc(draftLifecycleError||'Asset lifecycle history unavailable.')+'</p>'; return; }
 if(!window.AssetLifecycle||!draftLifecycleModel){ box.innerHTML='<p class="text-[12px] text-zinc-400">Asset lifecycle engine unavailable.</p>'; return; }
 try{
  const handle=selected!=='all'?String(selected):undefined;
  box.innerHTML=AssetLifecycle.renderDraftLifecycleHtml(draftLifecycleModel,{draftKind:'rookie',handle,limit:80});
 }catch(e){ box.innerHTML='<p class="text-[12px] text-rose-400">Could not render draft lifecycle.</p>'; console.warn(e); }
}
async function loadDraftLifecycle(){
 if(draftLifecycleState==='loading')return;
 draftLifecycleState='loading';draftLifecycleError='';draftHistoryEvidence=null;renderDraftLifecycle();renderDraftIntelligence();
 try{
  const [res]=await Promise.all([Vault.fetchAndGradeAllTrades(leagueId,{includeOutcomes:true,includeManagerPortfolio:true}),ensureAssetLifecycle()]);
  const draftLifecycleAsOf=Number.isFinite(res.lifecycle?.builtAt)?res.lifecycle.builtAt:null;
  draftLifecycleModel=AssetLifecycle.buildLifecycle({lifecycle:res.lifecycle,allGraded:res.allGraded,managerPortfolio:res.managerPortfolio,managerPlayoffPortfolio:res.managerPlayoffPortfolio,seasonMetricsByFranchise:res.seasonMetricsByFranchise},draftLifecycleAsOf!=null?{vault:Vault,asOf:draftLifecycleAsOf}:{vault:Vault});
  window._assetLifecycleModel=draftLifecycleModel;
  const LI=window.VaultLeagueIntelligence;
  draftHistoryEvidence=LI?{selections:LI.lifecycleDraftSelections(draftLifecycleModel,window.AssetLifecycle),ledger:LI.historicalPickTransfers(draftLifecycleModel)}:null;
  draftLifecycleState='ready';
 }catch(e){ draftLifecycleState='error';draftLifecycleError=e&&e.message?e.message:'Asset lifecycle history unavailable.';console.warn(e); }
 renderDraftLifecycle();
 renderDraftIntelligence();
}
function attach(){
 ['draftOrderPanel','mpfPanel','capitalPanel'].forEach(id=>{const el=$(id);if(el)el.addEventListener('toggle',()=>{if(!mobilePanel()&&!el.open)el.open=true;});});
 addEventListener('popstate',applyDraftUrlState);
 $('loadDraftLifecycle').onclick=loadDraftLifecycle;
 $('rookieClass').innerHTML=[2025,2024,2023,2022,2021].map(y=>'<option>'+y+'</option>').join('');
 $('rookieClass').value='2023';
 $('rookieClass').onchange=renderRookieProduction;
 $('rookieEvidence').ontoggle=()=>{if($('rookieEvidence').open)renderRookieProduction();};
 if($('rookieEvidence').open)renderRookieProduction();
 $('season').onchange=e=>{year=+e.target.value;settings=loadRules();selected='all';shownPicks=0;syncDraftUrl('push');render()};
 $('teamFilter').onchange=e=>{selected=e.target.value;shownPicks=0;syncDraftUrl('push');render()};
 $('roundStyle').onchange=e=>rulesChanged('roundStyle',e.target.value);
 $('playoffCount').onchange=e=>{settings.playoffCount=+e.target.value;settings.playoffIds=[];saveRules();syncDraftUrl('push');render()};
 $('resetRules').onclick=()=>{settings=defaults();saveRules();syncDraftUrl('push');render()};
 $('morePicks').onclick=()=>{shownPicks=(shownPicks||pickPageSize())+pickPageSize();render()};
 $('shareRules').onclick=async()=>{
  const u=new URL(location.href);u.searchParams.set('season',String(year));u.searchParams.set('rules',JSON.stringify(settings));
  try{await navigator.clipboard.writeText(u.href);$('shareRules').textContent='Model link copied';}
  catch{window.prompt('Copy your draft model link',u.href);}
 };
 $('manualRows').onchange=e=>{
  const play=e.target.dataset.playoff,slot=e.target.dataset.slot;
  if(play){const set=new Set((settings.playoffIds||[]).map(String));e.target.checked?set.add(play):set.delete(play);settings.playoffIds=[...set];}
  if(slot){settings.manualSlots={...settings.manualSlots};if(e.target.value)settings.manualSlots[slot]=+e.target.value;else delete settings.manualSlots[slot];}
  saveRules();syncDraftUrl('push');render();
 };
 $('refreshDraft').onclick=()=>location.reload();
}
(async()=>{
 try{
  leagueId=Vault.getLeagueId();if(!leagueId)throw Error('Choose a Sleeper league first.');
  const built=await Vault.buildLeagueTeams(leagueId);
  const rosterData=built.source?.rosters??await Vault.sleeperJson('https://api.sleeper.app/v1/league/'+encodeURIComponent(leagueId)+'/rosters',3);
  try{Object.assign(Vault.planOverride,JSON.parse(localStorage.getItem('vault_timeline_'+leagueId)||'{}'));}catch{}
  league=built.league;teams=built.teams;rosters=rosterData;
  if(!Array.isArray(rosters)||!teams.length)throw Error('Sleeper roster data unavailable.');
  try{bracket=await Vault.sleeperJson('https://api.sleeper.app/v1/league/'+encodeURIComponent(leagueId)+'/winners_bracket',10);if(!Array.isArray(bracket))throw Error('Invalid bracket format')}
  catch(e){bracket=[];bracketError=e.message}
  years=[...new Set(teams.flatMap(t=>(t.picks||[]).map(p=>+p.season)))].filter(Number.isFinite).sort((a,b)=>a-b);
  if(!years.length)throw Error('No current tradable future picks exist for this league.');
  const requested=+new URLSearchParams(location.search).get('season');
  year=years.includes(requested)?requested:years[0];settings=sharedRules()||loadRules();
  $('season').innerHTML=years.map(y=>'<option value="'+y+'">'+y+'</option>').join('');
  $('teamFilter').innerHTML='<option value="all">All managers</option>'+teams.slice().sort((a,b)=>a.teamName.localeCompare(b.teamName)).map(t=>'<option value="'+esc(t.rosterId)+'">'+esc(t.teamName)+'</option>').join('');
  const selectedFromUrl=new URLSearchParams(location.search).get('team');
  if(teams.some(t=>String(t.rosterId)===String(selectedFromUrl)))selected=String(selectedFromUrl);
  $('playoffCount').innerHTML=Array.from({length:teams.length+1},(_,n)=>'<option value="'+n+'">'+n+'</option>').join('');
  attach();render();applyDraftPanelMode();syncDraftUrl('replace');
  if(location.hash==='#rookieEvidence')$('rookieEvidence').open=true;
 }catch(e){$('draftStatus').textContent='Could not load Draft Center: '+e.message;$('draftError').classList.remove('hidden');console.error(e)}
})();
})();
