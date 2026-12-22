'use strict';
/* Biela dolina: medaily. Každá hora má tri vlastné úlohy bez termínu, za bronz, striebro a zlato. Platia len vo voľnej hre.
   Priebeh je v S.md = { got: [bronz, striebro, zlato], mar: dni v marci so snehom, rep: dni s dobrou povesťou, show: čaká na okno }.
   Získané medaily si pamätá aj prehliadač, takže ostanú po začatí novej hry. */

const MEDAL_N = ['Bronz', 'Striebro', 'Zlato'], MEDAL_F = ['Bronzová', 'Strieborná', 'Zlatá'];
const blankMedals = () => ({ got: [0, 0, 0], mar: 0, rep: 0, show: null });
const md1 = n => (Math.round(n) / 8).toLocaleString('sk-SK', { maximumFractionDigits: 1 }) + ' km';         // osem dielov je kilometer
const mdEur = n => Math.round(n).toLocaleString('sk-SK') + ' €';
const winterNet = () => (S.su ? 0 : S.tot.inc - S.tot.exp);
/* Najdlhší čierny úsek na zjazdovke od lanovky, ku ktorej sa hostia dostanú. */
const blackRun = () => S.lifts.reduce((a, l) => (l._acc ? l._routes.reduce((b, r) => Math.max(b, r.mix[2]), a) : a), 0);

/* high = ktorá lanovka sa ráta medzi vysoko položené; počíta sa každý hosť raz za deň */
const MEDALS = {
  dolina: [
    { t: 'Otvor aspoň 1,5 km modrej, červenej aj čiernej zjazdovky', now: () => RS.by.map(md1).join(' / '), ok: () => RS.by.every(n => n >= 12) },
    { t: 'Privítaj za jednu zimu 20 000 hostí', now: () => (S.su ? 'čaká na zimu' : S.tot.vis.toLocaleString('sk-SK')), ok: () => !S.su && S.tot.vis >= 20000 },
    { t: 'Zarob za jednu zimu 500 000 € nad bežné náklady', now: () => (S.su ? 'čaká na zimu' : mdEur(winterNet())), ok: () => winterNet() >= 500000 }
  ],
  luky: [
    { t: 'Nauč lyžovať 60 žiakov za deň', now: () => String(S.today.school || 0), ok: () => S.today.school >= 60 },
    { t: 'V marci maj aspoň 6 dní otvorené 4 km zjazdoviek', now: () => (S.su || S.day < MARCH ? 'čaká na marec' : S.md.mar + ' zo 6 dní') + ', otvorené ' + md1(RS.openN), ok: () => S.md.mar >= 6 },
    { t: 'Privítaj 600 hostí za deň pri reputácii aspoň 70', now: () => S.today.vis + ', reputácia ' + Math.round(S.rep), ok: () => !S.su && S.today.vis >= 600 && S.rep >= 70 }
  ],
  kotol: [
    { t: 'Otvor zjazdovku s aspoň 1 km čierneho úseku', now: () => md1(blackRun()), ok: () => blackRun() >= 8 },
    { t: 'Drž reputáciu aspoň 72 desať dní po sebe', now: () => S.md.rep + ' z 10 dní', ok: () => S.md.rep >= 10 },
    { t: 'Vyvez 450 hostí za deň nad 2 000 m n. m.', now: () => String(S.today.high || 0), ok: () => S.today.high >= 450 }
  ],
  sedla: [
    { t: 'Prepoj oba hrebene a vyvez na zadný 50 hostí za deň', now: () => String(S.today.high || 0), ok: () => S.today.high >= 50 },
    { t: 'Vyvez na zadný hrebeň 300 hostí za deň', now: () => String(S.today.high || 0), ok: () => S.today.high >= 300 },
    { t: 'Privítaj 700 hostí za deň, aspoň 500 z nich na zadnom hrebeni', now: () => S.today.vis + ', vzadu ' + (S.today.high || 0), ok: () => S.today.vis >= 700 && S.today.high >= 500 }
  ]
};
const MARCH = 90;                               // 1. marec je 90. deň sezóny, posledný deň je 15. marec
const medalsOn = () => !S.sc && !!MEDALS[S.mt];
const isHigh = l => (S.mt === 'kotol' ? elevM(idx(l.x2, l.y2)) >= 2000 : S.mt === 'sedla' && l.y2 <= 9);
/* Hosť vystúpil z lanovky. */
function medalTop(s, l) {
  if (s.hi || S.su || l.peak || !isHigh(l)) return;
  s.hi = 1; S.today.high = (S.today.high || 0) + 1;
}
/* Večerná uzávierka. */
function medalEvening() {
  if (!medalsOn()) return;
  const m = S.md;
  if (!S.su) {
    if (S.day <= MARCH) m.mar = 0;
    if (S.day >= MARCH && RS.openN >= 32) m.mar++;
    m.rep = S.rep >= 72 ? m.rep + 1 : 0;
  }
  MEDALS[S.mt].forEach((g, i) => {
    if (m.got[i] || !g.ok()) return;
    m.got[i] = 1;
    const first = !medalRecords()[S.mt][i];
    medalKeep();
    if (first) m.show = Math.max(i, m.show == null ? 0 : m.show);
    notify('medal', { i, first });
  });
}

const MD_KEY = 'biela-dolina-medaily';
function medalRecords() {
  const r = {};
  let o = null;
  try { o = JSON.parse(localStorage.getItem(MD_KEY)); } catch (e) { /* bez úložiska sa medaily neuchovajú */ }
  for (const id in MEDALS) r[id] = [0, 1, 2].map(i => (o && Array.isArray(o[id]) && o[id][i] ? 1 : 0));
  return r;
}
/* Pridá medaily z rozohranej hry k uloženým; vďaka tomu sa prenesú aj s hrou do iného zariadenia. */
function medalKeep() {
  if (!medalsOn() || !S.md.got.some(Boolean)) return;
  const r = medalRecords();
  if (S.md.got.every((v, i) => !v || r[S.mt][i])) return;
  r[S.mt] = r[S.mt].map((v, i) => (v || S.md.got[i] ? 1 : 0));
  try { localStorage.setItem(MD_KEY, JSON.stringify(r)); } catch (e) { /* nič */ }
}
function cleanMedals(m) {
  const B = blankMedals();
  if (!isObj(m)) return B;
  if (Array.isArray(m.got)) B.got = [0, 1, 2].map(i => (m.got[i] === 1 ? 1 : 0));
  if (isNum(m.mar)) B.mar = clamp(Math.floor(m.mar), 0, 15);
  if (isNum(m.rep)) B.rep = clamp(Math.floor(m.rep), 0, 9999);
  if ([0, 1, 2].includes(m.show)) B.show = m.show;
  return B;
}
