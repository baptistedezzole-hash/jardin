// Jardin à deux — la serre est l'écran d'accueil (et le menu), plus un petit menu de pause en partie.
//
// Au lancement : la serre s'ouvre directement (plus d'écran titre). En bas à gauche, sur le dessin :
//   - l'autre : là / pas là (sa présence arrive par les relais, voir serre-local.js) ;
//   - « Jouer » (seul) ou « Jouer à deux » quand l'autre est dans la serre, avec un petit « Seul(e) » ;
//   - le jardin choisi (carte des jardins de niveaux.js), le son, et « code » (l'ancien écran titre, en secours).
// Le couple de téléphones est gardé dans localStorage (reseau.js, « jardin-couple ») : à chaque ouverture,
// Reseau.reprendreCouple() les remet dans LEUR salon, sans code.
//
// Démarrer à deux (messages { t: "serre", k, h } par les relais, jamais vus par le jeu) :
//   k "jouer"  : invitation (renvoyée toutes les 3 s tant qu'on attend) ;
//   k "ok"     : l'invité (rôle b) accepte l'invitation de l'hôte ;
//   k "go"     : l'hôte (rôle a) a lancé le choix des familles : l'invité le rejoint ;
//   k "annule" : invitation retirée ;  k "quitter" : retour à la serre pour les deux.
// L'hôte est toujours le rôle « a » du couple (c'est lui qui fait tourner la partie, comme avant).
//
// En partie : bouton pause en coin (au doigt) -> Reprendre / Retour à la serre / Son. En solo la partie s'arrête
// vraiment (Coop.tempo -> 0) ; à deux elle continue (l'autre joue encore).
//
// ?accueil=0 : ancien écran titre (tests automatiques d'avant). window.__accueil : accès pour les tests.
"use strict";
// Version du jeu, affichée en petit en bas à droite de la serre-accueil. Écrite par outils\jardin_publier.py à la publication
// (même valeur que VERSION dans sw.js, plus la date et l'heure de publication). En local : "dev".
const VERSION_JEU = {"v": "2026.1208-042b89b016", "date": "08/12 · 01h28"};
(function () {
  const q = (s) => document.querySelector(s);
  const P = new URLSearchParams(location.search);
  if (P.get("accueil") === "0") return;
  const html = document.documentElement;

  // ---------------------------------------------------------------- reprise d'une partie en cours (coop.js s'en charge)
  function repriseEnCours() {
    if (P.get("solo") === "1" || /salon=/.test(location.hash)) return true;
    try {
      const m = JSON.parse(sessionStorage.getItem("jardin-salon") || "null");
      if (!m || !m.salon) return false;
      if (m.role === "b") return true;
      return !!sessionStorage.getItem("jardin-hote");
    } catch (e) { return false; }
  }
  let codeOuvert = /salon=/.test(location.hash);       // lien d'invitation : l'écran titre fait son travail
  let tPremier = Date.now() + (repriseEnCours() ? 12000 : 0);
  if (!repriseEnCours()) html.classList.add("ja-attente");   // pas d'écran titre qui clignote avant la serre
  setTimeout(() => html.classList.remove("ja-attente"), 9000); // secours : la serre n'a pas pu s'ouvrir

  // ---------------------------------------------------------------- styles
  const css = document.createElement("style");
  css.textContent = `
html.ja-attente #ecranTitre .panneau { visibility: hidden; }
#ecranSerre.accueil .serreRetour { display: none; }
html.ja-code #btSerre { display: none !important; }
.jaBarre { position: absolute; left: max(12px, var(--sa-l)); right: max(12px, var(--sa-r)); bottom: max(8px, var(--sa-b)); z-index: 4;
  display: flex; flex-direction: row; align-items: center; justify-content: center; gap: 12px; pointer-events: none; }
.jaBarre .jaPC, .jaBarre .jaErreur { position: absolute; left: 50%; bottom: calc(100% + 8px); transform: translateX(-50%); max-width: 92%; }
.serre.tiroirOuvert .jaBarre { display: none; }
.jaBarre > * { pointer-events: auto; }
.jaBarre button { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.jaAutre { display: flex; align-items: center; gap: 7px; background: rgba(253,243,226,.9); color: #5a4326; font-weight: 800; font-size: 13.5px;
  padding: 4px 12px; border-radius: 999px; box-shadow: 0 2px 0 rgba(0,0,0,.18); white-space: nowrap; }
.jaAutre i { width: 10px; height: 10px; border-radius: 50%; background: #b9ab92; flex: none; }
.jaAutre.la i { background: #3ecf5a; box-shadow: 0 0 0 3px rgba(62,207,90,.25); }
.jaJouerRang { display: flex; align-items: center; gap: 10px; }
.jaJouer { min-width: 190px; min-height: 54px; font-size: 22px; border-radius: 18px; }
.jaJouer.duo { background: linear-gradient(#b07cff, #7d4fd6); box-shadow: 0 4px 0 #4f2a99; }
.jaJouer.attend { background: linear-gradient(#e9dcbf, #cdbb98); color: #5a4326; box-shadow: 0 4px 0 #9c8662; font-size: 17px; }
.jaJouer.invit { background: linear-gradient(#ffd54a, #f0a91c); color: #4a3008; box-shadow: 0 4px 0 #a86f05; animation: jaPouls 1s ease-in-out infinite; }
@keyframes jaPouls { 50% { transform: scale(1.06); } }
.jaPetit { background: rgba(253,243,226,.92); color: #5a4326; font-weight: 800; font-size: 14px; min-height: 40px; padding: 6px 12px; border-radius: 14px;
  box-shadow: 0 3px 0 rgba(0,0,0,.2); display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.jaPetit:active, .jaRond:active { transform: translateY(2px); box-shadow: 0 1px 0 rgba(0,0,0,.2); }
.jaRang { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; }
.jaRond { width: 40px; height: 40px; border-radius: 50%; background: rgba(253,243,226,.92); color: #5a4326; box-shadow: 0 3px 0 rgba(0,0,0,.2);
  display: flex; align-items: center; justify-content: center; padding: 0; font-weight: 900; font-size: 12px; }
.jaRond svg { width: 22px; height: 22px; }
.jaRond.coupe { opacity: .6; }
.jaJardin small.jaFleche { width: 0; height: 0; border: 6px solid transparent; border-left: 8px solid #8a7050; border-right: 0; margin-left: 2px; }
.jaPC { background: rgba(253,243,226,.96); color: #3b2a14; border-radius: 16px; padding: 8px 12px; font-weight: 800; font-size: 14px; text-align: center;
  box-shadow: 0 3px 0 #a07a45; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; }
.jaPC button { font-size: 14px; padding: 6px 12px; border-radius: 12px; min-height: 36px; }
.jaPC .non { background: none; color: #6b4a2b; text-decoration: underline; }
.jaErreur { color: #fff; background: rgba(190,40,40,.88); font-weight: 800; font-size: 13.5px; padding: 4px 12px; border-radius: 999px; }
html.tourne .jaBarre, html.basse .jaBarre { gap: 5px; }
.jaVersion { position: absolute; right: max(10px, var(--sa-r)); bottom: max(3px, var(--sa-b)); z-index: 5; pointer-events: none;
  font-size: 10px; font-weight: 700; letter-spacing: .02em; color: rgba(240,236,228,.82); text-shadow: 0 1px 2px rgba(0,0,0,.55); white-space: nowrap; }
.serre.tiroirOuvert .jaVersion { display: none; }
/* retour à la serre depuis l'écran du code : toujours visible en haut à gauche (le panneau du code dépasse sur un téléphone couché) */
#jaRetourSerre { display: none; position: fixed; top: 10px; left: max(12px, var(--sa-l)); z-index: 12; align-items: center; gap: 8px; text-decoration: none; }
#jaRetourSerre i { width: 0; height: 0; border: 7px solid transparent; border-right: 9px solid #8a7050; border-left: 0; }
html.ja-code:not(.ja-jeu) #jaRetourSerre { display: flex; }
/* ---- en partie : bouton pause en coin et menu */
#jaPauseBt { position: fixed; top: 5px; left: max(10px, var(--sa-l)); width: 36px; height: 36px; border-radius: 50%; z-index: 12; padding: 0;
  background: rgba(253,243,226,.94); box-shadow: 0 2px 0 rgba(0,0,0,.25); display: none; align-items: center; justify-content: center;
  -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
#jaPauseBt::before { content: ""; position: absolute; inset: -8px; }   /* zone de toucher plus grande que le bouton */
#jaPauseBt i { display: block; width: 5px; height: 15px; background: #5a4326; border-radius: 2px; margin: 0 2px; }
#jaPauseBt:active { transform: translateY(2px); }
html.ja-jeu #jaPauseBt { display: flex; }
html.ja-jeu #hud { padding-left: calc(max(10px, var(--sa-l)) + 44px); }
#jaPause { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; background: rgba(30,22,12,.55);
  touch-action: manipulation; }
#jaPause .jaCarte { background: rgba(253,243,226,.98); border-radius: 22px; padding: 16px 20px 12px; width: min(330px, 86%); box-shadow: 0 6px 0 #a07a45, 0 12px 34px rgba(0,0,0,.45);
  display: flex; flex-direction: column; gap: 10px; align-items: stretch; text-align: center; }
#jaPause h3 { margin: 0; font-size: 22px; color: #3d6b1e; }
#jaPause .gros { min-height: 50px; }
#jaPause .serreBt { background: linear-gradient(#8a6a3c, #5e4524); box-shadow: 0 4px 0 #3b2a14; }
#jaPause .petit { margin: 0; font-size: 13px; color: #6b5537; font-weight: 700; }
#jaPause .son { align-self: center; }
#jaPatience { position: fixed; inset: 0; z-index: 35; display: flex; align-items: center; justify-content: center; background: #cfe9ef;
  color: #3b2a14; font-weight: 900; font-size: 20px; }
#jaPatience span { background: rgba(253,243,226,.95); padding: 12px 22px; border-radius: 18px; box-shadow: 0 4px 0 #a07a45; }
`;
  document.head.appendChild(css);

  const ICO_SON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path class="ondes" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>`;
  const ICO_MUET = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6"/></svg>`;
  const sonCoupe = () => !!(window.Sons && Sons.coupe);
  function basculerSon() { if (!window.Sons) return; Sons.regler(!Sons.coupe); if (!Sons.coupe && Sons.jouer) Sons.jouer("clic"); majSon(); }
  function majSon() {
    document.querySelectorAll(".jaSon").forEach(b => {
      const c = sonCoupe();
      b.classList.toggle("coupe", c);
      if (b.classList.contains("jaRond")) b.innerHTML = c ? ICO_MUET : ICO_SON;
      else b.innerHTML = (c ? ICO_MUET : ICO_SON) + `<span>${c ? "Son coupé" : "Son"}</span>`;
    });
  }

  // ---------------------------------------------------------------- messages entre les deux téléphones
  const envoyer = (k, plus) => { try { if (Reseau.salon) Reseau.envoyer(Object.assign({ t: "serre", k, h: Date.now() }, plus || {})); } catch (e) {} };
  const duoPossible = () => !!(Reseau.couple && Reseau.couple() && Reseau.role);
  function autreDansLaSerre() { const a = window.SerreLocal && SerreLocal.autre(); return !!(a && a.lieu === "serre"); }

  // ---------------------------------------------------------------- la serre-accueil
  let ouvert = false, barre = null, inv = null, tInv = null, erreurTxt = "", tErreur = 0;
  function ouvrirAccueil() {
    if (!window.Serre || mode) return false;
    try { Serre.ouvrir(); } catch (e) { return false; }
    if (!window.__serre || !__serre.ouvert) return false;
    const ov = q("#ecranSerre"); if (!ov) return false;
    ov.classList.add("accueil");
    q("#ecranTitre").classList.add("cache");
    html.classList.remove("ja-attente", "ja-code");
    codeOuvert = false; ouvert = true;
    if (window.SerreLocal) SerreLocal.lieu("serre");
    if (Reseau.couple && Reseau.couple()) Reseau.reprendreCouple();
    installerBarre(ov);
    majBarre();
    verifierPC();
    return true;
  }
  function fermerAccueil() {
    ouvert = false; inv = null; clearInterval(tInv);
    const ov = q("#ecranSerre");
    if (window.Serre) Serre.fermer();
    if (ov) ov.classList.remove("accueil");
    if (window.SerreLocal) SerreLocal.lieu("partie");
  }

  function installerBarre(ov) {
    if (barre && barre.parentNode === ov) return;
    barre = document.createElement("div"); barre.className = "jaBarre";
    barre.innerHTML = `
      <div class="jaPC cache"></div>
      <div class="jaErreur cache"></div>
      <div class="jaAutre"><i></i><span></span></div>
      <div class="jaJouerRang"><button class="gros vert jaJouer">Jouer</button><button class="jaPetit jaSeul cache">Seul(e)</button><button class="jaPetit jaInviter cache">Inviter l'autre</button></div>
      <div class="jaRang">
        <button class="jaPetit jaJardin"></button>
        <button class="jaRond jaSon" aria-label="Son"></button>
        <button class="jaRond jaCode" aria-label="Code">code</button>
      </div>`;
    ov.appendChild(barre);
    if (!ov.querySelector(".jaVersion")) {
      const v = document.createElement("div"); v.className = "jaVersion";
      const pub = VERSION_JEU && typeof VERSION_JEU === "object";
      v.textContent = pub ? "Version " + VERSION_JEU.date : "Version dev";
      if (pub) v.title = VERSION_JEU.v;
      ov.appendChild(v);
    }
    barre.querySelector(".jaJouer").onclick = jouer;
    barre.querySelector(".jaSeul").onclick = () => { annulerInvitation(); demarrerSolo(); };
    barre.querySelector(".jaJardin").onclick = () => {
      if (!window.Niveaux) return;
      Niveaux.ouvrirCarte();
      const c = q("#nvCarte"); if (c) c.style.zIndex = 45;
    };
    barre.querySelector(".jaSon").onclick = basculerSon;
    barre.querySelector(".jaCode").onclick = ouvrirCode;
    // inviter : crée la partie et propose d'envoyer le lien (l'autre l'ouvre et arrive direct, sans code ;
    // ensuite le couple est gardé et vous vous retrouvez tout seuls dans la serre)
    barre.querySelector(".jaInviter").onclick = () => { ouvrirCode(); const c = q("#btCreer"); if (c) c.click(); };
    majSon();
  }

  function majBarre() {
    if (!barre || !ouvert) return;
    if (inv && Date.now() - inv.t > 30000) inv = null;   // invitation sans réponse : oubliée
    const couple = duoPossible(), la = couple && autreDansLaSerre(), ailleurs = couple && !la && !!(window.SerreLocal && SerreLocal.autre());
    const a = barre.querySelector(".jaAutre");
    a.classList.toggle("cache", !couple);
    a.classList.toggle("la", la || ailleurs);
    a.querySelector("span").textContent = la ? "L'autre est dans la serre" : ailleurs ? "L'autre est en partie" : "L'autre n'est pas là";
    const b = barre.querySelector(".jaJouer"), seul = barre.querySelector(".jaSeul");
    b.classList.remove("duo", "attend", "invit");
    if (inv && inv.k === "recue") { b.textContent = "Rejoindre la partie !"; b.classList.add("invit"); seul.textContent = "Plus tard"; seul.classList.remove("cache"); }
    else if (inv) { b.textContent = inv.k === "acceptee" ? "Connexion…" : "En attente de l'autre…"; b.classList.add("attend"); seul.textContent = "Annuler"; seul.classList.remove("cache"); }
    else if (la) { b.textContent = "Jouer à deux"; b.classList.add("duo"); seul.textContent = "Seul(e)"; seul.classList.remove("cache"); }
    else { b.textContent = "Jouer"; seul.classList.add("cache"); }
    barre.querySelector(".jaInviter").classList.toggle("cache", !!(inv || la));
    const j = barre.querySelector(".jaJardin");
    const n = window.Niveaux && Niveaux.courant;
    j.classList.toggle("cache", !n || (la && Reseau.role === "b"));   // à deux, c'est l'hôte qui choisit le jardin
    if (n) { const txt = `<img alt="" src="${n.ic}" style="width:28px;height:28px;object-fit:contain;vertical-align:middle;filter:drop-shadow(0 1px 1px rgba(0,0,0,.45))"><span>${n.nom}</span><small class="jaFleche"></small>`; if (j.dataset.k !== txt) { j.dataset.k = txt; j.innerHTML = txt; } }
    const er = barre.querySelector(".jaErreur");
    if (erreurTxt && Date.now() - tErreur > 6000) erreurTxt = "";
    er.textContent = erreurTxt; er.classList.toggle("cache", !erreurTxt);
    majSon();
  }
  function montrerErreur(t) { erreurTxt = t; tErreur = Date.now(); majBarre(); }

  // ---------------------------------------------------------------- jouer
  function jouer() {
    if (mode) return;
    if (inv && inv.k === "recue") { accepter(); return; }
    if (inv) return;                                   // on attend déjà l'autre
    if (duoPossible() && autreDansLaSerre()) {
      inv = { k: "envoyee", t: Date.now() };
      envoyer("jouer");
      clearInterval(tInv);
      tInv = setInterval(() => { if (!inv || inv.k !== "envoyee" || mode) { clearInterval(tInv); return; } envoyer("jouer"); }, 3000);
      majBarre();
      return;
    }
    demarrerSolo();
  }
  function annulerInvitation() {
    if (inv && inv.k !== "recue") envoyer("annule");
    inv = null; clearInterval(tInv); majBarre();
  }
  function accepter() {
    if (Reseau.role === "a") { demarrerHote(); return; }
    inv = { k: "acceptee", t: Date.now() };
    envoyer("ok");
    clearInterval(tInv);
    tInv = setInterval(() => { if (!inv || inv.k !== "acceptee" || mode) { clearInterval(tInv); return; } envoyer("ok"); }, 2000);
    majBarre();
  }
  function demarrerSolo() {
    fermerAccueil();
    q("#btSolo").click();   // le jeu fait le reste (plein écran, nouvelle partie)
  }
  function demarrerHote() {
    fermerAccueil();
    try { pleinEcran(); } catch (e) {}
    mode = "hote"; moi = "a"; S = null; familles = { a: null, b: null };
    Reseau.garderSession();
    montrerFamilles();
    envoyerEtatFamille();
    const t0 = Date.now();
    envoyer("go");
    const k = setInterval(() => {
      if (mode !== "hote" || S || familles.b || Date.now() - t0 > 30000) { clearInterval(k); return; }
      envoyer("go"); envoyerEtatFamille();
    }, 1500);
  }
  function demarrerInvite() {
    fermerAccueil();
    try { pleinEcran(); } catch (e) {}
    mode = "invite"; moi = "b"; S = null;
    Reseau.garderSession();
    q("#ecranTitre").classList.add("cache");
    const pat = document.createElement("div"); pat.id = "jaPatience"; pat.innerHTML = "<span>Connexion au jardin…</span>";
    (q("#scene") || document.body).appendChild(pat);
    const t0 = Date.now();
    const bonjour = () => Reseau.envoyer({ t: "act", a: "bonjour" });
    bonjour();
    const k = setInterval(() => {
      if (mode !== "invite") { clearInterval(k); pat.remove(); return; }
      if (V.ph !== "titre") { clearInterval(k); pat.remove(); return; }
      if (Date.now() - t0 > 30000) { clearInterval(k); pat.remove(); quitterPartie(false); montrerErreur("L'autre ne répond pas."); return; }
      bonjour();
    }, 1500);
  }

  function recevoir(m) {
    if (!m || m.t !== "serre" || !m.k) return;
    if (typeof m.h === "number" && Date.now() - m.h > 60000) return;   // vieux message rejoué par un relais
    switch (m.k) {
      case "jouer":
        if (mode) return;
        if (inv && inv.k === "envoyee") { accepter(); return; }      // on s'est invités en même temps
        if (!inv) { inv = { k: "recue", t: Date.now() }; try { Sons.jouer("recompense"); } catch (e) {} }
        else inv.t = Date.now();
        majBarre();
        break;
      case "annule":
        if (inv && inv.k === "recue") { inv = null; majBarre(); }
        break;
      case "ok":
        if (!mode && Reseau.role === "a" && inv && inv.k === "envoyee") demarrerHote();
        break;
      case "go":
        if (!mode && Reseau.role === "b" && inv && (inv.k === "envoyee" || inv.k === "acceptee")) demarrerInvite();
        break;
      case "quitter":
        if (mode === "hote" || mode === "invite") quitterPartie(false);
        break;
    }
  }
  Reseau.ecouter(recevoir);

  // ---------------------------------------------------------------- l'ancien écran titre, en secours (code)
  function ouvrirCode() {
    annulerInvitation();
    fermerAccueil();
    codeOuvert = true;
    try { Reseau.fermer(); } catch (e) {}   // le salon du couple est rouvert au retour à la serre
    html.classList.add("ja-code");
    q("#menuPrincipal").classList.remove("cache"); q("#attente").classList.add("cache");
    q("#ecranTitre").classList.remove("cache");
    let r = q("#jaRetourSerre");
    if (!r) {
      r = document.createElement("button"); r.id = "jaRetourSerre"; r.className = "jaPetit"; r.innerHTML = "<i></i>Retour à la serre";
      r.onclick = () => { if (mode === "hote" && !S) { try { Reseau.fermer(); } catch (e) {} } quitterPartie(false); };
      document.body.appendChild(r);
    }
  }

  // ---------------------------------------------------------------- quitter la partie (retour à la serre)
  function cacher(s) { const e = q(s); if (e) e.classList.add("cache"); }
  function quitterPartie(prevenir) {
    if (prevenir && (mode === "hote" || mode === "invite")) { envoyer("quitter"); setTimeout(() => envoyer("quitter"), 800); setTimeout(() => envoyer("quitter"), 2000); }
    fermerPause();
    try { sessionStorage.removeItem("jardin-hote"); sessionStorage.removeItem("jardin-salon"); } catch (e) {}
    mode = null; moi = "a"; S = null; V = vueVide(); familles = { a: null, b: null };
    finFaite = false; recCle = ""; savaisCle = ""; cartesCle = ""; hudCle = ""; dernierEvVu = 0; enAttente = []; carteChoisie = null;
    ANIM.clear(); PARTICULES.length = 0; TEXTES.length = 0;
    try { if (window.PlantesAnim) PlantesAnim.oublier(); if (window.MonstresAnim) MonstresAnim.vider(); } catch (e) {}
    ["#hud", "#cartes", "#ecranFamille", "#ecranRecompense", "#ecranFin", "#bandeau", "#bulleInfo", "#btObjets", "#panneauObjets", "#nvCarte", "#jaPatience"].forEach(cacher);
    q("#menuPrincipal").classList.remove("cache"); q("#attente").classList.add("cache");
    codeOuvert = false;
    html.classList.remove("ja-code", "ja-jeu");
    if (!ouvrirAccueil()) q("#ecranTitre").classList.remove("cache");
  }
  // fin de partie : « La serre » ramène à la serre-accueil (et l'autre aussi)
  document.addEventListener("click", (e) => {
    if (!e.target.closest || !e.target.closest("#btSerreFin")) return;
    e.stopImmediatePropagation(); e.preventDefault();
    quitterPartie(true);
  }, true);

  // ---------------------------------------------------------------- menu de pause
  let pause = null, enPause = false;
  const tempo0 = window.Coop && Coop.tempo;
  if (tempo0) Coop.tempo = () => (enPause && mode === "solo" ? 0 : tempo0());
  const bt = document.createElement("button");
  bt.id = "jaPauseBt"; bt.setAttribute("aria-label", "Menu"); bt.innerHTML = "<i></i><i></i>";
  bt.addEventListener("pointerdown", (e) => e.stopPropagation());
  bt.onclick = (e) => { e.stopPropagation(); ouvrirPause(); };
  (q("#scene") || document.body).appendChild(bt);
  function ouvrirPause() {
    if (!mode || pause) return;
    enPause = true;
    pause = document.createElement("div"); pause.id = "jaPause";
    const duo = mode !== "solo";
    pause.innerHTML = `<div class="jaCarte"><h3>${duo ? "Menu" : "Pause"}</h3>
      <button class="gros vert reprendre">Reprendre</button>
      <button class="gros serreBt">Retour à la serre</button>
      <button class="jaPetit jaSon son"></button>
      ${duo ? `<p class="petit">La partie continue pendant ce temps. « Retour à la serre » vous y ramène tous les deux.</p>` : ""}</div>`;
    pause.addEventListener("pointerdown", (e) => e.stopPropagation());
    pause.onclick = (e) => { if (e.target === pause) fermerPause(); };
    pause.querySelector(".reprendre").onclick = fermerPause;
    pause.querySelector(".serreBt").onclick = () => quitterPartie(true);
    pause.querySelector(".son").onclick = basculerSon;
    (q("#scene") || document.body).appendChild(pause);
    majSon();
  }
  function fermerPause() { enPause = false; if (pause) { pause.remove(); pause = null; } }

  // ---------------------------------------------------------------- récupérer la serre du PC (une fois, si le PC répond)
  let pcVu = false;
  async function verifierPC() {
    if (pcVu || !barre) return;
    pcVu = true;
    try { if (localStorage.getItem("jardin-serre-import")) return; } catch (e) { return; }
    if (/\.github\.io$/i.test(location.hostname) || location.protocol === "file:") return;   // l'adresse fixe n'a pas de PC derrière
    let e = null;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
      const r = await fetch(Reseau.base + "api/serre", { cache: "no-store", signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) e = await r.json();
    } catch (x) { return; }
    if (!e || typeof e.graines !== "number" || !(e.graines > 0 || (e.debloques || []).length)) return;
    const d = barre.querySelector(".jaPC");
    d.innerHTML = `<span>Une serre est gardée sur le PC.</span><button class="gros vert oui">Récupérer</button><button class="non">Non merci</button>`;
    d.classList.remove("cache");
    const fin = (v) => { try { localStorage.setItem("jardin-serre-import", v); } catch (x) {} d.classList.add("cache"); };
    d.querySelector(".oui").onclick = () => { const ok = window.SerreLocal && SerreLocal.importer(e); if (ok === false) { montrerErreur("Récupération impossible."); return; } fin("1"); };
    d.querySelector(".non").onclick = () => fin("non");
  }

  // ---------------------------------------------------------------- surveillance douce
  setInterval(() => {
    html.classList.toggle("ja-jeu", !!mode && !ouvert);
    if (mode && codeOuvert && S) { codeOuvert = false; html.classList.remove("ja-code"); }
    if (!mode && pause) fermerPause();
    if (ouvert) { if (window.__serre && !__serre.ouvert) { ouvert = false; } else { majBarre(); return; } }
    // rien à l'écran (lancement, partie finie ailleurs, reprise ratée) : la serre redevient l'accueil
    if (!mode && !codeOuvert && Date.now() >= tPremier) ouvrirAccueil();
  }, 300);

  window.__accueil = {
    get ouvert() { return ouvert; }, get inv() { return inv; }, get enPause() { return enPause; },
    jouer, accepter, quitter: quitterPartie, ouvrirPause, fermerPause, ouvrirCode, ouvrirAccueil,
  };
})();
