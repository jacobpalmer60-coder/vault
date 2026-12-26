// One side of one completed transaction. Keep the different measures separate.
// This also accepts offline replays. Never use future marks for an entry signal.
function strategicSide(g, side, odds) {
  if (!g || g.tx?._ownerAttributionUncertain || !['A','B'].includes(side)) return null;
  const other = side === 'A' ? 'B' : 'A';
  const priceReturn = m => m?.then > 0 && m?.now > 0 ? 100*(m.now/m.then-1) : null;
  const received = priceReturn(g.marketReturn?.[side]), sent = priceReturn(g.marketReturn?.[other]);
  const timing = [], players = [], sales = (g.marketSales?.[side] || []).map(x => ({...x}));
  for (const s of [side, other]) {
    const buy = s === side;
    const pickName = id => (g['to'+s] || []).find(a => a.type === 'pick' &&
      [a.season,a.round,Number(a.original)].join('-') === String(id))?.name;
    for (const [type, list] of [['player', g.marketTiming?.[s]], ['pick', g.pickTiming?.[s]]]) {
      for (const x of list || []) {
        const rank = x.range?.position;
        const known = x.base?.at <= g.created && Number.isFinite(rank) && x.range.high > x.range.low;
        const position = known ? rank : null;
        const signal = !known ? 'unavailable' : rank <= 25 ? 'lower quarter' : rank >= 75 ? 'upper quarter' : 'middle half';
        // Only pre-trade observations belong to the timing signal. Later horizon
        // values stay in the package timing detail, never in this entry signal.
        timing.push({buy, type, id:x.id,
          name:x.name || (type === 'pick' ? pickName(x.id) : null) || x.id || 'Asset',
          date:x.base?.date, position, signal});
      }
    }
    for (const p of g.strategicUsage?.[s] || []) {
      const u=p.usage, starts=u.filter(w=>w.started);
      const points = rows => rows.every(w=>Number.isFinite(w.points)) ? rows.reduce((n,w)=>n+w.points,0) : null;
      const f=p.follow||[],scored=f.filter(w=>Number.isFinite(w.points));
      players.push({...p,buy,followWeeks:f.length,followGames:f.filter(w=>w.played).length,
        followUnknown:f.filter(w=>w.played==null).length,followScored:scored.length,
        followPoints:scored.length?points(scored):null,covered:u.length,played:u.filter(w=>w.played).length,
        unknown:u.filter(w=>w.played==null).length,points:u.length?points(u):null,
        starts:starts.length,starterPoints:u.length?points(starts):null});
    }
  }
  const grade=g.historicalStrategy?.[side], mode=grade?.mode;
  const objective = mode==='contend' ? 'prioritize current starters and postseason odds' :
    mode==='rebuild' ? 'prioritize future production and draft capital' :
    mode==='flexible' ? 'compare both horizons independently' : 'unavailable';
  const picks = s => (g['to'+s]||[]).filter(a=>a.type==='pick').map(a=>a.season+' R'+a.round);
  return {received,sent,gap:received!=null&&sent!=null?received-sent:null,timing,players,sales,
    mode,objective,now:grade?.healthyDelta,future:grade?.provisional?.future,
    picksIn:picks(side),picksOut:picks(other),odds:odds?.[side]||null};
}

// Tenure summary for the text export. Season scope comes from ownershipHistory;
// actor verification additionally needs existing supported creator/manager evidence.
function auditTenureSummary(team, rosterId, history) {
  const own = (Array.isArray(team?.ownershipHistory) ? team.ownershipHistory : [])
    .map(r => ({ year: Number.isFinite(+r?.year) ? +r.year : null, primary: r?.primary != null && String(r.primary).trim() !== '' ? String(r.primary) : null }))
    .filter(r => r.year != null).sort((a, b) => b.year - a.year);
  const latest = own[0] || null, latestPrimary = latest?.primary ?? null;
  const conflict = latestPrimary && team?.ownerId != null && String(team.ownerId) !== latestPrimary;
  let tenure = null;
  if (latestPrimary && !conflict) {
    const seasons = []; let expected = latest.year, contiguous = true;
    for (const r of own) { if (r.primary !== latestPrimary) break; if (r.year !== expected) { contiguous = false; break; } seasons.push(r.year); expected--; }
    if (seasons.length) tenure = { primary: latestPrimary, seasons: seasons.slice().sort((a, b) => a - b), contiguous };
  }
  const rowYear = g => Number.isFinite(+g?.tx?.season) ? +g.tx.season : Number.isFinite(+g?.created) ? new Date(+g.created).getUTCFullYear() : null;
  let current = 0, verified = 0, prior = 0, unknown = 0;
  for (const row of history.rows) {
    const year = rowYear(row.g), o = own.find(r => r.year === year) || null;
    if (!o || o.primary == null) { unknown++; continue; }
    const inCurrent = tenure && o.primary === tenure.primary && tenure.seasons.includes(year);
    if (!inCurrent) { prior++; continue; }
    current++;
    const ev = Array.isArray(row.g?.tx?.attribution) ? row.g.tx.attribution.find(a => String(a?.handle) === String(rosterId) && a?.role === 'primary' && a?.managerId != null) : null;
    if (ev && String(ev.managerId) === latestPrimary) verified++;
  }
  const lines = [];
  if (tenure) lines.push('Current primary tenure seasons: ' + tenure.seasons.length + ' (' + tenure.seasons[0] + '–' + tenure.seasons[tenure.seasons.length - 1] + ') · continuous ' + (tenure.contiguous ? 'yes' : 'no') + ' · primary ' + tenure.primary + ' · tenure-season trades ' + current + ' (' + verified + ' actor-verified); prior-tenure ' + prior + '; vacant/unknown-season ' + unknown + '.');
  else lines.push('Current primary tenure: ' + (conflict ? 'unavailable — team ownerId differs from latest primary ownership row' : 'unavailable — no continuous primary tenure in ownershipHistory') + '. Franchise rows ' + history.rows.length + ' remain separate; prior-tenure ' + prior + '; vacant/unknown-season ' + unknown + '.');
  lines.push('Tenure-season trades include all trades in seasons under the current primary account; actor-verified requires supported primary evidence. No composite manager grade.');
  return lines;
}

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
  if (team) for (const line of auditTenureSummary(team, key, history)) lines.push(line);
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
      for (const w of weeks.filter(w=>w.head || (w.hasMedian && w.median))) {
        const mark = x => x===1?'W':x===0?'L':x===.5?'T':'—';
        const score = x => mark(x.head)+' vs '+num(x.opponentPoints)+(w.hasMedian?' / '+mark(x.median)+' vs median '+num(x.medianTarget):'');
        lines.push('Changed W'+w.week+' vs season roster '+(w.with.opponent || '—')+' | actual '+score(w.with)+' | modeled '+score(w.without)+' | jointly reversed '+(w.tradeIds?.join(', ')||'—'));
      }
      lines.push('Total point change: '+num(weeks.reduce((n,w)=>n+w.points,0)));
    }
  }
  lines.push('', 'Connected trades by transaction ID. Mixed packages include outside assets. Do not assign all proceeds to one source.');
  for (const chain of history.chains) {
    lines.push(chain.edges.map(e=>e.from+' → '+e.to+(e.mixed?' (mixed)':'')).join(', ')+(chain.partial?' [partial]':''));
  }
  lines.push('', 'Trade ledger. Player timing shows % change over the prior 30 days, then dated returns after completion.',
    'Timing compares the last known price with its trailing 90-day range. The lower and upper quarters describe price position only. Later returns are shown separately.',
    'Pick timing is price movement of one fixed trade-date slot estimate; projected slot changes are not inferred. Outgoing package lines report avoided depreciation, missed appreciation and net market return separately at each matured horizon using one complete package base and the observation dates shown. Package totals need one shared observation date across all assets; dates that differ are withheld.',
    'Usage follows direct players and draft selections at the recipient until exit. GP counts confirmed games. Unknown weeks can include byes and injuries. Starts are gross contributions, separate from modeled gains.',
    'Follow-up shows all full regular weeks after the transfer or draft in that season across owners. Only observed scores contribute. Never add these overlapping comparisons.',
    'Mixed weeks show the credited team separately. Follow the next transaction once. Do not total the same player across linked reports.',
    'Odds are reconstructed raw simulations with prior production and standings, fixed pairings and prior injury reports when available. Percentages run from before to after. Requires at least three prior weeks and a supported bracket.',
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
      for (const [label, list] of [['Player', g.marketTiming?.[side]], ['Pick', g.pickTiming?.[side]]]) {
        for (const x of list || []) {
          lines.push('  '+label+' '+(x.name || x.id || 'asset')+' %: '+[num(x.prior30),...(x.horizons || []).map(h=>h.days+'d '+(h.mature?num(h.change):'pending'))].join(' / '));
        }
      }
    }
    lines.push(`Market edge then ${num(result.initial)} | now ${num(result.current)} | change ${num(result.swing)}`);
    const td = outcomes?.timingDetail ? outcomes.timingDetail(g) : null;
    if (td) {
      for (const [label, key] of [['Franchise', s], ['Partner', other]]) {
        const ts = td.sides?.[key]; if (!ts) continue;
        if (td.momentum) {
          const i = key === 'A' ? 0 : 1;
          lines.push(label+' package prior 30d return: received '+num(td.momentum[i])+'% | sent '+num(td.momentum[1-i])+'% | relative '+num(td.momentum[i]-td.momentum[1-i])+' pp');
        }
        if (ts.outgoing) {
          if (!ts.outgoing.observed) lines.push(label+' outgoing package base unavailable'+(ts.outgoing.baseSameDate===false?' (observation dates differ)':'')+'; no partial package total shown');
          for (const h of ts.outgoing.horizons || []) {
            if (!h.complete) {
              lines.push(label+' outgoing '+h.days+'d | '+(h.status === 'pending' ? 'pending' : h.status === 'observation-date-mismatch' ? 'observation dates differ; comparison withheld' : 'incomplete or missing price')+(h.targetDate?' | target '+h.targetDate:''));
              continue;
            }
            lines.push(label+' outgoing '+h.days+'d | base '+num(h.base)+' → '+num(h.valueAfter)+' | net '+num(h.netChange)+' ('+num(h.netReturnPct)+'%) | avoided depreciation '+num(h.avoidedLoss)+' ('+num(h.avoidedLossPct)+'%) | missed appreciation '+num(h.missedGain)+' ('+num(h.missedGainPct)+'%) | observed '+(h.observedFrom === h.observedTo ? h.observedFrom : h.observedFrom+' to '+h.observedTo));
          }
        }
        for (const p of ts.picks || []) lines.push(label+' pick '+p.name+' | '+p.label+' | '+(p.unresolved ? 'unresolved' : 'converted')+(p.fixedSlot && outcomes?.pickSlotText ? ' | '+outcomes.pickSlotText(p.fixedSlot) : ''));
      }
      lines.push('Package timing horizons: '+td.horizons.map(h=>h.days+'d '+(h.mature?(Number.isFinite(h.swing)?num(h.swing)+' pp swing':'unavailable'):'pending')).join(' / '));
      if (td.unresolved.assets.length) lines.push('Missing or unusable asset prices: '+td.unresolved.assets.map(a=>a.name+' ('+a.status+')').join(', '));
      if (td.incomplete.horizons.length) lines.push('Immature observation horizons (days): '+td.incomplete.horizons.join(', '));
      if (td.dateMismatches?.length) lines.push('Non-comparable observation dates: '+td.dateMismatches.map(x=>x.checkpoint+' ('+x.dates.join(' vs ')+')').join(', '));
    }
    const odds = g.titleOutlookInput && typeof Vault!=='undefined' ? Vault.tradeTitleOutlook(g) : null;
    const d = strategicSide(g,s,odds);
    lines.push('Price returns (%) received '+num(d.received)+' | sent '+num(d.sent)+' | gap (pp) '+num(d.gap));
    for (const t of d.timing) lines.push('  '+(t.buy?'Buy ':'Sell ')+t.name+' | '+(t.date||'—')+' | range position '+num(t.position)+'% | '+t.signal+' range level');
    for (const a of d.players) lines.push('  '+(a.buy?'In ':'Out ')+a.name+(a.pick?' via '+a.pick:'')+' | full weeks '+a.covered+' | GP '+a.played+' | unknown '+a.unknown+' | points '+num(a.points)+' | starts '+(a.covered?a.starts:'—')+' for '+num(a.starterPoints)+' | '+a.status+(a.next?' → '+a.next:'')+(a.partial?' (partial)':''));
    for (const {name,custodyGap:x} of d.players) if(x) lines.push('  '+name+' drafted by roster '+x.expected+' | W'+x.week+' roster '+(x.observed??'conflict')+' | missing transfer, credit withheld'+(x.alternative?' | possible slot match '+x.alternative.name+' (excluded)':''));
    for (const a of d.players) if(a.followWeeks) lines.push('  Follow-up '+a.name+' | GP '+a.followGames+' / '+a.followWeeks+' | unknown '+a.followUnknown+' | points '+num(a.followPoints)+' in '+a.followScored+' scored weeks');
    for (const a of g.tradeWeekUsage?.assets||[]) {
      const player=d.players.find(x=>String(x.id)===String(a.id));
      lines.push('  Mixed W'+g.tradeWeekUsage.week+' | '+(player?.name||a.id)+' | '+(a.credited===s?'this team':a.credited===other?'partner':'unconfirmed')+' | '+a.status+' | '+num(a.points));
    }
    lines.push('Objective '+(d.mode||'—')+' | '+d.objective+' | healthy lineup Δ per week '+num(d.now));
    lines.push('Future roster Δ years 1–4 (player points/week incl. depth) '+(d.future?.map(num).join(' / ')||'—')+' | picks in '+(d.picksIn.join(', ')||'none')+' | out '+(d.picksOut.join(', ')||'none'));
    const q=d.odds;
    lines.push(q?'Odds (%) after '+q.weeks+' completed weeks, '+q.trials+' trials | '+(q.injuryDate?'injury snapshot '+q.injuryDate:'healthy assumption')+' | '+['playoffs','bye','title'].map(k=>k+' '+q[k].map(num).join(' → ')).join(' | '):'Odds unavailable');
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
managerAudit.strategicSide = strategicSide;
managerAudit.tenureSummary = auditTenureSummary;
if (typeof module !== 'undefined') module.exports = managerAudit;
