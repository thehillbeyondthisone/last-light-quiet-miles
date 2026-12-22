# Yokohama waterfront geographic extract

The runtime map is a real OpenStreetMap extract around Minato Mirai and Shinko,
Yokohama, Japan. Geometry comes from openly licensed geographic features; no map
imagery was traced. Runtime finishes, facade details, lights, bridge elevation,
and missing building heights are illustrative.

## Rebuild and refresh

```sh
# Deterministically rebuild from the included snapshots; no network needed.
node tools/yokohama/import.mjs

# Verify source topology and the full car-width driving line against buildings.
node tools/yokohama/validate.mjs

# Explicitly refresh public OSM data, then rebuild. This can change the map.
node tools/yokohama/import.mjs --download
```

`download.mjs` contains the exact bounding box and Overpass queries, uses cached
snapshots for normal work, and tries public Overpass endpoints sequentially.
`source.osm.json.gz` is the unmodified compressed JSON response for roads,
building outlines, water, coastline, and selected attraction nodes.
`restrictions.osm.json` contains mapped turn restrictions for the same area.
No live geographic service is contacted by the game.

## Night skyline and roadside trees

The game ships with the converted scenery. Running the road importer alone
does not refresh the skyline or the trees. To regenerate these after a road
edit, run the following from the project root after installing dependencies.
Use `--download` once per source, then omit it to reuse the local `.runtime/`
cache. A new download of the OSM tree boxes can change the results.

```sh
node tools/yokohama/plateau.mjs --download
node tools/yokohama/trees.mjs --download
npm run test:yokohama
```

The [FY2024 Yokohama model](https://api.plateauview.mlit.go.jp/datacatalog/3dtiles/14100-bldg-lod2-2024/tileset.json)
provides 22 LOD2 tiles from Nishi and Naka wards. The importer decodes
Draco meshes, transforms Earth-centered positions into the street coordinate
system, fits building bases to flat ground and packs the triangles into
`public/yokohama/skyline.bin`. The 5 cm storage increment describes the
encoding precision. The input geometry and fitted elevations have their
own uncertainties. `skyline.json` records source tiles, hashes, feature
IDs and overlapping footprints. The runtime draws 454 models and building
parts in place of 355 OSM extrusions. It retains the OSM layer if loading
the replacement fails. Window patterns, storefronts and lighting are original.

This is an edited work based on the Yokohama 3D City Model © Yokohama City,
published through [MLIT Project PLATEAU](https://www.mlit.go.jp/plateau/site-policy/)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Keep the [in-game credits](../../public/yokohama/credits.html) with the assets.

`src/z31/yokohama/treePositions.json` contains the projected locations of
395 OpenStreetMap `natural=tree` nodes within 105 m of the driving line.
The importer skips points inside the estimated road envelope and keeps
the remaining coordinates in place. Tree shapes are illustrative. These
coordinates are covered by the ODbL notice below.

The shipping Z31 uses the WebGL2 backend for XR. Run
`npm run test:yokohama:webgpu` to check the same waterfront independently
in WebGPU. This test starts its own loopback server, draws both the normal
and reduced scenery settings, and checks the rendered pixels and device
validation messages. It needs Chrome or Edge with a usable WebGPU adapter.

## Street details

The two tree extracts also provide the signal junctions and pedestrian
crossings used by `intersections.js`. The curated OSM node IDs are matched
to the route snapshot, which supplies the locations and road tangents.
Mapped names and node IDs carry the same OpenStreetMap attribution as the
tree data. The dimensions of the furniture, translations and timing are
illustrative. The guided lane has a continuous green phase.

`streetPlaces.js` anchors original shop designs to the imported building
faces. These are fictional storefronts. Vending machines and street furniture
use signed route distances. `pedestrians.js` uses measured distances along
selected road polylines and the bridge sidewalks for the animated walkers.
Recheck the placement tests if you update the geometry. Run
`npm run test:yokohama` to check wall intersections, road clearance,
bridge grade, canopy movement, foot contact and graphics budgets.

## Road snapshots

The checked-in source reports OSM base time `2026-11-11T15:55:01Z`; the turn
restriction extract reports `2026-11-11T15:58:02Z`. These are OSM dataset times,
not claims that every individual feature was recently surveyed. The generated
`map.json` records SHA-256 hashes of the decompressed main snapshot and the
restriction JSON. `report.json` records route validation and source way IDs.
`clearance.json` records the complete 1 m sampled driving line checked using a
4.6 × 1.9 m car footprint, including overhead structure clearances. Its clearance
estimates retain the source/inference labels; they are not a real road survey.

## The route

The selected route is a **3,522.5 metre closed loop** along connected motor-road
OSM nodes: Minatomirai-Odori northbound, Keyaki-dori, Kokusai-Odori southbound,
the International Bridge, Shinko, Kaigan-dori, Bankokubashi-dori, Honcho-dori,
Minatomirai-Odori and Kitanaka Bridge. It passes through six configured OSM node
anchors; directed shortest paths between those anchors preserve actual road
topology and mapped one-way directions.

The selection excludes footways, pedestrian streets, paths, cycleways, service
roads, expressways, motorroads, tunnels, private access, and explicit motor
vehicle prohibitions. In particular, the **Kishamichi pedestrian promenade is
not a driving connection**. Honcho-dori is classified as `trunk` in OSM and is
an ordinary surface section of National Route 133 here; `trunk` does not mean
an expressway in this extract. All selected ways are `tertiary` or `trunk`.

The importer validates closure, a 3–5 km route length, connected source node
IDs, mapped one-way directions, and turn restrictions. There are 57 restriction
relations in the snapshot; none reference the selected route ways. A future
via-way restriction referencing the route causes an explicit review failure.
The importer does not infer missing traffic restrictions or certify real-world
driving directions. The experience is a geographic driving prototype.

## Coordinates and derived data

- Origin: latitude **35.4525**, longitude **139.6370**.
- Points are `[x,z]` in metres; x points east and z points south.
- Projection: local equirectangular using radius 6,378,137 m and the cosine of
  the origin latitude. Coordinates are rounded to 0.1 m for compact storage.
- `route.nodeIds` corresponds one-to-one to `route.points`; the last node and
  point equal the first. Segment `startIndex` and `endIndex` refer to these
  points; each segment retains its OSM way ID, highway tag, one-way tag,
  traversal direction, width provenance, and bridge flag.
- Road widths use OSM `width` when present; otherwise 3.1 m per mapped lane
  plus 0.6 m, or an explicitly marked road-class default. They are estimates.
- Building outlines are real OSM closed ways. Heights use OSM `height`, then
  `building:levels` times 3.4 m, then a marked building-type default. `heightSource`
  distinguishes these. Cosmo Clock's tagged location/112 m height is a POI and
  its outline is omitted from normal building extrusion.
- `minHeight` is the bottom of the occupied structure: mapped `min_height`,
  otherwise mapped minimum floor times 3.4 m, otherwise zero. For `building=roof`
  only, an untagged underside is inferred as 0.7 m below its tagged top. Roofs
  without height tags use a clearly inferred 4.5 m clearance / 5.2 m top.
  `minHeightSource` records that choice; `sourceHeight` preserves estimated-height
  warnings from OSM and `layer` preserves ordering without pretending it is
  surveyed elevation. A roof is never a ground-filled block.
- Land polygons are assembled from directed OSM coastline ways clipped to a
  documented rectangular context boundary. Boundary closure is geometric
  clipping, not an invented shoreline. Inland water polygons remain separate
  masks and must be rendered above, or cut out of, the land surface.
- The geographic extract supplies horizontal coordinates. The renderer grades
  International Bridge and its approaches along OSM ways 25831182 and 25758205.
  Both driving physics and rendered roads sample this profile. Yokohama’s bridge
  inventory lists a width of 12.6 m and describes its blue-and-white finish.
  The 4.65 m crest, rail dimensions and approach slopes are artistic estimates.
  The surrounding terrain remains flat. [Yokohama City bridge inventory, entry 45](https://www.city.yokohama.lg.jp/nishi/shokai/kanko/spot/bridge/hashi02.html) · [Marina chart with high-water clearance](https://www.ssm-uraga.jp/img/route_map/route_map_04_2026.pdf)

## Data license and attribution

The OSM snapshots, generated `src/z31/yokohama/map.json`, and geographic contents
of `report.json` are available under the **Open Database License 1.0 (ODbL)**.
This applies to the geographic database and its derivative, separately from
the project's source-code license.

Display **© OpenStreetMap contributors** with a link to
[OpenStreetMap copyright](https://www.openstreetmap.org/copyright) wherever this
geographic world is presented, and identify the database as ODbL-licensed.
Preserve this notice with redistributed extracts and derivatives.

- [ODbL 1.0 license](https://opendatacommons.org/licenses/odbl/1-0/)
- [OpenStreetMap attribution and license guidance](https://www.openstreetmap.org/copyright)
- [Overpass API](https://overpass-api.de/)
- [Coastline direction convention](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline)
- [Yokohama City: transport infrastructure overview](https://www.city.yokohama.lg.jp/kurashi/machizukuri-kankyo/toshiseibi/mm21/mm21.files/20250404ea4.pdf)

The city document corroborates road naming and context only. Its map artwork
was not used to construct or trace any geometry.
