import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { sample } from './atlasTerrain.mjs';
import { atlasToWorld, sampleMiddleEarth } from './middleEarthTerrain.mjs';
import { beaconSites } from './atlasPlaces.mjs';
export { beaconSites };

function summit(site, world, heightAt) {
  let ax = site.x, az = site.z, best = null;
  const terrain = world ? sampleMiddleEarth : sample;
  const scratch = {};
  // Five shrinking 5x5 searches. Never wander more than 1.34 km per axis.
  for (let step = .5; step >= 1 / 512; step /= 4) {
    const cx = ax, cz = az;
    // Prefer the surveyed centre on level or quantised terrain.
    const offsets = [0, -1, 1, -2, 2];
    for (const i of offsets) for (const j of offsets) {
      if (best && !i && !j) continue;
      const u = cx + i * step, v = cz + j * step;
      const { x, z } = world ? atlasToWorld(u, v) : { x: u, z: v };
      const y = heightAt(x, z);
      if (!Number.isFinite(y) || y < (world ? 500 : .5) || (best && y <= best.y)) continue;
      if (terrain(x, z, scratch).isWater) continue;
      best = { x, y, z };
      ax = u;
      az = v;
    }
  }
  return best;
}

// One vertex-coloured mesh shared by all seven stations. Dimensions in metres.
function lookout(world) {
  const positions = [], colors = [], indices = [];
  function add(part, tint) {
    const base = positions.length / 3, color = new THREE.Color(tint);
    const p = part.attributes.position;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      colors.push(color.r, color.g, color.b);
    }
    for (const i of part.index.array) indices.push(base + i);
    part.dispose();
  }
  function course(top, foot, low, high, tint) {
    add(new THREE.CylinderGeometry(top, foot, high - low, 12)
      .translate(0, (high + low) / 2, 0), tint);
  }
  // A flared rock footing keys into the steeper, horizontally compressed crags.
  course(6.6, world ? 13 : 10, world ? -16 : -12, .4, 0x676362);
  course(5.4, 6.3, .2, 3, 0x887e70);
  for (let i = 0; i < 12; i++) {
    const r = 5.2 - i * .08;
    course(r - .05, r + .03, i + 3, i + 4, [0xafaa9c, 0xada391, 0xa29b8c][i % 3]);
  }
  course(5.5, 4.4, 15, 16.6, 0x827866);
  course(5.65, 5.65, 16.6, 17.3, 0xc6bba3);
  for (let i = 0; i < 12; i++) {
    const a = (i + .5) * Math.PI / 6;
    add(new THREE.BoxGeometry(1.48, 1.32, .85).translate(0, 17.96, 4.97).rotateY(a), 0xaaa18f);
    if (i % 2 === 0) {
      add(new THREE.BoxGeometry(.48, 2.1, .32).translate(0, 11.7, 4.38).rotateY(a), 0x312820);
      add(new THREE.BoxGeometry(.78, 2.8, .85).translate(0, 15, 4.67).rotateY(a), 0x968871);
    }
  }
  // Cross-laid split logs leave open channels through the heart of the pyre.
  for (let layer = 0; layer < 7; layer++) {
    for (let j = -1; j <= 1; j++) {
      add(new THREE.CylinderGeometry(.29, .33, 6.2 - .34 * layer, 7)
        .rotateZ(Math.PI / 2).translate(0, 17.6 + layer * .55, j * (2 - layer * .14))
        .rotateY(layer % 2 * Math.PI / 2), j ? 0x633821 : 0x44251b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const { uniform, float, vec2, vec3, vec4, uv, sin, mix, smoothstep, fract, exp, dot,
  varying, instanceIndex, modelPosition, positionLocal, cameraPosition, length } = THREE.TSL;

function materials(clock, metre, reach) {
  const t = clock.add(fract(modelPosition.x.mul(.0037 / metre)).mul(10));
  const flicker = sin(t.mul(5.1)).mul(.09).add(sin(t.mul(12.7)).mul(.06)).add(.95);
  const stone = new THREE.MeshStandardNodeMaterial({ vertexColors: true, flatShading: true, roughness: .95 });
  const heat = smoothstep(15, 19, positionLocal.y).mul(smoothstep(1, 5, length(positionLocal.xz)).oneMinus());
  stone.emissiveNode = vec3(1.4, .19, .012).mul(heat).mul(flicker);

  const fade = varying(smoothstep(reach * .78, reach, length(cameraPosition.sub(modelPosition))).oneMinus());
  const p = uv().sub(.5), r2 = dot(p, p);
  const fire = new THREE.SpriteNodeMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
  });
  // Wind bends the tips more than the fuel bed. A softer, circular halo carries
  // the light once the actual tower projects to less than a pixel.
  const phase = p.y.mul(31).sub(t.mul(6));
  const x = p.x.add(sin(phase).mul(p.y.add(.14)).mul(.11));
  const tongue = sin(x.mul(73).add(phase)).mul(.038).add(p.y);
  const taper = smoothstep(-.08, .20, p.y).mul(175).add(66);
  const d = x.mul(x).mul(taper).add(tongue.mul(tongue).mul(24));
  const flame = smoothstep(.04, 1, d).oneMinus();
  const halo = exp(r2.mul(-22)).mul(smoothstep(.13, .24, r2).oneMinus());
  const glow = vec3(1.1, .19, .012).mul(halo.mul(.55))
    .add(mix(vec3(1.8, .23, .008), vec3(2.5, 1.45, .31), flame).mul(flame));
  fire.colorNode = vec4(glow.mul(flicker), fade);

  const smoke = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const age = fract(float(instanceIndex).div(9).add(t.mul(.14)));
  const drift = age.mul(age).mul(24).add(sin(age.mul(11).sub(t)).mul(age).mul(3));
  smoke.positionNode = vec3(drift, age.mul(48), drift.mul(.34));
  smoke.scaleNode = vec2(age.mul(18).add(6));
  const density = varying(smoothstep(0, .14, age).mul(age.oneMinus()).mul(.36));
  const curl = sin(p.x.mul(17).add(t)).mul(sin(p.y.mul(13).sub(t))).mul(.032);
  const soot = smoothstep(0, .21, r2.add(curl)).oneMinus();
  smoke.colorNode = vec4(vec3(.16, .135, .12), soot.mul(density).mul(fade));
  return { stone, fire, smoke };
}

export function createMountainBeacons({ parent, mode, heightAt }) {
  const world = mode === 'world', metre = world ? 1 : .001;
  const reach = world ? 80000 : 360;
  const clock = uniform(0);
  const { stone, fire, smoke } = materials(clock, metre, reach);
  const tower = lookout(world), card = new THREE.PlaneGeometry(1, 1);
  const root = new THREE.Group();
  root.name = 'White Mountains beacons';
  const stations = [];
  for (const site of beaconSites) {
    const peak = summit(site, world, heightAt);
    if (!peak) continue;
    const station = new THREE.Group();
    station.name = site.name;
    station.position.set(peak.x, peak.y, peak.z);
    station.scale.setScalar(metre);
    const masonry = new THREE.Mesh(tower, stone);
    masonry.rotation.y = site.x;
    const light = new THREE.Mesh(card, fire);
    light.position.y = 23;
    light.scale.setScalar(32);
    light.renderOrder = 3;
    const plume = new THREE.Mesh(card, smoke);
    plume.position.y = 24;
    plume.count = 9;
    plume.frustumCulled = false; // Vertex shader carries puffs beyond the unit plane.
    plume.renderOrder = 2;
    station.add(masonry, light, plume);
    root.add(station);
    stations.push({ id: site.id, station, masonry, light, plume });
  }
  parent.add(root);
  let disposed = false;
  return {
    summitFor(id) { return stations.find(s => s.id === id)?.station.position; },
    // A surveyed summit is narrower than the 24 m world grid. Shape a
    // small rock shelf on the finest ring before computing its normals.
    // Only visit cells around a nearby tower, never scan the whole terrain.
    fitSummits(positions, step, half) {
      if (!half || !step || step > 40 * metre) return;
      const stride = half * 2 + 1;
      const radius = Math.max(22 * metre, 1.5 * step);
      const margin = Math.ceil(2 * radius / step);
      for (const { station } of stations) {
        const { x, y, z } = station.position;
        const col = Math.round((x - positions[0]) / step);
        const row = Math.round((z - positions[2]) / step);
        if (col < margin || row < margin || col + margin >= stride - 1 || row + margin >= stride - 1) continue;
        for (let i = row - margin; i <= row + margin; i++) {
          for (let j = col - margin; j <= col + margin; j++) {
            const k = (i * stride + j) * 3;
            const d = Math.hypot(positions[k] - x, positions[k + 2] - z);
            const blend = THREE.MathUtils.smoothstep(d, radius, 2 * radius);
            const rock = y - Math.max(0, d - 7 * metre) * .075;
            positions[k + 1] = THREE.MathUtils.lerp(rock, positions[k + 1], blend);
          }
        }
      }
    },
    update(camera, elapsedSeconds) {
      clock.value = elapsedSeconds;
      for (const { station, masonry, light, plume } of stations) {
        const distance = camera.position.distanceTo(station.position);
        station.visible = distance < reach;
        if (!station.visible) continue;
        const metres = distance / metre;
        masonry.visible = metres < 18000;
        light.scale.setScalar(Math.max(32, metres * .009));
        plume.scale.setScalar(THREE.MathUtils.clamp(metres / 9000, 1, 3));
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      stations.length = 0;
      root.clear();
      for (const resource of [tower, card, stone, fire, smoke]) resource.dispose();
    },
  };
}
