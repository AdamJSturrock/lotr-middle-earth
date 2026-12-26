// Dale in prosperity. The lowest street follows the Running, then the shops
// climb in stepped wards to the high stone galleries. Dimensions in metres.
const { sin, cos, PI, hypot, atan2, floor, min, max } = Math;
const chalk = 0xe4c89f, ashlar = 0xad9477, iron = 0x394041, wood = 0x644234;
const tiles = [0x974633, 0xb65d3d, 0x7a3928, 0xc3744f, 0x8b4630, 0x4b535c, 0x905542];
const stone = [0xcab397, 0xe7cfad, 0xd1a479, 0xbca98f, 0xdac19a, 0xb99272];
const verdigris = 0x3b7469, gold = 0xe2b051, shadow = 0x392e27, archRed = 0x9c5138;
const glass = (x,z) => sin(x*14.1+z*35.69) > .63 ? 0xffc373 : shadow;
const leaves = [0x566934, 0x77823d, 0x4a6438, 0xc59841];

export function dale({ vent, box, lathe, point, quad, tree, copse, ground, units = 1, registerFloor }) {
  // Both renderers use metre-sized buildings. Only the distance between
  // quays changes with the width of the river on the compressed continent.
  const bank = units === 1 ? 41 : 9;
  let seed = 4932;
  const roll = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const pick = a => a[floor(roll() * a.length)];
  const angle = .134, c = cos(angle), s = sin(angle);
  const X = (u, v) => u*c + v*s;
  const Z = (u, v) => v*c - u*s;
  // Walking uses the same irregular terrace edges as the mesh. The stairs
  // are sampled as ramps so the camera rises continuously between levels.
  const floors = [], ramps = [], quays = [];
  registerFloor?.((x,z) => {
    const u = x*c-z*s, v = x*s+z*c;
    for (const {at, width} of [{at:0,width:10},{at:-101,width:6.8},{at:101,width:6.8}]) {
      if (Math.abs(v-at)<=width/2 && Math.abs(u-.04*Math.abs(at))<=bank+.7) return 5.2;
    }
    for (const q of quays) {
      const d = q.side*(u-.04*Math.abs(v))-bank;
      if (Math.abs(v) <= q.end && d >= 0 && d <= 35) return 5.2;
    }
    for (const ramp of ramps) {
      const distance = (ramp.u-u)*ramp.side;
      if (Math.abs(v) <= 3.5 && distance >= 0 && distance <= ramp.run) {
        return ramp.y - (ramp.y-ramp.prev)*distance/ramp.run;
      }
    }
    for (const f of floors) {
      if (v<f.top || v>f.bottom || u<f.left || u>f.right) continue;
      let inside = false;
      for (let i=0,j=3;i<4;j=i++) {
        const [a,b] = f.path[i], [d,e] = f.path[j];
        if ((b>v)!==(e>v) && u < a+(v-b)*(d-a)/(e-b)) inside=!inside;
      }
      if (inside) return f.y;
    }
    return ground(x,z);
  });
  function frame(u, v, a = 0) {
    const x = X(u,v), z = Z(u,v), b = a + angle, C = cos(b), S = sin(b);
    const at = (dx, dz) => [x + dx*C + dz*S, z + dz*C - dx*S];
    const block = (dx,dz,y,w,d,h,col) => box(...at(dx,dz),y,w,d,h,col,b);
    const vertex = (dx,dz,y,col,tone = 1) => point(x+dx*C+dz*S,y,z+dz*C-dx*S,col,tone);
    const panel = (dx,dz,y,w,h,col) => quad(
      vertex(dx-w/2,dz,y,col,.73), vertex(dx+w/2,dz,y,col,.73),
      vertex(dx+w/2,dz,y+h,col), vertex(dx-w/2,dz,y+h,col));
    return { at, block, vertex, panel };
  }

  // Clipped and full gables. Tile courses wrap through the hips. A dark
  // underside beneath the overhang seats the bright roof on the plaster.
  function roof(f, y, w, d, rise, col, hip, rows) {
    const { block, vertex } = f;
    const ridge = d * .5 - min(d*.43, w*hip);
    block(0,0,y-.24,w,d,.26,wood);
    function ring(t, light) {
      const x = w*.5*(1-t), z = d*.5*(1-t)+ridge*t;
      return [[-x,z],[x,z],[x,-z],[-x,-z]].map(([u,v]) =>
        vertex(u,v,y+rise*t,col,light));
    }
    let row = ring(0,.65);
    for (let j = 1; j <= rows; j++) {
      const next = ring(j===rows ? .985 : j/rows, 1.18);
      for (let i = 0; i < 4; i++) quad(row[i], row[(i+1)%4], next[(i+1)%4], next[i]);
      if (j<rows) row = ring(j/rows,.88);
    }
    block(0,0,y+rise-.12,.39,ridge*2+.38,.3,col);
  }

  function shop(u,v,a,y,w,d,grand) {
    const f = frame(u,v,a), { block, vertex, panel } = f;
    const h = 6.4 + floor(roll()*3)*2.85 + roll(), col = pick(stone);
    const rise = w*(.31+.23*roll()), tile = pick(tiles);
    block(0,0,y-.55,w,d,h+.55,col);
    block(0,0,y-.18,w+.21,d+.21,1.06,ashlar);
    block(0,0,y+3.05,w+.33,d+.33,.26,archRed);
    block(0,0,y+h-.55,w+.36,d+.36,.46,chalk);
    roof(f,y+h,w+1.16,d+1.16,rise,tile,roll()*.46,grand ? 6 : 3);
    // Fired flue pots with a light stone coping at different heights.
    const tx = w*.27, tz = d*(roll()-.5)*.56;
    if (grand || sin(u*12+v)>.72) {
      const [px,pz] = f.at(tx,tz);
      vent(px,y+h+rise+.79,pz);
    }
    block(tx,tz,y+h,.91,.88,rise+.6,ashlar);
    block(tx,tz,y+h+rise+.48,1.1,1.1,.3,archRed);
    for (const k of [-1,1]) {
      const z = k*(d*.5+.04);
      panel(0,z,y,1.55,2.65,shadow);
      for (let level = 0; level < h-2; level+=3) {
        for (const j of [-1,0,1]) {
          if (!level && !j) continue;
          const px = w*.29*j, py = y+level+1.18;
          const window = glass(u+px*k, v+level+k);
          panel(px,z,py,1.22,1.49,window);
          panel(px,z+k*.017,py,.105,1.5,chalk);
          if (grand) {
            // Round heads above the leaded panes, inset in red sandstone.
            for (let i=0;i<6;i++) {
              const t = i*PI/6, next = t+PI/6;
              const rim = (a,r,col) => vertex(px+r*cos(a),z,py+1.49+r*sin(a),col);
              quad(rim(t,.61,archRed),rim(next,.61,archRed),rim(next,.84,archRed),rim(t,.84,archRed));
            }
            const crown = i => vertex(px+.61*cos(i*PI/6),z,py+1.49+.61*sin(i*PI/6),window);
            const centre = () => vertex(px,z,py+1.49,window);
            for (let i=0;i<6;i+=2) quad(centre(),crown(i),crown(i+1),crown(i+2));
            panel(px,z+k*.017,py+1.06,1.35,.1,wood);
            block(px,z,py-.15,1.61,.39,.17,chalk);
          }
        }
        for (let j = -1; j <= 1; j++) {
          const x = k*(w*.5+.05), t = j*d*.33, b = y+level+1;
          const pane = glass(u+t*k, v+level+2*k);
          quad(vertex(x,t-.59,b,pane),vertex(x,t+.59,b,pane),
            vertex(x,t+.59,b+1.53,pane),vertex(x,t-.59,b+1.53,pane));
        }
      }
      if (grand) {
        block(0,z+k*.57,y+3.18,w-.8,1.45,.26,wood);
        block(0,z+k*1.19,y+4.25,w-.67,.19,.15,verdigris);
        for (let j=-4; j<=4; j++) block(j*(w-.92)/8,z+k*1.19,y+3.4,.13,.14,.94,verdigris);
      }
    }
  }

  // Intrados, spandrels and individual voussoirs. The opening goes all
  // the way through, from the covered market to the river bridges.
  function vault(f, x, spring, span, rise, depth, top, bridge) {
    const { vertex } = f;
    const n = bridge ? 16 : 9;
    const edge = bridge ? .73 : .38;
    let last;
    for (let i = 0; i <= n; i++) {
      const a = PI * i / n, dx = cos(a), dy = sin(a);
      const u = x+dx*span/2, h = spring+dy*rise;
      const row = [-1,1].map(k => {
        const v = depth*.5*k, stone = bridge ? ashlar : chalk;
        return [vertex(u,v,h,stone,.49),vertex(u,v,top,stone)];
      });
      if (last) {
        quad(last[0][0],row[0][0],row[1][0],last[1][0]);
        for (let k = 0; k < 2; k++) {
          quad(last[k][0],last[k][1],row[k][1],row[k][0]);
          const v = (depth*.5+.04)*(2*k-1);
          const rim = (t,b) => vertex(x+cos(t)*(span/2+b),v,spring+sin(t)*(rise+b),
            i%2 ? (bridge ? chalk : archRed) : (bridge ? 0xc6ac8d : 0xbc7553));
          const prev = a - PI/n;
          quad(rim(prev,0),rim(a,0),rim(a,edge),rim(prev,edge));
        }
      }
      last = row;
    }
  }

  function gallery(u,v,a,y,count) {
    const f = frame(u,v,a), { block, panel, at } = f;
    const width = 5*count;
    for (let i = 0; i <= count; i++) {
      const x = i*5 - width/2;
      for (const k of [-1,1]) {
        lathe(...at(x,k*2.43),y,.44,.44,
          [[0,1.65],[.48,1.65],[.66,1.08],[3.24,.83],[3.53,1.43],[3.8,1.43]],chalk,8);
      }
      block(x,0,y+3.72,.87,5.75,2.86,ashlar);
      if (i < count) vault(f,x+2.5,y+3.75,4.16,2.06,5.7,y+6.47,false);
    }
    block(0,0,y+6.46,width+1.1,6.18,.37,archRed);
    block(0,0,y+6.8,width+.71,5.66,3.39,chalk);
    for (let i = 0; i < count; i++) for (const k of [-1,1]) {
      const x = i*5 + 2.5 - width/2;
      for (const j of [-.66,.66]) panel(x+j,k*2.86,y+7.56,.94,1.92,glass(u+x+j,v+k));
      block(x,k*2.87,y+7.34,3.21,.51,.24,ashlar);
    }
    roof(frame(u,v,a+PI/2),y+10.2,7.24,width+2.3,3.35,tiles[1],.46,6);
  }

  function belfry(u,v,y,h,grand) {
    const {block, at, panel} = frame(u,v);
    const w = grand ? 10 : 7, b = y+h-13;
    block(0,0,y-.5,w+1.4,w+1.4,1.55,ashlar);
    block(0,0,y+.6,w+1,w+1,h-13.6,pick(stone));
    for (let level = y+3; level < b; level += 4) {
      block(0,0,level,w+1.55,w+1.55,.32,archRed);
      for (const k of [-1,1]) for (const j of [-1,1]) {
        panel(w*j*.18,k*(w/2+.54),level-2.48,.88,1.83,shadow);
        block(k*(w/2+.51),w*j*.18,level-2.48,.1,.88,1.83,shadow);
      }
    }
    block(0,0,b-.48,w+2,w+2,.86,chalk);
    for (let i=0;i<4;i++) {
      const a = i*PI/2, face = frame(u+sin(a)*w/2,v+cos(a)*w/2,a);
      for (const dx of [-w/2,0]) face.block(dx,0,b,.89,.89,6.3,chalk);
      for (const k of [-1,1]) vault(face,k*w/4,b+3.32,w/2-.88,2,.85,b+6.24,false);
    }
    lathe(...at(0,0),b+1.61,1.45,1.45,[[0,1],[.24,1],[.76,.66],[1.87,.55],[2.23,.18],[4,.16]],gold,12);
    block(0,0,b+6.23,w+1.58,w+1.58,.66,ashlar);
    const cap = grand ? verdigris : pick(tiles);
    lathe(...at(0,0),b+6.89,w*.67,w*.67,[[0,1],[.61,.88],[1.1,.7],[4.8,.18],[5.2,0]],cap,8);
    lathe(...at(0,0),b+11.3,.47,.47,[[0,.51],[.68,1],[1.12,.59],[1.7,0]],gold);
  }

  function bridge(v, main) {
    const centre = .04*Math.abs(v);
    const f = frame(centre,v), {block, at} = f;
    const bays = units === 1 ? (main ? 5 : 7) : 1;
    const span = (2*bank+1.4)/bays, width = main ? 10 : 6.8;
    for (let i = 0; i < bays; i++) {
      const x = (i+.5-bays/2)*span;
      vault(f,x,.47,span-1.81,3.45,width,4.89,true);
    }
    for (let i = 0; i <= bays; i++) {
      const x = (i-bays/2)*span;
      block(x,0,-4,1.84,width,8.94,ashlar);
      for (const side of [-1,1]) {
        lathe(...at(x,side*width/2),-3,1.4,1.92,[[0,1],[5,.94],[7,.56],[8,.55]],ashlar,6);
        block(x,side*(width/2-.22),5,1,1,1.72,chalk);
        lathe(...at(x,side*(width/2-.22)),6.7,.61,.61,[[0,1],[.76,0]],verdigris,6);
      }
    }
    block(0,0,4.88,span*bays,width+.55,.32,chalk);
    for (const k of [-1,1]) {
      block(0,k*(width/2-.22),5.19,span*bays,.61,.8,ashlar);
      block(0,k*(width/2-.22),5.96,span*bays,.77,.21,chalk);
    }
  }

  function fountain(u,v) {
    const p = [X(u,v),Z(u,v)];
    lathe(...p,5.19,4,4,[[0,1],[.47,1],[.52,.9],[1,.9],[1.14,.97]],chalk,16);
    lathe(...p,6.34,3.52,3.52,[[0,1],[.04,1]],0x569ba1,16);
    lathe(...p,6.25,1.61,1.61,[[0,.5],[1.63,.23],[2.2,1],[2.47,1],[2.53,.24],[4.2,0]],verdigris,12);
  }

  // Build an irregular fan of stepped floors. Adjacent wedges share their
  // corners exactly. A stair climbs through the middle to the upper hall.
  function ward(side) {
    const west = side < 0;
    const levels = west ? [5.2,10,16,23,29,34] : [5.2,8,11,14,18];
    const radius = (n,t) => 28*n + 2.1*sin(7*t + n*.7) + 2*cos(4*t);
    const location = (r,t) => {
      const v = (r+31)*sin(t) + (west ? -10 : 7)*cos(t)*sin(t);
      return [side*(bank+35+r*cos(t)*(west ? 1.14 : 1)) + .04*Math.abs(v),v];
    };
    const pin = (u,v,y,col,shade = 1) => point(X(u,v),y,Z(u,v),col,shade);
    const root = (u,v) => ground(X(u,v),Z(u,v));
    const avenue = (u,v,h) => tree(X(u,v),Z(u,v),h,pick(leaves),5.18);
    const last = levels.length-1;
    const segments = 52;
    // Quay on either side of the bend. Stairheads and both bridge exits
    // stay clear of the arcades and the lamp posts.
    const end = (last+1)*28+31;
    quays.push({side,end});
    for (const k of [-1,1]) {
      const pt = (q,z,y,colour) => pin(side*(bank+q)+.04*z,k*z,y,colour);
      quad(pt(0,0,5.2,ashlar),pt(35,0,5.2,ashlar),pt(35,end,5.2,ashlar),pt(0,end,5.2,ashlar));
      for (const q of [0,35]) quad(pt(q,0,-5,iron),pt(q,0,5.2,chalk),pt(q,end,5.2,chalk),pt(q,end,-5,iron));
      quad(pt(0,end,-5,iron),pt(0,end,5.2,chalk),pt(35,end,5.2,chalk),pt(35,end,-5,iron));
      for (let z = 6; z < end - 3; z += 4) {
        const u = side*(bank+.51)+.04*z;
        if (Math.abs(z-101)<6) continue;
        frame(u,z*k,k*.04).block(0,0,5.19,.89,4.05,.93,chalk);
        if (z%20 === 6) {
          frame(u,z*k).block(0,0,5.19,1.32,1.32,1.28,ashlar);
          avenue(u+side*5,z*k,8+roll()*5);
        }
      }
      gallery(side*(bank+14)+2,49*k,-side*PI/2+.04*k,5.2,10);
      for (let j=0;j<4;j++) {
        const v = k*(119+j*13);
        if (Math.abs(v) > end-9) break;
        const u = side*(bank+19)+.04*Math.abs(v);
        if (j===2 && west) belfry(u,v,5.2,24,false);
        else shop(u,v,-side*PI/2+k*.04,5.2,10.6,16,true);
      }
    }

    // Market steps, coloured awnings and the bell court.
    fountain(side*(bank+36),9);
    belfry(side*(bank+46),-15,5.2,west ? 34 : 29,true);
    for (let i=0;i<6;i++) {
      const v = 13+i*6.7, u = side*(bank+28);
      const {block} = frame(u,v);
      block(0,0,5.25,2.47,4.55,.87,wood);
      for (const a of [-1,1]) for (const b of [-1,1]) block(a*1.02,b*2.1,5.2,.12,.12,2.42,wood);
      for (let j = -2; j<=2; j++) block(0,j,7.52,3.6,1,.2,j%2 ? chalk : i%2 ? verdigris : archRed);
    }
    const at = (n,t) => location(radius(n,t),t);
    for (let n = 0; n <= last; n++) {
      const y = levels[n], outer = n===last;
      const prev = n ? levels[n-1] : 5.2;
      const edge = (i,t) => i ? at(i,t) : location(0,t);
      for (let i = 0; i<segments; i++) {
        const t = PI*(i/segments-.5), t2 = PI*((i+1)/segments-.5);
        const a = edge(n,t), b = edge(n,t2), d = edge(n+1,t), e = edge(n+1,t2);
        const p = q => pin(...q,y,n%2 ? 0xc2ad92 : 0xb79e85);
        quad(p(a),p(b),p(e),p(d));
        const path = [a,b,e,d], us = path.map(p=>p[0]), vs = path.map(p=>p[1]);
        floors.push({path,y,left:min(...us),right:max(...us),top:min(...vs),bottom:max(...vs)});
        const wall = (l,r,low,high,fortified) => {
          if (high <= low) return;
          const dx = r[0]-l[0], dz = r[1]-l[1], span = hypot(dx,dz);
          const {block} = frame(l[0]+dx/2,l[1]+dz/2,atan2(-dz,dx));
          quad(pin(...l,low,ashlar,.41),pin(...r,low,ashlar,.41),
            pin(...r,high,ashlar),pin(...l,high,ashlar));
          block(0,0,high-.49,span+.2,.96,.55,chalk);
          if (fortified) {
            block(0,0,high,span+.2,1.5,2,ashlar);
            block(0,0,high+2,span+.2,1.84,.41,chalk);
            for (let j=0;j<span-1;j+=2.56) block(j-span/2+.61,0,high+2.39,1.34,1.57,1.11,ashlar);
            const r = high+5;
            lathe(X(...l),Z(...l),-5,1.81,1.81,[[0,1.71],[r-6,1.1],[r,1]],ashlar,6);
          }
        };
        if (n) wall(a,b,prev,y,false);
        if (outer) wall(d,e,-6,y,true);
        if (i === 0) wall(a,d,-6,y,true);
        if (i === segments-1) wall(b,e,-6,y,true);
      }
      if (n) {
        const [u] = at(n,0), steps = Math.ceil((y-prev)/.22);
        ramps.push({u,side,run:steps*.42,prev,y});
        for (let j=0;j<steps;j++) {
          const tread = frame(u-side*(steps-j-.5)*.42,0);
          tread.block(0,0,prev-.16,.46,7,.16+(j+1)*(y-prev)/steps,chalk);
        }
      }

      // Narrow houses follow the curving lanes. Leave room for the stair,
      // little courts overlooking the water and the outer watchtowers.
      if (n === 0) continue;
      for (const k of [-1,1]) {
        const row = t => location((radius(n,t)+radius(n+1,t))*.5,t);
        const count = n*3+3;
        for (let i = 0; i<count; i++) {
          const t = k*(i+.5)*PI/(2*count);
          const [u,v] = row(t);
          const [x,z] = row(t+.01);
          const a = atan2(v-z,x-u)+(west ? PI : 0);
          const width = min(14,hypot(u-x,v-z)*100*PI/(2*count)-1.3);
          if (outer && i%6===3) {
            belfry(u,v,y,21+roll()*6,false);
          } else if (Math.abs(v)<14 || (outer && i===0)) {
            if (outer) belfry(u,v,y,west ? 32 : 26,west);
          } else if (roll()<.092) {
            tree(X(u,v),Z(u,v),10+roll()*7,pick(leaves),y);
          } else {
            shop(u,v,a+.096*(roll()-.5),y,width-.62*roll(),12+7*roll(),i%8===1);
          }
        }
      }
    }

    // Outlying cottages and orchards soften the foot of the outer city wall.
    for (let j=0; j<29; j++) {
      const t = (j/28-.5)*PI;
      const [u,v] = location(radius(last+1,t)+19+roll()*21,t);
      const x = X(u,v), z = Z(u,v);
      if (roll()<.55) shop(u,v,-side*PI/2-t,root(u,v),10,13,false);
      else copse(x,z,15,12,7,14+roll()*7);
    }
    for (const k of [-1,1]) copse(X(side*(bank+62),k*(end+33)), Z(side*(bank+62),k*(end+33)),48,23,23,19);
  }
  ward(-1);
  ward(1);
  bridge(-101,false);
  bridge(0,true);
  bridge(101,false);
}
