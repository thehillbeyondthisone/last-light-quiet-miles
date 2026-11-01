# DMT vision: research and visual interpretation

The G mode is an artistic interpretation of recurring **N,N-DMT** descriptions.
There is no single visual experience to reproduce, and a driving scene cannot
reproduce the subjective experience of immersion or a breakthrough. This is not
a representation of 5-MeO-DMT. Intensity is a graphics control, not a dose scale.

## Evidence used

- [Lawrence et al. (2022), *Phenomenology and content of the inhaled N,N-DMT experience*](https://pmc.ncbi.nlm.nih.gov/articles/PMC9130218/):
  qualitative coding of 3,778 accounts. Geometry/patterns appeared in 32.6%, vivid
  colors in 25.2%, rooms in 15.4%, and tunnels in 10.3%. These are proportions of
  reports mentioning a theme, not the probability that a person will see it.
  Explicit chrysanthemums (0.8%), faces/eyes (2.4%), and writing/symbols (1.9%)
  were minority motifs. This supports emphasizing geometric structure and depth
  while using specific motifs sparingly. Retrospective, self-selected reports
  have reporting and selection biases.
- [Michael, Luke & Robinson (2021), *An Encounter With the Other*](https://pmc.ncbi.nlm.nih.gov/articles/PMC8716686/):
  immediate interviews from 36 naturalistic sessions describe immersive spaces,
  complex geometry and encounters. Its deliberately intense, experienced-user
  sample is not representative of every DMT experience. Sensed presence is
  broader than a visible creature; eye-like motifs here are an artistic choice,
  not a claim that an entity has been simulated.
- [Ijdfoiodi, *Don't Close Your Eyes on DMT!* (Erowid, 2022)](https://www.erowid.org/experiences/exp.php?ID=116241):
  an open-eye account describes interlocking forms multiplying across surfaces,
  layered geometry filling space, and room/floor expansion. Used for surface
  registration, breathing coordinates and nested scale. One person's account
  does not establish universal behavior.
- [Sam, *I Was Injected With DMT in the Name of Science* (Erowid, 2019)](https://www.erowid.org/experiences/exp.php?ID=112640):
  describes ordered geometric architecture, changing contrast, copper/bronze,
  navy and neon pink, and undulating localized color. Used as a reminder to
  retain dark intervals and warm colors instead of a uniformly bright rainbow.
  This is an individual report of participation in a study, not trial results.

Research consulted October 30, 2026. No report text or images are copied into
the application.

## Alex Grey: interconnected spaces (October 31, 2026)

[Grey's 2016 EntheoNation interview](https://www.alexgrey.com/news/entheonation-2016-07-13/)
directly connects **Net of Being / Godself** with his ayahuasca and DMT
experiences. He describes connected heads forming a spatial network, warm/cool
energies and depth receding through the repeated beings. The procedural
interpretation emphasizes those relationships: copper and teal conduits join
the cells, nested chambers frame the paired eyes, and brow meridians converge
on a small luminous forehead jewel. Eyes become legible earlier in the arrival.
These are original analytic motifs; no new painting reproduction is bundled.

**Universal Mind Lattice** supplies a related idea of luminous nodes linked by
flowing energy. Its origin is distinct: in [Grey's 2016 Believer interview](https://www.alexgrey.com/news/the-believer-2016-04-28/)
he attributes that shared vision with Allyson to LSD. The [Sacred Mirrors
catalogue](https://www.alexgrey.com/art/sacred-mirrors/universal-mind-lattice/)
also places the work alongside anatomical and spiritual energy studies. It
informs the connecting filaments, rather than serving as evidence about DMT.

The new field also removes technical discontinuities. Facades use one oblique
route projection across hard mesh corners; relief profiles share the same hex
cell, and small insets feather before their cell boundaries. The sky uses
periodic directional coordinates and blends complete integer harmonics,
preventing an angular cut while the passage changes. These changes reuse the
existing materials, draws and detail/distance budgets.

## Image references (October 31, 2026)

The current visual references are the three user-selected files in `refs/`:
[`R (1).jpg`](../../refs/R%20(1).jpg) supplies recursive red/gold face-columns and vaults;
[`OIP.webp`](../../refs/OIP.webp) supplies copper/teal eyes and curling layered relief;
[`de0d1ffb7c3ae75b05c74f9d41c2d656.jpg`](../../refs/de0d1ffb7c3ae75b05c74f9d41c2d656.jpg)
supplies neon triangular insets wrapping recognizable faces. These supersede the
earlier web references. The procedural interpretation is supplemented by the
image-mapped sky prototype described below.

The shared field now has raised terraces, smaller colored insets and a narrower
spectral palette. Broader shaded portal bands separate the sky's nested cells.
The existing canopy draw blends from the ordinary additive sky into a layer
that attenuates the background, preserving dark recesses between luminous forms.
At zero vision its color and blending are equivalent to the original additive
sky. This adds no draws, render targets or post passes; fine insets remain in
the existing detail branch, and Reduced effects still removes the canopy.

The supplied image references add a copper/teal almond-eye motif, magenta/green
triangular insets and repeated mask-like faces within the vault. Eye and mask
forms emerge during unfolding and chamber phases, including coarse rendering;
the smaller triangles follow the existing fine-detail budget. This is a visual
interpretation of the references, not a claim that those motifs are universal.
These analytic motifs remain independent of the image-mapped sky. The updated palette reuses
its spectral channels and a squared color lobe in place of repeated cosine/power
evaluations, offsetting the added analytic features.

### Painted sky prototype

`src/tsl/skyArtwork.js` samples one 1024 × 512 sRGB atlas made from the arch
and a single large face in `R (1).jpg`. Crop coordinates are documented in
[`public/artwork/README.md`](../../public/artwork/README.md); the gray footer is
excluded and the original reference is unchanged. The existing canopy shader
projects the arch above the forward road and places the face on its left side.
Soft silhouettes, the canopy's shared flow, a moving atmospheric veil and
reduced distortion during recognition keep the crops from reading as rectangles.
Pigment and background attenuation blend together, retaining the red shadows.

`src/z31/skyArtwork.js` samples the existing vision clock: hints begin at 12%
of the cycle, the arch builds through 39%, recognition peaks at 54–58.5%, and
the artwork dissolves completely by 85%. At the default 90 seconds the clear
plateau lasts about four seconds. Hold also cycles the apparition; Pause freezes
it. G still gates the complete effect, including exact zero-intensity restoration.
Each arrival chooses a direction ahead of the road, then retains that route
heading through steering and head movement instead of following the gaze.

This adds two texture samples inside an active-vision branch, no draws, targets
or post passes. `performanceProfile.skyArtwork` disables loading and shader work
on mobile and standalone Quest. Reduced effects removes the canopy as before.
Texture load failure leaves the original procedural sky available. The atlas
is released with the sky; injected test textures retain their caller ownership.

Checks: `npm run test:sky:artwork`, `npm run test:sky:artwork:gpu` and
`node tests/sky-artwork-app.mjs` (set `NIGHT_DRIVE_URL` for your local server).
The browser checks compare real WebGPU/WebGL2 pixels for hints/recognition,
exact off/return/cover restoration and Reduced effects, then check the driving
scene and identical rain-height captures with and without the sky.

### Phasing fractal space and pavement

`src/z31/visionArchitecture.js`, owned by the existing unfolding-city factory,
uses overlapping filled fractal sheets rooted in pavement, an overhead sky
plane and both road shoulders. Multiscale triangular folds provide actual depth;
nested triangular chambers and interlocking life circles fill the material.
The field continues ahead, beside and behind the vehicle. Positions follow the
real route's heading, pitch and deck height; covered roads and junction mouths
are excluded. Driving and head translation reveal actual stereo parallax.

`src/tsl/visionPhase.js` dissolves continuous patches using object-space
interference and independently seeded slow phase envelopes. Translucent filled
materials test scene depth without writing it. Route coordinates register the
field across each sheet, and vertex drift fades at the source plane. A soft
clearance ellipsoid around the car dissolves approaching surfaces; a trailing
wake keeps them diffuse behind the vehicle. This is a geometric opacity field,
not a fluid simulation or saved destruction state. Reverse travel retraces it.
Facade ribs dissolve as DMT rises, leaving faint intermittent traces. The distant
sky pattern dims while spatial forms are enabled.

Membranes sample the existing retained MilkDrop canvas, gate and brightness.
There is no second visualizer, feedback loop, render target or post pass. Without
music, the procedural field continues. The pool uses three single-pass instanced draws and
four nearby anchors by default, at 28 m spacing with overlapping 60 m sheets.
Mobile/Quest cap anchors at three and lower tessellation. Four-sided feathering,
rounded geometry and bounded opacity keep the tunnel open to the sky. Reduced effects keeps
road/sky emergence, removes the side folds, and shortens distance. Selection runs
at 5 Hz and includes anchors behind the car. Added meshes stay
outside rain-height capture, while existing reflections see their world-space
phasing. G and the spatial/architecture controls fade instance counts to zero.

`visionPavement` supplies a shared triangular height/color field. Its broad cells
read at the driver's grazing angle. Vision reduces the reflected-sky wash locally
and strengthens the inlaid pigment; normal relief retains the existing mobile
and distance budgets. Zero intensity restores the original wet material exactly.

The sky crossfades among red/gold cathedral, copper/teal filigree and neon chamber
passages on the shared journey clock. Organic passages also change the vault's
projection and hinge profile. `visionPace.js` keeps passage blends normalized and
smooths music-driven temporal activity independently of physical movement.

Road studs/posts now use 3/6 metre spacing for stronger nearby optical flow.
Ordinary tempo cruise maps tempo/energy into 34–90 km/h targets, eased at at most
2.5 km/h per second and selected by phrase. Actual route, gear and collision
limits still apply; the authored NSANE passage targets retain their own range.
These are stronger speed cues, not a measured claim of doubled perceived speed.

Verification: `npm run test:speed`, `npm run test:dmt:gpu`, and
`NIGHT_DRIVE_URL=http://127.0.0.1:5202/ npm run test:vision:architecture` against
the built local preview. The architecture check compares actual driver-view
pixels, isolates pavement with exact off restoration, compares rain-height
captures, and renders both emulated stereo eyes. Physical-headset timing and
subjective speed remain user checks.

## Mapping to the rendering

| Reported quality | Visual interpretation |
| --- | --- |
| Interlocking, nested geometry | Coherent transitions from hexagonal lattices through folded corridor bands to nested angular chambers |
| Breathing/morphing surfaces | Shared hinge, shear and expansion coordinates attached to route-space surfaces; smaller cells emerge within their parent fold |
| Layered rooms/tunnels and unusual spatial structure | Stereographic sky vault with logarithmically nested portals and curved ribs |
| Vivid and metallic-looking color with clear structure | Bronze bevels, enamel and pearlescent shading, dark cavities, bounded internal rim light, and actual normal/roughness/metalness changes on nearby surfaces |
| Reference-led eyes and masks | Copper/teal eyes, repeating vault masks and neon triangular insets that emerge as forms unfold |
| Visuals without music | Independent elapsed-time animation; tape, MilkDrop and Echo are not prerequisites |

The distant vault remains a depth illusion on the sky sphere. Nearby
[phasing geometry](./spatial-atmosphere.md) occupies real route-space positions
and shares the journey clock. Its filled folds provide stereo parallax;
translucent shading and the moving clearance field provide the dissolve.

## Experience controls

G starts a shared visual sequence for the city, pavement, skyline and sky.
**Settings → DMT vision → Experience** selects a repeating **Journey** or
**Hold**, which keeps the chosen intensity while forms continue morphing.
Journey length is 45–240 seconds (90 by default). Its stages are onset (0–18%),
unfolding (18–46%), chamber (46–76%) and return (76–100%). This is authored
animation pacing, not a claim about a universal trip sequence or duration.
The first activation reveals finished jewel surfaces within the first half
second, while the independent form channels continue developing through the
middle phases. Later cycles have a gentler arrival. The field fades to the ordinary scene
during return before beginning another cycle. Hold maintains the selected
intensity throughout.

`src/z31/dmtJourney.js` owns one clock and four independently timed channels:
morphology, folding, fine detail and material finish. Toggle transitions are
smoothed; the mode eventually reaches exact zero when switched off. Pause
freezes every channel, and changing the duration preserves phase progress.
The intensity slider controls the overall strength independently of those
shape/material channels. A live status line shows the current phase.

## Integration and budgets

`src/z31/dmtPreload.js` waits for the optional sky atlas to load and decode,
uploads it, and compiles optional material/geometry variants for the canvas,
existing reflections, rear mirror and beauty MRT before startup is marked
ready. The normal startup frames prepare the city and ground, whose vision
branches are already in their materials. Hidden instance pools
retain their zero counts and the experience clock does not advance. Attachment,
visibility and XR state are restored even on a preparation failure. This adds
no render targets or passes. `test:dmt:preload` covers restoration and deduplication;
`test:vision:tunnel` counts real shader submissions on the first activation.

- `src/tsl/visionPattern.js`: TSL `Fn` graphs for surface pattern and sky vault.
  Derivative-filtered lines reduce distant shimmer; a uniform branch skips the
  procedural graph when the mode is off. `visionRelief` shares its transformed
  field with the color graph and returns height, roughness and metalness.
- `src/tsl/visionSurface.js`: derivative surface gradients emboss the procedural
  height without extra height samples or geometry displacement. Authored maps,
  rain normals and wet-ground roughness blend back exactly at zero intensity.
- `src/z31/echoCity.js`: existing material emissive channels and ground binding,
  route-space projection and a distance fade. Normal driving geometry stays put.
- `src/z31/skyRibbons.js`: existing ribbon/canopy draws. Intensity blends the
  ordinary celestial sky toward the vault; covered roads still hide the sky.
- `src/z31/skylineReactions.js`: broad pattern only on distant buildings.
- `performanceProfile.dmtFineDetail`: disables small engraving on mobile.
  `dmtSurfaceRelief` disables normal relief on mobile; its distance fade is
  controlled by `dmtReliefDistance` (65 m) / `dmtLowReliefDistance` (24 m).
  Reduced quality disables relief, removes the canopy and shortens surface reach.

There are no additional render targets or post passes. Existing per-eye
reflection paths carry the surface lighting, and the sky stays excluded from
the rain collision height pass. G eases the mode in/out without rebuilding
materials or changing the seated camera.

Verification: `npm test`, `npm run test:dmt`, `npm run build`,
`npm run test:vision`, and `npm run test:dmt:gpu`. Paired WebGPU/WebGL2 checks
compare geometry in grayscale, isolate normal relief from roughness/metalness
and emission, check finite outputs, and verify exact mode-off restoration.

## Optional headphone soundscape

The **DMT / Inner Space** controls offer **Ambient sound · 6 Hz** and an
independent volume slider, also available in **Settings → DMT vision**. Both
preferences save in this browser. G fades the ambience with the visual mode;
switching the ambience off leaves the visuals running. The cabin accessory
offers VISION, 6 Hz, VOL − and VOL + controller targets.

`src/z31/dmtSoundscape.js` synthesizes 250 Hz in the left ear and 256 Hz in the
right ear, warm suspended drones, seamless pink noise and drifting upper
harmonics. Only the ambient bed enters a stereo reverb and slow pan; the carrier
pair stays dry and ear-separated. Stereo headphones are needed for that binaural
presentation. This is an artistic ambience, with no claim of inducing a drug
experience or a particular mental state.

The factory shares the head unit's AudioContext and global Mute, while bypassing
its balance, tone controls and music analysis. The cassette/radio gently ducks
according to ambient volume, then returns when ambience stops. Ignition and tape
playback are independent. No audio starts before a user gesture. Voices allocate
only when needed, release after the exit fade, and stop when muted or hidden.
There are no downloaded audio assets or extra rendering passes.

Validation: `npm run test:dmt-audio` against the local launcher. It renders real
Web Audio samples to check carrier separation, volume, fade and headroom, then
checks desktop/settings persistence, global mute and emulated controller rays.

## Sensory coherence (October 31, 2026)

The emphasis is on spatially coherent forms and sound that belongs to their
movement. `dmtSenses.js` samples one slow, slightly irregular expansion from the
journey clock. The TSL field uses the same timing constants; the floating spatial
layers and audio read the journey's current sample. This is authored animation,
not breath tracking or a physiological model. Pause freezes the shared sample.

Surface color now changes within the lit material, preserving PBR textures and
shadows alongside the existing embossed normals. Thin luminous seams surround
more substantial enamel bodies and dark cavities. The sky has virtual shaded
bevels and recesses; it remains a sphere, while the nearby road/sky field supplies
actual spatial depth. No camera displacement, render target or post pass is added.
Existing relief-distance, Reduced-effects and mobile budgets remain in effect.

The sound's brightness, air resonance, upper partials and gentle stereo drift
follow the same expansion and unfolding. Its complete gain follows the visual
envelope, including the journey return and zero intensity. **Settings → DMT
vision → Sensory sound texture** removes the electrical/air layer at zero while
retaining the drones and ear-separated 250/256 Hz pair. These tones are artistic
sound design; they do not reproduce a particular reported sound or imply that
binaural tones cause a drug-like state.

This direction is informed by [*Micro-phenomenology of
immersion and perceived presences under DMT*](https://doi.org/10.1093/nc/niag015),
published in 2026, which describes multisensory integration and developing spatial qualities. The
paper supports treating modalities as related; the precise timing, materials
and synthesized timbres here are design choices. Individual experiences vary.

Verification additionally isolates lit pigment from normal and emissive changes
in WebGPU/WebGL2 pixels, compares actual Web Audio renders at matching volume
with different visual expansion, and checks exact zero-envelope silence and
source cleanup when a zero-gain onset is cancelled.

## Live performance readout

An always-visible FPS readout sits beside the top-right controls, including when
the controls are hidden. It reports real render-loop FPS, average frame time
and draw calls every 500 ms. Simulation-delta clamping never hides slow frames.
The bounded 240-frame history still supplies diagnostic median/p95 values.
Tab visibility, VR session and quality changes reset both windows; the readout
does not create another animation loop or perform per-frame DOM queries.

`npm run test:frame-stats` checks response to slow frames, stalls, history bounds
and resets. `npm run test:dmt:performance` checks the desktop/mobile readout and
compares night, vision, coarse detail and Low effects in real renderer frames,
with GPU timer queries when supported. Desktop results are not headset timings.
