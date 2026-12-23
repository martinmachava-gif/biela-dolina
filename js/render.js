'use strict';
/* Biela dolina: kreslenie mapy.
   Terén sa počíta do malého obrázka, stavby a les idú do pomocného plátna,
   pohyblivé veci, svetlo a počasie sa kreslia každý snímok. */

const cv = document.getElementById('map');
/* S knižnicou three.js a WebGL sa mapa kreslí v 3D (render3d.js); inak ostáva plochá mapa. */
let bakeShade = true;      // tiene namaľované v podklade; v 3D ich nahradia skutočné
const MODE3D = (() => {
  try {
    if (typeof THREE === 'undefined') return false;
    const t = document.createElement('canvas');
    return !!(t.getContext('webgl2') || t.getContext('webgl'));
  } catch (e) { return false; }
})();
const ctx = MODE3D ? null : cv.getContext('2d');
const GS = 48;                                    // pixely textúry zeme na dlaždicu v 3D
const inst = { trees: [], rocks: [], ver: 0 };    // čo má 3D scéna postaviť: stromy [x, y, výška], skaly [x, y, výška, tvar]
const bg = document.createElement('canvas'), bctx = bg.getContext('2d');
const pcv = document.createElement('canvas'), pctx = pcv.getContext('2d');   // vrstva zjazdoviek
const TR = 8;                                     // vzorky terénu na dlaždicu
const tcv = document.createElement('canvas');
tcv.width = W * TR; tcv.height = H * TR;
const tctx = tcv.getContext('2d');
let SC = 24;                                      // pixely plátna na dlaždicu
let tcache = null;
const DIFFC = ['#1d6fd6', '#d93a2b', '#14171c'];
const DIFFN = ['modrá', 'červená', 'čierna'];
const SHADE = 'rgba(24,40,90,.24)';               // tieň na snehu
const LIFT_H = { vlek: 0.1, sedacka: 0.42, kabinka: 0.6 };   // výška lana nad zemou v dlaždiciach
const CARS = ['#c8322e', '#2f5fb8', '#eceef1', '#2b2f38', '#d9a521', '#6f7c8c'];
const flakes = [];
let REG = false;        // true, keď sa kreslí mapa: okná, komíny a parkovacie miesta sa zapisujú
let lights = [];        // okná [x, y, w, h], za súmraku sa rozsvietia
let glows = [];         // žiara [x, y, polomer]
let chimneys = [];      // komíny [x, y]
let carSlots = [];      // parkovacie miesta [x, y, w, h, farba]
let mapLayer = '';       // farebná mapa nad terénom: '', 'snow', 'use' alebo 'mood'
let animT = 0;          // skutočný čas v sekundách, poháňa dym a oblaky

/* ---------- Textúry ---------- */

/* Šum, ktorý na seba nadväzuje na okrajoch, aby sa dal dláždiť. */
function tileNoise(u, v, cells, sd) {
  const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash2(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, sd);
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function makeCloudTex(r, g, b, lo, hi) {
  const n = 192, t = document.createElement('canvas');
  t.width = t.height = n;
  const c = t.getContext('2d'), img = c.createImageData(n, n), d = img.data;
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) {
    const u = x / n, v = y / n;
    const q = 0.55 * tileNoise(u, v, 3, 901) + 0.3 * tileNoise(u, v, 6, 902) + 0.15 * tileNoise(u, v, 12, 903);
    let a = clamp((q - lo) / (hi - lo), 0, 1);
    a = a * a * (3 - 2 * a);
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a * 255;
  }
  c.putImageData(img, 0, 0);
  return t;
}
const cloudTex = makeCloudTex(22, 36, 84, 0.47, 0.68);     // tiene oblakov
const fogTex = makeCloudTex(232, 238, 246, 0.36, 0.66);    // chuchvalce hmly
const glowTex = (() => {
  const t = document.createElement('canvas');
  t.width = t.height = 64;
  const c = t.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,214,130,.6)'); g.addColorStop(0.35, 'rgba(255,180,90,.22)'); g.addColorStop(1, 'rgba(255,160,70,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return t;
})();
const grainTex = (() => {
  const n = 128, t = document.createElement('canvas');
  t.width = t.height = n;
  const c = t.getContext('2d'), img = c.createImageData(n, n), d = img.data;
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) {
    const q = hash2(x, y, 4242);
    if (q > 0.5) { d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = (q - 0.5) * 50; }
    else { d[o] = 30; d[o + 1] = 50; d[o + 2] = 100; d[o + 3] = (0.5 - q) * 34; }
  }
  c.putImageData(img, 0, 0);
  return t;
})();

/* ---------- Terén ---------- */

function buildTerrainCache() {
  const RW = W * TR, RH = H * TR, n = RW * RH;
  const e = new Float32Array(n), li = new Float32Array(n), shd = new Float32Array(n), g = new Uint8Array(n), nz = new Uint8Array(n);
  for (let py = 0, p = 0; py < RH; py++) for (let px = 0; px < RW; px++, p++) {
    const x = (px + 0.5) / TR, y = (py + 0.5) / TR, ev = elevAt(x, y);
    e[p] = ev;
    g[p] = groundAt(x, y, ev);
    nz[p] = 255 * (0.6 * vnoise(x * 1.9, y * 1.9, seed + 301) + 0.4 * vnoise(x * 5.3, y * 5.3, seed + 302));
  }
  /* sklon voči svetlu zľava zhora a vrhnuté tiene hrebeňov */
  const lx = -0.82, ly = -0.57, rise = 0.042;
  for (let py = 0, p = 0; py < RH; py++) for (let px = 0; px < RW; px++, p++) {
    const xl = px > 0 ? p - 1 : p, xr = px < RW - 1 ? p + 1 : p, yu = py > 0 ? p - RW : p, yd = py < RH - 1 ? p + RW : p;
    const gx = (e[xr] - e[xl]) * TR / (xr - xl), gy = (e[yd] - e[yu]) * TR / ((yd - yu) / RW);
    li[p] = clamp(gx * 11 + (gy + 0.04) * 7.5, -1, 1);
    const h0 = e[p];
    let m = 0;
    for (let k = 1; k <= 20; k++) {
      const dd = k * 0.5, qx = Math.round(px + lx * dd * TR), qy = Math.round(py + ly * dd * TR);
      if (qx < 0 || qy < 0) break;
      const ex = e[qy * RW + qx] - h0 - rise * dd;
      if (ex > m) m = ex;
    }
    shd[p] = clamp(m / 0.022, 0, 1);
  }
  /* okraj skalného poľa sa rozmaže, aby neostal hranatý */
  const rk = new Float32Array(n), tmp = new Float32Array(n), B = 4;
  for (let py = 0, p = 0; py < RH; py++) for (let px = 0; px < RW; px++, p++) {
    let a = 0, cnt = 0;
    for (let q = Math.max(0, px - B); q <= Math.min(RW - 1, px + B); q++) { a += g[py * RW + q] === 2 ? 1 : 0; cnt++; }
    tmp[p] = a / cnt;
  }
  for (let py = 0, p = 0; py < RH; py++) for (let px = 0; px < RW; px++, p++) {
    let a = 0, cnt = 0;
    for (let q = Math.max(0, py - B); q <= Math.min(RH - 1, py + B); q++) { a += tmp[q * RW + px]; cnt++; }
    rk[p] = a / cnt;
  }
  tcache = { key: worldKey(), e, li, shd, g, nz, rk };
}

/* Farba jedného bodu terénu: zem, sneh podľa hĺbky a svetla, vrhnutý tieň. Výsledok je v TC. */
const TC = [0, 0, 0];
function terrColor(ev, L, k, n, sd, rock) {
  if (MODE3D) { L = 0.62 + L * 0.38; sd *= 0.25; }                    // v 3D svieti slnko naživo, v podklade ostane len náznak
  /* holá zem: lúka, lesná pôda, skala */
  let r, gg, b;
  if (k === 1) { r = 60 + 22 * n; gg = 86 + 22 * n; b = 66 + 12 * n; }
  else { r = 132 + 26 * n; gg = 142 + 16 * n; b = 92 + 14 * n; }
  if (S.su) {                                                      // leto: sýta tráva, k hrebeňu redšia a žltšia
    if (k === 1) { r = 46 + 24 * n; gg = 84 + 28 * n; b = 44 + 14 * n; }
    else { r = lerp(92, 134, ev) + 34 * n; gg = lerp(142, 146, ev) + 26 * n; b = lerp(58, 78, ev) + 16 * n; }
  }
  if (rock > 0) { const v = 0.86 + 0.34 * n; r = lerp(r, 128 * v, rock); gg = lerp(gg, 131 * v, rock); b = lerp(b, 145 * v, rock); }
  const lit = 0.8 + 0.3 * L;
  r *= lit; gg *= lit; b *= lit;
  /* sneh: na okrajoch sa trhá do fľakov, skaly ho držia horšie */
  let cover = clamp((S.snow * (0.35 + ev) - 3) / 24 + (n - 0.5) * 0.3, 0, 1);
  if (rock > 0) cover = clamp(cover * (1 - 0.1 * rock) - (1 - n) * 0.3 * rock, 0, 1);
  cover = cover * cover * (3 - 2 * cover);
  const t = 0.5 + 0.5 * L;
  let sr, sg, sb;
  if (t < 0.5) { const q = t * 2; sr = lerp(150, 220, q); sg = lerp(176, 231, q); sb = lerp(222, 247, q); }
  else { const q = t * 2 - 1; sr = lerp(220, 253, q); sg = lerp(231, 254, q); sb = lerp(247, 255, q); }
  if (k === 1) { sr *= 0.93; sg *= 0.95; sb *= 0.97; }
  r = lerp(r, sr, cover); gg = lerp(gg, sg, cover); b = lerp(b, sb, cover);
  /* vrhnutý tieň je modrý */
  r *= 1 - 0.3 * sd; gg *= 1 - 0.21 * sd; b *= 1 - 0.08 * sd;
  TC[0] = r; TC[1] = gg; TC[2] = b;
}

function renderTerrain() {
  terrainDirty = false;
  if (!tcache || tcache.key !== worldKey()) buildTerrainCache();
  const RW = W * TR, RH = H * TR, img = tctx.createImageData(RW, RH), d = img.data;
  const { e, li, shd, g, nz, rk } = tcache;
  for (let p = 0, o = 0; p < RW * RH; p++, o += 4) {
    const ev = e[p], L = li[p], k = g[p], n = nz[p] / 255, sd = shd[p];
    terrColor(ev, L, k, n, sd, rk[p]);
    let r = TC[0], gg = TC[1], b = TC[2];
    const c = ev * 16, fr = Math.abs(c - Math.round(c));
    if (!MODE3D && fr < 0.05 && ev > 0.03) { r *= 0.92; gg *= 0.94; b *= 0.97; }          // vrstevnice
    d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  staticDirty = true;
}

/* ---------- Stavby ---------- */

function win(c, x, y, w, h) {
  c.fillStyle = '#4b6587'; c.fillRect(x, y, w, h);
  if (REG) { lights.push([x, y, w, h]); glows.push([x + w / 2, y + h / 2, SC * 0.55]); }
}
function chimney(c, x, y, s) {
  c.fillStyle = '#5c4b45'; c.fillRect(x - s * 0.045, y - s * 0.15, s * 0.09, s * 0.17);
  if (!S.su) { c.fillStyle = '#fff'; c.fillRect(x - s * 0.06, y - s * 0.18, s * 0.12, s * 0.045); }
  if (REG && !S.su) chimneys.push([x, y - s * 0.2]);
}
/* Tieň hranatej stavby: padá vpravo dole. zh je výška v pixeloch. */
function boxShadow(c, x0, x1, by, zh) {
  if (MODE3D && !bakeShade) return;            // v 3D vrhá tieň slnko
  const k = 0.62, q = 0.45;
  c.fillStyle = SHADE;
  c.beginPath();
  c.moveTo(x0, by); c.lineTo(x1, by); c.lineTo(x1, by - zh * 0.2);
  c.lineTo(x1 + zh * k, by - zh * 0.2 + zh * k * q); c.lineTo(x1 + zh * k, by + zh * k * q); c.lineTo(x0 + zh * k, by + zh * k * q);
  c.closePath(); c.fill();
}
function drawHouse(c, cx, by, w, h, wall, roof, s) {
  const rh = w * 0.45, ax = cx, ay = by - h - rh, e = s * 0.06;
  boxShadow(c, cx - w / 2, cx + w / 2, by, h + rh * 0.55);
  c.fillStyle = wall;
  c.fillRect(cx - w / 2, by - h, w, h);
  c.fillStyle = 'rgba(30,24,40,.16)';
  c.fillRect(cx + w * 0.22, by - h, w * 0.28, h);                      // odvrátená strana steny
  c.fillStyle = roof;
  c.beginPath();
  c.moveTo(cx - w / 2 - e, by - h); c.lineTo(ax, ay); c.lineTo(cx + w / 2 + e, by - h);
  c.closePath(); c.fill();
  if (S.su) return;
  /* sneh na streche */
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(ax, ay - s * 0.02);
  c.lineTo(lerp(ax, cx - w / 2 - e, 0.72), lerp(ay, by - h, 0.72));
  c.lineTo(lerp(ax, cx - w / 2 - e, 0.4), lerp(ay, by - h, 0.62));
  c.lineTo(ax, lerp(ay, by - h, 0.42));
  c.lineTo(lerp(ax, cx + w / 2 + e, 0.4), lerp(ay, by - h, 0.62));
  c.lineTo(lerp(ax, cx + w / 2 + e, 0.72), lerp(ay, by - h, 0.72));
  c.closePath(); c.fill();
  c.strokeStyle = '#fff'; c.lineWidth = Math.max(1, s * 0.06); c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(cx - w / 2 - e, by - h); c.lineTo(ax, ay); c.lineTo(cx + w / 2 + e, by - h);
  c.stroke();
}

/* (cx, by) je stred spodnej hrany, s je veľkosť dlaždice v pixeloch. */
function drawBuilding(c, type, cx, by, s) {
  switch (type) {
    case 'bufet':
      drawHouse(c, cx, by, s * 0.62, s * 0.3, '#f6d57a', '#9a4e2c', s);
      win(c, cx - s * 0.2, by - s * 0.21, s * 0.4, s * 0.11);
      c.fillStyle = '#d93a2b'; c.fillRect(cx - s * 0.25, by - s * 0.26, s * 0.5, s * 0.055);     // markíza
      c.fillStyle = '#fff';
      for (let q = 0; q < 3; q++) c.fillRect(cx - s * 0.25 + (q * 2 + 1) * s * 0.071, by - s * 0.26, s * 0.071, s * 0.055);
      c.fillStyle = '#7a5332'; c.fillRect(cx - s * 0.23, by - s * 0.1, s * 0.46, s * 0.035);     // pult
      break;
    case 'koliba':
      drawHouse(c, cx, by, s * 0.88, s * 0.34, '#8a5a3a', '#4b3024', s);
      c.strokeStyle = 'rgba(40,22,12,.45)'; c.lineWidth = Math.max(1, s * 0.025);
      c.beginPath();
      for (let q = 1; q < 4; q++) { c.moveTo(cx - s * 0.44, by - q * s * 0.085); c.lineTo(cx + s * 0.44, by - q * s * 0.085); }
      c.stroke();
      win(c, cx - s * 0.32, by - s * 0.26, s * 0.16, s * 0.13);
      win(c, cx + s * 0.16, by - s * 0.26, s * 0.16, s * 0.13);
      c.fillStyle = '#3a241a'; c.fillRect(cx - s * 0.07, by - s * 0.24, s * 0.14, s * 0.24);
      chimney(c, cx + s * 0.22, by - s * 0.5, s);
      break;
    case 'pozicovna':
      drawHouse(c, cx, by, s * 0.72, s * 0.32, '#e8eef5', '#2b6fd0', s);
      win(c, cx - s * 0.29, by - s * 0.25, s * 0.17, s * 0.14);
      c.strokeStyle = '#d93a2b'; c.lineWidth = Math.max(1, s * 0.06); c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx + s * 0.02, by - s * 0.03); c.lineTo(cx + s * 0.22, by - s * 0.29);
      c.moveTo(cx + s * 0.26, by - s * 0.03); c.lineTo(cx + s * 0.06, by - s * 0.29);
      c.stroke();
      c.lineCap = 'butt';
      break;
    case 'parkovisko': {
      const x0 = cx - s * 0.44, y0 = by - s * 0.8;
      c.fillStyle = S.su ? '#7fa354' : '#eef3f9'; c.fillRect(x0 - s * 0.03, y0 - s * 0.03, s * 0.94, s * 0.84);      // snehový val
      c.fillStyle = '#525d6e'; c.fillRect(x0, y0, s * 0.88, s * 0.78);
      c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = Math.max(1, s * 0.025);
      c.beginPath();
      for (let q = 1; q < 4; q++) {
        c.moveTo(x0 + q * s * 0.22, y0 + s * 0.03); c.lineTo(x0 + q * s * 0.22, y0 + s * 0.33);
        c.moveTo(x0 + q * s * 0.22, y0 + s * 0.45); c.lineTo(x0 + q * s * 0.22, y0 + s * 0.75);
      }
      c.stroke();
      if (REG) {
        for (let r = 0; r < 2; r++) for (let q = 0; q < 4; q++) carSlots.push([x0 + q * s * 0.22 + s * 0.04, y0 + s * 0.05 + r * s * 0.42, s * 0.14, s * 0.26]);
      } else {
        /* ikona v ponuke: pár áut, nech je jasné, čo to je */
        const demo = [[0, 0, 0], [2, 0, 1], [1, 1, 3], [3, 1, 4]];
        for (const [q, r, ci] of demo) { c.fillStyle = CARS[ci]; c.fillRect(x0 + q * s * 0.22 + s * 0.04, y0 + s * 0.05 + r * s * 0.42, s * 0.14, s * 0.26); }
      }
      if (MODE3D && REG) break;
      c.fillStyle = '#2b6fd0'; c.fillRect(cx + s * 0.27, by - s * 1.0, s * 0.2, s * 0.2);
      c.fillStyle = '#fff'; c.font = `800 ${Math.round(s * 0.19)}px "Sofia Sans Condensed","Arial Narrow",sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('P', cx + s * 0.37, by - s * 0.89);
      break;
    }
    case 'hotel': {
      const w = s * 0.78, h = s * 0.9;
      boxShadow(c, cx - w / 2, cx + w / 2, by, h);
      c.fillStyle = '#f1e9da'; c.fillRect(cx - w / 2, by - h, w, h);
      c.fillStyle = 'rgba(30,24,40,.13)'; c.fillRect(cx + w * 0.26, by - h, w * 0.24, h);
      c.fillStyle = '#a3362e';
      c.beginPath();
      c.moveTo(cx - w / 2 - s * 0.06, by - h); c.lineTo(cx - w * 0.3, by - h - s * 0.2); c.lineTo(cx + w * 0.3, by - h - s * 0.2); c.lineTo(cx + w / 2 + s * 0.06, by - h);
      c.closePath(); c.fill();
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(cx - w * 0.42, by - h - s * 0.08); c.lineTo(cx - w * 0.3, by - h - s * 0.22); c.lineTo(cx + w * 0.3, by - h - s * 0.22); c.lineTo(cx + w * 0.42, by - h - s * 0.08);
      c.lineTo(cx + w * 0.2, by - h - s * 0.13); c.lineTo(cx, by - h - s * 0.09); c.lineTo(cx - w * 0.2, by - h - s * 0.13);
      c.closePath(); c.fill();
      for (let r = 0; r < 3; r++) {
        for (let q = 0; q < 3; q++) if (!(r === 2 && q === 1)) win(c, cx - s * 0.29 + q * s * 0.22, by - s * 0.8 + r * s * 0.26, s * 0.13, s * 0.14);
        if (r < 2) { c.fillStyle = '#7a5a42'; c.fillRect(cx - w / 2, by - s * 0.64 + r * s * 0.26, w, s * 0.03); }           // balkóny
      }
      c.fillStyle = '#5a3a2a'; c.fillRect(cx - s * 0.08, by - s * 0.24, s * 0.16, s * 0.24);
      chimney(c, cx + s * 0.2, by - h - s * 0.2, s);
      break;
    }
    case 'delo':
      c.fillStyle = SHADE;
      c.beginPath(); c.ellipse(cx + s * 0.16, by - s * 0.02, s * 0.3, s * 0.09, 0.3, 0, 6.3); c.fill();
      c.strokeStyle = '#2a3442'; c.lineWidth = Math.max(1, s * 0.06);
      c.beginPath();
      c.moveTo(cx, by - s * 0.42); c.lineTo(cx - s * 0.18, by - s * 0.06);
      c.moveTo(cx, by - s * 0.42); c.lineTo(cx + s * 0.18, by - s * 0.06);
      c.stroke();
      c.fillStyle = '#ffc41a';
      c.beginPath(); c.ellipse(cx + s * 0.03, by - s * 0.5, s * 0.22, s * 0.15, -0.5, 0, 6.3); c.fill();
      c.fillStyle = '#2a3442';
      c.beginPath(); c.ellipse(cx + s * 0.16, by - s * 0.58, s * 0.07, s * 0.12, -0.5, 0, 6.3); c.fill();
      break;
    case 'snowpark':
      c.fillStyle = '#e9f1fa'; c.strokeStyle = '#2b6fe0'; c.lineWidth = Math.max(1, s * 0.05);
      c.beginPath(); c.moveTo(cx - s * 0.44, by - s * 0.05); c.quadraticCurveTo(cx - s * 0.05, by - s * 0.08, cx + s * 0.08, by - s * 0.42); c.lineTo(cx + s * 0.16, by - s * 0.05); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#f0702c'; c.lineWidth = Math.max(1, s * 0.07);
      c.beginPath(); c.moveTo(cx + s * 0.2, by - s * 0.24); c.lineTo(cx + s * 0.46, by - s * 0.24); c.moveTo(cx + s * 0.26, by - s * 0.24); c.lineTo(cx + s * 0.26, by - s * 0.04); c.moveTo(cx + s * 0.4, by - s * 0.24); c.lineTo(cx + s * 0.4, by - s * 0.04); c.stroke();
      break;
    case 'zabrana':
      c.strokeStyle = '#7a4a2a'; c.lineWidth = Math.max(1, s * 0.06);
      for (const q of [0.62, 0.2]) {
        c.beginPath();
        for (let k = 0; k < 4; k++) { const x = cx - s * 0.36 + k * s * 0.24; c.moveTo(x, by - s * q); c.lineTo(x + s * 0.06, by - s * (q + 0.26)); }
        for (const h of [0.08, 0.16, 0.24]) { c.moveTo(cx - s * 0.42, by - s * (q + h)); c.lineTo(cx + s * 0.44, by - s * (q + h)); }
        c.stroke();
      }
      break;
    case 'svetlo':
      c.fillStyle = SHADE;
      c.beginPath(); c.ellipse(cx + s * 0.14, by - s * 0.02, s * 0.2, s * 0.06, 0.3, 0, 6.3); c.fill();
      c.strokeStyle = '#59636f'; c.lineWidth = Math.max(1, s * 0.07);
      c.beginPath(); c.moveTo(cx, by - s * 0.04); c.lineTo(cx, by - s * 0.92); c.stroke();
      c.fillStyle = '#2a3442'; c.fillRect(cx - s * 0.3, by - s * 0.98, s * 0.6, s * 0.1);
      c.fillStyle = '#ffe9a8';
      c.fillRect(cx - s * 0.28, by - s * 0.9, s * 0.2, s * 0.08); c.fillRect(cx + s * 0.08, by - s * 0.9, s * 0.2, s * 0.08);
      break;
    case 'ratrak':
      boxShadow(c, cx - s * 0.44, cx + s * 0.44, by, s * 0.5);
      c.fillStyle = '#c9d1dc'; c.fillRect(cx - s * 0.44, by - s * 0.5, s * 0.88, s * 0.5);
      c.fillStyle = 'rgba(30,24,40,.14)'; c.fillRect(cx + s * 0.22, by - s * 0.5, s * 0.22, s * 0.5);
      c.fillStyle = '#fff'; c.fillRect(cx - s * 0.47, by - s * 0.58, s * 0.94, s * 0.1);
      c.fillStyle = '#39424f'; c.fillRect(cx - s * 0.34, by - s * 0.4, s * 0.68, s * 0.4);          // brána garáže
      c.fillStyle = '#d23a2e'; c.fillRect(cx - s * 0.26, by - s * 0.3, s * 0.42, s * 0.18);         // ratrak
      c.fillStyle = '#9fd0ea'; c.fillRect(cx - s * 0.02, by - s * 0.28, s * 0.15, s * 0.09);
      c.fillStyle = '#20252d'; c.fillRect(cx - s * 0.3, by - s * 0.12, s * 0.52, s * 0.1);
      c.fillStyle = '#b9c2cf'; c.fillRect(cx - s * 0.36, by - s * 0.07, s * 0.08, s * 0.05);        // radlica
      break;
    case 'bikepark': {
      drawHouse(c, cx - s * 0.12, by - s * 0.1, s * 0.56, s * 0.28, '#f3efe6', '#2b3a4a', s);
      c.fillStyle = '#ff7a1a'; c.fillRect(cx - s * 0.36, by - s * 0.36, s * 0.48, s * 0.07);
      c.fillStyle = '#8a5a33';                                       // skokanský mostík
      c.beginPath(); c.moveTo(cx + s * 0.1, by); c.quadraticCurveTo(cx + s * 0.36, by, cx + s * 0.44, by - s * 0.3); c.lineTo(cx + s * 0.44, by); c.closePath(); c.fill();
      c.strokeStyle = '#1d2530'; c.lineWidth = Math.max(1, s * 0.04);
      c.beginPath(); for (const q of [-0.3, -0.06]) { c.moveTo(cx + (q + 0.08) * s, by - s * 0.08); c.arc(cx + q * s, by - s * 0.08, s * 0.08, 0, 6.3); } c.stroke();
      c.strokeStyle = '#d93a2b';
      c.beginPath(); c.moveTo(cx - s * 0.3, by - s * 0.08); c.lineTo(cx - s * 0.22, by - s * 0.2); c.lineTo(cx - s * 0.1, by - s * 0.2); c.lineTo(cx - s * 0.06, by - s * 0.08); c.moveTo(cx - s * 0.22, by - s * 0.2); c.lineTo(cx - s * 0.17, by - s * 0.08); c.lineTo(cx - s * 0.1, by - s * 0.2); c.stroke();
      break;
    }
    case 'vyhliadka': {
      boxShadow(c, cx - s * 0.2, cx + s * 0.2, by, s * 0.8);
      c.strokeStyle = '#7a5332'; c.lineWidth = Math.max(1, s * 0.055);
      c.beginPath();
      for (const q of [-1, 1]) { c.moveTo(cx + q * s * 0.27, by); c.lineTo(cx + q * s * 0.17, by - s * 0.98); }
      c.moveTo(cx - s * 0.26, by - s * 0.08); c.lineTo(cx + s * 0.22, by - s * 0.42); c.lineTo(cx - s * 0.2, by - s * 0.7); c.stroke();
      c.fillStyle = '#a87443'; c.fillRect(cx - s * 0.3, by - s * 0.76, s * 0.6, s * 0.06);
      c.fillStyle = '#8a5a33'; c.fillRect(cx - s * 0.3, by - s * 0.88, s * 0.6, s * 0.035);
      c.fillStyle = S.su ? '#4b3024' : '#eef3f9';
      c.beginPath(); c.moveTo(cx - s * 0.32, by - s * 0.98); c.lineTo(cx, by - s * 1.2); c.lineTo(cx + s * 0.32, by - s * 0.98); c.closePath(); c.fill();
      break;
    }
    case 'lanpark':
      boxShadow(c, cx - s * 0.4, cx + s * 0.4, by, s * 0.35);
      c.fillStyle = '#7a5332'; for (const q of [-0.4, -0.03, 0.34]) c.fillRect(cx + q * s, by - s * 0.86, s * 0.07, s * 0.86);
      c.fillStyle = '#c98b4b'; for (const [q, y] of [[-0.365, 0.4], [0.005, 0.56], [0.375, 0.4]]) c.fillRect(cx + (q - 0.1) * s, by - y * s, s * 0.2, s * 0.05);
      c.strokeStyle = '#e39a12'; c.lineWidth = Math.max(1, s * 0.035);
      c.beginPath(); c.moveTo(cx - s * 0.36, by - s * 0.4); c.quadraticCurveTo(cx - s * 0.18, by - s * 0.34, cx, by - s * 0.55); c.quadraticCurveTo(cx + s * 0.2, by - s * 0.32, cx + s * 0.37, by - s * 0.4); c.stroke();
      c.strokeStyle = '#d93a2b'; c.beginPath(); c.moveTo(cx - s * 0.36, by - s * 0.62); c.lineTo(cx, by - s * 0.78); c.lineTo(cx + s * 0.37, by - s * 0.62); c.stroke();
      break;
    case 'skola':
      drawHouse(c, cx - s * 0.06, by, s * 0.66, s * 0.32, '#f4efe4', '#2f8f5b', s);
      win(c, cx - s * 0.32, by - s * 0.25, s * 0.16, s * 0.14);
      c.fillStyle = '#5a3a2a'; c.fillRect(cx - s * 0.02, by - s * 0.22, s * 0.13, s * 0.22);
      c.strokeStyle = '#2a3442'; c.lineWidth = Math.max(1, s * 0.05);
      c.beginPath(); c.moveTo(cx + s * 0.36, by - s * 0.02); c.lineTo(cx + s * 0.36, by - s * 0.82); c.stroke();
      c.fillStyle = '#d93a2b';
      c.beginPath(); c.moveTo(cx + s * 0.36, by - s * 0.82); c.lineTo(cx + s * 0.08, by - s * 0.71); c.lineTo(cx + s * 0.36, by - s * 0.6); c.closePath(); c.fill();
      break;
  }
}

/* ---------- Les a skaly ---------- */

/* Smrek v troch poschodiach; tvary sa zbierajú do ciest, aby sa celý rad vyfarbil naraz. */
const TIERS = [[0, 0.55, 0.4], [0.28, 0.8, 0.31], [0.56, 1, 0.21]];
function addTree(P, px, py, h, snowy) {
  P.sh.moveTo(px - h * 0.2, py); P.sh.lineTo(px + h * 0.22, py - h * 0.03); P.sh.lineTo(px + h * 0.72, py + h * 0.3); P.sh.lineTo(px + h * 0.5, py + h * 0.36); P.sh.closePath();
  for (const [b0, a0, w0] of TIERS) {
    const b = py - b0 * h, a = py - a0 * h, hw = w0 * h;
    P.dk.moveTo(px - hw, b); P.dk.lineTo(px, a); P.dk.lineTo(px + hw, b); P.dk.closePath();
    P.lt.moveTo(px - hw, b); P.lt.lineTo(px, a); P.lt.lineTo(px + hw * 0.1, b); P.lt.closePath();
    if (snowy) {
      P.sn.moveTo(px, a); P.sn.lineTo(px - hw * 0.72, lerp(a, b, 0.72)); P.sn.lineTo(px - hw * 0.1, lerp(a, b, 0.56)); P.sn.lineTo(px + hw * 0.34, lerp(a, b, 0.42)); P.sn.closePath();
    }
  }
}
function addRock(P, px, py, h, snowy, v) {
  const w = h * (0.62 + 0.2 * v), p1x = px - w * 0.12, p1y = py - h, p2x = px + w * 0.32, p2y = py - h * (0.5 + 0.2 * v), mx = px + w * 0.06;
  P.sh.moveTo(px - w * 0.5, py); P.sh.lineTo(px + w * 0.5, py); P.sh.lineTo(px + w * 0.5 + h * 0.6, py + h * 0.3); P.sh.lineTo(px + h * 0.3, py + h * 0.34); P.sh.closePath();
  P.rl.moveTo(px - w * 0.5, py); P.rl.lineTo(p1x, p1y); P.rl.lineTo(mx, py - h * 0.42); P.rl.lineTo(mx, py); P.rl.closePath();
  P.rd.moveTo(p1x, p1y); P.rd.lineTo(p2x, p2y); P.rd.lineTo(px + w * 0.5, py); P.rd.lineTo(mx, py); P.rd.lineTo(mx, py - h * 0.42); P.rd.closePath();
  if (snowy) {
    P.sn.moveTo(p1x, p1y); P.sn.lineTo(lerp(p1x, px - w * 0.5, 0.5), lerp(p1y, py, 0.5)); P.sn.lineTo(lerp(p1x, mx, 0.55), p1y + h * 0.3);
    P.sn.lineTo(mx, py - h * 0.5); P.sn.lineTo(lerp(p1x, p2x, 0.55), lerp(p1y, p2y, 0.55) + h * 0.14); P.sn.lineTo(p2x, p2y); P.sn.closePath();
  }
}

/* ---------- Dedina ---------- */

/* domy: [x, y spodnej hrany, šírka, výška steny, stena, strecha, komín] */
const VILLAGE = [
  [20.6, 26.95, 0.7, 0.36, '#efe6d2', '#8c3b2e', 1], [21.75, 26.8, 0.62, 0.34, '#f4ecdc', '#5d4636', 0],
  [23.0, 26.9, 0.78, 0.4, '#e9dcc3', '#7b3329', 1], [24.3, 26.85, 0.66, 0.34, '#f1e7d4', '#4c5564', 0],
  [20.9, 28.5, 0.74, 0.38, '#f0e4cc', '#6a4a39', 0], [22.2, 28.65, 0.66, 0.34, '#ece2cf', '#8c3b2e', 1],
  [24.2, 28.6, 0.8, 0.38, '#f3ead9', '#5d4636', 1]
];
const CHURCH = [23.25, 28.55];
const LAMPS = [];
for (let x = 1.6; x < W; x += 3.4) LAMPS.push(x);

function drawVillage(c) {
  const s = SC;
  /* cesta údolím so snehovými valmi */
  const bank = S.su ? '#86a95a' : '#eef3f9';
  c.fillStyle = bank; c.fillRect(0, 29.19 * s, W * s, 0.46 * s);
  c.fillStyle = '#5f6978'; c.fillRect(0, 29.25 * s, W * s, 0.34 * s);
  c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = Math.max(1, s * 0.035);
  c.setLineDash([s * 0.4, s * 0.4]);
  c.beginPath(); c.moveTo(0, 29.42 * s); c.lineTo(W * s, 29.42 * s); c.stroke();
  c.setLineDash([]);
  /* záchytné parkovisko pri ceste */
  c.fillStyle = bank; c.fillRect(25.05 * s, 28.9 * s, 7 * s, 0.36 * s);
  c.fillStyle = '#525d6e'; c.fillRect(25.1 * s, 28.94 * s, 6.9 * s, 0.31 * s);
  for (let q = 0; q < 18; q++) carSlots.push([(25.22 + q * 0.375) * s, 28.97 * s, 0.15 * s, 0.25 * s]);
  /* námestie */
  c.fillStyle = 'rgba(96,106,122,.5)';
  c.fillRect((BASE.x - 1.9) * s, (BASE.y - 0.75) * s, 4.8 * s, 0.5 * s);
  if (pN('dedina')) {                                                             // nové centrum: dlažba v oblúkoch
    c.fillStyle = '#b9ad9c'; c.fillRect(20.35 * s, 26.95 * s, 4.55 * s, 0.98 * s);
    c.strokeStyle = 'rgba(92,78,64,.45)'; c.lineWidth = Math.max(1, s * 0.018); c.beginPath();
    for (let y = 0; y < 7; y++) for (let x = 0; x < 30; x++) { const px = 20.35 + (x + (y % 2) * 0.5) * 0.15; if (px + 0.15 > 24.9) continue; c.moveTo(px * s, (27.09 + y * 0.14) * s); c.quadraticCurveTo((px + 0.075) * s, (26.99 + y * 0.14) * s, (px + 0.15) * s, (27.09 + y * 0.14) * s); }
    c.stroke();
    c.strokeStyle = '#8f8373'; c.lineWidth = s * 0.04; c.strokeRect(20.35 * s, 26.95 * s, 4.55 * s, 0.98 * s);
  }
  for (const [x, y, w, h, wall, roof, ch] of VILLAGE) {
    if (MODE3D) { boxShadow(c, (x - w / 2) * s, (x + w / 2) * s, (y - 0.05) * s, (h + w * 0.3) * s); continue; }
    drawHouse(c, x * s, y * s, w * s, h * s, wall, roof, s);
    win(c, (x - w * 0.3) * s, (y - h * 0.72) * s, w * 0.2 * s, h * 0.42 * s);
    win(c, (x + w * 0.1) * s, (y - h * 0.72) * s, w * 0.2 * s, h * 0.42 * s);
    if (ch) chimney(c, (x + w * 0.24) * s, (y - h - w * 0.2) * s, s);
  }
  if (MODE3D) { boxShadow(c, (CHURCH[0] - 0.3) * s, (CHURCH[0] + 0.3) * s, (CHURCH[1] - 0.05) * s, s * 0.9); return; }
  /* kostolík */
  const kx = CHURCH[0] * s, ky = CHURCH[1] * s;
  drawHouse(c, kx, ky, 0.6 * s, 0.4 * s, '#fbf7ee', '#7b3329', s);
  c.fillStyle = '#fbf7ee'; c.fillRect(kx + 0.12 * s, ky - 0.95 * s, 0.22 * s, 0.95 * s);
  c.fillStyle = 'rgba(30,24,40,.14)'; c.fillRect(kx + 0.27 * s, ky - 0.95 * s, 0.07 * s, 0.95 * s);
  win(c, kx + 0.19 * s, ky - 0.8 * s, 0.08 * s, 0.16 * s);
  c.fillStyle = '#7b3329';
  c.beginPath(); c.moveTo(kx + 0.08 * s, ky - 0.95 * s); c.lineTo(kx + 0.23 * s, ky - 1.3 * s); c.lineTo(kx + 0.38 * s, ky - 0.95 * s); c.closePath(); c.fill();
  c.fillStyle = S.su ? '#7b3329' : '#fff';
  c.beginPath(); c.moveTo(kx + 0.23 * s, ky - 1.32 * s); c.lineTo(kx + 0.13 * s, ky - 1.08 * s); c.lineTo(kx + 0.23 * s, ky - 1.14 * s); c.closePath(); c.fill();
  /* lampy pri ceste */
  c.strokeStyle = '#2a3442'; c.lineWidth = Math.max(1, s * 0.035);
  c.beginPath();
  for (const x of LAMPS) { c.moveTo(x * s, 29.22 * s); c.lineTo(x * s, 28.82 * s); c.lineTo((x + 0.1) * s, 28.8 * s); }
  c.stroke();
  for (const x of LAMPS) glows.push([(x + 0.1) * s, 28.82 * s, s * 0.9]);
}

/* ---------- Lanovky ---------- */

function drawStation(c, px, py, s, l) {
  const T = LIFT_TYPES[l.type];
  const w = (l.type === 'kabinka' ? 0.94 : l.type === 'sedacka' ? 0.76 : 0.52) * s;
  const h = (l.type === 'kabinka' ? 0.46 : l.type === 'sedacka' ? 0.34 : 0.24) * s, by = py + s * 0.3;
  boxShadow(c, px - w / 2, px + w / 2, by, h + s * 0.1);
  c.fillStyle = l.open ? '#e7ecf3' : '#b9c0cb'; c.fillRect(px - w / 2, by - h, w, h);
  c.fillStyle = 'rgba(30,24,40,.14)'; c.fillRect(px + w * 0.26, by - h, w * 0.24, h);
  c.fillStyle = '#2b3442'; c.fillRect(px - w * 0.26, by - h * 0.72, w * 0.52, h * 0.72);          // vjazd
  c.fillStyle = T.color; c.fillRect(px - w / 2 - s * 0.05, by - h - s * 0.12, w + s * 0.1, s * 0.14);
  if (!S.su) c.fillStyle = '#fff'; c.fillRect(px - w / 2 - s * 0.05, by - h - s * 0.17, w + s * 0.1, s * 0.06);
  if (l.open) glows.push([px, by - h * 0.4, s * 0.8]);
}

function drawLiftStatic(c, l) {
  const s = SC, hh = LIFT_H[l.type] * s;
  const ax = (l.x1 + 0.5) * s, ay = (l.y1 + 0.5) * s, bx = (l.x2 + 0.5) * s, by = (l.y2 + 0.5) * s;
  const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1), ux = (bx - ax) / (len * s), uy = (by - ay) / (len * s);
  const ox = -uy * 0.11 * s, oy = ux * 0.11 * s;                       // rozostup lán
  c.lineCap = 'round';
  /* tieň lana na zemi */
  c.strokeStyle = 'rgba(24,40,90,.2)'; c.lineWidth = Math.max(1.5, s * 0.09);
  c.beginPath(); c.moveTo(ax + hh * 0.5 + s * 0.05, ay + hh * 0.25 + s * 0.05); c.lineTo(bx + hh * 0.5 + s * 0.05, by + hh * 0.25 + s * 0.05); c.stroke();
  /* stĺpy */
  const n = Math.max(2, Math.round(len / 2.6));
  for (let k = 1; k < n; k++) {
    const px = lerp(ax, bx, k / n), py = lerp(ay, by, k / n);
    c.strokeStyle = 'rgba(24,40,90,.22)'; c.lineWidth = Math.max(1.5, s * 0.08);
    c.beginPath(); c.moveTo(px, py); c.lineTo(px + hh * 0.6 + s * 0.08, py + hh * 0.28 + s * 0.04); c.stroke();
    c.strokeStyle = '#3a4452'; c.lineWidth = Math.max(1.5, s * 0.09);
    c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - hh); c.stroke();
    c.lineWidth = Math.max(1.5, s * 0.07);
    c.beginPath(); c.moveTo(px + ox * 1.9, py - hh + oy * 1.9); c.lineTo(px - ox * 1.9, py - hh - oy * 1.9); c.stroke();
    c.fillStyle = '#fff'; c.fillRect(px - s * 0.06, py - s * 0.03, s * 0.12, s * 0.06);            // sneh pri päte
  }
  drawStation(c, bx, by, s, l);
  drawStation(c, ax, ay, s, l);
  /* laná hore a dole */
  c.strokeStyle = l._broken > 0 ? '#d93a2b' : l.open ? '#232c38' : '#8791a1'; c.lineWidth = Math.max(1, s * 0.045);
  c.beginPath();
  c.moveTo(ax + ox, ay + oy - hh); c.lineTo(bx + ox, by + oy - hh);
  c.moveTo(ax - ox, ay - oy - hh); c.lineTo(bx - ox, by - oy - hh);
  c.stroke();
  c.lineCap = 'butt';
  /* výkričník: červený hore = od stanice nevedie zjazdovka, oranžový dole = porucha */
  const marks = [];
  if (!l._usable && !suIdle(l) && !(l.work && l.work.on)) marks.push([bx, by, '#d93a2b']);
  if (l._broken > 0) marks.push([ax, ay, '#ff8a1f']);
  for (const [mx, my, col] of marks) {
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(mx + s * 0.46, my - s * 0.5, s * 0.3, 0, 6.3); c.fill();
    c.fillStyle = col;
    c.beginPath(); c.arc(mx + s * 0.46, my - s * 0.5, s * 0.25, 0, 6.3); c.fill();
    c.fillStyle = '#fff'; c.font = `800 ${Math.round(s * 0.42)}px "Sofia Sans Condensed","Arial Narrow",sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('!', mx + s * 0.46, my - s * 0.48);
  }
}

/* ---------- Zjazdovky ---------- */

function rrect(c, x, y, w, h, tl, tr, br, bl) {
  c.moveTo(x + tl, y);
  c.lineTo(x + w - tr, y); if (tr) c.arcTo(x + w, y, x + w, y + tr, tr);
  c.lineTo(x + w, y + h - br); if (br) c.arcTo(x + w, y + h, x + w - br, y + h, br);
  c.lineTo(x + bl, y + h); if (bl) c.arcTo(x, y + h, x, y + h - bl, bl);
  c.lineTo(x, y + tl); if (tl) c.arcTo(x, y, x + tl, y, tl);
  c.closePath();
}

/* Zjazdovky sa kreslia do vlastnej vrstvy: farebný okraj podľa náročnosti, oblé rohy, tieňovanie podľa terénu. */
function drawPistes(c) {
  const s = SC, p = pctx;
  if (pcv.width !== bg.width || pcv.height !== bg.height) { pcv.width = bg.width; pcv.height = bg.height; }
  p.clearRect(0, 0, pcv.width, pcv.height);
  const P = (x, y) => x >= 0 && y >= 0 && x < W && y < H && S.piste[y * W + x] ? 1 : 0;
  const R = s * 0.44, R2 = s * 0.3, ew = Math.max(1.5, s * 0.1);
  const tile = (x, y) => {
    const l = P(x - 1, y), r = P(x + 1, y), u = P(x, y - 1), d = P(x, y + 1);
    rrect(p, x * s - 0.5, y * s - 0.5, s + 1, s + 1, !l && !u ? R : 0, !r && !u ? R : 0, !r && !d ? R : 0, !l && !d ? R : 0);
  };
  let any = false;
  p.lineJoin = 'round'; p.lineWidth = ew * 2;
  for (let d = 0; d < 3; d++) {
    p.beginPath();
    for (let i = 0; i < N; i++) if (S.piste[i] && diff[i] === d) { tile(i % W, (i - i % W) / W); any = true; }
    if (!MODE3D) { p.strokeStyle = DIFFC[d]; p.stroke(); }                       // v 3D kreslí okraj shader snehu, ostrý z každej diaľky
  }
  if (!any) return;
  /* otvorené, zavreté so snehom (uzávera, neosvetlené večer) a zavreté pre málo snehu */
  const look = i => (openT[i] ? 0 : snowDepth(i) >= MIN_SNOW ? 1 : 2);
  for (let k = 0; k < 3; k++) {
    p.beginPath();
    for (let i = 0; i < N; i++) if (S.piste[i] && look(i) === k) tile(i % W, (i - i % W) / W);
    p.fillStyle = S.su ? ['#a9d077', '#a7b98a', '#b9aa8d'][k] : ['#ffffff', '#e3e9f1', '#b9aa8d'][k]; p.fill();
  }
  if (evBlack) {                                     // lavínová uzávera: šikmé oranžové pásy
    p.save();
    p.beginPath();
    for (let i = 0; i < N; i++) if (S.piste[i] && evShut(i)) tile(i % W, (i - i % W) / W);
    p.clip();
    p.beginPath();
    for (let q = -H; q < W; q += 0.5) { p.moveTo(q * s, H * s); p.lineTo((q + H) * s, 0); }
    p.strokeStyle = 'rgba(238,120,30,0.75)'; p.lineWidth = s * 0.12; p.stroke();
    p.restore();
  }
  if (!S.su && avBury.some(v => v)) {                // zasypané diely: hrudy snehu z lavíny
    for (let i = 0; i < N; i++) {
      if (!avBury[i]) continue;
      const x = i % W, y = (i - x) / W;
      for (let q = 0; q < 9; q++) {
        const px = (x + hash2(i, q, 5)) * s, py = (y + hash2(i, q, 6)) * s, rr = s * (0.08 + 0.12 * hash2(i, q, 7));
        p.fillStyle = 'rgba(96,118,150,.75)'; p.beginPath(); p.ellipse(px + rr * 0.3, py + rr * 0.35, rr, rr * 0.8, 0, 0, 6.3); p.fill();
        p.fillStyle = '#f4f8fd'; p.beginPath(); p.ellipse(px, py, rr, rr * 0.75, 0, 0, 6.3); p.fill();
      }
    }
  }
  /* vnútorné rohy: zaoblená výplň a oblúk okraja */
  const arcs = [[], [], []];
  p.beginPath();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (P(x, y)) continue;
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      if (!P(x - sx, y) || !P(x, y - sy)) continue;
      const kx = (sx > 0 ? x : x + 1) * s, ky = (sy > 0 ? y : y + 1) * s;
      p.moveTo(kx, ky); p.lineTo(kx + sx * R2, ky); p.arcTo(kx, ky, kx, ky + sy * R2, R2); p.closePath();
      arcs[diff[idx(x - sx, y)]].push(kx, ky, sx, sy);
    }
  }
  p.fillStyle = S.su ? '#a9d077' : '#ffffff'; p.fill();
  p.lineWidth = ew; p.lineCap = 'butt';
  for (let d = 0; d < 3; d++) {
    const a = arcs[d];
    if (!a.length) continue;
    p.beginPath();
    for (let q = 0; q < a.length; q += 4) {
      const kx = a[q], ky = a[q + 1], sx = a[q + 2], sy = a[q + 3];
      p.moveTo(kx + sx * R2, ky + sy * ew / 2);
      p.arcTo(kx + sx * ew / 2, ky + sy * ew / 2, kx + sx * ew / 2, ky + sy * R2, R2 - ew / 2);
    }
    if (!MODE3D) { p.strokeStyle = DIFFC[d]; p.stroke(); }
  }
  /* jemný tieň svahu aj na zjazdovke */
  p.globalCompositeOperation = 'source-atop'; p.globalAlpha = 0.2;
  p.imageSmoothingEnabled = true; p.imageSmoothingQuality = 'high';
  p.drawImage(tcv, 0, 0, pcv.width, pcv.height);
  p.globalCompositeOperation = 'source-over'; p.globalAlpha = 1;
  c.drawImage(pcv, 0, 0);

  /* stopa ratraku po spádnici; neupravené diely majú hrbole (v 3D ich kreslí shader snehu) */
  if (MODE3D || S.su) return;
  const gq = RS ? RS.groomQ : 1;
  c.lineCap = 'round'; c.lineWidth = Math.max(1, s * 0.028);
  const cord = new Path2D(), bump = new Path2D();
  for (let i = 0; i < N; i++) {
    if (!S.piste[i] || !openT[i]) continue;
    const x = i % W, y = (i - x) / W, mx = (x + 0.5) * s, my = (y + 0.5) * s;
    if (hash2(x, y, seed + 77) < gq) {
      let gx = (x < W - 1 ? elev[i + 1] : elev[i]) - (x > 0 ? elev[i - 1] : elev[i]);
      let gy = (y < H - 1 ? elev[i + W] : elev[i]) - (y > 0 ? elev[i - W] : elev[i]);
      const m = Math.hypot(gx, gy);
      if (m < 1e-4) { gx = 0; gy = 1; } else { gx /= m; gy /= m; }
      for (let q = -2; q <= 2; q++) {
        const qx = mx - gy * q * s * 0.15, qy = my + gx * q * s * 0.15;
        cord.moveTo(qx - gx * s * 0.3, qy - gy * s * 0.3); cord.lineTo(qx + gx * s * 0.3, qy + gy * s * 0.3);
      }
    } else {
      for (let q = 0; q < 3; q++) {
        const qx = (x + 0.22 + 0.56 * hash2(x * 5 + q, y, seed + 81)) * s, qy = (y + 0.25 + 0.5 * hash2(x, y * 5 + q, seed + 83)) * s;
        bump.moveTo(qx - s * 0.1, qy); bump.arc(qx, qy, s * 0.1, Math.PI, 0);
      }
    }
  }
  c.strokeStyle = 'rgba(120,150,205,.28)'; c.stroke(cord);
  c.strokeStyle = 'rgba(90,120,185,.5)'; c.lineWidth = Math.max(1, s * 0.04); c.stroke(bump);
  c.lineCap = 'butt';
}

/* ---------- Nehybná vrstva ---------- */

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, t = clamp(((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - x1 - dx * t, py - y1 - dy * t);
}

function drawStatic() {
  staticDirty = false;
  const c = bctx, s = SC;
  lights = []; glows = []; chimneys = []; carSlots = [];
  inst.trees.length = 0; inst.rocks.length = 0;
  REG = true;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  c.drawImage(tcv, 0, 0, bg.width, bg.height);
  c.fillStyle = c.createPattern(grainTex, 'repeat');
  c.fillRect(0, 0, bg.width, bg.height);

  drawPistes(c);
  drawVillage(c);

  /* les, skaly a budovy zhora nadol, aby sa správne prekrývali; popod lanovky vedie prierub */
  const snowy = S.snow > 18;
  const segs = S.lifts.map(l => [l.x1 + 0.5, l.y1 + 0.5, l.x2 + 0.5, l.y2 + 0.5]);
  const clear = (tx, ty) => { for (const g of segs) if (segDist(tx, ty, g[0], g[1], g[2], g[3]) < 0.62) return false; return true; };
  /* strom nesmie vrastať do stavby na susednej dlaždici ani stáť v ohrade radu; r je polomer koruny */
  const roomy = (tx, ty, r) => {
    const cx = Math.floor(tx), cy = Math.floor(ty);
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      if (!inMap(x, y) || !tileObj[idx(x, y)]) continue;
      const dx = Math.max(x + 0.04 - tx, 0, tx - (x + 0.96)), dy = Math.max(y + 0.04 - ty, 0, ty - (y + 0.96));
      if (Math.hypot(dx, dy) < r) return false;
    }
    for (const l of S.lifts) if (inQueueZone(l, tx, ty, r + 0.1)) return false;
    return true;
  };
  for (let y = 0; y < H; y++) {
    const P = { sh: new Path2D(), dk: new Path2D(), lt: new Path2D(), sn: new Path2D(), rl: new Path2D(), rd: new Path2D() };
    let used = false;
    for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      if (S.piste[i] || tileObj[i]) continue;
      if (terr[i] === 1) {
        const n = 3 + (hash2(x, y, seed + 5) > 0.5 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const ox = hash2(x * 3 + k, y, seed + 11), oy = hash2(x, y * 3 + k, seed + 17), sz = 0.5 + 0.36 * hash2(x + k, y + k, seed + 23);
          const tx = x + 0.12 + ox * 0.76, ty = y + 0.42 + oy * 0.55;
          if (!clear(tx, ty - 0.2) || !roomy(tx, ty, 0.4 * sz)) continue;
          addTree(P, tx * s, ty * s, sz * s, snowy); used = true;
          if (MODE3D) inst.trees.push(tx, ty, sz);
        }
      } else if (terr[i] === 2) {
        const n = 1 + (hash2(x, y, seed + 41) > 0.6 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const ox = hash2(x * 3 + k, y, seed + 43), oy = hash2(x, y * 3 + k, seed + 47), v = hash2(x + k, y - k, seed + 49);
          const tx = x + 0.25 + ox * 0.5, ty = y + 0.55 + oy * 0.4;
          if (!clear(tx, ty - 0.2) || !roomy(tx, ty, 0.3)) continue;
          addRock(P, tx * s, ty * s, (0.42 + 0.4 * v) * s, S.snow > 8, v); used = true;
          if (MODE3D) inst.rocks.push(tx, ty, 0.42 + 0.4 * v, v);
        }
      }
    }
    if (used && MODE3D) { c.globalAlpha = bakeShade ? 1 : 0.35; c.fillStyle = SHADE; c.fill(P.sh); c.globalAlpha = 1; }
    else if (used) {
      c.fillStyle = SHADE; c.fill(P.sh);
      c.fillStyle = '#a9aebb'; c.fill(P.rl);
      c.fillStyle = '#626879'; c.fill(P.rd);
      c.fillStyle = '#1f4535'; c.fill(P.dk);
      c.fillStyle = '#3b7459'; c.fill(P.lt);
      c.fillStyle = 'rgba(255,255,255,.94)'; c.fill(P.sn);
    }
    for (const b of S.buildings) {
      if (b.y !== y) continue;
      if (!MODE3D || b.type === 'parkovisko') drawBuilding(c, b.type, (b.x + 0.5) * s, (b.y + 0.92) * s, s);
      else if (b.type !== 'delo' && b.type !== 'svetlo' && b.type !== 'zabrana' && b.type !== 'snowpark') boxShadow(c, (b.x + 0.14) * s, (b.x + 0.86) * s, (b.y + 0.8) * s, s * (b.type === 'hotel' ? 1.1 : 0.6));
    }
  }
  if (!MODE3D) for (const b of parks()) b.ln.forEach((i, k) => { if (k && k < b.ln.length - 1) drawBuilding(c, 'snowpark', (i % W + 0.5) * s, (Math.floor(i / W) + 0.92) * s, s); });
  if (MODE3D) {
    /* tieň lana a staníc; samotná lanovka je model */
    c.strokeStyle = bakeShade ? 'rgba(24,40,90,.2)' : 'rgba(24,40,90,0)'; c.lineWidth = s * 0.1; c.lineCap = 'round';
    for (const l of S.lifts) {
      const q = l.type === 'vlek' ? 0.2 : l.type === 'sedacka' ? 0.5 : 0.7;
      c.beginPath(); c.moveTo((l.x1 + 0.5 + q) * s, (l.y1 + 0.5 + q * 0.45) * s); c.lineTo((l.x2 + 0.5 + q) * s, (l.y2 + 0.5 + q * 0.45) * s); c.stroke();
      for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) boxShadow(c, (x + 0.1) * s, (x + 0.9) * s, (y + 0.9) * s, s * 0.7);
    }
    c.lineCap = 'butt';
  } else for (const l of S.lifts) drawLiftStatic(c, l);
  REG = false;
  /* autá zapĺňajú miesta v náhodnom poradí */
  carSlots.forEach((q, k) => { q[4] = Math.floor(hash2(k, 3, seed + 61) * CARS.length); q[5] = hash2(k, 9, seed + 63); });
  carSlots.sort((a, b) => a[5] - b[5]);
  inst.ver++;
  if (MODE3D) build3D();
}

/* ---------- Snímok ---------- */

function drawLabel(c, text, x, y, okay) {
  c.font = `700 ${Math.round(Math.max(12, SC * 0.5))}px "Sofia Sans Condensed","Arial Narrow",sans-serif`;
  c.textAlign = 'left'; c.textBaseline = 'middle';
  const w = c.measureText(text).width + 14, hh = Math.max(20, SC * 0.8);
  x = clamp(x, 4, cv.width - w - 4); y = clamp(y, hh / 2 + 4, cv.height - hh / 2 - 4);
  c.fillStyle = okay ? 'rgba(14,26,43,.92)' : 'rgba(150,30,22,.94)';
  c.fillRect(x, y - hh / 2, w, hh);
  c.fillStyle = '#fff';
  c.fillText(text, x + 7, y + 1);
}

/* Vydláždi plátno textúrou; vzor na seba nadväzuje bez švov. */
const pats = new Map();
function tileTex(c, tex, size, ox, oy, alpha) {
  if (alpha <= 0.01) return;
  let pat = pats.get(tex);
  if (!pat) { pat = c.createPattern(tex, 'repeat'); pats.set(tex, pat); }
  pat.setTransform(new DOMMatrix().translate(ox % size, oy % size).scale(size / tex.width));
  c.globalAlpha = alpha; c.fillStyle = pat;
  c.fillRect(0, 0, cv.width, cv.height);
  c.globalAlpha = 1;
}

/* Pomôcky nástrojov: náročnosť terénu, dosah dediny, výber a náhľad stavby. lab(text, x, y, ok) vypíše popisok. */
/* Farebné mapy: jedna bunka na dlaždicu, pri zväčšení sa farby plynulo prelejú. */
const heatCv = document.createElement('canvas');
heatCv.width = W; heatCv.height = H;
const heatCtx = heatCv.getContext('2d'), heatImg = heatCtx.createImageData(W, H);
const SNOW_STOPS = [[0, 226, 61, 78], [MIN_SNOW, 242, 150, 20], [35, 70, 198, 132], [90, 54, 132, 250]];
const AV_C = [null, [120, 200, 90], [250, 225, 60], [250, 140, 20], [225, 40, 40], [110, 10, 40]];      // stupne lavínového nebezpečenstva
const USE_STOPS = [[0, 70, 198, 132], [0.45, 255, 205, 40], [1, 232, 60, 60]];
const USE_FULL = 1.2;                    // priemerne toľko ľudí na dlaždici je už plno
const RC = [0, 0, 0];
function ramp(stops, v) {
  let k = 1;
  while (k < stops.length - 1 && stops[k][0] < v) k++;
  const a = stops[k - 1], b = stops[k], t = clamp((v - a[0]) / (b[0] - a[0]), 0, 1);
  RC[0] = a[1] + (b[1] - a[1]) * t; RC[1] = a[2] + (b[2] - a[2]) * t; RC[2] = a[3] + (b[3] - a[3]) * t;
}
function heatUseAt(i) { return heatUse[i] / Math.max(30, S.clock - DAY_START); }      // priemerný počet ľudí na dlaždici
function drawHeat(c, s, mode) {
  const d = heatImg.data;
  let pmax = 8, nmax = 8;                 // radosť a mrzutosť majú vlastnú mierku, aby najhoršie miesto vždy vyniklo
  if (mode === 'mood') for (let i = 0; i < N; i++) { if (heatMood[i] > pmax) pmax = heatMood[i]; else if (-heatMood[i] > nmax) nmax = -heatMood[i]; }
  if (mode === 'cover') { coverMask('delo', coverA); coverMask('svetlo', coverB); }
  for (let i = 0; i < N; i++) {
    let a = 0;
    if (mode === 'cover') {
      const sn = coverA[i], li = coverB[i], p = S.piste[i];
      if (sn && li) { RC[0] = 80; RC[1] = 205; RC[2] = 130; } else if (sn) { RC[0] = 70; RC[1] = 170; RC[2] = 255; } else if (li) { RC[0] = 255; RC[1] = 205; RC[2] = 60; } else { RC[0] = 36; RC[1] = 48; RC[2] = 70; }
      a = sn || li ? (p ? 0.82 : 0.3) : p ? 0.5 : 0;
    } else if (mode === 'aval') {
      const q = AV_C[avDeg[i]] || AV_C[1];
      RC[0] = q[0]; RC[1] = q[1]; RC[2] = q[2];
      a = S.piste[i] ? 0.86 : avDeg[i] > 1 ? 0.42 : 0;
    } else if (mode === 'snow') {
      ramp(SNOW_STOPS, snowDepth(i));
      a = S.piste[i] ? 0.8 : 0.42;
    } else if (mode === 'use') {
      const t = clamp(heatUseAt(i) / USE_FULL, 0, 1);
      if (t > 0.004) { ramp(USE_STOPS, Math.sqrt(t)); a = 0.4 + 0.45 * Math.sqrt(t); }
    } else {
      const v = heatMood[i], t = clamp(v > 0 ? v / pmax : -v / nmax, 0, 1);
      if (t > 0.02) {
        if (v > 0) { RC[0] = 60; RC[1] = 190; RC[2] = 120; } else { RC[0] = 235; RC[1] = 60; RC[2] = 60; }
        a = 0.25 + 0.6 * Math.sqrt(t);
      }
    }
    d[i * 4] = RC[0]; d[i * 4 + 1] = RC[1]; d[i * 4 + 2] = RC[2]; d[i * 4 + 3] = Math.round(a * 255);
  }
  heatCtx.putImageData(heatImg, 0, 0);
  c.save();
  c.imageSmoothingEnabled = mode !== 'cover' && mode !== 'aval'; c.imageSmoothingQuality = 'high';      // pokrytie je po dlaždiciach, ostatné mapy plynulé
  c.drawImage(heatCv, 0, 0, W * s, H * s);
  c.restore();
}

/* Dosah snežných diel a stožiarov: vyfarbené dlaždice (zjazdovky sýtejšie) a obrys dosahu každej stavby. */
const coverA = new Uint8Array(N), coverB = new Uint8Array(N);
const COVER_C = { delo: '70,170,255', svetlo: '255,205,60', zabrana: '60,200,140' };
/* Odtrhové miesta nad zjazdovkami: trojuholník je nechránené, krúžok zabezpečené zábranami. */
function drawAvSrc(c, s) {
  c.lineWidth = Math.max(1, s * 0.05); c.strokeStyle = 'rgba(14,26,43,.9)';
  for (const [v, col] of [[1, '#ff7a1a'], [2, '#3cc88c']]) {
    c.beginPath();
    for (let i = 0; i < N; i++) {
      if (avSrc[i] !== v) continue;
      const x = (i % W + 0.5) * s, y = (Math.floor(i / W) + 0.5) * s, q = s * 0.2;
      if (v === 1) { c.moveTo(x, y - q); c.lineTo(x + q, y + q * 0.8); c.lineTo(x - q, y + q * 0.8); c.closePath(); } else { c.moveTo(x + q * 0.8, y); c.arc(x, y, q * 0.8, 0, 6.3); }
    }
    c.fillStyle = col; c.fill(); c.stroke();
  }
}
/* Výhľad snehu: diely, ktoré sa zavrú, červene šrafované; miesta pre snežné delo s dosahom. */
function drawSnowWarn(c, s) {
  const q = snState();
  if (!q) return;
  c.save();
  c.beginPath();
  for (const i of q.need) c.rect((i % W) * s, Math.floor(i / W) * s, s, s);
  c.fillStyle = 'rgba(226,40,60,.35)'; c.fill();
  c.clip();
  c.beginPath();
  for (const i of q.need) { const x = i % W * s, y = Math.floor(i / W) * s; for (let k = 0.5; k < 2; k += 0.5) { c.moveTo(x + k * s, y); c.lineTo(x + (k - 1) * s, y + s); } }
  c.strokeStyle = 'rgba(190,20,45,.95)'; c.lineWidth = s * 0.08; c.stroke();
  c.restore();
  const R = BUILDINGS.delo.radius;
  q.spots.forEach((p, n) => {
    const x = (p.x + 0.5) * s, y = (p.y + 0.5) * s;
    for (const [col, lw] of [['rgba(14,26,43,.9)', 0.16], ['#ffc41a', 0.09]]) {
      c.strokeStyle = col; c.lineWidth = Math.max(1.5, s * lw);
      c.setLineDash([]); c.beginPath(); c.arc(x, y, s * 0.42, 0, 6.3); c.moveTo(x - s * 0.22, y); c.lineTo(x + s * 0.22, y); c.moveTo(x, y - s * 0.22); c.lineTo(x, y + s * 0.22); c.stroke();
      if (!n) { c.setLineDash([s * 0.3, s * 0.22]); c.beginPath(); c.arc(x, y, R * s, 0, 6.3); c.stroke(); }
    }
    c.setLineDash([]);
  });
}
function drawCover(c, s, type, ex) {
  coverMask(type, coverA, null, ex);
  const col = COVER_C[type], R = BUILDINGS[type].radius;
  for (let pass = 0; pass < 2; pass++) {
    c.fillStyle = `rgba(${col},${pass ? 0.5 : 0.17})`;
    c.beginPath();
    for (let i = 0; i < N; i++) if (coverA[i] && !!S.piste[i] === !!pass) c.rect((i % W) * s, Math.floor(i / W) * s, s, s);
    c.fill();
  }
  c.strokeStyle = `rgba(${col},.95)`; c.lineWidth = Math.max(1.5, s * 0.06);
  c.beginPath();
  for (const b of S.buildings) if (b.type === type) { c.moveTo((b.x + 0.5 + R) * s, (b.y + 0.5) * s); c.arc((b.x + 0.5) * s, (b.y + 0.5) * s, R * s, 0, 6.3); }
  c.stroke();
}

function drawOverlay(c, s, lab, ghost) {
  {
    const bt = tool.kind === 'build' && BUILDINGS[tool.type].radius ? tool.type : tool.kind === 'select' && sel && sel.k === 'b' && BUILDINGS[sel.o.type].radius ? sel.o.type : null;
    if (bt) drawCover(c, s, bt, tool.kind === 'build' && hover && !tileObj[idx(hover.x, hover.y)] ? hover : null);
    if (!S.su && (bt === 'zabrana' || mapLayer === 'aval')) drawAvSrc(c, s);
    if (!S.su && (tool.kind === 'build' && tool.type === 'delo' || mapLayer === 'snow')) drawSnowWarn(c, s);
  }
  /* náročnosť terénu pri kreslení zjazdoviek */
  if (tool.kind === 'piste') {
    for (let d = 0; d < 3; d++) {
      c.fillStyle = DIFFC[d]; c.globalAlpha = 0.6;
      c.beginPath();
      for (let i = 0; i < N; i++) {
        if (diff[i] !== d || S.piste[i] || tileObj[i]) continue;
        const x = i % W, y = (i - x) / W;
        c.moveTo((x + 0.5) * s + s * 0.09, (y + 0.5) * s);
        c.arc((x + 0.5) * s, (y + 0.5) * s, s * 0.09, 0, 6.3);
      }
      c.fill();
    }
    c.globalAlpha = 1;
    for (const [col, lw] of [['rgba(14,26,43,.85)', 0.14], ['#ffc41a', 0.07]]) {
      c.strokeStyle = col; c.lineWidth = Math.max(1.5, s * lw); c.setLineDash([s * 0.3, s * 0.22]);
      c.strokeRect((BASE.x - 3) * s, (BASE.y - 2) * s, 7 * s, 5 * s);
      for (const l of S.lifts) c.strokeRect((l.x1 - 1) * s, (l.y1 - 1) * s, 3 * s, 3 * s);
    }
    c.setLineDash([]);
  }
  /* kam hostia dôjdu od dediny pešo: sem patrí dolná stanica prvej lanovky */
  if (tool.kind === 'lift' && !liftStart) {
    for (const [col, lw] of [['rgba(14,26,43,.85)', 0.14], ['#ffc41a', 0.07]]) {
      c.strokeStyle = col; c.lineWidth = Math.max(1.5, s * lw); c.setLineDash([s * 0.3, s * 0.22]);
      c.beginPath(); c.arc(BASE_PT.x * s, BASE_PT.y * s, BASE_REACH * s, 0, 6.3); c.stroke();
    }
    c.setLineDash([]);
  }

  /* výber */
  if (sel) {
    c.strokeStyle = '#ffc41a'; c.lineWidth = Math.max(2, s * 0.1);
    if (sel.k === 'l') {
      const l = sel.o;
      c.setLineDash([s * 0.3, s * 0.2]);
      c.beginPath(); c.moveTo((l.x1 + 0.5) * s, (l.y1 + 0.5) * s); c.lineTo((l.x2 + 0.5) * s, (l.y2 + 0.5) * s); c.stroke();
      c.setLineDash([]);
      c.strokeRect(l.x1 * s, l.y1 * s, s, s); c.strokeRect(l.x2 * s, l.y2 * s, s, s);
    } else if (sel.k === 'b') {
      if (sel.o.ln) {                                                  // snowpark: len vonkajší obrys všetkých dielov
        const on = new Set(sel.o.ln);
        c.beginPath();
        for (const i of sel.o.ln) {
          const x = i % W, y = (i - x) / W;
          for (const [dx, dy, ax, ay, bx, by] of [[0, -1, 0, 0, 1, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 0, 1, 1]]) if (!on.has(idx(x + dx, y + dy))) { c.moveTo((x + ax) * s, (y + ay) * s); c.lineTo((x + bx) * s, (y + by) * s); }
        }
        c.stroke();
      }
      else c.strokeRect(sel.o.x * s, sel.o.y * s, s, s);
      const R = BUILDINGS[sel.o.type].radius;
      if (R) { c.beginPath(); c.arc((sel.o.x + 0.5) * s, (sel.o.y + 0.5) * s, R * s, 0, 6.3); c.stroke(); }
    }
  }

  /* náhľad nástroja */
  if (hover && !modalOpen) {
    const hx = hover.x, hy = hover.y, hi = idx(hx, hy);
    c.lineWidth = Math.max(2, s * 0.09);
    if (tool.kind === 'piste') {
      const free = !S.piste[hi] && !tileObj[hi];
      c.strokeStyle = free ? DIFFC[diff[hi]] : 'rgba(255,255,255,.5)';
      c.strokeRect(hx * s + 1, hy * s + 1, s - 2, s - 2);
    } else if (tool.kind === 'doze') {
      c.strokeStyle = '#ff5a4a'; c.strokeRect(hx * s + 1, hy * s + 1, s - 2, s - 2);
    } else if (tool.kind === 'lift') {
      const T = LIFT_TYPES[tool.type];
      if (!liftStart) {
        c.strokeStyle = tileObj[hi] ? '#ff5a4a' : T.color;
        c.strokeRect(hx * s + 1, hy * s + 1, s - 2, s - 2);
        lab('Dolná stanica', (hx + 1.3) * s, (hy + 0.5) * s, true);
      } else {
        const chk = liftCheck(tool.type, liftStart.x, liftStart.y, hx, hy);
        c.strokeStyle = chk.ok ? '#35c279' : '#ff5a4a';
        c.beginPath(); c.moveTo((liftStart.x + 0.5) * s, (liftStart.y + 0.5) * s); c.lineTo((hx + 0.5) * s, (hy + 0.5) * s); c.stroke();
        c.strokeRect(hx * s + 1, hy * s + 1, s - 2, s - 2);
        c.strokeRect(liftStart.x * s + 1, liftStart.y * s + 1, s - 2, s - 2);
        lab(chk.ok ? `${fmt(chk.cost)} · ${Math.round(chk.len * TILE_M)} m` : chk.msg, (hx + 1.3) * s, (hy + 0.5) * s, chk.ok);
      }
    } else if (tool.kind === 'build') {
      const chk = placeCheck(tool.type, hx, hy), B = BUILDINGS[tool.type];
      if (tool.type === 'snowpark' && S.piste[hi]) {                 // ktoré diely park zaberie
        c.fillStyle = chk.ok ? 'rgba(53,194,121,.35)' : 'rgba(255,90,74,.3)';
        for (const i of parkLine(hx, hy, PARK.seg[0])) c.fillRect((i % W) * s, Math.floor(i / W) * s, s, s);
      }
      if (ghost) {
        c.globalAlpha = 0.75;
        drawBuilding(c, tool.type, (hx + 0.5) * s, (hy + 0.92) * s, s);
        c.globalAlpha = 1;
      }
      c.strokeStyle = chk.ok ? '#35c279' : '#ff5a4a';
      c.strokeRect(hx * s + 1, hy * s + 1, s - 2, s - 2);
      if (B.radius) { c.beginPath(); c.arc((hx + 0.5) * s, (hy + 0.5) * s, B.radius * s, 0, 6.3); c.stroke(); }
      if (B.cap) { c.setLineDash([s * 0.25, s * 0.2]); c.beginPath(); c.arc((hx + 0.5) * s, (hy + 0.5) * s, 4.5 * s, 0, 6.3); c.stroke(); c.setLineDash([]); }
      if (!chk.ok) lab(chk.msg, (hx + 1.3) * s, (hy + 0.5) * s, false);
    }
  }
  if (liftStart && tool.kind === 'lift' && !hover) {
    c.strokeStyle = LIFT_TYPES[tool.type].color; c.lineWidth = Math.max(2, s * 0.09);
    c.strokeRect(liftStart.x * s + 1, liftStart.y * s + 1, s - 2, s - 2);
  }
}

function draw(dtR) {
  if (MODE3D) { draw3D(dtR); return; }
  const c = ctx, s = SC;
  animT += dtR;
  const w = S.weather.type;
  c.drawImage(bg, 0, 0);

  /* tiene oblakov putujú cez svah */
  tileTex(c, cloudTex, 20 * s, animT * 0.35 * s, animT * 0.12 * s, w === 'sun' ? 0.14 : w === 'cloud' ? 0.34 : w === 'fog' ? 0 : 0.24);

  /* autá na parkoviskách podľa toho, koľko hostí je práve v stredisku */
  if (carSlots.length && RS) {
    const n = Math.min(carSlots.length, Math.round(carSlots.length * clamp(skiers.length * (1 - trainShare()) / Math.max(1, RS.parking), 0, 1)));
    for (let ci = 0; ci < CARS.length; ci++) {
      c.fillStyle = CARS[ci];
      c.beginPath();
      for (let k = 0; k < n; k++) { const q = carSlots[k]; if (q[4] === ci) c.rect(q[0], q[1], q[2], q[3]); }
      c.fill();
    }
    c.fillStyle = 'rgba(18,28,48,.6)';
    c.beginPath();
    for (let k = 0; k < n; k++) { const q = carSlots[k]; c.rect(q[0] + q[2] * 0.12, q[1] + q[3] * 0.2, q[2] * 0.76, q[3] * 0.24); }
    c.fill();
  }

  /* sedačky a kabínky na lane, pod nimi tieň na snehu */
  for (const l of S.lifts) {
    const T = liftT(l), len = l._len || 1, sp = l.type === 'vlek' ? (liftHas(l, 'kotvy') ? 0.45 : 1.1) : liftHas(l, 'kabiny') ? 1.2 : 1.5, hh = LIFT_H[l.type] * s;
    const ux = (l.x2 - l.x1) / len, uy = (l.y2 - l.y1) / len;
    const ph = l.open && S.clock < liftCloseT() && (!nightNow || l._usable) ? ((S.clock - (l._stopped || 0)) * T.speed) % sp : 0;   // pri poruche sedačky stoja
    const pts = [];
    for (let d = ph; d < len; d += sp) {
      pts.push((l.x1 + 0.5 + ux * d - uy * 0.11) * s, (l.y1 + 0.5 + uy * d + ux * 0.11) * s);
      pts.push((l.x2 + 0.5 - ux * d + uy * 0.11) * s, (l.y2 + 0.5 - uy * d - ux * 0.11) * s);
    }
    if (l.type !== 'vlek') {
      c.fillStyle = 'rgba(24,40,90,.2)';
      c.beginPath();
      for (let q = 0; q < pts.length; q += 2) {
        const px = pts[q] + hh * 0.5 + s * 0.05, py = pts[q + 1] + hh * 0.25 + s * 0.05;
        c.moveTo(px + s * 0.14, py); c.ellipse(px, py, s * 0.14, s * 0.08, 0, 0, 6.3);
      }
      c.fill();
    }
    c.strokeStyle = '#232c38'; c.lineWidth = Math.max(1, s * 0.04);
    c.beginPath();
    const drop = l.type === 'kabinka' ? 0.1 : l.type === 'sedacka' ? 0.13 : 0.12;
    for (let q = 0; q < pts.length; q += 2) { c.moveTo(pts[q], pts[q + 1] - hh); c.lineTo(pts[q], pts[q + 1] - hh + drop * s); }
    c.stroke();
    if (l.type === 'kabinka') {
      c.fillStyle = l.open ? T.color : '#8791a1';
      c.beginPath();
      for (let q = 0; q < pts.length; q += 2) c.rect(pts[q] - s * 0.14, pts[q + 1] - hh + s * 0.08, s * 0.28, s * 0.26);
      c.fill();
      c.fillStyle = 'rgba(226,244,250,.9)';
      c.beginPath();
      for (let q = 0; q < pts.length; q += 2) c.rect(pts[q] - s * 0.11, pts[q + 1] - hh + s * 0.11, s * 0.22, s * 0.1);
      c.fill();
    } else if (l.type === 'sedacka') {
      c.fillStyle = '#232c38';
      c.beginPath();
      for (let q = 0; q < pts.length; q += 2) c.rect(pts[q] - s * 0.12, pts[q + 1] - hh + s * 0.12, s * 0.24, s * 0.07);
      c.fill();
    } else {
      c.beginPath();
      for (let q = 0; q < pts.length; q += 2) { c.moveTo(pts[q] - s * 0.07, pts[q + 1] - hh + s * 0.12); c.lineTo(pts[q] + s * 0.07, pts[q + 1] - hh + s * 0.12); }
      c.stroke();
    }
    /* ohrada radu */
    c.strokeStyle = 'rgba(255,122,26,.85)'; c.lineWidth = Math.max(1, s * 0.03);
    c.beginPath();
    for (const f of queueFences(l)) { c.moveTo(f[0] * s, f[1] * s); c.lineTo(f[2] * s, f[3] * s); }
    c.stroke();
    c.strokeStyle = '#232c38';
  }

  /* hostia: tieň, lyže v smere jazdy, bunda */
  const r = Math.max(1.7, s * 0.105);
  const shP = new Path2D(), skiP = new Path2D();
  for (const k of skiers) {
    k._dr = 0;
    if (k.st === 'eat' || k.st === 'hut' || k.st === 'fun' || k.st === 'gone') continue;
    let px = k.x * s, py = k.y * s;
    if (k.st === 'ride' && k.lift) {
      if (k.lift.type === 'kabinka') continue;                       // sedia v kabínke
      const L = k.lift, ln = L._len || 1;
      px += -(L.y2 - L.y1) / ln * 0.11 * s; py += (L.x2 - L.x1) / ln * 0.11 * s - LIFT_H[L.type] * s + (L.type === 'sedacka' ? s * 0.1 : 0);
    } else {
      shP.moveTo(px + r * 1.5, py + r * 0.7); shP.arc(px + r * 0.5, py + r * 0.7, r, 0, 6.3);
      if (k.st === 'ski' && (!k.k || k.k === 'bic')) {
        const dx = k.x - (k._lx == null ? k.x : k._lx), dy = k.y - (k._ly == null ? k.y : k._ly), m = Math.hypot(dx, dy);
        if (m > 1e-4 && m < 1) { k._hx = dx / m; k._hy = dy / m; }
        const hx = k._hx || 0, hy = k._hy == null ? 1 : k._hy, q = r * 1.6;
        skiP.moveTo(px - hx * q - hy * r * 0.45, py - hy * q + hx * r * 0.45); skiP.lineTo(px + hx * q - hy * r * 0.45, py + hy * q + hx * r * 0.45);
        skiP.moveTo(px - hx * q + hy * r * 0.45, py - hy * q - hx * r * 0.45); skiP.lineTo(px + hx * q + hy * r * 0.45, py + hy * q - hx * r * 0.45);
      }
    }
    k._lx = k.x; k._ly = k.y;
    k._dr = 1; k._px = px; k._py = py;
  }
  c.fillStyle = 'rgba(10,20,60,.26)'; c.fill(shP);
  c.strokeStyle = '#27303f'; c.lineWidth = Math.max(1, r * 0.3); c.lineCap = 'round'; c.stroke(skiP); c.lineCap = 'butt';
  for (let ci = 0; ci < JACKETS.length; ci++) {
    c.fillStyle = JACKETS[ci];
    c.beginPath();
    for (const k of skiers) {
      if (k.ci !== ci || !k._dr) continue;
      c.moveTo(k._px + r, k._py); c.arc(k._px, k._py, r, 0, 6.3);
    }
    c.fill();
  }
  if (r > 2.4) {                                                     // prilba, keď je na ňu dosť pixelov
    c.fillStyle = 'rgba(16,22,34,.6)';
    c.beginPath();
    for (const k of skiers) { if (!k._dr) continue; c.moveTo(k._px + r * 0.36, k._py - r * 0.2); c.arc(k._px, k._py - r * 0.2, r * 0.36, 0, 6.3); }
    c.fill();
  }

  /* dym z komínov */
  if (chimneys.length) {
    const B = [new Path2D(), new Path2D(), new Path2D()];
    for (let i = 0; i < chimneys.length; i++) {
      const [x, y] = chimneys[i];
      for (let q = 0; q < 4; q++) {
        const ph = (animT * 0.22 + q * 0.25 + i * 0.37) % 1, rr = (0.06 + 0.15 * ph) * s;
        const px = x + (ph * 0.55 + 0.06 * Math.sin(animT * 1.3 + q * 2 + i)) * s, py = y - ph * 0.95 * s;
        const p = B[Math.min(2, Math.floor(ph * 3))];
        p.moveTo(px + rr, py); p.arc(px, py, rr, 0, 6.3);
      }
    }
    c.fillStyle = 'rgba(238,242,248,.62)'; c.fill(B[0]);
    c.fillStyle = 'rgba(238,242,248,.38)'; c.fill(B[1]);
    c.fillStyle = 'rgba(238,242,248,.16)'; c.fill(B[2]);
  }

  if (mapLayer) drawHeat(c, s, mapLayer);
  drawOverlay(c, s, (t, x, y, ok) => drawLabel(c, t, x, y, ok), true);

  /* počasie */
  if (w === 'snow' || w === 'blizzard' || w === 'rain') {
    const want = w === 'blizzard' ? 320 : w === 'rain' ? 150 : 150;
    while (flakes.length < want) flakes.push({ x: Math.random(), y: Math.random(), v: 0.05 + Math.random() * 0.08, r: 0.6 + Math.random() * 1.3 });
    flakes.length = want;
    const wind = w === 'blizzard' ? 0.26 : w === 'rain' ? 0.06 : 0.03, fall = w === 'blizzard' ? 2 : w === 'rain' ? 9 : 1;
    if (w !== 'blizzard') { c.fillStyle = w === 'rain' ? 'rgba(52,70,98,.22)' : 'rgba(150,165,190,.1)'; c.fillRect(0, 0, cv.width, cv.height); }
    c.beginPath();
    for (const f of flakes) {
      f.y += f.v * dtR * fall; f.x += wind * dtR * (0.6 + f.r * 0.4);
      if (f.y > 1) { f.y = 0; f.x = Math.random(); }
      if (f.x > 1) f.x -= 1;
      const px = f.x * cv.width, py = f.y * cv.height, rr = f.r * s / 20;
      if (w === 'snow') { c.moveTo(px + rr, py); c.arc(px, py, rr, 0, 6.3); }
      else if (w === 'rain') { c.moveTo(px, py); c.lineTo(px - s * 0.06, py - s * 0.5); }
      else { c.moveTo(px, py); c.lineTo(px - s * (0.5 + f.r * 0.3), py - s * 0.22); }
    }
    if (w === 'snow') { c.fillStyle = 'rgba(255,255,255,.88)'; c.fill(); }
    else {
      c.strokeStyle = w === 'rain' ? 'rgba(176,198,228,.5)' : 'rgba(255,255,255,.7)';
      c.lineWidth = Math.max(1, s * (w === 'rain' ? 0.03 : 0.05)); c.lineCap = 'round'; c.stroke(); c.lineCap = 'butt';
    }
    if (w === 'blizzard') {
      tileTex(c, fogTex, 16 * s, animT * 3.2 * s, animT * 0.5 * s, 0.5);
      c.fillStyle = 'rgba(214,224,238,.24)'; c.fillRect(0, 0, cv.width, cv.height);
    }
  } else if (w === 'fog') {
    c.fillStyle = 'rgba(224,231,240,.24)'; c.fillRect(0, 0, cv.width, cv.height);
    tileTex(c, fogTex, 22 * s, animT * 0.5 * s, animT * 0.1 * s, 0.6);
    tileTex(c, fogTex, 13 * s, -animT * 0.3 * s + 5 * s, animT * 0.16 * s + 3 * s, 0.35);
  }

  /* svetlo dňa: teplé ráno, západ slnka, súmrak s rozsvietenými oknami */
  if (S.clock < 545) {
    c.fillStyle = `rgba(255,186,112,${(0.16 * (545 - S.clock) / 65).toFixed(3)})`;
    c.fillRect(0, 0, cv.width, cv.height);
  }
  const dusk = clamp((S.clock - 915) / 115, 0, 1);
  if (dusk > 0) {
    c.fillStyle = `rgba(255,128,64,${(0.2 * Math.sin(Math.PI * Math.min(1, dusk * 1.5))).toFixed(3)})`;
    c.fillRect(0, 0, cv.width, cv.height);
    c.fillStyle = `rgba(12,20,60,${(0.56 * dusk * dusk).toFixed(3)})`;
    c.fillRect(0, 0, cv.width, cv.height);
    const a = clamp(dusk * 1.7 - 0.25, 0, 1);
    if (a > 0) {
      c.globalAlpha = a; c.fillStyle = '#ffd98a';
      c.beginPath();
      for (const q of lights) c.rect(q[0], q[1], q[2], q[3]);
      c.fill();
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = a * 0.85;
      for (const q of glows) c.drawImage(glowTex, q[0] - q[2], q[1] - q[2], q[2] * 2, q[2] * 2);
      if (nightNow) {                                   // osvetlené svahy
        const r = BUILDINGS.svetlo.radius * SC * 1.15;
        c.globalAlpha = a * 0.6;
        for (const b of S.buildings) if (b.type === 'svetlo') c.drawImage(glowTex, (b.x + 0.5) * SC - r, (b.y + 0.5) * SC - r, r * 2, r * 2);
      }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
  }
  /* stmavené okraje dodajú mape hĺbku */
  if (!draw.vg || draw.vgw !== cv.width) {
    const g = c.createRadialGradient(cv.width / 2, cv.height * 0.48, cv.height * 0.42, cv.width / 2, cv.height * 0.48, cv.width * 0.72);
    g.addColorStop(0, 'rgba(10,20,50,0)'); g.addColorStop(1, 'rgba(10,20,50,.3)');
    draw.vg = g; draw.vgw = cv.width;
  }
  c.fillStyle = draw.vg; c.fillRect(0, 0, cv.width, cv.height);
}
