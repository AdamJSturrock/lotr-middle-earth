// Native metres around the place pin in both scales. The inhabited
// platforms and paths also carry the local walking surface.
const { cos, sin, abs, hypot, max, min, PI, sqrt } = Math;
const tau = PI*2, sides = [-1,1];
const marble=0xeae4cc, gold=0xdfac52, brass=0x986238, cedar=0x694233, bronze=0x608683;
const bark=0x998a76, stone=0x90887a, moss=0x576338, lamp=0xffd690, slate=0x484953;
const autumn=[0xd6a735,0xdf872c,0xffcc56,0x8d9832,0xb2592b];
const green=[0x23422e,0x5b742e,0x305341,0x636a3c,0x29552c];
const clamp = t => min(1,max(0,t));
function ease(t){ t=clamp(t); return t*t*(3-2*t); }

export function elven({ground,box,tree,lathe,point,quad,registerFloor},id) {
  let seed = 31657;
  const rand = ()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const pick = list=>list[Math.floor(rand()*list.length)];
  const floors=[];
  let land=ground;
  registerFloor?.((x,z)=>{
    if(abs(x)>210 || abs(z)>210) return -Infinity;
    let h=land(x,z);
    for(const f of floors) h=max(h,f(x,z));
    return h;
  });

  function grid(n,m,at) {
    let row;
    for(let j=0;j<=m;j++){
      const next=[];
      for(let i=0;i<=n;i++){
        next.push(point(...at(i/n,j/m,i,j)));
        if(i && j) quad(row[i-1],row[i],next[i],next[i-1]);
      }
      row=next;
    }
  }
  // Transport an orthonormal frame along a branch, arch or handrail.
  function stem(n,r,color,path,k=5) {
    let ref,prev;
    for(let i=0;i<=n;i++){
      const [x,y,z,w=1]=path(i/n);
      const a=path(max(0,(i-1)/n)), b=path(min(1,(i+1)/n));
      const norm=hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const u=(b[0]-a[0])/norm,v=(b[1]-a[1])/norm,l=(b[2]-a[2])/norm;
      const [p,q,s]=ref ?? (abs(l)<.88?[0,0,1]:[1,0,0]);
      const h=p*u+q*v+s*l, inv=1/sqrt(max(.000001,1-h*h));
      const dx=(p-u*h)*inv, dy=(q-v*h)*inv, dz=(s-l*h)*inv;
      ref=[dx,dy,dz];
      const ring=[];
      for(let j=0;j<k;j++){
        const c=r*w*cos(j*tau/k),d=r*w*sin(j*tau/k);
        ring.push(point(x+dx*c+(v*dz-l*dy)*d,y+dy*c+(l*dx-u*dz)*d,
          z+dz*c+(u*dy-v*dx)*d,color,.9+.09*cos(j*11)));
      }
      if(prev) for(let j=0;j<k;j++) quad(prev[j],prev[(j+1)%k],ring[(j+1)%k],ring[j]);
      prev=ring;
    }
  }
  function surround(r,h,palette,count) {
    for(let i=0;i<count;i++){
      const a=rand()*tau,d=r*(1+rand()*.55), x=d*sin(a), z=d*cos(a);
      const size=h*(.5+.65*rand())*(.24+.76*ease((.93-cos(a))/.65));
      if(z>0 && abs(x)<.62*z) continue;
      tree(x,z,size,pick(palette),land(x,z)-.4);
    }
  }
  function hill(w,d,h,shade){
    land=(x,z)=>{
      const r=hypot(x/w,z/d)+.018*sin(x*.21)*cos(z*.17);
      return ground(x,z)+h*(1-ease((r-.18)/.84));
    };
    grid(92,42,(t,v)=>{
      const a=-t*tau, x=w*1.1*v*sin(a),z=d*1.1*v*cos(a);
      return [x,land(x,z)+.08-.45*ease((v-.85)/.14),z,shade,.85+.16*sin(.14*x-.08*z)
        +.12*sin(.29*x+.39*z)+.17*cos(.08*x-.17*z)+.35*rand()];
    });
  }
  function dais(x,z,y,r,base,col=marble){
    lathe(x,z,y,r,r,[[base-y,.92,.46],[-1.2,.89,.64],[-.66,1,.81],[-.28,1],[0,.98]],col,48);
    floors.push((u,v)=>hypot(u-x,v-z)<r ? y:-Infinity);
  }
  function lantern(x,z,y,r){
    lathe(x,z,y,r,r,[[0,.5],[r*.8,1],[r*2.6,.61],[r*3,.21]],lamp,8);
    lathe(x,z,y+r*2.6,r,r,[[0,1.12],[r*.6,.45],[r*1.6,0]],gold,8);
  }
  // A flared bole, buttressed roots and crooked leaders meet the real
  // groves at the crown. The galleries occupy the clear shaft below.
  function mallorn(x,z,y,h,r,palette,wood=bark){
    grid(32,22,(u,t)=>{
      const a=t*tau,angle=u*tau+.22*sin(a),size=r*(1-.61*t+1.2*(1-t)**15)*(.92+.12*sin(9*angle+a));
      return [x+size*sin(angle),y-1.8+h*.76*t,z+size*cos(angle),wood,.81+.15*cos(7*angle)+.08*rand()];
    });
    for(let i=0;i<13;i++){
      const a=i*2.4, dx=sin(a), dz=cos(a);
      const len=r*(2.1+rand()*1.9);
      stem(9,r*.39,wood,t=>[x+dx*len*t,y+(.14*h+2)*(1-t)**4-1.5*t,z+dz*len*t,.13+1.4*(1-t)],7);
      const reach=h*(.11+.17*rand()), base=y+h*(.54+.14*rand());
      const rise=h*(.13+.09*rand());
      const branch=t=>[x+dx*reach*t+1.1*sin(5*t),base+rise*(.48*t+.52*t*t),z+dz*reach*t+1.5*sin(6*t),1.1-t];
      stem(10,r*.42,wood,branch,8);
      const [u,v,w]=branch(.96);
      tree(u,w,h*(.18+.16*rand()),pick(palette),v-2);
    }
    tree(x,z,h*.38,pick(palette),y+h*.68);
  }
  function arch(x,z,y,a,w,h,col){
    const c=cos(a),s=sin(a);
    for(const k of sides){
      const at=(r,q)=>[x+c*r*k,y+q,z-s*r*k];
      stem(13,.042*w,col,t=>at(w*.5*(1-t**3),h*(.89*t+.11*t*t)),7);
      stem(9,.016*w,gold,t=>at(w*.44*(1-t*t),h*(.36+.62*t)));
      const u=x+k*w*.5*c,v=z-k*w*.5*s;
      lathe(u,v,y,w*.076,w*.076,[[-.27,1.3],[h*.07,1.1],[h*.13,.78],[h*.22,.41]],col,10);
    }
    lantern(x,z,y+.87*h,.36);
  }
  function flet(x,z,y,r,high){
    dais(x,z,y,r,y-2.2,marble);
    const h=r*.93;
    for(let i=0;i<12;i++){
      const a=i*PI/6,u=sin(a),v=cos(a);
      stem(7,.51,cedar,t=>[x+r*.9*t*u,y-7*(1-t)**2-1,z+r*.9*t*v,1.8-t]);
      const flare=t=>r*.88*(1-t**3);
      stem(10,.3,marble,t=>[x+u*flare(t),y+h*t,z+v*flare(t)]);
      stem(8,.16,gold,t=>[x+u*r*(.88+.17*sin(PI*t)),y+h*.79*t,z+v*r*(.88+.17*sin(PI*t))]);
      lantern(x+u*r*.92,z+v*r*.92,y+1,.52);
      // Narrow glazed leaves spring up behind the open gallery.
      grid(4,7,(s,t)=>{
        const a=(i+.5)*PI/6+(s-.5)*.27*sin(t*PI)**.61;
        return [x+sin(a)*r*.61,y+h*(.06+.56*t),z+cos(a)*r*.61,lamp,.92+.08*cos(s*tau)];
      });
      if(high) stem(9,.17,gold,t=>[x+u*r*.82,y+h*(.65+t*.52),z+v*r*.82,1.5-t]);
      // The thin silk roof scallops upward between the branching ribs.
      grid(5,8,(s,t)=>{
        const b=a+s*PI/6, d=r*(1.04-t*.99);
        return [x+d*sin(b),y+h*(.57+.65*t*t+.088*(1-t)*sin(PI*s)),z+d*cos(b),high?0xcadfdb:bronze,.89+.1*cos(PI*s)];
      });
    }
    stem(48,.14,gold,t=>[x+.96*r*sin(t*tau),y+1.23,z+.96*r*cos(t*tau)]);
  }
  function crossing(x,z,y,u,v,h,width,drop){
    const dx=u-x,dz=v-z,length=hypot(dx,dz);
    const at=(t,q,p)=>[x+t*dx+q*dz/length,y+(h-y)*t-drop*sin(t*PI)+p,z+t*dz-q*dx/length];
    grid(2,58,(s,t,i,j)=>[...at(t,(s-.5)*width,0),j%3?0xb69267:0x886749]);
    floors.push((a,b)=>{
      const t=((a-x)*dx+(b-z)*dz)/(length*length);
      return t>=0 && t<=1 && abs((a-x)*dz-(b-z)*dx)<width*.5*length ? at(t,0,0)[1]:-Infinity;
    });
    for(const k of sides){
      const q=width*.5*k;
      stem(26,.23,cedar,t=>at(t,q,-.12));
      stem(26,.095,gold,t=>at(t,q,1.22));
      for(let j=0;j<=24;j++){
        const [a,b,c]=at(j/24,q,-.18);
        box(a,c,b,.17,.18,1.49,cedar);
        if(j%6===0) lantern(a,c,b+1.41,.23);
      }
    }
  }
  function winding(x,z,base,y,r){
    const count=Math.ceil((y-base)/.18), turn=count*.4/r;
    const at=(t,d,h)=>[x+d*sin(turn*t),base+(y-base)*t+h,z+d*cos(turn*t)];
    for(let j=0;j<count;j++){
      const [u,v,w]=at(j/count,r,-.22);
      box(u,w,v,.57,2.75,.26,0xc7ad80,j*turn/count);
      if(j%5===0){
        const [a,b,c]=at(j/count,r+1.27,0);
        box(a,c,b,.19,.19,1.3,marble);
        if(j%20===0) lantern(a,c,b+1.3,.31);
      }
    }
    const rails=Math.ceil(count/2);
    stem(rails,.105,marble,t=>at(t,r+1.27,1.25));
    for(const d of [r-1.2,r+1.2]) stem(rails,.21,cedar,t=>at(t,d,-.22));
    floors.push((u,v)=>{
      if(abs(hypot(u-x,v-z)-r)>1.33) return -Infinity;
      const a=Math.atan2(u-x,v-z), t=(a+tau*Math.floor((turn-a)/tau))/turn;
      return t>=0 ? base+(y-base)*t:-Infinity;
    });
  }

  if(id==='caras-galadhon'){
    hill(113,104,9,0x94aa57);
    surround(103,57,autumn,194);
    const halls=[[0,-17,60,17],[-54,-32,42,12],[47,-49,48,11],[-55,31,31,10],[57,26,34,12],[9,-74,33,9]];
    halls.forEach(([x,z,y,r],i)=>{
      const floor=land(x,z);
      mallorn(x,z,floor,(y-floor)*1.83,i?3.7:5.25,autumn,0xc2beaa);
      flet(x,z,y,r,!i);
      if(i<4) winding(x,z,floor,y-1,i?5.6:7.4);
    });
    for(const [a,b] of [[0,1],[0,2],[0,4],[1,3],[2,4],[1,5],[2,5]]){
      const [x,z,y,r]=halls[a],[u,v,h,d]=halls[b];
      const angle=Math.atan2(u-x,v-z);
      crossing(x+.91*r*sin(angle),z+.91*r*cos(angle),y,u-.91*d*sin(angle),v-.91*d*cos(angle),h,2.5,2.7);
    }
    const y=land(0,30)+.6;
    dais(0,30,y,10,y-4);
    lathe(0,30,y,2,2,[[0,.89],[.32,.73],[.97,.34],[1.3,.93],[1.6,1]],marble,32);
    lathe(0,30,y+1.6,1.8,1.8,[[0,1],[.04,1]],0x69b7bb,32);
    // A secluded mirror court opens to the approach on the south.
    for(let i=0;i<18;i++){
      const a=i*tau/18,u=9*sin(a),v=30+9*cos(a);
      lantern(u,v,y,.37);
      if(i>=4 && i<=14) arch(u,v,y,a,3.18,6.4+3*sin(PI*(i-4)/10),marble);
    }

    // Two intertwined woodland walks spiral down the hill. Trace the
    // margins at the same height as the paving to avoid floating steps.
    const paths=[];
    function walk(n,w,path){
      const at=(t,offset)=>{
        const [x,z]=path(t),[u,v]=path(t+.0001),d=hypot(u-x,v-z);
        const a=x+(v-z)*offset/d,b=z-(u-x)*offset/d;
        return [a,land(a,b)+.2,b];
      };
      grid(6,n,(u,t,i,j)=>[...at(t,(u-.5)*w),
        i===0||i===6?0x93713b:i===1||i===5?0xe8d4a5:0xc8aa71,.86+.12*rand()+.1*cos(j*.9)]);
      for(let i=0;i<=n;i++){
        const t=i/n;
        paths.push(path(t));
        if(i%10===3) for(const k of sides){
          const [x,b,z]=at(t,k*(.5*w+.4));
          lathe(x,z,b,.31,.31,[[-.4,1.7],[.29,1.1],[1.85,.54],[2.1,1.12]],marble,6);
          lantern(x,z,b+2.1,.44);
        }
      }
    }
    for(const k of sides) walk(127,3.8,t=>{
      const a=t*4.95+.17,r=21+61*t;
      return [k*r*sin(a),k*r*cos(a)+10];
    });
    walk(58,5,t=>[9*sin(t*PI*2),39+t*75]);
    walk(19,4,t=>[3*sin(t*PI),2+t*21]);

    // A broken belt of understorey, with amber stands behind the trunks
    // and soft fern beds following the contours between the paths.
    for(let i=0;i<402;i++){
      const a=i*2.4,d=15+94*sqrt(rand()),x=d*sin(a),z=d*cos(a);
      if(hypot(x,z-30)<13 || paths.some(([u,v])=>(u-x)**2+(v-z)**2<12)) continue;
      const front=z>0 && abs(x-.22*z)<25;
      const h=front ? 1.8+rand()*3 : z<0 ? 6+rand()*24 : 4+rand()*11;
      tree(x,z,h,pick(i%3 ? green : autumn),land(x,z)-.28);
    }
    for(let i=0;i<501;i++){
      const a=i*2.4,d=7+88*rand(),x=d*sin(a),z=d*cos(a);
      if(hypot(x,z-30)<11 || paths.some(([u,v])=>(u-x)**2+(v-z)**2<6)) continue;
      const h=land(x,z),r=.27+rand()*.93;
      lathe(x,z,h,r,r,[[-.38,1,.45],[r*.6,.82],[r*.89,.45]],pick([0x788e3a,0xa0a932,0x637e59,0xa17632]),6);
      if(i%3===0) lathe(x,z,h+r*.68,r*.5,r*.5,[[0,1],[.45,.39]],i%2?marble:gold,5);
    }
    return;
  }

  if(id==='cerin-amroth'){
    hill(74,65,15,0x7e9c43);
    surround(75,34,autumn,183);
    const y=land(0,0);
    mallorn(0,0,y,48,3.25,autumn);
    flet(0,0,y+21,8.5,true);
    winding(0,0,y,y+20,4.7);
    for(const r of [23,42]) for(let i=0;i<18;i++){
      const a=i*2.4,x=r*sin(a),z=r*cos(a),h=21+rand()*12;
      if(abs(x)<10 && z>0) continue;
      const foot=land(x,z);
      if(r===42) stem(9,.93,marble,t=>[x+1.25*sin(t*4),foot-1+t*h*.63,z+t*1.7,1.34-t],10);
      tree(x,z,h,pick(r===23?autumn:green),foot-.45);
    }
    // Dots of elanor and niphredil follow the contour round the hill.
    for(let i=0;i<1950;i++){
      const a=rand()*tau,r=8+rand()*53,x=r*sin(a),z=r*cos(a)*.89;
      if(z>0 && abs(x-2*sin(z*.2))<2.6) continue;
      const h=land(x,z),w=.13+.28*rand();
      lathe(x,z,h,w,w,[[0,.19],[.38,1],[.51,.61]],i%3?0xf5c83d:0xfff2cc,5);
    }
    grid(3,54,(u,t)=>{
      const z=t*77,x=2*sin(z*.2)+4*(u-.5);
      return [x,land(x,z)+.19,z,0xb8a567,.7+.25*rand()];
    });
    return;
  }

  if(id==='lindon'){
    hill(120,104,6,0x848339);
    surround(95,51,autumn,231);
    const y=8;
    dais(0,-13,y,50,-1);
    dais(0,-18,y+1.7,22,y);
    mallorn(0,-18,y+1.7,67,4.38,[0xffc233,0xf5a822,0xf6cf44],0xb5a387);
    for(const r of [31,47]){
      for(let i=2;i<23;i++){
        const a=(i-.5)*tau/24, x=r*sin(a),z=r*cos(a)-13;
        const h=(r===31?10:16)+4*(1-cos(a));
        arch(x,z,y,a,r*.265,h,marble);
        if(r===47){
          const px=1.045*x,pz=z+2*cos(a);
          stem(7,.3,gold,t=>[px,y+h*t,pz]);
          grid(8,15,(s,t)=>[px+(s-.5)*4*cos(a)+.71*sin(t*7+s),y+h*(.92-.62*t)+t**7*abs(2*s-1)*2,
            pz-(s-.5)*4*sin(a)+1.4*t*sin(s*4+t*6),i%2?0xbc6525:0x824026,.78+.2*sin(s*9)]);
        }
      }
    }
    for(let i=0;i<42;i++){
      const z=35+i*1.37;
      const level=max(land(0,z)+.35,y-i*.194);
      box(0,z,level-3,16,1.4,3,marble);
      if(i%4===0) for(const k of sides){
        box(k*7.7,z,level,.8,.8,1.6,stone);
        lantern(k*7.7,z,level+1.6,.46);
      }
    }
    floors.push((x,z)=>abs(x)<8&&z>34&&z<93?max(land(0,z)+.35,y-(z-35)*.142):-Infinity);
    for(let i=0;i<160;i++){
      const a=rand()*tau,r=56+rand()*49;
      const x=r*sin(a),z=r*cos(a);
      if(z>0 && abs(x)<.79*z) {
        if(abs(x)>17) tree(x,z,4+6*rand(),pick(autumn),land(x,z));
      } else tree(x,z,24+rand()*24,pick(autumn),land(x,z));
    }
    for(let i=0;i<24;i++){
      const a=i*tau/24;
      stem(10,.095,gold,t=>[sin(a+t*.13)*(23+7*t),y+.11,cos(a+t*.13)*(23+7*t)-13]);
    }
    return;
  }

  if(id==='thranduils-halls'){
    surround(108,55,green,322);
    // A recessed vaulted cavity in a continuous, heavily folded rock face.
    const cliff=(u,v)=>{
      const a=tau*u;
      const radius=1-.66*v**3-.34*v**12;
      const x=119*sin(a)*radius, crease=sin(17*a+3*v)+.4*cos(39*a-9*v);
      const mouth=28*ease((26-abs(x))/13)*ease((.58-v)/.24)*max(0,cos(a));
      const z=-77+radius*77*cos(a)+crease*4-mouth;
      return [x,-7+v*(96+15*sin(3*a)*(1-v)+6*crease*(1-v)),z,
        v>.71+.09*sin(13*a)?moss:0x615e59,.78+.17*crease+.2*v];
    };
    grid(165,43,cliff);
    for(let j=0;j<110;j++){
      const t=rand(),v=.62+.31*rand(),[x,y,z]=cliff(t,v);
      tree(x,z,17+32*rand(),pick(green),y-5);
    }
    for(const k of sides) for(let i=0;i<31;i++){
      const x=k*(31+rand()*75), z=-12-.002*x*x, y=10+42*rand();
      lathe(x,z,0,8+rand()*13,10+rand()*8,[[-6,1.1,.42],[y*.4,.94,.62],[y*.76,.86,.74],[y,.46]],i%4?0x606052:moss,11);
      tree(x,z,9+22*rand(),pick(green),y-1.6);
    }
    // A flat undercut at the portal, a steep wooded hill above. Its
    // forecourt stops at the arch and leaves the bridge clear to walk.
    const bed=land;
    land=(x,z)=>{
      if(abs(x)<13 && z>=-10) return bed(x,z);
      const d=hypot(x/119,(z+77)/77);
      return d<.99 ? max(bed(x,z),88*(1-d**3)**.56-3):bed(x,z);
    };
    grid(90,18,(u,v)=>{
      const a=tau*u, r=v*(1+.03*sin(8*a)+.03*sin(17*a));
      const x=106*r*cos(a),z=23+21*r*sin(a)+6*cos(x*.079);
      return [x,.96+.05*sin(z*4+x),z,v>.87?0x84aea5:0x32575c,.8+.17*rand()];
    });
    for(const k of sides){
      // Sill and stepped basalt spillway between the ragged shoulders.
      for(let i=-4;i<=4;i++){
        const x=k*(52+3.25*i), h=51+abs(i)**2*.38;
        lathe(x,-21,0,6,12,[[-3,1.22,.44],[34,1.08,.63],[h-2,.84],[h,1]],0x685f51,12);
        if(abs(i)>2) tree(x,-20,17+abs(i),pick(green),h-1);
      }
      for(let i=0;i<22;i++){
        grid(1,19,(u,v)=>[k*(48+.39*i+u*.63)+1.5*sin(v*4),52-52*v*v,-11+29*sin(PI*v/2)+rand(),0xd8f4fb,.7+.31*rand()]);
        const x=k*(47+12*rand()),z=18+5*rand();
        lathe(x,z,.82,2.4,2.6,[[0,1],[rand()*1.65+.32,.3]],0xa1bfc0,8);
      }
      for(let i=0;i<8;i++){
        stem(20,1.4,cedar,t=>[k*(3+i*3.1+11*sin(t*PI)),5+t*54,4+5*sin(t*4+i)-t**3*45,1.6-t],9);
      }
    }
    dais(0,-9,8,17,-4,stone);
    box(0,-12,8,26,4,27,cedar);
    for(let i=-8;i<=8;i++){
      const x=i*1.38;
      box(x,-9.7,8,1.07,.7,24,0x382c25);
      box(x,-9.1,13,.22,.42,16-abs(i),lamp);
    }
    for(let j=0;j<4;j++) arch(0,-8+j*3,8,0,23+j*2,27+j*3,j%2?brass:0x9e8871);
    crossing(0,2,8,0,57,2,6,-4);
    // Roots interlace beneath the high arch. The last stone steps meet
    // the forest floor on the far bank.
    for(const k of sides) for(let j=0;j<5;j++){
      stem(34,.46,0x5f4030,t=>[k*(2.77+.54*cos(j+t*9)),7.41-6*t+4*sin(t*PI)
        -(1.57+j*.54)*(1-sin(t*PI))+.34*sin(t*17+j),2+55*t],8);
    }
    for(let i=0;i<15;i++){
      const level=2*(1-i/15)+ground(0,66)*i/15;
      box(0,57.15+.64*i,level-4,6.23+i*.22,.68,4,stone);
    }
    floors.push((x,z)=>abs(x)<3.2&&z>=57&&z<66?2+(ground(0,66)-2)*(z-57)/9:-Infinity);
    for(const k of sides) for(let i=0;i<4;i++){
      const x=k*(6+i*3.8);
      lathe(x,4,0,1.6,1.6,[[-3,1.6],[17,.66],[19,1],[22,.48]],stone,13);
      lantern(x,4,22,1);
    }
    for(let i=0;i<23;i++){
      const a=i*2.4, x=48+9*sin(a)+i*1.1,z=26+5*cos(a);
      lathe(x,z,.96,.68,.68,[[-.21,.86],[.4,1],[.92,.84]],cedar,12);
      for(const y of [1.17,1.64]) lathe(x,z,y,.683,.683,[[0,1],[.09,1]],slate,12);
    }
    for(let i=0;i<160;i++){
      const a=rand()*tau,x=105*cos(a),z=23+21*sin(a)+6*cos(x*.079);
      if(abs(x)>6){
        lathe(x,z,0,4,2,[[-3,1],[1.65,.78],[3*rand()+1.9,.4]],i%3?stone:moss,9);
        if(i%4===0 && abs(x)>25) tree(x,z,6+rand()*11,pick(green),1);
      }
    }
    // The forest path approaches through two ranks of low sentinel lamps.
    grid(8,78,(s,t,i,j)=>{
      const z=66+t*84,x=sin(10*t)*t*11+(s-.5)*(8-3*t);
      return [x,ground(x,z)+.18,z,i===0 || i===8 ? moss : 0x9c834d,.79+.28*rand()+.08*cos(j*7)];
    });
    for(const k of sides) for(let i=0;i<72;i++){
      const t=rand(), z=66+83*t, x=sin(10*t)*t*11+k*(6+rand()*57);
      tree(x,z,3+rand()*min(17,abs(x)*.45),pick(i%3?green:autumn),ground(x,z)-.25);
      if(i%9===0){
        const a=i/72, z=65+83*a, x=sin(10*a)*a*11+k*4.6;
        const y=ground(x,z);
        lathe(x,z,y,.48,.48,[[-.3,1.2],[1,.62],[2.51,.44],[2.8,1]],brass,9);
        lantern(x,z,y+2.8,.55);
      }
    }
    return;
  }

  // The smiths' capital. The pierced bronze crown of the forge rises
  // behind fractured stone galleries and a surviving double aqueduct.
  hill(128,103,8,0x81985a);
  surround(119,30,green,225);
  const courts=[];
  function rotunda(x,z,r,y,h,complete){
    courts.push([x,z,r*1.38]);
    dais(x,z,y,r*1.38,ground(x,z)-4,stone);
    lathe(x,z,y,r,r,[[0,1.13,.62],[h*.09,1.13],[h*.13,.98],[h*.68,.94],[h*.72,1.08],[h*.76,1.08]],marble,32);
    for(let i=0;i<16;i++){
      const a=i*PI/8,u=x+r*sin(a),v=z+r*cos(a);
      box(u,v,y,r*.14,r*.2,h*.78,stone,a);
      box(u,v,y+h*.25,r*.19,r*.23,h*.34,0x493b2e,a);
      box(u,v,y+h*.27,r*.11,r*.24,h*.3,bronze,a);
      if(complete || i%7<4) {
        arch(u,v,y+h*.75,a,r*.395,h*.25,marble);
        // The stone drum carries the load behind the pierced lantern.
        box(u,v,y+h*.732,r*.168,r*.21,h*.28,marble,a);
        box(u,v,y+h*.924,r*.254,r*.26,h*.078,stone,a);
        const b=a+.5*PI/8;
        box(x+.87*r*sin(b),z+.87*r*cos(b),y+h*.762,r*.2,r*.13,h*.156,lamp,b);
      }
    }
    if(!complete) return;
    lathe(x,z,y,r,r,[[.72*h,.89,.43],[.93*h,.87,.65],[.952*h,1.06],[h,1.14]],0x806c5a,32);
    lathe(x,z,y,r,r,[[.68*h,1.03],[.7*h,1.13],[.73*h,1.12]],brass,32);
    const roof=(a,t)=>[x+r*1.2*cos(t)*sin(a),y+h+r*1.13*sin(t),z+r*1.2*cos(t)*cos(a)];
    grid(48,20,(u,v)=>[...roof(u*tau,v*PI/2),bronze,.88+.19*cos(16*u*tau)]);
    for(let i=0;i<16;i++) stem(12,.27,gold,t=>roof(i*PI/8,t*PI/2));
    lathe(x,z,y+h,r,r,[[-.9,1.23],[.6,1.24]],brass,32);
    lathe(x,z,y+h+r,r*.28,r*.28,[[0,1],[5,.78],[6,1],[13,0]],gold,16);
  }
  rotunda(-14,-29,16,13,56,true);
  for(let i=0;i<12;i++){
    const a=i*2.4,r=47+rand()*35;
    if(cos(a)>.42) continue;
    const x=r*sin(a),z=r*cos(a);
    rotunda(x,z,6+rand()*4,land(x,z)+3,14+rand()*17,i%3!==1);
  }
  for(let i=-8;i<=8;i++){
    const x=i*12,z=42;
    if(i===4 || i===5 || i===-6) continue;
    const y=ground(x,z);
    box(x,z,y-3,4,6,24-y,stone);
    for(const h of [11,22]){
      if([3,-7,8].includes(i)) break;
      arch(x+6,z,h-11,0,12,11,marble);
      box(x+6,z,h-.52,12.3,6,1.36,marble);
      box(x+6,z+2.65,h,12.3,.62,1,stone);
      for(const k of sides) grid(1,14,(u,v)=>[x+6+5.3*cos(PI*v),
        h-.51-(1-u)*5*(1-sin(PI*v)),z+k*2.48,stone,.56+.29*u]);
    }
  }
  floors.push((x,z)=>abs(z-42)<3&&abs(x)<95&&!(x>36&&x<72)&&!(x>-84&&x<-60)?22.84:-Infinity);
  // Fallen buttresses mark the breaches, with ivy climbing the ribs.
  for(const gap of [-72,54]){
    for(let j=0;j<12;j++){
      const a=j*2.4,x=gap+13*sin(a),z=41+11*cos(a),y=land(x,z);
      box(x,z,y-.3,4+5*rand(),3.6,1+3*rand(),j%2?stone:marble,a);
      lathe(x+1,z,y,3.1,2.4,[[0,1],[1.6,.92],[2.3,.7]],moss,9);
    }
  }
  for(let i=0;i<74;i++){
    const x=rand()*176-88;
    if((x>36&&x<72)||(x>-84&&x<-60)) continue;
    stem(9,.26,moss,t=>[x+sin(t*6+i),22.8-(2+8*abs(sin(x)))*t,45.18+.29*sin(8*t),1.45-t]);
  }
  // Rows of smithies follow the apron of the forge. The broken fronts
  // at the eastern breach give way to low, overgrown courtyard walls.
  for(let j=0;j<6;j++) for(let i=-6;i<=6;i++){
    const x=i*16+1.5*sin(j),z=19-j*17+3*cos(.8*i);
    if(abs(i)<1 || hypot(x/108,z/83)>1 || courts.some(([u,v,r])=>hypot(u-x,v-z)<r+7)) continue;
    const y=land(x,z),h=6+rand()*8,r=4+rand()*2,d=5+rand()*2;
    box(x,z,y-4,r*2,d*2,h+4,pick([stone,marble,0xc8bc9a]));
    box(x,z,y+h-.88,r*2+.71,d*2+.72,.84,brass);
    const color=pick([0x625545,bronze,0x326160,0x946544]);
    for(const k of sides){
      grid(5,3,(u,v)=>[x+k*(r+.7)*u,y+h+(1-u)**1.4*r,z+(v-.5)*(2*d+2),color,.87+.22*rand()]);
      grid(6,1,(u,v)=>[x+(u-.5)*2*r,y+h+v*r*(1-abs(u*2-1))**1.4,z+k*d,stone]);
      box(x+k*r*.57,z,y+h*.32,1.26,d*2+.12,2.8,lamp);
      box(x+k*r,z,y-.62,.53,d*2+.2,h+.7,marble);
      box(x,z+k*d*.54,y+.82,2*r+.12,1.1,2.7,cedar);
    }
    box(x,z+d,y-.32,2.4,.24,4.1,cedar);
    box(x+1,z-2,y+h,1.6,1.6,r+1,stone);
    if(i%2) tree(x+7,z+6,11+14*rand(),pick(green),land(x+7,z+6));
  }
  for(let j=0;j<15;j++){
    const x=(j-7)*13,z=58+12*cos(j),h=land(x,z);
    if(abs(x)<7) continue;
    for(let i=0;i<9;i++){
      const dx=x+rand()*7-3,dz=z+rand()*6-3;
      box(dx,dz,land(dx,dz)-1,2+rand()*4,1.6+rand(),1.5+rand()*2,stone,.5*rand());
    }
    box(x,z,h-2,8,2.4,6+6*rand(),stone);
    box(x-4,z+4,h-3,2.4,11,5+3*rand(),stone);
    tree(x-2,z,15+7*rand(),pick(green),h-.25);
  }
  for(let i=0;i<145;i++){
    const a=rand()*tau,r=76+rand()*46,x=sin(a)*r,z=cos(a)*r*.86;
    tree(x,z,5+rand()*12,pick(green),land(x,z)-.45);
  }
}
