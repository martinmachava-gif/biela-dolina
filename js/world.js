'use strict';
/* Biela dolina: konštanty, generovanie terénu, stav hry a ukladanie. */

const W = 44, H = 30, N = W * H;
const BASE = { x: 22, y: 27 };            // stred dediny (dlaždica)
const BASE_PT = { x: 22.5, y: 25.7 };     // miesto, kde sa hostia zhromažďujú
const SEASON_DAYS = 105;                  // 1. dec. až 15. mar.
const SUMMER_DAYS = 14;                   // letná prevádzka medzi sezónami, 1. až 14. júl
const NIGHT_CLOSE = 1200, NIGHT_END = 1260;                // večerné lyžovanie: lanovky do 20:00, deň sa končí o 21:00
const DAY_START = 480, LIFT_CLOSE = 960, DAY_END = 1035;   // minúty od polnoci
const EPS = 0.006;                        // o koľko smie zjazdovka stúpať
const MIN_SNOW = 15;                      // cm snehu, pri ktorých sa dá lyžovať
const INF = 9999;
const TILE_M = 125;                       // dĺžka dlaždice v metroch
const SAVE_KEY = 'biela-dolina-save-v1';
/* Ekonomika na jednom mieste, aby sa dala ladiť. */
const ECON = {
  admin: 200,          // správa strediska, € denne
  pisteUpkeep: 10,     // úprava a hliadka, € denne za diel zjazdovky
  goodsShare: 0.5,     // suroviny: podiel z tržby za občerstvenie
  rentalFee: 12,       // € za požičanie výstroja
  rentalCap: 70,       // koľko ľudí denne obslúži jedna požičovňa
  hotelBeds: 45,
  hungerMinutes: 300,  // za koľko minút hosť vyhladne
  hotelRate: 55,       // € za hosťa a noc
  parkBase: 70,        // miest pri dedine
  parkAdd: 50,         // miest na jedno parkovisko
  lightNight: 15,      // € za večer prevádzky jedného stožiara
  nightLift: 0.25,     // príplatok k dennej prevádzke lanovky, ktorá jazdí aj večer
  nightTicket: 0.7,    // večerný lístok ako podiel ceny denného skipasu
  nightVis: 0.45,      // večerní hostia ako podiel denných pri dobre osvetlenom stredisku
  cannonNight: 35,     // € za noc prevádzky dela
  loanRate: 0.002,     // úrok denne
  loanBase: 30000,     // toľko banka požičia vždy
  loanShare: 0.4,      // plus podiel z hodnoty lanoviek a budov
  loanCap: 300000,
  overdraftRate: 0.003,
  summerDays: 4,       // letná údržba = toľkoto dní stálych nákladov
  debtLimit: 30000,    // pod týmto mínusom banka stráca trpezlivosť
  debtGrace: 5,        // a po toľkýchto dňoch stredisko zavrie
  marketingBoost: 0.25,
  marketingDays: 7,
  schoolFee: 20,       // € za lekciu v lyžiarskej škole
  schoolCap: 40,       // žiakov denne na jednu školu
  schoolShare: 0.6,    // aká časť začiatočníkov si lekciu kúpi
  /* Údržba lanoviek: násobok prevádzky, násobok rizika poruchy a dĺžky opravy. */
  maint: [
    { n: 'Úsporná', cost: 0.75, risk: 3, fix: 1.5, d: 'Prevádzka lanoviek je o štvrtinu lacnejšia, poruchy sú trikrát častejšie a opravy trvajú dlhšie.' },
    { n: 'Bežná', cost: 1, risk: 1, fix: 1, d: 'Bežná prevádzka. Každá lanovka sa pokazí zhruba raz za tri týždne.' },
    { n: 'Dôkladná', cost: 1.2, risk: 0.25, fix: 0.6, d: 'Prevádzka je o pätinu drahšia, poruchy sú zriedkavé a opravy rýchle.' }
  ]
};
const BASE_REACH = 8, NODE_REACH = 4.5;   // ako ďaleko hostia dôjdu pešo od dediny a od stanice

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const idx = (x, y) => y * W + x;
const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const fmt = n => Math.round(n).toLocaleString('sk-SK') + ' €';

const LIFT_TYPES = {
  vlek: {
    name: 'Vlek', base: 4000, perTile: 600, maxLen: 9, speed: 0.36, group: 1, interval: 0.45,
    upkeep: 130, comfort: -0.3, score: 2, risk: 0.06, repair: 500, color: '#f4c430',
    desc: 'Lacný a krátky. Odvezie asi 130 ľudí za hodinu, hostia ho veľmi neľúbia.'
  },
  sedacka: {
    name: 'Sedačka', base: 26000, perTile: 2200, maxLen: 17, speed: 0.6, group: 4, interval: 0.8,
    upkeep: 900, comfort: 0.2, score: 5, risk: 0.05, repair: 1500, color: '#f0702c',
    desc: 'Hodí sa na stredne dlhé svahy. Odvezie 300 ľudí za hodinu.'
  },
  kabinka: {
    name: 'Kabínka', base: 80000, perTile: 5000, maxLen: 30, speed: 0.95, group: 8, interval: 0.75,
    upkeep: 6500, comfort: 0.8, score: 8, risk: 0.04, repair: 4000, color: '#14a9ba',
    desc: 'Rýchla a pohodlná, dosiahne až na vrchol. Odvezie 640 ľudí za hodinu.'
  }
};
/* Modernizácia lanoviek. c = cena, t = príplatok za dielik dĺžky, days = koľko dní lanovka stojí (0 = stačí noc),
   need = čo musí byť hotové skôr. V `m` sa speed, interval, upkeep a risk násobia, comfort a score pripočítajú. */
const LIFT_UPS = {
  vlek: {
    menic: { n: 'Frekvenčný menič', c: 2500, t: 0, days: 0, m: { speed: 1.15, interval: 0.87, risk: 0.7 }, d: 'Pohon sa rozbieha plynulo a lano ide rýchlejšie. Menej trhania znamená aj menej porúch.' },
    kotvy: { n: 'Dvojmiestne kotvy', c: 4500, t: 250, days: 1, m: { group: 2, interval: 1.2, comfort: 0.1, score: 0.5, upkeep: 1.25 }, d: 'Tanieriky nahradia kotvy pre dvoch vedľa seba.' }
  },
  sedacka: {
    pas: { n: 'Rozbehový pás', c: 9000, t: 0, days: 0, m: { speed: 1.08, interval: 0.86, comfort: 0.1, upkeep: 1.05 }, d: 'Pás v nástupisku lyžiara rozbehne, takže lano môže ísť rýchlejšie a pri nástupe sa menej padá.' },
    odpoj: { n: 'Odpojiteľné uchytenie', c: 20000, t: 1100, days: 4, m: { speed: 1.7, interval: 0.85, comfort: 0.25, score: 1.5, upkeep: 1.5 }, d: 'Nové stanice aj sedačky. V stanici sa sedačka odpojí a spomalí, na trati ide takmer dvakrát rýchlejšie.' },
    kryt: { n: 'Ochranné kryty', c: 13000, t: 0, days: 0, need: 'odpoj', m: { comfort: 0.2, score: 0.5, upkeep: 1.05, cover: 1 }, d: 'Priehľadný kryt chráni pred vetrom a snehom. Hostia ho ocenia najmä v zlom počasí.' },
    sed: { n: 'Vyhrievané sedadlá', c: 9000, t: 0, days: 0, need: 'kryt', m: { comfort: 0.2, score: 0.5, upkeep: 1.06 }, d: 'Sedadlá sa nahrievajú pri prejazde stanicou.' }
  },
  kabinka: {
    kabiny: { n: 'Ďalšie kabíny', c: 30000, t: 0, days: 1, m: { interval: 0.8, upkeep: 1.03 }, d: 'Kabíny pôjdu hustejšie za sebou a rad sa bude hýbať rýchlejšie. Oplatí sa, až keď sa pri lanovke dlho čaká.' },
    pohon: { n: 'Priamy pohon', c: 45000, t: 0, days: 2, m: { upkeep: 0.9, risk: 0.6 }, d: 'Pomalobežný motor poháňa lanový kotúč bez prevodovky. Spotrebuje menej energie a nemá sa v ňom čo pokaziť.' },
    sed: { n: 'Vyhrievané sedadlá a wifi', c: 18000, t: 0, days: 0, m: { comfort: 0.25, score: 0.5, upkeep: 1.02 }, d: 'Pohodlie na dlhej ceste na vrchol.' }
  }
};

const BUILDINGS = {
  bufet: {
    name: 'Bufet', cost: 6000, upkeep: 150, cap: 12, eatTime: 15, price: 7, sat: 2, energy: 0.15, full: 0.15,
    desc: 'Rýchle občerstvenie pre 12 ľudí naraz. Postav ho blízko stanice lanovky, ďaleko zaň hostia nepôjdu.'
  },
  koliba: {
    name: 'Koliba', cost: 24000, upkeep: 450, cap: 30, eatTime: 25, price: 16, sat: 5, energy: 0.25, full: 0.4,
    desc: 'Reštaurácia pre 30 ľudí. Hostia tu minú viac a odchádzajú spokojnejší.'
  },
  pozicovna: {
    name: 'Požičovňa', cost: 10000, upkeep: 150, near: 7,
    desc: 'Tretina hostí si potrebuje požičať výstroj. Bez požičovne časť z nich nepríde. Musí stáť pri dedine.'
  },
  parkovisko: {
    name: 'Parkovisko', cost: 15000, upkeep: 80, near: 9,
    desc: 'Pridá miesto pre ďalších ' + ECON.parkAdd + ' denných hostí. Musí stáť pri dedine.'
  },
  hotel: {
    name: 'Hotel', cost: 110000, upkeep: 1500, near: 9,
    desc: ECON.hotelBeds + ' lôžok. Ubytovaní hostia platia za noc (bežne ' + ECON.hotelRate + ' €) a prídu lyžovať aj za horšieho počasia. Musí stáť pri dedine.'
  },
  delo: {
    name: 'Snežné delo', cost: 3500, upkeep: 0, radius: 2.6,
    desc: 'Vetva zasnežovania s vrtuľovými delami. Sneží v noci od −2 °C, čím väčší mráz, tým viac snehu. Každá noc prevádzky stojí ' + ECON.cannonNight + ' €.'
  },
  svetlo: {
    name: 'Osvetlenie', cost: 3000, upkeep: 0, radius: 3.2,
    desc: 'Rad stožiarov s reflektormi osvetlí zjazdovky vo svojom okolí. Keď je osvetlená celá trasa od lanovky až dolu, lyžuje sa aj večer do 20:00. Každý večer prevádzky stojí ' + ECON.lightNight + ' €.'
  },
  zabrana: {
    name: 'Lavínové zábrany', cost: 6000, upkeep: 0, radius: 2.3, steep: 30,
    desc: 'Oceľové mosty zakotvené nad zjazdovkou zadržia sneh skôr, než sa odtrhne. V dosahu takmer odstránia riziko lavíny. Patria na strmý svah.'
  },
  snowpark: {
    name: 'Snowpark', cost: 9000, upkeep: 0,
    desc: 'Skoky, boxy a zábradlia priamo na modrej alebo červenej zjazdovke. Priláka snoubordistov a mladých lyžiarov, ktorí viac jedia. Klikni na horný diel, zaberie štyri diely smerom dolu a dá sa rozšíriť. Potrebuje aspoň 30 cm snehu a pravidelnú úpravu.'
  },
  ratrak: {
    name: 'Ratraky', cost: 16000, upkeep: 350,
    desc: 'Garáž so snežným pásovým vozidlom. Upraví každú noc ďalších 50 dielov zjazdoviek. Upravený svah hostí viac baví.'
  },
  bikepark: {
    name: 'Bikepark', cost: 34000, upkeep: 280, near: 9, su: 1,
    desc: 'V lete priláka cyklistov, ktorí sa vyvezú lanovkou a jazdia dolu po zjazdovkách. Časť z nich si bicykel požičia. Čím viac dlhých a rôznych zjazdoviek, tým lepšie. Musí stáť pri dedine.'
  },
  vyhliadka: {
    name: 'Vyhliadka', cost: 26000, upkeep: 90, su: 1, slots: 45, funTime: 22, price: 5, sat: 7, tire: 0.04,
    desc: 'Drevená veža s výhľadom na celé údolie. Láka turistov aj rodiny, vstup stojí 5 €. Postav ju do 750 m od hornej stanice sedačky alebo kabínky, ďalej hostia nezájdu.'
  },
  lanpark: {
    name: 'Lanové centrum', cost: 24000, upkeep: 260, near: 9, su: 1, slots: 24, funTime: 65, price: 14, sat: 9, tire: 0.2,
    desc: 'Lávky, siete a kladky pre deti aj dospelých. V lete priláka rodiny, vstup stojí 14 €. Naraz sa zmestí 24 ľudí. Musí stáť pri dedine.'
  },
  skola: {
    name: 'Lyžiarska škola', cost: 18000, upkeep: 300, near: 9,
    desc: 'Väčšina začiatočníkov si kúpi lekciu (bežne za ' + ECON.schoolFee + ' €) a odchádza spokojnejšia. Škola zvládne ' + ECON.schoolCap + ' žiakov denne a priláka viac rodín. Musí stáť pri dedine.'
  }
};

const WEATHER = {
  sun: { n: 'Slnečno', vis: 1.2 },
  cloud: { n: 'Zamračené', vis: 1 },
  snow: { n: 'Sneží', vis: 0.85 },
  blizzard: { n: 'Fujavica', vis: 0.45 },
  fog: { n: 'Hmla', vis: 0.65 },
  rain: { n: 'Dážď', vis: 0.4 }
};

/* ---------- Šum a terén ---------- */

let seed = 7;
const elev = new Float32Array(N);     // 0 (údolie) až 1 (vrchol)
const terr = new Uint8Array(N);       // 0 lúka, 1 les, 2 skaly
const diff = new Uint8Array(N);       // 0 modrá, 1 červená, 2 čierna
const slopeP = new Float32Array(N);   // pozdĺžny sklon dielu v percentách
const ELEV_M = 1250;                  // prevýšenie mapy v metroch
const tileObj = new Array(N).fill(null);

function hash2(ix, iy, sd) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(sd, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, sd) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, sd), b = hash2(ix + 1, iy, sd), c = hash2(ix, iy + 1, sd), d = hash2(ix + 1, iy + 1, sd);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y, sd) {
  return 0.6 * vnoise(x, y, sd) + 0.3 * vnoise(x * 2.1, y * 2.1, sd + 7) + 0.1 * vnoise(x * 4.3, y * 4.3, sd + 13);
}

/* Výška v ľubovoľnom bode mapy (súradnice v dlaždiciach). Hore je vrchol, dole údolie. */
let mtn = 'dolina';                             // hora, na ktorej sa hrá (kľúč v MOUNTAINS)
const smooth = v => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
function elevAt(x, y) {
  const t = clamp((H - 3.2 - y) / (H - 3.2), 0, 1);
  if (t <= 0) return 0;
  const cx = (x - W * 0.5) / (W * 0.5);
  if (mtn !== 'dolina') return Math.max(0, MOUNTAINS[mtn].shape(x, y, t, clamp(cx, -1.2, 1.2)));
  const ridge = 0.72 + 0.28 * fbm(x * 0.085, y * 0.085, seed);
  const side = 1 - 0.26 * cx * cx;
  const bumps = (fbm(x * 0.13 + 9, y * 0.13, seed + 31) - 0.5) * 0.075 * Math.min(1, t * 4);
  return Math.max(0, Math.pow(t, 1.45) * ridge * side + bumps);
}

/* Hory, z ktorých si hráč vyberá. shape = výška pre t (0 dole, 1 hore) a cx (-1 až 1 zľava doprava), base = nadmorská výška
   dediny, temp a snow = o koľko stupňov je inak a aká časť snehu napadne, dig a care = koľkokrát drahšia je stavba
   na svahu a úprava zjazdoviek, who = hranice podielu začiatočníkov a pokročilých, wood a rock = od akej hodnoty šumu a výšky rastie les a začínajú skaly. */
const MOUNTAINS = {
  dolina: {
    n: 'Biela dolina', hard: 1, base: 820, temp: 0, snow: 1, start: 52,
    d: 'Vyvážená hora s každým druhom svahu. Najlepšia na prvú hru.'
  },
  luky: {
    n: 'Široké lúky', hard: 2, peak: 0.7, base: 640, temp: 1.6, snow: 0.78, start: 54, dig: 0.85, care: 0.85, who: [0.5, 0.9], wood: 0.56, rock: 0.9, crag: 0.74,
    d: 'Mierne svahy s malým lesom. Zjazdovky sú lacné a začiatočníci spokojní, leží však nízko, snehu padne menej a v decembri aj v marci sa rýchlo topí.',
    tip: 'dole pri dedine býva snehu najmenej a bez neho hostia neprídu. Sleduj predpoveď a k dolnej časti zjazdovky postav snežné delo. Mierne svahy pritiahnu začiatočníkov, oplatí sa im požičovňa a škola.',
    shape(x, y, t, cx) {
      const roll = (fbm(x * 0.1 + 9, y * 0.1, seed + 31) - 0.5) * 0.11 * Math.min(1, t * 3);
      const ex = 10 + 24 * hash2(3, 5, seed + 17), edge = 1 - smooth((Math.abs(x - ex) - 4) / 4);        // jediný strmý zráz
      return Math.pow(t, 1.2) * (0.6 + 0.1 * fbm(x * 0.07, y * 0.07, seed)) * (1 - 0.1 * cx * cx) + roll + 0.1 * edge * smooth((t - 0.55) / 0.14);
    }
  },
  kotol: {
    n: 'Skalný kotol', hard: 3, peak: 1.05, base: 1080, temp: -2, snow: 1.15, start: 62, dig: 1.35, care: 1.5, who: [0.2, 0.64], wood: 0.5, rock: 0.62, crag: 0.6,
    d: 'Vysoká a strmá, samá skala. Snehu je dosť a skúsení ju milujú, stavba je však drahá a miesta pre začiatočníkov málo.',
    tip: 'mierny svah je len dole pri dedine, nechaj ho začiatočníkom. Drahé skaly obchádzaj a na strmé zjazdovky vyvez skúsených sedačkou.',
    shape(x, y, t, cx) {
      const rib = (fbm(x * 0.16 + 9, y * 0.1, seed + 31) - 0.5) * 0.13 * Math.min(1, t * 2.5);
      return Math.pow(t * (1 + 0.1 * cx * cx), 1.55) * (0.82 + 0.24 * fbm(x * 0.085, y * 0.085, seed)) + rib;
    }
  },
  sedla: {
    n: 'Dve sedlá', hard: 2, peak: 0.8, base: 900, temp: -0.5, snow: 1, start: 52, dig: 1.15, care: 1.2, wood: 0.47, rock: 0.68, crag: 0.68,
    d: 'Dva hrebene a medzi nimi údolie. Najlepšie svahy sú vzadu a domov sa odtiaľ obyčajne dostaneš len lanovkou cez predný hrebeň.',
    tip: 'začni na prednom hrebeni. Do zadného údolia sa pusti, až keď máš na dve lanovky: jednu hore na zadný hrebeň a druhú, ktorá hostí vyvezie späť.',
    shape(x, y, t, cx) {
      const wob = (fbm(x * 0.09, 3, seed + 31) - 0.5) * 0.1, u = t + wob * smooth(t * 3) * (1 - t);
      const pass = Math.max(1 - Math.abs(x - 12) / 5, 1 - Math.abs(x - 32) / 5, 0);                      // dve sedlá v prednom hrebeni
      const top = 0.3 - 0.055 * smooth(pass), low = 0.205, back = 0.66 + 0.24 * fbm(x * 0.085, y * 0.085, seed);
      const h = u < 0.36 ? top * Math.pow(Math.max(0, u) / 0.36, 1.1) : u < 0.5 ? lerp(top, low, smooth((u - 0.36) / 0.14)) : low + (back - low) * Math.pow((u - 0.5) / 0.5, 1.15);
      return h + (fbm(x * 0.15 + 9, y * 0.13, seed + 31) - 0.5) * 0.09 * Math.min(1, t * 4);
    }
  }
};
const MT = () => MOUNTAINS[mtn];
const digK = () => MT().dig || 1, careK = () => MT().care || 1;
const woodMin = () => (MT().wood || 0.45) + 0.02, treeTop = () => Math.min(0.78, (MT().rock || 0.74) + 0.04);      // les za okrajom mapy
/* Odlíši aj tú istú náhodu na inej hore; na pôvodnej ostáva samo číslo. */
const worldKey = () => (mtn === 'dolina' ? seed : seed + mtn);

/* Výška sveta v dlaždiciach, aj za okrajom mapy. */
const HS = 10;                                  // výška vrcholu v dlaždiciach
/* Krajina za okrajom mapy: kopce, ktoré uzatvárajú dolinu. */
function hOut(x, z) {
  const dx = x < 0 ? -x : x > W ? x - W : 0, dn = z < 0 ? -z : 0, ds = z > H + 1.5 ? z - H - 1.5 : 0;
  if (!dx && !dn && !ds) return 0;
  const n = fbm(x * 0.11 + 70, z * 0.11, seed + 500);
  const sm = (v, a) => { const t = clamp(v / a, 0, 1); return t * t * (3 - 2 * t); };
  return sm(dn, 8) * (1.2 + 5.5 * n) + sm(dx, 10) * (0.4 + 4.5 * n) * sm(H - 1 - z, 6) + sm(ds, 10) * (0.5 + 5 * n);
}
const hW = (x, z) => elevAt(x, z) * HS + hOut(x, z);

function groundAt(x, y, e) {
  if (y > H - 4.3) return 0;
  const r = fbm(x * 0.16, y * 0.16, seed + 91), M = MT(), top = M.rock || 0.74;
  if (e > top || (e > top - 0.24 && r > (M.crag || 0.66))) return 2;
  const f = fbm(x * 0.21 + 40, y * 0.21, seed + 53);
  if (e < Math.min(0.7, top - 0.04) && f > (M.wood || 0.45)) return 1;
  return 0;
}

function genWorld(sd, m) {
  seed = sd;
  mtn = MOUNTAINS[m] ? m : 'dolina';
  const grad = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), cx = x + 0.5, cy = y + 0.5;
    elev[i] = elevAt(cx, cy);
    terr[i] = groundAt(cx, cy, elev[i]);
    grad[i] = Math.hypot(elevAt(cx + 1, cy) - elevAt(cx - 1, cy), elevAt(cx, cy + 1) - elevAt(cx, cy - 1)) / 2;
  }
  /* Náročnosť podľa skutočnej stupnice: modrá do 25 %, červená do 40 %, čierna nad 40 %. */
  for (let i = 0; i < N; i++) {
    slopeP[i] = grad[i] * ELEV_M / TILE_M * 100;
    diff[i] = slopeP[i] < 25 ? 0 : slopeP[i] < 40 ? 1 : 2;
  }
}

/* Miestne názvy, podľa ktorých sa pomenúvajú nové lanovky. */
const PLACES = ['Lúčky', 'Javorina', 'Priehyba', 'Grúň', 'Biela skala', 'Žľab', 'Zadná hoľa', 'Jelenia lúka', 'Kosodrevina', 'Predný úplaz', 'Medvedia', 'Kamenné', 'Smrekovec', 'Vyšná poľana', 'Sedlo', 'Rázsocha'];

const elevM = i => Math.round(MT().base + elev[i] * ELEV_M);

/* ---------- Kalendár a počasie ---------- */

const DOW = ['So', 'Ne', 'Po', 'Ut', 'St', 'Št', 'Pi'];   // sezóna sa otvára v sobotu
/* Deň do kalendára: zimné dni sú 0 až 104, letné majú číslo od 1000. */
const calDay = () => (S.su ? 1000 + S.su.d : S.day);
function dateStr(day) {
  if (day >= 1000) return DOW[(day - 1000) % 7] + ' ' + (day - 999) + '. júl';
  const ML = [31, 31, 28, 31], MN = ['dec.', 'jan.', 'feb.', 'mar.'];
  let d = day, m = 0;
  while (m < 3 && d >= ML[m]) { d -= ML[m]; m++; }
  return DOW[day % 7] + ' ' + (d + 1) + '. ' + MN[m];
}
function dayFactor(day) {
  if (day >= 1000) return (day - 1000) % 7 <= 1 ? 1.45 : (day - 1000) % 7 === 6 ? 1.05 : 0.85;
  const dow = day % 7;
  let f = dow <= 1 ? 1.5 : dow === 6 ? 1.0 : 0.75;
  if (day >= 23 && day <= 36) f = Math.max(f, 1.35) * 1.05;   // Vianoce a Nový rok
  else if (day >= 76 && day <= 90) f *= 1.2;                  // jarné prázdniny
  return f;
}
const WARM = { temp: 3, snow: 0.7 };        // teplá zima: o koľko stupňov viac a aká časť bežného snehu napadne
/* Podnebie: teplejší alebo chladnejší scenár aj nadmorská výška hory. */
const climate = (m, warm) => { const M = MOUNTAINS[m] || MOUNTAINS.dolina; return { temp: M.temp + (warm ? WARM.temp : 0), snow: M.snow * (warm ? WARM.snow : 1) }; };
function genWeather(day, prev, cl) {
  const u = (day - 46) / 59;
  const seasonal = -6.5 + (u < 0 ? 6 : 12) * u * u;     // mierny december, odmäk v marci
  let temp = seasonal + (Math.random() - 0.5) * 8 + (cl ? cl.temp : 0);
  if (prev) temp = temp * 0.65 + prev.temp * 0.35;
  temp = Math.round(temp);
  let type, snowfall = 0;
  const r = Math.random();
  if (r < 0.34) {
    if (temp <= 1) {
      snowfall = Math.round((3 + Math.random() * Math.random() * 26) * (cl ? cl.snow : 1));
      type = snowfall > 18 ? 'blizzard' : 'snow';
    } else type = 'rain';
  } else if (r < 0.72) type = 'sun';
  else if (r < 0.92) type = 'cloud';
  else type = 'fog';
  return { temp, type, snowfall };
}

/* ---------- Stav hry ---------- */

let S = null;

function isVillage(x, y) { return Math.abs(x - BASE.x) <= 2 && Math.abs(y - BASE.y) <= 1; }

function rebuildTileObj() {
  tileObj.fill(null);
  for (let y = BASE.y - 1; y <= BASE.y + 1; y++) for (let x = BASE.x - 2; x <= BASE.x + 2; x++) tileObj[idx(x, y)] = { k: 'v' };
  for (const b of S.buildings) for (const i of b.ln || [idx(b.x, b.y)]) tileObj[i] = { k: 'b', o: b };      // snowpark zaberá viac dielov
  for (const l of S.lifts) {
    tileObj[idx(l.x1, l.y1)] = { k: 'l', o: l };
    tileObj[idx(l.x2, l.y2)] = { k: 'l', o: l, top: true };
  }
}

function blankState(sd, m) {
  return {
    v: 1, seed: sd, mt: m, money: 45000, loan: 0, day: 0, season: 1, clock: DAY_START, price: 11, rep: 45,
    snow: MOUNTAINS[m].start, art: new Array(N).fill(0), piste: new Array(N).fill(0), lifts: [], buildings: [], nextId: 1,
    marketing: 0, maint: 1, fc: null, goals: {}, hist: [], best: { vis: 0 }, tot: { inc: 0, exp: 0, vis: 0, build: 0 },
    weather: genWeather(0, null, climate(m)), today: null, yesterday: null, log: [], speed: 1, intro: true, ev: blankEvents(), team: blankTeam(), vil: 0, vilNext: 0, su: null, off: 0, years: [], pj: blankProj(), md: blankMedals(), av: blankAv(), rd: blankRd()
  };
}

/* Dočasné údaje (kľúče s podčiarkovníkom) sa neukladajú. */
function serialize() {
  return JSON.parse(JSON.stringify(S, (k, v) => k[0] === '_' ? undefined : v));
}
/* Načítaná hra začína deň vždy od rána. Zo stavu uprostred dňa preto treba odrátať, čo dnešná prevádzka už zarobila
   a minula, inak by sa to započítalo dvakrát. Stavby, nábor a rozhodnutia ostávajú. */
const DAY_FLOW = { inc: ['ticket', 'night', 'food', 'rental', 'school', 'bike', 'fun'], exp: ['goods', 'repairs', 'lifts', 'light'] };
function snapshotState() {
  const d = serialize(), t = d.today;
  if (d.over || !t) return d;
  for (const k of DAY_FLOW.inc) { d.money -= t.inc[k] || 0; delete t.inc[k]; }
  for (const k of DAY_FLOW.exp) { d.money += t.exp[k] || 0; delete t.exp[k]; }
  d.money = Math.round(d.money * 100) / 100;
  if (evLive && d.ev.plan) d.ev.plan.done = false;      // na udalosť bez odpovede sa hra spýta znova
  return d;
}
let lastSave = null;                                    // čo táto karta naposledy uložila
function saveLocal() {
  try { const t = JSON.stringify(snapshotState()); localStorage.setItem(SAVE_KEY, t); lastSave = t; } catch (e) { /* úložisko nemusí byť dostupné */ }
}
/* Pri odchode zo stránky. Ak medzitým uložila iná karta, jej novšia hra sa neprepíše. */
function saveOnLeave() {
  try { if (S && !S.over && localStorage.getItem(SAVE_KEY) === lastSave) saveLocal(); } catch (e) { /* nič */ }
}
function loadLocal() {
  try {
    const t = localStorage.getItem(SAVE_KEY);
    if (!t) return null;
    const d = JSON.parse(t);
    return d && d.v === 1 ? d : null;
  } catch (e) { return null; }
}
