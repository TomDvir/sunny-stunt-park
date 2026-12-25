import * as THREE from 'three';
import { buildPark, sample } from './park.js';
import { createRide } from './ride.js';
import { createGestures } from './gestures.js';
import { createRider } from './rider.js';
import { createHuman } from './human.js';
import { createScooter } from './scooter.js';
import { startAudio, updateAudio, sfx } from './audio.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(0.6);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 600);
const rig = new THREE.Group(); // the play space, carried around by the scooter
rig.add(camera);
scene.add(rig);
const park = buildPark(scene, renderer);

// ---------- scooter ----------
const { scooter, flip, body, front, deck, setBar } = createScooter();
scene.add(scooter);

// ---------- rider ----------
const rider = createHuman(createRider());
body.add(rider.group);
const sources = [0, 1].map((i) => {
  const s = { grip: renderer.xr.getControllerGrip(i), hand: renderer.xr.getHand(i), aim: renderer.xr.getController(i), data: null };
  s.aim.addEventListener('connected', (e) => (s.data = e.data));
  s.aim.addEventListener('disconnected', () => (s.data = null));
  rig.add(s.grip, s.hand, s.aim);
  return s;
});

// ---------- text ----------
function panel(w, h, px) {
  const c = document.createElement('canvas');
  c.width = px; c.height = Math.round(px * h / w);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
  mesh.renderOrder = 10;
  let last = '';
  mesh.write = (lines) => {
    const key = JSON.stringify(lines);
    if (key === last) return;
    last = key;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    lines.forEach(([text, size, color], i) => {
      g.font = `800 ${size}px system-ui, sans-serif`;
      g.lineWidth = size / 5; g.strokeStyle = '#10233acc';
      const y = c.height * (i + 0.5) / lines.length;
      g.strokeText(text, c.width / 2, y, c.width - 20);
      g.fillStyle = color; g.fillText(text, c.width / 2, y, c.width - 20);
    });
    tex.needsUpdate = true;
  };
  return mesh;
}
const hud = panel(0.6, 0.2, 512), pop = panel(1.6, 0.25, 1024);
scene.add(hud, pop);
const fader = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8),
  new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.BackSide, transparent: true, opacity: 0, depthTest: false }));
fader.renderOrder = 20; fader.visible = false;
camera.add(fader);

// ---------- game ----------
let popTime = 0, fade = 0, playing = false;
function say(text, color = '#fff', time = 2) { pop.write([[text, 70, color]]); popTime = time; }
const ride = createRide((type, text) => {
  sfx[type]?.();
  if (type === 'score') say(text, '#ffe14d', 2.5);
  if (type === 'trick') say(text, '#8ff7ff', 1);
  if (type === 'bail') say(text, '#ff6a4d');
  if (type === 'push') pushT = 0;
  if (type === 'turn') fade = 1;
});
const gestures = createGestures();

// Where you stand in your room, and which way you face there.
const centre = new THREE.Vector3();
let roomYaw = 0, calibrateIn = 0;
function calibrate() {
  centre.set(camera.position.x, 0, camera.position.z);
  roomYaw = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').y;
  gestures.calibrate(camera.position.y);
}
const toRider = (p) => p.clone().sub(centre).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -roomYaw);
const toWorld = (p) => p.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, ride.heading).add(new THREE.Vector3(ride.x, ride.y, ride.z));

function readXR(dt) {
  const hands = { left: null, right: null };
  let brake = 0, button = false;
  for (const s of sources) {
    const side = s.data?.handedness;
    if (!hands.hasOwnProperty(side)) continue;
    let node = s.grip;
    if (s.data.hand) {
      const j = s.hand.joints;
      node = j.wrist;
      const a = j['thumb-tip'], b = j['index-finger-tip'];
      if (a && b && a.position.distanceTo(b.position) < 0.025) brake++;
    } else {
      const b = s.data.gamepad?.buttons;
      if (b?.[0]?.pressed) brake++;
      if (b?.[4]?.pressed) button = true;
    }
    if (node?.visible) hands[side] = node.position;
  }
  const head = toRider(camera.position);
  const input = gestures.update(dt, ride, head, hands.left && toRider(hands.left), hands.right && toRider(hands.right), brake === 2);
  if (button) input.restart = true;
  return { input, head, l: hands.left && toRider(hands.left), r: hands.right && toRider(hands.right) };
}

// ---------- keyboard ----------
const keys = new Set();
let spaceHeld = 0;
const trickKeys = { Digit1: 'whip', Digit2: 'bar', Digit3: 'back', Digit4: 'front', Digit5: 'nohand' };
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (!playing || e.repeat) return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') ride.push();
  if (e.code === 'KeyV') { firstPerson = !firstPerson; lookTurn = 0; }
  if (e.code === 'KeyR') { ride.reset(true); fade = 1; }
  if (trickKeys[e.code]) ride.doTrick(trickKeys[e.code]);
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space' && playing) { ride.hop(Math.min(1, spaceHeld * 2)); spaceHeld = 0; }
});
addEventListener('blur', () => keys.clear());

function readKeys(dt) {
  const held = (...k) => k.some((c) => keys.has(c));
  if (held('Space')) spaceHeld += dt;
  return {
    steer: (held('KeyA', 'ArrowLeft') ? 0.8 : 0) - (held('KeyD', 'ArrowRight') ? 0.8 : 0),
    pump: held('KeyW', 'ArrowUp') && ride.slope ? 0.55 : 0,
    brake: held('KeyS', 'ArrowDown'),
    crouch: held('Space') ? Math.min(0.3, spaceHeld) : 0,
  };
}

// ---------- drawing the scooter and rider ----------
const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), tilt = new THREE.Quaternion(), yawQ = new THREE.Quaternion();
const baseTilt = new THREE.Quaternion(), leanQ = new THREE.Quaternion(), forwardAxis = new THREE.Vector3(0, 0, -1);
let lean = 0;

// Which way the ground will face where you are going to land.
function landingNormal(out) {
  let x = ride.x, y = ride.y, z = ride.z, vy = ride.vy;
  for (let i = 0; i < 90; i++) {
    vy -= 9.8 / 30; x += ride.vx / 30; y += vy / 30; z += ride.vz / 30;
    const s = sample(x, z);
    if (vy < 0 && y <= s.h) return out.set(-s.gx, 1, -s.gz).normalize();
  }
  return out.copy(up);
}

let barReach = 0; // how far the grips are in front of or behind their usual place
function placeScooter(dt, barHeight, barAngle) {
  if (ride.mode === 'ground') {
    const s = sample(ride.x, ride.z);
    normal.set(-s.gx, 1, -s.gz).normalize();
  } else if (ride.mode === 'air') landingNormal(normal);
  else normal.copy(up);
  // The deck follows the ground, and rotates steadily towards the landing in the air.
  if (renderer.xr.isPresenting || firstPerson) {
    // Your body stays upright in first person, so the deck only tips a little.
    const a = normal.angleTo(up), most = 0.3;
    if (a > most) normal.lerpVectors(up, normal, most / a).normalize();
  }
  tilt.setFromUnitVectors(up, normal);
  baseTilt.slerp(tilt, 1 - Math.exp(-(ride.mode === 'ground' ? 30 : 3.5) * dt));
  // Lean into turns.
  const want = THREE.MathUtils.clamp(Math.atan2(ride.turnRate * ride.speed(), 9.8), -0.5, 0.5);
  lean += (want - lean) * Math.min(1, dt * 7);
  yawQ.setFromAxisAngle(up, ride.heading);
  leanQ.setFromAxisAngle(forwardAxis, -lean);
  scooter.quaternion.copy(baseTilt).multiply(yawQ).multiply(leanQ);
  scooter.position.set(ride.x, ride.y, ride.z);

  const t = ride.trick ? ride.trick.t * ride.trick.t * (3 - 2 * ride.trick.t) : 0, k = ride.trick?.k;
  const turn = t * Math.PI * 2;
  // On screen the rider flips with the scooter; in VR your view stays level.
  flip.rotation.set(k === 'back' ? turn : k === 'front' ? -turn : 0, 0, 0);
  if (ride.mode === 'bail') flip.rotation.z = Math.min(1.5, (1.4 - ride.bailTime) * 4);
  deck.rotation.y = k === 'whip' ? turn : 0;
  front.rotation.y = barAngle + (k === 'bar' ? turn : 0);
  setBar(barHeight, barReach);
}

const V = () => new THREE.Vector3();
const pose = { hips: V(), chest: V(), hands: [V(), V()], feet: [V(), V()], look: 0, height: 1.5 };
const KID = 0.86; // how tall the boy is next to a grown-up
let crouch = 0.15, squash = 0, squashV = 0, pushT = 1, lastMode = 'ground', fallSpeed = 0;

function poseRider(dt, input, barHeight, barAngle, xrState) {
  // Knees soak up landings like a spring.
  if (ride.mode === 'ground' && lastMode === 'air') squashV += Math.min(5, fallSpeed * 0.7);
  if (ride.mode === 'air') fallSpeed = Math.max(0, -ride.vy);
  lastMode = ride.mode;
  squashV += (-90 * squash - 13 * squashV) * dt;
  squash += squashV * dt;
  pushT = Math.min(1, pushT + dt / 0.55);

  let want = 0.15;
  if (ride.mode === 'air') want = 0.2 + 0.4 * Math.max(0, 1 - Math.abs(ride.vy) / 4); // tuck at the top
  else if (ride.mode === 'grind') want = 0.45;
  else if (input.crouch > 0) want = 0.2 + input.crouch * 2.6;
  else if (ride.slope) want = 0.35;
  crouch += (want - crouch) * Math.min(1, dt * 9);
  const c = THREE.MathUtils.clamp(crouch + squash, 0, 1);

  const k = ride.trick?.k, t = ride.trick ? Math.sin(ride.trick.t * Math.PI) : 0;
  const kick = pushT < 1 ? Math.sin(pushT * Math.PI) : 0;
  const [fl, fr] = pose.feet;
  // One foot ahead of the other on the deck.
  fl.set(-0.025, 0.18, -0.13); fr.set(0.035, 0.18, 0.17);
  if (pushT < 1) {
    // Back foot steps down, sweeps along the ground and comes back up.
    const sweep = -0.15 + 0.7 * Math.min(1, pushT / 0.7);
    fr.lerp(aimFoot.set(0.2, 0.06, sweep), Math.min(1, kick * 1.6));
  }
  if (k === 'whip') { fl.y += 0.24 * t; fr.y += 0.28 * t; }

  if (xrState) {
    // Your real head and hands drive the body.
    const { head, l, r } = xrState;
    const low = Math.max(0, gestures.stand - head.y);
    pose.hips.set(head.x * 0.7, Math.max(0.5, head.y - 0.76 + low * 0.25), head.z + 0.27 + low * 0.3);
    pose.chest.set(head.x, head.y - 0.36, head.z + 0.17);
    pose.hands[0].copy(l || aimFoot.set(-0.23, barHeight, -0.36));
    pose.hands[1].copy(r || aimFoot.set(0.23, barHeight, -0.36));
    pose.look = 0;
    pose.height = gestures.stand + 0.12; // the body you look down at is your size
  } else {
    pose.hips.set(0, 1.03 - 0.36 * c - 0.05 * kick, 0.07 + 0.1 * c);
    const bend = 0.22 + 0.75 * c;
    // He is shorter than a grown-up, so hips, back and grips sit lower.
    pose.hips.y = 0.14 + (pose.hips.y - 0.14) * KID;
    pose.height = 1.75 * KID;
    pose.chest.set(0, pose.hips.y + 0.4 * KID * Math.cos(bend), pose.hips.z - 0.4 * KID * Math.sin(bend));
    for (let i = 0; i < 2; i++) {
      const x = i ? 0.23 : -0.23;
      const h = pose.hands[i].set(x * Math.cos(barAngle), barHeight, -0.36 - x * Math.sin(barAngle));
      if (k === 'bar') h.lerp(aimFoot.set(x * 1.3, barHeight + 0.18, -0.2), t);
      if (k === 'nohand') h.lerp(aimFoot.set(x * 3.4, pose.chest.y + 0.12, 0.05), t);
    }
    // Look over the shoulder when rolling backwards.
    const back = ride.vx * -Math.sin(ride.heading) + ride.vz * -Math.cos(ride.heading) < -0.8;
    pose.look = back ? 1.5 : -ride.steer * 0.5;
  }
  rider.pose(pose);
}
const aimFoot = new THREE.Vector3();

// ---------- loop ----------
const clock = new THREE.Clock();
const headWorld = new THREE.Vector3(), aim = new THREE.Vector3();
let barHeight = 0.95, lookYaw = 0;
const look = new THREE.Vector3(0, 1, 10);
let viewYaw = 0;
// Follow the scooter's direction, never faster than a comfortable turn.
function easeYaw(from, to, dt) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + THREE.MathUtils.clamp(d * Math.min(1, dt * 10), -3.5 * dt, 3.5 * dt);
}
let firstPerson = false, lookPitch = -0.45, lookTurn = 0;
addEventListener('pointermove', (e) => {
  if (!firstPerson || !e.buttons) return;
  lookTurn -= e.movementX * 0.005;
  lookPitch = THREE.MathUtils.clamp(lookPitch - e.movementY * 0.005, -1.45, 1);
});

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const xr = renderer.xr.isPresenting;
  let input = { steer: 0, pump: 0, brake: false, crouch: 0 };
  let barAngle = 0, xrState = null;

  if (xr) {
    if (calibrateIn > 0 && (calibrateIn -= dt) <= 0) calibrate();
    const r = readXR(dt);
    if (calibrateIn > 0) r.input = input;
    input = r.input;
    xrState = r;
    // The scooter's bar follows your hands, but stays put while one is off pushing.
    if (r.l && r.r && !input.offLeft && !input.offRight) {
      barHeight += (THREE.MathUtils.clamp((r.l.y + r.r.y) / 2, 0.75, 1.25) - barHeight) * Math.min(1, dt * 20);
      barReach += (THREE.MathUtils.clamp((r.l.z + r.r.z) / 2 + 0.36, -0.2, 0.2) - barReach) * Math.min(1, dt * 20);
    }
    barAngle = THREE.MathUtils.clamp(input.barAngle || 0, -1.2, 1.2);
    if (input.restart) { ride.reset(true); calibrate(); fade = 1; }
  } else if (playing) {
    input = readKeys(dt);
    barHeight = firstPerson ? 0.99 : 0.88;
    barReach = 0;
    barAngle = ride.steer * 0.5;
  }

  if (playing) {
    // Small steps keep the physics steady on steep ramps.
    const n = 6;
    for (let i = 0; i < n; i++) ride.update(dt / n, input);
  }
  placeScooter(dt, barHeight, barAngle);
  const eyes = !xr && firstPerson && playing;
  if (eyes) {
    const low = input.crouch + (ride.mode === 'air' ? 0.08 : 0) + Math.max(0, squash) * 0.3;
    const grip = (x) => new THREE.Vector3(x * Math.cos(barAngle), barHeight, -0.36 - x * Math.sin(barAngle));
    xrState = { head: new THREE.Vector3(0, gestures.stand - low, 0), l: grip(-0.23), r: grip(0.23) };
  }
  // In first person the body hangs from your head; otherwise it stands on the scooter.
  rider.firstPerson(xr || eyes);
  const home = xr ? rig : body;
  if (rider.group.parent !== home) home.add(rider.group);
  if (xr) { rider.group.position.copy(centre); rider.group.rotation.y = roomYaw; }
  else { rider.group.position.set(0, 0, 0); rider.group.rotation.set(0, 0, 0); }
  poseRider(dt, input, barHeight, barAngle, xrState);
  park.follow(ride.x, ride.z);
  updateAudio(ride);

  if (xr) {
    viewYaw = easeYaw(viewYaw, ride.heading, dt);
    rig.rotation.y = viewYaw - roomYaw;
    rig.position.copy(centre).applyAxisAngle(up, rig.rotation.y).negate().add(aim.set(ride.x, ride.y, ride.z));
  } else if (eyes) {
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    camera.position.set(ride.x, ride.y + xrState.head.y, ride.z);
    viewYaw = easeYaw(viewYaw, ride.heading, dt);
    camera.rotation.set(lookPitch, viewYaw + lookTurn, 0, 'YXZ');
  } else {
    // Chase camera; beside the half pipes it watches from the side instead.
    const pipe = Math.abs(ride.z - 2) < 7.5 && (ride.x < -9 ? -15 : ride.x > 11.5 && Math.abs(ride.z - 2) < 5.5 ? 16 : null);
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    if (pipe) {
      aim.set(pipe + (ride.x - pipe) * 0.3, pipe < 0 ? 5 : 4, pipe < 0 ? 11.5 : 9.5);
      lookYaw = ride.heading;
    } else {
      let d = ride.heading - lookYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      // Rolling backwards or spinning in the air does not swing the camera.
      if (ride.mode !== 'air') lookYaw += d * Math.min(1, dt * 3);
      aim.set(ride.x + Math.sin(lookYaw) * 2.7, ride.y + 1.9, ride.z + Math.cos(lookYaw) * 2.7);
      aim.y = Math.max(aim.y, sample(aim.x, aim.z).h + 0.6);
    }
    camera.position.lerp(aim, 1 - Math.exp(-(pipe ? 3 : 8) * dt));
    look.lerp(aim.set(ride.x, ride.y + 0.85, ride.z), 1 - Math.exp(-14 * dt));
    camera.lookAt(look);
  }

  camera.getWorldPosition(headWorld);
  hud.write([[`${ride.score}`, 80, '#ffffff'], [`best ${ride.best}   ${Math.round(ride.speed() * 3.6)} km/h`, 36, '#d6f0ff']]);
  popTime -= dt;
  pop.visible = popTime > 0;
  if (xr) {
    hud.scale.setScalar(1);
    hud.position.copy(toWorld(new THREE.Vector3(-0.75, gestures.stand - 0.55, -1.5)));
    pop.position.copy(toWorld(new THREE.Vector3(0, gestures.stand + 0.15, -2.4)));
  } else {
    camera.updateMatrixWorld();
    hud.scale.setScalar(0.7);
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    hud.position.set(-halfH * camera.aspect + 0.24, halfH - 0.11, -1).applyMatrix4(camera.matrixWorld);
    pop.position.set(0, 0.45, -1.8).applyMatrix4(camera.matrixWorld);
  }
  hud.lookAt(headWorld); pop.lookAt(headWorld);

  fade = Math.max(0, fade - dt * 3.5);
  fader.material.opacity = Math.min(1, fade * 1.6);
  fader.visible = xr && fade > 0;
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);

// ---------- start ----------
const overlay = document.getElementById('overlay');
function begin() {
  overlay.hidden = true;
  playing = true;
  startAudio();
  say('Push off and ride!', '#fff', 3);
}
document.getElementById('desktop').addEventListener('click', (e) => { e.target.blur(); begin(); });
addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Enter VR button
const vrButton = document.createElement('button');
vrButton.id = 'VRButton';
vrButton.textContent = 'ENTER VR';
vrButton.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:14px 34px;font:700 18px system-ui;border:0;border-radius:12px;background:#17324d;color:#fff;cursor:pointer';
vrButton.hidden = true;
document.body.appendChild(vrButton);
navigator.xr?.isSessionSupported('immersive-vr').then((ok) => (vrButton.hidden = !ok));
vrButton.addEventListener('click', async () => {
  const current = renderer.xr.getSession();
  if (current) return current.end();
  const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
  session.addEventListener('end', () => { vrButton.textContent = 'ENTER VR'; overlay.hidden = false; playing = false; camera.position.set(0, 2, 13); });
  await renderer.xr.setSession(session);
  vrButton.textContent = 'EXIT VR';
  begin();
  calibrateIn = 0.8;
  say('Stand tall, hands on the bar', '#fff', 4);
});

camera.position.set(0, 2.2, 13);
window.game = { rider, setView: (on, pitch = -0.45) => { firstPerson = on; lookPitch = pitch; }, ride, gestures, scene, camera, renderer, frame };
