"""Apply the console taper in live Blender and re-export only this authored mesh.
Idempotent: always begins with the pre-audit source copy. No other meshes change.
"""
import bpy,json,os,bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
ROOT=r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31'
backup=os.path.join(ROOT,'authoring','backups','before-full-cabin-audit')
path=os.path.join(ROOT,'src','z31','authored','driverGeometry.json')
base=os.path.join(backup,'driverGeometry.json')
if not os.path.exists(base):
 import shutil
 shutil.copy2(path,base)
asset=json.load(open(path,encoding='utf8'));original=json.load(open(base,encoding='utf8'))['meshes']['curved_console_tunnel']
ob=bpy.data.objects['curved_console_tunnel'];me=ob.data
# Retain the original mesh's editable topology in a native datablock.
source=bpy.data.meshes.get('Console pre-audit source')
if source is None:source=me.copy();source.name='Console pre-audit source';source.use_fake_user=True
me=source.copy();ob.data=me
for v in me.vertices:
 z=-v.co.y;t=max(0,min(1,(z+.10)/.33));t=t*t*(3-2*t)
 v.co.x=.188+(v.co.x-.188)*(1-.2*t)-.088*t
bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(me);bm.free();me.update();me.calc_loop_triangles()
out={'material':'plastic','parent':'car','position':[],'normal':[],'uv':[],'index':[]};lookup={}
for tri in me.loop_triangles:
 for li,vi in zip(tri.loops,tri.vertices):
  p=me.vertices[vi].co;n=me.corner_normals[li].vector;p=(p.x,p.z,-p.y);n=(n.x,n.z,-n.y);uv=(p[0],p[2]);key=tuple(round(v,6) for v in p+n+uv)
  if key not in lookup:
   lookup[key]=len(out['position'])//3
   for k,values in [('position',p),('normal',n),('uv',uv)]:out[k].extend(round(v,6) for v in values)
  out['index'].append(lookup[key])
asset['meshes']['curved_console_tunnel']=out;asset['revision']='cabin-clearance-3'
open(path,'w',encoding='utf8').write(json.dumps(asset,separators=(',',':')))
def tree(o):return BVHTree.FromPolygons([o.matrix_world@v.co for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons])
seat=bpy.data.objects['seat_cushion_shell_passenger'];intersections=len(tree(ob).overlap(tree(seat)))
report={'tunnelPassengerSeatSurfaceIntersections':intersections,'originalTriangles':len(original['index'])//3,'newTriangles':len(out['index'])//3}
open(os.path.join(ROOT,'evidence','cabin-console-clearance.json'),'w').write(json.dumps(report,indent=2))
assert intersections==0,report
print(report)
