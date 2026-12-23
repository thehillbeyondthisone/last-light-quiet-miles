# Handover (2026-12-23, public build for GitHub Pages; car draw-call pass)

## Roadmap
Claude Doc "Midnight Z31 — Roadmap to After Hours 1.0": https://claude.ai/artifact/71hyfB8dk4foxuRHaWhfeV
Phase 1 rows: XR rain-off, seat creases, exterior bake (Done); wet paint, Coast lap staging (Not started);
Quest lap measurement (Blocked: needs the physical headset). The doc does not mention the December work.

## This session
- The owner asked where to take the project and how to optimize it. No source, asset or roadmap edits.
- Measured the 20 Dec `dist` build (Journey, `car=master`, RTX 4060, Ryzen 5600X, headless Chrome). Results are
  in `project-truths.md` under "Performance". Scripts were throwaway, in the session scratchpad.
- Car draw-call pass (committed, a0f04f7): click zones no longer drawn, merged rain-height proxies. Files: `masterCabin.js`,
  `masterCockpit.js`, `createCollisionHeight.js`, `master-cabin.test.mjs`. Rain height maps match the old build in six states
  (closed, T-tops off, doors, windows); drawing the click zones or not changes no pixels beyond frame noise. Passed: test:master, test:performance, build, and the
  master readiness, storage (master only), switch panel, glovebox opening and emulated XR browser tests. No real Quest, no moving lap.
- The earlier advice to merge the car's flat-colour materials was mostly wrong; see truths.
- Recommended: (1) local checkpoint commit, (2) cut the master car's draw calls, (3) Coast lap staging,
  (4) traffic. Wet paint moves later (little bonnet is visible from the seat). Owner chose the commit first.

## Public site (23 Dec): LIVE at https://thehillbeyondthisone.github.io/last-light-quiet-miles/
- The owner made the repo public. Pages serves the `gh-pages` branch (built files only, one commit, noreply author).
- `npm run build:pages` -> `dist-pages` (about 66 MB); `npm run test:pages` checks it locally in a subfolder, or the live site with
  `PAGES_URL=<url>`. Both passed: launcher, Coast, Yokohama, East Port, car viewer. Prototype loop not tested.
- To update: build, test, commit the `dist-pages` contents to `gh-pages` from a separate folder (never switch branches in this
  sparse checkout), push with `git -c credential.username=thehillbeyondthisone`. Pushing `z31` alone does not update the site.
- Left out: Original Alley, billboard videos, NSANE recording, user sky painting, atlas, Materials Lab, local tools.
  The alley assets and sky painting are still in the public repo itself (rights unresolved); owner has been told.
## Since the 24 Nov handover (not by this session; read from files, not re-tested)
- 12 to 20 Dec: After hours menu, Bay Rest and Last Ferry radio, mixtape, night menu, launcher, Yokohama
  shopfronts and streets, title theme. See `evidence/AFTER_HOURS.md` and `Z31_README.md`.

## For Codex (shared file and .blend)
- Re-running any builder or refine script wipes that zone's bake; re-bake without `prepare` (see truths).
- Exterior prefixes must stay disjoint from shell's (`ROOF_inner_`, `ROOF_ttop_`): restore_excluded strips them.
- `CLUSTER_live_display_surface` UV0 is reserved for canvas artwork.

## Open issues
- 22 Dec: checkpoint commit on `z31` (pushed 23 Dec) holds all work since 31 Oct (`2c968f6`). Left out and still
  untracked, on this disk only: `authoring/backups`, `experiments/*/build`, `public/breathing-passes` (so
  `breathing-comparison.html` has no data in a fresh clone). Tests were not run for the commit.
  `z31` has `origin/main` as its upstream, so check the target branch before any push.
- Cold load is about 40 s and includes a long freeze in "first frames". Cause not proven (see truths).
- `performanceProfile.adaptiveDpr` does nothing in the Z31 app: `createAdaptiveDprController` is never called.
- `public/breathing-passes` (38.7 MB of comparison videos and stills) is copied into `dist`.
- Exterior bake is subtle in the bright garage and barely visible from the seat. Garage pods are shown raised;
  their bake is self-only, bonnet baked without them.
- Not checked on a physical Quest. `cabinBreathing.js` drops clearcoat on other leather slots (pre-existing).
- Wet paint: streaks need gravity-aligned UVs; neither UV set is (packed islands rotate). Plan: a node projection
  from object position into `evaluateCarSurfaceRain(rainUv, …)` (takes any UV node).

## Next step
Coast lap staging, or first-visit load time (about 45 s before download time).
