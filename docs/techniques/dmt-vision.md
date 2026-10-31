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

## Mapping to the rendering

| Reported quality | Visual interpretation |
| --- | --- |
| Interlocking, nested geometry | Coherent transitions from hexagonal lattices through folded corridor bands to nested angular chambers |
| Breathing/morphing surfaces | Shared hinge, shear and expansion coordinates attached to route-space surfaces; smaller cells emerge within their parent fold |
| Layered rooms/tunnels and unusual spatial structure | Stereographic sky vault with logarithmically nested portals and curved ribs |
| Vivid and metallic-looking color with clear structure | Bronze bevels, enamel and pearlescent shading, dark cavities, bounded internal rim light, and actual normal/roughness/metalness changes on nearby surfaces |
| Occasional symbol/eye imagery | Fine marks and sparse eye forms that gradually emerge at high intensity |
| Visuals without music | Independent elapsed-time animation; tape, MilkDrop and Echo are not prerequisites |

The vault itself remains a depth illusion on the existing sphere. The optional
[unfolding architecture](./spatial-atmosphere.md) now adds opaque, bevelled forms
at real facade positions, sharing this journey's clock and material field.
These forms provide spatial parallax and occlusion; the vault does not become a
mathematically hyperbolic space or volumetric simulation. The membrane appearance
is shading, not physical transmission through glass.

## Experience controls

G starts a shared visual sequence for the city, pavement, skyline and sky.
**Settings → DMT vision → Experience** selects a repeating **Journey** or
**Hold**, which keeps the chosen intensity while forms continue morphing.
Journey length is 45–240 seconds (90 by default). Its stages are onset (0–18%),
unfolding (18–46%), chamber (46–76%) and return (76–100%). This is authored
animation pacing, not a claim about a universal trip sequence or duration.
At the default length, the visual field builds over roughly five seconds,
sustains through the middle phases, then fades back to the ordinary scene
during return before beginning another cycle. Hold maintains the selected
intensity throughout.

`src/z31/dmtJourney.js` owns one clock and four independently timed channels:
morphology, folding, fine detail and material finish. Toggle transitions are
smoothed; the mode eventually reaches exact zero when switched off. Pause
freezes every channel, and changing the duration preserves phase progress.
The intensity slider controls the overall strength independently of those
shape/material channels. A live status line shows the current phase.

## Integration and budgets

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
