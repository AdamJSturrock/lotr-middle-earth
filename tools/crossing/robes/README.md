# Baked robes for the walk to the balcony

Saruman's back panel and Gríma's skirt are solved offline with
[ThreadFit](https://github.com/ycwdjb599-hub/ThreadFit) (code MIT) and saved as
`public/crossing/robes/*.bin`. `musterRobeMotion.mjs` plays them back in film
time. No ThreadFit code or sample assets ship with this project.

Bake again after changing either walk path, the stride count or `heroYaw`:

```bash
node tools/crossing/robes/export-walk.mjs walk.json
python3 tools/crossing/robes/bake.py walk.json /path/to/ThreadFit/ThreadFit public/crossing/robes
npm test
```

Needs Python 3.12 and NumPy. The shipped files used ThreadFit commit `ac950bb`.

- **Windows:** run `python -B build.py` in ThreadFit first (Visual Studio 2022 C++).
- **Linux:** ThreadFit has no Linux script. From its `ThreadFit/runtime/src`:

  ```bash
  g++ -std=c++17 -O2 -march=haswell "-D__forceinline=inline __attribute__((always_inline))" \
    -shared -fPIC -DFAST_TIER Flow.cpp Surfaces.cpp -o Accelerated.dll -lpthread
  ```

  The `.dll` name is what its Python loader looks for.

The report prints how far any limb gets inside the cloth. Joint heights and robe
widths are the ones the previous train solver assumed, not measured from the
GLBs. If a leg shows through on the real models, adjust `HALF`, `THIGH` and
`SHIN` in `export-walk.mjs`, or `rest()` in `bake.py` together with
`skirtRest()` in `musterRobeMotion.mjs`.
Saruman's sides, front and sleeves are still shaped in `muster.mjs`.
If a file fails to load, the scene uses the earlier procedural motion.
