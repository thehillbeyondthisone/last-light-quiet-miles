"""Fit the runtime instrument surface and author missing control hinges.

Run build() in the live review .blend after the existing finish passes. This
does not rebuild panels, unwrap them, bake textures, export or save the file.
The new display carries UV0 for live canvas artwork; all existing UVs survive.
Hinges are estimated from the actual control bounds, not factory measurements.
Re-running updates the same objects while preserving their world-space rest pose.
"""
import bpy
import json
from pathlib import Path
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent.parent


def deduplicate_materials():
    # Restrict cleanup to identical flat exterior materials. Never combine
    # texture graphs, procedural variants or materials merely sharing a name.
    def signature(mat):
        if not mat.use_nodes or any(node.type not in {'BSDF_PRINCIPLED','OUTPUT_MATERIAL'} for node in mat.node_tree.nodes):
            return None
        nodes=list(mat.node_tree.nodes)
        def value(socket):
            val=getattr(socket,'default_value',None)
            return tuple(val) if hasattr(val,'__len__') and not isinstance(val,str) else val
        return (tuple(mat.diffuse_color),mat.surface_render_method,mat.use_backface_culling,
                [(node.type,[(socket.identifier,value(socket)) for socket in node.inputs]) for node in nodes],
                [(nodes.index(link.from_node),link.from_socket.identifier,nodes.index(link.to_node),link.to_socket.identifier) for link in mat.node_tree.links])
    merged=[]
    for duplicate in list(bpy.data.materials):
        if not duplicate.name.startswith('Z31 ') or not duplicate.name.endswith('.001'):
            continue
        original=bpy.data.materials.get(duplicate.name[:-4])
        if original is None or signature(duplicate) is None or signature(duplicate)!=signature(original):
            continue
        old_name=duplicate.name
        for obj in bpy.data.collections['21_EXTERIOR_BODY'].objects:
            for slot in obj.material_slots:
                if slot.material==duplicate:
                    slot.material=original
        if duplicate.users==0:
            bpy.data.materials.remove(duplicate)
            merged.append(old_name)
    return merged


def hinge(name, parts, state, axis, low, high, kind='boolean', maximum=1, center=None):
    objects = [bpy.data.objects[part] for part in parts]
    pivot = bpy.data.objects.get(name)
    if pivot is None:
        pivot = bpy.data.objects.new(name, None)
        objects[0].users_collection[0].objects.link(pivot)
        parent = objects[0].parent
        pivot.parent = parent
        if center is None:
            bounds = [objects[0].matrix_world @ Vector(corner) for corner in objects[0].bound_box]
            center = sum(bounds, Vector()) / len(bounds)
        # Match the parent axes; export preserves these local axes in the empty.
        pivot.matrix_world = Matrix.Translation(center) @ parent.matrix_world.to_quaternion().to_matrix().to_4x4()
        bpy.context.view_layer.update()
        for obj in objects:
            rest = obj.matrix_world.copy()
            obj.parent = pivot
            obj.matrix_world = rest
        pivot.empty_display_size = .018
    pivot['masterControlMotion'] = dict(state=state, axis=axis, kind=kind,
                                       minAngle=low, maxAngle=high, max=maximum)
    pivot['basis'] = 'Estimated hinge/angle from authored control bounds; factory mechanism unmeasured'
    return pivot


def build():
    assert Path(bpy.data.filepath).name == 'Z31-300ZX-wheels-stance.blend'
    bpy.context.view_layer.update()
    cover = bpy.data.objects['CLUSTER_cover']
    surface = bpy.data.objects.get('CLUSTER_live_display_surface')
    if surface is None:
        surface = bpy.data.objects.new('CLUSTER_live_display_surface', cover.data.copy())
        cover.users_collection[0].objects.link(surface)
        surface.parent = cover.parent
        surface.matrix_local = cover.matrix_local.copy()
        for vertex in surface.data.vertices:
            vertex.co.z += .00025
        # Keep the traced six-sided lens perimeter. Artwork is normalized into
        # that perimeter, including its lower odometer/trip strip.
        verts = surface.data.vertices
        x0, x1 = min(v.co.x for v in verts), max(v.co.x for v in verts)
        y0, y1 = min(v.co.y for v in verts), max(v.co.y for v in verts)
        uv = surface.data.uv_layers.new(name='Live instrument artwork')
        for loop in surface.data.loops:
            point = verts[loop.vertex_index].co
            uv.data[loop.index].uv = ((point.x-x0)/(x1-x0), (point.y-y0)/(y1-y0))
        mat = bpy.data.materials.get('Z31 runtime instrument surface') or bpy.data.materials.new('Z31 runtime instrument surface')
        mat.use_nodes = True
        shader = next(node for node in mat.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        shader.inputs['Base Color'].default_value = (.004, .005, .005, 1)
        shader.inputs['Roughness'].default_value = .4
        surface.data.materials.clear()
        surface.data.materials.append(mat)
    surface['basis'] = 'Fitted to CLUSTER_cover traced from rm-es19-13; normalized UV0 for live canvas, not a measured factory display layout'
    surface['runtimeSurface'] = 'instruments'
    # Blender keeps its stand-in artwork for look-dev. The exporter temporarily
    # unhides this live canvas surface; the garage hides it again.
    surface.hide_set(True)

    hinges = []
    for index, state in [(0, 'windowDriver'), (1, 'window')]:
        main = bpy.data.objects['CONSOLE_toggle_'+str(index)]
        points = [main.matrix_world @ Vector(corner) for corner in main.bound_box]
        center = sum(points, Vector()) / len(points)
        center.z = min(point.z for point in points) + .002
        hinges.append(hinge('CONTROL_window_toggle_'+str(index),
                            ['CONSOLE_toggle_'+str(index), 'CONSOLE_toggle_'+str(index)+'_cap'],
                            state, [1,0,0], -.16, .16, center=center))
    for tag, state, sign in [('driver','doorL',-1),('passenger','doorR',1)]:
        hinges.append(hinge('CONTROL_'+tag+'_door_handle', ['DOOR_'+tag+'_handle_lever'],
                            state, [0,0,1], 0, sign*.22))
    for tag in ['A','B']:
        hinges.append(hinge('CONTROL_bodysonic_'+tag, ['CONSOLE_knob_'+tag],
                            'bodyLevel', [0,0,1], -.95, .95, kind='number'))
    hinges.append(hinge('CONTROL_radio_tuning', ['DASH_knob_tune'],
                        'tuning', [0,-1,0], -2.2, 2.2, kind='number'))
    hinges.append(hinge('CONTROL_lighting_stalk', ['SHELL_stalk_turn'],
                        'lights', [1,0,0], 0, -.16, kind='number', maximum=2))
    for index,state in enumerate(['locked','mirrorDim','mapLight']):
        hinges.append(hinge('CONTROL_console_rocker_'+str(index), ['CONSOLE_rocker_'+str(index)],
                            state, [1,0,0], -.12, .12))
    bpy.data.objects['FACTORY_frame_origin']['prebake_revision'] = 'Fitted live lens and eleven control hinges 1'
    bpy.context.view_layer.update()
    report = dict(source=Path(bpy.data.filepath).name, display=surface.name,
                  displayVertices=len(surface.data.vertices), hinges=[o.name for o in hinges],
                  duplicateMaterialsRemoved=deduplicate_materials(),
                  baked=False, limitations='Control angles and live artwork layout estimated; existing panels/UVs unchanged')
    print(json.dumps(report))
    return report
