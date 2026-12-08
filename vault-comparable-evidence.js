/* Historical comparable evidence: local matching, no grade or ranking mutation. */
(() => {
 const fmt=n=>Number(n).toLocaleString();
 const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(1)+'%':'—';
 const asset=a=>a.type==='pick'?'p'+a.season+'-'+Number(a.round):String(a.id);
 const pick=id=>/^p20\d{2}-\d+$/.test(id);
 const shape=a=>Math.min(4,a.length)+(a.every(pick)?'D':a.some(pick)?'M':'P');
 const signature=a=>JSON.stringify(a.slice().sort());
 const overlap=(a,b)=>{const counts=new Map();for(const id of b)counts.set(id,(counts.get(id)||0)+1);let n=0;for(const id of a)if(counts.get(id)>0){n++;counts.set(id,counts.get(id)-1)}return n};
 const median=a=>{if(!a.length)return null;const x=a.slice().sort((a,b)=>a-b),i=Math.floor(x.length/2);return x.length%2?x[i]:(x[i-1]+x[i])/2};
 const format=l=>{const t=Number(l?.scoring_settings?.bonus_rec_te)||0;return (Vault.isSuperflex(l)?'sf':'oneQB')+(t<0.25?'':t<0.75?'_tep':'_tepp')};
 function line(root,value,cls='text-[12px] text-zinc-400 mt-2'){const p=document.createElement('p');p.className=cls;p.textContent=value;root.append(p);return p}
 function mountTeamOutcomes(root,{give=null,get=null,league=null}={}){
  if(!root)return;
  const details=document.createElement('details'),summary=document.createElement('summary');
  details.className='mt-3 border-t border-white/10 pt-2';summary.className='cursor-pointer text-[13px] font-medium text-zinc-200';summary.textContent='Observed team wins & PPG';
  const controls=document.createElement('div');controls.className='flex flex-wrap gap-2 mt-2';
  const select=(label,options)=>{const el=document.createElement('select');el.setAttribute('aria-label',label);el.className='vault-input text-[12px]';for(const [v,t] of options)el.add(new Option(t,v));controls.append(el);return el};
  const years=[];for(let y=new Date().getUTCFullYear();y>=2024;y--)years.push([String(y),String(y)]);
  const year=select('Outcome season',years),h=select('Outcome horizon',[2,4,6,8].map(n=>[String(n),n+' weeks']));h.value='4';
  const formats=['sf','sf_tep','sf_tepp','oneQB','oneQB_tep','oneQB_tepp'];
  const f=select('Outcome scoring format',formats.map(x=>[x,x]));if(league){f.value=format(league);f.hidden=true}
  const body=document.createElement('div');body.setAttribute('aria-live','polite');details.append(summary,controls,body);root.append(details);
  let seq=0;
  async function load(){
   if(!details.open)return;const n=++seq;body.replaceChildren();line(body,'Loading aggregate archived team outcomes…');
   try{
    const receipt=await VaultPublicData.read('team-outcomes'),d=receipt.data;if(n!==seq||!root.isConnected)return;
    body.replaceChildren();
    const key=give&&get?[shape(give),shape(get)].sort().join('|'):'all';
    const r=d.rows.find(x=>x.season===Number(year.value)&&x.format===f.value&&x.horizon===Number(h.value)&&x.shape===key);
    if(!r){line(body,'No publishable cohort for this season, format, horizon and package structure. At least 100 trade sides and 30 league-seasons are required.');return}
    line(body,fmt(r.sides)+' trade sides · '+fmt(r.leagues)+' league-seasons · '+r.horizon+' full weeks before and after','text-[13px] font-semibold text-zinc-200');
    line(body,'Actual scoring: '+r.beforePPG.toFixed(2)+' → '+r.afterPPG.toFixed(2)+' PPG ('+(r.deltaPPG>0?'+':'')+r.deltaPPG.toFixed(2)+')','text-[14px] font-medium');
    line(body,'Actual win rate: '+r.beforeWinRate.toFixed(1)+'% → '+r.afterWinRate.toFixed(1)+'% ('+(r.deltaWinRate>0?'+':'')+r.deltaWinRate.toFixed(1)+' pp)','text-[14px] font-medium');
    line(body,'Average recorded wins: '+r.meanWinsBefore.toFixed(2)+' → '+r.meanWinsAfter.toFixed(2)+'; includes median games where configured.');
    line(body,VaultPublicData.describe(receipt));
    line(body,'Observed cohort changes across both trading teams. Not causal, not a directional package prediction and not used to change grades. Other trades, injuries and lineups can affect results.');
   }catch{if(n===seq&&root.isConnected){body.replaceChildren();line(body,'The verified aggregate has not been published yet or is temporarily unavailable. No outcomes are estimated.');}}
  }
  details.addEventListener('toggle',()=>{if(details.open)load();else ++seq});
  for(const el of [year,h,f])el.addEventListener('change',load);
 }
 function mount(root,a,b,league){
  if(!root)return;
  const give=a.map(asset),get=b.map(asset),f=format(league);
  const sig=JSON.stringify([signature(give),signature(get),f]);
  if(root.dataset.signature===sig)return;root.dataset.signature=sig;root.replaceChildren();
  const year=document.createElement('select');year.className='vault-input text-[12px]';year.setAttribute('aria-label','Comparable archive season');
  for(let y=new Date().getUTCFullYear();y>=2024;y--)year.add(new Option(String(y),String(y)));
  const details=document.createElement('details'),summary=document.createElement('summary');summary.className='cursor-pointer text-[13px] font-medium text-zinc-200';summary.textContent='Historical comparables, prices & outcomes';details.append(summary,year);
  const body=document.createElement('div');body.setAttribute('aria-live','polite');details.append(body);root.append(details);
  let seq=0,loaded='';
  async function load(){
   const y=year.value;if(loaded===y)return;loaded=y;const n=++seq;body.replaceChildren();line(body,'Loading historical sample…');
   try{
    const receipt=await VaultPublicData.read('comparable-'+y),d=receipt.data;if(n!==seq||!root.isConnected)return;
    body.replaceChildren();const fi=d.formats.indexOf(f),cohort=d.audit.find(x=>x.format===f),rows=d.rows.filter(r=>r[1]===fi);
    if(fi<0||!cohort){line(body,'No evidence for this scoring format.');return}
    const sx=shape(give),sy=shape(get),key=[sx,sy].sort().join('|'),g=cohort.groups.find(x=>x.shape===key);
    const ranked=[];
    for(const r of rows){
     const [date, ,ppr,size,x,z,prices,outcomes]=r;
     const orientations=[[x,z,false],[z,x,true]];
     let best=null;
     for(const [left,right,flip] of orientations){
      if(shape(left)!==sx||shape(right)!==sy)continue;
      const exact=signature(left)===signature(give)&&signature(right)===signature(get),shared=overlap(give,left)+overlap(get,right);
      const score=2*shared/(give.length+get.length+left.length+right.length);
      const candidate={date,ppr,size,left,right,prices:prices?(flip?prices.slice().reverse():prices):null,exact,score,shared};
      if(!best||Number(exact)>Number(best.exact)||exact===best.exact&&score>best.score)best=candidate;
     }
     if(best)ranked.push(best);
    }
    ranked.sort((a,b)=>Number(b.exact)-Number(a.exact)||b.score-a.score||b.date.localeCompare(a.date));
    const exact=ranked.filter(r=>r.exact).length,shared=ranked.filter(r=>r.shared>0),priced=ranked.filter(r=>r.prices),gaps=priced.map(r=>Math.abs(200*(r.prices[0]-r.prices[1])/(r.prices[0]+r.prices[1])));
    line(body,fmt(ranked.length)+' structure matches · '+fmt(shared.length)+' with shared assets · '+fmt(exact)+' exact bucket matches in sample','text-[14px] font-semibold text-zinc-100');
    line(body,fmt(rows.length)+' sampled trades / '+fmt(cohort.population)+' archived in '+f+'; exact matches count only within the sample. Pick keys identify year/round, not ownership or draft slot.');
    line(body,priced.length?'Median absolute prior-day raw KTC price gap: '+pct(median(gaps))+' ('+fmt(priced.length)+' fully priced structural matches)':'No fully priced structural matches.','text-[13px] text-zinc-200');
    for(const h of g?.horizons||[]){
     line(body,h.days+'-day market-value audit · '+fmt(h.n)+' observed player-only package outcomes','text-[13px] font-medium text-zinc-200');
     if(h.n>=30)line(body,'Price-gap persistence error: '+h.gapAbsError.toFixed(1)+' percentage points; '+(h.decisive>=30?(100*h.agreement/h.decisive).toFixed(1)+'% of '+fmt(h.decisive)+' decisive cases retained the same price-leading side.':'Too few decisive cases for a direction rate.'));
     else line(body,'Fewer than 30 observed outcomes; no rate reported.');
    }
    if(shared.length){
     const db=await Vault.fetchSleeperPlayers().catch(()=>({}));if(n!==seq||!root.isConnected)return;
     const name=id=>pick(id)?id.slice(1).replace('-',' round '):db?.[id]?.full_name||([db?.[id]?.first_name,db?.[id]?.last_name].filter(Boolean).join(' '))||'Player '+id;
     for(const r of shared.slice(0,5)){
      const block=document.createElement('section');block.className='border-t border-white/10 mt-2 pt-2';body.append(block);
      line(block,r.date+' · '+r.size+' teams · '+r.ppr+' PPR · '+(r.exact?'Exact asset buckets':Math.round(r.score*100)+'% asset overlap'));
      line(block,r.left.map(name).join(' + ')+' ↔ '+r.right.map(name).join(' + '),'text-[12px] text-zinc-200');
      if(r.prices)line(block,fmt(r.prices[0])+' ↔ '+fmt(r.prices[1])+' · raw prior-day KTC totals');
     }
    }
    line(body,VaultPublicData.describe(receipt));
    line(body,'Descriptive sample, not an acceptance probability, roster result, win prediction or validation of Vault grades. Later values exclude picks and missing observations; no grade or Coach ranking changes.');
   }catch{if(n!==seq||!root.isConnected)return;loaded='';body.replaceChildren();line(body,'Comparable evidence not yet published or unavailable. Existing analysis is unaffected.')}
  }
  details.addEventListener('toggle',()=>{if(details.open)load()});
  year.addEventListener('change',()=>{if(details.open)load()});
  mountTeamOutcomes(root,{give,get,league});
 }
 // Alternative evidence ordering only, never a prediction of trade success.
 // Rank candidates already passing Coach eligibility. Preserve the negative-grade
 // review tier and original order for ties and insufficient evidence.
 async function orderOffers(offers,league,year=new Date().getUTCFullYear()){
  const receipt=await VaultPublicData.read('comparable-'+year),d=receipt.data,fi=d.formats.indexOf(format(league));
  if(fi<0||receipt.stale)throw Error('Current-format evidence unavailable or stale');
  const rows=d.rows.filter(r=>r[1]===fi),cohort=d.audit.find(x=>x.format===d.formats[fi]);
  if(rows.length<100||!cohort)throw Error('Insufficient historical format coverage');
  const scored=offers.map((o,index)=>{
   const a=o.give.map(asset),b=o.get.map(asset),sa=shape(a),sb=shape(b);
   let structural=0,shared=0,exact=0;
   for(const r of rows){
    const x=r[4],y=r[5],sides=[[x,y],[y,x]];
    let best=0,matched=false,identical=false;
    for(const [l,z] of sides){
     if(shape(l)!==sa||shape(z)!==sb)continue;matched=true;
     const n=overlap(a,l)+overlap(b,z);
     if(n>best)best=n;
     if(signature(l)===signature(a)&&signature(z)===signature(b))identical=true;
    }
    if(matched){structural++;if(best>0)shared++;if(identical)exact++}
   }
   const supported=structural>=30&&shared>=5;
   return {index,review:o.mutual<0,structural,shared,exact,supported};
  });
  const order=scored.slice().sort((a,b)=>Number(a.review)-Number(b.review)||Number(b.supported)-Number(a.supported)||(a.supported&&b.supported?(b.exact-a.exact||b.shared-a.shared):0)||a.index-b.index).map(x=>x.index);
  return {order,scored,year,format:d.formats[fi],sample:rows.length};
 }
 window.VaultComparableEvidence={mount,orderOffers,mountTeamOutcomes};
})();