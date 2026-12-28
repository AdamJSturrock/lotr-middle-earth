# LOTR: Middle-earth (WebGPU World & Isengard Cinema)

A standalone, interactive **Three.js WebGPU** experience combining a 1:1 frame-synced *The Two Towers* Isengard Muster cinema (up to 1,000,000 animated Uruk-hai below the Tower of Orthanc) with a **single unified, chunk-streamed Middle-earth continent** spanning Isengard, Fangorn, Helm's Deep, Edoras, Minas Tirith, Osgiliath, Minas Morgul, Mount Doom, Barad-dûr, and beyond.

[Explore Middle-earth](https://adamjsturrock.github.io/lotr-middle-earth/) · [Open the atlas](https://adamjsturrock.github.io/lotr-middle-earth/atlas/)

## Exploring the atlas

[Open the illustrated map](https://adamjsturrock.github.io/lotr-middle-earth/atlas/) and select a name, or press **/** to search 314 destinations by place, region or alternate name. Choose **3D landmarks** to visit the quays of [the Grey Havens](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=grey-havens), the gates of [Erebor](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=erebor) or the trees of [Caras Galadhon](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=caras-galadhon). Switch to **3D** to orbit the same place. **Fly here** opens the full world. From the World tab, **Explore the atlas** brings you back.

Press **J** to pick a journey. Use **Space** to play or pause, choose a stop by name, or drag along the route. Switch maps at any stage and copy the address to share that point.

| Journey | Stops | Route |
| --- | ---: | --- |
| [Frodo’s quest](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?map=illustrated&place=frodo) | 26 | Hobbiton to Mount Doom |
| [Bilbo and the Dwarves](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?map=illustrated&place=bilbo) | 16 | Hobbiton to Erebor |
| [Aragorn’s return](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?map=illustrated&place=aragorn) | 11 | Dunharrow to the Black Gate |
| [Gandalf’s ride](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?map=illustrated&place=gandalf) | 8 | Isengard to Minas Tirith |
| [Road to Helm’s Deep](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=deeping-road) | 4 | Isengard to the Hornburg |

Distances follow the routes in atlas kilometres. Cross-country stretches are interpretations, and underground passages are shown on the surface. The place index includes regions, rivers, ruins and other geographical features. For close views of settlements, try [Hobbiton](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=hobbiton), Bywater, Bree, [Rivendell](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=rivendell), Dale and [Esgaroth](https://adamjsturrock.github.io/lotr-middle-earth/atlas/?place=esgaroth).

[See the film, series and game references and compare settlement dimensions.](docs/SETTLEMENTS.md)

## Highlights

- **Unified HD Middle-earth World**: HD Isengard sits at world origin `(0, 0, 0)` inside the full continental landscape — no separate map split. Web Worker concentric clipmap terrain streaming (`25–160 km` live Render Distance slider) with automatic HD Isengard GPU army culling beyond `6.2 km` (`60 FPS` in Gondor & Mordor).
- **Cinema-Scale Relief & Sightlines**: Compressed horizontal geography (`WORLD_KM_TO_M = 220`, ~4.55×) paired with dramatic alpine elevations (`3,872m` Misty Mountains, `2,584m` vertical Mount Mindolluin cliff behind Minas Tirith, `3,205m` obsidian Mount Doom with lava channels and `5.5 km` fiery ash plume, `1,350m` Barad-dûr).
- **1:1 Isengard Muster Cinema**: 15-shot film timeline synchronized to *The Two Towers*, museum-grade STL Tower of Orthanc (`126,731` tris), live GPU strand hair, Rembrandt cinema LookDev, live 35mm lens selector (`18–135mm`), and GPU **Formation Grouping Dial** (`0–100%`).
- **Zero-Config R2 Asset Streaming**: All binary `.glb` models, `.webp` PBR textures, spatial war-chant audio, soundtrack, and 1080p film compare video stream directly from Cloudflare R2 (`https://assets.shardsofstone.com/crossing/...`). Local override available via `?localAssets=1`.

## Isengard at night

Open [a million torchbearers](http://localhost:3055/muster-lab?mode=fly&count=1000000&sky=night&torchPercent=100) after starting the server. Under **World → Night Torches**, move **Torchbearers** between 0% and 100% of the entire formation. **In the ranks** shows the light pools and shadows up close. **Balcony** and **Tower** show the scale. **Host & GPU** controls population and shadows.

The percentage selects a stable set of soldiers. Each contributes to a shared GPU light field when lit. Nearby bearers have animated flames, local shadows and a pool of four direct lights. The 18 fixed braziers remain at 0%. Select **1×**, **2×** or **4×** to restore the original sparse placements.

The default view uses the same individual torches and crowd flames as the hosted Muster Lab. To try distance grouping in free flight, add `&torchLod=1` to the link above and fly towards the army. Distant flames share an 8 m cell, then split into 4 m groups and individual flames as they grow on screen. Each glow sits at the brightness-weighted centre of its bearers. The original IDs keep marching and flickering throughout. This reduces the number of flame triangles at distance while every lit bearer still contributes to the light on the ground and armour.

## Forests

The trees of Fangorn, Lothlórien, Mirkwood and the rest of the continent are grown with [ProcThreeTree](https://github.com/SamG-Coder/ProcThreeTree): Sessile Oak, Silver Beech and Norway Spruce, each in two shapes with three mesh levels and an octahedral sheet of views for the distance. Each realm's palette sets their colour. The 7.5 MB of models in `public/crossing/forest-trees/` load with the other world assets. If they cannot load, the original trees are planted instead. Add `?trees=classic` to compare.

A wood stays closed from the ground to the horizon. Single trees stand within about 1.3 km. Past them a forest field on the graphics card carries every wood out to 48 km: each tree is worked out from where it stands, so nothing is stored per tree, and distant trees merge into wider ones. The ground under them wears the mean colour of the canopy. Isengard's valley shares its palette, air and ground with the rest of Fangorn. Add `?forest=cards` for the earlier woods, where one card carries a whole grove out to 27 km. `tools/crossing/forestField.mjs` takes pictures and timings of either and checks that the field's two ways of finding trees agree.

```bash
git clone https://github.com/SamG-Coder/ProcThreeTree.git ../ProcThreeTree
git -C ../ProcThreeTree checkout d356b5c && npm --prefix ../ProcThreeTree ci
node tools/crossing/bake-grown-trees.mjs ../ProcThreeTree --floor
```

`--floor` also grows the ferns and boulders of a small test grove. Run `node tools/crossing/serve-grove.mjs` and open [http://localhost:3077](http://localhost:3077) to compare the old and new trees on the same roots.

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3055](http://localhost:3055) in a WebGPU-capable browser (Chrome / Edge / Safari Technology Preview).

- `/` (and `/muster-lab`) — Unified Middle-earth World & Isengard Muster Cinema
- `/atlas` (and `/muster-lab/atlas`) — Illustrated map and interactive 3D relief atlas

## Scripts

```bash
npm run dev         # Start Next.js dev server on http://localhost:3055
npm run build       # Production Next.js build
npm run typecheck   # TypeScript strict check
npm test            # Run all unit tests (engine, terrain, world, timing, army)
npm run film:match  # Score the scene against the film, shot by shot (see tools/film/README.md)
npm run test:film   # Python tests for the film tools
npm run sync:r2     # Optimize, pre-gzip, and sync local public/crossing binary assets to R2
```

## Architecture

- `src/app/muster-lab/` — React HUD (`MusterLab.tsx`), continental 3-scope minimap (`IsengardMinimap.tsx`), film timeline (`filmTiming.ts`), and standalone atlas view (`MusterWorld.tsx`).
- `public/crossing/` — React-free Three.js WebGPU ES modules:
  - `army.mjs`, `muster.mjs` — 1M-soldier GPU impostor/meshlet army, Saruman & Gríma staging, 15-shot cinema director.
  - `middleEarthTerrain.mjs`, `middleEarthStream.mjs`, `middleEarthWorld.mjs` — Continental heightfield, Web Worker clipmap chunk streaming, triplanar PBR terrain, and landmark ensembles (Minas Tirith, Osgiliath, Barad-dûr, Mount Doom, Helm's Deep, Edoras, etc.).
  - `isengardArchitecture.mjs`, `isengardCaverns.mjs`, `isengardLandscape.mjs`, `orthancChamber.mjs` — High-detail Isengard valley, Ring Wall, subterranean forge caverns, hydro-dam, and Orthanc interior.
  - `forestField.mjs`, `middleEarthForestField.mjs`: the woods past the single trees (`?forest=cards` for the grove cards): a GPU search tests blocks of trees against the view, then files each visible tree by species and detail for indirect draws. The streamed ground's height, forest cover and realm come from the terrain worker's rings.
  - `closeGround.mjs`: soil, rock and snow worked out per pixel within a few metres of the camera, where the ground textures run out of texels. It adds only relief and brightness and fades with the size of a pixel, so it has no visible border. `?ground=classic` shows the textures alone. Adapted from [MapSynth](https://github.com/xirtus/mapsynth) (MPL-2.0; see `public/crossing/mapsynth-NOTICE.md`).
  - `contactShadows.mjs`: fine shadows of the sun where things touch, found in the depth of the view. Off by default; `?contact=1` draws them. After Bend Studio's Screen Space Shadows, by way of [RaySynapse](https://github.com/georgevibing/raysynapse) (Apache-2.0; see `public/crossing/contact-shadows-NOTICE.md`).
  - `crossingAssets.mjs` — R2 CDN asset resolver with content-hash cache-busting stamps.
  - `sierraWater.mjs` — optional **Sierra** water (HUD World → Water, or `?water=sierra&clarity=100&wind=100`): spectral depth optics, wind ripples, river current and shorelines for the Isengard reservoir, River Isen and continental lakes and rivers. Adapted from [Sierra Water by Rehan](https://patch.gg/rehan/sierra-water) (MIT; see `public/crossing/sierra-water-NOTICE.md`).
  - `weather.mjs` — live weather while exploring (HUD World → Weather, or `?weather=rain`, `storm`, `snow`): rain and snow that land on the terrain, a passing storm front with lightning on the peaks and on Orthanc, distant rain curtains, mist in the hollows afterwards, and synthesised rain, wind and thunder. Off by default and never part of the film. Uses code from [AllWeatherJS](https://github.com/maxliebscher/AllWeatherJS) (MIT; see `public/crossing/allweather-NOTICE.md`). `weatherDirector.mjs` holds the state, `weatherGround.mjs` the surfaces, and `weatherRain.mjs`, `weatherLightning.mjs`, `weatherMist.mjs` and `weatherAir.mjs` draw it.
  - `skyAllWeather.mjs` — lab option `?sky=allweather`: the whole AllWeatherJS sky in place of ours, for comparison. Its shaders are translated ahead of time by `tools/crossing/buildAllWeatherSky.mjs`.
  - `fineClouds.mjs` — finer clouds for Dawn, Noon, Dusk and the hour slider while exploring, with AllWeatherJS's cloud shapes in this world's colours. The LOTR sky, Night and the film keep `volumetricClouds.mjs`. `?clouds=classic` shows the earlier daytime clouds. Shaders come from `tools/crossing/buildFineClouds.mjs`.
- `public/crossing/atlas/` — Pre-baked compact landmark `.dat` meshes (`barad.dat`, `minas.dat`, `helms-deep.dat`, `edoras.dat`, `weathertop.dat`).
- `public/vendor/` — Vendored Three.js WebGPU, Meshopt/KTX2 loaders, and Takram atmosphere assets.
- `docs/LOCATIONS_REFERENCE_BIBLE.md` & `docs/locations_reference.json` — Complete architectural, elevation, lighting, and visual reference bible across *The Lord of the Rings* films, *The Hobbit*, and Amazon Prime's *The Rings of Power*.

## WebGPU raster comparison

Append `?raster=hardware`, `?raster=hybrid` or `?raster=atomic64` to the same camera URL to compare hardware meshlets, compute rasterization of small triangles, and a packed visibility buffer. Omit the parameter for the original renderer. The optional atomic path requires `atomic-vec2u-min-max` and falls back to hardware without it.

Check `window.__crossingRaster()` in the console. The batch counters include shader preparation. Check `triangleSlots` for actual work in the current view. Only compatible opaque static geometry qualifies. The animated army, indirect draws and custom shader surfaces keep their existing rendering paths. The opening view can report zero slots.

Rebuild the optional module with `node tools/crossing/build-visibility.mjs /path/to/three.js` from a Three.js repository containing the three revisions pinned in the script.

## GitHub Pages

Use Node.js 22.14 or later and run `npm ci` in a clean checkout. Use `npm run build:pages` for a static export in `out/` mounted under `/lotr-middle-earth/`. The local preview API is available only through the development server.

After checking the production build and tests, run `npm run deploy:pages` from main to publish the export to the root of the `gh-pages` branch. The release check rejects untracked files under `public/`, including local copies of the external media. Models, textures, film and audio continue to stream from the asset CDN.
