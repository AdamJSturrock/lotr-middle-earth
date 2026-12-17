// Replacement close-up hands for the ivory costume. The original closed
// fist has collapsed triangles at the grip. The costume provides one wrist per hand.
// Work in the costume's bind frame in mm, then move into each wrist frame
// once, so the fingers and prop keep exactly the same relative transform.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { articulateHand, gestureAt, propPoseAt } from './musterFingers.mjs';

const { Vector3, MathUtils: { smoothstep, lerp } } = THREE;
const SKIN = new THREE.Color(0xad9b92);
// Humanoit's hand-color.js capillary response (MIT, Avetis Zakharyan
// and Humanoit contributors). Apply in linear space before scene lighting.
const blood = [0.012, -0.351, -0.334];
const LINEN = new THREE.Color(0xb3b0a9);

// Each section describes centre, half width and half depth. The palm tapers
// into the knuckle row. The four fingers curl around the 15 mm shaft at
// (-195, 185) in XZ. The thumb crosses from the opposite side.
function grip(sweep) {
  sweep([[-219,1448,81,30,21],[-219,1446,112,33,20],[-222,1443,137,39,21],
    [-225,1443,156,40,20],[-230,1443,171,39,17],[-232,1443,183,35,13],[-231,1444,190,26,4]], [0,1,0]);
  const rows = [
    [1467,10.2, 1, 5], [1449,10.7,-2,3], [1432,9.8,0, 1], [1416,8.8,4,-2],
  ];
  for (const [y,r,taper,rise] of rows) {
    sweep([[-227,y,151,r*1.18],[-233+taper,y-1,181+rise/2,r*1.08],
      [-223+taper,y+rise*0.42,199+rise*0.45,r*0.90],[-212,y+rise*0.78,208+rise*0.22,r*1.02],
      [-195,y+rise,208,r*0.94,r*0.80],[-181,y+rise-1,205,r*0.94],
      [-174,y+rise-3,195+taper,r*0.83],[-173,y+rise-5,181+taper*2,r*0.76]],
    [0,1,0], 'digit');
  }
  sweep([[-213,1462,117,18],[-200,1469,131,18],[-187,1474,145,14],
    [-171,1473,157,12.5],[-161,1468,178,11.6],[-160,1462,195,10],
    [-169,1452,207,9.3]], [0,1,0], 'thumb');
  sweep([[-217,1450,2,15,14],[-217,1450,43,43,36],[-216,1450,97,42,33],[-216,1449,114,41,31],
    [-217,1449,117,42,32],[-217,1449,120,40,30],[-218,1449,119,30,18]], [0,1,0], 'cuff');
}

// Rest the two middle pads on the stone. Let the shorter fingers curl
// away from the edge and keep the thumb clear of the rail.
function openHand(sweep, closed) {
  sweep([[175,1065,218,34,21],[172,1062,247,33,20],[167,1059,274,37,21],
    [167,1052,299,43,19],[171,1044,317,44,16],[174,1040,330,39,12],
    [176,1039,337,32,3]], [0,1,0]);
  for (const [y,r,length,curve] of [[1011,8.2,46,2],[1032,9.5,60,1],[1053,10,68,0],[1073,9.6,63,1]]) {
    const end = 324 + length;
    // Same rings in both poses. Roll first at the knuckle, then at
    // the second joint as the pads wrap around the outer bevel.
    if (closed) {
      sweep([[169,y+7,303,r*1.24],[176,y,324,r*1.1],
        [171,y-4,324+length*0.30,r*0.92],[161-curve,y-7,324+length*0.47,r],
        [181-length*0.68,y-8,324+length*0.51,r*0.84],[175-length*0.68,y-9,324+length*0.50,r*0.86],
        [169-length*0.68,y-11,324+length*0.45,r*0.78]], [0,1,0], 'digit');
      continue;
    }
    sweep([[169,y+7,303,r*1.24],[176,y,324,r*1.1],
      [182,y-4,324+length*0.32,r*0.92],[182,y-7,324+length*0.54,r],
      [181-curve,y-8,end-13,r*0.84],[176-curve,y-9,end-7,r*0.86],
      [168-curve,y-11,end,r*0.78]], [0,1,0], 'digit');
  }
  // The thumb rests on top of the stone while the fingers close.
  const lift = closed ? 19 : 0;
  sweep([[161,1072,262,17],[155 + lift*0.18,1082,276,16],[148 + lift*0.48,1095,292,13],
    [142 + lift*0.83,1109,307,11.6],[139 + lift,1115,319,10],[138 + lift,1121,329,8.8]], [0,1,0], 'digit');
  // Taper the concealed end inside the wrist so the hand's rigid cuff
  // stays within the swinging outer sleeve as the elbow bends.
  sweep([[182,1064,184,12,11],[179,1065,208,26,22],[173,1062,240,42,31],[171,1060,256,40,30],
    [171,1060,259,41,31],[171,1060,262,39,29],[170,1060,261,31,17]], [0,1,0], 'cuff');
}

function handGeometry(right, closed = false, cuffTint = LINEN) {
  const positions = [], colors = [], indices = [], pads = [], digits = [];
  function sweep(sections, axis, kind) {
    const digit = kind === 'digit' || kind === 'thumb', cuff = kind === 'cuff';
    const sides = digit ? 18 : 32;
    const guide = new Vector3(...axis);
    const controls = sections.map(([x,y,z]) => new Vector3(x,y,z));
    const curve = new THREE.CatmullRomCurve3(controls);
    const last = controls.length - 1;
    const tip = controls[last];
    const forward = tip.clone().sub(controls[last-1]).normalize();
    const endRadius = sections[last][3];
    let previous = -1;
    const steps = last * 8;
    for (let row = 0; row <= steps + (digit ? 5 : 0); row++) {
      const t = Math.min(row / steps, 1);
      const u = t * last, i = Math.min(Math.floor(u), last-1);
      const a = sections[i], b = sections[i+1];
      const radius = lerp(a[3], b[3], u-i);
      const depth = lerp(a[4] ?? a[3], b[4] ?? b[3], u-i);
      const cap = Math.max(0, row - steps) * 0.30;
      const at = curve.getPoint(t).addScaledVector(forward, endRadius * Math.sin(cap));
      const tangent = cuff ? new Vector3(0,0,1) : curve.getTangent(t);
      const normal = tangent.clone().cross(guide).normalize();
      if (!right || kind === 'thumb') normal.negate();
      const across = normal.clone().cross(tangent).normalize();
      const first = positions.length / 3;
      for (let j = 0; j < sides; j++) {
        const angle = j / sides * Math.PI * 2;
        const c = Math.cos(angle), s = Math.sin(angle);
        // Slightly flattened pads, creases at the two joints and a lighter
        // nail on the back of the last segment.
        const line = u + c*0.105 + 0.042*Math.sin(angle*3 + i);
        const joint = Math.min(Math.abs(line-1.22), Math.abs(line-3.14), Math.abs(line-5.1));
        const crease = digit ? Math.exp(-joint*joint*16) * (0.68+0.32*Math.cos(47*line)) : 0;
        const plate = kind === 'thumb' ? -c*0.60 + s*0.8 : s;
        const nail = digit ? smoothstep(plate, 0.62, 0.83) * smoothstep(u, last-0.98, last-0.70)
          * (1 - smoothstep(cap, 0.40, 0.86)) : 0;
        const fluting = cuff ? 0.6 * Math.sin(11*angle + t) : 0;
        const tendon = !digit && !cuff ? Math.max(0,s) * Math.sin(c*13 + u*0.25) : 0;
        const h = Math.cos(cap) * (1 - 0.063*crease + 0.036*tendon);
        const flatten = digit ? 1 + 0.22*c*c*s*s : 1;
        const point = at.clone().addScaledVector(across, c * (radius*h*flatten + fluting))
          .addScaledVector(normal, s * (depth*h*flatten + fluting + 0.45*nail));
        let contact = 1;
        if (right && !cuff) {
          const dx = point.x + 195, dz = point.z - 185;
          const distance = Math.hypot(dx,dz);
          const scale = 15.0 / Math.max(0.01,distance);
          if (scale > 1) {
            point.x = -195 + dx * scale;
            point.z = 185 + dz * scale;
          }
          contact = 0.57 + 0.43*smoothstep(distance,15,23);
        }
        if (!right && digit && row >= steps - 5 && j % 3 === 0) pads.push(positions.length/3);
        positions.push(point.x/1000,point.y/1000,point.z/1000);
        const occlusion = digit ? 1 - 0.32 * crease - 0.33 * c*c - 0.08 * (1 - s) : 1 + 0.098*tendon;
        const shade = contact * occlusion * (cuff ? 0.9 + fluting*0.11 : 1);
        // Warm the folds and fingertips. Blanch the convex knuckle,
        // soften pressure against the shaft and retain the pale free edge.
        const fold = digit ? Math.exp(-joint*joint*5) : 0;
        const warmth = digit ? 0.55*fold + 0.18*smoothstep(u,last-1,last) - 0.32*(1-contact) : 0;
        const crest = 1 + 0.21*fold*Math.max(0,plate) + 0.11*nail;
        const edge = nail * smoothstep(cap,0.20,0.60);
        const color = cuff ? cuffTint : SKIN;
        colors.push(color.r*shade*crest*Math.exp(blood[0]*warmth) + 0.06*nail + 0.10*edge,
          color.g*shade*crest*Math.exp(blood[1]*warmth) + 0.055*nail + 0.09*edge,
          color.b*shade*crest*Math.exp(blood[2]*warmth) + 0.052*nail + 0.08*edge);
        const k = (j+1)%sides;
        if (previous >= 0) indices.push(previous+j, previous+k, first+j, first+j, previous+k, first+k);
      }
      previous = first;
    }
    const start = previous - sides * (steps + (digit ? 5 : 0));
    if (digit) digits.push({ first: start, end: previous + sides, controls, sides });
    for (let i = 1; i < sides - 1; i++) {
      indices.push(previous, previous+i, previous+i+1);
      indices.push(start, start+i+1, start+i);
    }
  }
  if (right) grip(sweep);
  else openHand(sweep, closed);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, pads, digits };
}

// The clip's hand pivot is inside the sleeve. Solve the arm to the
// visible linen cuff, then rotate the hand about that seam. Both target
// and bend plane are in stage space so camera tracking cannot unpin it.
function bindRailReach(hand, bind, free, staff) {
  const fore = hand.parent, arm = fore?.parent;
  if (!arm?.parent || !fore?.isBone || !arm.isBone) return null;
  const { Quaternion } = THREE;
  const seam = new Vector3(0.172, 1.062, 0.247).applyMatrix4(bind);
  const palm = new Vector3(0.175, 1.052, 0.304).applyMatrix4(bind).sub(seam);
  const lower = seam.clone().applyQuaternion(hand.quaternion).add(hand.position);
  const upper = fore.position.clone();
  const handBind = new Quaternion().setFromRotationMatrix(bind).invert();
  const roll = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  const across = new Vector3(1, 0, 0);
  const shoulder = new Vector3(), elbow = new Vector3(), wrist = new Vector3();
  const aim = new Vector3(), pole = new Vector3(), from = new Vector3(), to = new Vector3();
  const rotation = new Quaternion(), inverse = new Quaternion(), delta = new Quaternion();

  function swing(bone, offset, target, weight) {
    bone.parent.getWorldQuaternion(inverse).invert();
    from.copy(offset).normalize().applyQuaternion(bone.quaternion);
    to.copy(target).normalize().applyQuaternion(inverse);
    delta.setFromUnitVectors(from, to).multiply(bone.quaternion);
    bone.quaternion.slerp(delta, weight);
  }

  return function placeHand(t, floor, lip) {
    const weight = smoothstep(t, 21.55, 22.14) * (1 - smoothstep(t, 30.75, 31.45));
    const { pose, curl } = gestureAt(t, weight);
    free.pose(pose);
    free.mesh.morphTargetInfluences[0] = curl;
    staff.pose(propPoseAt(t));
    if (!weight) return;
    const rise = smoothstep(t, 22.12, 22.86);
    const land = smoothstep(t, 23.06, 24.48);
    const turn = smoothstep(t, 23.24, 24.30);
    const pitch = lerp(-0.95 - rise * 0.32, 0.31, turn);
    rotation.setFromAxisAngle(across, pitch).multiply(roll).multiply(handBind);
    const scale = hand.getWorldScale(from).x;
    // Palm at 64.5% across the two-shot. Let the wrist lead the
    // descent, with the finger pads following over the bevel.
    wrist.set(lerp(0.652, 0.674, land),
      floor + lerp(1.208 + rise * 0.059, 1.0515, land),
      lip + lerp(-0.040 + 0.042 * rise, 0.006, land));
    wrist.addScaledVector(from.copy(palm).applyQuaternion(rotation), -scale);

    arm.getWorldPosition(shoulder);
    aim.subVectors(wrist, shoulder);
    const a = upper.length() * scale, b = lower.length() * scale;
    const d = THREE.MathUtils.clamp(aim.length(), Math.abs(a - b) + 0.001, a + b - 0.001);
    aim.normalize();
    const along = (d * d + a * a - b * b) / (2 * d);
    const out = Math.sqrt(Math.max(0, a * a - along * along));
    pole.set(0.42, -1, -0.27);
    pole.addScaledVector(aim, -pole.dot(aim)).normalize();
    elbow.copy(aim).multiplyScalar(along).addScaledVector(pole, out);
    swing(arm, upper, elbow, weight);
    swing(fore, lower, aim.multiplyScalar(d).sub(elbow), weight);
    fore.getWorldQuaternion(inverse).invert();
    hand.quaternion.slerp(inverse.multiply(rotation), weight);
    hand.position.lerp(from.copy(lower).sub(to.copy(seam).applyQuaternion(hand.quaternion)), weight);
  };
}

// A cut across the baked hands also opens the loose sleeve. Close its rim
// against a fully hand-weighted vertex inside each replacement cuff. Reuse
// the original indices so both sides of the seam get the same drape offsets.
function closeCuffs(position, triangles, cuffs, hidden) {
  const weld = new Map(), ids = new Uint32Array(position.count);
  const edges = new Map(), stride = position.count + 1;
  for (let i = 0; i < position.count; i++) {
    if (hidden[i]) continue;
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const cuff = cuffs[x < 0 ? 0 : 1];
    if (cuff.anchor < 0 || Math.hypot(x - cuff.x, y - cuff.y, z - cuff.z) > 0.09) continue;
    // A texture seam has two indices at the same position. Match only the
    // positions, then keep each triangle's own texture coordinates.
    const key = [x, y, z].join(',');
    if (!weld.has(key)) weld.set(key, i + 1);
    ids[i] = weld.get(key);
  }
  function edge(a, b) {
    if (!ids[a] || !ids[b]) return;
    if (!edges.delete(ids[b] * stride + ids[a])) edges.set(ids[a] * stride + ids[b], [a, b]);
  }
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
    edge(a, b);
    edge(b, c);
    edge(c, a);
  }
  for (const [a, b] of edges.values()) {
    const cuff = cuffs[position.getX(a) < 0 ? 0 : 1];
    triangles.push(b, a, cuff.anchor);
  }
}

// Call after binding the drape. Retain its seam constraints and only change
// the draw index on the actor's private clone, never the shared GLB.
export function bindCostumeHands(costume) {
  const { skeleton, geometry } = costume;
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const joints = ['RightHand', 'LeftHand'].map(name => skeleton.bones.findIndex(b => b.name === name));
  if (joints.includes(-1) || !geometry.index) return null;
  const original = geometry.index;
  const cuffs = [
    { x: -0.217, y: 1.449, z: 0.108, anchor: -1, distance: 0.02 },
    { x:  0.171, y: 1.060, z: 0.246, anchor: -1, distance: 0.02 },
  ];
  const hidden = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i,k);
      if (weight < 0.25) continue;
      const cuff = cuffs[joints.indexOf(skinIndex.getComponent(i,k))];
      if (!cuff || position.getZ(i) <= cuff.z) continue;
      hidden[i] = 1;
      const d = Math.hypot(position.getX(i) - cuff.x, position.getY(i) - cuff.y, position.getZ(i) - cuff.z);
      if (weight > 0.999 && d < cuff.distance) {
        cuff.distance = d;
        cuff.anchor = i;
      }
    }
  }
  const triangles = [];
  for (let i = 0; i < original.count; i += 3) {
    const a = original.getX(i), b = original.getX(i+1), c = original.getX(i+2);
    if (!hidden[a] && !hidden[b] && !hidden[c]) triangles.push(a,b,c);
  }
  if (triangles.length === original.count) return null;
  closeCuffs(position, triangles, cuffs, hidden);
  geometry.setIndex(triangles);
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.61 });
  const { positionGeometry, mx_noise_float, vec3 } = THREE.TSL;
  const grain = mx_noise_float(positionGeometry.mul(730));
  const age = mx_noise_float(positionGeometry.mul(156));
  const relief = mx_noise_float(positionGeometry.mul(vec3(115, 790, 380)));
  material.colorNode = vec3(age.mul(0.19).add(grain.mul(0.14)).add(relief.mul(0.16)).add(1));
  material.roughnessNode = grain.mul(0.12).add(0.63);
  const fingertips = [];
  const hands = joints.map((joint, side) => {
    const shape = handGeometry(side === 0);
    const bind = skeleton.boneInverses[joint].clone().multiply(costume.bindMatrix);
    const contact = side === 1 ? handGeometry(false, true).geo : null;
    const rig = articulateHand(shape, material, bind, contact);
    const hand = rig.mesh;
    for (const i of shape.pads) fingertips.push(new Vector3().fromBufferAttribute(hand.geometry.attributes.position, i));
    hand.name = side === 0 ? 'StaffGrip' : 'RailHand';
    hand.castShadow = hand.receiveShadow = true;
    skeleton.bones[joint].add(hand);
    return rig;
  });
  return {
    fingertips,
    poseRight: hands[0].pose,
    poseLeft: hands[1].pose,
    placeHand: bindRailReach(skeleton.bones[joints[1]],
      skeleton.boneInverses[joints[1]].clone().multiply(costume.bindMatrix), hands[1], hands[0]),
    dispose() {
      geometry.setIndex(original);
      for (const { mesh: hand } of hands) {
        hand.removeFromParent();
        hand.skeleton.dispose();
        hand.geometry.dispose();
      }
      material.dispose();
    },
  };
}

// The candle holder slants across the listener's palm. Its scanned grip
// is fused to the dark coat atlas. Fit a smaller version of the closed hand
// to that axis, in the same bind space as the holder and the wrist.
export function bindCandleGrip(costume) {
  const skeleton = costume?.skeleton;
  const joint = skeleton?.bones.findIndex(b => b.name === 'RightHand') ?? -1;
  const source = costume?.geometry;
  if (joint < 0 || !source?.index) return null;
  const { position, skinWeight, skinIndex } = source.attributes;
  const hidden = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    if (position.getZ(i) <= 0.235 || position.getX(i) >= -0.08) continue;
    for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) === joint && skinWeight.getComponent(i, k) > 0.25) hidden[i] = 1;
    }
  }
  const indices = [];
  for (let i = 0; i < source.index.count; i += 3) {
    const a = source.index.getX(i), b = source.index.getX(i+1), c = source.index.getX(i+2);
    if (!hidden[a] && !hidden[b] && !hidden[c]) indices.push(a, b, c);
  }
  if (indices.length === source.index.count) return null;
  // Avoid modifying the cached costume or a second instance of the actor.
  const coat = source.clone();
  coat.setIndex(indices);
  costume.geometry = coat;
  const shape = handGeometry(true, false, new THREE.Color(0x594f41));
  const axis = new Vector3(0.17, 1, -0.285).normalize();
  const fit = new THREE.Matrix4().compose(new Vector3(-0.156, 1.260, 0.287),
    new THREE.Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis),
    new Vector3(0.80, 0.94, 0.86));
  fit.multiply(new THREE.Matrix4().makeTranslation(0.195, -1.443, -0.185));
  const bind = skeleton.boneInverses[joint].clone().multiply(costume.bindMatrix).multiply(fit);
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.61, color: 0xedeaf1 });
  const { mesh: hand, pose } = articulateHand(shape, material, bind, null);
  hand.name = 'CandleGrip';
  hand.castShadow = hand.receiveShadow = true;
  skeleton.bones[joint].add(hand);
  function release() {
    hand.removeFromParent();
    hand.skeleton.dispose();
    hand.geometry.dispose();
    material.dispose();
    costume.geometry = source;
    coat.dispose();
  }
  release.pose = t => pose(propPoseAt(t, true));
  return release;
}
