"""Tactile night-drive keepsakes. Run only through the user's live Blender MCP.

All new geometry is isolated; prints are UV surfaces for runtime canvas artwork.
The open master file, current scene, and unsaved work are preserved.
"""
import bpy, math, json
from pathlib import Path
from mathutils import Vector

ROOT=Path(r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31')
AUTHOR=ROOT/'authoring'/'night-memory'
OUT=ROOT/'public'/'props'
NAME='Night memory / tactile library'
PREFIX='NM_'
old_scene=bpy.context.window.scene;old_path=bpy.data.filepath
previous=bpy.data.scenes.get(NAME)
if previous and not previous.get('night_memory_generated'):
    raise RuntimeError('Refusing to replace an artist-authored scene')
if previous:
    for ob in list(previous.objects):
        if ob.name.startswith(PREFIX) and len(ob.users_scene)==1:bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.scenes.remove(previous)
scene=bpy.data.scenes.new(NAME);scene['night_memory_generated']=True
scene.unit_settings.system='METRIC';scene.unit_settings.scale_length=1
bpy.context.window.scene=scene
collection=bpy.data.collections.new('Night memory / runtime props');scene.collection.children.link(collection)
nodes={};mats={};buffers={};prints={}
def bpoint(p):return (p[0],-p[2],p[1])
def node(name,parent=None,position=(0,0,0)):
    ob=bpy.data.objects.new(PREFIX+name,None);collection.objects.link(ob)
    if parent:ob.parent=nodes[parent]
    ob.location=bpoint(position);nodes[name]=ob
    return ob
def material(name,color,rough=.7,metal=0):
    mat=bpy.data.materials.new(PREFIX+name);mat.use_nodes=True
    bs=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=rough;bs.inputs['Metallic'].default_value=metal
    mat.diffuse_color=(*color,1);mats[name]=mat
material('Wallet oxblood vinyl',(.11,.037,.025),.56)
material('Wallet charcoal lining',(.048,.055,.052),.96)
material('Wallet tobacco piping',(.23,.125,.07),.72)
material('Wallet nickel hardware',(.36,.39,.37),.32,.75)
material('Cassette charcoal shell',(.055,.069,.070),.52)
material('Cassette window',(.015,.022,.019),.3)
material('Cassette ivory reels',(.63,.65,.57),.52)
material('Paper edges',(.66,.61,.48),.94)
for name in ['walletCover','walletCard','cassetteLabel','walletControls','receiptFront','receiptBack','postcardFront','postcardBack']:
    material('print_'+name,(.82,.79,.68),.94)
def buffer(parent,mat):return buffers.setdefault((parent,mat),{'verts':[],'faces':[],'uv':[]})
def poly(parent,mat,verts,faces,uv=None):
    buf=buffer(parent,mat);n=len(buf['verts']);buf['verts'].extend(bpoint(p) for p in verts)
    buf['uv'].extend(uv or [(0,0)]*len(verts));buf['faces'].extend(tuple(i+n for i in face) for face in faces)
def perimeter(w,d,radius,steps=5):
    result=[]
    for cx,cz,start in [(w/2-radius,d/2-radius,0),(-w/2+radius,d/2-radius,90),(-w/2+radius,-d/2+radius,180),(w/2-radius,-d/2+radius,270)]:
        for j in range(steps+1):
            angle=math.radians(start+j*90/steps)
            result.append((cx+radius*math.cos(angle),cz+radius*math.sin(angle)))
    return result
def slab(parent,mat,w,d,h,center=(0,0,0),radius=.003,bevel=.0007):
    bevel=min(bevel,h*.4);verts=[]
    for y,inset in [(-h/2,bevel),(-h/2+bevel,0),(h/2-bevel,0),(h/2,bevel)]:
        for x,z in perimeter(w-inset*2,d-inset*2,max(.0002,radius-inset)):
            verts.append((center[0]+x,center[1]+y,center[2]+z))
    n=len(verts)//4;faces=[tuple(range(n-1,-1,-1))]
    for layer in range(3):
        for i in range(n):j=(i+1)%n;faces.append((layer*n+i,layer*n+j,(layer+1)*n+j,(layer+1)*n+i))
    faces.append(tuple(3*n+i for i in range(n)))
    # The perimeter above is counter-clockwise in X/Z; +Y is its back side.
    poly(parent,mat,verts,[tuple(reversed(f)) for f in faces])
def ring(parent,mat,w,d,inner_w,inner_d,y0,y1,radius=.009):
    outer=perimeter(w,d,radius);inner=perimeter(inner_w,inner_d,max(.002,radius-(w-inner_w)/2));n=len(outer)
    verts=[(x,y,z) for loop,y in [(outer,y0),(outer,y1),(inner,y1),(inner,y0)] for x,z in loop]
    faces=[]
    for i in range(n):
        j=(i+1)%n
        for a,b in [(0,1),(1,2),(2,3),(3,0)]:faces.append((a*n+i,a*n+j,b*n+j,b*n+i))
    poly(parent,mat,verts,[tuple(reversed(f)) for f in faces])
def plane(parent,key,w,d,y,center=(0,0),back=False,uv_range=(0,1)):
    x,z=center;verts=[(x-w/2,y,z-d/2),(x+w/2,y,z-d/2),(x+w/2,y,z+d/2),(x-w/2,y,z+d/2)]
    lo,hi=uv_range
    uv=[(lo,0 if back else 1),(hi,0 if back else 1),(hi,1 if back else 0),(lo,1 if back else 0)]
    poly(parent,'print_'+key,verts,[(0,1,2,3) if back else (0,3,2,1)],uv)
def disk(parent,mat,x,y,z,outer,inner=0,segments=20):
    verts=[]
    for radius in (outer,inner):
        for i in range(segments):a=i/segments*math.tau;verts.append((x+math.cos(a)*radius,y,z+math.sin(a)*radius))
    faces=[]
    for i in range(segments):j=(i+1)%segments;faces.append((i,segments+i,segments+j,j))
    poly(parent,mat,verts,faces)

node('wallet_root');node('wallet_lid_hinge','wallet_root',(0,.026,-.064))
node('receipt_root');node('postcard_root')
# Soft folio base with a real recessed lining, rounded lip and tobacco piping.
slab('wallet_root','Wallet oxblood vinyl',.190,.128,.006,(0,.003,0),.011,.0015)
ring('wallet_root','Wallet oxblood vinyl',.190,.128,.174,.112,.005,.024,.011)
slab('wallet_root','Wallet charcoal lining',.172,.110,.0012,(0,.0065,0),.006,.0003)
ring('wallet_root','Wallet tobacco piping',.188,.126,.1858,.1238,.0224,.0241,.010)
# A hinge and two cover skins preserve the fold rather than faking a flat tablet.
slab('wallet_lid_hinge','Wallet oxblood vinyl',.190,.128,.004,(0,0,.064),.011,.0012)
slab('wallet_lid_hinge','Wallet charcoal lining',.174,.112,.0008,(0,-.0021,.064),.006,.0002)
plane('wallet_lid_hinge','walletCover',.152,.093,.00225,(0,.064))
plane('wallet_lid_hinge','walletCard',.151,.087,-.00265,(0,.064),True)
# Small retaining corner tabs frame the handwritten J-card without covering it.
for x in (-.082,.082):
    slab('wallet_lid_hinge','Wallet oxblood vinyl',.010,.094,.0016,(x,-.0027,.064),.002,.0004)
slab('wallet_root','Wallet oxblood vinyl',.170,.006,.008,(0,.020,-.062),.002,.001)
slab('wallet_root','Wallet nickel hardware',.012,.007,.003,(.094,.014,.034),.002,.0008)
slab('wallet_root','Wallet oxblood vinyl',.019,.010,.002,(.095,.012,.044),.003,.0006)
# One selected cassette, properly smaller than the wallet, with real open hubs.
slab('wallet_root','Cassette charcoal shell',.102,.064,.012,(0,.014,-.009),.003,.001)
plane('wallet_root','cassetteLabel',.092,.035,.02015,(0,-.021))
slab('wallet_root','Cassette window',.067,.019,.00065,(0,.0204,.010),.003,.0002)
for x in (-.021,.021):
    disk('wallet_root','Cassette ivory reels',x,.02085,.010,.0063,.0032)
    disk('wallet_root','Cassette window',x,.0209,.010,.00315,0,12)
slab('wallet_root','Cassette charcoal shell',.067,.006,.0016,(0,.0202,.023),.001,.0005)
# Physical browsing tabs on the base. The print surface uses one small atlas.
actions={}
for name,x,w,uv in [('prev',-.057,.028,(0,.25)),('next',-.021,.028,(.25,.5)),('load',.045,.060,(.5,1))]:
    slab('wallet_root','Wallet charcoal lining',w,.020,.004,(x,.012,.048),.003,.0008)
    plane('wallet_root','walletControls',w-.002,.018,.01415,(x,.048),False,uv)
    actions[name]={'min':[x-w/2,.0095,.037],'max':[x+w/2,.0185,.059],'position':[x,.01415,.048],'normal':[0,1,0]}

def paper(parent,front,back,w,d,curl):
    rows,cols=24,4;top=[];bottom=[];uv_top=[];uv_bottom=[]
    for j in range(rows+1):
        v=j/rows;z=(v-.5)*d
        for i in range(cols+1):
            u=i/cols;x=(u-.5)*w
            # Slight curl, soft lengthwise crease and irregular torn ends. The
            # same topology supplies both printed sides; no z-fighting sheets.
            end=abs(v-.5)*2
            y=.0007+curl*end**3+.00035*math.sin(v*math.pi*3)*(u-.5)
            if j in (0,rows):z0=z+(.0005 if i%2 else -.0005)
            else:z0=z
            top.append((x,y,z0));bottom.append((x,y-.00035,z0))
            uv_top.append((u,1-v));uv_bottom.append((u,v))
    stride=cols+1;faces=[]
    for j in range(rows):
        for i in range(cols):a=j*stride+i;faces.append((a,a+stride,a+stride+1,a+1))
    poly(parent,'print_'+front,top,faces,uv_top)
    poly(parent,'print_'+back,bottom,[tuple(reversed(f)) for f in faces],uv_bottom)
    perimeter_indices=[i for i in range(cols+1)]+[j*stride+cols for j in range(1,rows+1)]+[rows*stride+i for i in range(cols-1,-1,-1)]+[j*stride for j in range(rows-1,0,-1)]
    n=len(top);verts=top+bottom;edges=[]
    for i,a in enumerate(perimeter_indices):b=perimeter_indices[(i+1)%len(perimeter_indices)];edges.append((a,b,b+n,a+n))
    poly(parent,'Paper edges',verts,edges)
paper('receipt_root','receiptFront','receiptBack',.072,.144,.004)
paper('postcard_root','postcardFront','postcardBack',.150,.100,.0008)

runtime=[];triangles=0
for (parent,mat),buf in buffers.items():
    mesh=bpy.data.meshes.new(PREFIX+parent+' / '+mat);mesh.from_pydata(buf['verts'],[],buf['faces']);mesh.update();mesh.materials.append(mats[mat])
    uv=mesh.uv_layers.new(name='Artwork UV')
    for polygon in mesh.polygons:
        for loop in polygon.loop_indices:uv.data[loop].uv=buf['uv'][mesh.loops[loop].vertex_index]
    mesh.calc_loop_triangles();triangles+=len(mesh.loop_triangles)
    ob=bpy.data.objects.new(PREFIX+parent+' / '+mat,mesh);collection.objects.link(ob);ob.parent=nodes[parent]
    ob['collisionHeightIgnore']=True
    if mat.startswith('print_'):ob['nightMemoryTexture']=mat.removeprefix('print_')
    runtime.append(ob)
nodes['wallet_root']['nightMemoryItem']='wallet';nodes['receipt_root']['nightMemoryItem']='receipt';nodes['postcard_root']['nightMemoryItem']='postcard'
nodes['wallet_lid_hinge']['nightMemoryHinge']='wallet'
def bounds(root):
    bpy.context.view_layer.update();points=[]
    for ob in root.children_recursive:
        if ob.type=='MESH':points.extend(root.matrix_world.inverted() @ (ob.matrix_world @ Vector(corner)) for corner in ob.bound_box)
    # Convert Blender local coordinates to the item's runtime X/Y-up/Z frame.
    points=[(p.x,p.z,-p.y) for p in points]
    return {'min':[min(p[i] for p in points) for i in range(3)],'max':[max(p[i] for p in points) for i in range(3)]}
closed=bounds(nodes['wallet_root']);nodes['wallet_lid_hinge'].rotation_euler.x=-math.radians(150)
opened=bounds(nodes['wallet_root']);nodes['wallet_lid_hinge'].rotation_euler.x=0
for key in ['wallet','receipt','postcard']:
    nodes[key+'_root']['nightMemoryBounds']=json.dumps(closed if key=='wallet' else bounds(nodes[key+'_root']))
nodes['wallet_root']['nightMemoryOpenBounds']=json.dumps(opened)
nodes['wallet_root']['nightMemoryActions']=json.dumps(actions)
for ob in scene.objects:ob.select_set(False)
for ob in [*nodes.values(),*runtime]:ob.select_set(True)
bpy.context.view_layer.objects.active=nodes['wallet_root']
OUT.mkdir(parents=True,exist_ok=True);AUTHOR.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'night-memory-kit.glb'),export_format='GLB',use_selection=True,use_active_scene=True,export_cameras=False,export_lights=False,export_extras=True,export_yup=True,export_apply=False,export_animations=False,export_draco_mesh_compression_enable=True)
bpy.data.libraries.write(str(AUTHOR/'Night-Memory-Kit.blend'),{scene},fake_user=True,compress=True)
summary={'triangles':triangles,'meshBatches':len(runtime),'materials':len(mats),'bytes':(OUT/'night-memory-kit.glb').stat().st_size,'openFilePreserved':old_path,'items':{key:{'root':PREFIX+key+'_root','bounds':closed if key=='wallet' else bounds(nodes[key+'_root'])} for key in ['wallet','receipt','postcard']},'walletOpenBounds':opened,'walletActions':actions,'printOrientation':'Front +Y; back text upright after local X flip pi','license':'Original project-authored models; printed artwork is runtime canvas.'}
(OUT/'night-memory-kit-metadata.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
bpy.context.window.scene=old_scene
if bpy.data.filepath!=old_path:raise RuntimeError('Active file changed unexpectedly')
print('NIGHT_MEMORY_KIT_EXPORTED',json.dumps(summary))
