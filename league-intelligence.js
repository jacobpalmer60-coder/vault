/* Vault league intelligence v0 — descriptive, not a trade grade or forecast.
 * Explicit normalized as-of input; no network, storage, identity, or private publication.
 * Same peer-relative calculations for every roster. Missing is null, not zero.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.VaultLeagueIntelligence=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const finite=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
  const pct=(v,values)=>{
    const peers=values.filter(finite);
    if(!finite(v)||peers.length<4)return null;
    return (peers.filter(x=>x<v).length+0.5*(peers.filter(x=>x===v).length-1))/(peers.length-1);
  };
  function profileLeague(teams,asOf){
    if(!Array.isArray(teams)||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf)throw Error('Explicit valid as-of date and teams required');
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
      const relevant=(t.plist||[]).filter(p=>!['K','DEF'].includes(p.pos));
      const priced=relevant.filter(p=>finite(p.value)&&p.value>0);
      const picks=Array.isArray(t.picks)?t.picks:null;
      const pricedPicks=picks?.filter(p=>finite(p.value)&&p.value>0);
      const starters=Array.isArray(t.lineup)?t.lineup:null;
      return {rosterId:t.rosterId,players:relevant.length,pricedPlayers:priced.length,
        picks:picks?.length??null,pricedPicks:pricedPicks?.length??null,
        lineup:starters?.length&&starters.every(p=>p.id&&Number.isFinite(p.ppg))&&finite(t.opt)?t.opt:null,
        playerValue:priced.length?priced.reduce((n,p)=>n+p.value,0):null,
        pickValue:picks&&(picks.length===0||pricedPicks.length===picks.length)?pricedPicks.reduce((n,p)=>n+p.value,0):null,
        age:priced.length&&priced.every(p=>finite(p.age)&&p.age>0)?priced.reduce((n,p)=>n+p.age*p.value,0)/priced.reduce((n,p)=>n+p.value,0):null};
    });
    const fields=['lineup','playerValue','pickValue','age'];
    return rows.map(r=>({...r,ranks:Object.fromEntries(fields.map(k=>[k,rows.every(t=>finite(t[k]))?pct(r[k],rows.map(t=>t[k])):null]))}));
  }
  const windowMs=180*864e5;
  const empty=()=>({completed:0,shapes:0,consolidates:0,splits:0,priced:0,netPicks:0,buysPicks:0,sellsPicks:0,positionCounts:{QB:0,RB:0,WR:0,TE:0}});
  function managerEvidence(teams,grades,activity,asOf,weekErrors=[]){
    if(!Number.isFinite(asOf))throw Error('Explicit as-of timestamp required');
    const byId=new Map(teams.map(t=>[String(t.rosterId),{rosterId:t.rosterId,recent:empty(),prior:empty(),coverage: Array.isArray(activity)?(weekErrors.length?'partial':'loaded'):'unknown'}]));
    const active=new Set(),graded=new Set();
    const bucket=(id,ms)=>{const t=byId.get(String(id));return !t||!Number.isFinite(ms)||ms>asOf||ms<asOf-2*windowMs?null:ms>=asOf-windowMs?t.recent:t.prior;};
    for(const tx of activity||[]){
      const id=String(tx.transaction_id);if(!tx.transaction_id||active.has(id)||tx._ownerAttributionUncertain)continue;
      active.add(id);
      for(const rid of new Set((tx.roster_ids||[]).map(String))){const r=bucket(rid,tx.created);if(r)r.completed++;}
    }
    for(const g of grades||[]){
      const id=g.tx?.transaction_id;if(!id||graded.has(String(id))||g.tx._ownerAttributionUncertain||!g.teamA||!g.teamB||!Array.isArray(g.toA)||!Array.isArray(g.toB))continue;
      graded.add(String(id));
      for(const [team,inc,out] of [[g.teamA,g.toA,g.toB],[g.teamB,g.toB,g.toA]]){
        const r=bucket(team.rosterId,g.created);if(!r||!inc.length||!out.length)continue;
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
  // Multi-dimensional manager scouting. Activity, roster construction, price
  // behavior, team context and measured results are independent observations.
  // Do not infer personal intent, acceptance probability or skill from a label.
  function managerScouting(teams,records,activity,asOf,weekErrors=[],portfolio=new Map()){
    const evidence=managerEvidence(teams,records,activity,asOf,weekErrors);
    const recentMean=evidence.length?evidence.reduce((s,e)=>s+e.recent.completed,0)/evidence.length:0;
    const recentRecords=(records||[]).filter(g=>!g.tx?._ownerAttributionUncertain&&Number.isFinite(g.created)&&g.created>=asOf-windowMs&&g.created<=asOf);
    const valid=(n)=>typeof n==='number'&&Number.isFinite(n);
    const ratio=(n,d)=>d>0?n/d:null;
    return evidence.map(e=>{
      const r=e.recent,key=String(e.rosterId),p=portfolio?.get?.(key),coverage=e.coverage;
      const enough=d=>coverage==='loaded'&&d>=4;
      const pattern=(n,d,label)=>enough(d)&&n>=3&&n/d>=.6?label:null;
      const counts={contend:0,rebuild:0,flexible:0},price={premium:0,discount:0,near:0,n:0},age={sum:0,n:0},production={up:0,down:0,flat:0,n:0},seen=new Set();
      for(const g of recentRecords){
        const id=String(g.tx?.transaction_id||'');if(!id||seen.has(id))continue;
        const side=String(g.teamA?.rosterId)===key?'A':String(g.teamB?.rosterId)===key?'B':null;if(!side)continue;seen.add(id);
        const s=g.historicalStrategy?.[side],mode=s?.profile?.mode||s?.mode;
        if(Object.hasOwn(counts,mode))counts[mode]++;
        if(g.valuedAt==='trade'&&!g.anyMissingValue&&valid(g.signedPctDiff)){
          const paid=(side==='A'?1:-1)*g.signedPctDiff;
          price.n++;price[paid>10?'premium':paid< -10?'discount':'near']++;
        }
        // Age is only available when the historical estimate explicitly
        // exposes a finite age delta; never infer age from current rosters.
        if(valid(s?.dAge)){age.sum+=s.dAge;age.n++;}
        if(valid(s?.healthyDelta)){production.n++;production[s.healthyDelta>.05?'up':s.healthyDelta<-.05?'down':'flat']++;}
      }
      const contexts=Object.values(counts).reduce((a,b)=>a+b,0);
      const context=pattern(counts.contend,contexts,'Contending context')||pattern(counts.rebuild,contexts,'Rebuilding context')||pattern(counts.flexible,contexts,'Flexible context')||(enough(contexts)?'Mixed context':'Limited evidence');
      const activityLabel=coverage!=='loaded'?'Partial history':!r.completed?'No recent trades':r.completed<4?'Limited sample':recentMean&&r.completed>=recentMean*1.5?'High activity':recentMean&&r.completed<=recentMean*.5?'Low activity':'Typical activity';
      const shape=pattern(r.consolidates,r.shapes,'Consolidates')||pattern(r.splits,r.shapes,'Expands packages')||(enough(r.shapes)?'Mixed packages':'Limited evidence');
      const picks=pattern(r.buysPicks,r.priced,'Acquires draft capital')||pattern(r.sellsPicks,r.priced,'Spends draft capital')||(enough(r.priced)?'Mixed draft capital':'Limited evidence');
      const pricing=pattern(price.premium,price.n,'Often pays more')||pattern(price.discount,price.n,'Often receives more')||pattern(price.near,price.n,'Near-even pricing')||(enough(price.n)?'Mixed pricing':'Limited evidence');
      const dimensions=[
        {id:'activity',label:'Activity',value:activityLabel,detail:r.completed+' recent trades · '+recentMean.toFixed(1)+' league average',n:r.completed},
        {id:'strategy',label:'Competitive context',value:context,detail:counts.contend+' contend · '+counts.rebuild+' rebuild · '+counts.flexible+' flexible',n:contexts},
        {id:'construction',label:'Package construction',value:shape,detail:r.consolidates+' consolidate · '+r.splits+' expand · '+Math.max(0,r.shapes-r.consolidates-r.splits)+' equal count',n:r.shapes,segments:[r.consolidates,r.splits,Math.max(0,r.shapes-r.consolidates-r.splits)]},
        {id:'capital',label:'Draft capital',value:picks,detail:r.buysPicks+' add · '+r.sellsPicks+' spend · '+Math.max(0,r.priced-r.buysPicks-r.sellsPicks)+' other',n:r.priced,segments:[r.buysPicks,r.sellsPicks,Math.max(0,r.priced-r.buysPicks-r.sellsPicks)]},
        {id:'pricing',label:'Historical price behavior',value:pricing,detail:price.premium+' paid more · '+price.discount+' received more · '+price.near+' near-even',n:price.n,segments:[price.premium,price.discount,price.near]},
        {id:'projection',label:'Projected lineup direction',value:pattern(production.up,production.n,'Often improves lineup')||pattern(production.down,production.n,'Often reduces lineup')||(enough(production.n)?'Mixed lineup moves':'Limited evidence'),detail:production.up+' improve · '+production.down+' reduce · '+production.flat+' unchanged',n:production.n,segments:[production.up,production.down,production.flat]}
      ];
      const outcome=p?.weeks&&valid(p.head)&&valid(p.median)&&valid(p.points)?{weeks:p.weeks,wins:p.head+p.median,points:p.points}:null;
      return {rosterId:e.rosterId,coverage,days:180,dimensions,outcome,completed:r.completed,prior:e.prior.completed,shapeCount:r.shapes,pricedCount:price.n};
    });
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
  return {profileLeague,liveEvidence,managerEvidence,managerScouting,evidenceLines,rosterActions};
});
