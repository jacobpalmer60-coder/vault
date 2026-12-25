/* Vault league intelligence v0 — descriptive, not a trade grade or forecast.
 * Explicit normalized as-of input; no network, storage, identity, or private publication.
 * Same peer-relative calculations for every roster. Missing is null, not zero.
 */
(function(root,factory){
  const contracts=(typeof module==='object'&&module.exports)?require('./vault-contracts.js'):root.VaultContracts;
  if(!contracts)throw Error('vault-contracts.js must load before league-intelligence.js');
  const api=factory(contracts);
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.VaultLeagueIntelligence=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Contracts){
  'use strict';
  const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
  const pct=(v,values)=>{
    const peers=values.filter(finite);
    if(!finite(v)||peers.length<4)return null;
    return (peers.filter(x=>x<v).length+0.5*(peers.filter(x=>x===v).length-1))/(peers.length-1);
  };
  function profileLeague(teams,asOf){
    if(!Array.isArray(teams)||!Contracts.validIsoDate(asOf))throw Error('Explicit valid as-of date and teams required');
    const ids=new Set();
    const rows=teams.map(t=>{
      if(t.rosterId==null||ids.has(String(t.rosterId)))throw Error('Unique roster IDs required');
      ids.add(String(t.rosterId));
      const valid=t.complete===true;
      const p=valid&&finite(t.starterPpg)?t.starterPpg:null;
      const value=valid&&finite(t.playerValue)?t.playerValue:null;
      const picks=valid&&finite(t.pickValue)?t.pickValue:null;
      const age=valid&&finite(t.weightedAge)&&t.weightedAge>0?t.weightedAge:null;
      return {rosterId:t.rosterId,starterPpg:p,playerValue:value,pickValue:picks,weightedAge:age};
    });
    const keys=['starterPpg','playerValue','pickValue','weightedAge'];
    const counts=Object.fromEntries(keys.map(k=>[k,rows.filter(r=>finite(r[k])).length]));
    return {asOf,modelVersion:0,scope:'Descriptive peer-relative roster evidence; not validated outcomes or manager intent',teamCount:rows.length,coverage:counts,
      teams:rows.map(r=>{
        const ranks=Object.fromEntries(keys.map(k=>[k,counts[k]===rows.length?pct(r[k],rows.map(x=>x[k])):null]));
        let archetype='unknown';
        if(Object.values(ranks).every(x=>x!==null)){
          const {starterPpg:p,playerValue:v,pickValue:k,weightedAge:a}=ranks;
          if(p>=.75)archetype=a>=.75&&k<=.25?'aging-contender':'contender';
          else if(p<=.25&&v<=.5&&k>=.5)archetype='rebuild-position';
          else if(p<=.25&&a>=.75&&k<=.25)archetype='declining-roster';
          else archetype='retool-or-flexible';
        }
        return {...r,ranks,archetype};
      })};
  }
  // Adapter for current Vault teams. Unknown/unpriced players are disclosed,
  // never converted into observed zero prices. These ranks describe the
  // existing projections and priced subsets, not independent predictions.
  function liveEvidence(teams){
    const rows=teams.map(t=>{
      // Same roster contract as DynastyIntelligence.rosterConstruction: all
      // rostered players count, priced assets are the positive finite subset,
      // unpriced assets stay disclosed and keep pricingComplete false.
      const players=Array.isArray(t.plist)?t.plist.filter(Boolean):[];
      const priced=players.filter(p=>Contracts.positiveNumber(p.value)!=null);
      const pricedSum=priced.reduce((n,p)=>n+Contracts.positiveNumber(p.value),0);
      const picks=Array.isArray(t.picks)?t.picks.filter(Boolean):null;
      const pricedPicks=picks?picks.filter(p=>Contracts.positiveNumber(p.value)!=null):null;
      const starters=Array.isArray(t.lineup)?t.lineup:null;
      const lineupRows=(starters||[]).filter(p=>p&&p.id!=null&&String(p.id)!==''&&String(p.id)!=='0');
      const starterIds=new Set(lineupRows.map(p=>String(p.id)));
      const playerValue=priced.length?pricedSum:null;
      const benchValue=lineupRows.length&&priced.length?priced.filter(p=>p.id!=null&&!starterIds.has(String(p.id))).reduce((n,p)=>n+Contracts.positiveNumber(p.value),0):null;
      const aged=priced.filter(p=>Contracts.positiveNumber(p.age)!=null);
      const age=aged.length&&pricedSum>0?aged.reduce((n,p)=>n+Contracts.positiveNumber(p.age)*Contracts.positiveNumber(p.value),0)/aged.reduce((n,p)=>n+Contracts.positiveNumber(p.value),0):null;
      const pickValue=picks?(picks.length===0?0:(pricedPicks.length?pricedPicks.reduce((n,p)=>n+Contracts.positiveNumber(p.value),0):null)):null;
      const totalValue=finite(playerValue)&&finite(pickValue)?playerValue+pickValue:null;
      const pricingComplete=players.length>0&&priced.length===players.length&&picks!==null&&pricedPicks.length===picks.length;
      return {rosterId:t.rosterId,players:players.length,pricedPlayers:priced.length,agedPlayers:aged.length,
        picks:picks?.length??null,pricedPicks:pricedPicks?.length??null,pricingComplete,
        lineup:starters?.length&&starters.every(p=>p&&p.id&&Number.isFinite(p.ppg))&&finite(t.opt)?t.opt:null,
        playerValue,
        benchSharePct:benchValue!=null&&playerValue>0?100*benchValue/playerValue:null,
        pickValue,
        pickSharePct:finite(totalValue)&&totalValue>0?100*pickValue/totalValue:null,
        age};
    });
    const fields=['lineup','playerValue','pickValue','age','benchSharePct'];
    const pricingFields=new Set(['playerValue','pickValue','age','benchSharePct']);
    return rows.map(r=>({...r,ranks:Object.fromEntries(fields.map(k=>[k,rows.every(t=>finite(t[k])&&(!pricingFields.has(k)||t.pricingComplete))?pct(r[k],rows.map(t=>t[k])):null]))}));
  }
  const windowMs=180*864e5;
  const empty=()=>({completed:0,shapes:0,consolidates:0,splits:0,priced:0,netPicks:0,buysPicks:0,sellsPicks:0,positionCounts:{QB:0,RB:0,WR:0,TE:0}});
  function managerEvidence(teams,grades,activity,asOf,weekErrors=[]){
    if(!Number.isFinite(asOf))throw Error('Explicit as-of timestamp required');
    const byId=new Map(teams.map(t=>[String(t.rosterId),{rosterId:t.rosterId,recent:empty(),prior:empty(),coverage: Array.isArray(activity)?(weekErrors.length?'partial':'loaded'):'unknown'}]));
    const active=new Set(),graded=new Set();
    const primary=new Map(teams.map(t=>[String(t.rosterId),t.ownerId]));
    const eligible=(tx,id)=>(!tx.attribution&&!tx.seasonLeagueId)||tx.attribution?.some(a=>
      String(a.handle)===String(id)&&a.role==='primary'&&a.managerId===String(primary.get(String(id))));
    const bucket=(id,ms)=>{const t=byId.get(String(id));return !t||!Number.isFinite(ms)||ms>asOf||ms<asOf-2*windowMs?null:ms>=asOf-windowMs?t.recent:t.prior;};
    for(const tx of activity||[]){
      const id=String(tx.transaction_id);if(!tx.transaction_id||active.has(id)||tx._ownerAttributionUncertain)continue;
      active.add(id);
      for(const rid of new Set((tx.roster_ids||[]).map(String))){if(!eligible(tx,rid))continue;const r=bucket(rid,tx.created);if(r)r.completed++;}
    }
    for(const g of grades||[]){
      const id=g.tx?.transaction_id;if(!id||graded.has(String(id))||g.tx._ownerAttributionUncertain||!g.teamA||!g.teamB||!Array.isArray(g.toA)||!Array.isArray(g.toB))continue;
      graded.add(String(id));
      for(const [team,inc,out] of [[g.teamA,g.toA,g.toB],[g.teamB,g.toB,g.toA]]){
        if(!eligible(g.tx,team.rosterId))continue;const r=bucket(team.rosterId,g.created);if(!r||!inc.length||!out.length)continue;
        if(!Array.isArray(activity))r.completed++;
        r.shapes++;if(inc.length<out.length)r.consolidates++;else if(inc.length>out.length)r.splits++;
        for(const pos of new Set(inc.filter(a=>a.type==='player').map(a=>a.pos)))if(Object.hasOwn(r.positionCounts,pos))r.positionCounts[pos]++;
        if(g.valuedAt!=='trade'||g.anyMissingValue||![...inc,...out].every(a=>finite(a.value)&&a.value>0))continue;
        const sum=l=>l.filter(a=>a.type==='pick').reduce((n,a)=>n+a.value,0),net=sum(inc)-sum(out);
        r.priced++;r.netPicks+=net;if(net>500)r.buysPicks++;else if(net< -500)r.sellsPicks++;
      }
    }
    return [...byId.values()];
  }
  function evidenceLines(e,period='recent'){
    if(!e)return ['Manager evidence not loaded'];
    const r=e[period];
    const lines=[r.completed+' observed completed trades · '+r.shapes+' with known packages · '+r.priced+' with trade-day prices'];
    const rate=(n,d,label)=>{if(d>=4&&n>=3&&n/d>=.6)lines.push(label+' ('+n+'/'+d+')');};
    rate(r.consolidates,r.shapes,'Consolidated assets');rate(r.splits,r.shapes,'Expanded asset count');
    rate(r.buysPicks,r.priced,'Added net draft capital');rate(r.sellsPicks,r.priced,'Spent net draft capital');
    for(const [pos,n] of Object.entries(r.positionCounts))rate(n,r.shapes,'Acquired '+pos);
    if(e.coverage!=='loaded')lines.push('History coverage '+e.coverage+'; counts may be incomplete');
    return lines;
  }
  function rosterActions(t,teams,profile,partners,mode){
    const out=[],needs=(profile?.needs||[]).map(x=>String(x).toUpperCase()),surpluses=(profile?.surpluses||[]).map(x=>String(x).toUpperCase());
    if(needs.length)out.push({title:'Review '+needs.join(' / ')+' needs',detail:'Compare current projected starters and depth before making an offer.'});
    if(surpluses.length)out.push({title:'Explore '+surpluses.join(' / ')+' depth',detail:'Consider moving surplus only if both rosters benefit.'});
    if(t.playoffEliminated===true||t.outOfRace===true)out.push({title:'Plan the next competitive window',detail:'Current-season playoff opportunity is gone or very unlikely; retain durable talent if a near-term retool is realistic.'});
    else if(mode==='rebuild')out.push({title:'Review future assets',detail:'Compare draft capital and younger players against present production.'});
    if(mode==='contend'&&t.playoffEliminated!==true&&t.outOfRace!==true)out.push({title:'Review win-now upgrades',detail:'Prioritize usable lineup gains without assuming a manager will sell.'});
    const best=(partners||[]).find(p=>p.fit>0&&String(p.rosterId)!==String(t.rosterId));
    if(best)out.push({title:'Explore '+best.teamName,detail:'Roster fit signal; no offer or acceptance is confirmed.'});
    return out.slice(0,4);
  }
  // Descriptive league summary: every leader is computed from the same evidence
  // rows and can be expanded to its supporting numbers. No new grades.
  function leagueSummary(evidence,teams,opts={}){
    const rows=Array.isArray(evidence)?evidence:[], list=Array.isArray(teams)?teams:[];
    const teamName = id => list.find(t=>String(t.rosterId)===String(id))?.teamName || ('Roster '+id);
    const withTotal = rows.map(r=>({...r,totalRoster:finite(r.playerValue)&&finite(r.pickValue)?r.playerValue+r.pickValue:null}));
    // Complete pricing only in league-wide value leaders, balance and age
    // comparisons. Partially priced rosters remain visible in teamRows with
    // pricingComplete=false, but cannot rank against fully priced teams.
    const completeRows = withTotal.filter(r=>finite(r.playerValue)&&finite(r.pickValue)&&r.pricingComplete!==false);
    const top = (key,source=rows) => source.filter(r=>finite(r[key])).slice().sort((a,b)=>b[key]-a[key])[0] || null;
    const leader = (key,source=rows) => { const r=top(key,source); return r ? {rosterId:r.rosterId,teamName:teamName(r.rosterId),value:r[key]} : null; };
    const topRoster = top('totalRoster',completeRows);
    const leaderList = (key,source=completeRows,limit=3) => source.filter(r=>finite(r[key])).slice().sort((a,b)=>b[key]-a[key]).slice(0,limit).map(r=>({rosterId:r.rosterId,teamName:teamName(r.rosterId),value:r[key]}));
    const insight = (key,label,format,source,limit=3,note='') => {
      const listRows=leaderList(key,source,limit);
      return listRows.length ? {key,label,format,rows:listRows,note} : null;
    };
    const pricedRows = completeRows;
    const lineupRows = rows.filter(r=>finite(r.lineup));
    const sumOf = (source,key) => source.reduce((n,r)=>n+(finite(r[key])?r[key]:0),0);
    const hhi = (source,key) => {
      const vals=source.map(r=>r[key]).filter(v=>finite(v)&&v>0);
      const total=vals.reduce((a,b)=>a+b,0);
      return vals.length && total>0 ? vals.reduce((n,v)=>n+(v/total)**2,0) : null;
    };
    const lineupVals=lineupRows.map(r=>r.lineup), totalVals=pricedRows.map(r=>r.totalRoster), pickVals=pricedRows.map(r=>r.pickValue), playerVals=pricedRows.map(r=>r.playerValue);
    const balance = {
      pricedTeams: pricedRows.length, lineupTeams: lineupRows.length,
      lineupSpreadPct: lineupVals.length>1 && Math.min(...lineupVals)>0 ? 100*(Math.max(...lineupVals)-Math.min(...lineupVals))/Math.min(...lineupVals) : null,
      lineupHhi: hhi(lineupRows,'lineup'), totalRosterHhi: hhi(pricedRows,'totalRoster'),
      playerValueHhi: hhi(pricedRows,'playerValue'), pickValueHhi: hhi(pricedRows,'pickValue'),
      topRosterSharePct: totalVals.length && sumOf(pricedRows,'totalRoster')>0 ? 100*Math.max(...totalVals)/sumOf(pricedRows,'totalRoster') : null,
      note: 'HHI is the sum of squared team shares (1 = one team holds all modeled value, lower = more even). Values are market estimates, not wins or grades.'
    };
    const insights = [
      insight('lineup','Strongest projected starting lineups','ppg',rows,3,'Existing projected legal lineup points per week; missing projections are excluded.'),
      insight('totalRoster','Strongest total priced rosters','money',completeRows,3,'Priced player value plus priced pick value; only rosters with complete pricing are ranked, and unpriced assets are excluded from both team totals.'),
      insight('pickValue','Draft capital accumulation','money',completeRows,3,'Modeled pick value only; only rosters with complete player and pick pricing are ranked. Pick market prices are separate from realized rookie outcomes.'),
      insight('age','Oldest value-weighted rosters','age',completeRows,3,'Priced players with known age across completely priced rosters; lower values are younger. Younger is not automatically better for every plan.'),
      insight('benchSharePct','Bench value share','pct',completeRows,3,'Bench share is computed from the current team lineup in the Teams contract when supplied.')
    ].filter(Boolean);
    return {teamCount:rows.length, pricedTeamCount:completeRows.length,
      leaders:{lineup:leader('lineup'),roster:topRoster?{rosterId:topRoster.rosterId,teamName:teamName(topRoster.rosterId),value:topRoster.totalRoster}:null,draftCapital:leader('pickValue',completeRows),age:leader('age',completeRows)},
      balance, insights, teamRows: rows.map(r=>({rosterId:r.rosterId,teamName:teamName(r.rosterId),lineup:r.lineup,playerValue:r.playerValue,pickValue:r.pickValue,totalRoster:finite(r.playerValue)&&finite(r.pickValue)?r.playerValue+r.pickValue:null,age:r.age,pricingComplete:r.pricingComplete!==false})),
      note:'Descriptive leaders from completely priced roster evidence; incomplete or missing prices are disclosed and never ranked as zero.'};
  }
  const escHtml = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtVal = (v,format) => {
    if(!Number.isFinite(v)) return '—';
    if(format==='money') return Math.round(v).toLocaleString('en-US');
    if(format==='age') return v.toFixed(1);
    if(format==='pct') return v.toFixed(1)+'%';
    return v.toFixed(1);
  };
  function renderLeagueSummaryHtml(summary,opts={}){
    if(!summary) return '';
    const href = opts.analyzerHref || 'team-analyzer.html';
    const lead = (label,l,format) => l ? '<div class="dash-stat" data-league-leader="'+escHtml(l.rosterId)+'"><div class="text-[12px] text-zinc-400">'+escHtml(label)+'</div><div class="text-[15px] font-semibold mt-1">'+escHtml(l.teamName)+'</div><div class="text-[12px] text-zinc-400">'+escHtml(fmtVal(l.value,format))+'</div></div>' : '';
    const cards = lead('Highest projected lineup',summary.leaders?.lineup,'ppg') +
      lead('Strongest total roster',summary.leaders?.roster,'money') +
      lead('Most modeled draft capital',summary.leaders?.draftCapital,'money') +
      lead('Oldest value-weighted roster',summary.leaders?.age,'age');
    const insightHtml = (summary.insights||[]).map(ins =>
      '<details class="rounded-lg border border-white/10 p-2 text-[12px]" data-league-insight="'+escHtml(ins.key)+'"><summary class="cursor-pointer text-zinc-200">'+escHtml(ins.label)+'</summary>' +
      '<div class="mt-1.5 space-y-1">'+ins.rows.map((r,i)=>'<div class="flex justify-between gap-2 border-t border-white/5 pt-1 first:border-t-0 first:pt-0"><span>'+escHtml((i+1)+'. '+r.teamName)+'</span><span class="mono text-zinc-100">'+escHtml(fmtVal(r.value,ins.format))+'</span></div>').join('')+'</div>' +
      (ins.note?'<p class="text-[11px] text-zinc-500 mt-1.5">'+escHtml(ins.note)+'</p>':'')+'</details>'
    ).join('');
    const b=summary.balance;
    const balanceHtml = b && (b.pricedTeams>0 || b.lineupTeams>0) ?
      '<details class="rounded-lg border border-white/10 p-2 text-[12px]" data-league-insight="balance"><summary class="cursor-pointer text-zinc-200">Competitive balance evidence</summary>' +
      '<div class="mt-1.5 space-y-1 text-zinc-300">' +
      (b.lineupSpreadPct!=null?'<div>Lineup range: <span class="mono">'+escHtml(b.lineupSpreadPct.toFixed(1)+'%')+'</span> from lowest to highest projected lineup ('+b.lineupTeams+' teams with complete lineup evidence).</div>':'') +
      (b.totalRosterHhi!=null?'<div>Roster value HHI: <span class="mono">'+escHtml(b.totalRosterHhi.toFixed(3))+'</span> · top team share <span class="mono">'+escHtml(b.topRosterSharePct==null?'—':b.topRosterSharePct.toFixed(1)+'%')+'</span> ('+b.pricedTeams+' complete priced teams).</div>':'') +
      (b.pickValueHhi!=null?'<div>Pick value HHI: <span class="mono">'+escHtml(b.pickValueHhi.toFixed(3))+'</span> · player value HHI: <span class="mono">'+escHtml(b.playerValueHhi==null?'—':b.playerValueHhi.toFixed(3))+'</span>.</div>':'') +
      '</div><p class="text-[11px] text-zinc-500 mt-1.5">'+escHtml(b.note)+'</p></details>' : '';
    return '<header class="v2-panel-heading"><div><h2>League construction</h2><p>'+escHtml(summary.note)+'</p></div><a href="'+escHtml(href)+'">Team Analyzer ↗</a></header>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">'+cards+'</div>' +
      '<details class="mt-2 rounded-lg border border-white/10 p-2 text-[12px]" data-league-evidence="1"><summary class="cursor-pointer text-zinc-200">Supporting league evidence · '+escHtml(String(summary.teamCount||0))+' teams</summary>' +
      (insightHtml?'<div class="grid sm:grid-cols-2 gap-2 mt-2">'+insightHtml+'</div>':'') + balanceHtml +
      '<p class="text-[11px] text-zinc-500 mt-2">Expand a row for its leaders. Missing prices and incomplete lineups are excluded, never treated as zero. Recent-trade beneficiaries and live market trends are reported in Managers and Trade Grades, not inferred from roster snapshots.</p></details>';
  }
  return {profileLeague,liveEvidence,managerEvidence,evidenceLines,rosterActions,leagueSummary,renderLeagueSummaryHtml};
});
