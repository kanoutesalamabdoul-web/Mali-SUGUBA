// Mali Suguba : reçoit les notifications même quand le site est fermé.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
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
