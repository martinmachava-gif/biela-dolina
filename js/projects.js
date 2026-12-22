'use strict';
/* Biela dolina: veľké projekty pre neskorú hru. Štyri stavby po troch etapách, naraz sa stavia jedna etapa.
   Stoja mimo mapy, preto neberú miesto zjazdovkám ani budovám: Biely štít nad horným okrajom, ostatné za cestou.
   Stav: S.pj = { n: { projekt: hotové etapy }, w: { k, s, from, done } alebo null, x: miesto prestupnej stanice, fin }.
   Termíny sú absolútne dni ako pri modernizácii lanoviek; cez jar a cez jeseň sa dokončí každá rozostavaná etapa. */

/* c = cena etapy, days = dni stavby, up = prevádzka na deň. */
const PROJ = {
  vrchol: {
    n: 'Biely štít', col: '#14a9ba', goal: 'g20', su: 0.5,
    d: 'Druhý vrchol nad strediskom. Hostia naň prestúpia hore na kopci a majú kde lyžovať, aj keď sú dolné svahy plné.',
    st: [
      { n: 'Kabínka a dve zjazdovky', c: 650000, days: 14, up: 3400, d: 'Kabínka na štít, modrá a červená zjazdovka. Skipas má väčšiu hodnotu a za výjazd sa pripláca.' },
      { n: 'Severná stena a zasnežovanie', c: 420000, days: 12, up: 1300, d: 'Čierna zjazdovka pre najlepších. Štít ostane otvorený aj v zime bez snehu.' },
      { n: 'Chata pod štítom', c: 240000, days: 9, up: 1000, d: 'Teplé jedlo a terasa v oblakoch. Hostia sa najedia hore a minú viac.' }
    ]
  },
  vlak: {
    n: 'Ozubnicová železnica', col: '#d93a2b', goal: 'g21', su: 0.7,
    d: 'Vlak až pod svah. Privezie hostí, ktorým by nestačilo parkovisko, a k tomu aj tých, čo nemajú auto.',
    st: [
      { n: 'Trať a konečná stanica', c: 420000, days: 14, up: 1400, d: 'Miesto pre 90 hostí denne navyše a viac návštevníkov.' },
      { n: 'Druhá súprava', c: 230000, days: 8, up: 800, d: 'Vlaky jazdia častejšie, privezú až 170 hostí denne.' },
      { n: 'Priame vlaky z miest', c: 200000, days: 8, up: 600, d: 'Bez prestupu z Bratislavy aj Košíc, až 240 hostí denne.' }
    ]
  },
  kupele: {
    n: 'Horské kúpele', col: '#2b7de0', goal: 'g22', su: 1,
    d: 'Termálna voda pod dedinou. Zarábajú aj v zlom počasí a v lete pritiahnu ďalších hostí.',
    st: [
      { n: 'Vrt a vonkajšie bazény', c: 460000, days: 12, up: 1800, d: 'Časť hostí si po lyžovaní zaplatí vstup do teplej vody.' },
      { n: 'Kúpeľný hotel', c: 620000, days: 16, up: 4000, d: '80 lôžok. Ubytovaní hostia chodia aj na svah.' },
      { n: 'Saunový svet', c: 280000, days: 10, up: 1200, d: 'Do kúpeľov pôjde viac hostí, vstup aj noc budú drahšie.' }
    ]
  },
  dedina: {
    n: 'Nové centrum dediny', col: '#ffc41a', goal: 'g23', su: 0.8,
    d: 'Dedina, v ktorej sa oplatí ostať aj po lyžovaní. Hostia odchádzajú spokojnejší a minú tu viac.',
    st: [
      { n: 'Pešia zóna', c: 170000, days: 8, up: 600, d: 'Dlažba, lampy a stánky. Každý hosť odíde o niečo spokojnejší.' },
      { n: 'Klzisko a zimný trh', c: 250000, days: 10, up: 1100, d: 'V lete sa klzisko zmení na ihrisko. Hostia v dedine minú oveľa viac.' },
      { n: 'Kultúrny dom', c: 340000, days: 12, up: 1500, d: 'Slávnosti každý víkend: v sobotu a v nedeľu príde o desatinu viac hostí.' }
    ]
  }
};
const PJ = {
  reach: 7.5,                 // ako ďaleko od hornej stanice lanovky zájdu hostia na prestup
  z: -1.1,                    // prestupná stanica stojí tesne nad mapou
  peakCap: 340,               // ľudí za hodinu na štít
  peakFee: 9, hutFee: 19, hutNet: 0.5,
  px: [0, 20, 32, 32], ps: [0, 4, 5, 6],                                       // o koľko dielov zjazdoviek a bodov lanoviek je stredisko lákavejšie
  cap: [0, 90, 170, 240], share: [0, 0.2, 0.3, 0.38], fare: [0, 10, 11, 12],      // vlak: miesta, podiel hostí, lístok
  bath: [0, 0.13, 0.13, 0.19], bathFee: [0, 22, 22, 29], bathCap: 220,         // kúpele: podiel hostí, vstup
  beds: [0, 0, 80, 80], bedRate: [0, 0, 95, 115],
  town: [0, 2.5, 6.5, 10], townMood: [0, 1, 2, 3]                         // dedina: útrata na hosťa, nálada pri odchode
};
const PJ_CAT = { vrchol: 'pvrchol', vlak: 'pvlak', kupele: 'pkupele', dedina: 'pdedina' };    // druh príjmu a výdavku
const TRAIN_PT = { x: 15.4, y: 30.25 };
const blankProj = () => ({ n: { vrchol: 0, vlak: 0, kupele: 0, dedina: 0 }, w: null, x: null, fin: 0 });
const pN = k => (S.pj ? S.pj.n[k] || 0 : 0);
const projAll = () => Object.keys(PROJ).every(k => pN(k) >= PROJ[k].st.length);
/* Denná prevádzka hotových etáp. */
const projUpkeep = k => Math.round(PROJ[k].st.slice(0, pN(k)).reduce((a, e) => a + e.up, 0) * (S.su ? PROJ[k].su : 1));
const projPaid = () => Object.keys(PROJ).reduce((a, k) => a + PROJ[k].st.slice(0, pN(k)).reduce((q, e) => q + e.c, 0), 0);

/* ---------- Stavba ---------- */

/* Lanovka, od ktorej sa dá prestúpiť na štít; pred stavbou sa podľa nej vyberie miesto. */
const peakCand = () => S.lifts.filter(l => l.type !== 'vlek' && l.y2 <= 5).sort((a, b) => (b.type === 'kabinka') - (a.type === 'kabinka') || a.y2 - b.y2)[0] || null;
const peakX = l => clamp(l.x2 + 0.5, 8, W - 8);
const peakLink = () => (S.pj && S.pj.x != null ? S.lifts.filter(l => l._acc && l.type !== 'vlek' && Math.hypot(l.x2 + 0.5 - S.pj.x, l.y2 + 0.5 - PJ.z) <= PJ.reach).sort((a, b) => a.y2 - b.y2)[0] || null : null);
/* Prečo sa projekt ešte nedá začať, bez ohľadu na peniaze; '' znamená, že sa dá. */
function projNeed(k) {
  if (S.sc && !S.sc.done) return 'Počas scenára sa veľké projekty nestavajú.';
  if (S.season < 2) return 'Veľké projekty sa otvoria v druhej sezóne.';
  if (pN(k)) return '';
  if (k === 'vrchol') { const l = peakCand(); return l && peakX(l) === l.x2 + 0.5 ? '' : l ? 'Horná stanica je príliš na kraji mapy, treba lanovku bližšie k stredu.' : 'Treba sedačku alebo kabínku, ktorá vedie takmer k hornému okraju mapy.'; }
  if (k === 'vlak') return S.best.vis >= 350 ? '' : 'Štát dá povolenie, keď privítaš 350 hostí za deň. Zatiaľ najviac ' + S.best.vis + '.';
  if (k === 'kupele') return S.buildings.some(b => b.type === 'hotel') ? '' : 'Najprv postav hotel, aby sa v dedine mal kto starať o hostí.';
  return S.rep >= 62 || S.vil >= 8 ? '' : 'Obec sa pridá, keď reputácia dosiahne 62.';
}
function projCheck(k) {
  const P = PROJ[k], e = P.st[pN(k)];
  if (!e) return { ok: false, done: true, msg: 'hotové' };
  const need = projNeed(k);
  if (need) return { ok: false, need: true, msg: need, cost: e.c };
  if (S.pj.w) return { ok: false, busy: true, msg: 'stavebná firma má prácu inde', cost: e.c };
  if (S.money < e.c) return { ok: false, msg: 'chýba ' + fmt(e.c - S.money), cost: e.c };
  return { ok: true, cost: e.c };
}
function projStart(k) {
  const c = projCheck(k);
  if (!c.ok) return false;
  const d = evDay();
  if (k === 'vrchol' && S.pj.x == null) S.pj.x = peakX(peakCand());
  S.pj.w = { k, s: projPart(), from: d + 1, done: d + 1 + PROJ[k].st[pN(k)].days };
  spend(c.cost);
  undoPush({ k: 'pj', key: k, c: c.cost });
  staticDirty = true; panelDirty = true;
  return true;
}
function projUndo(a) {
  S.pj.w = null;
  if (a.key === 'vrchol' && !pN('vrchol')) S.pj.x = null;
}
/* Koľko dní ešte potrvá rozostavaná etapa; 0 = dokončia ju mimo sezóny. */
function projLeft() {
  const w = S.pj.w, left = w.done - evDay(), end = S.su ? SUMMER_DAYS - S.su.d : SEASON_DAYS - S.day;
  return left >= end ? 0 : Math.max(1, left);
}
/* Poradie zím a liet: s každým prechodom o jedno vyššie. */
const projPart = () => S.season * 2 - (S.su ? 1 : 0);
/* Ráno: hotová etapa začne platiť. */
function projWorks() {
  peakLift._rides = 0; peakTok = 0;
  const w = S.pj && S.pj.w;
  if (!w || (evDay() < w.done && projPart() <= w.s)) return;
  S.pj.w = null;
  S.pj.n[w.k] = Math.min(PROJ[w.k].st.length, pN(w.k) + 1);
  staticDirty = true;
  notify('proj', { k: w.k, i: pN(w.k) - 1 });
}

/* ---------- Účinky ---------- */

/* Biely štít: je prístupný, keď od niektorej hornej stanice vedie cesta; fujavica ho na deň zavrie. */
function projDraw() {
  const v = pN('vrchol'), l = v ? peakLink() : null, open = !!l && !nightNow && S.weather.type !== 'blizzard' && (!!S.su || v >= 2 || S.snow * 1.4 >= MIN_SNOW);
  peakLift.open = open;
  return { link: l ? l.id : 0, open, px: l ? PJ.px[v] : 0, ps: l ? PJ.ps[v] : 0, cap: l ? 4 * v : 0 };
}
/* O koľko viac ľudí láka stredisko vďaka vlaku, kúpeľom a slávnostiam. */
function projVis() {
  const we = S.su ? S.su.d % 7 <= 1 : S.day % 7 <= 1;
  return (1 + 0.04 * pN('vlak')) * (pN('kupele') ? (S.su ? 1.18 : 1.04) : 1) * (pN('dedina') >= 3 && we ? 1.1 : 1);
}
/* Miesto pre hostí, ktorí nebývajú na hoteli: parkovisko a vlak. */
const trainCap = () => (pN('vlak') ? PJ.cap[pN('vlak')] : 0);
const dayRoom = () => RS.parking + trainCap();
/* Z n denných hostí si časť vyberie vlak; keď je parkovisko plné, idú ním aj ostatní. */
function dayTrain(n) {
  if (pN('vlak')) S.today.train = Math.max(n - RS.parking, Math.min(trainCap(), Math.round(n * PJ.share[pN('vlak')])));
  return n;
}
/* Kde hosť býva: 1 hotel, 2 kúpele, 0 prišiel na deň. */
function guestBed() {
  const t = S.today, r = Math.random() * Math.max(1, t.expected || 1), h = t.hotel || 0;
  return r < h ? 1 : r < h + (t.spa || 0) ? 2 : 0;
}
const trainShare = () => (S.today.train || 0) / Math.max(1, S.today.expected || 1);
const byTrain = g => !g.hg && !g.eve && ((g.nm || 0) % 997) / 997 < (S.today.train || 0) / Math.max(1, (S.today.expected || 1) - (S.today.hotel || 0) - (S.today.spa || 0));
/* Obsadené lôžka v kúpeľnom hoteli. */
const spaBeds = occ => Math.round(PJ.beds[pN('kupele')] * Math.min(1, occ * 1.05));
/* Večer: príjmy projektov a ich prevádzka. */
function projEvening() {
  const t = S.today, k = pN('kupele'), d = pN('dedina');
  if (t.pkInc) addInc('pvrchol', Math.round(t.pkInc));
  if (t.train) addInc('pvlak', t.train * PJ.fare[pN('vlak')]);
  if (k) {
    const bad = ['rain', 'fog', 'snow', 'blizzard'].includes(S.weather.type) ? 1.3 : 1;
    t.bath = Math.round(Math.min(PJ.bathCap, t.vis * PJ.bath[k] * bad));
    const v = t.bath * PJ.bathFee[k] + (t.spa || 0) * PJ.bedRate[k];
    if (v) addInc('pkupele', v);
  }
  if (d && t.vis) addInc('pdedina', Math.round(t.vis * PJ.town[d]));
  for (const q in PROJ) { const c = projUpkeep(q); if (c) addExp(PJ_CAT[q], c); }
}

/* ---------- Hostia na štíte ---------- */

/* Lanovka na štít nie je v S.lifts, aby sa na ňu nevzťahovali poruchy, modernizácia ani búranie. */
const peakLift = { id: -1, type: 'kabinka', name: 'Kabínka Biely štít', open: true, peak: 1, x1: 0, y1: 0, x2: 0, y2: 0, _queue: [], _usable: true, _acc: true, _routes: [], _rides: 0, _len: 1, _broken: 0 };
let peakTok = 0, peakGeo = null;
/* Vrchol a tri zjazdovky ako lomené čiary [x, z, dĺžka od vrcholu]: modrá širokým oblúkom, červená, čierna priamo. */
function peakSite() {
  const x0 = S.pj.x, key = worldKey() + ':' + x0;
  if (peakGeo && peakGeo.key === key) return peakGeo;
  let bx = x0, bz = -9, bh = -1;
  for (let z = -10.5; z <= -8.5; z += 0.5) for (let x = x0 - 3; x <= x0 + 3; x += 0.5) { const h = hW(x, z) - 0.06 * Math.abs(x - x0); if (h > bh) { bh = h; bx = x; bz = z; } }
  const line = (side, wob, pw) => {
    const P = [];
    let L = 0, up = 0;
    for (let i = 0; i <= 48; i++) {
      const f = i / 48, x = lerp(bx, x0, f) + Math.sin(Math.PI * Math.pow(f, pw)) * side + Math.sin(f * Math.PI * 4) * wob * Math.sin(Math.PI * f), z = lerp(bz + 0.35, PJ.z + 0.25, f);
      if (i) { L += Math.hypot(x - P[i - 1][0], z - P[i - 1][1]); up = Math.max(up, hW(x, z) - hW(P[i - 1][0], P[i - 1][1])); }
      P.push([x, z, L]);
    }
    P.up = up;
    return P;
  };
  /* z niekoľkých tvarov sa vyberie prvý, ktorý nikde nejde do kopca */
  const paths = [[[-4.2, -3.5, -2.9], 0.34], [[3.7, 3.1, 2.6], 0.28], [[1.5, 1.2, 0.9], 0]].map(([sides, wob]) => {
    let best = null;
    for (const pw of [0.85, 1, 1.2, 1.45]) for (const q of sides) for (const w of wob ? [wob, 0] : [0]) { const P = line(q, w, pw); if (!best || (best.up > 0.03 && P.up < best.up)) best = P; }
    return best;
  });
  Object.assign(peakLift, { x1: x0 - 0.5, y1: PJ.z - 0.5, x2: bx - 0.5, y2: bz - 0.5, _qg: null, _len: Math.hypot(bx - x0, bz - PJ.z) });
  return (peakGeo = { key, x: x0, bx, bz, paths });
}
/* Hosť hore na lanovke sa rozhodne, či prestúpi na štít. */
function tryPeak(s, l) {
  const K = RS.pk;
  if (!K || !K.open || K.link !== l.id || s.leave || s.eve || nightNow || S.clock > LIFT_CLOSE - 60 || s.energy < 0.28 || peakTok < 1 || s.k === 'bic') return false;
  const n = s.pkn || 0;
  if (n >= (s.k ? 1 : 3) || Math.random() > (n ? 0.3 : 0.7)) return false;
  peakTok--;
  peakSite();
  s.rarg = l.id; s.tr = [];
  walkTo(s, peakGeo.x + (Math.random() - 0.5) * 0.4, PJ.z, 'peak', null);
  return true;
}
function peakBoard(s) {
  peakSite();
  const t = S.today;
  if (!s.pkn) { t.pk = (t.pk || 0) + 1; t.pkInc = (t.pkInc || 0) + PJ.peakFee; s.sp.peak = (s.sp.peak || 0) + PJ.peakFee; }     // príplatok platí na celý deň
  s.pkn = (s.pkn || 0) + 1;
  s.st = 'ride'; s.p = 0; s.sk = 0; s.lift = peakLift;
  peakLift._rides++;
}
function peakTop(s) {
  if (s.pkn === 1) mood(s, 'stit', s.k ? 9 : 4);
  if (pN('vrchol') >= 3 && !s.leave && (s.hunger > 0.4 || Math.random() < 0.12)) { s.st = 'hut'; s.t = 18 + Math.random() * 12; return; }
  peakSki(s);
}
function peakEat(s) {
  const t = S.today;
  t.pkInc = (t.pkInc || 0) + PJ.hutFee * PJ.hutNet; t.hut = (t.hut || 0) + 1;
  s.sp.food = (s.sp.food || 0) + PJ.hutFee; s.meals++;
  s.hunger = -0.35; s.hC = 0; s.fullC = 0; s.energy = Math.min(1, s.energy + 0.22);
  mood(s, 'food', 5);
  peakSki(s);
}
function peakSki(s) {
  const v = pN('vrchol'), hard = s.k ? 0 : s.skill === 0 ? 0 : s.skill === 1 ? (Math.random() < 0.7 ? 1 : 0) : v >= 2 && Math.random() < 0.7 ? 2 : 1;
  s.st = 'peak'; s.pr = hard; s.pl = 0;
  peakMove(s, 0);
}
/* Zjazd zo štítu: poloha na lomenej čiare podľa prejdenej dĺžky. */
function peakMove(s, dt) {
  const P = peakSite().paths[s.pr], L = P[P.length - 1][2];
  s.pl = Math.min(L, s.pl + dt * (s.k ? SU_SPEED[s.k] : SKI_SPEED[s.skill]) * (s.pr === 2 ? 1.15 : 1));
  let i = clamp(Math.floor(s.pl / L * 48), 1, 48);
  while (i < 48 && P[i][2] < s.pl) i++;
  while (i > 1 && P[i - 1][2] > s.pl) i--;
  const a = P[i - 1], b = P[i], f = clamp((s.pl - a[2]) / (b[2] - a[2] || 1), 0, 1), w = Math.sin(s.ph + s.pl * 2.3) * (s.k ? 0.06 : 0.17);
  const dx = b[0] - a[0], dz = b[1] - a[1], q = Math.hypot(dx, dz) || 1;
  s.x = lerp(a[0], b[0], f) - dz / q * w; s.y = lerp(a[1], b[1], f) + dx / q * w;
  if (s.pl >= L) peakDone(s, L);
}
function peakDone(s, L) {
  s.runs++; s.km += L;
  if (s.k) { mood(s, 'hike', 4 / s.runs); s.energy -= 0.14; }
  else {
    mood(s, 'ride', (0.6 + 2.2 * VAL[s.skill][s.pr]) * Math.pow(L * 1.25 / 10, 0.8) / (1 + s.runs * 0.1));
    if (!s.seen['p' + s.pr] && s.novel < 5) { s.seen['p' + s.pr] = 1; s.novel++; if (s.novel > 1) mood(s, 'novel', 2); }
    s.energy -= 0.02 + L * 0.005;
  }
  if (!s.k && RS.pk && RS.pk.open && !s.leave && s.energy > 0.3 && s.pkn < 3 && peakTok >= 1 && S.clock < LIFT_CLOSE - 45 && Math.random() < 0.5) { peakTok--; walkTo(s, peakGeo.x, PJ.z, 'peak', null); return; }
  const l = liftById(s.rarg);
  if (l) walkTo(s, l.x2 + 0.5, l.y2 + 0.5, 'pback', l.id); else walkDown(s, false);
}
