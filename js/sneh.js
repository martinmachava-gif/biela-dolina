'use strict';
/* Biela dolina: výhľad snehu. Počasie na tri dni vopred je známe, takže hra vie vypočítať,
   kedy sa svah zavrie, ktoré miesto za to môže a kam postaviť snežné delo. Nič v hre nemení. */

/* Lanovky, ku ktorým sa hostia od dediny dostanú, keby boli otvorené práve tieto diely. Rovnaké pravidlá ako rebuildNav. */
function snReach(open) {
  const keep = openT.slice(), near = new Map(), F = new Map(), has = new Map();
  openT.set(open);
  F.set(0, bfs(openNear(BASE.x, BASE.y, 3, 2)));
  for (const l of S.lifts) F.set(l.id, bfs(openNear(l.x1, l.y1, 1, 1)));
  for (const l of S.lifts) {
    if (!l.open) continue;
    const st = openNear(l.x2, l.y2, 1, 1), to = [];
    for (const [id, f] of F) {
      let d = INF;
      for (const s of st) if (f[s] < d) d = f[s];
      if (d < INF && !(id === l.id && d === 0)) to.push(id);
    }
    if (to.length) has.set(l.id, to);
  }
  openT.set(keep);
  const around = id => {
    let v = near.get(id);
    if (!v) {
      const p = nodePos(id), r = id === 0 ? BASE_REACH : NODE_REACH;
      near.set(id, v = S.lifts.filter(l => has.has(l.id) && Math.hypot(l.x1 + 0.5 - p.x, l.y1 + 0.5 - p.y) <= r));
    }
    return v;
  };
  const on = new Set(), seen = new Set([0]), stack = [0];
  while (stack.length) {
    for (const l of around(stack.pop())) {
      const to = has.get(l.id);
      if (!to.some(t => t === 0 || around(t).length)) continue;
      on.add(l.id);
      for (const t of to) if (!seen.has(t)) { seen.add(t); stack.push(t); }
    }
  }
  return on;
}

const snOpen = st => { const o = new Uint8Array(N); for (let i = 0; i < N; i++) o[i] = S.piste[i] && st.snow * (0.35 + elev[i]) + st.art[i] >= MIN_SNOW ? 1 : 0; return o; };

/* Stav snehu dnes a nasledujúce rána, kam siaha predpoveď. more = delá, ktoré by k dnešným pribudli. */
function snAhead(more) {
  const st = { snow: S.snow, art: Array.from(S.art) }, W4 = [S.weather, ...(S.fc || [])], guns = S.buildings.concat(more || []);
  const out = [{ snow: st.snow, art: st.art.slice() }];
  for (let k = 0; k < W4.length && S.day + k + 1 < SEASON_DAYS; k++) {
    snowRoll(st, W4[k], guns);
    out.push({ snow: st.snow, art: st.art.slice() });
  }
  return out;
}

const snCan = (x, y) => { const p = placeCheck('delo', x, y); return p.ok || p.msg === 'chýbajú peniaze'; };
/* Diely zjazdoviek, na ktoré dosiahne delo: už stojace alebo také, na ktoré je vedľa miesto. */
function snReachable() {
  const out = new Uint8Array(N), R = BUILDINGS.delo.radius, Q = Math.ceil(R);
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i - x) / W;
    if (!(tileObj[i] && tileObj[i].k === 'b' && tileObj[i].o.type === 'delo') && !snCan(x, y)) continue;
    for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) if (Math.hypot(dx, dy) <= R && inMap(x + dx, y + dy)) out[idx(x + dx, y + dy)] = 1;
  }
  return out;
}

/* Cesta od hornej stanice dolu, na ktorej treba zasnežiť najmenej dielov, najradšej v dosahu diel. Vráti zavreté diely na nej, alebo null. */
function snPath(l, open, gun) {
  const price = i => (open[i] ? 0 : gun[i] ? 1 : 5);
  const cost = new Int32Array(N).fill(INF), next = new Int32Array(N).fill(-1), done = new Uint8Array(N), lanes = [[]];
  const put = (i, c, from) => { if (c < cost[i]) { cost[i] = c; next[i] = from; (lanes[c] || (lanes[c] = [])).push(i); } };
  const seed = (x, y, rx, ry) => {
    for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) if (inMap(x + dx, y + dy) && S.piste[idx(x + dx, y + dy)]) { const i = idx(x + dx, y + dy); put(i, price(i), -1); }
  };
  seed(BASE.x, BASE.y, 3, 2);
  for (const o of S.lifts) if (o.open) seed(o.x1, o.y1, 1, 1);
  for (let c = 0; c < lanes.length; c++) {
    const q = lanes[c] || [];
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % W, y = (i - x) / W;
      if (done[i] || cost[i] !== c) continue;
      done[i] = 1;
      for (const [dx, dy] of NB) {
        if (!inMap(x + dx, y + dy)) continue;
        const n = idx(x + dx, y + dy);
        if (S.piste[n] && elev[i] <= elev[n] + EPS) put(n, c + price(n), i);
      }
    }
  }
  let b = -1;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!inMap(l.x2 + dx, l.y2 + dy)) continue;
    const i = idx(l.x2 + dx, l.y2 + dy);
    if (S.piste[i] && cost[i] < INF && (b < 0 || cost[i] < cost[b])) b = i;
  }
  if (b < 0) return null;
  const out = [];
  for (let i = b, g = 0; i >= 0 && g++ < N; i = next[i]) if (!open[i]) out.push(i);
  return out;
}

/* Kam dať delá, aby pokryli všetky potrebné diely: vždy miesto, ktoré ich zachytí najviac. */
function snSpots(need, thin) {
  const R = BUILDINGS.delo.radius, Q = Math.ceil(R), out = [];
  let left = need.slice();
  while (left.length && out.length < 6) {
    const val = new Map();
    const add = (list, v) => {
      for (const t of list) {
        const tx = t % W, ty = (t - tx) / W;
        for (let dy = -Q; dy <= Q; dy++) for (let dx = -Q; dx <= Q; dx++) {
          const d = Math.hypot(dx, dy);
          if (d > R || !inMap(tx + dx, ty + dy)) continue;
          const i = idx(tx + dx, ty + dy);
          if (v === 1 && !val.has(i)) continue;
          val.set(i, (val.get(i) || 0) + v - d * 0.001);
        }
      }
    };
    add(left, 1000); add(thin, 1);
    const at = [...val].sort((a, b) => b[1] - a[1] || a[0] - b[0]).find(([i]) => snCan(i % W, Math.floor(i / W)) && !out.some(o => idx(o.x, o.y) === i));
    if (!at) return { list: out, all: false };
    const x = at[0] % W, y = (at[0] - x) / W;
    out.push({ type: 'delo', x, y });
    left = left.filter(t => Math.hypot(t % W - x, Math.floor(t / W) - y) > R);
  }
  return { list: out, all: !left.length };
}

/* Prehľad: k = o koľko dní sa niečo zavrie (0 = dnes), cut = zavrie sa celé stredisko, names = lanovky, ktoré stratia sneh. */
function snCalc() {
  if (S.su || !S.lifts.length) return null;
  const full = snReach(S.piste);
  if (!full.size) return null;                                    // chýba lanovka alebo zjazdovka, nie sneh
  const days = snAhead(), on = days.map(d => snReach(snOpen(d)));
  const cutK = on.findIndex(s => !s.size), k = cutK >= 0 ? cutK : on.findIndex(s => s.size < full.size);
  if (k < 0) return null;
  const cut = cutK >= 0, open = snOpen(days[k]), lost = S.lifts.filter(l => full.has(l.id) && !on[k].has(l.id));
  /* pri zavretom stredisku stačí spojazdniť jednu lanovku od dediny, inak všetky stratené */
  const gun = snReachable();
  let paths = lost.map(l => ({ l, p: snPath(l, open, gun) })).filter(q => q.p && q.p.length);
  if (cut) {
    const nb = paths.filter(q => Math.hypot(q.l.x1 + 0.5 - BASE_PT.x, q.l.y1 + 0.5 - BASE_PT.y) <= BASE_REACH);
    paths = (nb.length ? nb : paths).sort((a, b) => a.p.length - b.p.length).slice(0, 1);
  }
  const need = [...new Set(paths.flatMap(q => q.p))], thin = [];
  for (let i = 0; i < N; i++) if (S.piste[i] && !open[i]) thin.push(i);
  if (!need.length) return null;
  const at = d => i => days[d].snow * (0.35 + elev[i]) + days[d].art[i];
  const worst = need.reduce((a, b) => (at(k)(b) < at(k)(a) ? b : a)), bare = need.filter(i => !tileCovered('delo', i));
  const sp = snSpots(bare, thin), ok = s => (cut ? s.size > 0 : s.size === full.size);
  const fixed = sp.list.length ? snAhead(sp.list).map(d => snReach(snOpen(d))) : on;
  const back = on.findIndex((s, d) => d > k && ok(s)), nights = [S.weather, ...(S.fc || [])];
  const helps = fixed.findIndex((s, d) => d > 0 && d >= k && ok(s));
  return {
    k, cut, names: lost.map(l => l.name), need, thin, worst, now: at(0)(worst), then: at(k)(worst), spots: sp.list, all: sp.all, bare: bare.length,
    saved: k > 0 && sp.list.length > 0 && fixed.every((s, d) => d < k || ok(s)), helps, until: helps < 0 ? -1 : fixed.findIndex((s, d) => d > helps && !ok(s)), back,
    cold: nights.findIndex((w, d) => S.day + d + 1 < SEASON_DAYS && cannonYield(w.temp) > 0)
  };
}

/* Výpočet sa zopakuje len vtedy, keď sa zmení niečo, od čoho závisí. */
let snKey = '', snVal = null;
function snState() {
  let h = 0;
  for (let i = 0; i < N; i++) if (S.piste[i]) h = (h * 31 + i) | 0;
  const wx = [S.weather, ...(S.fc || [])].map(w => w.temp + w.type + w.snowfall).join(), key = [S.seed, S.mt, evDay(), S.su ? 1 : 0, S.snow, h, wx,
    S.lifts.map(l => l.id + (l.open ? 'a' : 'b')).join(), S.buildings.map(b => b.type[0] + b.x + '.' + b.y).join()].join('|');
  if (key !== snKey) { snKey = key; snVal = snCalc(); }
  return snVal;
}

const snWhen = k => (k === 0 ? 'dnes' : k === 1 ? 'zajtra' : k === 2 ? 'pozajtra' : 'o ' + evDays(k));
const snCap = t => t.charAt(0).toUpperCase() + t.slice(1);
/* Čo sa stane, jednou vetou. */
function snTitle(q) {
  if (q.cut) return q.k ? snCap(snWhen(q.k)) + ' sa stredisko zavrie pre málo snehu.' : 'Dnes je zatvorené: na svahu k dedine je málo snehu.';
  const n = q.names, one = n.length === 1;
  return snCap(snWhen(q.k)) + (one ? ' zostane bez snehu ' + n[0] + '.' : ' zostanú bez snehu ' + n.length + ' lanovky: ' + n.join(', ') + '.');
}
/* Čo s tým. */
function snAdvice(q) {
  const n = q.spots.length, many = n > 1, night = q.cold < 0 ? '' : q.cold === 0 ? 'ešte dnes v noci' : 'v noci na ' + dateStr(calDay() + q.cold + 1).replace(/^\S+ /, '');
  const back = q.back > 0 ? ' Podľa predpovede sa svah ' + (n && q.bare ? 'otvorí ' + snWhen(q.back) + ' aj bez toho.' : 'sám otvorí ' + snWhen(q.back) + '.') : '';
  if (!q.bare) return 'Snežné delá tu už stoja, ' + (q.cold < 0 ? 'ale v najbližších dňoch je na sneženie priteplo. Snežia od −2 °C.' : 'snežiť začnú ' + night + '.') + back;
  if (!n) return 'Snežné delo sa sem nezmestí, treba počkať na sneh.' + back;
  const how = many ? 'Treba ' + n + (n < 5 ? ' snežné delá' : ' snežných diel') : 'Pomôže jedno snežné delo';
  if (q.cold < 0) return how + ', v najbližších dňoch je však na sneženie priteplo. Snežia od −2 °C.' + back;
  if (!q.all) return 'Snežné delá pomôžu len časti svahu, na celý sa nezmestia.' + back;
  if (q.saved) return how + '. Keď ' + (many ? 'ich' : 'ho') + ' postavíš ešte dnes, svah ostane otvorený.';
  if (q.k && q.helps === q.k) return how + '. Keď ' + (many ? 'ich' : 'ho') + ' postavíš ešte dnes, svah sa nezavrie ' + snWhen(q.k) + ', ale až ' + snWhen(q.until) + '.' + back;
  return how + '. Snežiť ' + (many ? 'začnú ' : 'začne ') + night + (q.helps > 0 ? ' a svah sa otvorí ' + snWhen(q.helps) + '.' : ', snehu však bude treba viac než na jednu noc.') + back;
}

/* Hláška ráno: pri novom probléme a ešte raz deň vopred. */
let snTold = null;
function snMorning() {
  const q = snState(), at = q && evDay() + q.k;
  if (!q) { snTold = null; return null; }
  const o = snTold && snTold.seed === S.seed ? snTold : null, news = !o || (q.cut && !o.cut) || at < o.at || (q.k === 1 && !o.eve);
  if (news) snTold = { seed: S.seed, cut: q.cut, at, eve: q.k <= 1 };
  return news ? q : null;
}
