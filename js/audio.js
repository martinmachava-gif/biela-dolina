'use strict';
/* Biela dolina: zvuky. Všetko vzniká priamo v prehliadači zo šumu a tónov, nič sa nesťahuje.
   Prehliadač dovolí zvuk až po prvom kliknutí, dovtedy sa nič nevytvára. */

const SND_KEY = 'biela-dolina-zvuk';
const SND = { on: true, ctx: null, master: null, ch: {}, t: 0, bell: -1, last: {} };
try { SND.on = localStorage.getItem(SND_KEY) !== '0'; } catch (e) { /* bez úložiska ostáva zapnutý */ }

function sndInit() {
  if (SND.ctx || !SND.on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const A = SND.ctx = new AC(), rate = A.sampleRate, len = rate * 5;
  const comp = A.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 5;
  SND.master = A.createGain(); SND.master.gain.value = 0;
  SND.master.connect(comp); comp.connect(A.destination);
  SND.out = comp;
  /* ružový šum v slučke; koniec sa prelína so začiatkom, aby nebolo počuť šev */
  const buf = A.createBuffer(1, len, rate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
  }
  const fade = Math.floor(rate * 0.25);
  for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = d[i] * Math.sqrt(k) + d[len - fade + i] * Math.sqrt(1 - k); }
  /* šumový kanál: zdroj → filtre → hlasitosť */
  const noise = (name, filters, at) => {
    const s = A.createBufferSource(), g = A.createGain();
    s.buffer = buf; s.loop = true; s.loopEnd = (len - fade) / rate;
    let n = s;
    const fs = filters.map(([type, f, q]) => { const x = A.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q || 0.7; n.connect(x); n = x; return x; });
    g.gain.value = 0; n.connect(g); g.connect(SND.master); s.start(0, at || 0);
    SND.ch[name] = { g: g.gain, f: fs };
  };
  noise('wind', [['bandpass', 380, 0.6], ['lowpass', 1100]], 0.4);
  noise('howl', [['bandpass', 620, 7]], 1.7);
  noise('rain', [['highpass', 1500], ['lowpass', 7000]], 2.3);
  noise('ski', [['bandpass', 2600, 0.9]], 3.1);
  noise('cannon', [['bandpass', 1700, 0.5]], 1.1);
  /* vrava: tri hlasové pásma, každé kolíše vlastným tempom */
  [[420, 5], [780, 6], [1250, 6]].forEach(([f, q], i) => noise('talk' + i, [['bandpass', f, q]], 0.7 + i * 1.2));
  /* motory: dva mierne rozladené tóny cez dolnú priepusť */
  const motor = (name, freqs, type, cut) => {
    const g = A.createGain(), f = A.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = 0;
    const os = freqs.map(fr => { const o = A.createOscillator(); o.type = type; o.frequency.value = fr; o.connect(f); o.start(); return o; });
    f.connect(g); g.connect(SND.master);
    SND.ch[name] = { g: g.gain, f: [f], o: os };
  };
  motor('lift', [98, 147.6, 196.9], 'triangle', 420);
  motor('groomer', [43, 64.8, 86.5], 'sawtooth', 210);
}

/* Krátky tón s dozvukom. */
function sndTone(freq, dur, vol, type, at, slide) {
  const A = SND.ctx;
  if (!A) return;
  const t = A.currentTime + (at || 0), o = A.createOscillator(), g = A.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(SND.out); o.start(t); o.stop(t + dur + 0.05);
}
const SFX = {
  build() { sndTone(150, 0.16, 0.35, 'triangle', 0, 70); sndTone(420, 0.07, 0.1, 'square', 0.02, 260); },
  click() { sndTone(900, 0.04, 0.05, 'triangle'); },
  good() { sndTone(523, 0.35, 0.13); sndTone(659, 0.35, 0.12, 'sine', 0.09); sndTone(784, 0.6, 0.12, 'sine', 0.18); },
  warn() { sndTone(311, 0.22, 0.13, 'triangle'); sndTone(247, 0.4, 0.13, 'triangle', 0.15); },
  event() { sndTone(740, 0.5, 0.14); sndTone(988, 0.8, 0.12, 'sine', 0.16); },
  day() { sndTone(587, 0.3, 0.07); sndTone(880, 0.5, 0.06, 'sine', 0.1); },
  bell(v) { for (let i = 0; i < 4; i++) for (const [m, a] of [[0.5, 0.5], [1, 1], [1.19, 0.55], [1.5, 0.35], [2, 0.5], [2.74, 0.2]]) sndTone(330 * m, 3.2 / Math.sqrt(m), v * a, 'sine', i * 1.35); }
};
/* Jeden druh zvuku sa neopakuje častejšie než raz za chvíľu, inak by pri rýchlej hre splýval. */
function sfx(k, v) {
  if (!SND.ctx || !SND.on || document.hidden) return;
  const now = performance.now();
  if (now - (SND.last[k] || -1e9) < (k === 'build' || k === 'click' ? 70 : 900)) return;
  SND.last[k] = now;
  SFX[k](v);
}

/* Okolie kamery → hlasitosti. Volá sa z hlavnej slučky, prepočíta sa desaťkrát za sekundu. */
function sndUpdate(dt, paused) {
  const A = SND.ctx;
  if (!A || A.state !== 'running') return;
  SND.t += dt;
  const now = performance.now();
  if (now - (SND.last._u || 0) < 100) return;
  SND.last._u = now;
  const t = SND.t, C = SND.ch, live = !paused && S.speed > 0 ? 1 : 0;
  const set = (p, v, k) => p.setTargetAtTime(v, A.currentTime, k || 0.25);
  const x = MODE3D ? camNow.tx : W / 2, y = MODE3D ? camNow.tz : H / 2, dist = MODE3D ? camNow.dist : 34;
  /* zblízka počuť veci na zemi, zďaleka vietor */
  const zoom = clamp((26 - dist) / 20, 0, 1), reach = 2.5 + dist * 0.35;
  const near = (ox, oy, r) => { const q = 1 - Math.hypot(ox - x, oy - y) / (r || reach); return q > 0 ? q * q : 0; };
  const w = S.weather.type, storm = w === 'blizzard' ? 1 : w === 'snow' ? 0.35 : w === 'rain' ? 0.45 : w === 'fog' ? 0.08 : 0.16;
  const gust = 0.72 + 0.28 * Math.sin(t * 0.43) * Math.sin(t * 0.17 + 1) + 0.12 * Math.sin(t * 1.3);
  set(C.wind.g, (0.07 + 0.42 * storm) * gust * (1 - zoom * 0.45), 0.5);
  set(C.wind.f[0].frequency, 300 + 260 * storm + 170 * gust, 0.6);
  set(C.howl.g, storm > 0.9 ? 0.5 * Math.max(0, gust - 0.55) : 0, 0.6);
  set(C.howl.f[0].frequency, 520 + 260 * gust, 0.8);
  set(C.rain.g, w === 'rain' ? 0.16 : 0);

  let lift = 0, ski = 0, talk = 0, can = 0, gr = 0;
  const running = S.clock < liftCloseT();
  if (live) {
    for (const l of S.lifts) {
      if (l.open && running && !(l._broken > 0) && (!nightNow || l._usable)) lift = Math.max(lift, near(l.x1 + 0.5, l.y1 + 0.5), near(l.x2 + 0.5, l.y2 + 0.5), near((l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2) * 0.6);
      if (l._queue.length) talk += near(l.x1 + 0.5, l.y1 + 1) * Math.min(1, l._queue.length / 18);
    }
    if (zoom > 0) for (const s of skiers) {
      if (s.st === 'ski') { const q = near(s.x, s.y, 1.5 + dist * 0.25); if (q) ski = Math.max(ski, q * (0.35 + 0.65 * Math.abs(Math.sin(t * 2.2 + s.ph)))); }
    }
    for (const b of S.buildings) {
      if (BUILDINGS[b.type].cap && b._occ) talk += near(b.x + 0.5, b.y + 0.5) * Math.min(1, b._occ / 12);
      if (b.type === 'delo' && S.weather.temp <= -2 && (S.clock < 545 || S.clock > 950)) can = Math.max(can, near(b.x + 0.5, b.y + 0.5));
    }
    if (MODE3D) for (const g of R3.groomers) if (g.moving) gr = Math.max(gr, near(g.g.position.x, g.g.position.z, reach * 1.3));
  }
  set(C.lift.g, lift * zoom * 0.13);
  set(C.ski.g, ski * zoom * 0.4, 0.09);
  set(C.ski.f[0].frequency, 1900 + 1500 * ski, 0.1);
  set(C.cannon.g, can * (0.3 + 0.7 * zoom) * 0.32);
  set(C.groomer.g, gr * (0.3 + 0.7 * zoom) * 0.3);
  C.groomer.o.forEach((o, i) => set(o.frequency, [43, 64.8, 86.5][i] * (1 + 0.05 * Math.sin(t * 0.8)), 0.3));
  talk = Math.min(1, talk) * (0.25 + 0.75 * zoom);
  for (let i = 0; i < 3; i++) set(C['talk' + i].g, talk * [0.55, 0.42, 0.22][i] * (0.35 + 0.65 * Math.abs(Math.sin(t * (3.1 + i * 1.7) + i) * Math.sin(t * (1.3 + i * 0.6)))), 0.06);

  /* zvon na poludnie a o šiestej, len pri pomalšom chode */
  const hr = Math.floor(S.clock / 60);
  if (hr !== SND.bell) {
    if (live && S.speed <= 4 && SND.bell >= 0 && (hr === 12 || hr === 18)) sfx('bell', 0.035 + 0.05 * near(CHURCH[0], CHURCH[1], 14));
    SND.bell = hr;
  }
}

function sndWake() {
  sndInit();
  const A = SND.ctx;
  if (!A) return;
  if (SND.on && !document.hidden) { if (A.state !== 'running') A.resume(); SND.master.gain.setTargetAtTime(0.8, A.currentTime, 0.4); }
}
function sndToggle() {
  SND.on = !SND.on;
  try { localStorage.setItem(SND_KEY, SND.on ? '1' : '0'); } catch (e) { /* voľba platí do zatvorenia */ }
  if (SND.on) { sndWake(); setTimeout(() => sfx('good'), 80); }
  else if (SND.ctx) SND.ctx.suspend();
}
document.addEventListener('visibilitychange', () => {
  if (!SND.ctx) return;
  if (document.hidden) SND.ctx.suspend(); else if (SND.on) SND.ctx.resume();
});
for (const e of ['pointerup', 'keydown']) window.addEventListener(e, () => { if (SND.on && (!SND.ctx || SND.ctx.state !== 'running')) sndWake(); }, { passive: true });
