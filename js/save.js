'use strict';
/* Biela dolina: uložené hry. Tri miesta pre hráča, záloha naposledy nahradenej hry a prenos do iného zariadenia
   súborom alebo kódom. Súbor mohol napísať ktokoľvek, preto sa pred načítaním celý preverí. */

const SLOTS = ['1', '2', '3'], SLOT_BACKUP = 'zaloha';
const slotKey = n => 'biela-dolina-hra-' + n;
const GAME_MAX = 3e6;                       // znakov; skutočná hra má do 100 000

const packGame = () => ({ hra: 'biela-dolina', v: 1, at: Date.now(), S: snapshotState() });

/* ---------- Kontrola cudzej hry ---------- */

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = v => typeof v === 'number' && isFinite(v);
/* Hodnoty sa neskôr vypisujú na stránku, preto z textov aj kľúčov zmizne všetko, z čoho by sa dala zložiť značka. */
function cleanVal(v, depth) {
  if (typeof v === 'string') return v.replace(/[<>"'`&]/g, '').slice(0, 400);
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (typeof v === 'boolean' || v === null) return v;
  if (depth > 8) return null;
  if (Array.isArray(v)) return v.slice(0, 5000).map(q => cleanVal(q, depth + 1));
  const o = {};
  for (const k of Object.keys(v).slice(0, 5000)) if (/^[a-zA-Z0-9][\w-]{0,40}$/.test(k) && !['constructor', 'prototype'].includes(k)) o[k] = cleanVal(v[k], depth + 1);
  return o;
}
const numsOnly = o => { const r = {}; if (isObj(o)) for (const k in o) if (isNum(o[k])) r[k] = o[k]; return r; };
const okPlace = (x, y) => Number.isInteger(x) && Number.isInteger(y) && inMap(x, y);
const okWeather = w => isObj(w) && has(WEATHER, w.type) && isNum(w.temp) && isNum(w.snowfall);
function cleanPerson(p) {
  if (!isObj(p) || !isNum(p.id) || !isNum(p.lv) || !isNum(p.w) || typeof p.n !== 'string') return null;
  p.lv = clamp(Math.round(p.lv), 1, 5); p.w = clamp(p.w, 5, 5000);
  p.xp = isNum(p.xp) ? p.xp : 0; p.mo = isNum(p.mo) ? clamp(p.mo, 0, 100) : 70;
  if (!has(TRAITS, p.tr)) p.tr = '';
  if (p.away != null && !isNum(p.away)) delete p.away;
  if (p.bon != null && !isNum(p.bon)) delete p.bon;
  return p;
}
/* Vráti bezpečnú kópiu stavu hry alebo null, keď to nie je hra. */
function cleanSave(raw) {
  if (!isObj(raw) || raw.v !== 1) return null;
  const d = cleanVal(raw, 0);
  for (const k of ['seed', 'money', 'loan', 'day', 'season', 'price', 'rep', 'snow', 'nextId']) if (!isNum(d[k])) return null;
  if (!Array.isArray(d.piste) || d.piste.length !== N || !Array.isArray(d.lifts) || !Array.isArray(d.buildings)) return null;
  if (!Number.isInteger(d.day) || d.day < 0 || d.day >= SEASON_DAYS || !Number.isInteger(d.season) || d.season < 1) return null;
  d.piste = d.piste.map(v => (v ? 1 : 0));
  d.off = isNum(d.off) ? clamp(Math.floor(d.off), 0, 1e6) : 0;
  const u = d.su;
  d.su = isObj(u) && Number.isInteger(u.d) && u.d >= 0 && u.d < SUMMER_DAYS && d.season > 1 ? { d: u.d, ask: u.ask ? 1 : 0, last: u.last ? 1 : 0 } : null;
  if (d.su) d.day = 0;
  for (const k of ['wprice', 'lprice']) if (d[k] != null) { if (isNum(d[k])) d[k] = clamp(Math.round(d[k]), 1, 150); else delete d[k]; }
  d.art = Array.from({ length: N }, (_, i) => (Array.isArray(d.art) && isNum(d.art[i]) ? clamp(d.art[i], 0, 400) : 0));
  d.price = clamp(Math.round(d.price), 1, 150); d.rep = clamp(d.rep, 0, 100); d.snow = clamp(d.snow, 0, 400);
  d.clock = isNum(d.clock) ? d.clock : DAY_START;
  d.maint = [0, 1, 2].includes(d.maint) ? d.maint : 1;
  d.speed = isNum(d.speed) ? d.speed : 1;
  d.marketing = isNum(d.marketing) ? d.marketing : 0;
  const ids = new Set(), fresh = o => isObj(o) && Number.isInteger(o.id) && !ids.has(o.id) && !!ids.add(o.id);
  for (const l of d.lifts) {
    if (!fresh(l) || !has(LIFT_TYPES, l.type) || !okPlace(l.x1, l.y1) || !okPlace(l.x2, l.y2)) return null;
    l.name = String(l.name || LIFT_TYPES[l.type].name).slice(0, 40); l.open = !!l.open; l.cost = isNum(l.cost) ? l.cost : 0;
    const U = LIFT_UPS[l.type] || {};
    if (l.up != null) l.up = Array.isArray(l.up) ? l.up.filter(k => typeof k === 'string' && has(U, k)) : [];
    if (l.work != null && !(isObj(l.work) && has(U, l.work.k) && isNum(l.work.s) && isNum(l.work.from) && isNum(l.work.done))) delete l.work;
    if (l.prev != null) l.prev = numsOnly(l.prev);
  }
  for (const b of d.buildings) {
    if (!fresh(b) || !has(BUILDINGS, b.type) || !okPlace(b.x, b.y)) return null;
    if (b.pl != null && ![0, 1, 2].includes(b.pl)) delete b.pl;
    if (b.type !== 'snowpark') { delete b.ln; delete b.cost; }
  }
  const inPark = new Set();
  d.buildings = d.buildings.filter(b => b.type !== 'snowpark' || (cleanPark(b, d.piste) && b.ln.every(i => !inPark.has(i) && inPark.add(i))));
  d.nextId = Math.max(Math.round(d.nextId), ...ids, 0) + 1;
  if (!okWeather(d.weather)) return null;
  d.fc = Array.isArray(d.fc) && d.fc.every(okWeather) ? d.fc.slice(0, 3) : null;
  d.goals = isObj(d.goals) ? d.goals : {};
  d.hist = Array.isArray(d.hist) ? d.hist.filter(h => isObj(h) && isNum(h.vis) && isNum(h.inc) && isNum(h.exp)).slice(-120) : [];
  if (d.years != null) { d.years = cleanYears(d.years, d.season); if (!d.years) delete d.years; }
  d.best = Object.assign({ vis: 0 }, numsOnly(d.best));
  d.tot = Object.assign({ inc: 0, exp: 0, vis: 0, build: 0 }, numsOnly(d.tot));
  d.log = Array.isArray(d.log) ? d.log.filter(t => typeof t === 'string').slice(0, 8) : [];
  const y = d.yesterday;
  d.yesterday = isObj(y) && isNum(y.incSum) && isNum(y.expSum) && isNum(y.day) ? Object.assign(y, { inc: numsOnly(y.inc), exp: numsOnly(y.exp), c: numsOnly(y.c) }) : null;
  d.today = null;
  if (d.lv != null) { d.lv = numsOnly(d.lv); for (const k in d.lv) d.lv[k] = clamp(Math.round(d.lv[k]), 0, 2); }
  const E = Object.assign(blankEvents(), isObj(d.ev) ? d.ev : { next: (d.season - 1) * SEASON_DAYS + (d.off || 0) + d.day + 1 });
  if (!isNum(E.next)) E.next = 0;
  if (!isNum(E.n)) E.n = 0;
  E.last = numsOnly(E.last);
  E.plan = isObj(E.plan) && has(EVENTS, E.plan.id) && isNum(E.plan.day) && isNum(E.plan.at) ? E.plan : null;
  E.mods = Array.isArray(E.mods) ? E.mods.filter(m => isObj(m) && typeof m.k === 'string' && isNum(m.v) && isNum(m.from) && isNum(m.to)) : [];
  E.due = Array.isArray(E.due) ? E.due.filter(q => isObj(q) && has(EV_DUE, q.id) && isNum(q.day) && isObj(q.p)) : [];
  d.ev = E;
  const M = blankTeam(), src = isObj(d.team) ? d.team : {};
  if (isNum(src.next)) M.next = src.next;
  if (isNum(src.id)) M.id = src.id;
  for (const r in ROLES) {
    const w = isObj(src.who) && cleanPerson(src.who[r]);
    if (w) M.who[r] = w;
    if (isObj(src.pool) && Array.isArray(src.pool[r])) M.pool[r] = src.pool[r].map(cleanPerson).filter(Boolean).slice(0, 3);
  }
  d.team = M;
  if (d.vil != null) { d.vil = isNum(d.vil) ? clamp(Math.floor(d.vil), 0, VGROW.length) : 0; d.vilNext = isNum(d.vilNext) ? d.vilNext : 0; }
  if (d.rival != null) {
    const R = isObj(d.rival) ? d.rival : {}, num = (k, a, b, z) => (isNum(R[k]) ? clamp(R[k], a, b) : z);
    d.rival = { size: num('size', 0, 100, 45), rep: num('rep', 0, 100, 60), cut: num('cut', 0, 1e6, 0), camp: num('camp', 0, 1e6, 0), loyal: num('loyal', 0, 1e6, 0),
      next: num('next', 0, 1e6, 0), own: R.own ? 1 : 0, drive: num('drive', 0, 3, 1), last: typeof R.last === 'string' ? R.last : '' };
  }
  d.mt = has(MOUNTAINS, d.mt) ? d.mt : 'dolina';
  d.md = cleanMedals(d.md);
  d.av = cleanAv(d.av);
  d.rd = cleanRd(d.rd);
  if (d.pj != null) {
    const J = isObj(d.pj) ? d.pj : {}, B = blankProj(), w = J.w;
    for (const k in PROJ) if (isObj(J.n) && isNum(J.n[k])) B.n[k] = clamp(Math.floor(J.n[k]), 0, PROJ[k].st.length);
    if (isNum(J.x)) B.x = clamp(J.x, 8, W - 8);
    if (isObj(w) && has(PROJ, w.k) && B.n[w.k] < PROJ[w.k].st.length && isNum(w.s) && isNum(w.from) && isNum(w.done)) B.w = { k: w.k, s: w.s, from: w.from, done: w.done };
    if (B.x == null && (B.n.vrchol || (B.w && B.w.k === 'vrchol'))) B.x = W / 2;
    B.fin = J.fin ? 1 : 0;
    d.pj = B;
  }
  if (d.sc != null) {
    const c = d.sc;
    if (isObj(c) && typeof c.id === 'string' && has(SCENARIOS, c.id)) d.sc = { id: c.id, done: ['win', 'lose'].includes(c.done) ? c.done : '', day: isNum(c.day) ? c.day : 0, stars: [1, 2, 3].includes(c.stars) ? c.stars : 0, run: isNum(c.run) ? c.run : 0, show: c.show ? 1 : 0 };
    else delete d.sc;
  }
  if (d.tut != null && !(isObj(d.tut) && Number.isInteger(d.tut.i))) delete d.tut;
  return d;
}
/* Z textu súboru alebo kódu vráti { at, S } alebo null. */
function parseGame(text) {
  try {
    if (typeof text !== 'string' || text.length > GAME_MAX) return null;
    const o = JSON.parse(text);
    const s = cleanSave(isObj(o) && o.hra === 'biela-dolina' ? o.S : o);
    return s ? { at: isNum(o.at) ? o.at : 0, S: s } : null;
  } catch (e) { return null; }
}

/* ---------- Miesta v prehliadači ---------- */

function slotRead(n) { try { const t = localStorage.getItem(slotKey(n)); return t ? parseGame(t) : null; } catch (e) { return null; } }
function slotPut(n, g) { try { localStorage.setItem(slotKey(n), JSON.stringify(g)); return true; } catch (e) { return false; } }
function slotDel(n) { try { localStorage.removeItem(slotKey(n)); } catch (e) { /* nič */ } }

/* Nahradí rozohranú hru. Tá pôvodná ostane v zálohe; keby sa nová nedala spustiť, vráti sa späť. */
function replaceGame(d) {
  const old = packGame(), wasOver = S.over, txt = JSON.stringify(old.S);
  try {
    evLive = null;
    adopt(d);
    rebuildNav();
    if (!isNum(S.money) || !RS || !isNum(RS.fair)) throw new Error('poškodená hra');
  } catch (e) {
    adopt(JSON.parse(txt)); rebuildNav();
    return false;
  }
  if (!wasOver) slotPut(SLOT_BACKUP, old);
  return true;
}

/* ---------- Kód na skopírovanie ---------- */

/* Hra sa skomprimuje, aby sa kód zmestil do správy. Starší prehliadač dostane obyčajný text. */
async function gameCode() {
  const t = JSON.stringify(packGame());
  if (typeof CompressionStream === 'undefined') return t;
  const buf = new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
  return 'BD1:' + btoa(s);
}
async function readCode(code) {
  const c = String(code).trim();
  if (!c.startsWith('BD1:')) return parseGame(c);
  if (typeof DecompressionStream === 'undefined' || c.length > GAME_MAX) return null;
  try {
    const bin = atob(c.slice(4).replace(/\s+/g, '')), buf = Uint8Array.from(bin, q => q.charCodeAt(0));
    const rd = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), dec = new TextDecoder();
    let out = '';
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      out += dec.decode(value, { stream: true });
      if (out.length > GAME_MAX) { rd.cancel(); return null; }        // malý kód sa môže rozbaliť na obrovský text
    }
    return parseGame(out);
  } catch (e) { return null; }
}
