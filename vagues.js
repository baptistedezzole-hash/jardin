// Jardin à deux : les vagues, le rythme de la saison et l'annonce de la vague qui arrive.
// Données : MENACE, VAGUES_THEMES, SAISON (donnees.js). Branché dans jeu.js par de petits appels « if (window.Vagues) … ».
// Tout ce qui touche à la simulation prend S en paramètre ; l'annonce à l'écran lit seulement la vue V (hôte comme invité).
window.Vagues = (function () {
  "use strict";
  const hasard = (a, b) => a + Math.random() * (b - a);
  const pioche = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function melange(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---------------------------------------------------------------- le programme de la saison
  // Tiré une fois par partie : un thème par vague, jamais deux fois la même famille de thème.
  function tirerPlan() {
    const themes = [null], prises = new Set();
    for (let v = 1; v <= NB_VAGUES; v++) {
      const libres = SAISON[v].pool.filter(id => !themes.includes(id) && !(VAGUES_THEMES[id].fam && prises.has(VAGUES_THEMES[id].fam)));
      const id = pioche(libres.length ? libres : SAISON[v].pool);
      themes.push(id);
      if (VAGUES_THEMES[id].fam) prises.add(VAGUES_THEMES[id].fam);
    }
    return { themes, chaude: Math.floor(Math.random() * LIGNES) };
  }
  function plan(S) { if (!S.vg) S.vg = tirerPlan(); return S.vg; }
  function theme(S, v) { const id = plan(S).themes[v]; return id ? VAGUES_THEMES[id] : null; }

  // ---------------------------------------------------------------- composer une vague
  function tireurDeLignes(mode, chaude) {
    let sac = [];
    const remplir = () => {
      if (mode === "milieu") sac = melange([1, 2, 3]);
      else if (mode === "bords") sac = melange([0, 0, 0, LIGNES - 1, LIGNES - 1, LIGNES - 1, 1 + Math.floor(Math.random() * (LIGNES - 2))]);
      else { sac = []; for (let l = 0; l < LIGNES; l++) sac.push(l); sac.push(chaude); melange(sac); }   // une ligne « chaude » reçoit le double
    };
    return () => { if (!sac.length) remplir(); return sac.pop(); };
  }

  function preparer(S, v) {
    const cr = SAISON[v], th = theme(S, v);
    const types = th.types.concat(cr.plus || []);
    const sac = [];
    types.forEach(([k, poids]) => { for (let i = 0; i < poids; i++) sac.push(k); });
    const budget = Rogue.nbMonstres(S, cr.budget * (th.bud || 1));
    const ligne = tireurDeLignes(th.lignes || "toutes", plan(S).chaude);
    let file = [], depense = 0;
    while (depense < budget - 0.35) {
      const k = pioche(sac);
      if (k === "nains") { const l = ligne(); for (let i = 0; i < 3; i++) file.push({ k, l, dx: i * 0.45 }); depense += 3 * MENACE.nains; }
      else { file.push({ k, l: ligne(), dx: 0 }); depense += MENACE[k] || 1; }
    }
    // au début de la partie : les monstres faibles d'abord
    if (v <= 2) file.sort((x, y) => (x.k === "pourrifruits" ? 0 : 1) - (y.k === "pourrifruits" ? 0 : 1));

    // le rythme : des arrivées étalées, puis un ou deux assauts (monstres groupés)
    const nA = cr.assauts || 1;
    const nGrosse = Math.max(3, Math.round(file.length * (nA > 1 ? 0.22 : 0.3)));
    const duree = (28 + 7 * v) * (th.etal || 1);   // 06/12 : vagues plus longues (partie de 20-30 min)
    const calmes = Math.max(1, file.length - nGrosse * nA);
    const pas = duree / calmes;
    const milieu = nA > 1 ? Math.floor(calmes / 2) : -1;   // le premier assaut tombe au milieu des arrivées calmes
    let t = v === 1 ? 2 : 1, i = 0, calme = 0;
    const groupe = (marque) => {
      t += 5;
      for (let n = 0; n < nGrosse && i < file.length; n++, i++) { const f = file[i]; if (n === 0) Object.assign(f, marque); f.t = t + hasard(0, 5); }
      t += 6;
    };
    while (i < file.length) {
      if (calme === milieu) { groupe({ msg: cr.drapeau ? "Premier assaut !" : "Ça se bouscule !" }); calme++; continue; }
      if (file.length - i <= nGrosse) { groupe({ grosse: true }); break; }
      const f = file[i]; f.t = t;
      if (!(f.k === "nains" && file[i + 1] && file[i + 1].k === "nains" && file[i + 1].l === f.l)) t += pas * hasard(0.7, 1.3);
      i++; calme++;
    }
    if (cr.boss === 2) { file.push({ k: "boss", l: 1, dx: 0, t: t + 3 }); file.push({ k: "boss", l: 3, dx: 0.6, t: t + 9 }); }   // le grand nid : deux boss
    else if (cr.boss) file.push({ k: "boss", l: 2, dx: 0, t: t + 3 });
    S.file = file.sort((x, y) => x.t - y.t); S.tVague = 0; S.totalVague = file.length; S.sortis = 0; S.grosse = false;
  }

  // ---------------------------------------------------------------- textes
  function titre(S) {
    const th = theme(S, S.v), cr = SAISON[S.v];
    if (!th) return "Vague " + S.v;
    if (cr.boss || S.v === NB_VAGUES) return "Dernière vague !";
    if (cr.drapeau) return "Vague drapeau !";
    return "Vague " + S.v + " : " + th.nom;
  }
  // ce que l'invité a besoin de savoir : le thème de la vague en cours (ou à venir) et celui d'après
  function vue(S) { const p = plan(S); return { a: p.themes[S.v] || null, s: p.themes[S.v + 1] || null }; }

  // ---------------------------------------------------------------- anti-blocage (une vague ne doit jamais pouvoir durer sans fin)
  // 1) On ne plante pas sous un monstre ni juste sous son nez : il faut poser la plante une case plus loin.
  function caseInterdite(S, c, l) {
    for (const m of S.monstres) if (m.l === l && m.x > c - 0.3 && m.x < c + 1.25) return "un monstre est dessus";
    return null;
  }
  // 2) Un monstre qui mâche depuis très longtemps s'énerve : ses bouchées grossissent (couvre aussi les Tuyaux, qui tapent de loin).
  const RAGE_APRES = 30, RAGE_PAR_S = 0.12, RAGE_MAX = 12;
  function rage(m, dt) {
    if (m.k === "boss") return 1;
    m.tMange = (m.tMange || 0) + dt;
    return m.tMange <= RAGE_APRES ? 1 : Math.min(RAGE_MAX, 1 + (m.tMange - RAGE_APRES) * RAGE_PAR_S);
  }

  // ---------------------------------------------------------------- l'annonce à l'écran (lit seulement la vue V)
  let boite = null, cle = "", tCle = 0;
  const DUREE_PREPA = 6000;   // en préparation, l'annonce s'efface vite pour ne pas cacher le haut du jardin
  function style() {
    const st = document.createElement("style");
    st.textContent = `
#vgAnnonce { position: fixed; left: 50%; top: 50px; transform: translateX(-50%); z-index: 6; pointer-events: none; text-align: center;
  padding: 6px 16px 7px; border-radius: 14px; background: rgba(38,26,14,.78); border: 2px solid rgba(255,225,150,.55); color: #fdf3e2;
  font-weight: 700; font-size: 13px; line-height: 1.25; max-width: 62vw; box-shadow: 0 3px 10px rgba(0,0,0,.35); transition: opacity .35s; }
#vgAnnonce.cache { display: block !important; opacity: 0; }
#vgAnnonce.rec { position: absolute; left: max(12px, env(safe-area-inset-left)); top: 8px; transform: none; max-width: 270px; text-align: left;
  padding: 5px 12px 7px; background: rgba(38,26,14,.6); font-size: 12px; }
#vgAnnonce.rec b { font-size: 13.5px; }
#vgAnnonce.rec .frise { justify-content: flex-start; }
#vgAnnonce b { display: block; font-size: 15px; font-weight: 900; color: #ffe08a; }
#vgAnnonce.danger b { color: #ffb0a0; }
#vgAnnonce .frise { display: flex; justify-content: center; align-items: center; gap: 5px; margin-top: 5px; }
#vgAnnonce .frise i { width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,.22); display: block; }
#vgAnnonce .frise i.fait { background: #9be06a; }
#vgAnnonce .frise i.ici { background: #ffd54a; box-shadow: 0 0 0 3px rgba(255,213,74,.3); }
#vgAnnonce .frise i.drap { border-radius: 2px 7px 7px 2px; width: 12px; }
#vgAnnonce .frise i.boss { width: 14px; height: 14px; background: rgba(255,110,90,.55); }
#vgAnnonce .frise i.boss.ici { background: #ff6a55; box-shadow: 0 0 0 3px rgba(255,106,85,.3); }`;
    document.head.appendChild(st);
  }
  function majAnnonce() {
    if (typeof V === "undefined" || !V) return;
    if (!boite) {
      const scene = document.getElementById("scene") || document.body;
      style();
      boite = document.createElement("div"); boite.id = "vgAnnonce"; boite.className = "cache";
      scene.appendChild(boite);
    }
    const rec = V.ph === "recompense", prepa = V.ph === "prepa";
    const id = V.vg ? (rec ? V.vg.s : V.vg.a) : null, th = id ? VAGUES_THEMES[id] : null;
    const v = rec ? V.v + 1 : V.v, cr = SAISON[v];
    const k = (rec ? "r" : prepa ? "p" : "-") + v + (id || "");
    if (k === cle) { if (prepa && boite.className !== "cache" && Date.now() - tCle > DUREE_PREPA) boite.className = "cache"; return; }
    cle = k; tCle = Date.now();
    if (!th || !cr || (!rec && !prepa)) { boite.className = "cache"; return; }
    // sur l'écran de récompense : en haut à gauche du voile (sans rien décaler) ; en préparation : sous le HUD
    const ecran = document.getElementById("ecranRecompense"), sous = ecran && ecran.querySelector(".sous");
    const parent = rec && sous ? ecran : (document.getElementById("scene") || document.body);
    if (rec && sous) { if (boite.previousElementSibling !== sous) sous.after(boite); }
    else if (boite.parentNode !== parent) parent.appendChild(boite);
    let frise = "";
    for (let n = 1; n <= NB_VAGUES; n++) frise += `<i class="${n < v ? "fait" : n === v ? "ici" : ""}${SAISON[n].drapeau ? " drap" : ""}${SAISON[n].boss ? " boss" : ""}"></i>`;
    const quand = rec ? "Ensuite" : "Vague " + v;
    boite.innerHTML = `<b></b><span></span><div class="frise">${frise}</div>`;
    boite.firstChild.textContent = quand + " : " + th.nom;
    boite.children[1].textContent = th.txt;
    boite.className = (rec ? "rec" : "") + (cr.boss || cr.drapeau ? " danger" : "");
  }
  if (typeof document !== "undefined") setInterval(() => { try { majAnnonce(); } catch (e) { /* l'annonce ne doit jamais gêner le jeu */ } }, 250);

  return { preparer, titre, vue, caseInterdite, rage, plan, theme };
})();
