// Halls cut into a mountainside. All measurements are metres in the local
// frame of the gate, with the positive z axis pointing down the approach.
const { sin, cos, PI, min, max, abs, hypot } = Math;
const aspect = {
  erebor: 0, 'doors-of-durin': -87, 'east-gate': 130, gundabad: 0,
  'iron-hills': -24, moria: -165, ravenhill: -30, 'goblin-town': -138,
};
const iron = 0x372f2b, gold = 0xe8bb6a, ember = 0xf1a54c, black = 0x10131a;
const silver = 0xd4ecf6, timber = 0x623f2d, ash = 0x868177, sides = [-1,1];
const pick = (a,i) => a[Math.abs(i)%a.length];

export function dwarven(kit,id) {
  const angle = aspect[id]*PI/180, c = cos(angle), s = sin(angle);
  const west = id==='doors-of-durin', eastern = id==='east-gate', mine = id==='iron-hills';
  const orcs = id==='gundabad', deep = id==='moria', king = id==='erebor';
  const ruin = id==='ravenhill', goblin = id==='goblin-town';
  const rock = orcs || goblin ? 0x423c3d : eastern ? 0x8e9394 : mine ? 0x755345 : 0x495252;
  const stone = king ? 0x79958b : deep ? 0x697081 : mine ? 0xb67f60 : eastern ? 0xb1ada1 : 0x92938f;
  const band = king || mine ? gold : deep || west || eastern ? silver : orcs ? 0x743931 : ash;
  const step = eastern ? 0x9b9891 : 0x777571;
  let state = 217 + id.length;
  const rand = () => (state = (Math.imul(state,1664525)+1013904223)>>>0) / 4294967296;
  const at = (x,z) => [x*c+z*s,z*c-x*s];
  const ground = (x,z) => kit.ground(...at(x,z));
  const point = (x,y,z,col,light=1,natural=false) => kit.point(x*c+z*s,y,z*c-x*s,col,light,natural);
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
    // Intermediate ledges follow the dip of the original beds. The narrow
    // shadow below each lip and splitting seams use no extra random draws,
    // so greater resolution never moves the boulders or trees downstream.
    const strata = (king || west) && h>22;
    const count = strata ? n*2 : n;
    const ring = (f,size,tint,light) => {
      const next=[];
      for (let j=0;j<count;j++) {
        const i=strata ? j>>1 : j, a=j*2*PI/count;
        const tooth = strata && j%2
          ? .49*(teeth[i]+teeth[(i+1)%n]) + .072*sin(3*a+x+f*6)
          : teeth[i];
        const fault = strata ? .034*cos(8*a+f*15+x)+.017*sin(17*a+f*42) : 0;
        const w=size*tooth*(1+.12*sin(4*a+6*f)+fault);
        const b=sin(a)*w;
        const u=x+r*b+lean*f, v=z+d*w*cos(a);
        const rise=y+h*f+min(h*.21,r*.65)*(b+.33*cos(a*4+f));
        // Set back the living rock from the silver arch, including the
        // undersides of the crags that overhang its crown.
        const clear = west && abs(u)<6 && rise<15.8 && h>13;
        next.push(point(u,rise,clear?min(v,-.28):v,
          f===1 && orcs ? 0xbcbdc1 : colour,tint*light[i]*(1+fault*3),true));
      }
      if (row) for (let i=0;i<count;i++) kit.quad(row[i],row[(i+1)%count],next[(i+1)%count],next[i]);
      row=next;
    };
    let last=ledges[0];
    for (const [f,size,tint] of ledges) {
      const light=teeth.map(()=>.83+.32*rand());
      if (strata && f-last[0]>.09) {
        const [p,r,t]=last;
        const q=.5+.18*sin(p*17+x);
        const base=p+(f-p)*q, radius=r+(size-r)*q;
        ring(base-.016,radius*.97,.83*t,light);
        ring(base,radius*1.04,.79*tint,light);
        ring(base+.012,radius*1.015,1.18*tint,light);
      }
      ring(f,size,tint,light);
      last=[f,size,tint];
    }
    const tip=point(x+lean,top+.06*h,z,colour,1,true);
    for (let i=0;i<count;i+=2) kit.quad(tip,row[i],row[(i+1)%count],i+2>count ? tip : row[(i+2)%count]);
  }
  const size = west ? .36 : ruin ? .52 : goblin ? .66 : eastern ? .68 : 1;
  const level = west ? 1.82 : mine ? 29 : eastern ? 15 : deep ? 13 : goblin ? 14 : 8;
  // A high fractured headwall and two staggered advancing spurs.
  for (let i=-12;i<=12;i++) {
    const x=i*14*size, z=(-66+rand()*19)*size;
    const h=ruin ? 22+19*rand() : (154+78*rand()-abs(i)*7)*size;
    const base=ground(x,z);
    crag(x,z,min(base-52,-40),size*(19+20*rand()),size*41,max(h,base+16),rock,12);
  }
  for (const k of sides) {
    for (let i=0;i<44;i++) {
      const x=k*size*((king ? 69 : west ? 54 : 45)+rand()*105), z=size*(rand()*140-29);
      const y=ground(x,z), r=size*(7+rand()*16);
      const height=ruin ? 10+13*rand() : size*(42+90*rand())-z*.51;
      crag(x,z,y-3*r,r,r*1.22,max(y+r,height),pick([rock,rock,stone,0x62605f],i),8);
    }
    for (let i=0;i<124;i++) {
      const x=k*(size*((west ? 29 : 14)+rand()*104)), z=rand()*150*size;
      const y=ground(x,z), r=(.33+rand()**3*5)*size;
      crag(x,z,y-r,r,r*1.26,y+r*1.23,pick([ash,rock,stone],i),6);
      if (i%6===0 && (west || ruin || mine) && abs(x)>(west ? 54 : 24)*size && z>30*size)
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
  function jewel(x,y,z,w,h,col,stroke) {
    for (const k of sides) for (const j of sides)
      strut(x,y+h*j,z,x+w*k,y,z,stroke,col);
  }
  function fire(x,z,y,r) {
    // Bronze lanterns with a luminous core behind a pierced iron cage.
    const width = r*(.73+.27*rand()), h=r*(2.07+.73*rand());
    lathe(x,z,y,width,[[0,1.04],[.22*r,1.04],[.44*r,.67],[.94*r,.48],[1.18*r,1]],iron);
    lathe(x,z,y+r*1.14,width,[[0,1.08],[.19*r,1.08]],gold);
    lathe(x,z,y,width,[[1.33*r,.68],[h-.11*r,.55]],rand()<.5?ember:0xffd690);
    for (let j=0;j<6;j++) {
      const a=j*PI/3, u=width*sin(a), v=width*cos(a);
      strut(x+u*.88,y+r*1.33,z+v*.88,x+.65*u,y+h,z+.65*v,.126*r,iron);
    }
    lathe(x,z,y+h-.12*r,width,[[0,.96],[.16*r,.96],[.72*r,.13],[.91*r,0]],gold);
  }
  // Warm reflected light on the flagstones, fading to the cool margins.
  function sill(x,z,y,w,d) {
    for (let i=0;i<16;i++) {
      const a=i*PI/8;
      const edge=t=>point(x+w*sin(t),y+.04,z+d*cos(t),step,.92);
      kit.quad(point(x,y+.055,z,0xffae48,1.62),edge(a),edge(a+PI/16),edge(a+PI/8));
    }
  }
  function gate(x,z,y,w,h,trim) {
    box(x,z-3,y,w*1.12,4,h,black);
    if (!west) {
      // Rebated double doors. A narrow line of light escapes from the
      // occupied halls, with a dead iron threshold in the ruined mines.
      const metal=orcs || goblin ? 0xad6840 : deep || eastern ? 0x7b8894 : gold;
      const leaf=king ? 0x475f58 : eastern ? 0x655341 : 0x544547;
      const glow=deep || eastern ? 0xc49862 : ember;
      box(x,z-.83,y,.027*w,.19,h*.91,glow);
      for(const k of sides) {
        const u=x+k*.224*w;
        box(u,z-.77,y,.408*w,.31,h*.88,leaf);
        for(let j=-2;j<=2;j++) {
          box(u+j*.078*w,z-.54,y,.063*w,.21,h*.84,j%2?leaf:iron);
        }
        for(const f of [.06,.21,.61,.83]) {
          box(u,z-.41,y+f*h,.38*w,.26,.035*h,metal);
          for(const j of [-1,0,1]) box(u+j*.14*w,z-.24,y+f*h+.008*h,.021*w,.18,.017*h,iron);
        }
        jewel(u,y+h*.43,z-.19,.173*w,.172*h,metal,w*.026);
        jewel(u,y+h*.43,z-.12,.079*w,.084*h,metal,w*.018);
        box(u,z-.07,y+h*.388,.037*w,.37,.084*h,glow);
        box(x+k*.47*w,z+.2*w,y+h*.31,.046*w,.05*w,h*.48,metal);
      }
      box(x,z-.54,y,h*.48,.4,.022*h,glow);
      if(!goblin) sill(x,z+2.6,y,.45*w,2.3);
    }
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
      jewel(a,y+h+.397*w,z+.39*w,.045*w,(i%2?.06:.09)*w,trim,.016*w);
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
    // The sill is a natural shelf washed by the pool, not a gatehouse.
    deck(0,1,level,12,10,9,rock);
    box(0,-4.5,level-3,15,9,20,0x41494d);
    for (let i=-6;i<=6;i++) {
      const x=i*2.31;
      crag(x,-4.8,level+14.85,3.8,5.3,28+rand()*13,rock,11);
    }
    const filigree=0xe2fcff;
    for(const k of sides) {
      for(let i=0;i<22;i++) {
        const x=k*(8.9+15*rand()), z=-1+rand()*6;
        crag(x,z,-6,2+1.8*rand(),4,12+rand()*22,i%4?rock:stone,7);
      }
      for(let i=0;i<3;i++) kit.tree(...at(k*(12+i*1.68),8+i),11+rand()*3,0x364e31,level-.8);
      for(let i=0;i<95;i++) {
        const u=k*(4.1+rand()*18), v=3+rand()*24;
        const r=.22+rand()**2*2.5;
        crag(u,v,min(-1,ground(u,v)-r),r,r*1.3,.4+r*(v<11?1.38:.55),i%2 ? ash : rock,6);
      }
      // Pale branching veins traced over two narrow upright seams.
      for(let i=0;i<10;i++) {
        const x=k*(2.8-i*.098),y=level+i*.67;
        strut(x,y,.14,x-k*.098,y+.67,.14,.082,filigree);
        const u=x+(i%2 ? k : -k)*.91;
        strut(x,y,.14,u,y+.99,.14,.063,filigree);
        jewel(u,y+1.07,.14,.095,.148,filigree,.045);
      }
      for (const r of [3.89,4.49]) box(k*r,.13,level,.104,.083,7.24,filigree);
      for (let i=0;i<5;i++) jewel(k*4.19,level+.78+1.47*i,.13,.22,.68,silver,.054);
    }
    for (const r of [3.89,4.49]) for (let i=0;i<40;i++) {
      const a=i*PI/40,b=(i+1)*PI/40;
      strut(r*cos(a),level+7.2+r*sin(a),.13,r*cos(b),level+7.2+r*sin(b),.13,.105,filigree);
      if(r===3.89 && i%2===0) strut(3.89*cos(a),level+7.2+3.89*sin(a),.13,
        4.49*cos(b),level+7.2+4.49*sin(b),.13,.079,silver);
    }
    for(let i=-3;i<=3;i++) jewel(.86*i,level+10-.19*i*i,.15,.132,.223,filigree,.07);
    jewel(0,level+6.7,.15,1.18,1.51,filigree,.096);
    for(let i=0;i<8;i++) {
      const a=i*PI/4;
      strut(0,level+6.7,.14,.73*cos(a),level+6.7+sin(a),.14,.074,filigree);
    }
    box(0,.055,level,.046,.08,10.95,black);
    for (let i=0;i<6;i++) deck(.23*sin(i),6.2+i,level-i*.25,7.8+1.21*sin(i*4),1.28,6,rock);
    // Interlocking, shallow waves fade to deep blue towards the centre.
    let prev;
    for (let j=0;j<=20;j++) {
      const row=[];
      for (let i=0;i<=64;i++) {
        const a=PI*i/32, r=1-j/21, x=43*r*cos(a), z=46+r*sin(a)*(38+1.15*cos(7*a));
        row.push(point(x,.51+.048*sin(z*1.76+x*.31),z,j<3?0x34484c:0x172c39,
          .82+.16*sin(z*.86+x*.21)+.31*rand()));
        if(i && j) kit.quad(prev[i-1],prev[i],row[i],row[i-1]);
      }
      prev=row;
    }
    const centre=point(0,.51,46,0x172c39);
    for(let i=0;i<64;i+=2) kit.quad(centre,prev[i],prev[i+1],prev[i+2]);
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
    sill(k*w*.65,21,level,3,3);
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
        const x=k*(13+rand()*4);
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
  if (king) {
    // Dark outfall beneath the bridge, with narrow banks of tumbled basalt.
    for (const k of sides) {
      box(k*10,24.64,-1,12,.35,6.7,black);
      for(let i=0;i<88;i++) {
        const z=25+i*1.36, x=k*(13+rand()*6)+.027*z;
        const y=ground(x,z), r=.39+rand()**2*3.7;
        crag(x,z,y-r*1.46,r,r*1.24,y+r,rock,6);
      }
    }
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
      for(const k of sides) box(k*2.12,z,y,.25,1.24,.061,silver);
    }
    return;
  }
  // Erebor and Gundabad have very different sentries. The former carries
  // a pair of monumental axe reliefs, the latter a crown of iron teeth.
  for(const k of sides) {
    const x=k*36;
    if (king) {
      deck(x,19,level+7,24,16,9);
      // Cut the cloak in graduated folds above a stepped, banded plinth.
      for (const h of [1.2,5.9]) box(x,19,level+h,24.9,16.6,.58,band);
      for(let a=-4;a<=4;a++) jewel(x+2.52*a,level+3.83,27.2,1.04,1.38,ash,.26);
      lathe(x,19,level+7,10,[[0,1.14],[1,1.2],[3,1.19],[3.5,1.1],[5,1.07],
        [23,.83],[29,.78],[31,.79],[32,.85],[34,.88],[43,1.07],[46,1.08],
        [49,1.16],[51,1.15],[52,1.07],[55,.59]],stone,20);
      for(let i=-5;i<=5;i++) {
        const a=i*.224;
        strut(x+10.84*sin(a),level+11,19+10.84*cos(a),
          x+7.73*sin(a),level+37,19+7.73*cos(a),.61,i%2?0x84988a:0x607568);
      }
      for(const y of [37,39]) lathe(x,19,level+y,8.52,[[0,1],[.5,1.02],[.88,.98]],gold,20);
      lathe(x,19,level+61,6,[[0,.77],[3,1],[10,1.07],[13,1],[15,.75]],stone,12);
      for(let i=-3;i<=3;i++) {
        box(x+i*1.65,25,level+48+abs(i)*3,1.49,3,18-abs(i)*3,ash);
        box(x+i*1.89,24,level+73,1.73,2,8-abs(i),gold);
      }
      for(const j of sides) {
        box(x+j*3,24.5,level+68,4.6,1.7,.95,iron);
        lathe(x+j*9,20,level+47,5,[[0,.81],[2,1.08],[6,1.14],[8,1],[11,.57]],stone,12);
        lathe(x+j*9,20,level+53,5,[[0,1.18],[.65,1.19],[1,1.1]],gold,12);
        strut(x+j*9,level+54,20,x+j*8.5,level+37,26,5.4,stone);
        strut(x+j*8.5,level+37,26,x+j*1.86,level+33,30,4.48,stone);
        for(let q=0;q<4;q++) box(x+j*1.71,31.7,level+31.7+q*1.04,2.47,1.44,.87,ash);
      }
      for(const j of sides) {
        for(let l=0;l<4;l++) strut(x+j*1.1,level+18+l*4,29.2,x+j*7.4,level+25+l*4,26,.83,ash);
        strut(x,level+52,30,x+j*6.4,level+60,24.6,1.17,band);
        box(x+j*6,28,level+33,4.7,4.8,4.6,ash);
        strut(x+j*.14,level+69.2,25.5,x+j*5.1,level+71.2,25.5,1.6,ash);
        strut(x+j*1.2,level+64,27.1,x+j*5.8,level+60,27.1,1.12,stone);
        for(let l=0;l<3;l++) strut(x+j*(.56+l*1.45),level+62,27.6,x+j*(.12+l*.98),level+45+l*3,30.3,1.34,ash);
      }
      jewel(x,level+74.4,25.3,4.8,2.2,band,.61);
      box(x,26,level+65,2.2,4,5,ash);
      lathe(x,30,level+9,1,[[0,1.54],[1.4,1.54],[2,.93],[30,.93],[31,1.37],[33,.79],[34,0]],gold,12);
      for(const j of sides) {
        strut(x,level+39,30,x+j*7,level+35,30,4.2,band);
        strut(x,level+40,32.17,x+j*7.65,level+35.6,32.17,.38,ash);
      }
      jewel(x,level+39,32.22,1.24,1.6,0xffde83,.41);
    } else for(let i=0;i<8;i++) {
      const u=x+k*i*5;
      const base=ground(u,13)-14;
      const ht=max(26,129-7*i+18*rand()-base);
      lathe(u,13,base,4,[[0,1.73],[ht*.68,1.23],[ht*.71,1.44],[ht,0]],iron,5);
      for(let j=1;j<5;j++) box(u,18,base+j*.11*ht,1,.4,ht*.074,ember);
    }
  }
  if (king) {
    // Broken overhang and abutments tie the carved facade back to the
    // mountain. In flight the channel falls away much faster than on the map.
    for (let j=-10;j<=10;j++) {
      const x=j*6.7;
      const lip=level+93-Math.abs(j)*1.94+4*sin(j*6.7);
      crag(x,2.1,lip-4,6+3*rand(),6,lip+29+19*rand(),rock,9);
    }
    for (const k of sides) for (let i=0;i<16;i++) {
      const x=k*(18+3.7*i), z=30+7*sin(i*1.7);
      const foot=min(level-46,ground(x,z)-7);
      crag(x,z,foot,7+rand()*5,9+rand()*8,level-.5+rand()*2+max(0,i-9)*4,rock,9);
    }
  }
  for(let j=0;j<12;j++) {
    const z=30+j*9, y=level+1.8*sin(PI*j/11);
    deck(0,z,y,16,9.06,3,step);
    for(const k of sides) {
      box(k*4.72,z,y+.028,.25,9,.06,band);
      if(j%3===0) sill(k*5.67,z,y+.11,1.15,3.85);
    }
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
