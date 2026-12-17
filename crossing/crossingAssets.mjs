/**
 * Crossing & Muster Lab R2 CDN asset resolver (matches Shards of Stone & crossing-lab).
 *
 * All non-copyrighted binary models (`models/*.glb`) and textures (`textures/*.webp|jpg|png`)
 * live on Cloudflare R2 (`https://assets.shardsofstone.com/crossing/...`) with
 * `Cache-Control: public, max-age=31536000, immutable` and `Content-Encoding: gzip` on GLBs.
 *
 * Private local-only media (`lotr-preview.mp3`, `lotr-compare-hd.mp4`, `chants/*`) stays
 * strictly local and is NEVER routed to R2.
 */

export const CROSSING_CDN = 'https://assets.shardsofstone.com/crossing';

// Content-hash cache-busting stamps updated by tools/sync-crossing-r2.mjs on every R2 publish.
// Empty map falls back cleanly to un-suffixed immutable CDN paths.
export const CROSSING_ASSET_HASHES = {
  "chants/chant_1.mp3": "00c9ac3c",
  "chants/chant_2.mp3": "4e99cb16",
  "chants/chant_3.mp3": "ca1cd8a2",
  "chants/chant_4.mp3": "17de6b8a",
  "chants/chant_5.mp3": "ddbff5b4",
  "chants/isengard_theme_loop.mp3": "19c805ce",
  "lotr-compare-hd.mp4": "231a2baa",
  "lotr-preview.mp3": "2181e430",
  "models/ent_birch.glb": "8409b8b8",
  "models/ent_chestnut.glb": "5af0ee1f",
  "models/ent_oak.glb": "c5cfab78",
  "models/ent_pine.glb": "76dc8105",
  "models/ent_treebeard.glb": "d3ae2cf1",
  "models/ent_willow.glb": "5e7c3a05",
  "models/grima.glb": "3ce8eb68",
  "models/isengard_pike.glb": "0d0c380b",
  "models/muster/raven-flight-v1.glb": "bbad0562",
  "models/orthanc.glb": "0cd3d0bf",
  "models/saruman.glb": "ef9ba875",
  "models/uruk_banner.glb": "245a0520",
  "models/uruk_hero.glb": "6fb2b677",
  "models/uruk_pikeman.glb": "6fb2b677",
  "models/uruk_swordsman.glb": "57c8b643",
  "models/uruk_torchbearer.glb": "6776a01e",
  "textures/alpine_rock_albedo.webp": "f088b5c5",
  "textures/alpine_rock_normal.webp": "2232c1b6",
  "textures/dam_stone_albedo.webp": "23cd33b6",
  "textures/dam_stone_normal.webp": "f4e760e4",
  "textures/dark_timber_albedo.webp": "edfcd028",
  "textures/dark_timber_normal.webp": "53b5a3d5",
  "textures/grima_velvet_albedo.webp": "6fced5cf",
  "textures/grima_velvet_normal.webp": "ade0d851",
  "textures/isengard_ground_albedo.webp": "5dd000aa",
  "textures/isengard_ground_normal.webp": "c5795358",
  "textures/isengard_loading_bg.webp": "8056a4fb",
  "textures/isengard_logo.webp": "f16b7e75",
  "textures/isengard_overcast_env.webp": "bba2aee1",
  "textures/obsidian_stone_albedo.webp": "4dd270fe",
  "textures/obsidian_stone_normal.webp": "713fe681",
  "textures/orthanc_chamber_env.webp": "2778b146",
  "textures/overcast_sky.webp": "e2c30690",
  "textures/ring_wall_slate_albedo.webp": "d26c6ce4",
  "textures/ring_wall_slate_normal.webp": "dfc97157",
  "textures/saruman_robe_albedo.webp": "747ff5f3",
  "textures/saruman_robe_normal.webp": "bcca622f",
  "textures/smoke_puff.webp": "032a03f8"
};

/**
 * Resolve a `/crossing/...` relative path (e.g. `models/orthanc.glb` or `textures/isengard_logo.webp`)
 * to its Cloudflare R2 CDN URL, unless `?localAssets=1` is explicitly requested in the URL query.
 */
export function crossingAssetUrl(relPath) {
  const clean = String(relPath).replace(/^\/+/, '').replace(/^crossing\//, '');
  const useLocal = typeof location !== 'undefined'
    && new URLSearchParams(location.search).get('localAssets') === '1';
  const hash = CROSSING_ASSET_HASHES[clean];
  const suffix = hash ? `?v=${hash}` : '';
  if (useLocal) return new URL(clean, import.meta.url).pathname + suffix;
  return `${CROSSING_CDN}/${clean}${suffix}`;
}
