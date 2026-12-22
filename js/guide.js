'use strict';
/* Biela dolina: návod pre nových hráčov. Každý krok čaká na skutočný čin v hre a sám sa odškrtne.
   Stav je v S.tut = { i: krok, b: hodnota pri začiatku kroku }, takže prežije aj zavretie stránky. */

const GUIDE = [
  { t: 'Obzri si vlek', d: () => (MODE3D ? 'Kolieskom alebo dvoma prstami priblížiš mapu, ťahaním ju posunieš. ' : '') + (compact() ? 'Klikni na vlek pri dedine.' : 'Vyber nástroj Výber a klikni na vlek pri dedine.') + ' V karte Stredisko uvidíš, ako mu ide.',
    hi: '#tools [data-kind="select"]', ok: () => !!sel && sel.k === 'l' },
  { t: 'Postav bufet', d: () => 'Hladní hostia odchádzajú skôr. Vyber Bufet a klikni na voľné miesto pri dedine alebo pri dolnej stanici.',
    hi: '#tools [data-type="bufet"]', ok: () => S.buildings.some(b => BUILDINGS[b.type].cap) },
  { t: 'Rozšír zjazdovku', d: () => 'Vyber Zjazdovka a ťahaním po mape pridaj aspoň 6 dielov vedľa tej, čo už máš. Keď sa pomýliš, pomôže Krok späť.',
    hi: '#tools [data-kind="piste"]', at: () => S.piste.reduce((a, v) => a + v, 0), ok: b => S.piste.reduce((a, v) => a + v, 0) >= b + 6 },
  { t: 'Skús zmeniť cenu', d: () => (compact() ? 'Šípkou vpravo hore rozbaľ podrobnosti. ' : '') + 'Tlačidlami plus a mínus pri dennom skipase. Drahý skipas ľudí odradí, lacný stredisko neuživí. V karte Hostia uvidíš, čo si o cene myslia.',
    hi: '.pass', at: () => S.price, ok: b => S.price !== b },
  { t: 'Postav druhú lanovku', d: () => 'Vyber Vlek, klikni na miesto dolnej stanice pri dedine a potom na miesto hornej vyššie na svahu. Od hornej stanice potom nakresli zjazdovku stále dolu až k dedine. Kým chýba, svieti na stanici výkričník.',
    hi: '#tools [data-type="vlek"]', ok: () => S.lifts.filter(l => l._usable && l._acc).length >= 2 },
  { t: 'Nechaj deň dobehnúť', d: () => 'Zrýchli čas na 12× alebo 40× a počkaj na večernú uzávierku. Hra ti povie, či si zarobil.',
    hi: '#speed', at: () => evDay(), ok: b => evDay() > b },
  { t: 'Pozri si účty', d: () => 'Otvor kartu Financie. Dole v časti Včera vidíš, na čom stredisko zarobilo a čo ho stálo najviac.',
    hi: '#tabs [data-tab="money"]', ok: () => tab === 'money' }
];
let guideShown = -1, guideHi = null;

const guideStart = i => { S.tut = { i, b: GUIDE[i] && GUIDE[i].at ? GUIDE[i].at() : 0 }; };
/* Kroky, ktoré má hráč už za sebou, sa pri prechode ticho preskočia. */
function guideNext() {
  let i = S.tut.i + 1;
  while (i < GUIDE.length && !GUIDE[i].at && i !== GUIDE.length - 1 && GUIDE[i].ok(0)) i++;
  if (i < GUIDE.length) { guideStart(i); return; }
  delete S.tut;
  toast('Návod je hotový. Ďalšie úlohy s odmenami nájdeš v karte Ciele.', 'good');
}
function guideTick() {
  if (S.tut && (S.over || !GUIDE[S.tut.i])) delete S.tut;
  if (S.tut && !modalOpen && GUIDE[S.tut.i].ok(S.tut.b)) {
    toast(GUIDE[S.tut.i].t + ': hotovo.', 'good');
    guideNext();
  }
  const i = S.tut ? S.tut.i : -1;
  if (i !== guideShown) { guideShown = i; guideDraw(i); }
  const hi = GUIDE[i] ? guideTarget(GUIDE[i].hi) : null;
  if (hi !== guideHi) { if (guideHi) guideHi.classList.remove('glow'); if (hi) { hi.classList.add('glow'); toolReveal(hi); } guideHi = hi; }
}
function guideDraw(i) {
  const el = $('guide'), g = GUIDE[i];
  el.hidden = !g;
  el.innerHTML = g ? `<div class="gtop"><span>Návod · krok ${i + 1} z ${GUIDE.length}</span><button type="button" class="ghost" data-g="skip">Preskočiť krok</button><button type="button" class="ghost" data-g="end">Ukončiť návod</button></div>
    <h2>${g.t}</h2><p>${touchText(g.d())}</p>` : '';
  resize();
}
function guideClick(ev) {
  const b = ev.target.closest('[data-g]');
  if (!b || !S.tut) return;
  if (b.dataset.g === 'skip') guideNext(); else delete S.tut;
  guideTick();
}
