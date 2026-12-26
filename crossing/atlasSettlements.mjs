// Atlas miniatures. Work in metres relative to each pin to retain details
// such as timber frames hundreds of kilometres from the world origin.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { places, extraPlaces } from './atlasPlaces.mjs';
import { sample } from './atlasTerrain.mjs';

const { sin, cos, PI, hypot, atan2 } = Math;
const timber = 0x50372a, stone = 0x948777, lime = 0xead5ac, gilding = 0xe1b767;
const slate = 0x46525a, cedar = 0x814b35, copper = 0x417e75, brick = 0xad543a;
const leaves = [0x557639, 0x7e913d, 0x385932, 0x70954b];

function miniature(site, build, material, units, terrain) {
  const vertices = [], colors = [], index = [], tint = new THREE.Color(), surface = {};
  // The atlas measures kilometres. Free flight compresses the distances
  // between towns but keeps doorways and bridges at human scale.
  const metre = units === 1 ? .001 : 1;
  const cx = site.x * units, cz = site.z * units;
  const base = terrain(cx, cz, surface).y;
  const ground = (x, z) => (terrain(cx + x * metre, cz + z * metre, surface).y - base) / metre;
  const point = (x, y, z, color, light = 1) => {
    tint.setHex(color).multiplyScalar(light).toArray(colors, colors.length);
    return vertices.push(x / 1000, y / 1000, z / 1000) / 3 - 1;
  };
  function quad(a, b, c, d) {
    index.push(a,b,c, a,c,d);
  }
  function join(low, high) {
    for (let i = 0; i < low.length; i++) {
      const j = (i + 1) % low.length;
      quad(low[i], low[j], high[j], high[i]);
    }
  }
  function box(x, z, y, w, d, h, color, angle = 0) {
    const c = cos(angle), s = sin(angle);
    const loop = (v, light) => [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b]) =>
      point(x + (c*a*w + s*b*d)/2, v, z + (c*b*d - s*a*w)/2, color, light));
    const top = loop(y + h, 1);
    join(loop(y, .62), top);
    quad(...top);
  }
  // Tapered lanterns, towers, crowns and thatched spires share a profile.
  function lathe(x, z, y, w, d, profile, color, n = 8) {
    let row;
    for (const [dy, radius, light = 1] of profile) {
      if (radius === 0) {
        const tip = point(x,y+dy,z,color,light);
        row.forEach((v, i) => index.push(v,row[(i+1)%n],tip));
        return;
      }
      const next = Array.from({length:n}, (_,i) => {
        const a = i * PI*2/n;
        return point(x + sin(a)*w*radius, y+dy, z + cos(a)*d*radius, color, light);
      });
      if (row) join(row, next);
      row = next;
    }
    for (let i = 2; i < n; i++) index.push(row[0],row[i-1],row[i]);
  }
  function tree(x, z, h, color, y = ground(x,z)) {
    lathe(x,z,y-1,h*.06,h*.06,[[0,1],[h*.72,.55]],timber,5);
    for (let i = 0; i < 4; i++) {
      const a = i * PI*2/3, r = i === 3 ? 0 : h*.21;
      lathe(x + r*sin(a), z + r*cos(a), y + h*(i === 3 ? .53 : .32+i*.045), h*.29,h*.28,
        [[0,.56,.43],[h*.19,1,.79],[h*.39,.64],[h*.47,0,1.19]], color, 6);
    }
  }
  // A ragged belt of trees and low scrub around the outskirts. Unrelated
  // scatter angles break up the rows of the walled towns at their edges.
  function copse(x,z,w,d,count,height,autumn = false) {
    for (let i = 0; i < count; i++) {
      const a = i*2.4+x*.02, r = Math.sqrt((i+.5)/count);
      const u = x+w*sin(a)*r, v = z+d*cos(a)*r, y = ground(u,v);
      // Above the court shelf the cliff is steeper than a tree can root on.
      if (autumn && (Math.abs(y) > 65 || Math.abs(ground(u-6,v)-ground(u+6,v)) > 10 ||
          Math.abs(ground(u,v-6)-ground(u,v+6)) > 10)) continue;
      const h = height*(.84+.28*sin(i*38+x)+.16*cos(i));
      const shade = autumn ? [0xc09038,0x465c3c,0x344534,0xa74620,0xe8b24c][i%5] : leaves[i%4];
      if (i%5 === 0) {
        tree(u,v,h,shade,y);
      } else if (autumn && i%5 < 3) {
        lathe(u,v,y,h*.26,h*.24,[[-1,.25,.36],[h*.26,1,.6],[h*.72,.46],[h,0]],shade,6);
      } else {
        lathe(u,v,y,h*.39,h*.35,[[-2,.42,.34],[h*.48,1,.69],[h*.8,.74],[h,0]],shade,6);
      }
    }
  }
  function crop(x,z,w,d,color) {
    for (let i = 0; i < w; i+=3) {
      const u = x+i-w/2;
      lane(u,z-d/2,u+d*.12,z+d/2,2.95,i%2 ? color : 0x9c8a42,.31);
    }
    for (let j = 0; j <= w; j+=5) {
      const u = x+j-w/2, v = z-d/2;
      lathe(u,v,ground(u,v),3.4,2,[[-1,1,.4],[1.9,.81],[3+sin(j),0]],leaves[j%4],6);
    }
  }
  // One continuous ribbon per bank keeps the inside of each bend closed.
  // Ease the stream into a spring or pool on the edge of the village.
  function brook(start, end, course, breadth, water, bank, across = false) {
    for (const border of [true, false]) {
      let last;
      for (let u = start; u <= end; u += 4) {
        const edge = Math.min(u - start, end - u);
        const v = course(u);
        const half = (breadth(u)/2 + (border ? 1.35 : 0) + 10*Math.exp(-(((edge-19)/13)**2)))
          * Math.sqrt(Math.min(1, edge/12));
        const row = [-1,1].map(k => {
          const x = across ? u : v + half*k;
          const z = across ? v + half*k : u;
          return point(x, ground(x,z) + (border ? .22 : .34), z, border ? bank : water,
            .93 + .055*sin(u*.32+k));
        });
        if (last) quad(last[0], last[1], row[1], row[0]);
        last = row;
        if (border && edge < 45 && edge % 16 === 0) {
          const t = v + (half+2.8)*(edge%16 ? -1 : 1);
          const x = across ? u : t, z = across ? t : u;
          tree(x,z,8+edge%9,leaves[edge/8%4]);
        }
      }
    }
  }
  function lane(x,z,u,v,width,color,lift = .18) {
    const n = Math.ceil(hypot(u-x,v-z)/8), a = atan2(v-z,u-x);
    let prev;
    for (let i = 0; i <= n; i++) {
      const row = [-1,1].map(k => {
        const p = x + (u-x)*i/n - k*sin(a)*width/2;
        const q = z + (v-z)*i/n + k*cos(a)*width/2;
        return point(p,ground(p,q)+lift,q,color);
      });
      if (prev) quad(prev[0],prev[1],row[1],row[0]);
      prev = row;
    }
  }
  // Gable facing south before rotation. Roof overhangs the plaster and
  // carries a separate ridge cap so close orbit shows a clean silhouette.
  function hall(x,z,y,w,d,h,wall,roof,a = 0, pitch = .54) {
    const s = sin(a), c = cos(a);
    const block = (u,v,b,width,depth,height,col) =>
      box(x+u*c+v*s,z+v*c-u*s,y+b,width,depth,height,col,a);
    const rise = w*pitch;
    block(0,0,-2,w,d,h+2,wall);
    const gable = (u,v,b,col) => point(x+u*c+v*s,y+b,z+v*c-u*s,col);
    const face = (k,extra,col) => {
      const v = k*(d/2+extra);
      return [gable(-w/2-extra,v,h-extra*pitch*2,col),gable(w/2+extra,v,h-extra*pitch*2,col),gable(0,v,h+rise,col)];
    };
    index.push(...face(1,0,wall), ...face(-1,0,wall).reverse());
    const f = face(1,.84,roof), b = face(-1,.84,roof);
    quad(f[0],f[2],b[2],b[0]);
    quad(f[2],f[1],b[1],b[2]);
    block(0,0,h+rise-.3,.64,d+2,.64,timber);
    block(0,0,h-.88,w+.4,d+.4,.75,timber);
    for (const k of [-1,1]) {
      block(k*(w/2-.23),0,0,.68,d+.65,h,timber);
      block(0,k*d/2,h-.32,.62,.64,rise,timber);
      block(k*w*.25,0,h*.53,1.6,d+.24,h*.23,0xffc46d);
      block(0,k*d*.26,h*.47,w+.24,1.75,h*.29,0xffce87);
    }
    block(0,0,-.15,2.1,d+.43,h*.54,timber);
    if (roof !== copper) block(w*.27,d*.26,h-1,1.65,1.65,rise*.83+2.4,stone);
  }
  function tower(x,z,y,r,h,wall,roof) {
    lathe(x,z,y,r,r,[[-3,1.14,.5],[h*.62,.93],[h*.68,1.19],[h*.73,1.19]],wall);
    lathe(x,z,y,r,r,[[h*.725,1],[h,1]],timber);
    for (let i = 0; i < 8; i++) {
      const a = i*PI/4;
      box(x+r*sin(a),z+r*cos(a),y+h*.72,r*.27,r*.27,h*.28,wall,a);
    }
    lathe(x,z,y+h,r,r,[[0,1.48,.52],[r*.57,.98],[r*2.6,0]],roof);
    lathe(x,z,y+h+r*2,r*.105,r*.105,[[0,1],[r*1.21,0]],gilding);
  }

  build({brook, ground, box, lathe, tree, lane, hall, tower, point, quad, copse, crop}, site.id);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = site.name;
  mesh.position.set(cx,base,cz);
  mesh.scale.setScalar(1000 * metre);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function bree({ ground, box, hall, tree, lane, copse, crop }) {
  copse(-154,-134,77,35,29,21);
  copse(143,-168,86,47,42,26);
  copse(-200,72,30,37,12,19);
  copse(173,124,31,44,16,18);
  crop(-115,148,84,57,0xbd9842);
  crop(85,166,60,62,0xb1aa42);
  crop(-182,-61,81,49,0xc7ad51);
  for (const x of [-109,86,116]) {
    const z = x > 0 ? 120 : 100;
    hall(x,z,ground(x,z),14,20,6,lime,cedar,x*.14);
  }
  // Leave the East Road and the Greenway free through all four gates.
  const px = (x,z) => x + z*.21, pz = (x,z) => z - x*.065;
  for (const side of [-1,1]) {
    for (let i = -4; i <= 4; i++) {
      if (!i) continue;
      const a = i * PI / 18;
      const x = 152*cos(a)*side, z = 121*sin(a);
      tree(px(x,z),pz(x,z),16+2*i,leaves[(i+4)%4]);
    }
    for (let row = 0; row < 4; row++) {
      const v = side*(19+23*row), extent = [6,6,5,4][row];
      if (row) lane(px(-extent*19,v-11*side),pz(-extent*19,v-11*side),
        px(extent*19,v-11*side),pz(extent*19,v-11*side),4,0x97724f);
      for (let i = -extent; i <= extent; i++) {
        if (!i || (side < 0 && i < 0 && i >= -3 && row < 2)) continue;
        const x = px(i*19,v), z = pz(i*19,v);
        const k = Math.abs(7*i+3*row+side);
        if (k%9 === 0) tree(x,z,13,leaves[k%4]);
        else hall(x,z,ground(x,z),10+k%5,13+k%4,5+k%8,
          [lime,0xc3aa82,0xd7bf95][k%3],[slate,cedar,0x6c5747,0x664439][k%4],.065+.13*sin(k)+(k%3 ? 0 : PI/2));
      }
    }
  }
  for (let i = 0; i < 64; i++) {
    const a = i*PI/32;
    const x = px(144*cos(a),115*sin(a)), z = pz(144*cos(a),115*sin(a));
    if (i%16 === 0) {
      const angle = i%32 ? .065 : PI/2-.2;
      for (const k of [-9,9]) {
        const u = x+k*cos(angle), v = z-k*sin(angle);
        hall(u,v,ground(u,v),7,9,8,timber,slate,angle);
      }
      box(x,z,ground(x,z)+5,14,4,2,cedar,angle);
    } else {
      const b = a+PI/64;
      const u = px(144*cos(b),115*sin(b)), v = pz(144*cos(b),115*sin(b));
      const d = Math.min(i%16,16-i%16);
      box(x,z,ground(x,z)-1,d===1 ? 7 : 2.14*hypot(u-x,v-z),3,6,timber,atan2(z-v,u-x));
      box(x,z,ground(x,z)-1,3.7,3.7,7,0x635340);
    }
  }
  hall(-41,-24,ground(-41,-24),16,38,10,lime,slate,PI/2+.065,.36);
  for (const x of [-56,-28]) hall(x,-26,ground(x,-26),12,26,9,lime,slate,.065,.47);
}

function lakeTown({ box, hall, tower, lathe, point, quad }) {
  const deck = (x,z,w,d) => {
    box(x,z,2.15,w,d,.9,0x957658);
    for (const i of [-1,1]) for (const j of [-1,1])
      box(x+i*(w/2-.8),z+j*(d/2-.8),-3,1.1,1.1,7,timber);
  };
  for (let row = -4; row <= 4; row++) {
    const z = row*32;
    for (let i = -6; i <= 6; i++) {
      if (Math.abs(i)+.61*Math.abs(row) > 7.5 + .74*sin(row*2+i*.3) || (Math.abs(i)<2 && Math.abs(row)<2)) continue;
      const k = 50+3*i+row*7;
      const x = i*26;
      deck(x,z,26,22);
      if (i === 0 || (row === 4 && Math.abs(i) === 1)) continue;
      if (k%17 === 0) tower(x,z,6,3.5,19,timber,slate);
      else hall(x+2*cos(k),z-1,4.94,10+k%7,13+k%3,5+k%10,
        [0xb0916b,0x916f55,0x7b6050][k%3],[slate,cedar,0x334854,0x62534c][k%4],.11*sin(i+row)+(k%4 ? 0 : PI/2),.5+.21*cos(k));
    }
    if (row < 4) for (const x of [-104,0,104]) {
      if (x || row < -1 || row > 0) deck(x,z+16,6,10);
    }
  }
  deck(0,0,78,86);
  hall(0,-14,5,26,47,12,0xb35137,slate);
  for (const x of [-21,21]) hall(x,-10,5,14,35,9,0xb9794b,slate);
  tower(23,26,5.98,5,20,0xb98052,slate);
  for (const x of [-17,17]) tower(x,133,5.98,5,14,0x956448,slate);
  box(0,133,13,30,6,3,cedar);
  // Finger piers and dockside cranes along the canal mouth.
  for (const x of [-78,-52,52,104]) {
    const d = 24+10*sin(x);
    deck(x,139+d/2,6,d);
    box(x,142,3,1.4,1.4,14,timber);
    box(x,148,15,1.4,16,1.4,cedar);
    box(x,155,6,.24,.24,10,timber);
  }
  // Light craft moored off the southern landing.
  for (const [x,z,r] of [[-94,159,1.1],[76,162,.87],[125,164,1.3],[-31,181,.87],[-181,39,1.26],[178,84,.71],[-63,163,.6],[43,176,.76]]) {
    lathe(x,z,0,3*r,10*r,[[-.3,.62],[1.8*r,1]],cedar);
    box(x,z,1,.5,.5,16*r,timber);
    for (const k of [-1,1]) quad(point(x,3*r,z,lime),
      point(x+k*7*r,3*r,z-2*r,k < 0 ? cedar : lime),point(x+k*5*r,15*r,z-2*r,k < 0 ? cedar : lime),point(x,15*r,z,lime));
  }
}

function dale({ ground, hall, lane, tower, box, tree, copse }) {
  copse(-142,-154,75,40,38,26);
  copse(147,-175,53,50,26,31);
  copse(-183,110,47,43,22,23);
  copse(163,132,49,35,24,17);
  // The Running bends slightly east downstream, under two arched spans.
  for (const side of [-1,1]) {
    for (let row = -4; row <= 4; row++) {
      const z = row*32;
      for (let i = 0; i < 5; i++) {
        const x = z*.064+side*(64+i*27);
        if (i+Math.abs(row)>6 || (i===1 && row===0)) continue;
        const k = 20+i*3+row*5;
        if (k%11 === 0) { tree(x,z,19,leaves[i%4]); continue; }
        if (k%13 === 0) { tower(x,z,ground(x,z),5,15,lime,brick); continue; }
        hall(x,z,ground(x,z),15+k%5,17+k%6,8+k%7,[lime,0xd0b095,0xb7a291][k%3],
          [brick,0x783e2d,0x915439][k%3],(k%4 ? PI/2 : 0)-.06,.39+.12*sin(k));
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = side*(78+27*i);
      const run = 146 - 18*i;
      lane(x-run*.064,-run,x+run*.064,run,7,stone);
      if (i === 0) for (const v of [-48,48]) lane(side*48+v*.064,v,side*159+v*.064,v,6,stone);
    }
    tower(side*91,0,ground(side*91,0),8,side > 0 ? 36 : 25,lime,brick);
    const z = side*48, y = ground(z*.064,z);
    for (let i = -18; i <= 18; i++) {
      const top = y + 2.5 + 6*cos(i*PI/36);
      const h = 2.6 + 11*(1-Math.abs(cos(i*PI/12)));
      box(3*i+z*.064,z,top-h,3.08,9,h,stone);
      for (const k of [-4,4]) box(3*i+z*.064,z+k,top-.15,3.06,1,1.15,lime);
    }
  }
}

function rivendell({ ground, box, lathe, tower, hall, tree, copse, brook }) {
  copse(-155,-129,84,77,63,32,true);
  copse(135,-142,98,73,68,36,true);
  copse(-37,-182,73,31,34,29,true);
  copse(-181,31,45,75,38,29,true);
  copse(179,31,45,68,34,25,true);
  // A tree-lined cascade from the upper valley into a reflecting pool.
  const stream = z => -45+7*sin(z*.04);
  brook(-220, 180, stream, z => 9 + 27*Math.exp(-(((z-38)/32)**2)), 0x498988, 0xb5c6a2);
  copse(-16, 178, 20, 42, 22, 19, true);
  copse(-74, 155, 20, 34, 21, 16, true);
  for (let i = 0; i < 24; i++) {
    const a = i*2.4, r = 11+i*.8;
    tree(17+r*cos(a),49+r*sin(a),14+i%12,[0xbc5f31,0xdaa733,0x8c8e35][i%3]);
  }
  // Build the house up the hillside in three stepped, colonnaded courts.
  const ivory = 0xede1c4;
  for (const [x,z,h] of [[-89,-42,26],[0,-42,20],[89,-42,14],[-89,47,16],[89,47,10]]) {
    const y = ground(x,z);
    lathe(x,z,y,38,36,[[-9,1.21,.4],[h-4,.9],[h-1,1],[h,1]],stone,12);
    lathe(x,z,y+h,34,34,[[0,1],[1.4,1]],ivory,12);
    const floor = y+h+3.35;
    if (x === 0) {
      hall(x,z,y+h+3.35,25,42,19,ivory,copper,.14,.77);
      hall(x,z+6,floor,15,47,13,ivory,copper,PI/2,.55);
      tower(x-12,z-15,floor,5,37,ivory,copper);
    } else if (z < 0) {
      hall(x,z,floor,19,43,14,ivory,copper,x < 0 ? -.53 : 1.28,.6);
      tower(x-18,z-4,floor,4,17+h*.36,ivory,copper);
    } else if (x < 0) {
      lathe(x,z,floor+8,24,24,[[0,1,.61],[4,.63],[11,.32],[24,0]],copper,12);
      for (let i = 0; i < 12; i++) {
        const a = i*PI/6;
        lathe(x+19*sin(a),z+19*cos(a),floor,1,1,[[-2,1.6],[1,1],[9,1],[11,1.7]],ivory,6);
      }
    } else {
      tower(x,z,floor,8,22,ivory,copper);
      tower(x-14,z+6,floor,4,17,ivory,copper);
    }
    for (let i = 0; i < 16; i++) {
      const a = i*PI/8, u = x + 28*sin(a), v = z + 28*cos(a);
      lathe(u,v,y+h,1,1,[[1,1.6],[3,.84],[10,.63],[12,1.9]],ivory,6);
      box(u,v,y+h+12,12,3,1.15,gilding,a);
    }
    if (z < 0) tower(x+16,z+12,y+h+3,3,15,ivory,copper);
    for (let i = 0; i < 11; i++) {
      const a = i*.58;
      const u = x+37*sin(a), v = z+36*cos(a);
      lathe(u,v,ground(u,v),7+3*sin(i),10,[[-6,1.15,.36],[h*.54,.84,.59],[h*.88,.48]],0x8f8875,6);
    }
  }
  // Raised galleries between courts with a shallow arch beneath each.
  for (const [x,z,dx,dz] of [[-89,-42,89,0],[0,-42,89,0],[-89,-42,0,89],[89,-42,0,89]]) {
    const h = z < 0 && x === -89 ? 26 : x === 0 ? 20 : 14;
    const a = ground(x,z)+h+1.5, b = ground(x+dx,z+dz)+h-(dx ? 6 : x < 0 ? 10 : 4)+1.5;
    for (let i = 0; i <= 14; i++) {
      const t = .27+i*.46/14, u = x + dx*t, v = z + dz*t;
      const top = a + (b-a)*t + 2*sin(t*PI);
      const depth = 2.2 + 9*(i/7-1)**2;
      box(u,v,top-depth,dx ? 3.25 : 8,dx ? 8 : 3.25,depth,ivory);
    }
  }
  for (let i = 0; i < 44; i++) {
    const a = i*2.4;
    tree(145*cos(a)+28*sin(i),107*sin(a)+23*cos(i),12+i%14,[0xe7a53e,0x9e4928,0xb98428,0x688041][i%4]);
  }
}

function shire({ brook, ground, tree, hall, lane, lathe, box, point, quad, copse, crop }, village) {
  // Layer the back of the Hill with pasture, mixed orchards and oaks.
  for (const [x,z,w,d,h] of [[-124,-116,66,52,22],[2,-94,63,48,26],[102,-154,71,43,19]]) {
    const y = ground(x,z);
    lathe(x,z,y,w,d,[[-11,1.36,.62],[h*.45,.84,.82],[h*.86,.47],[h,0]],0x65863d,18);
    for (let i = 0; i < 14; i++) {
      const a = i*2.4, r = .54+.23*sin(i);
      tree(x+sin(a)*w*r,z+cos(a)*d*r,14+3*cos(i),leaves[i%4],y+h*(1.15-r));
    }
  }
  copse(-189,-76,49,79,43,19);
  copse(173,-39,38,93,42,24);
  copse(-77,-184,112,43,49,26);
  copse(99,-196,126,34,38,29);
  crop(-121,49,69,33,0xb9b748);
  crop(116,59,67,42,0xc9a940);
  crop(95,-88,70,35,0xc49f48);
  const hobbiton = village === 'hobbiton';
  // Painted round doors and paired windows sit just proud of the turf.
  function disc(x,y,z,r,color) {
    const c = point(x,y,z,color);
    for (let i = 0; i < 12; i+=2) {
      const edge = j => point(x+r*cos(j*PI/6),y+r*sin(j*PI/6),z,color);
      quad(c,edge(i),edge(i+1),edge(i+2));
    }
  }
  function burrow(x,z,k,large) {
    const y = ground(x,z), w = large ? 21 : 14;
    lathe(x,z,y,w,12,[[-2,1.15,.48],[1,1,.72],[4.7,.82],[6.1,.58],[6.8,0]],leaves[k%4],16);
    box(x,z+8,y-1,w,7,5.25,lime);
    box(x,z+11.5,y+3.8,w+1,1,.56,timber);
    box(x-4,z+2,y+4,1.6,1.6,5,brick);
    box(x-4,z+2,y+8.6,2,2,.55,stone);
    disc(x,y+1.32,z+11.57,1.65,timber);
    disc(x,y+1.32,z+11.68,1.39,[0x195836,0x8c3224,0xc48c29,0x49768a][k%4]);
    disc(x,y+1.32,z+11.8,.18,gilding);
    for (const u of [-4.5,4.5]) {
      disc(x+u,y+1.85,z+11.57,1.07,timber);
      disc(x+u,y+1.85,z+11.65,.78,0xffc576);
      box(x+u,z+11.7,y+1,.14,.16,1.7,timber);
    }
    lane(x,z+11.7,x+3,z+19,2.2,0xc5a46e);
    // Two flower borders, a low flint wall and a wicker garden gate.
    for (const side of [-1,1]) {
      for (let i = 0; i < 6; i++) {
        const u = x+side*(i+4), v = z+13+.7*sin(i);
        const floor = ground(u,v);
        lathe(u,v,floor,1.1,1,[[-.4,1],[.9,.86],[1.2,0]],leaves[i%4],5);
        lathe(u,v,floor+.83,.55,.56,[[0,1],[.5,.69],[.83,0]],[0xeebe42,0xbc5c46,0xe8cda7][i%3],5);
      }
      box(x+side*7+1.5,z+16.4,y-.6,10.3,.65,1.6,stone);
      box(x+side*1.9+1.5,z+16.4,y-1,.58,.58,2.7,timber);
    }
  }
  if (hobbiton) {
    burrow(0,-37,0,true);
    tree(5,-38,22,leaves[2],ground(5,-38)+6);
    const party = ground(-21,24);
    tree(-21,24,32,0x647d30);
    for (let i = 0; i < 12; i++) {
      const a = i*2.4, r = 10+6*cos(i);
      lathe(-21+sin(a)*r,24+cos(a)*r,party+14+3*sin(i),9,8,
        [[0,.51,.4],[4,1,.84],[9,.83],[13,0]],i%2 ? 0x799234 : 0x567332,8);
    }
    for (let i = 0; i < 6; i++) {
      const u = -35+i*5, v = 8+sin(i)*2;
      box(u,v,ground(u,v)+.6,3.8,.82,.27,0xcb9755);
      for (const offset of [-1.2,1.2]) box(u+offset,v,ground(u,v)-.1,.34,.73,.8,timber);
    }
    hall(-56,60,ground(-56,60),15,22,9,lime,cedar,.24);
    lane(-56,64,44,49,5,0xb49866);
    // Follow the contour below the mill and cross on two stone arches.
    const bank = x => 84 + .13*x + 5*sin(.05*x) + 13*sin(.029*(x+52));
    brook(-216,216,bank,x => 13 + 17*Math.exp(-((x/31)**2)),0x447881,0x928450,true);
    for (let x = -216; x < 216; x+=8) {
      const width = 13 + 17*Math.exp(-((x/31)**2));
      if (Math.abs(x-44) > 14) {
        const z = bank(x)+width/2+2.3;
        lathe(x,z,ground(x,z),4.1,2.6,[[-1,1],[1.35,.71],[2.3,0]],leaves[Math.abs(x/8)%4],6);
        if (x%24 === 0) tree(x,z+4,12+3*sin(x),leaves[Math.abs(x/8)%4]);
      }
    }
    copse(-205,62,30,48,16,17);
    copse(200,131,32,47,19,18);
    copse(-87,109,41,29,15,14);
    lane(44,49,44,136,4,0xb79b66);
    lane(44,136,25,157,4,0xb79b66);
    lane(25,157,14,191,3,0xb79b66);
    copse(-1,184,19,36,13,17);
    copse(39,171,17,21,9,14);
    for (let i=-12; i<=12; i++) {
      const z = bank(44)+i, y = ground(44,z);
      const top = y + .35 + 3.7*cos(i*PI/24);
      const depth = 1.1 + 4*(1-Math.abs(sin(i*PI/9)));
      box(44,z,top-depth,6,1.06,depth,stone);
      for (const x of [41,47]) box(x,z,top-.09,.55,1.06,1,lime);
    }
    const axle = ground(-54,72)+3.7;
    box(-54,73,axle-1.15,2.3,2.8,2.3,timber);
    for (let i = 0; i < 16; i++) {
      const a = i*PI/8;
      box(-54+4*cos(a),73,axle+4*sin(a)-.53,1.3,2,1.05,timber);
      quad(point(-54+cos(a),axle+sin(a),74,cedar),point(-54+4*cos(a),axle+4*sin(a),74,cedar),
        point(-54+4*cos(a+.13),axle+4*sin(a+.13),74,cedar),point(-54+cos(a+.13),axle+sin(a+.13),74,cedar));
    }
  } else {
    hall(0,-25,ground(0,-25),17,40,6,lime,0xa0743f,PI/2,.36);
    hall(12,-18,ground(12,-18),12,24,6,lime,0xa0743f,0,.42);
    lane(-141,38,138,39,6,0xba9c6a);
    lane(0,-10,0,39,5,0xba9c6a);
    for (let i = -2; i <= 2; i++) {
      const z = 62+6*cos(i*2);
      hall(i*30,z,ground(i*30,z),13,19,6,lime,i%2 ? cedar : slate,.23*i);
      tree(i*30+13,z+5,14+3*sin(i),leaves[(i+3)%4]);
      lane(i*30,39,i*30,z,2.5,0xb79564);
    }
    copse(-127,114,46,36,24,16);
    copse(163,119,50,28,16,15);
    for (let i = 0; i < 22; i++) {
      const x = 4 + 64*cos(i*PI/11), z = 123 + 30*sin(i*PI/11);
      tree(x,z,9+3*cos(i),leaves[i%4]);
    }
    for (let x = -55; x < 57; x+=4) {
      const d = Math.sqrt(1-(x/58)**2)*49;
      lane(x,123-d/2,x,123+d/2,4.1,0x507e83,.28);
    }
  }
  for (const k of [-1,1]) {
    for (let i = 0; i < 4; i++) {
      const x = k*(40+i*32), z = -34+27*sin(i*2+k);
      burrow(x,z,i+2+k,false);
      tree(x+k*13,z-11,13+2*i,leaves[i]);
      lane(x+3,z+19,k*(8+i*32)+3,(i ? -34+27*sin((i-1)*2+k) : -37)+19,3.5,0xb79b66);
    }
    for (let i = 0; i < 14; i++) {
      const x = k*(48+i*6), z = 22+3*sin(i*.2);
      lathe(x,z,ground(x,z),4,2,[[-1,1,.45],[1.5,.9],[2.4,0]],leaves[i%4],6);
    }
  }
  lane(3,-18,44,49,4,0xb79b66);
}

const builders = { hobbiton: shire, bywater: shire, bree, rivendell, dale, esgaroth: lakeTown };
const sites = [...places, ...extraPlaces].filter(site => Object.hasOwn(builders,site.id));

export function createSettlements(scene, units = 1, terrain = sample) {
  const loaded = new Map();
  const material = new THREE.MeshStandardMaterial({vertexColors:true, flatShading:true, roughness:.91, side:THREE.DoubleSide});
  return {
    update(x,z,range) {
      for (const site of sites) {
        const distance = hypot(x - site.x * units, z - site.z * units);
        const visible = units === 1 ? range < 8 && distance < .35 + 1.8*range
          : distance < 5700 && range < 4800;
        let mesh = loaded.get(site);
        if (visible && !mesh) {
          mesh = miniature(site, builders[site.id], material, units, terrain);
          loaded.set(site,mesh);
          scene.add(mesh);
        }
        if (mesh) mesh.visible = visible;
      }
    },
    dispose() {
      for (const mesh of loaded.values()) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      loaded.clear();
      material.dispose();
    },
  };
}
