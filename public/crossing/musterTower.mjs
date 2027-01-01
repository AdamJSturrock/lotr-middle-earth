// Exterior stonework in metres, in the decoded model's coordinate system.
// The two GLB meshes have quantized local transforms and no texture coordinates.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

function exteriorStone(albedo, relief, { sunDirU, nightU }) {
  const { abs, cameraPosition, clamp, dot, float, mix, mx_noise_float, normalWorld,
    normalize, positionWorld: p, pow, smoothstep, texture, vec2, vec3 } = THREE.TSL;
  // Anchor the slate to the actual rock. The source tile has six conspicuous
  // parallel ridges. Break them up with a much larger, oblique fracture field
  // shared across the GLB and the added ribs, including their bevels.
  const n = normalWorld;
  const fracture = mx_noise_float(p.mul(vec3(.54, .67, .48)));
  const bedUV = vec2(p.x.add(p.z.mul(.47)).sub(p.y.mul(.24)),
    p.y.add(p.x.mul(.53)).sub(p.z.mul(.21))).mul(.036);
  const bed = texture(relief, bedUV).rg.sub(.5);
  const warp = vec2(.029, -.043).mul(fracture);
  const a = vec2(p.x.sub(p.z).mul(.71), p.y.add(p.z.mul(.13))).mul(.107).add(warp);
  const b = vec2(p.x.add(p.z).mul(.71), p.y.sub(p.z.mul(.13))).mul(.107).add(warp);
  const side = smoothstep(-.22, .22, n.x.mul(n.z));
  const stone = mix(texture(albedo, b).g, texture(albedo, a).g, side);
  const grain = mix(texture(relief, b).rg, texture(relief, a).rg, side).sub(.5);
  // The linear green channel of the dark stone is mostly .01 to .05.
  // Give that range contrast even where grain disappears into the mip chain.
  const facet = smoothstep(-.32, .41, fracture.add(stone.sub(.02).mul(6)));
  const chips = clamp(grain.mul(1.34).add(bed.mul(1.56)), -.32, .32);
  const N = normalize(n.add(vec3(chips.x.mul(n.z), chips.y, chips.x.mul(n.x).negate())));
  // At aerial distances a pixel can cover an entire bevel. Attenuate
  // the wide reflected cloud break as those faces merge, keeping the
  // wet finish intact near the entrance and balcony.
  const eye = cameraPosition.sub(p);
  const distant = smoothstep(180, 660, eye.length());
  const V = normalize(eye);
  const facing = clamp(dot(N, V), 0, 1);
  const grazing = pow(float(1).sub(facing), 3);
  const reflection = N.mul(facing.mul(2)).sub(V);

  // Cool overcast reflected by the shaded returns and upturned stair
  // treads. Keep some sky in the central recess below the balcony.
  const open = smoothstep(2, 11, abs(p.x));
  const height = smoothstep(8, 33, p.y);
  const sky = smoothstep(-.35, .60, N.y);
  const sheen = smoothstep(-.17, .48, reflection.y.add(fracture.mul(.27)));
  const polish = facet.mul(.48).add(.44);
  const base = vec3(.008, .012, .016).mul(facet.mul(.50).add(.82));
  const blue = vec3(.044, .099, .146).mul(sky.mul(.28).add(grazing.mul(.33)).add(sheen.mul(.34)))
    .mul(open.mul(.64).add(.36)).mul(height.mul(.55).add(.45)).mul(polish);

  // A cloud break rakes down the east wing and across the inner west
  // return. Let the rib normals catch this light in broad broken patches.
  const x = p.x.add(fracture.mul(.51));
  const east = smoothstep(8.1, 10.25, x);
  const west = smoothstep(-11, -7.7, x).mul(float(1).sub(smoothstep(-3.1, -.8, x)));
  const gap = smoothstep(23, 39, p.y.add(x.mul(.94)).add(4));
  const beam = east.mul(height.mul(.81).add(.19)).add(west.mul(gap).mul(.61));
  const key = normalize(vec3(sunDirU.x.negate().add(.52), .45, sunDirU.z.negate().mul(.59)));
  const light = clamp(dot(key, N), 0, 1);
  const glint = pow(clamp(dot(key, reflection), .0001, 1), 11);
  const pale = vec3(.65, .589, .53).mul(light.mul(.79).add(glint.mul(.26)).add(.039))
    .mul(facet.mul(.49).add(.55));
  // Hold a faint blue reflection on unlit stone after the sun disappears.
  const moon = float(1).sub(nightU.mul(.52));
  const keyWeight = mix(float(1), grazing.mul(.085).add(.052), distant);
  const skylight = blue.mul(distant.mul(-.48).add(1));
  return base.add(skylight).mul(moon)
    .add(pale.mul(beam).mul(keyWeight).mul(float(1).sub(nightU.mul(.97))));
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

  // The forward edge of each wing is at (+/-9, 26.2). The two diagonal
  // returns share the tip, but only the outer wall splays towards the foot.
  for (const sign of [-1, 1]) for (const outer of [false, true]) {
    const span = outer ? 10.5 : 6.3;
    const at = (u, y, d) => {
      const along = u + d;
      const flare = outer ? Math.min(1, Math.max(0, (27 - y) / 9)) : 0;
      const batter = flare * (1.85 + .072 * Math.max(0, 14 - y));
      return [
        sign * (9 + (outer ? 1 : -1) * along * Math.SQRT1_2 + batter * (Math.max(0, along) / 13) ** 2),
        y, 26.2 + (d - u) * Math.SQRT1_2,
      ];
    };
    function cornice(profile, length = span) {
      const rows = [-1, 1].map(end => profile.map(([y, d]) => at(end < 0 ? -d : length, y, d)));
      sweep(rows, profile.map(row => row[2]));
      const end = rows[1];
      const back = at(length, (profile[0][0] + profile.at(-1)[0]) * .5, -1.8);
      for (let j = 1; j < end.length; j++) tri(back, end[j - 1], end[j], .47);
    }
    cornice([[31.42, -.35, .25], [32.21, .94, .58], [32.36, 1.08, 1.2],
      [32.55, .86, .38], [32.79, .84, .56], [32.89, 1.19, 1], [33.1, 1.19, 1.2],
      [33.33, .63, .75], [33.48, -.36]]);
    cornice([[37.3, -.52, .3], [37.61, .67, .9], [37.82, .67, 1.1], [38.12, -.5]]);

    // Recessed arches, with a heavy springer between the openings.
    const count = outer ? 4 : 3;
    const bay = span / count;
    for (let i = 0; i < count; i++) {
      const u = (i + .5) * bay;
      const arch = [[-1, 33.17, 0]];
      for (let j = 0; j <= 12; j++) {
        const angle = Math.PI * j / 12;
        arch.push([-Math.cos(angle), 35.32, Math.sin(angle)]);
      }
      arch.push([1, 33.17, 0]);
      const curves = arch.map(([x, y, h]) => [[.53, .27], [.62, .64], [.75, .88],
        [.86, .78], [.94, .72], [1, -.27]].map(([r, d]) => at(u + x * r * bay * .5, y + h * r * 2.15, d)));
      sweep(curves, [.17, .78, 1.08, .71, .51]);
      const recess = at(u, 34.86, .27);
      for (let j = 0; j < curves.length; j++) {
        tri(recess, curves[j][0], curves[(j + 1) % curves.length][0], .075);
      }
    }

    // The lower string course turns the outer corner but dies into the
    // inner buttress. Keep the splayed ribs beside the gate uninterrupted.
    cornice([[14.81, .54, .25], [15.16, 2.14, .51], [15.35, 2.45, .9],
      [15.55, 2.19, .31], [15.75, 2.53, .97], [15.91, 2.27, .3], [16.11, 2.61, 1],
      [16.31, 2.37, .29], [16.54, 2.65, .92], [16.68, 2.43, .38],
      [16.86, 2.98, .78], [17.14, 3.04, 1.16], [17.55, 2.61, .85], [18.08, 1.42]],
      outer ? span : .52);

    // Stations specify height, projection and half-width of the rib shoulder.
    // The two recessed knees under the arches bend back out into the apron.
    const stations = [
      [-.7, 4.06, .64], [3.1, 3.79, .65], [8.6, 2.74, .6], [12.3, 2.13, .47],
      [14.75, 1.87, .43], [15.49, 2.06, .51], [16.75, 2.04, .56],
      [17.41, 2.35, .57], [18.76, 2.02, .57], [20.26, 1.61, .52],
      [22.38, 1.24, .45], [25.42, .98, .43], [27.56, .83, .42],
      [27.95, .69, .39], [28.28, .65, .4], [28.64, .86, .54],
      [28.92, .91, .57], [30.71, .61, .46], [31.7, .81, .57], [32.41, .76, .67],
    ];
    const ribs = outer ? 8 : 5;
    const pitch = span / ribs;
    for (let i = 0; i < ribs; i++) {
      const u = (i + .5) * pitch;
      const rows = stations.map(([y, d, w]) => {
        // Shallow chipping offsets the edges without disturbing the joints.
        const chip = .054 * Math.sin(i * 9.83 + y * 1.24 + sign);
        const radius = w * pitch * .69;
        const ridge = d + chip;
        const section = [
          [-.5 * pitch, d - .96], [-radius, ridge - .32], [-.62 * radius, ridge - .05],
          [chip, ridge + .12], [.63 * radius, ridge], [radius, ridge - .23], [.5 * pitch, d - .96],
        ];
        if (i === 0) section.unshift([-u - d * .76, d * .76]);
        if (i === ribs - 1) section.push([.5 * pitch, -2.6]);
        return section.map(([x, z]) => at(u + x, y, z));
      });
      const tones = [.22, .61, 1.09, .86, .65, .27];
      if (i === 0) tones.unshift(.52);
      if (i === ribs - 1) tones.push(.48);
      sweep(rows, tones);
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

  // The decoded staircase ends at an undersized opening just 11.5 m up.
  // Build from its existing foot, with enclosed cheeks, a landing and a
  // deep arched reveal under the projecting balcony. All share one draw.
  const landing = 15.12, front = 34.58, back = 21.58;
  const steps = 63;
  const dz = (front - back) / steps;
  for (let j = 0; j < steps; j++) {
    const y = landing * (j + 1) / steps;
    const z = front - dz * j;
    const half = 1.73 - .38 * j / steps;
    const profile = [[y - landing / steps, z, .31], [y - .052, z, 1.16],
      [y, z - .034, .99], [y, z - dz, .52]];
    sweep([-1, 1].map(s => profile.map(([h, d]) => [s * half, h, d])), profile.map(v => v[2]));
  }
  for (const s of [-1, 1]) {
    const rows = [[front, 1.73, 0], [back, 1.35, landing]].map(([z, w, h]) => [
      [s * (w - .04), h, z], [s * (w - .04), h + .32, z], [s * w, h + .38, z],
      [s * (w + .16), h + .38, z], [s * (w + .22), h + .27, z], [s * (w + .22), -.18, z],
    ]);
    sweep(rows, [.54, .86, 1.16, .79, .4]);
    const heel = [rows[0][0][0], -.18, front];
    const cap = rows[0];
    for (let j = 2; j < cap.length; j++) tri(heel, cap[j - 1], cap[j], .53);
    tri(rows[1][1], rows[1][2], rows[1][3], .53);
    quad(rows[1][0], rows[1][1], rows[1][3], rows[1][4], .53);
    tri(rows[1][0], rows[1][4], [s * 1.57, landing, back], .53);
    quad([s * 1.57, -.18, back], [s * 1.57, landing, back],
      [s * 1.57, landing, 18.86], [s * 1.57, -.18, 18.86], .32);
  }
  quad([-1.57, -.18, back], [1.57, -.18, back], [1.57, landing, back], [-1.57, landing, back], .29);
  quad([-1.6, landing, back], [1.6, landing, back], [1.6, landing, 19.46], [-1.6, landing, 19.46], .63);
  const gate = [[-1, landing, 0]];
  for (let i = 0; i <= 16; i++) {
    const angle = Math.PI * i / 16;
    gate.push([-Math.cos(angle), 19.66, Math.sin(angle)]);
  }
  gate.push([1, landing, 0]);
  const opening = gate.map(([x, y, h]) => [
    [1.34, 19.46], [1.39, 20.88], [1.51, 21.22], [1.72, 21.37],
    [1.96, 21.04], [2.21, 21.15], [2.54, 19.11],
  ].map(([r, z]) => [r * x, y + r * h * 1.51, z]));
  sweep(opening, [.2, .49, .95, .66, .84, .39]);
  for (const jamb of [opening[0], opening.at(-1)]) {
    sweep([jamb.map(([x, , z]) => [1.05 * x, 9.4, z + .2]), jamb], [.22, .45, .83, .56, .75, .36]);
  }
  for (let j = 1; j < opening.length; j++) {
    tri([0, 18, 19.46], opening[j - 1][0], opening[j][0], .065);
  }
  tri([0, 18, 19.46], opening.at(-1)[0], opening[0][0], .065);

  // The soffit tapers to a pendent keystone over the entry. Project a
  // stepped shelf and two longer pendant flutes beneath the coping ends.
  for (let i = -3; i <= 3; i++) {
    const outer = Math.abs(i) === 3;
    const courses = [[22.26, 20.6, .04], [23.4, 21.77, .17], [25.32, 22.58, .23],
      [27, 24.29, .24], [28.91, 25.71, .28], [30.04, 26.49, .32],
      [30.39, 26.41, .34], [30.86, 27.05, .38], [31.7, 27.52, .39], [32.61, 27.24, .39]];
    sweep(courses.map(([y, z, w]) => {
      const t = (y - 22.26) / 10.35;
      const x = i * (.12 + .65 * t);
      return [[-1, -1.31], [-.69, -.11], [0, .21], [.69, -.11], [1, -1.31]]
        .map(([dx, dz]) => [x + dx * w, y, z + dz + (outer ? .46 * t : 0)]);
    }), [.26, .86, 1.15, .37]);
  }
  const shelf = [[30.51, 26.56, .26], [30.88, 27.37, .8], [31.05, 27.41, 1.02],
    [31.23, 27.17, .34], [31.63, 27.56, .96], [31.83, 27.59, 1.06],
    [32, 27.35, .31], [32.33, 27.63, 1.1], [32.58, 27.17, .86], [32.73, 26.93]];
  const brackets = [-3.23, -2.25, 0, 2.25, 3.23].map(x => shelf.map(([y, z]) => [
    x, y, z - Math.max(0, Math.abs(x) - 2.25) * 1.9,
  ]));
  sweep(brackets, shelf.map(row => row[2]));
  for (const end of [brackets[0], brackets.at(-1)]) {
    const anchor = [end[0][0], 31.65, 24.28];
    for (let j = 1; j < end.length; j++) tri(anchor, end[j - 1], end[j], .46);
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
  carving.colorNode = stone.mul(THREE.TSL.attribute('skyAccess', 'float').clamp(.075, 1.2));
  const arcade = new THREE.Mesh(facadeGeometry(), carving);
  arcade.name = 'Orthanc_Exterior';
  root.add(arcade);
}
