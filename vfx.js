// Jardin à deux — projectiles et effets visuels (VFX).
// Tout est dessiné dans le canvas du jeu (repère paysage : marche aussi téléphone tourné).
// Images : img/vfx/*.png (planches ChatGPT découpées). Particules, vols et textes en réserve (aucune allocation par image).
//
// Branchements dans jeu.js (petits crochets) :
//   VFX.ev(e)                  au début de traiterEv : un effet par événement de jeu (hôte, solo et invité)
//   VFX.tir(tr)                dans dessinerTir : projectile en image (renvoie false si l'image manque -> ancien dessin)
//   VFX.debut(dtR)             dans boucle, juste après ctx.setTransform : tremblement d'écran
//   VFX.tempo(dtR)             dans boucle : facteur de temps (petit arrêt sur image aux gros coups)
//   VFX.sol(vue, dtR, t)       sous les plantes : flaques, ombres
//   VFX.dessiner(vue, dtR, t)  par-dessus : états (collé, ralenti, gelé, brûlé), particules, combos, chiffres
//   VFX.poof / VFX.scintille / VFX.texte : remplacent les anciennes particules (mêmes paramètres)
// Pour les autres agents : VFX.eclat(nom, x, l, taille), VFX.secousse(force), VFX.arret(sec), VFX.poussiere(x, l, n),
//   VFX.etoiles(x, l, couleur, n) ; un monstre avec m.brule dans la vue reçoit des flammes.
// Réglages à chaud : VFX.reglages = { tremble, arret, chiffres, particules }.
(function () {
"use strict";

const NOMS = ["epine", "acide", "colle", "lob", "petale", "nectar", "eclat-acide", "eclat-colle", "pow", "poussiere", "griffe", "etoile",
  "combo-tir", "combo-machoire", "combo-sirop", "glace", "flamme", "volute"];
const IM = {};       // nom -> canvas pré-rendu
const TEINTES = {};  // nom|couleur -> canvas teinté
const reglages = { tremble: 1, arret: 1, chiffres: true, particules: 1 };
let calme = false;
try { calme = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}

function charger() {
  NOMS.forEach(n => {
    const im = new Image();
    im.onload = () => {
      const max = n.startsWith("combo") ? 256 : 160, k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); IM[n] = c;
    };
    im.onerror = () => {};
    im.src = "img/vfx/" + n + ".png";
  });
}
function teinte(nom, coul) {
  const cle = nom + "|" + coul; if (TEINTES[cle]) return TEINTES[cle];
  const s = IM[nom]; if (!s) return null;
  const c = document.createElement("canvas"); c.width = s.width; c.height = s.height;
  const g = c.getContext("2d"); g.drawImage(s, 0, 0); g.globalCompositeOperation = "source-atop"; g.globalAlpha = 0.8; g.fillStyle = coul; g.fillRect(0, 0, c.width, c.height);
  return TEINTES[cle] = c;
}

const alea = (a, b) => a + Math.random() * (b - a);
const rebond = k => { const c = 1.9; const x = Math.min(1, Math.max(0, k)) - 1; return 1 + (c + 1) * x * x * x + c * x * x; }; // dépasse puis revient
const X = x => px(x), Y = l => py(l) + CEL * 0.5;
const POLICE = 'Nunito, "Segoe UI", system-ui, sans-serif';

// ------------------------------------------------------------ réserve de particules
const NP = 340, P = [];
for (let i = 0; i < NP; i++) P.push({ on: false });
let curseur = 0;
function part(o) {
  let p = null;
  for (let i = 0; i < NP; i++) { const q = P[(curseur + i) % NP]; if (!q.on) { p = q; curseur = (curseur + i + 1) % NP; break; } }
  if (!p) { p = P[curseur]; curseur = (curseur + 1) % NP; }
  p.on = true; p.x = 0; p.y = 0; p.vx = 0; p.vy = 0; p.g = 0; p.frein = 0; p.vie = 0.5; p.t0 = 0; p.s = 6; p.s1 = 1; p.rot = 0; p.vr = 0;
  p.im = null; p.coul = "#fff"; p.a = 1; p.fin = 0.5; p.pop = false; p.sol = 0; p.ori = false; p.ex = 1; p.ey = 1; p.bord = false; p.clair = false;
  for (const k in o) p[k] = o[k];
  p.max = p.vie;
  return p;
}
function dessinerParts(dt) {
  const d = DPR;
  for (let i = 0; i < NP; i++) {
    const p = P[i]; if (!p.on) continue;
    if (p.t0 > 0) { p.t0 -= dt; continue; }
    p.vie -= dt; if (p.vie <= 0) { p.on = false; continue; }
    if (p.frein) { const f = Math.exp(-p.frein * dt); p.vx *= f; p.vy *= f; }
    p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    if (p.sol && p.y > p.sol && p.vy > 0) { p.y = p.sol; p.vy *= -0.35; p.vx *= 0.5; p.vr *= 0.4; }
    const k = 1 - p.vie / p.max;
    const al = p.a * (k < p.fin ? 1 : (1 - k) / (1 - p.fin));
    const s = p.s * (1 + (p.s1 - 1) * k) * (p.pop ? rebond(k * 4) : 1);
    if (al <= 0.01 || s <= 0.2) continue;
    ctx.globalAlpha = al;
    if (p.clair) ctx.globalCompositeOperation = "lighter";
    if (p.im) {
      const r = p.ori ? Math.atan2(p.vy, p.vx) : p.rot, c = Math.cos(r) * d, sn = Math.sin(r) * d;
      ctx.setTransform(c * p.ex, sn * p.ex, -sn * p.ey, c * p.ey, (p.x + ox) * d, (p.y + oy) * d);
      const h = s * p.im.height / p.im.width;
      ctx.drawImage(p.im, -s / 2, -h / 2, s, h);
      ctx.setTransform(d, 0, 0, d, ox * d, oy * d);
    } else {
      ctx.fillStyle = p.coul; ctx.beginPath(); ctx.arc(p.x, p.y, s / 2, 0, 7); ctx.fill();
      if (p.bord) { ctx.lineWidth = 1.5; ctx.strokeStyle = "rgba(50,30,10,.7)"; ctx.stroke(); }
    }
    if (p.clair) ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = 1;
}
const nb = n => Math.max(1, Math.round(n * reglages.particules));

// ------------------------------------------------------------ vols (goutte de colle, nectar vers le compteur)
const NV = 36, VOLS = [];
for (let i = 0; i < NV; i++) VOLS.push({ on: false });
function vol(o) {
  let v = VOLS.find(q => !q.on) || VOLS[0];
  v.on = true; v.t = 0; v.d = 0; v.dur = 0.4; v.s = CEL * 0.25; v.rot = 0; v.vr = 0; v.im = null; v.type = ""; v.fort = false; v.accel = false; v.tr = 0;
  for (const k in o) v[k] = o[k];
  if (v.cx == null || o.cx == null) { v.cx = (v.x0 + v.x1) / 2; v.cy = (v.y0 + v.y1) / 2 - (o.arc || 0); }
  return v;
}
function dessinerVols(dt) {
  for (let i = 0; i < NV; i++) {
    const v = VOLS[i]; if (!v.on) continue;
    if (v.d > 0) { v.d -= dt; continue; }
    v.t += dt;
    let f = Math.min(1, v.t / v.dur); if (v.accel) f = f * f * (3 - 2 * f) * f;
    const u = 1 - f, x = u * u * v.x0 + 2 * u * f * v.cx + f * f * v.x1, y = u * u * v.y0 + 2 * u * f * v.cy + f * f * v.y1;
    v.rot += v.vr * dt;
    const im = IM[v.im];
    if (im) {
      const s = v.s * (v.accel ? 1 - 0.35 * f : 1), h = s * im.height / im.width;
      ctx.save(); ctx.translate(x, y); ctx.rotate(v.rot); ctx.drawImage(im, -s / 2, -h / 2, s, h); ctx.restore();
    } else { ctx.fillStyle = "#ffc93a"; ctx.beginPath(); ctx.arc(x, y, v.s * 0.3, 0, 7); ctx.fill(); }
    v.tr -= dt;
    if (v.tr <= 0) { v.tr = 0.035; part({ x, y, s: v.s * 0.35, s1: 0.2, vie: 0.25, coul: v.type === "nectar" ? "#ffe27a" : "#ffb347", a: 0.7, fin: 0 }); }
    if (v.t >= v.dur) { v.on = false; finVol(v); }
  }
}
function finVol(v) {
  if (v.type === "colle") eclatColle(v.x1, v.y1, v.fort);
  else if (v.type === "nectar") { for (let i = 0; i < 3; i++) part({ x: v.x1, y: v.y1, vx: alea(-60, 60), vy: alea(-10, 70), s: CEL * 0.16, s1: 0.3, vie: 0.3, im: IM.etoile, coul: "#ffe27a", rot: alea(0, 6), fin: 0.2 }); bosseNectar(); }
}

// ------------------------------------------------------------ textes (chiffres discrets, mots d'action)
const NT = 28, T = [];
for (let i = 0; i < NT; i++) T.push({ on: false });
function texte(s, x, l, coul, taille) {
  const xp = X(x), yp = py(l) + CEL * 0.25;
  const degat = /^-\d+$/.test(s);
  if (degat) {
    if (!reglages.chiffres) return;
    // les coups rapprochés sur le même monstre se cumulent dans un seul chiffre
    for (let i = 0; i < NT; i++) { const t = T[i]; if (t.on && t.degat && t.l === l && Math.abs(t.x - xp) < CEL * 0.6 && t.age < 0.45) { t.val += +s.slice(1); t.s = "-" + t.val; t.age = 0.06; t.vie = t.max; t.x = xp; return; } }
  }
  let t = T.find(q => !q.on); if (!t) { t = T[0]; for (let i = 1; i < NT; i++) if (T[i].vie < t.vie) t = T[i]; }
  t.on = true; t.s = s; t.x = xp + (degat ? alea(-CEL * 0.08, CEL * 0.08) : 0); t.y = yp; t.l = l; t.coul = coul; t.age = 0; t.degat = degat; t.val = degat ? +s.slice(1) : 0;
  t.taille = degat ? 0.62 : (taille || 1); t.max = t.vie = degat ? 0.6 : 1.05; t.gros = !degat && (taille || 1) >= 1.25;
}
function dessinerTextes(dt) {
  ctx.textAlign = "center"; ctx.lineJoin = "round";
  for (let i = 0; i < NT; i++) {
    const t = T[i]; if (!t.on) continue;
    t.vie -= dt; t.age += dt; if (t.vie <= 0) { t.on = false; continue; }
    t.y -= (t.degat ? 22 : 30) * dt;
    const ech = rebond(t.age * (t.gros ? 5 : 7)) * (t.degat ? 1 + Math.min(0.5, t.val / 400) : 1);
    ctx.globalAlpha = Math.min(1, t.vie * (t.degat ? 4 : 2.5));
    ctx.font = `900 ${Math.max(9, Math.round(CEL * 0.24 * t.taille * ech))}px ${POLICE}`;
    ctx.lineWidth = t.degat ? 3 : 4.5; ctx.strokeStyle = "rgba(50,25,5,.85)";
    if (t.gros) { ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(-0.1); ctx.strokeText(t.s, 0, 0); ctx.fillStyle = t.coul; ctx.fillText(t.s, 0, 0); ctx.restore(); }
    else { ctx.strokeText(t.s, t.x, t.y); ctx.fillStyle = t.coul; ctx.fillText(t.s, t.x, t.y); }
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------ tremblement d'écran et arrêt sur image
let trauma = 0, grondement = 0, ox = 0, oy = 0, gele = 0, repos = 0, tV = 0;
function secousse(f) { if (!calme) trauma = Math.min(1, Math.max(trauma, f * reglages.tremble)); }
function arret(sec) { if (calme || repos > 0 || !reglages.arret) return; gele = sec * reglages.arret; repos = 0.35; }
function debut(dt) {
  tV += dt;
  if (grondement > 0) { grondement -= dt; trauma = Math.max(trauma, 0.42 * reglages.tremble * Math.min(1, grondement * 2)); }
  trauma = Math.max(0, trauma - dt * 1.9);
  if (trauma > 0.01) {
    const a = trauma * trauma * CEL * 0.16;
    ox = a * (Math.sin(tV * 71) + Math.sin(tV * 113 + 1.3)) * 0.5; oy = a * (Math.sin(tV * 89 + 2.1) + Math.sin(tV * 127)) * 0.5;
    ctx.translate(ox, oy);
  } else { ox = 0; oy = 0; }
}
function tempo(dt) {
  if (repos > 0) repos -= dt;
  if (gele > 0) { gele -= dt; return 0.06; }
  return 1;
}

// ------------------------------------------------------------ accès au jeu
function plante(id) {
  if (S) { const p = S.plantes.find(q => q.id === id); return p ? { k: p.k, c: p.c, l: p.l, combo: p.combo } : null; }
  const r = V.P.find(q => q[0] === id); if (!r) return null;
  const cb = (V.C || []).find(c => c[0] === id || c[1] === id);
  return { k: r[1], c: r[2], l: r[3], combo: cb ? cb[2] : null };
}
function monstre(id) {
  if (S) { const m = S.monstres.find(q => q.id === id); return m ? { k: m.k, x: m.x, l: m.l } : null; }
  const r = V.M.find(q => q[0] === id); return r ? { k: r[1], x: r[2] / 100, l: r[3] } : null;
}
let cibleHud = null, cibleHudT = -9;
function hudNectar() {
  if (cibleHud && tV - cibleHudT < 1) return cibleHud;
  cibleHudT = tV;
  try {
    const r = document.querySelector(".pilule.nectar").getBoundingClientRect();
    const mx = r.left + r.width / 2, my = r.top + r.height / 2;
    cibleHud = (typeof TOURNE !== "undefined" && TOURNE) ? { x: my, y: EW - mx } : { x: mx, y: my };
  } catch (e) { cibleHud = { x: 60, y: 24 }; }
  return cibleHud;
}
function bosseNectar() {
  try { const el = document.querySelector(".pilule.nectar"); if (el && el.animate) el.animate([{ transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 160 }); } catch (e) {}
}

// ------------------------------------------------------------ briques d'effets
function eclat(nom, x, y, taille, o) { // image qui éclate puis s'efface (x, y en pixels)
  const im = typeof nom === "string" ? IM[nom] : nom; if (!im) return null;
  return part(Object.assign({ x, y, im, s: taille, s1: 1.25, vie: 0.3, pop: true, fin: 0.45, rot: alea(-0.3, 0.3) }, o || {}));
}
function gouttes(x, y, coul, n, force, sol) {
  for (let i = 0, N = nb(n); i < N; i++) {
    const a = alea(-Math.PI, 0), v = alea(0.5, 1) * force;
    part({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - force * 0.3, g: CEL * 14, s: alea(CEL * 0.05, CEL * 0.1), s1: 0.5, vie: alea(0.35, 0.6), coul, bord: true, fin: 0.6, sol: sol || 0 });
  }
}
function poussiere(x, l, n, o) {
  const y = py(l) + CEL * 0.88;
  for (let i = 0, N = nb(n); i < N; i++) part(Object.assign({ x: X(x) + alea(-CEL * 0.2, CEL * 0.2), y: y + alea(-CEL * 0.06, CEL * 0.04), vx: alea(-CEL, CEL) * 0.5, vy: alea(-CEL * 0.5, -CEL * 0.1), frein: 3,
    im: IM.poussiere, coul: "#d7c4a3", s: alea(CEL * 0.22, CEL * 0.36), s1: 1.7, vie: alea(0.4, 0.65), a: 0.8, fin: 0.25, rot: alea(0, 6), vr: alea(-1, 1) }, o || {}));
}
function mottes(x, l, coul, n) {
  const y = py(l) + CEL * 0.8;
  for (let i = 0, N = nb(n); i < N; i++) part({ x: X(x) + alea(-CEL * 0.15, CEL * 0.15), y, vx: alea(-CEL, CEL) * 1.3, vy: alea(-CEL * 3.2, -CEL * 1.2), g: CEL * 12, s: alea(CEL * 0.05, CEL * 0.1), vie: alea(0.4, 0.7), coul, bord: true, fin: 0.7, sol: py(l) + CEL * 0.92 });
}
function etoiles(x, l, coul, n, o) {
  const im = coul ? teinte("etoile", coul) : IM.etoile;
  for (let i = 0, N = nb(n); i < N; i++) part(Object.assign({ x: X(x) + alea(-CEL * 0.32, CEL * 0.32), y: py(l) + CEL * alea(0.2, 0.8), vy: alea(-CEL * 0.8, -CEL * 0.3), t0: i * 0.04,
    im, coul: coul || "#ffe27a", s: alea(CEL * 0.12, CEL * 0.2), s1: 0.4, vie: alea(0.5, 0.85), pop: true, fin: 0.4, rot: alea(0, 6), vr: alea(-2, 2), clair: !im }, o || {}));
}
function anneau(x, y, coul, r) { ANNEAUX[iAnneau = (iAnneau + 1) % ANNEAUX.length] = { x, y, coul, r, t: 0 }; }
const ANNEAUX = [null, null, null, null, null, null]; let iAnneau = 0;
function dessinerAnneaux(dt) {
  for (let i = 0; i < ANNEAUX.length; i++) {
    const a = ANNEAUX[i]; if (!a) continue;
    a.t += dt * 3.2; if (a.t >= 1) { ANNEAUX[i] = null; continue; }
    ctx.globalAlpha = (1 - a.t) * 0.8; ctx.strokeStyle = a.coul; ctx.lineWidth = Math.max(1.5, CEL * 0.07 * (1 - a.t));
    ctx.beginPath(); ctx.arc(a.x, a.y, a.r * (0.25 + 0.75 * (1 - (1 - a.t) * (1 - a.t))), 0, 7); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
// flaques au sol (acide, sirop) : dessinées sous les plantes
const FLAQUES = []; for (let i = 0; i < 14; i++) FLAQUES.push({ on: false });
function flaque(nom, x, y, w, vie) { const f = FLAQUES.find(q => !q.on) || FLAQUES[0]; f.on = true; f.nom = nom; f.x = x; f.y = y; f.w = w; f.vie = f.max = vie; }
function eclatColle(x, y, fort) {
  eclat("eclat-colle", x, y, CEL * (fort ? 0.85 : 0.6), { vie: 0.32 });
  gouttes(x, y, "#ffb732", fort ? 7 : 4, CEL * 2.6);
}

// ------------------------------------------------------------ événements du jeu -> effets
let silence = false; // l'événement en cours est entièrement pris en charge : les anciens poof/scintille ne s'ajoutent pas
function taire() { silence = true; Promise.resolve().then(() => { silence = false; }); }

function ev(e) {
  silence = false;
  switch (e.ty) {
    case "attaque": {
      const p = plante(e.p); if (!p) break;
      const croise = p.combo === "tir";
      if (p.k === "sarracenie") {
        const x = X(p.c + 0.82), y = py(p.l) + CEL * 0.4;
        for (let i = 0, N = nb(croise ? 6 : 4); i < N; i++) part({ x, y, vx: alea(CEL * 1.5, CEL * 4), vy: alea(-CEL * 1.4, CEL * 0.6), g: CEL * 9, s: alea(CEL * 0.05, CEL * 0.09), s1: 0.4, vie: alea(0.2, 0.35), coul: "#d9f04a", bord: true });
        anneau(x, y, "#eaff7a", CEL * 0.22);
      } else if (p.k === "chardon") {
        const x = X(p.c + 0.8), y = py(p.l) + CEL * 0.42;
        eclat(teinte("pow", "#d9a8ff"), x, y, CEL * 0.3, { vie: 0.16 });
        if (croise) etoiles(p.c + 0.8, p.l, "#fff36b", 2, { s: CEL * 0.13 });
      } else if (p.k === "nepenthes") {
        const x = X(p.c + 0.5), y = py(p.l) + CEL * 0.22;
        for (let i = 0, N = nb(5); i < N; i++) part({ x: x + alea(-CEL * 0.1, CEL * 0.1), y, vx: alea(-CEL, CEL) * 0.8, vy: alea(-CEL * 2.6, -CEL), g: CEL * 9, s: alea(CEL * 0.06, CEL * 0.11), s1: 0.3, vie: alea(0.3, 0.5), coul: "#8fd628", bord: true });
      }
      break;
    }
    case "coup": {
      if (!e.leger) break;
      const m = monstre(e.m); if (!m) break; // la rose griffe au contact
      const x = X(m.x) - CEL * 0.12, y = py(m.l) + CEL * 0.5;
      eclat("griffe", x, y, CEL * 0.5, { vie: 0.24, rot: alea(-0.5, 0.2), s1: 1.15 });
      for (let i = 0, N = nb(3); i < N; i++) part({ x, y, vx: alea(-CEL * 2, CEL * 1.5), vy: alea(-CEL * 2.5, -CEL * 0.6), g: CEL * 6, frein: 1.5, im: IM.petale, coul: "#e8323a", s: alea(CEL * 0.14, CEL * 0.2), vie: alea(0.45, 0.7), rot: alea(0, 6), vr: alea(-9, 9), fin: 0.6 });
      break;
    }
    case "mort": {
      taire();
      const def = MONSTRES[e.k] || {}, t = def.taille || 1, x = X(e.x), y = py(e.l) + CEL * 0.55;
      if (e.avale) {
        gouttes(x, y, "#7ed957", 6, CEL * 2.4);
        for (let i = 0, N = nb(4); i < N; i++) part({ x, y, vx: alea(-CEL, CEL) * 2, vy: alea(-CEL * 3, -CEL), g: CEL * 7, im: IM.petale && teinte("petale", "#5fb83a"), coul: "#5fb83a", s: CEL * 0.16, vie: 0.6, rot: alea(0, 6), vr: alea(-8, 8), fin: 0.6 });
      } else {
        eclat("poussiere", x, y, CEL * 0.75 * t, { vie: 0.45, s1: 1.5, a: 0.9, fin: 0.3 });
        poussiere(e.x, e.l, def.boss ? 12 : 4, def.boss ? { s: CEL * 0.6, vie: 0.9 } : null);
        mottes(e.x, e.l, "#d7c4a3", def.boss ? 16 : 6);
        eclat("pow", x, y, CEL * 0.55 * t, { vie: 0.2 });
        if (def.boss) { secousse(1); arret(0.14); grondement = 0.5; etoiles(e.x, e.l, null, 10, { s: CEL * 0.3, vy: -CEL * 1.4 }); }
        else if (t > 1.15) { secousse(0.4); arret(0.05); }
      }
      if (e.gain) nectarVers(x, y, Math.min(5, 1 + Math.round(e.gain / 20)));
      break;
    }
    case "nectar": {
      taire();
      const p = plante(e.p); if (!p) break;
      const x = X(p.c + 0.5), y = py(p.l) + CEL * 0.45;
      nectarVers(x, y, 3);
      gouttes(x, y, "#ffd23a", 5, CEL * 2.6, py(p.l) + CEL * 0.9);
      anneau(x, y, "#ffe27a", CEL * 0.4);
      break;
    }
    case "soin": {
      taire();
      const p = plante(e.p); if (!p) break;
      etoiles(p.c + 0.5, p.l, "#8dff8a", 4);
      anneau(X(p.c + 0.5), py(p.l) + CEL * 0.6, "#a8ff9a", CEL * 0.42);
      break;
    }
    case "gel": {
      taire();
      const p = plante(e.p); if (!p) break;
      const x = X(p.c + 0.5), y = py(p.l) + CEL * 0.55;
      for (let i = 0, N = nb(6); i < N; i++) { const a = alea(0, 6.28); part({ x, y, vx: Math.cos(a) * CEL * 2.2, vy: Math.sin(a) * CEL * 2.2 - CEL, g: CEL * 6, frein: 2, im: IM.glace, coul: "#bfe9ff", s: alea(CEL * 0.14, CEL * 0.24), s1: 0.5, vie: alea(0.45, 0.7), rot: alea(0, 6), vr: alea(-5, 5), fin: 0.5 }); }
      anneau(x, y, "#d8f3ff", CEL * 0.55);
      break;
    }
    case "croque": {
      const m = monstre(e.m), p = plante(e.p);
      const x = m ? X(m.x) : p ? X(p.c + 1) : 0, l = m ? m.l : p ? p.l : 0, y = py(l) + CEL * 0.5;
      if (!m && !p) break;
      eclat("pow", x, y, CEL * 0.95, { vie: 0.28 });
      gouttes(x, y, "#7ed957", 6, CEL * 3);
      anneau(x, y, "#fff", CEL * 0.6);
      secousse(0.45); arret(0.07);
      if (p && p.combo === "machoire") { // mâchoire épineuse : les épines de la rose volent avec la morsure
        for (let i = 0, N = nb(6); i < N; i++) { const a = alea(-2.6, -0.5); part({ x, y, vx: Math.cos(a) * CEL * 4, vy: Math.sin(a) * CEL * 4, g: CEL * 9, im: IM.petale, coul: "#e8323a", s: CEL * 0.2, vie: 0.6, rot: alea(0, 6), vr: alea(-10, 10), fin: 0.6 }); }
        eclat("combo-machoire", x, y - CEL * 0.1, CEL * 0.8, { vie: 0.3, rot: 0, s1: 0.8 });
      }
      break;
    }
    case "colle": {
      const p = plante(e.p), m = monstre(e.m); if (!p || !m) break;
      const fort = p.combo === "sirop";
      const d = MONSTRES[m.k], avance = d ? d.vit * 0.1 : 0;
      vol({ type: "colle", fort, im: "colle", x0: X(p.c + 0.6), y0: py(p.l) + CEL * 0.35, x1: X(m.x - avance), y1: py(m.l) + CEL * 0.55, arc: CEL * 0.55, dur: 0.2 + Math.abs(m.x - p.c) * 0.03, s: CEL * (fort ? 0.34 : 0.27), vr: 6 });
      if (fort) flaque("eclat-colle", X(m.x), py(m.l) + CEL * 0.9, CEL * 0.8, 2.5);
      break;
    }
    case "eclabousse": {
      taire();
      const x = X(e.x), y = py(e.l) + CEL * 0.6;
      eclat("eclat-acide", x, y, CEL * 1.15, { vie: 0.36, rot: alea(-0.2, 0.2) });
      gouttes(x, y, "#a6e22e", 9, CEL * 3.6, py(e.l) + CEL * 0.92);
      flaque("eclat-acide", x, py(e.l) + CEL * 0.9, CEL * 0.9, 1.3);
      anneau(x, y, "#d6f25a", CEL * 0.7);
      secousse(0.25);
      break;
    }
    case "impact": {
      taire();
      const x = X(e.x) + CEL * 0.1, y = py(e.l) + CEL * 0.42;
      if (e.k === "acide") { eclat("eclat-acide", x, y, CEL * 0.5, { vie: 0.22 }); gouttes(x, y, "#d6f25a", 4, CEL * 2.2); }
      else {
        eclat(teinte("pow", "#d9a8ff"), x, y, CEL * 0.38, { vie: 0.18 });
        for (let i = 0, N = nb(2); i < N; i++) part({ x, y, vx: alea(-CEL * 3, -CEL * 0.5), vy: alea(-CEL * 3, -CEL), g: CEL * 12, im: IM.epine, coul: "#c58cff", s: CEL * 0.2, vie: 0.4, rot: alea(0, 6), vr: alea(-18, 18), fin: 0.6 });
      }
      break;
    }
    case "pose": taire(); poussiere(e.c + 0.5, e.l, 3); mottes(e.c + 0.5, e.l, "#7a4d22", 6); break;
    case "pelle": taire(); poussiere(e.c + 0.5, e.l, 4); mottes(e.c + 0.5, e.l, "#7a4d22", 9); break;
    case "mangee": taire(); poussiere(e.c + 0.5, e.l, 3); mottes(e.c + 0.5, e.l, "#5c8a3a", 10); secousse(0.2); break;
    case "maison": secousse(0.9); poussiere(0.1, e.l, 6, { s: CEL * 0.45 }); break;
    case "combo": lancerMoment(e); break;
    case "bandeau": {
      const s = e.txt || "";
      if (/Limaçon/.test(s)) arriveeBoss();
      else if (/Nouvelle partie/.test(s)) vider();
      else if (/vague/i.test(s)) arriveeVague(!!e.rouge || /Dernière/.test(s));
      break;
    }
    case "vagueFinie": for (let i = 0; i < 10; i++) etoiles(alea(0.5, COLS - 0.5), Math.floor(alea(0, LIGNES)), null, 1, { t0: i * 0.06, s: CEL * 0.22 }); break;
    case "outil": {
      if (e.k === "arrosoir") { const L = S ? S.plantes.map(p => [p.c, p.l]) : V.P.map(p => [p[2], p[3]]); L.forEach((p, i) => { if (i < 45) for (let j = 0; j < 2; j++) part({ x: X(p[0] + alea(0.2, 0.8)), y: py(p[1]) - CEL * alea(0.2, 0.6), vy: CEL * 5, t0: alea(0, 0.35), s: CEL * 0.08, vie: 0.3, coul: "#7fd4ff", bord: true, ey: 1 }); }); }
      if (e.k === "brouette") { for (let l = 0; l < LIGNES; l++) poussiere(COLS - 1.2, l, 3, { vx: CEL * 2.5 }); secousse(0.35); }
      if (e.k === "essaim") secousse(0.3);
      break;
    }
  }
}
function nectarVers(x, y, n) {
  const h = hudNectar();
  for (let i = 0; i < n; i++) vol({ type: "nectar", im: "nectar", accel: true, x0: x, y0: y, x1: h.x + alea(-8, 8), y1: h.y + 6, cx: x + alea(-CEL, CEL) * 0.8, cy: y - CEL * alea(0.9, 1.5), dur: alea(0.55, 0.75), d: i * 0.06, s: CEL * 0.24 });
}

// ------------------------------------------------------------ vagues et boss
let ombreBoss = 0;
function arriveeVague(grosse) {
  secousse(grosse ? 0.5 : 0.28);
  for (let l = 0; l < LIGNES; l++) for (let i = 0, N = nb(grosse ? 4 : 2); i < N; i++)
    part({ x: X(COLS + 0.35) + alea(0, CEL * 0.5), y: py(l) + CEL * alea(0.6, 0.92), vx: -alea(CEL * 0.8, CEL * 2.2), vy: -alea(0, CEL * 0.3), frein: 1.6, t0: l * 0.05 + i * 0.12,
      im: IM.poussiere, coul: "#d7c4a3", s: alea(CEL * 0.26, CEL * 0.42), s1: 1.7, vie: alea(0.6, 1), a: 0.65, fin: 0.3, rot: alea(0, 6), vr: alea(-1, 1) });
}
function arriveeBoss() {
  grondement = 1.6; ombreBoss = 2.6; secousse(0.7);
  for (let l = 0; l < LIGNES; l++) {
    for (let i = 0, N = nb(5); i < N; i++) part({ x: X(COLS + 0.4) + alea(0, CEL * 0.6), y: py(l) + CEL * alea(0.5, 0.95), vx: -alea(CEL, CEL * 3.2), vy: -alea(0, CEL * 0.4), frein: 1.4, t0: i * 0.22 + l * 0.04,
      im: IM.poussiere, coul: "#cdb894", s: alea(CEL * 0.3, CEL * 0.5), s1: 1.7, vie: alea(0.8, 1.2), a: 0.65, fin: 0.3, rot: alea(0, 6), vr: alea(-1, 1) });
    for (let i = 0, N = nb(5); i < N; i++) part({ x: X(alea(0.3, COLS)), y: py(l) + CEL * 0.9, vy: -alea(CEL, CEL * 2.4), g: CEL * 12, t0: alea(0, 1.4), s: alea(CEL * 0.04, CEL * 0.08), vie: 0.4, coul: "#8a6a3a", bord: true, sol: py(l) + CEL * 0.92 });
  }
}

// ------------------------------------------------------------ combos : le grand moment, puis un petit emblème entre les deux plantes
const MOMENTS = [];
const COUL_COMBO = { tir: "#fff36b", machoire: "#ff7ab8", sirop: "#ffb347" };
function lancerMoment(e) {
  if (MOMENTS.length >= 4) MOMENTS.shift();
  MOMENTS.push({ cb: e.cb, a: e.a, b: e.b, t: 0, fait: 0 });
  secousse(0.3);
}
function milieu(p, q) { return { x: (X(p.c + 0.5) + X(q.c + 0.5)) / 2, y: (py(p.l) + py(q.l)) / 2 + CEL * 0.72 }; }
// médaillon du lien : pastille crème cerclée de la couleur du combo, emblème bien lisible dedans (taille téléphone)
const MED_S = 0.44;   // taille de l'emblème (en cases) ; le grand moment finit à cette taille
function medaillon(x, y, cb, im, k) {
  const coul = COUL_COMBO[cb] || "#fff", r = CEL * 0.25 * (k || 1), s = CEL * MED_S * (k || 1), h = s * im.height / im.width;
  ctx.save();
  ctx.fillStyle = "rgba(40,25,10,.35)"; ctx.beginPath(); ctx.ellipse(x, y + r * 0.9, r * 0.9, r * 0.28, 0, 0, 7); ctx.fill();   // ombre au sol
  ctx.fillStyle = "#fff6df"; ctx.strokeStyle = coul; ctx.lineWidth = Math.max(2, CEL * 0.045);
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "rgba(90,55,20,.55)"; ctx.lineWidth = Math.max(1, CEL * 0.015);
  ctx.beginPath(); ctx.arc(x, y, r + CEL * 0.03, 0, 7); ctx.stroke();
  ctx.drawImage(im, x - s / 2, y - h / 2, s, h);
  ctx.restore();
}
function dessinerCombos(vue, dt, t) {
  const parId = new Map(); for (const p of vue.P) parId.set(p.id, p);
  // emblèmes permanents
  for (const c of vue.C || []) {
    if (MOMENTS.some(m => (m.a === c[0] && m.b === c[1]) || (m.a === c[1] && m.b === c[0]))) continue;
    const p = parId.get(c[0]), q = parId.get(c[1]), im = IM["combo-" + c[2]]; if (!p || !q || !im) continue;
    const m = milieu(p, q);
    medaillon(m.x, m.y + Math.sin(t * 2.2 + p.c) * CEL * 0.015, c[2], im, 1 + 0.05 * Math.sin(t * 3 + p.c + p.l));
  }
  for (let i = MOMENTS.length - 1; i >= 0; i--) {
    const M = MOMENTS[i]; M.t += dt;
    const p = parId.get(M.a), q = parId.get(M.b);
    if (M.t > 1.7 || !p || !q) { MOMENTS.splice(i, 1); continue; }
    const m = milieu(p, q), coul = COUL_COMBO[M.cb] || "#fff", im = IM["combo-" + M.cb];
    const xa = X(p.c + 0.5), ya = py(p.l) + CEL * 0.5, xb = X(q.c + 0.5), yb = py(q.l) + CEL * 0.5;
    const cy = m.y - CEL * 0.3; // le grand emblème monte un peu au-dessus de la jonction
    if (M.fait === 0) { // les deux plantes s'envoient une étincelle
      M.fait = 1;
      vol({ im: "etoile", x0: xa, y0: ya, x1: m.x, y1: cy, arc: CEL * 0.5, dur: 0.22, s: CEL * 0.3, vr: 10 });
      vol({ im: "etoile", x0: xb, y0: yb, x1: m.x, y1: cy, arc: CEL * 0.5, dur: 0.22, s: CEL * 0.3, vr: -10 });
      anneau(xa, ya, coul, CEL * 0.5); anneau(xb, yb, coul, CEL * 0.5);
    }
    if (M.t < 0.2) continue;
    if (M.fait === 1) { M.fait = 2; anneau(m.x, cy, coul, CEL * 1.1); anneau(m.x, cy, "#fff", CEL * 0.7); momentSpecial(M, m.x, cy, p, q); }
    const u = M.t - 0.2;
    // rayons qui tournent derrière l'emblème
    const aR = Math.min(1, u * 5) * Math.max(0, 1 - Math.max(0, u - 0.7) / 0.35) * 0.4;
    if (aR > 0.01) {
      ctx.save(); ctx.translate(m.x, cy); ctx.rotate(t * 1.4); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = aR; ctx.fillStyle = coul;
      const R = CEL * 1.05 * rebond(u * 3);
      for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, -R * 0.13); ctx.lineTo(R, R * 0.13); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    if (im) {
      const fin = Math.min(1, Math.max(0, (u - 1.05) / 0.4)), f = fin * fin * (3 - 2 * fin); // rétrécit vers le petit emblème
      let s = CEL * (1.25 * rebond(u * 3.2) * (1 - f) + MED_S * f), sy = 1, rot = Math.sin(u * 9) * 0.07 * (1 - f);
      if (M.cb === "machoire" && u > 0.3 && u < 0.62) { const k = (u - 0.3) / 0.32; sy = 1 - 0.45 * Math.sin(k * Math.PI); s *= 1 + 0.12 * Math.sin(k * Math.PI); } // la mâchoire claque
      const h = s * im.height / im.width * sy, y = cy + (m.y - cy) * f;
      if (f > 0.02) { ctx.save(); ctx.globalAlpha = f; medaillon(m.x, y, M.cb, im, 1); ctx.restore(); }   // la pastille apparaît pendant qu'il rétrécit
      ctx.save(); ctx.translate(m.x, y); ctx.rotate(rot); ctx.drawImage(im, -s / 2, -h / 2, s, h); ctx.restore();
    }
  }
}
function momentSpecial(M, x, y, p, q) {
  if (M.cb === "tir") { // salve en croix : épines et gouttes de suc
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2 + (i > 3 ? 0.35 : 0), v = CEL * (i > 3 ? 4.2 : 5.5), ep = i % 2 === 0;
      part({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, frein: 2.2, ori: true, t0: i > 3 ? 0.12 : 0, im: ep ? IM.epine : IM.acide, coul: ep ? "#c58cff" : "#d6f25a", s: CEL * (ep ? 0.42 : 0.3), ex: 1.25, ey: 0.85, vie: 0.5, fin: 0.55 });
    }
    etoiles((x - GX) / CEL, (y - GY) / CEL - 0.5, "#fff36b", 5);
  } else if (M.cb === "machoire") { // la mâchoire claque : pétales et éclat
    part({ x, y, t0: 0.42, im: IM.pow, coul: "#fff", s: CEL * 1.2, s1: 1.2, vie: 0.25, pop: true, fin: 0.4 });
    for (let i = 0, N = nb(10); i < N; i++) { const a = alea(0, 6.28), v = alea(CEL * 2, CEL * 4.5); part({ x, y, t0: 0.42, vx: Math.cos(a) * v, vy: Math.sin(a) * v - CEL, g: CEL * 7, frein: 1.5, im: IM.petale, coul: "#e8323a", s: alea(CEL * 0.16, CEL * 0.24), vie: alea(0.6, 0.9), rot: alea(0, 6), vr: alea(-10, 10), fin: 0.6 }); }
    setTimeout(() => { secousse(0.5); }, 420);
  } else { // sirop collant : coulures dorées et volutes de lavande
    const bas = Math.max(py(p.l), py(q.l)) + CEL * 0.92;
    for (let i = 0, N = nb(9); i < N; i++) part({ x: x + alea(-CEL * 0.5, CEL * 0.5), y: y + alea(-CEL * 0.1, CEL * 0.2), vy: alea(0, CEL), g: CEL * 6, t0: alea(0, 0.5), im: IM.colle, coul: "#ffb732", rot: Math.PI / 2, s: alea(CEL * 0.16, CEL * 0.26), vie: alea(0.5, 0.8), fin: 0.7, sol: bas });
    flaque("eclat-colle", x, bas, CEL * 1.3, 2.2);
    for (let i = 0, N = nb(4); i < N; i++) part({ x: x + alea(-CEL * 0.6, CEL * 0.6), y: y + alea(-CEL * 0.2, CEL * 0.3), vy: -alea(CEL * 0.4, CEL), t0: alea(0.1, 0.6), im: IM.volute, coul: "#b58cff", s: alea(CEL * 0.22, CEL * 0.34), s1: 1.3, vie: alea(0.8, 1.1), a: 0.9, fin: 0.4, vr: alea(-2, 2), pop: true });
  }
}

// ------------------------------------------------------------ projectiles
const TIRS = new Map(); let image = 0;
function tir(tr) {
  const t = tV;
  let st = TIRS.get(tr.id); if (!st) { st = { x: null, y: 0, d: 0, vu: 0, g: (tr.id * 7 % 5 - 2) * 0.012 }; TIRS.set(tr.id, st); }
  st.vu = image;
  if (tr.k === "lob") {
    const im = IM.lob; if (!im) return false;
    const f = Math.min(1, tr.t / tr.dur), haut = Math.sin(f * Math.PI);
    const x = X(tr.x0 + (tr.x1 - tr.x0) * f), y = py(tr.l) + CEL * 0.5 - haut * CEL * 1.1;
    // ombre au sol : plus petite quand la boule est haute
    ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.beginPath(); ctx.ellipse(x, py(tr.l) + CEL * 0.9, CEL * (0.17 - 0.07 * haut), CEL * (0.055 - 0.02 * haut), 0, 0, 7); ctx.fill();
    const pente = Math.cos(f * Math.PI); // monte puis descend : la boule s'étire dans le sens du vol
    const s = CEL * 0.4, et = 1 + 0.16 * Math.abs(pente);
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(-pente * 1.1, Math.max(0.2, tr.x1 - tr.x0))); ctx.scale(et, 1 / et); ctx.rotate(t * 5 + tr.id);
    ctx.drawImage(im, -s / 2, -s * im.height / im.width / 2, s, s * im.height / im.width); ctx.restore();
    if (st.x != null) { st.d += Math.hypot(x - st.x, y - st.y); if (st.d > CEL * 0.2) { st.d = 0; part({ x: x + alea(-3, 3), y: y + alea(-3, 3), vy: CEL * 0.4, g: CEL * 4, s: alea(CEL * 0.07, CEL * 0.12), s1: 0.2, vie: 0.35, coul: "#9fe02c", a: 0.8, fin: 0, bord: true }); } }
    st.x = x; st.y = y;
    return true;
  }
  const acide = tr.k === "acide", im = acide ? IM.acide : IM.epine; if (!im) return false;
  const x = X(tr.x), y = py(tr.l) + CEL * (0.42 + st.g);
  ctx.fillStyle = "rgba(0,0,0,.13)"; ctx.beginPath(); ctx.ellipse(x, py(tr.l) + CEL * 0.9, CEL * 0.1, CEL * 0.03, 0, 0, 7); ctx.fill();
  // traînée : filet clair qui s'effile derrière le projectile
  const L = CEL * (acide ? 0.42 : 0.6), e = CEL * (acide ? 0.06 : 0.035);
  ctx.globalAlpha = acide ? 0.4 : 0.5; ctx.fillStyle = acide ? "#e9ff8a" : "#ecd9ff";
  ctx.beginPath(); ctx.moveTo(x, y - e); ctx.lineTo(x - L, y); ctx.lineTo(x, y + e); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  const s = CEL * (acide ? 0.36 : 0.46), on = Math.sin(t * 26 + tr.id * 1.7);
  const sx = acide ? 1.14 + 0.1 * on : 1.12, sy = acide ? 1 / sx : 0.92;
  const h = s * im.height / im.width;
  ctx.save(); ctx.translate(x, y); ctx.rotate(acide ? 0 : on * 0.05); ctx.scale(sx, sy); ctx.drawImage(im, -s * 0.6, -h / 2, s, h); ctx.restore();
  if (st.x != null && acide) { st.d += Math.abs(x - st.x); if (st.d > CEL * 0.32) { st.d = 0; part({ x: x - CEL * 0.2, y: y + alea(-2, 2), vx: CEL * 0.6, vy: CEL * 0.2, g: CEL * 5, s: alea(CEL * 0.04, CEL * 0.07), s1: 0.3, vie: 0.3, coul: "#d6f25a", a: 0.85, fin: 0 }); } }
  st.x = x; st.y = y;
  return true;
}

// ------------------------------------------------------------ états posés sur les monstres et les plantes
function dessinerEtats(vue, dt, t) {
  for (const m of vue.M) {
    const def = MONSTRES[m.k] || {}, ta = def.taille || 1, cx = X(m.x), bas = py(m.l) + CEL * 0.95, ph = m.id * 1.37;
    if (m.colle) { // collé : flaque de sirop aux pieds, fils qui s'étirent et gouttent
      const im = IM["eclat-colle"], g = IM.colle;
      if (im) { const w = CEL * 0.72 * ta, h = w * 0.3; ctx.globalAlpha = 0.92; ctx.drawImage(im, cx - w / 2, bas - h * 0.62, w, h); ctx.globalAlpha = 1; }
      if (g) for (let i = 0; i < 2; i++) {
        const k = (t * 0.9 + i * 0.5 + ph) % 1, s = CEL * 0.2 * ta, x = cx + (i ? 0.16 : -0.14) * CEL * ta, y = bas - CEL * (0.52 - 0.3 * k) * ta;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 2); ctx.globalAlpha = 1 - k * k; ctx.scale(1 + k * 0.5, 1 - k * 0.3); ctx.drawImage(g, -s / 2, -s * g.height / g.width / 2, s, s * g.height / g.width); ctx.restore();
      }
    }
    if (m.ralenti) { // parfum de lavande : volute qui tourne au-dessus de la tête
      const im = IM.volute;
      if (im) { const s = CEL * 0.3, y = bas - CEL * 0.98 * ta - CEL * 0.05 + Math.sin(t * 3 + ph) * CEL * 0.03; ctx.save(); ctx.translate(cx + CEL * 0.05, y); ctx.rotate(Math.sin(t * 1.6 + ph) * 0.5); ctx.globalAlpha = 0.9; ctx.drawImage(im, -s / 2, -s * im.height / im.width / 2, s, s * im.height / im.width); ctx.restore(); }
    }
    if (m.brule) { // brûlé : petites flammes qui dansent
      const im = IM.flamme;
      if (im) for (let i = 0; i < 2; i++) { const s = CEL * 0.26 * (1 + 0.15 * Math.sin(t * 14 + i * 2 + ph)), x = cx + (i ? 0.14 : -0.12) * CEL * ta, y = bas - CEL * (0.45 + i * 0.25) * ta; ctx.drawImage(im, x - s / 2, y - s * im.height / im.width, s, s * im.height / im.width); }
    }
    if (def.boss && !m.mange) { // le boss soulève la poussière en avançant
      const an = a(m.id); an.vfxP = (an.vfxP || 0) - dt;
      if (an.vfxP <= 0) { an.vfxP = 0.32; poussiere(m.x + 0.25, m.l, 1, { vx: CEL * 0.5, s: CEL * 0.4, a: 0.6 }); }
    }
  }
  for (const p of vue.P) {
    if (!p.gel) continue; // gelée : cristaux de glace au pied
    const im = IM.glace; if (!im) continue;
    const cx = X(p.c + 0.5), bas = py(p.l) + CEL * 0.93;
    for (let i = 0; i < 2; i++) { const s = CEL * (i ? 0.26 : 0.32), x = cx + (i ? 0.24 : -0.26) * CEL; ctx.save(); ctx.translate(x, bas); ctx.rotate(i ? 0.25 : -0.2); ctx.drawImage(im, -s / 2, -s * im.height / im.width, s, s * im.height / im.width); ctx.restore(); }
    if (Math.random() < dt * 2) etoiles(p.c + 0.5, p.l, "#d8f3ff", 1, { s: CEL * 0.1 });
  }
}

// ------------------------------------------------------------ couches appelées par la boucle du jeu
function sol(vue, dt, t) {
  for (let i = 0; i < FLAQUES.length; i++) {
    const f = FLAQUES[i]; if (!f.on) continue;
    f.vie -= dt; if (f.vie <= 0) { f.on = false; continue; }
    const im = IM[f.nom]; if (!im) continue;
    const k = 1 - f.vie / f.max, w = f.w * rebond(k * 8), h = w * 0.3;
    ctx.globalAlpha = Math.min(1, f.vie / f.max * 2.5) * 0.85; ctx.drawImage(im, f.x - w / 2, f.y - h / 2, w, h);
  }
  ctx.globalAlpha = 1;
  for (const m of vue.M) { // ombre lourde sous le boss
    const def = MONSTRES[m.k]; if (!def || !def.boss) continue;
    ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.beginPath(); ctx.ellipse(X(m.x), py(m.l) + CEL * 0.93, CEL * 0.5 * def.taille, CEL * 0.13 * def.taille, 0, 0, 7); ctx.fill();
  }
}
function dessiner(vue, dt, t) {
  image++;
  if (TIRS.size) for (const [id, st] of TIRS) if (st.vu < image - 1) TIRS.delete(id);
  dessinerEtats(vue, dt, t);
  dessinerCombos(vue, dt, t);
  dessinerAnneaux(dt);
  dessinerVols(dt);
  dessinerParts(dt);
  dessinerTextes(dt);
  if (ombreBoss > 0) { // l'ombre du boss tombe sur le jardin depuis la droite
    ombreBoss -= dt;
    const a = Math.min(1, ombreBoss, (2.6 - ombreBoss) * 3) * 0.4, x0 = X(COLS - 3.5), x1 = X(COLS + 1);
    const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, "rgba(20,10,30,0)"); g.addColorStop(1, `rgba(20,10,30,${a})`);
    ctx.fillStyle = g; ctx.fillRect(x0, GY, x1 - x0, CEL * LIGNES);
  }
}
function vider() {
  for (const p of P) p.on = false; for (const v of VOLS) v.on = false; for (const t of T) t.on = false; for (const f of FLAQUES) f.on = false;
  MOMENTS.length = 0; TIRS.clear(); trauma = 0; grondement = 0; ombreBoss = 0; gele = 0;
}

// anciens appels génériques de jeu.js (mêmes paramètres : x en cases, l = ligne)
function poof(x, l, coul, n) {
  if (silence) return;
  const px0 = X(x), y = py(l) + CEL * 0.6;
  for (let i = 0, N = nb(Math.min(n, 12)); i < N; i++) part({ x: px0 + alea(-8, 8), y: y + alea(-CEL * 0.2, CEL * 0.2), vx: alea(-CEL, CEL) * 1.2, vy: alea(-CEL * 2.2, -CEL * 0.4), g: CEL * 7, s: alea(CEL * 0.06, CEL * 0.12), s1: 0.4, vie: alea(0.4, 0.75), coul, bord: true, fin: 0.5 });
}
function scintille(x, l, coul) { if (!silence) etoiles(x, l, coul, 5); }

charger();
window.VFX = { ev, tir, debut, tempo, sol, dessiner, poof, scintille, texte, vider, reglages,
  eclat: (nom, x, l, taille) => eclat(nom, X(x), Y(l), CEL * (taille || 0.6)),
  secousse, arret, poussiere, etoiles, images: IM, noms: NOMS,
  etat: () => ({ particules: P.filter(p => p.on).length, vols: VOLS.filter(v => v.on).length, textes: T.filter(t => t.on).length, images: Object.keys(IM).length }) };
})();
