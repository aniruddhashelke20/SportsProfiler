/*
 * CreaseOS service worker.
 *
 * Goals, deliberately conservative:
 *  - Make the app installable and let the shell open when fully offline
 *    (the attendance queue in lib/offline/queue.ts survives a full app close
 *    because the SW keeps the page reachable).
 *  - NEVER intercept anything dynamic or authenticated. We only touch
 *    same-origin GET requests for the app shell and static assets. Supabase
 *    API/auth calls are cross-origin and POSTs are ignored, so data always
 *    goes to the network — no stale auth/data served from cache.
 *
 * Strategy:
 *  - navigations (HTML): network-first, fall back to cache, then /offline.
 *  - same-origin static GET (_next/static, icons, manifest): stale-while-revalidate.
 *  - everything else: pass through to the network untouched.
 */
const VERSION = "v1";
const SHELL_CACHE = `creaseos-shell-${VERSION}`;
const ASSET_CACHE = `creaseos-assets-${VERSION}`;
const PRECACHE = ["/offline", "/manifest.webmanifest", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== ASSET_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/manifest.webmanifest" ||
    /\.(?:png|svg|ico|webp|woff2?)$/.test(url.pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return; // never cache mutations

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // never touch Supabase/other origins

  // App navigations: network-first with an offline fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(request, copy)).catch(() => {});
          return res;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match("/offline"))),
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(ASSET_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((res) => {
            if (res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});
