"""Author garage distance LODs from evaluated car geometry in a temporary scene.

Call run() explicitly in the live review .blend. The source scene, geometry,
materials, selection and file are restored without saving. Near detail continues
to use the existing full z31-master.glb. The exports retain coarse real seats,
dashboard and steering geometry behind the glass at distance.
"""
import bpy
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'models'
EXTERIOR = {'21_EXTERIOR_BODY','22_ROOF_FIT','23_EXTERIOR_FINISH'}
INTERIOR = re.compile(r'^(DASH_body|CLUSTER_cowl|WHEEL_(rim|pad|hub_body)|SEAT_(driver|passenger)_(cushion|backrest|headrest|finish_back_shell)|SHELL_(floor_carpet|cargo_deck|rear_bulkhead))$')
FINE = re.compile(r'(_nut_|_stitch|_legend|_tick|_rib_|_screw|_badge|_wiper_|_text|_letter|_bore)')
LEVELS = [dict(level=1,distance=14,ratio=.30,body_cap=10000,wheel_cap=1800,seat_cap=1300),
          dict(level=2,distance=30,ratio=.075,body_cap=3200,wheel_cap=450,seat_cap=350)]


def triangles(mesh):
    return sum(len(polygon.vertices)-2 for polygon in mesh.polygons)


def include(obj, level):
    if obj.type not in ('MESH','CURVE','FONT') or obj.hide_render or not obj.visible_get() or '_cut_' in obj.name:
        return False
    exterior = any(collection.name in EXTERIOR for collection in obj.users_collection)
    if not exterior:
        return bool(INTERIOR.fullmatch(obj.name))
    if obj.type == 'FONT' or FINE.search(obj.name):
        return False
    # Small marker lenses remain in the middle tier. The far tier keeps the
    # broad headlamp and tail-lamp shapes, while dropping tiny fittings.
    return level == 1 or max(obj.dimensions) >= .075


def cap_for(obj, settings):
    if obj.name == 'BODY_shell':
        return settings['body_cap']
    if obj.name.startswith('WHEEL_'):
        return settings['wheel_cap']
    if obj.name.startswith('SEAT_'):
        return settings['seat_cap']
    return 2400 if settings['level'] == 1 else 600


def validate_mesh(mesh, stage, source, report):
    before = dict(vertices=len(mesh.vertices),triangles=triangles(mesh))
    changed = mesh.validate(verbose=False,clean_customdata=False)
    mesh.update(calc_edges=True,calc_edges_loose=True)
    report['checked'] += 1
    if changed:
        report['changes'].append(dict(stage=stage,source=source,before=before,
                                     after=dict(vertices=len(mesh.vertices),triangles=triangles(mesh))))


def write_level(source_objects, source_graph, frame_inverse, settings):
    scene = bpy.data.scenes.new('Z31 distance LOD export '+str(settings['level']))
    proxies, generated_meshes = [], []
    validation = dict(checked=0,changes=[])
    context = bpy.context.window
    previous_scene = context.scene
    try:
        for source in source_objects:
            if not include(source, settings['level']):
                continue
            evaluated = source.evaluated_get(source_graph)
            data = bpy.data.meshes.new_from_object(evaluated,preserve_all_data_layers=True,depsgraph=source_graph)
            if not data or not data.polygons:
                if data:
                    bpy.data.meshes.remove(data)
                continue
            generated_meshes.append(data)
            # Distance levels keep flat colours: swap baked atlas materials (bake_z31_zone.py) back to their
            # untextured source so the LOD files do not embed the near-view atlases.
            for index, material in enumerate(data.materials):
                if material and material.get('z31_baked_from', '') in bpy.data.materials:
                    data.materials[index] = bpy.data.materials[material['z31_baked_from']]
            # Without image textures the bake/grain UV layers are dead weight in a distance level.
            textured = any(m and m.use_nodes and any(n.type == 'TEX_IMAGE' and n.image for n in m.node_tree.nodes) for m in data.materials)
            if not textured:
                while data.uv_layers:
                    data.uv_layers.remove(data.uv_layers[0])
            validate_mesh(data,'evaluated copy',source.name,validation)
            proxy = bpy.data.objects.new('LOD'+str(settings['level'])+'/'+source.name,data)
            scene.collection.objects.link(proxy)
            proxy.matrix_world = frame_inverse @ source.matrix_world
            proxy['source_name'] = source.name
            proxy['lod_level'] = settings['level']
            proxies.append((proxy,source))
        context.scene = scene
        for proxy, source in proxies:
            count = triangles(proxy.data)
            target = min(cap_for(source,settings),max(24,round(count*settings['ratio'])))
            if count <= target:
                continue
            bpy.context.view_layer.objects.active = proxy
            proxy.select_set(True)
            modifier = proxy.modifiers.new('Authored distance reduction','DECIMATE')
            modes = [item.identifier for item in modifier.bl_rna.properties['decimate_type'].enum_items]
            assert 'COLLAPSE' in modes
            modifier.decimate_type = 'COLLAPSE'
            modifier.ratio = target/count
            modifier.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=modifier.name)
            proxy.select_set(False)
        for proxy, source in proxies:
            validate_mesh(proxy.data,'reduced proxy',source.name,validation)
        # Join only temporary proxies. The exporter splits the result by its
        # existing material slots, bounding draw calls as well as triangles.
        for proxy,_ in proxies:
            proxy.select_set(True)
        bpy.context.view_layer.objects.active = proxies[0][0]
        bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = 'Z31 authored distance level '+str(settings['level'])
        validate_mesh(joined.data,'joined export',joined.name,validation)
        scene_triangles = triangles(joined.data)
        joined['lod_level'] = settings['level']
        joined['basis'] = 'Decimated evaluated source meshes; original interior silhouettes retained; full-detail source unchanged'
        destination = OUT / ('z31-master-lod'+str(settings['level'])+'.glb')
        options = dict(filepath=str(destination),export_format='GLB',use_selection=True,
                       export_apply=True,export_yup=True,export_cameras=False,
                       export_lights=False,export_extras=True,export_animations=False,
                       export_draco_mesh_compression_enable=True)
        supported = bpy.ops.export_scene.gltf.get_rna_type().properties
        bpy.ops.export_scene.gltf(**{name:value for name,value in options.items() if name in supported})
        payload = destination.read_bytes()
        return dict(level=settings['level'],distance=settings['distance'],
                    url='/models/'+destination.name,bytes=len(payload),
                    sha256=hashlib.sha256(payload).hexdigest(),
                    selectedSourceObjects=len(proxies),sceneTriangles=scene_triangles,
                    materialSlots=len(joined.data.materials),ratio=settings['ratio'],
                    meshValidation=validation)
    finally:
        context.scene = previous_scene
        for obj in list(scene.objects):
            mesh = obj.data if obj.type == 'MESH' else None
            bpy.data.objects.remove(obj,do_unlink=True)
            if mesh and mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        bpy.data.scenes.remove(scene)
        for mesh in generated_meshes:
            try:
                if mesh.users == 0:
                    bpy.data.meshes.remove(mesh)
            except ReferenceError:
                pass


def run():
    frame = bpy.data.objects['FACTORY_frame_origin']
    source_scene = bpy.context.scene
    source_path = Path(bpy.data.filepath)
    assert source_path.name == 'Z31-300ZX-wheels-stance.blend'
    source_graph = bpy.context.evaluated_depsgraph_get()
    source_objects = list(source_scene.objects)
    source_transforms = {obj:obj.matrix_world.copy() for obj in source_objects}
    selected = list(bpy.context.selected_objects)
    active = bpy.context.view_layer.objects.active
    was_dirty = bpy.data.is_dirty
    source_blend_hash = hashlib.sha256(source_path.read_bytes()).hexdigest()
    full_asset_hash = hashlib.sha256((OUT/'z31-master.glb').read_bytes()).hexdigest()
    OUT.mkdir(exist_ok=True)
    try:
        levels = [write_level(source_objects,source_graph,frame.matrix_world.inverted(),settings) for settings in LEVELS]
        for obj,matrix in source_transforms.items():
            assert obj.matrix_world == matrix, 'Source pose changed '+obj.name
        assert bpy.context.scene == source_scene
        assert hashlib.sha256(source_path.read_bytes()).hexdigest() == source_blend_hash, 'Source blend file changed'
        assert hashlib.sha256((OUT/'z31-master.glb').read_bytes()).hexdigest() == full_asset_hash, 'Full-detail GLB changed'
        report = dict(sourceBlend=source_path.name,sourceBlendSha256=source_blend_hash,
                      sourceFullAssetSha256=full_asset_hash,
                      sourceTransformsPreserved=True,fullDetailAssetUntouched=True,
                      nearDistance=14,farDistance=30,levels=levels,
                      note='Only used beyond 14m/30m. Cockpit at seated and normal garage distances uses the full source asset. Ratios preserve evaluated source geometry; no proxy primitives are generated.')
        (OUT/'z31-master-lods.json').write_text(json.dumps(report,indent=2))
        print(json.dumps(report,indent=2))
        return report
    finally:
        bpy.context.window.scene = source_scene
        for obj in source_scene.objects:
            obj.select_set(False)
        for obj in selected:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = active
        # Creating and removing temporary datablocks may mark the UI dirty.
        # The source .blend is deliberately never saved by this exporter.
        print('Source file save requested',False,'initial dirty state',was_dirty)
