// The quays use local metres. Each river runs along local X. Only the
// distance between opposite banks changes on the compressed continent.
const { sin, cos, PI, floor, max, min, abs } = Math;
const ivory=0xe3daca, blue=0x37596b, slate=0x495360, stone=0xbcb0a1, dark=0x565a60;
const gold=0xd9aa50, oak=0x664333, teal=0x327470, glass=0xffc373;
const bearings = {
  'dol-amroth':-96.7, pelargir:.9, harlond:101.3, edhellond:29.2,
  'cair-andros':-28.4, ethring:-108.4, linhir:38.2, calembel:-89,
};

export { bearings as gondorBearings };

export function gondor({moving,box, lathe, point, quad, tree, ground, registerFloor, units}, id) {
  const a=bearings[id]*PI/180, c=cos(a), s=sin(a);
  const world=(x,z)=>[x*c+z*s,z*c-x*s];
  const level=(x,z)=>ground(...world(x,z));
  const block=(x,z,y,w,d,h,col,b=0)=>box(...world(x,z),y,w,d,h,col,a+b);
  const turn=(x,z,y,r,rows,col,n=12)=>lathe(...world(x,z),y,r,r,rows,col,n);
  const p=(x,z,y,col,t=1,natural=false)=>point(x*c+z*s,y,z*c-x*s,col,t,natural);
  const oakTree=(x,z,h,y=level(x,z))=>tree(...world(x,z),h,sin(x)>0?0x758643:0x536e41,y);
  const floors=[];
  let hillside;
  registerFloor?.((u,v)=>{
    const x=u*c-v*s, z=u*s+v*c;
    let y=-Infinity;
    for(const r of floors) if(abs(x-r.x)<=r.w/2&&abs(z-r.z)<=r.d/2) y=max(y,r.y);
    return Number.isFinite(y)?y:hillside?.(x,z)??ground(u,v);
  });
  let seed=floor(10231+a*1000);
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const choose=items=>items[floor(random()*items.length)];
  function deck(x,z,y,w,d,base=-6,col=stone) {
    floors.push({x,z,y,w,d});
    block(x,z,base,w,d,y-base-.36,col);
    block(x,z,y-.37,w+.42,d+.42,.37,col===oak?oak:ivory);
  }
  function stairs(x,z,y,to,w=8,sign=1) {
    const n=Math.ceil((to-y)/.21);
    for(let i=1;i<=n;i++){
      const v=z+sign*(n-i+.5)*.38, h=y+(to-y)*i/n;
      block(x,v,y-.11,w,.39,h-y+.11,ivory);
      floors.push({x,z:v,y:h,w,d:.39});
    }
  }
  function frame(x,z,b) {
    const C=cos(b),S=sin(b);
    const at=(u,v)=>[x+u*C+v*S,z+v*C-u*S];
    return {
      panel:(u,v,y,w,d,h,col)=>block(...at(u,v),y,w,d,h,col,b),
      dot:(u,v,y,col,t)=>p(...at(u,v),y,col,t),
    };
  }

  // Long slate halls, pale lintels and leaded windows beneath pitched hips.
  function house(x,z,y,w,d,h,b=0,tile=slate) {
    const {panel,dot}=frame(x,z,b);
    const col=choose([ivory,stone,0xd8c5ab,0xd0cfc6,0xc4b6a0]);
    panel(0,0,y-.7,w,d,h+.7,col);
    panel(0,0,y-.17,w+.3,d+.3,.95,dark);
    panel(0,0,y+h-.65,w+.57,d+.57,.48,ivory);
    panel(0,0,y+h-.18,w+1,d+1,.26,dark);
    const rise=min(w,d)*(.34+random()*.17), hip=random()*.35;
    function ring(t,k){
      const r=(w+1.4)*.5*(1-.99*t), q=(d+1.4)*(.5-t*hip);
      return [[-r,q],[r,q],[r,-q],[-r,-q]].map(([u,v])=>dot(u,v,y+h+rise*t,tile,k));
    }
    for(let j=0;j<4;j++){
      const l=ring(j/4,.75),r=ring((j+1)/4,1.18);
      for(let i=0;i<4;i++) quad(l[i],l[(i+1)%4],r[(i+1)%4],r[i]);
    }
    panel(0,0,y+h+rise-.11,.39,(d+1.4)*(1-2*hip)+.33,.3,tile);
    panel(w*.23,-d*.19,y+h,.9,.96,rise+.36,stone);
    panel(w*.23,-d*.19,y+h+rise+.32,1.16,1.21,.27,ivory);
    for(const sign of [-1,1]){
      panel(0,sign*d/2,y,1.7,.13,2.78,oak);
      for(let j=0;j<h-3;j+=3.4) {
        if(j&&sign===1) panel(0,0,y+j,w+.22,d+.22,.19,stone);
        for(const k of [-1,0,1]) {
          const v=sign*(d/2+.05),u=k*w*.29;
          const light=random()>.66?glass:0x303844;
          if(k||j) {
            panel(u,v,y+j+1.1,1.06,.13,1.68,light);
            panel(u,v,y+j+1,1.46,.49,.14,ivory);
            panel(u,v,y+j+1.1,.11,.19,1.72,ivory);
          }
          const xx=sign*(w/2+.04),zz=k*d*.32;
          quad(dot(xx,zz-.61,y+j+1.12,light),dot(xx,zz+.61,y+j+1.12,light),
            dot(xx,zz+.61,y+j+2.85,light),dot(xx,zz-.61,y+j+2.85,light));
        }
      }
    }
  }

  function tower(x,z,y,r,h,cap=blue) {
    const n=12;
    turn(x,z,y,r,[[-1,1.18,.6],[1.5,1.18],[2,1],[h*.7,.87],[h*.72,1.09],
      [h*.75,1.09],[h*.76,.94],[h,.94]],ivory,n);
    for(let i=0;i<n;i++) {
      const b=i*2*PI/n, u=sin(b)*r, v=cos(b)*r;
      block(x+u*.95,z+v*.95,y,r*.16,r*.26,h*.74,stone,b);
      block(x+u*.92,z+v*.92,y+h*.78,r*.25,.17,h*.16,i%3?dark:glass,b);
      block(x+u,z+v,y+h*.74,r*.33,.58,.5,gold,b);
    }
    turn(x,z,y+h,r,[[0,1.17],[.55,1.17],[.87,1.02]],stone);
    if(cap===null) {
      for(let i=0;i<16;i++){
        const b=i*PI/8;
        block(x+sin(b)*r,z+cos(b)*r,y+h+.79,r*.24,.88,1.35,ivory,b);
      }
      return;
    }
    turn(x,z,y+h+.84,r,[[0,1.16],[r*.17,.98],[r*.53,.86],[r*1.37,.25],[r*1.5,.13]],cap,12);
    turn(x,z,y+h+.8+r*1.45,.48,[[0,1],[1.04,1.3],[3.25,0]],gold);
  }

  // Continuous barrel vaults, contrasting archivolts and flared capitals.
  function arcade(x,z,y,count,step,h,depth,b=0) {
    const {panel,dot}=frame(x,z,b);
    const r=step*.415, spring=y+h-r-1;
    for(let i=0;i<=count;i++) {
      const u=(i-count/2)*step;
      panel(u,0,y-.45,step*.174,depth,h+.45,stone);
      panel(u,0,y,step*.26,depth+.56,.86,dark);
      panel(u,0,spring-.54,step*.23,depth+.61,.55,ivory);
      if(i===count) break;
      let prev;
      for(let j=0;j<=12;j++){
        const t=PI*j/12, v=u+step/2, dx=cos(t), dy=sin(t);
        const row=[-1,1].map(k=>{
          const d=k*depth/2;
          return [dot(v+dx*r,d,spring+r*dy,stone,.4),
            dot(v+dx*(r+.61),d,spring+(r+.61)*dy,ivory),
            dot(v+dx*(r+.61),d,y+h,stone)];
        });
        if(prev){
          quad(prev[0][0],prev[1][0],row[1][0],row[0][0]);
          for(let k=0;k<2;k++)for(let f=0;f<2;f++)
            quad(prev[k][f],prev[k][f+1],row[k][f+1],row[k][f]);
        }
        prev=row;
      }
    }
    panel(0,0,y+h-.26,count*step+step*.22,depth+.48,.73,ivory);
  }
  function crossing(x,half,y) {
    const n=max(1,Math.round(2*half/12)),w=2*half/n;
    arcade(x,0,-3,n,w,y+2.81,8.1,PI/2);
    floors.push({x,z:0,w:8,d:2*half,y:y+.28});
    for(const k of [-1,1]){
      block(x+k*3.8,0,y+.22,.63,2*half,1.15,ivory);
      for(let i=0;i<=n;i++) {
        const z=i*w-half;
        turn(x+4*k,z,-4,1.34,[[0,1],[y+3,.96],[y+4,.61],[y+6,.6]],stone,8);
        turn(x+4*k,z,y+2,.92,[[0,1],[1.36,0]],teal,8);
      }
    }
  }

  // A clinker-built hull with swept ends, curved square sails and gilded strakes.
  function ship(x,z,b,size,col) {
    const [u,v] = world(x,z);
    moving('boat',u,0,v,() => rig(x,z,b,size,col));
  }
  function rig(x,z,b,size,col) {
    const {dot,panel}=frame(x,z,b);
    let last;
    for(let i=-12;i<=12;i++){
      const t=i/12,w=(1-t**4)*size*4.25+.12,rise=size*(2.4+t**6*3.2);
      const row=[-1,1].map(k=>[dot(k*w*.44,t*size*18,-1.4,oak,.4),
        dot(k*w,t*size*20,rise-.25,oak),dot(k*w,t*size*20,rise,gold)]);
      if(last){
        for(let k=0;k<2;k++)for(let j=0;j<2;j++)quad(last[k][j],last[k][j+1],row[k][j+1],row[k][j]);
        quad(last[0][1],last[1][1],row[1][1],row[0][1]);
      }
      last=row;
    }
    for(const k of [-1,1]){
      const v=size*k*7,h=size*(k===1?18:25);
      panel(0,v,1,.37,.37,h,oak);
      panel(0,v,h-1,size*13,.27,.25,oak);
      // Pennant, forestay and shrouds silhouetted against the sails.
      quad(dot(0,v,h+.74,gold),dot(4*size,v+.54,h+.49,blue),
        dot(4*size,v+.54,h-.29,blue),dot(0,v,h-.87,gold));
      for(const q of [-1,1]) {
        const end=q*size*3.94;
        quad(dot(0,v,h-.9,oak),dot(.09,v,h-.9,oak),dot(end+.1,v-1.9,2.39*size,oak),dot(end,v-1.9,2.39*size,oak));
      }
      quad(dot(0,v,h-.58,dark),dot(.11,v,h-.58,dark),dot(.11,v*2.8,5.31*size,dark),dot(0,v*2.8,5.31*size,dark));
      let prev;
      for(let j=0;j<=12;j++) {
        const t=j/12;
        const row=[-1,1].map(q=>dot(q*size*(6.4-t),v+size*3.3*sin(t*PI),h-1-t*h*.65,j===12?gold:col,.68+t*.48));
        if(prev)quad(prev[0],prev[1],row[1],row[0]);
        prev=row;
      }
    }
  }
  // Dry-dock. A keel on trestles with open ribs cut down towards the stern.
  function slipway(x,z) {
    block(x,z,4.6,7,37,.53,oak);
    block(x,z,5,.44,36,.85,dark);
    for(let j=-8;j<=8;j++) {
      const r=4.7-j*j*.054;
      block(x,z+j*2,5.07,r*2.1,.43,.53,woodColour(j));
      for(const k of [-1,1]) {
        const xx=x+k*r, v=z+2*j;
        block(xx,v,5.23,.51,.38,2.5+.04*j*j,woodColour(j));
        block(x+k*(r-.52),v,5.3,.82,.38,1,oak);
      }
    }
    function woodColour(i){return i%2?0x876248:oak;}
  }
  function wharf(x,z,length,size=1) {
    deck(x,z+length/2,2.45,7,length,1.41,oak);
    for(let i=0;i<=length;i+=5)for(const k of [-1,1])
      turn(x+3.1*k,z+i,-3,.36,[[0,1],[6.22,1],[6.33,1.34]],oak,6);
    for(let i=0;i<14;i++)block(x+random()*2,z+random()*length*.56,2.44,1,1,1+random(),oak,random()*.45);
    if(size)ship(x-11,z+length*.63,sin(x)*.12,size,choose([ivory,0xdac8aa,0xb9cac6]));
    for(let j=0;j<8;j++) {
      const v=z+1+length*j/11;
      block(x+2,v,2.43,1.7,.52,.12,oak);
    }
    if(z===12) stairs(x,z+2.5,2.45,5,5);

  }
  function row(left,right,z,y,width,depth,palette,height=8) {
    let x=left;
    while(x+width<=right) {
      const w=width*(.82+random()*.28),v=z+random()*3-1.5;
      if(random()<.1) oakTree(x+w*.5,v,14,y);
      else house(x+w*.5,v,y,w,depth*(.86+random()*.17),height*(.7+random()*.63),
        (random()-.5)*.21,choose(palette));
      x+=w+2+random()*2;
    }
  }
  // Weathered, tilted limestone beds. Each seam follows the same plan
  // with a different setback, so the ledges continue around the rock face.
  function crag(x,z,y,w,d,h) {
    const sides=8, start=random(), strike=(random()-.5)*.46;
    const colour=choose([0x74756e,0x88867a,0x88816f,0x656963,0xa19b89]);
    const corners=Array.from({length:sides},(_,i)=>{
      const angle=start+i*2*PI/sides;
      return [sin(angle)*(.78+.38*random()),cos(angle)*(.74+.44*random()),random()*.08];
    });
    let prev;
    for(const [t,r,b] of [[-.25,1.42,.32],[.26,1.09,.64],[.29,.95,.53],[.72,.86,.91],[.79,.78,.72],[1,.56,1.19]]){
      const next=corners.map(([u,v,j])=>p(x+w*(r*u+t*strike),z+d*(r*v-t*.18),y+h*(t+j+u*.09+v*.06),colour,b,true));
      if(prev) for(let i=0;i<sides;i++){
        const k=(i+1)%sides;
        quad(prev[i],prev[k],next[k],next[i]);
      }
      prev=next;
    }
    for(let i=1;i<sides-2;i+=2)quad(prev[0],prev[i],prev[i+1],prev[i+2]);
  }

  // The apron joins the surveyed terrain below the outer tree line.
  // Use the same diagonal as the rendered triangles to place roots and feet.
  function headland(width,steep) {
    const cols=120,rows=66,delta=5.5;
    const groundY=new Float32Array((cols+1)*(rows+1));
    const fade=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    const bump=(u,v)=>Math.exp(-u*u-v*v);
    let prev;
    for(let j=0;j<=rows;j++) {
      const next=[];
      for(let i=0;i<=cols;i++){
        const x=(i-cols/2)*delta,z=(j-rows)*delta, y=level(x,z);
        const v=z+16*sin(.042*x)+6*cos(.13*x+.06*z);
        const edge=fade(min(i,cols-i,j,rows-j)/6);
        const front=fade(max(abs(x)-width,-z-136)/42);
        const ridge=steep
          ? 84*bump((x+134)/121,(v+248)/92)+66*bump((x-195)/78,(v+167)/151)
          : 60*bump((x-114)/153,(v+248)/76)+36*bump((x+171)/104,(v+216)/131);
        const stone=sin(x*.25+z*.07)+cos(x*.14-z*.29)+.4*sin(x*2-z*.8);
        const roll=9*sin(x*.023+v*.038)+5*cos(.06*x+.033*z)+stone*2.2;
        const lift=edge*front*max(0,ridge+roll+6);
        const h=y+lift-.43;
        groundY[j*(cols+1)+i]=h;
        const col=stone>1.48&&lift>30?0x848273:lift>62?0x645f46:stone>.6?0x757642:0x616631;
        next.push(p(x,z,h,col,.88+.18*sin(x*.4+v*.25)));
        if(j&&i)quad(prev[i-1],next[i-1],next[i],prev[i]);
      }
      prev=next;
    }
    hillside=(x,z)=>{
      const i=x/delta+cols/2,j=z/delta+rows;
      if(i<0||j<0||i>=cols||j>=rows)return;
      const t=i-floor(i),q=j-floor(j),k=floor(j)*(cols+1)+floor(i);
      const h=groundY[k]*(1-max(t,q))+groundY[k+cols+2]*min(t,q)
        +(t>q?groundY[k+1]*(t-q):groundY[k+cols+1]*(q-t));
      return max(level(x,z),h);
    };
    for(let i=0;i<600;i++){
      const x=random()*620-310,z=-random()*324-4;
      if(abs(x)<width+5 && z>-154)continue;
      const y=hillside(x,z), stand=sin(x*.061)+sin(.04*z+x*.015);
      if(stand<-.94)continue;
      if(stand>1.1 && y>34)crag(x,z,y-6,9+random()*10,8+random()*7,10+random()*15);
      else oakTree(x,z,12+random()*20,y-1);
    }
  }

  function district(x,z,y,w,d,b) {
    const {panel}=frame(x,z,b);
    panel(0,0,y-7,w+1.5,d+1.5,7,stone);
    house(x,z,y,w,d,9+random()*8,b,choose([blue,slate,teal,0x9f6243]));
  }
  const navy=[blue,slate,teal,0x596878], earth=[0x894936,0x9c5e40,slate,0x554534];
  const small=units!==1;
  if(id==='dol-amroth') {
    // Swan promontory. Three rising courts above the tide, two sweeping
    // wings of stone and a gold-crowned lantern at the end of the mole.
    headland(135,true);
    deck(0,-64,24,269,179);
    deck(-16,-61,40,175,125,23);
    deck(-25,-76,56,104,75,39);
    stairs(0,1.5,24,40,12);
    stairs(-23,-38,40,56,11);
    for(const side of [-1,1]){
      const x=side*118;
      tower(x,19,24,8,28,blue);
      // Dipping, broken shelves of rock project into the roadstead.
      for(let j=0;j<86;j++){
        const t=random(),u=x+side*(random()*49-24-t*14),v=15+t*(side>0?107:72);
        const h=3+random()*27*(1-t),w=5+random()*13;
        crag(u,v,-2,w,w*1.27,h);
        if(t<.38&&j%5===0)oakTree(u,v,10+random()*12,h*.74);
      }
      for(let j=0;j<12;j++){
        const u=side*(145+random()*27),v=-13*j;
        crag(u,v,min(8,level(u,v)-5),22,18,20+random()*12);
      }
      for(let j=0;j<6;j++){
        const u=x+sin(j*1.5)*4, v=-12-j*22;
        house(u,v,24,12+random()*3,15,10+random()*15,.23*sin(j),choose(navy));
        oakTree(x+side*8,v+9,16+random()*7,24);
      }
      for(let j=0;j<5;j++) {
        const u=side*(178+random()*15),v=-32-j*22;
        district(u,v,hillside(u,v)+1,12,16,sin(j)*.63);
      }
      tower(-16+side*79,-12,40,7,34,blue);
      tower(-25+side*45,-48,56,6,26,teal);
      for(let j=0;j<5;j++)oakTree(-16+side*66,-19-22*j,16,40);
    }
    // The palace sits on a scarp of limestone buttresses. Break up the
    // foot of the wall where the stair and quays meet the sea.
    for(let i=-17;i<=17;i++) {
      const x=i*7.3;
      if(abs(x-42)<11||abs(x+50)<11||abs(x)<9)continue;
      const r=4+random()*4,h=9+random()*13;
      turn(x,25,-3,r,[[0,1.7,.43],[h*.5,1.12,.69],[h,.55],[h+1.6,.32]],
        choose([stone,0x929495,0x928c81]),7);
    }
    arcade(-54,3,24,8,10,13,4.2);
    arcade(36,3,24,6,9,13,4.2);
    arcade(-56,-36,40,4,9,13,4);
    arcade(4,-36,40,4,9,13,4);
    for(let i=0;i<48;i++){
      const x=(i%2?1:-1)*(138+random()*23),z=-14-random()*147;
      oakTree(x,z,17+random()*17,hillside(x,z));
    }
    for(let j=0;j<8;j++){
      const z=-j*15;
      house(89+sin(j)*4,z,24,12+random()*4,11,12+random()*14,.15*cos(j),choose(navy));
      oakTree(79,z,10+random()*7,24);
    }
    for(const side of [-1,1]){
      for(let i=0;i<4;i++){
        const x=side*(14+i*15), z=12+3*sin(i);
        if(abs(x-42)>10)house(x,z,24,11,12,7+random()*6,.12*side,choose(navy));
        oakTree(x+6,21,10+random()*5,24);
      }
    }
    for(let i=0;i<90;i++){
      const x=choose([-1,1])*(161+random()*143),z=random()*42-12;
      crag(x,z,-1.5,3+random()*10,7+random()*14,3+random()*14);
    }
    for(const z of [-23,-131]) {
      row(-76,-27,z,z===-23?40:24,13,17,navy,13);
      row(-13,50,z,z===-23?40:24,12,19,navy,13);
    }
    house(-23,-77,56,36,51,22,0,blue);
    arcade(-23,-49,56,6,6,9,6);
    tower(-26,-87,77,10,29,gold);
    for(const k of [-1,1]) tower(-24+29*k,-91,56,7,47,blue);
    deck(-50,58,7,17,66);
    tower(-50,82,7,7,29,gold);
    deck(42,42,7,12,34);
    stairs(42,25,7,24,7);
    wharf(42,59,39,.95);
    stairs(42,59,2.45,7,6);
    ship(-5,128,1.02,1.22,ivory);
  } else if(id==='pelargir'||id==='harlond') {
    const royal=id==='pelargir', w=royal?390:275;
    headland(w/2,false);
    deck(0,-7,5,w,39);
    deck(-6,-52,11,w-19,51);
    deck(7,-105,20,w-54,55);
    stairs(6,-26,5,11);
    stairs(-12,-77,11,20);
    for(const k of [-1,1]){
      const edge=w/2-12;
      tower(k*edge,-4,5,7,royal?23:17,royal?teal:null);
      row(k<0?(royal?-111:-edge+15):24,k<0?-13:edge-13,-8,5,13,19,royal?navy:earth,9);
      row(k<0?-edge+5:9,k<0?-27:edge-11,-56,11,14,22,earth,12);
      row(k<0?-edge+22:39,k<0?-37:edge-17,-103,20,12,22,navy,13);
      for(let j=0;j<6;j++)oakTree(k*(25+17*j),-34,12+random()*7,11);
    }
    for(let i=0;i<(royal?7:5);i++){
      const x=(i-(royal?3:2))*48+8*sin(i*4);
      wharf(x,12,32+random()*38,i%3===1?0:.62+random()*.58);
      if(royal&&i%2===0) {
        const u=x+12;
        block(u,9,5,1.25,1.25,13,oak);
        block(u,14,17,1,17,.81,oak);
        block(u,21,9,.17,.17,8,dark);
        block(u,21,7,2,2,2,oak);
        turn(u,9,5,2.21,[[0,1],[1,1],[2,.57]],stone);
      }
      for(const k of [-1,1]){
        deck(x+k*9,14,3.61,10,6);
        for(let j=0;j<7;j++)turn(x+k*9+random()*6-3,12+random()*4,3.61,.63,
          [[0,.88],[.63,1],[1.24,.85]],oak,8);
      }
    }
    for(let i=0;i<72;i++){
      const x=(i%2?1:-1)*(w/2+5+random()*33),z=-15-random()*128;
      oakTree(x,z,10+random()*16,hillside(x,z));
    }
    for(const k of [-1,1]){
      for(let j=0;j<9;j++){
        const u=(w/2+24+random()*18)*k,v=-13-j*19;
        district(u,v,hillside(u,v)+1,14,13,.4*sin(j));
      }
      for(let i=0;i<48;i++){
        const x=k*(w/2-3+random()*88),z=random()*30-9;
        crag(x,z,-1.5,3+random()*9,4+random()*10,3+random()*7);
      }
    }
    for(let j=0;j<18;j++){
      const x=j*18-159,z=-144-10*random();
      if(j%6===3)tower(x,z,hillside(x,z),6+random()*3,21+random()*10,teal);
      else district(x,z,hillside(x,z)+1,13,14,.35*sin(j));
    }
    if(royal) {
      // Broken rhythm of high trade houses between the old watercourse
      // and the staggered storehouses along the quay.
      for(const [u,h] of [[-133,24],[-84,19],[53,27],[145,19]]) {
        tower(u,-78,20,5,h,u<0?blue:teal);
      }
      for(let i=0;i<16;i++){
        const u=i*20-150;
        if(abs(u)>24)oakTree(u,-71,11+random()*11,11);
      }
      arcade(0,-122,20,22,12,15,6);
      arcade(0,-122,35.43,44,6,9,5);
      house(-2,-95,20,44,26,21,0,teal);
      arcade(-2,-79,20,7,6,10,5);
      tower(-2,-96,39,11,12,gold);
      for(const x of [-40,36]) tower(x,-89,20,7,36,teal);
      slipway(-124,-5);
      ship(74,124,1.37,1.4,ivory);
      ship(-97,111,1,.91,teal);
    } else {
      tower(-2,-94,20,11,29,null);
      arcade(-59,-32,11,8,8,8,5);
      arcade(57,-32,11,8,8,8,5);
      for(const x of [-87,0,81]) {
        block(x,9,5,1.1,1.1,16,oak);
        block(x,14,20,1,16,.86,oak);
        block(x,21,10,.12,.12,10,dark);
        block(x,21,8,2,2,2,oak);
      }
    }
  } else if(id==='cair-andros') {
    // The stone keel narrows to a prow facing the head of the river.
    for(let j=-10;j<=10;j++){
      const w=18+48*(1-(j/11)**2), x=j*16;
      deck(x,0,6,16,2*w);
      for(const k of [-1,1]){
        block(x,w*k,5,16,3,7,stone);
        for(let i=-3;i<=3;i++)block(x+i*2.22,w*k,12,1.35,3,1.44,ivory);
        if(j%3===0)tower(x,k*(w-4),6,5.6,14,null);
        else if(abs(j)<9)house(x,k*(w-16),6,11,17,8+random()*4,.04,slate);
      }
    }
    deck(-18,0,13,116,52);
    stairs(0,26,6,13);
    house(-25,0,13,29,43,19,PI/2,blue);
    for(const k of [-1,1]){
      tower(-66,18*k,13,6,27,null);
      tower(31,k*18,13,6,23,null);
      tower(k*149,0,6,10,24,blue);
    }
    tower(-39,0,33,8,20,null);
  } else if(id==='edhellond') {
    // Open galleries under a grove, broken colonnades trailing into the tide.
    const bank=small?13:68;
    deck(0,-bank-22,8,221,53);
    deck(-21,-bank-67,16,162,41);
    stairs(-35,-bank-46,8,16);
    for(const k of [-1,1]){
      arcade(k*58,-bank-12,8,8,10,11,6);
      tower(k*95,-bank-32,8,5,24,teal);
      for(let j=0;j<6;j++)oakTree(k*(21+j*14),-bank-35,17+random()*14,8);
      for(let j=0;j<19;j++)oakTree(k*(60+random()*96),-bank-88-random()*42,14+random()*17);
      wharf(k*55,-bank+4,small?16:46,small?0:.77);
      stairs(k*55,-bank+4,2.45,8,5);
      for(let j=0;j<6;j++) {
        const x=k*(124+j*8),z=-bank-5-random()*10;
        turn(x,z,level(x,z)-1,1.8,[[0,1.25],[2,1.25],[2.6,.92],[4+random()*12,.81]],stone);
        oakTree(x,z-6,13+random()*8);
      }
    }
    house(-9,-bank-67,16,26,43,13,PI/2,teal);
    for(const k of [-1,1])tower(-10+k*29,-bank-63,16,5,26,teal);
    tower(-9,-bank-67,28,6,14,gold);
    ship(2,2,1.53,.91,ivory);
  } else {
    const high=id==='ethring', delta=id==='linhir';
    const bank=high?(small?16:69):(small?9:36);
    const h=high?8:6;
    const tile=high?navy:earth;
    for(const k of [-1,1]){
      const y=small?(high?16:11):h+3;
      deck(0,k*(bank+16),h,249,32);
      deck(8,k*(bank+54),y,238,44);
      deck(-12,k*(bank+95),small&&high?36:y+6,192,39);
      for(const j of [-1,1]){
        const x=j*82;
        row(j<0?(delta?-80:-116):26,j<0?-24:114,k*(bank+16),h,11,15,tile,8);
        row(j<0?-99:25,j<0?-25:118,k*(bank+55),y,12,18,tile,10);
        row(j<0?-97:28,j<0?-30:77,k*(bank+95),small&&high?36:y+6,11,17,tile,10);
        oakTree(x,k*(bank+39),14,y);
      }
      stairs(0,k*(bank+32),h,y,7,-k);
      stairs(0,k*(bank+76),y,small&&high?36:y+6,7,-k);
      for(let i=0;i<21;i++){
        const x=(i%2?1:-1)*(126+random()*24);
        oakTree(x,k*(bank+6+random()*114),10+random()*11);
      }
      if(high){
        for(const j of [-1,1])tower(j*14,k*(bank+11),h,6,24,blue);
        tower(6,k*(bank+89),small?36:y+6,10,31,null);
      }else if(delta){
        galleryMarket(k,bank,y);
      }else{
        tower(-12,k*(bank+15),h,6,19,teal);
        house(0,k*(bank+92),y+6,24,42,14,PI/2,choose(earth));
        tower(12,k*(bank+92),y+17,5,16,blue);
        for(let j=0;j<18;j++)oakTree(-100+random()*195,k*(bank+125+random()*22),12+random()*10);
      }
    }
    crossing(0,bank,h);
    if(delta) {
      crossing(-91,bank,h);
      ship(44,0,PI/2,.76,ivory);
    }
  }

  function galleryMarket(k,bank,y) {
    for(const sign of [-1,1])arcade(sign*38,k*(bank+35),y,7,8,9,5);
    tower(k*78,k*(bank+36),y,7,26,teal);
    for(let i=-4;i<=4;i++){
      if(!i)continue;
      const x=8*i;
      block(x,k*(bank+68),y,6,3,1,oak);
      for(const sign of [-1,1])block(x+sign*2.5,k*(bank+68),y,.15,.15,3.1,oak);
      block(x,k*(bank+68),y+3,6.2,4,.2,i%2?ivory:teal);
    }
  }
}
