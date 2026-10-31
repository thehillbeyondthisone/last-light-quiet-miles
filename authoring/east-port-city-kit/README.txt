EAST PORT / CITY KIT PREVIEW

An original street-corner art-direction slice for the Z31 night-drive project.
The editable Blender preview is integrated into the driving game at
http://127.0.0.1:5196/?scene=east-port (or launch Play East Port.cmd).

Open East-Port-City-Kit.blend and choose the scene "East Port - city kit preview".
The previous Alpine scene remains in the same file without edits.

Views:
  EP_StreetCamera       street-corner composition
  EP_DriverCamera       lower windshield-height composition
  EP_KitOverviewCamera  elevated assembly overview

The city uses metre-scale geometry, Z up, with storefronts facing -Y.
Collections separate streets, frontages, apartments, details, signs, props,
skyline, and lighting. Sign lettering, frames, storefront bays, windows,
awnings, pipes, HVAC, vending machine, street furniture, and building masses
are original authored geometry.

Poly Haven materials and props are CC0. Exact sources and authors are listed
in asset-manifest.json. Textures are packed into the Blender file.
The road material combines Asphalt 03 with a preview-only wetness graph.

Reproduction:
  1. Run ../author_east_port_preview.py in an empty NEW scene context; the script
     creates its own scene and preserves all existing scenes.
  2. Through Blender MCP, import the four assets listed in asset-manifest.json.
     Apply asphalt_03 (2k) to EP_RoadSurface and EP_AlleySurface; apply
     brick_wall_11 (2k) to EP_Mart_UpperFacade, EP_Mart_Parapet, EP_Alley_BackWall.
     Import plastic_crate_03 and barrel_03 at 1k without renaming them.
  3. Run ../finish_east_port_preview.py once to place props, finish materials,
     create restrained glow, and save the file.
  4. Run ../refine_east_port_preview.py once to add balconies, shallow puddles,
     localized background haze, and the final camera compositions.

Runtime export: run ../export_east_port_runtime.py with this Blender file open.
It exports material batches, smaller texture copies, obstacle bounds and sign
light positions to public/east-port/. The runtime instantiates three blocks
on each side and reuses the existing cockpit, rain and wet-reflection pipeline.
The exporter preserves this editable preview and the original Alpine scene.
