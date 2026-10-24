"""Place the imported Poly Haven assets, finish wet materials, and save the preview."""
import bpy
import json
from pathlib import Path
from mathutils import Vector

ROOT = Path(r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31')
OUT = ROOT / 'authoring' / 'east-port-city-kit'
scene = bpy.data.scenes['East Port - city kit preview']
bpy.context.window.scene = scene
props = bpy.data.collections['EP_props']
for name,loc,angle in [('plastic_crate_03',(2.88,5.1,.21),.2),('barrel_03',(7.1,8.1,0),.7)]:
    ob=bpy.data.objects.get(name)
    for col in list(ob.users_collection): col.objects.unlink(ob)
    props.objects.link(ob)
    ob.rotation_euler.z=angle
    ob.location=loc
    bpy.context.view_layer.update()
    bottom=min((ob.matrix_world@Vector(c)).z for c in ob.bound_box)
    ob.location.z+=loc[2]-bottom
    ob['source_url']='https://polyhaven.com/a/'+name
    ob['license']='CC0-1.0'
    if name=='plastic_crate_03':
        for i in range(1,5):
            dup=ob.copy();dup.data=ob.data;props.objects.link(dup)
            dup.name='EP_CrateInstance_'+str(i)
            dup.location.x+=.53*(i%2)
            dup.location.y+=.31*(i//2)
            dup.location.z+=.266*(i%3)
    else:
        dup=ob.copy();dup.data=ob.data;props.objects.link(dup)
        dup.name='EP_BarrelInstance';dup.location.y+=.74

for name in ['asphalt_03','brick_wall_11']:
    mat=bpy.data.materials[name]
    mat['source_url']='https://polyhaven.com/a/'+name
    mat['license']='CC0-1.0'
    nodes=mat.node_tree.nodes;links=mat.node_tree.links
    output=next(n for n in nodes if n.type=='OUTPUT_MATERIAL')
    for link in list(output.inputs['Displacement'].links): links.remove(link)
    normal=next((n for n in nodes if n.type=='NORMAL_MAP'),None)
    if normal: normal.inputs['Strength'].default_value=.22 if name=='asphalt_03' else .65
    if name=='asphalt_03':
        bs=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
        for link in list(bs.inputs['Roughness'].links):links.remove(link)
        geo=nodes.new('ShaderNodeNewGeometry')
        noise=nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=.36
        noise.inputs['Detail'].default_value=2
        links.new(geo.outputs['Position'],noise.inputs['Vector'])
        ramp=nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position=.37
        ramp.color_ramp.elements[0].color=(.065,.065,.065,1)
        ramp.color_ramp.elements[1].position=.65
        ramp.color_ramp.elements[1].color=(.31,.31,.31,1)
        links.new(noise.outputs['Fac'],ramp.inputs['Fac'])
        links.new(ramp.outputs['Color'],bs.inputs['Roughness'])
        bs.inputs['Coat Weight'].default_value=.45
        bs.inputs['Coat Roughness'].default_value=.085

# Uneven fine plaster and cast-concrete normals keep the simple geometry tactile.
for matname,scale,strength,distance in [('EP_WeatheredPlaster',32,.28,.08),('EP_Concrete',45,.24,.035)]:
    mat=bpy.data.materials[matname];n=mat.node_tree.nodes;l=mat.node_tree.links
    bs=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    geo=n.new('ShaderNodeNewGeometry');noise=n.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value=scale;noise.inputs['Detail'].default_value=2
    bump=n.new('ShaderNodeBump');bump.inputs['Strength'].default_value=strength;bump.inputs['Distance'].default_value=distance
    l.new(geo.outputs['Position'],noise.inputs['Vector']);l.new(noise.outputs['Fac'],bump.inputs['Height']);l.new(bump.outputs['Normal'],bs.inputs['Normal'])

# Blender 5.2 uses a compositor node group attached to the scene.
tree=bpy.data.node_groups.get('EP_RestrainedNeonGlow') or bpy.data.node_groups.new('EP_RestrainedNeonGlow','CompositorNodeTree')
tree.nodes.clear()
if not list(tree.interface.items_tree):
    tree.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
render=tree.nodes.new('CompositorNodeRLayers');render.scene=scene
glare=tree.nodes.new('CompositorNodeGlare')
if 'glare_type' in glare.bl_rna.properties:
    valid=[x.identifier for x in glare.bl_rna.properties['glare_type'].enum_items]
    if 'FOG_GLOW' in valid: glare.glare_type='FOG_GLOW'
else:
    # 5.2 moved glare settings to menu sockets. Dynamic menu RNA has no items;
    # Blender validates the displayed identifier when assigned.
    try: glare.inputs['Type'].default_value='Fog Glow'
    except TypeError as error: print('Keeping default glare type:',error)
print('GLARE_INPUTS',[(s.name,s.identifier) for s in glare.inputs])
if glare.inputs.get('Threshold'): glare.inputs['Threshold'].default_value=2.5
if glare.inputs.get('Strength'): glare.inputs['Strength'].default_value=.18
if glare.inputs.get('Size'): glare.inputs['Size'].default_value=.35
out=tree.nodes.new('NodeGroupOutput')
tree.links.new(render.outputs['Image'],glare.inputs['Image'])
tree.links.new(glare.outputs['Image'],out.inputs['Image'])
scene.compositing_node_group=tree

manifest={
    'name':'East Port - city kit preview',
    'status':'Art-direction slice; original modular geometry with curated CC0 surface assets. Not yet integrated into the driving scene.',
    'coordinates':'metres; Blender X/Y ground plane, Z up; fronts face -Y',
    'original_geometry':'authoring/author_east_port_preview.py',
    'materials':[
        {'id':'asphalt_03','url':'https://polyhaven.com/a/asphalt_03','authors':['Charlotte Baglioni','Dario Barresi'],'license':'CC0-1.0','resolution':'2k','use':'Road and service alley; preview wet-roughness adaptation'},
        {'id':'brick_wall_11','url':'https://polyhaven.com/a/brick_wall_11','authors':['Rob Tuytel'],'license':'CC0-1.0','resolution':'2k','use':'Apartment block, parapet, alley end wall'}
    ],
    'models':[
        {'id':'plastic_crate_03','url':'https://polyhaven.com/a/plastic_crate_03','authors':['Pacific Penguin'],'license':'CC0-1.0','resolution':'1k'},
        {'id':'barrel_03','url':'https://polyhaven.com/a/barrel_03','authors':['Serhii Khromov'],'license':'CC0-1.0','resolution':'1k'}
    ],
    'next_runtime_step':'Consolidate repeated modules and materials, export GLB, and integrate collision metadata with the Z31 road factory.'
}
(OUT/'asset-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'East-Port-City-Kit.blend'),check_existing=True)
print('SAVED',len(scene.objects),'objects',str(OUT/'East-Port-City-Kit.blend'))
print('SCENES_PRESERVED',[s.name for s in bpy.data.scenes])
