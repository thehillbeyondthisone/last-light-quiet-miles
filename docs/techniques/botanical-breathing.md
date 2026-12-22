# Botanical breathing room

Open `/breathing-room.html` with `npm run dev`, or from the production build.
The standalone study remains available. Its living-tissue field also powers the
optional mushroom-triggered cabin treatment described below.

## Glovebox cabin breathing

Both user-supplied mushroom models live in the original and master cars' glovebox.
Open with B, take either mushroom, and use it with U (or the held-item button).
VR grip picks it up and the holding trigger starts the same treatment.
There is a one-second delay, then a 16-second smooth onset. Returning the
prop with Q or closing the glovebox keeps the session running. Use that same
mushroom again, or choose **Let cabin settle**, for a 20-second fade to plain.
Changing mushrooms continues from the current intensity. Sessions do not stack
or persist after reload.

In **Esc → Settings**, **Mushroom warp** controls motion, surface relief and
instrument distortion. **Mushroom colour** controls tint and glow. Both range
from 0% to 200% in 5% steps. Old saves start with both set to the previous
intensity. Turning both down to zero hides the visuals without resetting the bloom.

**Organic timing** (0–100%, default 60%) varies the speed and strength of
the waves, with brief rests. Zero gives the original steady clock. The clock
integrates the changing speed so adjusting the slider preserves the current
phase. The 17-second onset and 20-second settling envelope remain independent.

**Spatial audio drift** (0–100%, default 35%) gently changes stereo width,
pan and resonance on the music and exterior ambience. It follows the same
clock and bloom even with warp and colour at zero. The engine, dashboard
chimes, DMT ambience and music analysis bypass it. Zero returns to the
unaltered stereo mix. All five presets set all four controls together.

`src/z31/cabinBreathing.js` reuses `livingTissue` and `botanicalPressure` on
selected upholstery, padded dashboard and cabin trim materials. Coordinates
follow the car so the road cannot slide the tissue across a seat. Original baked
textures remain beneath the mineral pigment, shaded folds and a rolling
swell (16 mm at Classic, 32 mm at Max). Wheel leather carries flowing pigment
without displacement. Gauge faces and needles use the same car-space wave.
Glass, loose props and interaction targets stay fixed.

`src/z31/cabinDisplays.js` bends the UVs of the live displays with the same
clock, tapering to zero at the edges. Only the cabin copy of MilkDrop bends.
The source canvases, dimmer and control hit areas remain intact. No extra
render targets or post passes are introduced. The surface field is skipped
while quiet and fades over 2.5–5 metres. Coarse/Quest and low quality omit
geometric relief. Reduced motion removes displacement, slows the clock and
reduces the display distortion to one fifth.

`mushroomAssets.js` normalizes each embedded GLB to handheld size and preserves
its artwork. Credits and source links are in `public/props/CREDITS.txt`.
Run `node --test tests/mushroom-journey.test.mjs tests/cabin-storage.test.mjs`
and `node tests/mushroom-cabin-browser.mjs` for onset, old-save migration,
desktop/XR interactions, GPU animation, quiet restoration and camera checks.
Run `node tests/mushroom-drift-browser.mjs` to measure stereo motion and the
return to the dry signal in a browser's offline audio context.

Reference: [HofmannsDreamLab's botanical room](https://www.reddit.com/r/Fractalish/comments/1xemb9u/botanical_patterns_spreading_across_a_room_as_its/).
The creator describes a private VGG-based neural process trained on botanical
imagery. This implementation is an original procedural interpretation of its
visible behavior. It does not reproduce that model or include reference pixels.

## Comparing the visual passes

Open `/breathing-comparison.html` to compare the last three saved revisions.
Each uses the same camera, settings and elapsed time (3.2s and 6s still frames),
plus an eight-second WebM recorded from the real renderer after startup. The
clips play and scrub together. Include before adds the preceding version.

1. Raised material: stronger body relief and a satin finish; literal foliage
   remains, including the fine-highlight stippling that motivated the next pass.
2. Morphing tissue: continuously changing chambers and folds replace the main
   fern printing. Large forms and their relief are visible in this intermediate.
3. Coupled living relief: smaller nested structures, brighter mineral pigment,
   geometry driven by the same field, and actual gathered/sagging upholstery.
   This preserved intermediate exposed tearing at thin edges.
4. Refined coupled relief: reduced geometric slope/amplitude and finer shared
   tessellation keep picture layers and fabric edges intact.
5. Rolling swell restored: a separate broad outward wave travels across the
   upholstery, while retaining the refined tissue detail and wall motion.
6. Rolling walls: broad traveling swells also bow the walls into the room;
   attached trim and picture layers follow the same shared deformation.
   This is the live version. The comparison defaults to the latest three passes.

`tools/capture-botanical-passes.mjs` captures immutable revisions into
`public/breathing-passes/`. The manifest includes camera/settings, source hashes
and capture metadata, and the tool rejects a capture if source changes mid-run.
Local source checkpoints are in `.runtime/breathing-pass-checkpoints/`.

## Material forms and growth

`src/breathing-room/botanicalAtlas.js` draws a deterministic original atlas:
45 large fern fronds, 90 secondary fronds, tapered paired leaves, curling tips,
fine veins, and 23 smaller rosette colonies. RGBA packs rounded tissue, engraving,
stem-to-tip development order, and coverage. It is generated once at startup at
2048px desktop / 1024px coarse, with mipmaps and anisotropic filtering.

`src/tsl/botanicalBreathing.js` retains the atlas as a small inset layer.
Independent local growth fronts advance along each leaf's
development gradient. The reveal band is narrower than a blade's age gradient;
its tip therefore advances spatially, while its width opens outward from the
midrib. Veins appear later, and the fresh growth edge has slightly raised,
warmer tissue that settles with maturity. Adjacent leaflets have a small
independent curl in addition to broad tissue stretching.

The dominant material now comes from `livingTissue`: a continuous 3D noise field
whose folds divide and merge as time changes. Its signed height, fold coordinate,
openness and cavity channels supply shaded material bodies, rounded relief,
engraved smaller insets, and local vertex motion. A second smaller field adds
nested forms on the fine profile. This is procedural topology evolution, not a
neural model or a history-buffer simulation. Fine growth fades at 6–12 metres
and is removed on the coarse profile. No new post-processing passes.

## Material and deformation

`src/breathing-room/surfaceTextures.js` creates two small packed textures for
plaster pores and irregular woven linen (512px desktop / 256px coarse). One
sample supplies micro normals and grain for color, roughness, and the growth
threshold. Botanical pigment therefore retains the authored material texture.
Analytic cushion piping stretches with the upholstery without extra mesh draws.
Actual cushion sag, fuller bolsters, gathered corner folds and pillow tucks are
authored into the geometry, with welded smooth normals. Desktop linen has a
restrained sheen; coarse uses the standard material. The palette spans turquoise,
violet, pink and ochre, with shaded recesses and softer satin crests.

The exact unscaled world projection used for visible material structure also
drives wall and cushion displacement. Signed tissue ridges cause the nearby
bulge; openness controls volume. A quieter room bend carries trim and picture,
while supported undersides and restrained seams limit overlap. Shared tissue
displacement is capped at 2.5cm and local cushion tissue at 3.5cm. Regular center vertices resolve
curvature; vertex differentials carry smooth normals along with the deformation.
Coarse geometry is less dense. This is visual displacement, not collision geometry.

A separate slow rolling layer pushes cushion bodies outward, with a wavelength
spanning several cushions and a roughly ten-second cycle. Its raised-cosine
envelope has no inward trough. At the default breathing and rolling settings,
the broad wave peaks around 12cm before the underside/perimeter envelope; a
16cm cap bounds it at higher settings.

A second rolling field bows the upper walls inward, carrying their trim and the
picture layers with it. It uses undeformed world coordinates, a roughly
13-second cycle, a default peak of 9cm and a 12cm cap. The wall influence has a
flat plateau through the wall/picture depth, then fades into the room; its shared
direction blends around corners and into the ceiling. Wall influence ramps up
above the couch so the existing upholstery roll remains the dominant sofa motion.
Both rolling fields add no render passes or texture samples. Rolling swell
controls them independently of fine tissue; zero restores the previous refined
deformation, and Breathing zero still removes all geometric motion.

## Preview and verification

`src/breathing-room/createRoom.js` creates the room, sofa, draped textile, lamp,
and framed seascape. `main.js` provides breathing, rolling swell, growth and pace controls,
pause, orbit, fullscreen, and a plain-room comparison. Reduced-motion preferences
pause animation initially. Mobile retains the existing DPR cap, coarse detail,
smaller textures and a 512px shadow map (desktop 1024px).

Run `node tests/botanical-breathing-browser.mjs` for WebGPU/WebGL2 GPU readback,
independent pattern/geometry animation, exact plain-room restoration, camera
stability, foliage persistence, local cushion displacement variation, wall rolling
and attachment continuity, controls,
and mobile reduced motion. Phase screenshots and JSON evidence are in
`evidence/botanical-*`.
