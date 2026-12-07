// Jardin à deux — la serre gardée DANS le téléphone (sans PC, hors ligne), et partagée à deux par les relais.
// Remplace l'ancien serveur (serre_serveur.py / api/serre) : mêmes règles, mêmes réponses, mais calculées ici.
// serre.js lui parle par SerreLocal.requete(chemin, corps), qui répond comme l'ancien serveur ({ ok, etat, ... }
// ou une erreur avec .code 400 / 404 / 409 et le même message).
//
// ================================ STRUCTURE DES DONNÉES (localStorage « jardin-serre-local ») ================================
// Pensée pour être FUSIONNÉE sans rien perdre : chaque élément a une clé unique, et deux copies se fusionnent élément par élément.
//   {
//     f: 1,                                  // format
//     gains:  { "<partie>": { n, p, w, t } }, // graines GAGNÉES. n = graines, p = parties comptées (1 ; 0 pour une récompense),
//                                            //   w = victoires (0/1), t = date (s). Clé = id unique de la partie / de la récompense.
//                                            //   Fusion : union ; même clé -> le plus grand n (et p, w).
//     deb:    { "<article>": t },            // articles débloqués (catalogue). Fusion : union.
//     choix:  { "<emplacement>": { id, t } },// pot / lumière choisis. Fusion : le plus récent (t) gagne.
//     deco:   { "<article>": { x, y, t } },  // déco posée (0..1 dans la scène). Fusion : le plus récent gagne.
//     plants: { "<pid>": { pid, k, pot, t0, p, eau, m, ta, nu, na, ch, duo, ar } }
//                                            // plantes semées : k = semis, pot = n° de pot, t0 = date du semis, p = pousse 0..1,
//                                            //   eau 0..1, m = date du dernier calcul, ta = dernière taille, nu = nuisible,
//                                            //   na = arrivée du prochain nuisible, ch = nb de chasses, duo = dernier arrosage à deux,
//                                            //   ar = dernier arrosage. Fusion : les deux copies avancées à la même date,
//                                            //   puis la progression la plus avancée gagne (max de p, eau, ta, duo, ar ; ch le plus grand
//                                            //   décide du nuisible). Deux plantes sur le même pot : la plus ancienne garde le pot,
//                                            //   l'autre va au pot libre suivant (ou est remboursée s'il n'y en a pas).
//     mur:    { "<pid>": { k, t } },         // 07/12 : plantes arrivées à maturité (notées une fois). La 1re maturité d'une espèce
//                                            //   débloque sa FORME DE SERRE (plante plus forte, présente dès la vague 1). Fusion : union, plus petit t.
//     amel:   { "<pid>": { c, k, t } },      // 07/12 : amélioration CHOISIE pour une maturité : c = force | nectar | coeur. Fusion : plus petit t.
//   }
// Valeurs CALCULÉES (jamais stockées, donc jamais en conflit) :
//   total = somme des n ; parties = somme des p ; victoires = somme des w ;
//   graines = total − coût des articles débloqués − coût des semis plantés (jamais sous 0 : si les deux téléphones dépensent
//             les mêmes graines hors ligne, les deux achats sont gardés) ;
//   score = nb de débloqués + parties // 2 ; stade = palier du catalogue (stades[].min) ; nb de pots, bonus du jardin, etc.
//
// ================================ BRANCHEMENTS POUR LA PROGRESSION ================================
//   SerreLocal.gain(cle, n, { parties, victoires })  -> ajoute n graines une seule fois pour cette clé (ex. "niveau-3-etoile")
//   SerreLocal.etat()        -> l'état public (graines, total, debloques, stade, jardin...)
//   SerreLocal.ecouter(f)    -> f(etat) à chaque changement (action locale ou fusion venue de l'autre téléphone)
//   SerreLocal.brut()        -> les données ci-dessus ; SerreLocal.fusionner(autre) -> fusion sûre (export / import)
//
// ================================ SYNCHRO À DEUX (messages { t: "serre", k } par Reseau) ================================
//   k:"h"  battement { v: empreinte, lieu }  — toutes les 2,5 s quand le salon du couple est ouvert ;
//   k:"e"  l'état brut complet               — envoyé quand les empreintes diffèrent (au plus toutes les 2 s) et après une action ;
//   k:"f"  une action à rejouer chez l'autre (pot qui saute, arrosage à deux) ; k:"p" la présence (doigt de l'autre).
"use strict";
(function () {
  const CLE = "jardin-serre-local";
  const MAX_GAIN = 60;
  const REG0 = { pots_base: 3, pots_par_stade: 1, eau_heures: 10, soif: 0.25, taille_heures: 2, taille_gain: 0.08,
    duo_gain: 0.06, duo_secondes: 10, nuisible_heures: [1.5, 4], chasse_gain: 0.03, bonus_max: 60 };
  let CAT = { stades: [{ min: 0, nom: "Petite serre" }], articles: [] };
  let DEC = 0;                       // secondes ajoutées à l'horloge (tests seulement : route « temps »)
  const now = () => Date.now() / 1000 + DEC;
  const vide = () => ({ f: 1, gains: {}, deb: {}, choix: {}, deco: {}, plants: {}, mur: {}, amel: {} });
  const CHAMPS = ["gains", "deb", "choix", "deco", "plants", "mur", "amel"];
  // 07/12 : la serre rend plus forte. Plafonds des améliorations choisies à chaque maturité.
  const AMEL = { force_max: 3, coeurs_max: 3, nectar: 15, nectar_max: 90 };
  // pousse gagnée en jouant une partie (heures de pousse, plantes arrosées ; moitié si le pot est sec)
  const POUSSE_PARTIE = { defaite: 0.5, victoire: 1 };
  let L = lire();
  const PRES = {};                   // qui -> { x, y, o, c, t, vu } (en mémoire)
  const FIL = []; let FILN = 0;      // dernières actions (les siennes et celles de l'autre)
  const ARROSE = {};                 // pot -> { qui, t } : arrosage à deux
  const ecouteurs = [];
  let autre = null;                  // { vu (ms), lieu, v } : le dernier battement de l'autre téléphone

  // ------------------------------------------------------------ catalogue
  const arts = () => { const m = {}; (CAT.articles || []).forEach(a => { if (a && a.id) m[a.id] = a; }); return m; };
  const semis = () => { const m = {}; (CAT.semis || []).forEach(s => { if (s && s.k) m[s.k] = s; }); return m; };
  const reg = () => Object.assign({}, REG0, CAT.jardin || {});

  // ------------------------------------------------------------ stockage
  function lire() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(CLE) || "null"); } catch (e) {}
    return propre(d);
  }
  function propre(d) {
    const e = vide();
    if (!d || typeof d !== "object") return e;
    for (const k of CHAMPS) if (d[k] && typeof d[k] === "object" && !Array.isArray(d[k])) e[k] = d[k];
    return e;
  }
  function ecrire() { try { localStorage.setItem(CLE, JSON.stringify(L)); } catch (e) {} }
  // un autre onglet du même téléphone a écrit : on fusionne (rien n'est perdu)
  addEventListener("storage", (ev) => { if (ev.key === CLE && ev.newValue) { try { if (fusionnerDans(JSON.parse(ev.newValue), false)) prevenir(); } catch (e) {} } });

  // ------------------------------------------------------------ calculs (identiques à serre_serveur.py)
  function comptes() {
    let total = 0, parties = 0, victoires = 0;
    for (const g of Object.values(L.gains)) { total += +g.n || 0; parties += +g.p || 0; victoires += +g.w || 0; }
    return { total, parties, victoires };
  }
  function debloques() { return Object.keys(L.deb).sort((a, b) => (L.deb[a] - L.deb[b]) || (a < b ? -1 : 1)); }
  const score = () => debloques().length + Math.floor(comptes().parties / 2);
  function stade() { const s = score(); let n = 0; (CAT.stades || []).forEach((st, i) => { if (s >= (st.min || 0)) n = i; }); return n; }
  function nbPots() {
    const r = reg(), A = arts();
    let n = r.pots_base + r.pots_par_stade * stade();
    for (const i of debloques()) if (A[i]) n += parseInt(A[i].pots || 0, 10) || 0;
    return Math.min(n, 12);
  }
  // plantes placées : pot -> plante (conflits réglés de façon identique sur les deux téléphones)
  function placement() {
    const n = nbPots(), parPot = new Array(n).fill(null), rembourse = [];
    const liste = Object.values(L.plants).filter(p => p && p.k).sort((a, b) => (a.t0 - b.t0) || (a.pid < b.pid ? -1 : 1));
    for (const p of liste) {
      let i = p.pot | 0;
      if (i < 0 || i >= n || parPot[i]) { i = parPot.findIndex(x => !x); }
      if (i < 0) { rembourse.push(p); continue; }
      parPot[i] = p;
      p.pot = i;
    }
    return { parPot, rembourse };
  }
  function graines() {
    const A = arts(), S = semis();
    let g = comptes().total;
    for (const i of debloques()) g -= (A[i] && A[i].cout) || 0;
    for (const p of placement().parPot) if (p) g -= (S[p.k] && S[p.k].cout) || 0;
    return Math.max(0, g);
  }
  function prochainNuisible(t) { const [a, b] = reg().nuisible_heures; return t + (a + Math.random() * (b - a)) * 3600; }
  function avancer(pot, t) {
    if (!pot.k) { pot.m = t; return; }
    const t0 = +(pot.m == null ? t : pot.m);
    if (t <= t0) return;
    const r = reg();
    const duree = Math.max(0.05, +((semis()[pot.k] || {}).heures || 3));
    const vidange = 1 / Math.max(0.1, r.eau_heures);
    const secher = (a, b) => { pot.eau = Math.max(0, (pot.eau || 0) - (b - a) / 3600 * vidange); };
    const croitre = (a, b) => {
      const h = (b - a) / 3600, e = pot.eau || 0;
      const mouille = Math.min(h, e / vidange), sec = h - mouille;
      pot.p = Math.min(1, (pot.p || 0) + (mouille + sec * r.soif) / duree);
      pot.eau = Math.max(0, e - h * vidange);
    };
    if (pot.nu || (pot.p || 0) >= 1) secher(t0, t);
    else if ((pot.na == null ? 1e18 : pot.na) <= t) {
      const na = Math.max(t0, pot.na);
      croitre(t0, na); secher(na, t);
      if ((pot.p || 0) < 1) pot.nu = true;
    } else croitre(t0, t);
    pot.m = t;
  }
  const stadePlante = (p) => { const v = p.p || 0; return v >= 1 ? 4 : v >= .6 ? 3 : v >= .3 ? 2 : v >= .1 ? 1 : 0; };
  const peutTailler = (p, t) => !!p.k && (p.p || 0) >= .3 && (p.p || 0) < 1 && !p.nu && t - (p.ta || 0) >= reg().taille_heures * 3600;
  // pots à jour à la date t (avance les plantes en mémoire ; écrit seulement lors d'une action)
  function potsA(t) { const { parPot } = placement(); parPot.forEach(p => p && avancer(p, t)); return parPot; }
  function bonusJardin(t) {
    const S = semis(); let tot = 0;
    for (const p of potsA(t)) if (p && (p.p || 0) >= 1 && (p.eau || 0) > 0) tot += parseInt(((S[p.k] || {}).bonus || {}).nectar || 0, 10) || 0;
    return Math.min(tot, parseInt(reg().bonus_max, 10));
  }
  function jardinPublic() {
    const t = now(), pots = [];
    potsA(t).forEach((p, i) => {
      if (!p) { pots.push({ i }); return; }
      pots.push({ i, k: p.k, p: Math.round((p.p || 0) * 1e4) / 1e4, eau: Math.round((p.eau || 0) * 1e4) / 1e4,
        st: stadePlante(p), nu: !!p.nu, taille: peutTailler(p, t) });
    });
    const pres = {};
    for (const [q, d] of Object.entries(PRES)) if (d.t >= t - 8) pres[q] = d;
    return { pots, bonus: bonusJardin(t), pres, fil: FIL.filter(f => f.t >= t - 20).slice(-24), n: FILN, t };
  }
  function choixPublic() {
    const c = { pot: "pot_terre", lumiere: "lum_chaude" };
    for (const [k, v] of Object.entries(L.choix)) if (v && v.id) c[k] = v.id;
    return c;
  }
  function decoPublic() { const d = {}; for (const [k, v] of Object.entries(L.deco)) if (v) d[k] = { x: v.x, y: v.y }; return d; }
  // 07/12 : plantes mûres notées (une seule fois) ; espèces déjà mûries ; améliorations choisies et leur total
  function noterMures(t) {
    let n = 0;
    potsA(t).forEach(p => { if (p && (p.p || 0) >= 1 && !L.mur[p.pid]) { L.mur[p.pid] = { k: p.k, t: Math.round(t) }; n++; } });
    if (n) { ecrire(); envoyerEtat(false); }
  }
  function especes() {
    const e = {};
    for (const m of Object.values(L.mur)) if (m && m.k && (!(m.k in e) || +m.t < e[m.k])) e[m.k] = +m.t || 0;
    return e;
  }
  function bonusAmel() {
    const pal = {}; let nectar = 0, coeurs = 0;
    for (const a of Object.values(L.amel)) {
      if (!a) continue;
      if (a.c === "force" && a.k) pal[a.k] = (pal[a.k] || 0) + 1;
      else if (a.c === "nectar") nectar += AMEL.nectar;
      else if (a.c === "coeur") coeurs++;
    }
    const es = especes(), formes = {};
    for (const k of Object.keys(es)) formes[k] = Math.min(AMEL.force_max, 1 + (k === "tournesol" ? 0 : (pal[k] || 0)));
    return { formes, nectar: Math.min(AMEL.nectar_max, nectar), coeurs: Math.min(AMEL.coeurs_max, coeurs) };
  }
  // ce qu'on peut encore choisir pour la plante pid (k = espèce)
  function options(k) {
    const b = bonusAmel(), o = [];
    if (k !== "tournesol" && (b.formes[k] || 1) < AMEL.force_max) o.push("force");
    if (b.nectar < AMEL.nectar_max) o.push("nectar");
    if (b.coeurs < AMEL.coeurs_max) o.push("coeur");
    return o;
  }
  function aChoisir() {
    return Object.keys(L.mur).filter(pid => !L.amel[pid] && L.mur[pid] && L.mur[pid].k).sort((a, b) => (L.mur[a].t - L.mur[b].t) || (a < b ? -1 : 1))
      .map(pid => ({ pid, k: L.mur[pid].k, options: options(L.mur[pid].k) })).filter(x => x.options.length);
  }
  function etat() {
    noterMures(now());
    const c = comptes();
    return { mures: Object.keys(L.mur).length, especes: especes(), aChoisir: aChoisir(), amel: bonusAmel(), v: empreinte(), graines: graines(), total: c.total, parties: c.parties, victoires: c.victoires, debloques: debloques(),
      choix: choixPublic(), deco: decoPublic(), fleuries: potsA(now()).filter(p => p && (p.p || 0) >= 1).length,
      score: score(), stade: stade(), jardin: jardinPublic(), local: true };
  }
  // empreinte : ce qui change par une action (pas la pousse qui avance toute seule)
  function empreinte() {
    const g = Object.keys(L.gains).sort().map(k => k + ":" + L.gains[k].n + "/" + (L.gains[k].p || 0) + "/" + (L.gains[k].w || 0));
    const d = Object.keys(L.deb).sort();
    const c = Object.keys(L.choix).sort().map(k => k + ":" + L.choix[k].id + "@" + L.choix[k].t);
    const o = Object.keys(L.deco).sort().map(k => k + ":" + L.deco[k].x + "," + L.deco[k].y + "@" + L.deco[k].t);
    const p = Object.keys(L.plants).sort().map(k => { const x = L.plants[k]; return [k, x.k, x.pot, x.t0, x.ta, x.ch || 0, x.duo || 0, x.ar || 0].join(","); });
    const mu = Object.keys(L.mur).sort().map(k => k + ":" + L.mur[k].k + "@" + L.mur[k].t);
    const am = Object.keys(L.amel).sort().map(k => k + ":" + L.amel[k].c + "@" + L.amel[k].t);
    const s = [g, d, c, o, p].map(a => a.join(";")).join("|") + (mu.length || am.length ? "|" + mu.join(";") + "|" + am.join(";") : "");
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }

  // ------------------------------------------------------------ fusion sûre (rien jamais perdu)
  function fusionnerDans(x, envoyerApres) {
    x = propre(x);
    const avant = empreinte();
    for (const [k, g] of Object.entries(x.gains)) {
      if (!g || typeof g !== "object") continue;
      const a = L.gains[k];
      if (!a) L.gains[k] = { n: +g.n || 0, p: +g.p || 0, w: +g.w || 0, t: +g.t || 0 };
      else { a.n = Math.max(+a.n || 0, +g.n || 0); a.p = Math.max(+a.p || 0, +g.p || 0); a.w = Math.max(+a.w || 0, +g.w || 0); }
    }
    for (const [k, t] of Object.entries(x.deb)) if (!(k in L.deb) || +t < L.deb[k]) L.deb[k] = +t || 0;
    for (const [k, v] of Object.entries(x.choix)) if (v && v.id && (!L.choix[k] || +v.t > +L.choix[k].t || (+v.t === +L.choix[k].t && v.id > L.choix[k].id))) L.choix[k] = { id: v.id, t: +v.t || 0 };
    for (const [k, v] of Object.entries(x.deco)) if (v && (!L.deco[k] || +v.t > +L.deco[k].t)) L.deco[k] = { x: +v.x, y: +v.y, t: +v.t || 0 };
    for (const [k, b] of Object.entries(x.plants)) {
      if (!b || !b.k) continue;
      const a = L.plants[k];
      if (!a) { L.plants[k] = Object.assign({}, b); continue; }
      const M = Math.max(+a.m || 0, +b.m || 0);
      const A = Object.assign({}, a), B = Object.assign({}, b);
      avancer(A, M); avancer(B, M);
      const r = Object.assign({}, A);
      for (const c of ["p", "eau", "ta", "duo", "ar"]) r[c] = Math.max(+A[c] || 0, +B[c] || 0);
      r.p = Math.min(1, r.p); r.eau = Math.min(1, r.eau);
      const chA = A.ch || 0, chB = B.ch || 0;
      if (chB > chA) { r.ch = chB; r.nu = !!B.nu; r.na = B.na; }
      else if (chA === chB) { r.nu = !!(A.nu || B.nu) && r.p < 1; r.na = Math.min(+A.na || 1e18, +B.na || 1e18); }
      r.m = M; r.pot = Math.min(A.pot | 0, B.pot | 0); r.t0 = Math.min(+A.t0, +B.t0);
      L.plants[k] = r;
    }
    for (const [k, v] of Object.entries(x.mur)) if (v && v.k && (!L.mur[k] || +v.t < +L.mur[k].t)) L.mur[k] = { k: String(v.k), t: +v.t || 0 };
    for (const [k, v] of Object.entries(x.amel)) if (v && v.c && (!L.amel[k] || +v.t < +L.amel[k].t)) L.amel[k] = { c: String(v.c), k: String(v.k || ""), t: +v.t || 0 };
    const change = empreinte() !== avant;
    if (change) ecrire();
    if (envoyerApres) envoyerEtat(false);
    return change;
  }

  // ------------------------------------------------------------ les actions (comme les routes du serveur)
  function erreur(msg, code) { const e = new Error(msg); e.code = code; e.etat = etat(); throw e; }
  const manque = (m) => `Il manque ${m} graine${m > 1 ? "s" : ""}.`;
  const QUI = /^[A-Za-z0-9-]{4,24}$/;
  const qui = (c) => (QUI.test(String(c.qui || "")) ? String(c.qui) : "?");
  function noter(q, a, i, plus) {
    FILN++;
    const f = Object.assign({ n: FILN, qui: q, a, i: i == null ? null : i, t: now() }, plus || {});
    FIL.push(f); if (FIL.length > 40) FIL.splice(0, FIL.length - 40);
    return f;
  }
  // une action faite ici : enregistrée, rejouée chez l'autre, état envoyé
  function fini(q, a, i, plus) {
    ecrire();
    const f = noter(q, a, i, plus);
    envoyer({ k: "f", f: { qui: q, a, i: f.i, k: f.k, id: f.id, x: f.x, y: f.y, duo: f.duo } });
    envoyerEtat(true);
    prevenir();
    return { ok: true, etat: etat() };
  }
  function potAction(c) { const i = parseInt(c.pot, 10); return Number.isFinite(i) ? i : null; }
  function planteDuPot(i) { const pp = potsA(now()); return (i != null && i >= 0 && i < pp.length) ? pp[i] : null; }

  function gagnerPartie(c) {
    const partie = String(c.partie || "");
    if (!/^[A-Za-z0-9-]{6,40}$/.test(partie)) erreur("partie", 400);
    const gagne = !!c.gagne;
    const vague = Math.max(1, Math.min(10, Math.floor(+c.vague || 1))), coeurs = Math.max(0, Math.min(10, Math.floor(+c.coeurs || 0)));
    let n = 5 + 2 * (gagne ? 10 : vague - 1); if (gagne) n += 10 + 2 * coeurs; n = Math.min(MAX_GAIN, n);
    if (L.gains[partie]) return { ok: true, n: L.gains[partie].n, deja: true, etat: etat() };
    L.gains[partie] = { n, p: 1, w: gagne ? 1 : 0, t: Math.round(now()) };
    pousserParPartie(gagne);
    ecrire(); envoyerEtat(true); prevenir();
    return { ok: true, n, etat: etat() };
  }
  // 07/12 : jouer fait pousser la serre (en plus du temps réel) : chaque plante gagne des heures de pousse
  function pousserParPartie(gagne) {
    const t = now(), h = gagne ? POUSSE_PARTIE.victoire : POUSSE_PARTIE.defaite;
    potsA(t).forEach(p => {
      if (!p || (p.p || 0) >= 1 || p.nu) return;
      const duree = Math.max(0.05, +((semis()[p.k] || {}).heures || 3));
      p.p = Math.min(1, (p.p || 0) + h * ((p.eau || 0) > 0 ? 1 : reg().soif * 2) / duree);
      garder(p, t);
    });
    noterMures(t);
  }
  // 07/12 : choisir l'amélioration d'une plante mûre (une fois par plante)
  function ameliorer(c) {
    const pid = String(c.pid || ""), ch = String(c.c || ""), m = L.mur[pid];
    if (!m) erreur("Cette plante n'est pas encore mûre.", 409);
    if (L.amel[pid]) erreur("Déjà choisi.", 409);
    if (!options(m.k).includes(ch)) erreur("Ce bonus est déjà au maximum.", 409);
    L.amel[pid] = { c: ch, k: m.k, t: Math.round(now()) };
    return fini(qui(c), "ameliorer", null, { k: m.k, id: ch });
  }
  function debloquer(c) {
    const i = String(c.id || ""), a = arts()[i];
    if (!a) erreur("Inconnu.", 404);
    if (i in L.deb || !a.cout) return { ok: true, etat: etat() };
    if (a.req && !(a.req in L.deb)) erreur("Débloque d'abord le précédent.", 409);
    const g = graines(); if (g < a.cout) erreur(manque(a.cout - g), 409);
    const t = now();
    L.deb[i] = t;
    if (a.emplacement) L.choix[a.emplacement] = { id: i, t };
    if (a.pose && !L.deco[i]) L.deco[i] = { x: a.x != null ? a.x : 0.5, y: a.y != null ? a.y : 0.9, t };
    return fini(qui(c), "debloquer", null, { id: i });
  }
  function choisir(c) {
    const i = String(c.id || ""), a = arts()[i];
    if (!a || !a.emplacement) erreur("Inconnu.", 404);
    if (a.cout && !(i in L.deb)) erreur("Pas encore débloqué.", 409);
    if (choixPublic()[a.emplacement] !== i) { L.choix[a.emplacement] = { id: i, t: now() }; ecrire(); envoyerEtat(true); prevenir(); }
    return { ok: true, etat: etat() };
  }
  // une plante modifiée : on garde sa version avancée à « t »
  function garder(p, t) { avancer(p, t); L.plants[p.pid] = p; }
  function planter(c) {
    const i = potAction(c), k = String(c.k || ""), s = semis()[k];
    if (!s || i == null) erreur("Inconnu.", 404);
    const t = now(), pp = potsA(t);
    if (!(i >= 0 && i < pp.length)) erreur("Pas de pot ici.", 409);
    if (pp[i]) erreur("Ce pot est déjà pris.", 409);
    if (stade() < (s.stade || 0)) erreur("Pas encore pour cette serre.", 409);
    const g = graines(); if (g < s.cout) erreur(manque(s.cout - g), 409);
    const pid = Math.round(t * 1000).toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    L.plants[pid] = { pid, k, pot: i, t0: t, p: 0, eau: 0.6, m: t, ta: t, nu: false, na: prochainNuisible(t), ch: 0, duo: 0, ar: 0 };
    return fini(qui(c), "planter", i, { k });
  }
  function arroser(c) {
    const i = potAction(c), q = qui(c), t = now(), p = planteDuPot(i);
    if (!p) erreur("Rien à arroser ici.", 409);
    const r = reg(); let duo = false;
    p.eau = 1; p.ar = t;
    const avant = ARROSE[i];
    if (avant && avant.qui !== q && t - avant.t <= r.duo_secondes && t - (p.duo || 0) > 600 && (p.p || 0) < 1) {
      p.p = Math.min(1, (p.p || 0) + r.duo_gain); p.duo = t; duo = true;
    }
    ARROSE[i] = { qui: q, t };
    garder(p, t);
    return fini(q, "arroser", i, { duo });
  }
  function tailler(c) {
    const i = potAction(c), t = now(), p = planteDuPot(i);
    if (!p || !peutTailler(p, t)) erreur("Rien à tailler pour l'instant.", 409);
    p.p = Math.min(1, (p.p || 0) + reg().taille_gain); p.ta = t;
    garder(p, t);
    return fini(qui(c), "tailler", i);
  }
  function chasser(c) {
    const i = potAction(c), t = now(), p = planteDuPot(i);
    if (!p || !p.nu) erreur("Pas de nuisible ici.", 409);
    p.nu = false; p.na = prochainNuisible(t); p.ch = (p.ch || 0) + 1;
    p.p = Math.min(1, (p.p || 0) + reg().chasse_gain);
    garder(p, t);
    return fini(qui(c), "chasser", i);
  }
  function poser(c) {
    const i = String(c.id || ""), a = arts()[i];
    const x = Math.min(.98, Math.max(.02, parseFloat(c.x))), y = Math.min(.98, Math.max(.08, parseFloat(c.y)));
    if (!Number.isFinite(x) || !Number.isFinite(y)) erreur("valeurs", 400);
    if (!a || !a.pose) erreur("Inconnu.", 404);
    if (!(i in L.deb)) erreur("Pas encore débloqué.", 409);
    L.deco[i] = { x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4, t: now() };
    return fini(qui(c), "poser", null, { id: i, x, y });
  }
  let tPresEnvoi = 0, presDerniere = "";
  function presence(c) {
    const q = qui(c);
    if (q === "?") erreur("qui", 400);
    if (c.part) { delete PRES[q]; envoyer({ k: "p", qui: q, part: true }); return { ok: true, etat: etat() }; }
    const x = Math.min(1, Math.max(0, parseFloat(c.x == null ? .5 : c.x))), y = Math.min(1, Math.max(0, parseFloat(c.y == null ? .5 : c.y)));
    if (!Number.isFinite(x) || !Number.isFinite(y)) erreur("valeurs", 400);
    const d = { x, y, o: String(c.o || "main").slice(0, 12), c: String(c.c || "").slice(0, 9), t: now(), vu: c.vu !== false };
    PRES[q] = d;
    // vers l'autre téléphone : seulement si ça a bougé, ou toutes les 2 s (les relais publics restent légers)
    const sig = [x, y, d.o, d.vu].join(",");
    if (sig !== presDerniere || Date.now() - tPresEnvoi > 2000) { presDerniere = sig; tPresEnvoi = Date.now(); envoyer({ k: "p", qui: q, d: { x, y, o: d.o, c: d.c, vu: d.vu } }); }
    return { ok: true, etat: etat() };
  }
  function temps(c) {
    // tests : avance l'horloge de h heures ; « nuisible » force un nuisible sur un pot
    DEC += (+c.h || 0) * 3600;
    if (c.nuisible != null) {
      const t = now(), p = planteDuPot(parseInt(c.nuisible, 10));
      if (p) { p.na = t - 1; garder(p, t + 0.001); ecrire(); envoyerEtat(true); }
    }
    prevenir();
    return { ok: true, etat: etat() };
  }
  const ROUTES = { "/gain": gagnerPartie, "/debloquer": debloquer, "/choisir": choisir, "/planter": planter, "/arroser": arroser,
    "/tailler": tailler, "/chasser": chasser, "/poser": poser, "/presence": presence, "/temps": temps, "/ameliorer": ameliorer };

  // réponse au format de l'ancien serveur ; une erreur porte .code (400 / 404 / 409) et .etat
  async function requete(chemin, corps) {
    if (!chemin) return etat();
    const f = ROUTES[chemin];
    if (!f) erreur("?", 404);
    return f(corps || {});
  }

  // ------------------------------------------------------------ récompenses (branchement pour la progression)
  function gain(cle, n, info) {
    cle = String(cle || ""); n = Math.max(0, Math.floor(+n || 0));
    if (!cle || !n) return false;
    info = info || {};
    const g = L.gains[cle];
    if (g && g.n >= n) return false;
    L.gains[cle] = { n, p: Math.max(+info.parties || 0, g ? g.p : 0), w: Math.max(+info.victoires || 0, g ? g.w : 0), t: Math.round(now()) };
    ecrire(); envoyerEtat(true); prevenir();
    return true;
  }

  // ------------------------------------------------------------ récupération (une fois) d'une serre de l'ancien serveur du PC
  // e = l'état public de api/serre. Idempotent : clé « pc-import », recompté sans double.
  function importer(e) {
    if (!e || typeof e.graines !== "number") return false;
    const A = arts(), S = semis(), t = now();
    let couts = 0;
    for (const i of e.debloques || []) if (A[i]) { couts += A[i].cout || 0; if (!(i in L.deb)) L.deb[i] = t; }
    for (const [k, v] of Object.entries(e.choix || {})) if (v && !L.choix[k]) L.choix[k] = { id: v, t: 0 };
    for (const [k, v] of Object.entries(e.deco || {})) if (v && !L.deco[k]) L.deco[k] = { x: +v.x, y: +v.y, t: 0 };
    const pots = (e.jardin && e.jardin.pots) || [];
    for (const p of pots) {
      if (!p || !p.k || !S[p.k]) continue;
      const pid = "pc-" + p.i;
      if (L.plants[pid]) continue;
      couts += S[p.k].cout || 0;
      L.plants[pid] = { pid, k: p.k, pot: p.i, t0: 1 + p.i, p: +p.p || 0, eau: +p.eau || 0, m: t, ta: t, nu: !!p.nu, na: prochainNuisible(t), ch: 0, duo: 0, ar: 0 };
    }
    const n = Math.max(0, (e.graines || 0) + couts);
    const g = L.gains["pc-import"];
    L.gains["pc-import"] = { n: Math.max(n, g ? g.n : 0), p: Math.max(e.parties || 0, g ? g.p : 0), w: Math.max(e.victoires || 0, g ? g.w : 0), t: Math.round(t) };
    ecrire(); envoyerEtat(true); prevenir();
    return true;
  }

  // ------------------------------------------------------------ synchro par les relais
  const reseau = () => (typeof Reseau !== "undefined" ? Reseau : null);
  function envoyer(m) {
    const R = reseau();
    if (!R || !R.enLigne || !R.enLigne()) return false;
    try { R.envoyer(Object.assign({ t: "serre" }, m)); return true; } catch (e) { return false; }
  }
  let tEtat = 0, etatEnAttente = null;
  function envoyerEtat(force) {
    const R = reseau();
    if (!R || !R.enLigne || !R.enLigne()) return;
    const go = () => { etatEnAttente = null; tEtat = Date.now(); envoyer({ k: "e", e: L, v: empreinte() }); };
    const reste = 2000 - (Date.now() - tEtat);
    if (force || reste <= 0) { if (etatEnAttente) clearTimeout(etatEnAttente); go(); }
    else if (!etatEnAttente) etatEnAttente = setTimeout(go, reste);
  }
  let lieu = "serre";
  function battement() { envoyer({ k: "h", v: empreinte(), lieu }); }
  setInterval(battement, 2500);
  function recevoir(m) {
    if (!m || m.t !== "serre") return;
    if (m.k === "h" || m.k === "e") {
      autre = { vu: Date.now(), lieu: m.lieu || (autre && autre.lieu) || "serre", v: m.v };
      if (m.k === "e") { if (fusionnerDans(m.e, false)) prevenir(); }
      if (m.v != null && m.v !== empreinte()) envoyerEtat(m.k === "h");
    } else if (m.k === "f" && m.f) {
      const f = m.f;
      if (f.a === "arroser" && f.i != null) ARROSE[f.i] = { qui: f.qui, t: now() };
      noter(String(f.qui || "?"), String(f.a || ""), f.i, { k: f.k, id: f.id, x: f.x, y: f.y, duo: !!f.duo });
      prevenir();
    } else if (m.k === "p" && m.qui) {
      if (m.part) delete PRES[m.qui];
      else if (m.d) PRES[m.qui] = Object.assign({}, m.d, { t: now() });
      if (autre) autre.vu = Date.now();
    }
  }
  function brancher() { const R = reseau(); if (R && R.ecouter) { R.ecouter(recevoir); return true; } return false; }
  if (!brancher()) addEventListener("DOMContentLoaded", brancher, { once: true });

  // ------------------------------------------------------------ écouteurs (serre.js, accueil, progression)
  let tPrev = 0;
  function prevenir() {
    if (tPrev) return;
    tPrev = setTimeout(() => { tPrev = 0; const e = etat(); ecouteurs.forEach(f => { try { f(e); } catch (x) {} }); }, 0);
  }

  window.SerreLocal = {
    requete, etat, gain, importer, empreinte,
    catalogue(c) { if (c && typeof c === "object") { CAT = c; prevenir(); } },
    ecouter(f) { if (typeof f === "function") ecouteurs.push(f); },
    brut() { return JSON.parse(JSON.stringify(L)); },
    fusionner(x) { const c = fusionnerDans(x, true); if (c) prevenir(); return c; },
    autre() { return autre && Date.now() - autre.vu < 7000 ? Object.assign({}, autre) : null; },
    lieu(l) { if (l && l !== lieu) { lieu = l; battement(); } return lieu; },
    envoyer, envoyerEtat,
  };
})();
