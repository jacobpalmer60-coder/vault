// Local text export. No additional requests or saved league data.
function managerAudit(state, rosterId, outcomes, asOf = new Date()) {
  const key = String(rosterId);
  const regular = state.managerPortfolio?.get(key);
  const playoffs = state.managerPlayoffPortfolio?.get(key);
  const team = state.teams.find(t => String(t.rosterId) === key);
  const name = team?.teamName;
  const history = outcomes.managerHistory(state.allGraded, state.tradeActivity, key, regular, playoffs);
  const num = n => Number.isFinite(n) ? n.toFixed(2) : '—';
  const date = t => t > 0 && Number.isFinite(t) ? new Date(t).toISOString().slice(0,16) : '—';
  const lines = [`Vault | ${name} | roster ${key} | generated ${asOf.toISOString()}`,
    'Franchise totals include earlier managers. Creator evidence does not establish the accepting manager or a continuous tenure.',
    'UTC dates. A dash means unavailable. Results cover loaded seasons and verified weeks only.',
    'Modeled reversals hold observed lineup inefficiency fixed. They do not establish causation.',
    'A tie counts as half a win. Joint results count each game once. Never sum individual reversals.',
    'Player and pick marks compare original assets, including those since moved. They are not realized profit.',
    'Prices are additive here. Manager comparison uses adjusted package values.',
    `Franchise trades: ${history.rows.length}`];
  for (const row of team?.ownershipHistory || []) {
    lines.push(row.year+' · season roster '+row.seasonKey+' · '+row.link+' · '+(row.primary?'primary listed':'no listed primary')+' · co-owners '+row.coOwners.length+' · dated roster actions '+row.actions.length);
  }
  for (const p of [regular,playoffs]) if(p?.skipped) lines.push('Skipped portfolio weeks: '+p.skipped);
  for (const gap of state.weekErrors || []) lines.push(`Missing transaction weeks ${gap.season}: ${gap.weeks.join(', ')}`);
  const marked = history.rows.filter(r=>Number.isFinite(r.result?.initial) && Number.isFinite(r.result?.current));
  if (marked.length) {
    const sum = field => num(marked.reduce((n,r)=>n+r.result[field],0));
    lines.push('Sum of individual price edges across '+marked.length+' trades: '+sum('initial')+' → '+sum('current')+'. Repeated assets can appear more than once.');
  }
  for (const season of history.seasons) {
    const s = season.summary;
    lines.push('',String(season.year), s ? `Covered record W-L-T: ${record(s.actual)} | modeled without covered trades: ${record(s.without)} | win change ${num(s.net)}` : 'No covered decisions');
    function record(r) { return [r.w,r.l,r.t].join('-'); }
    for (const [phase,p] of [['Regular',regular],['Playoffs',playoffs]]) {
      const weeks = (p?.weekly || []).filter(w => w.year === season.year).sort((a,b) => a.week-b.week);
      if (!weeks.length) continue;
      lines.push(phase+' | week | actual | without | points change | H2H change | median change | trades | allocation');
      for (const w of weeks) lines.push([phase,w.week,num(w.with.points),num(w.without.points),num(w.points),num(w.head),w.hasMedian?num(w.median):'—',w.trades ?? '—',w.method || '—'].join(' | '));
      lines.push('Total point change: '+num(weeks.reduce((n,w)=>n+w.points,0)));
    }
  }
  lines.push('', 'Connected trades by transaction ID. Mixed packages include outside assets. Do not assign all proceeds to one source.');
  for (const chain of history.chains) {
    lines.push(chain.edges.map(e=>e.from+' → '+e.to+(e.mixed?' (mixed)':'')).join(', ')+(chain.partial?' [partial]':''));
  }
  lines.push('', 'Trade ledger. Player timing shows % change over the prior 30 days, then 7/30/90 days after completion.',
    'Only available snapshots are used. Allocations are shares of joint results and can be fractional.');
  for (const {id,at,g,s,result,lineage} of history.rows) {
    lines.push('',date(at)+' | '+id);
    if (!result) { lines.push('Recorded without a two-sided grade'); continue; }
    const evidence=g.tx.attribution?.find(a=>String(a.handle)===key);
    if(evidence) lines.push('Season roster '+evidence.seasonKey+' | '+evidence.link+' | manager evidence: '+evidence.basis+(evidence.role?' ('+evidence.role+')':''));
    const other = s==='A'?'B':'A';
    lines.push('Partner: '+g['team'+other].teamName);
    for (const side of [s,other]) {
      const assets = g['to'+side].map((a,i)=>{
        const current = g['to'+side+'Today']?.[i];
        const same = current && (a.type==='player' ? a.id!=null && a.id===current.id : a.name===current.name);
        return a.name+' ('+num(g.valuedAt==='trade'&&a.value>0?a.value:null)+' → '+num(same&&current.value>0?current.value:null)+')';
      });
      lines.push((side===s?'Received: ':'Sent: ')+assets.join(', '));
      for (const x of g.marketTiming?.[side] || []) {
        lines.push('  '+(x.name || x.id || 'Player')+' %: '+[num(x.prior30),...x.horizons.map(h=>h.mature?num(h.change):'pending')].join(' / '));
      }
    }
    lines.push(`Market edge then ${num(result.initial)} | now ${num(result.current)} | change ${num(result.swing)}`);
    const grade = g.historicalStrategy?.[s];
    lines.push('Historical strategy: '+(grade ? grade.label+' ('+grade.decision+')' : g.historicalEvidence?.reason || 'unavailable'));
    for (const [phase,p] of [['Regular',regular],['Playoffs',playoffs]]) {
      const a = p?.byTrade?.[id];
      if (a?.weeks) lines.push(`${phase} allocation: ${a.weeks} weeks | points ${num(a.points)} | H2H ${num(a.head)} | median ${phase==='Regular'?num(a.median):'—'}`);
    }
    if (result.share.total===null) lines.push('No covered joint allocation');
    const c = lineage?.connection;
    if (c) lines.push('Verified retained assets'+(c.partial?' (partial)':'')+': '+((c.retained || []).filter(x=>x.held).map(x=>x.name).join(', ')||'—'));
  }
  const blocked = new Map(state.tradeActivity.filter(t=>t._ownerAttributionUncertain && t.roster_ids.some(r=>String(r)===key)).map(t=>[String(t.transaction_id),t]));
  for (const [id,t] of blocked) {
    lines.push('',date(t.created)+' | '+id+' | uncertain ownership, excluded from manager totals');
    const g = state.allGraded.find(x=>String(x.tx.transaction_id)===id);
    if (g) for (const side of ['A','B']) {
      lines.push('Roster '+g['team'+side].rosterId+' received '+g['to'+side].map(x=>x.name).join(', '));
      const m = g.marketReturn?.[side];
      if (m) lines.push('Original assets then '+num(m.then)+' | now '+num(m.now));
    }
  }
  return lines.join('\n');
}
if (typeof module !== 'undefined') module.exports = managerAudit;
