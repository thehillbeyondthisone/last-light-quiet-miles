# Project truths (verified; fix or delete if wrong)

## Z31 car pipeline (checked 2026-11-10)
- The car is the US 1984 Nissan 300ZX Turbo 50th Anniversary automatic (Z31, T-top). Reference photos are RM Sotheby's; sources and rights are in `evidence/driver-fidelity-provenance.json`.
- Blender scripts in `authoring/*.py` write geometry to `src/z31/authored/*.json` (position, normal, uv, index, material key). `src/z31/cockpit.js` imports the JSON and merges meshes by material at startup.
- Authored triangle counts: driver 18,870; cabin 28,160; glovebox 5,979; Alpine deck 29,230.
- `src/z31/cockpit.js` still builds a lot of geometry in JS: 87 `box/slab/polygon/trim/control` calls and 31 `new THREE.*Geometry`. The hood is a rounded box. There is no exterior body.
- The authoring scripts build from coordinate lists (`box`, `loft`, `tube`, `sidepanel`), marked `measured: false`.
- Materials are procedural 512 px `DataTexture` maps on `MeshStandardMaterial` in `src/z31/cockpitMaterials.js`. No baked AO, no tangents, one UV set.
- 2D artwork (label atlas, instruments, VFD) is canvas code and stays in code.

## Blender (checked 2026-11-10)
- Blender 5.2.2 LTS. Add-ons enabled: `blender_mcp`, `cycles`, `io_scene_gltf2`, `pallaidium`.
- The add-on listens on 127.0.0.1:9876 and accepts `{"type":"execute_code","params":{"code":...}}`.
- The `blender` MCP server is configured in `~/.claude.json` as `uvx blender-mcp`. uv 0.13.7 was installed with winget on 2026-11-10; its folder under `%LOCALAPPDATA%\Microsoft\WinGet\Packages\astral-sh.uv_...` is on the user PATH for new processes.
- `uvx blender-mcp` starts "MCP for Blender" 1.30.0 and reaches the live Blender (handshake and `get_scene_info` verified). Tools: `get_scene_info`, `execute_blender_code`, `look`, `get_addon_status`, `search_assets`, `import_asset`, `generate_3d`.
- The server warns the add-on is protocol 13 (it expects 15) and that the package is renamed `mcp-for-blender`. It still works. Codex uses its own server install in `Documents\Codex\Tools\blender-mcp`.
- The user's rule: all 3D work goes through the live Blender add-on. No headless Blender, no JS geometry.

## Master model file (created 2026-11-10)
- `authoring/Z31-300ZX-master.blend` is the new working file. Axes: X right, +Y car front, Z up; web (x,y,z) maps to Blender (x,-z,y).
- It holds the runtime snapshot as a read-only baseline, hard-point markers, and linked reference photos. See `handover.md`.
- Measured in the baseline: floor pan Z 0.103 m, T-top glass Z 1.64 m, headrest top Z 1.13 m, wheel rim 0.415 m. The cabin is roughly 0.47 m taller than the real car allows.
- New modelling goes in the factory frame: `FACTORY_frame_origin` at X = -4 m, ground under the front axle centre, +Y forward, Z up.
- Factory dimensions (1984 service manual GI, 2-seater, from the OCR text layer): length 4335, width 1725 with molding (1690 without), height 1295, treads 1415/1435, overhangs 945/1070, ground clearance 150 mm. Wheelbase 2320.
- Load `authoring/z31_master_tools.py` in Blender before other master scripts: `exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})`. Then `z = bpy.app.driver_namespace['z31']`. Run order: tools, `solve_z31_interior_cameras.py`, `author_z31_master_blockout.py`.
- Never raise `SystemExit` in code sent to Blender; use a flag. (Not tested, avoided on purpose: it could close Blender.)
- RM Sotheby's photos carry EXIF: Nikon D4S (36 mm sensor), exported 4000x2662. The 1920x1440 and 1920x1080 web copies are centred crops of that frame, so focal in pixels for the 4:3 copies is `mm / 36 * 2164` (95 mm exterior, 24 mm cabin, 29 mm cluster). `wc-14` is an iPhone XR at 1.85x zoom (about 5357 px at 3840 wide); `wc-08` a Canon 600D at 33 mm (5682 px).
- Five cameras are solved in the master file (two exterior, three cabin). Cabin hard points are in `authoring/z31_interior_hardpoints.json` (factory frame, metres).
- Solved cabin facts (master car): steering wheel centre (-0.371, -1.167, 0.763), grip centre radius 0.174; gauge centres at Z 0.76; console top Z 0.46 to 0.47; armrest lid top Z 0.545; seat cushion top Z 0.40 to 0.44; passenger door handle bezel at X 0.71, Z 0.70 to 0.75.
- The shifter and parking brake sit right of the centreline (shifter base X +0.08); the armrest lid covers only the driver's side of the rear console.
- Overlay check method: `z.overlay(camera_name, out_name, collections=(...), mode='single' or 'object')` renders through a solved camera and composites over its photo into `evidence/z31-reference/overlays/`.
- Measuring from one photo: `z.ray_plane(z.camera_params(cam_name)[0], u, v, W, H, 2, Z)` projects a pixel onto a known height; it reproduced the three-photo knob and lid points within about 1 cm. `z.overlay(..., scale=1)` gives a full-size overlay (default is half size). `z.load_px` paths are relative to `evidence/z31-reference/`.
- Part builders and run order: `author_z31_steering_wheel.py`, `author_z31_instrument_cluster.py`, `author_z31_dash.py`, `author_z31_console.py`, `author_z31_seats.py`, `author_z31_doors.py`, `author_z31_cabin_shell.py` (collections `11_` to `17_`), `author_z31_exterior.py` (`21_EXTERIOR_BODY`).
- Rendering through a `SOLVED_cam_*` camera at 1440x1080 reproduces the photo's view for side-by-side comparison. Exterior renders need `98_RENDER_STAGE` in the collections and the `RIG_ext_*` lights.
- Crops from `z.crop(..., scale=1)` are 1:1 with an offset: source pixel = image pixel + crop origin. Read the grid labels, not image positions.
- The photographed car's roof is about 1.22 to 1.235 m high, 6 to 7 cm under the manual's 1.295 m.
- Reference pack lives in `evidence/z31-reference/` (README lists sources and rights). Photos and PDFs there are git-ignored.
- The Read tool cannot render PDFs here (no poppler) and the browser pane downloads them instead of showing them. `bringatrailer.com` blocks automated access.
- `authoring/runtime-cabin-review/scene.json` is an exact export of the runtime cockpit (made by `tests/export-cabin-review.mjs`), dated 2026-10-31.

- Export: run `authoring/export_z31_master_glb.py` in Blender to write `public/models/z31-master.glb`; view it at `/master.html` (Vite dev server). The exporter prints one log line per mesh, so capture stdout when calling it through MCP or the reply overflows.
- `?car=master` on the drive swaps in the exported car through `src/z31/masterCockpit.js`; the old cockpit stays the default. In the exported file a Blender pivot's local +Z becomes the node's local +Y.
- `window.__nightDrive` exposes `cockpit`, `seat`, `camera`, `state`, `ready` for checks in the browser.
- `authoring/Z31-ACCURACY-BACKLOG.md` is the running list of estimated, unchecked and wrong items in the master model.

## Active file and texture state (checked 2026-11-11 evening; Codex follow-up applied)
- The game export now comes from `authoring/Z31-300ZX-wheels-stance.blend` (Codex's review copy), not the master file. It adds `22_ROOF_FIT`, `23_EXTERIOR_FINISH`, `24_INTERIOR_FINISH` (scripts `refine_z31_*.py`). `90_HIGHPOLY_bake` exists and is empty.
- `CLUSTER_live_display_surface` has UV0 for live canvas artwork and is never baked. Fourteen identical exterior `.001` materials were consolidated by `refine_z31_prebake.py`.
- `finishMasterMaterials` (`src/z31/masterCabin.js`) supplies the four procedural preview families only for untextured placeholders, generating metric UVs on a free channel. Exported texture maps and authored UVs survive. `batchMasterStatics` retains extra UVs, tangents and colors, batching only compatible attribute layouts within material/animation boundaries.
- Interior surface (11 to 17, 22, 24) is about 39 m2: carpet 11.1, moulded plastic 8.9, leather 4.8, padded vinyl 4.7, glass 3.0. Seats are 98k of the evaluated triangles.
- `/master.html` shows the export; its "Driver's seat" button gives the seated view. The drive uses the fitted live display and eleven control hinge roots authored in Blender.
- An advisor tool is available in some sessions (it was missing on 2026-11-11, present on 2026-11-12).

## Texture bake pipeline (verified 2026-11-12)
- `authoring/bake_z31_zone.py` bakes six cabin zones (driver, dash, console, doors, seats, shell; 359 objects). `zb.start(zb.jobs_for([...]))` runs on a Blender timer and logs to `authoring/textures/z31/bake_log.txt`, so MCP calls return immediately.
- Run order: (1) `z31_master_tools.py`, builders, `refine_z31_*`, `refine_z31_prebake.py` only if geometry changed; re-running any builder or refine script wipes that zone's bake. (2) Exec the bake script with `{'__file__':P,'RUN':False}`, then `zb=bpy.app.driver_namespace['z31_bake']; zb.start(...)`. To keep UVs, build the job list without `prepare` (passes, compose, materials). (3) Tuning only: `compose(zone)` then `materials(zone)` (needs the raw passes). (4) `z31_master_tools.py` + `export_z31_master_glb.py` (redirect stdout), then `export_z31_distance_lods.py` `run()`, in that order. (5) Save the `.blend`, `npm run build`.
- Cycles bakes into the active UV map: the script switches to 'bake' during passes and back to 'UVMap'.
- Cycles bakes selected objects one by one and re-syncs the scene for each. Baking one temporary joined proxy per group gave identical AO (mean difference 5e-7) in 37 s instead of 992 s for the console.
- Box-projected UV0 flips the derived tangent frame per face (three has no exported tangents) and shows as faceting. Smart-project islands scaled to metres (area ratio 1.0) and a torus unwrap for the rim fix it.
- glTF: base colour and ORM (R occlusion, G roughness, B metallic) on TEXCOORD_1; grain normal on TEXCOORD_0 with KHR_texture_transform and `normalTexture.scale` from `GRAIN_GAIN`; JPEG. The "more than one tex image" exporter warning comes from the packed ORM and is benign.
- `export_z31_distance_lods.py` swaps baked materials back to their source and drops UVs, so LODs embed no atlases. Its manifest records the full GLB hash: export the full GLB first, then LODs, or `test:car:lod` fails.
- GLTFLoader clones a Texture per material slot (texCoord 1, KHR_texture_transform). The clones share one `Source`, but the renderer uploads each Texture object separately (22 images became 186 uploads, about 1 GB). `shareMasterTextures` (masterCabin.js) dedupes them. Resize per Source, never per Texture (per-texture resizing compounded to 64 px). Measure with `renderer.info.memory.textures` / `texturesSize`.
- Setting a texture slot to null at runtime crashes the renderer's NodeMaterialObserver; swap in a neutral 1x1 texture instead.
- The game forces the WebGL2 backend (`createRenderer({forceWebGL:true})`), so "WebGL2 (fallback)" in headless Chrome or the pane is the real path.
- `tests/cabin-texture-captures.mjs <tag> [--moving] [--quest]` takes matched parked captures (dev server, `NIGHT_DRIVE_URL`) into `evidence/cabin-bake/`. The browser tests' default port 5196 is `serve.mjs`, which serves `dist/`: build first.

- Raw bake passes in `%TEMP%\z31_bake_passes` do not survive TEMP cleanup (empty on 2026-11-24). Re-baking a zone
  without `prepare` keeps its UVs and reproduced the old ORM exactly (Cycles is deterministic here).
- Baked copies replace their source in every slot, so sources need `use_fake_user` or a save/reload purges them;
  the LOD export then cannot swap back and embeds atlases. `materials()` now sets it (checked 2026-11-24).
- Seat leather crease = Noise (scale 9, object space) → Bump.001 (strength .3, distance .004); its roughness
  variation is already in the rmf pass. `crease` pass + `CREASE_DARKEN` in `bake_z31_zone.py`.
- Folds on the ~0.012-albedo leather read only through a normal: `crease_slope()` writes `public/models/z31-seats-crease.png`
  (UV1 slope map) for `applyMasterSeatCreases` (masterCabin.js), seats-zone leather only (match on userData). 2026-11-24.
- three's `bumpMap()` drops the normal map (uses `normalView`); `Material.clone()` JSON-copies `userData` (no Textures);
  `MeshStandardNodeMaterial().copy(physical)` drops clearcoat. Same-frame A/B: `tests/seat-crease-ab.mjs`.
- Exterior zone 'exterior' (2026-11-24): every exterior source is a flat Principled colour; finish parts are
  layered skins 1.5-20 mm over BODY_shell. An atlas base colour blurs thin stripes, so the zone bakes multipliers
  (`factor_colours`); the glTF exporter turns Mix-multiply / Math-multiply by a constant into the glTF factors.
  The four road wheels shared one mesh with identical modifiers; the bake keeps it shared (`share`).
- GLB textures are JPEG with subsampled chroma: a packed map whose channels vary independently (AO in R over
  constant G/B) blocks badly around sharp edges; grey images (R=G=B) do not. Texels inside another part bake AO ~0.

## Performance (measured 2026-12-22: Journey, `car=master`, 1280x720, RTX 4060 / Ryzen 5600X, headless Chrome)
- Frames are limited by CPU draw submission, not pixels: 1440p was no slower than 720p. Lower DPR or cheaper bloom
  will not help this desktop. Older "60 fps" figures are vsync-capped; compare main-loop CPU ms instead.
- City pose (approach, 90 m), interleaved A/B, mean CPU ms and draws per frame: all 11.7 / 461; car hidden 5.5 / 131;
  car hidden only in the pavement reflection and rear mirror 11.5 / 448 (not worth doing).
- Load, one run each: 39.5 s with an empty browser profile, 11.1 s on the second launch. About 8 s of the warm load is
  "driving material submission". `performance-pass-browser.mjs` disables the shader cache, so it reports cold loads only.
- Cold "first frames" took 1.5 to 22 s across unprofiled runs and blocks inside GL calls. Cause not proven.
- Cold load was 13.9 s in the 11 Nov report and about 39 s in all three 24-25 Nov runs. Cause of the change unknown.
- p95 draws per frame at that pose were 584. After the 22 Dec car pass: mean 461 -> 336, p95 584 -> 350; the car's CPU cost
  fell from about 7.8 to 6.4 ms (two alternating runs per build; noisy). Total frame time did not measurably drop; p95 is still about 20 ms. Compare (all - noCar) within a run, not totals.
- The savings were 57 invisible click zones (`transparent` + `opacity:0` still draws; use `visible:false`, raycasts ignore
  it) and the rain-height pass (225 -> 21 draws per run). Merging flat-value materials would save only about 24 draws:
  most of the 517 authored materials are already batched. The rest is 87 batches plus about 60 separate live controls.
- `createMasterHeightProxies` (masterCabin.js): one position-only mesh per moving root on `HEIGHT_PROXY_LAYER` (6), seen only
  by the height camera; originals get `collisionHeightIgnore`. Never set `material.visible=false` on the T-top rain footprints.
- Browser tests with fixed waits (`cabin-storage-browser`) can fail when two browsers run at once; rerun alone.

## Environment
- `main.js` has top-level await: a lazy chunk that statically imports main's chunk hangs startup with no error (stuck on
  "scene shaders"). Changing Vite inputs can cause it; `vite.pages.config.js` splits shared modules and fails the build on it.
- Launch config `dev` (port 5196) can collide with an already running node server that is not Vite; `dev-alt` (5214) works.
- Sparse checkout: `.claude/`, `public/`, `tools/`, `experiments/` are outside its patterns, so new files there need
  `git add --sparse` (plain add skips them). Do not widen or reapply the patterns: 32 upstream assets are held back.
- `git` is not on PATH (GitHub Desktop's git is used). `node` is at `C:\Program Files\nodejs`.
- Codex may edit this repo and the live Blender at the same time. Check before big edits.
