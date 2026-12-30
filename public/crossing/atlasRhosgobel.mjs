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
    const hollow=1-.6*ease(4,12,z)*(1-ease(.3,3,abs(x-path(z))));
    const bank=2.7+.83*cos(z*.52-x*.32)+.77*sin(x*.48)+5*ease(0,32,-z);
    return ground(x,z)+(1-ease(35,53,r))*(1.18+slope*(bank*hollow-1.18)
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
      row.push(point(x,y,z,track ? 0x966c48 : pick(moss),shade));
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
        ring.push(point(x+u*p-v*dz*q,y+v*p+u*dz*q,z+(v*dx-u*dy)*q,col,tint));
      }
      if(last) for(let j=0;j<n;j++) quad(last[j],ring[j],ring[(j+1)%n],last[(j+1)%n]);
      if(i===0 || i===knots.length-1) for(let j=2;j<n;j++) quad(ring[0],ring[j-1],ring[j],ring[0]);
      last=ring;
    }
  }

  function trunk(x,z,h,w,count) {
    const y=earth(x,z);
    tree(x,z,h,0x556236,y);
    limb([[x,y-1,z,w*1.44],[x+.19,y+.7,z,w*1.19],[x-.28,y+2.64,z+.13,w],
      [x+.18,y+5.7,z-.14,w*.8],[x,y+h*.38,z,w*.48]],0x503927,21,true);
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

  // Ferns, mossy stones and caps of mushrooms follow the forest floor.
  for(let i=0;i<2200;i++) {
    const x=rand()*25-12,z=rand()*18-3;
    if((z<4.35 && x>-4.81 && x<6.84) || abs(x-path(z))<1.43) continue;
    const y=earth(x,z),h=.18+rand()**1.4*.76;
    for(let j=0;j<5;j++) {
      const a=i+j*2.4,w=.044+.071*rand(),r=h*(.48+.38*rand()),c=pick(green);
      const v=(q,t,d)=>point(x+r*q*sin(a)+w*d*cos(a),y+t*h,z+r*q*cos(a)-w*d*sin(a),c,.57+t*.51);
      quad(v(0,-.32,0),v(.47,.63,-1),v(1,.87,0),v(.47,.63,1));
    }
    if(i%17===0) {
      lathe(x,z,y-.13,h*.55,h*.5,[[0,1],[.23,.78],[.32,.36]],pick(rock));
    } else if(i%13===0) {
      const r=.083+.106*rand();
      lathe(x,z,y-.04,r,r,[[0,.32],[r*1.82,.27]],0xcfbc8a,6);
      lathe(x,z,y+r*1.51,r,r,[[0,1],[r*.53,.76],[r*.88,0]],0xb84921);
    }
  }
}
