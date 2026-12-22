Latest driver-view geometry and real-reference corrections: [FIDELITY_HANDOFF.md](FIDELITY_HANDOFF.md).

Relocated on 7 October 2026 to C:\Users\fillt\source\repos\threejs-conference-z31. See evidence/relocation/RELOCATION.md for verified old/new paths and preserved files. Historical JSON evidence retains original capture locations.

# Z31 in the original Threejs-Punk city

## After hours

Start with **Launch Midnight Z31.cmd** or `npm start`. On a running local server, [open the garage](http://127.0.0.1:5196/launcher.html). The [playtest report](evidence/AFTER_HOURS.md) includes the full lap, cockpit views, audio samples and checks to run again.

| Where to start | What to listen for |
| --- | --- |
| [NSANE (REDUX)](http://127.0.0.1:5196/?drive=nsane&car=master) → **Start night drive** | The music sets the pace. Take the expressway and listen for the deck to click off as you come back toward East Port. |
| [Midnight Coast](http://127.0.0.1:5196/?scene=journey&car=master) → **Listen at Bay Rest** | Lower a window and tune **Last Ferry · 90.1 FM**. Tap **F** twice as the ferry passes. Watch the mast light, then listen for the answer. |
| [International Bridge](http://127.0.0.1:5196/?scene=yokohama&start=international-bridge&car=master) or [Kaigan-dori](http://127.0.0.1:5196/?scene=yokohama&start=kaigan-dori&car=master) | Two starts on the Yokohama circuit. Put on a tape and look out the passenger window at Cosmo Clock. |

**X** opens After hours in the cockpit. Each layer is optional. Turn one on at a time or combine them. Press **Z** to clear every layer and its afterglow immediately. The car, radio and cassette stay where they are.

| Layer | Effect | Duration |
| --- | --- | --- |
| Cannabis | Warmer cabin light and a gentle change in the stereo EQ | 3 minutes |
| Mushrooms | Grain and gauges breathe together, with a slow drift across the speakers | Until you let it settle |
| LSD | Prismatic sky, neon trails and spectral highlights in wet glass | 5 minutes |
| DMT | Folding geometry, spatial sound and moving spokes on Cosmo Clock | 90 seconds |

The slider sets the strength of cannabis and LSD. Settings has separate mushroom, DMT and audio controls. **G** still toggles the longer DMT mode. The two physical mushrooms in the glovebox share the same cabin effect as the menu.

**B** opens the glovebox. Choose **Cassette wallet**, add local files, browse with **Previous** and **Next**, and use **Add to mix** in the order you want. **Play mix** starts at the beginning. The deck's repeat switch loops the entire side. **Leave mix** lets the current song play by itself. The synth tape contributes one 16-second interlude. A saved visual preset follows its tape. Only the order is added to local storage.

To keep a moment, park and listen for three seconds. Choose **Listening slips** or **Postcards** and press **Hear it again**. A slip can cue the passage you heard, a radio memory retunes the station live, and the old weather returns briefly if rain is enabled. The car stays put and any effects remain yours to choose. The original recording must still be available.

## Unified local launcher

Double-click **Launch Midnight Z31.cmd** or run `npm start`. This replaces the seven separate play, materials and Quest shortcuts. It builds the latest source before opening [Midnight / Z31 — After Hours](http://127.0.0.1:5196/launcher.html), served by the existing local asset/audio server. Install dependencies with `npm install` in a new checkout.

Choose **NSANE (REDUX)**, **Midnight Coast** or one of the Yokohama starts, then **Enter the night**. The earlier East Port and Original Alley drives are tucked away in the archive. The launcher remembers its selected drive separately from cockpit preferences. **Under the surface** opens Materials Lab. **Connect Quest** offers Full Z31 (build → connect → reload) or XR Lite (the existing lightweight connector). Keep the headset awake and authorize USB debugging. The activity log reports command output and failures. Full Z31 uses 5196 and XR Lite uses 5197.

Use **Rebuild latest changes** after editing with the launcher already open. Desktop destinations also work on ordinary static hosting, but build/USB controls require `node serve.mjs`. Local command routes accept only the fixed build and Quest actions from the same loopback origin. The launcher does not stop a conflicting server; an older local server must be stopped from its original terminal before reopening.

Direct terminal shortcuts remain available: `node launch.mjs --nsane`, `--journey`, `--east-port`, `--upstream`, `--yokohama` or `--materials`. Add `--no-browser` for server-only startup, or `--no-build` to deliberately reuse an existing build. The game remains at `/`; the launcher lives at `/launcher.html`.

Validation: `npm run build`, `npm run test:launcher`, and `npm run test:launcher:browser`. Browser checks cover route selection, saved selection, narrow layouts, command states and unavailable local tools. Backend tests exercise command sequencing with stubs; they do not claim a physical Quest connection.

### Desktop switches

Move the mouse to the top edge and click **Switches**, or press **K** even with the overlay hidden. Choose **Drive**, **Climate**, **Stereo** or **Cabin**. The panel stays open for repeated adjustments. Press **K** or **Escape** to close it. Right-drag to look around and scroll to zoom in on the physical switches.

**Early experiments** in both route selectors contains East Port and Original Alley. Their direct links still work.

Run `node tests/switch-panel-browser.mjs` after building to check the rebuilt cabin on International Bridge.

### Title screen and pause

Every full Z31 drive opens on a six-stage loading screen. **Play theme**
starts the optional original keyboard and bass loop. It fades out when
you enter the cockpit, leaving the cassette and radio alone.

Run `node tests/title-theme-browser.mjs` to render the same eight bars as
`evidence/midnight-z31-theme.wav` and check the stereo channels and loop seam.
The [title artwork notes](public/artwork/midnight-waterfront.md) include
the source reference and image generation prompt.

- **Start night drive** starts the engine and cruise. **Sit in cockpit** leaves the car parked for manual driving. Use **I** for ignition and **W** for throttle.
- **Select route** shows in-game previews and lets you switch cabin models. Load a different route to see its title screen. The garage still hosts the route atlas, build and headset tools.
- Choose **Settings** to change effects, rain, wipers, music volume, game sound and seat height. These choices are saved in this browser. The speaker button in the top corner controls the menu cues.
- Use **↑** and **↓** to move through the menu, **Enter** to select and **Esc** to go back. In the cockpit **Esc** pauses the desktop drive and audio. You can also move the pointer to the top and click **Menu**. **Tab** still shows the auxiliary controls in the car.
- Add `view=cockpit` to the launch query for a direct parked inspection after loading. The full menu is available with **Esc**. With the production server running, `npm run test:night-menu` checks the title, preferences, keyboard navigation, pause, audio, screen sizes and changing routes.

### Drive atlas and consolidation

**Explore the route atlas** in the launcher opens `/drive-atlas.html`: a common-scale comparison and individual maps of Midnight Coast, Yokohama Waterfront, Original Alley and East Port. Maps derive from the actual route/collision data. Original Alley uses the retained collision snapshot, explicitly labelled on its map. Road corridors do not guarantee full-car clearance at every angle or a junction at every overhead crossing.

Midnight Coast is the strongest authored drive: its expressway circuit is 4.51 km and its local circuit is 2.58 km, sharing the approach and coastal return. NSANE adds song direction to this same world. Yokohama supplies a 3.52 km guided waterfront circuit plus other mapped road corridors. East Port is a finite 170 m block with service alleys, suitable as a scenery workshop rather than a separate complete drive. Keep its kit and factory: `createJourney` uses `createEastPort` for the Coast departure.

Side A groups the two ways into Midnight Coast. Take the left fork for the harbor or the right for the tunnel. Both roads meet on the coastal return. Side B has three starting points in Yokohama. **Early experiments** keeps the shorter drives available for comparison. Changing destinations loads a new drive.

`npm run atlas` regenerates the map assets; `npm run build` does this automatically before bundling. The atlas runs without the game renderer or external map services. Source: `tools/build-drive-atlas.mjs`.

### A lap, a listening stop, and the night kit

On Midnight Coast, **Sit in cockpit** leaves the engine, cassette and cruise under your control. **Start night drive** is the guided start. Blender-authored signs lead through the harbor fork, tunnel, bay reveal, Bay Rest and the return to East Port. You can park anywhere on the clear apron.

**Listen at Bay Rest** starts at Bay 03 with the key off and the ferry already on approach. This option appears only before departure. Use the stop card to change the music, open a window and choose a branch for the next fork. From the marked spot facing the water, **Pull out & cruise** (or **I** to start, then **C**) makes a slow forward turn across the apron and joins the coast road. Steering or either pedal cancels the maneuver. The first trip through East Port from here starts your lap.

The folded map and the owner's manual now carry the current journey, the next landmark, remembered stops and completed circuits. These follow the physical drive. Listening with the engine off can become a note in the road book; music seeking or reloading cannot complete a lap. Trip memory is saved locally without restoring a moving car's position.

The glovebox **Night kit** remembers item homes. Papers can live in the passenger door pocket; a lighter, pipe or fortune ball can occupy the console armrest surface, one at a time. Take an item, choose a place and **Leave here**, or use the physical destination targets. **Q** returns held items to their remembered homes. Closing the glovebox leaves items stored outside it in place. The existing near-hand VR grab/release path supports these destinations as well. Storage fit and capacity are deliberate; the armrest is its existing surface, not a new concealed compartment.

### Cassette wallet and paper memories

Open **Night kit → Cassette wallet** and use it to unfold the vinyl folio. The arrows browse real cassettes; **Load** plays the chosen tape through the current head unit. **Add tapes** accepts multiple local audio files. The browser wallet saves up to eight files and 128 MB; additional playable session tapes are clearly marked. Returning to the drive restores a saved cassette paused. NSANE's dedicated entry starts with its authored cassette. **Keep this mix** writes the current visual preset and place onto that cassette's J-card.

Parking and listening to audible music for three seconds keeps a listening receipt with the actual place, local date, weather and cassette or radio station. Changing tapes at a stop preserves both records. A schematic postcard remembers the place and its music; its reverse carries the real visit notes. Completed Coast trips also become drive records. Old records without weather or music say so. Use the receipts and postcards to read, flip and browse those memories, then leave them in the existing paper pocket. The collection keeps 32 recent paper records; removing a saved tape retains its listening records.

Audio files live in this browser's IndexedDB; small J-card and trip records use localStorage. Original file identity follows its audio bytes so duplicate imports reuse the card. The live Blender-authored props are in `public/props/night-memory-kit.glb`, with source under `authoring/night-memory/`; printed artwork remains canvas code. New prints use half dimensions on mobile/Quest and prepare their materials before entry. Run `npm run test:memories`, `npm run test:wallet:browser` and `npm run test:keepsakes:browser` for persistence, actual playback and physical controls.

Source: `coastJourney.js`, `coastRituals.js`, `coastWayfindingPlan.js`, `coastWayfinding.js`, `cabinStorage.js` and `gloveboxKit.js` under `src/z31/`. Visible road furniture is exported from `authoring/journey/Coast-Wayfinding.blend` with `authoring/author_coast_wayfinding.py` through live Blender. Run `npm run test:coast`, `npm run test:coast:browser` and `npm run test:storage:browser` against the local launcher for this flow. Browser verification does not establish physical headset comfort.

## Rebuilt Anniversary car performance

Select **1984 Anniversary · rebuilt** in the launcher. The full-detail player cockpit uses the same authored GLB at every driving distance. Journey and East Port select Blender-authored high, middle and far scenery meshes, with shared material batches and per-camera culling. The garage lazily loads reduced car meshes beyond 14 m and 30 m, and restores full detail for close views and cabin inspection.

Startup prepares the actual scene, mirror, rain, windshield and post attachments with concurrent shader links, then enables Drive after the scene is complete. A scoped Three r185 cache fix prevents material warmup from being discarded when switching lighting layers. Rendering effects and cockpit geometry keep their existing quality.

Measured before/after load times, frame rates, method and limits are in [the performance report](evidence/performance-pass-report.md). Raw intervals and matching screenshots live alongside it. Reproduce with `npm run test:performance`, `npm run test:performance:browser` and `npm run test:car:lod`. Add `&lod=off` to a drive URL to compare full scenery geometry; the batching and startup improvements remain active.

## Yokohama Waterfront

[Kaigan-dori](http://127.0.0.1:5196/?scene=yokohama&car=master&start=kaigan-dori) starts near the shops, 2.63 km along the driving line. The same loop is available from the waterfront and International Bridge. Along the way, look for bilingual signs at mapped junctions, umbrella walkers, record shops, diners and vending machines. Try setting the rain to zero to see the umbrellas close. Signals on the guided approach stay green.

Choose **Yokohama** in the launcher or run `node launch.mjs --yokohama`. **Start night drive** engages cruise. The pedals and steering take over manually. **Route map ↗** opens a north-up map of the circuit. [Open the local drive](http://127.0.0.1:5196/?scene=yokohama)

The 3.52 km mapped circuit follows Minatomirai-odori, Keyaki-dori and Kokusai-odori across the International Bridge into Shinko. It returns via Kaigan-dori, Bankokubashi-dori, Honcho-dori and Kitanaka Bridge. The road centerlines, coast, building footprints and landmark positions come from the bundled OpenStreetMap extract. Cruise follows a smoothed left-hand driving line. Lighting, facades and heights missing from the data are stylized.

**Start at International Bridge** places the car on Kokusai-odori just before the crossing. Start the drive, then look to the right as the road bends. On desktop, hold the right mouse button and drag right. The two carriageways follow their mapped alignments. Their open blue-and-white rails frame the channel, where ripples break up the reflections of Cosmo Clock’s rim and cabin lights. The scene uses an illustrative deck profile above the flat surrounding terrain. [Drive the bridge approach](http://127.0.0.1:5196/?scene=yokohama&start=international-bridge)

The bridge shortcut in the launcher keeps your selected cockpit. The controls fade after you start. Press **Tab** to bring them back. Listen for the separate front and rear axle sounds at each end of the bridge and for passing traffic on the opposite span. The four-speed automatic responds to throttle and road grade. The illuminated Cosmo Clock shows your device time.

The evening skyline uses 454 buildings and parts adapted from [Yokohama City’s FY2024 PLATEAU model](public/yokohama/credits.html). The street trees use 395 mapped OpenStreetMap locations. The night finishes, traffic and audio are illustrative.

World geometry and driving logic live in `src/z31/yokohama/`. See the [geography and rebuild notes](tools/yokohama/README.md) for the road, building and tree importers. Regenerate the launcher map with `python tools/yokohama/render-preview.py` and Pillow. Run `npm run test:yokohama` for circuit checks. With a production build running locally, use `npm run test:yokohama:browser` for the launcher and drive, `npm run test:yokohama:bridge:browser` for water reflections through the original windows and `npm run test:yokohama:night` for the rebuilt cockpit crossing and audio events. [Map data © OpenStreetMap contributors](https://www.openstreetmap.org/copyright)

## Full Z31 on standalone Quest · 31 October 2026

Quest Browser automatically selects a standalone performance profile for the
full game. Rain, collision splashes, wet pavement, both eye reflections, the
cockpit, music, MilkDrop, DMT canopy and unfolding architecture remain available.
It renders at 0.70 XR scale with maximum fixed foveation and requests 72 Hz when
supported. This request is a target, not a measured frame rate.

The profile bypasses cinema post-processing and uses the windshield water's
reflective fallback. It budgets 1,200 rain drops, 192 windshield beads, a
192×108 MilkDrop canvas at 10 Hz, quarter-resolution alternating eye reflections
every eighth frame and a 128×32 rear mirror every twelfth XR frame. Rain keeps
the existing 256×256 collision-height map and hide list. Coarse DMT shapes remain;
fine engraving and surface relief stay off. PC browsers and Quest Link retain
their desktop profile. Budget definitions live in `src/platform/questProfile.js`.

With USB debugging authorized, open **Launch Midnight Z31.cmd**, select **Full Z31** under **Connect Quest**, and connect, or:

```sh
npm run build
npm run quest:full
# If this tab was already open from an earlier build:
node tools/quest/full.mjs reload
# On the Quest: http://localhost:5196/?scene=journey&quest=1
# Keep Quest Browser foregrounded, sit facing forward, then Enter VR.
node tools/quest/full.mjs sample
```

The full connector uses port 5196; XR Lite continues to use 5197. It starts/reuses
the built full-game server, restores USB forwarding, and only debugs the matching
full-game localhost page. The launcher rebuilds before connecting. Re-enter VR
after a rebuild/reload. USB carries files and debugging; the standalone GPU
renders the experience. `?quest=0` provides a baseline and `?post=1` explicitly
restores the post stack for comparisons. These switches survive scene selection.

`npm run test:quest:profile` checks profile routing; `npm run test:quest:full`
checks the built full scene in desktop stereo emulation, including both
reflections, a populated rain height map and DMT transitions. Results are in
`evidence/quest-full-browser.json`. Raw physical captures stay local in ignored
`evidence/quest-full/`. Browser callback cadence is not GPU or compositor timing.
The initial physical headset baseline was about 9.7 rendered callbacks/s in a
six-second parked VR sample. A subsequent live run exposed repeated shader
linking when the mono mirrors and stereo beauty draw shared a Three r185 render
context. `cameraPipelineCache.js` separates their camera-layout pass caches. The
fix was applied live without requiring a reload, then included in the build.
The headset measured **64.3 callbacks/s** over six seconds afterward (rain on,
music/DMT off). A separate six-second trace recorded **zero shader links** and
mirror draws no longer than 5.3 ms, compared with a 6.6-second mirror stall before
the fix. The stereo regression test also requires zero links across 40 warmed
frames containing mirror updates. These are short samples at differing head
poses, not a fixed-condition speedup ratio, compositor timing or sustained 72 FPS
claim. See `evidence/quest-full-performance.json`.

XR scale and fixed foveation use the [Three.js XRManager API](https://threejs.org/docs/pages/XRManager.html).

## Recorded engine audio · 31 October 2026

Ignition plays a recorded starter, then fades into an idle loop. Engine RPM
changes playback pitch and blends into a second recorded rev loop; load and
open windows change level and cabin filtering. The three local WAVs total
405 KB and load with the first audio gesture. Weather, tape and music analysis
keep their existing routing. If a sample fails to load, the synthesized engine
continues; a cancelled ignition cannot trigger a late starter.

The source is **Bruh DoIt's modified 300ZX Z32**, licensed **CC BY 3.0** and
verified against the creator's original YouTube description. It is an
approximation for this Z31. **Settings → Engine audio credits & previews**
links to the attribution and individual playback controls. Provenance and
excerpt timestamps are in `public/audio/engine/sources.json`.

Checks: `npm run test:engine-audio` renders actual Web Audio and exercises
ignition, restart, mute, async loading and fallback in the app. The rendered
listening sample is `evidence/engine-audio-preview.wav`; subjective speaker
and headset balance still needs a listening check. To rebuild the excerpts,
download the licensed source separately and run
`node tools/prepare-engine-audio.mjs path/to/source.opus`.

## Spatial atmosphere and NSANE pace · 31 October 2026

**Settings → Light and architecture** controls local illuminated mist and
facade layers. **G** unfolds filled fractal surfaces from the pavement and sky,
surrounding the car with nested folds and interlocking life circles. Driving
through dissolves the material around the cabin and leaves a fading wake.
The surfaces reuse live MilkDrop; driving and head movement reveal stereo depth.
Original building batches remain intact behind the layers.
Satin materials and distance-faded relief keep small highlights calmer at speed.
The mist approximates local scattering with two bounded instanced draws; it does
not add volumetric shadows. Both systems retain distance/Reduced-effects budgets
and stay outside the rain collision height texture.

NSANE uses authored 74–95 km/h passage targets instead of the generic tempo
mapping, with a faster route pace that retains curvature/braking/collision
preview. The real local playback check reached about 90 km/h over a continuous
60-second segment. Desktop starts with restrained peripheral speed blur; the
dashboard remains sharp and blur switches off in XR. The song's settings are
session-only. **Follow this song's direction** controls its authored treatment.

See [spatial atmosphere](docs/techniques/spatial-atmosphere.md) for the design,
budgets, tests and phasing 3D forms. Physical-headset frame
time and subjective comfort still need a native check.

## MilkDrop library and road speed · 30 October 2026

MilkDrop now offers **102 presets**: the Butterchurn standard pack and the
original Tunnel and Kaleidoscope choices. Settings lists the credited names;
Previous / Next, **[ / ]**, and the cabin switches cycle the entire library.
The display shows the current position in the library. Auto continues its
32-second crossfades. Preset shader data still loads only when music starts;
the existing shared canvas and quality budgets are unchanged.

Driving now preserves elapsed time down to 4 fps, with collision and route
guidance checked in steps of at most 50 ms. Previously, frames longer than
50 ms slowed the car's movement while the dashboard continued to show its
ordinary speed. Returning from a hidden tab resets the clock rather than
catching up suspended time.

Midnight Coast has metre-spaced road studs and roadside delineators to make
nearby scenery pass visibly on the expressway. They remain fixed to the road,
including curves and elevation, and use one bounded instanced draw with a
distance fade. Reduced effects shortens their range. The seated camera and
headset tracking remain unchanged. Curb mist now approaches the car with the
road instead of flowing away from a forward-moving car.

Checks: `npm test`, `npm run test:speed`, `npm run build`, then
`node tests/speed-browser.mjs` and `npm run test:milkdrop` against the local
launcher server. The speed browser check compares actual distance with dashboard
speed while throttling app frames to about 12 fps.
Long stalls retain a 250 ms catch-up cap. Normal rainy stereo rendering and
tracked seat calibration pass. Entering XR after disabling rain once exposed a
windshield-pass render-list error. It no longer reproduces (24 November 2026:
journey, original alley and East Port, plus the speed check run with rain left
off); `npm run test:xr:rain-off` guards that path in IWER emulation.

## Music-driven Echo pulses · 30 October 2026

**Settings → Echo City → Music pulses** toggles automatic traveling echoes from
musical hits and changes on tape, synth or radio. **Music pulse intensity** scales
their strength (0–2×); **Music pulse threshold** sets the minimum music energy
(0–1). Higher thresholds reserve pulses for louder passages. These controls save
per browser and are also available through the cabin's TUNE / − / + controls.
Send / E still sends a manual pulse with automatic pulses off or intensity at zero.
Echo music brightness adjusts the continuous window weave independently.

## Radial Echo and DMT vision · 30 October 2026

**E** sends a spherical light pulse from the car's current route position and
road elevation. It travels across wet pavement, climbs architecture, and reaches
the auroras and celestial canopy. Driving away leaves the pulse at its emission
point. Settings → Echo City adjusts its physical speed (24–180 m/s), reach,
duration and optional reflection lead. Musical cues leave enough time for the
three retained waves to reach distant scenery. Earlier saved tuning is migrated.

The open sky now has broader folded auroras, flowing filaments, braided nebulae
and sparse stars. **G** or the **DMT vision** checkbox enables slowly flowing
geometric lattices and iridescent contours on the sky, road and buildings.
Settings → DMT vision adjusts intensity; the mode starts off. It works without
music and independently of Echo. All patterns stay in the environment frame.

Balanced adds one canopy draw to the existing aurora draw, with no extra render
target or post pass. Reduced effects omits the canopy and shortens pulse reach.
Tunnel cover fades the sky, and all sky geometry remains outside the rain height
pass. Checks: `npm run test:vision` against a local preview (override
`NIGHT_DRIVE_URL` as needed), `npm test`, and `npm run build`.

## Living sky and skyline · 30 October 2026

Midnight Coast's open stretches now have four narrow sky ribbons. Bass bends
their shape, melody carries slow currents, Echo phrases travel along them, and
MilkDrop supplies color from its existing retained canvas. Settings → Open sky
controls their visibility and brightness. Tunnel cover smoothly fades them away.
The journey's city and cabin beat surges are softer, with less bloom and exposure
lift, so musical motion retains contrast through the bright streets.

The authored background buildings also respond: nearby windows keep more musical
detail, while distant towers follow slower, softer washes. Spectrum buildings,
Echo City and MilkDrop retain their own switches. The ribbons use one draw;
skyline reactions reuse the existing meshes. Neither adds a render target or post
pass. Low effects reduces range and spectrum updates. The sky is excluded from
the rain collision height texture, and all motion stays in the world frame.

Focused checks: `node --test tests/sky-ribbons.test.mjs tests/skyline-reactions.test.mjs`
and `node tests/living-sky-browser.mjs` against the local production preview.

## Loading and playback

Vivaldi's audio cutoff was traced to the sea layer's fixed 420 Hz lowpass:
it emitted nonfinite samples while the cassette and context continued running.
Fading that layer in contaminated the shared music/engine/rain output. The sea
loop is now filtered once during generation, removing that live filter from
the graph. `node tests/audio-filter-stability.mjs` checks continuous finite
output without filter warnings or context recovery.

MilkDrop has **Previous / Next** buttons in the desktop controls and **◀ MILK /
MILK ▶** switches in the cabin. **[ / ]** cycles backward / forward while driving,
including with the controls hidden. Selection wraps across the full
presets and saves per browser; **Settings → MilkDrop → Auto** resumes timed
crossfades. A preset can be selected before starting the tape.

The shared audio graph now retries browser suspension/interruption while the
page is visible and recovers on focus or a fresh input gesture. This restores
the music, engine and rain together without restarting the cassette. Recovery
attempts are visible in the audio diagnostics.

Desktop shaders now link in parallel, as the stereo variants already do. The
loading status stays visible until the initial shaders finish; a startup failure
shows its error instead of leaving an inert Start button. The original alley
uses its HDR environment directly, and Midnight Coast loads its scenery alongside
East Port. Facade placement indexes nearby triangles once, preserving the same
window positions without repeatedly decoding the whole city. The local server
streams requested audio/model/video byte ranges and reuses unchanged assets
through HTTP cache validators.

`node tests/audio-continuity.mjs` checks 50 seconds of actual cassette playback
while driving, including manual and automatic MilkDrop preset changes, final
speaker-mix signal, and recovery from a deliberate browser audio suspension.
`node --test tests/local-server.test.mjs` checks ranges, cache reuse and the local
asset routes.
These browser checks measure playback and graphics behavior; headset output
routing still needs a physical listening check.

Local project: `C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31` (previously `C:\Users\fillt\source\repos\threejs-conference-z31`). Work is committed on the local `z31` branch.

Open **http://127.0.0.1:5196/** on Toast in Chrome, or choose **Original Alley** in **Launch Midnight Z31.cmd**. With Steam Link connected and SteamVR ready, sit facing forward and click **Enter VR**. A/X recenters; B/Y parks; trigger rays operate the cockpit; thumbsticks control throttle and steering. Entry starts parked. One unit is one meter. The earlier procedural prototype remains at **http://127.0.0.1:5195/**.

Press **I** for ignition, **P** for cassette play/pause, **L** for lights, **V** for wipers, **C** for cruise and **Space** to park; **W/S** or the arrows drive, **A/D** steer, or left-drag the wheel rim. In VR, squeeze grip on the rim to steer with your hands. Every switch, knob, vent, door, visor, T-top and display in the cabin works; see the 16 October entry in HISTORY.md. Use **Reduced effects** if needed. `?post=0` bypasses the cinematic pipeline; `?scene=procedural` selects the earlier procedural street. `?pipeline=1` is the minimal stereo diagnostic. `?xrtest=1` installs the explicitly gated IWER emulator and framebuffer adapter and must not be used for a native headset session.

## Dashboard, hands and effect tuning · 26 October 2026

The MilkDrop screen and compact music controls now share a passenger-fascia
mount, clear of the factory gauges and center/right vents. The driver's vent
and switch pod sit within the dash edge. MilkDrop uses opaque depth-tested
surfaces and copies completed visualizer frames to a retained canvas, preventing
bezel sorting and cleared WebGL backbuffers from blanking it at oblique angles.

**Settings → Echo City** exposes Balanced, Slow dream and Electric presets,
brightness, music brightness, reflection lead, wave speed, persistence, reach,
color, automatic musical cues and cue sensitivity. All values save per browser.
**Reset Echo City** restores just that section; double-click resets a slider.
In the cabin, **TUNE →** selects a parameter and **− / +** adjusts it. The first
parameter cycles presets. These switches use the same mouse/controller/hand
targets as the rest of the cockpit.

WebXR sessions request optional `hand-tracking`. In a runtime that supplies hand
joints, open the hand first, then pinch to select a ray target or nearby switch.
Pinch the wheel rim and move the hand around it to steer; open to release.
Use Cruise and the selector's Park position for hand-only driving; free hands
do not provide analog throttle/brake or controller haptics. Losing tracking
releases a held wheel and parks if no other hand is holding it. Native support
depends on the browser/runtime, especially when using a PC streaming path.

**Settings → Bloom and look → Speed motion blur** is optional and starts off.
Its strength follows vehicle speed, with depth masking to keep nearby cockpit
surfaces sharp. Five current-frame TSL taps reuse the city color/depth pass;
scenes without that post stack lazily create a reduced-resolution pass (scale in
`performanceProfile`, 0.75 normally / 0.5 mobile and Low). It switches off in VR
and resumes the saved preference on exit; no head-pose history is used.

Focused checks: `node --test tests/cockpit-refinement.test.mjs` and
`node tests/cockpit-refinement-browser.mjs`. Browser evidence is in
`evidence/cockpit-refinement-tests.json`. Emulation checks gestures and stereo;
physical headset hand reach, tracking quality and comfort still need a native run.

## Midnight Coast journey · 26 October 2026

Open **http://127.0.0.1:5196/?scene=journey**, choose **Midnight Coast journey**
in the City selector, or choose **Midnight Coast** in **Launch Midnight Z31.cmd**. Start night
drive engages the existing cruise controls. The expressway tour is 4.51 km;
the local harbor loop is 2.58 km. Both return continuously to East Port without
an end-of-alley fade or reposition.

Choose **Expressway and coast**, **Local harbor streets**, or **Alternate each
lap** below the cockpit controls. **J** and the physical **ROUTE** switch on the
passenger dash cycle the same saved preference. A change is applied at the next
fork; choosing while on a branch does not move the car. Manual steering can
choose either road and takes over from cruise immediately. Re-engaging cruise
on a branch follows that road to the shared return. Manual W/S, A/D, controller
steering, ignition, Space parking and headset recentering retain their behavior.

The longer drive has real ramps to a 12 m deck, an amber enclosed tunnel,
layered inland skyline, a coastal return, harbor cranes/ships and **Bay Rest**,
a connected overlook apron where you can pull over. Overhead signs mark the
harbor/expressway fork. Road limits and curvature preview govern cruise (up to
75 km/h on the expressway, lower on ramps and local streets). Highway traffic
is not enabled in this scene; the earlier experimental alley traffic controller
assumes a single alley lane. The original scenes remain in the selector.

The route authority is `src/z31/journeyLayout.js`: sampled road elevation,
width, cover, route choices and spatial collision buckets. `journeyGuide.js`
follows that route with the real bicycle model and collision gate. The moving
world includes the current road height/pitch while the seated camera and tracked
headset transform remain unchanged. Wet road reflections reuse one local tangent
plane and the existing staggered eye targets; this is an approximation across
long curved or graded surfaces, not a separate reflection pass per road segment.
Tunnel roofs join the existing collision height texture; rain audio softens under
cover. The journey starts with automatic climate control for a clear windshield.

Blender authoring: `authoring/author_midnight_journey.py` creates a separate
**Midnight Coast / journey** scene and exports `public/journey/` in spatial
material batches. Editable project: `authoring/journey/Midnight-Coast.blend`.
The original open Blender file is preserved; export saves a separate copy.
`authoring/journey/route-layout.json` is generated from the same runtime layout.
See `authoring/journey/README.txt` for reproduction and preview cameras.
Scenery adds 176,992 triangles in 94 authored material/spatial batches before
visibility culling. Distant scenery updates at 5 Hz; Low effects reduces its
radius and keeps the existing rain/reflection/bloom budget. No new full-screen
post pass or per-rain-drop CPU raycast was introduced. New scenery geometry is
original; East Port retains its attributed CC0 materials.

Validation: `npm test`, `npm run build`, and `npm run test:journey`. Browser
captures and GPU/controller results are in `evidence/journey-*`. Full physics
laps and route changes have deterministic coverage. IWER checks stereo and
controller actions; native headset frame time and comfort still require a
physical headset run.
## East Port driving scene · 24 October 2026

Open **http://127.0.0.1:5196/?scene=east-port**, choose **East Port** in **Launch Midnight Z31.cmd**,
or choose **City → East Port** in the cockpit overlay. **Start night drive** follows
the street; **I** starts the ignition for manual **W/S, A/D** or arrow-key driving.
**Space** parks. The existing controller and VR entry controls are retained.
The original alley remains the default and is available in the same City selector.

East Port uses the actual Blender street-corner kit: East Port mart, After Hours
noodle bar, Kasette Electronics, apartments, balconies, service props and skyline.
Three blocks on each side make a 170 m street with six service-alley entrances.
The original 873 exported objects are reduced to 22 material batches and 81,141
triangles per kit (about 5.7 MB). Six placements use instancing, totaling 486,846
city triangles. Original/CC0 assets are under `public/east-port/`; exact Poly Haven
sources, authors and resolutions are in its `asset-manifest.json`.

`src/z31/eastPortLayout.js` is the common placement/collision plan. It rasterizes
the street, alleys and 245 authored low-obstacle bounds per kit once at startup,
then uses the existing footprint collision and cruise controller. Optional traffic
uses the main-street-only version so it does not veer into side alleys. The moving
city frame preserves the seated cockpit and headset transforms.

Rain reuses the 256² height texture, 750 GPU drops and frame-skipping policy.
Wet pavement reuses projective planar reflections, including the existing
staggered per-eye targets in XR. Explicit neon-source positions support cabin
light from instanced signs; material semantic tags support Echo City and music.
Three unshadowed nearby sign lights update at 10 Hz. No additional full-screen
pass or per-frame mesh collision work was added.

Export from the open Blender preview with `authoring/export_east_port_runtime.py`.
The script evaluates copies, simplifies small geometry and lettering, resizes
runtime texture copies and exports only the temporary runtime scene; it preserves
the original editable preview. Rebuild with `npm run build` after export.
Run `npm test` and `npm run test:east-port`; browser evidence is recorded in
`evidence/east-port-tests.json`. Physical-headset frame rate and comfort remain
unverified; browser emulator results are not a native headset measurement.

## Original alley scene and effects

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

## Echo City and MilkDrop · 24 October 2026

Echo City and MilkDrop start enabled and remember their switches in this browser.
Play the tape or radio with the ignition on. Echo City's lower facades now weave
the stereo's sixteen real FFT bands: bass broadens the glow, mids move ribbons,
and treble sharpens fine threads. Energy rises, spectral changes and live onsets
send recorded phrases without waiting for BPM analysis. A sustained tone does
not invent recurring cues. The light stays within 76 m (51 m in Low effects),
with a tiny spectrum texture uploaded at most 30/15 times per second.

Recorded phrases forecast the car's travel during their delayed arrival, so a
cruising driver no longer overtakes the old fixed 14 m cue. **E** still sends a
silent manual demonstration. Its wet reflection leads the recorded facade wave
by 1.2 seconds; the continuous spectral weave responds immediately. Phrase
history remains bounded to three events. Echo adds no geometry or render pass.

The passenger dash now has a labeled **MILKDROP** display, with two suspended
street screens sharing its texture. This is the real **Butterchurn 2.6.7**
MilkDrop preset engine, connected to the existing head-unit music bus; engine,
rain and fan audio do not enter its analysis. Settings offers the full standard
pack alongside Aurora, Tunnel and Kaleidoscope, or Auto with a 2.4-second crossfade every 32 seconds. The cabin's
**MILK** controller switch and desktop MilkDrop switch toggle the same saved
setting. Settings also controls Echo music brightness and MilkDrop brightness. Pausing, muting, zero volume, or
disabling music visuals stops feedback rendering.

The engine and preset data load when music first becomes audible.
Its private WebGL2 feedback canvas runs at 384×216 / 24 Hz, or 256×144 / 12 Hz
in Low effects and on mobile. It adds no full-screen pass to Three's post stack;
Butterchurn does own internal feedback render targets. The complete display
group is excluded from the rain height pass. Existing wet-ground reflections
include the street displays. MIT notices are in `public/notices/`.

Code: `src/z31/echoCity.js`, `echoTimeline.js`, `milkdrop.js`, and `audio.js`.
Validation: `npm test`, `npm run build`, `npm run test:echo`, and
`npm run test:echo:drive`, and `npm run test:milkdrop`. The driving check uses the actual seated camera with
the cockpit visible, reads GPU pixels at 55 km/h, reads genuine MilkDrop output,
and compares rain height textures. Physical headset performance remains untested.

### Original Echo City prototype · 23 October 2026

Click **Send echo · E** below Vibe mode, or press **E** while parked. In Balanced
effects, a cyan/violet phrase appears in the wet road reflection before the
matching facade light reaches the real buildings **1.2 seconds later**. The
cue is projected 14 m beyond the bonnet so both layers are visible from the
seat. It remembers that cue's route position, heading and steering bend as the
city moves past. This first slice records cues, rather than a full driving-trail
replay. **Echo City** turns it off; the original prototype defaulted off. `?echo=1` starts
with a manual cue. Echo does not start the engine or music.

In the original prototype, the playing local tape sent phrases at eight-beat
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

Choose **Under the surface** in **Launch Midnight Z31.cmd** for the live Materials Lab, or double-click **Z31 Materials Guide.html** for its portable, self-contained copy. The game control bar also links to Materials guide. The portable HTML contains its renderer, cockpit model, procedural textures, styles and MIT notices; it needs no server, external assets or install. Use Chrome/Edge with working hardware WebGL2.

The lab reuses the actual cockpit/model/material code, with five close-ups (dash vinyl, wheel leather, seat seams, controls and gauge glass), a movable/sweeping light, individual surface-effect toggles, a plain comparison and restore/reset buttons. Its brighter inspection lighting is separate from the game night scene. It explains normal/bump versus displacement and explicitly states that the cockpit has no displacement. AO is a small authored seat-seam map, not full-scene screen-space AO; glass is a faint reflecting transparent cover without refraction.

Locally authored 512-square maps separate fine-grain dash vinyl, soft leather and molded plastic. Pigment maps contain small color variation, normal maps affect lighting, and roughness maps vary the sheen. Grain uses nominal metric UV scale; factory dimensions were not measured. Sewn seat creases combine a normal map with subtle seam contact AO. Bright trim and the gold Z use metallic materials; pale printed switch caps are nonmetallic plastic. No external texture assets or reference-photo pixels were added. See evidence/material-provenance.json for nominal scales, map budget and remaining approximations.

The display refresh now skips unchanged visible values. The full-resolution 1536x640 dash uses a CPU-backed canvas to avoid repeated accelerated-canvas uploads; tape and ancillary displays also refresh on changed content. Speed, RPM, trip, warning lamps and hazards still update. Frame readouts now keep 240 recent frames, include long stalls and reset across XR/profile transitions.

Preserved checkpoint: checkpoints/working-before-materials-pass, including source, build, tests, notices and previous visual evidence. Material/guide evidence: evidence/material-guide-tests.json, display-materials-tests.json, material-provenance.json, material-guide-*.png and materials-final-*.png. Performance investigation and final conditions are documented in evidence/MATERIALS_HANDOFF.md. No native Quest test has been performed on this pass.

## Cinematic night drive · 26 October 2026

Choose **Midnight Coast** in **Launch Midnight Z31.cmd**, or open
**http://127.0.0.1:5196/?scene=journey** after starting the existing local launcher.
The same ignition, cassette, wiper, window, climate and route controls remain
available. The experimental Gaussian dashboard workflow is reserved for a later
phase.

Rain has a separate half-resolution pass that samples scene depth for occlusion.
Reduced-resolution stereo rendering scales each eye's viewport and restores it
after the pass; GPU rain continues to use the collision-height texture for roofs,
the car and road surfaces. The windshield now retains actual swept wiper regions,
trails and rewetting, with an explicit condensation/fog channel and local defrost
clearing. Refined cabin finishes and moving window-light cookies give passing
practical lights more shape across the interior.

A shared weather state connects gusts, rainfall, local mist and wet-road response.
Drained wheel tracks and pooled areas break up the road sheen while reusing the
existing planar reflection budget. Suspension response belongs to the vehicle
body; the seated camera and tracked headset transform remain unchanged. Reduced
effects and distance fades limit the additional work.

The locally synthesized soundscape layers engine load and coast, tire hiss and
puddle transients, wiper and switch sounds, roof/glass rain impacts, passing
exterior events and tunnel acoustics. Existing cassette/radio routing is retained.
The personal cassette remains outside `dist` and Git: the existing `serve.mjs`
loopback route serves `/local-tape.mp3` from the local sidecar directory.

Midnight Coast adds a few scripted scenic encounters: opposing delivery vehicles
with lights and rain-gated spray, a warm-window elevated train, a moving harbor
ferry with navigation lights, a breakwater beacon and a late-shift silhouette at
Bay Rest. They do not participate in traffic collision or change the drivable
route. Harbor water gains animated normal and roughness detail without a new
render target. New scenic/weather layers are excluded from rain-height capture;
visibility and Reduced-effects budgets keep their cost local.

Validate with `npm test`, `npm run build`, `npm run test:cinematic`, and
`npm run test:journey` (the journey browser check). Browser/emulated stereo
results and captures are retained under `evidence/`; native headset frame time,
comfort and audio still require a physical headset run.
