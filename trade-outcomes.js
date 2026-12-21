/* Shared retrospective trade outcomes for any league, not a new grading formula.
   Keep actual games, modeled reversal, joint allocations and market returns separate. */
(function(root){
'use strict';
const finite=Number.isFinite,game=v=>[0,.5,1].includes(v),id=v=>v==null?'':String(v);
const ownerSide=(g,owner)=>g?.tx?._ownerAttributionUncertain?null:id(g?.teamA?.rosterId)===id(owner)?'A':id(g?.teamB?.rosterId)===id(owner)?'B':null;
const escape=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const signed=(v,d=1)=>finite(v)?(v>0?'+':'')+(Math.abs(v)<.5*10**(-d)?0:v).toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const num=v=>finite(v)?v.toLocaleString(undefined,{maximumFractionDigits:1}):'—';
const color=v=>finite(v)&&v>.00001?'text-emerald-400':finite(v)&&v<-.00001?'text-rose-400':'text-zinc-300';
const formatRecord=r=>r?r.w+'–'+r.l+(r.t?'–'+r.t:''):'—';
const validWeek=x=>Number.isInteger(x.year)&&x.year>=2000&&Number.isInteger(x.week)&&x.week>=1&&x.week<=22;
// Only exact, valid recorded decisions, once per season/week/kind. A conflict
// makes that game unknown; it may not contribute twice (including across phases).
function cleanGames(input){
 const found=new Map(),bad=new Set();
 for(const x of input||[]){
  if(!x||!validWeek(x)||!['head-to-head','median'].includes(x.kind)||!['regular','playoff'].includes(x.phase)||!game(x.actual)||!game(x.without)||x.kind==='median'&&x.phase==='playoff')continue;
  const k=[x.year,x.week,x.kind].join('|'),p=found.get(k);
  if(p&&(p.actual!==x.actual||p.without!==x.without||p.phase!==x.phase||!!p.championship!==!!x.championship))bad.add(k);
  else if(!p)found.set(k,x);
 }
 return [...found].filter(([k])=>!bad.has(k)).map(([,v])=>v).sort((a,b)=>a.year-b.year||a.week-b.week||a.kind.localeCompare(b.kind));
}
function summarize(input){
 const games=cleanGames(input);if(!games.length)return null;
 const actual={w:0,l:0,t:0},without={w:0,l:0,t:0},record=(r,v)=>r[v===1?'w':v===0?'l':'t']++;
 let net=0,rescued=0,lost=0,ties=0,titleNet=0,titleGames=0,regular=0,playoff=0;
 for(const x of games){
  record(actual,x.actual);record(without,x.without);net+=x.actual-x.without;
  if(x.actual===1&&x.without===0)rescued++;if(x.actual===0&&x.without===1)lost++;
  if(x.actual!==x.without&&(x.actual===.5||x.without===.5))ties++;
  if(x.phase==='playoff')playoff++;else regular++;
  if(x.championship&&x.phase==='playoff'){titleGames++;titleNet+=x.actual-x.without;}
 }
 return {games:games.length,actual,without,net,rescued,lost,ties,titleGames,titleNet,regular,playoff,weekly:games};
}
function weeklySeries(input){
 const grouped=new Map();
 for(const x of cleanGames(input)){const k=x.year+'|'+x.week; if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(x);}
 const result=[];let current=null,cumulative=0;
 for(const rows of grouped.values()){
  const {year,week,phase,championship}=rows[0];
  if(year!==current){cumulative=0;current=year;}
  const s=summarize(rows);cumulative+=s.net;
  result.push({year,week,phase,championship:rows.some(x=>x.championship),...s,cumulative});
 }
 return result;
}
// Compare two observed results for the same score. Only paired regular weeks qualify.
function opponentDraw(input){
 const pairs=new Map();
 for(const g of cleanGames(input)){
  if(g.phase!=='regular')continue;
  const key=g.year+'|'+g.week;
  if(!pairs.has(key))pairs.set(key,{});
  pairs.get(key)[g.kind]=g.actual;
 }
 const covered=[...pairs.values()].filter(p=>game(p.median)&&game(p['head-to-head']));
 return covered.length?{weeks:covered.length,delta:covered.reduce((n,p)=>n+p['head-to-head']-p.median,0)}:null;
}
function portfolioGames(regular,playoffs){
 const out=[];
 for(const [p,phase] of [[regular,'regular'],[playoffs,'playoff']])for(const w of p?.weekly||[]){
  const common={year:w.year,week:w.week,phase,scoreActual:w.with?.points,scoreWithout:w.without?.points,championship:phase==='playoff'&&!!w.championship};
  out.push({...common,kind:'head-to-head',opponent:w.with?.opponent,targetActual:w.with?.opponentPoints,targetWithout:w.without?.opponentPoints,actual:w.with?.head,without:w.without?.head});
  if(phase==='regular'&&w.hasMedian)out.push({...common,kind:'median',targetActual:w.with?.medianTarget,targetWithout:w.without?.medianTarget,actual:w.with?.median,without:w.without?.median});
 }
 return cleanGames(out);
}
function allocated(regular,playoff){
 const reg=regular?.weeks>0&&finite(regular.head)&&finite(regular.median)?regular.head+regular.median:null;
 const post=playoff?.weeks>0&&finite(playoff.head)?playoff.head:null;
 return {approximate:!!(regular?.approxWeeks||playoff?.approxWeeks),regular:reg,playoff:post,total:reg===null&&post===null?null:(reg??0)+(post??0),title:playoff?.titleWeeks>0&&finite(playoff.titleHead)?playoff.titleHead:null};
}
function sideResult(g,s){
 const uncertain=!!g?.tx?._ownerAttributionUncertain;
 const own=g?.['to'+s]||[],other=g?.['to'+(s==='A'?'B':'A')]||[];
 const total=a=>a.length&&a.every(x=>finite(x.value)&&x.value>0)?a.reduce((n,x)=>n+x.value,0):null;
 const a=total(own),b=total(other),raw=g?.valuedAt==='trade'&&!g?.anyMissingValue&&a!==null&&b!==null?a-b:null;
 const m=g?.marketReturn?.[s],direct=uncertain?null:summarize(g?.gameLedger?.[s]?.weekly);
 const share=uncertain?allocated(null,null):allocated(g?.allocatedOutcome?.[s]?.regular,g?.allocatedOutcome?.[s]?.playoff);
 const r=uncertain?null:g?.realizedImprovement?.[s];
 return {name:g?.['team'+s]?.teamName||'Unknown team',received:own.map(x=>x.name).filter(Boolean),sent:other.map(x=>x.name).filter(Boolean),
 initial:raw,current:raw!==null&&finite(m?.edgeNow)?m.edgeNow:null,swing:raw!==null&&finite(m?.swing)?m.swing:null,
 direct,share,ppg:finite(r?.deltaPpg)?r.deltaPpg:null,uncertain,
 title:uncertain?null:g?.competitiveContext?.[s]?.title??null};
}
function tradeTiming(g){
 if(!g||!['A','B'].every(s=>g['to'+s]?.length))return null;
 const key=a=>a.type==='player'&&id(a.id)?'player:'+a.id:
  a.type==='pick'&&[a.season,a.round,Number(a.original)].every(v=>Number.isInteger(v)&&v>0)?'pick:'+a.season+'-'+a.round+'-'+a.original:null;
 const assets=[...g.toA,...g.toB],assetIds=assets.map(key);
 if(assetIds.includes(null)||new Set(assetIds).size!==assetIds.length)return null;
 const mixed=assets.some(a=>a.type==='pick');
 const sides=['A','B'].map(s=>{
  const rows=new Map();
  for(const [type,marks] of [['player',g.marketTiming?.[s]],['pick',g.pickTiming?.[s]]]){
   for(const mark of marks||[]){
    const k=type+':'+mark.id;
    rows.set(k,rows.has(k)?null:mark);
   }
  }
  const data=g['to'+s].map(a=>rows.get(key(a)));
  if(data.some(x=>!x||!finite(x.base?.value)||x.base.value<=0))return null;return data;
 });
 if(sides.some(s=>!s))return null;
 const sum=a=>a.reduce((n,x)=>n+x,0),base=sides.map(xs=>sum(xs.map(x=>x.base.value)));
 const prior=sides.map(xs=>xs.every(x=>finite(x.prior30)&&x.prior30>-100)?sum(xs.map(x=>x.base.value/(1+x.prior30/100))):null);
 const gap=(a,b)=>200*(a-b)/(a+b),initial=gap(...base);
 const momentum=prior.every(v=>finite(v)&&v>0)?base.map((v,i)=>100*(v/prior[i]-1)):null;
 const daysObserved=[...new Set(sides.flat().flatMap(x=>(x.horizons||[]).map(h=>h.days)))].filter(d=>Number.isInteger(d)&&d>0).sort((a,b)=>a-b);
 const horizons=daysObserved.map(days=>{
  const all=sides.flat().map(x=>x.horizons?.find(h=>h.days===days)),mature=all.every(h=>h?.mature);
  if(!mature)return {days,mature:false,swing:null};
  const next=sides.map(xs=>{const vs=xs.map(x=>x.horizons.find(h=>h.days===days)?.value?.value);return vs.every(v=>finite(v)&&v>=0)?sum(vs):null;});
  return {days,mature:true,swing:next.every(finite)&&next[0]+next[1]>0?gap(...next)-initial:null};
 });
 return {momentum,initial,horizons,mixed};
}
function managerHistory(grades,activity,owner,regular,playoffs){
 const gs=new Map(),txs=new Map(),blocked=new Set(),key=id(owner);
 for(const tx of activity||[]){
  const k=id(tx?.transaction_id);if(!k)continue;
  if(tx._ownerAttributionUncertain){blocked.add(k);continue;}
  if((tx.roster_ids||[]).some(r=>id(r)===key))txs.set(k,tx);
 }
 for(const g of grades||[]){
  const k=id(g?.tx?.transaction_id);if(!k||blocked.has(k))continue;
  if(g.tx._ownerAttributionUncertain){blocked.add(k);gs.delete(k);continue;}
  if(ownerSide(g,key)){gs.set(k,g);if(!txs.has(k))txs.set(k,g.tx);}
 }
 const rows=[];
 for(const [k,tx] of txs){
  if(blocked.has(k))continue;
  const g=gs.get(k),s=ownerSide(g,key),result=s?sideResult(g,s):null,share=allocated(regular?.byTrade?.[k],playoffs?.byTrade?.[k]),year=Number(tx.season),at=Number(g?.created||tx.created||0);
  rows.push({id:k,g,s,result,share,year,at,priced:!!(g&&!g.anyMissingValue&&finite(g.fairness?.overallPct)),lineage:s?g.assetLineage?.[s]:null});
 }
 rows.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));const byId=new Map(rows.map(r=>[r.id,r]));
 const parent=new Map(rows.map(r=>[r.id,r.id])),find=x=>{let k=x;while(parent.get(k)!==k){k=parent.get(k);}while(parent.get(x)!==x){const p=parent.get(x);parent.set(x,k);x=p;}return k;};
 const edgeMap=new Map();
 function connect(a,b,mixed=false){
  const x=byId.get(a),y=byId.get(b);if(!x||!y||a===b||!(x.at>0&&y.at>x.at))return;
  const k=a+'|'+b,prev=edgeMap.get(k);edgeMap.set(k,{from:a,to:b,mixed:!!(prev?.mixed||mixed)});
  const rx=find(a),ry=find(b);if(rx!==ry)parent.set(ry,rx);
 }
 const eventId=e=>id(e?.id).split(':')[0];
 for(const r of rows){
  const c=r.lineage?.connection;if(!c)continue;
  for(const e of c.prior||[])if(e.kind==='trade')connect(eventId(e),r.id);
  const mixed=new Set((c.mixed||[]).map(eventId));
  for(const e of c.links||[])if(e.kind==='trade')connect(r.id,eventId(e),mixed.has(eventId(e)));
 }
 const groups=new Map();
 for(const r of rows){const k=find(r.id);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 const edgesByRoot=new Map();
 for(const edge of edgeMap.values()){
  const root=find(edge.from);
  if(!edgesByRoot.has(root))edgesByRoot.set(root,[]);
  edgesByRoot.get(root).push(edge);
 }
 const chains=[...groups.values()].filter(g=>g.length>1).map(g=>{
  const covered=g.filter(r=>finite(r.share.total));
  return {rows:g,edges:edgesByRoot.get(find(g[0].id))||[],partial:g.some(r=>!r.lineage||r.lineage.partial||r.lineage.connection?.partial),covered:covered.length,share:covered.length?covered.reduce((n,r)=>n+r.share.total,0):null};
 }).sort((a,b)=>b.rows.at(-1).at-a.rows.at(-1).at);
 const games=portfolioGames(regular,playoffs),weekRows=weeklySeries(games);
 const years=[...new Set([...rows.map(x=>x.year),...weekRows.map(x=>x.year)].filter(y=>Number.isInteger(y)&&y>=2000))].sort((a,b)=>b-a);
 const seasons=years.map(year=>{const trades=rows.filter(x=>x.year===year),titles=[...new Set(trades.map(x=>x.result?.title).filter(Boolean))];return {year,trades,weeks:weekRows.filter(x=>x.year===year),summary:summarize(games.filter(x=>x.year===year)),draw:opponentDraw(games.filter(x=>x.year===year)),title:titles.length===1?titles[0]:null};});
 return {rows,chains,seasons,unknownSeason:rows.filter(x=>!years.includes(x.year)).length};
}
const tile=(label,val,cls='text-zinc-200')=>'<div class="rounded-lg bg-white/5 border border-white/10 p-2 min-w-0"><p class="text-[11px] text-zinc-400">'+escape(label)+'</p><p class="text-[20px] font-semibold mono '+cls+'" style="overflow-wrap:anywhere">'+val+'</p></div>';
const summaryTiles=s=>s?'<div class="grid grid-cols-2 gap-2 mt-2">'+tile('Actual record',formatRecord(s.actual))+tile('Without trades · est.',formatRecord(s.without))+tile('Net win equivalents · est.',signed(s.net),color(s.net))+tile('Covered games',num(s.games))+'</div>':'<p class="text-[12px] text-zinc-400 mt-2">No completed games with enough evidence for a reversal. Unknown is not zero.</p>';
function weeklyTable(rows){
 if(!rows.length)return '';
 const max=Math.max(1,...rows.map(x=>Math.abs(x.cumulative)));
 return '<div class="mt-3 space-y-1" role="table" aria-label="Weekly net win impact"><div role="row" class="grid grid-cols-4 gap-1 text-[11px] text-zinc-400"><span role="columnheader">Week</span><span role="columnheader">With</span><span role="columnheader">Without</span><span role="columnheader">Running net</span></div>'+rows.map(w=>{
  const d=w.cumulative,b=Math.abs(d)/max*50;return '<div role="row" class="grid grid-cols-4 gap-1 border-t border-white/10 py-2 items-center text-[12px]"><span role="cell">W'+w.week+(w.championship?' · title':w.phase==='playoff'?' · playoffs':'')+'</span><span role="cell">'+formatRecord(w.actual)+'</span><span role="cell">'+formatRecord(w.without)+'</span><span role="cell" class="'+color(d)+' mono">'+signed(d)+'<span class="block relative h-1.5 rounded bg-white/10 mt-1" aria-hidden="true"><span class="absolute h-full '+(d<0?'bg-rose-400':'bg-emerald-400')+' rounded" style="left:'+(d<0?50-b:50)+'%;width:'+b+'%"></span></span></span></div>';
 }).join('')+'</div><p class="text-[11px] text-zinc-400 mt-1">Running net counts wins as 1 and ties as 0.5; starts at zero each season. Only covered weeks appear.</p>';
}
// Keep the two sides together. Objective and range are reconstructed at
// execution. Actual starts, alternative results and later marks stay distinct.
function changedResults(games){
 const changes=cleanGames(games).filter(r=>r.actual!==r.without);
 if(!changes.length)return games?.length?'No changed decisions in covered games.':'No scoreable decisions.';
 const score=x=>finite(x)?x.toFixed(2):'—';
 const result=(v,p,t)=>(v===1?'W':v===0?'L':'T')+' '+score(p)+' vs '+score(t);
 return changes.map(x=>'<p class="mt-1" data-changed-game="'+x.week+'">'+
  '<strong>W'+x.week+' · '+(x.kind==='median'?'Median':(x.phase==='playoff'?'Playoff':'Matchup')+(x.opponent!=null?' vs roster '+escape(x.opponent):''))+'</strong><br>'+
  result(x.actual,x.scoreActual,x.targetActual)+' → '+result(x.without,x.scoreWithout,x.targetWithout)+'</p>').join('');
}
function legacyLines(tree){
 const retained=new Set((tree?.connection?.retained||[]).filter(x=>x.held).map(x=>x.asset));
 const visited=new Set();
 const describe=n=>{
  const name=escape(n.name||n.asset);
  if(n.status==='drafted')return name+' → '+(n.children||[]).map(describe).join(', ');
  if(n.custodyGap){
   const x=n.custodyGap;
   return name+' · drafted by roster '+escape(x.expected)+' · W'+escape(x.week)+(x.observed==null?' conflicting rosters':' on roster '+escape(x.observed))+' · missing transfer, credit withheld'+
    (x.alternative?'<br>Possible slot match · '+escape(x.alternative.name)+' ('+x.alternative.slots+' slots across '+x.alternative.rounds+' rounds). Excluded from totals.':'');
  }
  if(n.status==='shared-event-reference'||n.event&&visited.has(n.event))return name+' · same exchange';
  if(n.event)visited.add(n.event);
  if(n.status==='traded'){
   const when=finite(n.at)?new Date(n.at).toISOString().slice(0,10):'';
   return name+' · traded '+when+(n.shared?' in a package':'')+' → '+(n.children||[]).map(describe).join(', ');
  }
  if(n.status==='departed')return name+' · left roster';
  return name+(retained.has(n.asset)?' · held':' · custody unverified');
 };
 return tree?.roots?.length?tree.roots.map(describe).join('<br>')+(tree.partial?'<br>Partial history.':''):'Asset history unavailable.';
}
function effectivenessHtml(g,first='A'){
 const sides=first==='B'?['B','A']:['A','B'];
 const core=typeof Vault==='undefined'?null:Vault;
 const analyze=typeof managerAudit!=='undefined'?managerAudit.strategicSide:typeof require==='function'?require('./manager-audit.js').strategicSide:null;
 const odds=g?.titleOutlookInput?core?.tradeTitleOutlook?.(g):null;
 const pct=x=>finite(x)?signed(x,1)+'%':'—',points=x=>finite(x)?x.toFixed(2):'—';
 const line=(label,value)=>'<p class="mt-1"><span class="text-zinc-400">'+label+'</span> '+value+'</p>';
 const data=sides.map(s=>{
  const r=sideResult(g,s),d=analyze?.(g,s,odds);
  const unavailable='Insufficient evidence';
  const missing={name:r.name,objective:'Objective unavailable',Price:unavailable,Timing:unavailable,Production:unavailable,Competition:unavailable,Legacy:unavailable};
  if(!d)return missing;
  const grade=g.historicalStrategy?.[s],q=d.odds;
  const picks=(d.picksIn.length?'Received '+escape(d.picksIn.join(', '))+' ':'')+(d.picksOut.length?'Sent '+escape(d.picksOut.join(', ')):'');
  const next=d.future?.[0];
  const focus=d.mode==='rebuild'?'Rebuild':d.mode==='contend'?'Contend':'Flexible';
  const horizon=(name,n)=>name+' '+(finite(n)?signed(n,2)+' pts/week':'unavailable');
  const current=horizon('Healthy starters',d.now),future=horizon('Next year incl. depth',next);
  const direction=n=>!finite(n)?'uncertain':Math.abs(n)<.005?'flat':n>0?'up':'down';
  const emphasis=d.mode==='contend'?'Starter projection '+direction(d.now):d.mode==='rebuild'?'Next-year projection '+direction(next):'Compare both horizons';
  const objective=grade?'<strong>'+focus+' · estimated</strong><br>'+emphasis+'<br>'+(d.mode==='rebuild'?future+' · '+current:current+' · '+future)+(picks?'<br>'+picks:''):
   'Objective unavailable · '+escape((g.historicalEvidence?.reason||'insufficient prior evidence').replaceAll('-',' '));
  const disputed=['A','B'].some(k=>g.assetLineage?.[k]?.roots?.some(n=>n.custodyGap));
  const price=line('Received',escape(r.received.join(', ')||'—'))+line('Edge at trade',signed(r.initial,0))+line('Edge now',signed(r.current,0))+line('Change in edge',signed(r.swing,0))+line('Received assets',pct(d.received))+(disputed?line('Draft conflict','Marks follow the recorded selection. Check Legacy for custody.'):'');
  const timing=d.timing.filter(t=>t.buy).map(t=>{
   const x=g.marketTiming[s].find(a=>a.id===t.id);
   const range=finite(t.position)?t.signal+' · '+points(t.position)+'% of range':'Range unavailable';
   const returns=(x.horizons||[]).map(h=>h.days+'d '+(h.mature?pct(h.change):'pending')).join(' · ');
   return line(escape(t.name),range+(t.date?' ('+escape(t.date)+')':'')+'<br>'+returns);
  }).join('')||'No player range for this package.';
  const observed=g.tx?._observedImprovement?.[s],effect=g.realizedImprovement?.[s];
  const usage=d.players.filter(x=>x.buy).map(x=>line(escape(x.name),x.covered?x.starts+' full-week starts · '+points(x.starterPoints)+' pts'+(x.partial?' · partial':''):x.custodyGap?'Custody unverified':'No full weeks')).join('');
  const mixed=g.tradeWeekUsage?.assets?.filter(a=>a.credited===s&&a.status==='started').map(a=>line('Mixed W'+g.tradeWeekUsage.week,escape(d.players.find(p=>p.id===a.id)?.name||a.id)+' · '+points(a.points)+' starter pts')).join('');
  const gross=core?.tradeStarterReturn?.(g,s);
  const total=finite(gross?.points)?line('Direct starters',points(gross.points)+' pts in '+gross.starts+' starts including confirmed trade weeks'+(gross.partial?' · partial':'')):'';
  const production=total+(usage||'No verified player starts to compare.')+(mixed||'')+
    (finite(observed?.ppgDelta)?line('Team scoring before → after',points(observed.before.ppg)+' → '+points(observed.after.ppg)+' ('+signed(observed.ppgDelta,2)+' pts/week)'):'')+
    line('Modeled lineup change',finite(effect?.totalDelta)?signed(effect.totalDelta,2)+' pts in '+g.realizedImprovement.weeks+' full weeks':'unavailable');
  const chance=(label,vs)=>line(label,vs[0].toFixed(2)+'% → '+vs[1].toFixed(2)+'% ('+signed(vs[1]-vs[0],2)+' pp)');
  const actual=g.competitiveContext?.[s];
  const observedFinish=actual?.bracket?line('Recorded bracket',escape(actual.bracket)+' · regular rank '+num(actual.finalPlace)):'';
  const competition=observedFinish+line('Standalone wins · est.',signed(r.direct?.net,2))+line('Share of joint wins · est.',signed(r.share.total,2)+(r.share.approximate?' · uncertain split across overlapping trades':''))+
    (q?chance('Playoffs',q.playoffs)+(q.rules.byes?chance('First-round bye',q.bye):line('First-round byes','none'))+chance('Title',q.title):
      line('Postseason odds','unavailable for this evidence or format'))+
    line('Actual → without this trade', '')+changedResults(r.direct?.weekly);
  const positions=d.timing.filter(t=>t.buy && finite(t.position));
  const roots=g.assetLineage?.[s]?.roots;
  const summary={
    Price:finite(r.initial)?signed(r.initial,0)+' at trade':'Price unavailable',
    Timing:positions.length===1?escape(positions[0].name)+' · '+points(positions[0].position)+'% of range':
      positions.length?positions.length+' player ranges':'No range',
    Production:finite(gross?.points)?points(gross.points)+' starter pts'+(gross.partial?' · partial':''):'Starts unavailable',
    Competition:finite(r.direct?.net)?signed(r.direct.net,2)+' wins · est.':'Wins unavailable',
    Legacy:roots?.length?(roots.some(x=>x.custodyGap)?'Custody unverified':roots.length+' original asset'+(roots.length===1?'':'s')):'Lineage unavailable'
  };
  return {name:r.name,objective,summary,Price:price,Timing:timing,Production:production,Competition:competition,Legacy:legacyLines(g.assetLineage?.[s])};
 });
 // Native disclosures keep the two sides in a consistent reading order.
 // Never collapse the changed games behind a second action by default.
 const group=(key,caption)=>'<details class="effect-measure mt-2 border-t border-white/10" data-measure="'+key+'"'+(key==='Competition'?' open':'')+'>'+
   '<summary class="cursor-pointer py-2" style="min-height:44px"><strong class="text-[14px] text-zinc-100">'+key+'</strong>'+
   '<span class="effect-preview grid grid-cols-2 gap-2 mt-1">'+data.map(x=>'<span class="min-w-0"><span class="sr-only">'+escape(x.name)+' </span>'+(x.summary?.[key]||'Insufficient evidence')+'</span>').join('')+'</span></summary>'+
   '<p class="text-[12px] text-zinc-400">'+caption+'</p>'+columns(key)+'</details>';
 const columns=key=>'<div class="grid '+(key==='objective'?'grid-cols-2':'sm:grid-cols-2')+' gap-2 mt-2">'+data.map(x=>'<div class="min-w-0 rounded-lg bg-white/5 p-2"><strong class="block text-zinc-100">'+escape(x.name)+'</strong>'+x[key]+'</div>').join('')+'</div>';
 const q=odds?.A;
 const rules=q?' '+q.rules.spots+' seeds · '+(q.rules.reseed?'reseeding':'fixed bracket')+' · '+q.rules.rounds.map(x=>x.length).join('/')+' weeks per round · '+q.trials+' paired trials. Small shifts can reflect simulation noise.':' Odds need prior standings, rosters, at least three completed weeks and a supported schedule.';
 return '<section aria-label="Trade effectiveness" class="rounded-xl border border-white/10 p-3 mb-3 text-[12px] text-zinc-300" style="overflow-wrap:anywhere">'+
  '<h3 class="font-semibold text-[17px] text-zinc-100">Trade effectiveness</h3><p class="text-zinc-400">Goals are inferred from each roster at the trade date. Open a measure for evidence.</p>'+columns('objective')+
  group('Price','Received minus sent at each date. Original assets use additive market estimates.')+
  group('Timing','Position from low to high in the prior 90 days, followed by returns since execution.')+
  group('Production','Actual starts for each recipient. Team scoring reflects all changes. The modeled alternative reverses the traded players.')+
  group('Competition','Wins include supported median and playoff decisions. Ties count half. Never sum standalone and joint results.'+rules)+
  group('Legacy','Follow each exchange once. Shared proceeds also depend on the other assets sent.')+'</section>';
}
function comparisonHtml(g){
 const a=sideResult(g,'A'),b=sideResult(g,'B'),fmt=(v,d=1)=>'<span class="'+color(v)+' mono">'+signed(v,d)+'</span>',r=v=>v?formatRecord(v):'—';
 const row=(label,x,y)=>'<tr class="border-t border-white/10"><th scope="row" class="text-left font-normal py-2 pr-1 text-zinc-400">'+escape(label)+'</th><td class="text-right py-2 px-1">'+x+'</td><td class="text-right py-2 pl-1">'+y+'</td></tr>';
 const names=v=>escape(v.received.join(', ')||'No listed assets');
 const title=v=>v==='champion'?'Champion':v==='runner-up'?'Runner-up':v==='not champion'?'Did not win title':'Unverified';
 const t=tradeTiming(g);
 return effectivenessHtml(g)+'<details class="mb-3"><summary class="cursor-pointer text-[13px] p-2">Full price and weekly comparison</summary><section aria-label="Trade benefits summary" class="rounded-xl border border-white/10 p-3 mb-3"><h3 class="font-semibold text-[17px]">Trade benefits over time</h3><p class="text-[12px] text-zinc-400 mt-1">Market return and competitive results, side by side.</p><table class="w-full table-fixed text-[12px] mt-2" style="overflow-wrap:anywhere"><thead><tr><th scope="col" class="w-[36%]"></th><th scope="col" class="text-right text-[13px]">'+escape(a.name)+'</th><th scope="col" class="text-right text-[13px]">'+escape(b.name)+'</th></tr></thead><tbody>'+
 row('Received',names(a),names(b))+row('Market edge at trade',fmt(a.initial,0),fmt(b.initial,0))+row('Market edge today',fmt(a.current,0),fmt(b.current,0))+row('Relative value swing',fmt(a.swing,0),fmt(b.swing,0))+row('Lineup PPG gain · est.',fmt(a.ppg),fmt(b.ppg))+row('Actual covered record',r(a.direct?.actual),r(b.direct?.actual))+row('Without trade · est.',r(a.direct?.without),r(b.direct?.without))+row('Wins rescued / lost · est.',a.direct?a.direct.rescued+' / '+a.direct.lost:'—',b.direct?b.direct.rescued+' / '+b.direct.lost:'—')+row('Net win equivalents · est.',fmt(a.direct?.net),fmt(b.direct?.net))+row('Allocated manager credit',fmt(a.share.total),fmt(b.share.total))+row('Games compared',num(a.direct?.games),num(b.direct?.games))+row('Actual title result',title(a.title),title(b.title))+'</tbody></table>'+
 [a,b].map(x=>x.direct?.net>0&&x.initial!==null&&x.initial<0?'<p class="text-[12px] text-emerald-300 mt-2">'+escape(x.name)+' gave up market value at completion but gained estimated win equivalents in covered games.</p>':x.direct?.net>0&&x.swing!==null&&x.swing<0?'<p class="text-[12px] text-emerald-300 mt-2">'+escape(x.name)+' lost relative market value afterward but gained estimated win equivalents.</p>':'').join('')+
 (a.uncertain||b.uncertain?'<p class="text-[12px] text-amber-300 mt-2">Historical manager identity is uncertain; competitive attribution withheld.</p>':'')+
 '<p class="text-[11px] text-zinc-400 mt-2">Market differences are original-package price comparisons, not realized profit. Direct reversal holds other decisions fixed. Shared wins are split across overlapping deals. Above six deals in a week the individual shares are approximate. Never add them to direct wins. Regular, median and supported playoff games are included only when verified.</p>'+
 (t?'<details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">Original package timing · weekly to multiyear</summary><p class="text-[12px] text-zinc-400 mt-2">Prior 30-day return: '+escape(a.name)+' '+(t.momentum?signed(t.momentum[0])+'%':'—')+' · '+escape(b.name)+' '+(t.momentum?signed(t.momentum[1])+'%':'—')+'</p><table class="w-full table-fixed text-[12px]"><thead><tr><th></th><th class="text-right">'+escape(a.name)+'</th><th class="text-right">'+escape(b.name)+'</th></tr></thead><tbody>'+t.horizons.map(h=>row(h.days+'d relative swing',h.mature?fmt(h.swing):'Pending',h.mature?fmt(h.swing===null?null:-h.swing):'Pending')).join('')+'</tbody></table><p class="text-[11px] text-zinc-400 mt-1">Symmetric package gap change in percentage points. '+(t.mixed?'Pick marks hold the trade-date tier estimate fixed and stop before the draft year. An outstanding right has no realized player production. ':'')+' Positive means the received package improved relative to the other, not necessarily rose in absolute price.</p>'+((!t.mixed&&t.momentum&&Math.abs(t.momentum[0]-t.momentum[1])>=10)?'<p class="text-[12px] text-zinc-400 mt-2">Historical comparison: across held-out leagues in the 2024–2026 archive, the relatively weaker package subsequently improved its gap in 34.73% of 7-day, 41.25% of 30-day and 47.61% of 90-day observed comparisons (49,759 / 47,700 / 38,236 records). This is a broad market benchmark, not an individual prediction or a win probability. <a class="vault-link" href="data/market-history/relative-timing-summary.json">Research receipt</a>.</p>':'')+'</details>':'')+
 '<details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">Weekly direct impact</summary>'+[a,b].map(x=>'<h4 class="font-semibold text-[13px] mt-3">'+escape(x.name)+'</h4>'+summaryTiles(x.direct)+weeklyTable(weeklySeries(x.direct?.weekly))).join('')+'</details></section></details>';
}
// Describe only the exchange shape supported by the recorded legs.
function draftExchange(received,sent){
 if(!Array.isArray(received)||!received.length||!Array.isArray(sent)||!sent.length)return null;
 const all=[...received,...sent];
 if(all.some(a=>!['player','pick'].includes(a?.type))||!all.some(a=>a.type==='pick'))return null;
 const picks=assets=>assets.filter(a=>a.type==='pick');
 const incoming=picks(received),outgoing=picks(sent);
 if(!incoming.length&&outgoing.length===sent.length)return 'Picks for players';
 if(!outgoing.length&&incoming.length===received.length)return 'Players for picks';
 if(all.some(a=>a.type==='player'))return 'Mixed player and pick package';
 if(incoming.length>outgoing.length)return 'Accumulated picks';
 if(incoming.length<outgoing.length)return 'Consolidated picks';
 if(incoming.length===1&&incoming[0].season===outgoing[0].season&&
    Number.isInteger(incoming[0].season)&&[incoming[0],outgoing[0]].every(a=>Number.isInteger(a.round)&&a.round>0)){
  if(incoming[0].round<outgoing[0].round)return 'Moved up a round';
  if(incoming[0].round>outgoing[0].round)return 'Moved down a round';
 }
 return 'Exchanged draft rights';
}
function draftDecisionHtml(rows){
 const groups=new Map();
 for(const row of rows){
  if(!row.s||!row.g||row.g.tx?._ownerAttributionUncertain)continue;
  const label=draftExchange(row.g['to'+row.s],row.g[row.s==='A'?'toB':'toA']);
  if(!label)continue;
  if(!groups.has(label))groups.set(label,{trades:0,covered:0,wins:0});
  const group=groups.get(label);group.trades++;
  if(finite(row.share?.total)){group.covered++;group.wins+=row.share.total;}
 }
 if(!groups.size)return '';
 return '<details class="mt-2"><summary>Draft capital decisions</summary><p class="text-[12px] text-zinc-400">Each trade is counted once. Win shares cover modeled lineup effects while future picks can remain unresolved.</p>'+[...groups].map(([label,g])=>
  '<p class="text-[12px] mt-1">'+label+' · '+g.trades+' trades · '+(g.covered?signed(g.wins)+' estimated wins across '+g.covered+' covered':'Win impact unavailable')+'</p>').join('')+'</details>';
}
function creatorReports(rows){
 const reports=new Map();
 for(const row of rows){
  const evidence=row.g?.tx?.attribution?.filter(a=>id(a.handle)===id(row.g?.['team'+row.s]?.rosterId));
  if(row.g?.tx?._ownerAttributionUncertain||evidence?.length!==1)continue;
  const {managerId,role,basis}=evidence[0];
  if(!managerId||basis!=='creator and prior activity'||!['primary','co-owner'].includes(role))continue;
  const key=String(managerId);
  if(!reports.has(key))reports.set(key,{managerId:key,seasons:new Map()});
  const seasons=reports.get(key).seasons;
  if(!seasons.has(row.year))seasons.set(row.year,{year:row.year,trades:0,coManaged:0,covered:0,wins:0});
  const season=seasons.get(row.year);
  season.trades++;if(role==='co-owner')season.coManaged++;
  if(finite(row.share?.total)){season.covered++;season.wins+=row.share.total;}
 }
 return [...reports.values()];
}
function careerReports(grades){
 const careers=new Map(),seen=new Set();
 for(const g of grades||[]){
  if(g.tx?._ownerAttributionUncertain||!g.tx?.transaction_id)continue;
  for(const side of ['A','B']){
   const team=g['team'+side],evidence=g.tx.attribution?.filter(a=>a.handle!=null&&id(a.handle)===id(team?.rosterId));
   if(evidence?.length!==1)continue;
   const {managerId,role,basis}=evidence[0];
   if(!managerId||basis!=='creator and prior activity'||!['primary','co-owner'].includes(role))continue;
   const key=[managerId,g.tx.transaction_id].join('|');
   if(seen.has(key))continue;
   seen.add(key);
   if(!careers.has(managerId))careers.set(managerId,{seasons:new Set(),handles:new Set(),initiated:0,covered:0,wins:0,paired:0,sacrifices:0});
   const c=careers.get(managerId),r=sideResult(g,side);
   c.seasons.add(g.tx.season);c.handles.add(String(team.rosterId));c.initiated++;
   if(finite(r.share.total)){
    c.covered++;c.wins+=r.share.total;
    if(finite(r.initial)){c.paired++;if(r.initial<0&&r.share.total>1e-8)c.sacrifices++;}
   }
  }
 }
 return careers;
}
function creatorHtml(rows){
 const reports=creatorReports(rows);
 if(!reports.length)return '';
 return '<details class="mt-3"><summary>Decisions with verified creator evidence</summary><p class="text-[12px] text-zinc-400">Only trades initiated by a listed manager with corroborating earlier activity on this franchise qualify. Win shares are estimates from the joint reversal.</p>'+reports.map(r=>
  '<h4 class="mt-2">Sleeper manager '+escape(r.managerId)+'</h4>'+[...r.seasons.values()].map(s=>
   '<p class="text-[12px]">'+escape(s.year)+' · '+s.trades+' initiated ('+s.coManaged+' as co-owner) · '+(s.covered?signed(s.wins)+' allocated wins from '+s.covered+' covered':'Win impact unavailable')+'</p>').join('')).join('')+'</details>';
}
function managerHtml(history,{gradeHref,activityHref}){
 const link=r=>escape(r.g&&gradeHref?gradeHref(r.id):activityHref(r.id,r.year));
 const date=r=>escape(r?.at?new Date(r.at).toLocaleDateString():'Date unavailable');
 const row=r=>'<div class="border-t border-white/10 py-2 text-[12px]"><div class="flex justify-between gap-2 flex-wrap"><a class="vault-link" href="'+link(r)+'">'+escape(r.at?new Date(r.at).toLocaleDateString():'Date unavailable')+' · '+escape(r.result?.received.join(', ')||'Recorded trade')+'</a><strong class="'+color(r.share.total)+' mono">'+signed(r.share.total)+(r.share.approximate?' allocated wins · uncertain split':' allocated wins')+'</strong></div><div class="text-zinc-400 mt-1">'+(r.result?.sent?.length?'Sent '+escape(r.result.sent.join(', '))+' · ':'')+'At-trade edge '+signed(r.result?.initial,0)+' · later swing '+signed(r.result?.swing,0)+(r.share.total===null?' · Outcome not yet scoreable':'')+'</div></div>';
 const entry=r=>row(r)+(r.g?'<details class="mb-2" data-effect-id="'+escape(r.id)+'" data-side="'+r.s+'"><summary class="vault-link cursor-pointer text-[12px] py-2">Compare both sides</summary><div></div></details>':'<p class="text-[12px] text-zinc-400">Two-sided evidence unavailable.</p>');
 if(!history.seasons.length)return '<section class="mt-3 pt-3 border-t border-white/10"><h3 class="font-semibold">Trade benefits across seasons</h3><p class="text-[12px] text-zinc-400">No attributable completed trades or covered games yet.</p></section>';
 return '<section aria-label="Trade benefits across seasons" class="mt-3 pt-3 border-t border-white/10"><h3 class="text-[15px] font-semibold">Trade benefits across seasons</h3><p class="text-[12px] text-zinc-400 mt-1">Each week reverses the covered direct-player trades together. This is not the manager’s full-season record unless every game is covered.</p>'+
 creatorHtml(history.rows)+history.seasons.map((s,i)=>'<details '+(i===0?'open ':'')+'class="mt-3 rounded-lg border border-white/10 p-3"><summary class="cursor-pointer font-semibold flex justify-between gap-2 flex-wrap"><span>'+s.year+' · '+s.trades.length+' recorded trades</span><span class="'+color(s.summary?.net)+' mono">'+signed(s.summary?.net)+' wins · est.</span></summary>'+summaryTiles(s.summary)+draftDecisionHtml(s.trades)+(s.draw?'<p class="text-[12px] text-zinc-400 mt-2">Actual head-to-head minus median wins: '+signed(s.draw.delta)+' across '+s.draw.weeks+' paired regular weeks. This measures opponent draw for the same lineup scores.</p>':'')+(s.title?'<p class="text-[12px] font-medium mt-2">Actual result: '+(s.title==='champion'?'Champion':s.title==='runner-up'?'Runner-up':'Did not win title')+'</p>':'')+(s.summary?'<p class="text-[12px] text-zinc-400 mt-2">'+s.summary.rescued+' wins rescued · '+s.summary.lost+' lost · '+s.summary.ties+' tie changes'+(s.summary.titleGames?' · title-game credit '+signed(s.summary.titleNet):'')+'</p>':'')+'<div class="mt-3 text-[12px]"><strong>Changed results · actual → without covered trades</strong>'+changedResults(s.summary?.weekly)+'</div><details class="mt-3"><summary class="cursor-pointer text-[13px]">All weeks · running totals</summary>'+weeklyTable(s.weeks)+'</details><h4 class="mt-3 text-[13px] font-medium">All '+s.trades.length+' recorded trades</h4>'+s.trades.map(entry).join('')+'</details>').join('')+
 '<details class="mt-3 rounded-lg border border-white/10 p-3"><summary class="cursor-pointer font-semibold">Connected trade chains · '+history.chains.length+'</summary><p class="text-[12px] text-zinc-400 mt-2">Connected by recorded asset transfers, including drafted picks. Each trade appears in at most one chain; allocated win shares are counted once, not attributed in full to every ancestor.</p>'+
 (history.chains.length?history.chains.map(c=>'<details class="mt-2 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] font-medium">'+c.rows.length+' linked trades · '+signed(c.share)+' allocated wins ('+c.covered+' covered)'+(c.partial?' · partial':'')+'</summary>'+c.rows.map(row).join('')+'<div class="mt-2 text-[12px] text-zinc-400">'+c.edges.map(e=>{const a=c.rows.find(r=>r.id===e.from),b=c.rows.find(r=>r.id===e.to);return '<p class="py-1"><a class="vault-link" href="'+link(a)+'">'+date(a)+'</a> → <a class="vault-link" href="'+link(b)+'">'+date(b)+'</a>'+(e.mixed?' · mixed package':'')+'</p>';}).join('')+'</div><p class="text-[11px] text-zinc-400">'+c.edges.length+' recorded connections'+(c.edges.some(e=>e.mixed)?' · includes mixed proceeds':'')+'. Linked credit is part of, not additional to, the season totals.</p></details>').join(''):'<p class="text-[12px] text-zinc-400 mt-2">No verified connections between this manager’s recorded trades.</p>')+'</details>'+(history.unknownSeason?'<p class="text-[11px] text-zinc-400">'+history.unknownSeason+' trades have unknown seasons and cannot be assigned to a season.</p>':'')+'</section>';
}
const api=Object.freeze({careerReports,draftExchange,creatorReports,opponentDraw,cleanGames,summarize,weeklySeries,portfolioGames,allocated,sideResult,tradeTiming,managerHistory,comparisonHtml,managerHtml,effectivenessHtml,changedResults});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
root.VaultTradeOutcomes=api;
})(typeof globalThis==='undefined'?this:globalThis);
