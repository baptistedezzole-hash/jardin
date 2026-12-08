// Jardin à deux — le jeu (simulation sur le téléphone hôte, affichage partagé)
"use strict";

const $ = (s) => document.querySelector(s);
const PARAMS = new URLSearchParams(location.search);
const VITE = Math.max(0.1, Math.min(20, parseFloat(PARAMS.get("vite") || "1")));
const COUL = { a: "#ff9a3c", b: "#b07cff" };
const PRENOM = { a: "Joueur orange", b: "Joueur violet" };

// ---------------------------------------------------------------- images
const IMG = {};
const SIL = {};   // silhouettes blanches (flash du coup) et bleues (gel)
function chargerImages() {
  if (window.MonstresAnim) MonstresAnim.charger();   // pantins des monstres (monstres-anim.js)
  if (window.PlantesAnim) PlantesAnim.charger();   // pantins des plantes (sans bloquer le démarrage)
  const liste = Object.keys(PLANTES).map(k => ["p-" + k, "img/p-" + k + ".png"])
    .concat([...new Set(Object.values(MONSTRES).map(m => m.img))].map(k => ["m-" + k, "img/m-" + k + ".png"]))
    .concat(["gazon", "fond", "maison", "haie"].map(k => ["t-" + k, "img/t-" + k + ".jpg"]));
  // iPhone (Safari, tunnel lent) : une image ratée est retentée (sinon bulle de couleur à la place du monstre),
  // et les silhouettes ne sont faites qu'au premier coup / gel (moins de mémoire de canvas)
  return Promise.all(liste.map(([cle, src]) => new Promise(ok => {
    let essai = 0, fini = false;
    const fin = () => { if (!fini) { fini = true; ok(); } };
    const lancer = () => {
      const im = new Image();
      im.onload = () => { IMG[cle] = im; fin(); };
      im.onerror = () => {
        essai++;
        if (essai < 3) setTimeout(lancer, 500 * essai);
        else { console.warn("image manquante", src); fin(); if (essai < 8) setTimeout(lancer, 4000); }   // le jeu démarre, on retente en fond
      };
      im.src = src + (essai ? "?r=" + essai : "");
    };
    lancer();
  })));
}
function silhouettes(cle) {
  if (SIL[cle] === undefined && IMG[cle]) SIL[cle] = { blanc: silhouette(IMG[cle], "#ffffff"), bleu: silhouette(IMG[cle], "#8fd3ff") };
  return SIL[cle];
}
function silhouette(im, coul) {
  try {
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
    const x = c.getContext("2d"); if (!x) return null;
    x.drawImage(im, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = coul; x.fillRect(0, 0, c.width, c.height);
    return c;
  } catch (e) { return null; }
}

// ---------------------------------------------------------------- état
let mode = null;          // "solo" | "hote" | "invite"
let moi = "a";
let S = null;             // simulation (hôte / solo)
let V = vueVide();        // ce qu'on affiche (hôte : construit depuis S ; invité : reçu)
const ANIM = new Map();   // id -> {pulse, squash, flash, dx, mort}
const PARTICULES = [];
const TEXTES = [];
let carteChoisie = null;
let dernierEvVu = 0;
let enAttente = [];       // plantations de l'invité en attente de confirmation

function vueVide() {
  return { ph: "titre", v: 0, n: 0, co: 5, fam: { a: null, b: null }, deb: [], am: [], ou: {}, rc: {}, ch: [], vo: {}, pr: 0,
    P: [], M: [], T: [], C: [], st: null, fin: null, vb: false, rg: null };
}

function nouvelleSim(familles) {
  const sim = {
    t: 0, ph: "prepa", tPhase: 15, v: 1, nectar: 200, coeurs: 5, tNectar: 0,
    fam: familles, deb: window.Eco ? Eco.depart() : DEPART.carni.concat(DEPART.fleur), am: [], ou: {}, rc: {},
    plantes: [], monstres: [], tirs: [], ev: [], evId: 0, id: 1,
    file: [], tVague: 0, totalVague: 0, sortis: 0, grosse: false, combos: [], combosVus: new Set(),
    choix: [], votes: {}, stats: { tues: 0, posees: { a: 0, b: 0 }, combos: 0, debut: Date.now() }, fin: null, tBoss: 0,
    rg: Rogue.init(),
  };
  if (window.Eco) Eco.init(sim);   // place limitée, plantes une par une
  if (window.Serre) Serre.depart(sim);   // serre commune : bonus de départ débloqués
  return sim;
}

// ---------------------------------------------------------------- outils
const rnd = (a, b) => a + Math.random() * (b - a);
const choisir = (arr) => arr[Math.floor(Math.random() * arr.length)];
function melanger(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function ev(type, d) { S.evId++; const e = Object.assign({ id: S.evId, ty: type }, d); S.ev.push(e); if (S.ev.length > 80) S.ev.shift(); traiterEv(e); }
function a(id) { let x = ANIM.get(id); if (!x) { x = { pulse: 0, squash: 0, flash: 0, dx: null, phase: Math.random() * 6 }; ANIM.set(id, x); } return x; }
function familleDe(k) { return PLANTES[k].famille; }
function joueurPeut(j, k) {
  if (mode === "solo") return true;
  return S ? S.fam[j] === familleDe(k) : V.fam[j] === familleDe(k);
}
function plantesDuJoueur(j) {
  const fam = mode === "solo" ? ["carni", "fleur"] : [V.fam[j]];
  return fam.filter(Boolean).flatMap(f => FAMILLES[f].plantes);
}

// ---------------------------------------------------------------- simulation (hôte)
function preparerVague(v) {
  if (window.Vagues) return Vagues.preparer(S, v);   // la saison à thèmes (vagues.js) ; la suite = ancienne table, en secours
  const def = VAGUES[v];
  const total = Rogue.nbMonstres(S, v === 1 ? 5 : Math.round(4 + (v >= 6 ? 3.4 : 2.5) * v));
  // vague 1 : seulement les 3 lignes du milieu, pour apprendre en douceur
  const ligne = () => v === 1 ? 1 + Math.floor(Math.random() * 3) : Math.floor(Math.random() * LIGNES);
  const sac = [];
  def.types.forEach(([k, poids]) => { for (let i = 0; i < poids; i++) sac.push(k); });
  const file = [];
  let n = 0;
  while (n < total) {
    const k = choisir(sac);
    if (k === "nains") { const l = ligne(); for (let i = 0; i < 3; i++) file.push({ k, l, dx: i * 0.45 }); n += 3; }
    else { file.push({ k, l: ligne(), dx: 0 }); n++; }
  }
  // au début de la partie : des monstres faibles d'abord
  if (v <= 2) file.sort((x, y) => (x.k === "pourrifruits" ? 0 : 1) - (y.k === "pourrifruits" ? 0 : 1));
  const nGrosse = Math.max(3, Math.round(file.length * 0.3));
  const duree = 18 + 3.2 * v;  // étalement de la première partie
  let t = v === 1 ? 2 : 1;
  const pas = duree / Math.max(1, file.length - nGrosse);
  file.forEach((f, i) => {
    if (i < file.length - nGrosse) { f.t = t; if (!(f.k === "nains" && file[i + 1] && file[i + 1].k === "nains" && file[i + 1].l === f.l)) t += pas * rnd(0.7, 1.3); }
    else { if (i === file.length - nGrosse) { t += 6; f.grosse = true; } f.t = t + rnd(0, 5); }
  });
  if (def.boss) file.push({ k: "boss", l: 2, dx: 0, t: t + 3 });
  S.file = file.sort((x, y) => x.t - y.t); S.tVague = 0; S.totalVague = file.length; S.sortis = 0; S.grosse = false;
}

function pvMonstre(k) { return Math.round(MONSTRES[k].pv * Math.pow(1.18, S.v - 1) * Rogue.pvMonstres(S)); }
function ajouterMonstre(k, l, x) {
  const pv = pvMonstre(k);
  const m = { id: S.id++, k, l, x, pv, pvMax: pv, ralenti: 1, colle: 0, sirop: false, mange: null, mache: false };
  S.monstres.push(m); return m;
}

function pvPlante(k) { return Math.round(PLANTES[k].pv * (S.am.includes("racines") ? 1.4 : 1) * Rogue.pvPlantes(S, k)); }
function rechargeDe(k) { return PLANTES[k].recharge * (S.am.includes("seve") ? 0.7 : 1); }

function planter(j, k, c, l) {
  if (!S || (S.ph !== "prepa" && S.ph !== "vague")) return "pas maintenant";
  if (!PLANTES[k] || !S.deb.includes(k) || !joueurPeut(j, k)) return "pas ta plante";
  if (c < 0 || c >= COLS || l < 0 || l >= LIGNES) return "hors jardin";
  if (S.plantes.some(p => p.c === c && p.l === l)) return "case prise";
  { const e = window.Eco && Eco.placeRefus(S); if (e) return e; }
  { const e = window.Vagues && Vagues.caseInterdite(S, c, l); if (e) return e; }
  if ((S.racines || []).some(r => r.c === c && r.l === l && r.fin > S.t)) return "des racines bloquent la case";
  if ((S.rc[k] || 0) > 0) return "recharge";
  if (S.nectar < coutDe(k)) return "nectar";
  S.nectar -= coutDe(k);
  S.rc[k] = rechargeDe(k);
  const pv = pvPlante(k);
  const p = { id: S.id++, k, c, l, j, pv, pvMax: pv, t: k === "tournesol" ? 4 : 0.6, gel: 0, mache: 0, combo: null };
  S.plantes.push(p); S.stats.posees[j]++;
  ev("pose", { p: p.id, c, l, j });
  Rogue.apresPose(S, p);
  if (window.Eco) Eco.apresPose(S, p);
  return null;
}
function pelle(j, c, l) {
  if (!S) return;
  const i = S.plantes.findIndex(p => p.c === c && p.l === l);
  if (i < 0) return;
  const p = S.plantes[i];
  S.nectar += Math.floor(PLANTES[p.k].cout / 2);
  S.plantes.splice(i, 1);
  ev("pelle", { c, l, k: p.k });
}

function utiliserOutil(j, k) {
  if (!S || !S.am.includes("o:" + k) || S.ou[k] || S.ph !== "vague") return;
  S.ou[k] = true;
  if (k === "arrosoir") { S.plantes.forEach(p => p.pv = p.pvMax); ev("outil", { k, j }); }
  if (k === "brouette") { S.monstres.forEach(m => { if (!MONSTRES[m.k].boss) { m.x = Math.min(9.3, m.x + 1.5); m.mange = null; } }); ev("outil", { k, j }); }
  if (k === "essaim") { ev("outil", { k, j }); const d = Math.round(150 * (1 + 0.25 * (S.v - 1))); S.monstres.slice().forEach(m => blesser(m, d)); }
}

function blesser(m, d) {
  if (m.pv <= 0) return;
  d = Rogue.coup(S, m, d);
  m.pv -= d;
  ev("coup", { m: m.id, d: Math.round(d) });
  Rogue.apresCoup(S, m, d);
  if (m.pv <= 0) tuer(m);
}
function tuer(m, avale) {
  m.pv = 0;
  S.monstres = S.monstres.filter(x => x !== m);
  S.stats.tues++;
  let gain = 0;
  if (m.k === "compostins") gain = 25;
  if (m.k === "pourrifruits" && Math.random() < 0.3) gain = 15;
  gain = Rogue.nectar(S, gain + Rogue.gainMort(S, m));
  if (gain) S.nectar += gain;
  ev("mort", { m: m.id, k: m.k, x: m.x, l: m.l, gain, avale: !!avale });
  Rogue.apresMort(S, m);
  if (MONSTRES[m.k].racine && !avale) {   // le ronceur laisse des racines : sa case est bloquée un moment
    const c = Math.floor(m.x);
    if (c >= 0 && c < COLS && !S.plantes.some(p => p.c === c && p.l === m.l)) { S.racines = (S.racines || []).filter(r => r.fin > S.t && !(r.c === c && r.l === m.l)); S.racines.push({ c, l: m.l, fin: S.t + 14, g: m.id }); ev("racine", { c, l: m.l }); }
  }
}

function premierMonstre(l, xmin, xmax) {
  let best = null;
  for (const m of S.monstres) if (m.l === l && m.x >= xmin && m.x <= xmax && m.x < 9.2 && (!best || m.x < best.x)) best = m;
  return best;
}

function majCombos() {
  const parCase = new Map(S.plantes.map(p => [p.c + "," + p.l, p]));
  const liste = [];
  S.plantes.forEach(p => p.combo = null);
  for (const p of S.plantes) {
    for (const [dc, dl] of [[1, 0], [0, 1]]) {
      const q = parCase.get((p.c + dc) + "," + (p.l + dl));
      if (!q) continue;
      for (const cb of COMBOS) {
        if ((p.k === cb.a && q.k === cb.b) || (p.k === cb.b && q.k === cb.a)) {
          liste.push([p.id, q.id, cb.id]);
          p.combo = p.combo || cb.id; q.combo = q.combo || cb.id;
          const cle = Math.min(p.id, q.id) + "-" + Math.max(p.id, q.id);
          if (!S.combosVus.has(cle)) { S.combosVus.add(cle); S.stats.combos++; ev("combo", { cb: cb.id, a: p.id, b: q.id }); }
        }
      }
    }
  }
  S.combos = liste;
}
function aCombo(p, id) { return S.combos.some(c => c[2] === id && (c[0] === p.id || c[1] === p.id)); }

function pas(dt) {
  S.t += dt;
  for (const k in S.rc) S.rc[k] = Math.max(0, S.rc[k] - dt);

  if (S.ph === "prepa") {
    S.tPhase -= dt;
    gagnerNectarTemps(dt);
    actionsPlantes(dt);
    if (S.tPhase <= 0) { S.ph = "vague"; preparerVague(S.v); S.ou = {}; Rogue.debutVague(S); ev("bandeau", { txt: window.Vagues ? Vagues.titre(S) : S.v === NB_VAGUES ? "Dernière vague !" : "Vague " + S.v }); }
    return;
  }
  if (S.ph !== "vague") return;

  gagnerNectarTemps(dt);
  // apparition
  S.tVague += dt;
  while (S.file.length && S.file[0].t <= S.tVague) {
    const f = S.file.shift();
    if (f.grosse && !S.grosse) { S.grosse = true; ev("bandeau", { txt: "Grosse vague !", rouge: true }); }
    if (f.msg) ev("bandeau", { txt: f.msg, rouge: true });
    const m = ajouterMonstre(f.k, f.l, 9.25 + f.dx);
    if (window.Eco) Eco.nouveau(S, m);
    S.sortis++;
    if (f.k === "boss") ev("bandeau", { txt: "Le Grand Limaçon arrive !", rouge: true });
  }
  majCombos();
  actionsPlantes(dt);
  bougerTirs(dt);
  if (window.Eco) Eco.pas(S);
  bougerMonstres(dt);
  Rogue.pas(S, dt);
  S.plantes = S.plantes.filter(p => {
    if (p.pv > 0) return true;
    ev("mangee", { p: p.id, c: p.c, l: p.l, k: p.k });
    Rogue.planteMangee(S, p);
    S.monstres.forEach(m => { if (m.mange === p.id) m.mange = null; });
    return false;
  });

  if (S.coeurs <= 0) { finir(false); return; }
  if (!S.file.length && !S.monstres.length) {
    S.tirs = [];
    if (S.v >= NB_VAGUES) { finir(true); return; }
    Rogue.finVague(S);
    if (S.coeurs <= 0) { finir(false); return; }
    if (window.Eco && !Eco.finDeVague(S)) return;   // pas de choix après cette vague
    S.ph = "recompense"; S.choix = Rogue.tirerChoix(S, tirerChoix()); S.votes = {};
    ev("vagueFinie", { v: S.v });
  }
}

function gagnerNectarTemps(dt) {
  S.tNectar += dt;
  if (S.tNectar >= 7) { S.tNectar -= 7; S.nectar += 25; }
  if (S.nectar > NECTAR_MAX) S.nectar = NECTAR_MAX;
}

function actionsPlantes(dt) {
  const enVague = S.ph === "vague";
  const crocs = S.am.includes("crocs") ? 1.35 : 1;
  const rafale = (S.am.includes("rafale") ? 1 / 1.3 : 1) * Rogue.cadence(S);
  const ronces = S.am.includes("ronces") ? 2 : 1;
  for (const p of S.plantes) {
    const pal = Rogue.mulPlante(S, p);   // palier de l'espèce, loupe
    if (p.gel > 0) { p.gel -= dt; continue; }
    if (p.mache > 0) { p.mache -= dt; if (p.mache <= 0) ev("pret", { p: p.id }); continue; }
    p.t -= dt;
    const x0 = p.c + 0.5;
    switch (p.k) {
      case "tournesol":
        if (p.t <= 0) { p.t = 8; const g = Rogue.nectar(S, 25 * (S.am.includes("soleil") ? 1.5 : 1) * pal); S.nectar = Math.min(NECTAR_MAX, S.nectar + g); ev("nectar", { p: p.id, g }); }
        break;
      case "souci":
        if (p.t <= 0) {
          p.t = 2; let soin = false;
          for (const q of S.plantes) if (Math.abs(q.c - p.c) <= 1 && Math.abs(q.l - p.l) <= 1 && q.pv < q.pvMax) { q.pv = Math.min(q.pvMax, q.pv + 25 * pal); soin = true; ev("soin", { p: q.id }); }
          if (soin) ev("attaque", { p: p.id });
        }
        break;
      case "sarracenie": case "chardon": {
        if (!enVague) break;
        if (p.t <= 0) {
          const cible = premierMonstre(p.l, x0 - 0.3, 9.2);
          if (!cible) { p.t = 0.1; break; }
          const tir = aCombo(p, "tir") ? 0.5 : 1;
          p.t = (p.k === "sarracenie" ? 1.5 : 1.3) * tir * rafale;
          const dmg = (p.k === "sarracenie" ? 25 * crocs : 14 * ronces) * pal;
          S.tirs.push({ id: S.id++, k: p.k === "sarracenie" ? "acide" : "epine", x: x0 + 0.3, l: p.l, vx: 5.5, dmg });
          Rogue.surTir(S);
          ev("attaque", { p: p.id });
        }
        break;
      }
      case "nepenthes": {
        if (!enVague) break;
        if (p.t <= 0) {
          const cible = premierMonstre(p.l, x0 - 0.2, 9.2);
          if (!cible) { p.t = 0.15; break; }
          p.t = 3 * rafale;
          const dur = 1.0;
          const x1 = Math.max(x0, cible.x - MONSTRES[cible.k].vit * cible.ralenti * dur);
          S.tirs.push({ id: S.id++, k: "lob", x0: x0 + 0.2, x1, l: p.l, t: 0, dur, dmg: 45 * crocs * pal, x: x0 });
          Rogue.surTir(S);
          ev("attaque", { p: p.id });
        }
        break;
      }
      case "drosera": {
        if (!enVague) break;
        if (p.t <= 0) {
          const sirop = aCombo(p, "sirop");
          const cibles = S.monstres.filter(m => m.l === p.l && m.x >= x0 - 0.3 && m.x <= x0 + 3.5 && m.x < 9.2).sort((u, w) => u.x - w.x);
          if (!cibles.length) { p.t = 0.15; break; }
          p.t = 4 * rafale;
          (sirop ? cibles : cibles.slice(0, 1)).forEach(m => { m.colle = 2.5; m.sirop = sirop; m.dps = 12 * crocs * pal * Rogue.degats(S); ev("colle", { p: p.id, m: m.id }); });
          ev("attaque", { p: p.id });
        }
        break;
      }
      case "dionee": {
        if (!enVague) break;
        const cible = premierMonstre(p.l, x0 - 0.3, x0 + 1.8);
        if (cible) {
          ev("attaque", { p: p.id, fort: true });
          ev("croque", { p: p.id, m: cible.id });
          const d = 500 * crocs * pal;
          if (cible.pv <= d) tuer(cible, true); else blesser(cible, d);
          p.mache = (aCombo(p, "machoire") ? 4 : 12) * Rogue.cadence(S);
        }
        break;
      }
      // lavande : ralentissement continu (dans bougerMonstres) ; rose : épines (dans bougerMonstres)
    }
  }
}

function bougerTirs(dt) {
  const garder = [];
  for (const t of S.tirs) {
    if (t.k === "lob") {
      t.t += dt;
      t.x = t.x0 + (t.x1 - t.x0) * Math.min(1, t.t / t.dur);
      if (t.t >= t.dur) {
        S.monstres.filter(m => m.l === t.l && Math.abs(m.x - t.x1) <= 0.9).forEach(m => blesser(m, t.dmg));
        ev("eclabousse", { x: t.x1, l: t.l });
        continue;
      }
      garder.push(t); continue;
    }
    t.x += t.vx * dt;
    const m = S.monstres.find(m => m.l === t.l && Math.abs(m.x - t.x) < 0.3 && !(t.vus && t.vus.includes(m.id)));
    if (m && !Rogue.impact(S, t, m)) continue;
    if (t.x < 9.6) garder.push(t);
  }
  S.tirs = garder;
}

function bougerMonstres(dt) {
  const ronces = S.am.includes("ronces") ? 2 : 1;
  // lavandes par ligne
  const lav = S.plantes.filter(p => p.k === "lavande" && p.gel <= 0);
  for (const m of S.monstres.slice()) {
    const def = MONSTRES[m.k];
    let f = 1;
    if (lav.some(p => p.l === m.l && m.x >= p.c && m.x <= p.c + 0.5 + 4.5)) f = Math.min(f, Rogue.lavande(S));
    if (m.colle > 0) {
      m.colle -= dt; f = Math.min(f, m.sirop ? 0.3 : 0.5);
      m.pv -= (m.dps || 12) * dt;
      if (m.pv <= 0) { tuer(m); continue; }
    }
    f *= Rogue.vitesse(S, m);
    if (def.boss || m.elite) f = Math.max(f, def.boss ? (m.rage ? 0.85 : 0.6) : 0.75);   // le boss ne se laisse pas trop freiner
    m.ralenti = f;
    // bloqué par une plante ?
    let bloque = null;
    for (const p of S.plantes) if (p.l === m.l) { const d = m.x - (p.c + 0.5); if (d >= -0.1 && d <= 0.7 && (!bloque || p.c > bloque.c)) bloque = p; }
    let loin = false;   // tuyau-serpent : s'arrête et arrose la plante de loin
    if (!bloque && def.portee && m.x < 8.7 && !(m.tMange > 20)) {   // tMange (vagues.js) : après 20 s à arroser, il vient au contact
      for (const p of S.plantes) if (p.l === m.l) { const d = m.x - (p.c + 0.5); if (d >= -0.1 && d <= def.portee && (!bloque || p.c > bloque.c)) bloque = p; } loin = !!bloque; }
    if (def.spores) {   // champitoux : éternue des spores, la plante devant lui s'endort sous les champis
      m.tSpore = (m.tSpore == null ? 4 : m.tSpore) + dt;
      if (m.tSpore >= 7 && m.x < 8.8) {
        let c = null;
        for (const p of S.plantes) if (p.l === m.l && p.gel <= 0) { const d = m.x - (p.c + 0.5); if (d >= -0.1 && d <= 3.2 && (!c || p.c > c.c)) c = p; }
        if (c) { m.tSpore = 0; c.gel = 4; ev("spore", { m: m.id, p: c.id }); }
      }
    }
    if (bloque) {
      if (m.mange !== bloque.id) {
        m.mange = bloque.id;
      }
      bloque.pv -= def.deg * f * dt * (window.Vagues ? Vagues.rage(m, dt) : 1);
      if (bloque.k === "rose" && !loin) {
        const fois = aCombo(bloque, "machoire") ? 3 : 1;
        m.pv -= 10 * fois * ronces * Rogue.mulPlante(S, bloque) * Rogue.degats(S) * dt;
        if (Math.random() < dt * 2) ev("coup", { m: m.id, d: 0, leger: true });
        if (m.pv <= 0) { tuer(m); continue; }
      }
      if (Math.random() < dt * 1.5) ev("mord", { p: bloque.id });
    } else {
      m.mange = null;
      m.x -= def.vit * f * dt;
    }
    if (def.boss) {
      m.tAppel = (m.tAppel || 0) + dt;
      if (m.tAppel >= 8) { m.tAppel = 0; for (const l of [m.l - 1, m.l + 1]) if (l >= 0 && l < LIGNES) ajouterMonstre("nains", l, Math.min(9.2, m.x + 0.3)); ev("bandeau", { txt: "Il appelle des nains !", petit: true }); ev("appel", { m: m.id }); }
    }
    if (m.x < -0.4) {
      if (Rogue.maison(S, m)) continue;
      S.monstres = S.monstres.filter(x => x !== m);
      S.coeurs -= def.boss ? 5 : 1;
      ev("maison", { l: m.l });
    }
  }
}

function tirerChoix() {
  const options = [];
  const verrou = Object.keys(PLANTES).filter(k => !S.deb.includes(k));
  if (mode !== "solo") {
    // une graine pour chaque famille qui en a encore, à tour de rôle
    const fams = melanger(["carni", "fleur"]).filter(f => verrou.some(k => familleDe(k) === f));
    if (fams.length) { const f = fams[S.v % fams.length]; options.push({ ty: "graine", k: choisir(verrou.filter(k => familleDe(k) === f)) }); }
  } else if (verrou.length) options.push({ ty: "graine", k: choisir(verrou) });
  const am = melanger(Object.keys(AMELIORATIONS).filter(k => !S.am.includes(k)));
  const ou = melanger(Object.keys(OUTILS).filter(k => !S.am.includes("o:" + k) || OUTILS[k].immediat));
  if (am.length) options.push({ ty: "amelio", k: am[0] });
  if (ou.length) options.push({ ty: "outil", k: ou[0] });
  while (options.length < 3) {
    if (am.length > 1 && !options.some(o => o.k === am[1])) options.push({ ty: "amelio", k: am[1] });
    else if (ou.length > 1 && !options.some(o => o.k === ou[1])) options.push({ ty: "outil", k: ou[1] });
    else options.push({ ty: "outil", k: "pluie" });
  }
  return melanger(options.slice(0, 3));
}

function voter(j, i) {
  if (!S || S.ph !== "recompense" || !S.choix[i]) return;
  S.votes[j] = i;
  const accord = mode === "solo" || (S.votes.a === i && S.votes.b === i);
  if (!accord) return;
  const o = S.choix[i];
  Rogue.appliquer(S, o);   // objets, paliers, pactes
  if (o.ty === "graine") S.deb.push(o.k);
  if (o.ty === "amelio") { S.am.push(o.k); if (o.k === "racines") S.plantes.forEach(p => { p.pvMax = Math.round(p.pvMax * 1.4); p.pv = Math.round(p.pv * 1.4); }); }
  if (o.ty === "outil") {
    if (o.k === "pluie") S.nectar += 200;
    else if (o.k === "coeur") S.coeurs += 2;
    else S.am.push("o:" + o.k);
  }
  ev("recompense", { o });
  S.v++; S.ph = "prepa"; S.tPhase = 7; S.choix = []; S.votes = {};
}

function finir(gagne) {
  S.ph = "fin"; S.fin = gagne ? "gagne" : "perdu";
  S.stats.duree = Math.round((Date.now() - S.stats.debut) / 1000);
  S.stats.vague = S.v;
  ev("fin", { gagne });
  if (window.Serre) Serre.gagner(S);   // graines de la serre commune
}

// ---------------------------------------------------------------- vue (S -> V) et réseau
function construireVue() {
  const r = (x) => Math.round(x * 100);
  return {
    ph: S.ph, v: S.v, n: Math.floor(S.nectar), co: S.coeurs, fam: S.fam, deb: S.deb, am: S.am, ou: S.ou,
    rc: Object.fromEntries(Object.entries(S.rc).filter(([, x]) => x > 0).map(([k, x]) => [k, Math.round(x * 10) / 10])),
    rcMax: Object.fromEntries(Object.keys(PLANTES).map(k => [k, Math.round(rechargeDe(k) * 10) / 10])),
    ch: S.choix, vo: S.votes, tp: Math.ceil(S.tPhase || 0),
    pr: S.ph === "vague" ? (S.totalVague ? (S.sortis - S.monstres.length * 0) / S.totalVague : 0) : (S.ph === "prepa" ? 0 : 1),
    P: S.plantes.map(p => [p.id, p.k, p.c, p.l, Math.round(100 * p.pv / p.pvMax), p.j, (p.gel > 0 ? 4 : 0) | (p.mache > 0 ? 2 : 0)]),   // 4 = endormie par les spores
    M: S.monstres.map(m => [m.id, m.k, r(m.x), m.l, Math.round(100 * m.pv / m.pvMax), (m.ralenti < 1 ? 1 : 0) | (m.colle > 0 ? 2 : 0) | (m.mange ? 4 : 0) | (m.elite ? 8 : 0)]),
    T: S.tirs.map(t => t.k === "lob" ? [t.id, "lob", r(t.x0), t.l, r(t.x1), r(t.t), r(t.dur)] : [t.id, t.k, r(t.x), t.l, r(t.vx)]),
    R: (S.racines || []).filter(r => r.fin > S.t).map(r => [r.c, r.l, Math.round((r.fin - S.t) * 10), r.g]),
    C: S.combos, st: S.ph === "fin" ? S.stats : null, fin: S.fin, rg: Rogue.vue(S), vg: window.Vagues ? Vagues.vue(S) : null,
    eco: window.Eco ? Eco.vue(S) : null,
  };
}
let tEnvoi = 0;
function envoyerEtat(force) {
  if (mode !== "hote") return;
  const now = performance.now();
  const periode = S && (S.ph === "vague" || S.ph === "prepa") ? 100 : 300;
  if (!force && now - tEnvoi < periode) return;
  tEnvoi = now;
  const e = construireVue();
  e.t = "etat"; e.E = S.ev.slice(-40);
  Reseau.envoyer(e);
}
function envoyerEtatFamille() {
  if (mode !== "hote") return;
  Reseau.envoyer({ t: "etat", ph: "famille", fam: familles, E: [] });
}

let familles = { a: null, b: null };

function recevoir(m) {
  if (m.t === "arrivee" && mode === "hote") { $("#attenteTxt").textContent = "Ton ou ta partenaire est là !"; montrerFamilles(); envoyerEtatFamille(); return; }
  if (m.t === "act" && mode === "hote") { actionInvite(m); return; }
  if (m.t === "etat" && mode === "invite") { recevoirEtat(m); return; }
}

function actionInvite(m) {
  if (m.a === "famille") { choisirFamille("b", m.f); return; }
  if (m.a === "bonjour") { if (!S) envoyerEtatFamille(); else envoyerEtat(true); return; }
  if (m.a === "rejouer") { rejouer(); return; }
  if (!S) return;
  if (m.a === "planter") { const err = planter("b", m.k, m.c, m.l); if (err) Reseau.envoyer({ t: "refus", raison: err, c: m.c, l: m.l }); }
  if (m.a === "pelle") pelle("b", m.c, m.l);
  if (m.a === "vote") voter("b", m.i);
  if (m.a === "relance") Rogue.relancer(S, tirerChoix);
  if (m.a === "outil") utiliserOutil("b", m.k);
  if (window.Eco && (m.a === "place" || m.a === "monter")) { const err = m.a === "place" ? Eco.acheterPlace(S) : Eco.monter(S, m.k); if (err) Reseau.envoyer({ t: "refus", raison: err }); }
  envoyerEtat(true);
}

function recevoirEtat(e) {
  if (e.ph === "famille") {
    familles = e.fam;
    if (V.ph !== "famille") { V.ph = "famille"; montrerFamilles(); }
    majFamilles();
    return;
  }
  // animations : position affichée lissée
  const ancienPh = V.ph;
  // « Rejouer » chez l'hôte : nouvelle partie, ses numéros d'événements repartent de 1 -> l'invité remet tout à zéro aussi
  // (sinon plus aucun son ni effet de toute la partie, et l'écran de fin gardait les chiffres de la partie d'avant)
  const dernierE = (e.E || []).length ? e.E[e.E.length - 1].id : 0;
  if ((ancienPh === "fin" && e.ph !== "fin") || (dernierE && dernierE < dernierEvVu)) {
    finFaite = false; recCle = ""; dernierEvVu = 0; enAttente = []; ANIM.clear();
    if (window.PlantesAnim) PlantesAnim.oublier(); if (window.MonstresAnim) MonstresAnim.vider();
  }
  V = Object.assign(vueVide(), e);
  V.recuA = performance.now();
  (e.E || []).forEach(x => { if (x.id > dernierEvVu) { dernierEvVu = x.id; traiterEv(x); } });
  if (ancienPh === "famille" || ancienPh === "titre") demarrerAffichageJeu();
  enAttente = enAttente.filter(w => performance.now() - w.quand < 1500 && !V.P.some(p => p[2] === w.c && p[3] === w.l));
}

// ---------------------------------------------------------------- événements -> animations
function traiterEv(e) {
  if (window.VFX) VFX.ev(e);
  if (window.Sons) Sons.ev(e);
  Rogue.evenement(e);
  if (window.PlantesAnim) PlantesAnim.evJeu(e);
  if (window.MonstresAnim) MonstresAnim.evJeu(e);
  if (window.Coop) Coop.ev(e);
  if (window.Interface) Interface.ev(e);
  switch (e.ty) {
    case "attaque": { const x = a(e.p); x.pulse = e.fort ? 1.4 : 1; break; }
    case "coup": { const x = a(e.m); x.squash = e.leger ? 0.5 : 1; x.flash = e.leger ? 0.5 : 1; if (e.d) { const mm = trouverM(e.m); if (mm) texte("-" + e.d, mm.x, mm.l, "#fff", 0.7); } break; }
    case "mort": { const x = a(e.m); poof(e.x, e.l, e.avale ? "#7ed957" : "#d7c4a3", e.avale ? 6 : 14); if (e.gain) texte("+" + e.gain, e.x, e.l, "#ffd54a", 1.1); ANIM.delete(e.m); break; }
    case "nectar": { const p = trouverP(e.p); if (p) { texte("+" + e.g, p.c + 0.5, p.l, "#ffd54a", 1.1); scintille(p.c + 0.5, p.l, "#ffe27a"); } a(e.p).pulse = 0.8; break; }
    case "soin": { const p = trouverP(e.p); if (p) scintille(p.c + 0.5, p.l, "#8dff8a"); break; }
    case "gel": { const p = trouverP(e.p); if (p) { scintille(p.c + 0.5, p.l, "#bfe9ff"); texte("gelée !", p.c + 0.5, p.l, "#bfe9ff", 0.8); } break; }
    case "croque": { const p = trouverP(e.p); if (p) texte("CROC !", p.c + 0.9, p.l, "#ff6b6b", 1.3); vibrer(30); break; }
    case "colle": { if (!window.VFX) LIENS.push({ p: e.p, m: e.m, vie: 0.6 }); break; }
    case "eclabousse": poof(e.x, e.l, "#a6e22e", 10); break;
    case "impact": poof(e.x, e.l, e.k === "acide" ? "#d6f25a" : "#c08cff", 4); break;
    case "pose": poof(e.c + 0.5, e.l, "#8a5a2b", 8); a(e.p).pulse = 1.2; break;
    case "pelle": poof(e.c + 0.5, e.l, "#8a5a2b", 10); break;
    case "mangee": poof(e.c + 0.5, e.l, "#5c8a3a", 12); break;
    case "maison": flashMaison = 1; vibrer(120); bandeau("Un monstre est entré dans la maison !", true, 1.6); break;
    case "combo": { const cb = COMBOS.find(c => c.id === e.cb); bandeau("Combo : " + cb.nom + " !", false, 2.2, "combo"); vibrer(40); break; }
    case "bandeau": bandeau(e.txt, e.rouge, e.petit ? 1.4 : 2.2); break;
    case "outil": bandeau(OUTILS[e.k].nom + " !", false, 1.5); if (e.k === "essaim" && !window.ObjetsFx) essaim = 1.2; break;
    case "recompense": { const o = e.o; bandeau(nomOption(o) + " !", false, 1.8); break; }
    case "pret": a(e.p).pulse = 0.6; break;
    case "monte": { (S ? S.plantes : (V.P || []).map(p => ({ id: p[0], k: p[1], c: p[2], l: p[3] }))).filter(p => p.k === e.k).forEach(p => { scintille(p.c + 0.5, p.l, "#ffd54a"); a(p.id).pulse = 1.3; }); bandeau(PLANTES[e.k].nom + " " + "★".repeat(e.n), false, 1.4); vibrer(30); break; }
    case "place": { const el = document.getElementById("places"); if (el) { el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); } break; }
  }
}
function trouverP(id) { if (S) return S.plantes.find(p => p.id === id); const r = V.P.find(p => p[0] === id); return r && { c: r[2], l: r[3] }; }
function trouverM(id) { if (S) return S.monstres.find(m => m.id === id); const r = V.M.find(m => m[0] === id); return r && { x: r[2] / 100, l: r[3] }; }
function vibrer(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

// ---------------------------------------------------------------- dessin
const cv = $("#terrain"), ctx = cv.getContext("2d");
let W = 0, H = 0, DPR = 1, CEL = 60, GX = 0, GY = 0;
let flashMaison = 0, essaim = 0;
const LIENS = [];

// ---- paysage forcé : téléphone tenu droit = scène tournée d'un quart de tour (aucun écran « tourne ton téléphone »)
let TOURNE = false, EW = 0, EH = 0; // EW/EH = taille réelle de l'écran (repère du navigateur)
function estPortrait() {
  EW = innerWidth; EH = innerHeight;
  if (PARAMS.get("paysage") === "0") return false;
  // l'orientation de l'écran d'abord : le clavier qui rétrécit la page ne doit pas faire basculer
  const t = screen.orientation && screen.orientation.type;
  if (t) return t.startsWith("portrait") && EH > EW * 0.6;
  return EH > EW;
}
function orienter() {
  TOURNE = estPortrait();
  const r = document.documentElement;
  r.classList.toggle("tourne", TOURNE);
  r.style.setProperty("--lw", (TOURNE ? EH : EW) + "px");
  r.style.setProperty("--lh", (TOURNE ? EW : EH) + "px");
  r.style.setProperty("--vw-ecran", EW + "px");
  r.classList.toggle("basse", (TOURNE ? EW : EH) <= 360);
}
// point de l'écran (clientX/Y) -> point dans le repère du jeu (paysage)
function versJeu(x, y) { return TOURNE ? { x: y, y: EW - x } : { x, y }; }
// rectangle d'un élément dans le repère du jeu
function rectJeu(el) {
  const r = el.getBoundingClientRect();
  if (!TOURNE) return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  return { left: r.top, right: r.bottom, top: EW - r.right, bottom: EW - r.left };
}

function redim() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  orienter();
  W = TOURNE ? EH : EW; H = TOURNE ? EW : EH;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + "px"; cv.style.height = H + "px";
  const cartes = $("#cartes");
  const gauche = cartes.classList.contains("cache") ? 10 : rectJeu(cartes).right + 4;
  const haut = 46, bas = 6;
  CEL = Math.min((W - gauche - 10) / (COLS + 1.05), (H - haut - bas) / LIGNES);
  const largeur = CEL * COLS;
  GX = gauche + CEL * 0.5 + Math.max(0, (W - gauche - 10 - CEL * (COLS + 1.05)) / 2);
  GY = haut + Math.max(0, (H - haut - bas - CEL * LIGNES) / 2);
}
addEventListener("resize", () => { redim(); });
try { screen.orientation && screen.orientation.addEventListener("change", () => { redim(); setTimeout(redim, 250); }); } catch (e) {}
addEventListener("orientationchange", () => setTimeout(redim, 250));
document.addEventListener("fullscreenchange", () => setTimeout(redim, 150));

function px(x) { return GX + x * CEL; }
function py(l) { return GY + l * CEL; }

// Décor du terrain (images ChatGPT : t-gazon, t-fond, t-maison, t-haie), mis en cache à chaque redim
let FOND = null, FOND_CLE = "";
function couvrir(c, im, x, y, w, h, ancre) {
  // dessine im pour couvrir le rectangle (x,y,w,h) ; ancre "g" = bord gauche gardé, "d" = bord droit gardé
  const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s;
  const dx = ancre === "d" ? x + w - iw : ancre === "g" ? x : x + (w - iw) / 2;
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.drawImage(im, dx, y + (h - ih) / 2, iw, ih); c.restore();
}
function motif(c, im, taille) {
  const p = c.createPattern(im, "repeat"); const s = taille / im.width;
  if (p.setTransform) p.setTransform(new DOMMatrix().scale(s)); return p;
}
function construireFond() {
  const cle = [W, H, DPR, GX, GY, CEL, !!IMG["t-gazon"]].join(",");
  if (FOND && FOND_CLE === cle) return FOND;
  if (FOND) { FOND.width = FOND.height = 0; FOND = null; }   // Safari garde la mémoire des vieux canvas : on la rend tout de suite
  const f = document.createElement("canvas"); f.width = Math.round(W * DPR); f.height = Math.round(H * DPR);
  const c = f.getContext("2d"); c.setTransform(DPR, 0, 0, DPR, 0, 0);
  const gw = CEL * COLS, gh = CEL * LIGNES, x0 = px(0), y0 = py(0), hx = px(COLS);
  // sol sauvage autour
  if (IMG["t-fond"]) { c.fillStyle = motif(c, IMG["t-fond"], Math.max(W, 600)); c.fillRect(0, 0, W, H); }
  else { c.fillStyle = "#3e6b2a"; c.fillRect(0, 0, W, H); }
  // côté maison (gauche) : la terrasse et l'allée de pavés touchent la pelouse
  if (IMG["t-maison"]) couvrir(c, IMG["t-maison"], 0, 0, x0, H, "d");
  // côté monstres (droite) : clôture et haie
  if (IMG["t-haie"]) couvrir(c, IMG["t-haie"], hx, 0, W - hx, H, "g");
  // ombre douce de la haie et de la maison sur la pelouse
  // pelouse
  c.save(); c.beginPath(); c.rect(x0, y0, gw, gh); c.clip();
  if (IMG["t-gazon"]) { c.fillStyle = motif(c, IMG["t-gazon"], CEL * 3); c.save(); c.translate(x0, y0); c.fillRect(0, 0, gw, gh); c.restore(); }
  else { c.fillStyle = "#7cc456"; c.fillRect(x0, y0, gw, gh); }
  // cases alternées bien lisibles (tonte en damier)
  for (let l = 0; l < LIGNES; l++) for (let k = 0; k < COLS; k++) {
    c.fillStyle = (l + k) % 2 ? "rgba(20,70,10,.16)" : "rgba(255,250,200,.13)";
    c.fillRect(px(k), py(l), CEL + 0.5, CEL + 0.5);
  }
  // fins liserés entre les cases
  c.strokeStyle = "rgba(30,70,15,.18)"; c.lineWidth = 1;
  for (let k = 1; k < COLS; k++) { c.beginPath(); c.moveTo(px(k), y0); c.lineTo(px(k), y0 + gh); c.stroke(); }
  for (let l = 1; l < LIGNES; l++) { c.beginPath(); c.moveTo(x0, py(l)); c.lineTo(x0 + gw, py(l)); c.stroke(); }
  // ombres douces sur les bords (maison à gauche, haie à droite, haut)
  let g = c.createLinearGradient(x0, 0, x0 + CEL * 0.5, 0); g.addColorStop(0, "rgba(40,25,5,.32)"); g.addColorStop(1, "rgba(40,25,5,0)");
  c.fillStyle = g; c.fillRect(x0, y0, CEL * 0.5, gh);
  g = c.createLinearGradient(hx, 0, hx - CEL * 0.6, 0); g.addColorStop(0, "rgba(10,40,5,.4)"); g.addColorStop(1, "rgba(10,40,5,0)");
  c.fillStyle = g; c.fillRect(hx - CEL * 0.6, y0, CEL * 0.6, gh);
  g = c.createLinearGradient(0, y0, 0, y0 + CEL * 0.35); g.addColorStop(0, "rgba(10,40,5,.3)"); g.addColorStop(1, "rgba(10,40,5,0)");
  c.fillStyle = g; c.fillRect(x0, y0, gw, CEL * 0.35);
  c.restore();
  // bordure de la pelouse
  c.strokeStyle = "rgba(60,40,15,.55)"; c.lineWidth = 2.5; c.strokeRect(x0, y0, gw, gh);
  FOND = f; FOND_CLE = cle; return f;
}
function dessinerFond(t) {
  // nouveau terrain (decor.js) ; l'ancien fond reste en secours
  if (!(window.Decor && Decor.fond(ctx, { W, H, DPR, GX, GY, CEL, t, v: V.v }))) ctx.drawImage(construireFond(), 0, 0, W, H);
  if (flashMaison > 0) { ctx.fillStyle = `rgba(255,60,60,${0.25 + flashMaison * 0.4})`; ctx.fillRect(0, 0, px(0), H); }
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function dessinerImage(cle, cx, bas, haut, opts) {
  const im = IMG[cle];
  const o = opts || {};
  ctx.save();
  ctx.translate(cx, bas);
  if (o.rot) ctx.rotate(o.rot);
  ctx.scale((o.sx || 1) * (o.miroir ? -1 : 1), o.sy || 1);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (im) {
    const h = haut, w = h * im.width / im.height;
    ctx.drawImage(im, -w / 2, -h, w, h);
    if (o.flash > 0 && silhouettes(cle) && SIL[cle].blanc) { ctx.globalAlpha = Math.min(1, o.flash) * 0.75; ctx.drawImage(SIL[cle].blanc, -w / 2, -h, w, h); }
    if (o.bleu > 0 && silhouettes(cle) && SIL[cle].bleu) { ctx.globalAlpha = o.bleu; ctx.drawImage(SIL[cle].bleu, -w / 2, -h, w, h); }
  } else {
    // secours : rond coloré + nom
    const r = haut * 0.38;
    ctx.fillStyle = o.couleur || "#888"; ctx.beginPath(); ctx.arc(0, -r - 2, r, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.round(r * 0.45)}px sans-serif`; ctx.textAlign = "center"; ctx.fillText(o.nom || cle, 0, -r);
  }
  ctx.restore();
}

function lireVue() {
  // hôte : vue directe depuis S ; invité : V reçu, positions lissées
  if (S) return { P: S.plantes.map(p => ({ id: p.id, k: p.k, c: p.c, l: p.l, pv: p.pv / p.pvMax, j: p.j, gel: false, dodo: p.gel > 0, mache: p.mache > 0 })),
    M: S.monstres.map(m => ({ id: m.id, k: m.k, x: m.x, l: m.l, pv: m.pv / m.pvMax, ralenti: m.ralenti < 1, colle: m.colle > 0, mange: !!m.mange, elite: !!m.elite })),
    T: S.tirs, C: S.combos, R: (S.racines || []).filter(r => r.fin > S.t).map(r => ({ c: r.c, l: r.l, t: r.fin - S.t, g: r.g })) };
  const age = (performance.now() - (V.recuA || 0)) / 1000 * VITE;
  return {
    P: V.P.map(p => ({ id: p[0], k: p[1], c: p[2], l: p[3], pv: p[4] / 100, j: p[5], gel: !!(p[6] & 1), dodo: !!(p[6] & 4), mache: !!(p[6] & 2) })),
    M: V.M.map(m => {
      const def = MONSTRES[m[1]]; const mange = !!(m[5] & 4); const ral = (m[5] & 3) ? 0.55 : 1;
      const cible = m[2] / 100 - (mange || V.ph !== "vague" ? 0 : def.vit * ral * Math.min(age, 0.3));
      const an = a(m[0]); if (an.dx == null || Math.abs(an.dx - cible) > 1.5) an.dx = cible; an.dx += (cible - an.dx) * 0.25;
      return { id: m[0], k: m[1], x: an.dx, l: m[3], pv: m[4] / 100, ralenti: !!(m[5] & 1), colle: !!(m[5] & 2), mange, elite: !!(m[5] & 8) };
    }),
    T: V.T.map(t => t[1] === "lob" ? { id: t[0], k: "lob", x0: t[2] / 100, l: t[3], x1: t[4] / 100, t: t[5] / 100 + Math.min(age, 0.3), dur: t[6] / 100 }
      : { id: t[0], k: t[1], x: t[2] / 100 + t[4] / 100 * Math.min(age, 0.3), l: t[3] }),
    C: V.C, R: (V.R || []).map(r => ({ c: r[0], l: r[1], t: r[2] / 10, g: r[3] })),
  };
}

function dessinerPlante(p, t, dt) {
  const an = a(p.id);
  an.pulse = Math.max(0, an.pulse - dt * 4);
  const cx = px(p.c + 0.5), bas = py(p.l) + CEL * 0.93;
  // anneau du joueur
  ctx.save();
  ctx.strokeStyle = COUL[p.j] || "#fff"; ctx.lineWidth = Math.max(2, CEL * 0.05); ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.ellipse(cx, bas - CEL * 0.04, CEL * 0.36, CEL * 0.12, 0, 0, 7); ctx.stroke();
  ctx.restore();
  const sway = Math.sin(t * 2.2 + an.phase) * 0.045;
  const pu = an.pulse;
  const sx = 1 + 0.16 * Math.sin(pu * Math.PI) * (pu > 0 ? 1 : 0);
  const sy = 1 - 0.1 * Math.sin(pu * Math.PI);
  const haut = CEL * (p.k === "tournesol" ? 1.02 : 0.95);
  const mache = p.mache ? Math.sin(t * 18) * 0.04 : 0;
  if (!(window.PlantesAnim && PlantesAnim.dessiner(ctx, p, cx, bas, haut, t)))   // pantin découpé (plantes-anim.js), sinon l'image fixe
  dessinerImage("p-" + p.k, cx, bas, haut, { rot: p.gel ? 0 : sway + mache, sx: sx * (p.mache ? 1 + Math.sin(t * 9) * 0.05 : 1), sy: sy * (p.mache ? 1 - Math.sin(t * 9) * 0.05 : 1),
    miroir: MIROIR_PLANTES[p.k], bleu: p.gel ? 0.55 : 0, couleur: PLANTES[p.k].couleur, nom: PLANTES[p.k].nom });
  if (p.mache) bulleTexte("miam", cx + CEL * 0.3, py(p.l) + CEL * 0.12, "#fff");
  if (p.pv < 0.999) barre(cx - CEL * 0.3, py(p.l) + CEL * 0.04, CEL * 0.6, p.pv, "#7dff6a");
}

function dessinerMonstre(m, t, dt) {
  const def = MONSTRES[m.k];
  if (!def) return;
  const an = a(m.id);
  an.squash = Math.max(0, an.squash - dt * 5); an.flash = Math.max(0, an.flash - dt * 5);
  const cx = px(m.x), bas = py(m.l) + CEL * 0.95;
  const marche = m.mange ? Math.sin(t * 10 + an.phase) * 0.06 : Math.abs(Math.sin(t * 6 * (m.ralenti ? 0.5 : 1) + an.phase));
  const sq = an.squash;
  const haut = CEL * 0.98 * def.taille;
  if (!(window.MonstresAnim && MonstresAnim.dessiner(ctx, m, cx, bas, haut, t, dt))) {   // pantin découpé (monstres-anim.js), sinon l'image fixe
  // ombre
  ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.beginPath(); ctx.ellipse(cx, bas - 2, CEL * 0.32 * def.taille, CEL * 0.08, 0, 0, 7); ctx.fill();
  dessinerImage("m-" + def.img, cx, bas - (m.mange ? 0 : marche * CEL * 0.05), haut, {
    rot: m.mange ? marche : Math.sin(t * 6 + an.phase) * 0.05,
    sx: 1 + 0.18 * sq, sy: 1 - 0.22 * sq, flash: an.flash, miroir: def.miroir,
    bleu: m.ralenti ? 0.28 : 0, couleur: "#8a4b8f", nom: def.nom,
  });
  }
  if (m.colle && !window.VFX) { ctx.fillStyle = "rgba(255,170,40,.55)"; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(cx - CEL * 0.2 + i * CEL * 0.2, bas - CEL * 0.1 - Math.abs(Math.sin(t * 3 + i)) * CEL * 0.08, CEL * 0.06, 0, 7); ctx.fill(); } }
  if (m.pv < 0.999) barre(cx - CEL * 0.3 * def.taille, bas - haut - 4, CEL * 0.6 * def.taille, m.pv, def.boss ? "#ff5a5a" : "#ff8a5a");
}

function barre(x, y, w, f, coul) {
  ctx.fillStyle = "rgba(0,0,0,.45)"; roundRect(x, y, w, 6, 3); ctx.fill();
  ctx.fillStyle = coul; roundRect(x + 1, y + 1, Math.max(0, (w - 2) * f), 4, 2); ctx.fill();
}
function bulleTexte(s, x, y, coul) {
  ctx.font = `bold ${Math.round(CEL * 0.2)}px system-ui, sans-serif`; ctx.textAlign = "center";
  ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.strokeText(s, x, y); ctx.fillStyle = coul; ctx.fillText(s, x, y);
}

function dessinerTir(tr) {
  if (window.VFX && VFX.tir(tr)) return;
  if (tr.k === "lob") {
    const f = Math.min(1, tr.t / tr.dur);
    const x = px(tr.x0 + (tr.x1 - tr.x0) * f), y = py(tr.l) + CEL * 0.5 - Math.sin(f * Math.PI) * CEL * 1.1;
    ctx.fillStyle = "#9fe02c"; ctx.strokeStyle = "#3d6b10"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, CEL * 0.13, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.6)"; ctx.beginPath(); ctx.arc(x - CEL * 0.04, y - CEL * 0.04, CEL * 0.04, 0, 7); ctx.fill();
    return;
  }
  const x = px(tr.x), y = py(tr.l) + CEL * 0.42;
  if (tr.k === "acide") {
    ctx.fillStyle = "#e6f55a"; ctx.strokeStyle = "#6b7a10"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, CEL * 0.11, CEL * 0.08, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = "#c58cff"; ctx.strokeStyle = "#4a2470"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + CEL * 0.14, y); ctx.lineTo(x - CEL * 0.1, y - CEL * 0.05); ctx.lineTo(x - CEL * 0.1, y + CEL * 0.05); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

function dessinerCombos(C, plantesParId, t) {
  for (const [ia, ib, cid] of C) {
    const p = plantesParId.get(ia), q = plantesParId.get(ib);
    if (!p || !q) continue;
    const x1 = px(p.c + 0.5), y1 = py(p.l) + CEL * 0.75, x2 = px(q.c + 0.5), y2 = py(q.l) + CEL * 0.75;
    ctx.save();
    ctx.strokeStyle = cid === "tir" ? "#fff36b" : cid === "sirop" ? "#ffb347" : "#ff7ab8";
    // lien lisible sur téléphone : bord sombre + trait coloré épais (proportionnels à la case)
    const ep = Math.max(3, CEL * 0.085), coul = ctx.strokeStyle; ctx.lineCap = "round";
    ctx.globalAlpha = 0.55; ctx.strokeStyle = "rgba(60,30,10,.8)"; ctx.lineWidth = ep + Math.max(2, CEL * 0.04);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = coul; ctx.lineWidth = ep; ctx.setLineDash([CEL * 0.12, CEL * 0.1]); ctx.lineDashOffset = -t * CEL * 0.5; ctx.globalAlpha = 0.95;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 3; i++) { const f = (t * 0.7 + i / 3) % 1; ctx.fillStyle = "#fff"; ctx.globalAlpha = 1 - Math.abs(f - 0.5) * 2; ctx.beginPath(); ctx.arc(x1 + (x2 - x1) * f, y1 + (y2 - y1) * f, Math.max(2.5, CEL * 0.05), 0, 7); ctx.fill(); }
    ctx.restore();
  }
}

function poof(x, l, coul, n) {
  if (window.VFX) return VFX.poof(x, l, coul, n);
  for (let i = 0; i < n; i++) PARTICULES.push({ x: px(x) + rnd(-8, 8), y: py(l) + CEL * rnd(0.4, 0.8), vx: rnd(-70, 70), vy: rnd(-120, -20), vie: rnd(0.4, 0.8), max: 0.8, coul, r: rnd(2, 5) });
}
function scintille(x, l, coul) {
  if (window.VFX) return VFX.scintille(x, l, coul);
  for (let i = 0; i < 6; i++) PARTICULES.push({ x: px(x) + rnd(-CEL * 0.3, CEL * 0.3), y: py(l) + CEL * rnd(0.2, 0.8), vx: 0, vy: rnd(-40, -15), vie: rnd(0.5, 0.9), max: 0.9, coul, r: rnd(1.5, 3), etoile: true });
}
function texte(s, x, l, coul, taille) { if (window.VFX) return VFX.texte(s, x, l, coul, taille); TEXTES.push({ s, x: px(x), y: py(l) + CEL * 0.25, vie: 1, coul, taille: taille || 1 }); }

function dessinerEffets(dt) {
  for (let i = PARTICULES.length - 1; i >= 0; i--) {
    const p = PARTICULES[i]; p.vie -= dt; if (p.vie <= 0) { PARTICULES.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.etoile ? 0 : 260) * dt;
    ctx.globalAlpha = Math.min(1, p.vie / p.max * 1.5); ctx.fillStyle = p.coul;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = TEXTES.length - 1; i >= 0; i--) {
    const t = TEXTES[i]; t.vie -= dt * 0.9; if (t.vie <= 0) { TEXTES.splice(i, 1); continue; }
    t.y -= 30 * dt;
    ctx.globalAlpha = Math.min(1, t.vie * 2);
    ctx.font = `900 ${Math.round(CEL * 0.24 * t.taille)}px system-ui, sans-serif`; ctx.textAlign = "center";
    ctx.lineWidth = 4; ctx.strokeStyle = "rgba(40,20,0,.75)"; ctx.strokeText(t.s, t.x, t.y); ctx.fillStyle = t.coul; ctx.fillText(t.s, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}

function dessinerLiens(vue, dt) {
  const pp = new Map(vue.P.map(p => [p.id, p])), mm = new Map(vue.M.map(m => [m.id, m]));
  for (let i = LIENS.length - 1; i >= 0; i--) {
    const L = LIENS[i]; L.vie -= dt; if (L.vie <= 0) { LIENS.splice(i, 1); continue; }
    const p = pp.get(L.p), m = mm.get(L.m); if (!p || !m) continue;
    ctx.strokeStyle = `rgba(255,170,40,${L.vie / 0.6})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px(p.c + 0.6), py(p.l) + CEL * 0.35); ctx.quadraticCurveTo(px((p.c + m.x) / 2 + 0.3), py(p.l) + CEL * 0.1, px(m.x), py(m.l) + CEL * 0.5); ctx.stroke();
  }
}

function dessinerEssaim(t, dt) {
  if (essaim <= 0) return;
  essaim -= dt;
  ctx.fillStyle = "#ffd23a";
  for (let i = 0; i < 40; i++) {
    const x = px((i * 0.37 + t * 3) % COLS), y = py(i % LIGNES) + CEL * (0.3 + 0.4 * Math.abs(Math.sin(t * 7 + i)));
    ctx.globalAlpha = Math.min(1, essaim); ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function dessinerSurvol(vue) {
  if (!carteChoisie) return;
  // aide visuelle : cases libres en surbrillance douce
  ctx.fillStyle = carteChoisie === "pelle" ? "rgba(255,90,90,.12)" : "rgba(255,255,255,.10)";
  const prises = new Set(vue.P.map(p => p.c + "," + p.l));
  for (let l = 0; l < LIGNES; l++) for (let c = 0; c < COLS; c++) {
    const pris = prises.has(c + "," + l);
    if ((carteChoisie === "pelle") === pris) ctx.fillRect(px(c) + 2, py(l) + 2, CEL - 4, CEL - 4);
  }
}

let tPrec = performance.now(), tJeu = 0, erreurVue = false;
// Garde : une erreur de dessin (Safari iPhone : mémoire des canvas, image pas prête) ne doit jamais figer le jeu
function erreurDessin(e) { if (!erreurVue) { erreurVue = true; console.warn("erreur de dessin", e); } ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; }
function boucle(now) {
  try { boucleSur(now); } catch (e) { erreurDessin(e); requestAnimationFrame(boucle); }
}
function boucleSur(now) {
  const dtR = Math.min(0.1, (now - tPrec) / 1000); tPrec = now;
  const dt = dtR * VITE * (window.VFX ? VFX.tempo(dtR) : 1) * (window.Coop ? Coop.tempo() : 1);
  tJeu += dtR;
  if (S && (mode === "solo" || mode === "hote")) {
    let reste = dt;
    while (reste > 0) { const d = Math.min(1 / 30, reste); pas(d); reste -= d; }
    V = construireVue(); V.recuA = now;
    envoyerEtat();
  }
  flashMaison = Math.max(0, flashMaison - dtR * 1.5);
  if (V.ph !== "titre" && V.ph !== "famille") {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (window.VFX) VFX.debut(dtR);
    dessinerFond(tJeu);
    const vue = lireVue();
    dessinerSurvol(vue);
    if (window.Eco) Eco.dessiner(ctx, vue, V, carteChoisie, px, py, CEL, tJeu, "sol");
    if (window.Interface) Interface.terrain(ctx, vue, tJeu);
    if (window.VFX) VFX.sol(vue, dtR, tJeu);
    const parId = new Map(vue.P.map(p => [p.id, p]));
    // tri par ligne pour la profondeur
    for (let l = 0; l < LIGNES; l++) {
      vue.P.filter(p => p.l === l).forEach(p => dessinerPlante(p, tJeu, dtR));
      if (window.PlantesAnim) PlantesAnim.dessinerMorts(ctx, l, tJeu, c => px(c + 0.5), li => py(li) + CEL * 0.93, CEL);
      enAttente.filter(w => w.l === l).forEach(w => dessinerImage("p-" + w.k, px(w.c + 0.5), py(l) + CEL * 0.93, CEL * 0.95, { alpha: 0.45, couleur: PLANTES[w.k].couleur, nom: PLANTES[w.k].nom }));
      vue.M.filter(m => m.l === l).sort((u, w) => w.x - u.x).forEach(m => { try { dessinerMonstre(m, tJeu, dtR); } catch (e) { erreurDessin(e); } });
      if (window.MonstresAnim) MonstresAnim.dessinerLigne(ctx, l, dtR, vue, px, py, CEL);   // morceaux, spores, racines, jets d'eau
    }
    dessinerCombos(vue.C, parId, tJeu);
    dessinerLiens(vue, dtR);
    if (window.Eco) Eco.dessiner(ctx, vue, V, carteChoisie, px, py, CEL, tJeu, "haut");
    vue.T.forEach(dessinerTir);
    if (window.VFX) VFX.dessiner(vue, dtR, tJeu);
    dessinerEffets(dtR);
    dessinerEssaim(tJeu, dtR);
    if (window.Coop) Coop.dessiner(ctx, dtR, tJeu);   // curseur de l'autre, pings, emotes, cadeaux
    if (window.Decor) Decor.dessus(ctx);   // papillons, lucioles, voile d'ambiance
    majHud();
  }
  requestAnimationFrame(boucle);
}

// ---------------------------------------------------------------- HUD, cartes, bandeau
let bandeauT = null;
function bandeau(txt, rouge, duree, cls) {
  const b = $("#bandeau");
  b.textContent = txt; b.className = (rouge ? "rouge " : "") + (cls || "");
  void b.offsetWidth; b.classList.add("montre");
  clearTimeout(bandeauT); bandeauT = setTimeout(() => b.classList.remove("montre"), (duree || 2) * 1000);
}

let hudCle = "";
function majHud() {
  $("#nectar").textContent = V.n;
  const ph = V.ph;
  $("#vagueTxt").textContent = ph === "prepa" ? (V.v === 1 ? `Préparez le jardin… ${V.tp}` : `Vague ${V.v}/${NB_VAGUES} dans ${V.tp}`) : `Vague ${V.v}/${NB_VAGUES}`;
  $("#vagueBarre").style.width = Math.round(100 * (V.pr || 0)) + "%";
  const nCo = Math.max(0, Math.min(9, V.co)), cleCo = nCo + (V.co > 9 ? "+" : "");   // cœurs dessinés (plus d'emoji)
  if ($("#coeurs").dataset.n !== cleCo) { $("#coeurs").dataset.n = cleCo; $("#coeurs").innerHTML = nCo ? ICO.coeur.repeat(nCo) + (V.co > 9 ? "+" : "") : "0"; }
  // outils
  const outils = (V.am || []).filter(x => x.startsWith("o:")).map(x => x.slice(2));
  const cleO = outils.join(",") + "|" + JSON.stringify(V.ou) + ph;
  if (cleO !== hudCle) {
    hudCle = cleO;
    $("#outils").innerHTML = "";
    outils.forEach(k => {
      const b = document.createElement("button");
      b.className = "outil"; b.innerHTML = `<img src="img/o-${k}.png" alt="">`; b.title = OUTILS[k].nom;
      b.disabled = !!(V.ou && V.ou[k]) || ph !== "vague";
      b.onclick = (e) => { e.stopPropagation(); actionLocale({ a: "outil", k }); };
      $("#outils").appendChild(b);
    });
  }
  const cnx = mode === "invite" && Reseau.depuisDernier() > 3500;
  $("#moiTxt").innerHTML = mode === "solo" ? "Solo" : `<i style="background:${COUL[moi]}"></i>${FAMILLES[V.fam[moi]] ? FAMILLES[V.fam[moi]].nom : ""}${cnx ? " · connexion…" : ""}`;
  majPlaces();
  majCartes();
  Rogue.majPanneau(V);
  // écrans de phase
  $("#ecranRecompense").classList.toggle("cache", ph !== "recompense");
  if (ph === "recompense") majRecompense();
  $("#ecranFin").classList.toggle("cache", ph !== "fin");
  if (ph === "fin") majFin();
}

let cartesCle = "";
{ const el = document.getElementById("places"); if (el) el.addEventListener("click", (e) => { e.stopPropagation(); actionLocale({ a: "place" }); }); }
function majPlaces() {
  const el = $("#places"), e = V.eco;
  if (!el) return;
  el.classList.toggle("cache", !e);
  if (!e) return;
  $("#placesTxt").textContent = e.pl + "/" + e.mx;
  $("#placesCout").textContent = "+" + e.cp;
  el.classList.toggle("plein", e.pl >= e.mx);
  el.classList.toggle("cher", V.n < e.cp);
}
function majCartes() {
  const mes = plantesDuJoueur(moi).filter(k => !V.eco || (V.deb || []).includes(k));
  const cle = mes.join(",") + "|" + (V.deb || []).join(",") + "|" + ((V.rg && V.rg.o.soldes) || 0) + "|" + !!V.eco;
  const zone = $("#cartes");
  if (cle !== cartesCle) {
    cartesCle = cle; zone.innerHTML = "";
    mes.forEach(k => {
      const b = document.createElement("button");
      b.className = "carte"; b.dataset.k = k;
      b.style.setProperty("--coul", COUL[moi]);
      b.innerHTML = `<img src="img/p-${k}.png" alt=""><span class="cout">${coutDe(k)}</span><i class="rc"></i><span class="cadenas">${ICO.cadenas}</span>`;
      b.onclick = (e) => { e.stopPropagation(); choisirCarte(k); };
      zone.appendChild(b);
    });
    const p = document.createElement("button");
    p.className = "carte pelle"; p.dataset.k = "pelle"; p.innerHTML = `<span class="ico">${ICO.pelle}</span><span class="cout">½</span>`;
    p.onclick = (e) => { e.stopPropagation(); choisirCarte("pelle"); };
    zone.appendChild(p);
    if (V.eco) {
      const m = document.createElement("button");
      m.className = "carte monter"; m.dataset.k = "monter"; m.innerHTML = `<span class="ico">${ICO.monter}</span><span class="cout">★</span>`;
      m.onclick = (e) => { e.stopPropagation(); choisirCarte("monter"); };
      zone.appendChild(m);
    }
    zone.classList.toggle("deux", mes.length + (V.eco ? 2 : 1) > 6);
    redim();
  }
  zone.querySelectorAll(".carte").forEach(b => {
    const k = b.dataset.k;
    b.classList.toggle("choisie", carteChoisie === k);
    if (k === "pelle" || k === "monter") return;
    b.classList.toggle("neuve", !!(V.eco && (V.eco.ne || []).includes(k)));
    const bloquee = !(V.deb || []).includes(k);
    const rc = (V.rc || {})[k] || 0, rcMax = (V.rcMax || {})[k] || PLANTES[k].recharge;
    b.classList.toggle("bloquee", bloquee);
    b.classList.toggle("cher", !bloquee && V.n < coutDe(k));
    b.querySelector(".rc").style.height = (bloquee ? 0 : Math.round(100 * rc / rcMax)) + "%";
  });
}

function choisirCarte(k) {
  if (k !== "pelle" && k !== "monter" && !(V.deb || []).includes(k)) { info(`${PLANTES[k].nom} : pas encore débloquée.`); return; }
  carteChoisie = carteChoisie === k ? null : k;
  if (carteChoisie && carteChoisie !== "pelle" && carteChoisie !== "monter") {
    const p = PLANTES[k];
    const cb = COMBOS.find(c => c.a === k || c.b === k);
    info(`<b>${p.nom}</b> · ${p.cout} nectar<br>${p.role}${cb ? `<br><span class="cb">Combo « ${cb.nom} » avec ${PLANTES[cb.a === k ? cb.b : cb.a].nom}</span>` : ""}`);
  } else if (carteChoisie === "pelle") info("Touche une plante pour la retirer (rend la moitié du nectar).");
  else if (carteChoisie === "monter") info("Touche une plante : toute son espèce gagne une ★.");
  else info("");
  majCartes();
}

let infoT = null;
function info(html) {
  const b = $("#bulleInfo");
  if (!html) { b.classList.add("cache"); return; }
  b.innerHTML = html; b.classList.remove("cache");
  clearTimeout(infoT); infoT = setTimeout(() => b.classList.add("cache"), 3500);
}

// toucher le terrain
cv.addEventListener("pointerdown", (e) => {
  if (V.ph !== "vague" && V.ph !== "prepa") return;
  const q = versJeu(e.clientX, e.clientY);
  const c = Math.floor((q.x - GX) / CEL), l = Math.floor((q.y - GY) / CEL);
  if (c < 0 || c >= COLS || l < 0 || l >= LIGNES) { carteChoisie = null; majCartes(); return; }
  if (window.Interface && Interface.toucher(e, c, l)) return;
  toucherCase(c, l);
});

function toucherCase(c, l) {
  const vue = lireVue();
  const p = vue.P.find(p => p.c === c && p.l === l);
  if (carteChoisie === "pelle") { if (p) { actionLocale({ a: "pelle", c, l }); carteChoisie = null; majCartes(); } return; }
  if (carteChoisie === "monter") {
    if (!p) return;
    const cm = V.eco && V.eco.cm ? V.eco.cm[p.k] : 0;
    if (!cm) { info(p.k === "tournesol" ? "Le tournesol ne monte pas." : "Déjà au maximum."); return; }
    if (V.n < cm) { info(`Pas assez de nectar (${cm} ${ICO.nectar}).`); vibrer(20); return; }
    actionLocale({ a: "monter", k: p.k });
    return;
  }
  if (!carteChoisie) {
    if (p) { const d = PLANTES[p.k]; info(`<b>${d.nom}</b> <small style="color:${COUL[p.j]}">● ${p.j === moi ? "à toi" : "à ton/ta partenaire"}</small><br>${d.role}`); }
    return;
  }
  if (p) { info("Cette case est déjà prise."); return; }
  if (V.eco && V.eco.pl >= V.eco.mx) { info("Jardin plein : achète une place " + ICO.pousse); vibrer(20); const el = document.getElementById("places"); if (el) { el.classList.remove("secoue"); void el.offsetWidth; el.classList.add("secoue"); } return; }
  const k = carteChoisie, d = PLANTES[k];
  if (V.n < coutDe(k)) { info(`Pas assez de nectar (${coutDe(k)} ${ICO.nectar}).`); vibrer(20); return; }
  if ((V.rc || {})[k] > 0) { info(`${d.nom} repousse encore…`); return; }
  actionLocale({ a: "planter", k, c, l });
  carteChoisie = null; majCartes(); info("");
}

function actionLocale(act) {
  if (mode === "invite") {
    Reseau.envoyer(Object.assign({ t: "act" }, act));
    if (act.a === "planter") enAttente.push({ k: act.k, c: act.c, l: act.l, quand: performance.now() });
    return;
  }
  if (act.a === "planter") { const err = planter(moi, act.k, act.c, act.l); if (err) info("Impossible : " + err); }
  if (act.a === "pelle") pelle(moi, act.c, act.l);
  if (act.a === "vote") voter(moi, act.i);
  if (act.a === "relance") Rogue.relancer(S, tirerChoix);
  if (act.a === "outil") utiliserOutil(moi, act.k);
  if (window.Eco && (act.a === "place" || act.a === "monter")) { const err = act.a === "place" ? Eco.acheterPlace(S) : Eco.monter(S, act.k); if (err) info(err === "nectar" ? "Pas assez de nectar." : "Impossible : " + err); }
  envoyerEtat(true);
}

// ---------------------------------------------------------------- récompenses et fin
function nomOption(o) {
  const n = Rogue.nom(o); if (n) return n;
  if (o.ty === "graine") return "Graine : " + PLANTES[o.k].nom;
  if (o.ty === "amelio") return AMELIORATIONS[o.k].nom;
  return OUTILS[o.k].nom;
}
let recCle = "", savaisCle = "";
function majRecompense() {
  $("#recTitre").textContent = `Vague ${V.v} repoussée !`;
  Rogue.majRelance(V);
  const cle = JSON.stringify(V.ch) + JSON.stringify(V.vo);
  if (cle === recCle) return;
  recCle = cle;
  const zone = $("#choix"); zone.innerHTML = "";
  (V.ch || []).forEach((o, i) => {
    const b = document.createElement("button");
    b.className = "option op-" + o.ty;
    let visuel, titre, texte, etiquette;
    if (o.ty === "graine") {
      const p = PLANTES[o.k]; visuel = `<img src="img/p-${o.k}.png" alt="">`; titre = p.nom; texte = p.role;
      etiquette = `Graine · ${FAMILLES[p.famille].nom}`;
    } else { const c = Rogue.carte(o); visuel = c.visuel; titre = c.titre; texte = c.texte; etiquette = c.etiquette; b.classList.add("r-" + c.r); }   // objets, pactes, paliers : rogue.js
    const votes = ["a", "b"].filter(j => V.vo && V.vo[j] === i).map(j => `<i class="vote" style="background:${COUL[j]}">${j === moi ? "toi" : "l'autre"}</i>`).join("");
    b.innerHTML = `<small>${etiquette}</small>${visuel}<b>${titre}</b><p>${texte}</p><div class="votes">${votes}</div>`;
    if (V.vo && V.vo[moi] === i) b.classList.add("monVote");
    b.onclick = () => actionLocale({ a: "vote", i });
    zone.appendChild(b);
  });
  const g = (V.ch || []).find(o => o.ty === "graine");
  const sav = $("#savais");
  const k = g ? g.k : null;
  const cleS = V.v + "|" + k;
  if (cleS !== savaisCle) {
    savaisCle = cleS;
    const choixK = k || Object.keys(PLANTES)[(V.v * 7) % 9];
    sav.innerHTML = `<b>Le saviez-vous ?</b> ${PLANTES[choixK].nom} : ${PLANTES[choixK].anecdote}`;
  }
  const attente = mode !== "solo" && V.vo && (V.vo.a != null) !== (V.vo.b != null);
  const desaccord = mode !== "solo" && V.vo && V.vo.a != null && V.vo.b != null && V.vo.a !== V.vo.b;
  $("#ecranRecompense .sous").textContent = desaccord ? "Pas le même choix : mettez-vous d'accord !" : attente ? (V.vo[moi] != null ? "En attente du choix de l'autre…" : "L'autre a choisi : à toi !") : (mode === "solo" ? "Choisis une récompense." : "Choisissez ensemble une récompense.");
}
let finFaite = false;
function majFin() {
  if (finFaite) return; finFaite = true;
  const st = V.st || {};
  const gagne = V.fin === "gagne";
  $("#finTitre").textContent = gagne ? "Le jardin est sauvé !" : "Les monstres ont envahi la maison…";
  $("#finSous").textContent = gagne ? "Bravo à vous deux, le Grand Limaçon est reparti bredouille." : `Vous avez tenu jusqu'à la vague ${st.vague || V.v}.`;
  const min = Math.floor((st.duree || 0) / 60), sec = (st.duree || 0) % 60;
  $("#finStats").innerHTML = `<div><b>${st.tues || 0}</b>monstres</div><div><b>${(st.posees || {}).a || 0}</b><i style="background:${COUL.a}"></i>plantes</div>` +
    (mode === "solo" ? "" : `<div><b>${(st.posees || {}).b || 0}</b><i style="background:${COUL.b}"></i>plantes</div>`) +
    `<div><b>${st.combos || 0}</b>combos</div><div><b>${min}:${String(sec).padStart(2, "0")}</b>durée</div>`;
  vibrer(gagne ? [60, 60, 120] : 300);
  if (window.Serre) Serre.majFin(V);
}
$("#btRejouer").onclick = () => { if (mode === "invite") Reseau.envoyer({ t: "act", a: "rejouer" }); else rejouer(); };
function rejouer() {
  finFaite = false; recCle = ""; dernierEvVu = 0; ANIM.clear(); if (window.PlantesAnim) PlantesAnim.oublier(); if (window.MonstresAnim) MonstresAnim.vider();
  S = nouvelleSim(mode === "solo" ? { a: "tout", b: null } : familles);
  ev("bandeau", { txt: "Nouvelle partie !" });
  envoyerEtat(true);
}

// ---------------------------------------------------------------- titre, salon, familles
function montrerTitre() { $("#ecranTitre").classList.remove("cache"); }
function erreur(t) {
  $("#erreurTitre").textContent = t || "";
  // le clavier ouvert cache le message (téléphone en paysage) : on le referme pour que le message se voie
  if (t && document.activeElement === $("#code")) { try { $("#code").blur(); } catch (e) {} }
}

// plein écran puis verrou paysage (bonus : s'il est refusé, la scène tournée suffit, aucune erreur affichée)
function verrouPaysage() { try { const o = screen.orientation; if (o && o.lock) o.lock("landscape").then(() => setTimeout(redim, 300), () => {}); } catch (e) {} }
function pleinEcran() {
  try {
    const d = document.documentElement;
    if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen({ navigationUI: "hide" }).then(verrouPaysage, () => {});
    else if (document.fullscreenElement) verrouPaysage();
  } catch (e) {}
}
// dès le premier toucher, n'importe où
// (sauf sur la case du code : passer en plein écran et tourner l'écran pendant que le clavier s'ouvre lui faisait perdre la saisie)
document.addEventListener("pointerdown", function premierToucher(e) {
  if (e.target && e.target.tagName === "INPUT") return;
  document.removeEventListener("pointerdown", premierToucher, true); pleinEcran();
}, true);

$("#btSolo").onclick = () => {
  pleinEcran();
  mode = "solo"; moi = "a";
  S = nouvelleSim({ a: "tout", b: null });
  demarrerAffichageJeu();
};
$("#btCreer").onclick = async () => {
  pleinEcran(); erreur("");
  try {
    const j = await avecEssais(() => Reseau.creer());
    if (!j) return;
    mode = "hote"; moi = "a";
    $("#menuPrincipal").classList.add("cache"); $("#attente").classList.remove("cache");
    $("#codeAffiche").textContent = j.salon;
    const qr = Reseau.qr();
    if (qr) $("#qr").src = qr; else $("#qr").classList.add("cache");
  } catch (e) { erreur(e.claire ? e.message : "Impossible de créer la partie pour l'instant, réessaie dans un moment."); }
};
// erreur de réseau : message clair et nouvel essai tout seul (jamais « Failed to fetch » brut)
let jetonEssai = 0;
async function avecEssais(f) {
  const jeton = ++jetonEssai;
  for (let i = 0; ; i++) {
    try { const r = await f(); if (jeton !== jetonEssai || mode) { try { Reseau.fermer(); } catch (x) {} return null; } erreur(""); return r; }
    catch (e) {
      if (jeton !== jetonEssai || mode) return null;           // il a fait autre chose entre-temps
      if (!e.reseau) throw e;
      if (i >= 2) { const er = new Error(e.message + " Puis réessaie."); er.claire = true; throw er; }
      erreur(e.message + " Je réessaie…");
      await new Promise(r => setTimeout(r, 2500));
      if (jeton !== jetonEssai || mode) return null;
    }
  }
}
$("#btInviter").onclick = async () => {
  const info = await Reseau.info();
  const url = (info.url || (location.origin + Reseau.base)) + "index.html#salon=" + Reseau.salon;
  const texte = "Viens défendre le jardin avec moi ! Code " + Reseau.salon;
  try { if (navigator.share) { await navigator.share({ title: document.title, text: texte, url }); return; } } catch (e) { return; }
  try { await navigator.clipboard.writeText(url); $("#attenteTxt").textContent = "Lien copié ! En attente de l'autre joueur…"; } catch (e) { $("#attenteTxt").textContent = url; }
};
// code tapé, dicté ou collé : seulement les lettres, en majuscules (« ab cd », « abcd. », un lien collé… passent)
function nettoyerCode(v) {
  v = String(v || "");
  const lien = v.match(/salon=([A-Za-z]{4})/); if (lien) return lien[1].toUpperCase();
  return v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
}
let rejoindreEnCours = false;
async function rejoindre(code) {
  if (rejoindreEnCours) return;
  erreur("");
  code = nettoyerCode(code);
  if (!/^[A-Z]{4}$/.test(code)) { erreur("Le code fait 4 lettres."); return; }
  rejoindreEnCours = true;
  try { await rejoindreSalon(code); } finally { rejoindreEnCours = false; }
}
async function rejoindreSalon(code) {
  $("#btRejoindre").textContent = "Connexion…";
  try {
    const j = await avecEssais(() => Reseau.rejoindre(code));
    if (!j) return;
    mode = "invite"; moi = "b";
    Reseau.envoyer({ t: "act", a: "bonjour" });
    $("#menuPrincipal").classList.add("cache"); $("#attente").classList.remove("cache");
    $("#codeAffiche").textContent = j.salon; $("#qr").classList.add("cache"); $("#btInviter").classList.add("cache");
    $("#attenteTxt").textContent = "Connexion au jardin…";
    // lien d'invitation utilisé : on l'enlève de l'adresse (un rechargement plus tard ramène à la serre, pas dans ce salon)
    if (/salon=/.test(location.hash)) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {} }
  } catch (e) { erreur(e.claire ? e.message : "Impossible de rejoindre la partie pour l'instant, réessaie dans un moment."); }
  finally { $("#btRejoindre").textContent = "Rejoindre"; }
}
$("#btRejoindre").onclick = () => { pleinEcran(); rejoindre($("#code").value); };
$("#code").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.keyCode === 13) { e.preventDefault(); rejoindre($("#code").value); } });
// dès que les 4 lettres sont là, on rejoint tout seul : plus besoin de trouver « Rejoindre » sous le clavier
$("#code").addEventListener("input", () => {
  const el = $("#code"), v = nettoyerCode(el.value);
  if (el.value !== v) el.value = v;
  if (v.length === 4) rejoindre(v);
});

function montrerFamilles() {
  $("#ecranTitre").classList.add("cache");
  $("#ecranFamille").classList.remove("cache");
  V.ph = "famille";
  majFamilles();
}
document.querySelectorAll(".famille").forEach(b => {
  b.querySelector(".imgs").innerHTML = b.querySelector(".imgs").dataset.k.split(",").map(k => `<img src="img/p-${k}.png" alt="">`).join("");
  b.onclick = () => {
    const f = b.dataset.f;
    if (mode === "invite") Reseau.envoyer({ t: "act", a: "famille", f });
    else choisirFamille("a", f);
  };
});
function choisirFamille(j, f) {
  if (!FAMILLES[f] || S) return;
  const autre = j === "a" ? "b" : "a";
  if (familles[autre] === f) return;
  familles[j] = f;
  majFamilles(); envoyerEtatFamille();
  if (familles.a && familles.b) {
    setTimeout(() => {
      S = nouvelleSim({ a: familles.a, b: familles.b });
      demarrerAffichageJeu();
      envoyerEtat(true);
    }, 900);
  }
}
function majFamilles() {
  document.querySelectorAll(".famille").forEach(b => {
    const f = b.dataset.f;
    const qui = familles.a === f ? "a" : familles.b === f ? "b" : null;
    b.classList.toggle("prise", !!qui);
    b.style.setProperty("--coul", qui ? COUL[qui] : "transparent");
    b.querySelector(".prise").textContent = qui ? (qui === moi ? "Ta famille" : "Prise par l'autre") : "";
    b.disabled = !!qui && qui !== moi;
  });
  const mien = familles[moi];
  $("#familleEtat").textContent = familles.a && familles.b ? "C'est parti !" : mien ? "En attente du choix de l'autre…" : "";
}

function demarrerAffichageJeu() {
  ["#ecranTitre", "#ecranFamille"].forEach(s => $(s).classList.add("cache"));
  ["#hud", "#cartes"].forEach(s => $(s).classList.remove("cache"));
  if (S) V = construireVue();
  cartesCle = "";
  majCartes();
  redim();
  if (V.v <= 1 && V.ph === "prepa") setTimeout(() => info(mode === "solo" ? "Pose des tournesols pour le nectar, puis de quoi mordre !" : (V.fam[moi] === "fleur" ? "Toi : pose des tournesols pour le nectar commun, et des chardons." : "Toi : une sarracénie par ligne pour tirer, le nectar vient des tournesols de l'autre.")), 600);
}

// ---------------------------------------------------------------- démarrage
Reseau.sur(recevoir, () => {});
(async function demarrer() {
  redim();
  await chargerImages();
  requestAnimationFrame(boucle);
  const m = location.hash.match(/salon=([A-Za-z]{4})/);
  if (m) { $("#code").value = m[1].toUpperCase(); rejoindre(m[1]); }
  if (PARAMS.get("solo") === "1") $("#btSolo").click();
})();

// accès pour les tests automatiques
window.__jardin = {
  get S() { return S; }, get V() { return V; }, get mode() { return mode; },
  planter: (k, c, l) => { carteChoisie = k; toucherCase(c, l); },
  voter: (i) => actionLocale({ a: "vote", i }),
  outil: (k) => actionLocale({ a: "outil", k }),
  famille: (f) => document.querySelector(`.famille[data-f=${f}]`).click(),
  nectar: (n) => { if (S) S.nectar += n; },
  cases: () => ({ GX, GY, CEL, W, H, TOURNE }),
  // centre d'une case en coordonnées ÉCRAN (pour les tests de toucher)
  ecranCase: (c, l) => { const x = GX + (c + .5) * CEL, y = GY + (l + .5) * CEL; return TOURNE ? [EW - y, x] : [x, y]; },
};
