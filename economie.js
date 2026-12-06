// Jardin à deux — économie et rythme (06/12, version « banger »).
// - Place limitée : 6 places au départ, +1 par vague, et des places en plus à acheter (de plus en plus chères).
// - Le nectar sert toujours : places, et montée d'une espèce (★) achetée en nectar, de plus en plus chère.
// - Les plantes arrivent une par une (une nouvelle à chaque vague), mises en valeur ; plus de graines dans les choix.
// - Récompenses seulement après certaines vagues, 2 options ; plus de paliers dans les choix (ils s'achètent).
// - Fin de saison : monstres d'élite (👑, deux fois plus solides, presque pas ralentis) ; boss en trois phases.
// - Indice de combo : quand on tient une carte, les cases à côté d'une plante partenaire brillent.
// Branché dans jeu.js par de petits appels « if (window.Eco) … ». Simulation = S (hôte, solo) ; affichage = V.eco (hôte comme invité).
window.Eco = (function () {
  "use strict";
  const DEPART_ECO = ["sarracenie", "tournesol"];
  // une nouvelle plante à la fin de chaque vague (à deux : chacun en reçoit une toutes les deux vagues)
  const ORDRE = ["drosera", "rose", "dionee", "chardon", "nepenthes", "lavande", "souci"];
  const OUTILS_DONNES = { 0: "essaim", 3: "brouette", 6: "arrosoir" };   // fin de vague n -> outil (0 = dès le départ)
  const VAGUES_RECOMPENSE = [2, 5, 7, 9, 11];   // le choix entre deux trouvailles, seulement après ces vagues
  const PLACES_DEPART = 6;
  const MULT_PALIER = [2, 4.5, 9];   // prix de la ★ suivante = max(100, prix de la plante) × ça (plafonné à 1400)

  function init(S) {
    S.eco = { ach: 0, neuves: [], boss: 0 };
    if (!S.am.includes("o:" + OUTILS_DONNES[0])) S.am.push("o:" + OUTILS_DONNES[0]);
  }
  function depart() { return DEPART_ECO.slice(); }

  // ---------------------------------------------------------------- place
  function places(S) { return PLACES_DEPART + ((S.nv && S.nv.places) || 0) + Math.max(0, S.v - 1) + S.eco.ach; }
  function coutPlace(S) { const n = S.eco.ach; return 60 + 40 * n + 10 * n * n; }
  function placeRefus(S) { return S.eco && S.plantes.length >= places(S) ? "jardin plein" : null; }
  function acheterPlace(S) {
    if (!S.eco || (S.ph !== "prepa" && S.ph !== "vague")) return "pas maintenant";
    const c = coutPlace(S);
    if (S.nectar < c) return "nectar";
    S.nectar -= c; S.eco.ach++;
    ev("place", { n: places(S) });
    return null;
  }

  // ---------------------------------------------------------------- monter une espèce (★)
  function coutMonter(S, k) {
    const n = S.rg.pal[k] || 0;
    if (n >= 3 || k === "tournesol") return 0;   // pas de ★ sur le tournesol : sinon le nectar déborde
    return Math.min(1400, Math.round(Math.max(100, PLANTES[k].cout) * MULT_PALIER[n] / 5) * 5);
  }
  function monter(S, k) {
    if (!S.eco || !PLANTES[k] || !S.deb.includes(k)) return "pas ta plante";
    if (S.ph !== "prepa" && S.ph !== "vague") return "pas maintenant";
    const c = coutMonter(S, k);
    if (!c) return k === "tournesol" ? "le tournesol ne monte pas" : "déjà au maximum";
    if (S.nectar < c) return "nectar";
    S.nectar -= c;
    const n = (S.rg.pal[k] || 0) + 1;
    Rogue.appliquer(S, { ty: "palier", k, n });
    ev("monte", { k, n });
    return null;
  }

  // ---------------------------------------------------------------- fin de vague : nouvelle plante, outils, récompense ou pas
  function nouvellePlante(S) {
    const k = ORDRE.find(x => !S.deb.includes(x));
    if (!k) return;
    S.deb.push(k); S.eco.neuves.push(k);
    ev("bandeau", { txt: "Nouvelle plante : " + PLANTES[k].nom });
  }
  // true = l'écran de choix s'ouvre ; false = on passe directement à la préparation de la vague suivante
  function finDeVague(S) {
    nouvellePlante(S);
    const o = ((S.nv && S.nv.out) || OUTILS_DONNES)[S.v];   // le jardin (niveaux.js) peut donner ses outils plus tôt
    if (o && !S.am.includes("o:" + o)) S.am.push("o:" + o);
    if (((S.nv && S.nv.rec) || VAGUES_RECOMPENSE).includes(S.v)) return true;
    ev("vagueFinie", { v: S.v });
    S.v++; S.ph = "prepa"; S.tPhase = 12; S.choix = []; S.votes = {};
    return false;
  }
  function apresPose(S, p) { if (S.eco) S.eco.neuves = S.eco.neuves.filter(k => k !== p.k); }

  // ---------------------------------------------------------------- monstres d'élite et boss en trois phases
  function nouveau(S, m) {
    const def = MONSTRES[m.k];
    const [des, taux] = (S.nv && S.nv.elite) || [6, 0.06];   // dès quelle vague, et chance en plus par vague (réglé par jardin)
    if (def.boss || m.k === "nains" || S.v < des) return;
    if (Math.random() < Math.min(0.42, taux * (S.v - des + 1))) { m.elite = true; m.pv = m.pvMax = Math.round(m.pvMax * 2); }
  }
  function renfort(S, liste) {
    liste.forEach(([k, n]) => { for (let i = 0; i < n; i++) { const m = ajouterMonstre(k, Math.floor(Math.random() * LIGNES), 9.25 + Math.random() * 1.5); nouveau(S, m); } });
  }
  function pas(S) {
    const b = S.monstres.find(m => MONSTRES[m.k].boss);
    if (!b) return;
    const f = b.pv / b.pvMax;
    if (S.eco.boss === 0 && f < 0.66) { S.eco.boss = 1; ev("bandeau", { txt: "Le Grand Limaçon appelle sa horde !", rouge: true }); renfort(S, [["nains", 6], ["limacons", 2], ["pourrifruits", 3]]); }
    if (S.eco.boss === 1 && f < 0.33) { S.eco.boss = 2; b.rage = true; ev("bandeau", { txt: "Il enrage : tout le jardin attaque !", rouge: true }); renfort(S, [["tondeurs", 3], ["epouvantards", 2], ["tuyaux", 2]]); }
  }

  // ---------------------------------------------------------------- choix : 2 options, sans graine ni palier
  if (typeof Rogue !== "undefined") {   // Rogue = const globale (pas sur window)
    const tirer = Rogue.tirerChoix, relancer = Rogue.relancer;
    Rogue.tirerChoix = function (S, base) {
      if (!S.eco) return tirer(S, base);
      const opts = [];
      for (let i = 0; i < 8 && opts.length < 2; i++)
        for (const o of tirer(S, [])) if (opts.length < 2 && o.ty !== "graine" && o.ty !== "palier" && !opts.some(x => x.ty === o.ty && x.k === o.k)) opts.push(o);
      return opts;
    };
    Rogue.relancer = function (S, base) {
      const avant = S && S.rg ? S.rg.rl : 0;
      relancer(S, base);
      if (S && S.eco && S.rg.rl !== avant) S.choix = Rogue.tirerChoix(S, []);
    };
  }

  // ---------------------------------------------------------------- vue (envoyée à l'invité)
  function vue(S) {
    if (!S.eco) return null;
    const cm = {};
    S.deb.forEach(k => { cm[k] = coutMonter(S, k); });
    return { pl: S.plantes.length, mx: places(S), cp: coutPlace(S), cm, ne: S.eco.neuves };
  }

  // ---------------------------------------------------------------- dessin (cases de combo, ★ des espèces, 👑 des élites)
  function dessiner(ctx, vue_, V, carte, px, py, CEL, t, couche) {
    if (!V || !V.eco) return;

    const prises = new Set(vue_.P.map(p => p.c + "," + p.l));
    // indice de combo : cases libres collées à une plante partenaire de la carte tenue
    if (couche !== "haut" && carte && PLANTES[carte]) {
      const parts = COMBOS.filter(c => c.a === carte || c.b === carte).map(c => c.a === carte ? c.b : c.a);
      const cases = new Set();
      vue_.P.filter(p => parts.includes(p.k)).forEach(p => [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dl]) => {
        const c = p.c + dc, l = p.l + dl;
        if (c >= 0 && c < COLS && l >= 0 && l < LIGNES && !prises.has(c + "," + l)) cases.add(c + "," + l);
      }));
      const a = 0.3 + 0.15 * Math.sin(t * 5);
      ctx.save();
      ctx.font = `${Math.round(CEL * 0.34)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      cases.forEach(s => {
        const [c, l] = s.split(",").map(Number);
        ctx.fillStyle = `rgba(120,255,140,${a})`; ctx.fillRect(px(c) + 3, py(l) + 3, CEL - 6, CEL - 6);
        ctx.lineWidth = 3; ctx.strokeStyle = `rgba(200,255,120,${0.55 + a})`; ctx.strokeRect(px(c) + 4, py(l) + 4, CEL - 8, CEL - 8);
        if (window.ObjetsFx && ObjetsFx.maillons) ObjetsFx.maillons(ctx, px(c) + CEL / 2, py(l) + CEL / 2, CEL * 0.34);
        else { ctx.fillStyle = "#fff"; ctx.fillText("+", px(c) + CEL / 2, py(l) + CEL / 2); }
      });
      ctx.restore();
    }
    if (couche === "sol") return;   // le reste par-dessus les plantes et les monstres
    const pal = (V.rg && V.rg.pal) || {};
    ctx.save();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // ★ sous les plantes des espèces montées ; avec la carte ⬆ : le prix de la ★ suivante au-dessus de chaque espèce
    vue_.P.forEach(p => {
      const n = pal[p.k] || 0, x = px(p.c) + CEL / 2;
      if (n) {
        ctx.font = `bold ${Math.round(CEL * 0.17)}px sans-serif`;
        ctx.lineWidth = 3; ctx.strokeStyle = "rgba(60,40,0,.85)"; ctx.strokeText("★".repeat(n), x, py(p.l) + CEL * 0.97);
        ctx.fillStyle = "#ffd54a"; ctx.fillText("★".repeat(n), x, py(p.l) + CEL * 0.97);
      }
      if (carte === "monter") {
        const c = (V.eco.cm || {})[p.k];
        const txt = c ? "▲ " + c : p.k === "tournesol" ? "–" : "max";
        ctx.font = `900 ${Math.round(CEL * 0.19)}px sans-serif`;
        ctx.lineWidth = 4; ctx.strokeStyle = "rgba(60,40,0,.9)"; ctx.strokeText(txt, x, py(p.l) + CEL * 0.1);
        ctx.fillStyle = c && V.n >= c ? "#ffe27a" : "#ff8a7a"; ctx.fillText(txt, x, py(p.l) + CEL * 0.1);
      }
    });
    // couronne des élites
    ctx.font = `${Math.round(CEL * 0.26)}px sans-serif`;
    vue_.M.forEach(m => { if (!m.elite) return; const yy = py(m.l) + CEL * 0.02 + Math.sin(t * 4 + m.id) * 2; if (window.ObjetsFx) ObjetsFx.couronne(ctx, px(m.x), yy, CEL * 0.3); else ctx.fillText("★", px(m.x), yy); });
    ctx.restore();
  }

  return { init, depart, places, coutPlace, placeRefus, acheterPlace, coutMonter, monter, finDeVague, apresPose, nouveau, pas, vue, dessiner };
})();
