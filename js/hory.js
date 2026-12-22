'use strict';
/* Biela dolina: výber hory. Každá hora v ponuke je už vylosovaná, takže obrázok a podiely svahov
   patria presne tej, na ktorej sa potom začne hrať. */

let mtPick = null;                              // { kľúč hory: { sd, by: [modré, červené, čierne] v %, top } }
const HV = { w: 640, h: 290, q: 4 };            // veľkosť obrázka a počet bodov na dlaždicu

/* Pohľad na horu od dediny. Kreslí sa zozadu dopredu, takže bližší svah aj stromy zakryjú to, čo je za nimi. */
function paintMountain(cv) {
  const q = HV.q, gw = W * q + 1, gh = H * q + 1, e = new Float32Array(gw * gh);
  for (let j = 0, p = 0; j < gh; j++) for (let i = 0; i < gw; i++, p++) e[p] = elevAt(i / q, j / q);
  const c = cv.getContext('2d'), w = cv.width = HV.w, h = cv.height = HV.h, dx = w / (gw - 1);
  const sky = c.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#6d9fcb'); sky.addColorStop(1, '#dbe8f2');
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  const yAt = (p, j) => h - 12 - (gh - 1 - j) / q * 2 - e[p] * 178;
  for (let j = 1; j < gh; j++) {
    const far = 0.34 * Math.pow(1 - j / gh, 1.4), mix = (v, a) => Math.round(v + (a - v) * far);       // diaľka bledne do modra
    for (let i = 0; i < gw - 1; i++) {
      const p = j * gw + i, y = yAt(p, j), rock = groundAt(i / q, j / q, e[p]) === 2 ? 0.25 + 0.6 * vnoise(i * 0.5, j * 0.9, 9) : 0;
      const L = clamp(0.8 + (e[p + 1] - e[p]) * q * 6.5 + (0.036 - (e[p - gw] - e[p]) * q) * 3.2, 0.42, 1);
      c.fillStyle = `rgb(${mix(lerp(248, 112, rock) * L, 176)},${mix(lerp(250, 118, rock) * (L * 0.94 + 0.06), 202)},${mix(lerp(254, 134, rock) * (L * 0.76 + 0.24), 226)})`;
      c.fillRect(i * dx, y, dx + 0.6, h - y);
    }
    if (j % 2) continue;
    for (let i = 0; i < gw - 1; i += 2) {
      const p = j * gw + i, r = hash2(i, j, 5);
      if (groundAt(i / q, j / q, e[p]) !== 1 || r < 0.35) continue;
      const x = (i + r * 2) * dx, y = yAt(p, j) + 1, s = (4.2 + 4 * r) * (0.75 + 0.5 * j / gh);
      c.fillStyle = `rgb(${mix(34 + 26 * r, 150)},${mix(64 + 30 * r, 180)},${mix(62 + 18 * r, 200)})`;
      c.beginPath(); c.moveTo(x - s * 0.34, y); c.lineTo(x, y - s * 1.5); c.lineTo(x + s * 0.34, y); c.fill();
    }
  }
}

/* Zloží okno s výberom. Skúšobné hory sa počítajú v tých istých poliach ako rozohraná, preto sa jej terén na konci obnoví. */
function showMountains() {
  const fresh = !mtPick, pics = {};
  if (fresh) mtPick = {};
  for (const id in MOUNTAINS) {
    if (fresh) mtPick[id] = { sd: pickSeed(id) };
    const m = mtPick[id];
    genWorld(m.sd, id);
    const by = [0, 0, 0];
    let top = 0;
    for (let i = 0; i < N; i++) { if (elev[i] > 0.012) by[diff[i]]++; top = Math.max(top, elevM(i)); }        // rovina pri dedine sa neráta
    const all = by[0] + by[1] + by[2];
    m.by = [0, Math.round(by[1] / all * 100), Math.round(by[2] / all * 100)]; m.by[0] = 100 - m.by[1] - m.by[2]; m.top = top;
    pics[id] = document.createElement('canvas');
    paintMountain(pics[id]);
  }
  genWorld(S.seed, S.mt);
  const medals = medalRecords();
  const card = id => {
    const M = MOUNTAINS[id], m = mtPick[id];
    return `<button type="button" class="choice mt" data-m="mt:${id}"><span class="pic" data-pic="${id}"></span><span class="mtx"><span class="mth"><b>${M.n}</b>${medalRow(medals[id])}<span class="cost free">${HARD[M.hard]}</span></span>
      <span class="d">${M.d}</span>
      <span class="bar" aria-hidden="true"><i style="width:${m.by[0]}%;background:var(--blue)"></i><i style="width:${m.by[1]}%;background:var(--red)"></i><i style="width:${m.by[2]}%;background:var(--black)"></i></span>
      <span class="d mix">Modré ${m.by[0]} %, červené ${m.by[1]} %, čierne ${m.by[2]} %. Dedina ${nf(M.base)} m, vrchol ${nf(m.top)} m n. m.</span></span></button>`;
  };
  showModal(`<h2 id="modal-title">Vyber si horu</h2>
    <p>Voľná hra nemá termín a začína od jedného vleku.${S.over || S.intro ? '' : ' Rozohraná hra sa odloží do zálohy medzi uložené hry a nahradí predošlú zálohu.'}</p>
    <div class="choices mts">${Object.keys(MOUNTAINS).map(card).join('')}</div>
    <div class="btns"><button type="button" class="btn" data-m="scen">Späť</button><button type="button" class="btn" data-m="mtnew">Ukázať iné tvary</button></div>`);
  $('modal-card').classList.add('wide');
  for (const el of $('modal-card').querySelectorAll('[data-pic]')) el.append(pics[el.dataset.pic]);
  $('modal-card').focus({ preventScroll: true });
}
