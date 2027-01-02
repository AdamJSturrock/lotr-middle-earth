// Flight paths and wingspans are in physical metres in both views. Each
// thermal belongs to a patch of landscape; turning the camera won't move it.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { hash, smooth } from './atlasWoodlands.mjs';
import { extraPlaces } from './atlasPlaces.mjs';

const { abs, min, max, floor, sin, cos, hypot, atan2, PI } = Math;
const tau = PI * 2;
const { attribute, positionLocal, uv, vec3, instancedBufferAttribute, varying, mx_noise_float } = THREE.TSL;
// Local watercourses cut by the settlement builders, south of each pin.
const streams = { hobbiton:80, bywater:69, frogmorton:40, combe:40, stock:40, budgeford:40 };
const pools = extraPlaces.filter(p => Object.hasOwn(streams,p.id));

// Face +Z. Span is one. A broad, slotted hand for the circling hawks, a
// swept, pointed wing and deeply forked tail for the swallows.
function bird(kind) {
  const hawk = kind === 0, swift = kind === 2;
  const positions = [], colors = [], hinges = [], indices = [];
  const tint = new THREE.Color();
  const back = hawk ? 0x523c2d : swift ? 0x253244 : 0x303338;
  const tip = hawk ? 0x2e2622 : 0x1b202a;
  function vertex(x, y, z, color, wing = 0) {
    tint.setHex(color).toArray(colors, colors.length);
    hinges.push(wing);
    return positions.push(x, y, z) / 3 - 1;
  }
  // Round breast, neck, head and a tapered bill.
  let last;
  for (const [z, radius, rise] of [[-.149,.008,0],[-.064,.035,0],[.035,.048,0],
      [.084,.031,.013],[.115,.032,.022],[.136,.019,.017],[.17,.001,.008]]) {
    const ring = [];
    for (let k = 0; k < 10; k++) {
      const a = k * tau / 10, belly = sin(a) < -.15;
      const color = z > .13 ? (hawk ? 0xbb8d41 : tip) : belly && swift ? 0xd6caa9
        : belly && hawk ? 0x9c7f5b : back;
      ring.push(vertex(radius * cos(a), rise + radius * sin(a), z, color));
    }
    if (last) for (let k = 0; k < 10; k++) {
      const next = (k + 1) % 10;
      indices.push(last[k], last[next], ring[next], last[k], ring[next], ring[k]);
    }
    last = ring;
  }
  for (const side of [-1, 1]) {
    const shoulders = [[.017,.063,-.092],[.13,.083,-.093],[.25,.087,-.066],
      [.36,swift ? .02 : .068,swift ? -.051 : -.061],[.47,swift ? -.081 : .023,swift ? -.11 : -.052]];
    let prev;
    for (const [span, front, rear] of shoulders) {
      const arch = .027 * sin(PI * span * 2), color = span > .4 ? tip : back;
      const frontEdge = vertex(side * span, arch, front, color, 1);
      const ridge = vertex(side * span, arch + .014, front * .68 + rear * .32, color, 1);
      const trailing = vertex(side * span, arch - .01, rear, color, 1);
      if (prev) {
        const [a, b, c] = prev;
        indices.push(a, b, ridge, ridge, frontEdge, a, b, c, trailing, trailing, ridge, b);
      }
      prev = [frontEdge, ridge, trailing];
    }
    const n = hawk ? 6 : swift ? 1 : 3;
    for (let k = 0; k < n; k++) {
      const p = k / n, reach = .49 + .019 * sin(PI * p);
      const a = vertex(side * .4, .009, .036 - .094 * p - (swift ? .1 : 0), tip, 1);
      const b = vertex(side * reach, .019, .039 - .131 * p - (swift ? .17 : 0), tip, 1);
      const c = vertex(side * .4, .002, .015 - .095 * p - (swift ? .1 : 0), back, 1);
      indices.push(a,b,c);
    }
    indices.push(vertex(0,0,-.078,back), vertex(side * .039,0,-.114,back),
      vertex(side * .088,.006,swift ? -.335 : -.218,tip), vertex(0,0,-.078,back),
      vertex(side * .088,.006,swift ? -.335 : -.218,tip), vertex(0,.012,swift ? -.18 : -.245,tip));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('wing', new THREE.Float32BufferAttribute(hinges,1));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicNodeMaterial({ vertexColors:true, side:THREE.DoubleSide });
  const beats = new THREE.InstancedBufferAttribute(new Float32Array(300 * 2),2);
  const angle = instancedBufferAttribute(beats);
  const elbow = angle.x.mul(attribute('wing','float'));
  const wrist = angle.y.mul(attribute('wing','float'));
  const x = positionLocal.x, span = x.abs(), arm = span.min(.25), hand = span.sub(arm);
  // The wrist lags behind the elbow. Rigid segments conserve the span.
  material.positionNode = vec3(x.sign().mul(arm.mul(elbow.cos()).add(hand.mul(wrist.cos()))),
    positionLocal.y.add(arm.mul(elbow.sin())).add(hand.mul(wrist.sin())), positionLocal.z);
  return batch(geometry, material, beats, ['Gliding raptors','Wheeling rooks','Bank swallows'][kind]);
}

// Each forewing and hindwing pivots at the thorax. The dark borders
// remain part of the silhouette when a wing folds upright.
function butterflies() {
  const points = [], colors = [], indices = [], tint = new THREE.Color();
  function vertex(x,y,z,color) {
    tint.setHex(color).toArray(colors,colors.length);
    return points.push(x,y,z)/3 - 1;
  }
  for (const side of [-1,1]) {
    for (const outline of [
      [[.03,.09],[.29,.24],[.47,.29],[.5,.2],[.45,.04],[.24,-.06],[.02,-.08]],
      [[.03,0],[.32,-.04],[.38,-.17],[.24,-.31],[.11,-.28],[.02,-.16]],
    ]) {
      const cx = .19, cz = outline[0][1] ? .072 : -.14;
      let last;
      for (const [scale,color] of [[1,0x201c23],[.84,0x282436],[.78,0x74b5d9],[.26,0x346499],[0,0x272238]]) {
        const row = outline.map(([x,z])=>vertex(side*(cx+(x-cx)*scale),0,cz+(z-cz)*scale,color));
        if (last) for (let i=0;i<row.length;i++) {
          const j = (i+1)%row.length;
          indices.push(last[i],last[j],row[i],row[i],row[j],last[j]);
        }
        last=row;
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicNodeMaterial({ vertexColors:true, side:THREE.DoubleSide });
  const flap = new THREE.InstancedBufferAttribute(new Float32Array(16),1);
  const a = instancedBufferAttribute(flap), x = positionLocal.x;
  material.positionNode = vec3(x.mul(a.cos()),x.abs().mul(a.sin()),positionLocal.z);
  return batch(geometry, material, flap, 'Woodland blues');
}

function air(mist) {
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(192), 1);
  const material = new THREE.MeshBasicNodeMaterial({ transparent:true, depthWrite:false,
    color: mist ? 0xd3e0da : 0xffe9ad, blending: mist ? THREE.NormalBlending : THREE.AdditiveBlending });
  const p = uv().sub(.5).mul(2);
  const edge = p.dot(p).oneMinus().max(0);
  const grain = mist ? mx_noise_float(vec3(p.mul(4), .2)).mul(.6).add(.65) : edge;
  material.opacityNode = varying(instancedBufferAttribute(alpha)).mul(edge.mul(edge)).mul(grain.max(0));
  return batch(new THREE.PlaneGeometry(1,1), material, alpha, mist ? 'Valley wisps' : 'Woodland pollen');
}

function batch(geometry, material, data, name) {
  const mesh = new THREE.InstancedMesh(geometry, material, data.count);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  mesh.raycast = () => {};
  return { mesh, data };
}

export function createWildlife(scene, units = 1, terrain, townFloor = () => -Infinity) {
  const metre = units === 1 ? .001 : 1;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const batches = [bird(0), bird(1), bird(2), air(true), air(false), butterflies()];
  const root = new THREE.Group();
  root.name = 'Wildlife';
  root.scale.setScalar(metre);
  for (const {mesh} of batches) root.add(mesh);
  scene.add(root);
  // Keep these flights local to the landforms, independent of how the
  // continental terrain grid falls across a settlement at either scale.
  // Bearings orient the mist behind the trees and insects in the
  // near clearing. They stay anchored to the terrain during an orbit.
  const openings = new Map([['rhosgobel',0],['bombadil',0],['forest-gate',-68],['crossroads',-26]]);
  const glades = extraPlaces.filter(p=>openings.has(p.id)).map(p=>{
    const angle = openings.get(p.id)*PI/180;
    return {x:p.x*units/metre,z:p.z*units/metre,wood:p.id==='rhosgobel'||p.id==='forest-gate',
      gate:p.id==='forest-gate', s:sin(angle), c:cos(angle), offset:p.id==='forest-gate' ? 5 : p.id==='crossroads' ? 3.8 : 9.2};
  });
  const downs = extraPlaces.find(p => p.id === 'barrow-downs');
  const hall = extraPlaces.find(p => p.id === 'beorns-house');
  const rooks = {kind:1, x:downs.x*units/metre-12, z:downs.z*units/metre-65,
    y:0, radius:36, phase:1.1, count:7};
  const swallows = {kind:2, x:hall.x*units/metre-23, z:hall.z*units/metre+22,
    y:0, radius:11, phase:4.3, count:3};
  let scratch = {};
  const eye = new THREE.Vector3(), matrix = new THREE.Matrix4();
  const rotation = new THREE.Euler(0,0,0,'YXZ'), size = new THREE.Vector3();
  const cells = new Map(), width = 230;
  let time = 0, cx, cz, ox = 0, oz = 0, dead = false;

  function ground(x,z) {
    const u = x * metre, v = z * metre;
    scratch = terrain(u,v,scratch) ?? scratch;
    return max(scratch.y, townFloor(u,v)) / metre;
  }

  function habitat(i,j) {
    const x = (i + .24 + .52 * hash(i,j,3)) * width;
    const z = (j + .24 + .52 * hash(i,j,9)) * width;
    const y = ground(x,z), forest = scratch.forest > .25;
    const paths = [];
    const east = x * metre / units, south = z * metre / units;
    if (scratch.ash > .45 || y > 3100 ||
        (east > 553 && east < 886 && south > 205 && south < 460)) return {paths};
    let water = scratch.isWater, wx = x, wz = z, wy = y;
    const radius = 57 + 36 * hash(i,j,7);
    let peak = y;
    for (let k = 0; k < 10; k++) {
      const u = x + cos(k*tau/10)*radius, v = z + sin(k*tau/10)*radius;
      const h = ground(u,v);
      peak = max(peak, h);
      if (scratch.isWater && !water) { water = true; wx = u; wz = v; wy = h; }
    }
    const seed = hash(i,j,231), phase = tau * hash(i,j,41);
    if (seed < .68) paths.push({kind:seed < .39 ? 0 : 1, x,z,
      y:peak + 47 + seed*37, radius, phase, count:seed < .39 ? 1 : 6 + floor(hash(i,j,100)*6)});
    // The village pools sit above the continental river surface.
    for (const pool of pools) {
      const u = pool.x * units / metre, v = pool.z * units / metre + streams[pool.id];
      if (floor(u/width) === i && floor(v/width) === j) {
        wx = u; wz = v; wy = ground(wx,wz); water = true;
      }
    }
    if (water) paths.push({kind:2, x:wx, z:wz, y:wy+4.3, radius:16, phase, count:4});
    return { paths, mist: (forest || water) && peak-y < 95, x:wx, y:wy, z:wz, phase };
  }

  // Use a fixed lattice, retaining shared neighbours across cell boundaries.
  function move(i,j) {
    cx=i; cz=j; ox=i*width; oz=j*width;
    root.position.set(ox*metre,0,oz*metre);
    for (const [k,cell] of cells) if (abs(cell.i-i)>2 || abs(cell.j-j)>2) cells.delete(k);
    for (let u=i-2;u<=i+2;u++) for (let v=j-2;v<=j+2;v++) {
      const key = u+','+v;
      if (!cells.has(key)) cells.set(key,{i:u,j:v,...habitat(u,v)});
    }
  }

  function fly({kind,x,y,z,radius,phase,count}) {
    const {mesh,data} = batches[kind], swift = kind === 2;
    const speed = swift ? 10 : kind === 0 ? 14 : 12;
    const omega = speed / radius * (phase < PI ? -1 : 1);
    const limit = swift ? 124 : kind === 1 ? 310 : 427;
    if (hypot(x-eye.x,y-eye.y,z-eye.z) > limit + radius + 38) return;
    for (let k = 0; k < count; k++) {
      const seed = hash(k, phase*100, 712), b = phase + seed*29;
      // The flock stretches out through the turn. Each bird has a slight
      // phase delay and trades height for speed as it rejoins its neighbours.
      const t = phase + time*omega - k*.057 + (swift ? k*1.83 + .29*sin(time*.83+b) : 0);
      const angularSpeed = omega + (swift ? .29*.83*cos(time*.83+b) : 0);
      const radiusX = radius + (seed-.5)*(swift ? 8 : 17), radiusZ = radiusX * (swift ? .58 : .79);
      const u = x + radiusX*cos(t), v = z + radiusZ*sin(t);
      const h = swift ? max(y + 1.9*sin(t*3+b), ground(u,v)+1.1)
        : y + 7*sin(t*2+phase) + 3*sin(time*.47+b) + 8*(seed-.5);
      const d = hypot(u-eye.x,h-eye.y,v-eye.z);
      if (d >= limit) continue;
      const vx = -radiusX*angularSpeed*sin(t), vz = radiusZ*angularSpeed*cos(t);
      const vy = swift ? 5.7*angularSpeed*cos(t*3+b) : 14*omega*cos(t*2+phase) + 1.41*cos(time*.47+b);
      const rate = hypot(vx,vz);
      const bank = atan2(radiusX*radiusZ*angularSpeed**3,9.81*rate);
      rotation.set(-atan2(vy,rate),atan2(vx,vz),bank+.052*sin(time*1.52+b));
      const span = (swift ? .36 : kind === 0 ? 2.32 : 1.06) * (.94+.13*seed) * smooth((limit-d)/68);
      matrix.makeRotationFromEuler(rotation).scale(size.setScalar(span)).setPosition(u-ox,h,v-oz);
      if (mesh.count >= data.count) break;
      const slot = mesh.count++;
      mesh.setMatrixAt(slot,matrix);
      const beat = b + time*tau*(swift ? 6.9+seed : kind === 0 ? 2.3 : 3.2+.52*seed);
      const effort = kind === 0 ? .44*smooth((sin(time*.62+b)-.78)*6) :
        (swift ? .86 : .71)*smooth(.91 + sin(time*1.28+b));
      data.setXY(slot,.12+effort*sin(beat),.035+effort*1.14*sin(beat-.77));
    }
  }

  function drift(camera,x,y,z,w,h,strength,index) {
    if (!(strength > .001)) return;
    const {mesh,data} = batches[index], n = mesh.count++;
    matrix.makeRotationFromQuaternion(camera.quaternion).scale(size.set(w,h,1));
    mesh.setMatrixAt(n,matrix.setPosition(x-ox,y,z-oz));
    data.setX(n,strength);
  }

  function pollen(camera) {
    // A breeze carries individual motes through shafts of light, never
    // through the camera's near plane. Their roots in space stay put.
    const i = floor(eye.x / 25), j = floor(eye.z / 25);
    for (let u=i-1;u<=i+1;u++) for (let v=j-1;v<=j+1;v++) {
      const y = ground((u+.5)*25,(v+.5)*25);
      if (!(scratch.forest >= .22)) continue;
      for (let k=0;k<20;k++) {
        const phase = hash(u,v,k+221)*tau, a = phase+time*.51;
        const x = (u+hash(u,v,k+175))*25 + sin(a)*1.7;
        const z = (v+hash(u,v,k+475))*25 + cos(a*.73);
        const h = y + 1 + hash(u,v,k+575)*29 + sin(a*1.7)*.42;
        const d = hypot(eye.x-x,eye.y-h,eye.z-z), w = .021+.025*hash(u,v,k+375);
        drift(camera,x,h,z,w,w,(.34+.2*cos(phase+a))*smooth((21-d)/11)*smooth((d-.8)/2),4);
      }
    }
  }

  function glade(camera, site) {
    const distance = hypot(eye.x-site.x, eye.z-site.z);
    if (distance>54) return;
    const {mesh,data} = batches[5];
    const {s,c,offset} = site;
    if (site.wood) {
      // A shallow, moving layer behind the canopy separates the dark
      // trunks without placing fog between the doorstep and the camera.
      for (let k=0;k<6;k++) {
        const phase = k*3.7 + time*.083;
        const u=8*k-21+sin(phase)*4, v=-14-7*sin(phase*.57);
        const x=site.x+c*u+s*v, z=site.z+c*v-s*u;
        drift(camera,x,ground(x,z)+2.8,z,27,7,(site.gate ? .095 : .23)*smooth((54-distance)/17),3);
      }
    }
    // Feed in loose pairs near the flower beds, keeping the path clear.
    for (let k=0;k<10;k++) {
      const a = time*(.71+.16*sin(k))+4.17*k, b = time*1.81+k*3.71;
      const u = (k%2 ? 1 : -1)*(3.4+1.72*sin(k*5.9))+1.1*cos(a)+.26*sin(b);
      const v = offset+1.8*cos(k*4.1)+.72*sin(a)+.23*cos(b);
      const x = site.x+c*u+s*v, z = site.z+c*v-s*u;
      const y = ground(x,z) + 1.52+.56*sin(b*.84)+.17*sin(2*b);
      const d = hypot(eye.x-x,eye.z-z,eye.y-y);
      if (d > 35) continue;
      rotation.set(.25*cos(b),atan2(-sin(a),cos(a)),.45*sin(a+b));
      const span = (.113+.015*sin(k*7))*smooth((35-d)/14);
      const slot = mesh.count++;
      mesh.setMatrixAt(slot,matrix.makeRotationFromEuler(rotation).scale(size.setScalar(span)).setPosition(x-ox,y,z-oz));
      data.setX(slot,.4+.89*sin(time*tau*(6.4+.9*cos(k))+k)*smooth(.88+sin(a*3)));
    }
  }

  function meadow(camera) {
    if (hypot(eye.x-swallows.x,eye.z-swallows.z)<185) {
      swallows.y = ground(swallows.x,swallows.z)+4.7;
      fly(swallows);
    }
    const d = hypot(eye.x-rooks.x,eye.z-rooks.z);
    if (d>405) return;
    rooks.y = ground(rooks.x,rooks.z)+28;
    fly(rooks);
    // Mist drifts in strips between mounds, behind the nearest stones.
    // Sample the walkable surface so it follows the compressed hills too.
    for (let i=0;i<8;i++) {
      const phase=i*2.7+time*.054;
      const x=rooks.x+22*(i%4-1)+10*sin(phase);
      const z=rooks.z+(i<4 ? 43 : -16)+8*cos(phase);
      const fade=smooth((d-35)/37)*smooth((310-d)/105);
      drift(camera,x,ground(x,z)+1.9,z,54,6+sin(phase),.31*fade,3);
    }
  }

  function update(camera,dt) {
    if (dead) return;
    root.visible = !reduced?.matches && !!camera?.position && !!camera.quaternion;
    if (!root.visible) return;
    eye.copy(camera.position).multiplyScalar(1/metre);
    const altitude = eye.y-ground(eye.x,eye.z);
    if (!Number.isFinite(altitude) || altitude > 740) { root.visible=false; return; }
    time += max(0,min(dt || 0,.1));
    const i=floor(eye.x/width), j=floor(eye.z/width);
    if (i!==cx || j!==cz) move(i,j);
    for (const {mesh} of batches) mesh.count=0;
    for (const cell of cells.values()) {
      for (const path of cell.paths) fly(path);
      if (!cell.mist) continue;
      const {x,y,z,phase} = cell;
      const d = hypot(eye.x-x,eye.y-y,eye.z-z);
      const haze = .144*smooth((d-31)/60)*smooth((400-d)/145);
      for (let k=0;k<3;k++) {
        const p=phase+k*2.45+time*.044;
        drift(camera,x+44*sin(p),y+7+3*cos(p*2),z+14*cos(p),
          113+23*cos(p),13+4*sin(p),haze*(.68+.31*cos(p)),3);
      }
    }
    meadow(camera);
    for (const site of glades) glade(camera,site);
    if (altitude < 52) pollen(camera);
    for (const {mesh,data} of batches) {
      mesh.visible = mesh.count>0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = data.needsUpdate = true;
    }
  }

  function dispose() {
    dead = true;
    root.removeFromParent();
    cells.clear();
    for (const {mesh} of batches) {
      mesh.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return {update,dispose};
}
