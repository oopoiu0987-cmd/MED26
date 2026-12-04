// Cache only the public application shell. Never cache Supabase, OAuth, or user data.
const BASE = new URL(self.registration.scope);
const PREFIX = `med26-shell-${encodeURIComponent(BASE.pathname)}-`;
const CACHE = `${PREFIX}v2`;
const INDEX = new URL("index.html", BASE).href;
const SHELL = [BASE.href, INDEX, new URL("manifest.webmanifest", BASE).href];
const MAX_ASSETS = 80;

async function storeResponse(cache, key, response) {
  await cache.put(key, response);
  const assets = (await cache.keys()).filter((request) =>
    new URL(request.url).pathname.startsWith(`${BASE.pathname}assets/`),
  );
  await Promise.all(assets.slice(0, Math.max(0, assets.length - MAX_ASSETS)).map((request) => cache.delete(request)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  // Do not skipWaiting: existing tabs must not switch bundles midway through an exam.
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) =>
      (name.startsWith(PREFIX) && name !== CACHE) ||
      // Remove the legacy cache that could contain private API responses.
      (BASE.pathname === "/MED26/" && name === "med26-shell-v1"),
    ).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

function cacheable(response) {
  return response.ok && !response.redirected && response.type !== "opaque" &&
    !/no-store|private/i.test(response.headers.get("cache-control") || "");
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== BASE.origin ||
      !url.pathname.startsWith(BASE.pathname) || url.search ||
      request.headers.has("authorization") || request.headers.has("range")) return;

  const relative = url.pathname.slice(BASE.pathname.length);
  const navigation = request.mode === "navigate";
  const shellDocument = relative === "" || relative === "index.html";
  const staticFile = relative === "manifest.webmanifest" ||
    /^brand\/[\w.-]+\.png$/.test(relative) ||
    /^assets\/[\w.-]+\.(?:js|css|woff2?|png|jpe?g|svg|webp)$/.test(relative);
  // OAuth / API paths are not offline pages. HashRouter routes request the shell only.
  if (!(navigation && shellDocument) && !staticFile) return;

  const immutableAsset = relative.startsWith("assets/");
  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    if (immutableAsset) {
      const cached = await cache?.match(request);
      if (cached) return cached;
    }
    try {
      const response = await fetch(request);
      const html = response.headers.get("content-type")?.includes("text/html");
      if (cache && cacheable(response) && (navigation ? html : !html)) {
        // Storage failure must not turn a successful network response into an error.
        event.waitUntil(storeResponse(cache, navigation ? INDEX : request, response.clone()).catch(() => {}));
      }
      return response;
    } catch {
      const cached = await cache?.match(navigation ? INDEX : request);
      // A missing JS/image/API resource must never receive HTML as its fallback.
      return cached || Response.error();
    }
  })());
});
