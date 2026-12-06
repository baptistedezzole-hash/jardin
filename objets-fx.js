// Jardin à deux — animations des objets utilisés (brouette, essaim, arrosoir, pluie de nectar, cœur de chêne).
// Branché par-dessus VFX (aucun crochet dans jeu.js) : VFX.ev démarre l'effet, VFX.sol dessine les traces au sol,
// VFX.dessiner dessine l'effet par-dessus le jardin. L'effet part de l'événement de jeu ("outil" / "recompense"),
// rejoué chez l'hôte ET chez l'invité ; l'aléatoire est semé par l'id de l'événement : même spectacle des deux côtés.
// Les dégâts et le recul restent dans la simulation (instantanés) : ici, rien que du visuel.
// Aussi : window.ICO = petites icônes dessinées (SVG) qui remplacent les emoji du téléphone dans l'interface.
const T_ = "#3a2410";
window.ICO = {
  pelle: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M16 16L26 6" stroke="${T_}" stroke-width="6" stroke-linecap="round"/><path d="M16 16L26 6" stroke="#c98a4b" stroke-width="3" stroke-linecap="round"/><path d="M23.5 3.5l5 5" stroke="${T_}" stroke-width="5" stroke-linecap="round"/><path d="M23.5 3.5l5 5" stroke="#e0a560" stroke-width="2.4" stroke-linecap="round"/><path d="M14 12l6 6-7 8c-3 3-7 3-9 2-1-2-1-6 2-9z" fill="#c3ccd6" stroke="${T_}" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 19.5l-2.5 3.5" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".75"/></svg>`,
  monter: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M16 3L28 16h-7v12H11V16H4z" fill="#6fd14a" stroke="#2c4a12" stroke-width="2.4" stroke-linejoin="round"/><path d="M15 8l-6 6.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".65"/></svg>`,
  cadenas: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M10 15v-4a6 6 0 0 1 12 0v4" fill="none" stroke="${T_}" stroke-width="5.5"/><path d="M10 15v-4a6 6 0 0 1 12 0v4" fill="none" stroke="#c3ccd6" stroke-width="2.4"/><rect x="6" y="14" width="20" height="15" rx="4" fill="#ffc928" stroke="${T_}" stroke-width="2.2"/><circle cx="16" cy="20.3" r="2.4" fill="${T_}"/><path d="M16 21v4" stroke="${T_}" stroke-width="2.3" stroke-linecap="round"/><path d="M9 17.5h3" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".7"/></svg>`,
  pousse: `<svg viewBox="0 0 32 32" width="1em" height="1em" aria-hidden="true"><path d="M16 29V15" stroke="#2c4a12" stroke-width="5" stroke-linecap="round"/><path d="M16 29V15" stroke="#6fd14a" stroke-width="2.4" stroke-linecap="round"/><path d="M16 16C15 9 10 6 4 7c0 6 5 10 12 9z" fill="#7ee05a" stroke="#2c4a12" stroke-width="2" stroke-linejoin="round"/><path d="M16 14c1-6 6-9 12-8 0 6-5 9-12 8z" fill="#5cc23c" stroke="#2c4a12" stroke-width="2" stroke-linejoin="round"/></svg>`,
  nectar: `<img class="ico-txt" src="img/ui/nectar.png" alt="nectar">`,
  coeur: `<img class="ico-txt" src="img/ui/coeur.png" alt="cœur">`,
};
(function () {
"use strict";
if (!window.VFX) return;

const IMG = {};
[["brouette", "img/o-brouette.png"], ["essaim", "img/o-essaim.png"], ["arrosoir", "img/o-arrosoir.png"],
 ["coeur", "img/ui/coeur.png"], ["nectar", "img/ui/nectar.png"]].forEach(([n, src]) => {
  const im = new Image(); im.onload = () => { IMG[n] = im; }; im.src = src;
});

const FX = [];         // effets en cours
const TRACES = [];     // traces de roues au sol
let tFx = 0;

function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function son(n) { try { if (window.Sons) Sons.jouer(n); } catch (e) {} }
function vfx(f) { try { f(); } catch (e) {} }
function ease(k) { return k < 0 ? 0 : k > 1 ? 1 : 1 - Math.pow(1 - k, 3); }
function pop(k) { if (k <= 0) return 0; if (k >= 1) return 1; return 1 + Math.sin(k * Math.PI * 2.2) * (1 - k) * 0.35 - (1 - k) * (1 - k) * 0.6; }
function bez(a, b, c, k) { const u = 1 - k; return u * u * a + 2 * u * k * b + k * k * c; }

function monstresSnap() {
  if (S) return S.monstres.map(m => ({ id: m.id, x: m.x, l: m.l, boss: !!(MONSTRES[m.k] && MONSTRES[m.k].boss) }));
  return (V.M || []).map(m => ({ id: m[0], x: m[2] / 100, l: m[3], boss: !!(MONSTRES[m[1]] && MONSTRES[m[1]].boss) }));
}
function plantesSnap() {
  if (S) return S.plantes.map(p => ({ id: p.id, c: p.c, l: p.l }));
  return (V.P || []).map(p => ({ id: p[0], c: p[2], l: p[3] }));
}
// cible d'un élément du HUD, dans le repère du jeu (téléphone tourné compris)
function hud(sel) {
  try {
    let el = null;
    for (const s of sel.split(",")) { const e = document.querySelector(s.trim()); if (e && e.offsetParent !== null) { el = e; break; } }
    const r = el.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
    return (typeof TOURNE !== "undefined" && TOURNE) ? { x: my, y: EW - mx } : { x: mx, y: my };
  } catch (e) { return { x: 60, y: 24 }; }
}
function bosse(sel) {
  try { const el = document.querySelector(sel); if (el && el.animate) el.animate([{ transform: "scale(1.22)" }, { transform: "scale(1)" }], { duration: 220 }); } catch (e) {}
}

// ------------------------------------------------------------ dessins faits main
function abeille(x, y, ang, s, t, ph) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  const b = Math.abs(Math.sin(t * 55 + ph));                     // battement d'ailes
  ctx.lineWidth = Math.max(1.2, s * 0.13); ctx.strokeStyle = "#3a2410";
  ctx.fillStyle = "rgba(225,245,255,.85)";
  ctx.beginPath(); ctx.ellipse(-s * 0.15, -s * 0.55, s * 0.32, s * 0.55 * (0.35 + b * 0.65), -0.35, 0, 7); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(s * 0.2, -s * 0.5, s * 0.26, s * 0.45 * (0.35 + b * 0.65), 0.35, 0, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#3a2410";                                       // dard
  ctx.beginPath(); ctx.moveTo(-s * 0.72, 0); ctx.lineTo(-s * 0.98, s * 0.06); ctx.lineTo(-s * 0.7, s * 0.16); ctx.fill();
  ctx.fillStyle = "#ffc928";                                       // corps
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.75, s * 0.5, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = "#3a2410";
  ctx.fillRect(-s * 0.42, -s, s * 0.2, s * 2); ctx.fillRect(-s * 0.02, -s, s * 0.2, s * 2);
  ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.beginPath(); ctx.ellipse(s * 0.1, -s * 0.24, s * 0.4, s * 0.12, 0, 0, 7); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.75, s * 0.5, 0, 0, 7); ctx.stroke();
  ctx.fillStyle = "#3a2410"; ctx.beginPath(); ctx.arc(s * 0.46, -s * 0.1, s * 0.11, 0, 7); ctx.fill();  // œil
  ctx.restore();
}
function coeurSur(c, x, y, s, coul, bord) {
  c.save(); c.translate(x, y); c.scale(s / 20, s / 20);
  c.beginPath(); c.moveTo(0, 7);
  c.bezierCurveTo(-3, 4, -10, -1, -10, -5); c.bezierCurveTo(-10, -10, -3, -11, 0, -6);
  c.bezierCurveTo(3, -11, 10, -10, 10, -5); c.bezierCurveTo(10, -1, 3, 4, 0, 7); c.closePath();
  c.fillStyle = coul || "#ff5d7a"; c.fill();
  c.lineWidth = 2.2; c.strokeStyle = bord || "#5a1a2a"; c.lineJoin = "round"; c.stroke();
  c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.ellipse(-5, -6, 2.6, 1.6, -0.6, 0, 7); c.fill();
  c.restore();
}
function coeurDessine(x, y, s, coul, bord) { coeurSur(ctx, x, y, s, coul, bord); }
// Deux petits coeurs qui battent (liens entre plantes)
function deuxCoeurs(c, x, y, s, t) {
  const b1 = 1 + 0.14 * Math.max(0, Math.sin(t * 6.5));
  const b2 = 1 + 0.14 * Math.max(0, Math.sin(t * 6.5 - 1.3));
  coeurSur(c, x - s * 0.32, y + s * 0.06, s * 0.82 * b1, "#ff6f91", "#5a1a2a");
  coeurSur(c, x + s * 0.34, y - s * 0.2, s * 0.62 * b2, "#ffa3c0", "#5a1a2a");
}
// Etincelle doree a 4 branches
function etincelle(c, x, y, s, t) {
  const r = s * (0.85 + 0.15 * Math.sin((t || 0) * 9));
  c.save(); c.translate(x, y); c.rotate((t || 0) * 0.8);
  c.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    c.lineTo(Math.cos(a + Math.PI / 4) * r * 0.3, Math.sin(a + Math.PI / 4) * r * 0.3);
  }
  c.closePath();
  c.fillStyle = "#ffe066"; c.fill();
  c.lineWidth = Math.max(1, s * 0.12); c.strokeStyle = "#7a4d0a"; c.lineJoin = "round"; c.stroke();
  c.fillStyle = "#fffbe0"; c.beginPath(); c.arc(0, 0, r * 0.16, 0, 7); c.fill();
  c.restore();
}
// Deux maillons de chaine (cases de combo)
function maillons(c, x, y, s) {
  c.save(); c.translate(x, y); c.rotate(-0.6); c.scale(s / 20, s / 20);
  c.lineCap = "round";
  [[-4.5, "#ffffff"], [4.5, "#e6ffd0"]].forEach(([dx, col]) => {
    c.beginPath(); c.ellipse(dx, 0, 7.5, 4.2, 0, 0, 7);
    c.lineWidth = 6; c.strokeStyle = "#24461a"; c.stroke();
    c.lineWidth = 3; c.strokeStyle = col; c.stroke();
  });
  c.restore();
}
// Couronne doree (meilleur joueur)
function couronne(c, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s / 20, s / 20);
  c.beginPath();
  c.moveTo(-10, 6); c.lineTo(-11, -5); c.lineTo(-5, 0); c.lineTo(0, -8); c.lineTo(5, 0); c.lineTo(11, -5); c.lineTo(10, 6);
  c.closePath();
  c.fillStyle = "#ffd23f"; c.fill();
  c.lineWidth = 2.2; c.strokeStyle = "#6b3f08"; c.lineJoin = "round"; c.stroke();
  c.fillStyle = "#e8483f"; c.beginPath(); c.arc(0, 2, 2.2, 0, 7); c.fill();
  c.fillStyle = "#4fb3ff"; c.beginPath(); c.arc(-6, 3, 1.6, 0, 7); c.arc(6, 3, 1.6, 0, 7); c.fill();
  c.fillStyle = "rgba(255,255,255,.6)"; c.fillRect(-8, 4, 16, 1.2);
  c.restore();
}
function goutte(x, y, s, coul) {
  ctx.fillStyle = coul; ctx.beginPath(); ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x + s * 0.75, y + s * 0.1, x, y + s * 0.55); ctx.quadraticCurveTo(x - s * 0.75, y + s * 0.1, x, y - s); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.beginPath(); ctx.arc(x - s * 0.18, y, s * 0.15, 0, 7); ctx.fill();
}
function img(n, x, y, w, rot, a, sx, sy) {
  const im = IMG[n]; if (!im) return false;
  const h = w * im.height / im.width;
  ctx.save(); ctx.globalAlpha = a == null ? 1 : a; ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.scale(sx || 1, sy || 1);
  ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore(); return true;
}

// ------------------------------------------------------------ démarrage des effets
function lancer(e) {
  const R = rng(e.id || 1);
  if (e.ty === "outil" && e.k === "brouette") {
    const ms = monstresSnap().filter(m => !m.boss);
    FX.push({ k: "brouette", t: 0, dur: 0.45 + LIGNES * 0.09 + 1.5, R, ms, touches: new Set(), pous: 0 });
    vfx(() => VFX.secousse(0.3));
  } else if (e.ty === "outil" && e.k === "essaim") {
    const ms = monstresSnap();
    const n = Math.max(12, Math.min(30, 8 + ms.length * 3));
    const ruche = { x: px(0.35), y: py((LIGNES - 1) / 2) + CEL * 0.5 };
    const abeilles = [];
    for (let i = 0; i < n; i++) {
      const m = ms.length ? ms[i % ms.length] : null;
      abeilles.push({ m, d: 0.35 + i * 0.045 + R() * 0.08, vol: 0.5 + R() * 0.3, ox: (R() - 0.5) * CEL * 0.5, oy: (R() - 0.5) * CEL * 0.4,
        cx: (R() - 0.5) * CEL * 3, cy: -CEL * (0.8 + R() * 1.6), tour: 0.55 + R() * 0.35, sens: R() < 0.5 ? -1 : 1, ph: R() * 6,
        fuite: { x: px(COLS + 1.5), y: GY - CEL * (0.5 + R() * 1.5) }, pique: false, trace: [] });
    }
    // un monstre sans abeille faute de place : pas grave, la sim l'a blessé quand même
    FX.push({ k: "essaim", t: 0, dur: 3.4, R, ms, ruche, abeilles, marques: [] });
  } else if (e.ty === "outil" && e.k === "arrosoir") {
    FX.push({ k: "arrosoir", t: 0, dur: 2.6, R, ps: plantesSnap(), vus: new Set(), gouttes: [], acc: 0 });
  } else if (e.ty === "recompense" && e.o && e.o.ty === "outil" && e.o.k === "pluie") {
    const gs = [];
    for (let i = 0; i < 36; i++) gs.push({ x: px(0.3 + R() * (COLS - 0.6)), yf: py(Math.floor(R() * LIGNES)) + CEL * (0.55 + R() * 0.35), d: R() * 1.1, s: CEL * (0.16 + R() * 0.1), cx: (R() - 0.5) * CEL * 2, etat: 0 });
    FX.push({ k: "pluie", t: 0, dur: 3.4, R, gs });
  } else if (e.ty === "recompense" && e.o && e.o.ty === "outil" && e.o.k === "coeur") {
    FX.push({ k: "coeur", t: 0, dur: 2.4, R, parti: false, sons: 0 });
  }
}

// ------------------------------------------------------------ chaque effet, image par image
function brouette(f, dt, vue) {
  const t = f.t, voyage = 1.5, x0 = -1.2, x1 = COLS + 1.2;
  for (let l = 0; l < LIGNES; l++) {
    const k = (t - 0.15 - l * 0.09) / voyage; if (k <= 0 || k >= 1) continue;
    const xc = x0 + (x1 - x0) * (k * (0.75 + 0.25 * k));                 // accélère un peu
    const x = px(xc), sol = py(l) + CEL * 0.9;
    // impact au passage de chaque monstre de la rangée
    for (const m of f.ms) if (m.l === l && !f.touches.has(m.id) && xc >= m.x - 0.15) {
      f.touches.add(m.id);
      const mx = m.x + 0.2;
      vfx(() => VFX.eclat("pow", mx, l, 0.85)); vfx(() => VFX.etoiles(mx, l, "#ffe27a", 5)); vfx(() => VFX.poussiere(mx, l, 5, { vx: CEL * 3 }));
      vfx(() => VFX.secousse(0.32)); son("touche");
      f.cogne = { l, t };
    }
    // poussière derrière et traces de roue
    if (Math.floor(t * 30) !== Math.floor((t - dt) * 30) && xc > 0 && xc < COLS) {
      vfx(() => VFX.poussiere(xc - 0.35, l, 1, { vx: -CEL * 1.2 }));
      TRACES.push({ x: x - CEL * 0.2, y: sol + CEL * 0.02, l: CEL * 0.24, vie: 1.6 });
    }
    const cogne = f.cogne && f.cogne.l === l ? Math.max(0, 1 - (t - f.cogne.t) * 6) : 0;
    const saut = Math.abs(Math.sin(t * 19 + l * 1.7)) * CEL * 0.07;
    const w = CEL * 1.15, rot = Math.sin(t * 23 + l) * 0.07 - cogne * 0.18;
    ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.beginPath(); ctx.ellipse(x + CEL * 0.05, sol, CEL * 0.48, CEL * 0.1, 0, 0, 7); ctx.fill();
    if (!img("brouette", x, sol - w * 0.42 - saut, w, rot, 1, 1 + cogne * 0.18, 1 - cogne * 0.15)) {
      ctx.fillStyle = "#d8332e"; ctx.fillRect(x - w / 2, sol - w * 0.7, w, w * 0.45);
    }
    // traits de vitesse
    ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = Math.max(2, CEL * 0.04); ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const yy = sol - CEL * (0.3 + i * 0.2), lg = CEL * (0.35 + 0.15 * ((i + l) % 2));
      ctx.beginPath(); ctx.moveTo(x - w * 0.55 - lg, yy); ctx.lineTo(x - w * 0.55, yy); ctx.stroke();
    }
  }
}

function essaim(f, dt, vue) {
  const t = f.t, r = f.ruche;
  // la ruche : apparaît d'un bond, tremble pendant la sortie, puis s'efface
  const kr = pop(t / 0.35), fin = Math.min(1, (f.dur - 0.6 - t) / 0.5);
  if (fin > 0) {
    const tremble = t > 0.3 && t < 1.6 ? Math.sin(t * 60) * 0.06 : 0;
    const w = CEL * 1.5 * kr;
    if (w > 1 && IMG.essaim) {
      ctx.save(); ctx.globalAlpha = Math.max(0, fin); ctx.translate(r.x, r.y); ctx.rotate(tremble);
      const im = IMG.essaim, sw = im.width * 0.66, sh = im.height * 0.62;      // seulement la ruche de l'image
      ctx.drawImage(im, 0, 0, sw, sh, -w / 2, -w * sh / sw / 2, w, w * sh / sw); ctx.restore();
    }
  }
  const pos = new Map((vue.M || []).map(m => [m.id, m]));
  for (const b of f.abeilles) {
    const tb = t - b.d; if (tb < 0) continue;
    let x, y, ang;
    // point visé : le monstre (suivi s'il vit encore), sinon un tour du jardin
    let cx, cy;
    if (b.m) { const m = pos.get(b.m.id) || b.m; if (pos.has(b.m.id)) { b.m.x = m.x; b.m.l = m.l; } cx = px(b.m.x) + b.ox; cy = py(b.m.l) + CEL * 0.45 + b.oy; }
    else { cx = px(COLS * 0.5) + b.ox * 4; cy = py(LIGNES / 2) + b.oy * 3; }
    if (tb < b.vol) {                                  // vol courbe vers la cible
      const k = ease(tb / b.vol);
      x = bez(r.x, (r.x + cx) / 2 + b.cx, cx, k); y = bez(r.y - CEL * 0.2, (r.y + cy) / 2 + b.cy, cy, k);
      y += Math.sin(tb * 18 + b.ph) * CEL * 0.05;
    } else if (tb < b.vol + b.tour) {                  // pique puis tourne autour
      if (!b.pique) {
        b.pique = true;
        if (b.m) {
          const premier = !f.marques.some(q => q.id === b.m.id);
          f.marques.push({ id: b.m.id, dx: b.ox * 0.6, dy: b.oy * 0.6, t });
          if (premier) { const mx = b.m.x, ml = b.m.l; vfx(() => VFX.eclat("pow", mx, ml, 0.6)); son("touche"); }
          else vfx(() => VFX.etoiles(b.m.x, b.m.l, "#ffd23a", 2, { s: CEL * 0.12 }));
        }
      }
      const k = (tb - b.vol) / b.tour, a = b.ph + k * Math.PI * 3 * b.sens, rr = CEL * (0.42 - 0.12 * Math.abs(Math.sin(k * 9)));
      x = cx + Math.cos(a) * rr; y = cy + Math.sin(a) * rr * 0.6;
    } else {                                           // s'en va par le haut
      const k = ease((tb - b.vol - b.tour) / 0.9);
      if (k >= 1) continue;
      const sx = cx + Math.cos(b.ph + Math.PI * 3 * b.sens) * CEL * 0.4, sy = cy;
      x = bez(sx, (sx + b.fuite.x) / 2, b.fuite.x, k); y = bez(sy, sy - CEL * 1.2, b.fuite.y, k);
    }
    // traînée en pointillé
    b.trace.push(x, y); if (b.trace.length > 24) b.trace.splice(0, 2);
    ctx.fillStyle = "#fff3b0";
    for (let i = 0; i < b.trace.length - 2; i += 4) {
      ctx.globalAlpha = 0.15 + 0.55 * i / b.trace.length;
      ctx.beginPath(); ctx.arc(b.trace[i], b.trace[i + 1], CEL * 0.03, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const tx = b.trace.length > 3 ? b.trace[b.trace.length - 4] : x, ty = b.trace.length > 3 ? b.trace[b.trace.length - 3] : y;
    let ang0 = Math.atan2(y - ty, x - tx); const gauche = x < tx;
    if (gauche) { ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); abeille(0, 0, -Math.atan2(y - ty, tx - x), CEL * 0.17, tFx, b.ph); ctx.restore(); }
    else abeille(x, y, Math.max(-0.6, Math.min(0.6, ang0)), CEL * 0.17, tFx, b.ph);
  }
  // piqûres : petites bosses rouges qui restent un moment sur les monstres
  for (const q of f.marques) {
    const m = pos.get(q.id); if (!m) continue;
    const age = t - q.t, a = Math.min(1, age * 6, (f.dur - t) / 0.6); if (a <= 0) continue;
    const x = px(m.x) + q.dx, y = py(m.l) + CEL * 0.45 + q.dy, s = CEL * 0.06 * (1 + 0.4 * Math.max(0, 1 - age * 3));
    ctx.globalAlpha = a; ctx.fillStyle = "#ff6b6b"; ctx.strokeStyle = "#5a1a1a"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.beginPath(); ctx.arc(x - s * 0.3, y - s * 0.3, s * 0.3, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function arrosoir(f, dt, vue) {
  const t = f.t, voyage = 2.0, k = Math.max(0, Math.min(1, (t - 0.1) / voyage));
  const xc = -1 + (COLS + 2) * (k * k * (3 - 2 * k) * 0.3 + k * 0.7);       // traverse le jardin
  const yA = GY + CEL * 0.1 + Math.sin(t * 5) * CEL * 0.08;
  const w = CEL * 1.7, rot = 0.55 + Math.sin(t * 7) * 0.08;
  const a = Math.min(1, t * 5, (f.dur - t) * 3);
  // le bec verseur (dans le repère de l'image : 85 % en largeur, 22 % en hauteur)
  const h = IMG.arrosoir ? w * IMG.arrosoir.height / IMG.arrosoir.width : w;
  const bx = w * 0.36, by = -h * 0.28, bec = { x: px(xc) + bx * Math.cos(rot) - by * Math.sin(rot), y: yA + bx * Math.sin(rot) + by * Math.cos(rot) };
  // gouttes : un rideau de pluie qui tombe sur toutes les rangées
  if (t > 0.15 && t < voyage + 0.1) {
    f.acc += dt * 70;
    while (f.acc > 1) {
      f.acc--;
      const l = Math.floor(f.R() * LIGNES);
      f.gouttes.push({ x: bec.x + (f.R() - 0.4) * CEL * 0.5, y: bec.y, vx: CEL * (0.6 + f.R() * 1.4), vy: CEL * (1 + f.R()), yf: py(l) + CEL * (0.6 + f.R() * 0.3), s: CEL * (0.07 + f.R() * 0.04), eclat: 0 });
    }
  }
  for (let i = f.gouttes.length - 1; i >= 0; i--) {
    const g = f.gouttes[i];
    if (g.eclat > 0) {
      g.eclat -= dt; const e = 1 - g.eclat / 0.3;
      ctx.strokeStyle = `rgba(160,225,255,${1 - e})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(g.x, g.yf, CEL * 0.22 * e + 2, CEL * 0.07 * e + 1, 0, 0, 7); ctx.stroke();
      if (g.eclat <= 0) f.gouttes.splice(i, 1);
      continue;
    }
    g.vy += CEL * 22 * dt; g.x += g.vx * dt; g.y += g.vy * dt;
    if (g.y >= g.yf) { g.y = g.yf; g.eclat = 0.3; continue; }
    goutte(g.x, g.y, g.s * 1.4, "#7fd4ff");
  }
  // les plantes sous le bec reprennent des couleurs
  for (const p of f.ps) {
    if (f.vus.has(p.id) || bec.x + CEL * 0.6 < px(p.c + 0.5)) continue;
    f.vus.add(p.id);
    vfx(() => VFX.etoiles(p.c + 0.5, p.l, "#8dff8a", 4)); vfx(() => VFX.texte("+", p.c + 0.5, p.l, "#8dff8a", 1));
    f.lueurs = f.lueurs || []; f.lueurs.push({ c: p.c, l: p.l, t });
  }
  for (const q of f.lueurs || []) {
    const e = (t - q.t) / 0.7; if (e >= 1) continue;
    const g = ctx.createRadialGradient(px(q.c + 0.5), py(q.l) + CEL * 0.6, 1, px(q.c + 0.5), py(q.l) + CEL * 0.6, CEL * 0.6);
    g.addColorStop(0, `rgba(150,255,140,${0.55 * (1 - e)})`); g.addColorStop(1, "rgba(150,255,140,0)");
    ctx.fillStyle = g; ctx.fillRect(px(q.c), py(q.l), CEL, CEL * 1.2);
  }
  if (k < 1 || t < voyage + 0.3) {
    ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = "rgba(0,0,0,.12)"; ctx.beginPath(); ctx.ellipse(px(xc), py(LIGNES - 1) + CEL * 0.95, CEL * 0.6, CEL * 0.1, 0, 0, 7); ctx.fill();
    ctx.restore();
    img("arrosoir", px(xc), yA, w, rot, a);
  }
  if (Math.floor(t * 4) !== Math.floor((t - dt) * 4) && t < voyage) son("splash");
}

function pluie(f, dt, vue) {
  const t = f.t, cible = hud(".pilule.nectar");
  for (const g of f.gs) {
    const tg = t - g.d; if (tg < 0) continue;
    const chute = 0.55, haut = GY - CEL * 0.8;
    if (tg < chute) {                                     // tombe du ciel
      const k = tg / chute, y = haut + (g.yf - haut) * k * k;
      if (!img("nectar", g.x, y, g.s * 1.4, 0, Math.min(1, tg * 8))) goutte(g.x, y, g.s, "#ffc928");
    } else if (tg < chute + 0.35) {                       // éclabousse et brille au sol
      if (g.etat === 0) { g.etat = 1; f.nbSon = (f.nbSon || 0) + 1; if (f.nbSon % 6 === 1) son("nectar"); }
      const e = (tg - chute) / 0.35;
      ctx.strokeStyle = `rgba(255,214,74,${1 - e})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(g.x, g.yf, CEL * 0.3 * e + 2, CEL * 0.09 * e + 1, 0, 0, 7); ctx.stroke();
      const s = 1 + Math.sin(e * Math.PI) * 0.25;
      if (!img("nectar", g.x, g.yf - g.s * 0.5, g.s * 1.4 * s, 0, 1, 1.15, 0.85)) goutte(g.x, g.yf, g.s, "#ffc928");
    } else {                                              // s'envole vers le compteur de nectar
      const k = Math.min(1, (tg - chute - 0.35) / 0.7); if (k >= 1) { if (g.etat === 1) { g.etat = 2; bosse(".pilule.nectar"); } continue; }
      const kk = k * k, x = bez(g.x, g.x + g.cx, cible.x, kk), y = bez(g.yf, g.yf - CEL * 1.4, cible.y, kk);
      img("nectar", x, y, g.s * 1.4 * (1 - kk * 0.4), 0, 1) || goutte(x, y, g.s, "#ffc928");
    }
  }
}

function coeur(f, dt, vue) {
  const t = f.t, cx = px(COLS / 2), cy = py(LIGNES / 2) + CEL * 0.2;
  const cible = hud("#uiCoeurs, #coeurs");
  if (t < 1.1) {
    const k = pop(t / 0.4), bat = 1 + Math.max(0, Math.sin(t * 14)) * 0.12, s = CEL * 2.2 * k * bat;
    // halo
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, CEL * 2.4);
    g.addColorStop(0, `rgba(255,150,170,${0.45 * Math.min(1, t * 4)})`); g.addColorStop(1, "rgba(255,150,170,0)");
    ctx.fillStyle = g; ctx.fillRect(cx - CEL * 2.5, cy - CEL * 2.5, CEL * 5, CEL * 5);
    if (!img("coeur", cx, cy, s, Math.sin(t * 9) * 0.05)) coeurDessine(cx, cy, s, "#ff5d7a");
    if (Math.floor(t * 7) !== Math.floor((t - dt) * 7)) vfx(() => VFX.etoiles(COLS / 2 + (f.R() - 0.5) * 2, Math.floor(LIGNES / 2), "#ffb3c6", 2));
    if (f.sons < 1 && t > 0.05) { f.sons++; son("soin"); }
  } else {                                                // deux cœurs filent vers le compteur
    const k = Math.min(1, (t - 1.1) / 0.8);
    for (let i = 0; i < 2; i++) {
      const kk = ease(k), sx = cx + (i ? 1 : -1) * CEL * 0.6;
      const x = bez(sx, sx + (i ? 1 : -1) * CEL * 2, cible.x + (i ? 8 : -8), kk), y = bez(cy, cy - CEL * 2.5, cible.y, kk);
      const s = CEL * (1.1 - 0.75 * kk);
      if (k < 1 && !img("coeur", x, y, s, 0)) coeurDessine(x, y, s, "#ff5d7a");
    }
    if (k >= 1 && !f.parti) { f.parti = true; bosse("#uiCoeurs"); bosse("#coeurs"); son("soin"); }
  }
}

const DESS = { brouette, essaim, arrosoir, pluie, coeur };

// ------------------------------------------------------------ branchements sur VFX
const evOrig = VFX.ev, solOrig = VFX.sol, dessOrig = VFX.dessiner, viderOrig = VFX.vider;
VFX.ev = function (e) {
  const r = evOrig.apply(this, arguments);
  try { if (e && (e.ty === "outil" || e.ty === "recompense")) lancer(e); } catch (err) { console.warn("objets-fx", err); }
  return r;
};
VFX.sol = function (vue, dt) {
  const r = solOrig.apply(this, arguments);
  try {
    ctx.strokeStyle = "#5a3a1c"; ctx.lineCap = "round";
    for (let i = TRACES.length - 1; i >= 0; i--) {
      const q = TRACES[i]; q.vie -= dt; if (q.vie <= 0) { TRACES.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(0.35, q.vie * 0.3); ctx.lineWidth = Math.max(2, CEL * 0.05);
      ctx.beginPath(); ctx.moveTo(q.x - q.l, q.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } catch (err) {}
  return r;
};
VFX.dessiner = function (vue, dt) {
  const r = dessOrig.apply(this, arguments);
  tFx += dt;
  for (let i = FX.length - 1; i >= 0; i--) {
    const f = FX[i]; f.t += dt;
    if (f.t >= f.dur) { FX.splice(i, 1); continue; }
    try { ctx.save(); DESS[f.k](f, dt, vue); } catch (err) { console.warn("objets-fx", f.k, err); FX.splice(i, 1); } finally { ctx.restore(); }
  }
  return r;
};
VFX.vider = function () { FX.length = 0; TRACES.length = 0; return viderOrig.apply(this, arguments); };
window.ObjetsFx = { en: () => FX.map(f => f.k + ":" + f.t.toFixed(2)), images: IMG, coeur: coeurSur, deuxCoeurs, etincelle, couronne, maillons };
})();
