'use strict';
/* Biela dolina: leto. Medzi dvoma zimami sa dá na SUMMER_DAYS dní otvoriť letná prevádzka. Beží na tej istej
   simulácii ako zima: hostia sa vyvezú sedačkou alebo kabínkou a po zelených svahoch zídu pešo alebo na bicykli.
   Stav je v S.su = { d: deň leta, ask: čaká sa na rozhodnutie, last: dnes je posledný deň }, v zime je null.
   S.season je už číslo nasledujúcej zimy a S.day je 0. S.off sčítava letné dni, aby evDay() plynul bez medzier.
   Kým trvá leto, S.price je cena letného lístka; zimná počká v S.wprice, letná sa do ďalšieho roka uloží do S.lprice. */

const SU = {
  lift: 0.35,          // prevádzka lanovky v lete ako podiel zimnej
  piste: 2,            // kosenie a údržba chodníkov, € denne za diel
  idle: 0.3,           // zimná budova, ktorá v lete stojí
  bikeFee: 29,         // € za požičanie bicykla
  bikeCap: 45,         // požičaných bicyklov denne na jeden bikepark
  bikeShare: 0.4,      // koľko cyklistov príde bez vlastného bicykla
  viewReach: 6         // ako ďaleko od hornej stanice zájdu hostia na vyhliadku
};
const SU_KINDS = { pes: 'na turistike', bic: 'na bicykli', rod: 'na výlete s rodinou' };
const SU_SPEED = { pes: 0.55, bic: 1.15, rod: 0.45 };
const HIKE_VAL = [1, 0.8, 0.1];                       // pešo je príjemnejší miernejší svah
const suIdle = l => !!S.su && l.type === 'vlek';      // vlek v lete stojí, pešieho ani cyklistu nevyvezie
const isFun = b => !!BUILDINGS[b.type].slots;
const guestVal = s => (s.k && s.k !== 'bic' ? HIKE_VAL : VAL[s.skill]);

/* ---------- Začiatok a koniec leta ---------- */

/* Prečo sa leto otvoriť nedá: '' znamená, že sa dá. */
function summerBlock() {
  if (S.sc && !S.sc.done) return 'sc';
  const keep = S.su;
  S.su = { d: 0 };
  rebuildNav();
  const ok = nodeLifts(0).length > 0 && RS.openN > 0;
  S.su = keep;
  rebuildNav();
  return ok ? '' : 'lift';
}
function startSummer() {
  S.su = { d: 0, ask: 1, last: 0 };
  S.snow = 0; S.art.fill(0);
  S.weather = genSummerWeather(null); S.fc = null;
  S.ev.next = evDay() + 2;
  rebuildNav();
  S.wprice = S.price;
  S.price = S.lprice || Math.max(1, Math.round(RS.fair));
  startDay();
}
function startWinter() {
  S.su = null;
  S.snow = MT().start - 8 + Math.random() * 14;
  S.art.fill(0);
  S.weather = genWeather(0, null, climNow());
  S.fc = null;
}
/* Koniec leta; skip = hráč ho vôbec neotvoril. */
function endSummer(skip) {
  const sum = { year: S.season - 1, vis: S.tot.vis, inc: S.tot.inc, exp: S.tot.exp, build: S.tot.build, days: S.su.d };
  if (!skip) S.lprice = S.price;
  S.price = S.wprice || S.price;
  S.tot = { inc: 0, exp: 0, vis: 0, build: skip ? S.tot.build : 0 };
  evSeasonEnd();
  startWinter();
  startDay();
  if (!skip) notify('summer', sum);
}
/* Rozhodnutie po zime. Zavrieť už bežiace leto sa dá len k večeru, aby sa zaplatili dnešné náklady. */
function summerChoose(open) {
  if (!S.su) return;
  if (open) { S.su.ask = 0; return; }
  if (S.su.ask) endSummer(true); else S.su.last = 1;
}

/* ---------- Počasie, dopyt a cena ---------- */

function genSummerWeather(prev) {
  let temp = 21 + (Math.random() - 0.5) * 12;
  if (prev) temp = temp * 0.6 + prev.temp * 0.4;
  const r = Math.random(), type = r < 0.55 ? 'sun' : r < 0.8 ? 'cloud' : r < 0.95 ? 'rain' : 'fog';
  if (type === 'rain') temp -= 4; else if (type === 'fog') temp -= 3; else if (type === 'sun') temp += 1.5;
  return { temp: Math.round(clamp(temp, 9, 32)), type, snowfall: 0 };
}
const viewLift = b => S.lifts.find(l => l.type !== 'vlek' && Math.hypot(l.x2 - b.x, l.y2 - b.y) <= SU.viewReach);
/* Čo láka ktorých hostí. Druhá rovnaká stavba pridá menej než prvá. */
function summerDraw(st) {
  const n = t => S.buildings.filter(b => b.type === t).length, top = S.lifts.reduce((a, l) => (l._acc ? Math.max(a, elev[idx(l.x2, l.y2)]) : a), 0) + (st.pk.open ? 0.25 : 0);
  const views = S.buildings.filter(b => b.type === 'vyhliadka' && viewLift(b)).length, food = S.buildings.some(b => BUILDINGS[b.type].cap && !b.off) ? 1 : 0.8;
  const bikes = n('bikepark'), parks = n('lanpark'), len = Math.min(1.3, Math.pow(st.openN / 60, 0.6));
  return {
    pes: (17 + 34 * top + 1.5 * st.liftScore + 34 * Math.sqrt(views)) * food,
    bic: bikes ? (34 + 20 * (st.variety - 1)) * Math.sqrt(bikes) * (0.5 + 0.7 * len) : 0,
    rod: (16 + 0.8 * st.liftScore + 44 * Math.pow(parks, 0.6) + 8 * Math.min(1, views)) * food,
    top, views, bikes, parks
  };
}
function summerFair(st) {
  const d = st.su;
  return Math.min(40, (5 + 7 * d.top + 0.45 * st.liftScore + (d.views ? 1.5 : 0) + (d.bikes ? 2 : 0) + (d.parks ? 1 : 0)) * (0.7 + S.rep / 100 * 0.6));
}
function summerVisitors() {
  const st = RS, t = S.today, df = dayFactor(calDay()), pf = priceFactor(), d = st.su;
  let k = projVis() * (0.35 + S.rep / 100 * 1.15) * df * (S.weather.type === 'rain' ? 0.35 : WEATHER[S.weather.type].vis) * pf * evMod('vis') * (0.9 + Math.random() * 0.2);
  if (S.marketing > 0) k *= 1 + ECON.marketingBoost;
  t.mix = [d.pes, d.bic, d.rod];
  const pot = (d.pes + d.bic + d.rod) * k;
  if (pot > dayRoom() * 1.08) t.parkFull = true;
  const occ = Math.min(1, clamp(0.15 + S.rep / 100 * 0.7, 0, 1) * (df > 1 ? 1 : 0.75) * svcLevel('hotel').dem);
  t.hotel = Math.round(st.hotels * ECON.hotelBeds * occ); t.spa = spaBeds(occ);
  return dayTrain(Math.round(Math.min(pot, dayRoom()))) + t.hotel + t.spa;
}

/* Odhad pred otvorením leta: hostia a výsledok v priemerný deň pri dnešnom stave strediska. */
function summerGuess() {
  const st = RS, d = st.su, pf = priceFactor(), v0 = (d.pes + d.bic + d.rod) * (0.35 + S.rep / 100 * 1.15) * 0.95 * pf;
  const beds = st.hotels * ECON.hotelBeds * Math.min(1, clamp(0.15 + S.rep / 100 * 0.7, 0, 1) * 0.85 * svcLevel('hotel').dem);
  const all = d.pes + d.bic + d.rod, v = Math.min(v0, st.parking * 0.95) + beds, food = S.buildings.some(b => BUILDINGS[b.type].cap && !b.off) ? 4 : 0;
  const pes = v * d.pes / all, bic = v * d.bic / all, rod = v * d.rod / all;
  const inc = v * (S.price + food) + beds * svcPrice('hotel') + Math.min(bic * SU.bikeShare, d.bikes * SU.bikeCap) * SU.bikeFee
    + (d.views ? (pes + rod * 0.8) * 0.8 * BUILDINGS.vyhliadka.price : 0) + (d.parks ? Math.min(d.parks * 150, rod * 0.9 + pes * 0.15) * BUILDINGS.lanpark.price : 0);
  return { vis: Math.round(v), net: Math.round(inc * 0.92 - fixedCosts().sum) };
}

/* ---------- Letní hostia ---------- */

function spawnSummer(bus) {
  const t = S.today, k = bus ? bus.k || 'rod' : pickWeighted(['pes', 'bic', 'rod'], t.mix || [1, 0, 1]), r = Math.random();
  const kid = bus && bus.kids, pr = bus ? bus.pr : S.price;
  const s = {
    k, x: BASE.x + 0.5 + (Math.random() - 0.5) * 4, y: BASE.y - 0.4, st: 'walk',
    skill: k === 'bic' ? (r < 0.3 ? 0 : r < 0.75 ? 1 : 2) : 0, ci: Math.floor(Math.random() * JACKETS.length),
    sat: 50, energy: 0.8 + Math.random() * 0.2, hunger: 0.3 + Math.random() * 0.4,
    runs: 0, wait: 0, leave: false, val: 0, len: 0, q: 0, ph: Math.random() * 6.28, seen: {}, novel: 0, rk: 0, cm: {},
    nm: kid ? Math.floor(Math.random() * 400) * 2146 + Math.floor(Math.random() * 185) : Math.floor(Math.random() * 1e6),
    mf: {}, tr: [], eve: false, sp: { ticket: pr }, t0: S.clock, wt: 0, km: 0, meals: 0, done: {},
    want: k === 'rod' ? 1 : 1 + (Math.random() < 0.4 ? 1 : 0),       // koľkokrát chce ísť pešo dolu; cyklista jazdí, kým vládze
    hg: guestBed()
  };
  if (t.film) mood(s, 'event', t.film);
  const ratio = pr / RS.fair;
  mood(s, 'price', clamp((1 - ratio) * 22, -18, 10));
  if (ratio > 1.25) complain('price', s); else if (ratio < 0.8) complain('cheap', s);
  addInc('ticket', pr);
  if (k === 'bic' && Math.random() < SU.bikeShare) {
    if ((t.bikes || 0) < RS.su.bikes * SU.bikeCap) { t.bikes = (t.bikes || 0) + 1; addInc('bike', SU.bikeFee); s.sp.bike = SU.bikeFee; }
    else { mood(s, 'nobike', -5); complain('nobike', s); }
  }
  t.vis++; t[k] = (t[k] || 0) + 1;
  skiers.push(s);
  walkTo(s, BASE_PT.x + (Math.random() - 0.5) * 2.4, BASE_PT.y + (Math.random() - 0.5) * 0.4, 'node', 0);
}

/* Vyhliadka alebo lanové centrum v dosahu, kde hosť dnes ešte nebol. Vráti true, keď tam ide. */
function tryFun(s, x, y, resume, arg) {
  if (s.leave || s.k === 'bic') return false;
  let best = null, bd = 1e9, full = false;
  for (const b of S.buildings) {
    const B = BUILDINGS[b.type];
    if (!B.slots || s.done[b.type]) continue;
    if (b.type === 'lanpark' && s.k === 'pes' && s.nm % 10 > 1) continue;          // na lanové centrum idú hlavne rodiny
    const d = Math.hypot(b.x + 0.5 - x, b.y + 0.5 - y);
    if (d > (b.type === 'lanpark' ? 9 : SU.viewReach + 0.5)) continue;
    if ((b._occ || 0) >= B.slots) { full = true; continue; }
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) { if (full) complain('fullfun', s); return false; }
  best._occ = (best._occ || 0) + 1;
  s.resume = resume; s.rarg = arg;
  walkTo(s, best.x + 0.5, best.y + 0.62, 'fun', best);
  return true;
}
function doneFun(s) {
  const b = s.arg, B = BUILDINGS[b.type], d = bDay(b);
  b._occ = Math.max(0, (b._occ || 0) - 1);
  addInc('fun', B.price); s.sp.fun = (s.sp.fun || 0) + B.price;
  d.n++; d.inc += B.price;
  s.done[b.type] = 1;
  mood(s, b.type === 'vyhliadka' ? 'view' : 'ropes', B.sat);
  s.energy -= B.tire;
  resumeAfterFood(s);
}
/* Hore: výhľad poteší tým viac, čím vyššie lanovka vedie. */
function summerTop(s, l) {
  if (s.seen['t' + l.id]) return;
  s.seen['t' + l.id] = 1;
  if (s.k !== 'bic') mood(s, 'peak', 1 + 7 * elev[idx(l.x2, l.y2)]);
}
/* Koniec zostupu alebo zjazdu na bicykli. */
function summerRun(s) {
  const L = Math.min(s.len, 30) / 10, avg = s.val / s.len;
  s.runs++; s.km += s.len;
  if (s.k === 'bic') {
    mood(s, 'bike', (1 + 2.4 * avg) * Math.pow(L, 0.8) / (1 + s.runs * 0.12) * (S.weather.type === 'rain' ? 0.5 : 1));
    if (!s.seen[s.rk] && s.novel < 5) { s.seen[s.rk] = 1; s.novel++; if (s.novel > 1) mood(s, 'novel', 2); }
    s.energy -= 0.05 + s.len * 0.006;
    if (s.skill === 0 && avg < 0.1) complain('hard', s);
    else if (s.skill === 2 && avg < 0.5 && Math.random() < 0.3) complain('boring', s);
    return;
  }
  mood(s, 'hike', (2 + 3.5 * Math.min(1.4, L)) / s.runs * (0.4 + 0.6 * clamp(avg, 0, 1)) * (S.weather.type === 'rain' ? 0.3 : 1));
  s.energy -= 0.15 + s.len * 0.009;
  if (s.k === 'rod' && !RS.su.parks) { mood(s, 'nokids', -3); complain('nokids', s); }
  if (s.k === 'pes' && !RS.su.views) complain('noview', s);
  if (s.runs >= s.want) s.leave = true;
}
/* Večerná uzávierka vyhliadky a lanového centra. */
function funEvening() {
  for (const b of S.buildings) {
    if (!isFun(b)) continue;
    const d = bDay(b), tt = b.tot || (b.tot = { n: 0, inc: 0, profit: 0, days: 0 }), pr = Math.round(d.inc - bUpkeep(b));
    b.prev = { n: d.n, inc: d.inc, profit: pr };
    tt.n += d.n; tt.inc += d.inc; tt.profit += pr; tt.days++;
  }
}

/* ---------- Letné udalosti ---------- */

Object.assign(EVENTS, {
  burka: {
    su: 1, t: 'Blíži sa búrka', w: 1.5, at: [700, 840], ok: () => ['sun', 'cloud', 'rain'].includes(S.weather.type) && skiers.length >= 10,
    make: () => ({ m: Math.round(50 + Math.random() * 40) }),
    text: () => 'Nad hrebeňom sa kopia čierne mraky a z diaľky počuť hrmenie. Na lanovkách a chodníkoch je plno ľudí.',
    opts: p => [
      { t: 'Zastaviť lanovky', d: 'Kým búrka neprejde, nikto sa nevyvezie. Hostia budú chvíľu frflať.', go() { evStopLifts(p.m); evAll('event', -3); evRep(1.5); return 'Blesk udrel do stĺpa päť minút po zastavení. Lanovky pôjdu znova okolo ' + evClock(S.clock + p.m) + '.'; } },
      { t: 'Jazdiť ďalej', d: 'Asi v jednom prípade z troch to zle dopadne.', go() { if (Math.random() < 0.33) { evRep(-6); evAll('event', -9); evStopLifts(p.m); addExp('event', evSum(0.5)); return 'Blesk vyradil pohon a ľudia zostali visieť v lejaku. O oprave aj strachu sa bude rozprávať.'; } return 'Búrka sa stočila do vedľajšej doliny. Spadlo len pár kvapiek.'; } }
    ]
  },
  medved: {
    su: 1, t: 'Medveď pri chodníku', w: 1.1, at: [520, 780], ok: () => (S.today.expected || 0) >= 15,
    make: () => ({ c: evSum(0.25) }),
    text: () => 'Turisti hlásia medveďa na čučoriedkach kúsok od chodníka. Zatiaľ si ľudí nevšíma, no niektorí si ho chodia fotiť.',
    opts: p => [
      { t: 'Zavolať zásahový tím', d: 'Odborníci ho zaženú hlbšie do lesa.', c: p.c, go() { evRep(2); return 'Tím ho zaplašil hlukom. Hostia si odniesli zážitok a stredisko dobré meno.'; } },
      { t: 'Vyvesiť varovanie', d: 'Tabule na staniciach a správa do telefónov. Časť ľudí radšej nepríde.', go() { evAdd('vis', 0.85, 1, 2, 'Varovanie pred medveďom'); return 'Dva dni bude na chodníkoch menej ľudí.'; } },
      { t: 'Nechať to tak', d: 'Asi v jednom prípade zo štyroch niekoho vystraší.', go() { if (Math.random() < 0.25) { evRep(-5); evAll('event', -6); return 'Medveď prehnal skupinu turistov. Nikomu sa nič nestalo, video však videla celá krajina.'; } return 'Najedol sa a odišiel sám.'; } }
    ]
  },
  bikepreteky: {
    su: 1, t: 'Zjazdové preteky na bicykloch', w: 1.3, at: [540, 800], ok: () => RS.su.bikes > 0 && S.su.d < SUMMER_DAYS - 3,
    make: () => ({ d: 2, big: evSum(0.6), back: evSum(0.5) }),
    text: p => 'Cyklistický zväz hľadá trať na zjazdové preteky pojutra (' + dateStr(calDay() + p.d) + '). Predpoveď: ' + evWeather(p.d) + '. V daždi alebo hmle sa jazdiť nedá.',
    opts: p => [
      { t: 'Postaviť trať a pozvať divákov', d: 'Skoky, časomiera a tribúna. Príde asi o 45 % viac ľudí, ak majú kde zaparkovať. Keď to vyjde, zväz prispeje.', c: p.big, go() { evAdd('vis', 1.45, p.d, 1, 'Zjazdové preteky na bicykloch'); evLater('bikepreteky', p.d, { back: p.back }); return 'Stavači už nosia dosky na skoky.'; } },
      { t: 'Odmietnuť', d: 'Bežná prevádzka bez rizika.', go: () => 'Preteky pôjdu do susednej doliny.' }
    ]
  },
  tabor: {
    su: 1, t: 'Letný tábor', w: 1.4, at: [540, 800], ok: () => S.su.d < SUMMER_DAYS - 2,
    make: () => ({ n: clamp(Math.round((S.today.expected || 60) * 0.35 / 5) * 5, 15, 80), pr: Math.max(3, Math.round(S.price * 0.6)) }),
    text: p => 'Vedúca letného tábora by zajtra prišla s ' + p.n + ' deťmi a pýta sa na zľavu. Na zajtra hlásia: ' + evWeather(1) + '.',
    opts: p => [
      { t: 'Vziať ich so zľavou', d: p.n + ' detí po ' + fmt(p.pr) + '. Rady budú dlhšie, deti však minú vreckové na jedlo.', go() { evAdd('group', p.n, 1, 1, 'Príde letný tábor: ' + p.n + ' detí'); S.ev.mods[S.ev.mods.length - 1].pr = p.pr; return 'Autobus dorazí zajtra okolo deviatej.'; } },
      { t: 'Odmietnuť', d: 'Na svahu ostane viac pokoja.', go: () => 'Vedúca poďakovala a zavolala inam.' }
    ]
  },
  kravy: {
    su: 1, t: 'Kravy na chodníku', w: 1, at: [520, 760], ok: () => skiers.length >= 5,
    make: () => ({ c: evSum(0.12) }),
    text: () => 'Stádo zo susedného salaša prelomilo ohradu a rozložilo sa presne tam, kadiaľ schádzajú turisti a cyklisti.',
    opts: p => [
      { t: 'Zaplatiť pastierom', d: 'Stádo odvedú a opravia ohradu.', c: p.c, go() { evAll('event', 2); return 'O pol hodiny bolo po všetkom a pastier rozdával ochutnávku syra.'; } },
      { t: 'Spraviť z toho atrakciu', d: 'Rodiny budú nadšené, cyklisti menej.', go() { for (const s of skiers) mood(s, 'event', s.k === 'bic' ? -6 : 3); return 'Deti si hladkajú teliatka. Cyklisti nesú bicykle na pleciach.'; } }
    ]
  },
  clenok: {
    su: 1, t: 'Vyvrtnutý členok', w: 1.2, at: [600, 860], ok: () => skiers.filter(s => s.st === 'ski').length >= 3,
    make() { const a = skiers.filter(s => s.st === 'ski'); return { who: evWho(a[Math.floor(Math.random() * a.length)]), c: evSum(0.15) }; },
    text: p => p.who + ' sedí na kameni uprostred svahu a nemôže stúpiť na nohu.',
    opts: p => [
      { t: 'Poslať štvorkolku', d: 'O desať minút bude dolu.', c: p.c, go() { evRep(1.5); evAll('event', 1); return 'Zvezenie sa páčilo viac než výstup. Poďakovanie prišlo aj na sociálnych sieťach.'; } },
      { t: 'Zavolať hliadku pešo', d: crew('zachranar') >= 3 ? 'Skúsená služba to zvládne rýchlo.' : 'Je to zadarmo, no môže to trvať.', go() { if (Math.random() < 0.35 * Math.max(0.15, 1 - 0.16 * crew('zachranar'))) { evRep(-2); return 'Trvalo to vyše hodiny a okoloidúci si to všimli.'; } return 'Záchranári znehybnili nohu a zniesli hosťa k lanovke.'; } }
    ]
  }
});
/* Tieto udalosti majú zmysel v zime aj v lete. */
for (const k of ['prud', 'chladnicka']) EVENTS[k].su = 2;
EV_DUE.bikepreteky = p => {
  const w = S.weather.type;
  if (w === 'rain' || w === 'fog' || S.today.closed) { evRep(-2); return ['Preteky na bicykloch prekazilo počasie. Pretekári odišli mokrí a sklamaní.', -1]; }
  addInc('event', p.back); evRep(4); evAdd('vis', 1.12, 1, 3, 'Ohlas po pretekoch na bicykloch');
  return ['Zjazdové preteky mali úspech. Zväz prispel ' + fmt(p.back) + '.', 1];
};
