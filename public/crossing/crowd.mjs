import { THREE, OrbitControls, GLTFLoader, clone, AnimationPalette, MeshletDrawingPipeline, ShadowCasterTracker,
  VirtualShadowNode, createGround, color, positionWorldDirection } from '../vendor/crossing-cf7c979f.mjs';

import { createInsaneGovernor, createMeshletTarget, maxPixelShare, pixelRatio, pixelRatioForShare } from './detail.mjs';
import { orbitKeys } from './keys.mjs';
import { createShadowCrowd, projectedHeight, shadowLayer, smallShadow } from './shadows.mjs';

// Adapted from the integrated Three.js example. The WebGPU pipeline switch
// leaves the poses, terrain hierarchy, texture cache, shadows and camera alone.
export async function mount(canvas, settings, report, signal, fail) {
  const { count, motion: mode, meshlets, colours, shadows } = settings;
  // Fit extra lanes inside each arch as the population grows. Keep the whole
  // valley, camera and shadow map fixed. Scale motion with the stride length.
  const lanes = Math.max(6, Math.ceil(6 * Math.sqrt(count / 2048)));
  const scaleUnit = 6 / lanes;
  const proxies = shadows === 'adaptive' ? createShadowCrowd(THREE, count) : null;
  const single = shadows === 'single';
  const clip = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(49, 1, 0.1, 300);
  camera.layers.enable(1);
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  renderer.toneMapping = colours ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = shadows !== 'off';
  renderer.shadowMap.type = THREE.BasicShadowMap;
  if (meshlets) renderer.drawingPipeline = new MeshletDrawingPipeline({
    occlusionCulling: true, lodTransition: 0.45, shadowLodThreshold: 2, debug: colours,
  });
  const detail = meshlets ? createMeshletTarget(renderer.drawingPipeline) : null;
  detail?.set(settings.target);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = 1;
  orbit.maxDistance = 132;
  orbit.maxPolarAngle = Math.PI * 0.49;
  const keys = orbitKeys(orbit, signal);
  function view(kind) {
    if (kind === 'wide') {
      camera.position.set(0, 62, -58);
      orbit.target.set(0, 1.5, 13);
    } else {
      camera.position.set(2.6, 2.45, -13.5);
      orbit.target.set(-0.75, 2.15, 0);
    }
    orbit.update();
  }
  view(settings.view);
  if (settings.camera) {
    camera.position.fromArray(settings.camera);
    orbit.target.fromArray(settings.camera, 3);
    orbit.update();
  }
  let size = settings.size;
  let maxTexDim = 8192;
  let paused = false;
  let previous, last = 0, frames = 0;
  const governor = settings.insane ? createInsaneGovernor({
    targetFps: settings.insaneFps ?? 0,
    initialShare: settings.size === 'insane' ? 4 : 2,
  }) : null;
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    governor?.setCeiling(maxPixelShare(devicePixelRatio, width, height, maxTexDim));
    const ratio = governor?.active
      ? pixelRatioForShare(governor.share, devicePixelRatio, width, height, maxTexDim)
      : pixelRatio(size, Math.min(devicePixelRatio, 1), devicePixelRatio, width, height, maxTexDim);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    detail?.restart();
  }
  resize();
  window.addEventListener('resize', resize, { signal });
  function dispose() {
    renderer.setAnimationLoop(null);
    proxies?.dispose();
    orbit.dispose();
    renderer.dispose();
  }

  const sun = new THREE.DirectionalLight( 0xffcf92, 4.8 );
  sun.position.set( - 65, 29, 23 );
  sun.castShadow = renderer.shadowMap.enabled;
  sun.shadow.mapSize.setScalar( shadows === 'full' || proxies ? 2048 : single ? 1536 : 768 );
  sun.shadow.normalBias = 0.022;
  Object.assign( sun.shadow.camera, { left: - 60, right: 60, top: 60, bottom: - 60, far: 170 } );
  sun.shadow.camera.layers.enable( 1 );
  if (proxies) {
    // Camera-only layer 3 keeps distant characters out of the light's pass.
    // The light sees their low-poly silhouettes on layer 2 instead.
    camera.layers.enable(3);
    sun.shadow.camera.layers.enable(shadowLayer);
    scene.add(proxies.mesh);
  }
  sun.shadow.camera.updateProjectionMatrix();
  scene.add( sun, new THREE.HemisphereLight( 0xc1dfff, 0xffcca1, 1.6 ) );
  scene.backgroundNode = positionWorldDirection.y.max( 0 ).pow( 0.55 ).mix( color( 0xffdfb6 ), color( 0x477fa8 ) );
  scene.fog = new THREE.FogExp2( 0xffdfb6, 0.0065 );

  const pages = shadows === 'split' || single ? new VirtualShadowNode( sun, { grid: single ? 4 : 8, windowSize: 2, dynamicLayer: 1, dynamicTiles: ! single } ) : null;
  const tracker = pages ? new ShadowCasterTracker( pages ) : null;
  sun.shadow.shadowNode = pages;

  const players = [];
  const random = THREE.MathUtils.seededRandom;

  let ground;

  try {
    await renderer.init();
    if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU could not start. Try Stone gates with WebGL.');
    maxTexDim = renderer.backend.device?.limits?.maxTextureDimension2D ?? 8192;
    if (settings.insane && (shadows === 'full' || proxies)) sun.shadow.mapSize.setScalar(Math.min(4096, maxTexDim));
    if (maxTexDim > 8192) resize();
    renderer.backend.device?.lost?.then((info) => {
      if (!signal.aborted && info.reason !== 'destroyed') {
        console.error('[crossing-lab] WebGPU device lost', {
          scene: 'crossing', reason: info.reason, message: info.message, count: settings.count, shadows, insane: !!settings.insane,
        });
        dispose();
        const detail = info.message?.trim();
        const specific = detail && detail.toLowerCase() !== 'unknown reason' ? detail : '';
        fail(specific
          ? `GPU device lost: ${specific}`
          : settings.insane
            ? 'GPU device lost. You may have actually melted it.'
            : 'GPU device lost (driver reset, timeout, or GPU memory limit). Try fewer soldiers, Shadows: Off, or WebGL.');
      }
    });
    const model = await new GLTFLoader().loadAsync('https://threejs.org/examples/models/gltf/Soldier.glb');
    if (signal.aborted) { dispose(); return; }
    ground = await createGround(scene, false);
    createAqueduct();
    createArmy(model);
    camera.updateMatrixWorld();
    update(0);
    await renderer.compileAsync(scene, camera);
    if (signal.aborted) { dispose(); return; }
    renderer.setAnimationLoop(animate);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    view(kind) { view(kind); governor?.restart(); }, camera: () => [...camera.position.toArray(), ...orbit.target.toArray()],
    pause(value) { paused = value; }, dispose,
    // Start the frame counter again, so a reading never mixes two settings.
    size(value) { size = value; governor?.setTarget(0); resize(); last = frames = 0; },
    fps(value) {
      if (!governor) return;
      governor.setTarget(value, value > 0 ? (size === 'insane' ? 4 : 2) : undefined);
      resize();
      last = frames = 0;
    },
    target(value) { detail?.set(value); last = frames = 0; },
    paint(on) {
      if (!meshlets || !renderer.drawingPipeline) return false;
      renderer.drawingPipeline.debug = on;
      renderer.toneMapping = on ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
      return true;
    },
  };

  function createAqueduct() {

    const ruins = new THREE.BundleGroup();
    const block = new THREE.BoxGeometry();
    const stones = [ 0xb69b82, 0x967966, 0xc4ab91, 0x897668 ].map( color => new THREE.MeshStandardMaterial( { color } ) );
    const shape = new THREE.Shape();
    shape.moveTo( - 4.5, 0 );
    shape.lineTo( - 3.95, 0 );
    shape.absarc( 0, 0, 3.95, Math.PI, 0, true );
    shape.lineTo( 4.5, 0 );
    shape.lineTo( 4.5, 4.9 );
    shape.lineTo( - 4.5, 4.9 );

    const arch = new THREE.ExtrudeGeometry( shape, { depth: 1.2, bevelEnabled: false } ).translate( 0, 0, - 0.6 );
    const trim = new THREE.TorusGeometry( 4.1, 0.21, 5, 32, Math.PI );

    function add( geometry, material, x, y, z, width = 1, height = 1, depth = 1 ) {

      const mesh = new THREE.Mesh( geometry, material );
      mesh.position.set( x, y, z );
      mesh.scale.set( width, height, depth );
      mesh.castShadow = mesh.receiveShadow = true;
      ruins.add( mesh );

    }

    random( 35693 );

    for ( const z of [ 1, 22 ] ) {

      for ( let x = - 49.5; x <= 49.5; x += 9 ) {

        const broken = Math.abs( x ) > 14 && random() < 0.25;
        const courses = broken ? 3 : 8;
        for ( let i = 0; i < courses; i ++ ) {

          add( block, stones[ Math.floor( random() * 4 ) ], x, 0.25 + 0.5 * i, z, 1.16, 0.493, 1.38 );

        }

        add( block, stones[ 1 ], x, 0.25, z, 1.65, 0.5, 1.8 );
        add( block, stones[ 2 ], x, courses / 2, z, 1.54, 0.32, 1.62 );

        if ( x === 49.5 || Math.abs( x + 4.5 ) > 9 ) continue;

        add( arch, stones[ 0 ], x + 4.5, 4, z );
        add( trim, stones[ 2 ], x + 4.5, 4, z - 0.6 );
        add( block, stones[ 3 ], x + 4.5, 8.96, z, 9, 0.24, 1.55 );
        add( block, stones[ 2 ], x + 4.5, 9.21, z, 9, 0.26, 1.82 );

      }

    }

    scene.add( ruins );

  }

  function createArmy( { scene: root, animations } ) {

    root.traverse( object => {

      object.layers.set( 1 );
      if ( object.isMesh ) object.castShadow = object.receiveShadow = true;

    } );

    const clips = [ 'Walk', 'Run' ].map( name => THREE.AnimationClip.findByName( animations, name ) );
    const palettes = mode === 'Independent' ? [] : clips.map( clip => new AnimationPalette( root, clip ) );
    const bounds = new THREE.Box3( new THREE.Vector3( - 1, - 0.1, - 1 ), new THREE.Vector3( 1, 2.1, 1 ) );

    // The original six files expand for larger tests. Faster files keep separate lanes.
    const columns = lanes * Math.min( 11, 1 + 2 * Math.floor( count / 204 ) );
    const rows = Math.max( 10, Math.ceil( count / columns ) );
    const gap = Math.min( 4, 62 / rows );
    random( 724 );

    for ( let i = 0; i < count; i ++ ) {

      const column = i % columns;
      const lane = column % lanes;
      const gait = lane === 0 || lane === lanes - 1 ? 1 : 0;
      const group = new THREE.Group();
      group.layers.set( 1 );
      group.scale.setScalar(scaleUnit);
      const arch = Math.floor(column / lanes) - Math.floor(columns / (2 * lanes));
      group.position.x = 9 * arch + ((lane - (lanes - 1) / 2) * 1.21 + (random() - 0.5) * 0.2) * scaleUnit;
      const palette = palettes[ gait ];
      const sampled = palette?.createInstance();
      if ( sampled ) sampled.layers.set( 1 );
      const clip = clips[ gait ];
      const offset = ( Math.floor( i / columns ) + 2.5 + ( random() - 0.5 ) * 0.29 ) * gap;
      players.push( { root, clip, group, sampled, palette, mixer: null, live: null, offset, length: gap * rows,
        time: random() * clip.duration, speed: (gait ? 4.3 : 1.7) * scaleUnit, pace: 0.96 + 0.08 * ( column % 4 ) / 3 } );
      scene.add( group );
      tracker?.track( group, bounds );

    }

  }

  function update( delta ) {

    const scale = scaleUnit * 1.8 * camera.projectionMatrix.elements[ 5 ] * canvas.clientHeight / 2;
    let live = 0;
    proxies?.reset();

    for ( const player of players ) {

      const { group, clip, sampled, palette } = player;
      player.time = ( player.time + delta * player.pace ) % clip.duration;
      player.offset = THREE.MathUtils.euclideanModulo( player.offset - delta * player.pace * player.speed, player.length );
      group.position.z = player.offset - 14;

      const nearby = camera.position.distanceTo( group.position ) * ( player.live ? 112 : 128 ) < scale;
      const active = mode === 'Independent' || ( mode === 'Adaptive' && nearby );

      const changed = active !== player.live;
      if ( changed ) {

        if ( active && player.mixer === null ) {

          player.mixer = new THREE.AnimationMixer( clone( player.root ) );
          player.mixer.clipAction( clip ).play();

        }

        group.clear().add( active ? player.mixer.getRoot() : sampled );
        player.live = active;

      }

      if (proxies) {
        const pos = group.position;
        const height = 1.8 * scaleUnit;
        const px = projectedHeight(camera.matrixWorldInverse.elements, scale / height, pos.x, height / 2, pos.z, height);
        const tiny = smallShadow(px, player.tiny);
        if (changed || tiny !== player.tiny) {
          group.traverse(object => {
            if (!object.isMesh) return;
            object.layers.set(tiny ? 3 : 1);
            object.castShadow = !tiny;
          });
          player.tiny = tiny;
        }
        if (tiny) proxies.add(pos.x, 0, pos.z, height);
      }

      if ( active ) {

        player.mixer.setTime( player.time );
        live ++;

      } else {

        palette.setTime( sampled, player.time );

      }

    }

    proxies?.finish();
    tracker?.update();
    ground.update( camera, canvas.clientHeight );
    return live;

  }

  // Centre inside the camera bounds is a framing check, before occlusion.
  function inFrame() {
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    let n = 0;
    for (const { group } of players) {
      point.copy(group.position);
      point.y += 0.9 * scaleUnit;
      point.applyMatrix4(clip);
      if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && point.z >= 0 && point.z <= 1) n++;
    }
    return n;
  }

  function animate(time) {
    if (signal.aborted) return;
    try {
      const frameMs = previous === undefined ? 0 : time - previous;
      const delta = previous === undefined || paused ? 0 : Math.min(0.1, frameMs / 1000);
      detail?.update(frameMs);
      previous = time;
      const tuned = governor?.tick(frameMs, paused, typeof document !== 'undefined' && document.hidden);
      if (tuned?.changed) resize();
      keys(time);
      camera.updateMatrixWorld();
      const live = update(delta);
      renderer.render(scene, camera);
      frames++;
      if (!last || time - last >= 550) {
        const info = meshlets ? renderer.drawingPipeline.info : null;
        report({
          fps: last ? 1000 * frames / (time - last) : 0,
          backend: 'WebGPU', meshlets, count, live, sampled: count - live, inFrame: inFrame(),
          simplifiedShadows: proxies?.mesh.count,
          clusters: info?.clusters,
          triangles: info?.triangles ?? renderer.info.render.triangles,
          width: canvas.width, height: canvas.height, error: detail?.error, atFloor: detail?.atFloor,
          insaneShare: governor?.active ? governor.share : undefined,
          insaneStatus: governor?.active ? governor.status : undefined,
        });
        frames = 0;
        last = time;
      }
    } catch (error) {
      renderer.setAnimationLoop(null);
      fail(error.message);
    }
  }
}
