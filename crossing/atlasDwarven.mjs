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
  const stone = king ? 0x58736f : deep ? 0x697081 : mine ? 0xb67f60 : eastern ? 0xb1ada1 : 0x92938f;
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
  const size = west ? .13 : ruin ? .52 : goblin ? .66 : eastern ? .68 : 1;
  const level = west ? 1.42 : mine ? 29 : eastern ? 15 : deep ? 21 : goblin ? 14 : 8;
  // Fold the mountain continuously around the carved face. The two banks
  // share the same tilted seams, right through the overburden of the gate.
  function escarpment() {
    const unit=west ? .052 : eastern ? .62 : 1;
    const n=192, m=136;
    const ease=t=>min(1,max(0,t));
    let prev;
    for(let j=0;j<=m;j++) {
      const row=[];
      const v=j/m;
      for(let i=0;i<=n;i++) {
        const u=2*i/n-1;
        const x=u*(140+abs(u)*78);
        const bed=sin(x*.051)+.26*sin(x*.118);
        const ridge=sin(x*.09)+.46*sin(x*.27)+.16*sin(x*.68);
        const summit=253-abs(u)*93+29*bed+18*ridge;
        // Keep adjacent rows level over the exposed face. Displacing the
        // whole grid with the summit made long sliver triangles at the gate.
        const y=west ? -122+(summit+122)*v
          : -122+375*v+(summit-253)*ease((v-.54)/.46);
        const t=x+.077*y+4.3*sin(y*.022+x*.017);
        const scar=abs(sin(t*.156+.21*cos(t*.25)));
        const fracture=abs(sin(.349*t+.035*y));
        const dip=y+.19*x+2.15*sin(x*.057);
        const shelf=sin(dip*.31)+.41*sin(.83*dip)+.25*cos(dip*2.2);
        const grain=sin(.66*y+.8*x)*cos(.89*x-.074*y);
        const fold=8*ridge+15*scar+4*fracture+1.8*shelf+grain;
        const recess=west ? 40 : 66;
        const ceiling=west ? 102-.18*abs(x) : 100-.31*abs(x);
        const side=ease((abs(x)-recess)/44);
        const above=ease((y-ceiling+4*bed)/(west ? 13 : 33));
        const distance=max(abs(x)-recess, y-ceiling);
        const front=west ? -.19 : 4.5;
        const z=front+max(side,above)*(fold+(west ? 11 : 3))
          +side*(west ? .25 : 1)*(88-y*.41+18*sin(t*.067))-max(0,y-121)*.86
          -max(0,abs(x)-147)*1.97;
        const face=west ? min(1,max(0,(distance+3)*.15)) : 1;
        // Leave a narrow margin for the recessed metalwork. The grooves
        // continue through the margin in the form of dark mineral veins.
        const delta=.023*grain+.017*shelf;
        // Split the exposed slopes along tilted beds, and break the
        // silhouette where the mountainside meets the outer gate piers.
        const weathering=ease((abs(x)-52)/17);
        const seam=dip*.073+.38*sin(x*.029);
        const slip=2.6*sin(seam)+1.4*sin(seam*2.03)+.82*cos(seam*4);
        const ledge=slip+1.26*shelf+.78*grain+2.91*fracture;
        const depth=west ? z*face+delta*(.17+.83*face) : z+.15*grain+weathering*.59*ledge;
        const shade=.78+.24*scar+.085*fracture+.055*shelf+.066*grain
          +(west ? 0 : weathering*(.053*slip+.096*sin(seam*2+.57)));
        const snow=king && y>169+25*ridge && shelf>.76;
        const tint=west ? 0x52616a : eastern ? 0x858483 : snow ? 0xc4d1db : 0x555f62;
        row.push(point(x*unit,level+y*unit,depth*unit,tint,shade,true));
        if(i && j) kit.quad(prev[i-1],prev[i],row[i],row[i-1]);
      }
      prev=row;
    }
  }

  if (deep) {
    // The second hall spans two galleries. The floor stays level across
    // both terrain scales, but the foot of each wall reaches the valley.
    const slate=0x505665, soot=0x272c36, trim=0x9c978a, brass=0xb58a55;
    const near=72, far=50;
    for (const [a,b] of [[-41,far],[near,138]]) {
      const z=(a+b)/2;
      for(let i=-4;i<=4;i++) {
        const x=i*16;
        const base=min(-18,ground(x,a)-28,ground(x,b)-28,ground(x,z)-28);
        box(x,z,base,16,b-a,level-base-.19,soot);
      }
      deck(0,z,level,144,b-a,.24,slate);
      for(let i=-9;i<=9;i++) for(let j=0;j<Math.floor((b-a)/3);j++) {
        const v=a<0 ? b-1.5-j*3 : a+1.5+j*3;
        const col=pick([0x595c62,0x6b6c6f,0x686975,0x747271,0x606474],Math.floor(rand()*5));
        box(i*3,v,level-.06,2.96,2.96,.084+.018*rand(),col);
      }
      for(const k of sides) {
        box(k*4.7,z,level+.044,.69,b-a,.04,soot);
        for(const r of [4.32,5.08]) box(k*r,z,level+.05,.085,b-a,.04,trim);
        box(k*71,z,level,3,b-a,63,soot);
      }
    }

    // Faceted splays branch from the fluted basalt shafts to carry the
    // ribs. Thin bands of worn bronze catch the light below the capitals.
    function column(x,z,inner) {
      const r=inner?2.24:1.94;
      const body=inner?stone:slate;
      for(const [y,w,h,col] of [[0,4.1,.54,slate],[.54,3.81,.32,trim],[.86,3.57,1.67,soot],
        [2.53,3.62,.24,brass],[2.77,3.34,.42,body]]) box(x,z,level+y,w*2,w*2,h,col);
      lathe(x,z,level,r,[[3.19,1.55],[4.2,1.22],[5.6,1.17],[6.1,1.33],[6.5,1.33],
        [7,1.06],[34,.92],[35,1.18],[36,1.18],[39,1.62],[44,1.79],[45,2.11],[48,2.11]],body);
      for(const y of [5.9,6.44,34.91,35.8,44.8]) {
        const t=y<7?1.34:y>40?2.14:1.22;
        lathe(x,z,level+y,r,[[0,t],[.16,t]],y>7?trim:brass);
      }
      for(let j=0;j<8;j++) {
        const a=j*PI/4;
        const v=(d,y)=>[x+r*d*sin(a),level+y,z+r*d*cos(a)];
        strut(...v(1.05,6.7),...v(.96,34.8),.58,inner?trim:body);
        if(inner) {
          strut(...v(1.18,6.75),...v(1.08,33.84),.23,slate);
          strut(...v(.95,29),...v(2.58,42),.71,stone);
          strut(...v(2.58,42),...v(3.23,48),1.28,slate);
        }
      }
      if(inner) {
        for(let j=-2;j<=2;j++) jewel(x+j*1.21,level+1.67,z+3.58,.5,.7,trim,.12);
        for(const k of sides) {
          strut(x,level+33,z,x+k*8,level+46,z,2.26,body);
          strut(x,level+33,z,x,level+46,z+8*k,2.25,body);
        }
      }
    }
    for (const z of [-25,-4,17,38,82,103,124]) {
      box(0,z,level+47,144,7,8,soot);
      for(const k of sides) for(let row=0;row<4;row++) {
        const x=k*(17+15*row);
        column(x,z,row===0);
        if(z===-25) box(x,40,level+48,7,196,9,soot);
      }
    }

    // A procession of corbelled stone collars encloses a dark passage.
    // The two narrow illuminated reveals are recessed behind the ribs.
    box(0,-39,level,144,4,66,0x171a22);
    box(0,-11,level,28,3,55,soot);
    box(0,-8,level,12,4,26,black);
    // A pair of studded bronze leaves, with each half of the star set
    // into a separate leaf and a narrow strip of fire between the two.
    box(0,-5.97,level+5.43,.12,.14,17.6,ember);
    for(const k of sides) {
      const x=k*2.29;
      box(x,-5.91,level+5.43,4.41,.22,17.79,0x655349);
      for(let i=-2;i<=2;i++) box(x+i*.86,-5.77,level+5.5,.79,.18,17.6,i%2?slate:0x45434b);
      for(const y of [6.1,7.24,18.5,21.5,22.53]) {
        box(x,-5.61,level+y,4.34,.19,.39,brass);
        for(let i=-2;i<=2;i++) box(x+i*.82,-5.49,level+y+.065,.22,.12,.23,iron);
      }
      for(const u of [.18,4.41]) box(k*u,-5.49,level+5.6,.14,.17,17.63,trim);
      for(const j of sides) {
        strut(.12*k,level+13+j*5.2,-5.4,k*3.95,level+13,-5.4,.26,brass);
        strut(.12*k,level+13+j*3.7,-5.4,k*1.15,level+13+j*.93,-5.4,.17,trim);
        strut(k*1.15,level+13+j*.93,-5.4,k*3.2,level+13,-5.4,.17,trim);
      }
      jewel(x,level+19.96,-5.42,1.55,.95,brass,.17);
      jewel(x,level+19.96,-5.38,.44,.55,ember,.12);
    }
    for(let j=0;j<6;j++) {
      const v=-5+j*1.19, b=5.3+1.31*j, crown=level+26+j*2.1;
      const col=[brass,slate,trim,stone,soot,stone][j];
      for(const k of sides) {
        box(k*b,v,level,1.36,2,crown-level-b*.59,col);
        strut(k*b,crown-b*.59,v,k*b*.4,crown,v,1.36,col);
        if(j===3 || j===5) {
          const count=j===3?9:12;
          const interval=(crown-level-b*.59-4)/count;
          for(let n=0;n<count;n++) {
            const y=level+4+n*interval;
            box(k*b,v+1,y,1.29,.26,interval-.068,n%2?slate:stone);
            if((n+j)%3===0) jewel(k*b,y+interval*.5,v+1.16,.49,.86,brass,.135);
          }
          for(const y of [level+3,crown-b*.59-.45]) {
            box(k*b,v,y,1.97,2.82,.47,trim);
            box(k*b,v,y+.47,1.62,2.54,.33,brass);
          }
        }
        if(j===1 || j===4) {
          box(k*b,v+1.05,level+6,.17,.14,crown-b*.59-level-6,ember);
          strut(k*b,crown-b*.59,v+1.05,k*b*.4,crown,v+1.05,.17,ember);
        }
      }
      box(0,v,crown-.63,b*.8+.73,1.78,1.28,col);
    }
    for(let j=-3;j<=3;j++) {
      const x=j*1.2, y=level+36.5;
      jewel(x,y,2.12,.53,j===0?1.09:.66,brass,.13);
      box(x,2.13,y-.13,.24,.17,.26,ember);
    }
    for(let i=-4;i<=4;i++) {
      const h=14-abs(i)*2.62;
      box(i*1.86,-1,level+37,1.65,4,h,slate);
      box(i*1.86,1.04,level+37,.21,.23,h-.3,brass);
    }
    for(let j=0;j<26;j++) {
      const y=level+(26-j)*.21, z=-5.65+j*.61;
      deck(0,z,y,15,.63,y-level,j%3?stone:slate);
      for (const k of sides) box(7.63*k,z,level,.97,.64,y-level+.5,trim);
    }
    for(const k of sides) {
      for(const z of [5,17,30,44,78,96]) {
        const x=k*(z===5?8.7:z===44 || z===78?4.75:9.24);
        const y=z===5?level+3:level;
        if(z===5) box(x,z,level,1.97,2,3,slate);
        fire(x,z,y+.06,z===5?.94:.65);
        if(z!==5) sill(x,z,level+.064,2.3,2.7);
      }
      // Loose chips gather at the bases rather than on the crossing.
      for(let i=0;i<146;i++) {
        const x=k*(6+22*rand()), z=rand()<.68?12+36*rand():74+26*rand();
        const r=.09+rand()**4*.86;
        box(x,z,level-.09,r*1.5,r,.14+r*rand(),pick([stone,soot,trim],i),rand()*PI);
      }
    }

    // Shattered vault stones and a length of fallen moulding lie in
    // fans below the damaged bays. Keep the centre route open.
    for(const [x,z,size] of [[-10,76,1.44],[21,44,1.64],[-11,25,.99],[8,40,.56],[10,89,1.14]]) {
      for(let i=0;i<76;i++) {
        const a=rand()*PI*2, t=rand()**.67, r=size*(1-t)*(.25+rand());
        const u=x+4.5*t*sin(a), v=z+3.7*t*cos(a);
        const shade=pick([slate,stone,0x737176,0x595450],i);
        if(i%4===0) crag(u,v,level-.12,r,r*1.4,level+r*1.84,shade,7);
        else box(u,v,level-.08,r*1.47,r*.92,.15+r*.93,shade,a);
      }
      const k=x<0?-1:1;
      strut(x-k*2.63,level+.39*size,z+1.04,x+k*1.25,level+1.1*size,z,.76*size,stone);
      strut(x-k*2.63,level+.62*size,z+1.38,x+k*1.25,level+1.33*size,z+.34,.16*size,brass);
    }

    // Recess the lower apron behind the lip of each gallery. Irregular
    // seams pick up the red bounce of deep furnaces along the lower edge.
    for(const k of sides) {
      const z=k>0 ? far : near;
      let prev;
      for(let i=-72;i<=72;i++) {
        const row=[];
        const t=rand(), glow=.67+.31*sin(i*.29+k)+.15*cos(i*.74);
        for(const [h,d,col,light] of [[-16,4,0xff4d12,glow*2],[-9,2+t,0xdf4b17,glow],
          [-4,1+rand(),0x71382c,.76],[-1,.58,soot,.9],[0,.1,slate,1]]) {
          row.push(point(i,level+h,z+k*d,col,light,true));
        }
        if(prev) for(let j=1;j<row.length;j++) kit.quad(prev[j-1],row[j-1],row[j],prev[j]);
        prev=row;
      }
      for(let i=-7;i<=7;i++) {
        const x=i*8.75;
        box(x,z+k*.35,level-1.34,8.7,.8,1.25,stone);
        box(x,z+k*.48,level-.48,8.7,.94,.17,brass);
        if(!i) continue;
        strut(x,level-9,z+k*2.77,x,level-1,z+k*.81,1.68,slate);
        for(const j of sides) strut(x,level-6,z+k*2.37,x+j*3.57,level-1,z+k*.76,.74,stone);
      }
    }
    // One unrailed 1.8 m path. The soffit rises more sharply than the
    // wearing course so the arch broadens into its bearings at both ends.
    let last;
    for(let i=0;i<=44;i++) {
      const t=i/44, z=far+(near-far)*t;
      const rise=4*t*(1-t), y=level+.06+2.18*rise;
      const width=.9+.51*(1-rise)**5, foot=y-1.29-7.51*(1-rise)**2;
      const next=sides.flatMap(k=>[point(k*width,y-.18,z,0x393639),
        point(k*(width+.21),foot,z,0x964636)]);
      if(last) {
        // Sloped voussoirs follow the crown. Leave a recessed joint and
        // vary the chipped edges instead of overlaying a striped texture.
        const shade=pick([0x8a847d,0x74747a,0x96918a,0x777982],Math.floor(rand()*4));
        const end=f=>{
          const p=(i-f)/44, h=4*p*(1-p), w=.9+.51*(1-h)**5;
          const v=z-.5*f, height=level+.06+2.18*h;
          return sides.flatMap(k=>{
            const u=k*(w-.054*rand());
            return [point(u,height,v,shade),point(u,height-.34,v,slate)];
          });
        };
        const a=end(.96), b=end(.04);
        kit.quad(a[0],b[0],b[2],a[2]);
        for(const q of [a,b]) kit.quad(q[0],q[1],q[3],q[2]);
        for(const j of [0,2]) kit.quad(a[j],b[j],b[j+1],a[j+1]);
        kit.quad(last[0],next[0],next[2],last[2]);
        kit.quad(last[1],next[1],next[3],last[3]);
        for(const j of [0,2]) kit.quad(last[j],next[j],next[j+1],last[j+1]);
      }
      last=next;
      decks.push([0,z,y,width,.25]);
    }
    return;
  }

  if (king || west || eastern) {
    escarpment();
    // Backfill the side ridges and close their ends on the rear slope.
    for(let i=-9;i<=9;i++) {
      const x=i*19*size;
      crag(x,-73*size,min(-40,ground(x,-73*size)-26),size*31,size*42,
        (135-abs(i)*6+22*rand())*size,rock,10);
    }
    for (const k of sides) for (let i=0;i<80;i++) {
      const x=k*(king ? 16+rand()*83 : 6+rand()*16);
      const z=rand()*(king ? 147 : 28);
      const y=ground(x,z),r=(.19+rand()**3*2.64)*size;
      crag(x,z,y-r,r,r*1.16,y+r,rock,6);
    }
  } else {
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
        if (i%6===0 && (ruin || mine) && abs(x)>24*size && z>30*size)
          kit.tree(...at(x,z),5+rand()*9,0x384b35,y);
      }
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
    // A 4.8 m arch inlaid flush with the cliff. Two hairline borders
    // contain a procession of broken stars, buds and interlaced roots.
    const inlay=0xe2fcff, radius=1.76, spring=level+3.04;
    const trace=(a,b,t=.025,col=inlay)=>strut(a[0],a[1],.022,b[0],b[1],.022,t,col);
    function arc(r,t) {
      return [r*cos(t),spring+r*sin(t)];
    }
    for(const r of [radius,radius-.221]) {
      for (const k of sides) trace([k*r,level],[k*r,spring],.032);
      for(let i=0;i<52;i++) trace(arc(r,i*PI/52),arc(r,(i+1)*PI/52),.032);
    }
    for(let i=1;i<24;i++) {
      const a=i*PI/24;
      const p=arc(radius-.184,a), q=arc(radius-.04,a);
      trace(p,q,.017);
      for (const k of sides) trace(arc(radius-.11,a),arc(i%3 ? radius-.037 : radius-.183,a+k*.039),.014);
    }
    for (const k of sides) {
      for(let j=0;j<12;j++) {
        const y=level+j*.25;
        const u=k*(radius-.114);
        trace([u,y],[u+.068*k,y+.123],.016);
        trace([u+.068*k,y+.123],[u,y+.25],.016);
        trace([u-.068*k,y+.123],[u,y+.25],.016,silver);
      }
      const trunk=t=>[k*(1.17-.28*t+.077*sin(6*t)),level+t*3.08];
      for(let i=0;i<22;i++) {
        const base=trunk(i/22);
        trace(base,trunk((i+1)/22),.045-i*.001);
        if(i<4 || i%2) continue;
        const dir=(i%4 ? k : -k);
        const tip=[base[0]+dir*(.27+.08*sin(i)),base[1]+.29];
        const end=[tip[0]+dir*.084,tip[1]+.29];
        trace(base,tip,.025);
        trace(tip,end,.019);
        for(const side of sides) {
          const bud=[tip[0]+side*.104,tip[1]+.098];
          trace(tip,bud,.017);
          trace(bud,end,.014);
        }
      }
      for(let j=0;j<4;j++) trace(trunk(.107),[k*(.48+j*.32),level+.034],.021);
    }
    for(let i=-3;i<=3;i++) jewel(.333*i,level+3.97-.074*i*i,.024,.065,.102,inlay,.021);
    for(let i=0;i<8;i++) {
      const a=i*PI/4;
      const ray=(t,r)=>[r*cos(t),level+2.68+r*sin(t)];
      const v=ray(a,i%2 ? .4 : .59);
      for(const k of sides) trace(v,ray(a+k*PI/8,.166),.024);
      trace(ray(a,0),v,.017,silver);
    }
    box(0,.008,level,.016,.008,4.428,black);

    // Split paving ends below the water. Chips and wedges break up the lip.
    deck(0,.06,level-.34,4.3,.63,3,rock);
    for (let i=0;i<7;i++) {
      const z=.12+i*.53, y=level-i*.148;
      const w=4.38+.25*sin(i*2.75);
      for(let j=-2;j<=2;j++) {
        const u=w*j/5+.071*sin(i);
        deck(u,z+.057*sin(i+7*j),y+.014*sin(i+j),w*.199,.644,1.84,rock);
      }
    }
    for(const k of sides) {
      const x=5.16*k;
      const z=3.35+.46*k;
      crag(x,z,-4,2.84,2.78,1.6,rock,14);
      kit.tree(...at(x,z),6.8+k*.55,0x284a37,1.45);
      for(let i=0;i<156;i++) {
        const u=k*(2.26+rand()*9),v=rand()**2*12;
        const r=.076+rand()**3*min(1.41,(abs(u)-1.9)*.54);
        crag(u,v,min(-1,ground(u,v)-r),r,r*1.3,.53+r*(v<4?1.26:.63),rock,7);
      }
    }

    // The sheltered inlet has a fine wave field near the steps and
    // wider crests out in the open. Seal the rim into the valley floor.
    const n=148, wave=.58;
    let prev;
    for(let j=0;j<=72;j++) {
      const row=[];
      const r=1-j/73;
      for(let i=0;i<=n;i++) {
        const a=i*2*PI/n;
        const x=26*r*cos(a),z=27+r*sin(a)*(26+.39*cos(7*a));
        const h=wave+.019*sin(z*5.86+x*.71)+.009*cos(z*8.7-x*1.63);
        const glint=.77+.24*sin(z*7.41+x*.23)+.15*cos(z*4.1+x*.67);
        const shine=1.1+1.35*max(0,1-abs(x)/2.5);
        row.push(point(x,j===0?min(ground(x,z),wave)-1:h,z,0x1b3849,glint*shine));
        if(i && j) kit.quad(prev[i-1],prev[i],row[i],row[i-1]);
      }
      prev=row;
    }
    const centre=point(0,wave,27,0x1b3849);
    for(let i=0;i<n;i+=2) kit.quad(centre,prev[i],prev[i+1],prev[i+2]);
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
    if(!king && !eastern) box(k*w*1.76,-12,root,2.52*w,39,2.33*h+level-root,rock);
    for(let i=0;i<5;i++) {
      const x=k*(w*.92+i*w*.43), z=10-i*.69;
      const top=(2.27-.16*i)*h;
      box(x,z-1,level,w*.36,8,top,stone);
      box(x,z+3.11,level+top*.24,w*.14,.5,top*.64,eastern ? 0x555a5a : iron);
      if(eastern || king) for(const k of sides) {
        box(x+k*w*.137,z+3.05,level+top*.14,w*.023,.27,top*.82,band);
        for (let j=0;j<3;j++) {
          const y=level+top*(.06+j*.39);
          box(x,z+3.1,y,w*.38,.81,.24,stone);
        }
      }
      for(let j=0;j<6;j++) {
        const y=level+top*.38+j*top*.061;
        box(x,z+3.42,y,w*.075,.28,top*.034,deep||eastern?black:ember);
        if(eastern) box(x,z+3.44,y-.18,w*.114,.5,.19,stone);
      }
      box(x,z,level+top,w*.45,9,1.4,band);
    }
    pier(k*w*.91,15,level,h*1.65,w*.17);
    fire(k*w*.65,21,level,eastern ? .84 : 1.47);
    sill(k*w*.65,21,level,3,3);
  }
  if(!king && !eastern) box(0,-11,level+h+1,w*1.17,37,h*1.36,rock);
  gate(0,7.9,level,w,king ? 28 : h,band);
  for(let i=-3;i<=3;i++) {
    const x=i*w*.145, base=level+(king ? 28 : h)+w*.51, rise=h*.85-abs(i)*h*.13+(king ? 11 : 0);
    box(x,9,base,w*.119,4,rise,stone);
    box(x,11.21,base,w*.028,.51,rise*.91,band);
  }

  if (eastern) {
    // The steps descend a rib of pale karst. Wedge the exposed side
    // of each landing into the slope with a low, continuous terrace.
    for(let j=0;j<4;j++) {
      const z=25+j*13, y=level-j*8;
      stair(z,y,20,.65,.4,11);
      for(const k of sides) {
        const u=7.35*k;
        deck(u,z,y,3.92,3.52,max(12,y-ground(u,z)+6),step);
        if(j) fire(u,z,y,.71);
      }
    }
    for (const k of sides) {
      let prev;
      // Start inside the gate wall and carry the slope past both spurs.
      for(let i=-22;i<=54;i++) {
        const z=24+i*1.21;
        const row=[];
        for(let j=0;j<=55;j++) {
          const x=k*(5.1+j*1.67);
          const base=ground(x,z);
          const edge=min(1,(54-i)/13,(55-j)/12);
          const height=level-1-max(0,z-24)*.62;
          const rise=min(1,j/9)*(.34*j+1.16*sin(z*.17+k*j*.28)
            +.38*sin(z*.51+j*.49)+.73*rand());
          const shoulder=max(0,j-15)*(.54+.36*sin(z*.2+k));
          const y=base-4+(height+rise+shoulder-base+4)*edge;
          row.push(point(x,y,z,0x807e76,.78+.33*rand(),true));
          if (j>3 && j<37 && rand()<.14 && (j>20 || i>0)) {
            const r=.17+rand()**3*(j>12 ? 3.6 : .93);
            crag(x,z,y-r*1.7,r,r*1.56,y+r*.63,rock,6);
          }
          if(j && prev) kit.quad(prev[j-1],prev[j],row[j],row[j-1]);
        }
        prev=row;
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
    // A scree apron spreads down to the water on either side of the
    // bridge, with fluvial gravels giving way to darker bands of slate.
    for(const k of sides) {
      let prev;
      for(let i=0;i<=78;i++) {
        const z=19+i*2.21;
        const row=[];
        for(let j=0;j<=38;j++) {
          const x=k*(13+.019*z+j*2.19+1.73*sin(z*.066+k));
          const base=ground(x,z);
          const fade=min(1,j*.5,(38-j)*.25,(78-i)*.11);
          const seams=sin(z*.09+x*.17)+.61*sin(z*.35+x*.24);
          const y=base-.47+fade*(1.82+.014*j*j+seams*.57+rand()*.69);
          const color=j<5 ? 0x555655 : seams>.84 ? 0x676960 : 0x494c4b;
          row.push(point(x,y,z,color,.76+.57*rand(),true));
          if(i && j) kit.quad(prev[j-1],prev[j],row[j],row[j-1]);
          if(j>2 && rand()<.104) {
            const r=.25+rand()**3*(.75+j*.038);
            crag(x,z,y-r-1.47,r*1.23,r*1.42,y+r*.84,rock,5);
          }
        }
        prev=row;
      }
    }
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
      // The face is cut in stepped planes. Separate the brow from the
      // cheekbones with a dark socket under the hammered crown.
      lathe(x,20.2,level+58,6.3,[[0,.69],[4,.84],[8,.98],[10,1.04],[13,.97],[16,.87]],stone,20);
      lathe(x,20.2,level+71.1,6.67,[[0,1],[.76,1.08],[1.26,1.06],[3.1,1],[3.6,1.04]],gold,24);
      lathe(x,20.2,level+74.7,6.9,[[0,1],[1.33,.9],[4.3,.58],[6.1,0]],stone,24);
      for(let i=0;i<12;i++) {
        const a=i*PI/6;
        const u=x+6.47*sin(a), v=20.2+6.47*cos(a);
        lathe(u,v,level+74,1.18,[[0,1],[2.6,.78],[i%3===0?8:5,0]],gold,6);
      }
      // The braids split as they meet the crossed vambraces below.
      for(let i=-4;i<=4;i++) {
        const u=x+i*1.19;
        const bottom=level+43+abs(i)*2.15, height=level+63-bottom;
        const z=32.9-abs(i)*.32;
        const braid=t=>[u+i*.33*t+.29*sin(17*t+i),bottom+height*t,z+2.4*sin(PI*t)-4.7*t+.184*cos(15*t)];
        for(let j=0;j<11;j++) strut(...braid(j/11),...braid((j+1)/11),1.68,j===1 ? gold : 0x82908a);
      }
      for(const j of sides) {
        strut(x+j*.8,level+68.1,26.45,x+j*4.83,level+69.35,24.52,1.42,iron);
        strut(x+j*1.52,level+68.04,27.23,x+j*3.8,level+68.78,26.1,.42,ash);
        strut(x+j*.93,level+66.71,26.36,x+j*5.05,level+68.28,24.38,1.61,stone);
        strut(x+j*.12,level+63.75,27.25,x+j*5.1,level+59.6,28.36,2.11,ash);
        lathe(x+j*9,20,level+47,5,[[0,.81],[2,1.08],[6,1.14],[8,1],[11,.57]],stone,12);
        lathe(x+j*9,20,level+53,5,[[0,1.18],[.65,1.19],[1,1.1]],gold,12);
        strut(x+j*9,level+54,20,x+j*8.5,level+37,26,5.4,stone);
        strut(x+j*8.5,level+37,26,x+j*1.86,level+33,30,4.48,stone);
        for(let q=0;q<4;q++) box(x+j*1.71,31.7,level+31.7+q*1.04,2.47,1.44,.87,ash);
      }
      for(const j of sides) {
        for(let l=0;l<4;l++) strut(x+j*1.1,level+18+l*4,29.2,x+j*7.4,level+25+l*4,26,.83,ash);
        strut(x,level+52,30,x+j*6.4,level+60,24.6,1.17,band);
        lathe(x+j*6,28,level+30,2.89,[[0,.72],[1,1],[4.4,.96],[5.78,.67]],ash,10);
        strut(x+j*.14,level+69.2,25.5,x+j*5.1,level+71.2,25.5,1.6,ash);
        strut(x+j*1.2,level+64,27.1,x+j*5.8,level+60,27.1,1.12,stone);
      }
      jewel(x,level+74.4,25.3,4.8,2.2,band,.61);
      lathe(x,26.53,level+63,1.79,[[0,.61],[1.73,1],[3.43,.71],[7.75,.46]],stone,7);
      lathe(x,30,level+9,1,[[0,1.54],[1.4,1.54],[2,.93],[30,.93],[31,1.37],[33,.79],[34,0]],gold,12);
      for(const j of sides) {
        const blade=(u,h,t)=>point(x+j*u,level+h,30+t,band);
        for (const side of sides) for (let i=0;i<9;i++) {
          const lo=i/9, hi=(i+1)/9, edge=t=>[6.75-.98*sin(PI*t),31+10*t];
          kit.quad(blade(...edge(lo),0),blade(...edge(hi),0),
            blade(1.1,35+5*hi,side*1.55),blade(1.1,35+5*lo,side*1.55));
        }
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
    // Broken abutments tie the carved facade back to the
    // mountain. In flight the channel falls away much faster than on the map.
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
