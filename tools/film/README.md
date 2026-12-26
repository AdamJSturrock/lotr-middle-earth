# Film match

Measures how far each shot of the Isengard Muster is from the film clip, and says what to change.

## Set up

```bash
python3 -m pip install -r tools/film/requirements.txt
npm run dev          # leave running in another terminal
```

You also need Chrome and a GPU. Blender is not needed.

## Score every shot

```bash
npm run film:match              # all 12 shots
npm run film:match -- --faces   # and compare faces with MediaPipe
npm run film:match -- --shots 2,5
```

It pauses the lab on exact film frames, draws them at 12:5, cuts the same frames from the clip and compares the two. Results go to `output/film/`, which git ignores:

- `report.html` has the pictures side by side, furthest off first, with advice for each shot.
- `scores.json` has every number. The next run shows the change since this one.

| Score | What it measures |
|---|---|
| Framing | How far the picture has to move, zoom or roll to sit on the film frame |
| Colour | Lab colour distance after lining up the two. Advice gives exposure in stops, white balance, contrast and saturation |
| Detail | Whether edges of similar strength sit in the same places |

Use the scores to rank shots and to check whether an edit helped. They do not say what percentage "real" a shot is. When two pictures cannot be lined up, framing scores 0 and the report says so. Look at those by eye before you change a camera.

The film's dolly shots are written as poses in `public/crossing/muster.mjs`. `fov` in the advice is the same number as `fov` there.

## Check a camera move

```bash
python3 tools/film/solve_shot.py output/film 6
```

Follows details through every film frame of one shot. If the camera travelled, [Blender Anything's solver](blender-anything/NOTICE.md) places it in 3D and the table shows how far the engine's camera strays from that path. If it only turned or zoomed, the table compares those.

It suits the chamber and crane shots. Close-ups filled by a face, and crowds, leave too few fixed marks. A zoom during a travelling shot will also spoil the result. An offset shared by the whole shot does not show here; the framing score covers that.

## Refine a face track

```bash
python3 tools/film/faces.py track output/film saruman --base .muster-private/saruman.json
```

Measures the film with MediaPipe in Saruman's or Gríma's solo shots, and replaces the brow and eyelid channels of the base track. Head, body, lips, gaze and speech stay as they were. Choose others with `--channels`. The result is a new file, `output/film/saruman-mediapipe.json`: load it in the lab's face controls and compare before you keep it. Without `--base` you get a new track of the face alone, and loading that replaces the whole track.

Run `npm run film:match` for the shots you need first, since this reads its plan.

## Tests

```bash
npm run test:film                                   # Python
node --import tsx --test tools/film/*.test.mjs      # also part of npm test
```
