// Jardin à deux — le jeu à deux : complicité (curseur de l'autre, pings, emotes, cadeau de nectar, fête des combos à deux)
// et fiabilité du réseau (reconnexion, reprise après veille ou rechargement, indicateur discret).
// Tout passe par des messages { t: "coop", k: ... } relayés par le serveur. L'hôte reste l'autorité : lui seul touche au nectar.
// En solo, rien ne s'active.
"use strict";

(() => {
  // ------------------------------------------------------------------ réglages (modifiables à chaud : Coop.reglages.x = ...)
  const R = {
    appuiLong: 380,        // ms avant d'ouvrir la roue
    don: 50,               // nectar offert d'un geste
    bonusDon: 10,          // petit plus quand l'autre l'attrape
    dureeDon: 9,           // secondes pour l'attraper
    reposDon: 20,          // secondes entre deux cadeaux d'un même joueur
    silence: 5000,         // ms sans nouvelles = l'autre est absent
    pause: true,           // l'hôte met le jardin en pause quand l'autre est absent
    battement: 1500,       // ms entre deux battements
  };

  const PINGS = {
    aide: { txt: "Aide ici !", emoji: "🆘", coul: "#ff5a4a" },
    attention: { txt: "Attention !", emoji: "⚠️", coul: "#ffc928" },
    ici: { txt: "Plante ici", emoji: "🌱", coul: "#63d14a" },
    bravo: { txt: "Bien joué !", emoji: "🌟", coul: "#ffd54a" },
  };
  const EMOTES = {
    coeur: { txt: "Je t'adore", emoji: "❤️" },
    rire: { txt: "Hi hi !", emoji: "😄" },
    fort: { txt: "On est forts !", emoji: "💪" },
    peur: { txt: "J'ai peur !", emoji: "😱" },
  };
  const ROUE_PING = ["aide", "attention", "bravo", "ici"];      // haut, droite, bas, gauche
  const ROUE_EMOTE = ["coeur", "rire", "fort", "peur"];

  // icônes ChatGPT (img/coop/<nom>.png) ; tant qu'elles ne sont pas là : émojis
  const ICO = {};
  ["aide", "attention", "ici", "bravo", "coeur", "rire", "fort", "peur", "cadeau"].forEach(n => {
    const im = new Image();
    im.onload = () => { ICO[n] = im; };
    im.onerror = () => {};
    im.src = "img/coop/" + n + ".png";
  });

  // ------------------------------------------------------------------ état
  const maintenant = () => performance.now();
  const duo = () => mode === "hote" || mode === "invite";
  const autre = () => (moi === "a" ? "b" : "a");
  const enPartie = () => duo() && V && V.ph !== "titre" && V.ph !== "famille";
  const enJeu = () => duo() && V && (V.ph === "vague" || V.ph === "prepa");

  let curseur = null;            // { x, y, ca, bas, quand } : où l'autre touche (en cases)
  const pings = [];              // { x, y, ty, de, age }
  const emotes = [];             // { p, ty, de, age }
  const confettis = [];
  let fete = null;               // { age, a: {x,y}, b: {x,y}, txt }
  let dons = [];                 // vus par ce client : { id, de, x, y, reste, age }
  const volsDon = [];            // gouttes attrapées qui filent vers le compteur
  let dernierBravo = { a: -1e9, b: -1e9 };

  let fluxOk = true, vuAutre = false, dernierAutre = 0, dernierRecu = 0, ignorerJusqua = 0;
  let sansAttendre = false;      // l'hôte a choisi de continuer sans l'autre
  let decalage = Infinity;
  let dernierRelance = 0, etatCnx = "ok", perdu = false;

  function envoyer(k, d) { Reseau.envoyer(Object.assign({ t: "coop", k, h: Date.now() }, d)); }
  function son(nom) { try { if (window.Sons) Sons.jouer(nom); } catch (e) {} }
  function vib(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));

  // ------------------------------------------------------------------ réception
  function recevoirMsg(m) {
    const t = maintenant();
    if (dernierRecu && t - dernierRecu > 3000) ignorerJusqua = t + 400;   // retour après une coupure : on jette les vieux gestes
    dernierRecu = t; dernierAutre = t; vuAutre = true;
    if (m && m.t === "refus") {          // l'hôte a refusé une plantation de l'invité : même petit mot que chez l'hôte
      if (mode === "invite") {
        enAttente = enAttente.filter(w => !(w.c === m.c && w.l === m.l));      // la plante fantôme s'en va tout de suite
        info(m.raison === "nectar" ? "Pas assez de nectar." : "Impossible : " + m.raison); vib(20);
      }
      return true;
    }
    if (!m || m.t !== "coop") return false;
    // âge du geste : les horloges des deux téléphones diffèrent, on se cale sur le message le plus rapide jamais reçu
    let vieux = t < ignorerJusqua;
    if (typeof m.h === "number") { const d = Date.now() - m.h; if (d < decalage) decalage = d; if (d - decalage > 2500) vieux = true; }
    switch (m.k) {
      case "bat":
        if (mode === "invite" && m.dons) accorderDons(m.dons);
        if (mode === "hote" && m.retour) envoyerEtatSur();
        break;
      case "cur": if (!vieux) curseur = { x: m.x, y: m.y, ca: m.ca || null, bas: !!m.b, quand: t }; break;
      case "ping": if (!vieux) poserPing(m.ty, m.x, m.y, autre()); break;
      case "emote": if (!vieux) poserEmote(m.p, m.ty, autre()); break;
      // cadeau de nectar : l'invité demande, l'hôte décide
      case "don": if (mode === "hote") offrir("b", m.x, m.y); break;
      case "attrape": if (mode === "hote") attraper("b", m.id); break;
      case "donne": if (mode === "invite") { dons.push({ id: m.id, de: m.de, x: m.x, y: m.y, reste: m.r, age: 0 }); effetDonPose(m); } break;
      case "pris": if (mode === "invite") donPris(m.id, m.g); break;
      case "donfin": if (mode === "invite") dons = dons.filter(d => d.id !== m.id); break;
      case "donrefus": if (mode === "invite") direRefus(m.r); break;
    }
    return true;
  }

  // ------------------------------------------------------------------ pings et emotes
  function poserPing(ty, x, y, de) {
    if (!PINGS[ty]) return;
    pings.push({ x: borne(+x || 0, 0, COLS), y: borne(+y || 0, 0, LIGNES), ty, de, age: 0 });
    if (pings.length > 6) pings.shift();
    if (de !== moi) { vib(ty === "aide" || ty === "attention" ? [40, 40, 40] : 25); son(ty === "bravo" ? "recompense" : "clic"); }
    if (ty === "bravo") {
      const t = maintenant();
      dernierBravo[de] = t;
      if (Math.abs(dernierBravo.a - dernierBravo.b) < 2500) { dernierBravo = { a: -1e9, b: -1e9 }; topeLa(); }
    }
  }
  function poserEmote(pid, ty, de) {
    if (!EMOTES[ty]) return;
    for (let i = emotes.length - 1; i >= 0; i--) if (emotes[i].p === pid) emotes.splice(i, 1);
    emotes.push({ p: pid, ty, de, age: 0 });
    if (emotes.length > 8) emotes.shift();
    try { a(pid).pulse = 1.2; } catch (e) {}
    if (de !== moi) vib(20);
  }
  function envoyerPing(ty, x, y) { poserPing(ty, x, y, moi); envoyer("ping", { ty, x: +x.toFixed(2), y: +y.toFixed(2) }); }
  function envoyerEmote(pid, ty) { poserEmote(pid, ty, moi); envoyer("emote", { p: pid, ty }); }

  // ------------------------------------------------------------------ fêtes
  function pluieConfettis(n, x0, x1) {
    const couleurs = [COUL.a, COUL.b, "#ffd54a", "#fff7d6"];
    for (let i = 0; i < n; i++) {
      confettis.push({ x: x0 + Math.random() * (x1 - x0), y: -10 - Math.random() * H * 0.35, vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, coul: couleurs[i % couleurs.length], r: 3 + Math.random() * 4, vie: 2.6 + Math.random() * 1.2 });
    }
    if (confettis.length > 260) confettis.splice(0, confettis.length - 260);
  }
  function feteCombo(e) {
    const vue = lireVue();
    const p = vue.P.find(x => x.id === e.a), q = vue.P.find(x => x.id === e.b);
    if (!p || !q || !p.j || !q.j || p.j === q.j) return;     // un combo « ensemble » = une plante de chacun
    fete = { age: 0, a: { c: p.c, l: p.l, j: p.j }, b: { c: q.c, l: q.l, j: q.j }, txt: "Combo à deux !" };
    pluieConfettis(90, 0, W);
    poserEmote(p.id, "coeur", p.j); poserEmote(q.id, "coeur", q.j);
    vib([30, 50, 30, 50, 80]);
  }
  function topeLa() {
    fete = { age: 0, a: null, b: null, txt: "Tope là !" };
    pluieConfettis(50, 0, W);
    vib([30, 40, 60]); son("combo");
  }

  // ------------------------------------------------------------------ cadeau de nectar (l'hôte décide)
  function coopS() { if (!S.coop) S.coop = { dons: [], n: 0, repos: { a: 0, b: 0 } }; return S.coop; }
  function offrir(de, x, y) {
    if (mode !== "hote" || !S || (S.ph !== "vague" && S.ph !== "prepa")) return;
    const c = coopS();
    let refus = null;
    if (S.nectar < R.don) refus = "nectar";
    else if (c.repos[de] > 0 || c.dons.some(d => d.de === de)) refus = "repos";
    if (refus) { if (de === "b") envoyer("donrefus", { r: refus }); else direRefus(refus); return; }
    S.nectar -= R.don;
    c.repos[de] = R.reposDon;
    const d = { id: ++c.n, de, x: borne(+x || 0, 0.3, COLS - 0.3), y: borne(+y || 0, 0.3, LIGNES - 0.3), q: R.don, reste: R.dureeDon };
    c.dons.push(d);
    envoyer("donne", { id: d.id, de, x: d.x, y: d.y, r: d.reste });
    effetDonPose(d);
    envoyerEtatSur();
  }
  function attraper(qui, id) {
    if (mode !== "hote" || !S) return;
    const c = coopS();
    const i = c.dons.findIndex(d => d.id === id);
    if (i < 0 || c.dons[i].de === qui) return;
    const d = c.dons.splice(i, 1)[0];
    const g = d.q + R.bonusDon;
    S.nectar = Math.min(NECTAR_MAX, S.nectar + g);
    if (S.stats) S.stats.dons = (S.stats.dons || 0) + 1;
    envoyer("pris", { id, g });
    donPris(id, g, d);
    envoyerEtatSur();
  }
  function tickDons(dt) {
    if (mode !== "hote" || !S) return;
    const c = coopS();
    for (const j of ["a", "b"]) if (c.repos[j] > 0) c.repos[j] = Math.max(0, c.repos[j] - dt);
    for (let i = c.dons.length - 1; i >= 0; i--) {
      const d = c.dons[i];
      d.reste -= dt;
      if (d.reste <= 0) {      // pas attrapé : le nectar revient dans le pot, sans le petit plus
        c.dons.splice(i, 1);
        S.nectar = Math.min(NECTAR_MAX, S.nectar + d.q);
        envoyer("donfin", { id: d.id });
      }
    }
    // la liste affichée par l'hôte = la vraie
    dons = c.dons.map(d => { const v = dons.find(x => x.id === d.id); return { id: d.id, de: d.de, x: d.x, y: d.y, reste: d.reste, age: v ? v.age : 0 }; });
  }
  function accorderDons(liste) {       // invité : se recale sur la liste de l'hôte
    dons = liste.map(l => { const v = dons.find(x => x.id === l[0]); return { id: l[0], de: l[1], x: l[2], y: l[3], reste: l[4], age: v ? v.age : 0 }; });
  }
  function effetDonPose(d) {
    if (d.de !== moi) { vib([20, 30, 20]); son("nectar"); }
  }
  function donPris(id, g, connu) {
    const d = connu || dons.find(x => x.id === id);
    dons = dons.filter(x => x.id !== id);
    if (!d) return;
    volsDon.push({ x: px(d.x), y: py(d.y), age: 0, g });
    try { texte("+" + g, d.x, d.y - 0.2, "#ffd54a", 1.2); scintille(d.x, d.y - 0.3, "#ffe27a"); } catch (e) {}
    son("nectar"); vib(25);
  }
  function direRefus(r) {
    info(r === "nectar" ? `Pas assez de nectar pour en offrir (${R.don} nectar).` : "Ton cadeau précédent est encore tout frais, attends un peu.");
  }
  function demanderDon(x, y) {
    if (mode === "hote") offrir("a", x, y); else envoyer("don", { x: +x.toFixed(2), y: +y.toFixed(2) });
  }
  function demanderAttrape(id) {
    if (mode === "hote") attraper("a", id); else envoyer("attrape", { id });
  }

  // ------------------------------------------------------------------ gestes
  let appui = null;       // { id, x0, y0 (jeu), gx, gy, t, avaitCarte, plante, minuteur, roue }
  let roue = null;        // { x, y (jeu, centre), gx, gy, liste, plante, choix, r, age }
  let glisse = null;      // cadeau de nectar en cours : { id, x, y, x0, y0, parti }
  let tCur = 0;

  function caseDe(q) { return { gx: (q.x - GX) / CEL, gy: (q.y - GY) / CEL }; }
  function dansGrille(g) { return g.gx >= 0 && g.gx < COLS && g.gy >= 0 && g.gy < LIGNES; }
  function pilule() { const n = document.getElementById("nectar"); return n ? (n.closest(".pilule") || n) : null; }
  function surPilule(e) {
    const p = pilule(); if (!p) return false;
    const r = p.getBoundingClientRect();
    return e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 8 && e.clientY <= r.bottom + 10;
  }
  function envoyerCurseur(g, bas, force) {
    const t = maintenant();
    if (!force && t - tCur < 110) return;
    tCur = t;
    envoyer("cur", { x: +g.gx.toFixed(2), y: +g.gy.toFixed(2), b: bas ? 1 : 0, ca: (typeof carteChoisie === "string" && bas) ? carteChoisie : null });
  }

  function ouvrirRoue() {
    if (!appui || !enJeu()) return;
    const r = Math.max(50, Math.min(72, CEL * 0.95)), b = r * 0.5 + 6;
    roue = { x: borne(appui.x0, r + b, W - r - b), y: borne(appui.y0, r + b + 4, H - r - b), gx: appui.gx, gy: appui.gy,
      liste: appui.plante ? ROUE_EMOTE : ROUE_PING, plante: appui.plante, choix: -1, r, age: 0 };
    appui.roue = true;
    vib(12);
  }
  function choixRoue(q) {
    if (!roue) return;
    const dx = q.x - roue.x, dy = q.y - roue.y, d = Math.hypot(dx, dy);
    if (d < roue.r * 0.42) { roue.choix = -1; return; }
    if (d > roue.r * 2.4) { roue.choix = -2; return; }          // parti trop loin : on annule
    roue.choix = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy < 0 ? 0 : 2);
  }
  function validerRoue() {
    const r = roue; roue = null;
    if (!r || r.choix === -2 || !enJeu()) return;
    const k = r.liste[r.choix < 0 ? 0 : r.choix];
    if (r.plante) envoyerEmote(r.plante, k);
    else envoyerPing(k, Math.floor(r.gx) + 0.5, Math.floor(r.gy) + 0.5);
  }

  function bas(e) {
    if (!duo()) return;
    // jardin en pause (l'autre est absent) : un toucher = continuer sans attendre
    if (enPauseHote()) { sansAttendre = true; e.stopPropagation(); e.preventDefault(); return; }
    if (!enJeu()) return;
    const q = versJeu(e.clientX, e.clientY), g = caseDe(q);
    // cadeau de nectar : on attrape la goutte du compteur et on la glisse vers le jardin
    if (surPilule(e)) { glisse = { id: e.pointerId, x: q.x, y: q.y, x0: q.x, y0: q.y, parti: false }; return; }
    if (e.target !== cv) return;
    // une goutte offerte par l'autre, à attraper
    const d = dons.find(d => d.de !== moi && Math.hypot(d.x - g.gx, d.y - g.gy) < 0.75);
    if (d) { demanderAttrape(d.id); e.stopPropagation(); e.preventDefault(); return; }
    if (!dansGrille(g)) return;
    envoyerCurseur(g, true, true);
    const avaitCarte = typeof carteChoisie === "string" && !!carteChoisie;
    const p = lireVue().P.find(p => p.c === Math.floor(g.gx) && p.l === Math.floor(g.gy));
    clearTimeout(appui && appui.minuteur);
    appui = { id: e.pointerId, x0: q.x, y0: q.y, gx: g.gx, gy: g.gy, plante: p ? p.id : null, roue: false, minuteur: null };
    if (!avaitCarte) appui.minuteur = setTimeout(ouvrirRoue, R.appuiLong);   // avec une carte en main, le toucher pose la plante
  }
  function bouge(e) {
    if (!duo()) return;
    const q = versJeu(e.clientX, e.clientY);
    if (glisse && e.pointerId === glisse.id) {
      glisse.x = q.x; glisse.y = q.y;
      if (Math.hypot(q.x - glisse.x0, q.y - glisse.y0) > 26) glisse.parti = true;
      return;
    }
    if (!appui || e.pointerId !== appui.id) return;
    if (roue) { choixRoue(q); return; }
    if (Math.hypot(q.x - appui.x0, q.y - appui.y0) > 14) clearTimeout(appui.minuteur);   // on glisse : pas un appui long
    const g = caseDe(q);
    if (dansGrille(g)) envoyerCurseur(g, true, false);
  }
  function haut(e) {
    if (glisse && e.pointerId === glisse.id) {
      const gl = glisse; glisse = null;
      if (!enJeu()) return;
      const g = caseDe(gl), loin = Math.hypot(gl.x - gl.x0, gl.y - gl.y0) > 50;
      if (gl.parti && loin && e.type !== "pointercancel") demanderDon(g.gx, g.gy);
      else if (!gl.parti) info(`Glisse la goutte vers le jardin pour offrir ${R.don} nectar à ton ou ta partenaire.`);
      return;
    }
    if (!appui || e.pointerId !== appui.id) return;
    clearTimeout(appui.minuteur);
    const q = versJeu(e.clientX, e.clientY);
    if (roue) { if (e.type === "pointercancel") roue = null; else { choixRoue(q); validerRoue(); } }
    const g = caseDe(q);
    if (duo() && dansGrille(g)) envoyerCurseur(g, false, true);
    appui = null;
  }
  document.addEventListener("pointerdown", bas, true);
  document.addEventListener("pointermove", bouge, true);
  document.addEventListener("pointerup", haut, true);
  document.addEventListener("pointercancel", haut, true);
  document.addEventListener("contextmenu", (e) => { if (duo() && e.target === cv) e.preventDefault(); });

  // ------------------------------------------------------------------ dessin
  function icone(c, nom, emoji, x, y, taille) {
    const im = ICO[nom];
    if (im) { const h = taille, w = h * im.width / im.height; c.drawImage(im, x - w / 2, y - h / 2, w, h); return; }
    c.font = `${Math.round(taille * 0.82)}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillStyle = "#000"; c.fillText(emoji, x, y + taille * 0.04);
  }
  function bulle(c, x, y, r, coul, alpha) {
    c.save(); c.globalAlpha = alpha == null ? 1 : alpha;
    c.beginPath(); c.arc(x, y + 2, r, 0, 7); c.fillStyle = "rgba(60,35,10,.35)"; c.fill();
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = "#fdf3e2"; c.fill();
    c.lineWidth = Math.max(2.5, r * 0.14); c.strokeStyle = coul; c.stroke();
    c.restore();
  }
  function etiquette(c, txt, x, y, coul, taille) {
    c.font = `900 ${taille}px system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = Math.max(3, taille * 0.3); c.strokeStyle = "rgba(50,28,8,.9)"; c.strokeText(txt, x, y);
    c.fillStyle = coul; c.fillText(txt, x, y);
  }
  function goutte(c, x, y, r) {
    c.save(); c.translate(x, y);
    c.beginPath(); c.moveTo(0, -r * 1.35); c.bezierCurveTo(r * 1.1, -r * 0.2, r, r, 0, r); c.bezierCurveTo(-r, r, -r * 1.1, -r * 0.2, 0, -r * 1.35); c.closePath();
    const g = c.createRadialGradient(-r * 0.3, -r * 0.1, r * 0.1, 0, 0, r * 1.3);
    g.addColorStop(0, "#fff3a8"); g.addColorStop(0.6, "#f2b51c"); g.addColorStop(1, "#c98a00");
    c.fillStyle = g; c.fill(); c.lineWidth = Math.max(2, r * 0.16); c.strokeStyle = "#6b3a00"; c.stroke();
    c.restore();
  }

  function dessinerCurseur(c, t) {
    if (!curseur) return;
    const age = (maintenant() - curseur.quand) / 1000;
    const vie = curseur.bas ? 2.5 : 1.3;
    if (age > vie) { curseur = null; return; }
    const al = 1 - Math.max(0, age - (vie - 0.6)) / 0.6;
    const x = px(curseur.x), y = py(curseur.y), coul = COUL[autre()];
    c.save();
    c.globalAlpha = 0.28 * al; c.fillStyle = coul; c.beginPath(); c.arc(x, y, CEL * 0.34, 0, 7); c.fill();
    c.globalAlpha = 0.9 * al; c.strokeStyle = coul; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, CEL * (0.26 + 0.05 * Math.sin(t * 6)), 0, 7); c.stroke();
    c.strokeStyle = "#fff"; c.lineWidth = 1.5; c.globalAlpha = 0.7 * al;
    c.beginPath(); c.arc(x, y, CEL * 0.09, 0, 7); c.stroke();
    c.restore();
    // la plante que l'autre a en main
    if (curseur.ca && IMG["p-" + curseur.ca]) {
      const im = IMG["p-" + curseur.ca], h = CEL * 0.42, w = h * im.width / im.height;
      c.save(); c.globalAlpha = 0.9 * al;
      bulle(c, x + CEL * 0.36, y - CEL * 0.36, h * 0.62, coul, 0.95 * al);
      c.drawImage(im, x + CEL * 0.36 - w / 2, y - CEL * 0.36 - h / 2, w, h);
      c.restore();
    }
  }

  function dessinerPings(c, dt) {
    for (let i = pings.length - 1; i >= 0; i--) {
      const p = pings[i]; p.age += dt;
      const vie = 3.6;
      if (p.age > vie) { pings.splice(i, 1); continue; }
      const d = PINGS[p.ty], x = px(p.x), y = py(p.y), coul = COUL[p.de] || d.coul;
      const al = Math.min(1, (vie - p.age) / 0.5);
      c.save();
      // ondes sur la case
      for (let k = 0; k < 3; k++) {
        const f = ((p.age * 0.9 + k / 3) % 1);
        c.globalAlpha = (1 - f) * 0.85 * al; c.strokeStyle = k === 1 ? d.coul : coul; c.lineWidth = 4 * (1 - f) + 1.5;
        c.beginPath(); c.ellipse(x, y + CEL * 0.1, CEL * (0.2 + 0.55 * f), CEL * (0.14 + 0.38 * f), 0, 0, 7); c.stroke();
      }
      // la bulle qui rebondit au-dessus
      const pop = Math.min(1, p.age / 0.18), saut = Math.abs(Math.sin(p.age * 5)) * CEL * 0.08 * Math.max(0, 1 - p.age / 2);
      const r = CEL * 0.27 * (0.4 + 0.6 * pop) * (p.age < 0.3 ? 1.15 : 1), by = y - CEL * 0.42 - saut;
      c.globalAlpha = al;
      c.beginPath(); c.moveTo(x - r * 0.35, by + r * 0.8); c.lineTo(x, y - CEL * 0.02); c.lineTo(x + r * 0.35, by + r * 0.8); c.closePath(); c.fillStyle = coul; c.fill();
      bulle(c, x, by, r, coul, al);
      icone(c, p.ty, d.emoji, x, by, r * 1.45);
      etiquette(c, d.txt, borne(x, 60, W - 60), by - r - Math.max(9, CEL * 0.13), "#fff7d6", Math.max(12, Math.round(CEL * 0.2)));
      c.restore();
    }
  }

  function dessinerEmotes(c, dt, vue) {
    for (let i = emotes.length - 1; i >= 0; i--) {
      const e = emotes[i]; e.age += dt;
      const vie = 2.6;
      const p = vue.P.find(x => x.id === e.p);
      if (e.age > vie || !p) { emotes.splice(i, 1); continue; }
      const d = EMOTES[e.ty], al = Math.min(1, (vie - e.age) / 0.4), pop = Math.min(1, e.age / 0.15);
      const x = px(p.c + 0.5) + CEL * 0.3, y = py(p.l) + CEL * 0.12 - Math.min(1, e.age / 0.6) * CEL * 0.1 + Math.sin(e.age * 4) * 2;
      const r = CEL * 0.22 * (0.4 + 0.6 * pop) * (e.age < 0.28 ? 1.2 : 1);
      c.save();
      c.globalAlpha = al;
      c.beginPath(); c.arc(x - r * 0.75, y + r * 0.95, r * 0.2, 0, 7); c.fillStyle = "#fdf3e2"; c.fill(); c.lineWidth = 2; c.strokeStyle = COUL[e.de]; c.stroke();
      bulle(c, x, y, r, COUL[e.de], al);
      icone(c, e.ty, d.emoji, x, y, r * 1.45);
      c.restore();
    }
  }

  function dessinerDons(c, dt, t) {
    for (const d of dons) {
      d.age += dt; if (mode === "invite") d.reste -= dt;
      const pourMoi = d.de !== moi, x = px(d.x), y = py(d.y) + Math.sin(t * 3 + d.id) * CEL * 0.05;
      const pop = Math.min(1, d.age / 0.25), r = CEL * 0.2 * (0.3 + 0.7 * pop) * (pourMoi ? 1 + 0.08 * Math.sin(t * 8) : 0.85);
      const fin = Math.max(0, Math.min(1, d.reste / 2));
      c.save();
      c.globalAlpha = (pourMoi ? 1 : 0.6) * (0.35 + 0.65 * fin);
      // halo de la couleur de celui qui offre + temps qui reste
      c.beginPath(); c.arc(x, y, r * 2.1, 0, 7); c.fillStyle = "rgba(255,226,122,.28)"; c.fill();
      c.beginPath(); c.arc(x, y, r * 2.1, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.max(0, d.reste / R.dureeDon)); c.strokeStyle = COUL[d.de]; c.lineWidth = 3.5; c.lineCap = "round"; c.stroke();
      if (ICO.cadeau) icone(c, "cadeau", "", x, y, r * 3); else goutte(c, x, y + r * 0.15, r);
      if (pourMoi) etiquette(c, "Attrape !", borne(x, 50, W - 50), y - r * 2.1 - 10, "#fff7d6", Math.max(12, Math.round(CEL * 0.2)));
      c.restore();
    }
    // gouttes attrapées : elles filent vers le compteur
    for (let i = volsDon.length - 1; i >= 0; i--) {
      const v = volsDon[i]; v.age += dt;
      const f = v.age / 0.6;
      if (f >= 1) { volsDon.splice(i, 1); continue; }
      const cible = ciblePilule(), k = f * f * (3 - 2 * f);
      const x = v.x + (cible.x - v.x) * k, y = v.y + (cible.y - v.y) * k - Math.sin(f * Math.PI) * CEL * 0.6;
      goutte(c, x, y, CEL * 0.16 * (1 - 0.5 * f));
    }
    // le geste en cours : la goutte suit le doigt
    if (glisse && glisse.parti) {
      const cible = ciblePilule();
      c.save();
      c.setLineDash([6, 7]); c.lineWidth = 3; c.strokeStyle = "rgba(255,226,122,.75)";
      c.beginPath(); c.moveTo(cible.x, cible.y); c.lineTo(glisse.x, glisse.y); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.arc(glisse.x, glisse.y, CEL * 0.42, 0, 7); c.fillStyle = "rgba(255,226,122,.25)"; c.fill();
      c.strokeStyle = COUL[autre()]; c.lineWidth = 3; c.stroke();
      goutte(c, glisse.x, glisse.y - CEL * 0.5, CEL * 0.2);
      etiquette(c, "Pour " + (autre() === "a" ? "l'orange" : "le violet"), borne(glisse.x, 60, W - 60), glisse.y - CEL * 0.95, COUL[autre()], Math.max(12, Math.round(CEL * 0.2)));
      c.restore();
    }
  }
  function ciblePilule() {
    const p = pilule();
    if (!p) return { x: 40, y: 20 };
    const r = rectJeu(p);
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  }

  function dessinerRoue(c, dt) {
    if (!roue) return;
    roue.age += dt;
    const pop = Math.min(1, roue.age / 0.12), R0 = roue.r * (0.5 + 0.5 * pop), rb = roue.r * 0.5;
    const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    c.save();
    c.globalAlpha = 0.35; c.fillStyle = "#1c2a12"; c.beginPath(); c.arc(roue.x, roue.y, R0 + rb + 6, 0, 7); c.fill();
    c.globalAlpha = 1;
    c.beginPath(); c.arc(roue.x, roue.y, 7, 0, 7); c.fillStyle = COUL[moi]; c.fill();
    roue.liste.forEach((k, i) => {
      const d = roue.plante ? EMOTES[k] : PINGS[k], sel = roue.choix === i || (roue.choix === -1 && i === 0);
      const x = roue.x + DIR[i][0] * R0, y = roue.y + DIR[i][1] * R0, r = rb * (roue.choix === i ? 1.18 : 1);
      bulle(c, x, y, r, roue.choix === i ? "#ffd54a" : sel ? COUL[moi] : "#b99a6a", roue.choix === -2 ? 0.4 : 1);
      icone(c, k, d.emoji, x, y, r * 1.4);
    });
    const k = roue.choix === -2 ? null : roue.liste[roue.choix < 0 ? 0 : roue.choix];
    const txt = k ? (roue.plante ? EMOTES[k].txt : PINGS[k].txt) : "Annuler";
    const ty = roue.y - R0 - rb - 14 > 14 ? roue.y - R0 - rb - 14 : roue.y + R0 + rb + 16;
    etiquette(c, txt, roue.x, ty, "#fff7d6", 15);
    c.restore();
  }

  function dessinerFete(c, dt, t) {
    for (let i = confettis.length - 1; i >= 0; i--) {
      const p = confettis[i];
      p.vie -= dt; p.x += (p.vx + Math.sin(t * 3 + p.rot) * 30) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.vie <= 0 || p.y > H + 20) { confettis.splice(i, 1); continue; }
      c.save(); c.globalAlpha = Math.min(1, p.vie / 0.5); c.translate(p.x, p.y); c.rotate(p.rot);
      c.fillStyle = p.coul; c.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r); c.restore();
    }
    if (!fete) return;
    fete.age += dt;
    const vie = 2.8;
    if (fete.age > vie) { fete = null; return; }
    const al = Math.min(1, (vie - fete.age) / 0.5);
    c.save();
    if (fete.a && fete.b) {
      // un fil de cœurs entre les deux plantes, aux deux couleurs
      const xa = px(fete.a.c + 0.5), ya = py(fete.a.l) + CEL * 0.45, xb = px(fete.b.c + 0.5), yb = py(fete.b.l) + CEL * 0.45;
      for (const [x, y, j] of [[xa, ya, fete.a.j], [xb, yb, fete.b.j]]) {
        const f = (fete.age * 1.2) % 1;
        c.globalAlpha = (1 - f) * al; c.strokeStyle = COUL[j]; c.lineWidth = 5 * (1 - f) + 1.5;
        c.beginPath(); c.arc(x, y, CEL * (0.3 + 0.5 * f), 0, 7); c.stroke();
      }
      for (let k = 0; k < 5; k++) {
        const f = ((fete.age * 0.7 + k / 5) % 1), x = xa + (xb - xa) * f, y = ya + (yb - ya) * f - Math.sin(f * Math.PI) * CEL * 0.55;
        c.globalAlpha = Math.sin(f * Math.PI) * al;
        icone(c, "coeur", "❤️", x, y, CEL * 0.24);
      }
    }
    // le mot de la fête, aux deux couleurs
    const pop = Math.min(1, fete.age / 0.22), s = (0.5 + 0.5 * pop) * (fete.age < 0.35 ? 1.12 : 1);
    const taille = Math.round(borne(W * 0.05, 22, 38) * s), x = W / 2, y = H * 0.52;
    c.globalAlpha = al;
    c.font = `900 ${taille}px system-ui, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
    const l = c.measureText(fete.txt).width, g = c.createLinearGradient(x - l / 2, 0, x + l / 2, 0);
    g.addColorStop(0, COUL.a); g.addColorStop(0.5, "#fff36b"); g.addColorStop(1, COUL.b);
    c.lineJoin = "round"; c.lineWidth = taille * 0.28; c.strokeStyle = "rgba(60,25,70,.92)"; c.strokeText(fete.txt, x, y);
    c.fillStyle = g; c.fillText(fete.txt, x, y);
    c.restore();
  }

  function dessinerAttente(c, t) {
    if (!enPartie() || V.ph === "fin") return;
    let txt = null, sous = null;
    if (etatCnx === "moi") { txt = "Reconnexion…"; sous = "Le jardin t'attend."; }
    else if (etatCnx === "autre") {
      if (mode === "hote" && enPauseHote()) { txt = "Ton ou ta partenaire revient…"; sous = "Le jardin est en pause. Touche l'écran pour continuer sans attendre."; }
      else if (mode === "invite") { txt = "Ton ou ta partenaire revient…"; sous = "Le jardin est en pause."; }
    }
    if (!txt) return;
    c.save();
    c.fillStyle = "rgba(20,30,12,.45)"; c.fillRect(0, 0, W, H);
    const y = H * 0.5;
    for (let k = 0; k < 3; k++) {
      const f = (t * 1.4 + k * 0.33) % 1;
      c.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(f * Math.PI));
      c.fillStyle = k === 1 ? "#ffd54a" : COUL[k === 0 ? "a" : "b"];
      c.beginPath(); c.arc(W / 2 + (k - 1) * 22, y - 34, 6, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    etiquette(c, txt, W / 2, y, "#fff7d6", Math.round(borne(W * 0.035, 18, 26)));
    etiquette(c, sous, W / 2, y + 28, "#e9dcbf", 13);
    c.restore();
  }

  function dessiner(c, dt, t) {
    if (!duo()) return;
    tickDons(dt);
    majCnx();
    const vue = lireVue();
    dessinerDons(c, dt, t);
    dessinerPings(c, dt);
    dessinerEmotes(c, dt, vue);
    dessinerCurseur(c, t);
    dessinerFete(c, dt, t);
    dessinerRoue(c, dt);
    dessinerAttente(c, t);
  }

  // ------------------------------------------------------------------ événements du jeu
  function evJeu(e) {
    if (!duo()) return;
    if (e.ty === "combo") feteCombo(e);
  }

  // ------------------------------------------------------------------ fiabilité du réseau
  function envoyerEtatSur() { try { envoyerEtat(true); } catch (e) {} }
  function silenceAutre() { return maintenant() - dernierAutre; }
  function enPauseHote() {
    return R.pause && mode === "hote" && !!S && vuAutre && !sansAttendre && (S.ph === "vague" || S.ph === "prepa") && silenceAutre() > R.silence;
  }
  // multiplicateur de temps de la simulation : 0 = le jardin attend l'autre
  function tempo() { return enPauseHote() ? 0 : 1; }

  function majCnx() {
    let e = "ok";
    if (enPartie() && vuAutre) {
      if (!fluxOk || navigator.onLine === false) e = "moi";
      else if (silenceAutre() > R.silence) e = "autre";
    }
    if (e === "ok" && sansAttendre && silenceAutre() < 2000) sansAttendre = false;     // l'autre est revenu
    if (sansAttendre && e === "autre") e = "seul";
    if (e !== etatCnx) { etatCnx = e; majPastille(); }
  }
  function majPastille() {
    const el = document.getElementById("moiTxt");
    if (!el) return;
    el.classList.remove("coop-ok", "coop-moi", "coop-autre", "coop-seul");
    if (duo()) el.classList.add("coop-" + etatCnx);
  }

  function reveil(raison) {
    if (!duo() || perdu) return;
    const t = maintenant();
    if (t - dernierRelance > 1500) { dernierRelance = t; if (Reseau.relancer) Reseau.relancer(); }
    if (mode === "invite") { Reseau.envoyer({ t: "act", a: "bonjour" }); envoyer("bat", { retour: 1 }); }
    else if (S) envoyerEtatSur();
  }
  function battre() {
    if (!duo() || perdu) return;
    if (document.hidden) return;
    if (mode === "invite") envoyer("bat", {});
    else if (S) envoyer("bat", { dons: coopS().dons.map(d => [d.id, d.de, d.x, d.y, +d.reste.toFixed(1)]) });
    // plus rien reçu depuis longtemps alors que l'écran est allumé : le flux est peut-être mort sans le dire (veille)
    if (enPartie() && vuAutre && Reseau.depuisDernier() > R.silence + 1500 && maintenant() - dernierRelance > 6000) reveil("silence");
    sauverHote();
    majPastille();
  }
  setInterval(battre, R.battement);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) reveil("visible"); else sauverHote(); });
  addEventListener("online", () => reveil("online"));
  addEventListener("pageshow", (e) => { if (e.persisted) reveil("pageshow"); });
  addEventListener("pagehide", () => sauverHote());

  function surCnx(ok, raison) {
    fluxOk = !!ok;
    if (raison === "perdu" && !perdu) {      // le salon n'existe plus sur le serveur
      perdu = true;
      try { sessionStorage.removeItem("jardin-salon"); sessionStorage.removeItem("jardin-hote"); } catch (e) {}
      if (mode === "invite" || repriseInvite) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} location.reload(); }
    }
  }

  // ---- la partie de l'hôte survit à un rechargement de la page (onglet déchargé pendant la veille, mauvais geste)
  function sauverHote() {
    if (mode !== "hote" || !S || perdu) return;
    try {
      if (S.ph === "fin") { sessionStorage.removeItem("jardin-hote"); return; }
      const txt = JSON.stringify({ salon: Reseau.salon, quand: Date.now(), S }, (k, v) => (v instanceof Set ? { __set: [...v] } : v instanceof Map ? { __map: [...v] } : v === Infinity ? { __inf: 1 } : v === -Infinity ? { __inf: -1 } : v));
      sessionStorage.setItem("jardin-hote", txt);
    } catch (e) { /* stockage plein ou interdit : tant pis */ }
  }
  function lireSauvegarde() {
    try {
      const m = JSON.parse(sessionStorage.getItem("jardin-salon") || "null");
      if (!m || !m.salon) return null;
      if (m.role === "b") return { role: "b", salon: m.salon };
      const brut = sessionStorage.getItem("jardin-hote");
      if (!brut) return null;
      const s = JSON.parse(brut, (k, v) => (!v || typeof v !== "object" ? v : Array.isArray(v.__set) ? new Set(v.__set) : Array.isArray(v.__map) ? new Map(v.__map) : v.__inf ? v.__inf * Infinity : v));
      if (s.salon !== m.salon || !s.S || Date.now() - s.quand > 2 * 3600e3) return null;
      return { role: "a", salon: m.salon, S: s.S };
    } catch (e) { return null; }
  }
  let repriseInvite = false;
  async function reprendre() {
    if (PARAMS.get("solo") === "1" || /salon=/.test(location.hash) || mode) return;
    const s = lireSauvegarde();
    if (!s) return;
    if (s.role === "b") { repriseInvite = true; rejoindre(s.salon); return; }      // l'invité revient : il reprend sa place
    try {
      for (let i = 0; i < 40 && !IMG["t-gazon"] && !IMG["p-" + Object.keys(PLANTES)[0]]; i++) await new Promise(r => setTimeout(r, 100));   // le jeu finit de charger
      if (mode) return;
      await Reseau.rejoindre(s.salon);          // reprend la place « a » avec la clé gardée
      mode = "hote"; moi = "a";
      S = s.S; familles = S.fam;
      vuAutre = true; dernierAutre = maintenant();
      demarrerAffichageJeu();
      envoyerEtatSur();
    } catch (e) { /* on reste sur l'écran titre */ }
  }

  // ------------------------------------------------------------------ branchements
  // les messages du réseau passent d'abord ici (les « coop » sont pour nous, le reste continue vers le jeu)
  Reseau.sur((m) => { if (!recevoirMsg(m)) recevoir(m); }, surCnx);

  const style = document.createElement("style");
  style.textContent = `
#moiTxt.coop-ok::after, #moiTxt.coop-moi::after, #moiTxt.coop-autre::after, #moiTxt.coop-seul::after { content: ""; width: 9px; height: 9px; border-radius: 50%; flex: none; box-shadow: 0 0 0 2px rgba(255,255,255,.7); }
#moiTxt.coop-ok::after { background: #3ecf5a; }
#moiTxt.coop-moi::after { background: #ff9a2e; animation: coopClign .7s infinite alternate; }
#moiTxt.coop-autre::after { background: #9aa0a6; animation: coopClign .7s infinite alternate; }
#moiTxt.coop-seul::after { background: #9aa0a6; }
#hud .pilule.nectar { touch-action: none; }
@keyframes coopClign { from { opacity: 1; } to { opacity: .25; } }`;
  document.head.appendChild(style);

  window.Coop = {
    reglages: R, recevoir: recevoirMsg, ev: evJeu, dessiner, tempo,
    ping: envoyerPing, emote: envoyerEmote, offrir: demanderDon, attraper: demanderAttrape,
    etat: () => ({ cnx: etatCnx, fluxOk, vuAutre, silence: Math.round(silenceAutre()), pause: enPauseHote(), pings: pings.map(p => ({ ty: p.ty, x: p.x, y: p.y, de: p.de })),
      emotes: emotes.map(e => ({ p: e.p, ty: e.ty, de: e.de })), dons: dons.map(d => ({ id: d.id, de: d.de, x: d.x, y: d.y, reste: +d.reste.toFixed(1) })),
      curseur: curseur && { x: curseur.x, y: curseur.y, ca: curseur.ca }, fete: fete && fete.txt, confettis: confettis.length, roue: roue && { liste: roue.liste, choix: roue.choix },
      icones: Object.keys(ICO) }),
  };

  // reprise d'une partie en cours après un rechargement de la page (une fois le jeu prêt)
  setTimeout(reprendre, 0);
})();
