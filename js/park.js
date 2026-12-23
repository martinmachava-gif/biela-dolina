'use strict';
/* Biela dolina: snowpark. Stojí priamo na zjazdovke: b.ln sú jej diely zhora dole, na každom úseku medzi nimi je jedna
   prekážka. b.lv je veľkosť 1 až 3, b.c stav prekážok 0 až 100, b.mn úprava 0 až 2, b.rec hráčov rekord { p, d, n, g }: body, deň, počet dielov a záznam jazdy.
   Hostia so s.fs = 1 prišli kvôli parku; s.pb je park, do ktorého práve mieria, a s.pi poradie dielu, na ktorom v ňom sú. */

const PARK = {
  seg: [3, 5, 7],                  // koľko prekážok má ktorá veľkosť
  up: [0, 12000, 22000],           // cena rozšírenia
  n: ['Malý', 'Stredný', 'Veľký'],
  snow: [30, 38, 46],              // cm snehu, z ktorých sa dajú prekážky postaviť
  draw: [20, 44, 74],              // koľko jazdcov láka
  keep: [70, 110, 160],            // € denne bez úpravy
  shape: [                         // úprava: cena za veľkosť a o koľko bodov sa stav za noc zlepší; rozbitý park sa opravuje rýchlejšie
    { n: 'Žiadna', c: 0, up: 0, d: 'Prekážky sa rozbíjajú a nikto ich neopravuje. Rozbitý park znamená viac úrazov.' },
    { n: 'Občasná', c: 30, up: 10, d: 'Partia s hrabľami opraví najhoršie miesta. V pokojnom počasí to stačí.' },
    { n: 'Každú noc', c: 75, up: 24, d: 'Prekážky sú ráno ako nové, aj po rušnom dni alebo snežení.' }
  ],
  /* druh prekážky na každom úseku: b = box, r = zábradlie, číslo = skok danej veľkosti */
  plan: [['b', 0, 'r'], ['b', 0, 'r', 1, 1], ['b', 0, 'r', 1, 'b', 2, 'r']],
  lip: 0.42, land: 0.86,           // odraz a dopad ako podiel dĺžky úseku
  hKick: [0.09, 0.13, 0.17], hAir: [0.13, 0.2, 0.28], hRail: 0.055,
  wide: 0.15
};
const PARK_WHY = {
  su: 'V lete park nestojí, v zime ho postavia nanovo.',
  off: 'Park je zavretý. Platíš zaň 30 % bežných nákladov.',
  snow: 'Na prekážky je málo snehu.',
  dark: 'Večer je zavretý, neosvetľujú ho stožiare.',
  shut: 'Zjazdovka pod parkom je dnes zavretá.',
  path: 'Do parku sa nedá dostať. Musí nad ním stáť lanovka a dolu z neho pokračovať zjazdovka.'
};
const isPark = b => b.type === 'snowpark';
const parks = () => S.buildings.filter(isPark);
const parkT = new Uint8Array(N);             // 1 = diel zjazdovky, na ktorom stoja prekážky
const parkF = new Map();                     // id parku -> vzdialenosť k jeho hornému dielu
const parkCost = b => PARK.keep[b.lv - 1] + PARK.shape[b.mn].c * b.lv;
const parkQ = b => b.c / 100;

/* ---------- Stavanie ---------- */

/* Diely parku od (x, y) dolu, najviac seg + 1. Drží smer a zatočí len vtedy, keď sa rovno ísť nedá. */
function parkLine(x, y, seg, own) {
  const out = [idx(x, y)], free = i => S.piste[i] && diff[i] < 2 && (!tileObj[i] || (own && tileObj[i].o === own));
  if (!free(out[0])) return out.slice(1);
  let px = 0, py = 0;
  while (out.length <= seg) {
    const c = out[out.length - 1], cx = c % W, cy = (c - cx) / W;
    let best = -1, bv = -1e9, bx = 0, by = 0;
    for (const [dx, dy] of NB) {
      if (!inMap(cx + dx, cy + dy)) continue;
      const n = idx(cx + dx, cy + dy), L = dx && dy ? 1.414 : 1, drop = (elev[c] - elev[n]) / L;
      if (!free(n) || drop <= 0.001 || out.includes(n)) continue;
      const turn = px || py ? (dx * px + dy * py) / (L * Math.hypot(px, py)) : 1;
      if (turn < 0.7) continue;
      const v = drop * 12 + turn * 3 - (L > 1 ? 0.25 : 0);
      if (v > bv) { bv = v; best = n; bx = dx; by = dy; }
    }
    if (best < 0) break;
    out.push(best); px = bx; py = by;
  }
  return out;
}
/* Prečo sa tu park postaviť nedá, inak ''. */
function parkBad(x, y, seg, own) {
  const i = idx(x, y);
  if (S.su) return 'v lete sa park stavať nedá';
  if (tileObj[i] && !(own && tileObj[i].o === own)) return 'miesto je obsadené';
  if (!S.piste[i]) return 'patrí na zjazdovku';
  if (diff[i] === 2) return 'svah je tu príliš strmý';
  const ln = parkLine(x, y, seg, own);
  if (ln.length <= seg) return 'pod týmto miestom treba aspoň ' + seg + ' voľných dielov modrej alebo červenej zjazdovky';
  for (const t of ln) {
    const tx = t % W + 0.5, ty = Math.floor(t / W) + 0.5;
    for (const l of S.lifts) {
      if (distSeg(tx, ty, l.x1 + 0.5, l.y1 + 0.5, l.x2 + 0.5, l.y2 + 0.5) < 0.62) return 'pod lanovkou sa park stavať nedá';
      if (inQueueZone(l, tx, ty, 0.3)) return 'tu stojí rad na lanovku';
    }
  }
  return '';
}
function parkInit(b) { Object.assign(b, { lv: 1, c: 100, mn: 1, ln: parkLine(b.x, b.y, PARK.seg[0]) }); }
/* Prečo sa park rozšíriť nedá: '' áno, 'max' už je najväčší, inak dôvod. */
function parkUpBad(b) {
  if (b.lv >= 3) return 'max';
  const bad = parkBad(b.x, b.y, PARK.seg[b.lv], b);
  return bad || (S.money < PARK.up[b.lv] ? 'chýbajú peniaze' : '');
}
function parkUp(b) {
  if (parkUpBad(b)) return false;
  const c = PARK.up[b.lv], old = { lv: b.lv, ln: b.ln, c: b.c };
  b.lv++; b.ln = parkLine(b.x, b.y, PARK.seg[b.lv - 1], b); b.c = 100; b.cost = (b.cost || BUILDINGS.snowpark.cost) + c;
  spend(c);
  undoPush({ k: 'sp', b, old, c });
  rebuildTileObj(); navDirty = true; staticDirty = true; panelDirty = true;
  return true;
}
function parkUndo(a) {
  Object.assign(a.b, a.old);
  a.b.cost -= a.c;
  parkLeave(a.b);
  rebuildTileObj();
}
/* Jazdci, ktorí do parku mieria alebo v ňom sú, pokračujú po bežnej zjazdovke. */
function parkLeave(b) { for (const s of skiers) if (s.pb === b) s.pb = null; }

/* ---------- Napojenie na zjazdovky ---------- */

/* Volá sa z rebuildNav, keď sú hotové trasy od lanoviek. */
function parkNav() {
  parkT.fill(0); parkF.clear();
  for (const l of S.lifts) { l._park = false; for (const r of l._routes) r.pk = null; }
  for (const b of parks()) {
    const end = b.ln[b.ln.length - 1];
    let low = 1e9, shut = false, dark = false;
    for (const i of b.ln) { low = Math.min(low, snowDepth(i)); if (!openT[i]) { shut = true; if (nightNow && !litT[i]) dark = true; } }
    b._low = low;
    b._why = S.su ? 'su' : b.off ? 'off' : low < PARK.snow[b.lv - 1] ? 'snow' : dark ? 'dark' : shut ? 'shut' : '';
    if (!S.su) for (const i of b.ln) parkT[i] = 1;
    if (b._why) continue;
    const f = bfs([b.ln[0]]);
    let ok = false;
    b._st = {};                                                       // pri ktorej lanovke sa kde nastupuje na cestu do parku
    for (const l of S.lifts) {
      let bs = -1, bd = INF;
      for (const s of openNear(l.x2, l.y2, 1, 1)) if (f[s] < bd) { bd = f[s]; bs = s; }
      if (bs < 0) continue;
      b._st[l.id] = bs;
      for (const r of l._routes) if (fields.get(r.to)[end] < INF) { (r.pk = r.pk || []).push(b); l._park = ok = true; }
    }
    if (ok) parkF.set(b.id, f); else b._why = 'path';
  }
}
/* Čo park pridá stredisku: jazdci navyše a vyššia primeraná cena skipasu. Druhý park láka menej než prvý. */
function parkStats() {
  const v = parks().filter(b => !b._why).map(b => PARK.draw[b.lv - 1] * (0.35 + 0.65 * parkQ(b))).sort((a, b) => b - a);
  const draw = v.reduce((a, q, i) => a + q / (1 + i * 1.2), 0);
  return { n: v.length, draw, fair: Math.min(3, draw * 0.045) };
}

/* ---------- Hostia ---------- */

/* Z bežného hosťa spraví jazdca do parku: mladší, aspoň pokročilý, väčšinou na snoubord. */
function parkGuest(s) {
  const age = 14 + Math.floor(Math.random() * 15);
  s.fs = 1; s.pr = 0;
  s.nm = (age - 9 + 58 * Math.floor(Math.random() * 460)) * 37 + Math.floor(Math.random() * 37);
  s.bd = Math.random() < 0.7 ? 1 : 0;
  s.skill = Math.max(1, s.skill);
  s.hunger += 0.15;
}
/* Jazdec si hore vyberie park, do ktorého sa zvolenou trasou dostane. */
function parkAim(s, r) {
  s.pb = null; s.pi = -1;
  if (!s.fs || s.leave || !r.pk) return;
  const a = r.pk.filter(b => !b._why);
  if (a.length) s.pb = pickWeighted(a, a.map(b => b.lv * (0.3 + parkQ(b))));
}
/* Ďalší diel na ceste k parku a cez park, alebo -1, keď už má pokračovať bežnou trasou. */
function parkNext(s) {
  const b = s.pb, f = parkF.get(b.id);
  if (!f || b._why) { s.pb = null; return -1; }
  if (s.pi < 0 && s.cur === b.ln[0]) s.pi = 0;
  if (s.pi >= 0) {
    if (b.ln[s.pi] !== s.cur) { s.pb = null; return -1; }          // park sa medzitým zmenil
    if (s.pi === b.ln.length - 1) { parkDone(s, b); s.pb = null; return -1; }
    return b.ln[++s.pi];
  }
  const cx = s.cur % W, cy = (s.cur - cx) / W;
  let pick = -1, tot = 0;
  for (const [dx, dy] of NB) {
    if (!inMap(cx + dx, cy + dy)) continue;
    const n = idx(cx + dx, cy + dy);
    if (!openT[n] || f[n] >= f[s.cur] || elev[n] > elev[s.cur] + EPS) continue;
    const w = parkT[n] && n !== b.ln[0] ? 0.05 : 1;
    tot += w;
    if (Math.random() * tot < w) pick = n;
  }
  if (pick < 0) s.pb = null;
  return pick;
}
/* Riziko úrazu na jednu jazdu parkom. V rozbitom parku je mnohonásobné. */
const parkRisk = b => (0.00012 + 0.0025 * Math.pow(1 - parkQ(b), 2)) * (0.6 + 0.4 * b.lv) * (S.ev.safe === S.season ? 0.5 : 1);
function parkDone(s, b) {
  bDay(b).n++;
  mood(s, 'park', (1.4 + 1.1 * b.lv) * (0.25 + 0.75 * parkQ(b)) / (1 + 0.16 * s.pr));
  s.pr++;
  s.energy -= 0.01;
  if (b.c < 40) complain('parkbad', s); else if (b.c > 70 && b.lv > 1 && Math.random() < 0.15) complain('parkgood', s);
  if (!(S.season === 1 && S.day < 3) && Math.random() < parkRisk(b)) {
    S.today.hurt = (S.today.hurt || 0) + 1;
    s.leave = true;
    mood(s, 'parkhurt', -20);
    evRep(-0.5);
    notify('warn', 'Úraz v snowparku: ' + evWho(s) + ' zle dopadol' + (typeof fem === 'function' && fem(s) ? 'a' : '') + '. Horská služba je na mieste.' + (b.c < 50 ? ' Prekážky sú v zlom stave.' : ''));
  }
}
/* Večer: opotrebovanie podľa jázd a počasia, potom nočná úprava. Bez ratraku zvládne partia len polovicu práce. */
function parkEvening(w) {
  for (const b of parks()) {
    const n = bDay(b).n, tt = b.tot || (b.tot = { n: 0, days: 0 });
    b.prev = { n };
    tt.n += n; tt.days++;
    if (S.su) continue;
    const wear = 3 + (b.off ? 0 : n * 0.16 / Math.sqrt(b.lv)) + Math.min(18, (w.snowfall || 0) * 0.7) + Math.max(0, w.temp) * 2 + (w.type === 'rain' ? 8 : 0);
    b.c = Math.round(clamp(b.c - wear + (b.off ? 0 : PARK.shape[b.mn].up * (1 + (100 - b.c) / 50) * (RS.groomers ? 1 : 0.5)), 0, 100) * 10) / 10;
  }
}

/* ---------- Prekážky ----------
   Tie isté údaje používa kreslenie, hostia aj hráčova jazda. Úsek začína v strede jedného dielu a končí v strede ďalšieho. */
function parkFeats(b) {
  const out = [], P = PARK.plan[b.lv - 1];
  for (let i = 0; i < b.ln.length - 1 && i < P.length; i++) {
    const a = b.ln[i], c = b.ln[i + 1], x = a % W + 0.5, z = Math.floor(a / W) + 0.5, dx = c % W + 0.5 - x, dz = Math.floor(c / W) + 0.5 - z, len = Math.hypot(dx, dz), k = P[i];
    out.push({ i, x, z, len, ux: dx / len, uz: dz / len, h: Math.atan2(dx, dz), k: typeof k === 'number' ? 'k' : k, s: typeof k === 'number' ? k : 0 });
  }
  return out;
}
/* Výška snehu alebo zábradlia nad svahom v mieste p (0 až 1) úseku. */
function featTop(f, p) {
  if (f.k !== 'k') return p > 0.24 && p < 0.8 ? PARK.hRail : 0;
  const H0 = PARK.hKick[f.s];
  if (p >= 0.16 && p <= PARK.lip) { const u = (p - 0.16) / (PARK.lip - 0.16); return H0 * u * u; }
  if (p > 0.6) return H0 * 0.55 * Math.sin(Math.PI * clamp((p - 0.6) / 0.4, 0, 1));      // dopadisko
  return 0;
}
/* Hosť na úseku: výška nad svahom a podiel letu 0 až 1 (alebo -1, keď neletí). */
function featRide(f, p) {
  if (f.k !== 'k') {
    const up = clamp((p - 0.14) / 0.1, 0, 1), dn = clamp((0.9 - p) / 0.1, 0, 1);
    return { y: PARK.hRail * Math.min(up, dn), u: -1 };
  }
  if (p <= PARK.lip || p >= PARK.land) return { y: featTop(f, p), u: -1 };
  const u = (p - PARK.lip) / (PARK.land - PARK.lip);
  return { y: lerp(PARK.hKick[f.s], featTop(f, PARK.land), u) + 4 * PARK.hAir[f.s] * u * (1 - u), u };
}

/* ---------- Vlastná jazda parkom ---------- */

/* Trať: krátky rozjazd nad parkom, prekážky a výjazd. Null, keď sa park teraz zlyžovať nedá. */
function parkCourse(b) {
  if (S.su || b.off || b.ln.some(i => !openT[i]) || b._why === 'snow') return null;
  const T = b.ln.slice(), step = (a, c) => [c % W - a % W, Math.floor(c / W) - Math.floor(a / W)];
  let [dx, dy] = step(T[0], T[1]);
  for (let k = 0; k < 2; k++) {                                      // rozjazd: rovno hore, kým je tam otvorená zjazdovka
    const x = T[0] % W - dx, y = Math.floor(T[0] / W) - dy;
    if (!inMap(x, y) || !openT[idx(x, y)] || elev[idx(x, y)] < elev[T[0]] - EPS) break;
    T.unshift(idx(x, y));
  }
  const L = [];
  for (let i = 0; i < T.length - 1; i++) {
    const ax = T[i] % W + 0.5, az = Math.floor(T[i] / W) + 0.5, bx = T[i + 1] % W + 0.5, bz = Math.floor(T[i + 1] / W) + 0.5, n = Math.round(Math.hypot(bx - ax, bz - az) * 10);
    for (let q = i ? 1 : 0; q <= n; q++) L.push([lerp(ax, bx, q / n), lerp(az, bz, q / n)]);
  }
  const n = L.length, dir = (p, q) => Math.atan2(q[0] - p[0], q[1] - p[1]), F = parkFeats(b), by = [0, 0, 0];
  for (const i of b.ln) by[diff[i]]++;
  return { l: 0, to: 0, key: 'p' + b.id, L, gates: [], len: T.length, by, h: dir(L[0], L[3]), park: b, n: F.length, goal: parkGoal(F), end: { x: L[n - 1][0], z: L[n - 1][1], h: dir(L[n - 4], L[n - 1]), i: n - 1 } };
}
const parkAllFeats = () => (S.su ? [] : parks().flatMap(parkFeats));
const trickPts = n => 90 * n + 12 * n * n;                          // n = počet polotočiek
const kickPts = s => 40 + 30 * s;
/* Koľko bodov dáva slušný domáci jazdec: na malom skoku 180, na väčších 360, a k tomu zábradlia. */
const parkGoal = F => Math.round(F.reduce((a, f) => a + (f.k === 'k' ? kickPts(f.s) + trickPts(f.s ? 2 : 1) : 80), 0) * 0.8 / 10) * 10;
const RP = {
  air: [0.85, 1.1, 1.4],           // sekundy letu pri správnej rýchlosti; let je oproti jazde spomalený, aby sa dal stihnúť trik
  v: 1.15,                         // správna rýchlosť na odraze
  spin: 7, ease: 7,                // najvyššia rýchlosť rotácie a ako rýchlo sa rozbehne
  clean: 0.55, dirty: 0.95,        // odchýlka od násobku 180° pri dopade: čistý, tesný, inak pád
  grab: 0.35, grabPts: 60,
  slide: 0.6                       // spomalenie na zábradlí
};
/* Poloha voči úseku: p pozdĺž (0 až 1) a l do strany. */
const featAt = (f, x, z) => { const a = x - f.x, b = z - f.z; return { p: (a * f.ux + b * f.uz) / f.len, l: a * f.uz - b * f.ux }; };
function rdTrick(r, name, pts) {
  const n = r.done[name] = (r.done[name] || 0) + 1;
  pts = Math.round(pts * (n > 1 ? 0.6 : 1) / 5) * 5;                 // opakovaný trik má menšiu cenu
  r.pts += pts; r.tricks++;
  if (pts > r.bestT.p) r.bestT = { n: name, p: pts };
  rdSay(r, name + ' +' + pts, 1.3);
}
/* Let a jazda po zábradlí. Vráti true, keď tento krok vybavil a bežný pohyb sa nemá počítať. */
function rdParkStep(r, inp, dt) {
  if (r.air) {
    const A = r.air, st = clamp(inp.steer || 0, -1, 1), hold = inp.brake || (inp.tuck && !inp.auto);
    A.w += (st * RP.spin - A.w) * Math.min(1, dt * RP.ease * (st ? 1 : 0.7));
    r.sp -= A.w * dt;                                                 // doprava sa smer zmenšuje
    if (hold) A.grab += dt;
    A.t += dt;
    const u = Math.min(1, A.t / A.T), sh = Math.sin(r.d), ch = Math.cos(r.d);
    r.x = clamp(r.x + sh * A.D * dt / A.T, 0.3, W - 0.3); r.z = clamp(r.z + ch * A.D * dt / A.T, 0.3, H - 0.3);
    r.y = A.y0 * (1 - u) + 4 * A.h * u * (1 - u);
    r.tuck = hold; r.w = 0; r.skid = 0;
    if (u < 1) return true;
    /* dopad */
    r.air = null; r.y = 0;
    const n = Math.round(Math.abs(r.sp) / Math.PI), dev = Math.abs(Math.abs(r.sp) - n * Math.PI), near = A.k < 0.7 || A.k > 1.4;
    r.sp = wrapPi(r.sp);
    if (dev > RP.dirty) { r.fall = RD.fall; r.falls++; r.v = 0; r.sp = 0; rdSay(r, 'Pád!', 1.2); return true; }
    const name = [n ? String(n * 180) : '', A.grab >= RP.grab ? (n ? '+ grab' : 'Grab') : ''].filter(Boolean).join(' ') || 'Skok';
    const ok = dev <= RP.clean && !near;
    rdTrick(r, name + (dev > RP.clean ? ', tesne' : near ? (A.k < 1 ? ', krátky' : ', pridlhý') : ''), (kickPts(A.s) + trickPts(n) + (A.grab >= RP.grab ? RP.grabPts : 0)) * (ok ? 1 : 0.5));
    if (!ok) r.v *= 0.7;
    return true;
  }
  if (r.sp) { const q = r.sp * Math.exp(-dt * 7); r.sp = Math.abs(q) < 0.02 ? 0 : q; }      // po dopade na opačnú stranu sa plynule otočí späť
  if (r.rail) {
    const f = r.rail.f, st = clamp(inp.steer || 0, -1, 1), v = Math.max(0.5, r.v) * RP.slide;
    r.bal += (r.bal * 2.1 + r.rail.dr + st * 2.6) * dt;
    r.x += f.ux * v * dt; r.z += f.uz * v * dt; r.h = r.d = f.h; r.w = 0; r.skid = 0;
    const p = featAt(f, r.x, r.z).p;
    r.y = featRide(f, p).y;
    if (Math.abs(r.bal) > 1) { r.rail = null; r.y = 0; r.v *= 0.6; r.x -= f.uz * Math.sign(r.bal) * 0.1; r.z += f.ux * Math.sign(r.bal) * 0.1; r.bal = 0; rdSay(r, 'Zošmyknuté', 1); }
    else if (p >= 0.86) { r.rail = null; r.y = 0; r.bal = 0; rdTrick(r, f.k === 'b' ? 'Box' : 'Zábradlie', f.k === 'b' ? 70 : 90); }
    return true;
  }
  return false;
}
/* Po bežnom kroku z (ox, oz): nábeh na skok, odraz a najazd na zábradlie. */
function rdParkHit(r, ox, oz) {
  r.y = 0;
  for (const f of r.feats) {
    if (Math.abs(r.x - f.x) > 1.6 || Math.abs(r.z - f.z) > 1.6) continue;
    const a = featAt(f, ox, oz), b = featAt(f, r.x, r.z);
    if (b.p < 0 || b.p > 1 || Math.abs(b.l) > PARK.wide) continue;
    const off = Math.abs(wrapPi(r.d - f.h));
    if (f.k === 'k') {
      if (off < 1) r.y = featTop(f, b.p);
      if (a.p < PARK.lip && b.p >= PARK.lip && off < 0.8 && r.v > 0.4) {
        const k = clamp(r.v / RP.v, 0.4, 1.7);                       // ako ďaleko a dlho poletí
        r.air = { t: 0, T: RP.air[f.s] * Math.sqrt(k), D: (PARK.land - PARK.lip) * f.len * k, h: PARK.hAir[f.s] * k, y0: PARK.hKick[f.s], k, s: f.s, w: 0, grab: 0 };
        r.sp = 0; r.y = PARK.hKick[f.s];
      }
    } else if (a.p < 0.2 && b.p >= 0.2 && Math.abs(b.l) < (f.k === 'b' ? 0.11 : 0.08) && off < 0.5) {
      r.rail = { f, dr: (hash2(f.i, r.tricks, 31) - 0.5) * 0.5 };
      r.bal = clamp(-b.l * 3, -0.35, 0.35);                          // + je doprava
      /* nohy si samy nájdu stred */
      r.x -= f.uz * b.l; r.z += f.ux * b.l;
    }
    return;
  }
}
/* Zapíše výsledok jazdy parkom. */
function parkFinish(r) {
  const b = r.c.park, prev = b.rec ? b.rec.p : null, out = { p: r.pts, prev, best: r.pts > 0 && (prev == null || r.pts > prev), goal: r.c.goal };
  if (out.best) { b.rec = { p: r.pts, d: evDay() }; if (r.tr && r.tr.length >= 10) { b.rec.n = b.ln.length; b.rec.g = r.tr.slice(); } }
  panelDirty = true;
  return out;
}

/* ---------- Udalosť ---------- */

const parkShow = () => parks().filter(b => !b._why && b.lv >= 2).sort((a, b) => b.lv - a.lv || b.c - a.c)[0] || null;
Object.assign(EVENTS, {
  skoky: {
    t: 'Súťaž v skokoch', w: 1.3, at: [540, 800],
    ok: () => { const b = parkShow(); return !!b && b.c >= 50 && S.day < SEASON_DAYS - 6 && (S.today.expected || 0) >= 40; },
    make: () => ({ d: 3, big: evSum(0.55), small: evSum(0.18) }),
    text: p => 'Partia okolo freestylovej série hľadá snowpark na súťaž o tri dni (' + dateStr(S.day + p.d) + '). Predpoveď: ' + evWeather(p.d) + '. Pokazí ju fujavica, hmla, dážď alebo park v zlom stave. Dnes je na ' + Math.round(parkShow() ? parkShow().c : 0) + ' %.',
    opts: p => [
      { t: 'Veľká súťaž s hudbou', d: 'Ceny, rozhodcovia a DJ. Príde asi o 35 % viac ľudí, ak majú kde zaparkovať. Keď to vyjde, sponzor prispeje.', c: p.big, go() { evAdd('vis', 1.35, p.d, 1, 'Súťaž v skokoch'); evLater('skoky', p.d, { k: 1, back: Math.round(p.big * 0.7 / 100) * 100 }); return 'Pozvánky letia po sieťach. Dovtedy nech je park upravený.'; } },
      { t: 'Malý domáci súboj', d: 'Kto skočí najkrajšie, má skipas zadarmo.', c: p.small, go() { evAdd('vis', 1.12, p.d, 1, 'Domáci súboj v skokoch'); evLater('skoky', p.d, { k: 0.45, back: 0 }); return 'Miestni už trénujú.'; } },
      { t: 'Odmietnuť', d: 'Park ostane len pre bežných hostí.', go: () => 'Organizátori poďakovali a skúsia to inde.' }
    ]
  }
});
EV_DUE.skoky = p => {
  const w = S.weather.type, b = parkShow(), bad = ['blizzard', 'fog', 'rain'].includes(w) ? WEATHER[w].n.toLowerCase() : !b ? 'zatvorený snowpark' : b.c < 55 ? 'rozbité skoky' : '';
  if (bad) { evRep(-2.5 * p.k); return ['Súťaž v skokoch nevyšla: ' + bad + '.', -1]; }
  if (p.back) addInc('event', p.back);
  evRep(4 * p.k); evAdd('vis', 1 + 0.1 * p.k, 1, 4, 'Ohlas po súťaži v skokoch');
  return ['Súťaž v skokoch mala úspech.' + (p.back ? ' Sponzor prispel ' + fmt(p.back) + '.' : ''), 1];
};

/* ---------- Uloženie ---------- */

/* Opraví park z cudzej uloženej hry, alebo vráti false, keď na tom mieste stáť nemôže. */
function cleanPark(b, piste) {
  const ok = Array.isArray(b.ln) && b.ln.length >= 4 && b.ln.length <= 8 && b.ln[0] === idx(b.x, b.y) && new Set(b.ln).size === b.ln.length
    && b.ln.every((t, i) => Number.isInteger(t) && t >= 0 && t < N && piste[t] && (!i || (Math.abs(t % W - b.ln[i - 1] % W) <= 1 && Math.abs(Math.floor(t / W) - Math.floor(b.ln[i - 1] / W)) <= 1)));
  if (!ok) return false;
  b.lv = clamp(Number.isInteger(b.lv) ? b.lv : 1, 1, 3);
  while (b.lv > 1 && b.ln.length !== PARK.seg[b.lv - 1] + 1) b.lv--;
  b.ln = b.ln.slice(0, PARK.seg[b.lv - 1] + 1);
  b.c = isNum(b.c) ? clamp(b.c, 0, 100) : 100;
  if (![0, 1, 2].includes(b.mn)) b.mn = 1;
  if (b.cost != null && !isNum(b.cost)) delete b.cost;
  if (b.rec != null) {
    const v = b.rec;
    if (isObj(v) && isNum(v.p) && v.p > 0) {
      b.rec = { p: Math.min(99999, Math.round(v.p)), d: isNum(v.d) ? Math.floor(v.d) : 0 };
      if (Number.isInteger(v.n) && rdTrackOk(v.g)) { b.rec.n = v.n; b.rec.g = v.g; }
    } else delete b.rec;
  }
  return true;
}
