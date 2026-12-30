// At the eastern edge of the Old Forest the lane climbs through a break
// in a drystone wall. Local dimensions are metres in both projections.
const { sin, cos, hypot, min, max, abs, PI } = Math;
const sides=[-1,1], oak=0x573a28, timber=0x785133, plaster=0xdfc495;
const blue=0x36596b, lamp=0xffc373, iron=0x282723;
const stone=[0x948776,0x817768,0x9c9182,0x736e60,0x898877];
const green=[0x677735,0x798841,0x56672c,0x738a40];
function smooth(a,b,x) {
  const t=min(1,max(0,(x-a)/(b-a)));
  return t*t*(3-2*t);
}

export function withywindle(kit,id) {
  const {point,quad,ground,tree,box,lathe,vent,registerFloor}=kit;
  let seed=1447;
  for(const c of id) seed=Math.imul(seed,31)+c.charCodeAt(0);
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const lane=z=>1.14+1.61*sin((z-6)*.45)*smooth(5,11,z);
  function turf(x,z) {
    const r=hypot(x,z), bank=smooth(8,18,r);
    const rise=1.79+.11*sin(x*.73)*cos(z*.62);
    const hill=2.2+.71*sin(x*.34+z*.21)+.46*cos(z*.38)+.34*sin(z*.07-x*.6)
      +smooth(4,28,-z)*(8+2.5*sin(x*.21));
    return max(ground(x,z)+.13,rise)*(1-bank)+(ground(x,z)+hill)*bank
      -(hill+1)*smooth(41,59,r);
  }
  const floor=2.5;
  registerFloor((x,z)=>{
    if(z>=-6 && z<4.9 && abs(x)<6.54) return max(floor,turf(x,z));
    return hypot(x,z)<58 ? turf(x,z) : -Infinity;
  });

  // Weave the colour of the track into the turf so the two always meet.
  const axis=i=>i*.32+Math.sign(i)*max(0,abs(i)-47)**2*.068;
  let prev;
  for(let j=-74;j<=74;j++) {
    const z=axis(j),row=[];
    for(let i=-74;i<=74;i++) {
      const x=axis(i),y=turf(x,z);
      const rough=.84+rand()*.21+.14*sin(z*1.35-x*.71)*cos(x*.85);
      const edge=abs(x-lane(z))+.18*rand()-.21*sin(z*1.45);
      const path=z>3 && z<38 && edge<1.1;
      const col=path ? edge<.7 ? 0xaf885d : 0x938051 : 0x738340;
      row.push(point(x,y,z,col,rough));
      if(i> -74 && prev) {
        const k=row.length-1;
        quad(prev[k-1],row[k-1],row[k],prev[k]);
      }
    }
    prev=row;
  }

  // Timbers mitred in the plane of the gable.
  function brace(x,y,z,u,v,w,col=oak) {
    const len=hypot(u-x,v-y),dx=(y-v)*w/len,dy=(u-x)*w/len;
    const face=d=>[point(x+dx,y+dy,d,col),point(u+dx,v+dy,d,col),
      point(u-dx,v-dy,d,col,.78),point(x-dx,y-dy,d,col,.78)];
    const a=face(z+w),b=face(z-w);
    quad(...a); quad(...b);
    for(let i=0;i<4;i++) quad(a[i],a[(i+1)%4],b[(i+1)%4],b[i]);
  }

  // Reed bundles spread and darken at the eaves. Cross gables are laid
  // perpendicular to the house ridge and run into its southern pitch.
  function roof(x,z,y,length,half,rise,across=false) {
    const n=Math.ceil(length/.084), bulk=min(.49,half*.16);
    const vertex=(u,v,h,shade,col)=>point(x+(across?v:u),h,z+(across?u:v),col,shade);
    for(const side of sides) {
      let last;
      for(let i=0;i<=n;i++) {
        const t=i/n,u=(t-.5)*length, sag=.075*rise*sin(PI*t);
        const tint=.81+.31*rand()+.09*cos(u*3.5);
        const row=[];
        for(const [q,h,l] of [[0,1,1],[.085,.994,1],[.18,.91,.9],[.63,.295,.95],
          [.89,.048,.91],[1,0,.79],[1,-.84,.66],[.89,-.81,.5],[0,-.9,.37]]) {
          const v=side*q*(half+.075*rand()), a=q>.85 ? .11*rand() : .028*rand();
          const b=h<0 ? (q===0 ? rise : 0)+h*bulk : h*rise;
          row.push(vertex(u,v,y+b-sag*(1-.64*q)+a,l*tint,q<.11?0x898149:0xba9255));
        }
        if(last) for(let j=1;j<row.length;j++) quad(last[j-1],row[j-1],row[j],last[j]);
        if(i===0 || i===n) {
          for(let j=1;j<row.length-1;j++) quad(row[0],row[j],row[j+1],row[0]);
        }
        last=row;
      }
    }
  }

  function windowAt(x,z,y,w,h,shutters=true) {
    box(x,z,y,w+.24,.21,h+.21,oak);
    box(x,z+.115,y+.11,w,.086,h,lamp);
    for(const k of [-1,0,1]) box(x+k*w*.32,z+.17,y+.1,.047,.075,h+.02,oak);
    box(x,z+.17,y+h*.61,w,.075,.053,oak);
    box(x,z+.13,y-.09,w+.43,.44,.125,timber);
    box(x,z+.05,y+h+.18,w+.41,.3,.14,timber);
    if(!shutters) return;
    for(const k of sides) {
      const u=x+k*(w*.5+.31);
      for(let i=-1;i<=1;i++) box(u+i*.134,z+.07,y+.06,.126,.14,h+.05,blue);
      for(const lift of [.17,h-.11]) box(u,z+.17,y+lift,.43,.07,.09,oak);
    }
  }

  function gable(x,z,y,w,rise) {
    const tip=point(x,y+rise,z,plaster);
    quad(point(x-w,y,z,plaster),point(x+w,y,z,plaster),tip,tip);
    box(x,z,y-.12,w*2+.18,.23,.24,oak);
    for(const k of sides) {
      brace(x+k*w,y,z+.046,x,y+rise,.1);
      brace(x+k*w*.85,y,z+.092,x+k*w*.47,y+rise*.36,.073);
    }
  }

  // Main hall, deep western bay and a sunlit attic casement.
  // Tie the sill into a continuous footing. Box heights are relative
  // to the underside, including the part buried in the bank.
  const bottom=-2, sill=floor+.73;
  box(0,-2,bottom,13.2,8.4,sill-bottom,0x807363);
  for(let j=0;j<6;j++) {
    const y=sill-.269*(j+1);
    for(let i=0;i<14;i++) {
      const x=-1.35+i*.573+(j%2)*.28;
      box(x,2.19+.014*cos(i+j),y,.559,.181,.254,stone[(i*7+j*3)%5]);
    }
    for(const k of sides) for(let i=0;i<14;i++) {
      const z=1.79-i*.576+(j%2)*.22;
      box(k*6.59,z,y,.154,.568,.257,stone[(i*3+j*4)%5]);
    }
  }
  box(0,-2,floor+.65,13,8.2,2.52,plaster);
  for(const y of [floor+.73,floor+2.84]) box(0,-2,y,13.33,8.38,.18,oak);
  for(const x of [-6.44,-1.04,2.73,6.44]) box(x,2.14,floor+.44,.23,.25,2.62,oak);
  for(const k of sides) for(let j=0;j<4;j++) {
    const z=1.95-j*2.67;
    box(k*6.48,z,floor+.59,.21,.23,2.56,oak);
    if(j<3) {
      box(k*6.52,z-1.31,floor+1.11,.16,1.36,1.32,oak);
      box(k*6.61,z-1.31,floor+1.22,.07,1.19,1.09,lamp);
      for(let i=-1;i<=1;i++) box(k*6.65,z-1.31+.29*i,floor+1.21,.08,.047,1.12,oak);
    }
  }
  roof(0,-2,5.48,14.6,5.05,3.74);
  for(const k of sides) {
    const x=k*6.47;
    const peak=point(x,8.97,-2,timber);
    quad(point(x,5.35,-6.1,oak),point(x,5.35,2.1,oak),peak,peak);
  }
  box(-3.86,2.28,-1,4.71,4.65,4.31,0x938374);
  box(-3.86,2.28,3.27,4.58,4.56,2.14,plaster);
  gable(-3.86,4.59,5.32,2.34,2.58);
  roof(-3.86,2.55,5.24,5.8,3.02,2.94,true);
  windowAt(-3.86,4.62,3.42,1.86,1.19);
  windowAt(-3.86,4.65,5.66,.78,.79,false);
  windowAt(4.56,2.16,3.43,1.64,1.17);
  for(const x of [-6.12,-1.62]) box(x,4.57,3.26,.17,.24,2.13,oak);
  for(let i=0;i<4;i++) {
    for(let j=0;j<8;j++) box(-5.9+.58*j+.13*(i%2),4.61+.034*rand(),2.12+i*.288,
      .553,.19,.262,pick(stone));
  }

  // Rubble chimney and twin clay pots.
  for(let i=0;i<17;i++) {
    const y=6.16+i*.267;
    box(3.27,-1.82,y,1.37,.98,.265,pick(stone));
    for(let j=-1;j<=1;j++) box(3.28+j*.46,-1.35+.06*rand(),y,.45,.15,.251,pick(stone));
  }
  box(3.27,-1.82,10.63,1.68,1.25,.23,0x6f5b49);
  for(const k of sides) lathe(3.27+k*.39,-1.82,10.83,.25,.25,
    [[0,1.15],[.51,.87],[.52,1],[.64,1],[.64,.77],[.42,.69,.1]],0x995037,12);
  vent(2.88,11.43,-1.82);

  // Painted door, covered stoop, warm hanging lamps.
  const door=1.14;
  box(door,2.29,floor,1.97,.41,2.63,oak);
  for(let j=-4;j<=4;j++) box(door+.173*j,2.52,floor,.168,.11,2.45,blue);
  for(const h of [.47,1.96]) box(door-.41,2.61,floor+h,.76,.09,.083,iron);
  // Leaded wicket with a diamond of lamplight behind the blue boards.
  for(const k of sides) {
    box(door+.78*k,2.61,floor,.085,.11,2.49,0x577884);
    for(const y of [.28,2.19]) box(door+.49*k,2.61,floor+y,.48,.09,.084,0x577884);
    for(const h of [.47,1.96]) box(door-.42+k*.23,2.666,floor+h,.052,.03,.052,0xb29057);
  }
  const cy=floor+1.61, r=.356;
  quad(point(door,cy-r,2.61,lamp),point(door+r,cy,2.61,lamp),
       point(door,cy+r,2.61,lamp),point(door-r,cy,2.61,lamp));
  for(const k of sides) for(const l of sides)
    brace(door+k*r,cy,2.63,door,cy+l*r,.039,timber);
  box(door,2.646,cy-r,.03,.036,r*2,iron);
  box(door,2.646,cy-.015,r*2,.036,.03,iron);
  box(door+.56,2.64,floor+1.13,.16,.19,.16,0xe4b44d);
  box(door,3.61,1.26,3.45,2.86,1.24,0x928377);
  for(let j=0;j<4;j++) box(door,5.24+j*.384,1.45,3.26+.12*j,.4,.91-j*.153,pick(stone));
  for(const k of sides) {
    const x=door+1.47*k;
    box(x,4.52,floor,.22,.22,2.88,oak);
    brace(x,4.51,4.52,x-.63*k,5.19,.094);
    // Warmth fades up the post, away from the lantern bracket.
    let last;
    for(const [y,t] of [[floor,.33],[3.65,.61],[4.2,1.72],[4.54,2.13],[4.93,1.51],[5.38,.42]]) {
      const row=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>
        point(x+i*.116,y,4.52+j*.116,0xb56a35,t));
      if(last) for(let i=0;i<4;i++) quad(last[i],last[(i+1)%4],row[(i+1)%4],row[i]);
      last=row;
    }
    box(x,4.79,4.3,.38,.37,.61,lamp);
    for(const h of [4.25,4.91]) box(x,4.79,h,.47,.46,.086,iron);
    for(const side of sides) box(x+.187*side,4.98,4.29,.045,.048,.63,iron);
    box(x,4.74,5,.08,.09,.36,iron);
  }
  box(door,4.5,5.17,3.4,.28,.23,timber);
  roof(door,3.45,5.24,3.86,2.05,1.7,true);

  // Split hazel spars follow the sagging reed ridge. Their crossings
  // secure the weathered cap well above the foot of the chimney.
  const cap=x=>9.254-.28*cos(PI*x/14.6);
  for(let i=0;i<42;i++) {
    const x=-7.12+i*.345;
    if(abs(x-3.27)<.84) continue;
    for(const k of sides) {
      const z=-2+.48*k;
      brace(x-.187,cap(x-.187),z,x+.187,cap(x+.187),.039,timber);
      box(x,z+.022*k,cap(x)-.095,.064,.057,.171,oak);
    }
    box(x,-2,cap(x)-.012,.061,1.02,.064,timber,.125*sin(i));
  }

  // Seasoned logs and a low oak bench under the kitchen casement.
  const h=1.945;
  for(let i=0;i<5;i++) for(let j=0;j<8-i;j++) {
    const x=5.04+.205*(j+i*.5), y=h+.103+.176*i, z=3.23+.081*sin(i*12+j*31);
    box(x,(z+2.24)*.5,y-.103,.199,z-2.24,.204,oak);
    box(x,z,y-.081,.161,.047,.162,stone[(j+2*i)%5]);
    box(x,z+.028,y-.041,.082,.018,.082,0xa76e43);
  }
  box(5.75,2.77,1.48,1.71,1.15,h-1.48,timber);
  for(const k of sides) {
    box(3.86+k*.71,3.04,1.51,.135,.54,.72,oak);
    box(3.86+k*.71,2.84,2.05,.126,.113,.69,timber);
  }
  box(3.86,3.04,2.19,1.81,.56,.103,timber);
  box(3.86,2.82,2.57,1.79,.135,.194,timber);

  // A low garden wall follows the shoulder of the lane and breaks at
  // the old gateposts. Hand-sized stones are laid in staggered courses.
  for(const k of sides) {
    for(let j=0;j<3;j++) for(let i=0;i<18;i++) {
      const x=lane(11)+k*(1.9+i*.584+(j%2)*.23);
      const z=11-.038*x*x+.06*rand(), y=turf(x,z);
      box(x,z,y-.146+j*.231,.574,.52+.21*rand(),.363,pick(stone),.067*x);
    }
    const x=lane(11)+k*1.58;
    box(x,11-.038*x*x,turf(x,11)-.38,.29,.29,1.62,timber);
  }

  // Gold and oxeye daisies collect near the lane. Broad leaf rosettes
  // and taller flower spikes gather under the windows and by the wall.
  for(let i=0;i<2600;i++) {
    const x=rand()*28-14,z=rand()*18+1;
    const path=abs(x-lane(z));
    if((path<1.01 && z>4) || (abs(x)<6.73 && z<4.99) || (abs(x-door)<1.99 && z<6.42)) continue;
    const y=turf(x,z)-.034;
    const bed=z<7.43 && abs(x)<6.24 || abs(z-10.75+.038*x*x)<1;
    const h=(bed?.49:.16)+rand()*(bed?.45:.29), color=pick(green);
    for(let j=0;j<4;j++) {
      const a=2.4*j+i,w=bed?.084:.043,r=h*(.36+.47*rand());
      const u=sin(a),v=cos(a);
      const leaf=(d,l,b)=>point(x+r*u*d+w*v*b,y+l*h,z+r*v*d-w*u*b,color,.63+l*.56);
      quad(leaf(-.15,-.5,0),leaf(.5,.64,-1),leaf(1,.84,0),leaf(.5,.54,1));
    }
    if(rand()>(bed?.79:.17)) continue;
    const petals=pick([0xf8d248,0xeee3bc,0xcb5062,0xbd7aa8,0x9384c8]);
    const w=bed?.086:.049;
    box(x,z,y,.019,.96*.019,h,color);
    for(let j=0;j<(bed?4:1);j++) {
      const a=PI*.5*j;
      lathe(x+w*.49*cos(a),z+w*.49*sin(a),y+h-w*(.6+j*.68),w,w,
        [[0,.14],[w,.91],[1.38*w,.55]],petals,5);
    }
  }
  // Grade the woodland edge in height and depth so the crowns behind
  // the roofline break against the sky instead of meeting in a strip.
  for(let i=0;i<58;i++) {
    const a=rand()*4.29-2.23, r=18+rand()*32;
    const x=sin(a)*r,z=-cos(a)*r;
    const h=6+rand()**1.52*17+2.3*cos(a*6);
    tree(x,z,h,pick([0x4b6440,0x627039,0x829448,0x4f6540]),turf(x,z));
  }
  for(const [x,z,h] of [[-12.8,.8,15.2],[12,-2,16],[-14,-12,23],[19,8,12]]) {
    tree(x,z,h,0x6b793e,turf(x,z));
  }
}
