"""Author and export Midnight Coast's original road-side scenery.

Run with the East Port project open in Blender. The generated scene is isolated:
the original city kit, Alpine scene and original .blend filename are preserved.
Road centre-lines are shared with the driving model via route-layout.json.
No remote assets, procedural shader dependencies, or paid generation are used.
"""
import bpy
import json
import math
import random
from pathlib import Path
from mathutils import Vector, Matrix

ROOT = Path(globals().get('PROJECT_ROOT', r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31'))
AUTHOR = ROOT / 'authoring' / 'journey'
OUT = ROOT / 'public' / 'journey'
AUTHOR.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)
layout = json.loads((AUTHOR / 'route-layout.json').read_text(encoding='utf-8'))
PREFIX = 'MC_'
SCENE_NAME = 'Midnight Coast / journey'
old_scene = bpy.context.window.scene
original_path = bpy.data.filepath
previous = bpy.data.scenes.get(SCENE_NAME)
if previous and not previous.get('midnight_coast_generated'):
    raise RuntimeError('A hand-authored Midnight Coast scene exists; refusing to replace it.')
if previous:
    # Only this script's generated scene/data are rebuilt. Other scenes survive.
    for ob in list(previous.objects):
        if ob.name.startswith(PREFIX) and len(ob.users_scene) == 1:
            bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.scenes.remove(previous)
scene = bpy.data.scenes.new(SCENE_NAME)
scene['midnight_coast_generated'] = True
scene['description'] = 'East Port, optional elevated urban expressway, amber tunnel and coastal return.'
scene['coordinates'] = 'Metres; Blender (x,-runtime_z,runtime_y). Route JSON is runtime x/y-up/z.'
scene['license'] = 'Original project-authored scenery and geometry.'
bpy.context.window.scene = scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
scene.render.resolution_x = 1440
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
try:
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
except (TypeError, AttributeError):
    pass

rng = random.Random(31331)
world = bpy.data.worlds.new(PREFIX + 'Night air')
world.use_nodes = True
background = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
background.inputs['Color'].default_value = (.025, .043, .08, 1)
background.inputs['Strength'].default_value = .26
scene.world = world

def material(name, color, roughness=.65, metallic=0, emission=None, strength=0):
    mat = bpy.data.materials.new(PREFIX + name)
    mat.use_nodes = True
    bs = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Roughness'].default_value = roughness
    bs.inputs['Metallic'].default_value = metallic
    if emission is not None:
        bs.inputs['Emission Color'].default_value = (*emission, 1)
        bs.inputs['Emission Strength'].default_value = strength
    mat.diffuse_color = (*color, 1)
    return mat

mats = {
    'concrete': material('Salt-weathered concrete', (.18, .21, .23), .85),
    'steel': material('Galvanized rails', (.24, .30, .34), .32, .75),
    'dark': material('Painted midnight steel', (.025, .044, .055), .48, .35),
    'roof': material('Harbor siding', (.08, .13, .15), .65, .45),
    'glass': material('Dark reflective windows', (.014, .038, .057), .16, .48),
    'warm': material('Sodium amber', (.65, .30, .09), .4, 0, (1, .48, .16), 2.2),
    'cold': material('Moon-white lamps', (.48, .63, .66), .3, 0, (.63, .82, 1), 2.8),
    'mint': material('Harbor mint neon', (.1, .48, .38), .35, 0, (.2, 1, .70), 2.0),
    'green': material('Expressway sign enamel', (.022, .12, .10), .5),
    'letters': material('Reflective sign lettering', (.65, .74, .64), .45, 0, (.80, .90, .73), .65),
    'red': material('Port safety red', (.38, .055, .035), .6, .2),
    'land': material('Harbor ground', (.045, .061, .058), .95),
    'water': material('Bay water / runtime replaceable', (.012, .036, .054), .2, .55),
    'asphalt': material('Preview wet asphalt', (.045, .061, .07), .23),
}
for k in ('concrete', 'roof', 'glass'):
    mats[k]['echoFacade'] = k != 'glass'
    mats[k]['cityRole'] = 'window' if k == 'glass' else 'facade'

# Native mesh buffers avoid thousands of bpy operators. Spatial material batches
# keep the runtime draw count bounded while allowing distant scenery to be culled.
buffers = {}
CHUNK = 400
preview_collection = bpy.data.collections.new(PREFIX + 'Preview only / road surfaces')
scene.collection.children.link(preview_collection)
runtime_collection = bpy.data.collections.new(PREFIX + 'Runtime scenery / material chunks')
scene.collection.children.link(runtime_collection)
lights_collection = bpy.data.collections.new(PREFIX + 'Preview lighting and cameras')
scene.collection.children.link(lights_collection)
neon_sources = []

def bpos(p):
    return (p[0], -p[2], p[1])

def buffer(mat, center, group=None):
    chunk = group or f'{math.floor(center[0]/CHUNK)}_{math.floor(center[2]/CHUNK)}'
    key = (chunk, mat)
    if key not in buffers:
        buffers[key] = {'vertices': [], 'faces': [], 'ignore': mat == 'water'}
    return buffers[key]

def poly(vertices, faces, mat, group=None):
    if not vertices:
        return
    center = tuple(sum(v[j] for v in vertices)/len(vertices) for j in range(3))
    buf = buffer(mat, center, group)
    base = len(buf['vertices'])
    buf['vertices'].extend(bpos(p) for p in vertices)
    buf['faces'].extend(tuple(base+i for i in face) for face in faces)

BOX_FACES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]

def cuboid(center, size, mat, yaw=0, group=None):
    sx, sy, sz = (v/2 for v in size)
    c, s = math.cos(yaw), math.sin(yaw)
    local = [(-sx,-sy,-sz),(sx,-sy,-sz),(sx,sy,-sz),(-sx,sy,-sz),
             (-sx,-sy,sz),(sx,-sy,sz),(sx,sy,sz),(-sx,sy,sz)]
    # Faces use Blender's handedness after xyz -> x,-z,y conversion.
    vertices = [(center[0]+x*c+z*s, center[1]+y, center[2]-x*s+z*c) for x,y,z in local]
    poly(vertices, BOX_FACES, mat, group)

def beam(a, b, radius, mat='steel', sides=6, group=None):
    va, vb = Vector(a), Vector(b)
    axis = (vb-va).normalized()
    cross = axis.cross(Vector((0,1,0)))
    if cross.length < .001:
        cross = axis.cross(Vector((1,0,0)))
    u = cross.normalized()*radius
    v = axis.cross(u).normalized()*radius
    vertices = []
    for center in (va,vb):
        for i in range(sides):
            q = center+u*math.cos(i*math.tau/sides)+v*math.sin(i*math.tau/sides)
            vertices.append(tuple(q))
    faces = [tuple(reversed(range(sides))), tuple(range(sides,2*sides))]
    faces += [(i,(i+1)%sides,(i+1)%sides+sides,i+sides) for i in range(sides)]
    poly(vertices, faces, mat, group)

def basis(samples, index):
    p = samples[index]
    a, b = samples[max(0,index-1)], samples[min(len(samples)-1,index+1)]
    dx, dz = b['x']-a['x'], b['z']-a['z']
    length = max(.001, math.hypot(dx,dz))
    return p, (-dz/length, 0, dx/length), (dx/length, 0, dz/length)

def offset(p, right, side=0, up=0, forward=None, along=0):
    return (p['x']+right[0]*side+(forward[0]*along if forward else 0),
            p.get('y',0)+up,
            p['z']+right[2]*side+(forward[2]*along if forward else 0))

def aligned_box(p, right, forward, side, up, along, size, mat):
    center = offset(p,right,side,up,forward,along)
    yaw = math.atan2(-right[2],right[0])
    cuboid(center,size,mat,yaw)

def road_ribbon(samples, left, right, dy, mat, preview=False):
    vertices = []
    for i in range(len(samples)):
        p,r,f = basis(samples,i)
        vertices.extend([offset(p,r,left,dy),offset(p,r,right,dy)])
    faces = [(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(samples)-1)]
    if preview:
        mesh = bpy.data.meshes.new(PREFIX+'Preview road')
        mesh.from_pydata([bpos(v) for v in vertices],[],faces)
        mesh.materials.append(mats[mat])
        ob=bpy.data.objects.new(PREFIX+'Preview road',mesh)
        preview_collection.objects.link(ob)
    else:
        # Split by short strips to keep buffers' spatial chunk assignments useful.
        for i,face in enumerate(faces):
            poly([vertices[v] for v in face],[(0,1,2,3)],mat)

def text_mesh(body, center, right, forward, max_width, size=.8, mat='letters'):
    curve = bpy.data.curves.new(PREFIX+'Sign lettering','FONT')
    curve.body=body
    curve.size=size
    curve.align_x='CENTER'
    curve.align_y='CENTER'
    curve.resolution_u=2
    curve.extrude=.004
    ob=bpy.data.objects.new(PREFIX+'Sign lettering',curve)
    scene.collection.objects.link(ob)
    ob.location=bpos(center)
    # Local X = across road, local Y = up, local Z = toward approaching driver.
    r=Vector(bpos(right));u=Vector((0,0,1));normal=r.cross(u)
    matrix=Matrix((r,u,normal)).transposed().to_4x4()
    ob.rotation_euler=matrix.to_euler()
    bpy.context.view_layer.update()
    if ob.dimensions.x>max_width:
        ob.scale*=max_width/ob.dimensions.x
    depsgraph=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(ob.evaluated_get(depsgraph),depsgraph=depsgraph)
    mesh.transform(ob.matrix_world)
    vertices=[(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
    poly(vertices,[tuple(p.vertices) for p in mesh.polygons],mat)
    bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    bpy.data.curves.remove(curve)

def gantry(samples,index,width,title,sub='EAST PORT / KEEP LEFT',mat='green'):
    p,r,f=basis(samples,index)
    top=p.get('y',0)+6.8
    for side in (-width*.60,width*.60):
        a=offset(p,r,side,.1);b=offset(p,r,side,7)
        beam(a,b,.11,'steel',8)
    beam(offset(p,r,-width*.60,7),offset(p,r,width*.60,7),.13,'steel',8)
    aligned_box(p,r,f,0,5.65,0,(min(11,width),2,.13),mat)
    # Font faces upstream, against the direction of travel.
    at=offset(p,r,0,5.90,f,-.085)
    text_mesh(title,at,r,f,min(10,width-1),.62)
    at=offset(p,r,0,5.20,f,-.09)
    text_mesh(sub,at,r,f,min(10,width-1),.32)

def road_conflict(position, own_segment, height=1.2):
    """Road furniture must also clear the other branch at forks and merges."""
    x,y,z=position
    for segment in layout['segments']:
        if segment['id']==own_segment:
            continue
        radius=segment.get('width',12)/2+.7
        for a,b in zip(segment['samples'],segment['samples'][1:]):
            if x<min(a['x'],b['x'])-radius or x>max(a['x'],b['x'])+radius or z<min(a['z'],b['z'])-radius or z>max(a['z'],b['z'])+radius:
                continue
            dx,dz=b['x']-a['x'],b['z']-a['z']
            t=max(0,min(1,((x-a['x'])*dx+(z-a['z'])*dz)/max(.001,dx*dx+dz*dz)))
            road_y=a.get('y',0)+(b.get('y',0)-a.get('y',0))*t
            if y+height<road_y+.35 or y>road_y+2.2:
                continue
            if math.hypot(x-a['x']-dx*t,z-a['z']-dz*t)<radius:
                return True
    return False

def lamp(p,r,f,width,zone,index,segment_id):
    side=(-1 if index%2 else 1)*(width/2+1.1)
    base=offset(p,r,side,0)
    height=7.8 if zone=='highway' else 6.5
    if road_conflict(base,segment_id,height+.4):
        return
    top=offset(p,r,side,height)
    end=offset(p,r,side-math.copysign(2.1,side),height+.2)
    cuboid((base[0],base[1]+.14,base[2]),(.6,.28,.6),'concrete')
    beam(base,top,.065,'steel',8)
    beam(top,end,.075,'steel',6)
    lens=(end[0],end[1]-.15,end[2])
    cuboid(end,(.72,.17,1.35),'dark')
    cuboid(lens,(.60,.035,1.16),'warm' if zone in ('harbor','local','tunnel') else 'cold')
    neon_sources.append({'position':list(lens),'color':[1,.50,.2] if zone in ('harbor','local','tunnel') else [.55,.75,1],'power':.4,'name':'Midnight Coast / roadside lamp'})

segments = layout['segments']
covered_samples=[]
for segment in segments:
    samples=segment['samples']
    width=segment.get('width',12)
    zone={'approach':'city','local':'harbor','highway':'highway','return':'coast'}.get(segment['id'],'coast')
    if len(samples)<2:
        continue
    road_ribbon(samples,-width/2,width/2,.025,'asphalt',True)
    # A raised deck has real thickness/underside. Surface is runtime wet pavement.
    for i in range(0,len(samples)-1):
        p,r,f=basis(samples,i)
        q=samples[i+1]
        length=math.dist((p['x'],p.get('y',0),p['z']),(q['x'],q.get('y',0),q['z']))
        if p.get('y',0)>1:
            mid={k:(p.get(k,0)+q.get(k,0))/2 for k in ('x','y','z')}
            aligned_box(mid,r,f,0,-.44,0,(width+.8,.7,length+.15),'concrete')
        if p.get('covered'):
            covered_samples.append((segment,i))
        # Rail sections have open lower sightlines; concrete bases frame the bay.
        d=p.get('distance',i*3)
        remaining=segment.get('length',samples[-1].get('distance',0))-d
        at_junction=(segment['id'] in ('local','highway') and min(d,remaining)<35) or (segment['id']=='return' and (d<35 or remaining<35))
        in_city=zone=='city' or p.get('zone')=='East Port'
        if not in_city and not at_junction and i%3==0:
            q=samples[min(len(samples)-1,i+3)]
            _,r2,f2=basis(samples,min(len(samples)-1,i+3))
            for side in (-1,1):
                rail_start=offset(p,r,side*(width/2+.35))
                # Keep the seaward overlook entrance open. This follows its
                # actual bay interval, not a visually disconnected driveway.
                open_bay=segment['id']=='return' and rail_start[0]>p['x']+.1 and any(
                    min(p['z'],q['z'])<=bay['z']+bay.get('length',60)/2+5 and
                    max(p['z'],q['z'])>=bay['z']-bay.get('length',60)/2-5
                    for bay in layout.get('parkingBays',[]))
                if open_bay:
                    continue
                rail_end=offset(q,r2,side*(width/2+.35))
                rail_middle=tuple((a+b)/2 for a,b in zip(rail_start,rail_end))
                if any(road_conflict(at,segment['id']) for at in (rail_start,rail_middle,rail_end)):
                    continue
                for h in (.55,1.05):
                    beam(offset(p,r,side*(width/2+.35),h),offset(q,r2,side*(width/2+.35),h),.065,'steel',6)
                beam(offset(p,r,side*(width/2+.35),.05),offset(p,r,side*(width/2+.35),1.12),.045,'steel',6)
                if i%12==0:
                    aligned_box(p,r,f,side*(width/2+.29),.75,0,(.10,.16,.14),'warm' if side<0 else 'cold')
        # Elevated pier supports are independent of the animated road-top shader.
        if p.get('y',0)>2 and i%16==0:
            for side in (-width*.30,width*.30):
                base=offset(p,r,side,-p.get('y',0)-.5)
                top=offset(p,r,side,-.9)
                beam(base,top,.50,'concrete',8)
            aligned_box(p,r,f,0,-1.1,0,(width*.85,.55,1.2),'concrete')
    last_lamp=-1e9
    lamp_index=0
    for i,p in enumerate(samples):
        d=p.get('distance',i*3)
        interval=34 if zone=='highway' else 48 if zone=='city' else 42
        if d-last_lamp>=interval and not p.get('covered'):
            _,r,f=basis(samples,i)
            lamp(p,r,f,width,zone,lamp_index,segment['id'])
            lamp_index+=1
            last_lamp=d
    if segment['id']=='approach':
        sign_index=min(range(len(samples)),key=lambda k:abs(samples[k].get('distance',0)-185))
        gantry(samples,sign_index,width,'HARBOR  <   |   >  EXPRESSWAY',
               'LOCAL STREETS        BAY / TUNNEL')
    if zone=='highway':
        for fraction,title,sub in [(.07,'BAY EXPRESSWAY','COAST / HARBOR / EAST PORT'),(.52,'MIDNIGHT COAST','KEEP GOING  /  TAKE THE LONG WAY'),(.85,'EAST PORT / HARBOR','EXIT AHEAD   >>')]:
            gantry(samples,min(len(samples)-2,int(len(samples)*fraction)),width,title,sub)

# Closed tunnel shell follows the exact shared covered flags. The roof is solid
# and intentionally participates in the existing GPU collision-height texture.
for segment,i in covered_samples:
    samples=segment['samples'];width=segment.get('width',16)
    if i>=len(samples)-1:
        continue
    p,r,f=basis(samples,i);q=samples[i+1]
    length=math.hypot(q['x']-p['x'],q['z']-p['z'])+.15
    mid={k:(p.get(k,0)+q.get(k,0))/2 for k in ('x','y','z')}
    aligned_box(mid,r,f,0,6.2,0,(width+2,.5,length),'concrete')
    for side in (-1,1):
        aligned_box(mid,r,f,side*(width/2+1),3.05,0,(.7,6.1,length),'concrete')
        aligned_box(mid,r,f,side*(width/2+.61),.65,0,(.08,.22,length),'warm')
    if i%5==0:
        aligned_box(mid,r,f,0,5.85,0,(width+.7,.23,.30),'dark')
        for side in (-1,1):
            aligned_box(mid,r,f,side*(width*.3),5.64,0,(.42,.10,2.2),'warm')
        neon_sources.append({'position':list(offset(mid,r,0,5.4)),
                             'color':[1,.43,.12],'power':.65,
                             'name':'Midnight Coast / tunnel sodium lamp'})
    if i%14==0:
        for side in (-1,1):
            aligned_box(mid,r,f,side*(width/2+.55),2.8,0,(.08,.55,.95),'mint')

# Coastal land shelf and a low water plane. The game can replace MC_water's
# material with its TSL ocean node without another reflection render target.
# One shared shoreline authority ends the land exactly at the seawall.
# The slight bulge around the overlook leaves its whole 46 m parking footprint
# on solid land. Water lies below the land shelf, never as a second ground top.
shore=[(850,-1500),(850,-1000),(800,-850),(785,-680),(725,-530),
       (695,-450),(695,-100),(707,-55),(707,55),(695,110),(690,180),
       (610,340),(480,380),(260,400)]
coastline=[(-1500,-1500),*shore,(-1500,600)]
poly([(x,-.65,z) for x,z in coastline],[tuple(reversed(range(len(coastline))))],'land','terrain')
poly([(600,-2.5,-1700),(3200,-2.5,-1700),(3200,-2.5,1800),(600,-2.5,1800)],[(0,3,2,1)],'water','ocean')

# Low wall and open rail preserve the seated driver's view across the bay.
for a,b in zip(shore,shore[1:]):
    dx,dz=b[0]-a[0],b[1]-a[1]
    length=math.hypot(dx,dz)
    yaw=math.atan2(dx,dz)
    cuboid(((a[0]+b[0])/2,-1.3,(a[1]+b[1])/2),(1.2,3.4,length),'concrete',yaw)
    for j in range(max(1,int(length/12))):
        t=(j+.5)/max(1,int(length/12))
        x,z=a[0]+dx*t,a[1]+dz*t
        beam((x,.4,z),(x,1.05,z),.045,'steel',6)
        if j:
            tt=(j-.5)/max(1,int(length/12))
            beam((a[0]+dx*tt,.98,a[1]+dz*tt),(x,.98,z),.045,'steel',6)

def warehouse(x,z,w=50,d=35,h=13,number=1):
    cuboid((x,h/2,z),(w,h,d),'roof')
    cuboid((x,h+.25,z),(w+1.5,.5,d+1.5),'dark')
    # Pitched roof silhouette, gutters and repeated vertical ribs read from road.
    for dx in range(int(-w/2),int(w/2)+1,5):
        cuboid((x+dx,h/2,z-d/2-.08),(.12,h,.16),'steel')
    cuboid((x,h*.75,z-d/2-.15),(w*.88,.7,.16),'warm')
    for dx in (-w*.27,w*.27):
        cuboid((x+dx,2.6,z-d/2-.15),(w*.25,5.2,.24),'dark')
        for yy in (1.5,2.3,3.1,3.9):
            cuboid((x+dx,yy,z-d/2-.30),(w*.25,.06,.10),'steel')
    for _ in range(3):
        dx,dz=rng.uniform(-w*.35,w*.35),rng.uniform(-d*.3,d*.3)
        cuboid((x+dx,h+1.1,z+dz),(3,1.7,2.8),'concrete')
        beam((x+dx,h+1.9,z+dz),(x+dx,h+3,z+dz),.42,'steel',8)
    text_mesh(f'PORT {number:02d}',(x,h*.57,z-d/2-.35),(1,0,0),(0,0,1),w*.6,2.5,'letters')

# PORT 07 sits between the local street and rising ramp. Its old 44 m facade
# crossed the west highway lane at road heights 6-7 m, including the lit band.
# Keep its west wall fixed and set the east wall back from the whole ramp.
for i,(x,z,w,d,h) in enumerate([(370,80,62,38,13),(425,140,70,40,15),(280,170,46,33,11),
                               (500,-365,52,35,14),(430,-410,45,33,12),(-105,-345,40,35,11),
                               (27,-430,28,29,10),(210,-480,46,30,11)]):
    warehouse(x,z,w,d,h,i+1)

# Container stacks and loading-yard furniture create a readable working harbor.
for row in range(4):
    for col in range(7):
        x,z=330+col*13,40+row*17
        levels=1+(col+row)%2
        for level in range(levels):
            cuboid((x,1.45+level*2.9,z),(12.2,2.8,2.45),'roof' if (col+row)%3 else 'red')
        for dx in (-5.6,5.6):
            cuboid((x+dx,1.45,z-1.26),(.10,2.65,.10),'steel')

def crane(x,z,scale=1,rotation=0):
    # Portal legs, truss top, long jib, diagonal tension cables and red beacons.
    def pt(dx,dy,dz):
        c,s=math.cos(rotation),math.sin(rotation)
        return (x+(dx*c+dz*s)*scale,dy*scale,z+(-dx*s+dz*c)*scale)
    for sx in (-1,1):
        for sz in (-1,1):
            beam(pt(sx*12,0,sz*8),pt(sx*7,30,sz*5),.65*scale,'roof',8)
    beam(pt(-8,30,0),pt(8,30,0),1.1*scale,'roof',8)
    beam(pt(-8,31,0),pt(42,31,0),.55*scale,'steel',6)
    beam(pt(-8,34,0),pt(42,34,0),.55*scale,'steel',6)
    for k in range(10):
        xx=-8+k*5
        beam(pt(xx,31,0),pt(xx+5,34,0),.13*scale,'steel',6)
        beam(pt(xx,34,0),pt(xx+5,31,0),.13*scale,'steel',6)
    beam(pt(0,30,0),pt(0,44,0),.5*scale,'roof',6)
    beam(pt(0,44,0),pt(42,34,0),.045*scale,'steel',4)
    beam(pt(0,44,0),pt(-8,34,0),.045*scale,'steel',4)
    beam(pt(30,32,0),pt(30,8,0),.045*scale,'steel',4)
    cuboid(pt(30,7,0),(2*scale,2*scale,2*scale),'roof')
    cuboid(pt(0,44.3,0),(.35*scale,.35*scale,.35*scale),'red')

# Concrete working piers connect the cranes to the tightened shoreline.
for pier_z,pier_length in ((170,72),(-180,64),(-400,58)):
    cuboid((742,-.85,pier_z),(110,2.1,pier_length),'concrete')
    for px in (703,725,747,769,791):
        cuboid((px,.32,pier_z+pier_length/2-.9),(.45,.6,.45),'dark')
        for pz in (pier_z-pier_length/2+2,pier_z+pier_length/2-2):
            beam((px,-3,pz),(px,-1.5,pz),.33,'steel',8)

crane(735,170,1.2,-.4)
crane(735,-180,1.5,-.25)
crane(740,-400,1,-.1)

def ship(x,z,length=100):
    # Long low hull, stepped bridge, deck lights and antenna silhouette.
    cuboid((x,-.4,z),(length,3.5,18),'dark',.06,'ships')
    cuboid((x,1.8,z),(length*.9,1.2,16),'roof',.06,'ships')
    for level in range(4):
        cuboid((x-length*.29,3.5+level*2.3,z),(20-level*2,2.2,13-level),'concrete',.06,'ships')
        cuboid((x-length*.29,3.7+level*2.3,z-6.6+level*.5),(18-level*2,.6,.10),'warm',.06,'ships')
    beam((x-length*.29,12,z),(x-length*.29,23,z),.12,'steel',6,'ships')
    for dx in range(int(-length*.3),int(length*.45),8):
        cuboid((x+dx,2.6,z-8),(.22,.22,.22),'warm',group='ships')

ship(1030,-190,115)
ship(1390,-570,170)
ship(1150,430,95)

# Skyline masses are original geometry, with sparse lit windows and roof details.
# Buildings remain beyond collision road margins and read as depth behind the road.
skyline_positions=[(-240-i%5*75,-180-(i//5)*170) for i in range(30)]
skyline_positions += [(230+i%4*95,-1300-(i//4)*60) for i in range(12)]
for i,(x,z) in enumerate(skyline_positions):
    w,d,h=rng.uniform(24,48),rng.uniform(24,45),rng.uniform(35,125)
    cuboid((x,h/2,z),(w,h,d),'roof',group='skyline')
    cuboid((x,h+1,z),(w*.72,2,d*.72),'dark',group='skyline')
    if i%4==0:
        beam((x,h,z),(x,h+12,z),.16,'steel',6,'skyline')
        cuboid((x,h+12,z),(.3,.3,.3),'red',group='skyline')
    for floor in range(3,int(h)-2,5):
        for column in range(2,max(3,int(w)-2),5):
            if rng.random()>.38:
                mat='warm' if rng.random()<.65 else 'cold'
                cuboid((x-w/2+column,floor,z-d/2-.05),(2.1,1.3,.08),mat,group='skyline')
            if rng.random()>.5:
                cuboid((x+w/2+.05,floor,z-d/2+column%max(5,int(d))),(.08,1.3,2.1),'warm',group='skyline')

# The optional overlook is connected by the same map footprint used in gameplay.
parking=layout.get('parkingBays',[])
for bay in parking:
    x,z=bay['x'],bay['z'];y=bay.get('y',0)
    width,length=bay.get('width',38),bay.get('length',60)
    cuboid((x,y-.12,z),(width,.24,length),'concrete')
    for j in range(5):
        cuboid((x+width*.25,y+.02,z-length*.32+j*length*.15),(width*.4,.025,.08),'letters')
    for dz in (-length*.42,length*.42):
        # Long wooden/concrete bench and binocular-style viewing pedestal.
        cuboid((x+width*.35,y+.50,z+dz),(3,.12,.65),'roof')
        for dx in (-1,1):
            cuboid((x+width*.35+dx,y+.22,z+dz),(.15,.5,.6),'steel')
        beam((x+width*.38,y,z+dz-2),(x+width*.38,y+1.2,z+dz-2),.09,'steel',8)
        beam((x+width*.38-.3,y+1.25,z+dz-2),(x+width*.38+.3,y+1.25,z+dz-2),.11,'steel',8)
    # Small late-night service kiosk, canopy and lit vending bays.
    cuboid((x+width*.32,y+1.8,z+length*.32),(8,3.6,5),'roof')
    cuboid((x+width*.32,y+3.8,z+length*.32),(10,.25,7),'dark')
    cuboid((x+width*.32,y+2.2,z+length*.32-2.56),(6,1.8,.12),'warm')
    cuboid((x+width*.32,y+3.5,z+length*.32-3.0),(8,.15,.15),'mint')
    text_mesh('BAY REST / OPEN LATE',(x+width*.32,y+3.1,z+length*.32-2.7),(1,0,0),(0,0,1),7,.48,'letters')
    neon_sources.append({'position':[x+width*.32,y+3,z+length*.32-3],'color':[.2,1,.7],'power':.8,'name':'Bay rest / overlook'})

# Construct final material/chunk objects; object extras guide runtime culling.
runtime_objects=[]
for (chunk,mat),buf in buffers.items():
    mesh=bpy.data.meshes.new(PREFIX+chunk+' / '+mat)
    mesh.from_pydata(buf['vertices'],[],buf['faces'])
    mesh.update()
    mesh.materials.append(mats[mat])
    ob=bpy.data.objects.new(PREFIX+chunk+' / '+mat,mesh)
    runtime_collection.objects.link(ob)
    ob['journeyChunk']=chunk
    ob['journeyMaterial']=mat
    ob['collisionHeightIgnore']=buf['ignore']
    ob['distantScenery']=chunk in ('skyline','ships','terrain','ocean')
    runtime_objects.append(ob)

def camera(name,eye,target,lens=32):
    data=bpy.data.cameras.new(PREFIX+name)
    ob=bpy.data.objects.new(PREFIX+name,data)
    lights_collection.objects.link(ob)
    ob.location=bpos(eye)
    ob.rotation_euler=(Vector(bpos(target))-ob.location).to_track_quat('-Z','Y').to_euler()
    data.lens=lens;data.clip_end=6000
    return ob

camera('Route overview',(1700,1600,900),(200,0,-350),32)
coastal=next((s for s in segments if s['id']=='return'),None)
if coastal:
    samples=coastal['samples']
    i=min(range(len(samples)),key=lambda k:abs(samples[k]['z']+100)+abs(samples[k]['x']-650)*.1)
    p,r,f=basis(samples,i)
    camera('Coastal driver',offset(p,r,0,1.2),offset(p,r,0,1.25,f,45),25)
highway=next((s for s in segments if s.get('zone')=='highway' or 'highway' in s['id']),None)
if highway:
    samples=highway['samples'];i=max(0,min(len(samples)-3,int(len(samples)*.34)))
    p,r,f=basis(samples,i)
    eye=offset(p,r,0,1.2)
    target=offset(samples[min(len(samples)-1,i+15)],r,0,2.0)
    camera('Expressway driver',eye,target,25)
    tunnel=next((i for i,p in enumerate(samples) if p.get('covered')),None)
    if tunnel is not None:
        p,r,f=basis(samples,min(len(samples)-2,tunnel+5))
        camera('Tunnel driver',offset(p,r,0,1.2),offset(p,r,0,1.8,f,35),25)
scene.camera=bpy.data.objects.get(PREFIX+'Route overview')

sun_data=bpy.data.lights.new(PREFIX+'Moon','SUN')
sun_data.energy=1.3;sun_data.color=(.4,.56,.8);sun_data.angle=.15
sun=bpy.data.objects.new(PREFIX+'Moon',sun_data);lights_collection.objects.link(sun)
sun.rotation_euler=(math.radians(30),math.radians(-25),math.radians(-35))
for i,source in enumerate(neon_sources[::3]):
    ld=bpy.data.lights.new(PREFIX+f'Preview lamp {i}','POINT')
    ld.energy=150 if 'overlook' not in source['name'] else 350
    ld.color=source['color'];ld.shadow_soft_size=2
    ob=bpy.data.objects.new(ld.name,ld)
    lights_collection.objects.link(ob);ob.location=bpos(source['position'])

# Reference placement: linked copies of existing East Port source meshes make the
# town entrance legible in Blender, but are excluded from the scenery-only export.
preview_city=bpy.data.collections.new(PREFIX+'Preview only / East Port reference')
scene.collection.children.link(preview_city)
source=bpy.data.scenes.get('East Port - city kit preview')
if source:
    excluded=('EP_RoadSurface','EP_AlleySurface','EP_Puddle','EP_BackgroundHaze')
    reference_meshes=[o for o in source.objects if o.type=='MESH' and not o.name.startswith(excluded)]
    for i in range(3):
        for side,(x,z,yaw) in enumerate([(-5,-32-i*42,math.pi/2),(6,-44-i*42,-math.pi/2)]):
            # Blender ground rotation corresponding to the runtime block yaw.
            transform=Matrix.Translation((x,-z,0)) @ Matrix.Rotation(yaw,4,'Z')
            for original in reference_meshes:
                ob=original.copy();ob.data=original.data
                ob.name=PREFIX+f'Preview EastPort {i}-{side} / '+original.name
                preview_city.objects.link(ob)
                ob.matrix_world=transform @ original.matrix_world

# Explicit selection exports only generated runtime scenery. Temporary changes to
# selection do not alter objects or data in the existing East Port source scene.
for ob in scene.objects:
    ob.select_set(False)
for ob in runtime_objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active=runtime_objects[0]
bpy.ops.export_scene.gltf(filepath=str(OUT/'journey-scenery.glb'),export_format='GLB',
    use_selection=True,use_active_scene=True,export_cameras=False,export_lights=False,
    export_extras=True,export_yup=True,export_apply=False,export_animations=False)
triangles=0
for ob in runtime_objects:
    ob.data.calc_loop_triangles();triangles+=len(ob.data.loop_triangles)
summary={'scene':SCENE_NAME,'originalFile':original_path,'materials':len(mats),
         'drawBatches':len(runtime_objects),'triangles':triangles,
         'bytes':(OUT/'journey-scenery.glb').stat().st_size,
         'spatialChunkMeters':CHUNK,'neonSources':neon_sources,
         'tunnelSampleCount':len(covered_samples),
         'license':'Original project-authored geometry; no external assets.'}
(OUT/'scenery-metadata.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
scene['runtimeSummary']=json.dumps({k:v for k,v in summary.items() if k!='neonSources'})
for ob in scene.objects:
    ob.select_set(False)
# Keep the new journey visible for review; save a copy preserves the original open
# project filename. All previous scenes are retained inside the editable copy too.
bpy.ops.wm.save_as_mainfile(filepath=str(AUTHOR/'Midnight-Coast.blend'),copy=True)
print('MIDNIGHT_COAST_EXPORTED',json.dumps({k:v for k,v in summary.items() if k!='neonSources'}))

