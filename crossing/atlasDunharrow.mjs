// The hold faces down Harrowdale. Local v increases downhill toward the
// north-west, with the old stone avenue running straight up the shelf.
const {sin,cos,PI,abs,min,max,hypot,SQRT1_2:q}=Math;
const east=(u,v)=>-(u+v)*q, south=(u,v)=>(u-v)*q;
const ease=t=>{ t=max(0,min(t,1)); return t*t*(3-2*t); };
const tau=PI*2, sides=[-1,1];
const schist=0x797770, oak=0x694329, gilt=0xe2bd67, flame=0xffbd63;

export function dunharrow({ground,point,quad,lathe,box,tree,vent,moving,registerFloor}) {
  let seed=34961;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const pick=a=>a[Math.floor(random()*a.length)];
  const at=(u,h,v,...finish)=>point(east(u,v),h,south(u,v),...finish);
  const bed=(u,v)=>ground(east(u,v),south(u,v));
  const turf=(u,v)=>34+.26*sin(u*.16+v*.13)+.19*cos(v*.28-u*.057)+.001*u*u;
  const bend=v=>36*sin(max(0,v-32)*.119);
  // Carry a continuous road across tilted rock strata. The switchbacks
  // have a gentler grade than the projecting faces either side of them.
  const climb=v=>34-54*ease((v-32)/79);
  // Find the closest part of the hairpin, including its return leg.
  // A single local tangent pinches the surrounding rock into spikes.
  const winding=Array.from({length:221},(_,i)=>bend(32+i*.5));
  function roadDistance(u,v) {
    if(v<32) return abs(u);
    let best=14*14;
    for(let i=max(0,Math.floor(2*(v-46)));i<winding.length && 32+i*.5<=v+14;i++) {
      const du=u-winding[i],dv=v-32-i*.5;
      best=min(best,du*du+dv*dv);
    }
    return Math.sqrt(best);
  }
  const half=78, size=half*2+1, grid=new Float32Array(size*size);
  for(let j=0;j<size;j++) {
    for(let i=0;i<size;i++) {
      const u=(i-half)*2,v=(j-half)*2, base=bed(u,v);
      const dip=v+.28*u+sin(u*.14)*2;
      const joint=sin(.42*u+.11*v)+.49*sin(.79*u-.16*v);
      const facet=sin(dip*.58)+sin(dip*1.43)*.39;
      const ridge=sin(u*.075+v*.024)+.49*cos(.176*u-.09*v);
      const rim=36+2.1*ridge+2.8*sin(.147*u);
      const side=ease((abs(u)-63)/53);
      const heel=-v-25+ridge*2.3+.047*u+1.2*joint;
      const head=ease(heel/65);
      const rock=ease((v-rim)/16);
      const road=roadDistance(u,v);
      const spur=ease((road-2.8)/8)*ease((v-32)/9);
      // Broad buttresses with shallow bedding planes. Spend more of
      // the relief in colour than in displacement on steep rock.
      const vein=sin(.22*u+v*.11+1.53*ridge)+.32*joint;
      const ledge=sin(.41*v+.051*u+ridge*.32);
      const rise=3.4*vein+12*ridge+1.41*facet+2.7*ledge;
      let h=turf(u,v)*(1-side)+side*(base+8+5*ridge);
      h+=head*(86+rise+23*cos(.044*u)+7*sin(v*.082));
      if(v>32) {
        const lip=climb(v)+max(0,turf(u,v)-climb(v))*(1-rock);
        h=climb(v)+spur*(lip-climb(v)+rock*(.91*vein+2.27*ridge+.49*facet));
      }
      const border=ease((156-max(abs(u),abs(v)))/40);
      const height=base-5+border*(max(base+3,h)-base+5);
      const cliff=max(ease(heel/16),side,ease((v-rim+2)/8)*ease((road-2.2)/4.6));
      const scree=cliff+.145*joint>.38 || height>42 || (v< -21 && base>32);
      const seam=sin(height*.58+u*.14+.83*ridge)+.28*sin(height*1.2+u*.14)
        +.88*sin(height*.21+u*.041+.34*vein);
      const col=scree ? (seam>.86 ? 0x98978d : seam<-.63 ? 0x545554 : schist)
        : pick([0x8b864e,0x737644,0x7d7846,0x888252]);
      const light=.9+random()*.13+.071*facet+.085*joint+.09*ridge+(scree?.072*seam:0);
      const n=at(u,height,v,col,light,scree);
      grid[j*size+i]=height;
      if(i&&j) quad(n-size-1,n-1,n,n-size);
    }
  }
  // Interpolate the same diagonal as the terrain mesh, including where
  // the road turns across the cliff. Camps and rock footings use it too.
  function floor(u,v) {
    if(max(abs(u),abs(v))>=156) return bed(u,v);
    const x=half+u*.5,z=half+v*.5,i=Math.floor(x),j=Math.floor(z);
    const a=x-i,b=z-j,k=j*size+i;
    return (1-max(a,b))*grid[k]+min(a,b)*grid[k+size+1]
      +(a>b?(a-b)*grid[k+1]:(b-a)*grid[k+size]);
  }
  registerFloor((x,z)=>{
    const u=(z-x)*q,v=-(x+z)*q;
    return max(abs(u),abs(v))<154 ? floor(u,v)+.075 : -Infinity;
  });
  function path(start,end,count,cross) {
    let prev;
    for(let i=0;i<=count;i++) {
      const t=start+(end-start)*i/count;
      const c=cross ? 4 : bend(t), slope=cross||t<=32 ? 0 : 4.28*cos((t-32)*.119);
      const row=[-1,-.71,-.37,0,.37,.71,1].map(j=>{
        const d=j*(cross?1.57:2.44)*(.97+.11*random())/hypot(1,slope);
        const u=cross ? t : c+d,v=cross ? 4+d : t-d*slope;
        const wheel=abs(j)===.37;
        return at(u,floor(u,v)+(abs(j)===1?-.07:.108),v,
          abs(j)===1?0x938451:wheel?0x95734e:0xb3976c,.83+.2*random(),true);
      });
      if(prev) for(let k=1;k<row.length;k++) quad(prev[k-1],prev[k],row[k],row[k-1]);
      prev=row;
    }
  }
  path(-23,132,710,false);
  path(-65,65,185,true);

  // Folded linen is drawn taut at its seams, loose between the pegs.
  function tent(u,v,r,royal=false) {
    const x=east(u,v),z=south(u,v),y=floor(u,v),h=r*(royal?1.47:1.24);
    const cloth=royal ? 0x315347 : pick([0xc5b594,0xcfb796,0xac8b66,0x8e7359,0x9e956f]);
    const n=royal?60:32;
    const angle=(royal?0:-Math.sign(u)*1.26);
    let low;
    for(const [f,w,tint] of [[-.19,1.06,.54],[.35,.92,.84],[.39,.98,.69],
      [.44,.97,1],[.52,.72,.94],[.73,.34,.93],[1,.031,1]]) {
      const row=[];
      for(let j=0;j<n;j++) {
        const a=tau*j/n+angle;
        const gap=min(j,n-j);
        const seam=j%4===0;
        const radius=r*w*(seam?1:.947);
        const color=f<.43 && gap<2 ? 0x302820 : f===.39||seam&&royal ? gilt : cloth;
        row.push(at(u+radius*sin(a),y+h*f,v+radius*cos(a),color,tint*(seam?1:.89+.15*random())));
      }
      if(low) for(let j=0;j<n;j++) quad(low[j],low[(j+1)%n],row[(j+1)%n],row[j]);
      low=row;
    }
    const top=y+h+(royal?2.7:.56);
    box(x,z,y,.14,.14,top-y,oak);
    lathe(x,z,top,.19,.19,[[0,.65],[.16,1],[.49,0]],gilt);
    if(royal || r>3.1) {
      const s=royal?1.9:.77;
      moving('banner',x,top,z,()=>{
        let prev;
        for(let i=0;i<=12;i++) {
          const t=i/12, shade=.88+.13*sin(t*10), w=z+s*.13*sin(t*8);
          const row=[0,.1,.9,1].map(j=>point(x+t*s*1.77,top-s*(j*(1-.56*t)+t*.23),w,
            j===0||j===1 ? gilt : 0x345b40,shade));
          if(prev) for(let k=1;k<4;k++) quad(prev[k-1],prev[k],row[k],row[k-1]);
          prev=row;
        }
      });
    }
  }
  tent(0,-16,6,true);
  for(const k of sides) {
    for(let j=0;j<4;j++) for(let i=0;i<5;i++) {
      const u=k*(13+10*i+2*random()), v=[-14,-4,11,22][j]+2*random();
      if((i+3*j)%7===3) continue;
      tent(u,v,2.36+1.19*random());
    }
  }

  // Broken standing stones line the ancient way. Smaller outcrops share
  // the same planes of cleavage with more of their volume underground.
  function stone(u,v,h,r) {
    const y=floor(u,v), n=7, skew=(random()-.5)*r*.71;
    const shape=Array.from({length:n},()=>.76+random()*.42);
    let last;
    for(const [f,w] of [[-1,1.3],[.08,1.06],[.72,.86],[.95,.78],[1,.59]]) {
      const row=shape.map((s,i)=>{
        const a=i*tau/n;
        const x=u+r*s*w*sin(a)+skew*f,z=v+r*s*w*cos(a)*.77;
        const base=f<0 ? min(y-h,floor(x,z)-r) : y+h*f;
        return at(x,base+.19*r*sin(a+u),z,
          f===1 ? 0x918e79 : schist,.72+.16*f+.22*random(),true);
      });
      if(last) for(let j=0;j<n;j++) quad(last[j],last[(j+1)%n],row[(j+1)%n],row[j]);
      last=row;
    }
    for(let j=1;j<n-1;j++) quad(last[0],last[j],last[j+1],last[0]);
  }

  for(const k of sides) {
    for(const v of [-8,0,9,17,25,32]) stone(k*(4.3+random()),v,2.8+random()*3.1,1.01+random()*.48);
    for(let i=0;i<52;i++) {
      const u=k*(63+random()*32),v=random()*77-41;
      const y=floor(u,v);
      if(abs(floor(u+2,v)-y)+abs(floor(u,v+2)-y)<1.89) tree(east(u,v),south(u,v),5+random()**2*14,0x586735,y-.41);
    }
    for(let i=0;i<59;i++) {
      const u=k*(8+55*random()),v=random()<.5 ? -21-random()*7 : 30+random()*8;
      if(roadDistance(u,v)<5 || abs(floor(u,v-1)-floor(u,v+1))>1.46) continue;
      const r=.21+random()**3*2.5;
      stone(u,v,r*(.8+random()),r);
    }
    // The small fires cast separate warm pools amid the cold stone.
    for(const [a,v] of [[8,14],[18,-8],[28,16],[47,-11],[39,25]]) {
      const u=k*a, x=east(u,v),z=south(u,v),y=floor(u,v);
      lathe(x,z,y-.18,1.12,1.12,[[0,1],[.41,.83],[.41,.68]],schist,11);
      for(let i=0;i<6;i++) {
        const p=.42*sin(i*1.04),b=.42*cos(i*1.04);
        lathe(x+p,z+b,y+.21,.28,.28,[[0,1],[.34,.67],[.48+random()*.61,0]],flame,5);
      }
      vent(x,y+.65,z);
      box(x+1.7,z,y-.23,.88,.9,.91,oak,.5);
    }
  }
  for(let i=0;i<185;i++) {
    const v=36+random()*66, u=bend(v)+(random()-.5)*26;
    const d=roadDistance(u,v);
    if(d<2.9||d>6) continue;
    const r=.14+.45*random()**3;
    if (abs(floor(u,v+1)-floor(u,v-1))<.65) stone(u,v,.7*r,r);
  }
  for(let i=0;i<2250;i++) {
    const u=140*random()-70,v=57*random()-24;
    if(abs(u)<3 || abs(v-4)<2 || abs(floor(u,v-1)-floor(u,v+1))>1) continue;
    const y=floor(u,v)-.055,c=pick([0x91874d,0xb09b53,0xc1ae67,0x726c38]);
    for(const k of sides) {
      const h=.17+.23*random();
      const t=at(u+.13*k,y+h,v+.09,c,1.35);
      quad(at(u-.064,y,v,c,.82),at(u+.064,y,v+.063*k,c,.93),t,t);
    }
  }
}
