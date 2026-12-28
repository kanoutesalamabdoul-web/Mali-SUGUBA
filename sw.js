// Mali Suguba : notifications même quand le site est fermé, et une page claire sans internet.
const HORS_LIGNE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#c84e00"><title>Mali Suguba</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;box-sizing:border-box;text-align:center;font:19px/1.4 system-ui,sans-serif;background:#fff7f0;color:#1f1a17}svg{width:110px;height:110px}h1{font-size:1.4rem;margin:8px 0 0}p{margin:0;max-width:300px}button{font:700 1.15rem system-ui;margin-top:10px;min-height:64px;min-width:250px;border:0;border-radius:18px;background:#c84e00;color:#fff}@media(prefers-color-scheme:dark){body{background:#141110;color:#f7f0eb}}</style>
<svg aria-hidden="true" viewBox="0 0 100 100"  xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="gms" x2="0" y2="1"><stop stop-color="#f07a1c"/><stop offset="1" stop-color="#b54200"/></linearGradient></defs><rect width="100" height="100" rx="24" fill="url(#gms)"/><g transform="translate(50 52) scale(.86) translate(-51 -52)"><path d="M15 68V34L32 54L49 34V59C49 75 87 77 87 61C87 48 62 53 62 41C62 30 78 28 84 34" fill="none" stroke="#fff" stroke-width="10.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="85" cy="35" r="8.5" fill="#ffc72c"/><circle cx="85" cy="35" r="3" fill="#b54200"/></g></svg><h1>📵 Pas de connexion internet</h1><p>Vérifiez vos données mobiles ou votre Wi-Fi. Votre panier est gardé.</p><button onclick="location.reload()">🔄 Réessayer</button>
<script>addEventListener("online",()=>location.reload())</script></html>`;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
// On prend toujours la page sur internet. Rien n'est gardé : pas de vieille version.
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).catch(() => new Response(HORS_LIGNE, {
    status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  })));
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
