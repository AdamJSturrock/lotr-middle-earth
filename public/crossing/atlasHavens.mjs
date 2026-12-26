// A harbour section is surveyed in local metres. +z faces the water.
// Fit each waterfront to its actual coastline in both world projections.
const plans = {
  'grey-havens':    [-145,238,.0027,0xeae6dc,0x598687,0xe6ba67,0xfff6de],
  forlond:          [-25,184,.0032,0xced8d6,0x425f72,0xc9a871,0x9fbad3],
  'harlond-lindon': [-145,194,.0017,0xe5d8c2,0x478072,0xd99a51,0xf2debc],
  'lond-daer':      [-145,180,.0018,0x999384,0x655245,0x905b39,0xb2ab92],
  umbar:            [165,220,.0017,0xc49b74,0x536865,0xcc863d,0x342e35],
  'haven-of-umbar': [-145,208,.0036,0xba8761,0x795034,0xba7f45,0x372734],
  dorwinion:        [65,190,.0021,0xe1bf94,0xa35536,0x955830,0xa33b44],
};
const { PI, sin, cos, hypot, atan, max, min, abs } = Math;
const oak = 0x654636, tar = 0x342822, linen = 0xffedcc, lamp = 0xffbd53;
const sides = [-1,1];

export function haven({box,lathe,point,quad,tree,ground,registerFloor},id) {
  const [bearing,width,bend,stone,roof,gold,sail] = plans[id];
  const elf = id==='grey-havens' || id==='forlond' || id==='harlond-lindon';
  const south = id.includes('umbar'), ruin = id==='lond-daer', wine = id==='dorwinion';
  const a = bearing*PI/180, s = sin(a), c = cos(a);
  const X = (x,z) => x*c+z*s, Z = (x,z) => z*c-x*s;
  const land = (x,z) => ground(X(x,z),Z(x,z));
  const tide = land(0,55);
  const shore = x => bend*x*x + 6;
  const quay = tide+3.4;
  const floor = [];
  let seed = width;
  const rand = () => (seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
  const block = (x,z,y,w,d,h,col,r=0) => box(X(x,z),Z(x,z),y,w,d,h,col,a+r);
  const turn = (x,z,y,r,rows,col,n=16) => lathe(X(x,z),Z(x,z),y,r,r,rows,col,n);
  const vertex = ([x,y,z],col,k) => point(X(x,z),y,Z(x,z),col,k);
  const face = (p,q,r,t,color,b=.64,l=1) =>
    quad(vertex(p,color,b),vertex(q,color,b),vertex(r,color,l),vertex(t,color,l));
  function spar([x,y,z],[u,v,w],r,col) {
    const dx=u-x,dy=v-y,dz=w-z, m=hypot(dx,dz), length=hypot(dx,dy,dz);
    const tx=m ? dz/m : 1, tz=m ? -dx/m : 0;
    const ring = (x,y,z) => [[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j]) =>
      vertex([x+r*(i*tx-j*tz*dy/length), y-j*r*m/length,z+r*(i*tz+j*tx*dy/length)],col,j>0?.65:1));
    const base=ring(x,y,z), tip=ring(u,v,w);
    for(let i=0;i<4;i++) quad(base[i],base[(i+1)%4],tip[(i+1)%4],tip[i]);
    quad(...tip);
  }

  // The retaining walls rise in terraces from a continuous curved quay.
  // Both stairs ascend the same profile as the walking surface.
  const step = 20, rise = ruin?2.4 : south?5 : 4.3;
  const stairs = x => abs(abs(x)-46)<6 || abs(x)<8;
  const height = (x,d) => {
    let y = quay;
    for (let i=1;i<=3;i++) {
      const t = (d-i*step)/10;
      if (t>=0) y+=rise*(stairs(x) ? min(1,Math.floor(t*20+1)/20) : 1);
    }
    return y;
  };
  for (let x=-width;x<width;x+=2) {
    let last = tide-7;
    const stair = stairs(x+1);
    for (let i=0;i<=3;i++) {
      const n = i && stair ? 20 : 1;
      for(let j=0;j<n;j++) {
        const d = i*step+j*.5;
        const y = height(x+1,d);
        const end = j+1<n ? d+.5 : i===3 ? 93 : (i+1)*step;
        const z = shore(x), v = shore(x+2);
        face([x,last,z-d],[x+2,last,v-d],[x+2,y,v-d],[x,y,z-d],stone,.53+.15*rand(),.96);
        face([x,y,z-d],[x+2,y,v-d],[x+2,y,v-end],[x,y,z-end],stone,.85+.13*rand(),.85);
        if (abs(x+1)===width-1 || abs(x)===8 || abs(x)===40 || abs(x)===52) {
          const u = abs(x+2)===width?x+2:x,b=shore(u);
          face([u,tide-7,b-d],[u,tide-7,b-end],[u,y,b-end],[u,y,b-d],stone);
        }
        last=y;
      }
    }
    face([x,tide-7,shore(x)-93],[x+2,tide-7,shore(x+2)-93],
      [x+2,last,shore(x+2)-93],[x,last,shore(x)-93],stone);
    if (x%4===0 && abs(x)>9) {
      block(x,shore(x)-.6,quay,1,1,.75,oak);
      block(x,shore(x)-.6,quay+.67,1.31,1.13,.24,gold);
    }
  }

  function lantern(x,z,y,r,h) {
    const core = south ? .94 : .64, bell = .81*h;
    turn(x,z,y,r,[[0,1.2,.47],[1.4,1.18],[2,1],[bell-2,core],[bell,1.06],[bell+.8,1.08]],stone,24);
    turn(x,z,y+bell,r,[[.85,.64],[h-bell,.68]],lamp);
    for(let i=0;i<12;i++) {
      const b=i*PI/6,u=sin(b),v=cos(b);
      spar([x+u*r,y+1,z+v*r],[x+u*r*core,y+bell-2,z+v*r],r*.052,stone);
      turn(x+u*r*.86,z+v*r*.86,y+bell,r*.073,[[0,1.6],[1,1],[h-bell,1]],stone,6);
      if(south) block(x+u*r,z+v*r,y+h,.93,1.12,1.28,stone,b);
    }
    turn(x,z,y+h,r,[[0,1.18],[.78,1.22]],gold);
    const top = r*(south ? 1.28 : elf ? 2.38 : 1.41);
    turn(x,z,y+h,r,south
      ? [[.78,1],[top*.51,.94],[top*.8,.63],[top,.12]]
      : [[.78,1.28],[top*.34,.71],[top*.69,.37],[top,.09]],roof,24);
    turn(x,z,y+h+top-.21,.36,[[0,1],[1.4,1.24],[3.4,0]],gold,10);
  }

  // Open colonnades, with a voussoir ring and a solid spandrel over each bay.
  function gallery(x,z,y,bays,h,r) {
    const U = (u,v,w) => [x+u*cos(r)+w*sin(r),y+v,z+w*cos(r)-u*sin(r)];
    const bay = 6;
    for(let i=0;i<=bays;i++) {
      const u=(i-bays/2)*bay;
      for(const k of sides) {
        const [cx,,cz] = U(u,0,k*3.4);
        turn(cx,cz,y,.52,[[0,1.72],[.48,1.72],[.81,1],[h-.76,.79],[h,1.62]],stone,10);
        if(i===bays) continue;
        for(let j=0;j<10;j++) {
          const arc=(i,d,b) => U(u+3+d*cos(i*PI/10),h+d*sin(i*PI/10)*(elf?1.55:1),b*k);
          const top=(i,b) => U(u+3+3*cos(i*PI/10),h+5.2,b*k);
          face(arc(j,2.51,3.81),arc(j+1,2.51,3.81),arc(j+1,3,3.81),arc(j,3,3.81),gold,.7+rand()*.28);
          face(arc(j,3,3.81),arc(j+1,3,3.81),top(j+1,3.81),top(j,3.81),stone);
          face(arc(j,2.51,3.81),arc(j+1,2.51,3.81),arc(j+1,2.51,3),arc(j,2.51,3),stone,.46,.65);
        }
      }
    }
    block(x,z,y+h+5.14,bays*6+2,9,.65,stone,r);
    for(const k of sides) {
      const edge=bays*3+1;
      face(U(-edge,h+5.8,k*4.5),U(edge,h+5.8,k*4.5),U(edge-1.5,h+8.7,0),U(-edge+1.5,h+8.7,0),roof);
      face(U(edge*k,h+5.8,-4.5),U(edge*k,h+5.8,4.5),U((edge-1.5)*k,h+8.7,.1),U((edge-1.5)*k,h+8.7,-.1),roof);
    }
    block(x,z,y+h+8.54,bays*6,.42,.48,gold,r);
  }

  function vessel(x,z,r,size,open) {
    const at = (u,v,w) => [x+size*(cos(r)*u+sin(r)*w),tide+size*v,z+size*(cos(r)*w-sin(r)*u)];
    const stay = (p,q,w,col=oak) => spar(at(...p),at(...q),w*size,col);
    const section=(t,k,b,h) => at((1-.97*t*t)*k*b,h+2.36*t**4,t*15);
    for(let j=-12;j<12;j++) {
      const u=j/12,v=(j+1)/12;
      for(const k of sides) {
        const plank=(d,h,e,b,col) => face(section(u,k,d,h),section(v,k,d,h),section(v,k,e,b),section(u,k,e,b),col,.58,.99);
        plank(2,-1,3.34,.9,tar);
        plank(3.34,.9,3.55,1.2,gold);
        plank(3.55,1.2,3.97,2.44,elf?stone:oak);
        plank(3.97,2.44,4,2.68,gold);
        plank(4,2.68,3.56,1.94,oak);
        if(j%2===0) spar(section(u,k,3.97,2.44),section(u,k,4,3.52),.085*size,oak);
        spar(section(u,k,4,3.52),section(v,k,4,3.52),.073*size,gold);
      }
      face(section(u,-1,3.6,1.95),section(v,-1,3.6,1.95),section(v,1,3.6,1.95),section(u,1,3.6,1.95),oak,.69+rand()*.3);
    }
    for(const k of sides) {
      stay([0,2.77,k*13],[0,5.77,k*15.73],.26,gold);
      stay([0,5.77,k*15.73],[0,elf?8.37:6.81,k*16.12],.19,gold);
      stay([0,elf?8.37:6.81,k*16.12],[0,elf?8.53:7,k*17.43],.2,gold);
    }
    if(open) {
      for(let i=-5;i<=5;i++) stay([-3*(1-i*i/35),2.48,i*2.24],[3*(1-i*i/35),2.48,i*2.24],.3);
      return;
    }
    for(const m of [0,1]) {
      const h=m ? 16:23, d=m?-8:2;
      stay([0,1,d],[0,h+1.46,d],.19);
      for(const k of sides) {
        stay([0,h,d],[0,5,k*15.3],.043,tar);
        stay([0,h-.58,d],[k*3.7,2.67,d-1.2],.05,tar);
        for(let i=0;i<5;i++) stay([0,h-1,d],[k*3.53,2.6,d+i*.48],.029,tar);
      }
      const cloth=(i,j) => {
        const u=i/12,v=j/10;
        const offset=sin(PI*u)*sin(PI*v);
        return at((u-.5)*(m?8:13)*(1-.29*v)+v*(elf?3:-2),
          4.3+v*(h-4.3)-u*v*(elf?7:3)+1.1*sin(PI*u)*(1-v),d+3*offset+1.7*u+.14*sin(PI*u*6));
      };
      for(let i=0;i<12;i++) {
        spar(cloth(i,10),cloth(i+1,10),size*.105,oak);
        for(let j=0;j<10;j++) face(cloth(i,j),cloth(i+1,j),cloth(i+1,j+1),cloth(i,j+1),i===0 || i===11 ? gold : sail,.85+.11*cos(i*1.57),1.04);
      }
      face(at(0,h+1,d),at(0,h-.52,d),at(3.47,h+.25,d-1),at(5.42,h+.82,d-1.4),gold);
    }
  }
  function pier(x,length,slant) {
    const z=shore(x)-2, w=x?4:6;
    const path = t => x+slant*t*t;
    for(let i=0;i<length;i++) {
      const u=path(i/length),v=path((i+1)/length);
      const col=elf?stone:oak;
      const deck=(side,h,j) => [j?v+side*w:u+side*w,h,z+i+j];
      face(deck(-1,quay,0),deck(-1,quay,1),deck(1,quay,1),deck(1,quay,0),col,.76+rand()*.22,.87);
      for(const k of sides) {
        face(deck(k,quay,0),deck(k,quay,1),deck(k,quay-1,1),deck(k,quay-1,0),col);
        if(i%6===0) {
          turn(u+k*(w-.58),z+i,tide-4,.53,[[0,1.07],[6.96,1],[8.17,.77]],col,10);
          turn(u+k*(w-.58),z+i,quay+.69,.6,[[0,1],[.32,.88]],gold,10);
        }
      }
    }
    floor.push({x,z,length,w,path});
    if(x && !elf) {
      const u=path(.7),v=z+length*.7;
      spar([u,quay,v],[u,quay+12,v],.34,oak);
      spar([u-4,quay+7,v],[u+10,quay+12,v],.37,oak);
      spar([u,quay+1,v],[u+8,quay+11,v],.25,oak);
      spar([u+10,quay+12,v],[u+10,tide+1,v],.06,tar);
      for(let j=0;j<6;j++) turn(u-2,v-j*1.41,quay,.64,[[0,.86],[.73,1],[1.39,.87]],oak,10);
    }
  }

  for (const side of sides) {
    pier(side*79,63,side*9);
    pier(side*145,ruin?27:53,-side*4);
    vessel(side*97,64,.08,1,false);
    vessel(side*129,67,.18,.57,true);
    vessel(side*64,48,.04,.68,!south);
    vessel(side*37,149,side*.35,.82,false);
    vessel(side*124,139,side*.48,.38,true);
    const n = elf ? 5 : 4;
    for(let i=0;i<n;i++) {
      const x=side*(23+38*i),z=shore(x)-34;
      if(ruin && i%2===0) {
        for(let j=-2;j<=2;j++) turn(x+j*4.2,z,quay+rise,1.13,[[0,1.37],[1,1],[2+rand()*9,.87]],stone);
      } else {
        gallery(x,z,quay+rise,5,5+rand()*3,-atan(2*bend*x));
      }
      for(let j=0;j<5;j++) {
        const u=x+j*6-13;
        tree(X(u,shore(u)-54),Z(u,shore(u)-54),7+rand()*8,elf?0xd29a36:0x506746,quay+rise*2);
      }
    }
    const x=side*(width-12);
    lantern(x,shore(x)-11,quay,south?8:6,ruin?12:id==='haven-of-umbar'?39:27);
    for(let i=0;i<25;i++) {
      const u=side*(10+rand()*(width-32)),v=shore(u)-97-rand()*56;
      tree(X(u,v),Z(u,v),10+rand()*13,elf?(i%2?0xcb8331:0xe4ae52):0x556840,land(u,v));
    }
  }
  pier(0,95,16);
  vessel(-6,81,.17,1,false);
  vessel(30,64,.21,.48,true);

  // High sanctuaries, fortified customs houses and the wine terraces of
  // the Running each give their own profile to the skyline.
  const top = quay+rise*3;
  if(elf) {
    const high = id==='grey-havens';
    const group = high?[-153,-107,-67,-22,22,67,107,153]:
      id==='forlond'?[-140,-73,-47,-21,104,132]:[-121,-90,43,71,109];
    for(const x of group) {
      const z=shore(x)-81;
      lantern(x,z,top,4+rand()*2.73,16+(high?20:14)*rand());
    }
    gallery(0,-75,top,high?5:4,12,0);
    for (const k of sides) {
      const x=k*(high?110:73);
      lantern(x,shore(x)-10,quay,4.3,18);
    }
  } else if (wine) {
    for (let i=-3;i<=3;i++) {
      const x=i*43;
      gallery(x,shore(x)-81,top,5,6+3*rand(),-atan(2*bend*x));
      for(let j=-2;j<=2;j++) {
        const u=x+j*7;
        for(let k=0;k<8;k++) {
          const v=shore(u)-114-k*5;
          turn(u,v,land(u,v),1.67,[[-.8,.22],[1.62,.86],[2,.8],[2.53,0]],k%2?0x768642:0x889548,7);
        }
      }
    }
    lantern(-34,shore(-34)-56,quay+rise*2,6,19);
  } else if(south) {
    const city=id==='umbar';
    for (let x=-160;x<=160;x+=20) {
      const h = (city ? 14:9)+rand()*12,z=shore(x)-81;
      const r=-atan(2*bend*x);
      block(x,z,top-.55,22,18,h,stone,r);
      block(x,z,top+h-.66,23,19,1,gold,r);
      if (x%40===0) lantern(x,z,top+h,6.26,city?13:6);
      else for(let j=-4;j<=4;j++) {
        block(x+cos(r)*j*2,z-sin(r)*j*2,top+h,1.17,18,1.3,stone,r);
      }
    }
    for (const k of sides) lantern(k*28,shore(k*28)-53,quay+rise*2,6,city?32:22);
  } else {
    for(let i=0;i<116;i++) {
      const x=rand()*324-162,z=shore(x)-72-rand()*18;
      block(x,z,top-1,3+rand()*7,3+rand()*5,1+rand()*7,stone,rand());
    }
  }
  registerFloor?.((u,v) => {
    const x=c*u-s*v,z=s*u+c*v,d=shore(x)-z;
    if(abs(x)<width && d>=0 && d<=93) return height(x,d);
    for(const pier of floor) {
      const t=(z-pier.z)/pier.length;
      if(t>=0 && t<=1 && abs(x-pier.path(t))<pier.w) return quay;
    }
    return -Infinity;
  });
}
