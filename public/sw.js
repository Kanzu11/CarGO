const SHELL_CACHE = "cargo-shell-v1";
const STATIC_CACHE = "cargo-static-v1";
const TILE_CACHE = "cargo-map-tiles-v1";
const MAX_TILE_ENTRIES = 500;

const SHELL_URLS = [
  "/",
  "/dispatch",
  "/manifest.webmanifest",
  "/maplibre-gl-worker.mjs",
  "/icons/192",
  "/icons/512",
];

const TILE_HOSTS = [
  "tiles.openfreemap.org",
  "basemaps.cartocdn.com",
  "services.arcgisonline.com",
  "s3.amazonaws.com",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([SHELL_CACHE, STATIC_CACHE, TILE_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const removeCount = keys.length - maxEntries;
    for (let i = 0; i < removeCount; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Ignore storage eviction failures
  }
}

async function cacheIfStorable(cacheName, request, response) {
  if (!response) return response;
  if (response.status === 200 || response.type === "opaque") {
    try {
      const cache = await caches.open(cacheName);
      await cache.put(request, response.clone());
      if (cacheName === TILE_CACHE) {
        void trimCache(TILE_CACHE, MAX_TILE_ENTRIES);
      }
    } catch {
      // Quota errors shouldn't break tile delivery
    }
  }
  return response;
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "WARM_URLS" || !Array.isArray(data.urls)) return;

  const work = (async () => {
    const cache = await caches.open(TILE_CACHE);
    for (const url of data.urls) {
      if (typeof url !== "string") continue;
      try {
        const hit = await cache.match(url);
        if (hit) continue;
        const res = await fetch(url, { mode: "cors" }).catch(() => fetch(url));
        await cacheIfStorable(TILE_CACHE, url, res);
      } catch {
        // Ignore individual offline tiles during pre-warming
      }
    }
  })();

  if (typeof event.waitUntil === "function") {
    event.waitUntil(work);
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  const isTileHost =
    TILE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)) &&
    !url.pathname.endsWith(".pmtiles");

  if (isTileHost) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => cacheIfStorable(TILE_CACHE, request, res))
          .catch(() => cached);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        return networkPromise;
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/maplibre-gl-worker.mjs" ||
    url.pathname.startsWith("/icons/")
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        return cacheIfStorable(STATIC_CACHE, request, res);
      }),
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => cacheIfStorable(SHELL_CACHE, request, res))
        .catch(async () => {
          const cache = await caches.open(SHELL_CACHE);
          return (await cache.match(request)) || (await cache.match("/"));
        }),
    );
  }
});
