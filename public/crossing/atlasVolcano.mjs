// Atlas distances, including the height of the vent, are in kilometres.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { sample } from './atlasTerrain.mjs';

const { cameraPosition, cos, dot, float, fract, instancedBufferAttribute, length, mix,
  sin, smoothstep, texture, uniform, uv, varying, vec2, vec3, vec4 } = THREE.TSL;
const X = 620, Z = 259;

// A seamless tile shared by the ash and the pool. Two independent turbulence
// channels bend the edges of the cooling plates stored in the blue channel.
function turbulence() {
  const n = 128, data = new Uint8Array(n * n * 4);
  let seed = 7361;
  const grid = Float32Array.from({length: n*n}, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const curve = x => x*x*(3-2*x);
  const lerp = (a,b,t) => a + (b-a)*t;
  function noise(x, y, size, offset) {
    const u = x*size/n, v = y*size/n, i = u|0, j = v|0;
    const a = j*n, b = ((j+1)%size)*n, k = (i+1)%size;
    const f = curve(u-i);
    return lerp(lerp(grid[a+i+offset], grid[a+k+offset], f),
      lerp(grid[b+i+offset], grid[b+k+offset], f), curve(v-j));
  }
  for (let y=0, p=0; y<n; y++) for (let x=0; x<n; x++, p+=4) {
    let r=0, g=0, w=.44;
    for (let s=4; s<=64; s*=2, w*=.6) {
      r += noise(x,y,s,0)*w;
      g += noise(x,y,s,64)*w;
    }
    const u=x/16, v=y/16;
    let first=4, second=4;
    for (let j=(v|0)-1; j<=(v|0)+1; j++) for (let i=(u|0)-1; i<=(u|0)+1; i++) {
      const k = ((j&7)*8+(i&7))*2;
      const dx = i+.12+.76*grid[k]-u, dy = j+.12+.76*grid[k+1]-v;
      const d = dx*dx+dy*dy;
      if (d < first) { second=first; first=d; }
      else if (d < second) second=d;
    }
    data[p]=r*250;
    data[p+1]=g*250;
    data[p+2]=Math.min(255, (Math.sqrt(second)-Math.sqrt(first))*420);
    data[p+3]=255;
  }
  const field = new THREE.DataTexture(data,n,n);
  field.wrapS = field.wrapT = THREE.RepeatWrapping;
  field.magFilter = THREE.LinearFilter;
  field.minFilter = THREE.LinearMipmapLinearFilter;
  field.generateMipmaps = field.needsUpdate = true;
  return field;
}

function pool(field, clock, fade, floor) {
  const mat = new THREE.MeshBasicNodeMaterial({transparent:true, fog:false});
  // The orbit pivot is on the bare floor. Keep the surface under the eye
  // even when the viewer descends into the vent at minimum orbit distance.
  const level = cameraPosition.y.sub(floor+.006).clamp(.006,.105);
  const { positionLocal } = THREE.TSL;
  mat.positionNode = positionLocal.add(vec3(0,level,0));
  const p = uv().sub(.5);
  const flow = vec2(clock.mul(.009),clock.mul(-.006));
  const curl = texture(field,p.mul(.91).add(flow)).rg.sub(.5);
  const q = p.add(curl.mul(.16));
  const rock = texture(field,q.mul(1.36).sub(flow.mul(.56)));
  const boil = texture(field,q.mul(3.7).add(flow.mul(2.6)));
  const cracks = smoothstep(.035,.22,rock.b.add(boil.g.sub(.5).mul(.3))).oneMinus();
  const melt = smoothstep(.35,.64,rock.r.add(boil.r.sub(.5).mul(.65)));
  const heat = melt.max(cracks).mul(boil.g.mul(.45).add(.77));
  const lava = mix(vec3(.065,.008,.004),vec3(1.55,.073,.002),smoothstep(.04,.61,heat))
    .add(vec3(.72,.55,.045).mul(smoothstep(.62,1.14,heat)));
  mat.colorNode = vec4(lava,fade);
  // The disc extends beneath the walls. Their depth defines the shoreline.
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(.47,48).rotateX(-Math.PI/2),mat);
  mesh.position.set(X,floor,Z);
  mesh.renderOrder = -1;
  return mesh;
}

function updraft(field, clock, fade, floor, sparks) {
  const count = sparks ? 64 : 48;
  const seeds = new Float32Array(count*4);
  for (let i=0; i<count; i++) {
    seeds.set([i/count, i*2.399963, (i*.754878+.31)%1, (i*.56984+.17)%1],i*4);
  }
  const s = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds,4));
  const age = fract(clock.mul(sparks ? .32 : .049).add(s.x));
  const roll = s.y.add(age.mul(s.z.mul(8).sub(4)));
  const radial = vec2(cos(roll),sin(roll));
  const h = sparks ? age.mul(float(1.6).sub(age)).mul(s.w.add(.65))
    : age.mul(float(3.45).sub(age.mul(1.06))).mul(s.z.mul(.21).add(.89));
  // A buoyant core turns downwind as it slows. Peripheral eddies draw
  // fresh air inward at the throat, then peel away along the shear layer.
  const bend = age.mul(age);
  const gust = age.mul(11).sub(clock.mul(.43));
  const spread = sparks ? age.mul(.24).add(.08)
    : bend.mul(.69).add(.12).sub(smoothstep(0,.14,age).mul(.065));
  const drift = vec2(3.85,1.48).mul(bend).mul(sparks ? .09 : 1)
    .add(vec2(sin(gust),cos(gust.mul(.81))).mul(age).mul(sparks ? .04 : .22))
    .add(radial.mul(spread).mul(s.w.add(.25)));
  const world = vec3(drift.x.add(X),h.add(floor+.065),drift.y.add(Z));
  const width = sparks ? s.z.mul(.009).add(.003)
    : age.mul(1.94).add(.34).mul(s.w.mul(.49).add(.79));
  const away = smoothstep(width.mul(.42),width.mul(.95),length(world.sub(cameraPosition)));
  const size = width.mul(away);
  const mat = new THREE.SpriteNodeMaterial({
    transparent:true, depthWrite:false, fog:false,
    blending:sparks ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  mat.positionNode = world;
  mat.scaleNode = vec2(size,size.mul(sparks ? 1.85 : 1.13));
  mat.rotationNode = sparks ? age.mul(-.65) : roll;
  const strength = varying(smoothstep(0,.035,age).mul(smoothstep(.49,1,age).oneMinus()).mul(away).mul(fade));
  const p = uv().sub(.5);
  const r2 = dot(p,p);
  if (sparks) {
    mat.colorNode = vec4(vec3(2.3,.53,.048),strength.mul(smoothstep(0,.18,r2).oneMinus()));
  } else {
    const offset = varying(vec2(s.z,s.w).add(vec2(age.mul(.24),age.mul(-.36))));
    const swirl = texture(field,p.mul(.68).add(offset)).rg.sub(.5);
    const grain = texture(field,p.mul(1.82).add(swirl.mul(.36)).sub(offset)).r;
    const density = swirl.x.add(grain.sub(.5).mul(.58)).sub(r2.mul(2.6));
    // Zero before the apothem of the octagon, including after distortion.
    const mask = smoothstep(-.42,.105,density).mul(smoothstep(.11,.205,r2).oneMinus());
    const fire = varying(smoothstep(.12,1.02,h).oneMinus().mul(sin(clock.mul(3.1).add(s.y)).mul(.17).add(.83)));
    const edge = smoothstep(-.23,.24,swirl.y.add(grain.sub(.5).mul(.44)));
    const soot = mix(vec3(.014,.011,.016),vec3(.128,.102,.104),edge);
    const glow = vec3(1.25,.151,.012).mul(fire.mul(fire)).mul(edge.add(.26));
    mat.colorNode = vec4(soot.add(glow),mask.mul(strength).mul(.56));
  }
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(.5,8),mat);
  mesh.count = count;
  mesh.frustumCulled = false;
  mesh.renderOrder = sparks ? 3 : 2;
  return mesh;
}

export function createVolcano(scene,clock) {
  const fade = uniform(0);
  let root, field, light;
  function update(x,z,range) {
    const d = Math.hypot(x-X,z-Z);
    const radius = Math.min(80,range*1.6+6);
    const visible = range < 80 && d < radius;
    if (root) root.visible = visible;
    if (!visible) return;
    if (!root) {
      const floor = sample(X,Z,{}).y;
      field = turbulence();
      root = new THREE.Group();
      root.name = 'Mount Doom';
      light = new THREE.PointLight(0xff490d,1,.84,2);
      light.position.set(X,floor+.32,Z);
      root.add(pool(field,clock,fade,floor),updraft(field,clock,fade,floor,false),
        updraft(field,clock,fade,floor,true),light);
      scene.add(root);
    }
    const smooth = THREE.MathUtils.smoothstep;
    fade.value = (1-smooth(range,62,80))*(1-smooth(d,radius*.8,radius));
    light.intensity = .66*fade.value;
  }
  function dispose() {
    if (!root) return;
    root.removeFromParent();
    for (const child of root.children) {
      child.geometry?.dispose();
      child.material?.dispose();
    }
    field.dispose();
    light.dispose();
    root = field = light = null;
  }
  return {update,dispose};
}
