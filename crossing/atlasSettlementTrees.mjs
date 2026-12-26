// Reuse the continent's mesh, leaf and bark shaders at village scale. In
// particular, a tree planted on a roof keeps its local elevation in either
// renderer. All the matrices inside a stand are measured in metres.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { buildGrownForest, loadGrownTrees, realmTint } from './grownTrees.mjs';
import { hash } from './atlasWoodlands.mjs';

const { uniform } = THREE.TSL;
const oak = 'FangornOak', beech = 'FangornBeech';

function releaseLibrary(library) {
  for (const variants of Object.values(library.kinds)) for (const v of variants) {
    for (const level of v.meshes) for (const part of Object.values(level)) part.dispose();
    v.sheet.texture.dispose();
  }
  for (const species of Object.values(library.species)) {
    for (const part of Object.values(species.maps)) for (const map of Object.values(part)) map.dispose();
  }
  for (const clump of Object.values(library.clumps)) clump.texture.dispose();
  library.beard.dispose();
}

// The atlas owns its library. The flight renderer lends us its already
// decoded geometry and textures, which outlive the settlements.
const scenes = new WeakMap();
export function readAtlasTrees(scene) {
  const current = scenes.get(scene);
  if (current) {
    current.users++;
    return current;
  }
  const loader = new AbortController();
  let library;
  const ready = typeof document === 'undefined' ? Promise.resolve(null) :
    loadGrownTrees({ signal: loader.signal }).then(grown => {
      if (!loader.signal.aborted) return library = grown;
      releaseLibrary(grown);
      return null;
    }).catch(error => {
      if (!loader.signal.aborted) console.warn('Could not grow the village trees', error);
      return null;
    });
  const handle = {
    ready,
    users: 1,
    dispose() {
      if (--handle.users) return;
      scenes.delete(scene);
      loader.abort();
      if (library) releaseLibrary(library);
      library = null;
    },
  };
  scenes.set(scene, handle);
  return handle;
}

// Transform the frustum and the eye used by the octahedral views into
// local metres. The scale in the projection preserves the clipping planes.
const view = { matrixWorldInverse: new THREE.Matrix4() };
export function updateLocalForest(forest, eye, camera, pixels) {
  const root = forest.root;
  root.updateWorldMatrix(true, false);
  eye.value.setFromMatrixPosition(camera.matrixWorld);
  root.worldToLocal(eye.value);
  view.coordinateSystem = camera.coordinateSystem;
  view.projectionMatrix = camera.projectionMatrix;
  view.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, root.matrixWorld);
  forest.update(view, pixels * root.matrixWorld.getMaxScaleOnAxis());
}

export function disposeLocalForest(forest) {
  forest.root.removeFromParent();
  for (const mesh of forest.root.children) {
    if (mesh.isInstancedMesh) mesh.dispose();
    else mesh.material.dispose();
    mesh.geometry.dispose();
  }
}

export function disposeForestMaterials(materials) {
  for (const entry of Object.values(materials)) {
    if (entry.isMaterial) entry.dispose();
    else {
      entry.bark.dispose();
      entry.leaf.dispose();
    }
  }
}

function planting(trees) {
  const groups = new Map([[oak, []], [beech, []]]);
  for (const tree of trees) {
    const { x, z, h } = tree;
    // Let the tallest specimen oaks spread above the smaller orchard trees.
    const kind = h >= 27 || hash(x * 32, z * 32, 42) < .58 ? oak : beech;
    groups.get(kind).push(tree);
  }
  return Array.from(groups, ([name, list]) => {
    const tintData = new Float32Array(list.length * 4);
    const windData = new Float32Array(list.length * 4);
    const shade = new THREE.Color();
    const matrices = list.map(({ x, y, z, h, color }, i) => {
      const phase = hash(32 * x, 32 * z, 18), yaw = phase * Math.PI * 2;
      const spread = h * ((h >= 27 ? .89 : .60) + .18 * hash(x * 32, z * 32, 16));
      const matrix = new THREE.Matrix4().makeRotationY(yaw);
      matrix.scale(new THREE.Vector3(spread, h, spread)).setPosition(x, y - .025 * h, z);
      // Keep the autumn copper of Rivendell, but bring the bright spring
      // greens closer to the colours of the surrounding woodlands.
      shade.setHex(color).multiplyScalar(.52);
      shade.r += .012;
      shade.g += .018;
      shade.b += .007;
      realmTint(tintData, 4 * i, shade.getHex(), hash(x * 32, z * 32, 19), false);
      windData.set([.81, .59, phase * 6.28, .6 + .25 * phase], 4 * i);
      return matrix;
    });
    return { name, matrices, tintData, windData, height: 1, conifer: false };
  }).filter(group => group.matrices.length);
}

export function createSettlementTrees(scene, grown) {
  const sites = new Map(), materials = {};
  const timeU = uniform(0), gustStrengthU = uniform(.45);
  const sunU = uniform(new THREE.Vector3(.58, .78, -.28).normalize());
  let source, library, dead = false;

  function grow(models) {
    if (dead || !models) return;
    // Trim the trailing moss found on the ancient trees inside Fangorn.
    const kinds = {};
    for (const name of [oak, beech]) {
      kinds[name] = models.kinds[name].map(v => ({
        ...v, meshes: v.meshes.map(({ bark, leaf }) => ({ bark, leaf })),
      }));
    }
    library = { ...models, kinds };
    for (const site of sites.values()) build(site);
  }

  function build(site) {
    const forest = buildGrownForest(library, planting(site.trees), {
      materials, timeU, gustStrengthU, sunU, cardEye: site.eye,
    });
    site.forest = forest;
    site.trees = null;
    forest.root.scale.setScalar(.001);
    for (const mesh of forest.root.children) {
      if (mesh.isInstancedMesh) mesh.castShadow = mesh.receiveShadow = true;
    }
    site.parent.add(forest.root);
  }

  return {
    plant(parent, trees) {
      if (dead || !trees.length || sites.has(parent)) return;
      const site = { parent, trees, eye: uniform(new THREE.Vector3()) };
      sites.set(parent, site);
      if (library) build(site);
      else if (grown) grow(grown);
      else if (!source) {
        source = readAtlasTrees(scene);
        source.ready.then(grow);
      }
    },
    remove(parent) {
      const site = sites.get(parent);
      if (site?.forest) disposeLocalForest(site.forest);
      sites.delete(parent);
    },
    update(camera) {
      if (!library || !camera?.matrixWorldInverse || !scene.visible) return;
      timeU.value = performance.now() * .001;
      const pixels = globalThis.innerHeight || 900;
      for (const { parent, eye, forest } of sites.values()) {
        if (!parent.visible) continue;
        // Hold real branches until the crown falls below roughly 60 pixels.
        updateLocalForest(forest, eye, camera, pixels * 2.8);
      }
    },
    dispose() {
      dead = true;
      for (const { forest } of sites.values()) {
        if (!forest) continue;
        disposeLocalForest(forest);
      }
      sites.clear();
      disposeForestMaterials(materials);
      source?.dispose();
      library = null;
    },
  };
}
