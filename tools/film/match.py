#!/usr/bin/env python3
"""Score renders against the film: framing, colour and detail, per shot.

    python match.py frames output/film clip.mp4    cut the film frames named in plan.json
    python match.py score  output/film             write scores.json and report.html

Normally run through `npm run film:match`. Scores rank the shots against each other and against earlier
runs. They are not a percentage of "how real" a shot looks.
"""
import argparse, base64, html, json, math, os, sys
import cv2
import numpy as np

WIDE = 960, 400                    # working size, the film's 12:5
WEIGHT = {'framing': .4, 'colour': .35, 'detail': .25}


# ------------------------------------------------------------------ film frames
def picture_box(images, aspect=2.4):
    """The active picture inside black bars, from the brightest value each row and column ever reaches."""
    top = np.max([im.max(2) for im in images], 0); h, w = top.shape
    rows, cols = [np.flatnonzero(np.percentile(top, 98, axis=k) > 24) for k in (1, 0)]
    if not len(rows) or not len(cols): return 0, 0, w, h
    y0, y1, x0, x1 = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
    # A dark shot can hide an edge. Bars are symmetrical, so trust the wider side, then cut to 12:5.
    y0 = min(y0, h - y1); x0 = min(x0, w - x1); y1, x1 = h - y0, w - x0
    if (x1 - x0) / (y1 - y0) < aspect: e = round((x1 - x0) / aspect); y0 = (h - e) // 2; y1 = y0 + e
    else: e = round((y1 - y0) * aspect); x0 = (w - e) // 2; x1 = x0 + e
    return int(x0), int(y0), int(x1), int(y1)


def read_clip(path, wanted, size=None):
    """{frame number: image}. Decodes in order: seeking by number is unreliable with B-frames."""
    cap = cv2.VideoCapture(path); wanted, out, i = set(wanted), {}, 0
    if not cap.isOpened(): sys.exit('cannot open ' + path)
    while wanted and i <= max(wanted):
        if not cap.grab(): break
        if i in wanted:
            im = cap.retrieve()[1]; out[i] = im if size is None else cv2.resize(im, size, interpolation=cv2.INTER_AREA)
        i += 1
    cap.release()
    lost = sorted(wanted - set(out))
    if lost: sys.exit(f'{path} ends at frame {i}; the plan needs frame {lost[-1]}')
    return out


def cut_frames(out, clip):
    plan = load(out, 'plan.json'); os.makedirs(os.path.join(out, 'frames'), exist_ok=True)
    got = read_clip(clip, [s['frame'] for s in plan['samples']]); x0, y0, x1, y1 = box = picture_box(list(got.values()))
    for s in plan['samples']:
        cv2.imwrite(os.path.join(out, 'frames', f"f_{s['id']:03d}.jpg"), got[s['frame']][y0:y1, x0:x1], [cv2.IMWRITE_JPEG_QUALITY, 96])
    save({'path': os.path.abspath(clip), 'box': box}, out, 'clip.json')
    print(f'{len(got)} film frames, active picture {x1 - x0}x{y1 - y0} at {x0},{y0}')


# ------------------------------------------------------------------ framing
def edges(im, blur):
    """Edge strength with the lighting divided out, so a differently lit render can still be lined up."""
    g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.2)
    m = np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1))
    m = m / (cv2.GaussianBlur(m, (0, 0), 24) + 4)
    return cv2.GaussianBlur(np.minimum(m, 3), (0, 0), blur)


def similarity(scale, roll, dx, dy, w, h):
    """2x3 matrix taking render pixels to film pixels, about the picture centre. Roll is clockwise on screen."""
    c, s = scale * math.cos(roll), scale * math.sin(roll); cx, cy = w / 2, h / 2
    return np.float32([[c, -s, cx + dx - c * cx + s * cy], [s, c, cy + dy - s * cx - c * cy]])


def agreement(film, moved, mask):
    a, b = film[mask], moved[mask]
    if len(a) < .3 * film.size: return -1.0
    a, b = a - a.mean(), b - b.mean(); return float((a * b).sum() / (math.sqrt((a * a).sum() * (b * b).sum()) + 1e-9))


def align(render, film):
    """Zoom, roll and shift that lay the render over the film frame, with how far to trust it (0 to 1)."""
    w, h = 480, 200; R, F = [cv2.resize(i, (w, h), interpolation=cv2.INTER_AREA) for i in (render, film)]
    r, f = edges(R, 2.5), edges(F, 2.5); pad = 70; best = []
    for scale in np.geomspace(.72, 1.38, 25):
        m = similarity(scale, 0, 0, 0, w, h); part = cv2.warpAffine(r, m, (w, h)); seen = cv2.warpAffine(np.ones_like(r), m, (w, h)) > .99
        ys, xs = np.flatnonzero(seen.any(1)), np.flatnonzero(seen.any(0)); part = part[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]
        ph, pw = part.shape; iy, ix = ph // 6, pw // 6; core = part[iy:ph - iy, ix:pw - ix]
        big = cv2.copyMakeBorder(f, pad, pad, pad, pad, cv2.BORDER_REFLECT)
        if core.shape[0] > big.shape[0] or core.shape[1] > big.shape[1]: continue
        hit = cv2.matchTemplate(big, core, cv2.TM_CCOEFF_NORMED); y, x = np.mgrid[:hit.shape[0], :hit.shape[1]]
        dx, dy = x - pad - xs[0] - ix, y - pad - ys[0] - iy; hit = np.where((abs(dx) <= .3 * w) & (abs(dy) <= .3 * h), hit, -1)
        k = np.unravel_index(hit.argmax(), hit.shape); best.append((float(hit[k]), scale, float(dx[k]), float(dy[k])))
    best.sort(reverse=True); r1, f1 = edges(R, 1.6), edges(F, 1.6); ones = np.ones_like(r1); found = None
    def value(p):
        m = similarity(*p, w, h); return agreement(f1, cv2.warpAffine(r1, m, (w, h)), cv2.warpAffine(ones, m, (w, h)) > .99)
    starts = [(1.0, 0.0, 0.0, 0.0)] + [(s, 0.0, x, y) for _, s, x, y in best[:5]]
    for p in starts:
        p = list(p); v = value(p); step = [.03, .02, 3.0, 3.0]                       # pattern search: no gradients to be fooled by
        while step[2] > .08:
            moved = False
            for i in range(4):
                for sign in (1, -1):
                    q = list(p); q[i] += sign * step[i]; u = value(q)
                    if u > v + 1e-6: p, v, moved = q, u, True
            if not moved: step = [s / 2 for s in step]
        if found is None or v > found[0]: found = (v, [float(x) for x in p])
    v, (scale, roll, dx, dy) = found
    # Unrelated pictures reached .33 by chance in trials, so nothing below .36 counts as a match.
    trust = float(np.clip((v - .36) / .3, 0, 1)); k = WIDE[0] / w
    return {'scale': scale, 'roll': math.degrees(roll), 'dx': dx * k, 'dy': dy * k, 'match': v, 'trust': trust}


def camera_move(a, camera):
    """The same offset as engine camera changes. Turning right moves the picture left."""
    fov = camera['fov']; f = WIDE[1] / 2 / math.tan(math.radians(fov) / 2)
    return {'fov': fov, 'fovTo': math.degrees(2 * math.atan(math.tan(math.radians(fov) / 2) / a['scale'])),
            'panRight': -math.degrees(math.atan(a['dx'] / (f * a['scale']))), 'tiltDown': -math.degrees(math.atan(a['dy'] / (f * a['scale']))), 'rollRight': -a['roll']}


def framing_score(a):
    """Points lost for how far the corners of the picture have to travel, as a share of its height."""
    m = similarity(a['scale'], math.radians(a['roll']), a['dx'], a['dy'], *WIDE); c = np.float32([[0, 0], [WIDE[0], 0], [0, WIDE[1]], list(WIDE)])
    return float(100 * math.exp(-np.linalg.norm(c @ m[:, :2].T + m[:, 2] - c, axis=1).mean() / WIDE[1] / .2))


# ------------------------------------------------------------------ colour and detail
def linear(im):
    x = im.astype(np.float32) / 255; return np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)


def colour(render, film, mask):
    """Exposure in stops, white balance, contrast and saturation, plus the mean Lab distance of a coarse mosaic."""
    out = {}; mr, mf = [linear(i)[mask] for i in (render, film)]; lum = np.float32([.0722, .7152, .2126])
    yr, yf = mr @ lum, mf @ lum; ar, af = mr.mean(0) + 1e-4, mf.mean(0) + 1e-4
    out['stops'] = float(np.log2((np.exp(np.log(yf + .002).mean())) / np.exp(np.log(yr + .002).mean())))
    out['red'], out['blue'] = [float((af[c] / af[1]) / (ar[c] / ar[1])) for c in (2, 0)]
    lab = [cv2.cvtColor(i.astype(np.float32) / 255, cv2.COLOR_BGR2Lab) for i in (render, film)]; r, f = [i[mask] for i in lab]
    out['contrast'] = float(f[:, 0].std() / max(r[:, 0].std(), 1e-3))
    out['saturation'] = float(np.hypot(f[:, 1], f[:, 2]).mean() / max(np.hypot(r[:, 1], r[:, 2]).mean(), 1e-3))
    m = mask.astype(np.float32); share = cv2.resize(m, (24, 10), interpolation=cv2.INTER_AREA)
    tile = [cv2.resize(i * m[..., None], (24, 10), interpolation=cv2.INTER_AREA) / np.maximum(share, 1e-3)[..., None] for i in lab]
    out['deltaE'] = float(np.linalg.norm(tile[0] - tile[1], axis=2)[share > .5].mean()); return out


def detail(render, film, mask):
    """Gradient similarity: do edges of the same strength sit in the same places?"""
    g = []
    for i in (render, film):
        x = cv2.GaussianBlur(cv2.cvtColor(i, cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 2); g.append(np.hypot(cv2.Sobel(x, cv2.CV_32F, 1, 0), cv2.Sobel(x, cv2.CV_32F, 0, 1)))
    a, b = [i[mask] for i in g]; weight = np.maximum(a, b); return float(100 * ((2 * a * b + 20) / (a * a + b * b + 20) * weight).sum() / max(weight.sum(), 1e-6))


def compare(render, film):
    render, film = [cv2.resize(i, WIDE, interpolation=cv2.INTER_AREA) for i in (render, film)]; a = align(render, film)
    # Judge colour and detail on the lined-up picture, so that a shifted camera is not counted three times.
    m = similarity(a['scale'], math.radians(a['roll']), a['dx'], a['dy'], *WIDE) if a['trust'] > .15 else similarity(1, 0, 0, 0, *WIDE)
    laid = cv2.warpAffine(render, m, WIDE); mask = cv2.warpAffine(np.ones(WIDE[::-1], np.float32), m, WIDE) > .99; c = colour(laid, film, mask)
    # A failed alignment cannot say how far off the camera is. It scores nothing and the report says so.
    scores = {'framing': framing_score(a) if a['trust'] > .15 else 0.0, 'colour': 100 * math.exp(-c['deltaE'] / 18), 'detail': detail(laid, film, mask)}
    scores['overall'] = sum(WEIGHT[k] * scores[k] for k in WEIGHT); return {'align': a, 'colour': c, 'scores': scores}


# ------------------------------------------------------------------ advice
def advice(rows):
    out = []; good = [r for r in rows if r['align']['trust'] > .15]; mean = lambda f, L=rows: float(np.mean([f(r) for r in L]))
    if len(good) < len(rows): out.append(f'The picture could not be lined up in {len(rows) - len(good)} of {len(rows)} frames. Check those by eye: the framing or the subject may be very different, or the shot may be too dark or soft to measure.')
    moves = [r['move'] for r in good if r.get('move')]
    if moves:
        avg = {k: float(np.mean([m[k] for m in moves])) for k in moves[0]}; bits = []
        if abs(avg['fovTo'] / avg['fov'] - 1) > .015: bits.append(f"fov {avg['fov']:.1f} to {avg['fovTo']:.1f}")
        for k, plus, minus in (('panRight', 'turn right', 'turn left'), ('tiltDown', 'tilt down', 'tilt up'), ('rollRight', 'roll clockwise', 'roll anticlockwise')):
            if abs(avg[k]) > .12: bits.append(f'{plus if avg[k] > 0 else minus} {abs(avg[k]):.2f} degrees')
        if bits: out.append('Camera: ' + ', '.join(bits) + '.')
        if len(good) > 1:
            a, b = good[0]['align'], good[-1]['align']; drift = math.hypot(b['dx'] - a['dx'], b['dy'] - a['dy']) / WIDE[0]; zoom = b['scale'] / a['scale']
            if drift > .02 or abs(zoom - 1) > .03: out.append(f'The camera move differs: the offset changes by {drift:.1%} of the picture width and {zoom - 1:+.1%} zoom between the first and last frame.')
    c = {k: mean(lambda r: r['colour'][k]) for k in ('stops', 'red', 'blue', 'contrast', 'saturation')}; bits = []
    if abs(c['stops']) > .15: bits.append(f"{'brighten' if c['stops'] > 0 else 'darken'} by {abs(c['stops']):.2f} stops")
    if abs(c['red'] - 1) > .05: bits.append(f"red x{c['red']:.2f}")
    if abs(c['blue'] - 1) > .05: bits.append(f"blue x{c['blue']:.2f}")
    if abs(c['contrast'] - 1) > .1: bits.append(f"contrast x{c['contrast']:.2f}")
    if abs(c['saturation'] - 1) > .1: bits.append(f"saturation x{c['saturation']:.2f}")
    if bits: out.append('Colour: ' + ', '.join(bits) + '.')
    return out


def load(out, *name):
    with open(os.path.join(out, *name), encoding='utf-8') as f: return json.load(f)


def save(data, out, *name):
    with open(os.path.join(out, *name), 'w', encoding='utf-8') as f: json.dump(data, f, indent=1, ensure_ascii=False)


def score(out):
    plan = load(out, 'plan.json'); path = os.path.join(out, 'renders', 'film-cameras.json'); cams = load(out, 'renders', 'film-cameras.json') if os.path.exists(path) else {}
    faces = load(out, 'faces.json') if os.path.exists(os.path.join(out, 'faces.json')) else {}; rows, missing = {}, []
    for s in plan['samples']:
        r, f = [cv2.imread(os.path.join(out, *p)) for p in (('renders', f"r_{s['id']:03d}.png"), ('frames', f"f_{s['id']:03d}.jpg"))]
        if r is None or f is None: missing.append(s['id']); continue
        row = {**s, **compare(r, f)}; cam = cams.get(f"r_{s['id']:03d}")
        if cam: row['move'] = camera_move(row['align'], cam)
        rows.setdefault(s['shot'], []).append(row)
    if missing: print('no render or film frame for samples', missing)
    if not rows: sys.exit('nothing to score')
    shots = []
    for s in plan['shots']:
        if s['shot'] not in rows: continue
        R = rows[s['shot']]; mean = {k: round(float(np.mean([r['scores'][k] for r in R])), 1) for k in ('overall', 'framing', 'colour', 'detail')}
        shots.append({**s, 'scores': mean, 'advice': advice(R) + faces.get('advice', {}).get(str(s['shot']), []), 'samples': R})
    shots.sort(key=lambda s: s['scores']['overall']); old = {}
    if os.path.exists(os.path.join(out, 'scores.json')): old = {s['shot']: s['scores']['overall'] for s in load(out, 'scores.json')['shots']}
    for s in shots: s['before'] = old.get(s['shot'])
    # Weight by screen time: a two-second shot matters less than a twelve-second one.
    span = [s['to'] - s['from'] for s in shots]; total = round(float(np.average([s['scores']['overall'] for s in shots], weights=span)), 1)
    save({'overall': total, 'shots': shots}, out, 'scores.json'); report(out, total, shots)
    print(f"\n{'shot':28s} overall  was   framing colour detail   (furthest off first)")
    for s in shots:
        c = s['scores']; print(f"{s['label']:28s} {c['overall']:7.1f} {'' if s['before'] is None else format(s['before'], '.1f'):>5s} {c['framing']:8.1f} {c['colour']:6.1f} {c['detail']:6.1f}")
        for line in s['advice']: print('    ' + line)
    print(f"\nwhole clip {total}. Pictures: {os.path.join(out, 'report.html')}")


def report(out, total, shots):
    """One file with the pictures inside it. It holds film frames, so it belongs in the ignored output folder."""
    def pic(*p):
        im = cv2.resize(cv2.imread(os.path.join(out, *p)), (480, 200), interpolation=cv2.INTER_AREA)
        return 'data:image/jpeg;base64,' + base64.b64encode(cv2.imencode('.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 82])[1]).decode()
    body = []
    for s in shots:
        c = s['scores']; was = '' if s['before'] is None else f" (was {s['before']})"
        rows = ''.join(f"<figure><img alt='Film' src='{pic('frames', 'f_%03d.jpg' % r['id'])}'><img alt='Scene' src='{pic('renders', 'r_%03d.png' % r['id'])}'><figcaption>{r['t']:.2f} s, overall {r['scores']['overall']:.0f}, framing trust {r['align']['trust']:.0%}</figcaption></figure>" for r in s['samples'])
        tips = ''.join(f'<li>{html.escape(a)}</li>' for a in s['advice'])
        body.append(f"<section><h2>{html.escape(s['label'])}: {c['overall']}{was}</h2><p>Framing {c['framing']}, colour {c['colour']}, detail {c['detail']}</p><ul>{tips}</ul>{rows}</section>")
    page = f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Film match</title>
<style>body{{background:#14171a;color:#e4e6e8;font:16px/1.5 system-ui;margin:0 auto;padding:24px;max-width:1000px}}section{{border-top:1px solid #3a4046;padding:12px 0}}figure{{margin:12px 0}}img{{width:50%;vertical-align:top}}figcaption{{color:#a9b0b6;font-size:14px}}</style>
<h1>Film match: {total}</h1><p>Film left, scene right, furthest off first.</p>{''.join(body)}</html>"""
    with open(os.path.join(out, 'report.html'), 'w', encoding='utf-8') as f: f.write(page)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); s = p.add_subparsers(dest='c', required=True)
    q = s.add_parser('frames'); q.add_argument('out'); q.add_argument('clip'); q = s.add_parser('score'); q.add_argument('out'); a = p.parse_args()
    cut_frames(a.out, a.clip) if a.c == 'frames' else score(a.out)
