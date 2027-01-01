// At the meeting of the Ithilien roads, in metres relative to the pin.
const {abs,cos,sin,hypot,PI,min,max} = Math;
function fade(a,b,x) {
  const f=max(0,min(1,(x-a)/(b-a)));
  return f*f*(3-2*f);
}

export function crossroads(ctx) {
  const {point,quad,tree,lathe,ground}=ctx;
  let seed=2630;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);

  // Bearings from the two segments of the Morgul Road and the routes
  // north and south in atlasRoads. Flare the ways apart under the trees.
  const roads=[[0,5.6],[85,53.4],[-94,-133.14],[-179,-151.51]];
  function bearing(road,r) {
    return (road[0]+(road[1]-road[0])*fade(10,62,r))*PI/180;
  }
  function offset(x,z) {
    const r=hypot(x,z);
    let distance=r;
    for(const road of roads) {
      const a=bearing(road,r);
      if(x*sin(a)+z*cos(a)>0) distance=min(distance,abs(x*cos(a)-z*sin(a)));
    }
    return min(distance,max(0,r-3.4));
  }
  function surface(x,z) {
    const r=hypot(x,z), d=offset(x,z);
    const verge=fade(2,4,d), outer=fade(56,72,r);
    const undulation=.65+.27*cos(x*.43+z*.24)+.29*cos(z*.53-x*.17);
    const rut=.044*max(0,1-abs(d-1.12)*3);
    const rough=.024*cos(2*x-.73*z)*sin(3*z)+.012*cos(4*z+5*x);
    return ground(x,z)+(.24+fade(3.1,6.8,r)*(verge*undulation+rough-rut))*(1-outer)-outer;
  }
  ctx.registerFloor((x,z)=>hypot(x,z)<72 ? surface(x,z) : -Infinity);

  const axis=i=>i*.25+Math.sign(i)*.043*max(0,abs(i)-44)**2;
  let prev;
  for(let j=-80;j<=80;j++) {
    const z=axis(j), row=[];
    for(let i=-80;i<=80;i++) {
      const x=axis(i), d=offset(x,z), r=hypot(x,z);
      const worn=d<2.07+.17*sin(z*3+x)+.26*rand();
      const grass=rand()<.48 ? 0x687344 : 0x546634;
      const earth=d>.83 && d<1.37 ? 0x77654d : 0x988565;
      const shade=(.78+.29*rand()+.12*cos(.7*z-x))*(.24+.76*fade(2.68,3.89,r));
      row.push(point(x,surface(x,z),z,worn ? earth : grass,shade,worn));
      if(i>-80 && prev) {
        const k=i+80;
        quad(prev[k-1],row[k-1],row[k],prev[k]);
      }
    }
    prev=row;
  }
  const ivory=0xb7b3a8, ash=0x817e73, shadow=0x59594e, moss=0x667041;
  function stitch(low,high) {
    for(let i=0;i<low.length;i++) {
      const j=(i+1)%low.length;
      quad(low[i],low[j],high[j],high[i]);
    }
  }
  // Chipped blocks, each with a small bevel along its broken top lip.
  function block(x,z,y,w,d,h,a,tint) {
    const c=cos(a),s=sin(a), skew=.17*(rand()-.5);
    const corners=[[-.97,.66],[-.71,1],[.83,1],[1,.67],[1,-.76],[.55,-1],[-.75,-1],[-1,-.65]];
    let low;
    for(const [t,r,light] of [[0,1,.47],[.82,1,.87],[1,.91,1.08]]) {
      const high=corners.map(([u,v])=>{
        const p=w*u*(r-.1*rand())*.5,q=d*v*(r-.07*rand())*.5;
        return point(x+c*p+s*q,y+h*t*(.98+.04*rand()+skew*u),z+c*q-s*p,
          t===1 && rand()<.19 ? moss : tint,light,true);
      });
      if(low) stitch(low,high);
      low=high;
    }
    for(let j=1;j<7;j+=2) quad(low[0],low[j],low[j+1],low[j+2]);
  }

  // Broken kerbs, exposed paving and loose stones between the wheel ruts.
  for(const road of roads) {
    for(let i=0;i<63;i++) {
      const r=5.4+.69*i, a=bearing(road,r), c=cos(a), s=sin(a);
      for(const side of [-1,1]) {
        const p=side*(1.94+.1*sin(r*1.1)+.23*rand());
        const x=r*s+c*p,z=r*c-s*p;
        if(rand()<.52) block(x,z,surface(x,z)-.18,.34,.72,.22+.14*rand(),a,ash);
        if(rand()<.28) {
          const u=x-p*c*.46,v=z+p*s*.46;
          block(u,v,surface(u,v)-.14,1.4,.66,.16,a,0x928877);
        }
        for(let j=0;j<3;j++) {
          const u=x+rand()-.65,v=z+rand()-.65,w=.05+.22*rand()**2;
          block(u,v,surface(u,v)-w*.24,w,w*.81,w*.59,a+rand(),ash);
        }
      }
    }
  }

  // High interlocking oaks around the central clearing, younger beeches
  // further back. Keep the southwest break open for the afternoon sun.
  for(let i=0;i<190;i++) {
    const r=i<12 ? 12.3+2*rand() : 18+47*rand();
    const a=i<12 ? (i+.58)*PI/6 : 2*PI*rand();
    const x=r*sin(a),z=r*cos(a);
    if(offset(x,z)<3.3 || (r<22 && x<0 && z>0)) continue;
    const h=i<12 ? 27+4*rand() : 9+rand()*14;
    // Keep the sightline down the southern approach clear of low boughs.
    const along=z*.899-x*.438, across=x*.899+z*.438;
    if(along>0 && along<36 && abs(across)<h*.45+3.5) continue;
    tree(x,z,h,rand()<.41 ? 0x688046 : 0x849449,surface(x,z));
  }

  // The surviving stepped dais and its blind arcade. A worn eight-ray
  // compass of stone inlays still points down the roads.
  for(let j=0;j<3;j++) {
    const r=2.93-j*.34;
    for(let i=0;i<24;i++) {
      const a=i*PI/12;
      if((i===2 || i===4) && j>0) continue;
      block(r*sin(a),r*cos(a),.14,.287*r,.86,.31+j*.22,a,ivory);
    }
  }
  lathe(0,0,.12,1,1,[[0,2.21,.39],[.77,2.21],[.85,1.98],[1.02,1.98],
    [1.11,1.79],[2.63,1.76],[2.69,1.92],[2.84,1.91],[2.9,1.78],[3,1.87]],ash,24);
  for(let i=0;i<16;i++) {
    const a=i*PI/8, c=cos(a),s=sin(a);
    const panel=(u,y,w,h,r,tint,turn=0)=>ctx.box(s*r+c*u,c*r-s*u,y,w,.116,h,tint,a+turn);
    panel(0,1.27,.56,1.22,1.746,shadow);
    panel(0,1.34,.42,.95,1.79,ivory);
    for(const k of [-1,1]) panel(.27*k,1.22,.08,1.28,1.81,0xc4bfab);
    for(let j=0;j<6;j++) panel(0,2.26+j*.052,.46-.07*j,.068,1.79,ivory);
    panel(0,1.51,.054,.55,1.86,0x80735c);
    panel(0,1.85,.26,.056,1.86,0x80735c);
  }

  // A broken mantle above the arcade. Deep flutes run down into the
  // stepped base. A second ring of shallower folds hangs over the belt.
  function carving(cx,cz,cy,profile,tilt=0) {
    const n=96;
    let low;
    for(const [y,rx,rz,ripple,shade] of profile) {
      const row=[];
      for(let i=0;i<n;i++) {
        const a=2*PI*i/n, fold=1+ripple*(.61*cos(13*a+y*.31)+.33*sin(8*a-y*.7));
        const x=rx*fold*sin(a), z=rz*fold*cos(a);
        row.push(point(cx+x*cos(tilt)+y*sin(tilt),cy+y*cos(tilt)-x*sin(tilt),cz+z,
          i%11===3 ? 0x9e9c8c : ivory,shade*(.89+rand()*.17),true));
      }
      if(low) stitch(low,row);
      low=row;
    }
    for(let i=1;i<n-1;i++) quad(low[0],low[i],low[i+1],low[0]);
  }
  carving(0,0,2.91,[[0,1.6,1.39,.05,.53],[.38,1.43,1.22,.12,.81],
    [1.73,1.18,1.04,.16,.94],[2.28,.94,.86,.16,.65],[2.3,1.03,.92,.09,.89],
    [2.57,.97,.91,.06,.94],[2.67,1.18,1,.12,.75],[3.32,1.35,.93,.09,1],
    [3.96,1.42,.81,.08,.9],[4.21,.77,.66,.09,.91],[4.5,.58,.46,.16,.65]]);
  for(const side of [-1,1]) {
    carving(side*1.17,0,4.06,[[0,.36,.54,.19,.49],[.64,.48,.67,.12,.78],
      [1.68,.46,.74,.13,.85],[2.4,.55,.7,.19,.92],[2.8,.34,.56,.1,1]],side*.03);
    block(side*1.16,.7,5.68,.73,.65,.41,-side*.25,ash);
  }
  // Fallen coronet, tilted towards the western approach and half in soil.
  const bx=-3.34,bz=3.63,by=surface(bx,bz)-.24;
  carving(bx,bz,by,[[0,.78,.81,.09,.48],[.49,.94,.9,.07,.84],
    [1.34,.89,.82,.11,.99],[1.39,1.01,.91,.02,.81],[1.73,.98,.9,.03,1.1]],.33);
  for(let i=0;i<14;i++) {
    const a=PI*i/7, u=sin(a),v=cos(a);
    block(bx+.53+.81*u,bz+.79*v,by+1.45-.27*u,.29,.22,.26+.45*rand(),a,ash);
  }
  for(let i=0;i<43;i++) {
    const x=bx+rand()*3.6-1.8,z=bz+rand()*3-1.5;
    const r=.16+.64*rand()**2;
    block(x,z,surface(x,z)-.14,r,r*.82,r*.61,rand()*3,ash);
  }

  // Loosestrife and small white flowers run along the broken crown,
  // and feather the verges of the road into the woodland floor.
  function spray(x,z,y,h,bloom) {
    for(let j=0;j<6;j++) {
      const a=j*2.4+x, u=sin(a),v=cos(a), r=h*(.43+rand()*.53);
      const p=(f,w,t,l)=>point(x+r*u*f+w*v,y+h*t,z+r*v*f-w*u,
        j%2 ? 0x597338 : 0x74833c,l);
      quad(p(0,0,-.15,.39),p(.49,.032,.52,.79),p(1,0,.83,1.17),p(.49,-.032,.54,.81));
    }
    if(!bloom) return;
    const tint=rand()<.72 ? 0xf6ebc3 : 0xc6a0ba;
    const top=y+h*1.23;
    quad(point(x-.008,y,z,moss),point(x+.008,y,z,moss),
      point(x+.055,top,z,moss),point(x+.037,top,z,moss));
    for(let j=0;j<5;j++) {
      const a=j*PI*.4, u=.066*sin(a), v=.066*cos(a);
      quad(point(x+.046,top,z,0xb28428),point(x+.046+u*.58+v*.44,top+.03,z+v*.58-u*.44,tint),
        point(x+.046+u,top+.047,z+v,tint),point(x+.046+u*.58-v*.44,top+.03,z+v*.58+u*.44,tint));
    }
  }
  for(let i=0;i<98;i++) {
    const a=i*2.4, r=.8+rand()*.1;
    spray(bx+.51+r*sin(a),bz+.78*cos(a),by+1.51-.27*sin(a),.15+.27*rand(),true);
  }
  for(let i=0;i<3700;i++) {
    const a=i*2.4, r=3.35+rand()*17, x=sin(a)*r, z=cos(a)*r;
    const verge=offset(x,z);
    if(verge<1.87 && r>4.16) continue;
    const h=.13+.43*rand()**1.5;
    spray(x,z,surface(x,z)-.05,h,rand()<.23 && sin(x*2+z)>.16);
  }
}
