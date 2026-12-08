/* Offline shell only. Never cache private league/offer URLs, live prices,
   Sleeper responses, research submissions, or calculator judgments. */
const CACHE='vault-app-shell-v1',BASE=new URL('./',self.location.href);
const offline=new URL('offline.html',BASE).href;
const shell=['offline.html','brand/icon-192.png','brand/icon-512.png'].map(p=>new URL(p,BASE).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(shell))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('vault-app-shell-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{
 if(event.data==='vault-activate-update')self.skipWaiting();
 if(event.data==='vault-clear-offline')event.waitUntil(caches.delete(CACHE).then(()=>caches.open(CACHE)).then(c=>c.addAll(shell)));
});
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url);
 if(req.method!=='GET'||u.origin!==BASE.origin||!u.pathname.startsWith(BASE.pathname))return;
 if(req.mode==='navigate'){
  event.respondWith((async()=>{try{return await fetch(req)}catch{return (await caches.match(offline))||new Response('Vault is offline. Reconnect to load current league information.',{status:503,headers:{'Content-Type':'text/plain'}})}})());
  return;
 }
 if(shell.includes(u.href)){event.respondWith((async()=>{const c=await caches.open(CACHE);return (await c.match(req))||fetch(req)})());}
});
