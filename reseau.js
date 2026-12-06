// Jardin à deux — réseau du salon à deux.
// Deux façons, même interface pour le jeu :
//  - « relais » : relais publics gratuits (relais.js), sans le PC. C'est le mode de l'adresse fixe (GitHub Pages).
//  - « serveur » : le petit serveur jardin.py du PC (SSE puis long-polling), gardé pour le jeu servi par le PC.
// Choix : ?reseau=relais|serveur, sinon relais sur github.io, sinon le serveur s'il répond, sinon relais.
// Erreurs réseau : toujours un message clair en français (jamais « Failed to fetch »), et plusieurs essais avant d'abandonner.
// Le couple (salon + rôle + clé) est gardé dans localStorage « jardin-couple » : à chaque ouverture, reprendreCouple()
// rebranche les deux téléphones sur LEUR salon, sans code. Les messages { t: "serre" } (serre partagée, accueil)
// vont aux écouteurs (Reseau.ecouter), jamais au jeu.
"use strict";

const Reseau = (() => {
  const base = location.pathname.replace(/[^/]*$/, "");
  const ALPHA = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const MSG_RESEAU = "Pas de connexion pour jouer à deux. Vérifie le wifi ou la 4G.";
  let salon = null, role = null, cle = null;
  let surMessage = () => {}, surEtatCnx = () => {};
  let mode = null, dernierMsg = 0, ferme = false, autreId = null;
  const ecouteurs = [];
  const attendre = (ms) => new Promise(r => setTimeout(r, ms));

  function erreurClaire(e) {
    if (e && e.claire) return e;
    const er = new Error(MSG_RESEAU); er.claire = true; er.reseau = true; return er;
  }
  function erreurJeu(txt) { const er = new Error(txt); er.claire = true; return er; }

  function recu(msgs) {
    dernierMsg = Date.now();
    surEtatCnx(true);
    for (const m of msgs) {
      try {
        if (m && m.t === "serre") { for (const f of ecouteurs) { try { f(m); } catch (e) { console.error(e); } } }
        else surMessage(m);
      } catch (e) { console.error(e); }
    }
  }
  function memoriser(plus) {
    if (plus && plus.autre) autreId = plus.autre;
    try { sessionStorage.setItem("jardin-salon", JSON.stringify(Object.assign({ salon, role, cle, mode }, plus || {}))); } catch (e) {}
    garderCouple();
  }
  // le couple de téléphones, gardé pour toujours (mode relais seulement : le salon du PC disparaît quand il s'éteint)
  function garderCouple() {
    if (mode !== "relais" || !salon || !role || !cle) return;
    const autre = autreId || (RL.s && RL.s.autre) || null, avant = lireCouple();
    // un salon créé par erreur (personne n'est venu) ne remplace jamais le vrai couple déjà gardé
    if (avant && avant.salon !== salon && role === "a" && !autre) return;
    try { localStorage.setItem("jardin-couple", JSON.stringify({ salon, role, cle, autre, quand: Date.now() })); } catch (e) {}
  }
  function lireCouple() { try { const c = JSON.parse(localStorage.getItem("jardin-couple") || "null"); return c && c.salon && c.role && c.cle ? c : null; } catch (e) { return null; } }
  function lireMemoire() { try { return JSON.parse(sessionStorage.getItem("jardin-salon") || "null"); } catch (e) { return null; } }

  // ------------------------------------------------------------------ choix du mode
  async function choisirMode() {
    if (mode) return mode;
    const p = new URLSearchParams(location.search).get("reseau");
    if (p === "relais" || p === "serveur") return (mode = p);
    if (/\.github\.io$/i.test(location.hostname) || location.protocol === "file:") return (mode = "relais");
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3000);
      const r = await fetch(base + "api/info", { cache: "no-store", signal: ctl.signal });
      clearTimeout(t);
      if (r.ok) { const j = await r.json(); if (j && typeof j === "object") return (mode = "serveur"); }
    } catch (e) {}
    return (mode = "relais");
  }

  // ------------------------------------------------------------------ mode serveur (jardin.py)
  const SV = { es: null, enPoll: false, file: [], envoi: false };
  async function post(chemin, corps) {
    let r;
    try { r = await fetch(base + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps || {}) }); }
    catch (e) { throw erreurClaire(e); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { if (j.erreur) throw erreurJeu(j.erreur); throw erreurClaire(); }
    return j;
  }
  async function postInsistant(chemin, corps) {      // 3 essais espacés avant d'abandonner
    let der;
    for (let i = 0; i < 3; i++) {
      try { return await post(chemin, corps); } catch (e) { der = e; if (!e.reseau) throw e; await attendre(1200 * (i + 1)); }
    }
    throw der;
  }
  function q() { return "salon=" + encodeURIComponent(salon) + "&cle=" + encodeURIComponent(cle); }
  function ouvrirFlux() {
    if (ferme) return;
    if (SV.enPoll) return poll();
    let es;
    try { es = SV.es = new EventSource(base + "api/flux?" + q()); } catch (e) { SV.enPoll = true; return poll(); }
    let bonjour = false;
    const garde = setTimeout(() => { if (!bonjour) { es.close(); SV.enPoll = true; poll(); } }, 5000);
    es.addEventListener("bonjour", () => { bonjour = true; clearTimeout(garde); dernierMsg = Date.now(); surEtatCnx(true); });
    es.onmessage = (ev) => { try { recu(JSON.parse(ev.data)); } catch (e) {} };
    es.onerror = () => {
      clearTimeout(garde);
      es.close(); SV.es = null; surEtatCnx(false);
      if (!bonjour) SV.enPoll = true;
      setTimeout(ouvrirFlux, 800);
    };
  }
  async function poll() {
    while (!ferme) {
      try {
        const r = await fetch(base + "api/attendre?" + q(), { cache: "no-store" });
        if (r.status === 404) { surEtatCnx(false, "perdu"); return; }
        const j = await r.json();
        if (j.msgs && j.msgs.length) recu(j.msgs); else { dernierMsg = Date.now(); surEtatCnx(true); }
      } catch (e) { surEtatCnx(false); await attendre(1000); }
    }
  }
  async function viderServeur() {
    if (SV.envoi || !SV.file.length || !salon) return;
    SV.envoi = true;
    let lot = SV.file.splice(0, 40);
    const dernierEtat = lot.filter(m => m.t === "etat").pop();
    lot = lot.filter(m => m.t !== "etat"); if (dernierEtat) lot.push(dernierEtat);
    try { await post("api/envoi?" + q(), { msgs: lot }); }
    catch (e) { SV.file = lot.filter(m => m.t !== "etat").concat(SV.file); await attendre(500); }
    SV.envoi = false;
    if (SV.file.length) viderServeur();
  }

  // ------------------------------------------------------------------ mode relais (sans le PC)
  const RL = { s: null, presence: 0, bonjour: 0, recuAutre: false };
  function nouveauCode() { const b = crypto.getRandomValues(new Uint8Array(4)); return [...b].map(x => ALPHA[x % ALPHA.length]).join(""); }
  function nouvelId() { return "j" + [...crypto.getRandomValues(new Uint8Array(9))].map(x => x.toString(36).padStart(2, "0")).join("").slice(0, 16); }
  async function ouvrirRelais(code, r, id, autre) {
    if (RL.s) { RL.s.fermer(); RL.s = null; }
    clearInterval(RL.presence); clearInterval(RL.bonjour);
    RL.recuAutre = false;
    const s = Relais.Salon(code, r, id, (msgs) => { if (r === "b") RL.recuAutre = true; recu(msgs); }, (ok) => surEtatCnx(ok),
      { autre, surAutre: (x) => memoriser({ autre: x }) });
    RL.s = s;
    try { await s.demarrer(); } catch (e) { throw e.message ? erreurJeu(e.message) : erreurClaire(e); }
    let ok = await s.attendreConnexion(9000);
    if (!ok) { s.relancer(); ok = await s.attendreConnexion(6000); }
    if (!ok) { s.fermer(); RL.s = null; throw erreurClaire(); }
    return s;
  }
  function entretien(s) {
    s.presence();
    RL.presence = setInterval(() => s.presence(), 45000);
    if (s.role === "b") {   // l'invité redit bonjour tant que l'hôte n'a rien répondu (l'hôte était peut-être en veille)
      RL.bonjour = setInterval(() => { if (!RL.recuAutre && !ferme) s.envoyer({ t: "act", a: "bonjour" }); }, 2000);
    }
  }
  async function attendreQue(f, ms) { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await attendre(100); return f(); }

  async function creerRelais() {
    salon = nouveauCode(); role = "a"; cle = nouvelId();
    const s = await ouvrirRelais(salon, "a", cle, null);
    memoriser();
    entretien(s);
    return { salon, role };
  }
  async function rejoindreRelais(code, m) {
    if (m && m.salon === code && m.mode === "relais") {           // même téléphone qui revient : il reprend sa place
      salon = m.salon; role = m.role; cle = m.cle;
      const s = await ouvrirRelais(salon, role, cle, m.autre || null);
      entretien(s);
      return { salon, role, reprise: true };
    }
    const id = nouvelId();
    const s = await ouvrirRelais(code, "b", id, null);
    await attendreQue(() => s.presenceA, 4500);
    if (!s.presenceA) { await attendreQue(() => s.presenceA, 3500); }
    const A = s.presenceA, B = s.presenceB, maint = Date.now();
    if (!A || maint - A.t > 12 * 3600e3) { s.fermer(); RL.s = null; throw erreurJeu("Ce code n'existe pas."); }
    if (B && B.id !== id && maint - B.t < 3 * 60e3) { s.fermer(); RL.s = null; throw erreurJeu("La partie est déjà complète."); }
    salon = code; role = "b"; cle = id;
    memoriser();
    entretien(s);
    return { salon, role };
  }

  // ------------------------------------------------------------------ interface pour le jeu
  return {
    get role() { return role; }, get salon() { return salon; }, get mode() { return mode; },
    // ---- serre partagée et couple mémorisé
    ecouter(f) { if (typeof f === "function" && !ecouteurs.includes(f)) ecouteurs.push(f); },
    enLigne() {
      if (ferme || !salon) return false;
      if (mode === "relais") return !!(RL.s && RL.s.connecte());
      return !!SV.es || SV.enPoll;
    },
    couple: lireCouple,
    oublierCouple() { try { localStorage.removeItem("jardin-couple"); } catch (e) {} },
    garderSession() { memoriser(); },
    // rebranche ce téléphone sur son salon à deux mémorisé, sans attendre (les relais se reconnectent seuls, même après une coupure)
    reprendreCouple() {
      if (salon && !ferme) return true;
      const c = lireCouple(); if (!c) return false;
      ferme = false; mode = "relais"; salon = c.salon; role = c.role; cle = c.cle; autreId = c.autre || null;
      if (RL.s) { RL.s.fermer(); RL.s = null; }
      clearInterval(RL.presence); clearInterval(RL.bonjour);
      const s = Relais.Salon(salon, role, cle, (msgs) => { if (role === "b") RL.recuAutre = true; recu(msgs); }, (ok) => surEtatCnx(ok),
        { autre: autreId, surAutre: (x) => { autreId = x; garderCouple(); } });
      RL.s = s;
      s.demarrer().then(() => { s.presence(); RL.presence = setInterval(() => s.presence(), 45000); }).catch(() => {});
      return true;
    },
    base,
    sur(fMsg, fCnx) { surMessage = fMsg; surEtatCnx = fCnx || (() => {}); },
    async creer() {
      ferme = false;
      if ((await choisirMode()) === "relais") return creerRelais();
      const j = await postInsistant("api/creer");
      salon = j.salon; role = j.role; cle = j.cle; memoriser(); ouvrirFlux(); return j;
    },
    async rejoindre(code) {
      ferme = false;
      code = (code || "").toUpperCase().trim();
      const m = lireMemoire();
      if (m && m.mode) mode = m.mode;
      if ((await choisirMode()) === "relais") return rejoindreRelais(code, m);
      if (m && m.salon === code) { salon = m.salon; role = m.role; cle = m.cle; ouvrirFlux(); return { salon, role, reprise: true }; }
      const j = await postInsistant("api/rejoindre", { salon: code }); salon = j.salon; role = j.role; cle = j.cle; memoriser(); ouvrirFlux(); return j;
    },
    envoyer(m) {
      if (mode === "relais") { if (RL.s) RL.s.envoyer(m); return; }
      SV.file.push(m); viderServeur();
    },
    // rouvre la connexion tout de suite (retour de veille : elle peut être morte sans le dire)
    relancer() {
      if (ferme || !salon) return;
      if (mode === "relais") { if (RL.s) { RL.s.relancer(); setTimeout(() => RL.s && RL.s.presence(), 1500); } return; }
      if (SV.es) { try { SV.es.close(); } catch (e) {} SV.es = null; ouvrirFlux(); }
    },
    depuisDernier() { return Date.now() - dernierMsg; },
    async info() {
      if (mode === "relais") return { url: location.origin + base };
      try { return await (await fetch(base + "api/info")).json(); } catch (e) { return {}; }
    },
    qr() { return mode === "relais" ? null : base + "api/qr.png?salon=" + salon; },
    fermer() { ferme = true; if (SV.es) SV.es.close(); if (RL.s) RL.s.fermer(); clearInterval(RL.presence); clearInterval(RL.bonjour); },
  };
})();
