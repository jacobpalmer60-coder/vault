/* Bounded local performance observations. Never transmits data or league identifiers. */
(() => {
  const KEY='vault_perf_v1',MAX=60;
  const samples={};
  function read(){try{return JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch{return {}}}
  function record(name,ms){if(!/^[a-z][a-z-]{1,39}$/.test(name)||!Number.isFinite(ms)||ms<0)return;
    (samples[name]||=[]).push(Math.round(ms*10)/10);
    if(samples[name].length>MAX)samples[name].shift();
  }
  function flush(){try{const prior=read();for(const [k,v] of Object.entries(samples)){prior[k]=[...(Array.isArray(prior[k])?prior[k]:[]),...v].slice(-MAX);delete samples[k]}localStorage.setItem(KEY,JSON.stringify(prior))}catch{}}
  function summary(){flush();return Object.entries(read()).filter(([k,v])=>Array.isArray(v)&&v.length).map(([name,v])=>{const a=v.filter(Number.isFinite).sort((a,b)=>a-b);return {name,n:a.length,median:a[Math.floor((a.length-1)*.5)],p95:a[Math.ceil(a.length*.95)-1]}})}
  window.VaultPerformance={record,summary,clear(){try{localStorage.removeItem(KEY)}catch{};Object.keys(samples).forEach(k=>delete samples[k])}};
  addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
  addEventListener('load',()=>{const n=performance.getEntriesByType('navigation')[0];if(n)record('dom-ready',n.domContentLoadedEventEnd-n.startTime)},{once:true});
  try{new PerformanceObserver(list=>{for(const e of list.getEntries())record('long-task',e.duration)}).observe({type:'longtask',buffered:true})}catch{}
})();
