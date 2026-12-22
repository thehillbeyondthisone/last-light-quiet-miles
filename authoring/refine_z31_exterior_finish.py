"""Visible exterior completion for the fitted Z31 review copy.

Run build() in the open Z31-300ZX-wheels-stance.blend. This file does not save
or render. Geometry is estimated from RM es19-05/07, with the existing body
stations and wheel locations retained. Headlamp units have their own pivots.
"""
import bpy
import bmesh
import json
import math
from pathlib import Path
from mathutils import Matrix, Vector

COLLECTION_NAME = '23_EXTERIOR_FINISH'
BOX_FACES = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
FRAME = None
COLLECTION = None
LIFT = 0
STATIONS = []


def section(y):
    for a, b in zip(STATIONS, STATIONS[1:]):
        if b[0] <= y <= a[0]:
            t = (a[0]-y)/(a[0]-b[0])
            return [a[i]+t*(b[i]-a[i]) for i in range(1,9)]
    return (STATIONS[0] if y>STATIONS[0][0] else STATIONS[-1])[1:]


def side_x(y,z):
    width, bottom, middle, belt_width, belt, roof_width, roof_edge, _ = section(y)
    points = [(width-.03,bottom+.012),(width-.006,.38),(width,middle),
              (belt_width+.012,belt-.06),(belt_width,belt),(roof_width+.012,roof_edge-.035)]
    for (x0,z0),(x1,z1) in zip(points,points[1:]):
        if z0<=z<=z1:
            return x0+(x1-x0)*(z-z0)/max(1e-6,z1-z0)
    return points[0][0] if z<points[0][1] else points[-1][0]


def hood_z(x,y):
    _,_,_,_,_,width,edge,crown=section(y)
    u=min(1,abs(x)/max(.01,width))
    return edge+(crown-edge)*(1-u*u)


def material(name):
    return bpy.data.materials[name]


def make_mesh(name,vertices,faces,mat,smooth=True,bevel=0,parent=None,origin=None):
    vertices=[Vector(v) for v in vertices]
    if origin is not None:
        vertices=[v-Vector(origin) for v in vertices]
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    mesh.materials.append(material(mat) if isinstance(mat,str) else mat)
    bm=bmesh.new();bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(mesh);bm.free()
    for face in mesh.polygons:
        face.use_smooth=smooth
    obj=bpy.data.objects.new(name,mesh)
    COLLECTION.objects.link(obj)
    obj.parent=parent or FRAME
    obj.location.z=0 if parent else LIFT
    obj['basis']='Photo-estimated exterior assembly, RM es19-05/07; existing body stations and stance retained'
    if bevel:
        modifier=obj.modifiers.new('Small molded edge radius','BEVEL')
        modifier.width=bevel
        modifier.segments=3
        modifier.harden_normals=True
    return obj


def box(name,lo,hi,mat,**kwargs):
    x0,y0,z0=(min(a,b) for a,b in zip(lo,hi))
    x1,y1,z1=(max(a,b) for a,b in zip(lo,hi))
    return make_mesh(name,[(x0,y0,z0),(x1,y0,z0),(x1,y1,z0),(x0,y1,z0),
                           (x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)],BOX_FACES,mat,**kwargs)


def hide(names):
    for name in names:
        obj=bpy.data.objects.get(name)
        if obj:
            obj.hide_render=True
            obj.hide_set(True)


def cut_surface(body,predicate,planes,remove):
    """Split only the local surface patch, then remove its aperture faces."""
    bm=bmesh.new();bm.from_mesh(body.data)
    for point,normal in planes:
        bm.normal_update()
        faces=[face for face in bm.faces if predicate(face)]
        edges={edge for face in faces for edge in face.edges}
        vertices={vertex for edge in edges for vertex in edge.verts}
        bmesh.ops.bisect_plane(bm,geom=list(vertices)+list(edges)+faces,
                              plane_co=point,plane_no=normal,dist=1e-7,
                              clear_inner=False,clear_outer=False)
    bm.normal_update()
    opened=[face for face in bm.faces if predicate(face) and remove(face.calc_center_median())]
    bmesh.ops.delete(bm,geom=opened,context='FACES')
    bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-7)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(body.data);bm.free()
    return len(opened)


def beam(name,x0,x1,path,profile,mat,steps=48):
    vertices=[]
    for i in range(steps+1):
        x=x0+(x1-x0)*i/steps
        vertices.extend((x,path(x)+offset,z) for offset,z in profile)
    count=len(profile)
    faces=[(i*count+j,i*count+(j+1)%count,(i+1)*count+(j+1)%count,(i+1)*count+j)
           for i in range(steps) for j in range(count)]
    faces.extend([tuple(reversed(range(count))),tuple(steps*count+j for j in range(count))])
    return make_mesh(name,vertices,faces,mat)


def boolean_hole(obj,cutter):
    bpy.context.view_layer.update()
    modifier=obj.modifiers.new('Molded indicator aperture','BOOLEAN')
    modifier.operation='DIFFERENCE'
    modifier.object=cutter
    modifier.solver='EXACT'
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter,do_unlink=True)


def ribbed_panel(name,x0,x1,z0,z1,path,mat,ribs=22,depth=.0012):
    # Colored face and its prisms are one mesh to keep the runtime draw count low.
    vertices=[(x0,path(x0),z0),(x1,path(x1),z0),(x1,path(x1),z1),(x0,path(x0),z1)]
    faces=[(0,1,2,3)]
    for i in range(ribs):
        x=x0+(x1-x0)*(i+.5)/ribs
        width=(x1-x0)/ribs*.18
        start=len(vertices)
        vertices.extend([(x-width,path(x),z0+.002),(x,path(x)+depth,z0+.002),
                         (x+width,path(x),z0+.002),(x-width,path(x),z1-.002),
                         (x,path(x)+depth,z1-.002),(x+width,path(x),z1-.002)])
        faces.extend([(start,start+1,start+4,start+3),(start+1,start+2,start+5,start+4)])
    if depth>0:
        faces=[tuple(reversed(face)) for face in faces]
    obj=make_mesh(name,vertices,faces,mat,smooth=False)
    modifier=obj.modifiers.new('Lens thickness','SOLIDIFY')
    modifier.thickness=.003
    modifier.offset=-1
    return obj


def text(name,body,location,size,mat,rotation):
    curve=bpy.data.curves.new(name,'FONT')
    curve.body=body
    curve.size=size
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.extrude=.00015
    obj=bpy.data.objects.new(name,curve)
    COLLECTION.objects.link(obj)
    curve.materials.append(material(mat))
    obj.parent=FRAME
    obj.location=Vector(location)+Vector((0,0,LIFT))
    obj.rotation_euler=rotation
    obj['basis']='Original lettering, photo-estimated scale and placement'
    return obj


def make_headlamps(body):
    count=0
    for sign,tag in [(-1,'L'),(1,'R')]:
        x0,x1=sorted((sign*.39,sign*.685))
        planes=[((x0,0,0),(1,0,0)),((x1,0,0),(1,0,0)),
                ((0,.69,0),(0,1,0)),((0,.849,0),(0,1,0))]
        hood=lambda face: face.normal.z>.22 and face.calc_center_median().y>.58 and abs(face.calc_center_median().x)<.75 and face.calc_center_median().z>.49
        count+=cut_surface(body,hood,planes,lambda p:x0<p.x<x1 and .69<p.y<.849)
        # Deep black bucket beneath the opening, with sloped returns up to the hood.
        outer=[(x0,.69,hood_z(x0,.69)),(x1,.69,hood_z(x1,.69)),
               (x1,.849,hood_z(x1,.849)),(x0,.849,hood_z(x0,.849))]
        lower=[(x0+.008,.701,.506),(x1-.008,.701,.506),
               (x1-.008,.839,.506),(x0+.008,.839,.506)]
        make_mesh('EXT_headlamp_bucket_'+tag,outer+lower,
                  [(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)],
                  'Z31 exterior black trim',smooth=False)
        center=Vector(((x0+x1)/2,.686,hood_z((x0+x1)/2,.686)-.018))
        pivot=bpy.data.objects.new('EXT_headlamp_pivot_'+tag,None)
        COLLECTION.objects.link(pivot)
        pivot.parent=FRAME
        pivot.location=center+Vector((0,0,LIFT))
        pivot.empty_display_size=.04
        pivot['basis']='Photo-estimated semi-retractable unit; +X deployment axis'
        # The lid covers the rear of the well, leaving the lens exposed at rest.
        lid_top=[(x0-.004,.675,hood_z(x0,.675)+.004),(x1+.004,.675,hood_z(x1,.675)+.004),
                 (x1+.004,.772,hood_z(x1,.772)+.012),(x0-.004,.772,hood_z(x0,.772)+.012)]
        lid_bottom=[(x,y,z-.008) for x,y,z in lid_top]
        make_mesh('EXT_headlamp_lid_'+tag,lid_bottom+lid_top,BOX_FACES,'Z31 paint silver',
                  bevel=.0015,parent=pivot,origin=center)
        lens_z=.528
        lens_top=min(hood_z(x0,.80),hood_z(x1,.80))-.010
        box('EXT_headlamp_reflector_'+tag,(x0+.018,.782,lens_z-.004),(x1-.018,.803,lens_top+.004),
            'Z31 chrome',bevel=.003,parent=pivot,origin=center)
        lens=box('EXT_headlamp_lens_'+tag,(x0+.022,.803,lens_z),(x1-.022,.808,lens_top),
                 'Z31 lamp clear',bevel=.003,parent=pivot,origin=center)
        lens['headlamp']=True
        # Thin vertical molded lens ribs, combined into one surface object.
        ribs=[];faces=[]
        for i in range(17):
            x=x0+.025+(x1-x0-.05)*i/16
            j=len(ribs)
            ribs.extend([(x-.0008,.809,lens_z+.003),(x+.0008,.809,lens_z+.003),
                         (x+.0008,.809,lens_top-.003),(x-.0008,.809,lens_top-.003)])
            faces.append((j,j+1,j+2,j+3))
        make_mesh('EXT_headlamp_lens_ribs_'+tag,ribs,faces,'Z31 chrome',smooth=False,parent=pivot,origin=center)
    print('Opened headlamp surface faces',count)


def make_front(body):
    path=lambda x:.938-.135*(abs(x)/.79)**4
    profile=[(-.043,.507),(-.006,.513),(0,.498),(0,.393),(-.008,.379),(-.045,.379)]
    bumper=beam('EXT_front_bumper',-.79,.79,path,profile,'Z31 paint silver')
    for sign,tag in [(-1,'L'),(1,'R')]:
        lo,hi=sorted((sign*.405,sign*.615))
        cutter=box('EXT_indicator_cutter',(lo,.69,.400),(hi,.97,.468),'Z31 exterior black trim')
        boolean_hole(bumper,cutter)
        box('EXT_indicator_recess_'+tag,(lo-.003,.716,.396),(hi+.003,.723,.471),'Z31 exterior black trim')
        ribbed_panel('EXT_indicator_lens_'+tag,lo+.006,hi-.006,.407,.461,
                     lambda x:path(x)-.008,'Z31 lamp amber',ribs=18)
    beam('EXT_front_pinstripe',-.785,.785,path,[(-.003,.378),(.001,.378),(.001,.382),(-.003,.382)],'Z31 paint gold stripe')
    # A genuine opening in the lower front skin exposes a dark radiator cavity.
    lower=lambda face: face.normal.y>.15 and face.calc_center_median().y>.75 and .18<face.calc_center_median().z<.40
    planes=[((-.44,0,0),(1,0,0)),((.44,0,0),(1,0,0)),((0,0,.225),(0,0,1)),((0,0,.355),(0,0,1))]
    cut_surface(body,lower,planes,lambda p:abs(p.x)<.44 and .225<p.z<.355)
    box('EXT_intake_back',(-.445,.708,.22),(.445,.718,.36),'Z31 underbody')
    box('EXT_intake_floor',(-.445,.71,.22),(.445,.925,.228),'Z31 exterior black trim')
    for sign,tag in [(-1,'L'),(1,'R')]:
        box('EXT_intake_side_'+tag,(sign*.438,.71,.225),(sign*.445,.917,.355),'Z31 exterior black trim')
    for z in (.246,.278,.310,.342):
        box('EXT_radiator_louver_'+str(z),(-.425,.726,z-.003),(.425,.736,z+.003),'Z31 exterior black trim',bevel=.001)
    chin_path=lambda x:.919-.125*(abs(x)/.75)**4
    beam('EXT_front_chin',-.75,.75,chin_path,[(-.095,.198),(-.020,.198),(0,.210),(-.008,.229),(-.09,.231)],'Z31 exterior black trim')
    for sign,tag in [(-1,'L'),(1,'R')]:
        vertices=[(sign*.45,.86,.23),(sign*.72,.82,.23),(sign*.75,.71,.21),
                  (sign*.45,.86,.34),(sign*.72,.82,.30),(sign*.75,.71,.23)]
        make_mesh('EXT_airdam_corner_'+tag,vertices,[(0,1,4,3),(1,2,5,4),(0,3,5,2),(0,2,1),(3,4,5)],'Z31 paint lower charcoal')
    box('EXT_front_plate_mount',(-.155,.940,.407),(.155,.947,.489),'Z31 exterior black trim',bevel=.004)


def make_flares():
    # Wide blisters taper into the original body while staying within factory width.
    for axle,cy,radius in [('F',0,.435),('R',-2.32,.450)]:
        for sign,side in [(-1,'L'),(1,'R')]:
            vertices=[]
            segments=64
            rings=[(.342,.858),(.348,.8625),(.360,.861),(.386,None),(radius,None)]
            for i in range(segments+1):
                angle=math.radians(-7+194*i/segments)
                taper=max(0,math.sin(math.pi*i/segments))**.35
                for r,fixed_x in rings:
                    # The broad outer edge narrows at the rocker joins.
                    rr=.342+(r-.342)*(.50+.50*taper)
                    y=cy+rr*math.cos(angle)
                    z=.295+rr*math.sin(angle)
                    skin=side_x(y,z)
                    x=min(.8625,(fixed_x if fixed_x is not None else skin+(.010 if r<radius else .001)))
                    vertices.append((sign*x,y,z))
            count=len(rings)
            faces=[(i*count+j,(i+1)*count+j,(i+1)*count+j+1,i*count+j+1)
                   for i in range(segments) for j in range(count-1)]
            flare=make_mesh('EXT_fender_blister_'+axle+side,vertices,faces,'Z31 paint silver')
            flare.data.materials.append(material('Z31 paint lower charcoal'))
            for polygon in flare.data.polygons:
                if sum(flare.data.vertices[k].co.z for k in polygon.vertices)/len(polygon.vertices)<.382:
                    polygon.material_index=1
            thickness=flare.modifiers.new('Flare edge return','SOLIDIFY')
            thickness.thickness=.003
            thickness.offset=-1


def make_rear():
    path=lambda x:-3.395+.055*(abs(x)/.66)**3
    beam('EXT_tail_panel',-.675,.675,path,[(.015,.610),(0,.610),(0,.807),(.015,.807)],'Z31 exterior black trim')
    for sign,tag in [(-1,'L'),(1,'R')]:
        lo,hi=sorted((sign*.185,sign*.650))
        ribbed_panel('EXT_tail_red_'+tag,lo,hi,.680,.798,lambda x:path(x)-.003,'Z31 tail lamp red',ribs=28,depth=-.0012)
        for name,a,b,mat in [('red',.185,.36,'Z31 tail lamp red'),('reverse',.365,.49,'Z31 lamp clear'),('amber',.495,.65,'Z31 lamp amber')]:
            a,b=sorted((sign*a,sign*b))
            ribbed_panel('EXT_tail_lower_'+name+'_'+tag,a,b,.618,.674,lambda x:path(x)-.003,mat,ribs=12,depth=-.0012)
    ribbed_panel('EXT_tail_center_red',-.180,.180,.768,.798,lambda x:path(x)-.003,'Z31 tail lamp red',ribs=24,depth=-.0012)
    box('EXT_rear_plate_recess',(-.174,-3.392,.620),(.174,-3.368,.764),'Z31 exterior black trim',bevel=.004)
    box('EXT_rear_plate',(-.148,-3.398,.630),(.148,-3.394,.750),'Z31 underbody',bevel=.003)
    rear_path=lambda x:-3.396+.145*(abs(x)/.79)**4
    beam('EXT_rear_bumper',-.79,.79,rear_path,[(.073,.565),(.005,.579),(0,.565),(0,.458),(.008,.443),(.075,.443)],'Z31 paint silver')
    beam('EXT_rear_valance',-.77,.77,rear_path,[(.070,.442),(.004,.442),(0,.405),(.028,.305),(.078,.310)],'Z31 paint lower charcoal')
    beam('EXT_rear_pinstripe',-.785,.785,rear_path,[(.001,.442),(-.001,.442),(-.001,.446),(.001,.446)],'Z31 paint gold stripe')
    # The original exhaust is retained; the new valance gives it a recessed surround.
    text('EXT_rear_NISSAN','NISSAN',(0,-3.400,.782),.021,'Z31 exterior black trim',(math.pi/2,0,0))


def make_wipers_and_rocker_legends():
    for tag,x in [('L',-.43),('R',.18)]:
        a=Vector((x,-.755,hood_z(x,-.74)+.020))
        b=Vector((x+.22,-.785,hood_z(x+.22,-.74)+.022))
        c=Vector((x+.38,-.820,hood_z(x+.38,-.74)+.020))
        vertices=[]
        for p in (a,b,c):
            vertices.extend((p+Vector((0,-.004,-.003)),p+Vector((0,.004,-.003)),
                             p+Vector((0,.004,.003)),p+Vector((0,-.004,.003))))
        faces=[(i*4+j,i*4+(j+1)%4,(i+1)*4+(j+1)%4,(i+1)*4+j) for i in range(2) for j in range(4)]
        faces.extend([(3,2,1,0),(8,9,10,11)])
        make_mesh('EXT_wiper_arm_'+tag,vertices,faces,'Z31 exterior black trim',bevel=.001)
        box('EXT_wiper_blade_'+tag,(b.x-.18,b.y-.009,b.z-.004),(b.x+.20,b.y-.003,b.z+.004),'Z31 exterior black trim',bevel=.002)
    # Lettering follows the sill plane, outside its black molded return.
    for sign,tag in [(-1,'L'),(1,'R')]:
        lettering=text('EXT_turbo_rocker_'+tag,'turbo',(sign*.852,-1.10,.231),.072,'Z31 paint gold stripe',(0,0,0))
        # Text-local X runs fore/aft; its normal points out of the body.
        xaxis=Vector((0,sign,0));yaxis=Vector((0,0,1));normal=xaxis.cross(yaxis)
        lettering.rotation_euler=Matrix((xaxis,yaxis,normal)).transposed().to_euler()
        lettering.scale.x=1.9
        lettering.data.shear=.20
        lettering.data.space_character=1.05


def fix_existing():
    """Fit the applied rear assemblies to the original curved rear skin.

    The original rear end pinches sharply between its last two sections. The
    taillamp assembly therefore needs a real aperture and connecting returns.
    Bumpers retain their closed sections and are fitted around that skin.
    """
    global FRAME,COLLECTION,LIFT,STATIONS
    FRAME=bpy.data.objects['FACTORY_frame_origin']
    COLLECTION=bpy.data.collections[COLLECTION_NAME]
    LIFT=FRAME['stance_body_lift_m']
    STATIONS=sorted(json.loads(bpy.data.objects['BLOCK_body']['stations']),reverse=True)
    if FRAME.get('exterior_rear_fit_revision'):
        print('Rear aperture and bumper fit already applied')
        return
    body=bpy.data.objects['BODY_shell']
    bpy.context.view_layer.update()
    samples={}

    def rear_y(x,z):
        key=(round(x,7),round(z,7))
        if key not in samples:
            hit,point,normal,index=body.ray_cast(Vector((x,-4.0,z)),Vector((0,1,0)),distance=1.4)
            if not hit or point.y> -3.10:
                raise RuntimeError('No rear skin sample at '+str(key))
            samples[key]=point.y
        return samples[key]

    tail_path=lambda x:-3.395+.055*(abs(x)/.66)**3
    outer=[(-.68,.604),(.68,.604),(.68,.813),(-.68,.813)]
    inner=[(-.675,.610),(.675,.610),(.675,.807),(-.675,.807)]
    outer_vertices=[]
    inner_vertices=[]
    for edge in range(4):
        for index in range(32):
            t=index/32
            x=outer[edge][0]+t*(outer[(edge+1)%4][0]-outer[edge][0])
            z=outer[edge][1]+t*(outer[(edge+1)%4][1]-outer[edge][1])
            ix=inner[edge][0]+t*(inner[(edge+1)%4][0]-inner[edge][0])
            iz=inner[edge][1]+t*(inner[(edge+1)%4][1]-inner[edge][1])
            outer_vertices.append((x,rear_y(x,z)-.0006,z))
            inner_vertices.append((ix,tail_path(ix)-.0007,iz))

    original_bumper_path=lambda x:-3.396+.145*(abs(x)/.79)**4
    fitted={}
    for name,height in [('EXT_rear_bumper',.51),('EXT_rear_valance',.36),('EXT_rear_pinstripe',.444)]:
        obj=bpy.data.objects[name]
        offsets={}
        for vertex in obj.data.vertices:
            x=vertex.co.x
            if x not in offsets:
                # A small physical stand-off fits the bumper around the body.
                # Its front return continues into the body at the attachment.
                target=max(-3.396,min(original_bumper_path(x),rear_y(x,height)-.008))
                offsets[x]=target-original_bumper_path(x)
        fitted[name]=offsets

    rear_faces=lambda face:face.calc_center_median().y< -3.18 and face.normal.y<-.08 and .57<face.calc_center_median().z<.85
    planes=[((-.68,0,0),(1,0,0)),((.68,0,0),(1,0,0)),
            ((0,0,.604),(0,0,1)),((0,0,.813),(0,0,1))]
    removed=cut_surface(body,rear_faces,planes,
                        lambda p:abs(p.x)<.68 and .604<p.z<.813)
    assert removed,'Rear skin aperture did not open'
    count=len(outer_vertices)
    faces=[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
    reveal=make_mesh('EXT_tail_aperture_return',outer_vertices+inner_vertices,faces,'Z31 paint silver')
    modifier=reveal.modifiers.new('Painted rear-panel return thickness','SOLIDIFY')
    modifier.thickness=.002
    modifier.offset=-1
    for name,offsets in fitted.items():
        obj=bpy.data.objects[name]
        for vertex in obj.data.vertices:
            vertex.co.y+=offsets[vertex.co.x]
        obj.data.update()
    FRAME['exterior_rear_fit_revision']='Open lamp aperture and skin-fitted wrap bumpers 1'
    bpy.context.view_layer.update()
    print('Opened rear-panel faces',removed,'rear skin samples',len(samples))
    print('Bumper path corrections mm',{
        name:round(min(offsets.values())*1000,2) for name,offsets in fitted.items()})


def build():
    global FRAME,COLLECTION,LIFT,STATIONS
    assert Path(bpy.data.filepath).name=='Z31-300ZX-wheels-stance.blend'
    assert bpy.data.collections.get(COLLECTION_NAME) is None,'Exterior finish already applied'
    FRAME=bpy.data.objects['FACTORY_frame_origin']
    LIFT=FRAME['stance_body_lift_m']
    STATIONS=sorted(json.loads(bpy.data.objects['BLOCK_body']['stations']),reverse=True)
    COLLECTION=bpy.data.collections.new(COLLECTION_NAME)
    bpy.context.scene.collection.children.link(COLLECTION)
    body=bpy.data.objects['BODY_shell']
    assert not body.modifiers,'Run after the fitted-roof pass resolves the body cuts'
    hidden=['BODY_number_plate_front','BODY_air_dam','BODY_tail_panel','BODY_number_plate_rear','BODY_rear_bumper','BODY_rear_valance']
    for tag in ('L','R'):
        hidden.extend('BODY_'+part+'_'+tag for part in ('headlamp_slot','headlamp_glass','turn_signal','tail_lamp','tail_lamp_amber','tail_lamp_reverse'))
    hidden.extend('BODY_arch_lip_'+tag for tag in ('FR','FL','RR','RL'))
    hide(hidden)
    make_headlamps(body)
    make_front(body)
    make_flares()
    make_rear()
    make_wipers_and_rocker_legends()
    fix_existing()
    FRAME['exterior_finish_revision']='Recessed headlamps, molded bumpers and broad flares 1'
    FRAME['exterior_finish_basis']='Photo estimated from RM es19-05/07. Mechanical deployment and panel curvature approximate.'
    bpy.context.view_layer.update()
    print('Exterior finish created',len(COLLECTION.objects),'objects in',COLLECTION_NAME)
