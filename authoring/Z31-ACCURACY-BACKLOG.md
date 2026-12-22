# Z31 master model: accuracy backlog

Everything in `authoring/Z31-300ZX-master.blend` that is estimated, unchecked or known to be wrong. Keep this current: when an item is measured and fixed, delete it; when a new guess goes into a script, add it here.

Last updated 2026-11-12.

How to read the status column:

- **Wrong**: a check showed it is off.
- **Unchecked**: built from a measurement or a careful read, but never compared with a photo.
- **Estimated**: no measurement behind it at all.
- **Stand-in**: deliberately simplified placeholder.

## Baked textures (2026-11-12, whole cabin)

`bake_z31_zone.py` bakes all six cabin zones (driver, dash, console, doors, seats, shell: 359 objects). Each gets its own UV1 atlas (1024 px base colour + ORM), metric grain UVs on UV0 and a seamless 512 px grain normal per material family. Evidence: `evidence/cabin-bake/` (matched before/after captures, `compare-*.png`, `before.json`/`after.json`).

| Item | Status | Note |
|---|---|---|
| Wear level | Estimated | Well-kept survivor assumed; the owner has not chosen. Rim hand polish (9/3, 10/2, bottom), driver's outer cushion bolster and driver's carpet heel area are placed by convention, not from photos. |
| Grain scale and depth | Tuned by eye in the night drive | Families and cell sizes in `FAMILIES`; in-game strength in `GRAIN_GAIN`. Not compared with real material samples. |
| Seat leather finish | Tuned by eye | Roughness floor 0.5 and a satin coat (0.1 at roughness 0.35) replaced the source's mirror coat, which gave pinpoint highlights. |
| Night readability | Checked on desktop | Grain and leather sheen read in close views; full-view brightness changes stay within about 3% (cavity term 0.42). AO only darkens indirect light in three, so cavity grime is also folded into base colour. |
| Edge wear | Weak | Edge mask mean 0.006 to 0.026: modelled bevels already round most edges. |
| Rim UVs | Fixed | Continuous torus unwrap, one seam at the bottom/back. The old faceting came from box-projected UVs flipping the derived tangent frame. |
| Atlas use | Checked | Coverage driver 0.55, dash 0.43, console 0.65, doors 0.53, seats 0.36, shell 0.46; zero overlaps (raster audit). Seats stay low because subdivided upholstery breaks into many thin islands. |
| AO of moving parts | Checked on desktop | Wheel, doors, visors and T-top latches baked with only themselves as occluders; static parts see doors/visors/T-tops in their closed pose, never the wheel. Door open, glovebox open, T-top off and visor down checked in `after-moving-*.png`. |
| Intentionally not baked | By design | Glass, exterior paint and rubber (roof inner reveals included), live displays/readouts, gauge faces/needles/ticks, lamp lenses and indicator lamps, mirror glass, text legends, cluster display art, badge, screws, pod icons. |
| Texture memory | Measured on desktop | `shareMasterTextures` gives one GPU upload per image (GLTFLoader's per-slot clones had been uploaded separately). Whole-scene renderer texture memory 592 MB before this pass, 363 MB after; 223 MB with the Quest profile. |
| Quest | Not verified on a headset | `cabinTextureScale .5` in the Quest profile halves atlases (512) and tiles (256) at load: cabin images about 77 MB to about 19 MB. Desktop emulation (`?quest=1`) only. |
| Exterior body | Not done | Out of scope for the cabin pass. |

## Review copy progress (2026-11-11)

The tables below describe `Z31-300ZX-master.blend`. Subsequent authoring passes are in `Z31-300ZX-wheels-stance.blend`.

- Wheels and stance in the review copy use five recessed lug positions, P225/50R16 nominal dimensions and 1,435/1,455 mm front/rear tracks. Wheel-face contours are estimated from the photographs.
- The roof pass replaces the exterior's material-band windows and the separate interior panes with individually fitted glazing, painted A/B pillars and quarter-window reveals, rubber window frames and T-top panel seams. The interior header, center spine and rear-hoop lining follow the same exterior roof surface.
- Window contours, rubber profiles and interior trim dimensions remain photo estimates. The thin-glass shader is an Eevee approximation. The later integration pass adds estimated T-top latch hardware and a fitted desktop eye point; exact glass curvature, measured hardware and physical driver fit remain outstanding.
- Before/after evidence for the copy is in `wheels-stance-review/` and `roof-fit-review/`. The pre-roof checkpoint is `backups/before-roof-fit/`. The master file's rows remain applicable to that original file.

### Playable Anniversary integration

The current game export is built from `Z31-300ZX-wheels-stance.blend`, including collections 22–24. Open `Launch Midnight Z31.cmd`, select **1984 Anniversary · rebuilt**, and choose a drive. **Inspect car** opens the same exported asset in the garage. The original interactive cabin remains a selectable experience.

| Backlog area | Work completed on the active copy |
|---|---|
| Nose and lamps | Physical headlamp apertures, recessed lenses, separate deployable pods, front bumper indicator recesses, lower intake and chin. |
| Flares and rear body | Broad painted arch blisters, actual rear lamp aperture and returns, continuous red lamp bridge, segmented lower lamps, fitted wraparound bumpers. |
| Exterior details | Parked wiper geometry and gold turbo rocker lettering. Runtime provides swept wipers and low/high beam pod lighting. |
| Dashboard and driving position | Wrapped dash ends and attached vents, broader/shorter horn pad, ignition barrel moved onto the column, knee panel and small driver demister. Eye height fitted at 1.08 m with an adjustable control. |
| Seats and cabin hardware | Seat-back shells and piping, belt webbing/reels/guides/buckles, larger parking-brake boot, pull cups, courtesy lens flutes and T-top latch handles. |
| Normal game entry | Rebuilt-car selection in the launcher. Packaged assets now take precedence over private reference sidecars, fixing the car's production 404. |
| Interactive cockpit | Live instruments, climate/clock/tuner windows, steering, PRND21 selector, modeled doors/windows/T-tops/visors, functioning head units, glovebox items, rear mirror and fitted windshield rain. |
| Runtime materials and cost | Existing metric vinyl/leather/plastic/carpet maps restored on the exported car. Material batches preserve animated roots and controls. The unused original cockpit bundle loads only when selected. |

The new exterior, trim, dashboard contour, hardware and hinge dimensions are photographic estimates. Remaining fidelity work includes exact emblems/embroidery, factory switch legends and electronics, tire sidewall lettering, measured upholstery/headrest contours, optical glass curvature, unseen cargo trim and underside. These have not been promoted to factory-verified geometry. Native Quest fit and performance require a physical headset session; emulated stereo is recorded separately from hardware evidence. `xr-lite` and Materials Lab retain their original cabin implementation.

Recovery files are in `backups/before-game-ready/`. Build and browser evidence use the `evidence/game-ready-*` prefix. Focused regression commands are `npm run test:master` and `npm run test:master:browser`.

Verified on 2026-11-11:

- Production build, 236 core tests, seven master-cabin tests, 12 local/launcher server tests and seven launcher browser checks pass.
- Eight production browser checks cover the rebuilt car's startup, seat, glazing/door skins, driving, windshield/mirror, moving cabin parts, head units/glovebox and garage. No page errors or failed HTTP requests were recorded.
- Three emulated-stereo checks cover both eyes, completed shader variants, driving/rain/reflections and return to desktop. This is functional coverage, not a physical Quest performance or comfort result.
- `evidence/game-ready-review.json` records identical garage cameras and lighting for saved pre-pass versus current GLB screenshots. This comparison covers the old game export versus the rebuilt export, including the earlier wheels/roof passes.
- The performance pass below supersedes the original startup/LOD gap. Physical headset profiling remains outstanding. Desktop captures are not a native headset frame-rate guarantee.

### Performance pass (2026-11-11)

Three fresh browser processes per build and resolution, on the desktop RTX 4060, measured median navigation-to-Drive time at **47.5 → 13.9 seconds** at 1280×720 and **45.0 → 14.0 seconds** at 2560×1440. HTTP/GPU shader disk caches were disabled; OS/driver caches were not purged. City and expressway samples remained about **60 FPS** before and after at the browser presentation limit. Mean submitted city geometry fell **1.79 → 1.35 million triangles/frame**. The same seated camera, route, paused tape, rain, wipers and effect settings were used.

- Startup overlaps GPU program links while preserving sequential CPU preparation, the full effect graph and the complete-scene readiness gate. Exact transparent sides, post filters and attachments are prepared. A scoped Three r185 light/fog memo invalidation prevents the first live frame from discarding warmed programs. All six final runs recorded zero late startup links.
- Journey and East Port now use Blender-authored high/middle/far meshes with shared material batches, per-camera culling and hysteresis. Packs including every level total 6.1 MB versus 15.2 MB for the previous scenery assets. Original road/collision metadata and high source files are unchanged.
- The garage lazily loads car distance levels beyond 14/30 m. At 40 m its rendered geometry drops **425,102 → 17,750 triangles** and **741 → 35 draw calls**. At 7 m full geometry and draw counts match exactly. Returning near and body inspection restore full detail.
- At the time of this pass, the player cockpit GLB and both Blender source files had identical SHA-256 hashes to the pre-pass versions (no longer true after the 2026-11-12 texture slice changed the GLB and the review .blend). Driver controls, materials and close geometry retain full detail. Distant garage cabin fittings are simplified.

See [timings, frame rates and matched captures](../evidence/performance-pass-report.md), [raw summary](../evidence/performance-pass-summary.json), `generate_world_lods.py`, and `export_z31_distance_lods.py`. Native Quest profiling, sustained/thermal tests and music-vision stress measurements remain separate work. Fine-grained player-car topology reduction is deliberately deferred in favor of full cockpit detail.

### Pre-bake correction pass (2026-11-11)

The active source remains **`Z31-300ZX-wheels-stance.blend`**. The original master is unchanged. `refine_z31_prebake.py` runs in the live Blender after the finish passes; it preserves the existing panel geometry and UVs and can be repeated without changing the rest pose. Recovery files are in `backups/before-prebake-fixes/`.

- Live instruments now use an exported six-sided surface fitted to the authored cluster cover, with explicit UV0, rather than an independently positioned rectangular plane. The canvas stays live; its layout is still an approximation and the steering hub still hides part of the tachometer at the fitted eye point.
- Eleven Blender hinge roots drive the two window toggles and their caps, three console rockers, two interior door handles, two Bodysonic knobs, tuning knob and lighting stalk. Click zones follow their parts; moving door handles remain children of the doors. Travel angles and action mappings are estimates. Toggles/rockers/handles no longer use push-button travel or whole-cap glow.
- Fourteen exterior `.001` materials were verified identical to their originals and consolidated. Unrelated scenery materials and non-identical materials are untouched.
- A cabin-camera solve preserves independently authored JSON fields, including `instrument_cluster`. The original cluster photo solve itself is still not reproducible from a saved solve script.
- Textured glTF materials, including glass maps, retain their authored maps and UVs. The procedural preview library uses a free UV channel for untextured placeholders. Static batching retains additional UVs, tangents and vertex colors and separates incompatible attribute layouts. This removes runtime blockers to importing future baked maps; **the car has not been unwrapped or baked by this pass**.
- Full-detail GLB and garage distance levels were re-exported. The existing passenger listening folio already supersedes the old accessory-panel placement note; it was not moved again.

Validation: `npm run build`, `npm test` (277 tests), `npm run test:master` (11 tests), and `npm run test:car:refinement`. Browser evidence and captures use `evidence/car-refinement-*`; authoring evidence records material consolidation and repeatable rest poses. The focused browser check covers fitted lens/UVs, eleven changing/restored hinge poses, an actual seated toggle click, and page/network errors.

Before a final bake, review the silhouette, roof/window contours, seat/headrest shapes and instrument readability in the garage and from the seat. Exact emblems/embroidery, factory legends and switch mapping, tyre lettering, glass curvature, unseen cargo/underside detail and the roof-height discrepancy remain unresolved research items. Factory verification and physical headset fit have not been claimed. After shape sign-off, UV/atlas layout, high-detail surface work and baking remain separate steps; preserve these control roots and live display UVs.

## 1. Things that affect the whole model

| Item | Status | What is known | What would settle it |
|---|---|---|---|
| Roof height | Wrong or unexplained | Photos give 1.22 to 1.235 m; the service manual says 1.295 m. The model uses the photographed value. | A true side-on photo with a known length in frame, or the manual's dimension drawing read as an image. |
| Interior scale | Unchecked | Rests on a 378 mm steering wheel and the door trim at X 0.715 m. Neither comes from a factory drawing. The two agree within about 2%. | One factory interior dimension (wheel diameter, shoulder room). |
| Depth along the cabin photos | Weak | All three cabin photos were taken from near the driver's B-pillar, so points are loose by 1 to 3 cm along that line. | A cabin photo from the passenger side or from above. |
| Lens distortion | Not modelled | Cameras are solved as ideal pinholes. Points near photo corners (driver's headrest, door edges) are off by an unknown amount. | Solve one radial term per camera. |
| Driver eye point | Estimated | (-0.37, -1.60, 1.00). From there the horn pad hides the tachometer area. | Seat height plus a seated eye-height figure, or a true driver's-eye photo. |
| Unread manual pages | Not done | `BF.pdf` and the Anniversary supplement have body and trim drawings that were never viewed: no PDF renderer on this machine. | Render the pages to images. |
| Scope and proportions | Never confirmed | Assumed: whole car in scope, true factory proportions, game eye height re-fitted at export. | A yes or no from the owner. |

## 2. Steering wheel (`11_STEERING_WHEEL`)

| Item | Status | Note |
|---|---|---|
| Column pitch | Unchecked | 12.6 deg in the master car; the other two cars show 18 and 24 deg (tilt columns). |
| Hub, wings, switches, spokes | Unchecked | Never overlaid: the photographed wheel is turned about 20 deg. Rotate the pivot, then overlay. |
| Horn pad | Probably wrong | Looks too tall and narrow next to the Mecum photo. |
| Rim outline | Checked | Matches `rm-es19-11`. |

## 3. Instrument cluster (`12_INSTRUMENT_CLUSTER`)

| Item | Status | Note |
|---|---|---|
| Lens width and depth | Weak | 0.34 to 0.40 m all fit the photos; 0.40 used. |
| Cluster solve | Not reproducible | Run inline, never saved as a script. Re-running `solve_z31_interior_cameras.py` would also drop the `instrument_cluster` block from the JSON. |
| Left switch pod | Estimated | Mirror of the right pod. |
| Pod sizes and icons | Estimated / stand-in | Box sizes guessed; icon plates blank. |
| Cowl depth and wall angles | Estimated | |
| Display artwork | Stand-in | For Blender renders only; the game keeps its canvas display. |

## 4. Dashboard (`13_DASH`)

| Item | Status | Note |
|---|---|---|
| Body top, depth, lower edge | Estimated | Only the centre pod face is solved. Lower edge stops at Z 0.50. |
| Passenger recess (35 mm), windscreen sweep (50 mm) | Estimated | |
| Driver-facing surface | Wrong | Straight across; the real dash curves and wraps to the doors. |
| Left end vent, glovebox | Unchecked | Overlay too coarse to confirm. |
| Right end vent | Roughly checked | Lands on the real vent in the cabin overlay. |
| Centre stack modules | Unchecked | Layout read off a different car (`wc-08`, red interior) as fractions; plain boxes, no legends. |
| Binnacle hood roll | Estimated | 18 mm outside the cowl lip. |
| Missing | Not built | Stitching, speaker grille, small defroster slot by the cluster, knee panel, ignition switch. |
| Gauge bezels | Estimated | 89 mm opening, 58 mm depth. |

## 5. Console (`14_CONSOLE`)

| Item | Status | Note |
|---|---|---|
| Top surfaces, shifter, knobs, toggles, lid, brake | Checked | Within a few pixels on `rm-es19-11`. |
| Passenger side, underside, front run, rear end | Estimated | |
| Parking brake boot | Wrong | Real one is larger. |
| Shifter handle section | Estimated | Length and height measured. |
| Missing | Not built | Stitching on lid and brake grip, switch legends, ashtray, lighter. |

## 6. Seats (`15_SEATS`)

| Item | Status | Note |
|---|---|---|
| Cushion outline, quilt | Checked | Both seats sit on the photo. |
| Recline | Weak | 28 to 35 deg depending on one fuzzy pick; 31 used. |
| Backrest length, headrest size and height | Estimated | No photo of this car shows them clearly. |
| Passenger emblem | Unchecked | Hidden in the overlay. |
| Driver's emblem | About 40 px off | |
| Overall width (0.53 m), thickness, bolster and wing depth | Estimated | |
| Emblem | Stand-in | Wreath and disc, not the real embroidery. |
| Missing | Not built | Wrinkles as geometry, backrest piping, seat-back shell, belt buckles, belts. |

## 7. Door cards (`16_DOORS`)

| Item | Status | Note |
|---|---|---|
| Chrome strip, strap, gathered band, lamp | Checked | Passenger side. |
| Switch plate | About 20 px off | |
| Handle bezel and upper panel | Unchecked | Fixed after the overlay was made. |
| Pocket | Unchecked | Top edge measured; rest guessed. |
| Driver's door | Estimated | Plain mirror; no photo shows it, and the real one carries more switches. |
| Outline, sill height, rear end, lower edge | Estimated | |
| Missing | Not built | Speaker grille, window crank area detail, door-pull cup, courtesy lamp on the driver's side. |

## 8. Cabin shell (`17_CABIN_SHELL`)

| Item | Status | Note |
|---|---|---|
| Pedals | Checked | Depth (y -0.64) assumed, so position along the car is loose. |
| Left stalk | About 20 px high | Right stalk is a mirror. |
| Floor, tunnel, toe board, sills, kick panels | Estimated | |
| Pillars, header, T-top bar, rear hoop, glass | Estimated | Hung on shell hard points that are themselves estimates. |
| Mirror, visors | Estimated | |
| Rear bulkhead, cargo deck, strut towers, luggage bar | Estimated | No photo in the pack shows the cargo area or the roof from inside. |
| Missing | Not built | Headliner surface, T-top latches, seat belts and reels, rear speakers, hatch struts, cargo cover. |

## 9. Exterior (`21_EXTERIOR_BODY`)

| Item | Status | Note |
|---|---|---|
| Silhouette | Checked | Both photos. |
| Right-side features (handle, badge, markers, mirror extent, fuel door, skirt, tyres) | Checked | `rm-es19-05`. |
| Front turn signals | About 25 px off | Front face depth assumed. |
| Rear arch lip | Slightly low and rearward | |
| Left side | Estimated | Mirror of the right; `rm-es19-07` was never measured. |
| Rear face (lamps, plate, bumper projection, valance) | Estimated | Bumper top height is measured. |
| Nose | Wrong | No real bumper form, no pop-up lamp pods; lamp apertures are flat patches. |
| Glass edges, pillars, roof panels | Estimated | Follow the cross-section segments, not measured lines. |
| Arch flares | Stand-in | Simple lips; the real flares are wide blisters. |
| Mirrors, lamps | Stand-in | Blocks and boxes. |
| Bonnet scoop, spoiler, air dam, exhaust | Estimated | |
| Wheels | Stand-in | Fin count (20), hub and nut pattern (4) read by eye; no tyre tread or sidewall lettering. |
| Surface between sections | Estimated | Linear interpolation of 15 fitted stations; no panel-level curvature. |
| Missing | Not built | Badges, "turbo" decal, wipers, door glass frames, antenna, T-top seams, fuel-door gap, underside. |

## 10. Export to the game (`public/models/z31-master.glb`)

This section tracks the active review-copy export and runtime. Sections 1–9 retain the original master-file research; review-copy changes are listed above.

| Item | Status | Note |
|---|---|---|
| Procedural grain, creases and bump | Baked (cabin) | Cabin grain, AO and wear are baked into the GLB (see "Baked textures"); the preview maps now only reach untextured parts (exterior, legends). Leather creases from the seat material's large noise bump are not carried over. |
| Triangle count | Full player detail; distance LODs added | Player GLB retains its authored topology. Journey/East Port scenery has high/middle/far levels; garage car levels use 62,916/17,181 source triangles at distance. See the performance report for submitted frame counts, including transparent passes. |
| Interactive parts | Playable | The refined car is selectable in the launcher. Named controls, head units/skins, glovebox kit, mirror image, windshield rain/wipers and hover labels are wired. Outer door skins and cards, windows, roof panes, visors and lamp pods follow state. See `masterCockpit.js` and `masterCabin.js`. |
| Switch-to-action mapping | Stand-in | Several parts trigger the nearest game action, not what the real switch does: right pod (defrost, dimmer, wipers), climate keys, radio presets (tune, tape wind, seek), radio key 2 (mute), tone keys, console knobs (body sonic up/down), console rockers (lock, mirror dim, map light), mirror housing (mirror dim), door switch pairs, turn stalk (lights). Needs the real switch legends from the manual. |
| Switch feedback | Mixed estimated feedback | Push keys still travel 2.5 mm and glow. Window toggles and console rockers now rotate on authored hinges without whole-cap glow; exact detents and illuminated legends remain unmeasured/unbuilt. |
| Shifter motion | Estimated playable hinge | Selector pivots and its indicator follows all six PRND21 states. Low-gear speed limits already exist in the driving state. Exact lever detents and hinge measurements remain estimated. |
| Parking brake motion | Estimated | Modelled pose is taken as applied; released swings the tip down 0.17 rad about a guessed hinge. Tied to gear P, since the game has no separate brake state. |
| Other moving parts | Estimated motion implemented | Ignition, volume, heater and wiper stalk retain their existing motion. Eleven authored hinges now animate window toggles/caps, three rockers, interior door handles, Bodysonic A/B knobs, tuning knob and lighting stalk. Hinge axes are based on the model; angles and action mapping are not factory-verified. |
| Steering wheel in the drive | Fixed | The column shroud stays still while the rim, hub, pad and wings turn together. Static batching protects the moving and interactive parts. |
| Ignition lock | Corrected on copy | `DASH_ignition_lock` is fitted on the column-right face and retains its action name. Barrel size and angle are estimates. |
| Reach from the seat | Unchecked | 48 of 71 zones are clickable from the default view; the console, door and mirror zones need the view turned, and the shifter handle hides two tone keys. Only ignition, high fan and hazards were clicked for real. |
| Live instrument display | Authored outline fitted; artwork estimated | Uses `CLUSTER_live_display_surface`, fitted to the traced cover and lower strip with exported UV0. Canvas orientation is adapted to glTF UVs. Pixel-level factory artwork alignment and tachometer visibility behind the horn pad remain open. |
| Accessory panels | Listening folio supersedes old mount | `listeningConsole.js` places screen, keys and route strip together on the passenger fascia at a separate fitted anchor and folds them for glovebox clearance. The old accessory mount is no longer their placement source. |
| Draw calls | Material batched | Compatible static meshes merge within the body, doors, steering wheel and roof roots. Control, glass and animation boundaries are preserved. Browser diagnostics record actual merged meshes, batch counts and scene calls. |
| Other entry points | Not done | `xr-lite` and the materials page still build the old cockpit only. |
| Drive coverage | Desktop integration checked | Journey startup, driving, controls, rain, mirror, doors/roof, glovebox and head units are checked through the production entry point. Core route/physics tests cover full loops. Stereo evidence and its hardware limits are recorded separately. |
| Overall length in the file | About 7 cm beyond body | Export is approximately 4.407 m including exhaust/plate against the 4.335 m body. Exact exhaust-tip and plate projection remain estimates. |
| Overall width in the file | Unchecked | 1.799 m over the mirror blocks; the body is 1.725 m. Mirror projection is a guess. |
| Cluster cover and glass | Corrected preview/runtime | The cluster stand-in cover is hidden. Eight fitted glass panes receive explicit transparent materials in the game, with a separate tapered rain layer. Garage glass is a preview approximation. |
| Lighting match | Desktop night view checked | Actual game screenshots cover the driver view, stock/alternate head units and exterior garage. Neutral garage and game lighting differ. Native headset visibility remains unchecked. |
| Seat and eye fit | Desktop fitted estimate | Eye is (-0.37, 1.08, 0.36). Stowed visors sit higher beneath the roof and interior A trim follows the perimeter. The slider reflects the actual initial eye height. Physical headset fit remains unchecked. |
