// The Shire in metres. All the garden paths, stonework and orchards sit
// on the same local survey as the turf, even under horizontal compression.
const {sin, cos, PI, abs, max, min, hypot, exp, sqrt} = Math;
const tau = PI*2, oak = 0x543726, bark = 0x3c281f, plaster = 0xe5d4b1, brass = 0xe8b458;
const rubble = [0x917f69,0x87775d,0xa8977d,0x847967,0x6e7055];
const leaf = [0x627b32,0x516832,0x44632d,0x7a883e,0x455c28];
const brick = [0x93503a,0xae6a47,0x874531,0xb27051];
const bell = x => exp(-x*x);
function ease(t) {
  const v = min(1,max(0,t));
  return v*v*(3-2*v);
}

function shireRise(x,z,village) {
  const end = ease((230-max(abs(x),abs(z)))/37);
  if (!end) return 0;
  const north = village === 'hobbiton';
  const crown = north ? 35 : 16;
  const y = z + 7*sin(.031*x) + 5*cos(x*.093+z*.037);
  return end*(2.6 + crown*bell((y+98)/52)*bell((x+7)/72)
    + 25*bell((y+65)/67)*bell((x+124)/54)
    + 31*bell((y+93)/58)*bell((x-124)/78)
    + 11*bell((y+152)/52)*(1+.28*cos(x*.061))
    + ease((-z+50)/60)*(1.3*sin(x*.061+z*.053) + .75*sin(x*.121-z*.062)));
}

export function shire({vent,moving,ground, registerFloor, point, quad, tree, lathe, box}, village) {
  const north = village === 'hobbiton';
  let seed = north ? 1846 : 2711;
  const rand = () => ((seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296);
  const pick = colors => colors[Math.floor(rand()*colors.length)];
  const homes = north
    ? [[-4,-72],[42,-46],[79,-30],[125,-44],[-62,-34],[-103,-12],[-133,-42],[-18,-23]]
    : [[-41,-38],[-86,-28],[-141,-22],[62,-49],[113,-37],[148,-6]];

  // Cut shallow terraces at the entrances. Interpolate the actual triangles
  // under the gardens so a stone or a flower never sits above a chord.
  const size = 232, step = 4, count = size*2/step+1;
  const ys = new Float32Array(count*count);
  const raw = (x,z) => ground(x,z) + shireRise(x,z,village);
  const levels = homes.map(([x,z]) => raw(x,z));
  const stream = x => north
    ? 79+6*sin((x-27)*.052)+12*sin(x*.018)+4*cos(x*.076)
    : 69+11*sin(x*.032)+7*cos(x*.051);
  const radius = x => (north ? 7 + 17*bell((x+5)/28) : 10+31*bell((x-17)/53))
    * sqrt(ease((217-abs(x))/17));
  for (let j=0;j<count;j++) for (let i=0;i<count;i++) {
    const x = i*step-size, z = j*step-size, k = j*count+i;
    const edge = ease((size-max(abs(x),abs(z)))/24);
    let y = raw(x,z) - (1-edge)*1.7;
    for (let n=0;n<homes.length;n++) {
      const [u,v] = homes[n];
      if (abs(u-x)>24 || abs(v-z)>19) continue;
      const terrace = ease((22-abs(x-u))/11)*ease((17-abs(z-v))/12);
      y += (levels[n]-y)*terrace;
    }
    ys[k] = y;
    const shade = .95+.14*sin(x*.048+z*.072)+.08*cos(z*.18-x*.032)+.11*rand();
    const color = z < -14 ? 0x64873e : 0x718e42;
    const a = point(x, y, z, color, shade);
    if (i && j) quad(a-count-1,a-1,a,a-count);
  }
  function turf(x,z) {
    const a = (x+size)/step, b = (z+size)/step;
    const i = Math.floor(a), j = Math.floor(b);
    if (i<0 || i>=count-1 || j<0 || j>=count-1) return ground(x,z);
    const k = j*count+i, u = a-i, v = b-j;
    return ys[k]*(1-max(u,v)) + ys[k+1+count]*min(u,v)
      + ys[k+(u>v ? 1 : count)]*abs(u-v);
  }

  registerFloor?.(turf);
  function beam(x,y,z,u,h,v,r,color) {
    const dx = u-x, dy = h-y, dz = v-z;
    const l = hypot(dx,dy,dz), s = hypot(dx,dz);
    const c = s ? dx/s : 1, f = s ? dz/s : 0;
    function corner(px,py,pz,a,b) {
      return point(px+r*(a*f+b*c*dy/l),py-r*b*s/l,pz+r*(-a*c+b*f*dy/l),color);
    }
    const rings = [[-1,-1],[-1,1],[1,1],[1,-1]];
    const from = rings.map(([a,b])=>corner(x,y,z,a,b));
    const to = rings.map(([a,b])=>corner(u,h,v,a,b));
    for (let i=0;i<4;i++) {
      const j = (i+1)%4;
      quad(from[i],from[j],to[j],to[i]);
    }
    quad(...to);
    quad(...from.reverse());
  }
  // Curved sunken lanes with a strip of grass between the cart tracks.
  function path(nodes,width,crop = false) {
    let last;
    for (let i=0;i<nodes.length-1;i++) {
      const [x,z] = nodes[i], [u,v] = nodes[i+1];
      const [ax,az] = nodes[i-1] ?? nodes[i], [bx,bz] = nodes[i+2] ?? nodes[i+1];
      const steps = Math.ceil(hypot(u-x,v-z)/(crop ? 2 : .78));
      for (let j=i ? 1 : 0;j<=steps;j++) {
        const t = j/steps, blend = t*t*(3-2*t), left = t*(1-t)**2*.5, right = t*t*(t-1)*.5;
        const px = x+(u-x)*blend+(u-ax)*left+(bx-x)*right;
        const pz = z+(v-z)*blend+(v-az)*left+(bz-z)*right;
        const angle = Math.atan2((v-z)*6*t*(1-t)+(v-az)*(1-t)*(1-3*t)/2+(bz-z)*t*(3*t-2)/2,
          (u-x)*6*t*(1-t)+(u-ax)*(1-t)*(1-3*t)/2+(bx-x)*t*(3*t-2)/2);
        const row = [-.65,-.41,-.26,0,.26,.41,.65].map((q,k) => {
          const w = width*q*(1+.07*sin(px*.75)+.05*rand());
          const a = px-w*sin(angle), b = pz+w*cos(angle);
          const color = crop ? (k===0 || k===6 ? 0x847637 : 0xb8a456)
            : k===0 || k===6 ? 0x879350 : k===3 && width>3 ? 0xada065 : 0xc4a471;
          return point(a,turf(a,b)+(crop ? .41+rand()*.13 : .13),b,color,.86+.19*rand());
        });
        if (last) for (let k=0;k<6;k++) quad(last[k],last[k+1],row[k+1],row[k]);
        last = row;
      }
    }
  }
  function fence(x,z,u,v,n) {
    let prev;
    for (let j=0;j<=n;j++) {
      const t = j/n, a=x+(u-x)*t, b=z+(v-z)*t;
      const y=turf(a,b);
      box(a,b,y-.19,.19,.18,1.53+rand()*.25,oak,rand()*.48);
      if (prev) for (const h of [.53,1.12]) beam(a,y+h,b,prev[0],prev[1]+h,prev[2],.067,oak);
      prev=[a,y,b];
    }
  }
  function wall(x,z,u,v,n) {
    const a = Math.atan2(z-v,u-x), width = hypot(x-u,z-v)/n;
    for (let j=0;j<n;j++) {
      for (let k=0;k<3;k++) {
        const t = (j+.32+(k%2)*.45)/n, cx = x+(u-x)*t, cz = z+(v-z)*t;
        box(cx,cz,turf(cx,cz)+k*.34-.18,width*(.96+.1*rand()),.76+.23*rand(),
          .47+rand()*.12,pick(rubble),a+.065*rand());
      }
    }
  }

  // A turned, deep-set arch with separate fired-clay voussoirs.
  function opening(x,y,z,r,paint,door) {
    const sides = door ? 32 : 20;
    const circle = (a,scale,depth,col) => point(x+r*cos(a)*scale,y+r*sin(a)*scale,z+depth,col);
    for (let j=0;j<sides;j++) {
      const a=tau*j/sides, b=tau*(j+1)/sides;
      const c = door ? pick(brick) : oak;
      quad(circle(a,1,.1,c),circle(a,1.24,.1,c),circle(b,1.24,.1,c),circle(b,1,.1,c));
      quad(circle(a,1,.1,bark),circle(b,1,.1,bark),circle(b,1,-.13,bark),circle(a,1,-.13,bark));
      quad(circle(a,1.24,.1,c),circle(a,1.24,-.19,c),circle(b,1.24,-.19,c),circle(b,1.24,.1,c));
    }
    for (let j=-6;j<6;j++) {
      const h = n => r*sqrt(max(0,1-(n/6)**2));
      const u = x+r*j/6, v = x+r*(j+1)/6;
      const shade = door ? .68+.3*rand() : 1;
      const p = (a,b) => point(a,b,z-.083,paint,shade);
      quad(p(u,y-h(j)),p(v,y-h(j+1)),p(v,y+h(j+1)),p(u,y+h(j)));
    }
    if (door) {
      for (const k of [-1,1]) box(x-.57*r,z-.046,y+k*r*.45,.6*r,.094,.084,bark);
      lathe(x,z+.044,y-.13,.145,.145,[[0,.4],[.084,1],[.173,1],[.27,0]],brass,12);
    } else {
      box(x,z,y-.98*r,.066,.133,r*1.96,oak);
      box(x,z,y-.025,r*1.98,.136,.07,oak);
      box(x,z,y-r*1.18,2.62*r,.48,.16,stone);
    }
  }
  function chimney(x,z,y,h) {
    vent(x-.43,y+h+1.36,z);
    box(x,z,y,1.49,1.19,h,0x7c4432);
    for (let k=0;k<8;k++) {
      const u=x+sin(k)*.08;
      box(u,z,y+h-1.44+.18*k,1.68,1.35,.162,pick(brick));
    }
    box(x,z,y+h,1.83,1.5,.28,0x534038);
    for (const dx of [-.43,.43]) lathe(x+dx,z,y+h,.31,.31,[[0,1],[.84,.77],[.92,1],[1.08,1]],pick(brick),12);
  }
  const stone = 0xa69a83;
  function smial(x,z,i) {
    const y = levels[i], hero = north && !i, w = hero ? 9.7 : 6.4+rand()*2.9;
    const roof = q => (hero ? 4.3 : 3.36+.32*cos(i*3))-1.2*q*q+.2*sin(q*5+i);
    // Turf slopes into the hillside at the back, wraps the gable on both sides.
    let last;
    for (let j=0;j<=12;j++) {
      const t=j/12, v=z+1.15-t*19;
      const row=[];
      for (let k=-14;k<=14;k++) {
        const q=k/10, u=x+w*q;
        const cover = ease((1.39-abs(q))/.55)*ease((1-t)/.71);
        const h = turf(u,v)-.25;
        const top = max(h,y+roof(q)+1.89*sin(t*PI));
        row.push(point(u,h+(top-h)*cover,v,0x6c8b39,.89+.14*rand()));
      }
      if (last) for (let k=0;k<28;k++) quad(last[k],last[k+1],row[k+1],row[k]);
      last=row;
    }
    for (let j=-10;j<10;j++) {
      const u=x+j*w/10, v=u+w/10, a=y+roof(j/10), b=y+roof((j+1)/10);
      quad(point(u,y-.65,z-.22,plaster,.47),point(v,y-.65,z-.22,plaster,.47),
        point(v,b,z-.22,plaster),point(u,a,z-.22,plaster));
      beam(u,a-.11,z+.94,v,b-.11,z+.94,.21,oak);
    }
    for (const k of [-1,1]) {
      opening(x+k*(3.55+.4*cos(i)),y+1.62,z,.69+.07*sin(i),i%3 ? 0xffc373 : 0xffd690,false);
      if (hero) opening(x+k*6.59,y+1.74,z,.68,0xffd690,false);
      box(x+k*2,z,y-.21,.26,.49,3.97,oak);
      box(x+k*4.5,z+.55,y-.27,5.3,1.12,.83,pick(rubble));
      for (let j=0;j<17;j++) {
        const a=x+k*(2+j*.31), b=z+.57+rand()*.61, h=y+.56+rand()*.43;
        lathe(a,b,y+.42,.42,.4,[[0,.66],[h-y-.29,1],[h-y,0]],pick(leaf),6);
        lathe(a,b,h,.186,.186,[[0,.62],[.13,1],[.32,0]],pick([0xe3ac38,0xba4952,0xffe6b7,0x92589a]),6);
      }
    }
    const radius = hero ? .93 : .78;
    opening(x,y+.32+radius,z,radius,[0x205c38,0x8a2e2a,0x426481,0xb7802a,0x742c31][i%5],true);
    chimney(x+(i%2 ? 3.8 : -3.8),z-4,y+2,5.42+.91*cos(i*2));
    if (hero) chimney(x+6.2,z-6,y+2,6.1);
    for (let j=0;j<3;j++) box(x,z+.42+j*.9,y-.5,3.11+j*.53,.93,.83-.09*j,stone);
    for (const k of [-1,1]) wall(x+k*2.25,z+4,x+k*10.2,z+2,7);
    const u = x+(hero ? 3 : 6*cos(i*2)), v = z-(hero ? 8 : 7+rand()*6);
    if (hero || i%3 !== 2) tree(u,v,hero ? 28 : 9+rand()*10,pick(leaf),max(y+3.6,turf(u,v))-.75);
  }
  homes.forEach((p,i)=>smial(...p,i));

  // Lay overlapping courses of shingles or bundles of thatch over a
  // bowed, slightly flared roof. Each eave carries the ends of the rafters.
  function cottage(x,z,w,d,h,thatch = false) {
    const y = turf(x,z), rise = w*(thatch ? .4 : .58);
    const roof = thatch ? [0x89693d,0xa28356,0x8f744b] : [0x723e2e,0x683d2d,0x8a503b,0x704638];
    box(x,z,y-2,w,d,h+2,stone);
    box(x,z,y+1,w+.3,d+.3,h-1,plaster);
    const slope = t => y+h+rise*(1-t)**1.18;
    for (const side of [-1,1]) {
      const front = z+side*(d/2+.18);
      for (let k=-10;k<10;k++) {
        const a=x+k*w/20,b=a+w/20;
        quad(point(a,y+h,front,plaster),point(b,y+h,front,plaster),
          point(b,slope(abs(k+1)/10),front,plaster),point(a,slope(abs(k)/10),front,plaster));
      }
      for (let i=-3;i<=3;i++) {
        const u = x+i*w/6;
        box(u,front,y+.8,.28,.36,slope(abs(i)/3)-y-.49,oak);
        if (i===3) break;
        for (let j=1;j<h-1;j+=3.1) {
          const v = side*(i%2 ? 1 : -1);
          beam(u,y+j+(v>0 ? 0 : 2.7),front,u+w/6,y+j+(v>0 ? 2.7 : 0),front,.114,oak);
        }
      }
      for (let i=1;i<=h+.1;i+=3.1) box(x,front,y+i,w+.56,.39,.33,oak);
      for (const a of [-.31,.31]) {
        const u = x+a*w;
        box(u,front+side*.21,y+1.45,2,.44,2.03,bark);
        box(u,front+side*.43,y+1.61,1.64,.11,1.69,0xffc373);
        box(u,front+side*.5,y+1.7,.1,.12,1.68,oak);
        box(u,front+side*.5,y+2.51,1.68,.12,.11,oak);
      }
      const u = x+side*(w/2+.2);
      for (let k = 0; k <= 6; k++) box(u,z+(k/6-.5)*d,y+.55,.41,.26,h-.38,oak);
      for (let j=1;j<=h;j+=3.1) box(u,z,y+j,.37,d+.65,.36,oak);
      const rows = thatch ? 11 : 17;
      for (let j=0;j<rows;j++) {
        const t=j/rows, b=(j+1)/rows;
        const n = Math.ceil(d+2);
        const p = (f,k,extra,color) => {
          const v = z+(k/n-.5)*(d+2.6);
          const sag = .31*cos((v-z)*PI/(d+2.6));
          return point(x+side*f*(w/2+1.2),slope(f)-sag+extra,v,color);
        };
        for (let k=0;k<n;k++) {
          const color = pick(roof), lip = .15+rand()*.085;
          const a = p(b,k,lip,color), c = p(b,k+1,lip,color);
          quad(p(t,k,0,color),a,c,p(t,k+1,0,color));
          quad(a,p(b,k,-.11,bark),p(b,k+1,-.11,bark),c);
        }
      }
      beam(x+side*(w/2+1.2),y+h-.15,z-d/2-1.28,
        x+side*(w/2+1.2),y+h-.15,z+d/2+1.28,.31,oak);
    }
    box(x,z,y+h+rise-.43,.96,d+3,.58,thatch ? 0x7c6941 : oak);
    box(x,z+d/2+.41,y-.22,2.5,.47,3.54,oak);
    for (let i=-3;i<=3;i++) box(x+i*.32,z+d/2+.66,y,.295,.27,3,thatch ? 0x29503d : 0x896138);
    chimney(x-w*.28,z-d*.23,y+h-1,rise*.75+2.45);
  }

  // The mill stands against the north bank. Its wheel has two rim hoops,
  // alternating radial spokes, and a paddle spanning each pair of shoes.
  function mill(x,z) {
    const y = turf(x,z);
    cottage(x,z,14,18,7.35);
    cottage(x-11,z-3,8,11,4.37);
    const cy = y+2.65, cz = z+11.35;
    box(x,z+10,cy-.33,.65,7,.66,bark);
    for (let i=0;i<3;i++) {
      const h=y+2.3+i*2.05;
      beam(x+7.6,h,z+9.4,x+7.6,h,z-9.5,.22,bark);
      if (!i) for (const k of [-1,1]) {
        const u=x+k*5.5;
        beam(u,y+3,z+10.6,u,y+6.3,z+9.1,.18,oak);
      }
    }
    moving('wheel',x,cy,cz,() => {
      for (let i=0;i<32;i++) {
        const a=tau*i/32,b=tau*(i+1)/32;
        const u=x+3.74*cos(a), h=cy+3.74*sin(a);
        beam(u,h,cz-1.43,u,h,cz+1.43,.19,0x815337);
        for (const k of [-1,1]) {
          const v = cz+1.11*k;
          beam(u,h,v,x+3.74*cos(b),cy+3.74*sin(b),v,.18,oak);
          if (i%3===0) beam(x,cy,v,u,h,v,.15,oak);
        }
      }
    });
    // Timber cross-braces and a projecting sack hoist over the loft.
    beam(x-.5,y+9.6,z+9,x-.5,y+9.6,z+14,.21,bark);
    beam(x-.5,y+7.4,z+9,x-.5,y+9.6,z+12,.15,oak);
    beam(x-.5,y+9.5,z+13.4,x-.5,y+6.8,z+13.4,.033,oak);
    box(x-.5,z+9.32,y+6.7,2.8,.24,2.8,bark);
    for (let i=0;i<9;i++) box(x-1.68+i*.29,z+9.49,y+6.82,.27,.25,2.53,0x755138);
    for (let i=0;i<11;i++) {
      const u=x+6+i*.8;
      box(u,cz-2,turf(u,cz-2)+.21,.76,5,.32,0x936a47);
      if (i%3===0) for (const offset of [-2.2,2.2]) box(u,cz-2+offset,y-3,.38,.41,4.14,oak);
    }
  }

  // Linked bank strips and a shallow pool. Derive both banks from a
  // single cross-section, widening only where the valley opens out.
  let previous;
  for (let i=-108;i<=108;i++) {
    const x = 2*i, z = stream(x), w = radius(x);
    const row = [-1.21,-1,-.86,-.64,-.33,0,.33,.64,.86,1,1.21].map((t,k) => {
      const v = z+t*w;
      const tint = [0x879040,0x9c9169,0x769687,0x537e80,0x477478,0x416972];
      return point(x,turf(x,v)+.24,v,tint[min(k,10-k)],.93+.09*rand());
    });
    if (previous) for (let k=0;k<10;k++) quad(previous[k],previous[k+1],row[k+1],row[k]);
    previous = row;
    if (abs(x-47)<7 || abs(x+43)<14 || abs(x)>211) continue;
    const a = i%2 ? 1 : -1;
    const v = z+a*(w+rand()*2);
    for (let j=0;j<8;j++) {
      const b=x+rand()*1.6, c=v+rand()*1.5, y=turf(b,c);
      const h=.63+rand();
      quad(point(b-.09,y,c,0x666831),point(b+.09,y,c,0x767f3d),
        point(b+.2,y+h,c+rand()*.5,0xab9e50),point(b+.16,y+h,c+.23,0x998444));
    }
    if (i%11===0) tree(x,v+a*4,7+rand()*6,pick(leaf),turf(x,v+a*4));
  }

  // A slightly cambered crossing. Two open arches carry the road, ringed
  // with cut stone on the outside and topped with individual coping blocks.
  function bridge(x) {
    const z = stream(x), w = radius(x)+2.3, y = turf(x,z);
    const top = t => y+1.25+2.85*(1-t*t);
    const arch = t => y-1.35+4.02*sqrt(max(0,1-((abs(t)-.5)/.43)**2));
    for (let i=-32;i<32;i++) {
      const a=i/32,b=(i+1)/32, u=z+a*w,v=z+b*w;
      const p = (dx,h,d,c) => point(x+dx,h,d,c);
      quad(p(-2.6,top(a),u,stone),p(-2.6,top(b),v,stone),
        p(2.6,top(b),v,stone),p(2.6,top(a),u,stone));
      quad(p(-2.6,arch(a),u,bark),p(2.6,arch(a),u,bark),
        p(2.6,arch(b),v,bark),p(-2.6,arch(b),v,bark));
      for (const k of [-1,1]) {
        const dx=k*2.6,c=pick(rubble);
        quad(p(dx,top(a),u,stone),p(dx,top(b),v,stone),p(dx,arch(b),v,c),p(dx,arch(a),u,c));
        quad(p(dx*1.04,arch(a)+.59,u,c),p(dx*1.04,arch(b)+.59,v,c),
          p(dx*1.04,arch(b),v,c),p(dx*1.04,arch(a),u,c));
        box(x+k*2.4,(u+v)/2,top((a+b)/2)-.16,.67,v-u+.014,.99,c);
        box(x+k*2.4,(u+v)/2,top((a+b)/2)+.82,.78,v-u+.015,.2,pick(rubble));
      }
    }
    for (const k of [-1,1]) {
      const a = z+w*k,b = a+9*k;
      let prev;
      for (let j=0;j<=10;j++) {
        const t = j/10, v = a+10*k*t;
        const row = [-1,1].map(side => {
          const u = x+side*(2.6-.18*t);
          const y = top(1)+(turf(u,v)+.11-top(1))*t;
          return point(u,y,v,j<4 ? stone : 0xc4a471);
        });
        if (prev) quad(prev[0],prev[1],row[1],row[0]);
        prev=row;
      }
      const bend = [ [x,b-1*k], [x+.3,b+6*k], [x+4,b+14*k] ];
      path(bend.concat(k===1 ? [[65,142],[89,147],[137,178],[184,181]]
        : [[45,44],[25,31],[2,18],[-22,24],[-36,37],[-52,42]]),4.1);
    }
  }

  const doorLane = homes.map(([x,z])=>[x+2,z+8]).sort((a,b)=>a[0]-b[0]);
  if (!north) path(doorLane,2.7);
  for (const [x,z] of homes) path([[x,z+2],[x+.37,z+5],[x+2,z+8]],1.83);
  if (north) {
    mill(-43,stream(-43)-16);
    bridge(47);
    // Follow the shoulders of the hill, with one switchback behind
    // Bagshot Row instead of joining the front doors in a straight line.
    path([[-2,-64],[-14,-61],[-28,-55],[-32,-51],[-30,-47],
      [-17,-43],[-1,-36],[18,-32],[36,-37],[44,-38]],2.45);
    path([[-131,-34],[-146,-27],[-150,-17],[-138,-7],[-118,-3],[-101,-4],
      [-78,-12],[-60,-26],[-47,-25],[-34,-19],[-16,-15],[3,-8],[13,-11],
      [23,-22],[44,-38],[60,-34],[81,-22],[103,-26],[127,-36]],2.91);
    path([[3,-8],[8,1],[2,18]],3.23);
    path([[-161,27],[-123,23],[-72,31],[-48,23],[-22,24]],3.72);
    path([[-101,-4],[-95,7],[-107,18],[-123,23]],2.5);
    tree(-21,3,27,0x516932,turf(-21,3));
    for (let i=0;i<8;i++) {
      const u=-40+i*4.2,v=11+3*cos(i*.75);
      const h=turf(u,v);
      box(u,v,h+.79,3.8,1.07,.16,0xb18a5d);
      for (const a of [-1.36,1.36]) box(u+a,v,h-.22,.29,1,1.05,oak);
      for (const a of [-.91,.91]) box(u,v+a,h+.4,3.72,.39,.19,oak);
    }
    fence(-84,26,-124,19,12);
    fence(49,23,89,7,12);
    wall(-86,41,-56,36,23);
  } else {
    cottage(-7,-12,19,23,5.45,true);
    cottage(10,-11,15,17,4.64,true);
    cottage(21,-17,8,11,3.18,true);
    opening(-7,turf(-7,-12)+1.45,1.08,1.28,0x204c38,true);
    path([[-171,31],[-112,18],[-65,20],[-8,12],[27,15],[72,43],[139,27],[177,42]],5);
    path([[-7,0],[-6,6],[-8,12]],3);
    // The alehouse sign hangs clear of the low thatched eaves.
    const sy = turf(-18,8);
    box(-18,8,sy-.31,.32,.32,4.6,oak);
    beam(-18.6,sy+4,8,-14,sy+4,8,.124,bark);
    beam(-18,sy+2.3,8,-16.3,sy+4,8,.106,oak);
    for (const x of [-16,-14.8]) box(x,8,sy+3,.07,.07,1,bark);
    box(-15.4,8,sy+1.93,2.2,.18,1.64,brass);
    box(-15.4,8,sy+2.02,2.02,.2,1.46,0x214b35);
    for (let i=0;i<13;i++) {
      const y=sy+2.81;
      beam(-16.1+i*.1,y+.23*sin(i*.61),8.12,-16+i*.1,y+.23*sin((i+1)*.61),8.12,.044,brass);
    }
    path([[115,-29],[107,-8],[126,13],[139,27]],3.65);
    path([[-84,-20],[-66,-4],[-65,20]],3.65);
    for (const [x,z] of [[-127,1],[-87,34],[106,18],[126,5],[158,16]]) cottage(x,z,11,14,4.7,true);
    for (const x of [-25,-14,0,12]) {
      const z = 24+sin(x)*4;
      box(x,z,turf(x,z)+.8,5.6,1.31,.24,oak);
      for (const k of [-1,1]) box(x+2*k,z,turf(x,z)-.41,.49,1,1.26,bark);
    }
    fence(-61,25,-32,21,10);
    fence(33,23,66,43,12);
  }

  // Lay hazel hedges in short irregular runs. Bury the trunks so the
  // thickets knit into one another instead of reading as rows of saplings.
  function hedge(x,z,u,v,h=3.1) {
    const n = Math.ceil(hypot(u-x,v-z)/1.85);
    for (let i=0;i<n;i++) {
      const t=(i+rand()*.65)/n;
      const a=x+(u-x)*t+rand()-.5, b=z+(v-z)*t+.83*sin(7*t)+rand()-.5;
      const height=h*(.87+rand()*.51);
      tree(a,b,height*1.46,pick(leaf),turf(a,b)-height*.55);
    }
  }
  for (const [x,z] of homes) {
    const side = x < 0 ? -1 : 1;
    hedge(x+side*11,z+4,x+side*15,z-7,2.75);
    hedge(x-10,z+3,x-3,z+4,1.68);
    hedge(x+4,z+5,x+10,z+4,1.73);
    for (let i=0;i<4;i++) {
      const u=x-side*(12+i*1.53), v=z-4;
      const shade = [0x8c703d,0x9c9848,0x97803e,0xa8a452][i];
      for (let j=0;j<7;j++) {
        const a=u+.2*sin(j), b=v+j;
        lathe(a,b,turf(a,b),.75,.91,[[-.39,1,.5],[.42+rand()*.41,.84],[.92,0]],shade,7);
      }
    }
  }
  const runs = north ? [
    [-121,17,-86,24],[-84,42,-58,37],[-92,39,-131,46],
    [52,25,90,9],[95,6,123,-3],[127,-3,158,8],[91,15,103,56],
    [-18,-55,-28,-49],[-46,-41,-22,-33],[-18,-32,8,-24],
    [43,-58,15,-49],[49,37,56,52],[53,77,71,75],[-34,56,-24,50],
    [-14,26,8,31],[23,40,25,52],[-100,81,-55,92],[60,115,90,110]
  ] : [
    [-61,26,-33,22],[33,22,57,35],[-52,-4,-35,7],[31,-16,61,4],
    [75,4,98,-10],[-138,31,-112,24],[-110,26,-100,39],[-93,43,-67,48],
    [106,33,150,31],[-134,10,-148,12],[47,97,100,81],[-91,72,-66,80],
    [-177,47,-153,37],[11,-33,30,-31],[39,-3,36,12],[150,47,173,54]
  ];
  for (const line of runs) hedge(...line);
  const clusters = north ? [[-41,-36],[-81,-3],[10,-47],[63,-20],
    [-124,9],[113,15],[-68,40],[81,48],[25,38],[-156,54]] :
    [[-26,-12],[47,-23],[-74,5],[74,8],[160,7],[52,30],[-134,23],[-52,29]];
  for (const [x,z] of clusters) {
    for (let i=0;i<8;i++) {
      const a=x+rand()*13-6, b=z+rand()*9-4;
      tree(a,b,4+rand()*8,pick(leaf),turf(a,b)-1);
    }
  }
  for (let i=0;i<82;i++) {
    const x=rand()*329-160, z=stream(x)+(radius(x)+3)*(i%2 ? -1 : 1);
    if (north && (abs(x-47)<9 || abs(x+43)<15)) continue;
    hedge(x,z,x+5,z+1,1.85+rand()*1.7);
  }

  // Brush along the field margins, with little sprays of grass and wildflowers.
  for (let group=0;group<115;group++) {
    const x=(rand()-.5)*348, z=rand()*181-67;
    if (abs(z-stream(x)) < radius(x)+4 || homes.some(([u,v])=>hypot(u-x,v-z)<14)) continue;
    if (north ? hypot(x+43,z-52)<16 : (abs(x)<34 && abs(z)<22)) continue;
    const flowers = group%4===0;
    for (let j=0;j<46;j++) {
      const u=x+rand()*9, v=z+rand()*3+sin(j)*1.2, y=turf(u,v);
      const h=.23+.53*rand(), col=pick(leaf);
      quad(point(u-.135,y-.07,v,col,.4),point(u+.135,y-.07,v,col,.4),
        point(u+.1,y+h,v+.25,col,1.23),point(u+.07,y+h,v+.28,col));
      if (flowers && j%3===0) {
        const c=pick([0xffeaba,0xe8ae32,0xb87876]);
        quad(point(u-.13,y+h,v+.19,c),point(u+.15,y+h,v+.19,c),
          point(u+.09,y+h+.09,v+.34,c),point(u-.11,y+h+.14,v+.33,c));
      }
    }
  }
  // Asymmetrical orchard rows, then thicker mixed wood along the ridges.
  for (const [x,z,w,d,n] of [[-144,-128,63,43,52],[22,-152,99,42,69],
    [148,-122,61,54,49],[183,-18,27,44,24],[-186,-17,27,47,28],
    [-135,135,66,25,24],[140,127,55,18,18]]) {
    for (let i=0;i<n;i++) {
      const t=i*2.4, r=sqrt((i+rand())/n);
      const u=x+sin(t)*w*r,v=z+cos(t)*d*r;
      tree(u,v,11+rand()*17,pick(leaf),turf(u,v)-.55);
    }
  }
  for (const side of [-1,1]) {
    for (let row=0;row<3;row++) for (let i=0;i<5;i++) {
      const x=side*(62+row*12+i*3), z=-72-i*9+4*rand();
      tree(x,z,6+rand()*4,pick(leaf),turf(x,z)-.21);
    }
    const x=side*109;
    for (let i=0;i<31;i++) {
      const u=x+i*1.6,v=126+sin(i*.4)*2;
      path([[u,v],[u+4,v+23],[u+17,v+47]],1.55,true);
    }
    fence(x-2,123,x+48,123,16);
    for (let i=0;i<5;i++) {
      const u = x+8+i*6, v=172+rand()*4;
      lathe(u,v,turf(u,v),2.6,2.3,[[-.45,1,.52],[1.6,.94],[2.9,.65],[3.64,.19],[3.91,0]],0xaca15e,16);
    }
  }
}
