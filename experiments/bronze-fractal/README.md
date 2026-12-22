# Bronze recursion: planted sideways corkscrew

Open http://127.0.0.1:5198/experiments/bronze-fractal/ and press Replay curl. The actual drivable asphalt now corkscrews sideways from the wall onto the ceiling and folds into its half-size continuation. Cruise completes a turn in about 28 seconds; W/S accelerate, brake, and reverse, A/D steer, and dragging looks around.

## Three-dimensional road and seamless joins

The road follows a shrinking helix around a tilted axis. Its centreline moves sideways as well as up and forward, and its complete surface frame makes a full turn. The car follows that frame through a real vertical wall and inverted ceiling; this is geometry and vehicle motion, not a camera-roll effect.

Exact analytic position and frame functions make each road end match the next half-size road in position, tangent, normal, width, and curvature. The world and vehicle normalize together at a level boundary. Camera-space tests verify that the image stays continuous across this coordinate change. Signed drive distance, steering, speed, and animation time continue in either direction.

Ten recycled copies bound the rendering cost while the drive can continue through more levels. The same local surface functions generate the asphalt, markings, guides, arches, and axle support.

## Restored fractal environment

Curled bronze Menger scrolls and perforated crowns surround the route. Recursive cells follow an open spiral and turn with its curvature, breaking up flat wall silhouettes. Fine repeats sixteen architectural stations on every highway copy; Light repeats six. Every copy keeps the same structural coverage through a level transition, so the surrounding folds do not disappear when entering the smaller highway.

Fine renders up to 14,160 cube instances across 320 walls and 160 crowns. Light uses 3,600 across 120 walls and 60 crowns. The twelve nearest panels receive finer recursive cavities; the rest retain their solid coarse geometry. Detail selection uses physical distance; shadow casting is capped at the nearest 24 panels within 42 metres. The internal cavities move on the GPU without rewriting instance buffers every frame.

Large travelling swells thicken the bronze walls and fold them toward the carriageway while the crowns lower overhead. The enclosure develops within the first seven seconds, including while parked; the walls remain substantially swollen between peaks. More pronounced cavity rotation, expansion and cell growth animate the nearby mass. Conservative bounds include the GPU deformation, preserving the complete car's clearance on the sideways and inverted road.

A close layer uses the original recursive Menger volumes, built from exactly the same cells as the surrounding bronze structures. Each broad, perforated mass curls from the shoulder across the carriageway and over the car. Rows of cells follow a changing scroll, and parent sections hinge across its width, folding the smaller cavities along with the structure. Travelling swells change the thickness, curl and reach of the whole mass.

The cells bend around a rounded pocket following the actual steered, planted body. Conservative cell bounds also protect the mirrors and overhangs. The structures stay rooted to the road as the car drives into them; they continue folding while parked and freeze with the architectural clock. No tubular or branch geometry is used.

The close pool recycles seven stations within 15 metres in Fine and five within 10 metres in Light. Broad folds alternate between shoulders, exposing their curved silhouettes as they cross the road. Fine preserves two levels of Menger cavities with 400 cells per fold, up to 2,800 cells; Light uses the original first level with 20 per fold, up to 100. They share one instanced draw and add no render pass. Far cells shrink to zero before their slots recycle. The combined outer and close cell count remains below 20,000.

## Keeping the car planted

The corkscrew uses a tilted-axis rotation with a broad enough bend to avoid twisting the road excessively under the wheelbase. A sharper compound yaw/bank profile was rejected because it demanded too much suspension travel.

`surfaceDrive.js` fits the cabin to four road contacts and checks its floor overhang at fifteen points. Nearby queries use the actual 320-row desktop or 192-row mobile pavement triangles, including neighboring recursive segments. The body receives only the minimal clearance correction.

The authored cockpit has no separate exterior tire meshes. Virtual tire contacts sit one millimetre above the rendered road. Bounded independent suspension accommodates noncoplanar contacts on the banked surface, with rigid body anchors reported separately. A dense Fine/Light pose scan measured maximum suspension travel of about 4.04 cm and body lift of about 2.12 cm; minimum floor clearance stayed at 8 mm.

`driveSafety.js` reserves the whole yawed body, its overhangs, mirrors, and a margin before resolving steering. Outward steering slides along the edge and gently unwinds while travel continues. The tests check the heading sweep, actual road triangles, and conservative GPU-deformed fractal bounds against the whole car.

## Controls and performance

- Cruise starts automatically. Pause cruise coasts to rest; Start cruise resumes. W/S or up/down accelerate, brake, and reverse. A/D steer.
- Drag the canvas to look around.
- Freeze fractals pauses architectural animation. The vehicle can continue along the stationary road.
- R or Replay curl explicitly restarts the drive and clock.
- Fine and Light select the budgets above. Off shows an ordinary endless road for comparison.
- Small/touch screens default to Light, lower road tessellation, DPR capped at 1, and no shadows.

The road itself has 4,075 vertices / 4,218 triangles per Fine copy and 2,559 / 2,574 per Light copy. Each copy has three solid road meshes and a merged paint mesh. Fractal coverage is fixed and shared geometry is instanced. No reflection or full-screen passes were added.

## Files

- `foldedRoute.js`: exact sideways helix, tilted-axis frame, width scaling, and neighboring-level probes.
- `surfaceDrive.js`: road-local motion, axle fit, actual triangle support, and body clearance.
- `recursiveSpace.js`: exact child transforms and scale normalization.
- `recursiveHighway.js`: ten recycled copies of the complete road.
- `recursiveMotif.js`: curved asphalt, paint, edge guides, and route-aligned bridges.
- `recursiveLattice.js`: surrounding bronze wall/roof stations and moving recursive cavities.
- `engulfingLattice.js`: deforming Menger volumes, hinged parent sections, and rounded whole-body clearance.
- `mengerCells.js`: shared recursive cell layout and preserved central cavities.
- `main.js`: cockpit, controls, lighting, and surface-following rig.

This remains an isolated study using the existing authored Nissan cockpit; original routes and saved preferences are not involved.

## Run and verify

From the repository root:

```powershell
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5198 --strictPort
node --test experiments/bronze-fractal/drive-safety.test.mjs experiments/bronze-fractal/folded-route.test.mjs experiments/bronze-fractal/surface-drive.test.mjs experiments/bronze-fractal/recursive-space.test.mjs
node --test experiments/bronze-fractal/engulfing-lattice.test.mjs
node experiments/bronze-fractal/corkscrew-drive-browser.mjs
node node_modules/vite/bin/vite.js build --config experiments/bronze-fractal/vite.config.js
npm run build
```

Current browser evidence is `corkscrew-drive-report.json`, `corkscrew-road.png`, `corkscrew-wall.png`, `corkscrew-ceiling.png`, and `corkscrew-mobile.png`. The browser check covers actual road/fractal geometry, tire/floor contact, sideways/ceiling orientation, pavement joins, scenery continuity, forward/reverse travel, controls, and a mobile viewport.

Headless frame intervals do not certify GPU headroom, mobile hardware, or Quest performance. Quest and full game integration remain untested. The separate build is compile-checked, while source preview serves shared cockpit assets from the repository.

Earlier `curved-drive-browser.mjs`, `endless-test.mjs`, `motion-test.mjs`, `test.mjs`, `near-test.mjs`, and their reports/screenshots are historical evidence for earlier versions.
