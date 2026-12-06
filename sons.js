// Jardin à deux — sons et musique (Web Audio). Tout l'audio du jeu est ici.
// Branchement : jeu.js appelle Sons.ev(e) pour chaque événement de jeu (hôte et invité) ; le reste se fait tout seul
// (musique d'après l'état du jeu, clics de l'interface, bouton son). Rien ne plante si l'audio est bloqué ou absent.
// Les sons viennent de sons/pack.json et sons/musique.json (mp3 en base64, préparés par outils-dev/preparer_sons.py).
(function () {
  "use strict";

  // nom -> [volume, variation de hauteur (±), écart mini entre deux lectures (ms), priorité (1 = peut sauter, 3 = toujours)]
  const DEF = {
    planter: [0.9, 0.06, 60, 2], pelle: [0.8, 0.05, 80, 2], nectar: [0.55, 0.08, 140, 1],
    tir_acide: [0.42, 0.10, 90, 1], tir_epine: [0.38, 0.10, 80, 1], tir_lob: [0.5, 0.08, 120, 1],
    colle: [0.5, 0.08, 200, 1], soin: [0.4, 0.05, 900, 1], croc: [0.95, 0.06, 120, 2], gulp: [0.8, 0.08, 150, 2],
    impact_acide: [0.4, 0.12, 80, 1], impact_epine: [0.36, 0.12, 70, 1], splash: [0.6, 0.08, 120, 1],
    touche: [0.3, 0.14, 160, 1], mort: [0.62, 0.12, 110, 2], mort_boss: [1, 0, 1000, 3],
    mord: [0.45, 0.10, 260, 1], plante_mangee: [0.8, 0.05, 200, 2], gel: [0.7, 0.05, 300, 2], maison: [1, 0, 400, 3],
    vague: [0.85, 0, 1500, 3], grosse_vague: [0.9, 0, 1500, 3], boss: [1, 0, 3000, 3], nains: [0.75, 0.04, 1500, 2],
    combo: [0.8, 0.03, 250, 3], vague_finie: [0.85, 0, 1500, 3], recompense: [0.85, 0, 300, 3],
    victoire: [1, 0, 3000, 3], defaite: [1, 0, 3000, 3], clic: [0.5, 0.05, 50, 2],
    arrosoir: [0.85, 0, 500, 3], brouette: [0.85, 0, 500, 3], essaim: [0.85, 0, 500, 3],
  };
  const TIR = { sarracenie: "tir_acide", chardon: "tir_epine", nepenthes: "tir_lob" };
  const VOL_GENERAL = 0.8, VOL_BRUITS = 0.9, VOL_MUSIQUE = 0.34, VOIX_MAX = 14, CLE = "jardin.son";

  let ctx = null, sortie = null, busBruits = null, busMusique = null, sonde = null, mesure = null;
  let coupe = false, deverrouille = false;
  const brut = {};        // nom -> ArrayBuffer (mp3) en attente de décodage
  const tampons = {};     // nom -> AudioBuffer
  const boucles = {};     // nom de musique -> { debut, fin } (secondes dans le fichier)
  const dernier = {};     // nom -> instant (ms) de la dernière lecture
  const pistes = {};      // "calme" | "tendue" -> { src, gain }   (ancienne musique : secours si les couches manquent)
  let voix = 0, humeur = "", baisseJusqua = 0;
  const journal = [];
  // variantes : <nom>_2, _3, _4 (sons/variantes.json) ; une prise tirée au hasard, jamais deux fois la même de suite
  const familles = {};    // nom -> [noms des prises décodées, la référence comprise]
  const gainsVar = {};    // prise -> gain de rattrapage (même sonie que la référence)
  const dernierePrise = {};
  // musique en couches (sons/couches.json) : base, percu, lead d'un même morceau, lancées au même instant, même boucle
  const groupes = {};     // morceau -> [couches]
  const couches = {};     // couche -> { src, gain }
  let morceau = "", niveauMus = "", niveauDepuis = 0, secoursCharge = false;
  // gain de chaque couche selon l'intensité (calme = entre les vagues, legere = peu de monstres, dure = beaucoup / boss)
  const MIX = { calme: { base: 1, percu: 0, lead: 0.45 }, legere: { base: 1, percu: 0.75, lead: 0.6 }, dure: { base: 1, percu: 1, lead: 1 } };
  const FONDU_MONTE = 1.1, FONDU_BAISSE = 1.6;   // constantes de temps (s) : on monte assez vite, on se calme doucement

  try { coupe = localStorage.getItem(CLE) === "0"; } catch (e) { /* stockage interdit : son allumé */ }

  const compte = {};                                   // nom : [joués, écartés] depuis le chargement
  function noter(nom, joue, prise) { (compte[nom] || (compte[nom] = [0, 0]))[joue ? 0 : 1]++; journal.push(prise ?{ t: Math.round(performance.now()), nom, joue, prise } : { t: Math.round(performance.now()), nom, joue }); if (journal.length > 600) journal.shift(); }

  // ------------------------------------------------------------------ chargement
  function b64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  function charger(fichier) {
    return fetch(fichier).then(r => r.ok ? r.json() : null).then(j => {
      if (!j) return false;
      Object.keys(j.sons || {}).forEach(n => { brut[n] = b64(j.sons[n]); });
      Object.assign(boucles, j.boucles || {});
      Object.assign(gainsVar, j.gains || {});
      Object.keys(j.groupes || {}).forEach(g => { groupes[g] = j.groupes[g].slice(); });
      decoder();
      return true;
    }).catch(() => false);
  }
  function rangerPrise(n) {
    const m = /^(.+)_(\d)$/.exec(n), base = m && DEF[m[1]] ? m[1] : DEF[n] ? n : "";
    if (!base) return;
    const f = familles[base] || (familles[base] = []);
    if (f.indexOf(n) < 0) { f.push(n); f.sort(); }
  }
  function decoder() {
    if (!ctx) return;
    Object.keys(brut).forEach(n => {
      const ab = brut[n]; delete brut[n];
      try {
        const fini = buf => { tampons[n] = buf; rangerPrise(n); if (boucles[n]) musique(); };
        const rate = () => { if (/^musique_couches/.test(n)) secours(); };
        const p = ctx.decodeAudioData(ab, fini, rate);
        if (p && p.catch) p.catch(rate);
      } catch (e) { /* fichier illisible : ce son restera muet */ }
    });
  }
  // la musique en couches n'a pas pu venir : on charge l'ancienne paire calme / tendue
  function secours() { if (secoursCharge) return; secoursCharge = true; charger("sons/musique.json"); }

  // ------------------------------------------------------------------ moteur
  function creer() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      // iPhone : catégorie « lecture » = le son passe même avec le bouton silencieux (Safari 17+), à poser AVANT le contexte
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) { /* API absente */ }
      try { ctx = new AC({ latencyHint: "interactive" }); } catch (e) { ctx = new AC(); }   // vieux Safari : sans options
      // iPhone : après un appel, Siri ou un passage en arrière-plan, le contexte passe « interrupted » : on le relance dès qu'on peut
      ctx.onstatechange = () => { if (ctx.state !== "running") setTimeout(relancer, 300); };
      sortie = ctx.createGain(); sortie.gain.value = coupe ? 0 : VOL_GENERAL;
      // limiteur : le volume total reste plafonné, même quand beaucoup de sons tombent ensemble
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.16;
      busBruits = ctx.createGain(); busBruits.gain.value = VOL_BRUITS;
      busMusique = ctx.createGain(); busMusique.gain.value = VOL_MUSIQUE;
      busBruits.connect(lim); busMusique.connect(lim); lim.connect(sortie); sortie.connect(ctx.destination);
      sonde = ctx.createAnalyser(); sonde.fftSize = 2048; sortie.connect(sonde); mesure = new Float32Array(2048);   // pour les tests : niveau réel en sortie
      decoder();
      return true;
    } catch (e) { ctx = null; return false; }
  }
  // ---- iPhone / Safari : déblocage au premier toucher (appelé DANS le geste : touchend, click, pointerup, keydown)
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  let silence = null;   // élément <audio> muet en boucle : sur les iOS sans audioSession, il fait ignorer le bouton silencieux
  function wavMuet() {   // 0,5 s de silence (WAV 8 kHz, 8 bits) fabriqué ici : aucun fichier à servir
    const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), s = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    s(0, "RIFF"); v.setUint32(4, 36 + n, true); s(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, "data"); v.setUint32(40, n, true);
    b.fill(128, 44);
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
  }
  function silenceIOS(jouer) {
    if (!IOS || navigator.audioSession) return;
    try {
      if (jouer) {
        if (!silence) { silence = new Audio(); silence.setAttribute("playsinline", ""); silence.setAttribute("x-webkit-airplay", "deny"); silence.loop = true; silence.preload = "auto"; silence.src = wavMuet(); }
        const p = silence.play(); if (p && p.catch) p.catch(() => {});
      } else if (silence) silence.pause();
    } catch (e) { /* tant pis : le WebAudio reste soumis au bouton silencieux */ }
  }
  function tamponMuet() {   // un tampon vide joué dans le geste : le vieux WebKit ne débloque qu'à cette condition
    try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } catch (e) { /* rien */ }
  }
  function relancer() {
    if (!ctx || !deverrouille || coupe || document.hidden || ctx.state === "running" || ctx.state === "closed") return;
    try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* attendra le prochain toucher */ }
  }
  function deverrouiller() {
    if (!creer()) return;
    deverrouille = true;
    try { if (ctx.state !== "running" && !coupe && !document.hidden) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } } catch (e) { /* audio bloqué */ }
    if (!coupe && !document.hidden) { tamponMuet(); silenceIOS(true); }
    musique();
  }
  function actif() { return !!ctx && deverrouille && !coupe && ctx.state === "running" && !document.hidden; }

  function jouer(nom, opt) {
    const d = DEF[nom];
    if (!d) return false;
    const t = performance.now();
    if (t - (dernier[nom] || -1e9) < d[2]) return false;          // trop rapproché : on saute (anti-saturation)
    dernier[nom] = t;
    const prise = choisirPrise(nom), buf = tampons[prise];
    if (!actif() || !buf || (voix >= VOIX_MAX && d[3] < 3) || (voix >= VOIX_MAX - 4 && d[3] < 2)) { noter(nom, false); return false; }
    try {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf;
      src.playbackRate.value = (opt && opt.ton || 1) * (1 + (Math.random() * 2 - 1) * d[1]);
      g.gain.value = d[0] * (gainsVar[prise] || 1) * (opt && opt.vol || 1) * (1 - Math.random() * (d[1] ? 0.12 : 0));
      src.connect(g); g.connect(busBruits);
      voix++; src.onended = () => { voix--; try { g.disconnect(); } catch (e) { /* déjà débranché */ } };
      src.start();
      dernierePrise[nom] = prise;
      noter(nom, true, prise);
      return true;
    } catch (e) { noter(nom, false); return false; }
  }
  // une des prises déjà décodées, au hasard, mais jamais celle jouée juste avant
  function choisirPrise(nom) {
    const f = familles[nom];
    if (!f || f.length < 2) return nom;
    const choix = f.filter(n => n !== dernierePrise[nom]);
    return choix[Math.floor(Math.random() * choix.length)];
  }

  // ------------------------------------------------------------------ musique : deux boucles, fondu de l'une à l'autre
  function lancerPiste(cle) {
    const nom = "musique_" + cle, buf = tampons[nom];
    if (pistes[cle] || !buf || !ctx) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(), b = boucles[nom] || { debut: 0, fin: buf.duration };
    src.buffer = buf; src.loop = true; src.loopStart = b.debut; src.loopEnd = Math.min(b.fin, buf.duration);
    g.gain.value = 0; src.connect(g); g.connect(busMusique);
    src.start(0, b.debut);
    pistes[cle] = { src, gain: g };
  }
  function humeurVoulue() {
    const j = window.__jardin, V = j && j.V;
    if (!V || !V.ph) return "calme";
    return V.ph === "vague" ? "tendue" : "calme";
  }
  // intensité voulue : entre les vagues = calme ; en vague, selon le nombre de monstres et leur avance vers la maison
  function intensite() {
    const j = window.__jardin, V = j && j.V;
    if (!V || V.ph !== "vague") return "calme";
    const M = V.M || [];
    let s = M.length;
    for (let i = 0; i < M.length; i++) { if (M[i][1] === "boss") return "dure"; if (M[i][2] < 350) s += 2; }
    return s >= 8 ? "dure" : "legere";
  }
  // toutes les couches du morceau démarrent au même instant, avec la même boucle : elles restent calées pour toujours
  function lancerCouches() {
    if (morceau || !ctx) return !!morceau;
    const g = Object.keys(groupes).find(k => groupes[k].every(c => tampons[k + "_" + c]));
    if (!g) return false;
    const t0 = ctx.currentTime + 0.08;
    groupes[g].forEach(c => {
      const nom = g + "_" + c, buf = tampons[nom], b = boucles[nom] || { debut: 0, fin: buf.duration };
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buf; src.loop = true; src.loopStart = b.debut; src.loopEnd = Math.min(b.fin, buf.duration);
      gain.gain.value = 0; src.connect(gain); gain.connect(busMusique);
      src.start(t0, b.debut);
      couches[c] = { src, gain, nom, t0, debut: src.loopStart, fin: src.loopEnd };
    });
    morceau = g;
    // l'ancienne paire, si elle jouait déjà (secours arrivé avant), s'efface en douceur
    Object.keys(pistes).forEach(k => pistes[k].gain.gain.setTargetAtTime(0, ctx.currentTime, FONDU_BAISSE));
    return true;
  }
  function musiqueCouches() {
    const now = performance.now(), rang = { calme: 0, legere: 1, dure: 2 };
    let n = intensite();
    // en pleine vague, on ne se calme pas au premier creux : il faut 4 s de moins d'action (monter, lui, est immédiat)
    if (niveauMus && n !== "calme" && rang[n] < rang[niveauMus]) {
      if (!niveauDepuis) niveauDepuis = now;
      if (now - niveauDepuis < 4000) n = niveauMus;
    } else niveauDepuis = 0;
    const bas = now < baisseJusqua ? 0.25 : 1, t = ctx.currentTime;
    const cle = "c/" + n + "/" + bas;
    if (cle === humeur) return;
    const ancien = humeur;
    const tau = ancien && ancien.split("/")[2] !== String(bas) ? 0.3 : (!niveauMus || rang[n] > rang[niveauMus] ? FONDU_MONTE : FONDU_BAISSE);
    humeur = cle; niveauMus = n; niveauDepuis = 0;
    Object.keys(couches).forEach(c => couches[c].gain.gain.setTargetAtTime((MIX[n][c] != null ? MIX[n][c] : 1) * bas, t, tau));
  }
  function musique() {
    if (!ctx || !deverrouille) return;
    try {
      if (lancerCouches()) { musiqueCouches(); return; }
      lancerPiste("calme"); lancerPiste("tendue");
      const h = humeurVoulue(), bas = performance.now() < baisseJusqua ? 0.25 : 1, t = ctx.currentTime;
      const cle = h + "/" + bas + "/" + !!pistes.calme + !!pistes.tendue;
      if (cle === humeur) return;
      humeur = cle;
      ["calme", "tendue"].forEach(k => { if (pistes[k]) pistes[k].gain.gain.setTargetAtTime((k === h || !pistes[h] ? 1 : 0) * (k === h ? bas : (pistes[h] ? 0 : bas)), t, 0.55); });
    } catch (e) { /* la musique reste comme elle est */ }
  }
  function baisserMusique(ms) { baisseJusqua = performance.now() + ms; musique(); }

  // ------------------------------------------------------------------ événements du jeu
  function genre(id) {
    const j = window.__jardin, V = j && j.V;
    const p = V && V.P && V.P.find(x => x[0] === id);
    return p ? p[1] : "";
  }
  function ev(e) {
    try {
      switch (e.ty) {
        case "attaque": { const n = TIR[genre(e.p)]; if (n) jouer(n); break; }
        case "coup": if (!e.leger) jouer("touche"); break;
        case "mort": jouer(e.k === "boss" ? "mort_boss" : e.avale ? "gulp" : "mort"); break;
        case "nectar": jouer("nectar"); break;
        case "soin": jouer("soin"); break;
        case "gel": jouer("gel"); break;
        case "croque": jouer("croc"); break;
        case "colle": jouer("colle"); break;
        case "eclabousse": jouer("splash"); break;
        case "impact": jouer(e.k === "epine" ? "impact_epine" : "impact_acide"); break;
        case "pose": jouer("planter"); break;
        case "pelle": jouer("pelle"); break;
        case "mangee": jouer("plante_mangee"); break;
        case "mord": jouer("mord"); break;
        case "maison": jouer("maison"); break;
        case "combo": jouer("combo"); break;
        case "outil": jouer(e.k); break;
        case "recompense": jouer("recompense"); break;
        case "vagueFinie": jouer("vague_finie"); break;
        case "fin": jouer(e.gagne ? "victoire" : "defaite"); baisserMusique(e.gagne ? 4200 : 3600); break;
        case "bandeau": {
          const t = String(e.txt || "");
          if (/Limaçon/.test(t)) { jouer("boss"); baisserMusique(2400); }
          else if (/nains/.test(t)) jouer("nains");
          else if (/Grosse/.test(t)) jouer("grosse_vague");
          else if (/vague/i.test(t)) jouer("vague");
          break;
        }
      }
    } catch (err) { /* un son raté ne doit jamais gêner le jeu */ }
  }

  // ------------------------------------------------------------------ bouton son (discret, mémorisé)
  const ICONE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/>' +
    '<path class="ondes" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
    '<path class="croix" d="M16.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  let bouton = null;
  function majBouton() {
    if (!bouton) return;
    bouton.classList.toggle("coupe", coupe);
    bouton.setAttribute("aria-label", coupe ? "Remettre le son" : "Couper le son");
    bouton.setAttribute("aria-pressed", coupe ? "true" : "false");
  }
  function regler(c) {
    coupe = !!c;
    try { localStorage.setItem(CLE, coupe ? "0" : "1"); } catch (e) { /* pas de mémoire : tant pis */ }
    majBouton();
    if (!ctx) return;
    try {
      sortie.gain.setTargetAtTime(coupe ? 0 : VOL_GENERAL, ctx.currentTime, 0.04);
      if (coupe) { silenceIOS(false); setTimeout(() => { if (coupe && ctx) { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }, 250); }
      else if (deverrouille && !document.hidden) { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); tamponMuet(); silenceIOS(true); }
    } catch (e) { /* audio bloqué */ }
  }
  function poserBouton() {
    const scene = document.getElementById("scene") || document.body;
    if (!scene || bouton) return;
    const st = document.createElement("style");
    st.textContent = "#btSon{position:absolute;right:calc(max(8px,var(--sa-r,0px)) + 6px);bottom:calc(max(8px,var(--sa-b,0px)) + 54px);width:34px;height:34px;border-radius:50%;border:0;padding:0;" +
      "display:flex;align-items:center;justify-content:center;background:rgba(253,243,226,.82);color:#5a4326;box-shadow:0 2px 0 rgba(0,0,0,.25);" +
      "opacity:.8;z-index:11;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}" +
      "#btSon:active{transform:translateY(1px)}#btSon .croix{display:none}#btSon.coupe{opacity:.6}#btSon.coupe .ondes{display:none}#btSon.coupe .croix{display:inline}";
    document.head.appendChild(st);
    bouton = document.createElement("button");
    bouton.id = "btSon"; bouton.type = "button"; bouton.innerHTML = ICONE;
    bouton.addEventListener("click", e => { e.stopPropagation(); regler(!coupe); if (!coupe) jouer("clic"); });
    bouton.addEventListener("pointerdown", e => e.stopPropagation());
    scene.appendChild(bouton);
    majBouton();
  }

  // ------------------------------------------------------------------ branchements automatiques
  // iPhone : seuls touchend / click / pointerup / keydown comptent comme « geste » pour l'audio (pointerdown et touchstart non) ;
  // on retente donc à chaque toucher tant que le contexte n'est pas réellement « running » (y compris après « interrupted »)
  ["pointerdown", "touchend", "pointerup", "click", "keydown"].forEach(t => document.addEventListener(t, e => { if (e.isTrusted && !(deverrouille && ctx && ctx.state === "running")) deverrouiller(); }, true));
  addEventListener("pageshow", () => { relancer(); if (deverrouille && !coupe) silenceIOS(true); });
  addEventListener("pagehide", () => silenceIOS(false));
  addEventListener("focus", relancer);
  document.addEventListener("click", e => {
    const c = e.target && e.target.closest && e.target.closest("button, .carte, .option, .famille, .outil");
    if (c && c.id !== "btSon") jouer("clic");
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !deverrouille) return;
    try { const p = document.hidden || coupe ? ctx.suspend() : ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* audio bloqué */ }
    silenceIOS(!document.hidden && !coupe);
  });
  setInterval(musique, 400);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", poserBouton); else poserBouton();
  // chargement progressif : les bruitages d'abord (petit), puis les variantes, puis la musique en couches ;
  // l'ancienne musique (musique.json) ne se charge qu'en secours
  charger("sons/pack.json").then(() => charger("sons/variantes.json")).then(() => charger("sons/couches.json")).then(ok => { if (!ok) secours(); });

  // crête du signal de sortie sur les 46 dernières millisecondes (0 = silence, 1 = plein volume)
  function niveau() {
    if (!sonde || !ctx || ctx.state !== "running") return 0;
    try { sonde.getFloatTimeDomainData(mesure); let m = 0; for (let i = 0; i < mesure.length; i++) { const v = Math.abs(mesure[i]); if (v > m) m = v; } return +m.toFixed(4); } catch (e) { return 0; }
  }

  window.Sons = {
    ev, jouer, regler, deverrouiller, journal, compte, niveau, noms: Object.keys(DEF),
    get coupe() { return coupe; },
    etat: () => ({ contexte: ctx ? ctx.state : "aucun", deverrouille, coupe, ios: IOS, sessionAudio: !!navigator.audioSession && (navigator.audioSession.type || ""),
      silenceIOS: !!silence && !silence.paused, charges: Object.keys(tampons).sort(), attente: Object.keys(brut).length,
      humeur: humeurVoulue(), pistes: Object.keys(pistes), voix, niveau: niveau(), boucles, gains: Object.keys(pistes).map(k => k + "=" + pistes[k].gain.gain.value.toFixed(2)),
      morceau, intensite: morceau ? niveauMus || intensite() : "", secours: secoursCharge,
      couches: Object.keys(couches).reduce((o, c) => { o[c] = +couches[c].gain.gain.value.toFixed(3); return o; }, {}),
      departs: Object.keys(couches).map(c => [couches[c].nom, couches[c].t0, couches[c].debut, couches[c].fin]), variantes: Object.keys(familles).filter(k => familles[k].length > 1).reduce((o, k) => { o[k] = familles[k].slice(); return o; }, {}) }),
  };
})();
