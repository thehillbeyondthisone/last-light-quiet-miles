"""Original Z31-inspired geometry, authored in installed Blender, no photo pixels.
Reference proportions are estimates from the RM 1984 Anniversary automatic photos.
Run Blender --background --factory-startup --python this_file -- PROJECT_ROOT.
Web coordinates: X right, Y up, +Z toward rear seats. Blend uses X,-Z,Y.
"""
import bpy, bmesh, math, json, sys, pathlib, mathutils
from mathutils.bvhtree import BVHTree
root = pathlib.Path(sys.argv[sys.argv.index('--')+1])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
objects=[]

def curve(points, steps=8):
    out=[]; n=len(points)
    for i,p1 in enumerate(points):
        p0,p2,p3=points[(i-1)%n],points[(i+1)%n],points[(i+2)%n]
        for j in range(steps[i] if isinstance(steps,list) else steps):
            t=j/(steps[i] if isinstance(steps,list) else steps); t2=t*t; t3=t2*t
            out.append(tuple(.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3) for k in range(len(p1))))
    return out

def open_curve(points, steps):
    out=[]; n=len(points)
    for i in range(n-1):
        p0,p1,p2,p3=points[max(i-1,0)],points[i],points[i+1],points[min(i+2,n-1)]
        for j in range(steps):
            t=j/steps; t2=t*t; t3=t2*t
            out.append(tuple(.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3) for k in range(len(p1))))
    return out+[points[-1]]

def mesh(name, vertices, faces, mat, parent='car', uvs=None, inside=None, recalc=True):
    data=bpy.data.meshes.new(name)
    data.from_pydata([(x,-z,y) for x,y,z in vertices],[],faces);data.update()
    bm=bmesh.new();bm.from_mesh(data)
    if recalc:bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    if inside:
        # Open sheets (seat panels) have no defined outside; orient them away from a known interior point.
        x,y,z=inside;c=(x,-z,y);bm.normal_update()
        if sum(f.normal.dot(f.calc_center_median()-mathutils.Vector(c))*f.calc_area() for f in bm.faces)<0:bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
    bm.to_mesh(data);bm.free()
    if uvs:
        layer=data.uv_layers.new(name='UVMap')
        for loop in data.loops:layer.data[loop.index].uv=uvs[loop.vertex_index]
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj)
    if uvs:obj['authored_uv']=True
    for face in data.polygons: face.use_smooth=True
    obj['runtime_material']=mat;obj['runtime_parent']=parent;objects.append(obj)
    return obj

def loft(name,rings,mat,parent='car',close_profile=True,cap=False,open_ring=False,uvs=None,inside=None):
    n=len(rings[0]); vertices=[v for ring in rings for v in ring]; faces=[]
    sections=len(rings) if close_profile else len(rings)-1
    for k in range(sections):
        nxt=(k+1)%len(rings)
        for j in range(n-1 if open_ring else n):
            nj=(j+1)%n;faces.append((k*n+j,k*n+nj,nxt*n+nj,nxt*n+j))
    if cap:faces.extend([tuple(range(n-1,-1,-1)),tuple((len(rings)-1)*n+j for j in range(n))])
    return mesh(name,vertices,faces,mat,parent,uvs,inside)

# A continuous padded dashboard, with curved cross-sections and tapered ends.
profile=curve([(.57,-.898),(.625,-1.015),(.940,-1.034),(.988,-.995),(1.003,-.905),(1.004,-.785),(.984,-.691),(.948,-.651),(.880,-.647),(.804,-.671),(.731,-.711),(.641,-.722)],6)
bridge=curve([(.57,-.898),(.625,-1.015),(.940,-1.034),(1.034,-.995),(1.053,-.905),(1.054,-.785),(1.048,-.674),(1.024,-.629),(.950,-.624),(.826,-.663),(.739,-.711),(.641,-.722)],6)
rings=[]
for i in range(41):
    x=-.758+1.516*i/40;edge=max(0,(abs(x)-.67)/.088)
    weight=math.exp(-((x-.21)/.21)**4)
    rings.append([(x,y+(by-y)*weight-.017*math.exp(-((x+.34)/.40)**4)-.026*edge,z+(bz-z)*weight-.024*edge) for (y,z),(by,bz) in zip(profile,bridge)])
dash=loft('continuous_padded_dash',rings,'vinyl',close_profile=False,cap=True)
# Genuine instrument cavities are cut at authoring time; no runtime CSG or extra pass.
for x in [.134,.255]:
    bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=.050,depth=.255,location=(x,.681,.962),rotation=(math.pi/2,0,0))
    cutter=bpy.context.object
    bpy.context.view_layer.objects.active=dash
    boolean=dash.modifiers.new('Recessed factory auxiliary instrument','BOOLEAN');boolean.operation='DIFFERENCE';boolean.solver='EXACT';boolean.object=cutter
    bpy.ops.object.modifier_apply(modifier=boolean.name)
    bpy.data.objects.remove(cutter,do_unlink=True)

# Rolled front lip, deep tapered inner wall, and smoothly flowing outer cowl.
outer=curve([(-.399,-.158),(.398,-.158),(.385,-.071),(.326,.073),(.249,.151),(-.247,.151),(-.330,.097),(-.388,-.009)],10)
inner=curve([(-.365,-.133),(.365,-.133),(.351,-.055),(.299,.055),(.222,.122),(-.222,.122),(-.306,.075),(-.355,-.011)],10)
def hood_ring(points,z,sx=1,sy=1):return [(-.36+x*sx,.963+y*sy,z) for x,y in points]
loft('rolled_cluster_cowl',[
    hood_ring(outer,-.619,1.005,1.016),hood_ring(outer,-.595),
    hood_ring(inner,-.594,1.020,1.035),hood_ring(inner,-.604),
    hood_ring(inner,-.681,.965,.97),hood_ring(inner,-.846,.89,.73),
    hood_ring(outer,-.858,.93,.77),hood_ring(outer,-.766,1.013,.97)
],'vinyl')

# Wheel wing/hub is softly sculpted, not separate angular blocks.
wing=curve([(-.171,-.067),(-.148,-.117),(-.103,-.106),(-.089,-.059),(.089,-.059),(.103,-.106),(.148,-.117),(.171,-.067),(.127,.079),(.085,.096),(-.085,.096),(-.127,.079)],8)
loft('wheel_swept_hub',[
    [(x*.97,y*.96,-.004) for x,y in wing],[(x,y,.009) for x,y in wing],
    [(x,y,.031) for x,y in wing],[(x*.963,y*.954,.045) for x,y in wing]
],'plastic','wheel',close_profile=False,cap=True)
pad=curve([(-.076,-.087),(.076,-.087),(.091,-.066),(.086,.059),(.068,.077),(-.068,.077),(-.086,.059),(-.091,-.066)],8)
pad=[(x,y*1.25-.008) for x,y in pad]
loft('wheel_padded_horn',[
    [(x,y,.038) for x,y in pad],[(x*1.014,y*1.014,.049) for x,y in pad],
    [(x*.998,y*.998,.065) for x,y in pad],[(x*.975,y*.975,.073) for x,y in pad],
    [(x*.945,y*.945,.079) for x,y in pad],
    [(x*.91,y*.91,.082) for x,y in pad],
    *[[(x*r,y*r,.085+.001*(1-(x*r/.1)**2-(y*r/.1)**2)) for x,y in pad] for r in [.86,.80,.68,.55,.42,.29,.17,.07]]
],'leather','wheel',close_profile=False,cap=True)

# Smooth oval rim, with a small flattened inner rear grip and subtle finger swell.
vertices=[];faces=[];major=112;minor=16
for i in range(major):
    a=2*math.pi*i/major; r=.1915+.0015*math.cos(a*2)
    for j in range(minor):
        b=2*math.pi*j/minor;tube=.0138*(1+.035*math.cos(a*6))
        vertices.append(((r+tube*math.cos(b))*math.cos(a),(r+tube*math.cos(b))*math.sin(a),tube*1.12*math.sin(b)))
for i in range(major):
    for j in range(minor):faces.append((i*minor+j,i*minor+(j+1)%minor,((i+1)%major)*minor+(j+1)%minor,((i+1)%major)*minor+j))
mesh('wheel_oval_grip',vertices,faces,'leather','wheel')

# Center-stack surround: molded roll around a recessed rectangular assembly.
def rr(w,h,r):
    out=[]
    for cx,cy,start in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
        for i in range(8):
            a=math.radians(start+i*90/7);out.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    return out
def ring(points,z):return [(x,y,z) for x,y in points]
loft('stack_molded_surround',[
    ring(rr(.298,.338,.013),-.037),ring(rr(.302,.341,.017),-.017),
    ring(rr(.298,.337,.015),.018),ring(rr(.285,.324,.010),.026),
    ring(rr(.269,.311,.005),.022),ring(rr(.269,.311,.004),-.007)
],'plastic','stack')

# Sculpted tunnel tapers into the dash and has curved sidewalls/rolled top edges.
# For the completed cabin, follow this base export with refine_cabin_clearances.py
# in the assembled scene; it tapers the rear around the passenger cushion.
section=curve([(-.119,-.017),(.119,-.017),(.143,-.033),(.149,-.086),(.132,-.254),(-.132,-.254),(-.149,-.086),(-.143,-.033)],6)
rings=[]
for z,width,height in [(-.405,.90,.474),(-.355,.98,.484),(-.23,1,.491),(.0,1,.493),(.29,.985,.498),(.45,.98,.496),(.51,.94,.481)]:
    rings.append([(.188+x*width,height+y,z) for x,y in section])
loft('curved_console_tunnel',rings,'plastic',close_profile=False,cap=True)
waterfall=curve([(-.137,-.073),(.137,-.073),(.143,-.017),(.128,0),(-.128,0),(-.143,-.017)],7)
loft('console_waterfall',[[ (.188+x,y+dy,z) for x,dy in waterfall] for z,y in [(-.558,.578),(-.51,.551),(-.455,.514),(-.395,.492),(-.334,.488)]],'plastic',close_profile=False,cap=True)

# Seats (RM Sotheby's Anniversary cabin photos): rolled cushion shell with 2x2 puffed stitched
# panels, wrap-around backrest bolsters crossed by a horizontal seam, and a large separate
# rounded headrest on two stalks. Authored once in seat-local coordinates (X from the seat
# centreline, car Y/Z); the runtime places driver (x=-.36) and passenger (x=.50) copies.
def back_pt(x,y,z,tilt=.12):
    # Backrest frame: origin at the hinge (y .454, z .700), leaning .12 rad toward the rear.
    return (x,.454+y*math.cos(tilt)-z*math.sin(tilt),.700+y*math.sin(tilt)+z*math.cos(tilt))

def panel(name,hw,h,hl,puff,place):
    """Puffed panel: an open sheet whose edges tuck below the base surface, so neighbouring
    panels meet in a sewn crease. u across, v out of the surface, w along."""
    prof=open_curve([(-hw,-.012),(-hw,.003),(-hw+.006,h*.74),(-hw+.024,h*.96),(0,h),(hw-.024,h*.96),(hw-.006,h*.74),(hw,.003),(hw,-.012)],2)
    rings=[];uvs=[]
    for s in [-1,-.96,-.86,-.6,0,.6,.86,.96,1]:
        g=max(0,1-abs(s)**5)**.35;ring=[]
        for u,v in prof:
            ring.append(place(u*(1-.08*(1-g)),-.012+(v+.012)*g+puff*g*(1-s*s)*max(0,1-(u/hw)**2),s*hl))
            # Quilt texture: one stitched cell per panel, seams along the panel edges.
            st,tt=(u/hw+1)/2,(s+1)/2;uvs.append(((st+tt)/6,(st-tt)/6))
        rings.append(ring)
    return loft(name,rings,'quiltMat','seat',close_profile=False,open_ring=True,uvs=uvs,inside=place(0,-.06,0))

def merge(name,parts,mat):
    vertices=[];faces=[];uvs=[]
    for obj in parts:
        base=len(vertices);vertices.extend((v.co.x,v.co.z,-v.co.y) for v in obj.data.vertices);faces.extend(tuple(base+i for i in p.vertices) for p in obj.data.polygons)
        layer=obj.data.uv_layers[0].data;vuv={}
        for loop in obj.data.loops:vuv[loop.vertex_index]=tuple(layer[loop.index].uv)
        uvs.extend(vuv[i] for i in range(len(obj.data.vertices)))
        objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    return mesh(name,vertices,faces,mat,'seat',uvs,recalc=False)

# Cushion shell: bolster rolls rise from a rolled front edge; the tray between them carries the panels.
def tray_y(z):return .398+.012*(1-min(1,max(0,(z-.165)/.535)))
rings=[]
for z,k in [(.165,.22),(.168,.50),(.175,.74),(.187,.88),(.205,.96),(.235,1),(.31,1),(.40,1),(.49,1),(.58,1),(.70,1)]:
    t=min(1,max(0,(z-.165)/.535));tray=tray_y(z);bh=.064*(.58+.42*min(1,t/.30)**.7)
    pts=[(-.200,.285),(.200,.285),(.214,.312),(.219,tray-.012),(.207,tray+bh*.80),(.181,tray+bh),(.153,tray+bh*.84),(.138,tray+bh*.30),(.124,tray)]
    pts+=[(-x,y) for x,y in reversed(pts[2:])]
    rings.append([(x*(1-.05*(1-k)),.285+(y-.285)*k,z) for x,y in curve(pts,[1]+[2]*(len(pts)-1))])
loft('seat_cushion_shell',rings,'leather','seat',close_profile=False,cap=True)
merge('seat_cushion_panels',[panel('p',.0625,.036,.1025 if cz<.4 else .102,.007,lambda u,v,w,cx=cx,cz=cz:(cx+u,tray_y(cz+w)+v,cz+w)) for cx in [-.0645,.0645] for cz in [.3175,.526]],'quiltMat')

# Backrest shell: closed section lofted up the back; bolsters wrap furthest forward at mid-back.
def back_center(y):return -.066-.010*math.exp(-((y-.11)/.08)**2)
rings=[]
for y,pinch,scale in [(-.06,1,.92),(-.045,1,.98),(.00,1,1),(.06,1,1),(.13,1,1),(.20,1,1),(.252,1,1),(.262,.955,1),(.272,1,1),(.33,1,1),(.39,1,1),(.43,1,.95),(.455,1,.80),(.468,1,.52),(.475,1,.10)]:
    zc,fz,w=back_center(y),-.100-.045*math.exp(-((y-.18)/.15)**2),1-.05*((y-.20)/.27)**2
    pts=[(0,zc),(.112,zc),(.136,(zc+fz)/2-.006),(.160,fz),(.192,fz+.016),(.216,-.050),(.221,.006),(.200,.050),(.118,.066),(0,.070)]
    pts+=[(-x,z) for x,z in reversed(pts[1:-1])]
    steps=[1,2,2,2,2,2,2,2,1,1,2,2,2,2,2,2,2,1]
    rings.append([back_pt(x*w*scale,y,-.01+((z*pinch if z<0 else z)+.01)*scale) for x,z in curve(pts,steps)])
loft('seat_back_shell',rings,'leather','seat',close_profile=False,cap=True)
back_place=lambda cy:lambda u,v,w:back_pt(u,cy+w,back_center(cy+w)-v)
merge('seat_back_panels',[panel('p',.111,.030,.144,.006,back_place(.114)),panel('p',.111,.030,.076,.006,back_place(.342))],'quiltMat')

# Headrest: large rounded pillow, superellipse ends, front face slightly domed; two bright stalks.
hy,hz,cy,cz=.090,.056,.590,.006
section=[(0,-hz-.012),(.055,-hz-.008),(hy-.014,-hz+.006),(hy,-.018),(hy-.004,.026),(hy-.022,hz),(0,hz+.004),(-hy+.022,hz),(-hy+.004,.026),(-hy,-.018),(-hy+.014,-hz+.006),(-.055,-hz-.008)]
section=curve(section,2);rings=[]
for a in [-90,-78,-62,-40,-15,15,40,62,78,90]:
    r=math.radians(a);x=.136*math.copysign(abs(math.sin(r))**.35,a);g=max(.06,abs(math.cos(r))**.35)
    rings.append([back_pt(x,cy+dy*g,cz+(dz-(.006*(1-(x/.136)**2) if dz<0 else 0))*g) for dy,dz in section])
loft('seat_headrest',rings,'leather','seat',close_profile=False,cap=True)
vertices=[];faces=[]
for sx in [-.070,.070]:
    base=len(vertices)
    for y in [.425,.515]:vertices.extend(back_pt(sx+.0045*math.cos(i*math.pi/4),y,cz+.0045*math.sin(i*math.pi/4)) for i in range(8))
    faces.extend((base+i,base+8+i,base+8+(i+1)%8,base+(i+1)%8) for i in range(8))
mesh('seat_headrest_stalks',vertices,faces,'silver','seat',recalc=False)

# The 50th crest sits on the upper backrest panel; export where its centre meets the surface.
upper=bpy.data.objects['seat_back_panels'].data
tree=BVHTree.FromPolygons([(v.co.x,v.co.z,-v.co.y) for v in upper.vertices],[list(p.vertices) for p in upper.polygons])
origin=mathutils.Vector(back_pt(0,.365,-.30));ray=(mathutils.Vector(back_pt(0,.365,0))-origin).normalized()
hit,normal,_,_=tree.ray_cast(origin,ray)
if normal.dot(ray)>0:normal=-normal
anchors={"seatCrest":{"position":[round(v,6) for v in hit],"normal":[round(v,6) for v in normal]}}

# Keep the native authoring scene, and export compact indexed geometry with split
# normals. JSON loads synchronously in both the game and offline materials guide.
export={"revision":"seats-authored-1","units":"meters","measured":False,"authoring":"Blender 5.2.1; original parametric meshes","anchors":anchors,"meshes":{}}
for obj in objects:
    data=obj.data;data.calc_loop_triangles();positions=[];normals=[];uv=[];indices=[];lookup={}
    layer=data.uv_layers['UVMap'].data if obj.get('authored_uv') else None
    for tri in data.loop_triangles:
        for li,vi in zip(tri.loops,tri.vertices):
            p=data.vertices[vi].co;n=data.corner_normals[li].vector
            p=(p.x,p.z,-p.y);n=(n.x,n.z,-n.y)
            # Authored UVs (seat quilt cells) when present; otherwise dominant-plane metric UVs.
            t=tuple(layer[li].uv) if layer else None
            key=tuple(round(v,6) for v in p+n+(t or ()))
            if key not in lookup:
                lookup[key]=len(positions)//3;positions.extend(round(v,6) for v in p);normals.extend(round(v,6) for v in n)
                if t:uv.extend(round(v,6) for v in t)
                else:axis=max(range(3),key=lambda i:abs(n[i]));uv.extend((round(p[2] if axis==0 else p[0],6),round(p[2] if axis==1 else p[1],6)))
            indices.append(lookup[key])
    export['meshes'][obj.name]={"material":obj['runtime_material'],"parent":obj['runtime_parent'],"position":positions,"normal":normals,"uv":uv,"index":indices}
out=root/'src/z31/authored';out.mkdir(parents=True,exist_ok=True)
(out/'driverGeometry.json').write_text(json.dumps(export,separators=(',',':')),encoding='utf8')
bpy.context.scene.unit_settings.system='METRIC';bpy.context.scene.unit_settings.scale_length=1
for obj in objects:
    color={'vinyl':(.05,.055,.06,1),'leather':(.04,.045,.05,1),'plastic':(.025,.027,.030,1),'quiltMat':(.045,.046,.05,1),'silver':(.6,.62,.63,1)}[obj['runtime_material']]
    mat=bpy.data.materials.get(obj['runtime_material']) or bpy.data.materials.new(obj['runtime_material']);mat.diffuse_color=color;obj.data.materials.append(mat)
# Assemble the native review scene; exported mesh data remains in runtime-local coordinates.
for obj in list(objects):
    if obj['runtime_parent']=='wheel':
        obj.location=(-.36,.190,.774);obj.rotation_euler.x=-.22
    elif obj['runtime_parent']=='stack':
        obj.location=(.202,.571,.738);obj.rotation_euler.x=-.24
    elif obj['runtime_parent']=='seat':
        # Driver seat; the passenger seat is a linked duplicate sharing the same mesh data.
        obj.location.x=-.36;twin=obj.copy();twin.name=obj.name+'_passenger';twin.location.x=.50;bpy.context.collection.objects.link(twin)
bpy.ops.wm.save_as_mainfile(filepath=str(root/'authoring/Z31-driver-fidelity.blend'))
print(json.dumps({"meshes":len(objects),"triangles":sum(len(m['index'])//3 for m in export['meshes'].values()),"seatTrianglesEach":sum(len(m['index'])//3 for m in export['meshes'].values() if m['parent']=='seat'),"anchors":anchors,"jsonBytes":(out/'driverGeometry.json').stat().st_size}))
