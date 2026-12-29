// Keeps the game in the browser, so that playing alone works without a connection.
// The build fills in the values below and puts this file at /sw.js; see vite.config.ts.
// Accounts and playing together (/multiplayer/) never go through here.

const PREFIX = __PREFIX__;
const CACHE = PREFIX + __VERSION__;
const FILES = __FILES__;
/** Milliseconds to wait for the newest page before the stored one is used. */
const PATIENCE = 4000;

self.addEventListener('install', (event) => {
  // The page and its files are only stored here, all together, so that they always fit.
  // A new version waits until all tabs with the old one are closed.
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([new Request('/', { cache: 'reload' }), ...FILES])),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => names.filter((name) => name.startsWith(PREFIX) && name !== CACHE))
      .then((old) => Promise.all(old.map((name) => caches.delete(name)))),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (request.mode === 'navigate' && pathname === '/') event.respondWith(openPage(request));
  else if (pathname.startsWith('/assets/')) event.respondWith(openFile(request));
});

async function stored(address) {
  const cache = await caches.open(CACHE);
  return cache.match(address, { ignoreVary: true });
}

async function openFile(request) {
  return (await stored(request)) ?? fetch(request);
}

/** The newest page if possible, so that everybody has the same version when playing together. */
async function openPage(request) {
  const network = fetch(request);
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE));
  const answer = await Promise.race([network, late]).catch(() => undefined);
  // A proxy may still answer while the website behind it is down.
  if (answer && answer.status < 500) return answer;
  return (await stored('/')) ?? network;
}
