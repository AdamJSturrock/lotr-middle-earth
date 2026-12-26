"""Bake both walking robes with ThreadFit (MIT, github.com/ycwdjb599-hub/ThreadFit).

    node tools/crossing/robes/export-walk.mjs walk.json
    python3 tools/crossing/robes/bake.py walk.json /path/to/ThreadFit/ThreadFit public/crossing/robes

See README.md in this folder for building ThreadFit. Coordinates in the output are the character's bind space, in
metres, +Y up and +Z forward. Each file is a grid of offsets from the hanging
robe, so the original scan keeps its shape at rest.
"""
import json, struct, sys, tempfile
from pathlib import Path
import numpy as np

HZ, OUT_HZ, UNIT = 60, 30, 1 / 32767
# file -> simulation grid, saved grid, closed around the body. `give` is the
# spare cloth gathered in the pleats, which a long stride opens out.
ROBES = {
    'saruman': dict(sim=(46, 29), save=(24, 15), closed=False, material='linen', give=.047),
    'grima': dict(sim=(40, 64), save=(20, 32), closed=True, material='cotton', give=.30),
}
FLOOR = 0.02
HEELS = [3, 6]  # shape the guide, but must not scoop the hem off the floor


def rest(name, rows, cols):
    d = np.linspace(0, 1, rows)[:, None]
    if name == 'saruman':
        # trainRestPositions in musterTrain.mjs
        s = np.linspace(-1, 1, cols)[None]
        x = s * (.18 + .13 * d * d)
        y = np.broadcast_to(1.49 + (.05 - 1.49) * d, x.shape)
        z = -.13 - .08 * d + s * s * .065
        return np.stack([x, y, z], -1)
    # A closed skirt from the hip. Column 0 is the centre front (+Z).
    a = np.arange(cols)[None] * 2 * np.pi / cols
    r = .185 + .125 * d
    y = np.broadcast_to(1.0 + (.05 - 1.0) * d, (rows, cols))
    return np.stack([r * np.sin(a), y, .88 * r * np.cos(a)], -1)


def to_z_up(v):
    v = np.asarray(v, 'd')
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def from_z_up(v):
    return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)


def limbs(frame):
    """Hips, thighs, shins and boots as [ax ay az ra bx by bz rb]."""
    out = []
    (lh, _, _), (rh, _, _) = frame['legs']
    up = np.array([0, .03, 0])
    out.append([*(np.array(lh) * [.6, 1, 1] + up), .105, *(np.array(rh) * [.6, 1, 1] + up), .105])
    for hip, knee, ankle in frame['legs']:
        # The toe is meant to step out from under the front hem.
        toe = np.array(ankle) + [0, -.03, .02]
        heel = np.array(ankle) + [0, -.03, -.045]
        out += [[*hip, .085, *knee, .062], [*knee, .062, *ankle, .045], [*heel, .043, *toe, .038]]
    out = np.array(out)
    out[:, :3], out[:, 4:7] = to_z_up(out[:, :3]), to_z_up(out[:, 4:7])
    return out


def ease_in(legs, u):
    """Step from a standing pose into the first frame of the walk."""
    stand = [[[s * .095, .975, 0], [s * .095, .53, 0], [s * .095, .085, 0]] for s in (1, -1)]
    return (np.array(stand) * (1 - u) + np.array(legs) * u).tolist()


def depth(x, caps):
    """How far each point sits inside the nearest limb. Negative is clear."""
    best = np.full(len(x), -9.)
    for q in caps:
        a, b = q[:3], q[4:7]
        u = np.clip((x - a) @ (b - a) / max(1e-9, (b - a) @ (b - a)), 0, 1)
        gap = np.linalg.norm(x - a - u[:, None] * (b - a), axis=1) - (q[3] + u * (q[7] - q[3]))
        best = np.maximum(best, -gap)
    return best


def drape_over(shape, frame, closed, margin=.014):
    """The robe pulled around both legs: the convex wrap at each height, hanging
    from whatever is above it. ThreadFit adds weight, lag and contact to this.
    With a fixed guide, a long stride passes straight through the cloth."""
    rows, cols = shape.shape[:2]
    y = shape[:, 0, 1]
    flat = shape[..., [0, 2]]
    own = np.linalg.norm(flat, axis=-1)
    ray = flat / own[..., None]
    a = np.arange(72) * np.pi / 36
    normal = np.stack([np.sin(a), np.cos(a)], -1)
    # The body itself keeps the middle of every section covered.
    support = np.full((rows, len(a)), .10)
    for q in limbs(frame):
        p0, p1 = from_z_up(q[:3]), from_z_up(q[4:7])
        for u in np.linspace(0, 1, 15):
            p, r = p0 + u * (p1 - p0), q[3] + u * (q[7] - q[3]) + margin
            across = np.sqrt(np.maximum(0, r * r - (y - p[1]) ** 2))[:, None]
            support = np.where(across > 0, np.maximum(support, normal @ p[[0, 2]] + across), support)
    facing = np.einsum('rcj,nj->rcn', ray, normal)
    reach = np.where(facing > .05, support[:, None] / np.maximum(facing, 1e-6), np.inf).min(-1)
    # Full cloth hangs in towards the shins, but not underneath a raised knee.
    for r in range(1, rows):
        reach[r] = np.maximum(reach[r], reach[r - 1] - .006)
    reach = np.maximum(reach, own * (.90 if closed else 1))
    for _ in range(3):
        pad = np.pad(reach, ((0, 0), (1, 1)), mode='wrap' if closed else 'edge')
        side = .25 * pad[:, :-2] + .5 * reach + .25 * pad[:, 2:]
        pad = np.pad(side, ((1, 1), (0, 0)), mode='edge')
        reach = np.maximum(reach, .25 * pad[:-2] + .5 * side + .25 * pad[2:])
    fade = np.clip(np.linspace(0, 1, rows) / .22, 0, 1)[:, None]
    reach = own + (reach - own) * fade * fade * (3 - 2 * fade)
    out = shape.copy()
    out[..., [0, 2]] = ray * reach[..., None]
    return out


def bake(name, track, api):
    Panel, compile_outfit, Cloth = api
    cfg = ROBES[name]
    rows, cols = cfg['sim']
    shape = rest(name, rows, cols)
    base = to_z_up(shape)
    d = np.linspace(0, 1, rows)[:, None]
    pin = np.broadcast_to(np.clip(d / .22, 0, 1), (rows, cols)).copy()
    if name == 'saruman':
        # The side edges are sewn to the front of the robe. Left loose, they
        # hook around a passing calf and flick free.
        edge = np.minimum(1, .30 + 3 * np.linspace(0, 1, cols) * (1 - np.linspace(0, 1, cols)))
        pin *= edge
    frames = track['frames']
    record, inside, still, stretch = [], [], [], []
    ids = np.arange(rows * cols).reshape(rows, cols)
    warp = np.c_[ids[:-1].ravel(), ids[1:].ravel()]
    flat = base.reshape(-1, 3)
    length = np.linalg.norm(flat[warp[:, 0]] - flat[warp[:, 1]], axis=1)
    with tempfile.TemporaryDirectory() as tmp:
        files = compile_outfit(Path(tmp) / 'robe', [
            Panel(base, pin, cfg['material'], closed=cfg['closed'], reach=.20,
                  extension=cfg['give'])])
        with Cloth(*files) as cloth:
            if cloth.actor.api.fit_capsule_limits(cloth.actor.h, 0, 16, 1.03, 3.):
                raise RuntimeError('ThreadFit rejected the limb contact settings')
            # Settle around the first pose, then pick up the pace smoothly.
            for i in range(-90, len(frames)):
                f = frames[max(0, i)]
                if i < 0:
                    f = dict(f, legs=ease_in(f['legs'], np.clip((i + 90) / 60, 0, 1)))
                c, s = np.cos(f['yaw']), np.sin(f['yaw'])
                # three.js rotation.y, written for Z up
                turn = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
                vel = to_z_up(f['v']) * np.clip((i + 90) / 60, 0, 1)
                caps = limbs(f)
                poses = {0: to_z_up(drape_over(shape, f, cfg['closed'])).reshape(-1, 3).astype('f')}
                x = cloth.step(root=vel, rotation=turn, capsules=np.delete(caps, HEELS, 0), poses=poses)[0][:rows * cols].astype('d')
                if not np.isfinite(x).all():
                    raise RuntimeError(f'{name}: unstable at frame {i}')
                if i < 0:
                    continue
                record.append(x.reshape(rows, cols, 3).copy())
                inside.append(depth(x, np.delete(caps, HEELS, 0)).max())
                still.append(depth(flat, np.delete(caps, HEELS, 0)).max())
                stretch.append((np.linalg.norm(x[warp[:, 0]] - x[warp[:, 1]], axis=1) / length).max())
    move = from_z_up(np.array(record) - base)
    # Quiet the last trace of solver chatter without lagging the stride.
    pad = np.concatenate([move[:1], move, move[-1:]])
    move = .25 * pad[:-2] + .5 * pad[1:-1] + .25 * pad[2:]
    y0 = rest(name, rows, cols)[..., 1]
    move[..., 1] = np.maximum(move[..., 1], FLOOR - y0)
    # Hand back to the authored hang one second after the last step.
    t = np.arange(len(move)) / HZ
    u = np.clip(track['tEnd'] + 1 - t, 0, 1)
    move *= (u * u * (3 - 2 * u))[:, None, None, None]
    return move, dict(inside=np.array(inside), still=np.array(still), stretch=np.array(stretch))


def shrink(name, move):
    rows, cols = ROBES[name]['save']
    h, w = move.shape[1:3]
    r = np.linspace(0, h - 1, rows)
    c = np.arange(cols) * w / cols if ROBES[name]['closed'] else np.linspace(0, w - 1, cols)
    r0, c0 = np.minimum(r.astype(int), h - 2), c.astype(int)
    if not ROBES[name]['closed']:
        c0 = np.minimum(c0, w - 2)
    fr, fc = (r - r0)[:, None, None], (c - c0)[None, :, None]
    at = lambda i, j: move[:, i][:, :, j % w]
    top = at(r0, c0) * (1 - fc) + at(r0, c0 + 1) * fc
    low = at(r0 + 1, c0) * (1 - fc) + at(r0 + 1, c0 + 1) * fc
    out = top * (1 - fr) + low * fr
    out[:, 0] = 0
    return out[::HZ // OUT_HZ]


def save(path, move):
    n, rows, cols, _ = move.shape
    if np.abs(move).max() >= 1:
        raise ValueError('Offsets exceed the file range')
    body = np.round(move / UNIT).astype('<i2')
    path.write_bytes(struct.pack('<4s5H', b'ROBE', 1, OUT_HZ, n, rows, cols) + b'\0\0' + body.tobytes())


def main(walk, threadfit, out):
    sys.path.insert(0, str(Path(threadfit).resolve()))
    from threadfit import Panel, compile_outfit, Cloth
    tracks = json.loads(Path(walk).read_text())
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for name in ROBES:
        move, report = bake(name, tracks[name], (Panel, compile_outfit, Cloth))
        small = shrink(name, move)
        save(out / f'{name}.bin', small)
        jump = np.linalg.norm(np.diff(move, axis=0), axis=-1).max()
        size = np.linalg.norm(move, axis=-1)
        print(f"{name}: {small.shape}, limbs inside cloth {1e3*report['inside'].max():.1f} mm "
              f"({(report['inside'] > .005).sum()} of {len(move)} frames past 5 mm), "
              f"unsimulated {1e3*report['still'].max():.1f} mm ({(report['still'] > .005).sum()} frames), "
              f"stretch {report['stretch'].max():.2f}, largest move {size.max():.3f} m, step {jump:.4f} m, "
              f"x {np.abs(small[..., 0]).max():.3f} z {small[..., 2].min():.3f}..{small[..., 2].max():.3f} y {small[...,1].max():.3f}")
        if '--debug' in sys.argv:
            np.save(out / f'{name}-debug.npy', move)


if __name__ == '__main__':
    main(*sys.argv[1:4])
