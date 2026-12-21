// Vite supplies the exact public build files and cache version at build time.
const cacheName = "__CACHE_NAME__";
const assets = new Set(__STATIC_ASSETS__);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(["/", ...assets].map((path) => new Request(path, { cache: "reload" }))),
      ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("small-hours-") && name !== cacheName)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (origin !== location.origin || request.method !== "GET" || pathname.startsWith("/api/"))
    return;
  if (request.mode === "navigate" && (pathname === "/" || pathname.startsWith("/h/"))) {
    // The cached document contains no household data. All reads go to the server.
    event.respondWith(
      fetch(request).catch(
        async () => (await caches.match("/", { cacheName })) ?? Response.error(),
      ),
    );
  } else if (assets.has(pathname)) {
    // Match the same path we precached. Module requests may carry an Origin
    // header that was absent at install time, and the server varies by Origin.
    event.respondWith(
      caches.match(pathname, { cacheName }).then((response) => response ?? fetch(request)),
    );
  }
});
