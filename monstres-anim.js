// Jardin à deux — les monstres en pantins découpés animés (agent « monstres »).
// (Ce fichier est assemblé par outils-dev/monstres/assembler.py à partir de moteur.js et rigs/*.js : modifier les sources, puis réassembler.)
// Même méthode que essais/animation-decoupee/nain.js : des pièces ChatGPT, des pivots, des poses calculées à partir du temps.
// Tous les monstres regardent vers la GAUCHE (ils arrivent par la droite).
//
// API (window.MonstresAnim) :
//   charger()                                   -> Promise (atlas img/monstres/<k>.png, décrits dans monstres-atlas.js)
//   dessiner(ctx, m, cx, bas, haut, t, dt, vue) -> true si dessiné (false = pièces pas prêtes : garder l'ancien rendu)
//        m = { id, k, x, l, pv, ralenti, colle, mange } ; cx, bas = le pied au sol ; haut = hauteur à l'écran
//   coup(id, leger)                             -> coup reçu (court : écrasement, recul, flash, grimace)
//   mort(e)                                     -> e = { m, k, avale } : le monstre casse (animation séparée du coup)
//   special(id, nom)                            -> geste spécial ("eternue", "rugit", "crache")
//   spore(idMonstre, x, y, cel, l, duree)       -> nuage de spores vers une plante, puis mini-champis dessus
//   dessinerLigne(ctx, l, dt, vue, px, py, cel) -> morceaux, particules, racines et champis de la ligne l (après les monstres)
//   centre(id)                                  -> { x, y } milieu du monstre à l'écran (pour viser), ou null
//   surEv(cb)                                   -> cb({ type: "frappe"|"pas"|"mort"|"casse"|"rugit"|"eternue"|"crache", id, k, x, y, boss })
//   vider()                                     -> nouvelle partie
(function () {
"use strict";
const D = Math.PI / 180, PI = Math.PI, sin = Math.sin, cos = Math.cos, abs = Math.abs, exp = Math.exp;

// ------------------------------------------------------------------ outils d'animation
const E = {
  lin: x => x, in: x => x * x, out: x => 1 - (1 - x) * (1 - x),
  io: x => (x < .5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x)),
  in3: x => x * x * x, out3: x => 1 - Math.pow(1 - x, 3),
  back: x => { const c = 2.2; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  elas: x => (x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -9 * x) * sin((x * 9 - .75) * (2 * PI / 3)) + 1),
};
// images clés : [[t, v, courbe d'arrivée]…]
function kf(t, k) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) { const a = k[i - 1], b = k[i]; return a[1] + (b[1] - a[1]) * E[b[2] || "io"]((t - a[0]) / (b[0] - a[0] || 1)); }
  }
  return k[k.length - 1][1];
}
const ressort = (t, t0, amp, freq, amort) => (t < t0 ? 0 : amp * exp(-amort * (t - t0)) * sin((t - t0) * freq));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rnd = (a, b) => a + Math.random() * (b - a);
// écrasement juste après un contact au sol (u = 0 au contact, 1 au contact suivant)
const choc = u => exp(-u * 9) * (1 - exp(-u * 60));

// ------------------------------------------------------------------ atlas
const ATLAS = {};   // k -> { img, blanc, bleu, r: { nom: [x, y, w, h, ech] } }
// prêt atlas par atlas : un atlas lent ou raté ne bloque plus les autres (Safari iPhone, tunnel lent)
let pret = false, chargement = null;
// silhouette teintée (flash blanc, gel bleu) : faite seulement au premier besoin, et sans jamais planter
// (iPhone : quand la mémoire des canvas est pleine, getContext renvoie null)
function teinte(im, coul) {
  try {
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
    const x = c.getContext("2d"); if (!x) return null;
    x.drawImage(im, 0, 0); x.globalCompositeOperation = "source-atop"; x.fillStyle = coul; x.fillRect(0, 0, c.width, c.height);
    return c;
  } catch (e) { return null; }
}
function sil(A, n) {
  if (A[n] === undefined) A[n] = teinte(A.img, n === "blanc" ? "#fff6e0" : "#8fd3ff");
  return A[n];
}
function charger(base) {
  if (chargement) return chargement;
  const A = window.MONSTRES_ATLAS || {};
  chargement = Promise.all(Object.keys(A).map(k => new Promise(ok => {
    let essai = 0;
    const lancer = () => {
      const im = new Image();
      im.onload = () => {
        let fait = false;
        const fin = () => { if (fait) return; fait = true; ATLAS[k] = { img: im, blanc: undefined, bleu: undefined, r: A[k] }; pret = true; ok(); };
        // Safari : décoder avant le premier dessin (sinon image vide ou saccade) ; jamais plus de 1,5 s d'attente
        if (im.decode) { im.decode().then(fin, fin); setTimeout(fin, 1500); } else fin();
      };
      im.onerror = () => {
        if (++essai < 4) { setTimeout(lancer, 600 * essai); return; }
        console.warn("atlas de monstre manquant", k); ok();
      };
      im.src = (base || "") + "img/monstres/" + k + ".png" + (essai ? "?r=" + essai : "");
    };
    lancer();
  })));
  return chargement;
}
// matrice courante du canvas (getTransform manque sur les vieux Safari : le jeu dessine en DPR, sans rotation)
function lireB(ctx) {
  if (ctx.getTransform) { const m = ctx.getTransform(); return { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f }; }
  const d = Math.min(2, window.devicePixelRatio || 1); return { a: d, b: 0, c: 0, d, e: 0, f: 0 };
}
function remettre(ctx, B) { ctx.setTransform(B.a, B.b, B.c, B.d, B.e, B.f); ctx.globalAlpha = 1; }

// ------------------------------------------------------------------ pantins
// Unités d'un pantin : les pixels des images d'origine. Origine = le pied au sol (x au centre, y vers le bas).
// Pièce : n (nom), img (pièce de l'atlas ; absent = simple articulation), parent, piv [x,y] (pivot dans l'image),
//         att [x,y] (où se pose le pivot : dans l'image du parent, ou depuis le sol sans parent), rot (repos, degrés),
//         expr { aie: [img, dx, dy, ech], att: […] } (images d'expression recalées), cache (invisible par défaut)
const RIGS = {};
function rig(k, def) {
  def.k = k; def.at = def.at || k;
  def.par = {};
  def.pieces.forEach((p, i) => {
    p.piv = p.piv || [0, 0]; p.att = p.att || [0, 0]; p.rot = p.rot || 0; p.i = i;
    p.m = [1, 0, 0, 1, 0, 0];
    p.o = { x: 0, y: 0, r: 0, sx: 1, sy: 1, a: 1, img: null };
    def.par[p.n] = p;
  });
  def.pieces.forEach(p => { p.pp = p.parent ? def.par[p.parent] : null; });
  // ordre de calcul : les parents d'abord
  const vu = new Set(), ordre = [];
  const visite = p => { if (vu.has(p)) return; if (p.pp) visite(p.pp); vu.add(p); ordre.push(p); };
  def.pieces.forEach(visite);
  def.calc = ordre;
  def.o = { racine: { x: 0, y: 0, r: 0, sx: 1, sy: 1 }, expr: "", flash: 0, saut: 0, secx: 0, secy: 0 };
  def.pieces.forEach(p => { def.o[p.n] = p.o; });
  def.cyc = def.cyc || 2;        // cycles d'animation par case parcourue
  def.Tatt = def.Tatt || 1.2;    // durée d'une attaque
  def.tFrappe = def.tFrappe == null ? .45 : def.tFrappe;
  def.ombre = def.ombre || .34;
  RIGS[k] = def;
  return def;
}
function poseZero(R) {
  const o = R.o;
  o.racine.x = o.racine.y = o.racine.r = 0; o.racine.sx = o.racine.sy = 1;
  o.expr = ""; o.flash = 0; o.saut = 0; o.secx = o.secy = 0;
  for (const p of R.pieces) { const q = p.o; q.x = q.y = q.r = 0; q.sx = q.sy = 1; q.a = p.cache ? 0 : 1; q.img = null; }
  return o;
}
// out = P · T(tx,ty) · R(rot°) · S(sx,sy)
function compose(out, P, tx, ty, rot, sx, sy) {
  const c = cos(rot * D), s = sin(rot * D);
  const a = c * sx, b = s * sx, cc = -s * sy, d = c * sy;
  const e = P[0] * tx + P[2] * ty + P[4], f = P[1] * tx + P[3] * ty + P[5];
  const A0 = P[0] * a + P[2] * b, B0 = P[1] * a + P[3] * b, C0 = P[0] * cc + P[2] * d, D0 = P[1] * cc + P[3] * d;
  out[0] = A0; out[1] = B0; out[2] = C0; out[3] = D0; out[4] = e; out[5] = f;
}
const M0 = [1, 0, 0, 1, 0, 0], MR = [1, 0, 0, 1, 0, 0];
function matrices(R, cx, bas, ech) {
  const o = R.o, r = o.racine;
  M0[0] = ech; M0[1] = 0; M0[2] = 0; M0[3] = ech; M0[4] = cx + o.secx * ech; M0[5] = bas + o.secy * ech;
  compose(MR, M0, r.x, r.y, r.r, r.sx, r.sy);
  for (const p of R.calc) {
    const q = p.o, pp = p.pp;
    if (pp) compose(p.m, pp.m, p.att[0] - pp.piv[0] + q.x, p.att[1] - pp.piv[1] + q.y, p.rot + q.r, q.sx, q.sy);
    else compose(p.m, MR, p.att[0] + q.x, p.att[1] + q.y, p.rot + q.r, q.sx, q.sy);
  }
}
// l'image à dessiner pour une pièce : [nom dans l'atlas, dx, dy, échelle]
const IM = ["", 0, 0, 1];
function imageDe(R, p) {
  const o = R.o;
  IM[0] = p.o.img || p.img; IM[1] = 0; IM[2] = 0; IM[3] = 1;
  if (!p.o.img && p.expr && o.expr && p.expr[o.expr]) { const e = p.expr[o.expr]; IM[0] = e[0]; IM[1] = e[1] || 0; IM[2] = e[2] || 0; IM[3] = e[3] || 1; }
  return IM;
}
function dessinerPantin(ctx, B, R, bleu, alpha) {
  const A = ATLAS[R.at], o = R.o;
  for (const p of R.pieces) {
    if (!p.img || p.o.a <= 0.01) continue;
    const im = imageDe(R, p), r = A.r[im[0]];
    if (!r) continue;
    const m = p.m;
    ctx.setTransform(B.a * m[0] + B.c * m[1], B.b * m[0] + B.d * m[1], B.a * m[2] + B.c * m[3], B.b * m[2] + B.d * m[3],
      B.a * m[4] + B.c * m[5] + B.e, B.b * m[4] + B.d * m[5] + B.f);
    const w = r[2] / r[4] * im[3], h = r[3] / r[4] * im[3], x = -p.piv[0] + im[1], y = -p.piv[1] + im[2];
    const al = alpha * p.o.a;
    ctx.globalAlpha = al;
    ctx.drawImage(A.img, r[0], r[1], r[2], r[3], x, y, w, h);
    if (bleu > 0 && !p.pur && sil(A, "bleu")) { ctx.globalAlpha = al * bleu; ctx.drawImage(A.bleu, r[0], r[1], r[2], r[3], x, y, w, h); }
    if (o.flash > 0.02 && !p.pur && sil(A, "blanc")) { ctx.globalAlpha = al * Math.min(1, o.flash); ctx.drawImage(A.blanc, r[0], r[1], r[2], r[3], x, y, w, h); }
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ état de chaque monstre
const ETATS = new Map();
function etat(id, k) {
  let st = ETATS.get(id);
  if (!st) {
    st = { id, k, ph: Math.random(), amp: 1, x: null, v: 0, mode: "marche", tAtt: 0, nAtt: 0, tCoup: 9, leger: false, tVie: 0, nait: 9,
      sp: null, tSp: 0, cx: 0, bas: 0, haut: 0, ech: 1, l: 0, g: Math.random(), dist: 0, vu: 0, pas: 0 };
    ETATS.set(id, st);
  }
  return st;
}
const ecoutes = [];
function signale(type, st, R, x, y) {
  if (!ecoutes.length) return;
  const e = { type, id: st.id, k: st.k, x: x == null ? st.cx : x, y: y == null ? st.bas - st.haut * .5 : y, l: st.l, boss: !!(R && R.boss) };
  for (const cb of ecoutes) { try { cb(e); } catch (err) { console.warn(err); } }
}

// la pose complète d'un monstre à partir de son état
function poser(R, st, t) {
  const o = poseZero(R);
  o.t = t;
  R.base(o, st, t);
  if (st.mode === "att" && R.attaque && !st.sp) R.attaque(o, st.tAtt, st, t);
  if (st.sp && R.speciaux && R.speciaux[st.sp]) R.speciaux[st.sp](o, st.tSp, st, t);
  if (st.nait < .6) {
    // sorti du sol (nains appelés par le boss)
    const r = st.nait, g = clamp(r / .34, 0, 1);
    const sy = .05 + .95 * E.back(g) + ressort(r, .34, .05, 22, 8);
    o.racine.sy *= sy; o.racine.sx *= 1 / Math.pow(Math.max(sy, .3), .6) * (.6 + .4 * E.out(g));
  }
  if (st.tCoup < .5) {
    const u = st.tCoup;
    if (st.leger) { o.flash = Math.max(o.flash, u < .12 ? .4 * (1 - u / .12) : 0); o.secx += sin(u * 90) * 6 * exp(-u * 12) * (R.H / 960); }
    else {
      const f = R.boss ? .45 : 1;
      const sq = (u < .04 ? u / .04 : exp(-(u - .04) * 13)) * .2 * f - ressort(u, .04, .1 * f, 26, 8);
      o.racine.sy *= 1 - sq; o.racine.sx *= 1 / Math.pow(1 - sq, .85);
      o.racine.x += kf(u, [[0, 0], [.08, R.H * .04 * f, "out3"], [.42, 0, "io"]]);
      o.flash = Math.max(o.flash, u < .1 ? .75 * (1 - u / .1) : 0);
      if (u < .34) o.expr = "aie";
      if (R.coup) R.coup(o, u, st);
    }
  }
  return o;
}

let avertiDessin = false;
// Garde : une erreur de dessin (mémoire de Safari, pièce manquante) ne doit jamais tuer la boucle du jeu.
function dessiner(ctx, m, cx, bas, haut, t, dt, vue) {
  const B0 = lireB(ctx);
  try { return dessinerSur(ctx, m, cx, bas, haut, t, dt, vue); }
  catch (e) { remettre(ctx, B0); if (!avertiDessin) { avertiDessin = true; console.warn("MonstresAnim.dessiner", e); } return false; }
}
function dessinerLigne(ctx, l, dt, vue, px, py, cel) {
  const B0 = lireB(ctx);
  try { return dessinerLigneSur(ctx, l, dt, vue, px, py, cel); }
  catch (e) { remettre(ctx, B0); if (!avertiDessin) { avertiDessin = true; console.warn("MonstresAnim.dessinerLigne", e); } }
}
function dessinerSur(ctx, m, cx, bas, haut, t, dt, vue) {
  const R = RIGS[m.k];
  if (!pret || !R || !ATLAS[R.at]) return false;
  const st = etat(m.id, m.k);
  // vitesse réelle (lissée) : c'est elle qui fait avancer la marche, les pieds ne glissent pas
  if (st.x == null) { st.x = m.x; if (m.x < 9.0 && !R.boss) st.nait = 0; }
  const dx = st.x - m.x; st.x = m.x;
  const vi = dt > 0 && abs(dx) < .6 ? dx / dt : 0;
  st.v += (vi - st.v) * Math.min(1, dt * 7);
  const avance = !m.mange && st.v > .012;
  st.amp += ((avance ? 1 : 0) - st.amp) * Math.min(1, dt * (avance ? 6 : 11));
  const phAvant = st.ph;
  st.ph += Math.max(0, st.v) * dt * R.cyc;
  st.tVie += dt; st.nait += dt; st.tCoup += dt; st.vu = t; tDernier = t; if (!vue) vue = derniereVue;
  st.cx = cx; st.bas = bas; st.haut = haut; st.l = m.l; st.ech = haut / R.H;
  // attaque : tant qu'il mange
  if (m.mange) {
    if (st.mode !== "att") { st.mode = "att"; st.tAtt = 0; st.nAtt = 0; }
    else {
      const av = st.tAtt; st.tAtt += dt * (m.ralenti ? .75 : 1);
      if (av < R.tFrappe && st.tAtt >= R.tFrappe) { if (R.frappe) R.frappe(st, R); signale("frappe", st, R, cx - haut * .45, bas - haut * .3); }
      if (st.tAtt >= R.Tatt) { st.tAtt -= R.Tatt; st.nAtt++; }
    }
  } else if (st.mode === "att") {
    // il finit son geste avant de repartir
    st.tAtt += dt * 1.6;
    if (st.tAtt >= R.Tatt || st.tAtt < R.tFrappe * .5) { st.mode = "marche"; st.tAtt = 0; }
  }
  if (st.sp) { const av = st.tSp; st.tSp += dt; const S = R.speciaux && R.speciaux[st.sp]; if (!S || st.tSp >= (S.T || 1)) st.sp = null; else if (S.tFx != null && av < S.tFx && st.tSp >= S.tFx && S.fx) S.fx(st, R); }
  if (R.cible) R.cible(st, m, vue);
  if (R.vie) R.vie(st, R, dt, phAvant, m);
  if (st.nait < .1 && st.nait - dt <= 0) for (const i of [-1, 1]) pouf(st, cx + i * haut * .2, bas - haut * .05, haut * .3, i * haut * .5, -haut * .2, .45);

  const o = poser(R, st, t);
  // ombre
  const B = lireB(ctx);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(20,40,10," + (.24 - o.saut * .08).toFixed(3) + ")";
  ctx.beginPath(); ctx.ellipse(cx + o.racine.x * st.ech * .7, bas - haut * .012, haut * R.ombre * (1 - o.saut * .22) * o.racine.sx, haut * .07, 0, 0, 7); ctx.fill();
  matrices(R, cx, bas, st.ech);
  if (R.avant) R.avant(ctx, B, st, o, t);
  dessinerPantin(ctx, B, R, m.ralenti ? .3 : 0, 1);
  if (R.apres) R.apres(ctx, B, st, o, t);
  remettre(ctx, B);
  return true;
}

let tDernier = 0, derniereVue = null;
function coup(id, leger) {
  const st = ETATS.get(id); if (!st) return;
  if (leger && st.tCoup < .25) return;
  st.tCoup = 0; st.leger = !!leger;
}
function special(id, nom) {
  const st = ETATS.get(id); if (!st) return;
  st.sp = nom; st.tSp = 0;
  signale(nom, st, RIGS[st.k]);
}
function centre(id) {
  const st = ETATS.get(id); if (!st) return null;
  return { x: st.cx, y: st.bas - st.haut * .5, haut: st.haut };
}

// ------------------------------------------------------------------ particules et morceaux (par ligne)
const FX = [];      // { at, img, x, y, vx, vy, g, rot, va, s, ds, vie, max, l, sol, a }
const CORPS = [];   // agonies : { st, R, t, T, l }
const SOL = [];     // choses posées sur une case : { type, x, y, cel, l, t, T }
function fx(o) { if (FX.length < 260) FX.push(o); return o; }
function pouf(st, x, y, taille, vx, vy, vie, at) {
  return fx({ at: at || "nains", img: "pouf", x, y, vx: vx || 0, vy: vy || 0, g: 0, rot: rnd(0, 6), va: rnd(-1, 1), s: taille * .55, ds: taille * 1.3, vie: 0, max: vie || .5, l: st.l, a: .85, frein: 3 });
}
// une pièce de l'atlas lancée en l'air (taille = hauteur à l'écran)
function eclat(st, at, img, x, y, taille, vx, vy, opt) {
  return fx(Object.assign({ at, img, x, y, vx, vy, g: st.haut * 4.6, rot: rnd(0, 6), va: rnd(-12, 12), s: taille, ds: 0, vie: 0, max: rnd(.75, 1.1), l: st.l, sol: st.bas, a: 1, reb: .34 }, opt || {}));
}
function dessinerFx(ctx, B, p) {
  const A = ATLAS[p.at]; if (!A) return;
  const r = A.r[p.img]; if (!r) return;
  if (p.dessin) return p.dessin(ctx, B, p, A, r);   // dessin propre à un monstre (ex. la tomate qui s'écrase)
  const u = p.vie / p.max;
  let al = p.a, sc = 1;
  if (p.sol != null) { if (u > .8) { const k = (u - .8) / .2; al *= 1 - k; sc = 1 - k * .7; } }
  else if (p.plat) al *= u < .15 ? u / .15 : u > .6 ? 1 - (u - .6) / .4 : 1;
  else al *= 1 - u * u;
  if (al <= .01) return;
  const h = (p.s + p.ds * (p.plat ? E.out3(Math.min(1, u * 3)) : E.out(u))) * sc, w = h * r[2] / r[3];
  const c = cos(p.rot), s = sin(p.rot), ky = p.plat ? p.plat : 1;
  ctx.setTransform(B.a * c + B.c * s, B.b * c + B.d * s, (-B.a * s + B.c * c) * ky, (-B.b * s + B.d * c) * ky, B.a * p.x + B.c * p.y + B.e, B.b * p.x + B.d * p.y + B.f);
  ctx.globalAlpha = al;
  ctx.drawImage(A.img, r[0], r[1], r[2], r[3], -w / 2, -h / 2, w, h);
  if (p.blanc > 0 && p.vie < p.blanc && sil(A, "blanc")) { ctx.globalAlpha = al * .6 * (1 - p.vie / p.blanc); ctx.drawImage(A.blanc, r[0], r[1], r[2], r[3], -w / 2, -h / 2, w, h); }
}
function avancerFx(p, dt) {
  p.vie += dt;
  if (p.plat) return;
  p.vy += p.g * dt;
  if (p.frein) { const k = exp(-p.frein * dt); p.vx *= k; p.vy *= k; }
  p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.va * dt;
  if (p.sol != null && p.y > p.sol - p.s * .3) {
    p.y = p.sol - p.s * .3;
    if (p.vy > 0) { p.vy *= -(p.reb || .34); p.vx *= .62; p.va *= .55; if (abs(p.vy) < p.s * .9) p.vy = 0; }
  }
}

// MORT : le pantin tremble un instant (R.agonie), puis casse en morceaux ; chaque pièce part avec la pose qu'elle avait.
function mort(e) {
  const st = ETATS.get(e.m);
  ETATS.delete(e.m);
  if (!st || !pret) return;
  const R = RIGS[st.k]; if (!R || !ATLAS[R.at]) return;
  if (e.avale) { pouf(st, st.cx, st.bas - st.haut * .4, st.haut * .5, -st.haut, 0, .35); return; }
  st.mode = "mort"; st.sp = null; st.tCoup = 9; st.amp = 0;
  CORPS.push({ st, R, t: 0, T: R.Tmort || .16, l: st.l, fait: {} });
  signale("mort", st, R);
}
function casser(c) {
  const st = c.st, R = c.R, A = ATLAS[R.at], H = st.haut;
  const o = poser(R, st, st.vu); if (R.agonie) R.agonie(o, c.T, c.T, st);
  o.secx = o.secy = 0;
  matrices(R, st.cx, st.bas, st.ech);
  const mx = st.cx, my = st.bas - H * .5;
  const f = R.boss ? 1.25 : 1;
  for (const p of R.pieces) {
    if (!p.img || p.o.a <= .01 || p.reste) continue;
    const im = imageDe(R, p), r = A.r[im[0]]; if (!r) continue;
    const w = r[2] / r[4] * im[3], h = r[3] / r[4] * im[3];
    const lx = -p.piv[0] + im[1] + w / 2, ly = -p.piv[1] + im[2] + h / 2, m = p.m;
    const x = m[0] * lx + m[2] * ly + m[4], y = m[1] * lx + m[3] * ly + m[5];
    const sc = Math.hypot(m[0], m[1]);
    let dx = (x - mx) / H, dy = (y - my) / H;
    const L = R.lancer && R.lancer[p.n];
    const vx = L ? L[0] * H : (dx * 2.2 + rnd(-.25, .25)) * H * f, vy = L ? L[1] * H : (-1.0 + dy * 1.1 - rnd(0, .35)) * H * f;
    fx({ at: R.at, img: im[0], x, y, vx, vy, g: H * 4.4, rot: Math.atan2(m[1], m[0]), va: L ? L[2] : (dx < 0 ? -1 : 1) * rnd(4, 12), s: h * sc, ds: 0, vie: 0,
      max: (R.boss ? 1.5 : 1.05) + rnd(0, .3), l: st.l, sol: st.bas + rnd(-.03, .03) * H, a: 1, reb: .34, blanc: .12, morceau: true });
  }
  // éclats propres au monstre + nuages
  if (R.eclats) R.eclats.forEach((n, i) => {
    const d = (i / Math.max(1, R.eclats.length - 1)) * 2 - 1;
    eclat(st, R.at, n, mx + d * H * .15, my - rnd(0, .2) * H, H * (R.tEclat || .2) * rnd(.8, 1.2), (d * 1.1 + rnd(-.3, .3)) * H * f, -rnd(.9, 1.7) * H * f);
  });
  const P = R.boss ? [[0, -.5, 1.3], [-.4, -.3, 1], [.4, -.35, 1.05], [-.1, -.15, 1.1], [.15, -.75, .9], [-.6, -.6, .8], [.65, -.6, .8]] : [[0, -.45, .9], [-.22, -.28, .65], [.24, -.32, .7], [.05, -.65, .55]];
  P.forEach(([px, py, s], i) => fx({ at: "nains", img: "pouf", x: mx + px * H, y: st.bas + py * H, vx: px * H * 1.2, vy: -H * .25, g: 0, rot: i * 2, va: rnd(-1, 1), s: H * s * .35, ds: H * s * .75, vie: -i * .025, max: .6, l: st.l, a: .95, frein: 2.5 }));
  if (R.flaque) fx({ at: R.at, img: R.flaque, x: mx, y: st.bas - H * .03, vx: 0, vy: 0, g: 0, rot: 0, va: 0, s: H * .12, ds: H * (R.boss ? .5 : .42), vie: 0, max: R.boss ? 3.2 : 2.2, l: st.l, a: .9, plat: 1 });
  if (R.casse) R.casse(st, R, mx, my);
  signale("casse", st, R);
}

function dessinerLigneSur(ctx, l, dt, vue, px, py, cel) {
  if (!pret) return;
  const B = lireB(ctx);
  // choses posées au sol (racines des ronceurs : dans la vue ; mini-champis : locaux)
  if (vue) derniereVue = vue;
  if (l === 0) menage(tDernier);
  if (vue && vue.R && px) for (const r of vue.R) if (r.l === l) dessinerRacine(ctx, B, px(r.c + .5), py(l) + cel * .95, cel, r.t, (r.g || 0) + r.c * 7 + l);
  // plantes endormies par les spores : des mini-champis poussent dessus (lu dans la vue : l'invité les voit aussi)
  if (vue && vue.P && px) for (const p of vue.P) {
    if (p.l !== l) continue;
    let s = DODO.get(p.id);
    if (p.dodo) {
      if (!s) { const de = PEND.get(p.id); PEND.delete(p.id); s = { t: de ? -.5 : 0, x: px(p.c + .5), y: py(l) + cel * .93, cel, l, fin: 0, g: p.id };
        DODO.set(p.id, s); if (de && RIGS.champitoux && RIGS.champitoux.nuage) RIGS.champitoux.nuage(de, s); }
      s.t += dt; s.fin = 0;
    } else if (s) { s.fin += dt; if (s.fin > .35) { DODO.delete(p.id); continue; } }
    if (s && s.t > 0) dessinerChampis(ctx, B, s);
  }
  if (l === 0 && vue && vue.P && DODO.size) { for (const id of DODO.keys()) if (!vue.P.some(p => p.id === id)) DODO.delete(id); }
  // agonies (le monstre qui meurt, encore entier)
  for (let i = CORPS.length - 1; i >= 0; i--) {
    const c = CORPS[i]; if (c.l !== l) continue;
    c.t += dt;
    if (c.t >= c.T) { casser(c); CORPS.splice(i, 1); continue; }
    const st = c.st, R = c.R;
    st.vu += dt;
    const o = poser(R, st, st.vu);
    const u = c.t, k = u / c.T;
    o.expr = "aie";
    if (R.agonie) R.agonie(o, u, c.T, st, c);
    else {
      // arrêt sur image : il gonfle, blanchit, tremble
      o.racine.sy *= 1 - .16 * E.out(Math.min(1, k * 3)) + .22 * E.in(k); o.racine.sx *= 1 + .14 * E.out(Math.min(1, k * 3)) - .05 * E.in(k);
      o.flash = Math.max(o.flash, .25 + .6 * k);
      o.secx += sin(u * 150) * R.H * .012; o.secy += cos(u * 117) * R.H * .006;
    }
    ctx.fillStyle = "rgba(20,40,10,.22)";
    remettre(ctx, B); ctx.beginPath(); ctx.ellipse(st.cx, st.bas - st.haut * .012, st.haut * R.ombre * o.racine.sx, st.haut * .07, 0, 0, 7); ctx.fill();
    matrices(R, st.cx, st.bas, st.ech);
    dessinerPantin(ctx, B, R, 0, 1);
  }
  for (let i = FX.length - 1; i >= 0; i--) {
    const p = FX[i]; if (p.l !== l) continue;
    if (p.vie < 0) { p.vie += dt; continue; }
    avancerFx(p, dt);
    if (p.vie >= p.max) {
      if (p.morceau) pouf(p, p.x, p.y, p.s * .7, 0, -p.s * .4, .35);
      FX.splice(i, 1); continue;
    }
    dessinerFx(ctx, B, p);
  }
  ctx.globalAlpha = 1;
  remettre(ctx, B);
}
const DODO = new Map(), PEND = new Map();
function vider() { ETATS.clear(); FX.length = 0; CORPS.length = 0; SOL.length = 0; DODO.clear(); PEND.clear(); }
// ménage : les monstres partis sans mourir (arrivés à la maison, nouvelle manche)
let tMenage = 0;
function menage(t) {
  if (t - tMenage < 2) return; tMenage = t;
  for (const [id, st] of ETATS) if (t - st.vu > 1.5) ETATS.delete(id);
}

// dessine une pièce d'atlas posée (pied en x,y ; hauteur h ; rotation ; écrasement)
function poser1(ctx, B, at, img, x, y, h, rot, sx, sy, alpha, ancre) {
  const A = ATLAS[at]; if (!A) return; const r = A.r[img]; if (!r) return;
  const w = h * r[2] / r[3], c = cos(rot || 0), s = sin(rot || 0); sx = sx == null ? 1 : sx; sy = sy == null ? 1 : sy;
  ctx.setTransform((B.a * c + B.c * s) * sx, (B.b * c + B.d * s) * sx, (-B.a * s + B.c * c) * sy, (-B.b * s + B.d * c) * sy, B.a * x + B.c * y + B.e, B.b * x + B.d * y + B.f);
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  const ax = ancre ? ancre[0] : .5, ay = ancre ? ancre[1] : 1;
  ctx.drawImage(A.img, r[0], r[1], r[2], r[3], -w * ax, -h * ay, w, h);
}
function dessinerRacine(ctx, B, x, y, cel, reste, graine) { /* défini avec le ronceur */ if (RIGS.ronceurs && RIGS.ronceurs.racine) RIGS.ronceurs.racine(ctx, B, x, y, cel, reste, graine); }
function dessinerChampis(ctx, B, s) { if (RIGS.champitoux && RIGS.champitoux.champis) RIGS.champitoux.champis(ctx, B, s); }
// le champitoux éternue vers une plante : le nuage part de sa bouche (la plante s'endort ensuite, vu dans la vue)
function spore(idM, idP) {
  const st = ETATS.get(idM); if (!st) return;
  special(idM, "eternue");
  if (idP != null) PEND.set(idP, { x: st.cx - st.haut * .3, y: st.bas - st.haut * .5, haut: st.haut, l: st.l });
}
// branchement du jeu : les évènements de la partie
function evJeu(e) {
  switch (e.ty) {
    case "coup": coup(e.m, e.leger); break;
    case "mort": mort(e); break;
    case "spore": spore(e.m, e.p); break;
    case "appel": special(e.m, "rugit"); break;
  }
}

// ================================================================== LES MONSTRES
// ---------------------------------------------------------------- NAIN DE JARDIN ZOMBIE (marche, coup de râteau)
rig("nains", {
  H: 960, cyc: 2.9, Tatt: 1.35, tFrappe: .46, ombre: .3,
  pieces: [
    { n: "bassin", att: [0, -256] },
    { n: "jambe_g", img: "jambe_g", parent: "bassin", piv: [155, 62], att: [-92, -62] },
    { n: "jambe_d", img: "jambe_d", parent: "bassin", piv: [90, 62], att: [92, -62] },
    { n: "bras_rateau", img: "bras_rateau", parent: "corps", piv: [347, 310], att: [112, 102], rot: -14 },
    { n: "bras_griffe", img: "bras_griffe", parent: "corps", piv: [33, 105], att: [356, 102], rot: 18 },
    { n: "corps", img: "corps", parent: "bassin", piv: [235, 250] },
    { n: "tete", img: "tete", parent: "corps", piv: [215, 478], att: [234, 36], expr: { aie: ["tete_aie", 16, 6, .86], att: ["tete_attaque", 6.5, 12, .86] } },
  ],
  eclats: ["eclat1", "eclat2", "eclat3", "eclat4"], tEclat: .13,
  lancer: { tete: [-.19, -1.3, -6.6], corps: [.04, -.62, 1.9], bras_rateau: [-.54, -1, -12], bras_griffe: [.52, -1.04, 13], jambe_g: [-.29, -.54, -6.3], jambe_d: [.31, -.58, 7] },
  base(o, st, t) {
    const p = st.ph * 2 * PI, a = st.amp, s = sin(p) * a;
    const lg = Math.pow(Math.max(0, sin(p)), 1.4) * a, ld = Math.pow(Math.max(0, -sin(p)), 1.4) * a;
    const haut = abs(sin(p - .25)) * a, imp = choc((p % PI) / PI) * a;
    const resp = sin(t * 2.6 + st.g * 6) * (1 - a);
    o.bassin.y = -haut * 24 + imp * 6 + resp * 5; o.bassin.x = -s * 9;
    o.racine.sy = 1 - imp * .075 + haut * .02; o.racine.sx = 1 + imp * .06 - haut * .012;
    o.corps.r = s * 3.5 + sin(2 * p) * .8 * a + resp * .8;
    o.tete.r = sin(p - .9) * 5 * a + sin(t * 1.7 + st.g * 9) * 2.5 * (1 - a); o.tete.y = (abs(sin(p - .8)) * 7 - 4) * a + imp * 5 - resp * 3;
    o.bras_rateau.r = sin(p + PI - .7) * 13 * a + resp * 3; o.bras_griffe.r = sin(p - .7) * 16 * a - resp * 3;
    o.jambe_g.y = -o.bassin.y - lg * 44; o.jambe_g.r = -lg * 9 + s * 2; o.jambe_g.x = lg * 6;
    o.jambe_d.y = -o.bassin.y - ld * 44; o.jambe_d.r = ld * 9 + s * 2; o.jambe_d.x = -ld * 6;
  },
  vie(st, R, dt, phAvant) {
    if (st.amp > .5 && Math.floor(phAvant * 2) !== Math.floor(st.ph * 2)) pouf(st, st.cx + st.haut * .08, st.bas - st.haut * .03, st.haut * .12, st.haut * .25, -st.haut * .08, .3).a = .5;
  },
  attaque(o, t) {
    const a0 = .34, a1 = .46;
    o.bassin.x += kf(t, [[0, 0], [a0, 26], [a1 - .02, -46, "in3"], [1.15, 0, "elas"]]);
    o.bassin.y += kf(t, [[0, 0], [a0, 12], [a1 - .03, -26, "in"], [a1 + .04, 8, "out"], [1, 0]]);
    o.jambe_g.y = -o.bassin.y; o.jambe_d.y = -o.bassin.y;
    o.corps.r += kf(t, [[0, 0], [a0, 11], [a1, -17, "in3"], [1.2, 0, "elas"]]);
    const sy = kf(t, [[0, 1], [a0, .86], [a1 - .04, 1.13, "in"], [a1 + .03, .88, "out"], [1.1, 1, "elas"]]);
    o.racine.sy *= sy; o.racine.sx *= 1 / Math.pow(sy, .7);
    o.bras_rateau.r += kf(t, [[0, 0], [a0, 72, "back"], [a1, -62, "in3"], [a1 + .12, -48, "out"], [1.25, 0]]);
    o.bras_griffe.r += kf(t, [[0, 0], [a0, -38], [a1 + .05, 30, "in"], [1.25, 0, "elas"]]);
    o.tete.r += kf(t - .04, [[0, 0], [a0, 9], [a1, -14, "in3"], [1.25, 0, "elas"]]);
    if (t > .12 && t < .95) o.expr = "att";
    if (t > a1 && t < a1 + .2) { const k = 1 - (t - a1) / .2; o.secx += sin(t * 140) * 9 * k; o.secy += cos(t * 170) * 6 * k; }
  },
  frappe(st) {
    for (const i of [-1, 0, 1]) pouf(st, st.cx - st.haut * (.5 + i * .1), st.bas - st.haut * .08, st.haut * .16, -st.haut * (.5 + i * .4), -st.haut * (.3 + abs(i) * .2), .35);
  },
  coup(o, u) {
    o.corps.r += ressort(u, 0, 16, 19, 5); o.tete.r += ressort(u, .04, 22, 16, 4.2);
    o.bras_rateau.r += ressort(u, .02, 48, 15, 5); o.bras_griffe.r += ressort(u, .02, -55, 14, 5);
  },
});

// ================================================================ MONSTRES D'UNE SEULE IMAGE
// L'image du monstre est coupée en bandes horizontales (atlas.py, "simple") : on peut le plier, le faire onduler,
// l'étirer, le tasser. À la mort il casse en morceaux (q0…). Un vrai pantin découpé peut remplacer chacun plus tard :
// il suffit d'un rig("<monstre>", …) du même nom placé après.
function simple(k, d) {
  const A = (window.MONSTRES_ATLAS || {})[d.at || k];
  if (!A || !A.taille) return null;
  const T = A.taille, pxx = T[7], pyy = T[8];
  d.pieces = [];
  for (let i = 0; A["b" + i]; i++) { const r = A["b" + i]; d.pieces.push({ n: "b" + i, img: "b" + i, att: [r[5] - pxx, r[6] - pyy], reste: true }); }
  d.H = d.H || T[6];
  const R = rig(k, d);
  R.bandes = R.pieces.map(p => { const r = A[p.img]; return { o: p.o, v: clamp(1 - (r[6] + r[3] / r[4] / 2) / pyy, 0, 1) }; });
  R.morceaux = [];
  for (let i = 0; A["q" + i]; i++) { const r = A["q" + i]; R.morceaux.push({ n: "q" + i, x: r[5] + r[2] / r[4] / 2 - pxx, y: r[6] + r[3] / r[4] / 2 - pyy, h: r[3] / r[4] }); }
  // un point de l'image (coordonnées de l'image finale) -> l'écran
  R.pt = (st, x, y) => [st.cx + (x - pxx) * st.ech, st.bas + (y - pyy) * st.ech];
  const casse = d.casse;
  R.casse = (st, R2, mx, my) => { eclater(st, R, R.boss ? 1.3 : 1); if (casse) casse(st, R, mx, my); };
  return R;
}
// décale chaque bande selon sa hauteur v (0 = au sol, 1 = tout en haut)
function plier(R, f) { for (const b of R.bandes) b.o.x += f(b.v); }
function eclater(st, R, f) {
  const e = st.ech;
  for (const q of R.morceaux) {
    const dx = q.x / R.H, dy = q.y / R.H + .5;
    eclat(st, R.at, q.n, st.cx + q.x * e, st.bas + q.y * e, q.h * e, (dx * 2.8 + rnd(-.3, .3)) * st.haut * f, (-1.15 + dy * 1.2 - rnd(0, .4)) * st.haut * f,
      { rot: 0, va: (dx < 0 ? -1 : 1) * rnd(3, 9), max: (R.boss ? 1.5 : 1.05) + rnd(0, .3), blanc: .14, morceau: true });
  }
}
// attaque « il mord / il cogne » : recul, élan vers la gauche, rebond
function mordre(R, o, t, f) {
  const H = R.H, a0 = R.tFrappe * .68, a1 = R.tFrappe, fin = R.Tatt * .92; f = f || 1;
  o.racine.x += kf(t, [[0, 0], [a0, H * .07 * f], [a1, -H * .17 * f, "in3"], [fin, 0, "elas"]]);
  const pen = kf(t, [[0, 0], [a0, H * .07 * f], [a1, -H * .12 * f, "in3"], [fin, 0, "elas"]]);
  plier(R, v => pen * v);
  const sy = kf(t, [[0, 1], [a0, .9], [a1 - .04, 1.12, "in"], [a1 + .04, .87, "out"], [fin, 1, "elas"]]);
  o.racine.sy *= sy; o.racine.sx *= 1 / Math.pow(sy, .7);
  if (t > a1 && t < a1 + .2) { const k = 1 - (t - a1) / .2; o.secx += sin(t * 140) * H * .012 * k; o.secy += cos(t * 170) * H * .008 * k; }
}
function poufsFrappe(st, f) {
  f = f || 1;
  for (const i of [-1, 0, 1]) pouf(st, st.cx - st.haut * (.5 + i * .1), st.bas - st.haut * .08, st.haut * .16 * f, -st.haut * (.5 + i * .4), -st.haut * (.3 + abs(i) * .2), .35);
}
const reculCoup = R => (o, u) => { const r = ressort(u, 0, R.H * .07, 19, 5); plier(R, v => r * v); };

// ---------------------------------------------------------------- POURRIFRUIT : tomate pourrie en bottes, elle avance par petits bonds
// Pantin découpé (planche du 06/12 : corps de face un peu tourné à gauche, 3 expressions, tige, 2 bottes, 4 éclats de jus)
// Animation : une gelée qui bondit (accroupie, détente, vol, réception écrasée qui tremblote), tige en retard,
// coup de tête avec grosse anticipation, et à la mort elle gonfle puis s'écrase en SPLAT.
(function () {
  const A = (window.MONSTRES_ATLAS || {}).pourrifruits;
  if (!A || !A.corps) return;
  const R = rig("pourrifruits", {
    H: 600, cyc: 1.7, Tatt: 1.15, tFrappe: .44, ombre: .36, Tmort: .42,
    pieces: [
      { n: "bassin", att: [0, -150] },
      { n: "pied_g", img: "pied_g", parent: "bassin", piv: [107, 22], att: [-62, 0] },
      { n: "pied_d", img: "pied_d", parent: "bassin", piv: [103, 22], att: [74, 0] },
      { n: "corps", img: "corps", parent: "bassin", piv: [203, 400], att: [0, 28], reste: true, expr: { aie: ["corps_aie", 1, 1, 1], att: ["corps_att", -1, -13, 1] } },
      { n: "tige", img: "tige", parent: "corps", piv: [231, 175], att: [205, 42] },
    ],
    eclats: ["jus1", "jus2", "jus3", "jus2"], tEclat: .22, flaque: "jus4",
    lancer: { tige: [-.2, -1.6, -11], pied_g: [-.45, -.75, -9], pied_d: [.5, -.8, 10] },
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, b = 1 - a;
      // un bond par pas : u = 0 accroupie, 0.16 détente, vol, 0.84 réception
      const u = (p % PI) / PI, gauche = (p % (2 * PI)) < PI;
      const y = kf(u, [[0, 0], [.16, 12, "out"], [.5, -125, "out"], [.84, 0, "in"], [1, 0]]);
      const air = kf(u, [[0, 0], [.18, 0], [.32, 1, "out"], [.72, 1], [.84, 0, "in"], [1, 0]]);
      const ecr = kf(u, [[0, .84], [.14, .8, "out"], [.26, 1.17, "in"], [.46, 1.05, "out"], [.72, .98], [.84, 1.1, "in"], [.88, .76, "out"], [1, .84]])
        + ressort(u, .88, .07, 46, 10);
      // à l'arrêt : elle respire et, de temps en temps, sautille d'impatience
      const resp = sin(t * 2.4 + st.g * 6);
      const ti = (t + st.g * 7.3) % 3.6;
      const yi = ti < .62 ? kf(ti, [[0, 0], [.1, 7, "out"], [.26, -30, "out"], [.42, 0, "in"], [.62, 0]]) : 0;
      const ei = ti < .62 ? kf(ti, [[0, 1], [.1, .86, "out"], [.2, 1.1, "in"], [.34, 1.02], [.42, 1.06, "in"], [.47, .84, "out"], [.62, 1, "elas"]]) : 1;
      o.bassin.y = y * a + (yi + resp * 5) * b; o.bassin.x = 0;
      o.saut = (-y / 125) * a + (-yi / 50) * b;
      // la gelée s'écrase / s'étire (le volume reste à peu près le même)
      const sy = (ecr - 1) * a + (ei - 1 + resp * .03) * b + 1;
      o.corps.sy = sy; o.corps.sx = 1 / Math.pow(sy, .85);
      o.racine.sy = 1 + (sy - 1) * .25; o.racine.sx = 1 / Math.pow(o.racine.sy, .8);
      // penchée en avant au vol, en arrière à l'accroupi
      o.corps.r = kf(u, [[0, 4], [.16, 7, "out"], [.32, -9, "out"], [.7, -3], [.84, 5, "in"], [1, 4]]) * a + resp * 1.2 * b;
      // bottes : elles décollent un peu après le corps, celle qui mène part devant, pointe levée ; l'autre traîne
      const yp = -o.bassin.y + y * .86 * a + yi * .75 * b;
      const lead = gauche ? o.pied_g : o.pied_d, trail = gauche ? o.pied_d : o.pied_g;
      lead.y = yp - air * 10 * a; lead.x = -air * 22 * a; lead.r = air * 18 * a;
      trail.y = yp; trail.x = air * 14 * a; trail.r = -air * 12 * a;
      // à l'arrêt : petit tapotement de botte pendant l'impatience
      if (ti > .62 && ti < 1.1) o.pied_g.r += sin((ti - .62) * 26) * 6 * b * (1 - (ti - .62) / .48);
      // la tige fouette en retard sur les bonds
      o.tige.sx = o.tige.sy = .62;
      o.tige.r = (kf(u, [[0, -4], [.16, -10, "out"], [.34, 16, "out"], [.62, 4], [.84, -2], [.9, -14, "out"], [1, -4]]) + ressort(u, .86, 8, 38, 8)) * a
        + (sin(t * 3.1 + st.g * 5) * 4 + (ti < .7 ? sin(ti * 22) * 10 * (1 - ti / .7) : 0)) * b;
    },
    vie(st, R2, dt, phAvant) {
      // à la réception de chaque bond : poussière, et parfois une goutte de jus
      if (st.amp > .5 && Math.floor(phAvant * 2 - .84) !== Math.floor(st.ph * 2 - .84)) {
        const H = st.haut;
        pouf(st, st.cx + H * .12, st.bas - H * .03, H * .11, H * .3, -H * .06, .3).a = .45;
        pouf(st, st.cx - H * .1, st.bas - H * .03, H * .09, -H * .22, -H * .05, .28).a = .4;
        if (Math.random() < .35) eclat(st, "pourrifruits", "jus2", st.cx + rnd(-.1, .1) * H, st.bas - H * .45, H * .05, rnd(-.3, .3) * H, -rnd(.5, .8) * H, { max: .5 });
      }
    },
    attaque(o, t) {
      // elle recule, s'accroupit, se gonfle, puis fonce tête la première (vers la gauche) et s'écrase sur la plante
      const a0 = .32, a1 = .44;
      const dx = kf(t, [[0, 0], [a0, 38, "back"], [a1 - .02, -70, "in3"], [a1 + .06, -58, "out"], [1.1, 0, "elas"]]); o.bassin.x += dx;
      o.bassin.y += kf(t, [[0, 0], [a0, 18, "out"], [a1 - .03, -40, "in"], [a1 + .05, 8, "out"], [1, 0]]);
      o.pied_g.y = -o.bassin.y; o.pied_d.y = -o.bassin.y; o.pied_g.x -= dx * .55; o.pied_d.x -= dx * .55;
      // la botte arrière se lève pendant la ruée
      const ru = kf(t, [[0, 0], [a0, 0], [a1, 1, "out"], [.7, 0, "io"]]);
      o.pied_d.y -= ru * 34; o.pied_d.r -= ru * 30; o.pied_g.r += ru * 10;
      o.corps.r += kf(t, [[0, 0], [a0, 16, "back"], [a1, -22, "in3"], [1.15, 0, "elas"]]);
      // gelée : écrasée à l'élan, étirée vers l'avant, aplatie à l'impact, puis elle tremblote
      const sx = kf(t, [[0, 1], [a0, 1.2, "out"], [a1 - .04, .86, "in"], [a1 + .02, 1.24, "out"], [1.05, 1, "elas"]]) + ressort(t, a1 + .02, .05, 40, 9);
      const sy = kf(t, [[0, 1], [a0, .8, "out"], [a1 - .04, 1.16, "in"], [a1 + .02, .82, "out"], [1.05, 1, "elas"]]) - ressort(t, a1 + .02, .05, 40, 9);
      o.corps.sx *= sx; o.corps.sy *= sy;
      o.tige.r += kf(t - .05, [[0, 0], [a0, -20], [a1, 30, "in3"], [1.2, 0, "elas"]]);
      if (t > .08 && t < .95) o.expr = "att";
      if (t > a1 && t < a1 + .22) { const k = 1 - (t - a1) / .22; o.secx += sin(t * 140) * 10 * k; o.secy += cos(t * 170) * 6 * k; }
    },
    frappe(st) {
      poufsFrappe(st, .8);
      const H = st.haut;
      for (const i of [0, 1, 2]) eclat(st, "pourrifruits", i === 1 ? "jus1" : "jus2", st.cx - H * .42, st.bas - H * .42, H * (i === 1 ? .12 : .06), -H * rnd(.4, 1), -H * rnd(.6, 1.2), { max: rnd(.5, .7) });
    },
    coup(o, u) {
      // la gelée s'enfonce et rebondit, la tige fouette
      const j = ressort(u, 0, .16, 30, 7);
      o.corps.sx *= 1 + j; o.corps.sy *= 1 - j * .9;
      o.corps.r += ressort(u, 0, 16, 18, 5);
      o.tige.r += ressort(u, .03, -34, 16, 4);
      o.pied_g.r += ressort(u, 0, -8, 22, 7); o.pied_d.r += ressort(u, 0, 8, 22, 7);
    },
    agonie(o, u, T) {
      // elle gonfle de plus en plus, tremble, la tige se dresse, puis… SPLAT
      const k = u / T, g = E.in(k);
      const pr = k < .25 ? kf(k, [[0, 1], [.25, .86, "out"]]) : 1;
      o.corps.sx *= pr * (1 + .24 * g) * (1 + sin(u * 70) * .03 * k); o.corps.sy *= (k < .25 ? 1 / pr : 1) * (1 + .16 * g);
      o.tige.r += sin(u * 90) * 10 * k - 6;
      o.pied_g.r -= 10 * k; o.pied_d.r += 10 * k;
      o.flash = Math.max(o.flash, .08 + .3 * g); o.expr = "aie";
      o.secx += sin(u * 160) * (3 + 9 * k); o.secy += cos(u * 130) * 4 * k;
    },
    casse(st, R2, mx, my) {
      const H = st.haut, e = st.ech;
      // le corps tombe et s'aplatit sur place, s'étale, tremblote, puis s'efface
      const splat = ({ at: "pourrifruits", img: "corps_aie", x: st.cx, y: st.bas, h0: 100 * e, s: 422 * e * 1.14, vie: 0, max: 1.7, l: st.l, a: 1, plat: 1, blanc: .14,
        dessin(ctx, B, p, A2, r) {
          const v = p.vie, T = p.max;
          const ky = kf(v, [[0, 1.1], [.07, .32, "in"], [.18, .5, "out"], [.32, .38, "io"], [T, .32]]) + ressort(v, .32, .03, 30, 6);
          const kx = kf(v, [[0, 1], [.07, 1.7, "out"], [.18, 1.4, "io"], [.32, 1.55, "io"], [T, 1.62]]);
          const al = v > T - .55 ? Math.max(0, (T - v) / .55) : 1;
          if (al <= .01) return;
          const yb = p.y - kf(v, [[0, p.h0], [.07, 0, "in"]]);
          const h = p.s * ky, w = p.s * r[2] / r[3] * kx;
          ctx.setTransform(B.a, B.b, B.c, B.d, B.a * p.x + B.c * yb + B.e, B.b * p.x + B.d * yb + B.f);
          ctx.globalAlpha = al;
          ctx.drawImage(A2.img, r[0], r[1], r[2], r[3], -w / 2, -h * .96, w, h);
          if (v < p.blanc && sil(A2, "blanc")) { ctx.globalAlpha = .7 * (1 - v / p.blanc); ctx.drawImage(A2.blanc, r[0], r[1], r[2], r[3], -w / 2, -h * .96, w, h); }
        } });
      if (FX.length < 260) FX.unshift(splat);   // en tête de liste = dessinée par-dessus les nuages
      // gerbe de jus tout autour
      for (let i = 0; i < 7; i++) {
        const d = (i / 6) * 2 - 1;
        eclat(st, "pourrifruits", i % 3 === 0 ? "jus3" : i % 2 ? "jus2" : "jus1", st.cx + d * H * .12, st.bas - H * .12, H * (i % 2 ? .06 : .1) * rnd(.8, 1.2), (d * 1.3 + rnd(-.2, .2)) * H, -rnd(.7, 1.4) * H, { max: rnd(.6, .9) });
      }
    },
  });
})();

// ---------------------------------------------------------------- LIMAÇON et GRAND LIMAÇON : ils rampent
function limace(k, d) {
  const boss = !!d.boss;
  const R = simple(k, Object.assign({
    at: "limacons", ombre: .4, flaque: "bave",
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H, f = boss ? 1.25 : 1;
      const e = sin(p) * a;
      o.racine.sx = 1 + .075 * f * e; o.racine.sy = 1 - .06 * f * e + sin(t * 2 + st.g * 6) * .018;
      o.racine.x = -cos(p) * H * .012 * a;
      // la gelée suit, les yeux au bout des tiges ballottent
      const y1 = sin(p - 1.3) * H * .035 * a + sin(t * 1.7 + st.g * 9) * H * .014, y2 = sin(t * 2.9 + st.g * 4) * H * .008;
      plier(R, v => sin(p - v * 3) * H * .012 * a * v + (v > .55 ? (y1 + y2) * (v - .55) / .45 : 0));
    },
    vie(st, R2, dt, phAvant) {
      // il laisse de la bave derrière lui
      if (st.amp > .4 && Math.floor(phAvant) !== Math.floor(st.ph))
        fx({ at: "limacons", img: "bave", x: st.cx + st.haut * .34, y: st.bas - st.haut * .02, vx: 0, vy: 0, g: 0, rot: PI / 2, va: 0, s: st.haut * .12, ds: st.haut * .1, vie: 0, max: boss ? 3 : 2, l: st.l, a: .7, plat: .4 });
      if (boss) {
        if (!st.rugi && st.tVie > .9) { st.rugi = 1; special(st.id, "rugit"); }
        if (st.amp > .4 && Math.floor(phAvant * 2) !== Math.floor(st.ph * 2)) pouf(st, st.cx - st.haut * .3, st.bas - st.haut * .03, st.haut * .14, -st.haut * .3, -st.haut * .06, .5).a = .5;
      }
    },
    attaque(o, t) { mordre(R, o, t, 1.15); },
    frappe(st) { poufsFrappe(st); },
    // il fond
    agonie(o, u, T) {
      const k = u / T;
      o.racine.sy *= 1 + .1 * sin(Math.min(1, k * 3) * PI) - .5 * E.in(k); o.racine.sx *= 1 + .34 * E.in(k);
      o.flash = Math.max(o.flash, .15 + .6 * k); o.secx += sin(u * 150) * R.H * .01;
      plier(R, v => sin(u * 38 + v * 5) * R.H * .02 * v);
    },
  }, d));
  if (R) R.coup = reculCoup(R);
  return R;
}
limace("limacons", { cyc: 1.4, Tatt: 1.3, tFrappe: .5, Tmort: .42 });
(function () {
  const baveQuiVole = (st, n, f) => { for (let i = 0; i < n; i++) eclat(st, "limacons", "bave", st.cx + rnd(-.3, .3) * st.haut, st.bas - rnd(.3, .8) * st.haut, st.haut * rnd(.045, .08), rnd(-1.3, 1.3) * st.haut * f, -rnd(.8, 1.9) * st.haut * f, { max: rnd(.8, 1.3) }); };
  const R = limace("boss", {
    boss: true, cyc: 2.4, Tatt: 1.9, tFrappe: .86, Tmort: 1.9, ombre: .42,
    // il se dresse lentement, puis s'abat de tout son poids
    attaque(o, t) {
      const H = R.H, a1 = R.tFrappe;
      const sy = kf(t, [[0, 1], [.25, .9], [a1 - .12, 1.18, "io"], [a1 + .04, .76, "in3"], [1.75, 1, "elas"]]);
      o.racine.sy *= sy; o.racine.sx *= 1 / Math.pow(sy, .5);
      o.racine.x += kf(t, [[0, 0], [a1 - .12, H * .07], [a1 + .02, -H * .2, "in3"], [1.8, 0, "io"]]);
      const pen = kf(t, [[0, 0], [a1 - .12, H * .13], [a1 + .02, -H * .16, "in3"], [1.8, 0, "elas"]]);
      plier(R, v => pen * v * v);
      if (t > a1 && t < a1 + .35) { const k = 1 - (t - a1) / .35; o.secx += sin(t * 120) * H * .02 * k; o.secy += cos(t * 150) * H * .014 * k; }
    },
    frappe(st) {
      for (let i = -3; i <= 3; i++) pouf(st, st.cx - st.haut * .2 + i * st.haut * .14, st.bas - st.haut * .04, st.haut * .2, i * st.haut * .45, -st.haut * (.12 + rnd(0, .2)), .55);
      baveQuiVole(st, 5, .8);
    },
    speciaux: {
      // RUGISSEMENT : il se cabre, tremble de tout son corps, la bave gicle
      rugit: Object.assign(function (o, t) {
        const H = R.H;
        const up = kf(t, [[0, 0], [.32, -.1, "io"], [.52, .3, "back"], [1.2, .26], [1.6, 0, "io"]]);
        o.racine.sy *= 1 + up; o.racine.sx *= 1 - up * .3;
        const pen = kf(t, [[0, 0], [.32, -H * .05], [.52, H * .12, "out3"], [1.2, H * .1], [1.6, 0, "io"]]);
        const tr = t > .5 && t < 1.25 ? Math.min(1, (t - .5) * 8, (1.25 - t) * 5) : 0;
        plier(R, v => pen * v * v + sin(t * 75 + v * 9) * H * .016 * tr * v);
        if (tr > 0) { o.secx += sin(t * 95) * H * .008 * tr; o.flash = Math.max(o.flash, .16 * tr * (sin(t * 28) > 0 ? 1 : .3)); }
      }, { T: 1.6, tFx: .52, fx(st) {
        for (let i = 0; i < 8; i++) { const c = i < 4 ? -1 : 1, j = i % 4; pouf(st, st.cx + c * st.haut * (.25 + j * .08), st.bas - st.haut * .04, st.haut * .18, c * st.haut * (.5 + j * .3), -st.haut * (.05 + j * .08), .6); }
        baveQuiVole(st, 7, 1);
      } }),
    },
    // LA FIN DU BOSS : il convulse, ça pète de partout, il se dresse une dernière fois et s'écroule
    agonie(o, u, T, st, c) {
      const H = R.H, k = u / T;
      const conv = Math.min(1, u * 3);
      const dresse = kf(k, [[0, 0], [.55, .06], [.82, .36, "io"], [1, -.45, "in3"]]);
      o.racine.sy *= 1 + dresse + sin(u * 26) * .05 * conv * (1 - k * .5); o.racine.sx *= 1 - dresse * .5 + (k > .82 ? (k - .82) / .18 * .25 : 0);
      plier(R, v => sin(u * 44 + v * 7) * H * .028 * conv * v + sin(u * 9) * H * .05 * v * v * (1 - k));
      o.flash = Math.max(o.flash, k > .82 ? .5 + .5 * (k - .82) / .18 : .12 + .5 * k * (sin(u * (14 + k * 30)) > 0 ? 1 : .25));
      o.secx += sin(u * 130) * H * .012 * (.4 + k);
      if (c) for (let i = 1; i <= 6; i++) if (!c.fait[i] && u > i * T * .13) {
        c.fait[i] = 1;
        const x = st.cx + rnd(-.4, .4) * st.haut, y = st.bas - rnd(.15, .8) * st.haut;
        pouf(st, x, y, st.haut * rnd(.25, .4), rnd(-.3, .3) * st.haut, -st.haut * .3, .5);
        baveQuiVole(st, 2, .7);
      }
    },
    casse(st) { baveQuiVole(st, 12, 1.2); },
  });
})();

// ---------------------------------------------------------------- TONDEUR : il roule, vibre et fume
(function () {
  const fumee = (st, f, n) => {
    const p = R.pt(st, 112, 96);
    for (let i = 0; i < (n || 1); i++) fx({ at: "tondeurs", img: "fumee", x: p[0] + rnd(-.03, .03) * st.haut * f, y: p[1], vx: st.haut * rnd(.2, .5) * f, vy: -st.haut * rnd(.35, .6) * f, g: 0, frein: 1.6, rot: rnd(0, 6), va: rnd(-2, 2), s: st.haut * .06 * f, ds: st.haut * .2 * f, vie: 0, max: rnd(.55, .8), l: st.l, a: .7 });
  };
  const R = simple("tondeurs", {
    cyc: 3, Tatt: 1.0, tFrappe: .42, ombre: .42, Tmort: .5,
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H;
      const cahot = Math.pow(abs(sin(p)), 6) * a;
      o.racine.y = sin(t * 47 + st.g * 9) * H * .005 - cahot * H * .028;
      o.racine.r = sin(t * 11 + st.g * 5) * .8 - 2.2 * a + cahot * 2.5;
      const sy = 1 + sin(t * 23 + st.g * 3) * .012 + choc((p % PI) / PI) * -.03 * a;
      o.racine.sy = sy; o.racine.sx = 1 / sy;
      // le guidon et le sac brinquebalent
      const g = sin(t * 31 + st.g * 7) * H * .006 + sin(p + 1) * H * .012 * a;
      plier(R, v => v > .5 ? g * (v - .5) / .5 : 0);
    },
    vie(st, R2, dt) {
      st.tF = (st.tF || 0) + dt * (st.mode === "att" ? 1.8 : 1);
      if (st.tF > .11) { st.tF = 0; fumee(st, 1); }
    },
    // il recule, fait rugir le moteur, puis fonce
    attaque(o, t) {
      const H = R.H, a1 = R.tFrappe;
      o.racine.x += kf(t, [[0, 0], [a1 - .1, H * .1, "out"], [a1, -H * .2, "in3"], [.92, 0, "elas"]]);
      o.racine.r += kf(t, [[0, 0], [a1 - .1, 6, "out"], [a1, -9, "in3"], [.9, 0, "elas"]]);
      const v = t < a1 ? t / a1 : 0; o.secx += sin(t * 110) * H * .008 * v; o.secy += cos(t * 131) * H * .006 * v;
      if (t > a1 && t < a1 + .2) { const k = 1 - (t - a1) / .2; o.secx += sin(t * 140) * H * .014 * k; }
    },
    frappe(st) { poufsFrappe(st, 1.2); },
    // le moteur s'emballe, il se cabre et explose
    agonie(o, u, T, st, c) {
      const H = R.H, k = u / T;
      o.racine.r += 13 * E.io(k); o.racine.y -= H * .05 * sin(k * PI);
      o.secx += sin(u * 170) * H * .016; o.secy += cos(u * 143) * H * .012;
      o.flash = Math.max(o.flash, .15 + .7 * k * (sin(u * 60) > 0 ? 1 : .4));
      if (c) for (let i = 0; i < 4; i++) if (!c.fait[i] && u > i * T * .22) { c.fait[i] = 1; fumee(st, 1.7, 3); }
    },
    casse(st) { fumee(st, 2.4, 6); },
  });
  if (R) R.coup = (o, u) => { o.racine.r += ressort(u, 0, 7, 22, 6); };
})();

// ---------------------------------------------------------------- ÉPOUVANTARD : pantin de paille qui se dandine (de face)
(function () {
  const R = simple("epouvantards", {
    cyc: 1.9, Tatt: 1.4, tFrappe: .55, ombre: .26, Tmort: .45,
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H, s = sin(p);
      const imp = choc((p % PI) / PI) * a;
      o.racine.r = s * 4.5 * a; o.racine.y = -abs(sin(p)) * H * .03 * a;
      o.racine.sy = 1 - imp * .05 + sin(t * 2.2 + st.g * 6) * .012 * (1 - a); o.racine.sx = 1 + imp * .04;
      // le haut du corps, tout mou, suit avec du retard
      const mou = -sin(p - .7) * H * .04 * a + sin(t * 1.5 + st.g * 8) * H * .018 * (1 - a * .6);
      plier(R, v => mou * v * v + sin(p * 2 - v * 4) * H * .006 * a);
    },
    // il se plie en deux pour cogner
    attaque(o, t) {
      const H = R.H, a0 = .36, a1 = R.tFrappe;
      const pen = kf(t, [[0, 0], [a0, H * .12], [a1, -H * .26, "in3"], [1.3, 0, "elas"]]);
      plier(R, v => pen * v * v);
      o.racine.x += kf(t, [[0, 0], [a0, H * .03], [a1, -H * .08, "in3"], [1.3, 0, "elas"]]);
      const sy = kf(t, [[0, 1], [a0, 1.06], [a1, .86, "in3"], [1.3, 1, "elas"]]);
      o.racine.sy *= sy; o.racine.sx *= 1 / Math.pow(sy, .6);
      if (t > a1 && t < a1 + .2) { const k = 1 - (t - a1) / .2; o.secy += cos(t * 170) * H * .01 * k; }
    },
    frappe(st) { poufsFrappe(st); },
    // il s'affaisse comme un tas de paille
    agonie(o, u, T) {
      const H = R.H, k = u / T;
      o.racine.sy *= 1 - .42 * E.in(k); o.racine.sx *= 1 + .16 * E.in(k);
      plier(R, v => sin(u * 30 + v * 6) * H * .035 * v * (1 - k * .3) + H * .1 * E.in(k) * v * v);
      o.flash = Math.max(o.flash, .1 + .6 * k);
    },
  });
  if (R) R.coup = (o, u) => { const r = ressort(u, 0, R.H * .1, 15, 4.5); plier(R, v => r * v * v); };
})();

// ---------------------------------------------------------------- COMPOSTIN : gros tas qui marche lourdement (de face)
(function () {
  const R = simple("compostins", {
    cyc: 2.1, Tatt: 1.25, tFrappe: .48, ombre: .4, Tmort: .4,
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H, s = sin(p);
      const imp = choc((p % PI) / PI) * a;
      o.racine.r = s * 5 * a; o.racine.y = -abs(sin(p)) * H * .035 * a;
      o.racine.sy = 1 - imp * .09 + sin(t * 2.3 + st.g * 6) * .02 * (1 - a); o.racine.sx = 1 + imp * .08;
      // le ver du dessus gigote
      const ver = sin(t * 8 + st.g * 5) * H * .02 + sin(p - 1) * H * .02 * a;
      plier(R, v => (v > .8 ? ver * (v - .8) / .2 : 0) - s * H * .012 * a * v);
    },
    vie(st, R2, dt, phAvant) {
      if (st.amp > .5 && Math.floor(phAvant * 2) !== Math.floor(st.ph * 2)) pouf(st, st.cx + st.haut * .1, st.bas - st.haut * .03, st.haut * .13, st.haut * .25, -st.haut * .08, .3).a = .5;
    },
    attaque(o, t) { mordre(R, o, t, 1); },
    frappe(st) { poufsFrappe(st); },
    // il s'écroule en tas
    agonie(o, u, T) {
      const k = u / T;
      o.racine.sy *= 1 + .08 * sin(Math.min(1, k * 2.5) * PI) - .45 * E.in(k); o.racine.sx *= 1 + .28 * E.in(k);
      o.flash = Math.max(o.flash, .15 + .6 * k); o.secx += sin(u * 150) * R.H * .012;
    },
  });
  if (R) R.coup = reculCoup(R);
})();

// ---------------------------------------------------------------- CHAMPITOUX : petits pas, et il éternue des spores qui endorment
(function () {
  const BOUCHE = [179, 206];
  const R = simple("champitoux", {
    cyc: 3, Tatt: 1.2, tFrappe: .46, ombre: .3, Tmort: .4,
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H, s = sin(p);
      const imp = choc((p % PI) / PI) * a;
      o.racine.r = s * 3.2 * a; o.racine.y = -abs(sin(p)) * H * .025 * a;
      o.racine.sy = 1 - imp * .06 + sin(t * 2.5 + st.g * 6) * .022 * (1 - a * .5); o.racine.sx = 1 + imp * .05;
      // le chapeau ballotte
      const ch = -sin(p - .8) * H * .028 * a + sin(t * 1.9 + st.g * 7) * H * .008;
      plier(R, v => v > .45 ? ch * (v - .45) / .55 : 0);
    },
    // coup de chapeau
    attaque(o, t) { mordre(R, o, t, 1); const pen = kf(t, [[0, 0], [.3, R.H * .05], [R.tFrappe, -R.H * .1, "in3"], [1.1, 0, "elas"]]); plier(R, v => pen * v * v); },
    frappe(st) { poufsFrappe(st, .9); },
    speciaux: {
      // ATCHOUM : il gonfle en se penchant en arrière, puis tout part d'un coup
      eternue: Object.assign(function (o, t) {
        const H = R.H;
        const sy = kf(t, [[0, 1], [.42, 1.13, "io"], [.5, 1.15], [.56, .84, "in3"], [1.05, 1, "elas"]]);
        o.racine.sy *= sy; o.racine.sx *= 1 / Math.pow(sy, .8);
        const pen = kf(t, [[0, 0], [.42, H * .09, "io"], [.5, H * .1], [.56, -H * .14, "in3"], [1.05, 0, "elas"]]);
        plier(R, v => pen * v * v);
        o.racine.x += kf(t, [[0, 0], [.5, H * .03], [.56, -H * .05, "in3"], [1.05, 0, "elas"]]);
        if (t > .2 && t < .5) o.secx += sin(t * 90) * H * .006 * (t - .2) / .3;
      }, { T: 1.1, tFx: .54, fx(st) {
        const b = R.pt(st, BOUCHE[0], BOUCHE[1]);
        for (let i = 0; i < 3; i++) fx({ at: "champitoux", img: "nuage", x: b[0] - st.haut * .08, y: b[1], vx: -st.haut * (1.1 + i * .5), vy: st.haut * (i - 1) * .22, g: 0, frein: 3.5, rot: rnd(-.4, .4), va: rnd(-1.5, 1.5), s: st.haut * .12, ds: st.haut * .22, vie: 0, max: .5 + i * .08, l: st.l, a: .85 });
      } }),
    },
    agonie(o, u, T) {
      const k = u / T, g = E.out(Math.min(1, k * 1.5));
      o.racine.sy *= 1 + .18 * g - .2 * E.in(k); o.racine.sx *= 1 + .16 * g;
      o.flash = Math.max(o.flash, .2 + .6 * k); o.secx += sin(u * 160) * R.H * .012;
    },
    // un dernier nuage de spores
    casse(st) {
      for (let i = 0; i < 4; i++) fx({ at: "champitoux", img: "nuage", x: st.cx + rnd(-.2, .2) * st.haut, y: st.bas - rnd(.3, .6) * st.haut, vx: rnd(-.5, .5) * st.haut, vy: -rnd(.1, .4) * st.haut, g: 0, frein: 2, rot: rnd(0, 6), va: rnd(-1, 1), s: st.haut * .2, ds: st.haut * .35, vie: -i * .04, max: .8, l: st.l, a: .8 });
    },
  });
  if (!R) return;
  R.coup = reculCoup(R);
  // le nuage part de sa bouche (de) jusqu'à la plante (s)
  R.nuage = (de, s) => {
    const T = .45, x0 = de.x, y0 = de.y - de.haut * .05, x1 = s.x, y1 = s.y - s.cel * .45;
    for (let i = 0; i < 3; i++) fx({ at: "champitoux", img: "nuage", x: x0, y: y0, vx: (x1 - x0) / T, vy: (y1 - y0) / T + (i - 1) * de.haut * .12, g: 0, rot: rnd(-.3, .3), va: rnd(-2, 2), s: de.haut * .16, ds: de.haut * .3, vie: -i * .05, max: T + .22, l: de.l, a: .9 });
  };
  // des mini-champis poussent sur la plante endormie
  const POS = [[0, -.6, .3], [-.3, -.18, .24], [.28, -.24, .26]];
  R.champis = (ctx, B, s) => {
    const fin = s.fin > 0 ? clamp(1 - s.fin / .35, 0, 1) : 1;
    POS.forEach(([dx, dy, h], i) => {
      const u = clamp((s.t - i * .13) / .32, 0, 1); if (u <= 0) return;
      const k = E.back(u) * fin, bal = sin(s.t * 3 + i * 2 + s.g) * .09;
      poser1(ctx, B, "champitoux", "mini", s.x + dx * s.cel, s.y + dy * s.cel, s.cel * h * k, bal, i === 1 ? -1 : 1, 1 + sin(s.t * 5 + i) * .05, 1);
    });
    ctx.globalAlpha = 1;
  };
})();

// ---------------------------------------------------------------- RONCEUR : boule de ronces ; mort, il laisse des ronces sur sa case
(function () {
  const R = simple("ronceurs", {
    cyc: 2.2, Tatt: 1.2, tFrappe: .45, ombre: .34, Tmort: .42,
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H, s = sin(p);
      const imp = choc((p % PI) / PI) * a;
      o.racine.r = s * 5 * a; o.racine.y = -abs(sin(p)) * H * .03 * a;
      const herisse = sin(t * 4.5 + st.g * 6) * .022;
      o.racine.sy = 1 - imp * .07 + herisse; o.racine.sx = 1 + imp * .06 - herisse * .6;
      // les lianes se tortillent
      plier(R, v => sin(p - v * 2.6) * H * .014 * a + sin(t * 3.1 - v * 3.4 + st.g * 5) * H * .008);
    },
    attaque(o, t) { mordre(R, o, t, 1.05); },
    frappe(st) { poufsFrappe(st); },
    // il se recroqueville et sèche
    agonie(o, u, T) {
      const k = u / T;
      o.racine.sx *= 1 - .28 * E.out(k); o.racine.sy *= 1 + .12 * sin(k * PI) - .15 * E.in(k);
      plier(R, v => sin(u * 46 + v * 8) * R.H * .02);
      o.flash = Math.max(o.flash, .12 + .6 * k);
    },
  });
  if (!R) return;
  R.coup = reculCoup(R);
  // les ronces laissées sur la case : elles sortent du sol, restent, puis rentrent
  const DUREE = 14;
  R.racine = (ctx, B, x, y, cel, reste, graine) => {
    const age = Math.max(0, DUREE - reste);
    const k = E.back(clamp(age / .45, 0, 1)) * clamp(reste / .5, 0, 1); if (k <= .02) return;
    const b = sin(tDernier * 2.2 + graine) * .04;
    poser1(ctx, B, "ronceurs", "racine", x + cel * .2, y - cel * .04, cel * .46 * k, -b, -1, 1 + b, 1);
    poser1(ctx, B, "ronceurs", "racine", x - cel * .17, y + cel * .02, cel * .56 * k, b, 1, 1 - b, 1);
    ctx.globalAlpha = 1;
  };
})();

// ---------------------------------------------------------------- TUYAU-SERPENT : il ondule et arrose les plantes de loin
(function () {
  const GUEULE = [128, 98], TAILLE = 1.05;
  const R = simple("tuyaux", {
    cyc: 2.4, Tatt: .95, tFrappe: .42, ombre: .36, Tmort: .45,
    base(o, st, t) {
      const p = st.ph * 2 * PI, a = st.amp, H = R.H;
      o.racine.sy = 1 + sin(2 * p) * .03 * a + sin(t * 2.1 + st.g * 6) * .015; o.racine.sx = 1 / o.racine.sy;
      plier(R, v => sin(p - v * 4.6) * H * .04 * (.3 + .7 * v) * a + sin(t * 2.3 - v * 3 + st.g * 5) * H * .014 * v);
    },
    // la plante visée (il crache de loin)
    cible(st, m, vue) {
      st.dx = st.haut * 1.3;
      if (!vue || !vue.P) return;
      const cel = st.haut / (.98 * TAILLE); let d = 9;
      for (const p of vue.P) if (p.l === m.l) { const e = m.x - (p.c + .5); if (e > -.3 && e < d) d = e; }
      if (d < 9) st.dx = Math.max(st.haut * .4, d * cel);
    },
    // la tête recule puis part en avant comme un fouet : le jet sort
    attaque(o, t) {
      const H = R.H, a1 = R.tFrappe;
      const pen = kf(t, [[0, 0], [a1 - .12, H * .1, "out"], [a1, -H * .12, "in3"], [.9, 0, "elas"]]);
      plier(R, v => pen * v * v);
      const sy = kf(t, [[0, 1], [a1 - .12, 1.07], [a1 + .03, .93, "in3"], [.9, 1, "elas"]]);
      o.racine.sy *= sy; o.racine.sx *= 1 / sy;
    },
    frappe(st) {
      const g = R.pt(st, GUEULE[0], GUEULE[1]), x0 = g[0] - st.haut * .16, y0 = g[1], G = st.haut * 2.4;
      const x1 = st.cx - st.dx, y1 = st.bas - st.haut * .42;
      for (let i = 0; i < 3; i++) {
        const T = .36 + i * .03;
        eclat(st, "tuyaux", "jet", x0, y0, st.haut * (.2 - i * .03), (x1 - x0) / T, (y1 - y0) / T - G * T / 2, { g: G, rot: 0, va: 0, vie: -i * .07, max: T, reb: 0, sol: null, a: .95, eau: true });
      }
    },
    // il se raidit, se tord, et se dégonfle
    agonie(o, u, T) {
      const H = R.H, k = u / T;
      o.racine.sy *= 1 + .2 * sin(Math.min(1, k * 1.6) * PI * .5) - .45 * E.in3(k); o.racine.sx *= 1 - .12 * E.out(k) + .3 * E.in3(k);
      plier(R, v => sin(u * 40 - v * 7) * H * .04 * v);
      o.flash = Math.max(o.flash, .12 + .6 * k);
    },
    casse(st) {
      for (let i = 0; i < 5; i++) eclat(st, "tuyaux", "jet", st.cx + rnd(-.2, .2) * st.haut, st.bas - rnd(.3, .7) * st.haut, st.haut * rnd(.1, .18), rnd(-1, 1) * st.haut, -rnd(.6, 1.5) * st.haut, { max: rnd(.5, .8) });
    },
  });
  if (R) R.coup = reculCoup(R);
})();

window.MonstresAnim = {
  charger, dessiner, coup, mort, special, spore, evJeu, dessinerLigne, centre, vider, menage,
  surEv(cb) { ecoutes.push(cb); },
  // pour le banc d'essai : accès direct
  _: { RIGS, ATLAS, ETATS, FX, CORPS, SOL, DODO, PEND, etat, poser, matrices, dessinerPantin },
};
})();
