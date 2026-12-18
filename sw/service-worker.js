/*
 * The service worker that lets Fishy be installed and played offline.
 *
 * `vite build` writes it to dist/sw.js and fills in BUILD: a version that
 * changes with every build, and every file the game needs. Installing caches
 * all of them, so the game plays offline from the first visit. A new build
 * installs a new cache and clears the old one.
 *
 * Pages are fetched from the network first, so a new version shows as soon as
 * the player is online; everything else comes from the cache first.
 */
const BUILD = { version: 'dev', files: ['/'] };
const CACHE = `fishy-${BUILD.version}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // Past the browser's own cache, so the page and the files it names match.
      .then((cache) =>
        cache.addAll(BUILD.files.map((file) => new Request(file, { cache: 'reload' }))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('fishy-') && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // The game is one page: offline, any page of the site opens the copy of
    // it cached with this build, which names the files cached beside it.
    event.respondWith(
      fetch(request).catch(() => caches.match('/').then((page) => page ?? Response.error())),
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => hit ?? fetch(request)),
  );
});
