/* Cache same-origin, versioned static assets. School data always comes from Firebase. */
const CACHE='sahafa-shell-v7';
const SHELL=['./offline.html','./design-system.css','./ui-polish.css','./assets/sahafa-school-logo.jpeg','./assets/icon-192.png'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>/^sahafa-shell-/.test(key)&&key!==CACHE)
    .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request, url=new URL(request.url), scope=new URL(self.registration.scope);
  if(request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request,{cache:'no-store'}).catch(()=>caches.match('./offline.html')));
    return;
  }
  const staticFile=/\.(?:css|js|woff2|webp|png|jpe?g|svg)$/i.test(url.pathname);
  if(!staticFile)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const existing=await cache.match(request);
    if(existing&&url.searchParams.has('v'))return existing;
    try{
      const response=await fetch(request,{cache:'no-cache'});
      if(response.ok&&response.type==='basic'){
        await cache.put(request,response.clone()).catch(()=>{});
        const keys=await cache.keys();
        const older=keys.filter(key=>{
          const previous=new URL(key.url);
          return previous.pathname===url.pathname&&previous.search!==url.search&&previous.searchParams.has('v');
        });
        await Promise.all(older.map(key=>cache.delete(key)));
      }
      return response;
    }catch(error){return existing||Response.error();}
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const page = event.notification.data?.url || 'index.html';
  const url = new URL(page, self.registration.scope);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).pathname === url.pathname);
    if (existing) {
      if (existing.url !== url.href && url.hash.startsWith('#request-')) {
        const navigated=await existing.navigate(url.href).catch(()=>null);
        if (navigated) return navigated.focus();
        return self.clients.openWindow(url.href);
      }
      return existing.focus();
    }
    return self.clients.openWindow(url.href);
  })());
});

self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch (error) { return; }
  if (!/^[a-f0-9]{24}$/.test(payload?.tag || '')) return;
  const reminder = payload.reminder === 'lesson' ? 'لديك حصة ستبدأ قريبًا.' :
    payload.reminder === 'duty' ? 'لديك مناوبة ستبدأ قريبًا.' :
    payload.reminder === 'manager-start' ? 'بدأ موعد حصص أو مناوبات الآن.' : '';
  event.waitUntil(self.registration.showNotification('ثانوية الصحافة · إشعارات المتابعة', {
    body: (reminder || 'لديك إشعار من إدارة المدرسة.') + ' افتح المنصة للاطلاع عليه.',
    icon: new URL('assets/icon-192.png', self.registration.scope).href,
    badge: new URL('assets/icon-192.png', self.registration.scope).href,
    lang: 'ar',
    dir: 'rtl',
    tag: payload.tag,
    data: {url: /^(?:index|employee|teacher)\.html#request-(?:accountability|signature|assignment)-[A-Za-z0-9_-]{1,128}$/.test(payload.target||'') ? payload.target : 'login.html'}
  }));
});
