'use strict';
/* Biela dolina: konkurencia. Vo vedľajšej doline stojí Vlčie sedlo, ktoré investuje, zlacňuje a robí kampane.
   Hostia si vyberajú podľa povesti, veľkosti a ceny; z porovnania vychádza podiel na trhu a z neho návštevnosť.
   Stav je v S.rival, dni sú číslované cez všetky sezóny. Vo voľnej hre sa objaví v druhej sezóne. */

const RIVAL = 'Vlčie sedlo';
const RIVAL_GAP = [7, 13];                  // koľko dní prejde medzi jeho ťahmi
const newRival = o => Object.assign({ size: 42, rep: 60, cut: 0, camp: 0, loyal: 0, next: evDay() + 4, own: 0, drive: 1, last: '' }, o);
const rivalOn = () => !!S.rival && !S.rival.own;

/* Skóre 0 až 100: veľkosť strediska, povesť a výhodnosť ceny. */
const mySize = () => clamp(0.28 * RS.openN + 2.2 * RS.liftScore + 4 * RS.variety, 0, 100);
const myValue = () => clamp(50 + 80 * (1 - S.price / RS.fair), 0, 100);
const myPull = () => 0.45 * S.rep + 0.35 * mySize() + 0.2 * myValue() + (S.marketing > 0 ? 5 : 0) + (S.rival && S.rival.loyal > evDay() ? 8 : 0);
const rivalValue = () => (S.rival.cut > evDay() ? 75 : 50);
const rivalPull = () => 0.45 * S.rival.rep + 0.35 * S.rival.size + 0.2 * rivalValue() + (S.rival.camp > evDay() ? 8 : 0);
/* Podiel hostí v regióne, 0,1 až 0,9. */
const marketShare = () => (S.rival ? (S.rival.own ? 1 : clamp(0.5 + (myPull() - rivalPull()) * 0.01, 0.1, 0.9)) : 1);
/* Čím sa násobí návštevnosť: slabší prídu najviac o pätinu, silnejší získajú najviac desatinu. */
const rivalFactor = () => (!S.rival ? 1 : S.rival.own ? 1.08 : clamp(1 + (marketShare() - 0.5) * 0.7, 0.8, 1.1));

const RIVAL_MOVES = {
  stavba: { w: () => (S.rival.size < Math.max(48, mySize() + 14) ? 3 * S.rival.drive : 0.3), go(R) {
    R.size = Math.min(100, R.size + 5 + Math.random() * 5);
    return [pick(['otvorilo novú sedačku', 'rozšírilo zjazdovky', 'otvorilo novú kolibu na hrebeni', 'pridalo snežné delá']), -1]; } },
  zlava: { w: () => (S.rival.cut > evDay() ? 0 : 1.4), go(R) { R.cut = evDay() + 9; return ['zlacnilo skipasy, akcia potrvá 9 dní', -1]; } },
  kampan: { w: () => (S.rival.camp > evDay() ? 0 : 1.4), go(R) { R.camp = evDay() + 7; return ['spustilo týždennú kampaň v rádiu', -1]; } },
  chyba: { w: () => 1.3, go(R) { R.rep = Math.max(35, R.rep - 5 - Math.random() * 4); return [pick(['má pokazenú lanovku a hostia sa sťažujú', 'zavrelo polovicu svahu pre slabý sneh', 'si pohnevalo hostí zdraženým parkovaním']), 1]; } }
};
const pick = a => a[Math.floor(Math.random() * a.length)];

/* Ráno: prípadný príchod konkurencie a jej ťah. Pri opätovnom načítaní hry sa nič nezopakuje, lebo ďalší ťah je už naplánovaný. */
function rivalMorning() {
  if (!S.rival) {
    if (S.season < 2 || (S.sc && SCENARIOS[S.sc.id] && SCENARIOS[S.sc.id].noRival)) return;
    S.rival = newRival({ size: clamp(mySize() * 0.85, 35, 75) });
    notify('rival', { t: 'Vo vedľajšej doline otvorili stredisko ' + RIVAL + '. Porovnanie nájdeš v karte Ciele.', good: -1 });
    return;
  }
  const R = S.rival, d = evDay();
  if (R.own || d < R.next) return;
  R.next = d + RIVAL_GAP[0] + Math.floor(Math.random() * (RIVAL_GAP[1] - RIVAL_GAP[0] + 1));
  const ks = Object.keys(RIVAL_MOVES), m = RIVAL_MOVES[pickWeighted(ks, ks.map(k => RIVAL_MOVES[k].w()))].go(R);
  R.last = m[0];
  notify('rival', { t: RIVAL + ' ' + m[0] + '.', good: m[1] });
}
/* Večer: povesť konkurencie sa pomaly vracia k tomu, na čo má stredisko; kúpené stredisko zarába. */
function rivalEvening() {
  const R = S.rival;
  if (!R) return;
  if (R.own) { addInc('rival', Math.round(2200 * dayFactor(S.day))); return; }
  R.rep = clamp(R.rep + (58 + R.size * 0.14 - R.rep) * 0.04 + (Math.random() - 0.5), 20, 95);
}

const loyalCost = () => Math.max(600, Math.round(marketingCost() * 0.6 / 100) * 100);
function startLoyal() {
  const c = loyalCost();
  if (!rivalOn() || S.rival.loyal > evDay() || S.money < c) return false;
  addExp('marketing', c);
  S.rival.loyal = evDay() + 14;
  panelDirty = true;
  return true;
}
const buyCost = () => Math.round((220000 + S.rival.size * 4500) / 5000) * 5000;
/* Kúpiť sa dá len slabší súper, a nie na dlh. */
function buyCheck() {
  if (!rivalOn()) return { ok: false, msg: '' };
  if (marketShare() < 0.6) return { ok: false, msg: 'Predajú, až keď budeš mať podiel aspoň 60 %' };
  if (S.loan > 0) return { ok: false, msg: 'Najprv splať úver' };
  if (S.money < buyCost()) return { ok: false, msg: 'Chýbajú peniaze' };
  return { ok: true };
}
function buyRival() {
  if (!buyCheck().ok) return false;
  spend(buyCost());
  S.rival.own = 1; S.rival.since = evDay();
  panelDirty = true;
  return true;
}
