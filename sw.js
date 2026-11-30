/* Service worker: fa funzionare il calendario anche offline
   e prende sempre la versione più recente quando c'è rete. */
const CACHE = 'avvento-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.searchParams.has('ora')) return; // controllo dell'ora: sempre dalla rete

  // Prima la rete (con controllo di freschezza), se non c'è o è lenta si usa la copia salvata.
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const rete = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    rete.catch(() => {});
    const timeout = new Promise(r => setTimeout(r, 4000));
    try {
      const res = await Promise.race([rete, timeout]);
      if (res) return res;
      const copia = await cache.match(req, { ignoreSearch: true });
      return copia || await rete;
    } catch (err) {
      const copia = await cache.match(req, { ignoreSearch: true });
      if (copia) return copia;
      throw err;
    }
  })());
});
