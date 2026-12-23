'use strict';
/* Biela dolina: scenáre. Každý má iný začiatok, úlohy a termín v dňoch od začiatku hry.
   Stav je v S.sc = { id, done: '' | 'win' | 'lose', day, stars, run, show }. Voľná hra S.sc nemá. */

const SCENARIOS = {
  zachrana: {
    n: 'Záchrana strediska', lim: 105, star: [52, 75], noRival: true, hard: 1,
    d: 'Predošlý správca postavil sedačku na úver a potom odišiel. Zdedíš dlh, poloprázdnu pokladňu a mrzutých hostí.',
    setup() {
      if (!buildLift('sedacka', 18, 24, 15, 9)) return false;
      for (const [x0, x1, y0, y1] of [[16, 18, 8, 23], [19, 21, 22, 25]]) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) paintPiste(x, y);
      if (!placeBuilding('bufet', 27, 24) || !placeBuilding('pozicovna', 26, 27) || !placeBuilding('parkovisko', 18, 28)) return false;
      return () => { S.money = 14000; S.loan = 60000; S.rep = 32; };
    },
    goals: [
      { t: 'Splať celý úver', now: () => 'ostáva ' + fmt(S.loan), ok: () => S.loan <= 0 },
      { t: 'Maj v pokladni 25 000 €', now: () => fmt(S.money), ok: () => S.money >= 25000 },
      { t: 'Zdvihni reputáciu na 60', now: () => String(Math.round(S.rep)), ok: () => S.rep >= 60 }
    ]
  },
  tepla: {
    n: 'Teplá zima', lim: 105, noRival: true, hard: 2, warm: 1,
    d: 'Meteorológovia hlásia najteplejšiu zimu za desaťročia. Snehu padne menej a často prší. Dve snežné delá kryjú svah pri vleku, na nové zjazdovky budeš potrebovať ďalšie.',
    setup: () => (placeBuilding('delo', 23, 24) && placeBuilding('delo', 23, 19) ? () => { S.money = 60000; S.snow = 70; } : false),
    goals: [
      { t: 'Privítaj 9 000 hostí', now: () => S.tot.vis.toLocaleString('sk-SK'), ok: () => S.tot.vis >= 9000 },
      { t: 'Maj reputáciu aspoň 60', now: () => String(Math.round(S.rep)), ok: () => S.rep >= 60 }
    ]
  },
  pohar: {
    n: 'Svetový pohár', lim: 90, noRival: true, hard: 2,
    d: 'O tri mesiace majú v doline štartovať pretekári z celého sveta. Kraj dal na prípravy peniaze, zvyšok je na tebe.',
    setup: () => () => { S.money = 150000; },
    goals: [
      { t: 'Otvor aspoň 12 dielov čiernej zjazdovky', now: () => String(RS.by[2]), ok: () => RS.by[2] >= 12 },
      { t: 'Postav hotel', now: () => (RS.hotels ? 'stojí' : 'chýba'), ok: () => RS.hotels > 0 },
      { t: 'Maj aspoň tri lanovky v prevádzke', now: () => String(RS.liftsOk), ok: () => RS.liftsOk >= 3 },
      { t: 'Zdvihni reputáciu na 65', now: () => String(Math.round(S.rep)), ok: () => S.rep >= 65 }
    ]
  },
  suboj: {
    n: 'Súboj dolín', lim: 160, star: [65, 110], hard: 3,
    d: RIVAL + ' má náskok, peniaze a každý druhý týždeň nový ťah. V regióne je miesto len pre jedného kráľa.',
    setup: () => () => { S.rival = newRival({ size: 45, rep: 64, drive: 1.6 }); },
    goals: [
      { t: 'Drž podiel hostí aspoň 60 % štrnásť dní po sebe', now: () => Math.round(marketShare() * 100) + ' %, ' + (S.sc.run || 0) + ' zo 14 dní', ok: () => (S.sc.run || 0) >= 14 }
    ],
    evening() { S.sc.run = marketShare() >= 0.6 ? (S.sc.run || 0) + 1 : 0; }
  }
};
const scNow = () => (S.sc && SCENARIOS[S.sc.id]) || null;
const scWarm = () => { const c = scNow(); return !!(c && c.warm); };
const climNow = () => climate(S.mt, scWarm());
/* Posledný deň, keď sa ešte dajú získať tri, prípadne dve hviezdy. */
const starDay = (c, n) => (c.star ? c.star[3 - n] : Math.floor(c.lim * (n === 3 ? 0.65 : 0.85)));
const scLeft = () => SCENARIOS[S.sc.id].lim - evDay();

/* Pripraví scenár na čerstvej mape. Vráti false, keď sa na túto horu nehodí. */
function scSetup(id) {
  const c = SCENARIOS[id];
  if (!c) return true;
  S.sc = { id, done: '', day: 0, stars: 0, run: 0, show: 0 };
  const m = S.money;
  S.money = 1e7;                                   // stavby zo zadania hráč neplatí
  const fin = c.setup();
  S.money = m;
  if (!fin) return false;
  fin();
  S.tot.build = 0; undoClear();
  if (c.warm) { S.weather = genWeather(0, null, climNow()); S.fc = null; }
  rebuildTileObj(); rebuildNav();
  for (const g of GOALS) if (g.ok()) S.goals[g.id] = true;      // za to, čo tu už stálo, odmena nie je
  return true;
}
/* Večer po uzávierke: splnené úlohy alebo uplynutý termín. Hra potom môže pokračovať ďalej. */
function scEvening() {
  const c = scNow();
  if (!c || S.sc.done) return;
  if (c.evening) c.evening();
  const day = evDay() + 1;
  if (c.goals.every(g => g.ok())) {
    S.sc.done = 'win'; S.sc.day = day; S.sc.show = 1;
    S.sc.stars = day <= starDay(c, 3) ? 3 : day <= starDay(c, 2) ? 2 : 1;
    scRecord(S.sc.id, S.sc.stars, day);
  } else if (day >= c.lim) { S.sc.done = 'lose'; S.sc.day = day; S.sc.show = 1; }
}

/* Najlepšie výsledky ostávajú v prehliadači, nezávisle od uložených hier. */
const SC_KEY = 'biela-dolina-scenare';
function scRecords() {
  const r = {};
  try {
    const o = JSON.parse(localStorage.getItem(SC_KEY)) || {};
    for (const id in SCENARIOS) if (o[id] && [1, 2, 3].includes(o[id].s) && Number.isInteger(o[id].d)) r[id] = { s: o[id].s, d: o[id].d };
  } catch (e) { /* bez úložiska sa výsledky neuchovajú */ }
  return r;
}
function scRecord(id, s, d) {
  const r = scRecords();
  if (r[id] && r[id].d <= d) return;
  r[id] = { s, d };
  try { localStorage.setItem(SC_KEY, JSON.stringify(r)); } catch (e) { /* nič */ }
}
