# Contact shadows

`contactShadows.mjs` follows [Screen Space Shadows](https://www.bendstudio.com/blog/inside-bend-screen-space-shadows/) by Bend Studio (SIGGRAPH 2023), Copyright 2023 Sony Interactive Entertainment, Apache License 2.0. It is ported from the version in [RaySynapse](https://github.com/georgevibing/raysynapse), revision `8dd2305`, `engine/device/shaders/contact-shadows.slang` and `engine/device/contact-shadows.hpp` (MIT AND Apache-2.0).

The Apache License 2.0 is in full in `contact-shadows-LICENSE.txt`. `contactShadows.mjs` stays under the same licence. The rest of this project does not.

Changed: written as a three.js node in TSL, for one directional light, and each result carries the number of its frame, so the buffer is never cleared.
