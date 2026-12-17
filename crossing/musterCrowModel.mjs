// The ground critter is sculpted with its primaries folded against its ribs.
// A separate flight model keeps its spread, overlapping vanes visible in chase.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { sin, cos, PI } = Math;
const { lerp, smoothstep, damp } = THREE.MathUtils;

// Elliptical stations, beak to tail. Local -Z is forward, metres throughout.
function loft(rows, sides = 24) {
  const p = [], indices = [];
  for (const [z, y, width, height] of rows) {
    const base = p.length / 3;
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * PI / sides;
      p.push(width * cos(a), y + height * sin(a), z);
      if (!base) continue;
      const b = base + i, c = base + (i + 1) % sides;
      indices.push(b - sides, c - sides, b, c - sides, c, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// One mesh per fan. Each vane has a cambered section, raised rachis and
// tapered, rounded tip. Cross sections are rigid, the quill flexes with load.
function fan(feathers, material) {
  const indices = [], colors = [];
  const segments = 9, across = [-1, -.53, -.035, .035, .53, 1];
  const columns = across.length;
  for (let i = 0; i < feathers.length; ++i) {
    const color = new THREE.Color(feathers[i].color);
    for (let j = 0; j <= segments; ++j) {
      for (let k = 0; k < columns; ++k) {
        const b = colors.length / 3;
        const light = (Math.abs(across[k]) < .05 ? 1.64 : 1 - .4 * Math.abs(across[k])) * (1 - .22 * j / segments);
        colors.push(color.r * light, color.g * light, color.b * light);
        if (j && k) indices.push(b - columns - 1, b - columns, b, b - columns - 1, b, b - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(colors.length), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', position);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo, material);
  // Bending and folding change the bounds every frame.
  mesh.frustumCulled = false;
  function pose(place) {
    let v = 0;
    for (const feather of feathers) {
      place(feather);
      const { x, y, z, dx, dy, dz, width, flex, curl } = feather;
      const inv = 1 / Math.hypot(dx, dz);
      for (let j = 0; j <= segments; ++j) {
        const u = j / segments;
        const span = width * (.55 + .45 * sin(u * PI)) * (1 - .96 * smoothstep(u, .78, 1));
        const shaft = curl * u * (1 - u);
        for (const k of across) {
          const r = shaft + span * k;
          position.setXYZ(v++, x + u * dx + r * dz * inv,
            y + u * dy + flex * u * u + span * .21 * (1 - Math.abs(k)),
            z + u * dz - r * dx * inv);
        }
      }
    }
    position.needsUpdate = true;
    geo.computeVertexNormals();
  }
  return { mesh, pose };
}

// Break up the long highlight on the back. Adjacent rows of small contour
// feathers overlap, following the changing elliptical section of the mantle.
function coverts(stations, material) {
  const feathers = [];
  for (let i = 1; i < stations.length - 2; ++i) {
    const [z, y, w, h] = stations[i], [nextZ, nextY, nextW, nextH] = stations[i + 1];
    for (let j = -6; j <= 6; ++j) {
      const a = (j + (i % 2 - .5) * .4) * .182;
      const length = 1.25 + .09 * cos(j * 2.1 + i);
      feathers.push({
        color: [0x1e2736, 0x212b3a, 0x202935][(j + i + 6) % 3],
        x: w * sin(a), y: y + h * cos(a) - .005, z,
        dx: (nextW - w) * sin(a) * length,
        dy: (nextY - y + (nextH - h) * cos(a)) * length + .021,
        dz: (nextZ - z) * length,
        width: w * .125, flex: -.01, curl: .007 * sin(a),
      });
    }
  }
  const back = fan(feathers, material);
  back.pose(() => {});
  return back.mesh;
}

function makeWing(side, material) {
  const feathers = [];
  // Secondaries along the arm, then ten splayed primaries on the hand.
  const tips = [
    [.080,.111], [.105,.119], [.132,.126], [.160,.130], [.186,.133],
    [.214,.134], [.242,.133], [.270,.132], [.298,.129], [.326,.124],
    [.354,.118], [.384,.113], [.411,.107], [.440,.101], [.467,.095],
    [.492,.086], [.521,.074], [.555,.059], [.590,.042], [.625,.019],
    [.646,-.013], [.650,-.053], [.630,-.098], [.589,-.135], [.532,-.154],
  ];
  for (let row = 0; row < 3; row++) {
    tips.forEach(([tipX, tipZ], i) => {
      const t = i / (tips.length - 1);
      const x = .028 + .294 * t;
      const z = -.077 + .022 * sin(t * PI * 1.7) - .029 * t;
      const reach = [1, .61, .38][row];
      feathers.push({
        color: [[0x222839, 0x1e2432], [0x263244, 0x243042], [0x29354b, 0x2b394a]][row][i % 2],
        x, y: row * .006 + .0014 * i, z: z - row * .012,
        dx: (tipX - x) * reach, dz: (tipZ - z) * reach + row * .006,
        width: .028 + .006 * t, curl: -.021 * t, t, reach,
      });
    });
  }
  const wing = fan(feathers, material);
  wing.mesh.scale.x = side;
  function move({ phase, flap, bank, brake }, fold, clock) {
    // Rotation at the shoulder leads the wrist. On recovery, the hand
    // droops and sweeps back, reducing the loaded area of the upstroke.
    const lift = sin(phase), lag = sin(phase - .82);
    const glide = (1 - flap) * (1 - fold);
    const drift = .038 * sin(clock * 2.6 + side * .64) + .018 * sin(clock * 4.9);
    const elbow = .11 + drift * glide + (.89 * lift + .11) * flap + .26 * brake - side * bank * .12;
    const sweep = 1.13 * fold + .23 * flap * Math.max(0, cos(phase)) - .12 * brake;
    wing.mesh.rotation.set(.06 + brake * .38, -side * sweep, side * elbow * (1 - fold), 'YZX');
    wing.mesh.scale.x = side * (1 - .58 * fold);
    wing.pose(f => {
      f.dy = f.reach * (.32 * (lag - lift) * flap * f.t ** 3 - .024 * f.t + .04 * fold);
      const ripple = .008 * glide * sin(clock * 12 - f.t * 6 + side * .45);
      f.flex = f.reach * (ripple + .044 * f.t * (1 - fold) - .055 * f.t * flap * cos(phase - .4) - .015);
    });
  }
  return { mesh: wing.mesh, move };
}

export function createCrowModel() {
  const root = new THREE.Group();
  root.name = 'Crow';
  const mantle = new THREE.MeshStandardNodeMaterial({ color: 0x202737, roughness: .52, metalness: .12 });
  const bill = new THREE.MeshStandardNodeMaterial({ color: 0x161821, roughness: .34 });
  const iris = new THREE.MeshStandardNodeMaterial({ color: 0x100d09, roughness: .08 });
  const plumage = new THREE.MeshStandardNodeMaterial({
    vertexColors: true, roughness: .37, metalness: .28, side: THREE.DoubleSide,
  });
  function part(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  const stations = [
    [-.176,.027,0,0], [-.155,.024,.046,.045], [-.111,.007,.066,.069],
    [-.067,0,.082,.081], [-.018,0,.085,.082], [.046,.005,.074,.063],
    [.104,.008,.056,.043], [.155,.004,.029,.023], [.173,.004,0,0],
  ];
  const body = part(root, loft(stations), mantle);
  body.add(coverts(stations, plumage));
  const head = part(body, loft([
    [-.112,.008,0,0], [-.101,.012,.036,.036], [-.074,.017,.051,.05],
    [-.045,.017,.052,.054], [-.020,.007,.048,.051], [.024,-.013,.044,.042], [.049,-.024,0,0],
  ]), mantle, 0, .022, -.119);
  part(head, loft([
    [-.185,-.009,0,0], [-.174,-.001,.005,.006], [-.157,.005,.011,.01],
    [-.116,.01,.022,.018], [-.084,.008,.029,.022],
  ]), bill);
  const legs = new THREE.Group();
  body.add(legs);
  for (const side of [-1, 1]) {
    part(head, new THREE.SphereGeometry(.008, 12, 10), iris, side * .044, .021, -.084);
    part(legs, new THREE.CylinderGeometry(.007, .005, .097, 7), bill, side * .032, -.106, .026).rotation.x = -.21;
    for (let i = -1; i <= 1; i++) {
      const claw = part(legs, new THREE.SphereGeometry(1, 8, 6), bill, side * .032 + i * .009, -.155, .017);
      claw.scale.set(.003, .004, .031);
      claw.rotation.y = -.41 * i;
    }
  }
  const left = makeWing(-1, plumage), right = makeWing(1, plumage);
  const tail = fan(Array.from({ length: 12 }, (_, i) => ({
    color: i % 2 ? 0x1c2232 : 0x242c40, width: .02, t: (i - 5.5) / 5.5,
  })), plumage);
  root.add(left.mesh, right.mesh, tail.mesh);
  root.traverse(part => { if (part.isMesh) part.castShadow = true; });
  tail.mesh.position.z = .084;
  let fold = 0, stand = 0, clock = 0;
  function pose(state, dt) {
    clock += dt;
    stand = dt ? damp(stand, state.perched ? 1 : 0, 12, dt) : Number(state.perched);
    fold = dt ? damp(fold, state.perched ? 1 : state.tuck * .92, 14, dt) : stand;
    root.position.set(state.x, state.y, state.z);
    root.rotation.set(state.pitch, -state.yaw, -state.bank, 'YXZ');
    body.rotation.x = stand * .47;
    legs.rotation.x = lerp(-1.46, -.47, stand);
    head.rotation.set(-state.pitch * .62 - stand * .32,
      -state.bank * .34 + stand * .49 * Math.tanh(3 * sin(clock * 1.4)), state.bank * .8);
    left.move(state, fold, clock);
    right.move(state, fold, clock);
    tail.mesh.rotation.set(-.45 * state.brake + .38 * stand, state.bank * .25 + .029 * sin(clock * 3.1), state.bank * .24);
    tail.pose(f => {
      const spread = .39 + .49 * state.brake + .13 * Math.abs(state.bank) - .20 * fold;
      f.x = f.t * .036;
      f.y = .01 - f.t ** 2 * .009;
      f.z = 0;
      f.dx = .21 * sin(f.t * spread);
      f.dz = .21 * cos(f.t * spread);
      f.dy = -.012;
      f.flex = .015 - .015 * state.flap * sin(state.phase - .83);
      f.curl = .008 * f.t;
    });
  }
  function dispose() {
    root.removeFromParent();
    root.traverse(o => o.geometry?.dispose());
    for (const mat of [mantle, bill, iris, plumage]) mat.dispose();
  }
  return { root, pose, dispose };
}
