// A skinned, textured human (from the three.js examples, a Mixamo character),
// bent into the same poses as the simple rider, which stays as a stand-in while it loads.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/models/gltf/Michelle.glb';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createHuman(standIn) {
  const group = new THREE.Group();
  group.add(standIn.group);
  let bones = null, model = null, firstPerson = false;
  const rest = [];

  new GLTFLoader().load(MODEL, (gltf) => {
    model = gltf.scene;
    const found = {};
    model.traverse((o) => {
      if (o.isBone) { found[o.name.replace(/^mixamorig:?/, '')] = o; rest.push([o, o.quaternion.clone(), o.position.clone()]); }
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; }
    });
    if (!found.Hips || !found.LeftHand) return;
    // Make her 1.72 m tall and face forwards (-z).
    model.updateMatrixWorld(true);
    const head = found.HeadTop_End || found.Head;
    const height = head.getWorldPosition(V()).y - found.LeftToeBase.getWorldPosition(V()).y;
    model.scale.multiplyScalar(1.72 / height);
    model.rotation.y = Math.PI;
    group.add(model);
    group.remove(standIn.group);
    bones = found;
  });

  const a = V(), b = V(), want = V(), have = V();
  const q = new THREE.Quaternion(), world = new THREE.Quaternion(), parent = new THREE.Quaternion();
  // Turn a bone in world space.
  function rotate(bone, delta) {
    bone.getWorldQuaternion(world);
    bone.parent.getWorldQuaternion(parent);
    bone.quaternion.copy(parent.invert().multiply(delta).multiply(world));
    bone.updateWorldMatrix(false, true);
  }
  // Turn a bone so that its child lies towards the target.
  function aim(bone, child, target) {
    bone.getWorldPosition(a);
    child.getWorldPosition(b);
    have.subVectors(b, a).normalize();
    want.subVectors(target, a).normalize();
    rotate(bone, q.setFromUnitVectors(have, want));
  }
  // Two-bone reach: shoulder-elbow-hand or hip-knee-ankle.
  const root = V(), mid = V(), dir = V(), perp = V(), elbow = V();
  function reach(upper, lower, end, target, pole) {
    upper.getWorldPosition(root);
    const l1 = root.distanceTo(lower.getWorldPosition(mid));
    const l2 = mid.distanceTo(end.getWorldPosition(b));
    dir.subVectors(target, root);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.001);
    dir.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    perp.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    elbow.copy(root).addScaledVector(dir, x).addScaledVector(perp, Math.sqrt(Math.max(0, l1 * l1 - x * x)));
    aim(upper, lower, elbow);
    aim(lower, end, target);
  }

  const space = new THREE.Quaternion(), t = V(), pole = V(), finger = V(), down = V(), axis = V();
  // A point or direction given in the rider's own space, turned into world space.
  const toWorld = (p) => group.localToWorld(t.copy(p));
  const turned = (x, y, z) => pole.set(x, y, z).applyQuaternion(space);

  return {
    group,
    get loaded() { return !!bones; },
    firstPerson(on) { firstPerson = on; standIn.firstPerson(on); },
    pose(p) {
      if (!bones) return standIn.pose(p);
      for (const [bone, quat, pos] of rest) { bone.quaternion.copy(quat); bone.position.copy(pos); bone.scale.setScalar(1); }
      group.updateWorldMatrix(true, true);
      group.getWorldQuaternion(space);

      // Hips, then bend the back towards the chest.
      const hips = bones.Hips;
      hips.position.copy(hips.parent.worldToLocal(toWorld(p.hips)));
      hips.updateWorldMatrix(false, true);
      const lean = finger.subVectors(p.chest, p.hips).normalize();
      for (const [bone, child] of [['Spine', 'Spine1'], ['Spine1', 'Spine2'], ['Spine2', 'Neck']]) {
        bones[bone].getWorldPosition(down);
        aim(bones[bone], bones[child], down.add(axis.copy(lean).applyQuaternion(space)));
      }
      // Keep the head up, looking where the rider looks.
      bones.Neck.getWorldPosition(down);
      aim(bones.Neck, bones.Head, down.add(turned(0, 1, -0.1)));
      rotate(bones.Head, q.setFromAxisAngle(turned(0, 1, 0), p.look || 0));

      ['Left', 'Right'].forEach((side, i) => {
        const s = i ? 1 : -1, hand = bones[`${side}Hand`];
        // The wrist sits just behind and above the grip.
        const wrist = V().copy(p.hands[i]).add(V(0, 0.025, 0.065));
        reach(bones[`${side}Arm`], bones[`${side}ForeArm`], hand, V().copy(toWorld(wrist)), turned(s, -0.6, 0.5).clone());
        hand.getWorldPosition(down);
        aim(hand, bones[`${side}HandMiddle1`], down.add(turned(0, -0.25, -1)));
        // Curl the fingers round the grip.
        for (const name of ['Index', 'Middle', 'Ring', 'Pinky']) {
          for (let n = 1; n <= 3; n++) {
            const f = bones[`${side}Hand${name}${n}`];
            if (f) rotate(f, q.setFromAxisAngle(axis.copy(turned(-1, 0, 0)), n === 1 ? 0.7 : 1.15));
          }
        }
        const ankle = V(p.feet[i].x, p.feet[i].y - 0.06 + 0.085, p.feet[i].z + 0.04);
        reach(bones[`${side}UpLeg`], bones[`${side}Leg`], bones[`${side}Foot`], V().copy(toWorld(ankle)), turned(s * 0.2, 0.1, -1).clone());
        bones[`${side}Foot`].getWorldPosition(down);
        aim(bones[`${side}Foot`], bones[`${side}ToeBase`], down.add(turned(s * 0.12, -0.55, -1)));
      });
      // In first person the head would be inside the camera.
      if (firstPerson) bones.Head.scale.setScalar(0.001);
    },
  };
}
