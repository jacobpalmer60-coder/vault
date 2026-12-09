// Research collection is opt-in, accountless, and independent of calculator operation.
(() => {
  const API='https://vault-calculator-research.jacob-palmer60.workers.dev/v1';
  const KEY='vault_calculator_research_v1', MAX=120;
  let timer=null,flushTimer=null,busy=false,current=null,status='',scriptPromise=null;
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null')||{enabled:false,queue:[]}}catch{return {enabled:false,queue:[]}}};
  const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s));return true}catch{set('Research storage unavailable on this device');return false}};
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  const signature=r=>JSON.stringify({...r,at:0,submissionId:undefined});
  const locked=(name,fn)=>navigator.locks?.request?navigator.locks.request(KEY+':'+name,fn):Promise.resolve().then(fn);
  const mutate=fn=>locked('state',()=>{const s=load(),n=fn(s);return n?save(n):false});
  const retryDelay=n=>Math.min(3600000,60000*2**Math.min(6,n))+Math.floor(Math.random()*15000);
  let configCache=null,configAt=0,enginePromise=null,feedPromise=null,feedInputs=null;
  const sha256=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(typeof v==='string'?v:JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
  const fnMap=obj=>Object.keys(obj||{}).sort().filter(k=>typeof obj[k]==='function').map(k=>[k,Function.prototype.toString.call(obj[k])]);
  function setFeeds(inputs){feedInputs=inputs;feedPromise=null}
  function version(){
    if(!enginePromise)enginePromise=sha256({
      scheme:'runtime-v1',config:VAULT_CONFIG,
      core:fnMap(Vault),policy:typeof VaultTradePolicy==='undefined'?null:fnMap(VaultTradePolicy),
      package:typeof VaultPackagePricing==='undefined'?null:fnMap(VaultPackagePricing),
      scripts:[...document.scripts].filter(x=>!x.src).map(x=>x.textContent),
      localScripts:[...document.scripts].filter(x=>x.src&&new URL(x.src).origin===location.origin).map(x=>new URL(x.src).pathname+new URL(x.src).search)
    }).catch(()=>null);
    if(!feedPromise&&feedInputs){const inputs=feedInputs;feedPromise=Promise.all(Object.entries(inputs).map(async ([k,v])=>[k,v==null?null:await sha256(v)])).then(x=>Object.fromEntries(x)).catch(()=>null)}
    return Promise.all([enginePromise,feedPromise||Promise.resolve(null)]);
  }
  function nextSubmissionId(){return random().slice(0,32)}
  function backoff(s){const failures=(s.failures||0)+1;return {...s,failures,nextAt:Date.now()+retryDelay(failures-1)}}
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
    timer=setTimeout(async()=>{
      const [engineDigest,feedDigests]=await version();
      if(current!==record)return;
      if(!engineDigest){set('Research version unavailable · evaluation not queued');return}
      const inputDigest=await sha256({...record,engine:undefined,engineDigest:undefined,inputDigest:undefined,at:undefined,sides:record.sides.map(({grade,...rest})=>({...rest,gradeInputs:grade.provisional}))}).catch(()=>null);
      if(current!==record)return;
      if(!inputDigest){set('Research input fingerprint unavailable');return}
      record={...record,auditVersion:3,engine:engineDigest,engineDigest,inputDigest,feedDigests};
      await locked('state',()=>{
      const s=load();if(!s.enabled||!s.eraseKey)return;
      const at=Date.now(),sig=signature(record);
      if(s.lastSig===sig&&at-(s.lastAt||0)<15*60000)return;
      const queue=(s.queue||[]).filter(r=>r.at>at-30*86400000);
      if(queue.length>=MAX){set('Research queue full · calculator is unaffected');return}
      const next={...record,at,submissionId:nextSubmissionId(),archiveConsent:s.archiveConsent===true,outcomeConsent:s.outcomeConsent===true};
      if(new TextEncoder().encode(JSON.stringify(next)).length>23000){set('Evaluation too large for research queue · calculator is unaffected');return}
      queue.push(next);
      if(save({...s,queue,lastSig:sig,lastAt:at})){set('Research queued · '+queue.length+' pending');schedule(10000)}
    }).catch(()=>set('Research queue unavailable'));
    },3500);
  }
  async function config(forErase=false){
    if(!forErase&&configCache&&Date.now()-configAt<300000)return configCache;
    const res=await fetch(API+'/config',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
    const c=await res.json();if(!res.ok||!(forErase?c.eraseAvailable:c.enabled)||!c.siteKey)throw Error('Research backend not active');if(!forErase){configCache=c;configAt=Date.now()}return c;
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
    if(!res.ok){const e=Error('Research submission unavailable');e.status=res.status;e.retryAfter=Number(res.headers.get('Retry-After'));throw e}return res.json();
  }
  function schedule(ms=60000){
    clearTimeout(flushTimer);const s=load();
    if(s.enabled&&s.queue?.length)flushTimer=setTimeout(flush,Math.max(ms,(s.nextAt||0)-Date.now()));
  }
  async function flush(){
    if(busy||!navigator.onLine)return;
    busy=true;
    try{await locked('send',async()=>{
      const s=load();if(!s.enabled||!s.eraseKey||!s.queue?.length||(s.nextAt||0)>Date.now())return;
      const batch=s.queue.filter(r=>r.at>Date.now()-30*86400000).slice(0,2);
      if(!batch.length){await mutate(x=>x.eraseKey===s.eraseKey?{...x,queue:(x.queue||[]).filter(r=>r.at>Date.now()-30*86400000)}:null);set('Expired unsent research cleared');return}
      try{
        const c=await config(),v=await challenge(c.siteKey),latest=load();
        if(!latest.enabled||latest.eraseKey!==s.eraseKey)return;
        const reply=await post('/evaluations',{eraseKey:s.eraseKey,challenge:v,records:batch});
        const receipts=reply.receipts|| (reply.accepted===batch.length?batch.map((_,index)=>({index,status:'accepted'})):[]);
        if(receipts.length!==batch.length||new Set(receipts.map(x=>x.index)).size!==batch.length||receipts.some(x=>!Number.isInteger(x.index)||x.index<0||x.index>=batch.length||!['accepted','invalid'].includes(x.status)))throw Error('Incomplete receipt');
        const keys=new Set(receipts.map(x=>JSON.stringify(batch[x.index]))),invalid=receipts.filter(x=>x.status==='invalid').length;
        await mutate(after=>after.eraseKey!==s.eraseKey?null:{...after,queue:(after.queue||[]).filter(r=>!keys.has(JSON.stringify(r))),failures:0,nextAt:0,rejected:(after.rejected||0)+invalid});
        set(invalid?'Research processed · '+invalid+' invalid evaluation(s) excluded; '+(load().queue?.length||0)+' pending':'Research received · '+(load().queue?.length||0)+' pending');
      }catch(e){
        configCache=null;
        await mutate(after=>after.eraseKey!==s.eraseKey||!after.enabled?null:e.status===410?{...after,enabled:false,queue:[],lastSig:null,lastAt:0,nextAt:0}:e.status===429?{...backoff(after),nextAt:Math.max(Date.now()+60000,Date.now()+1000*Math.min(86400,Math.max(60,e.retryAfter||3600)))}:backoff(after));
        set(e.status===410?'Research key revoked · sharing stopped':e.status===429?'Daily research allowance reached · unsent evaluations remain here':'Research unavailable · retry delayed; unsent evaluations remain here');
      }
    })}catch{set('Research coordination unavailable')}
    finally{busy=false;schedule()}
  }
  async function toggle(){
    const s=load();
    if(s.enabled){if(!confirm('Stop research sharing and clear unsent research? Previously submitted records remain until you use Delete research submissions.'))return;clearTimeout(timer);clearTimeout(flushTimer);if(await mutate(x=>({...x,enabled:false,queue:[],lastSig:null,lastAt:0,failures:0,nextAt:0})))set('Research sharing off');return}
    if(!confirm('Optional Vault research: share the current and future completed calculator evaluations from this browser, including Sleeper league/roster IDs, assets, roster player IDs, selected plans, prices and grade inputs. These may identify a league; no account, manager names or email are collected. Data is sent to Vault’s private Cloudflare database for research and audits. For a confirmed matching completed trade, Vault may collect the two teams’ public Sleeper season record and points totals at follow-up dates. These observations are not proof of trade impact. Encrypted backups may be stored in the owner’s private GitHub research repository, never published. Deletion from backup copies follows the next successful archive refresh; older provider recovery copies may persist temporarily. Cloudflare Turnstile verifies submissions. You can stop sharing or request deletion here; keep this browser’s deletion key. Continue?'))return;
    try{await config()}catch{set('Research is not active yet · nothing uploaded');return}
    if(!await mutate(latest=>({...latest,enabled:true,archiveConsent:true,outcomeConsent:true,eraseKey:latest.eraseKey||random(),queue:[],lastSig:null,lastAt:0,failures:0,nextAt:0})))return;
    set('Research sharing on');if(current)capture(current);
  }
  async function erase(){
    const s=load();if(!s.eraseKey||busy)return;
    if(!confirm('Stop research sharing, clear pending research and delete the records associated with this browser’s research key? Local calculator history will remain.'))return;
    clearTimeout(timer);clearTimeout(flushTimer);if(!await mutate(x=>x.eraseKey===s.eraseKey?{...x,enabled:false,queue:[]}:null))return;
    busy=true;
    try{
      await locked('send',async()=>{const c=await config(true),v=await challenge(c.siteKey),reply=await post('/erase',{eraseKey:s.eraseKey,challenge:v});
      if(!reply.erased)throw Error('Deletion not confirmed');
      await mutate(x=>x.eraseKey===s.eraseKey?{enabled:false,queue:[]}:null);set('Live research deletion confirmed · encrypted backup refresh may be pending')});
    }catch{set('Deletion not confirmed · keep this browser data and retry later')}
    finally{busy=false}
  }
  window.VaultResearch={capture,mount,setFeeds};
  window.addEventListener('storage',e=>{if(e.key===KEY){label();schedule(10000)}});
  window.addEventListener('online',()=>schedule(1000));
  window.addEventListener('focus',()=>schedule(1000));
  if(load().enabled)schedule(10000);
})();
