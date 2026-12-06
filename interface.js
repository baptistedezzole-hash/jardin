// Jardin à deux — interface, menus et sensation au toucher.
// Ce fichier ne change aucune règle du jeu : il habille le titre, les familles, le HUD, les cartes, l'annonce de vague
// et l'écran de fin, et ajoute l'aperçu fantôme de la plante sous le doigt. Images : img/ui/ (le jeu marche sans elles).
// Branchements dans jeu.js : Interface.ev(e) (événements), Interface.terrain(ctx, vue, t) (dessin), Interface.toucher(e, c, l) (appui).
"use strict";
window.Interface = (function () {
  const q = (s) => document.querySelector(s);
  const html = document.documentElement;
  const DOSSIER = "img/ui/";
  const IMAGES = ["logo", "nectar", "coeur", "vague", "victoire", "defaite", "blason-carni", "blason-fleur"];
  const pret = {};

  // ---------------------------------------------------------------- style
  const CSS = `
/* --- toucher : tout ce qui se touche s'enfonce --- */
.ui-appui { transform: scale(.94) !important; filter: brightness(.93); transition: transform .05s !important; }
.gros.ui-appui { transform: translateY(3px) scale(.98) !important; box-shadow: 0 1px 0 rgba(0,0,0,.35) !important; }
.carte.choisie.ui-appui { transform: translateX(6px) scale(.98) !important; }

/* --- titre --- */
#scene #ecranTitre { overflow: hidden; }
#scene .titreFond { animation: uiZoom 24s ease-in-out infinite alternate; transform-origin: 28% 62%; }
@keyframes uiZoom { from { transform: scale(1); } to { transform: scale(1.1) translateX(-1.2%); } }
#uiLucioles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
#uiLucioles i { position: absolute; bottom: -30px; width: 7px; height: 7px; border-radius: 50%; background: #fff6b0; box-shadow: 0 0 10px 4px rgba(255, 236, 130, .55);
  opacity: 0; animation: uiMonte linear infinite; }
#uiLucioles img { position: absolute; bottom: -40px; opacity: 0; animation: uiMonte linear infinite; filter: drop-shadow(0 2px 3px rgba(0,0,0,.3)); }
@keyframes uiMonte { 0% { transform: translate(0, 0) scale(.6); opacity: 0; } 12% { opacity: .95; } 50% { transform: translate(var(--dx, 20px), calc(var(--lh) * -.55)) scale(1); }
  88% { opacity: .8; } 100% { transform: translate(0, calc(var(--lh) * -1.15)) scale(.7); opacity: 0; } }
#scene #ecranTitre .panneau { animation: uiPanneau .6s cubic-bezier(.2, 1.25, .4, 1) backwards; }
@keyframes uiPanneau { from { transform: translateX(40px) scale(.94); opacity: 0; } }
#uiLogo { display: block; width: 100%; max-width: 290px; margin: -4px auto 0; pointer-events: none; animation: uiFlotte 3.8s ease-in-out infinite; filter: drop-shadow(0 4px 0 rgba(90, 55, 20, .22)); }
@keyframes uiFlotte { 0%, 100% { transform: translateY(0) rotate(-1deg); } 50% { transform: translateY(-5px) rotate(1deg); } }
.panneau.ui-logo h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.panneau.ui-logo > .sous { margin-top: 0; }
.panneau.ui-attente #uiLogo { max-width: 150px; }
.panneau.ui-attente.ui-logo > .sous { display: none; }
html.basse #uiLogo { max-width: 230px; } html.basse .panneau.ui-attente #uiLogo { max-width: 120px; }
#menuPrincipal > * { animation: uiEntre .45s cubic-bezier(.2, 1.3, .4, 1) backwards; }
#menuPrincipal > :nth-child(1) { animation-delay: .15s; } #menuPrincipal > :nth-child(2) { animation-delay: .25s; } #menuPrincipal > :nth-child(3) { animation-delay: .35s; }
@keyframes uiEntre { from { transform: translateY(14px) scale(.9); opacity: 0; } }
#scene #btCreer { position: relative; overflow: hidden; font-size: 20px; padding: 12px 18px; }
#btCreer::after { content: ""; position: absolute; top: 0; bottom: 0; left: -60%; width: 40%; transform: skewX(-20deg); pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(255,255,255,.5), transparent); animation: uiReflet 3.4s ease-in-out infinite; }
@keyframes uiReflet { 0%, 55% { left: -60%; } 100% { left: 130%; } }
#scene .grosCode { animation: uiBat 1.6s ease-in-out infinite; }

/* --- familles --- */
#scene #ecranFamille { background: radial-gradient(ellipse at 50% 45%, #5d9d3a, #2d4a1e 78%); overflow: hidden; }
#ecranFamille::before { content: ""; position: absolute; left: 50%; top: 50%; width: 170vmax; height: 170vmax; margin: -85vmax 0 0 -85vmax; pointer-events: none;
  background: repeating-conic-gradient(rgba(255, 240, 170, .075) 0 9deg, transparent 9deg 18deg); animation: uiTourne 70s linear infinite; }
@keyframes uiTourne { to { transform: rotate(360deg); } }
#ecranFamille > * { position: relative; }
#scene #ecranFamille h2 { font-size: 30px; animation: uiEntre .4s backwards; }
#scene .famille { overflow: visible; }
#scene .famille.carni { background: linear-gradient(#f3d9ee, #fdf3e2 62%); box-shadow: 0 5px 0 #7a2f4a, inset 0 0 0 4px var(--coul, transparent); animation: uiGauche .6s cubic-bezier(.2, 1.3, .4, 1) backwards; }
#scene .famille.fleur { background: linear-gradient(#ffeeb0, #fdf3e2 62%); box-shadow: 0 5px 0 #a8761e, inset 0 0 0 4px var(--coul, transparent); animation: uiDroite .6s cubic-bezier(.2, 1.3, .4, 1) backwards; }
@keyframes uiGauche { from { transform: translateX(-70px) rotate(-5deg) scale(.85); opacity: 0; } }
@keyframes uiDroite { from { transform: translateX(70px) rotate(5deg) scale(.85); opacity: 0; } }
#scene .famille .imgs img { transform-origin: 50% 100%; animation: uiBalance 2.6s ease-in-out infinite; filter: drop-shadow(0 3px 2px rgba(0,0,0,.2)); }
#scene .famille .imgs img:nth-child(2) { animation-delay: -.6s; } #scene .famille .imgs img:nth-child(3) { animation-delay: -1.3s; } #scene .famille .imgs img:nth-child(4) { animation-delay: -1.9s; }
@keyframes uiBalance { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg) scale(1.04); } }
#scene .famille h3 { font-size: 24px; }
.ui-blason { position: absolute; left: -16px; top: -16px; width: 62px; height: 62px; object-fit: contain; transform: rotate(-9deg); pointer-events: none; filter: drop-shadow(0 3px 0 rgba(0,0,0,.25)); z-index: 2; }
html.basse .ui-blason { width: 50px; height: 50px; left: -12px; top: -12px; }
#scene .famille.prise:not(:disabled) { transform: scale(1.05); box-shadow: 0 5px 0 #a07a45, inset 0 0 0 5px var(--coul), 0 0 26px 4px var(--coul); z-index: 2; }
#scene .famille:disabled { transform: scale(.94); }
#scene .famille .prise { top: -9px; right: -8px; font-size: 14px; padding: 4px 12px; border-radius: 12px; transform: rotate(6deg); box-shadow: 0 3px 0 rgba(0,0,0,.3); z-index: 3; }
#scene .famille.prise .prise { animation: uiTampon .45s cubic-bezier(.2, 1.9, .4, 1) backwards; }
@keyframes uiTampon { from { transform: rotate(-14deg) scale(2.6); opacity: 0; } }
#scene #familleEtat { font-size: 15px; font-weight: 800; min-height: 1.2em; }

/* --- HUD --- */
html.ui-img-nectar .goutte { background: url(${DOSSIER}nectar.png) center / contain no-repeat; border-radius: 0; transform: none; width: 23px; height: 23px; flex: none; }
html.ui-img-nectar #btRelance .goutte { width: 16px; height: 16px; }
html.ui-img-nectar #scene .pilule.nectar { padding-left: 8px; }
#nectar { display: inline-block; transform-origin: 30% 60%; }
.pilule.nectar.ui-manque { animation: uiSecoue .38s; }
@keyframes uiSecoue { 0%, 100% { transform: translateX(0); background: rgba(253, 243, 226, .94); } 20% { transform: translateX(-5px); background: #ffb9ae; } 45% { transform: translateX(5px); background: #ffb9ae; } 70% { transform: translateX(-3px); } }
#uiCoeurs { display: none; }
html.ui-img-coeur #coeurs { display: none; }
html.ui-img-coeur #uiCoeurs { display: flex; gap: 1px; padding: 4px 9px; font-size: 16px; color: #b3262e; }
#uiCoeurs img { width: 21px; height: 21px; object-fit: contain; display: block; }
#uiCoeurs.ui-dernier img { animation: uiBat .7s ease-in-out infinite; }
#uiCoeurs.ui-touche { animation: uiSecoue .38s; }
#uiCoeurs img.ui-perdu { animation: uiCoeurPerdu .65s ease-in forwards; }
@keyframes uiCoeurPerdu { 0% { transform: scale(1); } 25% { transform: scale(1.7); filter: brightness(1.6); } 100% { transform: translateY(26px) scale(.3) rotate(40deg); opacity: 0; } }
@keyframes uiBat { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.14); } }
html.ui-solo #moiTxt { display: none; }

/* --- cartes de plantes --- */
#scene .carte .cout { display: flex; align-items: center; gap: 2px; left: 3px; top: 3px; font-size: 13.5px; line-height: 17px; padding: 0 6px 0 4px; border-radius: 9px; box-shadow: 0 1px 0 rgba(90, 58, 0, .45); }
html.ui-img-nectar #scene .carte:not(.pelle) .cout::before { content: ""; width: 12px; height: 12px; background: url(${DOSSIER}nectar.png) center / contain no-repeat; }
#scene .carte.pelle .cout { padding: 0 6px; box-shadow: none; }
#scene .carte.cher { background: #d6cdbb; box-shadow: 0 3px 0 #8d7d63, inset 0 0 0 3px #b9ae99; }
#scene .carte.cher img { opacity: .42; filter: grayscale(.9); }
#scene .carte.cher .cout { background: #f3b6a9; color: #97190f; }
#scene .carte[data-rc] .rc { background: rgba(30, 22, 8, .64); border-bottom: 2px solid rgba(255, 255, 255, .7); }
#scene .carte[data-rc]::after { content: attr(data-rc); position: absolute; right: 5px; bottom: 1px; z-index: 3; color: #fff; font-weight: 900; font-size: 18px; text-shadow: 0 2px 0 rgba(0,0,0,.7), 0 0 6px rgba(0,0,0,.8); pointer-events: none; }
#scene .carte.ui-prete { animation: uiPrete .5s ease-out; }
@keyframes uiPrete { 0% { filter: brightness(2.1); transform: scale(1.13); } 100% { filter: none; transform: none; } }

/* --- annonce de vague --- */
#uiVague { position: fixed; left: 50%; top: 36%; z-index: 8; pointer-events: none; width: min(420px, calc(var(--lw) * .54)); transform: translate(-50%, -50%); opacity: 0; visibility: hidden; text-align: center; }
#uiVague.montre { visibility: visible; animation: uiTombe 2.5s both; }
@keyframes uiTombe { 0% { opacity: 0; transform: translate(-50%, -240%) rotate(-5deg); } 9% { opacity: 1; transform: translate(-50%, -42%) rotate(2.5deg); } 14% { transform: translate(-50%, -55%) rotate(-1.5deg); }
  19%, 84% { opacity: 1; transform: translate(-50%, -50%) rotate(0); } 100% { opacity: 0; transform: translate(-50%, -230%) rotate(4deg); } }
#uiVague img { display: none; width: 100%; filter: drop-shadow(0 8px 10px rgba(0,0,0,.4)); }
#uiVague .txt { padding: 8px 28px 10px; border-radius: 18px; background: #8a5a2b; border: 4px solid #5a3410; box-shadow: 0 6px 0 #3f240a, 0 12px 20px rgba(0,0,0,.4); }
#uiVague b { display: block; font-size: clamp(24px, calc(var(--lw) * .05), 40px); line-height: 1.05; font-weight: 900; color: #fff7d6; text-shadow: 0 3px 0 #5a3410, 0 0 12px rgba(0,0,0,.35); white-space: nowrap; }
#uiVague span { display: block; font-size: clamp(13px, calc(var(--lw) * .02), 17px); font-weight: 800; color: #ffe08a; text-shadow: 0 2px 0 #5a3410; white-space: nowrap; }
#uiVague.ui-img img { display: block; }
#uiVague.ui-img .txt { position: absolute; left: 14%; right: 14%; top: 50%; transform: translateY(-50%); padding: 0; border: 0; background: none; box-shadow: none; }
#uiVague.danger b { color: #ffd9c9; text-shadow: 0 3px 0 #7a0e0e, 0 0 12px rgba(0,0,0,.35); }

/* --- écran de fin --- */
#scene #ecranFin.ui-fin { display: grid; grid-template-columns: minmax(0, 36%) minmax(0, 1fr); grid-auto-rows: min-content; align-content: center; justify-items: center; column-gap: 14px; row-gap: 6px; overflow: hidden; }
#scene #ecranFin.ui-fin.ui-sans-img { grid-template-columns: minmax(0, 1fr); }
#ecranFin.ui-fin > * { grid-column: 2; position: relative; }
#scene #ecranFin.ui-fin.ui-sans-img > * { grid-column: 1; }
#ecranFin.ui-gagne { background: radial-gradient(ellipse at 22% 50%, rgba(255, 214, 90, .5), rgba(30, 45, 18, .86) 62%); }
#ecranFin.ui-perdu { background: radial-gradient(ellipse at 22% 50%, rgba(120, 90, 150, .45), rgba(24, 28, 30, .9) 62%); }
#uiFinImg { grid-column: 1 !important; grid-row: 1 / span 8; align-self: center; max-width: 100%; max-height: calc(var(--lh) - 28px); object-fit: contain; filter: drop-shadow(0 8px 10px rgba(0,0,0,.4)); animation: uiFinPop .7s cubic-bezier(.2, 1.5, .4, 1) backwards, uiFlotte 4s ease-in-out .7s infinite; }
#ecranFin.ui-sans-img #uiFinImg { display: none; }
@keyframes uiFinPop { from { transform: scale(.3) rotate(-12deg); opacity: 0; } }
#ecranFin.ui-gagne::before { content: ""; position: absolute; left: 20%; top: 50%; width: 120vmax; height: 120vmax; margin: -60vmax 0 0 -60vmax; pointer-events: none;
  background: repeating-conic-gradient(rgba(255, 236, 150, .1) 0 10deg, transparent 10deg 20deg); animation: uiTourne 50s linear infinite; }
#scene #ecranFin.ui-fin h2 { font-size: clamp(22px, calc(var(--lw) * .036), 30px); animation: uiEntre .5s .1s backwards; }
#scene #ecranFin.ui-fin .stats { margin: 2px 0; gap: 7px; flex-wrap: nowrap; animation: uiEntre .5s .3s backwards; }
#scene #ecranFin.ui-fin .stats div { padding: 4px 10px; min-width: 66px; font-size: 12px; }
#scene #ecranFin.ui-fin .stats b { font-size: 21px; }
#uiFinVagues { display: flex; gap: 5px; align-items: center; animation: uiEntre .5s .2s backwards; }
#uiFinVagues i { width: 11px; height: 11px; border-radius: 50%; background: rgba(255,255,255,.22); }
#uiFinVagues i.fait { background: #9be06a; }
#uiFinVagues i.ici { background: #ff8a6a; box-shadow: 0 0 0 3px rgba(255, 138, 106, .3); }
#uiFin { display: flex; gap: 8px; align-items: stretch; justify-content: center; max-width: 100%; animation: uiEntre .5s .45s backwards; }
#uiFin > div { background: #fdf3e2; border-radius: 14px; padding: 5px 12px 5px 8px; display: flex; align-items: center; gap: 8px; text-align: left; box-shadow: 0 3px 0 #a07a45; min-width: 0; }
#uiFin small { display: block; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .5px; color: #8a6a3a; }
#uiFin b { display: block; font-size: 16px; line-height: 1.1; color: #3b2a14; }
#uiFin span { display: block; font-size: 12px; color: #6b4a2b; }
#uiFin .ui-top > img { height: 46px; flex: none; filter: drop-shadow(0 2px 1px rgba(0,0,0,.25)); }
#uiFin .ui-top { box-shadow: 0 3px 0 #a07a45, inset 0 0 0 3px #ffd54a; }
#uiFin .ic { display: flex; align-items: center; gap: 2px; margin-top: 1px; }
#uiFin .ic img { width: 26px; height: 26px; object-fit: contain; }
#uiFin .ic .ico { font-size: 19px; width: auto; }
#uiFin .ic em { font-style: normal; font-weight: 900; font-size: 13px; color: #6b4a2b; margin-left: 3px; }
#scene #ecranFin.ui-fin #btRejouer { font-size: 20px; padding: 10px 34px; margin-top: 4px; animation: uiEntre .5s .6s backwards, uiBat 1.5s ease-in-out 1.2s infinite; }
html.basse #uiFin .ui-top > img { height: 38px; } html.basse #scene #ecranFin.ui-fin .stats b { font-size: 18px; }

/* --- boutons du bas à droite (son, trouvailles) : même taille, empilés dans la marge --- */
#scene #btObjets { width: 40px; height: 40px; right: max(8px, var(--sa-r)); bottom: max(8px, var(--sa-b)); }
#scene #btObjets img { width: 31px; height: 31px; }
#scene #btSon { width: 40px; height: 40px; right: max(8px, var(--sa-r, 0px)); bottom: max(8px, var(--sa-b, 0px)); background: #fdf3e2; box-shadow: 0 3px 0 #a07a45; }
html.ui-objets #scene #btSon { bottom: calc(max(8px, var(--sa-b, 0px)) + 48px); }
html.ui-menu #scene #btSon { right: auto; left: max(8px, var(--sa-l, 0px)); bottom: max(8px, var(--sa-b, 0px)); }
#scene #panneauObjets { right: calc(max(8px, var(--sa-r)) + 48px); bottom: max(8px, var(--sa-b)); max-height: calc(var(--lh) - 60px); }
`;

  // ---------------------------------------------------------------- petits outils
  function vib(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* pas de vibreur */ } }
  function vue() { try { return V; } catch (e) { return null; } }            // V, S, mode… sont les variables de jeu.js
  function anime(el, images, duree) { try { if (el && el.animate) el.animate(images, { duration: duree, easing: "cubic-bezier(.3,1.6,.5,1)" }); } catch (e) { /* tant pis */ } }
  function visible(sel) { const e = q(sel); return !!e && !e.classList.contains("cache"); }
  function planteParId(id) {
    try {
      if (S) { const p = S.plantes.find(p => p.id === id); return p ? { k: p.k, l: p.l } : null; }
      const r = V.P.find(p => p[0] === id); return r ? { k: r[1], l: r[3] } : null;
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- mise en place (une fois)
  let elCoeurs = null, elVague = null, elFin = null, elFinImg = null, elFinVagues = null;
  function installer() {
    const st = document.createElement("style"); st.id = "uiStyle"; st.textContent = CSS; document.head.appendChild(st);
    const scene = q("#scene") || document.body;

    // titre : lucioles, logo
    const titre = q("#ecranTitre"), fond = q(".titreFond"), panneau = q("#ecranTitre .panneau");
    if (titre && fond) {
      const boite = document.createElement("div"); boite.id = "uiLucioles";
      for (let i = 0; i < 12; i++) {
        const l = document.createElement("i");
        l.style.left = (4 + Math.random() * 56) + "%";
        l.style.setProperty("--dx", Math.round(-40 + Math.random() * 80) + "px");
        l.style.animationDuration = (7 + Math.random() * 7).toFixed(1) + "s";
        l.style.animationDelay = (-Math.random() * 12).toFixed(1) + "s";
        const t = 4 + Math.random() * 5; l.style.width = l.style.height = t.toFixed(1) + "px";
        boite.appendChild(l);
      }
      fond.after(boite);
    }
    if (panneau) {
      const logo = document.createElement("img"); logo.id = "uiLogo"; logo.alt = document.title;
      logo.onload = () => panneau.classList.add("ui-logo");
      logo.onerror = () => logo.remove();
      panneau.insertBefore(logo, panneau.firstChild);
      logo.src = DOSSIER + "logo.png";
    }
    // familles : blasons
    document.querySelectorAll(".famille").forEach(b => {
      const im = document.createElement("img"); im.className = "ui-blason"; im.alt = "";
      im.onerror = () => im.remove();
      b.appendChild(im);
      im.src = DOSSIER + "blason-" + b.dataset.f + ".png";
    });
    // HUD : cœurs en images
    const coeurs = q("#coeurs");
    if (coeurs) { elCoeurs = document.createElement("div"); elCoeurs.id = "uiCoeurs"; elCoeurs.className = "pilule"; coeurs.after(elCoeurs); }
    // annonce de vague
    elVague = document.createElement("div"); elVague.id = "uiVague";
    elVague.innerHTML = `<img alt=""><div class="txt"><b></b><span></span></div>`;
    scene.appendChild(elVague);
    // fin : illustration, frise des vagues, résumé
    const fin = q("#ecranFin");
    if (fin) {
      elFinImg = document.createElement("img"); elFinImg.id = "uiFinImg"; elFinImg.alt = "";
      fin.insertBefore(elFinImg, fin.firstChild);
      elFinVagues = document.createElement("div"); elFinVagues.id = "uiFinVagues";
      const sous = q("#finSous"); if (sous) sous.after(elFinVagues); else fin.appendChild(elFinVagues);
      elFin = document.createElement("div"); elFin.id = "uiFin";
      const bt = q("#btRejouer"); if (bt) fin.insertBefore(elFin, bt); else fin.appendChild(elFin);
    }
    // images : chacune annonce qu'elle est là (html.ui-img-<nom>) ; sans elle, l'habillage d'origine reste
    IMAGES.forEach(n => {
      const im = new Image();
      im.onload = () => { pret[n] = true; html.classList.add("ui-img-" + n); if (n === "vague") { elVague.classList.add("ui-img"); elVague.firstChild.src = im.src; } if (n === "nectar") gouttesTitre(); };
      im.src = DOSSIER + n + ".png";
    });

    // appui qui s'enfonce + petite vibration, partout
    const CIBLES = "button, .carte, .option, .famille, .outil";
    let enfonce = null;
    const relacher = () => { if (enfonce) { enfonce.classList.remove("ui-appui"); enfonce = null; } };
    document.addEventListener("pointerdown", (e) => {
      const c = e.target && e.target.closest && e.target.closest(CIBLES);
      relacher();
      if (!c || c.disabled) return;
      enfonce = c; c.classList.add("ui-appui"); vib(8);
      if (c.classList.contains("carte") && c.classList.contains("cher")) manque();
    }, true);
    ["pointerup", "pointercancel", "blur"].forEach(n => addEventListener(n, () => setTimeout(relacher, 60), true));

    // fantôme : suivre le doigt (ou la souris) sur le terrain
    const cv = q("#terrain");
    if (cv) {
      cv.addEventListener("pointermove", (e) => {
        const cel = caseSous(e);
        if (doigt && doigt.id === e.pointerId) { doigt.c = cel ? cel.c : null; doigt.l = cel ? cel.l : null; }
        else if (e.pointerType === "mouse") survol = cel;
      });
      cv.addEventListener("pointerleave", () => { survol = null; });
      const fin = (e, poser) => {
        if (!doigt || doigt.id !== e.pointerId) return;
        const cel = caseSous(e) || (poser && doigt.c != null && e.clientX === 0 && e.clientY === 0 ? { c: doigt.c, l: doigt.l } : null);
        doigt = null;
        if (e.pointerType !== "mouse") survol = null;
        if (!poser || !cel) return;
        try {
          const k = carteChoisie;
          if (k && PLANTES[k] && V.n < coutDe(k)) manque();   // « monter » et « pelle » ne coûtent pas de nectar ici
          toucherCase(cel.c, cel.l);
        } catch (err) { console.error(err); }
      };
      cv.addEventListener("pointerup", (e) => fin(e, true));
      cv.addEventListener("pointercancel", (e) => fin(e, false));
    }
    requestAnimationFrame(tic);
  }

  function gouttesTitre() {
    const boite = q("#uiLucioles"); if (!boite || boite.querySelector("img")) return;
    for (let i = 0; i < 6; i++) {
      const g = document.createElement("img"); g.src = DOSSIER + "nectar.png"; g.alt = "";
      g.style.left = (6 + Math.random() * 50) + "%";
      g.style.width = Math.round(16 + Math.random() * 14) + "px";
      g.style.setProperty("--dx", Math.round(-30 + Math.random() * 60) + "px");
      g.style.animationDuration = (9 + Math.random() * 6).toFixed(1) + "s";
      g.style.animationDelay = (-Math.random() * 14).toFixed(1) + "s";
      boite.appendChild(g);
    }
  }

  // ---------------------------------------------------------------- HUD : nectar, cœurs, cartes
  let nPrec = null, coPrec = null, rcPrec = {}, manqueT = 0;
  function manque() {
    const p = q(".pilule.nectar"); if (!p) return;
    const t = performance.now(); if (t - manqueT < 300) return; manqueT = t;
    p.classList.remove("ui-manque"); void p.offsetWidth; p.classList.add("ui-manque");
    vib([12, 50, 12]);
  }
  function majNectar(v) {
    if (nPrec != null && v.n !== nPrec) {
      const d = v.n - nPrec, el = q("#nectar");
      if (d >= 5) anime(el, [{ transform: "scale(1)" }, { transform: "scale(1.45) translateY(-2px)", color: "#d98a00" }, { transform: "scale(1)" }], 320);
      else if (d <= -5) anime(el, [{ transform: "scale(1)" }, { transform: "scale(.72)", color: "#b3462e" }, { transform: "scale(1)" }], 260);
    }
    nPrec = v.n;
  }
  function majCoeurs(v) {
    if (!elCoeurs || !pret.coeur || v.co === coPrec) return;
    const avant = coPrec; coPrec = v.co;
    const n = Math.max(0, v.co), src = DOSSIER + "coeur.png";
    let h = "";
    if (n <= 5) for (let i = 0; i < n; i++) h += `<img src="${src}" alt="">`;
    else h = `<img src="${src}" alt=""><b>×${n}</b>`;
    if (avant != null && v.co < avant && n < 5) h += `<img class="ui-perdu" src="${src}" alt="">`;
    elCoeurs.innerHTML = h || `<b>0</b>`;
    elCoeurs.classList.toggle("ui-dernier", n === 1);
    if (avant != null && v.co < avant) {
      elCoeurs.classList.remove("ui-touche"); void elCoeurs.offsetWidth; elCoeurs.classList.add("ui-touche");
      setTimeout(() => { const p = elCoeurs.querySelector(".ui-perdu"); if (p) p.remove(); }, 660);
    } else if (avant != null && v.co > avant) anime(elCoeurs, [{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], 360);
  }
  function majCartesUi(v) {
    const jeu = v.ph === "prepa" || v.ph === "vague";
    document.querySelectorAll("#cartes .carte").forEach(b => {
      const k = b.dataset.k; if (!k || k === "pelle") return;
      const debloquee = (v.deb || []).includes(k);
      const rc = jeu && debloquee ? ((v.rc || {})[k] || 0) : 0;
      if (rc > 0) { const s = String(Math.ceil(rc)); if (b.dataset.rc !== s) b.dataset.rc = s; }
      else if (b.dataset.rc != null) delete b.dataset.rc;
      if (rcPrec[k] > 0 && rc <= 0 && jeu) { b.classList.remove("ui-prete"); void b.offsetWidth; b.classList.add("ui-prete"); setTimeout(() => b.classList.remove("ui-prete"), 520); }
      rcPrec[k] = rc;
    });
  }

  // ---------------------------------------------------------------- annonce de vague
  let vagueT = null;
  function annoncerVague(txt) {
    if (!elVague) return false;
    let gros = txt, petit = "", n = null;
    try { n = V.v; } catch (e) { /* pas encore de vue */ }
    const m = txt.match(/^(Vague\s+\d+)\s*:\s*(.+)$/);
    if (m) { gros = m[1]; petit = m[2]; }
    else if (/^Vague\s+\d+$/.test(txt)) petit = "sur " + NB_VAGUES;
    else if (n) petit = "Vague " + n + " sur " + NB_VAGUES;
    elVague.querySelector("b").textContent = gros;
    elVague.querySelector("span").textContent = petit;
    elVague.classList.toggle("danger", /derni|drapeau/i.test(txt));
    elVague.classList.remove("montre"); void elVague.offsetWidth; elVague.classList.add("montre");
    clearTimeout(vagueT); vagueT = setTimeout(() => elVague.classList.remove("montre"), 2600);
    vib([20, 40, 30]);
    return true;
  }

  // ---------------------------------------------------------------- résumé de la partie
  let tues = {}, poses = {}, dernLigne = {}, finFaite = false, phPrec = null;
  function oublierPartie() { tues = {}; poses = {}; dernLigne = {}; }
  function meilleurePlante() {
    let k = null, n = 0;
    for (const x in tues) if (tues[x] > n) { n = tues[x]; k = x; }
    if (k) return { k, n, txt: n + (n > 1 ? " monstres vaincus" : " monstre vaincu") };
    for (const x in poses) if (poses[x] > n) { n = poses[x]; k = x; }
    return k ? { k, n, txt: "posée " + n + " fois" } : null;
  }
  function remplirFin(v) {
    const fin = q("#ecranFin"); if (!fin || !elFin) return;
    const gagne = v.fin === "gagne", st = v.st || {};
    fin.classList.add("ui-fin"); fin.classList.toggle("ui-gagne", gagne); fin.classList.toggle("ui-perdu", !gagne);
    const nom = gagne ? "victoire" : "defaite";
    fin.classList.toggle("ui-sans-img", !pret[nom]);
    if (pret[nom]) { elFinImg.src = DOSSIER + nom + ".png"; elFinImg.style.animation = "none"; void elFinImg.offsetWidth; elFinImg.style.animation = ""; }
    // frise : jusqu'où on est allés
    const vg = gagne ? NB_VAGUES + 1 : (st.vague || v.v || 1);
    let f = "";
    for (let i = 1; i <= NB_VAGUES; i++) f += `<i class="${i < vg ? "fait" : i === vg ? "ici" : ""}"></i>`;
    elFinVagues.innerHTML = f;
    // meilleure plante + trouvailles
    let h = "";
    const top = meilleurePlante();
    if (top && PLANTES[top.k]) h += `<div class="ui-top"><img src="img/p-${top.k}.png" alt=""><div><small>Meilleure plante</small><b>${PLANTES[top.k].nom}</b><span>${top.txt}</span></div></div>`;
    const objets = Array.from(document.querySelectorAll("#panneauObjets .liste .objet"));
    if (objets.length) {
      const MAXI = 6;
      const ic = objets.slice(0, MAXI).map(o => o.firstElementChild ? o.firstElementChild.outerHTML : "").join("");
      h += `<div class="ui-trouv"><div><small>${objets.length} trouvaille${objets.length > 1 ? "s" : ""}</small><div class="ic">${ic}${objets.length > MAXI ? `<em>+${objets.length - MAXI}</em>` : ""}</div></div></div>`;
    }
    elFin.innerHTML = h;
    elFin.style.display = h ? "" : "none";
  }

  // ---------------------------------------------------------------- boucle d'interface (lit la vue, ne change rien au jeu)
  function tic() {
    requestAnimationFrame(tic);
    try {
      const menu = visible("#ecranTitre") || visible("#ecranFamille");
      html.classList.toggle("ui-menu", menu);
      html.classList.toggle("ui-objets", visible("#btObjets"));
      const pan = q("#ecranTitre .panneau"); if (pan) pan.classList.toggle("ui-attente", visible("#attente"));
      const v = vue(); if (!v || menu) return;
      html.classList.toggle("ui-solo", mode === "solo");
      if (v.ph === "prepa" && v.v === 1 && phPrec !== "prepa") oublierPartie();
      phPrec = v.ph;
      majNectar(v); majCoeurs(v); majCartesUi(v);
      if (v.ph === "fin") { if (!finFaite && q("#finTitre").textContent) { finFaite = true; remplirFin(v); } }
      else if (finFaite) { finFaite = false; }
    } catch (e) { /* l'habillage ne doit jamais gêner le jeu */ }
  }

  // ---------------------------------------------------------------- événements du jeu
  function ev(e) {
    try {
      switch (e.ty) {
        case "attaque": case "croque": { const p = planteParId(e.p); if (p) dernLigne[p.l] = p.k; break; }
        case "mort": { const k = dernLigne[e.l]; if (k) tues[k] = (tues[k] || 0) + 1; break; }
        case "pose": { const p = planteParId(e.p); if (p) poses[p.k] = (poses[p.k] || 0) + 1; if (e.j === moi) vib(14); break; }
        case "pelle": vib(10); break;
        case "bandeau":
          if (!e.rouge && !e.petit && /vague/i.test(e.txt || "") && annoncerVague(e.txt)) Promise.resolve().then(() => { const b = q("#bandeau"); if (b && b.textContent === e.txt) b.classList.remove("montre"); });   // jeu.js l'affiche juste après nous
          break;
      }
    } catch (err) { /* jamais bloquant */ }
  }

  // ---------------------------------------------------------------- fantôme de la plante sur la case visée
  let doigt = null, survol = null;
  function caseSous(e) {
    try {
      const p = versJeu(e.clientX, e.clientY);
      const c = Math.floor((p.x - GX) / CEL), l = Math.floor((p.y - GY) / CEL);
      return c < 0 || c >= COLS || l < 0 || l >= LIGNES ? null : { c, l };
    } catch (err) { return null; }
  }
  // appelé par jeu.js à l'appui sur une case : avec une carte en main, on retient l'appui (aperçu), la pose se fait au relâcher
  function toucher(e, c, l) {
    try {
      if (!carteChoisie || !e || e.pointerId == null) return false;
      doigt = { id: e.pointerId, c, l };
      try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* pas grave */ }
      return true;
    } catch (err) { return false; }
  }
  function arrondi(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function terrain(ctx, vueJeu, t) {
    try {
      const k = carteChoisie; if (!k) return;
      const cel = doigt || survol; if (!cel || cel.c == null) return;
      const c = cel.c, l = cel.l;
      const pris = vueJeu.P.some(p => p.c === c && p.l === l);
      const ok = (k === "pelle" || !PLANTES[k]) ? pris : (!pris && V.n >= coutDe(k) && !((V.rc || {})[k] > 0));
      ctx.save();
      // la ligne et la colonne visées : on voit où on pose même avec le doigt dessus
      ctx.fillStyle = "rgba(255,255,255,.08)";
      ctx.fillRect(px(0), py(l), CEL * COLS, CEL); ctx.fillRect(px(c), py(0), CEL, CEL * LIGNES);
      const b = 3 + Math.sin(t * 7) * 1.2;
      arrondi(ctx, px(c) + b, py(l) + b, CEL - 2 * b, CEL - 2 * b, CEL * 0.16);
      ctx.fillStyle = ok ? "rgba(160,255,120,.26)" : "rgba(255,80,70,.26)"; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = ok ? "#c4ff8a" : "#ff7466"; ctx.stroke();
      ctx.restore();
      if (PLANTES[k] && !pris) dessinerImage("p-" + k, px(c + 0.5), py(l) + CEL * 0.93, CEL * 0.95, { alpha: ok ? 0.62 : 0.3, couleur: PLANTES[k].couleur, nom: PLANTES[k].nom });
    } catch (err) { /* jamais bloquant */ }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", installer); else installer();
  return { ev, terrain, toucher };
})();
