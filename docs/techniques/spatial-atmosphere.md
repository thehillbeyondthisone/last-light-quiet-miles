# Spatial light and unfolding architecture

The Z31 drive combines local illuminated air with opaque, facade-mounted forms.
The settings are under **Light and architecture**. **G** adds the existing DMT
journey to the solid forms; it does not move the seated camera.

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

## Solid architectural forms

`src/z31/unfoldingCity.js` samples street-facing upper facades once, including
East Port's instanced placements. Closed, bevelled bronze/enamel ribs attach to
those surfaces and separate into nested layers. The objects have actual depth,
opaque occlusion, normal-based lighting and different projections in each eye.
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

## Further DMT development

The most useful next step is a shared three-dimensional shape hierarchy:

1. **Large form:** coherent chambers, folded arches and interlocking solids at
   real positions, with a few slowly evolving shape controls.
2. **Nested structure:** two or three bounded levels of smaller related shapes,
   instanced from the same geometry. Scale and subdivision remain consistent
   across transitions; distance removes small levels first.
3. **Surface finish:** the existing DMT field supplies engraving, roughness and
   small normal variation, aligned to the parent object's coordinates. Clear
   silhouettes and material shading remain visible with emission disabled.

This keeps near forms genuinely stereoscopic and lets the sky retain cheaper
distant pattern work. A local distance-field/raymarch experiment could later
serve one showcase object; a fractal march across the entire windshield would
need its own reduced-resolution budget, correct scene-depth integration and
separate stereo validation.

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
- `npm run test:spatial`: dev-server GPU fixture on WebGPU and WebGL2, including
  occlusion and emission-free lighting. Start Vite on port 5200, then in PowerShell
  set `$env:NIGHT_DRIVE_URL='http://127.0.0.1:5200/'` before running this check.
- `npm run test:spatial:drive`: built local server, seated visibility,
  rain-height exclusion, DMT controls, dashboard protection and emulated stereo.
- `npm run test:nsane`: real cassette playback, actual movement and overrides.

Browser stereo emulation does not establish physical-headset frame time or comfort.
