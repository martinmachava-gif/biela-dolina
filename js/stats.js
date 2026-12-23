'use strict';
/* Biela dolina: ročný prehľad. Každý večer sa deň pripočíta do S.years, čo je zoznam sezón
   { s: číslo, w: zima, l: leto po nej }. Zima aj leto majú rovnaký záznam (blankPart), alebo sú null.
   Druhá polovica súboru kreslí okno s grafmi; počítanie hry od nej nezávisí. */

const YEARS_MAX = 60;
/* n dni, miss dni bez rozpisu, i a x príjmy a výdavky podľa druhu, u prevádzka budov podľa typu,
   bill údržba po zime, sat a gone súčet spokojnosti a počet odídených hostí. */
const blankPart = () => ({ n: 0, miss: 0, vis: 0, inc: 0, exp: 0, bill: 0, build: 0, rep: null, sat: 0, gone: 0, i: {}, x: {}, u: {} });

/* Odvetvia: názov, príjmy, výdavky a budovy, ktorých prevádzka k nim patrí. */
const BRANCHES = {
  lift: ['Skipasy a lanovky', ['ticket'], ['lifts', 'repairs', 'pistes', 'snow'], ['ratrak', 'delo']],
  night: ['Večerné lyžovanie', ['night'], ['light'], ['svetlo']],
  food: ['Občerstvenie', ['food'], ['goods'], ['bufet', 'koliba']],
  sp: ['Snowpark', [], [], ['snowpark']],
  rental: ['Požičovňa', ['rental'], [], ['pozicovna']],
  school: ['Lyžiarska škola', ['school'], [], ['skola']],
  hotel: ['Hotel', ['hotel'], [], ['hotel']],
  bike: ['Bikepark', ['bike'], [], ['bikepark']],
  fun: ['Vyhliadka a lanové centrum', ['fun'], [], ['vyhliadka', 'lanpark']],
  pvrchol: ['Biely štít', ['pvrchol'], ['pvrchol'], []],
  pvlak: ['Ozubnicová železnica', ['pvlak'], ['pvlak'], []],
  pkupele: ['Horské kúpele', ['pkupele'], ['pkupele'], []],
  pdedina: ['Centrum dediny', ['pdedina'], ['pdedina'], []],
  rival: ['Vlčie sedlo', ['rival'], [], []],
  park: ['Parkoviská', [], [], ['parkovisko']],
  staff: ['Zamestnanci', [], ['staff'], []],
  admin: ['Správa strediska', [], ['admin'], []],
  ads: ['Reklama', [], ['marketing'], []],
  event: ['Udalosti', ['event'], ['event'], []],
  loan: ['Úroky', [], ['interest'], []]
};

/* ---------- Zber údajov ---------- */

function statPart() {
  const s = S.su ? S.season - 1 : S.season, k = S.su ? 'l' : 'w';
  let Y = S.years[S.years.length - 1];
  if (!Y || Y.s !== s) { S.years.push(Y = { s, w: null, l: null }); if (S.years.length > YEARS_MAX) S.years.shift(); }
  return Y[k] || (Y[k] = blankPart());
}
/* Večer po uzávierke, keď sú v t.inc a t.exp už všetky položky dňa. */
function statDay(t, inc, exp) {
  const P = statPart(), add = (o, src) => { for (const k in src) if (src[k]) o[k] = (o[k] || 0) + src[k]; };
  P.n++; P.vis += t.vis; P.inc += inc; P.exp += exp; P.rep = S.rep; P.build = S.tot.build;
  if (t.gone) { P.sat += t.sat; P.gone += t.gone; }
  add(P.i, t.inc); add(P.x, t.exp);
  for (const b of S.buildings) { const c = bUpkeep(b); if (c) P.u[b.type] = (P.u[b.type] || 0) + c; }
}
function statBill(v) { const Y = S.years[S.years.length - 1]; if (Y && Y.w) Y.w.bill = v; }

/* Hra uložená pred prehľadom: súčty sa zložia z denníka posledných dní, rozpis podľa odvetví za ne chýba. */
function statFromHist() {
  const out = [], H = S.hist || [];
  for (const h of H) {
    const l = h.d >= 1000, s = (h.s || S.season) - (l ? 1 : 0), k = l ? 'l' : 'w';
    let Y = out[out.length - 1];
    if (!Y || Y.s !== s) out.push(Y = { s, w: null, l: null });
    const P = Y[k] || (Y[k] = blankPart());
    P.n++; P.miss++; P.vis += h.vis; P.inc += h.inc; P.exp += h.exp;
    if (h.sat != null) { P.sat += h.sat * h.vis; P.gone += h.vis; }
  }
  /* denník pamätá 120 dní, takže najstaršia sezóna v ňom môže byť neúplná */
  const F = out[0];
  if (F && H.length >= 120 && F.w && F.w.n < SEASON_DAYS) { F.w = null; if (!F.l) out.shift(); }
  const Z = out[out.length - 1], cur = Z && Z.s === (S.su ? S.season - 1 : S.season) ? Z[S.su ? 'l' : 'w'] : null;
  if (cur) { cur.build = S.tot.build; cur.rep = S.rep; }
  return out;
}

/* Kontrola cudzej uloženej hry; vráti čistý zoznam alebo null, keď sa mu nedá veriť. */
function cleanYears(a, season) {
  if (!Array.isArray(a) || a.length > YEARS_MAX) return null;
  const num = v => (isNum(v) ? clamp(v, -1e12, 1e12) : 0);
  const keep = (o, ok) => { const r = {}; if (isObj(o)) for (const k of Object.keys(o)) if (ok(k) && isNum(o[k])) r[k] = num(o[k]); return r; };
  const cat = q => k => Object.values(BRANCHES).some(b => b[q].includes(k)) || (q === 2 && k === 'buildings');
  const part = p => {
    if (!isObj(p) || !Number.isInteger(p.n) || p.n < 1 || p.n > SEASON_DAYS) return null;
    const r = blankPart();
    for (const k of ['vis', 'inc', 'exp', 'bill', 'build', 'sat', 'gone']) r[k] = num(p[k]);
    r.n = p.n; r.miss = clamp(Math.round(num(p.miss)), 0, p.n); r.rep = isNum(p.rep) ? clamp(p.rep, 0, 100) : null;
    r.i = keep(p.i, cat(1)); r.x = keep(p.x, cat(2)); r.u = keep(p.u, k => Object.prototype.hasOwnProperty.call(BUILDINGS, k));
    return r;
  };
  const out = [];
  let last = 0;
  for (const y of a) {
    if (!isObj(y) || !Number.isInteger(y.s) || y.s <= last || y.s > season) return null;
    const w = part(y.w), l = part(y.l);
    last = y.s;
    if (w || l) out.push({ s: y.s, w, l });
  }
  return out;
}

/* ---------- Výpočty pre okno ---------- */

const partNet = p => (p ? p.inc - p.exp - p.bill : 0);
const yearNet = y => partNet(y.w) + partNet(y.l);
const yearVis = y => (y.w ? y.w.vis : 0) + (y.l ? y.l.vis : 0);
const yearRep = y => (y.l && y.l.rep != null ? y.l.rep : y.w ? y.w.rep : null);
const yearRuns = y => (S.su ? !S.su.ask && y.s === S.season - 1 : y.s === S.season);
function sumParts(list) {
  const r = blankPart();
  let any = false;
  for (const p of list) {
    if (!p) continue;
    any = true;
    for (const k of ['n', 'miss', 'vis', 'inc', 'exp', 'bill', 'build', 'sat', 'gone']) r[k] += p[k];
    for (const k of ['i', 'x', 'u']) for (const q in p[k]) r[k][q] = (r[k][q] || 0) + p[k][q];
  }
  return any ? r : null;
}
/* Výsledok odvetví zoradený od najziskovejšieho. Súčet riadkov je presne zisk za zvolené obdobie. */
function branchRows(p) {
  const rows = [];
  let sum = 0;
  for (const id in BRANCHES) {
    const [n, I, X, U] = BRANCHES[id], add = (o, ks) => ks.reduce((a, k) => a + (o[k] || 0), 0);
    const inc = add(p.i, I), exp = add(p.x, X) + add(p.u, U);
    if (!inc && !exp) continue;
    rows.push({ id, n, inc, exp, net: inc - exp }); sum += inc - exp;
  }
  if (p.bill) { rows.push({ id: 'bill', n: 'Údržba po zime', inc: 0, exp: p.bill, net: -p.bill }); sum -= p.bill; }
  const rest = p.inc - p.exp - p.bill - sum;
  if (Math.abs(rest) >= 1) rows.push({ id: 'rest', n: 'Bez rozpisu', inc: 0, exp: 0, net: rest });
  return rows.sort((a, b) => b.net - a.net);
}

/* ---------- Okno ---------- */

const ST_SHOW = 10;                                  // toľko posledných sezón sa zmestí do grafu
let stYear = null, stSize = 0;                       // zvolená sezóna alebo 'all'
const stK = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e6 ? s + (a / 1e6).toLocaleString('sk-SK', { maximumFractionDigits: 1 }) + ' mil.' : a >= 10000 ? s + Math.round(a / 1000).toLocaleString('sk-SK') + ' tis.' : s + Math.round(a).toLocaleString('sk-SK'); };
const stCol = v => `<td class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${signed(v)}</td>`;

/* Okrúhle hodnoty osi, vždy vrátane nuly. */
function stTicks(lo, hi) {
  const span = Math.max(1, hi - lo), p = Math.pow(10, Math.floor(Math.log10(span / 3))), st = [1, 2, 5, 10].map(m => m * p).find(v => span / v <= 4) || p * 10, out = [];
  for (let v = Math.floor(lo / st) * st; v < hi + st * 0.999; v += st) out.push(Math.abs(v) < st / 1e6 ? 0 : v);
  return out;
}
/* Segment stĺpca od y0 po y1 (px); zaoblený je len koniec, ktorý nesie hodnotu. */
function stBar(x, w, y0, y1, round) {
  const up = y1 < y0, h = Math.abs(y1 - y0), r = round ? Math.min(4, h, w / 2) : 0, s = up ? 1 : -1;
  return `M${x} ${y0}V${y1 + s * r}Q${x} ${y1} ${x + r} ${y1}H${x + w - r}Q${x + w} ${y1} ${x + w} ${y1 + s * r}V${y0}Z`;
}
/* Graf po sezónach: kind 'vis' a 'net' sú stĺpce zima + leto, 'rep' je čiara. */
function stChart(kind, ys, width) {
  const H = 168, L = kind === 'net' ? 52 : 44, R = 12, T = 20, B = 24, pw = Math.max(60, width - L - R), ph = H - T - B, band = pw / ys.length;
  const val = kind === 'vis' ? p => (p ? p.vis : 0) : partNet;
  let lo = 0, hi = 1;
  if (kind === 'rep') hi = 100;
  else for (const y of ys) { const a = val(y.w), b = val(y.l); hi = Math.max(hi, Math.max(a, 0) + Math.max(b, 0)); lo = Math.min(lo, Math.min(a, 0) + Math.min(b, 0)); }
  const tk = kind === 'rep' ? [0, 25, 50, 75, 100] : stTicks(lo, hi), t0 = tk[0], t1 = tk[tk.length - 1], Y = v => T + ph - (v - t0) / (t1 - t0) * ph, X = i => L + band * (i + 0.5);
  let g = '', hit = '', x = '';
  for (const v of tk) g += `<line class="${v === 0 ? 'base' : 'grid'}" x1="${L}" x2="${width - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="ax" x="${L - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${stK(v)}</text>`;
  const w = Math.min(24, Math.max(6, band * 0.55)), skip = Math.ceil(26 / band);
  const pts = [];
  ys.forEach((y, i) => {
    const run = yearRuns(y), cx = X(i);
    if (kind === 'rep') { const v = yearRep(y); if (v != null) pts.push([cx, Y(v), v]); }
    else {
      const seg = [['w', val(y.w)], ['l', val(y.l)]].filter(q => q[1]);
      let top = Y(0);
      for (const sg of [1, -1]) {
        const s = seg.filter(q => q[1] * sg > 0);
        let at = 0;
        s.forEach(([k, v], j) => {
          const a = Y(at) - (j ? 2 * sg : 0), b = sg > 0 ? Math.min(Y(at + v), a - 2) : Math.max(Y(at + v), a + 2);     // medzera 2 px, aj malá hodnota ostane viditeľná
          at += v; top = Math.min(top, b);
          g += `<path class="${k === 'w' ? 'zima' : 'leto'}${run && (k === 'l') === !!S.su ? ' run' : ''}" d="${stBar(+(cx - w / 2).toFixed(1), +w.toFixed(1), +a.toFixed(1), +b.toFixed(1), j === s.length - 1)}"/>`;
        });
      }
      if (i === ys.length - 1) { const v = val(y.w) + val(y.l); g += `<text class="val" x="${cx.toFixed(1)}" y="${(top - 6).toFixed(1)}" text-anchor="middle">${stK(v)}</text>`; }
    }
    if ((ys.length - 1 - i) % skip === 0) x += `<text class="ax" x="${cx.toFixed(1)}" y="${H - 7}" text-anchor="middle">${y.s}.</text>`;
    hit += `<rect class="hit${stYear === y.s ? ' on' : ''}" data-y="${y.s}" x="${(L + band * i).toFixed(1)}" y="${T - 14}" width="${band.toFixed(1)}" height="${ph + 14}" tabindex="0" role="button" aria-label="${stTip(y, kind).map(q => (q[1] + ' ' + q[0]).trim()).join(', ')}"/>`;
  });
  if (kind === 'rep') {
    if (pts.length > 1) g += `<path class="line" d="M${pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}"/>`;
    pts.forEach((p, i) => { g += `<circle class="dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4.5"/>`; if (i === pts.length - 1) g += `<text class="val" x="${p[0].toFixed(1)}" y="${(p[1] - 10).toFixed(1)}" text-anchor="middle">${Math.round(p[2])}</text>`; });
  }
  return `<svg width="${width}" height="${H}" viewBox="0 0 ${width} ${H}">${hit}<g pointer-events="none">${g}${x}</g></svg>`;
}
/* Riadky bubliny: [hodnota, popis, farba]. */
function stTip(y, kind) {
  const head = ['', y.s + '. sezóna' + (yearRuns(y) ? ' (ešte beží)' : '')];
  if (kind === 'rep') { const v = yearRep(y); return [head, [v == null ? 'neznáma' : Math.round(v) + ' zo 100', 'Reputácia na konci']]; }
  const f = kind === 'vis' ? p => nf(p.vis) : p => signed(partNet(p)), r = [head];
  if (y.w) r.push([f(y.w), 'Zima', 'zima']);
  if (y.l) r.push([f(y.l), 'Leto', 'leto']);
  if (y.w && y.l) r.push([kind === 'vis' ? nf(yearVis(y)) : signed(yearNet(y)), 'Spolu']);
  return r;
}
function stShowTip(rows, x, y) {
  let el = $('st-tip');
  if (!el) { el = document.createElement('div'); el.id = 'st-tip'; el.className = 'st-tip'; $('modal').appendChild(el); }
  el.textContent = '';
  for (const [v, n, c] of rows) {
    const d = document.createElement('div'), b = document.createElement('b'), s = document.createElement('span');
    if (!v) { d.className = 'hd'; d.textContent = n; el.appendChild(d); continue; }
    if (c) { const i = document.createElement('i'); i.className = c; d.appendChild(i); }
    b.textContent = v; s.textContent = n; d.append(b, s); el.appendChild(d);
  }
  el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = clamp(x + 14, 6, window.innerWidth - r.width - 6) + 'px';
  el.style.top = (y - r.height - 12 > 6 ? y - r.height - 12 : y + 18) + 'px';
}
function stHideTip() { const el = $('st-tip'); if (el) el.hidden = true; }

function stCharts() {
  const box = $('st-charts');
  if (!box) return;
  const ys = S.years.slice(-ST_SHOW);
  box.innerHTML = [['vis', 'Hostia za sezónu'], ['net', 'Zisk za sezónu v €'], ['rep', 'Reputácia na konci']].map(([k, n]) => `<figure data-k="${k}"><figcaption>${n}</figcaption><div></div></figure>`).join('');
  for (const f of box.children) f.lastChild.innerHTML = stChart(f.dataset.k, ys, Math.floor(f.clientWidth));
  stSize = box.clientWidth;
}
/* Časť pod filtrom: porovnanie zimy s letom a odvetvia za zvolené obdobie. */
function stDetail() {
  const ys = stYear === 'all' ? S.years : S.years.filter(y => y.s === stYear), w = sumParts(ys.map(y => y.w)), l = sumParts(ys.map(y => y.l)), a = sumParts([w, l]);
  const per = (p, f) => (p ? f(p) : '–'), row = (n, f) => `<tr><th scope="row">${n}</th><td>${per(w, f)}</td><td>${per(l, f)}</td></tr>`;
  const rows = branchRows(a), hi = Math.max(0, ...rows.map(r => r.net)), lo = Math.max(0, ...rows.map(r => -r.net)), span = hi + lo || 1, zero = lo / span * 100, net = partNet(a);
  return `<h3>Zima a leto</h3>
    <table class="st-cmp"><thead><tr><td></td><th scope="col"><i class="zima"></i>Zima</th><th scope="col"><i class="leto"></i>Leto</th></tr></thead><tbody>
      ${row('Dni prevádzky', p => p.n)}
      ${row('Hostia za deň', p => nf(p.vis / p.n))}
      ${row('Príjem na hosťa', p => (p.vis ? fmt(p.inc / p.vis) : '–'))}
      ${row('Zisk za deň', p => signed((p.inc - p.exp) / p.n))}
      ${row('Spokojnosť hostí', p => (p.gone ? Math.round(p.sat / p.gone) + ' zo 100' : '–'))}
    </tbody></table>
    ${l ? '' : `<p class="note">${ys[ys.length - 1] === S.years[S.years.length - 1] && (!S.su || S.su.ask) && (S.su || yearRuns(ys[ys.length - 1])) ? 'Leto ešte len príde.' : 'Leto nebolo otvorené.'}</p>`}
    <h3>Čo zarába a čo prerába</h3>
    <div class="st-rank" style="--zero:${zero.toFixed(2)}%">${rows.map(r => `<div class="st-r" tabindex="0" data-b="${r.id}"><span class="n">${r.n}</span><span class="b"><i class="${r.net < 0 ? 'm' : 'p'}" style="width:${(Math.abs(r.net) / span * 100).toFixed(2)}%"></i></span><span class="v">${signed(r.net)}</span></div>`).join('')}
      <div class="st-r sum"><span class="n">${net >= 0 ? 'Zisk spolu' : 'Strata spolu'}</span><span class="b"></span><span class="v">${signed(net)}</span></div></div>
    <p class="note">Každé odvetvie má odrátanú prevádzku svojich budov. Výstavba tu nie je${a.build ? ', za toto obdobie stála ' + fmt(a.build) : ''}.${a.miss ? ' Riadok Bez rozpisu patrí dňom, ktoré sa odohrali pred pridaním prehľadu.' : ''}</p>`;
}
function stTable() {
  return `<details class="st-tab"><summary>Všetky sezóny v tabuľke</summary><div class="scroll"><table>
    <thead><tr><th scope="col">Sezóna</th><th scope="col">Hostia v zime</th><th scope="col">Hostia v lete</th><th scope="col">Príjmy</th><th scope="col">Výdavky</th><th scope="col">Údržba po zime</th><th scope="col">Zisk</th><th scope="col">Výstavba</th><th scope="col">Reputácia</th></tr></thead>
    <tbody>${S.years.map(y => { const a = sumParts([y.w, y.l]), r = yearRep(y); return `<tr><th scope="row">${y.s}.${yearRuns(y) ? ' (beží)' : ''}</th><td>${y.w ? nf(y.w.vis) : '–'}</td><td>${y.l ? nf(y.l.vis) : '–'}</td><td>${fmt(a.inc)}</td><td>${fmt(a.exp)}</td><td>${a.bill ? fmt(a.bill) : '–'}</td>${stCol(yearNet(y))}<td>${fmt(a.build)}</td><td>${r == null ? '–' : Math.round(r)}</td></tr>`; }).join('')}</tbody></table></div></details>`;
}
function stPick(v) {
  stYear = v;
  const q = $('st-year');
  if (q) q.value = String(v);
  for (const h of $('modal-card').querySelectorAll('.hit')) h.classList.toggle('on', Number(h.dataset.y) === v);
  $('st-detail').innerHTML = stDetail();
}
function showStats() {
  const Ys = S.years, close = '<div class="btns"><button type="button" class="btn primary" data-m="close">Zavrieť</button></div>';
  if (!Ys.length) { showModal(`<h2 id="modal-title">Ročný prehľad</h2><p>Prehľad sa začne plniť dnes večer po prvej uzávierke.</p>${close}`); return; }
  const Z = Ys[Ys.length - 1], many = Ys.length > 1;
  stYear = Z.s;
  const net = yearNet(Z), rep = yearRep(Z);
  showModal(`<h2 id="modal-title">Ročný prehľad</h2>
    ${many ? `<div class="st-leg"><span><i class="zima"></i>Zima</span><span><i class="leto"></i>Leto</span>${yearRuns(Z) ? '<span class="lt">Bledšia farba: ešte beží</span>' : ''}${Ys.length > ST_SHOW ? `<span class="lt">Posledných ${ST_SHOW} sezón</span>` : ''}</div>
    <div class="st-charts" id="st-charts"></div>
    <div class="st-filter"><label for="st-year">Obdobie</label><select id="st-year">${Ys.map(y => `<option value="${y.s}"${y === Z ? ' selected' : ''}>${y.s}. sezóna${yearRuns(y) ? ' (beží)' : ''}</option>`).reverse().join('')}<option value="all">Všetky sezóny spolu</option></select></div>`
    : `<p class="sub">${Z.s}. sezóna${yearRuns(Z) ? ', ešte beží' : ''}. Grafy sa ukážu od druhej zaznamenanej sezóny.</p>
    <div class="st-tiles"><div><span>Hostia</span><b>${nf(yearVis(Z))}</b></div><div><span>${net >= 0 ? 'Zisk' : 'Strata'}</span><b>${signed(net)}</b></div><div><span>Reputácia</span><b>${rep == null ? '–' : Math.round(rep)}</b></div></div>`}
    <div id="st-detail">${stDetail()}</div>
    ${many ? stTable() : ''}${close}`);
  const card = $('modal-card');
  card.classList.add('wide');
  if (many) { stCharts(); $('st-year').addEventListener('change', e => stPick(e.target.value === 'all' ? 'all' : Number(e.target.value))); }
}
/* Bubliny a klikanie sa počúvajú raz na celom okne, obsah sa v ňom mení. */
function statsBind() {
  const card = $('modal-card');
  const tip = (t, x, y) => {
    const h = t.closest && t.closest('.hit'), r = !h && t.closest && t.closest('.st-r[data-b]');
    if (h) { const Y = S.years.find(q => q.s === Number(h.dataset.y)); if (Y) stShowTip(stTip(Y, h.closest('figure').dataset.k), x, y); return; }
    if (!r) { stHideTip(); return; }
    const ys = stYear === 'all' ? S.years : S.years.filter(q => q.s === stYear), b = branchRows(sumParts(ys.flatMap(q => [q.w, q.l]))).find(q => q.id === r.dataset.b);
    if (b) stShowTip(b.id === 'rest' ? [['', b.n], [signed(b.net), 'výsledok']] : [['', b.n], [fmt(b.inc), 'príjmy'], [fmt(b.exp), 'náklady'], [signed(b.net), 'výsledok']], x, y);
  };
  card.addEventListener('pointermove', e => tip(e.target, e.clientX, e.clientY));
  card.addEventListener('pointerleave', stHideTip);
  card.addEventListener('scroll', stHideTip);
  card.addEventListener('focusin', e => { const q = e.target.getBoundingClientRect(); if (e.target.matches('.hit, .st-r')) tip(e.target, q.left + q.width / 2, q.top); else stHideTip(); });
  card.addEventListener('focusout', stHideTip);
  card.addEventListener('click', e => { const h = e.target.closest('.hit'); if (h) stPick(Number(h.dataset.y)); });
  card.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.hit')) { e.preventDefault(); stPick(Number(e.target.dataset.y)); } });
  window.addEventListener('resize', () => { const b = $('st-charts'); if (b && modalOpen && b.clientWidth !== stSize) stCharts(); });
}
