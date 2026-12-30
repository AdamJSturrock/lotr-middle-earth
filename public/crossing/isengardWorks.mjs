// Industrial yards around the HD cavern mouths. The last two values are
// bearing along the ridge (degrees from +X) and clear plot radius in metres.
// Keep the full apron around each spoil heap, the eight roads, the 508 m
// ring road and the corridor from Orthanc to the south gate open.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const plots = [
  [-402,-54,3,31], [-252,-141,28,19], [-189,-112,31,32], [-127,-57,28,34],
  [-229,-307,46,31], [-193,-362,-39,23], [-146,-396,12,28], [-87,-405,9,28],
  [-49,-335,89,33], [-41,-266,87,24], [-44,-175,89,24],
  [53,-143,91,36], [96,-222,-63,29], [147,-254,-61,29], [100,-305,12,32],
  [53,-352,-89,31], [101,-420,8,37], [192,-438,23,18],
  [255,-146,-28,30], [230,-73,-15,36], [148,-57,-19,36],
  [307,-68,-7,33], [375,-56,1,33], [455,-61,-83,37],
  [436,47,88,30], [397,97,-71,28], [360,143,21,28],
  [299,153,30,22], [267,188,35,22], [218,148,30,22], [208,301,54,21],
  [-212,290,-52,25], [-226,149,-36,35], [-246,77,-15,36],
  [-316,50,-6,33], [-384,52,87,33], [-457,51,84,35],
];

const iron=0x302c2c, coal=0x201e1f, stone=0x574f46, oak=0x50392a;
const sides=[-1,1];

function workshops(south, material) {
  const positions=[], colors=[], heat=[], indices=[];
  const tint=new THREE.Color();
  let seed=south ? 613 : 897;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  for (const [cx,cz,degrees,r] of plots) {
    if ((cz>0)!==south) continue;
    const angle=degrees*Math.PI/180, c=Math.cos(angle), s=Math.sin(angle);
    function point(x,y,z,col,light,glow) {
      tint.setHex(col).multiplyScalar(light).toArray(colors,colors.length);
      heat.push(glow);
      return positions.push(cx+x*c-z*s,y,cz+x*s+z*c)/3-1;
    }
    function quad(a,b,c,d) { indices.push(a,b,c,a,c,d); }
    // Tapered shoulders for the battered footings and crooked chimney
    // caps. The top pair of edges can meet to form a pitched roof.
    function block(x,y,z,w,h,d,col,tw=w,td=d,glow=0) {
      const course=(v,a,b,light)=>[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>
        point(x+i*a/2,v,z+j*b/2,col,light,glow));
      const base=course(y,w,d,.51), top=course(y+h,tw,td,1);
      for (let j=0;j<4;j++) {
        const k=(j+1)%4;
        quad(base[j],base[k],top[k],top[j]);
      }
      quad(...top);
    }
    const w=1.43*r, d=.51*r, h=5.3+r*.113, pitch=2+r*.094;
    const wall=[0x54473e,0x52493f,0x493e38,0x585451][Math.floor(4*random())];
    const roof=[0x383034,0x382e2a,0x52453d][Math.floor(3*random())];
    const bays=Math.floor(w/5);
    const furnace=random()<.62;
    block(0,-.7,0,w+2.7,2,d+2.8,stone,w+1,d+1);
    block(0,.9,0,w,h-.9,d,wall);
    block(0,h-.36,0,w+2.1,pitch,d+2.2,roof,w-.8,.42);
    block(0,h+pitch-.4,0,w+.15,.54,.88,iron);
    // Roof lanterns vent hot air above the rafters.
    if (furnace) {
      block(0,h+pitch-1.4,0,w*.54,2.4,3.6,coal);
      for (const side of sides) {
        block(0,h+pitch+.1,side*1.81,w*.52,.59,.06,iron,undefined,undefined,.83);
      }
      block(0,h+pitch+.94,0,w*.58,.95,4.6,roof,w*.56,.32);
    }
    for (const side of sides) {
      const edge=d*.5*side;
      for (let j=0;j<=bays;j++) {
        const x=w*(j/bays-.5);
        block(x,.36,edge,1.21,h,2.68,stone,.69,.8);
        block(x,1.68,edge+side*.76,.82,3.51,.85,iron,.57,.59);
        if (j===bays) continue;
        const u=x+.5*w/bays;
        block(u,h-3.44,edge+side*.08,3.4,2.31,.28,coal);
        if (random()<.82) {
          const glow=(furnace?1.65:.74)*(.39+random());
          block(u,h-3.28,edge+side*.26,2.81,1.77,.19,iron,undefined,undefined,glow);
          block(u,h-3.35,edge+side*.4,.22,1.86,.16,iron);
        }
        block(u,h-3.64,edge+side*.38,3.53,.32,.95,stone);
      }
      // Recessed loading arches, bolted lintel and squared gate posts.
      const end=side*w*.5;
      block(end,.1,0,.4,5.8,5.4,coal);
      block(end+side*.2,.2,0,.18,4.8,4.1,furnace?iron:oak,undefined,undefined,furnace?1.64:0);
      for (const k of sides) block(end+side*.39,0,k*2.41,1.16,6,.72,oak);
      block(end+side*.41,5.14,0,1.34,.71,6.17,iron);
    }
    // The larger halls have paired tapering brick flues with black iron
    // straps and a smaller adjacent covered fuel bay.
    if (furnace || r>30) {
      const count=r>28 && furnace ? 2 : 1;
      for(let i=0;i<count;i++) {
        const x=w*(i*.22-.27), z=-d*.5-2.7;
        const top=h+9+random()*13;
        block(x,-.6,z,6,6.2,5.9,stone,5,5);
        block(x,5,z,4.8,top-5,4.8,wall,3.2,3.2);
        for (const f of [.25,.63,.96]) {
          const a=5.1-1.6*f;
          block(x,5+(top-5)*f,z,a,.42,a,iron);
        }
        block(x,top,z,4.1,.68,4.1,iron);
        block(x,top+.68,z,2.9,.08,2.9,coal,undefined,undefined,furnace?1.45:0);
      }
    }
    const u=w*.22, v=d*.5+3.42;
    block(u,-.33,v,w*.32,4,5.6,oak);
    block(u,3.67,v,w*.35,1.49,6.21,iron,w*.33,.27);
    for(let j=0;j<5;j++) {
      const x=-w*.31+j*1.66;
      block(x,-.2,v,1.53,1.37+random()*1.46,4.3,j%2?oak:iron);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute('heat',new THREE.Float32BufferAttribute(heat,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,material);
  mesh.name=south?'Southern ironworks':'Northern ironworks';
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}

export function createWorks(clock=THREE.TSL.uniform(0)) {
  const group=new THREE.Group();
  group.name='Isengard forge yards';
  const {attribute,positionLocal,vec3,varying}=THREE.TSL;
  const material=new THREE.MeshStandardNodeMaterial({flatShading:true,vertexColors:true,roughness:.88});
  const phase=positionLocal.x.mul(.14).add(positionLocal.z.mul(.17));
  const pulse=phase.add(clock.mul(3.46)).sin().mul(.15).add(1);
  material.emissiveNode=vec3(1,.173,.021).mul(varying(attribute('heat','float').mul(pulse)));
  const north=workshops(false,material), south=workshops(true,material);
  group.add(north,south);
  // Scaling up the muster commandeers first the south yards and then
  // the whole ring. Keep the occupied footprint free at every count.
  group.setLayout=layout=>{
    north.visible=!layout.fullCircle;
    south.visible=!!layout.filmCompact;
  };
  return group;
}
