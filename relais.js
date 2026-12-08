// Jardin à deux — relais public pour jouer à deux SANS le PC (adresse fixe GitHub Pages).
// Petit client MQTT 3.1.1 par WebSocket sécurisé, branché sur plusieurs relais publics gratuits en même temps :
// si l'un tombe ou est bloqué, les autres passent. Messages compressés et chiffrés (AES-GCM, clé tirée du code de salle),
// le sujet sur le relais est une empreinte du code : le code lui-même ne circule jamais en clair.
"use strict";
(function (G) {
  const RELAIS = [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
    // port 443 (celui des sites web) : passe même sur les réseaux qui bloquent les ports 8084/8884/8081
    // (4G de certains opérateurs, wifi d'école, de résidence ou d'hôtel)
    { url: "wss://public.cloud.shiftr.io", user: "public", pass: "public" },
  ];
  const TE = new TextEncoder(), TD = new TextDecoder();

  // ------------------------------------------------------------------ paquets MQTT
  function longueur(n) { const o = []; do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; o.push(b); } while (n > 0); return o; }
  function chaine(s) { const b = TE.encode(s); const o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
  function coller(parts) { let n = 0; parts.forEach(p => n += p.length); const o = new Uint8Array(n); let i = 0; parts.forEach(p => { o.set(p, i); i += p.length; }); return o; }
  function paquet(entete, corps) { return coller([Uint8Array.from([entete, ...longueur(corps.length)]), corps]); }

  // une connexion à un relais : se reconnecte toute seule, réabonne les sujets
  function Connexion(spec, surMsg, surChange) {
    const url = typeof spec === "string" ? spec : spec.url, user = spec.user || null, pass = spec.pass || "";
    const C = { url, ok: false, ws: null, sujets: new Set(), retenus: new Map(), ferme: false, essais: 0, dernier: 0, minuteur: 0, ping: 0, idPaquet: 1 };
    const id = "jd" + Math.random().toString(36).slice(2, 12);
    let tampon = new Uint8Array(0);
    function envoyerBrut(p) { try { if (C.ws && C.ws.readyState === 1) { C.ws.send(p); return true; } } catch (e) {} return false; }
    function abonner(s) {
      const pid = C.idPaquet++ & 0xffff || 1;
      envoyerBrut(paquet(0x82, coller([Uint8Array.from([pid >> 8, pid & 255]), chaine(s), Uint8Array.from([0])])));
    }
    function ouvrir() {
      if (C.ferme) return;
      clearTimeout(C.minuteur);
      let ws;
      try { ws = new WebSocket(url, "mqtt"); } catch (e) { return plusTard(); }
      C.ws = ws; ws.binaryType = "arraybuffer"; tampon = new Uint8Array(0);
      const garde = setTimeout(() => { if (!C.ok) { try { ws.close(); } catch (e) {} } }, 7000);
      ws.onopen = () => {
        const corps = user   // session propre, maintien 30 s (+ nom et mot de passe publics si le relais en demande)
          ? coller([chaine("MQTT"), Uint8Array.from([4, 0xC2, 0, 30]), chaine(id), chaine(user), chaine(pass)])
          : coller([chaine("MQTT"), Uint8Array.from([4, 0x02, 0, 30]), chaine(id)]);
        envoyerBrut(paquet(0x10, corps));
      };
      ws.onmessage = (ev) => { C.dernier = Date.now(); lire(new Uint8Array(ev.data)); };
      ws.onclose = ws.onerror = () => {
        clearTimeout(garde);
        if (C.ws !== ws) return;
        C.ws = null; clearInterval(C.ping);
        if (C.ok) { C.ok = false; surChange(); }
        plusTard();
      };
      function lire(b) {
        tampon = tampon.length ? coller([tampon, b]) : b;
        for (;;) {
          if (tampon.length < 2) return;
          let mult = 1, n = 0, i = 1, oct;
          do { if (i >= tampon.length) return; oct = tampon[i++]; n += (oct & 127) * mult; mult *= 128; } while (oct & 128);
          if (tampon.length < i + n) return;
          const type = tampon[0] >> 4, drap = tampon[0] & 15, corps = tampon.subarray(i, i + n);
          tampon = tampon.slice(i + n);
          if (type === 2) {                      // CONNACK
            clearTimeout(garde);
            if (corps[1] !== 0) { try { ws.close(); } catch (e) {} return; }
            C.ok = true; C.essais = 0;
            C.sujets.forEach(abonner);
            C.retenus.forEach((v, s) => publierSur(s, v, true));
            clearInterval(C.ping);
            C.ping = setInterval(() => envoyerBrut(Uint8Array.from([0xc0, 0])), 15000);
            surChange();
          } else if (type === 3) {               // PUBLISH
            const lt = (corps[0] << 8) | corps[1];
            const sujet = TD.decode(corps.subarray(2, 2 + lt));
            let j = 2 + lt;
            if (((drap >> 1) & 3) > 0) j += 2;
            surMsg(sujet, corps.slice(j), !!(drap & 1), C);
          }
        }
      }
    }
    function plusTard() {
      if (C.ferme) return;
      clearTimeout(C.minuteur);
      const d = Math.min(15000, 600 * Math.pow(1.7, C.essais++)) + Math.random() * 400;
      C.minuteur = setTimeout(ouvrir, d);
    }
    function publierSur(sujet, donnees, retenu) {
      return envoyerBrut(paquet(0x30 | (retenu ? 1 : 0), coller([chaine(sujet), donnees])));
    }
    C.abonner = (s) => { if (C.sujets.has(s)) return; C.sujets.add(s); if (C.ok) abonner(s); };
    C.publier = (s, d, retenu) => { if (retenu) C.retenus.set(s, d); return C.ok && publierSur(s, d, retenu); };
    C.charge = () => (C.ws ? C.ws.bufferedAmount : 0);
    C.relancer = () => {             // retour de veille : la socket peut être morte sans le dire
      if (C.ferme) return;
      if (!C.ws || !C.ok || Date.now() - C.dernier > 20000) { const w = C.ws; C.ws = null; C.ok = false; try { w && w.close(); } catch (e) {} C.essais = 0; ouvrir(); }
    };
    C.fermer = () => { C.ferme = true; clearTimeout(C.minuteur); clearInterval(C.ping); try { C.ws && C.ws.close(); } catch (e) {} C.ws = null; C.ok = false; };
    ouvrir();
    return C;
  }

  // ------------------------------------------------------------------ chiffrement et compression
  async function empreinte(txt) { return new Uint8Array(await crypto.subtle.digest("SHA-256", TE.encode(txt))); }
  const hexa = (b) => [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  const peutChiffrer = !!(G.crypto && crypto.subtle);
  const peutCompresser = typeof CompressionStream === "function" && typeof DecompressionStream === "function";
  async function flux(octets, T) { const s = new Blob([octets]).stream().pipeThrough(T); return new Uint8Array(await new Response(s).arrayBuffer()); }

  async function preparerSalon(code) {
    if (!peutChiffrer) throw new Error("Ce navigateur ne permet pas le jeu à deux (connexion non sécurisée).");
    const s = await empreinte("jardin-a-deux|sujet|" + code);
    const k = await empreinte("jardin-a-deux|cle|" + code);
    const cle = await crypto.subtle.importKey("raw", k.slice(0, 16), "AES-GCM", false, ["encrypt", "decrypt"]);
    return { sujet: "jardin-a-deux/" + hexa(s.slice(0, 16)), cle };
  }
  async function emballer(obj, cle) {
    let b = TE.encode(JSON.stringify(obj)), drap = 0;
    if (peutCompresser && b.length > 200) { b = await flux(b, new CompressionStream("deflate-raw")); drap |= 1; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cle, b));
    return coller([Uint8Array.from([1, drap]), iv, c]);
  }
  async function deballer(o, cle) {
    if (o.length < 15 || o[0] !== 1) return null;
    const drap = o[1], iv = o.subarray(2, 14);
    let b = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cle, o.subarray(14)));
    if (drap & 1) { if (!peutCompresser) return null; b = await flux(b, new DecompressionStream("deflate-raw")); }
    return JSON.parse(TD.decode(b));
  }

  // ------------------------------------------------------------------ le salon à deux par les relais
  // sujets : <s>/p/a et <s>/p/b = présence (retenue) ; <s>/v/a et <s>/v/b = messages envoyés par a ou b
  function Salon(code, role, moi, surMessages, surCnx, opts) {
    opts = opts || {};
    const S = { code, role, moi, autre: opts.autre || null, conns: [], prep: null, presenceA: null,
      presenceB: null, vus: new Map(), seq: Date.now(),   // seq : numéro de départ unique par page (le même téléphone revient avec la même identité)
      file: [], prevu: false, chaine: Promise.resolve(), recus: Promise.resolve(), ferme: false, cnx: false };
    const autreRole = role === "a" ? "b" : "a";
    function majCnx() { const ok = S.conns.some(c => c.ok); if (ok !== S.cnx) { S.cnx = ok; surCnx(ok); } }
    function recu(sujet, octets, retenu) {
      if (S.ferme || !S.prep) return;
      S.recus = S.recus.then(async () => {
        let m; try { m = await deballer(octets, S.prep.cle); } catch (e) { return; }
        if (!m || typeof m !== "object") return;
        const s = S.prep.sujet;
        if (sujet === s + "/p/a") { S.presenceA = m; return; }
        if (sujet === s + "/p/b") {
          S.presenceB = m;
          if (role === "a" && m.id) {
            if (!S.autre) S.voirB(m.id);
            else if (S.autre !== m.id) { S.autre = m.id; if (opts.surAutre) opts.surAutre(m.id); }   // l'invité a repris sa place depuis un autre onglet
          }
          return;
        }
        if (sujet !== s + "/v/" + autreRole || !m.f || !Array.isArray(m.m)) return;
        if (role === "a" && !S.voirB(m.f)) return;            // un troisième téléphone : ignoré
        if (role === "b" && S.autre && m.f !== S.autre) S.autre = m.f;   // l'hôte a rechargé sa page : nouvelle identité
        // dédoublonnage (le même paquet arrive par chaque relais)
        let v = S.vus.get(m.f); if (!v) { v = new Set(); S.vus.set(m.f, v); }
        if (v.has(m.s)) return;
        v.add(m.s); if (v.size > 600) { const k = [...v].slice(0, 300); k.forEach(x => v.delete(x)); }
        surMessages(m.m);
      }).catch(() => {});
    }
    S.voirB = (id) => {
      if (!id) return false;
      if (!S.autre) { S.autre = id; if (opts.surAutre) opts.surAutre(id); surMessages([{ t: "arrivee" }]); return true; }
      return S.autre === id;
    };
    S.demarrer = async () => {
      S.prep = await preparerSalon(code);
      const s = S.prep.sujet;
      S.conns = RELAIS.map(u => Connexion(u, recu, majCnx));
      S.conns.forEach(c => { c.abonner(s + "/v/" + autreRole); c.abonner(s + "/p/a"); c.abonner(s + "/p/b"); });
    };
    S.connecte = () => S.conns.some(c => c.ok);
    S.attendreConnexion = async (ms) => { const t0 = Date.now(); while (!S.connecte() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 100)); return S.connecte(); };
    S.presence = async () => {
      if (!S.prep) return;
      const o = await emballer({ id: moi, t: Date.now() }, S.prep.cle);
      S.conns.forEach(c => c.publier(S.prep.sujet + "/p/" + role, o, true));
    };
    S.envoyer = (m) => {
      S.file.push(m);
      if (S.prevu) return;
      S.prevu = true;
      setTimeout(vider, 0);
    };
    function vider() {
      S.prevu = false;
      if (S.ferme || !S.prep || !S.file.length) return;
      let lot = S.file.splice(0, 60);
      const dernierEtat = lot.filter(x => x.t === "etat").pop();     // un seul état (le dernier) par paquet
      lot = lot.filter(x => x.t !== "etat"); if (dernierEtat) lot.push(dernierEtat);
      const env = { f: moi, s: ++S.seq, m: lot };
      S.chaine = S.chaine.then(async () => {
        const o = await emballer(env, S.prep.cle);
        const sujet = S.prep.sujet + "/v/" + role;
        S.conns.forEach(c => {
          // relais engorgé (réseau lent) : on saute les paquets qui ne contiennent qu'un état, le suivant le remplace
          if (c.charge() > 96000 && lot.every(x => x.t === "etat")) return;
          c.publier(sujet, o, false);
        });
      }).catch(() => {});
      if (S.file.length) setTimeout(vider, 0);
    }
    S.relancer = () => S.conns.forEach(c => c.relancer());
    S.fermer = () => { S.ferme = true; S.conns.forEach(c => c.fermer()); };
    return S;
  }

  G.Relais = { RELAIS, Salon, preparerSalon, emballer, deballer, Connexion };
})(typeof window !== "undefined" ? window : globalThis);
