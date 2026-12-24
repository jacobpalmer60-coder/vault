// Read-only live roster scenarios. No price or grade adjustments.
(function(root, factory) {
  if(typeof module==='object') module.exports=factory;
  else root.RosterPlan=factory(Vault,VAULT_CONFIG.POSITION_DECAY);
})(globalThis,function(V,decay){
  'use strict';
  const sum=a=>a.reduce((s,n)=>s+n,0);
  const median=a=>{
    const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2);
    return b.length?(b.length%2?b[i]:(b[i-1]+b[i])/2):null;
  };
  const age=p=>Number.isFinite(p.age)&&p.age>=18&&p.age<=50;
  const eligible=(p,slots)=>slots.some(s=>V.slotAllows(s).includes(p.pos));
  const same=(a,b)=>String(a.rosterId)===String(b.rosterId);
  function snapshot(t,slots){
    const pool=t.plist, weeks=V._lineupWeeks;
    const weekly=weeks.length&&pool.some(p=>p.avail);
    const known=pool.filter(p=>eligible(p,slots)&&p.projected!==false&&Number.isFinite(p.ppg));
    const covered=known.length===pool.filter(p=>eligible(p,slots)).length;
    const priced=pool.filter(p=>p.value>0);
    const market=sum(priced.map(p=>p.value));
    const out={t,market,priced,known,covered,points:null,positions:{},usage:new Map(),loss:null,worst:null};
    if(!slots.length||!known.some(p=>p.ppg>0)||t.projectionSeasonMatches===false||
      new Set(pool.map(p=>String(p.id))).size!==pool.length||pool.some(p=>p.id==null))return out;
    const periods=weekly?weeks:[0],n=periods.length;
    const losses=[],worst=[];
    let total=0;
    periods.forEach((w,i)=>{
      const score=p=>weekly?V.weekPpgs(p,weeks)[i]:p.ppg||0;
      const best=V.bestSlotAssignment(pool,slots,score);
      total+=best.total;
      const starters=best.starters.filter(p=>p.id!=null);
      const baseIds=new Set(starters.map(p=>p.id));
      const risks=starters.map(p=>{
        const u=out.usage.get(p.id)||{starts:0,points:0,cover:0};
        u.starts++;
        u.points+=p.projectedPoints/n;
        out.usage.set(p.id,u);
        out.positions[p.pos]=(out.positions[p.pos]||0)+p.projectedPoints/n;
        const alt=V.bestSlotAssignment(pool.filter(x=>x.id!==p.id),slots,score);
        for(const x of alt.starters)if(x.id!=null&&!baseIds.has(x.id)&&x.projectedPoints>0){
          const r=out.usage.get(x.id)||{starts:0,points:0,cover:0};
          r.cover++;
          out.usage.set(x.id,r);
        }
        return Math.max(0,best.total-alt.total);
      });
      if(risks.length){losses.push(sum(risks)/risks.length);worst.push(Math.max(...risks));}
    });
    if(total>0){
      out.points=total/n;
      out.weekly=weekly?weeks.length:0;
      if(losses.length===n){out.loss=sum(losses)/n;out.worst=sum(worst)/n;}
    }
    return out;
  }
  function strategy(s,field){
    const t=s.t, r=t.record, games=r&&r.wins+r.losses+r.ties;
    const record=games>0?Math.sign(r.wins-r.losses):null;
    const peers=field.filter(x=>!same(x.t,t)&&x.points!=null&&x.loss!=null);
    const fallback={mode:null,reason:'Insufficient comparable projections or ownership evidence.'};
    if(!t.ownerId||s.points==null||s.loss==null||!peers.length||peers.length!==field.length-1)return fallback;
    const line=s.points-median(peers.map(x=>x.points));
    const depth=median(peers.map(x=>x.loss))-s.loss;
    const first=x=>x.t.picks.filter(p=>+p.round===1).length;
    const capital=field.every(x=>x.t.draftsAvailable!==false&&Array.isArray(x.t.picks))?
      first(s)-median(peers.map(first)):null;
    const out=t.playoffEliminated===true;
    const mode=!out&&line>0&&(depth>=0||record===1)&&record!==-1&&t.directionProfile?.direction!=='rebuild'?'contend':
      line<0&&(out||record===-1)&&(depth<0||capital>0||t.directionProfile?.direction==='rebuild')?'rebuild':'flexible';
    const rel=d=>d==null?'unknown':d>0?'above':d<0?'below':'at';
    return {mode,reason:'Versus peer medians, starters '+rel(line)+', injury cover '+rel(depth)+', firsts '+rel(capital)+'. '+
      (games?r.wins+'–'+r.losses+'–'+r.ties:'No games')+(out?' · eliminated':'')+(t.directionProfile?.direction==='rebuild'?' · recent rebuild activity':'')+'.'};
  }
  function outlook(s,field,slots,year){
    const rows=[0,1,2,3].map(y=>{
      const season=year+y;
      const picks=s.t.draftsAvailable===false?null:s.t.picks?.filter(p=>+p.season===season);
      const tracked=field.some(x=>x.t.picks?.some(p=>+p.season===season));
      const risk={}, exposed=[];
      for(const p of s.t.plist)if(s.usage.get(p.id)?.starts&&age(p)&&decay[p.pos]&&p.age+y>=decay[p.pos][0])
        risk[p.pos]=(risk[p.pos]||0)+1;
      for(const pos of Object.keys(risk)){
        const successors=s.known.filter(p=>p.pos===pos&&!s.usage.get(p.id)?.starts&&age(p)&&p.age+y<decay[pos][0]&&p.ppg>0);
        if(!successors.length)exposed.push(pos);
      }
      const score=x=>{
        if(x.points==null)return null;
        if(!y)return x.points;
        const pool=x.known.filter(p=>p.ppg>0);
        if(!pool.every(p=>!decay[p.pos]||age(p)))return null;
        return V.bestSlotAssignment(pool,slots,p=>decay[p.pos]?p.ppg*V.researchProductionFactor(p.pos,p.age,y,year):p.ppg).total;
      };
      const points=score(s),others=field.filter(x=>!same(x.t,s.t)).map(score);
      const rank=points!=null&&others.length&&others.every(Number.isFinite)?1+others.filter(v=>v>points+1e-7).length:null;
      return {season,picks:tracked?picks:null,risk,rank,exposed};
    });
    const [now,...future]=rows.map(x=>x.rank);
    const spots=Number(s.t.playoffTeams);
    const trend=rows.some(x=>!x.rank)||!(spots>0&&spots<field.length)?'uncertain':
      now>spots&&future.slice(-2).every(r=>r<=spots)?'opening':
      now<=spots&&future.slice(-2).every(r=>r>spots)?'declining':
      future.every(r=>(r<=spots)===(now<=spots))?'stable':'uncertain';
    return {rows,trend};
  }
  function needs(s,field,slots){
    if(!s.points)return [];
    return [...new Set(slots.flatMap(V.slotAllows))].map(pos=>{
      const peers=field.filter(x=>!same(x.t,s.t)&&x.points!=null);
      const choices=peers.flatMap(x=>x.known.filter(p=>p.pos===pos&&p.ppg>0&&p.value>0)
        .map(p=>({p,team:x.t,gain:V.seasonLineupDetail([...s.t.plist,p],slots).total-s.points})));
      // Representative actual player, one best addition per rival to avoid rewarding hoarding.
      const best=peers.map(x=>choices.filter(c=>same(c.team,x.t)).sort((a,b)=>b.gain-a.gain)[0])
        .filter(Boolean).sort((a,b)=>a.gain-b.gain);
      const target=best[Math.floor((best.length-1)/2)];
      if(target){
        const added=snapshot({...s.t,plist:[...s.t.plist,target.p]},slots);
        target.cover=s.loss==null||added.loss==null?null:s.loss-added.loss;
      }
      return {pos,target,improvers:choices.filter(c=>c.gain>1e-7).length,
        median:median(peers.map(x=>x.positions[pos]||0))};
    }).sort((a,b)=>(b.target?.gain??-1)-(a.target?.gain??-1));
  }
  const esc=x=>V.escapeHtml(String(x)), fmt=x=>Number.isFinite(x)?x.toFixed(1):'—';
  const capital=row=>row.picks?row.picks.map(p=>+p.round).sort((a,b)=>a-b).map(n=>'R'+n).join(' ')||'none':'outside coverage';
  const labels={contend:'Contender',rebuild:'Rebuilder',flexible:'Transition'};
  function decisionEvidence(a,b,grade){
    const signed=v=>Number.isFinite(v)?(v>=.05?'+':'')+(Math.abs(v)<.05?'0.0':fmt(v)):'—';
    const changes=[];
    if(a.points!=null&&b.points!=null){
      const gain=b.points-a.points;
      if(a.worst!=null&&b.worst!=null){
        const cover=a.worst-b.worst;
        changes.push('Net starters '+signed(gain)+' pts/week · worst absence loss reduction '+signed(cover)+'.');
        if(gain>=.05&&cover<=-.05)changes.push('The starting lineup improves but becomes more exposed to an absence.');
        if(gain<=-.05&&cover>=.05)changes.push('Lower absence losses come with a weaker starting lineup.');
      }
      const use=(x,p)=>x.usage.get(p.id);
      const lost=a.t.plist.filter(p=>use(a,p)?.cover&&!use(a,p).starts&&!b.t.plist.some(q=>q.id===p.id));
      if(lost.length)changes.push('First replacements leaving · '+lost.map(p=>p.name).join(', ')+'.');
    }
    if(!a.covered||!b.covered)changes.push('Some projections are missing. Scores and cover may be understated.');
    const plan=a.rows.flatMap((r,i)=>{
      const next=b.rows[i];
      const extra=next.exposed.filter(pos=>!r.exposed.includes(pos));
      const filled=r.exposed.filter(pos=>!next.exposed.includes(pos));
      const first=row=>row.picks?.filter(p=>+p.round===1).length;
      const net=first(next)-first(r);
      const notes=[];
      if(extra.length)notes.push('review succession at '+extra.join(', '));
      if(filled.length)notes.push('aging exposure cleared at '+filled.join(', '));
      if(net)notes.push((net>0?'+':'')+net+' first-round pick'+(Math.abs(net)===1?'':'s'));
      return notes.length?[r.season+' · '+notes.join(' · ')]:[];
    });
    const c=grade?.provisional,change=c?.productionChange;
    const rows=[];
    if(grade){
      rows.push('Trade objective · '+(V.MODE_LABEL[grade.mode]||'Unknown'));
      if(change)rows.push('Healthy starters '+signed(change.starters)+' · coverage credit '+signed(.25*change.cover)+' · reserve credit '+signed(change.reserve)+' → '+signed(change.total)+' production units.');
      if(grade.rosterComponents){
        const z=grade.rosterComponents;
        rows.push('Roster index · production '+signed(z.production)+' · talent and role '+signed(z.core)+' · draft '+signed(z.draft)+' → '+signed(grade.rosterCredit)+'.');
      }
      if(grade.pickTrade)rows.push('Timeline weighs delivery and player suitability. Picks add no projected rookie points.');
      else if(grade.timelineYears?.length)rows.push('Timeline uses '+grade.timelineYears.join(', ')+'.');
      else rows.push(grade.noProjectedWindow?'No season clears the competitive threshold.':'Timeline · '+(grade.timelineBasis||'insufficient evidence')+'.');
      if(grade.windowPartial)rows.push('Some competitive years are outside the forecast.');
      if(grade.rosterPartial)rows.push('Roster evidence is partial.');
      rows.push('The grade uses the pre-trade objective and window. Components are rounded separately. Ranks below reflect both changed teams.');
    }
    const group=(heading,items)=>items.length?'<div class="border-t border-white/10 py-2"><strong>'+heading+'</strong>'+items.map(x=>'<p>'+esc(x)+'</p>').join('')+'</div>':'';
    return group('Lineup and insurance',changes)+group('Succession and draft changes',plan)+group('How this affects the grade',rows);
  }
  function compare(before,after,id,slots,year,grade=null){
    const side=teams=>{
      const field=teams.map(t=>snapshot(t,slots)),s=field.find(x=>String(x.t.rosterId)===String(id));
      return {...s,...outlook(s,field,slots,year)};
    };
    const a=side(before),b=side(after);
    const line=(label,x,y)=>'<div>'+esc(label)+' · '+esc(x)+' → '+esc(y)+'</div>';
    const price=x=>x.priced.length?Math.round(x.market)+' ('+x.priced.length+'/'+x.t.plist.length+')':'—';
    const pos=(x,k)=>fmt(x.points==null?null:x.positions[k]||0);
    return '<div class="text-[13px] space-y-1 mt-3 break-words"><strong>Hold → scenario</strong>'+
      decisionEvidence(a,b,grade)+
      line('Starter points/week',fmt(a.points),fmt(b.points))+
      [...new Set([...Object.keys(a.positions),...Object.keys(b.positions)])].map(k=>line(k,pos(a,k),pos(b,k))).join('')+
      line('Mean loss per absence',fmt(a.loss),fmt(b.loss))+line('Worst loss, weekly average',fmt(a.worst),fmt(b.worst))+
      line('Player market sum (priced)',price(a),price(b))+
      line('Priced pick sum',...[a,b].map(x=>x.t.draftsAvailable!==false&&x.t.picks?.every(p=>p.value>0)?Math.round(sum(x.t.picks.map(p=>p.value))):'—'))+line('Window',a.trend,b.trend)+
      a.rows.map((r,i)=>line(r.season+' lineup rank / picks', (r.rank||'—')+' / '+capital(r),(b.rows[i].rank||'—')+' / '+capital(b.rows[i]))).join('')+
      '<p class="text-zinc-400">Lower losses mean stronger cover. Player sums exclude picks and package adjustments. Future ranks use age scenarios on held players only. Missing projections can understate totals. — means unavailable.</p></div>';
  }
  function render(box,t,teams,slots,league){
    const field=teams.map(x=>snapshot(x,slots)),s=field.find(x=>same(x.t,t)),year=+league.season;
    const plan=strategy(s,field),future=outlook(s,field,slots,year),rows=needs(s,field,slots);
    const chosen=V.planOverride[t.rosterId],mode=chosen||plan.mode;
    const coach=p=>'<a class="underline text-amber-200" href="'+esc(V.linkTo('trade.html')+'&coach=player&coach_for='+encodeURIComponent(t.rosterId)+'&player=p_'+encodeURIComponent(p.id))+'">'+esc(p.name)+'</a>';
    const share=(n,d)=>d>0?Math.round(100*n/d)+'%':'—';
    const top=arr=>arr.slice().sort((a,b)=>b-a).slice(0,3);
    const cover=t.plist.filter(p=>s.usage.get(p.id)?.cover&&!s.usage.get(p.id)?.starts);
    const spare=s.known.filter(p=>!s.usage.has(p.id)&&p.value>0&&p.ppg>0&&!t.reserveIds?.has(p.id)&&!t.taxiIds?.has(p.id)&&
      (!s.weekly||V.weekPpgs(p,V._lineupWeeks).some(x=>x>0))).sort((a,b)=>b.value-a.value);
    const cap=(league.roster_positions||[]).filter(x=>!['IR','TAXI'].includes(x)).length;
    const used=t.plist.filter(p=>!t.reserveIds?.has(p.id)&&!t.taxiIds?.has(p.id)).length;
    const lead=rows.find(r=>r.target?.gain>1e-7);
    const thin=rows.filter(r=>r.target&&r.target.gain<1e-7&&r.target.cover>1e-7);
    const advice={
      contend:'Test '+(lead?lead.pos+' first':'injury cover first')+'. Require a net starter gain after payment and protect first replacements.'+(thin.length?' Depth-only help at '+thin.map(r=>r.pos).join(', ')+'.':''),
      rebuild:'Shop unused veterans for firsts or young starters. Keep developing reserves when a move only buys short-term points.',
      flexible:'Test a position swap'+(lead?' into '+lead.pos:'')+' before spending a first. Preserve injury cover and future choices.'
    };
    box.innerHTML='<div class="space-y-3 text-[13px] mt-3 break-words">'+
      '<p><strong>Planning read · '+(labels[plan.mode]||'Uncertain')+'</strong> · '+esc(plan.reason)+'</p>'+
      '<label>Shared trade objective <select class="bg-black rounded-lg p-2 max-w-full" data-mode><option value="">Auto · '+esc(V.MODE_LABEL[V.teamMode(t)])+'</option>'+
      Object.entries(labels).map(([k,v])=>'<option value="'+k+'" '+(chosen===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'+
      '<p>'+esc(advice[mode]||'Check coverage and set an objective before acting.')+' Planning advice uses the selection or the evidence above. Auto keeps the existing calculator policy. Elimination limits current-season credit.</p>'+
      '<p><strong>'+fmt(s.points)+' points/week</strong> · '+(s.weekly?s.weekly+' projection weeks':'static lineup basis')+' · '+s.known.length+' eligible players with projections'+(!s.covered?' · partial coverage':'')+
      '. Removing one starter costs '+fmt(s.loss)+' on average, '+fmt(s.worst)+' for the worst absence each week. Top three supply '+share(sum(top([...s.usage.values()].map(u=>u.points))),s.points)+' of points and the three most valuable hold '+share(sum(top(s.priced.map(p=>p.value))),s.market)+' of priced player value.</p>'+
      '<h3 class="font-semibold">Upgrade order · open a name in Coach</h3>'+
      '<p class="text-zinc-400">Best priced addition per rival at each position, then the lower median by lineup gain. Counts include all improving priced players. Loss reduction measures single-absence cover. Before trade cost or cuts. Availability to trade is unknown.</p>'+
      (rows.map(({pos,target,median,improvers})=>{
        const group=t.plist.filter(p=>p.pos===pos),ages=group.filter(age).map(p=>p.age).sort((a,b)=>a-b);
        return '<div class="border-t border-white/10 pt-2"><strong>'+esc(pos)+'</strong> · '+fmt(s.positions[pos]||0)+' vs '+fmt(median)+' peer median · '+improvers+' upgrades<br>'+
          (target?coach(target.p)+' · '+esc(target.team.teamName)+' · +'+fmt(target.gain)+' pts/week · loss reduction '+fmt(target.cover)+(target.gain<1e-7&&target.cover!=null&&target.cover<1e-7?' · little benefit':''):'No priced comparison')+
          '<br>Ages '+(ages.join(', ')||'—')+(ages.length<group.length?' · '+(group.length-ages.length)+' unknown':'')+'</div>';
      }).join('')||'<p>Comparable production unavailable.</p>')+
      '<p>Active roster '+used+'/'+cap+' · First replacements without starts · '+esc(cover.map(p=>p.name).join(', ')||'none identified')+'</p>'+
      '<p>Possible trade sources · '+(s.points&&spare.length?spare.slice(0,4).map(p=>esc(p.pos)+' '+coach(p)).join(', '):'none established')+'. No starts or first replacement use in this test. Check development upside and multiple injuries before selling.</p>'+
      '<h3 class="font-semibold">Window · '+future.trend+'</h3>'+
      future.rows.map(r=>'<div>'+r.season+' · '+(r.rank?'#'+r.rank+' of '+field.length:'rank unavailable')+' · '+esc(capital(r))+'<br>Current starters at aging threshold · '+esc(Object.entries(r.risk).map(([p,n])=>p+' × '+n).join(', ')||'none identified')+(r.exposed.length?'<br>Review succession · '+esc(r.exposed.join(', ')):'')+'</div>').join('')+
      '<p class="text-zinc-400">Opening or declining means crossing the top '+esc(t.playoffTeams||'—')+' lineup cutoff in both final years. Stable stays on the same side. Other paths are uncertain. Future years reoptimize current players with calculator age factors, without future rookies or injury predictions. Age flags use Vault position thresholds. Review succession when no younger reserve with positive projections stays below the threshold. Unknown ages are excluded. Rounds reflect modeled inventory.</p>'+
      '<label>Compare releasing <select data-cut class="bg-black rounded-lg p-2 max-w-full"><option value="">Choose a player</option>'+
      t.plist.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+'</option>').join('')+'</select></label><div data-result></div></div>';
    box.querySelector('[data-mode]').onchange=e=>{
      if(e.target.value)V.planOverride[t.rosterId]=e.target.value;
      else delete V.planOverride[t.rosterId];
      try{localStorage.setItem('vault_timeline_'+V.getLeagueId(),JSON.stringify(V.planOverride));}catch{}
      if(typeof renderSingle==='function'){renderSingle(t);document.querySelector('#construction').open=true;}
      else render(box,t,teams,slots,league);
    };
    box.querySelector('[data-cut]').onchange=e=>{
      const id=e.target.value;
      box.querySelector('[data-result]').innerHTML=id?compare(teams,teams.map(x=>same(x,t)?{...t,plist:t.plist.filter(p=>String(p.id)!==id)}:x),t.rosterId,slots,year):'';
    };
  }
  return {snapshot,needs,strategy,outlook,compare,render};
});
