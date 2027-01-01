// MedLens PWA Service Worker (build-stamped cache versioning)
try {
  importScripts("/sw-version.js");
} catch {
  // Fallback if sw-version.js is unavailable
}

const BUILD_ID = self.__MEDLENS_BUILD_HASH__ || "v2";
const STATIC_CACHE = `medlens-static-${BUILD_ID}`;

const PRECACHE_ASSETS = [
  "/offline",
  "/icon.svg",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/icons/apple-touch-icon.png",
  "/manifest.webmanifest",
];

const IMMUTABLE_NEXT_STATIC_PREFIX = "/_next/static/";
const PUBLIC_MEDIA_PREFIXES = ["/icons/", "/samples/"];
const PUBLIC_ROOT_ASSETS = new Set([
  "/hero-showcase.webp",
  "/logo-dark.webp",
  "/logo-light.webp",
  "/icon.svg",
  "/favicon.ico",
  "/manifest.webmanifest",
]);

// Install: precache offline fallback & immutable brand icons only (never App Router HTML)
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn("[MedLens SW] Pre-caching warning:", err);
      });
    })
  );
  // Safe to activate immediately: App Router HTML/RSC is network-only and /_next/static/ is content-hashed.
  self.skipWaiting();
});

// Allow client update banner to activate waiting service worker intentionally
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Activate: purge outdated caches from prior builds
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== STATIC_CACHE) {
            return caches.delete(name);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch: Network-only for App Router HTML/RSC, Cache-first strictly for /_next/static/
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Bypass non-GET requests, cross-origin requests, and API routes
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/sw.js" ||
    url.pathname === "/sw-version.js"
  ) {
    return;
  }

  // App Router HTML & RSC Flight payloads: Network-only (prevents ChunkLoadError & stale PHI)
  const isNavigation =
    request.mode === "navigate" ||
    request.headers.get("accept")?.includes("text/html") ||
    url.searchParams.has("_rsc");

  if (isNavigation) {
    if (request.mode === "navigate") {
      event.respondWith(
        fetch(request).catch(async () => {
          const offlineFallback = await caches.match("/offline");
          if (offlineFallback) return offlineFallback;
          return new Response(
            "<!doctype html><html><body><h1>Offline</h1><p>Reconnect to continue using MedLens.</p></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        })
      );
    }
    return;
  }

  // Immutable content-hashed Next.js static chunks: Cache-first
  if (url.pathname.startsWith(IMMUTABLE_NEXT_STATIC_PREFIX)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Static public media/icons: Stale-while-revalidate
  const isPublicAsset =
    PUBLIC_ROOT_ASSETS.has(url.pathname) ||
    PUBLIC_MEDIA_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));

  if (isPublicAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached || Response.error());
        return cached || networkFetch;
      })
    );
  }
});
