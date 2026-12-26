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
  const nonNeg = v => Contracts.nonNegativeNumber(v);
  const positive = v => Contracts.positiveNumber(v);
  const medianOf = xs => {
    const s = xs.slice().sort((a, b) => a - b);
    if (!s.length) return null;
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
  };
  const hhiValues = xs => {
    const vals = xs.filter(v => finite(v));
    const total = vals.reduce((a, b) => a + b, 0);
    return vals.length && total > 0 ? vals.reduce((n, v) => n + (v / total) ** 2, 0) : null;
  };
  // Current future-pick ownership snapshot. Missing pick prices are never zero:
  // value totals, value HHI and flows require complete pricing for the included
  // subset; pick counts remain available when inventory is known.
  function draftCapitalFlows(teams) {
    if (!Array.isArray(teams)) throw Error('Teams array required');
    const ids = [], idSet = new Set();
    for (const t of teams) {
      if (t?.rosterId == null) throw Error('Unique roster IDs required');
      const id = String(t.rosterId);
      if (idSet.has(id)) throw Error('Unique roster IDs required');
      idSet.add(id); ids.push(id);
    }
    const rights = new Map();
    let invalid = 0, missingInventoryTeams = 0;
    for (const t of teams) {
      const holder = String(t.rosterId);
      if (!Array.isArray(t.picks)) { missingInventoryTeams++; continue; }
      for (const p of t.picks) {
        const season = Contracts.seasonOrNull(p?.season), round = Contracts.positiveInteger(p?.round);
        const original = p?.original != null ? String(p.original) : null;
        if (season == null || round == null || !original || !idSet.has(original)) { invalid++; continue; }
        const key = [season, round, original].join('|');
        const value = nonNeg(p?.value);
        const existing = rights.get(key);
        if (!existing) rights.set(key, { key, season, round, original, holder, value, conflict: false });
        else if (existing.holder !== holder || existing.value !== value) existing.conflict = true;
      }
    }
    const allInventoryKnown = missingInventoryTeams === 0;
    const clean = [...rights.values()].filter(r => !r.conflict);
    const unresolved = invalid + [...rights.values()].filter(r => r.conflict).length;
    const sumVals = list => list.every(r => r.value != null) ? list.reduce((n, r) => n + r.value, 0) : null;
    const teamRows = ids.map(id => {
      const t = teams.find(x => String(x.rosterId) === id);
      const known = Array.isArray(t.picks);
      const held = clean.filter(r => r.holder === id);
      const originalRights = clean.filter(r => r.original === id);
      const acquired = held.filter(r => r.original !== id);
      const sent = originalRights.filter(r => r.holder !== id);
      const heldValue = known ? sumVals(held) : null;
      const originalValue = allInventoryKnown ? sumVals(originalRights) : null;
      const acquiredListValue = sumVals(acquired);
      const sentValue = allInventoryKnown ? sumVals(sent) : null;
      return {
        rosterId: id, teamName: t?.teamName || 'Roster ' + id, inventoryKnown: known,
        heldPicks: known ? held.length : null, firstsHeld: known ? held.filter(r => r.round === 1).length : null,
        heldPickValue: heldValue, unpricedHeldPicks: known ? held.filter(r => r.value == null).length : null,
        originalRights: allInventoryKnown ? originalRights.length : known ? originalRights.length : null,
        originalFirsts: allInventoryKnown ? originalRights.filter(r => r.round === 1).length : null,
        acquiredPicks: known ? acquired.length : null, sentPicks: allInventoryKnown ? sent.length : null,
        acquiredPickValue: acquiredListValue, sentPickValue: sentValue,
        netPicksVsOriginal: allInventoryKnown && known ? held.length - originalRights.length : null,
        netPickValueVsOriginal: heldValue != null && originalValue != null ? heldValue - originalValue : null,
        acquiredFrom: known ? [...new Set(acquired.map(r => r.original))] : null
      };
    });
    const flows = clean.filter(r => r.original !== r.holder).map(r => ({ key: r.key, season: r.season, round: r.round, from: r.original, to: r.holder, value: r.value })).sort((a, b) => a.season - b.season || a.round - b.round || a.from.localeCompare(b.from));
    const pricedTeams = teamRows.filter(r => r.inventoryKnown && r.heldPickValue != null);
    const countHhi = hhiValues(teamRows.filter(r => r.heldPicks != null).map(r => r.heldPicks));
    const firstHhi = hhiValues(teamRows.filter(r => r.firstsHeld != null).map(r => r.firstsHeld));
    const valueHhi = hhiValues(pricedTeams.map(r => r.heldPickValue));
    const totalPriced = pricedTeams.reduce((n, r) => n + r.heldPickValue, 0);
    const top = pricedTeams.slice().sort((a, b) => b.heldPickValue - a.heldPickValue)[0] || null;
    const seasonMap = new Map();
    for (const r of clean) {
      if (!seasonMap.has(r.season)) seasonMap.set(r.season, { season: r.season, rights: 0, firsts: 0, moved: 0, pricedRights: 0, pricedValue: 0, unpriced: 0 });
      const row = seasonMap.get(r.season); row.rights++; if (r.round === 1) row.firsts++; if (r.original !== r.holder) row.moved++;
      if (r.value == null) row.unpriced++; else { row.pricedRights++; row.pricedValue += r.value; }
    }
    const bySeason = [...seasonMap.values()].sort((a, b) => a.season - b.season).map(s => ({ ...s, pricedValue: s.unpriced ? null : s.pricedValue, pricedTeamComplete: s.unpriced === 0 }));
    const flowPriced = flows.every(f => f.value != null);
    return {
      modelVersion: 1,
      teams: teamRows,
      flows,
      league: {
        teamCount: teamRows.length, inventoryKnownTeams: teamRows.filter(r => r.inventoryKnown).length,
        missingInventoryTeams, allInventoryKnown, rights: clean.length, unresolved,
        movedRights: flows.length, unpricedRights: clean.filter(r => r.value == null).length,
        pricedTeams: pricedTeams.length, totalPricedPickValue: pricedTeams.length ? totalPriced : null,
        pickCountHhi: countHhi, firstRoundCountHhi: firstHhi, pickValueHhi: valueHhi,
        topHolder: top ? { rosterId: top.rosterId, value: top.heldPickValue, sharePct: totalPriced > 0 ? 100 * top.heldPickValue / totalPriced : null } : null,
        movedValue: flowPriced && flows.length ? flows.reduce((n, f) => n + f.value, 0) : null,
        movedValueUnpriced: flows.filter(f => f.value == null).length,
        bySeason
      },
      limitations: [
        'Current future tradable pick ownership only; this is not cumulative historical capital movement.',
        'Counts require known pick inventory. Value totals, value HHI and moved value require complete pricing in the included subset; unpriced picks are never zero.',
        'Conflicting or malformed pick records are excluded and counted as unresolved.'
      ]
    };
  }
  // League roster supply by base starting slot. Flex/superflex slots are disclosed
  // but never allocated to a position; bodies per slot are not a quality measure.
  function rosterPositionSupply(teams, rosterPositions) {
    if (!Array.isArray(teams)) throw Error('Teams array required');
    const basePositions = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
    const demand = Object.fromEntries(basePositions.map(p => [p, 0]));
    const flexSlots = [], inactive = new Set(['BN', 'IR', 'TAXI']);
    for (const raw of Array.isArray(rosterPositions) ? rosterPositions : []) {
      const u = String(raw || '').toUpperCase();
      if (!u || inactive.has(u)) continue;
      if (Object.hasOwn(demand, u)) demand[u]++;
      else if (u.includes('FLEX') || u.includes('SUPER')) flexSlots.push(String(raw));
    }
    const totals = Object.fromEntries(basePositions.map(p => [p, { rosterCount: 0, teamsWith: 0, pricedCount: 0, pricedValue: 0 }]));
    let rosterPlayers = 0, pricedPlayers = 0, unpricedPlayers = 0, unknownPositionPlayers = 0, teamsWithRoster = 0;
    const rows = teams.map(t => {
      const known = Array.isArray(t?.plist);
      const counts = Object.fromEntries(basePositions.map(p => [p, known ? 0 : null]));
      const values = Object.fromEntries(basePositions.map(p => [p, known ? 0 : null]));
      let pricedInTeam = 0, pricedValueTeam = 0, total = 0, unknownPos = 0;
      if (known) {
        teamsWithRoster++;
        for (const p of t.plist) {
          if (!p) continue;
          total++; rosterPlayers++;
          const pos = String(p.pos || '').toUpperCase();
          if (!Object.hasOwn(counts, pos)) { unknownPositionPlayers++; unknownPos++; continue; }
          counts[pos]++; totals[pos].rosterCount++; if (counts[pos] === 1) totals[pos].teamsWith++;
          const v = positive(p.value);
          if (v != null) {
            pricedInTeam++; pricedPlayers++; pricedValueTeam += v; values[pos] += v; totals[pos].pricedCount++; totals[pos].pricedValue += v;
          } else unpricedPlayers++;
        }
      }
      return {
        rosterId: t?.rosterId ?? null, rosterKnown: known, rosterPlayers: known ? total : null, pricedPlayers: known ? pricedInTeam : null,
        unknownPositionPlayers: known ? unknownPos : null, counts,
        valueSharesPct: Object.fromEntries(basePositions.map(p => [p, known && pricedValueTeam > 0 ? 100 * values[p] / pricedValueTeam : null]))
      };
    });
    const totalBasePricedValue = Object.values(totals).reduce((n, t) => n + t.pricedValue, 0);
    return {
      modelVersion: 1, basePositions, demand, flexSlots, flexSlotCount: flexSlots.length,
      teamsWithRoster, rosterPlayers, pricedPlayers, unpricedPlayers, unknownPositionPlayers,
      positions: basePositions.map(pos => {
        const t = totals[pos];
        const counts = rows.filter(r => r.rosterKnown).map(r => r.counts[pos]);
        return {
          pos, demand: demand[pos], rosteredCount: t.rosterCount, teamsWith: t.teamsWith,
          pricedCount: t.pricedCount, pricedValue: t.pricedCount ? t.pricedValue : null,
          pricedValueSharePct: totalBasePricedValue > 0 && t.pricedCount ? 100 * t.pricedValue / totalBasePricedValue : null,
          bodiesPerBaseStarterSlot: demand[pos] > 0 ? t.rosterCount / demand[pos] : null,
          minPerTeam: counts.length ? Math.min(...counts) : null, maxPerTeam: counts.length ? Math.max(...counts) : null,
          medianPerTeam: medianOf(counts)
        };
      }),
      teams: rows,
      limitations: [
        'Rostered players per base starting slot, not player quality or replacement production.',
        'Flex and superflex slots are counted separately and never assigned to a position. Inactive BN/IR/TAXI slots are excluded.',
        'Player values are priced-subset estimates; unpriced players are disclosed and excluded, never zero. Unknown positions are counted separately.'
      ]
    };
  }
  function draftSelectionAnalysis(rows, opts = {}) {
    const list = Array.isArray(rows) ? rows.filter(Boolean) : [];
    const kindOf = r => ['startup', 'rookie'].includes(String(r.draftKind || '').toLowerCase()) ? String(r.draftKind).toLowerCase() : 'unspecified';
    const production = rs => {
      const covered = rs.filter(r => Number.isFinite(r.coveredWeeks) && r.coveredWeeks >= 0);
      const startRows = rs.filter(r => Number.isFinite(r.starts) && r.starts >= 0);
      const paired = covered.filter(r => Number.isFinite(r.starts) && r.starts >= 0 && r.starts <= r.coveredWeeks);
      const coveredWeeks = covered.reduce((n, r) => n + r.coveredWeeks, 0);
      const pairedWeeks = paired.reduce((n, r) => n + r.coveredWeeks, 0);
      const starts = startRows.reduce((n, r) => n + r.starts, 0);
      const pairedStarts = paired.reduce((n, r) => n + r.starts, 0);
      const scored = rs.filter(r => Number.isFinite(r.starterPoints) && r.pointsComplete !== false);
      const scoredStartRows = scored.filter(r => Number.isFinite(r.starts) && r.starts > 0);
      const scoredStarts = scoredStartRows.reduce((n, r) => n + r.starts, 0);
      return {
        selections: rs.length, coveredRows: covered.length, startRows: startRows.length,
        coveredWeeks: covered.length ? coveredWeeks : null, starts: startRows.length ? starts : null,
        pairedRows: paired.length, pairedWeeks: paired.length ? pairedWeeks : null, pairedStarts: paired.length ? pairedStarts : null,
        starterRatePct: covered.length && paired.length === covered.length && pairedWeeks > 0 ? 100 * pairedStarts / pairedWeeks : null,
        scoredRows: scored.length, pointsPerStart: scoredStartRows.length && scoredStarts > 0 ? scoredStartRows.reduce((n, r) => n + r.starterPoints, 0) / scoredStarts : null,
        rowsMissingCoverage: rs.length - covered.length, rowsMissingStarts: rs.length - startRows.length, rowsMissingPoints: rs.length - scored.length
      };
    };
    const market = rs => {
      const priced = rs.filter(r => nonNeg(r.selectionValue) != null && nonNeg(r.selectionValue) > 0 && nonNeg(r.currentValue) != null && r.sameAsset !== false && r.currentValueObserved !== false);
      const selectionSum = priced.reduce((n, r) => n + nonNeg(r.selectionValue), 0);
      const currentSum = priced.reduce((n, r) => n + nonNeg(r.currentValue), 0);
      const changes = priced.map(r => nonNeg(r.currentValue) - nonNeg(r.selectionValue));
      return {
        pricedSelections: priced.length, selectionValue: priced.length ? selectionSum : null, currentValue: priced.length ? currentSum : null,
        change: priced.length ? currentSum - selectionSum : null, returnPct: selectionSum > 0 ? 100 * (currentSum - selectionSum) / selectionSum : null,
        positive: changes.filter(v => v > 1e-9).length, negative: changes.filter(v => v < -1e-9).length, unchanged: changes.filter(v => Math.abs(v) <= 1e-9).length,
        rowsMissingSelectionValue: rs.filter(r => nonNeg(r.selectionValue) == null || nonNeg(r.selectionValue) <= 0).length,
        rowsMissingCurrentValue: rs.filter(r => nonNeg(r.currentValue) == null || r.sameAsset === false || r.currentValueObserved === false).length,
        note: 'Paired selection-day and current value only; no annualization and no hindsight projection.'
      };
    };
    const provenanceOf = rs => {
      const classification = r => {
        if (Object.hasOwn(r, 'pickProvenance')) return ['own', 'acquired'].includes(r.pickProvenance) ? r.pickProvenance : null;
        return r.originalRosterId != null && r.selectingRosterId != null ? (String(r.originalRosterId) === String(r.selectingRosterId) ? 'own' : 'acquired') : null;
      };
      const own = rs.filter(r => classification(r) === 'own');
      const acquired = rs.filter(r => classification(r) === 'acquired');
      const known = [...own, ...acquired];
      return { knownProvenance: known.length, unknownProvenance: rs.length - known.length,
        own: { selections: own.length, production: production(own), market: market(own) },
        acquired: { selections: acquired.length, production: production(acquired), market: market(acquired),
          retained: acquired.filter(r => r.currentOnRoster === true).length, departed: acquired.filter(r => r.currentOnRoster === false).length,
          retentionUnknown: acquired.filter(r => r.currentOnRoster !== true && r.currentOnRoster !== false).length } };
    };
    const pairedMarketProduction = list.filter(r => {
      const cv = nonNeg(r.currentValue), covered = r.coveredWeeks, starts = r.starts;
      return cv != null && r.sameAsset !== false && r.currentValueObserved !== false && Number.isFinite(covered) && covered > 0 && Number.isFinite(starts) && starts >= 0 && starts <= covered;
    }).map(r => ({ currentValue: nonNeg(r.currentValue), rate: r.starts / r.coveredWeeks }));
    let marketVsProduction = null;
    if (pairedMarketProduction.length >= 4) {
      const mv = medianOf(pairedMarketProduction.map(x => x.currentValue));
      const mr = medianOf(pairedMarketProduction.map(x => x.rate));
      marketVsProduction = {
        selections: pairedMarketProduction.length, marketMedian: mv, starterRateMedianPct: 100 * mr,
        highMarketLowStarter: pairedMarketProduction.filter(x => x.currentValue > mv && x.rate < mr).length,
        highMarketHighStarter: pairedMarketProduction.filter(x => x.currentValue > mv && x.rate >= mr).length,
        lowMarketHighStarter: pairedMarketProduction.filter(x => x.currentValue <= mv && x.rate >= mr).length,
        lowMarketLowStarter: pairedMarketProduction.filter(x => x.currentValue <= mv && x.rate < mr).length,
        basis: 'Within-cohort median split; relative descriptive split, not an absolute starter threshold or prediction.'
      };
    } else marketVsProduction = { status: 'insufficient', reason: 'Needs at least four selections with both observed current value and covered-week starter evidence.' };
    const selfKeys = new Set(list.map(r => r.assetId != null ? String(r.assetId) : r.playerId != null ? 'player:' + String(r.playerId) : null).filter(Boolean));
    const desc = new Map();
    let rowsWithDescendants = 0, selfDescendantRefs = 0, descendantValueConflicts = 0;
    for (const r of list) {
      if (!Array.isArray(r.descendants)) continue;
      rowsWithDescendants++;
      const seenInSelection = new Set();
      for (const d of r.descendants) {
        const key = d?.key != null ? String(d.key) : d?.asset != null ? String(d.asset) : null;
        if (!key) continue;
        if (selfKeys.has(key)) selfDescendantRefs++;
        const value = nonNeg(d.value);
        if (!desc.has(key)) desc.set(key, { key, value, selections: 0, values: new Set() });
        const e = desc.get(key);
        if (!seenInSelection.has(key)) { e.selections++; seenInSelection.add(key); }
        if (value != null) { e.values.add(value); if (e.values.size > 1) descendantValueConflicts++; }
        if (value != null && e.value == null) e.value = value;
        if (e.values.size > 1) e.value = null;
      }
    }
    const descendantRows = [...desc.values()];
    const descUnpriced = descendantRows.filter(d => d.value == null);
    const descendants = {
      status: !descendantRows.length ? 'unavailable' : descUnpriced.length ? 'partial' : 'complete',
      rowsWithDescendants, uniqueDescendants: descendantRows.length,
      sharedDescendants: descendantRows.filter(d => d.selections > 1).length,
      sharedKeys: descendantRows.filter(d => d.selections > 1).map(d => d.key).sort(),
      uniqueDescendantValue: descendantRows.length && !descUnpriced.length ? descendantRows.reduce((n, d) => n + d.value, 0) : null,
      unpricedOrConflicting: descUnpriced.length, valueConflicts: descendantValueConflicts,
      overlapsSelectionAssetRefs: selfDescendantRefs,
      note: 'Unique descendant keys are deduplicated across selections; value is not added to currentValue because selections may share or overlap descendants.'
    };
    const overallProv = provenanceOf(list);
    const unsupported = [];
    if (overallProv.unknownProvenance > 0) unsupported.push('Acquired-pick utilization limited: original vs selecting roster provenance missing on ' + overallProv.unknownProvenance + ' of ' + list.length + ' selection(s).');
    if (overallProv.acquired.selections === 0 && overallProv.knownProvenance > 0) unsupported.push('No selection with original vs acquired rights differs in this evidence; acquired-pick utilization not established.');
    const missingMarket = list.filter(r => nonNeg(r.selectionValue) == null || nonNeg(r.currentValue) == null || r.sameAsset === false || r.currentValueObserved === false).length;
    if (missingMarket > 0) unsupported.push('Selection-day or current market value missing/unpaired on ' + missingMarket + ' selection(s).');
    if (!descendantRows.length) unsupported.push('Current selection descendants were not supplied; descendant union and shared paths are unavailable.');
    unsupported.push('Historical pick trade-away ledger and cumulative capital movement are not inferred from selection rows.');
    const kinds = { startup: [], rookie: [], unspecified: [] };
    for (const r of list) kinds[kindOf(r)].push(r);
    return {
      modelVersion: 1, selections: list.length,
      byDraftKind: Object.fromEntries(['startup', 'rookie', 'unspecified'].map(k => [k, { selections: kinds[k].length, production: production(kinds[k]), market: market(kinds[k]), provenance: provenanceOf(kinds[k]) }])),
      production: production(list), market: market(list), provenance: overallProv,
      descendants, marketVsProduction, unsupported,
      limitations: [
        'Only supplied observed fields are used; missing evidence stays null, never zero.',
        'Starter rate uses verified starts divided by covered player-weeks. Points per start covers only rows with scored starts; coverage gaps are disclosed.',
        'Same-cohort medians and value changes are descriptive; no future projection, causality or championship inference is produced.'
      ]
    };
  }

  /* Historical scope is the loaded lifecycle, not the current draft inventory.
     Observations count only matched recorded outgoing and incoming pick spells.
     An earlier missing origin does not erase a later recorded transfer. */
  function historicalPickTransfers(model) {
    if (!model || !Array.isArray(model.events) || !model.assets) return null;
    const rows = [], rejected = [], seen = new Set();
    for (const ev of model.events) {
      if (ev.kind !== 'transaction' || ev.eventType !== 'trade') continue;
      if (!ev.applied) {
        if ((ev.tx?.draftPicks?.length || ev.txSummary?.draftPicksCount || 0) > 0) rejected.push({eventId:ev.id,reason:'transaction-not-applied'});
        continue;
      }
      const picks = ev.tx?.draftPicks;
      if (!Array.isArray(picks)) {
        if (ev.txSummary?.draftPicksCount > 0) rejected.push({ eventId: ev.id, reason: 'missing-pick-rows' });
        continue;
      }
      for (const pk of picks) {
        const key = pk.key, parsed = Contracts.parsePickKey(key);
        const from = pk.previousOwnerHandle == null ? null : String(pk.previousOwnerHandle);
        const to = pk.ownerHandle == null ? null : String(pk.ownerHandle);
        const id = JSON.stringify([ev.id, key]);
        if (seen.has(id)) continue;
        seen.add(id);
        const duplicates = picks.filter(p => p.key === key);
        const consistent = duplicates.every(p => String(p.previousOwnerHandle) === from && String(p.ownerHandle) === to);
        const periods = model.assets[key]?.ownershipPeriods || [];
        const outgoing = periods.filter(p => p.dispositionEventId === ev.id && p.dispositionType === 'trade' && String(p.owner) === from && String(p.dispositionToHandle) === to && !p.closureInferred);
        const incoming = periods.filter(p => p.acquisitionEventId === ev.id && p.acquisitionType === 'trade' && String(p.owner) === to && !p.provenanceIncomplete);
        if (!parsed || !from || !to || from === to || !consistent || ev.tx?.uncertain || ev.txSummary?.uncertain || !Contracts.timestampOrNull(ev.at) || outgoing.length !== 1 || incoming.length !== 1) {
          rejected.push({ eventId: ev.id, key, reason: 'unverified-transfer' });
          continue;
        }
        rows.push({ eventId: ev.id, at: ev.at, tradeSeason: Contracts.seasonOrNull(ev.season), key, season: parsed.season, round: parsed.round, from, to });
      }
    }
    rows.sort((a,b) => a.at-b.at || a.eventId.localeCompare(b.eventId) || a.key.localeCompare(b.key));
    const tally = rs => {
      const m = new Map();
      for (const r of rs) for (const [id, dir] of [[r.from,'out'],[r.to,'in']]) {
        if (!m.has(id)) m.set(id,{ rosterId:id, in:0, out:0, firstsIn:0, firstsOut:0 });
        const x=m.get(id); x[dir]++; if(r.round===1)x[dir==='in'?'firstsIn':'firstsOut']++;
      }
      return [...m.values()].sort((a,b)=>a.rosterId.localeCompare(b.rosterId)).map(x=>({...x,net:x.in-x.out}));
    };
    return { status: rejected.length ? 'partial' : 'observed', rows, rejected, grossTransfers:rows.length,
      uniqueRights:new Set(rows.map(r=>r.key)).size, teams:tally(rows),
      byTradeSeason:[...new Set(rows.map(r=>r.tradeSeason))].sort((a,b)=>(a??Infinity)-(b??Infinity)).map(season=>({season,teams:tally(rows.filter(r=>r.tradeSeason===season))})),
      note:'Observed, matched transfers only; repeated sales count separately. Missing or inferred custody is not reconstructed from current ownership. No market value is inferred.' };
  }

  /* Traverse the canonical spell graph without the inspector's display-depth cap. */
  function selectionDescendantSpells(model, lifecycleApi, root) {
    if (!model.graph?.edgesByFrom) return null;
    const seen = new Set(), open = [], todo = [root];
    while (todo.length) {
      const id = todo.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      const sp = lifecycleApi.getSpellById(model,id);
      if (!sp) return null;
      const next = model.graph.edgesByFrom[id] || [];
      if (next.length) todo.push(...next);
      else if (sp.status === 'open') open.push(sp);
    }
    return open;
  }

  function lifecycleDraftSelections(model, lifecycleApi) {
    if (!model || !model.franchises || !lifecycleApi?.getSpellById) return null;
    const dated = q => q?.status === 'dated' && Number.isFinite(q.value) && q.value > 0 ? q.value : null;
    const rows = [], seen = new Set();
    for (const report of Object.values(model.franchises)) for (const r of report.draftCapital?.selectionRows || []) {
      if (!r.selectionKey || seen.has(r.selectionKey)) continue;
      seen.add(r.selectionKey);
      const sp = r.playerSpellId ? lifecycleApi.getSpellById(model,r.playerSpellId) : null;
      const a = r.currentAsset ? model.assets?.[r.currentAsset] : null;
      const current = a?.currentSpellId ? lifecycleApi.getSpellById(model,a.currentSpellId) : null;
      const linked = !!sp && sp.acquisitionEventId === r.draftEventId && String(sp.owner) === String(r.selectingHandle) && !sp.provenanceIncomplete && !sp.originUnobserved;
      const p = linked ? sp.production : null;
      const pick = r.pickKey ? model.assets?.[r.pickKey] : null;
      const conversion = (pick?.ownershipPeriods || []).filter(x=>x.dispositionEventId === r.draftEventId && String(x.owner) === String(r.selectingHandle) && !x.closureInferred && !x.provenanceIncomplete);
      let pickProvenance = null;
      if (r.draftKind === 'rookie' && conversion.length === 1) {
        if (r.usedAcquiredPick && conversion[0].acquisitionType === 'trade') pickProvenance='acquired';
        else if (conversion[0].acquisitionType === 'original-own-pick' && String(r.originalHandle)===String(r.selectingHandle)) pickProvenance='own';
      }
      const descendants = linked ? selectionDescendantSpells(model,lifecycleApi,sp.spellId) : null;
      rows.push({ selectionKey:r.selectionKey, season:r.season, draftKind:r.draftKind, round:r.round, slot:r.slot, playerId:r.playerId,
        assetId:r.currentAsset, selectingRosterId:r.selectingHandle, originalRosterId:r.originalHandle, pickProvenance,
        coveredWeeks:p?.covered??null, starts:p?.starts??null, starterPoints:p?.points??null, pointsComplete:p?.pointWeeks === p?.starts && p?.starts != null,
        selectionValue:linked && !r.approximateTiming ? dated(sp.acquisitionMarketValue) : null,
        currentValue:current?.snapshotVerified === true && !current.custodyMismatch && !current.custodyUnverifiedAtCutoff ? dated(current.currentMarketValue) : null,
        currentOnRoster:current?.snapshotVerified === true && !current.custodyMismatch && !current.custodyUnverifiedAtCutoff ? String(current.owner)===String(r.selectingHandle) : null,
        descendants:descendants ? descendants.map(x=>({key:x.assetKey,value:x.snapshotVerified===true&&!x.custodyMismatch&&!x.custodyUnverifiedAtCutoff?dated(x.currentMarketValue):null})) : null });
    }
    return rows;
  }
  return {profileLeague,liveEvidence,managerEvidence,evidenceLines,rosterActions,leagueSummary,renderLeagueSummaryHtml,draftCapitalFlows,rosterPositionSupply,draftSelectionAnalysis,historicalPickTransfers,lifecycleDraftSelections};
});
