"""Export the master car to public/models/z31-master.glb for the game.

Run in the live Blender through Blender MCP after z31_master_tools.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

What goes out: collections 11 to 17 and 21 with modifiers applied, text converted to meshes, pivots kept as empties.
Left out: boolean cutters, render rig, blockouts, and the cabin shell's own glass (the body already carries the glass).
Frame: the factory frame is moved to the world origin for the export and put back afterwards, so in the file the
origin is on the ground under the front axle centre. glTF axes: +Y up, -Z is the car's front (web x, y, z = Blender x, z, -y).
The .blend is not saved by this script.
"""
import bpy, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = str(ROOT / 'public' / 'models' / 'z31-master.glb')
COLLECTIONS = ('11_STEERING_WHEEL', '12_INSTRUMENT_CLUSTER', '13_DASH', '14_CONSOLE', '15_SEATS', '16_DOORS', '17_CABIN_SHELL', '21_EXTERIOR_BODY', '22_ROOF_FIT', '23_EXTERIOR_FINISH', '24_INTERIOR_FINISH')
SKIP = ('_cut_', 'SHELL_ttop_glass', 'SHELL_windscreen')


def run(draco=True):
    frame = bpy.data.objects['FACTORY_frame_origin']
    keep_loc = frame.location.copy()
    view = bpy.context.view_layer
    picked, restore = [], []
    previous_selection = list(bpy.context.selected_objects)
    previous_active = view.objects.active
    for o in view.objects:
        o.select_set(False)
    try:
        frame.location = (0, 0, 0)
        for cn in COLLECTIONS:
            if cn not in bpy.data.collections:
                continue
            for o in bpy.data.collections[cn].objects:
                if any(s in o.name for s in SKIP) or o.hide_render:
                    continue
                if o.hide_viewport or o.hide_get():
                    restore.append((o, o.hide_viewport, o.hide_get()))
                    o.hide_viewport = False
                    o.hide_set(False)
                o.select_set(True)
                picked.append(o)
        view.update()
        dg = bpy.context.evaluated_depsgraph_get()
        tris = 0
        for o in picked:
            if o.type in ('MESH', 'FONT', 'CURVE'):
                e = o.evaluated_get(dg)
                me = e.to_mesh()
                tris += sum(len(p.vertices) - 2 for p in me.polygons)
                e.to_mesh_clear()
        kw = dict(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
                  export_extras=True, export_animations=False, export_draco_mesh_compression_enable=draco,
                  # Baked atlases (bake_z31_zone.py) go in as JPEG; PNG would multiply the file size.
                  # No tangents: three derives the frame from each normal map's own UV channel.
                  export_image_format='JPEG', export_jpeg_quality=90, export_tangents=False, export_texcoords=True)
        props = bpy.ops.export_scene.gltf.get_rna_type().properties
        bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})
        print('exported %d objects, about %d triangles, %.1f MB -> %s' % (len(picked), tris, os.path.getsize(OUT) / 1e6, OUT))
    finally:
        frame.location = keep_loc
        for o in picked:
            o.select_set(False)
        for o, hidden_viewport, hidden_local in restore:
            o.hide_set(hidden_local)
            o.hide_viewport = hidden_viewport
        for o in previous_selection:
            o.select_set(True)
        view.objects.active = previous_active
        view.update()


if globals().get('RUN', True):
    run(globals().get('DRACO', True))
