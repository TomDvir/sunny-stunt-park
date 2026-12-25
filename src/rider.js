// A jointed human rider. Give it hips, chest, hands and feet; elbows and knees are solved.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const std = (color, roughness = 0.75, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const skin = std(0xd99a73, 0.6), shirt = std(0xff5a1f), jeans = std(0x27466f, 0.9), shoe = std(0xf2f2ee, 0.5);
const sole = std(0x1c1c20), glove = std(0x1f232b, 0.6), helmet = std(0x14b8c4, 0.25, 0.2), hair = std(0x4a2b18, 0.9), white = std(0xffffff, 0.3);

export function createRider() {
  const group = new THREE.Group(), upper = new THREE.Group(), headGroup = new THREE.Group();
  group.add(upper);
  const mesh = (parent, geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const ball = (parent, r, mat) => mesh(parent, new THREE.SphereGeometry(r, 16, 12), mat);

  // A tapered limb with rounded ends, stretched between two points.
  function limb(parent, r0, r1, mat) {
    const tube = mesh(parent, new THREE.CylinderGeometry(r1, r0, 1, 14, 1, true), mat);
    const a = ball(parent, r0, mat), b = ball(parent, r1, mat);
    const dir = V();
    return (from, to) => {
      dir.subVectors(to, from);
      tube.scale.y = dir.length();
      tube.position.copy(from).addScaledVector(dir, 0.5);
      tube.quaternion.setFromUnitVectors(UP, dir.normalize());
      a.position.copy(from); b.position.copy(to);
    };
  }

  // Where the elbow or knee goes.
  const dir = V(), perp = V();
  function joint(out, root, end, l1, l2, pole) {
    dir.subVectors(end, root);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.001);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    perp.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    return out.copy(root).addScaledVector(dir, x).addScaledVector(perp, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
  }

  // Torso: a turned shape, flattened front to back.
  const profile = [[0.001, -0.02], [0.13, 0], [0.12, 0.14], [0.155, 0.32], [0.17, 0.42], [0.14, 0.49], [0.05, 0.53]].map((p) => new THREE.Vector2(...p));
  const torso = mesh(upper, new THREE.LatheGeometry(profile, 24), shirt);
  const pelvis = ball(group, 0.135, jeans);
  const neck = limb(headGroup, 0.05, 0.045, skin);
  upper.add(headGroup);
  const head = new THREE.Group();
  headGroup.add(head);
  ball(head, 0.105, skin).scale.set(0.92, 1.08, 0.98);
  const cap = mesh(head, new THREE.SphereGeometry(0.125, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), helmet);
  cap.position.set(0, 0.022, 0.006); cap.rotation.x = 0.18;
  const back = ball(head, 0.095, hair);
  back.position.set(0, -0.012, 0.028);
  for (const x of [-0.035, 0.035]) {
    ball(head, 0.017, white).position.set(x, 0.008, -0.092);
    ball(head, 0.009, sole).position.set(x, 0.008, -0.107);
  }
  ball(head, 0.016, skin).position.set(0, -0.022, -0.105);

  const sides = [-1, 1].map((side) => {
    const s = {
      side,
      sleeve: limb(upper, 0.062, 0.047, shirt), upperArm: limb(upper, 0.043, 0.036, skin), forearm: limb(upper, 0.038, 0.028, skin),
      thigh: limb(group, 0.083, 0.058, jeans), shin: limb(group, 0.058, 0.042, jeans),
      hand: new THREE.Group(), foot: new THREE.Group(), elbow: V(), knee: V(), mid: V(),
    };
    upper.add(s.hand); group.add(s.foot);
    ball(s.hand, 0.043, glove).scale.set(1, 0.85, 1.15);
    mesh(s.hand, new THREE.CylinderGeometry(0.032, 0.035, 0.05, 12), shirt).position.set(0, 0.012, 0.055);
    s.hand.children[1].rotation.x = Math.PI / 2;
    const top = mesh(s.foot, new THREE.CapsuleGeometry(0.055, 0.13, 6, 14), shoe);
    top.rotation.x = Math.PI / 2; top.scale.set(1, 1, 0.8); top.position.z = -0.03;
    mesh(s.foot, new THREE.BoxGeometry(0.112, 0.026, 0.25), sole).position.set(0, -0.042, -0.03);
    return s;
  });

  const spine = V(), shoulder = V(), hip = V(), pole = V();
  return {
    group,
    // First person: hide the parts that would be inside your own face.
    firstPerson(on) { headGroup.visible = !on; torso.visible = !on; },
    // p: { hips, chest, hands:[l,r], feet:[l,r], look }
    pose(p) {
      spine.subVectors(p.chest, p.hips).normalize();
      pelvis.position.copy(p.hips); pelvis.scale.set(1.05, 0.8, 0.8);
      torso.position.copy(p.hips);
      torso.quaternion.setFromUnitVectors(UP, spine);
      torso.scale.set(1.08, p.chest.distanceTo(p.hips) / 0.45, 0.68);
      shoulder.copy(p.chest).addScaledVector(spine, 0.035);
      head.position.copy(shoulder).addScaledVector(UP, 0.17);
      head.rotation.y = p.look || 0;
      neck(shoulder, pole.copy(head.position).setY(head.position.y - 0.06));
      sides.forEach((s, i) => {
        const sh = V(shoulder.x + s.side * 0.17, shoulder.y - 0.035, shoulder.z);
        joint(s.elbow, sh, p.hands[i], 0.3, 0.29, pole.set(s.side, -0.5, 0.45));
        s.mid.copy(sh).lerp(s.elbow, 0.6);
        s.sleeve(sh, s.mid); s.upperArm(sh, s.elbow); s.forearm(s.elbow, p.hands[i]);
        s.hand.position.copy(p.hands[i]);
        hip.set(p.hips.x + s.side * 0.085, p.hips.y - 0.02, p.hips.z);
        joint(s.knee, hip, p.feet[i], 0.44, 0.43, pole.set(s.side * 0.25, 0.1, -1));
        s.thigh(hip, s.knee); s.shin(s.knee, p.feet[i]);
        s.foot.position.copy(p.feet[i]);
        s.foot.rotation.y = -s.side * 0.12 - 0.15;
      });
    },
  };
}
