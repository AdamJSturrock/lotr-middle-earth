// Esgaroth, in metres above Long Lake. Every ward sits on piles, with a
// clear waterway between the lake gate and the basin at the Master's hall.
export function lakeTown({ moving, point, quad, box, lathe, registerFloor }) {
  const { sin, cos, PI, hypot, ceil } = Math;
  const oak = 0x594336, pitch = 0x352b26, ash = 0x877465, iron = 0x323338;
  const brass = 0xe8b96a, rust = 0x995331, red = 0xa23924, linen = 0xd0ba96;
  const walls = [0x8a6248,0x796252,0x947962,0x766961,0x866950,0x655952,0x7d4834,0x606c69];
  const tiles = [0x5c666a,0x4c565b,0x625853,0x6b5142,0x70574a,0x64534f,0x485b63,0x935b3d];
  const sides = [-1,1];
  let seed = 0x1263;
  const rand = () => ((seed = Math.imul(1664525,seed) + 1013904223 >>> 0) / 4294967296);
  const pick = a => a[Math.floor(rand()*a.length)];

  // A local frame for carpentry. Gable ends face local south (+z). Thin
  // applied details are separate faces so a fine window needs no solid bars.
  function frame(x,y,z,angle = 0,scale = 1) {
    const c = cos(angle), s = sin(angle);
    const knot = ([u,v,w],color,light) =>
      point(x+scale*(u*c+w*s),y+scale*v,z+scale*(w*c-u*s),color,light);
    function face(a,b,d,e,color,light = 1,top = light) {
      quad(knot(a,color,light),knot(b,color,light),knot(d,color,top),knot(e,color,top));
    }
    function block(u,v,w,width,height,depth,color) {
      box(x+scale*(u*c+w*s),z+scale*(w*c-u*s),y+v*scale,width*scale,depth*scale,height*scale,color,angle);
    }
    // Rectangular spars with a consistent cross section along all inclines.
    function spar([a,b,d],[e,f,g],width,color) {
      const dx = e-a, dy = f-b, dz = g-d, length = hypot(dx,dy,dz);
      const run = hypot(dx,dz), r = width/2;
      const ux = run ? dz/run : 1, uz = run ? -dx/run : 0;
      const vx = -dy*uz/length, vz = dy*ux/length, vy = -run/length;
      const end = (u,v,w) => [[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j]) =>
        knot([u+r*(i*ux+j*vx),v+r*j*vy,w+r*(i*uz+j*vz)],color,j>0 ? .66 : 1));
      const lo = end(a,b,d), hi = end(e,f,g);
      for (let i=0; i<4; i++) quad(lo[i],lo[(i+1)%4],hi[(i+1)%4],hi[i]);
      quad(...hi);
    }
    return { face, block, spar };
  }

  const { face, spar } = frame(0,0,0);
  const deck = 3.1;
  const floors = [];
  function quay(x,z,w,d,step = .53) {
    floors.push({x,z,w:w/2,d:d/2});
    box(x,z,deck-.56,w,d,.52,pitch);
    const n = ceil(d/step);
    for (let i=0; i<n; i++) {
      const v = z-d/2+i*d/n, b = v+d/n-.026;
      const r = w/2+.13*rand();
      face([x-r,deck,b],[x+r,deck,b],[x+r,deck,v],[x-r,deck,v],ash,.63+.4*rand());
    }
    const bays = ceil(w/7);
    for (const k of sides) {
      const v = z+k*(d/2-.43);
      box(x,v,deck-.98,w,.48,.56,oak);
      for (let i=0; i<=bays; i++) {
        const u = x+(i/bays-.5)*(w-.87);
        box(u,v,-1.8,.51,.51,deck+1.8+rand()*.92,oak);
        if (i) {
          const b = u-(w-.87)/bays;
          face([u,.18,v],[u,.5,v],[b,deck-.36,v],[b,deck-.68,v],pitch);
        }
      }
    }
  }

  // Uneven courses turn up at the ridge and sag between the purlins.
  // Change the rake on each dwelling. Break up the fields of grey shingles
  // with individual repairs of copper, faded timber and bleached felt.
  function roof(f,w,d,h,rise,color,rich = false) {
    const {face,block,spar} = f;
    const e = w/2+.66, z = d/2+.81, courses = rich ? 13 : 8;
    const peak = h+rise, lean = rich ? 0 : rand()*.96-.48;
    function edge(k,t,v) {
      return [k*e*(1-t)+lean*t, h-.54+(rise+.54)*t-.43*sin(t*PI)+.22*(v/z)**2, v];
    }
    for (const k of sides) {
      for (let i=0; i<courses; i++) {
        const t = i/courses, b = (i+1)/courses;
        const split = rand() < .4 ? (rand()-.5)*z*1.57 : z;
        const a = edge(k,t,-z), q = edge(k,t,split), c = edge(k,b,split), end = edge(k,b,-z);
        const light = .83+.34*rand();
        face(a,q,c,end,color,light,.77*light);
        if (split < z) face(q,edge(k,t,z),edge(k,b,z),c,rand()<.09 ? pick(tiles) : color,.86+.28*rand(),.72);
      }
      block(k*e,h-.6,0,.28,.32,z*2+.25,oak);
      for (const side of sides) {
        spar(edge(k,0,z*side),edge(k,.5,z*side),.31,rich ? brass : ash);
        spar(edge(k,.5,z*side),edge(k,1,z*side),.31,rich ? brass : ash);
      }
      const v = k*d/2;
      face([-w/2,h-.62,v],[w/2,h-.62,v],[lean+.06,peak-.05,v],[lean-.06,peak-.05,v],rich ? red : oak,.9,.49);
      block(lean,h-.14,v,.29,rise,.42,rich ? brass : pitch);
    }
    block(lean,peak-.11,0,.38,.47,d+2.7,rich ? brass : oak);
  }

  function window(f,x,y,z,width,height,lit) {
    const {face} = f;
    const pane = (u,b,r,h,v,col) => face([x+u-r,y+b,v],[x+u+r,y+b,v],
      [x+u+r,y+b+h,v],[x+u-r,y+b+h,v],col,.76,1.18);
    const w = width/2, front = Math.sign(z);
    pane(0,0,w+.18,height+.25,z,pitch);
    pane(0,.13,w,height,z+front*.04,lit ? 0xffc470 : 0x364249);
    pane(0,.13,.052,height,z+front*.07,oak);
    pane(0,height*.61,w,.095,z+front*.08,oak);
    pane(0,-.11,w+.28,.19,z+front*.1,ash);
  }

  function dwelling(x,z,w,d,angle,tall) {
    const f = frame(x,deck,z,angle), {block,face,spar} = f;
    const stories = tall ? 3 : rand()<.21 ? 1 : 2;
    const h = 3.05*stories+rand()*.9, rise = 3.6+2.4*rand(), wall = pick(walls);
    const jet = stories>1 ? .46 : 0;
    block(0,-.1,0,w-2*jet,3.17,d-2*jet,wall);
    if (jet) block(0,3,0,w,h-3,d,wall);
    // Projecting storeys carry a timber sill and corner posts. Some windows
    // are unlit, with warmer light clustered around the market.
    for (let i=0; i<stories; i++) {
      const inset = i ? 0 : jet, v = d/2-inset, r = w/2-inset;
      const y = i*3.05;
      block(0,y,0,r*2+.24,.23,v*2+.3,pitch);
      for (const k of sides) {
        for (const u of sides) {
          const outer = u*(r+.13), b = k*(v+.14);
          face([outer,y,b],[outer-u*.34,y,b],[outer-u*.34,y+3.12,b],[outer,y+3.12,b],pitch);
          face([outer,y,b],[outer,y,b-k*.4],[outer,y+3.12,b-k*.4],[outer,y+3.12,b],pitch);
        }
        const front = k*(v+.06);
        for (const u of sides) window(f,u*r*.56,y+.94,front,1.1,1.41,rand()<.39);
        for (const u of [-1,0,1]) {
          const p = u*v*.62, a = k*(r+.035);
          face([a,y+1,p-.68],[a,y+1,p+.68],[a,y+2.42,p+.68],[a,y+2.42,p-.68],rand()<.27 ? 0xfeba62 : 0x342f2a,.68,1);
        }
        if (!i) {
          block(0,.06,front,1.64,2.42,.19,pitch);
          block(0,.08,front+.13*k,1.29,2.16,.1,pick([red,oak,0x40514f]));
        } else {
          window(f,0,y+.94,front,1.22,1.41,rand()<.35);
          for (const u of sides) {
            const a = u*r*.9, b = u*r*.7, c = front+.07*k;
            face([a,y,c],[a+u*.22,y,c],[b+u*.22,y+2.99,c],[b,y+2.99,c],pitch);
          }
        }
      }
    }
    block(0,h-.52,0,w+.45,.5,d+.45,pitch);
    roof(f,w,d,h,rise,pick(tiles));
    for (const k of sides) window(f,0,h+.23,k*(d/2+.25),1.17,1.42,rand()<.42);
    // Brick flues, iron cowls, galleries and canvas shop shades.
    const u = pick(sides)*w*.27, v = d*(rand()-.5)*.65, y = h+rise*.85+rand()*1.9;
    block(u,h+.42,v,.92,y-h-.42,1.1,pick([0x704838,0x775e50,0x725d52]));
    block(u,y-.14,v,1.16,.27,1.34,ash);
    block(u,y+.12,v,.66,.49,.75,iron);
    if (jet && rand()<.54) {
      const a = w*.37, b = d/2+1.22;
      block(0,3.08,b-.78,a*2,.27,1.68,ash);
      block(0,4.37,b,a*2,.15,.17,oak);
      for (let i=-5; i<=5; i++) {
        const p = a*i/5;
        face([p-.07,3.24,b],[p+.07,3.24,b],[p+.07,4.4,b],[p-.07,4.4,b],pitch);
      }
      for (const k of sides) spar([k*a,1.67,b-1.73],[k*a,3.21,b],.24,oak);
    } else if (rand() < .65) {
      const a = w*.36, b = d/2-jet, col = pick([linen,red,0x49716b,rust]);
      for (let i=-3;i<3;i++) face([i*a/3,2.28,b+2],[i*a/3,2.91,b],[(i+1)*a/3,2.91,b],[(i+1)*a/3,2.28,b+2],i%2 ? col : linen);
      for (const k of sides) block(k*a,0,b+2,.1,2.36,.1,pitch);
    }
  }

  // Individual crowded wharves, staggered by the canal edge. Leave
  // space for the central court, a second basin and the water gate.
  const extents = [4,7,8,9,10,9,10,9,9,8,7,5];
  for (let row=0; row<extents.length; row++) {
    const z = (row-5.5)*25;
    for (const side of sides) {
      const n = extents[row] + (side>0 && row%3===2 ? 1 : 0);
      const start = row>=4 && row<=6 ? 2 : row===11 || row===7 ? 1 : 0;
      for (let i=start; i<n; i++) {
        const x = side*(16+i*17), d = 18+rand()*4;
        quay(x,z,17,d);
        if (i===n-1 && [1,4,8,10].includes(row)) {
          if (row===4 || row===10 && side<0) belfry(x,z,16,true);
          else hoist(x,z,side*PI/2);
          continue;
        }
        const angle = (rand()-.5)*.21+(row<4 && rand()<.53 ? PI : rand()<.16 ? side*PI/2 : 0);
        dwelling(x,z+rand()-.5,10.3+rand()*3.7,d-5.3-rand()*2,angle,rand()<.28);
      }
    }
  }
  // Each island has a raised passage on both banks. The central channel
  // needs more headroom for the traders' boats.
  function footbridge(x,z,len,turn,arch) {
    floors.push({x,z,w:turn ? 1.54 : len/2,d:turn ? len/2 : 1.54,turn,arch,len});
    const {face,spar} = frame(x,deck,z,turn);
    const n = 8, rise = i => arch*sin(PI*i/n)+.07;
    for (let i=0;i<n;i++) {
      const a = (i/n-.5)*len, b = a+len/n, h = rise(i), k = rise(i+1);
      face([a,h,1.54],[b,k,1.54],[b,k,-1.54],[a,h,-1.54],ash,.77+rand()*.4);
      for (const side of sides) {
        const v = 1.45*side;
        face([a,h,v],[b,k,v],[b,k-.43,v],[a,h-.43,v],oak);
        face([a,h+1,v],[b,k+1,v],[b,k+1.18,v],[a,h+1.18,v],pitch);
        if (i%2===0) spar([a,h-.41,v],[a,h+1.24,v],.19,oak);
      }
    }
    for (const side of sides) spar([len/2,-.3,side*1.45],[len/2,1.3,side*1.45],.19,oak);
  }
  for (const side of sides) {
    for (let i=-5;i<=5;i++) {
      const v = i*25;
      footbridge(side*41.5,v,9,PI/2,.74);
      if (i!==-5) footbridge(side*75.5,v,9,PI/2,.61);
      if (i>-4 && i<5) footbridge(side*109.5,v,9,PI/2,.87);
    }
  }
  for (const z of [-112.5,-62.5,87.5]) footbridge(0,z,18,0,2.86);
  // The market court opens onto a pool with two stepped landing stages.
  quay(0,-21.5,83,50);
  for (const k of sides) {
    quay(k*33,15,17,23);
    for (let i=0; i<8; i++) {
      const x = k*(24.3-.48*i);
      box(x,23,2.55-.29*i,.53,8,.59,ash);
      floors.push({x,z:23,w:.265,d:4,y:3.14-.29*i});
    }
    footbridge(k*33,27.5,4,0.5*PI,.15);
  }

  function belfry(x,z,h,mill = false) {
    const {block,spar,face} = frame(x,deck,z);
    block(0,0,0,5.9,h-5,5.9,oak);
    for (const k of sides) {
      for (const i of sides) {
        block(k*3,0,i*3,.56,h,.56,pitch);
        spar([k*3,0,i*3],[k*4.25,h-4.9,i*4.25],.34,ash);
        spar([k*3.1,h-8,i*3.1],[k*5,h-5,i*5],.46,oak);
        block(k*4.25,h-5,i*4.25,.47,5,.47,oak);
      }
      for (let i=0; i<3; i++) {
        const y = i*(h-5)/3;
        spar([-3,y,k*3],[3,y+(h-5)/3,k*3],.34,pitch);
        spar([k*3,y,-3],[k*3,y+(h-5)/3,3],.34,pitch);
      }
    }
    block(0,h-5,0,10,.62,10,oak);
    block(0,h-4.5,0,7.5,1.27,7.5,ash);
    block(0,h-.4,0,10,.39,10,oak);
    if (!mill) lathe(x,z,deck+h,1.36,1.36,[[-3,1.12],[-2.67,1],[-2,.7],[-.38,.52]],brass,12);
    lathe(x,z,deck+h,7.7,7.7,[[0,1,.5],[1,.77],[4,.49],[5,.56],[9,.08]],0x43515a,8);
    lathe(x,z,deck+h+8,.29,.29,[[0,1],[3,.83],[3.7,0]],brass,7);
    if (!mill) {
      for (let i=0; i<6; i++) {
        const u = i*1.57, v = 2*sin(i*.89);
        face([u,h+10,v],[u+1.57,h+9.72,2*sin((i+1)*.89)],
          [u+1.57,h+8+i*.16,2*sin((i+1)*.89)],[u,h+8+i*.16,v],red,.69+.07*i);
      }
      return;
    }
    // Canvas vanes taper towards the axle and carry narrow cross slats.
    block(0,h-3,3,.8,.86,8.6,iron);
    moving('mill',x,deck+h-2.5,z+7.28,() => {
      for (let k=0;k<4;k++) {
        const a = k*PI/2+.49+x*.013;
        const blade = (r,b,v=7.28) => [r*sin(a)+b*cos(a),h-2.5+r*cos(a)-b*sin(a),v];
        spar(blade(0,0),blade(10,0),.27,oak);
        for (let i=0;i<8;i++) {
          const r = i*.86+3;
          face(blade(r,.05),blade(r+.81,.05),blade(r+.81,1.63,7.75),blade(r,1.63,7.75),linen,.72+.22*rand());
        }
      }
    });
  }

  function hoist(x,z,angle) {
    const {block,spar} = frame(x,deck,z,angle);
    block(0,0,0,.9,12,.9,oak);
    spar([0,2,0],[0,10,8],.6,pitch);
    spar([0,7,-3],[0,12,12],.74,ash);
    for (const k of sides) spar([k*3,0,0],[0,6,0],.46,oak);
    spar([0,11.74,0],[0,12.2,11.83],.14,iron);
    spar([0,12,11.7],[0,.18,11.7],.14,iron);
    block(0,-.49,11.7,.72,1,.64,iron);
    for (let j=0;j<3;j++) block(-.2,j*.8,-2.45,2.36,.81,1.87,ash);
  }

  // A long red council hall, flanking wings, upper gallery and arcaded porch.
  const hall = frame(0,deck,-22);
  hall.block(0,0,0,20,12.3,29,red);
  roof(hall,20,29,12.3,10.4,0x495862,true);
  for (const side of sides) {
    const wing = frame(side*16.5,deck,-25);
    wing.block(0,0,0,11.7,9.6,26,0x994325);
    roof(wing,11.7,26,9.6,7,0x4e6466,true);
    for (const u of [-3,0,3]) {
      wing.block(u,0,13.1,.49,10,.54,oak);
      window(wing,u+1.11,4.9,13.22,1.39,3,true);
    }
    for (const v of [-12,0,12]) {
      hall.block(side*9.94,0,v,.52,12,.66,oak);
      hall.block(side*9.94,11,v,.74,.79,.78,brass);
    }
  }
  for (let i=-4; i<=4; i++) {
    const x = i*2.21;
    hall.block(x,0,17.8,.64,6,.7,oak);
    hall.block(x,4.58,17.8,.9,.76,.98,brass);
    hall.spar([x,3.36,17.8],[x+1.18,5.52,17.8],.32,ash);
    hall.spar([x,3.36,17.8],[x-1.18,5.52,17.8],.32,ash);
    window(hall,x,7.45,14.82,1.43,3.6,true);
    hall.block(x,6.09,17.9,.17,1.31,.2,brass);
  }
  hall.block(0,5.54,16,21,.64,4.5,oak);
  hall.block(0,7.25,17.9,21,.2,.26,brass);
  hall.block(0,0,14.72,4.1,5,.7,pitch);
  for (const side of sides) {
    hall.block(side*4,11.74,15.6,1.84,3,.15,red);
    hall.spar([0,12.21,15.67],[side*6,14.82,15.67],.4,brass);
    hall.spar([0,17.31,15.67],[side*6,14.82,15.67],.4,brass);
  }
  belfry(33,15,18);
  belfry(-32,-34,16);
  // Striped awnings around the exchange. Leave a central route to the stair.
  for (const side of sides) for (let i=0; i<4; i++) {
    const f = frame(side*(8+i*6.5),deck,-.95), col = pick([red,0x2c675f,rust]);
    f.block(0,.71,0,5,.32,2.4,oak);
    for (const k of sides) {
      f.block(2.33*k,0,0,.19,3.6,.19,oak);
      for (let j=-3;j<3;j++) {
        const u = j*.95;
        f.face([u,3.58,0],[u+.95,3.58,0],[u+.95,2.48,k*2],[u,2.48,k*2],j%2 ? linen : col);
      }
    }
  }

  // Elevated gatehouse and a raised sluice grille under its covered walk.
  for (const k of sides) {
    quay(k*13.5,137.5,12,18);
    belfry(k*13.5,137.5,13);
    footbridge(k*22,137.5,6,0,.24);
    for (let i=0;i<5;i++) {
      const x = k*(8+i*1.25);
      box(x,145.96,-.55,.56,.73,11,iron);
    }
    spar([k*8,11.8,144],[k*3,15.45,144],.41,rust);
    spar([k*8,12,133],[k*3,15.45,133],.41,rust);
  }
  box(0,138,12.1,22,6.53,2.24,oak);
  for (let i=-7;i<=7;i++) {
    box(i*1.07,140,7.6,.25,.27,4.55,iron);
    box(i*1.07,141.13,14.15,.33,.34,2.6,pitch);
  }
  for (const y of [8.1,10.4,11.85]) box(0,140,y,16,.36,.27,rust);
  roof(frame(0,16.5,138,PI/2),7.2,21,0,3.5,0x664137);
  // Fenders, raised catwalks and the broken palisade protect the waterfront.
  // Posts are individually driven and darken at the waterline.
  function barrier(x,z,u,v) {
    const angle = Math.atan2(z-v,u-x), dist = hypot(x-u,z-v);
    const {block,spar} = frame(x,0,z,angle);
    const bays = ceil(dist/2.75);
    for (let i=0;i<bays;i++) {
      const a = dist*i/bays, h = 4.1+1.4*rand();
      const b = .78+rand()*.36;
      block(a,-1,.2*sin(i),b,h+1,b,oak);
      block(a,-.76,.2*sin(i),b+.12,1.3,b+.12,0x30362c);
      if (i%4===0) spar([a,h-.4,.11],[a,-.58,3],.34,pitch);
    }
    block(dist/2,1.1,0,dist,.55,.55,pitch);
    block(dist/2,3.62,0,dist,.36,.56,ash);
  }
  for (const k of sides) {
    barrier(k*16,151,k*41,151);
    barrier(k*51,151,k*74,151);
    barrier(k*84,151,k*106,143);
    barrier(k*117,139,k*147,118);
    barrier(k*147,118,k*184,76);
    barrier(k*184,76,k*193,32);
    barrier(k*193,32,k*189,-58);
    barrier(k*189,-58,k*134,-141);
    barrier(k*134,-141,k*52,-158);
    barrier(k*52,-158,k*14,-158);
    for (const a of [46,79,112]) {
      const x = k*a, z = a===112 ? 113 : 138, d = 32+8*rand();
      quay(x,z+d/2+6,5.2,d,.31);
      hoist(x,z+d+2,k*.24);
      for (let i=0;i<5;i++) {
        const v = z+d-i*2;
        lathe(x+k*1.51,v,deck,.54,.54,[[0,.86],[.64,1],[1.35,.89]],ash,8);
        box(x-k*1.5,v,deck,1.2,1.12,1.1,oak);
      }
    }
  }

  // Clinker-built sailing barges and smaller open skiffs. Lift the ends,
  // narrow the keel, then bow out the sail between the stays.
  function barge(x,z,angle,scale,cloth) {
    const {face,spar,block} = frame(x,0,z,angle,scale);
    const hull = (side,t,r,y) => [side*r*(.04+.96*(1-t*t)),y+1.32*t**4,9*t];
    for (const k of sides) {
      for (let i=-8; i<8; i++) {
        const a = i/8, b = (i+1)/8;
        for (const [r,y,s,h,col] of [
          [1.2,-.6,2.04,.5,pitch],[2.04,.5,2.43,1.04,oak],[2.43,1.04,2.6,1.56,rust],
          [2.6,1.56,2.59,1.71,ash],[2.59,1.71,2.22,.78,pitch],
        ]) face(hull(k,a,r,y),hull(k,b,r,y),hull(k,b,s,h),hull(k,a,s,h),col,.65+.35*rand());
        if (k===1) face(hull(k,a,2.23,.8),hull(k,b,2.23,.8),hull(-k,b,2.23,.8),hull(-k,a,2.23,.8),ash,.74);
      }
      spar([0,1,k*8.3],[0,3.89,k*9.84],.34,oak);
      if (k===1) for (const v of [-5,-2,2,5]) block(0,1.17,v,4.51*(1-(v/9)**2),.18,.42,oak);
    }
    if (!cloth) return;
    block(0,.49,0,.38,17.5,.38,pitch);
    for (const k of sides) {
      spar([0,17.48,0],[0,2.71,k*9.1],.076,pitch);
      spar([0,16.16,0],[k*4.7,14.91,0],.074,pitch);
      spar([0,15,0],[k*5.3,15,0],.25,oak);
    }
    const sail = (u,v) => [
      u*(5.3-.77*v),3.51+11.4*v+1.38*(1-u*u)*(1-v),
      .23+2.15*sin(PI*v)*(.98-.39*u*u)+.14*sin(PI*5*u),
    ];
    for (let i=-5;i<5;i++) {
      for (let j=0;j<6;j++) face(sail(i/5,j/6),sail((i+1)/5,j/6),
        sail((i+1)/5,(j+1)/6),sail(i/5,(j+1)/6),i%3===0 ? linen : cloth,.74+.23*rand());
    }
  }
  for (const spec of [
    [-105,167,.36,1.11,rust],[-68,171,-.4,.87,linen],[-39,183,.23,1.02,red],
    [38,162,-.13,.91,linen],[67,178,.21,1.3,0x4e6e71],[94,166,.69,.7,red],
    [-189,81,-.75,1.04,0x4e6e71],[184,101,.46,1.12,linen],[203,-42,.23,.84,rust],
    [4.3,22,.11,.55],[-2.7,44,-.07,.63],[1.38,118,.19,.53],[-5,81,-.05,.61],
    [-37,158,.14,.65],[55,167,-.18,.55],[-73,160,.28,.43],
  ]) moving('boat',spec[0],0,spec[1],() => barge(...spec));

  registerFloor?.((x,z) => {
    let y = 0;
    for (const f of floors) {
      const dx = x-f.x, dz = z-f.z;
      if (Math.abs(dx)>f.w || Math.abs(dz)>f.d) continue;
      const h = f.arch ? f.arch*cos(PI*(f.turn ? dz : dx)/f.len)+.07 : 0;
      y = Math.max(y,f.y ?? deck+h);
    }
    return y;
  });
}
