# HISTORY

Running log of recent changes. Newest first. Detailed write-ups live in the linked handoff docs.

## 2026-10-31 — Spatial atmosphere and propulsive NSANE drive

- Added local lamp/neon scattering and low mist in two distance-budgeted instanced
  draws, with per-eye view-space shading and rain-height exclusion.
- Added opaque, bevelled upper-facade layers that peel outward into nested solid
  forms. DMT shares its experience clock and supplies restrained material relief;
  the original road, buildings, collision map and seated pose remain intact.
- Gave NSANE authored passage speeds and a faster bounded route pace. Desktop
  peripheral blur is on for the song, protects cockpit depth edges and stays off
  in XR. Existing driver/source overrides retain priority.
- Validated controller/geometry tests, real local playback, both rendering
  backends, occlusion, parallax, emission-free lighting and stereo buffers.
  See [spatial atmosphere](docs/techniques/spatial-atmosphere.md).

## 2026-10-26 — Midnight Coast connected journey

- Added a 4.51 km expressway/coast tour and 2.58 km local harbor circuit, with
  an optional physical fork, continuous return and saved per-junction route choice.
- Authored elevated road structure, tunnel, lamps/signs, waterfront, cranes,
  ships, skyline and overlook in a separate Blender scene/project; exported
  spatial material batches for runtime distance culling.
- Added height-aware road following and cruise, desktop J/route selector and
  controller-accessible passenger ROUTE switch. Existing cockpit/head tracking,
  GPU rain and per-eye planar reflection budgets are reused.
- Moved the journey visualizer onto the passenger dash to preserve its vistas;
  corrected the condensation texture mask channel and enabled automatic climate
  control for a clear initial journey view. Tunnel rain audio softens under cover.
- Added unit/full-lap physics checks and browser/GPU/emulated-XR journey evidence.
  Native physical-headset performance and comfort remain unverified.
## 2026-10-24 — Echo City driving and MilkDrop

- Echo cues predict forward travel so driving no longer overtakes their delayed
  facade answer. Continuous low-window light follows 16 real FFT bands; energy
  rises, spectral changes and onsets trigger phrases on tape, synth and radio.
- Added real Butterchurn MilkDrop presets to a labeled passenger display and two
  shared street screens, with saved switches, brightness and preset controls.
  Lazy loading and small 24/12 Hz feedback canvases bound the added work.
- Added seated driving GPU checks and rain-height exclusion checks, plus music
  cue and visualizer lifecycle tests. Details: Z31_README.md.

## 2026-10-24 — East Port is drivable

- Added `?scene=east-port`, a City selector, and `Play East Port.cmd`. The original
  alley remains available. East Port loads the authored Blender kit as 22
  instanced material batches across three two-sided blocks.
- Shared placement data supplies a 170 m street, service alleys, authored obstacle
  collision, cruise guidance and a separate straight traffic corridor.
- Integrated existing GPU rain, wet-road per-eye planar reflections, bloom/grade,
  passing cabin neon, music response and semantic Echo City facade bindings.
- Public runtime assets are original geometry plus attributed CC0 Poly Haven
  materials/props; the runtime scene does not load the evaluation-only alley.
- Reproducible runtime exporter: `authoring/export_east_port_runtime.py`. Checks:
  `npm test`, `npm run build`, `npm run test:east-port`. See Z31_README.md for usage.

## Current state (as of 2026-10-20)
- Active revision: **interactive-1** (cockpit), with drivable alley, optional Vibe mode and passing cabin neon; experimental traffic is off by default. Backtick (`) opens the debug menu to toggle traffic for the session. Game at http://127.0.0.1:5196/ (`Play Z31 Upstream.cmd` / `node launch.mjs`).
- Location: `C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31`.
- Git: local branch **`z31`** on top of upstream `8cc2059` (ektogamat/threejs-conference). Nothing pushed. `git` is not on PATH here; GitHub Desktop's bundled git works (`%LOCALAPPDATA%\GitHubDesktop\app-*\resources\app\git\cmd\git.exe`).
- Sparse checkout (non-cone) includes root files plus `.cursor/ docs/ src/ authoring/ evidence/ tests/ guide-build/ public/notices/`. The rest of upstream `public/` (audio, video, models, fonts) is deliberately excluded; those assets are served from `local-reference-assets/`.
- Evidence PNG/HDR captures are git-ignored and live on disk only. Folder checkpoints in `checkpoints/` remain.
- Not yet tested in a physical Quest 3 since the procedural 5196 build (city, interior, materials and driver-fidelity passes are all headset-unverified).

## 2026-10-24 — Alpine CDA-7894 detail pass (revision alpine-cda7894-2)
- Re-laid the nose from a front photo (pixel positions corrected for the camera angle; still estimated, not measured). `authoring/author_alpine_cda7894.py` now builds outlines with a per-corner fillet helper, so keys can lean or step.
- Shapes: TUNE / play-pause / DISP are leaning keys in a recessed top slot. The 2x2 cluster and the encoder share one raised smoked bezel (block joined to a ring), and UP is narrower than BAND to clear the ring. The knob is now 22 mm. MUTE's top-left edge follows the ring, and F and TITLE lean to match. MX / T.CORR / CENTER and ANGLE / eject are satin silver-grey. There is a tall release key at the left end and a raised display window curving round the knob. The preset row moved down to v 43–50 mm. The chrome crescent was removed (the bezel ring replaces it).
- Each key's face outline is exported in the JSON. `alpineDeck.js` prints fills to the true shape, and MODE/Q.S. now follows the arc with its end bracket. Logos and labels moved to the photo positions.
- Verified: build, guide rebuild + pack, 74 unit tests, Blender renders and live Materials Lab views. Not checked in a headset.

## 2026-10-20 — Vibe mode and passing cabin neon
- Separate Beat visuals and Tempo cruise options, with desktop checkboxes and BEATS / TEMPO / NEON cabin switches for VR. Music options default off; sign-driven cabin neon defaults on. Traffic remains off by default.
- Loaded NSANE (REDUX) matches the user's Music/SLOPGOTT MP3 exactly. On-demand local decoding plus worker analysis extracts tempo, confidence, beat timestamps and an energy envelope. Playback-clock sampling follows pause/seek/repeat; replacement invalidates stale work and requires fresh tempo opt-in.
- Tempo cruise uses existing D/cruise permission and eases phrase targets at 30–65 km/h, at most 1 km/h per second. Pedals, contact and manual cancellation disarm it until re-enabled. No automatic ignition, gear selection, steering or physics-clock scaling.
- Two short-range unshadowed cabin lights blend actual nearby sign colors by route pose, heading and distance. Fixed light count, distance fade and reduced-quality sampling; no extra render passes. Beat visuals gently accent the washes and existing bloom.
- Actual NSANE analysis: estimated 94.88 BPM, confidence 0.72; verified that this song engages tempo cruise. All authored sign cells remain in a spatial index, with only the four strongest nearby contributors per window; distant bright signs cannot remove nearby modest signs from consideration.
- Verified final build, 39 unit tests, 16 Vibe browser checks (including physical switches in IWER), 9 audio checks and the GPU rain-height check (750 samples, zero roof penetrations). No browser errors/failed requests. Rendered on/off captures show a cabin wash at the same parked pose. Physical-headset comfort, audibility and frame rate remain unverified for this update.

## 2026-10-20 — Traffic debug switch
- User reported getting stuck against traffic. Traffic now defaults off; backtick (`) or the Debug button opens a menu with a session-only Traffic checkbox. `?traffic=1` explicitly opts in; `?traffic=0` stays off. Set the option on desktop before entering VR.
- Disabling hides the cars, skips their simulation and collision checks, clears queued horn replies, and excludes disabled cars from session-log proximity/counts. City/road collision remains active.
- Focused browser regression: `node tests/traffic-debug.mjs`; the existing interactivity test explicitly opts into traffic for its traffic checks.
- Verified: production build, 14 state tests, 12 traffic/debug browser checks, 39 interactivity checks and 21 emulated VR recorder/report checks passed. No browser console/page errors. Physical-headset verification of this toggle remains outstanding.

## 2026-10-17 — Quest 3 session kit
- `QUEST3_SESSION.md`: one ~40 min seated run sheet (fit, readability, audio, haptics, grip steering, frame-rate stress) with a ratings sheet.
- `?log=1` session recorder (`src/z31/sessionLog.js`): per XR frame interval, loop CPU, speed, steer, hands on wheel, nearest car, Bodysonic bass, haptic strength, draw calls, eye midpoint and state flags; events for controls, grabs/missed grabs (distance from rim), releases, bumps, recenters, visibility, and frame rates/framebuffer/controller profiles. Thumbstick click drops a marker (double buzz). Off without the parameter.
- `serve.mjs` `POST /session-log` appends NDJSON chunks (every 20 s and at session end) to `evidence/quest3-sessions/` (raw logs git-ignored); download fallback when no endpoint.
- `tests/quest-session-report.mjs`: timing per condition after the entry window, entry stats, hitches with preceding events, steering, haptics counters (sent / no actuator / rejected), audio, seated fit, markers. `xr.js` pulses now go through one counted helper.
- Verified in IWER emulation only: `tests/session-log.mjs` (21 checks), `npm test` (14), interactivity (39), browser, interior-controls. No headset run yet; that is what the kit is for.

## 2026-10-16 — Everything interactive (revision interactive-1)
- Goal: no visual-only controls. 82 physical targets (was 21), every one verified by mouse and VR trigger in `tests/interior-controls.mjs` (which now also checks each click lands on its own target, not a neighbour).
- Drive: automatic selector P/R/N/D/2/1 (click the legend; lever moves; R refused while rolling forward, 2/1 hold 60/30 km/h; pedals auto-select D/R from P or a stop). Wheel RESUME/CANCEL/SET are real cruise controls (CANCEL no longer parks). W drives; wipers moved to V. Thumbsticks: per axis the stick pushed furthest wins.
- Steering by hand: VR grip on the rim holds the wheel (one or two hands), hand rotation = wheel rotation (`WHEEL_LOCK` 2 rad = full steer); while holding, right trigger accelerates, left brakes/reverses. Desktop: left-drag the rim. Released wheel self-centres.
- Climate: AUTO, DEMIST, OFF/LO/HI, REC, SET TEMP ±, three openable vents (instanced louvres). Live display (set point, outside/inside temperature, fan, mode). Windshield condensation builds in rain (worse on recirculation/fan off) and clears with airflow, demist, open glass; AUTO demists by itself. Clock shows real time (12/24 h) or drive time.
- Head unit (`audio.js` rewritten): tape routed through WebAudio — FF/REW/APS/STOP-EJ/PRO(repeat), cassette door and glove-box cassette swap between the user tape and a synth tape; FM/AM radio with six procedural stations, MANUAL/SCAN seek, tune ±, DX (weak 106.5/1340 only with DX), static off-station; BASS/TREB/BAL/FAD knobs (left/right half), DOLBY (tape hiss), METAL EQ, DEFEAT. Bodysonic + intensity: music low end drives controller haptics (desktop: faint seat buzz). Fan and rain sound follow the climate/open glass; door and belt chimes; hazard relay tick.
- Instruments: fuel use, coolant warm-up, oil pressure, charging volts, odometer, trip A/B (knobs), range, door/belt/low-fuel lamps with start-up bulb check, gear letter. Aux dials: real lateral g, instantaneous MPG, compass needle on heading.
- Body: doors open/close (handles; locked doors and >8 km/h refuse), lock knobs, both windows, belts, visors, glove bin, removable T-tops (their rain footprint goes too, so rain falls into the cabin), mirror day/night tab.
- Rear-view mirror is live (`rearView.js`: 256x64 render every 3rd frame, 6th in XR, off in Reduced effects).
- World: `traffic.js` — three procedural cars follow a lane derived from the drive map, keep right, queue (including behind you), honk when blocked then squeeze past, flash back at high beams, answer the horn, and are solid to the drive model. `?traffic=0` disables; `tests/drive-route.mjs` uses it (its autopilot reads the map only).
- Tests: `npm test` 14 (new selector, cruise, condensation, gauges, radio, door tests), new `tests/interactivity.mjs` (39 checks incl. desktop and VR wheel steering), `interior-controls`, `browser`, `audio`, `music`, `atmosphere`, `drive-map`, `drive-route`, guide rebuilt + `material-guide` all pass.
- Still not verified: physical Quest 3 (grip reach and feel, haptics strength, audibility of the new audio), traffic performance on a headset.

## 2026-10-16 — Blender-authored seats (revision seats-authored-1)
- The code-built seat boxes are replaced by six Blender-authored meshes from `authoring/author_driver_geometry.py` (same pipeline as the dash), exported into `driverGeometry.json` in seat-local coordinates and placed twice at runtime (driver x -0.36, passenger x 0.50): rolled cushion shell with bolster rolls rising from the front edge, puffed 2x2 stitched cushion panels, wrap-around backrest bolsters with a horizontal seam pinch, upper/lower backrest panels with a lumbar swell, a large rounded headrest and two bright stalks.
- Panels are open sheets tucked into the shells, so neighbouring panels meet in a sewn crease; they carry authored UVs mapping one `quiltMat` cell per panel (seam AO/stitches along the panel edges). Shells stay `leather`.
- 3,678 tris per seat (7,356 both); scene triangles slightly down, draw calls down 1-2. The eight dash/wheel/stack meshes are byte-identical in the JSON.
- The 50th crest stays a code plane; its position comes from a ray cast onto the authored upper panel (`anchors.seatCrest` in the JSON). Seat heights and the seated eye point (-0.36, 1.15, 0.36) are unchanged.
- Verified: `npm run build`, `npm test` (8), `tests/interior-controls.mjs`, `tests/browser.mjs` (29 checks, eye midpoint unchanged), guide rebuilt + `tests/material-guide.mjs` (15). Captures `evidence/cabin-seats-after-*.png` vs `cabin-after-*.png` (local only).
- Still approximate: proportions are visually estimated; no headrest rear oval panel or seat rails/recliner hardware.

## 2026-10-15 — Cabin shell, seats and doors (revision cabin-shell-1)
- Reference: RM Sotheby's photos of the same 1984 Anniversary car (`evidence/interior-research/rm-anniversary-19.webp`, `-supplement.webp`), already in the provenance record.
- The round "roll-cage" tubes are replaced by broad molded A-pillar trims angled toward the driver, a padded header, trimmed roof rails, a 26 cm T-bar, smoked T-top glass and two folded sun visors with hinge rods and clips. Side glass now follows the door opening on both sides (the passenger pane still drops with the window switch).
- Seats: diamond quilt replaced by puffed 2x2 cushion panels and a 2x3 backrest insert, rounder bolsters, larger separate headrest. Doors: padded top roll and chrome lock knob.
- An invisible roof footprint (colour/depth writes off) is seen only by the rain height pass, so rain stops on the roof instead of falling into the cabin (height map reads 1.65-1.67 m over the cabin).
- Geometry is code-built (RoundedBox strips), not Blender-authored; proportions are visually estimated from photos.
- Portable `Z31 Materials Guide.html` rebuilt from the new cockpit code; guide tests pass.
- Captures: `evidence/cabin-{before,after}-*.png` (local only), script `tests/cabin-views.mjs`.

## 2026-10-15 — Drivable alley (steering, collision)
- Replaced the 40 m ping-pong preview (the city slid backwards for half of every cycle) with a route pose `x, z, heading` in `state.js`: kinematic bicycle model (2.32 m wheelbase, speed-sensitive steering, yaw rate capped at 0.6 rad/s for seated VR), reverse to 12 km/h from a stop, slide-along/stop on contact with a haptic pulse. The city frame takes the inverse car transform; cockpit/XR rig stay at the origin; moon + casters ride the frame so the cached shadow map stays valid.
- `src/z31/driveMap.js`: one-time (~0.7 s) top-down passes in the collision-height style, no BVH dependency: clipped down + 4 oblique views for low obstacles and walls, an up view for low kiosk shells, roof heights (>18 m with area, so cables don't count) to find the street corridor, then a sealed flood fill. Result: the whole alley (~340 m, z +45 to -295) under the walkway and around the bend; stalls carved out.
- Ground plane now covers the full city footprint (alley ran past the old 400 m plane) and moves with the city; UVs scaled to keep tiling density.
- Instruments/HUD show speed magnitude and REVERSE.
- Tests: `tests/state.test.mjs` (+2 kinematics/collision), `tests/drive-map.mjs` (map image `evidence/drive-map.png`), `tests/drive-route.mjs` (look-ahead autopilot drives ~256 m to z ≈ -220 with no errors). Debug hooks: `?debug` exposes `THREE` and map layers; `__nightDrive.inputOverride`.
- Known: obstacle detection is geometric, so a few thin props may be missed or slightly over-blocked; no vehicle body physics (pitch/roll), no other traffic.

## 2026-10-15 — XR-entry shader stall + bundle split
- Cause: the first stereo frame links ~34 ArrayCamera shader variants (per-eye camera uniform arrays) synchronously; ANGLE/D3D11 blocked that one frame ~10.4 s on every entry, warm cache or not.
- `src/z31/asyncPipelines.js`: while presenting, new render pipelines link via `KHR_parallel_shader_compile`, polled each frame; r185 already skips objects whose pipeline isn't ready. `?asyncxr=0` restores the old behaviour.
- Emulated (IWER) result: worst in-page CPU frame 10.4 s -> ~1.2 s (JS node building); all variants ready ~6.3 s after Enter VR, objects appear progressively. Remaining emulated frame gaps come from IWER's own synchronous `getParameter` calls, not present in a native session. Evidence: `evidence/entry-hitch-{baseline,async-xr,async-xr-split}.json`, probe `tests/entry-hitch.mjs`.
- Vite: three.js in its own `three` chunk, JSON emitted as `JSON.parse`; cockpit chunk 1.71 MB -> 0.79 MB; no large-chunk warning.
- Fixed (pre-existing since the city adaptation): rain rendered in the right eye only. Upstream `RAIN_LAYER = 2` collides with three's XR eye layers (1 = left-only, 2 = right-only); moved to layer 4. Evidence: `emulated-stereo-final-rain-both-eyes.png` vs `-fidelity-optimized.png`.
- Timing note: desktop p95 in these runs varied 50-100 ms while the user's other GPU apps (LichtFeld Studio, RealityScan, Blender…) held the RTX 4060 at ~96%; medians and stereo p95 (18-20 ms) unchanged. Not a clean benchmark.
- Still not headset-verified.

## 2026-10-15 — Housekeeping
- Project now lives under OneDrive at the path above; docs updated.
- Verified at the new location: `npm run build` (large-chunk warning), 6 state tests and `tests/browser.mjs` pass with no console errors or failed requests.
- All Z31 work committed to local branch `z31` (`34fb13c`); sparse-checkout widened so tests/evidence/authoring are tracked.

## 2026-10-11
- Added this HISTORY.md (no code changes).

## 2026-10-07 — Driver-view fidelity pass + relocation
- Project moved to `C:\Users\fillt\source\repos\threejs-conference-z31` (see `evidence/relocation/RELOCATION.md`).
- Blender-authored major cockpit geometry (8 meshes, ~15.2k tris) in `authoring/`, exported to `src/z31/authored/driverGeometry.json`, merged by material at startup.
- Curved padded dash, deep cluster cowl, reshaped wheel/hub/switch pods, molded console; center round units corrected to accel/MPG + compass instruments with rectangular vents; HVAC and cassette detail.
- Aux dial needle moved to a transform-driven mesh (no per-frame canvas repaint).
- Perf (emulated stereo 1280x720): parked p95 22.6 -> ~18 ms; moving p95 ~18 ms, unchanged.
- Checkpoint: `checkpoints/working-before-driver-fidelity`. Details: `FIDELITY_HANDOFF.md`.

## 2026-10-06 — Materials lab + guide
- Authored 512² vinyl/leather/plastic maps, seat-seam AO, metallic trim; Materials Lab (`materials.html`) and portable `Z31 Materials Guide.html`.
- Dash/tape displays skip unchanged repaints. Checkpoint: `checkpoints/working-before-materials-pass`. Details: `evidence/MATERIALS_HANDOFF.md`.

## 2026-10-06 — Interior refinement
- Reference-based cluster hood, digital dash artwork, wheel, HVAC/cassette stack, tunnel, door inserts; preset/wheel audio mappings.
- Checkpoint: `checkpoints/working-before-interior-refinement`. Details: `evidence/INTERIOR_HANDOFF.md`.

## 2026-10-05/06 — Original-city adaptation
- Z31 cockpit placed into the upstream Threejs-Punk city GLB with rain, wet ground, cached shadows, bloom/Neon Noir grade, per-eye planar reflections in XR.
- Fixed black pavement (smoothstep bounds / zero-length normalize in `rainRipples.js`).
- Local NSANE (REDUX) cassette via loopback `/local-tape.mp3`.
- Checkpoint: `checkpoints/working-before-city-adaptation`. Details: `evidence/HANDOFF.md`, `Z31_README.md`.

## Open items
- Physical Quest 3 session (fit, readability, controller feel, frame rate, audio).
- Pillars/roof/doors improved but code-built and visually estimated; seats are now Blender-authored but still visually estimated. Factory lettering and control proportions still approximate.
- Driving: whole alley with kinematic steering, map collision and simple traffic; no body physics or pedestrians. Steering feel/yaw cap and hand-on-wheel steering need a headset check.
- Cold first desktop load still compiles shaders synchronously (~4.4 s first frame on a fresh Chrome profile; ~0.8 s warm).
- City/pavement/video asset redistribution rights unresolved (local-only).

## 2026-10-26 — Cinematic night-drive upgrade

- Launch **Play Midnight Coast.cmd** or open `http://127.0.0.1:5196/?scene=journey` through the existing loopback launcher. Gaussian dashboard authoring remains deferred.
- Rain now has its own half-resolution, scene-depth-aware pass. Stereo eye viewports are scaled for the reduced-resolution target and restored afterwards; the existing GPU height texture still handles roof and road collisions.
- Windshield wetness retains swept wiper history, residual trails and gradual rewetting; condensation has an explicit fog-mask channel and responds locally to defrost. Cabin finishes and moving window-light cookies deepen the seated view.
- Shared weather drives rain, wind, local mist and surface wetness. Road shading distinguishes drained tire tracks and pooled areas while retaining the budgeted planar reflections. Suspension feedback moves the vehicle body; tracked head position and the seated camera are preserved.
- Layered local synthesis adds engine load/coast detail, tire and puddle transients, wipers and switches, differentiated rain impacts, exterior events and tunnel acoustics. Cassette/radio routing is retained; `serve.mjs` still serves the personal cassette only from the local sidecar path.
- Midnight Coast gains sparse scripted scenic delivery vehicles, a warm-window night train, a moving ferry, navigation lights, a breakwater beacon and a Bay Rest silhouette. These are scenic encounters, not collision-enabled traffic. Harbor normals and roughness animate without another render target; actors and mist are excluded from the rain-height pass and use distance/Reduced-effects budgets.
- Verification commands: `npm test`, `npm run build`, `npm run test:cinematic`, and `npm run test:journey` (`tests/journey-browser.mjs`). Browser and emulated stereo evidence do not establish native headset performance; a fresh physical headset run remains outstanding.
