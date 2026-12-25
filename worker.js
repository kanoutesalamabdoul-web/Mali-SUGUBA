// Mali Suguba : trouve l'image d'une vidéo TikTok ou Facebook à partir de son lien.
// Adresse : /apercu?u=LIEN. Aucun mot de passe ni clé secrète ici.
const PERMIS = /(^|\.)(tiktok\.com|facebook\.com|fb\.watch)$/;
const IMAGES = /(^|\.)(tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tiktokv\.com|muscdn\.com|byteimg\.com|ibyteimg\.com|fbcdn\.net|fbsbx\.com)$/;
const lireUrl = (t, permis) => {
  try {
    const u = new URL(t);
    return u.protocol === "https:" && !u.port && permis.test(u.hostname) ? u : null;
  } catch { return null; }
};
const demander = (u) => fetch(u, {
  redirect: "manual", signal: AbortSignal.timeout(8000),
  headers: { "user-agent": "MaliSuguba/1.0 (+https://malisuguba.org)", "accept-language": "fr" },
});
async function suivreLien(u) {
  for (let i = 0; i < 5; i++) {
    const r = await demander(u);
    if (r.status < 300 || r.status > 399) return { u, r };
    u = lireUrl(new URL(r.headers.get("location") || "", u).href, PERMIS);
    if (!u) return null;
  }
  return null;
}
async function trouverImage(u) {
  if (/tiktok\.com$/.test(u.hostname)) {
    if (!/\/(video|photo)\/\d+/.test(u.pathname)) {
      const s = await suivreLien(u);
      if (!s) return null;
      u = s.u;
    }
    const r = await demander("https://www.tiktok.com/oembed?url=" + encodeURIComponent(u.origin + u.pathname));
    return r.ok ? (await r.json()).thumbnail_url : null;
  }
  const s = await suivreLien(u);
  if (!s || !s.r.ok) return null;
  const page = (await s.r.text()).slice(0, 600000);
  const balise = (page.match(/<meta[^>]+property=["']og:image["'][^>]*>/i) || [])[0] || "";
  return ((balise.match(/content=["']([^"']+)/i) || [])[1] || "").replace(/&amp;/g, "&");
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const rien = (s) => new Response("", { status: s, headers: { "cache-control": "public, max-age=600" } });
    if (url.pathname !== "/apercu" || request.method !== "GET") return rien(404);
    const lien = lireUrl(url.searchParams.get("u") || "", PERMIS);
    if (!lien) return rien(400);
    const cle = new Request(url.origin + "/apercu?u=" + encodeURIComponent(lien.href));
    const garde = await caches.default.match(cle);
    if (garde) return garde;
    try {
      const image = lireUrl(await trouverImage(lien), IMAGES);
      if (!image) return rien(404);
      const r = await demander(image);
      const type = r.headers.get("content-type") || "";
      if (!r.ok || !/^image\/(jpeg|png|webp|avif|gif)/.test(type)) return rien(404);
      const rep = new Response(r.body, { headers: {
        "content-type": type, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
      ctx.waitUntil(caches.default.put(cle, rep.clone()));
      return rep;
    } catch { return rien(404); }
  },
};
