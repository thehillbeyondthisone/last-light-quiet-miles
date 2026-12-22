# Coast wayfinding

`Coast-Wayfinding.blend` is an isolated scene library for the night circuit’s eight signs and the homeward verge kit. All visible geometry is authored by `../author_coast_wayfinding.py` through the live Blender MCP. The open car scene and its filename are preserved; the script never saves over the car file.

Placements come from `src/z31/coastWayfindingPlan.js`, which follows the current `journeyLayout.js`. Regenerate its input before rebuilding the library:

```powershell
node --input-type=module -e "import fs from 'node:fs'; import {createCoastWayfindingPlan} from './src/z31/coastWayfindingPlan.js'; fs.writeFileSync('authoring/journey/coast-wayfinding-plan.json', JSON.stringify(createCoastWayfindingPlan(), null, 2));"
```

Then execute `authoring/author_coast_wayfinding.py` in the connected live Blender. It exports `public/journey/coast-wayfinding.glb`, writes its metadata and updates only this generated scene library. Do not run Blender headlessly.

The fork face overlays the existing gantry. Every roadside sign sits outside the road mask. The homeward kerb follows both edges of the return from 380 m to 45 m before the shared city seam; the seam remains open. Bay 03’s parking pose faces the water, with its sign offset to preserve the view.

Runtime integration is `src/z31/coastWayfinding.js`: shared materials, distance-culling in small groups, no lights or extra passes, excluded from the rain height map. Road geometry, driving speed and cruise logic are unchanged.

Validate with `node --test tests/coast-wayfinding.test.mjs`, `npm run build`, and the production browser checks in `tests/coast-experience-browser.mjs`.
