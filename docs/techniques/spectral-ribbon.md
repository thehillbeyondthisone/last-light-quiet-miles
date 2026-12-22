# Spatial music ribbon

**Settings → Spectral ribbon → Spectral silk** adds two translucent, frequency-woven
bands over the road. Tape and radio supply a real waveform; DMT vision draws the
bands into nested petals even when music is paused. Intensity and Psychedelic
folding save through the existing settings schema. Zero intensity or the switch
restores exact off. The shader shares the vision journey's clock and form channels.

## Signal and geometry

`src/z31/audio.js` exposes `waveform(out)` on the existing music analyser, after
tone controls and before engine, weather and ambient sound. It does not create
another audio graph. `src/z31/ribbonSignal.js` packs a rising-zero-crossing waveform
and the existing logarithmic frequency envelopes into a circular RGBA8 history.
Bounded gain reveals quiet detail without normalizing noise to full amplitude.
The default 256 × 6 texture occupies 6 KiB and uploads at most 30 times a second.
Older rows are real afterimages, rather than independently synthesized waves.
Transport/source changes clear the history; hidden/paused frames freeze it.

`src/z31/spectralRibbon.js` selects fixed route anchors at 5 Hz. Journey uses
uncovered road samples with their elevation, heading and pitch. Fixed cities use
the widest drivable span of sampled rows in the existing baked map, transformed
back into the route frame. The view and tracked camera do not place the ribbons.
Near and far fades soften driving through the field. Cover fades out the field.

`src/tsl/spectralRibbon.js` shapes and colors one instanced strip draw. Bass opens
its braid, mids influence folding, and treble brings out secondary filaments.
The DMT form channels add a five-lobed rosette with recessed afterimages. A soft
cross-strip halo and woven color remain part of the material; existing bloom can
receive its emission. There is no extra render target, feedback engine or post
pass. In r185, instancing runs before `positionNode`, so zero base positions
retain the anchor translation while the generated strip rotates explicitly.

## Budgets and lifecycle

Balanced uses at most two anchors × two bands × six history rows, with 192
segments: 9,216 triangles in one draw. Reduced uses one anchor, three rows and
96 segments: 1,152 triangles. Mobile/standalone Quest allocate the smaller pool;
Quest uploads at 12 Hz. Distance fades are 100 m / 65 m. All knobs live in
`src/platform/performanceProfile.js` and `questProfile.js`.

The root exists before atmosphere creation, carries `collisionHeightIgnore`,
and stays out of the rain height texture. It participates in the existing road
reflection. DMT preload compiles it for the real beauty and mirror attachments.
Disposal releases its instance buffers, geometries, material and history texture.

## Verification

- `npm test`: triggered history, exact silence/off, transport and pause, route
  registration, elevated/covered anchors, shared clock and reduced budgets.
- `npm run test:spectral`: WebGPU and WebGL2 pixels for waveform visibility,
  DMT folding, motion, head parallax, occlusion, silence and frozen time; also
  compiles and renders both eyes with an ArrayCamera.
- `node tests/spectral-ribbon-drive-browser.mjs`: actual upstream cockpit, live
  head-unit waveform, startup preparation, saved controls and reduced effects.
  Set `RIBBON_SCENE=journey` or `east-port` for the other road scenes.

Browser checks use `NIGHT_DRIVE_URL` (default `http://127.0.0.1:5209/`). Physical
headset frame timing still requires hardware.
