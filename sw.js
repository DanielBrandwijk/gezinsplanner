// Zorgt dat de app installeerbaar is en ook zonder internet opent.
const CACHE = 'gezinsplanner-v28';
const BESTANDEN = [
  './', './index.html', './styles.css', './config.js', './manifest.webmanifest',
  './js/app.js', './js/api.js', './js/hulp.js', './js/lezen.js', './js/dictaat.js', './js/thema.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BESTANDEN.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Alleen eigen oude versies opruimen: andere apps op hetzelfde adres hebben hun eigen opslag.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((k) => Promise.all(k.filter((n) => n.startsWith('gezinsplanner-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Eerst het netwerk, zodat updates direct doorkomen; na 4 seconden of zonder verbinding de bewaarde versie.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // no-cache: altijd bij GitHub navragen of er een nieuwere versie is (anders tot 10 minuten de oude).
    const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
    net.catch(() => { /* offline: hieronder opgevangen */ });
    try {
      const res = await Promise.race([net, new Promise((r) => setTimeout(r, 4000))]);
      if (res) return res;
    } catch (err) { /* offline */ }
    return (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' ? await cache.match('./index.html') : null)
      || net;
  })());
});

// Meldingen van de planner (gestuurd door de server via Web Push).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { tekst: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titel || 'Gezinsplanner', {
    body: d.tekst || '',
    icon: './icons/icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || './' }
  }));
});

// Tik op een melding: open de planner op de juiste dag of week.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const doel = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const vensters = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of vensters) {
      if (v.url.startsWith(self.registration.scope)) {
        await v.focus();
        try { await v.navigate(doel); } catch (err) { v.postMessage({ naar: doel }); }
        return;
      }
    }
    return self.clients.openWindow(doel);
  })());
});
