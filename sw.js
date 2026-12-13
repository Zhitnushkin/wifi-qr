const PREFIX='wifiqr-',V=PREFIX+'v13';
// Файлы берём мимо HTTP-кэша браузера (GitHub Pages кэширует на 10 минут), иначе в новую версию попадает старая страница.
const FILES=['./','index.html','layout.js','lib/qrcode.js','lib/jszip.min.js','lib/jspdf.umd.min.js','fonts/Montserrat-Regular.ttf','fonts/Montserrat-Bold.ttf',
 'logos/profilm.png','logos/park.png','logos/bolt.png','logos/reason-square.png','logos/reason-wide.png','logos/reason-light.png','logos/restudio.png','logos/zolotoe-yabloko.png','logos/rendez-vous.png','logos/benzhi.png','logos/benzhi-dark.png',
 'manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))});
// Удаляем только свои старые кэши (wifiqr-*), кэши других приложений на этом адресе не трогаем.
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith(PREFIX)&&k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// Самовосстановление: если офлайн-кэш очистило другое приложение, при открытии с интернетом он собирается заново.
let healing=null;
const heal=c=>healing||(healing=c.keys().then(ks=>ks.length>=FILES.length?0:c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).catch(()=>{}).finally(()=>{healing=null}));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  if(u.origin!==location.origin||!u.pathname.startsWith(new URL('./',self.registration.scope).pathname))return;
  e.respondWith(caches.open(V).then(async c=>{
    const hit=await c.match(e.request,{ignoreSearch:true});
    if(e.request.mode==='navigate')e.waitUntil(heal(c));
    const net=fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r}).catch(()=>hit);
    return hit||net;
  }));
});
