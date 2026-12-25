// The stunt scooter: deck with grip tape, forks, clamps, spoked wheels and T-bar.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const metal = (color, roughness = 0.25, m = 0.9) => new THREE.MeshStandardMaterial({ color, roughness, metalness: m });

function gripTape() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#17181a'; g.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 9000; i++) {
    const l = Math.random() * 90;
    g.fillStyle = `rgb(${l},${l},${l})`;
    g.fillRect(Math.random() * 128, Math.random() * 512, 1.5, 1.5);
  }
  g.translate(64, 256); g.rotate(-Math.PI / 2);
  g.font = '900 54px Impact, system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#b6ff2e'; g.fillText('SUNNY PRO', 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function createScooter() {
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xd90f3d, roughness: 0.3, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.15 });
  const chrome = metal(0xdfe4ea, 0.18), alu = metal(0x9aa2ab, 0.4), black = metal(0x141517, 0.55, 0.3);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.95 });
  const urethane = new THREE.MeshPhysicalMaterial({ color: 0xb6ff2e, roughness: 0.4, clearcoat: 0.6 });
  const tape = new THREE.MeshStandardMaterial({ map: gripTape(), roughness: 1 });

  const add = (parent, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cyl = (r, len, n = 20) => new THREE.CylinderGeometry(r, r, len, n);
  const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);
  const X = Math.PI / 2;

  function wheel(parent, y, z) {
    const w = new THREE.Group();
    w.position.set(0, y, z); w.rotation.y = X;
    parent.add(w);
    add(w, new THREE.TorusGeometry(0.052, 0.014, 16, 40), urethane).scale.z = 1.15;
    add(w, new THREE.TorusGeometry(0.038, 0.006, 8, 32), alu);
    add(w, cyl(0.014, 0.034, 16), chrome, 0, 0, 0, X);
    for (let i = 0; i < 6; i++) add(w, box(0.009, 0.05, 0.012, 0.003), alu, Math.sin(i * Math.PI / 3) * 0.022, Math.cos(i * Math.PI / 3) * 0.022, 0, 0, 0, -i * Math.PI / 3);
    add(w, cyl(0.006, 0.075, 10), black, 0, 0, 0, X); // axle
  }

  const scooter = new THREE.Group(); // at the wheels' contact point, tilts with the ground
  const flip = new THREE.Group();    // flips rotate around the middle of the scooter
  const body = new THREE.Group();
  flip.position.y = 0.7; body.position.y = -0.7;
  scooter.add(flip); flip.add(body);
  const front = new THREE.Group();   // turns on the steering axis
  front.position.set(0, 0, -0.36);
  const deck = new THREE.Group();    // whips around the steering axis
  deck.position.set(0, 0, -0.36);
  body.add(front, deck);

  // Deck
  add(deck, box(0.135, 0.038, 0.52, 0.012), paint, 0, 0.09, 0.37);
  add(deck, new THREE.PlaneGeometry(0.118, 0.47), tape, 0, 0.1096, 0.37, -X);
  add(deck, box(0.05, 0.05, 0.14, 0.015), paint, 0, 0.14, 0.075, -0.75); // neck up to the head tube
  add(deck, cyl(0.031, 0.11), paint, 0, 0.19, 0.012);
  for (const x of [-0.028, 0.028]) add(deck, box(0.012, 0.05, 0.17, 0.005), paint, x, 0.085, 0.7);
  wheel(deck, 0.066, 0.73);
  add(deck, box(0.07, 0.008, 0.14, 0.003), black, 0, 0.152, 0.7, 0.18);  // rear brake
  add(deck, box(0.06, 0.04, 0.008, 0.003), black, 0, 0.128, 0.632, -0.5);
  for (const x of [-0.072, 0.072]) add(deck, cyl(0.013, 0.05, 12), alu, x, 0.085, 0.12, 0, 0, X); // pegs

  // Fork and front wheel
  wheel(front, 0.066, 0);
  for (const x of [-0.028, 0.028]) add(front, box(0.013, 0.12, 0.026, 0.005), black, x, 0.12, 0);
  add(front, box(0.07, 0.035, 0.04, 0.01), black, 0, 0.185, 0);
  add(front, cyl(0.035, 0.018), chrome, 0, 0.255, 0.01);

  // Stem and handlebar
  const stem = add(front, cyl(0.018, 1), chrome);
  const bar = new THREE.Group();
  front.add(bar);
  add(bar, cyl(0.016, 0.56), black, 0, 0, 0, 0, 0, X);
  add(bar, cyl(0.026, 0.075), alu, 0, -0.07, 0);
  for (const y of [-0.095, -0.045]) add(bar, new THREE.TorusGeometry(0.027, 0.004, 8, 24), black, 0, y, 0, X);
  for (const s of [-1, 1]) {
    add(bar, cyl(0.014, 0.17, 12), black, s * 0.065, -0.06, 0, 0, 0, s * 0.95); // braces
    add(bar, cyl(0.022, 0.125), rubber, s * 0.23, 0, 0, 0, 0, X);
    for (let i = 0; i < 6; i++) add(bar, new THREE.TorusGeometry(0.022, 0.0025, 6, 20), rubber, s * (0.18 + i * 0.019), 0, 0, 0, X);
    add(bar, cyl(0.025, 0.012), urethane, s * 0.298, 0, 0, 0, 0, X);
  }

  // Put the grips at this height, this far ahead (negative) or back of normal.
  function setBar(height, reach) {
    const low = 0.2, len = Math.hypot(height - low, reach);
    stem.scale.y = len;
    stem.position.set(0, (low + height) / 2, reach / 2);
    stem.rotation.x = Math.atan2(reach, height - low);
    bar.position.set(0, height, reach);
  }
  setBar(0.99, 0);
  return { scooter, flip, body, front, deck, setBar };
}
