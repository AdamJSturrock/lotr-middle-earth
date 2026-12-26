import { geometry, reflectedFire, socket } from './atlasModels.mjs';
import { THREE, GLTFLoader } from '../vendor/crossing-cf7c979f.mjs';
import { MeshoptDecoder } from '../vendor/crossing-loaders-d410a21c.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';
import { dressBasin } from './atlasBasin.mjs';
import { forgeSmoke } from './atlasVapour.mjs';
import { createTowerEye } from './musterHorizon.mjs';

function stone(hex) {
  return new THREE.MeshStandardMaterial({ color: hex, roughness: .73, flatShading: true });
}

async function landmark(name, signal, time) {
  const geo = await geometry(name, signal);
  if (geo.hasAttribute('color')) {
    const material = new THREE.MeshStandardNodeMaterial({vertexColors: true, roughness: .83, flatShading: true});
    const { mx_noise_float, positionLocal, vec3 } = THREE.TSL;
    material.colorNode = vec3(mx_noise_float(positionLocal.mul(870)).mul(.32).add(.98));
    return new THREE.Mesh(geo, material);
  }
  if (name === 'minas') return new THREE.Mesh(geo, stone(0xe4d4b9));
  const mat = new THREE.MeshStandardNodeMaterial({color: 0x474147, roughness: .73, flatShading: true});
  mat.emissiveNode = reflectedFire(time);
  return new THREE.Mesh(geo, mat);
}

async function basin(signal) {
  const file = await fetch(crossingAssetUrl('models/orthanc.glb'), { signal });
  if (!file.ok) throw new Error('Orthanc could not load');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene} = await loader.parseAsync(await file.arrayBuffer(), '');
  scene.scale.setScalar(.001);
  const root = new THREE.Group();
  root.add(scene);
  const wall = stone(0x635e59);
  const parapet = new THREE.Mesh(new THREE.CylinderGeometry(.582, .599, .034, 144, 1, true, .05, Math.PI*2-.1), wall);
  wall.side = THREE.DoubleSide;
  parapet.position.y = .015;
  const guard = new THREE.InstancedMesh(new THREE.CylinderGeometry(.012, .016, .05, 8), wall, 71);
  const matrix = new THREE.Matrix4();
  for (let i = 1; i < 72; i++) {
    const a = i * Math.PI / 36;
    guard.setMatrixAt(i-1, matrix.makeTranslation(.582 * Math.sin(a), .023, .582 * Math.cos(a)));
  }
  root.add(parapet, guard);
  root.userData.vents = dressBasin(root);
  return root;
}

export function releaseTree(root) {
  root.removeFromParent();
  root.traverse(o => {
    o.geometry?.dispose();
    if (o.isInstancedMesh) o.dispose();
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of materials) m?.dispose();
  });
}

const sites = [
  { asset: 'helms-deep', x: 5, z: 72, y: .37, size: 1, turn: Math.PI, reach: 9 },
  { asset: 'edoras', x: 151, z: 118, y: .32, size: 1, turn: 0, reach: 9 },
  { asset: 'weathertop', x: -368, z: -550, y: .55, size: 1, turn: 0, reach: 4 },
  { asset: 'orthanc', x: 0, z: 0, y: .29, size: 1, turn: 0 },
  { asset: 'minas', x: 464, z: 282, y: .131, size: .65, turn: 1.34 },
  { asset: 'barad', x: 667, z: 272, y: .53, size: 1.45, turn: -1.94 },
];

export function createSites(scene, time, signal, reportError) {
  const roots = new Map(), wanted = new Set();
  async function load(site) {
    const { asset, x, z, y, size, turn } = site;
    try {
      const root = asset === 'orthanc' ? await basin(signal) : await landmark(asset, signal, time);
      if (signal.aborted) return releaseTree(root);
      root.scale.setScalar(size);
      root.rotation.y = turn;
      root.position.set(x, y, z);
      root.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      if (asset === 'orthanc') root.add(forgeSmoke(root.userData.vents, time));
      if (asset === 'barad') {
        const eye = createTowerEye(time);
        eye.position.copy(socket);
        eye.rotation.y = -.0171;
        root.add(eye);
      }
      roots.set(site, root);
      root.visible = wanted.has(site);
      scene.add(root);
    } catch (e) {
      if (!signal.aborted) reportError(e.message);
    }
  }
  return {
    update(x, z, range) {
      wanted.clear();
      for (const site of sites) {
        const near = range < (site.reach ?? 45) && Math.hypot(x - site.x, z - site.z) < Math.max(12, 4 * range);
        if (near) wanted.add(site);
        if (near && !roots.has(site)) {
          roots.set(site, null);
          void load(site);
        }
        const mesh = roots.get(site);
        if (mesh) mesh.visible = near;
      }
    },
    dispose() {
      for (const mesh of roots.values()) if (mesh) releaseTree(mesh);
      roots.clear();
    },
  };
}
