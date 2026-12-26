// The buildings follow each village's own lanes, with the front garden at
// positive Z. Coordinates below are metres from the pin. The letter selects
// a smial, large hall, inn, timber house, barn or thatched cottage.
const plans = {
  'michel-delving': ['market',18, [[-40,-12,'s'],[-20,-29,'s'],[4,-23,'h'],[33,-31,'s'],[51,-8,'t'],[-51,17,'c'],[35,16,'i']]],
  tuckborough: ['ridge',25, [[-51,-12,'s'],[-31,-33,'s'],[-10,-41,'h'],[17,-34,'h'],[44,-26,'s'],[35,1,'s'],[-26,3,'s']]],
  bucklebury: ['ridge',19, [[-50,-29,'s'],[-27,-31,'s'],[-5,-33,'h'],[18,-29,'h'],[41,-25,'s'],[-37,1,'c'],[34,9,'t']]],
  overhill: ['wood',18, [[-41,-27,'s'],[-15,-22,'s'],[14,-33,'s'],[40,-16,'c'],[-30,6,'s']]],
  hardbottle: ['stone',21, [[-44,-8,'c'],[-31,-38,'s'],[-8,-29,'h'],[23,-38,'s'],[41,-11,'s'],[24,14,'c']]],
  staddle: ['ridge',14, [[-47,-22,'s'],[-22,-14,'s'],[0,-26,'s'],[24,-20,'s'],[41,5,'c'],[-38,19,'t']]],
  archet: ['wood',6, [[-32,-13,'t'],[-14,-28,'c'],[6,-23,'i'],[33,-6,'t'],[-42,10,'b'],[24,20,'c']]],
  combe: ['brook',8, [[-48,-23,'c'],[-27,-16,'t'],[-11,-29,'t'],[10,-18,'i'],[32,-32,'b'],[42,-9,'t'],[-35,6,'c']]],
  woodhall: ['wood',11, [[-38,-10,'s'],[-16,-32,'s'],[11,-24,'i'],[35,-14,'c'],[46,11,'c'],[-21,7,'s']]],
  stock: ['brook',4, [[-44,-21,'b'],[-27,-28,'c'],[-3,-13,'i'],[19,-16,'c'],[39,-28,'t'],[-36,7,'c'],[48,4,'c']]],
  waymeet: ['cross',7, [[-49,-28,'s'],[-28,-21,'i'],[14,-17,'t'],[36,-25,'c'],[53,-10,'s'],[-42,18,'b'],[26,21,'c']]],
  frogmorton: ['pond',4, [[-43,-21,'c'],[-25,-36,'s'],[-7,-18,'i'],[17,-24,'s'],[37,-12,'c'],[-39,2,'c']]],
  budgeford: ['brook',9, [[-42,-6,'c'],[-28,-26,'s'],[-5,-30,'h'],[20,-19,'s'],[45,-3,'t'],[38,-31,'b']]],
  bamfurlong: ['farm',3, [[-25,-16,'b'],[-4,-21,'c'],[11,-23,'c'],[29,-2,'b']]],
  crickhollow: ['garden',6, [[-5,-14,'c'],[8,-16,'c'],[-32,-26,'b']]],
  longbottom: ['farm',11, [[-36,-15,'b'],[-12,-24,'s'],[10,-28,'s'],[33,-14,'b'],[49,-29,'c']]],
  greenholm: ['wood',12, [[-45,-25,'b'],[-18,-33,'s'],[7,-18,'s'],[33,-15,'c'],[-41,16,'c']]],
  nobottle: ['ridge',21, [[-36,-18,'s'],[-14,-33,'s'],[13,-39,'s'],[39,-22,'s'],[25,6,'b']]],
  tighfield: ['rope',5, [[-49,-14,'b'],[-29,-13,'c'],[-3,-26,'s'],[25,-17,'c'],[38,-16,'b']]],
  gamwich: ['garden',9, [[-44,-20,'s'],[-18,-24,'s'],[5,-18,'c'],[29,-22,'s'],[41,13,'b']]],
  tookbank: ['ridge',24, [[-53,-12,'s'],[-32,-29,'s'],[-9,-34,'h'],[22,-29,'s'],[48,-15,'s'],[15,14,'c']]],
  pincup: ['wood',17, [[-32,-34,'s'],[-8,-22,'s'],[13,-12,'c'],[32,-29,'s'],[-40,4,'s']]],
  willowbottom: ['pond',5, [[-41,-11,'c'],[-24,-32,'s'],[6,-15,'c'],[25,-17,'b'],[47,-24,'c']]],
  deephallow: ['brook',7, [[-44,-20,'b'],[-22,-15,'c'],[-5,-26,'s'],[19,-19,'c'],[44,-9,'b'],[-28,11,'c']]],
  rushey: ['pond',3, [[-34,-9,'c'],[-15,-32,'b'],[3,-22,'c'],[19,-14,'c'],[41,-11,'b']]],
  standelf: ['stone',9, [[-46,-7,'t'],[-28,-26,'s'],[-2,-18,'c'],[21,-36,'s'],[44,-19,'b'],[29,8,'c']]],
  dwaling: ['farm',8, [[-39,-21,'s'],[-17,-12,'c'],[4,-27,'s'],[19,-9,'b'],[46,-15,'c']]],
  whitfurrows: ['cross',8, [[-42,-22,'c'],[-27,-10,'t'],[13,-20,'i'],[36,-17,'b'],[44,7,'c'],[-34,17,'c']]],
  scary: ['stone',15, [[-36,-17,'b'],[-18,-36,'s'],[7,-23,'t'],[31,-17,'c'],[-43,18,'s']]],
  brockenborings: ['market',17, [[-47,-14,'s'],[-21,-29,'s'],[6,-33,'h'],[27,-19,'s'],[47,-8,'s'],[38,15,'c']]],
  newbury: ['garden',7, [[-53,-26,'b'],[-27,-17,'s'],[-4,-14,'c'],[10,-16,'c'],[34,-34,'s'],[43,-7,'b']]],
  haysend: ['wood',4, [[-34,-11,'c'],[-13,-19,'s'],[9,-30,'s'],[33,-7,'b']]],
  'little-delving': ['ridge',15, [[-44,-20,'s'],[-20,-16,'s'],[3,-34,'s'],[26,-26,'s'],[44,-7,'c']]],
  needlehole: ['pond',5, [[-36,-17,'c'],[-15,-31,'s'],[5,-15,'i'],[30,-25,'s'],[53,-5,'t']]],
};
export const hamletIds = Object.keys(plans);

const {sin,cos,PI,exp,abs,max,min,hypot,sqrt} = Math;
const oak=0x513626, dark=0x39281c, stone=0x95846f, plaster=0xdecaa8;
const leaves=[0x48652a,0x69823a,0x778642,0x466137,0x738f31];
const roofs=[0x754331,0x84513a,0x6f4332,0x593b2e];
const paint=[0x294b37,0x943f2e,0x496b75,0xa67432,0x79403b];
const bell = x => exp(-x*x);
const ease = x => { const t=max(0,min(1,x)); return t*t*(3-2*t); };

function villageSeed(id) {
  let seed=9481;
  for (const ch of id) seed=Math.imul(seed,31)+ch.charCodeAt(0);
  return seed;
}

// Bend the common lane round the houses. Its centreline also guides walkers.
function villageLane(id) {
  const phase=((Math.imul(1664525,villageSeed(id))+1013904223)>>>0)/4294967296*PI*2;
  return x=>{
    let z=3+3*sin(x*.054+phase)+2*cos(x*.113);
    for(const [u,v,k] of plans[id][2]){
      const dx=abs(x-u);
      if(dx>=24) continue;
      const width=k==='i'||k==='h'?12:8;
      const clearance=k==='b'?12:10;
      const bend=v>10?min(z,v-clearance):max(z,v+clearance);
      z+=(bend-z)*ease((24-dx)/(24-width));
    }
    return z;
  };
}
export const hamletRoutes = Object.fromEntries(hamletIds.map(id=>{
  const lane=villageLane(id);
  const nodes=Array.from({length:31},(_,i)=>[i*4-60,lane(i*4-60)]);
  return [id,[[plans[id][2].length+2,.63,nodes]]];
}));

export function hamlet({vent,point,quad,lathe,box,ground,tree,registerFloor},id) {
  const [kind,rise,sites] = plans[id];
  let seed=villageSeed(id);
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(rand()*a.length)];
  const wet=kind==='brook' || kind==='pond', wooded=kind==='wood';
  const greatHall=id==='tuckborough'||id==='bucklebury';
  const phase=rand()*6.28;
  function meadow(x,z) {
    const edge=ease((132-max(abs(x),abs(z)))/31);
    const ridge=bell((z+53+9*sin(phase+x*.061))/38);
    return ground(x,z)-1.6+edge*(3.7+rise*ridge*(.85+.15*cos(x*.07))+
      .52*sin(.083*x+phase)*cos(.096*z)+2*bell((z-2)/28)*sin(x*.028)**2);
  }
  const levels=sites.map(([x,z])=>meadow(x,z));
  // Terrace each cottage into the hillside. Sample the same two triangles
  // for paths, beds and fences to keep the village walkable at either scale.
  const grid=new Float32Array(67*67);
  for(let j=0;j<67;j++) for(let i=0;i<67;i++){
    const x=i*4-132,z=j*4-132;
    let y=meadow(x,z);
    for(let n=0;n<sites.length;n++){
      const [u,v,k]=sites[n], w=k==='h'||k==='i'?11:8;
      if(abs(u-x)>w+6||abs(v-z)>16) continue;
      y+=(levels[n]-y)*ease((w+6-abs(x-u))/6)*ease((16-abs(z-v))/8);
    }
    grid[j*67+i]=y;
    const a=point(x,y,z,kind==='stone'?0x797d4e:0x69833b,.83+.2*rand()+.16*sin(x*.11+cos(z*.07)));
    if(i&&j) quad(a-68,a-1,a,a-67);
  }
  function floor(x,z) {
    if(max(abs(x),abs(z))>=132) return ground(x,z);
    const u=x/4+33,v=z/4+33,i=Math.floor(u),j=Math.floor(v);
    const k=j*67+i,a=u-i,b=v-j;
    return grid[k]*(1-max(a,b))+grid[k+68]*min(a,b)+grid[k+(a>b?1:67)]*abs(a-b);
  }
  registerFloor?.(floor);
  function plant(x,z,h,depth=.2) {
    tree(x,z,h,pick(leaves),floor(x,z)-depth);
  }
  function hedge(x,z,u,v,h=3) {
    const n=Math.ceil(hypot(x-u,z-v)/1.65);
    for(let j=0;j<n;j++){
      const t=j/n;
      plant(x+(u-x)*t+rand(),z+(v-z)*t+rand(),h*(.94+.54*rand()),h*.43);
    }
  }
  function strip(from,to,course,width,color,along=false,lift=.13) {
    let last;
    const n=Math.ceil(abs(to-from)/1.1);
    for(let j=0;j<=n;j++){
      const a=from+(to-from)*j/n, b=course(a);
      const row=[-1,-.72,-.48,0,.48,.72,1].map((t,i)=>{
        const c=b+t*width(a)*.5;
        const x=along?c:a,z=along?a:c;
        return point(x,floor(x,z)+lift,z,color[i],.91+rand()*.14);
      });
      if(last) for(let k=0;k<6;k++) quad(last[k],last[k+1],row[k+1],row[k]);
      last=row;
    }
  }
  const road=[0x88934c,0xb89a68,0xcba875,0x998450,0xcba875,0xb89a68,0x88934c];
  const lane=villageLane(id);
  strip(-126,126,lane,x=>4.7+.41*cos(x*.18),road);
  if(kind==='cross'||kind==='market') strip(-116,119,z=>-6+4*sin(z*.072),()=>4,road,true);
  const bank=x=>40+4*sin(.093*x+phase)+5*sin(x*.051);
  if(wet){
    strip(-121,121,bank,x=>(11+(kind==='pond'?27:5)*bell(x/34))*ease((122-abs(x))/22),
      [0x948451,0x739086,0x4c797d,0x386973,0x47787d,0x739086,0x948451],false,.24);
    const u=17,v=bank(u),l=kind==='pond'?24:13;
    const y=floor(u,v)+2;
    for(let j=-l;j<=l;j++){
      const h=y-1.86*(j/l)**2;
      box(u,v+j,h-.32,4.3,.986,.36,pick(roofs));
      for(const k of [-1,1]) {
        if(j%3===0) box(u+k*1.93,v+j,h-4,.27,.27,5.2,oak);
        box(u+k*1.93,v+j,h+.89,.21,1.02,.18,oak);
      }
    }
    strip(lane(u),v-l,z=>u+sin((z-v+l)*.11),()=>3.6,road,true);
    strip(v+l,112,z=>u+4*sin((z-v-l)*.067),()=>4,road,true);
  }

  // Brick rings, inset door boards, bullseye windows and hand-forged iron straps.
  function round(x,y,z,r,color,door=false){
    const p=(a,s,d,c)=>point(x+r*cos(a)*s,y+r*sin(a)*s,z+d,c);
    for(let i=0;i<24;i++){
      const a=i*PI/12,b=(i+1)*PI/12;
      const c=door?pick(roofs):oak;
      quad(p(a,1,.27,c),p(b,1,.27,c),p(b,1.28,.27,c),p(a,1.28,.27,c));
      quad(p(a,1,.27,dark),p(b,1,.27,dark),p(b,1,0,dark),p(a,1,0,dark));
      quad(p(a,1.28,.27,c),p(b,1.28,.27,c),p(b,1.28,-.06,c),p(a,1.28,-.06,c));
    }
    for(let j=0;j<12;j++){
      const a=j*PI/12,b=(j+1)*PI/12;
      const c=door&&j%2?0x324539:color;
      quad(p(a,1,.06,c),p(b,1,.06,c),p(-b,1,.06,c),p(-a,1,.06,c));
    }
    if(door){
      for(const k of [-1,1]) box(x-.51*r,z+.09,y+k*.42*r,.59*r,.09,.082,dark);
      lathe(x,z+.18,y-.1,.125,.125,[[0,.62],[.1,1],[.22,0]],0xe5b344,12);
    } else {
      box(x,z+.12,y-r,.076,.14,r*2,oak);
      box(x,z+.12,y-.04,2*r,.14,.08,oak);
      box(x,z+.11,y-1.28*r,2.79*r,.59,.14,stone);
    }
  }
  function chimney(x,z,y) {
    vent(x-.34,y+1.51,z);
    box(x,z,y-4,1.31,1.21,4,0x9b5941);
    for(let j=0;j<3;j++) box(x,z,y-.12+j*.22,1.55,1.36,.17,pick(roofs));
    for(const k of [-1,1]) lathe(x+k*.34,z,y+.39,.27,.27,[[0,1],[.86,.81],[.93,1],[1.12,1]],0x733c2a,12);
  }
  function smial(x,z,y,hall) {
    const w=hall?10:7.5, front=z+3.7, crest=hall?4.6:3.48;
    let prev;
    for(let j=0;j<=15;j++){
      const t=j/15,v=front+.63-18*t;
      const row=[];
      for(let k=-16;k<=16;k++){
        const q=k/12,u=x+w*q;
        const g=floor(u,v)-.33;
        const h=y+crest-q*q*1.69+1.73*sin(PI*t)+.14*sin(k*.65);
        const mix=ease((1.33-abs(q))/.6)*ease((1-t)/.57);
        row.push(point(u,g+max(0,h-g)*mix,v,0x6c8b39,.87+.12*rand()));
      }
      if(prev) for(let k=0;k<32;k++)quad(prev[k],prev[k+1],row[k+1],row[k]);
      prev=row;
    }
    for(let k=-11;k<11;k++){
      const a=x+w*k/12,b=x+w*(k+1)/12;
      const top=n=>y+crest-1.69*(n/12)**2+.14*sin(n*.65);
      quad(point(a,y-.62,front,plaster,.43),point(b,y-.62,front,plaster,.43),
        point(b,top(k+1),front,plaster),point(a,top(k),front,plaster));
      box((a+b)/2,front+.47,top(k)-.21,b-a+.05,.42,.35,oak);
    }
    round(x,y+1.13,front,hall?.92:.79,pick(paint),true);
    for(const k of [-1,1]){
      round(x+k*3.48,y+1.48,front,.65,0xffc373);
      if(hall) round(x+k*6.36,y+1.64,front,.68,0xffd690);
    }
    for(let j=0;j<3;j++) box(x,front+.47+j*.59,y-.45,2.6+j*.42,.61,.74-j*.09,stone);
    chimney(x-3,z-2,y+crest+2.8);
    if(hall) chimney(x+5,z-4,y+crest+3);
    plant(x+9,z-10,13+rand()*5);
    return front;
  }
  function house(x,z,y,type) {
    const inn=type==='i',barn=type==='b',tall=type==='t'||inn;
    const w=inn?17:barn?12:9+rand()*2,d=barn?16:12;
    const h=tall?6.8:4.15, pitch=w*(inn?.36:.55);
    const front=z+d/2;
    const tint=tall?roofs:[0x8a6742,0x9f8256,0x997744];
    box(x,z,y-2,w,d,3.2,stone);
    box(x,z,y+.88,w+.3,d+.3,h-.91,barn?oak:plaster);
    const slope=t=>y+h+pitch*(1-t)**1.17;
    for(const side of [-1,1]){
      const v=z+side*(d/2+.16);
      for(let i=-10;i<10;i++){
        const a=x+i*w/20,b=a+w/20;
        quad(point(a,y+h-.07,v,plaster),point(b,y+h-.07,v,plaster),
          point(b,slope(abs(i+1)/10),v,plaster),point(a,slope(abs(i)/10),v,plaster));
      }
      for(let i=-3;i<=3;i++){
        const u=x+i*w/6;
        box(u,v,y+.83,.29,.36,slope(abs(i)/3)-y-.73,oak);
        box(x+side*w/2,z+i*d/6,y+.74,.46,.26,h-.66,oak);
      }
      for(let j=1;j<h+.2;j+=2.9){
        box(x,z,y+j,w+.62,d+.62,.22,oak);
        if(!barn) for(const k of [-1,1]){
          const u=x+k*w*.25;
          box(u,v,y+j+.32,1.56,.36,1.86,dark);
          box(u,v+side*.19,y+j+.44,1.32,.1,1.59,0xffc373);
          box(u,v+side*.26,y+j+.44,.09,.1,1.59,dark);
          box(u,v+side*.26,y+j+1.16,1.32,.1,.1,dark);
          box(x+side*(w/2+.2),z+k*d*.25,y+j+.36,.22,1.56,1.67,0xffd690);
        }
      }
      for(let j=0;j<12;j++) for(let k=0;k<14;k++){
        const c=pick(tint);
        const p=(a,b,lift)=>point(x+side*a*(w/2+1)/12,
          slope(a/12)+lift-.28*sin(PI*b/14),z+(b/14-.5)*(d+2),c);
        const u=p(j+1,k,.16),v1=p(j+1,k+1,.16);
        quad(p(j,k,0),p(j,k+1,0),v1,u);
        quad(u,v1,p(j+1,k+1,-.08),p(j+1,k,-.08));
      }
    }
    box(x,z,slope(0)-.38,.83,d+2.6,.67,oak);
    box(x,front+.36,y-.32,barn?4:2.43,.63,3.73,dark);
    for(let i=-4;i<=4;i++){
      const s=barn?.42:.23;
      box(x+i*s,front+.7,y-.12,s-.015,.22,3.24,barn?0x815136:0x33553a);
    }
    if(!barn) chimney(x-w*.29,z-2,y+h+pitch*.78+1.22);
    if(inn){
      for(const dx of [-5,5]) box(x+dx,front+3.7,y-.67,.37,.37,4.29,oak);
      box(x,front+2,y+3.5,11.5,4.67,.56,0x754331);
      box(x-6,front+3.7,y+2,1.85,.27,1.38,0x1d4437);
      round(x-6,y+2.7,front+3.86,.45,0xf1a54c);
    }
    return front+1;
  }
  for(let i=0;i<sites.length;i++){
    const [x,z,k]=sites[i],y=levels[i];
    const v=k==='s'||k==='h'?smial(x,z,y,k==='h'):house(x,z,y,k);
    const entry=lane(x);
    const start=z>10?z-6:v;
    const end=z>10?entry:max(entry,start+3);
    if(greatHall&&k==='h') {
      // Meet the other wing along the brow, then take one shared descent.
      const mid=id==='tuckborough'?4:6;
      const reach=id==='tuckborough'?-23:-19;
      const spur=t=>x+(mid-x)*ease((t-start)/(reach-start));
      strip(start,reach,spur,()=>2.75,road,true);
      for(let j=1;j<9;j++) {
        const b=start+(reach-start)*j/10;
        const a=spur(b)+(x<mid?-2.5:2.5);
        plant(a,b,3+rand()*1.8,1.35);
      }
      if(x<mid) {
        const walk=t=>mid+9*sin(2*PI*(t-reach)/(lane(mid)-reach));
        strip(reach,lane(mid),walk,()=>3.2,road,true);
        for(let j=0;j<=42;j++) {
          const b=reach+j*(lane(mid)-reach)/42,a=walk(b);
          const width=3.36, h=floor(a,b);
          box(a,b,h-.45,width,.77,.64,stone);
          for(const side of [-1,1]){
            const u=a+side*1.96;
            box(u,b,floor(u,b)-.42,.65,1.12,1.04,pick([stone,0xb3a188,0x746d53]));
          }
        }
      }
    } else {
      const bend=Math.min(abs(end-start)*.23,6.3)*(i%2?-1:1);
      strip(start,end,t=>x+bend*sin(PI*(t-start)/(end-start)),()=>2.44,road,true);
    }
    for(const side of [-1,1]){
      const a=x+side*(k==='h'||k==='i'?11:8);
      hedge(a,v+1,a,v-9,2.46);
      for(let j=0;j<13;j++){
        const u=x+side*(2.26+j*.3),b=v+1+rand(),h=floor(u,b);
        lathe(u,b,h,.46,.43,[[-.15,.83],[.48,1],[.86,0]],pick(leaves),6);
        lathe(u,b,h+.66,.19,.19,[[0,.92],[.18,1],[.34,0]],pick([0xe7b529,0xb34637,0xe3c584]),6);
      }
    }
  }
  // The Great Smials and Brandy Hall share the hill, with a second
  // gallery of windows and a stepped stone terrace along its brow.
  if(greatHall){
    const x=id==='tuckborough'?3:6, z=id==='tuckborough'?-49:-43;
    for(let i=-2;i<=2;i++){
      const a=x+i*7,y=floor(a,z);
      box(a,z-2,y-3,7.12,5.6,6.4,stone);
      box(a,z-2,y+3.4,7.32,6.4,.49,oak);
      lathe(a,z-4,y+3.71,6,7,[[0,1],[1.4,.84],[2.6,0]],pick(leaves),16);
      for(const u of [-1.54,1.54]) round(a+u,y+1.96,z+.85,.79,0xffd690);
      if(i%2===0) chimney(a,z-4,y+7.55);
    }
  }
  if(kind==='rope'){
    for(let i=-11;i<=11;i++){
      const x=i*4;
      for(const z of [19,23]){
        const y=floor(x,z);
        box(x,z,y-.31,.24,.24,2.2,oak);
        box(x,z,y+1.62,.3,2.62,.25,oak);
        if(i===11) continue;
        for(let k=-2;k<=2;k++){
          const a=floor(x,z)+1.9,b=floor(x+4,z)+1.9,v=z+.43*k;
          quad(point(x,a,v,0xbe9d65),point(x+4,b,v,0xbe9d65),
            point(x+4,b+.1,v+.08,0x8b6539),point(x,a+.1,v+.08,0x8b6539));
        }
      }
    }
  }
  // The well has a stone curb, spindle and a rain hood.
  if(['wood','stone','farm','ridge'].includes(kind)){
    const x=7,z=18,y=floor(x,z);
    for(let j=0;j<3;j++)for(let i=0;i<18;i++){
      const a=(i+j*.5)*PI/9;
      box(x+1.68*sin(a),z+1.68*cos(a),y-.15+j*.48,.58,.61,.46,
        pick([0x867b67,0x9b8a71,0xb2a68e]),a);
    }
    for(const k of [-1,1])box(x+k*1.72,z,y,.28,.28,4.04,oak);
    box(x,z,y+2.81,4,.23,.23,dark);
    lathe(x,z,y+3.82,2.58,2.58,[[0,1],[.17,1],[1.78,0]],pick(roofs),12);
  }
  if(kind==='garden'){
    for(const side of [-1,1]){
      hedge(side*31,31,side*4,31,5);
      hedge(side*31,31,side*31,10,5);
      for(let i=0;i<7;i++){
        const x=side*(10+i*2.5);
        strip(11,24,()=>x,()=>2,[0x816337,0x727c29,0xb2a24b,0x90a23c,0xb5a350,0x778c38,0x77612b],true,.49);
      }
    }
  }
  if(kind==='wood'||kind==='stone'){
    // A stack of squared beams awaiting the carpenter.
    for(let j=0;j<5;j++) for(let k=0;k<6-j;k++){
      const x=42+j*.35+k*.72,z=21,y=floor(44,z);
      box(x,z,y-.12+j*.59,.63,7+.4*rand(),.6,pick(roofs));
      box(x,z+3.72,y+j*.59,.56,.075,.41,0xb58a4a);
    }
  }
  if(id==='archet'||id==='haysend'){
    for(const side of [-1,1]){
      hedge(side*61,side*7+lane(side*61),side*69,side*41,6);
      for(const k of [-1,1]){
        const x=side*61,z=lane(x)+k*4.16,y=floor(x,z);
        box(x,z,y-1,1.37,1.34,6.35,oak);
        lathe(x,z,y+5.27,1.33,1.33,[[0,1],[1.88,0]],dark,8);
      }
      box(side*61,lane(side*61),floor(side*61,lane(side*61))+4.21,.91,9,.75,oak);
    }
  }
  // Flowering margins at the base of the terraces and disordered clumps
  // at the edge of each pasture avoid bare cuts into the hillside.
  for (let i=0;i<sites.length;i++) {
    const [x,z,k]=sites[i], span = k==='s' || k==='h' ? 10 : 7;
    for (const side of [-1,1]) {
      const base=x+side*span;
      hedge(base,z+6,base-side*(span-3),z+6.6,2.2);
      if((i+(side>0?1:0))%3!==0) plant(base+side*2,z-5,7+rand()*6);
      for(let j=0;j<13;j++){
        const a=base-side*rand()*(span-3), b=z+7+2*rand();
        const y=floor(a,b);
        lathe(a,b,y,.51,.43,[[-.28,1],[.42,.9],[.91,0]],pick(leaves),6);
        lathe(a,b,y+.69,.25,.23,[[0,1],[.21,.95],[.41,0]],pick([0xe9ad3b,0xe8dca3,0xb04829]),6);
      }
    }
  }
  if(greatHall||kind==='ridge'||kind==='wood'||kind==='stone') {
    const river=x=>51+8*sin(x*.056+phase)+4*cos(x*.093);
    strip(-49,47,river,x=>(11+16*bell((x-12)/17))*sqrt(ease((47-abs(x))/15)),
      [0x868446,0x708b79,0x427777,0x3d6373,0x477677,0x708b79,0x8f8547],false,.23);
    for(let j=0;j<45;j++) {
      const x=-45+j*2, v=river(x)+(j%2?-1:1)*(8+8*bell((x-12)/17));
      plant(x,v,2+rand()*3,1.41);
    }
    plant(-33,river(-33)-8,14);
    plant(39,river(39)+9,12);
    for(let j=0;j<13;j++){
      const x=16+Math.sin(j*.35)*.36,z=river(x)-16+j*.82;
      box(x,z,floor(x,z)+.53,3.4,.79,.29,pick(roofs));
      if(j%4===0)for(const side of [-1.5,1.5]) box(x+side,z,floor(x,z)-1,.25,.25,2.4,oak);
    }
    for(let j=0;j<4;j++) {
      const a=-25+j*6, b=20+1.3*sin(j*2);
      const y=floor(a,b);
      box(a,b,y+.78,4.6,1.13,.23,0xa17a4d);
      for(const side of [-1,1]){
        box(a+side*1.73,b,y-.29,.31,1,1.15,dark);
        box(a,b+side*.97,y+.37,4,.4,.17,oak);
      }
    }
    hedge(-3,29,-30,28,2.6);
    hedge(32,22,54,23,4);
    if(greatHall){
      for(let i=0;i<8;i++){
        const x=-35+i*8.6,z=28+3*sin(i*.77);
        const y=floor(x,z);
        box(x,z,y-.33,.26,.26,6.6,oak);
        for(let side=0;side<3;side++) box(x+1.52,z,y+5.73-side*.59,3.1,.089,.61,
          side===1?0xd49f46:0x723628);
      }
    }
  }
  // Village greens and farm strips. The Marish has raised mushroom beds,
  // the Southfarthing has broad tobacco rows, Bree-land has orchards.
  if(kind==='market'||kind==='cross'){
    for(const x of [-17,0,13]){
      const z=13,y=floor(x,z);
      box(x,z,y+.73,6,2.31,.47,oak);
      for(const k of [-1,1]) box(x+k*2.78,z,y-.68,.19,.21,4,oak);
      for(let i=0;i<9;i++){
        const u=x-3.6+i*.8,col=i%2?plaster:pick(paint);
        for(const side of [-1,1]) quad(point(u,y+3.63,z,col),point(u+.8,y+3.63,z,col),
          point(u+.8,y+2.48,z+side*2.2,col),point(u,y+2.48,z+side*2.2,col));
      }
    }
  } else {
    plant(kind==='garden'?25:-28,16,wooded?24:17);
  }
  for(const side of [-1,1]){
    const x=side*69,z=wet?73:42;
    if(!wooded){
      const colors=id==='longbottom'?[0x58632b,0x798336,0x9c9c48]:[0x9d853b,0xaf984a,0xb7a25a];
      for(let i=0;i<19;i++){
        const a=x-18+i*1.91;
        const col=pick(colors);
        strip(z-11,z+17,t=>a+.24*(t-z)+.4*cos(.21*t),()=>1.85,
          [0x736033,col,col,col,col,col,0x736033],true,.48);
      }
      for(let i=0;i<6;i++){
        const a=x-12+i*4.6,b=z+19+rand()*4;
        lathe(a,b,floor(a,b),1.7,1.69,[[-.39,1],[1.43,.93],[2.32,.62],[3.08,0]],0xb59856,14);
      }
      hedge(x-21,z-12,x+14,z-12);
      hedge(x-21,z-12,x-15,z+16);
    }
    if(id==='bamfurlong'){
      for(let i=0;i<4;i++){
        const u=side*(12+3.3*i);
        box(u,23,floor(u,23)-.32,2.77,13,.81,0x60442f);
        for(let j=0;j<36;j++){
          const a=u+2*rand()-1,b=17+12*rand();
          lathe(a,b,floor(u,23)+.48,.21,.21,[[0,.36],[.15,.45],[.2,1],[.38,0]],0xd7b884,7);
        }
      }
    }
    for(let i=0;i<(wooded?139:74);i++){
      const a=rand()*PI,r=75+rand()*43;
      const u=side*sin(a)*r,v=cos(a)*r;
      if((v>40&&abs(u)<46)||abs(v-lane(u))<8 || (wet&&abs(v-bank(u))<13)) continue;
      if(!wooded && v>14 && abs(u)>40 && abs(v-z)<27) continue;
      plant(u,v,10+16*rand());
    }
    for(let i=0;i<18;i++){
      const u=side*(50+rand()*24),v=-51+rand()*29;
      plant(u,v,7+6*rand());
    }
    for(let i=0;i<28;i++){
      const u=side*(7+rand()*92),v=wet?bank(u)+9+4*rand():-58-9*rand();
      if(wet&&abs(u-17)<5)continue;
      plant(u,v,2+4*rand(),1);
    }
    hedge(side*55,14,side*83,11);
    if(kind==='stone') for(let i=0;i<50;i++){
      const u=side*(40+rand()*33),v=-51+rand()*29,r=.74+rand()*3;
      lathe(u,v,floor(u,v),r,r*.83,[[-1,1],[r*.67,.87],[r,.34]],pick([stone,0x7e7d71,0x646356]),7);
    }
  }
}
