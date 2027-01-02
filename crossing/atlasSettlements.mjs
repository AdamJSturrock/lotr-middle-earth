import { createVapour } from './atlasVapour.mjs';
// Atlas miniatures. Work in metres relative to each pin to retain details
// such as timber frames hundreds of kilometres from the world origin.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { sites, districts } from './atlasDistricts.mjs';
import { elven } from './atlasElven.mjs';
import { dwarven } from './atlasDwarven.mjs';
import { gondor } from './atlasGondor.mjs';
import { haven } from './atlasHavens.mjs';
import { stronghold } from './atlasStrongholds.mjs';
import { forestGate } from './atlasForestGate.mjs';
import { crossroads } from './atlasCrossroads.mjs';
import { rhosgobel } from './atlasRhosgobel.mjs';
import { erech } from './atlasErech.mjs';
import { dunharrow } from './atlasDunharrow.mjs';
import { withywindle } from './atlasWithywindle.mjs';
import { homestead } from './atlasHomestead.mjs';
import { barrows } from './atlasBarrows.mjs';
import { hamlet } from './atlasHamlets.mjs';
import { createVillagers } from './atlasVillagers.mjs';
import { sample } from './atlasTerrain.mjs';

import { shire } from './atlasShire.mjs';
import { bree } from './atlasBree.mjs';
import { lakeTown } from './atlasLakeTown.mjs';
import { dale } from './atlasDale.mjs';
import { rivendell } from './atlasRivendell.mjs';
import { createTownMaterial } from './atlasMasonry.mjs';
import { createSettlementTrees } from './atlasSettlementTrees.mjs';

const { sin, cos, PI, hypot } = Math;
const leaves = [0x557639, 0x7e913d, 0x385932, 0x70954b];

// Estimate the sky visible between roofs from the highest nearby walls.
// Sample in local metres so the same eaves shelter each street in both views.
function shelter(vertices, colors, trees) {
  const height = new Float32Array(768*768).fill(-1e3);
  const texel = (x,z) => (384 + Math.floor(x)) + (384 + Math.floor(z))*768;
  for (let i=0; i<vertices.length; i+=3) {
    const k = texel(vertices[i]*1000,vertices[i+2]*1000);
    height[k] = Math.max(height[k], vertices[i+1]*1000);
  }
  for (const {x,y,z,h} of trees) {
    const r = Math.min(10, Math.round(h*.29));
    for (let a=-r; a<=r; a++) for (let b=-r; b<=r; b++) {
      if (a*a+b*b > r*r) continue;
      const k = texel(x+a,z+b);
      height[k] = Math.max(height[k], y + h*.57);
    }
  }
  const nearby = [-768, -1, 1, 768, -767, 767, -769, 769];
  for (let i=0; i<vertices.length; i+=3) {
    const k = texel(vertices[i]*1000,vertices[i+2]*1000);
    if (k < 8*769 || k >= height.length-8*769) continue;
    const y = vertices[i+1]*1000 + .4;
    let occlusion = 0;
    for (const d of nearby) {
      const rise = Math.max(0, height[k+d]-y, (height[k+d*3]-y)/3, (height[k+d*8]-y)/8);
      occlusion += rise/(rise+1.5);
    }
    const shade = 1 - occlusion*.079;
    colors[i] *= shade;
    colors[i+1] *= shade;
    colors[i+2] *= shade;
  }
}

function miniature(site, build, material, units, terrain) {
  let floorAt;
  const registerFloor = fn => { floorAt = fn; };
  const trees = [], vents = [], motion = [];
  function vent(x,y,z) { vents.push([x,y,z]); }
  // Preserve the original local vertices for each articulated part. Small
  // contiguous update ranges leave the rest of the town on the GPU.
  function moving(type,x,y,z,build) {
    const start = vertices.length;
    build();
    motion.push({type,x:x/1000,y:y/1000,z:z/1000,start,rest:new Float32Array(vertices.slice(start))});
  }
  const vertices = [], colors = [], index = [], tint = new THREE.Color(), surface = {};
  // The atlas measures kilometres. Free flight compresses the distances
  // between towns but keeps doorways and bridges at human scale.
  const metre = units === 1 ? .001 : 1;
  const cx = site.x * units, cz = site.z * units;
  const base = terrain(cx, cz, surface).y;
  const ground = (x, z) => (terrain(cx + x * metre, cz + z * metre, surface).y - base) / metre;
  const natural = [];
  const point = (x, y, z, color, light = 1, rock = false) => {
    natural.push(rock === 2 ? 2 : rock ? 1 : 0);
    tint.setHex(color).multiplyScalar(light).toArray(colors, colors.length);
    return vertices.push(x / 1000, y / 1000, z / 1000) / 3 - 1;
  };
  function quad(a, b, c, d) {
    index.push(a,b,c, a,c,d);
  }
  function join(low, high) {
    for (let i = 0; i < low.length; i++) {
      const j = (i + 1) % low.length;
      quad(low[i], low[j], high[j], high[i]);
    }
  }
  function box(x, z, y, w, d, h, color, angle = 0) {
    const c = cos(angle), s = sin(angle);
    const loop = (v, light) => [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b]) =>
      point(x + (c*a*w + s*b*d)/2, v, z + (c*b*d - s*a*w)/2, color, light));
    const top = loop(y + h, 1);
    join(loop(y, .62), top);
    quad(...top);
  }
  // Tapered lanterns, towers, crowns and thatched spires share a profile.
  function lathe(x, z, y, w, d, profile, color, n = 8) {
    let row;
    for (const [dy, radius, light = 1] of profile) {
      if (radius === 0) {
        const tip = point(x,y+dy,z,color,light);
        row.forEach((v, i) => index.push(v,row[(i+1)%n],tip));
        return;
      }
      const next = Array.from({length:n}, (_,i) => {
        const a = i * PI*2/n;
        return point(x + sin(a)*w*radius, y+dy, z + cos(a)*d*radius, color, light);
      });
      if (row) join(row, next);
      row = next;
    }
    for (let i = 2; i < n; i++) index.push(row[0],row[i-1],row[i]);
  }
  function tree(x, z, h, color, y = ground(x,z)) {
    trees.push({x, y, z, h, color});
  }
  // A ragged belt of trees and low scrub around the outskirts. Unrelated
  // scatter angles break up the rows of the walled towns at their edges.
  function copse(x,z,w,d,count,height,autumn = false) {
    for (let i = 0; i < count; i++) {
      const a = i*2.4+x*.02, r = Math.sqrt((i+.5)/count);
      const u = x+w*sin(a)*r, v = z+d*cos(a)*r, y = ground(u,v);
      // Above the court shelf the cliff is steeper than a tree can root on.
      if (autumn && (Math.abs(y) > 65 || Math.abs(ground(u-6,v)-ground(u+6,v)) > 10 ||
          Math.abs(ground(u,v-6)-ground(u,v+6)) > 10)) continue;
      const h = height*(.84+.28*sin(i*38+x)+.16*cos(i));
      const shade = autumn ? [0xc09038,0x465c3c,0x344534,0xa74620,0xe8b24c][i%5] : leaves[i%4];
      tree(u,v,h,shade,y);
    }
  }
  build({vent, moving, ground, box, lathe, tree, point, quad, copse, units, registerFloor}, site.id);
  shelter(vertices, colors, trees);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('natural', new THREE.Float32BufferAttribute(natural, 1));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = site.name;
  mesh.position.set(cx,base,cz);
  mesh.scale.setScalar(1000 * metre);
  mesh.castShadow = mesh.receiveShadow = true;
  const pos = geometry.attributes.position;
  if (motion.length) pos.setUsage(THREE.DynamicDrawUsage);
  function animate(t) {
    if (!motion.length) return;
    pos.clearUpdateRanges();
    for (const {type,x,y,z,start,rest} of motion) {
      const boat = type === 'boat', phase = t*1.47 + x*144 + z*41;
      // Wind travels down the fabric from the fixed edge. Separate
      // wavelengths for the ripple along the hem and the larger billow.
      if (type === 'banner') {
        for (let i=0;i<rest.length;i+=3) {
          const reach = Math.abs(rest[i]-x)*1000, drop = (y-rest[i+1])*1000;
          const wave = t*4.7 - reach*3.1 + z*117 + drop*.5;
          const wind = Math.min(1,reach)*.00017;
          pos.array[start+i+2] = rest[i+2] + wind*(sin(wave)+.29*sin(wave*2.3-drop));
          pos.array[start+i+1] = rest[i+1] + wind*.32*cos(wave);
        }
        pos.addUpdateRange(start,rest.length);
        continue;
      }
      const angle = type === 'grass' ? .11*sin(t*1.97+x*135+z*81)
        : boat ? .016*sin(phase) : t*(type==='wheel' ? -.31 : .64);
      const c = cos(angle), s = sin(angle), swell = boat ? .00013*sin(phase*.85) : 0;
      for (let i=0;i<rest.length;i+=3) {
        const dx=rest[i]-x, dy=rest[i+1]-y;
        pos.array[start+i] = x+c*dx-s*dy;
        pos.array[start+i+1] = y+s*dx+c*dy+swell;
      }
      pos.addUpdateRange(start,rest.length);
    }
    pos.needsUpdate = true;
  }
  const vessel = motion.find(part => part.type === 'boat');
  const waterline = vessel && base + vessel.y * mesh.scale.y;
  return {id:site.id, mesh, trees, floorAt, vents, animate, waterline};
}

const builders = { shire, bree, rivendell, dale, lakeTown, elven, dwarven, gondor, haven, stronghold, hamlet, homestead, barrows, withywindle, rhosgobel, erech, dunharrow, forestGate, crossroads };

export function createSettlements(scene, units = 1, terrain = sample, grown) {
  const loaded = new Map();
  const forest = createSettlementTrees(scene, grown);
  const metre = units === 1 ? .001 : 1;
  const residents = typeof document === 'undefined' ? null : createVillagers(scene, units);
  const vapour = residents && createVapour(scene,units,terrain);
  const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const visibleSites = [];
  const clock = THREE.TSL.uniform(0);
  let material, frame = 0;
  return {
    update(x,z,range,camera,dt=0) {
      frame++;
      if (dt>0 && !reduce?.matches) clock.value += Math.min(dt,.1);
      visibleSites.length = 0;
      for (const site of sites) {
        const distance = hypot(x - site.x * units, z - site.z * units);
        const {kind} = districts.get(site.id);
        const small = kind === 'hamlet';
        const visible = units === 1 ? range < (small ? 2 : 6) && distance < .35 + 1.8*range
          : distance < (small ? 1350 : 3200) && range < (small ? 1200 : 3000);
        let town = loaded.get(site);
        if (visible && !town) {
          material ??= createTownMaterial(clock);
          town = miniature(site, builders[kind], material, units, terrain);
          loaded.set(site,town);
          scene.add(town.mesh);
          if (typeof document !== 'undefined') forest.plant(town.mesh, town.trees);
          town.trees = null;
        }
        if (!town) continue;
        town.mesh.visible = visible;
        if (visible) {
          if (dt>0 && !reduce?.matches && range < (units===1 ? 1.5 : 1500)) town.animate(clock.value);
          visibleSites.push(town);
          town.lastSeen = frame;
        }
      }
      // Keep recent stops for the return journey. Never evict a visible neighbour.
      if (loaded.size > 7) {
        const stale = [...loaded].filter(([,t]) => !t.mesh.visible).sort((a,b) => a[1].lastSeen-b[1].lastSeen);
        for (const [site,town] of stale) {
          if (loaded.size <= 7) break;
          forest.remove(town.mesh);
          town.mesh.removeFromParent();
          town.mesh.geometry.dispose();
          loaded.delete(site);
        }
      }
      forest.update(camera);
      residents?.update(camera,dt,visibleSites);
      vapour?.update(camera,dt,visibleSites);
    },
    harbour(id) {
      return visibleSites.find(site => site.id === id && Number.isFinite(site.waterline));
    },
    floor(x,z) {
      for (const {mesh,floorAt} of loaded.values()) {
        if (!mesh.visible || !floorAt) continue;
        const u = (x - mesh.position.x) / metre, v = (z - mesh.position.z) / metre;
        if (Math.max(Math.abs(u),Math.abs(v)) > 320) continue;
        const y = floorAt(u,v);
        if (Number.isFinite(y)) return mesh.position.y + y * metre;
      }
      return -Infinity;
    },
    dispose() {
      vapour?.dispose();
      residents?.dispose();
      forest.dispose();
      for (const {mesh} of loaded.values()) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      loaded.clear();
      material?.dispose();
    },
  };
}
