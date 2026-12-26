# MapSynth

`closeGround.mjs` adapts shader code from [MapSynth](https://github.com/xirtus/mapsynth) by xirtus, revision `f214b8b`, from `src/shaders/tools.wgsl` and `src/shaders/earth.wgsl`.

MapSynth is under the Mozilla Public License 2.0, in full in `mapsynth-LICENSE.txt`. `closeGround.mjs` stays under the same licence. The rest of this project does not.

Changed: lattices are integers anchored to the camera, slopes are worked out analytically, and the relief is an endless ladder of scales in place of fixed ones.
