'use strict';
/* Biela dolina: obrazové efekty 3D scény.
   Obloha s oblakmi, veľhory na obzore a dokončenie hotového obrazu: tieň v kútoch a pod stavbami,
   žiara svetiel, tiene oblakov nad dolinou a ladenie farieb. Dokončenie potrebuje WebGL 2; kde nie je
   alebo stroj nestíha, scéna sa kreslí priamo ako predtým. */

const FX = { level: 0 };                         // 0 = priamo na plátno, 1 = vyhladenie a farby, 2 = všetko

if (MODE3D) (() => {
  const T = THREE;

  /* Zistí vopred, či sa oplatí zapnúť dokončenie obrazu: plátno sa potom zakladá bez vlastného vyhladzovania. */
  FX.can = (() => {
    if (window.innerWidth < 760 || !T.WebGLMultisampleRenderTarget) return false;                       // telefón šetrí batériu
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ok = !!gl && !!gl.getExtension('EXT_color_buffer_float') && gl.getParameter(gl.MAX_SAMPLES) >= 4;
      const lose = gl && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return ok;
    } catch (e) { return false; }
  })();

  const NOISE = `
    float tn(vec2 p) { return texture2D(uNoise, p).z; }`;

  /* ---------- Obloha ---------- */

  FX.sky = function (noise) {
    const U = {
      top: { value: new T.Color() }, hor: { value: new T.Color() }, sunDir: { value: new T.Vector3(0, 1, 0) }, sunCol: { value: new T.Color(1, 1, 1) },
      sunK: { value: 1 }, starK: { value: 0 }, uNoise: { value: noise }, uT: { value: 0 }, uCover: { value: 0.3 }, uCloudK: { value: 1 }, uLit: { value: new T.Color(1, 1, 1) }, uDim: { value: new T.Color(0.7, 0.78, 0.9) }
    };
    const m = new T.Mesh(new T.SphereGeometry(420, 32, 20), new T.ShaderMaterial({
      uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD; uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunK; uniform float starK;
        uniform sampler2D uNoise; uniform float uT; uniform float uCover; uniform float uCloudK; uniform vec3 uLit; uniform vec3 uDim;
        ${NOISE}
        float cl(vec2 p) {
          vec2 w = vec2(tn(p * 0.9 + 0.3), tn(p * 0.9 + 0.7)) - 0.5;                       // zvírenie, aby oblaky neboli len škvrny
          p += w * 0.1;
          return tn(p) * 0.52 + tn(p * 2.7 + uT * 0.004) * 0.27 + tn(p * 6.9 - uT * 0.003) * 0.14 + tn(p * 17.0) * 0.07;
        }
        void main(){
          vec3 d = normalize(vD);
          float h = clamp(d.y * 1.5, 0.0, 1.0);
          vec3 c = mix(hor, top, pow(h, 0.6));
          float s = max(dot(d, sunDir), 0.0);
          c += sunCol * (pow(s, 70.0) * 0.26 + pow(s, 8.0) * 0.13) * sunK;
          float veil = 0.0;
          if (d.y > 0.012 && uCloudK > 0.0) {
            vec2 p = d.xz / (d.y + 0.16) * 0.062 + vec2(uT * 0.0011, uT * 0.0004);
            float n = cl(p), th = mix(0.66, 0.36, uCover), a = smoothstep(th, th + 0.15, n);
            float n2 = cl(p + sunDir.xz * 0.018), thick = clamp((n - th) * 4.0, 0.0, 1.0);
            float lit = clamp(0.62 + (n - n2) * 3.4 - thick * 0.3, 0.0, 1.0);
            vec3 cc = mix(uDim, uLit, lit) + sunCol * pow(s, 14.0) * (1.0 - thick) * 0.35 * sunK;
            veil = a * uCloudK * smoothstep(0.012, 0.16, d.y);
            c = mix(c, cc, veil * 0.94);
          }
          c += sunCol * smoothstep(0.99925, 0.9997, s) * 2.6 * sunK * (1.0 - veil * 0.85);
          if (starK > 0.0) {
            vec3 q = d * 150.0, f = floor(q), o = fract(q) - 0.5;
            float r = fract(sin(dot(f, vec3(12.9898, 78.233, 37.719))) * 43758.5453), b = fract(r * 91.7);
            c += vec3(0.85, 0.92, 1.0) * step(0.9966, r) * smoothstep(0.42, 0.05, length(o)) * (0.35 + 1.1 * b * b) * (0.8 + 0.2 * sin(uT * 2.0 + r * 900.0)) * starK * (1.0 - veil) * smoothstep(0.03, 0.25, d.y);
          }
          gl_FragColor = vec4(c, 1.0);
        }`
    }));
    m.renderOrder = -10; m.frustumCulled = false; m.userData.U = U;
    return m;
  };

  /* ---------- Veľhory na obzore ----------
     Prstenec, ktorý nadväzuje na krajinu za mapou a smerom von sa dvíha do hrebeňov. Dolina ostáva na východ a západ otvorená. */
  FX.far = function (noise, sky) {
    const U = { uNoise: { value: noise }, hor: sky.hor, sunDir: sky.sunDir, uTint: { value: new T.Color(1, 1, 1) }, uSunK: { value: 1 }, uWarm: { value: new T.Color(1, 1, 1) }, uHaze: { value: 0.4 }, uCover: { value: 1 }, uSu: { value: 0 } };
    const mt = new T.ShaderMaterial({
      uniforms: U, extensions: { derivatives: true },
      vertexShader: 'varying vec3 vP; varying vec3 vN; varying float vZ; varying float vM; attribute float aM; void main(){ vP = position; vN = normal; vM = aM; vec4 v = modelViewMatrix * vec4(position, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec3 vP; varying vec3 vN; varying float vZ; varying float vM; uniform sampler2D uNoise; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 uTint; uniform vec3 uWarm;
        uniform float uSunK; uniform float uHaze; uniform float uCover; uniform float uSu;
        ${NOISE}
        void main(){
          vec2 p = vP.xz * 0.006;
          vec3 g = texture2D(uNoise, p * 1.7).xyz * 0.6 + texture2D(uNoise, p * 5.3 + vP.y * 0.01).xyz * 0.4 - 0.5;
          vec3 n = normalize(vN + vec3(g.x, 0.0, g.y) * 0.95 * vM);
          float big = tn(p * 0.8 + 0.2), nz = tn(p * 3.1 + 0.6), fine = tn(vec2(p.x * 9.0 + p.y * 4.0, vP.y * 0.05 + p.y * 7.0));
          /* strmé steny ostávajú holé, v žliabkoch leží sneh */
          float steep = smoothstep(0.7, 0.46, n.y + (nz - 0.5) * 0.4 + (fine - 0.5) * 0.34);
          vec3 rock = mix(vec3(0.40, 0.43, 0.50), vec3(0.62, 0.63, 0.67), fine);
          vec3 low = mix(vec3(0.5, 0.54, 0.37), vec3(0.62, 0.62, 0.45), nz), snow = vec3(0.95, 0.97, 1.0);
          vec3 c = mix(low, rock, smoothstep(9.0, 22.0, vP.y + nz * 8.0));
          float cov = mix(uCover, smoothstep(22.0, 34.0, vP.y + (nz - 0.5) * 16.0) * 0.8, uSu);
          c = mix(c, snow, cov * (1.0 - steep * smoothstep(5.0, 14.0, vP.y)));
          c = mix(c, rock * 0.95, steep * smoothstep(5.0, 14.0, vP.y));
          /* pás lesa */
          float wood = smoothstep(0.46, 0.56, big * 0.55 + nz * 0.45) * smoothstep(15.0, 10.0, vP.y + (nz - 0.5) * 7.0) * smoothstep(0.02, 0.3, vM);
          vec3 tree = mix(mix(vec3(0.17, 0.26, 0.25), vec3(0.16, 0.3, 0.17), uSu), snow * 0.8, 0.26 * uCover * (1.0 - uSu) * fine);
          c = mix(c, tree, wood * 0.85);
          float nl = max(dot(n, sunDir), 0.0);
          vec3 amb = vec3(0.60, 0.70, 0.90) * mix(1.12, 0.92, uSunK);
          c *= mix(amb * 1.1, amb * 0.82 + uWarm * pow(nl, 1.2) * 0.66, uSunK);
          c *= uTint;
          float hz = uHaze * smoothstep(20.0, 250.0, vZ) + (1.0 - uHaze) * 0.35 * smoothstep(12.0, -2.0, vP.y) * smoothstep(60.0, 160.0, vZ);
          gl_FragColor = vec4(mix(c, hor, clamp(max(hz, smoothstep(0.75, 1.0, uHaze) * smoothstep(10.0, 90.0, vZ)), 0.0, 1.0)), 1.0);
        }`
    });
    const mesh = new T.Mesh(new T.BufferGeometry(), mt);
    mesh.frustumCulled = false; mesh.renderOrder = -5; mesh.userData.U = U;
    /* x0..z1 je okraj podrobnej krajiny */
    mesh.userData.build = (x0, x1, z0, z1) => {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, A = 256, R = 30, pos = [], am = [], ind = [], ridge = (x, z, k) => 1 - Math.abs(2 * vnoise(x, z, seed + k) - 1);
      for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
        const an = (i % A) / A * Math.PI * 2, sx = Math.sin(an), sz = Math.cos(an);
        const e = Math.min(sx ? ((sx > 0 ? x1 : x0) - cx) / sx : 1e9, sz ? ((sz > 0 ? z1 : z0) - cz) / sz : 1e9) - 1, g = 250 * Math.pow(j / R, 1.35);
        const x = cx + sx * (e + g), z = cz + sz * (e + g), m = smooth(clamp((g - 14) / 70, 0, 1));
        const open = 1 - 0.8 * Math.exp(-Math.pow((z - 30 - Math.abs(x - cx) * 0.06) / 26, 2));                       // dolina pokračuje do strán
        const w1 = (vnoise(x * 0.02, z * 0.02, seed + 905) - 0.5) * 26, r1 = ridge((x + w1) * 0.021, (z - w1) * 0.021, 901), r2 = ridge(x * 0.05 + 7, z * 0.05, 902), r3 = ridge(x * 0.13, z * 0.13 + 3, 903);
        const pk = (Math.pow(r1, 1.7) * 30 + r1 * r2 * 15 + r1 * r3 * 6 + 4) * open * (0.55 + 0.75 * vnoise(x * 0.011 + 5, z * 0.011, seed + 904));
        pos.push(x, hW(x, z) * (1 - m) + pk * m - (j ? 0 : 0.35), z); am.push(m);
      }
      for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; ind.push(a, c, b, b, c, d); }
      const old = mesh.geometry, gm = new T.BufferGeometry();
      gm.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); gm.setAttribute('aM', new T.Float32BufferAttribute(am, 1)); gm.setIndex(ind); gm.computeVertexNormals();
      const na = gm.attributes.normal;                                              // šev prstenca
      for (let j = 0; j <= R; j++) { const a = j * (A + 1), b = a + A; for (const k of ['X', 'Y', 'Z']) { const v = (na['get' + k](a) + na['get' + k](b)) / 2; na['set' + k](a, v); na['set' + k](b, v); } }
      mesh.geometry = gm; old.dispose();
    };
    return mesh;
  };

  /* ---------- Dokončenie obrazu ---------- */

  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; qs.add(quad);
  const pass = (uniforms, frag) => new T.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, fog: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'precision highp float; varying vec2 vUv;\n' + frag });
  const V = v => ({ value: v });

  /* noise = opakovateľný šum, z jeho modrej zložky sú tiene oblakov */
  FX.init = function (renderer, scene, camera, noise) {
    const HF = T.HalfFloatType, rt = (o) => new T.WebGLRenderTarget(4, 4, Object.assign({ type: HF, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false }, o));
    let S0 = null, A = null, w = 0, h = 0;
    const inv = new T.Matrix4(), invW = new T.Matrix4();
    const aoM = pass({ tD: V(null), uInv: V(inv), uPx: V(new T.Vector2()), uF: V(1), uRad: V(0.5), uMax: V(40) }, `
      uniform sampler2D tD; uniform mat4 uInv; uniform vec2 uPx; uniform float uF; uniform float uRad; uniform float uMax;
      vec3 vp(vec2 uv) { vec4 p = uInv * vec4(vec3(uv, texture2D(tD, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main() {
        if (texture2D(tD, vUv).x >= 0.99999) { gl_FragColor = vec4(1.0, 9999.0, 0.0, 1.0); return; }
        vec3 P = vp(vUv), r = vp(vUv + vec2(uPx.x, 0.0)), l = vp(vUv - vec2(uPx.x, 0.0)), u = vp(vUv + vec2(0.0, uPx.y)), b = vp(vUv - vec2(0.0, uPx.y));
        vec3 dx = abs(r.z - P.z) < abs(P.z - l.z) ? r - P : P - l, dy = abs(u.z - P.z) < abs(P.z - b.z) ? u - P : P - b;
        vec3 n = normalize(cross(dx, dy));
        float px = min(uRad * uF / -P.z, uMax), rad = px * -P.z / uF, r2 = rad * rad, sum = 0.0;
        float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
        for (int i = 0; i < 11; i++) {
          float a = (float(i) + 0.5) / 11.0, an = rot + a * 6.2831853 * 3.0;
          vec3 v = vp(vUv + vec2(cos(an), sin(an)) * a * px * uPx) - P;
          float vv = dot(v, v), f = max(r2 - vv, 0.0) / r2;
          sum += f * f * f * max((dot(v, n) - 0.012 * rad - 0.0006 * -P.z) / (sqrt(vv) * rad * 0.6 + 0.06 * r2), 0.0) * rad;
        }
        gl_FragColor = vec4(clamp(1.0 - sum * 0.72, 0.0, 1.0), -P.z, 0.0, 1.0);
      }`);
    const abM = pass({ tA: V(null), uDir: V(new T.Vector2()) }, `
      uniform sampler2D tA; uniform vec2 uDir;
      void main() {
        vec2 c = texture2D(tA, vUv).xy; float s = c.x * 0.26, w = 0.26;
        for (int i = 1; i <= 3; i++) for (int k = -1; k <= 1; k += 2) {
          vec2 q = texture2D(tA, vUv + uDir * float(i * k)).xy;
          float g = (i == 1 ? 0.2 : i == 2 ? 0.12 : 0.06) * max(0.0, 1.0 - abs(q.y - c.y) / (0.02 * c.y + 0.04));
          s += q.x * g; w += g;
        }
        gl_FragColor = vec4(s / w, c.y, 0.0, 1.0);
      }`);
    const brM = pass({ tC: V(null), uPx: V(new T.Vector2()), uThr: V(1) }, `
      uniform sampler2D tC; uniform vec2 uPx; uniform float uThr;
      void main() {
        vec3 s = vec3(0.0);
        for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, mod(float(i), 2.0) * 2.0 - 1.0); vec3 c = min(texture2D(tC, vUv + o * uPx).rgb, vec3(6.0)); float l = max(c.r, max(c.g, c.b)); s += c * max(l - uThr, 0.0) / max(l, 0.001); }
        gl_FragColor = vec4(s * 0.25, 1.0);
      }`);
    const blM = pass({ tC: V(null), uDir: V(new T.Vector2()) }, `
      uniform sampler2D tC; uniform vec2 uDir;
      void main() {
        vec3 s = texture2D(tC, vUv).rgb * 0.227;
        s += (texture2D(tC, vUv + uDir * 1.385).rgb + texture2D(tC, vUv - uDir * 1.385).rgb) * 0.316;
        s += (texture2D(tC, vUv + uDir * 3.231).rgb + texture2D(tC, vUv - uDir * 3.231).rgb) * 0.0703;
        gl_FragColor = vec4(s, 1.0);
      }`);
    const U = FX.U = {
      tC: V(null), tD: V(null), tA: V(null), tB: V(null), tB2: V(null), uNoise: V(noise), uInvW: V(invW), uCam: V(new T.Vector3()), uHalf: V(new T.Vector2()), uFull: V(0),
      uAO: V(0.85), uAoC: V(new T.Color(0.42, 0.52, 0.74)), uBloom: V(0.2), uCl: V(new T.Vector4(0, 0, 0, 0.5)), uExp: V(1), uSat: V(1.08), uCon: V(1), uLow: V(new T.Color(0, 0, 0)), uHigh: V(new T.Color(1, 1, 1)), uVig: V(0.13)
    };
    const coM = pass(U, `
      uniform sampler2D tC; uniform sampler2D tD; uniform sampler2D tA; uniform sampler2D tB; uniform sampler2D tB2; uniform sampler2D uNoise; uniform mat4 uInvW; uniform vec3 uCam; uniform vec2 uHalf; uniform float uFull;
      uniform float uAO; uniform vec3 uAoC; uniform float uBloom; uniform vec4 uCl; uniform float uExp; uniform float uSat; uniform float uCon; uniform vec3 uLow; uniform vec3 uHigh; uniform float uVig;
      vec3 shoulder(vec3 x) { vec3 y = max(x - 0.72, 0.0) / 0.28; return min(x, 0.72) + 0.28 * (1.0 - exp(-y * 1.05)) ; }
      void main() {
        vec3 c = min(texture2D(tC, vUv).rgb, vec3(6.0));
        if (uFull > 0.5) {
          float d = texture2D(tD, vUv).x;
          if (d < 0.99999) {
            vec4 q = uInvW * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0); vec3 P = q.xyz / q.w; float z = distance(P, uCam);
            /* zatienenie z polovičného obrazu, len z bodov v rovnakej hĺbke */
            vec2 f = fract(vUv / uHalf - 0.5), b = (floor(vUv / uHalf - 0.5) + 0.5) * uHalf; float s = 0.0, w = 0.0001;
            for (int i = 0; i < 4; i++) {
              vec2 o = vec2(mod(float(i), 2.0), i < 2 ? 0.0 : 1.0), a = texture2D(tA, b + o * uHalf).xy;
              float k = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y) * (0.02 + max(0.0, 1.0 - abs(a.y - z) / (0.06 * z + 0.05))) + 0.0005;
              s += a.x * k; w += k;
            }
            float ao = s / w; ao = 1.0 - (1.0 - ao) * uAO;
            c *= mix(uAoC, vec3(1.0), ao);
            /* tiene oblakov plávajú po doline */
            if (uCl.z > 0.0) {
              vec2 p = P.xz * 0.0062 + uCl.xy; float n = texture2D(uNoise, p).z * 0.68 + texture2D(uNoise, p * 2.9 + 0.31).z * 0.32;
              c *= mix(vec3(1.0), vec3(0.70, 0.79, 0.94), smoothstep(uCl.w, uCl.w + 0.13, n) * uCl.z);
            }
          }
          c += (texture2D(tB, vUv).rgb * 0.55 + texture2D(tB2, vUv).rgb * 0.6) * uBloom;
        }
        c *= uExp;
        float l = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(vec3(l), c, uSat);
        c = mix(c * uLow, c * uHigh, smoothstep(0.1, 0.85, l));                                   // chladné tiene, teplé svetlá
        c = shoulder(max((c - 0.5) * uCon + 0.5, 0.0));
        vec2 e = vUv - 0.5; c *= 1.0 - uVig * smoothstep(0.12, 0.62, dot(e, e) * 1.3);
        c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`);
    const A1 = rt({ minFilter: T.NearestFilter, magFilter: T.NearestFilter }), A2 = rt({ minFilter: T.NearestFilter, magFilter: T.NearestFilter }), B1 = rt(), B2 = rt(), C1 = rt(), C2 = rt();
    FX.size = (nw, nh) => {
      if (nw === w && nh === h) return;
      w = nw; h = nh;
      if (S0) { S0.depthTexture.dispose(); S0.dispose(); }
      S0 = new T.WebGLMultisampleRenderTarget(w, h, { type: HF, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, stencilBuffer: false });
      S0.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType); S0.samples = 4;
      const h2 = v => Math.max(1, v >> 1);
      A1.setSize(h2(w), h2(h)); A2.setSize(h2(w), h2(h));
      B1.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)); B2.setSize(B1.width, B1.height);
      C1.setSize(Math.max(1, w >> 4), Math.max(1, h >> 4)); C2.setSize(C1.width, C1.height);
    };
    const run = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qs, qc); };
    FX.render = () => {
      if (!FX.level) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(S0); renderer.render(scene, camera);
      const info = FX.info = [renderer.info.render.calls, renderer.info.render.triangles], sm = renderer.shadowMap.autoUpdate, ac = renderer.autoClear;
      renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
      U.tC.value = S0.texture; U.uFull.value = FX.level > 1 ? 1 : 0;
      if (FX.level > 1) {
        inv.copy(camera.projectionMatrix).invert(); invW.copy(camera.matrixWorld).multiply(inv); U.uCam.value.setFromMatrixPosition(camera.matrixWorld);
        aoM.uniforms.tD.value = U.tD.value = S0.depthTexture; aoM.uniforms.uPx.value.set(1 / A1.width, 1 / A1.height);
        aoM.uniforms.uF.value = A1.height * 0.5 * camera.projectionMatrix.elements[5]; aoM.uniforms.uMax.value = A1.height * 0.075;
        run(aoM, A1);
        for (let q = 0; q < 2; q++) { abM.uniforms.tA.value = A1.texture; abM.uniforms.uDir.value.set((1 + q) / A1.width, 0); run(abM, A2); abM.uniforms.tA.value = A2.texture; abM.uniforms.uDir.value.set(0, (1 + q) / A1.height); run(abM, A1); }
        U.tA.value = A1.texture; U.uHalf.value.set(1 / A1.width, 1 / A1.height);
        const blur = (src, a, b, n) => { let s = src; for (let q = 0; q < n; q++) { blM.uniforms.tC.value = s.texture; blM.uniforms.uDir.value.set((1 + q) / a.width, 0); run(blM, b); blM.uniforms.tC.value = b.texture; blM.uniforms.uDir.value.set(0, (1 + q) / a.height); run(blM, a); s = a; } };
        brM.uniforms.tC.value = S0.texture; brM.uniforms.uPx.value.set(1 / w, 1 / h); run(brM, B1);
        blur(B1, B1, B2, 2); blur(B1, C1, C2, 3);
        U.tB.value = B1.texture; U.tB2.value = C1.texture;
      }
      run(coM, null);
      renderer.shadowMap.autoUpdate = sm; renderer.autoClear = ac;
      renderer.info.render.calls = info[0]; renderer.info.render.triangles = info[1];
    };
    FX.bloomThr = brM.uniforms.uThr; FX.aoRad = aoM.uniforms.uRad;
    FX.level = FX.can ? 2 : 0;
  };
})();
