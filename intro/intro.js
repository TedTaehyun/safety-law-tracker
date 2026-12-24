/* 브랜드 인트로 (약 14초): 건설 → 디스플레이 공장 → 화장품 제조·연구실·매장·본사 → 해외 법인 → AI와 결합한 새로운 안전관리
   선(모서리)과 면(평면 음영)으로 단순하게, 장면 사이는 빠른 카메라 이동으로 잇는다.
   빌드: intro/build.sh → assets/intro.js (three.js 포함 한 파일). index.html의 머리 스크립트가 run()을 부른다. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const END = 15.2;   // 이 시각에 이력서로 넘어가기 시작
const C = {
  bg: 0x05090c, face: 0x13262d, face2: 0x1b343c, line: 0xd3eaef, grid: 0x163039,
  yellow: 0xf2c230, blue: 0x4fb3ff, rose: 0xf2a1b3, ivory: 0xf1ebe0, mint: 0x7fe6c4,
  warm: 0xffc979, teal: 0x3fd0c9, cyan: 0x7fe6ff, green: 0x16a35e,
};

/* ---------- 작은 도구 ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const io3 = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const io5 = x => x < .5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2;
const out3 = x => 1 - Math.pow(1 - x, 3);
const outBack = x => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
const lerp = (a, b, k) => a + (b - a) * k;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* 장면 묶음: 재질을 모아 두었다가 한꺼번에 나타나고 사라지게 한다 */
class Stage {
  constructor(scene, x = 0) { this.g = new THREE.Group(); this.g.position.x = x; scene.add(this.g); this.mats = new Map(); this.all = []; }
  m(kind, color, op = 1) {
    const k = kind + color + op;
    if (!this.mats.has(k)) {
      const mat = kind === 'line' ? new THREE.LineBasicMaterial({ color, transparent: true, opacity: op })
        : kind === 'glow' ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, toneMapped: false, side: THREE.DoubleSide })
          : new THREE.MeshLambertMaterial({ color, flatShading: true, transparent: true, opacity: op, side: THREE.DoubleSide });
      mat.userData.base = op; this.mats.set(k, mat); this.all.push(mat);
    }
    return this.mats.get(k);
  }
  /* 면 + 모서리 선 */
  solid(geo, color = C.face, { line = C.line, lineOp = .85, faceOp = 1, glow = false } = {}) {
    const g = new THREE.Group();
    if (faceOp > 0) g.add(new THREE.Mesh(geo, this.m(glow ? 'glow' : 'face', color, faceOp)));
    if (line != null) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), this.m('line', line, lineOp)));
    return g;
  }
  lines(pts, color = C.line, op = .85) {
    return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), this.m('line', color, op));
  }
  fade(a) { this.all.forEach(m => m.opacity = m.userData.base * a); this.g.visible = a > .002; }
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);   // 바닥 기준 상자
const at = (o, x, y, z) => (o.position.set(x, y, z), o);

/* ---------- 실행 ---------- */
export function run(root, { onEnd } = {}) {
  const canvas = root.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.setClearColor(C.bg, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(C.bg, 14, 34);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 200);
  scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xcfefff, 0x0a1418, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(6, 10, 7); scene.add(sun);

  /* 바닥 격자 (건설~본사 구간 전체에 깔린다) */
  const floor = new Stage(scene);
  {
    const p = [];
    for (let x = -14; x <= 120; x += 1.5) p.push(V(x, 0, -8), V(x, 0, 8));
    for (let z = -8; z <= 8; z += 1.5) p.push(V(-14, 0, z), V(120, 0, z));
    floor.g.add(floor.lines(p, C.grid, .9));
  }

  /* 1. 건설: 타워크레인이 서고 건물이 층층이 올라간다 */
  const s1 = new Stage(scene, 0);
  const floors = [], FL = 9, FH = .62;
  for (let i = 0; i < FL; i++) {
    const f = new THREE.Group();
    f.add(s1.solid(box(4, .14, 3), C.face2));
    for (const [x, z] of [[-1.9, -1.4], [0, -1.4], [1.9, -1.4], [-1.9, 1.4], [0, 1.4], [1.9, 1.4]])
      f.add(at(s1.solid(box(.09, FH - .14, .09), C.face, { lineOp: .6 }), x, .14, z));
    if (i % 2 === 0) f.add(at(new THREE.Mesh(new THREE.PlaneGeometry(3.8, FH - .2), s1.m('glow', C.blue, .16)), 0, .14 + (FH - .14) / 2, 1.42));
    s1.g.add(f); floors.push(f);
  }
  const crane = new THREE.Group();
  {
    const H = 7.6, m = .32, p = [];
    for (let y = 0; y < H; y += .38) p.push(V(-m / 2, y, 0), V(m / 2, y + .38, 0), V(m / 2, y, 0), V(-m / 2, y + .38, 0));
    p.push(V(-m / 2, 0, 0), V(-m / 2, H, 0), V(m / 2, 0, 0), V(m / 2, H, 0));
    crane.add(s1.lines(p, C.yellow, .95));
    const jib = new THREE.Group(); jib.position.y = H;
    const q = [V(-2.2, 0, 0), V(6, 0, 0), V(-2.2, .3, 0), V(6, .3, 0)];
    for (let x = -2.2; x < 6; x += .4) q.push(V(x, 0, 0), V(x + .4, .3, 0));
    q.push(V(0, .3, 0), V(0, 1.3, 0), V(0, 1.3, 0), V(6, .3, 0), V(0, 1.3, 0), V(-2.2, .3, 0));
    jib.add(s1.lines(q, C.yellow, .95));
    jib.add(at(s1.solid(box(.9, .5, .5), C.yellow, { line: C.line, faceOp: .9 }), -1.9, -.5, 0));
    crane.add(jib); crane.userData.jib = jib;
    const cable = s1.lines([V(0, 0, 0), V(0, 1, 0)], C.line, .7); crane.add(cable); crane.userData.cable = cable;
    const load = s1.solid(box(.7, .35, .5), C.yellow, { faceOp: .85 }); crane.add(load); crane.userData.load = load;
  }
  crane.position.set(-3.6, 0, -.6); s1.g.add(crane);

  /* 2. 디스플레이 공장: 큰 공장 안에서 패널이 흐르고 로봇 팔이 돌고 TV가 켜진다 */
  const s2 = new Stage(scene, 30);
  const hall = new THREE.Group(); s2.g.add(hall);
  hall.add(s2.solid(box(17, .16, 7), C.face2));
  hall.add(at(s2.solid(box(17, 4, .16), C.face, { lineOp: .55 }), 0, 0, -3.5));
  hall.add(at(s2.solid(box(.16, 4, 7), C.face, { lineOp: .55 }), -8.5, 0, 0));
  {
    const p = [];   // 톱니 지붕
    for (let i = 0; i < 7; i++) {
      const x0 = -8.5 + i * 17 / 7, x1 = x0 + 17 / 7;
      for (const z of [-3.5, 3.5]) p.push(V(x0, 4, z), V(x0, 5.1, z), V(x0, 5.1, z), V(x1, 4, z));
      p.push(V(x0, 5.1, -3.5), V(x0, 5.1, 3.5), V(x1, 4, -3.5), V(x1, 4, 3.5));
    }
    hall.add(s2.lines(p, C.line, .5));
  }
  hall.add(at(s2.solid(box(15, .55, 1.3), C.face2), -.5, .16, .6));
  const panels = [];
  for (let i = 0; i < 9; i++) { const pn = s2.solid(box(1.05, .05, .78), C.blue, { glow: true, faceOp: .55, line: C.cyan, lineOp: .9 }); hall.add(pn); panels.push(pn); }
  const arms = [];
  for (const x of [-4, 0, 4]) {
    const a = new THREE.Group(); a.position.set(x, .16, -.6);
    a.add(s2.solid(new THREE.CylinderGeometry(.28, .34, .5, 10).translate(0, .25, 0), C.face2));
    const up = new THREE.Group(); up.position.y = .5; a.add(up);
    up.add(s2.solid(box(.16, 1.3, .16), C.blue, { faceOp: .7 }));
    const fore = new THREE.Group(); fore.position.y = 1.3; up.add(fore);
    fore.add(at(s2.solid(box(1.1, .14, .14), C.blue, { faceOp: .7 }), .55, 0, 0));
    a.userData = { up, fore }; hall.add(a); arms.push(a);
  }
  const tvs = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const tv = new THREE.Group(); tv.position.set(9.6 + c * 1.45, .3 + r * .95, -1.2 + c * .25);
    tv.add(s2.solid(box(1.3, .8, .08), C.face, { lineOp: .9 }));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.18, .68), new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: 0, toneMapped: false }));
    scr.material.userData.base = 1; s2.all.push(scr.material);
    scr.position.set(0, .4, .05); tv.add(scr); tv.userData.scr = scr;
    s2.g.add(tv); tvs.push(tv);
  }

  /* 3. 화장품 생산라인: 병이 흐르며 채워지고 뚜껑이 닫힌다 */
  const s3 = new Stage(scene, 60);
  s3.g.add(at(s3.solid(box(11, .5, 1.1), C.face2), 0, 0, 0));
  const bottles = [];
  for (let i = 0; i < 10; i++) {
    const b = new THREE.Group();
    b.add(s3.solid(new THREE.CylinderGeometry(.2, .2, .62, 14).translate(0, .31, 0), i % 2 ? C.rose : C.ivory, { faceOp: .9, lineOp: .5 }));
    const cap = s3.solid(new THREE.CylinderGeometry(.13, .13, .2, 12).translate(0, .1, 0), C.face2, { line: C.rose, lineOp: .9 });
    cap.position.y = .62; b.add(cap); b.userData.cap = cap;
    s3.g.add(b); bottles.push(b);
  }
  const nozzles = [-1.2, .3, 1.8].map(x => { const n = s3.solid(box(.12, .4, .12), C.face2, { line: C.rose, lineOp: 1 }); n.position.set(x, 1.45, 0); s3.g.add(n); return n; });
  s3.g.add(at(s3.solid(box(4.4, .14, .3), C.face2, { lineOp: .8 }), .3, 1.95, 0));
  for (const x of [-1.9, 2.5]) s3.g.add(at(s3.solid(box(.12, 1.95, .12), C.face2, { lineOp: .8 }), x, 0, -.45));

  /* 4. 연구실: 실험대, 플라스크, 분자 모형 */
  const s4 = new Stage(scene, 76);
  s4.g.add(s4.solid(box(5.4, .9, 1.7), C.face2));
  const flaskGeo = new THREE.LatheGeometry([[0, 0], [.42, 0], [.45, .05], [.42, .3], [.14, .75], [.14, 1.05], [.17, 1.1]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
  for (const [x, s] of [[-1.7, 1], [-.7, .8], [1.9, .9]]) {
    const f = s4.solid(flaskGeo, C.mint, { faceOp: .18, glow: true, line: C.mint, lineOp: .5 }); f.scale.setScalar(s); f.position.set(x, .9, .1); s4.g.add(f);
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(.36 * s, .42 * s, .22 * s, 16), s4.m('glow', C.mint, .55)); liq.position.set(x, .9 + .12 * s, .1); s4.g.add(liq);
  }
  {
    const p = [];   // 시험관 거치대
    for (let i = 0; i < 5; i++) { const x = .1 + i * .28; p.push(V(x, .9, .3), V(x, 1.6, .3)); }
    p.push(V(-.05, 1.2, .3), V(1.35, 1.2, .3), V(-.05, .95, .3), V(1.35, .95, .3));
    s4.g.add(s4.lines(p, C.line, .7));
  }
  const mol = new THREE.Group(); mol.position.set(0, 2.6, 0); s4.g.add(mol);
  {
    const ps = [V(0, 0, 0), V(.7, .3, 0), V(-.6, .4, .3), V(.1, -.6, .4), V(.3, .2, -.7), V(-.4, -.4, -.5)];
    ps.forEach((p, i) => mol.add(at(new THREE.Mesh(new THREE.SphereGeometry(i ? .1 : .16, 12, 8), s4.m('glow', i ? C.mint : C.ivory, .6)), p.x, p.y, p.z)));
    mol.add(s4.lines(ps.slice(1).flatMap(p => [ps[0], p]).concat([ps[1], ps[4], ps[2], ps[5]]), C.mint, .8));
  }

  /* 5. 매장: 쇼윈도와 진열대 */
  const s5 = new Stage(scene, 92);
  s5.g.add(s5.solid(box(6.4, .1, 3.2), C.face2));
  s5.g.add(at(s5.solid(box(6.4, 3.2, .1), C.face, { lineOp: .55 }), 0, 0, -1.6));
  s5.g.add(at(s5.solid(box(.1, 3.2, 3.2), C.face, { lineOp: .55 }), -3.2, 0, 0));
  s5.g.add(at(s5.solid(box(.1, 3.2, 3.2), C.face, { lineOp: .55 }), 3.2, 0, 0));
  s5.g.add(at(s5.solid(box(6.6, .14, 3.4), C.face2), 0, 3.2, 0));
  {
    const aw = new THREE.Group(); aw.position.set(0, 3.1, 1.7); aw.rotation.x = -.5; s5.g.add(aw);
    for (let i = 0; i < 8; i++) aw.add(at(new THREE.Mesh(new THREE.PlaneGeometry(.8, .7), s5.m('face', i % 2 ? C.ivory : C.warm, .9)), -2.8 + i * .8, 0, 0));
    s5.g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(2.6, .45), s5.m('glow', C.warm, .45)), 0, 3.55, 1.72));
  }
  const goods = [];
  for (let r = 0; r < 3; r++) {
    s5.g.add(at(s5.solid(box(5.2, .06, .5), C.line, { faceOp: .3, lineOp: .5 }), 0, .55 + r * .8, -1.2));
    for (let i = 0; i < 9; i++) {
      const gd = s5.solid(i % 3 ? new THREE.CylinderGeometry(.09, .09, .32, 10).translate(0, .16, 0) : box(.2, .3, .16), [C.rose, C.ivory, C.warm][i % 3], { faceOp: .9, lineOp: .3 });
      gd.position.set(-2.3 + i * .57, .61 + r * .8, -1.2); s5.g.add(gd); goods.push(gd);
    }
  }

  /* 6. 본사: 격자 외관의 큰 정육면체 건물 */
  const s6 = new Stage(scene, 108);
  const hq = new THREE.Group(); s6.g.add(hq);
  hq.add(s6.solid(box(5.2, 5.6, 5.2), C.face2, { lineOp: 1, line: C.line }));
  const lit = [];
  {
    const p = [];
    for (let i = 1; i < 13; i++) { const x = -2.6 + i * 5.2 / 13; p.push(V(x, 0, 2.61), V(x, 5.6, 2.61), V(2.61, 0, x), V(2.61, 5.6, x)); }
    for (let j = 1; j < 7; j++) { const y = j * .8; p.push(V(-2.6, y, 2.61), V(2.6, y, 2.61), V(2.61, y, -2.6), V(2.61, y, 2.6)); }
    hq.add(s6.lines(p, C.line, .45));
    const cw = 5.2 / 13, wm = s6.m('glow', C.warm, .5);
    for (let k = 0; k < 46; k++) {
      const side = rnd() < .5, i = rnd() * 13 | 0, j = rnd() * 7 | 0;
      const w = new THREE.Mesh(new THREE.PlaneGeometry(cw * .8, .64), wm);
      const u = -2.6 + (i + .5) * cw, y = j * .8 + .4;
      if (side) { w.rotation.y = Math.PI / 2; w.position.set(2.63, y, u); } else w.position.set(u, y, 2.63);
      w.userData.on = 8.95 + rnd() * .55; hq.add(w); lit.push(w);
    }
    hq.userData.lit = lit;
  }

  /* 7. 지구: 한국에서 해외 법인으로 선이 뻗어 나간다 */
  const GX = 140, R = 3.1;
  const s7 = new Stage(scene, GX);
  const globe = new THREE.Group(); globe.position.y = .3; s7.g.add(globe);
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * .985, 48, 32), s7.m('face', 0x0a171c, 1)));
  const gridMat = s7.m('line', C.teal, .55);
  {
    const p = [];
    for (let lat = -60; lat <= 60; lat += 30) for (let i = 0; i < 64; i++) p.push(ll(lat, i / 64 * 360), ll(lat, (i + 1) / 64 * 360));
    for (let lon = 0; lon < 360; lon += 30) for (let i = 0; i < 32; i++) p.push(ll(-90 + i / 32 * 180, lon), ll(-90 + (i + 1) / 32 * 180, lon));
    globe.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(p), gridMat));
  }
  function ll(lat, lon, r = R) {
    const ph = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180;
    return V(-r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
  }
  const KR = ll(37.5, 127);
  const DEST = [[40.7, -74], [43.7, -79.4], [31.2, 121.5], [1.35, 103.8], [51.5, -.1], [35.7, 139.7], [20.8, 106.7]];   // 미국·캐나다·중국·싱가포르·영국·일본·베트남
  const arcs = DEST.map(([la, lo], i) => {
    const b = ll(la, lo), mid = KR.clone().add(b).multiplyScalar(.5);
    const c = mid.clone().normalize().multiplyScalar(R * (1.08 + KR.distanceTo(b) * .13));
    const curve = new THREE.QuadraticBezierCurve3(KR, c, b);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(60)), s7.m('line', C.cyan, .95));
    line.geometry.setDrawRange(0, 0); globe.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), s7.m('glow', 0xffffff, 1)); globe.add(dot);
    const pin = at(new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), s7.m('glow', C.warm, 1)), b.x, b.y, b.z); pin.scale.setScalar(0); globe.add(pin);
    return { curve, line, dot, pin, t0: 9.95 + i * .12 };
  });
  globe.add(at(new THREE.Mesh(new THREE.SphereGeometry(.12, 12, 8), s7.m('glow', C.green, 1)), KR.x, KR.y, KR.z));
  globe.rotation.y = -Math.atan2(KR.x, KR.z); globe.rotation.x = .35;
  const baseRotY = globe.rotation.y;

  /* 8. AI: 신경망이 퍼졌다가 모여 안전 상징(녹십자)이 된다 */
  const s8 = new Stage(scene, GX);
  const NN = 220, nodeP = [];
  for (let i = 0; i < NN; i++) {
    const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1), r = R * (1.15 + rnd() * .75);
    nodeP.push(V(Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r + .3, Math.sin(ph) * Math.sin(th) * r));
  }
  const nl = [];
  nodeP.forEach((p, i) => nodeP.map((q, j) => [p.distanceToSquared(q), j]).filter(([d, j]) => j > i && d < 2.2).sort((a, b) => a[0] - b[0]).slice(0, 2)
    .forEach(([, j]) => nl.push(p, nodeP[j])));
  const net = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(nl), s8.m('line', C.cyan, .5));
  net.material.blending = THREE.AdditiveBlending;
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(127,230,255,.8)'); gr.addColorStop(1, 'rgba(127,230,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const nodesMat = new THREE.PointsMaterial({ size: .22, map: dotTex, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff });
  nodesMat.userData.base = 1; s8.all.push(nodesMat);
  const nodes = new THREE.Points(new THREE.BufferGeometry().setFromPoints(nodeP), nodesMat);
  const netG = new THREE.Group(); netG.add(net, nodes); s8.g.add(netG);

  const crossG = new THREE.Group(); crossG.position.y = .9; s8.g.add(crossG);
  {
    const w = .46, L = 1.38, sh = new THREE.Shape();
    [[-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w], [L, -w], [L, w], [w, w], [w, L]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: .36, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 2 }); geo.center();
    crossG.add(s8.solid(geo, C.green, { line: C.cyan, lineOp: 1 }));
    const ring = []; for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2, b = (i + 1) / 96 * Math.PI * 2; ring.push(V(Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0), V(Math.cos(b) * 1.8, Math.sin(b) * 1.8, 0)); }
    const rl = s8.lines(ring, C.cyan, .6); crossG.add(rl); crossG.userData.ring = rl;
  }

  /* 속도선: 카메라가 빠르게 움직일 때만 보인다 */
  const streakMat = new THREE.LineBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const sp = [];
  for (let i = 0; i < 140; i++) {
    const a = rnd() * Math.PI * 2, r = 1.6 + rnd() * 4, z = -2 - rnd() * 16, len = .6 + rnd() * 2.2;
    sp.push(V(Math.cos(a) * r, Math.sin(a) * r * .7, z), V(Math.cos(a) * r, Math.sin(a) * r * .7, z + len));
  }
  const streaks = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sp), streakMat);
  camera.add(streaks);

  /* 후처리: 화면·선이 은은하게 번지게 */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .55, .45, .55);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* 카메라 동선: [시각, 위치, 바라보는 점, 이동 방식(i=부드럽게, w=빠른 이동)] */
  const K = [
    [0, [-13.5, 1.6, 15.5], [-.6, 2.9, 0], 'i'],
    [2.35, [-7.5, 8.2, 12.5], [.2, 4.4, 0], 'i'],
    [2.85, [21.5, 3.4, 9.4], [26, 1.4, 0], 'w'],
    [5.1, [34.5, 2.8, 7.6], [37.5, 1.3, 0], 'i'],
    [5.5, [55.6, 2.3, 6.4], [59.2, 1.1, 0], 'w'],
    [6.55, [61.4, 2.5, 5.9], [62.4, 1.1, 0], 'i'],
    [6.85, [73.8, 2.5, 4.9], [75.8, 1.4, 0], 'w'],
    [7.6, [77.4, 2.3, 4.6], [77, 1.6, 0], 'i'],
    [7.9, [88.8, 2.2, 7.4], [92, 1.7, 0], 'w'],
    [8.65, [93.4, 2.4, 6.8], [92.6, 1.7, 0], 'i'],
    [8.95, [100.8, 1.2, 13.2], [108, 2.9, 0], 'w'],
    [9.55, [102.6, 3.4, 14.4], [108, 2.9, 0], 'i'],
    [10.0, [GX - 1.5, 1.6, 12], [GX, .3, 0], 'w'],
    [11.4, [GX + 1.2, 1, 10.6], [GX, .4, 0], 'i'],
    [12.6, [GX, -.5, 12.2], [GX, -.6, 0], 'i'],
    [16, [GX, -.5, 13], [GX, -.6, 0], 'i'],
    [99, [GX, -.5, 13], [GX, -.6, 0], 'i'],
  ].map(([t, p, l, e]) => ({ t, p: V(...p), l: V(...l), e }));
  const cpos = V(), clook = V(), prev = V();
  function camAt(t) {
    let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
    const a = K[i], b = K[i + 1], k = seg(t, a.t, b.t), e = b.e === 'w' ? io5(k) : io3(k);
    cpos.lerpVectors(a.p, b.p, e); clook.lerpVectors(a.l, b.l, e);
  }

  let fit = 1;
  const resize = () => {
    const W = innerWidth, H = innerHeight;
    renderer.setSize(W, H, false); composer.setSize(W, H);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    fit = camera.aspect < 1 ? Math.pow(1 / camera.aspect, .85) : 1;   // 세로 화면은 뒤로 물러난다
    scene.fog.near = 14 * fit; scene.fog.far = 34 * fit;
  };
  resize(); addEventListener('resize', resize);

  const marks = [...root.querySelectorAll('[data-in]')];
  const win = (t, a, b, f = .18) => Math.min(seg(t, a, a + f), 1 - seg(t, b - f, b));   // 구간 안에서만 보이게
  let t = 0, last = performance.now(), raf = 0, done = false;

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;

    /* 카메라 + 속도선 */
    camAt(t);
    camera.position.copy(clook).addScaledVector(cpos.clone().sub(clook), fit);
    camera.lookAt(clook);
    const speed = prev.distanceTo(camera.position) / Math.max(dt, .001); prev.copy(camera.position);
    streakMat.opacity = clamp((speed - 12) / 50) * .55;
    streaks.position.z = (t * 40) % 8;

    floor.fade(win(t, 0, 9.9, .4));

    /* 1. 건설 */
    s1.fade(win(t, 0, 2.95, .3));
    floors.forEach((f, i) => {
      const k = out3(seg(t, .3 + i * .16, .58 + i * .16));
      f.visible = k > 0; f.position.y = i * FH + (1 - k) * 1.6; f.scale.set(lerp(.7, 1, k), 1, lerp(.7, 1, k));
    });
    crane.scale.y = Math.max(.001, out3(seg(t, .05, .55)));
    crane.userData.jib.scale.x = Math.max(.001, out3(seg(t, .4, .75)));
    crane.userData.jib.rotation.y = Math.sin(t * .9) * .25 - .1;
    { const ly = lerp(.2, 6.6, io3(seg(t, .6, 2.2))), j = crane.userData.jib, x = 3.6 * Math.cos(j.rotation.y), z = -3.6 * Math.sin(j.rotation.y);
      crane.userData.load.position.set(x, ly - .35, z);
      crane.userData.cable.geometry.setFromPoints([V(x, 7.6, z), V(x, ly, z)]); }

    /* 2. 디스플레이 공장 */
    s2.fade(win(t, 2.45, 5.6, .25));
    const hk = out3(seg(t, 2.5, 3.0)); hall.scale.set(1, Math.max(.001, hk), 1);
    panels.forEach((p, i) => { const x = ((t * 3.2 + i * 1.65) % 14.8) - 7.9; p.position.set(x, .71, .6); p.visible = hk > .5; });
    arms.forEach((a, i) => { a.userData.up.rotation.z = Math.sin(t * 5 + i) * .55; a.userData.fore.rotation.z = Math.sin(t * 5 + i + 1.2) * .9 - .6; a.rotation.y = Math.sin(t * 2.5 + i) * .6; });
    tvs.forEach((tv, i) => { const k = seg(t, 3.5 + i * .12, 3.75 + i * .12); tv.userData.scr.material.opacity = k * win(t, 2.45, 5.6, .25);
      tv.userData.scr.material.color.setHSL(.55 + .06 * Math.sin(t * 3 + i), .85, .3 + .08 * k); tv.scale.setScalar(Math.max(.001, lerp(.6, 1, out3(seg(t, 3.1 + i * .05, 3.4 + i * .05))))); });

    /* 3. 화장품 생산라인 */
    s3.fade(win(t, 5.2, 6.9, .2));
    bottles.forEach((b, i) => { const x = ((t * 2.6 + i * 1.1) % 11) - 5.5; b.position.set(x, .5, 0); b.userData.cap.visible = x > 1.8; });
    nozzles.forEach((n, i) => n.position.y = 1.4 + Math.abs(Math.sin(t * 6 + i)) * .14);

    /* 4. 연구실 */
    s4.fade(win(t, 6.55, 7.95, .2));
    mol.rotation.set(t * .8, t * 1.3, 0); mol.scale.setScalar(Math.max(.001, out3(seg(t, 6.8, 7.2))));

    /* 5. 매장 */
    s5.fade(win(t, 7.6, 8.95, .2));
    goods.forEach((g, i) => g.scale.setScalar(Math.max(.001, outBack(seg(t, 7.95 + (i % 9) * .03 + (i / 9 | 0) * .06, 8.25 + (i % 9) * .03 + (i / 9 | 0) * .06)))));

    /* 6. 본사 */
    s6.fade(win(t, 8.6, 10.1, .2));
    hq.scale.set(1, Math.max(.001, out3(seg(t, 8.8, 9.35))), 1);
    hq.userData.lit.forEach(w => w.visible = t > w.userData.on);

    /* 7. 지구와 해외 법인 */
    const gk = win(t, 9.7, 99, .3) * (1 - seg(t, 12.2, 12.9));
    s7.fade(gk); globe.scale.setScalar(lerp(.4, 1, out3(seg(t, 9.7, 10.3))) * lerp(1, .55, io3(seg(t, 12.1, 12.8))));
    globe.rotation.y = baseRotY + io3(seg(t, 10, 11.6)) * .9 + Math.max(0, t - 10) * .05;
    gridMat.color.lerpColors(new THREE.Color(C.teal), new THREE.Color(C.cyan), seg(t, 11.3, 11.9));
    arcs.forEach(a => {
      const k = io3(seg(t, a.t0, a.t0 + .55)), n = Math.round(k * 61);
      a.line.geometry.setDrawRange(0, n); a.dot.visible = k > 0 && k < 1; a.dot.position.copy(a.curve.getPoint(k));
      a.pin.scale.setScalar(Math.max(.001, outBack(seg(t, a.t0 + .45, a.t0 + .75))));
    });

    /* 8. AI → 새로운 안전관리 */
    s8.fade(seg(t, 11.2, 11.6));
    net.geometry.setDrawRange(0, Math.round(io3(seg(t, 11.25, 12.0)) * nl.length));
    netG.rotation.y = t * .25; netG.scale.setScalar(lerp(1.15, .05, io3(seg(t, 12.15, 12.9))));
    nodesMat.opacity = seg(t, 11.2, 11.5) * (1 - seg(t, 12.7, 12.95));
    net.material.opacity = .5 * seg(t, 11.2, 11.5) * (1 - seg(t, 12.6, 12.95));
    const ck = outBack(seg(t, 12.55, 13.1)); crossG.scale.setScalar(Math.max(.001, ck)); crossG.visible = ck > .01;
    crossG.rotation.y = lerp(-1.2, -.18, io3(seg(t, 12.55, 13.4))); crossG.userData.ring.rotation.z = t * .6;

    /* 마지막: 빛이 번지며 이력서로 */
    const flare = io3(seg(t, END - .35, END + .5));
    bloom.strength = .55 + flare * 2.6;
    renderer.toneMappingExposure = 1 + flare * .8;

    marks.forEach(el => { const a = +el.dataset.in, b = +(el.dataset.out || 99); el.classList.toggle('on', t >= a && t < b); });
    composer.render();
    if (t >= END && !done) finish(false);
    if (t < END + 1.2) raf = requestAnimationFrame(frame);
  }

  function finish(fast) {
    if (done) return; done = true;
    onEnd && onEnd(fast);
    setTimeout(() => {
      cancelAnimationFrame(raf); removeEventListener('resize', resize);
      scene.traverse(o => { o.geometry && o.geometry.dispose(); o.material && [].concat(o.material).forEach(m => { m.map && m.map.dispose(); m.dispose(); }); });
      composer.dispose && composer.dispose(); renderer.dispose();
    }, fast ? 600 : 1300);
  }

  raf = requestAnimationFrame(now => { last = now; frame(now); });
  return { skip: () => finish(true) };
}
