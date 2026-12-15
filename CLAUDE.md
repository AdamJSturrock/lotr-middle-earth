# CLAUDE.md — `lotr-middle-earth`

Conventions and architecture rules for the standalone **LOTR: Middle-earth** WebGPU project.

## Core Architecture

1. **React-free 3D WebGPU engine in `public/crossing/`**:
   - All Three.js WebGPU rendering, TSL node shaders, GPU army instancing, terrain streaming workers, and landmark geometry live as native ES modules in `public/crossing/*.mjs`, importing Three.js exclusively from `../vendor/crossing-cf7c979f.mjs` and loaders from `../vendor/crossing-loaders-d410a21c.mjs`.
   - React (`src/app/muster-lab/`) handles only HUD controls, timeline scrubbing, audio orchestration, minimap canvas, and mounting the WebGPU `<canvas>`.
2. **Single Unified World**:
   - HD Isengard sits at `(0, 0, 0)` in the same scene as the continental Middle-earth world (`middleEarthWorld.mjs` + `middleEarthTerrain.mjs` + `middleEarthStream.mjs`).
   - Do NOT split Middle-earth exploration back into a separate canvas or disconnected scene.
   - Heavy Isengard-local passes (GPU army, Orthanc interior, caverns) automatically cull when the camera travels beyond `6.2 km` from `(0, 0, 0)`.
3. **WebGPU Performance & LightsNode Rule**:
   - Never toggle `group.visible` on a parent group containing active `PointLight` / `SpotLight` nodes at runtime — doing so invalidates Three.js WebGPU's `LightsNode` shader cache and causes multi-second frame stalls. Keep light parents permanently `visible = true` and animate `light.intensity = 0` when inactive.
4. **Binary Assets & Cloudflare R2**:
   - Keep binary `.glb`, `.webp` (models/textures), `.mp3`, and `.mp4` files out of git (see `.gitignore`).
   - All runtime binaries resolve via `public/crossing/crossingAssets.mjs` (`https://assets.shardsofstone.com/crossing/...` by default, or `/crossing/...` with `?localAssets=1`).
   - After modifying any local binary model/texture/audio, run `npm run sync:r2` to pre-gzip, upload to R2, and update `CROSSING_ASSET_HASHES`.
5. **Visual Reference Bible**:
   - Consult `docs/LOCATIONS_REFERENCE_BIBLE.md` and `docs/locations_reference.json` when modeling or tuning Middle-earth realms across *The Lord of the Rings* / *The Hobbit* films and Amazon Prime's *The Rings of Power*.

## Verification Commands

```bash
npm test            # Engine, terrain, world, and timing unit tests
npm run typecheck   # Strict TypeScript check
npm run build       # Production Next.js build
```
