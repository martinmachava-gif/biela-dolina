'use strict';
/* Biela dolina: vlastná jazda na lyžiach. Trať vznikne z otvorenej zjazdovky, hráč zatáča sám a v slalome ide na čas.
   Tu je len výpočet bez kreslenia: trať, bránky, pohyb a časy. Beží v skutočných sekundách, nie v hernom čase.
   Smer h je ako inde v 3D: dopredu = (sin h, cos h), doprava = (−cos h, sin h). */

const RD = {
  g: 2.4, mu: 0.04, k: 0.27,        // ťah svahu, trenie a odpor vzduchu v zjazdovom postoji
  up: 1.55,                        // vzpriamene je odpor väčší
  turn: 2.6, tuckTurn: 0.55,       // rýchlosť zatáčania a jej podiel v zjazdovom postoji
  ease: [5, 14], fallLine: 0.7,    // ako rýchlo sa oblúk rozbehne a ustáli, ako ochotne sa lyže stáčajú dolu
  brake: 2.6, skid: 0.5,
  gateW: 0.25, gateGap: 1.15,      // polovica šírky bránky a rozstup, v dlaždiciach
  par: 1.2,                        // inštruktor je o pätinu pomalší než bezchybný výpočet, aby sa dal poraziť
  miss: 2,                         // sekundy navyše za vynechanú bránku
  fall: 1.5, count: 2.4,
  kmh: 44,                         // rýchlosť na ukazovateli
  keep: 40,                        // koľko najlepších časov sa pamätá
  hz: 8, trMax: 990, ghosts: 12    // súper: vzoriek za sekundu, najdlhší záznam a koľko záznamov slalomu sa ukladá
};
const blankRd = () => ({ best: {}, fore: -1 });
let myRun = null;                  // práve prebiehajúca jazda

/* ---------- Trať ---------- */

const rdOpen = (x, z, m) => { const a = Math.floor(x), b = Math.floor(z); return inMap(a, b) && (m || openT)[idx(a, b)] === 1; };
/* Najkratšia cesta dolu, ktorá sa drží v strede zjazdovky, nie pri kraji. */
function rdTiles(start, f) {
  let layer = new Map([[start, { c: 0, p: null, i: start }]]);
  const edge = i => { const x = i % W, y = (i - x) / W; return (parkT[i] ? 2 : 0) + (inMap(x - 1, y) && openT[i - 1] ? 0 : 0.12) + (inMap(x + 1, y) && openT[i + 1] ? 0 : 0.12); };
  for (let d = f[start]; d > 0; d--) {
    const nx = new Map();
    for (const [c, o] of layer) {
      const x = c % W, y = (c - x) / W;
      for (const [dx, dy] of NB) {
        if (!inMap(x + dx, y + dy)) continue;
        const n = idx(x + dx, y + dy);
        if (!openT[n] || f[n] !== d - 1 || elev[n] > elev[c] + EPS) continue;
        const v = o.c + (dx && dy ? 1.414 : 1) + edge(n), q = nx.get(n);
        if (!q || v < q.c - 1e-9) nx.set(n, { c: v, p: o, i: n });
      }
    }
    if (!nx.size) return null;
    layer = nx;
  }
  let o = null;
  for (const q of layer.values()) if (!o || q.c < o.c) o = q;
  const out = [];
  for (; o; o = o.p) out.unshift(o.i);
  return out;
}
/* Hladká čiara stredom trate: body [x, z] po desatine dlaždice. */
function rdLine(tiles) {
  let P = tiles.map(i => {
    const x = i % W, y = (i - x) / W;
    let sx = 0, sy = 0, n = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (inMap(x + a, y + b) && openT[idx(x + a, y + b)]) { sx += x + a + 0.5; sy += y + b + 0.5; n++; }
    return [(sx / n + x + 0.5) / 2, (sy / n + y + 0.5) / 2];
  });
  for (let r = 0; r < 3; r++) P = P.map((p, i) => {
    if (!i || i === P.length - 1) return p;
    const q = [(P[i - 1][0] + 2 * p[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * p[1] + P[i + 1][1]) / 4];
    return rdOpen(q[0], q[1]) ? q : p;
  });
  const out = [P[0].slice()];
  let left = 0.1;
  for (let i = 1; i < P.length; i++) {
    let [ax, az] = P[i - 1];
    const [bx, bz] = P[i], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    let at = left;
    for (; at <= L; at += 0.1) out.push([ax + ux * at, az + uz * at]);
    left = at - L;
  }
  return out;
}
/* Trať od lanovky l k uzlu to (0 = dedina), alebo null, keď tam teraz nevedie otvorená zjazdovka. */
function rdCourse(l, to) {
  const r = !S.su && l && l._routes && l._routes.find(q => q.to === to);
  if (!r) return null;
  if (r.c === undefined) r.c = rdMake(l, to, r);        // trasy sa pri každej zmene zjazdoviek tvoria nanovo, trať s nimi
  return r.c;
}
function rdMake(l, to, r) {
  const f = fields.get(to);
  if (!f || !(f[r.start] >= 4 && f[r.start] < INF)) return null;
  const tiles = rdTiles(r.start, f);
  if (!tiles) return null;
  const L = rdLine(tiles), n = L.length, dir = i => { const a = L[Math.max(0, i - 4)], b = L[Math.min(n - 1, i + 4)]; return Math.atan2(b[0] - a[0], b[1] - a[1]); };
  let hash = 7;
  for (const i of tiles) hash = (Math.imul(hash, 31) + i) | 0;
  const gates = [], step = Math.round(RD.gateGap * 10);
  let side = hash & 1 ? 1 : -1;
  for (let i = step; i < n - 9; i += step) {
    const h = dir(i), rx = -Math.cos(h), rz = Math.sin(h);
    let w = 0;
    while (w < 1.2 && rdOpen(L[i][0] + rx * side * (w + 0.05), L[i][1] + rz * side * (w + 0.05))) w += 0.05;
    const off = clamp(w - RD.gateW - 0.06, 0, 0.42) * side;
    gates.push({ x: L[i][0] + rx * off, z: L[i][1] + rz * off, h, i, hit: 0 });
    side = -side;
  }
  const by = [0, 0, 0];
  for (const i of tiles) by[diff[i]]++;
  return { l: l.id, to, key: 't' + (hash >>> 0).toString(36), L, gates, len: tiles.length, by, h: dir(0), end: { x: L[n - 1][0], z: L[n - 1][1], h: dir(n - 1), i: n - 1 } };
}

/* ---------- Pohyb ---------- */

/* Nová jazda. c = trať, slalom = bránky a čas; at = { x, z, h } preberá riadenie od hosťa uprostred svahu. */
function rdStart(c, slalom, at, ob, feats) {
  const s = at || { x: c.L[0][0], z: c.L[0][1], h: c.h };
  const grid = new Map();
  for (const o of ob || []) {
    const R = Math.ceil(o[2]);
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const k = Math.floor(o[0]) + a + ',' + (Math.floor(o[1]) + b); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
  }
  return {
    c, slalom: !!slalom, x: s.x, z: s.z, h: s.h, d: s.h, v: at ? 0.8 : 0, w: 0, st: slalom || (c.park && !at) ? 'count' : 'go', t: 0, wait: slalom || c.park ? RD.count : 0,
    feats: feats || [], y: 0, sp: 0, air: null, rail: null, bal: 0, pts: 0, tricks: 0, done: {}, bestT: { n: '', p: 0 },      // snowpark
    gates: slalom ? c.gates.map(g => ({ ...g })) : [], gi: 0, miss: 0, fall: 0, falls: 0, bump: at ? 2 : 0, top: 0, skid: 0, off: false, lost: false, msg: '', msgT: 0, open: openT.slice(), grid,
    gt: 0, tr: !at && (slalom || c.park) ? [] : null, ghost: at ? null : rdRival(c, slalom)
  };
}
const rdSay = (r, t, s) => { r.msg = t; r.msgT = s || 1.1; };
const rdTime = r => r.t + r.miss * RD.miss;
const wrapPi = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/* Aký je sneh pod lyžami: 0 prašan mimo trate, 1 rozbitý svah, 2 upravený. */
function rdSnow(r) {
  if (!rdOpen(r.x, r.z, r.open)) return 0;
  return hash2(Math.floor(r.x), Math.floor(r.z), seed + 77) < RS.groomQ ? 2 : 1;      // tie isté diely, ktoré upravené aj vyzerajú
}
/* Prešiel lyžiar rovinou bránky alebo cieľa? Vráti bočnú odchýlku alebo null. */
function rdCross(p, ox, oz, x, z) {
  const sh = Math.sin(p.h), ch = Math.cos(p.h), a = (ox - p.x) * sh + (oz - p.z) * ch, b = (x - p.x) * sh + (z - p.z) * ch;
  if (a > 0 || b <= 0) return null;
  const k = a === b ? 1 : a / (a - b), px = ox + (x - ox) * k, pz = oz + (z - oz) * k;
  return (px - p.x) * -ch + (pz - p.z) * sh;
}
/* Jeden krok. inp = { steer: −1 vľavo až 1 vpravo, tuck, brake }, people = kto stojí v ceste. */
function rdStep(r, inp, dt, people) {
  if (r.msgT > 0) r.msgT -= dt;
  if (r.bump > 0) r.bump -= dt;
  if (r.st === 'count') { r.wait -= dt; if (r.wait <= 0) { r.st = 'go'; r.v = 0.7; rdSay(r, 'Štart!', 0.8); } return; }
  const done = r.st === 'done';
  if (r.st === 'go') r.t += dt;
  if (r.fall > 0) { r.fall -= dt; r.v = 0; r.w = 0; r.d = r.h; return; }
  if (r.feats.length && rdParkStep(r, inp, dt)) return;
  const ox = r.x, oz = r.z, sn = rdSnow(r), i = idx(clamp(Math.floor(r.x), 0, W - 1), clamp(Math.floor(r.z), 0, H - 1));
  const thin = sn ? clamp((28 - snowDepth(i)) / 14, 0, 1) : 0, brake = done || inp.brake, tuck = r.tuck = !!inp.tuck && !brake, steer = done ? 0 : clamp(inp.steer, -1, 1);
  r.w += (steer - r.w) * Math.min(1, dt * (steer * r.w < 0 || !steer ? RD.ease[1] : RD.ease[0]));      // krátky stlak = malý oblúk
  if (!steer && !done && sn) {                                                       // pustené lyže sa samy stáčajú po spádnici, ako naozaj
    const q = 0.15, gx = hW(r.x - q, r.z) - hW(r.x + q, r.z), gz = hW(r.x, r.z - q) - hW(r.x, r.z + q), a = wrapPi(Math.atan2(gx, gz) - r.h);
    if (Math.abs(a) < 2) r.h = wrapPi(r.h + clamp(a * 2, -1, 1) * RD.fallLine * Math.min(1, Math.hypot(gx, gz) / (2 * q) * 4) * dt);
  }
  r.h = wrapPi(r.h - r.w * RD.turn * (tuck ? RD.tuckTurn : 1) * clamp(1.25 - r.v * 0.16, 0.7, 1.1) * dt);
  /* lyže držia podľa snehu, telo za nimi zaostáva a zošúvanie berie rýchlosť */
  const grip = (sn === 2 ? 8 : sn === 1 ? 4.2 : 3) * (1 - 0.35 * thin), lag = wrapPi(r.h - r.d);
  r.d = wrapPi(r.d + lag * (1 - Math.exp(-grip * dt)));
  r.skid = clamp(Math.abs(lag) * 1.6 + (brake ? 0.7 : 0), 0, 1) * Math.min(1, r.v);
  const sh = Math.sin(r.d), ch = Math.cos(r.d), e = 0.12, m = (hW(r.x + sh * e, r.z + ch * e) - hW(r.x - sh * e, r.z - ch * e)) / (2 * e);
  const mu = RD.mu + thin * 0.05 + (sn === 1 ? 0.02 : sn ? 0 : 0.16), k = RD.k * (tuck ? 1 : RD.up) * (sn ? 1 : 2.2);
  let a = -RD.g * m / Math.hypot(1, m) - RD.g * mu - k * r.v * r.v - RD.skid * r.v * Math.abs(Math.sin(lag));
  if (brake) a -= RD.brake * Math.min(1, r.v * 3);
  r.v = Math.max(0, r.v + a * dt);
  if (!brake && r.v < 0.45) r.v = Math.min(0.45, r.v + 1.4 * dt);                      // odpichovanie palicami: nikde sa nedá uviaznuť
  if (r.v > r.top) r.top = r.v;
  r.x = clamp(r.x + sh * r.v * dt, 0.3, W - 0.3); r.z = clamp(r.z + ch * r.v * dt, 0.3, H - 0.3);
  if (r.feats.length) rdParkHit(r, ox, oz);
  if (done) return;
  /* náraz do stromu, skaly, stĺpa alebo stavby */
  for (const o of r.grid.get(Math.floor(r.x) + ',' + Math.floor(r.z)) || []) {
    const dx = r.x - o[0], dz = r.z - o[1], q = Math.hypot(dx, dz) || 1e-4, R = o[2] + 0.04;
    if (q >= R) continue;
    r.x = o[0] + dx / q * (R + 0.02); r.z = o[1] + dz / q * (R + 0.02);
    if (r.v > 0.75) { r.fall = RD.fall; r.falls++; r.v = 0; rdSay(r, 'Pád!', 1.2); }
    r.h = r.d = wrapPi(r.h + clamp(wrapPi(Math.atan2(dx, dz) - r.h), -1.1, 1.1));      // otočí sa od prekážky
    break;
  }
  if (r.bump <= 0 && people) for (const p of people) if (Math.hypot(p[0] - r.x, p[1] - r.z) < 0.085 + (p[2] || 0)) { r.v *= 0.35; r.bump = 1.2; rdSay(r, 'Pozor na ľudí!'); break; }
  /* bránky a cieľ; kto zíde ďaleko od trate, musí sa vrátiť */
  const far = (p, l) => Math.abs(l) > (p === r.c.end ? 1.6 : 2);
  while (r.gi < r.gates.length) {
    const g = r.gates[r.gi], lat = rdCross(g, ox, oz, r.x, r.z);
    if (lat == null || far(g, lat)) break;
    g.lat = lat; g.hit = Math.abs(lat) <= RD.gateW ? 1 : -1;
    if (g.hit < 0) { r.miss++; rdSay(r, 'Vedľa! +' + RD.miss + ' s'); }
    g.at = rdTime(r);
    r.gi++;
  }
  if (r.slalom) {
    const lat = r.gi >= r.gates.length ? rdCross(r.c.end, ox, oz, r.x, r.z) : null;
    if (lat != null && !far(r.c.end, lat)) { r.st = 'done'; return; }
    const g = r.gates[r.gi] || r.c.end, back = (r.x - g.x) * Math.sin(g.h) + (r.z - g.z) * Math.cos(g.h);
    r.lost = back > 0.25;                                                             // minul bránku ďaleko od trate
  } else if (r.c.park) {
    const lat = rdCross(r.c.end, ox, oz, r.x, r.z), e = r.c.end;
    if ((lat != null && !far(e, lat)) || (r.x - e.x) * Math.sin(e.h) + (r.z - e.z) * Math.cos(e.h) > 0 && Math.hypot(r.x - e.x, r.z - e.z) < 2.5) r.st = 'done';
    else if (sn === 0 && !rdOpen(ox, oz, r.open) && fields.get(0)[idx(Math.floor(r.x), Math.floor(r.z))] === 0) r.st = 'done';
  } else {
    const j = idx(Math.floor(r.x), Math.floor(r.z)), f = fields.get(r.c.to);
    if (f && f[j] === 0) r.st = 'done';
  }
  r.off = sn === 0;
}

/* ---------- Súper: záznam najlepšej jazdy ----------
   Poloha, výška, smer a náklon osemkrát za sekundu ako celé čísla; prvá päťka je celá, ďalšie sú rozdiely,
   aby bola uložená hra malá. Súper nič nepočíta, len prehrá, čo sa naozaj stalo. */
const RD_Q = [256, 256, 200, 50, 20];
const rdPose = r => [r.x, r.z, r.y, r.h + r.sp, r.fall > 0 ? 1.3 : r.rail ? r.bal * 0.3 : r.w * 0.3];
/* Krok jazdy aj so záznamom. Ide ďalej aj za cieľom, kým lyžiar dobrzďuje. */
function rdTick(r, inp, dt, people) {
  if (r.st === 'count') { rdStep(r, inp, dt, people); return; }
  const p = r.tr && rdPose(r);
  rdStep(r, inp, dt, people);
  r.gt += dt;
  if (!p) return;
  const q = rdPose(r), R = r.rec || (r.rec = { q: [0, 0, 0, 0, 0], a: p[3], n: 0 });
  const turn = wrapPi(q[3] - p[3]);
  while (r.tr && R.n / RD.hz <= r.gt + 1e-9) {
    if (R.n >= RD.trMax) { r.tr = null; return; }                        // príliš dlhá jazda sa ako súper neukladá
    const k = clamp((R.n / RD.hz - r.gt + dt) / dt, 0, 1);
    for (let j = 0; j < 5; j++) {
      const v = Math.round((j === 3 ? R.a + turn * k : lerp(p[j], q[j], k)) * RD_Q[j]);
      r.tr.push(v - R.q[j]);
      R.q[j] = v;
    }
    R.n++;
  }
  R.a += turn;                                                          // smer bez skokov cez celý kruh
}
/* Skontroluje záznam z uloženej hry; vráti ho, alebo null. */
function rdTrackOk(a) {
  if (!Array.isArray(a) || a.length < 10 || a.length % 5 || a.length > RD.trMax * 5) return null;
  let x = 0, z = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isInteger(a[i]) || Math.abs(a[i]) > 20000) return null;
    if (i % 5 === 0) x += a[i]; else if (i % 5 === 1) { z += a[i]; if (x < 0 || z < 0 || x > W * RD_Q[0] || z > H * RD_Q[1]) return null; }
  }
  return a;
}
const rdSplits = a => (Array.isArray(a) && a.length <= 100 && a.every(v => isNum(v) && v > 0 && v < 3600) ? a : []);
/* Záznam pre túto trať, alebo null: ešte nie je, alebo je súper vypnutý. */
function rdRival(c, slalom) {
  if (S.rd.hide) return null;
  const o = slalom ? S.rd.best[c.key] : c.park && c.park.rec && c.park.rec.n === c.park.ln.length ? c.park.rec : null, a = o && rdTrackOk(o.g);
  if (!a) return null;
  const P = new Float32Array(a.length), q = [0, 0, 0, 0, 0];
  for (let i = 0; i < a.length; i++) { q[i % 5] += a[i]; P[i] = q[i % 5] / RD_Q[i % 5]; }
  return { P, n: a.length / 5, s: rdSplits(o.s), t: o.t || 0, p: o.p || 0 };
}
/* Kde bol súper v čase t: [x, z, výška, smer, náklon, koľko sekúnd je už na konci]. */
function rdRivalAt(g, t) {
  const u = clamp(t * RD.hz, 0, g.n - 1), i = Math.min(g.n - 2, Math.floor(u)), k = u - i, out = [];
  for (let j = 0; j < 5; j++) {
    const v = m => g.P[clamp(m, 0, g.n - 1) * 5 + j], a = v(i - 1), b = v(i), c = v(i + 1), d = v(i + 2);
    out.push(j > 1 ? lerp(b, c, k) : b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a))));      // poloha hladko, ostatné po úsekoch
  }
  out.push(Math.max(0, t - (g.n - 1) / RD.hz));
  return out;
}
/* Náskok pri poslednej bránke v sekundách, mínus = pred súperom; null, kým nie je čo porovnať. */
function rdGap(r) {
  const g = r.ghost;
  if (!g || !r.slalom) return null;
  if (r.st === 'done') return g.t ? rdTime(r) - g.t : null;
  return r.gi && g.s.length === r.gates.length ? r.gates[r.gi - 1].at - g.s[r.gi - 1] : null;
}
/* Na ktorom úseku stratil najviac: { i, d }, alebo null, keď nikde výrazne. */
function rdLoss(r) {
  const g = r.ghost;
  if (!g || !r.slalom || r.st !== 'done' || g.s.length !== r.gates.length) return null;
  let was = 0, top = null;
  for (let i = 0; i <= r.gates.length; i++) {
    const d = i < r.gates.length ? r.gates[i].at - g.s[i] : rdTime(r) - g.t;
    if (d - was >= 0.2 && (!top || d - was > top.d)) top = { i, d: d - was };
    was = d;
  }
  return top;
}

/* ---------- Čas inštruktora ----------
   Vzorová jazda po tej istej trati a na tom istom snehu. Kto ju prekoná, je naozaj dobrý. */
function rdPilot(r, look) {
  const p = r.gates[r.gi] || r.c.end, q = r.gates[r.gi + 1] || r.c.end, d = Math.hypot(p.x - r.x, p.z - r.z);
  const k = p === q ? 0 : clamp((look - d) / look, 0, 1) * 0.6, tx = lerp(p.x, q.x, k), tz = lerp(p.z, q.z, k);
  /* medzi vzdialenými bodmi ide stredom trate, nie skratkou cez les */
  const L = r.c.L;
  let bi = r.li || 0, bd = 1e9;
  for (let i = bi; i < Math.min(L.length, bi + 14); i++) { const e = Math.hypot(L[i][0] - r.x, L[i][1] - r.z); if (e < bd) { bd = e; bi = i; } }
  r.li = bi;
  const c = L[Math.min(L.length - 1, bi + 8)], far = clamp((d - 0.9) / 0.6, 0, 1), ax = lerp(tx, c[0], far), az = lerp(tz, c[1], far);
  const w = -wrapPi(Math.atan2(ax - r.x, az - r.z) - r.h);
  return { steer: clamp(w * 3.2, -1, 1), tuck: Math.abs(w) < 0.16, brake: false };
}
function rdPar(c) {
  if (c.par) return c.par;
  let best = null;
  for (const look of [0.35, 0.55, 0.75]) {
    const r = rdStart(c, true, null, []);
    r.st = 'go'; r.v = 0.7;
    for (let n = 0; n < 7200 && r.st !== 'done'; n++) rdStep(r, rdPilot(r, look), 1 / 60);
    if (r.st === 'done' && (best == null || rdTime(r) < best)) best = rdTime(r);
  }
  return (c.par = Math.round((best || c.len) * RD.par * 100) / 100);
}

/* ---------- Časy a predjazdec ---------- */

const rdBest = c => { const b = S.rd.best[c.key]; return b ? b.t : null; };
/* Dnes sú preteky a predjazdec ešte nešiel. */
const rdRace = () => !S.su && !S.today.closed && S.rd.fore !== evDay() && S.ev.due.some(q => q.id === 'preteky' && q.day === evDay());
/* Zapíše slalom. Vráti { t, best, prev, par, fore }: fore = čo povedali na preteky. */
function rdFinish(r, asFore) {
  const t = Math.round(rdTime(r) * 100) / 100, B = S.rd.best, k = r.c.key, prev = B[k] ? B[k].t : null, par = rdPar(r.c), out = { t, prev, par, best: prev == null || t < prev, fore: null };
  if (out.best) {
    B[k] = { t, d: evDay() };
    if (r.tr && r.tr.length >= 10) {
      B[k].g = r.tr.slice(); B[k].s = r.gates.map(g => Math.round(g.at * 100) / 100);
      const old = Object.keys(B).filter(q => B[q].g && q !== k).sort((a, b) => B[b].d - B[a].d);
      for (const q of old.slice(RD.ghosts - 1)) { delete B[q].g; delete B[q].s; }      // čas ostáva, len záznam starej jazdy zmizne
    }
  }
  const ks = Object.keys(B);
  if (ks.length > RD.keep) { ks.sort((a, b) => B[a].d - B[b].d); for (const q of ks.slice(0, ks.length - RD.keep)) if (q !== k) delete B[q]; }
  if (asFore && rdRace()) {
    S.rd.fore = evDay();
    const g = !r.miss && t <= par * 1.12 ? 1.2 : t <= par * 1.35 ? 0.5 : 0;
    if (g) evRep(g);
    out.fore = g > 1 ? 'Diváci tlieskali, správca strediska vie jazdiť! Reputácia +1,2.' : g ? 'Slušná jazda, trať je pripravená. Reputácia +0,5.' : 'Trať je vyskúšaná. O čase predjazdca sa taktne mlčí.';
    panelDirty = true;
  }
  return out;
}
function cleanRd(o) {
  const B = blankRd();
  if (!isObj(o)) return B;
  if (isNum(o.fore)) B.fore = Math.floor(o.fore);
  if (o.hide) B.hide = 1;
  let kept = 0;
  if (isObj(o.best)) for (const k of Object.keys(o.best).slice(0, RD.keep)) {
    const v = o.best[k];
    if (/^t[0-9a-z]{1,8}$/.test(k) && isObj(v) && isNum(v.t) && v.t > 0) {
      B.best[k] = { t: clamp(v.t, 1, 3600), d: isNum(v.d) ? Math.floor(v.d) : 0 };
      const g = kept < RD.ghosts && rdTrackOk(v.g);
      if (g) { kept++; B.best[k].g = g; B.best[k].s = rdSplits(v.s); }
    }
  }
  return B;
}
