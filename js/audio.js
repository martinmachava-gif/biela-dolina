'use strict';
/* Biela dolina: zvuky. Skutočné nahrávky z priečinka zvuk/ (National Park Service, voľné dielo).
   Prehliadač dovolí zvuk až po prvom kliknutí; dovtedy, a kým je zvuk vypnutý, sa nič nesťahuje. */

const SND_KEY = 'biela-dolina-zvuk';
/* fade: prelínanie konca so začiatkom slučky v sekundách; rates: krátka nahrávka hrá viackrát
   s inou rýchlosťou, aby nebolo počuť, že sa opakuje */
const SND_FILES = {
  wind: { src: 'zvuk/vietor.mp3', fade: 3, rates: [1] },
  storm: { src: 'zvuk/fujavica.mp3', fade: 3, rates: [1] },
  rain: { src: 'zvuk/dazd.mp3', fade: 0.5, rates: [1, 0.87] },
  groomer: { src: 'zvuk/ratrak.mp3', fade: 0.6, rates: [1, 0.91] }
};
const SND = { on: true, ctx: null, master: null, ch: {}, t: 0, u: 0 };
try { SND.on = localStorage.getItem(SND_KEY) !== '0'; } catch (e) { /* bez úložiska ostáva zapnutý */ }

/* Koniec nahrávky prelne do začiatku, aby v slučke nebolo počuť šev. */
function sndLoop(A, src, fade) {
  const rate = src.sampleRate, edge = Math.floor(rate * 0.06), f = Math.floor(rate * fade);
  const len = src.length - 2 * edge - f, out = A.createBuffer(src.numberOfChannels, len, rate);
  for (let c = 0; c < src.numberOfChannels; c++) {
    const a = src.getChannelData(c), b = out.getChannelData(c);
    for (let i = 0; i < len; i++) b[i] = a[edge + i];
    for (let i = 0; i < f; i++) { const k = i / f; b[i] = b[i] * Math.sqrt(k) + a[edge + len + i] * Math.sqrt(1 - k); }
  }
  return out;
}
function sndLoad(name) {
  const A = SND.ctx, d = SND_FILES[name];
  fetch(d.src).then(r => { if (!r.ok) throw new Error(d.src + ' ' + r.status); return r.arrayBuffer(); })
    .then(b => new Promise((ok, bad) => A.decodeAudioData(b, ok, bad)))
    .then(raw => {
      const buf = sndLoop(A, raw, d.fade), g = A.createGain();
      g.gain.value = 0; g.connect(SND.master);
      d.rates.forEach((r, i) => {
        const s = A.createBufferSource();
        s.buffer = buf; s.loop = true; s.playbackRate.value = r; s.connect(g);
        s.start(0, buf.duration * i / d.rates.length);
      });
      SND.ch[name] = g.gain;
    })
    .catch(e => console.warn('Zvuk sa nepodarilo načítať:', e && e.message));
}
function sndInit() {
  if (SND.ctx || !SND.on) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const A = SND.ctx = new AC();
  SND.master = A.createGain(); SND.master.gain.value = 0;
  SND.master.connect(A.destination);
  for (const k in SND_FILES) sndLoad(k);
}

/* Počasie a okolie kamery → hlasitosti. Volá sa z hlavnej slučky, prepočíta sa desaťkrát za sekundu. */
function sndUpdate(dt, paused) {
  const A = SND.ctx;
  if (!A || A.state !== 'running') return;
  SND.t += dt;
  const now = performance.now();
  if (now - SND.u < 100) return;
  SND.u = now;
  const set = (k, v, slow) => { if (SND.ch[k]) SND.ch[k].setTargetAtTime(v, A.currentTime, slow); };
  const x = MODE3D ? camNow.tx : W / 2, y = MODE3D ? camNow.tz : H / 2, dist = MODE3D ? camNow.dist : 34;
  /* zblízka je vietor tichší a počuť stroje */
  const zoom = clamp((26 - dist) / 20, 0, 1), calm = 1 - zoom * 0.4, w = S.weather.type;
  const wind = w === 'blizzard' ? 0.2 : w === 'snow' ? 0.6 : w === 'rain' ? 0.45 : w === 'fog' ? 0.18 : 0.32;
  if (myRun) set('wind', Math.max(wind * calm, 0.15 + 0.6 * Math.min(1.4, myRun.v)), 0.25);      // vietor v ušiach
  else set('wind', wind * calm, 1.2);
  set('storm', (w === 'blizzard' ? 0.8 : 0) * calm, 1.5);
  set('rain', w === 'rain' ? 0.6 : 0, 1);
  let gr = 0;
  if (MODE3D && !paused && S.speed > 0) for (const g of R3.groomers) if (g.moving) {
    const q = 1 - Math.hypot(g.g.position.x - x, g.g.position.z - y) / ((2.5 + dist * 0.35) * 1.3);
    if (q > 0) gr = Math.max(gr, q * q);
  }
  set('groomer', gr * (0.3 + 0.7 * zoom) * 0.8, 0.3);
}

function sndWake() {
  sndInit();
  const A = SND.ctx;
  if (!A || !SND.on || document.hidden) return;
  if (A.state !== 'running') A.resume();
  SND.master.gain.setTargetAtTime(0.8, A.currentTime, 0.6);
}
function sndToggle() {
  SND.on = !SND.on;
  try { localStorage.setItem(SND_KEY, SND.on ? '1' : '0'); } catch (e) { /* voľba platí do zatvorenia */ }
  if (SND.on) sndWake(); else if (SND.ctx) SND.ctx.suspend();
}
document.addEventListener('visibilitychange', () => {
  if (!SND.ctx) return;
  if (document.hidden) SND.ctx.suspend(); else if (SND.on) SND.ctx.resume();
});
for (const e of ['pointerup', 'keydown']) window.addEventListener(e, () => { if (SND.on && (!SND.ctx || SND.ctx.state !== 'running')) sndWake(); }, { passive: true });
