# Spatial light and unfolding architecture

The Z31 drive combines local illuminated air with layered facade forms. **G**
dissolves them into filled fractal surfaces emerging from pavement and sky.
The settings are under **Light and architecture**; the seated camera stays put.

## Light in the mist

`src/z31/lightMist.js` uses authored neon and roadside-lamp positions. Journey
exports its elevated road lamps alongside East Port's sources. Each source has a
local floor height, so pools follow the ramps and tunnel deck rather than a flat
world plane. The original alley can derive sources from emissive mesh bounds.

Two instanced draws represent soft light cones and shallow roadside pockets.
View-facing density, moving noise, near fade and distance fade soften the shells.
This is an analytic scattering approximation: it does not integrate a physical
volume or render volumetric shadows. Geometry depth-tests against the existing
city. Separate pools retain dark gaps, with no additional full-screen pass.

The default pool holds twelve sources, selected at 10 Hz within 150 m. Reduced
effects holds five within 80 m. Mobile also reduces the maximum allocation.
`lightMist` and `lightMistIntensity` restore exact off without changing shaders.

### Living DMT air

With G active, the same lamp-rooted mist develops coarse triangular jewel
contours and copper/teal pockets. `src/tsl/visionAir.js` samples route-space
coordinates, the existing journey's clock/form channels and `visionBreath`.
There is no independent DMT clock or music prerequisite. A uniform branch skips
the patterned fragment field at zero; ordinary mist returns exactly.

One additional instanced tube draw places sparse curved filaments beside lamps
at two heights. Pulses run along their length on the journey clock. Both tubes
and mist bend sideways around the car using its position/right vector transformed
into route space. The existing membrane clearance ellipsoid and trailing wake
also attenuate the air, retaining a clear cabin silhouette. This is an analytic
geometry/opacity response, not persistent fluid simulation; retracing the road
retraces the field. Depth testing, existing reflections and rain-height exclusion
apply to the whole mist root. Startup preloads its optional material variants.

`performanceProfile.dmtAir` gates the addition; `dmtAirFilamentCount` defaults
to 18, Reduced effects to 6, mobile to 6 and standalone Quest to 4. Selection
reuses the mist's 10 Hz update and distance budgets. G intensity, spatial mode
and the mist master switch gate the effect. No render targets or post passes
are added. `npm run test:air` checks actual WebGPU/WebGL2 pixels for pattern
motion, tube parallax, bending, wake travel, frozen time, exact DMT-off
restoration, occlusion and reduced populations; set `NIGHT_DRIVE_URL` for a
running local server (default port 5209). Physical-headset timing remains a
hardware check.

## Facade forms and phasing space

`src/z31/unfoldingCity.js` samples street-facing upper facades once, including
East Port's instanced placements. Closed, bevelled bronze/enamel ribs attach to
those surfaces and separate into nested layers. The objects have actual depth,
normal-based lighting and different projections in each eye.
Original building batches remain behind them; this pass adds peeling facade
layers rather than extracting or replacing the original floors.

The default budget is twelve nearby facade anchors with four layers per anchor,
in two shared instanced draws. Reduced effects halves the anchor pool and layers.
Visibility is selected at 5 Hz; transforms are animated each frame. The camera,
road and collision map stay unchanged. Both new roots are excluded from the rain
height texture and appear through the existing wet-road reflection captures.

The existing `echoCity.visionJourney` owns the DMT clock. The new forms read that
clock and its morphology/folding channels. Ordinary architectural movement works
without DMT; the architecture master switch and its zero intensity gate all added
geometry even while the DMT surface/sky experience continues.

Realism comes primarily from thickness, bevels, layered depth and satin shaded
surfaces. Low emission preserves dark undersides. Procedural relief is subtle and
fades between 20 and 55 m, avoiding dense sparkling detail on fast-moving forms.

## DMT spatial field

`visionArchitecture.js` uses overlapping filled sheets that grow from pavement,
descend from an overhead sky plane and join along the road shoulders. Repeated
rounded waves supply multiscale surface depth; sacred circles and nested folds
fill the translucent material. All four UV borders feather independently of
phase, removing finite panel silhouettes. Coverage includes the space beside and behind
the car. A soft clearance field dissolves approaching material around the cabin
and leaves a diffuse wake. The original collision surfaces remain unchanged.

The filled surfaces reuse the retained live MilkDrop texture. They share its
existing music gate, preset and brightness controls; procedural color continues
without music. No additional canvas, render target or post pass is introduced.
The shared journey clock freezes both shape motion and phasing when paused.

Four route anchors, three layers and three instanced draws form the default
budget. Each thin, double-sided membrane uses one draw instead of front/back
passes. Full tessellation is 36 × 24; coarse/Reduced uses 20 × 14. Mobile and
Quest cap anchors at three and omit small circular engraving. Reduced effects
also caps anchors at three and removes the side folds. Per-sheet opacity is
bounded by `visionFieldOpacity` (0.28), with weaker roof and flank contributions,
so overlapping geometry leaves the distant sky and painted face visible.
Broad phasing and distance fade interpolate from vertices; common fragment
expressions are evaluated once, squared circle distances avoid seven square
roots, and silent MilkDrop skips its texture sample. Everything
stays depth-tested and excluded from the rain height pass. See
[DMT vision](./dmt-vision.md#phasing-fractal-space-and-pavement).

Before the render loop starts, `architecture.prepare()` compiles the hidden,
zero-count pool for the canvas, existing mirrors and post's output/emissive MRT.
`post.prepareSceneMaterials()` matches the pinned Three.js PassNode's attachment
types, sample count and nested render context. In r185, `compileAsync` selects
depth 0 while a live post scene uses depth 1; selecting the same context avoids
rebuilding the instancing vertex programs at first activation.
Preparation uses no draw or new render target, restores
renderer/visibility state, and does not advance or enable the vision journey.
`diagnostics().warmup` and `warmupMs` report this work. Stereo variants still use
the existing asynchronous XR pipeline support; headset timing needs hardware.

## NSANE pace and speed streaks

The song director authors 74–95 km/h targets by passage, eased over four seconds.
Tempo cruise uses those targets rather than the ordinary 30–65 km/h BPM mapping.
The NSANE route pace is 1.2 times the normal limits, bounded by the 95 km/h vehicle
model, curvature preview, braking and the unchanged collision forecast. Driver
pedals, parking and manual control still cancel assistance.

The session starts with desktop speed blur enabled at 0.45 strength. Five
current-frame taps emphasize nearby peripheral scenery and reject depth breaks.
The vanishing point and cockpit remain sharp. This is an artistic radial speed
effect, not a velocity-buffer shutter simulation; it is disabled in XR.

## Verification

- `npm test`: controller, shared-clock, geometry, source registration and settings.
- `npm run test:vision:tunnel`: fresh-browser first/second activation, shader
  submissions, render-loop/CPU timing, steady GPU queries and actual painted-sky
  transmission through the field. It settles the parked night viewpoint before
  G so initial scenery uploads are not counted as an activation cost. GPU timer
  queries run separately from first-use frame timing. Override the default Vite
  port 5206 with `NIGHT_DRIVE_URL`. Desktop timings are not headset benchmarks.
- `npm run test:vision:phasing`: Vite shader fixture on WebGPU and WebGL2;
  checks transparency-only dissolve, head parallax, feedback sampling, exact
  clock restoration and reduced quality. Default port 5202; override with
  `NIGHT_DRIVE_URL`. `npm run test:vision:architecture` checks the actual cockpit,
  pavement restoration, rain-height exclusion and emulated stereo.
- `npm run test:spatial`: dev-server GPU fixture on WebGPU and WebGL2, including
  occlusion and emission-free lighting. Start Vite on port 5200, then in PowerShell
  set `$env:NIGHT_DRIVE_URL='http://127.0.0.1:5200/'` before running this check.
- `npm run test:spatial:drive`: built local server, seated visibility,
  rain-height exclusion, DMT controls, dashboard protection and emulated stereo.
- `npm run test:nsane`: real cassette playback, actual movement and overrides.

Browser stereo emulation does not establish physical-headset frame time or comfort.
