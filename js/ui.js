'use strict';
/* Biela dolina: ovládanie, panely, okná a hlavná slučka. */

let tool = { kind: 'select' }, liftStart = null, hover = null, sel = null;
let modalOpen = false, tab = 'resort', painting = false, lastPaint = null;
const SPEEDS = [0.25, 1, 4, 12, 40];           // násobky základnej rýchlosti
let lastSpeed = 1, started = false, lastT = 0, hudT = 0, lastWarn = '', lastWarnT = 0;

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const signed = n => (n >= 0 ? '+' : '−') + fmt(Math.abs(n));
const nf = n => Math.round(n).toLocaleString('sk-SK');
const km = tiles => (tiles * TILE_M / 1000).toFixed(1).replace('.', ',') + ' km';
const temp = t => (t < 0 ? '−' + Math.abs(t) : t) + ' °C';
const clockStr = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');

/* ---------- Hlásenia ---------- */

function toast(text, kind) {
  const now = performance.now();
  if (text === lastWarn && now - lastWarnT < 1500) return;
  lastWarn = text; lastWarnT = now;
  const box = $('toasts'), el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.remove(), 4200);
}
function logMsg(text) {
  S.log.unshift(dateStr(calDay()) + ': ' + text);
  if (S.log.length > 8) S.log.length = 8;
  panelDirty = true;
}

notify = (kind, p) => {
  if (kind === 'event') { showEvent(p); return; }
  if (kind === 'evresult') { toast(p.text, p.good > 0 ? 'good' : p.good < 0 ? 'warn' : ''); logMsg(p.text); return; }
  if (kind === 'avalanche') { avShow(p); return; }
  if (kind === 'avauto') { toast((p.k ? 'Horská služba odstrelila sneh, svah sa otvorí o 11:00.' : 'Horská služba dnes zavrela ohrozené zjazdovky.'), 'warn'); logMsg(p.k ? 'Odstrel lavíny' : 'Zjazdovky zavreté pre lavíny'); return; }
  if (kind === 'warn') toast(p, 'warn');
  else if (kind === 'info') toast(p);
  else if (kind === 'medal') {
    panelDirty = true; logMsg(MEDAL_F[p.i] + ' medaila: ' + MEDALS[S.mt][p.i].t);
    if (!p.first) toast(MEDAL_F[p.i] + ' medaila aj v tejto hre: ' + MEDALS[S.mt][p.i].t + '.', 'good');
  } else if (kind === 'goal') {
    toast('Cieľ splnený: ' + p.t + (p.r ? '. Odmena ' + fmt(p.r) + '.' : '.'), 'good');
    logMsg('Splnený cieľ „' + p.t + '“');
  } else if (kind === 'day') {
    const y = S.yesterday;
    toast(dateStr(y.day) + ': ' + y.vis + ' hostí, ' + (p.profit >= 0 ? 'zisk ' : 'strata ') + fmt(Math.abs(p.profit)), p.profit >= 0 ? 'good' : 'warn');
    dayNotes();
  } else if (kind === 'break') {
    const msg = p.name + ' má poruchu. Oprava stojí ' + fmt(LIFT_TYPES[p.type].repair) + ' a potrvá asi do ' + clockStr(S.clock + p._broken) + '.';
    toast(msg, 'warn'); logMsg(msg);
  } else if (kind === 'night') {
    const msg = 'Začína večerné lyžovanie: čaká sa ' + p + ' hostí, lístok za ' + fmt(nightPrice()) + '.';
    toast(msg, 'good'); logMsg(msg);
  } else if (kind === 'nonight') {
    const msg = 'Večerné lyžovanie sa nekoná: od lanovky pri dedine nevedie osvetlená zjazdovka až dolu.';
    toast(msg, 'warn'); logMsg(msg);
  } else if (kind === 'staff' || kind === 'rival') {
    toast(p.t, p.good > 0 ? 'good' : 'warn'); logMsg(p.t);
  } else if (kind === 'village') {
    toast(p.t, 'good'); logMsg(p.t); staticDirty = true;
  } else if (kind === 'proj') {
    const msg = PROJ[p.k].n + ': ' + PROJ[p.k].st[p.i].n.toLowerCase() + ', hotové.';
    toast(msg, 'good'); logMsg(msg); staticDirty = true;
  } else if (kind === 'upgraded') {
    const msg = p.l.name + ': hotové, ' + p.n.toLowerCase() + '.';
    toast(msg, 'good'); logMsg(msg);
  } else if (kind === 'fixed') {
    toast(p.name + ' opäť jazdí.', 'good');
  } else if (kind === 'debt') {
    const msg = 'Dlh v pokladni prekročil ' + fmt(ECON.debtLimit) + '. Ak ho do ' + p + (p === 1 ? ' dňa' : ' dní') + ' nezrazíš, banka stredisko zavrie.';
    toast(msg, 'warn'); logMsg(msg);
  } else if (kind === 'season') showSeason(p);
  else if (kind === 'summer') showSummerEnd(p);
  else if (kind === 'gameover') showGameOver();
};

function dayNotes() {
  const t = S.today;
  if (t.closed) {
    const q = snState(), msg = q && q.cut && !q.k ? snTitle(q) : 'Dnes je zatvorené: od dediny nevedie žiadna funkčná lanovka so zjazdovkou.';
    toast(msg, 'warn'); logMsg(msg);
  }
  const sn = snMorning();
  if (sn && !(t.closed && sn.cut && !sn.k)) { toast(snTitle(sn) + ' Čo s tým, nájdeš v karte Stredisko.', 'warn'); logMsg(snTitle(sn)); }
  if (t.parkFull) logMsg('Parkovisko je plné, časť hostí sa otočila.');
  if (MODE3D && rdRace()) toast('Dnes sú preteky. V karte Stredisko sa môžeš prihlásiť ako predjazdec.', 'good');
  if (S.money < 0 && S.money >= -ECON.debtLimit) toast('Pokladňa je v mínuse. Banka si z neho účtuje 0,3 % denne.', 'warn');
}

/* ---------- Nástroje ---------- */

const PISTE_HINT = 'Ťahaj myšou po svahu. Zjazdovka musí začínať pri hornej stanici a viesť stále dolu až do žltého rámu pri dedine alebo pri dolnej stanici. Bodky ukazujú náročnosť terénu, lúka stojí 150 €, les 320 € a skaly 520 € za diel.';

function toolDefs() {
  const groups = [
    {
      g: 'Nástroje', items: [
        { kind: 'select', n: 'Výber', c: MODE3D ? 'hostia, stavby, posun mapy' : 'podrobnosti stavby', ico: '<i class="chip select"></i>', d: MODE3D ? 'Klikni na hosťa, lanovku alebo budovu a v karte Stredisko uvidíš podrobnosti. Ťahaním mapu posúvaš, kolieskom približuješ, pravým tlačidlom otáčaš.' : 'Klikni na lanovku alebo budovu a v karte Stredisko uvidíš podrobnosti.' },
        { kind: 'doze', n: 'Búranie', c: 'vráti 30 % ceny', ico: '<i class="chip doze"></i>', d: 'Klikni na budovu alebo stanicu lanovky, prípadne ťahaj po zjazdovke. Za stavby sa vráti 30 % ceny.' }
      ]
    },
    { g: 'Svah', items: [{ kind: 'piste', n: 'Zjazdovka', c: 'od ' + fmt(Math.round(150 * digK() / 10) * 10) + ' za diel', ico: '<i class="chip piste"></i>', d: PISTE_HINT }] },
    { g: 'Lanovky', items: [] },
    { g: 'Budovy', items: [] },
    { g: 'Na leto', items: [] }
  ];
  for (const [type, T] of Object.entries(LIFT_TYPES)) {
    groups[2].items.push({
      kind: 'lift', type, n: T.name, c: 'od ' + fmt(liftCost(T, 3)),
      ico: `<i class="chip lift" style="background:${T.color}"></i>`,
      d: `${TECH[type].full}${TECH[type].code ? ' (' + TECH[type].code + ')' : ''}. ${T.desc} Najprv klikni na miesto dolnej stanice, potom na miesto hornej. Dolná stanica patrí do žltého kruhu pri dedine alebo na koniec zjazdovky. Stojí ${fmt(T.base)} a ${fmt(T.perTile)} za každý diel dĺžky, najviac ${T.maxLen * TILE_M} m. Prevádzka ${fmt(T.upkeep)} denne.`
    });
  }
  for (const [type, B] of Object.entries(BUILDINGS)) {
    groups[B.su ? 4 : 3].items.push({
      kind: 'build', type, n: B.name, c: fmt(B.cost), ico: 'canvas',
      d: B.desc + (B.upkeep ? ' Prevádzka ' + fmt(B.upkeep) + ' denne' + (B.su ? ', v zime nič.' : '.') : '')
    });
  }
  return groups;
}

/* Na inej hore stojí lanovka aj zjazdovka inak, ceny v ponuke sa preto obnovia bez prestavby tlačidiel. */
function toolPrices() {
  const fresh = toolDefs().flatMap(g => g.items);
  for (const b of $('tools').querySelectorAll('.tool')) {
    const it = b._def, f = it && (it.kind === 'lift' || it.kind === 'piste') && fresh.find(q => q.kind === it.kind && q.type === it.type);
    if (f) { it.c = f.c; it.d = f.d; b.querySelector('.ct').textContent = f.c; }
  }
}
function buildTools() {
  const nav = $('tools');
  nav.innerHTML = '';
  const defs = toolDefs();
  for (const g of defs) {
    const h = document.createElement('h2');
    h.textContent = g.g;
    nav.appendChild(h);
    for (const it of g.items) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tool';
      b.dataset.kind = it.kind; if (it.type) b.dataset.type = it.type;
      b.innerHTML = `<span class="ico">${it.ico === 'canvas' ? '' : it.ico}</span><span><span class="nm">${esc(it.n)}</span><span class="ct">${esc(it.c)}</span></span>`;
      if (it.ico === 'canvas') {
        const c = document.createElement('canvas');
        c.width = 60; c.height = 60;
        drawBuilding(c.getContext('2d'), it.type, 30, it.type === 'hotel' ? 56 : 50, 50);
        b.querySelector('.ico').appendChild(c);
      }
      b.addEventListener('click', () => setTool(it));
      b._def = it;
      nav.appendChild(b);
    }
    if (g === defs[0]) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tool'; b.id = 'btn-undo'; b.title = 'Ctrl+Z alebo Cmd+Z';
      b.innerHTML = '<span class="ico"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M5 9h9a5 5 0 0 1 0 10H8M9 4.500 4.500 9 9 13.500" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span><span class="nm">Krok späť</span><span class="ct"></span></span>';
      b.addEventListener('click', doUndo);
      nav.appendChild(b);
    }
  }
  updateUndo();
  setTool(toolDefs()[0].items[0]);
}

function setTool(it) {
  tool = { kind: it.kind, type: it.type };
  if (MODE3D && R3.eye && it.kind !== 'select') { sel = null; eyeOff(false); }
  liftStart = null; pendClear();
  for (const b of $('tools').querySelectorAll('.tool')) {
    b.classList.toggle('on', b.dataset.kind === it.kind && (b.dataset.type || '') === (it.type || ''));
  }
  $('hint').innerHTML = `<b>${esc(it.n)}.</b> ${esc(touchText(it.d))}`;
  cv.style.cursor = it.kind === 'select' ? 'pointer' : 'crosshair';
  mobTool();
}
function toolByKind(kind, type) {
  for (const b of $('tools').querySelectorAll('.tool')) if (b.dataset.kind === kind && (!type || b.dataset.type === type)) return b._def;
  return null;
}

/* ---------- Mapa: myš a dotyk ---------- */

function tileAt(ev) {
  if (MODE3D) return ((tool.kind === 'select' || tool.kind === 'doze') && pickObj3D(ev)) || pick3D(ev);
  const r = cv.getBoundingClientRect();
  const x = Math.floor((ev.clientX - r.left) / r.width * W), y = Math.floor((ev.clientY - r.top) / r.height * H);
  return inMap(x, y) ? { x, y } : null;
}

/* 3D: klik nástrojom Výber vyberie hosťa, inak stavbu na dlaždici. */
function selectAt3D(ev) {
  const w = pickStaff3D(ev), wd = pickD, near = pickGuest3D(ev), gd = pickD;
  if (w && !(near && gd < wd)) { selectStaff(w, false); return; }
  const gr = pickGroomer3D(ev);
  if (gr >= 0) { selectGroomer(gr); return; }
  const g = pickGuest3D(ev);
  if (g) { selectGuest(g); return; }
  const p = !pickObj3D(ev) && pickProj3D(ev);
  if (p) { projOpen = p; sel = null; setTab('goals'); sheetSet('panel'); return; }
  const t = tileAt(ev);
  if (t) applyTool(t, true);
}

function applyTool(t, isDown) {
  const i = idx(t.x, t.y);
  switch (tool.kind) {
    case 'select':
      if (!isDown) return;
      sel = tileObj[i] && tileObj[i].k !== 'v' ? { k: tileObj[i].k, o: tileObj[i].o } : null;
      if (sel) setTab('resort');
      sheetSet(sel ? 'panel' : null);
      panelDirty = true;
      break;
    case 'piste':
      if (isDown && tileObj[i]) toast('Tu už niečo stojí. Zjazdovku veď okolo.', 'warn');
      paintPiste(t.x, t.y);
      break;
    case 'doze': {
      const what = demolishAt(t.x, t.y, !isDown);
      if (what && what !== 'piste') { sel = null; panelDirty = true; }
      break;
    }
    case 'lift':
      if (!isDown) return;
      if (!liftStart) {
        if (tileObj[i]) { toast('Miesto je obsadené, vyber inú dlaždicu.', 'warn'); return; }
        liftStart = t;
      } else {
        const chk = liftCheck(tool.type, liftStart.x, liftStart.y, t.x, t.y);
        if (!chk.ok) { toast('Lanovka sa nedá postaviť: ' + chk.msg + '.', 'warn'); return; }
        const l = buildLift(tool.type, liftStart.x, liftStart.y, t.x, t.y);
        liftStart = null;
        if (l) { toast(l.name + ' stojí. Teraz k nej priveď zjazdovku.', 'good'); sel = { k: 'l', o: l }; }
      }
      break;
    case 'build': {
      if (!isDown) return;
      const chk = placeCheck(tool.type, t.x, t.y);
      if (!chk.ok) { toast(BUILDINGS[tool.type].name + ': ' + chk.msg + '.', 'warn'); return; }
      const b = placeBuilding(tool.type, t.x, t.y);
      if (b && isPark(b)) {
        rebuildNav();
        toast(b._why === 'path' ? 'Snowpark stojí, ale nikto sa doň nedostane. Musí nad ním stáť lanovka a dolu z neho pokračovať zjazdovka.' : b._why === 'snow' ? 'Snowpark stojí. Otvorí sa, keď bude na svahu aspoň ' + PARK.snow[0] + ' cm snehu.' : 'Snowpark stojí. Prví jazdci prídu zajtra.', b._why ? 'warn' : 'good');
        sel = { k: 'b', o: b };
      }
      break;
    }
  }
}

function updateTip(ev) {
  const tip = $('tip');
  if (!hover || modalOpen) { tip.hidden = true; return; }
  const i = idx(hover.x, hover.y), o = tileObj[i];
  let h = '';
  if (tool.kind === 'piste') {
    h = S.piste[i] ? 'zjazdovka' : o ? 'obsadené' : fmt(pisteCost(i)) + ' · ' + DIFFN[diff[i]] + ', sklon ' + Math.round(slopeP[i]) + ' % · ' + ['lúka', 'les', 'skaly'][terr[i]];
  } else if (tool.kind === 'lift' || tool.kind === 'build') {
    h = elevM(i) + ' m n. m.';
  } else {
    if (o && o.k === 'l') h = o.o.name; else if (o && o.k === 'b') h = BUILDINGS[o.o.type].name; else if (o && o.k === 'v') h = 'Dedina';
    h += (h ? ' · ' : '') + elevM(i) + ' m n. m.' + (S.su ? '' : ' · sneh ' + Math.round(snowDepth(i)) + ' cm');
    if (S.piste[i]) h += ' · ' + DIFFN[diff[i]] + ' zjazdovka, sklon ' + Math.round(slopeP[i]) + ' %' + (openT[i] ? '' : ', zatvorená');
  }
  if (mapLayer === 'use') h += ' · priemerne ' + heatUseAt(i).toLocaleString('sk-SK', { maximumFractionDigits: 2 }) + ' ľudí';
  else if (mapLayer === 'mood' && Math.abs(heatMood[i]) >= 0.5) h += ' · nálada ' + (heatMood[i] > 0 ? '+' : '−') + Math.round(Math.abs(heatMood[i]));
  else if (mapLayer === 'cover') { const sn = tileCovered('delo', i), li = tileCovered('svetlo', i); h += ' · ' + (sn && li ? 'delo aj svetlo' : sn ? 'v dosahu dela' : li ? 'osvetlené' : 'bez pokrytia'); }
  else if (mapLayer === 'aval') h += ' · lavíny ' + Math.max(1, avDeg[i]) + '. stupeň' + (avSrc[i] === 1 ? ', môže sa tu odtrhnúť' : avSrc[i] === 2 ? ', zabezpečené' : '');
  if (tool.kind === 'build' && tool.type === 'zabrana' && !o && !S.piste[i]) h += ' · zabezpečí ' + dielov(avGain(hover.x, hover.y));
  if (avBury[i] && S.piste[i]) h += ' · zasypané lavínou';
  tip.textContent = h;
  tip.hidden = false;
  const fr = $('mapframe').getBoundingClientRect();
  const x = ev.clientX - fr.left, y = ev.clientY - fr.top;
  tip.style.left = Math.min(x, fr.width - tip.offsetWidth - 20) + 'px';
  tip.style.top = Math.min(y, fr.height - 44) + 'px';
}

function bindMap() {
  cv.addEventListener('pointerdown', ev => {
    if (ev.button === 2) { if (!MODE3D) cancelTool(); return; }
    if (ev.pointerType === 'touch' && tool.kind !== 'select') { touchDown(ev); return; }
    /* v 3D pravé tlačidlo otáča kameru a nástroj Výber mapu posúva; to rieši render3d.js */
    if (MODE3D && (ev.button !== 0 || tool.kind === 'select' || (ev.pointerType === 'touch' && !ev.isPrimary))) return;
    const t = tileAt(ev);
    if (!t) return;
    if (compact() && tool.kind !== 'select') { if (sheet) sheetSet(null); if (tool.kind !== 'piste') { tapTool(t); return; } }
    hover = t; painting = true; lastPaint = t; undoStroke++;
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* nič */ }
    applyTool(t, true);
  });
  cv.addEventListener('pointermove', ev => {
    if (ev.pointerType === 'touch' && !touchMove(ev)) return;
    if (pend) return;                             // vybrané miesto čaká na potvrdenie
    if (MODE3D && R3.eye) { hover = null; $('tip').hidden = true; return; }
    const t = tileAt(ev);
    hover = t;
    if (t && painting && (tool.kind === 'piste' || tool.kind === 'doze') && lastPaint && (t.x !== lastPaint.x || t.y !== lastPaint.y)) {
      const n = Math.max(Math.abs(t.x - lastPaint.x), Math.abs(t.y - lastPaint.y));
      for (let k = 1; k <= n; k++) {
        applyTool({ x: Math.round(lerp(lastPaint.x, t.x, k / n)), y: Math.round(lerp(lastPaint.y, t.y, k / n)) }, false);
      }
      lastPaint = t;
    }
    updateTip(ev);
  });
  const end = ev => { if (ev.pointerType === 'touch') touchUp(ev); painting = false; lastPaint = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', () => { if (!painting && !pend) hover = null; $('tip').hidden = true; });
  cv.addEventListener('contextmenu', ev => ev.preventDefault());
}

function cancelTool() {
  if (sheet) { sheetSet(null); return; }
  if (liftStart || pend) { liftStart = null; pendClear(); mobTool(); return; }
  setTool(toolByKind('select'));
}

/* ---------- Horná lišta ---------- */

const LEGENDS = {
  snow: ['linear-gradient(90deg,#e23d4e 0%,#f29614 17%,#46c684 39%,#3684fa 100%)', ['0', MIN_SNOW + ' cm', '35 cm', '90 cm'], [0, 17, 39, 100],
    'Hĺbka snehu. Pod ' + MIN_SNOW + ' cm sa zjazdovka zatvorí, od 35 cm je sneh výborný. Červené šrafovanie ukazuje, kde sa svah podľa predpovede zavrie, žltý krúžok miesto pre snežné delo.'],
  use: ['linear-gradient(90deg,#46c684,#ffcd28 45%,#e83c3c)', ['málo', 'plno'], [0, 100],
    'Kde sa dnes hostia zdržiavali: jazda po zjazdovke aj státie v rade pri lanovke.'],
  mood: ['linear-gradient(90deg,#eb3c3c,rgba(235,60,60,.15) 48%,rgba(60,190,120,.15) 52%,#3cbe78)', ['kazí náladu', 'teší'], [0, 100],
    'Kde dnes hostia náladu strácali a kde získavali. Radosť z jazdy sa ráta zjazdovke, ktorou prešli.'],
  cover: `<div class="lsw"><span><i style="background:#46aaff"></i>zasnežuje delo</span><span><i style="background:#ffcd3c"></i>svieti stožiar</span><span><i style="background:#50cd82"></i>oboje</span><span><i style="background:#243046"></i>zjazdovka bez pokrytia</span></div>
    <p>Dosah snežných diel a osvetlenia. Zjazdovky sú vyfarbené sýtejšie než okolie.</p>`,
  aval: `<div class="lsw">${AV_N.slice(1).map((n, k) => `<span><i style="background:rgb(${AV_C[k + 1].join()})"></i>${k + 1} ${n}</span>`).join('')}<span><i class="tri"></i>môže sa odtrhnúť</span><span><i style="background:#3cc88c;border-radius:50%"></i>zabezpečené</span></div>
    <p>Dnešné lavínové nebezpečenstvo. Od 3. stupňa treba zjazdovku zavrieť, odstreliť sneh alebo riskovať.</p>`
};
function setLayer(v) {
  mapLayer = v;
  for (const b of $('layers').querySelectorAll('button')) { const on = b.dataset.layer === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
  const el = $('legend'), L = LEGENDS[v];
  el.hidden = !L;
  if (typeof L === 'string') el.innerHTML = L;
  else if (L) {
    el.innerHTML = `<div class="lbar" style="background:${L[0]}"></div>
      <div class="lticks">${L[1].map((t, k) => `<span style="left:${L[2][k]}%" class="${L[2][k] === 0 ? 'l' : L[2][k] === 100 ? 'r' : ''}">${t}</span>`).join('')}</div>
      <p>${L[3]}</p>`;
  }
}
function setSpeed(v) {
  if (v > 0) lastSpeed = v;
  S.speed = v;
  for (const b of $('speed').querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.speed) === v);
}
function changePrice(d) {
  S.price = clamp(S.price + d, 1, 150);
  panelDirty = true;
  updateHud();
}

function updateHud() {
  const t = S.today, w = S.weather, su = S.su, dow = (su ? su.d : S.day) % 7;
  const m = $('h-money');
  m.textContent = fmt(S.money);
  m.classList.toggle('neg', S.money < 0);
  $('h-delta').textContent = 'dnes ' + signed(sumVals(t.inc) - sumVals(t.exp));
  $('h-season').textContent = su ? 'Leto po ' + (S.season - 1) + '. sezóne · deň ' + (su.d + 1) + ' zo ' + SUMMER_DAYS : 'Sezóna ' + S.season + ' · deň ' + (S.day + 1) + ' zo ' + SEASON_DAYS;
  $('h-date').textContent = dateStr(calDay());
  for (const k of ['snow', 'aval']) {
    const b = document.querySelector(`[data-layer="${k}"]`);
    if (b.hidden !== !!su) { b.hidden = !!su; if (su && mapLayer === k) setLayer(''); }
  }
  $('h-pname').textContent = su ? 'Letný lístok' : 'Denný skipas';
  $('h-clock').textContent = clockStr(S.clock);
  $('h-daynote').textContent = su ? (dow <= 1 ? 'víkend' : 'letné prázdniny') : S.day >= 23 && S.day <= 36 ? 'sviatky' : S.day >= 76 && S.day <= 90 ? 'jarné prázdniny' : dow <= 1 ? 'víkend' : 'pracovný deň';
  $('h-wname').textContent = WEATHER[w.type].n;
  $('h-temp').textContent = temp(w.temp);
  $('h-snow').textContent = su ? 'svahy sú zelené' : 'sneh v údolí ' + Math.round(S.snow * 0.38) + ' cm';
  $('h-vis').textContent = skiers.length;
  $('h-vis2').textContent = 'dnes ' + t.vis + ' z ' + ((t.expected || 0) + (t.nightExp || 0));
  $('h-rep').textContent = Math.round(S.rep);
  const pips = $('h-pips').children, on = Math.round(S.rep / 20);
  for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < on);
  $('h-price').textContent = fmt(S.price);
}

/* ---------- Bočný panel ---------- */

const OPINIONS = {
  queue: ['Rady na lanovky sú pridlhé.', -1],
  hungry: ['Nebolo sa kde najesť.', -1],
  full: ['V bufete nebolo miesto.', -1],
  rentprice: ['Požičovňa je pridrahá.', -1],
  foodprice: ['Jedlo je tu pridrahé.', -1],
  foodcheap: ['Dobre a lacno som sa najedol.', 1],
  price: ['Lístok je pridrahý.', -1],
  cheap: ['Lístok je za dobrú cenu.', 1],
  hard: ['Pre začiatočníka sú zjazdovky priťažké.', -1],
  boring: ['Chýbajú náročnejšie zjazdovky.', -1],
  snow: ['Na svahu je málo snehu.', -1],
  groom: ['Zjazdovky sú rozbité, chýba ratrak.', -1],
  nobase: ['Do dediny sa nedalo zlyžovať.', -1],
  nolift: ['Nebolo sa čím vyviezť hore.', -1],
  broken: ['Uviazol som na pokazenej lanovke.', -1],
  nobike: ['Nebolo si kde požičať bicykel.', -1],
  fullfun: ['Na atrakcii bolo plno.', -1],
  noview: ['Chýba tu vyhliadka.', -1],
  nokids: ['Pre deti tu nič nie je.', -1],
  parkgood: ['Taký dobrý park som ešte nejazdil.', 1],
  parkbad: ['Skoky v parku sú rozbité.', -1],
  parkway: ['Zjazdovka pre začiatočníkov vedie cez snowpark.', -1],
  happy: ['Skvelý deň na svahu!', 1]
};
const INC_N = { ticket: 'Skipasy a lístky', bike: 'Požičané bicykle', fun: 'Vstupné na atrakcie', night: 'Večerné lístky', food: 'Občerstvenie', rental: 'Požičovňa', school: 'Lyžiarska škola', hotel: 'Hotel', pvrchol: 'Biely štít', pvlak: 'Lístky na vlak', pkupele: 'Horské kúpele', pdedina: 'Centrum dediny', rival: RIVAL, event: 'Udalosti' };
const EXP_N = { event: 'Udalosti', light: 'Osvetlenie zjazdoviek', lifts: 'Lanovky', buildings: 'Budovy', pistes: 'Zjazdovky a chodníky', admin: 'Správa strediska', staff: 'Zamestnanci', pvrchol: 'Biely štít', pvlak: 'Železnica', pkupele: 'Horské kúpele', pdedina: 'Centrum dediny', goods: 'Suroviny do bufetov', repairs: 'Opravy porúch', snow: 'Zasnežovanie', interest: 'Úroky', marketing: 'Reklama' };

const workDay = l => l.work.done - (S.season - 1) * SEASON_DAYS - (S.off || 0);       // deň sezóny, keď lanovka pôjde s vylepšením

/* Modernizácia v karte lanovky: zoznam, rozbalená položka ukáže účinky a objednávku. */
let upOpen = null;
function upEffects(l, k) {
  const a = liftT(l), b = liftT({ type: l.type, up: (l.up || []).concat(k) }), out = [], cap = T => Math.round(T.group / (T.interval * (1 - 0.035 * crew('vlekar'))) * 60);
  if (cap(b) !== cap(a)) out.push(['Kapacita', cap(a) + ' → ' + cap(b) + ' ľudí za hodinu']);
  if (b.speed !== a.speed) out.push(['Jazda hore', '−' + Math.round((1 - a.speed / b.speed) * 100) + ' % času']);
  if (b.comfort > a.comfort) out.push(['Pohodlie', b.cover && !a.cover ? 'lepšie, v zlom počasí výrazne' : 'lepšie']);
  if (b.risk < a.risk) out.push(['Poruchy', 'o ' + Math.round((1 - b.risk / a.risk) * 100) + ' % menej']);
  if (b.upkeep !== a.upkeep) out.push(['Prevádzka', (b.upkeep > a.upkeep ? '+' : '−') + fmt(Math.abs(b.upkeep - a.upkeep)) + ' denne']);
  return out.map(q => `<div class="row"><span>${q[0]}</span><span>${q[1]}</span></div>`).join('');
}
function upWhen(l, k) {
  const n = LIFT_UPS[l.type][k].days, only = l._acc && nodeLifts(0).length === 1 && nodeLifts(0)[0] === l;
  if (S.su) return 'V lete to montéri stihnú cez noc.';
  if (S.day + 1 >= SEASON_DAYS) return 'Práce prebehnú v lete.';
  if (!n) return 'Montáž prebehne cez noc, zajtra ráno to už pôjde.';
  return `Od zajtra bude lanovka ${evDays(n)} stáť.` + (only ? ' Z dediny však nejde žiadna iná, takže stredisko bude dovtedy bez hostí.' : '');
}
function upsHtml(l) {
  const U = LIFT_UPS[l.type], rows = Object.keys(U).map(k => {
    const c = upCheck(l, k), on = upOpen === k && !c.done;
    if (c.done) return `<div class="up done"><span>${U[k].n}</span><span>hotové</span></div>`;
    if (l.work && l.work.k === k) return `<div class="up"><span>${U[k].n}</span><span>${S.su ? 'od zajtra' : S.season === l.work.s && workDay(l) < SEASON_DAYS ? 'od ' + dateStr(workDay(l)) : 'cez leto'}</span></div>`;
    return `<button type="button" class="up" data-act="up-open" data-k="${k}" aria-expanded="${on}"><span>${U[k].n}</span><span class="cost">${fmt(c.cost)}</span></button>` +
      (on ? `<div class="upbox"><p class="note">${U[k].d}</p>${upEffects(l, k)}<p class="note">${c.ok || c.msg === 'chýbajú peniaze' ? upWhen(l, k) : ''}</p>
        <div class="btns"><button type="button" class="btn primary" data-act="up-buy" data-k="${k}"${c.ok ? '' : ' disabled'}>${c.ok ? 'Objednať za ' + fmt(c.cost) : c.msg.charAt(0).toUpperCase() + c.msg.slice(1)}</button></div></div>` : '');
  });
  return `<h5>Modernizácia</h5><div class="ups">${rows.join('')}</div>`;
}

function liftStatus(l) {
  if (l.work && l.work.on) return 'prestavba do ' + dateStr(workDay(l) - 1);
  if (suIdle(l)) return 'v lete stojí';
  if (!l.open) return 'zatvorená';
  if (l._broken > 0) return 'porucha do ' + clockStr(S.clock + l._broken);
  if (nightNow && !l._usable) return 'večer stojí, zjazd nie je osvetlený';
  if ((evBlack || S.av.hit.length) && !l._acc && NB.some(([dx, dy]) => inMap(l.x2 + dx, l.y2 + dy) && S.piste[idx(l.x2 + dx, l.y2 + dy)])) return 'zavreté pre lavíny';
  if (!l._routes.length) return 'bez zjazdovky';
  if (!l._usable) return 'zjazd nikam nevedie';
  if (!l._acc) return 'hostia sa k nej nedostanú';
  return 'v rade ' + l._queue.length + ' · ' + l._rides + ' jázd';
}
const liftBad = l => l.open && !suIdle(l) && (!l._usable || !l._acc || l._broken > 0);
function nodeName(id) {
  if (id === 0) return 'do dediny';
  const l = liftById(id);
  return l ? 'k stanici ' + l.name : '';
}

const NAMES = ['Jana', 'Peter', 'Zuzana', 'Martin', 'Katarína', 'Tomáš', 'Mária', 'Michal', 'Lucia', 'Marek', 'Petra', 'Lukáš', 'Eva', 'Andrej', 'Monika', 'Juraj',
  'Veronika', 'Filip', 'Lenka', 'Adam', 'Simona', 'Samuel', 'Michaela', 'Matej', 'Barbora', 'Dominik', 'Natália', 'Jozef', 'Kristína', 'Pavol', 'Ivana', 'Ján'];
const guestName = g => NAMES[(g.nm || 0) % NAMES.length];
const guestAge = g => 9 + Math.floor((g.nm || 0) / 37) % 58;
function guestState(g) {
  const ln = l => (l ? l.name : 'lanovku');
  if (g.st === 'queue') { const k = g.lift._queue.indexOf(g); return 'čaká v rade na ' + ln(g.lift) + (k >= 0 ? ', ' + (k + 1) + '. z ' + g.lift._queue.length : '') + (g.wait > 1 ? ', už ' + Math.round(g.wait) + ' min' : ''); }
  if (g.st === 'ride') return 'vezie sa hore: ' + ln(g.lift);
  if (g.st === 'fun') return g.arg.type === 'vyhliadka' ? 'pozerá sa z vyhliadky' : 'lezie v lanovom centre';
  if (g.st === 'ski' && g.k) return (g.k === 'bic' ? 'jazdí na bicykli po ' : 'schádza pešo po ') + ['modrej', 'červenej', 'čiernej'][diff[g.cur] || 0] + ' zjazdovke';
  if (g.st === 'ski' && g.pb) return g.pi > 0 ? 'skáče v snowparku' : 'ide do snowparku';
  if (g.st === 'ski') return (g.bd ? 'jazdí na snouborde po ' : 'lyžuje po ') + ['modrej', 'červenej', 'čiernej'][diff[g.cur] || 0] + ' zjazdovke';
  if (g.st === 'eat') return 'je na jedle';
  if (g.st === 'peak') return (g.k ? 'schádza zo štítu po ' : 'lyžuje zo štítu po ') + ['modrej', 'červenej', 'čiernej'][g.pr] + ' zjazdovke';
  if (g.st === 'hut') return 'sedí v chate pod štítom';
  if (g.then === 'peak') return 'prestupuje na kabínku Biely štít';
  if (g.then === 'pback') return 'vracia sa zo štítu na hlavný kopec';
  if (g.then === 'queue') return 'ide k lanovke ' + ln(liftById(g.arg));
  if (g.then === 'eat') return 'ide sa najesť';
  if (g.then === 'fun') return g.arg.type === 'vyhliadka' ? 'ide na vyhliadku' : 'ide do lanového centra';
  return g.leave || S.clock >= liftCloseT() ? 'odchádza domov' : 'ide pešo';
}
const TOWNS = ['Bratislavy', 'Košíc', 'Žiliny', 'Banskej Bystrice', 'Nitry', 'Trnavy', 'Prešova', 'Martina', 'Popradu', 'Trenčína', 'Zvolena', 'Ružomberka',
  'Liptovského Mikuláša', 'Brna', 'Ostravy', 'Krakova', 'Budapešti', 'Viedne'];
const guestTown = g => TOWNS[Math.floor((g.nm || 0) / 7) % TOWNS.length];
const guestWith = g => (guestAge(g) < 16 ? 's rodičmi' : ['na vlastnú päsť', 'vo dvojici', 's rodinou', 's kamarátmi', 's deťmi'][Math.floor((g.nm || 0) / 113) % 5]);
const fem = g => /a$/.test(guestName(g));                    // ženské mená v zozname sa končia na a
const adj = (g, stem) => stem + (fem(g) ? 'á' : 'ý');
const MOOD_N = {
  price: 'Cena lístka', ride: 'Jazdy na svahu', novel: 'Nové zjazdovky', stit: 'Biely štít', town: 'Centrum dediny', safe: 'Horská služba', lift: 'Pohodlie lanoviek', queue: 'Čakanie v radoch', broken: 'Porucha lanovky',
  food: 'Jedlo', foodprice: 'Drahé jedlo', full: 'Plný bufet', hungry: 'Hlad', rental: 'Cena požičovne', school: 'Lekcia lyžovania',
  nobase: 'Pešo do dediny', nolift: 'Nedalo sa vyviezť hore', night: 'Večerná atmosféra', hike: 'Cesta dolu pešo', bike: 'Jazda na bicykli', peak: 'Výhľad zhora', view: 'Vyhliadka', ropes: 'Lanové centrum', nobike: 'Vypredaná požičovňa bicyklov', nokids: 'Nič pre deti',
  park: 'Snowpark', parkway: 'Cesta cez snowpark', parkhurt: 'Úraz v snowparku', snow: 'Málo snehu', groom: 'Neupravené zjazdovky', event: 'Dnešná udalosť'
};
function moodWord(g) {
  const v = g.sat;
  return v >= 80 ? adj(g, 'nadšen') : v >= 65 ? adj(g, 'spokojn') : v >= 45 ? 'v pohode' : v >= 25 ? adj(g, 'nespokojn') : adj(g, 'nahnevan');
}
function moodHtml(g) {
  const v = Math.round(clamp(g.sat, 0, 100));
  return `<div class="moodline"><b>${v} zo 100</b><span>${moodWord(g)}</span></div>
    <div class="moodbar"><i class="${v >= 65 ? 'hi' : v >= 45 ? 'mid' : 'lo'}" style="width:${v}%"></i></div>`;
}
function whyHtml(g) {
  const ks = Object.keys(g.mf).filter(k => MOOD_N[k] && Math.abs(g.mf[k]) >= 0.5).sort((a, b) => Math.abs(g.mf[b]) - Math.abs(g.mf[a]));
  if (!ks.length) return '<p class="note">Zatiaľ nič výrazné. Každý hosť začína deň na 50 bodoch.</p>';
  return ks.map(k => {
    const x = Math.round(g.mf[k]);
    return `<div class="why ${x >= 0 ? 'plus' : 'minus'}"><span>${MOOD_N[k]}</span><b>${x >= 0 ? '+' : '−'}${Math.abs(x)}</b></div>`;
  }).join('') + '<p class="note">Každý hosť začína deň na 50 bodoch.</p>';
}
function verdict(g) {
  const v = g.sat;
  return v >= 75 ? 'Odíde ' + adj(g, 'nadšen') + ' a stredisko odporučí ďalej.' : v >= 55 ? 'Odíde ' + adj(g, 'spokojn') + '.'
    : v >= 35 ? 'Odíde s rozpakmi.' : 'Odíde ' + adj(g, 'nahnevan') + ' a reputácii uškodí.';
}
function spendHtml(g) {
  const sp = g.sp, rows = [[g.k ? 'Letný lístok' : g.eve && !sp.night ? 'Večerný lístok' : 'Skipas', sp.ticket]];
  if (sp.bike) rows.push(['Požičaný bicykel', sp.bike]);
  if (sp.fun) rows.push(['Atrakcie', sp.fun]);
  if (sp.night) rows.push(['Večerný lístok', sp.night]);
  if (sp.rental) rows.push(['Požičovňa', sp.rental]);
  if (sp.school) rows.push(['Lekcia lyžovania', sp.school]);
  if (sp.food) rows.push(['Jedlo (' + g.meals + '×)', sp.food]);
  if (sp.peak) rows.push(['Príplatok na štít', sp.peak]);
  if (g.hg) rows.push(g.hg === 2 ? ['Noc v kúpeľoch', PJ.bedRate[pN('kupele')]] : ['Noc v hoteli', svcPrice('hotel')]);
  const sum = rows.reduce((a, r) => a + r[1], 0);
  return rows.map(r => `<div class="row"><span>${r[0]}</span><span>${fmt(r[1])}</span></div>`).join('') +
    `<div class="row"><span><b>Spolu</b></span><span><b>${fmt(sum)}</b></span></div>`;
}
function saysHtml(g) {
  const said = Object.keys(g.cm).filter(k => OPINIONS[k]);
  if (!said.length) return '<p class="note">Zatiaľ nič nepovedal' + (fem(g) ? 'a' : '') + '.</p>';
  return said.map(k => `<div class="say${OPINIONS[k][1] > 0 ? ' plus' : ''}">„${esc(OPINIONS[k][0])}“</div>`).join('');
}
function guestCard(g) {
  const fav = VAL[g.skill].indexOf(Math.max(...VAL[g.skill]));
  return `<div class="card">
    <h4><i class="jacket" style="background:${JACKETS[g.ci]}"></i>${esc(guestName(g))}, ${guestAge(g)} rokov</h4>
    <p class="note">Z ${guestTown(g)}, ${guestWith(g)}. ${g.hg === 2 ? 'Býva v kúpeľoch' : g.hg ? 'Býva v hoteli' : byTrain(g) ? 'Príchod vlakom' : 'Príchod autom'}, na svahu od ${clockStr(g.t0)}.</p>
    ${g.k ? `<div class="row"><span>Je tu</span><span>${SU_KINDS[g.k]}</span></div>` : ''}
    ${g.k ? (g.k === 'bic' ? `<div class="row"><span>Jazdí</span><span>${['prvú sezónu', 'bežne', 'výborne'][g.skill]}</span></div>` : '') : `<div class="row"><span>${g.bd ? 'Na snouborde' : 'Lyžuje'}</span><span>${['prvú sezónu', 'bežne', 'výborne'][g.skill]}</span></div>`}
    ${g.fs ? '<div class="row"><span>Hlavný cieľ</span><span>snowpark</span></div>' : ''}
    ${g.k && g.k !== 'bic' ? '' : `<div class="row"><span>Najradšej má</span><span>${['modré', 'červené', 'čierne'][fav]} zjazdovky</span></div>`}
    <div class="row"><span>Práve</span><span data-live="g-state"></span></div>
    ${MODE3D ? `<div class="seg two" role="group" aria-label="Pohľad na hosťa">
      <button type="button" data-act="g-eye" data-v="1" class="${R3.eye === g ? 'on' : ''}" aria-pressed="${R3.eye === g}">Očami hosťa</button>
      <button type="button" data-act="g-eye" data-v="0" class="${R3.eye === g ? '' : 'on'}" aria-pressed="${R3.eye !== g}">Zhora</button>
    </div>` : ''}
    <h5>Nálada</h5>
    <div data-live="g-mood" data-html></div>
    <div data-live="g-why" data-html></div>
    <p class="note" data-live="g-verdict"></p>
    <h5>Deň na svahu</h5>
    <div class="row"><span>${g.k && g.k !== 'bic' ? 'Zostupy' : 'Jazdy'}</span><span data-live="g-runs"></span></div>
    <div class="row"><span>V radoch spolu</span><span data-live="g-wait"></span></div>
    <div class="row"><span>Sily</span><span data-live="g-energy"></span></div>
    <div class="row"><span>Hlad</span><span data-live="g-hunger"></span></div>
    <div class="row"><span>Plán</span><span data-live="g-plan"></span></div>
    <h5>Útrata v stredisku</h5>
    <div data-live="g-spend" data-html></div>
    <h5>Čo hovorí</h5>
    <div data-live="g-says" data-html></div>
    ${MODE3D && R3.eye === g ? '<p class="note">Ťahaním sa obzeráš, kolieskom približuješ. Klik na iného hosťa ťa prenesie k nemu.</p>' : '<p class="note">Kamera hosťa sleduje, kým mapu neposunieš.</p>'}
    <div class="btns">
      <button type="button" class="btn" data-act="g-worst">Najnespokojnejší hosť</button>
      <button type="button" class="btn" data-act="g-best">Najspokojnejší hosť</button>
      <button type="button" class="btn" data-act="unsel">Zrušiť výber</button>
    </div>
  </div>`;
}
function villageText() {
  const n = vilNow(), g = VGROW[n];
  if (!g) return 'plne rozrastená';
  return S.rep >= g.rep ? 'rastie' : 'porastie pri reputácii ' + g.rep;
}
/* Pohľad očami hosťa. Klik na človeka vedie vždy do jeho očí, na pohľad zhora sa prepína v karte. */
let eyeSpeed = 0, eyeTo = 1;
function eyeSet(on) {
  if (on) { if (sel && sel.k === 'g') { eyeOn(sel.o); sheetSet(null); } } else eyeOff(true);
  panelDirty = true;
}
/* Zavolá 3D scéna pri vstupe aj odchode. Zrýchlený čas sa na jazdu spomalí a potom vráti. */
function eyeUi() {
  const on = !!R3.eye;
  $('mapframe').classList.toggle('eye', on);
  $('eyebar').hidden = !on;
  hover = null; $('tip').hidden = true; panelDirty = true;
  if (on) {
    const cab = R3.eye.gr != null, me = !!R3.eye.me;
    if (!cab) cabWait = -1;
    const to = cab || me ? 0.25 : 1;
    if (me && !S.speed) setSpeed(to);
    if (S.speed > to) { eyeSpeed = eyeSpeed || S.speed; setSpeed(to); } else if (eyeSpeed && S.speed === eyeTo && to > eyeTo) setSpeed(to);
    eyeTo = to;
    $('eye-next').textContent = me ? 'Znova' : cab ? 'Pozrieť dozadu' : 'Iný hosť';
    eyeTick();
  } else { if (eyeSpeed && S.speed === eyeTo) setSpeed(eyeSpeed); eyeSpeed = 0; cabWait = -1; }
}
function eyeTick() {
  if (MODE3D && !R3.eye && cabWait >= 0 && !modalOpen) {
    const g = R3.groomers[cabWait];
    if (!g || S.su || R3.tour.length < 2) { cabWait = -1; panelDirty = true; } else if (g.moving) selectGroomer(cabWait);
  }
  if (!MODE3D || !R3.eye) return;
  $('eye-take').hidden = !(R3.eye.st === 'ski' && !R3.eye.k && !S.su);
  if (R3.eye.me) { runBar(); return; }
  const g = R3.eye, cab = g.gr != null, n = cab ? groomerName(g.gr) : g.role ? S.team.who[g.role].n + ', horská služba' : guestName(g) + ', ' + guestAge(g) + ' rokov', s = cab ? groomerState(g.gr) : g.role ? 'hliadkuje na zjazdovkách' : guestState(g);
  if ($('eye-name').textContent !== n) $('eye-name').textContent = n;
  if ($('eye-state').textContent !== s) $('eye-state').textContent = s;
}
/* Ratrak: v prvom sedí ratrakista z tímu. Do kabíny sa dá sadnúť len počas večernej úpravy. */
function groomerName(i) {
  const p = !i && S.team && S.team.who.ratrak;
  return (R3.groomers.length > 1 ? 'Ratrak ' + (i + 1) : 'Ratrak') + (p && !crewAway(p) ? ', ' + p.n : '');
}
function groomerState(i) {
  const q = R3.groomers[i] && R3.groomers[i].g.position, t = q ? idx(clamp(Math.floor(q.x), 0, W - 1), clamp(Math.floor(q.z), 0, H - 1)) : 0, m = Math.max(1, Math.round(dayEndT() - S.clock));
  return 'upravuje ' + ['modrú', 'červenú', 'čiernu'][diff[t] || 0] + ' zjazdovku, ešte ' + m + ' min';
}
function selectGroomer(i) {
  const g = R3.groomers[i];
  if (!g || R3.tour.length < 2) { toast('Ratraky nemajú čo upravovať, žiadna zjazdovka nie je otvorená.'); return; }
  if (!g.moving) {
    cabWait = cabWait === i ? -1 : i; panelDirty = true;
    if (cabWait >= 0) toast('Miesto v kabíne máš. Keď ratraky po zatvorení lanoviek vyrazia, pohľad sa prepne sám.', 'good');
    return;
  }
  cabWait = i;
  sel = { k: 'b', o: g.b };
  eyeOn({ gr: i });
  setTab('resort');
  sheetSet(null);
}
/* ---------- Vlastná jazda ---------- */

const secs = t => t.toFixed(2).replace('.', ',') + ' s';
const runName = c => { const l = liftById(c.l); return (l ? l.name + ', ' : '') + runTo(c); };
const runTo = c => (c.to === c.l ? 'späť k nástupisku' : nodeName(c.to));
const runDots = c => ['blue', 'red', 'black'].map((k, i) => (c.by[i] ? `<i class="jacket" style="background:var(--${k})"></i>` : '')).join('');
function runRow(c, name, free) {
  const b = rdBest(c), at = `data-act="run" data-id="${c.l}" data-to="${c.to}"`;
  return `<div class="runrow"><div>${runDots(c)}${esc(name)}<small>${km(c.len)} · ${b == null ? 'ešte bez času' : 'tvoj čas ' + secs(b)}</small></div>
    ${free ? `<button type="button" class="btn" ${at} data-v="0">Voľne</button>` : ''}<button type="button" class="btn primary" ${at} data-v="1">Slalom</button></div>`;
}
function runRows(l) {
  if (!MODE3D || S.su) return '';
  const cs = l._routes.map(r => rdCourse(l, r.to)).filter(Boolean);
  return cs.length ? `<h5>Zlyžovať sám</h5>${cs.map(c => runRow(c, runTo(c), true)).join('')}` : '';
}
function runSection() {
  if (!MODE3D || S.su) return '';
  const cs = S.lifts.map(l => l._routes.map(r => rdCourse(l, r.to)).filter(Boolean).sort((a, b) => b.len - a.len)[0]).filter(Boolean);      // od každej lanovky tá najdlhšia
  if (!cs.length) return '';
  cs.sort((a, b) => b.len - a.len);
  const race = rdRace(), hard = cs.slice().sort((a, b) => b.by[1] + 2 * b.by[2] - a.by[1] - 2 * a.by[2])[0];
  return `<section><h3>Vlastná jazda</h3>
    ${race ? `<p class="note"><b>Dnes sú preteky.</b> Trať pred nimi skúša predjazdec a môžeš ním byť ty. Dobrý čas zdvihne reputáciu, pokazená jazda nič nepokazí. Máš jeden pokus.</p>
    <div class="btns"><button type="button" class="btn primary" data-act="run" data-id="${hard.l}" data-to="${hard.to}" data-v="1" data-fore="1">Ísť ako predjazdec</button></div>` : ''}
    ${cs.slice(0, 4).map(c => runRow(c, runName(c), false)).join('')}
    ${parkRows()}
    <div class="row"><span>Súper z tvojej najlepšej jazdy</span><span></span></div>
    <div class="seg two" role="group" aria-label="Súper vo vlastnej jazde">${[['Ukázať', 0], ['Skryť', 1]].map(([t, v]) => `<button type="button" data-act="run-rival" data-v="${v}" class="${v === (S.rd.hide ? 1 : 0) ? 'on' : ''}" aria-pressed="${v === (S.rd.hide ? 1 : 0)}">${t}</button>`).join('')}</div>
    <p class="note">Priesvitný lyžiar zopakuje jazdu, ktorou máš rekord. Pri staršom rekorde sa objaví, až keď ho prekonáš.</p>
    <p class="note">Slalom ide na čas, za vynechanú bránku sú ${RD.miss} s navyše. Ďalšie trate a voľnú jazdu nájdeš v karte lanovky.</p></section>`;
}
/* ---------- Snowpark ---------- */

function parkRunBtn(b, cls) { return MODE3D && parkCourse(b) ? `<button type="button" class="btn ${cls}" data-act="park-run" data-id="${b.id}">Zaskákať si</button>` : ''; }
const pts = n => n.toLocaleString('sk-SK') + (n === 1 ? ' bod' : n > 1 && n < 5 ? ' body' : ' bodov');
function parkCard(b) {
  const bad = parkUpBad(b), jumps = PARK.plan[b.lv - 1].filter(k => typeof k === 'number').length, lv = PARK.shape[b.mn], c = Math.round(b.c), y = b.prev;
  return `<div class="card${b._why ? ' alert' : ''}">
    <h4>${parks().length > 1 ? esc(bName(b)) : 'Snowpark'}</h4>
    <p class="sub">${PARK.n[b.lv - 1]} · ${jumps} ${jumps === 1 ? 'skok' : 'skoky'}, ${b.ln.length - 1 - jumps} boxy a zábradlia · ${km(b.ln.length - 1)}</p>
    ${b._why ? `<p class="note"><b>${PARK_WHY[b._why]}</b>${b._why === 'snow' ? ` Treba ${PARK.snow[b.lv - 1]} cm, najslabšie miesto má ${Math.round(b._low)} cm. Pomôže snežné delo.` : ''}</p>` : ''}
    <h5>Stav prekážok</h5>
    <div class="moodline"><b data-live="sp-c"></b><span>${c >= 75 ? 'ako nové' : c >= 50 ? 'dobré' : c >= 30 ? 'rozbité' : 'nebezpečné'}</span></div>
    <div class="moodbar"><i class="${c >= 65 ? 'hi' : c >= 45 ? 'mid' : 'lo'}" style="width:${c}%"></i></div>
    <h5>Nočná úprava</h5>
    <div class="seg" role="group" aria-label="Nočná úprava parku">
      ${PARK.shape.map((q, k) => `<button type="button" data-act="park-shape" data-v="${k}" class="${k === b.mn ? 'on' : ''}" aria-pressed="${k === b.mn}">${q.n}</button>`).join('')}
    </div>
    <p class="note">${lv.d}${lv.c ? ' Stojí ' + fmt(lv.c * b.lv) + ' denne.' : ''}${lv.c && !RS.groomers ? ' <b>Bez ratraku zvládnu ľudia len polovicu práce.</b>' : ''}</p>
    <h5>Dnes</h5>
    <div class="row"><span>Jazdci v stredisku</span><span data-live="sp-g"></span></div>
    <div class="row"><span>Jazdy parkom</span><span data-live="sp-n"></span></div>
    ${y ? `<div class="row"><span>Včera</span><span>${y.n} jázd</span></div>` : ''}
    <div class="row"><span>Úrazy dnes</span><span data-live="sp-h"></span></div>
    <div class="row"><span>Prevádzka</span><span>${S.su ? '' : '−'}${fmt(bUpkeep(b))}</span></div>
    <p class="note">Park nemá vlastný vstup. Zarába tým, že priláka jazdcov, ktorí si kúpia skipas a jedlo.</p>
    ${S.su ? '' : `<h5>Rozšírenie</h5>${b.lv >= 3 ? '<p class="note">Park je najväčší, aký sa dá postaviť.</p>' : `
    <p class="note">${PARK.n[b.lv]} park má ${PARK.seg[b.lv]} prekážok s väčšími skokmi a priláka viac jazdcov. Potrebuje ${PARK.snow[b.lv]} cm snehu.${bad && bad !== 'chýbajú peniaze' ? ' <b>Teraz sa nedá: ' + bad + '.</b>' : ''}</p>
    <div class="btns"><button type="button" class="btn" data-act="park-up" ${bad ? 'disabled' : ''}>Rozšíriť za ${fmt(PARK.up[b.lv])}</button></div>`}`}
    ${MODE3D && !S.su ? `<h5>Vlastná jazda</h5><div class="row"><span>Tvoj rekord</span><span>${b.rec ? pts(b.rec.p) : 'ešte žiadny'}</span></div>` : ''}
    <div class="btns">${parkRunBtn(b, 'primary')}<button type="button" class="btn" data-act="toggle-b">${b.off ? 'Otvoriť' : 'Zavrieť'}</button><button type="button" class="btn" data-act="tech">O zariadení</button><button type="button" class="btn" data-act="demolish-sel">Zbúrať</button></div>
  </div>`;
}
const parkRows = () => parks().filter(b => parkCourse(b)).map(b => `<div class="runrow"><div><i class="jacket" style="background:#8a5cf0"></i>${esc(parks().length > 1 ? bName(b) : 'Snowpark')}<small>${b.ln.length - 1} prekážok · ${b.rec ? 'tvoj rekord ' + pts(b.rec.p) : 'ešte bez rekordu'}</small></div>${parkRunBtn(b, 'primary')}</div>`).join('');

let runFore = false, runEndT = 0, runLive = '';
function runGo(c, slalom, fore, at) {
  if (!c) { toast('Táto zjazdovka je teraz zavretá.', 'warn'); return; }
  if (avNews || (S.av && S.av.fall)) { toast('Počkaj, kým na svahu dosadne lavína.', 'warn'); return; }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();      // inak by medzerník stláčal tlačidlo
  if (tool.kind !== 'select') cancelTool();
  sel = null; runFore = !!fore && rdRace(); runEndT = 0;
  myRun = rdStart(c, slalom, at, runObstacles(), parkAllFeats());
  runBuild(myRun);
  eyeOn({ me: 1 });
  $('mapframe').classList.add('run');
  $('runend').hidden = true; $('runhud').hidden = false; $('eyebar').hidden = false;
  sheetSet(null);
  if (compact()) hudOpen(false);
  runHud();
}
function runAgain() {
  const r = myRun;
  if (!r) return;
  if (runFore && r.st !== 'count' && r.st !== 'done') { toast('Predjazdec má len jeden pokus. Dokonči jazdu.', 'warn'); return; }
  runGo(r.c, r.slalom, false, r.from);
}
/* Prevezme riadenie od hosťa, v ktorého očiach hráč práve je. */
function runTake() {
  const g = R3.eye;
  if (!g || g.st !== 'ski' || g.k) return;
  const c = { l: Math.floor((g.rk || 0) / 1000), to: g.to, L: [[g.x, g.y]], gates: [], len: 0, by: [0, 0, 0], h: g._yaw || 0 }, at = { x: g._wx, z: g._wz, h: g._yaw || 0 };
  runGo(c, false, false, at);
  myRun.from = at;
}
/* Zavolá 3D scéna, keď pohľad z vlastnej jazdy končí. */
function runClear() {
  if (!myRun) return;
  if (runFore && (myRun.st === 'go' || myRun.st === 'done') && myRun.t > 0.5) { S.rd.fore = evDay(); toast('Trať za teba vyskúšal iný predjazdec.'); }      // jeden pokus, aj keď ho vzdá
  myRun = null; runFore = false;
  runWipe();
  $('mapframe').classList.remove('run');
  $('runend').hidden = true; $('runhud').hidden = true; $('runmsg').textContent = '';
  panelDirty = true;
}
/* Kým hráč jazdí, stredisko ide najviac štvrtinovým tempom a deň sa mu neskončí pod lyžami. */
function runHold(gm) {
  if (!myRun) return gm;
  gm = Math.min(gm, 0.04);
  return S.clock + gm > (S.clock < LIFT_CLOSE ? LIFT_CLOSE : dayEndT()) - 0.5 ? 0 : gm;
}
function runTick(dt) {
  const r = myRun, stop = modalOpen || S.speed === 0;
  if (!stop && runReady()) {
    const inp = runInput(), who = runPeople(r), n = Math.max(1, Math.ceil(dt * 60));
    for (let i = 0; i < n && r.st !== 'done'; i++) rdTick(r, inp, dt / n, who);
    if (r.st === 'done') { if (!runEndT) runEndT = performance.now(); for (let i = 0; i < n; i++) rdTick(r, inp, dt / n); }
  }
  runHud(stop);
  if (runEndT && $('runend').hidden && performance.now() - runEndT > 900) runResult();
}
function runHud(stop) {
  const r = myRun, put = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  if (r.c.park) {
    const p = r.pts;
    put('run-t', p.toLocaleString('sk-SK') + ' b.');
    let i = 0;
    for (const f of r.feats) if (r.c.park.ln[f.i] === idx(Math.floor(f.x), Math.floor(f.z)) && featAt(f, r.x, r.z).p > 0.9) i = Math.max(i, f.i + 1);
    put('run-g', r.st === 'done' || i >= r.c.n ? 'v cieli' : 'prekážka ' + (i + 1) + ' z ' + r.c.n);
  } else put('run-t', rdTime(r).toFixed(1).replace('.', ',') + ' s');
  if (!r.c.park) put('run-g', !r.slalom ? 'voľná jazda' : r.st === 'done' ? 'v cieli' : r.gi < r.gates.length ? 'bránka ' + (r.gi + 1) + ' z ' + r.gates.length : 'do cieľa!');
  put('run-v', Math.round(r.v * RD.kmh) + ' km/h');
  const d = rdGap(r);
  put('run-d', d == null ? (r.c.park && r.ghost ? 'rekord ' + r.ghost.p.toLocaleString('sk-SK') : '') : (d > 0.049 ? '+' : d < -0.049 ? '−' : '') + Math.abs(d).toFixed(1).replace('.', ',') + ' s');
  $('run-d').className = d == null ? '' : d > 0.049 ? 'behind' : d < -0.049 ? 'ahead' : '';
  put('runmsg', stop && !modalOpen ? 'Pauza' : r.st === 'count' ? String(Math.max(1, Math.ceil(r.wait / RD.count * 3))) : r.air ? airText(r) : r.st === 'done' && !$('runend').hidden ? '' : r.msgT > 0 ? r.msg : r.st === 'done' ? '' : r.lost ? 'Vráť sa k bránke' : r.off ? 'Hlboký sneh' : '');
}
const airText = r => { const n = Math.round(Math.abs(r.sp) * 180 / Math.PI / 10) * 10; return (n >= 40 ? n + '°' : '') + (r.air.grab >= RP.grab ? ' grab' : ''); };
function runBar() {
  const r = myRun, put = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
  if (!r) return;
  put('eye-name', r.c.park ? 'Snowpark' : r.slalom ? (runFore ? 'Predjazdec' : 'Slalom') : 'Voľná jazda');
  const touch = matchMedia('(pointer: coarse)').matches;
  put('eye-state', r.c.park ? (touch ? 'Vo vzduchu: strana točí, obe sú grab' : 'Vo vzduchu: A D točí, W alebo S je grab') : touch ? 'Drž ľavú alebo pravú stranu, obe brzdia' : 'Šípky alebo A D zatáčajú, W zrýchli, S brzdí');
}
function runResult() {
  const r = myRun, box = $('runend'), row = (a, b) => `<div class="row"><span>${a}</span><span>${b}</span></div>`;
  let h;
  if (r.c.park) {
    const q = parkFinish(r);
    h = `<h3>${q.best ? (q.prev == null ? 'Prvý rekord v parku' : 'Nový rekord!') : 'Koniec parku'}</h3><div class="big">${pts(q.p)}</div>
      ${row('Vydarené prekážky', r.tricks + ' z ' + r.c.n)}
      ${r.bestT.p ? row('Najlepší trik', r.bestT.n + ' · ' + r.bestT.p) : ''}
      ${q.prev == null ? '' : row(q.best ? 'Doterajší rekord' : 'Tvoj rekord', pts(q.prev))}
      ${row('Domáci jazdec', pts(q.goal))}
      ${r.falls ? row('Pády', r.falls) : ''}
      <p class="note">${q.p >= q.goal ? 'Lepšie než domáci. V parku sa o tebe bude hovoriť.' : r.falls ? 'Rotáciu dokonči na násobok 180°, inak je z dopadu pád.' : 'Skús na väčšom skoku celú otočku a k nej grab. Opakovaný trik má menej bodov.'}</p>`;
    saveLocal();
  } else if (r.slalom) {
    const loss = rdLoss(r), q = rdFinish(r, runFore), d = q.t - q.par;
    h = `<h3>${q.best ? (q.prev == null ? 'Prvý čas na tejto trati' : 'Nový najlepší čas!') : 'V cieli'}</h3><div class="big">${secs(q.t)}</div>
      ${r.miss ? row('Vynechané bránky', r.miss + ' · +' + r.miss * RD.miss + ' s') : row('Bránky', 'všetky')}
      ${q.prev == null ? '' : row(q.best ? 'Doteraz najlepší' : 'Tvoj najlepší čas', secs(q.prev))}
      ${loss && !q.best ? row('Najviac stratené', (loss.i < r.gates.length ? 'pri bránke ' + (loss.i + 1) : 'pred cieľom') + ' · +' + secs(loss.d)) : ''}
      ${row('Čas inštruktora', secs(q.par))}
      ${row('Najvyššia rýchlosť', Math.round(r.top * RD.kmh) + ' km/h')}
      <p class="note">${q.fore || (d <= 0 ? 'Rýchlejšie než inštruktor. Klobúk dole!' : d < q.par * 0.1 ? 'Na inštruktora chýba už len kúsok.' : r.falls ? 'Bez pádu to bude oveľa rýchlejšie.' : 'V priamych úsekoch choď do zjazdového postoja a do bránok zatáčaj skôr.')}</p>`;
    runFore = false;
    saveLocal();
  } else {
    h = `<h3>Dolu si v poriadku</h3><div class="big">${secs(r.t)}</div>${row('Najvyššia rýchlosť', Math.round(r.top * RD.kmh) + ' km/h')}${row('Pády', r.falls || 'žiadne')}`;
  }
  box.innerHTML = h + '<div class="btns"><button type="button" class="btn primary" data-run="again">Znova</button><button type="button" class="btn" data-run="off">Späť na mapu</button></div>';
  box.hidden = false; $('eyebar').hidden = true;
  panelDirty = true;
}
function eyeNext() {
  if (myRun) { runAgain(); return; }
  if (R3.eye && R3.eye.gr != null) { $('eye-next').textContent = eyeBack() ? 'Pozrieť dopredu' : 'Pozrieť dozadu'; return; }
  const a = skiers.filter(k => k !== R3.eye && k._on), b = a.filter(k => k.st === 'ski'), c = b.length ? b : a;
  if (c.length) selectGuest(c[Math.floor(Math.random() * c.length)]); else toast('Na svahu teraz nikto iný nie je.');
}
function selectGuest(g) {
  sel = { k: 'g', o: g };
  if (MODE3D) eyeOn(g);
  setTab('resort');
  sheetSet(MODE3D ? null : 'panel');
  panelDirty = true;
}
/* Zamestnanec na mape: kamera ide za ním a v karte Ľudia sa ukáže jeho kartička. */
function selectStaff(r, fromPanel) {
  const o = R3.staff[r];
  if (!o || !o._on) { toast('Teraz má voľno. V práci je od rána do zatvorenia lanoviek.'); return; }
  if (r === 'zachranar' && !fromPanel && !S.su) { sel = null; teamShow = r; eyeOn(o); setTab('team'); sheetSet(null); return; }
  sel = null; R3.follow = o;
  focus3D(o._wx, o._wz, 6);
  if (fromPanel) { sheetPeek(); return; }
  teamShow = r;
  setTab('team');
  sheetSet('panel');
}
let teamShow = null;
function extremeGuest(sign) {
  let best = null;
  for (const k of skiers) if (k.st !== 'gone' && (!best || (k.sat - best.sat) * sign > 0)) best = k;
  if (best) selectGuest(best); else toast('Na svahu práve nikto nie je.');
}

const INC_KEY = { pozicovna: 'rental', skola: 'school', hotel: 'hotel' };
const mins = m => (m < 10 ? (Math.round(m * 10) / 10).toLocaleString('sk-SK') : Math.round(m)) + ' min';
const bName = b => BUILDINGS[b.type].name + ' ' + (S.buildings.filter(o => o.type === b.type).indexOf(b) + 1);
const eur = n => n.toLocaleString('sk-SK', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';
function foodCard(b) {
  const B = BUILDINGS[b.type], lv = foodLevel(b), pl = b.pl == null ? 1 : b.pl, y = b.prev, tt = b.tot;
  return `<div class="card${b.off ? ' alert' : ''}">
    <h4>${esc(bName(b))}</h4>
    <p class="sub">${TECH[b.type].full}</p>
    <p class="note">${esc(B.desc)}</p>
    <h5>Ceny jedla</h5>
    <div class="seg" role="group" aria-label="Ceny jedla">
      ${FOOD_LEVELS.map((f, k) => `<button type="button" data-act="food-level" data-v="${k}" class="${k === pl ? 'on' : ''}" aria-pressed="${k === pl}">${f.n}</button>`).join('')}
    </div>
    <p class="note">Jedlo za ${eur(foodPrice(b))}, suroviny naň stoja ${eur(foodGoods(b))}. ${lv.d}</p>
    <h5>Dnes</h5>
    <div class="row"><span>Práve vnútri</span><span data-live="b-now"></span></div>
    <div class="row"><span>Obslúžení hostia</span><span data-live="b-n"></span></div>
    <div class="row"><span>Tržba</span><span data-live="b-inc"></span></div>
    <div class="row"><span>Suroviny</span><span data-live="b-goods"></span></div>
    <div class="row"><span>Prevádzka</span><span>−${fmt(bUpkeep(b))}</span></div>
    <div class="row"><span><b>Zisk zatiaľ</b></span><span data-live="b-profit"></span></div>
    <div class="row"><span>Odišli, lebo bolo plno</span><span data-live="b-full"></span></div>
    <h5>Predtým</h5>
    ${y ? `<div class="row"><span>Včera</span><span>${y.n} hostí · ${signed(y.profit)}</span></div>` : '<div class="row"><span>Včera</span><span>ešte nič</span></div>'}
    ${tt ? `<div class="row"><span>Spolu za ${tt.days} ${tt.days === 1 ? 'deň' : tt.days < 5 ? 'dni' : 'dní'}</span><span>${tt.n.toLocaleString('sk-SK')} hostí · ${signed(tt.profit)}</span></div>` : ''}
    ${b.lock ? `<p class="note"><b>${esc(b.lock)}</b> Otvorí sa sama.</p>` : ''}
    ${b.off ? '<p class="note">Prevádzka je zatvorená. Neobslúži nikoho a platíš za ňu 30 % bežných nákladov.</p>' : ''}
    <div class="btns">
      <button type="button" class="btn" data-act="toggle-b">${b.off ? 'Otvoriť' : 'Zavrieť'}</button>
      <button type="button" class="btn" data-act="tech">O zariadení</button>
      <button type="button" class="btn" data-act="demolish-sel">Zbúrať</button>
    </div>
  </div>`;
}
function foodRowText(b) {
  if (b.off) return 'zatvorené';
  const d = bDay(b);
  return 'dnes ' + d.n + ' hostí · ' + signed(bProfit(b, d));
}

function selCard() {
  if (!sel) return '';
  if (sel.k === 'g') {
    if (!skiers.includes(sel.o) || sel.o.st === 'gone') { sel = null; return ''; }
    return guestCard(sel.o);
  }
  if (sel.k === 'l') {
    const l = sel.o, T = liftT(l), Tc = liftSpec(l);
    if (!S.lifts.includes(l)) { sel = null; return ''; }
    let note = '';
    if (suIdle(l)) note = 'Vlek v lete stojí a nič nestojí. Turistov a cyklistov vyvezie len sedačka alebo kabínka.';
    else if (l._broken > 0) note = 'Technici opravujú poruchu. Hostia na lanovke visia a hnevajú sa, rad sa rozišiel inam. Dôkladnejšia údržba poruchy obmedzí.';
    else if (l.open && !l._routes.length) note = 'Od hornej stanice nevedie dolu žiadna otvorená zjazdovka. Nakresli ju tak, aby sa dotýkala hornej stanice a končila pri dedine alebo pri niektorej dolnej stanici.';
    else if (l.open && !l._usable) note = 'Zjazdovka od hornej stanice končí pri lanovke, ktorá nefunguje.';
    else if (l.open && !l._acc) note = 'K dolnej stanici sa hostia nedostanú. Musí stáť do ' + BASE_REACH * TILE_M + ' m od dediny alebo tam, kde končí zjazdovka od inej lanovky.';
    const routes = l._routes.map(r => `${nodeName(r.to)} (${km(r.len)})`).filter(Boolean).join(', ');
    return `<div class="card${note ? ' alert' : ''}">
      <h4>${esc(l.name)}</h4>
      <p class="sub">${Tc.full}${Tc.code ? ' · ' + Tc.code : ''}</p>
      <div class="row"><span>Šikmá dĺžka</span><span>${nf(liftTech(l).len)} m</span></div>
      <div class="row"><span>Prevýšenie</span><span>${liftTech(l).dh} m</span></div>
      <div class="row"><span>Horná stanica</span><span>${nf(liftTech(l).hi)} m n. m.</span></div>
      <div class="row"><span>Kapacita</span><span>${nf(liftPerHour(l))} ľudí za hodinu</span></div>
      <div class="row"><span>Prevádzka</span><span>${fmt(suIdle(l) ? 0 : T.upkeep * (S.su ? SU.lift : 1))} denne</span></div>
      <div class="row"><span>Stav</span><span data-live="sel"></span></div>
      <h5>Rad</h5>
      <div class="row"><span>Čaká teraz</span><span data-live="l-q"></span></div>
      <div class="qchart" data-live="l-qh" data-html aria-hidden="true"></div>
      <div class="qaxis"><span>8:00</span><span>12:00</span><span>16:00</span><span>20:00</span></div>
      <div class="row"><span>Odišli pre dlhý rad</span><span data-live="l-balk"></span></div>
      <h5>Dnes</h5>
      <div class="row"><span>Prepravení hostia</span><span data-live="l-rides"></span></div>
      <div class="row"><span>Vyťaženie</span><span data-live="l-load"></span></div>
      <div class="row"><span>Čakanie priemerne</span><span data-live="l-wait"></span></div>
      <div class="row"><span>Čakanie najdlhšie</span><span data-live="l-wmax"></span></div>
      <div class="row"><span>Najdlhší rad</span><span data-live="l-qmax"></span></div>
      ${l.prev ? `<h5>Predtým</h5><div class="row"><span>Včera</span><span>${l.prev.rides} jázd · čakanie ${mins(l.prev.wait)}</span></div>
      <div class="row"><span>Včera najdlhšie</span><span>${mins(l.prev.wmax)} · rad ${l.prev.qmax} ľudí</span></div>${l.prev.balk ? `<div class="row"><span>Včera odišlo pre rad</span><span>${l.prev.balk} ľudí</span></div>` : ''}${l.prev.down ? `<div class="row"><span>Včera stála pre poruchu</span><span>${l.prev.down} min</span></div>` : ''}` : ''}
      ${!note && Math.max(l._wmax || 0, l.prev ? l.prev.wmax : 0) > 10 ? '<p class="note">Rad tu býva dlhý. Hostia po štvrťhodine strácajú trpezlivosť a odchádzajú inam alebo domov. Pomôže modernizácia, druhá lanovka od tej istej stanice alebo výkonnejší typ.</p>' : ''}
      ${routes ? `<p class="note">Zjazdy zhora: ${esc(routes)}.</p>` : ''}
      ${runRows(l)}
      ${note ? `<p class="note">${note}</p>` : ''}
      ${upsHtml(l)}
      <div class="btns">
        ${l.work && l.work.on ? '' : `<button type="button" class="btn" data-act="toggle-lift">${l.open ? 'Zavrieť lanovku' : 'Otvoriť lanovku'}</button>`}
        <button type="button" class="btn" data-act="tech">Technické údaje</button>
        <button type="button" class="btn" data-act="demolish-sel">Zbúrať</button>
      </div>
    </div>`;
  }
  const b = sel.o, B = BUILDINGS[b.type];
  if (!S.buildings.includes(b)) { sel = null; return ''; }
  if (isPark(b)) return parkCard(b);
  if (B.cap) return foodCard(b);
  if (B.su) return summerCard(b);
  const use = { pozicovna: ['Požičaných', 'Tržba', 'rent'], skola: ['Lekcií', 'Tržba', 'school'], hotel: ['Ubytovaných', 'Tržba za noc', 'hotel'], parkovisko: ['Áut', '', ''] }[b.type];
  if (use) {
    const SV = SERVICE[b.type], many = S.buildings.filter(o => o.type === b.type).length > 1, y = S.yesterday;
    return `<div class="card">
    <h4>${esc(B.name)}</h4>
    <p class="sub">${TECH[b.type].full}</p>
    <p class="note">${esc(B.desc)}</p>
    ${SV ? `<h5>Cena</h5>
    <div class="seg" role="group" aria-label="Cenová hladina">
      ${SV.lv.map((f, k) => `<button type="button" data-act="svc-level" data-v="${k}" class="${k === svcIdx(b.type) ? 'on' : ''}" aria-pressed="${k === svcIdx(b.type)}">${f.n}</button>`).join('')}
    </div>
    <p class="note">${SV.what} za ${fmt(svcPrice(b.type))}. ${svcLevel(b.type).d}${b.type === 'hotel' ? ' Zmena sa prejaví od zajtrajšieho rána.' : ''}${many ? ' Platí pre ' + SV.all + '.' : ''}</p>` : ''}
    <h5>Dnes</h5>
    <div class="row"><span>${use[0]}</span><span data-live="b-use"></span></div>
    ${use[1] ? `<div class="row"><span>${use[1]}</span><span data-live="b-inc"></span></div>` : ''}
    ${B.upkeep ? `<div class="row"><span>Prevádzka</span><span>−${fmt(bUpkeep(b) * (many ? S.buildings.filter(o => o.type === b.type).length : 1))}</span></div>` : ''}
    ${SV ? '<div class="row"><span><b>Zisk zatiaľ</b></span><span data-live="b-profit"></span></div>' : ''}
    ${use[2] && y && y[use[2]] != null ? `<h5>Predtým</h5><div class="row"><span>Včera</span><span>${y[use[2]]} ${{ pozicovna: 'výpožičiek', skola: 'lekcií', hotel: 'hostí' }[b.type]} · ${fmt(y.inc[INC_KEY[b.type]] || 0)}</span></div>` : ''}
    ${many ? '<p class="note">Čísla sú spolu za všetky budovy tohto druhu.</p>' : ''}
    <div class="btns"><button type="button" class="btn" data-act="tech">O zariadení</button><button type="button" class="btn" data-act="demolish-sel">Zbúrať</button></div>
  </div>`;
  }
  if (b.type === 'zabrana') {
    let n = 0;
    for (let i = 0; i < N; i++) if (avSrc[i] === 2 && Math.hypot(i % W - b.x, Math.floor(i / W) - b.y) <= B.radius) n++;
    return `<div class="card">
    <h4>${esc(B.name)}</h4>
    <p class="sub">${TECH.zabrana.full}</p>
    <p class="note">${esc(B.desc)}</p>
    <div class="row"><span>Dosah</span><span>${Math.round(B.radius * TILE_M)} m</span></div>
    <div class="row"><span>Zabezpečuje</span><span>${dielov(n)} svahu</span></div>
    ${n ? '' : '<p class="note">Pod týmto miestom žiadna zjazdovka nevedie, zábrany tu teda nič nechránia.</p>'}
    <div class="btns"><button type="button" class="btn" data-act="layer-aval">Ukáž mapu Lavíny</button><button type="button" class="btn" data-act="tech">O zariadení</button><button type="button" class="btn" data-act="demolish-sel">Zbúrať</button></div>
  </div>`;
  }
  const all = B.radius ? S.buildings.filter(o => o.type === b.type).length : 0;
  return `<div class="card">
    <h4>${esc(B.name)}</h4>
    <p class="sub">${TECH[b.type].full}</p>
    <p class="note">${esc(B.desc)}</p>
    ${B.radius ? `<div class="row"><span>Dosah</span><span>${Math.round(B.radius * TILE_M)} m</span></div>
    <div class="row"><span>${b.type === 'delo' ? 'Zasnežuje' : 'Osvetľuje'}</span><span>${dielov(coverCount(b.type, b))} zjazdoviek</span></div>
    ${all > 1 ? `<div class="row"><span>Všetkých ${all} spolu</span><span>${coverCount(b.type)} z ${RS.total} dielov</span></div>` : ''}
    ${b.type === 'delo' ? `<div class="row"><span>Dnes v noci pri ${temp(S.weather.temp)}</span><span>${cannonYield(S.weather.temp) ? '+' + cannonYield(S.weather.temp) + ' cm snehu' : 'stojí, je priteplo'}</span></div>` : ''}
    <p class="note">Dosah je na mape vyfarbený, kým je stavba vybraná. Všetko naraz ukáže mapa Pokrytie.</p>
    <div class="btns"><button type="button" class="btn" data-act="layer-cover">Ukáž mapu Pokrytie</button></div>` : ''}
    ${B.upkeep ? `<div class="row"><span>Prevádzka</span><span>${fmt(bUpkeep(b))} denne</span></div>` : ''}
    ${B.cap ? '<div class="row"><span>Dnes</span><span data-live="sel"></span></div>' : ''}
    ${b.type === 'ratrak' && MODE3D && !S.su ? `<div class="btns"><button type="button" class="btn primary" data-act="g-cab">${cabWait >= 0 && R3.groomers[cabWait] && R3.groomers[cabWait].b === b && !R3.eye ? 'Zrušiť miesto v kabíne' : 'Sadnúť do kabíny'}</button></div>` : ''}
    <div class="btns"><button type="button" class="btn" data-act="tech">O zariadení</button><button type="button" class="btn" data-act="demolish-sel">Zbúrať</button></div>
  </div>`;
}

const dielov = n => n + (n === 1 ? ' diel' : n >= 2 && n <= 4 ? ' diely' : ' dielov');

function nightSection() {
  const masts = S.buildings.filter(b => b.type === 'svetlo').length;
  if (!masts || S.su) return '';
  const on = S.nightOn !== false, y = S.yesterday;
  let lit = 0;
  for (let i = 0; i < N; i++) if (S.piste[i] && litT[i]) lit++;
  return `<section><h3>Večerné lyžovanie</h3>
    <div class="seg two" role="group" aria-label="Večerné lyžovanie">
      <button type="button" data-act="night" data-v="1" class="${on ? 'on' : ''}" aria-pressed="${on}">Zapnuté</button>
      <button type="button" data-act="night" data-v="0" class="${on ? '' : 'on'}" aria-pressed="${!on}">Vypnuté</button>
    </div>
    <div class="row"><span>Osvetlené zjazdovky</span><span>${lit} z ${RS.total || lit} dielov</span></div>
    <div class="row"><span>Večerný lístok</span><span>${fmt(nightPrice())}</span></div>
    <div class="row"><span>Dnes večer</span><span data-live="night-now"></span></div>
    <div class="row"><span>Včera</span><span>${y && y.night ? y.nightVis + ' hostí · ' + fmt(y.inc.night || 0) : 'nekonalo sa'}</span></div>
    <p class="note">Od 16:00 do 20:00 sa lyžuje len po osvetlených zjazdovkách. Lístok stojí ${Math.round(ECON.nightTicket * 100)} % skipasu. Večer platíš ${fmt(ECON.lightNight)} za každý z ${masts} stožiarov a ${Math.round(ECON.nightLift * 100)} % navyše za lanovky, ktoré jazdia.</p>
  </section>`;
}

/* Účinky udalostí, ktoré ešte len prídu alebo práve bežia. */
function eventSection() {
  const d = evDay(), rows = S.ev.mods.filter(m => m.to >= d && m.t && !(m.tc && !evOn(m))).sort((a, b) => a.from - b.from).map(m => {
    const wait = m.from - d, left = m.to - d + 1;
    return `<div class="evrow"><span>${esc(m.t)}</span><span>${wait === 1 ? 'zajtra' : wait > 1 ? 'o ' + evDays(wait) : left === 1 ? 'dnes' : left > 30 ? 'do konca sezóny' : 'ešte ' + evDays(left)}</span></div>`;
  }).join('');
  return rows ? `<section><h3>Čo sa deje</h3>${rows}</section>` : '';
}

/* Výhľad snehu: čo sa zavrie, kedy a čo pomôže. */
function snowSection() {
  const q = snState();
  if (!q) return '';
  const cm = v => Math.max(0, Math.floor(v)) + ' cm', p = q.spots[0], cost = BUILDINGS.delo.cost;
  return `<section class="snowwarn"><h3>Málo snehu</h3>
    <p><b>${esc(snTitle(q))}</b></p>
    <div class="row"><span>Najslabšie miesto dnes</span><span class="${q.now < MIN_SNOW ? 'neg' : ''}">${cm(q.now)}</span></div>
    ${q.k ? `<div class="row"><span>${snCap(snWhen(q.k))}</span><span class="neg">${cm(q.then)}</span></div>` : ''}
    <div class="row"><span>Zjazdovka potrebuje</span><span>${MIN_SNOW} cm</span></div>
    <p class="note">${snAdvice(q)}</p>
    <div class="btns"><button type="button" class="btn" data-act="sn-map">Ukázať na mape</button>${p ? `<button type="button" class="btn primary" data-act="sn-build"${S.money < cost ? ' disabled' : ''}>${S.money < cost ? 'Na delo chýba ' + fmt(cost - S.money) : 'Postaviť delo za ' + fmt(cost)}</button>` : ''}</div>
  </section>`;
}
function snowShow(q) {
  const p = q.spots[0], x = q.worst % W, y = (q.worst - x) / W;
  if (mapLayer !== 'snow') setLayer('snow');
  if (compact()) sheetSet(null);
  if (MODE3D) { R3.follow = null; focus3D((p ? (p.x + x) / 2 : x) + 0.5, (p ? (p.y + y) / 2 : y) + 0.5, 13, true); }
}

function panelResort() {
  const st = RS, c = t => S.buildings.filter(b => b.type === t).length;
  const lifts = S.lifts.map(l => `<button type="button" class="liftrow" data-act="sel-lift" data-id="${l.id}">
      <i style="background:${LIFT_TYPES[l.type].color}"></i><span>${esc(l.name)}</span>
      <span class="st${liftBad(l) ? ' bad' : ''}" data-live="q${l.id}"></span></button>`).join('');
  const food = c('bufet') + c('koliba');
  const fc = (S.fc || []).map((w, k) => {
    const d = calDay() + k + 1;
    if (S.su ? S.su.d + k + 1 >= SUMMER_DAYS || S.su.last : d >= SEASON_DAYS) return '';
    return `<div class="row"><span>${dateStr(d)}</span><span>${WEATHER[w.type].n}, ${temp(w.temp)}${w.snowfall ? ', +' + w.snowfall + ' cm' : ''}</span></div>`;
  }).join('');
  const pw = S.pj.w;
  return `${selCard()}
  ${summerSection()}
  ${pw ? `<section><h3>Stavia sa</h3><div class="evrow"><span>${PROJ[pw.k].n}: ${PROJ[pw.k].st[pN(pw.k)].n.toLowerCase()}</span><span>${projWhen()}</span></div></section>` : ''}
  ${eventSection()}
  ${snowSection()}
  <section><h3>Zjazdovky</h3>
    ${S.sc ? '' : `<div class="row"><span>Hora</span><span>${MT().n}</span></div>`}
    <div class="dots">
      <span><i style="background:var(--blue)"></i>${km(st.by[0])}</span>
      <span><i style="background:var(--red)"></i>${km(st.by[1])}</span>
      <span><i style="background:var(--black)"></i>${km(st.by[2])}</span>
    </div>
    <div class="row"><span>Otvorené</span><span>${st.openN} z ${st.total} dielov</span></div>
    ${S.su ? '<p class="note">V lete po nich schádzajú turisti a cyklisti.</p>' : `<div class="row"><span>Upravené ratrakom</span><span>${Math.round(st.groomQ * 100)} %</span></div>
    <div class="row"><span>Sneh údolie / vrchol</span><span>${Math.round(S.snow * 0.38)} / ${Math.round(S.snow * (0.35 + (MT().peak || 0.95)))} cm</span></div>`}
  </section>
  ${runSection()}
  <section><h3>Lanovky</h3>${lifts || '<p class="note">Zatiaľ žiadna lanovka.</p>'}</section>
  ${food ? `<section><h3>Občerstvenie</h3>${S.buildings.filter(b => BUILDINGS[b.type].cap).map(b => `<button type="button" class="liftrow" data-act="sel-b" data-id="${b.id}">
      <i style="background:${b.type === 'koliba' ? '#8a5a3a' : '#f6d57a'}"></i><span>${esc(bName(b))}</span>
      <span class="st${b.off ? ' bad' : ''}" data-live="f${b.id}"></span></button>`).join('')}
    <p class="note">Klikni na prevádzku a nastavíš jej ceny alebo ju zavrieš.</p></section>` : ''}
  <section><h3>Údržba lanoviek</h3>
    <div class="seg" role="group" aria-label="Úroveň údržby lanoviek">
      ${ECON.maint.map((m, k) => `<button type="button" data-act="maint" data-v="${k}" class="${k === S.maint ? 'on' : ''}" aria-pressed="${k === S.maint}">${m.n}</button>`).join('')}
    </div>
    <p class="note">${maintLevel().d}</p>
  </section>
  ${avSection()}
  ${nightSection()}
  <section><h3>Predpoveď</h3>${fc || `<p class="note">${S.su ? 'Leto sa končí, príde zima.' : 'Sezóna sa končí, sneh sa topí.'}</p>`}</section>
  <section><h3>Zázemie</h3>
    <div class="row"><span>Parkovisko</span><span>${st.parking} miest</span></div>
    <div class="row"><span>Dedina</span><span>${villageText()}</span></div>
    <div class="row"><span>Hotelové lôžka</span><span>${st.hotels * ECON.hotelBeds}</span></div>
    <div class="row"><span>Občerstvenie</span><span>${food ? food + (food === 1 ? ' prevádzka' : food < 5 ? ' prevádzky' : ' prevádzok') : 'žiadne'}</span></div>
    <div class="row"><span>Požičovňa</span><span>${st.rentals ? 'áno' : 'chýba'}</span></div>
    <div class="row"><span>Lyžiarska škola</span><span>${st.schools ? 'áno' : 'chýba'}</span></div>
    <div class="row"><span>Snežné delá</span><span>${st.cannons ? st.cannons + ' · ' + coverCount('delo') + ' z ' + st.total + ' dielov' : 'žiadne'}</span></div>
    ${st.lights ? `<div class="row"><span>Osvetlenie</span><span>${st.lights} · ${coverCount('svetlo')} z ${st.total} dielov</span></div>` : ''}
  </section>
  <section><h3>Denník</h3><div class="log">${S.log.length ? S.log.map(t => `<span>${esc(t)}</span>`).join('') : '<span>Zatiaľ pokoj.</span>'}</div></section>`;
}

function finRows(o, names, cls) {
  return Object.keys(names).filter(k => o[k]).map(k => `<div class="row"><span>${names[k]}</span><span class="${cls}">${fmt(o[k])}</span></div>`).join('');
}
function panelMoney() {
  const y = S.yesterday;
  let yh = '<p class="note">Prvý deň ešte len beží.</p>';
  if (y) {
    const p = y.incSum - y.expSum;
    yh = `${finRows(y.inc, INC_N, '')}
      <div class="row total"><span>Príjmy</span><span>${fmt(y.incSum)}</span></div>
      ${finRows(y.exp, EXP_N, '')}
      <div class="row total"><span>Výdavky</span><span>${fmt(y.expSum)}</span></div>
      <div class="row total"><span>${p >= 0 ? 'Zisk' : 'Strata'}</span><span class="${p >= 0 ? 'pos' : 'neg'}">${signed(p)}</span></div>`;
  }
  const fx = fixedCosts();
  return `<section><h3>Dnes zatiaľ</h3>
    <div class="row"><span>Tržby</span><span data-live="tinc"></span></div>
    <div class="row"><span>Hostia</span><span data-live="tvis"></span></div>
  </section>
  <section><h3>Stále náklady</h3>
    ${fx.lifts ? `<div class="row"><span>Lanovky</span><span>${fmt(fx.lifts)}</span></div>` : ''}
    ${fx.buildings ? `<div class="row"><span>Budovy</span><span>${fmt(fx.buildings)}</span></div>` : ''}
    ${fx.pistes ? `<div class="row"><span>${S.su ? 'Kosenie a chodníky' : 'Úprava zjazdoviek'}</span><span>${fmt(fx.pistes)}</span></div>` : ''}
    <div class="row"><span>Správa strediska</span><span>${fmt(fx.admin)}</span></div>
    ${fx.staff ? `<div class="row"><span>Zamestnanci</span><span>${fmt(fx.staff)}</span></div>` : ''}
    ${fx.proj ? `<div class="row"><span>Veľké projekty</span><span>${fmt(fx.proj)}</span></div>` : ''}
    <div class="row total"><span>Spolu denne</span><span>${fmt(fx.sum)}</span></div>
    <div class="row"><span>Na pokrytie treba</span><span>${Math.ceil(fx.sum / S.price)} hostí denne</span></div>
    <div class="row"><span>Údržba po zime</span><span>${S.su ? 'zaplatená' : fmt(summerBill())}</span></div>
    <p class="note">Tieto náklady platíš každý večer, aj keď nikto nepríde. Zatvorená lanovka stojí tretinu.</p>
  </section>
  <section><h3>Včera${y ? ' · ' + dateStr(y.day) : ''}</h3>${yh}</section>
  <section><h3>${S.su ? 'Toto leto' : 'Sezóna ' + S.season}</h3>
    <div class="row"><span>Príjmy</span><span>${fmt(S.tot.inc)}</span></div>
    <div class="row"><span>Výdavky</span><span>${fmt(S.tot.exp)}</span></div>
    <div class="row"><span>Výstavba</span><span>${fmt(S.tot.build)}</span></div>
    <div class="row"><span>Hostia spolu</span><span>${S.tot.vis.toLocaleString('sk-SK')}</span></div>
    <div class="btns"><button type="button" class="btn" data-act="stats">Ročný prehľad</button></div>
  </section>
  <section><h3>Úver</h3>
    <div class="row"><span>Dlh v banke</span><span>${fmt(S.loan)}</span></div>
    <div class="row"><span>Úrok</span><span>${S.su ? 'v lete žiadny' : fmt(Math.round(S.loan * ECON.loanRate)) + ' denne'}</span></div>
    <div class="btns">
      <button type="button" class="btn" data-act="loan-take">Požičať ${fmt(LOAN_STEP)}</button>
      <button type="button" class="btn" data-act="loan-repay">Splatiť ${fmt(LOAN_STEP)}</button>
    </div>
    <p class="note">Banka ti teraz požičia najviac ${fmt(loanMax())}. Limit rastie s hodnotou lanoviek a budov, úrok je ${String(ECON.loanRate * 100).replace('.', ',')} % denne.</p>
  </section>
  <section><h3>Reklama</h3>
    ${S.marketing > 0
      ? `<p class="note">Kampaň beží ešte ${S.marketing} ${S.marketing === 1 ? 'deň' : S.marketing < 5 ? 'dni' : 'dní'}.</p>`
      : `<p class="note">Týždenná kampaň privedie asi o štvrtinu viac hostí. Oplatí sa, len keď pre nich máš miesto na parkovisku a v lanovkách.</p>
         <div class="btns"><button type="button" class="btn" data-act="marketing">Spustiť za ${fmt(marketingCost())}</button></div>`}
  </section>`;
}

function priceOpinion() {
  const r = S.price / RS.fair;
  return r < 0.8 ? 'veľmi lacný' : r < 0.95 ? 'výhodný' : r < 1.1 ? 'primeraný' : r < 1.25 ? 'drahý' : 'prehnane drahý';
}
function opinionsHtml() {
  const t = S.today, y = S.yesterday;
  const src = t.gone >= 10 || !y ? t : y;
  const keys = Object.keys(src.c).filter(k => OPINIONS[k]).sort((a, b) => src.c[b] - src.c[a]).slice(0, 6);
  if (!keys.length) return '<p class="note">Zatiaľ sa nikto neozval.</p>';
  const max = Math.max(1, src.vis);
  return `<p class="note">${src === t ? 'Dnešní hostia' : 'Včerajší hostia'}</p>` + keys.map(k => `<div class="op${OPINIONS[k][1] > 0 ? ' plus' : ''}">
    <span>${OPINIONS[k][0]}</span><b>${src.c[k]}×</b>
    <span class="bar"><i style="width:${Math.min(100, Math.round(src.c[k] / max * 100))}%"></i></span></div>`).join('');
}
function panelGuests() {
  const y = S.yesterday;
  return `<section><h3>Dnes</h3>
    <div class="row"><span>Prišlo / čaká sa</span><span data-live="tvis"></span></div>
    <div class="row"><span>Práve na svahu</span><span data-live="now"></span></div>
    <div class="row"><span>Miest na parkovisku</span><span>${RS.parking}</span></div>
    ${trainCap() ? `<div class="row"><span>Miest vo vlaku</span><span>${trainCap()}</span></div>` : ''}
    ${S.today.parkFull ? '<p class="note">Parkovisko je plné, časť hostí sa otočila. Pomôže ďalšie parkovisko alebo hotel.</p>' : ''}
    ${S.today.closed ? '<p class="note">Stredisko je dnes zatvorené.</p>' : ''}
    <div class="btns">
      <button type="button" class="btn" data-act="g-worst">Ukáž najnespokojnejšieho</button>
      <button type="button" class="btn" data-act="g-best">Ukáž najspokojnejšieho</button>
    </div>
    <p class="note">Hosťa vyberieš aj kliknutím priamo na mape. V jeho karte uvidíš, čo mu robí a čo kazí deň.</p>
  </section>
  <section><h3>Spokojnosť</h3>
    <div class="row"><span>Včerajší priemer</span><span>${y && y.avg != null ? Math.round(y.avg) + ' zo 100' : 'bez hostí'}</span></div>
    <div class="row"><span>Reputácia</span><span>${Math.round(S.rep)} zo 100</span></div>
    <div class="row"><span>${S.su ? 'Letný lístok' : 'Skipas'} za ${fmt(S.price)} je</span><span>${priceOpinion()}</span></div>
    <p class="note">Reputácia sa každý deň posunie smerom k spokojnosti hostí. Čím je vyššia, tým viac ľudí príde a tým viac znesú na cene.</p>
  </section>
  <section><h3>Čo hovoria</h3><div data-live="ops"></div></section>
  <section><h3>Kto prichádza</h3>
    ${S.su ? summerGuests() : ''}<p class="note"${S.su ? ' hidden' : ''}>Asi 35 % začiatočníkov chce modré zjazdovky, 45 % pokročilých červené a 20 % expertov čierne. Dlhšia a vhodná zjazdovka poteší viac.</p>
  </section>`;
}

/* ---------- Ľudia ---------- */
let teamOpen = null, fireAsk = null;
const lvDots = n => `<span class="lv" role="img" aria-label="úroveň ${n} z 5">${[1, 2, 3, 4, 5].map(i => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;
const fxRows = (r, c) => ROLES[r].fx(c).map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join('');
const crewOf = p => p.lv * (p.tr === 'hviezda' ? 1.2 : 1);

function personCard(r, p) {
  const away = crewAway(p), fair = wageFor(r, p), left = p.away - evDay(), T = trainCost(r, p), low = p.w < fair * 0.97;
  const fire = fireAsk === r;
  return `<div class="card${p.mo < 35 ? ' alert' : ''}" data-role="${r}">
    <h4>${esc(ROLES[r].n)}</h4>
    <p class="sub">${esc(p.n)}${p.tr ? ' · ' + TRAITS[p.tr] : ''}</p>
    <div class="row"><span>Úroveň</span><span>${lvDots(p.lv)}</span></div>
    <div class="row"><span>Skúsenosti</span><span>${p.lv >= 5 ? 'najvyššia úroveň' : Math.floor(100 * p.xp / xpNeed(p)) + ' % k úrovni ' + (p.lv + 1)}</span></div>
    <div class="row"><span>Mzda</span><span>${fmt(p.w)} denne</span></div>
    ${low ? `<div class="row"><span>Bežná mzda</span><span>${fmt(fair)} denne</span></div>` : ''}
    <div class="row"><span>Chuť zostať</span><span>${Math.round(p.mo)} %</span></div>
    <div class="moodbar"><i class="${p.mo >= 60 ? 'hi' : p.mo >= 35 ? 'mid' : 'lo'}" style="width:${Math.round(p.mo)}%"></i></div>
    ${away ? `<p class="note">Je na školení, späť ${left === 1 ? 'zajtra' : 'o ' + evDays(left)}. Miesto je dovtedy bez účinku.</p>` : fxRows(r, crewOf(p))}
    ${low ? '<p class="note">Zarába menej, než je pre túto úroveň bežné, a postupne stráca chuť zostať.</p>' : ''}
    <div class="btns">
      ${MODE3D && !away ? `<button type="button" class="btn" data-act="team-find" data-r="${r}">Ukázať na mape</button>` : ''}
      <button type="button" class="btn" data-act="team-raise" data-r="${r}">Zvýšiť mzdu</button>
      <button type="button" class="btn" data-act="team-bonus" data-r="${r}"${canBonus(p) && S.money >= bonusCost(p) ? '' : ' disabled'}>Odmena ${fmt(bonusCost(p))}</button>
      ${p.lv < 5 && !away ? `<button type="button" class="btn" data-act="team-train" data-r="${r}"${S.money >= T ? '' : ' disabled'}>Školenie ${fmt(T)}</button>` : ''}
      <button type="button" class="btn${fire ? ' primary' : ''}" data-act="team-fire" data-r="${r}">${fire ? 'Naozaj? Odstupné ' + fmt(p.w * 5) : 'Prepustiť'}</button>
    </div>
  </div>`;
}
function vacantCard(r) {
  const on = teamOpen === r, ok = roleOk(r), pool = S.team.pool[r] || [];
  return `<div class="card vacant">
    <h4>${esc(ROLES[r].n)}</h4>
    <p class="note">${ROLES[r].d}</p>
    ${ok ? '' : `<p class="note">Najprv postav ${ROLES[r].need}.</p>`}
    ${ok ? `<div class="btns"><button type="button" class="btn" data-act="team-open" data-r="${r}" aria-expanded="${on}">${on ? 'Zavrieť výber' : 'Vybrať z uchádzačov'}</button></div>` : ''}
    ${ok && on ? (pool.length ? pool.map(p => `<div class="cand">
      <div class="row"><span><b>${esc(p.n)}</b></span><span>${lvDots(p.lv)}</span></div>
      ${p.tr ? `<p class="note">${TRAITS[p.tr]}</p>` : ''}
      ${fxRows(r, crewOf(p))}
      <div class="btns"><button type="button" class="btn primary" data-act="team-hire" data-r="${r}" data-id="${p.id}"${S.money >= hireCost(p) ? '' : ' disabled'}>Prijať za ${fmt(p.w)} denne</button></div>
      <p class="note">Nábor stojí jednorazovo ${fmt(hireCost(p))}.</p>
    </div>`).join('') : '<p class="note">Všetci uchádzači sú preč, čoskoro prídu noví.</p>') : ''}
  </div>`;
}
function panelTeam() {
  const n = Object.keys(S.team.who).length, left = S.team.next - evDay();
  return `<section><h3>Tím</h3>
    <div class="row"><span>Obsadené miesta</span><span>${n} z ${Object.keys(ROLES).length}</span></div>
    <div class="row"><span>Mzdy spolu</span><span>${fmt(staffPay())} denne</span></div>
    <div class="row"><span>Noví uchádzači</span><span>${left <= 1 ? 'zajtra' : 'o ' + evDays(left)}</span></div>
    <p class="note">Bežnú obsluhu platíš v prevádzke lanoviek a budov. Títo ľudia sú navyše a ich mzda sa oplatí, až keď má stredisko dosť hostí.</p>
  </section>
  <section class="crew">${Object.keys(ROLES).map(r => (S.team.who[r] ? personCard(r, S.team.who[r]) : vacantCard(r))).join('')}</section>`;
}
/* ---------- Scenár a konkurencia ---------- */

const starsHtml = n => `<span class="stars" role="img" aria-label="${n} z 3 hviezd">${[1, 2, 3].map(i => `<i${i <= n ? ' class="on"' : ''}>★</i>`).join('')}</span>`;
const HARD = ['', 'ľahší', 'stredný', 'ťažký'];
const seasonsOf = d => (d === SEASON_DAYS ? 'do konca 1. sezóny' : 'do ' + d + '. dňa');
const scGoals = c => c.goals.map(g => { const ok = S.sc.done === 'win' || g.ok(); return `<div class="goal${ok ? ' done' : ''}"><span class="box"></span><span><span class="gt">${esc(g.t)}</span>${ok ? '' : `<span class="rw">teraz: ${esc(g.now())}</span>`}</span></div>`; }).join('');
function scenarioHtml() {
  const c = scNow();
  if (!c) return '';
  const left = scLeft();
  return `<section><h3>Scenár</h3>
    <div class="card${S.sc.done === 'lose' ? ' alert' : ''}"><h4>${c.n}</h4>
      ${S.sc.done === 'win' ? `<div class="row"><span>Splnené na ${S.sc.day}. deň</span><span>${starsHtml(S.sc.stars)}</span></div>`
    : S.sc.done === 'lose' ? '<p class="note">Termín uplynul. Hrať môžeš ďalej, scenár sa už nevyhodnotí.</p>'
      : `<div class="row"><span>Do termínu</span><span>${left <= 1 ? 'posledný deň' : evDays(left)}</span></div>`}
      ${S.sc.done === 'lose' ? '' : scGoals(c)}
    </div></section>`;
}
/* ---------- Lavíny ---------- */

let avNews = null;                       // lavína, ktorej okno čaká, kým sadne oblak snehu
function avShow(r) {
  if (MODE3D) slide3D(r.path, !!r.blast);
  if (r.blast) return;
  const days = r.days === 1 ? 'zajtra večer' : dateStr(calDay() + r.days) + ' večer';
  if (r.quiet) {
    const t = 'Lavína spadla na zavretý svah. Nikomu sa nič nestalo' + (r.n ? ', zasypala však ' + dielov(r.n) + ' zjazdovky' : '') + '.';
    toast(t, 'warn'); logMsg(t);
    return;
  }
  const m = r.path.find(t => S.piste[t]) || r.path[Math.floor(r.path.length / 2)];
  if (MODE3D && !R3.eye) { R3.follow = null; focus3D(m % W + 0.5, Math.floor(m / W) + 0.5, 13, true); }
  toast('Lavína!', 'warn');
  logMsg('Lavína zasypala ' + dielov(r.n) + ' zjazdovky');
  avNews = { r, days, at: performance.now() + (MODE3D ? 4200 : 600) };
}
function avTickUi() {
  if (!avNews || modalOpen || S.over || performance.now() < avNews.at) return;
  const { r, days } = avNews;
  avNews = null;
  const who = r.people === 0 ? 'Nikto v nej neostal.' : r.people === 1 ? 'Strhla jedného lyžiara. Záchranári ho vyhrabali a je v poriadku.' : 'Strhla ' + r.people + (r.people < 5 ? ' lyžiarov.' : ' lyžiarov.') + ' Záchranári ich vyhrabali a všetci sú v poriadku.';
  showModal(`<p class="eyebrow">${dateStr(calDay())} · ${clockStr(S.clock)}</p>
    <h2 id="modal-title">Spadla lavína</h2>
    <p>Sneh sa odtrhol na svahu, ktorý ostal otvorený. ${who}</p>
    <div>
      <div class="row"><span>Zasypané</span><span>${dielov(r.n)} zjazdoviek</span></div>
      <div class="row"><span>Odpratané</span><span>${days}</span></div>
      <div class="row"><span>Pokuta</span><span class="neg">${signed(-r.fine)}</span></div>
      <div class="row"><span>Reputácia</span><span class="neg">${(Math.round(r.rep * 10) / 10).toLocaleString('sk-SK').replace('-', '−')}</span></div>
    </div>
    <p class="note">Viac ratrakov odprace svah skôr. Zábrany nad zjazdovkou takejto lavíne zabránia.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Pokračovať</button><button type="button" class="btn" data-m="avtool">Postaviť zábrany</button></div>`);
}
const AV_AUTO = [['Pýtať sa', 'Keď hrozí tretí alebo vyšší stupeň, hra sa ráno zastaví a rozhodneš ty.'], ['Zavrieť', 'Ohrozené zjazdovky zavrie horská služba sama a hra sa nezastaví.'], ['Odstreliť', 'Horská služba dá ráno sneh odstreliť a svah otvorí o 11:00. Keď na to nie sú peniaze, zjazdovky zavrie.']];
function avSection() {
  if (S.su) return '';
  const A = avState(), n = S.buildings.filter(b => b.type === 'zabrana').length;
  if (!A.src && !A.safe && !S.av.hit.length) return '';
  const hit = S.av.hit.reduce((a, h) => a + h.t.length, 0);
  return `<section><h3>Lavíny</h3>
    <div class="row"><span>Dnešný stupeň</span><span class="${A.top >= 3 ? 'neg' : ''}">${Math.max(1, A.top)} z 5, ${AV_N[Math.max(1, A.top)]}</span></div>
    ${A.bad ? `<div class="row"><span>${evBlack ? 'Zavreté' : 'Ohrozené'}</span><span>${dielov(A.bad)} zjazdoviek</span></div>` : ''}
    ${hit ? `<div class="row"><span>Zasypané</span><span>${dielov(hit)} zjazdoviek</span></div>` : ''}
    <div class="row"><span>Zabezpečené svahy</span><span>${A.safe} z ${A.src + A.safe} dielov</span></div>
    <div class="seg" role="group" aria-label="Čo robiť pri lavínovom nebezpečenstve">
      ${AV_AUTO.map((a, k) => `<button type="button" data-act="av-auto" data-v="${k}" class="${k === S.av.auto ? 'on' : ''}" aria-pressed="${k === S.av.auto}">${a[0]}</button>`).join('')}
    </div>
    <p class="note">${AV_AUTO[S.av.auto][1]}${n ? '' : ' Nebezpečenstvo natrvalo znížia lavínové zábrany.'}</p>
    <div class="btns"><button type="button" class="btn" data-act="layer-aval">Ukáž mapu Lavíny</button></div>
  </section>`;
}

/* Medaily hory: got = [0 alebo 1 za bronz, striebro, zlato] */
const medalDisc = (i, on) => `<i class="medal m${i}${on ? ' on' : ''}"></i>`;
const medalRow = got => `<span class="medals" role="img" aria-label="${got.some(Boolean) ? 'Získané medaily: ' + MEDAL_N.filter((n, i) => got[i]).join(', ').toLowerCase() : 'Zatiaľ bez medaily'}">${[0, 1, 2].map(i => medalDisc(i, got[i])).join('')}</span>`;
const medalList = rec => MEDALS[S.mt].map((g, i) => `<div class="goal md${S.md.got[i] ? ' done' : ''}">${medalDisc(i, rec[i])}<span><span class="gt">${g.t}</span>
    <span class="rw">${MEDAL_N[i]}${S.md.got[i] ? ', splnené' : ' · teraz: ' + esc(g.now()) + (rec[i] ? ' · medailu už máš' : '')}</span></span></div>`).join('');
function medalHtml() {
  if (!medalsOn()) return '';
  return `<section><h3>Medaily: ${MT().n}</h3>${medalList(medalRecords()[S.mt])}<p class="note">Úlohy nemajú termín a vyhodnotia sa každý večer. Medaily ti ostanú aj po začatí novej hry.</p></section>`;
}
/* Prvá medaila svojho druhu na tejto hore si zaslúži okno; počká, kým sa zavrie iné. */
function medalTick() {
  if (!S.md || S.md.show == null || modalOpen || S.over) return;
  const i = S.md.show, rec = medalRecords()[S.mt], left = rec.filter(v => !v).length;
  S.md.show = null;
  showModal(`<p class="eyebrow">${MT().n}</p>
    <h2 id="modal-title">${MEDAL_F[i]} medaila!</h2>
    <p class="bigmedals">${medalRow(rec)}</p>
    <p>${MEDALS[S.mt][i].t}: splnené.</p>
    <p class="note">${left ? 'Na tejto hore ti ' + (left === 1 ? 'chýba ešte jedna medaila' : 'chýbajú ešte dve medaily') + '. Úlohy nájdeš v karte Ciele.' : 'Máš všetky tri medaily tejto hory. Ďalšie čakajú na iných horách.'}</p>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Hrať ďalej</button>${left ? '' : '<button type="button" class="btn" data-m="mts">Vybrať inú horu</button>'}</div>`);
}
function rivalHtml() {
  const R = S.rival;
  if (!R) return '';
  if (S.su) return `<section><h3>${RIVAL}</h3><p class="note">V lete ${R.own ? 'tam prebieha údržba a nezarába' : 'má zatvorené a hostí ti neberie'}. Znova otvorí s prvým snehom.</p></section>`;
  if (R.own) return `<section><h3>${RIVAL}</h3><p class="note">Stredisko vo vedľajšej doline patrí tebe. Každý večer z neho príde podiel zo zisku a spoločný skipas ti privedie viac hostí.</p></section>`;
  const d = evDay(), sh = marketShare(), f = Math.round((rivalFactor() - 1) * 100), b = buyCheck(), L = loyalCost(), on = R.loyal > d;
  const cmp = (n, a, z) => `<div class="cmp"><span>${n}</span><span class="${a >= z ? 'pos' : ''}">${Math.round(a)}</span><span class="${z > a ? 'neg' : ''}">${Math.round(z)}</span></div>`;
  return `<section><h3>Konkurencia</h3>
    <div class="row"><span>Tvoj podiel hostí v regióne</span><span>${Math.round(sh * 100)} %</span></div>
    <div class="share" aria-hidden="true"><i style="width:${Math.round(sh * 100)}%"></i></div>
    <div class="cmp head"><span></span><span>Biela dolina</span><span>${RIVAL}</span></div>
    ${cmp('Povesť', S.rep, R.rep)}${cmp('Veľkosť', mySize(), R.size)}${cmp('Cena', myValue(), rivalValue())}
    <div class="row"><span>Vplyv na návštevnosť</span><span class="${f >= 0 ? 'pos' : 'neg'}">${f >= 0 ? '+' : '−'}${Math.abs(f)} %</span></div>
    ${R.last ? `<p class="note">Naposledy: ${RIVAL} ${esc(R.last)}.${R.cut > d ? ' Zľava trvá ešte ' + evDays(R.cut - d) + '.' : ''}${R.camp > d ? ' Kampaň trvá ešte ' + evDays(R.camp - d) + '.' : ''}</p>` : ''}
    <div class="btns">
      <button type="button" class="btn" data-act="rival-loyal"${on || S.money < L ? ' disabled' : ''}>${on ? 'Vernostné karty platia ešte ' + evDays(R.loyal - d) : 'Vernostné karty na 14 dní za ' + fmt(L)}</button>
      <button type="button" class="btn${rivalAsk ? ' primary' : ''}" data-act="rival-buy"${b.ok ? '' : ' disabled'}>${rivalAsk ? 'Naozaj kúpiť?' : 'Kúpiť ' + RIVAL + ' za ' + fmt(buyCost())}</button>
    </div>
    <p class="note">${b.ok ? 'Majitelia sú ochotní predať.' : b.msg + '.'} Podiel zdvihne lepšia povesť, väčšie stredisko, cena pod primeranou aj reklama v karte Financie.</p>
  </section>`;
}
let rivalAsk = false;

/* Výsledok sa ukáže, až keď hráč nemá otvorené iné okno, napríklad účet za sezónu. */
function scTick() {
  if (!S.sc || !S.sc.show || modalOpen || S.over) return;
  S.sc.show = 0;
  const c = scNow(), win = S.sc.done === 'win';
  showModal(`<p class="eyebrow">Scenár · ${c.n}</p>
    <h2 id="modal-title">${win ? 'Zvládnuté!' : 'Termín uplynul'}</h2>
    ${win ? `<p class="bigstars">${starsHtml(S.sc.stars)}</p><p>Všetky úlohy sú hotové na ${S.sc.day}. deň. ${S.sc.stars === 3 ? 'Rýchlejšie sa to dá len ťažko.' : 'Za tri hviezdy to treba stihnúť do ' + starDay(c, 3) + '. dňa.'}</p>`
    : `<p>Na všetky úlohy to tentoraz nestačilo:</p><div>${c.goals.map(g => `<div class="row"><span>${esc(g.t)}</span><span class="${g.ok() ? 'pos' : 'neg'}">${g.ok() ? 'splnené' : esc(g.now())}</span></div>`).join('')}</div>`}
    <p class="note">V stredisku môžeš pokračovať ďalej bez termínu.</p>
    <div class="btns"><button type="button" class="btn${win ? ' primary' : ''}" data-m="close">Hrať ďalej</button>
      ${win ? '' : `<button type="button" class="btn primary" data-m="new:${S.sc.id}">Skúsiť znova</button>`}
      <button type="button" class="btn" data-m="scen">Iný scenár</button></div>`);
}
function showScenarioIntro() {
  const c = scNow();
  showModal(`<p class="eyebrow">Scenár · ${HARD[c.hard]}</p>
    <h2 id="modal-title">${c.n}</h2>
    <p>${c.d}</p>
    <h3>Úlohy ${seasonsOf(c.lim)}</h3>
    <div>${scGoals(c)}</div>
    <p class="note">Úlohy treba mať splnené naraz pri večernej uzávierke. Priebeh sleduj v karte Ciele. Čím skôr, tým viac hviezd.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Začať</button></div>`);
}

/* ---------- Veľké projekty ---------- */

let projOpen = null;
/* Kedy bude rozostavaná etapa hotová, slovami. */
const projWhen = () => { const n = projLeft(); return n ? 'hotové o ' + evDays(n) : S.su ? 'hotové pred zimou' : 'hotové cez jar'; };
/* Čo projekt práve robí: riadky do rozbalenej karty. */
function projRows(k) {
  const v = pN(k), t = S.today, y = S.yesterday, c = PJ_CAT[k], out = [];
  if (!v) return '';
  if (k === 'vrchol') { const l = peakLink(); out.push(['Prestup z lanovky', l ? esc(l.name) : 'chýba'], ['Dnes na štíte', '<span data-live="pj-pk"></span>'], ['Svahy', RS.pk.open ? 'otvorené' : nightNow || S.clock > LIFT_CLOSE - 60 ? 'na dnes zavreté' : !l ? 'nedostupné' : S.weather.type === 'blizzard' ? 'zavreté pre fujavicu' : 'málo snehu']); }
  if (k === 'vlak') out.push(['Vlakom dnes', (t.train || 0) + ' z ' + trainCap()]);
  if (k === 'kupele') { out.push(['Včera v bazénoch', y ? (y.bath || 0) + ' z ' + PJ.bathCap : '–']); if (v > 1) out.push(['Obsadené lôžka', (t.spa || 0) + ' z ' + PJ.beds[v]]); }
  if (k === 'dedina') out.push(['Útrata na hosťa', PJ.town[v].toLocaleString('sk-SK', { minimumFractionDigits: 2 }) + ' €']);
  if (y && (y.inc[c] || y.exp[c])) out.push(['Včerajšie príjmy', fmt(y.inc[c] || 0)], ['Včerajšia prevádzka', fmt(y.exp[c] || 0)]);
  return out.map(r => `<div class="row"><span>${r[0]}</span><span>${r[1]}</span></div>`).join('') + (k === 'vrchol' && !peakLink() ? '<p class="note">Na štít sa hostia nedostanú. Musí jazdiť sedačka alebo kabínka, ktorá končí hore blízko prestupnej stanice.</p>' : '');
}
function projCard(k) {
  const P = PROJ[k], v = pN(k), w = S.pj.w, mine = !!w && w.k === k, on = projOpen === k, c = projCheck(k), e = P.st[v], n = P.st.length, g = GOALS.find(q => q.id === P.goal);
  const st = mine ? 'stavia sa' : v >= n ? 'hotové' : v ? v + ' z ' + n + ' etáp' : c.need ? 'zamknuté' : 'od ' + fmt(P.st[0].c);
  let h = `<button type="button" class="up pj" data-act="proj-open" data-k="${k}" aria-expanded="${on}"><span><i class="pjd" style="background:${P.col}"></i>${P.n}</span><span class="pjs">${v || mine ? `<span class="pips3" aria-hidden="true">${P.st.map((q, i) => `<i class="${i < v ? 'on' : mine && i === v ? 'now' : ''}"></i>`).join('')}</span>` : ''}${st}</span></button>`;
  if (!on) return h;
  h += `<div class="upbox"><p class="note">${P.d}</p>${projRows(k)}`;
  h += P.st.map((q, i) => `<div class="up${i < v ? ' done' : ''}"><span>${i + 1}. ${q.n}</span><span>${i < v ? 'hotové' : mine && i === v ? projWhen() : fmt(q.c)}</span></div>`).join('');
  if (e && !mine) {
    const left = S.money - e.c, bill = summerBill();
    h += `<p class="note">${e.d}</p><div class="row"><span>Stavba</span><span>${evDays(e.days)}</span></div><div class="row"><span>Prevádzka</span><span>+${fmt(e.up)} denne</span></div>`;
    if (c.ok) h += `<p class="note">Po objednaní ti ostane ${fmt(left)}.${!S.su && left < bill * 1.2 ? (SEASON_DAYS - S.day <= 21 ? ` <b>Pozor, o ${evDays(SEASON_DAYS - S.day)} sa končí zima a údržba po nej bude stáť ${fmt(bill)}.</b>` : ` Rátaj s tým, že údržba po zime bude stáť ${fmt(bill)}.`) : ''}</p>`;
    h += c.need ? `<p class="note"><b>${c.msg}</b></p>` : `<div class="btns"><button type="button" class="btn primary" data-act="proj-buy" data-k="${k}"${c.ok ? '' : ' disabled'}>${c.ok ? 'Objednať za ' + fmt(e.c) : c.msg.charAt(0).toUpperCase() + c.msg.slice(1)}</button></div>`;
  }
  if (g) h += `<div class="goal${S.goals[g.id] ? ' done' : ''}"><span class="box"></span><span><span class="gt">${esc(g.t)}</span><span class="rw">odmena ${fmt(g.r)}</span></span></div>`;
  if (MODE3D && (v || mine)) h += `<div class="btns"><button type="button" class="btn" data-act="proj-show" data-k="${k}">Ukázať na mape</button></div>`;
  return h + '</div>';
}
function projHtml() {
  if (S.sc && !S.sc.done) return '';
  if (S.season < 2) return '<section><h3>Veľké projekty</h3><p class="note">V druhej sezóne sa tu otvoria štyri veľké stavby: druhý vrchol, železnica, kúpele a nové centrum dediny.</p></section>';
  return `<section><h3>Veľké projekty</h3><p class="note">Stavby na viac sezón. Naraz sa stavia jedna etapa.</p><div class="ups">${Object.keys(PROJ).map(projCard).join('')}</div></section>`;
}
const PROJ_VIEW = { vrchol: () => [S.pj.x, -4.5, 15], vlak: () => [TRAIN_PT.x - 1, 30, 11], kupele: () => [33.4, 31, 10], dedina: () => [23.2, 28.8, 9] };
function projShow(k) {
  if (!MODE3D) return;
  const [x, z, d] = PROJ_VIEW[k]();
  R3.follow = null;
  cam.pitch = 0.5; cam.yaw = Math.round(camNow.yaw / (2 * Math.PI)) * 2 * Math.PI; cam.dist = d;
  focus3D(x, z, d);
  sheetPeek();
}
/* Všetky projekty hotové: ukáže sa raz, keď nie je otvorené iné okno. */
function checkProjFin() {
  if (!S.pj || S.pj.fin || modalOpen || S.over || !projAll()) return;
  S.pj.fin = 1;
  const v = S.hist.reduce((a, h) => a + h.vis, 0);
  showModal(`<p class="eyebrow">${dateStr(calDay())} · ${S.season}. sezóna</p>
    <h2 id="modal-title">Z doliny je veľké stredisko</h2>
    <p>Na štít jazdí kabínka, pod svah chodí vlak, v kúpeľoch sa parí a v dedine hrá hudba. Všetky štyri veľké projekty stoja.</p>
    <div>
      <div class="row"><span>Do projektov išlo</span><span>${fmt(projPaid())}</span></div>
      <div class="row"><span>Najviac hostí za deň</span><span>${S.best.vis}</span></div>
      <div class="row"><span>Reputácia</span><span>${Math.round(S.rep)}</span></div>
    </div>
    <p class="note">Hra pokračuje, ako dlho chceš. Čo zarába najviac, ukáže ročný prehľad.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Hrať ďalej</button><button type="button" class="btn" data-m="stats">Ročný prehľad</button></div>`);
}

function panelGoals() {
  const done = GOALS.filter(g => S.goals[g.id]).length;
  return `${scenarioHtml()}${medalHtml()}${projHtml()}${rivalHtml()}<section><h3>Ciele: ${done} z ${GOALS.length}</h3>
    ${GOALS.map(g => `<div class="goal${S.goals[g.id] ? ' done' : ''}"><span class="box"></span>
      <span><span class="gt">${esc(g.t)}</span>${g.r ? `<span class="rw">odmena ${fmt(g.r)}</span>` : ''}</span></div>`).join('')}
  </section>
  <section><h3>Rekordy</h3>
    <div class="row"><span>Najviac hostí za deň</span><span>${S.best.vis}</span></div>
  </section>`;
}

function liveVals() {
  const t = S.today, v = {};
  for (const l of S.lifts) v['q' + l.id] = liftStatus(l);
  v.tinc = fmt(sumVals(t.inc));
  v.tvis = t.vis + ' / ' + (t.expected || 0);
  v.now = String(skiers.length);
  v['pj-pk'] = (t.pk || 0) + ' hostí';
  if (S.su) for (const k in SU_KINDS) v['su-' + k] = String(t[k] || 0);
  if (sel && sel.k === 'g') {
    const g = sel.o;
    if (!skiers.includes(g) || g.st === 'gone') { sel = null; panelDirty = true; }
    else {
      v['g-state'] = guestState(g);
      v['g-mood'] = moodHtml(g);
      v['g-why'] = whyHtml(g);
      v['g-verdict'] = verdict(g);
      v['g-runs'] = g.runs + ' · ' + km(g.km);
      v['g-wait'] = g.wt >= 0.5 ? mins(g.wt) : 'bez čakania';
      v['g-energy'] = g.energy > 0.6 ? 'plno síl' : g.energy > 0.35 ? 'trochu ' + adj(g, 'unaven') : g.energy > 0.15 ? adj(g, 'unaven') : 'na konci síl';
      v['g-hunger'] = g.hunger > 0.75 ? 'veľmi ' + adj(g, 'hladn') : g.hunger > 0.5 ? 'niečo by zjed' + (fem(g) ? 'la' : 'ol') : adj(g, 'najeden');
      v['g-plan'] = g.leave || S.clock >= liftCloseT() - 10 ? 'chystá sa domov' : g.energy < 0.2 ? (g.k ? 'ešte chvíľu a domov' : 'ešte jazdu či dve a domov') : g.k ? 'ostáva v stredisku' : 'ostáva lyžovať';
      v['g-spend'] = spendHtml(g);
      v['g-says'] = saysHtml(g);
    }
  } else if (sel && sel.k === 'l') {
    const l = sel.o, T = liftT(l), hrs = (clamp(S.clock, DAY_START, liftCloseT()) - DAY_START) / 60;
    v.sel = liftStatus(l);
    v['l-rides'] = String(l._rides || 0);
    v['l-load'] = hrs > 0.05 ? Math.round(100 * (l._rides || 0) / (liftPerHour(l) * hrs)) + ' % kapacity' : 'ešte nejazdí';
    v['l-wait'] = l._rides ? mins(l._wsum / l._rides) : 'bez čakania';
    v['l-wmax'] = mins(l._wmax || 0);
    v['l-qmax'] = (l._qmax || 0) + ' ľudí';
    v['l-q'] = l._queue.length ? l._queue.length + ' ľudí · asi ' + mins(liftWait(l)) : 'nikto';
    v['l-balk'] = (l._balk || 0) + ' ľudí';
    const cap = T.group / liftGap(l), qh = l._qh || [];
    let top = 12, bars = '';
    for (let i = 0; i < 36; i++) top = Math.max(top, qh[i] || 0);
    for (let i = 0; i < 36; i++) {
      const n = qh[i] || 0, w = n / cap;
      bars += `<i class="${w < 4 ? 'ok' : w < 9 ? 'mid' : 'bad'}" style="height:${n ? Math.max(6, Math.round(100 * n / top)) : 0}%"></i>`;
    }
    v['l-qh'] = bars;
  }
  else if (sel) {
    const b = sel.o, B = BUILDINGS[b.type], t = S.today;
    if (isPark(b)) {
      v['sp-c'] = Math.round(b.c) + ' zo 100';
      v['sp-g'] = String(skiers.reduce((a, s) => a + (s.fs ? 1 : 0), 0));
      v['sp-n'] = String(bDay(b).n);
      v['sp-h'] = String(t.hurt || 0);
    } else if (B.cap) {
      const d = bDay(b);
      v['b-now'] = b.off ? 'zatvorené' : (b._occ || 0) + ' z ' + B.cap;
      v['b-n'] = String(d.n);
      v['b-inc'] = fmt(d.inc);
      v['b-goods'] = (d.n ? '−' : '') + fmt(d.n * foodGoods(b));
      v['b-profit'] = signed(bProfit(b, d));
      v['b-full'] = String(d.full);
    } else if (SERVICE[b.type]) {
      const cnt = S.buildings.filter(o => o.type === b.type).length;
      const inc = b.type === 'hotel' ? (t.hotel || 0) * svcPrice('hotel') : t.inc[INC_KEY[b.type]] || 0;
      v['b-use'] = b.type === 'pozicovna' ? t.rent + ' z ' + RS.rentals * ECON.rentalCap : b.type === 'skola' ? t.school + ' z ' + RS.schools * ECON.schoolCap : (t.hotel || 0) + ' z ' + RS.hotels * ECON.hotelBeds;
      v['b-inc'] = fmt(inc);
      v['b-profit'] = signed(inc - bUpkeep(b) * cnt);
    } else if (B.su) Object.assign(v, summerLive(b));
    else if (b.type === 'parkovisko') v['b-use'] = Math.max(0, t.vis - (t.hotel || 0) - (t.spa || 0) - (t.train || 0)) + ' z ' + RS.parking;
  }
  if (tab === 'resort') for (const b of S.buildings) if (BUILDINGS[b.type].cap) v['f' + b.id] = foodRowText(b);
  v['night-now'] = S.today.night ? S.today.nightVis + ' hostí z ' + (S.today.nightExp || 0) + (nightNow ? '' : ', skončené')
    : S.nightOn === false ? 'vypnuté' : nightTried ? 'nekoná sa' : 'začne o 16:00';
  if (tab === 'guests') v.ops = opinionsHtml();
  return v;
}

function updatePanel() {
  if (panelHidden()) return;                      // zasunutá karta sa prekreslí až pri otvorení
  const panel = $('panel');
  if (panelDirty) {
    panelDirty = false;
    panel.innerHTML = tab === 'resort' ? panelResort() : tab === 'money' ? panelMoney() : tab === 'guests' ? panelGuests() : tab === 'team' ? panelTeam() : panelGoals();
    if (teamShow && tab === 'team') { const c = panel.querySelector(`[data-role="${teamShow}"]`); if (c) panel.scrollTop += c.getBoundingClientRect().top - panel.getBoundingClientRect().top - 10; teamShow = null; }
  }
  const v = liveVals();
  for (const el of panel.querySelectorAll('[data-live]')) {
    const val = v[el.dataset.live];
    if (val == null || el._v === val) continue;
    el._v = val;
    if (el.dataset.live === 'ops' || el.dataset.html != null) el.innerHTML = val; else el.textContent = val;
  }
}

function setTab(t) {
  tab = t;
  for (const b of $('tabs').querySelectorAll('button')) {
    b.classList.toggle('on', b.dataset.tab === t);
    b.setAttribute('aria-selected', b.dataset.tab === t ? 'true' : 'false');
  }
  panelDirty = true;
  if (compact()) mobSync();
}

function panelAction(act, el) {
  if (act !== 'team-fire') fireAsk = null;
  if (act !== 'rival-buy') rivalAsk = false;
  switch (act) {
    case 'sel-lift': {
      const l = liftById(Number(el.dataset.id));
      if (l) sel = { k: 'l', o: l };
      break;
    }
    case 'rival-loyal':
      if (startLoyal()) toast('Vernostné karty platia od zajtra dva týždne.', 'good');
      break;
    case 'rival-buy':
      if (!rivalAsk) { rivalAsk = true; break; }
      rivalAsk = false;
      if (buyRival()) { toast(RIVAL + ' je tvoje. Každý večer z neho príde podiel zo zisku.', 'good'); logMsg('Kúpené konkurenčné stredisko ' + RIVAL + '.'); }
      break;
    case 'proj-open': projOpen = projOpen === el.dataset.k ? null : el.dataset.k; break;
    case 'proj-buy': {
      const k = el.dataset.k, e = PROJ[k].st[pN(k)];
      if (projStart(k)) toast('Objednané: ' + PROJ[k].n + ', ' + e.n.toLowerCase() + '. Stavať sa začne v noci.', 'good');
      break;
    }
    case 'proj-show': projShow(el.dataset.k); break;
    case 'team-open':
      teamOpen = teamOpen === el.dataset.r ? null : el.dataset.r;
      break;
    case 'team-hire': {
      const r = el.dataset.r;
      if (hirePerson(r, Number(el.dataset.id))) { toast(S.team.who[r].n + ' nastupuje: ' + ROLES[r].n.toLowerCase() + '.', 'good'); teamOpen = null; }
      break;
    }
    case 'team-find': selectStaff(el.dataset.r, true); break;
    case 'team-raise': raisePerson(el.dataset.r); break;
    case 'team-bonus': bonusPerson(el.dataset.r); break;
    case 'team-train': {
      const r = el.dataset.r;
      if (trainPerson(r)) toast(S.team.who[r].n + ' odchádza na školenie, späť o ' + evDays(TRAIN_DAYS) + '.');
      break;
    }
    case 'team-fire': {
      const r = el.dataset.r;
      if (fireAsk === r) { firePerson(r); fireAsk = null; panelDirty = true; return; }
      fireAsk = r; panelDirty = true;
      return;
    }
    case 'up-open':
      upOpen = upOpen === el.dataset.k ? null : el.dataset.k;
      break;
    case 'up-buy':
      if (sel && sel.k === 'l' && upgradeLift(sel.o, el.dataset.k)) {
        toast('Objednané: ' + LIFT_UPS[sel.o.type][el.dataset.k].n.toLowerCase() + '. ' + (S.day + 1 >= SEASON_DAYS ? 'Práce prebehnú v lete.' : 'Montéri nastúpia dnes v noci.'), 'good');
        upOpen = null;
      }
      break;
    case 'maint':
      setMaint(Number(el.dataset.v));
      break;
    case 'sel-b': {
      const b = S.buildings.find(o => o.id === Number(el.dataset.id));
      if (b) { sel = { k: 'b', o: b }; if (MODE3D) { R3.follow = null; focus3D(b.x + 0.5, b.y + 0.5, 12); } }
      break;
    }
    case 'svc-level':
      if (sel && sel.k === 'b' && SERVICE[sel.o.type]) setSvcLevel(sel.o.type, Number(el.dataset.v));
      break;
    case 'stats': showStats(); break;
    case 'su-last': S.su.last = S.su.last ? 0 : 1; panelDirty = true; break;
    case 'night':
      setNightOn(el.dataset.v === '1');
      break;
    case 'tech':
      if (sel && sel.k === 'l') showTech(sel.o.type, sel.o); else if (sel && sel.k === 'b') showTech(sel.o.type);
      break;
    case 'layer-cover':
      setLayer(mapLayer === 'cover' ? '' : 'cover');
      break;
    case 'layer-aval':
      setLayer(mapLayer === 'aval' ? '' : 'aval');
      break;
    case 'sn-map': { const q = snState(); if (q) snowShow(q); break; }
    case 'sn-build': {
      const q = snState(), p = q && q.spots[0], c = p && placeCheck('delo', p.x, p.y);
      if (!c) break;
      if (!c.ok) { toast('Snežné delo: ' + c.msg + '.', 'warn'); break; }
      snowShow(q);
      placeBuilding('delo', p.x, p.y); rebuildNav();
      const left = snState();
      toast('Snežné delo stojí.' + (left && left.spots.length ? ' Ďalšie miesto je vyznačené na mape.' : ' Snežiť bude v noci od −2 °C.'), 'good');
      break;
    }
    case 'av-auto':
      S.av.auto = Number(el.dataset.v); panelDirty = true; saveLocal();
      break;
    case 'food-level':
      if (sel && sel.k === 'b') setFoodLevel(sel.o, Number(el.dataset.v));
      break;
    case 'toggle-b':
      if (sel && sel.k === 'b') setBuildingOpen(sel.o, !!sel.o.off);
      break;
    case 'run-rival': if (el.dataset.v === '1') S.rd.hide = 1; else delete S.rd.hide; panelDirty = true; saveLocal(); return;
    case 'park-run': { const b = S.buildings.find(o => o.id === Number(el.dataset.id)); if (b) runGo(parkCourse(b), false); return; }
    case 'park-shape': if (sel && sel.k === 'b' && isPark(sel.o)) sel.o.mn = Number(el.dataset.v); break;
    case 'park-up':
      if (sel && sel.k === 'b' && isPark(sel.o) && parkUp(sel.o)) toast('Snowpark je väčší: ' + PARK.seg[sel.o.lv - 1] + ' prekážok.', 'good');
      break;
    case 'run': runGo(rdCourse(liftById(Number(el.dataset.id)), Number(el.dataset.to)), el.dataset.v === '1', el.dataset.fore === '1'); return;
    case 'g-cab':
      if (sel && sel.k === 'b') selectGroomer(R3.groomers.findIndex(g => g.b === sel.o));
      break;
    case 'g-eye':
      eyeSet(el.dataset.v === '1');
      break;
    case 'g-worst':
      extremeGuest(-1);
      break;
    case 'g-best':
      extremeGuest(1);
      break;
    case 'unsel':
      sel = null;
      break;
    case 'toggle-lift':
      if (sel && sel.k === 'l') setLiftOpen(sel.o, !sel.o.open);
      break;
    case 'demolish-sel':
      if (sel && sel.k !== 'g') { demolishAt(sel.k === 'l' ? sel.o.x1 : sel.o.x, sel.k === 'l' ? sel.o.y1 : sel.o.y, false); sel = null; }
      break;
    case 'loan-take':
      if (!takeLoan()) toast('Banka viac nepožičia.', 'warn');
      break;
    case 'loan-repay':
      if (!repayLoan()) toast(S.loan <= 0 ? 'Žiadny dlh nemáš.' : 'Na splátku nemáš dosť peňazí.', 'warn');
      break;
    case 'marketing':
      if (!startMarketing()) toast('Na kampaň nemáš dosť peňazí.', 'warn');
      else toast('Kampaň beží, účinok uvidíš od zajtra.', 'good');
      break;
  }
  panelDirty = true;
  updateHud();
}

/* ---------- Okná ---------- */

function showModal(html) {
  $('modal-card').classList.remove('wide');
  stHideTip();
  $('modal-card').innerHTML = html;
  $('modal').hidden = false;
  modalOpen = true;
  const b = $('modal-card').querySelector('.btn');
  if (b) b.focus({ preventScroll: true });
  $('modal-card').scrollTop = 0;
}
function closeModal() { stHideTip(); $('modal').hidden = true; modalOpen = false; }

/* Technika: skutočná predloha zariadenia, pri lanovke aj jej vlastné údaje. */
function showTech(key, l) {
  const Tc = l ? liftSpec(l) : TECH[key], L = l ? liftT(l) : LIFT_TYPES[key], rows = r => r.map(q => `<div class="row"><span>${q[0]}</span><span>${q[1]}</span></div>`).join('');
  let own = '';
  if (l && L) {
    const t = liftTech(l);
    own = `<h3>${esc(l.name)}</h3><div>${rows([
      ['Šikmá dĺžka', nf(t.len) + ' m'],
      ['Dolná stanica', nf(t.lo) + ' m n. m.'],
      ['Horná stanica', nf(t.hi) + ' m n. m.'],
      ['Prevýšenie', t.dh + ' m'],
      ['Priemerný sklon trate', t.slope + ' %'],
      ['Podpery', t.towers],
      ['Jazda pri ' + String(Tc.v).replace('.', ',') + ' m/s', t.ride.toLocaleString('sk-SK', { maximumFractionDigits: 1 }) + ' min'],
      ['Počet ' + Tc.unit, 'asi ' + t.units],
      ['Potrebný výkon pohonu', 'asi ' + t.kw + ' kW']
    ])}</div>
    <p class="note">Jazda, počet ${Tc.unit} a výkon sú odhad pre skutočnú lanovku tejto dĺžky s kapacitou ${nf(Tc.q)} osôb za hodinu.</p>`;
  }
  const game = L ? `V hre je prevádzka zmenšená: ${L.name.toLowerCase()} odvezie ${Math.round(L.group / L.interval * 60)} ľudí za hodinu a meria najviac ${nf(L.maxLen * TILE_M)} m.` : Tc.game;
  showModal(`<p class="eyebrow">Technika${Tc.code ? ' · ' + Tc.code : ''}</p>
    <h2 id="modal-title">${Tc.full}</h2>
    <p class="sub">${Tc.cls}</p>
    ${own}
    ${Tc.rows.length ? `<h3>Skutočná predloha</h3><div>${rows(Tc.rows)}</div>` : ''}
    ${Tc.info.map(q => `<p>${q}</p>`).join('')}
    ${game ? `<p class="note">${game}</p>` : ''}
    <div class="btns"><button type="button" class="btn primary" data-m="close">Zavrieť</button><button type="button" class="btn" data-m="tech-index">Celá technika</button></div>`);
}
function showTechIndex() {
  showModal(`<p class="eyebrow">Technika</p>
    <h2 id="modal-title">Ako funguje stredisko</h2>
    <p>Zariadenia v hre majú skutočné predlohy. Vyber si, o čom chceš vedieť viac.</p>
    <div class="techlist">${TECH_ORDER.map(k => `<button type="button" data-m="tech:${k}"><b>${techName(k)}</b><span>${TECH[k].full}${TECH[k].code ? ' · ' + TECH[k].code : ''}</span></button>`).join('')}</div>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Zavrieť</button></div>`);
}

function showWelcome() {
  const other = S.mt !== 'dolina', M = MT();
  showModal(`<h2 id="modal-title">${other ? M.n : 'Vitaj v Bielej doline'}</h2>
    <p>Dedina pod kopcom ti zverila jeden vlek a kúsok svahu. Sprav z nich stredisko, o ktorom sa bude hovoriť.</p>${other ? `<p><b>Rada pre túto horu:</b> ${M.tip}</p>` : ''}
    <p>Každá hora má tri úlohy za bronzovú, striebornú a zlatú medailu. Nájdeš ich v karte Ciele.</p>
    <p>Návod ťa prevedie prvým dňom: postavíš bufet, rozšíriš zjazdovku, pridáš druhú lanovku a pozrieš si účty. Zaberie pár minút a môžeš ho kedykoľvek ukončiť.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="guide">Začať s návodom</button><button type="button" class="btn" data-m="start">Začať bez návodu</button><button type="button" class="btn" data-m="scen">Iná hora alebo scenár</button><button type="button" class="btn" data-m="saves">Mám uloženú hru</button></div>`);
}
function showHelp() {
  showModal(`<h2 id="modal-title">Ako hrať</h2>
    <ol>
      <li><span><b>Zjazdovky kresli ťahaním.</b> Musia viesť od hornej stanice stále dolu, až k dedine alebo k dolnej stanici niektorej lanovky.</span></li>
      <li><span><b>Lanovku postavíš dvoma klikmi.</b> Najprv dolná stanica, potom horná. Výkričník na stanici znamená, že od nej nevedie zjazdovka.</span></li>
      <li><span><b>Hostia chcú jesť, požičať si lyže a nečakať v rade.</b> Čo im chýba, nájdeš v karte Hostia.</span></li>
      ${MODE3D ? '<li><span><b>Zajazdi si s hosťami.</b> Klikni na lyžiara a uvidíš svah jeho očami. Ťahaním sa obzeráš, Esc ťa vráti na mapu. Po zatvorení lanoviek sa rovnako sadne do ratraka.</span></li><li><span><b>Zlyžuj si to sám.</b> V karte Stredisko alebo v karte lanovky vyber zjazdovku a choď slalom na čas. Zatáčaš šípkami alebo A a D, hore je zjazdový postoj, dole brzda. Na telefóne drž ľavú alebo pravú stranu obrazu, obe naraz brzdia.</span></li>' : ''}
      <li><span><b>Postav snowpark.</b> Patrí na modrú alebo červenú zjazdovku a priláka snoubordistov. Nechaj vedľa neho voľný pruh, aby ho začiatočníci mohli obísť, a dávaj ho v noci upravovať.${MODE3D ? ' V jeho karte si môžeš zaskákať aj ty: vo vzduchu sa točíš šípkami a dopadnúť treba na násobok 180°.' : ''}</span></li>
      <li><span><b>Cenu skipasu určuješ ty.</b> Drahý skipas ľudí odradí, lacný stredisko neuživí.</span></li>
      <li><span><b>Občas sa niečo stane.</b> Výpadok prúdu, úraz či školský zájazd: hra sa zastaví a ty rozhodneš, čo s tým.</span></li>
      <li><span><b>Na strmých svahoch hrozia lavíny.</b> Po silnom snežení sa ráno rozhodneš, či ohrozené zjazdovky zavrieť, odstreliť sneh, alebo riskovať. Mapa Lavíny ukáže nebezpečné miesta a kam patria zábrany.</span></li>
      <li><span><b>Bez snehu sa svah zavrie.</b> Dole pri dedine ho býva najmenej. Hra ťa podľa predpovede varuje až štyri dni vopred a poradí, kam postaviť snežné delo.</span></li>
      <li><span><b>Lanovky sa kazia.</b> V karte Stredisko si vyberieš, koľko dáš na údržbu, a nájdeš tam aj predpoveď počasia na tri dni. Klikni na lanovku a môžeš ju aj modernizovať.</span></li>
      <li><span><b>Väčšiemu stredisku pomôžu ľudia.</b> V karte Ľudia vyberieš z uchádzačov na päť miest. V malom stredisku sa ich mzda ešte nevráti.</span></li>
      <li><span><b>V lete sa nemusí zatvárať.</b> Po zime môžeš na dva týždne pustiť sedačku či kabínku turistom a cyklistom. Vyhliadka, lanové centrum a bikepark ich prilákajú viac.</span></li>
      <li><span><b>Nie si tu jediný.</b> V druhej sezóne otvoria vo vedľajšej doline konkurenčné stredisko. Kto má navrch, uvidíš v karte Ciele.</span></li>
      <li><span><b>Keď už všetko stojí, začni vo veľkom.</b> Od druhej sezóny sú v karte Ciele štyri veľké projekty: druhý vrchol, železnica, kúpele a nové centrum dediny.</span></li>
      <li><span><b>Pozri sa, čo zarába.</b> Ročný prehľad v karte Financie porovná sezóny, zimu s letom aj jednotlivé odvetvia.</span></li>
      <li><span><b>Hora mení hru.</b> Pri novej hre si vyberieš zo štyroch a na každej môžeš získať tri medaily. Na nízkych lúkach bojuješ o sneh, v strmom kotli o začiatočníkov.</span></li>
      <li><span><b>Pomýliť sa môžeš.</b> Krok späť vráti dnešnú stavbu, zjazdovku aj búranie za plnú sumu. Ráno už platí všetko natrvalo.</span></li>
    </ol>
    ${MODE3D ? '<p class="note"><b>Kamera:</b> koliesko približuje až k jednotlivým hosťom, pravé tlačidlo myši otáča, s nástrojom Výber mapu posúvaš ťahaním. Fungujú aj klávesy W A S D, Q a E na otáčanie, R a F na priblíženie. Na dotykovej obrazovke použi dva prsty.</p>' : ''}
    <p class="note">Medzerník pozastaví čas, klávesy 1 až 5 menia rýchlosť (¼× je pomalý chod na pozeranie zblízka, 40× preletí deň za pár sekúnd), Ctrl+Z alebo Cmd+Z je krok späť, M vypne zvuk, Esc zruší nástroj.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="${S.over ? 'over' : 'close'}">Späť do hry</button>${S.over ? '' : '<button type="button" class="btn" data-m="guide">Spustiť návod</button>'}</div>`);
}

/* Udalosť: hra stojí, kým sa hráč nerozhodne. Tlačidlá ožijú až o chvíľu, aby ich netrafil klik mierený na mapu. */
let evShownT = 0;
function showEvent(L) {
  evShownT = performance.now();
  showModal(`<p class="eyebrow">Udalosť · ${dateStr(calDay())} · ${clockStr(S.clock)}</p>
    <h2 id="modal-title">${esc(L.t)}</h2>
    <p>${esc(L.text)}</p>
    <div class="choices">${L.opts.map((o, i) => `<button type="button" class="choice" data-m="ev:${i}"${o.c && S.money < o.c ? ' disabled' : ''}>
      <b>${esc(o.t)}</b><span class="cost${o.c ? '' : ' free'}">${o.c ? fmt(o.c) : 'bez nákladov'}</span><span class="d">${esc(o.d)}${o.c && S.money < o.c ? ' Na toto nemáš dosť peňazí.' : ''}</span></button>`).join('')}</div>
    <p class="note">V pokladni máš ${fmt(S.money)}, reputácia je ${Math.round(S.rep)}.</p>`);
  $('modal-card').focus({ preventScroll: true });
}
function pickEvent(k) {
  if (performance.now() - evShownT < 450) return;
  const rep = S.rep, m = S.money, r = evChoose(k);
  if (!r) return;
  const dr = Math.round((S.rep - rep) * 10) / 10, dm = Math.round(S.money - m);
  logMsg(r.t + ': ' + r.res);
  updateHud();
  showModal(`<p class="eyebrow">${esc(r.o)}</p>
    <h2 id="modal-title">${esc(r.t)}</h2>
    <p>${esc(r.res)}</p>
    ${dm || dr ? `<div>${dm ? `<div class="row"><span>Pokladňa</span><span class="${dm > 0 ? 'pos' : 'neg'}">${signed(dm)}</span></div>` : ''}${dr ? `<div class="row"><span>Reputácia</span><span class="${dr > 0 ? 'pos' : 'neg'}">${(dr > 0 ? '+' : '−') + String(Math.abs(dr)).replace('.', ',')}</span></div>` : ''}</div>` : ''}
    <div class="btns"><button type="button" class="btn primary" data-m="close">Pokračovať</button></div>`);
}

function showSeason(p) {
  const profit = p.inc - p.exp;
  showModal(`<h2 id="modal-title">Koniec ${p.season}. sezóny</h2>
    <p>Sneh sa roztopil a lanovky stoja. Takto dopadla zima:</p>
    <div>
      <div class="row"><span>Hostia</span><span>${Math.round(p.vis).toLocaleString('sk-SK')}</span></div>
      <div class="row"><span>Príjmy</span><span>${fmt(p.inc)}</span></div>
      <div class="row"><span>Prevádzkové výdavky</span><span>${fmt(p.exp)}</span></div>
      <div class="row total"><span>${profit >= 0 ? 'Zisk z prevádzky' : 'Strata z prevádzky'}</span><span class="${profit >= 0 ? 'pos' : 'neg'}">${signed(profit)}</span></div>
      <div class="row"><span>Výstavba</span><span>${fmt(p.build)}</span></div>
      <div class="row"><span>Údržba po zime a úroky</span><span>${fmt(p.summer)}</span></div>
      <div class="row total"><span>V pokladni</span><span>${fmt(S.money)}</span></div>
    </div>
    ${p.block ? `<p class="note">${p.block === 'lift' ? 'Leto sa dá otvoriť, len keď od dediny vedie sedačka alebo kabínka so zjazdovkou. Vlek turistov ani cyklistov nevyvezie. ' : ''}Nová sezóna sa otvára v sobotu 1. decembra.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Otvoriť ${S.season}. sezónu</button><button type="button" class="btn" data-m="stats">Ročný prehľad</button></div>` : summerOffer()}`);
}
/* Ponuka po zime: otvoriť leto alebo počkať na sneh. */
function summerOffer() {
  const g = summerGuess(), miss = ['vyhliadka', 'lanpark', 'bikepark'].filter(k => !S.buildings.some(b => b.type === k)).map(k => BUILDINGS[k].name.toLowerCase());
  return `<h3>Čo s letom?</h3>
    <p>Od 1. do ${SUMMER_DAYS}. júla sa dá otvoriť pre turistov, rodiny a cyklistov. Vyvezie ich sedačka alebo kabínka, dolu idú po zelených svahoch.</p>
    <div>
      <div class="row"><span>Odhad hostí v bežný deň</span><span>${g.vis}</span></div>
      <div class="row"><span>Odhad ${g.net >= 0 ? 'zisku' : 'straty'} denne</span><span class="${g.net >= 0 ? 'pos' : 'neg'}">${signed(Math.round(g.net / 50) * 50)}</span></div>
    </div>
    ${miss.length ? `<p class="note">Hostí pritiahnu letné stavby, ktoré ti chýbajú: ${miss.join(', ')}. Postaviť ich môžeš hneď po otvorení, nájdeš ich v ponuke Na leto.</p>` : ''}
    <div class="btns"><button type="button" class="btn${g.net >= 0 ? ' primary' : ''}" data-m="su:1">Otvoriť leto</button>
      <button type="button" class="btn${g.net >= 0 ? '' : ' primary'}" data-m="su:0">Preskočiť na ${S.season}. sezónu</button>
      <button type="button" class="btn" data-m="stats">Ročný prehľad</button></div>`;
}
function showSummerOffer() { showModal(`<h2 id="modal-title">Koniec ${S.season - 1}. sezóny</h2>${summerOffer()}`); }
function showSummerEnd(p) {
  const profit = p.inc - p.exp;
  showModal(`<h2 id="modal-title">Leto sa skončilo</h2>
    <p>Kosačky sú odložené a na hrebeni leží prvý sneh. Takto dopadlo leto po ${p.year}. sezóne:</p>
    <div>
      <div class="row"><span>Hostia</span><span>${Math.round(p.vis).toLocaleString('sk-SK')}</span></div>
      <div class="row"><span>Príjmy</span><span>${fmt(p.inc)}</span></div>
      <div class="row"><span>Prevádzkové výdavky</span><span>${fmt(p.exp)}</span></div>
      <div class="row total"><span>${profit >= 0 ? 'Zisk z leta' : 'Strata z leta'}</span><span class="${profit >= 0 ? 'pos' : 'neg'}">${signed(profit)}</span></div>
      <div class="row"><span>Výstavba</span><span>${fmt(p.build)}</span></div>
      <div class="row total"><span>V pokladni</span><span>${fmt(S.money)}</span></div>
    </div>
    <p class="note">Zimný skipas je opäť za ${fmt(S.price)}. Cena letného lístka sa zapamätá na budúci rok.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="close">Otvoriť ${S.season}. sezónu</button><button type="button" class="btn" data-m="stats">Ročný prehľad</button></div>`);
}
function summerSection() {
  if (!S.su) return '';
  const left = SUMMER_DAYS - S.su.d, last = S.su.last || left <= 1;
  return `<section><h3>Letná prevádzka</h3>
    <div class="row"><span>Do konca</span><span>${last ? 'dnes je posledný deň' : evDays(left)}</span></div>
    <div class="row"><span>Turisti</span><span data-live="su-pes"></span></div>
    <div class="row"><span>Rodiny</span><span data-live="su-rod"></span></div>
    <div class="row"><span>Cyklisti</span><span data-live="su-bic"></span></div>
    <p class="note">Vleky, požičovňa lyží a lyžiarska škola v lete stoja. Modernizácie lanoviek sú hotové do rána.</p>
    ${left > 1 ? `<div class="btns"><button type="button" class="btn" data-act="su-last">${S.su.last ? 'Predsa nechať otvorené' : 'Dnes večer leto ukončiť'}</button></div>` : ''}
  </section>`;
}
function summerGuests() {
  const d = RS.su, all = d.pes + d.bic + d.rod, pc = v => Math.round(100 * v / all) + ' %';
  return `<div class="row"><span>Turisti</span><span>${pc(d.pes)}</span></div><div class="row"><span>Rodiny</span><span>${pc(d.rod)}</span></div><div class="row"><span>Cyklisti</span><span>${pc(d.bic)}</span></div>
    <p class="note">Turistov láka výška a vyhliadka, rodiny lanové centrum a cyklistov bikepark s dlhými zjazdovkami. V daždi príde len tretina.</p>`;
}
/* Karta letnej stavby. */
function summerCard(b) {
  const B = BUILDINGS[b.type], y = b.prev, tt = b.tot, bike = b.type === 'bikepark', far = b.type === 'vyhliadka' && !viewLift(b), n = S.buildings.filter(o => o.type === b.type).length;
  return `<div class="card${far ? ' alert' : ''}">
    <h4>${esc(B.name)}</h4>
    <p class="sub">${TECH[b.type].full}</p>
    <p class="note">${esc(B.desc)}</p>
    ${far ? '<p class="note"><b>Hostia sem nezájdu.</b> Horná stanica sedačky alebo kabínky je priďaleko.</p>' : ''}
    ${S.su ? `<h5>Dnes</h5>
    ${bike ? '' : '<div class="row"><span>Práve tu</span><span data-live="b-now"></span></div>'}
    <div class="row"><span>${bike ? 'Požičané bicykle' : 'Návštevníci'}</span><span data-live="b-n"></span></div>
    <div class="row"><span>Tržba</span><span data-live="b-inc"></span></div>
    <div class="row"><span>Prevádzka</span><span>−${fmt(bUpkeep(b) * (bike ? n : 1))}</span></div>
    <div class="row"><span><b>Zisk zatiaľ</b></span><span data-live="b-profit"></span></div>
    ${bike ? '<p class="note">Cyklisti kupujú aj letný lístok, ten sa ráta zvlášť.' + (n > 1 ? ' Čísla sú spolu za všetky bikeparky.' : '') + '</p>' : ''}` : '<p class="note">V zime je zatvorené a nič nestojí. Zarábať začne, keď po sezóne otvoríš leto.</p>'}
    ${y || tt ? `<h5>Predtým</h5>${y ? `<div class="row"><span>Naposledy</span><span>${y.n} hostí · ${signed(y.profit)}</span></div>` : ''}
    ${tt ? `<div class="row"><span>Spolu za ${evDays(tt.days)}</span><span>${tt.n.toLocaleString('sk-SK')} hostí · ${signed(tt.profit)}</span></div>` : ''}` : ''}
    <div class="btns"><button type="button" class="btn" data-act="tech">O zariadení</button><button type="button" class="btn" data-act="demolish-sel">Zbúrať</button></div>
  </div>`;
}
function summerLive(b) {
  const B = BUILDINGS[b.type], t = S.today;
  if (b.type === 'bikepark') { const n = S.buildings.filter(o => o.type === b.type).length, inc = t.inc.bike || 0; return { 'b-n': (t.bikes || 0) + ' z ' + n * SU.bikeCap, 'b-inc': fmt(inc), 'b-profit': signed(inc - bUpkeep(b) * n) }; }
  const d = bDay(b);
  return { 'b-now': (b._occ || 0) + ' z ' + B.slots, 'b-n': String(d.n), 'b-inc': fmt(d.inc), 'b-profit': signed(d.inc - bUpkeep(b)) };
}

function summerPick(open) {
  if (!S.su || !S.su.ask) { closeModal(); return; }
  const was = S.price;
  summerChoose(open);
  closeModal();
  terrainDirty = staticDirty = panelDirty = true;
  sel = null; setTab('resort'); updateHud(); saveLocal();
  if (open) toast('Leto je otvorené. Letný lístok stojí ' + fmt(was) + ', cenu môžeš zmeniť hore.', 'good');
}

function showGameOver() {
  showModal(`<h2 id="modal-title">Stredisko zavrela banka</h2>
    <p>Pokladňa ostala priveľmi dlho hlboko v mínuse a veritelia si prevzali lanovky. Biela dolina prežila ${S.season} ${S.season === 1 ? 'sezónu' : S.season < 5 ? 'sezóny' : 'sezón'}.</p>
    <div class="btns"><button type="button" class="btn primary" data-m="${S.sc ? 'new:' + S.sc.id : 'new'}">Skúsiť to znova</button><button type="button" class="btn" data-m="scen">Iná hra</button><button type="button" class="btn" data-m="saves">Uložené hry</button></div>`);
}

/* ---------- Uložené hry ---------- */

let svAsk = null, svMsg = '', svPaste = false, svCode = '';
const IN_FRAME = !!window.claude;             // v artefakte prehliadač sťahovanie nedovolí, ostáva kód
const liftWord = n => n + (n === 1 ? ' lanovka' : n > 1 && n < 5 ? ' lanovky' : ' lanoviek');
const whenText = s => (s.su ? 'leto po ' + (s.season - 1) + '. sezóne, ' + (s.su.d + 1) + '. deň' : s.season + '. sezóna, ' + (s.day + 1) + '. deň');
const saveInfo = g => `${!g.S.sc && g.S.mt && g.S.mt !== 'dolina' ? MOUNTAINS[g.S.mt].n + ' · ' : ''}${whenText(g.S)} · ${fmt(g.S.money)} · ${liftWord(g.S.lifts.length)}`;
const saveWhen = g => (g.at ? 'uložené ' + new Date(g.at).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
function showSaves(msg) {
  svMsg = msg || '';
  svCode = '';                                  // kód je hotový ešte pred kliknutím, Safari inak kopírovanie odmietne
  gameCode().then(c => { svCode = c; }, () => { /* pripraví sa pri kliknutí */ });
  const ask = (a, t, q) => `<button type="button" class="btn${svAsk === a ? ' primary' : ''}" data-m="sv:${a}">${svAsk === a ? q : t}</button>`;
  const slot = n => {
    const g = slotRead(n);
    return `<div class="slot"><div><b>Miesto ${n}</b><span>${g ? saveInfo(g) : 'prázdne'}</span>${g ? `<span>${saveWhen(g)}</span>` : ''}</div>
      <div class="btns">${S.over ? '' : g ? ask('save-' + n, 'Uložiť sem', 'Naozaj prepísať?') : `<button type="button" class="btn" data-m="sv:save-${n}">Uložiť sem</button>`}
      ${g ? ask('load-' + n, 'Načítať', 'Naozaj načítať?') + ask('del-' + n, 'Zmazať', 'Naozaj zmazať?') : ''}</div></div>`;
  };
  const z = slotRead(SLOT_BACKUP), top = $('modal-card').scrollTop, was = !$('modal').hidden && !!$('modal-card').querySelector('.slots');
  showModal(`<h2 id="modal-title">Uložené hry</h2>
    ${svMsg ? `<p class="svmsg" role="status">${esc(svMsg)}</p>` : ''}
    <p class="note">Rozohraná hra: ${saveInfo({ S })}. Ukladá sa sama každé ráno a keď zo stránky odídeš. Načítaná hra začína deň vždy od rána, stavby ti ostanú.</p>
    <div class="slots">${SLOTS.map(slot).join('')}
      ${z ? `<div class="slot"><div><b>Záloha</b><span>${saveInfo(z)}</span><span>hra, ktorú naposledy nahradila iná</span></div><div class="btns">${ask('load-' + SLOT_BACKUP, 'Načítať', 'Naozaj načítať?')}</div></div>` : ''}
    </div>
    <h3>Prenos do iného zariadenia</h3>
    <p class="note">Hry ostávajú v tomto prehliadači. Do telefónu alebo iného počítača ich prenesieš ${IN_FRAME ? 'kódom' : 'súborom alebo kódom'}.</p>
    <div class="btns">
      ${IN_FRAME ? '' : '<button type="button" class="btn" data-m="sv:file">Stiahnuť súbor</button>'}
      <button type="button" class="btn" data-m="sv:copy">Skopírovať kód</button>
      <label class="btn filebtn">Načítať súbor<input type="file" id="sv-file" accept=".json,application/json"></label>
      <button type="button" class="btn" data-m="sv:paste" aria-expanded="${svPaste}">Vložiť kód</button>
    </div>
    ${svPaste ? '<div class="paste"><label for="sv-code">Kód hry z iného zariadenia</label><textarea id="sv-code" rows="4" spellcheck="false" autocomplete="off"></textarea><div class="btns"><button type="button" class="btn primary" data-m="sv:use">Načítať hru z kódu</button></div></div>' : ''}
    <div class="btns"><button type="button" class="btn primary" data-m="${S.over ? 'over' : 'close'}">Zavrieť</button></div>`);
  if (was) $('modal-card').scrollTop = top;
}
/* Spoločné pre novú, načítanú aj prenesenú hru. */
function afterLoad() {
  sel = null; liftStart = null; flakes.length = 0; teamOpen = null; upOpen = null; fireAsk = null;
  terrainDirty = true; staticDirty = true; panelDirty = true;
  setTab('resort');
  setSpeed(S.over ? 0 : SPEEDS.includes(S.speed) ? S.speed : 1);
  sheetSet(null); toolPrices(); setTool(toolByKind('select'));
  updateHud(); guideShown = -2; guideTick();
  medalKeep();
}
function useGame(g, bad) {
  if (!g) { showSaves(bad); return; }
  if (!replaceGame(g.S)) { afterLoad(); showSaves('Hru sa nepodarilo spustiť, je poškodená. Tvoja rozohraná hra ostala.'); return; }
  svPaste = false; S.intro = false;
  afterLoad(); closeModal();
  if (S.over) { showGameOver(); return; }
  toast('Hra je načítaná: ' + whenText(S) + '.', 'good');
  if (S.su && S.su.ask) showSummerOffer();
}
async function savesAction(a) {
  const [act, n] = a.split('-');
  if (['save', 'load', 'del'].includes(act)) {
    if (svAsk !== a && slotRead(n)) { svAsk = a; showSaves(); const b = $('modal-card').querySelector(`[data-m="sv:${a}"]`); if (b) b.focus({ preventScroll: true }); return; }
    svAsk = null;
    if (act === 'load') { useGame(slotRead(n), 'Táto uložená hra sa nedá prečítať.'); return; }
    if (act === 'del') { slotDel(n); showSaves('Miesto ' + n + ' je voľné.'); return; }
    showSaves(slotPut(n, packGame()) ? 'Hra je uložená na miesto ' + n + '.' : 'Uložiť sa nepodarilo, prehliadač nedovolí zapisovať alebo je úložisko plné.');
    return;
  }
  svAsk = null;
  if (act === 'paste') { svPaste = !svPaste; showSaves(); if (svPaste) $('sv-code').focus(); return; }
  if (act === 'use') { const t = $('sv-code').value; useGame(await readCode(t), t.trim() ? 'Tento kód nie je celá hra Biela dolina. Skopíruj ho znova od začiatku po koniec.' : 'Najprv vlož kód.'); return; }
  if (act === 'file') {
    const u = URL.createObjectURL(new Blob([JSON.stringify(packGame())], { type: 'application/json' })), l = document.createElement('a');
    l.href = u; l.download = 'biela-dolina-sezona-' + S.season + (S.su ? '-leto' + (S.su.d + 1) : '-den-' + (S.day + 1)) + '.json';
    l.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
    showSaves('Súbor s hrou sa sťahuje.');
    return;
  }
  if (act === 'copy') {
    const code = svCode || await gameCode();
    try { await navigator.clipboard.writeText(code); showSaves('Kód je skopírovaný. V druhom zariadení otvor Uložené hry a zvoľ Vložiť kód.'); }
    catch (e) { svPaste = true; showSaves('Kopírovanie prehliadač nedovolil. Kód je v poli nižšie, označ ho a skopíruj ručne.'); $('sv-code').value = code; $('sv-code').select(); }
  }
}
async function savesFile(f) {
  svAsk = null;
  if (f.size > GAME_MAX) { showSaves('Súbor je príliš veľký, toto nie je uložená hra.'); return; }
  let t = '';
  try { t = await f.text(); } catch (e) { /* spracuje sa ako zlý súbor */ }
  useGame(await readCode(t), 'Tento súbor nie je uložená hra Biela dolina.');
}

function doUndo() {
  if (S.over) return;
  const r = undoLast();
  if (!r) { toast('Dnes nie je čo vrátiť.'); return; }
  if (!r.ok) { toast('Na vrátenie nemáš dosť peňazí: ' + r.name + ', ' + fmt(-r.money) + '.', 'warn'); return; }
  liftStart = null;
  if (sel && sel.k !== 'g' && !(sel.k === 'l' ? S.lifts : S.buildings).includes(sel.o)) sel = null;
  toast('Vrátené: ' + r.name + (r.money ? ', ' + signed(r.money) : '') + '.', 'good');
  updateUndo(); updateHud();
}
function updateUndo() {
  const b = $('btn-undo'), a = undoLog[undoLog.length - 1], t = a ? undoName(a) : 'dnes nie je čo vrátiť';
  if (!b) return;
  b.disabled = !a;
  const c = b.querySelector('.ct');
  if (c.textContent !== t) c.textContent = t;
}

function showNewGame() {
  const rec = scRecords();
  const row = (id, n, d, side) => `<button type="button" class="choice" data-m="${id ? 'new:' + id : 'mts'}"><b>${n}</b><span class="cost free">${side}</span><span class="d">${d}</span></button>`;
  showModal(`<h2 id="modal-title">Nová hra</h2>
    <p>Vo voľnej hre si vyberieš horu, scenáre majú svoju.${S.over || S.intro ? '' : ' Rozohraná hra sa odloží do zálohy medzi uložené hry a nahradí predošlú zálohu.'}</p>
    <div class="choices">
      ${row('', 'Voľná hra', 'Štyri hory na výber, bez termínu a od jedného vleku. V druhej sezóne sa vo vedľajšej doline objaví konkurencia.', '')}
      ${Object.keys(SCENARIOS).map(id => { const c = SCENARIOS[id]; return row(id, c.n, c.d + ' Termín: ' + seasonsOf(c.lim) + '.', rec[id] ? starsHtml(rec[id].s) : HARD[c.hard]); }).join('')}
    </div>
    <div class="btns">
      <button type="button" class="btn" data-m="${S.over ? 'over' : 'close'}">Späť</button>
      ${S.over || S.intro ? '' : '<button type="button" class="btn" data-m="saves">Najprv uložiť</button>'}
    </div>`);
  $('modal-card').focus({ preventScroll: true });
}

/* sc = scenár, mt = hora voľnej hry, sd = konkrétny tvar z ponuky */
function freshGame(sc, mt, sd) {
  if (!S.over && !S.intro) slotPut(SLOT_BACKUP, packGame());        // nedotknutá hra zálohu neprepíše
  evLive = null;
  newGame(sd || 1 + Math.floor(Math.random() * 9000), SCENARIOS[sc] ? sc : '', mt);
  mtPick = null;
  if (S.sc) S.intro = false;
  saveLocal();
  afterLoad();
  if (S.sc) showScenarioIntro(); else showWelcome();
}

/* ---------- Veľkosť mapy ---------- */

function resize() {
  const wrap = $('mapwrap'), fr = $('mapframe');
  if (MODE3D) {
    const w3 = fr.clientWidth, h3 = fr.clientHeight;
    if (w3 > 50 && h3 > 50) resize3D(w3, h3, Math.min(2, window.devicePixelRatio || 1));
    return;
  }
  let w = wrap.clientWidth;
  if (compact()) w = Math.min(w, Math.floor((wrap.clientHeight - ($('guide').hidden ? 0 : $('guide').offsetHeight)) * W / H));
  else {
    const g = $('guide'), availH = wrap.clientHeight - $('hint').offsetHeight - 8 - (g.hidden ? 0 : g.offsetHeight + 8);
    w = Math.max(280, Math.min(w, Math.floor(availH * W / H)));
  }
  if (w < 50) return;
  fr.style.width = w + 'px';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(w * dpr), ph = Math.round(w * dpr * H / W);
  if (cv.width !== pw || cv.height !== ph) {
    cv.width = bg.width = pw; cv.height = bg.height = ph;
    SC = pw / W;
    staticDirty = true;
  }
}

/* ---------- Slučka a štart ---------- */

function frame(now) {
  const dtR = Math.min(0.1, (now - lastT) / 1000 || 0);
  lastT = now;
  if (navDirty) rebuildNav();
  if (!modalOpen && S.speed > 0 && !S.over) {
    let gm = runHold(dtR * 1.5 * (avNews ? Math.min(1, S.speed) : S.speed));   // kým padá lavína, čas nebeží rýchlejšie než 1×
                 // 1× = 1,5 hernej minúty za sekundu, deň trvá asi 6 minút
    while (gm > 1e-6) {
      const st = Math.min(0.25, gm);
      gm -= st;
      if (simStep(st)) break;
    }
    if (navDirty) rebuildNav();
  }
  if (myRun) runTick(dtR);
  if (terrainDirty) renderTerrain();
  if (staticDirty) drawStatic();
  draw(dtR);
  sndUpdate(dtR, modalOpen || S.over);
  if (now - hudT > 200) { hudT = now; updateHud(); updatePanel(); updateUndo(); eyeTick(); guideTick(); avTickUi(); scTick(); medalTick(); checkProjFin(); mobTick(); }
  requestAnimationFrame(frame);
}

function showSound() {
  const b = $('btn-sound');
  b.setAttribute('aria-pressed', SND.on ? 'true' : 'false');
  b.title = (SND.on ? 'Vypnúť zvuk' : 'Zapnúť zvuk') + ' (M)';
}

function bindUi() {
  bindMap();
  $('modal-card').tabIndex = -1;
  $('btn-sound').addEventListener('click', () => { sndToggle(); showSound(); });
  showSound();
  $('speed').addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (b) setSpeed(Number(b.dataset.speed));
  });
  $('price-dn').addEventListener('click', ev => changePrice(ev.shiftKey ? -5 : -1));
  $('price-up').addEventListener('click', ev => changePrice(ev.shiftKey ? 5 : 1));
  $('tabs').addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (b) setTab(b.dataset.tab);
  });
  $('panel').addEventListener('click', ev => {
    const b = ev.target.closest('[data-act]');
    if (b) panelAction(b.dataset.act, b);
  });
  $('btn-help').addEventListener('click', showHelp);
  $('btn-saves').addEventListener('click', () => { svAsk = null; svPaste = false; showSaves(); });
  $('guide').addEventListener('click', guideClick);
  $('modal-card').addEventListener('change', ev => { if (ev.target.id === 'sv-file' && ev.target.files[0]) savesFile(ev.target.files[0]); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveOnLeave(); });
  window.addEventListener('pagehide', saveOnLeave);
  $('btn-tech').addEventListener('click', showTechIndex);
  $('layers').addEventListener('click', ev => { const b = ev.target.closest('[data-layer]'); if (b) setLayer(b.dataset.layer); });
  if (MODE3D) {
    $('mapframe').classList.add('three');
    $('camctl').hidden = false;
    $('eyebar').addEventListener('click', ev => { const b = ev.target.closest('[data-eye]'); if (!b) return; if (b.dataset.eye === 'next') eyeNext(); else if (b.dataset.eye === 'take') runTake(); else { sel = null; eyeOff(false); } });
    $('runend').addEventListener('click', ev => { const b = ev.target.closest('[data-run]'); if (!b) return; if (b.dataset.run === 'again') runAgain(); else { sel = null; eyeOff(false); } });
    $('camctl').addEventListener('click', ev => { const b = ev.target.closest('[data-cam]'); if (b) cam3D(b.dataset.cam); });
  }
  $('btn-new').addEventListener('click', showNewGame);
  statsBind();
  $('modal-card').addEventListener('click', ev => {
    const b = ev.target.closest('[data-m]');
    if (!b) return;
    if (b.dataset.m === 'new') { closeModal(); freshGame('', S.mt); return; }
    if (b.dataset.m.startsWith('new:')) { closeModal(); freshGame(b.dataset.m.slice(4)); return; }
    if (b.dataset.m === 'scen') { showNewGame(); return; }
    if (b.dataset.m === 'avtool') { closeModal(); if (compact()) sheetSet(null); setTool(toolByKind('build', 'zabrana')); return; }
    if (b.dataset.m === 'mts') { showMountains(); return; }
    if (b.dataset.m === 'mtnew') { const y = $('modal-card').scrollTop; mtPick = null; showMountains(); $('modal-card').scrollTop = y; return; }
    if (b.dataset.m.startsWith('mt:')) { const id = b.dataset.m.slice(3), m = mtPick && mtPick[id]; closeModal(); freshGame('', id, m ? m.sd : 0); return; }
    if (b.dataset.m === 'tech-index') { showTechIndex(); return; }
    if (b.dataset.m.startsWith('ev:')) { pickEvent(Number(b.dataset.m.slice(3))); return; }
    if (b.dataset.m.startsWith('tech:')) { showTech(b.dataset.m.slice(5)); return; }
    if (b.dataset.m === 'saves') { svAsk = null; svPaste = false; showSaves(); return; }
    if (b.dataset.m === 'over') { showGameOver(); return; }
    if (b.dataset.m === 'stats') { showStats(); return; }
    if (b.dataset.m.startsWith('su:')) { summerPick(b.dataset.m === 'su:1'); return; }
    if (b.dataset.m.startsWith('sv:')) { savesAction(b.dataset.m.slice(3)); return; }
    if (b.dataset.m === 'start' || b.dataset.m === 'guide') S.intro = false;
    if (b.dataset.m === 'guide') { guideStart(0); guideShown = -2; if (tab === 'money') setTab('resort'); sel = null; }
    else if (S.intro) { showWelcome(); return; }
    else if (S.su && S.su.ask) { showSummerOffer(); return; }
    closeModal();
  });
  window.addEventListener('keydown', ev => {
    if (ev.target.closest && ev.target.closest('input,textarea,select')) return;
    if ((ev.key === 'm' || ev.key === 'M') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) { sndToggle(); showSound(); return; }
    if (modalOpen) return;
    if ((ev.key === 'z' || ev.key === 'Z') && (ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey) { ev.preventDefault(); doUndo(); return; }
    if (myRun && ev.code === 'KeyR' && !ev.metaKey && !ev.ctrlKey) { runAgain(); return; }
    if (ev.code === 'Space') { ev.preventDefault(); setSpeed(S.speed > 0 ? 0 : lastSpeed); }
    else if (ev.key === 'Escape') { if ($('hud').classList.contains('open') || $('hud').classList.contains('sp')) hudOpen(false); else if (MODE3D && R3.eye) { sel = null; eyeOff(false); } else cancelTool(); }
    else if (ev.key >= '1' && ev.key <= '5') setSpeed(SPEEDS[Number(ev.key) - 1]);
  });
  if (window.ResizeObserver) new ResizeObserver(resize).observe($('mapwrap'));
  window.addEventListener('resize', resize);
}

function start(data) {
  if (started) return;
  started = true;
  const saved = data && data.S && data.S.v === 1 ? data.S : loadLocal();
  if (saved) {
    try { adopt(saved); } catch (e) { newGame(7); }
  } else newGame(7);
  buildTools();
  bindUi();
  bindMobile();
  setTab('resort');
  setSpeed(S.over ? 0 : (SPEEDS.includes(S.speed) ? S.speed : 1));     // staršie uloženia mali iné stupne
  resize();
  updateHud();
  requestAnimationFrame(frame);
  if (S.over) showGameOver(); else if (S.intro) showWelcome(); else if (S.su && S.su.ask) showSummerOffer();
  /* Pri vydaní novej verzie stránky sa rozohraná hra prenesie. */
  try { window.claude && window.claude.hot && window.claude.hot.snapshot(() => ({ S: snapshotState() })); } catch (e) { /* nič */ }
}

if (window.claude && window.claude.hot && window.claude.hot.ready) {
  window.claude.hot.ready(start);
  setTimeout(() => start({}), 1500);
} else start((window.claude && window.claude.hot && window.claude.hot.data) || {});
