// Jardin à deux — le terrain et le décor (decor.js)
// Scène peinte (image ChatGPT img/decor/scene.jpg) calée sur la grille, cases douces, 4 ambiances (matin, après-midi,
// coucher de soleil, nuit du boss) pré-rendues et fondues entre elles, petits éléments vivants (herbes, papillons,
// lucioles, ombres de nuages). Tout le lourd est fait une fois par taille d'écran ; à chaque image : 1 ou 2 grands
// drawImage + quelques dizaines de petits.
// Branchements dans jeu.js : Decor.fond(ctx, geo) à la place du fond, Decor.dessus(ctx) après les unités.
"use strict";

window.Decor = (function () {
  const DOSSIER = "img/decor/";
  // Rectangle de la pelouse dans scene.jpg (fractions de l'image) : la grille 9x5 se pose exactement dessus.
  // (valeur lue dans img/decor/decor.json, écrit par outils-dev/preparer_decor.py quand la scène est prête)
  let SCENE = { x: 0.25, y: 0.2, w: 0.65, h: 0.6 };
  const NOMS = ["scene", "papillon-1", "papillon-2", "papillon-3", "nuage", "touffe-1", "touffe-2", "touffe-3", "touffe-4"];
  const EXT = { scene: ".jpg" };
  const I = {};
  let charge = false;
  const Q = new URLSearchParams(location.search);
  // tant que la scène peinte n'est pas là : secours sur les images du jeu (t-fond, t-gazon, t-maison, t-haie)
  const anc = (n) => (typeof IMG === "object" && IMG ? IMG[n] : null);
  const dispo = () => !!(I.scene || anc("t-gazon"));

  function charger() {
    if (charge) return; charge = true;
    // decor.json dit quelles images existent (aucune requête perdue) et où est la pelouse dans la scène
    fetch(DOSSIER + "decor.json", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => {
      if (!d) return;
      if (d.scene && d.scene.w > 0.1 && d.scene.h > 0.1) SCENE = d.scene;
      (d.images || []).filter(n => NOMS.includes(n)).forEach(n => {
        const im = new Image();
        im.onload = () => { I[n] = im; CLE = ""; SPR_CLE = ""; };
        im.onerror = () => {};   // image absente : cette partie du décor est simplement sautée
        im.src = DOSSIER + n + (EXT[n] || ".png") + (d.version ? "?v=" + d.version : "");
      });
    }).catch(() => {});
  }

  // ------------------------------------------------------------------ ambiances
  // mult = teinte multipliée sur tout le décor ; les lumières sont peintes une fois dans la couche pré-rendue.
  const AMB = [
    { nom: "matin", sprite: "#f4f1e2", papillons: 2, lucioles: 0, nuages: 0.07, voile: null },
    { nom: "aprem", sprite: "#ffffff", papillons: 3, lucioles: 0, nuages: 0.12, voile: null },
    { nom: "coucher", sprite: "#ffc9a0", papillons: 1, lucioles: 6, nuages: 0.09, voile: [255, 120, 40, 0.05] },
    { nom: "nuit", sprite: "#6f86cf", papillons: 0, lucioles: 18, nuages: 0.05, voile: [24, 34, 110, 0.13] },
  ];
  const DUREE_FONDU = 5;   // secondes
  function ambianceVoulue(v) {
    const f = Q.get("ambiance");
    if (force != null) return force;
    if (f) { const i = AMB.findIndex(a => a.nom === f); if (i >= 0) return i; }
    const nb = (typeof NB_VAGUES === "number" ? NB_VAGUES : 10);
    v = v || 1;
    if (v >= nb) return 3;
    const tiers = Math.max(1, Math.floor((nb - 1) / 3));
    return Math.min(2, Math.floor((v - 1) / tiers));
  }

  // ------------------------------------------------------------------ couches pré-rendues
  let G = { W: 0, H: 0, DPR: 1, GX: 0, GY: 0, CEL: 60 };
  let CLE = "", BASE = null; const COUCHES = [null, null, null, null];
  let force = null, cur = -1, suiv = -1, fondu = 0, tPrec = 0, T = 0, minuterie = 0;
  const nCols = () => (typeof COLS === "number" ? COLS : 9), nLig = () => (typeof LIGNES === "number" ? LIGNES : 5);

  function toile(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function hasard(graine) { let a = graine >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function arrondi(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  function couvrir(c, im, x, y, w, h, ancre) {
    const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s;
    const dx = ancre === "d" ? x + w - iw : ancre === "g" ? x : x + (w - iw) / 2;
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(im, dx, y + (h - ih) / 2, iw, ih); c.restore();
  }
  function motif(c, im, taille) { const p = c.createPattern(im, "repeat"), s = taille / im.width; if (p.setTransform) p.setTransform(new DOMMatrix().scale(s)); return p; }
  function baseSecours(c, x0, y0, gw, gh) {
    const { W, H, DPR, CEL } = G, hx = x0 + gw;
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (anc("t-fond")) { c.fillStyle = motif(c, anc("t-fond"), Math.max(W, 600)); c.fillRect(0, 0, W, H); } else { c.fillStyle = "#3e6b2a"; c.fillRect(0, 0, W, H); }
    if (anc("t-maison")) couvrir(c, anc("t-maison"), 0, 0, x0, H, "d");
    if (anc("t-haie")) couvrir(c, anc("t-haie"), hx, 0, W - hx, H, "g");
    c.save(); c.translate(x0, y0); c.fillStyle = anc("t-gazon") ? motif(c, anc("t-gazon"), CEL * 3) : "#7cc456"; c.fillRect(0, 0, gw, gh); c.restore();
    // bord de la pelouse : fin trait de terre, ombre portée à l'intérieur
    c.strokeStyle = "rgba(60,40,15,.5)"; c.lineWidth = 2; c.strokeRect(x0, y0, gw, gh);
  }

  function construireBase() {
    const { W, H, DPR, GX, GY, CEL } = G, C = nCols(), L = nLig();
    const f = toile(W * DPR, H * DPR), c = f.getContext("2d");
    const gw = CEL * C, gh = CEL * L, x0 = GX, y0 = GY;
    // la scène : sa pelouse tombe pile sur la grille ; au-delà de l'image, elle continue en miroir
    const im = I.scene, dw = gw / SCENE.w, dh = gh / SCENE.h, dx = x0 - SCENE.x * dw, dy = y0 - SCENE.y * dh;
    c.imageSmoothingQuality = "high";
    if (!im) baseSecours(c, x0, y0, gw, gh);
    else for (let iy = -2; iy <= 2; iy++) for (let ix = -2; ix <= 2; ix++) {
      const x = dx + ix * dw, y = dy + iy * dh;
      if (x >= W || y >= H || x + dw <= 0 || y + dh <= 0) continue;
      const mx = ix & 1, my = iy & 1;
      c.setTransform(DPR * (mx ? -1 : 1), 0, 0, DPR * (my ? -1 : 1), DPR * (mx ? x + dw : x), DPR * (my ? y + dh : y));
      c.drawImage(im, 0, 0, dw + 0.5, dh + 0.5);
    }
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    // cases : coussins d'herbe arrondis, clairs / foncés en alternance, avec un joint d'herbe naturelle entre eux
    const m = Math.max(1, CEL * 0.03), r = CEL * 0.17;
    c.save(); c.beginPath(); c.rect(x0, y0, gw, gh); c.clip();
    c.fillStyle = "rgba(12,58,8,.13)"; c.fillRect(x0, y0, gw, gh);
    for (let l = 0; l < L; l++) for (let k = 0; k < C; k++) {
      const x = x0 + k * CEL + m, y = y0 + l * CEL + m, s = CEL - 2 * m;
      arrondi(c, x, y, s, s, r);
      c.fillStyle = (l + k) % 2 ? "rgba(255,252,170,.17)" : "rgba(190,240,120,.07)"; c.fill();
      const g = c.createLinearGradient(0, y, 0, y + s);
      g.addColorStop(0, "rgba(255,255,220,.10)"); g.addColorStop(0.55, "rgba(255,255,220,0)"); g.addColorStop(1, "rgba(0,45,0,.13)");
      c.fillStyle = g; c.fill();
    }
    // herbe usée là où les monstres entrent (bout de chaque couloir)
    for (let l = 0; l < L; l++) {
      const cy = y0 + (l + 0.56) * CEL, g = c.createRadialGradient(x0 + gw + CEL * 0.1, cy, 0, x0 + gw + CEL * 0.1, cy, CEL * 0.62);
      g.addColorStop(0, "rgba(120,84,40,.42)"); g.addColorStop(0.6, "rgba(120,90,40,.14)"); g.addColorStop(1, "rgba(120,90,40,0)");
      c.fillStyle = g; c.fillRect(x0 + gw - CEL * 0.7, y0 + l * CEL, CEL * 0.7, CEL);
    }
    // ombres douces : palissade à gauche, massif en haut
    let g = c.createLinearGradient(x0, 0, x0 + CEL * 0.42, 0); g.addColorStop(0, "rgba(30,30,10,.30)"); g.addColorStop(1, "rgba(30,30,10,0)");
    c.fillStyle = g; c.fillRect(x0, y0, CEL * 0.42, gh);
    g = c.createLinearGradient(0, y0, 0, y0 + CEL * 0.3); g.addColorStop(0, "rgba(10,40,5,.28)"); g.addColorStop(1, "rgba(10,40,5,0)");
    c.fillStyle = g; c.fillRect(x0, y0, gw, CEL * 0.3);
    c.restore();
    return f;
  }

  function degrade(c, type, a, b, arrets) {
    const g = type === "r" ? c.createRadialGradient(a[0], a[1], 0, a[0], a[1], b) : c.createLinearGradient(a[0], a[1], b[0], b[1]);
    arrets.forEach(([p, coul]) => g.addColorStop(p, coul)); return g;
  }
  function construireCouche(i) {
    const { W, H, DPR, GX, GY, CEL } = G, C = nCols(), L = nLig();
    const gw = CEL * C, gh = CEL * L, x0 = GX, y0 = GY, hx = x0 + gw;
    const f = toile(W * DPR, H * DPR), c = f.getContext("2d");
    c.drawImage(BASE, 0, 0);
    c.setTransform(DPR, 0, 0, DPR, 0, 0);
    const op = (o) => { c.globalCompositeOperation = o; };
    const plein = (s) => { c.fillStyle = s; c.fillRect(0, 0, W, H); };
    if (i === 0) {          // matin : frais, soleil bas qui vient du côté des monstres (l'est), un peu de brume
      op("multiply"); plein("#f1f3ea");
      op("soft-light"); plein(degrade(c, "l", [W, 0], [W * 0.25, H], [[0, "rgba(255,222,130,.60)"], [1, "rgba(255,222,130,0)"]]));
      op("screen"); plein(degrade(c, "l", [0, 0], [0, H], [[0, "rgba(255,246,225,.16)"], [0.5, "rgba(255,246,225,.03)"], [1, "rgba(235,245,255,.10)"]]));
      op("multiply"); c.fillStyle = degrade(c, "l", [hx, 0], [hx - CEL * 1.3, 0], [[0, "rgba(70,95,80,.26)"], [1, "rgba(70,95,80,0)"]]); c.fillRect(hx - CEL * 1.3, 0, CEL * 1.3, H);
    } else if (i === 1) {   // après-midi : plein soleil, couleurs franches
      op("soft-light"); plein("rgba(255,250,225,.16)");
    } else if (i === 2) {   // coucher de soleil : le soleil descend derrière la cabane, longues ombres vers la droite
      op("multiply"); plein("#ffc9a0");
      op("soft-light"); plein(degrade(c, "l", [0, 0], [W, 0], [[0, "rgba(255,130,40,.55)"], [0.55, "rgba(255,120,80,.12)"], [1, "rgba(110,60,170,.45)"]]));
      op("multiply"); c.fillStyle = degrade(c, "l", [x0, 0], [x0 + CEL * 2.2, 0], [[0, "rgba(120,60,70,.36)"], [1, "rgba(120,60,70,0)"]]); c.fillRect(x0, 0, CEL * 2.2, H);
      op("screen"); plein(degrade(c, "l", [0, 0], [W * 0.5, 0], [[0, "rgba(255,150,60,.16)"], [1, "rgba(255,150,60,0)"]]));
    } else {                // nuit du boss : bleu profond, clair de lune sur la pelouse, lueur chaude de la cabane
      op("multiply"); plein("#5f76c4");
      op("multiply"); plein(degrade(c, "r", [x0 + gw * 0.5, y0 + gh * 0.5], Math.max(W, H) * 0.75, [[0.35, "rgba(255,255,255,1)"], [1, "rgba(60,70,130,1)"]]));
      op("screen"); plein(degrade(c, "r", [x0 + gw * 0.55, y0 + gh * 0.45], gw * 0.75, [[0, "rgba(90,130,230,.22)"], [1, "rgba(90,130,230,0)"]]));
      op("screen"); plein(degrade(c, "r", [x0 - CEL * 0.5, y0 + gh * 0.5], CEL * 3.4, [[0, "rgba(255,170,70,.46)"], [0.5, "rgba(255,150,60,.14)"], [1, "rgba(255,150,60,0)"]]));
      // les cases restent nettes dans le noir : fin liseré de lune autour de chaque coussin
      op("screen"); c.strokeStyle = "rgba(150,190,255,.16)"; c.lineWidth = Math.max(1, CEL * 0.02);
      const m = Math.max(1, CEL * 0.03), r = CEL * 0.17;
      for (let l = 0; l < L; l++) for (let k = 0; k < C; k++) { arrondi(c, x0 + k * CEL + m, y0 + l * CEL + m, CEL - 2 * m, CEL - 2 * m, r); c.stroke(); }
    }
    op("source-over");
    return f;
  }
  function couche(i) { return COUCHES[i] || (COUCHES[i] = construireCouche(i)); }

  // ------------------------------------------------------------------ petits sprites teintés par ambiance
  let SPR = [], SPR_CLE = "", OMBRE = null, LUEUR = null;
  function teinter(im, coul, h) {
    const s = Math.min(1, h / im.height), c0 = toile(im.width * s, im.height * s), c = c0.getContext("2d");
    c.imageSmoothingQuality = "high"; c.drawImage(im, 0, 0, c0.width, c0.height);
    if (coul !== "#ffffff") {
      c.globalCompositeOperation = "multiply"; c.fillStyle = coul; c.fillRect(0, 0, c0.width, c0.height);
      c.globalCompositeOperation = "destination-in"; c.drawImage(im, 0, 0, c0.width, c0.height);
    }
    return c0;
  }
  function construireSprites() {
    const h = Math.ceil(G.CEL * 0.6 * G.DPR);
    SPR = AMB.map(a => { const o = {}; NOMS.forEach(n => { if (n !== "scene" && n !== "nuage" && I[n]) o[n] = teinter(I[n], a.sprite, h); }); return o; });
    // ombre de nuage : silhouette du nuage, très floutée (réduite puis agrandie) ; sans image : tache douce
    OMBRE = null;
    if (!I.nuage) {
      OMBRE = toile(160, 96); const o = OMBRE.getContext("2d");
      [[52, 52, 44], [92, 44, 44], [118, 56, 34]].forEach(([x, y, r]) => { o.fillStyle = degrade(o, "r", [x, y], r, [[0, "rgba(16,36,58,.75)"], [1, "rgba(16,36,58,0)"]]); o.fillRect(0, 0, 160, 96); });
    } else {
      const p = toile(40, 40 * I.nuage.height / I.nuage.width), c = p.getContext("2d");
      c.drawImage(I.nuage, 0, 0, p.width, p.height); c.globalCompositeOperation = "source-in"; c.fillStyle = "#10243a"; c.fillRect(0, 0, p.width, p.height);
      const q = toile(14, 14 * p.height / p.width); q.getContext("2d").drawImage(p, 1, 1, q.width - 2, q.height - 2);
      OMBRE = toile(160, 160 * p.height / p.width); const o = OMBRE.getContext("2d"); o.imageSmoothingQuality = "high"; o.drawImage(q, 0, 0, OMBRE.width, OMBRE.height);
    }
    // lueur d'une luciole
    LUEUR = toile(48, 48); const c = LUEUR.getContext("2d");
    c.fillStyle = degrade(c, "r", [24, 24], 24, [[0, "rgba(255,255,200,1)"], [0.18, "rgba(240,255,140,.85)"], [0.5, "rgba(190,255,90,.22)"], [1, "rgba(190,255,90,0)"]]); c.fillRect(0, 0, 48, 48);
  }

  // ------------------------------------------------------------------ éléments vivants (positions en cases)
  let TOUFFES = [], PAP = [], LUC = [], NUA = [];
  function semer() {
    const C = nCols(), L = nLig(), r = hasard(20261206);
    TOUFFES = [];
    for (let k = 0; k <= C * 2; k++) TOUFFES.push({ x: k * 0.5 + (r() - 0.5) * 0.3, y: 0.03 + r() * 0.05, s: 0.2 + r() * 0.12, n: 1 + Math.floor(r() * 4), p: r() * 6.3 });       // lisière du haut
    for (let k = 0; k <= C * 2; k++) if (r() < 0.75) TOUFFES.push({ x: k * 0.5 + (r() - 0.5) * 0.3, y: L + 0.05 + r() * 0.04, s: 0.17 + r() * 0.09, n: 1 + Math.floor(r() * 4), p: r() * 6.3 });   // lisière du bas
    for (let l = 1; l < L; l++) for (let k = 1; k < C; k++) if (r() < 0.3) TOUFFES.push({ x: k + (r() - 0.5) * 0.08, y: l + 0.06, s: 0.13 + r() * 0.05, n: 1 + Math.floor(r() * 4), p: r() * 6.3, a: 0.8 });   // quelques brins aux coins des cases
    TOUFFES.sort((a, b) => a.y - b.y);
    PAP = [0, 1, 2].map(i => ({ n: i + 1, x: -1 + r() * (C + 1), y: -0.4 + r() * L, cx: 0, cy: 0, cap: r() * 6.3, pause: r() * 3, p: r() * 6.3, pose: false }));
    PAP.forEach(nouvelleCible);
    LUC = []; for (let i = 0; i < 18; i++) { const bord = r() < 0.6; LUC.push({ x: bord ? (r() < 0.5 ? -2.4 + r() * 2.3 : C - 0.1 + r() * 0.8) : r() * C, y: -0.5 + r() * (L + 0.6), p1: r() * 6.3, p2: r() * 6.3, p3: r() * 6.3, v: 0.7 + r() * 0.8 }); }
    for (let i = LUC.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [LUC[i], LUC[j]] = [LUC[j], LUC[i]]; }
    NUA = [{ x: -3, y: 0.6, l: 5.2, v: 0.16 }, { x: 5, y: 3.1, l: 4.2, v: 0.11 }];
  }
  function nouvelleCible(b) {
    const C = nCols(), L = nLig(), z = Math.random();
    if (z < 0.4) { b.cx = Math.random() * C; b.cy = -0.5 + Math.random() * 0.35; }            // massif du haut
    else if (z < 0.6) { b.cx = -0.25 - Math.random() * 0.5; b.cy = Math.random() * L; }      // palissade
    else if (z < 0.72) { b.cx = C + 0.1 + Math.random() * 0.4; b.cy = Math.random() * L; }   // chemin
    else { b.cx = Math.random() * C; b.cy = Math.random() * L; }                              // traverse la pelouse
  }

  // ------------------------------------------------------------------ dessin
  function poids(cle) { const a = AMB[cur][cle]; return suiv < 0 ? a : a + (AMB[suiv][cle] - a) * fondu; }
  function lacher(c) { if (c && c.width !== undefined) { c.width = 0; c.height = 0; } }
  function preparer(geo) {
    const cle = [geo.W, geo.H, geo.DPR, geo.GX, geo.GY, geo.CEL, !!I.scene, !!anc("t-gazon"), !!anc("t-maison"), !!anc("t-haie"), !!anc("t-fond")].join(",");
    if (cle !== CLE) {
      G = { W: geo.W, H: geo.H, DPR: geo.DPR, GX: geo.GX, GY: geo.GY, CEL: geo.CEL };
      // Safari iPhone : rendre tout de suite la mémoire des anciens canvas (sinon, à force de tourner l'écran, getContext finit par renvoyer null)
      lacher(BASE); BASE = null; for (let i = 0; i < 4; i++) { lacher(COUCHES[i]); COUCHES[i] = null; }
      CLE = cle; BASE = construireBase();
    }
    const cs = [G.CEL, G.DPR, NOMS.filter(n => I[n]).length].join(",");
    if (cs !== SPR_CLE) { SPR_CLE = cs; construireSprites(); }
    if (!TOUFFES.length) semer();
  }

  function fond(ctx, geo) {
    if (!dispo() || !geo || !(geo.CEL > 4) || !(geo.W > 0)) return false;
    preparer(geo);
    const t = geo.t != null ? geo.t : performance.now() / 1000, dt = Math.max(0, Math.min(0.1, t - tPrec)); tPrec = t; T = t;
    const voulue = ambianceVoulue(geo.v);
    if (cur < 0) cur = voulue;
    if (suiv < 0 && voulue !== cur) { suiv = voulue; fondu = 0; }
    if (suiv >= 0) { fondu += dt / DUREE_FONDU; if (fondu >= 1) { cur = suiv; suiv = -1; fondu = 0; } }
    const { W, H, CEL, GX, GY } = G;
    ctx.drawImage(couche(cur), 0, 0, W, H);
    if (suiv >= 0) { ctx.globalAlpha = fondu * fondu * (3 - 2 * fondu); ctx.drawImage(couche(suiv), 0, 0, W, H); ctx.globalAlpha = 1; }
    else if (!minuterie) {
      // prépare l'ambiance d'après pendant un moment calme, et libère les anciennes
      minuterie = setTimeout(() => { minuterie = 0; if (suiv >= 0 || cur < 0) return; const n = (cur + 1) % 4; for (let i = 0; i < 4; i++) if (i !== cur && i !== n) { lacher(COUCHES[i]); COUCHES[i] = null; } couche(n); }, 2500);
    }
    // ombres de nuages qui passent sur la pelouse
    const an = poids("nuages");
    if (OMBRE && an > 0.005) {
      const C = nCols();
      ctx.globalAlpha = an;
      for (const n of NUA) {
        n.x += n.v * dt; if (n.x > C + 2) { n.x = -n.l - 2 - Math.random() * 3; n.y = -0.5 + Math.random() * (nLig() - 1.5); }
        const w = n.l * CEL; ctx.drawImage(OMBRE, GX + n.x * CEL, GY + n.y * CEL, w, w * OMBRE.height / OMBRE.width);
      }
      ctx.globalAlpha = 1;
    }
    // herbes qui ondulent (penchées par le vent, pied fixe)
    const A = SPR[cur], B = suiv >= 0 ? SPR[suiv] : null;
    for (const h of TOUFFES) {
      const s = A && A["touffe-" + h.n]; if (!s) continue;
      const bx = GX + h.x * CEL, by = GY + h.y * CEL, ht = h.s * CEL, lg = ht * s.width / s.height;
      const k = Math.sin(t * 1.9 + h.p) * 0.07 + Math.sin(t * 0.55 - h.x * 0.7) * 0.13;
      ctx.save(); ctx.transform(1, 0, k, 1, -k * by, 0);
      ctx.globalAlpha = (h.a || 1) * (B ? 1 - fondu : 1); ctx.drawImage(s, bx - lg / 2, by - ht, lg, ht);
      if (B && B["touffe-" + h.n]) { ctx.globalAlpha = (h.a || 1) * fondu; ctx.drawImage(B["touffe-" + h.n], bx - lg / 2, by - ht, lg, ht); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    return true;
  }

  // par-dessus les unités : papillons, lucioles, léger voile de l'ambiance
  let dtDessus = 0, tDessus = 0;
  function dessus(ctx) {
    if (cur < 0 || !SPR.length) return;
    const { W, H, CEL, GX, GY } = G, t = T; dtDessus = Math.max(0, Math.min(0.1, t - tDessus)); tDessus = t;
    const dt = dtDessus;
    // voile (cohésion des unités avec la lumière du moment)
    const va = AMB[cur].voile, vb = suiv >= 0 ? AMB[suiv].voile : va, f = suiv >= 0 ? fondu : 0;
    if (va || vb) {
      const p = va || [vb[0], vb[1], vb[2], 0], q = vb || [va[0], va[1], va[2], 0];
      const al = p[3] + (q[3] - p[3]) * f;
      if (al > 0.004) { ctx.fillStyle = `rgba(${Math.round(p[0] + (q[0] - p[0]) * f)},${Math.round(p[1] + (q[1] - p[1]) * f)},${Math.round(p[2] + (q[2] - p[2]) * f)},${al.toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
    }
    // papillons
    const np = poids("papillons"), S = SPR[suiv >= 0 && fondu > 0.5 ? suiv : cur];
    for (let i = 0; i < PAP.length; i++) {
      const b = PAP[i], al = Math.max(0, Math.min(1, np - i)); if (al <= 0.01) continue;
      const s = S && S["papillon-" + b.n]; if (!s) continue;
      let aile;
      if (b.pause > 0) { b.pause -= dt; aile = 0.62 + 0.38 * Math.sin(t * 3.2 + b.p); if (b.pause <= 0) nouvelleCible(b); }
      else {
        const dx = b.cx - b.x, dy = b.cy - b.y, d = Math.hypot(dx, dy);
        if (d < 0.08) { b.pause = 2 + Math.random() * 4; aile = 1; }
        else {
          let da = Math.atan2(dy, dx) + Math.sin(t * 2.3 + b.p) * 0.9 - b.cap; da = Math.atan2(Math.sin(da), Math.cos(da));
          b.cap += da * Math.min(1, dt * 3.5);
          const v = 0.85 + 0.25 * Math.sin(t * 1.3 + b.p);
          b.x += Math.cos(b.cap) * v * dt; b.y += Math.sin(b.cap) * v * dt;
          aile = 0.2 + 0.8 * Math.abs(Math.sin(t * 15 + b.p));
        }
      }
      const ht = CEL * 0.25, lg = ht * s.width / s.height;
      ctx.save(); ctx.translate(GX + b.x * CEL, GY + b.y * CEL + Math.sin(t * 6 + b.p) * CEL * 0.015); ctx.rotate(b.cap + Math.PI / 2); ctx.scale(aile, 1);
      ctx.globalAlpha = al; ctx.drawImage(s, -lg / 2, -ht / 2, lg, ht); ctx.restore();
    }
    // lucioles
    const nl = poids("lucioles");
    if (LUEUR && nl > 0.01) {
      const d = CEL * 0.3;
      for (let i = 0; i < LUC.length; i++) {
        const l = LUC[i], al = Math.max(0, Math.min(1, nl - i)); if (al <= 0.01) continue;
        const cl = Math.sin(t * l.v * 1.4 + l.p3), a = al * (0.25 + 0.75 * cl * cl);
        const x = GX + (l.x + Math.sin(t * 0.37 * l.v + l.p1) * 0.45 + Math.sin(t * 1.1 + l.p2) * 0.08) * CEL;
        const y = GY + (l.y + Math.cos(t * 0.31 * l.v + l.p2) * 0.3 + Math.sin(t * 0.9 + l.p1) * 0.06) * CEL;
        ctx.globalAlpha = a; ctx.drawImage(LUEUR, x - d / 2, y - d / 2, d, d);
      }
    }
    ctx.globalAlpha = 1;
  }

  charger();
  return {
    charger, fond, dessus,
    pret: dispo,
    // pour les essais : Decor.ambiance("nuit") force une ambiance (fondu compris), Decor.ambiance(null) rend la main aux vagues
    ambiance: (n) => { if (n == null) { force = null; return; } const i = typeof n === "number" ? n : AMB.findIndex(a => a.nom === n); if (i >= 0) force = i; },
    etat: () => ({ ambiance: cur < 0 ? null : AMB[cur].nom, vers: suiv < 0 ? null : AMB[suiv].nom, fondu, images: Object.keys(I) }),
  };
})();
