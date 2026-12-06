// Jardin à deux — données du jeu (plantes, monstres, vagues, récompenses, anecdotes)
"use strict";

const COLS = 9, LIGNES = 5;

const MIROIR_PLANTES = { nepenthes: true };  // image fixe de secours : la dionée regarde déjà à droite, le népenthès doit être retourné

const PLANTES = {
  sarracenie: { nom: "Sarracénie", famille: "carni", cout: 100, recharge: 6, pv: 300, couleur: "#d9c22e",
    role: "Tire des gouttes d'acide sur sa ligne.",
    anecdote: "Ses tubes sont tapissés de poils tournés vers le bas : un insecte qui glisse dedans ne peut plus remonter." },
  drosera: { nom: "Droséra", famille: "carni", cout: 100, recharge: 10, pv: 300, couleur: "#e0563a",
    role: "Colle le monstre le plus proche : il ralentit et fond.",
    anecdote: "Darwin l'a étudiée des années et lui a consacré son livre « Insectivorous Plants » (1875). Son vieux nom, rossolis, veut dire « rosée du soleil »." },
  dionee: { nom: "Dionée", famille: "carni", cout: 150, recharge: 20, pv: 300, couleur: "#5fb33a",
    role: "Avale d'un coup le monstre devant elle, puis mâche longtemps.",
    anecdote: "Son piège ne se ferme que si deux de ses poils sont touchés en une vingtaine de secondes : une goutte de pluie ne la trompe pas." },
  nepenthes: { nom: "Népenthès", famille: "carni", cout: 175, recharge: 15, pv: 300, couleur: "#a8b83a",
    role: "Lance du suc en cloche qui éclabousse autour.",
    anecdote: "À Bornéo, une espèce sert de toilettes à de petits mammifères, les toupayes : elle se nourrit de leurs crottes." },
  tournesol: { nom: "Tournesol", famille: "fleur", cout: 50, recharge: 6, pv: 300, couleur: "#f2b51c",
    role: "Produit du nectar pour tout le monde.",
    anecdote: "Jeune, il suit le soleil d'est en ouest. Adulte, il s'arrête et reste tourné vers l'est." },
  chardon: { nom: "Chardon", famille: "fleur", cout: 75, recharge: 5, pv: 300, couleur: "#a35bd1",
    role: "Tire des épines sur sa ligne.",
    anecdote: "C'est l'emblème de l'Écosse : selon la légende, un envahisseur viking pieds nus a marché dessus et son cri a réveillé les défenseurs." },
  rose: { nom: "Rose", famille: "fleur", cout: 50, recharge: 18, pv: 1000, couleur: "#d8283a",
    role: "Très solide : bloque les monstres et griffe ceux qui la mangent.",
    anecdote: "La rose n'a pas d'épines mais des aiguillons : ils viennent de la peau de la tige et se détachent d'un coup de pouce." },
  souci: { nom: "Souci", famille: "fleur", cout: 75, recharge: 15, pv: 300, couleur: "#f08a1c",
    role: "Soigne les plantes autour de lui.",
    anecdote: "Ses pétales se mangent : on l'appelait le « safran du pauvre » et il servait à colorer le beurre et le fromage." },
  lavande: { nom: "Lavande", famille: "fleur", cout: 75, recharge: 12, pv: 300, couleur: "#8a6ad6",
    role: "Son parfum ralentit les monstres de sa ligne.",
    anecdote: "Les Romains en parfumaient leurs bains : son nom viendrait du latin « lavare », laver." },
};
const DEPART = { carni: ["sarracenie", "drosera"], fleur: ["tournesol", "chardon", "rose"] };
const A_DEBLOQUER = { carni: ["dionee", "nepenthes"], fleur: ["souci", "lavande"] };
const FAMILLES = {
  carni: { nom: "Carnivores", plantes: ["sarracenie", "drosera", "dionee", "nepenthes"] },
  fleur: { nom: "Fleurs", plantes: ["tournesol", "chardon", "rose", "souci", "lavande"] },
};

const COMBOS = [
  { id: "tir", nom: "Tir croisé", a: "sarracenie", b: "chardon", texte: "Sarracénie + Chardon côte à côte : les deux tirent deux fois plus vite." },
  { id: "machoire", nom: "Mâchoire épineuse", a: "dionee", b: "rose", texte: "Dionée + Rose côte à côte : la dionée mâche en 4 s et la rose griffe 3 fois plus fort." },
  { id: "sirop", nom: "Sirop collant", a: "drosera", b: "lavande", texte: "Droséra + Lavande côte à côte : la colle prend tous les monstres à portée et ralentit très fort." },
];

const MONSTRES = {
  pourrifruits: { nom: "Pourrifruit", pv: 160, vit: 0.30, deg: 50, img: "pourrifruits", taille: 1 },   // image d'origine déjà tournée à gauche
  nains:        { nom: "Nain de jardin", pv: 120, vit: 0.38, deg: 30, img: "nains", taille: 0.85 },   // image d'origine déjà tournée à gauche
  limacons:     { nom: "Limaçon", pv: 500, vit: 0.18, deg: 30, img: "limacons", taille: 1.05, miroir: true },
  tondeurs:     { nom: "Tondeur", pv: 260, vit: 0.60, deg: 120, img: "tondeurs", taille: 1.05, miroir: true },
  epouvantards: { nom: "Épouvantard", pv: 420, vit: 0.24, deg: 60, img: "epouvantards", taille: 1.1 },
  compostins:   { nom: "Compostin", pv: 220, vit: 0.28, deg: 40, img: "compostins", taille: 1 },
  champitoux:   { nom: "Champitoux", pv: 230, vit: 0.26, deg: 25, img: "champitoux", taille: 1, spores: true, miroir: true },      // éternue : endort une plante devant lui
  ronceurs:     { nom: "Ronceur", pv: 300, vit: 0.28, deg: 45, img: "ronceurs", taille: 1.05, racine: true },        // laisse des racines qui bloquent sa case
  tuyaux:       { nom: "Tuyau-serpent", pv: 190, vit: 0.34, deg: 16, img: "tuyaux", taille: 1.05, portee: 2.5, miroir: true },     // arrose les plantes de loin
  boss:         { nom: "Grand Limaçon", pv: 3500, vit: 0.09, deg: 300, img: "limacons", taille: 1.8, boss: true, miroir: true },
};

// Composition des vagues : liste de [type, poids] ; le nombre total = 5 + 3*v
const VAGUES = [
  null,
  { types: [["pourrifruits", 1]] },
  { types: [["pourrifruits", 3], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["nains", 1], ["compostins", 1]] },
  { types: [["pourrifruits", 2], ["limacons", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["tondeurs", 1], ["compostins", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["champitoux", 1], ["limacons", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["tondeurs", 1], ["ronceurs", 1], ["compostins", 1], ["champitoux", 1]] },
  { types: [["pourrifruits", 2], ["limacons", 1], ["epouvantards", 1], ["tuyaux", 1], ["ronceurs", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["champitoux", 1], ["tondeurs", 2], ["epouvantards", 1], ["tuyaux", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["limacons", 1], ["epouvantards", 1], ["tondeurs", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["champitoux", 1], ["tondeurs", 2], ["epouvantards", 1], ["ronceurs", 1], ["nains", 1]] },
  { types: [["pourrifruits", 2], ["limacons", 1], ["tondeurs", 1], ["ronceurs", 1], ["tuyaux", 1], ["champitoux", 1], ["nains", 1]], boss: true },
];
let NB_VAGUES = 12;   // 06/12 : nombre de vagues du jardin en cours (niveaux.js le change : 6 à 10 selon le jardin)
const NECTAR_MAX = 9999;   // 06/12 : plus de plafond à 1500 (on pouvait se retrouver bloqué)

// ---------------------------------------------------------------- la saison (logique dans vagues.js)
// Chaque partie tire son programme : pour chaque vague, un thème pris dans le « pool » de son créneau (jamais deux fois la même famille de thème).
// MENACE = ce que « pèse » un monstre dans le budget d'une vague (1 ≈ un monstre moyen).
const MENACE = { pourrifruits: 0.8, nains: 0.45, compostins: 0.9, limacons: 1.5, tondeurs: 1.4, epouvantards: 1.6, champitoux: 1.3, ronceurs: 1.3, tuyaux: 1.1 };
// types = [monstre, poids] ; lignes = "milieu" | "toutes" | "bords" ; etal = étalement des arrivées (plus petit = plus serré) ; bud = budget × ; fam = famille de thème
const VAGUES_THEMES = {
  eclaireurs: { nom: "Les éclaireurs", txt: "Quelques Pourrifruits, au milieu du jardin.", types: [["pourrifruits", 1]], lignes: "milieu" },
  maraudeurs: { nom: "Les maraudeurs", txt: "Des Pourrifruits et une bande de nains.", types: [["pourrifruits", 3], ["nains", 1]] },
  compost:    { nom: "Le compost se réveille", txt: "Les Compostins lâchent du nectar quand ils tombent.", types: [["pourrifruits", 2], ["compostins", 2], ["nains", 1]] },
  baveux:     { nom: "Premières limaces", txt: "Les Limaçons sont lents mais solides.", types: [["pourrifruits", 3], ["limacons", 1], ["nains", 1]] },
  ruee:       { nom: "La ruée", fam: "ruee", txt: "Ils foncent : il faut les arrêter vite.", types: [["tondeurs", 2], ["nains", 2], ["pourrifruits", 1]], etal: 0.7 },
  bords:      { nom: "Par les bords", fam: "bords", txt: "Ils passent tout en haut et tout en bas.", types: [["pourrifruits", 3], ["compostins", 1], ["limacons", 1], ["nains", 1]], lignes: "bords" },
  nuee:       { nom: "La nuée", fam: "nuee", txt: "Petits, mais vraiment très nombreux.", types: [["pourrifruits", 3], ["nains", 2]], etal: 0.8, bud: 1.15 },
  drapeau:    { nom: "Vague drapeau", txt: "Mi-saison : deux assauts d'affilée, puis le coffre du jardinier.", types: [["pourrifruits", 3], ["nains", 1], ["compostins", 1], ["limacons", 1], ["tondeurs", 1]] },
  spores:     { nom: "Nuage de spores", fam: "spores", txt: "Les Champitoux endorment la plante devant eux.", types: [["champitoux", 3], ["pourrifruits", 2], ["nains", 1]] },
  ronces:     { nom: "L'invasion des ronces", fam: "ronces", txt: "Un Ronceur battu laisse des racines sur sa case.", types: [["ronceurs", 3], ["pourrifruits", 2], ["compostins", 1]] },
  arroseurs:  { nom: "Les arroseurs", fam: "tuyaux", txt: "Les Tuyaux-serpents attaquent vos plantes de loin.", types: [["tuyaux", 3], ["pourrifruits", 2], ["nains", 1]] },
  costauds:   { nom: "Les costauds", fam: "costauds", txt: "Peu nombreux, très solides : il faut taper fort.", types: [["limacons", 2], ["epouvantards", 2], ["compostins", 1]], etal: 1.2 },
  ruee2:      { nom: "La grande ruée", fam: "ruee", txt: "Des Tondeurs partout : il faut les arrêter vite.", types: [["tondeurs", 3], ["nains", 2], ["pourrifruits", 1], ["tuyaux", 1]], etal: 0.7 },
  bords2:     { nom: "Par les bords", fam: "bords", txt: "Du lourd, tout en haut et tout en bas.", types: [["pourrifruits", 2], ["epouvantards", 1], ["limacons", 1], ["tondeurs", 1], ["nains", 1]], lignes: "bords" },
  assaut:     { nom: "Le grand assaut", txt: "Tous les monstres du jardin en même temps.", types: [["pourrifruits", 2], ["tondeurs", 1], ["limacons", 1], ["epouvantards", 1], ["champitoux", 1], ["ronceurs", 1], ["tuyaux", 1], ["nains", 1]] },
  bossGarde:  { nom: "Le Grand Limaçon", txt: "Le boss arrive avec sa garde de costauds.", types: [["limacons", 2], ["epouvantards", 2], ["pourrifruits", 2], ["ronceurs", 1], ["champitoux", 1]] },
  bossMeute:  { nom: "Le Grand Limaçon", txt: "Le boss arrive avec une meute rapide.", types: [["tondeurs", 2], ["nains", 2], ["pourrifruits", 2], ["tuyaux", 1], ["champitoux", 1]], etal: 0.85 },
  bossFoule:  { nom: "Le Grand Limaçon", txt: "Le boss arrive avec tout le jardin derrière lui.", types: [["pourrifruits", 2], ["limacons", 1], ["tondeurs", 1], ["ronceurs", 1], ["tuyaux", 1], ["champitoux", 1], ["nains", 1]] },
};
// Les 12 créneaux : calme, calme, montée, thème léger, DRAPEAU, nouveau monstre, thème dur, autre nouveau monstre, costauds, grand assaut, tout le jardin, boss en trois phases.
// plus = monstres ajoutés au thème (renfort de fin de saison) ; assauts = nombre de grosses vagues dans la vague.
const SAISON = [
  null,
  { pool: ["eclaireurs"], budget: 4 },
  { pool: ["maraudeurs"], budget: 5.5 },
  { pool: ["compost", "baveux"], budget: 7.5 },
  { pool: ["ruee", "bords", "nuee"], budget: 9 },
  { pool: ["drapeau"], budget: 13.5, assauts: 2, drapeau: true },
  { pool: ["spores", "ronces", "arroseurs"], budget: 19 },
  { pool: ["costauds", "ruee2", "bords2"], budget: 24 },
  { pool: ["spores", "ronces", "arroseurs"], budget: 29, plus: [["epouvantards", 1], ["tondeurs", 1]] },
  { pool: ["costauds", "ruee2", "bords2"], budget: 32, plus: [["epouvantards", 1]] },
  { pool: ["assaut"], budget: 35, assauts: 2 },
  { pool: ["spores", "ronces", "arroseurs", "nuee"], budget: 38, assauts: 2, plus: [["tondeurs", 1], ["limacons", 1]] },
  { pool: ["bossGarde", "bossMeute", "bossFoule"], budget: 26, boss: true },
];

const AMELIORATIONS = {
  crocs:   { nom: "Crocs aiguisés", texte: "Carnivores : +35 % de dégâts.", ico: "🦷" },
  soleil:  { nom: "Plein soleil", texte: "Tournesols : +50 % de nectar.", ico: "☀️" },
  seve:    { nom: "Sève vive", texte: "Recharge des cartes −30 %.", ico: "💧" },
  ronces:  { nom: "Ronces", texte: "Roses et chardons : dégâts ×2.", ico: "🌹" },
  rafale:  { nom: "Rafale", texte: "Toutes les plantes qui tirent : +30 % de cadence.", ico: "💨" },
  racines: { nom: "Racines profondes", texte: "Toutes les plantes : +40 % de vie.", ico: "🌱" },
};
const OUTILS = {
  arrosoir: { nom: "Arrosoir", texte: "Soigne tout le jardin. 1 fois par vague.", ico: "🚿", parVague: true },
  brouette: { nom: "Brouette", texte: "Repousse tous les monstres. 1 fois par vague.", ico: "🛒", parVague: true },
  essaim:   { nom: "Essaim d'abeilles", texte: "150 dégâts à tous les monstres. 1 fois par vague.", ico: "🐝", parVague: true },
  pluie:    { nom: "Pluie de nectar", texte: "+200 nectar tout de suite.", ico: "🌧️", immediat: true },
  coeur:    { nom: "Cœur de chêne", texte: "+2 cœurs pour la maison.", ico: "❤️", immediat: true },
};

const ANECDOTES_MONSTRES = [
  "Une limace peut ramper sur le fil d'une lame sans se couper, grâce à son mucus.",
  "Les nains de jardin sont nés en Allemagne au XIXe siècle.",
  "Un compost bien tenu peut chauffer à plus de 60 °C en son cœur.",
  "Un seul champignon peut lâcher des milliards de spores en une journée.",
  "Une ronce peut pousser de plusieurs centimètres par jour en été.",
];

// ---------------------------------------------------------------- rogue-lite (logique dans rogue.js)
// Raretés : poids de tirage (le légendaire monte un peu à chaque vague) et couleur affichée
const RARETES = {
  commun:     { nom: "Commun",     poids: 58, coul: "#8fa37a" },
  rare:       { nom: "Rare",       poids: 29, coul: "#3d8fe0" },
  epique:     { nom: "Épique",     poids: 11, coul: "#a352e0" },
  legendaire: { nom: "Légendaire", poids: 2,  coul: "#f2a51c" },
  pacte:      { nom: "Pacte",      poids: 0,  coul: "#d8283a" },
};
// Objets de jardin : r = rareté, max = nombre d'exemplaires cumulables, th = thèmes (3 du même thème = transformation)
const OBJETS = {
  engrais:      { nom: "Engrais qui pique", r: "commun", max: 9, th: ["piquant"], ico: "🌶️", texte: "Toutes les plantes : +20 % de dégâts. Se cumule." },
  cafe:         { nom: "Marc de café", r: "commun", max: 9, th: [], ico: "☕", texte: "Les plantes qui tirent : +15 % de cadence. Se cumule." },
  tirelire:     { nom: "Cochon-tirelire", r: "commun", max: 9, th: ["or"], ico: "🐷", texte: "+8 nectar par monstre battu. Se cumule." },
  tuteur:       { nom: "Tuteur en bambou", r: "commun", max: 9, th: [], ico: "🎋", texte: "Toutes les plantes : +30 % de vie. Se cumule." },
  soldes:       { nom: "Étiquette −20 %", r: "commun", max: 3, th: ["or"], ico: "🏷️", texte: "Toutes les plantes coûtent 20 % de moins. Se cumule 3 fois." },
  ricochet:     { nom: "Caillou ricocheur", r: "rare", max: 3, th: ["piquant"], ico: "🪨", texte: "Chaque tir rebondit sur le monstre de derrière (60 % des dégâts)." },
  miel:         { nom: "Pot de miel renversé", r: "rare", max: 3, th: ["bestiole"], ico: "🍯", texte: "Un monstre touché est ralenti de 25 % pendant 2 s." },
  epouvantail:  { nom: "Épouvantail gentil", r: "rare", max: 3, th: [], ico: "🎃", texte: "Les monstres arrivent avec 12 % de vie en moins." },
  petard:       { nom: "Pétard de jardin", r: "rare", max: 3, th: ["piquant"], ico: "🧨", texte: "Une plante mangée explose : 220 dégâts autour d'elle." },
  jumelle:      { nom: "Graine jumelle", r: "rare", max: 3, th: [], ico: "🌰", texte: "1 tir sur 4 part en double." },
  bave:         { nom: "Bave d'escargot recyclée", r: "rare", max: 3, th: ["bestiole"], ico: "🐌", texte: "Chaque coup empoisonne : 6 dégâts par seconde pendant 4 s. Se cumule." },
  loupe:        { nom: "Loupe du grand-père", r: "epique", max: 2, th: [], ico: "🔍", texte: "Chaque tournesol donne +15 % de dégâts aux plantes de sa ligne." },
  mycelium:     { nom: "Mycélium farceur", r: "epique", max: 2, th: ["bestiole"], ico: "🍄", texte: "Un monstre battu explose en spores : 45 dégâts à ses voisins." },
  basdelaine:   { nom: "Bas de laine", r: "rare", max: 1,   /* 06/12 : épique -> rare, le build or le trouvait trop rarement */ th: ["or"], ico: "🧦", texte: "+1 % de dégâts par tranche de 10 nectar gardés (jusqu'à +100 %)." },
  taupe:        { nom: "Taupe apprivoisée", r: "epique", max: 2, th: ["bestiole"], ico: "🔨", texte: "Toutes les 10 s, elle assomme le monstre le plus avancé (150 dégâts, 3 s)." },
  trefle:       { nom: "Trèfle à quatre feuilles", r: "epique", max: 3,   /* 06/12 : max 2 -> 3, payoff du build or */ th: ["or"], ico: "🍀", texte: "15 % de chances de coup critique : dégâts ×3." },
  dragon:       { nom: "Sève du dragon", r: "legendaire", max: 1, th: ["piquant"], ico: "🐉", texte: "Les tirs traversent TOUS les monstres de la ligne." },
  tondeuse:     { nom: "Tondeuse volée", r: "legendaire", max: 1, th: [], ico: "🚜", texte: "1 fois par vague : un monstre qui atteint la maison se fait tondre avec toute sa ligne." },
  arrosoirdor:  { nom: "Arrosoir en or", r: "legendaire", max: 1, th: ["or"], ico: "🏆", texte: "Chaque coup rapporte du nectar : 1 pour 12 dégâts." },
  pollinisateur:{ nom: "Pollinisateur fou", r: "legendaire", max: 1, th: ["bestiole"], ico: "🐝", texte: "1 fois sur 3, une plante posée se dédouble gratuitement sur une case voisine." },
  nainchance:   { nom: "Nain collectionneur", r: "legendaire", max: 1, th: ["or"], ico: "🗿", texte: "+7 % de dégâts pour CHAQUE objet possédé." },
};
// Pactes : un gros cadeau, un vrai prix
const PACTES = {
  verre:    { nom: "Graine de verre", ico: "🔮", texte: "Dégâts ×2.", prix: "À chaque fin de vague : 1 chance sur 4 qu'elle se brise et coûte 1 cœur." },
  compost:  { nom: "Pacte du compost", ico: "📜", texte: "Un objet LÉGENDAIRE au hasard.", prix: "La moitié de vos plantes déjà posées part au compost.", part: 0.5 },   // 06/12 : toutes -> la moitié, ce pacte ruinait le build pactes
  banquier: { nom: "Prêt du nain banquier", ico: "🎩", texte: "+500 nectar tout de suite.", prix: "La maison perd 1 cœur." },
  cloche:   { nom: "Cloche du dîner", ico: "🔔", texte: "+12 nectar par monstre battu.", prix: "Les monstres sont 30 % plus nombreux." },
  bonsai:   { nom: "Bonsaï nerveux", ico: "🌳", texte: "Les plantes tirent 70 % plus vite.", prix: "Elles ont deux fois moins de vie." },
};
// Transformations : 3 objets différents du même thème
const TRANSFOS = {
  or:       { id: "t-or", nom: "Jardin en or", ico: "👑", texte: "Tout le nectar gagné ×1,5 et dégâts ×1,4.", degats: 1.4 },   // 06/12 : + dégâts ×1,4, le nectar seul ne servait à rien (toujours au plafond)
  piquant:  { id: "t-herisson", nom: "Jardin hérisson", ico: "🦔", texte: "Tous les dégâts ×1,5." },
  bestiole: { id: "t-zoo", nom: "Petit zoo", ico: "🐾", texte: "Miel, bave, spores et taupe : effets doublés." },
};
const THEMES = { or: "Or", piquant: "Piquant", bestiole: "Bestioles" };
// Paliers d'une plante (I, II, III) : multiplicateur de son effet principal et de sa vie
// 06/12 : relevés (avant effet [1, 1.3, 1.7, 2.5], vie [1, 1.15, 1.3, 1.6]) : le build paliers gagnait 10 à 20 % des parties
const PALIERS = { effet: [1, 2.7, 4.4, 7], vie: [1, 2.1, 3.2, 4.5] };
// raretés des améliorations et outils d'origine (ils passent par le même tirage)
const RARETE_ORIGINE = { crocs: "rare", soleil: "commun", seve: "commun", ronces: "rare", rafale: "rare", racines: "commun",
  arrosoir: "rare", brouette: "rare", essaim: "rare", pluie: "commun", coeur: "rare" };
