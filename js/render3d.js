'use strict';
/* Biela dolina: 3D scéna (three.js).
   Zem nesie textúru z plochého kreslenia (terén, zjazdovky, cesta, tiene),
   všetko ostatné sú modely poskladané z kociek, valcov a ihlanov.
   Súradnice: x a z sú dlaždice mapy, y je výška. */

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

if (MODE3D) (() => {
  const T = THREE;
  const _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(), _v = new T.Vector3(), _m = new T.Matrix4(), _c = new T.Color();
  const UP = new T.Vector3(0, 1, 0), _e2 = new T.Euler(0, 0, 0, 'YXZ');
  const mat = (x, y, z, sx, sy, sz, rx, ry, rz) => new T.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0, 'XYZ')), _s.set(sx, sy, sz));

  /* Hmla závisí aj od výšky, aby vedela ležať v údolí. Jej sila (0 až 1) je zabalená vo `fogFar` ako stovky tisícov,
     lebo tú hodnotu dostáva každý materiál; ďalšiu premennú by bolo treba pridať do všetkých. */
  T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float fogDepth; varying float vFogY;\n#endif';
  T.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n fogDepth = -mvPosition.z; vFogY = dot(viewMatrix[1].xyz, mvPosition.xyz - viewMatrix[3].xyz);\n#endif';
  T.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float fogDepth; varying float vFogY; uniform float fogNear; uniform float fogFar;\n#endif';
  T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float vk = floor(fogFar / 1000.0) / 100.0, ff = mod(fogFar, 1000.0);
    float fogFactor = smoothstep(fogNear, ff, fogDepth);
    fogFactor = max(fogFactor, vk * (1.0 - smoothstep(0.3, 3.0, vFogY)) * smoothstep(3.0, 26.0, fogDepth));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif`;
  const fogPack = (far, valley) => Math.min(999, far) + 1000 * Math.round(clamp(valley, 0, 1) * 100);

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
    prism: prismGeo(),
    cylF: new T.CylinderGeometry(1, 1, 1, 14).toNonIndexed(),
    tap: new T.CylinderGeometry(0.62, 1, 1, 12).toNonIndexed(),      // stĺp zúžený nahor
    sphF: new T.SphereGeometry(1, 16, 11).toNonIndexed(),
    rbox: roundBox(5, 4),                                            // kapotáže, kabínky, autá
    cap: capsule(9),                                                 // končatiny
    sbox: snowSlab(), scap: snowRoof()
  };
  /* kváder s mäkko zaoblenými hranami (superelipsoid); väčšie k = ostrejšie hrany */
  function roundBox(k, n) {
    const g = new T.BoxGeometry(1, 1, 1, n, n, n), p = g.attributes.position, q = g.attributes.normal, pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let i = 0; i < p.count; i++) {
      const x = pw(p.getX(i) * 2, 0.7), y = pw(p.getY(i) * 2, 0.7), z = pw(p.getZ(i) * 2, 0.7), r = Math.pow(Math.pow(Math.abs(x), k) + Math.pow(Math.abs(y), k) + Math.pow(Math.abs(z), k), -1 / k) / 2;
      p.setXYZ(i, x * r, y * r, z * r);
      _v.set(pw(x * r * 2, k - 1), pw(y * r * 2, k - 1), pw(z * r * 2, k - 1)).normalize(); q.setXYZ(i, _v.x, _v.y, _v.z);
    }
    return g.toNonIndexed();
  }
  /* valec s oblými koncami, výška 1, polomer 1 v strede */
  function capsule(n) {
    const pts = [[0, -0.62], [0.55, -0.58], [0.92, -0.46], [1, -0.3], [1, 0.3], [0.92, 0.46], [0.55, 0.58], [0, 0.62]].map(q => new T.Vector2(q[0], q[1]));
    const g = new T.LatheGeometry(pts, n); g.computeVertexNormals();
    return g.toNonIndexed();
  }
  /* plocha z mriežky u, v (-1 až 1) s hladkými normálami */
  function sheet(nu, nv, f) {
    const P = [], Q = [], at = (i, j) => { const u = i / nu * 2 - 1, v = j / nv * 2 - 1, e = 0.004, p = f(u, v), a = f(Math.min(1, u + e), v), b = f(Math.max(-1, u - e), v), c = f(u, Math.min(1, v + e)), d = f(u, Math.max(-1, v - e));
      const n = new T.Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2]).cross(new T.Vector3(a[0] - b[0], a[1] - b[1], a[2] - b[2])).normalize(); if (!(n.lengthSq() > 0.5)) n.set(0, 1, 0); return [p, n]; };
    const g = Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => at(i, j)));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (const [a, b] of [[i, j], [i, j + 1], [i + 1, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) { const q = g[b][a]; P.push(...q[0]); Q.push(q[1].x, q[1].y, q[1].z); }
    const o = new T.BufferGeometry();
    o.setAttribute('position', new T.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(Q, 3));
    return o;
  }
  /* vankúš snehu na rovnej ploche a na sedlovej streche */
  function snowSlab() {
    const c = v => Math.sign(v) * Math.pow(Math.abs(v), 0.55), h = v => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 7)), 0.5);
    return sheet(8, 8, (u, v) => { const x = c(u), z = c(v); return [x / 2, h(x) * h(z) * 1.15 - 0.5, z / 2]; });
  }
  function snowRoof() {
    const c = v => Math.sign(v) * Math.pow(Math.abs(v), 0.62), wav = (z, k) => 0.5 + 0.5 * Math.sin(z * 9 + k) * Math.sin(z * 4.3 + k * 2);
    return sheet(14, 10, (u, v) => {
      const x = c(u), z = c(v), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 9)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(z), 12)), 0.5);
      return [x / 2 * (1 - 0.06 * wav(z, x > 0 ? 1 : 4) * Math.abs(x)), 1.03 - Math.sqrt(x * x + 0.012) + 0.2 * e, z / 2];
    });
  }

  /* Druh povrchu: z farby sa pozná sneh, drevo, kameň a sklo, strechu a omietku označí volajúci (kd). Kresbu povrchu robí kitShade. */
  const KIND = {}, K_SNOW = 1, K_WOOD = 2, K_STONE = 3, K_ROOF = 4, K_WALL = 5, K_GLASS = 6;
  for (const c of ['#8a5a3a', '#6b4329', '#7a5332', '#5a3a2a', '#8a5a33', '#7a5a42', '#5a4030', '#a87443', '#c98b4b', '#7d5238', '#3a241a', '#6e4a35', '#8c5f3c']) KIND[c] = K_WOOD;
  KIND['#8e8478'] = K_STONE;
  for (const c of ['#243b55', '#9fd0ea', '#d8eef4', '#2f3a48']) KIND[c] = K_GLASS;
  const LITE = window.innerWidth < 760;                                           // telefón: menej plôch na modeloch
  function Mdl() { this.p = []; this.n = []; this.c = []; this.k = []; this.kd = 0; this.id = 0; }
  Mdl.prototype.add = function (g, color, m) {
    if (R3.su && color === SNOW) return this;          // letné modely nemajú sneh na strechách
    const snow = color === SNOW;
    if (snow && g === G.box) { const e = m.elements, q = (a) => Math.hypot(e[a], e[a + 1], e[a + 2]); if (q(0) * q(8) > 0.004) g = G.sbox; }
    const pa = g.attributes.position, na = g.attributes.normal, col = new T.Color(color), nm = new T.Matrix3().getNormalMatrix(m), kd = snow ? K_SNOW : this.kd || KIND[color] || 0, rnd = hash2(++this.id, 7, 3);
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(m); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); this.n.push(_v.x, _v.y, _v.z);
      this.c.push(col.r, col.g, col.b); this.k.push(kd, rnd);
    }
    return this;
  };
  /* (x, y, z) je stred kvádra */
  Mdl.prototype.box = function (color, w, h, d, x, y, z, ry, rx, rz) { return this.add(G.box, color, mat(x, y, z, w, h, d, rx, ry, rz)); };
  /* y je spodok */
  Mdl.prototype.cone = function (color, r, h, x, y, z) { return this.add(G.cone, color, mat(x, y + h / 2, z, r, h, r)); };
  Mdl.prototype.pyr = function (color, r, h, x, y, z) { return this.add(G.pyr, color, mat(x, y + h / 2, z, r, h, r, 0, Math.PI / 4)); };
  Mdl.prototype.rbox = function (color, w, h, d, x, y, z, ry, rx, rz) { return this.add(G.rbox, color, mat(x, y, z, w, h, d, rx, ry, rz)); };
  Mdl.prototype.as = function (kd, f) { const q = this.kd; this.kd = kd; f(this); this.kd = q; return this; };
  Mdl.prototype.cyl = function (color, r, h, x, y, z, rx, rz) { return this.add(r > 0.02 && !LITE ? G.cylF : G.cyl, color, mat(x, y, z, r, h, r, rx, 0, rz)); };
  Mdl.prototype.sph = function (color, r, x, y, z, sy) { return this.add(r > 0.018 && !LITE ? G.sphF : G.sph, color, mat(x, y, z, r, r * (sy || 1), r)); };
  /* Sedlová strecha: štít z dosiek alebo omietky (gab), na ňom dve strešné roviny s presahom; zo snehu je to vankúš na streche. */
  Mdl.prototype.prism = function (color, w, h, d, x, y, z, ry) {
    if (color === SNOW) return this.add(G.scap, SNOW, mat(x, y + 0.016, z, w * 1.05, h, d, 0, ry));
    const M = mat(x, y, z, 1, 1, 1, 0, ry).clone(), gab = this.gab || '#8c5f3c', L = Math.hypot(w / 2, h) + 0.016, a = Math.atan2(h, w / 2), t = Math.min(0.028, h * 0.14);
    this.as(KIND[gab] || K_WALL, () => this.add(G.prism, gab, M.clone().multiply(mat(0, -0.002, 0, w - 0.02, h - 0.012, d - 0.09))));
    this.as(K_ROOF, () => { for (const sx of [-1, 1]) this.add(G.box, color, M.clone().multiply(mat(sx * (w / 4 + Math.sin(a) * t * 0.5), h / 2 + Math.cos(a) * t * 0.5, 0, L, t, d, 0, 0, -sx * a))); });
    this.add(G.box, '#6b4329', M.clone().multiply(mat(0, h + t * 0.7, 0, 0.03, 0.016, d + 0.004)));                        // hrebenáč
    return this;
  };
  Mdl.prototype.tap = function (color, r, x, y0, y1, z) { return this.add(G.tap, color, mat(x, (y0 + y1) / 2, z, r, y1 - y0, r)); };
  Mdl.prototype.tube = function (color, r, ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1e-6;
    _q.setFromUnitVectors(UP, _v.set(dx / len, dy / len, dz / len));
    return this.add(r > 0.02 && !LITE ? G.cylF : G.cyl, color, new T.Matrix4().compose(_p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s.set(r, len, r)));
  };
  Mdl.prototype.geo = function () {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aK', new T.Float32BufferAttribute(this.k, 2));
    return g;
  };

  const SNOW = '#f5f8fc', GLASS = '#4b6587';
  /* Táto verzia three.js drží jeden program na materiál, preto majú hromadné modely vlastné materiály. */
  const matV = new T.MeshLambertMaterial({ vertexColors: true });
  const matPark = new T.MeshLambertMaterial({ vertexColors: true });            // skoky pod stožiarmi, večer sa rozsvietia so svahom
  const matI = new T.MeshLambertMaterial({ vertexColors: true }), matIC = new T.MeshLambertMaterial({ vertexColors: true });
  const matGhost = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false });
  const matTree = new T.MeshLambertMaterial({ vertexColors: true }), matRock = new T.MeshLambertMaterial({ color: '#ffffff' });
  const matWin = new T.MeshBasicMaterial({ color: GLASS }), winU = { uWl: { value: 0 } };
  const matLamp = new T.MeshBasicMaterial({ color: '#fff3c4' });

  /* Dom so sedlovou strechou, štítom k juhu (+z). m sú steny, wm okná. */
  function house(m, wm, w, h, d, wall, roof, x, z) {
    x = x || 0; z = z || 0;
    const rh = w * 0.42, wood = KIND[wall] === K_WOOD, gab = m.gab;
    m.box('#8e8478', w + 0.035, 0.54, d + 0.035, x, -0.225, z);                // základ do svahu a kamenný sokel
    m.as(wood ? K_WOOD : K_WALL, () => m.box(wall, w, h, d, x, h / 2, z));
    if (wood) { m.gab = wall; for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box('#5a3a2a', 0.035, h, 0.035, x + sx * w / 2, h / 2, z + sz * d / 2); }      // nárožné trámy
    m.prism(roof, w + 0.1, rh, d + 0.12, x, h, z);
    m.gab = gab;
    m.prism(SNOW, (w + 0.1) * 0.94, rh * 0.94, d + 0.08, x, h + rh * 0.08, z);
    if (wm) {
      wm.box(0, w * 0.2, h * 0.4, 0.012, x - w * 0.26, h * 0.56, z + d / 2 + 0.004);
      wm.box(0, w * 0.2, h * 0.4, 0.012, x + w * 0.26, h * 0.56, z + d / 2 + 0.004);
      wm.box(0, 0.012, h * 0.4, d * 0.22, x + w / 2 + 0.004, h * 0.56, z);
      wm.box(0, 0.012, h * 0.4, d * 0.22, x - w / 2 - 0.004, h * 0.56, z);
      const fc = wall === '#8a5a3a' ? '#e2c9a0' : '#ffffff';
      for (const sx of [-1, 1]) { frame(m, w * 0.2, h * 0.4, x + sx * w * 0.26, h * 0.56, z + d / 2 + 0.008, fc, 0); frame(m, d * 0.22, h * 0.4, x + sx * (w / 2 + 0.008), h * 0.56, z, fc, sx); }
      /* okenice */
      const sc = m.shut || (wood ? '#4f7a4a' : roof);
      for (const sx of [-1, 1]) for (const q of [-1, 1]) m.box(sc, w * 0.055, h * 0.42, 0.014, x + sx * w * 0.26 + q * w * 0.136, h * 0.56, z + d / 2 + 0.007);
    }
    /* odkvap leží na okraji strechy, cencúle visia z neho */
    for (const sx of [-1, 1]) { icicles(m, x + sx * (w / 2 + 0.046), h + 0.004, z, d + 0.04, Math.round(w * 100) + sx); }
    return rh;
  }
  /* cencúle pod odkvapom pozdĺž z */
  function icicles(m, x, y, z, d, k) {
    if (R3.su) return;
    const n = Math.max(3, Math.round(d / 0.075));
    for (let q = 0; q < n; q++) {
      const h = (0.025 + 0.05 * hash2(q, k, 17)), zz = z - d / 2 + (q + 0.5) * d / n + (hash2(q, k, 19) - 0.5) * 0.03;
      if (hash2(q, k, 23) > 0.2) m.add(G.cone5, '#cfe6f8', mat(x, y - h / 2, zz, 0.008, h, 0.008, Math.PI));
    }
  }
  /* rám s krížom okolo okna na stene kolmej na z (side = 0) alebo na x (side = ±1) */
  function frame(m, w, h, x, y, z, col, side) {
    const t = 0.013, b = (ww, hh, dx, dy) => (side ? m.box(col, 0.016, hh, ww, x, y + dy, z + dx) : m.box(col, ww, hh, 0.016, x + dx, y + dy, z));
    b(w + t, t, 0, h / 2); b(w + t * 2.4, t * 1.3, 0, -h / 2); b(t, h, -w / 2, 0); b(t, h, w / 2, 0); b(t * 0.6, h, 0, 0);
    if (side) m.box(SNOW, 0.026, 0.011, w + t * 2, x, y - h / 2 + 0.012, z); else m.box(SNOW, w + t * 2, 0.011, 0.028, x, y - h / 2 + 0.012, z + 0.006 * Math.sign(z || 1));
  }
  function chimney(m, x, y, z, out) {
    m.box('#5c4b45', 0.08, 0.2, 0.08, x, y + 0.1, z);
    m.box(SNOW, 0.1, 0.03, 0.1, x, y + 0.21, z);
    out.push([x, y + 0.26, z]);
  }

  const models = {};
  /* Horský bicykel pozerá k +z, (x, y, z) je zem medzi kolesami. */
  const TOR = new T.TorusGeometry(1, 0.13, 5, 14).toNonIndexed();
  function bike(m, col, x, y, z) {
    const t = (c, r, ay, az, by, bz) => m.tube(c, r, x, y + ay, z + az, x, y + by, z + bz);
    for (const sz of [-1, 1]) { m.add(TOR, '#1a1e26', mat(x, y + 0.045, z + sz * 0.077, 0.04, 0.04, 0.04, 0, Math.PI / 2, 0)); m.cyl('#8a93a0', 0.008, 0.02, x, y + 0.045, z + sz * 0.077, 0, Math.PI / 2); }
    t(col, 0.0065, 0.05, -0.01, 0.105, 0.05); t(col, 0.006, 0.105, 0.045, 0.1, -0.028); t(col, 0.0055, 0.05, -0.01, 0.118, -0.036); t(col, 0.0045, 0.045, -0.077, 0.052, -0.01); t(col, 0.0045, 0.045, -0.077, 0.1, -0.03);
    t('#39424f', 0.006, 0.045, 0.077, 0.128, 0.048);
    m.box('#1a1e26', 0.02, 0.008, 0.045, x, y + 0.122, z - 0.038); m.box('#1a1e26', 0.112, 0.008, 0.008, x, y + 0.133, z + 0.046);
    m.box('#39424f', 0.06, 0.006, 0.014, x, y + 0.045, z - 0.008);
  }
  /* Model budovy: { body, win, smoke: [[x, y, z]], spray } v miestnych súradniciach, stred dlaždice na zemi. */
  /* hrudy snehu z lavíny na jednom diele */
  function debrisModel(k) {
    const m = new Mdl();
    for (let q = 0; q < 16; q++) {
      const r = 0.05 + 0.1 * hash2(q, k, 31), x = hash2(q, k, 32) - 0.5, z = hash2(q, k, 33) - 0.5;
      if (q % 2) m.sph(q % 3 ? '#e9f0f8' : '#d5e0ec', r, x, r * 0.35, z, 0.75); else m.box('#f3f7fc', r * 1.6, r * 1.2, r * 1.4, x, r * 0.4, z, r * 40, r * 9, r * 5);
    }
    return { body: m.geo() };
  }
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
        m.box(SNOW, 0.5, 0.01, 0.05, 0, 0.306, 0.262, 0, 0.4);
        m.cyl('#8a8f98', 0.012, 0.16, -0.26, 0.08, 0.32); m.cyl('#d93a2b', 0.08, 0.012, -0.26, 0.165, 0.32);   // stolík
        break;
      }
      case 'koliba': {
        const rh = house(m, wm, 0.78, 0.34, 0.56, '#8a5a3a', '#4b3024', 0, -0.06);
        for (let q = 1; q < 4; q++) m.box('#6b4329', 0.785, 0.012, 0.565, 0, q * 0.085, -0.06);    // zrubové trámy
        m.box('#3a241a', 0.14, 0.24, 0.012, 0, 0.12, 0.226);
        m.box('#6b4329', 0.5, 0.02, 0.16, 0, 0.02, 0.33);                      // terasa
        for (const sx of [-0.17, 0.17]) { m.box('#8a5a3a', 0.12, 0.01, 0.045, sx, 0.085, 0.33); m.box('#5a3a2a', 0.02, 0.06, 0.03, sx, 0.05, 0.33); m.box('#8a5a3a', 0.12, 0.008, 0.02, sx, 0.05, 0.372); }   // stoly s lavicami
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
        m.as(K_WALL, () => { m.box('#f1e9da', w, h, d, 0, h / 2, 0); m.box('#cdbfa6', w + 0.012, 0.018, d + 0.012, 0, 0.33, 0); });
        m.gab = '#f1e9da';
        m.prism('#a3362e', w + 0.12, 0.28, d + 0.12, 0, h, 0);
        m.prism(SNOW, (w + 0.12) * 0.94, 0.26, d + 0.09, 0, h + 0.024, 0);
        for (let r = 0; r < 3; r++) {
          for (let q = 0; q < 3; q++) {
            if (!(r === 0 && q === 1)) wm.box(0, 0.13, 0.14, 0.012, -0.24 + q * 0.24, 0.2 + r * 0.27, d / 2 + 0.004);
            wm.box(0, 0.13, 0.14, 0.012, -0.24 + q * 0.24, 0.2 + r * 0.27, -d / 2 - 0.004);
          }
          for (let q = 0; q < 2; q++) { wm.box(0, 0.012, 0.14, 0.13, w / 2 + 0.004, 0.2 + r * 0.27, -0.14 + q * 0.28); wm.box(0, 0.012, 0.14, 0.13, -w / 2 - 0.004, 0.2 + r * 0.27, -0.14 + q * 0.28); }
          for (let q = 0; q < 3; q++) if (!(r === 0 && q === 1)) frame(m, 0.13, 0.14, -0.24 + q * 0.24, 0.2 + r * 0.27, d / 2 + 0.008, '#ffffff', 0);
          for (let q = 0; q < 2; q++) for (const sx of [-1, 1]) frame(m, 0.13, 0.14, sx * (w / 2 + 0.008), 0.2 + r * 0.27, -0.14 + q * 0.28, '#ffffff', sx);
          if (r) m.box(SNOW, w, 0.014, 0.03, 0, 0.171 + r * 0.27, d / 2 + 0.07);                       // sneh na zábradlí
          if (r) { m.box('#7a5a42', w, 0.02, 0.07, 0, 0.11 + r * 0.27, d / 2 + 0.035); m.box('#7a5a42', w, 0.05, 0.012, 0, 0.14 + r * 0.27, d / 2 + 0.07); }
        }
        m.box('#5a3a2a', 0.16, 0.22, 0.012, 0, 0.11, d / 2 + 0.004);
        m.box('#a3362e', 0.3, 0.02, 0.14, 0, 0.26, d / 2 + 0.07);              // strieška nad vchodom
        m.box(SNOW, 0.29, 0.02, 0.13, 0, 0.278, d / 2 + 0.07);
        for (const sx of [-1, 1]) { icicles(m, sx * (w / 2 + 0.05), h + 0.002, 0, d, 50 + sx); m.cyl('#5a4030', 0.02, 0.05, sx * 0.13, 0.025, d / 2 + 0.05); m.cone('#2a5a43', 0.035, 0.12, sx * 0.13, 0.05, d / 2 + 0.05); }   // stromčeky pri vchode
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
      case 'zabrana':                                                            // tri rady snehových mostov, +z je dolu svahom
        for (const z of [-0.36, 0.02, 0.4]) {
          for (let k = 0; k < 5; k++) {
            const x = -0.44 + k * 0.22;
            m.tube('#4d5663', 0.012, x, -0.06, z + 0.17, x, 0.2, z - 0.01); m.tube('#6e4a35', 0.017, x, -0.08, z - 0.09, x, 0.25, z + 0.02);
          }
          for (let k = 0; k < 6; k++) m.box('#7d5238', 1, 0.026, 0.02, 0, 0.015 + k * 0.042, z - 0.075 + k * 0.014, 0, 0.3);
          m.box(SNOW, 0.96, 0.16, 0.2, 0, 0.02, z - 0.17, 0, 0.55); m.box('#e4ecf5', 0.9, 0.08, 0.16, 0.02, 0.1, z - 0.13, 0, 0.5);
        }
        break;
      case 'snowpark':                                                           // len náhľad pod kurzorom, skutočný park kopíruje svah
        for (let k = 0; k < 6; k++) m.box(k === 5 ? '#2f78e6' : '#fbfdff', 0.32, 0.03 + k * k * 0.006, 0.07, 0, 0.015 + k * k * 0.003, -0.32 + k * 0.07);
        m.box('#f0702c', 0.1, 0.04, 0.34, 0, 0.04, 0.3);
        for (const s of [-1, 1]) { m.tube('#e8edf4', 0.008, 0.3 * s, 0, -0.35, 0.3 * s, 0.45, -0.35); m.box('#8a5cf0', 0.1, 0.24, 0.006, 0.36 * s, 0.31, -0.35); }
        break;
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
      case 'bikepark': {
        house(m, null, 0.46, 0.26, 0.36, '#f3efe6', '#2b3a4a', -0.16, -0.2);
        wm.box(0, 0.26, 0.12, 0.012, -0.16, 0.14, -0.016);                     // výdajné okno požičovne
        m.box('#ff7a1a', 0.42, 0.05, 0.02, -0.16, 0.24, -0.012);
        m.box('#59636f', 0.4, 0.014, 0.014, -0.18, 0.1, 0.12);                 // stojan s bicyklami
        ['#d93a2b', '#2b7de0', '#ffc41a', '#2f8f5b'].forEach((col, q) => bike(m, col, -0.34 + q * 0.11, 0, 0.18));
        for (let q = 0; q < 7; q++) { const f = q / 6; m.box('#a87443', 0.2, 0.014, 0.075, 0.3, 0.015 + 0.24 * f * f, 0.32 - f * 0.42, 0, 0.9 * f); }      // skokanský mostík
        for (const sx of [0.21, 0.39]) { m.box('#7a5332', 0.02, 0.25, 0.02, sx, 0.12, -0.1); m.box('#7a5332', 0.02, 0.1, 0.02, sx, 0.05, 0.08); }
        m.cyl('#2a3442', 0.01, 0.62, 0.41, 0.31, -0.36); m.box('#ff7a1a', 0.012, 0.3, 0.1, 0.41, 0.46, -0.305);
        break;
      }
      case 'vyhliadka': {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.tube('#7a5332', 0.022, sx * 0.3, -0.25, sz * 0.3, sx * 0.21, 1.2, sz * 0.21);
        for (const [y, r] of [[0.34, 0.285], [0.66, 0.262]]) { m.box('#8a5a33', r * 2, 0.02, r * 2, 0, y, 0); for (const q of [-1, 1]) { m.box('#a87443', r * 2, 0.012, 0.012, 0, y + 0.1, q * r); m.box('#a87443', 0.012, 0.012, r * 2, q * r, y + 0.1, 0); } }
        for (const [y0, y1, d] of [[-0.05, 0.34, 1], [0.34, 0.66, -1], [0.66, 0.96, 1]]) for (const q of [0, 1]) m.tube('#c98b4b', 0.011, (y0 < 0 ? -0.36 : -0.2) * d, y0 < 0 ? -0.2 : y0, 0.12 + q * 0.09, 0.2 * d, y1, 0.12 + q * 0.09);      // schody
        for (const [y0, y1, d] of [[-0.05, 0.34, 1], [0.34, 0.66, -1], [0.66, 0.96, 1]]) for (let q = 1; q < 8; q++) m.box('#c98b4b', 0.04, 0.01, 0.1, lerp((y0 < 0 ? -0.36 : -0.2) * d, 0.2 * d, q / 8), lerp(y0 < 0 ? -0.2 : y0, y1, q / 8), 0.165);
        m.box('#a87443', 0.8, 0.03, 0.8, 0, 0.95, 0);                          // horná plošina presahuje vežu
        for (const q of [-1, 1]) for (const y of [0.06, 0.12]) { m.box('#c98b4b', 0.8, 0.013, 0.013, 0, 0.965 + y, q * 0.39); m.box('#c98b4b', 0.013, 0.013, 0.8, q * 0.39, 0.965 + y, 0); }
        for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]]) m.box('#8a5a33', 0.018, 0.13, 0.018, px * 0.39, 1.025, pz * 0.39);
        m.pyr('#4b3024', 0.42, 0.2, 0, 1.2, 0); m.pyr(SNOW, 0.36, 0.17, 0, 1.235, 0);
        m.tube('#2a3442', 0.02, 0.27, 1.1, -0.3, 0.27, 1.13, -0.38); m.box('#2a3442', 0.014, 0.14, 0.014, 0.27, 1.03, -0.33);      // ďalekohľad
        break;
      }
      case 'lanpark': {
        const PO = [[-0.36, -0.34, 0.42], [0.02, -0.36, 0.56], [0.36, -0.2, 0.46], [0.3, 0.3, 0.36], [-0.3, 0.26, 0.3]];
        PO.forEach(([x, z, h], i) => {
          const [x1, z1, h1] = PO[(i + 1) % PO.length], n = 6, col = ['#e39a12', '#d93a2b', '#2b7de0', '#2f8f5b', '#e39a12'][i];
          m.tube('#7a5332', 0.024, x, -0.2, z, x, 0.92, z); m.cyl('#c98b4b', 0.085, 0.02, x, h, z);
          m.tube('#2a3442', 0.005, x, h + 0.26, z, x1, h1 + 0.26, z1);                      // istiace lano
          if (i === 4) { m.tube('#2a3442', 0.007, x, h + 0.05, z, x1, h1 + 0.02, z1); return; }
          for (let q = 1; q < n; q++) {                                                    // kladiny, sieť a lávka
            const f = q / n, bx = lerp(x, x1, f), bz = lerp(z, z1, f), by = lerp(h, h1, f) - 0.05 * Math.sin(Math.PI * f);
            m.box(i % 2 ? '#c98b4b' : col, 0.05, 0.014, 0.05, bx, by, bz, Math.atan2(x1 - x, z1 - z));
            m.tube('#59636f', 0.003, bx, by, bz, bx, lerp(h, h1, f) + 0.26, bz);
          }
        });
        m.tube('#59636f', 0.005, 0.36, 0.72, -0.2, -0.1, 0.12, 0.4);                        // kladka dolu
        m.box('#8a5a33', 0.2, 0.16, 0.14, -0.02, 0.08, 0.02); m.prism('#2f8f5b', 0.25, 0.08, 0.19, -0.02, 0.16, 0.02); m.prism(SNOW, 0.22, 0.075, 0.18, -0.02, 0.17, 0.02);      // búdka s úväzmi
        wm.box(0, 0.09, 0.06, 0.012, -0.02, 0.1, 0.093);
        break;
      }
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
    m.gab = '#fbf7ee'; m.shut = '#fbf7ee';
    house(m, wm, 0.56, 0.42, 0.8, '#fbf7ee', '#7b3329');
    m.box('#8e8478', 0.28, 0.5, 0.28, 0, -0.24, 0.5);
    m.as(K_WALL, () => { m.box('#fbf7ee', 0.26, 1.0, 0.26, 0, 0.5, 0.5); m.box('#e6dcc8', 0.29, 0.025, 0.29, 0, 0.99, 0.5); m.box('#e6dcc8', 0.28, 0.018, 0.28, 0, 0.56, 0.5); });
    m.as(K_ROOF, () => m.pyr('#7b3329', 0.22, 0.42, 0, 1.0, 0.5));
    m.pyr(SNOW, 0.15, 0.3, 0, 1.14, 0.5);
    m.box('#c9a23a', 0.012, 0.14, 0.012, 0, 1.49, 0.5); m.box('#c9a23a', 0.07, 0.012, 0.012, 0, 1.52, 0.5);
    wm.box(0, 0.08, 0.16, 0.012, 0, 0.72, 0.634);
    m.box('#5a3a2a', 0.1, 0.2, 0.012, 0, 0.1, 0.634);
    return (models.church = { body: m.geo(), win: wm.geo(), smoke: [] });
  }
  /* Stavby, ktoré v dedine pribúdajú s reputáciou (VGROW). lamp sú svetlá, ktoré sa večer rozsvietia. */
  function growModel(g) {
    if (g.k === 'dom') return villageModel(...g.m);
    const key = 'g' + g.k;
    if (models[key]) return models[key];
    const m = new Mdl(), wm = new Mdl(), lm = new Mdl(), smoke = [];
    if (g.k === 'penzion') {
      const w = 0.98, h = 0.6, d = 0.62;
      m.box('#8e8478', w + 0.02, 0.5, d + 0.02, 0, -0.24, 0);
      m.as(K_WALL, () => m.box('#f4ecdc', w, 0.3, d, 0, 0.15, 0)); m.box('#8a5a3a', w, 0.3, d, 0, 0.45, 0); m.gab = '#8a5a3a';
      m.prism('#4b3024', w + 0.14, 0.34, d + 0.14, 0, h, 0); m.prism(SNOW, (w + 0.14) * 0.9, 0.31, d + 0.09, 0, h + 0.045, 0);
      for (const y of [0.17, 0.45]) for (const x of [-0.34, 0, 0.34]) {
        if (y < 0.2 && !x) continue;
        wm.box(0, 0.15, 0.14, 0.012, x, y, d / 2 + 0.004); frame(m, 0.15, 0.14, x, y, d / 2 + 0.008, '#ffffff', 0);
      }
      for (const sx of [-1, 1]) for (const y of [0.17, 0.45]) { wm.box(0, 0.012, 0.14, 0.16, sx * (w / 2 + 0.004), y, 0); frame(m, 0.16, 0.14, sx * (w / 2 + 0.008), y, 0, '#ffffff', sx); }
      m.box('#6b4329', w, 0.02, 0.12, 0, 0.31, d / 2 + 0.06); m.box('#6b4329', w, 0.07, 0.014, 0, 0.36, d / 2 + 0.115); m.box(SNOW, w, 0.014, 0.03, 0, 0.402, d / 2 + 0.115);   // balkón
      for (const x of [-0.34, 0.34]) m.box('#d93a2b', 0.18, 0.03, 0.03, x, 0.335, d / 2 + 0.135);                             // muškáty v truhlíkoch
      m.box('#5a3a2a', 0.14, 0.23, 0.012, 0, 0.115, d / 2 + 0.004);
      for (const sx of [-1, 1]) icicles(m, sx * (w / 2 + 0.06), h, 0, d, 70 + sx);
      chimney(m, 0.26, h + 0.14, -0.1, smoke);
      lm.box(0, 0.03, 0.035, 0.03, 0.12, 0.24, d / 2 + 0.03);
    } else if (g.k === 'obchod') {
      house(m, null, 0.8, 0.36, 0.52, '#e8eef5', '#2f6fd0');
      wm.box(0, 0.24, 0.17, 0.012, -0.22, 0.14, 0.264); wm.box(0, 0.16, 0.17, 0.012, 0.26, 0.14, 0.264);                    // výklady
      frame(m, 0.24, 0.17, -0.22, 0.14, 0.268, '#34404f', 0); frame(m, 0.16, 0.17, 0.26, 0.14, 0.268, '#34404f', 0);
      m.box('#34404f', 0.12, 0.23, 0.012, 0.07, 0.115, 0.264);
      for (let q = 0; q < 6; q++) m.box(q % 2 ? '#ffffff' : '#2f6fd0', 0.12, 0.012, 0.13, -0.3 + q * 0.12, 0.27, 0.31, 0, 0.4);      // markíza
      m.box('#ffc41a', 0.42, 0.09, 0.02, 0, 0.42, 0.275);
      m.box('#1d2530', 0.3, 0.012, 0.01, 0, 0.43, 0.288, 0, 0, 0.16); m.box('#1d2530', 0.3, 0.012, 0.01, 0, 0.43, 0.288, 0, 0, -0.16);     // prekrížené lyže na štíte
      lm.box(0, 0.4, 0.012, 0.02, 0, 0.475, 0.285);
    } else if (g.k === 'hasici') {
      house(m, null, 0.9, 0.4, 0.56, '#f1e9da', '#a3362e');
      for (const x of [-0.21, 0.21]) { m.box('#c9302a', 0.32, 0.29, 0.014, x, 0.145, 0.284); for (const y of [0.09, 0.17]) m.box('#a52722', 0.32, 0.01, 0.018, x, y, 0.285); wm.box(0, 0.24, 0.05, 0.012, x, 0.235, 0.292); }
      m.box('#8e8478', 0.24, 0.5, 0.24, 0.58, -0.24, -0.12); m.box('#f1e9da', 0.22, 0.86, 0.22, 0.58, 0.43, -0.12);         // veža na sušenie hadíc
      m.pyr('#a3362e', 0.2, 0.22, 0.58, 0.86, -0.12); m.pyr(SNOW, 0.14, 0.16, 0.58, 0.94, -0.12);
      wm.box(0, 0.09, 0.12, 0.012, 0.58, 0.68, -0.006);
      lm.sph(0, 0.025, 0, 0.35, 0.3);
    } else {                                                                     // ozdobený strom s lavičkami
      m.cyl('#5a4030', 0.045, 0.2, 0, 0.08, 0);
      m.cyl('#7d8794', 0.17, 0.05, 0, 0.02, 0);
      for (let q = 0; q < 5; q++) { const r = 0.36 - q * 0.066, y = 0.14 + q * 0.19; m.cone('#24523c', r, 0.3, 0, y, 0); m.cone(SNOW, r * 0.5, 0.13, 0, y + 0.175, 0); }
      const LIGHT = 26;
      for (let q = 0; q < LIGHT; q++) { const f = q / LIGHT, a = f * 25, r = 0.355 * (1 - f) + 0.02; lm.sph(0, 0.016, Math.cos(a) * r, 0.16 + f * 0.88, Math.sin(a) * r); }
      lm.box(0, 0.09, 0.09, 0.02, 0, 1.24, 0, 0, 0, Math.PI / 4); lm.box(0, 0.09, 0.09, 0.02, 0, 1.24, 0);
      for (const sx of [-1, 1]) { m.box('#8a5a3a', 0.07, 0.014, 0.26, sx * 0.55, 0.075, 0.05); m.box('#39424f', 0.05, 0.07, 0.02, sx * 0.55, 0.035, -0.04); m.box('#39424f', 0.05, 0.07, 0.02, sx * 0.55, 0.035, 0.14); }
    }
    return (models[key] = { body: m.geo(), win: wm.p.length ? wm.geo() : null, lamp: lm.geo(), smoke });
  }
  function stationModel(type) {
    const key = 'st' + type;
    if (models[key]) return models[key];
    const D = STATION[type], col = LIFT_TYPES[type].color, m = new Mdl(), wm = new Mdl();
    m.box('#8e8478', D.w + 0.03, 0.5, D.d + 0.03, 0, -0.245, 0);
    m.box('#aeb6c2', D.w + 0.06, 0.045, D.d + 0.06, 0, 0.022, 0);
    m.box('#e7ecf3', D.w * 0.5, D.h, 0.05, D.w * 0.25, D.h / 2, -D.d / 2 + 0.025);   // zadná stena len pri búdke obsluhy, vedľa je vstup z radu
    m.box(col, D.w * 0.5, D.h * 0.1, 0.05, -D.w * 0.25, D.h * 0.9, -D.d / 2 + 0.025);
    for (const q of [0.06, 0.26, 0.46]) {                                              // turnikety
      m.box('#39424f', 0.025, 0.1, 0.025, -D.w * q, 0.1, -D.d / 2 + 0.03);
      m.box(col, 0.03, 0.02, 0.03, -D.w * q, 0.16, -D.d / 2 + 0.03);
    }
    m.box('#e7ecf3', 0.05, D.h, D.d * 0.55, -D.w / 2 + 0.025, D.h / 2, -D.d * 0.2);
    m.box('#e7ecf3', 0.05, D.h, D.d * 0.55, D.w / 2 - 0.025, D.h / 2, -D.d * 0.2);
    m.cyl('#59636f', 0.025, D.h, -D.w / 2 + 0.04, D.h / 2, D.d / 2 - 0.04); m.cyl('#59636f', 0.025, D.h, D.w / 2 - 0.04, D.h / 2, D.d / 2 - 0.04);
    /* oblúková strecha s farebným lemom a snehom */
    const arc = (c, w, d, y, rise, th, z) => { const n = 9; for (let q = 0; q < n; q++) { const x0 = (q / n - 0.5) * w, x1 = ((q + 1) / n - 0.5) * w, f = x => y + rise * (1 - Math.pow(x / w * 2, 2)), dy = f(x1) - f(x0); m.add(G.box, c, mat((x0 + x1) / 2, (f(x0) + f(x1)) / 2, z, Math.hypot(x1 - x0, dy) + 0.004, th, d, 0, 0, Math.atan2(dy, x1 - x0))); } };
    const RW = D.w + 0.16, RD = D.d + 0.16, up = D.w * 0.17;
    arc('#eef2f7', RW, RD, D.h, up, 0.035, 0);
    for (const sz of [-1, 1]) arc(col, RW + 0.02, 0.035, D.h - 0.012, up, 0.075, sz * RD / 2);
    m.add(G.sbox, SNOW, mat(0, D.h + up * 0.74, 0, RW * 0.86, up * 0.9, RD * 0.9));
    m.box('#39424f', D.w - 0.04, 0.03, 0.03, 0, D.h - 0.01, D.d / 2 - 0.05);
    m.cyl('#39424f', SIDE, 0.022, 0, D.cab, -0.05); m.cyl(col, SIDE * 0.72, 0.03, 0, D.cab, -0.05); m.cyl('#39424f', SIDE * 0.3, 0.05, 0, D.cab, -0.05);                              // obratové koleso
    m.cyl('#59636f', 0.03, D.cab, 0, D.cab / 2, -0.05);
    wm.box(0, D.w * 0.16, D.h * 0.2, 0.012, D.w * 0.36, D.h * 0.6, -D.d / 2 - 0.004);
    for (const sx of [-1, 1]) { wm.box(0, 0.012, D.h * 0.34, D.d * 0.4, sx * (D.w / 2 + 0.003), D.h * 0.62, -D.d * 0.2); m.box(col, 0.056, D.h * 0.07, D.d * 0.555, sx * (D.w / 2 - 0.024), D.h * 0.2, -D.d * 0.2); }
    m.box('#34404f', D.w * 0.18, D.h * 0.5, 0.012, D.w * 0.14, D.h * 0.25, -D.d / 2 - 0.004);    // dvere obsluhy
    return (models[key] = { body: m.geo(), win: wm.geo() });
  }

  /* Strom z poschodí vetiev. Tvar je jednoduchý, ihličie, strapaté konce vetiev a hrudky snehu dokreslí shader (treeShade)
     podľa atribútu aT = (uhol okolo kmeňa, vzdialenosť od kmeňa 0 až 1, koľko snehu tu leží).
     Druhy: 0 štíhly smrek, 1 košatá jedľa, 2 opadaný smrekovec. */
  function treeGeo(kind, snowy, su) {
    const P = [], Nn = [], C = [], A3 = [], SD = 8, mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const dark = (su ? [[0.05, 0.16, 0.09], [0.06, 0.19, 0.09], [0.18, 0.33, 0.12]] : [[0.045, 0.145, 0.115], [0.055, 0.17, 0.12], [0.36, 0.28, 0.21]])[kind], light = (su ? [[0.2, 0.42, 0.2], [0.24, 0.48, 0.2], [0.46, 0.63, 0.26]] : [[0.17, 0.36, 0.26], [0.2, 0.42, 0.26], [0.5, 0.4, 0.3]])[kind];
    const put = (v, n, c, u, e, s) => { P.push(v[0], v[1], v[2]); Nn.push(n[0], n[1], n[2]); C.push(c[0], c[1], c[2]); A3.push(u || 0, e || 0, snowy ? s || 0 : -1); };
    const tier = (y0, y1, r, q, last) => {
      const ring = (f, y, jag, e, sn, nu) => Array.from({ length: SD + 1 }, (_, i0) => {
        const i = i0 % SD, h = hash2(i, q, 11 + kind * 7), h2 = hash2(i, q, 31 + kind * 7), an = (i + q * 0.5 + (h2 - 0.5) * 0.35) / SD * Math.PI * 2, tip = i % 2 ? 1 - 0.42 * jag : 1, rr = r * f * tip * (1 + (h - 0.5) * jag * 0.4);
        return { v: [Math.sin(an) * rr, y + (1 - tip) * 0.08 + (h - 0.5) * jag * 0.05, Math.cos(an) * rr], n: [Math.sin(an) * 0.84, nu, Math.cos(an) * 0.84], c: mixc(dark, light, e * (0.55 + 0.45 * h)), u: i0 + q * 3.7, e, s: sn + (h2 - 0.5) * 0.3 };
      });
      const lo = ring(1, y0, 0.55, 1, 0.3, 0.42), mid = ring(0.56, lerp(y0, y1, 0.42), 0.36, 0.55, 0.62, 0.62), top = [0, y1, 0], tn = [0, 1, 0], tc = mixc(dark, light, 0.5);
      const P1 = o => put(o.v, o.n, o.c, o.u, o.e, o.s);
      for (let i = 0; i < SD; i++) {
        const j = i + 1;
        for (const o of [lo[i], lo[j], mid[i], mid[i], lo[j], mid[j]]) P1(o);
        P1(mid[i]); P1(mid[j]); put(top, tn, tc, i + 0.5 + q * 3.7, last ? 0.4 : 0, last ? 1 : 0.55);
      }
    };
    const tw = [0.03, 0.04, 0.03][kind], th = kind === 2 ? 1.1 : 0.24, tc = kind === 2 ? [0.36, 0.28, 0.21] : [0.3, 0.22, 0.17];
    for (let i = 0; i < 4; i++) {
      const a0 = i * Math.PI / 2, a1 = a0 + Math.PI / 2, A = [Math.sin(a0) * tw, -0.08, Math.cos(a0) * tw], B = [Math.sin(a1) * tw, -0.08, Math.cos(a1) * tw], k = kind === 2 ? 0.3 : 1, D = [A[0] * k, th, A[2] * k], E = [B[0] * k, th, B[2] * k], n = [Math.sin(a0 + 0.78), 0, Math.cos(a0 + 0.78)];
      for (const v of [A, B, D, D, B, E]) put(v, n, tc, 0, 0, -1);
    }
    const T3 = LITE && kind < 2 ? (kind ? [[0.1, 0.55, 0.37], [0.35, 0.8, 0.285], [0.62, 1.04, 0.18]] : [[0.12, 0.52, 0.27], [0.33, 0.72, 0.225], [0.55, 0.92, 0.165], [0.77, 1.12, 0.1]]) : kind === 0 ? [[0.1, 0.44, 0.27], [0.27, 0.6, 0.235], [0.44, 0.77, 0.19], [0.62, 0.94, 0.14], [0.8, 1.13, 0.085]]
      : kind === 1 ? [[0.08, 0.46, 0.37], [0.27, 0.65, 0.315], [0.46, 0.84, 0.24], [0.66, 1.04, 0.155]] : su ? [[0.2, 0.5, 0.25], [0.38, 0.7, 0.215], [0.58, 0.9, 0.165], [0.78, 1.1, 0.1]] : [];
    /* smrekovec v zime nemá ihličie: len kmeň a tenké vetvy v závitnici */
    if (kind === 2 && !su) for (let q = 0; q < 17; q++) {
      const y = 0.28 + q * 0.045, an = q * 2.4, L = 0.27 * (1.12 - y), sx = Math.sin(an), cz = Math.cos(an), e = 0.016, tip = [sx * L, y - 0.03 + L * 0.12, cz * L], c0 = dark, c1 = light;
      const A = [cz * e, y, -sx * e], B = [-cz * e, y, sx * e], D = [0, y + e * 1.8, 0];
      for (const [a, b, n] of [[A, D, [cz, 0.7, -sx]], [D, B, [-cz, 0.7, sx]], [B, A, [0, -1, 0]]]) { put(a, n, c0, q, 0, 0.3); put(b, n, c0, q, 0, 0.3); put(tip, n, c1, q, 0, 0.55); }
    }
    T3.forEach(([y0, y1, r], q) => tier(y0, y1, r, q, q === T3.length - 1));
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(Nn, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setAttribute('aT', new T.Float32BufferAttribute(A3, 3));
    return g;
  }
  /* Skala: teleso orezané náhodnými rovinami, teda ostré hrany a hladké steny. Vrstvy, praskliny a sneh dokreslí rockShade. */
  function rockGeo(k) {
    const src = new T.IcosahedronGeometry(1, LITE ? 2 : 4), g = src.index ? src.toNonIndexed() : src, pa = g.attributes.position, cut = [];
    for (let q = 0; q < 15; q++) {
      const a = hash2(q, k, 41) * 6.283, y = hash2(q, k, 42) * 1.7 - 0.7, r = Math.sqrt(Math.max(0, 1 - y * y));
      cut.push([Math.sin(a) * r, y, Math.cos(a) * r, 0.56 + 0.34 * hash2(q, k, 43)]);
    }
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).normalize();
      let r = 1.02;
      for (const c of cut) { const d = _v.x * c[0] + _v.y * c[1] + _v.z * c[2]; if (d > 0.05) r = Math.min(r, c[3] / d); }
      pa.setXYZ(i, _v.x * r, Math.max(-0.5, _v.y * r), _v.z * r);
    }
    g.deleteAttribute('uv'); g.computeVertexNormals();
    return g;
  }
  /* Lyžiar pozerá k +z. Bunda je biela, farbu jej dá každý hosť zvlášť. */
  function skierGeos() {
    const b = new Mdl(), g = new Mdl(), h = new Mdl(), t = new Mdl();
    const cyl = (m, col, rx, hh, rz, x, y, z, ax, az) => m.add(G.cyl, col, mat(x, y, z, rx, hh, rz, ax, 0, az));
    cyl(b, '#ffffff', 0.036, 0.075, 0.025, 0, 0.146, 0.001, 0.12);                // hruď
    cyl(b, '#ececec', 0.032, 0.022, 0.024, 0, 0.106, -0.004, 0.12);              // lem bundy
    cyl(b, '#ffffff', 0.018, 0.016, 0.018, 0, 0.187, 0.005);                     // golier
    for (const sx of [-1, 1]) {
      cyl(b, '#ffffff', 0.0125, 0.05, 0.013, sx * 0.043, 0.158, 0.006, -0.35, sx * 0.3);     // rameno
      cyl(b, '#ffffff', 0.0105, 0.05, 0.011, sx * 0.054, 0.127, 0.03, -1.0, sx * 0.12);      // predlaktie
      g.box('#1d2530', 0.018, 0.006, 0.25, sx * 0.022, 0.004, 0.02);           // lyža
      g.box('#d93a2b', 0.018, 0.007, 0.03, sx * 0.022, 0.006, 0.14);           // špička
      g.box('#2a2f3a', 0.024, 0.024, 0.044, sx * 0.022, 0.019, 0);             // lyžiarka
      cyl(t, '#ffffff', 0.0135, 0.045, 0.015, sx * 0.021, 0.05, 0.006, -0.22);  // lýtko
      cyl(t, '#ffffff', 0.016, 0.045, 0.018, sx * 0.019, 0.085, 0.004, 0.3);   // stehno
      g.box('#aab3c0', 0.004, 0.12, 0.004, sx * 0.066, 0.066, 0.03, 0, -0.35);  // palica
      g.cyl('#39424f', 0.009, 0.003, sx * 0.066, 0.018, 0.047);                // tanierik
      g.sph('#1d2530', 0.0095, sx * 0.058, 0.115, 0.052);                      // rukavica
    }
    g.sph('#e8b999', 0.024, 0, 0.211, 0.008);
    h.sph('#ffffff', 0.0295, 0, 0.222, 0.001, 0.92);                            // prilba
    h.box('#ffffff', 0.03, 0.006, 0.012, 0, 0.228, 0.028);
    g.box('#1d2530', 0.046, 0.016, 0.01, 0, 0.215, 0.0255);                     // rám okuliarov
    g.box('#ff9a1f', 0.038, 0.011, 0.008, 0, 0.215, 0.03);
    const o = new Mdl();                                                         // to, čo človek vidí sám na sebe: lyže a lyžiarky
    for (const sx of [-1, 1]) { o.box('#1d2530', 0.018, 0.006, 0.25, sx * 0.022, 0.004, 0.02); o.box('#d93a2b', 0.018, 0.007, 0.03, sx * 0.022, 0.006, 0.14); o.box('#2a2f3a', 0.024, 0.024, 0.044, sx * 0.022, 0.019, 0); }
    return { body: b.geo(), gear: g.geo(), helmet: h.geo(), pants: t.geo(), own: o.geo() };
  }
  /* Lyžiar zblízka: prešívaná bunda, oblé končatiny, lyže so zdvihnutou špičkou. Kreslí sa, len keď je kamera pri zemi. */
  function skierFine() {
    const b = new Mdl(), g = new Mdl(), h = new Mdl(), t = new Mdl();
    const cap = (m, col, r, hh, rz, x, y, z, ax, az) => m.add(G.cap, col, mat(x, y, z, r, hh, rz, ax, 0, az)), rb = (m, col, w, hh, d, x, y, z, rx, rz) => m.add(G.rbox, col, mat(x, y, z, w, hh, d, rx, 0, rz));
    const pr = []; for (let q = 0; q <= 14; q++) { const f = q / 14, y = f - 0.5; pr.push(new T.Vector2((f < 0.04 ? 0.82 : f > 0.9 ? 0.94 - (f - 0.9) * 5 : 0.9 + 0.12 * Math.sin(f * 2.4)) + 0.035 * Math.abs(Math.sin(f * Math.PI * 5)), y)); }
    const lg = new T.LatheGeometry(pr, 14); lg.computeVertexNormals();
    b.add(lg.toNonIndexed(), '#ffffff', mat(0, 0.143, 0, 0.0385, 0.1, 0.0275, 0.12));                    // prešívaná bunda
    rb(b, '#dcdcdc', 0.076, 0.014, 0.055, 0, 0.097, -0.004, 0.12);                                        // lem
    cap(b, '#e4e4e4', 0.019, 0.026, 0.02, 0, 0.19, 0.002);                                               // golier
    b.box('#5a5f68', 0.0035, 0.078, 0.003, 0, 0.146, 0.029, 0, 0.12);                                      // zips
    for (const sx of [-1, 1]) {
      b.sph('#f2f2f2', 0.0165, sx * 0.034, 0.176, 0.004);
      cap(b, '#ffffff', 0.0138, 0.056, 0.0145, sx * 0.0435, 0.157, 0.007, -0.35, sx * 0.3);
      cap(b, '#f4f4f4', 0.0118, 0.054, 0.0125, sx * 0.0545, 0.128, 0.029, -1.0, sx * 0.12);
      b.box('#8d939c', 0.018, 0.003, 0.003, sx * 0.02, 0.118, 0.0255, 0, 0.12);                            // vrecko
      cap(t, '#ffffff', 0.0172, 0.056, 0.0195, sx * 0.019, 0.086, 0.004, 0.3); cap(t, '#f2f2f2', 0.0148, 0.052, 0.0165, sx * 0.021, 0.052, 0.005, -0.22);
      rb(g, '#2a2f3a', 0.026, 0.022, 0.048, sx * 0.022, 0.018, 0.001); rb(g, '#39424f', 0.025, 0.026, 0.028, sx * 0.022, 0.034, -0.006, -0.18); g.box('#b9c2cf', 0.027, 0.003, 0.006, sx * 0.022, 0.024, 0.01); g.box('#b9c2cf', 0.027, 0.003, 0.006, sx * 0.022, 0.036, 0.006);      // lyžiarky s prackami
      g.box('#1d2530', 0.0165, 0.004, 0.225, sx * 0.022, 0.0035, 0.008); g.box('#e9edf3', 0.0125, 0.0045, 0.06, sx * 0.022, 0.0036, -0.06); g.box('#d93a2b', 0.0168, 0.0046, 0.04, sx * 0.022, 0.0036, 0.075);
      g.box('#d93a2b', 0.0185, 0.004, 0.022, sx * 0.022, 0.0052, 0.13, 0, -0.2); g.box('#d93a2b', 0.015, 0.004, 0.018, sx * 0.022, 0.0118, 0.1475, 0, -0.55);       // zdvihnutá špička
      g.box('#8a93a0', 0.017, 0.012, 0.014, sx * 0.022, 0.011, 0.032); g.box('#8a93a0', 0.017, 0.014, 0.016, sx * 0.022, 0.012, -0.033);            // viazanie
      g.box('#c3cad4', 0.003, 0.124, 0.003, sx * 0.066, 0.066, 0.03, 0, -0.35); g.cyl('#39424f', 0.0095, 0.0025, sx * 0.066, 0.018, 0.047);
      cap(g, '#1d2530', 0.0055, 0.022, 0.0055, sx * 0.0625, 0.117, 0.0505, -0.35);
      rb(g, '#1d2530', 0.02, 0.019, 0.022, sx * 0.059, 0.114, 0.0505, -0.6);                                // rukavica
    }
    g.add(G.sphF, '#e8b999', mat(0, 0.2095, 0.007, 0.0225, 0.0255, 0.0235)); g.sph('#e2ab8a', 0.0042, 0, 0.2065, 0.0305);
    rb(g, '#3a4350', 0.03, 0.013, 0.012, 0, 0.1945, 0.021);                                               // nákrčník
    h.add(G.sphF, '#ffffff', mat(0, 0.2225, 0, 0.0305, 0.0285, 0.0325)); rb(h, '#d4d4d4', 0.05, 0.005, 0.02, 0, 0.231, 0.026, 0.12);
    for (const sx of [-1, 1]) { h.box('#3b3f46', 0.004, 0.0035, 0.024, sx * 0.011, 0.2505, 0, 0, 0, -sx * 0.32); h.add(G.sphF, '#c9c9c9', mat(sx * 0.0285, 0.21, 0, 0.006, 0.013, 0.012)); }        // prieduchy a chrániče uší
    rb(g, '#1d2530', 0.05, 0.0205, 0.018, 0, 0.2155, 0.0235); rb(g, '#ffa62b', 0.042, 0.0145, 0.014, 0, 0.2155, 0.0285); g.box('#fff3d6', 0.012, 0.0025, 0.002, -0.009, 0.2195, 0.0353, 0, 0, 0.3);      // okuliare s odleskom
    const gm = g.geo();
    return { body: b.geo(), gear: gm, helmet: h.geo(), pants: t.geo() };
  }
  /* Leto: turista má batoh, šiltovku a palice, cyklista rukavice a bicykel. Bunda, nohavice a prilba sú spoločné. */
  function summerGeos() {
    const h = new Mdl(), r = new Mdl(), b = new Mdl();
    for (const m of [h, r]) { m.sph('#e8b999', 0.024, 0, 0.211, 0.008); for (const sx of [-1, 1]) { m.sph(m === h ? '#e8b999' : '#1d2530', 0.0095, sx * 0.058, 0.115, 0.052); m.box('#5a4030', 0.02, 0.022, 0.04, sx * 0.022, 0.012, 0.004); } }
    h.box('#5b7a3a', 0.05, 0.075, 0.032, 0, 0.152, -0.042); h.box('#46602c', 0.036, 0.03, 0.014, 0, 0.138, -0.062); h.cyl('#d9773a', 0.011, 0.054, 0, 0.198, -0.042, 0, Math.PI / 2);
    for (const sx of [-1, 1]) h.box('#8a93a0', 0.0035, 0.118, 0.0035, sx * 0.064, 0.06, 0.06, 0, -0.12);
    r.box('#1d2530', 0.044, 0.014, 0.01, 0, 0.215, 0.026);
    bike(b, '#ffffff', 0, 0, 0);
    return { hike: h.geo(), rider: r.geo(), bike: b.geo() };
  }
  function carGeo() {
    const m = new Mdl();
    m.rbox('#ffffff', 0.135, 0.058, 0.28, 0, 0.056, 0);
    m.rbox('#2f3a48', 0.118, 0.066, 0.165, 0, 0.096, -0.015);
    m.rbox('#ffffff', 0.108, 0.012, 0.12, 0, 0.127, -0.018);
    m.add(G.sbox, SNOW, mat(0, 0.136, -0.018, 0.108, 0.022, 0.125));
    for (const sx of [-1, 1]) { m.box('#fff6d8', 0.028, 0.014, 0.006, sx * 0.045, 0.064, 0.138); m.box('#d8342a', 0.03, 0.013, 0.006, sx * 0.045, 0.066, -0.138); for (const sz of [-1, 1]) { m.add(G.cyl, '#17191d', mat(sx * 0.062, 0.027, sz * 0.085, 0.027, 0.022, 0.027, 0, 0, Math.PI / 2)); m.add(G.cyl, '#a9b2bf', mat(sx * 0.0715, 0.027, sz * 0.085, 0.013, 0.006, 0.013, 0, 0, Math.PI / 2)); } }
    return m.geo();
  }
  function cabinGeo(type) {                     // počiatok je na lane
    const m = new Mdl(), col = (LIFT_TYPES[type] || LIFT_TYPES.vlek).color, hs = -HANG.sedacka;
    if (type === 'kotva') {                                                      // obrátené T pre dvoch
      m.box('#2b3440', 0.05, 0.035, 0.07, 0, 0, 0);
      m.tube('#2b3440', 0.007, 0, -0.01, 0, 0, -HANG.vlek, -0.07);
      m.box(col, 0.27, 0.018, 0.018, 0, -HANG.vlek, -0.07);
      for (const sx of [-1, 1]) m.box(col, 0.012, 0.018, 0.045, sx * 0.13, -HANG.vlek, -0.055);
    } else if (type === 'krytDole') {                                            // kryt stiahnutý pred lyžiarov
      m.box('#ffffff', 0.35, 0.2, 0.008, 0, hs + 0.055, 0.125, 0, -0.2);
      m.box('#ffffff', 0.35, 0.008, 0.16, 0, hs + 0.175, 0.03, 0, 0.35);
      for (const sx of [-1, 1]) m.box('#ffffff', 0.006, 0.15, 0.13, sx * 0.175, hs + 0.08, 0.05);
    } else if (type === 'krytHore') {                                            // kryt vyklopený nad operadlom
      m.box('#ffffff', 0.35, 0.008, 0.19, 0, hs + 0.215, -0.05, 0, -0.25);
      m.box('#ffffff', 0.35, 0.1, 0.008, 0, hs + 0.17, -0.145, 0, 0.3);
    } else if (type === 'kabinka') {
      m.box('#2b3440', 0.05, 0.03, 0.09, 0, 0, 0);
      m.box('#2b3440', 0.018, 0.17, 0.018, 0, -0.09, 0);
      m.box('#2b3440', 0.14, 0.014, 0.2, 0, -0.175, 0);
      m.rbox('#243b55', 0.272, 0.25, 0.318, 0, -0.297, 0);                       // presklená kabína
      m.rbox(col, 0.28, 0.13, 0.326, 0, -0.362, 0); m.rbox(col, 0.262, 0.045, 0.306, 0, -0.193, 0);
      for (const sx of [-1, 1]) { m.box(col, 0.008, 0.13, 0.016, sx * 0.1355, -0.265, 0.0); m.box('#e9eef5', 0.006, 0.022, 0.2, sx * 0.141, -0.345, 0); m.box('#59636f', 0.03, 0.07, 0.12, sx * 0.152, -0.35, 0); }      // stĺpik dverí, pás a kôš na lyže
      m.box('#2b3440', 0.2, 0.02, 0.24, 0, -0.43, 0);
    } else if (type === 'sedacka') {
      m.box('#2b3440', 0.05, 0.03, 0.09, 0, 0, 0);
      m.box('#2b3440', 0.016, HANG.sedacka + 0.1, 0.016, 0, -(HANG.sedacka + 0.1) / 2 + 0.01, -0.05);
      m.rbox(col, 0.35, 0.034, 0.115, 0, -HANG.sedacka - 0.004, 0);           // sedák
      for (let q = 0; q < 4; q++) m.rbox(col, 0.083, 0.115, 0.026, -0.129 + q * 0.086, -HANG.sedacka + 0.06, -0.052, 0, -0.12);     // operadlá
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
    m.rbox('#d23a2e', 0.3, 0.1, 0.44, 0, 0.12, 0); m.box('#1e232b', 0.2, 0.03, 0.13, 0, 0.175, -0.13);
    m.rbox('#9fd0ea', 0.25, 0.15, 0.21, 0, 0.225, 0.06); m.rbox('#d23a2e', 0.262, 0.06, 0.22, 0, 0.185, 0.06);
    for (const sx of [-1, 1]) m.box('#b9281e', 0.012, 0.1, 0.014, sx * 0.118, 0.245, -0.03);
    m.rbox('#b9281e', 0.262, 0.026, 0.225, 0, 0.303, 0.06);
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

  const renderer = new T.WebGLRenderer({ canvas: cv, antialias: !FX.can, powerPreference: 'high-performance' });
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
  R3.vx = R3.vy = 0; R3.shadows = true; R3.shadowK = 1; R3.ft = 0.016; R3.fn = 0; R3.lastNow = 0;
  bakeShade = false;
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
  const roughTex = dataTex(W * MKP, H * MKP);             // R: rozbitý (neupravený) diel, G: otvorená zjazdovka, B: skalné pole
  const edgeTex = dataTex(W * MKP, H * MKP);              // RGB: farba náročnosti, A: vzdialenosť od okraja zjazdovky (0,5 = okraj)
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
  /* obloha a veľhory na obzore sú v efekty.js spolu s dokončením obrazu */
  const skyDome = FX.sky(grainN), skyU = skyDome.userData.U, farMesh = FX.far(grainN, skyU), farU = farMesh.userData.U;
  scene.add(skyDome, farMesh);
  FX.init(renderer, scene, camera, grainN);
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
    uGrain: { value: grainN }, uCord: { value: cordTex }, uRough: { value: roughTex }, uTrack: { value: trackRT.texture }, uWarm: { value: warmTex }, uEdge: { value: edgeTex },
    uSun: { value: new T.Vector3(0, 1, 0) }, uSunK: { value: 1 }, uSunC: { value: new T.Color() }, uSkyC: { value: new T.Color() }, uBlow: { value: new T.Vector2() }, uWarmK: { value: 0 }, uHeadK: { value: 0 },
    uSummer: { value: 0 }, uMap: { value: new T.Vector2(W, H) }, uTpx: { value: 1 / TKP }, uHead: { value: Array.from({ length: HLN }, () => new T.Vector4(-99, -99, 0, 1)) }
  };
  /* farba skaly: šikmé vrstvy, praskliny a lišajník; lay je hrúbka vrstvy pod bodom */
  const ROCKC = `
    vec3 rockCol(vec3 w, out float lay) {
      float a = texture2D(uNoise, w.xz * 0.31 + w.y * 0.07).z, b = texture2D(uNoise, vec2(w.x + w.z * 0.6, w.y * 1.7) * 0.9).z;
      float y = w.y * 5.2 + (w.x * 0.5 + w.z * 0.3) + a * 2.6; lay = fract(y);
      float tone = fract(sin(floor(y) * 12.9898) * 43758.5453);
      vec3 c = mix(vec3(0.37, 0.385, 0.42), vec3(0.6, 0.585, 0.565), 0.28 * tone + 0.72 * b);
      c *= 0.8 + 0.2 * smoothstep(0.0, 0.16, lay);                                    // tieň pod vrstvou
      c *= 1.0 - 0.34 * smoothstep(0.42, 0.34, abs(b - a + 0.38) * 6.0);               // prasklina
      return c;
    }`;
  /* inner = mapa s maskami zjazdoviek, peak = textúra, ktorá vynechá skalu na zjazdovkách štítu */
  function snowShade(m, inner, peak) {
    m.extensions = { derivatives: true };
    m.customProgramCacheKey = () => 'sneh' + (inner ? 1 : peak ? 2 : 0);
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, snowU);
      if (peak) sh.uniforms.uPeak = { value: peak };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp; varying vec3 vWn;
        uniform sampler2D uGrain; uniform vec3 uSun; uniform float uSunK; uniform vec3 uSunC; uniform vec3 uSkyC; uniform float uSummer; uniform vec2 uBlow;
        uniform sampler2D uCord; uniform sampler2D uRough; uniform sampler2D uTrack; uniform sampler2D uWarm;
        uniform float uWarmK; uniform float uHeadK; uniform vec2 uMap; uniform float uTpx; uniform vec4 uHead[${HLN}];
        float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        #define uNoise uGrain
        ` + ROCKC + `${inner ? 'uniform sampler2D uEdge;' : peak ? 'uniform sampler2D uPeak;' : ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 p = vWp.xz;
          float px = max(length(dFdx(p)), length(dFdy(p)));                 // koľko dlaždíc pokryje jeden bod obrazu
          vec3 g1 = texture2D(uGrain, p * 0.17).xyz - 0.5, g2 = texture2D(uGrain, p.yx * 0.71 + 0.37).xyz - 0.5, g3 = texture2D(uGrain, p * 2.9).xyz - 0.5;
          vec2 slope = g1.xy * 0.28 + g2.yx * 0.24;
          float fine = 1.0, dark = 0.0;
          vec3 raw = diffuseColor.rgb / max(diffuse, vec3(0.01));
          float snowy = smoothstep(0.42, 0.66, min(raw.r, raw.b)) * (1.0 - uSummer);          // cesta, asfalt a hlina nemajú zrno snehu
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
          float fr = 150.0, cf = (1.0 - smoothstep(0.008, 0.021, px)) * (1.0 - 0.85 * t0) * (1.0 - uSummer);
          vec2 d1 = vec2(1.0, 0.0), d2 = vec2(0.7071, -0.7071), d3 = vec2(0.0, 1.0), d4 = vec2(0.7071, 0.7071);
          slope += (d1 * cos(p.x * fr) * cw.x + d2 * cos(dot(p, d2) * fr) * cw.y + d3 * cos(p.y * fr) * cw.z + d4 * cos(dot(p, d4) * fr) * cw.w) * 0.25 * cf;
          vec4 q = vec4(p.x, dot(p, d2), p.y, dot(p, d4)) * 2.0;
          vec4 band = smoothstep(vec4(0.44), vec4(0.5), abs(fract(q) - 0.5));
          vec4 tone = step(vec4(0.5), fract(q * 0.5));
          dark += dot(band * 0.05 * (1.0 - uSummer) + tone * (0.022 + 0.05 * uSummer), cw) * (1.0 - smoothstep(0.03, 0.12, px)) * (1.0 - t0);
          /* neupravený diel: hrbole */
          vec3 mg = texture2D(uGrain, p * 0.42 + 0.21).xyz - 0.5;
          slope += mg.xy * 0.95 * rw.r; dark += (0.5 - mg.z) * 0.05 * rw.r;
          /* stopy lyžiarov */
          slope += vec2(t0 - tx, t0 - tz) * 1.5 * near;
          dark += t0 * mix(0.07, 0.1, near);
          ` : ''}
          slope = (slope + g3.xy * 0.34 * fine) * mix(0.25, 1.0, snowy);
          /* skalné steny: na mape v skalnom poli, za mapou podľa strmosti a výšky */
          vec3 wn = normalize(vWn); float lay = 0.0;
          float rk = ${inner ? 'rw.b * (1.0 - smoothstep(0.3, 0.7, rw.g)) * smoothstep(0.36, 0.5, 0.26 + (1.0 - wn.y) * 1.1 + g1.z * 1.1 + g2.z * 0.35)' : 'smoothstep(5.0, 8.5, vWp.y + g1.z * 5.0) * smoothstep(0.14, 0.19, (1.0 - wn.y) + g1.z * 0.34 + g2.z * 0.05)' + (peak ? ' * (1.0 - texture2D(uPeak, vUv).r)' : '')};
          if (rk > 0.01) {
            vec3 rc = rockCol(vWp * 0.62, lay);
            diffuseColor.rgb = mix(diffuseColor.rgb, rc * diffuse, rk);
            slope += (vec2(lay - 0.5, 0.5 - lay) * 0.55 + g2.xy * 1.2 + g3.xy * 0.4) * rk;
            snowy *= 1.0 - rk;
          }
          vec3 n = normalize(wn + vec3(-slope.x, 0.0, -slope.y));
          float rel = dot(n, uSun) - dot(vec3(0.0, 0.958, 0.287), uSun);
          /* teplé slnko podľa sklonu a modré svetlo oblohy; pod mrakom ostane len jemné tieňovanie */
          float lit = max(dot(n, uSun), 0.0) / max(dot(vec3(0.0, 0.958, 0.287), uSun), 0.3);
          lit = clamp(1.0 + (lit - 1.0) * 1.5, 0.0, 1.6);
          diffuseColor.rgb *= mix(vec3(1.0 + rel * 0.3), uSkyC + uSunC * lit, uSunK) * (1.0 - dark);
          ${inner ? `
          /* okraj zjazdovky: farebná stopa v snehu, z diaľky súvislá čiara */
          vec4 ed = texture2D(uEdge, uv); float dd = abs(ed.a - 0.502), lw = max(0.019, px * 0.95);
          float ln = 1.0 - smoothstep(lw, lw + max(px * 0.9, 0.012), dd), fuz = mix(0.45 + 0.75 * texture2D(uGrain, p * 1.3).z, 1.0, smoothstep(0.004, 0.018, px));
          diffuseColor.rgb = mix(diffuseColor.rgb, ed.rgb * diffuse, ln * min(1.0, fuz) * 0.9);
          ` : ''}
          /* fujavica ženie sneh po zemi v pásoch */
          if (uBlow.y > 0.0) {
            vec2 w = vec2(p.x * 0.05 - uBlow.x * 0.05, p.y * 0.22 - p.x * 0.05);
            float bl = texture2D(uGrain, w).z * 0.65 + texture2D(uGrain, w * vec2(2.3, 2.9) + 0.4).z * 0.35;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(1.18), smoothstep(0.46, 0.66, bl) * min(uBlow.y, 0.8));
          }
          /* leto: tráva po trsoch a zblízka lúčne kvety mimo pokosených svahov */
          if (uSummer > 0.0) {
            float gr = smoothstep(0.02, 0.1, raw.g - raw.b), nz = 1.0 - smoothstep(0.01, 0.05, px);
            diffuseColor.rgb *= 1.0 + gr * ((g2.z + g1.z) * 0.22 + g3.z * 0.5 * nz);
            vec2 fc = floor(p * 42.0); float fh = sHash(fc);
            float fl = step(0.985, fh) * step(length(fract(p * 42.0) - 0.5), 0.36) * smoothstep(0.02, 0.012, px) * smoothstep(0.1, 0.16, raw.g - raw.b) * smoothstep(-0.05, 0.12, g1.z)${inner ? ' * (1.0 - piste)' : ''} * step(0.46, raw.g);
            float ft = fract(fh * 913.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * (ft < 0.4 ? vec3(1.0, 0.98, 0.92) : ft < 0.75 ? vec3(0.98, 0.82, 0.2) : vec3(0.62, 0.42, 0.82)), fl);
          }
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
          diffuseColor.rgb += clamp(1.12 - dot(diffuseColor.rgb, vec3(0.42)), 0.06, 1.0) * alb * vec3(1.0, 0.93, 0.76) * min(hl, 1.2) * uHeadK * (0.85 + slope.x * 0.5);
          ` : ''}
        }`);
    };
  }
  snowShade(matGround, true); snowShade(matOuter, false);

  /* ---------- Les a skaly zblízka ---------- */
  const natU = { uNoise: { value: grainN }, uT: { value: 0 }, uWind: { value: 0.3 }, uSnowK: { value: 1 }, uSummer: snowU.uSummer };
  matTree.extensions = { derivatives: true };
  matTree.customProgramCacheKey = () => 'les';
  matTree.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, natU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aT; varying vec3 vT; varying float vTy; varying float vTs; uniform float uT; uniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vT = aT; vTy = position.y; vTs = 0.0;
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz + modelMatrix[3].xyz; vTs = fract(ip.x * 7.31 + ip.z * 3.17);
          float sw = sin(uT * 1.4 + ip.x * 0.9 + ip.z * 0.6) + 0.5 * sin(uT * 3.1 + ip.x * 2.3);
          transformed.xz += vec2(0.011, 0.005) * sw * uWind * position.y * position.y;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vT; varying float vTy; varying float vTs; uniform sampler2D uNoise; uniform float uSnowK; uniform float uSummer;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 q = vec2(vT.x * 0.115 + vTs, vTy * 0.62 + vTs * 0.7);
          float px = max(fwidth(q.x), fwidth(q.y)), nearK = 1.0 - smoothstep(0.004, 0.022, px);
          float n1 = texture2D(uNoise, q).z, n2 = texture2D(uNoise, q * vec2(3.1, 2.3) + 0.4).z, need = texture2D(uNoise, vec2(vT.x * 0.55 + vTs, vT.y * 0.34 + vTy * 0.4)).z;
          /* strapaté konce vetiev */
          float fr = abs(fract(vT.x * 3.0 + n1 * 0.7) - 0.5) * 2.0;
          if (vT.y > 1.0 - (0.05 + 0.2 * fr * need) * nearK && vT.y > 0.7) discard;
          vec3 g = diffuseColor.rgb;
          g *= mix(1.0, 0.62 + 0.8 * need, 0.75 * nearK + 0.2) * (0.62 + 0.38 * smoothstep(0.0, 0.8, vT.y));      // hustejšie a tmavšie pri kmeni
          float sn = vT.z < -0.5 ? 0.0 : smoothstep(0.47, 0.56, vT.z * 0.62 + (n1 * 0.6 + n2 * 0.4 - 0.5) * 1.25 + 0.17 * uSnowK);
          vec3 wh = vec3(0.9, 0.94, 1.0) * (0.9 + 0.16 * n2);
          diffuseColor.rgb = mix(g, wh, sn * 0.96);
        }`);
  };
  /* povrch stavieb: dosky, kameň, škridla, omietka, sneh a sklo sa dokreslia zblízka a z diaľky sa stratia */
  const kitShade = m => {
    m.extensions = { derivatives: true };
    m.customProgramCacheKey = () => 'stavba';
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, natU);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aK; varying vec2 vK; varying vec3 vOp; varying vec3 vOn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vK = aK; vOp = position; vOn = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vK; varying vec3 vOp; varying vec3 vOn; uniform sampler2D uNoise;
          float h1(float x) { return fract(sin(x * 12.9898 + 4.1) * 43758.5453); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vK.x > 0.5) {
            vec3 an = abs(vOn), c = diffuseColor.rgb;
            vec2 q = an.y > 0.93 ? vOp.xz : an.x > an.z ? vOp.zy : vOp.xy;
            float px = max(fwidth(q.x), fwidth(q.y)), n = texture2D(uNoise, q * 1.7 + vK.y).z, f = texture2D(uNoise, q * 6.1 + vK.y * 3.0).z;
            if (vK.x < 1.5) { c *= 0.94 + 0.1 * n; c += step(0.994, fract(sin(dot(floor(vOp * 160.0), vec3(12.99, 78.23, 37.72))) * 43758.5)) * 0.3 * (1.0 - smoothstep(0.003, 0.01, px)); }
            else if (vK.x < 2.5) {                                        /* dosky */
              float r = q.y * 23.0, id = floor(r), k = 1.0 - smoothstep(0.15, 0.5, px * 23.0);
              c *= mix(1.0, (0.62 + 0.38 * smoothstep(0.0, 0.16, fract(r))) * (0.88 + 0.22 * h1(id + vK.y * 9.0)), k) * (0.8 + 0.4 * texture2D(uNoise, vec2(q.x * 1.1 + id * 0.37, q.y * 8.0)).z);
            } else if (vK.x < 3.5) {                                      /* kamene */
              float r = q.y * 13.0, id = floor(r), u = q.x * 8.0 + 0.5 * mod(id, 2.0) + (n - 0.5) * 0.5, k = 1.0 - smoothstep(0.15, 0.5, px * 13.0);
              float e = min(smoothstep(0.0, 0.14, fract(r)) * smoothstep(1.0, 0.9, fract(r)), smoothstep(0.0, 0.09, fract(u)) * smoothstep(1.0, 0.93, fract(u)));
              c *= mix(1.0, (0.6 + 0.4 * e) * (0.78 + 0.42 * h1(id * 7.0 + floor(u))), k) * (0.86 + 0.28 * f);
            } else if (vK.x < 4.5) {                                      /* škridla */
              float r = q.y * 27.0, id = floor(r), u = q.x * 19.0 + 0.5 * mod(id, 2.0), k = 1.0 - smoothstep(0.15, 0.5, px * 27.0);
              c *= mix(1.0, (0.7 + 0.3 * smoothstep(0.0, 0.3, fract(r))) * (0.86 + 0.26 * h1(id * 5.0 + floor(u))) * (0.9 + 0.1 * smoothstep(0.0, 0.1, fract(u))), k) * (0.9 + 0.2 * n);
            } else if (vK.x < 5.5) { c *= (0.93 + 0.12 * n) * (0.97 + 0.06 * f) * mix(0.8, 1.0, smoothstep(0.02, 0.15, vOp.y + (n - 0.5) * 0.08)); }      /* omietka, pri zemi zašpinená */
            else {                                                        /* sklo odráža oblohu */
              float g = smoothstep(0.1, 0.9, 0.5 + vOn.y * 0.8 + (n - 0.5) * 0.4 + (fract(q.y * 3.0 + q.x * 1.6 + vK.y) - 0.5) * 0.35);
              c = mix(vec3(0.09, 0.15, 0.22), vec3(0.6, 0.77, 0.92), g) * mix(vec3(1.0), c * 1.6, 0.2);
            }
            diffuseColor.rgb = c;
          }`);
    };
  };
  for (const m of [matV, matPark, matI, matIC]) kitShade(m);
  /* okná: cez deň odraz oblohy, večer každé svieti trochu inak a niektoré ostanú tmavé */
  matWin.customProgramCacheKey = () => 'okno';
  matWin.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, winU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aK; varying float vWr; varying vec3 vOp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vOp = position; vWr = fract(aK.y + sin(modelMatrix[3].x * 3.7 + modelMatrix[3].z * 5.3) * 7.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWr; varying vec3 vOp; uniform float uWl;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gl = smoothstep(-0.2, 1.2, fract(vOp.y * 3.1 + (vOp.x + vOp.z) * 1.3 + vWr));
        vec3 day = mix(vec3(0.13, 0.21, 0.32), vec3(0.52, 0.69, 0.87), gl * 0.85);
        vec3 nig = vWr < 0.24 ? vec3(0.10, 0.13, 0.22) : diffuseColor.rgb * (0.72 + 0.5 * fract(vWr * 13.7)) * mix(vec3(1.0), vec3(1.0, 0.9, 0.72), fract(vWr * 5.1));
        diffuseColor.rgb = mix(day, nig, uWl);`);
  };
  matRock.extensions = { derivatives: true };
  matRock.customProgramCacheKey = () => 'skala';
  matRock.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, natU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw; varying vec3 vRn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vRw = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; vRn = normalize(mat3(instanceMatrix) * normal);
        #else
          vRw = (modelMatrix * vec4(position, 1.0)).xyz; vRn = normal;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRw; varying vec3 vRn; uniform sampler2D uNoise; uniform float uSnowK; uniform float uSummer;\n' + ROCKC)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 n = normalize(vRn); float lay = 0.0;
          vec3 r = rockCol(vRw, lay);
          float nz = texture2D(uNoise, vRw.xz * 0.83).z, ny = n.y + (lay - 0.5) * 0.2 + (nz - 0.5) * 0.7;
          vec3 top = mix(vec3(0.94, 0.965, 1.0), vec3(0.36, 0.45, 0.22), uSummer);
          diffuseColor.rgb = mix(r, top, smoothstep(0.55, 0.64, ny) * mix(uSnowK, 0.6, uSummer));
        }`);
  };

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
    /* skalné pole: vyhladená maska skalných dielov */
    const rock = (x, y) => tcache ? tcache.rk[clamp(Math.floor(y * TR), 0, H * TR - 1) * W * TR + clamp(Math.floor(x * TR), 0, W * TR - 1)] : 0;
    for (let b = 0, o = 0; b < H * MKP; b++) for (let a = 0; a < MW; a++, o += 4) rd[o + 2] = 255 * clamp(rock((a + 0.5) / MKP, (b + 0.5) / MKP) * 1.5, 0, 1);
    /* okraje zjazdoviek: vzdialenosť k hranici s oblými rohmi, aké má maľba */
    const ed = edgeTex.image.data, R1 = 0.44, R2 = 0.3, COL = [[38, 118, 226], [226, 58, 44], [26, 30, 38]];
    ed.fill(0);
    R3.poles = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let any = false, all = true;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (P(x + i, y + j)) any = true; else all = false;
      if (!any) continue;
      const me = !!P(x, y), dv = me ? diff[idx(x, y)] : -1;
      if (all) { for (let b = 0; b < MKP; b++) for (let a = 0; a < MKP; a++) { const o = ((y * MKP + b) * MW + x * MKP + a) * 4; ed[o] = COL[dv][0]; ed[o + 1] = COL[dv][1]; ed[o + 2] = COL[dv][2]; ed[o + 3] = 255; } continue; }
      const L = !!P(x - 1, y), Rr = !!P(x + 1, y), Uu = !!P(x, y - 1), Dd = !!P(x, y + 1);
      for (let b = 0; b < MKP; b++) for (let a = 0; a < MKP; a++) {
        const fx = (a + 0.5) / MKP, fy = (b + 0.5) / MKP;
        let d = 0.5, cd2 = dv, best = 9;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const pp = !!P(x + i, y + j);
          if (pp === me && me) continue;
          if (!i && !j) continue;
          const dx = i < 0 ? fx : i > 0 ? 1 - fx : 0, dy = j < 0 ? fy : j > 0 ? 1 - fy : 0, q = Math.hypot(dx, dy);
          if (pp !== me) d = Math.min(d, q);
          if (!me && pp && q < best) { best = q; cd2 = diff[idx(x + i, y + j)]; }
        }
        for (const [l, u, dx, dy] of [[L, Uu, fx, fy], [Rr, Uu, 1 - fx, fy], [L, Dd, fx, 1 - fy], [Rr, Dd, 1 - fx, 1 - fy]]) {
          if (me && !l && !u && dx < R1 && dy < R1) d = R1 - Math.hypot(R1 - dx, R1 - dy);                    // vypuklý roh
          if (!me && l && u && dx < R2 && dy < R2) d = R2 - Math.hypot(R2 - dx, R2 - dy);                     // vyplnený kút
        }
        const o = ((y * MKP + b) * MW + x * MKP + a) * 4, c = COL[Math.max(0, cd2)];
        ed[o] = c[0]; ed[o + 1] = c[1]; ed[o + 2] = c[2]; ed[o + 3] = Math.round(255 * clamp(0.5 + (me ? d : -d), 0, 1));
      }
      /* tyče na okraji */
      if (me && !S.su) for (const [o, ax, ay, bx, by] of [[L, 0, 0, 0, 1], [Rr, 1, 0, 1, 1], [Uu, 0, 0, 1, 0], [Dd, 0, 1, 1, 1]]) if (!o && (ax === bx ? y : x) % 2 === 0) R3.poles.push(x + (ax + bx) / 2, y + (ay + by) / 2, dv);
    }
    edgeTex.needsUpdate = true;
    cordTex.needsUpdate = roughTex.needsUpdate = true;
  }
  /* svetlo stožiarov: prisvetlí zem v ich dosahu, keď sa zotmie */
  const lcv = document.createElement('canvas');
  lcv.width = W * 8; lcv.height = H * 8;
  const lctx = lcv.getContext('2d'), litTex = new T.CanvasTexture(lcv);
  const matLit = new T.MeshBasicMaterial({ map: litTex, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false });
  const FLAT = { snowpark: 1, delo: 1, parkovisko: 1, svetlo: 1, zabrana: 1 };      // stoja priamo na svahu, bez základu
  let ground = null, overlay = null, outer = null, litMesh = null, shadowMesh = null;

  const OX0 = -24, OX1 = W + 24, OZ0 = -20, OZ1 = H + 18;

  function buildTerrain() {
    R3.seed = worldKey(); R3.pkKey = null;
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
    farMesh.userData.build(OX0, OX1, OZ0, OZ1);
    /* les za okrajom mapy */
    R3.outerTrees = [];
    for (let z = OZ0; z < OZ1; z++) for (let x = OX0; x < OX1; x++) {
      if (x >= 0 && x < W && z >= 0 && z < H) continue;
      if (z >= H - 1 && z <= H + 1) continue;                                 // cesta údolím
      if (fbm(x * 0.21 + 40, z * 0.21, seed + 53) < woodMin()) continue;
      for (let k = 0; k < 2; k++) {
        const tx = x + hash2(x * 3 + k, z, seed + 11), tz = z + hash2(x, z * 3 + k, seed + 17), y = hW(tx, tz);
        if (y > HS * treeTop()) continue;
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
      const forest = fbm(x * 0.21 + 40, z * 0.21, seed + 53) >= woodMin() && ev < treeTop() ? 1 : 0;
      terrColor(ev, clamp(gx * 11 + (gy + 0.04) * 7.5, -1, 1), forest, vnoise(x * 1.9, z * 1.9, seed + 301), 0, clamp((ev - treeTop() - 0.02) * 4, 0, 1));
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
  const treeGeos = [0, 1, 2].map(q => [0, 1, 2].map(k => treeGeo(k, q === 1, q === 2)));
  const rocks = [1, 2, 3].map(k => { const m = instanced(rockGeo(k), 700, false); m.material = matRock; return m; });
  /* tyče na okraji zjazdoviek vo farbe náročnosti */
  const poles = instanced((() => { const m = new Mdl(); m.cyl('#ffffff', 0.0075, 0.24, 0, 0.1, 0); m.cyl('#ffffff', 0.0085, 0.03, 0, 0.205, 0); m.sph(SNOW, 0.022, 0, 0.0, 0, 0.5); return m.geo(); })(), 1600, true);
  /* Stromy sú po kusoch mapy, aby sa kreslili a tienili len tie, ktoré sú v zábere. */
  const TCH = 11, treeChunks = new Map(), treeBound = new T.Sphere(new T.Vector3(0, 0.5, 0), 12);
  for (const g of treeGeos.flat()) g.boundingSphere = treeBound;
  function buildTrees(list, geos) {
    const buckets = new Map();
    for (let i = 0; i < list.length; i += 4) {
      /* druh stromu sa mení po hájikoch, nie strom od stromu */
      const x = list[i], z = list[i + 2], h = hash2(Math.round(x * 23), Math.round(z * 23), 83), f = vnoise(x * 0.35, z * 0.35, seed + 611);
      const kind = h < 0.07 ? 2 : f + (h - 0.5) * 0.5 > 0.5 ? 1 : 0;
      const key = Math.floor((x - OX0) / TCH) + 100 * Math.floor((z - OZ0) / TCH) + 10000 * kind;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push(i);
    }
    let rmax = 4;
    for (const m of treeChunks.values()) m.visible = false;
    for (const [key, arr] of buckets) {
      const geo = geos[Math.floor(key / 10000)], ck = key % 10000;
      let m = treeChunks.get(key);
      if (!m || m.userData.cap < arr.length) {
        if (m) { scene.remove(m); m.dispose(); }
        const cap = Math.ceil(arr.length * 1.15) + 8;
        m = new T.InstancedMesh(geo, matTree, cap);
        m.setColorAt(0, _c.set('#ffffff'));
        m.userData.cap = cap; m.castShadow = true;
        scene.add(m);
        treeChunks.set(key, m);
      }
      let cy = 0;
      for (const i of arr) cy += list[i + 1];
      const cx = OX0 + ((ck % 100) + 0.5) * TCH, cz = OZ0 + (Math.floor(ck / 100) + 0.5) * TCH;
      cy /= arr.length;
      m.position.set(cx, cy, cz); m.updateMatrixWorld();
      let n = 0;
      for (const i of arr) {
        const x = list[i], y = list[i + 1], z = list[i + 2], h = hash2(Math.round(x * 31), Math.round(z * 31), 77);
        const sz = list[i + 3] * (0.82 + 0.4 * h) * (1 - 0.4 * clamp((y / HS - 0.5) * 3, 0, 1));      // pri hornej hranici lesa sú stromy nižšie
        _m.compose(_p.set(x - cx, y - 0.03 - cy, z - cz), _q.setFromEuler(_e.set(0, h * 6.28, 0)), _s.set(sz * (0.9 + 0.3 * h), sz, sz * (0.9 + 0.3 * h)));
        m.setMatrixAt(n, _m);
        const v = 0.86 + 0.28 * hash2(Math.round(x * 17), Math.round(z * 17), 79);
        const wm = (h - 0.5) * 0.09;
        m.setColorAt(n, _c.setRGB(v * (1 + wm), v, v * (1 - wm)));
        rmax = Math.max(rmax, Math.hypot(x - cx, y - cy, z - cz) + 1.4);
        n++;
      }
      m.geometry = geo; m.count = n; m.visible = true;
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
    treeBound.radius = rmax;
  }
  const SK = skierGeos();
  const skBody = instanced(SK.body, 1400, true), skGear = instanced(SK.gear, 1400, false), skHelm = instanced(SK.helmet, 1400, true), skPant = instanced(SK.pants, 1400, true);
  /* podrobné modely dostanú len hostia blízko kamery, ostatným stačia jednoduché; [bunda, výstroj, prilba, nohavice] */
  const SF = skierFine(), NFINE = 160, SETS = [[skBody, skGear, skHelm, skPant], [instanced(SF.body, NFINE, true), instanced(SF.gear, NFINE, false), instanced(SF.helmet, NFINE, true), instanced(SF.pants, NFINE, true)]];
  const ownSki = new T.Mesh(SK.own, matV);
  ownSki.matrixAutoUpdate = false; ownSki.frustumCulled = false; ownSki.visible = false; scene.add(ownSki);
  /* Súper z najlepšej jazdy. Najprv sa zapíše len hĺbka, aby cez seba nepresvitali jeho vlastné ruky a nohy. */
  const matRival = new T.MeshLambertMaterial({ color: '#58b8ff', emissive: '#1d5f9c', transparent: true, opacity: 0, depthWrite: false });
  const rival3 = new T.Group();
  for (const [mt, o] of [[new T.MeshBasicMaterial({ colorWrite: false, transparent: true }), 4], [matRival, 5]]) for (const k of ['body', 'gear', 'helmet', 'pants']) { const q = new T.Mesh(SK[k], mt); q.renderOrder = o; q.frustumCulled = false; rival3.add(q); }
  rival3.rotation.order = 'YXZ'; rival3.visible = false; scene.add(rival3);
  const boardGeo = (() => { const m = new Mdl(); m.box('#ffffff', 0.044, 0.007, 0.13, 0, 0.006, 0); for (const s of [-1, 1]) { m.box('#ffffff', 0.036, 0.007, 0.03, 0, 0.0095, s * 0.076, 0, s * -0.25); m.box('#39424f', 0.05, 0.012, 0.02, 0, 0.015, s * 0.035); } return m.geo(); })();
  const skBoard = instanced(boardGeo, 1400, true), ownBoard = new T.Mesh(boardGeo, new T.MeshLambertMaterial({ vertexColors: true, color: '#8a5cf0' }));
  ownBoard.matrixAutoUpdate = false; ownBoard.frustumCulled = false; ownBoard.visible = false; scene.add(ownBoard);
  const BOARDS = ['#8a5cf0', '#f0702c', '#12998a', '#20262f', '#e0559f', '#ffc41a'];
  const HELMETS = ['#20262f', '#f4f6f9', '#20262f', '#d8453a', '#2f6fd0', '#f4f6f9', '#3a4350', '#e9b522', '#8d4bc2'], PANTS = ['#2b3341', '#20252e', '#39465c', '#5a5f68', '#8a7a5e', '#2b3341', '#7d2f36', '#25507c'];
  const SG = summerGeos();
  const suHike = instanced(SG.hike, 1400, false), suRider = instanced(SG.rider, 1400, false), suBike = instanced(SG.bike, 1400, true);
  const carGeos = [carGeo()];
  R3.su = true; carGeos.push(carGeo()); R3.su = false;                          // v lete bez snehu na streche
  const BIKES = ['#d93a2b', '#2b7de0', '#ffc41a', '#2f8f5b', '#f4f6f9', '#ff7a1a', '#7a4fd6'];
  const cars = instanced(carGeos[0], 600, true);
  const cabins = { vlek: instanced(cabinGeo('vlek'), 500, false), sedacka: instanced(cabinGeo('sedacka'), 500, false), kabinka: instanced(cabinGeo('kabinka'), 500, false), kotva: instanced(cabinGeo('kotva'), 500, false) };
  const krytGeos = [cabinGeo('krytHore'), cabinGeo('krytDole')];
  const kryty = new T.InstancedMesh(krytGeos[0], new T.MeshLambertMaterial({ color: '#6fbfe6', transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false }), 500);
  kryty.frustumCulled = false; kryty.count = 0; kryty.renderOrder = 3;
  scene.add(kryty);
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
  const NSNOW = 4200, snowSeed = new Float32Array(NSNOW * 4);
  for (let i = 0; i < NSNOW * 4; i++) snowSeed[i] = Math.random();
  const snowPts = points(NSNOW, new T.PointsMaterial({ size: 0.2, map: dotTex, transparent: true, depthWrite: false, color: '#ffffff', sizeAttenuation: true }));
  for (let i = 0; i < NSNOW * 3; i++) snowPts.geometry.attributes.color.array[i] = 1;
  const NSTR = 1500, streaks = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, fog: false }));
  streaks.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(NSTR * 6), 3));
  streaks.frustumCulled = false; streaks.visible = false; streaks.renderOrder = 6;
  scene.add(streaks);
  /* dym a hmla z diel: obláčik rastie a redne, preto má každý svoju veľkosť a priehľadnosť */
  const NPUFF = 2400, puffPts = points(NPUFF, new T.PointsMaterial({ size: 1, map: dotTex, transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true }));
  puffPts.geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(NPUFF * 4), 4));
  puffPts.geometry.setAttribute('aSize', new T.BufferAttribute(new Float32Array(NPUFF), 1));
  puffPts.renderOrder = 5;
  puffPts.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('uniform float size;', 'uniform float size; attribute float aSize;').replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;'); };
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
    const key = worldKey() + ':' + evDay();
    if (key === R3.trackDay) return;
    const cont = R3.trackDay && R3.trackDay.split(':')[0] === String(worldKey());
    R3.trackDay = key;
    if (!cont || S.su) { wipeAll(1); return; }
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
    if (!R3.su) for (const [sx, sy, sz, st] of model.smoke || []) R3.smoke.push([x + sx * cr + sz * sr, y + sy, z - sx * sr + sz * cr, st]);
    return y;
  }

  /* ---------- Snowpark ---------- */

  /* Snehová prekážka, ktorá kopíruje svah: hf(p) je výška nad ním, p ide od p0 po p1. */
  function snowRamp(m, f, p0, p1, hf, w, ox, oz, mark) {
    const n = Math.max(3, Math.round((p1 - p0) * f.len / 0.035)), a = new T.Vector3(), b = new T.Vector3(), nn = new T.Vector3(), top = new T.Color('#fbfdff'), side = new T.Color('#dbe6f4'), dye = new T.Color('#2f78e6');
    const row = p => {
      const h = Math.max(0, hf(p)), x = f.x + f.ux * p * f.len, z = f.z + f.uz * p * f.len, sl = 0.03 + h * 0.55;
      return [-w - sl, -w, w, w + sl].map((l, i) => { const px = x + f.uz * l, pz = z - f.ux * l; return new T.Vector3(px - ox, hW(px, pz) + (i === 1 || i === 2 ? h + 0.004 : -0.03), pz - oz); });
    };
    const tri = (A, B, C, c) => {
      nn.crossVectors(a.subVectors(B, A), b.subVectors(C, A)).normalize();
      if (nn.y < 0 && c !== null) { const t = B; B = C; C = t; nn.negate(); }
      for (const q of [A, B, C]) { m.p.push(q.x, q.y, q.z); m.n.push(nn.x, nn.y, nn.z); m.c.push(c.r, c.g, c.b); m.k.push(c === dye ? 0 : K_SNOW, 0.5); }
    };
    const R = [];
    for (let i = 0; i <= n; i++) R.push(row(lerp(p0, p1, i / n)));
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const c = k !== 1 ? side : mark && (mark > 0 ? i === n - 1 : i === 0) ? dye : top;
      tri(R[i][k], R[i + 1][k], R[i + 1][k + 1], c); tri(R[i][k], R[i + 1][k + 1], R[i][k + 1], c);
    }
    /* zvislé čelo za odrazom; z oboch strán, aby nebolo vidno dovnútra */
    const E = R[n], face = (A, B, C) => { nn.crossVectors(a.subVectors(B, A), b.subVectors(C, A)).normalize(); for (const q of [A, B, C]) { m.p.push(q.x, q.y, q.z); m.n.push(f.ux, 0.2, f.uz); m.c.push(side.r, side.g, side.b); m.k.push(K_SNOW, 0.5); } };
    if (hf(p1) > 0.01) for (const [i, j, k] of [[0, 1, 2], [0, 2, 3], [0, 2, 1], [0, 3, 2]]) face(E[i], E[j], E[k]);
  }
  function parkGeo(b) {
    const m = new Mdl(), F = parkFeats(b), ox = b.x + 0.5, oz = b.y + 0.5, at = (f, p, l) => { const x = f.x + f.ux * p * f.len + f.uz * l, z = f.z + f.uz * p * f.len - f.ux * l; return [x - ox, hW(x, z), z - oz]; };
    for (const f of F) {
      if (f.k === 'k') {
        snowRamp(m, f, 0.12, PARK.lip, p => featTop(f, p), 0.13 + 0.02 * f.s, ox, oz, 1);
        snowRamp(m, f, 0.58, 1, p => featTop(f, p), 0.16 + 0.02 * f.s, ox, oz, -1);
        continue;
      }
      snowRamp(m, f, 0.1, 0.24, p => clamp((p - 0.12) / 0.12, 0, 1) * PARK.hRail * 0.85, 0.08, ox, oz, 0);
      const box = f.k === 'b', n = 6, col = ['#f0702c', '#8a5cf0', '#12998a'][f.i % 3];
      for (let i = 0; i < n; i++) {
        const p = at(f, lerp(0.25, 0.8, i / n), 0), q = at(f, lerp(0.25, 0.8, (i + 1) / n), 0), y = PARK.hRail - 0.006;
        if (box) {
          const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), rx = -Math.atan2(q[1] - p[1], Math.hypot(q[0] - p[0], q[2] - p[2]));
          const o = new T.Matrix4().compose(_p.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + y - 0.02, (p[2] + q[2]) / 2), _q.setFromEuler(new T.Euler(rx, f.h, 0, 'YXZ')), _s.set(0.1, 0.045, L + 0.004));
          m.add(G.box, i % 2 ? '#f4f6f9' : col, o);
        } else {
          m.tube(col, 0.009, p[0], p[1] + y, p[2], q[0], q[1] + y, q[2]);
          if (i % 2 === 0) m.tube('#39424f', 0.006, p[0], p[1] - 0.03, p[2], p[0], p[1] + y, p[2]);
        }
      }
    }
    /* vlajky pri vstupe a pri každom skoku */
    const flag = (f, p, l, col) => { const q = at(f, p, l), s = Math.sign(l); m.tube('#e8edf4', 0.006, q[0], q[1] - 0.04, q[2], q[0], q[1] + 0.42, q[2]); m.box(col, 0.085, 0.26, 0.005, q[0] + f.uz * 0.045 * s, q[1] + 0.28, q[2] - f.ux * 0.045 * s, f.h); };
    for (const s of [-1, 1]) flag(F[0], 0, s * 0.3, '#8a5cf0');
    for (const f of F) if (f.k === 'k') for (const s of [-1, 1]) { const q = at(f, PARK.lip, s * 0.21); m.tube('#f0702c', 0.005, q[0], q[1] - 0.03, q[2], q[0], q[1] + 0.13 + PARK.hKick[f.s], q[2]); }
    return m.geo();
  }
  function buildPark(b) {
    if (R3.su) return;                                                          // v lete ostane len lúka
    const o = new T.Mesh(parkGeo(b), S.buildings.some(q => q.type === 'svetlo' && b.ln.some(i => Math.hypot(q.x - i % W, q.y - Math.floor(i / W)) < 3)) ? matPark : matV);
    o.position.set(b.x + 0.5, 0, b.y + 0.5); o.userData.own = true;
    gStatic.add(o);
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
    const sag = l.type === 'vlek' ? 0.002 : 0.011;                                // lano sa medzi stĺpmi prevesí
    const yAt = d => {
      d = clamp(d, 0, len);
      let k = 1;
      while (k < sup.length - 1 && sup[k].d < d) k++;
      const a = sup[k - 1], b = sup[k], sp = b.d - a.d || 1, u = (d - a.d) / sp;
      return lerp(a.y, b.y, u) - sag * sp * sp * 4 * u * (1 - u);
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
        const n = l.type === 'vlek' ? 2 : 6;
        for (let q = 0; q < n; q++) {
          const f0 = q / n, f1 = (q + 1) / n, ya = P.yAt(lerp(s1.d, s0.d, f0)), yb = P.yAt(lerp(s1.d, s0.d, f1));
          for (const sg of [-1, 1]) m.tube(rope, 0.0095, lerp(x1, x, f0) + sg * px, ya, lerp(z1, z, f0) + sg * pz, lerp(x1, x, f1) + sg * px, yb, lerp(z1, z, f1) + sg * pz);
        }
      }
      if (k > 0 && k < P.sup.length - 1) {                                       // stĺp
        const tall = l.type !== 'vlek';
        m.tap('#7d8896', tall ? 0.052 : 0.03, x, s0.g - 0.3, s0.y + 0.03, z);
        if (tall) m.cyl('#a9a59d', 0.085, 0.12, x, s0.g - 0.02, z);                                    // betónová pätka
        const ar = SIDE * 1.18, hy = s0.y + 0.055;
        m.box('#4a5462', ar * 2, tall ? 0.045 : 0.03, tall ? 0.05 : 0.035, x, hy, z, P.yaw);
        if (tall) m.box('#4a5462', 0.035, 0.075, 0.06, x, hy - 0.05, z, P.yaw);
        for (const sg of [-1, 1]) {                                                                    // kladky pod lanom
          const cx = x + sg * px, cz = z + sg * pz, hl = tall ? 0.13 : 0.06, N1 = tall ? 4 : 2;
          m.box('#39424f', 0.02, 0.022, hl * 2, cx, s0.y + 0.012, cz, P.yaw);
          for (let q = 0; q < N1; q++) { const o = (q / (N1 - 1) - 0.5) * hl * 1.7; m.add(G.cyl, '#d9a23a', mat(cx + P.ux * o, s0.y - 0.018, cz + P.uz * o, 0.018, 0.018, 0.018, 0, P.yaw, Math.PI / 2)); }
          if (tall) m.box(SNOW, 0.05, 0.03, 0.06, cx, hy + 0.028, cz, P.yaw);
        }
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
    const x2 = l.x2 + 0.5, z2 = l.y2 + 0.5;
    /* modernizácia: kryt odpájacieho mechanizmu, rozbehový pás, počas prestavby autožeriav */
    const col = LIFT_TYPES[l.type].color, D = STATION[l.type];
    if (liftHas(l, 'odpoj')) for (const [x, z, sg] of [[P.ax, P.az, 1], [x2, z2, -1]]) {
      const cx = x + P.ux * 0.42 * sg, cz = z + P.uz * 0.42 * sg, y = hW(x, z) + D.cab;
      m.box('#59687a', 0.58, 0.16, 1.05, cx, y + 0.07, cz, P.yaw);
      m.box(col, 0.59, 0.05, 1.06, cx, y + 0.03, cz, P.yaw);
      m.box('#73849a', 0.4, 0.05, 0.98, cx, y + 0.17, cz, P.yaw);
      const lx = x + P.ux * 0.72 * sg, lz = z + P.uz * 0.72 * sg;
      m.tube('#59636f', 0.03, lx, hW(lx, lz) - 0.2, lz, lx, y, lz);
    }
    if (liftHas(l, 'pas')) {
      const x = P.ax + px + P.ux * 0.12, z = P.az + pz + P.uz * 0.12;
      m.box('#2f8a57', 0.3, 0.016, 0.62, x, hW(P.ax, P.az) + 0.06, z, P.yaw);
    }
    if (l.work && l.work.on) for (const [x, z] of [[P.ax, P.az], [x2, z2]]) {
      const cx = x - px * 4.4, cz = z - pz * 4.4, y = hW(cx, cz);
      m.box('#f0b323', 0.2, 0.1, 0.46, cx, y + 0.1, cz, P.yaw);
      m.box('#26303c', 0.21, 0.05, 0.42, cx, y + 0.035, cz, P.yaw);
      m.box('#f0b323', 0.12, 0.1, 0.12, cx + P.ux * 0.12, y + 0.19, cz + P.uz * 0.12, P.yaw);
      m.tube('#f0b323', 0.022, cx - P.ux * 0.1, y + 0.16, cz - P.uz * 0.1, x - px * 0.6, y + 1.35, z - pz * 0.6);
      m.tube('#26303c', 0.005, x - px * 0.6, y + 1.35, z - pz * 0.6, x - px * 0.6, y + 0.95, z - pz * 0.6);
      m.box('#26303c', 0.05, 0.05, 0.05, x - px * 0.6, y + 0.93, z - pz * 0.6);
    }
    const mesh = new T.Mesh(m.geo(), matV);
    mesh.userData.own = true;
    gLifts.add(mesh);
    const st = stationModel(l.type);
    for (const [x, z, ry] of [[P.ax, P.az, P.yaw], [x2, z2, P.yaw + Math.PI]]) {
      const y = hW(x, z), b = new T.Mesh(st.body, matV), wn = new T.Mesh(st.win, matWin);
      b.position.set(x, y, z); b.rotation.y = ry; wn.position.set(x, y, z); wn.rotation.y = ry;
      gLifts.add(b, wn);
      if (l.open) R3.lamps.push([x, y + STATION[l.type].h * 0.6, z]);
    }
    const bang = (x, z, mt) => { const s = new T.Sprite(mt); s.position.set(x, hW(x, z) + STATION[l.type].h + 0.7, z); s.scale.set(0.045, 0.045, 1); s.renderOrder = 5; gLifts.add(s); };
    if (!l._usable && !suIdle(l) && !(l.work && l.work.on)) bang(x2, z2, bangRed);
    if (l._broken > 0) bang(P.ax, P.az, bangOrange);
  }

  /* Trasa ratrakov: prejdú všetky otvorené zjazdovky dlaždicu po dlaždici. */
  function groomTour() {
    const seen = new Uint8Array(N), tour = [];
    for (let s0 = N - 1; s0 >= 0; s0--) {
      if (!openT[s0] || seen[s0] || parkT[s0]) continue;                         // skoky by ratrak zrovnal, tie upravujú ručne
      const stack = [s0];
      seen[s0] = 1; tour.push(s0);
      while (stack.length) {
        const c = stack[stack.length - 1], x = c % W, y = (c - x) / W;
        let nxt = -1;
        for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const n = ny * W + nx;
          if (openT[n] && !seen[n] && !parkT[n]) { nxt = n; break; }
        }
        if (nxt < 0) { stack.pop(); if (stack.length) tour.push(stack[stack.length - 1]); }
        else { seen[nxt] = 1; stack.push(nxt); tour.push(nxt); }
      }
    }
    return tour;
  }

  /* ---------- Veľké projekty ---------- */

  const gProj = new T.Group(), PT = 56, PZ = 12, pkCv = document.createElement('canvas');
  scene.add(gProj);
  pkCv.width = 16 * PT; pkCv.height = PZ * PT;
  const pkCtx = pkCv.getContext('2d'), pkTex = new T.CanvasTexture(pkCv), matPeak = new T.MeshBasicMaterial({ map: pkTex });
  pkTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const pmCv = document.createElement('canvas');
  pmCv.width = 16 * 12; pmCv.height = PZ * 12;
  const pmCtx = pmCv.getContext('2d'), pmTex = new T.CanvasTexture(pmCv);
  snowShade(matPeak, false, pmTex);
  let peakMesh = null, peakShadow = null;
  const peakOn = () => !!S.pj && S.pj.x != null;
  const PROJ_AT = {
    vrchol: v => { const K = peakSite(); return [[K.x + 1.1, PJ.z - 0.7], [K.bx + 2.1, K.bz + 1.6], [K.bx - 1.45, K.bz - 0.15]][v]; },
    vlak: v => [[14, 30.75], [11.6, 30.75], [11.6, 30.75]][v],
    kupele: v => [[33.3, 30.9], [35.5, 31.4], [31.6, 31.3]][v],
    dedina: v => [[22.4, 27.45], [29.5, 30.75], [16.9, 30.85]][v]
  };
  /* Vzdialenosť od zjazdoviek a lanovky na štíte; tam sa stromy nekreslia. */
  function nearPeak(x, z) {
    const K = peakSite();
    if (Math.hypot(x - K.bx, z - K.bz) < 2.1 || distSeg(x, z, K.x, PJ.z, K.bx, K.bz) < 0.7 || Math.hypot(x - K.x, z - PJ.z) < 1.5) return true;
    return K.paths.some((P, i) => (i < 2 || pN('vrchol') > 1 || (S.pj.w && S.pj.w.k === 'vrchol')) && P.some((q, j) => j % 2 === 0 && Math.hypot(q[0] - x, q[1] - z) < 0.95));
  }
  /* Miesta za cestou, kde stojí alebo sa stavia projekt. */
  const PROJ_AREA = { kupele: [[30.8, 29.8, 36.8, 33.6]], vlak: [[11, 29.6, 15.8, 31.8]], dedina: [[28.4, 29.8, 30.7, 31.9], [16.1, 30, 17.8, 32]] };
  function treeCut(x, z) {
    if (!S.pj) return false;
    if (z < 0) return peakOn() && nearPeak(x, z);
    for (const k in PROJ_AREA) if (pN(k) || (S.pj.w && S.pj.w.k === k)) for (const a of PROJ_AREA[k]) if (x > a[0] && x < a[2] && z > a[1] && z < a[3]) return true;
    return false;
  }

  /* Jemnejší kus terénu nad mapou, aby na ňom ležali zjazdovky zo štítu; hrubá sieť pod ním klesne. */
  function buildPeakGround() {
    const key = peakOn() ? worldKey() + ':' + S.pj.x : '';
    if (R3.pkKey !== key) {
      R3.pkKey = key; R3.pkLook = '';
      if (peakMesh) { gProj.remove(peakMesh); shadowMesh.remove(peakShadow); peakMesh.geometry.dispose(); peakMesh = null; }
      const X0 = key ? clamp(Math.round(S.pj.x) - 8, 0, W - 16) : -99, pa = outer.geometry.attributes.position;
      R3.pkX0 = X0;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), z = pa.getZ(i);
        if (z > 0) break;
        pa.setY(i, hW(x, z) - (key && x > X0 && x < X0 + 16 && z > -PZ && z < 0 ? 0.9 : 0));
      }
      pa.needsUpdate = true;
      if (key) {
        const q = 4, nx = 16 * q, nz = PZ * q, pos = [], uv = [], ind = [];
        for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
          const x = X0 + i / q, z = -PZ + j / q;
          let y = hW(x, z);
          if (i === 0 || i === nx) { const a = Math.floor(z), f = z - a; y = lerp(hW(x, a), hW(x, a + 1), f); }          // okraj lícuje s hrubou sieťou
          else if (j === 0) { const a = Math.floor(x), f = x - a; y = lerp(hW(a, z), hW(a + 1, z), f); }
          pos.push(x, y, z); uv.push(i / nx, 1 - j / nz);
        }
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; ind.push(a, c, b, b, c, d); }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ind); g.computeVertexNormals();
        peakMesh = new T.Mesh(g, matPeak); gProj.add(peakMesh);
        peakShadow = new T.Mesh(g, matShadow); peakShadow.receiveShadow = true; peakShadow.renderOrder = 3; shadowMesh.add(peakShadow);
      }
    }
    if (!key) return;
    const v = pN('vrchol'), dig = S.pj.w && S.pj.w.k === 'vrchol' && v < 2, look = [Math.round(S.snow), S.su ? 1 : 0, v, dig ? 1 : 0].join();
    if (R3.pkLook === look) return;
    R3.pkLook = look;
    /* podklad ako krajina okolo, len hustejší */
    const q = 6, w = 16 * q, h = PZ * q, img = pkCtx.createImageData(w, h), t = document.createElement('canvas');
    t.width = w; t.height = h;
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
      const x = R3.pkX0 + (i + 0.5) / q, z = -PZ + (j + 0.5) / q, ev = clamp(hW(x, z) / HS, 0, 1.3);
      const gx = (hW(x + 0.5, z) - hW(x - 0.5, z)) / HS, gy = (hW(x, z + 0.5) - hW(x, z - 0.5)) / HS;
      terrColor(ev, clamp(gx * 11 + (gy + 0.04) * 7.5, -1, 1), fbm(x * 0.21 + 40, z * 0.21, seed + 53) >= woodMin() && ev < treeTop() ? 1 : 0, vnoise(x * 1.9, z * 1.9, seed + 301), 0, clamp((ev - treeTop() - 0.02) * 4, 0, 1));
      img.data[o] = TC[0]; img.data[o + 1] = TC[1]; img.data[o + 2] = TC[2]; img.data[o + 3] = 255;
    }
    t.getContext('2d').putImageData(img, 0, 0);
    const c = pkCtx;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(t, 0, 0, pkCv.width, pkCv.height);
    const P = peakSite().paths, line = i => { c.beginPath(); P[i].forEach((p, k) => c[k ? 'lineTo' : 'moveTo']((p[0] - R3.pkX0) * PT, (p[1] + PZ) * PT)); };
    pmCtx.fillStyle = '#000'; pmCtx.fillRect(0, 0, pmCv.width, pmCv.height); pmCtx.lineCap = 'round'; pmCtx.lineJoin = 'round';
    c.lineCap = 'round'; c.lineJoin = 'round';
    const runs = [0, 1, 2].filter(i => i < 2 ? v || dig : v > 1 || (dig && v === 1)), raw = i => !(v > 1 || (v && i < 2));
    for (const i of runs) {                                                       // pás bez skaly, k okraju sa stráca
      pmCtx.beginPath(); P[i].forEach((p, k) => pmCtx[k ? 'lineTo' : 'moveTo']((p[0] - R3.pkX0) * 12, (p[1] + PZ) * 12));
      for (const [w, col] of [[2.6, 'rgba(255,255,255,.35)'], [2.1, 'rgba(255,255,255,.5)'], [1.6, '#fff']]) { pmCtx.lineWidth = 12 * w; pmCtx.strokeStyle = col; pmCtx.stroke(); }
    }
    pmTex.needsUpdate = true;
    for (const i of runs) { line(i); c.strokeStyle = raw(i) ? '#9a7a55' : DIFFC[i]; c.lineWidth = PT * 1.02; c.stroke(); }
    for (const i of runs) { line(i); c.strokeStyle = raw(i) ? '#b59a78' : S.su ? '#a9d077' : '#ffffff'; c.lineWidth = PT * 0.92; c.stroke(); }
    pkTex.needsUpdate = true;
  }

  /* Modely projektov; kľúč v spoločnej zásobárni, aby sa v lete poskladali bez snehu. */
  function projModel(id) {
    const key = 'pj' + id;
    if (models[key]) return models[key];
    const m = new Mdl(), wm = new Mdl(), lm = new Mdl(), smoke = [];
    const rowWin = (w, h, d, x0, z0, ys, n, ww, hh, fc) => { for (const y of ys) for (let q = 0; q < n; q++) { const x = x0 + (q - (n - 1) / 2) * (w / n); wm.box(0, ww, hh, 0.012, x, y, z0 + d / 2 + 0.004); frame(m, ww, hh, x, y, z0 + d / 2 + 0.008, fc, 0); } };
    const flag = (x, z, h, col) => { m.cyl('#d5dbe4', 0.01, h, x, h / 2, z); m.box(col, 0.2, 0.12, 0.008, x + 0.11, h - 0.08, z); };
    if (id === 'horn') {                                                          // skalný štít s dvojkrížom
      for (const [x, z, r, h, c] of [[0, 0, 1.25, 1.7, '#8a90a0'], [-0.8, 0.25, 0.85, 1, '#7b8192'], [0.9, 0.2, 0.8, 0.85, '#959bab'], [0.35, -0.6, 0.9, 1.15, '#81879a']]) {
        m.cone(c, r, h + 0.5, x, -0.5, z);
        m.cone(R3.su ? '#a4a9b6' : SNOW, r * 0.5, (h + 0.5) * 0.44, x + 0.01, h - (h + 0.5) * 0.41, z + 0.015);
      }
      const y = 1.66;
      m.box('#6b4329', 0.045, 0.62, 0.045, 0, y + 0.28, 0); m.box('#6b4329', 0.34, 0.04, 0.04, 0, y + 0.38, 0); m.box('#6b4329', 0.24, 0.04, 0.04, 0, y + 0.5, 0);
    } else if (id === 'chata') {
      const rh = house(m, wm, 1.05, 0.42, 0.62, '#8a5a3a', '#4b3024');
      m.box('#5a3a2a', 0.13, 0.25, 0.012, 0, 0.125, 0.314);
      m.box('#a5784f', 1.5, 0.05, 0.62, 0, 0.03, 0.62); m.box('#8e8478', 1.46, 0.5, 0.56, 0, -0.24, 0.62);
      for (let q = 0; q < 7; q++) m.box('#6b4329', 0.02, 0.13, 0.02, -0.73 + q * 0.243, 0.11, 0.92);
      m.box('#6b4329', 1.5, 0.02, 0.025, 0, 0.18, 0.92);
      for (const x of [-0.48, 0, 0.48]) { m.box('#c79a63', 0.26, 0.012, 0.12, x, 0.15, 0.68); m.box('#6b4329', 0.03, 0.1, 0.03, x, 0.1, 0.68); m.box('#c79a63', 0.26, 0.012, 0.05, x, 0.1, 0.8); m.cyl('#39424f', 0.006, 0.36, x, 0.3, 0.68); m.cone(x ? '#d93a2b' : '#ffc41a', 0.17, 0.09, x, 0.42, 0.68); }
      chimney(m, 0.3, 0.42 + rh * 0.35, -0.12, smoke);
      flag(-0.68, 0.36, 0.8, '#14a9ba');
      lm.box(0, 0.04, 0.05, 0.03, 0.12, 0.28, 0.33);
    } else if (id === 'stavba') {                                                 // stavenisko: žeriav, bunka, hlina, ohrada
      m.cyl('#f0b323', 0.03, 1.7, 0.35, 0.85, -0.15); m.box('#f0b323', 1.35, 0.04, 0.04, 0.08, 1.68, -0.15); m.box('#59636f', 0.16, 0.12, 0.1, 0.66, 1.62, -0.15);
      m.tube('#26303c', 0.005, -0.42, 1.68, -0.15, -0.42, 0.75, -0.15); m.box('#c79a63', 0.22, 0.03, 0.14, -0.42, 0.72, -0.15);
      m.tube('#f0b323', 0.01, 0.35, 1.9, -0.15, -0.5, 1.7, -0.15); m.tube('#f0b323', 0.01, 0.35, 1.9, -0.15, 0.68, 1.7, -0.15); m.cyl('#f0b323', 0.02, 0.24, 0.35, 1.8, -0.15);
      m.box('#8e8478', 0.34, 0.3, 0.34, 0.35, -0.08, -0.15);
      m.box('#2f6fd0', 0.36, 0.2, 0.18, -0.3, 0.1, 0.3); wm.box(0, 0.1, 0.07, 0.012, -0.36, 0.12, 0.394);
      m.cone('#7a5c40', 0.26, 0.18, 0.18, -0.02, 0.28); m.cone('#8a6a4a', 0.18, 0.13, 0.42, -0.02, 0.2);
      m.box('#aeb6c2', 0.5, 0.16, 0.3, -0.22, 0.06, -0.2); m.box('#c9cfd9', 0.06, 0.3, 0.3, -0.44, 0.13, -0.2);
      for (let q = 0; q < 9; q++) { const x = -0.64 + q * 0.16; m.box('#e9edf3', 0.012, 0.12, 0.012, x, 0.06, 0.5); if (q) m.box(q % 2 ? '#ff7a1a' : '#ffffff', 0.16, 0.035, 0.008, x - 0.08, 0.1, 0.5); }
      lm.box(0, 0.035, 0.035, 0.035, 0.35, 1.94, -0.15);
    } else if (id === 'trat') {                                                   // trať od západu, súradnice sú na mape
      m.box('#6f6a68', 39.4, 0.05, 0.3, -4.3, 0.005, 0);
      for (let x = -23.9; x < 15.3; x += 0.21) m.box('#4d3a2e', 0.055, 0.02, 0.24, x, 0.036, 0);
      for (const z of [-0.075, 0.075]) m.box('#aab2be', 39.2, 0.02, 0.014, -4.3, 0.055, z);
      m.box('#7b8491', 39.2, 0.014, 0.022, -4.3, 0.052, 0);                       // ozubnica v strede
      m.box('#c9302a', 0.05, 0.14, 0.24, 15.36, 0.1, 0); m.box('#ffffff', 0.054, 0.03, 0.24, 15.36, 0.12, 0);
      for (let q = 0; q < 13; q++) { const x = 14.6 - q * 3; m.cyl('#59636f', 0.014, 0.52, x, 0.26, -0.22); m.tube('#59636f', 0.008, x, 0.5, -0.22, x, 0.5, 0.02); }
      m.box('#26303c', 38.8, 0.006, 0.006, -4.4, 0.49, 0);
      /* portál tunela */
      m.sph(R3.su ? '#6f9a55' : '#e8eef6', 1.5, -21.2, -0.1, -0.1, 0.72); m.sph(R3.su ? '#648d4c' : '#eef3f9', 1.25, -22.6, -0.1, 0.5, 0.8);
      m.box('#8e8478', 0.2, 0.86, 0.95, -19.95, 0.42, 0); m.box('#14171c', 0.02, 0.56, 0.42, -19.84, 0.32, 0); m.box('#a8a094', 0.24, 0.07, 1.05, -19.95, 0.88, 0);
    } else if (id === 'stanica') {
      m.box('#aeb6c2', 3.1, 0.08, 0.26, -0.1, 0.03, -0.42); m.box('#ffc41a', 3.1, 0.006, 0.02, -0.1, 0.073, -0.53);
      const w = 1.25, h = 0.42, d = 0.5;
      m.box('#8e8478', w + 0.04, 0.5, d + 0.04, 0, -0.22, 0.05); m.box('#f1e3c4', w, h, d, 0, h / 2, 0.05);
      m.prism('#8c3b2e', d + 0.16, 0.26, w + 0.16, 0, h, 0.05, Math.PI / 2); m.prism(SNOW, (d + 0.16) * 0.9, 0.235, w + 0.1, 0, h + 0.035, 0.05, Math.PI / 2);
      m.box('#f1e3c4', 0.36, 0.72, 0.36, 0, 0.36, 0.02); m.pyr('#8c3b2e', 0.32, 0.3, 0, 0.72, 0.02); m.pyr(SNOW, 0.22, 0.2, 0, 0.82, 0.02);
      for (const sg of [-1, 1]) { const z = sg < 0 ? -0.206 : 0.306; for (const x of [-0.44, 0.44]) { wm.box(0, 0.2, 0.18, 0.012, x, 0.22, z); frame(m, 0.2, 0.18, x, 0.22, z + sg * 0.004, '#6b4329', 0); } }
      m.cyl('#ffffff', 0.075, 0.016, 0, 0.58, -0.164, Math.PI / 2); m.box('#1d2530', 0.01, 0.05, 0.01, 0, 0.6, -0.176); m.box('#1d2530', 0.04, 0.01, 0.01, 0.018, 0.58, -0.176);
      m.cyl('#ffffff', 0.075, 0.016, 0, 0.58, 0.204, Math.PI / 2); m.box('#1d2530', 0.01, 0.05, 0.01, 0, 0.6, 0.216); m.box('#1d2530', 0.04, 0.01, 0.01, 0.018, 0.58, 0.216);
      m.box('#5a3a2a', 0.14, 0.26, 0.012, 0, 0.13, 0.306); m.box('#5a3a2a', 0.14, 0.26, 0.012, 0, 0.13, -0.166);
      for (const x of [-1.35, -0.85, 0.85, 1.3]) m.cyl('#59636f', 0.016, 0.42, x, 0.26, -0.36);                                                // prístrešok
      for (const x of [-1.1, 1.08]) { m.box('#8c3b2e', 0.72, 0.03, 0.34, x, 0.48, -0.38); m.box(SNOW, 0.7, 0.03, 0.32, x, 0.508, -0.38); }
      m.box('#1f5fb8', 0.5, 0.1, 0.02, -1.1, 0.4, -0.53); m.box('#ffffff', 0.4, 0.02, 0.024, -1.1, 0.4, -0.53);
      for (const x of [-0.5, 0.5]) lm.box(0, 0.05, 0.03, 0.05, x * 2.1, 0.45, -0.38);
      lm.box(0, 0.05, 0.05, 0.03, 0, 0.34, 0.32);
    } else if (id === 'vagon' || id === 'rusen') {
      const L = 0.86, w = 0.2, h = 0.24;
      m.box('#26303c', L - 0.06, 0.05, w * 0.8, 0, 0.09, 0); m.box('#d93a2b', L, h * 0.5, w, 0, 0.12 + h * 0.25, 0); m.box('#f6f2ea', L, h * 0.5, w, 0, 0.12 + h * 0.75, 0);
      m.box('#d5dbe4', L - 0.04, 0.035, w - 0.03, 0, 0.12 + h + 0.015, 0); m.box(SNOW, L - 0.08, 0.02, w - 0.06, 0, 0.12 + h + 0.04, 0); m.box('#ffc41a', L + 0.004, 0.014, w + 0.004, 0, 0.12 + h * 0.5, 0);
      for (const x of [-0.27, 0.27]) for (const z of [-0.07, 0.07]) m.cyl('#14171c', 0.035, 0.02, x, 0.09, z, Math.PI / 2);
      for (const sz of [-1, 1]) for (let q = 0; q < 6; q++) wm.box(0, 0.095, 0.075, 0.008, -0.32 + q * 0.128, 0.12 + h * 0.76, sz * (w / 2 + 0.003));
      if (id === 'rusen') { m.box('#d93a2b', 0.05, h * 0.62, w * 0.94, L / 2 + 0.02, 0.12 + h * 0.31, 0); wm.box(0, 0.008, 0.08, w * 0.72, L / 2 + 0.004, 0.12 + h * 0.8, 0); m.tube('#39424f', 0.008, -0.1, 0.4, 0, 0.02, 0.485, 0); m.tube('#39424f', 0.008, 0.02, 0.485, 0, 0.12, 0.42, 0); for (const z of [-0.06, 0.06]) lm.box(0, 0.012, 0.03, 0.03, L / 2 + 0.05, 0.17, z); }
    } else if (id === 'bazen') {                                                  // tri bazény a sklenená hala
      m.box('#c9c2b4', 3.0, 0.05, 1.05, 0, 0.02, -0.5);
      for (const [x, w, d] of [[-0.95, 0.85, 0.7], [0.1, 0.95, 0.75], [1.0, 0.62, 0.55]]) {
        m.box('#eef1f5', w + 0.1, 0.06, d + 0.1, x, 0.045, -0.5); m.box('#2fb7cf', w, 0.012, d, x, 0.075, -0.5); m.box('#7fe0ea', w * 0.6, 0.004, d * 0.12, x - w * 0.08, 0.083, -0.62); m.box('#7fe0ea', w * 0.4, 0.004, d * 0.1, x + w * 0.12, 0.083, -0.36);
        for (let q = 0; q < 5; q++) { const a = hash2(q, Math.round(x * 10), 7), b = hash2(q, Math.round(x * 10), 9); m.sph(['#e8b98f', '#c98f63', '#f0caa4'][q % 3], 0.027, x + (a - 0.5) * w * 0.8, 0.1, -0.5 + (b - 0.5) * d * 0.75); m.sph(['#3a2a1c', '#20262f', '#d8453a'][q % 3], 0.024, x + (a - 0.5) * w * 0.8, 0.114, -0.5 + (b - 0.5) * d * 0.75 + 0.006); }
        for (let q = 0; q < 3; q++) smoke.push([x + (q - 1) * w * 0.3, 0.02, -0.5 + (q % 2 ? 0.12 : -0.12), 1]);
      }
      const w = 2.3, h = 0.42, d = 0.7, z = 0.5;
      m.box('#8e8478', w + 0.04, 0.5, d + 0.04, 0, -0.22, z); m.box('#d9d2c4', w, h, d, 0, h / 2, z);
      m.box('#3f6f8c', w + 0.16, 0.05, d + 0.16, 0, h + 0.02, z); m.box(SNOW, w + 0.1, 0.05, d + 0.1, 0, h + 0.06, z);
      for (let q = 0; q < 9; q++) { const x = -1.02 + q * 0.255; if (q === 4) continue; wm.box(0, 0.2, 0.3, 0.012, x, 0.21, z - d / 2 - 0.004); wm.box(0, 0.2, 0.3, 0.012, x, 0.21, z + d / 2 + 0.004); }
      m.box('#5a3a2a', 0.18, 0.28, 0.012, 0, 0.14, z - d / 2 - 0.004);
      m.sph('#8fd3e2', 0.36, 0, h + 0.05, z, 0.6); m.cyl('#3f6f8c', 0.37, 0.03, 0, h + 0.07, z);
      lm.box(0, 0.05, 0.04, 0.03, -0.18, 0.34, z - d / 2 - 0.02); lm.box(0, 0.05, 0.04, 0.03, 0.18, 0.34, z - d / 2 - 0.02);
    } else if (id === 'kupelhotel') {
      const w = 1.35, h = 0.96, d = 0.66;
      m.box('#8e8478', w + 0.04, 0.6, d + 0.04, 0, -0.28, 0); m.box('#f3ead9', w, h, d, 0, h / 2, 0); m.box('#d9b98a', w + 0.02, 0.05, d + 0.02, 0, 0.32, 0);
      m.box('#f3ead9', 0.4, h + 0.24, d + 0.12, 0, (h + 0.24) / 2, 0); m.pyr('#3f6f8c', 0.37, 0.34, 0, h + 0.24, 0); m.pyr(SNOW, 0.26, 0.24, 0, h + 0.35, 0);
      for (const sx of [-1, 1]) { m.prism('#3f6f8c', d + 0.12, 0.26, 0.56, sx * 0.44, h, 0, Math.PI / 2); m.prism(SNOW, (d + 0.12) * 0.9, 0.235, 0.52, sx * 0.44, h + 0.035, 0, Math.PI / 2); }
      for (const sg of [-1, 1]) for (const y of [0.18, 0.48, 0.78]) for (const x of [-0.56, -0.33, 0.33, 0.56]) { wm.box(0, 0.12, 0.15, 0.012, x, y, sg * (d / 2 + 0.004)); if (sg < 0) frame(m, 0.12, 0.15, x, y, -d / 2 - 0.008, '#ffffff', 0); }
      for (const sg of [-1, 1]) for (const y of [0.5, 0.8, 1.05]) wm.box(0, 0.16, 0.16, 0.012, 0, y, sg * (d / 2 + 0.064));
      m.box('#5a3a2a', 0.2, 0.26, 0.012, 0, 0.13, -d / 2 - 0.066); m.box('#3f6f8c', 0.5, 0.03, 0.24, 0, 0.31, -d / 2 - 0.16); for (const x of [-0.22, 0.22]) m.cyl('#ffffff', 0.016, 0.3, x, 0.15, -d / 2 - 0.26);
      for (const y of [0.4, 0.7]) for (const sx of [-1, 1]) { m.box('#ffffff', 0.46, 0.016, 0.09, sx * 0.445, y, -d / 2 - 0.045); m.box('#c7ccd6', 0.46, 0.06, 0.01, sx * 0.445, y + 0.04, -d / 2 - 0.09); }
      flag(-0.85, -0.42, 0.7, '#2b7de0'); flag(0.75, -0.42, 0.7, '#ffffff');
      lm.box(0, 0.05, 0.04, 0.03, -0.14, 0.26, -d / 2 - 0.08); lm.box(0, 0.05, 0.04, 0.03, 0.14, 0.26, -d / 2 - 0.08);
    } else if (id === 'sauny') {
      house(m, wm, 0.62, 0.32, 0.5, '#8a5a3a', '#4b3024', 0, 0.35); chimney(m, 0.16, 0.42, 0.25, smoke);
      for (const [x, z] of [[-0.42, -0.38], [0.1, -0.42]]) { m.cyl('#a5784f', 0.15, 0.4, x, 0.17, z, Math.PI / 2); m.cyl('#6b4329', 0.153, 0.02, x, 0.17, z - 0.1, Math.PI / 2); m.cyl('#6b4329', 0.153, 0.02, x, 0.17, z + 0.1, Math.PI / 2); m.box('#5a3a2a', 0.09, 0.17, 0.01, x, 0.13, z - 0.203); m.cyl('#39424f', 0.018, 0.14, x, 0.37, z + 0.1); smoke.push([x, 0.46, z + 0.1, 1]); m.box('#59636f', 0.26, 0.05, 0.3, x, 0.02, z); }
      m.cyl('#a5784f', 0.13, 0.13, 0.46, 0.065, -0.3); m.cyl('#2fb7cf', 0.115, 0.01, 0.46, 0.13, -0.3);       // kaďa so studenou vodou
      lm.box(0, 0.04, 0.05, 0.03, 0, 0.26, 0.08);
    } else if (id === 'stanok') {
      for (const x of [-0.13, 0.13]) for (const z of [-0.08, 0.08]) m.box('#6b4329', 0.018, 0.3, 0.018, x, 0.15, z);
      m.box('#a5784f', 0.29, 0.12, 0.2, 0, 0.06, 0); m.box('#c79a63', 0.31, 0.014, 0.23, 0, 0.126, 0);
      for (let q = 0; q < 6; q++) m.box(q % 2 ? '#ffffff' : '#d93a2b', 0.056, 0.012, 0.3, -0.14 + q * 0.056, 0.31, 0, 0, 0.12);
      m.box(SNOW, 0.3, 0.018, 0.2, 0, 0.332, -0.05, 0, 0.12);
      for (let q = 0; q < 4; q++) m.sph(['#d8453a', '#ffc41a', '#2f8a57', '#d8453a'][q], 0.02, -0.09 + q * 0.06, 0.145, 0.05);
      lm.box(0, 0.2, 0.012, 0.012, 0, 0.272, 0.09);
    } else if (id === 'lampa2') {
      m.cyl('#2a3442', 0.011, 0.36, 0, 0.18, 0); m.cyl('#2a3442', 0.03, 0.02, 0, 0.01, 0); m.cone('#2a3442', 0.04, 0.03, 0, 0.41, 0); lm.sph(0, 0.028, 0, 0.385, 0);
    } else if (id === 'klzisko') {
      const ic = R3.su ? '#c96a4a' : '#d3ecf8';
      m.box('#8e97a5', 1.7, 0.3, 1.02, 0, -0.11, 0); m.box(ic, 1.6, 0.014, 0.92, 0, 0.045, 0);
      m.box('#d93a2b', 0.016, 0.004, 0.92, 0, 0.054, 0); for (const x of [-0.5, 0.5]) m.box(R3.su ? '#ffffff' : '#2b7de0', 0.016, 0.004, 0.92, x, 0.054, 0);
      for (const z of [-0.47, 0.47]) { m.box('#ffffff', 1.66, 0.09, 0.02, 0, 0.09, z); m.box('#ffc41a', 1.66, 0.014, 0.024, 0, 0.055, z); } for (const x of [-0.82, 0.82]) { m.box('#ffffff', 0.02, 0.09, 0.95, x, 0.09, 0); m.box('#ffc41a', 0.024, 0.014, 0.95, x, 0.055, 0); }
      for (const x of [-0.82, 0.82]) for (const z of [-0.47, 0.47]) { m.cyl('#39424f', 0.012, 0.62, x, 0.31, z); lm.sph(0, 0.024, x, 0.63, z); }
      for (const z of [-0.47, 0.47]) for (let q = 1; q < 8; q++) { const f = q / 8, x = -0.82 + f * 1.64, y = 0.6 - Math.sin(Math.PI * f) * 0.13; lm.sph(0, 0.012, x, y, z); }
      if (R3.su) for (const x of [-0.7, 0.7]) { m.cyl('#39424f', 0.012, 0.36, x, 0.2, 0); m.box('#ffffff', 0.012, 0.1, 0.15, x * 0.98, 0.37, 0); m.cyl('#ff7a1a', 0.035, 0.008, x * 0.92, 0.33, 0); }
    } else if (id === 'korculiar') {
      m.box('#2b3341', 0.03, 0.055, 0.03, 0, 0.03, 0); m.box('#2f6fd0', 0.045, 0.06, 0.035, 0, 0.085, 0); m.sph('#e8b98f', 0.018, 0, 0.133, 0); m.sph('#d8453a', 0.017, 0, 0.142, -0.003);
      m.box('#2f6fd0', 0.012, 0.012, 0.06, -0.03, 0.09, 0.025); m.box('#2f6fd0', 0.012, 0.012, 0.06, 0.03, 0.09, -0.025);
    } else if (id === 'kulturak') {
      const w = 1.1, h = 0.52, d = 0.62;
      m.box('#8e8478', w + 0.04, 0.5, d + 0.04, 0, -0.22, 0); m.box('#efe3cd', w, h, d, 0, h / 2, 0);
      m.prism('#4c5564', w + 0.14, 0.34, d + 0.14, 0, h, 0); m.prism(SNOW, (w + 0.14) * 0.9, 0.31, d + 0.09, 0, h + 0.045, 0);
      for (const sg of [-1, 1]) { const z = sg * (d / 2 + 0.004); for (const x of [-0.4, 0.4]) { wm.box(0, 0.16, 0.26, 0.012, x, 0.25, z); frame(m, 0.16, 0.26, x, 0.25, z + sg * 0.004, '#ffffff', 0); } wm.sph(0, 0.08, 0, h + 0.13, z * 0.98 + sg * 0.03, 1); }
      for (const x of [-0.22, -0.075, 0.075, 0.22]) m.cyl('#ffffff', 0.02, 0.42, x, 0.21, -d / 2 - 0.14);
      m.box('#4c5564', 0.56, 0.035, 0.22, 0, 0.44, -d / 2 - 0.1); m.box(SNOW, 0.54, 0.02, 0.2, 0, 0.468, -d / 2 - 0.1); m.box('#5a3a2a', 0.2, 0.3, 0.012, 0, 0.15, -d / 2 - 0.004); m.box('#c9c2b4', 0.6, 0.04, 0.28, 0, 0.01, -d / 2 - 0.13);
      m.box('#d93a2b', 0.09, 0.3, 0.01, -0.22, 0.28, -d / 2 - 0.165); m.box('#ffc41a', 0.09, 0.3, 0.01, 0.22, 0.28, -d / 2 - 0.165);
      flag(-0.7, -0.4, 0.75, '#d93a2b'); flag(0.6, -0.4, 0.75, '#ffc41a');
      lm.box(0, 0.05, 0.04, 0.03, 0, 0.39, -d / 2 - 0.15);
    }
    return (models[key] = { body: m.geo(), win: wm.p.length ? wm.geo() : null, lamp: lm.p.length ? lm.geo() : null, smoke });
  }
  /* Postaví model projektu aj so svietiacimi časťami; glow = body, kde večer žiari lampa. */
  function placeProj(id, x, z, ry, glow, y) {
    const M = projModel(id);
    y = place(M, x, z, ry || 0, y);
    if (M.lamp) { const lm = new T.Mesh(M.lamp, matLamp); lm.position.set(x, y, z); lm.rotation.y = ry || 0; gStatic.add(lm); }
    for (const g of glow || []) R3.lamps.push([x + g[0], y + g[1], z + g[2]]);
    return y;
  }
  function buildProjects() {
    buildPeakGround();
    R3.train = []; R3.skaters = []; R3.peakOn = false;
    if (!S.pj) return;
    const v = pN('vrchol'), a = pN('vlak'), k = pN('kupele'), d = pN('dedina'), w = S.pj.w;
    if (peakOn()) {
      const K = peakSite(), hx = K.bx + 0.35, hz = K.bz - 1.75;
      placeProj('horn', hx, hz, 0, [], hW(hx, hz) - 0.25);
      if (v) {
        R3.peakOn = true;
        queueGeom(peakLift).fences = [];
        buildLift(peakLift);
        if (v > 1) for (const f of [12, 24, 36]) {
          const p = K.paths[2][f], x = p[0] + 0.75, z = p[1], M = buildingModel('delo'), y = place(M, x, z, -Math.PI / 2, hW(x, z));
          if (M.spray) R3.spray.push([x - M.spray[2], y + M.spray[1], z, -Math.PI / 2]);
        }
        if (v > 2) placeProj('chata', K.bx - 1.45, K.bz - 0.15, 0, [[0, 0.3, 0.5]]);
      }
    }
    if (a) {
      placeProj('trat', 0, 30.15, 0, [], hW(8, 30.15));
      placeProj('stanica', 13.9, 30.85, 0, [[-1.05, 0.45, -0.38], [1.05, 0.45, -0.38], [0, 0.34, 0.32]]);
      for (let t = 0; t < 3; t++) for (let i = 0; i < 2 + Math.min(1, a - 1); i++) {
        if (t >= (a > 1 ? 2 : 1)) break;
        const M = projModel(i ? 'vagon' : 'rusen'), g = new T.Group();
        g.add(new T.Mesh(M.body, matV), new T.Mesh(M.win, matWin));
        if (M.lamp) g.add(new T.Mesh(M.lamp, matLamp));
        gStatic.add(g);
        R3.train.push({ g, t, i, n: a > 1 ? 2 : 1 });
      }
    }
    if (k) {
      placeProj('bazen', 33.3, 31.15, Math.PI, [[-0.18, 0.34, -0.1], [0.18, 0.34, -0.1], [0.95, 0.12, 0.5], [-0.1, 0.12, 0.5], [-1, 0.12, 0.5]], hW(33.3, 30.6) + 0.02);
      if (k > 1) placeProj('kupelhotel', 35.85, 31.1, Math.PI, [[0, 0.3, 0.45]]);
      if (k > 2) placeProj('sauny', 31.2, 31.35, Math.PI, [[0, 0.26, -0.05]]);
    }
    if (d) {
      for (const x of [20.7, 21.7, 22.75, 23.8, 24.6]) placeProj('lampa2', x, 27.72, 0, [[0, 0.39, 0]]);
      for (const x of [21.2, 22.25, 24.2]) placeProj('stanok', x, 27.2, 0, [[0, 0.28, 0.1]]);
      if (d > 1) {
        const y = placeProj('klzisko', 29.5, 30.8, 0, [[-0.82, 0.62, -0.47], [0.82, 0.62, -0.47], [-0.82, 0.62, 0.47], [0.82, 0.62, 0.47]]);
        for (const x of [28.95, 29.5, 30.05]) placeProj('stanok', x, 29.98, 0, [[0, 0.28, 0.1]]);
        if (!S.su) for (let i = 0; i < 7; i++) { const s = new T.Mesh(projModel('korculiar').body, matV); gStatic.add(s); R3.skaters.push({ s, i, y: y + 0.052 }); }
      }
      if (d > 2) placeProj('kulturak', 16.9, 30.75, Math.PI, [[0, 0.39, 0.45]]);
    }
    if (w && !(w.k === 'vrchol' && !peakOn())) { const [x, z] = PROJ_AT[w.k](pN(w.k)); placeProj('stavba', x, z, 0, [[0.35, 1.94, -0.15]]); }
  }
  /* Vlak jazdí podľa hodín: príde z tunela, postojí v stanici a odíde. Korčuliari krúžia po ľade. */
  function updateProjects() {
    const T0 = 80;
    for (const c of R3.train || []) {
      const p = (((S.clock + c.t * T0 / c.n) % T0) / T0) * 1, run = 34.6, e = f => 1 - Math.pow(1 - clamp(f, 0, 1), 2.2);
      const x0 = p < 0.24 ? -run * (1 - e(p / 0.24)) : p < (c.n > 1 ? 0.42 : 0.6) ? 0 : -run * Math.pow(clamp((p - (c.n > 1 ? 0.42 : 0.6)) / 0.24, 0, 1), 2.2);
      const x = 14.75 + x0 - c.i * 0.9;
      c.g.visible = x > -19.4;
      c.g.position.set(x, hW(8, 30.15) + 0.0, 30.15);
    }
    for (const k of R3.skaters || []) {
      const f = animT * (0.42 + 0.09 * (k.i % 4)) + k.i * 0.9, r = 0.62 + 0.36 * ((k.i * 0.37) % 1), x = Math.cos(f) * 0.72 * r, z = Math.sin(f) * 0.38 * r;
      k.s.position.set(29.5 + x, k.y, 30.8 + z); k.s.rotation.set(0, Math.atan2(-Math.sin(f) * 0.72, Math.cos(f) * 0.38), Math.sin(f * 7) * 0.12);
      k.s.visible = S.clock > 540;
    }
  }
  /* Klik na stavbu projektu otvorí jeho kartu. */
  window.pickProj3D = function (ev) {
    const r = cv.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, f = r.height / 2 / Math.tan(camera.fov * Math.PI / 360), at = [];
    if (pN('vrchol')) { const K = peakSite(); at.push(['vrchol', K.x, PJ.z, 0.9, 0.5], ['vrchol', K.bx, K.bz, 0.9, 0.6], ['vrchol', K.bx + 0.35, K.bz - 1.75, 1.9, 1]); if (pN('vrchol') > 2) at.push(['vrchol', K.bx - 1.45, K.bz - 0.15, 0.7, 0.7]); }
    if (pN('vlak')) at.push(['vlak', 13.9, 30.7, 0.8, 1.2]);
    if (pN('kupele')) { at.push(['kupele', 33.3, 31, 0.5, 1.5]); if (pN('kupele') > 1) at.push(['kupele', 35.85, 31.1, 1.2, 0.8]); if (pN('kupele') > 2) at.push(['kupele', 31.2, 31.35, 0.5, 0.6]); }
    if (pN('dedina') > 1) at.push(['dedina', 29.5, 30.8, 0.5, 0.9]);
    if (pN('dedina') > 2) at.push(['dedina', 16.9, 30.9, 0.9, 0.7]);
    const w = S.pj && S.pj.w;
    if (w) { const [x, z] = PROJ_AT[w.k](pN(w.k)); at.push([w.k, x, z, 1.6, 0.6]); }
    let best = null, bd = 1;
    for (const [k, x, z, h, wd] of at) {
      const y = hW(x, z) + h / 2;
      _v.set(x, y, z).project(camera);
      if (_v.z > 1 || _v.z < -1) continue;
      const px = f / Math.max(0.5, _p.set(x, y, z).distanceTo(camera.position)), d = Math.max(Math.abs((_v.x + 1) / 2 * r.width - mx) / (wd * px), Math.abs((1 - _v.y) / 2 * r.height - my) / (Math.max(h, wd) * 0.55 * px));
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };

  window.build3D = function () {
    if (R3.seed !== worldKey()) buildTerrain();
    const su = !!S.su, look = su ? -1 : Math.round(S.snow);
    if (R3.su !== su) {                                                          // iné ročné obdobie: modely sa poskladajú nanovo
      R3.su = su;
      for (const k in models) { for (const p of ['body', 'win', 'lamp', 'lampGeo']) if (models[k][p] && models[k][p].dispose) models[k][p].dispose(); delete models[k]; }
      ghost.geometry = buildingModel('bufet').body; R3.overKey = '';
      cars.geometry = carGeos[su ? 1 : 0]; snowU.uSummer.value = su ? 1 : 0;
      gStaff.visible = true;
    }
    groundTex.needsUpdate = true;
    paintMasks();
    if (R3.snowDrawn !== look || !R3.outerOK) { colorOuter(); R3.snowDrawn = look; R3.outerOK = true; }
    const snowy = su ? 2 : S.snow > 18 ? 1 : 0;
    /* stromy a skaly */
    const grown = VGROW.slice(0, vilNow()), tl = [];
    for (let i = 0; i < R3.outerTrees.length; i += 4) {                          // pre nové domy sa kúsok lesa vyrúbe
      const x = R3.outerTrees[i], z = R3.outerTrees[i + 2];
      if (z > H && z < H + 5 && grown.some(g => Math.abs(x - g.x) < 1 && z > g.z - 0.8 && z < g.z + 1.7)) continue;
      if (treeCut(x, z)) continue;
      tl.push(x, R3.outerTrees[i + 1], z, R3.outerTrees[i + 3]);
    }
    for (let i = 0; i < inst.trees.length; i += 3) tl.push(inst.trees[i], hW(inst.trees[i], inst.trees[i + 1]), inst.trees[i + 1], inst.trees[i + 2] * 1.05);
    buildTrees(tl, treeGeos[snowy]);
    /* bralá: v strede skalného poľa vysoké a zapustené do svahu, na okraji len kamene */
    const rn = [0, 0, 0];
    for (let i = 0; i < inst.rocks.length; i += 4) {
      const x = inst.rocks[i], z = inst.rocks[i + 1], v = inst.rocks[i + 3], cl = vnoise(x * 0.8, z * 0.8, seed + 641), g = Math.floor(v * 97) % 3;
      if ((cl < 0.4 && v < 0.75) || rn[g] >= 700) continue;                      // zoskupia sa do brál a medzi nimi ostane sneh
      const big = smooth(clamp((cl - 0.45) * 3.2, 0, 1)), sz = inst.rocks[i + 2] * (0.5 + 0.75 * big);
      const gx = hW(x + 0.3, z) - hW(x - 0.3, z), gz = hW(x, z + 0.3) - hW(x, z - 0.3);
      _m.compose(_p.set(x, hW(x, z) - sz * 0.14, z), _q.setFromEuler(_e.set((v - 0.5) * 0.4 + gz * 0.5, v * 40, (cl - 0.5) * 0.4 - gx * 0.5)), _s.set(sz * (0.72 + 0.4 * v), sz * (0.62 + 0.75 * big), sz * (1.02 - 0.35 * v)));
      rocks[g].setMatrixAt(rn[g]++, _m);
    }
    rocks.forEach((m, g) => { m.count = rn[g]; m.instanceMatrix.needsUpdate = true; });
    natU.uSnowK.value = su ? 0 : clamp((S.snow - 4) / 26, 0, 1);
    let np = 0;
    for (let i = 0; i < R3.poles.length && np < 1600; i += 3) {
      const x = R3.poles[i], z = R3.poles[i + 1], h = hash2(Math.round(x * 2), Math.round(z * 2), 61);
      if (tileObj[idx(clamp(Math.floor(x), 0, W - 1), clamp(Math.floor(z), 0, H - 1))]) continue;
      _m.compose(_p.set(x, hW(x, z), z), _q.setFromEuler(_e.set((h - 0.5) * 0.16, 0, (hash2(Math.round(x * 2), Math.round(z * 2), 62) - 0.5) * 0.16)), _s.set(1, 1, 1));
      poles.setMatrixAt(np, _m); poles.setColorAt(np++, _c.set(['#2f7df0', '#e8402f', '#20242c'][R3.poles[i + 2]]));
    }
    poles.count = R3.poleN = np; poles.instanceMatrix.needsUpdate = true; if (np) poles.instanceColor.needsUpdate = true;

    /* budovy, dedina, lampy */
    for (const o of gStatic.children) if (o.userData.own) o.geometry.dispose();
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
    for (const g of grown) {
      const M = growModel(g), y = place(M, g.x, g.z, 0);
      if (!M.lamp || (su && g.k === 'strom')) continue;                          // vianočné svetlá v lete nesvietia
      const lm = new T.Mesh(M.lamp, matLamp);
      lm.position.set(g.x, y, g.z); gStatic.add(lm);
      R3.lamps.push([g.x, y + (g.k === 'strom' ? 0.6 : 0.3), g.z + 0.4]);
    }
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
      if (isPark(b)) { buildPark(b); continue; }
      const M = buildingModel(b.type), x = b.x + 0.5, z = b.y + 0.5;
      const ry = b.type === 'delo' ? hash2(b.x, b.y, 91) * 6.28 : b.type === 'zabrana' ? fallDir(x, z) : 0;
      const y = place(M, x, z, ry, FLAT[b.type] ? hW(x, z) : null);
      if (b.type === 'zabrana') {                                               // stojí kolmo na svah
        const o = gStatic.children[gStatic.children.length - 1];
        o.rotation.order = 'YXZ';
        o.rotation.x = Math.atan(Math.hypot(hW(x + 0.4, z) - hW(x - 0.4, z), hW(x, z + 0.4) - hW(x, z - 0.4)) / 0.8);
      }
      if (b.type === 'svetlo') R3.masts.push([x, y + 1.2, z]);
      if (M.spray) R3.spray.push([x + M.spray[2] * Math.sin(ry), y + M.spray[1], z + M.spray[2] * Math.cos(ry), ry]);
      if (b.type === 'ratrak') {
        const g = new T.Group(), body = new T.Mesh(GR.body, matV), lm = new T.Mesh(GR.lamp, matLamp);
        g.add(body, lm);
        gGroom.add(g);
        R3.groomers.push({ g, b, hx: x, hz: z + 0.3, i: gi++ });      // cez deň stojí vo vrátach garáže, na vlastnej dlaždici
      }
    }
    if (!su && !R3.slide) for (let i = 0; i < N; i++) {                          // zasypaná zjazdovka
      if (!avBury[i]) continue;
      const M = models['sut' + i % 3] || (models['sut' + i % 3] = debrisModel(i % 3)), x = i % W + 0.5, z = Math.floor(i / W) + 0.5;
      const b = new T.Mesh(M.body, matV);
      b.position.set(x, hW(x, z), z); b.rotation.set(0, 0, 0);
      const gx = (hW(x + 0.4, z) - hW(x - 0.4, z)) / 0.8, gz = (hW(x, z + 0.4) - hW(x, z - 0.4)) / 0.8;
      b.rotation.set(-Math.atan(gz), 0, Math.atan(gx)); b.castShadow = b.receiveShadow = true;
      gStatic.add(b);
    }
    for (const l of S.lifts) buildLift(l);
    buildProjects();
    R3.tour = groomTour();
    R3.patrol = patrolRoute();
    /* parkovacie miesta */
    R3.slots = carSlots.map(q => [(q[0] + q[2] / 2) / GS, (q[1] + q[3] / 2) / GS, q[4]]);
    let n = 0;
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
  const BH = { hotel: 1.1, koliba: 0.6, ratrak: 0.55, delo: 0.4, parkovisko: 0.3, svetlo: 1.25, zabrana: 0.35 };
  /* zábrany stoja naprieč svahom a opierajú sa proti snehu */
  const fallDir = (x, z) => Math.atan2(hW(x - 0.4, z) - hW(x + 0.4, z), hW(x, z - 0.4) - hW(x, z + 0.4));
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
      if (!k._on || k === R3.eye) continue;
      _v.set(k._wx, k._wy + 0.12, k._wz).project(camera);
      if (_v.z > 1) continue;
      const d = Math.hypot((_v.x + 1) / 2 * r.width - mx, (1 - _v.y) / 2 * r.height - my);
      if (d < bd) { bd = d; best = k; }
    }
    window.pickD = bd;
    return best;
  };
  window.resize3D = function (w, h, dpr) {
    if (R3.res) dpr *= R3.res;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (cv.width !== pw || cv.height !== ph) renderer.setSize(pw, ph, false);
    if (FX.level) FX.size(pw, ph);
    camera.aspect = w / h;
  };
  function clampCam() {
    cam.dist = clamp(cam.dist, 1.6, 78); cam.pitch = clamp(cam.pitch, 0.16, 1.48);
    cam.tx = clamp(cam.tx, -3, W + 3); cam.tz = clamp(cam.tz, peakOn() ? -11 : -3, H + 2);
  }
  window.cam3D = function (act) {
    if (R3.eye) {
      if (act === 'home') eyeOff(false);
      else { if (act === 'in' || act === 'out') EYE.fov = clamp(EYE.fov * (act === 'in' ? 0.85 : 1.18), 30, 95); else EYE.ly += act === 'left' ? 0.8 : -0.8; EYE.at = animT; return; }
    }
    if (act === 'in') cam.dist *= 0.65; else if (act === 'out') cam.dist *= 1.5;
    else if (act === 'left') cam.yaw -= Math.PI / 4; else if (act === 'right') cam.yaw += Math.PI / 4;
    else if (act === 'home') { Object.assign(cam, HOME); if (peakOn()) { cam.tz = 12.6; cam.dist = 58; } if (cv.clientWidth < cv.clientHeight) { cam.pitch = 0.74; cam.dist = Math.max(cam.dist, 56); } cam.yaw = Math.round(camNow.yaw / (2 * Math.PI)) * 2 * Math.PI; R3.follow = null; }
    clampCam();
  };
  window.slide3D = function (path, small) { R3.slide = { path, small, t0: null }; };
  window.focus3D = function (x, z, dist, exact) { if (R3.eye) eyeOff(false); cam.tx = x; cam.tz = z; if (dist && (exact || cam.dist > dist)) cam.dist = dist; clampCam(); };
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
    if (myRun) return;
    if (R3.eye) { EYE.fov = clamp(EYE.fov * Math.exp(clamp(ev.deltaY, -240, 240) * 0.001), 30, 95); return; }
    const f = Math.exp(clamp(ev.deltaY, -240, 240) * 0.0014), h = groundHit(ev.clientX, ev.clientY), d0 = cam.dist;
    cam.dist = clamp(cam.dist * f, 1.6, 78);
    const q = 1 - cam.dist / d0;
    if (h && q > 0) { cam.tx += (h.x - cam.tx) * q; cam.tz += (h.z - cam.tz) * q; R3.follow = null; }
    clampCam();
  }, { passive: false });
  /* vlastná jazda: ľavá a pravá polovica obrazu zatáčajú, obe naraz brzdia; na telefóne sa inak ide v zjazdovom postoji */
  const hold = new Map();
  let touchRun = false;
  window.runInput = function () {
    const K = (a, b) => (keys[a] || keys[b] ? 1 : 0), side = [...hold.values()], l = side.includes(-1), r = side.includes(1), both = l && r;
    const steer = K('KeyD', 'ArrowRight') - K('KeyA', 'ArrowLeft') + (both ? 0 : r ? 1 : l ? -1 : 0);
    return { steer, auto: touchRun && !K('KeyW', 'ArrowUp'), tuck: !!K('KeyW', 'ArrowUp') || (touchRun && !l && !r), brake: !!K('KeyS', 'ArrowDown') || both };
  };
  cv.addEventListener('pointerdown', ev => {
    if (myRun) {
      touchRun = ev.pointerType === 'touch';
      if (ev.button > 0) return;
      const r = cv.getBoundingClientRect();
      hold.set(ev.pointerId, ev.clientX - r.left < r.width / 2 ? -1 : 1);
      try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* nič */ }
      return;
    }
    if (ev.pointerType === 'touch') {
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (touches.size === 2) { painting = false; lastPaint = null; drag = null; pinch = null; }
    }
    if (touches.size > 1) return;
    const rot = ev.button === 2 || ev.button === 1, pan = ev.button === 0 && (tool.kind === 'select' || (ev.pointerType === 'touch' && (tool.kind === 'build' || tool.kind === 'lift')));
    if (!rot && !pan) return;
    drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, rot, btn: ev.button, moved: false };
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* nič */ }
  });
  cv.addEventListener('pointermove', ev => {
    if (ev.pointerType === 'touch' && touches.has(ev.pointerId)) {
      touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (touches.size === 2) {
        const [a, b] = [...touches.values()], now = { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), an: Math.atan2(b.y - a.y, b.x - a.x) };
        if (pinch && R3.eye) EYE.fov = clamp(EYE.fov * pinch.d / Math.max(20, now.d), 30, 95);
        else if (pinch) {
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
    if (!drag.moved && Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy) < (ev.pointerType === 'touch' ? TAP_PX : 5)) return;
    drag.moved = true; drag.x = ev.clientX; drag.y = ev.clientY;
    if (R3.eye) { const k = EYE.fov / 66 * 0.005; EYE.ly += dx * k; EYE.lp += dy * k; EYE.at = animT; return; }
    if (drag.rot) { cam.yaw -= dx * 0.006; cam.pitch += dy * 0.005; clampCam(); }
    else panBy(dx, dy);
  });
  const up = ev => {
    hold.delete(ev.pointerId);
    touches.delete(ev.pointerId);
    if (touches.size < 2) pinch = null;
    if (!drag || drag.id !== ev.pointerId) return;
    const d = drag;
    drag = null;
    if (d.moved || ev.type !== 'pointerup') return;
    if (R3.eye) { const g = d.btn === 0 && pickGuest3D(ev), q = d.btn === 0 && !g ? pickGroomer3D(ev) : -1; if (g) selectGuest(g); else if (q >= 0) selectGroomer(q); return; }
    if (d.btn === 2) cancelTool();
    else if (d.btn === 0 && tool.kind === 'select') selectAt3D(ev);
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  window.addEventListener('keydown', ev => {
    if (ev.target.closest && ev.target.closest(myRun ? 'input,textarea,select' : 'input,textarea,select,button')) return;
    if (/^(Arrow|Key[WASDQERF])/.test(ev.code)) { keys[ev.code] = true; if (ev.code.startsWith('Arrow')) ev.preventDefault(); }
  });
  window.addEventListener('keyup', ev => { keys[ev.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; hold.clear(); });

  /* ---------- Pohľad očami hosťa ----------
     Kamera sedí v očiach vybraného hosťa: na zjazdovke sa s ním nakláňa do oblúkov, na sedačke sa vezie hore.
     Kým je hosť v bufete alebo chate, pozerá sa na budovu zvonka. Ťahaním sa dá obzerať, pohľad sa potom sám vráti. */
  const EYE = { fov: 66, y: 0, p: 0, r: 0, x: 0, h: 0, z: 0, ly: 0, lp: 0, at: 0, t: 1, yaw0: 0, fp: new T.Vector3(), fq: new T.Quaternion(), p1: new T.Vector3(), p2: new T.Vector3(), q2: new T.Quaternion(), ff: 38, calm: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) };
  const wrapA = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  /* ruky s palicami pred očami */
  const rig = new T.Group(), rigs = {};
  rig.visible = false; scene.add(rig);
  function rigFor(col) {
    if (rigs[col]) return rigs[col];
    const g = new T.Group(), hands = [];
    for (const s of [-1, 1]) {
      const m = new Mdl();
      const seg = (c, r, ax, ay, az, bx, by, bz) => { const L = Math.hypot(bx - ax, by - ay, bz - az); _q.setFromUnitVectors(UP, _v.set((bx - ax) / L, (by - ay) / L, (bz - az) / L)); m.add(G.cylF, c, new T.Matrix4().compose(_p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s.set(r, L, r))); };
      seg(col, 0.0082, 0.014 * s, -0.034, 0.058, 0.002 * s, -0.007, 0.0165);      // rukáv
      for (const f of [0.1, 0.4, 0.7]) seg(col, 0.0088, lerp(0.002, 0.014, f) * s, lerp(-0.007, -0.034, f), lerp(0.0165, 0.058, f), lerp(0.002, 0.014, f + 0.12) * s, lerp(-0.007, -0.034, f + 0.12), lerp(0.0165, 0.058, f + 0.12));      // záhyby
      seg('#39424f', 0.0092, 0.0035 * s, -0.0095, 0.02, 0.001 * s, -0.0045, 0.0115);      // manžeta rukavice
      m.rbox('#20262f', 0.0165, 0.0175, 0.019, 0, 0.0005, 0.002); m.rbox('#2f3947', 0.0145, 0.007, 0.0165, 0, 0.0062, 0.003);
      for (let q = 0; q < 4; q++) m.add(G.cap, '#20262f', mat(-s * 0.0008, 0.006 - q * 0.0038, -0.0068, 0.0021, 0.013, 0.0024, 0, 0, Math.PI / 2));      // prsty okolo rukoväte
      m.add(G.cap, '#20262f', mat(-s * 0.0072, 0.0035, -0.002, 0.0025, 0.0115, 0.0025, -0.9, 0, 0));
      seg('#2b3240', 0.0024, 0, -0.012, 0.0035, 0, 0.0135, -0.0025); m.add(G.cylF, '#e3482f', mat(0, 0.0138, -0.0026, 0.0028, 0.0016, 0.0028));
      seg('#c9d1dc', 0.0011, 0, -0.008, 0.001, 0.012 * s, -0.12, 0.05);           // palica
      const o = new T.Mesh(m.geo(), matV);
      o.frustumCulled = false; g.add(o); hands.push(o);
    }
    return (rigs[col] = { g, hands });
  }
  /* kabína ratraka zvnútra: stĺpiky, palubná doska s displejom a ruky na ovládaní; os z je dopredu */
  const cab = new T.Group();
  {
    const m = new Mdl(), o = new Mdl();
    for (const s of [-1, 1]) {
      m.tube('#20262f', 0.004, 0.118 * s, 0.18, 0.152, 0.112 * s, 0.335, 0.125);
      m.tube('#20262f', 0.004, 0.118 * s, 0.18, -0.034, 0.112 * s, 0.335, -0.034);
      m.tube('#39424f', 0.0085, 0.09 * s, 0.175, 0.06, 0.064 * s, 0.196, 0.1); m.sph('#4a5464', 0.0078, 0.06 * s, 0.199, 0.106);
      m.tube('#8a93a0', 0.0022, 0.058 * s, 0.175, 0.114, 0.06 * s, 0.208, 0.108);
      m.box('#d23a2e', 0.012, 0.012, 0.2, 0.118 * s, 0.178, 0.06);                // spodný rám bočného okna
      m.box('#1e232b', 0.1, 0.075, 0.48, 0.14 * s, 0.038, 0); m.box('#59636f', 0.03, 0.03, 0.1, 0.1 * s, 0.09, 0.25);
    }
    m.box('#d23a2e', 0.25, 0.012, 0.21, 0, 0.341, 0.045);
    m.box('#20262f', 0.23, 0.006, 0.006, 0, 0.333, 0.125); m.box('#20262f', 0.23, 0.006, 0.006, 0, 0.333, -0.034);
    m.box('#2b3341', 0.232, 0.02, 0.04, 0, 0.172, 0.136); m.box('#d23a2e', 0.2, 0.05, 0.07, 0, 0.13, 0.18);
    m.box('#1a2029', 0.034, 0.024, 0.005, -0.022, 0.193, 0.134);
    m.box('#20262f', 0.24, 0.01, 0.2, 0, 0.12, 0.055);                           // podlaha
    m.box('#d23a2e', 0.26, 0.05, 0.17, 0, 0.115, -0.125);                        // zadná plošina
    m.box('#b9c2cf', 0.46, 0.1, 0.025, 0, 0.07, 0.3, 0, -0.25);                   // radlica
    m.box('#7a8493', 0.44, 0.05, 0.09, 0, 0.04, -0.3); m.box('#59636f', 0.03, 0.03, 0.1, 0, 0.09, -0.25);      // fréza
    o.box('#fff', 0.029, 0.018, 0.002, -0.022, 0.194, 0.1308);
    const scr = new T.Mesh(o.geo(), new T.MeshBasicMaterial({ color: '#3fae86' }));
    for (const q of [new T.Mesh(m.geo(), matV), scr]) { q.frustumCulled = false; cab.add(q); }
    cab.visible = false; scene.add(cab);
  }
  const eyeCab = () => (R3.eye && R3.eye.gr != null ? R3.groomers[R3.eye.gr] || null : null);      // po prestavbe scény sú ratraky nové, preto podľa poradia
  const eyeIn = g => g.st === 'eat' || g.st === 'hut';
  function eyeTarget(g) {
    const L = g.lift && g.lift._p3;
    if (g.st === 'ride' && L && g.lift.type === 'kabinka') {                       // pri prednom okne kabínky
      const d = g.p * L.len + 0.24, d1 = clamp(d, 0, L.len);
      return { x: L.ax + L.ux * d - L.uz * SIDE, y: L.yAt(d1) - 0.36, z: L.az + L.uz * d + L.ux * SIDE, h: L.yaw, p: Math.atan2(L.yAt(Math.min(L.len, d1 + 2)) - L.yAt(d1), 2) * 0.55 - 0.1, r: 0 };
    }
    if (g._wx == null) return null;
    if (g.role) {
      const h = g.g.rotation.y, sh = Math.sin(h), ch = Math.cos(h), sl = Math.atan2(hW(g._wx + sh * 1.6, g._wz + ch * 1.6) - hW(g._wx, g._wz), 1.6);
      return { x: g._wx - sh * 0.03, y: g._wy + 0.2, z: g._wz - ch * 0.03, h, p: clamp(sl * 0.85 - 0.1, -0.9, 0.5), r: EYE.calm ? 0 : -g.g.rotation.z * 0.38 };
    }
    const h = g._yaw || 0, sh = Math.sin(h), ch = Math.cos(h), kid = guestAge(g) < 14 ? 0.78 : 1;
    if (g.st === 'ride' && L) {
      const up = Math.atan2(hW(g._wx + sh * 2, g._wz + ch * 2) - hW(g._wx, g._wz), 2);
      /* krajné miesto pri stĺpoch by malo výhľad len na oceľ, preto je pohľad bližšie k stredu sedačky */
      const sf = g.lift.type === 'sedacka' ? ((g.sk || 0) - (liftT(g.lift).group - 1) / 2) * 0.075 * -0.65 : 0;
      return { x: g._wx + sh * 0.02 - L.uz * sf, y: g._wy + (g.lift.type === 'sedacka' ? 0.2 : 0.19) * kid, z: g._wz + ch * 0.02 + L.ux * sf, h, p: up * 0.6 - 0.04, r: 0 };
    }
    const ski = g.st === 'ski' || g.st === 'peak', far = ski ? 1.6 : 1.1;
    const sl = Math.atan2(hW(g._wx + sh * far, g._wz + ch * far) - hW(g._wx, g._wz), far);
    return { x: g._wx - sh * 0.03, y: g._wy + (g.k === 'bic' && ski ? 0.23 : 0.2) * kid, z: g._wz - ch * 0.03, h: h + (ski && !EYE.calm ? (g._turn || 0) * 0.3 + (S.speed <= 1 ? g._spin || 0 : 0) : 0), sp: !!g._spin && S.speed <= 1 && !EYE.calm, p: clamp(sl * 0.85 - 0.1, -0.9, 0.5), r: ski && !EYE.calm ? -(g._roll || 0) * 0.38 : 0 };
  }
  window.eyeOn = function (g) {
    if (!R3.eye) EYE.yaw0 = camNow.yaw;
    if (!g.me) runClear();
    hold.clear();
    EYE.fp.copy(camera.position); EYE.fq.copy(camera.quaternion); EYE.ff = camera.fov;
    R3.eye = g; R3.follow = null;
    Object.assign(EYE, { t: 0, ly: 0, lp: 0, fov: g.gr != null ? 70 : 66, fresh: true, was: false, back: 0, bk: 0 });
    rig.visible = cab.visible = false;
    for (const k in rigs) rigs[k].g.visible = false;
    eyeUi();
  };
  window.eyeOff = function (follow) {
    const g = R3.eye;
    if (!g) return;
    R3.eye = null; rig.visible = cab.visible = false;
    if (g.me) runClear();
    const tx = camNow.tx, tz = camNow.tz;
    Object.assign(cam, { tx, tz, dist: 9, pitch: 0.56, yaw: EYE.yaw0 });
    camNow.yaw = EYE.yaw0 + wrapA(camNow.yaw - EYE.yaw0); camNow.dist = 1.6; camNow.pitch = 0.3;
    if (follow && skiers.includes(g)) R3.follow = g;
    eyeUi();
  };
  window.eyeBack = function () { EYE.back = EYE.back ? 0 : 1; EYE.ly = EYE.lp = 0; return !!EYE.back; };
  function eyeCamera(dt) {
    const g = R3.eye, tr = g.gr != null;
    if (g.me) {
      if (!myRun) { eyeOff(false); return false; }
    } else if (tr) {
      if (!eyeCab() || !eyeCab().moving) {
        eyeOff(false);
        notify('info', 'Ratraky skončili a vracajú sa do garáže.');
        return false;
      }
    } else if (g.role) {
      if (!g._on || R3.staff[g.role] !== g) { eyeOff(false); notify('info', 'Horská služba skončila zmenu.'); return false; }
    } else if (!(sel && sel.k === 'g' && sel.o === g) || !skiers.includes(g) || g.st === 'gone') {
      const gone = !skiers.includes(g) || g.st === 'gone';
      eyeOff(false);
      if (gone) { if (sel && sel.k === 'g' && sel.o === g) sel = null; notify('info', 'Tento hosť už odišiel domov.'); }
      return false;
    }
    if (!modalOpen && !g.me) {
      const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), ky = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
      if (kx || ky) { EYE.ly -= kx * dt * 1.6; EYE.lp += ky * dt * 1.1; EYE.at = animT; }
    }
    EYE.lp = clamp(EYE.lp, -1.1, 1.1);
    if (!drag && !pinch && animT - EYE.at > 2.5) { const q = Math.exp(-dt * 2); EYE.ly = wrapA(EYE.ly) * q; EYE.lp *= q; }
    if (g.me) {                                                                   // vlastná jazda: pohľad ide presne za lyžami
      const r = myRun, sn = rdSnow(r), h = r.d + wrapA(r.h - r.d) * 0.55 + r.sp, sh = Math.sin(h), ch = Math.cos(h), c = EYE.fresh ? 1 : Math.min(1, dt * 7);
      const tk = r.tuck ? 1 : 0, dn = r.fall > 0 ? smooth(Math.min((RD.fall - r.fall) / 0.22, r.fall / 0.5)) : 0;      // pri páde sa pohľad zvalí k zemi a zase vstane
      const sl = Math.atan2(hW(r.x + sh * 1.6, r.z + ch * 1.6) - hW(r.x, r.z), 1.6);
      EYE.tk = EYE.fresh ? 0 : (EYE.tk || 0) + (tk - (EYE.tk || 0)) * Math.min(1, dt * 6);
      R3.runD = (R3.runD || 0) + r.v * dt;
      const jolt = EYE.calm || r.fall > 0 || r.y > 0.01 ? 0 : (sn === 1 ? 0.0065 : sn ? 0.0012 : 0.004) * Math.min(1.2, r.v) * (Math.sin(R3.runD * 21) + 0.6 * Math.sin(R3.runD * 34 + 1));
      EYE.x = r.x - sh * 0.03; EYE.z = r.z - ch * 0.03; EYE.y = h; EYE.h = hW(EYE.x, EYE.z) + r.y + 0.2 - 0.04 * EYE.tk - 0.13 * dn + jolt;
      EYE.p += (clamp(sl * 0.85 - 0.1, -0.9, 0.5) - EYE.p) * c;
      EYE.r = (EYE.calm ? 0 : -r.w * 0.2 * Math.min(1, r.v)) - (r.rail ? r.bal * 0.3 : 0) + (EYE.calm ? 0 : 0.9 * dn);
      EYE.fov += (66 + (EYE.calm ? 0 : Math.min(16, r.v * 9)) - EYE.fov) * Math.min(1, dt * 3);
      EYE.ly = EYE.lp = 0; EYE.fresh = false;
    } else if (tr) {                                                                     // kabína: kamera je pevne spojená so strojom
      const G = eyeCab().g;
      EYE.bk += (EYE.back - EYE.bk) * (EYE.calm ? 1 : Math.min(1, dt * 5));
      if (Math.abs(EYE.back - EYE.bk) < 0.002) EYE.bk = EYE.back;
      camera.position.set(0, 0.266, 0.03 + 0.012 * EYE.bk).applyQuaternion(G.quaternion).add(G.position);
      EYE.x = camera.position.x; EYE.h = camera.position.y; EYE.z = camera.position.z; EYE.y = G.rotation.y;
      cab.position.copy(G.position); cab.quaternion.copy(G.quaternion);
    } else if (eyeIn(g)) {                                                               // vnútri: budova zvonka, kamera pomaly krúži
      const b = g.arg && g.arg.x != null ? g.arg : null, bx = b ? b.x + 0.5 : g._wx == null ? g.x : g._wx, bz = b ? b.y + 0.5 : g._wz == null ? g.y : g._wz, an = animT * 0.12 + EYE.ly;
      const x = bx + Math.sin(an) * 2.3, z = bz + Math.cos(an) * 2.3, y = Math.max(hW(bx, bz) + 1.1, hW(x, z) + 0.35);
      EYE.x = x; EYE.h = y; EYE.z = z; EYE.y = Math.atan2(bx - x, bz - z); EYE.p = Math.atan2(hW(bx, bz) + 0.25 - y, 2.3); EYE.r = 0; EYE.fresh = true;
      if (!EYE.was) { EYE.was = true; EYE.t = 0; EYE.fp.copy(camera.position); EYE.fq.copy(camera.quaternion); EYE.ff = camera.fov; }
    } else {
      const q = eyeTarget(g);
      if (q) {
        if (EYE.was) { EYE.was = false; EYE.t = 0; EYE.fp.copy(camera.position); EYE.fq.copy(camera.quaternion); EYE.ff = camera.fov; }
        const snap = EYE.fresh || Math.hypot(q.x - EYE.x, q.z - EYE.z) > 2.5, a = snap ? 1 : Math.min(1, dt * 16), c = snap ? 1 : Math.min(1, dt * 5);
        EYE.x += (q.x - EYE.x) * a; EYE.h += (q.y - EYE.h) * a; EYE.z += (q.z - EYE.z) * a;
        EYE.y = snap || q.sp ? q.h : EYE.y + wrapA(q.h - EYE.y) * c; EYE.p += (q.p - EYE.p) * (snap ? 1 : Math.min(1, dt * 3)); EYE.r += (q.r - EYE.r) * c;
        EYE.fresh = false;
      }
    }
    const lookY = EYE.was ? 0 : EYE.ly + Math.PI * EYE.bk;
    if (tr) camera.quaternion.copy(cab.quaternion).multiply(_q.setFromEuler(_e2.set(clamp(EYE.lp - 0.12 - 0.12 * EYE.bk, -1.45, 1.45), Math.PI + lookY, 0)));
    else {
      camera.position.set(EYE.x, Math.max(EYE.h, hW(EYE.x, EYE.z) + 0.07), EYE.z);
      camera.quaternion.setFromEuler(_e2.set(clamp(EYE.p + EYE.lp, -1.45, 1.45), EYE.y + Math.PI + lookY, EYE.r));
    }
    const asp = cv.clientWidth / (cv.clientHeight || 1);                        // telefón na výšku: širší záber, nech vidno aj ruky a okolie
    let fov = asp < 1 ? clamp(2 * Math.atan(Math.tan(EYE.fov * Math.PI / 360) * Math.min(tr ? 1.25 : 1.75, 0.92 / asp)) * 180 / Math.PI, EYE.fov, 100) : EYE.fov;
    if (EYE.t < 1) {                                                              // plynulý prelet do očí
      const now = performance.now();
      EYE.t = Math.min(1, EYE.t + (EYE.t ? Math.min(400, now - EYE.t0) / 1000 : 0.016) / (EYE.calm ? 0.01 : 0.9));      // v skutočnom čase, nech pomalý stroj nečaká dlhšie
      EYE.t0 = now;
      /* oblúkom ponad hosťa za jeho chrbát, celý čas s hosťom v zábere; až na konci sa pohľad zrovná s jeho */
      const u = smooth(EYE.t), v = 1 - u, sh = Math.sin(EYE.y), ch = Math.cos(EYE.y), P1 = EYE.p1, P2 = EYE.p2.copy(camera.position);
      EYE.q2.copy(camera.quaternion);
      P1.set(P2.x - sh * 3, P2.y + 2.2, P2.z - ch * 3);
      camera.position.set(v * v * EYE.fp.x + 2 * v * u * P1.x + u * u * P2.x, v * v * EYE.fp.y + 2 * v * u * P1.y + u * u * P2.y, v * v * EYE.fp.z + 2 * v * u * P1.z + u * u * P2.z);
      camera.position.y = Math.max(camera.position.y, hW(camera.position.x, camera.position.z) + 0.12);
      camera.lookAt(P2.x + sh * 1.5 * u, P2.y - 0.1 * v, P2.z + ch * 1.5 * u);
      if (u < 0.25) camera.quaternion.copy(_q.copy(EYE.fq).slerp(camera.quaternion, u * 4));
      if (u > 0.7) camera.quaternion.slerp(EYE.q2, smooth((u - 0.7) / 0.3));
      fov = lerp(EYE.ff, fov, u);
    }
    camera.fov = fov; camera.near = 0.03; camera.far = 700;
    Object.assign(camNow, { tx: EYE.x, tz: EYE.z, yaw: EYE.y + Math.PI + lookY, pitch: 0.3, dist: 12 });
    Object.assign(cam, { tx: EYE.x, tz: EYE.z });
    /* ruky: len keď ich má pred sebou lyžiar, nie cyklista, turista či človek v kabínke */
    cab.visible = tr && EYE.t > 0.85;
    rig.visible = !tr && EYE.t > 0.85 && !EYE.was && !(g.me && myRun.fall > 0) && !g.k && !(g.st === 'ride' && g.lift && g.lift.type === 'kabinka');
    if (rig.visible) {
      const R = rigFor(g.me ? '#f0702c' : g.role ? SUIT[g.role].coat : JACKETS[g.ci]), sw = g.me ? myRun.w : g.role ? g.g.rotation.z / 0.3 : g.st === 'ski' || g.st === 'peak' ? (g._roll || 0) / 0.34 : 0, low = g.st === 'ride' ? -0.012 : g.me ? 0.012 * EYE.tk : 0, near = g.me ? 0.02 * EYE.tk : 0;
      if (R.g.parent !== rig) rig.add(R.g);
      for (const k in rigs) rigs[k].g.visible = rigs[k] === R;
      R.hands.forEach((o, i) => { const s = i ? 1 : -1; o.position.set(s * (0.074 - near + 0.006 * sw * s), -0.056 + low + 0.012 * sw * s, -0.115 - 0.012 * sw * s); o.rotation.set(0.12 * sw * s, 0, 0); });
      rig.position.copy(camera.position); rig.quaternion.copy(camera.quaternion);
    }
    return true;
  }
  function applyShift(a) {
    const vs = viewShift(), vw = cv.clientWidth, vh = cv.clientHeight;
    R3.vx += (vs.x - R3.vx) * a; R3.vy += (vs.y - R3.vy) * a;
    if (vw > 0 && Math.abs(R3.vx) + Math.abs(R3.vy) > 0.5) camera.setViewOffset(vw, vh, R3.vx, R3.vy, vw, vh);
    else { if (camera.view) { camera.view = null; camera.aspect = vw / vh || 1; } camera.updateProjectionMatrix(); }
  }

  function updateCamera(dt) {
    if (R3.eye && eyeCamera(dt)) { applyShift(Math.min(1, dt * 9)); camera.updateMatrixWorld(); return; }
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
    if (f && (f.role ? f._on : skiers.includes(f) && f.st !== 'gone')) { if (f._wx != null) { cam.tx = f._wx; cam.tz = f._wz; } } else R3.follow = null;      // hosťa sleduje aj v kabínke a počká, kým sa naje
    clampCam();
    const a = Math.min(1, dt * 9);
    for (const k of ['tx', 'tz', 'yaw', 'pitch', 'dist']) camNow[k] += (cam[k] - camNow[k]) * a;
    const ty = hW(camNow.tx, camNow.tz) + 0.2, cp = Math.cos(camNow.pitch);
    let x = camNow.tx + camNow.dist * Math.sin(camNow.yaw) * cp, y = ty + camNow.dist * Math.sin(camNow.pitch), z = camNow.tz + camNow.dist * Math.cos(camNow.yaw) * cp;
    y = Math.max(y, hW(x, z) + 0.35);
    camera.position.set(x, y, z);
    camera.near = Math.max(0.05, camNow.dist * 0.02); camera.far = 700;
    /* vysunutá karta na telefóne zakryje časť mapy: stred záberu sa posunie do voľnej časti */
    camera.fov += (38 - camera.fov) * a;
    if (Math.abs(camera.fov - 38) < 0.05) camera.fov = 38;
    applyShift(a);
    camera.lookAt(camNow.tx, ty, camNow.tz);
    camera.updateMatrixWorld();
  }

  /* ---------- Svetlo dňa a počasie ---------- */

  const SKY = { sun: [0.74, 0.85, 0.96], cloud: [0.78, 0.83, 0.9], snow: [0.83, 0.86, 0.91], blizzard: [0.74, 0.79, 0.87], fog: [0.87, 0.89, 0.92], rain: [0.52, 0.57, 0.64] };
  const TINT = { sun: [1, 1, 1], cloud: [0.95, 0.965, 0.99], snow: [0.91, 0.93, 0.97], blizzard: [0.78, 0.83, 0.92], fog: [0.93, 0.94, 0.97], rain: [0.72, 0.76, 0.84] };
  const FOGR = { sun: [0.9, 24, 2.4, 210], cloud: [0.8, 18, 2.2, 160], snow: [0.5, 6, 1.7, 60], blizzard: [0.2, 1, 1.4, 14], fog: [0.15, 2, 1.45, 14], rain: [0.5, 8, 1.8, 70] };
  /* opar nad veľhorami, oblačnosť a sila tieňov oblakov */
  const HAZE = { sun: 0.46, cloud: 0.6, snow: 0.93, blizzard: 1, fog: 1, rain: 0.9 }, COVER = { sun: 0.24, cloud: 0.72, snow: 0.95, blizzard: 1, fog: 1, rain: 0.95 }, CSHADE = { sun: 0.42, cloud: 0.6, snow: 0, blizzard: 0, fog: 0, rain: 0 };
  let duskNow = 0;
  function updateLight() {
    const w = S.weather.type, sky = SKY[w].slice(), tint = TINT[w].slice();
    const mix = (a, b, t) => { for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * t; };
    const morn = clamp((560 - S.clock) / 80, 0, 1), dusk = clamp((S.clock - 915) / 115, 0, 1), gold = clamp((S.clock - 860) / 90, 0, 1) * (1 - clamp((dusk - 0.35) * 2, 0, 1)), set = Math.sin(Math.PI * Math.min(1, dusk * 1.5));
    const clear = w === 'sun' ? 1 : w === 'cloud' ? 0.45 : 0.12, low = Math.max(morn, gold) * clear;               // nízke slnko: teplé svetlo, dlhé tiene
    mix(sky, [0.99, 0.86, 0.72], morn * 0.55 * (0.4 + 0.6 * clear));
    mix(sky, [1, 0.8, 0.62], gold * 0.45 * clear);
    mix(tint, [1, 0.78, 0.68], set * 0.32); mix(sky, [0.99, 0.62, 0.46], set * 0.62 * (0.35 + 0.65 * clear));
    const dk = dusk * dusk;
    mix(tint, [0.25, 0.32, 0.55], dk * 0.92); mix(sky, [0.07, 0.1, 0.24], dk * 0.94);
    /* dráha slnka: ráno zľava, na obed spoza hrebeňa, večer sprava; po zotmení svieti mesiac */
    const dayT = clamp((S.clock - 450) / 570, 0, 1);
    const night = dusk > 0.7, ang = lerp(0.16, 0.84, dayT) * Math.PI, el = 0.3 + 0.44 * Math.sin(Math.PI * dayT);
    /* Svah je obrátený na sever: slnko ide ponad hrebeň, takže tiene padajú dolu k dedine. */
    if (night) SUN.set(-0.55, 0.7, -0.4).normalize();
    else SUN.set(-Math.cos(ang) * Math.cos(el), Math.sin(el), -(0.2 + 0.5 * Math.sin(ang)) * Math.cos(el)).normalize();
    const moon = clamp((dusk - 0.75) * 4, 0, 1);
    R3.shadowK = night ? clear * 0.34 * moon : clear * (1 - clamp(dusk * 1.6, 0, 1));
    const zen = w === 'sun' ? [0.34, 0.6, 0.98] : w === 'cloud' ? [0.62, 0.78, 0.98] : [0.9, 0.92, 0.95];
    skyU.hor.value.setRGB(sky[0], sky[1], sky[2]);
    skyU.top.value.setRGB(lerp(sky[0] * lerp(zen[0], 0.45, dk), 0.3, set * 0.35), lerp(sky[1] * lerp(zen[1], 0.5, dk), 0.32, set * 0.35), lerp(sky[2] * lerp(zen[2], 0.7, dk), 0.56, set * 0.35));
    skyU.sunDir.value.copy(SUN);
    skyU.sunK.value = night ? clear * moon * 0.75 : clear * (1 - clamp(dusk * 1.2, 0, 1));
    if (night) skyU.sunCol.value.setRGB(0.8, 0.86, 1); else skyU.sunCol.value.setRGB(1, 0.95 - 0.24 * Math.min(1, morn + gold + set), 0.82 - 0.42 * Math.min(1, morn + gold + set));
    skyU.starK.value = dk * (w === 'sun' ? 1 : w === 'cloud' ? 0.4 : 0);
    /* oblaky: v noci tmavé, na úsvite a pri západe podfarbené */
    const wc = Math.min(1, morn * 0.8 + gold * 0.6 + set), br = (tint[0] + tint[1] + tint[2]) / 3, nd = 1 - dk * 0.86;
    skyU.uT.value = animT; skyU.uCover.value = COVER[w]; skyU.uCloudK.value = w === 'fog' || w === 'blizzard' ? 0 : w === 'snow' || w === 'rain' ? 0.5 : 1;
    if (w === 'rain') { skyU.uLit.value.setRGB(0.62 * nd, 0.66 * nd, 0.72 * nd); skyU.uDim.value.setRGB(0.42 * nd, 0.46 * nd, 0.54 * nd); }
    else { skyU.uLit.value.setRGB(1.04 * nd, lerp(1.03, 0.82, wc) * nd, lerp(1.02, 0.66, wc) * nd * 1.06); skyU.uDim.value.setRGB(lerp(0.7, 0.72, wc) * nd, lerp(0.77, 0.6, wc) * nd, lerp(0.88, 0.66, wc) * nd * 1.1); }
    scene.background.setRGB(sky[0], sky[1], sky[2]);
    scene.fog.color.setRGB(sky[0], sky[1], sky[2]);
    const F = FOGR[w], D = camNow.dist;
    scene.fog.near = D * F[0] + F[1];
    /* ranná inverzia za jasného dňa, inak podľa počasia */
    const mist = w === 'fog' ? 0.85 : w === 'blizzard' ? 0.35 : w === 'sun' || w === 'cloud' ? 0.6 * clamp((600 - S.clock) / 90, 0, 1) : 0.15;
    scene.fog.far = fogPack(D * F[2] + F[3], mist);
    matGround.color.setRGB(tint[0], tint[1], tint[2]); matOuter.color.setRGB(tint[0], tint[1], tint[2]); matPeak.color.setRGB(tint[0], tint[1], tint[2]);
    /* svetlo na zemi: teplé slnko a modrá obloha spolu dávajú na bežnom svahu bielu */
    const warm = Math.min(1, morn * 0.9 + gold * 0.8 + set * 0.7), k = R3.shadowK;
    snowU.uSun.value.copy(SUN); snowU.uSunK.value = night ? k * 1.6 : clamp(k * 1.05, 0, 1);
    if (night) { snowU.uSunC.value.setRGB(0.5, 0.54, 0.6); snowU.uSkyC.value.setRGB(0.66, 0.68, 0.72); }
    else { snowU.uSunC.value.setRGB(lerp(0.55, 0.62, warm), lerp(0.47, 0.42, warm), lerp(0.34, 0.2, warm)); snowU.uSkyC.value.setRGB(lerp(0.47, 0.46, warm), lerp(0.565, 0.53, warm), lerp(0.73, 0.72, warm)); }
    const hk = lerp(1, 0.84, k * (night ? 0 : 1));
    hemi.color.setRGB(tint[0] * lerp(0.98, 0.86, k), tint[1] * lerp(0.99, 0.95, k), tint[2] * lerp(1, 1.08, k)); hemi.groundColor.setRGB(tint[0] * 0.72, tint[1] * 0.76, tint[2] * 0.86);
    if (S.su) hemi.groundColor.setRGB(tint[0] * 0.58, tint[1] * 0.66, tint[2] * 0.5);
    hemi.intensity = 0.95 * hk; sun.intensity = (night ? 0.3 : lerp(0.3, 0.82, k)) * br;
    if (night) sun.color.setRGB(0.8, 0.88, 1); else sun.color.setRGB(1, lerp(0.95, 0.76, warm), lerp(0.84, 0.5, warm));
    duskNow = clamp(dusk * 1.7 - 0.25, 0, 1);
    /* veľhory na obzore */
    farU.uTint.value.setRGB(tint[0], tint[1], tint[2]); farU.uSunK.value = night ? k : clear * (1 - clamp(dusk * 1.6, 0, 1)); farU.uWarm.value.setRGB(1, lerp(0.93, 0.7, warm), lerp(0.8, 0.46, warm));
    farU.uHaze.value = clamp(HAZE[w] + 0.12 * low - 0.1 * dk, 0, 1); farU.uSu.value = S.su ? 1 : 0; farU.uCover.value = S.su ? 0 : clamp(S.snow / 40, 0.35, 1);
    /* dokončenie obrazu: v noci silnejšia žiara lámp, cez deň len jemný lesk snehu */
    if (FX.level) {
      const U = FX.U;
      U.uBloom.value = lerp(0.35, 0.8, duskNow); FX.bloomThr.value = lerp(1.0, 0.52, duskNow);
      U.uCl.value.set(animT * 0.0016 + S.day * 0.37, animT * 0.0005, CSHADE[w] * (1 - clamp(dusk * 1.6, 0, 1)), lerp(0.56, 0.5, COVER[w]));
      U.uSat.value = S.su ? 1.02 : lerp(1.12, 1.06, duskNow); U.uCon.value = w === 'fog' || w === 'blizzard' ? 1 : 1.04; U.uExp.value = S.su ? 0.96 : lerp(1.04, 1.1, duskNow);
      U.uLow.value.setRGB(0.95, 0.985, 1.06); U.uHigh.value.setRGB(1.0, 1.0, 1.0);
      U.uAoC.value.setRGB(lerp(0.4, 0.3, duskNow), lerp(0.5, 0.36, duskNow), lerp(0.72, 0.55, duskNow));
      FX.aoRad.value = clamp(0.16 + camNow.dist * 0.011, 0.18, 0.7);
    }
    /* stožiare svietia, keď sa večer lyžuje alebo sa na večer čaká */
    R3.lightsOn = nightNow || (S.clock < LIFT_CLOSE && !S.today.closed && nightWanted());
    snowU.uWarmK.value = duskNow * 0.55;
    matLit.opacity = R3.lightsOn && R3.masts.length ? duskNow * 0.62 : 0;
    if (litMesh) litMesh.visible = matLit.opacity > 0.01;
    matPark.emissive.setRGB(1, 0.97, 0.9).multiplyScalar(matLit.opacity * 0.75);
    const lit = Math.max(duskNow, w === 'fog' || w === 'blizzard' || w === 'rain' ? 0.45 : 0), hot = FX.level ? 1 + 0.5 * duskNow : 1;
    matWin.color.setRGB(hot, 0.8 * hot, 0.46 * hot); winU.uWl.value = lit;
    matLamp.color.setRGB(lerp(0.6, 1, lit) * hot * hot, lerp(0.6, 0.93, lit) * hot * hot, lerp(0.55, 0.7, lit) * hot * hot);
  }

  /* Tieňová mapa sleduje záber; posúva sa po krokoch, aby sa okraje tieňov pri pohybe kamery nechveli. */
  const SHR = [9, 13, 19, 27, 38];
  function updateShadow() {
    const on = R3.shadows && R3.shadowK > 0.03;
    if (shadowMesh) shadowMesh.visible = on;
    if (sun.castShadow !== on) sun.castShadow = on;
    if (!on) { sun.position.copy(SUN); sun.target.position.set(0, 0, 0); return; }
    matShadow.opacity = 0.46 * R3.shadowK;
    const R = SHR.find(v => v >= camNow.dist * 0.8) || 38, st = R / 16;
    const tx = Math.round((camNow.tx - Math.sin(camNow.yaw) * R * 0.2) / st) * st, tz = Math.round((camNow.tz - Math.cos(camNow.yaw) * R * 0.2) / st) * st, ty = hW(clamp(tx, 0, W), clamp(tz, 0, H));
    const sc = sun.shadow.camera;
    if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 10; sc.far = 190; sc.updateProjectionMatrix(); }
    sun.target.position.set(tx, ty, tz);
    sun.position.set(tx + SUN.x * 95, ty + SUN.y * 95, tz + SUN.z * 95);
    sun.target.updateMatrixWorld();
  }
  function slower() {
    if (FX.level > 1) FX.level = 1;
    else if (FX.level && !(R3.res < 1)) { R3.res = 0.7; resize(); }
    else if (R3.shadows && R3.ft > 0.055) shadowsOff();
    else return;
    R3.fn = 0; R3.ft = 0.016;                                                       // ďalší krok až po novom meraní
  }
  function shadowsOff() {
    R3.shadows = false;
    bakeShade = true; staticDirty = true;
  }

  function updateParticles(dt) {
    /* sneženie a dážď v kvádri okolo miesta, kam sa kamera pozerá */
    const w = S.weather.type, storm = w === 'blizzard', cnt = storm ? NSNOW : w === 'snow' ? 2600 : 0, scnt = w === 'rain' ? NSTR : storm ? 700 : 0;
    const size = clamp(camNow.dist * 1.5, 9, 70), hgt = size * 0.55, cy = hW(camNow.tx, camNow.tz), gust = 1 + 0.35 * Math.sin(animT * 0.7) + 0.2 * Math.sin(animT * 1.9);
    R3.wind = (R3.wind || 0) + dt * (storm ? 0.42 * gust : 0.03); R3.fall = (R3.fall || 0) + dt * (w === 'rain' ? 1.5 : storm ? 0.2 : 0.075);
    snowPts.visible = cnt > 0;
    if (cnt) {
      const a = snowPts.geometry.attributes.position.array;
      for (let i = 0; i < cnt; i++) {
        const v = 0.6 + snowSeed[i * 4 + 3] * 0.8, u = (snowSeed[i * 4] + R3.wind * v) % 1;
        let y = (snowSeed[i * 4 + 1] - R3.fall * v) % 1;
        if (y < 0) y += 1;
        a[i * 3] = camNow.tx + (u - 0.5) * size + Math.sin(animT * 0.8 + i) * 0.06;
        a[i * 3 + 1] = cy - hgt * 0.15 + y * hgt + (storm ? Math.sin(animT * 2 + i) * 0.05 : 0);
        a[i * 3 + 2] = camNow.tz + ((snowSeed[i * 4 + 2] + R3.wind * 0.3 * v) % 1 - 0.5) * size;
      }
      snowPts.geometry.attributes.position.needsUpdate = true;
      snowPts.geometry.setDrawRange(0, cnt);
      snowPts.material.size = size * (storm ? 0.0085 : 0.0078);
      snowPts.material.opacity = 0.95;
    }
    /* dážď a poryvy snehu: čiary v smere pohybu */
    streaks.visible = scnt > 0;
    if (scnt) {
      const a = streaks.geometry.attributes.position.array, lx = size * (storm ? 0.035 : 0.002), ly = size * (storm ? 0.008 : 0.032);
      for (let i = 0; i < scnt; i++) {
        const v = 0.8 + snowSeed[i * 4 + 3] * 0.5, u = (snowSeed[i * 4 + 1] + R3.wind * v * 1.6) % 1;
        let y = (snowSeed[i * 4 + 2] - R3.fall * v) % 1;
        if (y < 0) y += 1;
        const x = camNow.tx + (u - 0.5) * size, yy = cy - hgt * 0.1 + y * hgt * (storm ? 0.6 : 1), z = camNow.tz + (snowSeed[i * 4] - 0.5) * size, k = i * 6;
        a[k] = x; a[k + 1] = yy; a[k + 2] = z; a[k + 3] = x - lx * v; a[k + 4] = yy + ly * v; a[k + 5] = z - lx * 0.3 * v;
      }
      streaks.geometry.attributes.position.needsUpdate = true;
      streaks.geometry.setDrawRange(0, scnt * 2);
      streaks.material.color.set(storm ? '#ffffff' : '#7f93b2'); streaks.material.opacity = storm ? 0.4 : 0.75;
    }
    snowU.uBlow.value.set(R3.wind * 13, storm ? 0.55 * gust : 0);
    /* dym z komínov a snežné delá */
    const pg = puffPts.geometry.attributes, pa = pg.position.array, pc = pg.color.array, ps = pg.aSize.array;
    let n = 0;
    const put = (x, y, z, size, a, v) => { pa[n * 3] = x; pa[n * 3 + 1] = y; pa[n * 3 + 2] = z; pc[n * 4] = v; pc[n * 4 + 1] = v * 1.02; pc[n * 4 + 2] = v * 1.08; pc[n * 4 + 3] = a; ps[n++] = size; };
    const blow = storm ? 1.6 : 0.5, sv = lerp(0.42, 0.55, duskNow), dv = lerp(1, 0.9, duskNow);
    for (let i = 0; i < R3.smoke.length && n < 1500; i++) {
      const [x, y, z, st] = R3.smoke[i];                                          // st = para nad bazénom: biela a nízka
      for (let q = 0; q < 12; q++) {
        const ph = (animT * 0.13 + q / 12 + i * 0.37) % 1, k = Math.sin(animT * 0.9 + q * 2.1 + i) * 0.07 * ph;
        put(x + ph * ph * blow + k, y + ph * (storm ? 0.45 : 0.95), z + ph * 0.12 + k, 0.2 + ph * 0.95, (st ? 0.42 : 0.8) * Math.min(1, ph * 10) * Math.pow(1 - ph, 1.4), st ? dv : sv);
      }
    }
    const cold = S.weather.temp <= -2 && (S.clock < 545 || S.clock > 950);
    if (cold) for (let i = 0; i < R3.spray.length && n < NPUFF - 40; i++) {
      const [x, y, z, ry] = R3.spray[i], sx = Math.sin(ry), cz = Math.cos(ry);
      for (let q = 0; q < 36; q++) {
        const ph = (animT * 0.45 + q / 36 + i * 0.13) % 1, sp = (hash2(q, i, 5) - 0.5) * ph * 0.8;
        put(x + sx * ph * 1.9 + cz * sp, y + ph * 1.2 - ph * ph * 1.5, z + cz * ph * 1.9 - sx * sp, 0.2 + ph * 1.2, 0.95 * (1 - ph), dv);
      }
    }
    /* lavína: čelo ide po spádnici a dvíha za sebou oblak snehu */
    const sl = R3.slide;
    if (sl) {
      if (sl.t0 == null) sl.t0 = animT;
      const t = animT - sl.t0, run = 0.34 * (sl.path.length - 1) + 0.3, life = 1.9, K = sl.small ? 300 : 1100;
      for (let q = 0; q < K && n < NPUFF - 2; q++) {
        const tb = q / K * run, age = t - tb;
        if (age < 0 || age > life) continue;
        const f = Math.min(sl.path.length - 1.001, tb / 0.34), a = Math.floor(f), u = f - a, p0 = sl.path[a], p1 = sl.path[a + 1] || p0;
        const h1 = hash2(q, 1, 77) - 0.5, h2 = hash2(q, 2, 77) - 0.5, wide = (sl.small ? 0.7 : 1.5) + age * 0.7;
        const x = lerp(p0 % W, p1 % W, u) + 0.5 + h1 * wide, z = lerp(Math.floor(p0 / W), Math.floor(p1 / W), u) + 0.5 + h2 * wide + age * 0.25;
        put(x, hW(x, z) + 0.08 + age * (0.25 + 0.5 * hash2(q, 3, 77)), z, 0.6 + age * 1.5, 0.8 * Math.min(1, age * 8) * Math.pow(1 - age / life, 1.2), dv);
      }
      if (t > run + life) R3.slide = null;
      if (!R3.slide) staticDirty = true;                                          // oblak sadol, na svahu ostanú hrudy
    }
    puffPts.geometry.setDrawRange(0, n);
    pg.position.needsUpdate = pg.color.needsUpdate = pg.aSize.needsUpdate = true;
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
    const cnt = { vlek: 0, sedacka: 0, kabinka: 0, kotva: 0 };
    let nk = 0;
    kryty.geometry = krytGeos[badWeather() ? 1 : 0];
    for (const l of R3.peakOn ? S.lifts.concat(peakLift) : S.lifts) {
      const P = l._p3;
      if (!P) continue;
      const Tp = liftT(l), sp = l.type === 'vlek' ? (liftHas(l, 'kotvy') ? 0.45 : 1.1) : liftHas(l, 'kabiny') ? 1.2 : 1.5, ck = liftHas(l, 'kotvy') ? 'kotva' : l.type, mesh = cabins[ck];
      if (suIdle(l)) { if (l._sign) l._sign.visible = false; continue; }                // vlek má v lete zvesené závesy
      if (l._sign) l._sign.visible = true;
      const ph = l.open && S.clock < liftCloseT() && (!nightNow || l._usable) ? ((S.clock - (l._stopped || 0)) * Tp.speed) % sp : 0;   // pri poruche lanovka stojí
      l._ph = ph;
      const px = -P.uz * SIDE, pz = P.ux * SIDE;
      for (let d = ph; d < P.len; d += sp) {
        if (cnt[ck] >= 498) break;
        _m.compose(_p.set(P.ax + P.ux * d + px, P.yAt(d), P.az + P.uz * d + pz), _q.setFromEuler(_e.set(0, P.yaw, 0)), _s.set(1, 1, 1));
        if (!(R3.eye && l.type === 'vlek' && Math.hypot(_p.x - EYE.x, _p.z - EYE.z) < 0.4)) mesh.setMatrixAt(cnt[ck]++, _m);      // tyč vleku nesmie visieť pred očami
        if (Tp.cover && nk < 498) kryty.setMatrixAt(nk++, _m);
        const e = P.len - d;
        _m.compose(_p.set(P.ax + P.ux * e - px, P.yAt(e), P.az + P.uz * e - pz), _q.setFromEuler(_e.set(0, P.yaw + Math.PI, 0)), _s.set(1, 1, 1));
        mesh.setMatrixAt(cnt[ck]++, _m);
        if (Tp.cover && nk < 498) kryty.setMatrixAt(nk++, _m);
      }
      const sg = l._sign;
      if (sg) {                                                                   // tabuľa: ako dlho sa čaká
        const run = l.open && l._usable && S.clock < liftCloseT(), w = liftWait(l);
        const txt = l.work && l.work.on ? 'montáž' : l._broken > 0 ? 'porucha' : !run ? 'stojí' : l._queue.length ? Math.max(1, Math.round(w)) + ' min' : 'voľno';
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
    kryty.count = nk; kryty.instanceMatrix.needsUpdate = true;
  }

  /* Miesto hosťa na atrakcii: na hornej plošine veže alebo na plošinách lanového centra. */
  function funSpot(k) {
    const b = k.arg, cx = b.x + 0.5, cz = b.y + 0.5, q = (k.nm || 0) % 97, f = ((animT * 0.02 + k.ph) % 6.28);
    const scl = b.type === 'vyhliadka' ? 1 : 0.98;
    if (b.type === 'vyhliadka') {                                                // pri zábradlí, tvárou von
      const e = q % 4, u = ((q * 7) % 11) / 10 * 0.6 - 0.3, dx = e === 0 ? u : e === 1 ? 0.33 : e === 2 ? u : -0.33, dz = e === 0 ? 0.33 : e === 1 ? u : e === 2 ? -0.33 : u;
      return [cx + dx, seatY(cx, cz) + 0.967, cz + dz, Math.atan2(e === 1 ? 1 : e === 3 ? -1 : 0, e === 0 ? 1 : e === 2 ? -1 : 0) + Math.sin(f * 4) * 0.4];
    }
    const PO = [[-0.36, -0.34, 0.42], [0.02, -0.36, 0.56], [0.36, -0.2, 0.46], [0.3, 0.3, 0.36], [-0.3, 0.26, 0.3]];
    const t = (S.clock * 0.05 + q * 0.37) % 4, i = Math.floor(t), g = clamp((t - i) * 1.6 - 0.3, 0, 1), a = PO[i], c = PO[i + 1];
    return [cx + lerp(a[0], c[0], g) * scl, seatY(cx, cz) + lerp(a[2], c[2], g) + 0.012 - 0.05 * Math.sin(Math.PI * g), cz + lerp(a[1], c[1], g) * scl, Math.atan2(c[0] - a[0], c[1] - a[1])];
  }
  const SIDEWAYS = [1, -1].map(s => new T.Matrix4().makeRotationY(s * 1.2));
  /* prekážka, na ktorej hosť práve je; zoznam sa počíta len raz za prestavbu parku */
  const parkFeat = k => { const b = k.pb; if (b._fk !== b.ln) { b._fk = b.ln; b._ft = parkFeats(b); } return b._ft[k.pi - 1] || null; };
  const RIDE = new T.Matrix4().makeRotationX(0.32).setPosition(0, 0.05, -0.05), _m2 = new T.Matrix4();
  /* ---------- Vlastná jazda: bránky, cieľ, lyže a stopy ---------- */
  const gRun = new T.Group();
  gRun.visible = false; scene.add(gRun);
  const poleGeo = {}, runMark = new T.Mesh(new T.ConeGeometry(0.035, 0.07, 4), new T.MeshBasicMaterial({ color: '#ffc41a', fog: false }));
  runMark.rotation.x = Math.PI;
  let runFlag = null;
  function poleFor(col, s) {                                                       // tyč bránky s vlajkou smerom von
    const k = col + s;
    if (!poleGeo[k]) {
      const m = new Mdl();
      m.tube(col, 0.006, 0, -0.05, 0, 0, 0.27, 0); m.box(col, 0.13, 0.085, 0.003, s * 0.07, 0.205, 0); m.box('#f5f8fc', 0.13, 0.014, 0.004, s * 0.07, 0.205, 0);
      poleGeo[k] = m.geo();
    }
    return new T.Mesh(poleGeo[k], matV);
  }
  window.runBuild = function (r) {
    while (gRun.children.length) gRun.remove(gRun.children[0]);
    r.gates.forEach((g, i) => {
      g.p = [];
      for (const s of [-1, 1]) {
        const o = poleFor(i % 2 ? '#2b6fe0' : '#e2342b', s), lx = Math.cos(g.h), lz = -Math.sin(g.h), x = g.x + lx * s * RD.gateW, z = g.z + lz * s * RD.gateW;
        o.position.set(x, hW(x, z), z); o.rotation.order = 'YXZ'; o.rotation.y = g.h; o.castShadow = true;
        gRun.add(o); g.p.push(o);
      }
    });
    if (r.slalom) {
      const e = r.c.end, m = new Mdl(), ax = Math.cos(e.h), az = -Math.sin(e.h), y0 = hW(e.x, e.z), top = 0.62;
      for (const s of [-1, 1]) { const x = ax * s * 0.55, z = az * s * 0.55; m.tube('#e2342b', 0.016, x, hW(e.x + x, e.z + z) - y0 - 0.05, z, x, top, z); }
      const o = new T.Mesh(m.geo(), matV);
      o.position.set(e.x, y0, e.z); o.castShadow = true; o.userData.own = true; gRun.add(o);
      if (!runFlag) {
        const t = document.createElement('canvas'), c = t.getContext('2d');
        t.width = 512; t.height = 96;
        c.fillStyle = '#e2342b'; c.fillRect(0, 0, 512, 96);
        for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) for (const x0 of [0, 368]) { c.fillStyle = (i + j) % 2 ? '#fff' : '#141a22'; c.fillRect(x0 + i * 24, j * 24, 24, 24); }
        c.fillStyle = '#fff'; c.font = '800 74px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('CIEĽ', 256, 52);
        runFlag = new T.Mesh(new T.PlaneGeometry(1.1, 0.2), new T.MeshBasicMaterial({ map: new T.CanvasTexture(t), side: T.DoubleSide }));
      }
      runFlag.position.set(e.x, y0 + top - 0.1, e.z); runFlag.rotation.y = e.h + Math.PI; gRun.add(runFlag);
      gRun.add(runMark);
    }
    gRun.visible = true; R3.runTk = null; R3.runD = 0;
  };
  window.runWipe = function () {
    for (const o of gRun.children) if (o.userData.own) o.geometry.dispose();
    while (gRun.children.length) gRun.remove(gRun.children[0]);
    gRun.visible = false; hold.clear();
  };
  /* Čo sa dá na svahu trafiť: [x, z, polomer]. */
  window.runObstacles = function () {
    const out = [];
    for (let i = 0; i < inst.trees.length; i += 3) out.push([inst.trees[i], inst.trees[i + 1], 0.05]);
    for (let i = 0; i < inst.rocks.length; i += 4) if (inst.rocks[i + 2] > 0.3) out.push([inst.rocks[i], inst.rocks[i + 1], inst.rocks[i + 2] * 0.35]);
    for (const b of S.buildings) if (!isPark(b)) out.push([b.x + 0.5, b.y + 0.5, { delo: 0.12, svetlo: 0.05, zabrana: 0.3 }[b.type] || 0.4]);
    for (const l of S.lifts) {
      out.push([l.x1 + 0.5, l.y1 + 0.5, 0.3], [l.x2 + 0.5, l.y2 + 0.5, 0.3]);
      if (l._p3) l._p3.sup.slice(1, -1).forEach(s => out.push([l._p3.ax + l._p3.ux * s.d, l._p3.az + l._p3.uz * s.d, 0.045]));
    }
    return out;
  };
  /* Kto je nablízku: hostia mimo sedačiek a ratraky. */
  window.runPeople = function (r) {
    const out = [];
    for (const k of skiers) if (k._on && k.st !== 'ride' && Math.abs(k._wx - r.x) < 0.6 && Math.abs(k._wz - r.z) < 0.6) out.push([k._wx, k._wz]);
    for (const g of R3.groomers) if (g.moving) out.push([g.g.position.x, g.g.position.z, 0.17]);
    return out;
  };
  window.runReady = () => !!R3.eye && EYE.t >= 1;
  function drawRun() {
    const r = myRun, y = hW(r.x, r.z) + r.y, sh = Math.sin(r.h), ch = Math.cos(r.h);
    if (EYE.t > 0.8 && !(r.fall > 0)) { ownSki.matrix.compose(_p.set(r.x, y, r.z), _q.setFromEuler(_e2.set(r.air ? -0.1 : 0.2, r.h + r.sp, r.rail ? r.bal * 0.3 : r.w * 0.3)), _s.set(1, 1, 1)); ownSki.visible = true; }
    const q = R3.runTk, mv = q ? Math.hypot(r.x - q.x, r.z - q.z) : 0;
    if (!q || mv > 1 || r.y > 0.012) R3.runTk = { x: r.x, z: r.z, ox: ch * 0.026, oz: -sh * 0.026 };
    else if (mv > 0.03) {
      const ox = ch * 0.026, oz = -sh * 0.026, w = 0.017 + 0.03 * r.skid;
      strip(trails, q.x + q.ox, q.z + q.oz, r.x + ox, r.z + oz, w); strip(trails, q.x - q.ox, q.z - q.oz, r.x - ox, r.z - oz, w);
      Object.assign(q, { x: r.x, z: r.z, ox, oz });
    }
    r.gates.forEach((g, i) => {
      if (!g.p) return;
      const k = Math.abs(g.lat || 0) - RD.gateW;
      if (g.lat != null && Math.abs(k) < 0.08) {                                     // tyč, ktorej sa dotkol, sa skloní a vráti
        g.sw = (g.sw || 0) + R3.dt;
        g.p[g.lat < 0 ? 1 : 0].rotation.x = 1.25 * Math.exp(-g.sw * 3) * Math.cos(g.sw * 9);
      }
    });
    if (r.ghost && r.st !== 'count') {                                                // zblízka sa stráca, aby nebránil vo výhľade
      const [x, z, up, h, roll, end] = rdRivalAt(r.ghost, r.gt), a = 0.62 * smooth(clamp((Math.hypot(x - r.x, z - r.z) - 0.08) / 0.4, 0, 1)) * clamp(1 - end, 0, 1);
      rival3.visible = a > 0.01; matRival.opacity = a;
      rival3.position.set(x, hW(x, z) + up, z); rival3.rotation.set(up > 0.02 ? 0 : 0.2, h, roll);
    }
    const g = r.slalom && r.st !== 'done' ? r.gates[r.gi] || r.c.end : null;
    runMark.visible = !!g;
    if (g) runMark.position.set(g.x, hW(g.x, g.z) + (g === r.c.end ? 0.75 : 0.4) + 0.02 * Math.sin(animT * 6), g.z);
  }

  function updateSkiers() {
    let n = 0, nh = 0, nb = 0, nw = 0, ns = 0;
    const cnt = [0, 0], fine = (R3.eye || camNow.dist < 14) && R3.shadows && !LITE, cp = camera.position;
    ownSki.visible = ownBoard.visible = rival3.visible = false;
    if (myRun) drawRun();
    for (const k of skiers) {
      k._on = false;
      if (k.st === 'eat' || k.st === 'hut' || k.st === 'gone' || n >= 1398) continue;
      const bic = k.k === 'bic', foot = k.k && !bic, ski = k.st === 'ski' || k.st === 'peak';
      let x = k.x, z = k.y, y, yaw = k._yaw || 0, tilt = 0, roll = 0, turn = 0, spin = 0, fly = 0;
      if (k.st === 'ride' && k.lift && k.lift._p3) {
        const L = k.lift, P = L._p3;
        if (L.type === 'kabinka') { k._wx = P.ax + P.ux * k.p * P.len; k._wz = P.az + P.uz * k.p * P.len; k._wy = P.yAt(k.p * P.len) - 0.4; continue; }
        let d = k.p * P.len, off = 0;
        if (L.type === 'sedacka') {
          const sp = 1.5, g = liftT(L).group;
          d = clamp((L._ph || 0) + Math.round((d - (L._ph || 0)) / sp) * sp, 0, P.len);
          off = ((k.sk || 0) - (g - 1) / 2) * 0.075;
        } else if (liftT(L).group > 1) off = ((k.sk || 0) - 0.5) * 0.13;                       // dvaja na kotve
        x = P.ax + P.ux * d - P.uz * (SIDE + off); z = P.az + P.uz * d + P.ux * (SIDE + off);
        y = L.type === 'sedacka' ? P.yAt(d) - HANG.sedacka - 0.055 : hW(x, z);
        yaw = P.yaw;
      } else if (k.st === 'fun') {
        [x, y, z, yaw] = funSpot(k);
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
        if (ski && bic) {                                              // cyklista kopíruje svah a do zákrut sa nakláňa
          roll = Math.sin((k._d || 0) * 2.4 + k.ph * 40) * 0.2;
          tilt = Math.atan2(hW(x - Math.sin(yaw) * 0.08, z - Math.cos(yaw) * 0.08) - hW(x + Math.sin(yaw) * 0.08, z + Math.cos(yaw) * 0.08), 0.16);
        } else if (ski && !foot) {                                                    // oblúčiky: náklon, vytočenie a vybočenie do strany
          const ph = (k._d || 0) * 8 + k.ph * 40, sw = Math.sin(ph);
          const jp = k.pb && k.pi > 0 && k.nxt >= 0 ? parkFeat(k) : null;
          if (jp) {                                                                 // v parku ide rovno, letí a točí sa
            const q = featRide(jp, k.p);
            fly = q.y; tilt = 0.12;
            if (q.u >= 0) { const n2 = (k.nm + k.pr * 3 + jp.i) % 5, tr = jp.s ? [1, 2, 2, 0, 1][n2] : n2 % 2; spin = tr * Math.PI * smooth(q.u) * (n2 & 1 ? 1 : -1); tilt = 0.3; }
            if (tilt === 0.12) roll = 0;
          } else { roll = sw * 0.34; tilt = 0.2; turn = Math.cos(ph) * 0.42; }
          if (!jp) x += Math.cos(yaw) * sw * 0.045; if (!jp) z -= Math.sin(yaw) * sw * 0.045;
          y = hW(x, z) + fly;
        } else if (k.st === 'walk' || foot) {                                            // kolísavá chôdza v lyžiarkach
          const ph = (k._d || 0) * 38;
          y += Math.abs(Math.sin(ph)) * 0.006; roll = Math.sin(ph) * 0.07;
        }
      }
      k._lx = k.x; k._ly = k.y; k._yaw = yaw; k._roll = roll; k._turn = turn; k._spin = spin; k._fly = fly;
      k._on = true; k._wx = x; k._wy = y; k._wz = z;
      if (k.st === 'ski' && !k.k && fly > 0.01) k._tk = null;                          // vo vzduchu nenecháva stopu
      else if (k.st === 'ski' && !k.k) {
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
      const nm = k.nm || 0, sc = guestAge(k) < 14 ? 0.72 + 0.1 * ((k.ph * 7) % 1) : 0.94 + 0.16 * ((k.ph * 7) % 1), fat = 0.94 + 0.2 * ((k.ph * 13) % 1);      // deti sú menšie
      _m.compose(_p.set(x, y, z), _q.setFromEuler(_e2.set(tilt, yaw + turn + spin, roll)), _s.set(sc * fat, sc, sc * fat));
      const own = k === R3.eye && EYE.t > 0.8;                                    // vlastné telo a hlava by zakryli výhľad
      if (own && !bic) { if (!k.k) { const o = k.bd ? ownBoard : ownSki; o.matrix.copy(_m); o.visible = true; } _m.scale(_s.set(0, 0, 0)); }
      if (R3.eye && k !== R3.eye && EYE.t > 0.8 && !EYE.was && Math.hypot(x - EYE.x, z - EYE.z) < (k.st === 'ride' && k.lift && k.lift.type === 'sedacka' ? 0.1 : 0.24)) _m.scale(_s.set(0, 0, 0));      // kto stojí tesne pred očami, zakryl by celý výhľad
      const F = fine && cnt[1] < NFINE && Math.hypot(x - cp.x, y - cp.y, z - cp.z) < 9 ? 1 : 0, M = SETS[F], i = cnt[F]++;
      if (k.k) {
        if (bic) {
          /* na svahu sedí v sedle, inak má bicykel vedľa seba; na sedačke visí bicykel za operadlom */
          const on = k.st === 'ski', back = k.st === 'ride', sx = Math.sin(yaw), cz = Math.cos(yaw);
          suBike.setMatrixAt(nb, on ? _m : _m2.compose(_p.set(x + (back ? -sx * 0.17 : cz * 0.075), y, z + (back ? -cz * 0.17 : -sx * 0.075)), _q.setFromEuler(_e2.set(0, yaw + (back ? Math.PI / 2 : 0), 0)), _s.set(sc, sc, sc)));
          suBike.setColorAt(nb++, _c.set(BIKES[(nm * 3 + 2) % BIKES.length]));
          if (own) _m.scale(_s.set(0, 0, 0));
          if (on) _m.multiply(RIDE);
          suRider.setMatrixAt(nw++, _m);
        } else suHike.setMatrixAt(nh++, _m);
      } else if (k.bd) {                                                          // na doske stojí bokom, doska mieri v smere jazdy
        skBoard.setMatrixAt(ns, _m); skBoard.setColorAt(ns++, _c.set(BOARDS[nm % BOARDS.length]));
        if (ski) _m.multiply(SIDEWAYS[nm & 1]);
        M[1].setMatrixAt(i, _m2.makeScale(0, 0, 0));
      } else M[1].setMatrixAt(i, _m);
      M[0].setMatrixAt(i, _m); M[2].setMatrixAt(i, _m); M[3].setMatrixAt(i, _m);
      M[2].setColorAt(i, _c.set(HELMETS[(nm * 5 + 3) % HELMETS.length])); M[3].setColorAt(i, _c.set(PANTS[(nm * 3 + 1) % PANTS.length]));
      M[0].setColorAt(i, _c.set(JACKETS[k.ci]));
      n++;
    }
    for (const [m, q] of [[suHike, nh], [suRider, nw], [suBike, nb], [skBoard, ns]]) { m.count = q; m.instanceMatrix.needsUpdate = true; if (q && m.instanceColor) m.instanceColor.needsUpdate = true; }
    SETS.forEach((M, q) => M.forEach((m, j) => { m.count = j === 1 && S.su ? 0 : cnt[q]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }));
    /* značka nad vybraným hosťom */
    const g = sel && sel.k === 'g' ? sel.o : null;
    const w = R3.follow && R3.follow.role ? R3.follow : null, mk = w || g;                  // alebo nad sledovaným zamestnancom
    marker.visible = w ? w._on : !!(g && (g._on || (g.st === 'ride' && g.lift && g.lift.type === 'kabinka')));
    if (R3.eye) marker.visible = false;
    if (marker.visible) { marker.position.set(mk._wx, mk._wy + 0.42 + 0.04 * Math.sin(animT * 5), mk._wz); marker.rotation.y = animT * 2; }
  }

  /* ---------- Zamestnanci pri práci ---------- */

  /* Postava v rovnošate: telo je jeden model, pravá ruka druhý, aby sa mohla hýbať. */
  const SUIT = {
    vlekar: { coat: '#f07f1c', band: '#f3f7b0', pants: '#2b3341', hat: '#2b3341' },
    strojnik: { coat: '#2f5f9e', band: '#d5dbe4', pants: '#2f5f9e', hat: '#ffc41a', helmet: 1 },
    ratrak: { coat: '#39424f', band: '#ffc41a', pants: '#262d38', hat: '#c9302a' },
    zachranar: { coat: '#d3202e', band: '#ffffff', pants: '#20262f', hat: '#ffffff', helmet: 1, ski: 1 },
    kuchar: { coat: '#fbfbfb', band: '#fbfbfb', pants: '#59636f', hat: '#ffffff', chef: 1 }
  };
  function workerModel(r) {
    const c = SUIT[r], m = new Mdl(), a = new Mdl(), x = new Mdl(), sk = new Mdl();
    const cyl = (o, col, rx, hh, rz, px, py, pz, ax, az) => (hh > 0.04 && rx < 0.02 ? o.add(G.cap, col, mat(px, py, pz, rx * 1.08, hh * 0.92, rz * 1.08, ax, 0, az)) : o.add(G.cylF, col, mat(px, py, pz, rx, hh, rz, ax, 0, az)));
    cyl(m, c.coat, 0.037, 0.078, 0.026, 0, 0.146, 0); cyl(m, c.coat, 0.034, 0.024, 0.026, 0, 0.104, 0);
    cyl(m, c.band, 0.0375, 0.01, 0.0268, 0, 0.133, 0);                              // reflexný pás
    cyl(m, c.coat, 0.018, 0.016, 0.018, 0, 0.187, 0.004);
    cyl(m, c.coat, 0.0125, 0.052, 0.013, -0.043, 0.157, 0.004, -0.1, -0.22); cyl(m, c.coat, 0.0105, 0.05, 0.011, -0.05, 0.115, 0.016, -0.5, -0.05);
    m.sph('#1d2530', 0.0105, -0.051, 0.09, 0.03);
    for (const sx of [-1, 1]) { cyl(m, c.pants, 0.0145, 0.086, 0.017, sx * 0.019, 0.063, 0); m.box('#20242c', 0.024, 0.022, 0.044, sx * 0.02, 0.012, 0.006); }
    m.sph('#e8b999', 0.024, 0, 0.211, 0.006);
    if (c.chef) { cyl(m, c.hat, 0.024, 0.02, 0.024, 0, 0.234, 0); m.sph(c.hat, 0.032, 0, 0.256, 0, 0.75); m.box('#e9edf3', 0.05, 0.09, 0.006, 0, 0.105, 0.028); }
    else { m.sph(c.hat, c.helmet ? 0.03 : 0.0275, 0, 0.222, -0.002, 0.9); if (c.helmet) m.box(c.hat, 0.04, 0.006, 0.02, 0, 0.222, 0.026); else m.sph(c.band, 0.009, 0, 0.25, -0.004); }
    if (r === 'zachranar') {                                                     // biely kríž vpredu aj na chrbte, batoh a lyže
      for (const s of [-1, 1]) { m.box('#ffffff', 0.008, 0.034, 0.004, 0, 0.16, s * 0.0265); m.box('#ffffff', 0.03, 0.009, 0.004, 0, 0.162, s * 0.0268); }
      for (const sx of [-1, 1]) sk.box('#f4f6f9', 0.018, 0.006, 0.25, sx * 0.022, 0.003, 0.02);
      /* záchranné sane za hliadkou */
      x.box('#c9302a', 0.13, 0.035, 0.3, 0, 0.035, -0.42); x.box('#e9b522', 0.1, 0.03, 0.2, 0, 0.064, -0.43); x.box('#ffffff', 0.05, 0.004, 0.014, 0, 0.081, -0.43); x.box('#ffffff', 0.014, 0.004, 0.05, 0, 0.081, -0.43);
      for (const sx of [-1, 1]) x.tube('#8a93a0', 0.004, sx * 0.05, 0.05, -0.27, sx * 0.03, 0.105, -0.03);
    }
    if (r === 'strojnik') { x.box('#c9302a', 0.075, 0.04, 0.04, -0.12, 0.02, 0.05); x.box('#39424f', 0.05, 0.008, 0.008, -0.12, 0.052, 0.05); }        // kufrík s náradím
    /* pravá ruka visí z ramena dolu, os otáčania je v ramene */
    cyl(a, c.coat, 0.0125, 0.05, 0.013, 0, -0.022, 0); cyl(a, c.coat, 0.0108, 0.05, 0.011, 0, -0.062, 0.004, -0.15);
    a.sph(c.chef ? '#e8b999' : '#1d2530', 0.0105, 0, -0.09, 0.008);
    if (r === 'strojnik') a.box('#aab3c0', 0.008, 0.012, 0.075, 0, -0.092, 0.036);                       // kľúč
    if (r === 'kuchar') { a.box('#b9c2cf', 0.006, 0.006, 0.07, 0, -0.092, 0.036); a.sph('#b9c2cf', 0.013, 0, -0.095, 0.072, 0.5); }      // naberačka
    if (r === 'vlekar') a.box('#e3482f', 0.03, 0.03, 0.005, 0, -0.1, 0.012);                                  // terčík
    return { body: m.geo(), arm: a.geo(), extra: x.p.length ? x.geo() : null, ski: sk.p.length ? sk.geo() : null };
  }
  const gStaff = new T.Group();
  scene.add(gStaff);
  R3.staff = {};
  for (const r in ROLES) {
    const M = workerModel(r), g = new T.Group(), body = new T.Mesh(M.body, matV), arm = new T.Mesh(M.arm, matV), extra = M.extra ? new T.Mesh(M.extra, matV) : null, ski = M.ski ? new T.Mesh(M.ski, matV) : null;
    arm.position.set(0.045, 0.178, 0.003);
    g.add(body, arm); if (extra) g.add(extra); if (ski) g.add(ski);
    for (const o of g.children) o.castShadow = true;
    g.scale.setScalar(1.12); g.visible = false;
    gStaff.add(g);
    R3.staff[r] = { role: r, g, arm, extra, ski, _on: false, _wx: 0, _wy: 0, _wz: 0 };
  }

  /* Trasa hliadky: hore lanovkou a dolu tou istou cestou, ktorou jazdia hostia. Každý deň je na rade iná lanovka. */
  function patrolRoute() {
    const c = S.lifts.filter(l => l._p3 && l._usable && l._routes && l._routes.length);
    if (!c.length) return null;
    const l = c[evDay() % c.length], r = l._routes.find(q => q.to === l.id) || l._routes.find(q => q.to === 0) || l._routes[0], f = fields.get(r.to);
    if (!f) return null;
    let pts = [[l.x2 + 0.5, l.y2 + 0.5]], t = r.start, guard = 0;
    pts.push([t % W + 0.5, Math.floor(t / W) + 0.5]);
    while (f[t] > 0 && guard++ < 400) {
      const x = t % W, y = Math.floor(t / W);
      let best = -1, bf = f[t];
      for (const [dx, dy] of NB) { const n = (y + dy) * W + x + dx; if (inMap(x + dx, y + dy) && openT[n] && f[n] < bf && elev[n] <= elev[t] + EPS) { best = n; bf = f[n]; } }
      if (best < 0) break;
      t = best; pts.push([t % W + 0.5, Math.floor(t / W) + 0.5]);
    }
    pts.push([l.x1 + 0.5, l.y1 + 0.95]);
    for (let q = 0; q < 2; q++) {                                                // zaoblenie rohov
      const o = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; o.push([lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)], [lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]); }
      o.push(pts[pts.length - 1]); pts = o;
    }
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { l, pts, at, len: at[at.length - 1] };
  }
  const byDay = (list, k) => (list.length ? list[(evDay() + k) % list.length] : null);
  /* Kde kto práve je: { x, z, yaw, y?, arm, tilt?, roll?, bob?, hide? }. Poloha závisí len od herného času, takže sa nikam neukladá. */
  function staffSpot(r, t) {
    const c = S.clock, late = c > liftCloseT() + 20, lifts = S.lifts.filter(l => l._p3);
    const side = (l, along, off, top) => {                                       // miesto vedľa stanice; off > 0 je strana, kde sa nastupuje
      const P = l._p3, sg = top ? -1 : 1, x0 = top ? l.x2 + 0.5 : P.ax, z0 = top ? l.y2 + 0.5 : P.az;
      return { x: x0 + P.ux * along * sg - P.uz * off, z: z0 + P.uz * along * sg + P.ux * off, P };
    };
    if (r === 'ratrak') {
      const g = R3.groomers[0];
      if (g && g.moving) return { x: g.g.position.x, z: g.g.position.z, yaw: 0, arm: 0, hide: true };        // sedí v kabíne
      if (late) return null;
      if (g) return { x: g.hx + 0.36, z: g.hz + 0.2 + 0.07 * Math.sin(c * 0.11), yaw: -Math.PI / 2, arm: -1.5 + 0.35 * Math.sin(t * 5) };      // čistí stroj
      return { x: BASE_PT.x + 2.1, z: BASE_PT.y + 0.35, yaw: Math.PI, arm: -0.2 };
    }
    if (late) return null;
    if (r === 'vlekar') {
      const l = byDay(lifts.filter(q => q.open), 0) || byDay(lifts, 0);
      if (!l) return null;
      const D = STATION[l.type], p = side(l, D.d / 2 + 0.1, SIDE + 0.26);
      const busy = l._usable && !(l._broken > 0) && c < liftCloseT();
      return { x: p.x, z: p.z, yaw: p.P.yaw + Math.PI * 0.72, arm: busy ? -1.9 + 0.45 * Math.sin(t * 3.2) : -0.15 };             // máva hosťom, že môžu nastúpiť
    }
    if (r === 'strojnik') {
      const bad = lifts.find(q => q._broken > 0 || (q.work && q.work.on));
      const l = bad || byDay(lifts, 1);
      if (!l) return null;
      const D = STATION[l.type], walk = bad ? 0 : 0.16 * Math.sin(c * 0.09), p = side(l, walk, -(D.w / 2 + 0.17), !bad);
      return { x: p.x, z: p.z, yaw: p.P.yaw + (bad ? 1 : -1) * -Math.PI / 2, arm: bad ? -1.3 + 0.6 * Math.abs(Math.sin(t * 6)) : -1.1 + 0.18 * Math.sin(t * 2.4) };
    }
    if (r === 'kuchar') {
      const f = S.buildings.filter(b => BUILDINGS[b.type].cap), b = byDay(f.filter(q => q.type === 'koliba'), 0) || byDay(f, 0);
      if (!b) return null;
      const k = b.type === 'koliba', mv = 0.13 * Math.sin(c * 0.07);
      return { x: b.x + 0.5 + (k ? mv : 0.27), z: b.y + 0.5 + (k ? 0.265 : 0.36), y: k ? seatY(b.x + 0.5, b.y + 0.5) + 0.03 : null, yaw: k ? 0.5 * Math.cos(c * 0.07) : -0.9, arm: -1.25 + 0.3 * Math.sin(t * 4) };
    }
    /* horská služba */
    const R = R3.patrol;
    if (!R || c >= liftCloseT() + 15 || !S.lifts.includes(R.l)) return null;
    const P = R.l._p3, up = P.len / liftT(R.l).speed, down = R.len / (S.su ? 0.6 : 1.05), rest = 14, T0 = rest + up + down;
    let q = (c - DAY_START) % T0;
    if (q < rest) { const p = side(R.l, -0.25, -(SIDE + 0.35)); return { x: p.x, z: p.z, yaw: Math.PI * 0.1 + 0.4 * Math.sin(c * 0.4), arm: -0.25, sled: !S.su }; }
    q -= rest;
    if (q < up) {
      let d = P.len * q / up;
      if (R.l.type === 'sedacka') d = clamp((R.l._ph || 0) + Math.round((d - (R.l._ph || 0)) / 1.5) * 1.5, 0, P.len);      // na najbližšej sedačke
      const x = P.ax + P.ux * d - P.uz * SIDE, z = P.az + P.uz * d + P.ux * SIDE;
      if (R.l.type === 'kabinka') return { x, z, y: P.yAt(d) - 0.4, yaw: P.yaw, arm: 0, hide: true };
      return { x, z, y: R.l.type === 'sedacka' ? P.yAt(d) - HANG.sedacka - 0.055 : null, yaw: P.yaw, arm: -0.9 };
    }
    const d = (q - up) / down * R.len;
    let i = 1;
    while (i < R.at.length - 1 && R.at[i] < d) i++;
    const a = R.pts[i - 1], b = R.pts[i], f = clamp((d - R.at[i - 1]) / (R.at[i] - R.at[i - 1] || 1), 0, 1), w = d * 5, dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
    if (S.su) return { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), yaw: dir, roll: Math.sin(d * 38) * 0.06, arm: -0.3 + 0.5 * Math.sin(d * 38) };      // v lete ide pešo
    return { x: lerp(a[0], b[0], f) + Math.cos(dir) * Math.sin(w) * 0.05, z: lerp(a[1], b[1], f) - Math.sin(dir) * Math.sin(w) * 0.05, yaw: dir + Math.cos(w) * 0.25, tilt: 0.16, roll: Math.sin(w) * 0.2, arm: -0.7, sled: true };
  }
  let staffT = 0;
  function updateStaff(dt) {
    if (S.speed > 0 && !modalOpen) staffT += dt;
    for (const r in R3.staff) {
      const o = R3.staff[r], p = S.team && S.team.who[r], s = p && !crewAway(p) ? staffSpot(r, staffT) : null;
      o._on = !!s; o.g.visible = !!s && !s.hide;
      if (!s) continue;
      o._wx = s.x; o._wz = s.z; o._wy = s.y == null ? hW(s.x, s.z) + 0.004 : s.y;
      if (s.hide) continue;
      o.g.position.set(s.x, o._wy, s.z);
      o.g.rotation.set(s.tilt || 0, s.yaw, s.roll || 0, 'YXZ');
      if (R3.eye === o && EYE.t > 0.8) o.g.visible = false;                      // vlastné telo by zakrylo výhľad
      o.arm.rotation.set(s.arm, 0, r === 'vlekar' ? 0.25 : 0.12);
      if (o.ski) o.ski.visible = !S.su;
      if (o.extra) o.extra.visible = r !== 'zachranar' || !!s.sled;
    }
  }
  window.pickStaff3D = function (ev) {
    const r = cv.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    let best = null, bd = 18;
    for (const k in R3.staff) {
      const o = R3.staff[k];
      if (!o._on || !o.g.visible) continue;
      _v.set(o._wx, o._wy + 0.13, o._wz).project(camera);
      if (_v.z > 1) continue;
      const d = Math.hypot((_v.x + 1) / 2 * r.width - mx, (1 - _v.y) / 2 * r.height - my);
      if (d < bd) { bd = d; best = k; }
    }
    window.pickD = bd;
    return best;
  };

  /* Ratrak na svahu pod kurzorom, vráti jeho poradie alebo -1. */
  window.pickGroomer3D = function (ev) {
    const r = cv.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, f = r.height / 2 / Math.tan(camera.fov * Math.PI / 360);
    let best = -1, bd = 1;
    R3.groomers.forEach((g, i) => {
      if (!g.moving || eyeCab() === g) return;
      const q = g.g.position;
      _v.set(q.x, q.y + 0.15, q.z).project(camera);
      if (_v.z > 1 || _v.z < -1) return;
      const d = Math.hypot((_v.x + 1) / 2 * r.width - mx, (1 - _v.y) / 2 * r.height - my) / Math.max(22, 0.3 * f / Math.max(0.4, camera.position.distanceTo(q)));
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  };

  function updateGroomers() {
    const tour = R3.tour, work = !S.su && S.clock > liftCloseT() + 12 && tour.length > 1;
    for (const g of R3.groomers) {
      g.moving = work;
      if (!work) { g.lx = null; g.yaw = null; g.k = null; g.g.position.set(g.hx, hW(g.hx, g.hz) + 0.01, g.hz); g.g.rotation.set(0, 0, 0); continue; }
      const t = (S.clock - liftCloseT() - 12) * 0.9 + g.i * tour.length / R3.groomers.length, k = Math.floor(t) % (tour.length - 1), f = t - Math.floor(t);
      /* dielom prechádza oblúkom od hrany k hrane; keď ďalší diel nesusedí, presunie sa naň naraz */
      const at = q => { const c = tour[q]; return [c % W + 0.5, (c - c % W) / W + 0.5]; }, near1 = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1.5;
      const c = at(k), p0 = k ? at(k - 1) : c, p1 = at(k + 1), a = near1(p0, c) ? [(p0[0] + c[0]) / 2, (p0[1] + c[1]) / 2] : c, b = near1(p1, c) ? [(p1[0] + c[0]) / 2, (p1[1] + c[1]) / 2] : c;
      const e = 1 - f, x = e * e * a[0] + 2 * e * f * c[0] + f * f * b[0], z = e * e * a[1] + 2 * e * f * c[1] + f * f * b[1], y = hW(x, z);
      const vx = e * (c[0] - a[0]) + f * (b[0] - c[0]), vz = e * (c[1] - a[1]) + f * (b[1] - c[1]), want = Math.hypot(vx, vz) > 0.02 ? Math.atan2(vx, vz) : g.yaw || 0;
      const dc = g.lc == null ? 9 : Math.abs(S.clock - g.lc);
      if (g.k != null && k !== g.k && !near1(at(Math.min(g.k, tour.length - 1)), c) && dc < 2) { g.lx = null; g.yaw = null; }
      g.k = k; g.lc = S.clock;
      g.yaw = g.yaw == null ? want : g.yaw + wrapA(want - g.yaw) * (1 - Math.exp(-dc * 7));       // na konci pruhu sa otočí na mieste
      const yaw = g.yaw, sy = Math.sin(yaw) * 0.22, cy = Math.cos(yaw) * 0.22, pitch = Math.atan2(hW(x - sy, z - cy) - hW(x + sy, z + cy), 0.44), roll = Math.atan2(hW(x + cy, z - sy) - hW(x - cy, z + sy), 0.44);
      if (g.lx != null && Math.hypot(x - g.lx, z - g.lz) < 6) strip(wipes, g.lx, g.lz, x + Math.sin(yaw) * 0.1, z + Math.cos(yaw) * 0.1, 0.46, 1);
      g.lx = x; g.lz = z;
      g.g.position.set(x, y + 0.01, z);
      g.g.rotation.set(pitch, yaw, roll, 'YXZ');
      if (S.speed > 0 && !modalOpen && camNow.dist < 22 && Math.hypot(x - camNow.tx, z - camNow.tz) < camNow.dist) emitSpray(x - sy * 1.6 + cy * (Math.random() * 1.6 - 0.8), y, z - cy * 1.6 - sy * (Math.random() * 1.6 - 0.8), -sy * 0.5, -cy * 0.5, 1);      // sneh od frézy
    }
    for (const g of R3.groomers) g.g.visible = !(cab.visible && eyeCab() === g);      // z kabíny vidno vlastný vnútrajšok, nie vonkajší model
    /* svetlomety najbližších ratrakov osvetlia sneh pred nimi */
    const near = R3.groomers.filter(g => g.moving).sort((a, b) => Math.hypot(a.g.position.x - camNow.tx, a.g.position.z - camNow.tz) - Math.hypot(b.g.position.x - camNow.tx, b.g.position.z - camNow.tz));
    snowU.uHeadK.value = near.length ? duskNow * (eyeCab() ? 0.4 : 0.62) : 0;
    snowU.uHead.value.forEach((h, i) => {
      const g = near[i] && near[i].g;
      if (g) h.set(g.position.x + Math.sin(g.rotation.y) * 0.14, g.position.z + Math.cos(g.rotation.y) * 0.14, Math.sin(g.rotation.y), Math.cos(g.rotation.y)); else h.set(-99, -99, 0, 1);
    });
  }

  function updateOverlay() {
    const key = [tool.kind, tool.type, hover && hover.x, hover && hover.y, liftStart && liftStart.x, liftStart && liftStart.y, sel && sel.k, sel && (sel.k === 'g' ? 0 : sel.o.id || sel.o.x), sel && sel.k !== 'g' && sel.o.y, inst.ver, modalOpen, mapLayer, mapLayer ? Math.floor(animT * 2) : 0, S.av.load, S.snow, S.buildings.length].join('|');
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
      { const hw = el.offsetWidth / 2 + 4; el.style.left = clamp((_v.x + 1) / 2 * cv.clientWidth, hw, Math.max(hw, cv.clientWidth - hw)) + 'px'; } el.style.top = ((1 - _v.y) / 2 * cv.clientHeight) + 'px';
    }
  }

  window.draw3D = function (dtR) {
    if (!R3.ready) return;
    animT += dtR;
    updateGroomers();                                                            // pred kamerou, ktorá môže sedieť v kabíne
    updateCamera(dtR);
    updateLight();
    if (R3.needCast) {
      R3.needCast = false;
      for (const g of [gStatic, gLifts, gGroom]) g.traverse(o => { if (o.isMesh && (o.material === matV || o.material === matPark)) { o.castShadow = true; o.receiveShadow = true; } });
    }
    natU.uT.value = animT; natU.uWind.value = S.weather.type === 'blizzard' ? 3.2 : S.weather.type === 'snow' ? 1.2 : 0.6;
    poles.count = camNow.dist < 34 ? R3.poleN || 0 : 0;
    updateShadow();
    skyDome.position.copy(camera.position);
    /* slabý stroj: keď obraz dlhodobo trhá, postupne sa vypne zatienenie so žiarou, zmenší rozlíšenie a nakoniec tiene */
    const now = performance.now(), fd = (now - R3.lastNow) / 1000;
    R3.lastNow = now;
    if (fd > 0 && fd < 0.7 && !document.hidden && document.hasFocus()) {
      R3.ft = R3.ft * 0.97 + Math.min(fd, 0.15) * 0.03;
      if (++R3.fn > 240 && R3.ft > 0.041) slower();
    }
    updateLifts();
    R3.frame = (R3.frame || 0) + 1; R3.dt = Math.min(0.1, dtR);
    newDayTracks();
    updateStaff(dtR);
    updateSkiers();
    updateProjects();
    flushTracks();
    updateSpray(dtR);
    if (R3.slots.length && RS) cars.count = Math.min(R3.slots.length, 600, Math.round(R3.slots.length * clamp(skiers.length * (1 - trainShare()) / Math.max(1, RS.parking), 0, 1)));
    else cars.count = 0;
    updateParticles(dtR);
    updateOverlay();
    FX.render();
  };
  R3.camera = camera; R3.renderer = renderer; R3.scene = scene; R3.sun = sun;
})();
