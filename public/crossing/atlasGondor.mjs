// The quays use local metres. Each river runs along local X. Only the
// distance between opposite banks changes on the compressed continent.
const { sin, cos, PI, floor, max, min, abs } = Math;
const ivory=0xe3daca, blue=0x37596b, slate=0x495360, stone=0xbcb0a1, dark=0x565a60;
const gold=0xd9aa50, oak=0x664333, teal=0x327470, glass=0xffc373;
const bearings = {
  'dol-amroth':-96.7, pelargir:.9, harlond:101.3, edhellond:29.2,
  'cair-andros':-28.4, ethring:-108.4, linhir:38.2, calembel:-89,
};

export function gondor({box, lathe, point, quad, tree, ground, registerFloor, units}, id) {
  const a=bearings[id]*PI/180, c=cos(a), s=sin(a);
  const world=(x,z)=>[x*c+z*s,z*c-x*s];
  const level=(x,z)=>ground(...world(x,z));
  const block=(x,z,y,w,d,h,col,b=0)=>box(...world(x,z),y,w,d,h,col,a+b);
  const turn=(x,z,y,r,rows,col,n=12)=>lathe(...world(x,z),y,r,r,rows,col,n);
  const p=(x,z,y,col,t=1)=>point(x*c+z*s,y,z*c-x*s,col,t);
  const oakTree=(x,z,h,y=level(x,z))=>tree(...world(x,z),h,sin(x)>0?0x758643:0x536e41,y);
  const floors=[];
  registerFloor?.((u,v)=>{
    const x=u*c-v*s, z=u*s+v*c;
    let y=-Infinity;
    for(const r of floors) if(abs(x-r.x)<=r.w/2&&abs(z-r.z)<=r.d/2) y=max(y,r.y);
    return Number.isFinite(y)?y:ground(u,v);
  });
  let seed=floor(10231+a*1000);
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const choose=items=>items[floor(random()*items.length)];
  function deck(x,z,y,w,d,base=-6,col=stone) {
    floors.push({x,z,y,w,d});
    block(x,z,base,w,d,y-base-.36,col);
    block(x,z,y-.37,w+.42,d+.42,.37,col===oak?oak:ivory);
  }
  function stairs(x,z,y,to,w=8) {
    const n=Math.ceil((to-y)/.21);
    for(let i=1;i<=n;i++){
      const v=z+(n-i+.5)*.38, h=y+(to-y)*i/n;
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
        if(j) panel(0,0,y+j,w+.22,d+.22,.19,stone);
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
      let prev;
      for(let j=0;j<=12;j++) {
        const t=j/12;
        const row=[-1,1].map(q=>dot(q*size*(6.4-t),v+size*3.3*sin(t*PI),h-1-t*h*.65,col,.68+t*.48));
        if(prev)quad(prev[0],prev[1],row[1],row[0]);
        prev=row;
      }
    }
  }
  function wharf(x,z,length,size=1) {
    deck(x,z+length/2,2.45,7,length,1.41,oak);
    for(let i=0;i<=length;i+=5)for(const k of [-1,1])
      turn(x+3.1*k,z+i,-3,.36,[[0,1],[6.22,1],[6.33,1.34]],oak,6);
    for(let i=0;i<14;i++)block(x+random()*2,z+random()*length*.56,2.44,1,1,1+random(),oak,random()*.45);
    if(size)ship(x-11,z+length*.63,.03,size,choose([ivory,0xdac8aa,0xb9cac6]));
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
  const navy=[blue,slate,teal,0x596878], earth=[0x894936,0x9c5e40,slate,0x554534];
  const small=units!==1;
  if(id==='dol-amroth') {
    // Swan promontory. Three rising courts above the tide, two sweeping
    // wings of stone and a gold-crowned lantern at the end of the mole.
    deck(0,-64,24,269,179);
    deck(-16,-61,40,175,125,23);
    deck(-25,-76,56,104,75,39);
    stairs(0,1.5,24,40,12);
    stairs(-23,-38,40,56,11);
    for(const side of [-1,1]){
      const x=side*118;
      tower(x,19,24,8,28,blue);
      for(let j=0;j<5;j++){
        const u=x-side*j*7,v=33+j*16;
        deck(u,v,14-j*2,17,17);
        tower(u,v,14-j*2,5,13-j,teal);
      }
      for(let j=0;j<6;j++)house(x,-12-j*22,24,12,15,11+random()*8,.03,choose(navy));
      tower(-16+side*79,-12,40,7,34,blue);
      tower(-25+side*45,-48,56,6,26,teal);
      for(let j=0;j<5;j++)oakTree(-16+side*66,-19-22*j,16,40);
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
    wharf(42,25,68,.95);
    ship(-5,128,1.02,1.22,ivory);
  } else if(id==='pelargir'||id==='harlond') {
    const royal=id==='pelargir', w=royal?390:275;
    deck(0,-7,5,w,39);
    deck(-6,-52,11,w-19,51);
    deck(7,-105,20,w-54,55);
    stairs(6,-26,5,11);
    stairs(-12,-77,11,20);
    for(const k of [-1,1]){
      const edge=w/2-12;
      tower(k*edge,-4,5,7,royal?23:17,royal?teal:null);
      row(k<0?-edge+15:24,k<0?-13:edge-13,-8,5,13,19,royal?navy:earth,9);
      row(k<0?-edge+5:9,k<0?-27:edge-11,-56,11,14,22,earth,12);
      row(k<0?-edge+22:39,k<0?-37:edge-17,-103,20,12,22,navy,13);
      for(let j=0;j<6;j++)oakTree(k*(25+17*j),-34,12+random()*7,11);
    }
    for(let i=0;i<(royal?7:5);i++){
      const x=(i-(royal?3:2))*48;
      wharf(x,12,35+random()*27,.77+random()*.36);
      for(const k of [-1,1]){
        deck(x+k*9,14,3.61,10,6);
        for(let j=0;j<7;j++)turn(x+k*9+random()*6-3,12+random()*4,3.61,.63,
          [[0,.88],[.63,1],[1.24,.85]],oak,8);
      }
    }
    if(royal) {
      arcade(0,-122,20,22,12,15,6);
      arcade(0,-122,35.43,44,6,9,5);
      house(-2,-95,20,44,26,21,0,teal);
      arcade(-2,-79,20,7,6,10,5);
      tower(-2,-96,39,11,12,gold);
      for(const x of [-40,36]) tower(x,-89,20,7,36,teal);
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
        row(j<0?-116:26,j<0?-24:114,k*(bank+16),h,11,15,tile,8);
        row(j<0?-99:25,j<0?-25:118,k*(bank+55),y,12,18,tile,10);
        row(j<0?-97:28,j<0?-30:77,k*(bank+95),small&&high?36:y+6,11,17,tile,10);
        oakTree(x,k*(bank+39),14,y);
      }
      if(k<0)stairs(0,-bank-32,h,y);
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
    arcade(3,k*(bank+35),y,15,8,9,5);
    tower(k*78,k*(bank+36),y,7,26,teal);
    for(let i=-4;i<=4;i++){
      const x=8*i;
      block(x,k*(bank+68),y,6,3,1,oak);
      for(const sign of [-1,1])block(x+sign*2.5,k*(bank+68),y,.15,.15,3.1,oak);
      block(x,k*(bank+68),y+3,6.2,4,.2,i%2?ivory:teal);
    }
  }
}
