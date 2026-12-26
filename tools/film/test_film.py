"""python3 -m unittest discover -s tools/film -p 'test_*.py'   (numpy and OpenCV; MediaPipe is stood in for)"""
import contextlib, io, json, math, os, sys, tempfile, unittest
import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import faces, match, solve_shot


def scene(seed, size=(960, 400)):
    """A picture with hard shapes on a soft background."""
    r = np.random.default_rng(seed); w, h = size; im = cv2.resize(r.integers(40, 140, (5, 9, 3), dtype=np.uint8), size, interpolation=cv2.INTER_CUBIC)
    for _ in range(45):
        x, y = int(r.integers(0, w)), int(r.integers(0, h)); c = r.integers(10, 250, 3).tolist()
        cv2.rectangle(im, (x, y), (x + int(r.integers(15, 120)), y + int(r.integers(15, 90))), c, -1) if r.random() < .6 else cv2.circle(im, (x, y), int(r.integers(8, 45)), c, -1)
    return im


def regrade(im, seed=0): return np.clip(255 * (im / 255) ** 1.5 * [1.1, 1, .8] + np.random.default_rng(seed).normal(0, 6, im.shape), 0, 255).astype(np.uint8)


def engine(pos, R, fov): return {'matrix': np.vstack([np.column_stack([R[0], -R[1], -R[2], pos]), [0, 0, 0, 1]]).T.ravel().tolist(), 'fov': fov, 'aspect': 2.4, 'zoom': 1}


class Match(unittest.TestCase):
    def test_known_offsets_survive_a_regrade(self):
        for k, (s, r, x, y) in enumerate([(1, 0, 0, 0), (1.1, 0, 20, -8), (.9, 1.5, -60, 10), (1.2, -1, 90, 30)]):
            im = scene(k); film = regrade(cv2.warpAffine(im, match.similarity(s, math.radians(r), x, y, 960, 400), (960, 400), borderMode=cv2.BORDER_REFLECT)); a = match.align(im, film)
            self.assertAlmostEqual(a['scale'], s, delta=.01); self.assertAlmostEqual(a['roll'], r, delta=.2); self.assertAlmostEqual(a['dx'], x, delta=1.5); self.assertAlmostEqual(a['dy'], y, delta=1.5); self.assertGreater(a['trust'], .8)

    def test_unrelated_pictures_are_not_trusted(self):
        for k in range(6): self.assertLess(match.align(scene(k), scene(50 + k))['trust'], .15)

    def test_camera_advice_moves_the_engine_onto_the_film(self):
        # Draw one distant point with the engine camera, then with the advised one.
        a = {'scale': 1.2, 'dx': 60.0, 'dy': -25.0, 'roll': 0.0}; m = match.camera_move(a, {'fov': 30}); f = 200 / math.tan(math.radians(15)); g = 200 / math.tan(math.radians(m['fovTo'] / 2)); yaw, pitch = [math.radians(m[k]) for k in ('panRight', 'tiltDown')]
        p = np.array([-math.sin(yaw), -math.sin(pitch), 1.0]); self.assertAlmostEqual(g / f, 1.2, places=6); self.assertAlmostEqual(g * p[0], 60, delta=.5); self.assertAlmostEqual(g * p[1], -25, delta=.5)

    def test_colour_ratios_and_scores(self):
        im = scene(3); mask = np.ones((400, 960), bool); half = np.clip(((match.linear(im) * .5) ** (1 / 2.4) * 1.055 - .055) * 255, 0, 255).astype(np.uint8)
        self.assertAlmostEqual(match.colour(half, im, mask)['stops'], 1, delta=.12); same = match.compare(im, im)['scores']
        for v in same.values(): self.assertGreater(v, 98)
        self.assertLess(match.compare(im, regrade(im))['scores']['colour'], same['colour'] - 10)

    def test_black_bars_are_cut(self):
        full = np.zeros((1080, 1920, 3), np.uint8); full[140:940] = cv2.resize(scene(1), (1920, 800)); self.assertEqual(match.picture_box([full]), (0, 140, 1920, 940))

    def test_whole_run(self):
        with tempfile.TemporaryDirectory() as d:
            for n in ('renders', 'frames'): os.mkdir(os.path.join(d, n))
            cams = {}; samples = []
            for i in range(1, 7):
                im = scene(9); shot = 1 + (i > 3); film = im if shot == 1 else regrade(cv2.warpAffine(im, match.similarity(1.1, 0, 40, 0, 960, 400), (960, 400), borderMode=cv2.BORDER_REFLECT))
                cv2.imwrite(os.path.join(d, 'renders', f'r_{i:03d}.png'), im); cv2.imwrite(os.path.join(d, 'frames', f'f_{i:03d}.jpg'), film); cams[f'r_{i:03d}'] = engine([0, 0, 0], np.diag([1., -1, -1]), 30); samples.append({'id': i, 'shot': shot, 'frame': i, 't': i / 24})
            plan = {'shots': [{'shot': 1, 'label': 'one', 'from': 0, 'to': 1, 'actor': None}, {'shot': 2, 'label': 'two & <b>', 'from': 1, 'to': 2, 'actor': None}], 'samples': samples}
            match.save(plan, d, 'plan.json'); match.save(cams, d, 'renders', 'film-cameras.json')
            with contextlib.redirect_stdout(io.StringIO()): match.score(d); match.score(d)
            got = match.load(d, 'scores.json')['shots']; self.assertEqual([s['shot'] for s in got], [2, 1]); self.assertEqual(got[0]['before'], got[0]['scores']['overall']); self.assertIn('turn left', got[0]['advice'][0]); self.assertEqual(got[1]['advice'], [])
            with open(os.path.join(d, 'report.html'), encoding='utf-8') as f: self.assertIn('two &amp; &lt;b&gt;', f.read())


class Camera(unittest.TestCase):
    def test_engine_axes(self):
        # A three.js camera at rest looks along -z with y up.
        pos, R, f = solve_shot.engine_camera(engine([1, 2, 3], np.array([[1., 0, 0], [0, -1, 0], [0, 0, -1]]), 40), 500)
        np.testing.assert_allclose(pos, [1, -3, 2]); np.testing.assert_allclose(R, [[1, 0, 0], [0, 0, -1], [0, 1, 0]], atol=1e-12); self.assertAlmostEqual(f, 250 / math.tan(math.radians(20)))
        a = np.array([.7, -.2, .1]); np.testing.assert_allclose(solve_shot.angles(solve_shot.solve_scene.cam_R(a)), a)

    def test_turn_and_zoom_are_measured_through_a_wide_lens(self):
        im = scene(4, (1500, 800)); f = 500.0; K = lambda f, w, h: np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1.0]]); images, cams = [], []; steps = 13
        for i in range(steps):
            yaw, zoom = math.radians(1.0 * i), 1 + .01 * i; R = solve_shot.solve_scene.cam_R([-yaw, 0, 0]); R0 = solve_shot.solve_scene.cam_R([0, 0, 0]); images.append(cv2.warpPerspective(im, K(f * zoom, 960, 400) @ R @ R0.T @ np.linalg.inv(K(f, 1500, 800)), (960, 400))); cams.append((np.zeros(3), R, f * zoom))
        keys = [0, 4, 8, 12]; r = solve_shot.analyse(images, keys, [cams[k] for k in keys]); self.assertEqual(r['kind'], 'turn or zoom')
        for t in r['turn']:
            self.assertAlmostEqual(t['engine']['pan'], 4, places=6); self.assertAlmostEqual(t['film']['pan'], 4, delta=.15); self.assertAlmostEqual(t['film']['zoom'], t['engine']['zoom'], delta=.01)

    def test_a_travelling_camera_is_placed(self):
        r = np.random.default_rng(2); X = np.column_stack([r.uniform(6, 16, 70), r.uniform(-6, 6, 70), r.uniform(-2, 5, 70)]); size = (1200, 500); f = 800.0; keys = list(range(8)); true = []
        for k in keys: true.append((np.array([.35 * k, .5 * math.sin(k / 2), 1.5 + .1 * k]), solve_shot.solve_scene.cam_R([.03 * k, -.02 * k, 0]), f))
        tracks = [{} for _ in X]
        for k, (p, R, _) in zip(keys, true):
            for i, uv in enumerate(solve_shot.solve_scene.project(f, 0, size, p, R, X)):
                if 0 < uv[0] < size[0] and 0 < uv[1] < size[1]: tracks[i][k] = uv + r.normal(0, .3, 2)
        guess = [(p + r.normal(0, .1, 3), solve_shot.solve_scene.cam_R(np.array(solve_shot.angles(R)) + r.normal(0, .015, 3)), f) for p, R, _ in true]
        solution, _ = solve_shot.solve_travel([t for t in tracks if len(t) > 1], keys, guess, size, lambda *_: None); P = np.array([solution['cameras'][str(k + 1)]['pos'] for k in keys]); Q = np.array([c[0] for c in true]); s, R, t = solve_shot.lay_over(P, Q)
        self.assertLess(np.linalg.norm(s * P @ R.T + t - Q, axis=1).max(), .06)


class Faces(unittest.TestCase):
    face = staticmethod(lambda x, y, span=.1, **s: {'eyes': np.array([[x - span / 2, y], [x + span / 2, y]]), 'shapes': {'jawOpen': 0.0, 'browInnerUp': 0.0, **s}})

    def test_pairs_and_advice(self):
        got = faces.mates([self.face(1, .5), self.face(1.6, .5)], [self.face(1.55, .5), self.face(.95, .5)]); self.assertEqual([round(float(a['eyes'][0, 0] - b['eyes'][0, 0]), 3) for a, b in got], [.05, .05])
        tips = faces.face_advice([faces.differences(self.face(1.1, .5, .12, jawOpen=.6), self.face(1, .5, .1, jawOpen=.1))], 'Saruman'); self.assertIn('right 10.0%', tips[0]); self.assertIn('larger by 20%', tips[0]); self.assertIn('jawOpen +0.50', tips[1])

    def test_refining_keeps_everything_else(self):
        frames = [{'t': 1 + i / 24, 'shot': 5, 'weights': {'jawOpen': .9, 'browInnerUp': .7}} for i in range(3)]
        base = {'actor': 'saruman', 'source': 'vision-landmarks', 'body': [1], 'frames': [{'t': 1.001, 'shot': 5, 'weights': {'jawOpen': .2, 'browInnerUp': 0}, 'head': {'x': .5}}, {'t': 1.002, 'shot': 6, 'weights': {'browInnerUp': 0}}, {'t': 9, 'shot': 5, 'weights': {'browInnerUp': 0}}]}
        kept = json.dumps(base); out, n = faces.refine('saruman', frames, 1 / 24, base); self.assertEqual((n, json.dumps(base)), (1, kept)); self.assertEqual(out['frames'][0]['weights'], {'jawOpen': .2, 'browInnerUp': .7}); self.assertEqual(out['frames'][1:], base['frames'][1:]); self.assertEqual((out['body'], out['frames'][0]['head']), ([1], {'x': .5}))


if __name__ == '__main__': unittest.main()
