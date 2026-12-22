"""Prepare the user-supplied painted pipe without touching an interactive Blender session.

blender --background --factory-startup --python authoring/prepare_pipe_auditions.py -- INPUT.glb OUTPUT.glb
The output keeps three PBR materials and baked meter-scale geometry, with explicit
bowl/mouth anchors in the root node's glTF extras for desktop and XR interaction.
"""
import bpy
import math
import sys
import tempfile
from pathlib import Path
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
source = Path(args[0]).resolve()
root_path = Path(__file__).resolve().parents[1]
scratch = root_path / '.runtime/pipe-authoring'
scratch.mkdir(parents=True, exist_ok=True)
tempfile.tempdir = str(scratch)
output = root_path / 'public/props' / args[1]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(source))
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
glass = source.stem == 'meth_or_crack_pipe'
# Discard Sketchfab's presentation transform. The imported mesh data is in
# Blender's Z-up basis, with the stem along -Y and the bowl at the origin.
for obj in meshes:
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    modifier = obj.modifiers.new('Small prop budget', 'DECIMATE')
    modifier.ratio = 1 if glass else .24
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    obj.select_set(False)

# Open the separate pierced metal lid around its rear hinge. This leaves the
# bowl visible to the lighter/ember instead of locating smoke on the lid tip.
lid = next((o for o in meshes if 'metal' in o.data.materials[0].name), None)
hinge = Vector((0, -.68, .78))
open_lid = Matrix.Rotation(math.radians(110), 4, 'X')
for vertex in lid.data.vertices if lid else []:
    vertex.co = hinge + open_lid @ (vertex.co - hinge)

# Stem +X, bowl up +Y in glTF. Blender exports +Z as glTF +Y.
align = Matrix.Rotation(math.pi / 2, 4, 'Z')
for obj in meshes:
    obj.data.transform(align)
points = [v.co for obj in meshes for v in obj.data.vertices]
mins = Vector([min(p[i] for p in points) for i in range(3)])
maxs = Vector([max(p[i] for p in points) for i in range(3)])
scale = .15 / (maxs.x - mins.x)
offset = Vector((-.026 - mins.x * scale, -(mins.y + maxs.y) * scale / 2, -mins.z * scale))
for obj in meshes:
    for vertex in obj.data.vertices:
        vertex.co = vertex.co * scale + offset
    obj.data.update()

root = bpy.data.objects.new(source.stem, None)
bpy.context.collection.objects.link(root)
for obj in meshes:
    obj.parent = root
    obj.name = {'metal_for_pipe': 'Pierced metal lid (open)', 'ceramic': 'Painted ceramic bowl', 'wood': 'Carved wood stem'}.get(obj.data.materials[0].name, 'Glass pipe')

bowl = Vector((0, 0, .92 if glass else .78)) * scale + offset
wood = next((o for o in meshes if o.name == 'Carved wood stem'), meshes[0])
end_x = max(v.co.x for v in wood.data.vertices)
end = [v.co for v in wood.data.vertices if v.co.x > end_x - .002]
mouth = sum(end, Vector()) / len(end)
to_gltf = lambda v: [round(v.x, 7), round(v.z, 7), round(-v.y, 7)]
root['pipeBowl'] = to_gltf(bowl)
root['pipeMouth'] = to_gltf(mouth)
root['source'] = ('scottthefox123' if glass else 'OlegCoder') + ' / ' + source.stem + ' / CC BY 4.0'
root['triangles'] = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)

# Keep the painted surface at 1k; utility textures are sufficient at 512px for
# this 15cm prop. Embedded JPEG maps bound download and GPU texture memory.
for image in bpy.data.images:
    if image.name.startswith('Image_'):
        index = int(image.name.split('_')[-1])
        limit = 512 if index % 3 else 1024
        width, height = image.size
        ratio = min(1, limit / max(width, height))
        if ratio < 1:
            image.scale(max(1, round(width * ratio)), max(1, round(height * ratio)))
        image.file_format = 'JPEG'

bpy.ops.object.select_all(action='DESELECT')
for obj in [root] + meshes:
    obj.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', use_selection=True,
    export_extras=True, export_image_format='JPEG', export_jpeg_quality=90,
    export_texcoords=True, export_normals=True, export_tangents=True)
print('PIPE_ASSET', output, 'bytes', output.stat().st_size,
      'triangles', root['triangles'], 'bowl', list(root['pipeBowl']), 'mouth', list(root['pipeMouth']))
