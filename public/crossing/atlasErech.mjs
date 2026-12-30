// The Hill of Erech, looking up from the Blackroot Vale. Work in metres
// along the old path. All bearings stay fixed as the camera circles.
const {PI,abs,sin,cos,hypot,max,min,sqrt} = Math;
function fade(a,b,x) {
  const u=max(0,min(1,(x-a)/(b-a)));
  return u*u*(3-2*u);
}

export function erech(ctx) {
  const {point,quad,ground,tree}=ctx;
  const slope=33*PI/180, c=cos(slope), s=sin(slope);
  const vertex=(x,y,z,hue,light=1,rock=false)=>
    point(c*x+s*z,y,c*z-s*x,hue,light,rock);
  let seed=1363;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function path(z) { return .87*sin(.81*z)-.23*sin(1.73*z)+max(0,z-9)*.56; }
  function surface(x,z) {
    const r=hypot(x,z);
    const base=ground(c*x+s*z,c*z-s*x);
    const crest=9.6*(1-fade(2.4,37,hypot(x,z*.93)));
    const spur=2.3*sin(.24*x+.11*z)+1.4*cos(.36*z-.12*x);
    const heave=.18*sin(1.23*x-.57*z)*sin(z*.9)+.09*cos(1.14*x+2.1*z);
    const worn=fade(2.1,3.2,z)*(1-fade(.27,.86,abs(x-path(z))));
    return base+crest+(1-fade(35,59,r))*(fade(5,25,r)*(.68*spur+2.47)
      +fade(1.9,7,r)*heave+.026*sin(3.7*x)*cos(3.1*z)-.077*worn)-fade(47,61,r);
  }

  // Only the upper part of the great globe breaks the turf. The slightly
  // warmer, duller foot marks the former level of the wind-scoured soil.
  const radius=2.38, centre=9.51;
  ctx.registerFloor((x,z)=>{
    const r=hypot(x,z);
    if(r>59) return -Infinity;
    const y=surface(c*x-s*z,s*x+c*z);
    return r<radius ? max(y,centre+sqrt(radius*radius-r*r)) : y;
  });
  let previous;
  const sides=192;
  for(let j=0;j<=71;j++) {
    const a=-.37+(PI/2+.37)*j/72, y=centre+radius*sin(a), w=radius*cos(a);
    const row=[];
    for(let i=0;i<sides;i++) {
      const t=i*2*PI/sides, x=w*sin(t), z=w*cos(t);
      const exposed=fade(9.54,10.04,y+.04*sin(12*t));
      const ripple=.033*sin(3*x-2*y+z)+.014*cos(17*z+13*x);
      // Follow a folded mineral bed through the whole outcrop, including
      // the seam around the back. Preserve the polished profile and normals.
      const bed=y-centre-.34*x-.27*z+.18*sin(x*2+z)+.057*sin(5*z-9*x+y);
      const dark=1-fade(.016,.112,abs(bed-.57+.07*sin(4*x)));
      const pale=1-fade(.012,.097,abs(bed-.71+.055*sin(3*x)));
      const fleck=.072*sin(9*bed+sin(4*x))+.043*cos(22*bed+sin(7*z));
      const pits=sin(46*x+9*y)*sin(39*y-17*z)*cos(52*z+7*x);
      const shade=(.37+.64*exposed+.5*sin(a)+ripple)*(1+fleck-.59*dark+.44*pale-.34*fade(.44,.95,pits));
      row.push(vertex(x,y,z,0x182632,shade,2));
    }
    if(previous) for(let i=0;i<sides;i++) {
      const k=(i+1)%sides;
      quad(previous[i],previous[k],row[k],row[i]);
    }
    previous=row;
  }
  const pole=vertex(0,centre+radius,0,0x182632,1.29,2);
  for(let i=0;i<sides;i+=2) quad(pole,previous[i],previous[i+1],previous[(i+2)%sides]);

  // The saddle and its path share one surface. Keep tight spacing at the
  // contact line, then open the grid out as it sinks into the valley.
  const axis=i=>i*.19+Math.sign(i)*.085*max(0,abs(i)-52)**2;
  const cairns=[[-3.56,2.37,6],[2.74,4.77,3],[-3,7.04,2],[4,10,5]];
  previous=null;
  for(let j=-76;j<=76;j++) {
    const z=axis(j), row=[];
    for(let i=-76;i<=76;i++) {
      const x=axis(i), r=hypot(x,z);
      const blotch=.46*sin(x*.65-z*.24)+.27*cos(z*1.79+x*.95)+.27*sin(2*x-z*1.17);
      const earth=r<2.97+rand()*.22+.16*blotch ||
        (z>2 && z<24+rand()*4 && abs(x-path(z))<.46+.29*rand());
      const turf=blotch>.32 ? 0x87834e : blotch<-.39 ? 0x505e3d : 0x697644;
      const hue=earth ? (rand()<.37 ? 0x73644c : 0x85765b) : turf;
      // Contact shade fades into the track and grass around the cairns.
      // Use raw rock for the eroded path to avoid regular paving courses.
      let light=.13+.87*fade(2.32,3.27,r);
      if(r<12) for(const [u,v] of cairns) light*=.32+.68*fade(.28,.93,hypot(x-u,z-v));
      row.push(vertex(x,surface(x,z),z,hue,(.86+.19*blotch+.26*rand())*light,earth));
      if(previous && i>-76) {
        const k=i+76;
        quad(previous[k-1],row[k-1],row[k],previous[k]);
      }
    }
    previous=row;
  }

  // Low, wind-bent copses flank the saddle, leaving a gap under the
  // snow line. The approach itself stays open across the whole crown.
  for (const [u,v,n] of [[-24,-26,11],[30,-29,13],[-44,-31,9],[15,-47,5]]) {
    for (let i=0;i<n;i++) {
      const a=i*2.4+u, r=12*sqrt((i+.5)/n);
      const x=u+r*cos(a), z=v+r*sin(a);
      const h=7.6+4.4*sin(i*2+u)+2.5*cos(i*.72);
      const y=surface(x,z);
      tree(c*x+s*z,c*z-s*x,max(4,h),[0x728044,0x566642,0x758758][i%3],max(0,y)-.18);
    }
  }

  // Wind-split shale in overlapping beds. Keep the same fracture running
  // from the foot to the upper lip of each rock.
  function shard(x,z,y,w,d,h,angle,tint) {
    const u=cos(angle),v=sin(angle);
    const grain=Array.from({length:8},()=>.74+.4*rand());
    const tilt=.19*(rand()-.5);
    let last;
    for(const [f,size,l] of [[0,1,.26],[.6,1,.62],[.92,.87,.96],[1,.69,1.12]]) {
      const ring=grain.map((g,i)=>{
        const a=(i+.5)*PI/4, r=g*size;
        const p=w*(r*sin(a)-f*.13), q=d*r*cos(a);
        return vertex(x+p*u+q*v,y+h*f*(.93+.12*g+tilt*sin(a)),z+q*u-p*v,
          f===1 && rand()<.27 ? 0x80815f : tint,g*l,true);
      });
      if(last) for(let i=0;i<8;i++) {
        const k=(i+1)%8;
        quad(last[i],last[k],ring[k],ring[i]);
      }
      last=ring;
    }
    // Close the tilted upper face with an uneven crown, so the grazing
    // light catches its centre as well as the fractured rim.
    const cap=vertex(x-w*.11,y+h*1.14,z,tint,1,true);
    for(let i=0;i<8;i++) quad(last[i],last[(i+1)%8],cap,cap);
  }
  for(let i=0;i<43;i++) {
    const a=.56+5.19*rand(), r=5+rand()**2*26;
    const x=r*sin(a), z=r*cos(a);
    for(let k=0;k<5;k++) {
      const p=x+rand()*1.7-.85, q=z+rand()*1.12-.56;
      const w=(.17+.52*rand())*min(3,r*.15);
      shard(p,q,surface(p,q)-.63*w,w,.68*w,w*(.89+.46*rand()),
        .25+.48*rand(),rand()<.4 ? 0x797769 : 0x61635e);
    }
  }
  // A wayfarer's cairn on the near bend and two collapsed ones below it.
  for(const [x,z,count] of cairns) {
    let y=surface(x,z)-.19;
    for(let j=0;j<count;j++) {
      const r=.51*(1-j/(count+.5)), h=r*(.59+rand()*.23);
      shard(x+.048*sin(4*j),z,y,r,r*.8,h,.71*rand(),j%2 ? 0x706e63 : 0x8f8d80);
      y+=h*.83;
    }
  }
  for(let i=0;i<171;i++) {
    const a=rand()*PI*2, r=2.37+rand()*.89;
    const z=i<90 ? r*cos(a) : 3+rand()*9;
    const x=i<90 ? r*sin(a) : path(z)+(rand()<.5 ? 1 : -1)*(.37+rand()*.4);
    const w=.028+.143*rand()**3;
    shard(x,z,surface(x,z)-.52*w,w,.66*w,w*(.79+rand()*.64),a,0x67675e);
  }

  // Bents blow across the crest. A few longer patches sway about their
  // roots. Shorter shoots and the old bleached stems shelter in the lee.
  function tuft(x,z,y,h,n) {
    const hue=rand()<.18 ? 0xa49b68 : rand()<.61 ? 0x7d8045 : 0x637345;
    for(let j=0;j<n;j++) {
      const a=2.4*j+rand(), px=x+.055*cos(a), pz=z+.055*sin(a);
      const b=h*(.55+rand()*.51), t=px-b*(.56+.64*cos(a)), v=pz+b*.51*sin(a);
      const dx=.015*sin(2*a), dz=.015*cos(2*a);
      quad(vertex(px-dx,y-.083,pz-dz,hue,.29),vertex(px+dx,y-.083,pz+dz,hue,.43),
        vertex(t+.002,y+b,v,hue,1.26),vertex(t-.002,y+b,v,hue,1.18));
    }
  }
  for(let i=0;i<2520;i++) {
    const a=rand()*2*PI, r=2.86+rand()**1.34*9;
    const x=r*sin(a),z=r*cos(a);
    if(z>2 && abs(x-path(z))<.56+.2*rand()) continue;
    const y=surface(x,z);
    const h=.15+.1*rand()+.07*sin(2.52*x-.76*z)+.043*cos(z*3.7);
    if(i%37===0 && z>0 && r<7) {
      ctx.moving('grass',c*x+s*z,y,c*z-s*x,()=>{
        for(let j=0;j<6;j++) tuft(x+.09*cos(j),z+.09*sin(j),y,h+.15,7);
      });
    } else tuft(x,z,y,h,6);
    if(i%9===0 && z>0 && r<8) flower(x,z,y,h,.021);
  }

  function flower(x,z,y,h,size) {
    const top=y+h+.04, u=x-h*.37;
    quad(vertex(x-.005,y-.04,z,0x46512d),vertex(x+.005,y-.04,z,0x46512d),
      vertex(u+.004,top,z,0x9a9654),vertex(u-.004,top,z,0x9a9654));
    for(let j=0;j<5;j++) {
      const a=2*PI*j/5, px=size*sin(a), pz=size*cos(a);
      quad(vertex(u,top,z,0xc8a562),vertex(u+px-pz*.42,top+.008,z+pz+px*.42,0xdad6ac),
        vertex(u+px*1.3,top+.013,z+pz*1.3,0xe7e8db),vertex(u+px+pz*.42,top+.008,z+pz-px*.42,0xe4e3da));
    }
  }

  // Dense pockets of bent grass and pale saxifrage grow along the edges
  // of the worn track. Clumps part around the exposed gravel and stones.
  for(let i=0;i<71;i++) {
    const z=3+rand()*6.8, x=path(z)+(rand()<.47 ? -1 : 1)*(.68+rand()**2*2.14);
    const span=.13+.43*rand(), flowering=rand()<.36;
    for(let j=0;j<10;j++) {
      const u=x+span*(rand()-.5), v=z+span*(rand()-.5)*1.72;
      if(abs(u-path(v))<.49 || cairns.some(([p,q])=>hypot(u-p,v-q)<.47)) continue;
      const y=surface(u,v), h=.08+.18*rand();
      tuft(u,v,y,h,6);
      if(flowering && j%2===0) flower(u,v,y,h,.019+.013*rand());
    }
  }
}
