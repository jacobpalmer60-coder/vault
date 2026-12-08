/* Optional free site-performance analytics. No user accounts or calculator data. */
(() => {
  try{
    if(location.hostname!=='jacobpalmer60-coder.github.io'||location.search||location.hash||/[?#]/.test(document.referrer)||navigator.globalPrivacyControl||navigator.doNotTrack==='1'||window.doNotTrack==='1'||localStorage.getItem('vault_analytics_off')==='1')return;
    if(document.querySelector('script[data-vault-analytics]'))return;
    const script=document.createElement('script');
    script.defer=true;script.src='https://static.cloudflareinsights.com/beacon.min.js';
    script.referrerPolicy='no-referrer';script.crossOrigin='anonymous';
    script.dataset.vaultAnalytics='1';
    script.setAttribute('data-cf-beacon',JSON.stringify({token:'8b2f35164cc546a7b0f105122758ea62',spa:false}));
    document.head.appendChild(script);
  }catch{}
})();
