// A skinned, textured boy (Microsoft Rocketbox, MIT licence), bent into the same poses
// as the simple rider, which stays as a stand-in while he loads.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const FOLDER = new URL('../assets/boy/', import.meta.url).href;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createHuman(standIn) {
  const group = new THREE.Group();
  group.add(standIn.group);
  let bones = null, model = null, firstPerson = false, unit = 1;
  const rest = [];

  const textures = new THREE.TextureLoader();
  const map = (name, color) => {
    const t = textures.load(`${FOLDER}${name}.jpg`);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const skinOf = (part) => new THREE.MeshStandardMaterial({ map: map(`${part}_color`, true), normalMap: map(`${part}_normal`), roughness: 0.75 });
  const materials = { body: skinOf('body'), head: skinOf('head') };

  // The model file points at its original large textures; give it a blank instead.
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((u) => (/\.tga$/i.test(u) ? 'data:,' : u));
  manager.addHandler(/\.tga$/i, new THREE.TextureLoader(manager));

  // Rocketbox bone names, under the names the posing code uses.
  const names = { Pelvis: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head' };
  for (const [s, side] of [['L', 'Left'], ['R', 'Right']]) {
    Object.assign(names, {
      [`${s}UpperArm`]: `${side}Arm`, [`${s}Forearm`]: `${side}ForeArm`, [`${s}Hand`]: `${side}Hand`,
      [`${s}Thigh`]: `${side}UpLeg`, [`${s}Calf`]: `${side}Leg`, [`${s}Foot`]: `${side}Foot`, [`${s}Toe0`]: `${side}ToeBase`,
    });
    ['Index', 'Middle', 'Ring', 'Pinky'].forEach((finger, i) => {
      ['', '1', '2'].forEach((joint, n) => (names[`${s}Finger${i + 1}${joint}`] = `${side}Hand${finger}${n + 1}`));
    });
  }

  new FBXLoader(manager).load(`${FOLDER}boy.fbx`, (object) => {
    model = object;
    const found = {};
    model.traverse((o) => {
      const key = names[o.name.replace(/^Bip\d+[ _]?/, '').replace(/[ _]/g, '')];
      if (key && !found[key]) found[key] = o;
      if (o.isBone) rest.push([o, o.quaternion.clone(), o.position.clone()]);
      if (o.isMesh) {
        o.castShadow = true; o.frustumCulled = false;
        const swap = (m) => (/head/i.test(m.name) ? materials.head : materials.body);
        o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
      }
    });
    if (!found.Hips || !found.LeftHand || !found.Head) return console.error('Boy model: bones not found');
    // Work out how big he is, and face him forwards (-z).
    model.updateMatrixWorld(true);
    const height = (found.Head.getWorldPosition(V()).y - found.LeftToeBase.getWorldPosition(V()).y) / 0.87;
    unit = model.scale.x / height;
    model.scale.setScalar(unit * 1.5);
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
      model.scale.setScalar(unit * p.height); // a boy on screen, your own size in the headset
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
