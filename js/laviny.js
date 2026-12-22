'use strict';
/* Biela dolina: lavíny. Čerstvý sneh sa na strmom svahu drží len slabo a pár dní trvá, kým si sadne.
   Z odtrhových miest ide lavína dolu po spádnici, preto môže ohroziť aj miernu zjazdovku pod strmým svahom.
   Stav je v S.av: load = koľko cm nesadnutého snehu drží na svahoch, auto = čo robiť ráno (0 pýtať sa,
   1 zavrieť, 2 odstreliť), shut = dnes zavreté diely, hit = zasypané diely, fall = lavína, ktorá dnes spadne. */

const AV = {
  settle: 0.45,                          // koľko z napätia ostane po jednej noci
  slope: [34, 22],                       // od akého sklonu (v %) sa sneh trhá a o koľko viac znamená plné riziko
  wood: 0.3, guard: 0.12,                // čo z rizika ostane v lese a pri zábranách
  deg: [5, 13, 20, 29],                  // hranice 2. až 5. stupňa
  p: [0, 0, 0, 0.2, 0.38, 0.6],          // ako často padne lavína, keď sa svah nechá otvorený
  len: 7, flat: 17,                      // najdlhšia dráha v dieloch a sklon, na ktorom sa sneh zastaví
  blast: 660                             // odstrel: do 11:00 je zavreté
};
const AV_N = ['', 'malé', 'mierne', 'zvýšené', 'veľké', 'veľmi veľké'];
const blankAv = () => ({ load: 0, auto: 0, shut: null, hit: [], fall: null, n: 0 });

const avDeg = new Uint8Array(N);         // dnešný stupeň nebezpečenstva na každom diele, 1 až 5
const avSrc = new Uint8Array(N);         // odtrhové miesto nad zjazdovkou: 1 nechránené, 2 so zábranami
const avBury = new Uint8Array(N);        // zasypané diely
const avShutT = new Uint8Array(N);       // diely zavreté dnešnou uzáverou
const avGuard = new Uint8Array(N);
let avPaths = [], avKey = '';

/* Spádnica z každého dosť strmého dielu. Terén sa počas hry nemení, preto stačí raz pre každú horu. */
function avPathsNow() {
  const k = worldKey();
  if (k === avKey) return avPaths;
  avKey = k; avPaths = new Array(N).fill(null);
  for (let i = 0; i < N; i++) {
    if (slopeP[i] <= AV.slope[0]) continue;
    const p = [i];
    for (let c = i; p.length < AV.len;) {
      const x = c % W, y = (c - x) / W;
      let b = -1;
      for (const [dx, dy] of NB) if (inMap(x + dx, y + dy)) { const n = idx(x + dx, y + dy); if (elev[n] < elev[c] && (b < 0 || elev[n] < elev[b])) b = n; }
      if (b < 0 || (tileObj[b] && tileObj[b].k === 'v')) break;
      p.push(b); c = b;
      if (slopeP[b] < AV.flat) break;
    }
    avPaths[i] = p;
  }
  return avPaths;
}
const avSteep = i => clamp((slopeP[i] - AV.slope[0]) / AV.slope[1], 0, 1.2) * (terr[i] === 1 && !S.piste[i] ? AV.wood : 1);
const avDegOf = v => 1 + AV.deg.filter(d => v >= d).length;

/* Prepočíta mapu nebezpečenstva. Volá sa ráno a po každej zmene stavieb. */
function avCalc() {
  avDeg.fill(0); avSrc.fill(0); avBury.fill(0); avShutT.fill(0); avGuard.fill(0);
  if (S.su || !S.av) return;
  const P = avPathsNow(), R = BUILDINGS.zabrana.radius, Q = Math.ceil(R);
  for (const b of S.buildings) {
    if (b.type !== 'zabrana') continue;
    for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) if (Math.hypot(dx, dy) <= R && inMap(b.x + dx, b.y + dy)) avGuard[idx(b.x + dx, b.y + dy)] = 1;
  }
  const val = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (!P[i]) continue;
    const k = avSteep(i);
    if (k > 0.25 && P[i].some(t => S.piste[t])) avSrc[i] = avGuard[i] ? 2 : 1;
    const v = S.av.load * k * (avGuard[i] ? AV.guard : 1);
    P[i].forEach((t, n) => { const q = v * (1 - 0.05 * n); if (q > val[t]) val[t] = q; });
  }
  for (let i = 0; i < N; i++) avDeg[i] = avDegOf(val[i]);
  for (const h of S.av.hit) for (const t of h.t) avBury[t] = 1;
  if (evBlack) {
    if (S.av.shut) for (const t of S.av.shut) avShutT[t] = 1;
    else for (let i = 0; i < N; i++) if (diff[i] === 2) avShutT[i] = 1;          // uzávera z hry spred tejto verzie
  }
}
/* Diel zavretý pre lavíny: uzávera alebo zasypaný svah. */
const evShut = i => avBury[i] === 1 || (evBlack && avShutT[i] === 1);

/* Prehľad pre kartu strediska: najvyšší stupeň na zjazdovkách, ohrozené diely, odtrhové miesta. */
function avState() {
  let top = 0, bad = 0, src = 0, safe = 0;
  for (let i = 0; i < N; i++) {
    if (avSrc[i] === 1) src++; else if (avSrc[i] === 2) safe++;
    if (!S.piste[i] || avBury[i]) continue;
    if (avDeg[i] > top) top = avDeg[i];
    if (avDeg[i] >= 3) bad++;
  }
  return { top, bad, src, safe };
}
/* Koľko odtrhových miest nad zjazdovkami by zábrany na tomto mieste zabezpečili. */
function avGain(x, y) {
  let n = 0;
  for (let i = 0; i < N; i++) if (avSrc[i] === 1 && Math.hypot(i % W - x, Math.floor(i / W) - y) <= BUILDINGS.zabrana.radius) n++;
  return n;
}
const avNeed = () => !S.su && !!S.av && !evBlack && avState().top >= 3;
const avChance = d => AV.p[d] * Math.max(0.6, 1 - 0.06 * crew('zachranar'));
const avOdds = p => 'v ' + Math.round(p * 10) + ' prípadoch z 10';

/* Noc: nový sneh napätie zvýši, čas a pokoj ho znížia. Vietor vo fujavici sneh naveje, oteplenie ho zaťaží vodou. */
function avNight(w) {
  const A = S.av;
  let v = A.load * AV.settle + w.snowfall * (w.type === 'blizzard' ? 1.25 : 1);
  if (w.temp > 1) v *= 1.3;
  A.load = Math.round(clamp(v, 0, 70) * 10) / 10;
}
/* Ráno: skončí sa včerajšia uzávera a ratraky uvoľnia zasypané diely. */
function avMorning() {
  const A = S.av, d = evDay();
  if (S.su) { A.load = 0; A.hit = []; A.fall = null; A.shut = null; return; }
  A.hit = A.hit.filter(h => h.to >= d);
  if (A.fall && A.fall.day !== d) A.fall = null;
  if (!evBlack) A.shut = null;
}
/* Vyberie miesto, kde sa lavína odtrhne: čím väčšie nebezpečenstvo nad zjazdovkou, tým skôr práve tam. */
function avPick(list) {
  const P = avPathsNow(), on = new Set(list), c = [], w = [];
  for (let i = 0; i < N; i++) {
    if (!P[i] || !P[i].some(t => on.has(t))) continue;
    const v = avSteep(i) * (avGuard[i] ? AV.guard : 1) * P[i].filter(t => on.has(t)).length;
    if (v > 0) { c.push(i); w.push(v * v); }
  }
  return c.length ? pickWeighted(c, w) : -1;
}
/* Naplánuje lavínu na dnes. quiet = spadne na zavretý svah. */
function avPlan(list, quiet) {
  const at = avPick(list);
  if (at < 0) return;
  S.av.fall = { day: evDay(), at: Math.round(570 + Math.random() * 270), i: at, quiet: quiet ? 1 : 0 };
}
/* Lavína spadne: zasype pás široký až tri diely a všetko, čo z neho patrí zjazdovkám, treba odpratať. */
function avFall(i, quiet) {
  const A = S.av, P = avPathsNow(), x = i % W, swept = new Set(P[i] || []);
  for (const dx of [-1, 1]) if (inMap(x + dx, 0) && P[i + dx] && avSteep(i + dx) > 0.2 && !avGuard[i + dx]) for (const t of P[i + dx]) swept.add(t);
  const all = [...swept].filter(t => !(tileObj[t] && tileObj[t].k === 'v')), hit = all.filter(t => S.piste[t]);
  const days = RS.groomers >= 3 ? 1 : RS.groomers ? 2 : 3;
  const r = { at: i, path: (P[i] || [i]).slice(), all, n: hit.length, black: hit.filter(t => diff[t] === 2).length, quiet, days, people: 0, fine: 0 };
  if (hit.length) A.hit.push({ t: hit, to: evDay() + days });
  A.load = Math.round(A.load * 0.35 * 10) / 10;
  A.n++;
  if (!quiet) {
    for (const s of skiers) {
      if (s.st !== 'ski' || !swept.has(idx(clamp(Math.floor(s.x), 0, W - 1), clamp(Math.floor(s.y), 0, H - 1)))) continue;
      r.people++; s.leave = true; mood(s, 'event', -25);
    }
    r.fine = evSum(1.2);
    addExp('event', r.fine);
    const rep = S.rep;
    evRep(-6 - Math.min(3, r.people)); evAll('event', -8);
    r.rep = S.rep - rep;
  }
  navDirty = true; staticDirty = true; terrainDirty = true; panelDirty = true;
  notify('avalanche', r);
  return r;
}
/* V každom kroku simulácie: spustí naplánovanú lavínu. */
function avTick() {
  const f = S.av && S.av.fall;
  if (!f || f.day !== evDay() || S.clock < f.at) return;
  S.av.fall = null;
  avFall(f.i, !!f.quiet);
}

/* Ranné rozhodnutie používa rovnaké okno ako ostatné udalosti. */
EVENTS.lavina = {
  t: 'Lavínové nebezpečenstvo', w: 0, av: 1, at: [495, 515],
  ok: avNeed,
  make() {
    const st = avState(), list = [];
    for (let i = 0; i < N; i++) if (S.piste[i] && avDeg[i] >= 3) list.push(i);
    const acc = S.lifts.filter(l => l._acc).map(l => l.id);
    S.av.shut = list; evBlack = true; rebuildNav();
    const cut = S.lifts.filter(l => acc.includes(l.id) && !l._acc).map(l => l.name);
    S.av.shut = null; evBlack = false; rebuildNav();
    return { deg: st.top, list, cut, black: list.some(i => diff[i] === 2), blast: evSum(0.12), p: avChance(st.top) };
  },
  text: p => 'Horská služba hlási ' + p.deg + '. stupeň z piatich, ' + AV_N[p.deg] + ' nebezpečenstvo. Ohrozuje ' + p.list.length + (p.list.length === 1 ? ' diel' : p.list.length < 5 ? ' diely' : ' dielov') + ' zjazdoviek.' + (p.cut.length ? ' Bez nich sa hostia nedostanú na: ' + p.cut.join(', ') + '.' : ''),
  opts: p => [
    { t: 'Zavrieť ohrozené zjazdovky', d: 'Do večera. Bezpečné a zadarmo, zajtra sa svah posúdi znova.' + (p.black ? ' Skúsení lyžiari budú sklamaní.' : ''), go() {
      S.av.shut = p.list; evAdd('black', 1, 0, 1, 'Ohrozené zjazdovky sú zavreté pre lavíny');
      S.today.avMood = p.black ? 1 : 0;
      if (Math.random() < p.p * 0.6) avPlan(p.list, true);
      return 'Pri vstupoch na ohrozené zjazdovky visia siete a výstražné tabule.';
    } },
    { t: 'Odstreliť lavínu', d: 'Ohrozené zjazdovky budú zavreté do 11:00, potom sú bezpečné.', c: p.blast, go() {
      S.av.shut = p.list; evAdd('black', 1, 0, 1, 'Odstrel lavíny do 11:00', AV.blast);
      const at = avPick(p.list);
      S.av.load = Math.round(S.av.load * 0.2 * 10) / 10;
      if (at >= 0) notify('avalanche', { at, path: avPathsNow()[at].slice(), blast: 1, all: [], n: 0 });
      return 'Nálož uvoľnila sneh kontrolovane. O jedenástej sa svah otvorí.';
    } },
    { t: 'Nechať otvorené', d: 'Riskneš to. Asi ' + avOdds(p.p) + ' lavína spadne, zasype zjazdovku a dostaneš pokutu.', go() {
      if (Math.random() < p.p) avPlan(p.list, false);
      return 'Zjazdovky ostali otvorené a experti si užívajú prašan. Horská služba svah sleduje.';
    } }
  ]
};
/* Hráč si môže zvoliť, že ráno rozhodne horská služba sama. Vráti true, keď je rozhodnuté bez okna. */
function avAuto() {
  const L = evLive;
  if (!L || L.id !== 'lavina' || !S.av.auto) return false;
  const k = S.av.auto === 2 && S.money >= L.opts[1].c ? 1 : 0, r = evChoose(k);
  notify('avauto', { k, res: r.res });
  return true;
}

/* Údaje z uloženej hry, ktorú mohol napísať ktokoľvek. */
function cleanAv(a) {
  const A = blankAv(), num = v => typeof v === 'number' && isFinite(v), tiles = t => (Array.isArray(t) ? [...new Set(t.filter(v => Number.isInteger(v) && v >= 0 && v < N))] : null);
  if (!a || typeof a !== 'object') return A;
  if (num(a.load)) A.load = clamp(a.load, 0, 70);
  if ([0, 1, 2].includes(a.auto)) A.auto = a.auto;
  A.shut = tiles(a.shut);
  if (Array.isArray(a.hit)) A.hit = a.hit.filter(h => h && num(h.to) && Array.isArray(h.t)).slice(0, 10).map(h => ({ t: tiles(h.t), to: h.to }));
  const f = a.fall;
  if (f && num(f.day) && num(f.at) && Number.isInteger(f.i) && f.i >= 0 && f.i < N) A.fall = { day: f.day, at: f.at, i: f.i, quiet: f.quiet ? 1 : 0 };
  if (num(a.n)) A.n = clamp(Math.floor(a.n), 0, 1e6);
  return A;
}
