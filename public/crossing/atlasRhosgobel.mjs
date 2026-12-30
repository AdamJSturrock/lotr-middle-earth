// Rhosgobel. The hearth grew into a bank between two boles. All coordinates
// are in metres, with the footpath entering from the south.
const {sin,cos,hypot,abs,max,min,PI}=Math;
const tau=2*PI, sides=[-1,1];
const timber=0x784e32, oak=0x49301f, cob=0xc49a6c, amber=0xffc373, iron=0x292623;
const green=[0x6c8437,0x525e26,0x8a9348,0x51703e];
const moss=[0x696e32,0x627035,0x7c823f,0x565e31];
const rock=[0x736358,0x8f8471,0x8b826c,0x9b8d71];
function ease(a,b,x) {
  const f=max(0,min(1,(x-a)/(b-a)));
  return f*f*(3-2*f);
}

export function rhosgobel(ctx) {
  const {tree,ground,point,quad,lathe,box,vent,registerFloor}=ctx;
  let state=2783;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const pick=list=>list[Math.floor(rand()*list.length)];

  const path=z=>-.43+1.75*sin((z-6)*.41)*ease(4,10,z);
  function earth(x,z) {
    const r=hypot(x,z);
    const slope=ease(3,16,r);
    // Broad downhill hollow all the way to the southern approach. Keep
    // the wooded banks either side rather than crossing the sightline.
    const hollow=ease(2,10,z)*(1-ease(5,12,abs(x-.16*z)));
    const bank=2.7+.83*cos(z*.52-x*.32)+.77*sin(x*.48)+5*ease(0,32,-z);
    return ground(x,z)+(1-ease(35,53,r))*(1.18+slope*(bank-1.18)*(1-hollow)-.39*hollow
      +.12*sin(x*1.25+z)*cos(z*.85))-.58*ease(42,54,r);
  }
  const floor=1.94;
  registerFloor((x,z)=>hypot(x,z)>52 ? -Infinity :
    abs(x)<4.4 && z>-6.6 && z<3.1 ? max(floor,earth(x,z)) : earth(x,z));

  // Denser sampling around the doorstep keeps the stones and ferns rooted.
  const axis=i=>.251*i+Math.sign(i)*max(0,abs(i)-49)**2*.062;
  let prev;
  for(let j=-76;j<=76;j++) {
    const row=[], z=axis(j);
    for(let i=-76;i<=76;i++) {
      const x=axis(i),y=earth(x,z),edge=abs(x-path(z))+.24*rand();
      const track=z>2 && z<34 && edge<1.18+.19*sin(z*2);
      const shade=.89+.23*rand()+.14*sin(z*2.31+x)*sin(x*.72);
      row.push(point(x,y,z,track ? 0x966c48 : pick(moss),shade,track));
      const k=i+76;
      if(prev && k) quad(prev[k-1],row[k-1],row[k],prev[k]);
    }
    prev=row;
  }

  // Sweep twisted wood along a broken centreline. The frame uses the
  // tangent through the neighbouring knots so each bend stays closed.
  function limb(knots,col=oak,n=10,bark=false) {
    const ridge=Array.from({length:n},()=>bark?.77+.42*rand():1);
    let last;
    for(let i=0;i<knots.length;i++) {
      const [x,y,z,r]=knots[i];
      const a=knots[max(0,i-1)],b=knots[min(knots.length-1,i+1)];
      const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
      const len=hypot(dx,dy,dz),side=hypot(dx,dy);
      const u=side ? dy/side : 1, v=side ? -dx/side : 0;
      const ring=[];
      for(let j=0;j<n;j++) {
        const t=j*tau/n+.08*i, size=r*ridge[j];
        const p=size*cos(t), q=size*sin(t)/len;
        const tint=bark ? .69+.47*(ridge[j]-.8)+.38*rand() : .93;
        ring.push(point(x+u*p-v*dz*q,y+v*p+u*dz*q,z+(v*dx-u*dy)*q,col,tint,bark));
      }
      if(last) for(let j=0;j<n;j++) quad(last[j],ring[j],ring[(j+1)%n],last[(j+1)%n]);
      if(i===0 || i===knots.length-1) for(let j=2;j<n;j++) quad(ring[0],ring[j-1],ring[j],ring[0]);
      last=ring;
    }
  }

  function trunk(x,z,h,w,count) {
    const y=earth(x,z);
    tree(x,z,h,0x556236,y);

    // Part the old trunk into two uneven boughs. Narrow buttresses twist
    // up from the root flare and fade into the bark under the crown.
    limb([[x,y-1,z,w*1.44],[x+.19,y+.7,z,w*1.19],[x-.28,y+2.64,z+.13,w],
      [x+.18,y+5.7,z-.14,w*.8],[x-.17,y+7.54,z,w*.65],
      [x+.18,y+9.1,z,w*.43],[x+.59,y+11.4,z-.24,w*.24],
      [x+.18,y+13.43,z-.26,w*.034]],0x483727,26,true);
    for(const k of sides) {
      const a=x+k*2.75,b=z-1.61*k;
      limb([[x,y+5.14,z,w*.56],[x+.78*k,y+6.49,z-.46*k,w*.45],
        [a,y+8.23,b,w*.29],[a+k*.63,y+10.41,b-.51,w*.15],
        [a+k*1.53,y+11.88,b-.23,w*.035]],0x423427,12,true);
    }
    for(let i=0;i<14;i++) {
      const knots=[];
      for(let j=0;j<14;j++) {
        const a=i*tau/14+.32*sin(j*.43+i), r=w*(1.1-j*.044);
        knots.push([x+r*sin(a)+.19*cos(j*.6),y-.14+j*.56,z+r*cos(a),w*(.21-j*.0145)]);
      }
      limb(knots,i%3 ? 0x463524 : 0x54542f,6,true);
    }

    for(let i=0;i<count;i++) {
      const a=tau*i/count, d=2.95+rand()*3.17, r=w*(.34+.26*rand());
      const knots=[];
      for(let j=0;j<=8;j++) {
        const f=j/8, t=a+.23*sin(f*8+i),u=x+d*f*sin(t),v=z+d*f*cos(t);
        const lift=(1-f)**4*2.7+.27*cos(i+f*8)-.57*f;
        knots.push([u,earth(u,v)+lift,v,r*(1-f*.91)]);
      }
      limb(knots,0x5e432b,11,true);
    }
  }
  trunk(-4.5,1.34,23,1.49,9);
  trunk(7.96,-1.9,19,1.12,8);
  trunk(-10,7,17,.83,7);
  // Seed the woodland separately so bark detail never shifts the trees.
  state=36281;
  for(let i=0;i<68;i++) {
    const a=rand()*4.3-2.27,r=12+rand()*34;
    const x=r*sin(a),z=-r*cos(a),h=7+rand()**1.21*22;
    if(hypot(x+10,z-7)<5 || hypot(x-8,z+2)<5) continue;
    tree(x,z,h,pick([0x476137,0x536438,0x828241,0x425332]),earth(x,z));
  }

  // Limewashed cob and a crooked gable. The ridge leans around the oak.
  box(0,-1.88,-.8,8.94,8.72,3.15,0x897964);
  box(0,-1.88,2.31,8.73,8.6,2.18,cob);
  for(const z of [2.46,-6.21]) {
    const peak=point(-.83,7.82,z,cob);
    quad(point(-4.39,4.32,z,cob),point(4.39,4.32,z,cob),peak,peak);
  }
  for(const k of sides) {
    for(let j=0;j<3;j++) {
      const y=1.29+j*.358;
      for(let i=0;i<5;i++) box(k*(1.42+.637*i+.22*(j%2)),2.51,y,.62,.34,.342,pick(rock));
    }
    limb([[k*4.22,1.13,2.54,.24],[k*4.23,3.03,2.5,.19],[k*4.11,4.47,2.51,.22]]);
    limb([[k*4.32,4.28,2.5,.17],[k*1.77-.4,5.7,2.51,.21],[-.83,7.59,2.52,.15]]);
  }
  limb([[-4.45,4.33,2.51,.16],[-.42,4.52,2.56,.17],[4.36,4.37,2.47,.14]],timber);
  // Layers of split bark shingles follow the bowed rafters. Moss terraces
  // alternate with the exposed brown lips of the courses.
  function pitch(side,t,z,drop=0) {
    const lean=-.83+.27*sin(z*.65);
    const sag=.43*sin(z*.51)+.16*cos(z*1.4);
    return [lean+(5.72*side-lean)*t,
      8.04-3.73*(t+.119*sin(PI*t))+sag*(.77+.23*t)-drop,z];
  }
  for(const k of sides) {
    // A continuous layer of split planks seals the gaps between courses.
    let previous;
    for(let i=0;i<=14;i++) {
      const row=[];
      for(let j=0;j<=27;j++) {
        const z=-6.98+j*.395;
        row.push(point(...pitch(k,i/14,z,.124),oak));
        if(previous && j) quad(previous[j-1],row[j-1],row[j],previous[j]);
      }
      previous=row;
    }
    for(let i=0;i<12;i++) {
      const a=i/12,b=(i+1.4)/12;
      for(let j=0;j<27;j++) {
        const z=-6.98+j*.39+.1*(i%2);
        const shade=.8+rand()*.29, col=rand()<.47 ? pick(moss) : 0x806143;
        const edge=.08*rand();
        const tile=(t,v,d)=>point(...pitch(k,t,v,d),col,shade);
        const p=tile(a,z,0),q=tile(a,z+.412,0);
        const r=tile(b,z+.412,-edge),s=tile(b,z,-edge);
        quad(p,q,r,s);
        quad(s,r,tile(b,z+.412,.18),tile(b,z,.18));
      }
    }
    const edge=[];
    for(let i=0;i<=13;i++) edge.push([...pitch(k,i/12.6,3.71,.19),.234-.003*i]);
    limb(edge,timber,11,true);
  }
  for(let j=0;j<23;j++) {
    const [x,y,z]=pitch(1,0,-6.85+j*.47);
    lathe(x,z,y-.21,.43,.39,[[0,1],[.24,.94],[.38,.51],[.49,0]],pick(moss));
  }

  // A joist under the workbench awning takes its rear corner.
  limb([[6.24,.64,1.03,.177],[6.36,4.95,1.03,.155]],timber);
  limb([[6.36,4.84,1.03,.118],[6.4,4.08,4.51,.105]],oak);

  // Old stone flue with an offset shoulder and a clay crown.
  for(let i=0;i<18;i++) {
    const x=2.58-.31*sin(i*.26);
    box(x,-2,4.5+.267*i,1.04+.11*rand(),1.03,.27,pick(rock),.05*sin(i*3));
  }
  box(2.87,-2,9.24,1.35,1.3,.2,0x615343);
  lathe(2.87,-2,9.44,.34,.34,[[0,1],[.71,.76],[.78,1.03],[.89,1]],0x904932);
  vent(2.87,10.32,-2);

  // Carved arch and round, leaded casements.
  function round(x,y,z,r,col,door=false) {
    for(let i=0;i<32;i++) {
      if(door && i>=8 && i<24) continue;
      const a=tau*i/32,b=tau*(i+1)/32;
      const v=(t,d,h,c)=>point(x+d*sin(t),y+d*cos(t),z+h,c);
      quad(v(a,r,0,col),v(b,r,0,col),v(b,0,0,col),v(a,0,0,col));
      quad(v(a,r,.073,timber),v(b,r,.073,timber),v(b,r+.14,.073,oak),v(a,r+.14,.073,oak));
      quad(v(a,r+.14,.073,oak),v(b,r+.14,.073,oak),v(b,r+.14,-.29,oak),v(a,r+.14,-.29,oak));
    }
    if(!door) {
      for(const j of [-1,0,1]) box(x+j*r*.52,z+.05,y-r*(j?.85:1),.047,.084,r*(j?1.7:2),oak);
      box(x,z+.05,y-.027,r*2,.091,.052,oak);
    }
  }
  round(-.48,3.66,2.68,.91,0x69452d,true);
  box(-.48,2.62,floor,1.82,.15,1.73,timber);
  for(let i=-4;i<=4;i++) box(-.48+i*.198,2.71,floor,.183,.07,1.71+Math.sqrt(.91**2-(i*.198)**2),0x59613a);
  for(const k of sides) box(-.48+k*.98,2.64,floor,.176,.32,1.77,oak);
  for(const y of [2.24,3.64]) box(-1.01,2.78,y,.81,.073,.099,oak);
  for(const k of sides) {
    box(-.48+k*.68,2.77,2.05,.066,.068,1.91,0x798046);
    for(const y of [2.24,3.64]) box(-1.02+k*.25,2.826,y,.048,.035,.048,0xc39950);
  }
  box(.16,2.81,2.92,.126,.14,.126,0xe6b957);
  round(-.68,5.65,2.68,.68,amber);
  round(2.23,3.32,2.68,.783,amber);
  round(-2.68,3.21,2.69,.51,amber);
  for(let j=0;j<5;j++) {
    const y=floor-.165*j;
    box(-.45+.09*sin(j),2.97+.45*j,y-.6,2.54+.12*j,.51,.6,pick(rock),.035*cos(j));
  }

  // A sheltered workbench to the east with drying pots, a lantern,
  // hand tools and a ragged little shelter tied to the wall.
  for(const k of sides) {
    const x=4.99+1.27*k;
    limb([[x,earth(x,4.15)-.29,4.15,.145],[x+.17*k,4.21,4.13,.129]],timber);
    box(x,3.43,1.16,.184,.77,1.14,oak);
    box(x,4.29,3.25,.29,.28,.44,amber);
    for(const y of [3.2,3.68]) box(x,4.29,y,.42,.43,.081,oak);
    box(x,4.29,3.72,.06,.09,.47,iron);
  }
  box(5,3.43,2.19,3.02,1.05,.154,timber);
  for(let j=0;j<14;j++) {
    const x=3.29+j*.26,h=.08*rand();
    const v=(u,z,y)=>point(u,y+h,z,0x794928);
    quad(v(x,.78,5),v(x+.27,.78,5),v(x+.27,4.69,4.14),v(x,4.69,4.14));
    box(x+.13,4.65,4+h,.26,.12,.18,oak);
  }
  for(let i=0;i<7;i++) {
    const x=3.84+i*.39,r=.112+rand()*.086;
    lathe(x,3.42+.21*cos(i),2.34,r,r,[[0,.6],[.15,1],[.28,.85],[.39,.51],[.45,.72]],
      pick([0x975637,0x766948,0x607168]));
  }

  // A pair of little rain barrels, bound staves and a lid, nestle
  // just inside the sheltered side of the workbench.
  for(const [x,z,r] of [[2.04,3.18,.41],[2.94,3.44,.32]]) {
    const y=earth(x,z)-.08;
    lathe(x,z,y,r,r,[[0,.86],[1.13*r,1],[2.13*r,.87],[2.16*r,.77]],timber,14);
    for(const h of [.34,1.64,2.02]) {
      const d=h<1?.954:h>2?.91:.972;
      lathe(x,z,y,r,r,[[h*r,d],[(h+.116)*r,d]],iron,14);
    }
    box(x,z,y+2.142*r,1.42*r,.28*r,.055,oak,.59);
  }
  for(let i=0;i<29;i++) {
    const z=5.32+i*.39, x=path(z)+.58*sin(i*8.2);
    lathe(x,z,earth(x,z)-.111,.15+.061*cos(i),.13,
      [[0,.94],[.148,.81],[.159,.43]],rock[i%rock.length],7);
  }
  // Ferns, mossy stones and caps of mushrooms follow the forest floor.
  for(let i=0;i<2200;i++) {
    const x=rand()*25-12,z=rand()*18-3;
    if((z<4.35 && x>-4.81 && x<6.84) || abs(x-path(z))<1.43) continue;
    const y=earth(x,z),h=.11+rand()**1.4*.41;
    for(let j=0;j<5;j++) {
      const a=i+j*2.4,w=.015+.034*rand(),r=h*(.54+.51*rand()),c=pick(green);
      const v=(q,t,d)=>point(x+r*q*sin(a)+w*d*cos(a),y+t*h,z+r*q*cos(a)-w*d*sin(a),c,.57+t*.51);
      // Curl the tip back toward the earth and vary the bend per frond.
      const l=v(.43,.58,-1),b=v(.43,.58,1),tip=.54+.23*sin(i+j);
      const p=v(.81,.72,-.69),q=v(.81,.72,.69);
      quad(v(0,-.51,0),l,p,b);
      quad(p,v(1,tip,0),q,b);
    }
    if(i%17===0) {
      lathe(x,z,y-.13,h*.55,h*.5,[[0,1],[.23,.78],[.32,.36]],pick(rock));
    } else if(i%13===0) {
      const r=.057+.097*rand();
      lathe(x,z,y-.04,r,r,[[0,.32],[r*1.82,.27]],0xcfbc8a,6);
      lathe(x,z,y+r*1.51,r,r,[[0,1],[r*.53,.76],[r*.88,0]],0xb84921);
    }
  }
}
