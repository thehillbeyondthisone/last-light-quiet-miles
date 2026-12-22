# Night memory props

`Night-Memory-Kit.blend` is an isolated Blender scene library. Its source is `../author_night_memory_kit.py`; run that script only through the connected live Blender MCP. It writes `public/props/night-memory-kit.glb` and its metadata, then restores the previously active scene. The open master file is never saved over.

The library contains an oxblood vinyl cassette folio with an opening cover, a selected cassette and three physical browsing tabs, a curled thermal receipt, and a thin postcard. All geometry is original. Runtime canvas artwork supplies eight UV surfaces; there are no baked external textures or paid assets.

`src/z31/nightMemoryProps.js` returns independent wallet, receipt and postcard groups. Local X runs left to right, local Y is up from the stored surface, and local Z runs down the front artwork. Front prints face +Y. Back prints read upright after rotating the item π around local X.

The wallet hinge runs along X at `(0, .026, -.064)`; `wallet.setOpen(0..1)` opens it to 150 degrees. `wallet.actions` provides root-local bounds for the previous, next and load tabs. Closed and open bounds are exported from Blender.

Print records use the existing `{canvas, ctx, texture}` API. Draw using each canvas’s actual dimensions, or explicitly scale nominal artwork coordinates inside a saved context. `cabinMemoryPrintScale` is 1 on desktop and .5 on mobile/standalone Quest; the factory never applies a hidden context transform.

For isolated WebGPU review, serve the source with Vite and run `node tests/night-memory-props-browser.mjs` (`NIGHT_DRIVE_URL` defaults to localhost:5228). Review captures cover the open/closed folio, both paper sides and the smaller print budget. Full cabin interactions are checked separately after glovebox integration.
