#!/usr/bin/env python3
"""Compare and refine the actors' faces with MediaPipe.

    python faces.py compare output/film
    python faces.py track   output/film saruman --base .muster-private/saruman.json --channels brow,eyeBlink

`compare` measures the same face in each film frame and render, and adds its findings to the report.
`track` measures the film alone, every frame, in the shots that show one lead by himself. With --base it
changes only the chosen channels of that track and keeps its head, body and speech. It writes a new file
in the output folder and never touches the original. Load it in the lab's Faces panel to try it.

MediaPipe's face model (about 4 MB) is fetched from Google on first use. Needs `pip install mediapipe`.
"""
import argparse, json, os, sys, urllib.request
import cv2
import numpy as np
from match import load, save

MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
CHANNELS = 'brow,eyeBlink,eyeSquint,eyeWide'          # the lips and gaze already have closer, hand-fitted tracks


def detector(out):
    try:
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
    except ImportError: sys.exit('faces.py needs MediaPipe: python3 -m pip install mediapipe')
    path = os.path.join(out, 'face_landmarker.task')
    if not os.path.exists(path): print('fetching the MediaPipe face model'); urllib.request.urlretrieve(MODEL, path + '.part'); os.replace(path + '.part', path)
    marker = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=path), num_faces=3, output_face_blendshapes=True, min_face_detection_confidence=.4))

    def detect(im):
        h, w = im.shape[:2]; r = marker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(im, cv2.COLOR_BGR2RGB))); faces = []
        for marks, shapes in zip(r.face_landmarks, r.face_blendshapes):
            eye = [np.mean([[marks[i].x * w, marks[i].y * h] for i in pair], 0) for pair in ((33, 133), (362, 263))]
            faces.append({'eyes': np.array(eye) / h, 'shapes': {s.category_name: float(s.score) for s in shapes if s.category_name != '_neutral'}})
        return faces
    return detect


def mates(film, scene):
    """Pair up faces, nearest first."""
    out = []; film, scene = list(film), list(scene)
    while film and scene:
        d, i, j = min((np.linalg.norm(a['eyes'].mean(0) - b['eyes'].mean(0)), i, j) for i, a in enumerate(film) for j, b in enumerate(scene)); a, b = film.pop(i), scene.pop(j)
        if d < .6: out.append((a, b))
    return out


def differences(a, b):
    """How the scene's face (b) would have to change. Distances are shares of the picture height."""
    v, u = a['eyes'][1] - a['eyes'][0], b['eyes'][1] - b['eyes'][0]; roll = np.degrees(np.arctan2(v[1], v[0]) - np.arctan2(u[1], u[0])); move = a['eyes'].mean(0) - b['eyes'].mean(0)
    return {'right': float(move[0]), 'down': float(move[1]), 'size': float(np.linalg.norm(v) / max(np.linalg.norm(u), 1e-6)), 'roll': float((roll + 180) % 360 - 180),
            'shapes': {k: a['shapes'][k] - b['shapes'].get(k, 0.0) for k in a['shapes']}}


def face_advice(diffs, name):
    m = {k: float(np.mean([d[k] for d in diffs])) for k in ('right', 'down', 'size', 'roll')}; bits = []
    if abs(m['right']) > .015: bits.append(f"{'right' if m['right'] > 0 else 'left'} {abs(m['right']):.1%} of the picture height")
    if abs(m['down']) > .015: bits.append(f"{'down' if m['down'] > 0 else 'up'} {abs(m['down']):.1%}")
    if abs(m['size'] - 1) > .03: bits.append(f"{'larger' if m['size'] > 1 else 'smaller'} by {abs(m['size'] - 1):.0%}")
    if abs(m['roll']) > 1: bits.append(f"head rolled {'clockwise' if m['roll'] > 0 else 'anticlockwise'} {abs(m['roll']):.1f} degrees")
    out = [f'{name}, on screen: ' + ', '.join(bits) + '.'] if bits else []; shapes = {k: float(np.mean([d['shapes'].get(k, 0) for d in diffs])) for k in {k for d in diffs for k in d['shapes']}}
    top = [k for k in sorted(shapes, key=lambda k: -abs(shapes[k])) if abs(shapes[k]) > .12][:4]
    if top: out.append(f'{name}, expression: ' + ', '.join(f'{k} {shapes[k]:+.2f}' for k in top) + '.')
    return out


def compare(out, detect):
    plan = load(out, 'plan.json'); found = {}; rows = []; seen = {}
    for s in plan['samples']:
        film, scene = [detect(cv2.imread(os.path.join(out, *p))) for p in (('frames', f"f_{s['id']:03d}.jpg"), ('renders', f"r_{s['id']:03d}.png"))]
        for d in (differences(a, b) for a, b in mates(film, scene)): found.setdefault(s['shot'], []).append(d); rows.append({'id': s['id'], **d})
        n = seen.setdefault(s['shot'], [0, 0]); n[0] += bool(film); n[1] += bool(film) and not scene
    advice = {}
    for s in plan['shots']:
        # With two faces in the shot, an average would mix two people.
        name = {'saruman': 'Saruman', 'grima': 'Gríma'}.get(s['actor']); film, lost = seen.get(s['shot'], (0, 0)); tips = face_advice(found[s['shot']], name) if name and s['shot'] in found else []
        if lost: tips.append(f'MediaPipe finds a face in the film but not in the scene in {lost} of {film} frames.')
        if tips: advice[str(s['shot'])] = tips
    save({'advice': advice, 'samples': rows}, out, 'faces.json')
    print(f'faces matched in {len({r["id"] for r in rows})} of {len(plan["samples"])} frames')


def film_track(out, actor, detect):
    """MediaPipe's shapes for one lead, every film frame of his own shots, with single-frame spikes removed."""
    plan, clip = load(out, 'plan.json'), load(out, 'clip.json'); dt, zero = plan['frameSeconds'], plan['referenceStart']; x0, y0, x1, y1 = clip['box']; cap = cv2.VideoCapture(clip['path']); shots = [s for s in plan['shots'] if s['actor'] == actor]; frames = []; n = 0
    if not shots: sys.exit(f'no shot of {actor} alone in this run')
    while cap.grab():
        t = zero + (n + .5) * dt; n += 1; s = next((s for s in shots if s['from'] <= t < s['to']), None)
        if s is None:
            if t > shots[-1]['to']: break
            continue
        faces = detect(cap.retrieve()[1][y0:y1, x0:x1])
        if faces: a = max(faces, key=lambda a: np.linalg.norm(a['eyes'][1] - a['eyes'][0])); frames.append({'t': t, 'shot': s['shot'], 'weights': a['shapes']})
    if not frames: sys.exit(f'MediaPipe found no face of {actor} in the film')
    raw = [f['weights'] for f in frames]
    for i, f in enumerate(frames):
        near = [raw[j] for j in range(max(0, i - 1), min(len(raw), i + 2)) if frames[j]['shot'] == f['shot'] and abs(frames[j]['t'] - f['t']) < 1.5 * dt]
        # Two neighbours have no middle value, so the ends of a run keep their own measurement.
        f['weights'] = {k: round(float(np.clip(np.median([w[k] for w in near]) if len(near) == 3 else raw[i][k], 0, 1)), 4) for k in raw[i]}
    return frames, dt


def refine(actor, frames, dt, base=None, channels=CHANNELS):
    if base is None: return {'actor': actor, 'frames': [{'t': round(f['t'], 5), 'shot': f['shot'], 'confidence': .9, 'weights': f['weights']} for f in frames]}, len(frames)
    if base.get('actor') != actor: sys.exit(f"the base track belongs to {base.get('actor')}, not {actor}")
    wanted = tuple(c.strip() for c in channels.split(',') if c.strip()); times = np.array([f['t'] for f in frames]); out = json.loads(json.dumps(base)); n = 0
    for f in out['frames']:
        k = int(abs(times - f['t']).argmin())
        # Shot numbers differ between tracks made in other ways, so only an equal or missing one may match.
        if abs(times[k] - f['t']) > .75 * dt or f.get('shot', frames[k]['shot']) != frames[k]['shot']: continue
        f['weights'].update({c: v for c, v in frames[k]['weights'].items() if c.startswith(wanted)}); n += 1
    return out, n


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); s = p.add_subparsers(dest='c', required=True); q = s.add_parser('compare'); q.add_argument('out')
    q = s.add_parser('track'); q.add_argument('out'); q.add_argument('actor', choices=['saruman', 'grima']); q.add_argument('--base'); q.add_argument('--channels', default=CHANNELS, help='channel names or their beginnings (default %(default)s)'); a = p.parse_args(); detect = detector(a.out)
    if a.c == 'compare': return compare(a.out, detect)
    base = load(a.base) if a.base else None; frames, dt = film_track(a.out, a.actor, detect); track, n = refine(a.actor, frames, dt, base, a.channels); path = os.path.join(a.out, a.actor + '-mediapipe.json')
    if a.base and os.path.realpath(path) == os.path.realpath(a.base): sys.exit('refusing to overwrite the base track')
    if not n: sys.exit('no frame of the base track lines up with the film measurements')
    with open(path, 'w', encoding='utf-8') as f: json.dump(track, f)
    print(f'{len(frames)} film frames measured, {n} track frames written to {path}')


if __name__ == '__main__': main()
