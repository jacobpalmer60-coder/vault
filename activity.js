/* Read-only Sleeper league activity. One season at a time, all managers by default. */
(function(){
'use strict';
const $=id=>document.getElementById(id),esc=v=>Vault.escapeHtml(String(v??''));
const href=(page,params={},linkedLeagueId=leagueId)=>{const u=new URL(Vault.linkTo(page,linkedLeagueId),location.href);Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));return u.pathname.split('/').pop()+u.search+u.hash};
const pageSize=()=>window.innerWidth<640?15:35;
let leagueId='',seasonChain=[],chainErrors=[],active=null,result=null,shown=pageSize(),currentToken=0;
const dateOf=e=>e.when?new Date(e.when).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Date unavailable';
const typeLabel={trade:'Trade',waiver:'Waiver',free_agent:'Free agent',draft:'Draft',commissioner:'Commissioner',roster:'Roster move'};
function render(){
 if(!result)return;
 const team=$('activityTeam').value||'all',kind=$('activityType').value||'all',status=$('activityStatus').value||'complete',q=$('activitySearch').value||'';
 const list=VaultActivity.filter(result.events,{team,kind,status,q});
 const groups=[['all','All moves'],['trade','Trades'],['roster','Roster moves'],['draft','Draft picks']];
 $('activitySummary').innerHTML='<div class="flex items-center justify-between gap-2 flex-wrap"><h2 class="text-[17px] font-semibold">Season activity</h2><span class="text-[12px] text-zinc-400">Returned completed records · all teams</span></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">'+groups.map(([k,label])=>'<button type="button" data-activity-quick="'+k+'" aria-pressed="'+(kind===k)+'" class="text-left rounded-xl border '+(kind===k?'border-amber-400/50 bg-amber-400/10':'border-white/10 bg-black/20')+' p-3 min-w-0"><span class="block text-[12px] text-zinc-400">'+label+'</span><span class="block text-[24px] font-semibold mt-1">'+VaultActivity.filter(result.events,{kind:k}).length+'</span></button>').join('')+'</div>';

 $('count').textContent=list.length+' matching events · '+result.events.length+' total returned · '+result.checked+'/'+result.total+' transaction weeks available';
 const displayed=list.slice(0,shown);
 $('events').innerHTML=displayed.length?displayed.map(e=>{
  const when=dateOf(e);
  const people=e.affected.map(a=>{
   const known=result.teams.some(t=>String(t.rosterId)===String(a.id));
   const tm=known?'<a class="vault-link" href="'+href('team-analyzer.html',{team:a.id},e.leagueId)+'" title="Open this team in the '+esc(e.season)+' Sleeper season">'+esc(a.name)+'</a>':'<span title="Historical roster owner unverified">'+esc(a.name)+'</span>';
   const assetList=(items,label,cls)=>!items.length?'':'<span class="'+cls+'">'+label+': '+esc(items.slice(0,5).join(', '))+'</span>'+(items.length>5?'<details class="mt-1"><summary class="text-[12px] cursor-pointer">Show '+(items.length-5)+' more</summary><span class="'+cls+'">'+esc(items.slice(5).join(', '))+'</span></details>':'');
   const got=assetList(a.gets,e.kind==='trade'?'Received':'Added','vault-event-pos');
   const lost=assetList(a.loses,e.kind==='trade'?'Sent':'Moved','vault-event-neg');
   return '<div class="vault-event-side"><span class="vault-event-team">'+tm+'</span><span class="vault-event-moves">'+got+lost+'</span></div>';
  }).join('');
  const badge='<span class="vault-event-tag '+esc(e.kind)+'">'+esc(typeLabel[e.kind]||e.description)+'</span>';
  const grade=e.linkable?'<a class="vault-link vault-event-detail" href="'+href('trade_grades.html',{},leagueId)+'#trade-'+encodeURIComponent(e.id)+'">Open in Trade Grades</a>':'';
  const stamp=e.kind==='draft'&&e.sourceTimestamp==='draft-start'?' · draft start date (selection time unavailable)':'';
  const plain=(typeLabel[e.kind]||'').toLowerCase(), desc=String(e.description||'');
  const title=desc&&desc.toLowerCase()!==plain?'<div class="vault-event-title">'+esc(desc)+'</div>':'';
  return '<article class="vault-event-card"><div class="vault-event-top">'+badge+'<span class="vault-meta">'+esc(when)+(e.week>=0?' · Week '+e.week:'')+esc(stamp)+(e.status!=='complete'?' · '+esc(e.status):'')+'</span></div>'+
   title+
   '<div class="vault-event-sides">'+people+'</div><div class="vault-event-foot">'+grade+'<details class="text-[12px] text-zinc-400 min-w-0"><summary class="cursor-pointer">Source details</summary><span class="break-all">Sleeper '+esc(e.id)+'</span></details></div></article>';
 }).join(''):'<div class="vault-empty">No matching activity in the returned transaction and draft records. Change filters to see more.</div>';
 $('loadMore').classList.toggle('hidden',displayed.length>=list.length);
 $('loadMore').textContent='Show more · '+(list.length-displayed.length)+' remaining';
}
function syncActivityUrl(mode='replace'){
 if(!active)return;
 const u=new URL(location.href),team=$('activityTeam').value||'all',kind=$('activityType').value||'all',status=$('activityStatus').value||'complete',q=($('activitySearch').value||'').trim();
 u.searchParams.set('season',String(active.season));
 if(team!=='all')u.searchParams.set('team',team);else u.searchParams.delete('team');
 if(kind!=='all')u.searchParams.set('kind',kind);else u.searchParams.delete('kind');
 if(status!=='complete')u.searchParams.set('status',status);else u.searchParams.delete('status');
 if(q)u.searchParams.set('q',q.slice(0,120));else u.searchParams.delete('q');
 if(u.href!==location.href)history[mode==='push'?'pushState':'replaceState'](null,'',u);
}
function applyActivityUrlControls(){
 const params=new URLSearchParams(location.search),picked=params.get('team')||'all';
 $('activityTeam').innerHTML='<option value="all">All managers</option>'+(result?.teams||[]).map(t=>'<option value="'+esc(t.rosterId)+'">'+esc(t.teamName)+'</option>').join('');
 $('activityTeam').value=(result?.teams||[]).some(t=>String(t.rosterId)===picked)?picked:'all';
 const kind=params.get('kind'),status=params.get('status');
 $('activityType').value=[...$('activityType').options].some(o=>o.value===kind)?kind:'all';
 $('activityStatus').value=[...$('activityStatus').options].some(o=>o.value===status)?status:'complete';
 $('activitySearch').value=(params.get('q')||'').slice(0,120);
}
function filters(){
 applyActivityUrlControls();
 const push=()=>{shown=pageSize();syncActivityUrl('push');render()};
 for(const key of ['activityTeam','activityType','activityStatus'])$(key).onchange=push;
 $('activitySearch').oninput=()=>{shown=pageSize();syncActivityUrl('replace');render()};
 $('loadMore').onclick=()=>{shown+=pageSize();render()};
 $('activitySummary').onclick=e=>{const btn=e.target.closest('[data-activity-quick]');if(!btn)return;const k=btn.dataset.activityQuick;$('activityType').value=k;shown=pageSize();syncActivityUrl('push');render();$('activitySummary').querySelector('[data-activity-quick="'+k+'"]').focus({preventScroll:true});};
}
function targetSeason(){
 const p=new URLSearchParams(location.search),q=p.get('season');
 return seasonChain.find(s=>String(s.season)===String(q)||String(s.leagueId)===String(q))||seasonChain[0];
}
function onActivityHistory(){
 const target=targetSeason();
 if(target&&(!active||String(target.leagueId)!==String(active.leagueId))){load(target,{fromHistory:true});return}
 applyActivityUrlControls();shown=pageSize();render();
}
async function load(s,opts={}){
 const token=++currentToken;active=s;
 $('activityStatusText').textContent='Loading '+s.season+' transactions…';
 $('activityBody').classList.add('hidden');$('loadError').classList.add('hidden');
 try{
  const base='https://api.sleeper.app/v1/league/'+encodeURIComponent(s.leagueId);
  const progress=({done,total,failures})=>{if(token===currentToken)$('activityStatusText').textContent='Loading '+s.season+' · '+done+'/'+total+' weeks checked'+(failures?' · '+failures+' unavailable':'')};
  let draftListMissing=false;
  const [rosters,users,players,days,drafts]=await Promise.all([
   Vault.sleeperJson(base+'/rosters',30),
   Vault.sleeperJson(base+'/users',30),
   Vault.fetchSleeperPlayers(),
   Vault.fetchLeagueTradeWeeks([s],leagueId,progress),
   Vault.sleeperJson(base+'/drafts',30).then(d=>{if(!Array.isArray(d))throw Error('Invalid drafts response');return d;}).catch(()=>{draftListMissing=true;return []})
  ]);
  if(!Array.isArray(rosters)||!Array.isArray(users))throw Error('Missing Sleeper roster/manager list.');
  const picks=await Promise.all((Array.isArray(drafts)?drafts:[]).map(async d=>{
   try{const picks=await Vault.sleeperJson('https://api.sleeper.app/v1/draft/'+encodeURIComponent(d.draft_id)+'/picks',60);if(!Array.isArray(picks))throw Error('Invalid picks response');return {draft:d,picks}}catch{return {draft:d,picks:[],unavailable:true}}
  }));
  if(token!==currentToken)return;
  const weeks=Array.from({length:19},(_,i)=>days.get(String(s.leagueId)+':'+i)??null);
  result=VaultActivity.build({weeks,rosters,users,players,drafts:picks,season:s.season,leagueId:s.leagueId});
  const partial=result.missingWeeks.length;
  $('coverage').innerHTML=partial?'<p class="vault-warning">Partial feed: '+result.checked+' of '+result.total+' weeks retrieved. Missing weeks: '+result.missingWeeks.join(', ')+'. Counts may be incomplete; missing weeks are not treated as zero trades.</p>':
   '<p class="vault-meta">Complete week coverage: all '+result.total+' transaction weeks returned by Sleeper. No missing weeks were silently ignored.</p>';
  if(chainErrors.length)$('coverage').insertAdjacentHTML('beforeend','<p class="vault-warning mt-2">Earlier season chain unavailable: '+esc(chainErrors.map(e=>e.leagueId+': '+e.message).join(' · '))+' Later seasons could not be listed; the selected season is still shown.</p>');
  const missingDrafts=picks.filter(d=>d.unavailable).length;
  if(draftListMissing||missingDrafts)$('coverage').insertAdjacentHTML('beforeend','<p class="vault-warning mt-2">Draft selection coverage incomplete: '+(draftListMissing?'draft list unavailable.':missingDrafts+' draft(s) could not be retrieved.')+' Draft counts may be incomplete.</p>');
  $('activityStatusText').textContent=s.season+' season · '+result.transactions+' unique transactions · '+result.draftPicks+' draft selections · '+new Date().toLocaleTimeString();
  $('activityBody').classList.remove('hidden');shown=pageSize();filters();render();if(!opts.fromHistory)syncActivityUrl('replace');
 }catch(e){if(token!==currentToken)return;$('loadError').textContent='League activity unavailable: '+e.message+'. Try Refresh or another season.';$('loadError').classList.remove('hidden');$('activityStatusText').textContent='Data loading failed';console.error(e)}
}
(async()=>{
 try{
  leagueId=Vault.getLeagueId();if(!leagueId)throw Error('Select a Sleeper league.');
  const league=await Vault.sleeperJson('https://api.sleeper.app/v1/league/'+encodeURIComponent(leagueId),5);
  seasonChain=await Vault.fetchSeasonChain(leagueId,league);
  chainErrors=seasonChain.fetchErrors||[];
  if(!seasonChain.length)throw Error('No seasons associated with this league.');
  $('activitySeason').innerHTML=seasonChain.map(s=>'<option value="'+esc(s.leagueId)+'">'+esc(s.season)+'</option>').join('');
  const s=targetSeason();
  $('activitySeason').value=s.leagueId;
  $('activitySeason').onchange=e=>{const next=seasonChain.find(s=>String(s.leagueId)===e.target.value)||seasonChain[0];const u=new URL(location.href);u.searchParams.set('season',next.season);u.searchParams.delete('team');history.pushState(null,'',u);load(next,{fromHistory:true})};
  $('retryActivity').onclick=()=>load(active||s);
  addEventListener('popstate',onActivityHistory);
  await load(s);
 }catch(e){$('activityStatusText').textContent='Activity unavailable: '+e.message;$('loadError').classList.remove('hidden');console.error(e)}
})();
})();
