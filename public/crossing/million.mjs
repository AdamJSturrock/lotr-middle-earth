import {
  THREE, GLTFLoader, clone, vec2, vec4, uniform, instanceIndex, float, positionLocal,
  texture, varying, Fn,
} from '../vendor/crossing-cf7c979f.mjs';
import { formation, range, pitch, gap, company } from './formation.mjs';
import { createInsaneGovernor, maxPixelShare, pixelRatio, pixelRatioForShare } from './detail.mjs';
import { glide, heldKeys, ticker } from './keys.mjs';

// Bake sixteen actual skinned walk poses into a transparent texture once.
// The one-million path draws animated impostors. It never allocates a
// skeleton, transform, animation mixer or scene node per member of the army.
async function bake(renderer) {
  const model = await new GLTFLoader().loadAsync('https://threejs.org/examples/models/gltf/Soldier.glb');
  const clip = THREE.AnimationClip.findByName(model.animations, 'Walk');
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight(0xffe8c6, 3.4);
  light.position.set(-4, 6, -3);
  scene.add(light, new THREE.HemisphereLight(0xe8f6ff, 0xbdb0a8, 2));
  const cell = 2.24;
  const cam = new THREE.OrthographicCamera(-2 * cell, 2 * cell, 2 * cell, -2 * cell, 0.1, 20);
  cam.position.set(0, 0, -8);
  cam.lookAt(0, 0, 0);
  for (let i = 0; i < 16; i++) {
    const actor = clone(model.scene);
    const mixer = new THREE.AnimationMixer(actor);
    mixer.clipAction(clip).play();
    mixer.setTime(clip.duration * i / 16);
    const place = new THREE.Group();
    place.add(actor);
    place.rotation.y = -0.32;
    place.position.set((1.5 - i % 4) * cell, (1.5 - Math.floor(i / 4)) * cell - 0.92, 0);
    scene.add(place);
  }
  const target = new THREE.RenderTarget(1024, 1024, { samples: 4 });
  renderer.setClearColor(0, 0);
  renderer.setRenderTarget(target);
  renderer.render(scene, cam);
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x0b1825, 1);
  // A soldier too small to draw is a dot of the soldiers' own average colour,
  // so the army keeps its colour from the widest view to the closest.
  const bytes = await renderer.readRenderTargetPixelsAsync(target, 0, 0, 1024, 1024);
  let r = 0, g = 0, b = 0, a = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    r += bytes[i]; g += bytes[i + 1]; b += bytes[i + 2]; a += bytes[i + 3];
  }
  const colour = a ? new THREE.Color(r / a, g / a, b / a) : new THREE.Color(0.3, 0.2, 0.12);
  return { target, duration: clip.duration, colour };
}

export async function mount(canvas, settings, report, signal, fail) {
  const { count } = settings;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
  const grid = formation(count);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const material = new THREE.MeshBasicNodeMaterial();
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('uv', quad.getAttribute('uv'));
  let atlas;
  let splat = null;
  function dispose() {
    renderer.setAnimationLoop(null);
    splat?.dispose();
    atlas?.target.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  }
  try {
    await renderer.init();
    if (!renderer.backend.isWebGPUBackend) throw new Error('The formation needs WebGPU.');
    atlas = await bake(renderer);
  } catch (e) {
    dispose();
    throw e;
  }
  if (signal.aborted) { dispose(); return; }

  const first = uniform(new THREE.Vector2());
  const columns = uniform(1);
  const origin = uniform(new THREE.Vector2());
  const scale = uniform(new THREE.Vector2());
  const shift = uniform(0);
  const ticks = uniform(0);
  const detail = uniform(0);
  // Device pixels per grid unit, and the half sizes of the dot and the picture.
  const unitPx = uniform(1);
  const dotPx = uniform(new THREE.Vector2());
  const picturePx = uniform(new THREE.Vector2());
  const colour = uniform(atlas.colour);
  const frameUV = varying(vec2(0));
  const local = varying(vec2(0));
  const fade = varying(float(0));
  const rows = float(grid.rows), lap = float(grid.lap);
  const { computeKernel, globalId, numWorkgroups, instancedArray, atomicAdd, atomicStore,
    atomicLoad, If, Return, Loop, uint, int, screenUV } = THREE.TSL;
  // Where soldier id (an unsigned instance or thread number) of the drawn
  // range stands, in grid units. Shared by the sprite vertex shader and the
  // compute splat so both put a soldier in the same place. The id is split
  // into row and file in integers: past 2^23 a float id has no half steps
  // and float division lands soldiers in the wrong file.
  function place(id) {
    const across = uint(columns);
    const down = id.div(across);
    const row = float(down);
    const file = float(id.sub(down.mul(across))).add(first.x);
    // Slots run over two laps; slot and slot + rows are the same rank.
    const slot = row.add(first.y);
    const laps = slot.add(0.5).div(rows).floor();
    const rank = slot.sub(laps.mul(rows));
    const x = file.add(0.5).add(file.add(0.5).div(company).floor().mul(gap));
    const y = rank.add(0.5).add(rank.add(0.5).div(company).floor().mul(gap)).add(laps.mul(lap)).add(shift);
    // A rank fades out over the last row of the lap and back in over the first.
    const fade = y.clamp(0, 1).mul(lap.sub(y).clamp(0, 1));
    return { file, rank, x, y, fade };
  }
  material.vertexNode = Fn(() => {
    const { file, rank, x, y, fade: faded } = place(instanceIndex);
    const frame = file.mul(13).add(rank.mul(7)).add(ticks).mod(16);
    frameUV.assign(vec2(frame.mod(4), frame.add(0.5).div(4).floor()).mul(0.25));
    fade.assign(faded);
    // Half a pixel of margin on every side lets the box filter below reach
    // each pixel a soldier touches, however small the soldier is.
    local.assign(positionLocal.xy.mul(picturePx.add(0.5).mul(2)));
    const offset = local.div(unitPx).mul(vec2(1, -1));
    return vec4(vec2(x, y.mul(pitch)).sub(origin).add(offset).mul(scale), 0.5, 1);
  })();
  // How much of this pixel a centred box of half size h covers. A soldier
  // smaller than a pixel lights it in proportion, so it glides between pixels
  // as it marches instead of blinking on and off.
  const cover = h => {
    const c = local.add(0.5).min(h).sub(local.sub(0.5).max(h.negate())).clamp(0, 1);
    return c.x.mul(c.y);
  };
  // WebGPU textures start at the top row: pose 0 is the top-left cell.
  // The atlas has a margin around every cell.
  const cell = local.div(picturePx.mul(2)).add(0.5).clamp(0, 1);
  const sprite = texture(atlas.target.texture, frameUV.add(vec2(cell.x, cell.y.oneMinus()).mul(0.246).add(0.002)));
  const dot = vec4(colour, cover(dotPx).mul(fade));
  const picture = vec4(sprite.rgb.div(sprite.a.max(0.004)), sprite.a.mul(cover(picturePx)).mul(fade));
  material.fragmentNode = detail.mix(dot, picture);
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  const crowd = new THREE.Mesh(geometry, material);
  crowd.frustumCulled = false;
  scene.add(crowd);

  // Below 3 CSS pixels a soldier is only a dot, and drawing millions of dots as
  // triangles smaller than a pixel wastes the GPU. Instead one compute thread
  // per soldier adds its box-filtered share of every pixel it touches into a
  // counter for that pixel, and one full-screen pass turns counters into
  // colour. Soldiers never overlap, so the shares of one pixel sum to at most 1.
  const ONE = 4096; // a fully covered pixel, in the counters' fixed point
  const GROUP = 256; // threads per workgroup
  const soldiers = uniform(0, 'uint');
  const pixelCount = uniform(0, 'uint');
  const canvasPx = uniform(new THREE.Vector2(1, 1));
  const toPx = uniform(new THREE.Vector2(1, 1)); // device pixels per grid unit, per axis
  function makeSplat(capacity) {
    const counters = instancedArray(capacity, 'uint').toAtomic();
    const wide = uint(canvasPx.x);
    // Ten million threads need a two-dimensional dispatch.
    const thread = () => globalId.x.add(globalId.y.mul(numWorkgroups.x).mul(GROUP));
    const clear = computeKernel(Fn(() => {
      const i = thread();
      If(i.lessThan(pixelCount), () => { atomicStore(counters.element(i), uint(0)); });
    })(), [GROUP]);
    const add = computeKernel(Fn(() => {
      const i = thread();
      If(i.greaterThanEqual(soldiers), () => { Return(); });
      const p = place(i);
      const cx = p.x.sub(origin.x).mul(toPx.x).add(canvasPx.x.mul(0.5));
      const cy = p.y.mul(pitch).sub(origin.y).mul(toPx.y).add(canvasPx.y.mul(0.5));
      const left = cx.sub(toPx.x.mul(0.36)), right = cx.add(toPx.x.mul(0.36));
      const top = cy.sub(toPx.y.mul(0.5)), bottom = cy.add(toPx.y.mul(0.5));
      const x0 = left.floor().max(0), x1 = right.floor().min(canvasPx.x.sub(1));
      const y0 = top.floor().max(0), y1 = bottom.floor().min(canvasPx.y.sub(1));
      const nx = x1.sub(x0).add(1).max(0), ny = y1.sub(y0).add(1).max(0);
      Loop({ start: int(0), end: int(nx.mul(ny)), type: 'int', condition: '<', name: 'k' }, ({ k }) => {
        const down = float(k).add(0.5).div(nx).floor();
        const px = x0.add(float(k).sub(down.mul(nx))), py = y0.add(down);
        const share = px.add(1).min(right).sub(px.max(left)).clamp(0, 1)
          .mul(py.add(1).min(bottom).sub(py.max(top)).clamp(0, 1)).mul(p.fade);
        If(share.greaterThan(0), () => {
          atomicAdd(counters.element(uint(py).mul(wide).add(uint(px))), uint(share.mul(ONE).add(0.5)));
        });
      });
    })(), [GROUP]);
    const show = new THREE.MeshBasicNodeMaterial();
    show.transparent = true;
    show.depthTest = false;
    show.depthWrite = false;
    show.fragmentNode = Fn(() => {
      const xy = screenUV.mul(canvasPx).floor().min(canvasPx.sub(1));
      const covered = float(atomicLoad(counters.element(uint(xy.y).mul(wide).add(uint(xy.x))))).div(ONE).min(1);
      return vec4(colour, covered);
    })();
    const screen = new THREE.QuadMesh(show);
    return {
      capacity,
      draw(count) {
        soldiers.value = count;
        renderer.compute(clear, pixelCount.value);
        if (count) renderer.compute(add, count);
        screen.render(renderer);
      },
      dispose() { clear.dispose(); add.dispose(); show.dispose(); },
    };
  }

  let x, y, zoom, pixels, width, height, fit;
  let size = settings.size;
  const maxTexDim = renderer.backend?.device?.limits?.maxTextureDimension2D ?? 8192;
  const governor = settings.insane ? createInsaneGovernor({
    targetFps: settings.insaneFps ?? 0,
    initialShare: settings.size === 'insane' ? 4 : 2,
  }) : null;
  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    governor?.setCeiling(maxPixelShare(devicePixelRatio, width, height, maxTexDim));
    const standard = Math.min(2, devicePixelRatio, Math.max(1, Math.sqrt(5200000 / (width * height))));
    const ratio = governor?.active
      ? pixelRatioForShare(governor.share, devicePixelRatio, width, height, maxTexDim)
      : pixelRatio(size, standard, devicePixelRatio, width, height, maxTexDim);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    fit = Math.min(width * 0.97 / grid.width, height * 0.96 / grid.height);
  }
  function view(v) {
    x = grid.width / 2;
    y = grid.height / 2;
    zoom = v === 'wide' ? 1 : Math.min(180, 64 / fit);
  }
  resize();
  view(settings.view);
  if (settings.camera) [x, y, zoom] = settings.camera;
  const clamp = THREE.MathUtils.clamp;
  function constrain() {
    zoom = clamp(zoom, 1, 150 / fit);
    pixels = fit * zoom;
    const dx = Math.max(0, grid.width / 2 - width / (2 * pixels));
    const dy = Math.max(0, grid.height / 2 - height / (2 * pixels));
    x = grid.width / 2 + clamp(x - grid.width / 2, -dx, dx);
    y = grid.height / 2 + clamp(y - grid.height / 2, -dy, dy);
  }
  constrain();
  window.addEventListener('resize', resize, { signal });
  const pointers = new Map();
  function distance() {
    const [a, b] = pointers.values();
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  }, { signal });
  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const d = distance();
    pointers.set(e.pointerId, e);
    if (d > 0) zoom *= distance() / d;
    else { x -= (e.x - prev.x) / pixels; y -= (e.y - prev.y) / pixels; }
    constrain();
  }, { signal });
  canvas.addEventListener('lostpointercapture', e => pointers.delete(e.pointerId), { signal });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const before = pixels;
    zoom *= Math.exp(clamp(-e.deltaY * 0.003, -1, 1));
    constrain();
    x += (e.offsetX - width / 2) * (1 / before - 1 / pixels);
    y += (e.offsetY - height / 2) * (1 / before - 1 / pixels);
    constrain();
  }, { signal, passive: false });

  let elapsed = 0, paused = false, previous = 0, last = 0, frames = 0;
  const held = heldKeys(signal), tick = ticker();
  const drawing = new THREE.Vector2();
  renderer.setAnimationLoop(time => {
    if (signal.aborted) return;
    try {
      const frameMs = previous ? time - previous : 0;
      if (previous && !paused) elapsed += Math.min(100, frameMs) / 1000;
      previous = time;
      const tuned = governor?.tick(frameMs, paused, typeof document !== 'undefined' && document.hidden);
      if (tuned?.changed) { resize(); constrain(); }
      // The keys pan a screen-relative distance, whatever the zoom. Up is -y.
      const move = glide(held, tick(time), height / pixels);
      x += move.right;
      y -= move.forward;
      constrain();
      ticks.value = Math.floor(elapsed * 16 / atlas.duration) % 16;
      const rangeNow = range(grid, x, y, width / pixels, height / pixels, elapsed * 1.2);
      geometry.instanceCount = rangeNow.submitted;
      columns.value = rangeNow.nx;
      first.value.set(rangeNow.startX, rangeNow.startY);
      shift.value = rangeNow.shift;
      origin.value.set(x, y);
      scale.value.set(2 * pixels / width, -2 * pixels / height);
      detail.value = THREE.MathUtils.smoothstep(pixels, 3, 12);
      const device = pixels * renderer.getPixelRatio();
      unitPx.value = device;
      dotPx.value.set(0.36 * device, 0.5 * device);
      picturePx.value.set((0.36 + 0.28 * detail.value) * device, (0.5 + 0.14 * detail.value) * device);
      // Dots only: splat them in compute. Any picture showing: draw sprites.
      // settings.splat = false keeps triangles throughout, for comparison.
      const splatting = detail.value === 0 && settings.splat !== false;
      if (splatting) {
        renderer.getDrawingBufferSize(drawing);
        canvasPx.value.copy(drawing);
        toPx.value.set(pixels * drawing.x / width, pixels * drawing.y / height);
        pixelCount.value = drawing.x * drawing.y;
        if (!splat || splat.capacity < pixelCount.value) {
          splat?.dispose();
          splat = makeSplat(Math.max(pixelCount.value, 5400000));
        }
        splat.draw(rangeNow.submitted);
      } else {
        renderer.render(scene, camera);
      }
      frames++;
      if (!last || time - last > 550) {
        report({
          fps: last ? 1000 * frames / (time - last) : 0,
          backend: 'WebGPU', meshlets: false, count, live: 0, sampled: 0,
          inFrame: rangeNow.inFrame, triangles: splatting ? 0 : renderer.info.render.triangles,
          width: canvas.width, height: canvas.height,
          insaneShare: governor?.active ? governor.share : undefined,
          insaneStatus: governor?.active ? governor.status : undefined,
          note: splatting ? 'One dot per soldier, drawn in a compute pass · Zoom in to see them walk'
            : detail.value < 0.5 ? 'One dot per soldier at this size · Zoom in to see them walk'
              : 'Each soldier shows one of 16 walk poses',
        });
        last = time;
        frames = 0;
      }
    } catch (error) {
      renderer.setAnimationLoop(null);
      fail(error.message);
    }
  });
  return {
    view(v) { view(v); constrain(); governor?.restart(); }, camera: () => [x, y, zoom, 0, 0, 0], pause(v) { paused = v; }, dispose,
    size(value) { size = value; governor?.setTarget(0); resize(); last = frames = 0; },
    fps(value) {
      if (!governor) return;
      governor.setTarget(value, value > 0 ? (size === 'insane' ? 4 : 2) : undefined);
      resize();
      constrain();
      last = frames = 0;
    },
    target() {},
  };
}
