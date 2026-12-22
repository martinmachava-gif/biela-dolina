'use strict';
/* Biela dolina: 3D scéna (three.js).
   Zem nesie textúru z plochého kreslenia (terén, zjazdovky, cesta, tiene),
   všetko ostatné sú modely poskladané z kociek, valcov a ihlanov.
   Súradnice: x a z sú dlaždice mapy, y je výška. */

const HS = 10;                                  // výška vrcholu v dlaždiciach
const OS = 24;                                  // pixely prekryvnej vrstvy na dlaždicu
const SIDE = 0.17;                              // vzdialenosť lana od osi lanovky
const CABLE_H = { vlek: 0.36, sedacka: 0.85, kabinka: 1.2 };     // výška lana na stĺpoch
const STATION = {
  vlek: { w: 0.5, d: 0.5, h: 0.44, cab: 0.32 },
  sedacka: { w: 0.76, d: 0.76, h: 0.66, cab: 0.52 },
  kabinka: { w: 0.8, d: 0.8, h: 0.86, cab: 0.66 }
};
const HANG = { vlek: 0.2, sedacka: 0.3, kabinka: 0.18 };
const R3 = { ready: false, seed: null, smoke: [], spray: [], lamps: [], masts: [], slots: [], tour: [], groomers: [] };
const HOME = { tx: 22, tz: 15.5, yaw: 0, pitch: 0.56, dist: 50 };
const cam = Object.assign({}, HOME);                             // kam kamera mieri
const camNow = Object.assign({}, HOME);                          // kde práve je
const keys = {};

/* Krajina za okrajom mapy: kopce, ktoré uzatvárajú dolinu. */
function hOut(x, z) {
  const dx = x < 0 ? -x : x > W ? x - W : 0, dn = z < 0 ? -z : 0, ds = z > H + 1.5 ? z - H - 1.5 : 0;
  if (!dx && !dn && !ds) return 0;
  const n = fbm(x * 0.11 + 70, z * 0.11, seed + 500);
  const sm = (v, a) => { const t = clamp(v / a, 0, 1); return t * t * (3 - 2 * t); };
  return sm(dn, 8) * (1.2 + 5.5 * n) + sm(dx, 10) * (0.4 + 4.5 * n) * sm(H - 1 - z, 6) + sm(ds, 10) * (0.5 + 5 * n);
}
const hW = (x, z) => elevAt(x, z) * HS + hOut(x, z);

if (MODE3D) (() => {
  const T = THREE;
  const _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(), _v = new T.Vector3(), _m = new T.Matrix4(), _c = new T.Color();
  const UP = new T.Vector3(0, 1, 0), _e2 = new T.Euler(0, 0, 0, 'YXZ');
  const mat = (x, y, z, sx, sy, sz, rx, ry, rz) => new T.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0, 'XYZ')), _s.set(sx, sy, sz));

  /* ---------- Stavebnica modelov ---------- */

  function prismGeo() {                         // sedlová strecha: šírka 1 (x), výška 1, hĺbka 1 (z), hrebeň pozdĺž z
    const A = [-0.5, 0, -0.5], B = [0.5, 0, -0.5], C = [0, 1, -0.5], D = [-0.5, 0, 0.5], E = [0.5, 0, 0.5], F = [0, 1, 0.5];
    const tris = [D, E, F, B, A, C, A, D, F, A, F, C, E, B, C, E, C, F];
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(tris.flat(), 3));
    g.computeVertexNormals();
    return g;
  }
  const G = {
    box: new T.BoxGeometry(1, 1, 1).toNonIndexed(),
    cone: new T.ConeGeometry(1, 1, 7).toNonIndexed(),
    cone5: new T.ConeGeometry(1, 1, 5, 1, true).toNonIndexed(),      // strom: menej plôch, bez dna
    pyr: new T.ConeGeometry(1, 1, 4).toNonIndexed(),
    cyl: new T.CylinderGeometry(1, 1, 1, 8).toNonIndexed(),
    sph: new T.SphereGeometry(1, 8, 6).toNonIndexed(),
    prism: prismGeo()
  };

  function Mdl() { this.p = []; this.n = []; this.c = []; }
  Mdl.prototype.add = function (g, color, m) {
    const pa = g.attributes.position, na = g.attributes.normal, col = new T.Color(color), nm = new T.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(col.r, col.g, col.b);
    }
    return this;
  };
  /* (x, y, z) je stred kvádra */
  Mdl.prototype.box = function (color, w, h, d, x, y, z, ry, rx, rz) { return this.add(G.box, color, mat(x, y, z, w, h, d, rx, ry, rz)); };
  /* y je spodok */
  Mdl.prototype.cone = function (color, r, h, x, y, z) { return this.add(G.cone, color, mat(x, y + h / 2, z, r, h, r)); };
  Mdl.prototype.pyr = function (color, r, h, x, y, z) { return this.add(G.pyr, color, mat(x, y + h / 2, z, r, h, r, 0, Math.PI / 4)); };
  Mdl.prototype.cyl = function (color, r, h, x, y, z, rx, rz) { return this.add(G.cyl, color, mat(x, y, z, r, h, r, rx, 0, rz)); };
  Mdl.prototype.sph = function (color, r, x, y, z, sy) { return this.add(G.sph, color, mat(x, y, z, r, r * (sy || 1), r)); };
  Mdl.prototype.prism = function (color, w, h, d, x, y, z, ry) { return this.add(G.prism, color, mat(x, y, z, w, h, d, 0, ry)); };
  Mdl.prototype.tube = function (color, r, ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1e-6;
    _q.setFromUnitVectors(UP, _v.set(dx / len, dy / len, dz / len));
    return this.add(G.cyl, color, new T.Matrix4().compose(_p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s.set(r, len, r)));
  };
  Mdl.prototype.geo = function () {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    return g;
  };

  const SNOW = '#f5f8fc', GLASS = '#4b6587';
  /* Táto verzia three.js drží jeden program na materiál, preto majú hromadné modely vlastné materiály. */
  const matV = new T.MeshLambertMaterial({ vertexColors: true });
  const matI = new T.MeshLambertMaterial({ vertexColors: true }), matIC = new T.MeshLambertMaterial({ vertexColors: true });
  const matGhost = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false });
  const matWin = new T.MeshBasicMaterial({ color: GLASS });
  const matLamp = new T.MeshBasicMaterial({ color: '#fff3c4' });

  /* Dom so sedlovou strechou, štítom k juhu (+z). m sú steny, wm okná. */
  function house(m, wm, w, h, d, wall, roof, x, z) {
    x = x || 0; z = z || 0;
    const rh = w * 0.42;
    m.box('#8e8478', w + 0.02, 0.5, d + 0.02, x, -0.24, z);                    // základ do svahu
    m.box(wall, w, h, d, x, h / 2, z);
    m.prism(roof, w + 0.1, rh, d + 0.1, x, h, z);
    m.prism(SNOW, (w + 0.1) * 0.9, rh * 0.9, d + 0.06, x, h + rh * 0.13, z);
    if (wm) {
      wm.box(0, w * 0.2, h * 0.4, 0.012, x - w * 0.26, h * 0.56, z + d / 2 + 0.004);
      wm.box(0, w * 0.2, h * 0.4, 0.012, x + w * 0.26, h * 0.56, z + d / 2 + 0.004);
      wm.box(0, 0.012, h * 0.4, d * 0.22, x + w / 2 + 0.004, h * 0.56, z);
      wm.box(0, 0.012, h * 0.4, d * 0.22, x - w / 2 - 0.004, h * 0.56, z);
    }
    return rh;
  }
  function chimney(m, x, y, z, out) {
    m.box('#5c4b45', 0.08, 0.2, 0.08, x, y + 0.1, z);
    m.box(SNOW, 0.1, 0.03, 0.1, x, y + 0.21, z);
    out.push([x, y + 0.26, z]);
  }

  const models = {};
  /* Model budovy: { body, win, smoke: [[x, y, z]], spray } v miestnych súradniciach, stred dlaždice na zemi. */
  function buildingModel(type) {
    if (models[type]) return models[type];
    const m = new Mdl(), wm = new Mdl(), smoke = [];
    let spray = null;
    switch (type) {
      case 'bufet': {
        house(m, null, 0.6, 0.3, 0.5, '#f6d57a', '#9a4e2c');
        wm.box(0, 0.38, 0.11, 0.012, 0, 0.19, 0.254);                          // výdajné okno
        m.box('#7a5332', 0.44, 0.02, 0.07, 0, 0.125, 0.285);                   // pult
        for (let q = 0; q < 5; q++) m.box(q % 2 ? '#ffffff' : '#d93a2b', 0.1, 0.012, 0.15, -0.2 + q * 0.1, 0.275, 0.31, 0, 0.4);   // markíza
        m.cyl('#8a8f98', 0.012, 0.16, -0.26, 0.08, 0.32); m.cyl('#d93a2b', 0.08, 0.012, -0.26, 0.165, 0.32);   // stolík
        break;
      }
      case 'koliba': {
        const rh = house(m, wm, 0.78, 0.34, 0.56, '#8a5a3a', '#4b3024', 0, -0.06);
        for (let q = 1; q < 4; q++) m.box('#6b4329', 0.785, 0.012, 0.565, 0, q * 0.085, -0.06);    // zrubové trámy
        m.box('#3a241a', 0.14, 0.24, 0.012, 0, 0.12, 0.226);
        m.box('#6b4329', 0.5, 0.02, 0.16, 0, 0.02, 0.33);                      // terasa
        chimney(m, 0.2, 0.34 + rh * 0.45, -0.16, smoke);
        break;
      }
      case 'pozicovna': {
        house(m, wm, 0.6, 0.32, 0.52, '#e8eef5', '#2b6fd0', -0.08, 0);
        m.box('#34404f', 0.13, 0.22, 0.012, -0.08, 0.11, 0.266);
        m.box('#6b4329', 0.19, 0.02, 0.03, 0.35, 0.2, 0.2);                    // stojan s lyžami
        [['#d93a2b', 0.275], ['#ffc41a', 0.312], ['#1d6fd6', 0.35], ['#2f8f5b', 0.388], ['#d93a2b', 0.425]].forEach(([col, px]) => m.box(col, 0.022, 0.3, 0.012, px, 0.15, 0.21, 0, -0.12));
        break;
      }
      case 'parkovisko':
        m.cyl('#8a8f98', 0.012, 0.42, 0.34, 0.21, -0.38);
        m.box('#2b6fd0', 0.16, 0.16, 0.02, 0.34, 0.45, -0.36);
        for (const [w, h, x, y] of [[0.022, 0.116, 0.317, 0.45], [0.05, 0.02, 0.343, 0.498], [0.05, 0.02, 0.343, 0.446], [0.02, 0.054, 0.371, 0.472]]) m.box('#ffffff', w, h, 0.006, x, y, -0.349);
        break;
      case 'hotel': {
        const w = 0.74, h = 0.92, d = 0.6;
        m.box('#8e8478', w + 0.02, 0.5, d + 0.02, 0, -0.24, 0);
        m.box('#f1e9da', w, h, d, 0, h / 2, 0);
        m.prism('#a3362e', w + 0.12, 0.28, d + 0.12, 0, h, 0);
        m.prism(SNOW, (w + 0.12) * 0.9, 0.25, d + 0.08, 0, h + 0.04, 0);
        for (let r = 0; r < 3; r++) {
          for (let q = 0; q < 3; q++) {
            if (!(r === 0 && q === 1)) wm.box(0, 0.13, 0.14, 0.012, -0.24 + q * 0.24, 0.2 + r * 0.27, d / 2 + 0.004);
            wm.box(0, 0.13, 0.14, 0.012, -0.24 + q * 0.24, 0.2 + r * 0.27, -d / 2 - 0.004);
          }
          for (let q = 0; q < 2; q++) { wm.box(0, 0.012, 0.14, 0.13, w / 2 + 0.004, 0.2 + r * 0.27, -0.14 + q * 0.28); wm.box(0, 0.012, 0.14, 0.13, -w / 2 - 0.004, 0.2 + r * 0.27, -0.14 + q * 0.28); }
          if (r) { m.box('#7a5a42', w, 0.02, 0.07, 0, 0.11 + r * 0.27, d / 2 + 0.035); m.box('#7a5a42', w, 0.05, 0.012, 0, 0.14 + r * 0.27, d / 2 + 0.07); }
        }
        m.box('#5a3a2a', 0.16, 0.22, 0.012, 0, 0.11, d / 2 + 0.004);
        m.box('#a3362e', 0.3, 0.02, 0.14, 0, 0.26, d / 2 + 0.07);              // strieška nad vchodom
        chimney(m, 0.22, h + 0.12, -0.08, smoke);
        break;
      }
      case 'delo': {
        m.tube('#2a3442', 0.014, 0, 0.3, 0, -0.14, -0.05, 0.1); m.tube('#2a3442', 0.014, 0, 0.3, 0, 0.14, -0.05, 0.1); m.tube('#2a3442', 0.014, 0, 0.3, 0, 0, -0.05, -0.16);
        m.tube('#ffc41a', 0.085, 0, 0.3, -0.08, 0, 0.42, 0.12);
        m.tube('#2a3442', 0.092, 0, 0.415, 0.11, 0, 0.44, 0.15);
        m.tube('#2a3442', 0.02, 0, 0.3, -0.08, 0, 0.3, -0.2);                  // hadica
        spray = [0, 0.45, 0.16];
        break;
      }
      case 'svetlo':
        m.cyl('#59636f', 0.028, 1.25, 0, 0.625, 0);
        m.box('#39424f', 0.52, 0.03, 0.05, 0, 1.25, 0);
        for (const sx of [-0.2, 0.2]) { m.box('#2a3442', 0.15, 0.05, 0.11, sx, 1.21, 0.02); wm.box(0, 0.13, 0.012, 0.09, sx, 1.181, 0.02); }
        m.sph(SNOW, 0.06, 0, 0.01, 0, 0.5);
        break;
      case 'ratrak':
        m.box('#8e8478', 0.82, 0.5, 0.64, 0, -0.24, 0);
        m.box('#c9d1dc', 0.8, 0.46, 0.62, 0, 0.23, 0);
        m.box('#7f8a99', 0.86, 0.04, 0.68, 0, 0.48, 0);
        m.box(SNOW, 0.82, 0.05, 0.64, 0, 0.52, 0);
        m.box('#39424f', 0.58, 0.36, 0.012, 0, 0.18, 0.316);
        wm.box(0, 0.46, 0.06, 0.012, 0, 0.3, 0.324);
        break;
      case 'skola':
        house(m, wm, 0.66, 0.32, 0.5, '#f4efe4', '#2f8f5b', -0.06, 0);
        m.box('#5a3a2a', 0.13, 0.22, 0.012, -0.06, 0.11, 0.256);
        m.cyl('#2a3442', 0.012, 0.86, 0.38, 0.43, 0.18);
        m.box('#d93a2b', 0.2, 0.12, 0.012, 0.28, 0.78, 0.18);
        for (let q = 0; q < 3; q++) m.cone('#ff7a1a', 0.035, 0.1, -0.1 + q * 0.18, 0, 0.37);     // kužele na cvičnej lúke
        break;
    }
    /* poistka: model sa musí zmestiť na svoju dlaždicu, inak by zasahoval do susednej stavby */
    let ext = 0;
    for (const q of [m.p, wm.p]) for (let i = 0; i < q.length; i += 3) ext = Math.max(ext, Math.abs(q[i]), Math.abs(q[i + 2]));
    if (ext > 0.455) {
      const k = 0.455 / ext;
      for (const q of [m.p, wm.p]) for (let i = 0; i < q.length; i++) q[i] *= k;
      for (const q of smoke) { q[0] *= k; q[1] *= k; q[2] *= k; }
      if (spray) spray = spray.map(v => v * k);
    }
    return (models[type] = { body: m.geo(), win: wm.p.length ? wm.geo() : null, smoke, spray });
  }

  function villageModel(w, h, wall, roof, ch) {
    const key = 'v' + w + wall + roof + ch;
    if (models[key]) return models[key];
    const m = new Mdl(), wm = new Mdl(), smoke = [];
    const rh = house(m, wm, w, h, 0.52, wall, roof);
    m.box('#5a3a2a', 0.1, h * 0.6, 0.012, 0, h * 0.3, 0.264);
    if (ch) chimney(m, w * 0.24, h + rh * 0.4, -0.08, smoke);
    return (models[key] = { body: m.geo(), win: wm.geo(), smoke });
  }
  function churchModel() {
    if (models.church) return models.church;
    const m = new Mdl(), wm = new Mdl();
    house(m, wm, 0.56, 0.42, 0.8, '#fbf7ee', '#7b3329');
    m.box('#8e8478', 0.28, 0.5, 0.28, 0, -0.24, 0.5);
    m.box('#fbf7ee', 0.26, 1.0, 0.26, 0, 0.5, 0.5);
    m.pyr('#7b3329', 0.22, 0.42, 0, 1.0, 0.5);
    m.pyr(SNOW, 0.15, 0.3, 0, 1.14, 0.5);
    m.box('#c9a23a', 0.012, 0.14, 0.012, 0, 1.49, 0.5); m.box('#c9a23a', 0.07, 0.012, 0.012, 0, 1.52, 0.5);
    wm.box(0, 0.08, 0.16, 0.012, 0, 0.72, 0.634);
    m.box('#5a3a2a', 0.1, 0.2, 0.012, 0, 0.1, 0.634);
    return (models.church = { body: m.geo(), win: wm.geo(), smoke: [] });
  }
  function stationModel(type) {
    const key = 'st' + type;
    if (models[key]) return models[key];
    const D = STATION[type], col = LIFT_TYPES[type].color, m = new Mdl(), wm = new Mdl();
    m.box('#8e8478', D.w, 0.5, D.d, 0, -0.22, 0);
    m.box('#aeb6c2', D.w, 0.05, D.d, 0, 0.025, 0);
    m.box('#e7ecf3', D.w * 0.5, D.h, 0.05, D.w * 0.25, D.h / 2, -D.d / 2 + 0.025);   // zadná stena len pri búdke obsluhy, vedľa je vstup z radu
    m.box(col, D.w * 0.5, D.h * 0.1, 0.05, -D.w * 0.25, D.h * 0.9, -D.d / 2 + 0.025);
    for (const q of [0.06, 0.26, 0.46]) {                                              // turnikety
      m.box('#39424f', 0.025, 0.1, 0.025, -D.w * q, 0.1, -D.d / 2 + 0.03);
      m.box(col, 0.03, 0.02, 0.03, -D.w * q, 0.16, -D.d / 2 + 0.03);
    }
    m.box('#e7ecf3', 0.05, D.h, D.d * 0.55, -D.w / 2 + 0.025, D.h / 2, -D.d * 0.2);
    m.box('#e7ecf3', 0.05, D.h, D.d * 0.55, D.w / 2 - 0.025, D.h / 2, -D.d * 0.2);
    m.cyl('#59636f', 0.025, D.h, -D.w / 2 + 0.04, D.h / 2, D.d / 2 - 0.04); m.cyl('#59636f', 0.025, D.h, D.w / 2 - 0.04, D.h / 2, D.d / 2 - 0.04);
    m.box(col, D.w + 0.12, 0.08, D.d + 0.12, 0, D.h + 0.04, 0);
    m.box(SNOW, D.w + 0.06, 0.05, D.d + 0.06, 0, D.h + 0.1, 0);
    m.cyl('#39424f', SIDE, 0.03, 0, D.cab, -0.05);                              // obratové koleso
    m.cyl('#59636f', 0.03, D.cab, 0, D.cab / 2, -0.05);
    wm.box(0, D.w * 0.16, D.h * 0.2, 0.012, D.w * 0.36, D.h * 0.6, -D.d / 2 - 0.004);
    m.box('#34404f', D.w * 0.18, D.h * 0.5, 0.012, D.w * 0.14, D.h * 0.25, -D.d / 2 - 0.004);    // dvere obsluhy
    wm.box(0, 0.012, D.h * 0.25, D.d * 0.25, D.w / 2 + 0.004, D.h * 0.55, -D.d * 0.2);
    return (models[key] = { body: m.geo(), win: wm.geo() });
  }

  function treeGeo(snowy) {
    const m = new Mdl();
    const c5 = (col, r, h, y) => m.add(G.cone5, col, mat(0, y + h / 2, 0, r, h, r));
    m.box('#5a4030', 0.07, 0.22, 0.07, 0, 0.11, 0);
    for (const [b, a, r] of [[0.12, 0.6, 0.36], [0.36, 0.82, 0.28], [0.6, 1, 0.19]]) {
      c5('#24503c', r, a - b, b);
      if (snowy) c5(SNOW, r * 0.8, (a - b) * 0.78, b + (a - b) * 0.24);
    }
    return m.geo();
  }
  function rockGeo(snowy) {
    const src = new T.IcosahedronGeometry(1, 0), g = src.index ? src.toNonIndexed() : src;
    g.computeVertexNormals();
    const pa = g.attributes.position, col = [];
    for (let i = 0; i < pa.count; i += 3) {
      const ny = g.attributes.normal.getY(i), top = snowy && ny > 0.45, v = 0.42 + 0.2 * (ny + 1) / 2 + 0.08 * ((i * 7) % 5) / 5;
      for (let k = 0; k < 3; k++) col.push(top ? 0.96 : v, top ? 0.97 : v * 1.02, top ? 0.99 : v * 1.12);
    }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
    g.translate(0, 0.55, 0);
    return g;
  }
  /* Lyžiar pozerá k +z. Bunda je biela, farbu jej dá každý hosť zvlášť. */
  function skierGeos() {
    const b = new Mdl(), g = new Mdl();
    b.box('#ffffff', 0.07, 0.085, 0.045, 0, 0.14, 0, 0, 0.12);
    b.box('#ffffff', 0.022, 0.075, 0.024, -0.047, 0.135, 0.012, 0, -0.5, 0.2);
    b.box('#ffffff', 0.022, 0.075, 0.024, 0.047, 0.135, 0.012, 0, -0.5, -0.2);
    for (const sx of [-1, 1]) {
      g.box('#1d2530', 0.018, 0.006, 0.25, sx * 0.022, 0.004, 0.02);           // lyža
      g.box('#d93a2b', 0.018, 0.007, 0.03, sx * 0.022, 0.006, 0.14);           // špička
      g.box('#2a2f3a', 0.024, 0.022, 0.042, sx * 0.022, 0.018, 0);             // lyžiarka
      g.box('#2c3442', 0.026, 0.075, 0.03, sx * 0.022, 0.064, -0.004, 0, 0.1);  // noha
      g.box('#aab3c0', 0.005, 0.12, 0.005, sx * 0.064, 0.07, 0.03, 0, -0.35);  // palica
      g.box('#1d2530', 0.014, 0.014, 0.016, sx * 0.058, 0.115, 0.05);          // rukavica
    }
    g.sph('#e8b999', 0.026, 0, 0.212, 0.008);
    g.sph('#232a36', 0.031, 0, 0.221, 0.002, 0.85);
    g.box('#ff9a1f', 0.044, 0.013, 0.012, 0, 0.214, 0.03);                      // okuliare
    return { body: b.geo(), gear: g.geo() };
  }
  function carGeo() {
    const m = new Mdl();
    m.box('#ffffff', 0.13, 0.05, 0.27, 0, 0.055, 0);
    m.box('#2f3a48', 0.115, 0.045, 0.14, 0, 0.1, -0.015);
    m.box(SNOW, 0.11, 0.012, 0.13, 0, 0.128, -0.015);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box('#202020', 0.02, 0.04, 0.05, sx * 0.065, 0.025, sz * 0.085);
    return m.geo();
  }
  function cabinGeo(type) {                     // počiatok je na lane
    const m = new Mdl(), col = LIFT_TYPES[type].color;
    if (type === 'kabinka') {
      m.box('#2b3440', 0.05, 0.03, 0.09, 0, 0, 0);
      m.box('#2b3440', 0.018, 0.17, 0.018, 0, -0.09, 0);
      m.box('#2b3440', 0.27, 0.02, 0.31, 0, -0.18, 0);
      m.box(col, 0.26, 0.11, 0.3, 0, -0.36, 0);
      m.box('#d8eef4', 0.255, 0.12, 0.295, 0, -0.25, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(col, 0.02, 0.12, 0.02, sx * 0.122, -0.25, sz * 0.142);
      m.box('#2b3440', 0.24, 0.015, 0.28, 0, -0.42, 0);
    } else if (type === 'sedacka') {
      m.box('#2b3440', 0.05, 0.03, 0.09, 0, 0, 0);
      m.box('#2b3440', 0.016, HANG.sedacka + 0.1, 0.016, 0, -(HANG.sedacka + 0.1) / 2 + 0.01, -0.05);
      m.box(col, 0.34, 0.018, 0.1, 0, -HANG.sedacka, 0);                       // sedák
      m.box('#2b3440', 0.34, 0.1, 0.014, 0, -HANG.sedacka + 0.055, -0.05);     // operadlo
      m.box('#2b3440', 0.34, 0.012, 0.012, 0, -HANG.sedacka + 0.07, 0.07);     // zábrana
      for (const sx of [-1, 1]) { m.box('#2b3440', 0.012, 0.012, 0.13, sx * 0.165, -HANG.sedacka + 0.07, 0.01); m.box('#2b3440', 0.012, 0.11, 0.012, sx * 0.165, -HANG.sedacka + 0.05, -0.05); }
    } else {
      m.box('#2b3440', 0.04, 0.03, 0.06, 0, 0, 0);
      m.tube('#2b3440', 0.006, 0, -0.01, 0, 0, -HANG.vlek, -0.07);
      m.box(col, 0.15, 0.014, 0.014, 0, -HANG.vlek, -0.07);
    }
    return m.geo();
  }
  function groomerGeo() {
    const m = new Mdl();
    for (const sx of [-1, 1]) { m.box('#1e232b', 0.1, 0.075, 0.48, sx * 0.14, 0.038, 0); for (let q = 0; q < 6; q++) m.box('#3a424f', 0.104, 0.012, 0.03, sx * 0.14, 0.078, -0.2 + q * 0.08); }
    m.box('#d23a2e', 0.3, 0.09, 0.42, 0, 0.12, 0);
    m.box('#d23a2e', 0.25, 0.04, 0.2, 0, 0.185, 0.06);
    m.box('#9fd0ea', 0.245, 0.09, 0.19, 0, 0.245, 0.06);
    m.box('#b9281e', 0.26, 0.02, 0.21, 0, 0.3, 0.06);
    m.box('#ffb020', 0.05, 0.025, 0.03, 0, 0.32, 0.02);                         // maják
    m.box('#b9c2cf', 0.46, 0.1, 0.025, 0, 0.07, 0.3, 0, -0.25);                 // radlica
    m.box('#59636f', 0.03, 0.03, 0.1, -0.1, 0.09, 0.25); m.box('#59636f', 0.03, 0.03, 0.1, 0.1, 0.09, 0.25);
    m.box('#7a8493', 0.44, 0.05, 0.09, 0, 0.04, -0.3);                          // fréza
    m.box('#59636f', 0.03, 0.03, 0.1, 0, 0.09, -0.25);
    const l = new Mdl();
    l.box(0, 0.05, 0.03, 0.012, -0.09, 0.2, 0.162); l.box(0, 0.05, 0.03, 0.012, 0.09, 0.2, 0.162);
    return { body: m.geo(), lamp: l.geo() };
  }

  /* ---------- Scéna ---------- */

  const renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  const scene = new T.Scene();
  scene.background = new T.Color('#bcd7f0');
  scene.fog = new T.Fog('#bcd7f0', 60, 200);
  const camera = new T.PerspectiveCamera(38, 1.5, 0.3, 600);
  const hemi = new T.HemisphereLight('#f2f7ff', '#9fb0cf', 0.86);
  const sun = new T.DirectionalLight('#ffffff', 0.5);
  sun.position.set(-0.8, 0.85, -0.1);
  scene.add(hemi, sun, sun.target);
  /* tiene: slnko vrhá tieň do mapy okolo miesta, kam sa kamera pozerá */
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035;
  const matShadow = new T.ShadowMaterial({ color: '#17306c', opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const SUN = new T.Vector3(0.3, 0.7, 0.6).normalize();
  R3.shadows = true; R3.shadowK = 1; R3.ft = 0.016; R3.fn = 0; R3.lastNow = 0;
  bakeShade = false;
  /* obloha: prechod od obzoru k zenitu, slnko alebo mesiac, v noci hviezdy */
  const skyU = { top: { value: new T.Color() }, hor: { value: new T.Color() }, sunDir: { value: new T.Vector3(0, 1, 0) }, sunCol: { value: new T.Color(1, 1, 1) }, sunK: { value: 1 }, starK: { value: 0 } };
  const skyDome = new T.Mesh(new T.SphereGeometry(420, 24, 14), new T.ShaderMaterial({
    uniforms: skyU, side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunK; uniform float starK;
      void main(){
        vec3 d = normalize(vD);
        float h = clamp(d.y * 1.5, 0.0, 1.0);
        vec3 c = mix(hor, top, pow(h, 0.65));
        float s = max(dot(d, sunDir), 0.0);
        c += sunCol * (smoothstep(0.9993, 0.9997, s) * 0.9 + pow(s, 90.0) * 0.28 + pow(s, 9.0) * 0.1) * sunK;
        vec3 q = floor(d * 170.0);
        float r = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        c += vec3(step(0.9972, r)) * (0.5 + 0.5 * fract(r * 91.7)) * starK * smoothstep(0.04, 0.3, d.y);
        gl_FragColor = vec4(c, 1.0);
      }`
  }));
  skyDome.renderOrder = -10; skyDome.frustumCulled = false;
  scene.add(skyDome);

  bg.width = W * GS; bg.height = H * GS; SC = GS;
  const groundTex = new T.CanvasTexture(bg);
  groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const matGround = new T.MeshBasicMaterial({ map: groundTex });
  const ocv = document.createElement('canvas');
  ocv.width = W * OS; ocv.height = H * OS;
  const octx = ocv.getContext('2d');
  const overTex = new T.CanvasTexture(ocv);
  const matOver = new T.MeshBasicMaterial({ map: overTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false });
  const matOuter = new T.MeshBasicMaterial({ vertexColors: true });

  /* ---------- Sneh ----------
     Zem je maľovaná textúra; tento doplnok k jej shaderu pridá svetlo podľa slnka, zrno, ryhy po ratraku,
     stopy lyžiarov a v noci svetlo okien, lámp a svetlometov. */
  const MKP = 8;                                          // body masky zjazdoviek na dlaždicu
  function dataTex(w, h) {
    const t = new T.DataTexture(new Uint8Array(w * h * 4), w, h, T.RGBAFormat);
    t.magFilter = T.LinearFilter; t.minFilter = T.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
    return t;
  }
  const cordTex = dataTex(W * MKP, H * MKP);              // upravený sneh: váhy štyroch smerov rýh
  const roughTex = dataTex(W * MKP, H * MKP);             // R: rozbitý (neupravený) diel, G: otvorená zjazdovka
  const grainN = (() => {                                 // opakovateľný šum: R, G = sklon, B = výška
    const n = 256, h = new Float32Array(n * n), t = new T.DataTexture(new Uint8Array(n * n * 4), n, n, T.RGBAFormat);
    for (const [cells, amp] of [[8, 0.5], [19, 0.28], [43, 0.16], [97, 0.09]]) {
      const v = (x, y) => hash2(x % cells, y % cells, cells + 7);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = x / n * cells, fy = y / n * cells, ix = Math.floor(fx), iy = Math.floor(fy);
        let a = fx - ix, b = fy - iy; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        h[y * n + x] += amp * lerp(lerp(v(ix, iy), v(ix + 1, iy), a), lerp(v(ix, iy + 1), v(ix + 1, iy + 1), a), b);
      }
    }
    const d = t.image.data, at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
    for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) {
      d[o] = clamp(128 + (at(x + 1, y) - at(x - 1, y)) * 1100, 0, 255);
      d[o + 1] = clamp(128 + (at(x, y + 1) - at(x, y - 1)) * 1100, 0, 255);
      d[o + 2] = clamp(at(x, y) * 250, 0, 255); d[o + 3] = 255;
    }
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true;
    return t;
  })();
  /* teplé svetlo okien a lámp na snehu */
  const wcv = document.createElement('canvas');
  wcv.width = W * 16; wcv.height = H * 16;
  const wctx = wcv.getContext('2d'), warmTex = new T.CanvasTexture(wcv);
  warmTex.flipY = false; warmTex.generateMipmaps = false; warmTex.minFilter = T.LinearFilter;
  /* stopy lyžiarov: kreslia sa rovno na grafickej karte a ostávajú, kým ich nezahladí ratrak alebo nový sneh */
  const TKP = Math.min(renderer.capabilities.maxTextureSize, window.innerWidth < 760 ? 2048 : 4096) >= 4096 ? 64 : 40;
  const trackRT = new T.WebGLRenderTarget(W * TKP, H * TKP, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  const HLN = 4;
  const snowU = {
    uGrain: { value: grainN }, uCord: { value: cordTex }, uRough: { value: roughTex }, uTrack: { value: trackRT.texture }, uWarm: { value: warmTex },
    uSun: { value: new T.Vector3(0, 1, 0) }, uSunK: { value: 1 }, uWarmK: { value: 0 }, uHeadK: { value: 0 },
    uMap: { value: new T.Vector2(W, H) }, uTpx: { value: 1 / TKP }, uHead: { value: Array.from({ length: HLN }, () => new T.Vector4(-99, -99, 0, 1)) }
  };
  function snowShade(m, inner) {
    m.extensions = { derivatives: true };
    m.customProgramCacheKey = () => 'sneh' + (inner ? 1 : 0);
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, snowU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp; varying vec3 vWn;
        uniform sampler2D uGrain; uniform vec3 uSun; uniform float uSunK;
        uniform sampler2D uCord; uniform sampler2D uRough; uniform sampler2D uTrack; uniform sampler2D uWarm;
        uniform float uWarmK; uniform float uHeadK; uniform vec2 uMap; uniform float uTpx; uniform vec4 uHead[${HLN}];
        float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = vWp.xz;
          float px = max(length(dFdx(p)), length(dFdy(p)));                 // koľko dlaždíc pokryje jeden bod obrazu
          vec3 g1 = texture2D(uGrain, p * 0.17).xyz - 0.5, g2 = texture2D(uGrain, p.yx * 0.71 + 0.37).xyz - 0.5, g3 = texture2D(uGrain, p * 2.9).xyz - 0.5;
          vec2 slope = g1.xy * 0.34 + g2.yx * 0.3;
          float fine = 1.0, dark = 0.0;
          vec3 raw = diffuseColor.rgb / max(diffuse, vec3(0.01));
          float snowy = smoothstep(0.42, 0.66, min(raw.r, raw.b));          // cesta, asfalt a hlina nemajú zrno snehu
          ${inner ? `
          vec2 uv = p / uMap;
          vec4 cw = texture2D(uCord, uv); vec4 rw = texture2D(uRough, uv);
          float piste = rw.g, groomed = min(1.0, cw.x + cw.y + cw.z + cw.w);
          vec2 e = vec2(uTpx, 0.0);
          float t0 = texture2D(uTrack, uv).r, tx = texture2D(uTrack, uv + e / uMap).r, tz = texture2D(uTrack, uv + e.yx / uMap).r;
          float near = 1.0 - smoothstep(0.012, 0.05, px);
          slope *= mix(1.0, 0.45, piste);
          fine = mix(1.0, 0.55, groomed);
          /* manšester: ryhy po spádnici, pásy podľa šírky stroja */
          float fr = 150.0, cf = (1.0 - smoothstep(0.008, 0.021, px)) * (1.0 - 0.85 * t0);
          vec2 d1 = vec2(1.0, 0.0), d2 = vec2(0.7071, -0.7071), d3 = vec2(0.0, 1.0), d4 = vec2(0.7071, 0.7071);
          slope += (d1 * cos(p.x * fr) * cw.x + d2 * cos(dot(p, d2) * fr) * cw.y + d3 * cos(p.y * fr) * cw.z + d4 * cos(dot(p, d4) * fr) * cw.w) * 0.25 * cf;
          vec4 q = vec4(p.x, dot(p, d2), p.y, dot(p, d4)) * 2.0;
          vec4 band = smoothstep(vec4(0.44), vec4(0.5), abs(fract(q) - 0.5));
          vec4 tone = step(vec4(0.5), fract(q * 0.5));
          dark += dot(band * 0.05 + tone * 0.022, cw) * (1.0 - smoothstep(0.03, 0.12, px)) * (1.0 - t0);
          /* neupravený diel: hrbole */
          vec3 mg = texture2D(uGrain, p * 0.42 + 0.21).xyz - 0.5;
          slope += mg.xy * 1.5 * rw.r; dark += (0.5 - mg.z) * 0.05 * rw.r;
          /* stopy lyžiarov */
          slope += vec2(t0 - tx, t0 - tz) * 1.5 * near;
          dark += t0 * mix(0.07, 0.1, near);
          ` : ''}
          slope = (slope + g3.xy * 0.34 * fine) * mix(0.25, 1.0, snowy);
          vec3 n = normalize(normalize(vWn) + vec3(-slope.x, 0.0, -slope.y));
          float rel = dot(n, uSun) - dot(vec3(0.0, 0.958, 0.287), uSun);
          float k = clamp(1.0 + rel * 0.62 * uSunK, 0.66, 1.1) - dark;
          diffuseColor.rgb *= k * mix(vec3(0.9, 0.95, 1.05), vec3(1.0), clamp((k - 0.7) / 0.28, 0.0, 1.0));
          /* trblietanie kryštálikov */
          float sp = step(0.9955, sHash(floor(p * 130.0))) * (1.0 - smoothstep(0.004, 0.014, px));
          diffuseColor.rgb += sp * snowy * 0.3 * uSunK * smoothstep(-0.1, 0.3, rel + 0.12) * diffuse;
          ${inner ? `
          /* umelé svetlo: okná, lampy a svetlomety ratrakov */
          vec3 alb = diffuseColor.rgb / max(diffuse, vec3(0.15));
          diffuseColor.rgb += alb * texture2D(uWarm, uv).rgb * uWarmK * (0.8 + 0.6 * n.y - 0.4);
          float hl = 0.0;
          for (int i = 0; i < ${HLN}; i++) {
            vec2 v = p - uHead[i].xy; float a = dot(v, uHead[i].zw), b = abs(dot(v, vec2(-uHead[i].w, uHead[i].z)));
            hl += smoothstep(0.0, 0.25, a) * (1.0 - smoothstep(0.8, 4.2, a)) * (1.0 - smoothstep(0.35, 1.0, b / (0.2 + max(a, 0.0) * 0.42)));
          }
          diffuseColor.rgb += alb * vec3(1.0, 0.93, 0.76) * min(hl, 1.2) * uHeadK * (0.85 + slope.x * 0.5);
          ` : ''}
        }`);
    };
  }
  snowShade(matGround, true); snowShade(matOuter, false);

  /* Masky zjazdoviek: kde je upravený sneh, ktorým smerom išiel ratrak a kde sú hrbole. */
  function paintMasks() {
    const cd = cordTex.image.data, rd = roughTex.image.data, gq = RS ? RS.groomQ : 1, MW = W * MKP, P = (x, y) => inMap(x, y) && S.piste[idx(x, y)];
    cd.fill(0); rd.fill(0);
    R3.groomed = [];
    for (let i = 0; i < N; i++) {
      if (!S.piste[i] || !openT[i]) continue;
      const x = i % W, y = (i - x) / W, good = hash2(x, y, seed + 77) < gq;
      const gx = (hW(x + 1, y + 0.5) - hW(x, y + 0.5)), gz = (hW(x + 0.5, y + 1) - hW(x + 0.5, y));
      /* smer jazdy po svahu, zaokrúhlený na 45°: 0 = pozdĺž z, 1 a 3 = šikmo, 2 = pozdĺž x */
      const dir = (Math.round(Math.atan2(gx, gz) / (Math.PI / 4)) + 8) % 4;
      const l = P(x - 1, y), r = P(x + 1, y), u = P(x, y - 1), d = P(x, y + 1);
      if (good) R3.groomed.push(i);
      for (let b = 0; b < MKP; b++) for (let a = 0; a < MKP; a++) {
        const fx = (a + 0.5) / MKP, fy = (b + 0.5) / MKP;                                       // zaoblené rohy ako v maľbe
        const cx = fx < 0.44 && !l ? 0.44 - fx : fx > 0.56 && !r ? fx - 0.56 : 0, cy = fy < 0.44 && !u ? 0.44 - fy : fy > 0.56 && !d ? fy - 0.56 : 0;
        if (cx && cy && Math.hypot(cx, cy) > 0.44) continue;
        const o = ((y * MKP + b) * MW + x * MKP + a) * 4;
        rd[o + 1] = 255;
        if (good) cd[o + dir] = 255; else rd[o] = 255;
      }
    }
    cordTex.needsUpdate = roughTex.needsUpdate = true;
  }
  /* svetlo stožiarov: prisvetlí zem v ich dosahu, keď sa zotmie */
  const lcv = document.createElement('canvas');
  lcv.width = W * 8; lcv.height = H * 8;
  const lctx = lcv.getContext('2d'), litTex = new T.CanvasTexture(lcv);
  const matLit = new T.MeshBasicMaterial({ map: litTex, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
  const FLAT = { delo: 1, parkovisko: 1, svetlo: 1 };      // stoja priamo na svahu, bez základu
  let ground = null, overlay = null, outer = null, litMesh = null, shadowMesh = null;

  const OX0 = -24, OX1 = W + 24, OZ0 = -20, OZ1 = H + 18;

  function buildTerrain() {
    R3.seed = seed;
    for (const o of [ground, overlay, outer, litMesh, shadowMesh]) if (o) { scene.remove(o); if (o === ground || o === outer) o.geometry.dispose(); }
    const q = 4, nx = W * q, nz = H * q, pos = new Float32Array((nx + 1) * (nz + 1) * 3), uv = new Float32Array((nx + 1) * (nz + 1) * 2), ind = [];
    for (let j = 0, p = 0, u = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = i / q, z = j / q;
      pos[p++] = x; pos[p++] = hW(x, z); pos[p++] = z;
      uv[u++] = x / W; uv[u++] = 1 - z / H;
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      ind.push(a, c, b, b, c, d);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    g.setIndex(ind);
    g.computeVertexNormals();                 // tieňový materiál bez normál nevie nájsť svoje miesto v tieňovej mape
    ground = new T.Mesh(g, matGround);
    overlay = new T.Mesh(g, matOver);
    litMesh = new T.Mesh(g, matLit);
    shadowMesh = new T.Mesh(g, matShadow);
    shadowMesh.receiveShadow = true; shadowMesh.renderOrder = 3;      // až nad kresbou zjazdoviek, aby tieň padal aj na ne
    litMesh.renderOrder = 1; litMesh.visible = false;
    overlay.renderOrder = 2;
    /* krajina za mapou: redšia sieť s farbou vo vrcholoch */
    const ox = OX1 - OX0, oz = OZ1 - OZ0, op = new Float32Array((ox + 1) * (oz + 1) * 3), oi = [];
    for (let j = 0, p = 0; j <= oz; j++) for (let i = 0; i <= ox; i++) {
      const x = OX0 + i, z = OZ0 + j, inside = x > 0 && x < W && z > 0 && z < H;
      op[p++] = x; op[p++] = hW(x, z) - (inside ? 0.6 : 0); op[p++] = z;
    }
    for (let j = 0; j < oz; j++) for (let i = 0; i < ox; i++) {
      const a = j * (ox + 1) + i, b = a + 1, c = a + ox + 1, d = c + 1;
      oi.push(a, c, b, b, c, d);
    }
    const og = new T.BufferGeometry();
    og.setAttribute('position', new T.BufferAttribute(op, 3));
    og.setAttribute('color', new T.BufferAttribute(new Float32Array((ox + 1) * (oz + 1) * 3), 3));
    og.setIndex(oi);
    og.computeVertexNormals();
    outer = new T.Mesh(og, matOuter);
    scene.add(outer, ground, shadowMesh, litMesh, overlay);
    /* les za okrajom mapy */
    R3.outerTrees = [];
    for (let z = OZ0; z < OZ1; z++) for (let x = OX0; x < OX1; x++) {
      if (x >= 0 && x < W && z >= 0 && z < H) continue;
      if (z >= H - 1 && z <= H + 1) continue;                                 // cesta údolím
      if (fbm(x * 0.21 + 40, z * 0.21, seed + 53) < 0.47) continue;
      for (let k = 0; k < 2; k++) {
        const tx = x + hash2(x * 3 + k, z, seed + 11), tz = z + hash2(x, z * 3 + k, seed + 17), y = hW(tx, tz);
        if (y > HS * 0.78) continue;
        R3.outerTrees.push(tx, y, tz, 0.55 + 0.4 * hash2(x + k, z + k, seed + 23));
      }
    }
    R3.outerOK = false;
  }

  function colorOuter() {
    const ca = outer.geometry.attributes.color, pa = outer.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), z = pa.getZ(i), ev = clamp(hW(x, z) / HS, 0, 1.3);
      const gx = (hW(x + 0.5, z) - hW(x - 0.5, z)) / HS, gy = (hW(x, z + 0.5) - hW(x, z - 0.5)) / HS;
      const forest = fbm(x * 0.21 + 40, z * 0.21, seed + 53) >= 0.47 && ev < 0.78 ? 1 : 0;
      terrColor(ev, clamp(gx * 11 + (gy + 0.04) * 7.5, -1, 1), forest, vnoise(x * 1.9, z * 1.9, seed + 301), 0, clamp((ev - 0.8) * 4, 0, 1));
      ca.setXYZ(i, TC[0] / 255, TC[1] / 255, TC[2] / 255);
    }
    ca.needsUpdate = true;
  }

  /* ---------- Hromadné modely ---------- */

  function instanced(geo, cap, colored) {
    const m = new T.InstancedMesh(geo, colored ? matIC : matI, cap);
    if (colored) m.setColorAt(0, _c.set('#ffffff'));      // farby treba založiť, kým má sieť plnú kapacitu
    m.frustumCulled = false; m.count = 0; m.castShadow = true;
    scene.add(m);
    return m;
  }
  const treeGeos = [treeGeo(false), treeGeo(true)], rockGeos = [rockGeo(false), rockGeo(true)];
  const rocks = instanced(rockGeos[1], 1500, false);
  /* Stromy sú po kusoch mapy, aby sa kreslili a tienili len tie, ktoré sú v zábere. */
  const TCH = 11, treeChunks = new Map(), treeBound = new T.Sphere(new T.Vector3(0, 0.5, 0), 12);
  for (const g of treeGeos) g.boundingSphere = treeBound;
  function buildTrees(list, geo) {
    const buckets = new Map();
    for (let i = 0; i < list.length; i += 4) {
      const key = Math.floor((list[i] - OX0) / TCH) + 100 * Math.floor((list[i + 2] - OZ0) / TCH);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(i);
    }
    let rmax = 4;
    for (const m of treeChunks.values()) m.visible = false;
    for (const [key, arr] of buckets) {
      let m = treeChunks.get(key);
      if (!m || m.userData.cap < arr.length) {
        if (m) { scene.remove(m); m.dispose(); }
        const cap = Math.ceil(arr.length * 1.15) + 8;
        m = new T.InstancedMesh(geo, matIC, cap);
        m.setColorAt(0, _c.set('#ffffff'));
        m.userData.cap = cap; m.castShadow = true;
        scene.add(m);
        treeChunks.set(key, m);
      }
      let cy = 0;
      for (const i of arr) cy += list[i + 1];
      const cx = OX0 + ((key % 100) + 0.5) * TCH, cz = OZ0 + (Math.floor(key / 100) + 0.5) * TCH;
      cy /= arr.length;
      m.position.set(cx, cy, cz); m.updateMatrixWorld();
      let n = 0;
      for (const i of arr) {
        const x = list[i], y = list[i + 1], z = list[i + 2], sz = list[i + 3], h = hash2(Math.round(x * 31), Math.round(z * 31), 77);
        _m.compose(_p.set(x - cx, y - 0.03 - cy, z - cz), _q.setFromEuler(_e.set(0, h * 6.28, 0)), _s.set(sz * (0.9 + 0.3 * h), sz, sz * (0.9 + 0.3 * h)));
        m.setMatrixAt(n, _m);
        const v = 0.86 + 0.28 * hash2(Math.round(x * 17), Math.round(z * 17), 79);
        m.setColorAt(n, _c.setRGB(v, v, v));
        rmax = Math.max(rmax, Math.hypot(x - cx, y - cy, z - cz) + 1.4);
        n++;
      }
      m.geometry = geo; m.count = n; m.visible = true;
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
    treeBound.radius = rmax;
  }
  const SK = skierGeos();
  const skBody = instanced(SK.body, 1400, true), skGear = instanced(SK.gear, 1400, false);
  const cars = instanced(carGeo(), 600, true);
  const cabins = { vlek: instanced(cabinGeo('vlek'), 500, false), sedacka: instanced(cabinGeo('sedacka'), 500, false), kabinka: instanced(cabinGeo('kabinka'), 500, false) };
  const GR = groomerGeo();
  const gStatic = new T.Group(), gLifts = new T.Group(), gGroom = new T.Group();
  scene.add(gStatic, gLifts, gGroom);

  /* značka nad vybraným hosťom a priesvitný náhľad stavby */
  const marker = new T.Mesh(new T.ConeGeometry(0.07, 0.16, 4), new T.MeshBasicMaterial({ color: '#ffc41a', fog: false }));
  marker.rotation.x = Math.PI; marker.visible = false;
  const ghost = new T.Mesh(buildingModel('bufet').body, matGhost);
  ghost.visible = false;
  scene.add(marker, ghost);

  /* výkričníky nad stanicami */
  function bangMat(col) {
    const t = document.createElement('canvas');
    t.width = t.height = 64;
    const c = t.getContext('2d');
    c.fillStyle = '#fff'; c.beginPath(); c.arc(32, 32, 31, 0, 6.3); c.fill();
    c.fillStyle = col; c.beginPath(); c.arc(32, 32, 26, 0, 6.3); c.fill();
    c.fillStyle = '#fff'; c.font = '800 46px "Sofia Sans Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('!', 32, 35);
    return new T.SpriteMaterial({ map: new T.CanvasTexture(t), sizeAttenuation: false, depthTest: false, fog: false });
  }
  const bangRed = bangMat('#d93a2b'), bangOrange = bangMat('#ff8a1f');

  /* ---------- Častice ---------- */

  const dotTex = (() => {
    const t = document.createElement('canvas');
    t.width = t.height = 32;
    const c = t.getContext('2d'), g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    return new T.CanvasTexture(t);
  })();
  function points(n, material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const p = new T.Points(g, material);
    p.frustumCulled = false;
    scene.add(p);
    return p;
  }
  const NSNOW = 2600, snowSeed = new Float32Array(NSNOW * 4);
  for (let i = 0; i < NSNOW * 4; i++) snowSeed[i] = Math.random();
  const snowPts = points(NSNOW, new T.PointsMaterial({ size: 0.2, map: dotTex, transparent: true, depthWrite: false, color: '#ffffff', sizeAttenuation: true }));
  for (let i = 0; i < NSNOW * 3; i++) snowPts.geometry.attributes.color.array[i] = 1;
  const puffPts = points(900, new T.PointsMaterial({ size: 0.42, map: dotTex, transparent: true, depthWrite: false, vertexColors: true, blending: T.AdditiveBlending, sizeAttenuation: true }));
  const glowPts = points(400, new T.PointsMaterial({ size: 2.2, map: new T.CanvasTexture(glowTex), transparent: true, depthWrite: false, vertexColors: true, blending: T.AdditiveBlending, sizeAttenuation: true, fog: false }));

  /* ---------- Stopy lyžiarov a odlietajúci sneh ---------- */

  const NTR = 60000, trackScene = new T.Scene(), trackCam = new T.Camera();
  const trackMat = (blend) => new T.ShaderMaterial({
    depthTest: false, depthWrite: false, transparent: true, side: T.DoubleSide, blending: blend,
    vertexShader: `varying vec2 vK; void main() { vK = vec2(position.y, position.z); gl_Position = vec4(position.x, uv.x, 0.0, 1.0); }`,
    fragmentShader: `varying vec2 vK; void main() { ${blend === T.NoBlending ? 'gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);' : 'gl_FragColor = vec4(vec3(vK.y), vK.y > 0.5 ? (1.0 - vK.x * vK.x) * 0.62 : vK.x);'} }`
  });
  /* vrchol: position = (x na plátne, priečna poloha v stope, 1 = stopa / 0 = zahladenie), uv.x = y na plátne */
  function ribbon(n, blend) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
    const m = new T.Mesh(g, trackMat(blend));
    m.frustumCulled = false; m.userData.n = 0; m.userData.max = n;
    trackScene.add(m);
    return m;
  }
  const wipes = ribbon(N * 6 + 6, T.NormalBlending), trails = ribbon(NTR, T.NormalBlending);
  wipes.renderOrder = 0; trails.renderOrder = 1;
  /* pás z a do b so šírkou 2·hw; k = 1 stopa, inak zahladenie so silou s */
  function strip(m, ax, az, bx, bz, hw, s) {
    let n = m.userData.n;
    if (n + 6 > m.userData.max) return;
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, px = -dz / l * hw, pz = dx / l * hw;
    const pa = m.geometry.attributes.position.array, ua = m.geometry.attributes.uv.array;
    for (const [x, z, v] of [[ax + px, az + pz, 1], [ax - px, az - pz, -1], [bx + px, bz + pz, 1], [bx + px, bz + pz, 1], [ax - px, az - pz, -1], [bx - px, bz - pz, -1]]) {
      pa[n * 3] = x / W * 2 - 1; pa[n * 3 + 1] = s == null ? v : s; pa[n * 3 + 2] = s == null ? 1 : 0;
      ua[n * 2] = z / H * 2 - 1; n++;
    }
    m.userData.n = n;
  }
  const wipeTile = (x, y, s) => strip(wipes, x + 0.5, y, x + 0.5, y + 1, 0.5, s);
  const wipeAll = s => strip(wipes, W / 2, 0, W / 2, H, W / 2, s);
  function flushTracks() {
    if (!trails.userData.n && !wipes.userData.n) return;
    for (const m of [wipes, trails]) {
      m.geometry.setDrawRange(0, m.userData.n); m.visible = m.userData.n > 0;
      if (m.visible) { m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.uv.needsUpdate = true; }
      m.userData.n = 0;
    }
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(trackRT);
    renderer.render(trackScene, trackCam);
    renderer.setRenderTarget(null);
    renderer.autoClear = ac;
  }
  /* Ráno: ratrak zahladil upravené diely, čerstvý sneh zasypal aj zvyšok. */
  function newDayTracks() {
    const key = seed + ':' + S.season + ':' + S.day;
    if (key === R3.trackDay) return;
    const cont = R3.trackDay && R3.trackDay.split(':')[0] === String(seed);
    R3.trackDay = key;
    if (!cont) { wipeAll(1); return; }
    wipeAll(clamp(0.25 + (S.yesterday && S.weather.snowfall || 0) / 14, 0, 1));
    for (const i of R3.groomed || []) wipeTile(i % W, Math.floor(i / W), 1);
  }

  const NSP = 1800, spP = new Float32Array(NSP * 7);          // x, y, z, vx, vy, vz, život
  const sprayPts = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ size: 0.115, map: dotTex, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }));
  sprayPts.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(NSP * 3), 3));
  sprayPts.geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(NSP * 4), 4));
  sprayPts.frustumCulled = false; sprayPts.renderOrder = 5;
  scene.add(sprayPts);
  let spN = 0;
  function emitSpray(x, y, z, vx, vz, n) {
    for (let i = 0; i < n; i++) {
      const o = (spN++ % NSP) * 7, r = Math.random();
      spP[o] = x + (Math.random() - 0.5) * 0.05; spP[o + 1] = y + 0.012; spP[o + 2] = z + (Math.random() - 0.5) * 0.05;
      spP[o + 3] = vx * (0.5 + r) + (Math.random() - 0.5) * 0.12; spP[o + 4] = 0.16 + Math.random() * 0.26; spP[o + 5] = vz * (0.5 + r) + (Math.random() - 0.5) * 0.12;
      spP[o + 6] = 0.45 + Math.random() * 0.3;
    }
  }
  function updateSpray(dt) {
    const pa = sprayPts.geometry.attributes.position.array, ca = sprayPts.geometry.attributes.color.array, br = lerp(1, 0.5, duskNow);
    let n = 0;
    for (let i = 0; i < NSP; i++) {
      const o = i * 7;
      if (spP[o + 6] <= 0) continue;
      spP[o + 6] -= dt; spP[o + 4] -= dt * 0.8;
      spP[o] += spP[o + 3] * dt; spP[o + 1] += spP[o + 4] * dt; spP[o + 2] += spP[o + 5] * dt;
      pa[n * 3] = spP[o]; pa[n * 3 + 1] = spP[o + 1]; pa[n * 3 + 2] = spP[o + 2];
      ca[n * 4] = 0.84 * br; ca[n * 4 + 1] = 0.9 * br; ca[n * 4 + 2] = br; ca[n * 4 + 3] = clamp(spP[o + 6] * 2.6, 0, 1);
      n++;
    }
    sprayPts.visible = n > 0;
    sprayPts.geometry.setDrawRange(0, n);
    sprayPts.geometry.attributes.position.needsUpdate = true; sprayPts.geometry.attributes.color.needsUpdate = true;
  }

  /* ---------- Stavba nehybných vecí ---------- */

  /* Výška, v ktorej stavba sedí na svahu: bližšie k hornému okraju, aby ju svah nezasypal; medzeru dolu zakryje základ. */
  function seatY(x, z) {
    const a = hW(x - 0.35, z - 0.3), b = hW(x + 0.35, z - 0.3), c = hW(x - 0.35, z + 0.3), d = hW(x + 0.35, z + 0.3), lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
    return lo + Math.min(hi - lo, 0.42) * 0.6 + 0.02;
  }
  function place(model, x, z, ry, y) {
    if (y == null) y = seatY(x, z);
    const cr = Math.cos(ry || 0), sr = Math.sin(ry || 0);
    const body = new T.Mesh(model.body, matV);
    body.position.set(x, y, z); body.rotation.y = ry || 0;
    gStatic.add(body);
    if (model.win) { const wn = new T.Mesh(model.win, matWin); wn.position.copy(body.position); wn.rotation.y = ry || 0; gStatic.add(wn); }
    for (const [sx, sy, sz] of model.smoke || []) R3.smoke.push([x + sx * cr + sz * sr, y + sy, z - sx * sr + sz * cr]);
    return y;
  }

  /* Podpery lana: stanice a stĺpy. Vráti aj funkciu výšky lana v mieste d. */
  function liftPath(l) {
    const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1), ux = (l.x2 - l.x1) / len, uz = (l.y2 - l.y1) / len;
    const ax = l.x1 + 0.5, az = l.y1 + 0.5, D = STATION[l.type], n = Math.max(2, Math.round(len / 2.3));
    const sup = [{ d: 0, y: hW(ax, az) + D.cab, g: 0 }];
    for (let k = 1; k < n; k++) {
      const d = len * k / n;
      let top = -1e9;
      for (let q = -3; q <= 3; q++) top = Math.max(top, hW(ax + ux * (d + q * 0.35), az + uz * (d + q * 0.35)));
      sup.push({ d, y: top + CABLE_H[l.type], g: hW(ax + ux * d, az + uz * d) });
    }
    sup.push({ d: len, y: hW(ax + ux * len, az + uz * len) + D.cab, g: 0 });
    const yAt = d => {
      d = clamp(d, 0, len);
      let k = 1;
      while (k < sup.length - 1 && sup[k].d < d) k++;
      const a = sup[k - 1], b = sup[k];
      return lerp(a.y, b.y, (d - a.d) / (b.d - a.d || 1));
    };
    return { len, ux, uz, ax, az, sup, yAt, yaw: Math.atan2(ux, uz) };
  }

  function buildLift(l) {
    const P = (l._p3 = liftPath(l)), m = new Mdl();
    const px = -P.uz * SIDE, pz = P.ux * SIDE, rope = l._broken > 0 ? '#d93a2b' : l.open ? '#232c38' : '#8791a1';
    for (let k = 0; k < P.sup.length; k++) {
      const s0 = P.sup[k], x = P.ax + P.ux * s0.d, z = P.az + P.uz * s0.d;
      if (k > 0) {
        const s1 = P.sup[k - 1], x1 = P.ax + P.ux * s1.d, z1 = P.az + P.uz * s1.d;
        m.tube(rope, 0.011, x1 + px, s1.y, z1 + pz, x + px, s0.y, z + pz);
        m.tube(rope, 0.011, x1 - px, s1.y, z1 - pz, x - px, s0.y, z - pz);
      }
      if (k > 0 && k < P.sup.length - 1) {                                       // stĺp
        const tall = l.type !== 'vlek';
        m.tube('#59636f', tall ? 0.04 : 0.025, x, s0.g - 0.3, z, x, s0.y + 0.06, z);
        m.tube('#39424f', tall ? 0.03 : 0.02, x + px * 1.35, s0.y + 0.05, z + pz * 1.35, x - px * 1.35, s0.y + 0.05, z - pz * 1.35);
        m.tube('#39424f', 0.03, x + px - P.ux * 0.09, s0.y + 0.02, z + pz - P.uz * 0.09, x + px + P.ux * 0.09, s0.y + 0.02, z + pz + P.uz * 0.09);
        m.tube('#39424f', 0.03, x - px - P.ux * 0.09, s0.y + 0.02, z - pz - P.uz * 0.09, x - px + P.ux * 0.09, s0.y + 0.02, z - pz + P.uz * 0.09);
        m.sph(SNOW, tall ? 0.07 : 0.045, x, s0.g + 0.01, z, 0.5);
      }
    }
    /* ohrada radu za dolnou stanicou a tabuľa s čakaním */
    const qg = queueGeom(l);
    for (const f of queueFences(l)) {
      const n = Math.max(1, Math.round(Math.hypot(f[2] - f[0], f[3] - f[1]) / 0.3));
      let lx = 0, ly = 0, lz = 0;
      for (let k = 0; k <= n; k++) {
        const x = lerp(f[0], f[2], k / n), z = lerp(f[1], f[3], k / n), y = hW(x, z);
        m.box('#e9edf3', 0.014, 0.1, 0.014, x, y + 0.05, z);
        if (k) { m.tube('#ff7a1a', 0.006, lx, ly + 0.09, lz, x, y + 0.09, z); m.tube('#ff7a1a', 0.005, lx, ly + 0.05, lz, x, y + 0.05, z); }
        lx = x; ly = y; lz = z;
      }
    }
    {
      const a = qg.a0 - (qg.K - 1) * Q_STEP - 0.14, b = qg.b0 - (qg.L - 1) * Q_LANE - 0.16, x = qg.ox + qg.ux * a + qg.vx * b, z = qg.oy + qg.uy * a + qg.vy * b, y = hW(x, z);
      m.tube('#59636f', 0.012, x, y - 0.05, z, x, y + 0.46, z);
      const sc = document.createElement('canvas');
      sc.width = 128; sc.height = 56;
      const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(sc), fog: false }));
      sp.userData = { sign: true, ctx: sc.getContext('2d'), txt: '' };
      sp.position.set(x, y + 0.56, z); sp.scale.set(0.46, 0.2, 1);
      gLifts.add(sp);
      l._sign = sp;
    }
    const mesh = new T.Mesh(m.geo(), matV);
    mesh.userData.own = true;
    gLifts.add(mesh);
    const st = stationModel(l.type), x2 = l.x2 + 0.5, z2 = l.y2 + 0.5;
    for (const [x, z, ry] of [[P.ax, P.az, P.yaw], [x2, z2, P.yaw + Math.PI]]) {
      const y = hW(x, z), b = new T.Mesh(st.body, matV), wn = new T.Mesh(st.win, matWin);
      b.position.set(x, y, z); b.rotation.y = ry; wn.position.set(x, y, z); wn.rotation.y = ry;
      gLifts.add(b, wn);
      if (l.open) R3.lamps.push([x, y + STATION[l.type].h * 0.6, z]);
    }
    const bang = (x, z, mt) => { const s = new T.Sprite(mt); s.position.set(x, hW(x, z) + STATION[l.type].h + 0.7, z); s.scale.set(0.045, 0.045, 1); s.renderOrder = 5; gLifts.add(s); };
    if (!l._usable) bang(x2, z2, bangRed);
    if (l._broken > 0) bang(P.ax, P.az, bangOrange);
  }

  /* Trasa ratrakov: prejdú všetky otvorené zjazdovky dlaždicu po dlaždici. */
  function groomTour() {
    const seen = new Uint8Array(N), tour = [];
    for (let s0 = N - 1; s0 >= 0; s0--) {
      if (!openT[s0] || seen[s0]) continue;
      const stack = [s0];
      seen[s0] = 1; tour.push(s0);
      while (stack.length) {
        const c = stack[stack.length - 1], x = c % W, y = (c - x) / W;
        let nxt = -1;
        for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          if (openT[n] && !seen[n]) { nxt = n; break; }
        }
        if (nxt < 0) { stack.pop(); if (stack.length) tour.push(stack[stack.length - 1]); }
        else { seen[nxt] = 1; stack.push(nxt); tour.push(nxt); }
      }
    }
    return tour;
  }

  window.build3D = function () {
    if (R3.seed !== seed) buildTerrain();
    groundTex.needsUpdate = true;
    paintMasks();
    if (R3.snowDrawn !== Math.round(S.snow) || !R3.outerOK) { colorOuter(); R3.snowDrawn = Math.round(S.snow); R3.outerOK = true; }
    const snowy = S.snow > 18 ? 1 : 0;
    rocks.geometry = rockGeos[S.snow > 8 ? 1 : 0];
    /* stromy a skaly */
    const tl = R3.outerTrees.slice();
    for (let i = 0; i < inst.trees.length; i += 3) tl.push(inst.trees[i], hW(inst.trees[i], inst.trees[i + 1]), inst.trees[i + 1], inst.trees[i + 2] * 1.05);
    buildTrees(tl, treeGeos[snowy]);
    let n = 0;
    for (let i = 0; i < inst.rocks.length && n < 1490; i += 4) {
      const x = inst.rocks[i], z = inst.rocks[i + 1], sz = inst.rocks[i + 2], v = inst.rocks[i + 3];
      _m.compose(_p.set(x, hW(x, z) - sz * 0.25, z), _q.setFromEuler(_e.set(v * 0.5, v * 6.28, v * 0.4)), _s.set(sz * (0.55 + 0.3 * v), sz * (0.75 + 0.5 * v), sz * 0.6));
      rocks.setMatrixAt(n++, _m);
    }
    rocks.count = n; rocks.instanceMatrix.needsUpdate = true;

    /* budovy, dedina, lampy */
    while (gStatic.children.length) gStatic.remove(gStatic.children[0]);
    for (const o of gLifts.children) { if (o.userData.own) o.geometry.dispose(); if (o.userData.sign) { o.material.map.dispose(); o.material.dispose(); } }
    while (gLifts.children.length) gLifts.remove(gLifts.children[0]);
    while (gGroom.children.length) gGroom.remove(gGroom.children[0]);
    R3.smoke = []; R3.spray = []; R3.lamps = []; R3.groomers = []; R3.masts = [];
    lctx.clearRect(0, 0, lcv.width, lcv.height);
    lctx.globalCompositeOperation = 'lighter';
    for (const b of S.buildings) {
      if (b.type !== 'svetlo') continue;
      const cx = (b.x + 0.5) * 8, cy = (b.y + 0.5) * 8, r = (BUILDINGS.svetlo.radius + 0.6) * 8, gr = lctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      gr.addColorStop(0, 'rgba(255,238,200,.75)'); gr.addColorStop(0.6, 'rgba(255,232,185,.5)'); gr.addColorStop(1, 'rgba(255,225,170,0)');
      lctx.fillStyle = gr;
      lctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    lctx.globalCompositeOperation = 'source-over';
    litTex.needsUpdate = true;
    /* svetlo z okien a lámp na snehu */
    wctx.globalCompositeOperation = 'source-over'; wctx.fillStyle = '#000'; wctx.fillRect(0, 0, wcv.width, wcv.height);
    wctx.globalCompositeOperation = 'lighter';
    const warm = (x, z, r, k, sx) => {
      wctx.save(); wctx.translate(x * 16, z * 16); wctx.scale(sx || 1, 1);
      const gr = wctx.createRadialGradient(0, 0, 0, 0, 0, r * 16), c = a => `rgba(255,178,92,${a * k})`;
      gr.addColorStop(0, c(1)); gr.addColorStop(0.3, c(0.55)); gr.addColorStop(0.65, c(0.16)); gr.addColorStop(1, c(0));
      wctx.fillStyle = gr; wctx.fillRect(-r * 16, -r * 16, r * 32, r * 32); wctx.restore();
    };
    for (const [x, y] of VILLAGE) warm(x, y + 0.02, 0.95, 0.75, 1.15);
    warm(CHURCH[0], CHURCH[1] - 0.05, 0.9, 0.5);
    for (const x of LAMPS) warm(x + 0.08, 29.15, 1.5, 1);
    for (const b of S.buildings) {
      if (FLAT[b.type]) continue;
      const big = b.type === 'hotel' || b.type === 'koliba';
      warm(b.x + 0.5, b.y + 0.88, big ? 1.5 : 1.05, big ? 1 : 0.8, 1.1);
      if (big) warm(b.x + 0.5, b.y + 0.5, 1.25, 0.5);
    }
    for (const l of S.lifts) { warm(l.x1 + 0.5, l.y1 + 0.75, 1.1, 0.75); warm(l.x2 + 0.5, l.y2 + 0.5, 0.95, 0.5); }
    warmTex.needsUpdate = true;
    R3.needCast = true;
    for (const [x, y, w, h, wall, roof, ch] of VILLAGE) place(villageModel(w, h, wall, roof, ch), x, y - 0.3, 0);
    place(churchModel(), CHURCH[0], CHURCH[1] - 0.55, 0);
    const lamp = models.lamp || (models.lamp = (() => { const m = new Mdl(); m.cyl('#2a3442', 0.012, 0.46, 0, 0.23, 0); m.box('#2a3442', 0.1, 0.012, 0.012, 0.045, 0.46, 0); const l = new Mdl(); l.box(0, 0.05, 0.02, 0.03, 0.08, 0.45, 0); return { body: m.geo(), lampGeo: l.geo() }; })());
    for (const x of LAMPS) {
      const y = hW(x, 29.15);
      const b = new T.Mesh(lamp.body, matV), h = new T.Mesh(lamp.lampGeo, matLamp);
      b.position.set(x, y, 29.15); h.position.set(x, y, 29.15);
      gStatic.add(b, h);
      R3.lamps.push([x + 0.08, y + 0.44, 29.15]);
    }
    let gi = 0;
    for (const b of S.buildings) {
      const M = buildingModel(b.type), x = b.x + 0.5, z = b.y + 0.5;
      const ry = b.type === 'delo' ? hash2(b.x, b.y, 91) * 6.28 : 0;
      const y = place(M, x, z, ry, FLAT[b.type] ? hW(x, z) : null);
      if (b.type === 'svetlo') R3.masts.push([x, y + 1.2, z]);
      if (M.spray) R3.spray.push([x + M.spray[2] * Math.sin(ry), y + M.spray[1], z + M.spray[2] * Math.cos(ry), ry]);
      if (b.type === 'ratrak') {
        const g = new T.Group(), body = new T.Mesh(GR.body, matV), lm = new T.Mesh(GR.lamp, matLamp);
        g.add(body, lm);
        gGroom.add(g);
        R3.groomers.push({ g, hx: x, hz: z + 0.3, i: gi++ });      // cez deň stojí vo vrátach garáže, na vlastnej dlaždici
      }
    }
    for (const l of S.lifts) buildLift(l);
    R3.tour = groomTour();
    /* parkovacie miesta */
    R3.slots = carSlots.map(q => [(q[0] + q[2] / 2) / GS, (q[1] + q[3] / 2) / GS, q[4]]);
    n = 0;
    for (const [x, z, ci] of R3.slots) {
      if (n >= 600) break;
      _m.compose(_p.set(x, hW(x, z) + 0.005, z), _q.setFromEuler(_e.set(0, hash2(n, 5, 3) > 0.5 ? Math.PI : 0, 0)), _s.set(1, 1, 1));
      cars.setMatrixAt(n, _m); cars.setColorAt(n, _c.set(CARS[ci])); n++;
    }
    cars.instanceMatrix.needsUpdate = true; cars.instanceColor.needsUpdate = true;
    R3.overKey = '';
    R3.ready = true;
  };

  /* ---------- Kamera ---------- */

  function groundHit(cx, cy) {
    const r = cv.getBoundingClientRect();
    const nx = (cx - r.left) / r.width * 2 - 1, ny = -((cy - r.top) / r.height * 2 - 1);
    const o = camera.position, d = _v.set(nx, ny, 0.5).unproject(camera).sub(o).normalize();
    let t0 = 0, t = 0.3;
    for (let i = 0; i < 900 && t < 400; i++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (y < hW(x, z)) {
        let a = t0, b = t;
        for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (o.y + d.y * m < hW(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      t0 = t; t += Math.max(0.12, t * 0.015);
    }
    return null;
  }
  window.pick3D = function (ev) {
    const h = groundHit(ev.clientX, ev.clientY);
    if (!h) return null;
    const x = Math.floor(h.x), y = Math.floor(h.z);
    return inMap(x, y) ? { x, y } : null;
  };
  /* Klik na model stavby alebo stanice: vráti jej dlaždicu, aj keď lúč dopadne na zem až za ňou. */
  const BH = { hotel: 1.1, koliba: 0.6, ratrak: 0.55, delo: 0.4, parkovisko: 0.3, svetlo: 1.25 };
  window.pickObj3D = function (ev) {
    const r = cv.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const k = r.height / 2 / Math.tan(camera.fov * Math.PI / 360);
    let best = null, bd = 1;
    const test = (x, z, h, w, tile) => {
      _v.set(x, hW(x, z) + h / 2, z).project(camera);
      if (_v.z > 1 || _v.z < -1) return;
      const sx = (_v.x + 1) / 2 * r.width, sy = (1 - _v.y) / 2 * r.height;
      const px = k / Math.max(0.5, _p.set(x, hW(x, z) + h / 2, z).distanceTo(camera.position));
      const d = Math.max(Math.abs(sx - mx) / (w * px), Math.abs(sy - my) / (Math.max(h, w) * 0.6 * px));
      if (d < bd) { bd = d; best = tile; }
    };
    for (const b of S.buildings) test(b.x + 0.5, b.y + 0.5, BH[b.type] || 0.5, 0.45, { x: b.x, y: b.y });
    for (const l of S.lifts) { const h = STATION[l.type].h; test(l.x1 + 0.5, l.y1 + 0.5, h, 0.5, { x: l.x1, y: l.y1 }); test(l.x2 + 0.5, l.y2 + 0.5, h, 0.5, { x: l.x2, y: l.y2 }); }
    return best;
  };
  window.pickGuest3D = function (ev) {
    const r = cv.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    let best = null, bd = 22;
    for (const k of skiers) {
      if (!k._on) continue;
      _v.set(k._wx, k._wy + 0.12, k._wz).project(camera);
      if (_v.z > 1) continue;
      const d = Math.hypot((_v.x + 1) / 2 * r.width - mx, (1 - _v.y) / 2 * r.height - my);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  window.resize3D = function (w, h, dpr) {
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) renderer.setSize(pw, ph, false);
    camera.aspect = w / h;
  };
  function clampCam() {
    cam.dist = clamp(cam.dist, 1.6, 78); cam.pitch = clamp(cam.pitch, 0.16, 1.48);
    cam.tx = clamp(cam.tx, -3, W + 3); cam.tz = clamp(cam.tz, -3, H + 2);
  }
  window.cam3D = function (act) {
    if (act === 'in') cam.dist *= 0.65; else if (act === 'out') cam.dist *= 1.5;
    else if (act === 'left') cam.yaw -= Math.PI / 4; else if (act === 'right') cam.yaw += Math.PI / 4;
    else if (act === 'home') { Object.assign(cam, HOME); cam.yaw = Math.round(camNow.yaw / (2 * Math.PI)) * 2 * Math.PI; R3.follow = null; }
    clampCam();
  };
  window.focus3D = function (x, z, dist) { cam.tx = x; cam.tz = z; if (dist && cam.dist > dist) cam.dist = dist; clampCam(); };
  function panBy(dx, dy) {
    const k = 2 * cam.dist * Math.tan(camera.fov * Math.PI / 360) / (cv.clientHeight || 600);
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), f = dy * k / Math.max(0.35, Math.sin(cam.pitch));
    cam.tx += -cy * dx * k - sy * f; cam.tz += sy * dx * k - cy * f;
    R3.follow = null;
    clampCam();
  }

  /* myš: koliesko približuje, pravé tlačidlo otáča, ľavé pri nástroji Výber posúva; dotyk: dva prsty */
  const touches = new Map();
  let drag = null, pinch = null;
  cv.addEventListener('wheel', ev => {
    ev.preventDefault();
    const f = Math.exp(clamp(ev.deltaY, -240, 240) * 0.0014), h = groundHit(ev.clientX, ev.clientY), d0 = cam.dist;
    cam.dist = clamp(cam.dist * f, 1.6, 78);
    const q = 1 - cam.dist / d0;
    if (h && q > 0) { cam.tx += (h.x - cam.tx) * q; cam.tz += (h.z - cam.tz) * q; R3.follow = null; }
    clampCam();
  }, { passive: false });
  cv.addEventListener('pointerdown', ev => {
    if (ev.pointerType === 'touch') {
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (touches.size === 2) { painting = false; lastPaint = null; drag = null; pinch = null; }
    }
    if (touches.size > 1) return;
    const rot = ev.button === 2 || ev.button === 1, pan = ev.button === 0 && tool.kind === 'select';
    if (!rot && !pan) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, rot, btn: ev.button, moved: false };
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* nič */ }
  });
  cv.addEventListener('pointermove', ev => {
    if (ev.pointerType === 'touch' && touches.has(ev.pointerId)) {
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()], now = { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), an: Math.atan2(b.y - a.y, b.x - a.x) };
        if (pinch) {
          panBy(now.cx - pinch.cx, now.cy - pinch.cy);
          cam.dist *= pinch.d / Math.max(20, now.d);
          let da = now.an - pinch.an;
          if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
          cam.yaw -= da;
          clampCam();
        }
        pinch = now;
        return;
      }
    }
    if (!drag || drag.id !== ev.pointerId) return;
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
    if (!drag.moved && Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < 5) return;
    drag.moved = true; drag.x = ev.clientX; drag.y = ev.clientY;
    if (drag.rot) { cam.yaw -= dx * 0.006; cam.pitch += dy * 0.005; clampCam(); }
    else panBy(dx, dy);
  });
  const up = ev => {
    touches.delete(ev.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag || drag.id !== ev.pointerId) return;
    const d = drag;
    drag = null;
    if (d.moved || ev.type !== 'pointerup') return;
    if (d.btn === 2) cancelTool();
    else if (d.btn === 0) selectAt3D(ev);
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  window.addEventListener('keydown', ev => {
    if (ev.target.closest && ev.target.closest('input,textarea,select,button')) return;
    if (/^(Arrow|Key[WASDQERF])/.test(ev.code)) { keys[ev.code] = true; if (ev.code.startsWith('Arrow')) ev.preventDefault(); }
  });
  window.addEventListener('keyup', ev => { keys[ev.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  function updateCamera(dt) {
    if (!modalOpen) {
      const mv = dt * Math.max(4, cam.dist * 0.9), cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      let fx = 0, fz = 0;
      if (keys.KeyW || keys.ArrowUp) fz += 1;
      if (keys.KeyS || keys.ArrowDown) fz -= 1;
      if (keys.KeyD || keys.ArrowRight) fx += 1;
      if (keys.KeyA || keys.ArrowLeft) fx -= 1;
      if (fx || fz) { cam.tx += (cy * fx - sy * fz) * mv; cam.tz += (-sy * fx - cy * fz) * mv; R3.follow = null; }
      if (keys.KeyQ) cam.yaw -= dt * 1.4;
      if (keys.KeyE) cam.yaw += dt * 1.4;
      if (keys.KeyR) cam.dist *= Math.exp(-dt * 1.5);
      if (keys.KeyF) cam.dist *= Math.exp(dt * 1.5);
    }
    const f = R3.follow;
    if (f && f._on && skiers.includes(f)) { cam.tx = f._wx; cam.tz = f._wz; } else R3.follow = null;
    clampCam();
    const a = Math.min(1, dt * 9);
    for (const k of ['tx', 'tz', 'yaw', 'pitch', 'dist']) camNow[k] += (cam[k] - camNow[k]) * a;
    const ty = hW(camNow.tx, camNow.tz) + 0.2, cp = Math.cos(camNow.pitch);
    let x = camNow.tx + camNow.dist * Math.sin(camNow.yaw) * cp, y = ty + camNow.dist * Math.sin(camNow.pitch), z = camNow.tz + camNow.dist * Math.cos(camNow.yaw) * cp;
    y = Math.max(y, hW(x, z) + 0.35);
    camera.position.set(x, y, z);
    camera.near = Math.max(0.05, camNow.dist * 0.02); camera.far = 700;
    camera.updateProjectionMatrix();
    camera.lookAt(camNow.tx, ty, camNow.tz);
    camera.updateMatrixWorld();
  }

  /* ---------- Svetlo dňa a počasie ---------- */

  const SKY = { sun: [0.72, 0.84, 0.96], cloud: [0.78, 0.82, 0.88], snow: [0.84, 0.87, 0.92], blizzard: [0.86, 0.88, 0.92], fog: [0.87, 0.89, 0.92], rain: [0.5, 0.56, 0.64] };
  const TINT = { sun: [1, 1, 1], cloud: [0.9, 0.92, 0.96], snow: [0.91, 0.93, 0.97], blizzard: [0.88, 0.9, 0.95], fog: [0.93, 0.94, 0.97], rain: [0.72, 0.76, 0.84] };
  const FOGR = { sun: [0.9, 20, 2.2, 170], cloud: [0.8, 15, 2, 130], snow: [0.5, 6, 1.7, 60], blizzard: [0.2, 2, 1.5, 18], fog: [0.15, 2, 1.45, 14], rain: [0.5, 8, 1.8, 70] };
  let duskNow = 0;
  function updateLight() {
    const w = S.weather.type, sky = SKY[w].slice(), tint = TINT[w].slice();
    const mix = (a, b, t) => { for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * t; };
    const morn = clamp((545 - S.clock) / 65, 0, 1), dusk = clamp((S.clock - 915) / 115, 0, 1), set = Math.sin(Math.PI * Math.min(1, dusk * 1.5));
    mix(tint, [1, 0.9, 0.76], morn * 0.5); mix(sky, [0.98, 0.84, 0.68], morn * 0.5);
    mix(tint, [1, 0.76, 0.6], set * 0.38); mix(sky, [0.98, 0.66, 0.48], set * 0.5);
    const dk = dusk * dusk;
    mix(tint, [0.25, 0.31, 0.54], dk * 0.92); mix(sky, [0.06, 0.09, 0.22], dk * 0.94);
    /* dráha slnka: ráno zľava, na obed spoza hrebeňa, večer sprava; po zotmení svieti mesiac */
    const clear = w === 'sun' ? 1 : w === 'cloud' ? 0.4 : 0.12, dayT = clamp((S.clock - 450) / 570, 0, 1);
    const night = dusk > 0.7, ang = lerp(0.16, 0.84, dayT) * Math.PI, el = 0.34 + 0.4 * Math.sin(Math.PI * dayT);
    /* Svah je obrátený na sever: slnko ide ponad hrebeň, takže tiene padajú dolu k dedine. */
    if (night) SUN.set(-0.55, 0.7, -0.4).normalize();
    else SUN.set(-Math.cos(ang) * Math.cos(el), Math.sin(el), -(0.2 + 0.5 * Math.sin(ang)) * Math.cos(el)).normalize();
    R3.shadowK = night ? clear * 0.34 * clamp((dusk - 0.75) * 4, 0, 1) : clear * (1 - clamp(dusk * 1.6, 0, 1));
    const zen = w === 'sun' ? [0.5, 0.68, 0.98] : [0.9, 0.92, 0.95];
    skyU.hor.value.setRGB(sky[0], sky[1], sky[2]);
    skyU.top.value.setRGB(sky[0] * lerp(zen[0], 0.45, dk), sky[1] * lerp(zen[1], 0.5, dk), sky[2] * lerp(zen[2], 0.7, dk));
    skyU.sunDir.value.copy(SUN);
    skyU.sunK.value = night ? clear * clamp((dusk - 0.75) * 4, 0, 1) * 0.8 : clear * (1 - clamp(dusk * 1.3, 0, 1));
    if (night) skyU.sunCol.value.setRGB(0.8, 0.86, 1); else skyU.sunCol.value.setRGB(1, 0.95 - 0.25 * (morn + set), 0.82 - 0.4 * (morn + set));
    skyU.starK.value = dk * (w === 'sun' ? 1 : w === 'cloud' ? 0.4 : 0);
    scene.background.setRGB(sky[0], sky[1], sky[2]);
    scene.fog.color.setRGB(sky[0], sky[1], sky[2]);
    const F = FOGR[w], D = camNow.dist;
    scene.fog.near = D * F[0] + F[1]; scene.fog.far = D * F[2] + F[3];
    matGround.color.setRGB(tint[0], tint[1], tint[2]); matOuter.color.setRGB(tint[0], tint[1], tint[2]);
    snowU.uSun.value.copy(SUN); snowU.uSunK.value = 0.3 + 0.7 * R3.shadowK;
    const br = (tint[0] + tint[1] + tint[2]) / 3;
    hemi.color.setRGB(tint[0] * 0.96, tint[1] * 0.98, tint[2]); hemi.groundColor.setRGB(tint[0] * 0.62, tint[1] * 0.69, tint[2] * 0.82);
    hemi.intensity = 0.9; sun.intensity = 0.5 * br * (w === 'sun' ? 1 : 0.55);
    sun.color.setRGB(1, 1 - 0.18 * (morn + set), 1 - 0.36 * (morn + set));
    duskNow = clamp(dusk * 1.7 - 0.25, 0, 1);
    /* stožiare svietia, keď sa večer lyžuje alebo sa na večer čaká */
    R3.lightsOn = nightNow || (S.clock < LIFT_CLOSE && !S.today.closed && nightWanted());
    snowU.uWarmK.value = duskNow * 0.85;
    matLit.opacity = R3.lightsOn && R3.masts.length ? duskNow * 0.62 : 0;
    if (litMesh) litMesh.visible = matLit.opacity > 0.01;
    const lit = Math.max(duskNow, w === 'fog' || w === 'blizzard' || w === 'rain' ? 0.45 : 0);
    matWin.color.setRGB(lerp(0.29, 1, lit), lerp(0.4, 0.85, lit), lerp(0.53, 0.54, lit));
    matLamp.color.setRGB(lerp(0.6, 1, lit), lerp(0.6, 0.93, lit), lerp(0.55, 0.7, lit));
  }

  /* Tieňová mapa sleduje záber; posúva sa po krokoch, aby sa okraje tieňov pri pohybe kamery nechveli. */
  const SHR = [9, 13, 19, 27, 38];
  function updateShadow() {
    const on = R3.shadows && R3.shadowK > 0.03;
    if (shadowMesh) shadowMesh.visible = on;
    if (sun.castShadow !== on) sun.castShadow = on;
    if (!on) { sun.position.copy(SUN); sun.target.position.set(0, 0, 0); return; }
    matShadow.opacity = 0.42 * R3.shadowK;
    const R = SHR.find(v => v >= camNow.dist * 0.8) || 38, st = R / 16;
    const tx = Math.round((camNow.tx - Math.sin(camNow.yaw) * R * 0.2) / st) * st, tz = Math.round((camNow.tz - Math.cos(camNow.yaw) * R * 0.2) / st) * st, ty = hW(clamp(tx, 0, W), clamp(tz, 0, H));
    const sc = sun.shadow.camera;
    if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = 190; sc.updateProjectionMatrix(); }
    sun.target.position.set(tx, ty, tz);
    sun.position.set(tx + SUN.x * 95, ty + SUN.y * 95, tz + SUN.z * 95);
    sun.target.updateMatrixWorld();
  }
  function shadowsOff() {
    R3.shadows = false;
    bakeShade = true; staticDirty = true;
  }

  function updateParticles(dt) {
    /* sneženie a dážď v kvádri okolo miesta, kam sa kamera pozerá */
    const w = S.weather.type, cnt = w === 'blizzard' ? NSNOW : w === 'snow' ? 1300 : w === 'rain' ? 1500 : 0;
    snowPts.visible = cnt > 0;
    if (cnt) {
      const a = snowPts.geometry.attributes.position.array, size = clamp(camNow.dist * 1.5, 9, 70), hgt = size * 0.55;
      const fall = w === 'rain' ? 2.4 : w === 'blizzard' ? 0.5 : 0.22, wind = w === 'blizzard' ? 0.7 : 0.06, cy = hW(camNow.tx, camNow.tz);
      for (let i = 0; i < cnt; i++) {
        const v = 0.6 + snowSeed[i * 4 + 3] * 0.8;
        let u = (snowSeed[i * 4] + animT * wind * v * 0.2) % 1, y = (snowSeed[i * 4 + 1] - animT * fall * v * 0.25) % 1;
        if (y < 0) y += 1;
        a[i * 3] = camNow.tx + (u - 0.5) * size + Math.sin(animT * 0.8 + i) * 0.06;
        a[i * 3 + 1] = cy - hgt * 0.15 + y * hgt;
        a[i * 3 + 2] = camNow.tz + (snowSeed[i * 4 + 2] - 0.5) * size;
      }
      snowPts.geometry.attributes.position.needsUpdate = true;
      snowPts.geometry.setDrawRange(0, cnt);
      snowPts.material.size = size * (w === 'rain' ? 0.0028 : 0.0045);
      snowPts.material.color.set(w === 'rain' ? '#9db4d2' : '#ffffff');
      snowPts.material.opacity = w === 'rain' ? 0.6 : 0.9;
    }
    /* dym z komínov a snežné delá */
    const pa = puffPts.geometry.attributes.position.array, pc = puffPts.geometry.attributes.color.array;
    let n = 0;
    const dark = 0.25 + 0.45 * duskNow;
    for (let i = 0; i < R3.smoke.length && n < 880; i++) {
      const [x, y, z] = R3.smoke[i];
      for (let q = 0; q < 5; q++, n++) {
        const ph = (animT * 0.2 + q * 0.2 + i * 0.37) % 1, f = (1 - ph) * dark;
        pa[n * 3] = x + ph * 0.5 + 0.05 * Math.sin(animT * 1.3 + q * 2 + i); pa[n * 3 + 1] = y + ph * 0.9; pa[n * 3 + 2] = z + ph * 0.12;
        pc[n * 3] = f; pc[n * 3 + 1] = f; pc[n * 3 + 2] = f * 1.05;
      }
    }
    const cold = S.weather.temp <= -2 && (S.clock < 545 || S.clock > 950);
    if (cold) for (let i = 0; i < R3.spray.length && n < 880; i++) {
      const [x, y, z, ry] = R3.spray[i], sx = Math.sin(ry), cz = Math.cos(ry);
      for (let q = 0; q < 14 && n < 895; q++, n++) {
        const ph = (animT * 0.55 + q / 14 + i * 0.13) % 1, f = (1 - ph) * 0.5, sp = (hash2(q, i, 5) - 0.5) * ph * 0.7;
        pa[n * 3] = x + sx * ph * 1.9 + cz * sp; pa[n * 3 + 1] = y + ph * 1.2 - ph * ph * 1.5; pa[n * 3 + 2] = z + cz * ph * 1.9 - sx * sp;
        pc[n * 3] = f; pc[n * 3 + 1] = f; pc[n * 3 + 2] = f;
      }
    }
    puffPts.geometry.setDrawRange(0, n);
    puffPts.geometry.attributes.position.needsUpdate = true; puffPts.geometry.attributes.color.needsUpdate = true;
    /* žiara lámp a svetiel ratrakov */
    const ga = glowPts.geometry.attributes.position.array, gc = glowPts.geometry.attributes.color.array;
    n = 0;
    if (duskNow > 0.02) {
      if (R3.lightsOn) for (const [x, y, z] of R3.masts) { if (n >= 200) break; ga[n * 3] = x; ga[n * 3 + 1] = y; ga[n * 3 + 2] = z; gc[n * 3] = duskNow; gc[n * 3 + 1] = duskNow * 0.95; gc[n * 3 + 2] = duskNow * 0.8; n++; }
      for (const [x, y, z] of R3.lamps) { if (n >= 380) break; ga[n * 3] = x; ga[n * 3 + 1] = y; ga[n * 3 + 2] = z; gc[n * 3] = duskNow; gc[n * 3 + 1] = duskNow * 0.9; gc[n * 3 + 2] = duskNow * 0.7; n++; }
      for (const g of R3.groomers) { if (n >= 398 || !g.moving) continue; ga[n * 3] = g.g.position.x + Math.sin(g.g.rotation.y) * 0.3; ga[n * 3 + 1] = g.g.position.y + 0.2; ga[n * 3 + 2] = g.g.position.z + Math.cos(g.g.rotation.y) * 0.3; gc[n * 3] = duskNow; gc[n * 3 + 1] = duskNow; gc[n * 3 + 2] = duskNow * 0.8; n++; }
    }
    glowPts.geometry.setDrawRange(0, n);
    glowPts.geometry.attributes.position.needsUpdate = true; glowPts.geometry.attributes.color.needsUpdate = true;
  }

  /* ---------- Pohyblivé veci ---------- */

  function updateLifts() {
    const cnt = { vlek: 0, sedacka: 0, kabinka: 0 };
    for (const l of S.lifts) {
      const P = l._p3;
      if (!P) continue;
      const Tp = LIFT_TYPES[l.type], sp = l.type === 'vlek' ? 1.1 : 1.5, mesh = cabins[l.type];
      const ph = l.open && S.clock < liftCloseT() && (!nightNow || l._usable) ? ((S.clock - (l._stopped || 0)) * Tp.speed) % sp : 0;   // pri poruche lanovka stojí
      l._ph = ph;
      const px = -P.uz * SIDE, pz = P.ux * SIDE;
      for (let d = ph; d < P.len; d += sp) {
        if (cnt[l.type] >= 498) break;
        _m.compose(_p.set(P.ax + P.ux * d + px, P.yAt(d), P.az + P.uz * d + pz), _q.setFromEuler(_e.set(0, P.yaw, 0)), _s.set(1, 1, 1));
        mesh.setMatrixAt(cnt[l.type]++, _m);
        const e = P.len - d;
        _m.compose(_p.set(P.ax + P.ux * e - px, P.yAt(e), P.az + P.uz * e - pz), _q.setFromEuler(_e.set(0, P.yaw + Math.PI, 0)), _s.set(1, 1, 1));
        mesh.setMatrixAt(cnt[l.type]++, _m);
      }
      const sg = l._sign;
      if (sg) {                                                                   // tabuľa: ako dlho sa čaká
        const run = l.open && l._usable && S.clock < liftCloseT(), w = liftWait(l);
        const txt = l._broken > 0 ? 'porucha' : !run ? 'stojí' : l._queue.length ? Math.max(1, Math.round(w)) + ' min' : 'voľno';
        const col = l._broken > 0 ? '#d93a2b' : !run ? '#6b7686' : w < 4 ? '#2a9d5c' : w < 9 ? '#e39a12' : '#d93a2b';
        if (txt + col !== sg.userData.txt) {
          const c = sg.userData.ctx;
          sg.userData.txt = txt + col;
          c.fillStyle = '#152133'; c.fillRect(0, 0, 128, 56);
          c.fillStyle = col; c.fillRect(5, 5, 118, 46);
          c.fillStyle = '#fff'; c.font = '800 31px "Sofia Sans Condensed","Arial Narrow",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(txt, 64, 30);
          sg.material.map.needsUpdate = true;
        }
        const k = clamp(camNow.dist / 12, 1, 3);
        sg.scale.set(0.46 * k, 0.2 * k, 1);
      }
    }
    for (const k in cabins) { cabins[k].count = cnt[k]; cabins[k].instanceMatrix.needsUpdate = true; }
  }

  function updateSkiers() {
    let n = 0;
    for (const k of skiers) {
      k._on = false;
      if (k.st === 'eat' || k.st === 'gone' || n >= 1398) continue;
      let x = k.x, z = k.y, y, yaw = k._yaw || 0, tilt = 0, roll = 0, turn = 0;
      if (k.st === 'ride' && k.lift && k.lift._p3) {
        const L = k.lift, P = L._p3;
        if (L.type === 'kabinka') { k._wx = P.ax + P.ux * k.p * P.len; k._wz = P.az + P.uz * k.p * P.len; k._wy = P.yAt(k.p * P.len) - 0.4; continue; }
        let d = k.p * P.len, off = 0;
        if (L.type === 'sedacka') {
          const sp = 1.5, g = LIFT_TYPES.sedacka.group;
          d = clamp((L._ph || 0) + Math.round((d - (L._ph || 0)) / sp) * sp, 0, P.len);
          off = (Math.floor(k.ph * 100) % g - (g - 1) / 2) * 0.075;
        }
        x = P.ax + P.ux * d - P.uz * (SIDE + off); z = P.az + P.uz * d + P.ux * (SIDE + off);
        y = L.type === 'sedacka' ? P.yAt(d) - HANG.sedacka - 0.055 : hW(x, z);
        yaw = P.yaw;
      } else {
        y = hW(x, z);
        const dx = k.x - (k._lx == null ? k.x : k._lx), dz = k.y - (k._ly == null ? k.y : k._ly), m = Math.hypot(dx, dz);
        if (m > 1e-4 && m < 1) { const want = Math.atan2(dx, dz); let dy = want - yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; yaw += dy * 0.35; }
        else if (k.st === 'queue' && k.lift && k.lift._p3) {                    // v rade stojí v smere svojej uličky
          let dy = k.lift._p3.yaw + (k.qf < 0 ? Math.PI : 0) - yaw;
          while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
          yaw += dy * 0.2;
        }
        if (m < 1) k._d = (k._d || 0) + m;
        if (k.st === 'ski') {                                                    // oblúčiky: náklon, vytočenie a vybočenie do strany
          const ph = (k._d || 0) * 8 + k.ph * 40, sw = Math.sin(ph);
          tilt = 0.2; roll = sw * 0.34; turn = Math.cos(ph) * 0.42;
          x += Math.cos(yaw) * sw * 0.045; z -= Math.sin(yaw) * sw * 0.045;
          y = hW(x, z);
        } else if (k.st === 'walk') {                                            // kolísavá chôdza v lyžiarkach
          const ph = (k._d || 0) * 38;
          y += Math.abs(Math.sin(ph)) * 0.006; roll = Math.sin(ph) * 0.07;
        }
      }
      k._lx = k.x; k._ly = k.y; k._yaw = yaw;
      k._on = true; k._wx = x; k._wy = y; k._wz = z;
      if (k.st === 'ski') {
        const q = k._tk;
        if (q && q.f === R3.frame - 1) {
          const mv = Math.hypot(k.x - q.x, k.y - q.z);
          if (mv > 5) k._tk = null;
          else if (mv > 0.01) {
            /* aj pri zrýchlenom čase vykreslí celý oblúk, nie len spojnicu dvoch snímok */
            const st = Math.min(40, Math.ceil(mv / 0.09)), cy = Math.cos(yaw), sy = Math.sin(yaw);
            for (let j = 1; j <= st; j++) {
              const f = j / st, ph = lerp(q.d, k._d, f) * 8 + k.ph * 40, sw = Math.sin(ph) * 0.045, an = yaw + Math.cos(ph) * 0.42;
              const cx = lerp(q.x, k.x, f) + cy * sw, cz = lerp(q.z, k.y, f) - sy * sw, ox = Math.cos(an) * 0.026, oz = -Math.sin(an) * 0.026;
              if (q.px != null) { strip(trails, q.px + q.ox, q.pz + q.oz, cx + ox, cz + oz, 0.017); strip(trails, q.px - q.ox, q.pz - q.oz, cx - ox, cz - oz, 0.017); }
              q.px = cx; q.pz = cz; q.ox = ox; q.oz = oz;
            }
            /* pri hranení odletuje sneh von z oblúka */
            if (camNow.dist < 22 && Math.hypot(x - camNow.tx, z - camNow.tz) < camNow.dist) {
              const sd = Math.sign(roll), sp = Math.abs(roll) / 0.34, want = R3.dt * 70 * sp * sp + Math.random();      // tempo v skutočnom čase, nech je hra akokoľvek rýchla
              emitSpray(x - sy * 0.03, y, z - cy * 0.03, cy * sd * sp * 0.42, -sy * sd * sp * 0.42, Math.min(6, Math.floor(want)));
            }
            q.x = k.x; q.z = k.y; q.d = k._d;
          }
          q.f = R3.frame;
        } else k._tk = { x: k.x, z: k.y, d: k._d || 0, px: null, f: R3.frame };
      }
      const sc = 0.92 + 0.2 * ((k.ph * 7) % 1);
      _m.compose(_p.set(x, y, z), _q.setFromEuler(_e2.set(tilt, yaw + turn, roll)), _s.set(sc, sc, sc));
      skBody.setMatrixAt(n, _m); skGear.setMatrixAt(n, _m);
      skBody.setColorAt(n, _c.set(JACKETS[k.ci]));
      n++;
    }
    skBody.count = skGear.count = n;
    skBody.instanceMatrix.needsUpdate = true; skGear.instanceMatrix.needsUpdate = true;
    if (n) skBody.instanceColor.needsUpdate = true;
    /* značka nad vybraným hosťom */
    const g = sel && sel.k === 'g' ? sel.o : null;
    marker.visible = !!(g && (g._on || (g.st === 'ride' && g.lift && g.lift.type === 'kabinka')));
    if (marker.visible) { marker.position.set(g._wx, g._wy + 0.42 + 0.04 * Math.sin(animT * 5), g._wz); marker.rotation.y = animT * 2; }
  }

  function updateGroomers() {
    const tour = R3.tour, work = S.clock > liftCloseT() + 12 && tour.length > 1;
    for (const g of R3.groomers) {
      g.moving = work;
      if (!work) { g.lx = null; g.g.position.set(g.hx, hW(g.hx, g.hz) + 0.01, g.hz); g.g.rotation.set(0, 0, 0); continue; }
      const t = (S.clock - liftCloseT() - 12) * 0.9 + g.i * tour.length / R3.groomers.length, k = Math.floor(t) % (tour.length - 1), f = t - Math.floor(t);
      const a = tour[k], b = tour[k + 1], ax = a % W + 0.5, az = (a - a % W) / W + 0.5, bx = b % W + 0.5, bz = (b - b % W) / W + 0.5;
      const x = lerp(ax, bx, f), z = lerp(az, bz, f), y = hW(x, z);
      const yaw = Math.atan2(bx - ax, bz - az), pitch = Math.atan2(hW(ax, az) - hW(bx, bz), Math.hypot(bx - ax, bz - az) || 1);
      if (g.lx != null && Math.hypot(x - g.lx, z - g.lz) < 6) strip(wipes, g.lx, g.lz, x + Math.sin(yaw) * 0.1, z + Math.cos(yaw) * 0.1, 0.46, 1);
      g.lx = x; g.lz = z;
      g.g.position.set(x, y + 0.01, z);
      g.g.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    /* svetlomety najbližších ratrakov osvetlia sneh pred nimi */
    const near = R3.groomers.filter(g => g.moving).sort((a, b) => Math.hypot(a.g.position.x - camNow.tx, a.g.position.z - camNow.tz) - Math.hypot(b.g.position.x - camNow.tx, b.g.position.z - camNow.tz));
    snowU.uHeadK.value = near.length ? duskNow * 0.62 : 0;
    snowU.uHead.value.forEach((h, i) => {
      const g = near[i] && near[i].g;
      if (g) h.set(g.position.x + Math.sin(g.rotation.y) * 0.14, g.position.z + Math.cos(g.rotation.y) * 0.14, Math.sin(g.rotation.y), Math.cos(g.rotation.y)); else h.set(-99, -99, 0, 1);
    });
  }

  function updateOverlay() {
    const key = [tool.kind, tool.type, hover && hover.x, hover && hover.y, liftStart && liftStart.x, liftStart && liftStart.y, sel && sel.k, sel && (sel.k === 'g' ? 0 : sel.o.id || sel.o.x), sel && sel.k !== 'g' && sel.o.y, inst.ver, modalOpen, mapLayer, mapLayer ? Math.floor(animT * 2) : 0].join('|');
    if (key !== R3.overKey) {
      R3.overKey = key;
      R3.label = null;
      octx.clearRect(0, 0, ocv.width, ocv.height);
      if (mapLayer) drawHeat(octx, OS, mapLayer);
      drawOverlay(octx, OS, (text, x, y, ok) => { R3.label = { text, ok }; }, false);
      overTex.needsUpdate = true;
      /* priesvitný model stavby pod kurzorom */
      ghost.visible = !!(hover && !modalOpen && tool.kind === 'build');
      if (ghost.visible) {
        const x = hover.x + 0.5, z = hover.y + 0.5;
        ghost.geometry = buildingModel(tool.type).body;
        ghost.position.set(x, FLAT[tool.type] ? hW(x, z) : seatY(x, z), z);
      }
      const el = document.getElementById('maplabel');
      el.hidden = !R3.label;
      if (R3.label) { el.textContent = R3.label.text; el.classList.toggle('bad', !R3.label.ok); }
    }
    if (R3.label && hover) {
      const el = document.getElementById('maplabel'), x = hover.x + 0.5, z = hover.y + 0.5;
      _v.set(x, hW(x, z) + 0.9, z).project(camera);
      el.style.left = ((_v.x + 1) / 2 * cv.clientWidth) + 'px'; el.style.top = ((1 - _v.y) / 2 * cv.clientHeight) + 'px';
    }
  }

  window.draw3D = function (dtR) {
    if (!R3.ready) return;
    animT += dtR;
    updateCamera(dtR);
    updateLight();
    if (R3.needCast) {
      R3.needCast = false;
      for (const g of [gStatic, gLifts, gGroom]) g.traverse(o => { if (o.isMesh && o.material === matV) { o.castShadow = true; o.receiveShadow = true; } });
    }
    updateShadow();
    skyDome.position.copy(camera.position);
    /* slabý stroj: keď obraz dlhodobo trhá, tiene sa vypnú */
    const now = performance.now(), fd = (now - R3.lastNow) / 1000;
    R3.lastNow = now;
    if (R3.shadows && fd > 0 && fd < 0.15 && !document.hidden && document.hasFocus()) {
      R3.ft = R3.ft * 0.97 + fd * 0.03;
      if (++R3.fn > 400 && R3.ft > 0.055) shadowsOff();
    }
    updateLifts();
    R3.frame = (R3.frame || 0) + 1; R3.dt = Math.min(0.1, dtR);
    newDayTracks();
    updateSkiers();
    updateGroomers();
    flushTracks();
    updateSpray(dtR);
    if (R3.slots.length && RS) cars.count = Math.min(R3.slots.length, 600, Math.round(R3.slots.length * clamp(skiers.length / Math.max(1, RS.parking), 0, 1)));
    else cars.count = 0;
    updateParticles(dtR);
    updateOverlay();
    renderer.render(scene, camera);
  };
  R3.camera = camera; R3.renderer = renderer; R3.scene = scene; R3.sun = sun;
})();
