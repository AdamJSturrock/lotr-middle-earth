// Local metres, +Z south. Plinths carry their own walking surfaces so the
// same plan can be built into both the atlas and the steeper flight terrain.
const { PI, sin, cos, hypot, abs, max, min, floor, ceil, atan2 } = Math;
const turn = 2*PI, sides = [-1,1];
const iron = 0x212124, oak = 0x4c362a, rust = 0x714933, gold = 0xbd9350;
const fire = 0xffc373, copper = 0x456c69, moss = 0x777846;

export function stronghold({box, lathe, point, quad, ground, tree, registerFloor}, id) {
  let seed = 73;
  for (const c of id) seed = Math.imul(seed,31)+c.charCodeAt(0);
  function rand() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const dark = ['tower-of-cirith-ungol','teeth-of-mordor','durthang','dol-guldur','carn-dum'].includes(id);
  const white = id === 'tower-hills', fallen = id === 'dol-guldur' || id === 'carn-dum';
  const stone = dark ? 0x49474a : white ? 0xe9e2ca : 0x9f9887;
  const cap = dark ? 0x676263 : white ? 0xfff6dc : 0xc4baa2;
  const rock = dark ? 0x3a3639 : 0x716c61;
  const slab = dark ? 0x585256 : 0x89836e;
  const shades = [stone,stone,cap,slab,rock];
  const blockColour = () => shades[floor(rand()*shades.length)];
  const surfaces = [];
  function walk(x,z) {
    let y = ground(x,z);
    for (const fn of surfaces) y = max(y,fn(x,z));
    return y;
  }
  registerFloor?.(walk);

  const guldur = id==='dol-guldur';
  const wooded = !dark || guldur;

  // Eroded basalt beds meet on steep, offset joints. Each face carries
  // the same points through successive strata, broken by short shelves.
  function basalt(x,z,y,w,h,a) {
    const n=11, phase=rand()*turn;
    const edge=Array.from({length:n},(_,i)=>{
      const t=turn*i/n;
      const r=.8+.34*rand();
      return [r*sin(t),r*cos(t),.74+.3*rand()];
    });
    const weathered=rand()<.44;
    const lean=.26*sin(phase), drop=.16*sin(a*5+phase);
    const bands=[[-1,1.39,.39],[.17,1.22,.57],[.39,1.16,.71],[.43,.97,.9],
      [.51,.96,.61],[.78,.9,.77],[.83,.96,.82],[.88,.77,1],[1,.72,.89]];
    let prev;
    for (const [rise,width,lit] of bands) {
      const row=edge.map(([dx,dz,top],i)=>{
        const fracture=width*(1+.084*cos(3*i+phase+4*rise));
        const u=w*(dx*fracture+lean*rise),v=w*.72*dz*fracture;
        const height=rise<0 ? -max(4,2*w) : h*rise*(top+dx*drop);
        const mossy=weathered && (rise>.85 || (rise>.41 && rise<.5));
        return point(x+u*cos(a)+v*sin(a),y+height,z+v*cos(a)-u*sin(a),
          mossy?0x596044:i%3?0x5e5854:0x494447,lit*(.9+.17*cos(i+phase)),true);
      });
      if(prev) for(let i=0;i<n;i++) quad(prev[i],prev[(i+1)%n],row[(i+1)%n],row[i]);
      prev=row;
    }
    const top=point(x+w*lean*cos(a),y+h*.97,z-w*lean*sin(a),weathered ? 0x53613b : slab,1,true);
    for(let i=0;i<n;i++) quad(prev[i],prev[(i+1)%n],top,top);
  }

  // A low pan and a broken iron basket around each fire. Inset tongues
  // use the same emissive colours as the scattered lights in the citadel.
  function watchFire(x,z,y,size) {
    lathe(x,z,y,size,size,[[-.6,.78],[.12,1],[size*.4,.69],[size*1.1,.6],[size*1.4,1.28]],slab,10);
    lathe(x,z,y+size*1.33,size,size,[[0,1.25],[size*.6,1.51]],iron,12);
    for(let j=0;j<9;j++){
      const a=j*turn/9;
      const px=x+size*.65*sin(a),pz=z+size*.65*cos(a);
      const h=size*(1.5+.5*cos(a*4+z));
      lathe(px,pz,y+size*1.81,size*.55,size*.55,[[0,1],[h*.47,.84],[h,0]],j%2?fire:0xf1a54c,7);
      box(x+size*1.34*sin(a),z+size*1.34*cos(a),y+size*1.68,.14,.19,size,iron,a);
    }
  }
  // Split the exposed outer beds along an inclined fault. Each stone has
  // a wide submerged foot, sharp shoulders and a chipped sloping crown.
  function crag(x,z,y,w,h,a) {
    const colour = rand()<.55 ? rock : blockColour();
    const lean = w*(rand()-.39);
    const rings = [[-1.86,1.48],[.26,1.08],[.75,.74],[1,.43]];
    const profile = Array.from({length:7},(_,i) => {
      const t = i*turn/7;
      const radius = w*(.6+.45*rand());
      return [radius*sin(t),radius*cos(t)*.74,.75+.46*rand()];
    });
    let last;
    for (const [f,s] of rings) {
      const row=profile.map(([dx,dz,d])=>{
        const u=dx*s+lean*f*.61,v=dz*s;
        return point(x+u*cos(a)+v*sin(a), y+(f<0 ? -max(h,w*2.3) : h*f*d),
          z+v*cos(a)-u*sin(a),colour,.39+max(f,0)*.52+rand()*.2,true);
      });
      if (last) for (let i=0;i<7;i++) quad(last[i],last[(i+1)%7],row[(i+1)%7],row[i]);
      last=row;
    }
    for (let i=1;i<6;i++) quad(last[0],last[i],last[i+1],last[0]);
  }

  function court(x,z,r,y,depth=r,cliffs=true) {
    // The circular podium of the Seat is deliberate. Broken courts
    // elsewhere dissolve into cracked ledges and a long apron of scree.
    if (!cliffs) {
      lathe(x,z,y,r,depth,[[-.5,1,.48],[0,1]],stone,40);
      surfaces.push((u,v) => ((u-x)/r)**2+((v-z)/depth)**2 < 1 ? y : -Infinity);
    } else {
      const n=96, phase=rand()*turn;
      const edge = a => .899+.044*sin(5*a+phase)+.03*cos(9*a)+.018*sin(19*a);
      const apron = a => .48+.24*sin(3*a+phase)+.1*cos(11*a)+.15*sin(7*a);
      const bands=[0,.18,.33,.49,.71,.86,1];
      const profile=[];
      for (let i=0;i<n;i++) {
        const a=turn*i/n;
        const row=bands.map(t=>{
          const f=edge(a)+t*(.33+apron(a));
          const u=x+r*sin(a)*f,v=z+depth*cos(a)*f;
          const base=walk(u,v);
          const h=y+(base-y)*Math.pow(t,.78+.57*sin(a*6+phase)**2)
            + min(5,r*.092)*sin(t*PI)*(rand()-.34)-t*t*.53;
          return {u,v,h};
        });
        profile.push(row);
      }
      const summit=point(x,y,z,slab,.88);
      for (let i=0;i<n;i++) {
        const row=profile[i],next=profile[(i+1)%n];
        const vertex=({u,v,h},col,l=1) => point(u,h,v,col,l);
        quad(summit,vertex(row[0],slab),vertex(next[0],slab),summit);
        for (let j=0;j<bands.length-1;j++) {
          const col=wooded && rand()<.28+j*.081 ? (dark ? 0x3a4431 : 0x687035) : rand()<.7 ? rock : slab;
          const shade=.62+.31*rand();
          quad(vertex(row[j],col,shade),vertex(next[j],col,shade*.89),
            vertex(next[j+1],col,shade*.73),vertex(row[j+1],col,shade*.81));
        }
      }
      // Reuse the sampled ledges for the walk camera and the scatter.
      surfaces.push((u,v)=>{
        const dx=(u-x)/r,dz=(v-z)/depth,dist=hypot(dx,dz);
        if (dist>2.6) return -Infinity;
        const a=atan2(dx,dz), t=(dist-edge(a))/(.33+apron(a));
        if (t<=0) return y;
        if (t>=1) return -Infinity;
        let k=1;
        while (t>bands[k]) k++;
        const b=(a/turn+1)*n;
        const yAt=row=>row[k-1].h+(row[k].h-row[k-1].h)*(t-bands[k-1])/(bands[k]-bands[k-1]);
        const left=yAt(profile[floor(b)%n]),right=yAt(profile[(floor(b)+1)%n]);
        return left+(right-left)*(b-floor(b));
      });
      // Fractured crests follow the exposed seams. The road up from
      // the south and the middle of the bridge stay clear.
      const count = ceil(4.1*r);
      for (let i=0;i<count;i++) {
        const a=turn*i/count, f=.76+rand()*.79;
        const u=x+r*f*sin(a),v=z+depth*f*cos(a);
        if ((v>z && abs(u-x)<4.8) || (id==='tharbad' && abs(v*.6-u*.8)<7)) continue;
        const h=walk(u,v);
        const ridge=.33+.62*sin(3*a+phase)**2+.26*rand();
        const w=(.025+rand()**2*.132)*r;
        const rise=w*ridge*(dark ? 2.85 : 1.36);
        if (guldur) {
          // Keep a low, broad field of scree in front of the entrance
          // and reserve the larger cliff faces for the northern crown.
          const shoulder=.45+.36*cos(4*a+phase)**2+.25*max(0,-cos(a));
          if (v<23 || abs(u)>12) basalt(u,v,h,w*1.32,w*shoulder*(v>8?.85:1.54),a);
        } else crag(u,v,h,w,rise,a);
        if (wooded && i%3===0) {
          const px=u+w,pz=v-w;
          tree(px,pz,2+rand()*(dark ? 12 : 6),rand()<.6 ? 0x596332 : 0x36462d,walk(px,pz)-.3);
        }
        if (i%5===0) rubble(u,v,w+3,12,min(2,w*.56));
      }
      for (let i=0;i<r*.81;i++) {
        const a=rand()*turn, t=.35+rand()*.54;
        const u=x+r*sin(a)*t,v=z+depth*cos(a)*t;
        if (abs(x-u)<4 && v>z) continue;
        rubble(u,v,4,10,.87);
        if (wooded && !white) {
          const w=1.4+rand()*3.7;
          lathe(u,v,y,w,w*.63,[[-.17,1.14,.48],[.21,.86,.68],[.37,.35]],dark ? 0x464933 : moss,8);
          tree(u,v,1.38+rand()*4.83,0x616530,y);
        }
      }
    }
    // Laid radial paving, with the old drain channels left between rings.
    for (let j=1;j<=5;j++) {
      const n = 14*j;
      for (let i=0;i<n;i++) {
        if (cliffs && (j===5 || rand()<.17)) continue;
        const paved = rand()<.74 ? slab : stone;
        function corner(k,t) {
          const a = (i+k+j*.5)*turn/n;
          return point(x+r*t*sin(a),y+.055,z+depth*t*cos(a),paved,.71+.25*rand());
        }
        const t = (j-1)*.19, end=j*.19-.004;
        quad(corner(0,t),corner(.98,t),corner(.98,end),corner(0,end));
      }
    }
  }

  function stairs(x,z,y,n,w,a=0,rise=.19,run=.38) {
    const c=cos(a), s=sin(a);
    for (let i=0;i<n;i++) {
      const u=x+s*run*i,v=z+c*run*i,h=y-i*rise;
      const foot = min(ground(u,v)-.4,h-.8);
      box(u,v,foot,w,run+.015,h-foot,i%4 ? stone : cap,a);
      for (const k of sides) {
        const b = k*(w/2+.24);
        box(u+c*b,v-s*b,h-.8,.58,run+.025,i%9 ? 1.07 : 1.61,slab,a);
      }
    }
    surfaces.push((u,v) => {
      const d = (u-x)*s+(v-z)*c;
      return abs((u-x)*c-(v-z)*s)<w/2 && d>=-run*.5 && d<(n-.5)*run
        ? y-Math.round(d/run)*rise : -Infinity;
    });
  }

  // Extend the outside flights to a natural landing. On a mountainside
  // the compressed world can meet the gate dozens of steps sooner.
  function approach(x,z,y,w,rise=.21) {
    let n=1;
    while (n<240 && ground(x,z+n*.38)<y-n*rise) n++;
    stairs(x,z,y,n+1,w,0,rise);
  }

  function rubble(x,z,r,count,scale=1) {
    for (let i=0;i<count;i++) {
      const a = rand()*turn, d = r*rand();
      const u=x+d*sin(a),v=z+d*cos(a),w=scale*(.19+rand()**2*1.43);
      const y=walk(u,v);
      if (i%3) box(u,v,y-w*.34,w,w*.64,w*(.54+rand()*.38),blockColour(),a);
      else lathe(u,v,y,w,w*.68,[[-w*.53,.9],[w*.21,.76],[w*.62,.22]],rock,5);
    }
  }

  // Broken curtain walls are laid by course. Varying the height of whole
  // sections leaves recognisable sockets for doors and collapsed parapets.
  function curtain(x,z,u,v,y,h,broken=false) {
    const d = hypot(u-x,v-z), a=atan2(z-v,u-x);
    const n = ceil(d/2.3);
    for (let i=0;i<n;i++) {
      const t=(i+.5)/n, px=x+(u-x)*t,pz=z+(v-z)*t;
      const height = broken ? h*max(.03,.61+.42*sin(7*t+x)+.09*sin(i)+rand()*.2) : h;
      const base = min(y-1.6,ground(px,pz)-1);
      box(px,pz,base,d/n+.03,2.7,y+height-base,stone,a);
      for (let j=1;j<height;j+=1.09) {
        if (rand()<.57) continue;
        box(px,pz,y+j-.4,d/n-.05,2.82,.91,blockColour(),a);
      }
      box(px,pz,y+height-.08,d/n+.07,3.15,.47,broken ? blockColour() : cap,a);
      if (!broken) {
        box(px,pz,y+height+.29,1.26,2.99,1.38,stone,a);
        if (dark) lathe(px,pz,y+height+1.55,.5,.64,[[0,1],[1.8+rand()*1.7,0]],iron,4);
      }
      if (!(i%4)) box(px,pz,base,1.35,4,y+height-base-.34,slab,a);
      if (broken && height<h*.44) rubble(px,pz,4,12);
    }
  }

  // Build each vault with individually cut stones, leaving the centre
  // open. A partial arc ends on its pier rather than floating at the crown.
  function arch(x,z,y,r,spring,depth,a=0,broken=false) {
    const c=cos(a), s=sin(a), w=r*.22;
    for (const k of sides) {
      const b=k*(r+w*.6);
      box(x+c*b,z-s*b,y-.36,w*1.44,depth,spring+.4,stone,a);
      for (const dy of [0,spring-.3]) box(x+c*b,z-s*b,y+dy,w*1.89,depth+.44,.41,cap,a);
    }
    const n=19;
    for (let i=0;i<n;i++) {
      if (broken && i>4 && i<16) continue;
      const colour = i===9 ? cap : rand()<.83 ? stone : slab;
      const p = (j,k,l) => {
        const b=PI*j/n,rad=r+k*w*(i===9 ? 1.36 : 1),dx=cos(b)*rad,dz=l*depth*.5;
        return point(x+dx*c+dz*s,y+spring+rad*sin(b),z+dz*c-dx*s,colour,k ? 1 : .61);
      };
      for (const l of sides) quad(p(i,0,l),p(i,1,l),p(i+.996,1,l),p(i+.996,0,l));
      for (const k of [0,1]) {
        quad(p(i,k,-1),p(i,k,1),p(i+.996,k,1),p(i+.996,k,-1));
        quad(p(i+k,0,-1),p(i+k,1,-1),p(i+k,1,1),p(i+k,0,1));
      }
    }
  }

  function tower(x,z,y,r,h,style='iron') {
    const ruin=style==='broken', pearl=style==='ivory', n=pearl ? 16 : 12;
    const base=min(y-2,ground(x,z)-2);
    const top=ruin ? h*.58 : h;
    lathe(x,z,y,r,r,[[base-y,1.21,.41],[0,1.19,.67],[h*.12,1.04],[top-.85,.91],[top,.94]],stone,n);
    for (const dy of [h*.11,top*.67,top-.68])
      lathe(x,z,y+dy,r,r,[[-.37,1,.6],[0,1.07],[.45,1.06]],cap,n);
    for (let i=0;i<n;i++) {
      const a=i*turn/n, s=sin(a), c=cos(a);
      const block=(d,b,w,t,l,col)=>box(x+s*d,z+c*d,y+b,w,t,l,col,a);
      const crest = ruin ? h*max(.61,.76+.21*cos(a*2+x)+rand()*.06) : h;
      if (ruin) {
        for (let b=top-.4; b<crest; b+=1.19) {
          if (b>crest-2 && rand()<.3) break;
          block(r*.81,b,r*.46,1.74,1.17,blockColour());
        }
      }
      block(r*.98,-1,r*.136,r*.29,top*.69+1,slab);
      block(r*.99,top*.69,r*.17,r*.33,.54,cap);
      block(r*.98,top*.69,r*.095,r*.18,top*.28,stone);
      if(guldur && r>=10 && i%2===0){
        // Light through the jagged breaches in the upper watch room.
        const angle=a+PI/n, u=x+sin(angle)*r*.78, v=z+cos(angle)*r*.78;
        box(u,v,y+top+.6,2,.7,5.2,iron,angle);
        box(u,v,y+top+.8,1.23,.79,4.53,0xf1a54c,angle);
        box(u,v,y+top+2.1,1.5,.91,.25,iron,angle);
      }
      // Narrow recessed openings in the facets between the ribs.
      const yaw=a+PI/n;
      for (let b=4.5;b<top-2;b+=5.25) {
        if ((i%2) && !pearl) continue;
        const d=r*(1.06-.14*b/top)*cos(PI/n);
        const u=x+d*sin(yaw),v=z+d*cos(yaw);
        box(u,v,y+b,r*.126,.46,2.43,iron,yaw);
        if (!ruin && rand()<.37) box(u,v,y+b+.23,r*.059,.52,1.79,fire,yaw);
        if (guldur && ((i+floor(b)+floor(x))%3 || r>=10)) {
          const bright=r>=10 && b>top*.49;
          box(u,v,y+b+.14,r*(bright?.106:.076),.69,bright?2.21:1.88,bright?fire:0xf1a54c,yaw);
          box(u,v,y+b+1.39,r*.14,.74,.13,iron,yaw);
        }
        box(u,v,y+b-.23,r*.19,.81,.25,cap,yaw);
      }
      if (ruin) continue;
      block(r,h-.57,r*.41,r*.35,1.18,slab);
      block(r,h+.41,r*.25,r*.22,pearl ? .64 : 1.91,stone);
      if (style==='iron') {
        const height = i%3 ? r*.6 : r*1.52;
        lathe(x+r*s,z+r*c,y+h+2,r*.138,r*.138,[[0,1.2],[height*.26,.64],[height,0]],iron,5);
        if (!(i%3)) {
          block(r*1.17,h*.64,.58,.59,h*.44,iron);
          for(let j=0;j<6;j++) block(r*1.23,h*.63+j*1.22,1.93-j*.13,.19,1.24,0x672d23);
        }
      }
    }
    if (pearl || style==='spire') {
      const colour = pearl ? copper : iron;
      const height=pearl ? r*1.57 : r*2.43;
      lathe(x,z,y+h,r,r,[[0,1.15,.54],[1,1.21],[height*.31,.71],[height,.073]],colour,n);
      lathe(x,z,y+h+height,.45,.45,[[-.31,1],[.8,1],[4,0]],gold,6);
    }
    if (style==='spire' || (ruin && fallen)) {
      // Broken iron lancets, surviving braces and split capstones. The
      // needles are grouped on the north side of the former watch room.
      for (let j=0;j<12;j++) {
        const a=turn*j/12;
        if (ruin && rand()<.42) continue;
        const u=x+r*.96*sin(a),v=z+r*.96*cos(a);
        const b=y+top*.72;
        const rise=r*(.77+rand()*1.3)+top*.28;
        lathe(u,v,b,r*.101,r*.12,[[0,1.8,.43],[rise*.34,.91],[rise*.56,1.3],[rise*.63,.83],[rise,0]],iron,5);
        box(u,v,b-.45,r*.18,1.63,top*.24,slab,a);
        box(u,v,b+top*.16,r*.21,2.2,.52,cap,a);
      }
    }
    if (ruin) rubble(x+r,z+r*.64,r*.78,37,1.6);
  }

  function woodland(r,n) {
    for (let i=0;i<n;i++) {
      const a = rand()*turn, d = r*(1+rand()*.79);
      const x = sin(a)*d,z=cos(a)*d;
      if (z>0 && abs(x)<9) continue;
      tree(x,z,6+rand()*15,rand()<.5 ? 0x687333 : 0x485730,walk(x,z));
    }
  }

  if (id==='teeth-of-mordor') {
    // A seam between the iron leaves, flanked by winch drums and counterweights.
    for (const k of sides) {
      court(k*65,0,31,19,33);
      tower(k*65,0,19,17,91,'iron');
      curtain(k*26,0,k*57,0,1,31);
      curtain(k*74,-3,k*123,-31,7,19);
      box(k*12.57,0,-8,25,6,40,iron);
      for (let i=0;i<10;i++) {
        const x=k*(1.33+i*2.5);
        box(x,0,0,1.69,6.67,32,rock);
        lathe(x,0,31,1.22,1.34,[[0,1],[3,.7],[6+i%3*2,0]],iron,4);
        for (let b=2;b<=30;b+=4) box(x,0,b,.51,7.59,.54,rust);
      }
      for (let b=1.48;b<32;b+=4) box(k*12.66,0,b,25.3,7.04,1.29,iron);
      for (let i=0;i<32;i++) {
        const x=k*(26+i*.7), y=31-i*.48;
        box(x,4,y,1.36,i%2 ? .56 : 1.11,1.32,rust);
      }
      rubble(k*43,16,20,156,2.2);
    }
    return;
  }
  if (id==='tower-of-cirith-ungol' || id==='durthang') {
    const high = id==='durthang';
    const y = high ? 39 : 9;
    court(0,0,49,y,47);
    for (const k of sides) {
      curtain(k*6,37,k*34,21,y,10);
      curtain(k*34,21,k*24,-31,y,13);
      tower(k*32,20,y,6.4,high ? 31 : 20);
      rubble(29*k,6,6,51);
    }
    arch(0,37,y,5,6,5);
    approach(0,46,y,8,.22);
    if (high) {
      tower(-15,-16,y,14,57,'spire');
      tower(12,-17,y,11,42);
      curtain(-17,-30,17,-30,y,22);
    } else {
      for (let i=0;i<3;i++) {
        const r = 22-i*6, b = y+i*22;
        tower(0,-9-i*4,b,r,22,i===2 ? 'iron' : 'guard');
        // Crooked timber balconies cling to the outer edge of each terrace.
        for (let j=-3;j<=3;j++) {
          const a=j*.41, x=sin(a)*r,z=cos(a)*r-9-i*4;
          box(x,z,b+13,r*.42,4.1,.51,oak,a);
          for (const k of sides) box(x+cos(a)*k*r*.16,z-sin(a)*k*r*.16,b+8,.34,1.1,7,oak,a);
          box(x+sin(a)*1.86,z+cos(a)*1.86,b+14.57,r*.42,.22,.26,rust,a);
        }
      }
    }
    return;
  }
  if (fallen) {
    const north=id==='carn-dum',y=north ? 21 : 26;
    court(0,-8,67,y,57);
    if (north) {
      // The western keep survives, looking down the cleft between the two halls.
      tower(-25,-24,y,14,62,'spire');
      tower(18,-26,y,15,58,'broken');
      for (const side of sides) {
        curtain(48*side,-29,39*side,25,y,18,true);
        for (let j=0;j<5;j++) {
          arch(25*side,19-9*j,y,3.6,9,2,PI/2,j===2);
        }
      }
      curtain(-42,-33,31,-38,y,28,true);
    } else {
      // Three rings of ruined masonry climb a wooded basalt plug.
      court(-8,-21,31,y+12,27);
      tower(-16,-25,y+12,12,52,'broken');
      tower(9,-18,y+12,6,34,'broken');
      stairs(-7,5,y+12,56,5,0,.215);
      for (let i=-9;i<=9;i++) {
        if (i===0 || i===-6) continue;
        const a=i*.322;
        arch(40*sin(a),36*cos(a)-8,y,4.92,8+2*cos(a),2.5,a,i%4===1);
      }
      // Fractured west gallery, reached by a bridge from the high keep.
      tower(-45,-7,y,6,40,'broken');
      arch(-32,-9,y,9,4.5,4,-.11);
      for (let i=0;i<17;i++) {
        const x=-45+i*1.47,z=-10+i*.15;
        box(x,z,y+14.4,1.51,4.8,1.11,stone,-.11);
        for (const k of sides) if (rand()>.38)
          box(x,z+2.17*k,y+15.34,1.31,.64,1.82*rand()+.47,blockColour(),-.11);
      }
      woodland(75,117);
    }
    for (const k of sides) {
      tower(k*32,23,y,8.5,k<0 ? 25 : 37,'broken');
      curtain(k*31,24,k*9,39,y,12,true);
      rubble(k*13,34,12,83);
    }
    arch(0,38,y,6.67,9,3,0,north);
    if(guldur){
      // A paved threshold between the gate and the first stair landing.
      for(let i=0;i<9;i++) box(0,35+i*1.53,ground(0,35+i*1.53)-1,9.5,1.56,
        y-ground(0,35+i*1.53)+1.11,i%2 ? slab : stone);
      surfaces.push((x,z)=>abs(x)<4.75 && z>34 && z<=48 ? y+.11 : -Infinity);
      for(const k of sides){
        watchFire(7.54*k,41.23,y,1.37);
        box(7.54*k,41.23,y-14,4.76,4.71,14.1,stone);
        // The lifted grate leaves the old path open through the arch.
        for(let i=1;i<6;i++) {
          const x=i*1.04*k, bottom=y+7.4+.66*sin(x*1.72);
          box(x,38,bottom,.24,.27,y+16.75-bottom,iron);
          lathe(x,38,bottom,.22,.22,[[-.76,.066],[0,1]],iron,5);
        }
        for(let i=0;i<4;i++){
          const z=49+9.2*i, floor=y-.25*(z-48)/.38;
          box(4.15*k,z,ground(4.15*k,z)-1,2.1,2.5,floor-ground(4.15*k,z)+1,stone);
          watchFire(4.15*k,z,floor,.62);
        }
        watchFire(-7+3.17*k,7,y+11,.84);
      }
      box(0,38,y+9,13.7,.39,.38,iron);
      box(0,38,y+12,12.5,.37,.34,iron);
      for(let i=0;i<18;i++){
        const a=i*turn/18;
        if (cos(a)>.83) continue;
        tree(64*sin(a),-7+52*cos(a),7+5*rand(),i%2?0x415237:0x6f562d,walk(64*sin(a),-7+52*cos(a))-.32);
      }
    }
    approach(0,48,y,6,.25);
    return;
  }
  if (id==='tower-hills') {
    for (const [x,z,r,h,y] of [[-57,-9,9,64,12],[5,18,8,44,7],[55,-22,7,36,15]]) {
      court(x,z,21,y);
      tower(x,z,y,r,h,'ivory');
      approach(x,z+20,y,4);
      for (let i=-5;i<=5;i++) {
        if (!i) continue;
        const a = i*turn/11;
        arch(x+17*sin(a),z+17*cos(a),y,3.78,4,1.53,a);
      }
    }
    woodland(89,58);
    return;
  }
  if (id==='tharbad') {
    // A breach in the bridge exposes the river between the surviving piers.
    const a=-.93,s=sin(a),c=cos(a);
    for (const k of sides) {
      const x=k*107*c,z=-k*107*s;
      court(x,z,22,10,25);
      tower(x-11*s,z-11*c,10,7,18,'broken');
      rubble(x+8*s,z+8*c,8,39);
      for (let j=0;j<4;j++) {
        const u=k*(12.4+j*24);
        arch(c*u,-s*u,-6,9.98,5.3,9,a,!j);
        if (!j) continue;
        box(c*u,-s*u,9.76,24.1,10,1.34,stone,a);
        for (let i=-4;i<=4;i++) for (const m of sides) {
          if (rand()<.33) continue;
          box(c*(u+i*2.63)+m*s*4.57,-s*(u+i*2.63)+m*c*4.57,11.08,2.65,.83,rand()*1.7,cap,a);
        }
      }
    }
    surfaces.push((x,z) => abs(x*s+z*c)<5 && abs(x*c-z*s)>24 && abs(x*c-z*s)<96 ? 11.1 : -Infinity);
    return;
  }
  if (id==='amon-hen' || id==='amon-lhaw') {
    const sight=id==='amon-hen', y=sight ? 13 : 16;
    court(0,0,25,y);
    woodland(32,87);
    for (let j=0;j<6;j++) court(0,-3,10-j*.62,y+j*.42+.41,10-j*.62,false);
    approach(0,24,y,4.7,.204);
    for (let i=1;i<14;i++) {
      const a=i*turn/14;
      const x=18*sin(a),z=18*cos(a);
      if (sight && i%3) {
        rubble(x,z,4,24,.88);
        continue;
      }
      arch(x,z,y,3.22,sight ? 5 : 9.2,1.72,a,i%3===2);
      rubble(x,z,3,15);
    }
    if (sight) {
      box(0,-4,y+2.5,4.6,3.6,.93,cap);
      box(0,-5.5,y+3,4.6,.79,4.21,stone);
      for (let j=-4;j<=4;j++) {
        const h=4.7-.21*abs(j);
        box(j*.42,-5.07,y+3,.37,.21,h,cap);
        box(j*.42,-5.07,y+h+3,.39,.33,.19,gold);
      }
      for (const k of sides) {
        for (let j=0;j<9;j++) {
          const a=k*(.36+j*.26);
          const x=sin(a)*11,z=cos(a)*11-3;
          box(x,z,y-.12,2.79,1.12,.93+rand()*.8,blockColour(),a);
          rubble(x,z,1.4,6,.49);
        }
        box(k*1.97,-4,y+3,.67,3.64,1.53,stone);
        lathe(k*2,-5.5,y+3,.51,.51,[[0,1],[4,1],[5.7,0]],cap,8);
      }
    } else {
      for (let i=0;i<8;i++) {
        const a=turn*i/8;
        lathe(sin(a)*5,cos(a)*5-3,y+2.5,.7,.7,[[0,1.33],[.45,1],[8,.72],[8.5,1.23]],cap,10);
      }
      lathe(0,-3,y+11,6.38,6.38,[[0,1],[.7,1.05],[3.6,.63],[4.45,0]],copper,16);
    }
    return;
  }

  const lake = id==='annuminas',y = lake ? 7 : 9;
  court(0,0,75,y,65);
  if (lake) {
    // A collapsed lakeside colonnade and a round hall with one rib
    // of the old vault still standing above its mosaic.
    court(-6,-14,26,y+1);
    for (let i=0;i<16;i++) {
      const a=i*turn/16;
      if (i===3 || i===11) continue;
      arch(21*sin(a)-6,21*cos(a)-14,y+1,3.29,12,1.87,a,i%5===0);
    }
    arch(-6,-14,y+1,17,14,2.4);
    tower(43,-7,y,9,31,'broken');
    for (let i=-4;i<=4;i++) arch(i*11,28,y,4.46,6.1,2.1,0,i===-2 || i===3);
  } else {
    curtain(-46,-38,46,-38,y,15,true);
    for (const k of sides) {
      tower(k*39,-29,y,12,k<0 ? 28 : 45,'broken');
      curtain(k*51,-29,k*52,24,y,12,true);
      for (let j=-3;j<=3;j++) arch(k*19,j*9,y,3.58,9.3,2.28,PI/2,j%2===1);
      tower(k*14,38,y,8,k<0 ? 23 : 17,'broken');
      curtain(k*9,42,k*42,37,y,9,true);
    }
    arch(0,39,y,6,7,4);
  }
  approach(0,64,y,7);
  for (let i=0;i<23;i++) {
    const a=i*2.4,r=30+rand()*29;
    const x=sin(a)*r,z=cos(a)*r*.9;
    if (abs(x)<6 && z>0) continue;
    rubble(x,z,6,34);
    if (rand()<.45) tree(x,z,5+6*rand(),moss,walk(x,z));
  }
  woodland(85,57);
}
