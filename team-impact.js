/* Pure, side-neutral before/after impact summaries for Vault trades.
 * This is a description of engine-computed facts, NOT a new price model.
 * Both sides are evaluated from their own point of view, using the same math.
 * Draft capital uses CURRENT pick prices, not promised rookie outcomes.
 */
(function (root, factory) {
  const contracts = (typeof module === 'object' && module.exports) ? require('./vault-contracts.js') : root.VaultContracts;
  if (!contracts) throw Error('vault-contracts.js must load before team-impact.js');
  const api = factory(contracts);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VaultTradeImpact = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Contracts) {
  'use strict';
  const valueOf = a => Contracts.positiveNumber(a && a.value);
  const sumKnown = list => list.length === 0 ? 0 : (list.every(a => valueOf(a) != null) ? list.reduce((s, a) => s + valueOf(a), 0) : null);
  const pickKey = p => [p.season, p.round, p.original].join('-');
  const pieces = list => {
    const assets = (list || []).filter(a => a && (a.type === 'player' || a.type === 'pick'));
    const players = assets.filter(a => a.type === 'player');
    const picks = assets.filter(a => a.type === 'pick');
    return {
      players: players.length,
      picks: picks.length,
      playerValue: sumKnown(players),
      pickValue: sumKnown(picks),
      unpricedPlayers: players.filter(a => valueOf(a) == null).length,
      unpricedPicks: picks.filter(a => valueOf(a) == null).length
    };
  };
  const currentLineup = t => t.projectionSeasonMatches !== false && Number.isFinite(t.opt) ? t.opt : null;
  const known = v => Contracts.numberOrNull(v);
  function side(before, after, incoming, outgoing) {
    if (!before || !after) throw Error('Trade impact requires real before/after team snapshots');
    const incomingParts = pieces(incoming), outgoingParts = pieces(outgoing);
    const delta = (key) => { const b = known(before[key]), a = known(after[key]); return b === null || a === null ? null : a - b; };
    const beforePicks = (before.picks || []).map(pickKey);
    const afterPicks = (after.picks || []).map(pickKey);
    const beforeSet = new Set(beforePicks), afterSet = new Set(afterPicks);
    return {
      rosterId: before.rosterId,
      teamName: before.teamName,
      incoming: incomingParts,
      outgoing: outgoingParts,
      before: { playerValue: known(before.total), pickValue: known(before.picksValue), overall: known(before.overall), lineupPpg: currentLineup(before), depth: (before.plist || []).length, pickCount: beforePicks.length },
      after: { playerValue: known(after.total), pickValue: known(after.picksValue), overall: known(after.overall), lineupPpg: currentLineup(after), depth: (after.plist || []).length, pickCount: afterPicks.length },
      change: {
        playerValue: delta('total'), pickValue: delta('picksValue'), overall: delta('overall'),
        lineupPpg: currentLineup(before)===null||currentLineup(after)===null?null:delta('opt'), playerCount: (after.plist || []).length - (before.plist || []).length,
        pickCount: afterPicks.length - beforePicks.length
      },
      picksAdded: afterPicks.filter(k => !beforeSet.has(k)),
      picksRemoved: beforePicks.filter(k => !afterSet.has(k))
    };
  }
  // Describe effects, not whether a manager should accept an offer.
  // Never imply a price change is a guaranteed win or future pick outcome.
  function explain(impact, mode) {
    const d=impact.change, phrases=[];
    const pp=Math.abs(d.lineupPpg).toFixed(1);
    if (d.lineupPpg === null) phrases.push('current lineup projections unavailable');
    else if (d.lineupPpg >= 0.5) phrases.push('adds '+pp+' projected starting-lineup points per week');
    else if (d.lineupPpg <= -0.5) phrases.push('gives up '+pp+' projected starting-lineup points per week');
    else phrases.push('has little effect on projected starting-lineup points');
    if (d.pickValue > 0) phrases.push('adds '+Math.round(d.pickValue).toLocaleString('en-US')+' in current draft-pick value');
    else if (d.pickValue < 0) phrases.push('spends '+Math.round(-d.pickValue).toLocaleString('en-US')+' in current draft-pick value');
    if (d.playerValue > 0) phrases.push('gains '+Math.round(d.playerValue).toLocaleString('en-US')+' in current player value');
    else if (d.playerValue < 0) phrases.push('loses '+Math.round(-d.playerValue).toLocaleString('en-US')+' in current player value');
    if (d.playerValue === null || d.pickValue === null) phrases.push('some market totals are unavailable');
    if (mode === 'rebuild') phrases.push('evaluate future assets and timeline separately from this season’s points');
    if (mode === 'contend') phrases.push('check whether the immediate lineup effect justifies any draft capital spent');
    return phrases;
  }
  function pair(before, after, givenA, givenB) {
    return {
      A: side(before.A, after.A, givenB, givenA),
      B: side(before.B, after.B, givenA, givenB)
    };
  }
  // One explanation contract for calculator and Coach. Market price and team
  // fit are distinct signals; this never changes the underlying grade.
  const finite=x=>typeof x==='number'&&Number.isFinite(x);
  const delta=(before,after,key)=>finite(before?.[key])&&finite(after?.[key])?after[key]-before[key]:null;
  const modes={contend:'Contending',rebuild:'Rebuilding',retool:'Retooling',neutral:'Flexible',balance:'Flexible',flexible:'Flexible timeline'};
  // Objective-specific evidence, not a calibrated probability or grade.
  function timelineEvidence(mode,lineup,picks) {
    const objective=mode==='contend'?'Immediate competitive production':mode==='rebuild'?'Future asset growth':mode==='retool'?'Maintain production and future flexibility':'Preserve competitive options';
    return {objective, immediatePpg:finite(lineup)?lineup:null,draftCapitalChange:finite(picks)?picks:null,
      futureOutcome:null, status:'Future outcome not validated',
      interpretation:mode==='contend'?'Immediate lineup change is relevant; championship impact is not measured.':mode==='rebuild'?'Draft capital is current value, not a forecast of future growth.':'Compare immediate production and draft flexibility separately; no combined forecast.'};
  }
  function priceNeedDuration(analysis,giveA,giveB,side,{duration=[0,1,2,3],exchangeRate=1}={}){
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 if(!['A','B'].includes(side)||!Array.isArray(giveA)||!Array.isArray(giveB)||!giveA.length||!giveB.length||![...giveA,...giveB].every(a=>finite(a.value)&&a.value>0))return null;
 const b=analysis?.before?.[side],a=analysis?.after?.[side],delta=analysis?.['dValueAdj'+side],pct=analysis?.pctDiff;
 if(analysis.pndPriced===false||b?.projectionSeasonMatches===false||a?.projectionSeasonMatches===false||!finite(delta)||!finite(pct)||pct<0||!finite(b?.opt)||b.opt<=0||!finite(a?.opt)||a.opt<0)return null;
 if(!Array.isArray(duration)||!duration.length||duration.some(d=>!finite(d)||d<0||d>10)||!finite(exchangeRate)||exchangeRate<=0)return null;
 const price=Math.sign(delta)*pct,ppg=a.opt-b.opt,need=100*ppg/b.opt;
 const scenarios=duration.map(years=>{const strategicCredit=exchangeRate*need*years;const utility=price+strategicCredit;return {years,utility,strategicCredit,maxIllustrativeOverpay:Math.min(200,Math.max(0,strategicCredit)),requiredDiscount:Math.min(200,Math.max(0,-strategicCredit)),direction:utility>1?'positive':utility< -1?'negative':'near neutral'};});
 return {price,ppg,need,exchangeRate,scenarios,duration:null,calibrated:false,mode:analysis?.['res'+side]?.mode||'unknown',
  breakEvenYears:need&&price*need<0?-price/(exchangeRate*need):null};
}
function durationSensitivity(p,{remainingWeeks=null,seasonWeeks=17}={}){
 if(!p||!finite(p.price)||!finite(p.need)||!finite(p.exchangeRate)||p.exchangeRate<=0||!finite(seasonWeeks)||seasonWeeks<=0)return null;
 const fraction=finite(remainingWeeks)&&remainingWeeks>=0?Math.min(1,remainingWeeks/seasonWeeks):null;
 const seasons=fraction===null?[0,1,2,3]:[0,fraction,fraction+1,fraction+2];
 const rows=seasons.map((d,i)=>({label:i===0?'Price only':fraction===null?i+' full seasons':i===1?'Remaining season':'Remaining season + '+(i-1)+' future '+(i===2?'season':'seasons'),effectiveSeasons:d,utility:p.price+p.exchangeRate*p.need*d,allowance:Math.max(0,Math.min(200,p.exchangeRate*p.need*d)),requiredDiscount:Math.max(0,Math.min(200,-p.exchangeRate*p.need*d))}));
 const values=rows.map(r=>r.utility);
 return {fraction,rows,range:[Math.min(...values),Math.max(...values)],directionStable:values.every(x=>x>1)||values.every(x=>x< -1)||values.every(x=>Math.abs(x)<=1),calibrated:false};
}
function marginalTradeNeed(analysis,giveA,giveB,side,optimize){
 if(!['A','B'].includes(side)||typeof optimize!=='function')return null;
 const b=analysis?.before?.[side],a=analysis?.after?.[side];
 if(!Array.isArray(b?.plist)||!Array.isArray(a?.plist)||!finite(b.opt)||!finite(a.opt))return null;
 const incoming=(side==='A'?giveB:giveA).filter(p=>p.type==='player'&&p.id!=null);
 const outgoing=(side==='A'?giveA:giveB).filter(p=>p.type==='player'&&p.id!=null);
 if(incoming.length+outgoing.length>8)return null;
 const measure=(roster,ids)=>{
  const base=optimize(roster);if(!finite(base))return null;
  return ids.map(p=>{
   const key=String(p.id);if(!roster.some(x=>String(x.id)===key))return null;
   const replacement=optimize(roster.filter(x=>String(x.id)!==key));
   if(!finite(replacement)||replacement>base+1e-6)return null;
   return {name:p.name||'Player',loss:Math.max(0,base-replacement)};
  });
 };
 const added=measure(a.plist,incoming),removed=measure(b.plist,outgoing);
 if(!added||!removed||[...added,...removed].some(x=>!x))return null;
 // Joint package counterfactual: remove every incoming (or outgoing) player at
 // once. Individual removal losses are separate stress cases and can double
 // count when two players compete for the same lineup slot.
 const joint=(roster,ids)=>{
  if(!ids.length)return 0;
  const base=optimize(roster);if(!finite(base))return null;
  const keys=new Set(ids.map(p=>String(p.id)));
  const replacement=optimize(roster.filter(p=>!keys.has(String(p.id))));
  if(!finite(replacement)||replacement>base+1e-6)return null;
  return Math.max(0,base-replacement);
 };
 const jointIncomingLoss=joint(a.plist,incoming),jointOutgoingLoss=joint(b.plist,outgoing);
 if(!finite(jointIncomingLoss)||!finite(jointOutgoingLoss))return null;
 const individualSum=list=>list.reduce((n,x)=>n+x.loss,0);
 const incomingJointExcess=Math.max(0,jointIncomingLoss-individualSum(added));
 const outgoingJointExcess=Math.max(0,jointOutgoingLoss-individualSum(removed));
 return {incoming:added,outgoing:removed,jointIncomingLoss,jointOutgoingLoss,
  incomingIndividualSum:individualSum(added),outgoingIndividualSum:individualSum(removed),
  incomingJointExcess,outgoingJointExcess,
  basis:'individual rows are single-player absence stress cases; joint losses remove the whole package at once so overlapping lineup slots are not double counted'};
}
function opportunityAlternatives(rows,index){
 const x=rows[index];if(!x||!finite(x.cost)||!finite(x.gain)||x.gain<=0)return [];
 return rows.map((y,i)=>({y,i})).filter(({y,i})=>i!==index&&finite(y.cost)&&finite(y.gain)&&y.gain>=x.gain-1e-8&&y.cost<=x.cost+1e-8&&(y.gain>x.gain+1e-8||y.cost<x.cost-1e-8)).sort((a,b)=>a.y.cost-b.y.cost||b.y.gain-a.y.gain||a.i-b.i).map(({i,y})=>({index:i,cost:y.cost,gain:y.gain}));
}
  function assessment(analysis,giveA,giveB,{fitThreshold=2,marketAvailable=true,overpayThreshold=40,legacyGrades=null,remainingWeeks=null,optimize=null}={}) {
    if(!analysis?.before||!analysis?.after||!giveA?.length||!giveB?.length)return null;
    const priced=analysis.pndPriced!==false&&[...giveA,...giveB].every(a=>finite(a.value)&&a.value>0);
    const result={basis:marketAvailable?'Vault market price':'KTC fallback price',marketAvailable,priced,teams:{}};
    for(const key of ['A','B']){
      const bef=analysis.before[key],aft=analysis.after[key],res=analysis['res'+key];
      if(!bef||!aft||!res)return null;
      const incoming=key==='A'?giveB:giveA,outgoing=key==='A'?giveA:giveB;
      const price=priced&&finite(analysis['dValueAdj'+key])?analysis['dValueAdj'+key]:null;
      const pct=price===null||!finite(analysis.pctDiff)?null:Math.sign(price)*Math.abs(analysis.pctDiff);
      const current=bef.projectionSeasonMatches!==false&&aft.projectionSeasonMatches!==false;
      const scenarios=priceNeedDuration(analysis,giveA,giveB,key);
      const lineup=current?delta(bef,aft,'opt'):null,picks=delta(bef,aft,'picksValue'),age=delta(bef,aft,'age');
      const fit=finite(res.fit)?res.fit>=fitThreshold?'strong':res.fit<=-fitThreshold?'poor':'mixed':'unknown';
      const rosterFit=lineup===null?'unknown':lineup>=0.5?'improves':lineup<=-0.5?'weakens':'little change';
      const notes=[],risks=[];
      const fmt=(n,d=0)=>Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
      if(lineup!==null&&Math.abs(lineup)>=.05)(lineup>0?notes:risks).push((lineup>0?'Adds ':'Loses ')+fmt(lineup,1)+' projected starting-lineup points per week');
      if(picks!==null&&Math.abs(picks)>=.5)(picks>0?notes:risks).push((picks>0?'Adds ':'Spends ')+fmt(picks)+' in current draft capital');
      if(age!==null&&Math.abs(age)>=.1)(age<0?notes:risks).push('Roster becomes '+fmt(age,1)+' years '+(age<0?'younger':'older'));
      if(current&&finite(res.dDepth)&&Math.abs(res.dDepth)>=.05)(res.depthFit<0?risks:notes).push('Estimated depth effect: '+(res.dDepth>0?'+':'−')+fmt(res.dDepth,1)+' PPG (see full breakdown)');
      if(res.mode==='contend'&&lineup!==null&&lineup<-.05)risks.push('Immediate production falls during a contending plan');
      if(res.mode==='rebuild'&&picks!==null&&picks<-.5)risks.push('Future draft flexibility falls during a rebuilding plan');
      let headline=fit==='strong'?'Strong strategic fit':fit==='poor'?'Poor strategic fit':fit==='mixed'?'Mixed strategic fit':'Strategic fit unavailable';
      if(pct!==null&&pct< -overpayThreshold&&fit==='strong')headline='Strong fit, substantial market overpay';
      else if(pct!==null&&pct< -1&&fit==='strong')headline='Strong fit, at a market cost';
      else if(pct!==null&&pct>1&&fit==='poor')headline='Market gain, but poor strategic fit';
      result.teams[key]={name:bef.teamName,mode:modes[res.mode]||'Flexible / unclassified',fit,headline,price,pct,lineup,timeline:timelineEvidence(res.mode,lineup,picks),rosterFit,depthDiagnostic:current&&finite(res.dDepth)?res.dDepth:null,picks,age,notes,risks,
        incomingCount:incoming.length,outgoingCount:outgoing.length,
        priceNeedDuration:scenarios,durationSensitivity:durationSensitivity(scenarios,{remainingWeeks}),marginalNeed:scenarios?marginalTradeNeed(analysis,giveA,giveB,key,optimize):null,legacyGrade:legacyGrades?.[key]||null,
        assumptions:['Roster direction is an inferred or user-selected plan, not confirmed manager intent.','Lineup points and depth are projections; pick value is current, not a future rookie forecast.','Strategic fit uses existing heuristic rules, not a validated championship prediction.']};
    }
    return result;
  }
  function assessmentHtml(result,{only=null,compact=false}={}){
    if(!result)return '';
    const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const num=(n,d=0)=>n===null?'Unavailable':(n>0?'+':n<0?'−':'')+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
    const metric=(label,value)=>`<div class="min-w-0"><div class="text-[12px] text-zinc-400">${label}</div><div class="text-[15px] font-medium tabular-nums text-zinc-100">${esc(value)}</div></div>`;
    const shadow=t=>{
      const p=t.priceNeedDuration;
      if(!p)return '<div class="mt-3 text-[12px] text-zinc-400">Price–roster–timeline experiment unavailable: complete prices, current projections and positive baseline lineup required.</div>';
      return `<details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] text-zinc-100">Research: price · roster · timeline</summary>
      <div class="mt-2 space-y-2 text-[12px] text-zinc-300">
       ${t.legacyGrade?`<p>Active strategic grade: <strong>${esc(t.legacyGrade.label||'Current score')} · ${num(t.legacyGrade.score,1)}</strong></p>`:''}
       <div class="grid grid-cols-2 gap-2">${metric('Market price edge',num(p.price,1)+'%')}${metric('Relative lineup improvement',num(p.need,1)+'%')}</div>
       <p>Hypothetical utility if the current lineup change persists:</p>
       <div class="grid grid-cols-2 gap-2">${p.scenarios.map(s=>metric(s.years===0?'Price only':s.years+' effective season'+(s.years===1?'':'s'),num(s.utility,1)+' points')).join('')}</div>
       ${p.breakEvenYears===null?'':`<p>Break-even under this assumption: ${p.breakEvenYears.toFixed(2)} effective seasons.</p>`}
       ${t.durationSensitivity?`<div class="border-t border-white/10 pt-2"><p class="font-medium">Duration sensitivity · not a forecast</p><div class="grid grid-cols-2 gap-2 mt-2">${t.durationSensitivity.rows.map(s=>metric(s.label,num(s.utility,1)+' points')).join('')}</div><p class="mt-2">Scenario range: ${num(t.durationSensitivity.range[0],1)} to ${num(t.durationSensitivity.range[1],1)}. ${t.durationSensitivity.directionStable?'Direction holds across these scenarios.':'Direction or neutrality changes across scenarios.'} This is not a statistical confidence interval.</p></div>`:''}
       ${t.marginalNeed?`<div class="border-t border-white/10 pt-2"><p class="font-medium">Marginal need &amp; roster replacements</p><p class="text-zinc-400">Projected lineup PPG lost if a player is unavailable, using the best replacement already rostered. Individual rows are separate stress cases, not additive. Joint losses remove the whole incoming or outgoing package at once.</p>${[['Incoming',t.marginalNeed.incoming],['Outgoing',t.marginalNeed.outgoing]].map(([label,rows])=>rows.length?`<p class="mt-2">${label}: ${rows.map(r=>esc(r.name)+' −'+r.loss.toFixed(1)+' PPG').join(' · ')}</p>`:'').join('')}<p class="mt-2">Joint incoming absence −${t.marginalNeed.jointIncomingLoss.toFixed(1)} PPG · joint outgoing absence −${t.marginalNeed.jointOutgoingLoss.toFixed(1)} PPG${t.marginalNeed.incomingJointExcess>0.05?' · simultaneous incoming absence exceeds the individual stress-case sum by '+t.marginalNeed.incomingJointExcess.toFixed(1)+' PPG because replacements overlap':''}</p></div>`:''}
       <p class="font-medium">Illustrative price allowance by duration</p>
       <div class="grid grid-cols-2 gap-2">${p.scenarios.filter(s=>s.years>0).map(s=>metric(s.years+' effective season'+(s.years===1?'':'s'),s.requiredDiscount>0?'Needs '+s.requiredDiscount.toFixed(1)+'% discount':'Up to '+s.maxIllustrativeOverpay.toFixed(1)+'% overpay')).join('')}</div>
       <p class="text-zinc-400">Break-even scenario, not a recommended offer limit or acceptance probability. Actual allowances stay unchanged. Research only. Assumes one price-edge point per 1% lineup change per effective season; not calibrated. Duration is unknown, not predicted. Future picks, depth, and rebuilding utility are not captured by this immediate-lineup proxy. These illustrative scenarios are separate from the active provisional decision model.</p>
      </div></details>`;
    };
    const card=t=>`<section class="rounded-lg border border-white/10 p-3 min-w-0" aria-label="Strategic assessment for ${esc(t.name)}">
      ${only?'':`<div class="text-[13px] font-medium text-zinc-100 break-words">${esc(t.name)}</div>`}
      <div class="text-[12px] text-zinc-400">${esc(t.mode)}</div>
      <div class="text-[16px] font-semibold mt-1 ${t.fit==='strong'?'text-emerald-300':t.fit==='poor'?'text-amber-300':'text-zinc-200'}">${esc(t.headline)}</div>
      <div class="grid grid-cols-2 gap-3 mt-3">
       ${metric(result.basis,t.pct===null?'Unavailable':num(t.pct,1)+'%')}
       ${metric('Projected lineup PPG',num(t.lineup,1))}
       ${metric('Roster fit · lineup',t.rosterFit==='unknown'?'Unavailable':t.rosterFit==='improves'?'Improves':t.rosterFit==='weakens'?'Weakens':'Little change')}
       ${metric('Depth estimate · diagnostic',num(t.depthDiagnostic,1))}
       ${metric('Draft capital today',num(t.picks))}
       ${metric('Roster age change',t.age===null?'Unavailable':num(t.age,1)+' yr')}
      </div>
      <div class="mt-3 border-t border-white/10 pt-2 text-[12px] text-zinc-300"><strong>Competitive timeline:</strong> ${esc(t.timeline.objective)}. ${esc(t.timeline.interpretation)} <span class="text-zinc-400">${esc(t.timeline.status)}.</span></div>
      ${shadow(t)}
      <details class="mt-3 border-t border-white/10 pt-2"><summary class="cursor-pointer text-[13px] text-zinc-300">Why this fit? · changes and tradeoffs</summary>
       <div class="mt-2 space-y-2 text-[12px] leading-relaxed text-zinc-300">
        <p><strong class="text-zinc-100">Roster changes:</strong> ${esc(t.notes.join('; ')||'No material favorable-direction changes measured.')}</p>
        <p><strong class="text-zinc-100">Costs and tradeoffs:</strong> ${esc(t.risks.join('; ')||'No material adverse-direction changes measured; risk still remains.')}</p>
        <p class="text-zinc-400">${esc(t.assumptions.join(' '))}</p>
       </div>
      </details>
    </section>`;
    const body=only?card(result.teams[only]):`<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${card(result.teams.A)}${card(result.teams.B)}</div>`;
    return `<div class="${compact?'mt-3':'mb-3'}">
      ${!only?'<div class="text-[13px] font-medium text-zinc-100 mb-2">Why this trade makes sense — or does not</div>':''}
      ${!result.priced?'<p class="text-[12px] text-amber-300 mb-2">At least one asset has no usable listed price. Market edge is unavailable.</p>':!result.marketAvailable?'<p class="text-[12px] text-amber-300 mb-2">Vault market feed unavailable; showing KTC fallback.</p>':''}
      ${body}<p class="text-[11px] text-zinc-400 mt-2">Market price and strategic fit are separate. A strong fit does not erase an overpay.</p></div>`;
  }
  // Research-only roster measurements. The caller supplies league-specific weekly
  // projections and its legal lineup optimizer. No price or timeline inputs.
  function rosterEvidence(players, weeks, optimize) {
    if (!Array.isArray(players) || !Array.isArray(weeks) || !weeks.length ||
        typeof optimize !== 'function') return null;
    const ids = players.map(p=>p?.id);
    if (ids.some(id=>id==null) || new Set(ids.map(String)).size!==ids.length ||
        weeks.some(w=>!Number.isInteger(w)||w<0)||new Set(weeks).size!==weeks.length) return null;
    const valid = (result, pool) => result && finite(result.points) &&
      Array.isArray(result.starters) && new Set(result.starters).size===result.starters.length &&
      result.starters.every(id=>pool.some(p=>p.id===id));
    const rows=[];
    for (const week of weeks) {
      const base=optimize(players,week);
      if (!valid(base,players)) return null;
      const losses=[];
      for (const id of base.starters) {
        const pool=players.filter(p=>p.id!==id);
        const replacement=optimize(pool,week);
        if (!valid(replacement,pool) ||
            replacement.points>base.points+1e-7) return null;
        losses.push(Math.max(0,base.points-replacement.points));
      }
      rows.push({week,points:base.points,starterCount:base.starters.length,
        meanStarterLoss:losses.length?losses.reduce((a,b)=>a+b,0)/losses.length:null,
        worstStarterLoss:losses.length?Math.max(...losses):null});
    }
    const mean=key=>rows.every(row=>finite(row[key]))?
      rows.reduce((s,row)=>s+row[key],0)/rows.length:null;
    return {weeks:rows, lineupPpg:mean('points'),meanStarterLoss:mean('meanStarterLoss'),
      worstStarterLoss:mean('worstStarterLoss')};
  }
  function compareRosterEvidence(before,after,weeks,optimize) {
    const a=rosterEvidence(before,weeks,optimize),b=rosterEvidence(after,weeks,optimize);
    if(!a||!b)return null;
    return {before:a,after:b,change:Object.fromEntries(
      ['lineupPpg','meanStarterLoss','worstStarterLoss'].map(k=>[k,
        finite(a[k])&&finite(b[k])?b[k]-a[k]:null])),
      basis:'weekly-lineup-and-single-starter-loss',researchOnly:true};
  }
  // Marginal positional need: same legal lineup, same scoring, same candidate.
  function positionalNeed(players, candidate, weeks, optimize) {
    if (!candidate || candidate.id == null || !Array.isArray(players) ||
        players.some(p=>p.id===candidate.id)) return null;
    const result=compareRosterEvidence(players,[...players,candidate],weeks,optimize);
    if (!result) return null;
    return {position:candidate.pos, lineupGain:result.change.lineupPpg,
      meanReplacementGain:result.change.meanStarterLoss===null?null:-result.change.meanStarterLoss,
      worstReplacementGain:result.change.worstStarterLoss===null?null:-result.change.worstStarterLoss,
      researchOnly:true};
  }
  return Object.freeze({side, pair, pieces, explain, assessment, assessmentHtml, priceNeedDuration, durationSensitivity, marginalTradeNeed, opportunityAlternatives, rosterEvidence, compareRosterEvidence, positionalNeed});
});
