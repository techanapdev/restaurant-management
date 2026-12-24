// Service worker: keeps the POS shell usable offline.
// - Never touches /api (live data, auth) or other origins.
// - /_next/static: cache-first (content-hashed, immutable).
// - Page navigations: network-first. Only the branch's work screens are kept on the device (dashboards hold
//   sales and customers); opening the app offline goes to the POS kept here, anything else to offline.html.
//   The kitchen display opens with the list it last had.
//   The floor plan and checkout can't work offline, so they (and a POS page never opened here) go to the
//   branch's offline cash page.
// - "keep": fetch these pages and the files they need now, before the connection drops.
// - Cleared on sign-in/out via postMessage("clear-cache").
const CACHE = "rm-shell-v4"; // offline.html names it too
const BASE = "rm-offline-v1"; // the offline page: not anyone's data, so signing out leaves it
const OFFLINE = "/offline.html";
const BRANCH_PAGE = /^(\/t\/[^/]+\/b\/[^/]+)\/(pos|floor|checkout|offline-cash|kitchen)(?:\/([^/]+))?$/;
const START = /^\/(home)?$/;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(BASE).then((c) => c.add(new Request(OFFLINE, { cache: "reload" }))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== BASE).map((k) => caches.delete(k))))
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

const lastResort = async () => (await caches.match(OFFLINE)) || Response.error();

/** The POS page kept for this device's branch, or its kitchen display on a screen that only has that. */
async function keptWork() {
  const keys = await (await caches.open(CACHE)).keys();
  const kept = (page) => keys.map((k) => new URL(k.url)).filter((u) => !u.search && (u.pathname.match(BRANCH_PAGE) || [])[2] === page).pop();
  return kept("pos") || kept("kitchen");
}

async function offlinePage(req, url) {
  // Where the installed app starts, and where that leads when online.
  if (START.test(url.pathname)) {
    const work = await keptWork();
    return work ? Response.redirect(work.href, 302) : lastResort();
  }
  const [, branch, page, session] = url.pathname.match(BRANCH_PAGE) || [];
  if (branch && (page === "offline-cash" || page === "kitchen")) {
    // One copy of the page serves every table (?session= is read in the browser) and station (it opens on all of them).
    return (await caches.match(req, { ignoreVary: true, ignoreSearch: true })) || lastResort();
  }
  const hit = await caches.match(req, { ignoreVary: true });
  if (!branch || (page === "pos" && hit)) return hit || lastResort();
  const target = `${self.location.origin}${branch}/offline-cash`;
  if (!(await caches.match(target, { ignoreVary: true, ignoreSearch: true }))) return hit || lastResort();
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
          // Real pages only, not redirects to /login.
          if (res.ok && !res.redirected && BRANCH_PAGE.test(url.pathname)) event.waitUntil(put(req, res.clone()));
          return res;
        })
        .catch(() => offlinePage(req, url)),
    );
  }
});
