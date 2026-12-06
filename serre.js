// Jardin à deux — la serre commune : progression partagée par le couple, entre les parties.
// État gardé dans le téléphone et partagé à deux par les relais (serre-local.js, sans PC) ; catalogue dans serre-catalogue.json.
// Branchements dans jeu.js : nouvelleSim -> Serre.depart(sim) ; finir -> Serre.gagner(S) ; majFin -> Serre.majFin(V).
// Récompenses de fin de niveau (progression) : Serre.recompenses(f) — voir « récompenses de fin de niveau » plus bas.
"use strict";
(function () {
  const BASE = location.pathname.replace(/[^/]*$/, "");
  const CLE_STADE = "jardin-serre-stade", CLE_ETAT = "jardin-serre-etat";
  const Z = { dispo: false, e: null, cat: null, ouvert: false, onglet: "bonus", occupe: false, vFin: -1,
    jardin: null, jOff: false, filVu: -1, fetes: new Set(), semisPot: -1, outil: "main", vise: -1, tTouche: 0 };
  // jardin vivant (pots plantés, soins à deux) : logique ici ; rendu provisoire dans l'onglet « jardin » du panneau
  // identité de ce téléphone pour la présence et l'arrosage à deux (par onglet : deux onglets = deux jardiniers)
  const MOI = (() => { let m = null; try { m = sessionStorage.getItem("jardin-serre-moi"); } catch (e) {}
    if (!m || !/^[A-Za-z0-9-]{4,24}$/.test(m)) { m = "j-" + Math.random().toString(36).slice(2, 10); try { sessionStorage.setItem("jardin-serre-moi", m); } catch (e) {} }
    return m; })();
  const COULEUR = ["#ff8fb1", "#7fe6e0", "#ffd54a", "#c9a0ff", "#9be36a"][[...MOI].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 5];
  let ov, cv, ctx, fx, fctx, cw = 0, ch = 0, dpr = 1, raf = 0, tPrec = 0;
  const A = { sf: 0, cible: 0, fill: 0, balai: -1, lueur: 0, parts: [], vols: [], pousses: {} };
  const IMGS = {};   // img/serre/stade-N.png (visuels ChatGPT, facultatifs)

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
    if (!avant || avant.v !== e.v) { majBouton(); if (Z.ouvert) { majPanneau(); nouveauStade(); } }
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
    stades().forEach((s, i) => { const im = new Image(); im.onload = () => { IMGS[i] = im; }; im.src = "img/serre/stade-" + i + ".png"; });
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
    s.nectar += nectar; s.coeurs += coeurs; s.rg.offerte = relance;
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
  function posPot(i) { const t = ov && ov.querySelector(`.tuile[data-pot="${i}"]`); return t && Z.onglet === "jardin" ? pos(t) : null; }
  function secouer(i, cls) {
    const t = ov && ov.querySelector(`.tuile[data-pot="${i}"]`); if (!t) return;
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
    if (ok) { son("planter"); vibrer(25); Z.semisPot = -1; majPanneau(); secouer(i, "neuve"); try { if (window.PlantesAnim) PlantesAnim.ev("pose", "serre-" + i); } catch (e) {} }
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
    son("touche"); secouer(i, "neuve"); return Promise.resolve(true);   // mûre et désaltérée : elle se balance au toucher
  }
  // présence : l'autre voit où on touche (toutes les 600 ms quand la serre est ouverte)
  let tPres = 0, presEnCours = false;
  async function presence(part) {
    if (Z.jOff || !Z.dispo || presEnCours) return;
    presEnCours = true;
    const corps = { qui: MOI, x: 0, y: 0, o: Z.outil, c: COULEUR, vu: Date.now() - Z.tTouche < 3000 };
    if (Z.vise >= 0 && Z.vise < pots().length) { corps.x = (Z.vise + .5) / Math.max(1, pots().length); corps.y = .8; }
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

  // ------------------------------------------------------------ dessin : la serre
  function f(k) { return doux(A.sf - (k - 1)); }   // apparition des éléments du stade k (0 -> 1)
  function geometrie() {
    const ZW = cw * .56, sf = A.sf;
    const cx = ZW * .5 + 4, sol = ch * .79;
    const hTot = Math.min((sol - 62) * (.6 + .1 * sf), sol - 104);   // le dôme reste sous le nom du stade
    const gw = ZW * (.46 + .09 * sf), gh = hTot * lerp(.6, .64, sf / 4), rh = hTot - gh;
    return { ZW, cx, sol, gw, gh, rh, x0: cx - gw / 2, x1: cx + gw / 2, toit: sol - gh };
  }
  function toitY(G, s) { const u = 2 * s - 1, gable = 1 - Math.abs(u), arc = Math.sqrt(Math.max(0, 1 - u * u)); return G.toit - G.rh * lerp(gable, arc, f(4)) * lerp(.85, 1, f(4)); }
  function cheminToit(c, G) { c.moveTo(G.x0, G.sol); c.lineTo(G.x0, G.toit); for (let i = 0; i <= 28; i++) { const s = i / 28; c.lineTo(G.x0 + s * G.gw, toitY(G, s)); } c.lineTo(G.x1, G.sol); c.closePath(); }

  function dessiner(t) {
    const c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const G = geometrie(), nuit = doux((A.sf - 1.25) / 1.2) * .9, lum = choix("lumiere").couleur, potA = choix("pot");
    // ciel
    const ciel = c.createLinearGradient(0, 0, 0, G.sol);
    ciel.addColorStop(0, mix("#9fd3ee", "#1b2550", nuit)); ciel.addColorStop(.6, mix("#cfe9ef", "#5b4a86", nuit)); ciel.addColorStop(1, mix("#f7ecd0", "#f0a06b", nuit));
    c.fillStyle = ciel; c.fillRect(0, 0, cw, ch);
    if (nuit > .3) {   // étoiles
      for (let i = 0; i < 60; i++) { const x = hasard(i) * cw, y = hasard(i + 50) * G.sol * .7, a = (nuit - .3) * (.5 + .5 * Math.sin(t * 2 + i * 3)); c.fillStyle = `rgba(255,250,230,${a})`; c.fillRect(x, y, 1.6, 1.6); }
    }
    // visuel ChatGPT du stade (s'il existe), en fondu entre deux stades
    const i0 = Math.floor(A.sf), i1 = Math.min(stades().length - 1, i0 + 1), fr = A.sf - i0;
    const avecImage = !!IMGS[i0];
    if (avecImage) {
      couvrir(c, IMGS[i0], 1);
      if (fr > .01 && IMGS[i1]) couvrir(c, IMGS[i1], fr);
    } else {
      collines(c, G, nuit, t);
      serre(c, G, t, nuit, lum, potA);
    }
    // lumières et lucioles (stade 2+), par-dessus le visuel aussi
    lucioles(c, G, t, lum);
    // étagère du premier plan : les plantes débloquées, dans les pots choisis
    etagereAvant(c, G, t, potA);
    // balayage de lumière (palier franchi)
    if (A.balai >= 0) {
      const p = A.balai, x = lerp(-cw * .3, cw * .8, p);
      c.save(); c.globalCompositeOperation = "lighter";
      const g = c.createLinearGradient(x - 90, 0, x + 90, ch * .4);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(.5, `rgba(255,250,220,${.45 * Math.sin(p * Math.PI)})`); g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.beginPath(); cheminToit(c, G); c.fill(); c.restore();
    }
  }
  function couvrir(c, im, a) {
    const ZW = cw * .56 + 40, s = Math.max(ZW / im.width, ch / im.height), w = im.width * s, h = im.height * s;
    c.save(); c.globalAlpha = a; c.drawImage(im, (ZW - w) / 2, (ch - h) / 2, w, h);
    const g = c.createLinearGradient(ZW - 60, 0, ZW, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(20,16,10,.5)");
    c.fillStyle = g; c.fillRect(ZW - 60, 0, 60, ch); c.restore();
  }
  function collines(c, G, nuit, t) {
    // arbres au loin
    for (let i = 0; i < 9; i++) {
      const x = hasard(i + 7) * cw * .62, r = 26 + hasard(i + 2) * 30, y = G.sol - 6;
      c.fillStyle = mix(i % 2 ? "#6fa858" : "#5b9448", "#1e2f3a", nuit * .85);
      c.beginPath(); c.arc(x, y - r * .5, r, 0, 7); c.arc(x + r * .7, y - r * .2, r * .7, 0, 7); c.arc(x - r * .7, y - r * .15, r * .65, 0, 7); c.fill();
    }
    c.fillStyle = mix("#7dbb55", "#24402a", nuit);
    c.beginPath(); c.moveTo(0, G.sol - 10); for (let x = 0; x <= cw; x += 20) c.lineTo(x, G.sol - 10 + Math.sin(x * .013) * 6); c.lineTo(cw, ch); c.lineTo(0, ch); c.fill();
    c.fillStyle = mix("#5e9c3c", "#1c3320", nuit);
    c.fillRect(0, G.sol + 6, cw, ch);
    // allée de pierres jusqu'à la porte
    c.fillStyle = mix("#d9c7a0", "#6d6070", nuit);
    for (let i = 0; i < 4; i++) { const y = G.sol + 12 + i * 14, w = 26 + i * 8; c.beginPath(); c.ellipse(G.cx + Math.sin(i * 2) * 6, y, w / 2, 4 + i, 0, 0, 7); c.fill(); }
  }
  function serre(c, G, t, nuit, lum, potA) {
    const bois = mix("#8b6a4a", "#f4f1e6", doux(A.sf - .4)), ep = 2.5 + A.sf * .4;
    // ombre au sol
    c.fillStyle = "rgba(0,0,0,.18)"; c.beginPath(); c.ellipse(G.cx, G.sol + 4, G.gw * .58, 9, 0, 0, 7); c.fill();
    // intérieur : vitre + lueur chaude le soir
    c.save(); c.beginPath(); cheminToit(c, G); c.clip();
    const vit = c.createLinearGradient(0, G.toit - G.rh, 0, G.sol);
    vit.addColorStop(0, mix("#d9f1f7", "#2e3a5e", nuit)); vit.addColorStop(1, mix("#bfe3e6", "#3c3a52", nuit));
    c.fillStyle = vit; c.fillRect(G.x0, G.toit - G.rh - 40, G.gw, G.gh + G.rh + 40);
    if (f(3) > 0) { const g = c.createRadialGradient(G.cx, G.sol - G.gh * .4, 4, G.cx, G.sol - G.gh * .4, G.gw * .7); g.addColorStop(0, rgba(lum, .38 * f(3))); g.addColorStop(1, rgba(lum, 0)); c.fillStyle = g; c.fillRect(G.x0, G.toit - G.rh, G.gw, G.gh + G.rh); }
    // sol carrelé
    c.fillStyle = mix("#c79a6b", "#5a4438", nuit * .7); c.fillRect(G.x0, G.sol - 10, G.gw, 10);
    // grandes plantes au sol (stade 1+)
    const grandes = ["tournesol", "sarracenie", "rose", "nepenthes", "lavande", "dionee"];
    const ng = Math.min(grandes.length, Math.ceil(A.sf * 1.5));
    for (let i = 0; i < ng; i++) {
      const s = doux((A.sf * 1.5 - i) * 1.2), cote = i % 2 ? 1 : -1, rang = Math.floor(i / 2);
      const x = G.cx + cote * (G.gw * (.4 - rang * .12));
      plante(c, grandes[i], x, G.sol - 6, G.gh * (.5 - rang * .06), t, null, s * f(1));
    }
    // étagères avec pots et pousses
    const ne = 1 + (A.sf >= .5 ? 1 : 0) + (A.sf >= 2.5 ? 1 : 0);
    const places = Math.max(3, Math.floor((G.gw - 60) / 34));
    let n = 0;
    for (let e = 0; e < ne; e++) {
      const fe = e === 0 ? 1 : e === 1 ? doux(A.sf * 2) : doux((A.sf - 2.5) * 2);
      const y = G.sol - G.gh * (.24 + e * .27), xa = G.cx - (G.gw - 70) / 2, xb = G.cx + (G.gw - 70) / 2;
      c.fillStyle = `rgba(110,74,40,${fe})`; c.fillRect(xa - 6, y, (xb - xa + 12) * fe, 5);
      c.fillStyle = `rgba(70,46,24,${fe})`; c.fillRect(xa - 6, y + 5, (xb - xa + 12) * fe, 2);
      c.fillRect(xa, y + 7, 3, 9 * fe); c.fillRect(xb - 3, y + 7, 3, 9 * fe);
      for (let p = 0; p < places; p++) {
        const s = clamp(A.fill - n, 0, 1); n++;
        if (s <= 0 || fe < .6) continue;
        const x = lerp(xa + 14, xb - 14, places > 1 ? p / (places - 1) : .5), w = 20;
        c.save(); c.globalAlpha = Math.min(1, s * 2);
        dessinerPot(c, x, y, w, 16, potA, t);
        terreEtPousse(c, x, y - 16, w, doux(s), t, e * 31 + p * 7 + 1);
        c.restore();
      }
    }
    // suspensions (stade 4)
    if (f(4) > 0) {
      for (let i = 0; i < 3; i++) {
        const s = (i + 1) / 4, x = G.x0 + s * G.gw, yh = toitY(G, s) + 4, L = G.rh * .5 * f(4) + 10, by = yh + L;
        c.strokeStyle = "rgba(60,44,30,.8)"; c.lineWidth = 1; c.beginPath(); c.moveTo(x, yh); c.lineTo(x - 9, by); c.moveTo(x, yh); c.lineTo(x + 9, by); c.stroke();
        c.fillStyle = mix("#9a6a3c", "#000000", .1); c.beginPath(); c.ellipse(x, by, 11, 6, 0, 0, Math.PI); c.fill();
        c.strokeStyle = "#4f9a34"; c.lineWidth = 2;
        for (let k = -2; k <= 2; k++) { const len = (16 + hasard(i * 5 + k) * 22) * f(4), sw = Math.sin(t * 1.4 + k + i) * 3; c.beginPath(); c.moveTo(x + k * 4, by); c.quadraticCurveTo(x + k * 6 + sw, by + len * .6, x + k * 7 + sw * 1.5, by + len); c.stroke(); c.fillStyle = k % 2 ? "#ff8fb1" : "#7cc456"; c.beginPath(); c.arc(x + k * 7 + sw * 1.5, by + len, 2.5, 0, 7); c.fill(); }
      }
    }
    c.restore();
    // armature : soubassement, montants, toit, porte
    c.fillStyle = mix("#9a7a5a", "#5d5560", nuit * .6); c.fillRect(G.x0 - 4, G.sol - 12, G.gw + 8, 14);
    c.fillStyle = "rgba(0,0,0,.15)"; for (let x = G.x0; x < G.x1; x += 16) c.fillRect(x, G.sol - 12, 1, 14);
    c.strokeStyle = bois; c.lineWidth = ep; c.lineJoin = "round";
    c.beginPath(); cheminToit(c, G); c.stroke();
    const nm = 4 + Math.round(A.sf);
    c.lineWidth = ep * .55;
    c.beginPath();
    for (let i = 1; i < nm; i++) { const s = i / nm, x = G.x0 + s * G.gw; c.moveTo(x, G.sol - 12); c.lineTo(x, toitY(G, s)); }
    c.moveTo(G.x0, G.toit); c.lineTo(G.x1, G.toit);
    c.moveTo(G.x0, G.sol - G.gh * .5); c.lineTo(G.x1, G.sol - G.gh * .5);
    c.stroke();
    // reflets sur les vitres
    c.save(); c.beginPath(); cheminToit(c, G); c.clip(); c.globalAlpha = .22 * (1 - nuit * .6); c.fillStyle = "#ffffff";
    for (let i = 0; i < 3; i++) { const x = G.x0 + G.gw * (.12 + i * .3); c.beginPath(); c.moveTo(x, G.sol); c.lineTo(x + 14, G.sol); c.lineTo(x + 60, G.toit - G.rh); c.lineTo(x + 46, G.toit - G.rh); c.fill(); }
    c.restore();
    // porte
    const pw = Math.min(46, G.gw * .16), ph = G.gh * .62;
    c.fillStyle = rgba("#1d2a1a", .25); c.fillRect(G.cx - pw / 2, G.sol - 12 - ph, pw, ph);
    c.strokeStyle = bois; c.lineWidth = ep * .7; c.strokeRect(G.cx - pw / 2, G.sol - 12 - ph, pw, ph);
    c.beginPath(); c.moveTo(G.cx, G.sol - 12 - ph); c.lineTo(G.cx, G.sol - 12); c.stroke();
    c.fillStyle = "#f0c35a"; c.beginPath(); c.arc(G.cx - 4, G.sol - 12 - ph * .45, 2, 0, 7); c.arc(G.cx + 4, G.sol - 12 - ph * .45, 2, 0, 7); c.fill();
    // lanterneau (stade 4)
    if (f(4) > 0) {
      const ay = toitY(G, .5), lw = G.gw * .13, lh = G.rh * .32 * f(4);
      c.fillStyle = mix("#d9f1f7", "#3e4a70", nuit); c.fillRect(G.cx - lw / 2, ay - lh, lw, lh);
      if (nuit > 0) { c.fillStyle = rgba(lum, .45 * f(4) * nuit); c.fillRect(G.cx - lw / 2, ay - lh, lw, lh); }
      c.strokeStyle = bois; c.lineWidth = ep * .7; c.strokeRect(G.cx - lw / 2, ay - lh, lw, lh);
      c.beginPath(); c.moveTo(G.cx - lw * .6, ay - lh); c.quadraticCurveTo(G.cx, ay - lh - lw * .7 * f(4), G.cx + lw * .6, ay - lh); c.stroke();
      c.fillStyle = "#f0c35a"; c.beginPath(); c.arc(G.cx, ay - lh - lw * .38 * f(4) - 4, 3 * f(4), 0, 7); c.fill();
    }
    // lierre qui grimpe (stade 3+)
    if (f(3) > 0) lierre(c, G, t, f(3));
    // guirlande (stade 2+)
    if (f(2) > 0) guirlande(c, G, t, lum, f(2), nuit);
  }
  function lierre(c, G, t, g) {
    const chemins = [
      [[G.x0, G.sol - 8], [G.x0, G.toit], ...Array.from({ length: 8 }, (_, i) => [G.x0 + (i + 1) / 18 * G.gw, toitY(G, (i + 1) / 18)])],
      [[G.x1, G.sol - 8], [G.x1, G.toit], ...Array.from({ length: 8 }, (_, i) => [G.x1 - (i + 1) / 18 * G.gw, toitY(G, 1 - (i + 1) / 18)])],
      [[G.cx - G.gw * .3, G.sol - 10], [G.cx - G.gw * .3 - 6, G.sol - G.gh * .55]],
      [[G.cx + G.gw * .3, G.sol - 10], [G.cx + G.gw * .3 + 5, G.sol - G.gh * .45]],
    ];
    chemins.forEach((pts, ci) => {
      let L = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
      const lim = L * g; let fait = 0, k = 0;
      c.strokeStyle = "#3d6e22"; c.lineWidth = 2;
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length && fait < lim; i++) {
        const d = seg[i - 1], u = Math.min(1, (lim - fait) / d);
        const ax = pts[i - 1][0], ay = pts[i - 1][1], bx = lerp(ax, pts[i][0], u), by = lerp(ay, pts[i][1], u);
        c.lineTo(bx, by);
        // feuilles le long du segment
        for (let s = 0; s < d * u; s += 8) {
          const px = lerp(ax, pts[i][0], s / d), py = lerp(ay, pts[i][1], s / d), cote = (k++ % 2) ? 1 : -1, sw = Math.sin(t * 1.6 + k) * .25;
          const tail = 4.2 + hasard(k + ci * 40) * 2.4;
          c.save(); c.translate(px, py); c.rotate(cote * .9 + sw);
          c.fillStyle = (k % 3) ? "#4f9a34" : "#6dbb46"; c.beginPath(); c.ellipse(cote * tail * .7, 0, tail, tail * .62, 0, 0, 7); c.fill();
          if (f(4) > 0 && hasard(k * 3 + ci) > .82) { c.fillStyle = hasard(k) > .5 ? "#ffc0d9" : "#fff6e0"; c.beginPath(); c.arc(cote * tail * 1.4, 0, 2.2 * f(4), 0, 7); c.fill(); }
          c.restore();
        }
        fait += d;
      }
      c.stroke();
    });
  }
  function guirlande(c, G, t, lum, g, nuit) {
    const brins = f(4) > 0 ? 3 : 2;
    for (let b = 0; b < brins; b++) {
      const ya = G.toit + 6 + b * 10, sag = 14 + b * 4;
      const xa = G.x0 + 8, xb = G.x1 - 8, nb = 9 + b * 2;
      c.strokeStyle = "rgba(40,30,20,.75)"; c.lineWidth = 1.2;
      c.beginPath(); for (let i = 0; i <= 20; i++) { const s = i / 20, x = lerp(xa, xb, s), y = ya + Math.sin(s * Math.PI * (b + 1)) * sag * (b ? .6 : 1); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
      const allumees = Math.floor(nb * g + .001);
      for (let i = 0; i < nb; i++) {
        const s = (i + .5) / nb, x = lerp(xa, xb, s), y = ya + Math.sin(s * Math.PI * (b + 1)) * sag * (b ? .6 : 1) + 3;
        const on = i < allumees, sc = .75 + .25 * Math.sin(t * 3 + i * 1.7 + b);
        if (on) {
          c.save(); c.globalCompositeOperation = "lighter";
          const r = (10 + nuit * 10) * sc, gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(lum, .7)); gr.addColorStop(1, rgba(lum, 0));
          c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.restore();
        }
        c.fillStyle = on ? mix(lum, "#ffffff", .55) : "rgba(90,80,70,.8)";
        c.beginPath(); c.ellipse(x, y, 2.2, 3, 0, 0, 7); c.fill();
      }
    }
  }
  function lucioles(c, G, t, lum) {
    const g = f(2); if (g <= 0) return;
    const n = Math.round((10 + 10 * f(4)) * g);
    c.save(); c.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const bx = hasard(i + 100) * G.ZW, by = G.sol - hasard(i + 200) * (G.gh + G.rh) * .95;
      const x = bx + Math.sin(t * .4 + i * 2.1) * 26 + Math.sin(t * 1.3 + i) * 6, y = by + Math.cos(t * .5 + i * 1.3) * 16;
      const a = (.35 + .65 * Math.max(0, Math.sin(t * 1.8 + i * 4.7))) * g, r = 7;
      const gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, rgba(i % 3 ? "#e6ff8a" : lum, .9 * a)); gr.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = gr; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }
    c.restore();
  }
  function etagereAvant(c, G, t, potA) {
    const ps = plantesSerre(), y = ch - 16, xa = 14, xb = G.ZW - 10;
    // planche
    const pg = c.createLinearGradient(0, y, 0, y + 14); pg.addColorStop(0, "#a8774a"); pg.addColorStop(.4, "#8a5a2e"); pg.addColorStop(1, "#5a381a");
    c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(xa + 4, y + 14, xb - xa - 8, 4);
    c.fillStyle = pg; rond(c, xa, y, xb - xa, 14, 4); c.fill();
    c.fillStyle = "rgba(255,230,190,.25)"; c.fillRect(xa + 3, y + 1, xb - xa - 6, 2);
    const n = Math.max(1, ps.length), pas = Math.min(64, (xb - xa - 20) / n);
    const x0 = (xa + xb) / 2 - pas * (n - 1) / 2;
    if (!ps.length) { dessinerPot(c, x0, y, 30, 24, potA, t); terreEtPousse(c, x0, y - 24, 30, 0, t, 1); return; }
    ps.forEach((a, i) => {
      const x = x0 + i * pas, t0 = A.pousses[a.id], s = t0 == null ? 1 : doux((t - t0) / 1.1);
      const w = Math.min(34, pas * .62);
      dessinerPot(c, x, y, w, w * .78, potA, t);
      plante(c, a.k, x, y - w * .66, Math.min(70, pas * 1.2), t, a.teinte, s) || terreEtPousse(c, x, y - w * .78, w, s, t, i + 2);
      if (a.variante) { const sc = .6 + .4 * Math.sin(t * 3 + i); c.fillStyle = `rgba(255,224,110,${.9 * s})`; etoile(c, x + w * .45, y - w * .9, 4 * sc); }
    });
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

  // ------------------------------------------------------------ écran de la serre
  function construire() {
    if (ov) return;
    const scene = document.querySelector("#scene") || document.body;
    ov = el("div", "serre cache"); ov.id = "ecranSerre";
    ov.innerHTML = `<canvas class="serreFond"></canvas>
      <div class="serreHaut">
        <button class="serreRetour" aria-label="Retour"><i></i></button>
        <div class="serreNom"><b></b><div class="serrePoints"></div><div class="serreBarre"><i></i></div></div>
      </div>
      <div class="serrePanneau">
        <div class="serreTete">
          <div class="serreOnglets">
            <button data-o="jardin" aria-label="Jardin"><img src="img/p-souci.png" alt=""></button>
            <button data-o="bonus" aria-label="Bonus"><span class="goutte"></span></button>
            <button data-o="plantes" aria-label="Plantes"><img src="img/p-sarracenie.png" alt=""></button>
            <button data-o="deco" aria-label="Déco">${potIco()}</button>
          </div>
          <div class="serreGraines"><span class="graine"></span><b>0</b></div>
        </div>
        <div class="serreGrille"></div>
        <p class="erreur serreErreur"></p>
      </div>
      <canvas class="serreFx"></canvas>`;
    scene.appendChild(ov);
    cv = ov.querySelector(".serreFond"); ctx = cv.getContext("2d");
    fx = ov.querySelector(".serreFx"); fctx = fx.getContext("2d");
    ov.querySelector(".serreRetour").onclick = fermer;
    ov.querySelectorAll(".serreOnglets button").forEach(b => b.onclick = () => { Z.onglet = b.dataset.o; Z.semisPot = -1; erreur(""); majPanneau(); son("clic"); });
    ov.querySelector(".serreGrille").addEventListener("click", (ev) => { const t = ev.target.closest(".tuile"); if (t) toucher(t); });
  }
  function taille() {
    const s = document.querySelector("#scene") || document.body;
    const w = s.clientWidth || innerWidth, h = s.clientHeight || innerHeight, d = Math.min(2, devicePixelRatio || 1);
    if (w === cw && h === ch && d === dpr) return;
    cw = w; ch = h; dpr = d;
    [cv, fx].forEach(x => { x.width = Math.round(w * d); x.height = Math.round(h * d); x.style.width = w + "px"; x.style.height = h + "px"; });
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
  }
  function fermer() {
    if (Z.ouvert) presence(true);
    Z.ouvert = false; Z.semisPot = -1; if (ov) ov.classList.add("cache");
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
      const G = geometrie();
      for (let i = 0; i < 26; i++) setTimeout(() => etincelles(G.cx + (Math.random() - .5) * G.gw, G.toit - Math.random() * G.rh, 2, ["#fff3b0", "#ffd27a", "#bff7c4"][i % 3]), i * 70);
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
    ov.querySelectorAll(".serreOnglets button").forEach(b => { b.classList.toggle("actif", b.dataset.o === Z.onglet); if (b.dataset.o === "jardin") b.classList.toggle("cache", Z.jOff || !Z.jardin); });
    if (Z.onglet === "jardin") { if (Z.jOff || !Z.jardin) Z.onglet = "bonus"; else return majGrilleJardin(); }
    const e = Z.e || { graines: 0 }, liste = arts().filter(a => a.rayon === Z.onglet);
    const cle = JSON.stringify([Z.onglet, e.v, e.graines, e.debloques, e.choix]);
    const gr = ov.querySelector(".serreGrille");
    if (gr.dataset.cle === cle) return;
    gr.dataset.cle = cle;
    gr.innerHTML = liste.map(a => {
      const pos_ = possede(a), bloque = !pos_ && a.req && !a_(a.req), cher = !pos_ && (e.graines || 0) < a.cout;
      const equipe = a.emplacement && choix(a.emplacement).id === a.id;
      const cls = ["tuile", pos_ ? "possede" : "", bloque ? "bloque" : "", cher ? "cher" : "", equipe ? "equipe" : "", a.variante ? "variante" : "", a.effet && a.effet.graine ? "depart" : ""].join(" ");
      const bas = pos_ ? (a.emplacement ? (equipe ? `<span class="ok">${DES.ok}</span>` : "") : `<span class="ok">${DES.ok}</span>`) : `<span class="prix"><span class="graine"></span>${a.cout}</span>`;
      return `<button class="${cls}" data-id="${a.id}"><span class="vis">${visuel(a)}${bloque ? `<i class="cadenas"></i>` : ""}${a.variante ? `<i class="etoileV">${DES.etoile}</i>` : ""}</span><span class="nom">${a.nom}</span>${bas}</button>`;
    }).join("");
  }
  // onglet « jardin » (rendu provisoire) : un pot par tuile, ou le choix du semis pour le pot touché
  function majGrilleJardin() {
    const e = Z.e || {}, gr = ov.querySelector(".serreGrille"), st = e.stade || 0;
    const cle = JSON.stringify(["jardin", Z.semisPot, e.graines, st, (Z.jardin.pots || []).map(p => [p.k, Math.round((p.p || 0) * 50), Math.round((p.eau || 0) * 10), p.nu, p.taille]), e.choix]);
    if (gr.dataset.cle === cle) return;
    gr.dataset.cle = cle;
    if (Z.semisPot >= 0) {
      gr.innerHTML = semis().map(s => {
        const bloque = st < (s.stade || 0), cher = (e.graines || 0) < s.cout;
        return `<button class="tuile ${bloque ? "bloque" : ""} ${cher ? "cher" : ""}" data-semis="${s.k}"><span class="vis"><img class="v" src="img/p-${s.k}.png" alt="">${bloque ? `<i class="cadenas"></i>` : ""}</span><span class="nom">${s.nom}</span><span class="prix"><span class="graine"></span>${s.cout}</span></button>`;
      }).join("") + `<button class="tuile" data-semis=""><span class="vis"><span class="v">${DES.croix}</span></span><span class="nom">Retour</span></button>`;
      return;
    }
    const potA = choix("pot"), soif = regJ().soif || .25;
    gr.innerHTML = pots().map((p, i) => {
      if (!p.k) return `<button class="tuile" data-pot="${i}"><span class="vis"><img class="v" src="${icoPot(potA)}" alt=""></span><span class="nom">+</span></button>`;
      const s = semi(p.k) || { nom: p.k }, mure = p.p >= 1, etat = p.nu ? DES.escargot : p.eau < soif ? DES.goutte : p.taille ? DES.ciseaux : mure ? DES.ok : Math.round(p.p * 100) + " %";
      return `<button class="tuile ${mure ? "possede" : ""}" data-pot="${i}"><span class="vis"><img class="v" src="img/p-${p.k}.png" alt="" style="transform:scale(${(.35 + .65 * Math.min(1, p.p)).toFixed(2)})"></span><span class="nom">${s.nom}</span><span class="prix">${etat}</span></button>`;
    }).join("");
  }
  async function toucher(t) {
    if (t.dataset.pot != null) { if (!Z.occupe) { Z.occupe = true; await toucherPot(+t.dataset.pot); Z.occupe = false; } return; }
    if (t.dataset.semis != null) {
      const k = t.dataset.semis; if (Z.occupe) return;
      if (!k) { Z.semisPot = -1; majPanneau(); return; }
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
      const G = geometrie(), cible = a.rayon === "plantes" ? [G.ZW * .5, ch - 40] : [G.cx, G.toit];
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
    rafraichir, ouvrir, fermer, onglet: (o) => { Z.onglet = o; majPanneau(); },
    toucher: (id) => { const t = ov && ov.querySelector(`.tuile[data-id="${id}"]`); return t ? toucher(t) : Promise.resolve(); },
    get jardin() { return Z.jardin; }, get moi() { return MOI; }, get autres() { return autres(); }, get journal() { return journal.slice(); }, get outilCourant() { return Z.outil; }, get semisPot() { return Z.semisPot; },
    outil: (o) => { Z.outil = ["main", "arrosoir", "secateur"].includes(o) ? o : "main"; },
    toucherPot, semer, arroser, tailler, chasser, poser, placeDeco, presence, bonus: bonusJardin,
    finirAnim: () => { A.sf = A.cible; A.attente = 0; A.fill = cibleFill(); Object.keys(A.pousses).forEach(k => A.pousses[k] = -9); },
  };
  charger();
})();
