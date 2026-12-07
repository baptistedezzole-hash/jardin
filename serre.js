// Jardin à deux — la serre commune : progression partagée par le couple, entre les parties.
// État gardé dans le téléphone et partagé à deux par les relais (serre-local.js, sans PC) ; catalogue dans serre-catalogue.json.
// Branchements dans jeu.js : nouvelleSim -> Serre.depart(sim) ; finir -> Serre.gagner(S) ; majFin -> Serre.majFin(V).
// Récompenses de fin de niveau (progression) : Serre.recompenses(f) — voir « récompenses de fin de niveau » plus bas.
"use strict";
(function () {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const CLE_STADE = "jardin-serre-stade", CLE_ETAT = "jardin-serre-etat";
  const Z = { dispo: false, e: null, cat: null, ouvert: false, onglet: "jardin", rayon: "bonus", occupe: false, vFin: -1,
    jardin: null, jOff: false, filVu: -1, fetes: new Set(), semisPot: -1, outil: "main", vise: -1, tTouche: 0 };
  // jardin vivant (pots plantés, soins à deux) : logique ici ; rendu provisoire dans l'onglet « jardin » du panneau
  // identité de ce téléphone pour la présence et l'arrosage à deux (par onglet : deux onglets = deux jardiniers)
  const MOI = (() => { let m = null; try { m = sessionStorage.getItem("jardin-serre-moi"); } catch (e) {}
    if (!m || !/^[A-Za-z0-9-]{4,24}$/.test(m)) { m = "j-" + Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem("jardin-serre-moi", m); } catch (e) {} }
    return m; })();
  const COULEUR = ["#ff8fb1", "#7fe6e0", "#ffd54a", "#c9a0ff", "#9be36a"][[...MOI].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 5];
  let ov, cv, ctx, fx, fctx, cw = 0, ch = 0, dpr = 1, raf = 0, tPrec = 0;
  const A = { sf: 0, cible: 0, fill: 0, balai: -1, lueur: 0, parts: [], vols: [], pousses: {}, saut: {} };
  const IMGS = {};   // fond vu du dessus, objets du décor et papillons (visuels ChatGPT détourés)

  // ------------------------------------------------------------ outils
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, f) => a + (b - a) * f;
  const doux = (f) => { f = clamp(f, 0, 1); return f * f * (3 - 2 * f); };
  function hex(c) { c = c.replace("#", ""); return [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16)); }
  function mix(a, b, f) { const x = hex(a), y = hex(b); return "rgb(" + x.map((v, i) => Math.round(lerp(v, y[i], clamp(f, 0, 1)))).join(",") + ")"; }
  function rgba(c, a) { const x = hex(c); return `rgba(${x[0]},${x[1]},${x[2]},${a})`; }
  function hasard(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  const el = (tag, cls, html) => { const d = document.createElement(tag); if (cls) d.className = cls; if (html != null) d.innerHTML = html; return d; };
  function img(k) { try { return typeof IMG !== "undefined" ? IMG["p-" + k] : null; } catch (e) { return null; } }
  function son(n) { try { if (window.Sons) Sons.jouer(n); } catch (e) {} }

  // ------------------------------------------------------------ données
  const arts = () => (Z.cat && Z.cat.articles) || [];
  const art = (id) => arts().find(a => a.id === id);
  const a_ = (id) => !!(Z.e && (Z.e.debloques || []).includes(id));
  const possede = (a) => !a.cout || a_(a.id);
  const stades = () => (Z.cat && Z.cat.stades) || [{ min: 0, nom: "Petite serre" }];
  function choix(empl) { const id = Z.e && Z.e.choix && Z.e.choix[empl]; return art(id) || arts().find(a => a.emplacement === empl && !a.cout) || { couleur: empl === "pot" ? "#c8693a" : "#ffd27a", id: "" }; }
  // plantes de la serre (graines + variantes débloquées), dans l'ordre du catalogue
  function plantesSerre() { return arts().filter(a => a.rayon === "plantes" && a_(a.id)); }

  // gain d'une partie : identique à calcul_gain() de serre_serveur.py
  function gainPartie(gagne, vague, coeurs) {
    vague = clamp(Math.floor(vague || 1), 1, 10); coeurs = clamp(Math.floor(coeurs || 0), 0, 10);
    let n = 5 + 2 * (gagne ? 10 : vague - 1);
    if (gagne) n += 10 + 2 * coeurs;
    return Math.min(60, n);
  }

  // la serre vit dans le téléphone (serre-local.js) : mêmes réponses que l'ancien serveur, sans réseau ni PC
  async function api(chemin, corps) {
    try {
      const j = await SerreLocal.requete(chemin, corps);
      if (j && j.etat) recu(j.etat);
      else if (!corps && j && typeof j.graines === "number") recu(j);   // lecture : l'état lui-même
      return j;
    } catch (e) {
      if (e && e.etat) recu(e.etat);
      throw e;
    }
  }
  function recu(e) {
    if (!e || typeof e !== "object") return;
    const avant = Z.e;
    Z.e = e; Z.dispo = true;
    try { localStorage.setItem(CLE_ETAT, JSON.stringify(e)); } catch (x) {}
    if (e.jardin) majJardin(e.jardin);   // présence et fil changent sans que « v » bouge : toujours traités
    if (!avant || avant.v !== e.v) { majBouton(); if (Z.ouvert) { majPanneau(); nouveauStade(); setTimeout(() => { suiteRevele(false); majBadge(); }, 400); } }
    else if (Z.ouvert && Z.onglet === "jardin") majPanneau();
  }
  async function rafraichir() {
    try { await api(""); } catch (e) { if (e.code === 404) { Z.dispo = false; majBouton(); } }
  }
  async function charger() {
    try { Z.cat = await (await fetch("serre-catalogue.json", { cache: "no-store" })).json(); } catch (e) { Z.cat = null; }
    if (!Z.cat) return;
    try { const v = JSON.parse(localStorage.getItem(CLE_ETAT) || "null"); if (v && !Z.e) Z.e = v; } catch (e) {}
    SerreLocal.catalogue(Z.cat);
    SerreLocal.ecouter(recu);   // fusion venue de l'autre téléphone, récompense, etc.
    await rafraichir();
    const charge = (cle, src) => { const im = new Image(); im.onload = () => { IMGS[cle] = im; flouCle = ""; }; im.src = src; };
    charge("fond", "img/serre/fond-dessus.jpg");
    ["arrosoir", "brouette", "hortensia-rose", "hortensia-violet", "lierre-blanc", "pensees"].forEach(n => charge(n, "img/serre/obj-" + n + ".png"));
    [1, 2, 3].forEach(n => charge("papillon" + n, "img/decor/papillon-" + n + ".png"));
    ["o-bonsai", "o-nainchance", "o-cloche"].forEach(n => charge(n, "img/" + n + ".png"));
  }

  // ------------------------------------------------------------ dans la partie
  function depart(s) {
    s.partie = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    const e = Z.e; if (!e || !Z.cat) return;
    let nectar = 0, coeurs = 0, relance = 0;
    arts().forEach(a => {
      if (!a.effet || !a_(a.id)) return;
      const f = a.effet;
      if (f.nectar) nectar += f.nectar;
      if (f.coeurs) coeurs += f.coeurs;
      if (f.relance) relance += f.relance;
      if (f.graine && PLANTES[f.graine] && !s.deb.includes(f.graine)) s.deb.push(f.graine);
      if (f.palier && PLANTES[f.palier]) s.rg.pal[f.palier] = Math.max(s.rg.pal[f.palier] || 0, 1);
    });
    nectar += bonusJardin();   // plantes mûres et arrosées de la serre (plafonné côté serveur)
    // 07/12 : plantes nées dans la serre (formes rares, déjà étoilées) et améliorations choisies à leur maturité
    const am = e.amel || {}, venues = [];
    Object.entries(am.formes || {}).forEach(([k, pal]) => {
      if (!PLANTES[k]) return;
      if (!s.deb.includes(k)) s.deb.push(k);
      if (k !== "tournesol") s.rg.pal[k] = Math.max(s.rg.pal[k] || 0, clamp(pal | 0, 1, 3));
      const f = forme(k); venues.push(f.nom + " " + "★".repeat(k === "tournesol" ? 1 : clamp(pal | 0, 1, 3)));
    });
    nectar += am.nectar || 0; coeurs += am.coeurs || 0;
    s.nectar += nectar; s.coeurs += coeurs; s.rg.offerte = relance;
    s.serreVenues = venues;
    if (venues.length) setTimeout(() => {
      try { if (typeof S !== "undefined" && S === s && typeof ev === "function") ev("bandeau", { txt: "De la serre : " + venues.join(", "), petit: true }); } catch (x) {}
    }, 1600);
  }
  // forme rare d'une espèce (née dans la serre) : nom, teinte, texte
  function forme(k) {
    const f = ((Z.cat && Z.cat.formes) || []).find(x => x.k === k);
    return f || { k, nom: (semi(k) || { nom: k }).nom, teinte: "", texte: "" };
  }

  // ------------------------------------------------------------ jardin vivant : données et soins à deux
  const regJ = () => (Z.cat && Z.cat.jardin) || {};
  const semis = () => (Z.cat && Z.cat.semis) || [];
  const semi = (k) => semis().find(s => s.k === k);
  const pots = () => (Z.jardin && Z.jardin.pots) || [];
  const pot = (i) => pots()[i] || null;
  function bonusJardin() { const j = Z.e && Z.e.jardin; return (j && !Z.jOff && j.bonus) || 0; }
  function majJardin(j) {
    Z.jardin = j;
    const fil = j.fil || [];
    if (Z.filVu < 0) { Z.filVu = Math.max(0, j.n || 0); fil.forEach(f => f.duo && Z.fetes.add(f.n)); return; }   // première réception : rien à rejouer
    fil.forEach(f => {
      if (f.n <= Z.filVu) return;
      if (f.qui !== MOI) rejouer(f);
      if (f.duo && !Z.fetes.has(f.n)) { Z.fetes.add(f.n); feter(f); }
    });
    Z.filVu = Math.max(Z.filVu, j.n || 0);
  }
  // l'autre agit : on le voit et on l'entend en direct (pot qui saute, son de l'outil)
  const journal = [];   // ce qu'on a vu faire l'autre (et les fêtes à deux), pour les tests
  function rejouer(f) {
    journal.push({ a: f.a, i: f.i, qui: f.qui }); if (journal.length > 40) journal.shift();
    const sons = { planter: "planter", arroser: "arrosoir", tailler: "pelle", chasser: "croc", poser: "brouette", toucher: "touche" };
    if (sons[f.a]) son(sons[f.a]);
    if (f.i != null) { secouer(f.i, "autre"); const p = posPot(f.i); if (p) etincelles(p[0], p[1], 5, f.a === "arroser" ? "#8fd3ff" : "#bff7c4"); }
  }
  // arrosage à deux sur le même pot : petite fête des deux côtés
  function feter(f) {
    journal.push({ a: "duo", i: f.i, qui: f.qui }); if (journal.length > 40) journal.shift();
    son("combo"); vibrer([15, 30, 15]);
    const p = f.i != null ? posPot(f.i) : null;
    if (p) etincelles(p[0], p[1], 14, "#ff8fb1");
    if (f.i != null) secouer(f.i, "duo");
  }
  function posPot(i) { const b = Z.ouvert && bac(i); return b ? [b.x + b.w / 2, b.y + b.h / 2] : null; }
  function secouer(i, cls) {
    const t = ov && ov.querySelector(`.tuile[data-pot="${i}"]`); if (!t) return;
    A.saut[i] = Z.t || 0;
    t.classList.remove("hop", cls); void t.offsetWidth; t.classList.add("hop", cls);
    setTimeout(() => t.classList.remove(cls), 900);
  }
  async function actionJ(a, corps, i) {
    if (Z.jOff) return false;
    Z.vise = i == null ? -1 : i; Z.tTouche = Date.now();
    try { await api("/" + a, Object.assign({ qui: MOI }, corps)); return true; }
    catch (e) { if (e.code === 404) { Z.jOff = true; majPanneau(); } else erreurJ(i, e.message); return false; }
  }
  function erreurJ(i, msg) {
    const t = i != null && ov && ov.querySelector(`.tuile[data-pot="${i}"]`);
    if (t) { t.classList.remove("non"); void t.offsetWidth; t.classList.add("non"); }
    erreur(msg || "Pas possible pour l'instant."); vibrer([20, 40, 20]);
  }
  async function semer(i, k) {
    const ok = await actionJ("planter", { pot: i, k }, i);
    if (ok) { son("planter"); vibrer(25); Z.semisPot = -1; Z.onglet = "jardin"; majPanneau(); secouer(i, "neuve"); try { if (window.PlantesAnim) PlantesAnim.ev("pose", "serre-" + i); } catch (e) {} }
    return ok;
  }
  async function arroser(i) {
    const p = pot(i); if (!p || !p.k) { erreurJ(i, "Rien à arroser ici."); return false; }
    const ok = await actionJ("arroser", { pot: i }, i); if (ok) { son("arrosoir"); secouer(i, "eau"); } return ok;
  }
  async function tailler(i) {
    const p = pot(i); if (!p || !p.taille) { erreurJ(i, "Rien à tailler pour l'instant."); return false; }
    const ok = await actionJ("tailler", { pot: i }, i); if (ok) { son("pelle"); secouer(i, "neuve"); } return ok;
  }
  async function chasser(i) {
    const p = pot(i); if (!p || !p.nu) { erreurJ(i, "Pas de nuisible ici."); return false; }
    const ok = await actionJ("chasser", { pot: i }, i); if (ok) { son("croc"); vibrer(30); secouer(i, "neuve"); } return ok;
  }
  async function poser(id, x, y) {
    const a = art(id); if (!a || !a.pose || !a_(id)) { erreur("Pas encore débloqué."); return false; }
    const ok = await actionJ("poser", { id, x: clamp(+x || 0, .02, .98), y: clamp(+y || 0, .08, .98) });
    if (ok) son("brouette"); return ok;
  }
  // position d'une déco : celle posée à deux (serveur), sinon celle du catalogue
  function placeDeco(id) { const d = Z.e && Z.e.deco && Z.e.deco[id], a = art(id) || {}; return d ? { x: d.x, y: d.y } : { x: a.x, y: a.y }; }
  // toucher un pot avec l'outil courant ; « main » = le geste le plus utile (semer, chasser, tailler, arroser, ou la plante réagit)
  function toucherPot(i) {
    const p = pot(i); erreur(""); Z.vise = i; Z.tTouche = Date.now();
    if (!p) return Promise.resolve(false);
    if (Z.outil === "arrosoir") return arroser(i);
    if (Z.outil === "secateur") return tailler(i);
    if (!p.k) { Z.semisPot = i; majPanneau(); son("clic"); return Promise.resolve(true); }
    if (p.nu) return chasser(i);
    if (p.taille) return tailler(i);
    if (p.p < 1 || p.eau < (regJ().soif || .25) + .3) return arroser(i);
    const d = dons().find(x => x.k === p.k); if (d && !R.ouvert) { R.tard = false; montrerDon(d); return Promise.resolve(true); }   // mûre avec un don à choisir
    son("touche"); secouer(i, "neuve"); return Promise.resolve(true);   // mûre et désaltérée : elle se balance au toucher
  }
  // présence : l'autre voit où on touche (toutes les 600 ms quand la serre est ouverte)
  let tPres = 0, presEnCours = false;
  async function presence(part) {
    if (Z.jOff || !Z.dispo || presEnCours) return;
    presEnCours = true;
    const corps = { qui: MOI, x: 0, y: 0, o: Z.outil, c: COULEUR, vu: Date.now() - Z.tTouche < 3000 };
    const bv = Z.vise >= 0 && Z.vise < pots().length && cw > 0 && bac(Z.vise);
    if (bv) { corps.x = clamp((bv.x + bv.w / 2) / cw, 0, 1); corps.y = clamp((bv.y + bv.h / 2) / ch, 0, 1); }
    if (part) corps.part = true;
    try { await api("/presence", corps); } catch (e) { if (e.code === 404) Z.jOff = true; }
    presEnCours = false;
  }
  setInterval(() => { if (Z.ouvert && !document.hidden && Date.now() - tPres >= 600) { tPres = Date.now(); presence(false); } }, 300);
  function autres() { const j = Z.jardin; if (!j || !j.pres) return []; return Object.entries(j.pres).filter(([q, p]) => q !== MOI && j.t - p.t < 4).map(([q, p]) => Object.assign({ qui: q }, p)); }

  // relance offerte : la première relance de la partie ne coûte rien
  if (typeof Rogue !== "undefined" && Rogue.relancer && Rogue.vue) {
    const relOrig = Rogue.relancer, vueOrig = Rogue.vue;
    Rogue.relancer = function (S, tirage) {
      if (!S || !S.rg || !(S.rg.offerte > 0) || S.ph !== "recompense") return relOrig.call(Rogue, S, tirage);
      const c = vueOrig.call(Rogue, S).rl, rl = S.rg.rl;
      S.nectar += c;
      relOrig.call(Rogue, S, tirage);
      if (S.rg.rl > rl) { S.rg.rl--; S.rg.offerte--; } else S.nectar -= c;
    };
    Rogue.vue = function (S) { const v = vueOrig.call(Rogue, S); if (S && S.rg && S.rg.offerte > 0) v.rl = 0; return v; };
  }

  // ------------------------------------------------------------ récompenses de fin de niveau (point d'accroche pour la progression)
  // Serre.recompenses(f) : f(info) -> [{ cle, n }] (ou un seul objet, ou rien). Appelée à chaque fin de partie, chez l'hôte comme
  //   chez l'invité, avec info = { partie, gagne, vague, coeurs, niveau, etoiles, avant, mieux, debloque } (niveau = id de jeu\niveaux.js,
  //   etoiles/avant/mieux/debloque = S.nv.res). Chaque cle n'est comptée qu'UNE fois dans la serre commune (ex. "nv-printemps-3e") :
  //   rejouer un niveau ne redonne pas la même récompense. Les graines s'ajoutent au « +N » de l'écran de fin.
  // Serre.recompense(cle, n) : ajoute directement n graines une seule fois (même règle).
  const fRecomp = [];
  function infoFin(o) {
    const nv = o.nv || {}, r = nv.res || {};
    return { partie: o.partie || "", gagne: o.gagne, vague: o.vague, coeurs: o.coeurs, niveau: nv.id || null,
      etoiles: r.e || 0, avant: r.avant || 0, mieux: !!r.mieux, debloque: r.debloque || null };
  }
  function listeRecomp(info) {
    const l = [];
    fRecomp.forEach(f => { try { const r = f(info); (Array.isArray(r) ? r : r ? [r] : []).forEach(x => { if (x && x.cle && +x.n > 0) l.push({ cle: String(x.cle), n: Math.floor(+x.n) }); }); } catch (e) {} });
    return l;
  }
  function recompense(cle, n) { if (!cle || !(+n > 0) || !window.SerreLocal) return false; SerreLocal.gain("rc-" + cle, Math.floor(+n), { parties: 0 }); return true; }
  const recuesFin = new Set();
  function donnerRecomp(info) { listeRecomp(info).forEach(x => { if (!recuesFin.has(x.cle)) { recuesFin.add(x.cle); recompense(x.cle, x.n); } }); }

  const envoyees = new Set();
  function gagner(S) {
    if (!S || !S.partie || envoyees.has(S.partie) || !Z.dispo) return;
    envoyees.add(S.partie);
    api("/gain", { partie: S.partie, gagne: S.fin === "gagne", vague: S.stats ? S.stats.vague : S.v, coeurs: Math.max(0, S.coeurs) }).catch(() => {});
    // les étoiles du niveau sont notées juste après (niveaux.js enveloppe finir) : on attend la fin du tour
    setTimeout(() => donnerRecomp(infoFin({ partie: S.partie, gagne: S.fin === "gagne", vague: S.stats ? S.stats.vague : S.v, coeurs: Math.max(0, S.coeurs), nv: S.nv })), 0);
  }

  // écran de fin : « +N graines » (calculé ici, comme le serveur : l'invité voit le même nombre)
  function majFin(V) {
    const fin = document.querySelector("#ecranFin");
    if (!fin) return;
    let g = fin.querySelector("#finGraines");
    if (!g) {
      g = el("div", "finGraines"); g.id = "finGraines";
      const bt = document.querySelector("#btRejouer");
      const rang = el("div", "finBoutons");
      bt.parentNode.insertBefore(g, bt); bt.parentNode.insertBefore(rang, bt); rang.appendChild(bt);
      const bs = el("button", "gros vert btSerreFin", `${potIco()}<span>La serre</span>`); bs.id = "btSerreFin";
      bs.onclick = () => ouvrir();
      rang.appendChild(bs);
    }
    const ok = Z.dispo && Z.cat;
    g.classList.toggle("cache", !ok);
    fin.querySelector("#btSerreFin").classList.toggle("cache", !ok);
    if (!ok) return;
    const st = V.st || {};
    const info = infoFin({ gagne: V.fin === "gagne", vague: st.vague || V.v, coeurs: V.co, nv: V.nv });
    const n = gainPartie(info.gagne, info.vague, info.coeurs) + listeRecomp(info).reduce((s, x) => s + x.n, 0);
    donnerRecomp(info);   // l'invité reçoit aussi les récompenses (comptées une seule fois dans la serre commune)
    g.innerHTML = `<span class="plus">+<b>0</b></span><span class="graine grosse"></span>`;
    const b = g.querySelector("b"), t0 = performance.now();
    g.classList.remove("pop"); void g.offsetWidth; g.classList.add("pop");
    (function compte(t) { const f = clamp((t - t0 - 350) / 900, 0, 1); b.textContent = Math.round(n * doux(f)); if (f < 1) requestAnimationFrame(compte); })(t0);
    setTimeout(rafraichir, 1500);
  }

  // ------------------------------------------------------------ petites images (pots, lumières) pour les tuiles
  const icoCache = {};
  function icoPot(a) {
    if (icoCache[a.id]) return icoCache[a.id];
    const c = document.createElement("canvas"); c.width = 120; c.height = 120;
    const x = c.getContext("2d");
    dessinerPot(x, 60, 104, 70, 62, a, 0);
    terreEtPousse(x, 60, 104 - 62, 70, 0.9, 0, 3);
    return (icoCache[a.id] = c.toDataURL());
  }
  function icoLum(a) {
    if (icoCache[a.id]) return icoCache[a.id];
    const c = document.createElement("canvas"); c.width = 120; c.height = 120;
    const x = c.getContext("2d");
    x.strokeStyle = "#3a2a1a"; x.lineWidth = 3; x.beginPath(); x.moveTo(4, 30); x.quadraticCurveTo(60, 62, 116, 30); x.stroke();
    [[24, 40], [60, 47], [96, 40]].forEach(([px, py], i) => {
      const g = x.createRadialGradient(px, py + 14, 2, px, py + 14, 30); g.addColorStop(0, rgba(a.couleur, .85)); g.addColorStop(1, rgba(a.couleur, 0));
      x.fillStyle = g; x.beginPath(); x.arc(px, py + 14, 30, 0, 7); x.fill();
      x.fillStyle = "#4a3a28"; x.fillRect(px - 4, py, 8, 7);
      x.fillStyle = mix(a.couleur, "#ffffff", .55); x.beginPath(); x.ellipse(px, py + 15, 8, 11, 0, 0, 7); x.fill();
    });
    return (icoCache[a.id] = c.toDataURL());
  }
  function potIco() { return `<i class="potIco"></i>`; }

  // ------------------------------------------------------------ dessin : pots, pousses, plantes
  function dessinerPot(c, x, bas, w, h, a, t) {
    const col = (a && a.couleur) || "#c8693a", id = (a && a.id) || "";
    const g = c.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, mix(col, "#000000", .32)); g.addColorStop(.35, mix(col, "#ffffff", .12)); g.addColorStop(1, mix(col, "#000000", .42));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(x - w * .42, bas - h * .82); c.lineTo(x + w * .42, bas - h * .82); c.lineTo(x + w * .32, bas); c.lineTo(x - w * .32, bas); c.closePath(); c.fill();
    // motifs
    c.save(); c.clip();
    if (id === "pot_faience") {
      c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = Math.max(1.5, w * .05);
      c.beginPath(); for (let i = 0; i <= 12; i++) { const px = x - w / 2 + i * w / 12, py = bas - h * .42 + Math.sin(i * 1.6) * h * .06; i ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke();
    } else if (id === "pot_lune") {
      c.fillStyle = "rgba(255,255,255,.75)";
      for (let i = 0; i < 3; i++) { const px = x - w * .2 + i * w * .2, py = bas - h * (.3 + .15 * (i % 2)), r = w * .045; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); }
      c.fillStyle = mix(col, "#000000", .1); c.beginPath(); c.arc(x - w * .2 + w * .02, bas - h * .3 - w * .015, w * .04, 0, 7); c.fill();
    } else if (id === "pot_or") {
      const s = ((t || 0) * .35) % 2 - .5;
      const lg = c.createLinearGradient(x - w / 2 + s * w, bas - h, x - w / 2 + s * w + w * .5, bas);
      lg.addColorStop(0, "rgba(255,255,255,0)"); lg.addColorStop(.5, "rgba(255,250,220,.75)"); lg.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = lg; c.fillRect(x - w, bas - h, w * 2, h);
    } else {
      c.fillStyle = "rgba(0,0,0,.12)"; c.fillRect(x - w, bas - h * .3, w * 2, h * .05);
    }
    c.restore();
    // rebord
    const rg = c.createLinearGradient(0, bas - h, 0, bas - h * .78);
    rg.addColorStop(0, mix(col, "#ffffff", .25)); rg.addColorStop(1, mix(col, "#000000", .2));
    c.fillStyle = rg; rond(c, x - w * .5, bas - h, w, h * .2, h * .06); c.fill();
  }
  function rond(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function terreEtPousse(c, x, haut, w, s, t, graine) {
    c.fillStyle = "#4a2f1c"; c.beginPath(); c.ellipse(x, haut + 2, w * .4, w * .07, 0, 0, 7); c.fill();
    if (s > 0.02) pousse(c, x, haut + 2, w * .9 * s, t, graine);
  }
  // une pousse dessinée (variétés selon la graine) : tige + feuilles + parfois une fleur
  function pousse(c, x, y, h, t, n) {
    const r = hasard(n), r2 = hasard(n + 9), sway = Math.sin(t * 1.3 + n) * h * .04;
    const vert = mix("#3f8a2a", "#8acb4a", r2), fonce = mix("#2c5e1c", "#4f8a2a", r);
    const type = Math.floor(r * 4);
    c.lineCap = "round";
    if (type === 3) {   // fougère : plusieurs frondes
      for (let i = -2; i <= 2; i++) {
        const a = i * .38 + sway * .02, hx = x + Math.sin(a) * h * .9, hy = y - Math.cos(a) * h * .9;
        c.strokeStyle = fonce; c.lineWidth = Math.max(1, h * .04); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.sin(a) * h * .3, y - h * .6, hx + sway, hy); c.stroke();
        c.fillStyle = vert;
        for (let k = 1; k < 6; k++) { const f = k / 6, px = lerp(x, hx + sway, f), py = lerp(y, hy, f) - Math.sin(f * 3.1) * h * .05; c.beginPath(); c.ellipse(px, py, h * .07 * (1 - f * .5), h * .03, a - 1.2, 0, 7); c.fill(); c.beginPath(); c.ellipse(px, py, h * .07 * (1 - f * .5), h * .03, a + 1.2, 0, 7); c.fill(); }
      }
      return;
    }
    const tx = x + sway, ty = y - h;
    c.strokeStyle = fonce; c.lineWidth = Math.max(1.2, h * .06);
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - h * .1, y - h * .5, tx, ty); c.stroke();
    const nf = 2 + Math.floor(r2 * 3);
    for (let i = 0; i < nf; i++) {
      const f = .3 + i * (.6 / nf), px = lerp(x, tx, f), py = lerp(y, ty, f), cote = i % 2 ? 1 : -1;
      c.fillStyle = i % 2 ? vert : mix(vert, "#ffffff", .1);
      c.beginPath(); c.ellipse(px + cote * h * .14, py, h * .16 * (type === 1 ? 1.3 : 1), h * .07, cote * -.5, 0, 7); c.fill();
    }
    if (type === 2 || (type === 1 && r2 > .5)) {   // petite fleur
      const coul = ["#ff8fb1", "#ffd54a", "#c9a0ff", "#ffffff", "#ff9a5c"][Math.floor(hasard(n + 3) * 5)];
      c.fillStyle = coul;
      for (let p = 0; p < 5; p++) { const a = p * 1.2566 + t * .2; c.beginPath(); c.ellipse(tx + Math.cos(a) * h * .09, ty + Math.sin(a) * h * .09, h * .08, h * .05, a, 0, 7); c.fill(); }
      c.fillStyle = "#f6b51c"; c.beginPath(); c.arc(tx, ty, h * .05, 0, 7); c.fill();
    } else {
      c.fillStyle = vert; c.beginPath(); c.ellipse(tx, ty, h * .11, h * .06, -.4, 0, 7); c.fill();
    }
  }
  function plante(c, k, x, bas, h, t, teinte, s) {
    const im = img(k); if (!im || s <= 0.01) return false;
    const hh = h * s, ww = hh * im.width / im.height, sw = Math.sin(t * 1.1 + x * .05) * .025;
    c.save(); c.translate(x, bas); c.rotate(sw); c.transform(1, 0, 0, 1 + Math.sin(t * 2 + x) * .012, 0, 0);
    if (teinte) { try { c.filter = teinte; } catch (e) {} }
    c.drawImage(im, -ww / 2, -hh, ww, hh);
    c.restore();
    return true;
  }

  // ------------------------------------------------------------ dessin : la serre vue du dessus
  // fond peint img/serre/fond-dessus.jpg (1672×941 : allées en croix, fontaine, établi) ; bacs, plantes et vie dessinés par-dessus.
  // Coordonnées « image » (px du fond) -> écran par X() / Y().
  function f(k) { return doux(A.sf - (k - 1)); }   // apparition des éléments du stade k (0 -> 1)
  const FW = 1672, FH = 941, BW = 160, BH = 190;
  const COLS = [205, 395, 585, 925, 1115, 1305], RANGS = [205, 550];
  // ordre de remplissage des bacs [rangée, colonne] : du centre (près de la fontaine) vers les bords
  const ORDRE = [[0, 2], [0, 3], [1, 2], [1, 3], [0, 1], [0, 4], [1, 1], [1, 4], [0, 0], [0, 5], [1, 0], [1, 5]];
  const FONTAINE = [835, 455], ETABLI = [835, 92];
  const GRAPPE = [[.3, .46], [.72, .42], [.5, .64], [.24, .88], [.77, .88]];
  const REPLI = { d_bonsai: "o-bonsai", d_nain: "o-nainchance", d_carillon: "o-cloche" };
  let E = { s: 1, ox: 0, oy: 0 }, flou = null, flouCle = "";
  function echelle() { const s = Math.max(ch / FH, Math.min(cw / FW, ch / FH * 1.12)) || 1; E = { s, ox: (cw - FW * s) / 2, oy: (ch - FH * s) / 2 }; return E; }
  const X = (px) => E.ox + px * E.s, Y = (py) => E.oy + py * E.s;
  function bac(i) { const o = ORDRE[i]; return o ? { x: X(COLS[o[1]]), y: Y(RANGS[o[0]]), w: BW * E.s, h: BH * E.s } : null; }
  // image centrée en (x, y), largeur w px écran
  function image(c, im, x, y, w, a, rot, sx) {
    if (!im || !im.width || a <= .01) return;
    const h = w * im.height / im.width;
    c.save(); c.globalAlpha *= clamp(a, 0, 1); c.translate(x, y); if (rot) c.rotate(rot); if (sx != null) c.scale(sx, 1);
    c.drawImage(im, -w / 2, -h / 2, w, h); c.restore();
  }
  function objet(c, n, px, py, w, a, t, ph) {   // objet du décor qui apparaît en grandissant, avec un léger souffle
    if (a <= .01) return;
    const sc = .55 + .45 * doux(a * 1.4);
    image(c, IMGS[n], X(px), Y(py), w * E.s * sc, a, Math.sin(t * .9 + (ph || 0)) * .018);
  }

  function dessiner(t) {
    const c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); echelle();
    const s = E.s, fond = IMGS.fond, lum = choix("lumiere").couleur || "#ffd27a";
    // fond : marges floues et assombries (en cache), puis la serre peinte
    if (fond) {
      const cle = cw + "x" + ch;
      if (flouCle !== cle) {
        flouCle = cle; flou = document.createElement("canvas");
        flou.width = Math.max(1, Math.round(cw / 5)); flou.height = Math.max(1, Math.round(ch / 5));
        const g = flou.getContext("2d"), k = Math.max(flou.width / FW, flou.height / FH) * 1.08;
        try { g.filter = "blur(4px) brightness(.55) saturate(.85)"; } catch (e) {}
        g.drawImage(fond, (flou.width - FW * k) / 2, (flou.height - FH * k) / 2, FW * k, FH * k);
      }
      c.drawImage(flou, 0, 0, cw, ch);
      c.fillStyle = "rgba(30,14,4,.45)"; c.fillRect(E.ox - 2, E.oy + 4, FW * s + 4, FH * s);
      c.drawImage(fond, E.ox, E.oy, FW * s, FH * s);
    } else { c.fillStyle = "#c9733f"; c.fillRect(0, 0, cw, ch); }

    // l'eau de la fontaine scintille
    for (let i = 0; i < 4; i++) {
      const a = t * .7 + i * 1.7, r = (30 + 22 * hasard(i)) * s, v = Math.max(0, Math.sin(t * 2.3 + i * 2.1));
      c.fillStyle = `rgba(255,255,255,${.55 * v})`; etoile(c, X(FONTAINE[0]) + Math.cos(a) * r, Y(FONTAINE[1] + 6) + Math.sin(a) * r * .6, 3.2 * v + .5);
    }

    // décor qui arrive avec la progression : arrosoir, brouette, hortensias, pensées, lierre
    objet(c, "arrosoir", 520, 462, 105, f(1), t, 1);
    objet(c, "brouette", 1195, 462, 160, f(1), t, 2);
    objet(c, "hortensia-violet", 168, 132, 150, f(2), t, 3);
    objet(c, "hortensia-rose", 1505, 128, 150, f(2), t, 4);
    objet(c, "pensees", 160, 812, 135, f(2), t, 5);
    objet(c, "pensees", 1512, 812, 135, f(2), t, 6);
    objet(c, "lierre-blanc", 330, 112, 118, f(3), t, 7);
    objet(c, "lierre-blanc", 1345, 112, 118, f(3), t, 8);
    objet(c, "hortensia-rose", 285, 812, 112, f(4), t, 9);
    objet(c, "hortensia-violet", 1388, 812, 112, f(4), t, 10);

    // plantes de la serre (graines et variantes débloquées) en pots sur l'établi
    etabli(c, t);

    // les bacs : pots plantés à deux, puis le bac suivant (verrouillé)
    const ps = (Z.jOff || !Z.jardin) ? [] : pots();
    ps.forEach((p, i) => { const b = bac(i); if (b) dessinerBac(c, b, t, p, i); });
    if (ps.length && ps.length < ORDRE.length) {
      const b = bac(ps.length);
      if (ps.length >= ORDRE.length - 1) dessinerBac(c, b, t, { decor: true }, ps.length);   // tous les pots : le dernier bac est fleuri
      else { c.save(); c.globalAlpha = .42; dessinerBac(c, b, t, null, ps.length); c.restore();
        c.save(); c.setLineDash([6, 5]); c.lineWidth = 2; c.strokeStyle = "rgba(255,240,210,.75)"; rond(c, b.x + 1, b.y + 1, b.w - 2, b.h - 2, 5); c.stroke(); c.restore(); }
    }

    // déco posée à deux
    arts().forEach(a => { if (a.pose && a_(a.id)) deco(c, a, t); });

    // ceux qui sont là aussi : un anneau de leur couleur sur le bac touché
    autres().forEach(o => { if (!(o.x > 0)) return; const x = o.x * cw, y = o.y * ch, r = 26 + Math.sin(t * 4) * 3;
      c.strokeStyle = rgba(o.c || "#ff8fb1", .85); c.lineWidth = 3; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); });

    // la vie : papillons, abeilles, lucioles de la lumière choisie
    const nP = 1 + Math.round(2 * f(1) + 2 * f(3) + f(4));
    for (let j = 0; j < nP; j++) papillon(c, t, j);
    const nA = Math.round(2 * f(2) + 2 * f(4));
    for (let j = 0; j < nA; j++) abeille(c, t, j, ps.length);
    const nL = Math.round(6 * f(2) + 6 * f(4));
    for (let j = 0; j < nL; j++) {
      const x = X(200 + hasard(j + 40) * 1270 + Math.sin(t * .3 + j) * 40), y = Y(150 + hasard(j + 60) * 600 + Math.sin(t * .45 + j * 2) * 30), v = .5 + .5 * Math.sin(t * 1.8 + j * 3);
      const g = c.createRadialGradient(x, y, 0, x, y, 9); g.addColorStop(0, rgba(lum, .75 * v)); g.addColorStop(1, rgba(lum, 0));
      c.fillStyle = g; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill();
    }

    // lumière chaude (couleur de la lumière choisie) et coins adoucis : ambiance cocon
    c.save(); c.globalCompositeOperation = "soft-light";
    let g = c.createRadialGradient(X(835), Y(360), 30 * s, X(835), Y(440), 980 * s);
    g.addColorStop(0, rgba(lum, .5 + .15 * f(2))); g.addColorStop(1, rgba(lum, .08));
    c.fillStyle = g; c.fillRect(0, 0, cw, ch); c.restore();
    g = c.createRadialGradient(cw / 2, ch * .48, Math.min(cw, ch) * .45, cw / 2, ch * .5, Math.max(cw, ch) * .75);
    g.addColorStop(0, "rgba(40,18,4,0)"); g.addColorStop(1, "rgba(40,18,4,.42)");
    c.fillStyle = g; c.fillRect(0, 0, cw, ch);

    // palier franchi : un balayage de lumière traverse la serre
    if (A.balai >= 0) {
      const bx = lerp(-cw * .4, cw * 1.4, A.balai), lg = c.createLinearGradient(bx - 160, 0, bx + 160, ch * .35);
      lg.addColorStop(0, "rgba(255,245,200,0)"); lg.addColorStop(.5, "rgba(255,245,200,.38)"); lg.addColorStop(1, "rgba(255,245,200,0)");
      c.fillStyle = lg; c.fillRect(0, 0, cw, ch);
    }
  }

  // un bac en bois sombre : terre (plus claire quand elle a soif), rangs de graines + pancarte, puis une grappe de plantes
  function dessinerBac(c, b, t, p, i) {
    const { x, y, w, h } = b, e = Math.max(3, w * .085), soif = regJ().soif || .25;
    c.fillStyle = "rgba(45,22,8,.38)"; rond(c, x + 3, y + 5, w, h, 5); c.fill();
    const g = c.createLinearGradient(x, y, x + w * .3, y + h); g.addColorStop(0, "#7a5232"); g.addColorStop(1, "#472c17");
    c.fillStyle = g; rond(c, x, y, w, h, 5); c.fill();
    const sec = p && p.k ? clamp((soif + .12 - (p.eau || 0)) / (soif + .12), 0, 1) : .15;
    const tg = c.createLinearGradient(x, y, x, y + h); tg.addColorStop(0, mix("#352013", "#8f6c48", sec)); tg.addColorStop(1, mix("#4a2d1a", "#a07c56", sec));
    c.fillStyle = tg; c.fillRect(x + e, y + e, w - 2 * e, h - 2 * e);
    c.fillStyle = "rgba(0,0,0,.2)";
    for (let k = 0; k < 30; k++) c.fillRect(x + e + hasard(i * 50 + k) * (w - 2 * e - 2), y + e + hasard(i * 50 + k + 7) * (h - 2 * e - 2), 1.8, 1.3);
    c.fillStyle = "rgba(255,225,180,.12)";
    for (let k = 0; k < 14; k++) c.fillRect(x + e + hasard(i * 70 + k) * (w - 2 * e - 2), y + e + hasard(i * 70 + k + 3) * (h - 2 * e - 2), 1.5, 1);
    // planches : joints, reflet, poteaux
    c.strokeStyle = "rgba(28,13,4,.6)"; c.lineWidth = 1;
    c.strokeRect(x + e - .5, y + e - .5, w - 2 * e + 1, h - 2 * e + 1);
    c.beginPath(); for (let k = 1; k < 3; k++) { const yy = y + h * k / 3; c.moveTo(x + 1, yy); c.lineTo(x + e - 1, yy); c.moveTo(x + w - e + 1, yy); c.lineTo(x + w - 1, yy); } c.stroke();
    c.fillStyle = "rgba(255,210,150,.25)"; c.fillRect(x + 3, y + 1.5, w - 6, Math.max(1, e * .28));
    c.fillStyle = "#3a2312"; [[x, y], [x + w - e, y], [x, y + h - e], [x + w - e, y + h - e]].forEach(([a, b2]) => c.fillRect(a, b2, e, e));
    // le lierre gagne les planches (serre grimpante)
    if (f(3) > .01) { c.fillStyle = rgba("#6f9a34", .9 * f(3));
      for (let k = 0; k < 5; k++) { const r = hasard(i * 13 + k), cote = k % 2, px = cote ? x + r * w : x + (k > 2 ? w - e / 2 : e / 2), py = cote ? (k > 2 ? y + h - e / 2 : y + e / 2) : y + r * h;
        c.beginPath(); c.ellipse(px, py, e * .7, e * .45, r * 6, 0, 7); c.fill(); } }
    if (!p) return;
    if (p.decor) { sillons(c, b, e, i); image(c, IMGS.pensees, x + w / 2, y + h * .5, w * .9, 1, Math.sin(t * .8) * .02); return; }
    if (!p.k) { sillons(c, b, e, i); return; }
    // saut au toucher (A.saut) : la grappe bondit et s'écrase un peu
    const d = A.saut[i] != null ? t - A.saut[i] : 9, hop = d >= 0 && d < .7 ? Math.sin(d / .7 * Math.PI) * h * .09 * (1 - d / .7 * .4) : 0;
    const pp = clamp(p.p || 0, 0, 1);
    if (pp < .12) {   // semis : rangs de graines, une pousse, la pancarte de la plante
      sillons(c, b, e, i);
      pousse(c, x + w * .5, y + h * .62 - hop, h * (.12 + pp * 1.6), t, i + 1);
      pancarte(c, x + w * .78, y + h * .8, w, p.k, t);
    } else {
      feuillage(c, b, e, i, pp);
      const n = 2 + Math.round(3 * pp), hh = h * (.36 + .3 * pp);
      GRAPPE.slice(0, n).map((q, j) => [q, j]).sort((a, b2) => a[0][1] - b2[0][1]).forEach(([q, j]) => {
        const sc = 1 - .12 * (j % 2);
        plante(c, p.k, x + q[0] * w, y + q[1] * h - hop * (1 + j * .1), hh * sc, t + j * 1.7, null, 1);
      });
      if (p.taille) for (let k = 0; k < 6; k++) { c.fillStyle = ["#c9a23a", "#a7832c", "#8a6a2a"][k % 3]; c.beginPath(); c.ellipse(x + e + hasard(i * 9 + k) * (w - 2 * e), y + h * .55 + hasard(i * 9 + k + 4) * (h * .4 - e), w * .07, w * .035, k, 0, 7); c.fill(); }
    }
    if (p.nu) escargot(c, x + w - e * .4, y + h * (.35 + .25 * Math.sin(t * .4 + i)), Math.max(7, w * .1));
    if (Z.semisPot === i) { c.save(); c.strokeStyle = `rgba(255,224,110,${.7 + .3 * Math.sin(t * 5)})`; c.lineWidth = 3; c.shadowColor = "#ffe06e"; c.shadowBlur = 12; rond(c, x - 2, y - 2, w + 4, h + 4, 7); c.stroke(); c.restore(); }
  }
  function sillons(c, b, e, i) {
    const { x, y, w, h } = b;
    for (let r = 0; r < 4; r++) {
      const yy = y + e + (h - 2 * e) * (r + .6) / 4.2;
      c.fillStyle = "rgba(20,10,3,.35)"; c.fillRect(x + e + 4, yy, w - 2 * e - 8, 2.2);
      c.fillStyle = "rgba(255,220,170,.16)"; c.fillRect(x + e + 4, yy - 2, w - 2 * e - 8, 1.2);
      c.fillStyle = "#e9cf9a";
      for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + e + 8 + k * (w - 2 * e - 16) / 4 + hasard(i * 31 + r * 5 + k) * 3, yy - .5, 1.6, 1.1, .4, 0, 7); c.fill(); }
    }
  }
  function feuillage(c, b, e, i, pp) {
    const { x, y, w, h } = b, n = 8 + Math.round(10 * pp);
    for (let k = 0; k < n; k++) {
      const r = hasard(i * 17 + k), r2 = hasard(i * 17 + k + 5);
      c.fillStyle = mix("#2f5a1c", "#79ad3c", hasard(i * 3 + k * 7));
      c.beginPath(); c.ellipse(x + e + r * (w - 2 * e), y + e + r2 * (h - 2 * e), w * (.08 + .05 * pp), w * (.045 + .03 * pp), r * 6.3, 0, 7); c.fill();
    }
  }
  function pancarte(c, x, y, w, k, t) {
    const pw = w * .3, ph = pw * .72, sw = Math.sin(t * 1.2 + x) * .03;
    c.save(); c.translate(x, y); c.rotate(sw);
    c.strokeStyle = "#5a3a1e"; c.lineWidth = Math.max(2, pw * .09); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -ph * 1.25); c.stroke();
    c.fillStyle = "#d9b27a"; rond(c, -pw / 2, -ph * 1.9, pw, ph, 3); c.fill();
    c.strokeStyle = T_D; c.lineWidth = 1.2; c.stroke();
    const im = img(k); if (im) { const hh = ph * .85, ww = hh * im.width / im.height; c.drawImage(im, -ww / 2, -ph * 1.86, ww, hh); }
    c.restore();
  }
  function escargot(c, x, y, r) {
    c.fillStyle = "#b7d36a"; c.strokeStyle = T_D; c.lineWidth = 1.3;
    c.beginPath(); c.ellipse(x, y + r * .45, r * .45, r * 1.1, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = "#d9944a"; c.beginPath(); c.arc(x, y, r * .75, 0, 7); c.fill(); c.stroke();
    c.beginPath(); c.arc(x, y, r * .35, 0, 5); c.stroke();
  }
  function etabli(c, t) {
    const ps = plantesSerre().slice(0, 10), potA = choix("pot"), s = E.s;
    if (!ps.length) return;
    const n = ps.length, xa = n <= 5 ? 700 : 575, xb = n <= 5 ? 970 : 1100, pas = n > 1 ? (xb - xa) / (n - 1) : 0;
    ps.forEach((a, i) => {
      const x = X(n > 1 ? xa + i * pas : 835), bas = Y(ETABLI[1] + 8), w = 34 * s, t0 = A.pousses[a.id], sg = t0 == null ? 1 : doux((t - t0) / 1.1);
      c.fillStyle = "rgba(30,14,4,.35)"; c.beginPath(); c.ellipse(x + 2, bas + 1, w * .5, w * .16, 0, 0, 7); c.fill();
      dessinerPot(c, x, bas, w, w * .78, potA, t);
      plante(c, a.k, x, bas - w * .66, 62 * s, t + i, a.teinte, sg) || terreEtPousse(c, x, bas - w * .78, w, sg, t, i + 2);
      if (a.variante) { const sc = .6 + .4 * Math.sin(t * 3 + i); c.fillStyle = `rgba(255,224,110,${.9 * sg})`; etoile(c, x + w * .45, bas - w * .9, 4 * sc); }
    });
  }
  // place d'une déco dans la scène (px du fond) : la sienne si elle a été posée ailleurs et tombe sur une zone libre,
  // sinon une place prévue dans les allées et le bas de la serre (jamais sur un bac, la fontaine ou l'établi)
  const PLACES = { d_lanterne: [772, 330], d_bocal: [898, 330], d_bonsai: [335, 490], d_champis: [1025, 505], d_nain: [1405, 510], d_fontaine: [835, 665], d_carillon: [662, 505] };
  function zoneLibre(x, y) {
    if (y < 175 && x > 540 && x < 1130) return false;
    if (Math.hypot(x - FONTAINE[0], (y - FONTAINE[1]) * 1.1) < 125) return false;
    for (const r of RANGS) for (const cx of COLS) if (x > cx - 25 && x < cx + BW + 25 && y > r - 10 && y < r + BH + 45) return false;
    return x > 90 && x < 1580 && y > 150 && y < 880;
  }
  function sceneDeco(a) {
    const d = placeDeco(a.id), def = art(a.id) || {};
    const x = 130 + clamp(+d.x || 0, 0, 1) * 1420, y = 120 + clamp(+d.y || 0, 0, 1) * 680;
    const parDefaut = Math.abs((+d.x || 0) - (+def.x || 0)) < .002 && Math.abs((+d.y || 0) - (+def.y || 0)) < .002;
    if (!parDefaut && zoneLibre(x, y)) return [x, y];
    return PLACES[a.id] || [x, y];
  }
  function deco(c, a, t) {
    const [sx, sy] = sceneDeco(a), x = X(sx), y = Y(sy), s = E.s, col = a.couleur || "#ffd27a";
    const im = IMGS[REPLI[a.id]];
    c.fillStyle = "rgba(30,14,4,.3)"; c.beginPath(); c.ellipse(x + 3, y + 4, 26 * s, 9 * s, 0, 0, 7); c.fill();
    if (im) { image(c, im, x, y - 26 * s, 70 * s, 1, a.id === "d_carillon" ? Math.sin(t * 1.6) * .08 : Math.sin(t * .8 + x) * .02); return; }
    const v = .75 + .25 * Math.sin(t * 2 + x);
    const g = c.createRadialGradient(x, y - 14 * s, 0, x, y - 14 * s, 70 * s); g.addColorStop(0, rgba(col, .55 * v)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y - 14 * s, 70 * s, 0, 7); c.fill();
    c.strokeStyle = T_D; c.lineWidth = 1.4;
    if (a.id === "d_lanterne") {
      c.fillStyle = "#7a4e26"; rond(c, x - 14 * s, y - 42 * s, 28 * s, 40 * s, 5 * s); c.fill(); c.stroke();
      c.fillStyle = mix(col, "#fff4d6", .45 * v); rond(c, x - 9 * s, y - 35 * s, 18 * s, 27 * s, 3 * s); c.fill();
      c.fillStyle = "#5a3618"; c.beginPath(); c.moveTo(x - 17 * s, y - 42 * s); c.lineTo(x, y - 54 * s); c.lineTo(x + 17 * s, y - 42 * s); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = "#5a3618"; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 35 * s); c.lineTo(x, y - 8 * s); c.stroke();
    } else if (a.id === "d_bocal") {
      c.fillStyle = "rgba(190,230,240,.55)"; rond(c, x - 16 * s, y - 42 * s, 32 * s, 40 * s, 8 * s); c.fill(); c.stroke();
      c.fillStyle = "#8a6a48"; c.fillRect(x - 12 * s, y - 46 * s, 24 * s, 6 * s);
      for (let k = 0; k < 4; k++) { c.fillStyle = `rgba(255,240,150,${.5 + .5 * Math.sin(t * 3 + k * 2)})`; c.beginPath(); c.arc(x + Math.sin(t + k * 1.7) * 9 * s, y - 22 * s + Math.cos(t * 1.3 + k) * 10 * s, 2.4, 0, 7); c.fill(); }
    } else if (a.id === "d_champis") {
      [[-14, 0, 13], [8, 4, 10], [20, -6, 8]].forEach(([dx, dy, r]) => {
        c.fillStyle = "#f3e6cc"; c.fillRect(x + (dx - r * .25) * s, y + (dy - r) * s, r * .5 * s, r * s);
        c.fillStyle = "#d9483b"; c.beginPath(); c.ellipse(x + dx * s, y + (dy - r) * s, r * s, r * .7 * s, 0, 0, 7); c.fill(); c.stroke();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(x + (dx - r * .3) * s, y + (dy - r * 1.1) * s, r * .18 * s, 0, 7); c.fill();
      });
    } else if (a.id === "d_fontaine") {
      c.fillStyle = "#cfc3ad"; c.beginPath(); c.ellipse(x, y - 8 * s, 30 * s, 18 * s, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = "#6cc3dd"; c.beginPath(); c.ellipse(x, y - 9 * s, 22 * s, 12 * s, 0, 0, 7); c.fill();
      c.fillStyle = `rgba(255,255,255,${.5 * v})`; etoile(c, x - 6 * s, y - 12 * s, 3);
    } else {
      c.fillStyle = mix(col, "#ffffff", .3); c.beginPath(); c.arc(x, y - 14 * s, 12 * s, 0, 7); c.fill(); c.stroke();
    }
  }
  function papillon(c, t, j) {
    const s = E.s, r = hasard(j + 90), r2 = hasard(j + 95), sp = .18 + .12 * r;
    const px = 300 + r * 1080 + Math.sin(t * sp + j * 2) * 240, py = 220 + r2 * 480 + Math.sin(t * sp * 1.4 + j) * 140 + Math.sin(t * 1.9 + j) * 10;
    const vx = Math.cos(t * sp + j * 2) * sp * 240, x = X(px), y = Y(py), w = 44 * s, bat = .3 + .7 * Math.abs(Math.sin(t * 8 + j * 1.3));
    c.fillStyle = "rgba(30,14,4,.14)"; c.beginPath(); c.ellipse(x + 10 * s, y + 26 * s, w * .3 * bat, w * .14, 0, 0, 7); c.fill();
    image(c, IMGS["papillon" + (j % 3 + 1)], x, y, w, 1, vx * .004, bat);
  }
  function abeille(c, t, j, nb) {
    const b = bac(nb > 0 ? (j * 3) % nb : 0) || { x: X(835), y: Y(455), w: 0, h: 0 }, s = E.s;
    const a = t * (1.1 + .3 * hasard(j)) + j * 2, x = b.x + b.w / 2 + Math.cos(a) * (b.w * .45 + 10) + Math.sin(t * 5 + j) * 2, y = b.y + b.h * .4 + Math.sin(a * 1.3) * (b.h * .35) + Math.cos(t * 6 + j) * 2;
    const u = Math.max(3.5, 9 * s), bat = Math.abs(Math.sin(t * 30 + j));
    c.save(); c.translate(x, y); c.rotate(Math.cos(a) * .6);
    c.fillStyle = `rgba(255,255,255,${.5 + .3 * bat})`; c.beginPath(); c.ellipse(-u * .3, -u * .7, u * .55, u * .35 * (.5 + bat), -.5, 0, 7); c.ellipse(u * .3, -u * .7, u * .55, u * .35 * (.5 + bat), .5, 0, 7); c.fill();
    c.fillStyle = "#f6c234"; c.strokeStyle = T_D; c.lineWidth = 1; c.beginPath(); c.ellipse(0, 0, u * .9, u * .6, 0, 0, 7); c.fill(); c.stroke();
    c.fillStyle = T_D; c.fillRect(-u * .2, -u * .55, u * .22, u * 1.1); c.fillRect(u * .3, -u * .5, u * .2, u);
    c.restore();
  }
  function etoile(c, x, y, r) { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .35 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); }

  // ------------------------------------------------------------ effets (calque au-dessus du panneau)
  function dessinerFx(t, dt) {
    const c = fctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cw, ch);
    for (let i = A.vols.length - 1; i >= 0; i--) {
      const v = A.vols[i]; v.t += dt;
      const p = clamp((v.t - v.d) / v.dur, 0, 1); if (p <= 0) continue;
      const e = doux(p), x = lerp(v.x0, v.x1, e), y = lerp(v.y0, v.y1, e) - Math.sin(p * Math.PI) * v.h;
      graine(c, x, y, 5, p * 8 + i);
      if (p >= 1) { A.vols.splice(i, 1); etincelles(v.x1, v.y1, 3, "#ffe39a"); }
    }
    for (let i = A.parts.length - 1; i >= 0; i--) {
      const q = A.parts[i]; q.v += dt; if (q.v > q.vie) { A.parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 40 * dt;
      const a = 1 - q.v / q.vie;
      c.fillStyle = rgba(q.c, a); etoile(c, q.x, q.y, q.r * (0.5 + a * .5));
    }
  }
  function graine(c, x, y, r, rot) {
    c.save(); c.translate(x, y); c.rotate(rot);
    const g = c.createRadialGradient(-r * .3, -r * .4, 1, 0, 0, r * 1.4); g.addColorStop(0, "#ffe2a0"); g.addColorStop(.5, "#c98a3a"); g.addColorStop(1, "#7a4a1c");
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, r * .75, r, 0, 0, 7); c.fill(); c.restore();
  }
  function etincelles(x, y, n, coul) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 120; A.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, v: 0, vie: .6 + Math.random() * .6, r: 3 + Math.random() * 3, c: coul }); }
  }
  // position logique (repère de la scène, rotation comprise) d'un élément du panneau
  function pos(e) {
    let x = e.offsetWidth / 2, y = e.offsetHeight / 2, n = e;
    while (n && n !== ov) { x += n.offsetLeft; y += n.offsetTop; const p = n.offsetParent; if (p && p !== ov) { x -= p.scrollLeft; y -= p.scrollTop; } n = p; }
    return [x, y];
  }

  // ------------------------------------------------------------ 07/12 : une plante mûrit -> nouvelle plante révélée, puis son don au choix
  // Première maturité d'une espèce : grande révélation (forme rare de la serre, image teintée, étincelles, son).
  // Chaque maturité : un don à choisir (plus forte ★ / nectar au départ / un cœur de plus), partagé à deux.
  const CLE_VUES = "jardin-serre-formes-vues";
  const R = { ouvert: false, mode: "", k: "", pid: "", tard: false };
  function vues() { try { const v = JSON.parse(localStorage.getItem(CLE_VUES) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function marquerVue(k) { const v = vues(); if (!v.includes(k)) { v.push(k); try { localStorage.setItem(CLE_VUES, JSON.stringify(v)); } catch (e) {} } }
  const aRevele = () => { const es = (Z.e && Z.e.especes) || {}, v = vues(); return Object.keys(es).filter(k => !v.includes(k)).sort((a, b) => es[a] - es[b]); };
  const dons = () => (Z.e && Z.e.aChoisir) || [];
  function etoiles(n) { return `<span class="rvEt">${"★".repeat(n)}<i>${"★".repeat(Math.max(0, 3 - n))}</i></span>`; }
  function palForme(k) { const f = (Z.e && Z.e.amel && Z.e.amel.formes) || {}; return k === "tournesol" ? 1 : clamp((f[k] | 0) || 1, 1, 3); }
  function imgForme(k, cls) { const f = forme(k); return `<img class="${cls}" src="img/p-${k}.png" alt="" style="${f.teinte ? "filter:" + f.teinte : ""}">`; }
  // à appeler quand l'état change ou à l'ouverture : montre ce qui attend (révélation d'abord, puis dons)
  function suiteRevele(force) {
    if (!Z.ouvert || !ov || R.ouvert) return;
    const nv = aRevele();
    if (nv.length) { montrerRevele(nv[0]); return; }
    if (R.tard && !force) return;
    const d = dons()[0];
    if (d) montrerDon(d);
  }
  function calque() {
    let r = ov.querySelector(".serreRevele");
    if (!r) {
      r = el("div", "serreRevele cache"); ov.insertBefore(r, ov.querySelector(".serreFx"));
      r.addEventListener("click", (ev) => {
        const b = ev.target.closest("button"); if (!b || !r.contains(b)) return;
        if (b.dataset.don) choisirDon(b); else if (b.dataset.suite != null) apresRevele(); else if (b.dataset.tard != null) { R.tard = true; cacherRevele(); son("clic"); }
      });
    }
    return r;
  }
  function cacherRevele() { const r = ov && ov.querySelector(".serreRevele"); if (r) { r.classList.add("cache"); r.innerHTML = ""; } R.ouvert = false; R.mode = ""; majBadge(); }
  function montrerRevele(k) {
    const r = calque(), f = forme(k), pal = palForme(k);
    R.ouvert = true; R.mode = "revele"; R.k = k; marquerVue(k);
    r.className = "serreRevele revele";
    r.innerHTML = `<div class="rvRayons"></div>
      <div class="rvCarte">
        <p class="rvSur">Nouvelle plante</p>
        <div class="rvVis">${imgForme(k, "rvImg")}</div>
        <h2 class="rvNom">${f.nom}</h2>
        ${k === "tournesol" ? "" : etoiles(pal)}
        <p class="rvTexte">${f.texte || ""}</p>
        <p class="rvPetit">Seulement dans la serre. Elle vous attend au début de chaque partie.</p>
        <button class="rvBt" data-suite>Génial !</button>
      </div>`;
    son("recompense"); vibrer([30, 60, 30, 60, 80]);
    // gerbe d'étincelles autour de la plante, en trois vagues
    const jet = (n) => { const v = r.querySelector(".rvVis"); if (!v || !R.ouvert) return; const [x, y] = pos(v); ["#ffe39a", "#bff7c4", "#ff8fb1", "#ffffff"].forEach(c => etincelles(x, y, n, c)); };
    setTimeout(() => jet(9), 250); setTimeout(() => jet(6), 700); setTimeout(() => jet(5), 1200);
  }
  function apresRevele() {
    son("clic");
    const k = R.k; cacherRevele();
    const nv = aRevele(); if (nv.length) { setTimeout(() => montrerRevele(nv[0]), 150); return; }
    const d = dons().find(x => x.k === k) || dons()[0];
    if (d) setTimeout(() => montrerDon(d), 150);
  }
  const DONS = {
    force: (k) => ({ titre: "Plus forte", vis: `<span class="rvDonVis">${imgForme(k, "rvMini")}</span>`, txt: `${etoiles(palForme(k))}<span class="rvFl">›</span>${etoiles(Math.min(3, palForme(k) + 1))}` }),
    nectar: () => ({ titre: "Nectar au départ", vis: `<span class="rvDonVis"><span class="goutte rvGoutte"></span></span>`, txt: `<b>+15</b> à chaque partie` }),
    coeur: () => ({ titre: "Un cœur de plus", vis: `<span class="rvDonVis rvCoeur">${DES.coeur}</span>`, txt: `<b>+1</b> à chaque partie` }),
  };
  function montrerDon(d) {
    const r = calque(), f = forme(d.k);
    R.ouvert = true; R.mode = "don"; R.k = d.k; R.pid = d.pid;
    r.className = "serreRevele don";
    const cartes = ["force", "nectar", "coeur"].filter(c => c !== "force" || d.k !== "tournesol").map(c => {
      const ok = d.options.includes(c), x = DONS[c](d.k);
      return `<button class="rvDon ${ok ? "" : "max"}" data-don="${c}" ${ok ? "" : "disabled"}>${x.vis}<span class="rvDonT">${x.titre}</span><span class="rvDonB">${ok ? x.txt : "Au maximum"}</span></button>`;
    }).join("");
    r.innerHTML = `<div class="rvCarte large">
        <div class="rvTeteDon">${imgForme(d.k, "rvPetiteImg")}<div><p class="rvSur">${f.nom} est mûre</p><h2 class="rvNom petit">Choisissez son don</h2></div></div>
        <div class="rvDons">${cartes}</div>
        <button class="rvTard" data-tard>Plus tard</button>
      </div>`;
    son("touche");
  }
  async function choisirDon(b) {
    if (Z.occupe || R.mode !== "don") return;
    Z.occupe = true;
    const c = b.dataset.don, [x, y] = pos(b), pid = R.pid;
    try {
      await api("/ameliorer", { pid, c, qui: MOI });
      b.classList.add("pris"); son("recompense"); vibrer([25, 40, 60]);
      ["#ffe39a", "#bff7c4", c === "coeur" ? "#ff8fb1" : "#8fd3ff"].forEach(k => etincelles(x, y, 8, k));
      await new Promise(f => setTimeout(f, 650));
    } catch (e) { erreur(e.message || "Pas possible pour l'instant."); }
    Z.occupe = false;
    cacherRevele(); R.tard = false;
    setTimeout(() => suiteRevele(true), 200);
  }
  function majBadge() {
    const n = dons().length + aRevele().length;
    if (bt) bt.classList.toggle("don", n > 0);
    const nm = ov && ov.querySelector(".serreDon");
    if (nm) nm.classList.toggle("cache", !(n > 0 && !R.ouvert && Z.ouvert));
  }

  // ------------------------------------------------------------ écran de la serre
  function construire() {
    if (ov) return;
    const scene = document.querySelector("#scene") || document.body;
    ov = el("div", "serre cache"); ov.id = "ecranSerre";
    ov.innerHTML = `<canvas class="serreFond"></canvas>
      <div class="serreGrille serreBacs"></div>
      <div class="serreHaut">
        <button class="serreRetour" aria-label="Retour"><i></i></button>
        <div class="serreNom"><b></b><div class="serrePoints"></div><div class="serreBarre"><i></i></div></div>
      </div>
      <div class="serreTiroir">
        <div class="serreTete">
          <button class="serreFerme" aria-label="Fermer">${DES.croix}</button>
          <div class="serreOnglets">
            <button data-o="bonus" aria-label="Bonus"><span class="goutte"></span></button>
            <button data-o="plantes" aria-label="Plantes"><img src="img/p-sarracenie.png" alt=""></button>
            <button data-o="deco" aria-label="Déco">${potIco()}</button>
          </div>
        </div>
        <p class="serreTitre"></p>
        <div class="serreGrille serreRayon"></div>
      </div>
      <div class="serreDroite">
        <div class="serreGraines"><span class="graine"></span><b>0</b></div>
        <button class="serreBoutique" aria-label="Boutique"><span class="pot">${potIco()}</span><span class="txt">Boutique</span><i class="pret"></i></button>
        <button class="serreDon cache" aria-label="Don à choisir"><i class="rvEtoile">${DES.etoile}</i><span class="txt">Un don</span></button>
      </div>
      <p class="erreur serreErreur"></p>
      <canvas class="serreFx"></canvas>`;
    scene.appendChild(ov);
    cv = ov.querySelector(".serreFond"); ctx = cv.getContext("2d");
    fx = ov.querySelector(".serreFx"); fctx = fx.getContext("2d");
    ov.querySelector(".serreRetour").onclick = fermer;
    ov.querySelector(".serreBoutique").onclick = () => { Z.onglet = Z.rayon; Z.semisPot = -1; erreur(""); majPanneau(); son("clic"); };
    ov.querySelector(".serreDon").onclick = () => { R.tard = false; suiteRevele(true); majBadge(); son("clic"); };
    ov.querySelector(".serreFerme").onclick = () => { fermerTiroir(); son("clic"); };
    ov.querySelectorAll(".serreOnglets button").forEach(b => b.onclick = () => { Z.onglet = Z.rayon = b.dataset.o; Z.semisPot = -1; erreur(""); majPanneau(); son("clic"); });
    ov.addEventListener("click", (ev) => { const t = ev.target.closest(".serreGrille .tuile"); if (t && ov.contains(t)) toucher(t); });
  }
  function fermerTiroir() { Z.onglet = "jardin"; Z.semisPot = -1; erreur(""); majPanneau(); }
  function taille() {
    const s = document.querySelector("#scene") || document.body;
    const w = s.clientWidth || innerWidth, h = s.clientHeight || innerHeight, d = Math.min(2, devicePixelRatio || 1);
    if (w === cw && h === ch && d === dpr) return;
    cw = w; ch = h; dpr = d;
    [cv, fx].forEach(x => { x.width = Math.round(w * d); x.height = Math.round(h * d); x.style.width = w + "px"; x.style.height = h + "px"; });
    majBacs();
  }
  function erreur(t) { const p = ov && ov.querySelector(".serreErreur"); if (p) p.textContent = t || ""; }

  function ouvrir() {
    if (!Z.cat) return;
    construire();
    Z.ouvert = true; ov.classList.remove("cache"); erreur("");
    taille();
    const st = (Z.e && Z.e.stade) || 0;
    let vu = null; try { vu = localStorage.getItem(CLE_STADE); } catch (e) {}
    vu = vu == null ? st : Math.min(st, +vu || 0);
    A.sf = vu; A.cible = st; A.fill = cibleFill() * (vu < st ? .6 : 1);
    if (vu < st) palier(vu, st, 700);
    majPanneau();
    cancelAnimationFrame(raf); tPrec = 0; raf = requestAnimationFrame(boucle);
    rafraichir();
    son("clic");
    R.tard = false; setTimeout(() => { suiteRevele(false); majBadge(); }, vu < st ? 2600 : 700);
  }
  function fermer() {
    if (Z.ouvert) presence(true);
    cacherRevele();
    Z.ouvert = false; Z.semisPot = -1; Z.onglet = "jardin"; if (ov) ov.classList.add("cache");
    cancelAnimationFrame(raf); raf = 0; A.vols.length = 0; A.parts.length = 0;
    son("clic");
    rafraichir();   // prêt pour « Rejouer » avec les derniers déblocages
  }
  function cibleFill() { const e = Z.e || {}; return Math.min(30, 2 + (e.score || 0) * 1.6); }
  function nouveauStade() {
    const st = Z.e.stade || 0;
    if (st > A.cible) palier(A.cible, st, 300);
    A.cible = Math.max(A.cible, st);
  }
  // palier franchi : la serre grandit doucement, les lumières s'allument une à une, balayage et étincelles, le nom brille
  function palier(de, a, delai) {
    try { localStorage.setItem(CLE_STADE, String(a)); } catch (e) {}
    A.sf = de; A.cible = a; A.attente = delai / 1000;
    setTimeout(() => {
      if (!Z.ouvert) return;
      A.balai = 0; son("recompense");
      const nom = ov.querySelector(".serreNom"); nom.classList.remove("brille"); void nom.offsetWidth; nom.classList.add("brille");
      echelle();
      for (let i = 0; i < 26; i++) setTimeout(() => { const a = Math.random() * 6.28, r = (60 + Math.random() * 380) * E.s; etincelles(X(835) + Math.cos(a) * r * 1.6, Y(455) + Math.sin(a) * r, 2, ["#fff3b0", "#ffd27a", "#bff7c4"][i % 3]); }, i * 70);
    }, delai);
  }
  function boucle(ms) {
    if (!Z.ouvert) return;
    const t = ms / 1000, dt = tPrec ? Math.min(.05, t - tPrec) : .016; tPrec = t;
    taille();
    if (A.attente > 0) A.attente -= dt;
    else if (A.sf < A.cible) A.sf = Math.min(A.cible, A.sf + dt * .38);
    A.fill += (cibleFill() - A.fill) * Math.min(1, dt * 1.6);
    if (A.balai >= 0) { A.balai += dt * .55; if (A.balai > 1) A.balai = -1; }
    try { localStorage.setItem(CLE_STADE, String(A.cible)); } catch (e) {}
    dessiner(t); dessinerFx(t, dt);
    Z.t = t;
    raf = requestAnimationFrame(boucle);
  }

  function majHaut() {
    const e = Z.e || {}, st = stades(), s = e.stade || 0;
    const nom = ov.querySelector(".serreNom b"); if (nom.textContent !== st[s].nom) nom.textContent = st[s].nom;
    ov.querySelector(".serrePoints").innerHTML = st.map((_, i) => `<i class="${i <= s ? "on" : ""}"></i>`).join("");
    const nx = st[s + 1], pr = nx ? clamp(((e.score || 0) - st[s].min) / (nx.min - st[s].min), 0, 1) : 1;
    ov.querySelector(".serreBarre i").style.width = Math.round(pr * 100) + "%";
    ov.querySelector(".serreBarre").classList.toggle("pleine", !nx);
    const g = ov.querySelector(".serreGraines b"), n = e.graines || 0;
    if (g.textContent !== String(n)) {
      const de = +g.textContent || 0; g.textContent = n;
      if (Z.ouvert && de !== n) { const p = g.parentNode; p.classList.remove(n > de ? "gagne" : "paye"); void p.offsetWidth; p.classList.add(n > de ? "gagne" : "paye"); }
    }
  }
  // petits dessins (SVG, même trait brun que objets-fx.js) : jamais d'emoji dans le jeu
  const T_D = "#3a2410";
  const DES = {
    relance: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M25 12A10 10 0 1 0 26 19" fill="none" stroke="${T_D}" stroke-width="6" stroke-linecap="round"/><path d="M25 12A10 10 0 1 0 26 19" fill="none" stroke="#6fd14a" stroke-width="3" stroke-linecap="round"/><path d="M27 4l-1 10-9-3z" fill="#6fd14a" stroke="${T_D}" stroke-width="2" stroke-linejoin="round"/></svg>`,
    coeur: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M16 28C7 21 3 16 3 11a6.5 6.5 0 0 1 13-1 6.5 6.5 0 0 1 13 1c0 5-4 10-13 17z" fill="#ff5d73" stroke="${T_D}" stroke-width="2.4" stroke-linejoin="round"/><path d="M8 9.5c1-2 3-2.5 4.5-2" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".75" fill="none"/></svg>`,
    ok: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M6 17l7 7L27 8" fill="none" stroke="${T_D}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 17l7 7L27 8" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    etoile: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M16 3l3.8 8 8.7 1.1-6.4 6 1.7 8.6L16 22.5l-7.8 4.2 1.7-8.6-6.4-6 8.7-1.1z" fill="#ffe06e" stroke="${T_D}" stroke-width="2.2" stroke-linejoin="round"/><path d="M12.5 12.5l2-4" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/></svg>`,
    croix: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M8 8l16 16M24 8L8 24" stroke="${T_D}" stroke-width="7" stroke-linecap="round"/><path d="M8 8l16 16M24 8L8 24" stroke="#e8836b" stroke-width="3.6" stroke-linecap="round"/></svg>`,
    escargot: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M3 26h22c3 0 4-2 4-4l-2-7" fill="#b7d36a" stroke="${T_D}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="14" cy="17" r="8.5" fill="#d9944a" stroke="${T_D}" stroke-width="2.2"/><path d="M14 17m-4 0a4 4 0 1 1 4 4" fill="none" stroke="${T_D}" stroke-width="2" stroke-linecap="round"/><path d="M26 16l-1-6M28 16l2-5" stroke="${T_D}" stroke-width="1.8" stroke-linecap="round"/></svg>`,
    goutte: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M16 3C11 11 7 15 7 20a9 9 0 0 0 18 0c0-5-4-9-9-17z" fill="#5cc4f2" stroke="${T_D}" stroke-width="2.4" stroke-linejoin="round"/><path d="M11.5 19c0-2 1-4 2.5-5.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" fill="none" opacity=".8"/></svg>`,
    ciseaux: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M13 19L27 5M19 19L5 5" stroke="${T_D}" stroke-width="5.5" stroke-linecap="round"/><path d="M13 19L27 5M19 19L5 5" stroke="#c3ccd6" stroke-width="2.4" stroke-linecap="round"/><circle cx="10" cy="23" r="4.5" fill="#ff8a3d" stroke="${T_D}" stroke-width="2.2"/><circle cx="22" cy="23" r="4.5" fill="#ff8a3d" stroke="${T_D}" stroke-width="2.2"/></svg>`,
  };
  function visuel(a) {
    if (a.k) return `<img class="v" src="img/p-${a.k}.png" alt="" style="${a.teinte ? "filter:" + a.teinte : ""}">`;
    if (a.emplacement === "pot") return `<img class="v" src="${icoPot(a)}" alt="">`;
    if (a.emplacement === "lumiere") return `<img class="v" src="${icoLum(a)}" alt="">`;
    if (a.ico === "nectar") return `<span class="v vNectar"><span class="goutte"></span><b>+${a.effet.nectar}</b></span>`;
    if (a.ico === "relance") return `<span class="v vRelance"><i>${DES.relance}</i><span class="goutte"></span></span>`;
    if (a.ico === "coeur") return `<span class="v vCoeur">${DES.coeur}</span>`;
    return `<span class="v"></span>`;
  }
  function majPanneau() {
    if (!ov) return;
    majHaut();
    if (Z.jOff || !Z.jardin) { if (Z.onglet === "jardin") Z.onglet = Z.rayon; Z.semisPot = -1; }
    const ouvert = Z.semisPot >= 0 || Z.onglet !== "jardin", rayon = Z.onglet === "jardin" ? Z.rayon : Z.onglet;
    ov.classList.toggle("tiroirOuvert", ouvert);
    ov.classList.toggle("semis", Z.semisPot >= 0);
    ov.querySelectorAll(".serreOnglets button").forEach(b => b.classList.toggle("actif", Z.semisPot < 0 && b.dataset.o === rayon));
    const e = Z.e || {};
    ov.querySelector(".serreBoutique").classList.toggle("achat", arts().some(a => a.cout && !a_(a.id) && (!a.req || a_(a.req)) && a.cout <= (e.graines || 0)));
    majBacs();
    majTiroir(rayon);
  }
  // le tiroir à droite : la boutique (bonus, plantes, déco) ou le choix du semis pour le bac touché
  function majTiroir(rayon) {
    const e = Z.e || { graines: 0 }, gr = ov.querySelector(".serreRayon"), st = e.stade || 0;
    const titre = ov.querySelector(".serreTitre"), tt = Z.semisPot >= 0 ? "Que planter ?" : "";
    if (titre.textContent !== tt) titre.textContent = tt;
    const cle = JSON.stringify([Z.semisPot >= 0 ? "semis" : rayon, e.v, e.graines, st, e.debloques, e.choix]);
    if (gr.dataset.cle === cle) return;
    gr.dataset.cle = cle;
    if (Z.semisPot >= 0) {
      gr.innerHTML = semis().map(s => {
        const bloque = st < (s.stade || 0), cher = (e.graines || 0) < s.cout;
        return `<button class="tuile ${bloque ? "bloque" : ""} ${cher ? "cher" : ""}" data-semis="${s.k}"><span class="vis"><img class="v" src="img/p-${s.k}.png" alt="">${bloque ? `<i class="cadenas"></i>` : ""}</span><span class="nom">${s.nom}</span><span class="prix"><span class="graine"></span>${s.cout}</span></button>`;
      }).join("") + `<button class="tuile" data-semis=""><span class="vis"><span class="v">${DES.croix}</span></span><span class="nom">Retour</span></button>`;
      return;
    }
    gr.innerHTML = arts().filter(a => a.rayon === rayon).map(a => {
      const pos_ = possede(a), bloque = !pos_ && a.req && !a_(a.req), cher = !pos_ && (e.graines || 0) < a.cout;
      const equipe = a.emplacement && choix(a.emplacement).id === a.id;
      const cls = ["tuile", pos_ ? "possede" : "", bloque ? "bloque" : "", cher ? "cher" : "", equipe ? "equipe" : "", a.variante ? "variante" : "", a.effet && a.effet.graine ? "depart" : ""].join(" ");
      const bas = pos_ ? (a.emplacement ? (equipe ? `<span class="ok">${DES.ok}</span>` : "") : `<span class="ok">${DES.ok}</span>`) : `<span class="prix"><span class="graine"></span>${a.cout}</span>`;
      return `<button class="${cls}" data-id="${a.id}"><span class="vis">${visuel(a)}${bloque ? `<i class="cadenas"></i>` : ""}${a.variante ? `<i class="etoileV">${DES.etoile}</i>` : ""}</span><span class="nom">${a.nom}</span>${bas}</button>`;
    }).join("");
  }
  // les bacs : zones à toucher posées sur les bacs dessinés (le dessin est dans dessinerBac), avec un petit badge d'état
  function majBacs() {
    const gr = ov && ov.querySelector(".serreBacs"); if (!gr) return;
    const ps = (Z.jOff || !Z.jardin) ? [] : pots(), soif = regJ().soif || .25;
    const cle = JSON.stringify([cw, ch, Z.semisPot, ps.map(p => [p.k, Math.round((p.p || 0) * 50), (p.eau || 0) < soif, p.nu, p.taille])]);
    if (gr.dataset.cle === cle) return;
    gr.dataset.cle = cle;
    echelle();
    const px = (b) => `left:${b.x.toFixed(1)}px;top:${b.y.toFixed(1)}px;width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px`;
    let h = ps.map((p, i) => {
      const b = bac(i); if (!b) return "";
      const vise = Z.semisPot === i ? " vise" : "";
      if (!p.k) return `<button class="tuile bac vide${vise}" data-pot="${i}" style="${px(b)}" aria-label="Bac vide : planter"><span class="etat">+</span></button>`;
      const s = semi(p.k) || { nom: p.k }, mure = p.p >= 1;
      const cls = p.nu ? "nu" : p.eau < soif ? "soif" : p.taille ? "taille" : mure ? "mure possede" : "pousse";
      const etat = p.nu ? DES.escargot : p.eau < soif ? DES.goutte : p.taille ? DES.ciseaux : mure ? DES.ok : Math.round(p.p * 100) + " %";
      return `<button class="tuile bac ${cls}${vise}" data-pot="${i}" style="${px(b)}" aria-label="${s.nom}"><span class="etat">${etat}</span></button>`;
    }).join("");
    if (ps.length && ps.length < ORDRE.length - 1) { const b = bac(ps.length); h += `<div class="bac verrou" style="${px(b)}"><i class="cadenas"></i></div>`; }
    gr.innerHTML = h;
  }
  async function toucher(t) {
    if (t.dataset.pot != null) { if (Z.onglet !== "jardin" && Z.semisPot < 0) { Z.onglet = "jardin"; majPanneau(); } if (!Z.occupe) { Z.occupe = true; await toucherPot(+t.dataset.pot); Z.occupe = false; } return; }
    if (t.dataset.semis != null) {
      const k = t.dataset.semis; if (Z.occupe) return;
      if (!k) { fermerTiroir(); return; }
      Z.occupe = true; await semer(Z.semisPot, k); Z.occupe = false; return;
    }
    const a = art(t.dataset.id); if (!a || Z.occupe) return;
    erreur("");
    if (possede(a)) {
      if (!a.emplacement || choix(a.emplacement).id === a.id) { t.classList.remove("hop"); void t.offsetWidth; t.classList.add("hop"); return; }
      Z.occupe = true;
      try { await api("/choisir", { id: a.id }); son("planter"); const [x, y] = pos(t); etincelles(x, y, 8, a.couleur || "#ffe39a"); }
      catch (e) { tremble(t, e.message); }
      Z.occupe = false; return;
    }
    Z.occupe = true;
    const [x, y] = pos(t), sg = ov.querySelector(".serreGraines .graine"), [gx, gy] = pos(sg);
    try {
      const avant = (Z.e && Z.e.stade) || 0;
      await api("/debloquer", { id: a.id });
      son("planter"); vibrer(30);
      echelle(); const cible = a.rayon === "plantes" ? [X(ETABLI[0]), Y(ETABLI[1])] : [X(FONTAINE[0]), Y(FONTAINE[1])];
      for (let i = 0; i < 7; i++) A.vols.push({ x0: gx, y0: gy, x1: x, y1: y, h: 30, d: i * .05, dur: .45, t: 0 });
      for (let i = 0; i < 6; i++) A.vols.push({ x0: x, y0: y, x1: cible[0] + (Math.random() - .5) * 60, y1: cible[1] + (Math.random() - .5) * 20, h: 70, d: .5 + i * .06, dur: .7, t: 0 });
      if (a.rayon === "plantes") A.pousses[a.id] = (Z.t || 0) + 1.1;
      const nt = ov.querySelector(`.tuile[data-id="${a.id}"]`); if (nt) { nt.classList.add("neuve"); }
      if (((Z.e && Z.e.stade) || 0) <= avant) etincelles(x, y, 10, "#bff7c4");
    } catch (e) { tremble(t, e.message); }
    Z.occupe = false;
  }
  function tremble(t, msg) {
    const n = ov.querySelector(`.tuile[data-id="${t.dataset.id}"]`) || t;
    n.classList.remove("non"); void n.offsetWidth; n.classList.add("non");
    erreur(msg || "Pas possible pour l'instant."); vibrer([20, 40, 20]);
  }
  function vibrer(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  // ------------------------------------------------------------ bouton de l'écran titre
  let bt = null;
  function majBouton() {
    const titre = document.querySelector("#ecranTitre");
    if (!titre || !Z.cat) return;
    if (!bt) {
      bt = el("button", "btSerre cache", `<span class="pot">${potIco()}</span><span class="txt">La serre</span><span class="n"><span class="graine"></span><b>0</b></span><i class="pret"></i>`);
      bt.id = "btSerre"; bt.onclick = ouvrir; titre.appendChild(bt);
    }
    bt.classList.toggle("cache", !Z.dispo);
    const e = Z.e || {}; bt.querySelector("b").textContent = e.graines || 0;
    const achat = arts().some(a => a.cout && !a_(a.id) && (!a.req || a_(a.req)) && a.cout <= (e.graines || 0));
    bt.classList.toggle("achat", achat);
    majBadge();
  }

  // synchro douce : serre ouverte toutes les 2,5 s, écran titre / fin toutes les 8 s, rien pendant la partie
  let tSync = 0;
  setInterval(() => {
    if (!Z.cat || document.hidden) return;
    const vis = (s) => { const x = document.querySelector(s); return x && !x.classList.contains("cache"); };
    tSync += 2.5;
    if (Z.ouvert || ((vis("#ecranTitre") || vis("#ecranFin")) && tSync >= 8)) { tSync = 0; rafraichir(); }
  }, 2500);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Z.cat) rafraichir(); });
  addEventListener("resize", () => { if (Z.ouvert) setTimeout(() => { taille(); }, 100); });

  window.Serre = { depart, gagner, majFin, ouvrir, fermer, gainPartie, recompense,
    recompenses(f) { if (typeof f === "function") fRecomp.push(f); }, get dispo() { return Z.dispo; } };
  // accès pour les tests automatiques
  window.__serre = {
    get e() { return Z.e; }, get dispo() { return Z.dispo; }, get ouvert() { return Z.ouvert; }, get anim() { return { sf: A.sf, cible: A.cible, fill: A.fill, balai: A.balai }; },
    rafraichir, ouvrir, fermer, onglet: (o) => { if (o === "jardin") { fermerTiroir(); return; } Z.onglet = Z.rayon = o; Z.semisPot = -1; majPanneau(); },
    toucher: (id) => { const t = ov && ov.querySelector(`.tuile[data-id="${id}"]`); return t ? toucher(t) : Promise.resolve(); },
    get jardin() { return Z.jardin; }, get moi() { return MOI; }, get autres() { return autres(); }, get journal() { return journal.slice(); }, get outilCourant() { return Z.outil; }, get semisPot() { return Z.semisPot; },
    outil: (o) => { Z.outil = ["main", "arrosoir", "secateur"].includes(o) ? o : "main"; },
    toucherPot, semer, arroser, tailler, chasser, poser, placeDeco, presence, bonus: bonusJardin,
    get revele() { return { ouvert: R.ouvert, mode: R.mode, k: R.k, pid: R.pid, aRevele: aRevele(), dons: dons() }; },
    don: (c) => { const b = ov && ov.querySelector(`.rvDon[data-don="${c}"]`); return b && !b.disabled ? choisirDon(b) : Promise.resolve(false); },
    suite: () => apresRevele(), plusTard: () => { R.tard = true; cacherRevele(); }, montrer: () => suiteRevele(true), forme,
    oublierVues: () => { try { localStorage.removeItem(CLE_VUES); } catch (e) {} },
    finirAnim: () => { A.sf = A.cible; A.attente = 0; A.fill = cibleFill(); Object.keys(A.pousses).forEach(k => A.pousses[k] = -9); },
  };
  charger();
})();
