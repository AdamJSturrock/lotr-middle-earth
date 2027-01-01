// Forest Gate, western end of the Elf-path. Local +Z faces the open vale.
// The old paving ends under the first pair of trees, where the path narrows.
const {sin,cos,hypot,min,max,abs,PI} = Math;
const angle=-68*PI/180,c=cos(angle),s=sin(angle),tau=2*PI;
const sides=[-1,1],bark=0x533e2e,bronze=0x957044,amber=0xffc373;
const moss=[0x506037,0x656a3a,0x53562c,0x656638];
const stone=[0x777365,0x898578,0x7c7664,0x938a75];
function smooth(lo,hi,x) {
  const t=min(1,max(0,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
}

function path(z) {
  const bend=z>0 ? 1.12*sin(.26*z) : 2.18*sin(z*.195)+.67*cos(z*.29);
  return (1-smooth(39,62,abs(z)))*smooth(1,12,abs(z))*bend;
}

// Sample the same trail for travellers and the ground mesh.
export const woodlandTrail = Array.from({length:23},(_,i)=>{
  const z=7-i*1.5, x=path(z);
  return [x*c+z*s,z*c-x*s];
});

export function forestGate(ctx) {
  let state=5732;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const at=(x,z)=>[x*c+z*s,z*c-x*s];
  const p=(x,y,z,col,light=1,natural=false)=>ctx.point(x*c+z*s,y,z*c-x*s,col,light,natural);
  const {quad}=ctx;
  function soil(x,z) {
    const d=abs(x-path(z)), r=hypot(x,z);
    const bank=smooth(1.12,9,d)*(1.43+.58*sin(x*.48+z*.37)+.53*cos(z*.6));
    const trail=.58+.22*cos(z*.36)+.05*sin(1.27*x+z*.92);
    const rise=smooth(6,49,-z)*(2.6+1.12*cos(.33*x));
    return ctx.ground(...at(x,z))+(trail+bank+rise)*(1-smooth(45,65,r))
      -.47*smooth(64,72,r);
  }
  ctx.registerFloor((x,z)=>hypot(x,z)<66 ? soil(x*c-z*s,x*s+z*c) : -Infinity);

  // Keep the inner rows aligned to the curving path. Wider spacing above
  // the banks lets the mesh disappear into the surrounding forest.
  const axis=i=>i*.29+Math.sign(i)*.094*max(0,abs(i)-41)**2;
  let previous;
  for(let j=-67;j<=67;j++) {
    const z=axis(j),row=[];
    for(let i=-67;i<=67;i++) {
      const u=axis(i),x=u+path(z),d=abs(u)+rand()*.2;
      const light=.74+.21*rand()+.096*sin(2.13*x+.82*z);
      const color=d<1.24 ? 0xb08d63 : d<1.6 ? 0x866542 : pick(moss);
      row.push(p(x,soil(x,z),z,color,light,d<1.46));
      if(i> -67 && previous) {
        const n=i+67;
        quad(previous[n-1],row[n-1],row[n],previous[n]);
      }
    }
    previous=row;
  }

  // Transport a section along the limb. Its deep longitudinal furrows
  // must stay continuous as the bough turns back on itself.
  function shoot(knots,col,n=8,rugged=true) {
    const flutes=Array.from({length:n},()=>rugged?.78+.44*rand():1);
    let ux=0,uy=0,uz=1,last;
    for(let i=0;i<knots.length;i++) {
      const [x,y,z,r]=knots[i],a=knots[max(0,i-1)],b=knots[min(i+1,knots.length-1)];
      const l=hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const dx=(b[0]-a[0])/l,dy=(b[1]-a[1])/l,dz=(b[2]-a[2])/l;
      let vx=dy*uz-dz*uy,vy=dz*ux-dx*uz,vz=dx*uy-dy*ux;
      if(hypot(vx,vy,vz)<.001) { vx=0;vy=dz;vz=-dy; }
      const norm=hypot(vx,vy,vz);
      vx/=norm;vy/=norm;vz/=norm;
      ux=vy*dz-vz*dy;uy=vz*dx-vx*dz;uz=vx*dy-vy*dx;
      const ring=[];
      for(let k=0;k<n;k++) {
        const ang=k*tau/n+(rugged?.075*i:0),w=r*flutes[k];
        const u=w*cos(ang),v=w*sin(ang),up=uy*u+vy*v;
        const tint=rugged ? .4+.72*flutes[k]**2 : 1;
        ring.push(p(x+ux*u+vx*v,y+up,z+uz*u+vz*v,
          rugged && up>.54*r ? moss[k%4] : col,tint,rugged));
      }
      for(let k=0;k<n;k++) {
        const k1=(k+1)%n;
        if(last) quad(last[k],last[k1],ring[k1],ring[k]);
        if(k>=2 && (!i || i===knots.length-1)) quad(ring[0],ring[k-1],ring[k],ring[0]);
      }
      last=ring;
    }
  }

  // The foresters left these old beeches standing. Their buttresses
  // spill over the old boundary stones but leave a clear strip for carts.
  function elder(x,z,h,r) {
    const y=soil(x,z),k=Math.sign(x),w=rand()*tau;
    ctx.tree(...at(x,z),h,0x47552f,y);
    // Anchor the broad flare below the steepest part of the bank.
    const trunk=[[x,y-r*2.3,z,r*1.54]];
    for(let i=0;i<=16;i++) {
      const t=i/16;
      trunk.push([x+k*.58*sin(9*t+w),y-1+t*h*.53,z+.39*cos(t*11+w),
        r*(1.04+.51*(1-t)**9-.97*t+.09*sin(t*13))]);
    }
    shoot(trunk,bark,25);
    for(let i=0;i<10;i++) {
      const a=i*tau/10+w,len=r*(1.7+rand()*2.9),knots=[];
      for(let j=0;j<=10;j++) {
        const t=j/10,b=a+.16*sin(7*t+i);
        const v=z+len*t*cos(b),u=k*max(abs(path(v))+1.64,abs(x)+len*t*sin(b));
        const rise=(1-t)**4*r*2.4+.22*cos(8*t+i)-.5*t;
        knots.push([u,soil(u,v)+rise,v,r*(.49-.43*t)]);
      }
      shoot(knots,0x57412f,10);
    }
    for(let i=0;i<4;i++) {
      const u=k*(4+rand()*6),v=(rand()-.5)*15,b=y+4+rand()*8;
      shoot([[x,b,z,r*.53],[x+.4*u,b+2,z+v*.24,r*.42],
        [x+.67*u,b+4.5,z+v*.65,r*.25],[x+u,b+6,z+v,r*.018]],bark,10);
    }
  }
  elder(-5.86,-.46,39,2.07);
  elder(6.22,.68,42,2.31);
  elder(-10,9.5,24,1.21);
  elder(12.5,7.2,23,1.32);

  // The two leaders cross overhead. Slender woody vines follow each
  // curve and hang free where the branches strain apart.
  for(const k of sides) {
    const spine=[];
    for(let i=0;i<=28;i++) {
      const t=i/28;
      const x=k*(5.92-13.21*t+.88*sin(t*tau+.27*k));
      const z=k*.87+.43*sin(9*t+k);
      const y=4.34+6.3*sin(t*2.14)+.61*sin(11*t+k)+.42*k;
      spine.push([x,y,z,1.41-1.31*t+.14*cos(t*14)]);
    }
    shoot(spine,0x513d2e,20);
    for(let j=0;j<4;j++) {
      const vein=spine.map(([x,y,z,r],i)=>{
        const a=i*.45+j*1.53;
        return [x+r*cos(a)*.59,y-r*cos(a)*.71,z+r*sin(a),.052+r*.092];
      });
      shoot(vein,j%2?0x594734:0x494733,7);
    }
    for(let j=0;j<26;j++) {
      const [x,y,z]=spine[5+Math.floor(rand()*20)];
      const drop=.89+rand()**2*2.6;
      const vine=[];
      for(let i=0;i<=6;i++) {
        const t=i/6;
        vine.push([x+.23*sin(t*6+j),y-t*drop,z+.13*t,.044-.037*t]);
      }
      shoot(vine,0x45412a,5,false);
    }
  }
  // Receding layers of trunks. Keep a long view down the worn track.
  for(let i=0;i<97;i++) {
    const z=-5-rand()*61,k=i%2 ? -1 : 1;
    const x=path(z)+k*(4.8+rand()**1.3*37);
    const h=10+rand()**1.2*29;
    ctx.tree(...at(x,z),h,pick([0x435331,0x586334,0x666539,0x364c30]),soil(x,z));
  }

  // Stonework with chipped corners and a thin overhang of moss.
  function slab(x,z,y,w,d,h,a,col,turf=false) {
    const ca=cos(a),sa=sin(a);
    const plan=[[-.8,-1],[.85,-1],[1,-.61],[1,.75],[.74,1],[-.7,1],[-1,.64],[-1,-.66]];
    let prev;
    for(const [l,size,shade] of [[0,1,.48],[.78,1,.87],[1,.88,1.07]]) {
      const row=plan.map(([u,v])=>{
        const X=u*w*.5*size*(.94+.1*rand()),Z=v*d*.5*size*(.93+.14*rand());
        return p(x+X*ca+Z*sa,y+h*(l+.061*rand()),z+Z*ca-X*sa,
          l===1 && turf?pick(moss):col,shade,true);
      });
      if(prev) for(let i=0;i<8;i++) quad(prev[i],row[i],row[(i+1)%8],prev[(i+1)%8]);
      prev=row;
    }
    for(let i=2;i<8;i++) quad(prev[0],prev[i-1],prev[i],prev[0]);
  }
  for(const k of sides) {
    for(let i=0;i<16;i++) {
      const x=k*(3.59+i*.87),z=2.41+.31*sin(.66*x)+.1*rand();
      const n=1+Math.floor(3*rand());
      for(let j=0;j<n;j++) slab(x+.11*(j%2),z,soil(x,z)-.31+j*.39,.89,.97,.49,
        .12*sin(x),pick(stone),j===n-1);
    }
  }
  for(let i=0;i<21;i++) for(let j=-1;j<=1;j++) {
    const z=i*.69-7.21,x=path(z)+j*.72+.09*sin(i*2.4);
    if(i>13 && rand()<.5) continue;
    slab(x,z,soil(x,z)-.19,.63+rand()*.21,.71,.234,.28*sin(j+i),pick(stone),false);
  }

  // Paired bronze leaf cages on the surviving waystones. Smaller markers
  // carry the eye round the second bend.
  function marker(x,z,scale) {
    const y=soil(x,z);
    const turn=(h,r,profile,col)=>ctx.lathe(...at(x,z),y+h*scale,r*scale,r*scale,
      profile.map(([v,d])=>[v*scale,d]),col,8);
    slab(x,z,y-.34,1.65*scale,1.53*scale,.64,0,stone[1],true);
    turn(.24,.77,[[0,1],[.22,1],[.43,.72],[.57,.79],[.74,.59],[1.76,.48],[1.92,.76],
      [2.07,.78],[2.23,.53]],0x867f70);
    turn(2.46,.34,[[0,.65],[.27,1],[.78,.61],[1.03,0]],amber);
    turn(3.39,.28,[[0,1],[.17,.77],[.51,0]],bronze);
    for(let i=0;i<6;i++) {
      const a=i*tau/6;
      const stem=[[.42,.65],[.51,1.09],[.35,1.52],[.53,2.29],[.29,2.47],
        [.49,2.89],[.28,3.41],[0,3.79]].map(([d,h])=>
          [x+d*scale*sin(a),y+h*scale,z+d*scale*cos(a),.036*scale]);
      shoot(stem,bronze,6,false);
    }
  }
  marker(-2.97,2.97,1);
  marker(2.9,2.53,.93);
  for(const z of [-11,-22,-35]) marker(path(z)+(z===-22?-2.2:2.2),z,.56);

  // Serrated ferns, windblown beech litter and little colonies of fungi.
  const leaf=[0x819343,0x627e39,0x536a36,0x80944c];
  for(let i=0;i<1750;i++) {
    const x=rand()*31-15,z=rand()*30-14,d=abs(x-path(z));
    if(d<1.36) continue;
    const y=soil(x,z)-.051,h=.15+rand()**2*.55;
    for(let j=0;j<5;j++) {
      const a=i+j*2.4,w=.012+.041*rand(),r=h*(.72+.48*rand()),color=pick(leaf);
      const v=(t,b,l)=>p(x+r*t*sin(a)+w*b*cos(a),y+h*l,z+r*t*cos(a)-w*b*sin(a),color,.48+l*.8);
      const b=v(.39,1,.58),u=v(.39,-1,.58),q=v(.81,.65,.76);
      quad(v(0,0,-.41),b,q,u);
      quad(u,q,v(1,0,.56+.24*sin(a)),v(.81,-.65,.76));
    }
    if(i%21) continue;
    for(let j=0;j<3;j++) {
      const u=x+.31*cos(j*3),v=z+.24*sin(j*5),r=.07+.137*rand(),bottom=soil(u,v)-.063;
      ctx.lathe(...at(u,v),bottom,r,r,[[0,.25],[1.86*r,.19]],0xd3bf97,6);
      ctx.lathe(...at(u,v),bottom+r*1.67,r,r,[[0,1],[r*.57,.84],[r*.95,0]],j?0xc56b39:0xe5b961,7);
    }
  }
  for(let i=0;i<960;i++) {
    const z=-16+rand()*32,x=path(z)+(rand()-.5)*12;
    const y=soil(x,z)+.042,a=rand()*tau,r=.046+.099*rand();
    const col=pick([0xa87b39,0x835435,0x957136,0x916735,0xb48941]);
    const v=(u,b,h)=>p(x+r*(u*sin(a)+b*cos(a)),y+h,z+r*(u*cos(a)-b*sin(a)),col);
    quad(v(-1,0,0),v(.12,.43,.013),v(1,0,.037),v(-.26,-.51,.022));
  }
}
