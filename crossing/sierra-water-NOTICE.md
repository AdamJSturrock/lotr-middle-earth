# Sierra Water notice

The **Sierra** water option adapts code from **Sierra Water by Rehan**: <https://patch.gg/rehan/sierra-water>

The adapted code is MIT licensed. The licence is reproduced verbatim below and in [sierra-water-LICENSE.txt](sierra-water-LICENSE.txt). The adaptation lives in [sierraWater.mjs](sierraWater.mjs), which carries the same notice.

Only original source code was adapted. No Sierra Water artwork, textures, foliage atlas, boat designs, sound, captures or demo scenes are included. The procedural surface atlas is generated at runtime by the adapted code.

## What was adapted

| Sierra Water source | Used for |
| --- | --- |
| `lake-optics.js` | RGB spectral absorption `(.298, .058, .044)`, beam loss `.22`, diffuse loss `.03`, the bed-return fit and the refracted-sun cosine |
| `lake-swell.js` | The four lake wave modes, their phases and the bounded per-frame phase clock |
| `shoal.js` | Fixed-frequency shoaling (`k tanh kh = k0`), the group-velocity amplitude gain, the 1.48 steepening cap and the shoreline amplitude taper |
| `water.js` | The procedural surface atlas (`surfaceAtlas`), the lake ripple octave scales and drift rates, two-phase current advection with its variance correction, and the swash foam band |

## Changes for this world

- Rewritten from GLSL `ShaderMaterial` code for WebGL into Three.js WebGPU node materials (TSL). No new renderer or dependency.
- Applies to the Isengard reservoir and River Isen meshes and to the water areas of the streamed continental terrain. The original Sierra valley geometry, hydraulic solver, sediment model, boats, planar reflection and refraction passes are not used.
- The bed under the water is synthesised from the surface atlas cell field and seen along the refracted ray. Sierra samples a rendered terrain pass instead.
- Light comes from this world's sky and sun uniforms. Sky reflection uses an analytic sky with a ridgeline band in place of Sierra's mirror pass.
- Deep-water colour uses a backscatter fraction of 1.8 % of the beam loss. Sierra leaves that angular split as an estimate.
- Sun glitter uses Cox–Munk slope statistics for the unresolved part of the surface. Sierra's FFT wind spectrum, capillary and breeze modules are replaced by its atlas octaves, its four lake modes and wind-gust patches.
- Shoaling is applied locally from the water depth at each pixel (amplitude gain and steepening). Sierra solves a stationary eikonal phase map for its lake; that map needs a fixed basin, which a streamed continent does not have.
- Clarity scales all optical depths by `1 / clarity`, as Sierra's bed turbidity does. It also scales the backscatter, so murkier water reads brighter and greener.
- Caustics are a mean-preserving pair of drifting atlas cell webs. Sierra's caustic module was not used.
- Shoreline widths are scaled to the coarser meshes of this world. The continental water depth is decoded from the terrain vertex colour.
- Dispersion uses the deep-water gravity–capillary relation, since Sierra's `spectrum.js` was not part of the adapted files.

## Licence (verbatim)

```text
MIT License

Copyright (c) 2026 Rehan and Sierra Water contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
