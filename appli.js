// Jardin à deux — l'appli installée (écran d'accueil iPhone / Android).
// - enregistre le service worker (page « hors-ligne » si le jardin ne répond plus) ;
// - ouvert dans Safari / Chrome sans être installé : écran « Ajoute le jardin à ton écran d'accueil » (une fois par visite) ;
// - retire « #salon=XXXX » de l'adresse une fois la partie rejointe (l'icône ajoutée ne garde pas un vieux code) ;
// - iPhone : petit indice discret si le son reste bloqué après le premier toucher.
"use strict";
(function () {
  const ua = navigator.userAgent || "";
  const IOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const ANDROID = /Android/i.test(ua);
  const INSTALLEE = (() => {
    try {
      if (navigator.standalone) return true;
      return ["fullscreen", "standalone", "minimal-ui"].some((m) => matchMedia("(display-mode: " + m + ")").matches);
    } catch (e) { return false; }
  })();
  document.documentElement.classList.toggle("appli", INSTALLEE);

  // ---------------------------------------------------------------- service worker
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    try {
      // nouvelle version du service worker qui prend la main : on recharge une fois (seulement hors partie) pour jouer les fichiers neufs
      // Mise à jour toute seule : on demande la dernière version au lancement, au retour au premier plan et toutes les 10 min.
      // Une partie en cours n'est jamais coupée : le rechargement attend le retour à la serre (la serre est gardée dans le téléphone).
      const avait = !!navigator.serviceWorker.controller;
      let recharge = false, aRecharger = false;
      const calme = () => {
        const j = window.__jardin, a = window.__accueil;
        if (j && j.mode) return false;                        // partie en cours
        if (a && a.inv) return false;                         // invitation à deux en cours
        const f = document.querySelector("#nvCarte:not(.cache), #jaPause"); if (f) return false;
        return true;
      };
      const rechargerSiCalme = () => { if (!aRecharger || recharge || !calme()) return; recharge = true; location.reload(); };
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!avait || recharge) return;
        aRecharger = true; rechargerSiCalme();
      });
      setInterval(rechargerSiCalme, 1500);
      let reg = null, derniere = 0;
      const verifier = () => {
        if (!reg || Date.now() - derniere < 60000 || navigator.onLine === false) return;
        derniere = Date.now();
        try { reg.update().catch(() => {}); } catch (e) {}
      };
      navigator.serviceWorker.register("sw.js").then((r) => { reg = r; verifier(); }).catch(() => {});
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { derniere = Math.min(derniere, Date.now() - 50000); verifier(); } });
      addEventListener("pageshow", verifier);
      addEventListener("online", verifier);
      setInterval(verifier, 10 * 60000);
      // images et sons gardés en fond pour le solo sans réseau (le service worker reprend là où il en était)
      navigator.serviceWorker.ready.then((r) => setTimeout(() => { try { r.active && r.active.postMessage("remplir"); } catch (e) {} }, 4000)).catch(() => {});
    } catch (e) {}
  }

  // ---------------------------------------------------------------- styles (téléphone : ni rebond, ni zoom, ni loupe)
  const css = document.createElement("style");
  css.textContent = `
html, body { overscroll-behavior: none; -webkit-text-size-adjust: 100%; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
input { -webkit-user-select: text; user-select: text; }
#installer { position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center;
  background: #2d4a1e url(img/titre.jpg) center / cover no-repeat; font-family: "Nunito", "Segoe UI", system-ui, -apple-system, sans-serif;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); box-sizing: border-box;
  -webkit-user-select: none; user-select: none; touch-action: manipulation; }
#installer .ja-carte { background: rgba(253, 243, 226, .97); color: #3b2a14; border-radius: 22px; padding: 14px 18px 12px; width: min(460px, 90vw);
  max-height: calc(100% - 16px); overflow: auto; box-sizing: border-box; box-shadow: 0 6px 0 #a07a45, 0 12px 34px rgba(0,0,0,.45); text-align: center; }
#installer .ja-tete { display: flex; align-items: center; gap: 12px; text-align: left; }
#installer .ja-tete img { width: 60px; height: 60px; border-radius: 14px; box-shadow: 0 2px 6px rgba(0,0,0,.3); flex: none; }
#installer h2 { margin: 0; font-size: 20px; line-height: 1.15; color: #3d6b1e; }
#installer .ja-sous { margin: 2px 0 0; font-size: 13.5px; color: #6b5537; }
#installer ol { margin: 10px 0 4px; padding: 0; list-style: none; counter-reset: e; text-align: left; }
#installer li { counter-increment: e; position: relative; padding: 5px 0 5px 36px; font-size: 15.5px; line-height: 1.3; }
#installer li::before { content: counter(e); position: absolute; left: 0; top: 3px; width: 26px; height: 26px; border-radius: 50%;
  background: #7cc456; color: #fff; font-weight: 900; font-size: 15px; display: flex; align-items: center; justify-content: center; }
#installer b { color: #2c5a12; }
#installer .ja-boutons { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 8px; }
#installer button { font: inherit; border: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
#installer .ja-ok { font-weight: 900; font-size: 17px; color: #fff; padding: 10px 20px; border-radius: 15px;
  background: linear-gradient(#7cc456, #4f9a2c); box-shadow: 0 4px 0 #2e6614; }
#installer .ja-ok:active { transform: translateY(3px); box-shadow: 0 1px 0 #2e6614; }
#installer .ja-ici { background: none; color: #6b4a2b; text-decoration: underline; font-size: 14px; padding: 6px; }
#installer .ja-fleche { position: fixed; left: 50%; bottom: calc(6px + env(safe-area-inset-bottom)); transform: translateX(-50%);
  background: rgba(253, 243, 226, .97); color: #3b2a14; font-weight: 800; font-size: 14px; padding: 6px 14px; border-radius: 999px;
  box-shadow: 0 3px 10px rgba(0,0,0,.35); animation: jardinFleche 1.4s ease-in-out infinite; white-space: nowrap; }
@keyframes jardinFleche { 50% { transform: translate(-50%, 5px); } }
#indiceSon { position: fixed; left: 50%; top: calc(8px + env(safe-area-inset-top)); transform: translateX(-50%); z-index: 99998;
  background: rgba(40, 30, 18, .82); color: #fdf3e2; font: 700 13px "Nunito", system-ui, -apple-system, sans-serif; padding: 6px 12px;
  border-radius: 999px; pointer-events: none; opacity: 0; transition: opacity .4s; white-space: nowrap; }
#indiceSon.vu { opacity: 1; }
`;
  document.head.appendChild(css);

  // ---------------------------------------------------------------- écran « installe l'appli »
  let invite = null;   // Android : l'invitation d'installation de Chrome
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invite = e; majBoutonAndroid(); });
  addEventListener("appinstalled", () => { fermer(); });

  let ecran = null;
  function fermer() {
    if (!ecran) return;
    ecran.remove(); ecran = null;
    try { sessionStorage.setItem("jardin-ici", "1"); } catch (e) {}
  }
  function majBoutonAndroid() {
    if (!ecran) return;
    const b = ecran.querySelector(".ja-ok"), ol = ecran.querySelector("ol");
    if (invite && b) { b.classList.remove("cache"); b.style.display = ""; if (ol) ol.style.display = "none"; }
  }
  function montrer() {
    if (INSTALLEE || !(IOS || ANDROID)) return;
    try { if (sessionStorage.getItem("jardin-ici") === "1") return; } catch (e) {}
    ecran = document.createElement("div");
    ecran.id = "installer";
    const chromeIOS = IOS && /CriOS|FxiOS|EdgiOS/.test(ua);
    let etapes, fleche = "";
    if (IOS) {
      etapes = chromeIOS
        ? `<li>Touche le bouton <b>Partager</b> (en haut, à côté de l'adresse).</li>
           <li>Choisis <b>« Sur l'écran d'accueil »</b>.</li>
           <li>Touche <b>Ajouter</b>, puis ouvre le jardin depuis sa nouvelle icône.</li>`
        : `<li>Touche le bouton <b>Partager</b> en bas (le carré avec une flèche vers le haut ; sur iOS 26 : d'abord <b>⋯</b>).</li>
           <li>Descends et choisis <b>« Sur l'écran d'accueil »</b>.</li>
           <li>Touche <b>Ajouter</b>, puis ouvre le jardin depuis sa nouvelle icône.</li>`;
      if (!chromeIOS) fleche = `<div class="ja-fleche">Le bouton Partager est en bas ↓</div>`;
    } else {
      etapes = `<li>Touche le menu <b>⋮</b> en haut à droite de Chrome.</li>
                <li>Choisis <b>« Installer l'application »</b> (ou « Ajouter à l'écran d'accueil »).</li>
                <li>Confirme, puis ouvre le jardin depuis sa nouvelle icône.</li>`;
    }
    ecran.innerHTML = `
<div class="ja-carte">
  <div class="ja-tete"><img src="appli/icone-192.png" alt="">
    <div><h2>Ajoute le jardin à ton écran d'accueil</h2>
    <p class="ja-sous">Il s'ouvrira en plein écran, comme une vraie appli, sans barre ${IOS ? "de Safari" : "du navigateur"}.</p></div></div>
  <ol>${etapes}</ol>
  <div class="ja-boutons">
    ${ANDROID ? `<button class="ja-ok" style="display:none">Installer l'appli</button>` : ""}
    <button class="ja-ici">Jouer ici pour cette fois</button>
  </div>
</div>${fleche}`;
    document.body.appendChild(ecran);
    ecran.querySelector(".ja-ici").onclick = (e) => { e.stopPropagation(); fermer(); };
    const ok = ecran.querySelector(".ja-ok");
    if (ok) ok.onclick = async (e) => {
      e.stopPropagation();
      if (!invite) return;
      try { invite.prompt(); const r = await invite.userChoice; if (r && r.outcome === "accepted") fermer(); } catch (err) {}
      invite = null; ok.style.display = "none";
      const ol = ecran && ecran.querySelector("ol"); if (ol) ol.style.display = "";
    };
    majBoutonAndroid();
  }
  if (document.body) montrer(); else addEventListener("DOMContentLoaded", montrer);

  // ---------------------------------------------------------------- adresse propre (pas de vieux code de salon dans l'icône)
  if (/salon=/.test(location.hash)) {
    // le jeu lit le code au démarrage (après le chargement des images) et le recopie dans la case « CODE » : on attend ça
    const net = () => {
      const j = window.__jardin, c = document.getElementById("code");
      if ((j && j.mode) || (c && c.value)) {
        try { history.replaceState(null, "", location.pathname + (INSTALLEE ? "?appli=1" : "")); } catch (e) {}
        return;
      }
      setTimeout(net, 400);
    };
    setTimeout(net, 400);
  }

  // ---------------------------------------------------------------- iPhone : son toujours bloqué ? indice discret, une seule fois
  if (IOS) {
    let fait = false;
    const verifier = () => {
      if (fait) return; fait = true;
      setTimeout(() => {
        const s = window.Sons && window.Sons.etat && window.Sons.etat();
        if (!s || s.coupe || s.contexte === "running" || document.hidden) return;
        const d = document.createElement("div");
        d.id = "indiceSon"; d.textContent = "Pas de son ? Vérifie le bouton silencieux et le volume.";
        document.body.appendChild(d);
        requestAnimationFrame(() => d.classList.add("vu"));
        setTimeout(() => { d.classList.remove("vu"); setTimeout(() => d.remove(), 500); }, 4500);
      }, 2500);
    };
    addEventListener("touchend", verifier, { once: true, capture: true });
  }

  window.__appli = { IOS, ANDROID, INSTALLEE, montrer, fermer };
})();
