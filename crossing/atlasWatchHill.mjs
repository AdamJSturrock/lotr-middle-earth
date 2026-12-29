import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { sample } from './atlasTerrain.mjs';

const { sin, cos, hypot, abs, PI, max } = Math;

// Weather Hills. The approach follows the last broken flagstones, curling
// east where the spur falls away. Local coordinates are metres from the dial.
function track(z) {
  const u = max(0,z-46);
  return 2.1 + 9*sin(.042*u) + .0037*u*u;
}

export function watchHill(time) {
  const xyz = [], rgb = [], index = [], wind = [];
  const tint = new THREE.Color(), survey = {};
  const height = (x,z) => 1000*sample(-368+x*.001,-550+z*.001,survey).y-550;
  let seed = 1829;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function vertex(x,y,z,color,light,sway=0) {
    tint.setHex(color).multiplyScalar(light).toArray(rgb,rgb.length);
    wind.push(sway*.001);
    return xyz.push(x*.001,y*.001,z*.001)/3-1;
  }
  function stone(x,z,r,h,base,angle) {
    const phase = random()*PI, skew = .53+.37*random();
    const color = random()<.44 ? 0x565854 : 0x716f61;
    const rim = [];
    for (let i=0;i<7;i++) {
      const a=i*2*PI/7+phase;
      const u=sin(a)*r*(.7+.44*random()), v=cos(a)*r*skew;
      rim.push([u*cos(angle)+v*sin(angle),v*cos(angle)-u*sin(angle),.85+.19*random()+.17*u/r]);
    }
    let prev;
    for (const [rise,scale,shade] of [[-1.8,1.36,.36],[.43,1,.67],[.49,.88,.44],[.87,.83,.86],[1,.66,1.04]]) {
      const row = rim.map(([u,v,t])=>vertex(x+u*scale+.16*rise*r,base+h*rise*t,z+v*scale,color,shade*t));
      if (prev) for (let i=0;i<7;i++) {
        const j=(i+1)%7;
        index.push(prev[i],prev[j],row[j],prev[i],row[j],row[i]);
      }
      prev=row;
    }
    for (let i=1;i<6;i++) index.push(prev[0],prev[i],prev[i+1]);
  }
  // Group the outcrops into tilted beds, leaving the south saddle clear.
  for (let i=0;i<31;i++) {
    const a=.38+random()*5.52, r=43+random()*34;
    const mass=1.5+5*random();
    for (let j=0;j<7;j++) {
      const x=sin(a)*r+14*random()-7,z=cos(a)*r+12*random()-6;
      if (z>0 && abs(x-track(z))<8) continue;
      const width=mass*(.38+random()*.68);
      stone(x,z,width,width*(.39+random()*.57),height(x,z),.53+.22*random());
    }
  }
  let previous;
  for (let j=0;j<=162;j++) {
    const z=47+.5*j, x=track(z);
    const span=1.76+.27*sin(z*.73)+random()*.28;
    const row=[-1,0,1].map(k=>{
      const u=x+k*span;
      return vertex(u,height(u,z)+.08,z,k ? 0x746a43:0x958165,.78+.32*random());
    });
    if (previous) for (let i=0;i<2;i++)
      index.push(previous[i],row[i],row[i+1],previous[i],row[i+1],previous[i+1]);
    previous=row;
    if (j%3===0) for (const side of [-1,1]) {
      const u=x+side*(span+.48*random());
      stone(u,z,.18+.35*random(),.12+.17*random(),height(u,z),.46);
    }
  }
  // Bent seed heads share one draw with the ledges. Only their tips move.
  for (let i=0;i<2100;i++) {
    const a=random()*2*PI, r=24+random()*48, x=sin(a)*r,z=cos(a)*r;
    if (z>0 && abs(x-track(z))<(z<46?7:3.4)) continue;
    const y=height(x,z);
    const color=random()<.46?0x939450:0xa39458;
    for (let j=0;j<8;j++) {
      const u=x+1.6*random()-.8,v=z+1.6*random()-.8,h=.22+.79*random();
      const dx=.14*sin(j*2.4), dz=.14*cos(j*2.4);
      index.push(vertex(u-dx,y-.12,v-dz,color,.3),vertex(u+dx,y-.12,v+dz,color,.32),
        vertex(u+.39*h+dz,y+h,v+dx,color,1.31,.18*h));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setAttribute('sway',new THREE.Float32BufferAttribute(wind,1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardNodeMaterial({vertexColors:true,side:THREE.DoubleSide,flatShading:true});
  if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    const { positionLocal:p, attribute, vec3 } = THREE.TSL;
    const breeze = p.x.mul(180).add(p.z.mul(87)).sub(time.mul(2.78)).sin();
    mat.positionNode = p.add(vec3(breeze.mul(attribute('sway','float')),0,0));
  }
  return new THREE.Mesh(geo,mat);
}
