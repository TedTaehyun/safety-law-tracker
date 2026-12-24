/* 브랜드 인트로 (약 7.6초): 전통의 안전(녹십자) → AI(신경망) → 다음 세대의 안전
   빌드: intro/build.sh → assets/intro.js (three.js 포함 한 파일)
   index.html의 머리 스크립트가 재생 여부를 정하고, 이 모듈의 run()을 부른다. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';

const END = 6.7;          // 이 시각에 이력서로 넘어가기 시작
const GREEN = 0x16a35e;   // 안전 녹십자
const CYAN = new THREE.Color(0x7fe6ff);

/* ---------- 작은 도구 ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));                 // 구간 진행률 0~1
const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const out3 = x => 1 - Math.pow(1 - x, 3);
const lerp = (a, b, k) => a + (b - a) * k;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function roundedPoly(pts, r) {
  const s = new THREE.Shape(), n = pts.length, v = new THREE.Vector2();
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const a = v.clone().subVectors(p0, p1).normalize().multiplyScalar(r).add(p1);
    const b = v.clone().subVectors(p2, p1).normalize().multiplyScalar(r).add(p1);
    i ? s.lineTo(a.x, a.y) : s.moveTo(a.x, a.y);
    s.quadraticCurveTo(p1.x, p1.y, b.x, b.y);
  }
  s.closePath();
  return s;
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* AI 층(점·선) 셰이더: 스캔선 왼쪽에서만 보이고, 스캔선 근처는 더 밝게.
   aD(중심에서 거리) < uGrow 인 부분만 보여 네트워크가 퍼지고 모이는 효과를 낸다. */
function aiMaterial(points) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      uScan: { value: -99 }, useScan: { value: 1 }, uGrow: { value: 99 }, uOpacity: { value: 1 },
      uTime: { value: 0 }, uSize: { value: 1 }, uPx: { value: 1 }, uColor: { value: CYAN.clone() },
    },
    vertexShader: `
      uniform float uScan, useScan, uGrow, uTime, uSize, uPx;
      attribute float aD; attribute float aR;
      varying float vA; varying float vBand;
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float vis = useScan > .5 ? 1.0 - smoothstep(uScan - .06, uScan + .06, wp.x) : 1.0;
        float grow = 1.0 - smoothstep(uGrow - .35, uGrow, aD);
        vBand = useScan > .5 ? exp(-pow((wp.x - uScan) * 5.0, 2.0)) : 0.0;
        float tw = .65 + .35 * sin(uTime * 3.0 + aR * 40.0);
        vA = vis * grow * tw;
        vec4 mv = viewMatrix * wp;
        gl_Position = projectionMatrix * mv;
        ${points ? 'gl_PointSize = uSize * uPx * (1.0 + vBand * 2.2) * (6.0 / -mv.z);' : ''}
      }`,
    fragmentShader: `
      uniform float uOpacity; uniform vec3 uColor;
      varying float vA; varying float vBand;
      void main(){
        ${points ? 'vec2 c = gl_PointCoord - .5; float d = length(c); if (d > .5) discard; float s = smoothstep(.5, .0, d);' : 'float s = 1.0;'}
        vec3 col = mix(uColor, vec3(1.0), vBand * .7);
        gl_FragColor = vec4(col * (1.0 + vBand * 1.5), s * vA * uOpacity);
      }`,
  });
}

function withAttrs(geo, ds) {
  const n = geo.attributes.position.count, r = new Float32Array(n);
  for (let i = 0; i < n; i++) r[i] = rnd();
  geo.setAttribute('aR', new THREE.BufferAttribute(r, 1));
  geo.setAttribute('aD', new THREE.BufferAttribute(ds || new Float32Array(n), 1));
  return geo;
}

/* ---------- 실행 ---------- */
export function run(root, { onEnd } = {}) {
  const canvas = root.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  renderer.setClearColor(0x04070a, 1);
  renderer.localClippingEnabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x04070a, 0.045);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentRotation.set(0, Math.PI * .75, 0);   // 환경 조명의 밝은 면이 정면 반사로 들어오지 않게
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

  /* 조명: 1막에서 왼쪽→오른쪽으로 훑는 키 라이트, 2막의 청록 역광 */
  const key = new THREE.DirectionalLight(0xffffff, 0); scene.add(key);
  const rim = new THREE.PointLight(0x5fd8ff, 0, 12); rim.position.set(0, 1.5, -3); scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, .08));

  const hero = new THREE.Group(); scene.add(hero);

  /* 녹십자 */
  const w = .46, L = 1.38;
  const shape = roundedPoly([[-w, L], [-w, w], [-L, w], [-L, -w], [-w, -w], [-w, -L], [w, -L], [w, -w], [L, -w], [L, w], [w, w], [w, L]]
    .map(([x, y]) => new THREE.Vector2(x, y)), .11);
  const crossGeo = new THREE.ExtrudeGeometry(shape, { depth: .34, bevelEnabled: true, bevelThickness: .07, bevelSize: .06, bevelSegments: 5, curveSegments: 8 });
  crossGeo.center();
  const scanPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 99);
  const solidMat = new THREE.MeshPhysicalMaterial({
    color: GREEN, metalness: .2, roughness: .4, clearcoat: .4, clearcoatRoughness: .25,
    envMapIntensity: .25, emissive: new THREE.Color(0x5fd8ff), emissiveIntensity: 0,
    transparent: true, opacity: 0, side: THREE.DoubleSide, clippingPlanes: [scanPlane],
  });
  const solid = new THREE.Mesh(crossGeo, solidMat); hero.add(solid);

  /* 십자의 AI 판: 모서리 선 + 표면 점 + 이웃 점을 잇는 신경망 */
  const edgeMat = aiMaterial(false);
  const edges = new THREE.LineSegments(withAttrs(new THREE.EdgesGeometry(crossGeo, 28)), edgeMat); hero.add(edges);

  const sampler = new MeshSurfaceSampler(new THREE.Mesh(crossGeo)).build();
  const N = innerWidth < 700 ? 900 : 1400, sp = new Float32Array(N * 3), tmp = new THREE.Vector3();
  for (let i = 0; i < N; i++) { sampler.sample(tmp); tmp.toArray(sp, i * 3); }
  const dotMat = aiMaterial(true); dotMat.uniforms.uSize.value = 2.2;
  const dots = new THREE.Points(withAttrs(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3))), dotMat);
  hero.add(dots);

  const link = [];
  for (let i = 0; i < N; i++) {
    let got = 0;
    for (let j = i + 1; j < N && got < 2; j++) {
      const dx = sp[i * 3] - sp[j * 3], dy = sp[i * 3 + 1] - sp[j * 3 + 1], dz = sp[i * 3 + 2] - sp[j * 3 + 2];
      if (dx * dx + dy * dy + dz * dz < .055) { link.push(...sp.slice(i * 3, i * 3 + 3), ...sp.slice(j * 3, j * 3 + 3)); got++; }
    }
  }
  const netMat = aiMaterial(false); netMat.uniforms.uOpacity.value = .55;
  const net = new THREE.LineSegments(withAttrs(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(link, 3))), netMat);
  hero.add(net);

  /* 바깥으로 퍼지는 네트워크 (2막) */
  const M = 240, op = [], od = [];
  for (let i = 0; i < M; i++) {
    const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1), r = 1.9 + rnd() * 2.6;
    op.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * r * 1.25, Math.cos(ph) * r * .8, Math.sin(ph) * Math.sin(th) * r * .55));
  }
  const ol = [], ola = [];
  op.forEach((p, i) => {
    const near = op.map((q, j) => [p.distanceToSquared(q), j]).filter(([d, j]) => j !== i && d < 1.6).sort((a, b) => a[0] - b[0]).slice(0, 2);
    near.forEach(([, j]) => { ol.push(p.x, p.y, p.z, op[j].x, op[j].y, op[j].z); ola.push(p.length(), op[j].length()); });
    if (i % 3 === 0) { const k = (rnd() * N | 0) * 3; ol.push(p.x, p.y, p.z, sp[k], sp[k + 1], sp[k + 2]); ola.push(p.length(), .2); }
    od.push(p.length());
  });
  const outerMat = aiMaterial(false); outerMat.uniforms.useScan.value = 0; outerMat.uniforms.uGrow.value = 0; outerMat.uniforms.uOpacity.value = .5;
  const outer = new THREE.LineSegments(withAttrs(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ol, 3)), new Float32Array(ola)), outerMat);
  const nodeMat = aiMaterial(true); nodeMat.uniforms.useScan.value = 0; nodeMat.uniforms.uGrow.value = 0; nodeMat.uniforms.uSize.value = 4.5;
  const nodes = new THREE.Points(withAttrs(new THREE.BufferGeometry().setFromPoints(op), new Float32Array(od)), nodeMat);
  hero.add(outer, nodes);

  /* 안전 테이프 링 (1막) — 스캔이 지나가면 점선 링으로 바뀐다 */
  const tape = canvasTex(512, 32, (g, W, H) => {
    g.fillStyle = '#16181a'; g.fillRect(0, 0, W, H); g.fillStyle = '#f2c230';
    for (let x = -H; x < W + H; x += 32) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + 16, H); g.lineTo(x + 16 + H, 0); g.lineTo(x + H, 0); g.fill(); }
  });
  tape.wrapS = THREE.RepeatWrapping; tape.repeat.set(9, 1);
  const ringMat = new THREE.MeshStandardMaterial({ map: tape, roughness: .55, metalness: .1, side: THREE.DoubleSide, transparent: true, opacity: 0, clippingPlanes: [scanPlane] });
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, .13, 200, 1, true), ringMat);
  const ringDots = (() => {
    const p = []; for (let i = 0; i < 420; i++) { const a = i / 420 * Math.PI * 2; p.push(new THREE.Vector3(Math.cos(a) * 2.2, (rnd() - .5) * .1, Math.sin(a) * 2.2)); }
    const m = aiMaterial(true); m.uniforms.uSize.value = 2.4;
    return new THREE.Points(withAttrs(new THREE.BufferGeometry().setFromPoints(p)), m);
  })();
  const ringG = new THREE.Group(); ringG.add(ring, ringDots); ringG.rotation.set(1.18, 0, .18); hero.add(ringG);

  /* 스캔선 */
  const glowTex = canvasTex(128, 8, (g, W) => {
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, 'rgba(95,216,255,0)'); gr.addColorStop(.5, 'rgba(160,240,255,1)'); gr.addColorStop(1, 'rgba(95,216,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, 8);
  });
  const scanG = new THREE.Group();
  const mk = (wd, op, map) => new THREE.Mesh(new THREE.PlaneGeometry(wd, 8), new THREE.MeshBasicMaterial({ color: 0xbff4ff, map, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const scanCore = mk(.012, 1), scanGlow = mk(.55, .3, glowTex);
  scanG.add(scanGlow, scanCore); scanG.position.z = .9; scanG.visible = false; scene.add(scanG);

  /* 먼지 입자 */
  const dustP = new Float32Array(700 * 3);
  for (let i = 0; i < 700; i++) { dustP[i * 3] = (rnd() - .5) * 18; dustP[i * 3 + 1] = (rnd() - .5) * 11; dustP[i * 3 + 2] = (rnd() - .5) * 12 - 2; }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dustP, 3)),
    new THREE.PointsMaterial({ color: 0x9fb8c0, size: .022, transparent: true, opacity: .45, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  /* 후처리: 빛 번짐 */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .5, .45, .62);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let fit = 1;
  const resize = () => {
    const W = innerWidth, H = innerHeight;
    renderer.setSize(W, H, false); composer.setSize(W, H);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    fit = camera.aspect < 1 ? Math.pow(1 / camera.aspect, .9) : 1;   // 세로 화면에서는 뒤로 물러나 십자를 다 담는다
    scene.fog.density = .045 / fit;                                   // 물러난 만큼 안개를 옅게 해 밝기를 맞춘다
    const px = renderer.getPixelRatio() * H / 900;
    [dotMat, nodeMat, ringDots.material].forEach(m => m.uniforms.uPx.value = px);
  };
  resize(); addEventListener('resize', resize);

  /* ---------- 장면 타임라인 ---------- */
  const marks = [...root.querySelectorAll('[data-in]')];
  const ai = [edgeMat, dotMat, netMat, outerMat, nodeMat, ringDots.material];
  let t = 0, last = performance.now(), raf = 0, done = false;

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;

    /* 1막 0~2.3초: 어둠 속에서 녹십자와 안전 테이프 링이 떠오르고 빛이 훑는다 */
    const rise = out3(seg(t, .15, 1.6));
    solidMat.opacity = Math.max(rise, solidMat.opacity);
    hero.scale.setScalar(lerp(.9, 1, rise));
    hero.rotation.y = lerp(-.8, -.12, ease(seg(t, 0, 4.9))) - ease(seg(t, 4.9, 6.2)) * .1;
    hero.rotation.x = lerp(.28, .1, ease(seg(t, 0, 5.6)));
    hero.position.y = lerp(0, 1.05, ease(seg(t, 4.9, 6.1)));
    key.intensity = 1.5 * seg(t, .1, 1.0);
    key.position.set(lerp(-7, 7, ease(seg(t, .4, 2.4))), 3, 5);
    ringMat.opacity = out3(seg(t, .5, 1.5)) * (1 - seg(t, 4.2, 4.8));
    ringG.rotation.y = t * .35;
    camera.position.set(lerp(-.6, 0, ease(seg(t, 0, 5))), lerp(-.4, 0, ease(seg(t, 0, 5))), lerp(11.5, 8.2, ease(seg(t, 0, 4.9))) + ease(seg(t, 4.9, 6.2)) * 3.8);
    camera.position.multiplyScalar(fit); camera.lookAt(0, camera.position.y * .1 + ease(seg(t, 4.9, 6.1)) * .25, 0);

    /* 2막 2.3~4.8초: 스캔선이 지나가며 십자가 신경망으로 바뀌고, 네트워크가 바깥으로 퍼진다 */
    const sx = lerp(-3.4, 3.4, ease(seg(t, 2.3, 4.0)));
    scanPlane.constant = t < 2.3 ? 99 : t < 4.85 ? -sx : 99;
    scanG.visible = t > 2.25 && t < 4.1; scanG.position.x = sx;
    const sv = Math.pow(Math.sin(seg(t, 2.3, 4.0) * Math.PI), .6); scanCore.material.opacity = sv * .9; scanGlow.material.opacity = sv * .3;
    [edgeMat, dotMat, netMat, ringDots.material].forEach(m => { m.uniforms.uScan.value = t < 2.3 ? -99 : t < 4.85 ? sx : 99; });
    rim.intensity = 8 * seg(t, 2.4, 3.2) * (1 - seg(t, 5, 6));
    const grow = ease(seg(t, 2.9, 4.5)) * 5.2 * (1 - ease(seg(t, 4.95, 5.9)));
    outerMat.uniforms.uGrow.value = nodeMat.uniforms.uGrow.value = grow;

    /* 3막 4.85초~: 네트워크가 십자로 모이고, 십자가 다시 단단해지며 모서리에 AI 빛이 남는다 */
    if (t >= 4.85) {
      const back = ease(seg(t, 4.85, 5.7));
      solidMat.opacity = back; solidMat.emissiveIntensity = (1 - back) * .3;
      solidMat.transparent = back < 1;
      dotMat.uniforms.uOpacity.value = lerp(1, .12, back);
      netMat.uniforms.uOpacity.value = lerp(.55, 0, back);
      ringDots.material.uniforms.uOpacity.value = 1 - back;
      edgeMat.uniforms.uOpacity.value = 1;
    }
    /* 마지막: 빛이 번지며 이력서로 */
    const flare = ease(seg(t, END - .35, END + .5));
    bloom.strength = .5 + flare * 2.6 + Math.max(0, 1 - Math.abs(t - 3.2) / .9) * .25;
    renderer.toneMappingExposure = 1 + flare * .8;

    ai.forEach(m => m.uniforms.uTime.value = t);
    const dp = dust.geometry.attributes.position;
    for (let i = 0; i < 700; i++) { dp.array[i * 3 + 1] += dt * .06; if (dp.array[i * 3 + 1] > 5.5) dp.array[i * 3 + 1] = -5.5; }
    dp.needsUpdate = true;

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
      composer.dispose && composer.dispose(); pmrem.dispose(); renderer.dispose();
    }, fast ? 600 : 1300);
  }

  raf = requestAnimationFrame(now => { last = now; frame(now); });
  return { skip: () => finish(true) };
}
