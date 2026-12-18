import * as THREE from '../vendor/three.module.min.js';

/* One shader draws every sheet. A "form" is just a set of numbers:
   A = corrugation height, P = corrugation pitch, T = thickness, R = multiwall cells (0..1). */

const PROFILE = /* glsl */ `
  uniform float A, P, T, W, L;
  float lin(float a, float b, float u) { return clamp((u - a) / (b - a), 0., 1.); }
  float prof(float x) {
    float u = fract(x / P);
    float rib = lin(.08, .2, u) - lin(.4, .52, u);
    float minor = max(0., 1. - abs(u - .68) / .03) + max(0., 1. - abs(u - .86) / .03);
    return A * (rib + minor * .09);
  }`;

const vert = /* glsl */ `
  attribute vec4 aD;               // u, side (-1..1), z (0..1), kind (0 surface, 1 cut edge)
  varying vec3 vW; varying vec3 vL; varying float vK;
  ${PROFILE}
  void main() {
    float x = aD.x * W, e = .012;
    float d = (prof(x + e) - prof(x - e)) / (2. * e);
    vec2 n = normalize(vec2(-d, 1.));
    vec3 p = vec3(x, prof(x), -aD.z * L);
    p.xy += n * aD.y * T * .5;
    vL = vec3(x, aD.y, aD.z * L); vK = aD.w;
    vec4 w = modelMatrix * vec4(p, 1.);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const frag = /* glsl */ `
  uniform float T, R, O, F, J, uMat; uniform vec3 tint;
  varying vec3 vW; varying vec3 vL; varying float vK;
  float line(float d, float w) { float a = fwidth(d) + 1e-5; return 1. - smoothstep(w - a, w + a, abs(d)); }
  void main() {
    vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
    vec3 V = normalize(cameraPosition - vW);
    if (dot(N, V) < 0.) N = -N;
    vec3 Ld = normalize(vec3(-.62, .7, .34));
    float nl = clamp(dot(N, Ld) * .5 + .5, 0., 1.);
    vec3 Rf = reflect(-V, N);
    float fres = pow(1. - clamp(dot(N, V), 0., 1.), 3.);
    float sky = smoothstep(.0, 1., Rf.y);
    float box = smoothstep(.10, .16, Rf.x) * (1. - smoothstep(.34, .46, Rf.x)) + .7 * smoothstep(-.62, -.5, Rf.x) * (1. - smoothstep(-.42, -.3, Rf.x));
    vec3 c; float a;

    float cell = .30, cx = mod(vL.x, cell) - cell * .5;
    float dx = cell * .5 - abs(cx);

    if (uMat < .5) {                               // polycarbonate
      if (vK > .5) {                               // cut edge carries the light
        float solid = 1.;
        float y = vL.y * T * .5;
        float web = max(line(dx, .012), max(line(T * .5 - abs(y), .03), line(y, .010)));
        web = max(web, line(abs(cx) * T / cell * 1.0 - abs(y), .008));
        c = mix(vec3(.90, .97, 1.), tint, .25);
        a = mix(solid * .95, .16 + .84 * web, R);
      } else {
        c = mix(tint * (.62 + .5 * nl), vec3(1.), .45 * box + .35 * fres);
        a = .11 + .15 * (1. - nl) + .20 * box + .42 * fres;
        a += R * (.10 + .22 * line(dx, .016));
      }
      a *= O * (1. - smoothstep(F * .35, F, vL.z));
    } else if (uMat < 1.5) {                       // PVC
      c = tint * mix(vec3(.66, .74, .82), vec3(1.04), smoothstep(.3, 1., nl)) + .04 * box;
      float jx = 3.1 * .5 - abs(mod(vL.x, 3.1) - 3.1 * .5);   // cladding joints
      c = mix(c, tint * vec3(.50, .62, .72), J * line(jx, .022));
      if (vK > .5) c = tint * vec3(.74, .80, .86);
      a = O;
    } else {                                       // metal
      c = tint * (.45 + .55 * nl) + .22 * box + .16 * sky;
      if (vK > .5) c = tint * .55;
      a = O;
    }
    gl_FragColor = vec4(clamp(c, 0., 1.), clamp(a, 0., 1.));
  }`;

function sheetGeometry(parts, seg = 1100) {
  const d = [], idx = [];
  const strip = (f, n) => {
    const b = d.length / 4;
    for (let i = 0; i <= n; i++) d.push(...f(i / n, 0), ...f(i / n, 1));
    for (let i = 0; i < n; i++) { const k = b + i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  };
  if (parts.includes('bottom')) strip((u, v) => [u, -1, v, 0], seg);
  if (parts.includes('top')) strip((u, v) => [u, 1, v, 0], seg);
  if (parts.includes('edge')) {
    strip((u, v) => [0, v * 2 - 1, u, 1], 1);
    strip((u, v) => [1, v * 2 - 1, u, 1], 1);
    strip((u, v) => [u, v * 2 - 1, 0, 1], seg);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aD', new THREE.Float32BufferAttribute(d, 4));
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((d.length / 4) * 3), 3));
  g.setIndex(idx);
  return g;
}

class Sheet extends THREE.Group {
  constructor(kind, tint, order) {
    super();
    this.u = { A: { value: 0.5 }, P: { value: 2.3 }, T: { value: 0.07 }, W: { value: 12 }, L: { value: 18 }, R: { value: 0 }, F: { value: 90 }, J: { value: 0 }, O: { value: 1 }, uMat: { value: kind }, tint: { value: new THREE.Color().setRGB(...tint) } };
    const clear = kind === 0;
    const mat = () => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: !clear, side: THREE.DoubleSide });
    (clear ? ['bottom', 'top', 'edge'] : [['bottom', 'top', 'edge']]).forEach((p, i) => {
      const m = new THREE.Mesh(sheetGeometry([].concat(p)), mat());
      m.frustumCulled = false; m.renderOrder = order + i;
      this.add(m);
    });
  }
  set(s) { for (const k in s) if (this.u[k]) this.u[k].value = s[k]; this.visible = this.u.O.value > 0.01; }
}

/* ---------- choreography: numbers only, blended between beats ---------- */
const PC = [0.80, 0.93, 1.0], ICE = [0.86, 0.90, 0.92];
const base = {
  cx: 0, cy: 5.2, cz: 15, pitch: 17, sx: 0.2, sy: 0,
  pcx: -3.6, pcy: 1.75, pcA: 0.62, pcP: 2.3, pcT: 0.07, pcR: 0, pcO: 1, pcW: 14, pcL: 20, pcRx: 0, r: PC[0], g: PC[1], b: PC[2],
  pvx: -5.4, pvy: -1.05, pvA: 0.62, pvP: 2.3, pvT: 0.07, pvO: 1, pvW: 16, pvL: 20, pvRx: 0, pvz: 0, pvJ: 0,
  pr: 0.98, pg: 0.985, pb: 1, pcF: 90,
  cap: 0, mO: 0, mx: -9, sh: 0.2,
};
const S = (o) => ({ ...base, ...o });

const FORMS = [
  S({ cz: 14, sy: -0.12, sx: 0.16, pcL: 26, pcF: 24, pcO: 0.8, pvL: 4.4, pcx: -3.2, pvx: -4.9, pcy: 1.95, pvy: -0.75 }),
  S({ cz: 12.6, cy: 4.5, sx: 0.23, sy: -0.07, pcA: 0.78, pvA: 0.78, pcx: -2.9, pvx: -4.1 }),
  S({ cz: 12.6, cy: 4.9, sx: 0.23, sy: -0.06, pcA: 0, pvA: 0, pcT: 0.22, pvT: 0.26, pcx: -2.9, pvx: -4.1 }),
  S({ cz: 9.6, cy: 3.7, sx: 0.25, sy: -0.12, pcA: 0, pvA: 0, pcT: 0.78, pcR: 1, pcy: 0.35, pcx: -2.2, pvy: -6, pvO: 0, pvT: 0.26, sh: 0.1 }),
  S({ cz: 16.5, cy: 4.3, pitch: 9, sx: 0.23, sy: -0.06, pcA: 0, pcT: 0.3, pcR: 1, pcy: 2.5, pcx: -3.7, pcW: 13, pcL: 9.6, pcRx: 9, pvA: 0, pvT: 0.2, pvx: -3.5, pvy: -2.4, pvz: -9, pvW: 12.6, pvL: 6.1, pvRx: 90, pvJ: 1, cap: 1, sh: 0.12 }),
];
const OFF = { pvO: 0, pvy: -5 };
const TECH = [
  S({ ...OFF, cz: 13, cy: 4.7, sx: 0.12, sy: -0.08, pcx: 2.6, pcy: -0.6, pcA: 0.72, pcW: 11, mO: 1, mx: -3.2 }),
  S({ ...OFF, cz: 15, cy: 3.6, pitch: 8, sx: 0.2, sy: -0.05, pcx: -3.4, pcy: 0.2, pcA: 0.5, pcL: 13, r: ICE[0], g: ICE[1], b: ICE[2] }),
  S({ cz: 12, cy: 5.2, pitch: 20, sx: 0.23, sy: -0.06, pcO: 0, pcy: 5, pvx: -3.4, pvy: -0.6, pvA: 0, pvT: 0.3, pvL: 16 }),
  S({ ...OFF, cz: 13, cy: 4.7, sx: 0.23, sy: -0.08, pcx: -3.2, pcy: -0.4, pcA: 0.72, pcO: 1, r: 0.86, g: 0.98, b: 0.84 }),
];
// Phones get their own framing: further back, sheets in the lower half, clear of the text.
const PHONE = [
  [{ pcF: 9, sy: -0.295 }, { sy: -0.36, pcL: 10, pvL: 11, pvy: 0 }, { sy: -0.33, pcL: 11, pvL: 12, pvy: -0.3 }, { sy: -0.31 }, { sy: -0.24, cz: 26 }],
  [{ sy: -0.31, mx: -5.2, pcx: 0.9, pcL: 14 }, { sy: -0.2 }, { sy: -0.31, pvL: 13 }, { sy: -0.33 }],
];
const phone = (s, i, film) => ({ ...s, cz: s.cz * 1.28, sx: s.sx * 0.35 + 0.1, pcx: s.pcx + 0.6, pvx: s.pvx + (s.pvRx ? 0.6 : 1.1), ...PHONE[film][Math.min(i, PHONE[film].length - 1)] });

const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createScene() {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 120);

  const pc = new Sheet(0, PC, 10), pvc = new Sheet(1, [0.97, 0.98, 1], 2), metal = new Sheet(2, [0.47, 0.54, 0.6], 2);
  metal.u.P.value = 1.55; metal.u.A.value = 0.46; metal.u.T.value = 0.05; metal.u.W.value = 5.2;
  scene.add(pc, pvc, metal);

  // soft contact shadow on an implied floor
  const shU = { o: { value: 0.2 }, r: { value: new THREE.Vector4() } };
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(70, 60).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: shU, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: 'uniform float o; uniform vec4 r; varying vec3 w; void main(){ float s=1.5; float a=smoothstep(r.x-s,r.x+s,w.x)*(1.-smoothstep(r.y-s,r.y+s,w.x))*smoothstep(r.z-s,r.z+s,-w.z)*(1.-smoothstep(r.w-s*3.,r.w+s*3.,-w.z)); gl_FragColor=vec4(0.,.1,.17,a*o); }',
  }));
  shadow.position.y = -2.4; shadow.renderOrder = 0;
  scene.add(shadow);

  // joining profiles for panel systems
  const capShape = new THREE.Shape();
  capShape.moveTo(-0.2, -0.1); capShape.lineTo(-0.2, 0.22); capShape.quadraticCurveTo(-0.18, 0.4, 0, 0.4); capShape.quadraticCurveTo(0.18, 0.4, 0.2, 0.22); capShape.lineTo(0.2, -0.1);
  const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 12, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -12);
  const capMat = [new THREE.MeshBasicMaterial({ color: 0x24506b, transparent: true }), new THREE.MeshLambertMaterial({ color: 0xe8f1f5, transparent: true })];
  const caps = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(capGeo, capMat); m.renderOrder = 14; scene.add(m); return m; });
  // floor and front posts, so the roof and the PALCLAD wall read as one small building
  const roomMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, -0.5), roomMat);
  floor.renderOrder = 1; scene.add(floor);
  const postMat = new THREE.MeshLambertMaterial({ color: 0xe8f1f5, transparent: true });
  const posts = [0, 3].map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1, 0.16).translate(0, 0.5, 0), postMat); m.renderOrder = 9; scene.add(m); return m; });
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6fa3c0, 2.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-6, 9, 5); scene.add(sun);

  // SolarSmart rays: 0 visible passes, 1 infrared reflects, 2 ultraviolet stops
  const rayGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 8).translate(0, 0.5, 0);
  const rayMat = [0xffffff, 0xc92a12, 0x5b36b0].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true }));
  const down = new THREE.Vector3(0.42, -1, -0.05).normalize(), up = new THREE.Vector3(0.42, 1, -0.05).normalize(), Y = new THREE.Vector3(0, 1, 0);
  const rays = [];
  for (let i = 0; i < 15; i++) {
    const type = [0, 1, 0, 2, 1][i % 5];
    const a = new THREE.Mesh(rayGeo, rayMat[type]), b = type < 2 ? new THREE.Mesh(rayGeo, rayMat[type]) : null;
    a.quaternion.setFromUnitVectors(Y, down);
    if (b) b.quaternion.setFromUnitVectors(Y, type ? up : down);
    a.renderOrder = 16; if (b) b.renderOrder = type ? 16 : 5;
    scene.add(a); if (b) scene.add(b);
    rays.push({ a, b, type, x: -1.9 + i * 0.66, z: -1 - ((i * 2.3) % 5), d: (i % 4) * 0.05 });
  }

  // dots: microbes for HYG, feedstock granules for BioBase
  const N = 620, rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), new THREE.MeshLambertMaterial({ transparent: true }), N);
  dots.frustumCulled = false; dots.renderOrder = 8; scene.add(dots);
  const seeds = Array.from({ length: N }, () => ({ u: rnd(), z: rnd() ** 1.5, r: 0.045 + rnd() ** 3 * 0.15, a: rnd(), b: rnd(), c: rnd() }));
  const M = new THREE.Matrix4(), bug = new THREE.Color(0x1f5f52), gran = new THREE.Color(0x245c1f);

  let w = 1, h = 1, small = false;
  function resize(W, H) {
    w = W; h = H; small = W <= 800;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 2));
    renderer.setSize(W, H, false);
  }

  const v = new THREE.Vector3();
  const project = (x, y, z) => { v.set(x, y, z).project(cam); return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h]; };

  /** film 0 = forms, 1 = technologies. i = beat, t = blend to next beat, q = progress inside beat, intro = 0..1 */
  function render(film, i, t, q, intro = 1) {
    const set = film ? TECH : FORMS;
    let a = set[i], b = set[Math.min(i + 1, set.length - 1)];
    if (small) { a = phone(a, i, film); b = phone(b, i + 1, film); }
    const s = {};
    for (const k in a) s[k] = mix(a[k], b[k], t);
    const is = (n) => (film ? (i === n ? 1 - ss(0, 0.5, t) : i + 1 === n ? ss(0.5, 1, t) : 0) : 0);
    const local = (n) => (i === n ? q : 0);

    cam.aspect = w / h;
    cam.position.set(s.cx, s.cy, s.cz);
    cam.rotation.set(-s.pitch * Math.PI / 180, 0, 0);
    cam.setViewOffset(w, h, -s.sx * w, s.sy * h, w, h);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // MetalMatch: our pitch and height slide to the metal roof's, then the sheet laps onto it
    let { pcA, pcP, pcx, pcL, pcO } = s;
    if (film && i === 0) {
      const m = ss(0.12, 0.62, q);
      pcA = mix(pcA, metal.u.A.value, m); pcP = mix(pcP, metal.u.P.value, m);
      pcx = mix(pcx, s.mx + 3 * metal.u.P.value, ss(0.6, 0.95, q));
      pcP = mix(pcP, base.pcP, t); pcA = mix(pcA, b.pcA, t); pcx = mix(pcx, b.pcx, t);
    }
    // BioBase: the sheet extrudes as the granules arrive
    const bio = is(3), bioQ = i === 3 ? q : 0;
    if (bio) { const g = ss(0.25, 0.85, bioQ); pcL = mix(0.01, s.pcL, g); pcO *= mix(0, 1, ss(0.2, 0.35, bioQ)); }
    if (film && i === 2) pcO = 0;

    pc.children.forEach((m) => (m.material.depthTest = !(film && i === 0)));   // lapped over the metal, never z-fighting it
    const lift = s.pcRx * Math.PI / 180;
    pc.position.set(pcx, s.pcy, 0); pc.rotation.x = lift;
    pc.set({ A: pcA, P: pcP, T: s.pcT, R: s.pcR, O: pcO, W: s.pcW, L: pcL * intro });
    pc.u.tint.value.setRGB(s.r, s.g, s.b); pc.u.F.value = s.pcF; pvc.u.tint.value.setRGB(s.pr, s.pg, s.pb);
    pvc.position.set(s.pvx, s.pvy, s.pvz); pvc.rotation.x = s.pvRx * Math.PI / 180; pvc.u.J.value = s.pvJ;
    pvc.set({ A: s.pvA, T: s.pvT, O: s.pvO ** 2.5, W: s.pvW, L: s.pvL * Math.min(1, intro * 1.15) });
    metal.position.set(s.mx, s.pcy - 0.12, 0); metal.set({ O: film ? s.mO : 0 });

    caps.forEach((m, n) => {
      const c = ss(0.15 + n * 0.12, 0.6 + n * 0.12, film ? 0 : s.cap);
      m.visible = c > 0.01;
      m.position.set(pcx + 0.25 + n * 3.1, s.pcy + s.pcT * 0.5 + (1 - c) * 5, 0.02); m.rotation.x = lift; m.scale.z = pcL / 12;
      m.material.forEach((x) => (x.opacity = c));
    });

    const room = film ? 0 : ss(0.5, 1, s.cap);
    floor.visible = room > 0.01; roomMat.opacity = room * 0.16;
    floor.position.set(s.pvx, -2.4, 0); floor.scale.set(12.6, 1, 9);
    posts.forEach((m, n) => {
      m.visible = room > 0.01; postMat.opacity = room;
      m.position.set(pcx + 0.25 + n * 9.3, -2.4, -0.25); m.scale.y = s.pcy + 2.25;
    });

    const lowX = s.pvO > 0.5 && !s.pvRx ? s.pvx : pcx;
    shU.r.value.set(lowX + 0.8, lowX + 15, 0.2, film && bio ? pcL : 15); shU.o.value = s.sh * (bio ? ss(0.3, 0.8, bioQ) : 1);

    // rays
    const solar = is(1), sq = local(1), reach = small ? 2.8 : 4.5;
    rays.forEach((r) => {
      const on = solar > 0.01;
      r.a.visible = on; if (r.b) r.b.visible = on;
      if (!on) return;
      const hit = v.set(pcx + 3.4 + r.x, s.pcy + 0.32, r.z).clone();
      const inn = ss(0.04 + r.d, 0.36 + r.d, sq), out = ss(0.36 + r.d, 0.75 + r.d, sq);
      r.a.position.copy(hit).addScaledVector(down, -reach); r.a.scale.set(1, Math.max(0.001, reach * inn), 1);
      if (r.b) { r.b.position.copy(hit); r.b.scale.set(1, Math.max(0.001, (r.type ? reach * 0.86 : 3.2) * out), 1); }
    });
    rayMat.forEach((m) => (m.opacity = solar));

    // dots
    const hyg = is(2), hq = local(2);
    dots.visible = hyg > 0.01 || bio > 0.01;
    if (dots.visible) {
      const isBio = bio > hyg;
      dots.material.color.copy(isBio ? gran : bug); dots.material.opacity = Math.max(hyg, bio);
      seeds.forEach((d, n) => {
        let x, y, z, r;
        if (isBio) {
          const k = ss(d.z * 0.45 + d.a * 0.1, d.z * 0.45 + 0.4 + d.a * 0.1, bioQ);
          x = mix(s.pcx - 2 + d.a * 15, s.pcx + d.u * 11, k); y = mix(small ? 0.7 + d.b * 1.3 : 2.2 + d.b * 2.4, s.pcy + 0.1, k * k); z = mix(-d.c * (small ? 4 : 9), -d.z * 14, k);
          r = d.r * 1.15 * (1 - ss(0.9, 1, k)) * ss(0, 0.06, bioQ + 0.05);
        } else {
          const wave = d.u * 0.5 + d.z * 0.15 + d.a * 0.12;
          x = s.pvx + 0.2 + d.u * 11; z = -0.15 - d.z * 13; y = s.pvy + s.pvT * 0.5 + d.r * 0.35;
          r = d.r * (1 - ss(0.12 + wave * 0.9, 0.24 + wave * 0.9, hq));
        }
        M.makeScale(r || 1e-5, (isBio ? r : r * 0.6) || 1e-5, r || 1e-5).setPosition(x, y, z);
        dots.setMatrixAt(n, M);
      });
      dots.instanceMatrix.needsUpdate = true;
    }

    renderer.render(scene, cam);
    return {
      pc: project(pcx, s.pcy - 0.1, 0), pvc: project(s.pvx, s.pvy - 0.1, 0),
      roof: project(pcx + 0.5, s.pcy + pcL * Math.sin(lift) + 0.6, -pcL * Math.cos(lift)),
      wall: project(s.pvx + 0.28, 0.2, s.pvz + 0.1),
    };
  }

  return { canvas, render, resize };
}
