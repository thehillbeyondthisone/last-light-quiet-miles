# HISTORY

Running log of recent changes. Newest first. Detailed write-ups live in the linked handoff docs.

## Current state (as of 2026-10-11)
- Active revision: **driver-fidelity-1**. Game at http://127.0.0.1:5196/ (`Play Z31 Upstream.cmd` / `node launch.mjs`).
- Git: still on detached upstream HEAD `8cc2059` (ektogamat/threejs-conference). **All Z31 work is uncommitted.** Rollback points are folder copies in `checkpoints/`.
- Not yet tested in a physical Quest 3 since the procedural 5196 build (city, interior, materials and driver-fidelity passes are all headset-unverified).

## 2026-10-11
- Added this HISTORY.md (no code changes).

## 2026-10-07 — Driver-view fidelity pass + relocation
- Project moved to `C:\Users\fillt\source\repos\threejs-conference-z31` (see `evidence/relocation/RELOCATION.md`).
- Blender-authored major cockpit geometry (8 meshes, ~15.2k tris) in `authoring/`, exported to `src/z31/authored/driverGeometry.json`, merged by material at startup.
- Curved padded dash, deep cluster cowl, reshaped wheel/hub/switch pods, molded console; center round units corrected to accel/MPG + compass instruments with rectangular vents; HVAC and cassette detail.
- Aux dial needle moved to a transform-driven mesh (no per-frame canvas repaint).
- Perf (emulated stereo 1280x720): parked p95 22.6 -> ~18 ms; moving p95 ~18 ms, unchanged.
- Checkpoint: `checkpoints/working-before-driver-fidelity`. Details: `FIDELITY_HANDOFF.md`.

## 2026-10-06 — Materials lab + guide
- Authored 512² vinyl/leather/plastic maps, seat-seam AO, metallic trim; Materials Lab (`materials.html`) and portable `Z31 Materials Guide.html`.
- Dash/tape displays skip unchanged repaints. Checkpoint: `checkpoints/working-before-materials-pass`. Details: `evidence/MATERIALS_HANDOFF.md`.

## 2026-10-06 — Interior refinement
- Reference-based cluster hood, digital dash artwork, wheel, HVAC/cassette stack, tunnel, door inserts; preset/wheel audio mappings.
- Checkpoint: `checkpoints/working-before-interior-refinement`. Details: `evidence/INTERIOR_HANDOFF.md`.

## 2026-10-05/06 — Original-city adaptation
- Z31 cockpit placed into the upstream Threejs-Punk city GLB with rain, wet ground, cached shadows, bloom/Neon Noir grade, per-eye planar reflections in XR.
- Fixed black pavement (smoothstep bounds / zero-length normalize in `rainRipples.js`).
- Local NSANE (REDUX) cassette via loopback `/local-tape.mp3`.
- Checkpoint: `checkpoints/working-before-city-adaptation`. Details: `evidence/HANDOFF.md`, `Z31_README.md`.

## Open items
- Physical Quest 3 session (fit, readability, controller feel, frame rate, audio).
- Commit work to a local branch.
- Seats/doors/pillars, factory lettering, control proportions still approximate.
- Route is a finite 40 m mirrored alley loop; no steering-following road, physics or collision.
- Large-bundle build warning; first-load shader hitches on XR entry.
- City/pavement/video asset redistribution rights unresolved (local-only).
