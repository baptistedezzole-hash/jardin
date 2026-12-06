// Jardin à deux — le rogue-lite : objets de jardin, raretés, pactes, paliers de plantes, transformations, relance.
// Tout l'état vit dans S.rg (côté hôte) et part dans la vue sous V.rg. jeu.js appelle ces fonctions par de petits branchements.
"use strict";

const Rogue = (() => {
  const nb = (S, id) => (S && S.rg && S.rg.o[id]) || 0;
  const pacte = (S, id) => !!(S && S.rg && S.rg.pa.includes(id));
  const transfo = (S, th) => !!(S && S.rg && S.rg.tr.includes(th));
  const zoo = (S) => transfo(S, "bestiole") ? 2 : 1;
  const hasard = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function init() {
    return { o: {}, pal: {}, pa: [], tr: [], rl: 0, tTaupe: 0, tondeuse: true, orAcc: 0 };
  }
  function nbObjets(S) { return Object.values(S.rg.o).reduce((s, x) => s + x, 0) + S.rg.pa.length; }

  // ------------------------------------------------------------ multiplicateurs (lus par la simulation)
  function degats(S) {
    let m = 1 + 0.2 * nb(S, "engrais");
    if (pacte(S, "verre")) m *= 2;
    if (nb(S, "basdelaine")) m *= 1 + Math.min(1, Math.floor(S.nectar / 10) / 100);
    if (nb(S, "nainchance")) m *= 1 + 0.07 * nbObjets(S);
    if (transfo(S, "piquant")) m *= 1.5;
    if (transfo(S, "or")) m *= TRANSFOS.or.degats || 1;   // 06/12 : le nectar est presque toujours au plafond, le build or a besoin d un vrai gain
    return m;
  }
  // multiplicateur du temps entre deux tirs (plus petit = plus rapide)
  function cadence(S) { return 1 / ((1 + 0.15 * nb(S, "cafe")) * (pacte(S, "bonsai") ? 1.7 : 1)); }
  function palier(S, k) { return (S.rg.pal[k] || 0); }
  function pvPlantes(S, k) { return (1 + 0.3 * nb(S, "tuteur")) * (pacte(S, "bonsai") ? 0.5 : 1) * PALIERS.vie[palier(S, k)]; }
  function pvMonstres(S) { return Math.pow(0.88, nb(S, "epouvantail")); }
  function nbMonstres(S, total) { return pacte(S, "cloche") ? Math.round(total * 1.3) : total; }
  function cout(S, k) { return coutAvec(k, nb(S, "soldes")); }
  function coutAvec(k, soldes) { return soldes ? Math.max(5, Math.round(PLANTES[k].cout * (1 - 0.2 * soldes) / 5) * 5) : PLANTES[k].cout; }
  // effet principal d'une plante : palier de son espèce + loupe (tournesols de sa ligne)
  function mulPlante(S, p) {
    let m = PALIERS.effet[palier(S, p.k)];
    const loupe = nb(S, "loupe");
    if (loupe && p.k !== "tournesol") m *= 1 + 0.15 * loupe * S.plantes.filter(q => q.k === "tournesol" && q.l === p.l).length;
    return m;
  }
  function nectar(S, g) { return Math.round(g * (transfo(S, "or") ? 1.5 : 1)); }
  function lavande(S) { return 0.6 / Math.pow(PALIERS.effet[palier(S, "lavande")], 0.6); }

  // ------------------------------------------------------------ coups
  function coup(S, m, d) {
    d *= degats(S);
    const t = nb(S, "trefle");
    if (t && d >= 10 && Math.random() < 0.15 * t) { d *= 3; ev("rogue", { k: "crit", m: m.id }); }
    return d;
  }
  function apresCoup(S, m, d) {
    const miel = nb(S, "miel"); if (miel) { m.miel = 2; }
    const bave = nb(S, "bave");
    if (bave) { m.poison = Math.min(60 * bave, (m.poison || 0) + 6 * bave) ; m.poisonT = 4; }
    if (nb(S, "arrosoirdor")) {
      S.rg.orAcc += d / 12;
      if (S.rg.orAcc >= 1) { const g = Math.floor(S.rg.orAcc); S.rg.orAcc -= g; S.nectar = Math.min(NECTAR_MAX, S.nectar + nectar(S, g)); }
    }
  }
  function vitesse(S, m) {
    if (m.assomme > 0) return 0;
    if (m.miel > 0) return 1 - Math.min(0.7, 0.25 * nb(S, "miel") * zoo(S));
    return 1;
  }
  // nectar en plus quand un monstre est battu
  function gainMort(S, m) { return 8 * nb(S, "tirelire") + (pacte(S, "cloche") ? 12 : 0); }
  function apresMort(S, m) {
    const my = nb(S, "mycelium");
    if (!my) return;
    const d = 45 * my * zoo(S);
    ev("rogue", { k: "spores", x: m.x, l: m.l });
    S.monstres.filter(x => Math.abs(x.l - m.l) <= 1 && Math.abs(x.x - m.x) <= 1.2).forEach(x => blesser(x, d));
  }

  // ------------------------------------------------------------ tirs
  function surTir(S) {
    const j = nb(S, "jumelle");
    if (!j || Math.random() >= 0.25 * j) return;
    const t = S.tirs[S.tirs.length - 1];
    const c = Object.assign({}, t, { id: S.id++ });
    if (t.k === "lob") c.dur = t.dur * 1.18; else c.x = t.x - 0.45;
    S.tirs.push(c);
  }
  // un tir droit touche un monstre ; renvoie true si le tir continue sa route
  function impact(S, t, m) {
    blesser(m, t.dmg);
    ev("impact", { k: t.k, x: t.x, l: t.l });
    const dragon = nb(S, "dragon");
    let r = nb(S, "ricochet"), dernier = m;
    while (r-- > 0) {
      let suiv = null;
      for (const x of S.monstres) if (x.l === t.l && x !== dernier && x.x > dernier.x && x.x < 9.4 && (!suiv || x.x < suiv.x)) suiv = x;
      if (!suiv) break;
      blesser(suiv, t.dmg * 0.6);
      ev("impact", { k: t.k, x: suiv.x, l: t.l });
      dernier = suiv;
    }
    if (dragon) { (t.vus = t.vus || []).push(m.id); return true; }
    return false;
  }

  // ------------------------------------------------------------ plantes
  function planteMangee(S, p) {
    const n = nb(S, "petard");
    if (!n) return;
    ev("rogue", { k: "petard", c: p.c, l: p.l });
    S.monstres.filter(m => Math.abs(m.l - p.l) <= 1 && Math.abs(m.x - (p.c + 0.5)) <= 1.6).forEach(m => blesser(m, 220 * n));
  }
  function apresPose(S, p) {
    if (!nb(S, "pollinisateur") || Math.random() >= 1 / 3) return;
    const libres = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc, dl]) => [p.c + dc, p.l + dl])
      .filter(([c, l]) => c >= 0 && c < COLS && l >= 0 && l < LIGNES && !S.plantes.some(q => q.c === c && q.l === l));
    if (!libres.length) return;
    const [c, l] = hasard(libres);
    const q = Object.assign({}, p, { id: S.id++, c, l });
    S.plantes.push(q);
    ev("pose", { p: q.id, c, l, j: p.j });
    ev("rogue", { k: "double", c, l });
  }

  // ------------------------------------------------------------ vagues
  function debutVague(S) { S.rg.tondeuse = true; S.rg.tTaupe = 4; }
  function finVague(S) {
    if (pacte(S, "verre") && Math.random() < 0.25) { S.coeurs -= 1; ev("rogue", { k: "verre" }); }
  }
  function pas(S, dt) {
    for (const m of S.monstres.slice()) {
      if (m.miel > 0) m.miel -= dt;
      if (m.assomme > 0) m.assomme -= dt;
      if (m.poisonT > 0) {
        m.poisonT -= dt;
        m.pv -= m.poison * zoo(S) * dt;
        if (m.poisonT <= 0) m.poison = 0;
        if (m.pv <= 0) tuer(m);
      }
    }
    const taupe = nb(S, "taupe");
    if (taupe) {
      S.rg.tTaupe -= dt;
      if (S.rg.tTaupe <= 0) {
        let cible = null;
        for (const m of S.monstres) if (m.x < 9.1 && (!cible || m.x < cible.x)) cible = m;
        if (!cible) S.rg.tTaupe = 0.5;
        else {
          S.rg.tTaupe = 10 / taupe;
          ev("rogue", { k: "taupe", x: cible.x, l: cible.l });
          if (!MONSTRES[cible.k].boss) cible.assomme = 3;
          blesser(cible, 150 * zoo(S));
        }
      }
    }
  }
  // un monstre atteint la maison : la tondeuse volée rase sa ligne (1 fois par vague). true = pas de cœur perdu
  function maison(S, m) {
    if (!nb(S, "tondeuse") || !S.rg.tondeuse || MONSTRES[m.k].boss) return false;
    S.rg.tondeuse = false;
    ev("rogue", { k: "tondeuse", l: m.l });
    S.monstres.filter(x => x.l === m.l).forEach(x => { if (MONSTRES[x.k].boss) blesser(x, 600); else tuer(x); });
    return true;
  }

  // ------------------------------------------------------------ tirage des récompenses
  function candidats(S) {
    const liste = [];
    for (const k in OBJETS) if (nb(S, k) < OBJETS[k].max) liste.push({ ty: "objet", k, r: OBJETS[k].r });
    for (const k in AMELIORATIONS) if (!S.am.includes(k)) liste.push({ ty: "amelio", k, r: RARETE_ORIGINE[k] || "commun" });
    for (const k in OUTILS) if (!S.am.includes("o:" + k) || OUTILS[k].immediat) liste.push({ ty: "outil", k, r: RARETE_ORIGINE[k] || "commun" });
    return liste;
  }
  const ORDRE = ["commun", "rare", "epique", "legendaire"];
  function tirerRarete(S, coffre) {
    const poids = coffre ? [0, 50, 36, 14] : [RARETES.commun.poids, RARETES.rare.poids, RARETES.epique.poids + S.v * 0.6, RARETES.legendaire.poids + S.v * 0.7];
    let x = Math.random() * poids.reduce((s, p) => s + p, 0);
    for (let i = 0; i < 4; i++) { x -= poids[i]; if (x < 0) return i; }
    return 0;
  }
  function tirerUn(S, pris, coffre) {
    const libres = candidats(S).filter(o => !pris.some(p => p.ty === o.ty && p.k === o.k));
    if (!libres.length) return { ty: "outil", k: "pluie", r: "commun" };
    let i = tirerRarete(S, coffre);
    for (let essai = 0; essai < 8; essai++) {
      const du = libres.filter(o => o.r === ORDRE[i]);
      if (du.length) return hasard(du);
      i = (i + 3) % 4;   // rareté du dessous, puis on boucle
    }
    return hasard(libres);
  }
  function pactesPossibles(S) {
    return Object.keys(PACTES).filter(k => {
      if (k === "banquier") return S.coeurs >= 3;
      if (k === "compost") return Object.keys(OBJETS).some(o => OBJETS[o].r === "legendaire" && !nb(S, o));
      return !pacte(S, k);
    });
  }
  function paliersPossibles(S) {
    const poses = new Set(S.plantes.map(p => p.k));
    const ok = S.deb.filter(k => palier(S, k) < 3 && k !== "souci");
    const mieux = ok.filter(k => poses.has(k));
    return mieux.length ? mieux : ok;
  }
  // base = le tirage d'origine de jeu.js : on n'en garde que la graine à débloquer
  function tirerChoix(S, base) {
    const coffre = S.v === 5;   // mi-saison : le coffre du jardinier, que du beau
    const opts = [];
    const graine = (base || []).find(o => o.ty === "graine");
    if (graine && (S.v <= 2 || Math.random() < 0.6)) opts.push({ ty: "graine", k: graine.k, r: "graine" });
    const pa = pactesPossibles(S);
    if (S.v >= 2 && pa.length && Math.random() < 0.34) opts.push({ ty: "pacte", k: hasard(pa), r: "pacte" });
    const pl = paliersPossibles(S);
    if (opts.length < 3 && pl.length && Math.random() < 0.4) {
      const k = hasard(pl);
      opts.push({ ty: "palier", k, r: ["rare", "epique", "legendaire"][palier(S, k)], n: palier(S, k) + 1 });
    }
    while (opts.length < 3) opts.push(tirerUn(S, opts, coffre));
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    return opts;
  }
  function coutRelance(S) { return 40 + 40 * S.rg.rl; }
  function relancer(S, tirageBase) {
    if (!S || S.ph !== "recompense") return;
    const c = coutRelance(S);
    if (S.nectar < c) return;
    S.nectar -= c; S.rg.rl++;
    S.choix = tirerChoix(S, tirageBase()); S.votes = {};
    ev("rogue", { k: "relance" });
  }

  // ------------------------------------------------------------ application d'une récompense (true = traitée ici)
  function echellePv(S, f, k) { S.plantes.forEach(p => { if (!k || p.k === k) { p.pvMax = Math.max(1, Math.round(p.pvMax * f)); p.pv = Math.max(1, Math.round(p.pv * f)); } }); }
  function donnerObjet(S, k) {
    S.rg.o[k] = nb(S, k) + 1;
    if (k === "tuteur") echellePv(S, (1 + 0.3 * nb(S, k)) / (1 + 0.3 * (nb(S, k) - 1)));
    for (const th in TRANSFOS) {
      if (S.rg.tr.includes(th)) continue;
      if (Object.keys(S.rg.o).filter(o => OBJETS[o].th.includes(th)).length >= 3) { S.rg.tr.push(th); ev("rogue", { k: "transfo", th }); }
    }
  }
  function appliquer(S, o) {
    if (o.ty === "objet") { donnerObjet(S, o.k); return true; }
    if (o.ty === "palier") {
      const avant = palier(S, o.k);
      if (avant >= 3) return true;
      S.rg.pal[o.k] = avant + 1;
      echellePv(S, PALIERS.vie[avant + 1] / PALIERS.vie[avant], o.k);
      return true;
    }
    if (o.ty === "pacte") {
      if (o.k === "banquier") { S.nectar = Math.min(NECTAR_MAX, S.nectar + 500); S.coeurs -= 1; return true; }
      if (o.k === "compost") {
        const part = PACTES.compost.part ?? 1;   // 06/12 : part des plantes compostées (réglée dans donnees.js)
        const parties = S.plantes.filter((p, i) => part >= 1 || i % Math.round(1 / part) === 0);
        parties.forEach(p => ev("mangee", { p: p.id, c: p.c, l: p.l, k: p.k }));
        S.plantes = S.plantes.filter(p => !parties.includes(p));
        const leg = Object.keys(OBJETS).filter(k => OBJETS[k].r === "legendaire" && !nb(S, k));
        if (leg.length) { const k = hasard(leg); donnerObjet(S, k); ev("rogue", { k: "cadeau", o: k }); }
        return true;
      }
      S.rg.pa.push(o.k);
      if (o.k === "bonsai") echellePv(S, 0.5);
      return true;
    }
    return false;
  }

  function vue(S) {
    return { o: S.rg.o, pal: S.rg.pal, pa: S.rg.pa, tr: S.rg.tr, rl: coutRelance(S) };
  }

  // ============================================================ affichage (hôte et invité, d'après la vue)
  const esc = (s) => String(s).replace(/"/g, "&quot;");
  // image ChatGPT de l'objet ; si elle manque, l'emoji prend sa place
  function icone(id, emoji) {
    return `<img src="img/o-${id}.png" alt="" onerror="this.outerHTML='<span class=&quot;ico&quot;>${emoji}</span>'">`;
  }
  const ETOILES = (n) => `<span class="etoiles">${"★".repeat(n)}<i>${"★".repeat(3 - n)}</i></span>`;
  function nom(o) {
    if (o.ty === "objet") return OBJETS[o.k].nom;
    if (o.ty === "pacte") return "Pacte : " + PACTES[o.k].nom;
    if (o.ty === "palier") return PLANTES[o.k].nom + " " + "★".repeat(o.n || 1);
    return null;
  }
  // contenu d'une carte de récompense (null = carte d'origine, dessinée par jeu.js)
  function carte(o) {
    if (o.ty === "graine") return null;
    const rar = RARETES[o.r] || RARETES.commun;
    if (o.ty === "objet") { const d = OBJETS[o.k]; return { visuel: icone(o.k, d.ico), titre: d.nom, texte: d.texte, etiquette: "Objet · " + rar.nom, r: o.r }; }
    if (o.ty === "pacte") { const d = PACTES[o.k]; return { visuel: icone(o.k, d.ico), titre: d.nom, texte: `${d.texte}<span class="prix">${d.prix}</span>`, etiquette: "Pacte risqué", r: "pacte" }; }
    if (o.ty === "palier") {
      const p = PLANTES[o.k], n = o.n || 1;
      const t = n === 3 ? `Palier maximum : effet ×${String(PALIERS.effet[3]).replace(".", ",")} et bien plus de vie.` : `Effet ×${String(PALIERS.effet[n]).replace(".", ",")} et plus de vie pour toutes vos ${p.nom.toLowerCase()}s.`;
      return { visuel: `<img src="img/p-${o.k}.png" alt="">${ETOILES(n)}`, titre: p.nom + " niveau " + n, texte: t, etiquette: "Palier · " + rar.nom, r: o.r };
    }
    if (o.ty === "amelio") { const d = AMELIORATIONS[o.k]; return { visuel: icone(o.k, d.ico), titre: d.nom, texte: d.texte, etiquette: "Amélioration · " + rar.nom, r: o.r || "commun" }; }
    if (o.ty === "outil") { const d = OUTILS[o.k]; return { visuel: icone(o.k, d.ico), titre: d.nom, texte: d.texte, etiquette: "Outil commun · " + rar.nom, r: o.r || "commun" }; }
    return null;
  }

  // bouton de relance (sous les cartes)
  function majRelance(V) {
    const b = document.querySelector("#btRelance");
    if (!b) return;
    const c = V.rg ? V.rg.rl : 0;
    b.classList.toggle("cache", !V.rg);
    const txt = `Relancer les choix · ${c}`;
    if (b.dataset.t !== txt) { b.dataset.t = txt; b.innerHTML = `Relancer les choix <span class="goutte"></span><b>${c}</b>`; }
    b.disabled = V.n < c;
  }

  // bouton du HUD + panneau des objets possédés
  let panneauCle = "", ouvert = false;
  function majPanneau(V) {
    const bt = document.querySelector("#btObjets"), pan = document.querySelector("#panneauObjets");
    if (!bt || !pan) return;
    const rg = V.rg;
    const enJeu = rg && (V.ph === "prepa" || V.ph === "vague" || V.ph === "recompense");
    const cle = enJeu ? JSON.stringify([rg.o, rg.pal, rg.pa, rg.tr, V.am]) : "";
    if (cle === panneauCle) return;
    panneauCle = cle;
    if (!enJeu) { bt.classList.add("cache"); pan.classList.add("cache"); ouvert = false; return; }
    const lignes = [];
    rg.tr.forEach(th => { const t = TRANSFOS[th]; lignes.push({ r: "transfo", ico: icone(t.id, t.ico), nom: t.nom, texte: t.texte, n: 1, et: "Transformation" }); });
    rg.pa.forEach(k => { const d = PACTES[k]; lignes.push({ r: "pacte", ico: icone(k, d.ico), nom: d.nom, texte: d.texte + " " + d.prix, n: 1, et: "Pacte" }); });
    Object.keys(rg.o).sort((x, y) => ORDRE.indexOf(OBJETS[y].r) - ORDRE.indexOf(OBJETS[x].r))
      .forEach(k => { const d = OBJETS[k]; lignes.push({ r: d.r, ico: icone(k, d.ico), nom: d.nom, texte: d.texte, n: rg.o[k], et: RARETES[d.r].nom }); });
    (V.am || []).forEach(x => {
      const outil = x.startsWith("o:"), k = outil ? x.slice(2) : x, d = outil ? OUTILS[k] : AMELIORATIONS[k];
      if (d) lignes.push({ r: RARETE_ORIGINE[k] || "commun", ico: icone(k, d.ico), nom: d.nom, texte: d.texte, n: 1, et: outil ? "Outil" : "Amélioration" });
    });
    Object.keys(rg.pal).forEach(k => lignes.push({ r: ["rare", "epique", "legendaire"][rg.pal[k] - 1], ico: `<img src="img/p-${k}.png" alt="">`, nom: PLANTES[k].nom + " " + "★".repeat(rg.pal[k]),
      texte: `Effet ×${String(PALIERS.effet[rg.pal[k]]).replace(".", ",")} et plus de vie.`, n: 1, et: "Palier" }));
    const total = lignes.reduce((s, x) => s + x.n, 0);
    bt.classList.toggle("cache", !total);
    if (!total) { pan.classList.add("cache"); ouvert = false; return; }
    const der = lignes[0];
    bt.innerHTML = `${der.ico}<b>${total}</b>`;
    // progression des transformations
    const themes = Object.keys(TRANSFOS).map(th => {
      const n = Math.min(3, Object.keys(rg.o).filter(o => OBJETS[o].th.includes(th)).length);
      return n && !rg.tr.includes(th) ? `<span class="theme">${THEMES[th]} ${n}/3 → ${TRANSFOS[th].nom}</span>` : "";
    }).join("");
    pan.querySelector(".liste").innerHTML = lignes.map(x =>
      `<div class="objet r-${x.r}">${x.ico}<div><small>${x.et}${x.n > 1 ? " · ×" + x.n : ""}</small><b>${x.nom}</b><p>${x.texte}</p></div></div>`).join("");
    pan.querySelector(".themes").innerHTML = themes;
  }
  function basculerPanneau(force) {
    const pan = document.querySelector("#panneauObjets");
    if (!pan) return;
    ouvert = force != null ? force : !ouvert;
    pan.classList.toggle("cache", !ouvert);
  }

  // événements "rogue" : gros bandeaux pour les moments forts, petits mots sur le terrain pour le reste
  function evenement(e) {
    if (e.ty !== "rogue") return;
    const T = typeof texte === "function" ? texte : () => {}, P = typeof poof === "function" ? poof : () => {};
    switch (e.k) {
      case "transfo": bandeau("Transformation : " + TRANSFOS[e.th].nom + " !", false, 3, "combo"); vibrer([40, 40, 90]); break;
      case "verre": bandeau("Un éclat de verre : −1 cœur !", true, 2.4); vibrer(120); break;
      case "tondeuse": bandeau("La tondeuse volée rase la ligne !", false, 2); for (let c = 0; c < COLS; c += 1.5) P(c + 0.5, e.l, "#7ed957", 8); vibrer(80); break;
      case "cadeau": bandeau("Le compost vous offre : " + OBJETS[e.o].nom + " !", false, 3, "combo"); break;
      case "taupe": T("BONK !", e.x, e.l, "#ffd54a", 1.3); P(e.x, e.l, "#8a5a2b", 10); break;
      case "crit": { const m = typeof trouverM === "function" && trouverM(e.m); if (m) T("CRITIQUE !", m.x, m.l - 0.25, "#ffe14a", 1); break; }
      case "petard": T("BOUM !", e.c + 0.5, e.l, "#ff8a3c", 1.5); P(e.c + 0.5, e.l, "#ff8a3c", 22); vibrer(60); break;
      case "spores": P(e.x, e.l, "#b47cff", 12); break;
      case "double": T("×2 !", e.c + 0.5, e.l, "#ffe14a", 1.2); break;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const bt = document.querySelector("#btObjets"), pan = document.querySelector("#panneauObjets");
    if (bt) bt.addEventListener("click", (e) => { e.stopPropagation(); basculerPanneau(); });
    if (pan) pan.addEventListener("click", () => basculerPanneau(false));
    const rl = document.querySelector("#btRelance");
    if (rl) rl.addEventListener("click", (e) => { e.stopPropagation(); actionLocale({ a: "relance" }); });
  });

  return { init, nb, degats, cadence, pvPlantes, pvMonstres, nbMonstres, cout, coutAvec, mulPlante, nectar, lavande, coup, apresCoup, vitesse, gainMort, apresMort,
    surTir, impact, planteMangee, apresPose, debutVague, finVague, pas, maison, tirerChoix, relancer, appliquer, vue,
    nom, carte, majRelance, majPanneau, evenement, nbObjets };
})();

// coût d'une plante, côté hôte comme côté invité (étiquettes −20 %)
function coutDe(k) {
  if (typeof S !== "undefined" && S && S.rg) return Rogue.cout(S, k);
  const rg = typeof V !== "undefined" && V ? V.rg : null;
  return Rogue.coutAvec(k, rg && rg.o ? rg.o.soldes || 0 : 0);
}
