// WASD and arrow-key camera movement for the crossing lab's scenes.
// Keys are read by position (event.code), so WASD sits under the same
// fingers on every keyboard layout.

const forwardKeys = ['KeyW', 'ArrowUp'], backKeys = ['KeyS', 'ArrowDown'];
const rightKeys = ['KeyD', 'ArrowRight'], leftKeys = ['KeyA', 'ArrowLeft'];
const upKeys = ['KeyE'], downKeys = ['KeyQ'];
const shiftKeys = ['ShiftLeft', 'ShiftRight'];
const moving = new Set([...forwardKeys, ...backKeys, ...rightKeys, ...leftKeys, ...upKeys, ...downKeys]);

/** Share of the reach covered in a second, and how much faster Shift goes. */
export const pace = 0.9;
export const sprint = 3;
/** A dropped frame or a tab in the background moves no further than this. */
export const longestStep = 0.1;

/** How far the held keys move the camera in `seconds`: forward, right and
 *  up, in the units of `reach`. Speed is a share of the reach (the camera's
 *  distance to what it looks at), so it feels the same close in and far
 *  out; a diagonal is no faster than straight on. */
export function glide(held, seconds, reach) {
  const axis = (plus, minus) => (plus.some(k => held.has(k)) ? 1 : 0) - (minus.some(k => held.has(k)) ? 1 : 0);
  const forward = axis(forwardKeys, backKeys), right = axis(rightKeys, leftKeys), up = axis(upKeys, downKeys);
  const step = Math.min(Math.max(seconds, 0), longestStep) * reach * pace * (shiftKeys.some(k => held.has(k)) ? sprint : 1);
  const across = Math.hypot(forward, right) || 1;
  return { forward: forward * step / across, right: right * step / across, up: up * step };
}

/** The ground move, [x, y, z] with y up, for a camera at `from` looking at
 *  `to`: forward is the look direction laid flat. Looking straight down,
 *  forward is the camera's own up, `top`. */
export function groundMove(from, to, top, { forward, right, up }) {
  let fx = to[0] - from[0], fz = to[2] - from[2];
  if (Math.hypot(fx, fz) < 1e-6 * Math.max(1, Math.abs(to[1] - from[1]))) [fx, fz] = [top[0], top[2]];
  const length = Math.hypot(fx, fz) || 1;
  fx /= length; fz /= length;
  // Right is forward turned a quarter clockwise seen from above.
  return [fx * forward - fz * right, up, fz * forward + fx * right];
}

/** The movement keys held now, kept up to date until `signal` aborts. Keys
 *  typed into a field, or pressed with Cmd, Ctrl or Alt (shortcuts), are
 *  left alone; leaving the window lets go of everything. */
export function heldKeys(signal) {
  const held = new Set();
  const typing = (target) => target instanceof Element && (target.matches('input, select, textarea') || target.isContentEditable || !!target.closest('dialog[open]'));
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) { held.clear(); return; }
    if (typing(e.target)) return;
    if (shiftKeys.includes(e.code)) held.add(e.code);
    if (!moving.has(e.code)) return;
    held.add(e.code);
    // Arrow keys would otherwise scroll the page.
    e.preventDefault();
  }, { signal });
  window.addEventListener('keyup', (e) => held.delete(e.code), { signal });
  window.addEventListener('blur', () => held.clear(), { signal });
  return held;
}

/** A clock for the frame loop: seconds since the last call, 0 the first time. */
export function ticker() {
  let previous;
  return (now) => {
    const seconds = previous === undefined ? 0 : (now - previous) / 1000;
    previous = now;
    return seconds;
  };
}

/** Moves a three.js OrbitControls' camera and target together over the
 *  ground. Call the returned function every frame with the frame's time in
 *  ms. The camera is never moved below `floor`. */
export function orbitKeys(controls, signal, { floor = 0.5 } = {}) {
  const held = heldKeys(signal), tick = ticker();
  const camera = controls.object, target = controls.target;
  return (now) => {
    const seconds = tick(now);
    if (!held.size) return;
    const move = glide(held, seconds, camera.position.distanceTo(target));
    if (!move.forward && !move.right && !move.up) return;
    const top = [camera.matrixWorld.elements[4], camera.matrixWorld.elements[5], camera.matrixWorld.elements[6]];
    const [x, y, z] = groundMove(camera.position.toArray(), target.toArray(), top, move);
    const lift = Math.max(y, Math.min(0, floor - camera.position.y));
    camera.position.x += x; camera.position.y += lift; camera.position.z += z;
    target.x += x; target.y += lift; target.z += z;
    controls.update();
  };
}
