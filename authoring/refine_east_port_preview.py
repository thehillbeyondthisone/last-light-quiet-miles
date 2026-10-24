"""Preview refinements after inspecting the first rendered image."""
import bpy, math, random
from mathutils import Vector
from pathlib import Path
scene=bpy.data.scenes['East Port - city kit preview']
bpy.context.window.scene=scene
OUT=Path(r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31\authoring\east-port-city-kit')

hero=bpy.data.objects['EP_StreetCamera']
hero.location=(-20,-29,3.6)
hero.rotation_euler=(Vector((-.5,6,6.7))-hero.location).to_track_quat('-Z','Y').to_euler()
hero.data.lens=34
driver=bpy.data.objects['EP_DriverCamera']
driver.location=(-11,-20,1.6)
driver.rotation_euler=(Vector((-.5,5,3.25))-driver.location).to_track_quat('-Z','Y').to_euler()
driver.data.lens=27

def move_to(ob,cat):
    for c in list(ob.users_collection):c.objects.unlink(ob)
    bpy.data.collections['EP_'+cat].objects.link(ob)

def box2(name,loc,dim,mat):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    ob=bpy.context.object;ob.name='EP_'+name;ob.dimensions=dim
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    ob.data.materials.append(bpy.data.materials['EP_'+mat]);move_to(ob,'details')
    bevel=ob.modifiers.new('Soft edges','BEVEL');bevel.width=.015;bevel.segments=2
    return ob

# Three shallow balcony modules make the facade read in depth at driving distance.
for floor,z in enumerate([7.35,10.55,13.75]):
    x=-6.75
    box2('BalconyDeck',(x,3.0,z),(2.1,1.1,.12),'GalvanizedSteel')
    box2('BalconyTopRail',(x,2.49,z+.92),(2.08,.045,.045),'DarkMetal')
    box2('BalconyBottomRail',(x,2.49,z+.18),(2.08,.04,.04),'DarkMetal')
    for i in range(10):
        box2('BalconyPicket',(x-1+i*.222,2.49,z+.55),(.025,.025,.78),'DarkMetal')
    for xx in [x-1,x+1]:
        box2('BalconySideRail',(xx,3.0,z+.92),(.04,1.04,.045),'DarkMetal')

# Water sits just above the asphalt, with organically broken boundaries.
water=bpy.data.materials.new('EP_ShallowPuddle');water.use_nodes=True
bs=next(n for n in water.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
bs.inputs['Base Color'].default_value=(.025,.038,.042,1)
bs.inputs['Metallic'].default_value=.25
bs.inputs['Roughness'].default_value=.055
bs.inputs['Coat Weight'].default_value=.8
bs.inputs['Coat Roughness'].default_value=.035
n=water.node_tree.nodes;l=water.node_tree.links
geo=n.new('ShaderNodeNewGeometry');noise=n.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value=95;noise.inputs['Detail'].default_value=1
bump=n.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.12;bump.inputs['Distance'].default_value=.008
l.new(geo.outputs['Position'],noise.inputs['Vector']);l.new(noise.outputs['Fac'],bump.inputs['Height']);l.new(bump.outputs['Normal'],bs.inputs['Normal'])
rng=random.Random(580)
for cx,cy,rx,ry in [(-7,-6,4,1.8),(-12,-3,2.5,.55),(1,-4,3.3,.9),(8,-10,2.4,1.8),(-2,-12,5,1.2),(13,-1,2.7,.55)]:
    verts=[]
    for i in range(48):
        angle=i/48*math.tau;v=.88+rng.random()*.22
        verts.append((cx+math.cos(angle)*rx*v,cy+math.sin(angle)*ry*v,.014))
    mesh=bpy.data.meshes.new('EP_PuddleBoundary');mesh.from_pydata(verts,[],[list(range(48))]);mesh.materials.append(water)
    ob=bpy.data.objects.new('EP_Puddle',mesh);bpy.data.collections['EP_street'].objects.link(ob)

# Localized aerial perspective begins behind the foreground architecture.
fog=bpy.data.materials.new('EP_DistantHaze');fog.use_nodes=True
nt=fog.node_tree;nt.nodes.clear()
out=nt.nodes.new('ShaderNodeOutputMaterial');volume=nt.nodes.new('ShaderNodeVolumePrincipled')
volume.inputs['Density'].default_value=.012
volume.inputs['Color'].default_value=(.36,.47,.6,1)
volume.inputs['Anisotropy'].default_value=.25
nt.links.new(volume.outputs['Volume'],out.inputs['Volume'])
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,55,30))
ob=bpy.context.object;ob.name='EP_BackgroundHaze';ob.dimensions=(150,77,70);ob.data.materials.append(fog)
move_to(ob,'skyline')

# A few original scraps and bags are concentrated near the service wall.
bagmat=bpy.data.materials.new('EP_BagPlastic');bagmat.use_nodes=True
bs=next(n for n in bagmat.node_tree.nodes if n.type=='BSDF_PRINCIPLED');bs.inputs['Base Color'].default_value=(.018,.027,.028,1);bs.inputs['Roughness'].default_value=.39
for i in range(3):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=.3,location=(7.1+rng.uniform(-.2,.2),6.4+i*.43,.3))
    ob=bpy.context.object;ob.name='EP_RefuseBag';ob.scale=(.8,1,1.1);ob.data.materials.append(bagmat);move_to(ob,'props')
for x,y in [(3.25,5.5),(6.9,7.2),(-8.5,1.0)]:
    ob=box2('PaperScrap',(x,y,.23 if x<0 else .025),(.21,.3,.005),'CreamPaint');ob.rotation_euler.z=rng.random()*math.tau
scene.camera=hero
scene.cycles.samples=48
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'East-Port-City-Kit.blend'))
print('REFINED',len(scene.objects),'objects; hero + driver views ready')
