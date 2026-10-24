Latest driver-view geometry and real-reference corrections: [FIDELITY_HANDOFF.md](FIDELITY_HANDOFF.md).

Relocated on 7 October 2026 to C:\Users\fillt\source\repos\threejs-conference-z31. See evidence/relocation/RELOCATION.md for verified old/new paths and preserved files. Historical JSON evidence retains original capture locations.

# Z31 in the original Threejs-Punk city

Local project: `C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31` (previously `C:\Users\fillt\source\repos\threejs-conference-z31`). Work is committed on the local `z31` branch.

Open **http://127.0.0.1:5196/** on Toast in Chrome, or double-click **Play Z31 Upstream.cmd**. With Steam Link connected and SteamVR ready, sit facing forward and click **Enter VR**. A/X recenters; B/Y parks; trigger rays operate the cockpit; thumbsticks control throttle and steering. Entry starts parked. One unit is one meter. The earlier procedural prototype remains at **http://127.0.0.1:5195/**.

Press **I** for ignition, **P** for cassette play/pause, **L** for lights, **V** for wipers, **C** for cruise and **Space** to park; **W/S** or the arrows drive, **A/D** steer, or left-drag the wheel rim. In VR, squeeze grip on the rim to steer with your hands. Every switch, knob, vent, door, visor, T-top and display in the cabin works; see the 16 October entry in HISTORY.md. Use **Reduced effects** if needed. `?post=0` bypasses the cinematic pipeline; `?scene=procedural` selects the earlier procedural street. `?pipeline=1` is the minimal stereo diagnostic. `?xrtest=1` installs the explicitly gated IWER emulator and framebuffer adapter and must not be used for a native headset session.

## Actual upstream scene and effects

Cruise now follows a clearance-constrained, smoothed route using continuous
distance targets, speed-dependent preview and bounded steering corrections.
This follows the same general approach as the inspected public
[Teleoperator](https://teleoperator.mindblown.ai/?mb=game) controller; no game code
was copied. On the captured original alley, total normalized steering correction
falls from 14.91 to 6.19 (58%), peak correction speed from 3.05 to 1.30 per second,
and meaningful direction reversals from 19 to 11. These are deterministic route
measurements, including full-route clearance at 20, 60 and 90 Hz; they do not
establish physical-headset comfort. Straight-road convergence, manual takeover,
obstruction braking and repeated endless turns have regression coverage.

The **Equalizer skyline** section in Debug controls new spectrum slabs, stepped
terraces and twin spires. Their dense window columns follow sixteen actual
logarithmic FFT bands (45 Hz–12 kHz), with fast attack, slower release and held
peak markers. Bass lifts, traveling beat light, changes in musical energy and
color drift give the city distinct movement across quiet and loud sections.
The existing neon, cabin light, bloom and wet-road reflections join the response.
Lower frontages mount just ahead of sampled original masonry, above the car's
clearance, so the frequency columns remain visible through the windshield.
Pausing, muting, switching the ignition off or disabling Beat visuals fades the
musical contribution out. Source changes and seeks reset stale peaks and accents.

The building geometry is merged into three draws, with one 16×1 spectrum texture,
no additional render targets or passes, a local distance fade and spectrum
uploads limited to 30 Hz (15 Hz with a 55 m fade in Low effects). The solid
architecture joins the existing rain height pass. The head unit's existing
analyser exposes its frequency bytes to the city; stereo controls and audio
routing are unchanged by this work. Run `npm run test:reactive-city` for actual
local-tape playback, seated GPU pixels, wet-reflection pixels and mute/pause/Low
checks. Screenshots and results are in `evidence/reactive-city-*`.

**Start night drive / Cruise** follows the drivable alley, slowing for bends and
roadside props. Manual throttle, steering or a wheel grab takes over immediately;
switch Cruise off and on to resume route guidance. The existing collision check
still applies during manual driving, and the finite route stops at the alley's
end. The guide keeps the selected cruise/tempo target and limits the effective
speed locally. Its collision forecasts run at 10 Hz without moving the seated
camera. The driving map now uses the same 2.2 m clearance for overhead back faces
as other obstacles, so raised signs no longer become invisible roadblocks.
Closed kiosk walls and low ceilings remain solid. `npm run test:cruise` checks
manual throttle past the former stop and the normal button flow past 160 m
with no test-only driving input.

Traffic is off by default while its blocking behavior is being evaluated. Press backtick (`) or click **Debug** to open the debug menu, then toggle **Traffic** for this session. Switching it off removes the cars and their collisions immediately. The setting resets on reload; `?traffic=1` explicitly starts with traffic enabled, and `?traffic=0` starts with it off. Configure this on desktop before entering VR.

This is a source checkout of `https://github.com/ektogamat/threejs-conference`, pinned at detached HEAD `8cc20593b2270e2ce832e7b7b44356705daddec4`. No fork, push or publication was performed. The original README, LICENSE, AGENTS and technique docs remain. The original main entry is available with `git show HEAD:src/main.js`.

The original `cyberpunk_compressed.glb` is loaded through the upstream Draco/KTX2 loader. Its 78 meshes and about 588,000 triangles retain their original geometry, material maps, signs, buildings, wires and props. A rigid translation/rotation places the original starting alley around the meter-scale cockpit; the city is not recreated. Original billboard meshes, the video material factory and six-clip video pool are retained. Face-distance updates account for the moving city group and tracked camera.

The upstream environment loader, scene lighting factory, cached directional shadows, GPU rain, collision-height pass, wet pavement maps, rain-ripple graph, bloom and Neon Noir grade are active. The 2048-square city shadow map is cached; casters and lights move together and their shadow matrix follows that rigid transform. Main rendering uses the upstream WebGPURenderer with its verified WebGL2 backend; GPU rain compute uses that backend's transform feedback path. Native WebGPU XR has not been verified.

The black pavement was fixed by replacing reversed-bound smoothstep operations with `1 - smoothstep` using ordered bounds and by guarding zero-length normalization in `rainRipples.js`. Ground normals use the sampled RGB vector explicitly. These are TSL changes; no custom GLSL was added.

Planar reflection is adapted to separate left/right render targets and world-projected UVs selected by the renderer's camera index. In XR, one eye capture refreshes every fourth frame, alternating eyes: each eye refreshes every eighth frame, at 35% of its viewport resolution. Desktop uses half resolution every third frame. This avoids applying one screen-UV image to both eyes. GPU readback verifies finite, nonempty, distinct eye images and projection matrices. Reflected motion can lag because captures are staggered. Reduced effects disables reflection passes, rain and bloom. It retains the original city and grade.

The original bloom/grade pipeline also renders in emulated stereo. A small r185 adapter binds an existing XR framebuffer before configuring draw buffers, resolving the observed entry warning. XR camera updates resolve through the seated application camera so the rig parent is retained. Chromatic aberration, depth of field, film grain, GTAO and lens flare stay off. Cloud sky, smoke, planes, original Quadra car, BVH walk mode and upstream ambient audio are deferred.

## Echo City prototype · 23 October 2026

Click **Send echo · E** below Vibe mode, or press **E** while parked. In Balanced
effects, a cyan/violet phrase appears in the wet road reflection before the
matching facade light reaches the real buildings **1.2 seconds later**. The
cue is projected 14 m beyond the bonnet so both layers are visible from the
seat. It remembers that cue's route position, heading and steering bend as the
city moves past. This first slice records cues, rather than a full driving-trail
replay. **Echo City** turns it off; it defaults off on reload. `?echo=1` starts
with a manual cue. Echo does not start the engine or music.

With Echo City enabled, the playing local tape also sends phrases at eight-beat
intervals using the existing estimated BPM, media clock and musical energy.
This is an interval grid, not authored bar/downbeat detection. Pausing or muting
the tape stops new musical cues; existing phrases finish. Source changes and
seeks clear old phrases. A silent/manual demonstration remains available.
The passenger accessory now has **ECHO / SEND** controller-ray switches beside
BEATS / TEMPO / NEON.

Six shared facade materials use a TSL emissive contribution, bounded to three
phrases and faded by 38 m (`performanceProfile.echoCityRadius`). The existing
planar render temporarily reads their undelayed light state, then restores the
1.2-second-delayed facade state in `finally`. Ground geometry, wetness, rain
collision, lighting/exposure and head tracking keep their existing behavior.
The facade contribution adds no render targets, passes or geometry draws; the
accessory has two additional LED quads. Projective reflection UVs now convert
clip-space Y into TSL's texture convention for both eyes, correcting an upside-down
sample that previously read sky on the pavement. Low
effects uses a softer facade contribution with the existing reflections off;
choose Balanced to see the reflection lead.

The VR path reuses the existing separate, world-projected eye reflections and
their staggered refresh budget. Only decorative light has a different time;
tracked viewpoint, car pose and stereo projection remain current. Physical
headset comfort and performance still require a headset check. A short parked
comparison is the first review, followed by gentle driving.

Code: `src/z31/echoCity.js`, `echoTimeline.js`, and the reflection hook in
`createAtmosphere.js`. Validation: `npm test`, `npm run build`, and
`npm run test:echo`. The browser check reads actual GPU mirror/facade pixels to
establish the early-reflection interval, exercises the local tape and Low
effects, and checks IWER stereo/controller controls. Captures and results are
under `evidence/echo-*`. Emulation cannot establish headset comfort or frame rate.

## Music and checkpoint

The cassette defaults to **NSANE (REDUX)**. The root `local-audio/nsane-redux.mp3` copy exactly matches the user's `C:\Users\thisi\Music\SLOPGOTT\nsane-redux [usesuno.com].mp3`, SHA256 `16D7B90207DC4B0D7FC5C96645744F1A70705B974293F0481D6DBB0D04306BB2` (checked 20 October 2026). The local loopback server streams it at `/local-tape.mp3`, with range support. It is ignored by Git, outside `dist` and never uploaded. **Load local tape** replaces it for that browser session.

**Vibe mode** has independent **Beat visuals** and **Tempo cruise** checkboxes below the tape controls, plus a **Cabin neon** toggle. The BEATS / TEMPO / NEON accessory on the passenger dashboard provides the same actions through mouse or VR controller rays. Music options default off; passing cabin neon defaults on. First use analyzes the current song locally in a worker and shows its estimated BPM/confidence. Pause, seek and repeat follow the tape's actual playback clock. Loading another tape invalidates the old analysis; radio and the synth cassette do not pretend to have an analyzed beat.

Play the tape with the ignition on, enable **Tempo cruise**, and engage the ordinary **Cruise** / **Start night drive** control. The toggle alone never starts the car or selects a gear. In D, it eases the cruise target across musical phrases between 30 and 65 km/h. Throttle, brake, a collision, manual cancellation or a source change cancels tempo control until you explicitly re-enable it. Pausing/muting the tape suspends music control and restores the previous ordinary cruise target. Beat visuals remain independent of speed control.

Passing cabin light follows nearby emissive sign geometry, vehicle position and heading. Two short-range unshadowed lights blend the signs' colors over the doors and dashboard; no new render passes or camera movement. Low effects reduces the sampling rate and strength. Beat visuals add a gentle accent to these washes and the existing bloom pass. The camera and physics timestep stay steady in VR.

The user confirmed music and smoothness through Steam Link on the earlier procedural 5196 version. This original-city revision has not been tested in the physical headset. Browser media-clock and controller tests do not establish headset audibility or native frame rate. Existing Windows/Chrome/SteamVR audio routing is preserved.

`checkpoints/working-before-city-adaptation` preserves the earlier source, tests and built output. To restore it, copy its source/build/config contents back into the active project while keeping the root `local-audio` directory; the checkpoint deliberately does not duplicate the user's MP3 or dependency directory. The independent 5195 project is also preserved.

## Verification and limits

Run `npm run build`, `npm test`, `npm run test:vibe`, `npm run test:browser`, `npm run test:audio`, `node tests/music.mjs`, `node tests/atmosphere.mjs`, and `node tests/visual-final.mjs`. Use the loopback Node launcher for asset/audio routes; a bare Vite dev server does not provide those sidecar routes. Tests use installed Chrome, its normal sandbox and the RTX 4060. Evidence is in `evidence/`, including before/after and explicitly emulated stereo PNGs.

The build and 74 unit tests pass, covering driving state, continuous cruise guidance, song analysis, tempo control, cabin-light locality, spectrum dynamics and architectural clearance. The Vibe regression covers the actual MP3, independent controls, pedal override, media-clock synchronization, sign lighting and emulated VR switches. Final visual checks read both reflection targets from the GPU and record warnings/errors plus warmed timing. Timing at desktop 1920x1080 and IWER stereo 1280x720 is not a 72/90 Hz native Quest performance claim. First shader compilation can pause entry.

The original scene is a finite alley. Since 15 October 2026 the whole alley (about 340 m, under the walkway and around the bend) is drivable with kinematic steering, reverse, and collision against a drivable-area map built once at startup (`src/z31/driveMap.js`); see HISTORY.md. Experimental traffic is available in the debug menu but defaults off; vehicle body physics remains unimplemented. The cockpit is an original, approximate Z31-inspired model with a live rearview mirror; detailed body, footwell and trim refinement remains. The 1984 anniversary trim is provisional. No Z32 model is used.

## Asset provenance

Upstream code retains the MIT notice for Anderson Mancini and Sunag. The repository explicitly excludes public models, textures, audio and videos from that code license. Selected assets are kept in ignored `local-reference-assets`, outside `dist`, served only by the loopback server for this requested local evaluation. That is not a verified redistribution grant for the city, pavement maps or video clips. Their GLB metadata contains no author/license grant, and their individual permissions remain unresolved; they must not be repackaged or published on the basis of the MIT code license.

The HDRI is verified byte-for-byte against Poly Haven's official **Sunflowers (Pure Sky)** 1K download. Both hashes are `39A18BE788FDA30E1B1929D4EBD78B5DA14433A6E2271EFF1928A35E481C5111`. The official asset and license pages identify CC0: `https://polyhaven.com/a/sunflowers_puresky` and `https://polyhaven.com/license`. The comparison is recorded in `evidence/license-verification/hdri-provenance.json`; selected file URLs, sizes and hashes are in `evidence/upstream-asset-inventory.json`.

The user MP3 is personal local input, not MIT or redistributable content. No Suno download, purchase, software install, security/runtime setting change, push or publishing occurred. The car surface-rain graph is not used; preserve its additional rocksdanister/rain credit if integrating it later.

## Interior refinement, 6 October 2026

Three comparison passes use the existing Z31 full-cabin and digital-dash photographs as the visual source, plus the same-car RM Sotheby's Anniversary cabin and cluster close-ups. They were inspected as actual images, not just text descriptions. The coherent target is the photographed 1984 Turbo 50th Anniversary automatic interior; that trim remains a reference choice rather than a user-confirmed factory specification.

The rectangular cluster is replaced with a tapered recessed hood and rounded lip. Original digital artwork now follows the reference's single speed digit at rest, separate numeric tach readout, curved segmented tach display, outlined arrows, calibrated fuel/temperature/oil/voltage bars, warning positions and lower odometer/trip strip. The wheel has two tapered wings, a broad horn pad, small pale audio/cruise caps and a readable gold Z insert. The narrower sloping HVAC/cassette stack has recessed twin round vents, period knobs, a closed cassette slot and six preset caps. The automatic tunnel, gear legend, ancillary panel, glove-box seam, pleated door inserts, dark trim, floor/firewall and leather details are refined. Static geometry/printed legends are batched; no new render passes are added. City, audio and XR code remain active.

Small factory center-stack lettering cannot be read confidently in these photos. Unverified fine legends are left blank, rather than assigned invented factory wording. Functional prototype labels and media status remain. Preset 1 maps to cassette play/pause, 2 to volume down and 3 to volume up; the remaining preset caps are visual only. The wheel audio controls and controller hover labels also operate playback. SELECT on the ancillary panel recenters. These are prototype control mappings, not a recreation of every original electronic function.

The factory typeface, exact three-dimensional dimensions, seat contours/embroidery, fine switch engravings, unseen console surfaces and complete body/roof trim still need better reference coverage or measurements. Needleless side-gauge values and G readout remain illustrative. The rearview image remains decorative. This is a closer reference-based reconstruction, not an exact factory scan.

Checkpoint: checkpoints/working-before-interior-refinement. Restore its source/build/config/evidence into the active project while retaining root node_modules, local-audio and local-reference-assets; sidecars are intentionally not duplicated. The older checkpoint and independent 5195 project remain preserved.

Additional checks: node tests/interior-controls.mjs exercises all 21 physical mouse targets, 14 unique controller actions and stereo meter scale (36 checks). node tests/interior-captures.mjs records the normal night view plus identical before/after reference, gauge and console views with capture-only neutral light. That inspection light is not the app default. The comparison camera is an estimated photo angle, not calibrated from camera metadata. VISUAL_FINAL_SUFFIX=-interior keeps the final stereo proof separate from the previous city milestone. All physical-headset acceptance remains outstanding for this refinement.

## Materials and interactive guide, 6 October 2026

Open **Explore Z31 Materials.cmd** for the live Materials Lab, or double-click **Z31 Materials Guide.html** for its portable, self-contained copy. The game control bar also links to Materials guide. The portable HTML contains its renderer, cockpit model, procedural textures, styles and MIT notices; it needs no server, external assets or install. Use Chrome/Edge with working hardware WebGL2.

The lab reuses the actual cockpit/model/material code, with five close-ups (dash vinyl, wheel leather, seat seams, controls and gauge glass), a movable/sweeping light, individual surface-effect toggles, a plain comparison and restore/reset buttons. Its brighter inspection lighting is separate from the game night scene. It explains normal/bump versus displacement and explicitly states that the cockpit has no displacement. AO is a small authored seat-seam map, not full-scene screen-space AO; glass is a faint reflecting transparent cover without refraction.

Locally authored 512-square maps separate fine-grain dash vinyl, soft leather and molded plastic. Pigment maps contain small color variation, normal maps affect lighting, and roughness maps vary the sheen. Grain uses nominal metric UV scale; factory dimensions were not measured. Sewn seat creases combine a normal map with subtle seam contact AO. Bright trim and the gold Z use metallic materials; pale printed switch caps are nonmetallic plastic. No external texture assets or reference-photo pixels were added. See evidence/material-provenance.json for nominal scales, map budget and remaining approximations.

The display refresh now skips unchanged visible values. The full-resolution 1536x640 dash uses a CPU-backed canvas to avoid repeated accelerated-canvas uploads; tape and ancillary displays also refresh on changed content. Speed, RPM, trip, warning lamps and hazards still update. Frame readouts now keep 240 recent frames, include long stalls and reset across XR/profile transitions.

Preserved checkpoint: checkpoints/working-before-materials-pass, including source, build, tests, notices and previous visual evidence. Material/guide evidence: evidence/material-guide-tests.json, display-materials-tests.json, material-provenance.json, material-guide-*.png and materials-final-*.png. Performance investigation and final conditions are documented in evidence/MATERIALS_HANDOFF.md. No native Quest test has been performed on this pass.
