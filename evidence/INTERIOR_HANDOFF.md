Relocated on 7 October 2026 to C:\Users\fillt\source\repos\threejs-conference-z31. See evidence/relocation/RELOCATION.md for verified old/new paths and preserved files. Historical JSON evidence retains original capture locations.

Current material pass: see MATERIALS_HANDOFF.md and materials-library-uploads.json for the completed PBR materials/HTML guide, current screenshots and performance blocker. Earlier interior milestone below.

# Z31 interior refinement handoff — 6 October 2026

Active project: C:\Users\fillt\source\repos\threejs-conference-z31
Run: Play Z31 Upstream.cmd, or node launch.mjs. URL: http://127.0.0.1:5196/ (loopback only). Existing server PID at handoff: 25900.
Chrome on Toast; Steam Link/SteamVR ready; sit facing forward; Enter VR. A/X recenters; trigger rays operate controls; B/Y parks. P plays/pauses the local cassette.

## Reference inspection and result

Viewed the actual pixels of night-drive/references/z31-interior-reference.webp and z31-digital-dash-reference.jpg, plus RM Sotheby's same-car full cabin, full cluster and gauge close-ups. Research-only gallery copies/sources are in ignored evidence/interior-research, outside dist. Source: https://rmsothebys.com/auctions/es19/lots/r0077-1984-nissan-300zx-turbo-50th-anniversary/ . Nissan reference: https://usa.nissannews.com/en-US/releases/1984-nissan-300zx-turbo-50th-anniversary-edition . Coherent trim: photographed US-delivered 1984 Turbo 50th Anniversary automatic, used as reference, not a user-confirmed trim.

Three comparison/refinement passes and corrections: (1) rebuild silhouette and instrument artwork; (2) compare/fix hidden vents, wheel wing outline, hood curvature, materials and period controls; (3) refine typography, steering shroud, automatic legend, upholstery and door/tunnel details. Capture angle and inspection light are recorded, estimated rather than camera-calibrated. The identical before/after view is captured from the preserved baseline and current build.

Concrete improvements: tapered deeply recessed digital binnacle instead of flat rectangle; rounded hood/lip; single speed digit at rest with separated units; separate numeric tach and curved segmented tach display; outline arrows, gauge calibration/icons, warning row and lower odometer/trip layout; broad two-spoke horn pad with gold Z and pale wheel controls; narrower sloped HVAC/cassette stack with recessed round vents, knobs, cassette slot and six preset caps; automatic T lever and readable vertical legend; relocated ancillary panel; charcoal trim, grain/stitching, seat/door contours and closed carpeted firewall/footwell. All runtime texture artwork is original; no reference photos are used as game textures. Fine unreadable factory console legends are left blank. Functional prototype labels/status remain.

Only cockpit artwork/model, comparison/control tests, README and research ignore entry changed during this refinement. Original city/asset/effect code, local music and XR implementation are preserved. No new passes, external asset installations, publishing, push, purchases or OS/network/security settings.

## Checkpoint

checkpoints/working-before-interior-refinement holds the pre-edit source, built output, tests/config and evidence. Restore into the active project while keeping root node_modules, local-audio and local-reference-assets, which are intentionally not duplicated. Previous city checkpoint and independent 5195 prototype remain intact. Temporary read-only comparison server on 5197 closes automatically.

## Verification

- Final npm run build passed (146 modules; expected large-chunk advisory). Six state checks passed.
- 29 browser regression checks passed: city/effects retained, UI/cockpit action, local WAV/MP3 controls, throttle/steering, recenter, stereo/controllers, reduced effects and clean session exit. No errors or failed requests.
- 36 focused cockpit checks passed: all 21 physical targets by actual mouse events, 14 unique actions by emulated controller trigger and two-view/two-controller meter scale. Target positions/action mappings are retained through final material/legend corrections.
- 5 actual user-MP3 checks passed: decoded 237.816 s, clock advances, playback survives emulated XR entry/exit, controller play/pause and volume. No audio error. The broader 9 audio-policy checks are retained from the prior integration; audio source code is unchanged.
- 3 GPU rain checks passed after the seat correction: 750 finite moving samples, elevated building height data, zero particles below their sampled surface.
- Final comparison screenshots and 3 final visual/stereo checks passed on the final build, zero errors/warnings. Separate finite nonempty 224x252 eye reflection images and distinct projection matrices; projection absolute difference 0.07087500113993883 and pixel mean absolute difference 0.04889861545620524. Reduced effects disables reflection captures.

Latest browser frame intervals: desktop 1920x1080 median 16.7 ms, p95 49.8 ms; IWER stereo 1280x720 median 16.0 ms, p95 28.7 ms; reduced-effects stereo median 16.7 ms, p95 22.7 ms. Hitches remain in the measurements. GPU load was 39% outside the test at a subsequent read; these are not isolated/native headset or GPU timing benchmarks. Do not claim stable 60/72/90 Hz or attribute the hitches to one cause. No physical Quest test was performed on this refinement. Native post/reflections, comfort, reach, audio routing and frame delivery remain acceptance work.

Evidence: browser-tests.json, interior-controls-tests.json, music-tests.json, atmosphere-tests.json, visual-final-tests-interior.json, interior-before.json and interior-final.json. The latter records capture-only neutral lighting and fixed cameras; normal night lighting is unchanged.

## Confirmed Library uploads

All six final screenshot uploads succeeded, Library version 0, and their returned version metadata is persisted on the original files through native NTFS streams. Local names below are relative to evidence/. The final files supersede interim interior-after captures.

| Screenshot | Library ID | Attachment ID |
| --- | --- | --- |
| interior-before-reference-angle.png | libfile_03cd9e423eb08191aa1d6f2a3b1030d3 | file_00000000f6ec81f6aac87a859e0a7f2b |
| interior-final-driver.png | libfile_369f6985dfec81918c66f1905aca435f | file_00000000826882308073eb317c9261ef |
| interior-final-reference-angle.png | libfile_ed1bfb0060688191a39702fca27097f9 | file_00000000903481f4abef2ddcce384cb4 |
| interior-final-cluster.png | libfile_208e39d249308191874d05c16c758e6b | file_00000000037881f98c38c120c6ff63ff |
| interior-final-console.png | libfile_1d5d1a407b10819185ef4d4f1057413f | file_00000000001081f6aafa751bb6f64b53 |
| emulated-stereo-final-interior.png | libfile_8237489542cc81918bf4a8f5daaf9e4d | file_000000001e5481f59787eec230a2d8f7 |

## Remaining fidelity gaps and prototype semantics

This is a closer reference reconstruction, not an exact factory scan. Factory measurements/font, small center-stack/switch engraving, precise seat shape/wrinkles/embroidery, unseen console surfaces and full body/roof trim remain unresolved. Some cabin forms are still visibly simplified. The rearview image and auxiliary gauges remain illustrative. No Z32 geometry is used.

Preset 1 maps to tape play/pause, 2 to volume down and 3 to volume up; 4–6 are visual caps. Wheel buttons remain tape/volume/cruise/park actions. Ancillary SELECT recenters; BODYSONIC dial is visual, not a vibration simulation. These prototype mappings preserve useful controls, not every original electronic function.

User-provided MP3 stays ignored/local, outside dist and was not uploaded. City/maps/video redistribution rights remain unresolved; source code retains MIT notices and HDRI is verified CC0 as documented in the prior city handoff. Reference research photographs are excluded from Git/build and were not uploaded. No remaining tool-connection blocker; the brief execution disconnect recovered.
