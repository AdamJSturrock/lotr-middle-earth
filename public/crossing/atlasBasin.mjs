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

function ironworks(vents, time) {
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

  const { sin, cos, PI, abs } = Math;
  const basalt = 0x45484d, flint = 0x5e605f, iron = 0x282830, oak = 0x564033, fire = 0xff711d;
  function block(x,z,y,w,d,h,col,a=0,batter=1) {
    const top = rect(x,z,a,w*batter/2,d*batter/2,y+h,col);
    join(rect(x,z,a,w/2,d/2,y,col), top);
    lid(top);
  }
  function face(a,b,c,d) {
    indices.push(a,b,c,a,c,d);
  }
  // The ring follows the flight basin. The roads, pits and southern
  // tunnel are in the same metre coordinates as the front ranks.
  const segments = 288, gap = .019, arc = (TAU-2*gap)/segments;
  const polar = (a,r,y,col,light) => point(sin(a)*r,y,cos(a)*r,col,light);
  const wall = [
    [568,-3,.36], [571,8,.54], [573,23,.69], [573,25,.95],
    [572,26,.88], [572,28,1.2], [587,28,1.04], [587,26,.75],
    [586,25,.51], [589,16,.95], [598,4,.64], [600,-2,.35],
  ];
  let prev;
  for (let i=0; i<=segments; ++i) {
    const a = gap+i*arc;
    const lift = (1-cos(a))*(3+2*sin(13*a)+sin(41*a));
    const edges = wall.map(([r,y,shade]) => polar(a,r,y+lift*Math.max(0,y/28),
      basalt,shade*(.95+.09*sin(i*51))));
    if (prev) for (let j=1; j<edges.length; j++)
      face(prev[j-1],prev[j],edges[j],edges[j-1]);
    prev = edges;
    if (i===segments) continue;
    const mid = a+arc*.5;
    // Coping, scuppers, and alternating toothed capstones on the walk.
    const at = (r,y,w,d,h,col,batter) =>
      block(r*sin(mid),r*cos(mid),y,w,d,h,col,mid,batter);
    at(585,26+lift,12.81,3.7,3.4,flint);
    at(585,29+lift,6.1,3.2,2.5+.49*sin(i*17),basalt,.9);
    at(572,27+lift,12.49,1.2,2.4,flint);
    const r = 592+2*sin(i*5);
    at(r,0,10,16,10+3*sin(i*9),basalt,.33);
    if (i%4===0) {
      at(570,8,5,3,8,iron);
      at(568.4,9,1.4,.28,5,fire);
    }
    if (i%6!==2 || i<3 || i>segments-4) continue;
    // Slender fins alternate with wider, galleried watchtowers.
    const tall = i%18===2;
    const h = 34+lift+(tall ? 9 : 1)+2*sin(i);
    const w = tall ? 23 : 14;
    at(584,-2,w+11,42,h+2,basalt,.62);
    at(584,h-4,w+1,29,2,flint);
    at(584,h-1,w,28,2,flint);
    for (const side of [-1,1]) {
      for(const u of [-1,0,1]) {
        const r = 584+side*13;
        const x = r*sin(mid)+u*w*.34*cos(mid), z = r*cos(mid)-u*w*.34*sin(mid);
        block(x,z,h,3.6,3.6,tall ? 6 : 3.2,basalt,mid,.67);
      }
      const r = 584+side*14;
      at(r,h-12,4,1.7,7,iron);
      at(r+side*.91,h-10,1.1,.45,4,fire);
    }
  }
  // A barrel vault with a keystone and an iron gate folded back into
  // the reveals. The passage, including the underside, is open through.
  function tunnel(z,d,r,bottom,top,colour) {
    let last;
    for (let j=0;j<=18;j++) {
      const a = j*PI/18;
      const x = r*cos(a), y = bottom+r*sin(a);
      const cross = [point(x,y,z,colour,.57),point(x,y,z+d,colour,.93),
        point(x,top,z+d,colour,1.15),point(x,top,z,colour,.94)];
      if (last) join(last,cross);
      last = cross;
    }
  }
  tunnel(563,42,10,11,31,basalt);
  for (const k of [-1,1]) {
    const x = k*22;
    block(x,584,-2,24,45,41,basalt);
    block(x,584,29,26,47,2,flint);
    block(x,584,38,26,47,3,flint);
    block(x,584,41,21,40,5,basalt,.9);
    for (const j of [-1,1]) {
      block(x+j*8.5,584,34,5.6,44,20,basalt,0,.34);
      block(x+j*7,608,-1,6,14,34,basalt,0,.55);
    }
    for (const v of [-1,1]) {
      const z = 584+v*22.6;
      for (const u of [-4,0,4]) {
        block(x+u,z,32,2,1,5,iron);
        block(x+u,z+v*.51,33,.87,.4,3,fire);
      }
      block(x,z,14,6,1.5,14,iron);
      block(x,z+v*.82,15,3,.46,11,0x7d3024);
      block(x,z+v*2,8,4,5,2,flint);
      cap(circle(x,z+v*2,1.7,10,fire),point(x+.7,14,z+v*2,fire,1.7));
    }
    block(k*9.5,591,0,1.2,10,13,oak);
    for (let j=0;j<4;j++) block(k*9.5,591,1+j*3,1.5,10,.54,iron);
  }
  for (const z of [562,605]) {
    const arch = (a,r,col) => point(r*cos(a),11+r*sin(a),z,col);
    for(let j=0;j<19;j++) {
      const a = j*PI/19, b = a+PI/19-.008;
      const outer = j===9 ? 15.4 : 13.4;
      face(arch(a,10,flint),arch(a,outer,flint),arch(b,outer,flint),arch(b,10,flint));
    }
    block(0,z,28,23,2,2,flint);
    for(let i=-2;i<=2;i++) block(i*4.5,z,30,2.5,3,3.5,basalt);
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
  const ash = 0x71685d, curb = 0x49423e;
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8;
    const start = i === 0 ? 342 : i === 1 || i === 7 ? 211 : 32;
    const end = i === 0 ? 641 : 574;
    const r = (start + end) / 2, w = i === 0 ? 10 : 5;
    const road = (width, y, color) => rect(r*Math.sin(a), r*Math.cos(a), a, width, r-start, y, color);
    const paving = road(w, .48, ash);
    join(road(w+3, .1, curb), paving);
    lid(paving);
    for (const k of [-1,1]) {
      const u = k*(w+.6);
      block(r*sin(a)+u*cos(a),r*cos(a)-u*sin(a),.35,1,end-start,.37,flint,a);
    }
    if (i===0) for (let z=360; z<641; z+=18) {
      block(0,z,.47,19,.32,.04,curb);
      if (z>552 && z<617) continue;
      for (const k of [-1,1]) {
        block(k*13,z,0,1.5,1.5,5,iron,0,.65);
        cap(circle(k*13,z,1,5,fire), point(k*13+.48,7.2,z,fire,1.5));
      }
    }
  }
  for (const [r, w, y] of [[508, 6, .75], [30, 3, .55]]) {
    join(circle(0, 0, r+w, y, ash, 128), circle(0, 0, r-w, y, ash, 128));
  }

  // Turn the broken diagonal avenues along the sides of the muster.
  for (const k of [-1,1]) {
    block(k*150,246,.07,10,209,.37,ash);
    block(k*79,347,.07,141,10,.37,ash);
  }

  // Pithead shears. Bracing, timber jibs and buckets share the same
  // bearing, with the outer legs on rock and the tackle over the pit.
  function hoist(pit,angle) {
    const {wx,wz} = pitParamToWorldJS(pit,angle,1.12);
    const a = Math.atan2(pit.x-wx,pit.z-wz);
    function beam(u,v,h,x,z,y,r,col) {
      const ring = (s,t,b) => rect(wx+s*cos(a)+t*sin(a),wz+t*cos(a)-s*sin(a),a,r,r,b,col);
      join(ring(u,v,h),ring(x,z,y));
    }
    const h = 19+7*sin(angle+pit.seed);
    for (const k of [-1,1]) {
      beam(k*5,-3,0,k*2,0,h,1.05,oak);
      beam(k*4,3,0,k*2,0,h,.84,oak);
      beam(k*5,-9,0,k*2,0,h,.49,iron);
      beam(k*4,0,9,-k*2,0,h,.39,oak);
      beam(k*2,0,h-8,0,10,h+2,.46,oak);
    }
    beam(0,-5,h-2,0,14,h+4,1.19,oak);
    beam(0,13,h+4,0,13,9,.18,iron);
    const x = wx+13*sin(a), z = wz+13*cos(a);
    join(circle(x,z,1.24,6,iron),circle(x,z,1.75,9,iron));
    cap(circle(x,z,1.6,9,fire),point(x,9.26,z,fire));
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
    for (const a of pit.portalAngles) hoist(pit,a);
    vents.push([wx,4,wz]);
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
    const part = (u,v,y,w,b,t,col) =>
      block(x+u*cos(a)+v*sin(a), z+v*cos(a)-u*sin(a), y,w,b,t,col,a);
    // Fire doors between braced brick piers. Cinder on the roof ridge
    // catches light above the shorter sheds.
    part(0,0,h+5.9,2.3,d*2+.8,.72,iron);
    for (const k of [-1,1]) {
      part(0,k*d,.2,8,1,h*.82,iron);
      part(0,k*(d+.53),.38,6,.21,h*.56,seed%3 ? fire : oak);
      for(let j=-2;j<=2;j++) {
        const v = j*d*.37;
        part(k*10,v,0,1.3,1.22,h+.28,basalt);
        if(j<2) part(k*10,v+d*.18,h*.52,.55,3.6,1.6,seed%3 ? fire : iron);
      }
    }
    if (seed % 3 === 0) return;
    const sx = x + 13*Math.cos(a), sz = z - 13*Math.sin(a);
    const top = h + 13 + seed % 15;
    vents.push([sx, top, sz]);
    const neck = circle(sx, sz, 3.3, top-3, 0x302b29);
    const rim = circle(sx, sz, 4.6, top, 0x59493c);
    join(circle(sx, sz, 7, 0, 0x564438), neck);
    join(neck, rim);
    for (const t of [.32,.69,.84]) {
      const r = 7.7-3.7*t;
      join(circle(sx,sz,r,(top-3)*t,iron),circle(sx,sz,r,(top-3)*t+1,iron));
    }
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
  const {attribute, mx_noise_float, positionLocal, smoothstep, vec3, varying} = THREE.TSL;
  const material = new THREE.MeshStandardNodeMaterial({flatShading:true,side:THREE.DoubleSide,roughness:.83});
  const c = attribute('color','vec3'), p = positionLocal.mul(1000);
  const soot = mx_noise_float(p.mul(.19)).mul(.32).add(mx_noise_float(p.mul(.82)).mul(.25));
  material.colorNode = c.mul(soot.add(1));
  const glow = varying(smoothstep(.55,1,c.r).mul(smoothstep(.01,.08,c.b).oneMinus()));
  const phase = p.x.add(p.y).add(p.z).mul(.28);
  const flicker = time.mul(6.1).add(phase).sin().mul(.19).add(1);
  material.emissiveNode = vec3(1,.185,.025).mul(glow).mul(flicker);
  return new THREE.Mesh(geo,material);
}

export function dressBasin(root, time = THREE.TSL.uniform(0)) {
  const vents = [];
  root.add(ironworks(vents, time), muster());
  return vents;
}
