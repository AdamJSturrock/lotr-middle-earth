#!/usr/bin/env python3
"""Recover how the film's camera moved in one shot, and compare it with the engine's camera.

    python solve_shot.py output/film 6

Needs a finished `npm run film:match`. Marks are found and followed through every film frame
automatically. If the camera travelled, Blender Anything's solver (blender-anything/solve_scene.py)
places it in 3D. If it only turned or zoomed there is no depth to solve, so the turn is measured instead.

The engine's own cameras supply the scale and starting guess. The result is the shape of the move, laid
over the engine's path as closely as it will go. It cannot see an offset shared by the whole shot; that is
what the framing advice in the report is for. The solver holds one focal length, so a zoom during a
travelling shot will spoil it.
"""
import json, math, os, sys
import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, 'blender-anything'))
import solve_scene
from match import load, save

ENGINE_TO_SOLVER = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)      # y up to z up


def engine_camera(c, h):
    """Position, rows of right/down/forward, and focal length in pixels, in the solver's axes."""
    M = np.array(c['matrix'], float).reshape(4, 4).T; R = np.stack([M[:3, 0], -M[:3, 1], -M[:3, 2]])
    R = R / np.linalg.norm(R, axis=1, keepdims=True)
    return ENGINE_TO_SOLVER @ M[:3, 3], R @ ENGINE_TO_SOLVER.T, h / 2 / math.tan(math.radians(c['fov']) / 2)


def angles(R):
    """Yaw, pitch and roll as solve_scene.cam_R defines them."""
    fw = R[2]; yaw, pitch = math.atan2(fw[1], fw[0]), math.asin(np.clip(fw[2], -1, 1)); flat = solve_scene.cam_R([yaw, pitch, 0.0])
    return yaw, pitch, math.atan2(-R[0] @ flat[1], R[0] @ flat[0])


def follow(images, keys, most=350):
    """Tracks [{key: (x, y)}] of corners seen in the key frames, checked by following each one back again."""
    gray = [cv2.cvtColor(i, cv2.COLOR_BGR2GRAY) for i in images]; opt = dict(winSize=(21, 21), maxLevel=4, criteria=(3, 30, .01)); tracks = []; live, ids = np.zeros((0, 2), np.float32), []; keys = set(keys)
    for n, g in enumerate(gray):
        if n and len(live):
            q, ok, _ = cv2.calcOpticalFlowPyrLK(gray[n - 1], g, live[:, None], None, **opt); b, ok2, _ = cv2.calcOpticalFlowPyrLK(g, gray[n - 1], q, None, **opt); q = q[:, 0]
            keep = (ok[:, 0] > 0) & (ok2[:, 0] > 0) & (np.linalg.norm(b[:, 0] - live, axis=1) < .7) & (q > 4).all(1) & (q[:, 0] < g.shape[1] - 4) & (q[:, 1] < g.shape[0] - 4); live, ids = q[keep], [i for i, k in zip(ids, keep) if k]
        if n in keys:
            for i, p in zip(ids, live): tracks[i][n] = p.astype(float)
            if len(live) < most:
                mask = np.full(g.shape, 255, np.uint8)
                for p in live: cv2.circle(mask, (int(p[0]), int(p[1])), 14, 0, -1)
                new = cv2.goodFeaturesToTrack(g, most - len(live), .008, 14, mask=mask)
                if new is not None:
                    for p in new[:, 0]: ids.append(len(tracks)); tracks.append({n: p.astype(float)})
                    live = np.vstack([live, new[:, 0]])
    return [t for t in tracks if len(t) > 1]


def pairs(tracks, a, b): return [np.float32([t[k] for t in tracks if a in t and b in t]).reshape(-1, 2) for k in (a, b)]


def drop_movers(tracks, keys):
    """Remove marks that break the camera's geometry between neighbours: actors, banners, soldiers."""
    bad = {}; cv2.setRNGSeed(1)
    for a, b in zip(keys, keys[1:]):
        T = [t for t in tracks if a in t and b in t]
        if len(T) < 12: continue
        _, ok = cv2.findFundamentalMat(*pairs(T, a, b), cv2.USAC_MAGSAC, 1.2, .999, 5000)
        if ok is None: continue
        for t, k in zip(T, ok[:, 0]): bad[id(t)] = bad.get(id(t), 0) + (not k)
    return [t for t in tracks if not bad.get(id(t))]


def turn_between(R, zoom):
    """Zoom, roll, pan right and tilt up, in degrees, for a rotation from one camera's axes to the next."""
    v, r = R @ np.array([0, 0, 1.0]), R @ np.array([1.0, 0, 0])
    return [float(zoom), math.degrees(math.atan2(r[1], r[0])), -math.degrees(math.atan2(v[0], v[2])), math.degrees(math.atan2(v[1], v[2]))]


def turn_fit(p, q, f, zoom):
    """Best pure rotation for one zoom, ignoring marks it cannot explain. Returns it with the pixel misses."""
    ray = lambda x, f: (lambda d: d / np.linalg.norm(d, axis=1, keepdims=True))(np.column_stack([x / f, np.ones(len(x))])); A, B = ray(p, f), ray(q, f * zoom); w = np.ones(len(p))
    for _ in range(12):
        U, _, V = np.linalg.svd((B * w[:, None]).T @ A); R = U @ np.diag([1, 1, np.sign(np.linalg.det(U @ V))]) @ V; X = A @ R.T; e = np.linalg.norm(f * zoom * X[:, :2] / np.maximum(X[:, 2:], .05) - q, axis=1); w = 1 / (1 + (e / 1.5) ** 2)
    return R, e


def flat_move(tracks, keys, focal, size):
    """Turn and zoom between neighbours, and the share of marks that no turn or zoom explains (travel)."""
    out, off = [], []; c = np.array(size) / 2
    for a, b, f in zip(keys, keys[1:], focal):
        p, q = pairs(tracks, a, b)
        if len(p) < 8: out.append(None); continue
        p, q = p.astype(float) - c, q.astype(float) - c; cost = lambda z: np.minimum(turn_fit(p, q, f, z)[1], 6).mean(); grid = np.geomspace(.6, 1.65, 41); k = grid[np.argmin([cost(z) for z in grid])]; step = .012
        while step > 2e-4: k = min((k, k * (1 + step), k / (1 + step)), key=cost); step *= .7
        R, e = turn_fit(p, q, f, k); out.append(turn_between(R, k)); off.append((e > 2).mean())
    return out, float(np.median(off)) if off else 0.0


def engine_turn(A, B):
    """The engine's own turn and zoom between two cameras, in the same measure."""
    return turn_between(B[1] @ A[1].T, B[2] / A[2])


def solve_travel(tracks, keys, cams, size, log=print):
    """Blender Anything's bundle adjustment on the tracks, started from the engine's cameras."""
    f = float(np.median([c[2] for c in cams])); points = {}; ranked = sorted(tracks, key=len, reverse=True); seen = {k: 0 for k in range(len(keys))}; order = {k: i for i, k in enumerate(keys)}; reach = []
    for n, t in enumerate(ranked):
        if len(t) < 3 or all(seen[order[k]] >= 28 for k in t): continue
        for k in t: seen[order[k]] += 1
        rays = [solve_scene.ray(f, 0, size, cams[order[k]][0], cams[order[k]][1], p) for k, p in t.items()]; point = {'obs': {str(order[k] + 1): [round(float(x), 2) for x in p] for k, p in t.items()}}
        A = sum(np.eye(3) - np.outer(d, d) for _, d in rays); X = np.linalg.lstsq(A, sum((np.eye(3) - np.outer(d, d)) @ o for o, d in rays), rcond=None)[0]
        spread = max(math.degrees(math.acos(np.clip(a[1] @ b[1], -1, 1))) for a in rays for b in rays)
        if spread > .8 and all((X - o) @ d > 0 for o, d in rays): point['init'] = X.tolist(); reach.append(np.linalg.norm(X - rays[0][0]))
        points[f'mark {n}'] = point
    if len(reach) < 6: return None, points
    travel = max(np.linalg.norm(a[0] - b[0]) for a in cams for b in cams)
    cfg = {'image_size': list(size), 'focal_guess': f, 'scale_hint': float(np.clip(max(np.median(reach) / 3, travel / 3), .3, 300)), 'points': points,
           'cameras': {str(i + 1): [*c[0].tolist(), *np.degrees(angles(c[1])).tolist()] for i, c in enumerate(cams)}}
    try: return solve_scene.solve(cfg, log), points
    except (SystemExit, np.linalg.LinAlgError) as e: log(f'the solver gave up: {e}'); return None, points


def lay_over(solved, engine):
    """Scale, turn and shift that bring the solved positions closest to the engine's."""
    a, b = solved.mean(0), engine.mean(0); P, Q = solved - a, engine - b; U, S, V = np.linalg.svd(Q.T @ P); D = np.diag([1, 1, np.sign(np.linalg.det(U @ V))]); R = U @ D @ V
    s = (S * np.diag(D)).sum() / max((P ** 2).sum(), 1e-12); return s, R, b - s * R @ a


def analyse(images, keys, cams, log=print):
    size = images[0].shape[1], images[0].shape[0]; found = follow(images, keys); tracks = drop_movers(found, keys); f = float(np.median([c[2] for c in cams]))
    out = {'marks': len(tracks), 'dropped': len(found) - len(tracks)}; steps, depth = flat_move(tracks, keys, [c[2] for c in cams], size); out['depth'] = depth
    if sum(s is not None for s in steps) < len(steps): out['gaps'] = [i + 1 for i, s in enumerate(steps) if s is None]
    engine = [engine_turn(a, b) for a, b in zip(cams, cams[1:])]
    out['turn'] = [None if s is None else {'film': dict(zip(('zoom', 'roll', 'pan', 'tilt'), s)), 'engine': dict(zip(('zoom', 'roll', 'pan', 'tilt'), e))} for s, e in zip(steps, engine)]
    if depth < .2: out['kind'] = 'turn or zoom'; return out
    solution, _ = solve_travel(tracks, keys, cams, size, log)
    ids = [] if solution is None else [int(k) - 1 for k, c in solution['cameras'].items() if c['n_marks'] >= 6]
    if len(ids) < 3 or solution['median_px'] > 2.5: out['kind'] = 'unsolved'; return out
    P, Q = np.array([solution['cameras'][str(i + 1)]['pos'] for i in ids]), np.array([cams[i][0] for i in ids]); s, R, t = lay_over(P, Q); laid = s * P @ R.T + t; back = ENGINE_TO_SOLVER.T; span = float(np.linalg.norm(Q - Q.mean(0), axis=1).max() * 2)
    out.update(kind='travel', median_px=solution['median_px'], focal=solution['f'], focalEngine=f, solved=len(ids), of=len(keys), span=span, path=[])
    for k, i in enumerate(ids):
        Rf = np.array(solution['cameras'][str(i + 1)]['R']) @ R.T; turn = math.degrees(math.acos(np.clip((np.trace(Rf @ cams[i][1].T) - 1) / 2, -1, 1)))
        out['path'].append({'key': i, 'film': (back @ laid[k]).tolist(), 'engine': (back @ Q[k]).tolist(), 'apart': float(np.linalg.norm(laid[k] - Q[k])), 'turn': turn})
    return out


def main(out, shot):
    plan, clip = load(out, 'plan.json'), load(out, 'clip.json'); S = [s for s in plan['samples'] if s['shot'] == shot]; C = load(out, 'renders', 'film-cameras.json')
    if len(S) < 3: sys.exit(f'shot {shot} is not in this run')
    cap = cv2.VideoCapture(clip['path']); x0, y0, x1, y1 = clip['box']; images = []; first = S[0]['frame']
    for n in range(S[-1]['frame'] + 1):
        if not cap.grab(): sys.exit('the clip ended early')
        if n >= first: images.append(cv2.resize(cap.retrieve()[1][y0:y1, x0:x1], (1200, 500), interpolation=cv2.INTER_AREA))
    r = analyse(images, [s['frame'] - first for s in S], [engine_camera(C[f"r_{s['id']:03d}"], 500) for s in S]); r['shot'] = shot
    for p in r.get('path', []): p['t'] = S[p.pop('key')]['t']
    name = f'camera-{shot:02d}.json'; save(r, out, name)
    print(f"\nshot {shot}: {r['kind']}. {r['marks']} marks followed, {r['dropped']} dropped for moving on their own.")
    if r['kind'] == 'travel':
        print(f"solved {r['solved']} of {r['of']} cameras, marks miss by {r['median_px']:.2f} px. The engine's move spans {r['span']:.2f} m.\n   time   film camera (engine x, y, z)     apart    turned")
        for p in r['path']: print(f"{p['t']:7.2f}   {p['film'][0]:9.2f} {p['film'][1]:9.2f} {p['film'][2]:9.2f}   {p['apart']:6.2f} m {p['turn']:6.2f} deg")
    else:
        if r['kind'] == 'unsolved': print('The camera travelled, but the marks do not agree well enough to place it. These are flat estimates only.')
        print('   from      to    zoom film/engine      pan right        tilt up   (degrees)')
        for a, b, t in zip(S, S[1:], r['turn']):
            print(f"{a['t']:7.2f} {b['t']:7.2f}   " + ('too few marks' if t is None else f"{t['film']['zoom']:.3f} / {t['engine']['zoom']:.3f}   " + '   '.join(f"{t['film'][k]:+.2f} / {t['engine'][k]:+.2f}" for k in ('pan', 'tilt'))))
    print('wrote', os.path.join(out, name))


if __name__ == '__main__':
    if len(sys.argv) != 3 or not sys.argv[2].isdigit(): sys.exit(__doc__)
    main(sys.argv[1], int(sys.argv[2]))
