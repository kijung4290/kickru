const CACHE_NAME = "kickru-edition-v50";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(["./", "./index.html", "./editor.css", "./editor.js", "./manager.css?v=6", "./manager.js?v=8", "./save-manager.js", "./arcade.css?v=10", "./arcade-modes.js?v=1", "./arcade.js?v=37", "./arcade-data.js?v=7", "./stadium.js?v=38", "./stadium-model.js?v=6", "./sound.js?v=1", "./vendor/three/three.min.js", "./vendor/three/BufferGeometryUtils.js", "./vendor/three/GLTFLoader.js", "./vendor/three/SkeletonUtils.js", "./match-crowd.webp", "./manifest.webmanifest"]).catch(() => {})
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/")) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
