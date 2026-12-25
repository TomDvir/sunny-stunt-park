// The park. Every ramp is a side profile [u, height] extruded across a width,
// so the same data drives both the drawing and the physics.
import * as THREE from 'three';
import { photo, painted, loadSky } from './assets.js';

export const BOUND = 30; // fence, metres from the centre
export const features = [];
export const rails = [];

// Quarter pipe curve: from the ground (u=0) up to the coping.
function curve(R, deg, n = 28) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (deg * Math.PI / 180) * (i / n);
    pts.push([R * Math.sin(a), R * (1 - Math.cos(a))]);
  }
  return pts;
}

// x,z = where u=0 sits. yaw: the direction +u points (0 = -z, PI/2 = -x).
function add(x, z, yaw, width, profile, color, lipIndex = -1) {
  const f = {
    x, z, width, profile, color,
    ux: -Math.sin(yaw), uz: -Math.cos(yaw),
    lip: lipIndex < 0 ? null : profile[lipIndex][0],
  };
  features.push(f);
  return f;
}

function quarter(x, z, yaw, width, R, deg, deck, color) {
  const p = curve(R, deg);
  const lip = p.length - 1;
  const [u, h] = p[lip];
  p.push([u + deck, h]);
  return add(x, z, yaw, width, p, color, lip);
}

// Big half pipe on the left: ride along x.
quarter(-18, 2, Math.PI / 2, 14, 3, 80, 2.2, 0xff5a36);
quarter(-12, 2, -Math.PI / 2, 14, 3, 80, 2.2, 0xff5a36);
// Mini half pipe on the right.
quarter(14, 2, Math.PI / 2, 10, 1.8, 72, 1.6, 0x8e5bff);
quarter(18, 2, -Math.PI / 2, 10, 1.8, 72, 1.6, 0x8e5bff);
// Wide quarter pipes at the two ends.
quarter(0, -23, 0, 22, 2.6, 78, 2.5, 0x1fb6a8);
quarter(0, 23, Math.PI, 22, 2, 70, 2.5, 0xffb400);
// Funbox in the middle: up, flat, down.
add(0, -5, 0, 4, [[0, 0], [1.8, 0.7], [4.8, 0.7], [6.6, 0]], 0x2f8cff);
// Kickers with a gap.
add(-5.5, -4, 0, 2.2, [...curve(3, 34, 10), [1.9, 0]], 0xff3f8e);
add(-5.5, -13.5, Math.PI, 2.2, [...curve(3, 34, 10), [1.9, 0]], 0xff3f8e);
// Low ledge.
add(6, -4, 0, 1.2, [[0, 0], [0.01, 0.42], [5, 0.42], [5.01, 0]], 0x56c94a);

function rail(a, b) { rails.push({ a: new THREE.Vector3(...a), b: new THREE.Vector3(...b) }); }
rail([0, 1.05, -6.9], [0, 1.05, -9.7]);      // on the funbox
rail([4, 0.45, -2], [4, 0.45, -12]);         // long flat rail
rail([-4, 0.55, 6], [4, 0.55, 12]);          // diagonal rail
rail([9, 0.7, -8], [9, 0.35, -15]);          // down rail

const out = { h: 0, gx: 0, gz: 0, f: null, u: 0 };

// Surface height and slope under (x,z).
export function sample(x, z) {
  out.h = 0; out.gx = 0; out.gz = 0; out.f = null; out.u = 0;
  for (const f of features) {
    const dx = x - f.x, dz = z - f.z;
    const u = dx * f.ux + dz * f.uz;
    const v = dx * -f.uz + dz * f.ux;
    const p = f.profile;
    if (Math.abs(v) > f.width / 2 || u < 0 || u > p[p.length - 1][0]) continue;
    let i = 1;
    while (i < p.length - 1 && p[i][0] < u) i++;
    const [u0, h0] = p[i - 1], [u1, h1] = p[i];
    const slope = (h1 - h0) / (u1 - u0);
    const h = h0 + slope * (u - u0);
    if (h > out.h + 1e-6) { out.h = h; out.gx = slope * f.ux; out.gz = slope * f.uz; out.f = f; out.u = u; }
  }
  return out;
}

function canvasTexture(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const hex = (c) => `#${new THREE.Color(c).getHexString()}`;

function speckle(g, w, h, n, alpha) {
  for (let i = 0; i < n; i++) {
    const l = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${l},${l},${l},${alpha * Math.random()})`;
    g.fillRect(Math.random() * w, Math.random() * h, rnd(1, 3), rnd(1, 3));
  }
}

function concrete(g, w, h) {
  g.fillStyle = '#b9bcc0'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 40; i++) {
    const x = rnd(0, w), y = rnd(0, h), r = rnd(30, 120);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${Math.random() < 0.5 ? '60,60,70' : '230,230,225'},.16)`);
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(g, w, h, 16000, 0.3);
  g.strokeStyle = '#83878e'; g.lineWidth = 3; g.strokeRect(0, 0, w, h);
}

function grass(g, w, h) {
  g.fillStyle = '#4f9a39'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) {
    g.strokeStyle = `hsl(${rnd(85, 120)},${rnd(45, 70)}%,${rnd(24, 50)}%)`;
    g.lineWidth = rnd(1, 2);
    const x = rnd(0, w), y = rnd(0, h);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd(-4, 4), y - rnd(4, 11)); g.stroke();
  }
}

// Seams, screws and wheel marks painted over the wood. One tile is 2.4 m.
function panels() {
  return (g, w, h) => {
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = `rgba(${Math.random() < 0.7 ? '15,15,20' : '255,255,255'},${rnd(0.03, 0.16)})`;
      g.lineWidth = rnd(1, 5);
      const x = rnd(0, w), y = rnd(0, h);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rnd(-30, 30), y + rnd(40, 120), x + rnd(-30, 30), y + rnd(100, 260)); g.stroke();
    }
    g.fillStyle = 'rgba(0,0,0,.5)';
    g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h); g.fillRect(0, h / 2, w, 3);
    for (let x = 32; x < w; x += 160) for (const y of [24, h / 2 - 22, h / 2 + 24, h - 24]) {
      g.fillStyle = '#2b2d30'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill();
      g.fillStyle = '#c9ced4'; g.beginPath(); g.arc(x - 1, y - 1, 3.5, 0, 7); g.fill();
    }
  };
}

// Street art for the ramp sides.
function graffiti(color, word) {
  return (g, w, h) => {
    speckle(g, w, h, 4000, 0.12);
    const paint = ['#ffe14d', '#2ff3e0', '#ff4fa0', '#8dff4f', '#ffffff', '#ff8a2b'];
    for (let i = 0; i < 26; i++) {
      g.fillStyle = paint[i % paint.length] + '99';
      const x = rnd(0, w), y = rnd(0, h), r = rnd(6, 34);
      g.beginPath();
      for (let j = 0; j < 10; j++) g.lineTo(x + Math.cos(j * 0.628) * r * (j % 2 ? 0.45 : 1), y + Math.sin(j * 0.628) * r * (j % 2 ? 0.45 : 1));
      g.fill();
    }
    g.save(); g.translate(w / 2, h * 0.56); g.rotate(-0.06);
    g.font = `900 ${h * 0.55}px Impact, system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 22; g.strokeStyle = '#111'; g.strokeText(word, 0, 0, w * 0.85);
    g.lineWidth = 9; g.strokeStyle = '#fff'; g.strokeText(word, 0, 0, w * 0.85);
    const grad = g.createLinearGradient(0, -h * 0.3, 0, h * 0.3);
    grad.addColorStop(0, '#ffe14d'); grad.addColorStop(1, '#ff2d78');
    g.fillStyle = grad; g.fillText(word, 0, 0, w * 0.85);
    g.restore();
  };
}

const darker = (c) => new THREE.Color(c).multiplyScalar(0.55).getHex();
const standard = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, ...opts });
const WORDS = ['SUNNY', 'SHRED', 'FLY', 'SEND IT', 'STOKED', 'GRIND', 'AIR', 'RIDE'];
let wordIndex = 0;

function buildRamp(f) {
  const group = new THREE.Group();
  const p = f.profile, w = f.width / 2;
  const world = (u, v, h) => [f.x + u * f.ux - v * f.uz, h, f.z + u * f.uz + v * f.ux];
  const mesh = (pos, uv, idx, material) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (idx) g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  const paint = painted(f.color, panels());
  const deckMat = painted(null, panels());
  const art = painted(darker(f.color), graffiti(f.color, WORDS[wordIndex++ % WORDS.length]), 1536, 512);

  // Riding surface, split at sharp corners so shading stays crisp.
  const curved = f.lip === null ? p.length - 1 : p.findIndex((q) => q[0] === f.lip);
  const strip = (from, to, material) => {
    const pos = [], uv = [], idx = [];
    let run = 0;
    for (let i = from; i <= to; i++) {
      if (i > from) run += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      pos.push(...world(p[i][0], -w, p[i][1] + 0.005), ...world(p[i][0], w, p[i][1] + 0.005));
      uv.push(0, run / 2.4, f.width / 2.4, run / 2.4);
    }
    for (let i = 0; i < to - from; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    mesh(pos, uv, idx, material);
  };
  if (f.lip === null) for (let i = 0; i < p.length - 1; i++) strip(i, i + 1, paint);
  else { strip(0, curved, paint); strip(curved, p.length - 1, deckMat); }

  // Side walls and back wall, painted.
  const [eu, eh] = p[p.length - 1];
  const top = Math.max(...p.map((q) => q[1]));
  for (const v of [-w, w]) {
    const pos = [], uv = [];
    for (let i = 0; i < p.length - 1; i++) {
      const q = [[p[i][0], 0], [p[i + 1][0], 0], [p[i + 1][0], p[i + 1][1]], [p[i][0], p[i][1]]];
      for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...world(q[j][0], v, q[j][1])); uv.push(v > 0 ? q[j][0] / eu : 1 - q[j][0] / eu, q[j][1] / top); }
    }
    mesh(pos, uv, null, art);
  }
  if (eh > 0) mesh([...world(eu, -w, 0), ...world(eu, w, 0), ...world(eu, w, eh), ...world(eu, -w, eh)],
    [f.width / (eh * 3), 0, 0, 0, 0, 1, f.width / (eh * 3), 1], [0, 1, 2, 0, 2, 3], art);

  // Steel coping on the lip.
  const steel = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, metalness: 0.95, roughness: 0.25 });
  if (f.lip !== null) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, f.width, 14), steel);
    pipe.position.set(...world(f.lip, 0, p[curved][1]));
    pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-f.uz, 0, f.ux));
    pipe.castShadow = true;
    group.add(pipe);
    // Safety railing along the back of the deck.
    const along = new THREE.Vector3(-f.uz, 0, f.ux);
    for (const dh of [0.55, 1]) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, f.width, 8), steel);
      r.position.set(...world(eu - 0.05, 0, eh + dh));
      r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along);
      group.add(r);
    }
    for (let v = -w; v <= w + 0.01; v += f.width / Math.ceil(f.width / 2)) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), steel);
      post.position.set(...world(eu - 0.05, v, eh + 0.5));
      post.castShadow = true;
      group.add(post);
    }
  }
  return group;
}

export function buildPark(scene, renderer) {
  scene.background = new THREE.Color(0x9cc4ee); // until the real sky has loaded
  scene.fog = new THREE.Fog(0xbfd3e8, 90, 320);
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x8a7a5a, 0.35);
  const sun = new THREE.DirectionalLight(0xfff0d6, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(hemi, sun, sun.target);
  const offset = new THREE.Vector3(18, 30, 12);
  const follow = (x, z) => { sun.target.position.set(x, 0, z); sun.position.copy(sun.target.position).add(offset); };
  follow(0, 0);
  loadSky(scene, (dir) => { dir.y = Math.max(dir.y, 0.5); offset.copy(dir.normalize()).multiplyScalar(38); });

  const flat = (size, material, y) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
    scene.add(m);
  };
  flat(500, photo('leafy_grass', [200, 200], { color: 0x8fd070 }), -0.03);
  flat(BOUND * 2, photo('concrete_floor_worn_001', [22, 22], { color: 0xffffff, emissive: 0x2a2a2c }), 0);

  // Painted shapes on the ground.
  [[0, 6, 2.2, 0xff5a36], [-7, 10, 1.3, 0x2f8cff], [8, 8, 1.6, 0xffb400], [-6, -18, 1.4, 0x56c94a], [11, -18, 2, 0xff3f8e]]
    .forEach(([x, z, r, color], i) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.65, r, i % 2 ? 6 : 48),
        standard({ color, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); m.receiveShadow = true;
      scene.add(m);
    });

  for (const f of features) scene.add(buildRamp(f));

  const steel = new THREE.MeshStandardMaterial({ color: 0xffc21a, metalness: 0.8, roughness: 0.28 });
  const up = new THREE.Vector3(0, 1, 0);
  for (const { a, b } of rails) {
    const d = b.clone().sub(a);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, d.length(), 10), steel);
    bar.position.copy(a).addScaledVector(d, 0.5);
    bar.quaternion.setFromUnitVectors(up, d.normalize());
    bar.castShadow = true;
    scene.add(bar);
    for (const t of [0.05, 0.5, 0.95]) {
      const q = a.clone().lerp(b, t);
      const base = sample(q.x, q.z).h;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, q.y - base, 8), steel);
      post.position.set(q.x, (q.y + base) / 2, q.z);
      post.castShadow = true;
      scene.add(post);
    }
  }

  const m = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion();
  const place = (inst, i, x, y, z, sx, sy, sz) =>
    inst.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
  const colors = [0xff5a36, 0xffb400, 0x56c94a, 0x2f8cff, 0x8e5bff];

  // Fence with posts, rails and sponsor banners.
  const metal = new THREE.MeshStandardMaterial({ color: 0x39424f, metalness: 0.8, roughness: 0.4 });
  const bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 6), metal, 4 * 150);
  for (let i = 0; i < 600; i++) {
    const side = Math.floor(i / 150), t = -BOUND + (i % 150) * 0.4 + 0.2, e = BOUND + 0.4;
    const [x, z] = [[t, -e], [e, t], [-t, e], [-e, -t]][side];
    place(bars, i, x, 0.7, z, 1, 1, 1);
  }
  scene.add(bars);
  const banners = colors.map((color, i) => standard({ map: canvasTexture(768, 256, graffiti(color, ['SUNNY PARK', 'ROLL ON', 'BIG AIR', 'NO FEAR', 'HIGH FIVE'][i])) }));
  for (let side = 0; side < 4; side++) {
    const wall = new THREE.Group();
    wall.rotation.y = side * Math.PI / 2;
    for (const y of [0.25, 1.35]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(BOUND * 2 + 1, 0.07, 0.07), metal);
      r.position.set(0, y, -BOUND - 0.4);
      wall.add(r);
    }
    for (let j = 0; j < 5; j++) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1), banners[(j + side) % 5]);
      b.position.set(-24 + j * 12, 0.82, -BOUND - 0.34);
      wall.add(b);
    }
    scene.add(wall);
  }

  // Trees: bark trunks and branches, crowns made of thousands of small leaf sprigs.
  const sprig = canvasTexture(256, 256, (g) => {
    for (let i = 0; i < 70; i++) {
      const a = rnd(0, 7), r = Math.sqrt(Math.random()) * 100;
      g.save();
      g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
      g.rotate(rnd(0, 7));
      g.fillStyle = `hsl(${rnd(75, 115)},${rnd(45, 70)}%,${rnd(22, 46)}%)`;
      g.beginPath(); g.moveTo(-22, 0); g.quadraticCurveTo(0, -13, 22, 0); g.quadraticCurveTo(0, 13, -22, 0); g.fill();
      g.strokeStyle = '#ffffff30'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-20, 0); g.lineTo(20, 0); g.stroke();
      g.restore();
    }
  });
  const TREES = 56, LEAVES = 150, BRANCHES = 6;
  const bark = photo('bark_brown_02', [2, 2]);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.3, 3.4, 12), bark, TREES);
  const limbGeo = new THREE.CylinderGeometry(0.04, 0.11, 1.9, 7).translate(0, 0.95, 0);
  const limbs = new THREE.InstancedMesh(limbGeo, bark, TREES * BRANCHES);
  const leafMat = new THREE.MeshLambertMaterial({ map: sprig, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x1c2a10 });
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.9), leafMat, TREES * LEAVES);
  const euler = new THREE.Euler(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();
  for (let i = 0; i < TREES; i++) {
    const a = (i / TREES) * Math.PI * 2 + rnd(-0.04, 0.04), r = rnd(38, 56), x = Math.cos(a) * r, z = Math.sin(a) * r, s = rnd(0.9, 1.5);
    place(trunks, i, x, 1.7 * s, z, s, s, s);
    for (let j = 0; j < BRANCHES; j++) {
      turn.setFromEuler(euler.set(rnd(0.5, 1), (j / BRANCHES) * 7, 0, 'YXZ'));
      limbs.setMatrixAt(i * BRANCHES + j, m.compose(at.set(x, rnd(2.2, 3.3) * s, z), turn, size.set(s, s, s)));
    }
    const hue = rnd(-0.03, 0.03), light = rnd(0.75, 1.1);
    for (let j = 0; j < LEAVES; j++) {
      const k = i * LEAVES + j;
      const u = rnd(-1, 1), t = rnd(0, Math.PI * 2), d = Math.pow(Math.random(), 0.35), flatR = Math.sqrt(1 - u * u) * d;
      at.set(x + Math.cos(t) * flatR * 2.2 * s, (4.3 + u * d * 1.7) * s, z + Math.sin(t) * flatR * 2.2 * s);
      turn.setFromEuler(euler.set(rnd(-1.2, 0.4), rnd(0, 7), rnd(-0.6, 0.6)));
      leaves.setMatrixAt(k, m.compose(at, turn, size.set(s, s, s)));
      const l = light * (0.75 + 0.3 * (u * d + 1) / 2);
      leaves.setColorAt(k, c.setRGB(l + hue * 2, l, l - hue));
    }
  }
  scene.add(trunks, limbs, leaves);

  // Town around the park: rendered walls, inset glass that mirrors the sky, ledges and roofs.
  const tints = [0xc98f74, 0x9fb3bd, 0xd6c7a1, 0xb9a693, 0xa9b7a2, 0xc4bcb2];
  const walls = tints.map((color) => photo('concrete_floor_worn_001', [3, 6], { color }));
  const glass = new THREE.MeshStandardMaterial({ color: 0x45607a, metalness: 0.95, roughness: 0.08 });
  const trim = standard({ color: 0xe9e5dc }), roof = standard({ color: 0x4d4b50 });
  const panes = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 1.5, 0.08), glass, 1600);
  const sills = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.12, 0.3), trim, 1600);
  const house = new THREE.Object3D(), spot = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2, r = rnd(74, 94), w = Math.round(rnd(3, 4)) * 2.6, floors = Math.round(rnd(3, 7)), h = floors * 2.8 + 0.6;
    house.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    house.rotation.y = -a - Math.PI / 2; // front faces the park
    house.updateMatrix();
    const body = (geo, material, y, z = 0) => {
      const o = new THREE.Mesh(geo, material);
      o.position.set(0, y, z).applyMatrix4(house.matrix);
      o.rotation.y = house.rotation.y;
      scene.add(o);
    };
    body(new THREE.BoxGeometry(w, h, 7), walls[i % 6], h / 2);
    body(new THREE.BoxGeometry(w + 0.5, 0.4, 7.5), trim, h + 0.2);
    body(new THREE.BoxGeometry(w * 0.6, 1, 4), roof, h + 0.9);
    for (let floor = 0; floor < floors && n < 1600; floor++) {
      for (let x = -w / 2 + 1.3; x < w / 2 && n < 1600; x += 2.6, n++) {
        const y = floor * 2.8 + 1.8;
        panes.setMatrixAt(n, spot.makeTranslation(x, y, 3.52).premultiply(house.matrix));
        sills.setMatrixAt(n, spot.makeTranslation(x, y - 0.82, 3.62).premultiply(house.matrix));
      }
    }
  }
  panes.count = sills.count = n;
  scene.add(panes, sills);

  // Lamp posts, flags and benches.
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xffe9a0, emissiveIntensity: 0.6 });
  const wood = standard({ color: 0xa8703c });
  const add = (geo, material, x, y, z) => {
    const o = new THREE.Mesh(geo, material);
    o.position.set(x, y, z); o.castShadow = true;
    scene.add(o);
    return o;
  };
  [[-27, -27], [27, -27], [-27, 27], [27, 27], [-27, 0], [27, 0]].forEach(([x, z], i) => {
    add(new THREE.CylinderGeometry(0.08, 0.12, 6, 10), metal, x, 3, z);
    add(new THREE.SphereGeometry(0.32, 16, 10), lamp, x, 6.2, z);
    add(new THREE.BoxGeometry(1.3, 0.8, 0.04), standard({ color: colors[i % 5] }), x + 0.72, 5.2, z);
  });
  [[-8, 26.5], [8, 26.5], [25, -14], [25, 14]].forEach(([x, z]) => {
    const along = Math.abs(x) > 20 ? [0.5, 2.2] : [2.2, 0.5];
    add(new THREE.BoxGeometry(along[0], 0.1, along[1]), wood, x, 0.48, z);
    for (const d of [-0.9, 0.9]) add(new THREE.BoxGeometry(0.1, 0.45, 0.1), metal, x + (along[0] > 1 ? d : 0), 0.22, z + (along[1] > 1 ? d : 0));
  });
  return { follow };
}
