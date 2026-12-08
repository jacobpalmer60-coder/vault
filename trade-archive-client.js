// Opt-in owner backup. No GitHub credentials in the browser.
(() => {
  const URL='http://127.0.0.1:5197/v1/archive', KEY='vault_archive_pair_v1';
  let timer=null,busy=false,queued=false,state='';
  const read=()=>{try{return localStorage.getItem(KEY)||''}catch{return ''}};
  const label=()=>{const e=document.getElementById('tradeArchiveStatus');if(e)e.textContent=state||(read()?'GitHub backup connected; waiting to sync':'GitHub backup off (local autosave remains on)');};
  const set=s=>{state=s;label()};
  const send=async()=>{
    if(busy){queued=true;return}
    const token=read();if(!token)return;
    busy=true;
    try{
      const league=String(Vault.getLeagueId()||'');
      if(!/^\d{10,24}$/.test(league))throw Error('No league');
      const records=Vault.tradeScenarioStore().filter(r=>Number.isFinite(r.at));
      const ackKey='vault_archive_acked_v1_'+league;
      let ack=[];try{ack=JSON.parse(localStorage.getItem(ackKey)||'[]')}catch{}
      if(!Array.isArray(ack))ack=[];
      const ids=new Set(ack),pending=records.filter(r=>!ids.has(JSON.stringify([r.key,r.at])));
      if(!pending.length){set('No new evaluations awaiting backup');return}
      for(let i=0;i<pending.length;i+=20){
        const batch=pending.slice(i,i+20);
        const res=await fetch(URL,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify({schema:1,league,records:batch}),signal:AbortSignal.timeout(12000)});
        if(!res.ok)throw Error('Bridge declined backup');
        const reply=await res.json();
        if(reply.accepted!==batch.length)throw Error('Incomplete receipt');
        ack.push(...batch.map(r=>JSON.stringify([r.key,r.at])));
        localStorage.setItem(ackKey,JSON.stringify(ack.slice(-500)));
      }
      set('Saved to encrypted PC queue · GitHub upload handled by bridge');
    }catch{set('GitHub bridge unavailable · evaluations remain local')}
    finally{busy=false;if(queued){queued=false;schedule()}}
  };
  const schedule=()=>{label();if(!read())return;clearTimeout(timer);timer=setTimeout(send,2500)};
  window.VaultScenarioArchive={
    schedule,
    toggle(){
      if(read()){
        if(!confirm('Disconnect GitHub backup? Browser autosave will continue. Existing archives are not deleted.'))return;
        try{localStorage.removeItem(KEY)}catch{}
        clearTimeout(timer);set('GitHub backup off');return;
      }
      const token=prompt('Pair with your own Vault PC archive bridge. Only enable if you want these private trade evaluations backed up to your private GitHub repository. Enter the pairing code printed by the local bridge.');
      if(!token||!/^[a-f0-9]{64}$/i.test(token.trim()))return;
      try{localStorage.setItem(KEY,token.trim());set('GitHub backup paired');schedule()}catch{set('Browser storage unavailable')}
    }
  };
  window.addEventListener('online',schedule);
  window.addEventListener('focus',schedule);
  setInterval(schedule,60000);
})();
