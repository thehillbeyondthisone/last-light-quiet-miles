# Z31 windshield water

`src/z31/windshield.js` connects the wiper/wetness history, the bounded moving bead pool, persistent run trails, and blade-carried water reservoirs.

## Current-scene refraction

`src/tsl/windshieldRefraction.js` samples the completed beauty colour/depth targets and the falling-rain target. Sphere normals act as bead lenses; trail-height gradients act as thin rivulets. Both are transformed into the current eye's view space.

Bead optics adapt Flannan's `src/post/LensDroplets.js`: a curved, inverted lens offset, soft interior, dark rim and scene-coloured highlight. Local sphere normals define the lens profile while view-space normals orient the displacement. Three depth-checked colour taps soften each bead inside the existing reduced-resolution water pass; there is no extra blur target. Trails keep their thin-film shading. The bead pool, geometry, motion, coalescence and blade transport are unchanged; Flannan's screen-overlay placement and underwater drying lifecycle are not used.

`createPostProcessing(..., {windshield})` binds those sources and puts refractive beads/trails on layer 5. Beauty, AO, and falling rain exclude that layer. A transparent water pass renders only those two water draws, at 0.75 resolution on desktop and 0.5 on mobile, then composites its premultiplied colour over beauty/weather before grading. It never samples its own render attachment.

UV offsets stay inside the active eye's normalized `cameraViewport`, with a source half-texel inset. Scene depth at the undistorted UV hides water behind wipers, pillars, mirrors and dashboard. A second depth check rejects displaced samples that would pull foreground trim into a lens. This is screen-space refraction: rays that need unseen geometry fall back to the undistorted scene.

The post-disabled path retains reflective beads and thin visible trails. Low effects hides beads and trails. Condensation and the existing swept residual film remain separate from the refractive water layer.

## Persistent run trails

`createWindshieldDrops.update(state, dt, history, onRun)` reports actual wet bead movement before respawn or coalescence can relocate a bead. Contact-angle thresholds pin small beads until growth or coalescence releases them. `createWindshieldTrailField` stamps the paths into a bounded glass-local height field. RG encode signed gradients around byte 128; B encodes residual smear roughness; A encodes soft coverage. Thin smear regions use three local background taps to soften highlights without a blur pass.

The run field decays with an approximately 2.9-second half-life; thin smears fade faster. Signed blade crossings clear old trails before the blade redistributes water. Stopping the blade does not keep deleting its new smear. Invalid or long discontinuities cannot draw lines across the pane. Turning rain off does not erase existing water.

The field is 384×160 at 30 Hz on desktop and 256×108 at 20 Hz on mobile, following the bead-upload budget. Empty history skips updates. No per-bead scene raycasts, full-screen blur or extra scene capture is needed.

## Blade water transport

`windshieldModel.consumeWiperSweeps()` emits signed, ordered angular crossings. Each event carries film pickup in 16 radial bins. The wetness model converts cleared cell area to cubic metres using a 12µm effective film thickness. The bead pool adds the volume of beads intersected by the same stroke.

`createWiperWater` retains those pickups in two bounded blade reservoirs, advects water outward along the rubber, depicts the leading ridge, and deposits thin, irregular trailing ribbons. Reversals shed beads at the turnaround. Tip runoff outside the pane drains; rejected bead emissions retain their water. A reserved part of the existing bead pool renders edge beads in the same instanced draw, so wipers add no render pass or draw call.

Reservoir diagnostics expose collected, retained, beaded, smeared, drained, and mass-error volumes. The film history remains an optical approximation, not a full fluid solver. Segment/bead emissions are capped per frame (`wiperWaterSegments`, `wiperWaterBeads`), with smaller mobile budgets. Fresh dry glass cannot generate water from wiper motion.

## Controls and verification

Budgets and default refraction strength are in `performanceProfile.js`: `windshieldResolutionScale`, `windshieldTrailWidth/Height`, `windshieldBeadUpdateHz`, and `windshieldRefractionStrength`. Development access is `window.__nightDrive.cockpit.windshield`; its `refractionStrength` uniform can be set to zero for an optical A/B comparison.

- `npm test`: deposition, persistence, evaporation, local wiping, recycling, and bead behavior.
- `npm run build`.
- `node tests/windshield-refraction-browser.mjs`: native WebGPU and WebGL2 checker distortion, current-frame response, foreground occlusion, and finite render targets. Requires Vite at `http://127.0.0.1:5199`, or `WINDSHIELD_TEST_URL`.
- `node tests/windshield-drive-browser.mjs`: normal-size droplets/trails in the live drive, wiping, and Low effects.
- `node tests/wiper-water-browser.mjs`: natural wet/dry blade transport, reversal beads and smears on WebGPU and WebGL2; uses the same Vite fixture server.
- `node tests/cinematic-browser.mjs`: live weather/glass passes, wipers, depth occlusion, and both emulated XR eyes.
