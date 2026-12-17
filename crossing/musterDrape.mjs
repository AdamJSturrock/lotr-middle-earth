// The costume is one skinned draw. Weld only for the tension solve, so UV
// splits share a correction while the original triangles and atlas stay intact.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { TRAIN_COLS, TRAIN_ROWS } from './musterTrain.mjs';
import { bakeSleeveMotion, fitSleeveMotion } from './musterSleeveMotion.mjs';

// The drape meets the pinned body along straight lines in bind space: the
// centre front and back, the shoulder seam and the lower skirt. A correction
// that stops dead on such a line reads as a streak or a shard, so fade every
// correction out across a band before it reaches the pinned side.
function shoulderFade(y) {
  return 1 - THREE.MathUtils.smoothstep(y, 1.38, 1.55);
}
function reachOf(p) {
  const { smoothstep } = THREE.MathUtils;
  return smoothstep(Math.abs(p.x), 0.073, 0.15) * smoothstep(p.y, 0.48, 0.62) * shoulderFade(p.y);
}

// Spread the pull of the arm across the panels even on the walk, where
// the overhead stretch solver sleeps. Filter weights along the fabric, so
// nearby layers of a pleat and the fingers behind a cuff remain separate.
function relaxSleeves(points, ids, skinIndex, skinWeight, boneCount) {
  const movable = [];
  for (const v of points) {
    const side = THREE.MathUtils.smoothstep(Math.abs(v.p.x), 0.105, 0.185);
    const upper = THREE.MathUtils.smoothstep(v.p.y, 0.67, 1.05);
    if (!v.free || !side || !upper) continue;
    // Pinned neighbours above the shoulder seam keep their own weights, so
    // full diffusion right below it left a weight step that tore into shards.
    v.blend = side * upper * 0.68 * shoulderFade(v.p.y);
    v.weights = new Float32Array(boneCount);
    for (let j = 0; j < 4; j++) {
      v.weights[skinIndex.getComponent(v.i, j)] += skinWeight.getComponent(v.i, j);
    }
    movable.push(v);
  }
  for (const v of movable) {
    v.mean = new Float32Array(boneCount);
    v.near = [];
    let sum = 0;
    for (const n of v.links) {
      if (!n.weights) continue;
      const influence = 1 / Math.max(0.008, v.p.distanceTo(n.p));
      sum += influence;
      v.near.push({ n, influence });
    }
    for (const link of v.near) link.influence /= sum;
  }
  // A single ring of neighbours leaves a hard hinge between the forearm
  // and the skirt. Diffuse over the welded surface at bind time, keeping
  // the hand and neck seams pinned. Read all weights before swapping.
  for (let pass = 0; pass < 9; pass++) {
    for (const v of movable) {
      if (!v.near.length) continue;
      v.mean.fill(0);
      for (const { n, influence } of v.near) {
        for (let j = 0; j < boneCount; j++) v.mean[j] += influence * n.weights[j];
      }
      for (let j = 0; j < boneCount; j++) {
        v.mean[j] = THREE.MathUtils.lerp(v.weights[j], v.mean[j], v.blend);
      }
    }
    for (const v of movable) {
      if (v.near.length) [v.mean, v.weights] = [v.weights, v.mean];
    }
  }
  const joints = Array.from({ length: boneCount }, (_, i) => i);
  for (const v of movable) {
    const mean = v.weights;
    joints.sort((a, b) => mean[b] - mean[a] || a - b);
    v.joints = joints.slice(0, 4);
    const total = v.joints.reduce((sum, j) => sum + mean[j], 0);
    if (!total) continue;
    v.filtered = v.joints.map(j => mean[j] / total);
    while (v.joints.length < 4) {
      v.joints.push(0);
      v.filtered.push(0);
    }
  }
  for (let i = 0; i < ids.length; i++) {
    const v = points[ids[i]];
    if (!v.filtered) continue;
    skinIndex.setXYZW(i, ...v.joints);
    skinWeight.setXYZW(i, ...v.filtered);
  }
  for (const v of movable) v.weights = v.near = v.mean = v.joints = v.filtered = null;
}

// Skinning transports the original normals even when a cuff unfolds. Build
// new normals from the stretched panels, welded across their UV seams. The
// normal map still contributes yarn and smaller creases. The view only
// chooses the visible side of each panel, never the direction of its folds.
function sleeveNormals(mesh, active, faces, points, ids) {
  const { attribute, mix, normalize, transformNormalToView } = THREE.TSL;
  const normals = new THREE.BufferAttribute(new Float32Array(ids.length * 4), 4);
  normals.setUsage(THREE.DynamicDrawUsage);
  mesh.geometry.setAttribute('sleeveNormal', normals);
  const guide = attribute('sleeveNormal', 'vec4');
  const material = mesh.material;
  const mapped = material.normalNode ?? THREE.TSL.normalView;
  // Use the shared panel normal through the fold even if one compressed
  // triangle reverses winding. A per-fragment sign switch introduces hard
  // lines when one of the fine creases faces away from the camera.
  const solved = transformNormalToView(guide.xyz);
  // A small turned-over triangle in a pleat can reverse a double-sided
  // normal against the rest of the panel. Keep the hanging sides facing
  // outwards below the elbows, including the section pinned to the skirt.
  const { abs, vec3, float, positionGeometry: bind, smoothstep, dot } = THREE.TSL;
  const across = smoothstep(.078, .16, abs(bind.x));
  const panel = across.mul(smoothstep(.20, .43, bind.y))
    .mul(smoothstep(1.04, 1.36, bind.y).oneMinus())
    .mul(smoothstep(.06, .18, bind.z).oneMinus());
  const outside = normalize(transformNormalToView(vec3(bind.x.mul(3.5), .06, bind.z.mul(6).sub(.48))));
  const pleat = normalize(mix(mapped, solved, guide.w));
  const fold = smoothstep(-.34, .46, dot(pleat, outside)).oneMinus();
  material.normalNode = normalize(mix(pleat, outside, panel.mul(float(.14).add(fold.mul(.82)))));
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  for (const v of active) v.normal = new THREE.Vector3();
  for (let i = 0; i < ids.length; i++) normals.setZ(i, 1);
  return (left, right) => {
    for (const v of active) v.normal.set(0, 0, 0);
    for (let i = 0; i < faces.length; i += 3) {
      const a = faces[i], b = faces[i + 1], c = faces[i + 2];
      const area = ab.subVectors(b.at, a.at).cross(ac.subVectors(c.at, a.at));
      a.normal.add(area);
      b.normal.add(area);
      c.normal.add(area);
    }
    // Average before normalizing to give the larger panels more influence
    // than compressed or inverted slivers inside the elbow.
    for (const v of active) {
      if (!v.blend) continue;
      ab.copy(v.normal).multiplyScalar(2);
      for (const n of v.links) ab.add(n.normal);
      v.smooth.copy(ab).normalize();
    }
    for (let i = 0; i < ids.length; i++) {
      const v = points[ids[i]];
      if (!v.blend) continue;
      const n = v.smooth;
      const gain = v.blend * 1.23 * (v.p.x > 0 ? left : right);
      if (gain && n.lengthSq()) normals.setXYZW(i, n.x, n.y, n.z, gain);
      else normals.setXYZW(i, 0, 0, 1, 0);
    }
    normals.needsUpdate = true;
  };
}

// The arm volumes taper from shoulder to wrist. Work in the same local
// space as applyBoneTransform even when the character turns or scales.
// The shoulder end is a joint inside the torso, not a limb: its spherical cap
// pushed the shoulder and upper-back panels radially out from one point.
// `shoulder` fades contact in along the first part of the bone instead.
function armCapsule(start, end, radius, tip, shoulder = 0) {
  const axis = new THREE.Vector3(), radial = new THREE.Vector3();
  let invLengthSq = 0, along = 0;
  function gap(p) {
    radial.subVectors(p, start);
    along = radial.dot(axis) * invLengthSq;
    const t = THREE.MathUtils.clamp(along, 0, 1);
    radial.addScaledVector(axis, -t);
    return radial.length() - THREE.MathUtils.lerp(radius, tip, t);
  }
  return {
    fit() {
      axis.subVectors(end, start);
      invLengthSq = 1 / Math.max(axis.lengthSq(), 1e-8);
    },
    gap,
    project(p, at, lift, gain) {
      const depth = -gap(p);
      // Soften the correction right at the axis, where adjacent normals
      // can point in opposite directions on a compressed inner fold.
      if (depth <= 0) return;
      const reach = shoulder ? THREE.MathUtils.smoothstep(along, 0, shoulder) : 1;
      const push = gain * depth * reach / Math.max(radial.length(), 0.012);
      p.addScaledVector(radial, push * lift);
      at.addScaledVector(radial, push);
    },
  };
}

function sleeveContact(mesh, points, side, sign) {
  const joints = ['Arm', 'ForeArm', 'Hand'].map(name =>
    mesh.skeleton.bones.find(b => b.name === side + name));
  if (joints.some(j => !j)) return null;
  const centres = joints.map(() => new THREE.Vector3());
  // Metres on this rig, allowing a few mm of clearance for the lining.
  const upper = armCapsule(centres[0], centres[1], 0.074, 0.057, 0.22);
  const lower = armCapsule(centres[1], centres[2], 0.057, 0.035);
  const candidates = points.filter(v => v.free && sign * v.p.x > 0 && v.p.y > 0.8);
  const contacts = [], probe = new THREE.Vector3();
  return {
    fit(lift) {
      contacts.length = 0;
      if (!lift) return;
      for (let i = 0; i < joints.length; i++) {
        centres[i].setFromMatrixPosition(joints[i].matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
      }
      upper.fit();
      lower.fit();
      for (const v of candidates) {
        const gap = Math.min(upper.gap(v.skin), lower.gap(v.skin));
        if (gap > 0.16) continue;
        // The arm supports the lining. Keep the full gravitational drop
        // on the loose panels that hang clear of the elbow.
        const support = 1 - THREE.MathUtils.smoothstep(gap, 0, 0.105);
        v.at.y += 0.074 * v.arm * lift * support;
        contacts.push(v);
      }
    },
    project(lift) {
      if (!lift) return;
      const gain = THREE.MathUtils.smoothstep(lift, 0, 0.32) / Math.max(lift, 0.05);
      // Project the same blended position that reaches the shader. Map
      // only the correction back into the full-strength solver pose.
      for (const v of contacts) {
        probe.lerpVectors(v.skin, v.at, lift);
        upper.project(probe, v.at, lift, gain);
        lower.project(probe, v.at, lift, gain);
      }
    },
  };
}

// Follow the actual wrist opening on the costume. The hand joints on this
// rig sit several centimetres away from the hand-to-cloth seam. Measure
// along the fabric so a fold next to the wrist is not mistaken for a cuff.
function sleeveVolume(seam, side) {
  if (!seam.length) return;
  const distance = new Map(seam.map(v => [v, 0]));
  const queue = seam.slice();
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i];
    for (const n of v.links) {
      if (!n.free || n.p.x * side < 0.08) continue;
      const d = distance.get(v) + v.p.distanceTo(n.p);
      if (d >= (distance.get(n) ?? 0.46)) continue;
      distance.set(n, d);
      queue.push(n);
    }
  }
  const rings = Array.from({ length: 12 }, () => ({ sum: new THREE.Vector3(), weight: 0 }));
  const cloth = [];
  for (const [vertex, d] of distance) {
    // Correspondence from the actual cuff back to the armhole. Follow
    // fabric distance, even as the wrist passes close to the shoulder.
    vertex.cuff = 1 - d / 0.46;
    const u = d / 0.046;
    const a = Math.floor(u);
    const blend = u - a;
    rings[a].weight += 1 - blend;
    rings[a + 1].weight += blend;
    cloth.push({ vertex, d, a, blend });
  }
  const centre = new THREE.Vector3(), axis = new THREE.Vector3(), radial = new THREE.Vector3();
  return lift => {
    if (lift <= 0) return;
    for (const ring of rings) ring.sum.set(0, 0, 0);
    for (const { vertex, a, blend } of cloth) {
      rings[a].sum.addScaledVector(vertex.at, 1 - blend);
      rings[a + 1].sum.addScaledVector(vertex.at, blend);
    }
    for (const ring of rings) if (ring.weight) ring.sum.divideScalar(ring.weight);
    for (const { vertex, d, a, blend } of cloth) {
      if (vertex.hand) continue;
      centre.lerpVectors(rings[a].sum, rings[a + 1].sum, blend);
      axis.subVectors(rings[a + 1].sum, rings[a].sum).normalize();
      radial.subVectors(vertex.at, centre);
      radial.addScaledVector(axis, -radial.dot(axis));
      // Expand the pinched cross-section, keeping loose hanging folds and
      // the cuff seam intact. No second mesh can emerge through the sleeve.
      const { smoothstep } = THREE.MathUtils;
      const width = radial.length();
      const open = smoothstep(d, 0, 0.085) * (1 - smoothstep(d, 0.24, 0.45));
      const extra = Math.max(0, 0.082 - width) * open * lift;
      vertex.at.addScaledVector(radial, extra / Math.max(0.032, width));
    }
  };
}

// The scanned sleeves are fused to the skirt. When the hands go overhead
// that topology cannot open up under the arms. Cut a separate bell around
// each posed arm, gathering the original cloth inside it as the cuff rises.
function bellSleeve(mesh, points, seam, side, sign, fabric) {
  const bones = ['Arm', 'ForeArm', 'Hand'].map(name =>
    mesh.skeleton.bones.find(b => b.name === side + name));
  if (!seam.length || bones.some(b => !b)) return null;
  const { smoothstep, lerp } = THREE.MathUtils;
  const rows = 64, sides = 64;
  const count = (rows + 1) * sides;
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  pos.setUsage(THREE.DynamicDrawUsage);
  const tex = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
  const indices = [];
  // Precompute the cross section and ease at each stitch. Only the posed
  // arm, gravity and the opening of the cuff vary during playback.
  const width = new Float32Array(count), depth = new Float32Array(count);
  const hem = new Float32Array(count), edgeWeight = new Float32Array(count);
  const gathers = new Float32Array(count);
  const hanging = new Float32Array(count * 3);
  const pleats = new Float32Array(count);
  const facing = Float32Array.from({ length: sides }, (_, j) => Math.sin(j * Math.PI * 2 / sides));
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    const join = smoothstep(u, 0, 0.21);
    const cap = smoothstep(u, 0, 0.16) * (1 - smoothstep(u, 0.19, 0.46));
    const band = smoothstep(u, 0.93, 0.98) * (1 - smoothstep(u, 0.98, 1));
    const bend = Math.sin(Math.PI * u);
    const elbow = Math.exp(-35 * (u - 0.49) ** 2);
    // Let the low point sit back from the opening. The arm carries the
    // cloth near the shoulder and the turned hem lifts the free corner.
    const cut = 0.034 * join + 0.25 * u ** 1.5 + 0.023 * u * bend + 0.034 * cap;
    const loose = (sign < 0 ? 0.408 : 0.245) * (u + 0.24 * bend)
      - 0.041 * Math.sin(2 * Math.PI * u);
    for (let j = 0; j < sides; j++) {
      const a = j * 2 * Math.PI / sides;
      const c = Math.cos(a), s = Math.sin(a);
      const edge = 0.5 + 0.5 * c;
      // Short diagonal gathers form on the inside of the elbow. Farther
      // down the panel, fan deeper pleats out from the wrist. Put their
      // relief on the broad faces so it cannot scallop the arm silhouette.
      const crease = Math.sin(55 * u - 3 * c + 1.1 * s + sign + 1.45 * Math.sin(12 * u + a));
      const phase = (16 + 2 * sign) * u + 3 * edge + 1.5 * Math.sin(8 * u + a) + sign;
      const pleat = Math.sin(phase) + 0.40 * Math.sin(1.8 * phase + 2 * s);
      const tuck = (0.003 + 0.005 * elbow) * crease * (1 - edge);
      const r = 0.043 + join * (0.042 - 0.024 * u + tuck) + 0.003 * band;
      const drape = edge * (0.58 + 0.42 * edge);
      const k = i * sides + j;
      width[k] = c * r;
      // Ease the rear face over the rounded shoulder without swelling the chest.
      const back = 0.028 * cap * Math.max(0, -s);
      const wrinkle = Math.sin(87 * u + 2 * Math.sin(a + 5 * u) + 5 * c + 0.9 * crease);
      // Compression at the inner elbow buckles the fabric. Carry each
      // ridge across the broad face on a bias, tapering towards the cuff.
      const roll = (centre, spread) => Math.exp(-(((u - centre) / spread) ** 2));
      const pinch = sign > 0
        ? 0.019 * roll(0.21 - 0.105 * c, 0.038) * (1 - edge)
          - 0.012 * roll(0.27 - 0.080 * c, 0.043)
          + 0.015 * roll(0.38 + 0.041 * s - 0.043 * c, 0.027) * (1 - c * c)
          + 0.016 * roll(0.47 + 0.10 * c, 0.046) * (1 - edge)
        : 0.014 * roll(0.25 - 0.086 * c, 0.041) - 0.010 * roll(0.32 + 0.046 * s, 0.033)
          + 0.015 * roll(0.39 + 0.073 * c, 0.051) * (1 - edge);
      gathers[k] = join * (pinch + 0.004 * wrinkle * elbow);
      depth[k] = s * (r + back + join * (0.011 * pleat + 0.006 * elbow * crease
        + 0.005 * wrinkle * (1 - edge)) + gathers[k]);
      hem[k] = drape * (cut + 0.004 * join * pleat);
      edgeWeight[k] = edge;
      // The same panel when the arm is down. Round over the shoulder,
      // let the cloth run past the elbow, then cut back up towards the
      // palm. A turned edge on the bias leaves the back corner longest.
      const full = Math.sqrt(1 - Math.max(0, 1 - u / 0.16) ** 2);
      const pleating = 4 * a + sign + 1.5 * u + 0.55 * Math.sin(3 * a - 5 * u);
      const fluting = Math.sin(pleating) + 0.42 * Math.sin(7 * a + 4 * u);
      pleats[k] = fluting;
      const fullness = full * (0.086 + 0.031 * u + 0.003 * band + 0.021 * fluting * smoothstep(u, 0.13, 0.47));
      // Seat the first rings under the yoke and slope the outer edge
      // down from the collar. Both sides of a ring share the same apex.
      const yoke = 1 - smoothstep(u, 0, 0.23);
      hanging[3*k] = c * fullness + (sign > 0 ? 0.038 : -0.144) * u * u - 0.026 * yoke;
      // The free sleeve overlaps the skirt at the hip. Give the front
      // corner enough length to stay over that seam as the elbow swings.
      const front = sign > 0 ? smoothstep(s, 0, 1) : 0;
      hanging[3*k+1] = 0.018 - yoke * (0.021 + 0.012 * c * full)
        - u * ((sign > 0 ? 0.97 : 0.55) - 0.18 * s
        + 0.145 * front - 0.068 * c + 0.021 * fluting);
      hanging[3*k+2] = s * (fullness + full * (0.037 + 0.027 * u))
        - (sign > 0 ? 0.116 - 0.176 * front : -0.056) * u * u
        + (sign < 0 ? 0.081 * smoothstep(u, 0.54, 0.96) * Math.max(0, -s) : 0);
      // Measure the weave down each face of the bell. Using sin(a) here
      // mirrored the weave halfway down the panel, stretching it into lines.
      tex.setXY(k, 2.35 * u + 0.24 * edge, 3.6 * (0.16 * edge + drape * (cut + loose)));
      if (i === rows) continue;
      const next = i * sides + (j + 1) % sides;
      if (sign > 0) indices.push(k, k + sides, next, next, k + sides, next + sides);
      else indices.push(k, next, k + sides, next, next + sides, k + sides);
    }
  }
  geo.setIndex(indices);
  geo.setAttribute('position', pos);
  geo.setAttribute('uv', tex);
  const { texture, uv, vec3, dot, mix, float } = THREE.TSL;
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.86, envMapIntensity: 0.50, side: THREE.DoubleSide,
  });
  if (fabric.robeAlb) {
    const grain = dot(texture(fabric.robeAlb, uv()).rgb, vec3(0.2126, 0.7152, 0.0722));
    mat.colorNode = vec3(0.50, 0.485, 0.46).mul(mix(float(0.84), float(1.14),
      THREE.TSL.smoothstep(0.17, 0.51, grain)));
  }
  if (fabric.robeNrm) {
    mat.normalMap = fabric.robeNrm;
    mat.normalScale.setScalar(0.32);
  }
  const shell = new THREE.Mesh(geo, mat);
  shell.name = side + 'OuterSleeve';
  shell.visible = false;
  shell.frustumCulled = false;
  shell.castShadow = shell.receiveShadow = true;
  mesh.add(shell);

  const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3();
  const start = new THREE.Vector3(), mid = new THREE.Vector3();
  const centre = new THREE.Vector3(), dir = new THREE.Vector3(), offset = new THREE.Vector3();
  const path = Array.from({ length: rows + 1 }, () => new THREE.Vector3());
  const panels = points.filter(v => sign * v.p.x > 0 && v.free);
  const palm = new THREE.Vector3();
  // Both pivots in the rig sit off the visible cuff. Follow the actual
  // fitted linen in the hand's local frame, including its turn at the rail.
  const cuff = (sign < 0 ? new THREE.Vector3(-0.217, 1.449, 0.108)
    : new THREE.Vector3(0.172, 1.062, 0.247))
    .applyMatrix4(mesh.bindMatrix)
    .applyMatrix4(mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bones[2])]);
  function atRest(weight) {
    wrist.copy(cuff).applyMatrix4(bones[2].matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
    const palmUp = smoothstep(wrist.y - shoulder.y, -.46, -.32);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows;
      const arm = smoothstep(u, 0, 0.45);
      const x = lerp(shoulder.x, elbow.x * (sign < 0 ? .85 : .82), arm);
      const z = lerp(shoulder.z, elbow.z * .61, arm);
      const cap = 1 - smoothstep(u, 0, 0.24);
      const tuck = smoothstep(u, .7, 1);
      const ease = Math.sqrt(1 - Math.max(0, 1 - u / 0.16) ** 2);
      for (let j = 0; j < sides; j++) {
        const k = i * sides + j, c = edgeWeight[k] * 2 - 1, s = facing[j];
        const fold = pleats[k] * ease;
        const y = shoulder.y + .018 - cap * (.043 + .014 * c * ease)
          - u * (.77 - .045 * c - .067 * s + .022 * fold);
        const below = wrist.y - y;
        const fore = smoothstep(below, sign > 0 ? -.24 : -.019, sign > 0 ? -.028 : .082)
          * smoothstep(s, -.4, 1);
        const radius = ease * (.059 + .019 * u + .008 * fold) + gathers[k] * .5;
        // Only the forearm reaches over the rail. Carry the lower folds
        // back inside the balcony even when the palm turns upright.
        const reach = sign < 0
          ? wrist.z + .067 * smoothstep(below, .022, .175) - .10 * smoothstep(below, .23, .42)
          : wrist.z + .002 - .021 * palmUp
            - .15 * smoothstep(below, -.035 + .075 * palmUp, .075 + .086 * palmUp);
        const px = lerp(x, wrist.x * .95, fore) + sign * (c * radius - .043 * cap - .03 * tuck);
        const pz = lerp(z + s * (radius + ease * (.038 - .056 * cap)), reach, fore)
          + fore * (.010 * fold + .45 * gathers[k]);
        pos.setXYZ(k, lerp(pos.getX(k), px, weight), lerp(pos.getY(k), y, weight), lerp(pos.getZ(k), pz, weight));
      }
    }
  }
  const fitMotion = fitSleeveMotion(rows, sides);
  let sampleMotion;
  function finish(age, fall, walk) {
    fitMotion(pos.array, sampleMotion?.(age + 53.84), fall, walk);
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return {
    bake(walk, stride, lift) {
      sampleMotion = bakeSleeveMotion(walk, stride, lift, sign);
    },
    update(lift, walk, age, train) {
      const open = smoothstep(lift, 0.06, 0.32);
      const fall = smoothstep(lift, 0.40, 1);
      const rest = train ? (1 - open) * (1 - walk) : 0;
      shell.visible = open > 0 || train != null;
      if (!shell.visible && !walk) return;
      shoulder.setFromMatrixPosition(bones[0].matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
      elbow.setFromMatrixPosition(bones[1].matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
      if (walk) {
        // The mesh is narrow beside the elbow. Keep an unbroken drop down
        // from the shoulder instead of letting the inside fold cut across it.
        for (const v of panels) {
          const p = v.at;
          const drop = shoulder.y - p.y;
          const free = smoothstep(drop, 0, 0.15) * (1 - smoothstep(drop, 0.42, 0.69));
          const outer = smoothstep(sign * v.p.x, 0.15, 0.25);
          const depth = 1 - smoothstep(Math.abs(p.z - elbow.z), 0.035, 0.17);
          const width = lerp(sign * shoulder.x + 0.05, sign * elbow.x + 0.036, smoothstep(drop, 0, 0.30));
          // Ease the closed undersleeve in under the outer panel. Keep
          // the pinned wrist and neck clear of this correction.
          const inset = train ? 0.043 : 0;
          p.x = lerp(p.x, sign * (width - inset), walk * free * outer * depth * 0.84);
          if (sign > 0 && train) {
            const hip = smoothstep(drop, 0.45, 0.65) * (1 - smoothstep(drop, 0.89, 1.0));
            p.x -= Math.max(0, p.x - 0.21) * hip * outer * walk * 0.87;
          }
        }
        if (!open && train) {
          // The shoulder follows the fitted bone. At the hip take the
          // lateral lag and drag of the adjacent simulated train column.
          const col = sign > 0 ? TRAIN_COLS - 1 : 0;
          const lag = train[Math.floor(TRAIN_ROWS * 0.6) * TRAIN_COLS + col];
          for (let i = 0; i <= rows; i++) {
            const u = i / rows;
            const weight = smoothstep(u, 0, 0.43);
            const x = lerp(shoulder.x * 0.99, elbow.x * 0.89, weight);
            const z = lerp(shoulder.z, elbow.z * 0.55, weight) - 0.042 * weight;
            for (let k = i * sides; k < (i + 1) * sides; k++) {
              pos.setXYZ(k,
                x + sign * hanging[3*k] + u * lag.x,
                shoulder.y + hanging[3*k+1] + u * lag.y,
                z + hanging[3*k+2] + u * lag.z);
            }
          }
        }
      }
      if (!shell.visible) return;
      if (!open) {
        if (rest) atRest(rest);
        finish(age, fall, walk);
        return;
      }
      wrist.set(0, 0, 0);
      for (const v of seam) wrist.add(v.skin);
      wrist.divideScalar(seam.length);
      // Take in the material above the cuff and wrap it around the inner
      // sleeve. The seam on the scanned garment sits below the hand pivot.
      palm.setFromMatrixPosition(bones[2].matrixWorld).applyMatrix4(mesh.bindMatrixInverse);
      wrist.lerp(palm, lerp(sign < 0 ? 0.64 : 0, 0.84, fall));
      // Follow both segments, rounding the corner across the elbow.
      start.copy(shoulder);
      start.x *= 0.53;
      start.y -= 0.035 + 0.048 * fall;
      start.z -= 0.018;
      mid.copy(elbow);
      mid.x -= sign * 0.042 * fall;
      mid.y -= 0.044 * fall;
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        path[i].lerpVectors(start, mid, t / 0.55)
          .lerp(offset.lerpVectors(mid, wrist, (t - 0.55) / 0.45), smoothstep(t, 0.31, 0.79));
        // Seat the first ring inside the back panel. Return to the arm
        // line before the elbow so the forearm and cuff stay in place.
        const root = 1 - smoothstep(t, 0.06, 0.45);
        path[i].y -= 0.054 * root;
        path[i].z -= 0.032 * root;
      }
      // The loose undercloth used to stretch straight from wrist to hip.
      // Pull it in at the ribs and tuck it inside the raised sleeve.
      for (const v of panels) {
        const p = v.at;
        const ease = open * smoothstep(p.y, 0.56, 0.98);
        const sideLimit = 0.196 + 0.031 * smoothstep(p.y, 1.28, 1.53);
        const t = v.cuff ?? 0;
        const follow = open * Math.max(smoothstep(t, 0, 0.16), smoothstep(v.sleeve, 0.42, 0.88));
        p.x -= sign * Math.max(0, sign * p.x - sideLimit) * ease * (1 - follow);
        // Turn the outer corner of the back into the sleeve cap. The
        // inner back, neckline and pinned edge of the scan stay put.
        const turn = open * smoothstep(sign * v.p.x, 0.14, 0.235)
          * smoothstep(v.p.y, 1.29, 1.47) * (1 - smoothstep(v.p.y, 1.51, 1.55))
          * (1 - smoothstep(v.p.z, -0.035, 0.065));
        if (turn) p.lerp(path[rows / 8], 0.58 * turn);
        if (follow) {
          const f = t * rows;
          const k = Math.min(rows - 1, Math.floor(f));
          centre.lerpVectors(path[k], path[k + 1], f - k);
          const dist = p.distanceTo(centre);
          if (dist > 0.033) p.lerp(centre, follow * (1 - 0.033 / dist));
        }
      }

      // Keep the sleeve round when the forearm turns towards the camera.
      // Blend in the shoulder-to-wrist chord near a bent elbow so the cross
      // section never doubles back. Only the loose edge trails the lift.
      offset.subVectors(wrist, start).normalize();
      // The loose edge continues upwards after the cuff stops, then
      // returns under gravity. Delay the response furthest from the seam.
      // Evaluate from cut time so a seek has exactly the same inertia.
      const hemSpan = Math.max(sign * wrist.x + 0.082, sign * elbow.x + 0.093);
      for (let i = 0; i <= rows; i++) {
        const u = i / rows;
        const t = Math.max(0, age - 0.14 * u);
        const settle = Math.exp(-3.8 * t) * Math.sin(8.6 * t - 1.25);
        // Turn the dropped corner back up around the outside of the
        // elbow and gather to a full ring at the wrist.
        const corner = sign > 0 ? 0.51 : 0.63;
        const along = Math.min(1, u / corner);
        const gather = smoothstep(u, corner - 0.12, 1);
        const span = lerp(sign * start.x, hemSpan - (sign > 0 ? 0.060 : 0),
          along * (1.22 - 0.22 * along));
        const low = shoulder.y - 0.173 - (sign > 0 ? -0.063 : 0.052) * along
          + 0.021 * Math.sin(along * 5.3) + 0.092 * along * settle;
        centre.copy(path[i]);
        dir.subVectors(path[Math.min(i + 1, rows)], path[Math.max(i - 1, 0)]).normalize().lerp(offset, 0.32);
        const plane = Math.max(0.01, Math.hypot(dir.x, dir.y));
        const up = dir.y / plane, out = sign * dir.x / plane;
        for (let j = 0; j < sides; j++) {
          const k = i * sides + j;
          const across = width[k] * open;
          // Interpolate between the fitted top seam and a free lower
          // edge. A drop along each bone's normal would fold the panel
          // back onto itself the moment the hand turned inwards.
          const edge = edgeWeight[k];
          const free = fall * edge * (1 - gather);
          const hang = open * hem[k];
          const sag = free * (centre.y - low);
          const wrap = 1 + 0.23 * fall * smoothstep(u, 0.42, 0.85);
          const tuck = sag * (1 - edge);
          const gatherPull = gathers[k] * open * (0.68 + 0.27 * settle);
          pos.setXYZ(k,
            lerp(centre.x + sign * across * up * wrap, sign * span, free) - sign * (tuck * 0.34 + gatherPull * 0.4),
            lerp(centre.y - across * out - (1 - fall) * hang, low, free) + gatherPull,
            centre.z + depth[k] * open * wrap - 0.14 * hang * (1 - gather) - (0.16 + 0.061 * settle) * sag);
        }
      }
      if (rest) atRest(rest);
      finish(age, fall, walk);
    },
    dispose() {
      mesh.remove(shell);
      geo.dispose();
      mat.dispose();
    },
  };
}

// A few loose triangles in the scan are attached by just one edge to an
// already closed side panel. Their tips can flick through it as the cloth
// bends. Count welded edges so UV seams don't look like cuts in the fabric.
function trimLooseTips(geometry, ids, count) {
  const index = geometry.index.array;
  const uses = new Map();
  const key = (a, b) => Math.min(a, b) * count + Math.max(a, b);
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const edge = key(ids[index[i + j]], ids[index[i + (j + 1) % 3]]);
      uses.set(edge, (uses.get(edge) ?? 0) + 1);
    }
  }
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = ids[index[i]], b = ids[index[i + 1]], c = ids[index[i + 2]];
    const ab = uses.get(key(a, b)), bc = uses.get(key(b, c)), ca = uses.get(key(c, a));
    if ((ab === 3 && bc === 1 && ca === 1) || (bc === 3 && ca === 1 && ab === 1)
      || (ca === 3 && ab === 1 && bc === 1)) continue;
    kept.push(index[i], index[i + 1], index[i + 2]);
  }
  if (kept.length !== index.length) geometry.setIndex(kept);
}

export function bindRobe(mesh, fabric) {
  const source = mesh.geometry;
  const geometry = mesh.geometry = source.clone();
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const ids = new Uint32Array(position.count);
  const weld = new Map(), points = [];
  const bones = mesh.skeleton.bones;
  for (let i = 0; i < position.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(position, i);
    const key = p.toArray().join(',');
    if (!weld.has(key)) {
      let hand = false;
      for (let j = 0; j < 4; j++) {
        const weight = skinWeight.getComponent(i, j);
        const name = bones[skinIndex.getComponent(i, j)].name;
        if (name.endsWith('Hand') && weight > 0) hand = true;
      }
      weld.set(key, points.length);
      points.push({ i, p, hand, boot: false, links: new Set(),
        skin: new THREE.Vector3(), at: new THREE.Vector3() });
    }
    ids[i] = weld.get(key);
  }
  trimLooseTips(geometry, ids, points.length);
  const indices = geometry.index;
  for (let i = 0; i < indices.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = points[ids[indices.getX(i + j)]];
      const b = points[ids[indices.getX(i + (j + 1) % 3)]];
      a.links.add(b);
      b.links.add(a);
    }
  }
  // The two boots are disconnected islands, and only their soles are
  // below 4 cm. The hem itself has almost identical foot weights.
  const queue = points.filter(v => v.p.y < 0.04);
  while (queue.length) {
    const v = queue.pop();
    if (v.boot) continue;
    v.boot = true;
    for (const n of v.links) if (!n.boot) queue.push(n);
  }

  const offsets = new THREE.BufferAttribute(new Float32Array(position.count * 4), 4);
  offsets.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('robeOffset', offsets);
  for (let i = 0; i < ids.length; i++) {
    const v = points[ids[i]];
    offsets.setW(i, v.boot || v.hand ? 0 : 1);
  }

  // Fit only the broad sleeves and their transition into the side panels.
  // Pin the hand seams, neckline, centre front/back and lower skirt.
  for (const v of points) {
    v.free = !v.hand && v.p.y > 0.48 && v.p.y < 1.55 && Math.abs(v.p.x) > 0.073;
  }
  relaxSleeves(points, ids, skinIndex, skinWeight, bones.length);
  // Read the arm share from the diffused weights, so the hang has no step
  // where the authored weights change bone. Panels that barely follow the
  // arm may only drift a little from their skinned place: tension from a
  // raised sleeve used to drag the whole back up into a tent.
  for (const v of points) {
    if (!v.free) continue;
    let arm = 0;
    for (let j = 0; j < 4; j++) {
      if (bones[skinIndex.getComponent(v.i, j)].name.endsWith('Arm')) arm += skinWeight.getComponent(v.i, j);
    }
    v.reach = reachOf(v.p);
    v.sleeve = arm;
    v.arm = arm * v.reach;
    v.slack = 0.025 + 0.14 * THREE.MathUtils.smoothstep(arm, 0.05, 0.6);
  }
  const seam = points.filter(v => v.hand && [...v.links].some(n => n.free));
  const leftCuff = seam.filter(v => v.p.x > 0), rightCuff = seam.filter(v => v.p.x < 0);
  const leftVolume = sleeveVolume(leftCuff, 1);
  const rightVolume = sleeveVolume(rightCuff, -1);
  const edges = [], activePoints = new Set(), sleeves = [], faces = [];
  for (const a of points) {
    for (const b of a.links) {
      if (a.i >= b.i || !(a.free || b.free)) continue;
      activePoints.add(a);
      activePoints.add(b);
      // Keep the first endpoint free and resolve references once here.
      // Compression stays free down to half length, enough for any fold.
      // Below that a triangle collapses or turns inside out into a spike.
      const rest = a.p.distanceTo(b.p);
      edges.push({ a: a.free ? a.at : b.at, b: a.free ? b.at : a.at,
        shared: a.free && b.free, limit: rest * 1.13, short: rest * 0.5 });
    }
    // Ramp the fold smoothing in rather than switching it on at a line.
    const { smoothstep } = THREE.MathUtils;
    const relax = a.free
      ? smoothstep(Math.abs(a.p.x), 0.085, 0.15) * smoothstep(a.p.y, 0.72, 0.84) * a.reach : 0;
    a.links = relax || a.blend ? [...a.links] : null;
    if (relax) sleeves.push({ v: a, neighbors: a.links, mean: new THREE.Vector3(), relax });
    if (a.blend) a.smooth = new THREE.Vector3();
  }
  // Give the pinned rim complete face rings, so the shading normals next to
  // the boundary are not biased towards the moving side.
  for (let i = 0; i < indices.count; i += 3) {
    const a = points[ids[indices.getX(i)]], b = points[ids[indices.getX(i+1)]], c = points[ids[indices.getX(i+2)]];
    if (activePoints.has(a) && activePoints.has(b) && activePoints.has(c)) faces.push(a, b, c);
  }
  const delta = new THREE.Vector3();
  const active = [...activePoints];
  const drifting = active.filter(v => v.free);
  const leftArm = sleeveContact(mesh, active, 'Left', 1);
  const rightArm = sleeveContact(mesh, active, 'Right', -1);
  const leftBell = fabric && bellSleeve(mesh, active, leftCuff, 'Left', 1, fabric);
  const rightBell = fabric && bellSleeve(mesh, active, rightCuff, 'Right', -1, fabric);
  const shade = sleeveNormals(mesh, active, faces, points, ids);
  const offset = THREE.TSL.attribute('robeOffset', 'vec4');
  function relaxFolds(passes, left, right) {
    for (let pass = 0; pass < passes; pass++) {
      for (const { neighbors, mean } of sleeves) {
        mean.set(0, 0, 0);
        for (const n of neighbors) mean.add(n.at);
        mean.multiplyScalar(1 / neighbors.length);
      }
      for (const { v, mean, relax } of sleeves) v.at.lerp(mean, relax * (v.p.x > 0 ? left : right));
    }
  }
  // Motion constraint: keep each point within its slack of the skinned pose.
  function tether() {
    for (const v of drifting) {
      delta.subVectors(v.at, v.skin);
      const d2 = delta.lengthSq();
      if (d2 > v.slack * v.slack) v.at.copy(v.skin).addScaledVector(delta, v.slack / Math.sqrt(d2));
    }
  }
  let lifted = false;
  return {
    offset,
    bakeSleeves(walk, stride, lift) {
      leftBell?.bake(walk, stride, lift);
      rightBell?.bake(walk, stride, lift);
    },
    update(root, left, right, walk = 0, age = 2, train) {
      if (train || walk || left || right) root.updateMatrixWorld(true);
      if (left === 0 && right === 0 && !walk && !lifted) {
        // The hands still move at the rail while the tension solve sleeps.
        leftBell?.update(left, walk, age, train);
        rightBell?.update(right, walk, age, train);
        return;
      }
      // Bring in the tension solve as soon as the elbows leave the sides.
      // A linear mix kept the sleeve folded through itself at half lift.
      const leftPose = left, rightPose = right;
      const leftRaise = THREE.MathUtils.smoothstep(left, 0, 0.37);
      const rightRaise = THREE.MathUtils.smoothstep(right, 0, 0.37);
      const steps = walk ? 5 : 14;
      left = Math.max(walk * 0.85, THREE.MathUtils.smoothstep(left, 0, 0.33));
      right = Math.max(walk * 0.85, THREE.MathUtils.smoothstep(right, 0, 0.33));
      lifted = left > 0 || right > 0;
      if (lifted) {
        // Reset from this frame's posed coordinates on every seek. A hanging
        // cuff settles under the forearm while the wrist stays in its socket.
        for (const v of active) {
          mesh.applyBoneTransform(v.i, v.skin.copy(v.p));
          v.at.copy(v.skin);
          if (v.free) v.at.y -= (walk ? 0.080 : 0.115) * v.arm * (v.p.x > 0 ? left : right);
        }
        leftArm?.fit(left);
        rightArm?.fit(right);
        // Smooth only the high-frequency kinks before limiting stretch.
        // Read all neighbours before moving any of them to avoid a seam.
        relaxFolds(walk ? 2 : 5, 0.64, 0.64);
        // Tension only. Compression is free to make folds. Reverse the
        // traversal every pass to avoid pulling the pleats to one side.
        for (let pass = 0; pass < steps; pass++) {
          const step = pass % 2 ? -1 : 1;
          // Ease the final passes to reduce the hard creases that full
          // corrections can leave at a pinned cuff.
          // No over-relaxation: overshooting a pinned neighbour folded a kink
          // into every boundary edge.
          const stiffness = Math.min(1, (steps - pass) * (walk ? 0.33 : 0.15));
          for (let i = step < 0 ? edges.length - 1 : 0; i >= 0 && i < edges.length; i += step) {
            const { a, b, limit, short, shared } = edges[i];
            delta.subVectors(b, a);
            const d2 = delta.lengthSq();
            let pull;
            if (d2 > limit * limit) pull = 1 - limit / Math.sqrt(d2);
            else if (d2 < short * short && d2 > 1e-12) pull = 0.3 * (1 - short / Math.sqrt(d2));
            else continue;
            pull *= (shared ? 0.5 : 1) * stiffness;
            a.addScaledVector(delta, pull);
            if (shared) b.addScaledVector(delta, -pull);
          }
          tether();
          // Alternate tension and contact, ending outside the arm.
          if (pass === 2 || pass === 8 || pass === steps - 1) {
            leftArm?.project(left);
            rightArm?.project(right);
            leftVolume?.(leftRaise * 0.64);
            rightVolume?.(rightRaise * 0.64);
          }
        }
        // Round the isolated ridges where the hanging panel meets the
        // cuff. The seam and the hand are excluded from this relaxation.
        if (leftRaise || rightRaise) relaxFolds(3, 0.48 * leftRaise, 0.48 * rightRaise);
      }
      // Move each point to the pose that is actually drawn: blended by the
      // lift and faded towards the pinned seams. The normals are then built
      // from that same surface instead of the full-strength solver pose.
      for (const v of drifting) {
        v.at.sub(v.skin).multiplyScalar((v.p.x > 0 ? left : right) * v.reach).add(v.skin);
      }
      leftBell?.update(leftPose, walk, age, train);
      rightBell?.update(rightPose, walk, age, train);
      // The walk fits the elbow after the tension pass. Soften the join
      // to the waist on the final surface, keeping wrist anchors fixed.
      if (walk) relaxFolds(3, walk * .58, walk * .58);
      for (let i = 0; i < ids.length; i++) {
        const v = points[ids[i]];
        if (!v.free) continue;
        delta.subVectors(v.at, v.skin);
        offsets.setXYZ(i, delta.x, delta.y, delta.z);
      }
      shade(left, right);
      offsets.needsUpdate = true;
    },
    dispose() {
      leftBell?.dispose();
      rightBell?.dispose();
      mesh.geometry = source;
      geometry.dispose();
    },
  };
}
