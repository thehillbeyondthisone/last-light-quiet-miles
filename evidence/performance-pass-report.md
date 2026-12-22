# Z31 performance pass

Measured 2026-11-11 in America/Chicago on ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11).

Three fresh headless Chromium processes per build and resolution, using the real desktop GPU. Same prescribed city/expressway paths, seated camera, rain, wipers, post effects and quality settings. The stock head unit has its tape paused, so these FPS samples do not stress music-triggered vision. No slow-frame removal. Navigation time ends when Drive is enabled and the initial scene has completed shader linking. HTTP and GPU shader disk caches are disabled; OS/driver caches are not purged.

| Resolution / metric | Before | After |
|---|---:|---:|
| 1280 × 720 fresh-browser load | 47.5 s | 13.9 s (71% shorter) |
| 1280 × 720 city FPS | 60.0 | 60.0 |
| 1280 × 720 city p95 frame time | 16.8 ms | 16.8 ms |
| 1280 × 720 city mean submitted triangles/frame | 1,788,087 | 1,349,085 |
| 1280 × 720 city mean draw calls/frame | 483.1 | 449.1 |
| 1280 × 720 expressway FPS | 60.1 | 60.1 |
| 1280 × 720 expressway p95 frame time | 16.7 ms | 16.8 ms |
| 1280 × 720 expressway mean submitted triangles/frame | 979,135 | 949,873 |
| 1280 × 720 expressway mean draw calls/frame | 426.5 | 404.6 |
| 2560 × 1440 fresh-browser load | 45.0 s | 14.0 s (69% shorter) |
| 2560 × 1440 city FPS | 60.0 | 60.1 |
| 2560 × 1440 city p95 frame time | 16.8 ms | 16.7 ms |
| 2560 × 1440 city mean submitted triangles/frame | 1,789,714 | 1,349,723 |
| 2560 × 1440 city mean draw calls/frame | 483.2 | 449.1 |
| 2560 × 1440 expressway FPS | 60.0 | 60.1 |
| 2560 × 1440 expressway p95 frame time | 16.8 ms | 16.8 ms |
| 2560 × 1440 expressway mean submitted triangles/frame | 979,069 | 950,249 |
| 2560 × 1440 expressway mean draw calls/frame | 426.5 | 404.6 |

Both resolutions were approximately 60 FPS presentation limited before and after. The measured gains are startup time, geometry workload, draw calls and asset size; this desktop test does not demonstrate a higher capped frame rate.

## Cockpit and distance detail

The full player-car GLB and both Blender source files have identical SHA-256 hashes to the pre-pass versions. The seated car retains its full geometry, textures, instruments and controls.

| Garage distance | Geometry before → after | Draw calls before → after | FPS before → after |
|---|---:|---:|---:|
| 7 m | 425,102 → 425,102 | 741 → 741 | 60.0 → 60.0 |
| 20 m | 425,102 → 65,009 | 741 → 35 | 60.0 → 60.0 |
| 40 m | 425,102 → 17,750 | 741 → 35 | 60.0 → 60.0 |

Car distance levels load only beyond their thresholds, retain the full source until ready, and immediately restore full detail near the car or during body inspection. Distant cabin fittings are simplified.

Journey and East Port use Blender-authored high/middle/far meshes, bounds-aware distance selection, hysteresis and per-camera BatchedMesh culling. Road/collision metadata is unchanged.

| Scenery | Original bytes | Packed bytes including all LODs | High / middle / far triangles |
|---|---:|---:|---:|
| journey | 9,485,656 | 2,497,428 | 175,504 / 103,168 / 50,762 |
| east-port | 5,672,296 | 3,569,092 | 81,141 / 64,213 / 55,128 |

## Startup implementation

Core, mirror, collision-height, beauty MRT, rain, water and optional vision materials submit program links in a shared scoped queue. CPU node building still yields between objects. Both transparent-side variants and the actual RTT/bloom filter attachments are prepared before the first live frames. All queued work completes before Drive is enabled; no effect was removed or lowered to produce these timings. Renderer hooks, material sides, attachments and scene state restore on success and failure.

## Reproduce and evidence

- `npm run test:performance`
- `node tests/performance-pass-browser.mjs --phase=after --runs=3`
- `node tests/performance-pass-browser.mjs --phase=after-1440p --runs=3 --viewport=2560x1440`
- `npm run test:car:lod`

Raw timings and every sampled interval are in `performance-before.json`, `performance-after.json` and their `-1440p` counterparts. Garage measurements and matching screenshots are recorded by `car-lod-browser.json`. The local pre-pass production build is retained under `.runtime/performance-pass-before` for comparison.

Final acceptance passed 8 desktop gameplay checks, 6 garage LOD checks and 3 emulated-stereo checks, with no page errors or failed HTTP requests. Production build, 236 core unit tests, 21 performance tests, seven master-cabin tests and 12 local server tests passed.

Native headset frame rate, thermals and comfort require a physical Quest session. Emulated stereo is functional validation only.

## Matched visual checks

Captures follow the same prescribed moving path and seated camera. Clock and rain animation advance independently; the cockpit mesh source is identical.

| Before | After |
|---|---|
| ![Before driver view](C:/Users/thisi/OneDrive/Documents/repos/threejs-conference-z31/evidence/performance-before-city.png) | ![After driver view](C:/Users/thisi/OneDrive/Documents/repos/threejs-conference-z31/evidence/performance-after-city.png) |

The garage pair uses the same 20 m camera pose. The reduced model retains the exterior silhouette while simplifying distant cabin fittings.

| Full detail | Middle distance LOD |
|---|---|
| ![Full car at 20m](C:/Users/thisi/OneDrive/Documents/repos/threejs-conference-z31/evidence/car-lod-middle-off.png) | ![Reduced car at 20m](C:/Users/thisi/OneDrive/Documents/repos/threejs-conference-z31/evidence/car-lod-middle-on.png) |
