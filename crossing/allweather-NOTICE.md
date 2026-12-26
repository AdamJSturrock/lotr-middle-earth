# AllWeatherJS notice

The **Weather** control (Rain, Storm front, Snow) and its sound use code from **AllWeatherJS by Max Liebscher and contributors**: <https://github.com/maxliebscher/AllWeatherJS>, version 0.2.1, commit `4876307`.

The code is MIT licensed. The licence is reproduced verbatim below and in [allweather-LICENSE.txt](allweather-LICENSE.txt). Selected source files are copied or ported. AllWeatherJS is not a dependency of this project, and none of its demo scenes, media or recordings are included.

## Copied verbatim

These files live in [allweather/](allweather/). Each starts with two added lines naming its source and licence. Everything below those lines is unchanged.

| File | Used for |
| --- | --- |
| `weather/channel.js` | The branching path of a lightning bolt |
| `weather/lightning.js` | The leader and the timing of a stroke |
| `storm-front.js` | The passing front: gust, lull, downpour and clearing |
| `precipitation-core.js` | Falling rain and snow, and what each drop hits |
| `sound-dsp.js` | Rain, wind and thunder synthesis in an AudioWorklet |
| `sound.js` | The controller for that worklet |

## Ported to Three.js WebGPU node materials

| AllWeatherJS source | Where it went |
| --- | --- |
| `src/precipitation.js` | Particle maps, streaks, snowflakes, rings and splashes in [weatherRain.mjs](weatherRain.mjs) |
| `src/lightning.js` | The bolt's ribbons, halos and ground contact in [weatherLightning.mjs](weatherLightning.mjs) |
| `src/mist.js` | Mist banks and their density map in [weatherMist.mjs](weatherMist.mjs) |
| `src/storm-front.js` (`stormFieldGLSL`) | The storm's position on the ground in [weatherAir.mjs](weatherAir.mjs) |
| `src/clouds/curtain.js` | The idea of rain curtains seen from a distance, in [weatherAir.mjs](weatherAir.mjs). The integration was rewritten |
| `src/sky.js`, `src/clouds/*`, `src/gpu/*` | **Sky lab, `?sky=allweather` only:** [skyAllWeather.mjs](skyAllWeather.mjs), with its shaders translated ahead of time into [skyAllWeatherWgsl.mjs](skyAllWeatherWgsl.mjs) |
| `src/clouds/density.js`, `src/clouds/march.js`, `src/clouds/light.js`, `src/clouds/history.js` | The finer daytime clouds in [fineClouds.mjs](fineClouds.mjs), with shaders built ahead of time into [fineCloudsWgsl.mjs](fineCloudsWgsl.mjs). The shapes and light taps are unchanged; the marching loop, colours and history step are adapted |

## Changes for this world

- Three.js is imported only from this project's vendored bundle.
- Rain, snow, rings and splashes share one array texture and one draw call. Particle offsets are taken from the camera on the CPU, because a 32-bit float cannot place a small drop 140 km from the world's origin.
- Drops land on this world's surfaces: the streamed continent's near triangles, the Isengard valley, the balcony and the tower's roofline. Falling water arrives as snow above the local snow line.
- Rings need standing water or level, soaked ground.
- Bolt widths grow with distance. The library stops at 2.7 m, which is thinner than a pixel from the distances peaks are seen at here.
- Each strike has two returns where the library has three, strikes are at least 1.7 seconds apart, and the light on sky and land is one smooth rise and fall. With `prefers-reduced-motion` there are no flashes.
- Strikes are scheduled through the whole front and look for summits, or for the pinnacles of Orthanc. The library's front has two strikes at fixed places.
- The front arrives from ahead of the viewer, spans 9 km and repeats with a new seed after a pause.
- Mist banks sit in hollows of the terrain and move in the vertex shader. The library places them at random and moves them on the CPU.
- Storm shade, distant rain and light inside the clouds are one full-screen step over the finished picture. The LOTR sky, the night and the film keep this project's own clouds.
- The finer daytime clouds take their colours from this world's sky, hang at a fixed height over the viewer, and leave out the library's sky, rain columns, light shafts and storm shapes.

## Licence (verbatim)

```text
MIT License

Copyright (c) 2026 Max Liebscher and AllWeatherJS contributors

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
