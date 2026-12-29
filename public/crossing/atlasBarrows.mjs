// Tyrn Gorthad. A turf-covered passage grave, its kerb, and older broken
// circles along the ridge. Distances here are local metres in both worlds.
const {abs, cos, sin, PI, min, max, hypot} = Math;
function smooth(a,b,t) {
  const f=min(1,max(0,(t-a)/(b-a)));
  return f*f*(3-2*f);
}

export function barrows(kit,id) {
  const {ground, point, quad} = kit;
  let seed=1751;
  const roll=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const hills=[
    [0,-1,18.5,17.4,6.9], [-32,-19,18,15,5.5], [30,-11,12,15,4.6],
    [17,-49,20,21,8], [-56,18,21,16,7], [57,12,13,17,4],
    [-68,-91,75,45,14], [32,-104,47,43,10], [98,-61,39,68,18],
    [-24,-107,16,15,5], [-94,-65,14,12,5], [54,-86,18,13,6],
  ];
  function track(z) {
    const t=max(0,z-11);
    return .21*t+1.52*sin(.24*t)-.54*sin(.57*t);
  }
  function height(x,z) {
    const r=hypot(x,z);
    let rise=.28+smooth(7,49,r)*(1.9+.88*cos(.1*x+.11*z)+1.07*sin(.16*x-.057*z));
    for (const [cx,cz,rx,rz,h] of hills) {
      const u=(x-cx)/rx, v=(z-cz)/rz;
      const bowl=max(0,1-u*u-v*v+.05*sin(.61*x+.42*z)*sin(.43*z));
      rise+=h*bowl*bowl*.5*(3-bowl);
    }
    const path=z<8 ? 0 : 1-smooth(.64,1.7,abs(x-track(z)));
    rise+=.078*sin(1.12*x+.56*z)+.062*cos(.9*z-1.71*x);
    rise-=path*.11;
    // Excavate the porch into the bank. Turf covers the lintel from
    // behind but leaves a recess for the inner chamber and both jambs.
    const cut=smooth(6,7.5,z)*(1-smooth(1.18,3.1,abs(x)));
    rise+=(.26-rise)*cut*(1-smooth(11,15,z));
    return ground(x,z)+rise*(1-smooth(110,143,r))-1.3*smooth(126,148,r);
  }
  // The grassy roof slopes down over the portal, leaving a shadowed
  // chamber underneath. Tuck the ragged front edge inside the capstone.
  function lip(x) { return 9.24+.32*sin(3*x)+.2*cos(5*x)-.14*abs(x); }
  function roof(x,z) {
    const t=(z-5.5)/(lip(x)-5.5);
    return ground(x,z)+5.45-2.6*t*t-.11*x*x
      +.13*sin(3*x+z)+.07*sin(6*x-3*z);
  }
  function surface(x,z) {
    const y=height(x,z);
    return z>5.5 && abs(x)<3.2 && z<lip(x) ? max(y,roof(x,z)) : y;
  }
  kit.registerFloor((x,z)=>hypot(x,z)<145 ? surface(x,z) : -Infinity);

  // Widen the spacing beyond the burial field. The entire surface joins
  // into one sheet, including the view beyond the far row of stones.
  function axis(n) { return .5*n+.097*Math.sign(n)*max(0,abs(n)-40)**2; }
  let previous;
  for(let j=-76;j<=76;j++) {
    const z=axis(j)+6, row=[];
    for(let i=-76;i<=76;i++) {
      const x=axis(i);
      const patch=.37*sin(.43*x-.29*z)+.32*cos(.81*z+.63*x)+.47*sin(.23*z+.09*x);
      const turf=patch>.44 ? 0x777949 : patch<-.49 ? 0x4b5e3d : 0x647346;
      const bare=z>7 && abs(x-track(z))<.69+.47*roll() && z<34+roll()*5;
      row.push(point(x,height(x,z),z,bare ? 0x675e46 : turf,.92+.16*patch+.23*roll()));
      if(i>-76 && previous) {
        const k=i+76;
        quad(previous[k-1],row[k-1],row[k],previous[k]);
      }
    }
    previous=row;
  }

  // Split limestone. Keep the grain of each slab running up both faces,
  // with frost chips and patches of lichen near the weathered crown.
  function slab(x,z,y,w,d,h,angle,lean=0,color=0x878982) {
    const c=cos(angle), s=sin(angle), slope=(roll()-.5)*.19;
    const border=[[-.98,.68],[-.69,1],[.42,.96],[.91,.73],[1,-.58],
      [.7,-.91],[-.36,-1],[-.89,-.57]];
    const rim=border.map(([u,v])=>[u*(.86+.2*roll()),v*(.84+.22*roll()),.77+roll()*.31]);
    let low;
    for(const [t,r,light] of [[0,1,.37],[.24,1,.73],[.81,.92,.87],[.958,.83,1],[1,.68,1.14]]) {
      const high=rim.map(([u,v,l])=>{
        const a=.5*w*u*(r+.11*roll()), b=.5*d*v*(r+.08*roll());
        const chip=t>.8 && roll()<.29;
        return point(x+c*a+s*b+lean*t, y+h*t*(1+slope*u+(roll()-.5)*.07),
          z+c*b-s*a,chip ? 0x808660 : color,l*light,true);
      });
      if(low) for(let i=0;i<8;i++) quad(low[i],low[(i+1)%8],high[(i+1)%8],high[i]);
      low=high;
    }
    for(let i=1;i<7;i+=2) quad(low[0],low[i],low[i+1],low[i+2]);
  }
  function marker(x,z,h,w,angle,lean) {
    const y=height(x,z);
    slab(x,z,y-.73,w,.53*w,h+.73,angle,lean);
    for(let j=0;j<5;j++) {
      const u=x+w*(roll()-.5), v=z+w*(roll()-.5);
      const r=w*(.1+.33*roll());
      slab(u,v,height(u,v)-.35*r,r,r*.74,r*.85,3*roll(),.16*r,0x696c63);
    }
  }
  // One tall witness stone above the tomb. The others have split, slid
  // down the turf, or fallen against their neighbours.
  marker(-1.8,-.8,5.6,1.82,-.39,-.62);
  marker(.65,-1.1,1.04,1.32,.36,.24);
  marker(3.3,-.3,.72,3.55,-.35,.08);
  for(const [x,z,h] of [[-32,-19,4.6],[30,-11,4],[17,-49,6],[-24,-107,6],
      [54,-86,4.3],[-56,18,5],[-17,13,3.9],[-9,19,2.9],[13,17,4.2],[9,19,1.4]]) {
    marker(x,z,h,.41*h+.37,2*roll()-1,h*(roll()-.5)*.45);
  }
  for(let i=0;i<32;i++) {
    if(i%7===2 || i%9===0) continue;
    const a=(i+.17*roll())*PI/16, x=54*sin(a)-11,z=42*cos(a)-37;
    marker(x,z,1+roll()**2*5,1.12+.66*roll(),a,roll()-.55);
  }
  // The low retaining stones continue round the back of the mound.
  for(let i=3;i<63;i++) {
    const a=(i+.13*roll())*PI/33, x=15.3*sin(a),z=13.7*cos(a)-1;
    if(roll()>.24) slab(x,z,height(x,z)-.72,1.7,.98,.86+.83*roll(),a,.19,0x76796d);
  }

  const sill=ground(0,9)+.26;
  kit.box(0,7.95,sill-.34,2.68,.67,2.86,0x070b0c);
  for(const side of [-1,1]) {
    slab(1.27*side,8.78,sill-.52,1.1,2.7,2.91,.08*side,-.17*side);
    slab(1.92*side,8.64,sill-.56,.8,2.5,2.64,-.18*side,.12*side);
    for(let i=0;i<9;i++) {
      const x=(2.23+i*.93)*side, z=9.3+sin(.32*i);
      const h=max(.42,1.85-i*.17);
      slab(x,z,height(x,z)-1.42,1.34,1.48,1.4+h*.63,-.3*side,.13*side,0x777969);
    }
  }
  slab(0,8.7,sill+2.08,5.35,3.8,.96,-.04,.1,0x999989);
  for(let i=0;i<5;i++) slab(.17*sin(i),10+i*.74,height(0,10+i*.74)-.23,
    2.3+.28*roll(),1.05,.34,.16*roll(),0,0x797a72);

  previous=null;
  for(let j=0;j<=18;j++) {
    const row=[];
    for(let i=0;i<=32;i++) {
      const x=(i-16)*.2, z=5.5+(lip(x)-5.5)*j/18;
      const color=j>15 ? 0x59543d : roll()<.75 ? 0x657347 : 0x77794a;
      row.push(point(x,roof(x,z),z,color,.77+roll()*.42));
      if(i && previous) quad(previous[i-1],row[i-1],row[i],previous[i]);
    }
    previous=row;
  }
  // Pieces of the older dry stone fill show through the eroded sod.
  for(let i=0;i<22;i++) {
    const x=roll()*4.2-2.1, z=lip(x)-roll()*.65;
    slab(x,z,roof(x,z)-.43,.32+roll()*.7,.72,.31+roll()*.27,roll()-.5,0,0x747567);
  }
  for(let i=0;i<63;i++) {
    const z=12+roll()*18, x=track(z)+(roll()<.5 ? 1 : -1)*(.58+roll()*.54);
    const r=.06+roll()**3*.27;
    slab(x,z,height(x,z)-r*.32,r*1.3,r,r*.65,roll()*3,0,0x767566);
  }

  // The blades spread out from a common root. Keep a prevailing wind
  // across the ridge but vary the length and angle within each tussock.
  for(let i=0;i<3590;i++) {
    const near=i<240;
    const x=near ? roll()*5-2.5 : 52*roll()-24;
    const z=near ? 5.4+roll()*(lip(x)-5.56) : 44*roll()-12;
    if(!near && z>6 && (abs(x-track(z))<.68+roll()*.51 || z<11 && abs(x)<2.5)) continue;
    const rush=.27+.084*cos(x*.72-z*.87)+.095*sin(1.3*z+x);
    const color=roll()<.16 ? 0x999260 : roll()<.6 ? 0x757f45 : 0x667544;
    const y=surface(x,z);
    const blades=4+Math.floor(roll()*5);
    for(let j=0;j<blades;j++) {
      const a=j*2.4+x+roll(), u=x+.065*sin(a), v=z+.065*cos(a);
      const h=rush*(.52+.68*roll()), w=.009+.019*roll();
      const bend=h*(.31+.79*sin(a)), dz=h*.65*cos(a);
      const dx=w*cos(a*.64), dr=w*sin(a*.64);
      quad(point(u-dx,y-.11,v-dr,color,.35),point(u+dx,y-.11,v+dr,color,.41),
        point(u+bend+.003,y+h,v+dz,color,1.28),point(u+bend-.003,y+h,v+dz,color,1.1));
    }
  }
}
