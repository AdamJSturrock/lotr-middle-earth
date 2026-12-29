import { THREE } from '../vendor/crossing-cf7c979f.mjs';
import { crossingAssetUrl } from './crossingAssets.mjs';

const {
  Fn, If, attribute, cameraViewMatrix, float, mix, mx_noise_float, normalViewGeometry,
  normalWorldGeometry, positionView, positionWorld, screenUV, smoothstep, struct, texture,
  transformNormalByViewMatrix, uniform, vec2, vec3,
} = THREE.TSL;

// Albedos are sRGB, while the worker's biome colours and Three's lighting are
// linear. Centre each channel on its measured mean and compress bright flecks.
function modulation(rgb, mean) {
  const c = new THREE.Color(mean);
  const ratio = rgb.div(vec3(c.r, c.g, c.b)).sqrt().clamp(.35, 1.85);
  return mix(vec3(ratio.dot(vec3(.24, .65, .11))), ratio, .28);
}

function stone(map, p, axes) {
  return texture(map, p.zy).rgb.mul(axes.x)
    .add(texture(map, p.xz).rgb.mul(axes.y))
    .add(texture(map, p.xy).rgb.mul(axes.z));
}

// Coordinates are kilometres. Filter each wave out before its crests are
// subpixel, including on distant water visible from a low camera.
function ripples(p, time, footprint, bend) {
  const wave = (x, z, wavelength, speed, phase) => {
    const direction = vec2(x, z);
    const angle = p.dot(direction).mul(2 * Math.PI / wavelength).add(phase).sub(time.mul(speed));
    const fade = smoothstep(wavelength * .13, wavelength * .45, footprint).oneMinus();
    return direction.mul(angle.cos().mul(fade));
  };
  const swell = wave(.42, .91, .014, 1.45, bend.mul(6));
  const chop = wave(-.64, .77, .0057, 2.7, swell.y.mul(1.6).add(bend.mul(7)));
  const lapping = wave(.96, -.28, .0037, 3.17, bend.mul(12).add(swell.x.mul(3.1)));
  return swell.mul(.023).add(chop.mul(.031)).add(lapping.mul(.042))
    .add(wave(.19, .98, .0026, 4.1, chop.x.mul(2).add(lapping.x.mul(1.8))).mul(.034));
}

// Only mirror the local architecture and ships. Share their geometry,
// including moving hulls, with one unlit draw at reduced resolution.
function harbourMirror() {
  const target = new THREE.RenderTarget(640, 400);
  const scene = new THREE.Scene();
  const level = uniform(0), amount = uniform(0);
  const material = new THREE.MeshBasicNodeMaterial({vertexColors:true, side:THREE.DoubleSide});
  material.maskNode = positionWorld.y.lessThanEqual(level);
  const empty = new THREE.BufferGeometry();
  const mirror = new THREE.Mesh(empty, material);
  mirror.scale.y = -1;
  scene.add(mirror);
  const clear = new THREE.Color();
  return {
    target, amount,
    update(renderer, camera, harbour, range) {
      amount.value = harbour ? 1 - THREE.MathUtils.smoothstep(range,.52,1.05) : 0;
      if (!amount.value) {
        mirror.geometry = empty;
        return;
      }
      const {mesh, waterline} = harbour;
      mirror.geometry = mesh.geometry;
      mirror.position.copy(mesh.position);
      mirror.position.y = 2*waterline - mesh.position.y;
      level.value = waterline;
      const previous = renderer.getRenderTarget();
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      try {
        renderer.setRenderTarget(target);
        renderer.setClearColor(0,0);
        renderer.render(scene,camera);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.setClearColor(clear,alpha);
      }
    },
    dispose() {
      empty.dispose();
      material.dispose();
      target.dispose();
    },
  };
}

export function makeSurface(time) {
  const mirror = harbourMirror();
  const loader = new THREE.TextureLoader();
  function tile(path) {
    const map = loader.load(crossingAssetUrl(path));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.anisotropy = 4;
    return map;
  }
  const ground = tile('textures/isengard_ground_albedo.webp');
  const alpine = tile('textures/alpine_rock_albedo.webp');
  const obsidian = tile('textures/obsidian_stone_albedo.webp');
  const material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: .89 });
  material.addEventListener('dispose', () => {
    mirror.dispose();
    ground.dispose();
    alpine.dispose();
    obsidian.dispose();
  });

  const weight = uniform(1);
  const cover = attribute('landCover', 'vec4');
  const Surface = struct({ tint: 'vec3', rough: 'float', direction: 'vec3', reflection: 'vec3' });
  const detail = Fn(() => {
    const n = normalWorldGeometry;
    const result = Surface(vec3(1), float(.89), normalViewGeometry, vec3(0)).toVar();
    // Uniform branch keeps the orbital view on the original vertex palette
    // and skips all eight filtered samples without divergent derivatives.
    If(weight.greaterThan(0), () => {
      const p = positionWorld;
      const footprint = positionView.fwidth().length();
      const water = smoothstep(.22, .78, cover.r);
      const ash = cover.g;
      const rock = cover.a.max(smoothstep(.08, .48, n.y.oneMinus()));
      const axes = n.mul(n).mul(n.mul(n));
      const blend = axes.div(axes.x.add(axes.y).add(axes.z));

      // Shared, continuous warp breaks the texture grid across streamed rings.
      const domain = p.xz.add(vec2(.42, -.67).mul(p.y));
      const broad = mx_noise_float(domain.mul(4.3)).mul(smoothstep(.04, .11, footprint).oneMinus());
      const grain = mx_noise_float(domain.mul(17.7).add(broad.mul(.72)))
        .mul(smoothstep(.009, .028, footprint).oneMinus());
      const patch = broad.add(grain.mul(.52));
      const q = p.add(vec3(broad, grain, broad.sub(grain)).mul(.016));
      const rotate = (v, a, b) => vec2(v.x.mul(a).sub(v.y.mul(b)), v.y.mul(a).add(v.x.mul(b)));
      const field = texture(ground, rotate(q.xz, 12.7, -8.3)).rgb;
      const soil = texture(ground, rotate(q.xz, 69, 78)).rgb;
      const turf = modulation(mix(field, soil, .55), 0x4e585a);
      const dry = smoothstep(-.4, .52, patch);
      const meadow = mix(vec3(1), turf, .56).mul(mix(vec3(.63, .83, .8), vec3(1.39, 1.13, 1.09), dry));
      const granite = modulation(stone(alpine, q.mul(18), blend), 0x43453f);
      const basalt = modulation(stone(obsidian, q.mul(37), blend), 0x202929);
      const bed = mix(meadow, granite, rock);
      const cinder = mix(granite, basalt, .74).mul(vec3(.98, .95, .94).add(patch.mul(.17)));
      const bare = mix(bed, cinder, ash);
      const scour = smoothstep(-.28, .47, grain.sub(granite.g.mul(.35)).add(.21));
      const snow = vec3(1.02, 1.025, 1.03).sub(vec3(.21, .17, .12).mul(scour));
      // Expose patches of granite within snow-covered gullies. Filter them
      // back into the snowpack as their footprint falls below a pixel.
      const outcrop = smoothstep(.055,.32,n.y.oneMinus()).mul(scour)
        .mul(smoothstep(.027,.17,footprint).oneMinus());
      const land = mix(bare, snow.mul(outcrop.mul(-.68).add(1)), cover.b);
      const landRough = mix(mix(.93, .81, rock).sub(ash.mul(.13)), .86, cover.b)
        .add(land.g.oneMinus().mul(.13)).clamp(.53, .98);

      const drift = mx_noise_float(domain.mul(39).add(time.mul(.12)))
        .mul(smoothstep(.006, .024, footprint).oneMinus());
      const wind = mx_noise_float(domain.mul(129).sub(time.mul(.31)))
        .mul(smoothstep(.001, .006, footprint).oneMinus());
      const slope = ripples(p.xz, time, footprint, patch.add(drift).add(wind.mul(.55)));
      const sheen = slope.y.mul(1.45).add(slope.x.mul(.75));
      const lake = vec3(.62,.78,.85).add(sheen.mul(.61)).add(broad.mul(.15));
      const tint = mix(land, lake, water);
      const rough = mix(landRough, sheen.mul(.24).add(.29), water);
      result.get('tint').assign(mix(vec3(1), tint, weight));
      result.get('rough').assign(mix(.89, rough, weight));
      // Reuse the filtered albedo for shallow relief without extra map reads.
      // View-space differences retain precision far from the atlas origin.
      const dx = positionView.dFdx();
      const dy = positionView.dFdy();
      const relief = dx.mul(land.g.dFdx()).add(dy.mul(land.g.dFdy()))
        .div(footprint.max(.00001)).mul(mix(.31, .68, rock))
        .mul(smoothstep(.0006, .005, footprint).oneMinus());
      const waveNormal = transformNormalByViewMatrix(n.add(vec3(slope.x, 0, slope.y)), cameraViewMatrix);
      // A low lens catches more of the bright sky between the wavelets.
      const facing = waveNormal.dot(positionView.normalize()).abs().clamp(0,1);
      const fresnel = facing.oneMinus().pow(5).mul(.72).add(.023);
      // A narrow stream reflects more dark banks than open sky. Let
      // distant channels lose glare as they approach subpixel widths.
      const banks = smoothstep(.0008,.012,footprint).mul(.74).oneMinus();
      const highland = smoothstep(.06,.26,p.y);
      const skyTint = mix(vec3(.46,.56,.65),vec3(.16,.22,.28),highland);
      const sky = skyTint.mul(banks).mul(fresnel).mul(water).mul(weight);
      result.get('reflection').assign(sky);
      If(mirror.amount.greaterThan(0), () => {
        const uv = screenUV.add(slope.mul(vec2(.12, .32)));
        const image = texture(mirror.target.texture, uv);
        const visibility = water.mul(mirror.amount).mul(fresnel.mul(.42).add(.4));
        const opacity = image.a.mul(visibility);
        result.get('tint').mulAssign(opacity.oneMinus());
        result.get('reflection').assign(sky.mul(opacity.oneMinus())
          .add(image.rgb.mul(vec3(.45,.54,.59)).mul(visibility)));
      });
      const localNormal = mix(normalViewGeometry.sub(relief), waveNormal, water);
      result.get('direction').assign(mix(normalViewGeometry, localNormal, weight).normalize());
    });
    return result;
  })();
  material.colorNode = detail.get('tint');
  material.emissiveNode = detail.get('reflection');
  material.roughnessNode = detail.get('rough');
  material.normalNode = detail.get('direction');
  const surface = new THREE.Mesh(new THREE.BufferGeometry(), material);
  surface.visible = false;
  surface.receiveShadow = true;
  return { surface, weight, reflect:mirror.update };
}
