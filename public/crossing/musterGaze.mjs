import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { LEAD, FOLLOWER } from './musterLipRig.mjs';

const { abs, dot, float, mix, normalize, positionGeometry, positionLocal, positionViewDirection,
  pow, select, smoothstep, texture, transformNormalToView, uniform, vec2, vec3 } = THREE.TSL;

// An imported head can reuse the original name AND topology. The importer
// sets this own property even when the replacement uses the stock lip seam.
export function isStockMusterHead(face, isSaruman) {
  const rig = isSaruman ? LEAD : FOLLOWER;
  const geo = face?.geometry;
  return face?.name === rig.name && !Object.hasOwn(face.userData, 'musterLipRig') &&
    (geo?.userData.originalVertexCount ?? geo?.attributes.position?.count) === rig.count;
}

// The painted pupils sit above and slightly outside the buried cornea pivots.
// Keep skin and gaze in the same bind coordinates (metre centers, mm offsets).
export function paintedEyeRegion(isSaruman) {
  const positive = positionGeometry.x.greaterThan(0);
  const cx = isSaruman ? select(positive, 0.02955, -0.03075) : select(positive, 0.0306, -0.02915);
  const cy = isSaruman ? 1.76525 : 1.54435;
  const center = vec2(cx, cy);
  const xy = positionGeometry.xy.sub(center).mul(1000);
  const width = isSaruman ? 10.6 : 11.4;
  const curve = isSaruman ? 1.15 : 1.45;
  const u = xy.x.div(width);
  const arc = u.mul(u);
  const v = xy.y.add(arc.mul(curve)).div(isSaruman ? 4.05 : 3.98);
  const edge = arc.add(abs(v));
  const front = smoothstep(0.075, 0.083, positionGeometry.z);
  const inside = smoothstep(0.94, 1.16, edge).oneMinus().mul(front);
  return { positive, cy, center, xy, width, curve, v, edge, front, inside };
}

// Keep the socket triangles and their exact morph deltas. Both patches are
// rigidly weighted to Head. Their bind-space depth varies even between sides.
function sockets(source, y) {
  const p = source.attributes.position, index = source.index;
  const ids = new Map(), triangles = [];
  const near = i => Math.abs(Math.abs(p.getX(i)) - 0.030) < 0.015 &&
    Math.abs(p.getY(i) - y) < 0.009 && p.getZ(i) > 0.08;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!near(a) && !near(b) && !near(c)) continue;
    for (const j of [a, b, c]) {
      if (!ids.has(j)) ids.set(j, ids.size);
      triangles.push(ids.get(j));
    }
  }
  if (!ids.size) return null;
  const copy = attr => {
    const dst = new THREE.BufferAttribute(new Float32Array(ids.size * 3), 3);
    for (const [i, j] of ids) dst.setXYZ(j, attr.getX(i), attr.getY(i), attr.getZ(i));
    return dst;
  };
  const geo = new THREE.BufferGeometry();
  geo.setIndex(triangles);
  geo.setAttribute('position', copy(p));
  geo.setAttribute('normal', copy(source.attributes.normal));
  geo.morphTargetsRelative = true;
  geo.morphAttributes.position = source.morphAttributes.position.map(copy);
  return geo;
}

export function bindGaze(root, isSaruman) {
  const rig = isSaruman ? LEAD : FOLLOWER;
  const face = root.getObjectByName(rig.name);
  const eyes = root.getObjectByName(isSaruman ? 'Saruman_Eyes' : 'Grima_Eyes');
  const skin = face?.material, map = eyes?.material?.map, source = face?.geometry;
  const head = root.getObjectByName('Head');
  const slot = face?.skeleton?.bones.indexOf(head) ?? -1;
  if (slot < 0 || !map || !skin?.colorNode || !skin.emissiveNode || !source?.index ||
      (source.userData.originalVertexCount ?? source.attributes.position.count) !== rig.count || !source.morphTargetsRelative ||
      !source.morphAttributes.position || !face.morphTargetDictionary) return null;

  const { positive, cy, center, width, curve, v, inside } = paintedEyeRegion(isSaruman);
  const geo = sockets(source, cy);
  if (!geo) return null;
  const left = uniform(new THREE.Vector3()), right = uniform(new THREE.Vector3());
  const gaze = select(positive, left, right);
  // The blink folds the painted surface over itself. Leave the real lid
  // contour intact and mute just the iris and its baked specular spot.
  const color = skin.colorNode, emission = skin.emissiveNode;
  const lid = isSaruman ? vec3(0.092, 0.048, 0.033) : vec3(0.19, 0.116, 0.084);
  skin.colorNode = mix(color.rgb, lid.mul(mix(0.48, 1, smoothstep(-0.6, 0.6, v))), inside);
  skin.emissiveNode = emission.mul(inside.oneMinus());
  skin.needsUpdate = true;

  const mat = new THREE.MeshPhysicalNodeMaterial();
  // Use deformed millimetres for the iris so the eyelids can slide over it.
  const liveXY = positionLocal.xy.sub(center).mul(1000);
  const iris = liveXY.sub(gaze.xy);
  const r2 = dot(iris, iris);
  const dome = float(1).sub(smoothstep(0, 58, r2));
  mat.positionNode = positionLocal.add(vec3(0, 0, dome.mul(0.00085).add(0.00026)));
  // Evaluate the live lid opening in deformed space. Using the
  // bind coordinates here would count the blink a second time.
  const liveU = liveXY.x.div(width);
  const liveArc = liveU.mul(liveU);
  const liveV = liveXY.y.add(liveArc.mul(curve)).div(isSaruman ? 3.32 : 3.14);
  const aperture = float(1).sub(liveArc);
  const upper = aperture.mul(float(1).sub(gaze.z.mul(1.7))).sub(liveV);
  const lower = aperture.mul(float(1).sub(gaze.z.mul(0.3))).add(liveV);
  mat.maskNode = upper.min(lower).greaterThan(0).and(gaze.z.lessThan(0.96));
  const shade = smoothstep(0, 0.62, upper).mul(smoothstep(0, 0.32, lower));
  const sample = texture(map, iris.mul(vec2(1 / 22, -1 / 22)).add(0.5).clamp(0.01, 0.99)).rgb;
  const limbus = smoothstep(20, 27, r2).mul(smoothstep(30, 36, r2).oneMinus());
  const tint = isSaruman ? vec3(0.92, 0.90, 0.86) : vec3(0.65, 0.54, 0.44);
  const sclera = isStockMusterHead(face, isSaruman) && skin.map
    ? (isSaruman ? 0.48 : 0.60) : (isSaruman ? 0.34 : 0.50);
  const diffuse = sample.mul(tint).mul(mix(1, 0.54, limbus)).mul(mix(0.18, 0.78, shade))
    .mul(mix(1, sclera, smoothstep(28, 39, r2)));
  mat.colorNode = diffuse;
  mat.roughness = 0.24;
  mat.ior = 1.376;
  mat.specularIntensity = 0.52;
  const n = normalize(transformNormalToView(normalize(vec3(liveXY.add(iris.mul(dome).mul(0.42)), 13))));
  mat.normalNode = n;
  const h = normalize(positionViewDirection.add(vec3(-0.18, 0.24, 0)));
  const glint = pow(dot(n, h).clamp(0, 1), 270).mul(shade).mul(gaze.z.oneMinus());
  mat.emissiveNode = diffuse.mul(0.065).add(vec3(0.29, 0.32, 0.35).mul(glint));

  const caps = new THREE.Mesh(geo, mat);
  caps.name = 'MusterCorneas';
  caps.matrix.copy(face.skeleton.boneInverses[slot]).multiply(face.bindMatrix);
  caps.matrixAutoUpdate = false;
  caps.frustumCulled = false;
  caps.receiveShadow = face.receiveShadow;
  head.add(caps);
  const visible = eyes.visible;
  eyes.visible = false;
  // Share the actual normalized channel bindings from the face controller.
  caps.morphTargetInfluences = face.morphTargetInfluences;
  return {
    update(w) {
      left.value.set(6 * ((w.eyeLookOutLeft ?? 0) - (w.eyeLookInLeft ?? 0)),
        4 * ((w.eyeLookUpLeft ?? 0) - (w.eyeLookDownLeft ?? 0)), w.eyeBlinkLeft ?? 0);
      right.value.set(6 * ((w.eyeLookInRight ?? 0) - (w.eyeLookOutRight ?? 0)),
        4 * ((w.eyeLookUpRight ?? 0) - (w.eyeLookDownRight ?? 0)), w.eyeBlinkRight ?? 0);
    },
    dispose() {
      caps.removeFromParent();
      geo.dispose();
      mat.dispose();
      eyes.visible = visible;
      skin.colorNode = color;
      skin.emissiveNode = emission;
      skin.needsUpdate = true;
    },
  };
}
