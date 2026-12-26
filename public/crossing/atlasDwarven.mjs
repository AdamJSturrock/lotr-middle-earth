// Halls cut into a mountainside. All measurements are metres in the local
// frame of the gate, with the positive z axis pointing down the approach.
const { sin, cos, PI, min, max, abs, hypot, floor } = Math;
const aspect = {
  erebor: 0, 'doors-of-durin': -87, 'east-gate': 130, gundabad: 0,
  'iron-hills': -24, moria: -165, ravenhill: -30, 'goblin-town': -138,
};
const iron = 0x372f2b, gold = 0xc7994e, ember = 0xf1a54c, black = 0x10131a;
const silver = 0xb9d4d6, timber = 0x623f2d, ash = 0x868177, sides = [-1,1];
const pick = (a,i) => a[Math.abs(i)%a.length];

export function dwarven(kit,id) {
  const angle = aspect[id]*PI/180, c = cos(angle), s = sin(angle);
  const west = id==='doors-of-durin', eastern = id==='east-gate', mine = id==='iron-hills';
  const orcs = id==='gundabad', deep = id==='moria', king = id==='erebor';
  const ruin = id==='ravenhill', goblin = id==='goblin-town';
  const rock = orcs || goblin ? 0x423c3d : eastern ? 0x8e9394 : mine ? 0x755345 : 0x495252;
  const stone = king ? 0x526a64 : deep ? 0x454553 : mine ? 0x945c44 : 0x787a78;
  const band = king || mine ? gold : deep || west ? silver : orcs ? 0x743931 : ash;
  const step = eastern ? 0x9b9891 : 0x777571;
  let state = 217 + id.length;
  const rand = () => (state = (Math.imul(state,1664525)+1013904223)>>>0) / 4294967296;
  const at = (x,z) => [x*c+z*s,z*c-x*s];
  const ground = (x,z) => kit.ground(...at(x,z));
  const point = (x,y,z,col,light=1) => kit.point(x*c+z*s,y,z*c-x*s,col,light);
  const box = (x,z,y,w,d,h,col,a=0) => kit.box(...at(x,z),y,w,d,h,col,angle+a);
  const lathe = (x,z,y,r,profile,col,n=8) => kit.lathe(...at(x,z),y,r,r,profile,col,n);
  const decks = [];
  // Only load-bearing surfaces block the camera. It must still be possible
  // to move beneath a lintel or through the lower reaches of a gallery.
  function deck(x,z,y,w,d,h,col=step) {
    box(x,z,y-h,w,d,h,col);
    decks.push([x,z,y,w/2,d/2]);
  }
  kit.registerFloor?.((x,z)=>{
    const u=x*c-z*s, v=x*s+z*c;
    let y=-Infinity;
    for (const [a,b,h,w,d] of decks) if (abs(u-a)<=w && abs(v-b)<=d) y=max(y,h);
    return y;
  });

  function strut(x,y,z,u,v,t,width,col) {
    const dx=u-x, dy=v-y, dz=t-z;
    const span=hypot(dx,dz), r=width*.5, l=hypot(span,dy);
    if (!l) return;
    const a=span ? dx/span : 1, b=span ? dz/span : 0;
    const ring=(x,y,z)=>sides.flatMap(k=>sides.map(j=>{
      const p=k*j*r, q=k*r;
      return point(x+p*b-q*a*dy/l,y+q*span/l,z-p*a-q*b*dy/l,col,.84+.14*k);
    }));
    const lo=ring(x,y,z), hi=ring(u,v,t);
    for (let i=0;i<4;i++) kit.quad(lo[i],lo[(i+1)%4],hi[(i+1)%4],hi[i]);
    kit.quad(...hi);
  }
  // Cracks continue across the stepped strata and spread at the talus.
  function crag(x,z,y,r,d,top,colour=rock,n=9) {
    const teeth=Array.from({length:n},()=>.74+.42*rand());
    const lean=(rand()-.5)*r*.68, h=top-y;
    if (h<=0) return;
    let row;
    const ledges=h>20 ? [[0,1.2,.49],[.34,.99,.71],[.57,.94,.9],[.60,.83,.57],
      [.78,.85,.76],[.94,.65,.93],[1,.42,1]] : [[0,1,.47],[.65,.89,.78],[1,.48,.94]];
    for (const [f,size,tint] of ledges) {
      const next=teeth.map((tooth,i)=>{
        const a=i*2*PI/n, w=size*tooth*(1+.12*sin(4*a+6*f));
        const b=sin(a)*w;
        return point(x+r*b+lean*f,y+h*f+min(h*.21,r*.65)*(b+.33*cos(a*4+f)),z+d*w*cos(a),
          f===1 && orcs ? 0xbcbdc1 : colour,tint*(.83+.32*rand()));
      });
      if (row) for (let i=0;i<n;i++) kit.quad(row[i],row[(i+1)%n],next[(i+1)%n],next[i]);
      row=next;
    }
    const tip=point(x+lean,top+.06*h,z,colour);
    for (let i=0;i<n;i+=2) kit.quad(tip,row[i],row[(i+1)%n],i+2>n ? tip : row[(i+2)%n]);
  }
  const size = west ? .36 : ruin ? .52 : goblin ? .66 : eastern ? .68 : 1;
  const level = west ? 4 : mine ? 29 : eastern ? 15 : deep ? 13 : goblin ? 14 : 8;
  // A high fractured headwall and two staggered advancing spurs.
  for (let i=-12;i<=12;i++) {
    const x=i*14*size, z=(-66+rand()*19)*size;
    const h=ruin ? 22+19*rand() : (154+78*rand()-abs(i)*7)*size;
    const base=ground(x,z);
    crag(x,z,min(base-52,-40),size*(19+20*rand()),size*41,max(h,base+16),rock,12);
  }
  for (const k of sides) {
    for (let i=0;i<44;i++) {
      const x=k*size*(45+rand()*105), z=size*(rand()*140-29);
      const y=ground(x,z), r=size*(7+rand()*16);
      const height=ruin ? 10+13*rand() : size*(42+90*rand())-z*.51;
      crag(x,z,y-3*r,r,r*1.22,max(y+r,height),pick([rock,rock,stone,0x62605f],i),8);
    }
    for (let i=0;i<124;i++) {
      const x=k*(size*(14+rand()*104)), z=rand()*150*size;
      const y=ground(x,z), r=(.33+rand()**3*5)*size;
      crag(x,z,y-r,r,r*1.26,y+r*1.23,pick([ash,rock,stone],i),6);
      if (i%6===0 && (west || ruin || mine) && abs(x)>24*size && z>30*size)
        kit.tree(...at(x,z),5+rand()*9,0x384b35,y);
    }
  }

  function pier(x,z,y,h,r,col=stone,trim=band) {
    lathe(x,z,y,r,[[0,1.24],[.06*h,1.24],[.11*h,.91],[.21*h,.8],
      [.77*h,.71],[.89*h,1.21],[.94*h,1.24],[h,1.42]],col);
    for (const t of [.08,.17,.79,.92]) lathe(x,z,y+t*h,r,[[0,t>.9?1.34:1],[.019*h,t>.9?1.34:1]],trim);
    for (const k of sides) {
      box(x+k*r*.26,z+.7*r,y+.22*h,r*.12,r*.1,h*.53,trim);
      strut(x,y+.84*h,z+r,x+k*r*.71,y+.9*h,z+r,.13*r,trim);
    }
  }
  function fire(x,z,y,r) {
    lathe(x,z,y,r,[[0,.78],[.42*r,.54],[1.45*r,.49],[2*r,1.1],[2.2*r,1]],iron);
    for (let i=-1;i<=1;i++) lathe(x+i*r*.44,z,y+2.19*r,r*.42,
      [[0,.97],[r*.46,.83],[r*(1.5+.57*rand()),0]],ember,5);
  }
  function gate(x,z,y,w,h,trim) {
    box(x,z-3,y,w*1.12,4,h,black);
    for (let i=0;i<4;i++) {
      const v=z+i*w*.105, b=w*(.5+.1*i), cap=h+.12*i*w;
      const col=i===1?trim:i===0?iron:stone;
      for (const k of sides) {
        box(x+k*b,v,y,.12*w,.14*w,cap-.22*w,col);
        strut(x+k*b,y+cap-.22*w,v,x+k*(b-.24*w),y+cap,v,.12*w,col);
      }
      box(x,v,y+cap-.06*w,2*b-.42*w,.14*w,.12*w,col);
    }
    for (let i=-5;i<=5;i++) {
      const a=x+i*.12*w;
      strut(a-.04*w,y+h+.38*w,z+.39*w,a,y+h+.46*w,z+.39*w,.025*w,trim);
      strut(a,y+h+.46*w,z+.39*w,a+.04*w,y+h+.38*w,z+.39*w,.025*w,trim);
    }
  }
  function stair(z,y,n,run,drop,width) {
    for (let i=0;i<n;i++) {
      const v=z+i*run, top=y-drop*i;
      // The valley wall falls far more steeply in the compressed world.
      // Root each step in the local scree rather than hanging it in space.
      const depth = max(1.4+drop,top-ground(0,v)+width*1.4);
      deck(0,v,top,width,run+.025,depth,i%5?step:ash);
      for(const k of sides) box(k*(width/2-.39),v,top-.58,.83,run+.02,i%9===0?2.36:1.34,rock);
    }
  }

  if (west) {
    // A small, silver-inlaid threshold flanked by paired hollies.
    deck(0,4,level,24,14,18);
    box(0,-3,level-3,32,6,27,rock);
    gate(0,1,level,7,12,silver);
    box(0,.24,level,6.5,.14,11.65,0x263336);
    for(const k of sides) {
      for(let i=0;i<8;i++) {
        const x=k*(3.1-i*.32),y=level+i*1.21;
        strut(x,y,.34,x-k*.32,y+1.21,.34,.095,silver);
        strut(x,y,.34,x+k*1.13,y+1.12,.34,.075,silver);
      }
      for(let i=0;i<4;i++) kit.tree(...at(k*(8+i*2.8),7+i*1.6),15-i,0x364e31,level-.8);
    }
    stair(11,level,17,.6,.23,8);
    // The dark, irregular pool leaves a strip of bare shingle at the door.
    for (let i=0;i<64;i++) {
      const rim=j=>{
        const a=PI*j/32;
        return point(38*cos(a),.37,54+sin(a)*(29+1.6*cos(7*a)),0x28404a,.71+.13*sin(a*14));
      };
      kit.quad(point(0,.37,54,0x1d343b),rim(i),rim(i+.5),rim(i+1));
    }
    return;
  }

  if (goblin) {
    // Suspended plank roads span the ravine between lamp-lit galleries.
    gate(0,1,level,11,17,iron);
    for(let i=0;i<6;i++) {
      const k=i%2?1:-1;
      const x=22*k, z=7+i*13, y=level+8+6*i;
      const base=ground(x,z)-9;
      for(const j of sides) {
        box(x+6*j,z,base,.8,.93,max(2,y+11-base),timber);
        strut(x+7*j,y-10,z,x-6*j,y,z,.62,timber);
      }
      deck(x,z,y,15,12,1,timber);
      box(x,z-2,y+3.86,11,1,.7,timber);
      fire(x,z+4,y,.84);
      for(let q=-5;q<6;q++) box(x+q,z-2,y+7-abs(q)*.56,.975,9,.45,iron);
      for(const j of sides) box(x+j*4,z-1,y,.41,.57,5,timber);
      if (!i) continue;
      const walk=t=>[x*(1-2*t),y-6*t-6*sin(t*PI),z-13*t];
      for(let j=0;j<44;j++) {
        const [u,h,v]=walk(j/44), [a,b,d]=walk((j+1)/44);
        deck(u,v,h,.94,3.4,.29,timber);
        for(const side of sides) {
          strut(u,h+1.7,v+side*1.5,a,b+1.7,d+side*1.5,.16,timber);
          if(j%4===0) box(u,v+side*1.5,h,.24,.25,1.9,timber);
        }
      }
    }
    return;
  }

  if (ruin) {
    deck(0,0,level,66,45,42);
    stair(23,level,35,.8,.23,11);
    // Ruined ring of high observation windows around the old signal fire.
    for(let i=2;i<30;i++) {
      const a=i*PI/16, x=19*sin(a), z=19*cos(a);
      const h=5+23*rand()+24*(1-cos(a));
      box(x,z,level,3.2,4,h,stone,a);
      if(i%5!==0) box(x,z,level+h-.3,4.4,4.6,1.7,ash,a);
      if(i%4!==0) box(x,z,level,4.1,4,3+5*rand(),rock,a);
    }
    fire(0,0,level,4);
    for(const k of sides) pier(k*7,21,level,21,2.4);
    return;
  }

  // High threshold, carved directly into the centre of the escarpment.
  const w=eastern?13:king?23:18, h=eastern?22:king?39:32;
  deck(0,9,level,6*w,31,max(38,level-ground(0,24)+18),stone);
  for (const k of sides) {
    const root = min(level-38,ground(k*w*1.76,-12)-18);
    box(k*w*1.76,-12,root,2.52*w,39,2.33*h+level-root,rock);
    for(let i=0;i<5;i++) {
      const x=k*(w*.92+i*w*.43), z=10-i*.69;
      const top=(2.27-.16*i)*h;
      box(x,z-1,level,w*.36,8,top,stone);
      box(x,z+3.11,level+top*.24,w*.14,.5,top*.64,iron);
      for(let j=0;j<6;j++) box(x,z+3.52,level+top*.38+j*top*.061,
        w*.075,.46,top*.034,deep||eastern?black:ember);
      box(x,z,level+top,w*.45,9,1.4,band);
    }
    pier(k*w*.91,15,level,h*1.65,w*.17);
    fire(k*w*.65,21,level,1.47);
  }
  box(0,-11,level+h+1,w*1.17,37,h*1.36,rock);
  gate(0,7.9,level,w,h,band);
  for(let i=-3;i<=3;i++) {
    const x=i*w*.145, base=level+h+w*.51, rise=h*.85-abs(i)*h*.13;
    box(x,9,base,w*.119,4,rise,stone);
    box(x,11.21,base,w*.028,.51,rise*.91,band);
  }

  if (eastern) {
    // The stair drops out of sight in four flights between natural limestone fins.
    for(let j=0;j<4;j++) {
      const z=25+j*13, y=level-j*8;
      stair(z,y,20,.65,.4,11);
      for(const k of sides) {
        const x=k*(9+rand()*4);
        crag(x,z,min(ground(x,z)-16,y-18),6,10,y+4+rand()*13,0x8e9394);
      }
    }
    return;
  }
  if (mine) {
    // Ore yards and furnaces on the iron-rich benches of the hillside.
    stair(25,level,50,.7,.36,13);
    for (const k of sides) for (let i=0;i<5;i++) {
      const x=k*(26+i*13), z=28+i*5;
      const y=max(ground(x,z)+3,level-5);
      deck(x,z,y,16,24,38);
      lathe(x,z,y,5.6,[[0,1.28],[11,1.05],[17,.72],[25,.54],[26,.68],[27,.68]],stone);
      for (const h of [3,9,14,23]) {
        const r=h>20?3.7:h>11?5.4:7;
        lathe(x,z,y+h,r,[[0,1],[.78,1]],iron);
      }
      box(x,z+6.24,y,4,.9,6,ember);
      for(let j=-2;j<=2;j++) box(x+.8*j,z+6.76,y,.27,.45,6.2,iron);
    }
    return;
  }
  if (deep) {
    // A column-lined cleft and slender stone crossing over the black gulf.
    for(const k of sides) for(let i=0;i<6;i++) {
      const x=k*(24+3*(i%2)), z=31+i*18;
      const base=min(ground(x,z)-8,level-14);
      box(x,z,base,13,12,level-base,rock);
      pier(x,z,level,79,5.6);
      strut(x,level+65,z,k*8,level+84,z,4,stone);
      if(i%2===0) fire(x-k*6,z,level,1.3);
    }
    for(let i=0;i<75;i++) {
      const z=25+i*1.23, y=level+sin(PI*i/74)*5;
      deck(0,z,y,4.9,1.26,2+18*(1-sin(PI*i/74)),stone);
    }
    return;
  }
  // Erebor and Gundabad have very different sentries. The former carries
  // a pair of monumental axe reliefs, the latter a crown of iron teeth.
  for(const k of sides) {
    const x=k*36;
    if (king) {
      deck(x,19,level+7,24,16,9);
      lathe(x,19,level+7,10,[[0,1.13],[4,1.12],[31,.7],[45,1],[52,1.13],[55,.55]],stone);
      box(x,19,level+61,12,10,13,stone);
      for(let i=-3;i<=3;i++) {
        box(x+i*1.65,25,level+48+abs(i)*3,1.49,3,18-abs(i)*3,ash);
        box(x+i*1.89,24,level+73,1.73,2,8-abs(i),gold);
      }
      for(const j of sides) {
        box(x+j*3,24.5,level+68,4.6,1.7,.95,iron);
        strut(x+j*9,level+54,19,x+j*6,level+34,27,5,stone);
      }
      box(x,26,level+65,2.2,4,5,ash);
      box(x,30,level+9,1.6,2,34,gold);
      for(const j of sides) strut(x,level+39,30,x+j*7,level+35,30,4.2,band);
    } else for(let i=0;i<8;i++) {
      const u=x+k*i*5;
      const base=ground(u,13)-14;
      const ht=max(26,129-7*i+18*rand()-base);
      lathe(u,13,base,4,[[0,1.73],[ht*.68,1.23],[ht*.71,1.44],[ht,0]],iron,5);
      for(let j=1;j<5;j++) box(u,18,base+j*.11*ht,1,.4,ht*.074,ember);
    }
  }
  for(let j=0;j<12;j++) {
    const z=30+j*9, y=level+1.8*sin(PI*j/11);
    deck(0,z,y,16,9.06,3,step);
    for(const k of sides) {
      box(k*7.69,z,y,.63,9.05,1.4,rock);
      box(k*7.69,z,y+1.4,.91,9.05,.26,band);
      if(j%3===0) fire(k*7.5,z,y+1.61,1.06);
    }
    if(j%3===1) {
      const b=min(y-10,ground(0,z)-16);
      box(0,z,b,11,7,y-3-b,rock);
      for(const k of sides) strut(0,y-14,z,0,y-3,z+12*k,5,stone);
    }
  }
}
