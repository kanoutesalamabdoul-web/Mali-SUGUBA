// Mali Suguba : notifications même quand le site est fermé, et une page claire sans internet.
const HORS_LIGNE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#c84e00"><title>Mali Suguba</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;box-sizing:border-box;text-align:center;font:19px/1.4 system-ui,sans-serif;background:#fff7f0;color:#1f1a17}svg{width:110px;height:110px}h1{font-size:1.4rem;margin:8px 0 0}p{margin:0;max-width:300px}button{font:700 1.15rem system-ui;margin-top:10px;min-height:64px;min-width:250px;border:0;border-radius:18px;background:#c84e00;color:#fff}@media(prefers-color-scheme:dark){body{background:#141110;color:#f7f0eb}}</style>
<svg aria-hidden="true" viewBox="0 0 100 100"  xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gms" x2="0" y2="1"><stop stop-color="#f07a1c"/><stop offset="1" stop-color="#b54200"/></linearGradient></defs><rect width="100" height="100" rx="24" fill="url(#gms)"/><g transform="translate(50 52) scale(.86) translate(-51 -52)"><path d="M15 68V34L32 54L49 34V59C49 75 87 77 87 61C87 48 62 53 62 41C62 30 78 28 84 34" fill="none" stroke="#fff" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="85" cy="35" r="8.5" fill="#ffc72c"/><circle cx="85" cy="35" r="3" fill="#b54200"/></g></svg><h1>📵 Pas de connexion internet</h1><p>Vérifiez vos données mobiles ou votre Wi-Fi. Votre panier est gardé.</p><button onclick="location.reload()">🔄 Réessayer</button>
<script>addEventListener("online",()=>location.reload())</script></html>`;
// La page et ses dessins sont gardés dans le téléphone : le site s'ouvre tout de suite, même avec un réseau faible.
// À chaque ouverture, on cherche la nouvelle version derrière et on prévient la page. Prix, stocks et commandes ne sont jamais gardés ici.
const GARDE = "ms-page-1", FIXES = ["/supabase.js?v=2.45.4", "/marches.webp?v=1", "/logo.png"];
const bonne = (r) => r && r.status === 200 && !r.redirected;
async function nouvelle() {
  const c = await caches.open(GARDE), avant = await c.match("/");
  const r = await fetch("/", { cache: "no-cache" });
  if (!bonne(r) || !/^text\/html/.test(r.headers.get("content-type") || "")) return r;
  const texte = await r.clone().text();
  if (!texte.includes("VERSION=") || !texte.trimEnd().endsWith("</html>")) return r;
  const change = avant && (await avant.text()) !== texte;
  await c.put("/", r.clone());
  if (change) for (const x of await self.clients.matchAll({ type: "window" })) x.postMessage({ maj: true });
  return r;
}
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(GARDE).then((c) => Promise.all(FIXES.map((u) => fetch(u).then((r) => bonne(r) && c.put(u, r)).catch(() => {}))))
    .then(nouvelle).catch(() => {}));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("ms-page-") && k !== GARDE) await caches.delete(k);
  await self.clients.claim();
})()));
const horsLigne = () => new Response(HORS_LIGNE, {
  status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
});
// Les photos des articles déjà vues restent dans le téléphone (400 au plus). Une photo « en attente » de sa version légère est redemandée derrière.
const PHOTOS = "ms-photos-1", PLACES = 400;
async function photoGardee(e, cle) {
  const c = await caches.open(PHOTOS), g = await c.match(cle);
  const chercher = async () => {
    const r = await fetch(cle);
    if (bonne(r) && /^image\//.test(r.headers.get("content-type") || "")) {
      const k = r.clone();
      e.waitUntil((async () => {
        await c.put(cle, k);
        const l = await c.keys();
        for (const x of l.slice(0, Math.max(0, l.length - PLACES))) await c.delete(x);
      })().catch(() => {}));
    }
    return r;
  };
  if (g) {
    if (g.headers.get("x-attente")) e.waitUntil(chercher().catch(() => {}));
    return g;
  }
  return chercher();
}
self.addEventListener("fetch", (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== "GET" || u.origin !== self.location.origin) return;
  if (q.mode === "navigate") {
    if (u.pathname !== "/") return e.respondWith(fetch(q).catch(horsLigne));
    const reseau = nouvelle();
    e.waitUntil(reseau.catch(() => {}));
    return e.respondWith(caches.match("/", { cacheName: GARDE }).then((g) => g || reseau).catch(horsLigne));
  }
  if (/^\/photos\/[\w-]+\/(m-)?\d+\.jpg$/.test(u.pathname) && !u.search) return e.respondWith(photoGardee(e, u.pathname));
  const cle = u.pathname + u.search;
  if (FIXES.includes(cle)) e.respondWith((async () => {
    const c = await caches.open(GARDE), g = await c.match(cle);
    if (g) return g;
    const r = await fetch(q);
    if (bonne(r)) { const k = r.clone(); e.waitUntil(c.put(cle, k)); }
    return r;
  })());
});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.titre || "Mali Suguba", {
    body: d.texte || "Vous avez du nouveau.", icon: "/logo.png", lang: "fr",
    vibrate: [200, 100, 200], data: { url: d.url || "/" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const l = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const c = l.find((x) => new URL(x.url).origin === url.origin);
    if (c) { await c.focus(); c.postMessage({ v: url.searchParams.get("v") }); return; }
    await self.clients.openWindow(url.href);
  })());
});
