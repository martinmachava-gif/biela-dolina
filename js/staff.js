'use strict';
/* Biela dolina: ľudia. Päť kľúčových miest, ktoré vylepšujú chod strediska. Prázdne miesto nič nekazí,
   bežnú obsluhu už platí prevádzka lanoviek a budov. Stav je v S.team: who = obsadené miesta,
   pool = uchádzači, next = deň, keď prídu noví. Dni sú číslované cez všetky sezóny ako pri udalostiach. */

const ROLES = {
  vlekar: { n: 'Obsluha lanoviek', base: 70, d: 'Skúsená obsluha usadí hostí rýchlejšie a lanovku nemusí toľko zastavovať.',
    fx: c => [['Rady', 'o ' + pct(0.035 * c) + ' rýchlejšie'], ['Prevádzka lanoviek', 'o ' + pct(0.015 * c) + ' lacnejšia']] },
  strojnik: { n: 'Strojovňa', base: 85, d: 'Dobrý strojník počuje poruchu skôr, než nastane, a pokazenú lanovku rozbehne rýchlejšie.',
    fx: c => [['Poruchy', 'o ' + pct(0.12 * c) + ' menej'], ['Opravy', 'o ' + pct(0.08 * c) + ' kratšie'], ['Prevádzka lanoviek', 'o ' + pct(0.025 * c) + ' lacnejšia']] },
  ratrak: { n: 'Úprava svahu', base: 80, d: 'Dobrý ratrakista stihne za noc viac zjazdoviek a nechá za sebou rovnejší povrch.',
    fx: c => [['Upravená plocha', 'o ' + pct(0.12 * c) + ' väčšia'], ['Radosť z jazdy', '+' + pct(0.012 * c)], ['Úprava zjazdoviek', 'o ' + pct(0.04 * c) + ' lacnejšia']] },
  zachranar: { n: 'Horská služba', base: 80, d: 'Hliadka predchádza úrazom, začiatočníci sa cítia istejšie a z nehôd nebýva hanba.',
    fx: c => [['Úrazy', 'o ' + pct(0.13 * c) + ' zriedkavejšie'], ['Strata povesti pri udalostiach', 'o ' + pct(0.06 * c) + ' menšia'], ['Primeraná cena skipasu', 'o ' + pct(0.01 * c) + ' vyššia']] },
  kuchar: { n: 'Kuchyňa', base: 75, need: 'bufet alebo kolibu', d: 'Hostia si pochutia a v kuchyni sa menej vyhodí.',
    fx: c => [['Spokojnosť s jedlom', '+' + (0.4 * c).toLocaleString('sk-SK', { maximumFractionDigits: 1 })], ['Suroviny', 'o ' + pct(0.03 * c) + ' lacnejšie'], ['Útrata za jedlo', 'o ' + pct(0.015 * c) + ' vyššia']] }
};
const pct = v => (v * 100).toLocaleString('sk-SK', { maximumFractionDigits: v < 0.1 ? 1 : 0 }) + ' %';
const TRAITS = {
  rychly: 'učí sa rýchlo',
  verny: 'len tak neodíde',
  skromny: 'má skromné nároky',
  hviezda: 'hviezda odboru, no náročná'
};
const STAFF_FIRST = ['Jana', 'Peter', 'Zuzana', 'Milan', 'Katarína', 'Tomáš', 'Mária', 'Michal', 'Lucia', 'Marek', 'Petra', 'Lukáš', 'Eva', 'Andrej', 'Monika', 'Juraj', 'Veronika', 'Filip', 'Lenka', 'Vladimír'];
const STAFF_LAST = [['Kováčová', 'Kováč'], ['Hudáková', 'Hudák'], ['Baránková', 'Baránek'], ['Oravcová', 'Oravec'], ['Gajdošová', 'Gajdoš'], ['Vlčková', 'Vlček'], ['Polláková', 'Pollák'], ['Urbanová', 'Urban'],
  ['Kubíková', 'Kubík'], ['Mrázová', 'Mráz'], ['Sokolová', 'Sokol'], ['Hrivnáková', 'Hrivnák'], ['Tomková', 'Tomko'], ['Bieliková', 'Bielik'], ['Krajčíová', 'Krajčí'], ['Janíková', 'Janík']];
const TEAM_WEEK = 7, TRAIN_DAYS = 4;
const blankTeam = () => ({ who: {}, pool: {}, next: 0, id: 1 });

const crewAway = p => !!p.away && p.away > evDay();
/* Sila obsadeného miesta: 0 prázdne alebo na školení, inak úroveň 1 až 5 (hviezda o pätinu viac). */
const crew = r => { const p = S.team && S.team.who[r]; return p && !crewAway(p) ? p.lv * (p.tr === 'hviezda' ? 1.2 : 1) : 0; };
const staffPay = () => (S.team ? Object.values(S.team.who).reduce((a, p) => a + p.w, 0) : 0);
/* Bežná mzda pre danú úroveň. */
const wageFor = (r, p) => Math.round(ROLES[r].base * (0.55 + 0.25 * p.lv) * (p.tr === 'skromny' ? 0.88 : p.tr === 'hviezda' ? 1.1 : 1) / 5) * 5;
const xpNeed = p => 14 * p.lv;
const hireCost = p => p.w * 5;
const trainCost = (r, p) => Math.round(wageFor(r, p) * 12 / 100) * 100;
const bonusCost = p => p.w * 5;
const roleOk = r => r !== 'kuchar' || S.buildings.some(b => BUILDINGS[b.type].cap);

function newPerson(r, taken) {
  let name = '';
  for (let k = 0; k < 30; k++) {
    const i = Math.floor(Math.random() * STAFF_FIRST.length), l = STAFF_LAST[Math.floor(Math.random() * STAFF_LAST.length)];
    name = STAFF_FIRST[i] + ' ' + l[i % 2];
    if (!taken.has(name)) break;
  }
  taken.add(name);
  const q = Math.random(), tk = Object.keys(TRAITS);
  const p = { id: S.team.id++, n: name, lv: (q < 0.5 ? 1 : q < 0.87 ? 2 : 3) + (S.rep >= 65 && Math.random() < 0.4 ? 1 : 0), xp: 0, tr: Math.random() < 0.55 ? tk[Math.floor(Math.random() * tk.length)] : '', mo: 70 };
  p.w = Math.round(wageFor(r, p) * (1 + Math.random() * 0.14) / 5) * 5;
  return p;
}
/* Ráno: návrat zo školenia a raz za týždeň noví uchádzači. */
function teamMorning() {
  const M = S.team, d = evDay();
  for (const r in M.who) {
    const p = M.who[r];
    if (p.away && d >= p.away) { delete p.away; p.lv = Math.min(5, p.lv + 1); p.xp = 0; notify('staff', { t: p.n + ' je späť zo školenia, úroveň ' + p.lv + '.', good: 1 }); }
  }
  if (d < M.next) return;
  const taken = new Set(Object.values(M.who).map(p => p.n));
  for (const r in ROLES) M.pool[r] = [0, 1, 2].map(() => newPerson(r, taken)).sort((a, b) => b.lv - a.lv);
  M.next = d + TEAM_WEEK;
}
/* Večer: skúsenosti a chuť zostať. Kto má menej, než si zaslúži, časom odíde. */
function teamEvening() {
  const M = S.team;
  for (const r of Object.keys(M.who)) {
    const p = M.who[r];
    if (!crewAway(p) && p.lv < 5 && !S.today.closed) {
      p.xp += p.tr === 'rychly' ? 1.6 : 1;
      if (p.xp >= xpNeed(p)) { p.lv++; p.xp = 0; notify('staff', { t: p.n + ' má novú úroveň ' + p.lv + ' (' + ROLES[r].n.toLowerCase() + '). Bežná mzda je teraz ' + fmt(wageFor(r, p)) + '.', good: 1 }); }
    }
    const k = p.w / wageFor(r, p);
    let dm = k >= 0.97 ? 0.6 : -(1 - k) * 15;
    if (S.money < 0) dm -= 2;
    if (dm < 0) dm *= p.tr === 'verny' ? 0.5 : p.tr === 'hviezda' ? 1.5 : 1;
    p.mo = clamp(p.mo + dm, 0, 100);
    if (p.mo <= 0) { delete M.who[r]; navDirty = true; notify('staff', { t: p.n + ' dáva výpoveď. Voľné miesto: ' + ROLES[r].n.toLowerCase() + '.', good: -1 }); }
    else if (p.mo < 35 && !p.warn) { p.warn = 1; notify('staff', { t: p.n + ' zvažuje odchod. Pomôže vyššia mzda alebo odmena.', good: -1 }); }
    else if (p.mo > 45) delete p.warn;
  }
}

function hirePerson(r, id) {
  const M = S.team, i = (M.pool[r] || []).findIndex(p => p.id === id);
  if (i < 0 || M.who[r] || !roleOk(r) || S.money < hireCost(M.pool[r][i])) return false;
  const p = M.pool[r].splice(i, 1)[0];
  addExp('staff', hireCost(p));
  M.who[r] = p;
  navDirty = true; panelDirty = true;
  return true;
}
function firePerson(r) {
  const p = S.team.who[r];
  if (!p) return false;
  addExp('staff', p.w * 5);                      // odstupné
  delete S.team.who[r];
  navDirty = true; panelDirty = true;
  return true;
}
function raisePerson(r) {
  const p = S.team.who[r];
  if (!p) return false;
  p.w = Math.max(p.w + 5, Math.round(p.w * 1.1 / 5) * 5); p.mo = Math.min(100, p.mo + 8);
  panelDirty = true;
  return true;
}
const canBonus = p => !(p.bon && evDay() - p.bon < TEAM_WEEK);
function bonusPerson(r) {
  const p = S.team.who[r];
  if (!p || !canBonus(p) || S.money < bonusCost(p)) return false;
  addExp('staff', bonusCost(p));
  p.mo = Math.min(100, p.mo + 15); p.bon = evDay();
  panelDirty = true;
  return true;
}
function trainPerson(r) {
  const p = S.team.who[r];
  if (!p || p.lv >= 5 || crewAway(p) || S.money < trainCost(r, p)) return false;
  addExp('staff', trainCost(r, p));
  p.away = evDay() + TRAIN_DAYS;
  navDirty = true; panelDirty = true;
  return true;
}
