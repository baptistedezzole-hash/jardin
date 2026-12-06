// Jardin à deux — les plantes en pantins découpés animés (agent « plantes »).
// Même méthode que essais/animation-decoupee/nain.js : des pièces ChatGPT, des pivots, des poses = fonctions pures du temps.
// Toutes les plantes regardent vers la DROITE.
//
// API (window.PlantesAnim) :
//   charger()                               -> Promise (les atlas de pièces ; img/plantes/<plante>.png, décrits dans plantes-atlas.js)
//   dessiner(ctx, p, cx, bas, haut, t)      -> true si dessinée (false = pièces pas prêtes : garder l'ancien rendu)
//        p = { id, k, pv (0..1), gel, mache }
//   ev(type, id, d)                         -> "pose" (pousse), "attaque", "nectar", "mord" (coup reçu)
//   mort(id, k, c, l, pelle)                -> la plante disparaît : fantôme animé, à dessiner avec dessinerMorts
//   dessinerMorts(ctx, l, t, fx, fbas, cel) -> les fantômes de la ligne l (fx(c) = centre x, fbas(l) = sol)
//   -- POINT D'ACCROCHE DES TIRS (agent projectiles) --
//   surTir(cb)      cb({ id, k, x, y, fort, type }) au moment exact du tir / de l'attaque, x,y = la bouche en pixels du canevas de jeu
//                   (aussi : window évènement "plante-tir", detail = le même objet)
//   bouche(id)      -> { x, y } position courante de la bouche (suit l'animation), ou null
//   boucheCase(k)   -> { dx, dy } bouche au repos en fractions de case : x = px(c + dx), y = py(l) + CEL * dy
//   sprite(k, nom)  -> { img, x, y, w, h } une pièce de l'atlas (ex. nepenthes "bulles", tournesol "pot", rose "poing")
//   portrait(k, taille) -> canvas de la plante au repos (icônes)
(function () {
"use strict";

// ------------------------------------------------------------------ outils d'animation
const E = {
  lin: x => x,
  io: x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2,
  in3: x => x * x * x,
  out3: x => 1 - Math.pow(1 - x, 3),
  back: x => { const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); },
  elas: x => x <= 0 ? 0 : x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - .75) * 2.0944) + 1,
};
// images clés : [[t, v, courbe d'arrivée]…]
function kf(t, c) {
  if (t <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (t <= c[i][0]) { const a = c[i - 1], b = c[i]; return a[1] + (b[1] - a[1]) * (E[b[2] || "io"])((t - a[0]) / (b[0] - a[0])); }
  }
  return c[c.length - 1][1];
}
function ressort(t, t0, amp, freq, amort) { if (t < t0) return 0; const u = t - t0; return amp * Math.exp(-amort * u) * Math.sin(freq * u); }
const sin = Math.sin, PI = Math.PI;
function hasard(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
// un geste court qui revient toutes les `periode` secondes : renvoie le temps écoulé depuis son début (ou 99)
function geste(t, periode, decal) { const u = (t + (decal || 0)) % periode; return u; }

// ------------------------------------------------------------------ les pantins
// Unités : 1 = la hauteur de la plante. x vers la droite, y vers le bas, origine = le pied (centre, au sol).
// Pièce : n (nom), img (pièce de l'atlas), parent, h (hauteur), piv [fx,fy] (pivot, fractions de la pièce),
//         pos [x,y] (où se pose le pivot, dans le repère du parent), rot (rotation de repos), comme (variante d'une autre pièce)
const RIGS = {};
function piece(n, img, parent, h, piv, pos, rot, extra) { return Object.assign({ n, img, parent, h, piv, pos, rot: rot || 0 }, extra || {}); }

// Les pantins sont décrits par l'atlas (plantes-atlas.js, écrit par outils-dev/decouper_plantes.py) :
// chaque pièce est un morceau de l'image ChatGPT de la plante, avec son pivot et son parent.
(function () {
  const D = window.PLANTES_ATLAS || {};
  for (const k in D) {
    const d = D[k]; if (!d || !d.rig) continue;
    const R = RIGS[k] = { pieces: d.rig.map(e => piece(e.n, e.img, e.parent, e.h, e.piv, e.pos, e.rot)), tronc: d.tronc, tete: d.tete, bouche: d.bouche, boucheRepos: d.boucheRepos, costaud: d.costaud };
    R.secteurs = R.pieces.filter(pc => /^t\d+$/.test(pc.n)).map(pc => pc.n);
  }
})();

// ------------------------------------------------------------------ poses propres à chaque plante
// P[nom] = { x, y, r, sx, sy, a } remis à zéro à chaque image. s = l'état :
//   t (temps de vie), ta (depuis l'attaque), fort, tc (depuis le coup reçu), tx (depuis le nectar), mache, tm (depuis le début de la mâche), tp (depuis la fin)
// Les pièces viennent d'une seule image : une pièce posée par-dessus peut grossir ou tourner un peu, jamais rétrécir (sinon on verrait son double dessous).
const POSES = {};
const plus = v => 1 + Math.abs(v);

POSES.dionee = (P, s) => {
  const t = s.t;
  // o = ouverture de la gueule : 1 = grande ouverte (l'image), 0 = fermée
  let o = 0.88 + 0.1 * sin(t * 2.3);
  const u = geste(t, 5.3);                         // claque deux fois des dents, impatiente
  if (u < 0.36) o *= kf(u, [[0, 1], [0.07, 0.12, "in3"], [0.13, 1, "out3"], [0.2, 0.12, "in3"], [0.36, 1, "out3"]]);
  P.tige.r += sin(t * 1.3) * 0.03;
  P.tete.r += sin(t * 1.9 + 1) * 0.035;
  P.feuilleG.r += sin(t * 1.6) * 0.06; P.feuilleD.r -= sin(t * 1.6 + 0.7) * 0.06;
  if (s.ta < 0.6) {
    // prend son élan en arrière, se jette en avant gueule ouverte, puis CLAC
    P.tige.r += kf(s.ta, [[0, -0.06], [0.07, 0.3, "out3"], [0.22, 0.26], [0.6, 0, "io"]]);
    P.tige.sy *= 1 + kf(s.ta, [[0, 0], [0.07, 0.16, "out3"], [0.22, 0.1], [0.6, 0, "io"]]);
    P.tete.r += kf(s.ta, [[0, -0.2], [0.06, -0.1], [0.13, 0.12, "in3"], [0.6, 0, "io"]]);
    if (s.ta < 0.13) o = kf(s.ta, [[0, 1], [0.07, 1], [0.13, 0, "in3"]]);
    else {
      const q = ressort(s.ta, 0.13, 0.22, 30, 9); P.tete.sx *= 1 + q; P.tete.sy *= 1 - q;
      if (!s.mache) o = kf(s.ta, [[0.13, 0], [0.3, 0], [0.6, o, "back"]]);
    }
  }
  if (s.mache && !(s.ta < 0.13)) {
    // mâche : gueule fermée qui mastique, la tête se tortille
    const m = sin(s.tm * 10);
    o = 0.07 + 0.07 * m;
    P.tete.sy *= 1 + 0.05 * m; P.tete.sx *= 1 - 0.04 * m; P.tete.r += sin(s.tm * 5) * 0.06;
    P.tige.r += sin(s.tm * 5) * 0.03;
  } else if (!s.mache && s.tp < 0.7) {             // fini de mâcher : la gueule se rouvre d'un coup (rot)
    o = Math.min(1, kf(s.tp, [[0, 0], [0.12, 1, "out3"]]));
    P.tete.sy *= 1 + ressort(s.tp, 0, 0.12, 22, 7);
    P.tete.r -= kf(s.tp, [[0, 0], [0.1, 0.14, "out3"], [0.7, 0, "elas"]]);
  }
  o = Math.max(0, Math.min(1, o));
  P.haut.r += (1 - o) * 0.4; P.bas.r -= (1 - o) * 0.12;
};

POSES.sarracenie = (P, s) => {
  const t = s.t;
  P.tete.r += sin(t * 1.1 + 0.5) * 0.04;          // surveille la ligne
  P.tube.sx *= 1 + 0.025 * sin(t * 2.1 + 1);      // se gonfle doucement
  P.trompe.sx *= plus(0.04 * sin(t * 2.1)); P.trompe.sy *= plus(0.04 * sin(t * 2.1));
  const u = geste(t, 4.7);
  if (u < 0.5) P.tete.r -= kf(u, [[0, 0], [0.12, 0.1, "out3"], [0.5, 0, "elas"]]);   // petit coup de menton
  if (s.ta < 0.5) {
    // crache : la tête part en avant, la trompe se dilate, puis recul élastique ; le tube encaisse
    P.tete.x += kf(s.ta, [[0, 0.05], [0.05, 0.08, "out3"], [0.14, -0.04, "io"], [0.5, 0, "elas"]]);
    P.tete.r += kf(s.ta, [[0, 0.06], [0.06, 0.1, "out3"], [0.16, -0.12, "io"], [0.5, 0, "elas"]]);
    const g = kf(s.ta, [[0, 0.1], [0.05, 0.42, "out3"], [0.16, 0.05], [0.5, 0, "elas"]]);
    P.trompe.sx *= plus(g * 0.7); P.trompe.sy *= plus(g);
    P.tube.r += kf(s.ta, [[0, 0.04], [0.1, -0.1, "out3"], [0.5, 0, "elas"]]);
    P.tube.sy *= 1 + kf(s.ta, [[0, -0.08], [0.1, 0.07], [0.5, 0, "elas"]]);
  }
};

POSES.chardon = (P, s) => {
  const t = s.t;
  P.crete.r += sin(t * 2.6) * 0.05 + sin(t * 1.1) * 0.03;
  P.crete.sy *= 1 + 0.03 * sin(t * 2.1 + 2);
  const u = geste(t, 4.1);                         // grogne : se hérisse en tremblant
  if (u < 0.5) { const g = sin(u * PI / 0.5); P.boule.r += sin(u * 40) * 0.025 * g; P.boule.sx *= 1 + 0.06 * g; P.boule.sy *= 1 + 0.06 * g; P.crete.sy *= 1 + 0.1 * g; }
  if (s.ta < 0.45) {
    // se gonfle et crache ses épines : coup de tête, la crête fouette
    P.boule.x += kf(s.ta, [[0, 0.04], [0.05, 0.08, "out3"], [0.15, -0.04], [0.45, 0, "elas"]]);
    const g = kf(s.ta, [[0, 0.22], [0.12, -0.06], [0.45, 0, "elas"]]);
    P.boule.sx *= 1 + g; P.boule.sy *= 1 + g * 0.6;
    P.crete.r += kf(s.ta, [[0, 0.3], [0.12, -0.3, "out3"], [0.45, 0, "elas"]]);
    P.tige.r += kf(s.ta, [[0, 0.08], [0.1, -0.12, "out3"], [0.45, 0, "elas"]]);
  }
};

POSES.nepenthes = (P, s) => {
  const t = s.t;
  P.corps.r += sin(t * 1.5) * 0.035;               // se dandine
  P.couvercle.r += sin(t * 2.2) * 0.04;
  // les bulles dansent au-dessus du suc
  P.bulles.y += sin(t * 3.1) * 0.012; P.bulles.x += sin(t * 2.3) * 0.006;
  P.bulles.sx *= 1 + 0.08 * sin(t * 4.3); P.bulles.sy *= 1 - 0.08 * sin(t * 4.3);
  const u = geste(t, 3.7);                         // une bulle remonte : le couvercle saute
  if (u < 0.6) { P.couvercle.r -= kf(u, [[0, 0], [0.12, 0.3, "out3"], [0.6, 0, "elas"]]); P.corps.sy *= 1 + ressort(u, 0, 0.05, 24, 8); }
  if (s.ta < 0.9) {
    // se tasse puis s'étire d'un coup : le couvercle bascule, les bulles jaillissent
    P.corps.sy *= 1 + kf(s.ta, [[0, -0.16], [0.07, 0.2, "out3"], [0.5, 0, "elas"]]);
    P.corps.sx *= 1 - kf(s.ta, [[0, -0.14], [0.07, 0.12, "out3"], [0.5, 0, "elas"]]);
    P.couvercle.r -= kf(s.ta, [[0, 0.2], [0.07, 0.75, "out3"], [0.22, 0.7], [0.55, 0, "elas"]]);
    if (s.ta < 0.3) { const q = s.ta / 0.3; P.bulles.a = 1 - q; P.bulles.y -= q * 0.4; P.bulles.x += q * 0.25; P.bulles.sx = P.bulles.sy = 1 + q * 1.2; }
    else { const q = Math.min(1, (s.ta - 0.3) / 0.5); P.bulles.a = q; P.bulles.sx = P.bulles.sy = kf(q, [[0, 0.2], [1, 1, "back"]]); }
  }
};

POSES.drosera = (P, s, R) => {
  const t = s.t;
  P.tige.r += sin(t * 1.4) * 0.03;
  const g0 = 1 + 0.02 * sin(t * 2.4); P.tete.sx *= g0; P.tete.sy *= g0;
  const f = s.ta < 0.5 ? kf(s.ta, [[0, 0.5], [0.07, 1, "out3"], [0.5, 0, "elas"]]) : 0;   // coup de fouet vers la droite
  if (f) { P.centre.x += 0.04 * f; P.tete.sx *= 1 + 0.08 * f; P.tete.sy *= 1 - 0.04 * f; }
  const n = R.secteurs.length;
  for (let i = 0; i < n; i++) {
    const q = P["t" + i], r0 = R.parNom["t" + i].rot;
    // une vague fait le tour de la couronne : les tentacules s'étirent et se rétractent
    q.sy *= 1 + 0.07 * sin(t * 2.6 - i * 2 * PI / n * 2) + 0.03 * sin(t * 4.1 + i * 1.9);
    q.r += sin(t * 1.7 + i * 2 * PI / n) * 0.035;
    if (f) { const d = Math.cos(r0 - PI / 2); q.sy *= 1 + (0.08 + 0.2 * Math.max(0, d)) * f; q.r += Math.sin(PI / 2 - r0) * 0.04 * f; }
  }
};

POSES.tournesol = (P, s) => {
  const t = s.t;
  P.fleur.r += sin(t * 1.2) * 0.05;                // la fleur suit le soleil
  P.pot.sx *= plus(0.03 * sin(t * 2.1)); P.pot.sy *= plus(0.03 * sin(t * 2.1));
  const u = geste(t, 3.1);                         // petit sautillement joyeux
  if (u < 0.6) { P.r.y -= kf(u, [[0, 0], [0.16, 0.05, "out3"], [0.32, 0, "in3"]]); P.r.sy *= 1 + ressort(u, 0.32, -0.08, 26, 9); P.fleur.r += ressort(u, 0.32, 0.08, 20, 7); }
  if (s.tx < 0.9) {
    // produit son nectar : saute, la fleur s'ébroue, le pot gonfle
    const x = s.tx;
    P.r.y -= kf(x, [[0, 0], [0.14, 0.1, "out3"], [0.3, 0, "in3"]]);
    P.r.sy *= 1 + kf(x, [[0, -0.14], [0.1, 0.14, "out3"], [0.3, -0.1], [0.6, 0, "elas"]]);
    P.r.sx *= 1 - kf(x, [[0, -0.1], [0.1, 0.08, "out3"], [0.3, -0.08], [0.6, 0, "elas"]]);
    P.fleur.r += ressort(x, 0, 0.22, 18, 5);
    const g = plus(ressort(x, 0, 0.14, 16, 6)); P.fleur.sx *= g; P.fleur.sy *= g;
    const l = kf(x, [[0, 0], [0.12, 0.45, "out3"], [0.3, 0.1], [0.45, 0.25, "out3"], [0.9, 0, "io"]]);
    P.pot.sx *= 1 + l; P.pot.sy *= 1 + l;
  }
};

POSES.souci = (P, s) => {
  const t = s.t;
  P.corolle.r += sin(t * 0.8) * 0.035;             // les pétales tournent doucement
  const g0 = 1 + 0.02 * sin(t * 2.1 + 0.7); P.corolle.sx *= g0; P.corolle.sy *= g0;
  P.visage.r += sin(t * 1.6) * 0.04;               // dodeline de la tête
  P.corps.r += sin(t * 1.6 + 0.8) * 0.02;
  const u = geste(t, 3.9);                         // petit salut d'infirmière
  if (u < 0.7) { P.corolle.y += kf(u, [[0, 0], [0.15, 0.02, "out3"], [0.7, 0, "elas"]]); P.visage.r += kf(u, [[0, 0], [0.15, 0.08, "out3"], [0.7, 0, "elas"]]); }
  if (s.ta < 0.8) {
    // soigne : petit saut, la corolle gonfle et frémit
    const x = s.ta, g = plus(ressort(x, 0, 0.16, 20, 6));
    P.corolle.sx *= g; P.corolle.sy *= g; P.corolle.r += ressort(x, 0, 0.12, 12, 5);
    P.visage.sx *= plus(ressort(x, 0, 0.08, 20, 6)); P.visage.sy *= plus(ressort(x, 0, 0.08, 20, 6));
    P.r.y -= kf(x, [[0, 0], [0.12, 0.07, "out3"], [0.26, 0, "in3"]]);
    P.r.sy *= 1 + ressort(x, 0.26, -0.08, 24, 8);
  }
};

POSES.lavande = (P, s) => {
  const t = s.t;
  P.corps.r += sin(t * 0.7) * 0.03;                // somnole
  const u = geste(t, 6.3);                         // pique du nez… et se réveille en sursaut
  if (u < 1.6) P.corps.r += kf(u, [[0, 0], [1.1, 0.12, "in3"], [1.25, -0.04, "out3"], [1.6, 0, "elas"]]);
  for (let i = 0; i < 3; i++) { const q = P["e" + i]; q.r += sin(t * 1.6 - i * 0.9) * 0.045; q.sy *= 1 + 0.025 * sin(t * 2.2 + i); }   // vague dans les épis
  // le parfum flotte autour d'elle : les volutes montent, descendent, scintillent
  const a = sin(t * 1.3), b = sin(t * 1.3 + 2.1);
  P.brumeG.y += a * 0.025; P.brumeG.a = 0.6 + 0.4 * a; P.brumeG.sx = P.brumeG.sy = 1 + 0.06 * b;
  P.brumeD.y += b * 0.025; P.brumeD.a = 0.6 + 0.4 * b; P.brumeD.sx = P.brumeD.sy = 1 + 0.06 * a;
  if (s.ta < 0.7) {
    // souffle son parfum : les épis s'écartent, les volutes s'élargissent
    const g = ressort(s.ta, 0, 0.16, 16, 5);
    P.e0.r -= Math.abs(g); P.e2.r += Math.abs(g); P.e1.sy *= 1 + g * 0.5;
    const q = kf(s.ta, [[0, 0], [0.12, 0.3, "out3"], [0.7, 0, "io"]]);
    P.brumeG.sx += q; P.brumeG.sy += q; P.brumeD.sx += q; P.brumeD.sy += q; P.brumeG.a = P.brumeD.a = 1;
  }
};

POSES.rose = (P, s) => {
  const t = s.t;
  // sautille comme une boxeuse, garde haute
  const bob = Math.abs(sin(t * 4.6));
  P.r.y -= 0.02 * bob; P.r.sy *= 1 + 0.02 * (1 - bob);
  P.tige.r += sin(t * 2.3) * 0.03;
  P.tete.r += sin(t * 2.3 - 0.8) * 0.04;
  P.garde.r += sin(t * 4.6) * 0.06;
  P.poing.r += sin(t * 4.6 + 1) * 0.05;
  const u = geste(t, 2.9);                         // feinte : deux petits directs
  if (u < 0.55) { const d = kf(u, [[0, 0], [0.07, 0.3, "out3"], [0.2, 0, "io"], [0.3, 0.22, "out3"], [0.55, 0, "io"]]); P.poing.sx *= 1 + d; P.poing.r -= d * 0.25; }
  const tk = Math.min(s.tc, s.ta);
  if (tk < 0.55) {   // mordue : elle encaisse puis rend un direct (le bras s'allonge)
    const d = kf(tk, [[0, 0], [0.1, -0.02], [0.17, 0.85, "out3"], [0.3, 0.75], [0.55, 0, "io"]]);
    P.poing.sx *= 1 + Math.max(0, d); P.poing.sy *= 1 + Math.max(0, d) * 0.25; P.poing.r -= Math.max(0, d) * 0.12;
    P.tige.r += kf(tk, [[0.1, 0], [0.17, 0.16, "out3"], [0.55, 0, "io"]]);
    P.tete.r += kf(tk, [[0.1, 0], [0.17, 0.12, "out3"], [0.55, 0, "elas"]]);
  }
};

// ------------------------------------------------------------------ moteur
const ATLAS = {};   // k -> { img, blanc, bleu, p: { nom: [x,y,w,h] }, pret }
function teinte(im, coul) {
  const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
  const x = c.getContext("2d"); x.drawImage(im, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = coul; x.fillRect(0, 0, c.width, c.height);
  return c;
}
let chargement = null;
function charger(racine) {
  if (chargement) return chargement;
  const D = window.PLANTES_ATLAS || {};
  chargement = Promise.all(Object.keys(RIGS).map(k => new Promise(ok => {
    const d = D[k]; if (!d) { ok(); return; }
    const im = new Image();
    im.onload = () => { ATLAS[k] = { img: im, blanc: teinte(im, "#ffffff"), bleu: teinte(im, "#8fd3ff"), p: d.p, pret: true }; preparer(k); ok(); };
    im.onerror = () => { console.warn("atlas de plante manquant", d.img); ok(); };
    im.src = (racine || "") + d.img;
  })));
  return chargement;
}
function preparer(k) {
  const R = RIGS[k], at = ATLAS[k];
  R.P = {}; R.M = {};
  R.P.r = { x: 0, y: 0, r: 0, sx: 1, sy: 1, a: 1, img: null }; R.M.r = [1, 0, 0, 1, 0, 0];
  for (const pc of R.pieces) {
    R.P[pc.n] = { x: 0, y: 0, r: 0, sx: 1, sy: 1, a: 1, img: null };
    R.M[pc.n] = [1, 0, 0, 1, 0, 0];
    const q = pc.img && at.p[pc.img];
    if (!q) { if (pc.img) console.warn("pièce absente de l'atlas", k, pc.img); pc.w = 0; continue; }
    pc.w = pc.h * q[2] / q[3];
  }
  // ordre de calcul : un parent avant ses enfants (l'ordre de dessin, lui, reste celui de la liste)
  R.ordre = []; const fait = { r: true };
  for (let tour = 0; tour < 8 && R.ordre.length < R.pieces.length; tour++)
    for (const pc of R.pieces) if (!fait[pc.n] && fait[pc.parent || "r"]) { fait[pc.n] = true; R.ordre.push(pc); }
}
function local(m, x, y, r, sx, sy) { const c = Math.cos(r), s = Math.sin(r); m[0] = c * sx; m[1] = s * sx; m[2] = -s * sy; m[3] = c * sy; m[4] = x; m[5] = y; }
function mul(o, m, n) {
  const a = m[0] * n[0] + m[2] * n[1], b = m[1] * n[0] + m[3] * n[1], c = m[0] * n[2] + m[2] * n[3], d = m[1] * n[2] + m[3] * n[3];
  const e = m[0] * n[4] + m[2] * n[5] + m[4], f = m[1] * n[4] + m[3] * n[5] + m[5];
  o[0] = a; o[1] = b; o[2] = c; o[3] = d; o[4] = e; o[5] = f;
}
const TMP = [1, 0, 0, 1, 0, 0];

// gestes communs à toutes : pousse, respiration, balancement, coup reçu, fatigue
function commun(R, P, s) {
  const r = P.r, tr = P[R.tronc], te = R.tete && P[R.tete];
  // respiration
  const resp = sin(s.t * 2.1);
  r.sy *= 1 + 0.018 * resp; r.sx *= 1 - 0.012 * resp;
  // balancement : le tronc penche, la tête suit en retard
  const bal = sin(s.t * 1.7) * 0.035 + sin(s.t * 0.9 + 1.3) * 0.02;
  tr.r += bal;
  if (te && te !== tr) te.r += sin(s.t * 1.7 - 0.9) * 0.03;
  // pousse : jaillit du sol, s'écrase, rebondit
  if (s.tn < 0.75) {
    r.sx *= kf(s.tn, [[0, 0.15], [0.13, 1.28, "out3"], [0.27, 0.88], [0.41, 1.06], [0.58, 1]]);
    r.sy *= kf(s.tn, [[0, 0], [0.13, 0.62, "out3"], [0.27, 1.1], [0.41, 0.95], [0.58, 1]]);
    tr.r += ressort(s.tn, 0.12, 0.2, 21, 6);
    if (te && te !== tr) te.r += ressort(s.tn, 0.18, -0.22, 19, 5.5);
  }
  // coup reçu : recule (vers la gauche), tremble, s'écrase
  if (s.tc < 0.45) {
    const f = R.costaud ? 0.45 : 1;
    r.x += sin(s.tc * 75) * 0.022 * Math.exp(-s.tc * 9) * f;
    tr.r += kf(s.tc, [[0, 0], [0.06, -0.2, "out3"], [0.45, 0, "elas"]]) * f;
    r.sx *= 1 + kf(s.tc, [[0, 0], [0.05, 0.1, "out3"], [0.3, 0]]) * f;
    r.sy *= 1 - kf(s.tc, [[0, 0], [0.05, 0.1, "out3"], [0.3, 0]]) * f;
  }
  // fatigue : plus elle est mangée, plus elle s'affaisse
  const mou = 1 - (s.pv == null ? 1 : s.pv);
  if (mou > 0.02) { r.sy *= 1 - 0.07 * mou; tr.r += 0.1 * mou; if (te && te !== tr) te.r += 0.12 * mou; }
}

// calcule toutes les matrices (en unités de plante) pour l'état s
function poser(k, s) {
  const R = RIGS[k], P = R.P, M = R.M;
  for (const n in P) { const q = P[n]; q.x = 0; q.y = 0; q.r = 0; q.sx = 1; q.sy = 1; q.a = 1; q.img = null; }
  commun(R, P, s);
  POSES[k](P, s, R);
  local(M.r, P.r.x, P.r.y, P.r.r, P.r.sx, P.r.sy);
  for (const pc of R.ordre) {
    const q = pc.comme ? P[pc.comme] : P[pc.n];
    local(TMP, pc.pos[0] + q.x, pc.pos[1] + q.y, pc.rot + q.r, q.sx, q.sy);
    mul(M[pc.n], M[pc.parent || "r"], TMP);
  }
  return R;
}
function visible(R, pc) {
  if (pc.comme) return R.P[pc.comme].img === pc.n ? R.P[pc.comme].a : 0;
  const q = R.P[pc.n];
  return q.img ? 0 : q.a * (pc.cache ? 0 : 1);
}
// o : { flash, bleu, alpha, mort (temps depuis la mort), pelle }
function rendre(ctx, k, s, cx, bas, haut, o) {
  const at = ATLAS[k]; if (!at || !at.pret) return false;
  const R = poser(k, s);
  o = o || {};
  const A = o.alpha == null ? 1 : o.alpha;
  ctx.save();
  ctx.translate(cx, bas); ctx.scale(haut, haut);
  let i = 0;
  for (const pc of R.pieces) {
    i++;
    let al = visible(R, pc) * A; if (al <= 0.003 || !pc.w) continue;
    const m = R.M[pc.n], q = at.p[pc.img];
    ctx.save();
    if (o.mort != null && !o.pelle && pc.n !== "base") {
      // les morceaux s'envolent (déterministe par pièce), tournent, retombent
      const u = Math.max(0, o.mort - 0.1), h1 = hasard(i * 3.1 + s.graine), h2 = hasard(i * 7.7 + s.graine);
      ctx.translate((h1 - 0.35) * 1.1 * u, (-0.9 - h2 * 0.9) * u + 2.6 * u * u);
      ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
      ctx.rotate((h1 - 0.5) * 14 * u);
      al *= Math.max(0, 1 - u / 0.6);
    } else { ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]); if (o.mort != null && !o.pelle) al *= Math.max(0, 1 - o.mort / 0.7); }
    const x = -pc.piv[0] * pc.w, y = -pc.piv[1] * pc.h;
    ctx.globalAlpha = al;
    ctx.drawImage(at.img, q[0], q[1], q[2], q[3], x, y, pc.w, pc.h);
    if (o.flash > 0) { ctx.globalAlpha = al * Math.min(1, o.flash) * 0.8; ctx.drawImage(at.blanc, q[0], q[1], q[2], q[3], x, y, pc.w, pc.h); }
    if (o.bleu > 0) { ctx.globalAlpha = al * o.bleu; ctx.drawImage(at.bleu, q[0], q[1], q[2], q[3], x, y, pc.w, pc.h); }
    ctx.restore();
  }
  ctx.restore();
  return true;
}
// position de la bouche (unités de plante) après poser()
function boucheDe(R) {
  const b = R.bouche, m = R.M[b[0]], pc = R.parNom[b[0]];
  const x = (b[1] - pc.piv[0]) * pc.w, y = (b[2] - pc.piv[1]) * pc.h;
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

// ------------------------------------------------------------------ états par plante
const ETATS = new Map();
const MORTS = [];
const ECOUTEURS = [];
let T = 0;
const LOIN = -1e6;
function etat(id, k) {
  let st = ETATS.get(id);
  if (!st) {
    st = { k, ph: hasard(typeof id === "number" ? id : ETATS.size + 1) * 20, tNe: LOIN, tAtt: LOIN, tCoup: LOIN, tNec: LOIN, tMache: LOIN, tPret: LOIN, fort: false,
      mache: false, gelA: null, dec: 0, cx: null, bas: 0, haut: 0, bx: null, by: null, vu: 0, pv: 1 };
    ETATS.set(id, st);
  }
  if (k) st.k = k;
  return st;
}
const S_ = { t: 0, ta: 0, tc: 0, tx: 0, tn: 0, tm: 0, tp: 0, fort: false, mache: false, pv: 1, graine: 0 };
function etatAnim(st, tl) {
  S_.t = tl + st.ph; S_.ta = tl - st.tAtt; S_.tc = tl - st.tCoup; S_.tx = tl - st.tNec; S_.tn = tl - st.tNe; S_.tm = tl - st.tMache; S_.tp = tl - st.tPret;
  S_.fort = st.fort; S_.mache = st.mache; S_.pv = st.pv; S_.graine = st.ph;
  return S_;
}
function tempsLocal(st, t) { return (st.gelA != null ? st.gelA : t) - st.dec; }

function dessiner(ctx, p, cx, bas, haut, t) {
  const at = ATLAS[p.k]; if (!at || !at.pret || !RIGS[p.k]) return false;
  T = t;
  const st = etat(p.id, p.k);
  // gel : le temps de la plante s'arrête
  if (p.gel) { if (st.gelA == null) st.gelA = t; } else if (st.gelA != null) { st.dec += t - st.gelA; st.gelA = null; }
  const tl = tempsLocal(st, t);
  if (!!p.mache !== st.mache) { st.mache = !!p.mache; if (st.mache) st.tMache = tl; else st.tPret = tl; }
  st.pv = p.pv == null ? 1 : p.pv;
  const s = etatAnim(st, tl);
  const flash = s.tc < 0.16 ? 1 - s.tc / 0.16 : 0;
  rendre(ctx, p.k, s, cx, bas, haut, { flash, bleu: p.gel ? 0.55 : 0 });
  const b = boucheDe(RIGS[p.k]);
  st.c = p.c; st.l = p.l; st.cx = cx; st.bas = bas; st.haut = haut; st.vu = t; st.bx = cx + b[0] * haut; st.by = bas + b[1] * haut;
  return true;
}

function ev(type, id, d) {
  const st = etat(id, d && d.k);
  const tl = tempsLocal(st, T);
  if (type === "pose") st.tNe = tl;
  else if (type === "mord") st.tCoup = tl;
  else if (type === "nectar") { st.tNec = tl; signaler(id, st, "nectar", false); }
  else if (type === "attaque") { st.tAtt = tl; st.fort = !!(d && d.fort); signaler(id, st, "attaque", st.fort); }
}
function signaler(id, st, type, fort) {
  if (st.cx == null || !RIGS[st.k]) return;
  // bouche au repos (le tir part au tout début du geste)
  const R = RIGS[st.k], b = R.boucheRepos || [0.3, -0.5];
  const o = { id, k: st.k, x: st.cx + b[0] * st.haut, y: st.bas + b[1] * st.haut, fort, type };
  for (const f of ECOUTEURS) { try { f(o); } catch (e) { console.warn(e); } }
  try { window.dispatchEvent(new CustomEvent("plante-tir", { detail: o })); } catch (e) {}
}
function mort(id, k, c, l, pelle) {
  if (id == null) for (const [i, s] of ETATS) if (s.c === c && s.l === l) { id = i; break; }
  const st = ETATS.get(id);
  if (!k && st) k = st.k;
  MORTS.push({ k, c, l, t0: T, pelle: !!pelle, ph: st ? st.ph : hasard(c * 9 + l) * 20, tl: st ? tempsLocal(st, T) : 0 });
  ETATS.delete(id);
}
// branchement unique côté jeu : reçoit tous les événements de la partie
function evJeu(e) {
  switch (e.ty) {
    case "attaque": ev("attaque", e.p, { fort: e.fort }); break;
    case "nectar": ev("nectar", e.p); break;
    case "pose": ev("pose", e.p); break;
    case "mord": ev("mord", e.p); break;
    case "gel": ev("mord", e.p); break;
    case "pelle": mort(null, e.k, e.c, e.l, true); break;
    case "mangee": mort(e.p, e.k, e.c, e.l, false); break;
  }
}
function dessinerMorts(ctx, l, t, fx, fbas, cel) {
  for (let i = MORTS.length - 1; i >= 0; i--) {
    const m = MORTS[i], u = t - m.t0;
    if (u > (m.pelle ? 0.28 : 0.75) || u < 0) { MORTS.splice(i, 1); continue; }
    if (m.l !== l || !ATLAS[m.k]) continue;
    S_.t = m.tl + m.ph; S_.ta = S_.tx = S_.tn = S_.tm = S_.tp = 1e6; S_.tc = m.pelle ? 1e6 : u; S_.fort = false; S_.mache = false; S_.pv = m.pelle ? 1 : 0.2; S_.graine = m.ph;
    const haut = cel * (m.k === "tournesol" ? 1.02 : 0.95);
    if (m.pelle) {
      // arrachée à la pelle : s'étire puis file dans le sol
      const sx = kf(u, [[0, 1], [0.08, 0.8, "out3"], [0.28, 0.1, "in3"]]), sy = kf(u, [[0, 1], [0.08, 1.2, "out3"], [0.28, 0, "in3"]]);
      ctx.save(); ctx.translate(fx(m.c), fbas(m.l)); ctx.scale(sx, sy);
      rendre(ctx, m.k, S_, 0, 0, haut, { alpha: 1 - u / 0.3, pelle: true });
      ctx.restore();
    } else rendre(ctx, m.k, S_, fx(m.c), fbas(m.l), haut, { flash: u < 0.1 ? 1 : 0, mort: u });
  }
}
function bouche(id) { const st = ETATS.get(id); return st && st.bx != null ? { x: st.bx, y: st.by } : null; }
function boucheCase(k) { const R = RIGS[k]; if (!R) return { dx: 0.8, dy: 0.42 }; const b = R.boucheRepos, h = k === "tournesol" ? 1.02 : 0.95; return { dx: 0.5 + b[0] * h, dy: 0.93 + b[1] * h }; }
function sprite(k, nom) { const at = ATLAS[k]; if (!at || !at.p[nom]) return null; const q = at.p[nom]; return { img: at.img, x: q[0], y: q[1], w: q[2], h: q[3] }; }
function portrait(k, taille, t) {
  const c = document.createElement("canvas"); c.width = c.height = taille;
  if (!ATLAS[k]) return c;
  S_.t = t == null ? 0.6 : t; S_.ta = S_.tc = S_.tx = S_.tn = S_.tm = S_.tp = 1e6; S_.fort = false; S_.mache = false; S_.pv = 1; S_.graine = 0;
  const R = RIGS[k];
  rendre(c.getContext("2d"), k, S_, taille * (0.5 - (R.centre || 0)), taille * 0.97, taille * 0.94 / (R.portraitH || 1), {});
  return c;
}
// image d'essai : n'importe quelle animation à un instant donné (bancs de capture)
function image(ctx, k, anim, t, cx, bas, haut) {
  S_.t = 3.3 + (anim === "repos" ? t : 0.3); S_.ta = S_.tc = S_.tx = S_.tn = S_.tm = S_.tp = 1e6; S_.fort = false; S_.mache = false; S_.pv = 1; S_.graine = 1.7;
  let o = {};
  if (anim === "attaque") { if (k === "tournesol") S_.tx = t; else { S_.ta = t; S_.fort = k === "dionee"; if (k === "dionee") { S_.mache = true; S_.tm = t; } } }
  if (anim === "mache") { S_.mache = t < 1; S_.tm = 2 + t; S_.t += t; if (t >= 1) S_.tp = t - 1; }
  if (anim === "coup") { S_.tc = t; o.flash = t < 0.16 ? 1 - t / 0.16 : 0; S_.pv = 0.6; }
  if (anim === "pousse") S_.tn = t;
  if (anim === "mort") { S_.tc = t; o.mort = t; o.flash = t < 0.1 ? 1 : 0; S_.pv = 0.2; }
  if (anim === "gel") o.bleu = 0.55;
  return rendre(ctx, k, S_, cx, bas, haut, o);
}

for (const k in RIGS) { const R = RIGS[k]; R.parNom = {}; R.pieces.forEach(pc => { R.parNom[pc.n] = pc; }); }
window.PlantesAnim = { charger, dessiner, ev, evJeu, mort, dessinerMorts, surTir: f => { ECOUTEURS.push(f); }, bouche, boucheCase, sprite, portrait, image,
  oublier: () => { ETATS.clear(); MORTS.length = 0; }, RIGS, pret: k => !!(ATLAS[k] && ATLAS[k].pret) };
})();
