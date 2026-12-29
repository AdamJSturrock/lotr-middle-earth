// Steam, spray and chimney smoke. Each packet starts in local settlement
// metres. One batch draws every visible plume in the same projection.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { noise, hash, smooth } from './atlasWoodlands.mjs';

const { attribute, cameraWorldMatrix, positionLocal, texture, uv, varying, vec4 } = THREE.TSL;
const { sin, cos, floor, max, min, hypot } = Math;
const fract = x => x - floor(x);
const capacity = 1536;

// A broken edge and a few nested curls carry the shape as a packet spreads.
// Bake once so long views through overlapping spray need only one texture tap.
function plumeMap() {
  const side = 96, data = new Uint8Array(side * side * 4);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const x = (2*i+1)/side - 1, y = (2*j+1)/side - 1;
    const a = noise(2.6*x+11, 2.6*y-13);
    const b = noise(5.4*x+1.2*a, 5.4*y-a);
    const c = noise(13*x+b, 13*y+1.5*b);
    const edge = max(0, 1-x*x-y*y);
    const density = edge * edge * (.15 + .38*a + .63*b + .27*c);
    const k = 4 * (i+j*side);
    data[k] = data[k+1] = data[k+2] = 255;
    data[k+3] = min(255, 255*density);
  }
  const map = new THREE.DataTexture(data,side,side);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// Centre, width and lip height of the three falls in atlasRivendell.
const falls = [[-52,-84,20,105],[-38,-95,6,97],[83,-85,13,94]];
const millX = -43;
const millZ = 79+6*sin((millX-27)*.052)+12*sin(millX*.018)+4*cos(millX*.076)-16+11.35;

export function createVapour(scene, units = 1, terrain) {
  const metre = units === 1 ? .001 : 1;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const map = plumeMap();
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1,1));
  function buffer(name) {
    const data = new THREE.InstancedBufferAttribute(new Float32Array(4*capacity),4);
    data.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name,data);
    return data;
  }
  const spots = buffer('aVapourCentre'), axes = buffer('aVapourAxes'), colors = buffer('aVapourTone');
  const material = new THREE.MeshBasicNodeMaterial({ transparent:true, depthWrite:false });
  const at = attribute('aVapourCentre','vec4'), axis = attribute('aVapourAxes','vec4');
  const tint = varying(attribute('aVapourTone','vec4'));
  const offset = positionLocal.xy.mul(axis.xy);
  const right = offset.x.mul(axis.z).sub(offset.y.mul(axis.w));
  const up = offset.x.mul(axis.w).add(offset.y.mul(axis.z));
  material.positionNode = at.xyz.add(cameraWorldMatrix.mul(vec4(right,up,0,0)).xyz);
  material.colorNode = vec4(tint.rgb, tint.a.mul(texture(map,uv()).a));
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Hearth smoke and waterfall spray';
  mesh.frustumCulled = mesh.visible = false;
  mesh.scale.setScalar(metre);
  mesh.raycast = () => {};
  scene.add(mesh);

  const heights = new WeakMap(), sample = {};
  let time = 0, count = 0, dx = 0, dy = 0, dz = 0;
  const eye = new THREE.Vector3();
  function packet(x,y,z,width,height,angle,r,g,b,alpha) {
    if (count >= capacity || alpha < .002) return;
    const u=x+dx, v=y+dy, w=z+dz;
    // Dissolve a bank as the camera enters it so it can't fill the frame.
    const distance = hypot(u-eye.x,v-eye.y,w-eye.z);
    const fade = smooth((distance-.25)/max(width,height));
    if (!fade) return;
    spots.setXYZW(count,u,v,w,1);
    axes.setXYZW(count,width,height,cos(angle),sin(angle));
    colors.setXYZW(count,r,g,b,alpha*fade);
    count++;
  }

  function smoke(x,y,z,fade) {
    const seed = hash(x*10,z*10,983);
    const seconds = 9 + 4*seed, strength = .74+.19*sin(.73*time+seed*26);
    // The first metre rises almost vertically. Higher up, buoyancy falls
    // away and individual eddies move downwind with the air that made them.
    for (let k=0;k<24;k++) {
      const t = fract(time/seconds + k/24 + seed), age = seconds*t;
      const wind = time*.51-age*.42, curl = time*.83-age*1.42+seed*19;
      const drift = age * smooth(t*2.9) * (1.12 + .26*sin(wind));
      const w = .85 + 1.04*age;
      const density = smooth(age*4) * (1-t)**2 * strength;
      packet(x+drift+sin(curl)*t*1.31, y+age*(2.2-.69*t)+.55*t*cos(curl),
        z-drift*.32+t*1.47*sin(curl*1.37), w, w*.81+.94,
        k*2.4+.17*time+.31*sin(curl), .41+.26*t,.405+.27*t,.384+.31*t,
        fade*density*(.28+.06*sin(2*curl)));
    }
  }

  // Hot air lifts red dust from below the bridge. Each particle starts
  // inside the gorge, clear of the arch, in the hall's rotated metre frame.
  function chasm(fade) {
    const a = -165*Math.PI/180, c = cos(a), s = sin(a);
    for (let i=0;i<102;i++) {
      const seed=hash(i,18,51), phase=seed*18;
      const t=fract(time/(5+4*seed)+hash(i,32,15));
      const side=i%2 ? 1 : -1;
      const x=side*(4+hash(i,11,87)*28) + 1.85*sin(phase+t*5);
      const z=61+6*cos(i*6.47)+sin(phase+t*7);
      const u=x*c+z*s, v=z*c-x*s;
      if (i<26) {
        packet(u,11+t*14,v,18+7*t,11+t*3,phase+t*.38,
          .94,.158+.1*t,.044,fade*.48*smooth(t*6)*(1-t)**2);
      } else if (!reduced?.matches) {
        const w=.055+.092*seed;
        packet(u,14+t*15,v,w,w*1.8,sin(phase+5*t)*.5,
          3.4,.79,.16,fade*.98*smooth(t*5)*smooth((1-t)*2.2));
      }
    }
  }

  function cascade(x,y,z,width,lip,fade,mill) {
    const n = mill ? 14 : 36;
    // Turbulent updraft above the foot of each fall. At the mill only
    // the downstream paddle throws a low fan of droplets.
    for (let k=0;k<n;k++) {
      const seed = hash(k,x,51), phase = seed*19;
      const t = fract(time/(mill ? 1.4 : 4.8+seed) + k/n);
      const a = 4*t+phase, stretch = mill ? .17 : 1;
      const spread = (4+17*t) * stretch;
      packet(x+(seed-.5)*width+t*(6+2*sin(a))*stretch,
        y+stretch*(1+t*(10+3*cos(a))),z+stretch*(1+sin(phase)*2+t*6),
        spread,spread*.8,phase+.4*time,.72,.83,.87,
        fade*smooth(t*12)*(1-t)*(mill ? .21 : .31));
    }
    if (reduced?.matches) return;
    for (let k=0;k<(mill ? 44 : 68);k++) {
      const seed = hash(k,x,503), phase = 31*seed;
      const speed = (mill ? 4.1 : 10.3)*(.44+.56*seed);
      const t = fract(time*4.905/speed + hash(k,x,5)), age = t*speed/4.905;
      const size = (mill ? .085 : .32)*(.8+.4*cos(phase));
      packet(x+width*(hash(k,x,91)-.5)+age*speed*(mill ? .61 : .36*sin(phase)),
        y+age*(speed-4.905*age), z+age*speed*.36*cos(phase),
        size,size*(1+1.9*Math.abs(1-2*t)),sin(phase)*.42,.92,.98,1,
        fade*.92*smooth(t*16)*smooth((1-t)*7));
    }
    if (mill) return;
    // Threads of aerated water accelerate through the lower curtain.
    for (let k=0;k<17;k++) {
      const t=fract(time*.66+k/17), s=.77+.23*t;
      const seed=hash(k,x,17);
      packet(x+(seed-.5)*width*1.1,y+(lip-y)*(1-s*s),z+1.55+sin(k*19),
        1.5+seed,4+4*t,0,.81,.91,.94,.47*fade*smooth(5*t)*smooth(4*(1-t)));
    }
  }

  return {
    update(camera,dt,visibleSites) {
      mesh.visible = false;
      if (!camera?.position || !visibleSites.length) return;
      if (!reduced?.matches && Number.isFinite(dt)) time += min(.1,max(0,dt));
      count = 0;
      for (const site of visibleSites) {
        const {id,mesh:town,vents} = site;
        if (!vents?.length && id !== 'moria' && id !== 'hobbiton' && id !== 'rivendell') continue;
        const distance = camera.position.distanceTo(town.position)/metre;
        const fade = smooth((1050-distance)/375);
        if (!fade) continue;
        if (!count) {
          mesh.position.copy(town.position);
          eye.copy(camera.position).sub(mesh.position).multiplyScalar(1/metre);
        }
        dx = (town.position.x-mesh.position.x)/metre;
        dy = (town.position.y-mesh.position.y)/metre;
        dz = (town.position.z-mesh.position.z)/metre;
        if (id === 'moria') chasm(fade);
        if (vents) for (const [x,y,z] of vents) smoke(x,y,z,fade);
        if (id === 'hobbiton' && site.floorAt) {
          const h = site.floorAt(millX,millZ);
          if (Number.isFinite(h)) cascade(millX+2.1,h+.24,millZ,1.4,0,fade,true);
        }
        if (id === 'rivendell') {
          let levels = heights.get(town);
          if (!levels) {
            levels = falls.map(([x,z]) => {
              if (!terrain) return 0;
              const h = terrain(town.position.x+x*metre,town.position.z+z*metre,sample).y;
              return (h-town.position.y)/metre;
            });
            heights.set(town,levels);
          }
          for (let k=0;k<falls.length;k++) {
            const [x,z,w,lip] = falls[k];
            cascade(x,levels[k]+.6,z,w,lip,fade,false);
          }
        }
      }
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (count) for (const data of [spots,axes,colors]) {
        data.clearUpdateRanges();
        data.addUpdateRange(0,count*4);
        data.needsUpdate = true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}

// The atlas ironworks have an independent lifetime from the towns. Animate
// these stacks on the GPU so they keep smoking during a stationary orbit.
export function forgeSmoke(vents, time) {
  const { vec3, smoothstep, mix, uniform } = THREE.TSL;
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const geometry = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1,1));
  const count = 29, n = count * vents.length;
  const sources = new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
  const phases = new THREE.InstancedBufferAttribute(new Float32Array(n*3),3);
  vents.forEach(([x,y,z],i) => {
    const seed = hash(i,11,103);
    for (let k=0;k<count;k++) {
      const slot = i*count+k;
      sources.setXYZW(slot,x,y,z,seed);
      phases.setXYZ(slot,k/count+seed,hash(k,i,24)*6.28,hash(k,i,26));
    }
  });
  geometry.setAttribute('aStack',sources);
  geometry.setAttribute('aDraught',phases);
  geometry.instanceCount = n;
  const map = plumeMap(), clock = uniform(0);
  const material = new THREE.MeshBasicNodeMaterial({ transparent:true, depthWrite:false });
  material.addEventListener('dispose', () => map.dispose());
  const source = attribute('aStack','vec4'), phase = attribute('aDraught','vec3');
  const age = phase.x.add(clock.div(source.w.mul(5).add(14))).fract();
  const curl = clock.mul(.57).sub(age.mul(10)).add(source.w.mul(22));
  const gust = clock.mul(.32).sub(age.mul(4)).sin().mul(14).add(102);
  // The hot column rises vertically, then bends east across the yards.
  const drift = age.mul(smoothstep(0,.64,age)).mul(gust);
  const rise = age.mul(source.w.mul(44).add(133).sub(age.mul(41)));
  const centre = source.xyz.add(vec3(
    drift.add(curl.sin().mul(age).mul(8)),
    rise.add(curl.cos().mul(age).mul(4)),
    drift.mul(-.34).add(curl.mul(1.43).sin().mul(age).mul(10))));
  const size = age.mul(54).add(12).mul(phase.z.mul(.28).add(.88));
  const angle = phase.y.add(clock.mul(.18));
  const sx = positionLocal.x.mul(size), sy = positionLocal.y.mul(size.add(6));
  const u = sx.mul(angle.cos()).sub(sy.mul(angle.sin()));
  const v = sx.mul(angle.sin()).add(sy.mul(angle.cos()));
  material.positionNode = centre.add(cameraWorldMatrix.mul(vec4(u,v,0,0)).xyz).mul(.001);
  const soot = mix(vec3(.044,.037,.034),vec3(.23,.235,.236),smoothstep(.1,.9,age));
  const heat = smoothstep(0,.085,age).oneMinus().mul(vec3(.38,.089,.012));
  const alpha = age.oneMinus().pow(1.65).mul(smoothstep(0,.046,age))
    .mul(curl.sin().mul(.06).add(.39));
  const tone = varying(vec4(soot.add(heat),alpha));
  material.colorNode = vec4(tone.rgb,tone.a.mul(texture(map,uv()).a));
  const smoke = new THREE.Mesh(geometry,material);
  smoke.name = 'Isengard furnace smoke';
  smoke.frustumCulled = false;
  smoke.raycast = () => {};
  smoke.onBeforeRender = () => { if (!reduced?.matches) clock.value = time.value; };
  return smoke;
}
