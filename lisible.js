// Jardin à deux — lisibilité : zones d'action des plantes, bonus des liens, fiche au toucher.
//  - au placement (carte de plante en main, doigt ou souris sur le terrain) : la zone de la plante est dessinée,
//    et les plantes voisines avec qui elle ferait un lien sont montrées ;
//  - à la pose, au toucher d'une plante : sa zone s'affiche ~2 s (et son partenaire de lien est entouré) ;
//  - le souci rappelle doucement son carré de soin quand il soigne ;
//  - chaque plante liée porte une petite étiquette de son bonus (« tir ×2 »…), qui pulse quand elle agit ;
//  - la fiche (bulle) d'une plante liée dit ce que fait le lien.
// Les portées reprennent exactement celles de jeu.js (comportements des plantes). Rien ici ne change le jeu.
(function () {
"use strict";

const SOIN = "#8dff8a", ATTAQUE = "#ffc06a", BLOQUE = "#ffd9e0";
const COUL_LIEN = { tir: "#fff36b", machoire: "#ff7ab8", sirop: "#ffb347" };
const BONUS = { sarracenie: "tir ×2", chardon: "tir ×2", dionee: "mâche 4 s", rose: "griffe ×3", drosera: "colle tout", lavande: "ralentit fort" };

// zone d'une plante posée en (c, l) : rectangle de cases [c0..c1] × [l0..l1], ou null
function zoneDe(k, c, l) {
  const bout = COLS - 1, lig = { l0: l, l1: l };
  switch (k) {
    case "souci": return { c0: Math.max(0, c - 1), c1: Math.min(bout, c + 1), l0: Math.max(0, l - 1), l1: Math.min(LIGNES - 1, l + 1), ty: "soin" };
    case "sarracenie": case "chardon": case "nepenthes": return Object.assign({ c0: c, c1: bout, ty: "tir" }, lig);
    case "drosera": return Object.assign({ c0: c, c1: Math.min(bout, c + 3), ty: "tir" }, lig);
    case "dionee": return Object.assign({ c0: c, c1: Math.min(bout, c + 1), ty: "tir" }, lig);
    case "lavande": return Object.assign({ c0: c, c1: Math.min(bout, c + 4), ty: "tir" }, lig);
    case "rose": return Object.assign({ c0: c, c1: c, ty: "bloque" }, lig);
  }
  return null;
}
function partenaire(k) { const cb = COMBOS.find(x => x.a === k || x.b === k); return cb ? { cb, k: cb.a === k ? cb.b : cb.a } : null; }

function rond(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// dessin d'une zone (alpha 0..1), sous les plantes
function dessinerZone(z, c, l, a, t) {
  if (!z || a <= 0.01) return;
  const coul = z.ty === "soin" ? SOIN : z.ty === "bloque" ? BLOQUE : ATTAQUE;
  const m = CEL * 0.06, x = px(z.c0) + m, y = py(z.l0) + m, w = (z.c1 - z.c0 + 1) * CEL - 2 * m, h = (z.l1 - z.l0 + 1) * CEL - 2 * m;
  ctx.save();
  ctx.globalAlpha = a * 0.26; ctx.fillStyle = coul; rond(x, y, w, h, CEL * 0.18); ctx.fill();
  ctx.globalAlpha = a * 0.5; ctx.strokeStyle = "rgba(50,30,10,.9)"; ctx.lineWidth = CEL * 0.07; ctx.stroke();
  ctx.globalAlpha = a * 0.95; ctx.strokeStyle = coul; ctx.lineWidth = CEL * 0.04;
  ctx.setLineDash([CEL * 0.16, CEL * 0.09]); ctx.lineDashOffset = -t * CEL * 0.4; ctx.stroke(); ctx.setLineDash([]);
  // petits signes dans les cases : croix de soin, ou chevrons dans le sens des tirs
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  for (let ll = z.l0; ll <= z.l1; ll++) for (let cc = z.c0; cc <= z.c1; cc++) {
    if (cc === c && ll === l) continue;
    const cx = px(cc + 0.5), cy = py(ll) + CEL * 0.5, s = CEL * 0.11;
    ctx.globalAlpha = a * 0.75; ctx.strokeStyle = coul; ctx.lineWidth = CEL * 0.055;
    ctx.beginPath();
    if (z.ty === "soin") { ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy); ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s); }
    else if (z.ty === "tir") { const d = Math.sin(t * 5 - cc) * CEL * 0.03; ctx.moveTo(cx - s * 0.6 + d, cy - s); ctx.lineTo(cx + s * 0.6 + d, cy); ctx.lineTo(cx - s * 0.6 + d, cy + s); }
    ctx.stroke();
  }
  ctx.restore();
}
function entourer(c, l, coul, a, t) {
  ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = coul; ctx.lineWidth = CEL * 0.06;
  const k = 1 + 0.04 * Math.sin(t * 6), r = CEL * 0.46 * k;
  ctx.beginPath(); ctx.arc(px(c + 0.5), py(l) + CEL * 0.52, r, 0, 7); ctx.stroke(); ctx.restore();
}

// ------------------------------------------------------------------ état
const MONTRES = [];   // { c, l, k, t0, dur, fort }
const ACTION = new Map();   // id plante -> instant de sa dernière action (pour faire pulser l'étiquette)
let pointeur = null;  // { c, l, bas, souris }
function maintenant() { return performance.now() / 1000; }
function montrer(p, dur, fort) {
  for (let i = MONTRES.length - 1; i >= 0; i--) if (MONTRES[i].c === p.c && MONTRES[i].l === p.l) MONTRES.splice(i, 1);
  if (MONTRES.length > 6) MONTRES.shift();
  MONTRES.push({ c: p.c, l: p.l, k: p.k, t0: maintenant(), dur, fort });
}

// suivre le doigt / la souris pendant qu'une carte de plante est en main
function caseDe(e) {
  const q = versJeu(e.clientX, e.clientY);
  const c = Math.floor((q.x - GX) / CEL), l = Math.floor((q.y - GY) / CEL);
  return c >= 0 && c < COLS && l >= 0 && l < LIGNES ? { c, l } : null;
}
function brancher() {
  const cv = document.getElementById("terrain"); if (!cv) return;
  cv.addEventListener("pointerdown", (e) => { const q = caseDe(e); pointeur = q ? { c: q.c, l: q.l, bas: true, id: e.pointerId } : null; }, true);
  cv.addEventListener("pointermove", (e) => {
    const q = caseDe(e);
    if (pointeur && pointeur.bas && pointeur.id === e.pointerId) { if (q) { pointeur.c = q.c; pointeur.l = q.l; } }
    else if (e.pointerType === "mouse") pointeur = q ? { c: q.c, l: q.l, bas: false } : null;
  });
  const fin = () => { pointeur = null; };
  cv.addEventListener("pointerup", fin); cv.addEventListener("pointercancel", fin); cv.addEventListener("pointerleave", fin);
}

// ------------------------------------------------------------------ couches de dessin
const _survol = dessinerSurvol;
dessinerSurvol = function (vue) {
  _survol(vue);
  try {
    const t = maintenant();
    for (let i = MONTRES.length - 1; i >= 0; i--) {
      const M = MONTRES[i], u = t - M.t0;
      if (u > M.dur || !vue.P.some(p => p.c === M.c && p.l === M.l)) { MONTRES.splice(i, 1); continue; }
      const a = Math.min(1, u * 6) * Math.min(1, (M.dur - u) / 0.5) * (M.fort ? 1 : 0.55);
      if (M.k === "_lien") entourer(M.c, M.l, M.coul, a, t);   // partenaire de lien entouré
      else dessinerZone(zoneDe(M.k, M.c, M.l), M.c, M.l, a, t);
    }
    const k = carteChoisie;
    if (k && PLANTES[k] && pointeur && !vue.P.some(p => p.c === pointeur.c && p.l === pointeur.l)) {
      dessinerZone(zoneDe(k, pointeur.c, pointeur.l), pointeur.c, pointeur.l, 1, t);
      // un lien se ferait ici : le partenaire voisin est entouré, avec un trait vers la case visée
      const pa = partenaire(k);
      if (pa) for (const q of vue.P) {
        if (q.k !== pa.k || Math.abs(q.c - pointeur.c) + Math.abs(q.l - pointeur.l) !== 1) continue;
        const coul = COUL_LIEN[pa.cb.id] || "#fff";
        entourer(q.c, q.l, coul, 0.95, t);
        ctx.save(); ctx.strokeStyle = coul; ctx.lineWidth = CEL * 0.07; ctx.lineCap = "round"; ctx.setLineDash([CEL * 0.1, CEL * 0.1]); ctx.lineDashOffset = -t * CEL * 0.5;
        ctx.beginPath(); ctx.moveTo(px(q.c + 0.5), py(q.l) + CEL * 0.75); ctx.lineTo(px(pointeur.c + 0.5), py(pointeur.l) + CEL * 0.75); ctx.stroke(); ctx.restore();
      }
    }
  } catch (e) { /* jamais bloquant */ }
};

// étiquettes de bonus sur les plantes liées (au-dessus des plantes, sous les cœurs)
const _liens = dessinerLiens;
dessinerLiens = function (vue, dt) {
  _liens(vue, dt);
  try {
    if (!vue.C || !vue.C.length) return;
    const t = maintenant(), parId = new Map(vue.P.map(p => [p.id, p])), faits = new Set();
    const fs = Math.max(10, Math.round(CEL * 0.19));
    ctx.save(); ctx.font = `900 ${fs}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const [ia, ib, cid] of vue.C) for (const id of [ia, ib]) {
      if (faits.has(id)) continue; faits.add(id);
      const p = parId.get(id), txt = p && BONUS[p.k]; if (!txt) continue;
      const ago = t - (ACTION.get(id) || -9), k = 1 + 0.28 * Math.max(0, 1 - ago / 0.35);
      const w = ctx.measureText(txt).width + fs * 0.9, h = fs * 1.35, y = py(p.l) + CEL * 0.76;
      // le médaillon d'un lien horizontal est posé sur le bord de la case, à cette hauteur : l'étiquette s'écarte de lui
      let dr = false, ga = false;
      for (const [a, b] of vue.C) { const o = a === id ? parId.get(b) : b === id ? parId.get(a) : null; if (o && o.l === p.l) { if (o.c > p.c) dr = true; else if (o.c < p.c) ga = true; } }
      let x = px(p.c + 0.5); const libre = CEL * 0.28;
      if (dr && !ga) x = Math.min(x, px(p.c + 1) - libre - w / 2);
      if (ga && !dr) x = Math.max(x, px(p.c) + libre + w / 2);
      ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
      ctx.fillStyle = COUL_LIEN[cid] || "#fff"; ctx.strokeStyle = "rgba(60,30,10,.85)"; ctx.lineWidth = Math.max(1.5, CEL * 0.03);
      rond(-w / 2, -h / 2, w, h, h / 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#3a2008"; ctx.fillText(txt, 0, fs * 0.05);
      ctx.restore();
    }
    ctx.restore();
  } catch (e) { /* jamais bloquant */ }
};

// événements : pose, action, soin du souci
const _ev = traiterEv;
traiterEv = function (e) {
  _ev(e);
  try {
    if (e.ty === "pose" && e.j === moi) { const p = lireVue().P.find(x => x.id === e.p); if (p) montrer(p, 2.2, true); }
    if (e.ty === "attaque" || e.ty === "croque" || e.ty === "colle") {
      ACTION.set(e.p, maintenant());
      const p = lireVue().P.find(x => x.id === e.p);
      if (p && p.k === "souci" && !MONTRES.some(M => M.c === p.c && M.l === p.l && M.fort)) montrer(p, 0.9, false);
    }
  } catch (err) { /* jamais bloquant */ }
};

// fiche au toucher : zone + partenaire entouré, et ce que fait le lien
const _toucher = toucherCase;
toucherCase = function (c, l) {
  const sansCarte = !carteChoisie, b = document.getElementById("bulleInfo"), avant = b ? b.innerHTML : "";
  const r = _toucher(c, l);
  try {
    if (!sansCarte) return r;
    const vue = lireVue(), p = vue.P.find(x => x.c === c && x.l === l);
    if (!p) return r;
    montrer(p, 2.6, true);
    if (!b || b.innerHTML === avant || b.classList.contains("cache")) return r;   // rien de nouveau (coup de main…)
    const lien = (vue.C || []).find(x => x[0] === p.id || x[1] === p.id);
    if (lien) {
      const cb = COMBOS.find(x => x.id === lien[2]), q = vue.P.find(x => x.id === (lien[0] === p.id ? lien[1] : lien[0]));
      if (cb) {
        const effet = cb.texte.split(" : ").slice(1).join(" : ") || cb.texte;
        b.innerHTML += `<br><span class="cb">Lien « ${cb.nom} »${q ? " avec " + PLANTES[q.k].nom : ""} : ${effet}</span>`;
        if (q) MONTRES.push({ c: q.c, l: q.l, k: "_lien", t0: maintenant(), dur: 2.6, fort: true, coul: COUL_LIEN[cb.id] });
      }
    } else {
      const pa = partenaire(p.k);
      if (pa) b.innerHTML += `<br><small>Lien possible : pose ${PLANTES[pa.k].nom} juste à côté.</small>`;
    }
  } catch (err) { /* jamais bloquant */ }
  return r;
};
brancher();
window.Lisible = { zoneDe, montrer };
})();
