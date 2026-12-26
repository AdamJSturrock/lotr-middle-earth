// All measurements are metres. The two old roads pass through the origin.
// Their different bearings on opposite sides of the crossroads come from
// the four nearest Great East Road and Greenway segments in atlasRoads.
const { sin, cos, hypot, atan2, abs, PI, exp } = Math;
const xAt = (u, v) => u + v * (v < 0 ? .2496 : .1884);
const zAt = (u, v) => v - u * (u < 0 ? .0698 : .0592);
const oak = 0x39291e, plank = 0x594232, iron = 0x241f1e, slate = 0x404444;
const flint = 0x746c5d, clay = 0x80543b, chalk = 0xb2a084, mud = 0x5a4635;
const plaster = [0xb4a487, 0xa89678, 0xb79c76, 0x998c74, 0x918571, 0xc5b599];
const roofing = [0x514439, 0x614a39, slate, 0x726044, 0x554d41, 0x4b4640, 0x58392d];
const scrub = [0x77803e, 0x556c3c, 0x495532, 0x8a743a, 0x597343];
const sides = [-1,1];

export function bree({ vent, ground, registerFloor, box, point, quad, lathe, tree, copse }) {
  let state = 2028;
  function rand() {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const choose = list => list[Math.floor(rand()*list.length)];
  // The north-east quarter climbs Bree-hill. Fade the skirt into the
  // surrounding pasture and keep the crossing flat.
  function land(x,z) {
    const r = ((x-46)/77)**2 + ((z+97)/65)**2;
    return ground(x,z) + Math.max(0, 15*exp(-r) - .85);
  }
  registerFloor?.(land);
  for (let i = -22; i <= 22; i++) {
    let prev;
    for (let j = -19; j <= 19; j++) {
      const row = [i,i+1].map(k => {
        const x = 46+k*6, z = -97+j*6;
        return point(x,land(x,z)-.04,z,0x687039,.77+.19*sin(.27*k+.9*j)+.07*cos(k));
      });
      if (prev) quad(prev[0],row[0],row[1],prev[1]);
      prev = row;
    }
  }
  // A street has a sunken centre, two wheel tracks and earthen shoulders.
  // Paving stones get their own faces only around the inn and market.
  function street(start, end, course, width, north = false, paved = false) {
    const at = (u,v) => north ? [course(u)+v,u] : [u,course(u)+v];
    let previous;
    const cols = [-.56,-.45,-.32,-.22,.22,.32,.45,.56];
    const tones = [0x54462e,0x69543d,0x4b3b2d,0x745d47,0x49392b,0x6f5d48,0x54462e];
    for (let u = start; u <= end; u+=2) {
      const row = cols.map((v,i) => {
        const verge = (i===0 || i===cols.length-1) ? .62*sin(.56*u+i)+.94*cos(.18*u+i) : 0;
        const [x,z] = at(u,v*(width+verge)+.09*sin(.53*u+i));
        return [x,land(x,z)+(paved ? .26 : .13)+.03*cos(i*1.7),z];
      });
      if (previous) for (let i = 0; i < cols.length-1; i++) {
        const col = tones[i];
        quad(...[previous[i],previous[i+1],row[i+1],row[i]].map(p => point(...p,col,.74+rand()*.3)));
      }
      previous = row;
    }
    if (!paved) return;
    for (let u = north ? -26 : -51, k = 0; u < 34; u+=.38,k++) {
      if (north && abs(u) < 4.6) continue;
      for (let v = -4+(k%2)*.28; v < 3.8; v+=.61) {
        if (rand() < .23) continue;
        const c = choose([0x71685c,0x675c4e,0x786d63,0x514941,0x817465]);
        const [x,z] = at(u,v);
        const h = land(x,z)+.326;
        const p = (a,b) => {
          const [px,pz] = at(u+a,v+b);
          return point(px,h+.012*rand(),pz,c,.73+rand()*.36);
        };
        quad(p(0,.06),p(.32,.01),p(.35,.55),p(.04,.53));
      }
    }
  }
  street(-149,149,x=>zAt(x,0),9,false,true);
  street(-119,119,z=>xAt(0,z),9,true,true);
  // Uneven trampled earth under each frontage, fading to rough grass
  // in the yards. Use overlapping rings rather than rectangular lots.
  function yard(x,z,w,d,colour=0x756043) {
    const n = 13;
    let prev;
    const seed = rand()*8;
    for (const size of [0,.33,.64,1]) {
      const row = [];
      for (let i=0;i<n;i++) {
        const a = i*2*PI/n, r = size*(1+.13*cos(3*a+seed)+.08*cos(5*a));
        const u = x+w*r*cos(a), v = z+d*r*sin(a);
        row.push(point(u,land(u,v)+.072-size**4*.13,v,size===1 ? 0x606234 : colour,.72+rand()*.34));
      }
      if (prev) for (let i=0;i<n;i++) {
        const j = (i+1)%n;
        quad(prev[i],prev[j],row[j],row[i]);
      }
      prev = row;
    }
  }
  function bush(x,z,r) {
    tree(x,z,r*(1.1+rand()*.9),choose(scrub),land(x,z)-.15);
  }

  // Each frame faces local +Z. Build the projecting storeys, trusses and
  // window leadwork in that frame before turning it towards the street.
  function frame(x,z,y,a) {
    const c = cos(a), s = sin(a);
    const at = (u,v) => [x+u*c+v*s,z+v*c-u*s];
    function block(u,v,b,w,d,h,col) {
      box(...at(u,v),y+b,w,d,h,col,a);
    }
    function p(u,v,b,col,light = 1) {
      const [px,pz] = at(u,v);
      return point(px,y+b,pz,col,light);
    }
    function panel(v,u,b,w,h,col) {
      quad(p(u-w/2,v,b,col,.64),p(u+w/2,v,b,col,.68),
        p(u+w/2,v,b+h,col),p(u-w/2,v,b+h,col));
    }
    function brace(v,u,b,end,top,width,col=oak) {
      const f = width*.5/hypot(top-b,end-u);
      const dx = (top-b)*f, dy = (u-end)*f;
      quad(p(u-dx,v,b-dy,col),p(u+dx,v,b+dy,col),p(end+dx,v,top+dy,col),p(end-dx,v,top-dy,col));
    }
    function window(u,v,b,lit,wide) {
      const face = Math.sign(v);
      const w = wide ? 1.48 : .92;
      panel(v,u,b,w+.2,1.38,iron);
      panel(v+face*.028,u,b+.11,w,1.17,lit ? 0xf1a54c : 0x42423c);
      panel(v+face*.05,u,b+.11,.09,1.17,oak);
      panel(v+face*.05,u,b+.81,w,.075,oak);
      block(u,v,b-.035,w+.41,.31,.13,plank);
      if (wide) for (const k of sides) {
        panel(v+face*.05,u+k*.39,b+.1,.065,1.18,oak);
        block(u+k*1.12,v,b,.44,.1,1.31,plank);
      }
    }
    // Both slopes droop between the end trusses. Each run of slate gets
    // its own edge shade and a mossy wash towards the eaves.
    function roof(w,d,h,rise,col,rich) {
      const rows = rich ? 15 : 6, bays = rich ? 6 : 3;
      for (const k of sides) {
        for (let i = 0; i < rows; i++) {
          const t = i/rows, u = (i+1)/rows;
          const tile = (f,j,light) => {
            const m = j/bays, sag = .23*sin(PI*m);
            const v = (m-.5)*(d+1);
            const b = h+rise - f*(rise+.32) - .19*sin(f*PI) - sag;
            return p(k*f*(w*.5+.55),v,b,col,light*(1-.18*f));
          };
          for (let j=0; j<bays; j++) {
            const l = .9+.3*rand();
            quad(tile(t,j,l),tile(t,j+1,l*.96),tile(u,j+1,l*.73),tile(u,j,l*.71));
          }
        }
        block(k*(w*.5+.53),0,h-.62,.17,d+1.02,.28,oak);
        for (const end of sides) brace(end*(d/2+.51),0,h+rise-.07,k*(w/2+.55),h-.44,.21);
      }
      for (let j=0; j<bays; j++) {
        const m = (j+.5)/bays;
        block(0,(m-.5)*(d+1),h+rise-.18-.2*sin(m*PI),.28,(d+1)/bays+.05,.24,plank);
      }
    }
    return {block, p, panel, brace, window, roof};
  }

  const plots = [];
  function house(x,z,w,d,floors,angle,inn=false,base=land(x,z)+.23) {
    plots.push({x,z,r:hypot(w,d)*.48});
    const {block, panel, window, roof, brace, p} = frame(x,z,base,angle);
    const wall = inn ? chalk : choose(plaster);
    const cover = inn ? slate : choose(roofing);
    const h = 2.7*floors + (inn ? .1 : rand()*.36);
    const rise = inn ? 3.6 : w*(.35+rand()*.26);
    block(0,0,-2,w-.36,d-.43,2.9,flint);
    block(0,0,.8,w-.5,d-.56,floors===1 ? h-.8 : 1.97,wall);
    if (floors>1) block(0,0,2.7,w,d,h-2.7,wall);
    else block(0,0,h-.32,w,d,.32,oak);
    for (const k of sides) {
      const v = d*.5*k;
      // Fill each gable with two halves.
      quad(p(-w*.5,v,h,wall),p(w*.5,v,h,wall),p(0,v,h+rise,wall,.69),p(-w*.5,v,h,wall));
      panel(v+k*.03,0,h,.2,rise,oak);
      for (const end of sides) {
        block(end*(w*.5-.29),k*(d*.5-.32),-.38,.24,.28,3.1,oak);
        if (floors>1) block(end*(w*.5-.04),k*(d*.5-.04),2.61,.2,.2,h-2.59,oak);
        brace(v+k*.047,end*w*.41,h,end*.15,h+rise*.78,.18);
        window(end*w*.285,k*(d*.5-.24),1,inn || rand()<.29,inn);
      }
      if (k>0) {
        block(0,v-.26,-.23,1.46,.22,2.6,oak);
        panel(v-.13,0,0,1.16,2.12,plank);
        block(.42,v-.1,.98,.1,.16,.14,iron);
        for (let i=0;i<3;i++) block(0,v+.19+i*.31,-.18-i*.12,1.94,.44,.26,flint);
      }
      for (let i=1;i<floors;i++) {
        const b = i*2.7;
        block(0,0,b-.18,w+.35,d+.29,.27,oak);
        panel(v+k*.04,0,b,.2,2.7,oak);
        for (const end of sides) {
          window(end*w*.22,v+k*.06,b+.62,inn || rand()<.23,inn);
          brace(v+k*.03,end*w*.5,b+.1,end*w*.31,b+1.12,.16);
          brace(v+k*.03,end*w*.5,b+2.61,end*w*.31,b+1.63,.16);
        }
      }
      if (rise>2.75) window(0,v+k*.06,h+.19,inn,false);
      // Side walls are half-timbered too. Sparse black iron mullions
      // remain readable on these smaller windows seen from across town.
      const side = frame(x,z,base,angle+PI*.5);
      for (let i=0;i<floors;i++) {
        const b = i*2.7, r = k*(w/2+(i ? .035 : -.21));
        for (let j=-1;j<=1;j++) {
          const u = d*j*.29;
          side.panel(r,u,b+.8,1.24,1.38,oak);
          side.panel(r+k*.025,u,b+.96,.93,1.01,inn || rand()<.17 ? 0xd49247 : 0x44433a);
          side.panel(r+k*.052,u,b+.96,.09,1.01,oak);
          side.panel(r+k*.06,u,b+1.56,.95,.09,oak);
        }
        for (const e of sides) {
          side.panel(r,d*e*.15,b,.19,2.72,oak);
          side.brace(r,d*e*.46,b,d*e*.32,b+.69,.15);
        }
      }
    }
    block(0,0,h-.17,w+.24,d+.18,.27,oak);
    roof(w,d,h,rise,cover,inn);
    const u = w*(rand()<.5 ? .24 : -.24), v = d*(rand()-.5)*.66;
    const top = h+rise*.82+.9;
    if (inn || plots.length%4===0) vent(x+u*cos(angle)+v*sin(angle),base+top+.36,z+v*cos(angle)-u*sin(angle));
    block(u,v,h-.1,.92,1,top-h+.1,flint);
    for (const level of [top-.52,top-.18]) block(u,v,level,1.05,1.16,.14,plank);
    for (const k of sides) block(u,v+k*.22,top-.05,.28,.31,.41,clay);
  }
  // The inn wraps three sides of a stable yard. Its carriage passage
  // faces south, flanked by a taller western wing and a low taproom.
  function pony() {
    const x = -31, z = -18, y = land(x,z)+.51;
    const {block, panel, roof, p, window} = frame(x,z,y,0);
    block(0,0,-1,34,23,1,0x675c4f);
    house(x-13,z,10,24,3,.014,true,y+.11);
    house(x+12,z+1,11,21,2,-.028,true,y+.03);
    house(x-1,z-8,8,18,2,PI/2,true,y);
    for (const k of sides) {
      block(k*5.16,8,0,5.6,6,4.24,flint);
      for (let j=0;j<5;j++) block(k*2.57,11.1,j*.52,.62,.46,.48,0x928574);
      for (let j=0;j<10;j++) {
        const edge = (i,r,v) => p(k*r*cos(i*PI/20),v,2.5+r*.75*sin(i*PI/20),j%2 ? 0x948a77 : 0x867a67);
        quad(edge(j,2.31,11.26),edge(j+1,2.31,11.26),edge(j+1,2.84,11.26),edge(j,2.84,11.26));
        quad(edge(j,2.31,11.26),edge(j,2.31,5),edge(j+1,2.31,5),edge(j+1,2.31,11.26));
        quad(edge(j,2.31,11),edge(j+1,2.31,11),p(k*2.31*cos((j+1)*PI/20),11,4.4,flint),p(k*2.31*cos(j*PI/20),11,4.4,flint));
      }
    }
    block(0,8,4.24,16,6.5,2.72,chalk);
    for (const h of [4.18,6.81]) block(0,8,h,16,6.83,.23,oak);
    for (let i=-2;i<=2;i++) {
      window(i*2.9,11.33,4.92,true,true);
      panel(11.34,i*2.9+1.44,4.3,.21,2.6,oak);
    }
    frame(x,z+8,y,PI/2).roof(6.5,16,7,3,slate,true);
    // Pair of iron chains suspending a painted cream pony over the lane.
    const u = 5;
    block(u,12.16,4.42,.14,2.46,.12,iron);
    block(u,13.26,4.41,2.19,.13,.12,iron);
    for (const k of sides) block(u+k*.64,13.26,3.86,.055,.065,.66,iron);
    block(u,13.26,2.39,1.98,.18,1.56,oak);
    panel(13.37,u,2.49,1.78,1.36,0x304137);
    const horse = (ax,ay,bx,by,w) => frame(x,z,y,0).brace(13.41,u+ax,ay,u+bx,by,w,0xe5d5ae);
    horse(-.39,3.03,.19,3.29,.33);
    horse(.14,3.23,.23,3.63,.23);
    horse(.2,3.61,.49,3.46,.18);
    for (const k of sides) {
      horse(-.34,3.03,-.28+k*.16,2.63,.09);
      horse(.17,3.26,.51+k*.09,3.16+k*.1,.08);
    }
    horse(-.41,3.09,-.68,2.86,.12);
    for (let i=0;i<4;i++) block(0,11.5+.39*i,-.17-i*.11,5,.44,.21,flint);
  }
  pony();

  // Lanes arc around the hill, with the eaves turned along the
  // local contour. Cross paths link the plots to the East Road.
  for (const sign of sides) {
    const bend = (x,r) => sign*(12+18*r) - x*.064
      + Math.min(1,Math.max(0,r*.62))*(7.9*sin(.046*x+sign*1.7)+3.6*cos(.081*x+r*.61));
    const cross = (x,z) => xAt(x,z)+3*sin(z*.085+sign);
    for (const [x,end] of [[-78,65], [60,72]]) {
      street(sign<0 ? -end : 0,sign<0 ? 0 : end,z=>cross(x,z),3,true);
    }
    for (let row=0;row<5;row++) {
      const edge = [128,119,102,77,45][row];
      if (row) {
        const west = Math.round(xAt(-edge,sign*row*18));
        const east = Math.round(xAt(edge,sign*row*18));
        street(west,east,x=>bend(x,row-.5),3.5+rand());
        for (const x of [west,east]) {
          const z = bend(x,row-.5);
          yard(x,z,5,4);
          bush(x+3,z+2,4.3);
        }
      }
      for (const side of sides) {
        let last = 6.8;
        while (last < edge-7) {
          const w = 6.1+rand()*4.9, d = 9.1+rand()*3.9;
          const u = (last+w*.5)*side;
          last += w+1.51+rand()*3.3;
          const x = xAt(u,sign*(12+18*row));
          const z = bend(x,row)+(row ? 3.8 : 1.62)*(rand()-.5);
          if ((sign<0 && row<2 && x>-57 && x< -6) ||
              (sign>0 && row<2 && x>0 && x<43)) continue;
          const cut = cross(side<0 ? -78 : 60,z);
          if (abs(x-cut)<w/2+1.6 && abs(z)<77) continue;
          if (rand()<.17 || hypot(u/140,(z+.064*x)/110)>.84) {
            tree(x,z,11+rand()*10,choose(scrub),land(x,z));
            for(let i=0;i<5;i++) bush(x+6*rand()-3,z+7*rand()-3,2+rand()*3);
            continue;
          }
          const bearing = atan2(bend(x-2,row)-bend(x+2,row),4);
          const sideOn = rand()<.35;
          const floors = rand()<.24 ? 3 : rand()<.26 ? 1 : 2;
          yard(x,z,w*.92,d*.99,choose([0x665a3f,0x786645,0x5d503b]));
          const angle = (sign<0 ? 0 : PI)+bearing+.23*(rand()-.5);
          if (sideOn) house(x,z,Math.min(9,d),w,floors,angle+PI/2);
          else house(x,z,w,d,floors,angle);
          if (rand()<.53) {
            const u = x+cos(angle)*(w/2+1);
            bush(u,z-1,1.7+rand()*2);
          }
        }
      }
    }
  }
  yard(25,17,25,21,0x80674b);
  // Oak-framed booths with a dip in the middle of each canvas awning.
  for (let i=0;i<8;i++) {
    const x = 14+i%4*6.7, z = i<4 ? 9 : 23;
    const y = land(x,z)+.13;
    const {block,p} = frame(x,z,y,.08+.15*sin(i));
    const dye = [0x843c27,0x987632,0x526057,0x695447][i%4];
    for (const k of sides) for (const j of sides) block(k*1.78,j*1.27,-.32,.12,.12,2.85,oak);
    block(0,0,0,3.5,1.55,.78,plank);
    block(0,0,.78,3.79,1.74,.1,oak);
    for (let j=-3;j<=3;j++) {
      const col = j%2 ? 0xbcaa84 : dye;
      for (const k of sides)
        quad(p(j*.56-.28,0,3.17,col),p(j*.56+.28,0,3.17,col),
          p(j*.56+.28,k*1.6,2.31,col,.82),p(j*.56-.28,k*1.6,2.31,col,.82));
      block(j*.46,0,.89,.44,1.04,.17,j%2 ? 0x98703b : 0x6a713b);
    }
    for (const k of sides) {
      const u = x+2.4*k;
      lathe(u,z,y,.41,.41,[[0,.8],[.52,1],[.93,.8]],plank,9);
      for (const h of [.16,.68]) lathe(u,z,y,.43,.43,[[h,.96],[h+.07,.96]],iron,9);
    }
  }
  street(8,42,x=>16-.08*x,6);
  street(8,42,x=>27-.08*x,4);
  tree(41,15,15,scrub[1],land(41,15));

  // A timber wall on an earthen bank, with lanterns and oak gatehouses
  // spanning the four openings. A thorn hedge follows the outer face.
  const rim = (a,r=0) => {
    // Leave the gate centres surveyed, but let the rampart detour
    // around wooded knolls instead of inscribing a perfect ellipse.
    const bulge = sin(2*a)**2*(6*sin(5*a)+4*cos(9*a)+3*sin(17*a));
    const u = (140+r+bulge)*cos(a), v = (110+r+bulge)*sin(a);
    return [xAt(u,v), zAt(u,v)];
  };
  for (let i=0;i<128;i++) {
    const a = i*PI/64;
    const [x,z] = rim(a);
    if (!(i%32)) {
      const angle = i%64 ? .214 : PI/2+.065;
      const y = land(x,z)+.22;
      const {block, panel, roof, brace} = frame(x,z,y,angle);
      block(0,0,4.45,14.7,5.7,2.24,plank);
      frame(x,z,y,angle+PI/2).roof(5.7,14.7,6.68,2.4,slate,false);
      for (const k of sides) {
        block(5.83*k,0,-1,3.47,5.57,5.57,oak);
        for (let j=-5;j<=5;j++) {
          panel(2.89*k,j*1.24,4.51,.17,2.15,oak);
          if (j%2) panel(2.9*k,j*1.24+.57,5.18,.41,.88,iron);
        }
        for (const e of sides) {
          brace(2.82*e,k*4,2.81,k*2.51,4.5,.44,oak);
          block(e*4.22,k*2.91,2.64,.39,.39,.61,0xf2ac4e);
          block(e*4.22,k*2.91,3.25,.53,.51,.13,iron);
        }
      }
      continue;
    }
    const [u,v] = rim(a+PI/64);
    if (i%32===31) continue;
    const d = hypot(x-u,z-v), angle = atan2(z-v,u-x);
    const y = land((x+u)/2,(z+v)/2);
    const {block} = frame((x+u)/2,(z+v)/2,y,angle);
    block(0,0,-1.4,d+.08,2.4,2.53,0x625643);
    block(0,0,.39,d+.14,1.2,3.38,plank);
    const n = Math.ceil(d/.85);
    for (let j=0;j<n;j++) block(((j+.5)/n-.5)*d,0,.83,d/n-.04,1.28,3.03+.44*rand(),rand()>.5 ? oak : plank);
    for (const k of sides) block(0,k*.7,2.87,d+.23,.16,.23,oak);
    block(-d*.5,0,-.52,.96,1.77,5.12,oak);
    if (rand()<.79) {
      const height = 3.5+2.4*sin(a*11);
      for (let j=0;j<2;j++) bush(...rim(a+rand()*.05,1.7+4*rand()),height*.73+rand()*2.2);
    }
    if (i%32>1 && i%32<30 && rand()<.53) {
      const [px,pz] = rim(a+PI/128,rand()>.43 ? -5.6 : 4+rand()*12);
      tree(px,pz,8+rand()*14,choose(scrub),land(px,pz));
    }
  }
  for (const [x,z] of [[-87,58],[-32,94],[83,58],[109,-33],[76,-87],[-48,-80]]) {
    for (let i=0;i<8;i++) {
      const u=x+rand()*14-7, v=z+rand()*10-5;
      if (plots.some(plot => hypot(u-plot.x,v-plot.z)<plot.r)) continue;
      tree(u,v,6+rand()*9,choose(scrub),land(u,v));
    }
  }
  copse(-161,-121,72,32,26,18);
  copse(152,-169,69,38,32,20);
  copse(-190,91,47,42,25,14);
  copse(188,86,45,54,25,17);
}
