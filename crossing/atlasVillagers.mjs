// Town-local metres. Pedestrians keep to the two sides of each lane and
// round the ends in a semicircle. The same loop works at both world scales.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

import { woodlandTrail } from './atlasForestGate.mjs';
import { hamletRoutes } from './atlasHamlets.mjs';
import { havenPlans } from './atlasHavens.mjs';
import { gondorBearings, pelargirPiers } from './atlasGondor.mjs';

const {sin, cos, hypot, abs, PI, floor, max, min} = Math;
const tau = PI * 2;
const roads = {
  ...hamletRoutes,
  'forest-gate': [[3,.38,woodlandTrail]],
  crossroads: [[3,.49,[[0,7],[.05,15],[.71,25],[1.85,34],[3.7,45]]]],
  dunharrow: localPaths(-135, [
    [11,.77,[[0,31],[0,17],[0,0],[0,-7]]],
    [19,.66,[[-55,4],[-20,4],[0,4],[30,4],[55,4]]],
  ]),
  'beorns-house': [[2,.5,[[0,10.5],[2.53,17],[3.04,24],[1.52,30],[-.91,36]]]],
  hobbiton: [
    [11, .52, [[-94,-5],[-78,-12],[-60,-26],[-47,-25],[-34,-19],[-16,-15],[3,-8],[13,-11],[23,-22],[44,-38],[60,-34],[81,-22]]],
    [6, .46, [[-3,-63],[-14,-61],[-28,-55],[-32,-51],[-30,-47],[-17,-43],[-1,-36],[18,-32],[34,-36]]],
    [7, .63, [[-76,30],[-48,23],[-22,24],[2,18],[25,31],[45,44]]],
    [3, .48, [[5,-5],[8,1],[4,15]]],
  ],
  bywater: [
    [17, .96, [[-112,18],[-65,20],[-8,12],[27,15],[72,43],[139,27],[167,38]]],
    [4, .57, [[-84,-20],[-66,-4],[-65,16]]],
    [3, .48, [[115,-29],[107,-8],[119,6]]],
    [2, .54, [[-7,2],[-6,6],[-7,10]]],
  ],
  bree: [
    [21, 1.35, [[-128,8.93],[0,0],[128,-7.58]]],
    [13, 1.65, [[-22.47,-90],[0,0],[17,90]]],
    [5, .59, [[9,15.28],[36,13.12]]],
    [4, .48, [[10,26.2],[37,24.04]]],
  ],
  lindon: [[10,1.3,[[0,90],[0,37],[0,11]]]],
  'cerin-amroth': [[4,.4,[[0,71],[-2,56],[1.8,39],[-2,23],[1,13]]]],
  'thranduils-halls': [[7,.65,[[0,54],[0,5]]]],
  'caras-galadhon': [
    [5,.4,[[-54.2,-17],[-54.8,19]]],
    [5,.41,[[49,-36],[55,11]]],
  ],
  rivendell: [
    [6,.74,[[-70,-9.33],[-27,-23.67]]],
    [4,.61,[[67,-18.59],[94,-5.46]]],
    [3,.49,[[-90.8,18],[-90.1,54]]],
    [5,.65,[[-62,69.32],[1,58.68]]],
    [3,.51,[[114,21],[109,46]]],
    [3,.56,[[57,63.67],[78,68.33]]],
    [7,.58,[[24,44],[31,40],[39,45],[39,53],[32,58],[24,54]]],
  ],
  esgaroth: [
    [6,.51,[[-28,2.29],[28,2.29]]],
    [4,.48,[[30,-21],[30,-5],[29,2]]],
    [4,.56,[[-31,-21],[-30,-6],[-30,1]]],
    [3,.44,[[-32,6],[-33,18],[-33,25]]],
    [3,.44,[[26,6],[26,23]]],
    ...[-112.5,-62.5,87.5].map(z=>[3,.48,[[-8,z],[8,z]]]),
  ],
};

function localPaths(degrees, routes) {
  const a = degrees*PI/180, c = cos(a), s = sin(a);
  return routes.map(([count,r,points]) => [count,r,points.map(([x,z])=>[x*c+z*s,z*c-x*s])]);
}

// Stay inland of the bollards on the curved stone frontage. Keep the
// shipyard, the instruments in Forlond and every pier free of walkers.
for (const [id,[bearing,,bend]] of Object.entries(havenPlans)) {
  if (id==='lond-daer') continue; // deserted ruins
  const front = (x,d)=>[x,6+bend*x*x-d];
  const edge = id==='forlond' ? 37 : id==='harlond-lindon' ? 17 : id==='grey-havens' ? 92 : 134;
  const strip = (from,to,depth) => {
    const n = Math.ceil(abs(to-from)/7);
    return Array.from({length:n+1},(_,i)=>front(from+(to-from)*i/n,depth));
  };
  const routes = [
    [Math.ceil(edge/6),.69,strip(-edge,edge,4.4)],
    [6,.89,[front(0,10),front(0,56)]],
  ];
  for (const side of [-1,1]) {
    if (edge<80) {
      routes.push([6,.72,strip(side*85,side*130,4.4)]);
    } else {
      const x = 46*side;
      routes.push([4,.63,[front(x,9),front(x,28)]]);
    }
  }
  roads[id] = localPaths(bearing,routes);
}

// The bridge must follow the river width of the active projection.
// The other paths run along dry terraces and landward of the cargo.
function gondorRoutes(id,units) {
  const compressed = units!==1;
  let routes;
  if (id==='dol-amroth') {
    routes = [
      // The seaward walk runs between the trees at z=21 and the lip
      // of the lower court at 25.5. Turn before the stair and crags.
      [9,.64,[[-69,23.5],[-10,23.5]]], [9,.64,[[10,23.5],[69,23.5]]],
      [6,.85,[[-76,-6],[49,-6]]], [6,.8,[[-57,-42],[9,-42]]],
    ];
  } else if (id==='harlond' || id==='pelargir') {
    const end = id==='harlond' ? 104 : 153;
    routes = [
      // Keep the harbour lane inside the crane footings at z=9.
      [21,.58,[[-104,5.53],[end,5.53]]],
      [5,.72,[[6,2],[6,-11]]],
      [10,.74,[[-end,-40],[end,-40]]],
    ];
    if (id==='pelargir') {
      routes[0][0] = 35;
      for (const {x,length} of pelargirPiers) {
        routes.push([5,.47,[[x-1.37,22],[x-1.37,12+length-2.5]]]);
      }
    }
  } else if (id==='edhellond') {
    const bank = compressed ? 13:68;
    routes = [[12,.81,[[-88,-bank-3],[88,-bank-3]]],
      [8,.66,[[-76,-bank-23],[76,-bank-23]]]];
  } else if (id==='cair-andros') {
    routes = [
      [8,.93,[[49,0],[131,0]]], [6,.83,[[-132,0],[-82,0]]],
      [5,.57,[[13,-16],[13,16]]],
    ];
  } else {
    const bank = id==='ethring' ? (compressed ? 16:69) : (compressed ? 9:36);
    routes = [[Math.ceil(bank/5),.87,[[0,1-bank],[0,bank-1]]]];
    for (const side of [-1,1]) {
      // Ethring's gate towers flare out below the first storey.
      const z = side*(bank+2.62);
      routes.push([14,.58,[[-106,z],[104,z]]]);
    }
  }
  return localPaths(gondorBearings[id],routes);
}

function daleRoutes(units) {
  const bank = units === 1 ? 41 : 9;
  const toTown = (u,v) => {
    u += .04 * abs(v);
    return [u*cos(.134)+v*sin(.134),v*cos(.134)-u*sin(.134)];
  };
  const paths = [-101,0,101].map(v => [
    v ? (units===1 ? 8 : 4) : (units===1 ? 14 : 6), v ? .82 : 1.36,
    [toTown(-bank-3,v),toTown(bank+3,v)],
  ]);
  for (const side of [-1,1]) {
    for (const v of [-1,1]) {
      const u = side*(bank+2.6);
      paths.push([7,.54,[toTown(u,6*v),toTown(u,95*v)]]);
    }
    const u = side*(bank+24);
    paths.push([5,.84,[toTown(u,7),toTown(u,47)]]);
  }
  return paths;
}

// The stone paving in Bree and the dirt tracks in the Shire are laid
// above their ground meshes. The other sites supply their actual decks.
function pavement(id,x,z) {
  if (id==='hobbiton' || id==='bywater' || Object.hasOwn(hamletRoutes,id)) return .13;
  if (id==='forest-gate') return .048;
  if (id==='cerin-amroth') return .19;
  if (id!=='bree') return 0;
  if (x>6 && z>8) return .13;
  return (x>=-51 && x<=34 && abs(z)<4.6) || (z>=-26 && z<=34 && abs(x)<5) ? .33 : .27;
}

function lane([count,r,nodes], site, small) {
  const spine = new THREE.CatmullRomCurve3(nodes.map(([x,z])=>new THREE.Vector3(x,0,z)));
  const edge = [], back = [], ends = [];
  const steps = Math.ceil(spine.getLength()/1.8);
  for (let i=0; i<=steps; i++) {
    const t = i/steps, here = spine.getPoint(t), dir = spine.getTangent(t);
    const normal = new THREE.Vector3(dir.z,0,-dir.x);
    edge.push(here.clone().addScaledVector(normal,r));
    back.push(here.clone().addScaledVector(normal,-r));
    if (i===0 || i===steps) {
      const turn = [], side = i ? 1 : -1;
      for (let j=1; j<6; j++) {
        const angle = PI*j/6;
        turn.push(here.clone().addScaledVector(normal,side*r*cos(angle)).addScaledVector(dir,side*r*sin(angle)));
      }
      ends.push(turn);
    }
  }
  const path = new THREE.CatmullRomCurve3([...edge,...ends[1],...back.reverse(),...ends[0]],true);
  // Bake the survey once. In particular, Rivendell's triangle lookup
  // and Lake-town's deck tests never run inside the animation loop.
  path.arcLengthDivisions = Math.ceil(path.getLength()*3);
  path.updateArcLengths();
  const length = path.getLength(), n = Math.ceil(length/.25);
  const points = path.getSpacedPoints(n);
  for (const p of points) {
    p.y = site.floorAt(p.x,p.z) + pavement(site.id,p.x,p.z);
    if (!Number.isFinite(p.y) || (site.id==='esgaroth' && p.y<3)) return null;
  }
  const speed = (small ? .93 : 1.34) * (.91+.14*sin(nodes[0][0]));
  return {points,count,speed,length,n};
}

// One bevelled, tapered profile for every segment, including the wrapped
// woollen skirts. A town shares one instanced draw across all its people.
function profile() {
  const contour = [[.001,-.5],[.88,-.48],[1,-.27],[.87,.28],[.61,.46],[.001,.5]];
  return new THREE.LatheGeometry(contour.map(([x,y])=>new THREE.Vector2(x,y)),8);
}

const skin = [0xd6a274,0xab6947,0xe6b487,0x915737,0xb97e59];
const hair = [0x302420,0x503125,0x8b5e36,0xa98250,0x766458];
const wool = [0x566145,0x724735,0x6f3531,0x2b4948,0x93704a,0x425365,0x957e59,0x503e4a];
const silk = [0x9cac9a,0x64777b,0xb4996e,0xc5bbaa,0x556a60];
const shireCloth = [0x9c673c,0x46684a,0xb78539,0x70412f,0x7b3b31,0x345453];
const gondorCloth = [0x344153,0x5c7884,0x58636b,0x356359,0xb6aa8d,0x483e39];
const southCloth = [0x984530,0xac863a,0xcaa877,0x383444,0x7b3a47];
const belt = 0x432d24, boot = 0x382b24;

function population(site, units, geometry, material) {
  const {id} = site;
  const small = id==='hobbiton' || id==='bywater' ||
    (Object.hasOwn(hamletRoutes,id) && id!=='archet' && id!=='combe');
  const tall = ['rivendell','lindon','cerin-amroth','thranduils-halls','caras-galadhon',
    'grey-havens','forlond','harlond-lindon'].includes(id);
  const gondor = Object.hasOwn(gondorBearings,id);
  const cloth = small ? shireCloth : tall ? silk : gondor ? gondorCloth :
    id.includes('umbar') || id==='dorwinion' ? southCloth : wool;
  const routes = id==='dale' ? daleRoutes(units) : gondor ? gondorRoutes(id,units) : roads[id];
  const walkers = [];
  let seed = 1047;
  for (const ch of id) seed = Math.imul(31,seed)+ch.charCodeAt(0);
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pick = choices => choices[floor(rand()*choices.length)];
  for (const route of routes) {
    const path = lane(route,site,small);
    if (!path) continue;
    for (let i=0; i<path.count; i++) {
      const scale = (small ? .61 : tall ? 1.08 : 1)*(.94+.12*rand());
      walkers.push({
        path, offset: (i+.16+.68*rand())/path.count*path.length,
        scale, small, tall, stride: (.65+.11*rand())*scale,
        skin: pick(skin), hair: pick(hair), coat: pick(cloth), hood: pick(cloth),
        gown: tall || rand()<.27, pack: !tall && rand()<.39, cap: !tall && rand()<.41,
      });
    }
  }
  const mesh = new THREE.InstancedMesh(geometry,material,walkers.length*32);
  mesh.name = 'Villagers · '+site.id;
  mesh.position.copy(site.mesh.position);
  mesh.scale.setScalar(units===1 ? .001 : 1);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return {mesh, walkers, anchor:site.mesh};
}

export function createVillagers(scene,units=1) {
  const towns = new Map(), metre = units===1 ? .001 : 1;
  const motion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const geometry = profile(), material = new THREE.MeshStandardMaterial({roughness:.91});
  const tint = new THREE.Color(), matrix = new THREE.Matrix4();
  let elapsed = 0;
  function animate(town) {
    const {mesh,walkers} = town;
    let index = 0;
    for (const w of walkers) {
      const {points,speed,length,n} = w.path;
      const distance = w.offset + elapsed*speed;
      const f = distance%length*n/length, i = floor(f), a = points[i], b = points[i+1];
      const x = a.x+(b.x-a.x)*(f-i), y = a.y+(b.y-a.y)*(f-i), z = a.z+(b.z-a.z)*(f-i);
      const run = hypot(b.x-a.x,b.z-a.z), c = (b.z-a.z)/run, s = (b.x-a.x)/run;
      const grade = (b.y-a.y)/run;
      const k = w.scale, broad = w.small ? 1.27 : 1;
      // Local +Z is forward. Each pair of endpoints defines a bone in
      // the sagittal plane, with two radii perpendicular to that bone.
      function part(u,base,v,top,end,rx,rz,color) {
        const dy = (top-base)*k, dz = (end-v)*k;
        const ratio = rz*k/hypot(dy,dz);
        const side = u*k, fore = (v+end)*.5*k;
        matrix.set(
          c*rx*k,s*dz,s*dy*ratio,x+c*side+s*fore,
          0,dy,-dz*ratio,y+(base+top)*.5*k,
          -s*rx*k,c*dz,c*dy*ratio,z-s*side+c*fore,
          0,0,0,1
        );
        mesh.setMatrixAt(index,matrix);
        if (!town.painted) mesh.setColorAt(index,tint.setHex(color));
        index++;
      }
      const stride = w.stride/k;
      const phase = distance/w.stride*.5;
      const swing = cos(tau*phase);
      const hip = .883 - .022*cos(2*tau*phase);
      for (let side=-1; side<=1; side+=2) {
        // A foot stands still for half a gait cycle. The forward swing
        // rises clear of the paving, with the knee preceding the heel.
        const t = (phase+(side>0 ? .5 : 0))%1;
        const air = max(0,-sin(t*tau));
        const heel = stride*(.5-2*t+(t>.5 ? 1+cos(t*tau) : 0));
        const foot = .085 + grade*heel + .13*air;
        const knee = heel*.46+.065+.16*air;
        const leg = side*.106*broad;
        part(leg,.44+foot*.5,knee,hip+.055,0,.107,.112,0x504239);
        part(leg,foot,heel,.5+foot*.5,knee,.083,.085,boot);
        part(leg,foot-.084,heel+.055,foot+.062,heel+.04,.09,.169,w.small ? w.skin : boot);
        const arm = side*.238*broad, elbow = side*.151*swing-.05;
        const hand = elbow*1.84+.19, lift = .068*abs(swing);
        part(arm,hip+.19,elbow,hip+.57,.01,.099,.1,w.coat);
        part(arm,hip-.033+lift,hand,hip+.257,elbow,.081,.08,w.coat);
        part(arm,hip-.128+lift,hand,hip+.012+lift,hand,.052,.064,w.skin);
      }
      const flutter = sin(phase*tau+.4);
      part(0,w.gown ? .18 : hip-.21,-.04,hip+.21,0,(w.gown ? .37 : .279)*broad,w.gown ? .36 : .212,w.coat);
      part(0,hip-.012,0,hip+.586,.042,.245*broad,.17*broad,w.coat);
      part(0,hip+.072,0,hip+.156,.009,.255*broad,.184*broad,belt);
      part(0,hip+.41,.014,hip+.588,.027,.267*broad,.178*broad,w.hood);
      part(.034*flutter,w.gown ? .21 : .46,-.36-.073*flutter,hip+.565,-.09,.333*broad,.101,w.hood);
      part(0,hip+.498,.04,hip+.683,.055,.097,.09,w.skin);
      const head = w.small ? .164 : .134;
      part(0,hip+.601,.07,hip+.873,.058,head,.133,w.skin);
      part(0,hip+(w.tall ? .43 : .67),-.013,hip+.901,.04,head*1.11,.144,w.hair);
      part(0,hip+.675,.189,hip+.762,.171,.029,.032,w.skin);
      if (w.cap) {
        part(0,hip+.804,.066,hip+.864,.064,.202,.214,w.hood);
        part(0,hip+.834,.048,hip+.982,-.006,.162,.149,w.hood);
      }
      if (w.pack) {
        part(0,hip+.035,-.308,hip+.482,-.219,.211,.136,0x765035);
        part(0,hip+.329,-.299,hip+.445,-.284,.254,.114,0xa38762);
      }
    }
    mesh.count = index;
    mesh.instanceMatrix.needsUpdate = true;
    if (!town.painted && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    town.painted = true;
  }
  function release(id) {
    const {mesh} = towns.get(id);
    mesh.removeFromParent();
    mesh.dispose();
    towns.delete(id);
  }
  return {
    update(camera,dt,sites) {
      if (!motion?.matches && Number.isFinite(dt)) elapsed += max(0,min(dt,.1));
      for (const [id,town] of towns) {
        if (!sites.some(site=>site.mesh===town.anchor)) release(id);
        else town.mesh.visible = false;
      }
      if (!camera) return;
      for (const site of sites) {
        if ((!Object.hasOwn(roads,site.id) && !Object.hasOwn(gondorBearings,site.id) && site.id!=='dale') || !site.floorAt ||
            camera.position.distanceTo(site.mesh.position) > 800*metre) continue;
        let town = towns.get(site.id);
        if (!town) {
          town = population(site, units, geometry, material);
          scene.add(town.mesh);
          towns.set(site.id,town);
        }
        town.mesh.visible = true;
        if (!town.painted || !motion?.matches) animate(town);
      }
    },
    dispose() {
      for (const id of towns.keys()) release(id);
      geometry.dispose();
      material.dispose();
    },
  };
}
