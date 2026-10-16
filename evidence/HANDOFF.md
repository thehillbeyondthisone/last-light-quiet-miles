Relocated on 7 October 2026 to C:\Users\fillt\source\repos\threejs-conference-z31. See evidence/relocation/RELOCATION.md for verified old/new paths and preserved files. Historical JSON evidence retains original capture locations.

Current materials and guide: see MATERIALS_HANDOFF.md. Functional/visual checks pass; clean final frame-time acceptance is blocked by the separate GPU-heavy workload. Previous milestones below.

Current interior refinement: see INTERIOR_HANDOFF.md and interior-screenshot-uploads.json. Previous original-city milestone below.

# Completed local original-city adaptation

Project: C:\Users\fillt\source\repos\threejs-conference-z31

Verified URL: **http://127.0.0.1:5196/**. Double-click **Play Z31 Upstream.cmd**, or run node launch.mjs. Launcher provides local asset/audio routes and binds only to loopback. Open Chrome on Toast with Steam Link connected and SteamVR ready, sit facing forward, then click Enter VR. A/X recenters; B/Y parks; trigger rays operate cockpit controls; thumbsticks control throttle and steering. Desktop: I ignition, P cassette, L lights, W wipers, C cruise, Space park. Reduced effects disables rain, bloom and reflection captures. ?post=0 bypasses cinematic post; ?scene=procedural selects the retained procedural street. Never use ?xrtest=1 for native headset use: explicitly test-only emulation.

Hardware: RTX 4060, 8188 MiB reported VRAM, driver 596.49; Ryzen 5 5600X; 32 GB RAM. Chrome 154.0.8037.95, Edge 154.0.4258.53; Node 24.18. SteamVR OpenXR installed. No software install, system security/audio/runtime setting change, purchase, push or publication.

## Result

Pinned upstream checkout: https://github.com/ektogamat/threejs-conference at 8cc20593b2270e2ce832e7b7b44356705daddec4, with local uncommitted changes. The actual original city GLB (78 meshes, 587,824 triangles), original billboard meshes/video materials, wet pavement textures, environment loader, lighting factory, GPU rain, collision-height pass, ripple graph, bloom and Neon Noir grade now surround the original approximate Z31 cockpit. This replaces the earlier procedural-city presentation. Code notices and upstream technique instructions are retained.

Main rendering uses Three.js 0.185.1 WebGPURenderer with tested WebGL2 backend on hardware ANGLE/D3D11. Black-pavement defect fixed in upstream TSL ripple graph by ordering smoothstep bounds and guarding zero normalization. Stereo planar reflections use separate eye targets and world-projected UVs; one capture updates every fourth XR frame, alternating eyes, at 35% viewport resolution. Each eye refreshes every eighth frame. Reflected motion can lag. XR framebuffer draw-buffer ordering and camera-parent adapters eliminate observed emulation warnings and retain seated meter-scale rig.

## Final verification

- npm run build: passed; expected large-chunk advisory only.
- npm test: 6 state checks passed.
- npm run test:browser: 29 checks passed, including city/effects, interactive controls, media, input, two views/controllers, seating/recenter and clean XR exit; errors and failed requests empty.
- npm run test:audio: 9 checks passed, including policy retry, pause/resume/replacement, volume/mute and controller playback.
- node tests/music.mjs: 5 actual local MP3 checks passed, including playback through emulated XR entry/exit. Duration 237.816 seconds; no media error. Media clocks do not establish headset audibility.
- node tests/atmosphere.mjs: 3 checks passed; 750 GPU rain particles sampled, all finite, zero below their sampled surface. Elevated building height data present.
- node tests/visual-final.mjs: 3 checks passed, zero console errors/warnings. Both 224x252 eye reflection targets finite, nonempty, with distinct matrices and rendered pixels; reduced-effects stereo disables reflection captures.

Controlled warmed browser frame intervals: desktop 1920x1080 median **16.7 ms**, p95 **16.8 ms**; IWER stereo 1280x720 median **16.7 ms**, p95 **22.3 ms**; reduced-effects stereo median **16.6 ms**, p95 **18.5 ms**. Browser/emulation cadence measurements, not native headset/GPU frame delivery or 72/90 Hz guarantees. First compilation can stall entry. Test JSON/image evidence in this directory.

## Successfully uploaded screenshot evidence

All uploads succeeded, Library version 0. Corrected final capture supersedes earlier black-pavement milestone.

| Capture | Local file | Library ID | Attachment ID |
| --- | --- | --- | --- |
| Corrected final desktop | visual-after.png | libfile_940a5d9b0a1c8191be268ceef7ce3c9f | file_0000000014f881f4a402e524b277462e |
| Before adaptation | visual-before.png | libfile_83aedd93ad048191b1fbb9eca1692a7e | file_00000000074081f5bcd9dcbb07a05c0e |
| Emulated stereo, not headset photograph | emulated-stereo-final.png | libfile_2909711f60a081919b1e7a7c2c9e8b6d | file_0000000099f082108a31774d9e51015f |

## Preserved music, fallback and limitations

User's untouched Downloads\SLOPGOTT\nsane-redux [usesuno.com].mp3 has byte-identical ignored copy in root local-audio/nsane-redux.mp3, outside dist, SHA256 16D7B90207DC4B0D7FC5C96645744F1A70705B974293F0481D6DBB0D04306BB2. Filename match only; no authentication against Suno URL. No audio uploaded or published. Load local tape remains available.

checkpoints/working-before-city-adaptation preserves earlier source/build/tests/config. Restore its contents into active project retaining root local-audio and node_modules; checkpoint deliberately does not duplicate those directories. Independent original night-drive project and URL http://127.0.0.1:5195/ remain intact.

**This original-city revision has not been tested in a physical Quest. Native post-processing/reflections remain experimental until that test.** Existing user-confirmed headset success pertains to an earlier version. Route is finite 40 m alley preview with 80 m mirrored cycle. Extended driving, driving collision/vehicle physics and steering-following navigation absent. Cockpit/body/footwell detail approximate; rearview display decorative; 1984 anniversary trim provisional. No Z32 model used.

Code is MIT with original notices. Selected city/maps/video assets are ignored local evaluation sidecars; individual redistribution permissions unresolved and not covered by code MIT license. HDRI provenance verified byte-for-byte against official Poly Haven Sunflowers (Pure Sky), CC0: https://polyhaven.com/a/sunflowers_puresky and https://polyhaven.com/license; see license-verification/hdri-provenance.json. No asset bundle published. Remaining acceptance work: physical Quest entry/comfort/performance/audio test; native reflection validation; individual redistribution rights before sharing assets.

