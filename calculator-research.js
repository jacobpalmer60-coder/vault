// Research collection is opt-in, accountless, and independent of calculator operation.
(() => {
  const API='https://vault-calculator-research.jacob-palmer60.workers.dev/v1';
  const KEY='vault_calculator_research_v1', MAX=120;
  let timer=null,flushTimer=null,busy=false,current=null,status='',scriptPromise=null;
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null')||{enabled:false,queue:[]}}catch{return {enabled:false,queue:[]}}};
  const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s));return true}catch{set('Research storage unavailable on this device');return false}};
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const signature=r=>JSON.stringify({...r,at:0});
  const label=()=>{
    const s=load(),t=document.getElementById('vaultResearchToggle'),d=document.getElementById('vaultResearchErase'),m=document.getElementById('vaultResearchStatus');
    if(t)t.textContent=s.enabled?'Stop research sharing':'Help improve Vault (optional)';
    if(d)d.hidden=!s.eraseKey;
    if(m)m.textContent=status||(s.enabled?'Research sharing on · '+(s.queue?.length||0)+' pending':'Research sharing off');
  };
  const set=v=>{status=v;label()};
  function mount(){
    const anchor=document.getElementById('diffLabel');
    if(!anchor||document.getElementById('vaultResearchPanel')){label();return}
    const panel=document.createElement('div');
    panel.id='vaultResearchPanel';
    panel.className='mt-2 text-[11px] text-zinc-400 flex flex-wrap items-center gap-2';
    panel.innerHTML='<button id="vaultResearchToggle" type="button" class="rounded border border-white/15 px-2 py-1 text-zinc-200"></button><button id="vaultResearchErase" type="button" class="rounded border border-white/15 px-2 py-1 text-zinc-200" hidden>Delete research submissions</button><span id="vaultResearchStatus" role="status"></span><div id="vaultResearchChallenge"></div>';
    anchor.insertAdjacentElement('afterend',panel);
    panel.querySelector('#vaultResearchToggle').addEventListener('click',toggle);
    panel.querySelector('#vaultResearchErase').addEventListener('click',erase);
    label();
  }
  function capture(record){
    current=record;clearTimeout(timer);if(!record||!load().enabled)return;
    timer=setTimeout(()=>{
      const s=load();if(!s.enabled||!s.eraseKey)return;
      const at=Date.now(),sig=signature(record);
      if(s.lastSig===sig&&at-(s.lastAt||0)<15*60000)return;
      const queue=(s.queue||[]).filter(r=>r.at>at-30*86400000);
      if(queue.length>=MAX){set('Research queue full · calculator is unaffected');return}
      const next={...record,at};
      if(new TextEncoder().encode(JSON.stringify(next)).length>23000){set('Evaluation too large for research queue · calculator is unaffected');return}
      queue.push(next);
      if(save({...s,queue,lastSig:sig,lastAt:at})){set('Research queued · '+queue.length+' pending');schedule(10000)}
    },3500);
  }
  async function config(forErase=false){
    const res=await fetch(API+'/config',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
    const c=await res.json();if(!res.ok||!(forErase?c.eraseAvailable:c.enabled)||!c.siteKey)throw Error('Research backend not active');return c;
  }
  async function loadScript(){
    if(window.turnstile?.render)return;
    if(!scriptPromise)scriptPromise=new Promise((resolve,reject)=>{
      const el=document.createElement('script');el.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';el.async=true;
      const tm=setTimeout(()=>{el.remove();reject(Error('Verification unavailable'))},12000);
      el.onload=()=>{clearTimeout(tm);resolve()};el.onerror=()=>{clearTimeout(tm);el.remove();reject(Error('Verification unavailable'))};
      document.head.append(el);
    }).catch(e=>{scriptPromise=null;throw e});
    await scriptPromise;
  }
  async function challenge(siteKey){
    await loadScript();mount();
    const host=document.getElementById('vaultResearchChallenge');if(!host||!window.turnstile?.render)throw Error('Verification unavailable');
    return new Promise((resolve,reject)=>{
      let widget,done=false;
      const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timeout);if(widget!==undefined)try{window.turnstile.remove(widget)}catch{};error?reject(Error(error)):resolve(value)};
      const timeout=setTimeout(()=>finish('Verification timed out'),90000);
      try{widget=window.turnstile.render(host,{sitekey:siteKey,action:'vault-research',appearance:'interaction-only',retry:'never',callback:v=>finish(null,v),'error-callback':()=>finish('Verification unavailable'),'expired-callback':()=>finish('Verification expired'),'timeout-callback':()=>finish('Verification timed out')})}catch{finish('Verification unavailable')}
    });
  }
  async function post(path,data){
    const res=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify(data),signal:AbortSignal.timeout(15000)});
    if(!res.ok)throw Error('Research submission unavailable');return res.json();
  }
  function schedule(ms=60000){
    clearTimeout(flushTimer);if(load().enabled)flushTimer=setTimeout(flush,ms);
  }
  async function flush(){
    const s=load();if(busy||!s.enabled||!s.eraseKey||!s.queue?.length)return;
    const batch=s.queue.filter(r=>r.at>Date.now()-30*86400000).slice(0,2);
    if(!batch.length){save({...s,queue:[]});set('Expired unsent research cleared');return}
    busy=true;
    try{
      const c=await config(),v=await challenge(c.siteKey),latest=load();
      if(!latest.enabled||latest.eraseKey!==s.eraseKey)return;
      const reply=await post('/evaluations',{eraseKey:s.eraseKey,challenge:v,records:batch});
      if(reply.accepted!==batch.length)throw Error('Incomplete receipt');
      const keys=new Set(batch.map(r=>JSON.stringify(r))),after=load();
      if(after.eraseKey===s.eraseKey){const queue=(after.queue||[]).filter(r=>!keys.has(JSON.stringify(r)));save({...after,queue});set('Research received · '+queue.length+' pending')}
    }catch{set('Research unavailable · unsent evaluations remain on this device')}
    finally{busy=false;schedule()}
  }
  async function toggle(){
    const s=load();
    if(s.enabled){if(!confirm('Stop research sharing and clear unsent research? Previously submitted records remain until you use Delete research submissions.'))return;clearTimeout(timer);clearTimeout(flushTimer);if(save({...s,enabled:false,queue:[],lastSig:null,lastAt:0}))set('Research sharing off');return}
    if(!confirm('Optional Vault research: share the current and future completed calculator evaluations from this browser, including Sleeper league/roster IDs, assets, roster player IDs, selected plans, prices and grade inputs. These may identify a league; no account, manager names or email are collected. Data is sent to Vault’s private Cloudflare database for research and audits, not published. Cloudflare Turnstile verifies submissions. You can stop sharing or request deletion here; keep this browser’s deletion key. Continue?'))return;
    try{await config()}catch{set('Research is not active yet · nothing uploaded');return}
    const latest=load();if(!save({...latest,enabled:true,eraseKey:latest.eraseKey||random(),queue:[],lastSig:null,lastAt:0}))return;
    set('Research sharing on');if(current)capture(current);
  }
  async function erase(){
    const s=load();if(!s.eraseKey||busy)return;
    if(!confirm('Stop research sharing, clear pending research and delete the records associated with this browser’s research key? Local calculator history will remain.'))return;
    clearTimeout(timer);clearTimeout(flushTimer);if(!save({...s,enabled:false,queue:[]}))return;
    busy=true;
    try{
      const c=await config(true),v=await challenge(c.siteKey),reply=await post('/erase',{eraseKey:s.eraseKey,challenge:v});
      if(!reply.erased)throw Error('Deletion not confirmed');
      save({enabled:false,queue:[]});set('Research deletion confirmed');
    }catch{set('Deletion not confirmed · keep this browser data and retry later')}
    finally{busy=false}
  }
  window.VaultResearch={capture,mount};
  window.addEventListener('online',()=>schedule(1000));
  window.addEventListener('focus',()=>schedule(1000));
  if(load().enabled)schedule(10000);
})();
