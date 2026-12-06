// Jardin à deux — « banger + » (06/12) : rejouabilité et moments à deux, sans menu ni tutoriel.
// - Événements de vague : 3 vagues par partie (tirées au hasard) ont une météo / un twist : Pluie de nectar, Lune rouge, Averse, Chasse au trésor.
// - Coup de main : à deux, une plante abîmée de l'autre porte une bulle 💚 ; un appui la soigne et la dope quelques secondes (une fois toutes les 10 s chacun).
// - Combo à deux : un combo entre une plante de chacun frappe 25 % plus fort (cœur 💞 entre les deux plantes).
// - Montée ★ : anneau doré, petite secousse et son sur toutes les plantes de l'espèce.
// Branché SANS modifier jeu.js : on enveloppe des fonctions globales (chargé après jeu.js et coop.js).
// Simulation = S (hôte, solo) ; l'invité reçoit V.bx (construireVue).
(function () {
  "use strict";
  if (typeof nouvelleSim !== "function") return;

  const EVTS = {
    pluie:  { ic: "🍯", nom: "Pluie de nectar", txt: "🍯 Pluie de nectar : ×2 !" },
    lune:   { ic: "🌕", nom: "Lune rouge", txt: "🌕 Lune rouge : +8 🍯 !" },
    averse: { ic: "🌧️", nom: "Averse", txt: "🌧️ Averse : ça soigne !" },
    tresor: { ic: "✨", nom: "Chasse au trésor", txt: "✨ Monstres dorés : +60 🍯 !" },
  };
  const AIDE_CD = 10, AIDE_SEUIL = 0.75, AIDE_SOIN = 0.4, AIDE_BOOST = 4, CROISE = 1.25, NB_DORES = 3;

  // ---------------------------------------------------------------- plan des événements (3 vagues, jamais deux de suite, ni drapeau ni boss)
  function tirerPlan() {
    const libres = [];
    for (let v = 3; v < NB_VAGUES; v++) if (SAISON[v] && !SAISON[v].drapeau && !SAISON[v].boss) libres.push(v);
    const types = Object.keys(EVTS).sort(() => Math.random() - 0.5);
    const plan = {};
    for (let essai = 0; essai < 50 && Object.keys(plan).length < 3; essai++) {
      const v = libres[Math.floor(Math.random() * libres.length)];
      if (plan[v] || plan[v - 1] || plan[v + 1]) continue;
      plan[v] = types[Object.keys(plan).length];
    }
    return plan;
  }

  const _nouvelleSim = nouvelleSim;
  nouvelleSim = function (f) {
    const s = _nouvelleSim(f);
    s.bx = { plan: tirerPlan(), e: null, dit: false, cd: { a: 0, b: 0 }, dores: 0, croise: new Set() };
    return s;
  };
  const evt = () => (S && S.bx && S.ph === "vague" ? S.bx.e : null);

  const _preparerVague = preparerVague;
  preparerVague = function (v) {
    _preparerVague(v);
    if (S && S.bx) { S.bx.e = S.bx.plan[v] || null; S.bx.dit = false; S.bx.dores = 0; }
  };

  // nectar du temps : ×2 sous la pluie de nectar
  const _gagner = gagnerNectarTemps;
  gagnerNectarTemps = function (dt) { _gagner(evt() === "pluie" ? dt * 2 : dt); };

  // monstres : lune rouge = plus rapides ; averse = ils pataugent ; les dorés filent
  const _vitesse = Rogue.vitesse;
  Rogue.vitesse = function (s, m) {
    let f = _vitesse(s, m);
    const e = evt();
    if (e === "lune") f *= 1.2; else if (e === "averse") f *= 0.85;
    if (m.dore) f *= 1.15;
    return f;
  };

  // chaque pas de vague : annonce (après le grand titre), soin de l'averse
  const _rpas = Rogue.pas;
  Rogue.pas = function (s, dt) {
    _rpas(s, dt);
    const b = s.bx; if (!b || !b.e) return;
    if (!b.dit && s.tVague >= 3) { b.dit = true; ev("bandeau", { txt: EVTS[b.e].txt }); ev("evt", { k: b.e }); }
    if (b.e === "averse") for (const p of s.plantes) if (p.pv < p.pvMax) p.pv = Math.min(p.pvMax, p.pv + p.pvMax * 0.025 * dt);
  };
  const _finVague = Rogue.finVague;
  Rogue.finVague = function (s) { if (s.bx) s.bx.e = null; return _finVague.apply(this, arguments); };

  // monstres dorés (chasse au trésor)
  if (window.Eco) {
    const _nouveau = Eco.nouveau;
    Eco.nouveau = function (s, m) {
      _nouveau(s, m);
      const b = s.bx;
      if (!b || b.e !== "tresor" || b.dores >= NB_DORES || MONSTRES[m.k].boss || m.k === "nains") return;
      const reste = (s.file || []).length;
      if (Math.random() < 0.22 || reste <= (NB_DORES - b.dores) * 2) { m.dore = true; b.dores++; }
    };
  }

  const _tuer = tuer;
  tuer = function (m, avale) {
    _tuer(m, avale);
    let g = 0;
    if (evt() === "lune") g += 8;
    if (m.dore) g += 60;
    if (g) { S.nectar = Math.min(1500, S.nectar + g); if (m.dore || g > 8) ev("tresor", { x: m.x, l: m.l, g }); }
  };

  // combos à deux : on retient les plantes liées à une plante de l'autre
  const _majCombos = majCombos;
  majCombos = function () {
    _majCombos();
    if (!S.bx) return;
    const croise = new Set(), j = new Map(S.plantes.map(p => [p.id, p.j]));
    for (const [a, b] of S.combos) if (j.get(a) && j.get(b) && j.get(a) !== j.get(b)) { croise.add(a); croise.add(b); }
    S.bx.croise = croise;
  };
  const _mul = Rogue.mulPlante;
  Rogue.mulPlante = function (s, p) {
    let m = _mul(s, p);
    if (s.bx) { if (s.bx.croise.has(p.id)) m *= CROISE; if (p.boost > s.t) m *= 1.4; }
    return m;
  };

  // ---------------------------------------------------------------- coup de main
  function aider(j, id) {
    if (!S || !S.bx || (S.ph !== "vague" && S.ph !== "prepa")) return;
    const p = S.plantes.find(x => x.id === id);
    if (!p || p.j === j || S.bx.cd[j] > S.t) return;
    p.pv = Math.min(p.pvMax, p.pv + p.pvMax * AIDE_SOIN);
    p.boost = S.t + AIDE_BOOST;
    S.bx.cd[j] = S.t + AIDE_CD;
    ev("aide", { p: id, de: j });
  }
  const _actionLocale = actionLocale;
  actionLocale = function (act) {
    if (act && act.a === "aide" && mode !== "invite") { aider(moi, act.id); envoyerEtat(true); return; }
    return _actionLocale(act);
  };
  const _actionInvite = actionInvite;
  actionInvite = function (m) {
    if (m && m.a === "aide") { aider("b", m.id); envoyerEtat(true); return; }
    return _actionInvite(m);
  };
  const bxv = () => (V && V.bx) || null;
  function aidePrete() { const b = bxv(); return !!b && mode !== "solo" && !(b.cd && b.cd[moi] > 0); }
  function aidable(p) { return p && p.j && p.j !== moi && p.pv < AIDE_SEUIL; }
  const _toucherCase = toucherCase;
  toucherCase = function (c, l) {
    try {
      if (!carteChoisie && aidePrete() && (V.ph === "vague" || V.ph === "prepa")) {
        const p = lireVue().P.find(x => x.c === c && x.l === l);
        if (aidable(p)) { actionLocale({ a: "aide", id: p.id }); return; }
      }
    } catch (e) { /* jamais bloquant */ }
    return _toucherCase(c, l);
  };

  // ---------------------------------------------------------------- vue envoyée à l'invité
  const _cv = construireVue;
  construireVue = function () {
    const v = _cv();
    const b = S && S.bx;
    if (b) v.bx = { pl: b.plan, e: S.ph === "vague" ? b.e : null, cd: { a: Math.max(0, Math.ceil(b.cd.a - S.t)), b: Math.max(0, Math.ceil(b.cd.b - S.t)) },
      d: b.e === "tresor" ? S.monstres.filter(m => m.dore).map(m => m.id) : [] };
    return v;
  };

  // ---------------------------------------------------------------- effets (hôte comme invité)
  const VX = () => window.VFX, SN = () => window.Sons;
  const vib = (x) => { try { if (typeof vibrer === "function") vibrer(x); } catch (e) {} };
  const _traiterEv = traiterEv;
  traiterEv = function (e) {
    _traiterEv(e);
    try {
      const vx = VX(), sn = SN();
      if (e.ty === "monte" && vx) {
        lireVue().P.filter(p => p.k === e.k).forEach((p, i) => { vx.etoiles(p.c + 0.5, p.l, "#ffd54a", 8, { t0: i * 0.06 }); });
        vx.secousse(0.22); if (sn) sn.jouer("recompense");
      }
      if (e.ty === "aide") {
        const p = lireVue().P.find(x => x.id === e.p);
        if (p && vx) { vx.etoiles(p.c + 0.5, p.l, "#8dff8a", 12); vx.texte("Coup de main !", p.c + 0.5, p.l + (p.l === 0 ? 0.45 : 0), COUL[e.de] || "#8dff8a", 1.1); anneau(p.c + 0.5, p.l, "#8dff8a"); }
        if (p) a(p.id).pulse = 1.4;
        if (sn) sn.jouer("soin"); vib([20, 30, 20]);
      }
      if (e.ty === "tresor" && vx) {
        vx.etoiles(e.x, e.l, "#ffd54a", e.g >= 60 ? 16 : 4); vx.texte("+" + e.g, e.x, e.l - 0.25, "#ffe27a", e.g >= 60 ? 1.5 : 0.9);
        if (e.g >= 60) { anneau(e.x, e.l, "#ffd54a"); vx.secousse(0.18); if (sn) sn.jouer("nectar"); }
      }
      if (e.ty === "evt") { if (vx) vx.secousse(0.15); if (sn) sn.jouer("recompense"); vib(40); }
    } catch (err) { /* jamais bloquant */ }
  };
  function anneau(x, l, coul) { const vx = VX(); if (vx) vx.etoiles(x, l, coul, 5, { s: CEL * 0.24 }); }

  // ---------------------------------------------------------------- dessin : météo, monstres dorés, cœurs des combos à deux, bulles 💚
  function dessiner(ctx, vue, couche, t) {
    const b = bxv(); if (!b) return;
    const x0 = px(0), y0 = py(0), w = COLS * CEL, h = LIGNES * CEL;
    const e = V.ph === "vague" ? b.e : null;
    ctx.save();
    if (couche === "sol") {
      if (e === "lune") { ctx.fillStyle = `rgba(190,20,40,${0.2 + 0.05 * Math.sin(t * 2)})`; ctx.fillRect(x0, y0, w, h); }
      if (e === "averse") { ctx.fillStyle = "rgba(40,80,140,0.10)"; ctx.fillRect(x0, y0, w, h); }
      // halo doré sous les monstres dorés
      if (b.d && b.d.length) vue.M.forEach(m => {
        if (!b.d.includes(m.id)) return;
        const cx = px(m.x), cy = py(m.l) + CEL * 0.8, r = CEL * (0.48 + 0.05 * Math.sin(t * 6));
        const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        g.addColorStop(0, "rgba(255,220,90,.75)"); g.addColorStop(1, "rgba(255,200,60,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.45, 0, 0, 7); ctx.fill();
      });
      ctx.restore(); return;
    }
    // pluie (averse) / gouttes de nectar
    if (e === "averse") {
      ctx.strokeStyle = "rgba(190,220,255,.45)"; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        const x = x0 + ((i * 137.5 + t * 40) % w), y = y0 + ((i * 89 + t * 520) % h);
        ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 14);
      }
      ctx.stroke();
    } else if (e === "pluie") {
      for (let i = 0; i < 12; i++) {
        const x = x0 + ((i * 211 + 30) % w), y = y0 + ((i * 97 + t * 70) % h), r = CEL * 0.06;
        ctx.fillStyle = "rgba(255,213,74,.75)"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x, y - r * 2.4); ctx.lineTo(x + r, y); ctx.fill();
      }
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // étincelle sur les monstres dorés
    if (b.d && b.d.length) {
      ctx.font = `${Math.round(CEL * 0.28)}px sans-serif`;
      vue.M.forEach(m => { if (b.d.includes(m.id)) ctx.fillText("✨", px(m.x) + CEL * 0.22, py(m.l) + CEL * 0.25 + Math.sin(t * 5 + m.id) * 3); });
    }
    // 💞 entre deux plantes de joueurs différents liées par un combo
    if (vue.C && vue.C.length && mode !== "solo") {
      const parId = new Map(vue.P.map(p => [p.id, p]));
      ctx.font = `${Math.round(CEL * 0.24 * (1 + 0.08 * Math.sin(t * 4)))}px sans-serif`;
      vue.C.forEach(([ia, ib]) => {
        const p = parId.get(ia), q = parId.get(ib);
        if (!p || !q || !p.j || !q.j || p.j === q.j) return;
        ctx.fillText("💞", (px(p.c + 0.5) + px(q.c + 0.5)) / 2, (py(p.l) + py(q.l)) / 2 + CEL * 0.42);
      });
    }
    // 💚 sur les plantes abîmées de l'autre (coup de main prêt)
    if (aidePrete() && (V.ph === "vague" || V.ph === "prepa")) {
      vue.P.forEach(p => {
        if (!aidable(p)) return;
        const x = px(p.c + 0.5) + CEL * 0.3, y = py(p.l) + CEL * 0.12 + Math.sin(t * 4 + p.id) * 3, r = CEL * 0.17;
        ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = COUL[p.j === "a" ? "b" : "a"]; ctx.stroke();
        ctx.font = `${Math.round(r * 1.25)}px sans-serif`; ctx.fillStyle = "#000"; ctx.fillText("💚", x, y + 1);
      });
    }
    ctx.restore();
  }
  if (window.Eco) {
    const _ed = Eco.dessiner;
    Eco.dessiner = function (ctx, vue, V_, carte, px_, py_, CEL_, t, couche) {
      _ed.apply(this, arguments);
      try { dessiner(ctx, vue, couche, t); } catch (e) { /* jamais bloquant */ }
    };
  }

  // ---------------------------------------------------------------- HUD : petite puce sous la barre de vague (événement en cours ou à venir)
  if (typeof document !== "undefined") {
    const st = document.createElement("style");
    st.textContent = `#evtPuce { display: inline-block; margin-top: 3px; padding: 1px 9px; border-radius: 10px; font-size: 11.5px; font-weight: 800;
  background: rgba(38,26,14,.55); border: 1px solid rgba(255,225,150,.45); color: #ffe08a; white-space: nowrap; transition: opacity .3s; }
#evtPuce.cache { display: none; }
#evtPuce.actif { background: rgba(120,60,10,.75); border-color: #ffd54a; animation: evtPouls 1.6s ease-in-out infinite; }
@keyframes evtPouls { 50% { transform: scale(1.06); } }`;
    document.head.appendChild(st);
    let cle = "";
    setInterval(() => {
      try {
        const zone = document.querySelector("#hud .vague"); if (!zone) return;
        let el = document.getElementById("evtPuce");
        if (!el) { el = document.createElement("small"); el.id = "evtPuce"; el.className = "cache"; zone.appendChild(el); }
        const b = bxv();
        let txt = "", cls = "cache";
        if (b && b.pl) {
          if (V.ph === "vague" && b.e) { txt = EVTS[b.e].ic + " " + EVTS[b.e].nom; cls = "actif"; }
          else if (V.ph === "prepa" && b.pl[V.v]) { txt = "Arrive : " + EVTS[b.pl[V.v]].ic + " " + EVTS[b.pl[V.v]].nom; cls = ""; }
          else if (V.ph === "recompense" && b.pl[V.v + 1]) { txt = "Ensuite : " + EVTS[b.pl[V.v + 1]].ic + " " + EVTS[b.pl[V.v + 1]].nom; cls = ""; }
        }
        const k = txt + cls; if (k === cle) return; cle = k;
        el.textContent = txt; el.className = cls;
      } catch (e) { /* jamais bloquant */ }
    }, 250);
  }

  window.Banger = { EVTS, aider, tirerPlan };
})();
