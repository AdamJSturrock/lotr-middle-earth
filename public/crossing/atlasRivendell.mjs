// The valley, measured in metres around the atlas pin. A single batch
// contains both the inhabited ledges and the broken faces beneath them.
const { sin, cos, PI, abs, sqrt, max, min, hypot } = Math;
const ivory = 0xe9dab6, stone = 0xc3ae87, cedar = 0x75432d, walnut = 0x432824;
const bronze = 0xab733f, gilt = 0xf2bc63, slate = 0x426663, copper = 0x668677;
const moss = 0x52623a, silver = 0xc0e0e2;
const autumn = [0xc57620, 0xeeaf36, 0x804322, 0x908331, 0x346044, 0xce521b];
const sides = [-1, 1];

export function rivendell({ ground, registerFloor, box, lathe, tree, copse, point, quad }) {
  let seed = 117;
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  // Retain the upper envelope of the cliffs for walking. Query just the
  // triangles in the local eight-metre cell, even at an overhang.
  const cliffs = new Map(), floors = [];
  function addFace([x,y,z],b,c) {
    const u = b[0]-x, v = b[2]-z, p = c[0]-x, q = c[2]-z, det = u*q-v*p;
    if (abs(det)<1e-8) return;
    const face = [x,z,y,u/det,v/det,p/det,q/det,b[1]-y,c[1]-y];
    for (let i=Math.floor(min(x,b[0],c[0])/8);i<=Math.floor(max(x,b[0],c[0])/8);i++) {
      for (let j=Math.floor(min(z,b[2],c[2])/8);j<=Math.floor(max(z,b[2],c[2])/8);j++) {
        const key = i+128*j;
        if (!cliffs.has(key)) cliffs.set(key,[]);
        cliffs.get(key).push(face);
      }
    }
  }
  registerFloor?.((x,z)=>{
    if (abs(x)>320 || abs(z)>250) return -Infinity;
    let height = -Infinity;
    const faces = cliffs.get(Math.floor(x/8)+128*Math.floor(z/8));
    if (faces) for (const [a,b,y,u,v,p,q,m,n] of faces) {
      const s = (x-a)*q-(z-b)*p, t = (z-b)*u-(x-a)*v;
      if (s>=0 && t>=0 && s+t<=1) height = max(height,y+s*m+t*n);
    }
    for (const floor of floors) height = max(height,floor(x,z));
    return height;
  });
  // For each surface the curve gives point() arguments in world axes.
  function sheet(nx, ny, curve, walkable = false) {
    let prev, last;
    for (let j = 0; j <= ny; j++) {
      const row = [], coords = [];
      for (let i = 0; i <= nx; i++) {
        const p = curve(i/nx,j/ny,i,j);
        row.push(point(...p));
        if (walkable && registerFloor) {
          coords.push(p);
          if (i && last) {
            addFace(last[i-1],last[i],p);
            addFace(last[i-1],p,coords[i-1]);
          }
        }
        if (i && prev) quad(prev[i-1],prev[i],row[i],row[i-1]);
      }
      prev = row;
      last = coords;
    }
  }

  // A four-sided moulding follows a curved spine. Parallel transport of
  // the lateral axis avoids twisting the fillets as a branch turns up.
  function rib(n, path, r, color) {
    let a = path(0), b = path(1/n), across, row;
    for (let i = 0; i <= n; i++) {
      const p = i ? b : a;
      if (i < n) b = path((i+1)/n);
      const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2];
      const length = hypot(dx,dy,dz);
      if (!length) continue;
      const x = dx/length, y = dy/length, z = dz/length;
      const [u,v,w] = across ?? (abs(z) < .85 ? [0,0,1] : [1,0,0]);
      const h = x*u+y*v+z*w;
      const scale = 1/sqrt(max(1e-8,1-h*h));
      const l = (u-x*h)*scale, m = (v-y*h)*scale, o = (w-z*h)*scale;
      across = [l,m,o];
      const width = r*(p[3] ?? 1);
      const next = [1,-1].flatMap(sign => [1,-1].map(f => {
        const s = sign*width, t = sign*f*width;
        return point(p[0]+s*l+t*(y*o-z*m),p[1]+s*m+t*(z*l-x*o),
          p[2]+s*o+t*(x*m-y*l),color, .88+.09*f);
      }));
      if (row) for (let k=0; k<4; k++) quad(row[k],row[(k+1)%4],next[(k+1)%4],next[k]);
      row = next;
      a = p;
    }
  }

  // Granite outcrops. Successive ledges share the same fracture lines.
  // Change the grain from dark wet stone to moss at every exposed lip.
  function outcrop(x,z,w,d,top,n=19) {
    const foot = min(ground(x,z)-7, -6);
    const ridges = Array.from({length:n}, () => .82 + .27*random());
    const levels = [[0,1.26,.45],[.26,1.09,.66],[.31,1.05,.87],[.36,.95,.62],
      [.72,.92,.8],[.78,.94,.94],[.81,.84,.73],[.96,.79,.85],[1,.71,.97],[1.02,0,.96]];
    sheet(n,levels.length-1,(t,_,i,j)=>{
      const [rise,size,lit] = levels[j], a = 2*PI*t;
      const fault = ridges[i%n], r = size*fault*(1+.075*sin(7*a+rise*6));
      const lip = j===2 || j===5 || j>6;
      const y = foot+(top-foot)*rise + r*min(6,(top-foot)*.085)*sin(3*a+j*.26);
      return [x+sin(a)*w*r,y,z+cos(a)*d*r,lip && fault>.91 ? moss : 0x766f64,
        lit*(.93 + .12*sin(3*a+rise)+.14*cos(9*a))];
    },true);
  }
  function grove(x,z,y,h) {
    tree(x,z,h,autumn[Math.floor(random()*autumn.length)],y);
  }
  // A high broken rim descends towards both edges. Keep the rills
  // springing from the brow visible between the upper roofs.
  for (let i=-11;i<=11;i++) {
    const x = i*17, z = -154 + 15*sin(i*.84) + 9*cos(2*i);
    const top = 118 - .0021*x*x + 15*sin(i*.91) + 21*random();
    outcrop(x,z,27+13*random(),32+13*random(),top);
    for (let k=0;k<3;k++) grove(x+7*(k-1),z-6+random()*12,top-6,14+25*random());
    for (let j=0;j<2;j++) {
      const u = x+random()*12, v = z+31+12*j, h = top*(.8-.29*j);
      outcrop(u,v,17,19,h,13);
      grove(u,v,h-4,12+17*random());
    }
  }

  // Both streams empty into the same tarn. Flatten the last reach as
  // it meets the water, with an apron of alluvium down to the valley floor.
  const stage = ground(-39,116) + .76;
  function brook(start,end,axis,width) {
    const n = 84;
    const surface = (x,z) => {
      const t = min(1,max(0,(z-82)/40));
      return max(ground(x,z)+.54,stage*t+(ground(x,z)+.65)*(1-t));
    };
    sheet(14,n,(u,t,i)=>{
      const z = start+(end-start)*t;
      const r = width(z)*sqrt(min(1,t*16,(1-t)*10));
      const x = axis(z)+(2*u-1)*r;
      const shade = .98+.08*sin(59*u+z*.25)+.15*random();
      return [x,surface(x,z)+.05*sin(58*u+z*.23),z,
        !i || i===14 ? 0x678257 : i===1 || i===13 ? 0x87b6a6 : 0x337476,shade];
    });
    for(let i=0;i<88;i++) {
      const z = start+6+(end-start-15)*random();
      const x = axis(z)+width(z)*(i%2 ? 1:-1)*(.75+random()*.63);
      const h = 1.2+3.2*random();
      lathe(x,z,surface(x,z)-1.65,h,h*.62,[[0,.94,.4],[h*.62,1,.7],[h,.62]],i%3 ? 0x807963 : moss,8);
    }
  }
  brook(-126,149,z=>-46+10*sin(.038*z)+z*.072,z=>9+11*cos(.027*z)**4+14*Math.exp(-(((z-64)/31)**2)));
  brook(-130,148,z=>74+10*cos(z*.059)-.17*z,z=>7+6*sin(.056*z)**2);
  const rim = a => 1+.063*sin(5*a)+.044*cos(9*a)+.026*sin(16*a);
  sheet(80,13,(u,t,i,j)=>{
    const a = u*PI*2, r = rim(a)*(j<=9 ? j/9 : 1+(j-9)*.095);
    const x = 12+74*r*cos(a), z = 145+39*r*sin(a);
    const ripple = .012*sin(1.1*x+3*z), edge = .5+.32*sin(8*a)+.17*sin(17*a);
    if (j<=9) return [x,stage+ripple,z,j<8 ? 0x265964 : j===8 ? 0x47827e : 0x78a195,
      .93+.1*sin(15*u+5*t)+.07*cos(69*u+t*16)];
    // Leave a gap in the bank beneath each incoming stream.
    const gap = z<136 && (abs(x+43)<25 || abs(x-62)<18);
    const shore = gap ? ground(x,z)-.2 : stage+.37+edge*2.3;
    const f = (j-10)/3;
    return [x,shore*(1-f)+(ground(x,z)-1.4)*f,z, j===10 ? 0x7e8062 : moss,.72+.32*edge];
  },true);

  // Each fall breaks into separate strands over the upper lip and fans
  // back out below. White vertical threads and foam catch the light.
  function waterfall(x,z,y,w,run,dx) {
    outcrop(x,z-10,w+12,15,y-2);
    const floor = ground(x+dx,z+run);
    for(let i=0;i<28;i++) {
      const u = (i+.5)/28-.5, drift = 1.6*random(), throwZ = run-2+4*random();
      const width = w*(.042+.063*random());
      sheet(1,14,(v,t)=>{
        const px = x + dx*t*t + (w*u + (v-.5)*width)*(1+.25*t*t) + .38*sin(11*t+i);
        const s = sin(PI*.5*t);
        return [px, y - (y-floor+1)*t*t + .23*cos(i),z+throwZ*s+drift,
          i%3===0 ? 0xf5fbf4 : silver,.69+.22*random()+.14*t];
      });
      const r = 2+random()*3;
      lathe(x+dx+w*u*1.15,z+throwZ+drift,floor+.13,r,r,
        [[0,1,.56],[1.2,.88,.85],[1.7+r*.18,.17,1.08]],silver,10);
    }
  }
  waterfall(-57,-118,105,20,34,5);
  waterfall(-30,-119,97,6,24,-8);
  waterfall(100,-114,94,13,29,-17);

  // The projecting balconies carry the stone fillets around every corner.
  function ledge(x,z,w,d,y) {
    floors.push((u,v)=> ((u-x)/w)**2+((v-z)/d)**2 <= 1 ? y : -Infinity);
    // A solid, flared root keeps each cut stone cap seated even
    // where the natural outcrop retreats from its edge.
    lathe(x,z,0,w,d,[[-7,1.33,.45],[y*.39,1.13,.63],[y*.72,.87,.68],
      [y-4.6,.84,.78],[y-2.5,.94,.71]],0x807463,27);
    outcrop(x,z,w*1.31,d*1.27,y-2);
    for(let i=0;i<13;i++) {
      const a = i*2*PI/13, u=x+.97*w*sin(a), v=z+.97*d*cos(a);
      const top = y*(.68+.30*random());
      outcrop(u,v,6+8*random(),7+5*random(),top,11);
      if (i%3) grove(u,v,top-1.6,12+16*random());
      if (i%2) lathe(u,v,y-9,1.1,1.1,[[0,.72,.43],[3,.86,.65],[6,2.7,.79],[7.4,2.9]],stone,9);
    }
    lathe(x,z,y,w,d,[[-5,.79,.45],[-2.4,.96,.6],[-1.8,1,.75],[-1,.995],[-.76,.97],[-.06,.985]],stone,48);
    lathe(x,z,y,w,d,[[-.65,1,.77],[0,1]],ivory,48);
  }
  ledge(22,-44,52,42,49);
  ledge(-100,-25,37,42,33);
  ledge(120,-24,33,43,28);
  ledge(31,49,33,31,19);
  ledge(-91,77,31,25,13);
  ledge(102,72,26,26,12);

  function needle(x,z,y,r,h) {
    lathe(x,z,y,r,r,[[0,1,.6],[h*.1,.65],[h*.36,.42],[h*.5,.78],[h*.61,.44],[h,0]],gilt,10);
  }
  // Fluted belvedere with a lantern storey, clustered shafts, and a
  // swept copper helm. The ridge ribs continue into the bronze finial.
  function spire(x,z,y,r,h) {
    lathe(x,z,y,r,r,[[-1,1,.54],[h*.63,.77],[h*.69,1.1],[h*.73,1.12],[h*.76,.75],[h,.75]],ivory,24);
    lathe(x,z,y,r,r,[[h*.745,.8,.47],[h,.8]],walnut,24);
    lathe(x,z,y+h,r,r,[[-.9,1.24,.59],[0,1.38]],bronze,24);
    lathe(x,z,y+h,r,r,[[0,1.4,.73],[r*.2,1.12],[r*.78,.7],[r*1.63,.36],[r*3,.085]],slate,24);
    for (let i=0;i<12;i++) {
      const a = i*PI/6, u = sin(a)*r, v = cos(a)*r;
      box(x+u,z+v,y+h*.72,.43,.44,h*.28,ivory,a);
      box(x+u*.81,z+v*.81,y+h*.79,r*.21,.18,h*.16,0xffc06e,a);
      rib(6,t=>[x+u*(.085+1.32*(1-t)**3),y+h+3*r*t,z+v*(.085+1.32*(1-t)**3)],.105,gilt);
    }
    needle(x,z,y+h+r*2.91,.65,r*1.4);
  }

  // One bay per 5 m. The exterior gallery stands clear of the inhabited
  // core, giving a second layer of tracery in front of the amber windows.
  function house(x,z,y,w,d,h,angle,roof,pitch) {
    const c=cos(angle), s=sin(angle), a=w*.5, b=d*.5, rise=pitch*w;
    const xyz = (u,v,q) => [x+c*u+s*v,y+q,z+c*v-s*u];
    const block = (u,v,q,width,depth,height,color) =>
      box(x+c*u+s*v,z+c*v-s*u,y+q,width,depth,height,color,angle);
    const bays = Math.round(d/5);
    block(0,0,0,w-5,d-5,h,walnut);
    block(0,0,0,w+1,d+1,.8,stone);
    block(0,0,h-.86,w+1,d+1,.86,cedar);
    block(0,0,h-.17,w+1.25,d+1.25,.26,gilt);
    for (const k of sides) {
      // A continuous set of flared, slightly lifted eaves. Diminishing
      // courses and standing seams keep the curve legible in raking light.
      const eave = (t,v) => xyz(k*(a+2)*t,(b+2)*v,
        h+rise*(1-t)**1.63 + .97*t**6 + (1.26+2.17*(1-t)**5)*v**6);
      sheet(18,30,(t,v,i,j)=>[...eave(t,2*v-1),roof,
        .82+.2*random()+.16*sin(i*PI/2)+.09*cos(j)]);
      for (let i=0;i<=10;i++) rib(11,t=>eave(t,i/5-1),.107,i%5 ? copper : bronze);
      rib(24,t=>eave(1,t*2-1),.36,cedar);
      rib(24,t=>{
        const [px,py,pz] = eave(1,t*2-1);
        return [px,py+.32,pz];
      },.14,gilt);
      const step = (d-1)/bays;
      for (let j=0;j<=bays;j++) {
        const v = -b+.5+step*j;
        block(k*a,v,.7,.57,.59,h-.7,ivory);
        block(k*a,v,.7,.96,.95,1.37,stone);
        block(k*a,v,h*.66,.8,.8,.37,bronze);
        if (j===bays) break;
        if (j && j<bays-1) {
          block(k*(a-2.5),v+step*.5,h*.26,.12,step*.62,h*.49,0xe0a054);
          block(k*(a-2.41),v+step*.5,h*.26,.12,.22,h*.5,cedar);
          block(k*(a-2.41),v+step*.5,h*.58,.12,step*.65,.25,cedar);
        }
        for (const l of sides) {
          rib(6,t=>xyz(k*a,v+step*(.5+.5*l*(1-t*t)),
            h*.53+(h*.47-.51)*sin(1.35*t)),.24,cedar);
        }
      }
      // Front and back gables. A projecting trefoil porch, carved frame
      // and a tall glazed leaf at the apex mark the axis of the hall.
      block(0,k*b,.7,w,.26,1,bronze);
      block(0,k*b,.8,2.55,.45,h*.56,walnut);
      block(0,k*(b+.24),1,1.98,.18,h*.47,0xd99846);
      block(0,k*(b+.31),1,.19,.16,h*.48,cedar);
      const pane = (t,v) => xyz(t*(a+2),k*b,h-.25+v*(rise*(1-abs(t))**1.63+1));
      sheet(16,1,(u,v)=>[...pane(2*u-1,v),cedar]);
      for (let i=-3;i<=3;i++) {
        const u=i*w*.085;
        block(u,k*(b+.15),h,.075*w,.23,rise*(.78-abs(i)*.15),i%2 ? 0xa05a32 : 0xffbd63);
        block(u,k*b,1,.42,.54,h-.98,ivory);
      }
      for (const l of sides) {
        rib(12,t=>xyz(l*a*(1-t**1.8),k*(b+.48),1.5+(h+rise*.6-1.5)*t),.34,bronze);
        rib(12,t=>xyz(l*(a*.52)*sin(PI*t),k*(b+.55),h*.48+rise*t),.21,gilt);
        rib(12,t=>{
          const [u,v,q] = eave(t,l);
          return [u,v-.28,q];
        },.4,cedar);
      }
      const [u,v,q] = eave(0,k);
      needle(u,q,v,.44,4.8);
    }
    rib(24,t=>eaveRidge(t),.44,bronze);
    function eaveRidge(t) {
      const v=t*2-1;
      return xyz(0,(b+2)*v,h+rise+3.43*v**6);
    }
  }

  // The Hall of Fire is the highest of several interlocking rooflines.
  // Lower wings sweep outward above the two falls.
  house(11,-42,49,29,46,20,.19,slate,.64);
  house(45,-46,49,19,31,14,1.29,copper,.57);
  house(40,-29,49,14,23,12,.26,0x85664c,.53);
  spire(29,-61,48,6,54);
  spire(-10,-40,48,4.1,32);
  spire(57,-50,48,3.9,27);
  house(-102,-24,33,25,40,15,.55,0x826750,.53);
  house(-85,-40,33,15,23,13,-.77,slate,.58);
  spire(-118,-33,32,4.7,36);
  house(117,-17,28,21,44,13,-.37,copper,.5);
  spire(128,-42,27,6.2,40);
  house(-92,78,13,16,31,9,1.32,slate,.56);
  house(102,70,12,20,26,11,-.46,0x88684d,.61);

  // Narrow arched spans spring from the rock at each end. The deck
  // cambers over a clear arch, and each parapet carries individual posts.
  function crossing(x,z,y,u,v,h,w) {
    const dx = u-x, dz = v-z, length = hypot(dx,dz);
    const xyz = (t,k,dy) => [x+t*dx-k*dz/length,y+t*(h-y)+3.4*sin(PI*t)+dy,z+t*dz+k*dx/length];
    sheet(1,36,(s,t)=>[...xyz(t,w*(s-.5),.02),ivory],true);
    const underside = t => -1.23-min(12,.22*length)*(1-sin(PI*t)**.5);
    sheet(1,36,(s,t)=>[...xyz(t,w*(s-.5),underside(t)),stone,.56]);
    for (const k of sides) {
      const edge = w*.5*k;
      sheet(1,36,(s,t)=>[...xyz(t,edge,s*underside(t)),stone,1-.28*s]);
      rib(36,t=>xyz(t,edge,underside(t)),.29,ivory);
      rib(36,t=>xyz(t,edge,.13),.32,ivory);
      rib(36,t=>xyz(t,edge,1.51),.16,bronze);
      for(let i=0;i<=24;i++) {
        const [px,py,pz] = xyz(i/24,edge,0);
        box(px,pz,py,.29,.29,1.55,ivory);
        if (i%6===0) {
          box(px,pz,py,.56,.56,2.1,stone);
          needle(px,pz,py+2,.34,1.66);
        }
      }
    }
  }
  crossing(-74,-8,33,-17,-27,49,5.3);
  crossing(60,-22,49,97,-4,28,5.1);
  crossing(-91,8,33,-90,58,13,4);
  crossing(-66,70,13,5,58,19,6);
  crossing(116,11,28,108,51,12,3.7);
  crossing(54,63,19,81,69,12,4.2);
  // A dogleg of 17 cm risers links the council court to the high house.
  // Vaults carry the stair across the gully between the two terraces.
  function stair(x,z,y,u,v,h) {
    const n = Math.ceil((y-h)/.17), dx = u-x, dz = v-z;
    const length = hypot(dx,dz), angle = Math.atan2(dx,dz);
    const axis = (t,r,q) => [x+t*dx-r*dz/length,y+t*(h-y)+q,z+t*dz+r*dx/length];
    for (let i=0;i<n;i++) {
      const [px,py,pz] = axis((i+.5)/n,0,0);
      box(px,pz,py-1.28,4,length/n+.02,1.36,i%4 ? ivory : 0xdcc8a5,angle);
    }
    // A smooth proxy keeps the camera from bobbing on each riser.
    floors.push((a,b)=>{
      const t = ((a-x)*dx+(b-z)*dz)/(length*length);
      const side = abs((a-x)*dz-(b-z)*dx)/length;
      return t>=0 && t<=1 && side<=2 ? y+t*(h-y)+.15 : -Infinity;
    });
    for (const k of sides) {
      rib(1,t=>axis(t,k*1.95,1.31),.13,bronze);
      rib(1,t=>axis(t,k*1.95,.17),.24,stone);
      for (let i=0;i<=16;i++) {
        const [px,py,pz] = axis(i/16,k*1.95,0);
        box(px,pz,py,.26,.26,1.36,ivory,angle);
      }
      sheet(1,30,(s,t)=>[...axis(t,k*1.9,-.95-s*(.62+11*(1-sin(PI*t)**.5))),stone,1-.4*s]);
    }
  }
  lathe(-8,13,0,5,5,[[-3,1.3],[22,.62],[31,.88],[33,1],[34,1]],stone,16);
  floors.push((x,z)=>hypot(x+8,z-13)<5 ? 34 : -Infinity);
  stair(24,-4,49,-8,13,34);
  stair(-8,13,34,26,20,19);

  // A low, stepped approach opens onto the western gate.
  stair(-91,99,13,-83,135,ground(-83,135));

  // The open council court. Warm stone paving with a brass compass,
  // stepped crescent seats and a central pedestal under the beeches.
  const cx = 31, cz = 49, level = 19;
  floors.push((x,z)=>{
    const r = hypot(x-cx,z-cz);
    return r < 15 ? level+.77 : r < 21 ? level+.62 : -Infinity;
  });
  lathe(cx,cz,level,21,21,[[0,1],[.62,.96]],stone,64);
  lathe(cx,cz,level,15,15,[[.62,1],[.77,.99]],ivory,64);
  lathe(cx,cz,level,1.2,1.2,[[.77,1],[1,.94],[1.3,.59],[2,.48],[2.35,.92],[2.5,.92]],stone,16);
  for(let i=0;i<16;i++) {
    const a = i*PI/8;
    for (const k of sides) {
      rib(2,t=>[cx+(2+10*t)*sin(a+k*.13*sin(PI*t)),level+.82,cz+(2+10*t)*cos(a+k*.13*sin(PI*t))],.055,bronze);
    }
    if(i<3 || i>13 || i===8) continue;
    const x = cx+18*sin(a), z = cz+18*cos(a);
    box(cx+13*sin(a),cz+13*cos(a),level+.76,4.21,1,.72,stone,a);
    box(cx+13*sin(a),cz+13*cos(a),level+1.45,4.31,1.25,.22,ivory,a);
    lathe(x,z,level,.77,.77,[[0,1],[2,.83],[2.4,.46],[9,.39],[10.3,.82],[10.5,1]],ivory,12);
    needle(x,z,level+10.5,.64,2.4);
    if(i!==7 && i!==13) rib(12,t=>{
      const b = a+t*PI/8;
      return [cx+18*sin(b),level+9.7+2.99*sin(t*PI)**.51,cz+18*cos(b)];
    },.38,bronze);
  }

  for (const [x,z,h] of [[21,36,22],[39,33,31],[44,39,26],[32,30,23]]) grove(x,z,level,h);
  for (const [x,z,w,d,n,h] of [[-172,-24,39,93,48,32],[172,-28,38,117,64,30],
    [-153,104,58,62,46,27],[153,118,51,66,37,24],[-59,199,24,31,17,17],
    [121,179,28,36,22,21],[-97,168,29,46,19,21]]) copse(x,z,w,d,n,h,true);

  // Long shoulders continue past the rocky outcrops into wooded scree.
  // Irregular gullies descend from a single folded ridge behind the falls.
  const shoulder = (u,t)=>{
    const a = (u-.5)*PI, x = 297*sin(a)*(1-.28*t);
    const z = -240*cos(a)+t*93+6*sin(19*a);
    const crest = (.65+.14*cos(7*a)+.095*sin(17*a)+.05*cos(33*a));
    const height = 168*max(0,cos(a))**.43*crest;
    const weight = sin(PI*t)**.51;
    const base = ground(x,z);
    const y = min(150,base-5+height)*weight+(1-weight)*(min(0,base)-11);
    return [x,y,z,t<.53 || t>.84 ? moss : 0x71695a,.79+.18*sin(36*a+2*t)];
  };
  sheet(96,13,shoulder,true);
  for(let i=0;i<120;i++) {
    const u=(i+random())/120, t=.35+random()*.32;
    const [x,y,z] = shoulder(u,t);
    if (y > ground(x,z)) grove(x,z,y-4,18+26*random());
  }
  for(const side of sides) copse(233*side,-17,69,129,68,31,true);

  // Birch and alder crowd the shallows. Submerged stones and moss
  // continue up the outer bank so there is no exposed water edge.
  for (let i=0;i<96;i++) {
    const a = (i+random())*PI/48, r = rim(a)*(.99+random()*.18);
    const x = 12+74*r*cos(a), z = 145+39*r*sin(a);
    if (z<136 && (abs(x+43)<23 || abs(x-62)<15)) continue;
    const h = 1+random()*3.6;
    lathe(x,z,stage-1,h*1.5,h,[[0,1,.38],[h*.79,.87,.69],[h,.49]],i%2 ? moss:0x827a68,7);
    if(i%3===0) grove(x,z,stage+.25,6+random()*10);
  }
}
