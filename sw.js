// Jardin à deux — service worker (appli installée).
// Version publiée (adresse fixe) : VERSION et la liste « fichiers.json » sont écrites par outils\jardin_publier.py.
//  - le code (html, js, css, json) est mis en cache à l'installation, dans un cache propre à la VERSION ;
//  - images et sons : cache partagé entre versions, rempli en fond après l'installation (le solo marche ensuite sans réseau) ;
//    un fichier modifié change d'empreinte et se retélécharge seul ;
//  - nouvelle publication = nouveau sw.js : le téléphone l'installe tout seul, appli.js recharge hors partie.
// Version servie par le PC (jardin.py, VERSION « dev ») : réseau d'abord, comme avant.
"use strict";
const VERSION = "2026.1206-a3e0fcd053";
const CODE = "jardin-code-" + VERSION, MEDIAS = "jardin-medias";
const SOCLE = ["hors-ligne.html", "appli/icone-192.png", "appli/icone-512.png", "img/titre.jpg"];
let LISTE = null;   // { version, fichiers: { "chemin": "empreinte" } }

const portee = () => self.registration.scope;
const abs = (p) => new URL(p, portee()).href;
function chemin(url) { const u = new URL(url); const s = new URL(portee()).pathname; return u.pathname.startsWith(s) ? decodeURIComponent(u.pathname.slice(s.length)) : null; }
const estCode = (p) => /\.(html|js|css|json)$/i.test(p);
const cleMedia = (p, h) => abs(p) + "?h=" + h;

async function lireListe() {
  if (LISTE || VERSION === "dev") return LISTE;
  try { const c = await caches.open(CODE); const r = await c.match(abs("fichiers.json")); if (r) LISTE = await r.json(); } catch (e) {}
  return LISTE;
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CODE);
    if (VERSION === "dev") {
      await Promise.all(SOCLE.map((u) => c.add(u).catch(() => {})));
      return self.skipWaiting();
    }
    const r = await fetch(abs("fichiers.json"), { cache: "reload" });
    if (!r.ok) throw new Error("liste");
    const liste = await r.clone().json();
    await c.put(abs("fichiers.json"), r);
    const code = Object.keys(liste.fichiers).filter(estCode);
    // tout le code doit arriver, sinon l'ancienne version reste en place (jamais un jeu à moitié à jour)
    await Promise.all(code.map(async (p) => { const x = await fetch(abs(p), { cache: "reload" }); if (!x.ok) throw new Error(p); await c.put(abs(p), x); }));
    const m = await caches.open(MEDIAS);
    await Promise.all(SOCLE.filter((p) => !estCode(p) && liste.fichiers[p]).map(async (p) => {
      const k = cleMedia(p, liste.fichiers[p]);
      if (!(await m.match(k))) { const x = await fetch(abs(p), { cache: "reload" }); if (x.ok) await m.put(k, x); }
    }));
    LISTE = liste;
    return self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter((k) => k.startsWith("jardin-") && k !== CODE && k !== MEDIAS).map((k) => caches.delete(k)));
    await self.clients.claim();
    remplir();   // en fond, sans bloquer
  })());
});

// images et sons : téléchargés un par un en fond, puis gardés (ménage des empreintes qui ne servent plus)
let remplissage = null;
function remplir() {
  if (remplissage) return remplissage;
  remplissage = (async () => {
    const liste = await lireListe(); if (!liste) return;
    const m = await caches.open(MEDIAS);
    const voulues = new Set();
    const medias = Object.entries(liste.fichiers).filter(([p]) => !estCode(p) && !/^appli\/lancement\//.test(p));
    for (const [p, h] of medias) voulues.add(cleMedia(p, h));
    for (const req of await m.keys()) if (!voulues.has(req.url)) await m.delete(req);
    for (const [p, h] of medias) {
      const k = cleMedia(p, h);
      if (await m.match(k)) continue;
      try { const x = await fetch(abs(p), { cache: "reload" }); if (x.ok) await m.put(k, x); } catch (e) { break; }   // plus de réseau : on reprendra plus tard
    }
  })().finally(() => { remplissage = null; });
  return remplissage;
}
self.addEventListener("message", (e) => { if (e.data === "remplir") e.waitUntil(remplir()); });

function horsLigne() {
  return caches.match(abs("hors-ligne.html"))
    .then((r) => r || new Response("<h1>Le jardin ne répond pas.</h1>", { headers: { "Content-Type": "text/html; charset=utf-8" } }));
}

async function servirPublie(req, p) {
  const liste = await lireListe();
  if (!liste) return null;
  if (req.mode === "navigate" && (p === "" || p === "index.html")) p = "index.html";
  const h = liste.fichiers[p];
  if (!h) return null;
  if (estCode(p)) {
    const r = await caches.match(abs(p), { cacheName: CODE, ignoreSearch: true });
    if (r) return r;
    return fetch(req);
  }
  const m = await caches.open(MEDIAS);
  const k = cleMedia(p, h);
  const r = await m.match(k);
  if (r) return r;
  const x = await fetch(abs(p));
  if (x.ok) m.put(k, x.clone()).catch(() => {});
  return x;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes("/api/")) return;   // réseau pur
  if (req.headers.get("range")) return;                                                // sons lus par morceaux : réseau
  if (VERSION !== "dev") {
    const p = chemin(req.url);
    if (p === null) return;
    e.respondWith(servirPublie(req, p).then((r) => r || fetch(req)).catch(() => (req.mode === "navigate" ? horsLigne() : Response.error())));
    return;
  }
  if (req.mode === "navigate") {
    // une page : réseau d'abord ; jardin injoignable ou réponse d'erreur (tunnel mort = page Cloudflare 5xx, autre jeton = 404) -> hors-ligne
    e.respondWith(fetch(req).then((r) => (r.ok || r.type === "opaqueredirect" ? r : horsLigne())).catch(horsLigne));
    return;
  }
  // fichiers du jeu : réseau d'abord, copie gardée pour un secours sans réseau.
  // cache: "no-cache" : le navigateur revérifie toujours auprès du jardin (sinon son cache HTTP gardait un vieux jeu.js jusqu'à 1 h)
  const neuf = /\.(js|css|json|html)$/i.test(url.pathname) ? fetch(req, { cache: "no-cache" }) : fetch(req);
  e.respondWith(neuf.then((r) => {
    if (r.ok && r.type === "basic") { const copie = r.clone(); caches.open(CODE).then((c) => c.put(req, copie)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(req).then((r) => r || Response.error())));
});
