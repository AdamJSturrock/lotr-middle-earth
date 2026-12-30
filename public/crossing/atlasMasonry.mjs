// The atlas and the full-scale world share these meshes. Keep the finish in
// local metres, independent of map compression or the camera's world offset.
import { crossingAssetUrl } from './crossingAssets.mjs';
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const { abs, floor, max, min, sin } = Math;
const { attribute, cameraViewMatrix, transformNormalByViewMatrix, mix, normalViewGeometry, normalWorldGeometry, positionLocal,
  positionView, smoothstep, texture, varying, vec2, vec3 } = THREE.TSL;

function ramp(a, b, x) {
  const t = max(0, min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// A single filtered lookup per plane gives four finishes in RGBA. Baking the
// grooves here keeps narrow mortar seams and splits from flickering in flight.
function buildFinishes() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const random = new Float32Array(size * size);
  let seed = 3986;
  for (let i = 0; i < random.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    random[i] = seed / 4294967296 - .5;
  }
  function cell(x, y, nx = size, ny = size) {
    return random[((y + ny) % ny) * size + (x + nx) % nx];
  }
  function noise(u, v, nx, ny = nx) {
    const x = u * nx, y = v * ny;
    const i = floor(x), j = floor(y);
    const s = ramp(0, 1, x - i), t = ramp(0, 1, y - j);
    return (1 - t) * ((1 - s) * cell(i,j,nx,ny) + s * cell(i+1,j,nx,ny))
      + t * ((1 - s) * cell(i,j+1,nx,ny) + s * cell(i+1,j+1,nx,ny));
  }
  const edge = t => .5 - abs(t - floor(t) - .5);
  const byte = v => max(0, min(255, 255 * v));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = (y + .5) / size;
    const grain = random[y * size + x], fleck = noise(u,v,71);
    const chip = noise(u,v,24), wear = noise(u,v,7);
    const grit = grain * .12 + fleck * .17 + chip * .21;
    const i = (y * size + x) * 4;
    // Vary bed offsets and course widths. Chip the edges of the blocks.
    const bed = v * 12 + chip * .094 + fleck * .072;
    const row = floor(bed), count = 6 + Math.round(cell(0,row,1,12) * 3);
    const stone = u * count + cell(1,row,2,12) + chip * .07 + fleck * .05;
    const joint = min(edge(bed), 1.9 * edge(stone));
    const block = .68 + .31 * cell(floor(stone),row,count,12) + grit;
    data[i] = byte(.26 + (block - .26) * ramp(.012, .11, joint));
    // A receding shadow under each slightly uneven course of slate.
    const course = v * 20 + chip * .085;
    const tile = u * 17 + floor(course) * .5 + fleck * .042;
    const lip = course - floor(course);
    const shingle = .78 + cell(floor(tile),floor(course),17,20) * .29 + grit * .52;
    data[i+1] = byte(shingle * (.67 + .33 * ramp(.03,.15,edge(tile)))
      * (.61 + .39 * ramp(0,.16,lip) - .38 * ramp(.45,1,lip)));
    // Split oak with wavering longitudinal fibres and dark board seams.
    const oak = u + .018 * noise(u,v,12,3) + .003 * chip;
    const board = oak * 13;
    const fibre = sin(oak * (66 * 2 * Math.PI) + 2.4 * noise(u,v,64,5));
    data[i+2] = byte((.62 + .18 * cell(floor(board),0,13,1) + .077 * fibre
      + .29 * noise(oak,v,113,8) + .12 * grain) * (.52 + .48 * ramp(.01,.084,edge(board))));
    data[i+3] = byte(.5 + wear * .48 + grit);
  }
  return data;
}

export function createTownMaterial(clock) {
  const material = new THREE.MeshStandardNodeMaterial({ flatShading: true, side: THREE.DoubleSide });
  const map = new THREE.DataTexture(buildFinishes(), 256, 256);
  map.name = 'Stone, slate, oak and render';
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  material.addEventListener('dispose', () => map.dispose());

  const p = positionLocal.mul(1000);
  const face = normalWorldGeometry.abs();
  const weights = face.pow(6);
  const w = weights.div(weights.x.add(weights.y).add(weights.z));
  const q = p.div(4.8);
  const relief = texture(map, q.zy).mul(w.x)
    .add(texture(map, q.xz).mul(w.y))
    .add(texture(map, q.xy).mul(w.z));
  // A second, broad layer of rain streaks hides repetition across larger roofs.
  const weather = texture(map, p.xz.add(p.y.mul(.34)).mul(.043)).a.sub(.5);
  const plaster = relief.a.sub(.5);
  const c = attribute('color', 'vec3');
  // The kit shades lower vertices by a scalar. Match linear colour ratios so
  // the base of each wall gets the same finish as its upper edge.
  const hue = c.gb.div(c.r.max(.001));
  const near = (a, b, radius) => smoothstep(radius * .55, radius,
    hue.x.sub(a).abs().max(hue.y.sub(b).abs())).oneMinus();
  // Resolve the painted glazing palette once per vertex. Gilt, autumn
  // foliage and brass have similar brightness but must stay dark at night.
  const panes = [0xffc373, 0xffd690, 0xffc470, 0xfeba62, 0xf1a54c, 0xffc06e,
    0xffbd63, 0xe0a054, 0xd99846, 0xffc46d, 0xffce87, 0xffc576];
  const difference = panes.map(hex => {
    const { r, g, b } = new THREE.Color(hex);
    const delta = hue.sub(vec2(g / r, b / r));
    return delta.dot(delta);
  }).reduce((a,b) => a.min(b));
  const windows = varying(smoothstep(.000001, .000009, difference).oneMinus().mul(smoothstep(.22,.4,c.r)));
  // Moonlit inlay on the western gate, independent of shadow and rock tint.
  const inlay = new THREE.Color(0xe2fcff);
  const ithildin = varying(near(inlay.g/inlay.r, inlay.b/inlay.r, .001));
  const poolTint = new THREE.Color(0x1b3849);
  const pool = varying(near(poolTint.g/poolTint.r,poolTint.b/poolTint.r,.002));
  const stone = near(.821,.61,.077).max(near(.74,.45,.081).mul(.84));
  const red = smoothstep(.24,.37,hue.x).oneMinus();
  const timber = smoothstep(.68,.79,hue.x).oneMinus().mul(smoothstep(.12,.26,hue.y))
    .mul(smoothstep(.28,.52,c.r).oneMinus());
  const pitched = smoothstep(.16,.38,face.y).mul(smoothstep(.86,.98,face.y).oneMinus());
  const blue = smoothstep(1.05,1.24,hue.x).mul(smoothstep(.77,1.1,hue.y));
  const darkSlate = smoothstep(.11,.22,c.r).oneMinus().mul(smoothstep(.54,.71,hue.y));
  const roof = blue.max(red).max(timber).max(darkSlate).mul(pitched);
  const stream = blue.mul(smoothstep(.91,.995,face.y));
  const canopy = smoothstep(.92,1.29,hue.x).mul(smoothstep(.45,.68,c.b.div(c.g.max(.001))).oneMinus());
  const gold = smoothstep(.32,.47,c.r).mul(smoothstep(.09,.18,c.b).oneMinus());

  const grain = mix(plaster.mul(.59), relief.b.sub(.61).mul(1.47), timber);
  const course = mix(grain, relief.r.sub(.60).mul(1.58), stone.max(red));
  // Natural cliffs and masonry can have identical colours. Explicitly
  // tag exposed rock so the mortar and roof courses stop at its edge.
  // A value of two marks polished rock. Keep its smooth normals
  // and dark reflection separate from exposed, fractured cliff faces.
  const surface = attribute('natural', 'float');
  const natural = surface.min(1), polished = surface.sub(1).max(0);
  const built = mix(course, relief.g.sub(.63).mul(1.52), roof);
  let erosion = plaster;
  if (typeof document !== 'undefined') {
    const rock = new THREE.TextureLoader().load(crossingAssetUrl('textures/alpine_rock_albedo.webp'));
    rock.colorSpace = THREE.SRGBColorSpace;
    rock.wrapS = rock.wrapT = THREE.MirroredRepeatWrapping;
    rock.anisotropy = 4;
    material.addEventListener('dispose', () => rock.dispose());
    const bed = p.mul(vec3(.044,.071,.044)).add(weather.mul(.047));
    const grain = texture(rock,bed.zy).g.mul(w.x).add(texture(rock,bed.xz).g.mul(w.y))
      .add(texture(rock,bed.xy).g.mul(w.z));
    erosion = grain.div(.056).max(.01).sqrt().sub(1).mul(.75).add(plaster.mul(.51)).clamp(-.54,.48);
  }
  const finish = mix(built, erosion, natural).mul(polished.mul(-.54).add(1));
  const patina = weather.mul(.87).add(finish).add(1).clamp(.34,1.57);
  // Deepen the baked contact gradient around plinths and timber footings.
  // Relative vertex shade works on the sloping streets as well as flat sites.
  const plinth = stone.mul(smoothstep(.18,.28,c.r).oneMinus())
    .max(near(.81,.50,.06).mul(smoothstep(.5,.72,c.r).oneMinus()))
    .max(near(.48,.29,.04).mul(smoothstep(.05,.075,c.r).oneMinus()));
  const tone = c.dot(vec3(.24,.65,.11));
  const muted = mix(c, vec3(tone), gold.mul(.24).add(.12));
  const moss = mix(vec3(1), vec3(.51,.64,.68), canopy);
  const dye = muted.mul(moss).mul(patina).mul(roof.mul(-.15).add(.94))
    .mul(plinth.mul(-.35).add(1)).mul(gold.mul(-.26).add(1));

  // Small lead diamonds break up the candlelight. Resolve to a single warm
  // colour once the diamond pattern becomes too fine for the current view.
  const pixel = p.fwidth().length();
  const span = face.x.greaterThan(face.z).select(p.z,p.x).mul(2.6);
  const rise = p.y.mul(1.92);
  const edge = t => t.fract().sub(.5).abs();
  const lead = smoothstep(.40,.49,edge(span.add(rise)).max(edge(span.sub(rise))))
    .mul(smoothstep(.022,.14,pixel).oneMinus());
  const light = windows.mul(lead.mul(-.88).add(1));
  // Independent rhythms for candlelit rooms and lanterns. Use the same
  // motion clock as the waterwheels so reduced motion holds a steady glow.
  const phase = p.x.mul(.53).add(p.z.mul(.71)).add(p.y.mul(.22));
  const flame = clock.mul(5.1).add(phase).sin().mul(.09)
    .add(clock.mul(11.3).sub(phase).sin().mul(.045)).add(1);
  // The pool at the western gate is a sheltered patch of water. Resolve
  // small moving wavelets only at close range, following its local axes.
  const drift = THREE.TSL.mx_noise_float(p.mul(vec3(.78,1,2.85)).add(clock.mul(.22)));
  const wave = p.x.mul(14).add(p.z.mul(3.2)).add(clock.mul(1.81)).add(drift.mul(5)).sin();
  const crest = p.x.mul(32).sub(p.z.mul(8.1)).sub(clock.mul(2.6)).add(wave.mul(1.8)).add(drift.mul(12)).sin();
  const shimmer = crest.add(wave).mul(.5).mul(smoothstep(.022,.14,pixel).oneMinus());
  material.emissiveNode = vec3(.76,.33,.075).mul(light).mul(weather.add(1)).mul(flame)
    .add(vec3(.34,.72,.94).mul(ithildin))
    .add(vec3(.032,.058,.084).mul(pool).mul(smoothstep(.55,1,shimmer.add(drift.mul(.64)))));
  material.colorNode = mix(dye, vec3(.38,.21,.08).mul(light), windows);
  const rough = mix(plaster.mul(.26).add(.85).sub(roof.mul(.1)), .31,
    stream.max(windows)).clamp(.26,.97);
  material.roughnessNode = mix(rough, plaster.mul(.19).add(.65), polished);

  // Height variations bend the lighting along the two screen tangents. Keep
  // this in view space so world scale and longitude cannot change the relief.
  const bump = mix(finish.add(plaster.mul(.18)), shimmer.mul(.095), pool);
  const slope = positionView.dFdx().mul(bump.dFdx()).add(positionView.dFdy().mul(bump.dFdy()))
    .div(positionView.fwidth().length().max(.000001));
  const strength = smoothstep(.045,.37,pixel).oneMinus().mul(windows.oneMinus());
  // The grass grids share vertices between adjacent slopes. Buildings need
  // hard edges at the eaves even where both faces share a vertex.
  const groundNormal = varying(transformNormalByViewMatrix(attribute('normal', 'vec3'), cameraViewMatrix));
  const turf = canopy.mul(smoothstep(.46, .82, face.y));
  const facing = groundNormal.dot(normalViewGeometry).lessThan(0).select(groundNormal.negate(), groundNormal);
  const baseNormal = mix(normalViewGeometry, facing, turf.max(natural.mul(.56)).max(polished));
  material.normalNode = baseNormal.sub(slope.mul(strength).mul(polished.mul(-.76).add(1))).normalize();
  return material;
}
