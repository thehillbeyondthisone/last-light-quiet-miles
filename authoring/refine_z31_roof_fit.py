"""Separate fitted glazing, painted pillars and roof seals on the stance review copy.

Existing exterior stations retain the silhouette. Window contours and trim widths
are estimates from RM es19-05/07. Thin glass uses an Eevee Fresnel approximation.
"""
import bpy
import bmesh
import json
import math
from pathlib import Path
from mathutils import Vector

FRAME = bpy.data.objects['FACTORY_frame_origin']
LIFT = FRAME['stance_body_lift_m']
STATIONS = sorted(json.loads(bpy.data.objects['BLOCK_body']['stations']), reverse=True)
PAINT = bpy.data.materials['Z31 paint silver']
RUBBER = bpy.data.materials['Z31 exterior black trim']
LINER = bpy.data.materials['Z31 headliner cloth']
COLLECTION = None


def station(y):
    for a, b in zip(STATIONS, STATIONS[1:]):
        if b[0] <= y <= a[0]:
            t = (a[0] - y) / (a[0] - b[0])
            return [a[i] + t * (b[i] - a[i]) for i in range(1, 9)]
    raise ValueError(y)


def roof(u, y):
    _, _, _, _, _, width, edge, crown = station(y)
    return Vector((u * width, y, edge + (crown - edge) * (1 - u*u)))


def side(sign, y, z):
    _, _, _, belt_width, belt, roof_width, edge, _ = station(y)
    t = (z - belt) / max(.005, edge - belt)
    return Vector((sign * (belt_width + t * (roof_width - belt_width)), y, z))


def windscreen(u, v):
    return Vector((u * (.72 - .17*v), -.74 - .53*v - .008 * (1-u*u)*math.sin(math.pi*v),
                   .857 + .325*v + (.028 + .005*v) * (1-u*u)))


def make_mesh(name, vertices, faces, material, outward=(0, 0, 1), thickness=.003):
    vertices = [Vector(v) for v in vertices]
    a, b, c = (vertices[i] for i in faces[0][:3])
    if (b-a).cross(c-a).dot(Vector(outward)) < 0:
        faces = [tuple(reversed(face)) for face in faces]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(material)
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    COLLECTION.objects.link(obj)
    obj.parent = FRAME
    obj.location.z = LIFT
    obj['basis'] = 'Shared exterior stations; aperture and seal widths estimated from RM es19-05 and es19-07'
    if thickness:
        modifier = obj.modifiers.new('Panel thickness inward', 'SOLIDIFY')
        modifier.thickness = thickness
        modifier.offset = -1
    return obj


def patch(name, function, rect, material, outward=(0, 0, 1), nu=24, nv=12, thickness=.003):
    u0, u1, v0, v1 = rect
    vertices = [function(u0+(u1-u0)*i/nu, v0+(v1-v0)*j/nv)
                for j in range(nv+1) for i in range(nu+1)]
    faces = [(j*(nu+1)+i, j*(nu+1)+i+1, (j+1)*(nu+1)+i+1, (j+1)*(nu+1)+i)
             for j in range(nv) for i in range(nu)]
    return make_mesh(name, vertices, faces, material, outward, thickness)


def rectangular_ring(name, function, outer, inner, material, outward=(0, 0, 1)):
    u0, u1, v0, v1 = outer
    a, b, c, d = inner
    for suffix, rect in [('front',(u0,u1,v0,c)), ('rear',(u0,u1,d,v1)),
                         ('left',(u0,a,c,d)), ('right',(b,u1,c,d))]:
        patch(name+'_'+suffix, function, rect, material, outward, nu=20, nv=3)


def thin_glass(name, strength):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    clear = nodes.new('ShaderNodeBsdfTransparent')
    clear.inputs['Color'].default_value = (.80, .87, .88, 1)
    surface = nodes.new('ShaderNodeBsdfPrincipled')
    surface.inputs['Base Color'].default_value = (.005, .008, .010, 1)
    surface.inputs['Roughness'].default_value = .18
    surface.inputs['Metallic'].default_value = 0
    surface.inputs['Coat Weight'].default_value = 0
    surface.inputs['Specular IOR Level'].default_value = .015
    fresnel = nodes.new('ShaderNodeFresnel')
    fresnel.inputs['IOR'].default_value = 1.46
    factor = nodes.new('ShaderNodeMath')
    factor.operation = 'ADD'
    factor.inputs[1].default_value = strength
    mix = nodes.new('ShaderNodeMixShader')
    links.new(fresnel.outputs[0], factor.inputs[0])
    links.new(factor.outputs[0], mix.inputs[0])
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(surface.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs['Surface'])
    modes = [item.identifier for item in material.bl_rna.properties['surface_render_method'].enum_items]
    if 'DITHERED' in modes:
        material.surface_render_method = 'DITHERED'
    material.use_transparent_shadow = False
    material.diffuse_color = (.17, .23, .25, .4)
    return material


def outline_surface(name, sign, outline, inner, glass):
    def points(poly):
        return [side(sign, y, z) for y, z in poly]
    outer3, inner3 = points(outline), points(inner)
    faces = [(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    make_mesh(name+'_paint',outer3+inner3,faces,PAINT,(sign,0,0))
    center = sum(inner3, Vector())/4
    gasket_inner = [center + (v-center)*.955 for v in inner3]
    # A slight outward offset keeps the rubber edge clear of the painted reveal.
    make_mesh(name+'_seal',inner3+gasket_inner,faces,RUBBER,(sign,0,0),.002)
    # Bilinear patch follows the door and quarter panel's changing tumblehome.
    def glazing(u, v):
        return gasket_inner[0].lerp(gasket_inner[1],v).lerp(gasket_inner[3].lerp(gasket_inner[2],v),u)
    patch(name+'_glass',glazing,(0,1,0,1),glass,(sign,0,0),nu=16,nv=16,thickness=0)


def replace_upper_shell(body):
    # Resolve the original closed body's Boolean cuts before opening its roof.
    # Boolean modifiers on an opened cage can create spurious door-cut faces.
    bpy.context.view_layer.update()
    evaluated = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
    finished = bpy.data.meshes.new_from_object(evaluated, preserve_all_data_layers=True,
                                              depsgraph=bpy.context.evaluated_depsgraph_get())
    body.modifiers.clear()
    body.data = finished
    bm = bmesh.new()
    bm.from_mesh(finished)
    obsolete = []
    for face in bm.faces:
        center = face.calc_center_median()
        if not -3 < center.y < -.74:
            continue
        if all(vertex.co.z >= station(max(-3.0,min(-.74,vertex.co.y)))[4]-.008 for vertex in face.verts):
            obsolete.append(face)
    bmesh.ops.delete(bm, geom=obsolete, context='FACES')
    bm.to_mesh(finished)
    bm.free()
    print('Removed resolved upper faces',len(obsolete))


def build():
    global COLLECTION
    assert Path(bpy.data.filepath).name == 'Z31-300ZX-wheels-stance.blend'
    assert bpy.data.collections.get('22_ROOF_FIT') is None, 'Roof pass already applied'
    COLLECTION = bpy.data.collections.new('22_ROOF_FIT')
    bpy.context.scene.collection.children.link(COLLECTION)
    body = bpy.data.objects['BODY_shell']
    assert len(body.data.polygons) == 888
    replace_upper_shell(body)
    old_names = ['SHELL_windscreen','SHELL_header','SHELL_rear_hoop','SHELL_ttop_centre_bar']
    for tag in ('left','right'):
        old_names.extend('SHELL_'+part+'_'+tag for part in ('a_pillar','b_pillar','ttop_glass'))
    for name in old_names:
        bpy.data.objects.remove(bpy.data.objects[name],do_unlink=True)
    glass = thin_glass('Z31 roof fitted thin glass', .14)
    smoked = thin_glass('Z31 roof fitted mirrored T-top', .38)

    rectangular_ring('ROOF_windscreen_painted_reveal',windscreen,(-1,1,0,1),(-.975,.975,.025,.975),PAINT,(0,1,1))
    rectangular_ring('ROOF_windscreen_rubber',windscreen,(-.975,.975,.025,.975),(-.95,.95,.05,.95),RUBBER,(0,1,1))
    patch('ROOF_windscreen_glass',windscreen,(-.95,.95,.05,.95),glass,(0,1,1),nu=32,nv=24,thickness=0)
    patch('ROOF_front_header_paint',roof,(-1,1,-1.33,-1.27),PAINT)
    patch('ROOF_rear_hoop_paint',roof,(-1,1,-2.05,-1.92),PAINT)
    patch('ROOF_center_spine_paint',roof,(-.115,.115,-1.92,-1.33),PAINT)
    for tag, sign in [('left',-1),('right',1)]:
        low, high = (-1,-.115) if sign < 0 else (.115,1)
        outer=(low,high,-1.92,-1.33)
        inner=(low+.020,high-.020,-1.902,-1.348)
        rectangular_ring('ROOF_ttop_'+tag+'_seal',roof,outer,inner,RUBBER)
        patch('ROOF_ttop_'+tag+'_glass',roof,inner,smoked,thickness=0)
        door_outer=[(-.80,station(-.80)[4]),(-1.33,station(-1.33)[6]),(-1.91,station(-1.91)[6]),(-2.09,station(-2.09)[4])]
        door_inner=[(-.84,.858),(-1.343,1.169),(-1.879,1.177),(-2.045,.879)]
        outline_surface('ROOF_door_'+tag,sign,door_outer,door_inner,glass)
        quarter_outer=[(-2.05,station(-2.05)[6]),(-3.0,station(-3.0)[6]),(-3.0,station(-3.0)[4]),(-2.18,station(-2.18)[4])]
        quarter_inner=[(-2.115,1.146),(-2.87,.951),(-2.86,.907),(-2.224,.899)]
        outline_surface('ROOF_quarter_'+tag,sign,quarter_outer,quarter_inner,glass)
        pillar=[side(sign,*door_outer[2]),side(sign,*quarter_outer[0]),side(sign,*quarter_outer[3]),side(sign,*door_outer[3])]
        make_mesh('ROOF_b_pillar_'+tag,pillar,[(0,1,2,3)],PAINT,(sign,0,0),.012)
        # Bridge the windscreen edge to the side window's leading edge.
        a=[windscreen(sign,0),windscreen(sign,1),side(sign,*door_outer[1]),side(sign,*door_outer[0])]
        make_mesh('ROOF_a_pillar_'+tag,a,[(0,1,2,3)],PAINT,(sign,1,0),.008)
        base=[windscreen(sign,0),side(sign,-.74,station(-.74)[4]),side(sign,*door_outer[0])]
        make_mesh('ROOF_a_pillar_foot_'+tag,base,[(0,1,2)],PAINT,(sign,1,0),.008)
        # Interior A-pillar trim shares the windscreen curvature, inset into the cabin.
        def inner_a(u,v,sign=sign):
            p=windscreen(sign*u,v)
            p.x-=sign*.006
            p.y-=.010
            p.z-=.012
            return p
        patch('ROOF_inner_a_'+tag,inner_a,(.95,1,.025,.98),LINER,(sign,0,0),nu=3,nv=24,thickness=.006)
        visor=bpy.data.objects['SHELL_visor_'+tag]
        visor.location.y-=.18
        visor.location.z+=.027
    # Full hatch glass has its own surround and no interior duplicate pane.
    rectangular_ring('ROOF_hatch_paint',roof,(-1,1,-3,-2.05),(-.93,.93,-2.98,-2.075),PAINT)
    rectangular_ring('ROOF_hatch_seal',roof,(-.93,.93,-2.98,-2.075),(-.91,.91,-2.962,-2.093),RUBBER)
    patch('ROOF_hatch_glass',roof,(-.91,.91,-2.962,-2.093),glass,nu=32,nv=30,thickness=0)
    def lining(u,y):
        p=roof(u,y)
        p.z-=.032
        return p
    patch('ROOF_inner_header',lining,(-.94,.94,-1.34,-1.29),LINER,thickness=.008)
    patch('ROOF_inner_rear_hoop',lining,(-.94,.94,-2.02,-1.94),LINER,thickness=.008)
    patch('ROOF_inner_spine',lining,(-.10,.10,-1.94,-1.34),LINER,thickness=.008)
    # Fitted B-pillar lining, following the exterior band's lean.
    for tag,sign in [('left',-1),('right',1)]:
        points=[side(sign,-1.93,1.181),side(sign,-2.025,1.166),side(sign,-2.15,.878),side(sign,-2.10,.875)]
        for p in points:
            p.x-=sign*.035
            p.z-=.020
        make_mesh('ROOF_inner_b_'+tag,points,[(0,1,2,3)],LINER,(-sign,0,0),.008)
    FRAME['roof_fit_revision']='Separate glazing and fitted pillars 1'
    FRAME['roof_trim_fit_revision']=1
    FRAME['roof_fit_limitations']='Aperture shapes estimated from two photos; thin glass Fresnel approximation for Eevee; no factory interior measurements'
    bpy.context.view_layer.update()
    print('New fitted objects',len(COLLECTION.objects))


def fit_existing_trim():
    """Upgrade the earlier review's low stowed visors and overly inset A trim."""
    assert 'roof_trim_fit_revision' not in FRAME, 'Upper trim already fitted'
    for tag, sign in [('left', -1), ('right', 1)]:
        bpy.data.objects['SHELL_visor_'+tag].location.z += .045
        trim = bpy.data.objects['ROOF_inner_a_'+tag]
        assert len(trim.data.vertices) == 100
        for row in range(25):
            v = .025 + .955 * row / 24
            for column in range(4):
                u = .95 + .05 * column / 3
                point = windscreen(sign*u, v)
                point += Vector((-sign*.006, -.010, -.012))
                trim.data.vertices[row*4+column].co = point
        trim.data.update()
    FRAME['roof_trim_fit_revision'] = 1
    bpy.context.view_layer.update()
    print('Stowed visors fitted below the roof; A trim follows the glass perimeter')


def capture(view):
    scene=bpy.context.scene
    scene.camera=bpy.data.objects['SOLVED_cam_'+view+('_front_right' if view=='rm05' else '_rear_left')]
    scene.render.filepath=str(Path(bpy.data.filepath).parent/'roof-fit-review'/('after-'+view+'.png'))
    bpy.ops.render.render(write_still=True)
    print('Captured',scene.render.filepath)
