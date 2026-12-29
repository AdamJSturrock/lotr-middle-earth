// Bee pastures west of Mirkwood. The broad gable faces the garden (+Z).
// All timbers and the two outbuildings use the same local metre scale.
const { abs, cos, sin, min, max, hypot, PI } = Math;
const oak=0x794e31, bark=0x4b3122, pine=0x9c6842, iron=0x352f28;
const stone=0x998a75, honey=0xc99b50, light=0xffbd63;
const sides=[-1,1];

export function homestead({box,lathe,ground,tree,vent,point,quad,registerFloor},id) {
  let seed=793;
  for (const ch of id) seed=Math.imul(seed,31)+ch.charCodeAt(0);
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];

  // Square-cut rafters, knee braces and split rails between any two joints.
  function beam(x,y,z,u,v,w,r,col=oak) {
    const dx=u-x,dy=v-y,dz=w-z, span=hypot(dx,dz), length=hypot(span,dy);
    const c=span ? dx/span : 1, s=span ? dz/span : 0;
    const end=(a,b,d)=>sides.flatMap(k=>[k,-k].map(j=>
      point(a+r*(k*s-j*c*dy/length),b+r*j*span/length,d-r*(k*c+j*s*dy/length),col,j<0?.68:1)));
    const from=end(x,y,z), to=end(u,v,w);
    quad(...from);
    quad(...to);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(from[i],from[j],to[j],to[i]);
    }
  }

  // Thatch courses bow between the gables. Each strip shares its edge
  // with the next so that even the underside is closed against the sky.
  function thatch(x,z,y,half,depth,rise,bulk) {
    const n=Math.ceil(depth/.17);
    for(const k of sides) {
      let last;
      for(let i=0;i<=n;i++) {
        const t=i/n, v=z+(t-.5)*depth;
        const sag=sin(t*PI)*bulk*.88, ridge=y+rise-sag;
        const row=[], shade=.77+.35*rand();
        for(const [run,h,tint] of [[0,ridge,.96],[.11,ridge-.06*rise,1],
          [.44,y+rise*.48-sag*.4,.93],[.81,y+rise*.145,.91],[1,y,.82],
          [.994,y-bulk*(.83+.21*rand()),.48],[.72,y+.21*rise-bulk,.42],[0,ridge-bulk,.45]]) {
          row.push(point(x+k*run*(half+bulk*.14*rand()),h+.04*rand(),v,0xc39c59,tint*shade));
        }
        if(last) for(let j=1;j<row.length;j++) quad(last[j-1],last[j],row[j],row[j-1]);
        if(!i || i===n) for(let j=0;j<3;j++) quad(row[j],row[j+1],row[6-j],row[7-j]);
        last=row;
      }
      for(const side of sides) {
        const g=z+side*(depth/2+.025);
        beam(x+k*half,y-bulk*.45,g,x+k*half*.44,y+.48*rise-bulk*.45,g,bulk*.29,bark);
        beam(x+k*half*.44,y+.48*rise-bulk*.45,g,x-k*half*.11,y+rise+bulk*.53,g,bulk*.29,oak);
      }
    }
  }

  function lantern(x,z,y) {
    box(x,z,y,.32,.32,.56,light);
    for(const h of [0,.55]) box(x,z,y+h,.41,.41,.085,iron);
    for(const k of sides) for(const l of sides) box(x+.156*k,z+.156*l,y,.04,.04,.58,iron);
  }

  function hall(x,z,width,depth,h,rise,main) {
    const y=ground(x,z)+.72, f=z+depth/2, a=width/2;
    box(x,z,y-2,width+.42,depth+.42,2.12,stone);
    box(x,z,y,width,depth,h,oak);
    thatch(x,z,y+h+.42,a+1.18,depth+2.6,rise,main?.72:.44);
    for(const k of sides) {
      const side=x+a*k, end=z+k*depth/2;
      const bays=main ? 7 : 3;
      for(let i=0;i<=bays;i++) {
        const v=f-depth*i/bays;
        box(side,v,y,.5,.5,h+.21,bark);
        box(side,v,y-.2,.65,.67,.78,stone);
        if(i===bays) continue;
        const mid=v-depth/bays*.5;
        for(const sign of sides) {
          beam(side,y+h-1.7,mid+sign*depth/bays*.5,side+k*.76,y+h-.05,mid+sign*.56,.14,pine);
        }
        box(side+.04*k,mid,y+h*.45,.11,1.6,1.23,light);
        for(let j=-2;j<=2;j++) box(side+.11*k,mid+j*.395,y+h*.45,.11,.085,1.26,bark);
        box(side+.15*k,mid,y+h*.45-.13,.34,1.97,.16,oak);
      }
      for(const lift of [.51,h-.28]) box(side,z,y+lift,.4,depth+.7,.34,pine);
      // A solid gable behind staggered boards, with paired slotted lights.
      const u=end+.04*k;
      const base=point(x-a,y+h-.02,u,bark), apex=point(x,y+h+rise,u,bark);
      quad(base,point(x+a,y+h-.02,u,bark),apex,apex);
      for(let j=-20;j<=20;j++) {
        const length=(1-abs(j)/21)*rise;
        box(x+j*a/20.5,u,y+h-.16,a/21,.17,length+.23,pick([oak,pine,0x815735]));
      }
      box(x,u,y+h-.28,width+.55,.45,.41,bark);
      if(!main) continue;
      for(const sign of sides) {
        beam(x,y+h-.12,u+.21*k,x+sign*5.6,y+h+1.98,u+.21*k,.15,bark);
        for(let j=0;j<4;j++) box(x+sign*(.53+j*.39),u+.14*k,y+h+1.68,.21,.11,2.28-j*.42,light);
        for(let j=0;j<3;j++) {
          const dx=x+sign*(4.25+j*.75);
          box(dx,u+.06*k,y+1.49,.54,.19,1.81,light);
          box(dx,u+.19*k,y+2.33,.55,.09,.11,bark);
        }
      }
      box(x,u,y+h-.31,.42,.53,rise+.55,bark);
    }
    const door=main ? 3.2 : 2.1;
    box(x,f+.12,y,door,.34,door+.5,bark);
    for(let i=-4;i<=4;i++) box(x+i*door/9,f+.31,y+.03,door*.104,.12,door+.32,oak);
    for(const k of sides) {
      box(x+k*door*.54,f+.25,y,.26,.36,door+.61,pine);
      for(const lift of [.63,door-.21]) box(x+k*door*.33,f+.4,y+lift,door*.31,.1,.16,iron);
    }
    if(!main) return;
    // Deep entrance porch, splayed braces, iron bands and sheltered lamps.
    box(x,f+2,y-1.42,7.6,4,1.52,stone);
    for(let i=0;i<5;i++) box(x,f+4.23+i*.43,y-1.4,5.3+i*.11,.46,1.36-i*.16,stone);
    for(const k of sides) {
      const post=x+3*k, front=f+3.48;
      box(post,front,y,.63,.63,4.36,bark);
      for(const lift of [.15,.85,3.6,4.11]) box(post,front,y+lift,.73,.73,.14,pine);
      beam(post,y+2.86,front,x+1.42*k,y+4.2,front,.17,oak);
      lantern(post,front+.49,y+2.03);
      box(post,front+.35,y+2.69,.2,.83,.13,bark);
      box(post,f+2,y+4,.51,4.63,.45,oak);
    }
    box(x,f+3.48,y+4.1,7.3,.46,.4,oak);
    thatch(x,f+2.12,y+4.58,4.13,5.31,2.62,.42);
    box(x,f+3.48,y+4.2,.25,.28,2.42,pine);
    box(x-2,z-2,y+h+2,1.33,1.48,rise-.79,stone);
    box(x-2,z-2,y+h+rise+1.12,1.57,1.73,.32,stone);
    vent(x-2,y+h+rise+1.46,z-2);
  }

  hall(0,-8,16,24,5.4,6.86,true);
  hall(21,-9,8,13,3.44,3.73,false);
  hall(-22,1,7.6,12,3.19,3.4,false);

  const lane=z=>3.17*sin((z-10)*.132)*min(1,max(0,(z-10)*.19));
  let prev;
  for(let i=0;i<116;i++) {
    const z=8.75+.54*i, row=[];
    for(const j of [-1,-.77,-.3,.33,.76,1]) {
      const x=lane(z)+j*(1.67+.48*rand());
      const h=ground(x,z)+(abs(j)===1 ? -.06 : .079)-max(0,i-109)*.022;
      row.push(point(x,h,z,abs(j)===1 ? 0x797a3d : 0xa58961,.79+.35*rand()));
    }
    if(prev) for(let j=1;j<row.length;j++) quad(prev[j-1],prev[j],row[j],row[j-1]);
    prev=row;
  }
  registerFloor((x,z)=>{
    if(abs(x)<8 && z>=-20 && z<=8) return ground(0,-8)+.82;
    if(z>=9 && z<=66 && abs(x-lane(z))<1.45) return ground(x,z)+.079;
    return -Infinity;
  });

  // Straw skeps stand on oak stools above the damp grass. Dark bands
  // pick out the individual coils and the entrance above each landing.
  for(let i=0;i<9;i++) {
    const x=8+i*1.53,z=11+1.14*cos(i*.76),y=ground(x,z);
    const r=.48+rand()*.19;
    box(x,z,y+.32,1.34,1.3,.16,oak);
    for(const k of sides) box(x+k*.48,z,y-.12,.16,1,.46,bark);
    const rows=[[0,.93,.53]];
    for(let j=0;j<=10;j++) {
      const radius=1-.005*j*j;
      rows.push([r*(.05+j*.14),radius,1],[r*(.14+j*.14),radius*.96,.73]);
    }
    rows.push([1.64*r,0]);
    lathe(x,z,y+.48,r,r,rows,honey,12);
    box(x,z+r,y+.48,.26,.09,.17,bark);
  }
  function rail(x,z,u,v,n) {
    let a=x,b=z,h=ground(x,z);
    for(let i=0;i<=n;i++) {
      const p=x+(u-x)*i/n,q=z+(v-z)*i/n,y=ground(p,q);
      box(p,q,y-.18,.22,.24,1.46+rand()*.2,bark);
      if(i) for(const lift of [.47,1.08]) beam(a,h+lift,b,p,y+lift,q,.076,oak);
      a=p;b=q;h=y;
    }
  }
  for(const k of sides) {
    rail(-1.1+k*2.4,37,k*33,37,12);
    rail(33*k,37,33*k,-39,28);
    rail(4.75*k,22,26*k,22,8);
    rail(26*k,22,26*k,9,5);
  }
  rail(-33,-39,33,-39,24);
  for(let j=0;j<6;j++) {
    const x=-15+j*1.74,z=14;
    box(x,z,ground(x,z)-.26,1.51,11,.61,0x644634);
    for(let i=0;i<14;i++) {
      const v=z+i*.74-4.8;
      lathe(x,v,ground(x,z)+.26,.67,.44,[[0,.67,.57],[.28,.94],[.48+rand()*.39,0]],
        pick([0x748444,0x838c4a,0x8da657,0x486849]),7);
    }
  }

  // Pasture, a small orchard and a windbreak. Leave the eyeline from
  // the southern path open, with taller trees behind the farm.
  for(let i=0;i<101;i++) {
    const a=-2.08+4.32*rand(),r=46+rand()*33;
    tree(r*sin(a),-r*cos(a),12+rand()*18,pick([0x50713c,0x466634,0x86934a,0x547039]));
  }
  for(let i=0;i<15;i++) {
    const x=-29+6.1*(i%5),z=26+Math.floor(i/5)*4.52;
    tree(x+rand(),z+rand(),4.9+rand()*3.13,0x809844);
  }
  for(let i=0;i<1280;i++) {
    const x=rand()*58-29,z=5+rand()*37;
    if(abs(x-lane(z))<2.24 || (z<10.5 && abs(x)<4) ||
      (z<20 && x< -5 && x> -16) || (z<9 && x< -16)) continue;
    const y=ground(x,z)-.04;
    const col=pick([0x8c993f,0xa0a64c,0x728733,0xbca454]);
    const h=.23+rand()*.43;
    for(let j=-2;j<=2;j++) {
      const u=x+j*.091,v=z+.21*sin(j*4),tip=y+h*(.58+rand()*.46);
      const t=point(u+j*.087,tip,v+.074,col,1.24);
      quad(point(u-.08,y,v,col,.44),point(u+.08,y,v,col,.48),t,t);
      if(j===1 && i%4===0) lathe(u+.087,v+.074,tip-.05,.093,.076,
        [[0,.5],[.067,1],[.12,0]],pick([0xf4ce4a,0xefaa30,0xffefd3,0x9864a5]),5);
    }
  }
}
