"""Run through the live Blender MCP. Isolated library; never saves the open car.

Input is exported from createCoastWayfindingPlan(). All signs are original
project artwork, modelled here. Re-running replaces only this generated scene.
"""
import bpy, json, math
from pathlib import Path
from mathutils import Vector, Matrix

ROOT=Path(r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31')
AUTHOR=ROOT/'authoring'/'journey'
OUT=ROOT/'public'/'journey'
PLAN=json.loads((AUTHOR/'coast-wayfinding-plan.json').read_text(encoding='utf-8'))
NAME='Coast / wayfinding library'
PREFIX='CW_'
old_scene=bpy.context.window.scene
old_path=bpy.data.filepath
previous=bpy.data.scenes.get(NAME)
if previous and not previous.get('coast_wayfinding_generated'):
    raise RuntimeError('Refusing to replace an unmarked artist scene')
if previous:
    for ob in list(previous.objects):
        if ob.name.startswith(PREFIX) and len(ob.users_scene)==1:
            bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.scenes.remove(previous)
scene=bpy.data.scenes.new(NAME)
scene['coast_wayfinding_generated']=True
scene['description']='Restrained night-road wayfinding / departure, fork, tunnel, bay rest and home'
scene.unit_settings.system='METRIC'
bpy.context.window.scene=scene
collection=bpy.data.collections.new('Coast wayfinding / runtime')
scene.collection.children.link(collection)
materials={}
def material(key,color,rough=.6,metal=.0,emission=0):
    mat=bpy.data.materials.new(PREFIX+key)
    mat.use_nodes=True
    bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value=(*color,1)
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Emission Color'].default_value=(*color,1)
    bs.inputs['Emission Strength'].default_value=emission
    mat.diffuse_color=(*color,1)
    materials[key]=mat
material('Midnight enamel',(.015,.045,.049),.50,.12)
material('Brushed supports',(.18,.22,.23),.48,.55)
material('Reflective ivory',(.76,.82,.73),.5,0,.40)
material('Harbor mint',(.17,.64,.47),.44,0,.65)
material('Tunnel amber',(.81,.47,.16),.5,0,.55)
material('Homeward concrete',(.18,.21,.23),.85)
buffers={}
def buffer(station,mat):
    return buffers.setdefault((station,mat),{'verts':[],'faces':[]})
def bpoint(p):return (p[0],-p[2],p[1])
def poly(station,mat,verts,faces):
    buf=buffer(station,mat);offset=len(buf['verts'])
    buf['verts'].extend(bpoint(p) for p in verts)
    buf['faces'].extend(tuple(i+offset for i in face) for face in faces)
def basis(anchor):
    h=anchor['heading'];return Vector((math.cos(h),0,-math.sin(h))),Vector((-math.sin(h),0,-math.cos(h)))
def at(anchor,side=0,height=0,along=0):
    right,forward=basis(anchor)
    return Vector((anchor['x'],anchor['y']+height,anchor['z']))+right*side+forward*along
def box(anchor,mat,side,height,along,width,tall,depth):
    right,forward=basis(anchor);center=at(anchor,side,height,along)
    verts=[center+right*x+Vector((0,y,0))+forward*z for x,y,z in [(-width/2,-tall/2,-depth/2),(width/2,-tall/2,-depth/2),(width/2,tall/2,-depth/2),(-width/2,tall/2,-depth/2),(-width/2,-tall/2,depth/2),(width/2,-tall/2,depth/2),(width/2,tall/2,depth/2),(-width/2,tall/2,depth/2)]]
    # Right/up/forward is left handed (forward points away from a sign face).
    faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2),(0,4,7,3),(1,2,6,5)]
    poly(anchor['id'],mat,verts,[tuple(reversed(face)) for face in faces])
def text(anchor,body,side,height,size,max_width,mat='Reflective ivory',along=-.071):
    curve=bpy.data.curves.new(PREFIX+'temporary lettering','FONT')
    curve.body=body;curve.size=size;curve.resolution_u=2
    enums={i.identifier for i in curve.bl_rna.properties['align_x'].enum_items}
    if 'CENTER' in enums:curve.align_x='CENTER'
    ob=bpy.data.objects.new(PREFIX+'temporary lettering',curve);collection.objects.link(ob)
    right,forward=basis(anchor)
    rb=Vector(bpoint(right));up=Vector((0,0,1));normal=rb.cross(up)
    matrix=Matrix((rb,up,normal)).transposed().to_4x4()
    matrix.translation=Vector(bpoint(at(anchor,side,height,along)))
    ob.matrix_world=matrix;bpy.context.view_layer.update()
    if ob.dimensions.x>max_width:ob.scale*=max_width/ob.dimensions.x
    deps=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(ob.evaluated_get(deps),depsgraph=deps)
    mesh.transform(ob.matrix_world)
    verts=[(v.co.x,v.co.z,-v.co.y) for v in mesh.vertices]
    poly(anchor['id'],mat,verts,[tuple(f.vertices) for f in mesh.polygons])
    bpy.data.objects.remove(ob,do_unlink=True);bpy.data.meshes.remove(mesh);bpy.data.curves.remove(curve)
def arrow(anchor,side,height,direction,size=.38,along=-.09):
    right,forward=basis(anchor);center=at(anchor,side,height,along)
    points=[(-.4,-.18),(.10,-.18),(.10,-.42),(.60,0),(.10,.42),(.10,.18),(-.4,.18)]
    verts=[center+right*(x*direction*size)+Vector((0,y*size,0)) for x,y in points]
    poly(anchor['id'],'Reflective ivory',verts,[tuple(range(len(verts)))])

for a in PLAN['anchors']:
    h,w,t=a['panelHeight'],a['width'],a['height']
    accent='Tunnel amber' if a['accent']=='amber' else 'Harbor mint'
    # The fork plate re-faces the existing gantry; it gets no duplicate poles.
    if a.get('overlay'):
        along=-.22
        box(a,'Midnight enamel',0,h,along,w,t,.06)
        box(a,accent,0,h+t/2-.065,along-.037,w-.12,.055,.014)
        box(a,'Brushed supports',0,h,along-.043,.025,t-.2,.012)
        for side,title,sub in [(-2.2,a['lines'][0],a['lines'][2]),(2.2,a['lines'][1],a['lines'][3])]:
            text(a,title,side,h+.19,.64,3.7,along=along-.05)
            text(a,sub,side,h-.53,.29,3.8,along=along-.05)
            arrow(a,-4.82 if side<0 else 4.82,h+.40,-1 if side<0 else 1,.55,along=along-.055)
        continue
    # Steel stands and a slim double-skin enamel panel; supports remain outside
    # all road masks. Emission is confined to lettering/edge slivers, no lights.
    for side in (-w*.31,w*.31):
        box(a,'Brushed supports',side,(h+t/2)/2,.025,.065,h+t/2,.065)
    box(a,'Brushed supports',0,h,.035,w+.045,t+.045,.075)
    box(a,'Midnight enamel',0,h,-.015,w,t,.052)
    box(a,accent,-w/2+.065,h,-.049,.055,t-.12,.018)
    # A small route serial gives the furniture a recurring identity, not a HUD.
    title_size=.48 if len(a['lines'][0])<12 else .38
    text(a,a['lines'][0],0,h+.11,title_size,w-.40)
    if len(a['lines'])>1:text(a,a['lines'][1],0,h-.32,.20,w-.44)
    if len(a['lines'])>2:text(a,a['lines'][2],0,h-.49,.13,w-.40)
    for side in (-w/2+.14,w/2-.14):box(a,'Brushed supports',side,h+t/2-.12,-.058,.028,.028,.014)

# The homeward part previously read as an unbounded wet apron. Low kerbs and
# occasional reflectors trace the existing road, stopping before the shared
# city seam. Every visible vertex is authored here, outside the road's width.
for chunk in PLAN.get('edgeChunks',[]):
    station=chunk['id'];half=chunk['width']/2
    for a,b in zip(chunk['points'],chunk['points'][1:]):
        for side in (-1,1):
            verts=[]
            for p in (a,b):
                right=Vector((math.cos(p['heading']),0,-math.sin(p['heading'])))
                for height in (0,.16):
                    for offset in (half+.26,half+.54):
                        verts.append(Vector((p['x'],p['y']+height,p['z']))+right*(offset*side))
            faces=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
            poly(station,'Homeward concrete',verts,faces if side>0 else [tuple(reversed(face)) for face in faces])
    for p in chunk['points']:
        if round(p['distance'])%12:continue
        for side in (-1,1):
            post={'id':station,'x':p['x']+math.cos(p['heading'])*(half+.68)*side,'y':p['y'],'z':p['z']-math.sin(p['heading'])*(half+.68)*side,'heading':p['heading']}
            box(post,'Homeward concrete',0,.35,0,.10,.70,.13)
            box(post,'Reflective ivory',0,.56,-.073,.085,.16,.012)

runtime=[];triangles=0
for (station,mat),buf in buffers.items():
    mesh=bpy.data.meshes.new(PREFIX+station+' / '+mat)
    mesh.from_pydata(buf['verts'],[],buf['faces']);mesh.update();mesh.materials.append(materials[mat]);mesh.calc_loop_triangles();triangles+=len(mesh.loop_triangles)
    ob=bpy.data.objects.new(PREFIX+station+' / '+mat,mesh);collection.objects.link(ob)
    ob['coastStation']=station;ob['collisionHeightIgnore']=True
    runtime.append(ob)
for ob in scene.objects:ob.select_set(False)
for ob in runtime:ob.select_set(True)
bpy.context.view_layer.objects.active=runtime[0]
OUT.mkdir(parents=True,exist_ok=True);AUTHOR.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'coast-wayfinding.glb'),export_format='GLB',use_selection=True,use_active_scene=True,export_cameras=False,export_lights=False,export_extras=True,export_yup=True,export_apply=False,export_animations=False,export_draco_mesh_compression_enable=True)
# A library write serializes only this scene and dependencies. The open car
# filename and unsaved work are never saved over or switched to another file.
bpy.data.libraries.write(str(AUTHOR/'Coast-Wayfinding.blend'),{scene},fake_user=True,compress=True)
summary={'stations':len(PLAN['anchors']),'drawBatches':len(runtime),'triangles':triangles,'bytes':(OUT/'coast-wayfinding.glb').stat().st_size,'openFilePreserved':old_path,'source':'Blender-authored original geometry and text','parking':PLAN['parking']}
(OUT/'coast-wayfinding-metadata.json').write_text(json.dumps({'summary':summary,**PLAN},indent=2),encoding='utf-8')
bpy.context.window.scene=old_scene
if bpy.data.filepath!=old_path:raise RuntimeError('Unexpected active file change')
print('COAST_WAYFINDING_EXPORTED',json.dumps(summary))
