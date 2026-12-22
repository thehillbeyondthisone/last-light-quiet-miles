"""Author real scenery LODs from existing GLBs in the live Blender session.

Call generate_world_lods(). Temporary import scenes are removed and the user's
scene/selection are restored. The near meshes retain source geometry; lower
levels use Blender's material-preserving decimation. No cockpit data is used.
"""
import bpy
import bmesh
import json
from pathlib import Path
from mathutils import Vector


def triangle_count(mesh):
    return sum(len(face.vertices)-2 for face in mesh.polygons)


def split_material_objects(scene):
    for obj in list(scene.objects):
        if obj.type != 'MESH' or len({face.material_index for face in obj.data.polygons}) < 2:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.separate(type='MATERIAL')
        bpy.ops.object.mode_set(mode='OBJECT')


def author_lower_level(source, level, collection):
    obj = source.copy()
    obj.name = source.name + '_LOD' + str(level)
    obj.data = source.data.copy()
    collection.objects.link(obj)
    obj['sceneryLodLevel'] = level
    mats = [slot.material for slot in obj.material_slots if slot.material]
    emissive = any(any(node.type == 'BSDF_PRINCIPLED' and
                      node.inputs['Emission Strength'].default_value > .01
                      for node in mat.node_tree.nodes)
                   for mat in mats if mat.use_nodes)
    structural = any(any(word in mat.name.lower() for word in ('concrete','enamel','facade','cream','roof')) for mat in mats)
    ratio = ((.72,.42) if emissive else (.62,.28) if structural else (.45,.16))[level-1]
    if triangle_count(obj.data) <= 24:
        obj.data = source.data
        return obj
    # Keep material seams and the source bounds anchored while simplifying.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    boundary = {v.index for edge in bm.edges if edge.is_boundary for v in edge.verts}
    bm.free()
    lo = Vector(tuple(min(v.co[i] for v in obj.data.vertices) for i in range(3)))
    hi = Vector(tuple(max(v.co[i] for v in obj.data.vertices) for i in range(3)))
    group = obj.vertex_groups.new(name='LOD reduction interior')
    inside = [v.index for v in obj.data.vertices if v.index not in boundary and
              all(abs(v.co[i]-lo[i])>.00001 and abs(v.co[i]-hi[i])>.00001 for i in range(3))]
    if inside:
        group.add(inside,1.0,'REPLACE')
    modifier = obj.modifiers.new('Authored distance reduction','DECIMATE')
    modifier.ratio = ratio
    modifier.use_collapse_triangulate = True
    modifier.vertex_group = group.name
    modifier.vertex_group_factor = 1.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.data.update()
    obj['sceneryLodRatio'] = ratio
    return obj


def generate_world_lods():
    root = Path(bpy.data.filepath).parent.parent
    assert (root/'public/journey/journey-scenery.glb').exists(), root
    tasks = [('journey','public/journey/journey-scenery.glb','public/journey/journey-scenery-lod.glb'),
             ('east-port','public/east-port/city-kit.glb','public/east-port/city-kit-lod.glb')]
    original_scene = bpy.context.window.scene
    original_active = bpy.context.view_layer.objects.active
    original_selection = list(bpy.context.selected_objects)
    reports = []
    for label, source_path, output_path in tasks:
        stores = ('objects','meshes','materials','images','collections','scenes')
        before = {name:set(getattr(bpy.data,name)) for name in stores}
        scene = bpy.data.scenes.new('Authored scenery LOD / '+label)
        bpy.context.window.scene = scene
        try:
            bpy.ops.import_scene.gltf(filepath=str(root/source_path))
            split_material_objects(scene)
            meshes = sorted((obj for obj in scene.objects if obj.type=='MESH'), key=lambda obj:obj.name)
            collection = bpy.data.collections.new('Authored mid and far scenery')
            scene.collection.children.link(collection)
            totals = [0,0,0]
            objects = []
            for index, source in enumerate(meshes):
                source['sceneryLodKey'] = label+':'+str(index)
                source['sceneryLodLevel'] = 0
                source['sceneryLodSourceName'] = source.name
                totals[0] += triangle_count(source.data)
                levels = [source]
                for level in (1,2):
                    lower = author_lower_level(source,level,collection)
                    levels.append(lower)
                    totals[level] += triangle_count(lower.data)
                objects.append({'key':source['sceneryLodKey'],'sourceName':source.name,
                                'triangles':[triangle_count(obj.data) for obj in levels]})
            bpy.ops.object.select_all(action='DESELECT')
            for obj in scene.objects:
                obj.select_set(True)
            output = root/output_path
            props = bpy.ops.export_scene.gltf.get_rna_type().properties
            options = dict(filepath=str(output),export_format='GLB',use_selection=True,
                           use_active_scene=True,export_apply=True,export_extras=True,
                           export_cameras=False,export_lights=False,export_animations=False,
                           export_draco_mesh_compression_enable=True,
                           export_draco_mesh_compression_level=6,
                           export_draco_position_quantization=18,
                           export_draco_normal_quantization=12,
                           export_draco_texcoord_quantization=14)
            bpy.ops.export_scene.gltf(**{key:value for key,value in options.items() if key in props})
            native = root/'authoring/lod'
            native.mkdir(exist_ok=True)
            bpy.data.libraries.write(str(native/(label+'-lod.blend')),{scene},fake_user=True,compress=True)
            report = {'scene':label,'source':source_path,'output':output_path,
                      'sourceBytes':(root/source_path).stat().st_size,'outputBytes':output.stat().st_size,
                      'triangles':totals,'sourceObjects':len(meshes),'objects':objects,
                      'positionQuantizationBits':18}
            reports.append(report)
            print('LOD ASSET',json.dumps({k:v for k,v in report.items() if k!='objects'}))
        finally:
            if bpy.context.object and bpy.context.object.mode != 'OBJECT':
                bpy.ops.object.mode_set(mode='OBJECT')
            bpy.context.window.scene = original_scene
            for name in stores:
                store = getattr(bpy.data,name)
                for block in list(store):
                    if block not in before[name]:
                        store.remove(block,do_unlink=True)
            for obj in original_selection:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = original_active
    evidence = root/'evidence/scenery-lod-authoring.json'
    evidence.write_text(json.dumps({'assets':reports},indent=2))
    print('Restored original scene',original_scene.name,'Report',evidence)
    return reports
