// Hand pose controls adapted from Humanoit src/extremities/angles.js (MIT).
// Copyright (c) 2026 Avetis Zakharyan and Humanoit contributors.
// Only our locally authored sweep geometry is skinned here. Keep the actor's
// existing wrist, cuff and prop transforms out of the finger solve.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { Bone, Vector3, Matrix4, Quaternion, MathUtils: { smoothstep, DEG2RAD } } = THREE;
const fingers = ['index', 'middle', 'ring', 'pinky'];
const mcp = [45,45,43,42], pip = [62,57,53,57], dip = [40,44,42,41];
const spread = [11,3,-5,-15], cup = [0,1,6,11], roll = [-1,0,1,6];

// Gesture values are percentages, individual joint adjustments are degrees.
// The imported hand already wraps around the prop. Subtract its full-grip
// angles so 100 still lies against the shaft. The free hand starts open.
function drive(joints, settings, holding) {
  const grip = (settings.grip ?? (holding ? 100 : 0)) / 100;
  const close = smoothstep(grip, 0.74, 1);
  const opp = Math.max((settings.opposition ?? 0) / 100, 0.90 * grip);
  const arc = 4.25 * smoothstep(grip, 0.59, 0.76) * (1 - smoothstep(grip, 0.87, 0.99));
  const rest = holding ? 1 : 0, curl = grip - rest, tight = close - rest;
  const opposition = opp - 0.9 * rest;
  const fan = (settings.fingerSpread ?? 0) / 100 + curl * 0.46 + 0.08 * tight;
  joints.thumb[0]((settings.thumbBase ?? 0) + 14 * opposition,
    (settings.thumbSpread ?? 0) + 19 * opposition + 4.2 * (grip * grip - rest) + arc,
    (settings.thumbRoll ?? 0) - 24 * opposition);
  joints.thumb[1]((settings.thumbMcp ?? 0) + 9 * curl + 13 * opposition);
  joints.thumb[2]((settings.thumbIp ?? 0) + 14 * curl + 5 * opposition);
  for (let i = 0; i < 4; i++) {
    const id = fingers[i], chain = joints[id];
    chain[0]((settings[id + 'Base'] ?? 0) + cup[i] * (settings.palmCup ?? 0) / 100);
    chain[1]((settings[id + 'Mcp'] ?? 0) + mcp[i] * curl + (i === 1 ? 5 : 4) * tight,
      (settings[id + 'Spread'] ?? 0) + spread[i] * fan,
      (settings[id + 'Roll'] ?? 0) + roll[i] * tight);
    chain[2]((settings[id + 'Pip'] ?? 0) + pip[i] * curl + 16 * tight);
    chain[3]((settings[id + 'Dip'] ?? 0) + dip[i] * curl + 16 * tight);
  }
}

const rail = { grip: 49, fingerSpread: -23, palmCup: 16, indexPip: -4, pinkyMcp: 4 };

// The rail has an authored contact surface. Bake only the difference between
// the joint pose and that surface into a corrective, before skinning. This
// keeps the original wrist target and millimetre clearance along the lip.
function seatPads(mesh, target) {
  mesh.updateMatrixWorld(true);
  mesh.skeleton.update();
  const matrices = mesh.skeleton.boneMatrices;
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const { position, normal } = target.attributes;
  const p = new Vector3(), local = new Matrix4();
  for (let i = 0; i < position.count; i++) {
    const a = skinIndex.getX(i) * 16, b = skinIndex.getY(i) * 16, w = skinWeight.getY(i);
    for (let j = 0; j < 16; j++) {
      local.elements[j] = matrices[a + j] * (1 - w) + matrices[b + j] * w;
    }
    local.invert();
    p.fromBufferAttribute(position, i).applyMatrix4(local);
    position.setXYZ(i, p.x, p.y, p.z);
    p.fromBufferAttribute(normal, i).transformDirection(local);
    normal.setXYZ(i, p.x, p.y, p.z);
  }
  mesh.geometry.morphAttributes.position = [position];
  mesh.geometry.morphAttributes.normal = [normal];
  mesh.updateMorphTargets();
}

export function articulateHand({ geo, digits }, material, bind, contact) {
  const holding = !contact;
  const mesh = new THREE.SkinnedMesh(geo.applyMatrix4(bind), material);
  const root = new Bone(), bones = [root];
  const channels = {};
  const count = geo.attributes.position.count;
  const indices = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  mesh.add(root);
  const flex = new Vector3(0, holding ? 1 : -1, 0).transformDirection(bind);
  const splay = new Vector3(-1, 0, 0).transformDirection(bind);
  const spin = new Vector3(0, 0, 1).transformDirection(bind);
  const q = new Quaternion();
  for (const [i, { controls, first, end, sides }] of digits.entries()) {
    const thumb = i === 4;
    const id = thumb ? 'thumb' : fingers[holding ? i : 3 - i];
    const pivots = thumb ? [1, 3, controls.length - 2] : [0, 1, 3, 5];
    const start = bones.length;
    const origin = new Vector3();
    let parent = root;
    channels[id] = pivots.map((pivot, k) => {
      const bone = new Bone();
      bone.name = id + (!thumb && !k ? '_metacarpal' : '_0' + (thumb ? k + 1 : k)) + (holding ? '_r' : '_l');
      const at = controls[pivot].clone().multiplyScalar(0.001).applyMatrix4(bind);
      bone.position.subVectors(at, origin);
      origin.copy(at);
      parent.add(bone);
      bones.push(bone);
      parent = bone;
      return (bend, spread = 0, twist = 0) => {
        bone.quaternion.setFromAxisAngle(flex, bend * DEG2RAD);
        if (spread) bone.quaternion.premultiply(q.setFromAxisAngle(splay, spread * DEG2RAD));
        if (twist) bone.quaternion.multiply(q.setFromAxisAngle(spin, twist * DEG2RAD));
      };
    });
    // Two adjacent influences around each crease. Stop short of the next
    // hinge, so pads and nail plates move with the distal phalanx.
    for (let j = first; j < end; j++) {
      const u = Math.floor((j - first) / sides) / 8;
      let k = 0;
      while (k + 1 < pivots.length && u >= pivots[k + 1] - 0.5) k++;
      const t = smoothstep(u, pivots[k] - 0.5, pivots[k] + 0.5);
      indices[4*j] = k ? start + k - 1 : 0;
      indices[4*j + 1] = start + k;
      weights[4*j] = 1 - t;
      weights[4*j + 1] = t;
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  const pose = controls => drive(channels, controls, holding);
  if (contact) {
    pose(rail);
    seatPads(mesh, contact.applyMatrix4(bind));
    pose({});
  }
  return { mesh, pose };
}

// Compute poses directly from film time. A seek lands on the same fingers
// as a normal playback, without a second simulation clock.
export function gestureAt(t, weight) {
  const offer = smoothstep(t, 21.55, 22.8) * (1 - smoothstep(t, 23.1, 24.1));
  const lift = smoothstep(t, 53.15, 54.15) * (1 - smoothstep(t, 55.7, 57));
  const curl = weight * smoothstep(t, 23.96, 24.39);
  const idle = 1 - weight;
  return {
    curl,
    pose: {
      grip: 11 * idle * (1 - lift) + rail.grip * curl,
      fingerSpread: 13 * offer + 32 * lift + rail.fingerSpread * curl,
      palmCup: 10 * idle + rail.palmCup * curl,
      indexPip: -5 * offer + rail.indexPip * curl, pinkyMcp: 8 * offer + rail.pinkyMcp * curl,
      middlePip: 4 * offer, ringPip: 9 * offer, pinkyPip: 12 * offer,
      thumbSpread: 9 * offer + 12 * lift, thumbIp: 5 * offer,
    },
  };
}

export function propPoseAt(t, candle = false) {
  const tighten = candle
    ? smoothstep(t, 21.30, 22.7) * (1 - smoothstep(t, 29.9, 31.4))
    : smoothstep(t, 52.2, 53.45) * (1 - smoothstep(t, 55.7, 57.1));
  const release = 1 - tighten;
  return {
    grip: 100 - (candle ? 2.6 : 1.9) * release,
    indexPip: -(candle ? 3 : 1.5) * release, pinkyDip: -3 * release,
    thumbSpread: 2 * release, thumbIp: -3 * release,
  };
}
