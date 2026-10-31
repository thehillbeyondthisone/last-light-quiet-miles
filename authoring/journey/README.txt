MIDNIGHT COAST / CONNECTED NIGHT JOURNEY

The generated Blender scene adds an optional elevated Bay Expressway, an amber
tunnel, coastal road furniture, harbor warehouses/cranes/ships, distant skyline
and a connected overlook/service kiosk. All scenery is original geometry.

The source of truth for road position, width and elevation is route-layout.json,
generated from src/z31/journeyLayout.js. Coordinates there use metres, Y up.
The Blender authoring script converts (x,y,z) to Blender (x,-z,y).

To rebuild:
  1. From the repository: node authoring/export_journey_layout.mjs
  2. Open East-Port-City-Kit.blend in Blender (optional, for reference town).
  3. Run ../author_midnight_journey.py through Blender MCP or Blender's editor.

The script builds only its own isolated "Midnight Coast / journey" scene.
Existing East Port and Alpine scenes and meshes are preserved. It writes an
editable COPY to Midnight-Coast.blend and keeps the original open file path.
Re-running replaces only the script-owned generated Midnight Coast scene.

Exported assets:
  public/journey/journey-scenery.glb   spatial material batches, original geometry
  public/journey/scenery-metadata.json   counts, lamp sources and generation data

The runtime builds road surfaces/markings from the same route samples and applies
the existing wet-road material. Blender's road surfaces and East Port reference
copies are preview-only and excluded from the scenery export. Tunnel roofs are
solid exported geometry and participate in the existing collision-rain pass.
Ocean carries collisionHeightIgnore=true; its material can be replaced by TSL.

Preview cameras:
  MC_Route overview
  MC_Expressway driver
  MC_Coastal driver
  MC_Tunnel driver

Each exported mesh carries journeyChunk, journeyMaterial, distantScenery and
collisionHeightIgnore custom properties. Nearby scenery is grouped in 400 m
spatial cells by material to balance culling with draw count; the skyline and
ships are coarse distant batches. Lights in Blender are preview-only; runtime
uses a fixed nearby light pool with metadata source positions.

The first/last 35 m of both optional branches are kept free of guardrails so
the shared road fork and merge remain visibly driveable. The coast has an open
seaward rail entrance across the parking bay. A single shoreline point list
drives both the land edge and seawall; the wall is low enough for a seated view.
Segment IDs normalize the city/harbor/highway/coast authoring style; human
zone labels remain available for the driving UI. The approach gantry labels
the real left harbor branch and right expressway branch.

PORT 07's east facade is set back from the rising expressway. Roadside lamps
and guardrails also check every other route corridor at their actual height,
so the local branch cannot leave furniture across the descending merge.
Run node --test tests/journey-clearance.test.mjs after a scenery export: it
checks the exported triangles against the vehicle envelope on both ramps.
