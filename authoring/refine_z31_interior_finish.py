"""Documented cabin-detail and ergonomics pass for the wheels/roof review copy.

Run build() explicitly inside Blender. No saving or rendering is performed.
Dash wrap, hub proportions, belt hardware and hidden surfaces remain photo-based
estimates. Existing control names and the wheel/cluster pivots are preserved.
"""
import bpy
import bmesh
import math
from pathlib import Path
from mathutils import Matrix, Vector

COLLECTION = None
FRAME = None
LIFT = 0.0
BOX_FACES = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]


def material(name, color, roughness=.65, metalness=0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(node for node in mat.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = roughness
    shader.inputs['Metallic'].default_value = metalness
    mat.diffuse_color = (*color, 1)
    return mat


def mesh(name, vertices, faces, mat, parent=None, radius=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    COLLECTION.objects.link(obj)
    obj.parent = parent or FRAME
    if obj.parent == FRAME:
        obj.location.z = LIFT
    if radius:
        bevel = obj.modifiers.new('Soft manufactured edge', 'BEVEL')
        bevel.width = radius
        bevel.segments = 3
        bevel.limit_method = 'ANGLE'
        bevel.angle_limit = math.radians(30)
        bevel.harden_normals = True
    obj['basis'] = 'Estimated from RM es19-11 and Mecum 1984 Anniversary interior photographs; hardware dimensions unmeasured'
    return obj


def box(name, low, high, mat, parent=None, radius=.002):
    a = [min(low[i], high[i]) for i in range(3)]
    b = [max(low[i], high[i]) for i in range(3)]
    vertices = [(a[0],a[1],a[2]),(b[0],a[1],a[2]),(b[0],b[1],a[2]),(a[0],b[1],a[2]),
                (a[0],a[1],b[2]),(b[0],a[1],b[2]),(b[0],b[1],b[2]),(a[0],b[1],b[2])]
    return mesh(name, vertices, BOX_FACES, mat, parent, radius)


def tube(name, points, radius, mat, parent=None, sides=8, closed=False):
    points = [Vector(point) for point in points]
    vertices, faces = [], []
    for index, point in enumerate(points):
        previous = points[(index-1)%len(points)] if closed or index else point
        following = points[(index+1)%len(points)] if closed or index < len(points)-1 else point
        tangent = (following-previous).normalized()
        axis = tangent.cross(Vector((0,0,1)))
        if axis.length < .01:
            axis = tangent.cross(Vector((0,1,0)))
        axis.normalize()
        other = tangent.cross(axis).normalized()
        for side in range(sides):
            angle = 2*math.pi*side/sides
            vertices.append(point + radius*(axis*math.cos(angle)+other*math.sin(angle)))
    for index in range(len(points) if closed else len(points)-1):
        next_index = (index+1)%len(points)
        faces.extend((index*sides+j,index*sides+(j+1)%sides,next_index*sides+(j+1)%sides,next_index*sides+j) for j in range(sides))
    if not closed:
        faces.extend([tuple(reversed(range(sides))),tuple((len(points)-1)*sides+j for j in range(sides))])
    obj = mesh(name,vertices,faces,mat,parent)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def ribbon(name, points, width, mat):
    """Seat belt webbing with closed, 1.2 mm thick edges."""
    points = [Vector(point) for point in points]
    vertices = []
    for index, point in enumerate(points):
        tangent = (points[min(index+1,len(points)-1)]-points[max(0,index-1)]).normalized()
        across = tangent.cross(Vector((1,0,0))).normalized()*width/2
        depth = Vector((.0006,0,0))
        vertices.extend([point-across-depth,point+across-depth,point+across+depth,point-across+depth])
    faces = [(i*4+j,i*4+(j+1)%4,(i+1)*4+(j+1)%4,(i+1)*4+j) for i in range(len(points)-1) for j in range(4)]
    faces += [(3,2,1,0),tuple((len(points)-1)*4+j for j in range(4))]
    return mesh(name,vertices,faces,mat)


def wrap_dash():
    body = bpy.data.objects['DASH_body']
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    finished = bpy.data.meshes.new_from_object(evaluated,preserve_all_data_layers=True,
                                               depsgraph=bpy.context.evaluated_depsgraph_get())
    body.modifiers.clear()
    body.data = finished
    inverse_frame = FRAME.matrix_world.inverted()
    for obj in list(bpy.data.collections['13_DASH'].objects):
        if obj.hide_render or obj.type not in ('MESH','FONT') or '_cut_' in obj.name or obj.parent.name == 'CLUSTER_pivot':
            continue
        def offset(point):
            t = min(1,max(0,(abs(point.x)-.47)/.265))
            return -.055*t*t*(3-2*t)
        if obj.type == 'FONT':
            point = inverse_frame @ obj.matrix_world.translation
            obj.location += obj.parent.matrix_world.inverted().to_3x3() @ (FRAME.matrix_world.to_3x3() @ Vector((0,offset(point),0)))
            continue
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        to_factory = inverse_frame @ obj.matrix_world
        to_local = obj.matrix_world.inverted() @ FRAME.matrix_world
        for vertex in obj.data.vertices:
            point = to_factory @ vertex.co
            point.y += offset(point)
            vertex.co = to_local @ point
        obj.data.update()
    body['basis'] = 'Existing dash resolved and end stations wrapped up to 55 mm toward doors; centre pod hardpoints retained; photo estimate'


def compact_hub():
    """Broader, lower horn pad and its attached switch wings; rim stays on its solved axis."""
    pivot = bpy.data.objects['WHEEL_pivot']
    for obj in bpy.data.collections['11_STEERING_WHEEL'].objects:
        central = obj.name in ('WHEEL_pad','WHEEL_pad_top_step')
        badge = obj.name.startswith('WHEEL_badge_')
        wing = obj.name.startswith(('WHEEL_wing_','WHEEL_sw_','WHEEL_legend_','WHEEL_switch_'))
        # Switch backing plates are named WHEEL_sw_..._well by the original author.
        if not (central or badge or wing):
            continue
        def reshape(point):
            point = point.copy()
            point.y = .84*point.y-.009
            if central:
                point.x *= 1.12
            elif wing:
                point.x += .006 if point.x>0 else -.006
            return point
        if obj.type == 'MESH':
            if obj.data.users > 1:
                obj.data = obj.data.copy()
            to_wheel = pivot.matrix_world.inverted() @ obj.matrix_world
            to_local = to_wheel.inverted()
            for vertex in obj.data.vertices:
                vertex.co = to_local @ reshape(to_wheel @ vertex.co)
            obj.data.update()
        if obj.type == 'FONT':
            # Their origins are directly in the wheel frame, while mesh caps
            # above were reshaped through their own rotated local frames.
            obj.location = reshape(obj.location)
            obj.scale.y *= .84
        obj['finish_note'] = 'Pad shortened and broadened from the Mecum same-trim close-up; dimensions estimated, sightline needs seated validation'


def ignition_on_column(chrome, black):
    pivot = bpy.data.objects['WHEEL_pivot']
    position = pivot.matrix_world @ Vector((.064,-.028,-.15))
    normal = (pivot.matrix_world.to_3x3() @ Vector((1,0,0))).normalized()
    rotation = normal.to_track_quat('Z','Y').to_matrix().to_4x4()
    barrel = bpy.data.objects['DASH_ignition_lock']
    vertices, faces = [], []
    for z,radius in ((0,.018),(.006,.018),(.012,.014)):
        vertices.extend((radius*math.cos(2*math.pi*i/32),radius*math.sin(2*math.pi*i/32),z) for i in range(32))
    faces = [(j*32+i,j*32+(i+1)%32,(j+1)*32+(i+1)%32,(j+1)*32+i) for j in range(2) for i in range(32)]
    faces += [tuple(reversed(range(32))),tuple(range(64,96))]
    data = bpy.data.meshes.new('DASH_ignition_lock_column')
    data.from_pydata(vertices,[],faces)
    data.materials.append(chrome)
    barrel.modifiers.clear()
    barrel.data = data
    barrel.matrix_world = Matrix.Translation(position) @ rotation
    slot = bpy.data.objects['DASH_ignition_key_slot']
    data = bpy.data.meshes.new('DASH_ignition_key_slot_column')
    data.from_pydata([(-.0014,-.0065,0),(.0014,-.0065,0),(.0014,.0065,0),(-.0014,.0065,0)],[],[(0,1,2,3)])
    data.materials.append(black)
    slot.data = data
    slot.modifiers.clear()
    slot.matrix_world = Matrix.Translation(position+normal*.0123) @ rotation
    barrel['basis'] = 'Right side of actual column shroud; pose derived from wheel pivot, barrel dimensions estimated'


def build():
    global COLLECTION, FRAME, LIFT
    assert Path(bpy.data.filepath).name == 'Z31-300ZX-wheels-stance.blend'
    assert not bpy.data.collections.get('24_INTERIOR_FINISH'), 'Interior finish already applied'
    FRAME = bpy.data.objects['FACTORY_frame_origin']
    LIFT = FRAME.get('stance_body_lift_m',0)
    COLLECTION = bpy.data.collections.new('24_INTERIOR_FINISH')
    bpy.context.scene.collection.children.link(COLLECTION)
    black = bpy.data.materials['Z31 dash recess black']
    plastic = bpy.data.materials['Z31 dash moulded plastic']
    leather = bpy.data.materials['Z31 console leather']
    chrome = bpy.data.materials['Z31 chrome']
    webbing = material('Z31 seatbelt woven charcoal',(.012,.013,.015),.9)
    release = material('Z31 seatbelt release red',(.30,.010,.008),.62)
    wrap_dash()
    compact_hub()
    ignition_on_column(chrome,black)

    boot = bpy.data.objects.get('CONSOLE_brake_boot')
    if boot:
        center = sum((v.co for v in boot.data.vertices),Vector())/len(boot.data.vertices)
        for vertex in boot.data.vertices:
            vertex.co.x = center.x+(vertex.co.x-center.x)*1.32
            vertex.co.y = center.y+(vertex.co.y-center.y)*1.30
            vertex.co.z = .468+(vertex.co.z-.468)*1.25
        boot['basis'] = 'Larger flexible leather gaiter from RM cabin photo; section is estimated'

    # The small screen demist outlet alongside the cluster has its own dark recess.
    box('DASH_finish_driver_demister_recess',(-.55,-.749,.850),(-.25,-.737,.855),black,radius=.002)
    for index in range(16):
        x=-.546+index*.018
        box('DASH_finish_driver_demister_rib_'+str(index),(x,-.748,.853),(x+.003,-.738,.856),plastic,radius=.0005)
    box('DASH_finish_driver_knee_panel',(-.66,-.957,.425),(-.18,-.930,.505),plastic,radius=.010)

    for tag,sign,inboard in [('driver',-1,-.125),('passenger',1,.165)]:
        back=bpy.data.objects['SEAT_'+tag+'_back_pivot']
        # The hard seat-back skin follows the original recline pivot.
        vertices=[(-.24,-.128,.035),(.24,-.128,.035),(.205,-.128,.565),(-.205,-.128,.565),
                  (-.24,-.145,.035),(.24,-.145,.035),(.205,-.145,.565),(-.205,-.145,.565)]
        mesh('SEAT_'+tag+'_finish_back_shell',vertices,BOX_FACES,plastic,back,.010)
        tube('SEAT_'+tag+'_finish_back_piping',[(-.252,.019,.032),(.252,.019,.032),(.244,.019,.34),(.210,.006,.575),(-.210,.006,.575),(-.244,.019,.34)],.0028,leather,back,closed=True)
        box('SEAT_'+tag+'_belt_reel',(sign*.653,-2.075,.245),(sign*.705,-1.998,.337),plastic,radius=.008)
        box('SEAT_'+tag+'_belt_upper_guide',(sign*.625,-2.025,1.030),(sign*.650,-1.972,1.075),plastic,radius=.005)
        ribbon('SEAT_'+tag+'_belt_stowed',[(sign*.674,-2.045,.320),(sign*.666,-2.023,.570),(sign*.661,-2.006,.815),(sign*.639,-1.998,1.052)],.043,webbing)
        box('SEAT_'+tag+'_belt_lower_anchor',(sign*.638,-1.837,.275),(sign*.676,-1.795,.304),chrome,radius=.004)
        ribbon('SEAT_'+tag+'_belt_lower_run',[(sign*.639,-1.998,1.049),(sign*.657,-1.934,.783),(sign*.650,-1.864,.518),(sign*.656,-1.817,.292)],.043,webbing)
        box('SEAT_'+tag+'_buckle_stem',(inboard-.010,-1.702,.310),(inboard+.010,-1.674,.425),webbing,radius=.003)
        box('SEAT_'+tag+'_buckle_housing',(inboard-.016,-1.716,.410),(inboard+.016,-1.666,.462),plastic,radius=.005)
        box('SEAT_'+tag+'_buckle_release',(inboard-.012,-1.707,.459),(inboard+.012,-1.674,.465),release,radius=.002)

        # A molded cup behind the existing pull strap gives the grip an actual recess.
        box('DOOR_'+tag+'_finish_pull_cup',(sign*.704,-1.196,.572),(sign*.712,-1.095,.668),black,radius=.009)
        # Rear courtesy lens is retained; add fine molded flutes to the existing lens.
        for index in range(7):
            y=-1.510+index*.008
            box('DOOR_'+tag+'_finish_lens_flute_'+str(index),(sign*.6945,y,.420),(sign*.6965,y+.0018,.446),release,radius=.0005)

    # Estimated latch handles below each removable roof pane, following the fitted roof.
    for tag,sign in [('left',-1),('right',1)]:
        box('ROOF_ttop_'+tag+'_latch_plate',(sign*.451,-1.710,1.171),(sign*.481,-1.610,1.180),plastic,radius=.005)
        box('ROOF_ttop_'+tag+'_latch_handle',(sign*.458,-1.697,1.157),(sign*.474,-1.623,1.173),black,radius=.004)
        box('ROOF_ttop_'+tag+'_latch_pivot',(sign*.450,-1.703,1.168),(sign*.482,-1.688,1.179),chrome,radius=.002)
    FRAME['interior_finish_revision']='Cabin detail and ergonomics 1'
    FRAME['interior_finish_limitations']='Photographic estimates; no factory interior measurements; hub visibility requires seated check; door speaker positions await reference'
    bpy.context.view_layer.update()
    print('Interior finish built',len(COLLECTION.objects),'new details; existing control object names retained')
