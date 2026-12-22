"""Wheel and stance review pass. Run only in Z31-300ZX-wheels-stance.blend.

Factory tire and track values follow the 1984 Anniversary owner's manual,
printed pages 11-2 and 11-3. Wheel face contours are estimated from RM photos.
"""
import bpy
import bmesh
import math
from pathlib import Path
from mathutils import Matrix

RADIUS = 0.3157
HALF_WIDTH = 0.1125
BEAD_RADIUS = 0.2032
BODY_LIFT = RADIUS - 0.295


def mesh_object(name, vertices, faces, material, collection):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(bpy.data.materials[material])
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    return obj


def lathe(name, profile, material, collection, segments=128):
    """Closed profile around wheel-local X, with shared vertices at the axis."""
    vertices, rings, faces = [], [], []
    for radius, offset in profile:
        if radius == 0:
            rings.append([len(vertices)])
            vertices.append((offset, 0, 0))
        else:
            rings.append(list(range(len(vertices), len(vertices) + segments)))
            for index in range(segments):
                angle = 2 * math.pi * index / segments
                vertices.append((offset, radius * math.cos(angle), radius * math.sin(angle)))
    for a, b in zip(rings, rings[1:] + rings[:1]):
        if len(a) == 1 and len(b) == 1:
            continue
        for index in range(segments):
            nxt = (index + 1) % segments
            if len(a) == 1:
                faces.append((a[0], b[index], b[nxt]))
            elif len(b) == 1:
                faces.append((a[index], b[0], a[nxt]))
            else:
                faces.append((a[index], b[index], b[nxt], a[nxt]))
    obj = mesh_object(name, vertices, faces, material, collection)
    for face in obj.data.polygons:
        face.use_smooth = True
    return obj


def bevel(obj, width):
    modifier = obj.modifiers.new('Machined edge radius', 'BEVEL')
    modifier.width = width
    modifier.segments = 3
    modifier.limit_method = 'ANGLE'
    modifier.angle_limit = math.radians(35)
    modifier.harden_normals = True


def build():
    assert Path(bpy.data.filepath).name == 'Z31-300ZX-wheels-stance.blend'
    frame = bpy.data.objects['FACTORY_frame_origin']
    assert 'wheels_stance_revision' not in frame, 'Pass already applied'
    collection = bpy.data.collections['21_EXTERIOR_BODY']
    # Preserve each existing wheel pivot and its arch liner. Replace its visible wheel.
    for tag in ('FR', 'FL', 'RR', 'RL'):
        prefix = 'WHEEL_' + tag + '_'
        for obj in list(collection.objects):
            if obj.name.startswith(prefix) and obj.name not in (prefix + 'pivot', prefix + 'well'):
                bpy.data.objects.remove(obj, do_unlink=True)

    # Move the physical car, keeping the factory ground frame and solved cameras fixed.
    moved = []
    for obj in frame.children:
        if obj.type in ('CAMERA', 'LIGHT') or obj.name.startswith(('REF', 'RIG_')):
            continue
        obj.location.z += BODY_LIFT
        moved.append(obj.name)
    for tag in ('FR', 'FL', 'RR', 'RL'):
        pivot = bpy.data.objects['WHEEL_' + tag + '_pivot']
        pivot.location.x += 0.010 if tag.endswith('R') else -0.010

    parts = []
    tire = lathe('WHEEL_FR_tyre', [
        (BEAD_RADIUS, -.102), (.238, -.111), (.279, -.1125), (.299, -.105),
        (.311, -.087), (.3150, -.065), (.3157, -.045),
        (.3107, -.042), (.3107, -.038), (.3157, -.035),
        (.3157, -.004), (.3107, -.002), (.3107, .002), (.3157, .004),
        (.3157, .035), (.3107, .038), (.3107, .042), (.3157, .045),
        (.3150, .065), (.311, .087), (.299, .105), (.279, .1125),
        (.238, .111), (BEAD_RADIUS, .102),
    ], 'Z31 tyre rubber', collection)
    parts.append(tire)
    rim = lathe('WHEEL_FR_rim', [
        (.195, -.090), (.211, -.090), (.211, -.081), (.198, -.075),
        (.196, .083), (.211, .101), (.211, .113), (.207, .117),
        (.201, .117), (.195, .107), (.190, .093), (.190, -.080),
    ], 'Z31 wheel alloy', collection)
    bevel(rim, .001)
    parts.append(rim)
    face = lathe('WHEEL_FR_face', [
        (.024, .086), (.143, .086), (.145, .093), (.145, .104),
        (.132, .107), (.072, .106), (.030, .102), (.024, .099),
    ], 'Z31 wheel alloy', collection)
    # Five genuine recessed bores, backed by a darker hub and separate hex nuts.
    for index in range(5):
        angle = math.pi / 2 + index * 2 * math.pi / 5
        y, z = .05715 * math.cos(angle), .05715 * math.sin(angle)
        cutter = lathe('wheel_bore_cutter', [(0, .070), (.014, .070), (.014, .125), (0, .125)], 'Z31 exterior black trim', collection, 48)
        cutter.location = (0, y, z)
        modifier = face.modifiers.new('Lug recess ' + str(index + 1), 'BOOLEAN')
        modifier.operation = 'DIFFERENCE'
        modifier.solver = 'EXACT'
        modifier.object = cutter
        bpy.context.view_layer.objects.active = face
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
        nut = lathe('WHEEL_FR_nut_' + str(index), [(0, .079), (.008, .079), (.008, .093), (.0068, .095), (0, .095)], 'Z31 wheel alloy', collection, 6)
        nut.location = (0, y, z)
        for polygon in nut.data.polygons:
            polygon.use_smooth = False
        bevel(nut, .0005)
        parts.append(nut)
    # The bore at the lathe seam can leave a tiny triangular boundary.
    bm = bmesh.new()
    bm.from_mesh(face.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.000001)
    bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=.0000001)
    boundary = [edge for edge in bm.edges if edge.is_boundary]
    if boundary:
        bmesh.ops.holes_fill(bm, edges=boundary, sides=3)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    assert all(edge.is_manifold for edge in bm.edges), 'Open wheel face after boring'
    bm.to_mesh(face.data)
    bm.free()
    bevel(face, .0008)
    for polygon in face.data.polygons:
        polygon.use_smooth = False
    satin = bpy.data.materials['Z31 wheel alloy'].copy()
    satin.name = 'Z31 wheel machined silver'
    shader = next(node for node in satin.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = .38
    face.data.materials[0] = satin
    parts.append(face)
    parts.append(lathe('WHEEL_FR_hub', [(0, .075), (.09, .075), (.09, .081), (0, .081)], 'Z31 exterior black trim', collection))
    parts.append(lathe('WHEEL_FR_gold_ring', [(.144, .073), (.195, .073), (.195, .079), (.144, .079)], 'Z31 wheel gold', collection))
    vertices, faces = [], []
    for index in range(20):
        angle = index * 2 * math.pi / 20
        start = len(vertices)
        for x in (.078, .102):
            for radius, shift in ((.146, -.030), (.146, .042), (.195, .115), (.195, .045)):
                vertices.append((x, radius * math.cos(angle + shift), radius * math.sin(angle + shift)))
        faces.extend(tuple(start + j for j in indices) for indices in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)))
    fins = mesh_object('WHEEL_FR_fins', vertices, faces, 'Z31 wheel alloy', collection)
    bevel(fins, .0008)
    parts.append(fins)
    parts.append(lathe('WHEEL_FR_cap', [(0, .096), (.0215, .096), (.0225, .102), (.019, .105), (0, .1055)], 'Z31 wheel alloy', collection))
    for radius in (.238, .283):
        parts.append(lathe('WHEEL_FR_sidewall_' + str(radius), [(radius-.0008, .1122), (radius, .1130), (radius+.0008, .1122)], 'Z31 tyre rubber', collection))
    for part in parts:
        part.parent = bpy.data.objects['WHEEL_FR_pivot']
        part['basis'] = 'P225/50R16 nominal tire; 16 inch bead; wheel face estimated from RM es19-05/07'
    for tag in ('FL', 'RR', 'RL'):
        for part in parts:
            copy = part.copy()
            copy.data = part.data
            copy.name = part.name.replace('WHEEL_FR_', 'WHEEL_' + tag + '_')
            collection.objects.link(copy)
            copy.parent = bpy.data.objects['WHEEL_' + tag + '_pivot']
    frame['wheels_stance_revision'] = 'Anniversary wheels and stance 1'
    frame['stance_body_lift_m'] = BODY_LIFT
    frame['stance_basis'] = 'P225/50R16 nominal radius, 1435/1455mm tracks, 2320mm wheelbase. Uniform body lift equals tire radius increase.'
    bpy.context.view_layer.update()
    print('Built four linked wheels. Body lift', BODY_LIFT, 'm. Car assemblies moved', len(moved))


def capture(phase, view):
    scene = bpy.context.scene
    scene.camera = bpy.data.objects['SOLVED_cam_' + view + ('_front_right' if view == 'rm05' else '_rear_left')]
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 1440, 1080
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    output = Path(bpy.data.filepath).parent / 'wheels-stance-review'
    output.mkdir(exist_ok=True)
    scene.render.filepath = str(output / (phase + '-' + view + '.png'))
    # Legacy reference meshes use viewport-only hiding in the master file.
    # Match that visibility in both sets of camera renders.
    flags = {obj: obj.hide_render for obj in scene.objects if obj.type in ('MESH', 'FONT')}
    try:
        for obj in flags:
            if not obj.visible_get():
                obj.hide_render = True
        bpy.ops.render.render(write_still=True)
    finally:
        for obj, hidden in flags.items():
            obj.hide_render = hidden
    print('Captured', scene.render.filepath)
