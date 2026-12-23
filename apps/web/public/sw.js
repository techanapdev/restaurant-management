// Service worker: keeps the POS shell usable offline.
// - Never touches /api (live data, auth) or other origins.
// - /_next/static: cache-first (content-hashed, immutable).
// - Page navigations: network-first, falling back to the last cached copy. Without a connection the
//   floor plan and checkout can't work, so they (and a POS page never opened here) go to the branch's
//   offline cash page.
// - "keep": fetch these pages and the files they need now, before the connection drops.
// - Cleared on sign-in/out via postMessage("clear-cache").
const CACHE = "rm-shell-v2";
const BRANCH_PAGE = /^(\/t\/[^/]+\/b\/[^/]+)\/(pos|floor|checkout|offline-cash)(?:\/([^/]+))?$/;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "clear-cache") event.waitUntil(caches.delete(CACHE));
  if (event.data && event.data.type === "keep" && Array.isArray(event.data.urls)) {
    event.waitUntil(Promise.all(event.data.urls.map((u) => keep(String(u)).catch(() => {}))));
  }
});

// Copies are made before the response is handed to the page: once it reads the body, clone() throws.
const put = (req, copy) => caches.open(CACHE).then((c) => c.put(req, copy));

/** Store a page and every script, style and font its HTML names. */
async function keep(path) {
  const url = new URL(path, self.location.origin);
  if (url.origin !== self.location.origin || !BRANCH_PAGE.test(url.pathname)) return;
  const res = await fetch(url.href, { credentials: "same-origin", headers: { Accept: "text/html" } });
  if (!res.ok || res.redirected) return; // a redirect is the login page
  const html = await res.clone().text();
  const cache = await caches.open(CACHE);
  const files = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) || []);
  // In the streamed page data, chunks are named without the prefix.
  for (const f of html.match(/static\/chunks\/[^"'\\\s<>)]+/g) || []) files.add(`/_next/${f}`);
  await Promise.all([...files].map(async (f) => {
    if (!(await cache.match(f))) await cache.add(f).catch(() => {});
  }));
  await cache.put(url.href, res);
}

async function offlinePage(req, url) {
  const [, branch, page, session] = url.pathname.match(BRANCH_PAGE) || [];
  if (branch && page === "offline-cash") {
    // The table asked for (?session=) is read in the browser: one copy of the page serves them all.
    return (await caches.match(req, { ignoreVary: true, ignoreSearch: true })) || Response.error();
  }
  const hit = await caches.match(req, { ignoreVary: true });
  if (!branch || (page === "pos" && hit)) return hit || Response.error();
  const target = `${self.location.origin}${branch}/offline-cash`;
  if (!(await caches.match(target, { ignoreVary: true, ignoreSearch: true }))) return hit || Response.error();
  return Response.redirect(target + (page === "checkout" && session ? `?session=${encodeURIComponent(session)}` : ""), 302);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) event.waitUntil(put(req, res.clone()));
        return res;
      })),
    );
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Only cache real pages, not redirects to /login.
          if (res.ok && !res.redirected) event.waitUntil(put(req, res.clone()));
          return res;
        })
        .catch(() => offlinePage(req, url)),
    );
  }
});
