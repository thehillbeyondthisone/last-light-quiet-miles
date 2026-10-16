Relocated on 7 October 2026 to C:\Users\fillt\source\repos\threejs-conference-z31. See evidence/relocation/RELOCATION.md for verified old/new paths and preserved files. Historical JSON evidence retains original capture locations.

# Material pass and live materials guide — 6 October 2026

Both the requested reference-based material pass and beginner HTML guide are implemented on Toast. Functional/visual verification passes. Clean final performance acceptance remains pending because a separate graphics workload saturated the GPU during the final comparison. No other application was stopped and no OS/runtime settings were changed.

## Launch and deliverables

Project: `C:\Users\fillt\source\repos\threejs-conference-z31`

- Game: double-click `Play Z31 Upstream.cmd`; http://127.0.0.1:5196/.
- Live guide: double-click `Explore Z31 Materials.cmd`; http://127.0.0.1:5196/materials.html. Also linked in the game control bar.
- Portable guide: double-click `Z31 Materials Guide.html`. This **869,026-byte self-contained HTML** embeds the renderer, model, procedural textures, CSS and project/Three.js MIT notices. Tested directly from file:// with no asset/network requests. SHA256 `855C2C70E223B868FDF122D568E625856F16F7141E21AA898EBE92CB4859A9D7`.
- Before-material checkpoint: `checkpoints/working-before-materials-pass` (source, build, tests, notices and prior evidence). Earlier city/interior checkpoints remain intact.

## Actual material changes

`src/z31/cockpitMaterials.js` authors separate 512-square pigment, normal and roughness maps for fine dash vinyl, softer wheel/seat leather and molded control plastic. Nominal metric UVs keep grain near millimeter scale. Seat inserts have recessed sewn-diamond normal detail and a small authored seam AO map; no displacement or new full-scene AO pass. Pale printed controls are nonmetallic plastic. Metalness is used on narrow bright trim and the muted Z badge. A faint transparent PBR gauge cover adds restrained reflection without transmission/refraction. All reference photographs were inspected as visual research; no photo pixels or external texture assets were added. See `material-provenance.json` for nominal scales and the approximately 17.3 MiB procedural map/mipmap budget.

Original shape, dashboard layout and physical control targets remain. Trim/font/embroidery, seat wrinkles and some cabin forms are still approximations. Grain dimensions are not factory measured, and planar UV projection is approximate at curved transitions. Glass approximates transparency/reflection; it does not reproduce thick optical glass. Night illumination remains the game default; guide and neutral comparison images use separate inspection lighting.

The guide uses the final game cockpit/material code. Five views show dash vinyl, wheel leather, seat seams, plastic controls and gauge glass. Base color, normal detail, roughness, metalness, seat AO and gauge-cover toggles provide real rendered comparisons. Light movement/sweep, plain/restore and reset controls work. Normal/bump maps versus displacement are explained in plain language; no educational-only technique is mislabeled as used by the game.

## Avoidable refresh work removed

The full-resolution 1536x640 instrument canvas now uses a CPU-backed 2D context (`willReadFrequently`) and repaints/uploads only when a displayed value changes. Tape and auxiliary displays also refresh on changed content. Speed, RPM, trip, ignition/warnings, cruise/brake lamps and hazard blinking were explicitly checked. Dimmer remains a material tint. The runtime frame readout now retains a fixed 240 recent frames, includes long stalls and resets across XR/profile changes. Independent benchmarks use fresh samples rather than this rolling UI readout.

## Verification

- Production game and single-entry portable-guide builds pass. Expected large-Three.js bundle warning remains.
- **107 checks pass:** 6 state/unit, 36 physical mouse/IWER controls, 29 broader browser regressions, 5 actual user-MP3 playback checks, 3 GPU rain checks, 3 two-eye/reflection/quality visual checks, 15 guide checks and 10 display-update checks. Final browser errors/warnings are empty.
- Audio clock advances; controller pause/resume/volume and XR entry/exit retain actual local MP3 playback. No physical audibility/routing claim.
- Two views/controllers retain meter scale; translated/yawed-head recenter is verified in IWER. Both eye reflection targets are finite/nonempty with distinct projections/rendered images. Reduced effects disables those captures.
- 750 actual GPU rain positions remain finite/moving, with zero particles below their sampled collision height.
- Every guide effect changes the rendered canvas. Light movement/sweep and plain/restore work; 390px layout has no horizontal overflow. Portable HTML opens directly from disk, its controls work and it fetches no assets.

Evidence: `material-guide-tests.json`, `display-materials-tests.json`, `interior-controls-tests.json`, `browser-tests.json`, `music-tests.json`, `atmosphere-tests.json`, `visual-final-tests-materials.json`, `material-provenance.json` and `materials-library-uploads.json`.

## Performance findings and acceptance blocker

Controlled pre-material A/B conditions: installed Chrome 154, hardware ANGLE/D3D11 RTX4060, headless, one active page, DPR1; 1920x1080 desktop or 1280x720 IWER stereo; balanced effects, parked/ignition on, rain on, wipers off, tape paused, UI hidden. Each mode warmed for 12 seconds then sampled the actual render-loop start intervals for 12 seconds, retaining all stalls. Reversed/repeated order. Synchronous CPU costs are measured, not GPU execution time. User applications were left running.

- Original-city pre-interior checkpoint desktop: **16.7/16.8 ms median/p95** in both repetitions. Refined interior before this material pass: **16.7/16.8 ms** in both repetitions. The previously reported 49.8 ms desktop p95 did not reproduce under these conditions.
- Original-city pre-interior checkpoint stereo p95 **22.1/22.7 ms**; refined interior **26.6/26.0 ms**. Longer intervals correlate with display refreshes. A valid test-only run suppressing display uploads, while retaining cockpit geometry/materials and drawing code, returned **22.9 ms p95**. This establishes display upload cadence as a contributor to that stereo regression; it does not identify every GPU/driver cost.
- After the material pass, the GPU was already **94% loaded, 5,934 MiB, 79°C before the benchmark browser launched**. A Windows GPU-engine snapshot attributed **88.2% to `FactoryGameSteam-Win64-Shipping.exe`**, about 1% to Chrome and 5.4% to System. This application was not stopped. Later before/after snapshots remained roughly 90–98% loaded.
- Under that contention even the immediate pre-material checkpoint desktop measured **105.9/154.9 ms**; final materials desktop **93.6/124.1 ms**. Checkpoint stereo repetitions **98.6/157.2** and **93.1/124.2**; final materials stereo **78.5/115.5** and **88.8/103.2 ms**. These are **contended measurements, not clean final performance or proof of improvement**.
- Final parked cases record **zero display texture changes and zero display mipmap rebuilds** during fresh samples; checkpoint cases upload unchanged displays repeatedly. Changing-value behavior passes separately. The last short visual run also contains large XR stalls under this same load and must not be used as a clean benchmark.

Evidence: `performance-interior-before-optimization.json` (desktop), `performance-interior-before-optimization-stereo.json`, the valid freeze-display case in `performance-interior-isolation.json`, and `performance-interior-contended-balanced.json` (six balanced cases). Reduced-effects and changing-gauge stress evidence is appended below when complete. The initial final-materials run preserved six balanced cases then the test harness tried to select quality after XR had hidden the UI; the corrected harness selects quality before entry. This was a benchmark-ordering issue, not a game failure.

**Remaining blocker:** repeat the final warmed comparison after the graphics-heavy workload is paused. Optional clarification was sent; no reply/authorization to alter another application has been received. Run from the project in PowerShell, while the existing local server is running:

```powershell
$env:PERF_BASELINE='checkpoints/working-before-materials-pass/dist'
$env:PERF_SUFFIX='idle-final-materials'
$env:PERF_VARIANTS='[{"build":"baseline","mode":"desktop"},{"build":"current","mode":"desktop"},{"build":"current","mode":"stereo"},{"build":"baseline","mode":"stereo"},{"build":"baseline","mode":"stereo"},{"build":"current","mode":"stereo"},{"build":"current","mode":"lowStereo"},{"build":"current","mode":"stereo","gaugeStress":true}]'
node tests/performance-interior.mjs
```

The last case deliberately changes speed/RPM each frame to stress changing gauges; it is synthetic and should not be labeled normal driving. The benchmark owns only its temporary loopback checkpoint server and test browser, and closes them on completion.

No physical Quest headset test was performed on this pass. No native frame delivery, comfort/reach, headset audio routing or Steam Link latency has been accepted. Native post/reflections remain experimental. Finite alley preview/driving-collision and original asset-rights limitations remain as documented in the prior handoffs. User MP3 stays local/ignored/outside dist and was not uploaded; city/maps/videos remain local evaluation only.

## Confirmed native Library attachments

All creates succeeded (version0). Returned version attributes and Library IDs are persisted on original files using native NTFS streams. No source reference photographs were uploaded. Filenames below are relative to project root for HTML and `evidence/` for PNGs.

| Deliverable | Library ID | Attachment ID |
| --- | --- | --- |
| Z31 Materials Guide.html | libfile_98b7339a82a88191845ab58c0e722395 | file_000000003c0c81f6a16d138d390bb8e1 |
| materials-final-driver.png — actual seated night view | libfile_9291d74566a08191a41827d0a166ed8d | file_0000000060ac81f58d8f6505af5e025b |
| materials-final-reference-angle.png — neutral inspection | libfile_feeb65db9e108191989a406464918ec2 | file_00000000273c822f9cf95423bc0b171a |
| materials-final-cluster.png — neutral close-up | libfile_bec1ec564d1081919ba9d29e2f11d017 | file_000000000df481f6b7fd869be2c6045a |
| materials-final-console.png — neutral close-up | libfile_9c7a470bc1a48191abee0943bd943d23 | file_00000000967082309d79cf7de8ac7430 |
| material-guide-final.png — live dashboard vinyl example | libfile_8072aa6797388191a32be98feec8ca55 | file_000000000a0c81f5944b715ff214ecd7 |
| material-guide-wheel.png — live leather example | libfile_c0fd122aaa208191ab19008cf85a371a | file_000000007e58820c82d6fe8d1eb81407 |
| material-guide-seat.png — live seam/contact AO example | libfile_a3b8eb6b90e88191ad5c4721c2db95ad | file_000000001fcc81f5b073f2d87559fbf3 |
| emulated-stereo-final-materials.png — IWER only | libfile_7571a44311808191abbd773c6a2aebbb | file_0000000023e881f5b7d435bd24a63c20 |

Before-material comparison photos retain their earlier confirmed native IDs in `INTERIOR_HANDOFF.md`; screenshot framing and neutral capture lighting are the same, while the guide is an additional inspection view. Do not present inspection or emulated images as native headset photographs.

## Completed reduced-effects and changing-gauge runs

`performance-interior-contended-stress.json` completes the corrected low-profile and synthetic changing-gauge cases without browser errors/warnings. Both use the same 12-second warm/12-second fresh sample method.

- Reduced-effects IWER stereo under 88–92% before/after GPU load: median **26.4 ms**, p95 **41.1 ms**, 501 intervals; zero display changes/mipmap rebuilds while parked. Reflection captures are disabled.
- Synthetic changing-gauge balanced stereo under 92–73% before/after GPU load: median **95.3 ms**, p95 **123.4 ms**, 129 intervals (maximum531.1 ms retained); 42 instrument changes/mipmap rebuilds. Values continue updating instead of freezing. This includes artificial speed/RPM variation and moving road visibility; it is not a normal driving benchmark or clean performance acceptance.

The benchmark browser and temporary checkpoint server closed normally after both cases. There are no remaining running test jobs from this pass. The normal game loopback server is left ready. Clean final timing still needs the separate graphics workload paused; no physical headset claim is made.
