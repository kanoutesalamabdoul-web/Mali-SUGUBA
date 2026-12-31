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
// ---- Notifications : seule la base (qui a la clé privée) peut envoyer ----
const SUPA = "https://ngujjhjfoqcjkhklbqwl.supabase.co/rest/v1/rpc/";
const PUBLIQUE = "sb_publishable_SYc9lkluiVb2d-4FJBLhnQ_fHHFHGaM";
const PUSH = /^(fcm\.googleapis\.com|android\.googleapis\.com|[a-z0-9-]+\.google\.com|([a-z0-9-]+\.)*(services\.mozilla|push\.apple|notify\.windows)\.com)$/;
const enc = new TextEncoder();
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const oct = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const coller = (...l) => {
  const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of l) { r.set(x, i); i += x.length; }
  return r;
};
const rpc = (f, corps) => fetch(SUPA + f, {
  method: "POST", body: JSON.stringify(corps),
  headers: { "content-type": "application/json", apikey: PUBLIQUE },
});
let clePub = null;
async function signature(pub, priv) {
  if (clePub !== pub) {
    const r = await rpc("cle_push", {});
    clePub = r.ok ? await r.json() : null;
  }
  if (!clePub || clePub !== pub) return null;
  const p = oct(pub);
  const jwk = { kty: "EC", crv: "P-256", x: b64(p.slice(1, 33)), y: b64(p.slice(33, 65)) };
  const alg = { name: "ECDSA", namedCurve: "P-256" }, sha = { name: "ECDSA", hash: "SHA-256" };
  const secrete = await crypto.subtle.importKey("jwk", { ...jwk, d: priv }, alg, false, ["sign"]);
  const ouverte = await crypto.subtle.importKey("jwk", jwk, alg, false, ["verify"]);
  const essai = crypto.getRandomValues(new Uint8Array(32));
  if (!await crypto.subtle.verify(sha, ouverte, await crypto.subtle.sign(sha, secrete, essai), essai)) return null;
  return (t) => crypto.subtle.sign(sha, secrete, enc.encode(t));
}
async function hkdf(sel, cle, info, n) {
  const k = await crypto.subtle.importKey("raw", cle, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sel, info }, k, n * 8));
}
async function chiffrer(texte, abo) {
  const client = oct(abo.p256dh);
  const paire = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const serveur = new Uint8Array(await crypto.subtle.exportKey("raw", paire.publicKey));
  const pc = await crypto.subtle.importKey("raw", client, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const commun = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: pc }, paire.privateKey, 256));
  const ikm = await hkdf(oct(abo.auth), commun, coller(enc.encode("WebPush: info\0"), client, serveur), 32);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const cle = await hkdf(sel, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(sel, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cle, "AES-GCM", false, ["encrypt"]);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, coller(enc.encode(texte), new Uint8Array([2]))));
  return coller(sel, new Uint8Array([0, 0, 16, 0, 65]), serveur, c);
}
async function notifier(request) {
  const non = (s) => new Response("", { status: s });
  try {
    const t = await request.text();
    if (t.length > 60000) return non(413);
    const { pub, priv, abos, data } = JSON.parse(t);
    const signer = await signature(String(pub), String(priv));
    if (!signer) return non(403);
    const texte = JSON.stringify(data).slice(0, 2000);
    const etats = await Promise.all(abos.slice(0, 20).map(async (a) => {
      try {
        const u = lireUrl(a.endpoint, PUSH);
        if (!u) return 0;
        const jwt = b64(enc.encode('{"typ":"JWT","alg":"ES256"}')) + "." + b64(enc.encode(JSON.stringify({
          aud: u.origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: "https://malisuguba.org" })));
        const r = await fetch(u, { method: "POST", body: await chiffrer(texte, a), signal: AbortSignal.timeout(8000),
          headers: { "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400",
            urgency: "high", authorization: "vapid t=" + jwt + "." + b64(await signer(jwt)) + ", k=" + pub } });
        if (r.status === 404 || r.status === 410) await rpc("oublier_push", { p_cle: a.cle });
        return r.status;
      } catch { return -1; }
    }));
    return Response.json({ etats });
  } catch { return non(400); }
}
// ---- Page du site : interdit de l'enfermer dans un faux site ----
async function page(request, env) {
  const r = await env.ASSETS.fetch(request);
  const rep = new Response(r.body, r);
  rep.headers.set("x-frame-options", "DENY");
  rep.headers.set("content-security-policy", "frame-ancestors 'none'");
  rep.headers.set("x-content-type-options", "nosniff");
  rep.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  rep.headers.set("permissions-policy", "geolocation=(self), camera=(), microphone=(self), payment=()");
  rep.headers.set("strict-transport-security", "max-age=31536000");
  return rep;
}
// ---- Photos des articles : /photos/BOUTIQUE/123.jpg (grande) ou /photos/BOUTIQUE/m-123.jpg (petite) ----
// Gardées par Cloudflare près des clients. Si la version légère n'existe pas encore, on donne la photo d'origine, gardée 10 minutes seulement.
const PHOTO = /^\/photos\/([0-9a-f-]{36})\/(m-)?(\d{10,16}\.jpg)$/;
const DOSSIER = "https://ngujjhjfoqcjkhklbqwl.supabase.co/storage/v1/object/public/photos/";
async function photo([, boutique, petite, nom], origine, ctx) {
  const cle = new Request(origine + "/photos/" + boutique + "/" + (petite || "") + nom);
  const garde = await caches.default.match(cle);
  if (garde) return garde;
  for (const essai of petite ? ["m-", "g-", ""] : ["g-", ""]) {
    let r;
    try { r = await fetch(DOSSIER + boutique + "/" + essai + nom, { signal: AbortSignal.timeout(15000) }); } catch { break; }
    if (!r.ok || !/^image\/(jpeg|png|webp)/.test(r.headers.get("content-type") || "")) { await r.body?.cancel(); continue; }
    const attente = petite ? essai !== "m-" : essai === "" && +r.headers.get("content-length") > 130000;
    const rep = new Response(r.body, { headers: {
      "content-type": r.headers.get("content-type"), "x-content-type-options": "nosniff",
      "cache-control": attente ? "public, max-age=600" : "public, max-age=31536000, immutable",
      ...(attente ? { "x-attente": "1" } : {}) } });
    ctx.waitUntil(caches.default.put(cle, rep.clone()));
    return rep;
  }
  return new Response("", { status: 404, headers: { "cache-control": "no-store" } });
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const rien = (s) => new Response("", { status: s, headers: { "cache-control": "public, max-age=600" } });
    if (url.pathname === "/notifier" && request.method === "POST") return notifier(request);
    const ph = PHOTO.exec(url.pathname);
    if (ph) return request.method === "GET" ? photo(ph, url.origin, ctx) : rien(405);
    if (/^\/index(%20| )3/i.test(url.pathname)) return Response.redirect(url.origin + "/", 301);
    if (env.ASSETS && (url.pathname === "/" || /^\/index/.test(url.pathname))) return page(request, env);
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
