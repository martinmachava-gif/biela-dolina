'use strict';
/* Biela dolina: rozloženie pre telefón a úzke okno. Mapa cez celú plochu, dole lišta s kartami,
   ktoré sa vysúvajú prstom, a pri stavaní pás s potvrdením. Na širokom okne sa nič z toho neukáže. */

const MQ = window.matchMedia('(max-width: 980px), (max-height: 500px)');            // rovnaké podmienky ako v style.css
const MQ_LAND = window.matchMedia('(max-height: 500px) and (min-width: 560px)');    // telefón naležato: karta je vpravo
const TOUCH = window.matchMedia('(pointer: coarse)').matches;
const compact = () => MQ.matches;
const TAP_PX = 9;                                 // prst sa pri ťuknutí o kúsok pohne
let sheet = null, sheetFull = false;              // vysunutá karta: null, 'build' alebo 'panel'
let pend = null;                                  // miesto vybrané prstom, ktoré ešte čaká na potvrdenie
let tch = null;                                   // prebiehajúci dotyk pri stavaní

/* Texty hovoria o myši; na dotykovej obrazovke o prste. */
function touchText(s) {
  if (!TOUCH) return s;
  return s.replace(' Ťahaním mapu posúvaš, kolieskom približuješ, pravým tlačidlom otáčaš.', ' Ťahaním mapu posúvaš, dvoma prstami približuješ a otáčaš.')
    .replace('Kolieskom alebo dvoma prstami', 'Dvoma prstami')
    .replace(/Ťahaj myšou/g, 'Ťahaj prstom').replace(/Klikni/g, 'Ťukni').replace(/klikni/g, 'ťukni');
}

/* ---------- Vysúvacia karta ---------- */

const SHEET_N = { resort: 'Stredisko', money: 'Financie', guests: 'Hostia', team: 'Ľudia', goals: 'Ciele' };
function sheetSet(k, full) {
  if (!compact()) k = null;
  if (k !== sheet && k === 'panel') panelDirty = true;
  sheet = k; sheetFull = !!(k && full);
  if (k) hudOpen(false);
  mobSync();
}
function sheetPeek() { if (sheet && sheetFull) { sheetFull = false; mobSync(); } }      // aby bolo vidno mapu
const panelHidden = () => compact() && sheet !== 'panel';
function hudOpen(on) {
  const h = $('hud');
  h.classList.toggle('open', on);
  $('m-more').setAttribute('aria-expanded', on);
  $('m-more').setAttribute('aria-label', on ? 'Skryť podrobnosti' : 'Počasie, reputácia a cena skipasu');
  speedOpen(false);
}
function speedOpen(on) {
  $('hud').classList.toggle('sp', on);
  $('m-speed').setAttribute('aria-expanded', on);
}
function mobSync() {
  const st = $('stage'), sp = $('sheet-size');
  st.classList.toggle('sh-build', sheet === 'build');
  st.classList.toggle('sh-panel', sheet === 'panel');
  st.classList.toggle('sh-full', sheetFull);
  st.style.removeProperty('--sh');
  $('sheet-title').textContent = sheet === 'build' ? 'Stavať' : SHEET_N[tab];
  sp.setAttribute('aria-label', sheetFull ? 'Zmenšiť kartu' : 'Zväčšiť kartu');
  for (const b of $('dock').querySelectorAll('button')) {
    const on = b.dataset.tab ? sheet === 'panel' && b.dataset.tab === tab : sheet === 'build';
    b.classList.toggle('on', on); b.setAttribute('aria-expanded', on);
  }
  mobCover();
  mobTool();
}
/* Koľko z mapy dole zakrýva karta alebo pás nástroja: o polovicu z toho sa posunie obraz aj hlásenia. */
let coverX = 0, coverY = 0;
function mobCover() {
  coverX = coverY = 0;
  if (compact()) {
    const h = $('stage').clientHeight;
    if (sheet && MQ_LAND.matches) coverX = $('sheet-head').offsetWidth;
    else if (sheet) coverY = h * 0.5;
    else if (!$('mbar').hidden) coverY = $('under').offsetHeight + 8;
  }
  $('mapframe').style.setProperty('--cover', Math.round(sheetFull && !coverX ? 44 : coverY) + 'px');
}
const viewShift = () => ({ x: coverX / 2, y: coverY / 2 });

/* ---------- Stavanie prstom ---------- */

const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
/* Čo má hráč s nástrojom práve urobiť, prípadne čo potvrdí. */
function toolStep() {
  const k = tool.kind;
  if (k === 'piste') return { s: (TOUCH ? 'Ťahaj prstom' : 'Ťahaj') + ' po svahu zhora až k dedine.' };
  if (k === 'build') {
    if (!pend) return { s: 'Ťukni na miesto, kde má stáť.' };
    const c = placeCheck(tool.type, pend.x, pend.y);
    return c.ok ? { s: 'Stojí ' + fmt(BUILDINGS[tool.type].cost) + '. Iné miesto vyberieš ťuknutím.', go: 'Postaviť' } : { s: cap1(c.msg) + '.', bad: true };
  }
  if (k === 'lift') {
    if (!liftStart) return { s: 'Ťukni na miesto dolnej stanice.' };
    if (!pend) return { s: 'Teraz ťukni na miesto hornej stanice.' };
    const c = liftCheck(tool.type, liftStart.x, liftStart.y, pend.x, pend.y);
    return c.ok ? { s: fmt(c.cost) + ', dĺžka ' + Math.round(c.len * TILE_M) + ' m. Iné miesto vyberieš ťuknutím.', go: 'Postaviť' } : { s: cap1(c.msg) + '.', bad: true };
  }
  if (k === 'doze') {
    const o = pend && tileObj[idx(pend.x, pend.y)];
    if (!o) return { s: 'Ťukni na stavbu alebo ťahaj po zjazdovke.' };
    if (o.k === 'v') return { s: 'Dedinu zbúrať nemôžeš.', bad: true };
    return { s: (o.k === 'l' ? o.o.name : BUILDINGS[o.o.type].name) + ': zbúrať a vrátiť 30 % ceny?', go: 'Zbúrať' };
  }
  return { s: '' };
}
let toolKey = '';
function mobTool() {
  const show = compact() && tool.kind !== 'select' && !sheet, bar = $('mbar'), was = bar.hidden;
  bar.hidden = !show;
  if (!show) $('under').classList.remove('info');
  if (show) {
    const st = toolStep(), a = undoLog.length > 0, key = [tool.kind, tool.type, st.s, st.go, st.bad, a].join('|');
    if (key !== toolKey) {
      toolKey = key;
      const d = toolByKind(tool.kind, tool.type);
      $('mb-name').textContent = d ? d.n : '';
      $('mb-step').textContent = st.s;
      $('mb-step').classList.toggle('bad', !!st.bad);
      $('mb-go').hidden = !st.go;
      if (st.go) $('mb-go').textContent = st.go;
      $('mb-undo').disabled = !a;
      mobCover();
    }
  }
  if (was !== bar.hidden) mobCover();
}
function pendClear() { pend = null; if (tch) tch = null; if (TOUCH || compact()) hover = null; }

/* Ťuknutie nástrojom: na telefóne sa miesto najprv ukáže a stavia sa až tlačidlom. */
function tapTool(t) {
  if (!compact()) { undoStroke++; applyTool(t, true); hover = null; return; }
  const o = tileObj[idx(t.x, t.y)];
  if (tool.kind === 'build' || (tool.kind === 'doze' && o)) { pend = hover = t; }
  else if (tool.kind === 'lift') {
    if (liftStart) pend = hover = t;
    else { applyTool(t, true); hover = null; }
  } else { pend = null; undoStroke++; applyTool(t, true); hover = null; }
  mobTool();
}
function tapConfirm() {
  if (!pend || !toolStep().go) return;
  const t = pend;
  pend = null; hover = null;
  undoStroke++;
  applyTool(t, true);
  updateHud(); updateUndo(); mobTool();
}
/* Dotyk sa rozhodne až pri pohybe alebo pustení, aby priblíženie dvoma prstami nič nepostavilo. */
function touchDown(ev) {
  if (!ev.isPrimary) { tch = null; painting = false; lastPaint = null; return; }
  if (sheet) sheetSet(null);
  hudOpen(false);
  tch = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false, t: tileAt(ev) };
  try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* nič */ }
}
/* true = pohyb už maľuje a má pokračovať ako ťahanie myšou */
function touchMove(ev) {
  if (!tch || tch.id !== ev.pointerId) return false;
  if (!tch.moved) {
    if (Math.hypot(ev.clientX - tch.x, ev.clientY - tch.y) < TAP_PX) return false;
    tch.moved = true;
    if ((tool.kind === 'piste' || tool.kind === 'doze') && tch.t) {
      pend = null; painting = true; lastPaint = tch.t; undoStroke++;
      applyTool(tch.t, tool.kind === 'piste');
    }
  }
  return painting;
}
function touchUp(ev) {
  if (!tch || tch.id !== ev.pointerId) return;
  const d = tch;
  tch = null;
  $('tip').hidden = true;
  if (painting) { hover = null; mobTool(); }
  else if (!d.moved && d.t && ev.type === 'pointerup') tapTool(d.t);
}

/* ---------- Návod ---------- */

/* Čo má svietiť, keď je pôvodný prvok schovaný v karte alebo v rozbaľovacej lište. */
function guideTarget(q) {
  if (compact()) {
    if (q.includes('"select"') && tool.kind === 'select') return null;
    if (q.startsWith('#tools') && sheet !== 'build') q = tool.kind !== 'select' ? '#mbar' : '#dock [data-sheet]';
    else if (q.startsWith('#tabs')) q = q.replace('#tabs', '#dock');
    else if (q === '.pass' && !$('hud').classList.contains('open')) q = '#m-more';
    else if (q === '#speed' && !$('hud').classList.contains('sp')) q = '#m-speed';
  }
  return document.querySelector(q);
}

/* Hľadaný nástroj môže byť v karte Stavať až nižšie. */
function toolReveal(el) {
  const box = $('tools');
  if (!compact() || !box.contains(el)) return;
  const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - 40;
}

/* ---------- Zapojenie ---------- */

function mobTick() {
  if (!compact()) return;
  const p = S.speed === 0, sp = String(S.speed || lastSpeed);
  const b = $('m-pause');
  if (b.dataset.p !== String(p)) { b.dataset.p = p; b.setAttribute('aria-label', p ? 'Spustiť čas' : 'Pozastaviť'); b.classList.toggle('on', p); }
  if ($('m-speed').dataset.v !== sp) { $('m-speed').dataset.v = sp; $('m-speed').textContent = (sp === '0.25' ? '¼' : sp) + '×'; }
  mobTool();
}

function bindSheet() {
  const head = $('sheet-head'), st = $('stage');
  let g = null;
  head.addEventListener('pointerdown', ev => {
    if (ev.button || ev.target.closest('#sheet-x') || MQ_LAND.matches) return;
    g = { id: ev.pointerId, y: ev.clientY, h: st.getBoundingClientRect().bottom - head.getBoundingClientRect().top, ly: ev.clientY, lt: performance.now(), v: 0, moved: false };
    try { head.setPointerCapture(ev.pointerId); } catch (e) { /* nič */ }
  });
  head.addEventListener('pointermove', ev => {
    if (!g || ev.pointerId !== g.id) return;
    if (!g.moved && Math.abs(ev.clientY - g.y) < 6) return;
    g.moved = true;
    const now = performance.now(), dt = now - g.lt;
    if (dt > 0) { g.v = lerp(g.v, (g.ly - ev.clientY) / dt, 0.6); g.ly = ev.clientY; g.lt = now; }
    g.now = clamp(g.h + g.y - ev.clientY, 44, st.clientHeight - 6);
    st.classList.add('drag');
    st.style.setProperty('--sh', g.now + 'px');
  });
  const end = ev => {
    if (!g || ev.pointerId !== g.id) return;
    const d = g, H0 = st.clientHeight;
    g = null;
    st.classList.remove('drag');
    if (!d.moved) { if (ev.type === 'pointerup' && !ev.target.closest('button')) sheetSet(sheet, !sheetFull); return; }
    const v = performance.now() - d.lt > 120 ? 0 : d.v, h = d.now + v * 160;       // rýchle potiahnutie dobehne
    sheetSet(h < H0 * 0.3 ? null : sheet, h > H0 * 0.72);
  };
  head.addEventListener('pointerup', end);
  head.addEventListener('pointercancel', end);
  $('sheet-size').addEventListener('click', () => sheetSet(sheet, !sheetFull));
  $('sheet-x').addEventListener('click', () => sheetSet(null));
}

function bindMobile() {
  bindSheet();
  $('dock').addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.sheet) { sheetSet(sheet === 'build' ? null : 'build'); return; }
    const same = sheet === 'panel' && tab === b.dataset.tab;
    setTab(b.dataset.tab);
    $('panel').scrollTop = 0;
    sheetSet(same ? null : 'panel', sheet === 'panel' && sheetFull);
  });
  $('tools').addEventListener('click', ev => { const b = ev.target.closest('.tool'); if (b && b._def) sheetSet(null); });
  $('m-pause').addEventListener('click', () => { setSpeed(S.speed > 0 ? 0 : lastSpeed); mobTick(); });
  $('m-speed').addEventListener('click', () => { const on = !$('hud').classList.contains('sp'); hudOpen(false); speedOpen(on); });
  $('m-more').addEventListener('click', () => hudOpen(!$('hud').classList.contains('open')));
  $('speed').addEventListener('click', () => { speedOpen(false); mobTick(); });
  $('mb-info').addEventListener('click', () => {
    const on = $('under').classList.toggle('info');
    $('mb-info').setAttribute('aria-expanded', on);
    mobCover();
  });
  $('mb-go').addEventListener('click', tapConfirm);
  $('mb-undo').addEventListener('click', () => { pendClear(); doUndo(); mobTool(); });
  $('mb-x').addEventListener('click', () => { liftStart = null; setTool(toolByKind('select')); });
  cv.addEventListener('pointerdown', () => { if (compact()) hudOpen(false); });
  const re = () => { if (!compact()) { sheet = null; sheetFull = false; hudOpen(false); pendClear(); } mobSync(); resize(); };
  MQ.addEventListener('change', re);
  MQ_LAND.addEventListener('change', re);
  window.addEventListener('resize', mobCover);
  mobSync();
  if (compact() && MODE3D) { cam3D('home'); Object.assign(camNow, cam); }
}
