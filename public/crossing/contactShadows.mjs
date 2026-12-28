// SPDX-License-Identifier: Apache-2.0
//
// Contact shadows: the fine shadows of the sun that a shadow map is too coarse for, found in the depth of the view.
//
// After "Screen Space Shadows" by Bend Studio (SIGGRAPH 2023), Copyright 2023 Sony Interactive Entertainment, Apache
// License 2.0, by way of the version in RaySynapse (https://github.com/georgevibing/raysynapse, MIT AND Apache-2.0).
// Changed here: written as a three.js node in TSL, for one directional light, and results carry the number of their
// frame, so nothing has to be cleared. See contact-shadows-NOTICE.md.
//
// The picture falls into lines of 64 pixels that all look the same way, toward the light. A workgroup draws one line and
// reads each depth once for all of it, so 60 steps a pixel cost about four texture reads. No noise and no history.
import { THREE } from '../vendor/crossing-cf7c979f.mjs';

const {
  Break, Fn, If, Loop, abs, atomicMax, clamp, cross, float, floor, fract, getViewPosition, invocationLocalIndex, int, ivec2,
  min, mix, round, saturate, screenCoordinate, screenUV, select, sign, smoothstep, storage, texture, textureLoad, uint, uniform,
  uniformArray, vec2, vec3, vec4, workgroupArray, workgroupBarrier, workgroupId,
} = THREE.TSL;

/** Contact shadows are drawn only with `?contact=1`. */
export const contactShadowsOn = (search = globalThis.location?.search ?? '') =>
  new URLSearchParams(search).get('contact') === '1';

export const LINE = 64; // Pixels that share their depths.
const STEPS = 60; // Pixels that each one looks along its line.
const TOUCH = 4; // The first of them darken alone. The others count in fours, against jagged edges.
const FADE = 8; // The last of them fade.
const CONTRAST = 4; // How soon a surface near the way counts as on it.
const EDGE = 4; // Thicknesses between two pixels that are not one surface.
const ROW = 256; // Lines in one row of the dispatch, which has a limit on each side.
const FAR = 4e6; // Pixels. A light farther out is moved in along its direction.
const FRAMES = 0xffffff; // A frame number has 24 bits.

/**
 * The lines that cover a picture: up to eight fans around the pixel of the light. A quarter that is not square splits
 * along its diagonal, because lines run across the longer side. Each is [first cell x, y, cells across, down], and a
 * cell has 64 lines.
 */
export function contactFans(lightX, lightY, width, height) {
  const n = LINE, cut = Math.trunc;
  const bounds = [-lightX, lightY - height, width - lightX, lightY];
  const fans = [];
  for (let q = 0; q < 4; q++) {
    const right = !!(q & 1), up = !!(q & 2), tall = q === 0 || q === 3;
    const left = cut(Math.max(0, right ? bounds[0] : -bounds[2]) / n), low = cut(Math.max(0, up ? bounds[1] : -bounds[3]) / n);
    const across = cut(Math.max(0, (right ? bounds[2] : -bounds[0]) + n * (tall ? 1 : 2) - 1) / n) - left;
    const down = cut(Math.max(0, (up ? bounds[3] : -bounds[1]) + n * (tall ? 2 : 1) - 1) / n) - low;
    if (across <= 0 || down <= 0) continue;
    const whole = [(right ? left : -(left + across)) + (q >= 2 ? 1 : 0), (up ? -(low + down) : low) + (right ? 1 : 0), across, down];
    // How far the longer side reaches past the diagonal.
    const past = cut(([bounds[0] - bounds[1], bounds[2] + bounds[1], -bounds[0] - bounds[3], bounds[3] - bounds[2]][q] + n - 1) / n);
    if (past > 0) {
      const rest = [...whole];
      if (tall) {
        rest[3] = Math.min(whole[3], past);
        whole[3] -= rest[3];
        if (q === 0) rest[1] += whole[3]; else whole[1] += rest[3];
        if (q === 0) rest[0]--;
        rest[2]++;
      } else {
        rest[2] = Math.min(whole[2], past);
        whole[2] -= rest[2];
        if (q === 1) rest[0] += whole[2]; else whole[0] += rest[2];
        if (q === 2) rest[1]--;
        rest[3]++;
      }
      if (rest[2] > 0 && rest[3] > 0) fans.push(rest);
    }
    if (whole[2] > 0 && whole[3] > 0) fans.push(whole);
  }
  return fans;
}

/** Where a direction to the sun lies in the picture: its pixel, its depth, and whether the way leads there (1) or away (-1). */
export function contactLight(direction, camera, width, height) {
  const p = new THREE.Vector4(direction.x, direction.y, direction.z, 0)
    .applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  // A sun beside the camera projects to no pixel. A far one in the same direction stands for it.
  const nearest = Math.max(.5 * Math.max(Math.abs(p.x) * width, Math.abs(p.y) * height) / FAR, 1e-30);
  const w = p.w < 0 ? Math.min(p.w, -nearest) : Math.max(p.w, nearest);
  return [(p.x / w * .5 + .5) * width, (.5 - p.y / w * .5) * height, p.z / w, w > 0 ? 1 : -1];
}

/** The pixels of one line, as the shader finds them: for the tests. */
export function contactLinePixels(light, fan, index) {
  const cell = Math.floor(index / LINE), step = index % LINE;
  const far = [(fan[0] + cell % fan[2]) * LINE, (fan[1] + Math.floor(cell / fan[2])) * LINE];
  const side = far.map(Math.sign);
  if (Math.abs(far[0] + side[1]) < Math.abs(far[1] - side[0])) far[0] += side[1] * step; else far[1] -= side[0] * step;
  const centre = [Math.floor(light[0]) + .5, Math.floor(light[1]) + .5];
  const k = Math.abs(far[0]) > Math.abs(far[1]) ? 0 : 1;
  const reach = Math.abs(far[k]) + (light[k] - centre[k]) * (far[k] > 0 ? -1 : 1);
  const pixels = [];
  for (let i = 0; i < LINE; i++) {
    if (reach - i <= 0) continue;
    pixels.push([0, 1].map(a => {
      const from = far[a] + centre[a], to = light[a] + (from - light[a]) * (reach - LINE) / reach;
      return Math.floor(from + (to - from) * i / LINE);
    }));
  }
  return pixels;
}

// Its value is the number of the frame. Every read compares with it, so whatever reads a shadow draws them first.
class ContactFrameNode extends THREE.Node {
  static get type() { return 'ContactFrameNode'; }
  constructor(owner) {
    super('uint');
    this.owner = owner;
    this.updateBeforeType = THREE.NodeUpdateType.FRAME;
  }
  updateBefore({ renderer }) { this.owner._draw(renderer); }
  setup(builder) {
    builder.getNodeProperties(this).depthNode = this.owner.depthNode; // The view is drawn before its shadows.
    return this.owner._frame;
  }
}

/**
 * The share of the sun that reaches each pixel, from 0 to 1. Use it as a number at the current pixel, or `at(uv)`.
 * Needs WebGPU, a perspective camera and a depth texture with one sample, drawn earlier in the same frame.
 */
export class ContactShadowNode extends THREE.Node {
  static get type() { return 'ContactShadowNode'; }

  /**
   * @param {TextureNode} depthNode - The depth of the view.
   * @param {PerspectiveCamera} camera - The camera that drew it.
   * @param {DirectionalLight} light - The sun.
   */
  constructor(depthNode, camera, light) {
    super('float');
    this.depthNode = depthNode;
    this.camera = camera;
    this.light = light;
    /** How thick a surface is taken to be, as a share of its distance. */
    this.thickness = uniform(.005);
    this._sun = uniform(new THREE.Vector4());
    this._depth = uniform(new THREE.Vector2(1, 1)); // The depth of an empty pixel, and at an endless distance.
    this._size = uniform(new THREE.Vector2(1, 1));
    this._fanCount = uniform(0, 'uint');
    this._fans = uniformArray(Array.from({ length: 8 }, () => new THREE.Vector4()), 'vec4');
    this._frame = uniform(0, 'uint');
    this._drawn = new ContactFrameNode(this);
    this._direction = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._pixels = 0;
    this._buffer = null;
    this._kernel = null;
    this._read = null;
    this._reserve(1);
  }

  _reserve(pixels) {
    if (pixels <= this._pixels) return;
    this._pixels = pixels;
    this._buffer?.dispose?.();
    this._buffer = new THREE.StorageBufferAttribute(new Uint32Array(pixels), 1);
    this._frame.value = 0;
    if (this._read) this._read.value = this._buffer;
    else this._read = storage(this._buffer, 'uint', 0).toReadOnly();
    this._kernel?.dispose();
    this._kernel = null;
  }

  _createKernel() {
    const { depthNode, thickness, _sun: sun, _depth: ends, _size: size, _fans: fans, _fanCount: fanCount, _frame: frame } = this;
    const shade = storage(this._buffer, 'uint', this._pixels).toAtomic();
    const line = workgroupArray('float', 2 * LINE);
    const within = p => p.x.greaterThanEqual(0).and(p.y.greaterThanEqual(0))
      .and(p.x.lessThan(int(size.x))).and(p.y.lessThan(int(size.y)));
    const depthAt = p => select(within(p), textureLoad(depthNode.value, p.clamp(ivec2(0), ivec2(size).sub(1))).r, ends.x);
    // Reversed depth falls with the distance.
    const farther = select(ends.x.lessThan(.5), float(-1), float(1));
    const thicknessAt = z => abs(z.sub(ends.y)).mul(thickness);

    return Fn(() => {
      // Which line this is.
      const index = int(workgroupId.y.mul(ROW).add(workgroupId.x)).toVar();
      const cells = vec4(0, 0, 1, 1).toVar();
      const live = uint(0).toVar();
      Loop({ start: uint(0), end: fanCount, type: 'uint' }, ({ i }) => {
        cells.assign(fans.element(i));
        const lines = int(cells.z.mul(cells.w)).mul(LINE).toVar();
        If(index.lessThan(lines), () => { live.assign(1); Break(); });
        index.subAssign(lines);
      });
      index.assign(select(live.equal(1), index, int(0)));
      const cell = index.div(LINE).toVar(), step = index.mod(LINE).toVar(), across = int(cells.z).toVar();
      const far = ivec2(cells.xy).add(ivec2(cell.mod(across), cell.div(across))).mul(LINE).toVar();
      const side = ivec2(sign(vec2(far))).toVar();
      const level = abs(far.x.add(side.y)).lessThan(abs(far.y.sub(side.x)));
      far.addAssign(select(level, ivec2(side.y, 0), ivec2(0, side.x.negate())).mul(step));
      const centre = floor(sun.xy).add(.5).toVar(), rest = sun.xy.sub(centre).toVar();
      const wide = abs(far.x).greaterThan(abs(far.y)).toVar();
      const major = float(select(wide, far.x, far.y)).toVar();
      const off = select(wide, rest.x, rest.y).mul(select(major.greaterThan(0), float(-1), float(1)));
      const reach = abs(major).add(off).toVar();
      const from = vec2(far).add(centre).toVar();
      const to = mix(sun.xy, from, reach.sub(LINE).div(reach)).toVar();
      const toward = sun.w.greaterThan(0).toVar();

      // A line starts at its far end. Threads count along the way that its pixels look.
      const thread = invocationLocalIndex;
      const k = float(select(toward, thread, uint(LINE - 1).sub(thread))).toVar();
      const pixel = mix(from, to, k.div(LINE)).toVar();
      const on = select(toward, to.sub(from), from.sub(to)).toVar();
      const distance = reach.sub(k).toVar(), way = select(toward, float(-1), float(1)).toVar();
      const at = ivec2(floor(pixel)).toVar(), own = float(0).toVar();
      for (let part = 0; part < 2; part++) {
        const here = ivec2(floor(pixel)).toVar();
        const next = select(fract(select(wide, pixel.y, pixel.x)).greaterThan(.5), int(1), int(-1));
        const z = depthAt(here).toVar();
        const beside = depthAt(here.add(select(wide, ivec2(0, next), ivec2(next, 0)))).toVar();
        if (part === 0) own.assign(z);
        // A line runs up to half a pixel beside the middle of its pixels. A caster counts as that much farther off as
        // the surface may fall away there, so a slanted face does not shade itself. Where an object ends, the way may
        // pass beside it. Such a pixel shades nothing: crests would draw dots on the ground behind them.
        const gap = abs(z.sub(beside)).toVar();
        const left = distance.add(way.mul(LINE * part)).toVar();
        const casts = gap.lessThanEqual(thicknessAt(z).mul(EDGE)).and(left.greaterThan(0));
        // All ways to the light are parallel in this space.
        line.element(thread.add(part * LINE)).assign(
          select(casts, z.add(farther.mul(gap)).sub(sun.z).div(left), farther.mul(1e10)));
        pixel.addAssign(on);
      }
      workgroupBarrier();

      const thick = thicknessAt(own).max(1e-30);
      // Right beside the light the ways part too fast for so thin a surface.
      const scale = min(distance.add(way).mul(thickness), 1).mul(distance).div(thick).toVar();
      // A caster counts in full from a quarter of the thickness in front of the way to seven quarters.
      const start = own.sub(sun.z).div(distance).mul(scale).sub(farther).toVar();
      const from0 = i => abs(start.sub(line.element(thread.add(1 + i)).mul(scale)));
      const touch = float(1).toVar(), rows = vec4(1).toVar();
      for (let i = 0; i < TOUCH; i++) touch.assign(min(touch, from0(i)));
      for (let i = TOUCH; i < STEPS; i += 4) {
        const fade = [0, 1, 2, 3].map(j => .75 * Math.max(j + i + 1 + FADE - STEPS, 0) / (FADE + 1));
        rows.assign(min(rows, vec4(from0(i), from0(i + 1), from0(i + 2), from0(i + 3)).add(vec4(...fade))));
      }
      touch.assign(saturate(touch.mul(CONTRAST).add(1 - CONTRAST)));
      rows.assign(saturate(rows.mul(CONTRAST).add(1 - CONTRAST)));
      const lit = min(touch, rows.dot(vec4(.25)));
      If(live.equal(1).and(distance.greaterThan(0)).and(within(at)).and(own.notEqual(ends.x)), () => {
        // A pixel on two lines keeps the lighter result. A newer frame beats any older one.
        atomicMax(shade.element(uint(at.y).mul(uint(size.x)).add(uint(at.x))), frame.shiftLeft(8).bitOr(uint(round(lit.mul(255)))));
      });
    })().computeKernel([LINE]);
  }

  _draw(renderer) {
    const { camera, light } = this, depth = this.depthNode.value;
    const { width, height } = depth.image;
    this._reserve(width * height);
    if (this._frame.value >= FRAMES) { // After three days at 60 frames a second.
      this._buffer.array.fill(0);
      this._buffer.needsUpdate = true;
      this._frame.value = 0;
    }
    this._frame.value++;
    this._size.value.set(width, height);
    const e = camera.projectionMatrix.elements;
    this._depth.value.set(camera.reversedDepth ? 0 : 1, -e[10]);
    this._direction.setFromMatrixPosition(light.matrixWorld)
      .sub(this._target.setFromMatrixPosition(light.target.matrixWorld)).normalize();
    const sun = contactLight(this._direction, camera, width, height);
    this._sun.value.set(...sun);
    const fans = contactFans(Math.trunc(sun[0] + .5), Math.trunc(sun[1] + .5), width, height);
    let lines = 0;
    fans.forEach((fan, i) => {
      this._fans.array[i].set(...fan);
      lines += LINE * fan[2] * fan[3];
    });
    this._fanCount.value = fans.length;
    if (!lines) return;
    this._kernel ??= this._createKernel();
    renderer.compute(this._kernel, [Math.min(lines, ROW), Math.ceil(lines / ROW), 1]);
  }

  /** The share of the sun at a place in the picture, from 0 to 1 across it. */
  at(uv) { return this._load(ivec2(floor(uv.mul(this._size)))); }

  _load(pixel) {
    const p = pixel.clamp(ivec2(0), ivec2(this._size).sub(1));
    const word = this._read.element(uint(p.y).mul(uint(this._size.x)).add(uint(p.x))).toVar();
    // A pixel that no line reached in this frame, such as the sky, is lit.
    return select(word.shiftRight(8).equal(this._drawn), float(word.bitAnd(255)).div(255), float(1));
  }

  setup() { return this._load(ivec2(screenCoordinate.xy)); }

  dispose() {
    this._kernel?.dispose();
    this._buffer?.dispose?.();
    super.dispose();
  }
}

export const contactShadow = (depthNode, camera, light) => new ContactShadowNode(depthNode, camera, light);

const REACH = 700; // Metres where haze has covered them.
const luminance = c => .2126 * c.r + .7152 * c.g + .0722 * c.b;

/**
 * Contact shadows for a finished picture. The light of a pixel is no longer split into sun and sky by then, so this
 * works out how much of it the sun can have brought: from the lights of the scene and the slope of the surface in the
 * depth, and none where its shadow map is already dark. Only that part darkens. Night, an overcast sky and faces turned from the sun therefore show little or nothing.
 */
export function createSunContact(scene, camera, light, hemisphere) {
  const direct = uniform(0), fill = uniform(1), towards = uniform(new THREE.Vector3());
  const inverse = uniform(new THREE.Matrix4());
  const sun = new THREE.Vector3(), target = new THREE.Vector3();
  const eye = uniform(new THREE.Matrix4()), shadowMatrix = uniform(new THREE.Matrix4()), shadowShare = uniform(0);
  const shadowTexel = uniform(new THREE.Vector2());
  const noMap = new THREE.DepthTexture(1, 1);
  noMap.compareFunction = THREE.LessEqualCompare;
  const maps = [];
  return {
    /** `picture` and `depth` are the textures of one pass. Returns a picture with the same `sample(uv)`. */
    shade(picture, depth) {
      const contact = contactShadow(depth, camera, light);
      const map = texture(noMap);
      maps.push(map);
      // What the shadow map leaves of the sun. What it cannot see is lit.
      const open = here => {
        const p = shadowMatrix.mul(eye.mul(vec4(here, 1))).toVar(), at = vec3(p.x, p.y.oneMinus(), p.z);
        const inside = at.x.greaterThan(0).and(at.x.lessThan(1)).and(at.y.greaterThan(0)).and(at.y.lessThan(1)).and(at.z.lessThan(1));
        // As soft as the edge that the scene itself drew, or the two would leave blotches between them.
        const taps = [[0, 0], [1.5, .5], [-.5, 1.5], [-1.5, -.5], [.5, -1.5]];
        const seen = taps.map(tap => map.sample(at.xy.add(shadowTexel.mul(vec2(...tap)))).compare(at.z.sub(.0005)));
        return select(inside, mix(float(1), seen.reduce((a, b) => a.add(b)).div(taps.length), shadowShare), float(1));
      };
      const place = (at, z) => getViewPosition(at, z, inverse);
      // Once for each pixel, however often the lens effects sample around it.
      const share = Fn(() => {
        const z = depth.sample(screenUV).r.toVar(), texel = vec2(1).div(contact._size);
        const here = place(screenUV, z).toVar();
        // The nearer neighbour on each side, so an edge does not bend the slope of what lies in front of it.
        const slope = axis => {
          const a = screenUV.add(axis), b = screenUV.sub(axis);
          const ahead = place(a, depth.sample(a).r).sub(here).toVar(), behind = here.sub(place(b, depth.sample(b).r)).toVar();
          return select(abs(ahead.z).lessThan(abs(behind.z)), ahead, behind);
        };
        const normal = cross(slope(vec2(texel.x, 0)), slope(vec2(0, texel.y.negate()))).normalize();
        const lit = direct.mul(normal.dot(towards).max(0)).mul(open(here));
        const near = smoothstep(REACH, REACH * .4, here.z.negate());
        return select(z.lessThan(1), lit.div(lit.add(fill)).mul(near), float(0));
      })().toVar();
      return {
        contact,
        sample(at) {
          const c = picture.sample(at).toVar();
          // Hair keeps the part of the view behind it in alpha. Flames are brighter than any sunlit ground and leave no depth.
          const flame = smoothstep(1.2, 3, c.rgb.dot(vec3(.2126, .7152, .0722)));
          const dim = share.mul(clamp(c.a.add(1), 0, 1)).mul(flame.oneMinus()).mul(contact.at(at).oneMinus());
          return vec4(c.rgb.mul(dim.oneMinus()), c.a);
        },
      };
    },
    /** Once a frame, after the lights are set. */
    update() {
      const sky = (luminance(hemisphere.color) + luminance(hemisphere.groundColor)) / 2;
      direct.value = light.visible ? light.intensity * luminance(light.color) : 0;
      fill.value = Math.max(hemisphere.intensity * sky + (scene.environment || scene.environmentNode ? scene.environmentIntensity : 0), .05);
      sun.setFromMatrixPosition(light.matrixWorld).sub(target.setFromMatrixPosition(light.target.matrixWorld));
      towards.value.copy(sun).transformDirection(camera.matrixWorldInverse);
      inverse.value.copy(camera.projectionMatrixInverse);
      const shadow = light.castShadow ? light.shadow : null, drawn = shadow?.map?.depthTexture;
      const usable = !!drawn?.compareFunction && !drawn.isArrayTexture && drawn.compareFunction === THREE.LessEqualCompare;
      for (const map of maps) map.value = usable ? drawn : noMap;
      shadowShare.value = usable ? shadow.intensity : 0;
      if (usable) {
        shadowMatrix.value.copy(shadow.matrix);
        shadowTexel.value.set(shadow.radius / shadow.mapSize.x, shadow.radius / shadow.mapSize.y);
      }
      eye.value.copy(camera.matrixWorld);
    },
  };
}
