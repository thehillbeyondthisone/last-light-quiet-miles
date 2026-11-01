"""Load an exact runtime cockpit snapshot for Blender inspection; keep source parts editable.
Run tests/export-cabin-review.mjs against the latest built app first, then execute via MCP.
"""
import bpy,json,os
from mathutils import Matrix
ROOT=r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31'
folder=os.path.join(ROOT,'authoring','runtime-cabin-review')
data=json.load(open(os.path.join(folder,'scene.json'),encoding='utf8'))
name='Runtime Exact Review'
old=bpy.data.collections.get(name)
if old:
 for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
 bpy.data.collections.remove(old)
col=bpy.data.collections.new(name);bpy.context.scene.collection.children.link(col)
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
mats={};meshes={}
for key,d in data['materials'].items():
 m=bpy.data.materials.new('Exact_'+key);m.use_nodes=True
 p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
 p.inputs['Base Color'].default_value=(*d['color'],d['opacity'])
 p.inputs['Roughness'].default_value=d['roughness'];p.inputs['Metallic'].default_value=d['metalness']
 p.inputs['Alpha'].default_value=d['opacity'];m.diffuse_color=(*d['color'],d['opacity'])
 m['runtime_transparent']=d['transparent']
 if d.get('emissive'):
  p.inputs['Emission Color'].default_value=(*d['emissive'],1);p.inputs['Emission Strength'].default_value=d.get('emissiveIntensity') or 0
 if d.get('basic'):
  p.inputs['Emission Color'].default_value=(*d['color'],1);p.inputs['Emission Strength'].default_value=.5
 t=d.get('map')
 if t:
  node=m.node_tree.nodes.new('ShaderNodeTexImage');node.image=bpy.data.images.load(os.path.join(folder,t['id']+'.png'),check_existing=True);node.image.pack()
  m.node_tree.links.new(node.outputs['Color'],p.inputs['Base Color'])
  if d.get('basic'):m.node_tree.links.new(node.outputs['Color'],p.inputs['Emission Color'])
  if d['transparent']:m.node_tree.links.new(node.outputs['Alpha'],p.inputs['Alpha'])
 mats[key]=m
for key,d in data['geometries'].items():
 g=bpy.data.meshes.new('Exact_'+key);pos=d['position'];vs=[pos[i:i+3] for i in range(0,len(pos),3)]
 ind=d.get('index',list(range(len(vs))));g.from_pydata(vs,[],[ind[i:i+3] for i in range(0,len(ind),3)]);g.update()
 for poly in g.polygons:poly.use_smooth=True
 if 'uv' in d:
  uv=g.uv_layers.new(name='UVMap')
  for loop in g.loops:uv.data[loop.index].uv=d['uv'][loop.vertex_index*2:loop.vertex_index*2+2]
 if 'normal' in d:
  ns=d['normal'];g.normals_split_custom_set_from_vertices([ns[i:i+3] for i in range(0,len(ns),3)])
 meshes[key]=g
for d in data['objects']:
 # Copy mesh for separate material bindings while reusing texture/image resources.
 g=meshes[d['geometry']].copy();g.materials.append(mats[d['material']])
 o=bpy.data.objects.new('Exact_'+d['name'],g);col.objects.link(o)
 o.matrix_world=C@Matrix([d['matrix'][i::4] for i in range(4)])
 o['runtime_exact_review']=True;o['runtime_path']=d['name']
# Keep the original separately editable source collections, hidden during exact review.
for n in ['Collection','Cabin Completion','Runtime Controls Review']:
 c=bpy.data.collections.get(n)
 if c:c.hide_viewport=True;c.hide_render=True
print('Exact runtime review:',len(col.objects),'objects; original authoring collections retained.')
