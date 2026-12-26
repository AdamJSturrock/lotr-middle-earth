// Both the local valley and the streaming continent use the same tree views.
// Pose and frame selection run at vertices. The fragment stage takes either
// three samples along the octahedral triangle or one for a tiny silhouette.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { forestSheets } from './forestSheets.mjs';

const { vec2, vec3, vec4, float, abs, attribute, cameraPosition, cameraViewMatrix, clamp,
  cross, dot, floor, fract, length, max, min, mix, normalize, select, texture, uv, varying } = THREE.TSL;

export function loadForestSheets() {
  const sheets = { revision: 0, entries: {}, dispose() {
    for (const entry of Object.values(this.entries)) entry.texture.dispose();
  } };
  if (typeof document === 'undefined' || new URLSearchParams(globalThis.location?.search).get('treeImpostors') === '0') return sheets;
  const loader = new THREE.TextureLoader();
  for (const [name, desc] of Object.entries(forestSheets)) {
    const entry = { ...desc, ready: false };
    entry.texture = loader.load(new URL('./forest-views/' + desc.file, import.meta.url).href, () => {
      entry.ready = true;
      sheets.revision++;
    }, undefined, () => console.warn('Keeping mesh LOD for', name));
    entry.texture.colorSpace = THREE.SRGBColorSpace;
    sheets.entries[name] = entry;
  }
  return sheets;
}

// The plane lives in tree space. Inverse rotation and scale preserve
// asymmetry and aspect as the camera flies straight over a crown.
// The forest field passes each tree's centre, frame and tint as nodes worked
// out from its number, and the camera in the field's own frame.
export function forestCardMaterial(sheet, horizon, { shade = float(1), haze = null, clock = null, clear = false, source = {} } = {}) {
  const mat = new THREE.MeshLambertNodeMaterial({ fog: !haze, alphaToCoverage: true });
  const center = source.center ?? attribute('aTreeCenter', 'vec3');
  const frame = source.frame ?? attribute('aTreeFrame', 'vec4'); // cos yaw, sin yaw, radius XZ, radius Y
  const tint = source.tint ?? attribute('aTreeTint', 'vec4');
  const eye = source.eye ?? cameraPosition;
  const off = eye.sub(center);
  const ray = normalize(vec3(
    off.x.mul(frame.x).sub(off.z.mul(frame.y)).div(frame.z),
    off.y.div(frame.w),
    off.x.mul(frame.y).add(off.z.mul(frame.x)).div(frame.z),
  ));
  const right = select(abs(ray.y).greaterThan(.99999), vec3(1, 0, 0),
    normalize(vec3(ray.z, 0, ray.x.negate())));
  const up = cross(ray, right);
  const xy = uv().mul(2).sub(1);
  const point = right.mul(xy.x).add(up.mul(xy.y));
  const offset = vec3(
    point.x.mul(frame.x).add(point.z.mul(frame.y)).mul(frame.z),
    point.y.mul(frame.w),
    point.z.mul(frame.x).sub(point.x.mul(frame.y)).mul(frame.z),
  );
  const height = clamp(point.y.mul(sheet.radius / sheet.height).add(.5), 0, 1);
  const bend = clock && !horizon ? THREE.TSL.sin(clock.mul(1.3).add(tint.w.mul(6.28)))
    .mul(height).mul(.009).mul(frame.w) : float(0);
  const placed = center.add(offset).add(vec3(bend, 0, bend.mul(.65)));
  // A grove is wide. Slide its plane along the rays to the near side of its
  // sphere, or the ground in front of the centre would hide half the trees.
  // Every point stays at the same place on screen.
  mat.positionNode = clear ? mix(placed, eye, clamp(frame.z.max(frame.w).div(length(off)), 0, .7)) : placed;
  // A stable, upward-facing diffuse lobe avoids rotating the lighting with
  // the plane. Per-leaf occlusion and height variation live in the bake.
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(.08, 1, .12, 0)).xyz);
  const l1 = abs(ray.x).add(abs(ray.z)).add(max(ray.y, .00001));
  const grid = clamp(vec2(ray.x.add(ray.z), ray.x.sub(ray.z)).div(l1).add(1).mul(3.5), 0, 6.99999);
  // Derivatives follow zoom and device resolution. Cap the mip footprint
  // before the filter can reach a neighbouring view.
  const mip = clamp(THREE.TSL.log2(max(uv().fwidth().x, uv().fwidth().y).mul(128)), 0, horizon ? 4 : 3);
  function sample(tile) {
    const ab = tile.div(3.5).sub(1);
    const direction = normalize(vec3(ab.x.add(ab.y).mul(.5), max(abs(ab.x), abs(ab.y)).oneMinus(),
      ab.x.sub(ab.y).mul(.5)));
    // An even grid never has a tile exactly on the pole.
    const r = normalize(vec3(direction.z, 0, direction.x.negate()));
    const v = cross(direction, r);
    const frameUV = varying(vec4(tile, vec2(dot(point, r), dot(point, v)).mul(.5).add(.5)));
    const pad = horizon ? .066 : .032;
    return texture(sheet.texture, frameUV.xy.add(clamp(frameUV.zw, pad, 1-pad)).mul(.125))
      .level(mip);
  }
  let texel;
  if (horizon) {
    texel = sample(floor(grid.add(.5)));
  } else {
    const base = floor(grid), f = fract(grid);
    const axis = select(f.x.greaterThan(f.y), vec2(1, 0), vec2(0, 1));
    const weights = varying(vec3(max(f.x, f.y).oneMinus(), abs(f.x.sub(f.y)), min(f.x, f.y)));
    texel = sample(base).mul(weights.x).add(sample(base.add(axis)).mul(weights.y))
      .add(sample(base.add(1)).mul(weights.z));
  }
  mat.colorNode = texel.rgb.mul(tint.rgb).mul(shade);
  mat.maskNode = texel.a.greaterThan(horizon ? .18 : .28);
  mat.opacityNode = THREE.TSL.smoothstep(.18, .62, texel.a);
  if (haze) mat.emissiveNode = haze;
  return mat;
}

// Instanced attributes belong to this batch alone. No shared-geometry
// aliases, and no matrix uploads as the view changes.
export function forestCardBatch(parent, sheet, capacity, horizon, lighting, material = forestCardMaterial(sheet, horizon, lighting)) {
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2));
  const attributeOf = (name, size) => {
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
    geo.setAttribute(name, attr);
    return attr;
  };
  const center = attributeOf('aTreeCenter', 3);
  const frame = attributeOf('aTreeFrame', 4);
  const tint = attributeOf('aTreeTint', 4);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = (horizon ? 'Horizon_' : 'Octahedral_') + sheet.file;
  mesh.visible = mesh.frustumCulled = false;
  parent.add(mesh);
  return {
    mesh, tint,
    write(i, x, y, z, cos, sin, sx, sy) {
      center.setXYZ(i, x, y + sheet.height * sy * .5, z);
      frame.setXYZW(i, cos, sin, sheet.radius * sx, sheet.radius * sy);
    },
    finish(count, dirty) {
      geo.instanceCount = count;
      mesh.visible = count > 0;
      if (dirty) center.needsUpdate = frame.needsUpdate = true;
    },
  };
}
