# NSANE (REDUX) / night drive

Double-click **Play NSANE Night Drive.cmd**, then press **Start night drive**.
The button starts the car, cruise and the selected cassette together. The first
authored song profile is dark and propulsive: an industrial departure leading
onto the continuous Midnight Coast expressway, with the car and music carrying
the drive.

The launcher opens [the local NSANE drive](http://127.0.0.1:5196/?drive=nsane).
From a terminal, use `node launch.mjs --nsane`; add `--no-browser` to start the
server without opening a window. Run `npm run build` first after source changes.
The existing launchers retain their original scenes and behavior.

The route continues without an end-of-alley reset. Steering takes over route
guidance while speed cruise remains engaged; pedals cancel speed cruise.
Switch Cruise off and on to resume guidance. **Space** parks, **P** pauses
or resumes the tape, and **Tab** shows or hides the controls. The authored profile
is selected by `?drive=nsane`; an explicit `scene` parameter still selects that
scene.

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

Verification: `npm test`, `npm run build`, then `npm run test:nsane` against the
local server. The browser check covers real playback, media-clock continuity,
chapter seeks, pause/resume, treatment restoration and replacement audio.
Measurements are in `evidence/nsane-reference-analysis.json`; browser results
are written to `evidence/nsane-drive-tests.json`.
