# NSANE (REDUX) / night drive

Open **Launch Midnight Z31.cmd**, choose **NSANE (REDUX)**, and **Enter the night**, then press **Start night drive** in the cockpit.
The button starts the car, cruise and the selected cassette together. The first
authored song profile is dark and propulsive: an industrial departure leading
onto the continuous Midnight Coast expressway, with the car and music carrying
the drive.

The launcher opens [the local NSANE drive](http://127.0.0.1:5196/?drive=nsane).
From a terminal, use `node launch.mjs --nsane`; add `--no-browser` to start the
server without opening a window. It rebuilds the current source before opening.
All drive presets, Materials Lab and Quest connectors share the unified launcher.

The route continues without an end-of-alley reset. Steering takes over route
guidance while speed cruise remains engaged; pedals cancel speed cruise.
Switch Cruise off and on to resume guidance. **Space** parks, **P** pauses
or resumes the tape, and **Tab** shows or hides the controls. The authored profile
is selected by `?drive=nsane`; an explicit `scene` parameter still selects that
scene.

## End of side A

Repeat starts off on this drive. At the natural end of the recording the deck clicks once and rewinds. The rain builds back up around the engine. Cruise follows the road until you take over. Only crossing the real finish counts as a completed lap. **P** starts the tape again, including when the engine is off. Switch repeat on at the stereo to loop the song instead.

The expressway tunnel darkens the cabin and brings up the engine reflections. Light returns as the roof opens, wherever you are in the song. Follow the painted arrows at the fork and use **J** to choose the guided branch. **Space** parks. Use **I** to switch off a warm engine and listen for the metal cooling. The clock and stereo can stay lit on accessory power.

For a quiet start choose **Listen at Bay Rest** on the title screen. **B** opens the glovebox, **X** opens After hours and **Z** clears its effects. [The cockpit guide](Z31_README.md#after-hours) covers the mixtape, listening slips and Last Ferry on 90.1 FM.

## Local cassette

The selected source is `C:\Users\thisi\Music\SLOPGOTT\nsane-redux [usesuno.com].mp3`.
The existing `local-audio/nsane-redux.mp3` was verified to match it byte for byte
(5,902,158 bytes; SHA-256
`16D7B90207DC4B0D7FC5C96645744F1A70705B974293F0481D6DBB0D04306BB2`).

`serve.mjs` streams that ignored local copy through `/local-tape.mp3`, including
byte-range requests for playback and seeking. The track stays outside `public/`
and the production build; it is not uploaded. Use the launcher or `node serve.mjs`
for this local cassette route. Plain Vite dev does not provide that route.

**Load local tape** remains available for other music. The NSANE profile is an
authored first-song direction, not an automatic scene generator for arbitrary
tracks.

## First song treatment

Local analysis estimates 94.9 BPM over a 237.816-second recording. The cue sheet
uses measured changes in energy at 0:20, 0:56, 2:00, 2:16, 2:40 and 3:40;
these are passage boundaries, not automatic genre or verse/chorus recognition.
Lighting, visibility and light-rain targets blend over several seconds. Pause
holds the musical treatment; seeking and repeat follow the actual media clock.
Road geometry remains continuous and follows the existing route, so a musical
cue does not teleport the car or force a tunnel to appear at a fixed timestamp.

Passage targets now range from 74–95 km/h. The song uses an authored pace instead
of the ordinary tempo-to-speed mapping; actual speed follows route curvature,
braking preview and collision clearance. The expressway can reach 90 km/h.
Desktop starts with subtle peripheral speed blur; the dashboard stays sharp and
blur is disabled in VR. Settings → Bloom and look controls its strength.

Settings → Light and architecture controls local illuminated mist and solid
facade-mounted layers that unfold into nested chambers. G adds the evolving DMT
form and material treatment. See [spatial atmosphere](docs/techniques/spatial-atmosphere.md)
for the rendering approach, budgets and next steps toward recursive 3D forms.

The initial mix keeps the factory instruments and stereo visible, with a restrained
Echo/MilkDrop mix across the passenger display, skyline and open-sky ribbons.
This entry uses session-only effect settings and leaves
the browser's saved experimental preferences alone. **Show controls → Follow
this song’s direction** toggles the treatment for comparison. Loading a different
cassette releases this song's cue sheet. Tempo cruise remains a separate control;
manual input always takes over.

Run `npm test` and `npm run build`, then use `npm run test:nsane` against the
local server to check playback, chapter seeks, pause, treatment restoration and replacement audio.
Use `npm run test:side-a` for a full real-time lap with no seek or position override.
It checks the transport stop, the rain during the return, a completed lap,
engine cooling and a parked restart. The desktop tests `test:after-hours:browser`,
`test:after-hours:harbor` and `test:mixtape:browser` cover the other controls.
Measurements are in `evidence/nsane-reference-analysis.json`; browser results
are written to `evidence/nsane-drive-tests.json`.
