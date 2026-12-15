// Exterior stonework in metres, in the decoded model's coordinate system.
// The two GLB meshes have quantized local transforms and no texture coordinates.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

function exteriorStone(albedo, relief, { sunDirU, nightU }) {
  const { abs, cameraPosition, clamp, dot, float, mix, normalWorld, normalize,
    positionWorld: p, pow, smoothstep, texture, vec2, vec3 } = THREE.TSL;
  // Project along the two diagonal walls. Broad relief from the same stone
  // map offsets the grain so the courses don't tile in a grid up the shafts.
  const n = normalWorld;
  const bedUV = vec2(p.x.add(p.z.mul(.39)), p.y.sub(p.x.mul(.32))).mul(.041);
  const bed = texture(relief, bedUV).rg.sub(.5);
  const a = vec2(p.x.sub(p.z).mul(.71), p.y.add(p.z.mul(.13))).mul(.078).add(bed.mul(.24));
  const b = vec2(p.x.add(p.z).mul(.71), p.y.sub(p.z.mul(.13))).mul(.078).add(bed.mul(.24));
  const side = smoothstep(-.22, .22, n.x.mul(n.z));
  const stone = mix(texture(albedo, b).g, texture(albedo, a).g, side);
  const grain = mix(texture(relief, b).rg, texture(relief, a).rg, side).sub(.5);
  const chips = grain.mul(.98).add(bed.mul(.69));
  const N = normalize(n.add(vec3(chips.x.mul(n.z), chips.y, chips.x.mul(n.x).negate())));
  const V = normalize(cameraPosition.sub(p));
  const facing = clamp(dot(N, V), 0, 1);
  const grazing = pow(float(1).sub(facing), 3);
  const reflection = N.mul(facing.mul(2)).sub(V);

  // The paired piers turn at x = +/-9 m. Sun reaches the east exterior
  // and slips across the inner west return above the balcony. The opposite
  // return and the deep soffit only catch the blue overcast.
  const east = smoothstep(8.86, 9.67, p.x.add(bed.x.mul(.54)));
  const west = smoothstep(-10.1, -3.3, p.x).mul(float(1).sub(smoothstep(-3.1, -.8, p.x)));
  const height = smoothstep(10, 30, p.y);
  const gap = smoothstep(24, 40, p.y.add(p.x.mul(1.04)).add(5));
  const ambient = smoothstep(1.5, 12.5, abs(p.x));
  const sky = smoothstep(-.42, .55, N.y);
  const key = normalize(vec3(sunDirU.x.negate().add(.52), .45, sunDirU.z.negate().mul(.59)));
  const light = clamp(dot(key, N), 0, 1);
  const glint = pow(clamp(dot(key, reflection), .0001, 1), 11);
  const vein = clamp(stone.mul(1.14).add(.89).add(chips.y.mul(.76)), .72, 1.14);
  const base = vec3(.004, .006, .009).add(vec3(.009, .025, .048).mul(stone));
  const blue = vec3(.032, .084, .138).mul(sky.mul(.16).add(grazing.mul(.37)))
    .mul(ambient.mul(.78).add(.22)).mul(height.mul(.72).add(.28));
  const beam = east.mul(height.mul(.87).add(.13)).add(west.mul(gap).mul(.54));
  const pale = vec3(.82, .765, .72).mul(light.mul(.85).add(glint.mul(.23)).add(.045));
  const daylight = float(1).sub(nightU.mul(.88));
  return base.add(blue.add(pale.mul(beam)).mul(vein)).mul(daylight);
}

function facadeGeometry() {
  const positions = [], exposure = [];
  function tri(a, b, c, sky) {
    positions.push(...a, ...b, ...c);
    exposure.push(sky, sky, sky);
  }
  function quad(a, b, c, d, sky = 1) {
    tri(a, b, c, sky);
    tri(a, c, d, sky);
  }
  // Sweep a broken cross-section through successive horizontal stations.
  // Sky access is baked per facet, so the undercuts stay dark at a distance.
  function sweep(rows, tones) {
    for (let r = 1; r < rows.length; r++) {
      const lo = rows[r - 1], hi = rows[r];
      for (let j = 1; j < lo.length; j++) {
        quad(lo[j - 1], lo[j], hi[j], hi[j - 1], tones[j - 1]);
      }
    }
  }

  // The forward arris of each wing is at (+/-9, 26.2). Follow both
  // returns at 45 degrees, measuring u along the wall and d out of it.
  for (const sign of [-1, 1]) for (const face of [-1, 1]) {
    const at = (u, y, d) => [
      sign * (9 + face * (u + d) * Math.SQRT1_2), y, 26.2 + (d - u) * Math.SQRT1_2,
    ];
    const count = face > 0 ? 5 : 3;
    const span = count * 2.1;
    function cornice(profile) {
      const rows = [-1, 1].map(end => profile.map(([y, d]) => at(end < 0 ? -d : span, y, d)));
      sweep(rows, profile.map(row => row[2]));
      // Close the end where the moulding steps back into the wing.
      const end = rows[1];
      const back = at(span, (profile[0][0] + profile.at(-1)[0]) * .5, -.61);
      for (let j = 1; j < end.length; j++) tri(back, end[j - 1], end[j], .47);
    }
    cornice([[31.42, -.35, .25], [32.21, .94, .58], [32.36, 1.08, 1.2],
      [32.55, .86, .38], [32.79, .84, .56], [32.89, 1.19, 1], [33.1, 1.19, 1.2],
      [33.33, .63, .75], [33.48, -.36]]);
    cornice([[37.3, -.52, .3], [37.61, .67, .9], [37.82, .67, 1.1], [38.12, -.5]]);
    cornice([[12.05, .16, .33], [12.95, 1.93, .72], [13.23, 2.01, 1],
      [13.58, 1.7, .45], [13.93, 1.7, .9], [14.15, 1.95, 1.15], [14.49, .06]]);

    for (let i = 0; i < count; i++) {
      const u = (i + .5) * 2.1;
      // Recessed blind arcade with a deep reveal and a double bevel.
      const arch = [[-1, 33.31, 0]];
      for (let j = 0; j <= 10; j++) {
        const angle = Math.PI * j / 10;
        arch.push([-Math.cos(angle), 35.68, Math.sin(angle)]);
      }
      arch.push([1, 33.31, 0]);
      const curves = arch.map(([x, y, h]) => [[.53, .32], [.61, .69], [.73, .82],
        [.83, .73], [.91, .74], [1.01, -.27]].map(([r, d]) => at(u + x * r, y + h * r * 1.55, d)));
      sweep(curves, [.2, .94, 1.08, .76, .62]);
      const recess = at(u, 34.86, .32);
      for (let j = 0; j < curves.length; j++) {
        tri(recess, curves[j][0], curves[(j + 1) % curves.length][0], .075);
      }
    }

    // Swept ribs carry the projecting arcade down to a second string course
    // and flare into the existing battered foot. The outer ribs set the profile.
    const ribs = face > 0 ? 7 : 4;
    const stations = [[-.8, 3.46, .74], [4, 3.04, .72], [9, 2.09, .64],
      [13, 1.85, .49], [14.55, 1.53, .58], [17, 1.44, .56], [21, .95, .43],
      [25, .75, .38], [28.9, .52, .34], [30.2, .66, .42], [32.51, .65, .67]];
    for (let i = 0; i < ribs; i++) {
      const u = (i + .5) * span / ribs;
      const profile = [[-1, -1.42], [-.79, -.27], [-.4, 0],
        [0, .21], [.4, 0], [.79, -.27], [1, -1.42]];
      sweep(stations.map(([y, d, w]) => {
        const flare = face > 0 ? Math.max(0, 1 - y / 14) * (u / span) ** 2 : 0;
        return profile.map(([x, z]) => {
          const point = at(u + w * x, y, d + z);
          point[0] += sign * flare * (Math.abs(x) === 1 ? .3 : 3.25);
          return point;
        });
      }), [.24, .65, 1.16, .86, .72, .29]);
    }
  }

  // Carry the fluting over the sloping chamber roof. The roof recedes
  // from z=23.4 to z=18.6 before it meets the two upper shafts.
  for (let i = -5; i <= 5; i++) {
    const x = i * .92, edge = Math.abs(i) / 5;
    const stations = [[40 - edge * edge * 1.45, 23.36, .03], [41.2, 23.79, .4],
      [44.4, 23.88, .45], [46.2, 23.41, .41], [49, 22.1, .39],
      [52, 20.78, .36], [55, 19.59, .31], [58 + edge * 3, 19.12, .26],
      [61 + edge * 5, 18.33, .05]];
    sweep(stations.map(([y, z, w]) => {
      const crest = Math.max(z, 17.35 + Math.abs(x) - Math.max(0, y - 58) * .18);
      return [[-1, -1.22], [-.7, -.09], [0, .28], [.7, -.09], [1, -1.22]]
        .map(([dx, dz]) => [x + dx * w, y, crest + dz]);
    }), [.35, .94, 1.14, .47]);
  }

  // The seven ribs of the projecting soffit follow the measured slope of the
  // balcony GLB. Stop below the parapet and the performers' contact surface.
  for (let i = -3; i <= 3; i++) {
    const courses = [[22, 19.7, .02], [23.5, 20.87, .07], [27, 23.54, .14],
      [29.8, 25.62, .2], [30.52, 26.4, .23], [31.24, 27.05, .3], [32.3, 27.42, .35]];
    sweep(courses.map(([y, z, w]) => {
      const x = i * (.35 + (y - 22) * .036);
      return [[-1, -.68], [-.67, -.04], [0, .19], [.67, -.04], [1, -.68]]
        .map(([dx, dz]) => [x + dx * w, y, z + dz]);
    }), [.28, .88, 1.2, .34]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('skyAccess', new THREE.Float32BufferAttribute(exposure, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function dressTowerExterior(root, albedo, relief, environment) {
  const tower = root.getObjectByName('Orthanc_Tower');
  if (!tower || !albedo || !relief) return;
  const stone = exteriorStone(albedo, relief, environment);
  const shell = new THREE.MeshBasicNodeMaterial();
  shell.lights = false;
  shell.colorNode = stone;
  tower.material = shell;
  const balcony = root.getObjectByName('Orthanc_Balcony');
  if (balcony) balcony.material = shell;
  const carving = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  carving.lights = false;
  carving.colorNode = stone.mul(THREE.TSL.attribute('skyAccess', 'float'));
  const arcade = new THREE.Mesh(facadeGeometry(), carving);
  arcade.name = 'Orthanc_Exterior';
  root.add(arcade);
}
