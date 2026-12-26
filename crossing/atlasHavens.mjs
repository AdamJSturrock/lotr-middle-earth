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
const oak = 0x654636, tar = 0x342822, lamp = 0xffbd53;
const sides = [-1,1];

export { plans as havenPlans };

export function haven({moving,box,lathe,point,quad,tree,ground,registerFloor},id) {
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
  const narrow = id==='grey-havens';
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
        if (!stair && (abs(x+1)===width-1 || stairs(x-1) || stairs(x+3))) {
          const u = abs(x+2)===width || stairs(x+3) ? x+2 : x,b=shore(u);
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
    // The hull rolls independently of the light chop along the waterline.
    for(const k of sides) {
      const wash=(t,d) => {
        const u=k*((1-.97*t*t)*max(1.7,2.76-1.69*t**4)+d);
        return [x+size*(u*cos(r)+15*t*sin(r)),tide+.067+sin(t*24)*.024,z+size*(15*t*cos(r)-u*sin(r))];
      };
      for(let j=-24;j<24;j++) {
        const t=j/28,w=sin(j*7.6+x+k);
        if(w<-.69) continue;
        const u=t+.034+.01*w;
        face(wash(t,-.11),wash(u,-.1),wash(u,.48+.31*w),wash(t,.33+.25*w),0xb3d7d5,.7,1.04);
        if(w>.12) face(wash(t,.81),wash(u,.94),wash(u,1.03+.16*w),wash(t,1.15),0x9fbdc2);
      }
    }
    moving('boat',X(x,z),tide,Z(x,z),() => hullAndRigging(x,z,r,size,open));
  }
  function hullAndRigging(x,z,r,size,open) {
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
    // Keep a human metre constant on the different sizes of vessels.
    const crew = (u,w,coat) => {
      const [x,y,z]=at(u,1.97+2.36*(w/15)**4,w);
      for(const k of sides) {
        spar([x+.08*k,y+.77,z],[x+.15*k,y,z-.12*k],.074,tar);
        spar([x+.22*k,y+1.32,z],[x+.31*k,y+.94,z+.18],.069,coat);
      }
      turn(x,z,y,.27,[[.59,1.16],[1,.78],[1.33,1],[1.44,.53]],coat,8);
      turn(x,z,y,.145,[[1.41,.68],[1.59,1],[1.71,.87]],0xcc905e,8);
      turn(x,z,y,.17,[[1.64,1],[1.75,.94],[1.83,.31]],tar,8);
    };
    crew(-1.72,6.7,elf?0xf0e7c9:0xab3f29);
    crew(1.88,-5.2,0x385a61);
    if(size>.79) {
      crew(2.26,4,0xc28d45);
      crew(-1.07,-8,0x81352d);
    }
    for(const k of sides) for(let j=0;j<4;j++) {
      const [u,b,v]=at(k*1.36,1.92,-3.3+1.02*j);
      turn(u,v,b,.46*size,[[0,.84],[.13,1],[.97,1],[1.18,.83]],oak,9);
      for(const h of [.17,.94]) turn(u,v,b+size*h,.48*size,[[0,1],[.07,1]],tar,9);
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
    vessel(side*129,shore(129)+23,.18,.57,true);
    vessel(side*64,48,.04,.68,!south);
    vessel(side*41,narrow?116:149,side*.35,.82,false);
    vessel(side*124,narrow?109:139,side*.48,.38,true);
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
    // The ends of the breakwater rest on a ragged bed of wave-worn rocks.
    for(let j=0;j<53;j++) {
      const u=side*(width-23+rand()*35),v=shore(width)-13-rand()*93;
      const r=2+rand()*7,h=2+rand()*9;
      turn(u,v,tide-3,r,[[0,1.31,.33],[h*.53,1,.64],[h,.69,.91],[h+1,.18]],south?0x956954:0x837f73,7);
    }
    lantern(x,shore(x)-11,quay,south?8:6,ruin?12:id==='haven-of-umbar'?39:27);
    for(let i=0;i<(ruin || wine ? 25 : 0);i++) {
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
  let harborTowers;
  if(elf) {
    const high = narrow;
    const group = high?[-166,-79,29,143]:
      id==='forlond'?[-140,-73,-47,-21,104,132]:[-121,-90,43,71,109];
    harborTowers = group;
    for(const x of group) {
      const z=shore(x)-81;
      lantern(x,z,top,4+rand()*2.73,16+(high?20:14)*rand());
    }
    gallery(0,-75,top,5,12,0);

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
      if (x===0) continue; // Keep the approach to the high road clear.
      const h = (city ? 14:9)+rand()*12,z=shore(x)-81;
      const r=-atan(2*bend*x);
      block(x,z,top-.55,22,18,h,stone,r);
      block(x,z,top+h-.66,23,19,1,gold,r);
      for (let j=-3;j<=3;j++) {
        const d = j*2.7;
        const u = x+cos(r)*d+sin(r)*9.07,v = z-sin(r)*d+cos(r)*9.07;
        block(u,v,top+.6,.87,.28,h-2.1,0x785138,r);
        block(u,v,top+h-7,1.48,.41,4.3,0x49342d,r);
        block(u,v,top+h-7.3,1.86,.68,.41,gold,r);
      }
      if (x%80===0) lantern(x,z,top+h,6.26,city?13:6);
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
  // Workshop sheds and a beached ship under construction. The open ribs
  // stand at increasing intervals amidships. Leave the ruined yard roofless.
  if (id==='harlond-lindon' || ruin) {
    for (const k of sides) {
      const x=k*42,z=shore(x)-12;
      const p=(i,d,y) => [x+i*1.86,quay+y+.032*i*i,z+d*(1-i*i/124)];
      for(let i=-10; i<=10; i++) {
        if (ruin && rand()<.3) continue;
        const beam=ruin ? 1+rand()*2.2 : 3.9;
        for(const side of sides) {
          spar(p(i,0,.37),p(i,2.51*side,1.55),.16,oak);
          spar(p(i,2.51*side,1.55),p(i,side*beam,beam),.16,oak);
          spar(p(i,side*2.8,1.37),[x+i*1.86,quay,z+side*4.32],.14,oak);
          if(i<10 && !ruin) face(p(i,0,.43),p(i+1,0,.43),p(i+1,2.5*side,1.47),p(i,2.5*side,1.47),oak);
        }
      }
      if(!ruin) {
        for(const side of sides) {
          for(let i=-3;i<=3;i++) {
            spar([x+i*6,quay,z+side*4.8],[x+i*6,quay+7,z+side*4.8],.24,oak);
            spar([x+i*6,quay+7,z+side*4.8],[x+i*6,quay+11,z],.18,gold);
          }
          for(let j=-3;j<3;j++) {
            const u=x+j*6;
            face([u,quay+7,z+side*5],[u+6,quay+7,z+side*5],[u+6,quay+11,z],[u,quay+11,z],j%2?roof:gold);
          }
        }
      }
    }
  }
  // Ringed astronomical instruments raised above the northern anchorage.
  if(id==='forlond') for (const k of sides) {
    const x=51*k,z=shore(x)-11;
    turn(x,z,quay,5,[[0,1.35],[1,1],[2,.78],[4,.58],[6,.24]],stone,24);
    const y=quay+11;
    turn(x,z,y,1.84,[[-1.7,.38],[-.89,.94],[0,1],[.94,.91],[1.7,.38]],gold);
    for (let j=0;j<3;j++) {
      const ring=t=>[x+5.7*cos(t),y+5.7*sin(t)*cos(j*.93),z+5.7*sin(t)*sin(j*.93)];
      for(let i=0;i<40;i++) spar(ring(i*PI/20),ring((i+1)*PI/20),.15,gold);
    }
  }
  // Cargo stalls are staggered to keep the central stairs and slipways clear.
  if (south || wine) for (const k of sides) {
    for(let i=0;i<8;i++) {
      const x=k*(60+i*11),z=shore(x)-11,shade=rand()<.52 ? gold : sail;
      const at=(u,v,w)=>[x+u,quay+v,z+w+2*x*bend*u];
      for(const t of sides) {
        spar(at(t*3,0,-2),at(t*3,4,-2),.085,oak);
        spar(at(t*3,0,2),at(t*3,3.23,2),.085,oak);
      }
      for(let j=-3;j<3;j++) {
        const color=j%2 ? shade : 0xe2cd9f;
        face(at(j,4,-2),at(j+1,4,-2),at(j+1,3.23,2),at(j,3.23,2),color);
        face(at(j,3.23,2),at(j+1,3.23,2),at(j+1,2.78,2),at(j,2.78,2),color);
        const [u,v,w]=at(j+.5,0,.86);
        turn(u,w,v,.48,[[0,.87],[.49,1],[1.19,.89]],oak,9);
        turn(u,w,v+1.2,.45,[[0,.96],[.17,.82],[.32,0]],j%2 ? gold:0x683e41,8);
      }
    }
  }
  // A high road winds up the seaward face of the hill. Rise in short flights
  // between flat landings. Fold the ridge into the terrain behind the citadel.
  const hill = elf || south;
  const stonework = south ? 0xa97551 : 0x8a8d83;
  const incline = (narrow?58:south?53:36)/100;
  const low = x => Math.max(0,Math.min(1,x));
  function crest(x,d) {
    const distance = d-93;
    const steps = min(100, max(0,distance));
    const road = top + steps*incline;
    const blend = low((distance-101)/64) + low((abs(x)-min(width,192))/(240-min(width,192)))
      + low((abs(x)-width)/24)*low(1-distance/49);
    const rise = 9*sin(x*.046+d*.018)+4*sin(x*.098-d*.05)+3*cos(x*.16+d*.16)
      + 13*low((abs(x)-99)/64)*cos(x*.044);
    const shape = low(distance*.025)*low((abs(x)-10)*.033)*rise;
    const side = 1-low((abs(x)-157)/100);
    const h = road + shape*side;
    return blend>0 ? h+(land(x,shore(x)-d)-.55-h)*low(blend) : h;
  }
  function house(x,d,large=false,forcedHeight) {
    const z=shore(x)-d, y=forcedHeight ?? crest(x,d);
    const w=large?19:9+rand()*5,b=large?17:10+rand()*4;
    const h=large?17:6+rand()*8, r=-atan(2*bend*x)+(rand()-.5)*.47;
    const col = south ? [0xbe8763,0xcda886,0xd7bd8b,0x995c41] : [0xddd2b7,0xd5d1c5,0xf3e4ca,0xcfc3ae];
    const cap = south || wine ? [0x805037,0x98432e,0x9e5b38] : [0x476266,0x466c6b,0x72867c,0x738079];
    const tile = cap[Math.floor(rand()*cap.length)];
    const local = (u,v,f) => [x+u*cos(r)+f*sin(r),y+v,z+f*cos(r)-u*sin(r)];
    if(forcedHeight===undefined) {
      turn(x,z,y-19,w*.91,[[0,1.33,.45],[17,1,.69],[18.5,1],[19,.95]],stonework,10);
    }
    block(x,z,y-.67,w,b,h+.67,col[Math.floor(rand()*col.length)],r);
    block(x,z,y+h-.52,w+.79,b+.63,.54,gold,r);
    block(x,z,y+.21,w+.52,b+.53,.46,stone,r);
    for(const k of sides) {
      const front=k*(b*.5+.06), n=large?7:3;
      for(let j=0;j<n;j++) {
        const u=(j+.5-n*.5)*w/n;
        for(let l=0;l<(h>10?2:1);l++) {
          const y0=h-4.16-l*4.7, v=y0+2.7;
          face(local(u-.67,y0,front),local(u+.67,y0,front),local(u+.67,v,front),local(u-.67,v,front),rand()<.15?lamp:0x3b3940);
          face(local(u-.67,v,front),local(u+.67,v,front),local(u+.05,v+.58,front),local(u-.05,v+.58,front),0x504439);
        }
      }
      if(!south) {
        const peak=h+w*.44;
        face(local(-w*.5,h,k*b*.5),local(w*.5,h,k*b*.5),local(.21,peak,k*b*.5),local(-.21,peak,k*b*.5),stone);
        for(let i=0;i<3;i++) {
          const e=(t,v)=>local((1-t)*k*(w*.5+1),h+t*w*.44-.67*sin(t*PI),v*(b*.5+1+t));
          face(e(i/3,-1),e(i/3,1),e((i+1)/3,1),e((i+1)/3,-1),tile,.71,.97);
        }
        spar(local(0,peak,k*(b*.5+1)),local(0,peak+1.63,k*(b*.5+3)),.19,gold);
      } else {
        const [u,,v]=local(k*(w/2-.27),0,0);
        block(u,v,y+h,.53,b,.78,stone,r);
        if(k===1 && rand()<.58) turn(x,z,y+h,3,[[0,1],[1.4,.92],[2.8,.56],[3.6,.08]],tile,12);
      }
    }
    if(!south) block(x,z,y+h+w*.44,.43,b+4,.32,gold,r);
  }

  if(hill) {
    const site = (x,d) => [x,crest(x,d),shore(x)-d];
    for(let x=-240;x<240;x+=5) {
      if(abs(x+2.5)>=width-3) {
        face([x,tide-6,shore(x)-93],[x+5,tide-6,shore(x+5)-93],
          site(x+5,93),site(x,93),stonework);
      }
      for(let d=93;d<258;d+=5) {
        const cliff=abs(crest(x,d+5)-crest(x,d))>3.8 || abs(crest(x+5,d)-crest(x,d))>4;
        face(site(x,d),site(x+5,d),site(x+5,d+5),site(x,d+5),
          cliff?stonework:south?0x986e50:0x67764a,.67+.17*rand(),.84+.12*rand());
      }
    }
    for(let i=0;i<200;i++) {
      // The upper terrace begins 64 m beyond the foot of the stair.
      const d=93+i*.32, y=top+(i+1)*incline*.5;
      block(0,shore(0)-d-.16,top-1,15,.33,y-top+1.07,stone);
      if(i%4===0) for(const k of sides)
        block(k*7.7,shore(0)-d-.64,top-1,.73,1.29,y-top+2,stone);
    }
    // Gold-capped ribs carry hanging gardens above the elven stair.
    if(elf) for(const k of sides) {
      for(let i=0;i<5;i++) {
        const z=-95-i*12.4, y=top+(i+.64)*20*incline;
        const x=k*9.2;
        turn(x,z,y-13,1.12,[[0,1.42],[13,1.13],[23,.67],[25,1.12],[26,.87]],stone);
        turn(x,z,y+12.8,1.17,[[0,1.44],[3,.68],[7,0]],gold);
        const rib=t=>[k*9.2*cos(t*PI/2),y+10.7+9*t,z+.9*sin(t*PI)];
        for(let j=0;j<10;j++) spar(rib(j/10),rib((j+1)/10),.28,stone);
        tree(X(x+k*4,z),Z(x+k*4,z),13+i,0xd39132,y-3.8);
      }
    }
    // The road passes enclosed courts, villas and cultivated terraces.
    for(const k of sides) {
      for(let row=0;row<6;row++) for(let i=0;i<10;i++) {
        const x=k*(21+i*17+rand()*4),d=107+row*19+rand()*4;
        if(d>=166 && abs(x)<59) continue;
        if(rand()<.23 || (i===8 && row%2===1)) {
          for(let j=0;j<4;j++) {
            const u=x+rand()*12-6,v=d+rand()*11-5,z=shore(u)-v;
            tree(X(u,z),Z(u,z),9+rand()*18,elf && rand()>.34?0xcc8b2a:0x53683c,crest(u,v)-.6);
          }
        } else house(x,d);
      }
      for(let i=0;i<65;i++) {
        const x=k*(179+rand()*54),d=106+rand()*113,z=shore(x)-d;
        tree(X(x,z),Z(x,z),9+rand()*18,elf && i%4===0?0xd89d34:0x465627,crest(x,d)-.8);
      }
      for(let i=0;i<7;i++) {
        const u=k*(37+i*21),v=shore(u)-109;
        tree(X(u,v),Z(u,v),11+rand()*6,elf?0xdca642:0x495739,crest(u,109)-.77);
      }
    }
    const terrace=crest(0,193);
    turn(0,-196,terrace-34,45,[[0,1.12,.43],[27,1.02,.83],[32,1],[33,1.05],[34,1.01]],stone,40);
    // The upper precinct looks down the entire flight. Two flanking
    // buildings, a central nave and a lantern on the crossing.
    gallery(0,-166,terrace,10,9,0);
    for(const k of sides) {
      house(k*22,200,true,terrace);
      lantern(k*31,-183,terrace,4.6,elf?23:18);
      const u=k*(elf?91:131),v=shore(u)-173;
      lantern(u,v,crest(u,173)-5,south?7:4.6,elf?33:23);
    }
    house(0,198,true,terrace);
    if(elf) {
      // An open beacon above the sea. Paired tapering spires enclose
      // the arch without filling the silhouette between the two pinnacles.
      for(const k of sides) {
        const x=k*14,z=-211, height=k<0?55:46;
        turn(x,z,terrace,6,[[0,1.65],[6,1.24],[19,.84],[height-9,.47],[height-7,.91],
          [height-6,.88]],stone,24);
        for(let i=0;i<12;i++) {
          const u=sin(i*PI/6),v=cos(i*PI/6);
          spar([x+u*6,terrace+8,z+v*6],[x+u*2.96,terrace+height-8,z+v*2.96],.27,gold);
          spar([x+u*4.64,terrace+height-6,z+v*4.64],[x+u*4.21,terrace+height,z+v*4.21],.25,stone);
        }
        turn(x,z,terrace+height,6,[[0,1],[3,.67],[9,.32],[18,.04]],roof,24);
        turn(x,z,terrace+height+16,.41,[[0,1],[4,.54],[6,0]],gold);
        for(const side of sides) {
          const rim=t=>[x*cos(t*PI/2),terrace+22+18*t,z+side*3];
          for(let i=0;i<10;i++) spar(rim(i/10),rim((i+1)/10),.72,stone);
        }
      }
      turn(0,-211,terrace+32,.9,[[0,.7],[2,1.75],[5,.8],[8,.34]],gold);
    } else {
      turn(0,-215,terrace,14,[[0,1.16],[3,1.04],[25,.94],[27,1.13]],stone,28);
      for(let i=0;i<24;i++) {
        const b=i*PI/12,x=14.7*sin(b),z=-215+14.7*cos(b);
        turn(x,z,terrace,1,[[0,1.27],[22,.79],[27,1.16]],gold,8);
      }
      turn(0,-215,terrace+27,16,[[0,1.09],[2,1],[7,.89],[12,.64],[15,.38],[17,.09]],south?gold:roof,32);
      turn(0,-215,terrace+43,.96,[[0,1],[6,.38],[9,0]],gold);
    }
    for(const k of sides) {
      for(let i=0;i<6;i++) {
        const x=k*(15+i*31);
        if(abs(x)<54 || abs(x)>width-22) continue;
        house(x,54,false,quay+2*rise);
      }
      if(elf) for(let i=0;i<9;i++) {
        const x=k*(13+i*20);
        if(abs(x)<width-12 && abs(x)>18 && !harborTowers.some(u=>abs(u-x)<15)) house(x,81,false,top);
      }
    }
  }

  if(wine || ruin) {
    // Orchard belts behind the wine estates. At the old haven only the
    // stone footings and scattered piers of the upper city remain.
    for(let i=-8;i<=8;i++) {
      for(let j=0;j<4;j++) {
        const x=i*19+rand()*3,d=(ruin?126:164)+19*j+5*rand(),z=shore(x)-d,y=land(x,z);
        if(rand()<.35) {
          for(let k=0;k<5;k++) {
            const u=x+rand()*15-7,v=z+rand()*16-7;
            tree(X(u,v),Z(u,v),8+rand()*16,k%2 ? 0x486344:0x778443,land(u,v));
          }
        } else if(wine) {
          house(x,d,false,y);
        } else {
          const r=rand()*.3-x*bend;
          block(x,z,y-1,14,17,1.7,stonework,r);
          for(let k=-3;k<=3;k++) {
            const u=x+2*k*cos(r),v=z-2*k*sin(r);
            turn(u,v,y,.84,[[0,1.6],[1,1.5],[1.41,.94],[2+rand()*10,.9]],stone,9);
          }
        }
      }
    }
  }

  registerFloor?.((u,v) => {
    const x=c*u-s*v,z=s*u+c*v,d=shore(x)-z;
    if(abs(x)<width && d>=0 && d<=93) return height(x,d);
    if(hill && abs(x)<240 && d>93 && d<=258) {
      if(x*x+((z+196)**2)<45*45) return crest(0,193);
      if(abs(x)<7.5 && d<159) return top+min(200,Math.ceil((d-93)/.32))*incline*.5+.07;
      return crest(x,d);
    }
    for(const pier of floor) {
      const t=(z-pier.z)/pier.length;
      if(t>=0 && t<=1 && abs(x-pier.path(t))<pier.w) return quay;
    }
    return -Infinity;
  });
}
