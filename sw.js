// Offline-Betrieb: Die App startet immer aus dem Cache. Bei jedem Start wird im Hintergrund
// geprüft, ob sich online eine Datei geändert hat. Wenn ja, wird der Cache komplett erneuert
// und die App bietet „Neu laden“ an. Eine Versionsnummer muss man nirgends hochzählen.
// Nur wenn du Dateien hinzufügst oder entfernst, muss diese Liste angepasst werden.
const CACHE = 'meine-finanzen';
const FILES = [
  './', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/db.js', 'js/logic.js', 'js/startwerte.js', 'js/icons.js',
  'fonts/inter.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];
const url = (f) => new URL(f, self.registration.scope).href;

const same = (a, b) => {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  return x.every((v, i) => v === y[i]);
};

// Lädt erst alles und schreibt nur, wenn jede Datei angekommen ist. Liefert true bei Änderungen.
const refresh = async () => {
  const fresh = await Promise.all(FILES.map(async (f) => {
    const res = await fetch(url(f), { cache: 'no-cache' });
    if (!res.ok || res.redirected) throw new Error(`${f}: ${res.status}`);
    return [url(f), res];
  }));
  const cache = await caches.open(CACHE);
  let changed = false;
  for (const [key, res] of fresh) {
    const old = await cache.match(key);
    if (old && same(await old.arrayBuffer(), await res.clone().arrayBuffer())) continue;
    await cache.put(key, res);
    changed = true;
  }
  return changed;
};

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(refresh());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const keep = new Set(FILES.map(url));
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    await self.clients.claim();
  })());
});
self.addEventListener('message', (e) => {
  if (e.data !== 'check') return;
  e.waitUntil(refresh().then((changed) => { if (changed) e.source.postMessage('updated'); }, () => { /* offline */ }));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const path = u.origin + u.pathname;
  const key = path === url('index.html') ? url('./') : path;
  if (!FILES.some((f) => url(f) === key)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
