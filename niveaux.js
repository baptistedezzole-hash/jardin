// Jardin à deux — les niveaux (06/12) : une vraie progression, comme Plants vs Zombies.
// - 8 jardins qui se débloquent l'un après l'autre, chacun avec SA nouveauté (monstre, règle, boss…).
// - Parties courtes (6 à 10 vagues) qui montent vraiment, avec un gros moment à la fin.
// - Étoiles : ★ gagné, ★★ gagné avec au moins 3 cœurs, ★★★ sans perdre un seul cœur. Gardées dans le téléphone.
// - Fin de partie : étoiles gagnées, jardin débloqué, « Jardin suivant » et la carte des jardins (au lieu d'un simple « Rejouer »).
// Coop : l'hôte choisit le jardin, son id part dans la vue (V.nv) et l'invité applique la même saison chez lui.
// Branché SANS réécrire jeu.js : on enveloppe des fonctions globales (chargé après banger.js). Simulation = S (hôte, solo).
window.Niveaux = (function () {
  "use strict";
  if (typeof nouvelleSim !== "function") return null;

  const C = (pool, budget, o) => Object.assign({ pool, budget }, o || {});
  const ORDRE = ["drosera", "rose", "dionee", "chardon", "nepenthes", "lavande", "souci"];   // même ordre qu'economie.js
  // dv = « vagues d'avance » pour la vie des monstres (×1,18 par vague) ; pv = × de vie ; deb = plantes en plus dès le départ
  // rec = vagues suivies d'un choix de trouvaille ; out = outils donnés (fin de vague n) ; elite = [dès la vague, chance par vague]
  const LISTE = [
    { id: "potager", ic: "img/p-tournesol.png", nom: "Le potager", neuf: "Le premier jardin : 6 vagues, un grand assaut à la fin.",
      dv: 0, pv: 1, deb: 0, nectar: 200, rec: [2, 4], out: { 0: "essaim", 3: "brouette" }, elite: [99, 0],
      saison: [C(["eclaireurs"], 4), C(["maraudeurs"], 6.5), C(["compost", "baveux"], 10), C(["ruee", "bords", "nuee"], 14),
        C(["drapeau"], 19, { assauts: 2, drapeau: true }), C(["assaut"], 26, { assauts: 2, plus: [["tondeurs", 1]] })] },
    { id: "verger", ic: "img/m-pourrifruits.png", nom: "Le verger", neuf: "Le Grand Limaçon arrive pour la première fois !",
      dv: 2, pv: 1, deb: 1, nectar: 250, rec: [2, 4, 6], out: { 0: "essaim", 2: "brouette", 5: "arrosoir" }, elite: [6, 0.08],
      saison: [C(["maraudeurs"], 6), C(["compost", "baveux"], 9), C(["ruee", "nuee"], 13), C(["drapeau"], 18, { assauts: 2, drapeau: true }),
        C(["costauds", "ruee2"], 24), C(["assaut"], 30, { assauts: 2 }), C(["bossMeute", "bossGarde"], 22, { boss: true })] },
    { id: "mare", ic: "img/m-tuyaux.png", nom: "La mare", neuf: "Champitoux et Tuyaux-serpents : ils endorment et arrosent vos plantes.",
      dv: 3.5, pv: 1, deb: 2, nectar: 275, rec: [2, 4, 6], out: { 0: "essaim", 2: "brouette", 4: "arrosoir" }, elite: [5, 0.08],
      saison: [C(["maraudeurs", "compost"], 7), C(["spores"], 10), C(["arroseurs"], 14), C(["drapeau"], 19, { assauts: 2, drapeau: true, plus: [["champitoux", 1], ["tuyaux", 1]] }),
        C(["spores", "arroseurs"], 26, { plus: [["tondeurs", 1]] }), C(["assaut"], 31, { assauts: 2 }), C(["bossFoule"], 24, { boss: true })] },
    { id: "sous-bois", ic: "img/m-champitoux.png", nom: "Le sous-bois", neuf: "La nuit : le ciel ne donne que la moitié du nectar. Les tournesols comptent !",
      dv: 4.5, pv: 1, deb: 3, nectar: 300, nuit: true, rec: [2, 4, 6], out: { 0: "essaim", 2: "brouette", 4: "arrosoir" }, elite: [5, 0.09],
      saison: [C(["maraudeurs", "baveux"], 8), C(["ronces"], 11), C(["costauds"], 15), C(["drapeau"], 20, { assauts: 2, drapeau: true, plus: [["ronceurs", 1]] }),
        C(["ronces", "spores"], 27, { plus: [["epouvantards", 1]] }), C(["costauds", "bords2"], 32, { assauts: 2 }), C(["bossGarde"], 26, { boss: true })] },
    { id: "decharge", ic: "img/m-compostins.png", nom: "La décharge", neuf: "Des rochers bloquent des cases : il faut repenser le jardin.",
      dv: 5.5, pv: 1, deb: 3, nectar: 300, rochers: 6, rec: [2, 4, 6], out: { 0: "essaim", 1: "brouette", 3: "arrosoir" }, elite: [4, 0.09],
      saison: [C(["maraudeurs", "nuee"], 6), C(["arroseurs"], 11), C(["ruee", "bords"], 16), C(["drapeau"], 21, { assauts: 2, drapeau: true, plus: [["tuyaux", 1]] }),
        C(["ruee2", "arroseurs"], 27), C(["costauds", "bords2"], 32, { plus: [["tondeurs", 1]] }), C(["assaut"], 36, { assauts: 2 }), C(["bossMeute"], 28, { boss: true })] },
    { id: "tempete", ic: "img/o-rafale.png", nom: "La tempête", neuf: "Le vent pousse les monstres : plus rapides, et des élites couronnées très tôt.",
      dv: 5, pv: 1, deb: 4, nectar: 325, vent: 1.18, rec: [2, 4, 6], out: { 0: "essaim", 1: "brouette", 3: "arrosoir" }, elite: [2, 0.07],
      saison: [C(["ruee"], 6), C(["nuee", "bords"], 13), C(["spores", "ronces"], 17), C(["drapeau"], 22, { assauts: 2, drapeau: true, plus: [["tondeurs", 1]] }),
        C(["ruee2"], 28), C(["arroseurs", "bords2"], 33, { plus: [["epouvantards", 1]] }), C(["assaut"], 37, { assauts: 2 }), C(["bossMeute", "bossFoule"], 30, { boss: true })] },
    { id: "nid", ic: "img/m-limacons.png", nom: "Le grand nid", neuf: "DEUX Grands Limaçons à la dernière vague. Bon courage.",
      dv: 6, pv: 1, deb: 4, nectar: 350, rec: [2, 4, 6], out: { 0: "essaim", 1: "brouette", 3: "arrosoir" }, elite: [3, 0.08],
      saison: [C(["maraudeurs", "baveux"], 7), C(["costauds"], 14), C(["spores", "arroseurs"], 18), C(["drapeau"], 23, { assauts: 2, drapeau: true, plus: [["limacons", 1]] }),
        C(["ronces", "ruee2"], 29), C(["costauds", "bords2"], 34, { plus: [["epouvantards", 1]] }), C(["assaut"], 38, { assauts: 2 }), C(["bossGarde", "bossFoule"], 30, { boss: 2 })] },
    { id: "rempart", ic: "img/ui/blason-fleur.png", nom: "Le dernier rempart", neuf: "Tout à la fois : rochers, nuit, vent, élites et deux boss. Le vrai défi.",
      dv: 6, pv: 1.1, deb: 5, nectar: 400, rochers: 4, nuit: true, vent: 1.1, rec: [2, 4, 6, 7], out: { 0: "essaim", 1: "brouette", 2: "arrosoir" }, elite: [2, 0.07],
      saison: [C(["maraudeurs", "nuee"], 7), C(["ruee", "bords"], 12), C(["spores", "ronces", "arroseurs"], 18), C(["costauds", "ruee2"], 23),
        C(["drapeau"], 28, { assauts: 2, drapeau: true, plus: [["epouvantards", 1]] }), C(["spores", "ronces", "arroseurs"], 33, { plus: [["tondeurs", 1]] }),
        C(["costauds", "bords2"], 37, { plus: [["epouvantards", 1]] }), C(["assaut", "spores", "arroseurs"], 44, { assauts: 2, plus: [["limacons", 1]] }),
        C(["bossGarde", "bossMeute", "bossFoule"], 32, { boss: 2 })] },
  ];
  const PAR_ID = Object.fromEntries(LISTE.map((n, i) => [n.id, Object.assign(n, { i })]));

  // ---------------------------------------------------------------- progression gardée dans le téléphone
  const CLE = "jardin-niveaux-v1";
  function lire() { try { const p = JSON.parse(localStorage.getItem(CLE) || "{}"); return { e: p.e || {}, choisi: p.choisi || "potager" }; } catch (e) { return { e: {}, choisi: "potager" }; } }
  function ecrire(p) { try { localStorage.setItem(CLE, JSON.stringify(p)); } catch (e) {} }
  let prog = lire();
  const etoiles = (id) => prog.e[id] || 0;
  const ouvert = (i) => i === 0 || etoiles(LISTE[i - 1].id) > 0 || new URLSearchParams(location.search).has("tous");
  function noter(id, n) { prog = lire(); const avant = prog.e[id] || 0; if (n > avant) { prog.e[id] = n; ecrire(prog); } return n > avant; }

  // ---------------------------------------------------------------- appliquer un jardin (hôte ET invité : même saison, même nombre de vagues)
  let courant = PAR_ID[prog.choisi] && ouvert(PAR_ID[prog.choisi].i) ? PAR_ID[prog.choisi] : LISTE[0];
  function appliquer(id) {
    const n = PAR_ID[id] || LISTE[0];
    courant = n;
    SAISON.length = 0; SAISON.push(null); n.saison.forEach(c => SAISON.push(c));
    NB_VAGUES = n.saison.length;
    return n;
  }
  function choisir(id) {
    if (!PAR_ID[id] || !ouvert(PAR_ID[id].i)) return false;
    appliquer(id); prog = lire(); prog.choisi = id; ecrire(prog); majBouton();
    return true;
  }
  appliquer(courant.id);

  // ---------------------------------------------------------------- branchements sur la simulation
  const _nouvelleSim = nouvelleSim;
  nouvelleSim = function (f) {
    const n = appliquer(courant.id);
    const s = _nouvelleSim(f);
    s.nv = { id: n.id, rec: n.rec, out: n.out, elite: n.elite, places: n.deb };
    s.nectar += n.nectar - 200;
    ORDRE.filter(k => !s.deb.includes(k)).slice(0, n.deb).forEach(k => s.deb.push(k));
    if (n.rochers) {   // rochers = racines qui ne partent jamais (jamais sur la colonne de la maison ni deux sur la même ligne)
      const lignes = []; for (let l = 0; l < LIGNES; l++) lignes.push(l);
      lignes.sort(() => Math.random() - 0.5);
      s.racines = [];
      for (let i = 0; i < n.rochers; i++) s.racines.push({ c: 1 + Math.floor(Math.random() * (COLS - 2)), l: lignes[i % LIGNES], fin: 1e9, g: 0, roc: true });
    }
    s.coeurs0 = s.coeurs;
    return s;
  };
  // vie des monstres : chaque jardin part de plus haut
  const _pvMonstre = pvMonstre;
  // la difficulté du jardin monte AU FIL de la partie : début doux (on a le temps de s'installer), fin très dure
  pvMonstre = function (k) {
    const n = courant, f = NB_VAGUES > 1 && S ? Math.min(1, (S.v - 1) / (NB_VAGUES - 1)) : 1;
    return Math.round(_pvMonstre(k) * Math.pow(n.pv, f) * Math.pow(1.18, n.dv * f));
  };
  // nuit : le ciel donne moitié moins de nectar
  const _gagner = gagnerNectarTemps;
  gagnerNectarTemps = function (dt) { _gagner(S && S.nv && courant.nuit ? dt * 0.5 : dt); };
  // tempête : monstres plus rapides
  if (typeof Rogue !== "undefined") {
    const _vit = Rogue.vitesse;
    Rogue.vitesse = function (s, m) { const f = _vit(s, m); return s && s.nv && courant.vent ? f * courant.vent : f; };
  }
  // fin : étoiles et déblocage
  const _finir = finir;
  finir = function (gagne) {
    _finir(gagne);
    if (!S || !S.nv) return;
    const e = !gagne ? 0 : S.coeurs >= (S.coeurs0 || 5) ? 3 : S.coeurs >= 3 ? 2 : 1;
    const avant = etoiles(S.nv.id), dejaOuvert = courant.i + 1 < LISTE.length && ouvert(courant.i + 1);
    const mieux = e ? noter(S.nv.id, e) : false;
    S.nv.res = { e, avant, mieux, debloque: e && !dejaOuvert && LISTE[courant.i + 1] ? LISTE[courant.i + 1].id : null };
  };
  const _vue = construireVue;
  construireVue = function () { const v = _vue(); if (S && S.nv) v.nv = { id: S.nv.id, res: S.nv.res || null }; return v; };
  // invité : applique le jardin de l'hôte (saison + nombre de vagues) avant d'afficher
  const _recevoirEtat = recevoirEtat;
  recevoirEtat = function (e) {
    if (e && e.nv && e.nv.id && e.nv.id !== courant.id) appliquer(e.nv.id);
    _recevoirEtat(e);
    if (e && e.nv && e.nv.res && e.nv.res.e) noter(e.nv.id, e.nv.res.e);   // l'invité garde aussi ses étoiles
  };

  // ---------------------------------------------------------------- rochers : dessinés au sol (ce sont des racines qui ne partent jamais)
  function dessinerRocher(ctx, x, y, cel, graine) {
    const R = (i) => { const s = Math.sin(graine * 12.9898 + i * 78.233) * 43758.5453; return s - Math.floor(s); };
    const w = cel * 0.4, h = cel * 0.3, cy = y - h * 0.55;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.ellipse(x, y - cel * 0.04, w * 1.05, h * 0.32, 0, 0, 7); ctx.fill();
    ctx.beginPath();
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI, k = 0.82 + R(i) * 0.25;
      const px_ = x + Math.cos(a) * w * k, py_ = cy + Math.sin(a) * h * k * 1.15;
      i ? ctx.lineTo(px_, py_) : ctx.moveTo(px_, py_);
    }
    ctx.quadraticCurveTo(x + w * 0.5, y - cel * 0.02, x, y - cel * 0.03);
    ctx.quadraticCurveTo(x - w * 0.5, y - cel * 0.02, x - w * 0.86, cy);
    const g = ctx.createRadialGradient(x - w * 0.35, cy - h * 0.5, cel * 0.03, x, cy, w * 1.1);
    g.addColorStop(0, "#c9c2b2"); g.addColorStop(0.55, "#8e877a"); g.addColorStop(1, "#57524a");
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(2, cel * 0.03); ctx.strokeStyle = "#3a352e"; ctx.stroke();
    ctx.strokeStyle = "rgba(50,45,38,.7)"; ctx.lineWidth = Math.max(1.5, cel * 0.018);
    ctx.beginPath(); ctx.moveTo(x + w * (0.1 + R(20) * 0.2), cy - h * 0.7); ctx.lineTo(x + w * 0.05, cy - h * 0.2); ctx.lineTo(x + w * 0.3, cy + h * 0.1); ctx.stroke();
    ctx.fillStyle = "rgba(120,170,70,.85)";   // un peu de mousse
    ctx.beginPath(); ctx.ellipse(x - w * 0.35, cy - h * 0.55, w * 0.22, h * 0.14, -0.3, 0, 7); ctx.fill();
    ctx.restore();
  }
  if (window.Eco) {
    const _dess = Eco.dessiner;
    Eco.dessiner = function (ctx, vue_, V_, carte_, px, py, CEL, t, couche) {
      if (couche === "sol") try { (vue_.R || []).forEach(r => { if (r.t > 1e5) dessinerRocher(ctx, px(r.c + 0.5), py(r.l) + CEL * 0.9, CEL, r.c * 7 + r.l * 13 + 1); }); } catch (e) {}
      return _dess.apply(this, arguments);
    };
  }

  // ---------------------------------------------------------------- écran : bouton du jardin (menu) et carte des jardins
  const st = document.createElement("style");
  st.textContent = `
.nvBouton { display: flex; align-items: center; gap: 10px; width: 100%; box-sizing: border-box; padding: 8px 14px; border-radius: 16px; cursor: pointer;
  background: rgba(38,26,14,.55); border: 2px solid rgba(255,225,150,.55); color: #fdf3e2; font: inherit; font-weight: 800; font-size: 15px; text-align: left; }
.nvBouton .ic { width: 40px; height: 40px; object-fit: contain; flex: none; filter: drop-shadow(0 2px 1px rgba(0,0,0,.4)); } .nvBouton .nm { flex: 1; } .nvBouton .nm small { display: block; font-size: 11px; opacity: .8; font-weight: 700; }
.nvBouton .et, .nvCarte .et { color: #ffd54a; letter-spacing: 1px; text-shadow: 0 1px 0 rgba(60,40,0,.8); }
#nvCarte { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;
  background: rgba(30,45,18,.92); padding: 12px; box-sizing: border-box; }
#nvCarte.cache { display: none; }
#nvCarte h2 { margin: 0; font-size: 24px; color: #fff7d6; text-shadow: 0 2px 0 #3b2a14; }
#nvCarte .grille { display: grid; grid-template-columns: repeat(4, minmax(120px, 170px)); gap: 10px; max-height: 74vh; overflow: auto; padding: 4px; }
.nvCarte { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 8px 8px; border-radius: 16px; cursor: pointer; font: inherit;
  background: linear-gradient(#5b4426, #3e2d18); border: 3px solid rgba(255,225,150,.45); color: #fdf3e2; box-shadow: 0 4px 0 #24190b; }
.nvCarte .ic { width: 54px; height: 54px; object-fit: contain; filter: drop-shadow(0 2px 1px rgba(0,0,0,.45)); } .nvCarte b { font-size: 14px; } .nvCarte small { font-size: 10.5px; opacity: .85; line-height: 1.2; text-align: center; min-height: 26px; }
.nvCarte .num { position: absolute; top: 4px; left: 8px; font-size: 11px; opacity: .7; font-weight: 900; }
.nvCarte.ici { border-color: #ffd54a; box-shadow: 0 0 0 3px rgba(255,213,74,.35), 0 4px 0 #24190b; }
.nvCarte.ferme { filter: grayscale(1) brightness(.55); cursor: default; }
/* cadenas dessiné en CSS (anse + corps doré), pas d'emoji */
.nvCarte.ferme::before { content: ""; position: absolute; top: 6px; right: 12px; width: 10px; height: 9px; border: 3px solid #e9c46a; border-bottom: 0; border-radius: 8px 8px 0 0; }
.nvCarte.ferme::after { content: ""; position: absolute; top: 16px; right: 8px; width: 22px; height: 16px; border-radius: 4px; background: radial-gradient(circle at 50% 45%, #5a3d12 0 2.5px, transparent 3px), linear-gradient(#ffe08a, #c9962e); box-shadow: 0 2px 0 #6b4a14; }
#nvCarte .fermer { background: none; border: 0; color: #fdf3e2; font: inherit; font-weight: 800; text-decoration: underline; cursor: pointer; }
#nvFin { display: flex; flex-direction: column; align-items: center; gap: 4px; }
#nvFin .ligne { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; justify-content: center; }
#nvFin .et { font-size: 28px; line-height: 1; color: #ffd54a; letter-spacing: 3px; text-shadow: 0 2px 0 rgba(60,40,0,.85); }
#ecranFin .gros.nvMini { min-width: 0 !important; width: 64px; padding: 4px !important; display: grid; grid-template-columns: 1fr 1fr; gap: 1px; place-items: center; }
#ecranFin .gros.nvMini img { width: 24px; height: 24px; object-fit: contain; filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
#ecranFin #btNvSuivant img, #nvFin .neuf img { height: 1.6em; vertical-align: middle; margin-right: 6px; filter: drop-shadow(0 1px 1px rgba(0,0,0,.5)); }
#scene #ecranFin.nv-suite #btRejouer { font-size: 16px; padding: 10px 16px; min-width: 0; animation: none; }
#scene #ecranFin.nv-suite .finBoutons { gap: 10px; }
#scene #ecranFin.nv-suite .finBoutons .gros { min-width: 0; }
#ecranFin #btNvSuivant { font-size: 20px; padding: 10px 22px; animation: uiBat 1.5s ease-in-out 1.2s infinite; }
#nvFin .et i { font-style: normal; color: rgba(255,255,255,.25); }
#nvFin .neuf { font-weight: 900; color: #b8ff8a; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
#nvFin .attente { font-weight: 700; color: #fdf3e2; opacity: .85; font-size: 13px; }
.nvBoutonsFin { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
.nvBoutonsFin .gros { min-height: 52px; }
#ecranFin .gros.carte { background: linear-gradient(#8a6a3c, #5e4524); box-shadow: 0 4px 0 #3b2a14; }
@media (max-height: 430px) { #nvCarte .grille { grid-template-columns: repeat(4, minmax(110px, 160px)); gap: 7px; } .nvCarte .ic { width: 40px; height: 40px; } .nvCarte small { display: none; } }`;
  document.head.appendChild(st);
  const et = (n) => "★".repeat(n) + "☆".repeat(3 - n);

  let bouton = null;
  function majBouton() {
    if (!bouton) return;
    bouton.innerHTML = `<img class="ic" alt="" src="${courant.ic}"><span class="nm">Jardin ${courant.i + 1} : ${courant.nom}<small>${courant.saison.length} vagues · changer de jardin ▸</small></span><span class="et">${et(etoiles(courant.id))}</span>`;
  }
  function installerBouton() {
    const menu = document.getElementById("menuPrincipal");
    if (!menu || bouton) return;
    bouton = document.createElement("button"); bouton.className = "nvBouton"; bouton.id = "btNiveau";
    bouton.onclick = () => ouvrirCarte();
    menu.insertBefore(bouton, menu.firstChild);
    majBouton();
  }

  let carte = null, apresChoix = null;
  function ouvrirCarte(suite) {
    apresChoix = suite || null;
    prog = lire();
    if (!carte) {
      carte = document.createElement("div"); carte.id = "nvCarte"; carte.className = "cache";
      (document.getElementById("scene") || document.body).appendChild(carte);
    }
    let h = `<h2>Les jardins</h2><div class="grille">`;
    LISTE.forEach((n, i) => {
      const ok = ouvert(i);
      h += `<button class="nvCarte${ok ? "" : " ferme"}${n.id === courant.id ? " ici" : ""}" data-id="${n.id}"><span class="num">${i + 1}</span><img class="ic" alt="" src="${n.ic}"><b>${n.nom}</b>` +
        `<small>${ok ? n.neuf : "Gagnez le jardin d'avant"}</small><span class="et">${et(etoiles(n.id))}</span></button>`;
    });
    h += `</div><button class="fermer">Fermer</button>`;
    carte.innerHTML = h;
    carte.querySelectorAll(".nvCarte").forEach(b => b.onclick = () => {
      if (!choisir(b.dataset.id)) return;
      carte.classList.add("cache");
      if (apresChoix) apresChoix();
    });
    carte.querySelector(".fermer").onclick = () => carte.classList.add("cache");
    carte.classList.remove("cache");
  }

  // ---------------------------------------------------------------- écran de fin : étoiles, déblocage, suite
  const _majFin = majFin;
  majFin = function () {
    const deja = finFaite;
    _majFin();
    if (deja) return;
    try { finNiveau(); } catch (e) { console.warn("fin des niveaux", e); }
  };
  function finNiveau() {
    const fin = document.getElementById("ecranFin");
    if (!fin || !V.nv) return;
    const n = PAR_ID[V.nv.id] || courant, r = V.nv.res || { e: 0 };
    const gagne = V.fin === "gagne";
    const sous = document.getElementById("finSous");
    if (gagne && sous) sous.textContent = `${n.nom} : terminé !` + (r.e === 3 ? " Sans perdre un seul cœur !" : r.e === 2 ? " Pour ★★★ : ne perdez aucun cœur." : " Pour plus d'étoiles : gardez au moins 3 cœurs.");
    let b = document.getElementById("nvFin");
    if (!b) { b = document.createElement("div"); b.id = "nvFin"; }
    const stats = document.getElementById("finStats");
    if (stats && b.parentNode !== fin) stats.after(b);
    const suivant = LISTE[n.i + 1];
    // une seule ligne : étoiles + jardin débloqué (l'écran de fin est déjà bien rempli)
    let h = `<div class="ligne">` + (gagne ? `<span class="et">${"★".repeat(r.e)}<i>${"★".repeat(3 - r.e)}</i></span>` : "");
    if (r.debloque && PAR_ID[r.debloque]) h += `<span class="neuf">Nouveau jardin : <img alt="" src="${PAR_ID[r.debloque].ic}">${PAR_ID[r.debloque].nom} !</span>`;
    else if (gagne && r.mieux && r.avant) h += `<span class="neuf">Nouveau record d'étoiles !</span>`;
    h += `</div>`;
    if (mode === "invite") h += `<div class="attente">Ton ou ta partenaire choisit la suite.</div>`;
    b.innerHTML = h;
    // les boutons vont dans la rangée de boutons de la fin (celle de la serre) : Jardin suivant, Rejouer, carte, serre
    fin.querySelectorAll("#btNvSuivant, #btNvCarte").forEach(x => x.remove());
    const rj0 = document.getElementById("btRejouer"), rang = (rj0 && rj0.parentNode !== fin) ? rj0.parentNode : null;
    let rangNv = rang;
    if (!rangNv) { rangNv = document.createElement("div"); rangNv.className = "nvBoutonsFin"; b.appendChild(rangNv); }
    fin.classList.remove("nv-suite");
    if (mode !== "invite") {
      if (gagne && suivant && ouvert(suivant.i)) {
        const bs = document.createElement("button"); bs.className = "gros vert"; bs.id = "btNvSuivant"; bs.innerHTML = `<img alt="" src="${suivant.ic}">Jardin suivant`;
        rangNv.insertBefore(bs, rangNv.firstChild); fin.classList.add("nv-suite");
      }
      const bc = document.createElement("button"); bc.className = "gros carte nvMini"; bc.id = "btNvCarte"; bc.title = "Les jardins"; bc.innerHTML = LISTE.slice(0, 4).map(x => `<img alt="" src="${x.ic}">`).join("");   // 4 petits jardins = la carte
      if (rj0 && rj0.parentNode === rangNv) rj0.after(bc); else rangNv.appendChild(bc);
    }
    const bs = document.getElementById("btNvSuivant");
    if (bs) bs.onclick = () => { if (choisir(suivant.id)) rejouer(); };
    const bc = document.getElementById("btNvCarte");
    if (bc) bc.onclick = () => ouvrirCarte(() => rejouer());
    // « Rejouer » = rejouer CE jardin (plus clair)
    const rj = document.getElementById("btRejouer");
    if (rj && mode !== "invite") rj.textContent = gagne ? "Rejouer ce jardin" : "Réessayer";
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installerBouton); else installerBouton();
  setInterval(() => { try { installerBouton(); if (bouton) bouton.classList.toggle("cache", mode === "invite"); } catch (e) {} }, 1000);

  return { LISTE, appliquer, choisir, ouvrirCarte, get courant() { return courant; }, etoiles, ouvert };
})();
