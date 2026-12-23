'use strict';
/* Biela dolina: simulácia. Navigácia po zjazdovkách, hostia, lanovky, ekonomika, stavanie. */

let RS = null;                         // súhrn strediska, prepočíta sa pri každej zmene
let skiers = [];
const fields = new Map();              // id uzla (0 = dedina, inak id lanovky) -> vzdialenosť po zjazdovkách
const openT = new Uint8Array(N);       // 1 = zjazdovka s dostatkom snehu
const nodeCache = new Map();
const nodeFood = new Map();             // id uzla -> je nablízku občerstvenie?
const busAt = new Map();                // čas príchodu -> skupina z autobusu
let arrivals = [], arrIdx = 0, closedToday = false;
let navDirty = true, staticDirty = true, terrainDirty = true, panelDirty = true;
/* Večerné lyžovanie: po 16:00 ostanú otvorené len osvetlené zjazdovky a lanovky, ktoré k nim vedú. */
let cabWait = -1;                       // hráč sedí v ratraku alebo naň čaká: deň sa neuzavrie skôr, než ratraky dojazdia
let nightNow = false, nightTried = false, nightFair = 20;
const litT = new Uint8Array(N);          // dlaždice v dosahu stožiarov
const liftCloseT = () => (nightNow ? NIGHT_CLOSE : LIFT_CLOSE);
const dayEndT = () => (nightNow ? NIGHT_END : DAY_END);
const nightPrice = () => Math.max(1, Math.round(S.price * ECON.nightTicket));
const nightWanted = () => !S.su && S.nightOn !== false && !S.ev.mods.some(m => m.k === 'dark' && evOn(m)) && S.buildings.some(b => b.type === 'svetlo');
function setNightOn(on) { S.nightOn = !!on; panelDirty = true; }
let notify = () => {};                 // nastaví ui.js: (druh, údaje)

const NB = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
/* Ako veľmi baví lyžiara (začiatočník, pokročilý, expert) modrá, červená a čierna. */
const VAL = [[1, 0.2, -1.6], [0.7, 1, 0.4], [0.35, 0.9, 1.3]];
const SKI_SPEED = [0.8, 1.05, 1.3];
const JACKETS = ['#e23d4e', '#f29f05', '#12998a', '#7a4fd6', '#e0559f', '#2b7de0', '#22262e', '#3fa34d'];

const snowDepth = i => S.snow * (0.35 + elev[i]) + S.art[i];
const liftById = id => S.lifts.find(l => l.id === id);
function nodePos(id) {
  if (id === 0) return BASE_PT;
  const l = liftById(id);
  return l ? { x: l.x1 + 0.5, y: l.y1 + 0.5 } : null;
}

/* ---------- Navigácia ---------- */

function openNear(x, y, rx, ry) {
  const out = [];
  for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
    const nx = x + dx, ny = y + dy;
    if (inMap(nx, ny) && openT[idx(nx, ny)]) out.push(idx(nx, ny));
  }
  return out;
}

/* Vzdialenosť od cieľa po otvorených zjazdovkách, s pohybom iba dolu svahom. */
function bfs(seeds) {
  const f = new Int16Array(N).fill(INF), q = new Int32Array(N);
  let h = 0, t = 0;
  for (const s of seeds) if (f[s] === INF) { f[s] = 0; q[t++] = s; }
  while (h < t) {
    const c = q[h++], cx = c % W, cy = (c - cx) / W, ec = elev[c], d = f[c] + 1;
    for (const [dx, dy] of NB) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (openT[n] && f[n] === INF && ec <= elev[n] + EPS) { f[n] = d; q[t++] = n; }
    }
  }
  return f;
}

function traceRoute(start, f) {
  const mix = [0, 0, 0];
  let c = start, len = 0, guard = 0;
  while (f[c] > 0 && guard++ < 400) {
    const cx = c % W, cy = (c - cx) / W;
    let best = -1, bf = f[c];
    for (const [dx, dy] of NB) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (openT[n] && f[n] < bf && elev[n] <= elev[c] + EPS) { best = n; bf = f[n]; }
    }
    if (best < 0) break;
    c = best; mix[diff[c]]++; len++;
  }
  return { len, mix };
}

function liftsAround(id, raw) {
  const p = nodePos(id);
  if (!p) return [];
  const r = id === 0 ? BASE_REACH : NODE_REACH;
  return S.lifts.filter(l => (raw ? l._has : l._usable) && Math.hypot(l.x1 + 0.5 - p.x, l.y1 + 0.5 - p.y) <= r);
}
function nodeLifts(id) {
  let v = nodeCache.get(id);
  if (!v) { v = liftsAround(id, false); nodeCache.set(id, v); }
  return v;
}

function rebuildNav() {
  navDirty = false;
  avCalc();
  litT.fill(0);
  const LR = BUILDINGS.svetlo.radius, LQ = Math.ceil(LR);
  for (const b of S.buildings) {
    if (b.type !== 'svetlo') continue;
    for (let dy = -LQ; dy <= LQ; dy++) for (let dx = -LQ; dx <= LQ; dx++) {
      if (dx * dx + dy * dy <= LR * LR + 0.3 && inMap(b.x + dx, b.y + dy)) litT[idx(b.x + dx, b.y + dy)] = 1;
    }
  }
  for (let i = 0; i < N; i++) openT[i] = S.piste[i] && (S.su || snowDepth(i) >= MIN_SNOW) && (!nightNow || litT[i]) && !evShut(i) ? 1 : 0;
  fields.clear(); nodeCache.clear();
  fields.set(0, bfs(openNear(BASE.x, BASE.y, 3, 2)));
  for (const l of S.lifts) fields.set(l.id, bfs(openNear(l.x1, l.y1, 1, 1)));
  for (const l of S.lifts) {
    l._len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
    l._queue = l._queue || []; l._timer = l._timer || 0; l._rides = l._rides || 0; l._qh = l._qh || [];
    l._wsum = l._wsum || 0; l._wmax = l._wmax || 0; l._qmax = l._qmax || 0; l._down = l._down || 0;
    l._broken = l._broken || 0; l._breakAt = l._breakAt || 0; l._stopped = l._stopped || 0;
    l._routes = [];
    const starts = openNear(l.x2, l.y2, 1, 1);
    for (const [id, f] of fields) {
      let bs = -1, bd = INF;
      for (const s of starts) if (f[s] < bd) { bd = f[s]; bs = s; }
      if (bs < 0 || (id === l.id && bd === 0)) continue;
      const r = traceRoute(bs, f);
      r.to = id; r.start = bs;
      l._routes.push(r);
    }
    l._has = l.open && l._routes.length > 0 && !suIdle(l);
  }
  for (const l of S.lifts) l._usable = l._has && l._routes.some(r => r.to === 0 || liftsAround(r.to, true).length > 0);
  for (const l of S.lifts) l._acc = false;
  const seen = new Set([0]), stack = [0];
  while (stack.length) {
    const id = stack.pop();
    for (const l of nodeLifts(id)) {
      l._acc = true;
      for (const r of l._routes) if (!seen.has(r.to)) { seen.add(r.to); stack.push(r.to); }
    }
  }
  parkNav();
  nodeFood.clear();
  nodeFood.set(0, foodNear(BASE_PT.x, BASE_PT.y, 7));
  for (const l of S.lifts) {
    nodeFood.set(l.id, foodNear(l.x1 + 0.5, l.y1 + 0.5, 4.5));
    l._topFood = foodNear(l.x2 + 0.5, l.y2 + 0.5, 4.5);
  }
  RS = resortStats();
  panelDirty = true; staticDirty = true;
}

/* Občerstvenie: cenová hladina každej prevádzky a jej denná evidencia. */
const FOOD_LEVELS = [
  { n: 'Lacné', k: 0.8, sat: 2.5, d: 'Hostia prídu aj z väčšej diaľky a odchádzajú spokojnejší, na jedle však zarobíš málo.' },
  { n: 'Bežné', k: 1, sat: 0, d: 'Ceny, s ktorými hostia počítajú.' },
  { n: 'Drahé', k: 1.4, sat: -3, d: 'Na každom jedle zarobíš najviac, ale asi tretina hostí odmietne a ostatným to kazí náladu.' }
];
const foodLevel = b => FOOD_LEVELS[b.pl == null ? 1 : b.pl];
const foodPrice = b => Math.round(BUILDINGS[b.type].price * foodLevel(b).k);
const foodGoods = b => BUILDINGS[b.type].price * ECON.goodsShare * (1 - 0.03 * crew('kuchar'));                // suroviny na jedno jedlo
/* Zatvorená prevádzka stojí menej; letné stavby v zime nestoja nič a požičovňa, škola a garáž v lete len tretinu. */
const bSeason = b => (BUILDINGS[b.type].su ? (S.su ? 1 : 0) : S.su && (b.type === 'pozicovna' || b.type === 'skola' || b.type === 'ratrak') ? SU.idle : 1);
const bUpkeep = b => Math.round((isPark(b) ? (S.su ? 0 : parkCost(b)) : BUILDINGS[b.type].upkeep) * (b.off ? 0.3 : 1) * bSeason(b));
const bDay = b => b.day || (b.day = { n: 0, inc: 0, full: 0 });     // pozor: b.x a b.y sú súradnice budovy
const bProfit = (b, d) => Math.round(d.inc - d.n * foodGoods(b) - bUpkeep(b));
function setFoodLevel(b, n) { b.pl = clamp(n, 0, 2); panelDirty = true; }
function setBuildingOpen(b, open) {
  if (open && b.lock) { notify('warn', b.lock + ' Otvorí sa sama.'); return; }
  b.off = !open;
  if (!open) {
    for (const s of skiers) if (s.arg === b && (s.st === 'eat' || (s.st === 'walk' && s.then === 'eat'))) resumeAfterFood(s);
    b._occ = 0;
  }
  navDirty = true; panelDirty = true; staticDirty = true;
}

/* Služby pri dedine: cenová hladina platí pre všetky budovy daného druhu (S.lv). */
const SERVICE = {
  pozicovna: {
    base: ECON.rentalFee, what: 'Výpožička výstroja', all: 'všetky požičovne',
    lv: [
      { n: 'Lacná', k: 0.75, dem: 1.15, sat: 3, d: 'Požičia si viac hostí a sú spokojnejší, na výpožičke zarobíš menej.' },
      { n: 'Bežná', k: 1, dem: 1, sat: 0, d: 'Cena, s ktorou hostia počítajú.' },
      { n: 'Drahá', k: 1.4, dem: 0.6, sat: -3, d: 'Výstroj si požičia oveľa menej hostí a frflú. Oplatí sa hlavne vtedy, keď býva požičovňa vypredaná.' }
    ]
  },
  skola: {
    base: ECON.schoolFee, what: 'Lekcia', all: 'všetky lyžiarske školy',
    lv: [
      { n: 'Lacná', k: 0.75, dem: 1.15, sat: 2, d: 'Lekciu si kúpi viac začiatočníkov a sú spokojnejší, na každej zarobíš menej.' },
      { n: 'Bežná', k: 1, dem: 1, sat: 0, d: 'Cena, s ktorou hostia počítajú.' },
      { n: 'Drahá', k: 1.4, dem: 0.6, sat: -2, d: 'Lekciu si kúpi oveľa menej začiatočníkov a zvyšní odídu menej spokojní. Oplatí sa hlavne vtedy, keď býva škola plná.' }
    ]
  },
  hotel: {
    base: ECON.hotelRate, what: 'Noc v hoteli', all: 'všetky hotely',
    lv: [
      { n: 'Lacná', k: 0.8, dem: 1.12, sat: 0, d: 'Hotel je plnší a ubytovaní hostia si kúpia aj skipas, za noc však dostaneš menej.' },
      { n: 'Bežná', k: 1, dem: 1, sat: 0, d: 'Cena, s ktorou hostia počítajú.' },
      { n: 'Drahá', k: 1.35, dem: 0.8, sat: 0, d: 'Za noc dostaneš viac, ale časť lôžok ostane prázdna a na svahu bude menej ľudí.' }
    ]
  }
};
const svcIdx = type => (S.lv && S.lv[type] != null ? S.lv[type] : 1);
const svcLevel = type => SERVICE[type].lv[svcIdx(type)];
const svcPrice = type => Math.round(SERVICE[type].base * svcLevel(type).k);
function setSvcLevel(type, n) { if (!S.lv) S.lv = {}; S.lv[type] = clamp(n, 0, 2); panelDirty = true; }

function foodNear(x, y, r) {
  return S.buildings.some(b => BUILDINGS[b.type].cap && !b.off && Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y) <= r);
}

function resortStats() {
  let total = 0, openN = 0;
  const by = [0, 0, 0];
  for (let i = 0; i < N; i++) if (S.piste[i]) { total++; if (openT[i]) { openN++; by[diff[i]]++; } }
  const variety = by.filter(n => n >= 6).length;
  let liftScore = 0, liftsOk = 0;
  for (const l of S.lifts) if (l._acc) { liftScore += liftT(l).score; liftsOk++; }
  const cnt = t => S.buildings.filter(b => b.type === t).length;
  const groomers = cnt('ratrak');
  const groomQ = openN ? clamp((30 + 50 * groomers) * (1 + 0.12 * crew('ratrak')) / openN, 0.35, 1) : 1;
  const pk = projDraw();                            // Biely štít sa ráta ako ďalšie zjazdovky a lanovka
  if (pk.open) liftScore += pk.ps;
  const openX = openN + (pk.open && openN ? pk.px : 0);
  const fair = Math.min(70 + (pk.open ? 6 : 0), (6.5 + 0.055 * openX + 0.9 * liftScore + 2.5 * variety + parkStats().fair) * (0.7 + S.rep / 100 * 0.6) * (1 + 0.01 * crew('zachranar')));
  const sp = parkStats();
  const st = {
    sp, total, openN, openX, pk, by, variety, liftScore, liftsOk, groomQ, fair,
    parks: cnt('parkovisko'), hotels: cnt('hotel'), rentals: cnt('pozicovna'), cannons: cnt('delo'), schools: cnt('skola'), lights: cnt('svetlo'), groomers,
    parking: ECON.parkBase + ECON.parkAdd * cnt('parkovisko')
  };
  if (S.su) { st.groomQ = 1; st.su = summerDraw(st); st.fair = summerFair(st); }
  return st;
}

function routeScore(s, r) {
  if (!r.len) return 0.25;
  const v = guestVal(s), avg = (v[0] * r.mix[0] + v[1] * r.mix[1] + v[2] * r.mix[2]) / r.len;
  return Math.max(0.05, avg * (0.4 + 0.6 * Math.min(1, r.len / 12)));
}
function liftScoreFor(s, l) {
  let m = 0.05;
  for (const r of l._routes) m = Math.max(m, routeScore(s, r));
  return m;
}
/* ---------- Pokrytie ----------
   Dlaždice v dosahu snežných diel alebo stožiarov; rovnaké pravidlo ako pri nočnom zasnežovaní a svietení. */
const inReach = (type, bx, by, x, y) => (type === 'svetlo' ? (x - bx) ** 2 + (y - by) ** 2 <= BUILDINGS.svetlo.radius ** 2 + 0.3 : Math.hypot(x - bx, y - by) <= BUILDINGS[type].radius);
const coverTmp = new Uint8Array(N);
/* only: len táto stavba; ex: navyše miesto {x, y}, kde stavba ešte nestojí */
function coverMask(type, out, only, ex) {
  out.fill(0);
  const Q = Math.ceil(BUILDINGS[type].radius);
  const put = (bx, by) => {
    for (let y = Math.max(0, by - Q); y <= Math.min(H - 1, by + Q); y++) for (let x = Math.max(0, bx - Q); x <= Math.min(W - 1, bx + Q); x++) if (inReach(type, bx, by, x, y)) out[idx(x, y)] = 1;
  };
  if (only) put(only.x, only.y); else for (const b of S.buildings) if (b.type === type) put(b.x, b.y);
  if (ex) put(ex.x, ex.y);
  return out;
}
function coverCount(type, only) {
  coverMask(type, coverTmp, only);
  let n = 0;
  for (let i = 0; i < N; i++) if (coverTmp[i] && S.piste[i]) n++;
  return n;
}
const tileCovered = (type, i) => { const x = i % W, y = (i - x) / W; return S.buildings.some(b => b.type === type && inReach(type, b.x, b.y, x, y)); };

/* ---------- Rady pri lanovkách ----------
   Rad stojí za dolnou stanicou: prví nastupujú pri bráne, za nimi sa vinie had v ohrade a čo sa nezmestí, stojí v zástupe za ňou. */
const QDIM = { vlek: { w: 0.5, d: 0.5, L: 3, K: 5 }, sedacka: { w: 0.76, d: 0.76, L: 5, K: 6 }, kabinka: { w: 0.8, d: 0.8, L: 5, K: 7 } };     // nepárny počet uličiek: vchod do ohrady je vzadu
const Q_STEP = 0.2, Q_LANE = 0.17, QP = { x: 0, y: 0, f: 1 };
function queueGeom(l) {
  if (l._qg) return l._qg;
  const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1) || 1, ux = (l.x2 - l.x1) / len, uy = (l.y2 - l.y1) / len, D = QDIM[l.type];
  return (l._qg = { ox: l.x1 + 0.5, oy: l.y1 + 0.5, ux, uy, vx: -uy, vy: ux, L: D.L, K: D.K, cap: D.L * D.K, b0: D.w * 0.25, a0: -(D.d / 2 + 0.3), aG: -(D.d / 2 + 0.07) });
}
/* Koľko cm snehu vyrobí zasnežovanie za noc. Skutočné delá štartujú pri vlhkej teplote okolo −2,5 °C a s mrazom im výkon rastie. */
const cannonYield = temp => (temp > -2 ? 0 : temp > -5 ? 7 : temp > -8 ? 10 : 13);
/* Vzdialenosť bodu od úsečky. */
function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, t = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - x1 - dx * t, py - y1 - dy * t);
}
/* Leží bod v ohrade radu (s okrajom m)? */
function inQueueZone(l, px, py, m) {
  const g = queueGeom(l), a = (px - g.ox) * g.ux + (py - g.oy) * g.uy, b = (px - g.ox) * g.vx + (py - g.oy) * g.vy;
  return a < -0.2 && a > g.a0 - (g.K - 1) * Q_STEP - 0.2 - m && b > g.b0 - (g.L - 0.5) * Q_LANE - m && b < g.b0 + Q_LANE / 2 + m;
}
/* Miesto i-teho človeka v rade; f je smer, ktorým sa jeho ulička hýbe (1 k lanovke, -1 od nej). */
function queueSlot(l, i, s) {
  const g = queueGeom(l), G = liftT(l).group;
  let a, b, f = 1;
  if (i < G) { a = g.aG - Math.floor(i / 4) * 0.11; b = g.b0 + ((i % 4) - (Math.min(G, 4) - 1) / 2) * 0.075; }
  else {
    const n = i - G;
    if (n < g.cap) {
      const j = Math.floor(n / g.K), c = n % g.K, odd = j & 1;
      a = g.a0 - (odd ? g.K - 1 - c : c) * Q_STEP; b = g.b0 - j * Q_LANE; f = odd ? -1 : 1;
    } else {
      const m = n - g.cap, row = Math.floor(m / 4), col = m % 4, jit = s ? ((s.nm % 97) / 97 - 0.5) * 0.06 : 0;
      a = g.a0 - (g.K - 1) * Q_STEP - 0.24 - Math.min(row, 45) * 0.19 + jit; b = g.b0 - (g.L - 1) * Q_LANE + 0.2 + (col - 1.5) * 0.16 + jit;
    }
  }
  QP.x = clamp(g.ox + g.ux * a + g.vx * b, 0.05, W - 0.05); QP.y = clamp(g.oy + g.uy * a + g.vy * b, 0.05, H - 0.05); QP.f = f;
  return QP;
}
/* Zábrany medzi uličkami: úsečky [x1, y1, x2, y2] v súradniciach mapy. */
function queueFences(l) {
  const g = queueGeom(l);
  if (g.fences) return g.fences;
  const out = [], aF = g.a0 + 0.07, aB = g.a0 - (g.K - 1) * Q_STEP - 0.07;
  for (let j = 0; j <= g.L; j++) {
    const b = g.b0 + Q_LANE / 2 - j * Q_LANE, inner = j > 0 && j < g.L;
    let a1 = aF, a2 = aB;
    if (inner) { if (j & 1) a2 += 0.2; else a1 -= 0.2; }       // medzera, kde had zatáča
    out.push([g.ox + g.ux * a1 + g.vx * b, g.oy + g.uy * a1 + g.vy * b, g.ox + g.ux * a2 + g.vx * b, g.oy + g.uy * a2 + g.vy * b]);
  }
  return (g.fences = out);
}
function moveQueue(l, dt) {
  const q = l._queue, sp = 1.8 * dt;
  for (let i = 0; i < q.length; i++) {
    const s = q[i], p = queueSlot(l, i, s), dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
    if (d <= sp) { s.x = p.x; s.y = p.y; } else { s.x += dx / d * sp; s.y += dy / d * sp; }
    s.qf = p.f;
  }
}
const queuePatience = s => 16 + s.nm % 12;                 // minút, kým hosťovi v rade dôjde trpezlivosť
function leaveQueue(s) {
  const q = s.lift._queue, k = q.indexOf(s);
  if (k >= 0) q.splice(k, 1);
  s.lift._balk = (s.lift._balk || 0) + 1;
  s.avoid = s.lift.id;
}
/* Uzol, pri ktorom hosť stojí: 0 je dedina, inak číslo lanovky, -1 nikde. */
function nodeNear(s) {
  if (Math.hypot(s.x - BASE_PT.x, s.y - BASE_PT.y) < BASE_REACH + 1) return 0;
  let best = -1, bd = NODE_REACH + 1.6;
  for (const l of S.lifts) {
    const d = Math.hypot(l.x1 + 0.5 - s.x, l.y1 + 0.5 - s.y);
    if (d < bd) { bd = d; best = l.id; }
  }
  return best;
}
const shorterLift = (s, l, k) => { const id = nodeNear(s), w = liftWait(l); return id >= 0 && nodeLifts(id).some(o => o !== l && liftWait(o) < w * k); };
const liftGap = l => liftT(l).interval * (1 - 0.035 * crew('vlekar'));       // minúty medzi vozňami, skúsená obsluha ich skráti
const liftWait = l => l._queue.length / (liftT(l).group / liftGap(l)) + (l._broken || 0);
/* Parametre konkrétnej lanovky po modernizácii. Výsledok sa pamätá, kým nepribudne ďalšie vylepšenie. */
function liftT(l) {
  const n = l.up ? l.up.length : 0;
  if (!n) return LIFT_TYPES[l.type];
  if (l._T && l._Tn === n) return l._T;
  const T = Object.assign({ cover: 0 }, LIFT_TYPES[l.type]);
  for (const k of l.up) {
    const m = LIFT_UPS[l.type][k].m;
    for (const q in m) T[q] = q === 'group' || q === 'cover' ? m[q] : q === 'comfort' || q === 'score' ? T[q] + m[q] : T[q] * m[q];
  }
  T.upkeep = Math.round(T.upkeep / 10) * 10;
  l._T = T; l._Tn = n;
  return T;
}
const liftHas = (l, k) => !!l.up && l.up.includes(k);
const liftPerHour = l => Math.round(liftT(l).group / liftGap(l) * 60);
const badWeather = () => ['blizzard', 'snow', 'rain'].includes(S.weather.type);
const liftComfort = l => { const T = liftT(l); return T.comfort + (T.cover && badWeather() ? 0.4 : 0); };
const maintLevel = () => ECON.maint[S.maint == null ? 1 : S.maint];

/* ---------- Ekonomika ---------- */

function addInc(cat, v) { S.money += v; S.today.inc[cat] = (S.today.inc[cat] || 0) + v; }
function addExp(cat, v) { S.money -= v; S.today.exp[cat] = (S.today.exp[cat] || 0) + v; }
/* Každý hosť sa na jednu vec posťažuje najviac raz za deň. */
function complain(k, s) {
  if (s) { if (s.cm[k]) return; s.cm[k] = 1; }
  S.today.c[k] = (S.today.c[k] || 0) + 1;
}
const sumVals = o => Object.values(o).reduce((a, b) => a + b, 0);
const priceFactor = () => clamp(1.5 - 0.5 * Math.pow(S.price / RS.fair, 2), 0, 1.3);

function calcVisitors() {
  const st = RS, t = S.today;
  t.parkFull = false; t.hotel = 0; t.spa = 0; t.train = 0;
  if (!nodeLifts(0).length || st.openN === 0) { t.closed = true; return 0; }
  if (S.su) return summerVisitors();
  const df = dayFactor(S.day), pf = priceFactor();
  let pot = 18 + 1.7 * Math.pow(st.openX, 0.9) + 6 * st.liftScore + 18 * st.variety;
  const ride = st.sp.draw;
  pot += ride; t.fs = ride / pot;                  // aká časť hostí príde kvôli snowparku
  pot *= 0.3 + S.rep / 100 * 1.2;
  pot *= df * WEATHER[S.weather.type].vis;
  pot *= 0.3 + 0.7 * st.openN / Math.max(1, st.total);
  pot *= pf;
  if (S.marketing > 0) pot *= 1 + ECON.marketingBoost;
  pot *= evMod('vis') * rivalFactor() * projVis();
  if (!st.rentals) pot *= 0.85;
  if (st.schools) pot *= 1.06;
  pot *= 0.9 + Math.random() * 0.2;
  if (pot > dayRoom() * 1.08) t.parkFull = true;
  const occ = Math.min(1, clamp(0.2 + S.rep / 100 * 0.85, 0, 1) * (df > 1 ? 1 : 0.7) * clamp(pf, 0.3, 1) * svcLevel('hotel').dem);
  t.hotel = Math.round(st.hotels * ECON.hotelBeds * occ); t.spa = spaBeds(occ);
  return dayTrain(Math.round(Math.min(pot, dayRoom()))) + t.hotel + t.spa;
}

/* Predpoveď na tri dni dopredu je presná: počasie sa žrebuje vopred. */
function ensureForecast() {
  if (!S.fc) S.fc = [];
  while (S.fc.length < 3) {
    const prev = S.fc.length ? S.fc[S.fc.length - 1] : S.weather;
    S.fc.push(S.su ? genSummerWeather(prev) : genWeather(S.day + S.fc.length + 1, prev, climNow()));
  }
}

function startDay() {
  S.clock = DAY_START;
  nightNow = false; nightTried = false; cabWait = -1;
  skiers = [];
  closedToday = false;
  undoClear();
  S.today = { inc: {}, exp: {}, vis: 0, gone: 0, sat: 0, c: {}, rent: 0, school: 0, night: false, nightVis: 0 };
  heatUse.fill(0); heatMood.fill(0);
  for (const b of S.buildings) { b._occ = 0; b._served = 0; b.day = { n: 0, inc: 0, full: 0 }; }
  liftWorks();
  projWorks();
  teamMorning();
  /* Každá otvorená lanovka sa dnes môže pokaziť; prvé tri dni novej hry sú bez porúch. */
  const calm = S.season === 1 && S.day < 3, risk = maintLevel().risk * evMod('risk') * Math.max(0.25, 1 - 0.12 * crew('strojnik'));
  for (const l of S.lifts) {
    l._queue = []; l._timer = 0; l._rides = 0; l._broken = 0; l._out = false; l._stopped = 0; l._qh = []; l._balk = 0;
    l._wsum = 0; l._wmax = 0; l._qmax = 0; l._down = 0;
    l._breakAt = !calm && l.open && !suIdle(l) && Math.random() < liftT(l).risk * risk ? DAY_START + 60 + Math.random() * 330 : 0;
  }
  ensureForecast();
  evMorning();
  avMorning();
  rebuildNav();
  if (!S.su) rivalMorning();                       // súper má v lete zatvorené
  let n = calcVisitors();
  arrivals = [];
  for (let i = 0; i < n; i++) arrivals.push(DAY_START + 4 + (Math.random() + Math.random() * 0.6) / 1.6 * 215);
  busAt.clear();
  if (!S.today.closed) for (const g of evGroups()) {       // autobusy prídu naraz a neberú miesta na parkovisku
    const t0 = DAY_START + 45 + Math.random() * 25;
    for (let i = 0; i < g.n; i++) { const t = t0 + i * 0.35 + Math.random() * 0.01; arrivals.push(t); busAt.set(t, g); }
    n += g.n;
  }
  arrivals.sort((a, b) => a - b);
  arrIdx = 0;
  S.today.expected = n;
  evSchedule();
  terrainDirty = true;
  saveLocal();
}

/* O 16:00: ak je čo osvetliť, stredisko prejde na večernú prevádzku. */
function startNight() {
  if (!nightWanted() || S.today.closed) return;
  const t = S.today, dayFair = RS.fair;
  nightNow = true;
  rebuildNav();
  if (!nodeLifts(0).length || !RS.openN) {           // od dediny nevedie osvetlená trasa
    nightNow = false;
    rebuildNav();
    staticDirty = true;
    notify('nonight');
    return;
  }
  nightFair = dayFair;
  t.night = true; S.nightDone = true;
  for (const l of S.lifts) if (!l._usable) for (const s of l._queue.splice(0)) atNodeNear(s);
  for (const s of skiers) {                            // denní hostia: väčšina ide domov, časť si priplatí večer
    if (s.st === 'gone' || s.leave) continue;
    if (s.energy > 0.3 && Math.random() < (s.hg ? 0.5 : 0.15)) {
      const p = nightPrice();
      addInc('night', p); s.sp.night = p; s.eve = true; t.nightVis++;
      mood(s, 'night', 4);
    } else s.leave = true;
  }
  const n = Math.round(Math.min(RS.parking * 0.6, (t.expected || 0) * ECON.nightVis * clamp(RS.openN / 30, 0.3, 1.4) * (0.9 + Math.random() * 0.2)));
  const tail = arrivals.splice(arrIdx);
  for (let i = 0; i < n; i++) tail.push(LIFT_CLOSE + 8 + Math.random() * 110);
  tail.sort((a, b) => a - b);
  arrivals.push(...tail);
  t.nightExp = n;
  staticDirty = true; panelDirty = true;
  notify('night', n);
}

/* Noc: sneženie, odmäk, snežné delá. st = { snow, art }, vráti počet diel, ktoré snežili. Rovnaký výpočet používa výhľad snehu. */
function snowRoll(st, w, buildings) {
  st.snow += w.snowfall;
  if (w.temp > 0) st.snow -= w.temp * 2 + (w.type === 'rain' ? 6 : 0);
  st.snow = clamp(st.snow - 0.6 - st.snow * 0.022, 0, 220);     // sneh sadá
  if (w.temp > 0) for (let i = 0; i < N; i++) if (st.art[i] > 0) st.art[i] = Math.max(0, Math.round((st.art[i] - w.temp * 0.9) * 10) / 10);
  let cannonsOn = 0;
  if (cannonYield(w.temp) > 0) {
    const add = cannonYield(w.temp), R = BUILDINGS.delo.radius;
    for (const b of buildings) {
      if (b.type !== 'delo') continue;
      let active = false;
      for (let y = Math.max(0, b.y - 3); y <= Math.min(H - 1, b.y + 3); y++) for (let x = Math.max(0, b.x - 3); x <= Math.min(W - 1, b.x + 3); x++) {
        const i = idx(x, y);
        if (!S.piste[i] || Math.hypot(x - b.x, y - b.y) > R || st.snow * (0.35 + elev[i]) + st.art[i] >= 55) continue;
        st.art[i] = Math.round((st.art[i] + add) * 10) / 10;
        active = true;
      }
      if (active) cannonsOn++;
    }
  }
  return cannonsOn;
}
function snowNight(w) {
  const on = snowRoll(S, w, S.buildings);
  if (on) addExp('snow', on * ECON.cannonNight);
}

function endDay() {
  for (const s of skiers) if (s.st !== 'gone') depart(s);
  skiers = [];
  const t = S.today, w = S.weather;
  if (nightNow) {                                    // večerná prevádzka: svetlá a dlhší chod lanoviek
    let extra = 0;
    for (const l of S.lifts) if (l.open && l._usable) extra += liftT(l).upkeep * ECON.nightLift * maintLevel().cost;
    if (extra) addExp('lifts', Math.round(extra));
    addExp('light', RS.lights * ECON.lightNight);
    nightNow = false;
    rebuildNav();
  }
  for (const b of S.buildings) {                   // uzávierka občerstvenia
    if (!BUILDINGS[b.type].cap) continue;
    const d = bDay(b), pr = bProfit(b, d);
    b.prev = { n: d.n, inc: d.inc, full: d.full, profit: pr };
    const tt = b.tot || (b.tot = { n: 0, inc: 0, profit: 0, days: 0 });
    tt.n += d.n; tt.inc += d.inc; tt.profit += pr; tt.days++;
  }
  if (S.su) funEvening();
  parkEvening(w);
  evEvening();
  if (t.hotel) addInc('hotel', t.hotel * svcPrice('hotel'));
  const fx = fixedCosts();
  if (fx.lifts) addExp('lifts', fx.lifts);
  if (fx.buildings) addExp('buildings', fx.buildings);
  addExp('admin', fx.admin);
  if (fx.staff) addExp('staff', fx.staff);
  teamEvening();
  if (!S.su) rivalEvening();
  villageEvening();
  projEvening();
  if (fx.pistes) addExp('pistes', fx.pistes);
  if (S.loan > 0 && !S.su) addExp('interest', Math.round(S.loan * ECON.loanRate));
  if (S.money < 0) addExp('interest', Math.round(-S.money * ECON.overdraftRate));

  if (!S.su) { snowNight(w); avNight(w); }

  const inc = sumVals(t.inc), exp = sumVals(t.exp);
  const avg = t.gone ? t.sat / t.gone : null;
  /* Deň s hŕstkou hostí pohne reputáciou menej než plný deň. */
  if (avg != null) S.rep = clamp(S.rep + (avg - S.rep) * 0.12 * Math.min(1, t.gone / 40), 0, 100);
  t.incSum = inc; t.expSum = exp; t.avg = avg; t.day = calDay();
  S.hist.push({ d: calDay(), s: S.season, vis: t.vis, inc: Math.round(inc), exp: Math.round(exp), sat: avg == null ? null : Math.round(avg) });
  if (S.hist.length > 120) S.hist.shift();
  S.tot.inc += inc; S.tot.exp += exp; S.tot.vis += t.vis;
  S.best.vis = Math.max(S.best.vis, t.vis);
  statDay(t, inc, exp);
  for (const l of S.lifts) l.prev = { rides: l._rides || 0, wait: l._rides ? l._wsum / l._rides : 0, wmax: l._wmax || 0, qmax: l._qmax || 0, down: Math.round(l._down || 0), balk: l._balk || 0 };
  S.yesterday = t;
  checkGoals();
  medalEvening();
  scEvening();                                     // ešte s dnešnou reklamou, aby platil podiel, ktorý hráč celý deň videl
  if (S.marketing > 0) S.marketing--;
  if (S.su) { S.su.d++; S.su.ask = 0; S.off = (S.off || 0) + 1; } else S.day++;
  if (S.money < -ECON.debtLimit) {
    S.debtDays = (S.debtDays || 0) + 1;
    if (S.debtDays >= ECON.debtGrace) { S.over = true; S.speed = 0; saveLocal(); notify('gameover'); return; }
    notify('debt', ECON.debtGrace - S.debtDays);
  } else S.debtDays = 0;
  if (S.su && (S.su.d >= SUMMER_DAYS || S.su.last)) { endSummer(); return; }
  if (S.day >= SEASON_DAYS) { endSeason(); return; }
  S.weather = S.fc && S.fc.length ? S.fc.shift() : S.su ? genSummerWeather(w) : genWeather(S.day, w, climNow());
  startDay();
  notify('day', { profit: inc - exp, vis: t.vis });
}

/* Stále denné náklady: platia sa, aj keď nikto nepríde. Zatvorená lanovka stojí tretinu. */
function fixedCosts() {
  let lifts = 0, buildings = 0;
  for (const l of S.lifts) if (!suIdle(l)) lifts += liftT(l).upkeep * (l.open ? 1 : 0.3) * (S.su ? SU.lift : 1);
  lifts = Math.round(lifts * maintLevel().cost * evMod('liftCost') * (1 - 0.015 * crew('vlekar') - 0.025 * crew('strojnik')));
  for (const b of S.buildings) buildings += bUpkeep(b);
  const pistes = Math.round((S.su ? SU.piste : ECON.pisteUpkeep * careK()) * RS.total * (1 - 0.04 * crew('ratrak')));
  const staff = staffPay();
  const proj = Object.keys(PROJ).reduce((a, k) => a + projUpkeep(k), 0);
  return { lifts, buildings, admin: ECON.admin, pistes, staff, proj, sum: lifts + buildings + ECON.admin + pistes + staff + proj };
}

const summerBill = () => Math.round(fixedCosts().sum * ECON.summerDays + S.loan * ECON.loanRate * 30);

function endSeason() {
  const summer = summerBill();
  S.money -= summer;
  statBill(summer);
  const sum = { season: S.season, inc: S.tot.inc, exp: S.tot.exp, vis: S.tot.vis, build: S.tot.build, summer };
  S.tot = { inc: 0, exp: 0, vis: 0, build: 0 };
  S.season++; S.day = 0;
  evSeasonEnd();
  sum.block = summerBlock();
  if (sum.block) { startWinter(); startDay(); } else startSummer();       // hráč sa v okne po sezóne rozhodne, či leto otvorí
  notify('season', sum);
}

const GOALS = [
  { id: 'g0', t: 'Postav druhú lanovku', r: 2000, ok: () => S.lifts.length >= 2 },
  { id: 'g1', t: 'Privítaj 100 hostí za jediný deň', r: 3000, ok: () => S.best.vis >= 100 },
  { id: 'g2', t: 'Postav bufet alebo kolibu', r: 1500, ok: () => S.buildings.some(b => BUILDINGS[b.type].cap) },
  { id: 'g11', t: 'Postav lyžiarsku školu', r: 3000, ok: () => S.buildings.some(b => b.type === 'skola') },
  { id: 'g12', t: 'Usporiadaj večerné lyžovanie', r: 4000, ok: () => !!S.nightDone },
  { id: 'g3', t: 'Otvor modrú, červenú aj čiernu zjazdovku', r: 5000, ok: () => RS.variety >= 3 },
  { id: 'g4', t: 'Postav sedačkovú lanovku', r: 6000, ok: () => S.lifts.some(l => l.type === 'sedacka') },
  { id: 'g5', t: 'Dosiahni reputáciu 70', r: 10000, ok: () => S.rep >= 70 },
  { id: 'g6', t: 'Privítaj 250 hostí za deň', r: 12000, ok: () => S.best.vis >= 250 },
  { id: 'g7', t: 'Postav hotel', r: 10000, ok: () => S.buildings.some(b => b.type === 'hotel') },
  { id: 'g15', t: 'Prestav sedačku na odpojiteľnú', r: 8000, ok: () => S.lifts.some(l => liftHas(l, 'odpoj')) },
  { id: 'g8', t: 'Postav kabínkovú lanovku', r: 20000, ok: () => S.lifts.some(l => l.type === 'kabinka') },
  { id: 'g9', t: 'Privítaj 600 hostí za deň', r: 30000, ok: () => S.best.vis >= 600 },
  { id: 'g25', t: 'Postav snowpark', r: 3000, ok: () => S.buildings.some(isPark) },
  { id: 'g13', t: 'Usporiadaj preteky o pohár doliny', r: 4000, ok: () => !!S.ev.race },
  { id: 'g16', t: 'Obsaď všetkých päť miest v tíme', r: 5000, ok: () => Object.keys(S.team.who).length >= 5 },
  { id: 'g17', t: 'Kúp konkurenčné stredisko', r: 25000, ok: () => !!(S.rival && S.rival.own) },
  { id: 'g18', t: 'Privítaj v lete 100 hostí za deň', r: 5000, ok: () => !!S.su && S.today.vis >= 100 },
  { id: 'g19', t: 'Postav všetky tri letné stavby', r: 8000, ok: () => ['bikepark', 'vyhliadka', 'lanpark'].every(k => S.buildings.some(b => b.type === k)) },
  { id: 'g20', t: 'Vyvez na Biely štít 800 hostí za deň', r: 40000, pj: 'vrchol', ok: () => pN('vrchol') > 0 && S.today.pk >= 800 },
  { id: 'g21', t: 'Privez vlakom 220 hostí za deň', r: 30000, pj: 'vlak', ok: () => pN('vlak') > 0 && S.today.train >= 220 },
  { id: 'g22', t: 'Privítaj v kúpeľoch 180 hostí za deň', r: 35000, pj: 'kupele', ok: () => pN('kupele') > 0 && S.today.bath >= 180 },
  { id: 'g23', t: 'Dokonči nové centrum dediny a maj reputáciu 80', r: 30000, pj: 'dedina', ok: () => pN('dedina') >= 3 && S.rep >= 80 },
  { id: 'g24', t: 'Dokonči všetky štyri veľké projekty', r: 100000, pj: 1, ok: () => projAll() },
  { id: 'g14', t: 'Rozhodni 20 udalostí v stredisku', r: 5000, ok: () => S.ev.n >= 20 },
  { id: 'g10', t: 'Maj v pokladni 500 000 € a žiadny úver', r: 0, ok: () => S.money >= 500000 && S.loan === 0 }
];
function checkGoals() {
  for (const g of GOALS) {
    if (S.goals[g.id] || !g.ok()) continue;
    S.goals[g.id] = true;
    S.money += g.r;
    notify('goal', g);
  }
}

/* ---------- Hostia ---------- */

/* Zmena nálady hosťa s poznámkou o príčine (s.mf). Karta hosťa z toho ukazuje, čo mu deň robí a čo kazí. */
const heatUse = new Float32Array(N);     // dnešné vyťaženie dlaždíc v hosťominútach (jazda aj rad pri lanovke)
const heatMood = new Float32Array(N);    // dnešné zmeny nálady podľa miesta, kde k nim došlo
const MOOD_RUN = { park: 1, ride: 1, snow: 1, groom: 1, novel: 1 }, MOOD_START = { price: 1, rental: 1, school: 1, night: 1 };
function mood(s, k, v) {
  if (!v) return;
  s.sat += v;
  s.mf[k] = (s.mf[k] || 0) + v;
  if (MOOD_START[k]) return;                       // cena skipasu a služieb nepatrí k miestu na mape
  if (MOOD_RUN[k] && s.tr.length) {                // radosť z jazdy sa rozdelí po zjazdovke, ktorou hosť prešiel
    const w = v / s.tr.length;
    for (const t of s.tr) heatMood[t] += w;
  } else heatMood[idx(clamp(Math.floor(s.x), 0, W - 1), clamp(Math.floor(s.y), 0, H - 1))] += v;
}
function walkTo(s, tx, ty, then, arg) { s.st = 'walk'; s.tx = tx; s.ty = ty; s.then = then; s.arg = arg; }
function walkDown(s, penalty) {
  if (penalty) { mood(s, 'nobase', -6); complain('nobase', s); }
  s.slow = true;
  walkTo(s, BASE_PT.x + (Math.random() - 0.5) * 2, BASE_PT.y, 'node', 0);
}
function depart(s) {
  if (S.today.avMood && s.skill > 0 && !s.k) mood(s, 'event', s.skill === 2 ? -8 : -3);     // ohrozené zjazdovky boli celý deň zavreté
  if (pN('dedina')) mood(s, 'town', PJ.townMood[pN('dedina')]);
  S.today.gone++;
  S.today.sat += clamp(s.sat, 0, 100);
  if (s.sat > 75) complain('happy', s);
  s.st = 'gone';
}

function spawn(bus) {
  if (S.su) { spawnSummer(bus); return; }
  const kid = bus && bus.kids, r = kid ? 0.1 + Math.random() * 0.35 : Math.random();
  const who = kid ? null : MT().who;
  const s = {
    x: BASE.x + 0.5 + (Math.random() - 0.5) * 4, y: BASE.y - 0.4, st: 'walk',
    skill: r < (who ? who[0] : 0.35) ? 0 : r < (who ? who[1] : 0.8) ? 1 : 2, ci: Math.floor(Math.random() * JACKETS.length),
    sat: 50, energy: 0.75 + Math.random() * 0.25, hunger: Math.random() * 0.3,
    runs: 0, wait: 0, leave: false, val: 0, len: 0, q: 0, ph: Math.random() * 6.28, seen: {}, novel: 0, rk: 0, cm: {}, nm: kid ? Math.floor(Math.random() * 400) * 2146 + Math.floor(Math.random() * 185) : Math.floor(Math.random() * 1e6),     // deti zo zájazdu majú 9 až 13 rokov
    mf: {}, tr: [], eve: nightNow, sp: { ticket: bus ? bus.pr : nightNow ? nightPrice() : S.price }, t0: S.clock, wt: 0, km: 0, meals: 0,           // príčiny nálady, útrata, príchod, čakanie, kilometre
    hg: !nightNow && guestBed()   // býva v hoteli (1) alebo v kúpeľoch (2)
  };
  if (!bus && RS.sp.n && Math.random() < (S.today.fs || 0)) parkGuest(s);
  if (bus && bus.happy) mood(s, 'school', bus.happy);
  if (S.today.film) mood(s, 'event', S.today.film);
  const ratio = (bus ? bus.pr : S.price) / (s.eve ? nightFair : RS.fair);
  mood(s, 'price', clamp((1 - ratio) * 22, -18, 10));
  if (ratio > 1.25) complain('price', s); else if (ratio < 0.8) complain('cheap', s);
  addInc(s.eve ? 'night' : 'ticket', s.sp.ticket);
  if (s.eve) { S.today.nightVis++; mood(s, 'night', 8); }
  const rl = svcLevel('pozicovna'), sl = svcLevel('skola');
  if (Math.random() < 0.3 * rl.dem && S.today.rent < RS.rentals * ECON.rentalCap) {
    S.today.rent++; addInc('rental', svcPrice('pozicovna')); mood(s, 'rental', rl.sat); s.sp.rental = svcPrice('pozicovna');
    if (rl.sat < 0 && Math.random() < 0.5) complain('rentprice', s);
  }
  if (!s.eve && s.skill === 0 && S.today.school < RS.schools * ECON.schoolCap && Math.random() < ECON.schoolShare * sl.dem) {
    S.today.school++; addInc('school', svcPrice('skola')); mood(s, 'school', 6 + sl.sat); s.sp.school = svcPrice('skola');
  }
  S.today.vis++;
  skiers.push(s);
  walkTo(s, BASE_PT.x + (Math.random() - 0.5) * 2.4, BASE_PT.y + (Math.random() - 0.5) * 0.4, 'node', 0);
}

function pickWeighted(items, ws) {
  let tot = 0;
  for (const w of ws) tot += w;
  let r = Math.random() * tot, k = 0;
  while (k < ws.length - 1 && (r -= ws[k]) > 0) k++;
  return items[k];
}

function atNode(s, id) {
  const p = nodePos(id);
  if (!p) { walkDown(s, false); return; }
  const done = s.leave || S.clock >= liftCloseT();
  if (done && id !== 0 && Math.hypot(p.x - BASE_PT.x, p.y - BASE_PT.y) < BASE_REACH) id = 0;
  if (done) { goHome(s, id); return; }
  if (tryEat(s, p.x, p.y, 'node', id)) return;
  if (s.k && tryFun(s, p.x, p.y, 'node', id)) return;
  let ls = nodeLifts(id);
  if (s.avoid) { const o = ls.filter(l => l.id !== s.avoid); if (o.length) ls = o; }
  if (!ls.length) {
    if (id === 0) {
      if (s.runs === 0) { mood(s, 'nolift', Math.min(s.sat, 12) - s.sat); complain('nolift', s); }
      goHome(s, 0);
    } else walkDown(s, true);
    return;
  }
  const hungry = s.hunger > 0.55;
  const ws = ls.map(l => Math.max(0.05, liftScoreFor(s, l)) / (1 + liftWait(l) / 5) * (1 + liftComfort(l) * 0.3) * (hungry && l._topFood ? 3 : 1) * (s.fs && l._park ? 6 : 1));
  const l = pickWeighted(ls, ws);
  const qp = queueSlot(l, l._queue.length + 1, s);
  walkTo(s, qp.x, qp.y, 'queue', l.id);
}

function goHome(s, id) {
  s.leave = true;
  if (id === 0) { walkTo(s, BASE.x + 0.5 + (Math.random() - 0.5) * 3, BASE.y - 0.4, 'exit'); return; }
  if (S.clock < liftCloseT()) {
    const ls = nodeLifts(id).filter(l => l._routes.some(r => r.to === 0));
    if (ls.length) {
      ls.sort((a, b) => a._queue.length - b._queue.length);
      const qp = queueSlot(ls[0], ls[0]._queue.length + 1, s);
      walkTo(s, qp.x, qp.y, 'queue', ls[0].id);
      return;
    }
    walkDown(s, true);
    return;
  }
  walkDown(s, false);
}

/* Hosť bez cieľa (napr. po zbúraní lanovky) sa zorientuje podľa najbližšej stanice. */
function atNodeNear(s) {
  const id = nodeNear(s);
  if (id >= 0) atNode(s, id); else walkDown(s, false);
}

function atTop(s, l) {
  if (l.peak) { peakTop(s); return; }
  medalTop(s, l);
  mood(s, 'lift', liftComfort(l));
  if (s.k) { summerTop(s, l); if (tryFun(s, l.x2 + 0.5, l.y2 + 0.5, 'top', l.id)) return; }
  if (tryPeak(s, l)) return;
  if (!s.leave && tryEat(s, l.x2 + 0.5, l.y2 + 0.5, 'top', l.id)) return;
  chooseRoute(s, l);
}

function chooseRoute(s, l) {
  const rs = l._routes.filter(r => r.to === 0 || nodeLifts(r.to).length > 0);
  if (!rs.length) { walkDown(s, !nightNow && S.clock < LIFT_CLOSE); return; }
  let pick = null;
  if (s.leave || S.clock >= liftCloseT() - 10) pick = rs.find(r => r.to === 0) || null;
  if (!pick) {
    const ws = rs.map(r => {
      let w = routeScore(s, r);
      if (s.hunger > 0.55 && nodeFood.get(r.to)) w *= 3;
      else if (r.to === 0) w *= 0.6;
      else {
        let mw = 1e9;
        for (const tl of nodeLifts(r.to)) mw = Math.min(mw, liftWait(tl));
        w /= 1 + mw / 8;
      }
      if (s.fs && r.pk) w *= 8;
      return w;
    });
    pick = pickWeighted(rs, ws);
  }
  s.rk = l.id * 1000 + pick.to;
  if (s.fs) parkAim(s, pick);
  const start = s.fs && s.pb ? s.pb._st[l.id] : pick.start, sx = start % W, sy = (start - sx) / W;
  walkTo(s, sx + 0.5, sy + 0.5, 'ski', { tile: start, to: pick.to });
}

function tryEat(s, x, y, resume, arg) {
  if (s.hunger < 0.55 || s.leave) return false;
  const reach = resume === 'node' && arg === 0 ? 7 : 4.5;
  let best = null, bd = 1e9, any = false, fullB = null, pricey = false;
  for (const b of S.buildings) {
    const B = BUILDINGS[b.type];
    if (!B.cap || b.off) continue;
    const cheap = b.pl === 0 ? 1.5 : 0;            // za lacným jedlom sa oplatí zájsť ďalej
    const d = Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y);
    if (d > reach + cheap) continue;
    if (b.pl === 2 && (s.nm || 0) % 100 < 35) { pricey = true; continue; }     // tomuto hosťovi je tu pridraho
    any = true;
    if (b._occ >= B.cap) { if (!fullB) fullB = b; continue; }
    const sc = d - (b.type === 'koliba' ? 1 : 0) - cheap + Math.random();
    if (sc < bd) { bd = sc; best = b; }
  }
  if (!best) {
    if (any && s.hunger > 0.7 && !s.fullC) { s.fullC = 1; mood(s, 'full', -1.5); complain('full', s); if (fullB) bDay(fullB).full++; }
    else if (pricey && !any && !s.cm.foodprice) { mood(s, 'foodprice', -1); complain('foodprice', s); }
    return false;
  }
  best._occ++;
  s.resume = resume; s.rarg = arg;
  walkTo(s, best.x + 0.5, best.y + 0.62, 'eat', best);
  return true;
}
function resumeAfterFood(s) {
  if (s.resume === 'top') {
    const l = liftById(s.rarg);
    if (l) chooseRoute(s, l); else walkDown(s, false);
  } else atNode(s, s.rarg);
}
function doneEating(s) {
  const b = s.arg, B = BUILDINGS[b.type];
  const pr = Math.round(foodPrice(b) * (1 + 0.015 * crew('kuchar')) * 10) / 10, day = bDay(b);
  addInc('food', pr);
  addExp('goods', foodGoods(b));
  day.n++; day.inc += pr;
  b._served = (b._served || 0) + 1;
  b._occ = Math.max(0, b._occ - 1);
  s.hunger = -B.full; s.hC = 0; s.fullC = 0;     // po kolibe vydrží sýty dlhšie
  s.energy = Math.min(1, s.energy + B.energy);
  mood(s, 'food', B.sat + foodLevel(b).sat + 0.4 * crew('kuchar'));
  s.sp.food = (s.sp.food || 0) + pr; s.meals++;
  if (b.pl === 2 && Math.random() < 0.4) complain('foodprice', s);
  else if (b.pl === 0 && Math.random() < 0.3) complain('foodcheap', s);
  resumeAfterFood(s);
}

function arrived(s) {
  switch (s.then) {
    case 'queue': {
      const l = liftById(s.arg);
      if (!l || !l._usable || S.clock >= liftCloseT()) { atNodeNear(s); return; }
      /* rad je pridlhý a vedľa je kratší: hosť to skúsi inde */
      if (!s.leave && !(l._broken > 0) && s.avoid !== l.id && liftWait(l) > queuePatience(s) * 0.7 && shorterLift(s, l, 0.6)) {
        s.avoid = l.id; l._balk = (l._balk || 0) + 1;
        atNodeNear(s);
        return;
      }
      s.st = 'queue'; s.lift = l; s.wait = 0;
      l._queue.push(s);
      if (l._queue.length > l._qmax) l._qmax = l._queue.length;
      return;
    }
    case 'ski':
      s.st = 'ski'; s.cur = s.arg.tile; s.to = s.arg.to; s.nxt = -1; s.p = 0;
      s.val = 0; s.len = 0; s.q = 0; s.tr = [];
      return;
    case 'eat':
      s.st = 'eat'; s.t = BUILDINGS[s.arg.type].eatTime * (0.8 + Math.random() * 0.4);
      return;
    case 'fun':
      s.st = 'fun'; s.t = BUILDINGS[s.arg.type].funTime * (0.8 + Math.random() * 0.4);
      return;
    case 'node': atNode(s, s.arg); return;
    case 'peak': peakBoard(s); return;
    case 'pback': { const l = liftById(s.arg); if (l) chooseRoute(s, l); else walkDown(s, false); return; }
    default: depart(s);
  }
}

function retarget(s) {
  const want = s.leave ? [0] : [];
  for (const id of fields.keys()) want.push(id);
  for (const id of want) {
    const f = fields.get(id);
    if (f && f[s.cur] < INF && (id === 0 || nodeLifts(id).length)) { s.to = id; return true; }
  }
  return false;
}

function finishRun(s) {
  if (s.len > 0 && s.k) summerRun(s);
  else if (s.len > 0) {
    const avg = s.val / s.len, q = s.q / s.len;
    /* Dlhšia a vhodnejšia zjazdovka poteší viac, opakovanie postupne omrzí, nová trasa je bonus. */
    const base = (0.6 + 2.2 * avg) * Math.pow(Math.min(s.len, 30) / 10, 0.8) / (1 + s.runs * 0.1), gq = 0.6 + 0.4 * RS.groomQ;
    if (base > 0) {                                  // čo z radosti z jazdy ubral slabý sneh a neupravený svah
      mood(s, 'ride', base * (1 + 0.012 * crew('ratrak')));
      mood(s, 'snow', base * (q - 1));
      mood(s, 'groom', base * q * (gq - 1));
    } else mood(s, 'ride', base * q * gq);
    if (!s.seen[s.rk] && s.novel < 5) { s.seen[s.rk] = 1; s.novel++; if (s.novel > 1) mood(s, 'novel', 2); }
    if (s.skill === 0 && crew('zachranar')) mood(s, 'safe', 0.08 * crew('zachranar'));
    if (s.pw) { s.pw = 0; mood(s, 'parkway', -2.5); complain('parkway', s); }      // začiatočník sa parku nemal ako vyhnúť
    s.runs++; s.km += s.len;
    s.energy -= 0.02 + s.len * 0.005;
    if (s.skill === 0 && avg < 0.1) complain('hard', s);
    else if (s.skill === 2 && avg < 0.5 && Math.random() < 0.3) complain('boring', s);
    if (q < 0.6 && Math.random() < 0.3) complain('snow', s);
    if (RS.groomQ < 0.7 && Math.random() < 0.15) complain('groom', s);
  }
  const p = nodePos(s.to);
  if (!p) { walkDown(s, false); return; }
  if (s.to === 0) walkTo(s, p.x + (Math.random() - 0.5) * 2, p.y, 'node', 0);
  else walkTo(s, p.x, p.y + 0.5, 'node', s.to);
}

function skiUpdate(s, dt) {
  let budget = dt * (s.k ? SU_SPEED[s.k] : SKI_SPEED[s.skill]), guard = 0;
  heatUse[s.cur] += dt;
  while (budget > 1e-6 && guard++ < 12) {
    if (s.nxt < 0) {
      const pn = s.pb ? parkNext(s) : -1, f = fields.get(s.to);
      if (pn < 0 && (!f || f[s.cur] >= INF)) {
        if (!retarget(s)) { walkDown(s, false); return; }
        continue;
      }
      if (pn < 0 && f[s.cur] === 0) { finishRun(s); return; }
      const cx = s.cur % W, cy = (s.cur - cx) / W, ec = elev[s.cur], v = guestVal(s);
      let pick = pn, tot = 0;
      if (pn < 0) for (const [dx, dy] of NB) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (!openT[n] || f[n] >= f[s.cur] || elev[n] > ec + EPS) continue;
        const w = (f[n] === f[s.cur] - 1 ? 1 : 2.5) * Math.max(0.15, 1 + v[diff[n]]) * (parkT[n] ? 0.006 : 1);      // kto do parku nejde, obíde ho
        tot += w;
        if (Math.random() * tot < w) pick = n;
      }
      if (pick < 0) {
        if (!retarget(s)) { walkDown(s, false); return; }
        if (guard > 6) { walkDown(s, false); return; }
        continue;
      }
      s.nxt = pick; s.p = 0;
      s.seg = (pick % W !== cx && Math.floor(pick / W) !== cy) ? 1.414 : 1;
      if (diff[pick] === 2 && s.skill === 0 && !s.k) s.seg *= 1.8;
      if (parkT[pick] && s.skill === 0 && !s.k) s.pw = 1;
      s.val += v[diff[pick]]; s.len++; s.tr.push(pick);
      s.q += S.su ? 1 : clamp((snowDepth(pick) - 10) / 25, 0.25, 1);
    }
    const step = Math.min(budget, (1 - s.p) * s.seg);
    s.p += step / s.seg; budget -= step;
    if (s.p >= 0.999) { s.cur = s.nxt; s.nxt = -1; s.p = 0; }
  }
  const a = s.cur, b = s.nxt < 0 ? s.cur : s.nxt;
  const ax = a % W + 0.5, ay = Math.floor(a / W) + 0.5, bx = b % W + 0.5, by = Math.floor(b / W) + 0.5;
  const carve = Math.sin(s.ph + (s.len + s.p) * 2.3) * (s.pb && s.pi > 0 ? 0 : s.k && s.k !== 'bic' ? 0.08 : 0.2);
  const dx = bx - ax, dy = by - ay, dl = Math.hypot(dx, dy) || 1;
  s.x = ax + dx * s.p - dy / dl * carve;
  s.y = ay + dy * s.p + dx / dl * carve;
}

function updateSkier(s, dt) {
  s.hunger += dt / ECON.hungerMinutes * (s.fs ? 1.3 : 1);
  s.energy -= dt / 700;
  if (s.hunger > 0.95) {
    mood(s, 'hungry', -0.04 * dt);
    if (!s.hC) { s.hC = 1; complain('hungry', s); }
  }
  if (!s.leave && (s.energy < 0.12 || s.sat < 8)) s.leave = true;
  switch (s.st) {
    case 'walk': {
      const sp = (s.slow ? 1.3 : 2.2) * dt, dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy);
      if (d <= sp) { s.x = s.tx; s.y = s.ty; s.slow = false; arrived(s); }
      else { s.x += dx / d * sp; s.y += dy / d * sp; }
      break;
    }
    case 'queue':
      s.wait += dt;
      s.wt += dt; heatUse[idx(s.lift.x1, s.lift.y1)] += dt;
      if (s.wait > 5) mood(s, s.lift._broken > 0 ? 'broken' : 'queue', -(s.lift._broken > 0 ? 0.08 : 0.2) * dt);     // poruchu hostia znášajú trpezlivejšie než obyčajný rad
      if (s.lift._broken > 0 && s.wait > 15) complain('broken', s);
      if (!(s.lift._broken > 0) && !s.leave && s.wait > queuePatience(s) && S.clock < liftCloseT() - 20) {
        const pat = queuePatience(s);
        if (!s.qtry && shorterLift(s, s.lift, 0.5)) {              // trpezlivosť došla, vedľa sa čaká kratšie
          s.qtry = true;
          mood(s, 'queue', -3); complain('queue', s);
          leaveQueue(s); atNodeNear(s);
        } else if (s.wait > pat * 1.7 && s.runs > 0) {              // vzdá to a ide domov
          mood(s, 'queue', -6); complain('queue', s);
          leaveQueue(s); s.leave = true; atNodeNear(s);
        } else s.qtry = true;
      }
      break;
    case 'ride': {
      const l = s.lift;
      if (l._broken > 0) { mood(s, 'broken', -0.12 * dt); complain('broken', s); break; }     // visí na stojacej lanovke
      s.p += liftT(l).speed * dt / l._len;
      s.x = lerp(l.x1, l.x2, s.p) + 0.5; s.y = lerp(l.y1, l.y2, s.p) + 0.5;
      if (s.p >= 1) atTop(s, l);
      break;
    }
    case 'ski': skiUpdate(s, dt); break;
    case 'eat':
      s.t -= dt;
      if (s.t <= 0) doneEating(s);
      break;
    case 'fun':
      s.t -= dt;
      if (s.t <= 0) doneFun(s);
      break;
    case 'peak': peakMove(s, dt); break;
    case 'hut':
      s.t -= dt;
      if (s.t <= 0) peakEat(s);
      break;
  }
}

/* Jeden krok simulácie. Vráti true, ak sa práve skončil deň. */
function simStep(dt) {
  S.clock += dt;
  peakTok = Math.min(8, peakTok + dt * PJ.peakCap / 60);
  while (arrIdx < arrivals.length && arrivals[arrIdx] <= S.clock) { spawn(busAt.get(arrivals[arrIdx])); arrIdx++; }
  if (!myRun && evTick()) return true;                  // kým hráč jazdí, rozhodnutia počkajú
  if (!nightTried && S.clock >= LIFT_CLOSE) { nightTried = true; startNight(); }
  const running = S.clock < liftCloseT();
  for (const l of S.lifts) {
    const T = liftT(l), gap = liftGap(l);
    if (l._queue.length) { moveQueue(l, dt); const hq = Math.floor((S.clock - DAY_START) / 20); if (!(l._qh[hq] >= l._queue.length)) l._qh[hq] = l._queue.length; }
    if (l._breakAt && S.clock >= l._breakAt) {
      l._breakAt = 0;
      if (l.open && running) {
        l._broken = (40 + Math.random() * 110) * maintLevel().fix * (1 - 0.08 * crew('strojnik'));
        addExp('repairs', T.repair);
        for (const s of l._queue.splice(0)) atNodeNear(s);
        staticDirty = true; panelDirty = true;
        notify('break', l);
      }
    }
    if (l._broken > 0) {
      l._broken -= dt; l._stopped += dt; l._down += dt;
      if (l._broken <= 0 || !running) { l._broken = 0; staticDirty = true; panelDirty = true; if (running && !l._out) notify('fixed', l); else if (running && !S.lifts.some(o => o._out && o._broken > 0)) notify('info', 'Prúd je späť, lanovky opäť jazdia.'); l._out = false; }
      else { l._timer = 0; continue; }
    }
    l._timer += dt;
    while (l._timer >= gap) {
      l._timer -= gap;
      if (!l.open || !running) continue;
      for (let k = 0; k < T.group && l._queue.length; k++) {
        const s = l._queue.shift();
        s.st = 'ride'; s.p = 0; s.sk = k; s.lift = l; s.avoid = 0; s.qtry = false;
        l._rides++; l._wsum += s.wait;
        if (s.wait > l._wmax) l._wmax = s.wait;
        if (s.wait > 8) complain('queue', s);
      }
    }
  }
  if (!closedToday && !running) {
    closedToday = true;
    for (const l of S.lifts) for (const s of l._queue.splice(0)) atNodeNear(s);
  }
  let gone = 0;
  for (let i = 0; i < skiers.length; i++) {
    updateSkier(skiers[i], dt);
    if (skiers[i].st === 'gone') gone++;
  }
  if (gone) skiers = skiers.filter(s => s.st !== 'gone');
  const allIn = arrIdx >= arrivals.length && skiers.length === 0;
  const waitNight = !nightTried && !S.today.closed && nightWanted();     // deň sa neskončí skôr, než sa rozhodne o večere
  if (S.clock >= dayEndT() || (allIn && !waitNight && cabWait < 0 && !myRun && S.clock >= DAY_START + (arrivals.length ? 300 : 150))) { endDay(); return true; }
  return false;
}

/* ---------- Stavanie ---------- */

function spend(c) { S.money -= c; S.tot.build += c; notify('built'); }
const pisteCost = i => Math.round([150, 320, 520][terr[i]] * digK() / 10) * 10;
const liftCost = (T, len) => Math.round((T.base + T.perTile * len) * digK() / 100) * 100;

function paintPiste(x, y) {
  const i = idx(x, y);
  if (S.piste[i] || tileObj[i]) return false;
  const c = pisteCost(i);
  if (S.money < c) { notify('warn', 'Na ďalší kus zjazdovky nemáš peniaze.'); return false; }
  S.piste[i] = 1; spend(c);
  undoPush({ k: 'p+', t: [i], c });
  navDirty = true;
  return true;
}

function liftCheck(type, x1, y1, x2, y2) {
  const T = LIFT_TYPES[type], len = Math.hypot(x2 - x1, y2 - y1);
  const cost = liftCost(T, len);
  const bad = msg => ({ ok: false, msg, cost, len });
  if (x1 === x2 && y1 === y2) return bad('vyber miesto hornej stanice');
  if (tileObj[idx(x2, y2)]) return bad('miesto je obsadené');
  for (const b of S.buildings) if (b.type !== 'parkovisko') for (const i of b.ln || [idx(b.x, b.y)]) if (distSeg(i % W + 0.5, Math.floor(i / W) + 0.5, x1 + 0.5, y1 + 0.5, x2 + 0.5, y2 + 0.5) < 0.62) return bad('trasa vedie cez ' + (b.ln ? 'snowpark' : 'budovu'));
  if (len < 2.5) return bad('príliš krátka trasa');
  if (len > T.maxLen) return bad('príliš dlhá trasa, najviac ' + T.maxLen * TILE_M + ' m');
  if (elev[idx(x2, y2)] - elev[idx(x1, y1)] < 0.035) return bad('horná stanica musí stáť vyššie');
  if (S.money < cost) return bad('chýbajú peniaze');
  return { ok: true, cost, len };
}
function buildLift(type, x1, y1, x2, y2) {
  const c = liftCheck(type, x1, y1, x2, y2);
  if (!c.ok) return null;
  /* meno podľa miesta hornej stanice, ako v skutočných strediskách */
  const taken = new Set(S.lifts.map(o => o.name)), h0 = (x2 * 7 + y2 * 13) % PLACES.length;
  let name = LIFT_TYPES[type].name + ' ' + (S.lifts.filter(o => o.type === type).length + 1);
  for (let k = 0; k < PLACES.length; k++) {
    const cand = LIFT_TYPES[type].name + ' ' + PLACES[(h0 + k) % PLACES.length];
    if (!taken.has(cand)) { name = cand; break; }
  }
  const l = { id: S.nextId++, type, x1, y1, x2, y2, name, open: true, cost: c.cost };
  undoPush({ k: 'l+', l, c: c.cost, p: [idx(x1, y1), idx(x2, y2)].filter(i => S.piste[i]) });
  S.piste[idx(x1, y1)] = 0; S.piste[idx(x2, y2)] = 0;
  S.lifts.push(l);
  spend(c.cost);
  rebuildTileObj();
  navDirty = true;
  return l;
}

function placeCheck(type, x, y) {
  const B = BUILDINGS[type], i = idx(x, y);
  if (type === 'snowpark') { const bad = parkBad(x, y, PARK.seg[0]); return bad ? { ok: false, msg: bad } : S.money < B.cost ? { ok: false, msg: 'chýbajú peniaze' } : { ok: true }; }
  if (tileObj[i]) return { ok: false, msg: 'miesto je obsadené' };
  if (S.piste[i]) return { ok: false, msg: 'budova nemôže stáť na zjazdovke' };
  if (B.steep && slopeP[i] < B.steep) return { ok: false, msg: 'svah je tu príliš mierny, lavína sa tu neodtrhne' };
  if (B.near && Math.hypot(x - BASE.x, y - BASE.y) > B.near) return { ok: false, msg: 'musí stáť bližšie k dedine' };
  if (type !== 'parkovisko') for (const l of S.lifts) {
    if (distSeg(x + 0.5, y + 0.5, l.x1 + 0.5, l.y1 + 0.5, l.x2 + 0.5, l.y2 + 0.5) < 0.62) return { ok: false, msg: 'pod lanovkou sa stavať nedá' };
    if (inQueueZone(l, x + 0.5, y + 0.5, 0.3)) return { ok: false, msg: 'tu stojí rad na lanovku' };
  }
  if (S.money < B.cost) return { ok: false, msg: 'chýbajú peniaze' };
  return { ok: true };
}
function placeBuilding(type, x, y) {
  if (!placeCheck(type, x, y).ok) return null;
  const b = { id: S.nextId++, type, x, y, _occ: 0, _served: 0 };
  if (type === 'snowpark') parkInit(b);
  S.buildings.push(b);
  spend(BUILDINGS[type].cost);
  undoPush({ k: 'b+', b, c: BUILDINGS[type].cost });
  rebuildTileObj();
  navDirty = true;
  return b;
}

function removeLift(l) {
  S.lifts = S.lifts.filter(o => o !== l);
  for (const s of skiers) {
    if ((s.st === 'queue' || s.st === 'ride') && s.lift === l) walkDown(s, false);
  }
  const back = Math.round((l.cost || 0) * 0.3);
  S.money += back;
  rebuildTileObj();
  navDirty = true;
  return back;
}
function removeBuilding(b) {
  S.buildings = S.buildings.filter(o => o !== b);
  for (const s of skiers) {
    if (s.arg === b && (s.st === 'eat' || s.st === 'fun' || (s.st === 'walk' && (s.then === 'eat' || s.then === 'fun')))) resumeAfterFood(s);
  }
  if (isPark(b)) parkLeave(b);
  const back = Math.round((b.cost || BUILDINGS[b.type].cost) * 0.3);
  S.money += back;
  rebuildTileObj();
  navDirty = true;
  return back;
}
/* Vráti, čo sa zbúralo: 'piste', 'lift', 'building' alebo null. */
function demolishAt(x, y, pisteOnly) {
  const i = idx(x, y), o = tileObj[i];
  if (o) {
    if (pisteOnly) return null;
    if (o.k === 'v') { notify('warn', 'Dedinu zbúrať nemôžeš.'); return null; }
    const at = (o.k === 'l' ? S.lifts : S.buildings).indexOf(o.o), back = o.k === 'l' ? removeLift(o.o) : removeBuilding(o.o);
    undoPush(o.k === 'l' ? { k: 'l-', l: o.o, c: back, at } : { k: 'b-', b: o.o, c: back, at });
    if (o.k === 'l') { notify('info', o.o.name + ' je zbúraná, vrátilo sa ' + fmt(back) + '.'); return 'lift'; }
    notify('info', BUILDINGS[o.o.type].name + ': zbúrané, vrátilo sa ' + fmt(back) + '.');
    return 'building';
  }
  if (S.piste[i]) { S.piste[i] = 0; undoPush({ k: 'p-', t: [i], c: 0 }); navDirty = true; return 'piste'; }
  return null;
}

/* Modernizácia: objedná sa dnes, montéri začnú v noci. Termíny sú absolútne dni, takže opätovné načítanie hry nič neurýchli. */
const upCost = (l, k) => { const U = LIFT_UPS[l.type][k]; return Math.round((U.c + U.t * Math.hypot(l.x2 - l.x1, l.y2 - l.y1)) / 100) * 100; };
function upCheck(l, k) {
  const U = LIFT_UPS[l.type][k], cost = upCost(l, k);
  if (liftHas(l, k)) return { ok: false, done: true, cost };
  if (l.work) return { ok: false, cost, msg: l.work.k === k ? 'objednané' : 'najprv sa dokončí ' + LIFT_UPS[l.type][l.work.k].n.toLowerCase() };
  if (U.need && !liftHas(l, U.need)) return { ok: false, cost, msg: 'najprv treba ' + LIFT_UPS[l.type][U.need].n.toLowerCase() };
  if (S.money < cost) return { ok: false, cost, msg: 'chýbajú peniaze' };
  return { ok: true, cost };
}
function upgradeLift(l, k) {
  const c = upCheck(l, k);
  if (!c.ok) return false;
  const d = evDay();
  l.work = { k, s: S.su ? S.season - 1 : S.season, from: d + 1, done: d + 1 + LIFT_UPS[l.type][k].days };
  l.cost = (l.cost || 0) + c.cost;
  spend(c.cost);
  undoPush({ k: 'up', l, key: k, c: c.cost });
  panelDirty = true;
  return true;
}
/* Ráno: hotové vylepšenia začnú platiť, pri dlhšej prestavbe lanovka stojí. V lete sa dokončí všetko. */
function liftWorks() {
  const d = evDay();
  for (const l of S.lifts) {
    const w = l.work;
    if (!w) continue;
    if (d >= w.done || S.season > w.s) {
      (l.up = l.up || []).push(w.k);
      if (w.on) l.open = w.was;
      delete l.work;
      notify('upgraded', { l, n: LIFT_UPS[l.type][w.k].n });
    } else if (d >= w.from && !w.on) { w.on = true; w.was = l.open; l.open = false; }
  }
}

function setLiftOpen(l, on) {
  if (l.work && l.work.on) return;                 // počas prestavby sa otvoriť nedá
  l.open = on;
  if (!on) for (const s of l._queue.splice(0)) atNodeNear(s);
  navDirty = true;
}

function setMaint(n) { S.maint = clamp(n, 0, ECON.maint.length - 1); panelDirty = true; }

const LOAN_STEP = 10000;
/* Banka požičiava podľa hodnoty strediska. */
function loanMax() {
  let assets = 0;
  for (const l of S.lifts) assets += l.cost || 0;
  for (const b of S.buildings) assets += b.cost || BUILDINGS[b.type].cost;
  assets += projPaid();
  return Math.min(ECON.loanCap, Math.floor((ECON.loanBase + ECON.loanShare * assets) / LOAN_STEP) * LOAN_STEP);
}
/* Kampaň stojí necelú polovicu toho, čo môže priniesť, ak je pre nových hostí miesto. */
function marketingCost() {
  const st = RS;
  const pot = (18 + 1.7 * Math.pow(st.openN, 0.9) + 6 * st.liftScore + 18 * st.variety) * (0.3 + S.rep / 100 * 1.2);
  return Math.max(500, Math.round(0.45 * ECON.marketingBoost * pot * st.fair * ECON.marketingDays / 100) * 100);
}
function takeLoan() {
  if (S.loan + LOAN_STEP > loanMax()) return false;
  S.loan += LOAN_STEP; S.money += LOAN_STEP;
  return true;
}
function repayLoan() {
  if (S.loan <= 0 || S.money < LOAN_STEP) return false;
  S.loan -= LOAN_STEP; S.money -= LOAN_STEP;
  return true;
}
function startMarketing() {
  const c = marketingCost();
  if (S.marketing > 0 || S.money < c) return false;
  addExp('marketing', c);
  S.marketing = ECON.marketingDays;
  return true;
}

/* ---------- Nová hra ---------- */

/* Dá sa na čerstvej hore zísť po prvej zjazdovke od vleku až do dediny? */
function mapOk() {
  for (let y = 18; y < 25; y++) if (elev[idx(25, y + 1)] > elev[idx(25, y)] + EPS) return false;
  return true;
}
/* Náhodná hora daného druhu, na ktorej sa hra dá začať. */
function pickSeed(m) {
  let sd = 0;
  for (let k = 0; k < 60; k++) { sd = 1 + Math.floor(Math.random() * 9000); genWorld(sd, m); if (mapOk()) break; }
  return sd;
}

/* Scenáre sú postavené na pôvodnej hore, výber hory platí len pre voľnú hru. */
function newGame(sd, sc, m) {
  if (sc || !MOUNTAINS[m]) m = 'dolina';
  for (let tries = 0; tries < 40; tries++, sd++) {
    genWorld(sd, m);
    S = blankState(sd, m);
    /* Dedina začína s jedným vlekom a krátkou zjazdovkou. */
    S.lifts.push({ id: S.nextId++, type: 'vlek', x1: 26, y1: 25, x2: 26, y2: 18, name: 'Vlek Lúčky', open: true, cost: 8200 });
    for (let y = 17; y <= 25; y++) { S.piste[idx(24, y)] = 1; S.piste[idx(25, y)] = 1; }
    rebuildTileObj();
    startDay();
    if (!S.lifts[0]._usable || !S.lifts[0]._routes.some(r => r.to === 0)) continue;
    if (!sc) break;
    if (scSetup(sc) && S.lifts.every(l => l._usable && l._acc)) { startDay(); break; }
  }
  return S;
}

function adopt(d) {
  S = d;
  if (S.maint == null) S.maint = 1;
  if (!S.ev) S.ev = Object.assign(blankEvents(), { next: evDay() + 1 });     // hra uložená pred udalosťami
  if (!S.team) S.team = blankTeam();             // hra uložená pred zamestnancami
  if (!S.av) S.av = blankAv();                   // hra uložená pred lavínami
  if (!S.rd) S.rd = blankRd();                   // hra uložená pred vlastnou jazdou
  if (!S.md) S.md = blankMedals();               // hra uložená pred medailami
  if (!S.pj) S.pj = blankProj();                 // hra uložená pred veľkými projektmi
  if (!S.years) S.years = statFromHist();        // hra uložená pred ročným prehľadom
  if (S.vil == null) { S.vil = vilCatch(); S.vilNext = 0; }
  if (!MOUNTAINS[S.mt]) S.mt = 'dolina';         // hra uložená pred výberom hory
  genWorld(S.seed, S.mt);
  rebuildTileObj();
  startDay();
}
