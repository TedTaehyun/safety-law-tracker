/* 브랜드 인트로 — 시네마틱 타임랩스 (약 18초)
   건설 → 디스플레이 공장 → 화장품 생산 → 연구실 → 매장 → 본사(밤) → 지구(해외 법인) → AI와 결합한 새로운 안전관리
   타임랩스: 해가 빠르게 지나가며 그림자가 돌고, 하늘이 아침→노을→밤으로 바뀌고, 사람·차가 빠르게 움직이고, 밤이 되면 불이 켜진다.
   시네마틱: 레터박스(index.html), 틸트시프트(미니어처 초점), 모션 블러, 필름 그레인, 색 보정, 비네팅.
   빌드: intro/build.sh → assets/intro.js (three.js 포함 한 파일). index.html의 머리 스크립트가 run()을 부른다. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* 장면 시작 시각(초): 건설, 공장, 화장품, 연구실, 매장, 본사, 지구, AI */
const T = [0, 2.8, 5.6, 7.4, 8.9, 10.5, 12.0, 13.7, 99];
const END = 17.4;                 // 이 시각에 이력서로 넘어가기 시작
const GAP = 44;                   // 장면 사이 거리
const G = new THREE.Vector3(GAP * 6, 36, 0);   // 지구는 본사 위 하늘 높이

const P = {
  ground: 0x7b878c, asphalt: 0x3d454b, dirt: 0xa48c69, concrete: 0xd3d8da, steel: 0xb4bfc4, dark: 0x27333a,
  white: 0xf2f4f5, yellow: 0xf4bf3a, orange: 0xee8836, blue: 0x4cc3ff, glass: 0x9fd0ea, pink: 0xf2abbb,
  rose: 0xd9577a, ivory: 0xf6eee2, gold: 0xd8b26a, mint: 0x6fe0c0, green: 0x19b36b, wood: 0xd6bc98,
  leaf: 0x4f9e6a, red: 0xd84a3c, skin: 0xe6c3a0, card: 0xc9a273,
};

/* ---------- 작은 도구 ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const io3 = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const smooth = x => x * x * x * (x * (x * 6 - 15) + 10);
const out3 = x => 1 - Math.pow(1 - x, 3);
const outBack = x => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
const lerp = (a, b, k) => a + (b - a) * k;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* 시간 키프레임 보간: keys = [[t, 값], ...] (값은 숫자 또는 색) */
function key(keys, t) {
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [ta, a] = keys[i], [tb, b] = keys[i + 1], k = smooth(seg(t, ta, tb));
  return typeof a === 'number' ? lerp(a, b, k) : a.clone().lerp(b, k);
}
const col = h => new THREE.Color(h);

/* 재질·도형 */
const cache = new Map();
function M(color, { r = .7, m = 0, e = 0, op = 1, ec } = {}) {
  const k = [color, r, m, e, op, ec].join();
  if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({
    color, roughness: r, metalness: m, emissive: ec ?? (e ? color : 0), emissiveIntensity: e,
    transparent: op < 1, opacity: op, depthWrite: op >= 1,
  }));
  return cache.get(k);
}
const glow = (color, k = 2) => new THREE.MeshBasicMaterial({ color: col(color).multiplyScalar(k * 1.6), toneMapped: false });   // 블룸은 밝은 발광체만 잡는다
const glass = (color = P.glass, op = .32) => new THREE.MeshStandardMaterial({ color, roughness: .08, metalness: .1, transparent: true, opacity: op, depthWrite: false });
function mesh(geo, mat, parent, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z);
  o.castShadow = shadow && !mat.transparent; o.receiveShadow = true;
  parent && parent.add(o); return o;
}
const rbox = (w, h, d, r = .05) => new RoundedBoxGeometry(w, h, d, 3, Math.max(.001, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001))).translate(0, h / 2, 0);
const cyl = (rt, rb, h, s = 24) => new THREE.CylinderGeometry(rt, rb, h, s).translate(0, h / 2, 0);
const lathe = (pts, s = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), s);
function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function lines(pts, color, op = 1) {
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: op < 1, opacity: op }));
}

/* 사람·차량이 닫힌 경로를 빠르게 돈다 (타임랩스) */
function movers(parent, pts, n, speed, make) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)), true, 'catmullrom', .2), L = curve.getLength();
  const list = [...Array(n)].map((_, i) => { const o = make(i); parent.add(o); return { o, u: i / n + rnd() * .05, s: speed * (.75 + rnd() * .5) }; });
  return t => list.forEach(m => {
    const u = ((m.u + t * m.s / L) % 1 + 1) % 1, p = curve.getPointAt(u), d = curve.getTangentAt(u);
    m.o.position.set(p.x, m.o.position.y, p.z); m.o.rotation.y = Math.atan2(d.x, d.z);
  });
}
function person(color, hat) {
  const g = new THREE.Group();
  mesh(new THREE.CapsuleGeometry(.085, .22, 3, 8).translate(0, .2, 0), M(color, { r: .8 }), g);
  mesh(new THREE.SphereGeometry(.068, 12, 8), M(P.skin), g, 0, .43, 0);
  if (hat) mesh(new THREE.SphereGeometry(.076, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(hat, { r: .35 }), g, 0, .45, 0);
  g.scale.setScalar(.85); return g;
}

/* 화장품 모형 */
function pumpBottle(color) {
  const g = new THREE.Group();
  mesh(lathe([[0, 0], [.15, 0], [.17, .02], [.17, .42], [.15, .47], [.07, .52], [.06, .56]]), M(color, { r: .25 }), g);
  const top = new THREE.Group(); top.position.y = .56; g.add(top);
  mesh(cyl(.07, .07, .06), M(P.gold, { r: .3, m: .8 }), top);
  mesh(cyl(.02, .02, .12, 10), M(P.white), top, 0, .06, 0);
  mesh(rbox(.1, .05, .1, .02), M(P.white), top, 0, .17, 0);
  mesh(new THREE.CylinderGeometry(.013, .013, .12, 8).rotateZ(Math.PI / 2), M(P.white), top, .08, .2, 0);
  g.userData.top = top; return g;
}
function jar(color = P.ivory) {
  const g = new THREE.Group();
  mesh(cyl(.17, .16, .18), M(color, { r: .3 }), g);
  const top = new THREE.Group(); top.position.y = .18; g.add(top);
  mesh(cyl(.18, .18, .08), M(P.gold, { r: .3, m: .8 }), top);
  g.userData.top = top; return g;
}
function dropper() {
  const g = new THREE.Group();
  mesh(lathe([[0, 0], [.11, 0], [.12, .02], [.12, .3], [.1, .34], [.05, .36], [.05, .4]]), M(0xb8682a, { r: .12 }), g);
  const top = new THREE.Group(); top.position.y = .4; g.add(top);
  mesh(cyl(.055, .055, .08), M(0x1d1d1f, { r: .4 }), top);
  mesh(new THREE.SphereGeometry(.045, 12, 8), M(0x1d1d1f, { r: .5 }), top, 0, .12, 0);
  g.userData.top = top; return g;
}
function lipstick(color) {
  const g = new THREE.Group();
  mesh(cyl(.05, .05, .13), M(P.gold, { r: .25, m: .85 }), g);
  mesh(cyl(.034, .034, .07), M(color, { r: .35 }), g, 0, .13, 0);
  mesh(new THREE.CylinderGeometry(.012, .034, .045, 16).translate(0, .022, 0), M(color, { r: .35 }), g, 0, .2, 0);
  return g;
}
function perfume(color) {
  const g = new THREE.Group();
  mesh(rbox(.18, .2, .1, .03), glass(color, .7), g);
  mesh(cyl(.03, .03, .04), M(P.gold, { r: .3, m: .8 }), g, 0, .2, 0);
  mesh(rbox(.08, .08, .08, .02), M(0x222222, { r: .3 }), g, 0, .24, 0);
  return g;
}
function tree(s = 1) {
  const g = new THREE.Group();
  mesh(cyl(.06, .08, .5), M(0x6b4f3a, { r: .9 }), g);
  mesh(new THREE.IcosahedronGeometry(.42, 1), M(P.leaf, { r: .85 }), g, 0, .78, 0);
  mesh(new THREE.IcosahedronGeometry(.3, 1), M(0x5cae78, { r: .85 }), g, .18, 1.0, .08);
  g.scale.setScalar(s); return g;
}

/* ---------- 실행 ---------- */
export function run(root, { onEnd } = {}) {
  const canvas = root.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const PR = Math.min(devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(PR);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.fog = new THREE.Fog(0xbfd8e6, 30, 95);
  const camera = new THREE.PerspectiveCamera(36, 1, .1, 400);
  scene.add(camera);

  /* 빛: 해(그림자)와 하늘빛. 해는 키프레임을 따라 빠르게 돈다 */
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x3b3f38, 1.2); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2.5;
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 60 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);

  /* 하늘: 카메라를 따라다니는 큰 구. 위·지평선 색, 해 무리, 밤에는 별 */
  const skyU = { uTop: { value: col(0) }, uHor: { value: col(0) }, uSun: { value: V(0, 1, 0) }, uSunCol: { value: col(0xffffff) }, uSunAmt: { value: 1 }, uNight: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 uTop,uHor,uSun,uSunCol; uniform float uSunAmt,uNight; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(uHor, uTop, pow(clamp(y,0.,1.), .5));
        c = mix(c, uHor*.55, clamp(-y*3.,0.,1.));
        float s = max(dot(d, normalize(uSun)), 0.);
        c += uSunCol * (pow(s, 900.)*6. + pow(s, 12.)*.35) * uSunAmt;
        vec3 q = floor(d*260.); float st = step(.9975, h(q)) * smoothstep(.0,.25,y) * uNight;
        c += st * (.6 + .4*h(q+1.));
        gl_FragColor = vec4(c, 1.);
      }`,
  }));
  sky.renderOrder = -1; scene.add(sky);

  /* 구름: 하늘 위를 빠르게 흘러간다 */
  const cloudTex = tex(256, 128, (g, w, h) => {
    for (let i = 0; i < 9; i++) {
      const x = 50 + rnd() * 156, y = 60 + rnd() * 30, r = 26 + rnd() * 30, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  });
  const clouds = new THREE.Group(); scene.add(clouds);
  const cloudList = [...Array(12)].map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, fog: false }));
    s.scale.set(30 + rnd() * 26, 11 + rnd() * 6, 1); s.userData = { x: rnd() * 220 - 110, y: 20 + rnd() * 16, z: -70 - rnd() * 40 };
    clouds.add(s); return s;
  });

  /* 땅 */
  mesh(new THREE.PlaneGeometry(700, 220).rotateX(-Math.PI / 2), M(P.ground, { r: .95 }), scene, GAP * 2.5, -.01, 0);

  {
    mesh(new THREE.PlaneGeometry(GAP * 6 + 60, 2.6).rotateX(-Math.PI / 2), M(P.asphalt, { r: .9 }), scene, GAP * 2.5, .004, -8.2);
    const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(.9, .07).rotateX(-Math.PI / 2), M(0xf2f2f2), 110), m4 = new THREE.Matrix4();
    for (let i = 0; i < 110; i++) dash.setMatrixAt(i, m4.makeTranslation(-25 + i * 3, .01, -8.2));
    scene.add(dash);
    const NT = 150, trunk = new THREE.InstancedMesh(cyl(.06, .08, .5, 8), M(0x6b4f3a, { r: .9 }), NT), crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.45, 1), M(P.leaf, { r: .85 }), NT);
    trunk.castShadow = crown.castShadow = true;
    for (let i = 0; i < NT; i++) {
      const x = -24 + i * 2.05 + rnd() * .6, z = i % 2 ? -6.4 - rnd() * .3 : -10 - rnd() * .4, s = .8 + rnd() * .5;
      trunk.setMatrixAt(i, m4.compose(V(x, 0, z), new THREE.Quaternion(), V(s, s, s)));
      crown.setMatrixAt(i, m4.compose(V(x, .8 * s, z), new THREE.Quaternion(), V(s, s, s)));
    }
    scene.add(trunk, crown);
    /* 뒤편 도시 스카이라인: 장면 뒤 깊이감 + 장면 사이를 날아갈 때 지나가는 풍경 */
    const NB = 140, blds = new THREE.InstancedMesh(rbox(1, 1, 1, .04), M(0xc9d1d5, { r: .8 }), NB);
    blds.castShadow = blds.receiveShadow = true;
    for (let i = 0; i < NB; i++) {
      const x = -30 + i * 2.3 + rnd(), z = -12.5 - rnd() * 9, w = 1.4 + rnd() * 1.6, h = 1.5 + rnd() * rnd() * 9, d = 1.4 + rnd() * 1.5;
      blds.setMatrixAt(i, m4.compose(V(x, 0, z), new THREE.Quaternion(), V(w, h, d)));
    }
    scene.add(blds);
  }
  const stages = [];
  const stage = i => { const g = new THREE.Group(); g.position.x = GAP * i; scene.add(g); stages[i] = g; return g; };
  const pad = (g, w, d, color, r = .9) => mesh(rbox(w, .05, d, .03), M(color, { r }), g);
  const upd = [];   // 장면별 매 프레임 갱신 함수

  /* ===== 0. 건설 현장 ===== */
  {
    const g = stage(0);
    pad(g, 15, 11, P.dirt);
    const B = new THREE.Group(); B.position.set(1.4, .05, -.6); g.add(B);
    const FL = 9, FH = .62, floors = [];
    const glassM = glass(0x86c5e6, .55);
    for (let i = 0; i < FL; i++) {
      const f = new THREE.Group(); B.add(f); floors.push(f);
      mesh(rbox(4, .16, 3.2, .03), M(P.concrete), f);
      for (const x of [-1.85, 0, 1.85]) for (const z of [-1.45, 1.45]) mesh(rbox(.16, FH - .16, .16, .02), M(P.concrete), f, x, .16, z);
      const gl = new THREE.Group(); f.add(gl); f.userData.gl = gl;
      mesh(new THREE.PlaneGeometry(3.86, FH - .18), glassM, gl, 0, .16 + (FH - .16) / 2, 1.53);
      mesh(new THREE.PlaneGeometry(3.06, FH - .18).rotateY(Math.PI / 2), glassM, gl, 1.93, .16 + (FH - .16) / 2, 0);
    }
    /* 맨 위층 비계 */
    const scaf = lines([[-2.1, 1.65], [2.1, 1.65], [2.1, -1.65], [-2.1, -1.65]].flatMap(([x, z], i, a) => {
      const [x2, z2] = a[(i + 1) % 4]; return [V(x, 0, z), V(x, .9, z), V(x, .45, z), V(x2, .45, z2), V(x, .9, z), V(x2, .9, z2), V(x, 0, z), V(x2, .9, z2)];
    }), P.yellow);
    B.add(scaf);
    /* 타워크레인 */
    const crane = new THREE.Group(); crane.position.set(-2.7, .05, -2.3); g.add(crane);
    const H = 8.6, yel = M(P.yellow, { r: .5 });
    for (const [x, z] of [[-.17, -.17], [.17, -.17], [.17, .17], [-.17, .17]]) mesh(rbox(.06, H, .06, .01), yel, crane, x, 0, z);
    const dg = []; for (let y = 0; y < H; y += .42) for (const s of [-.17, .17]) dg.push(V(-.17, y, s), V(.17, y + .42, s), V(s, y, -.17), V(s, y + .42, .17));
    crane.add(lines(dg, P.yellow, .9));
    const jib = new THREE.Group(); jib.position.y = H; crane.add(jib);
    mesh(rbox(.5, .5, .5, .04), M(P.white), jib, 0, 0, 0);
    mesh(new THREE.BoxGeometry(8.2, .06, .06).translate(1.9, .1, 0), yel, jib);
    mesh(new THREE.BoxGeometry(8.2, .06, .06).translate(1.9, .42, 0), yel, jib);
    const jd = []; for (let x = -2.2; x < 6; x += .4) jd.push(V(x, .1, 0), V(x + .4, .42, 0), V(x + .4, .1, 0), V(x + .4, .42, 0));
    jib.add(lines(jd, P.yellow, .9));
    mesh(rbox(.9, .5, .55, .05), M(P.concrete), jib, -1.8, -.4, 0);
    mesh(new THREE.ConeGeometry(.12, 1.3, 4).translate(0, .65, 0), yel, jib, 0, .5, 0);
    const cable = lines([V(0, 0, 0), V(0, -1, 0)], 0x333333); jib.add(cable);
    const load = new THREE.Group(); jib.add(load);
    for (let k = 0; k < 3; k++) mesh(rbox(1.2, .08, .08, .02), M(P.orange, { r: .5 }), load, 0, k * .09, (k - 1) * .1);
    /* 현장 사무실 컨테이너, 레미콘, 콘, 펜스 */
    mesh(rbox(2.3, 1.05, 1.05, .04), M(0x3f6f8f, { r: .6 }), g, -4.8, .05, 2.6);
    mesh(new THREE.PlaneGeometry(.5, .35), glow(0xffe0a8, 1.2), g, -5.2, .7, 3.14);
    const mixer = new THREE.Group(); mixer.position.set(5.1, .05, 2.7); mixer.rotation.y = -.35; g.add(mixer);
    mesh(rbox(2.6, .32, .95, .05), M(P.dark), mixer, 0, .25, 0);
    mesh(rbox(.85, .82, .95, .12), M(P.white, { r: .4 }), mixer, 1.05, .45, 0);
    mesh(new THREE.PlaneGeometry(.5, .32), M(0x1a2630, { r: .1, m: .4 }), mixer, 1.48, .95, 0).rotation.y = Math.PI / 2;
    const drum = mesh(new THREE.CylinderGeometry(.36, .5, 1.5, 20).rotateZ(Math.PI / 2 - .25), M(P.orange, { r: .45 }), mixer, -.35, 1.05, 0);
    for (const x of [-.9, -.3, 1.05]) for (const z of [-.42, .42]) mesh(new THREE.CylinderGeometry(.2, .2, .14, 16).rotateX(Math.PI / 2), M(0x1d1f21, { r: .8 }), mixer, x, .2, z);
    const cone = () => { const c = new THREE.Group(); mesh(rbox(.24, .03, .24, .01), M(0x222222), c); mesh(new THREE.ConeGeometry(.09, .36, 16).translate(0, .21, 0), M(P.orange, { r: .5 }), c); mesh(new THREE.CylinderGeometry(.055, .066, .06, 16).translate(0, .22, 0), M(P.white), c); return c; };
    for (let i = 0; i < 6; i++) { const c = cone(); c.position.set(-1.6 + i * .7, .05, 3.6); g.add(c); }
    const stripe = tex(128, 32, (c, w, h) => { c.fillStyle = '#f4bf3a'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1b1b'; for (let x = -32; x < w; x += 32) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 16, h); c.lineTo(x + 32, 0); c.lineTo(x + 16, 0); c.fill(); } });
    stripe.wrapS = THREE.RepeatWrapping; stripe.repeat.set(3, 1);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Group(); f.position.set(-6.4, .05, -2.6 + i * 1.5); f.rotation.y = Math.PI / 2; g.add(f);
      mesh(rbox(1.3, .28, .05, .01), new THREE.MeshStandardMaterial({ map: stripe, roughness: .6 }), f, 0, .4, 0);
      for (const x of [-.55, .55]) mesh(rbox(.06, .7, .3, .01), M(0x333333), f, x, 0, 0);
    }
    const crew = movers(g, [[-1.2, 2.3], [3.8, 2.4], [4, -2.6], [-.8, -2.8], [-1.6, 0]], 6, 3.2, i => person([P.orange, 0x3d6fb6, 0x5a6a73][i % 3], i % 2 ? P.yellow : P.white));
    upd[0] = (t, l) => {
      floors.forEach((f, i) => {
        const t0 = .1 + i * .24, k = out3(seg(t, t0, t0 + .28));
        f.visible = k > 0; f.position.y = i * FH + (1 - k) * 1.2;
        f.userData.gl.visible = t > t0 + .75;
      });
      scaf.position.y = Math.min(FL - 1, Math.floor(seg(t, .1, .1 + FL * .24) * FL)) * FH + FH;
      jib.rotation.y = Math.sin(l * 1.6) * .55 - .2;
      const lx = 3.4 + Math.sin(l * 2.2) * 1.2, ly = lerp(.4, 6.2, (Math.sin(l * 2.6 - 1.6) + 1) / 2);
      load.position.set(lx, ly - H, 0); cable.geometry.setFromPoints([V(lx, .1, 0), V(lx, ly - H + .27, 0)]);
      drum.rotation.x = l * 6; crew(l);
    };
  }

  /* ===== 1. 디스플레이 공장: 톱니 지붕 공장(앞면을 잘라 내부가 보이게) + 굴뚝 + 완성된 TV ===== */
  {
    const g = stage(1);
    pad(g, 17, 12, P.asphalt, .95);
    for (let i = 0; i < 6; i++) mesh(new THREE.PlaneGeometry(.9, .07).rotateX(-Math.PI / 2), M(P.yellow, { r: .6 }), g, -6 + i * 2.3, .06, 3.2, false);
    const F = new THREE.Group(); F.position.set(-1.5, .05, -1.4); g.add(F);
    const wallM = M(0xe1e6e8, { r: .75 });
    mesh(rbox(9.2, .05, 4.8, .02), M(0xcfd9dc, { r: .5 }), F);
    mesh(rbox(9.2, 2.8, .2, .03), wallM, F, 0, 0, -2.3);
    mesh(rbox(.2, 2.8, 4.8, .03), wallM, F, -4.6, 0, 0);
    mesh(rbox(.2, 2.8, 2.2, .03), wallM, F, 4.6, 0, -1.3);
    mesh(rbox(.2, 2.8, 1.1, .03), wallM, F, 4.6, 0, 1.85);
    mesh(rbox(.2, 1.35, 1.3, .03), wallM, F, 4.6, 1.45, .6);
    /* 톱니 지붕 */
    const tooth = new THREE.Shape(); tooth.moveTo(0, 0); tooth.lineTo(1.84, 0); tooth.lineTo(1.84, .95); tooth.lineTo(0, 0);
    const tg = new THREE.ExtrudeGeometry(tooth, { depth: 4.8, bevelEnabled: false }).translate(0, 0, -2.4);
    for (let i = 0; i < 5; i++) {
      mesh(tg, M(0xd0d8dc, { r: .7 }), F, -4.6 + i * 1.84, 2.8, 0);
      mesh(new THREE.PlaneGeometry(4.7, .85).rotateY(Math.PI / 2), M(0x9fd0ea, { r: .1, m: .3, e: .15 }), F, -4.6 + (i + 1) * 1.84 - .02, 3.25, 0);
    }
    /* 굴뚝 + 증기 */
    const steamTex = tex(64, 64, (c) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
    const puffs = [];
    for (const x of [-3.4, -2.3]) {
      mesh(cyl(.28, .34, 5.4), M(0xdfe3e5, { r: .7 }), F, x, 0, -2.9);
      for (const y of [4.5, 4.95]) mesh(cyl(.3, .3, .22), M(P.red, { r: .6 }), F, x, y, -2.9);
      for (let k = 0; k < 6; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: .6 })); s.userData = { x, k }; F.add(s); puffs.push(s); }
    }
    /* 컨베이어 + 패널 */
    mesh(rbox(10.6, .48, 1, .05), M(0x5d6a71, { r: .5 }), g, -.35, .05, -.8);
    mesh(rbox(10.6, .03, .9, .01), M(0x2c3338, { r: .4 }), g, -.35, .53, -.8);
    const panelM = new THREE.MeshStandardMaterial({ color: 0x0d2a3a, roughness: .15, metalness: .5, emissive: col(P.blue), emissiveIntensity: .9 });
    const panels = [...Array(10)].map(() => mesh(rbox(1.05, .035, .72, .01), panelM, g, 0, .56, -.8));
    /* 로봇 팔 */
    const arms = [-4.4, -2.6, -.8].map(x => {
      const a = new THREE.Group(); a.position.set(x, .1, -1.85); g.add(a);
      const om = M(P.orange, { r: .4 }), dm = M(0x3a4247, { r: .5 });
      mesh(cyl(.24, .3, .22), dm, a);
      const base = new THREE.Group(); base.position.y = .22; a.add(base);
      mesh(cyl(.2, .2, .22), om, base);
      const up = new THREE.Group(); up.position.y = .3; base.add(up);
      mesh(new THREE.SphereGeometry(.13, 16, 10), dm, up);
      mesh(rbox(.18, .95, .2, .08), om, up);
      const fo = new THREE.Group(); fo.position.y = .95; up.add(fo);
      mesh(new THREE.SphereGeometry(.11, 16, 10), dm, fo);
      mesh(rbox(.14, .75, .16, .06), om, fo);
      mesh(cyl(.05, .07, .14), dm, fo, 0, .75, 0);
      return { a, base, up, fo };
    });
    const staff = movers(g, [[-4.2, .2], [1.6, .3], [1.8, -.25], [-4, -.3]], 3, 1.8, () => person(P.white, P.white));
    const fork = movers(g, [[2.4, 1.4], [7, 1.2], [7.2, 4.2], [2.2, 4.4]], 2, 4.2, () => {
      const f = new THREE.Group(); mesh(rbox(.42, .32, .62, .06), M(P.yellow, { r: .45 }), f, 0, .08, 0);
      mesh(rbox(.36, .34, .3, .04), M(0x222a30, { r: .4 }), f, 0, .4, -.08);
      mesh(rbox(.05, .8, .05, .01), M(0x333333), f, -.12, .08, .34); mesh(rbox(.05, .8, .05, .01), M(0x333333), f, .12, .08, .34);
      mesh(rbox(.46, .26, .4, .02), M(P.card, { r: .8 }), f, 0, .16, .55); return f;
    });
    /* 완성된 TV: 장면 중간에 화면이 켜진다 */
    const tvTex = tex(640, 360, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1f2f74'); gr.addColorStop(.5, '#c9547e'); gr.addColorStop(.72, '#ffb56b'); gr.addColorStop(1, '#2a1638');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,238,200,.95)'; c.beginPath(); c.arc(w * .6, h * .62, 46, 0, 7); c.fill();
      [['#6b2f6a', .66, 70], ['#40214f', .72, 55], ['#1f1433', .8, 40]].forEach(([fill, base, amp], j) => {
        c.fillStyle = fill; c.beginPath(); c.moveTo(0, h);
        for (let x = 0; x <= w; x += 32) c.lineTo(x, h * base - Math.abs(Math.sin(x * .011 + j * 2)) * amp - Math.sin(x * .031 + j) * amp * .3);
        c.lineTo(w, h); c.fill();
      });
    });
    const TV = new THREE.Group(); TV.position.set(4.9, .05, 2.0); TV.rotation.y = -.5; g.add(TV);
    mesh(rbox(1.4, .06, .55, .02), M(0x15191c, { r: .35, m: .6 }), TV);
    mesh(rbox(.14, .52, .08, .02), M(0x15191c, { r: .35, m: .6 }), TV, 0, .06, -.02);
    mesh(rbox(3.7, 2.16, .09, .04), M(0x0b0e10, { r: .25, m: .6 }), TV, 0, .55, 0);
    const scrM = new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false, color: 0x000000 });
    const scr = mesh(new THREE.PlaneGeometry(3.56, 2.02), scrM, TV, 0, 1.63, .05, false);
    upd[1] = (t, l) => {
      panels.forEach((p, i) => { p.position.x = ((l * 2.6 + i * 1.08) % 10.8) - 5.6; });
      arms.forEach((r, i) => { r.base.rotation.y = Math.sin(l * 3.2 + i * 1.3) * .9; r.up.rotation.z = Math.sin(l * 4 + i) * .5 - .25; r.fo.rotation.z = Math.sin(l * 4 + i + 1.1) * .7 + 1.0; });
      puffs.forEach(s => { const k = ((l * .55 + s.userData.k / 6) % 1); s.position.set(s.userData.x + k * 1.6, 5.5 + k * 2.6, -2.9 + k * .4); s.scale.setScalar(.5 + k * 1.8); s.material.opacity = .55 * (1 - k); });
      staff(l); fork(l);
      const on = seg(t, T[1] + 1.25, T[1] + 1.35), open = out3(seg(t, T[1] + 1.35, T[1] + 1.7));
      scr.scale.y = Math.max(.012, open); scrM.color.setScalar(on * (open < .05 ? 5 : 2.4));
    };
  }

  /* ===== 2. 화장품 생산: 배합 탱크 → 충전기 → 펌프병·크림 용기·앰플 → 포장 ===== */
  {
    const g = stage(2);
    pad(g, 15, 10, 0xa7bcb9, .5);
    const metal = M(0xd5dce0, { r: .22, m: .9 });
    for (const [x, z, s] of [[-3.8, -2.7, 1], [-1.6, -2.9, .85]]) {
      const tk = new THREE.Group(); tk.position.set(x, .05, z); tk.scale.setScalar(s); g.add(tk);
      for (const a of [0, 1, 2, 3]) mesh(cyl(.05, .05, .7, 8), metal, tk, Math.cos(a * 1.57 + .78) * .6, 0, Math.sin(a * 1.57 + .78) * .6);
      mesh(new THREE.ConeGeometry(.82, .35, 28).rotateX(Math.PI).translate(0, .52, 0), metal, tk);
      mesh(cyl(.82, .82, 1.9, 32), metal, tk, 0, .7, 0);
      mesh(new THREE.SphereGeometry(.82, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), metal, tk, 0, 2.6, 0);
      mesh(cyl(.1, .1, .35), metal, tk, 0, 3.3, 0);
      mesh(cyl(.84, .84, .06), M(P.pink, { r: .5 }), tk, 0, 2.0, 0);
    }
    for (const [x, z, s] of [[-3.8, -2.7, 1], [-1.6, -2.9, .85]]) {
      const c = new THREE.CatmullRomCurve3([V(x, 3.3 * s + .05, z), V(x, 3.9, z + .3), V(.5, 3.6, -1.2), V(.5, 2.4, -.4)]);
      mesh(new THREE.TubeGeometry(c, 40, .055, 10), metal, g);
    }
    mesh(rbox(10.4, .52, 1, .06), M(0xe4e9eb, { r: .4 }), g, .4, .05, .4);
    mesh(rbox(10.4, .02, .86, .01), M(0x9aa6ab, { r: .4 }), g, .4, .57, .4);
    /* 충전기 */
    const gm = M(0xeef1f2, { r: .4 });
    for (const x of [-.9, 1.9]) mesh(rbox(.18, 2.2, .18, .04), gm, g, x, .05, -.2);
    mesh(rbox(3.1, .5, .55, .08), gm, g, .5, 1.95, .2);
    mesh(new THREE.PlaneGeometry(.9, .18), glow(P.pink, 1.6), g, .5, 2.2, .48, false);
    const noz = [-.25, .5, 1.25].map(x => mesh(cyl(.045, .045, .4, 12), metal, g, x, 1.55, .4));
    /* 제품이 흐른다 */
    const kinds = [() => pumpBottle(P.pink), () => jar(), () => dropper(), () => pumpBottle(P.ivory)];
    const items = [...Array(12)].map((_, i) => { const o = kinds[i % 4](); g.add(o); return o; });
    /* 포장 박스 */
    for (let i = 0; i < 6; i++) mesh(rbox(.62, .42, .5, .03), M(P.card, { r: .85 }), g, 6.4 + (i % 2) * .66, .05 + (i / 2 | 0) * .43, .4 + (i % 3 === 2 ? .55 : 0));
    const crew = movers(g, [[-3, 1.6], [3.8, 1.8], [4, 2.8], [-3.2, 2.7]], 3, 2.6, () => person(P.white, P.pink));
    upd[2] = (t, l) => {
      items.forEach((o, i) => { const x = ((l * 2.1 + i * .87) % 10.4) - 4.8; o.position.set(x, .58, .4); o.userData.top.visible = x > 1.55; });
      noz.forEach((n, i) => n.position.y = 1.35 + Math.abs(Math.sin(l * 7 + i * 1.3)) * .16);
      crew(l);
    };
  }

  /* ===== 3. 연구실: 실험대, 현미경, 플라스크, 흄후드, 모니터 ===== */
  {
    const g = stage(3);
    pad(g, 13, 9, 0x9aa8ad, .8);
    const R = new THREE.Group(); R.position.z = -.3; g.add(R);
    mesh(rbox(9.4, .08, 6.2, .03), M(0xe9edef, { r: .45 }), R);
    mesh(rbox(9.4, 3.1, .16, .03), M(0xf4f6f7), R, 0, 0, -3.1);
    mesh(rbox(.16, 3.1, 6.2, .03), M(0xeef2f3), R, -4.7, 0, 0);
    mesh(new THREE.PlaneGeometry(2.4, 1.2), M(0xa9d4ef, { r: .1, e: .35 }), R, 2.4, 1.9, -3.0);
    /* 흄후드 */
    const hood = new THREE.Group(); hood.position.set(-3.4, .08, -2.45); R.add(hood);
    mesh(rbox(1.9, 2.5, 1.1, .05), M(0xf2f4f5), hood);
    mesh(new THREE.PlaneGeometry(1.6, 1.0), M(0x2a3a44, { r: .6 }), hood, 0, 1.45, .56);
    mesh(new THREE.PlaneGeometry(1.6, .7), glass(0xcfeaff, .35), hood, 0, 1.7, .58);
    mesh(new THREE.PlaneGeometry(1.9, .08), M(P.yellow), hood, 0, 2.35, .56);
    mesh(new THREE.PlaneGeometry(1.6, .05), glow(0xffffff, 1.4), hood, 0, 1.97, .58, false);
    /* 실험대 */
    mesh(rbox(5.8, .86, 1.6, .04), M(0xb7c5cb, { r: .6 }), R, .6, .08, 0);
    mesh(rbox(6, .08, 1.8, .02), M(0xf6f7f8, { r: .3 }), R, .6, .94, 0);
    const top = 1.02;
    const flask = (x, z, s, lc) => {
      const f = new THREE.Group(); f.position.set(x, top, z); f.scale.setScalar(s); R.add(f);
      mesh(lathe([[0, .01], [.27, .01], [.2, .17], [0, .17]]), new THREE.MeshStandardMaterial({ color: lc, emissive: lc, emissiveIntensity: .5, roughness: .2 }), f, 0, 0, 0, false);
      mesh(lathe([[0, 0], [.3, 0], [.32, .03], [.1, .5], [.1, .68], [.12, .7]]), glass(0xe6f6ff, .28), f);
      return f;
    };
    flask(-1.7, .2, 1, P.mint); flask(-1.05, -.2, .8, P.pink); flask(2.9, .25, .9, P.blue);
    /* 시험관 거치대 */
    mesh(rbox(.9, .06, .3, .02), M(P.white), R, -.2, top, .35);
    mesh(rbox(.9, .06, .3, .02), M(P.white), R, -.2, top + .3, .35);
    [P.mint, P.pink, P.blue, P.yellow, P.rose].forEach((c, i) => {
      mesh(cyl(.045, .045, .5, 12), glass(0xe6f6ff, .3), R, -.52 + i * .16, top + .02, .35);
      mesh(cyl(.04, .04, .22, 12), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: .4 }), R, -.52 + i * .16, top + .03, .35, false);
    });
    /* 현미경 */
    const ms = new THREE.Group(); ms.position.set(1.7, top, .15); ms.rotation.y = -.5; R.add(ms);
    const wm = M(0xf2f4f5, { r: .35 }), bm = M(0x1f2326, { r: .35 });
    mesh(rbox(.6, .07, .46, .03), wm, ms);
    mesh(rbox(.14, .72, .2, .05), wm, ms, -.18, .05, 0);
    mesh(rbox(.38, .035, .34, .01), bm, ms, .04, .33, 0);
    mesh(new THREE.CylinderGeometry(.05, .05, .2, 16).rotateZ(Math.PI / 2), bm, ms, -.2, .3, 0);
    const hd = new THREE.Group(); hd.position.set(-.08, .72, 0); hd.rotation.z = -.55; ms.add(hd);
    mesh(cyl(.06, .06, .42, 16), wm, hd);
    mesh(cyl(.045, .045, .12, 16), bm, hd, 0, .42, 0);
    mesh(cyl(.09, .09, .06, 16), bm, ms, .04, .52, 0);
    mesh(cyl(.02, .025, .14, 10), bm, ms, .07, .38, 0);
    /* 모니터 */
    const chart = tex(320, 200, (c, w, h) => {
      c.fillStyle = '#0d1b24'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(120,200,220,.25)';
      for (let x = 0; x < w; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 0; y < h; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      [['#6fe0c0', 0], ['#f2abbb', 2]].forEach(([s, p]) => { c.strokeStyle = s; c.lineWidth = 4; c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, h * .55 - Math.sin(x * .03 + p) * 40 - x * .15 + p * 10); c.stroke(); });
    });
    const mon = new THREE.Group(); mon.position.set(-.1, top, -.55); R.add(mon);
    mesh(rbox(.3, .04, .2, .01), bm, mon); mesh(rbox(.06, .35, .04, .01), bm, mon, 0, .04, -.02);
    mesh(rbox(1.2, .74, .05, .02), bm, mon, 0, .34, 0);
    mesh(new THREE.PlaneGeometry(1.12, .66), new THREE.MeshBasicMaterial({ map: chart, toneMapped: false, color: col(0xffffff).multiplyScalar(1.3) }), mon, 0, .71, .03, false);
    /* 분자 홀로그램 + 기포 */
    const mol = new THREE.Group(); mol.position.set(.6, 2.45, 0); R.add(mol);
    const mp = [V(0, 0, 0), V(.5, .22, 0), V(-.44, .3, .2), V(.08, -.44, .3), V(.2, .14, -.5), V(-.3, -.3, -.36)];
    mp.forEach((p, i) => mesh(new THREE.SphereGeometry(i ? .07 : .11, 14, 10), glow(i ? P.mint : 0xffffff, 1.6), mol, p.x, p.y, p.z, false));
    mol.add(lines(mp.slice(1).flatMap(p => [mp[0], p]).concat([mp[1], mp[4], mp[2], mp[5]]), P.mint, .8));
    const bub = [...Array(10)].map((_, i) => mesh(new THREE.SphereGeometry(.025, 8, 6), glow(0xffffff, 1), R, [-1.7, -1.05, 2.9][i % 3], 0, [.2, -.2, .25][i % 3], false));
    const sci = movers(R, [[-3.6, 1.6], [3.4, 1.5], [3.6, 2.4], [-3.4, 2.4]], 2, 1.9, () => person(P.white));
    upd[3] = (t, l) => {
      mol.rotation.set(l * .9, l * 1.4, 0); mol.scale.setScalar(.85 + Math.sin(l * 3) * .05);
      bub.forEach((b, i) => { const k = (l * .9 + i * .37) % 1; b.position.y = top + .05 + k * .45; b.scale.setScalar(1 - k); });
      sci(l);
    };
  }

  /* ===== 4. 화장품 매장: 간판, 차양, 쇼윈도, 진열장, 손님 ===== */
  const nightThings = [];   // 밤이 되면 켜지는 것들
  {
    const g = stage(4);
    pad(g, 16, 11, 0xbdb5aa, .85);
    const S = new THREE.Group(); S.position.z = -.8; g.add(S);
    mesh(rbox(7.2, .08, 4.6, .02), M(P.wood, { r: .6 }), S);
    mesh(rbox(7.2, 3.1, .16, .02), M(0xf7ecee), S, 0, 0, -2.3);
    for (const x of [-3.6, 3.6]) mesh(rbox(.18, 3.1, 4.6, .02), M(0xf2e6e8), S, x, 0, 0);
    mesh(rbox(7.6, .2, 4.9, .03), M(0xf4f4f4), S, 0, 3.1, 0);
    /* 간판 */
    mesh(rbox(7.6, .8, .26, .05), M(0x23272d, { r: .4 }), S, 0, 3.28, 2.36);
    const signTex = tex(1024, 200, (c, w, h) => {
      c.textAlign = 'center'; c.fillStyle = '#fff3e4'; c.shadowColor = 'rgba(255,214,170,.9)'; c.shadowBlur = 14;
      c.font = '600 118px Georgia, "Times New Roman", serif';
      const word = 'BEAUTY'; let x = w / 2 - (word.length - 1) * 70; for (const ch of word) { c.fillText(ch, x, 128); x += 140; }
      c.shadowBlur = 0; c.font = '500 30px Helvetica, Arial, sans-serif'; c.fillStyle = '#f2b8c6';
      c.fillText('C O S M E T I C S   ·   S K I N C A R E', w / 2, 184);
    });
    const signM = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, toneMapped: false, color: 0xffffff });
    mesh(new THREE.PlaneGeometry(3.8, .74), signM, S, 0, 3.68, 2.5, false);
    nightThings.push(k => signM.color.setScalar(1.3 + k * 2));
    /* 차양 */
    const aw = new THREE.Group(); aw.position.set(0, 3.06, 2.5); aw.rotation.x = .55; S.add(aw);
    for (let i = 0; i < 12; i++) mesh(rbox(.6, .04, .9, .01).translate(0, 0, .45), M(i % 2 ? P.white : P.pink, { r: .7 }), aw, -3.3 + i * .6, 0, 0);
    /* 쇼윈도 */
    for (const x of [-2.5, 2.5]) {
      mesh(new THREE.PlaneGeometry(2.1, 2.4), glass(0xdff1ff, .18), S, x, 1.3, 2.3);
      mesh(rbox(2.2, .1, .14, .02), M(0x23272d), S, x, .08, 2.3);
      mesh(rbox(.08, 2.5, .14, .02), M(0x23272d), S, x + (x < 0 ? -1.06 : 1.06), .08, 2.3);
    }
    /* 벽 진열장 + 조명 띠 */
    const shelfColors = [P.rose, 0xe86a7c, 0xb93c58, P.pink, 0xa24a6a];
    const goods = [];
    for (let r = 0; r < 3; r++) {
      const y = .62 + r * .78;
      mesh(rbox(5.6, .06, .55, .02), M(P.white, { r: .4 }), S, 0, y, -1.95);
      mesh(new THREE.PlaneGeometry(5.5, .035), glow(0xffe8cc, 2), S, 0, y - .02, -1.66, false);
      for (let i = 0; i < 13; i++) {
        const kind = (i + r) % 4, x = -2.5 + i * .42;
        const o = kind === 0 ? lipstick(shelfColors[(i + r) % 5]) : kind === 1 ? pumpBottle(r % 2 ? P.ivory : P.pink) : kind === 2 ? jar(r % 2 ? P.pink : P.ivory) : perfume([0xf6c7d3, 0xe7d7b5, 0xcfe6f0][i % 3]);
        if (kind === 1) o.scale.setScalar(.6); if (kind === 2) o.scale.setScalar(.7);
        o.userData.s = o.scale.x; o.position.set(x, y + .06, -1.95); S.add(o); goods.push(o);
      }
    }
    /* 가운데 진열대 + 거울 */
    mesh(cyl(.75, .7, .82, 40), M(P.white, { r: .35 }), S, -.2, .08, .2);
    mesh(cyl(.8, .8, .05, 40), M(0xf0d9dd, { r: .3 }), S, -.2, .9, .2);
    [[-.5, .1], [-.05, .4], [.15, .0], [-.35, .55], [.25, .35]].forEach(([x, z], i) => { const o = i % 2 ? lipstick(P.rose) : pumpBottle(P.pink); o.scale.setScalar(i % 2 ? 1.2 : .6); o.userData.s = o.scale.x; o.position.set(x - .2, .95, z + .2); S.add(o); goods.push(o); });
    const mirror = new THREE.Group(); mirror.position.set(2.2, .08, -.6); S.add(mirror);
    mesh(cyl(.03, .03, 1.3, 10), M(P.gold, { m: .8, r: .3 }), mirror);
    mesh(new THREE.TorusGeometry(.38, .03, 10, 40), M(P.gold, { m: .8, r: .3 }), mirror, 0, 1.6, 0);
    mesh(new THREE.CircleGeometry(.36, 40), M(0xcfe0ea, { r: .05, m: .9 }), mirror, 0, 1.6, 0);
    for (let i = 0; i < 6; i++) mesh(new THREE.CircleGeometry(.09, 20).rotateX(Math.PI / 2), glow(0xfff2dd, 2.2), S, -2.4 + i * .96, 3.09, .3, false);
    /* 화분, 손님(쇼핑백) */
    for (const x of [-3.9, 3.9]) { const tr = tree(.7); tr.position.set(x, .05, 2.4); S.add(tr); mesh(cyl(.25, .2, .35), M(0xe9e2d6), S, x, .05, 2.4); }
    const shoppers = movers(g, [[-1.0, 1.6], [.8, -1.6], [1.8, -.2], [1.2, 3.2], [-4.5, 3.8], [-6, 3.2], [-2.5, 3.0]], 7, 3.6, i => {
      const p = person([0x34495e, P.rose, 0x8e6c5a, 0x5b7c99, P.ivory, 0x2f2f2f, P.pink][i]);
      if (i % 2) mesh(rbox(.14, .16, .06, .02), M(P.pink, { r: .6 }), p, .13, .12, 0);
      return p;
    });
    upd[4] = (t, l) => {
      goods.forEach((o, i) => { const k = outBack(seg(t, T[4] + .2 + i * .012, T[4] + .5 + i * .012)); o.visible = k > .01; o.scale.set(o.userData.s, o.userData.s * Math.max(.01, k), o.userData.s); });
      shoppers(l);
    };
  }

  /* ===== 5. 본사: 유리 타워, 밤이 되며 창에 불이 켜지고, 앞 도로에 차량 불빛 궤적 ===== */
  {
    const g = stage(5);
    pad(g, 18, 8, 0xc9cdcf, .8).position.z = -1.5;
    mesh(rbox(60, .03, 2.8, .01), M(P.asphalt, { r: .9 }), g, 0, .01, 4.0);
    for (let i = 0; i < 20; i++) mesh(new THREE.PlaneGeometry(.9, .06).rotateX(-Math.PI / 2), M(0xf2f2f2), g, -28 + i * 3, .05, 4.0, false);
    const TW = new THREE.Group(); TW.position.set(0, .05, -2); g.add(TW);
    mesh(rbox(5, 1.1, 3.8, .08), M(0xeef0f1, { r: .5 }), TW);
    mesh(new THREE.PlaneGeometry(1.4, .8), glow(0xffe0b0, 1.2), TW, 0, .45, 1.91, false);
    const tower = new THREE.Group(); tower.position.y = 1.1; TW.add(tower);
    const glassM = new THREE.MeshStandardMaterial({ color: 0x2c4c68, metalness: .7, roughness: .12 });
    mesh(rbox(3.4, 7, 3, .06), glassM, tower);
    mesh(rbox(3.6, .3, 3.2, .06), M(0xe6eaec, { r: .5 }), tower, 0, 7, 0);
    const mul = [];
    for (let i = 0; i <= 8; i++) { const x = -1.7 + i * 3.4 / 8; mul.push(V(x, 0, 1.51), V(x, 7, 1.51)); const z = -1.5 + i * 3 / 8; mul.push(V(1.71, 0, z), V(1.71, 7, z)); }
    for (let j = 0; j <= 14; j++) { const y = j * .5; mul.push(V(-1.7, y, 1.51), V(1.7, y, 1.51), V(1.71, y, -1.5), V(1.71, y, 1.5)); }
    tower.add(lines(mul, 0xdfe7ec, .55));
    const NW = 8 * 14 * 2, wins = new THREE.InstancedMesh(new THREE.PlaneGeometry(.26, .3), glow(0xffc77a, 1.2), NW), wd = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qs = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), one = V(1, 1, 1), zero = V(0, 0, 0);
    for (let s = 0; s < 2; s++) for (let i = 0; i < 8; i++) for (let j = 0; j < 14; j++) {
      const u = -1.5 + (i + .5) * 3 / 8, y = j * .5 + .25;
      wd.push({ p: s ? V(1.72, y, u) : V(u * 3.4 / 3, y, 1.52), q: s ? qs : q, th: .15 + rnd() * 1.25 });
    }
    tower.add(wins);
    /* 옆 건물, 나무, 가로등, 깃발 */
    for (const [x, z, w, h, d] of [[-5.6, -2.6, 2.4, 3.4, 2.4], [5.4, -2.2, 2.2, 2.5, 2.8], [-8.5, -3.2, 2, 4.4, 2]]) {
      mesh(rbox(w, h, d, .06), M(0xd9dee1, { r: .6 }), g, x, .05, z);
      const ln = []; for (let y = .5; y < h; y += .5) ln.push(V(x - w / 2, y, z + d / 2 + .01), V(x + w / 2, y, z + d / 2 + .01));
      g.add(lines(ln, 0x9aa8b0, .7));
    }
    for (let i = 0; i < 6; i++) { const tr = tree(.75 + rnd() * .2); tr.position.set(-6.5 + i * 2.6, .05, 1.9); g.add(tr); }
    const lamps = [];
    for (let i = 0; i < 7; i++) {
      const x = -9 + i * 3;
      mesh(cyl(.03, .04, 1.8, 8), M(0x3a4045), g, x, .05, 2.6);
      mesh(rbox(.5, .06, .12, .02), M(0x3a4045), g, x + .2, 1.82, 2.6);
      lamps.push(mesh(new THREE.PlaneGeometry(.3, .08).rotateX(Math.PI / 2), glow(0xffe2b0, 3), g, x + .3, 1.81, 2.6, false));
    }
    const flags = [-1.2, 0, 1.2].map((x, i) => {
      mesh(cyl(.025, .025, 2.4, 8), M(0xe6e6e6, { m: .6, r: .3 }), g, x, .05, .9);
      return mesh(new THREE.PlaneGeometry(.6, .38).translate(.3, 0, 0), new THREE.MeshStandardMaterial({ color: [0x2e6fc2, P.green, 0xf2f2f2][i], roughness: .8, side: THREE.DoubleSide }), g, x, 2.2, .9);
    });
    /* 차량 불빛 궤적 */
    const NT = 26, trails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .05, .05), new THREE.MeshBasicMaterial({ toneMapped: false }), NT), tr = [];
    for (let i = 0; i < NT; i++) { const red = i % 2; tr.push({ red, o: rnd() * 40, len: 1.5 + rnd() * 2.5, sp: 14 + rnd() * 8, y: .22 + rnd() * .05, z: red ? 3.5 + rnd() * .2 : 4.4 + rnd() * .2 }); trails.setColorAt(i, red ? col(0xff3b30).multiplyScalar(5) : col(0xfff0d0).multiplyScalar(5)); }
    g.add(trails);
    upd[5] = (t, l, night) => {
      tower.scale.y = Math.max(.001, out3(seg(t, T[5] + .1, T[5] + .7)));
      wd.forEach((w, i) => { m4.compose(w.p, w.q, night > w.th ? one : zero); wins.setMatrixAt(i, m4); }); wins.instanceMatrix.needsUpdate = true;
      lamps.forEach(m => m.visible = night > .35);
      flags.forEach((f, i) => f.rotation.y = Math.sin(l * 6 + i) * .25);
      tr.forEach((c, i) => {
        const x = ((c.o + l * c.sp) % 40) - 20, k = night > .25 ? 1 : 0;
        m4.compose(V(c.red ? x : -x, c.y, c.z), q, V(c.len * k + .0001, 1, 1)); trails.setMatrixAt(i, m4);
      });
      trails.instanceMatrix.needsUpdate = true;
    };
  }

  /* ===== 6. 지구: 대륙 점, 대기 빛, 한국에서 해외 법인으로 뻗는 선 ===== */
  const R = 3.1, earth = new THREE.Group(); earth.position.copy(G); scene.add(earth); stages[6] = earth;
  const ll = (lat, lon, r = R) => { const ph = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180; return V(-r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)); };
  const globe = new THREE.Group(); earth.add(globe);
  globe.add(new THREE.Mesh(new THREE.SphereGeometry(R, 64, 40), new THREE.MeshStandardMaterial({ color: 0x0a1a26, roughness: .55, metalness: .2 })));
  const dotTex = tex(64, 64, c => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 64, 64); });
  {
    /* 대륙 윤곽(경도, 위도)을 대략 잡아 그 안의 점만 찍는다 */
    const LAND = [
      [[-168, 66], [-162, 70], [-140, 70], [-120, 72], [-95, 72], [-80, 73], [-62, 60], [-55, 52], [-66, 45], [-70, 42], [-76, 35], [-81, 31], [-80, 25], [-82, 28], [-84, 30], [-90, 29], [-97, 26], [-97, 22], [-92, 18], [-87, 21], [-84, 15], [-83, 9], [-78, 8], [-86, 12], [-92, 15], [-98, 16], [-105, 20], [-110, 23], [-112, 30], [-117, 33], [-121, 36], [-124, 40], [-124, 48], [-130, 55], [-140, 60], [-152, 60], [-160, 58], [-166, 62]],
      [[-55, 60], [-44, 60], [-20, 70], [-18, 80], [-40, 83], [-60, 82], [-70, 77], [-58, 70]],
      [[-80, 8], [-72, 12], [-62, 11], [-50, 0], [-35, -6], [-38, -13], [-40, -22], [-48, -26], [-53, -34], [-58, -38], [-65, -42], [-66, -48], [-70, -53], [-75, -50], [-74, -40], [-71, -30], [-70, -18], [-76, -14], [-81, -6], [-80, 0]],
      [[-10, 36], [-9, 43], [-2, 44], [-5, 48], [2, 51], [5, 53], [8, 57], [5, 61], [10, 64], [15, 69], [25, 71], [30, 70], [40, 66], [45, 68], [60, 69], [60, 55], [50, 47], [40, 46], [30, 46], [28, 41], [23, 40], [22, 37], [19, 40], [16, 38], [12, 44], [8, 44], [3, 43], [-1, 37]],
      [[-5, 50], [1, 51], [2, 53], [-2, 57], [-5, 58], [-6, 55], [-4, 53]],
      [[-17, 21], [-16, 28], [-10, 30], [-6, 36], [10, 37], [11, 33], [20, 31], [25, 32], [33, 31], [35, 28], [39, 20], [43, 12], [51, 12], [45, 2], [40, -5], [39, -15], [35, -23], [32, -29], [27, -34], [20, -35], [18, -30], [12, -17], [13, -8], [9, -1], [9, 4], [4, 6], [-4, 5], [-8, 4], [-13, 8], [-17, 13]],
      [[30, 46], [40, 46], [50, 47], [60, 55], [60, 69], [70, 73], [80, 73], [100, 78], [115, 74], [130, 72], [145, 72], [160, 70], [175, 68], [180, 66], [178, 62], [165, 60], [160, 54], [155, 58], [143, 59], [137, 54], [141, 48], [135, 43], [130, 42], [129, 35], [126, 34], [125, 39], [121, 40], [122, 37], [119, 35], [121, 31], [122, 28], [117, 23], [110, 21], [108, 22], [106, 18], [109, 12], [105, 9], [103, 10], [100, 13], [100, 8], [103, 1.5], [101, 3], [98, 8], [98, 16], [94, 17], [92, 22], [88, 22], [80, 15], [78, 8], [76, 12], [73, 20], [70, 22], [67, 25], [60, 25], [57, 26], [56, 24], [59, 22], [52, 17], [44, 12], [43, 16], [39, 22], [35, 28], [34, 31], [35, 36], [27, 37], [26, 40], [30, 41]],
      [[130, 31], [132, 34], [135, 34], [140, 35], [141, 38], [142, 42], [145, 44], [141, 45], [140, 41], [139, 38], [136, 36], [133, 35], [130, 33]],
      [[114, -22], [114, -34], [118, -35], [123, -34], [130, -32], [135, -35], [138, -35], [141, -38], [147, -38], [150, -37], [153, -31], [153, -25], [146, -19], [142, -11], [141, -17], [136, -12], [131, -11], [126, -14], [122, -18]],
      [[95, 5], [98, 4], [104, -2], [106, -6], [102, -4], [96, 2]], [[109, 2], [117, 7], [119, 1], [116, -4], [110, -3]], [[131, -1], [141, -3], [150, -10], [141, -9], [134, -4]],
    ];
    const inside = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    const pts = [], N = 12000;
    for (let i = 0; i < N; i++) {
      const y = 1 - 2 * (i + .5) / N, lat = Math.asin(y) * 180 / Math.PI, lon = ((i * 137.50776) % 360) - 180;
      if (LAND.some(p => inside(lon, lat, p))) pts.push(ll(lat, lon, R * 1.004));
    }
    globe.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ size: .08, map: dotTex, transparent: true, depthWrite: false, color: col(0x6fe0d0).multiplyScalar(1.6), toneMapped: false })));
  }
  const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.015, 64, 40), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, uniforms: { uOp: { value: 1 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform float uOp; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1. - abs(dot(vN, vV)), 2.2); f = pow(f, 3.); gl_FragColor = vec4(vec3(.3,.75,1.) * f * 1.4 * uOp, 1.); }',
  }));
  earth.add(atm);
  const KR = ll(37.5, 127);
  const DEST = [[40.7, -74], [43.7, -79.4], [31.2, 121.5], [1.35, 103.8], [51.5, -.1], [35.7, 139.7], [20.8, 106.7]];   // 미국·캐나다·중국·싱가포르·영국·일본·베트남
  const arcs = DEST.map(([la, lo], i) => {
    const b = ll(la, lo), mid = KR.clone().add(b).multiplyScalar(.5);
    const curve = new THREE.QuadraticBezierCurve3(KR, mid.normalize().multiplyScalar(R * (1.06 + KR.distanceTo(b) * .14)), b);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(80)), new THREE.LineBasicMaterial({ color: col(0x9feeff).multiplyScalar(2), toneMapped: false, transparent: true }));
    line.geometry.setDrawRange(0, 0); globe.add(line);
    const head = mesh(new THREE.SphereGeometry(.06, 10, 8), glow(0xffffff, 3), globe, 0, 0, 0, false);
    const pin = new THREE.Group(); pin.position.copy(b); pin.lookAt(b.clone().multiplyScalar(2)); globe.add(pin);
    mesh(new THREE.SphereGeometry(.07, 10, 8), glow(0xffc979, 3), pin, 0, 0, 0, false);
    const ring = mesh(new THREE.RingGeometry(.1, .13, 32), new THREE.MeshBasicMaterial({ color: col(0xffc979).multiplyScalar(2), toneMapped: false, transparent: true, side: THREE.DoubleSide }), pin, 0, 0, 0, false);
    return { curve, line, head, pin, ring, t0: T[6] + .35 + i * .13 };
  });
  const home = mesh(new THREE.SphereGeometry(.1, 12, 8), glow(P.green, 3), globe, KR.x, KR.y, KR.z, false);
  const baseRY = -Math.atan2(KR.x, KR.z);
  globe.rotation.set(.42, baseRY, 0);

  /* ===== 7. AI: 지구를 둘러싼 신경망이 한 점으로 모여 안전 상징(녹십자)이 된다 ===== */
  const ai = new THREE.Group(); ai.position.copy(G); scene.add(ai); stages[7] = ai;
  const nodeP = [];
  for (let i = 0; i < 260; i++) { const th = rnd() * 6.283, ph = Math.acos(2 * rnd() - 1), r = R * (1.2 + rnd() * .8); nodeP.push(V(Math.sin(ph) * Math.cos(th) * r, Math.cos(ph) * r, Math.sin(ph) * Math.sin(th) * r)); }
  const nl = [];
  nodeP.forEach((p, i) => nodeP.map((q, j) => [p.distanceToSquared(q), j]).filter(([d, j]) => j > i && d < 2.4).sort((a, b) => a[0] - b[0]).slice(0, 2).forEach(([, j]) => nl.push(p, nodeP[j])));
  const netM = new THREE.LineBasicMaterial({ color: col(0x7fe6ff).multiplyScalar(1.4), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const net = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(nl), netM);
  const nodeM = new THREE.PointsMaterial({ size: .2, map: dotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: col(0xbff4ff).multiplyScalar(2), toneMapped: false });
  const netG = new THREE.Group(); netG.add(net, new THREE.Points(new THREE.BufferGeometry().setFromPoints(nodeP), nodeM)); ai.add(netG);
  const crossG = new THREE.Group(); crossG.position.y = .6; ai.add(crossG);
  {
    const w = .46, L = 1.38, sh = new THREE.Shape();
    [[-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w], [L, -w], [L, w], [w, w], [w, L]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: .34, bevelEnabled: true, bevelThickness: .07, bevelSize: .07, bevelSegments: 4 }); geo.center();
    crossG.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: P.green, roughness: .22, metalness: .1, clearcoat: 1, clearcoatRoughness: .12, emissive: 0x0a4a2c, emissiveIntensity: .6 })));
    crossG.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: col(0x9ff7ff).multiplyScalar(2.2), toneMapped: false })));
    const ring = []; for (let i = 0; i < 128; i++) { const a = i / 128 * 6.283, b = (i + 1) / 128 * 6.283; ring.push(V(Math.cos(a) * 1.85, Math.sin(a) * 1.85, 0), V(Math.cos(b) * 1.85, Math.sin(b) * 1.85, 0)); }
    const rl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineDashedMaterial({ color: col(0x7fe6ff).multiplyScalar(1.6), toneMapped: false, dashSize: .12, gapSize: .08 }));
    rl.computeLineDistances(); crossG.add(rl); crossG.userData.ring = rl;
    const key2 = new THREE.PointLight(0x9ff7ff, 6, 10); key2.position.set(2, 2, 4); crossG.add(key2);
  }

  /* ---------- 후처리: 블룸 → 톤매핑 → 시네마(틸트시프트·모션블러·색보정·그레인·비네팅) ---------- */
  const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .45, .5, 1.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const cine = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uTilt: { value: 0 }, uBlur: { value: new THREE.Vector2() }, uGrain: { value: .045 }, uFade: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uRes, uBlur; uniform float uTime, uTilt, uGrain, uFade; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 uv = vUv;
        float tilt = uTilt * smoothstep(.1, .5, abs(uv.y - .5));
        vec3 acc = vec3(0.);
        for (int i = 0; i < 16; i++) {
          float fi = float(i), a = fi*2.39996, r = sqrt((fi+.5)/16.);
          vec2 d = vec2(cos(a), sin(a)) * r * tilt * vec2(uRes.y/uRes.x, 1.);
          acc += texture2D(tDiffuse, uv + d + uBlur*(fi/15. - .5)).rgb;
        }
        vec3 c = acc / 16.;
        vec2 cc = uv - .5;
        c.r = mix(c.r, texture2D(tDiffuse, uv - cc*.004).r, .6);
        c.b = mix(c.b, texture2D(tDiffuse, uv + cc*.004).b, .6);
        float l = dot(c, vec3(.299,.587,.114));
        c = mix(c, c*vec3(.9,1.02,1.1), (1.-l)*.4);
        c = mix(c, c*vec3(1.07,1.,.9), l*.3);
        c = (c - .5) * 1.07 + .5;
        c *= mix(1., smoothstep(1.0, .3, length(cc*vec2(1.15, 1.))), .55);
        c += (hash(uv*uRes + fract(uTime*7.)*113.) - .5) * uGrain;
        gl_FragColor = vec4(clamp(c, 0., 1.) * uFade, 1.);
      }`,
  });
  composer.addPass(cine);

  /* ---------- 카메라 샷: 각 장면에서 천천히 돌며(돌리) 다가가고, 경계에서 부드럽게 다음 장면으로 날아간다 ---------- */
  const SH = [
    { c: [.6, 0, 0], r: [15.5, 13], h: [3.2, 6], lh: [2.4, 3.6], a: [-.62, -.32] },
    { c: [.4, 0, 0], r: [14, 12], h: [3.4, 2.7], lh: [1.4, 1.2], a: [.55, .3] },
    { c: [.6, 0, 0], r: [10.5, 9.2], h: [3.1, 2.5], lh: [1.1, 1.0], a: [-.5, -.28] },
    { c: [.2, 0, -.3], r: [9, 7.8], h: [3.2, 2.6], lh: [1.3, 1.3], a: [.32, .12] },
    { c: [0, 0, -.4], r: [11.5, 10.2], h: [2.3, 2.0], lh: [1.9, 1.8], a: [-.22, .02] },
    { c: [0, 0, -1], r: [16, 14], h: [1.2, 1.8], lh: [3.3, 3.8], a: [.34, .2] },
    { c: null, r: [16, 14.5], h: [.8, .4], lh: [0, 0], a: [-.08, .06] },
    { c: null, r: [14.5, 14], h: [.3, -.8], lh: [0, -1.3], a: [.04, 0] },
  ];
  const cPos = V(), cLook = V(), tmpP = V(), tmpL = V();
  function shot(i, t, outP, outL) {
    const s = SH[i], k = seg(t, T[i] - .45, T[i + 1] + .45), e = lerp(k, io3(k), .35);
    const c = s.c ? V(GAP * i + s.c[0], s.c[1], s.c[2]) : G.clone();
    const a = lerp(s.a[0], s.a[1], e), r = lerp(s.r[0], s.r[1], e);
    outP.set(c.x + Math.sin(a) * r, c.y + lerp(s.h[0], s.h[1], e), c.z + Math.cos(a) * r);
    outL.set(c.x, c.y + lerp(s.lh[0], s.lh[1], e), c.z);
  }
  let fit = 1;
  function camAt(t) {
    let i = 0; while (i < SH.length - 1 && t > T[i + 1]) i++;
    shot(i, t, cPos, cLook);
    let fov = 0;
    const W = .4;
    const nb = i + 1 < SH.length && t > T[i + 1] - W ? i + 1 : (i > 0 && t < T[i] + W ? i - 1 : -1);
    if (nb >= 0) {
      const edge = nb > i ? T[i + 1] : T[i], k = smooth(seg(t, edge - W, edge + W));
      const [a, b] = nb > i ? [i, nb] : [nb, i];
      shot(a, t, cPos, cLook); shot(b, t, tmpP, tmpL);
      cPos.lerp(tmpP, k); cLook.lerp(tmpL, k);
      cPos.y += Math.sin(k * Math.PI) * 1.6;
      fov = Math.sin(k * Math.PI) * 9;
    }
    camera.position.copy(cLook).addScaledVector(cPos.clone().sub(cLook), fit);
    camera.lookAt(cLook);
    if (camera.fov !== 36 + fov) { camera.fov = 36 + fov; camera.updateProjectionMatrix(); }
  }

  /* ---------- 타임랩스 하늘·해 ---------- */
  const SKY_TOP = [[0, col(0x355a8e)], [2.8, col(0x3f86cf)], [5.6, col(0x3c7fc4)], [7.4, col(0x3a5f9a)], [8.9, col(0x2c3566)], [10.5, col(0x0f1834)], [12, col(0x02050b)], [99, col(0x02050b)]];
  const SKY_HOR = [[0, col(0xf2b48c)], [2.8, col(0xcfe6f2)], [5.6, col(0xf2e2c2)], [7.4, col(0xf7b77d)], [8.9, col(0xf07f68)], [10.5, col(0x5a3f6e)], [12, col(0x07101c)], [99, col(0x07101c)]];
  const ELEV = [[0, 6], [2.8, 40], [5.6, 58], [7.4, 36], [8.9, 12], [10.4, -3], [12, -12], [99, -12]];
  const AZ = [[0, -85], [2.75, -35], [2.85, -30], [5.55, 40], [5.65, 38], [7.35, 72], [7.45, 70], [8.85, 92], [8.95, 92], [10.45, 112], [99, 120]];
  const SUNI = [[0, .9], [1.6, 1.5], [2.8, 1.7], [7.4, 1.5], [8.9, 1.1], [10.3, .2], [12, .05], [99, .05]];
  const SUNC = [[0, col(0xffae78)], [1.8, col(0xffeedd)], [2.8, col(0xffffff)], [7.4, col(0xffe0b4)], [8.9, col(0xff9a62)], [10.5, col(0x9fb4ff)], [99, col(0x9fb4ff)]];
  const HEMI = [[0, .55], [2.8, .7], [7.4, .65], [8.9, .5], [10.5, .3], [12, .2], [99, .2]];
  const NIGHT = [[0, .1], [1.4, 0], [7.4, 0], [8.9, .45], [10.3, .9], [11, 1], [99, 1]];
  const sunDir = V(), lowSun = V();

  const resize = () => {
    const W = innerWidth, H = innerHeight;
    renderer.setSize(W, H, false); composer.setSize(W, H);
    cine.uniforms.uRes.value.set(W * PR, H * PR);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    fit = camera.aspect < 1 ? Math.pow(1 / camera.aspect, .85) : 1;   // 세로 화면은 뒤로 물러난다
  };
  resize(); addEventListener('resize', resize);

  const marks = [...root.querySelectorAll('[data-in]')];
  let t = 0, last = performance.now(), raf = 0, done = false;
  const prevCam = V(), vel = V(), right = V(), up = V(), white = col(0xffffff);

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    root.style.setProperty('--p', Math.min(1, t / END).toFixed(4));

    camAt(t);

    /* 하늘·해·안개 */
    const top = key(SKY_TOP, t), hor = key(SKY_HOR, t), night = key(NIGHT, t), sc = key(SUNC, t);
    skyU.uTop.value.copy(top); skyU.uHor.value.copy(hor); skyU.uNight.value = night;
    const el = key(ELEV, t) * Math.PI / 180, az = key(AZ, t) * Math.PI / 180;
    sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    skyU.uSun.value.copy(sunDir); skyU.uSunCol.value.copy(sc); skyU.uSunAmt.value = clamp(el * 6 + .4);
    sky.position.copy(camera.position);
    scene.fog.color.copy(hor);
    sun.color.copy(sc); sun.intensity = key(SUNI, t);
    lowSun.set(sunDir.x, Math.max(sunDir.y, .3), sunDir.z).normalize();
    sun.target.position.copy(cLook); sun.position.copy(cLook).addScaledVector(lowSun, 30);
    hemi.intensity = key(HEMI, t); hemi.color.copy(top).lerp(white, .45);
    scene.environmentIntensity = lerp(.35, .06, night);
    clouds.position.set(camera.position.x, 0, camera.position.z);
    cloudList.forEach(s => { const u = s.userData; s.position.set(((u.x + t * 16 + 1100) % 220) - 110, u.y, u.z); s.material.opacity = .75 * (1 - night); s.material.color.copy(sc).lerp(white, .5); });

    /* 장면: 보일 때만 그리고 움직인다 (l = 빠르게 흐르는 타임랩스 시간) */
    stages.forEach((g, i) => { g.visible = t > T[i] - .7 && t < T[i + 1] + .7; });
    for (let i = 0; i < 6; i++) if (stages[i].visible) upd[i](t, t * 1.6, night);
    nightThings.forEach(f => f(clamp((night - .2) * 2)));

    /* 지구 */
    const ek = out3(seg(t, T[6] - .3, T[6] + .5));
    earth.scale.setScalar(Math.max(.001, lerp(.55, 1, ek) * lerp(1, .5, io3(seg(t, T[7] + .45, T[7] + 1.1)))));
    globe.rotation.y = baseRY + .5 - io3(seg(t, T[6] - .4, T[6] + 1.6)) * .5 + Math.max(0, t - T[6]) * .03;
    atm.material.uniforms.uOp.value = 1 - seg(t, T[7] + .5, T[7] + 1.1);
    earth.visible = t > T[6] - .7 && t < T[7] + 1.2;
    arcs.forEach(a => {
      const k = io3(seg(t, a.t0, a.t0 + .6));
      a.line.geometry.setDrawRange(0, Math.round(k * 81)); a.head.visible = k > 0 && k < 1; a.head.position.copy(a.curve.getPoint(k));
      const pk = seg(t, a.t0 + .55, a.t0 + .8); a.pin.scale.setScalar(Math.max(.001, outBack(pk)));
      const rp = (t * 1.2 + a.t0) % 1; a.ring.scale.setScalar(1 + rp * 2.2); a.ring.material.opacity = (1 - rp) * pk;
    });
    home.scale.setScalar(1 + Math.sin(t * 6) * .2);

    /* AI */
    ai.visible = t > T[7] - .5;
    net.geometry.setDrawRange(0, Math.round(io3(seg(t, T[7] - .35, T[7] + .45)) * nl.length));
    netG.rotation.y = t * .3; netG.scale.setScalar(Math.max(.001, lerp(1.1, .04, io3(seg(t, T[7] + .5, T[7] + 1.15)))));
    const nk = seg(t, T[7] - .4, T[7] - .1) * (1 - seg(t, T[7] + .95, T[7] + 1.2));
    netM.opacity = .55 * nk; nodeM.opacity = nk;
    const ck = outBack(seg(t, T[7] + .95, T[7] + 1.5)); crossG.scale.setScalar(Math.max(.001, ck)); crossG.visible = ck > .01;
    crossG.rotation.y = lerp(-1.4, -.2, io3(seg(t, T[7] + .95, T[7] + 1.9))) + Math.sin(t * .8) * .05;
    crossG.userData.ring.rotation.z = t * .5;

    /* 시네마 효과: 카메라 속도로 모션 블러, 지상 장면에서는 틸트시프트 */
    camera.updateMatrixWorld();
    vel.copy(camera.position).sub(prevCam).divideScalar(Math.max(dt, .001)); prevCam.copy(camera.position);
    right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
    const sp = vel.length(), amt = t > .1 ? clamp((sp - 10) / 70) * .045 : 0;
    const bx = -vel.dot(right), by = -vel.dot(up), bl = Math.hypot(bx, by) || 1;
    cine.uniforms.uBlur.value.set(bx / bl * amt, by / bl * amt * camera.aspect);
    cine.uniforms.uTilt.value = .0055 * (1 - seg(t, T[6] - .5, T[6] + .3));
    cine.uniforms.uTime.value = t;
    cine.uniforms.uFade.value = seg(t, 0, .7);

    /* 마지막: 빛이 번지며 이력서로 */
    const flare = io3(seg(t, END - .35, END + .5));
    bloom.strength = .38 + flare * 2.4;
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
      composer.dispose && composer.dispose(); rt.dispose(); pmrem.dispose(); renderer.dispose();
    }, fast ? 600 : 1300);
  }

  raf = requestAnimationFrame(now => { last = now; frame(now); });
  return { skip: () => finish(true) };
}
