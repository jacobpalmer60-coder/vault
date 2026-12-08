/* Read-only historical market behavior; independent from official grades. */
(() => {
  const fmt=n=>Number(n||0).toLocaleString();
  const shape=side=>{const picks=side.filter(a=>a.type==='pick').length;return Math.min(4,side.length)+(picks===0?'P':picks===side.length?'D':'M')};
  const label=s=>(s[0]==='4'?'4+':s[0])+' '+({P:'player assets',M:'mixed assets',D:'draft picks'}[s[1]]||'assets');
  const assetKey=a=>a.type==='pick'?'p'+a.season+'-'+Number(a.round):String(a.id);
  const wrap=document.getElementById('packageEvidence'),body=document.getElementById('packageEvidenceBody'),year=document.getElementById('packageEvidenceYear');
  if(!wrap||!body||!year)return;
  for(let y=new Date().getUTCFullYear();y>=2024;y--)year.add(new Option(String(y),String(y)));
  let current=null,generation=0,lastSignature='',loadedKey='';
  function line(parent,value,cls='text-[12px] text-zinc-400 mt-2'){
    const p=document.createElement('p');p.className=cls;p.textContent=value;parent.append(p);return p;
  }
  async function render(force=false){
    if(!wrap.open||!current)return;
    const c=current,key=lastSignature+'|'+year.value;
    if(!force&&loadedKey===key)return;
    const request=++generation;loadedKey=key;
    body.replaceChildren();line(body,'Loading published package evidence…');
    try{
      const receipt=await VaultPublicData.read('archive-'+year.value,{refresh:force});
      if(request!==generation||!wrap.open)return;
      body.replaceChildren();
      const d=receipt.data,p=d.packages,f=c.sf?1:0;
      if(p?.schema!==1||!Array.isArray(p.shapeRows)||!Array.isArray(p.soloRows)||!Array.isArray(p.formatTotals)){
        loadedKey='';line(body,'Expanded package evidence has not been published for this season yet.');return;
      }
      const [a,b]=[shape(c.a),shape(c.b)].sort(),total=p.formatTotals[f],row=p.shapeRows.find(r=>r[0]===a&&r[1]===b),count=row?.[2+f]||0;
      line(body,label(a)+' ↔ '+label(b),'text-[13px] font-medium text-zinc-200');
      line(body,fmt(count)+' observed trades with this package structure','text-[20px] font-semibold text-amber-200');
      line(body,total?((count/total)*100).toFixed(1)+'% of '+fmt(total)+' indexed '+(c.sf?'Superflex':'1QB')+' trades':'No indexed trades in this format.');
      for(const [out,back] of [[c.a,c.b],[c.b,c.a]]){
        if(out.length!==1)continue;
        const id=assetKey(out[0]),i=d.counterparties?.assets?.indexOf(id)??-1;
        const block=document.createElement('section');block.className='border-t border-white/10 pt-2 mt-3';body.append(block);
        line(block,'When '+out[0].name+' was the only asset sent','text-[13px] font-medium text-zinc-100');
        if(i<0){line(block,'Outside the top tracked assets for this season. Return composition unavailable.');continue;}
        const rows=p.soloRows.filter(r=>r[0]===i&&r[2+f]>0).sort((x,y)=>y[2+f]-x[2+f]),n=rows.reduce((sum,r)=>sum+r[2+f],0);
        if(!n){line(block,'No indexed solo-asset sends in this format.');continue;}
        const proposed=rows.find(r=>r[1]===shape(back))?.[2+f]||0;
        line(block,fmt(proposed)+' of '+fmt(n)+' solo-asset trade sides received this return structure ('+(proposed/n*100).toFixed(1)+'%).');
        for(const r of rows.slice(0,4))line(block,label(r[1])+' · '+fmt(r[2+f])+' ('+(r[2+f]/n*100).toFixed(1)+'%)','text-[12px] text-zinc-300');
      }
      line(body,'Archive through '+(d.lastDate||'unknown')+' · '+VaultPublicData.describe(receipt));
      line(body,'Structure matches only: not exact package, price, roster fit, acceptance odds or future performance. 4+ sizes are grouped; draft picks use year/round buckets. Official grades are unchanged.');
    }catch{
      if(request!==generation)return;
      loadedKey='';body.replaceChildren();line(body,'Historical package evidence unavailable. Your trade grade is unaffected.');
    }
  }
  wrap.addEventListener('toggle',()=>{if(wrap.open)render();else{++generation;loadedKey=''}});
  year.addEventListener('change',()=>render());
  document.getElementById('packageEvidenceRefresh')?.addEventListener('click',()=>render(true));
  window.VaultPackageEvidence={set(a,b,sf){
    const valid=a?.length&&b?.length;
    const project=side=>side.map(x=>({type:x.type,id:x.id,season:x.season,round:x.round,name:x.name}));
    const next=valid?{a:project(a),b:project(b),sf:!!sf}:null;
    const sig=next?JSON.stringify([next.sf,next.a.map(assetKey).sort(),next.b.map(assetKey).sort()]):'';
    if(sig===lastSignature)return;
    ++generation;lastSignature=sig;loadedKey='';current=next;wrap.hidden=!next;
    body.replaceChildren();if(next&&wrap.open)render();
  }};
})();
