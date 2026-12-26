// Atlas miniature. The muster and cavern coordinates are in metres.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { formationAnchor, MARCH_SPEED, packFormation } from './musterFormation.mjs';
import { CAVERN_PITS, computeSpoilHeapFootprints, pitParamToWorldJS } from './isengardCaverns.mjs';

const KM = .001, TAU = Math.PI * 2;

function muster() {
  // Same courtyard and march clearance as musterLayout, without loading the film.
  const count = 50000;
  const layout = packFormation({ count, width: 295, front: 28, depth: 355 - 28,
    filmCompact: true, fullCircle: false }, 12.5 * MARCH_SPEED);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([
    -.27,0,.16, .27,0,.16, .27,0,-.16, -.27,0,-.16,
    -.38,1.5,.2, .38,1.5,.2, .38,1.5,-.2, -.38,1.5,-.2, 0,2.01,-.08,
  ], 3));
  geo.setIndex([0,1,4, 4,1,5, 1,2,5, 5,2,6, 2,3,6, 6,3,7, 3,0,7, 7,0,4,
    4,5,8, 5,6,8, 6,7,8, 7,4,8]);
  geo.scale(KM, KM, KM);
  geo.computeVertexNormals();
  const ranks = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading:true }), count);
  const matrix = new THREE.Matrix4();
  const steel = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const { x, z } = formationAnchor(layout, i);
    const variation = Math.sin(i*73.7);
    ranks.setColorAt(i,steel.setHex(i%7 === 0 ? 0x80797a : 0x3f3a3b).multiplyScalar(1+.34*variation));
    matrix.makeScale(1,1+.073*variation,1);
    ranks.setMatrixAt(i, matrix.setPosition(x * KM, 0, z * KM));
  }
  // The compact layout fits this envelope. Avoid traversing every matrix for culling.
  ranks.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, .19), .23);
  return ranks;
}

function ironworks(vents) {
  // Loft coloured contours into a single opaque mesh, including the road surfaces.
  const xyz = [], rgb = [], indices = [];
  const tint = new THREE.Color();
  function point(x, y, z, hex, light = 1) {
    tint.setHex(hex).multiplyScalar(light).toArray(rgb, rgb.length);
    return xyz.push(x * KM, y * KM, z * KM) / 3 - 1;
  }
  function join(a, b) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      indices.push(a[i], a[j], b[i], b[i], a[j], b[j]);
    }
  }
  function cap(loop, centre) {
    loop.forEach((v, i) => indices.push(v, loop[(i + 1) % loop.length], centre));
  }
  function circle(x, z, r, y, color, n = 8) {
    return Array.from({length: n}, (_, i) => {
      const t = TAU * i / n;
      return point(x + r * Math.sin(t), y, z + r * Math.cos(t), color);
    });
  }
  function rect(x, z, angle, w, d, y, color) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return [[-w,d], [w,d], [w,-d], [-w,-d]].map(([u,v]) =>
      point(x + u*c + v*s, y, z + v*c - u*s, color));
  }
  function lid(q) {
    indices.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }

  // Standards and signal fires are visible above the ranks at atlas scale.
  for (let row=0; row<6; row++) for (let file=-3; file<=3; file++) {
    const x=file*42+4*Math.sin(row+file), z=49+row*53;
    const h=8+1.4*Math.cos(row+file);
    join(circle(x,z,.28,0,0x201e1e,4),circle(x,z,.17,h,0x4b4343,4));
    if ((row+file)%2) {
      const low=circle(x,z,.67,h,0xcf4d0a,6);
      cap(low,point(x+.39,h+1.87,z,0xffcd62,3));
    } else {
      const flag=(u,v)=>point(x+u,h+v,z+Math.sin(u*1.24)*.53,0x842f24,.9+.29*Math.cos(u*1.24));
      for(let k=0;k<5;k++) {
        const a=flag(k,-.2), b=flag(k,-3.4+k*.22);
        const c=flag(k+1,-.2), d=flag(k+1,-3.4+(k+1)*.22);
        indices.push(a,b,c,c,b,d);
      }
    }
  }

  // The southern road meets the rear ranks. Its two neighbours resume at
  // the flanks, so the paving never cuts across the companies.
  const ash = 0x897764, curb = 0x51483f;
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    const start = i === 0 ? 342 : i === 1 || i === 7 ? 211 : 32;
    const end = i === 0 ? 579.5 : 565;
    const r = (start + end) / 2, w = i === 0 ? 10 : 5;
    const road = (width, y, color) => rect(r*Math.sin(a), r*Math.cos(a), a, width, r-start, y, color);
    const paving = road(w, .48, ash);
    join(road(w+3, .1, curb), paving);
    lid(paving);
  }
  for (const [r, w, y] of [[508, 6, .75], [30, 3, .55]]) {
    join(circle(0, 0, r+w, y, ash, 128), circle(0, 0, r-w, y, ash, 128));
  }

  // Layer the lip above the uncut atlas floor. The dark throat falls away
  // to a narrow hot seam following the bend of each individual fissure.
  for (const pit of CAVERN_PITS) {
    const rim = (u, y, color, rough = 0) => Array.from({length: 40}, (_, i) => {
      const { wx, wz } = pitParamToWorldJS(pit, -TAU * i / 40, u);
      const crag = Math.sin(i * 13.7 + pit.seed);
      return point(wx, y + rough * crag, wz, color, 1 + crag * .28);
    });
    const lip = rim(1, 8, 0x57473b, 3);
    const throat = rim(.8, 1.1, 0x170f10);
    const ember = rim(.31, .85, 0xa33011);
    join(rim(1.48, .16, 0x392f29), lip);
    join(lip, throat);
    join(throat, ember);
    const { wx, wz } = pitParamToWorldJS(pit, 0, 0);
    cap(ember, point(wx, .9, wz, 0xff9c32, 2.5));
  }
  for (const { x, z, r, h, yaw } of computeSpoilHeapFootprints()) {
    cap(circle(x, z, r, .14, 0x433a33), point(x + r*.3*Math.cos(yaw), h, z + r*.3*Math.sin(yaw), 0x736155));
  }

  // Stagger the rooflines along the causeways, with kilns and flared stacks
  // on the yard side. Reserve the central parade ground and the gate axis.
  function foundry(x, z, a, seed) {
    const d = 15 + seed % 10, h = 9 + seed % 6;
    const base = rect(x, z, a, 10, d, 0, 0x302b28);
    const eaves = rect(x, z, a, 10, d, h, 0x746052);
    const ridge = rect(x, z, a, .8, d, h+6, seed % 2 ? 0x423c39 : 0x533e33);
    join(base, eaves);
    join(eaves, ridge);
    lid(ridge);
    if (seed % 3 === 0) return;
    const sx = x + 13*Math.cos(a), sz = z - 13*Math.sin(a);
    const top = h + 13 + seed % 15;
    vents.push([sx, top, sz]);
    const neck = circle(sx, sz, 3.3, top-3, 0x302b29);
    const rim = circle(sx, sz, 4.6, top, 0x59493c);
    join(circle(sx, sz, 7, 0, 0x564438), neck);
    join(neck, rim);
    cap(rim, point(sx, top, sz, 0xff6619, 2));
  }
  for (let i = 1; i < 8; i++) {
    const a = i * TAU / 8;
    for (const side of [-1, 1]) for (let j = 0; j < 6; j++) {
      const seed = (i * 47 + j * 31 + side * 13) % 97;
      if (seed % 5 === 0) continue;
      const r = 106 + j * 65 + seed % 18, offset = side * (27 + seed % 9);
      const x = r*Math.sin(a) + offset*Math.cos(a), z = r*Math.cos(a) - offset*Math.sin(a);
      if (z > 0 && Math.abs(x) < 185) continue;
      if (CAVERN_PITS.some(p => Math.hypot(x-p.x, z-p.z) < p.rx * 1.5 + 27)) continue;
      foundry(x, z, a + (side < 0 ? Math.PI : 0), seed);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true, flatShading: true, roughness: 1}));
}

export function dressBasin(root) {
  const vents = [];
  root.add(ironworks(vents), muster());
  return vents;
}
