"""Original modular East Port art-direction slice. Run in live Blender via MCP.

Coordinates: metres, Z up, shop fronts toward -Y. Existing scenes are preserved.
Poly Haven materials/props are imported by MCP after this authoring step.
"""
import bpy
import math
import random
from pathlib import Path
from mathutils import Vector

PROJECT_ROOT = Path(globals().get('PROJECT_ROOT', r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31'))
OUT = PROJECT_ROOT / 'authoring' / 'east-port-city-kit'
OUT.mkdir(parents=True, exist_ok=True)
if bpy.data.scenes.get('East Port - city kit preview'):
    raise RuntimeError('Preview scene already exists; refine it rather than recreate it.')

scene = bpy.data.scenes.new('East Port - city kit preview')
bpy.context.window.scene = scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
scene['description'] = 'Original modular night-drive street corner; city-kit art-direction preview.'
scene['license_original_geometry'] = 'Original project-authored geometry. Poly Haven assets are CC0; see asset-manifest.json.'
collections = {}
for key in ['street', 'frontages', 'apartments', 'details', 'signs', 'props', 'skyline', 'lighting']:
    col = bpy.data.collections.new('EP_' + key)
    scene.collection.children.link(col)
    collections[key] = col
rng = random.Random(1138)

def put(obj, category):
    for col in list(obj.users_collection):
        col.objects.unlink(obj)
    collections[category].objects.link(obj)
    return obj

def material(name, rgb, rough=.6, metal=0, emission=None, strength=0):
    m = bpy.data.materials.new('EP_' + name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if emission:
        p.inputs['Emission Color'].default_value = (*emission, 1)
        p.inputs['Emission Strength'].default_value = strength
    return m

mats = {
    'asphalt': material('AsphaltPlaceholder', (.035,.045,.055), .2),
    'brick': material('BrickPlaceholder', (.19,.12,.095), .8),
    'concrete': material('Concrete', (.19,.22,.23), .82),
    'trim': material('CreamPaint', (.48,.48,.38), .48),
    'dark': material('DarkMetal', (.025,.04,.045), .36,.65),
    'steel': material('GalvanizedSteel', (.22,.29,.3), .38,.8),
    'green': material('MartEnamel', (.025,.14,.13), .28,.35),
    'plaster': material('WeatheredPlaster', (.25,.29,.29), .9),
    'red': material('AwningFabric', (.27,.055,.025), .92),
    'yellow': material('FadedRoadPaint', (.48,.34,.13), .48),
    'white': material('CrosswalkPaint', (.47,.50,.45), .43),
    'glass': material('DarkWindow', (.015,.04,.055), .12,.55),
    'warmglass': material('WarmWindow', (.33,.22,.11), .3,.1, (.9,.48,.18), .7),
    'blueglass': material('CoolWindow', (.05,.11,.14), .28,.2, (.16,.45,.53), .25),
    'mint': material('MintNeon', (.18,.65,.5), .25,0, (.27,1,.75), 4),
    'amber': material('AmberNeon', (.7,.25,.06), .3,0, (1,.31,.065), 5),
    'ivory': material('IvoryLettering', (.8,.8,.65), .38,0, (1,.84,.58), 2),
    'pink': material('CoralNeon', (.65,.08,.08), .3,0, (1,.085,.15), 3),
    'violet': material('VioletNeon', (.25,.15,.42), .3,0, (.45,.2,1), 2),
    'paper': material('PaperLantern', (.76,.36,.11), .8,0, (1,.23,.035), 1.4),
    'rubber': material('Rubber', (.015,.02,.025), .85),
}

def box(name, loc, size, mat, cat='details', bevel=.025, tile=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.object
    ob.name = 'EP_' + name
    ob.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mats[mat] if isinstance(mat,str) else mat)
    put(ob, cat)
    if tile:
        uv = ob.data.uv_layers.active
        for face in ob.data.polygons:
            axis = max(range(3), key=lambda a: abs(face.normal[a]))
            a,b = (0,1) if axis == 2 else (0,2) if axis == 1 else (1,2)
            for li in face.loop_indices:
                v = ob.data.vertices[ob.data.loops[li].vertex_index].co + ob.location
                uv.data[li].uv = (v[a]/tile, v[b]/tile)
    if bevel:
        mod = ob.modifiers.new('Soft manufactured edges','BEVEL')
        mod.width = bevel
        mod.segments = 2
    return ob

def tube(name, pts, radius, mat='dark', cat='details'):
    curve = bpy.data.curves.new('EP_'+name,'CURVE')
    curve.dimensions='3D'
    curve.bevel_depth=radius
    curve.bevel_resolution=2
    sp=curve.splines.new('POLY')
    sp.points.add(len(pts)-1)
    for p,co in zip(sp.points,pts): p.co=(*co,1)
    ob=bpy.data.objects.new('EP_'+name,curve)
    collections[cat].objects.link(ob)
    curve.materials.append(mats[mat])
    return ob

def cylinder(name,loc,radius,depth,mat,cat='details',vertices=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=radius,depth=depth,location=loc)
    ob=bpy.context.object
    ob.name='EP_'+name
    ob.data.materials.append(mats[mat])
    put(ob,cat)
    bevel=ob.modifiers.new('Edge radius','BEVEL');bevel.width=.015;bevel.segments=2
    return ob

def text(name,body,loc,width,mat='ivory',size=.5,rotation=(math.pi/2,0,0)):
    c=bpy.data.curves.new('EP_'+name,'FONT')
    c.body=body;c.size=size;c.extrude=.003;c.bevel_depth=.001
    ob=bpy.data.objects.new('EP_'+name,c)
    collections['signs'].objects.link(ob)
    ob.location=loc;ob.rotation_euler=rotation
    c.materials.append(mats[mat])
    bpy.context.view_layer.update()
    if ob.dimensions.x>width:
        factor=width/ob.dimensions.x
        ob.scale=(factor,factor,factor)
    return ob

def area(name,loc,target,color,power,size=4,shape=None):
    ld=bpy.data.lights.new('EP_'+name,'AREA')
    ld.energy=power;ld.color=color;ld.shape='DISK';ld.size=size
    ob=bpy.data.objects.new('EP_'+name,ld)
    collections['lighting'].objects.link(ob);ob.location=loc
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    return ob

def window(name,x,y,z,w=1.35,h=1.8,lit=None):
    box(name+'_reveal',(x,y,z),(w+.18,.18,h+.18),'dark','apartments',.02)
    glass=lit or ('warmglass' if rng.random()>.45 else 'glass')
    box(name+'_pane',(x,y-.101,z),(w,.025,h),glass,'apartments',.008)
    for dx in [-w/2,0,w/2]:
        box(name+'_mullion',(x+dx,y-.14,z),(.035,.05,h+.06),'trim','apartments',.007)
    for dz in [-h/2,h/2]:
        box(name+'_frame',(x,y-.15,z+dz),(w+.1,.08,.06),'trim','apartments',.008)
    box(name+'_sill',(x,y-.21,z-h/2-.07),(w+.36,.48,.13),'concrete','apartments')
    if glass=='warmglass':
        for dz in [.24,.43,.62]:
            box(name+'_blind',(x,y-.18,z+dz),(w,.025,.025),'dark','apartments',0)

# A shared street surface is kept separate for the runtime wet-road material.
box('RoadSurface',(0,-5,-.075),(95,55,.15),'asphalt','street',0,tile=2.05)
box('AlleySurface',(5.2,17,-.04),(5.8,37,.08),'asphalt','street',0,tile=2.05)
for x,w in [(-10,25),(13,10)]:
    box('Sidewalk',(x,2,.10),(w,4,.2),'concrete','street',.06)
    for cx in range(int(x-w/2),int(x+w/2)):
        box('CurbUnit',(cx+.5,-.05,.13),(.98,.28,.26),'concrete','street',.03)
    for cx in range(int(x-w/2),int(x+w/2),2):
        tube('SidewalkJoint',[(cx,.12,.206),(cx,3.95,.206)],.006)
for x in range(-38,40,6):
    box('LaneDash',(x,-6,.007),(2.6,.12,.012),'yellow','street',.005)
for y in [-1.3,-2.4,-3.5,-4.6,-5.7,-6.8,-7.9,-9]:
    box('Crosswalk',(5.3,y,.012),(4.1,.55,.016),'white','street',.008)
for x in [-13,-2,12]:
    box('DrainFrame',(x,-.35,.015),(1.15,.46,.026),'dark','street')
    for j in range(10):
        box('DrainSlot',(x-.48+j*.107,-.35,.031),(.035,.38,.018),'steel','street',0)

# Original repeatable building masses, frontage bays and crown pieces.
box('Mart_UpperFacade',(-2.8,7.2,10.1),(11,7,13),'brick','apartments',.07,tile=4)
box('Mart_FloorCap',(-2.8,7.15,3.7),(11.5,7.5,.35),'trim','apartments',.045)
for z in [7.1,10.3,13.5,16.6]:
    box('Mart_StringCourse',(-2.8,3.62,z),(11.45,.32,.16),'trim','apartments')
box('Mart_Crown',(-2.8,7.2,16.75),(11.5,7.5,.36),'concrete','apartments',.045)
box('Mart_Parapet',(-2.8,3.65,17.05),(11.4,.28,.48),'brick','apartments',.03,tile=4)
for z in [5.6,8.8,12,15.2]:
    for x in [-6.75,-4.1,-1.45,1.2]:
        window('ApartmentBay',x,3.59,z)
for x in [-8.05,2.45]:
    box('Mart_GroundPier',(x,7.1,1.85),(.38,7,3.3),'green','frontages')
box('Mart_BackWall',(-2.8,10.5,1.8),(10.5,.25,3.3),'trim','frontages')
box('Mart_InteriorFloor',(-2.8,7,.23),(10.5,7,.08),'trim','frontages',.01)
box('Mart_Fascia',(-2.8,3.18,3.15),(11.4,.48,.86),'green','frontages',.05)
box('Mart_MintStrip',(-2.8,2.91,3.59),(11.25,.055,.065),'mint','signs',.02)
box('Mart_FasciaBottom',(-2.8,2.9,2.72),(11.25,.055,.045),'mint','signs',.012)
text('Mart_Name','EAST PORT',(-7.55,2.90,2.96),6.3,'ivory',.62)
text('Mart_24Hour','24 HOUR MART',(-.9,2.89,3.02),3.0,'mint',.27)
for x in [-7.8,-5.2,-2.6,0,2.3]:
    box('Mart_WindowFrame',(x,3.3,1.42),(.075,.12,2.6),'dark','frontages',.012)
box('Mart_WindowTop',(-2.8,3.3,2.65),(10.8,.12,.08),'dark','frontages')
box('Mart_WindowBase',(-2.8,3.3,.49),(10.8,.24,.45),'green','frontages')
box('Mart_Door',(-1.25,3.25,1.5),(1.18,.07,2.25),'glass','frontages')
box('Mart_DoorBar',(-.86,3.13,1.35),(.04,.04,.45),'steel','details',.01)
text('Mart_Open','OPEN',(-1.7,3.12,2.08),.9,'pink',.22)
for x in [-6.5,-3.8,.6]:
    box('ShopCeilingLight',(x,5.4,3.36),(1.8,.35,.04),'ivory','frontages')
    area('ShopInterior',(x,5.7,3.25),(x,4,.3),(.65,1,.8),100,2)
for y in [6.3,8.4]:
    for z in [.7,1.25,1.8]:
        box('StoreShelf',(-3.2,y,z),(7.8,.58,.07),'steel','frontages',.02)
        for i in range(22):
            mm=['red','yellow','green','trim'][i%4]
            box('ShelfProduct',(-6.9+i*.35,y,z+.16),(.18,.25,.26),mm,'frontages',.015)
box('Counter',(.8,4.3,.75),(2,.65,1.04),'green','frontages')
box('Checkout',(.8,4.3,1.36),(.45,.32,.22),'dark','frontages')

# Amber food shop and a restrained, slightly lower industrial frontage.
box('Noodle_UpperFacade',(-13.0,7.8,6.0),(7.6,7.7,5.2),'plaster','apartments',.06,tile=3)
box('Noodle_GroundBack',(-13,9,1.8),(7.5,4.5,3.2),'dark','frontages')
box('Noodle_Glazing',(-13,3.85,1.6),(7.2,.1,2.5),'warmglass','frontages')
for x in [-16.6,-14.3,-11.8,-9.4]:
    box('Noodle_WindowPost',(x,3.65,1.6),(.08,.15,2.7),'dark','frontages')
box('Noodle_SignBox',(-13,3.42,3.28),(7.8,.5,.85),'dark','signs',.05)
text('Noodle_Name','AFTER HOURS',(-16.34,3.14,3.18),6.75,'amber',.47)
text('Noodle_Subtitle','N O O D L E   B A R',(-15.65,3.12,2.83),5.5,'ivory',.17)
awning=box('Noodle_Awning',(-13,2.96,2.62),(7.9,1.6,.14),'red','frontages',.025)
awning.rotation_euler.x=math.radians(8)
box('AwningValance',(-13,2.16,2.47),(7.9,.1,.30),'red','frontages')
for x in [-16.05,-14.1,-12.1,-10.15]:
    tube('LanternString',[(x,2.2,2.44),(x,2.2,2.14)],.012,'dark')
    cylinder('Lantern',(x,2.2,1.94),.17,.36,'paper',vertices=20)
for x in [-15.5,-12.9,-10.35]:
    window('NoodleApartment',x,3.84,5.4,1.4,1.65)
box('Noodle_Cornice',(-13,7.8,8.72),(7.9,8,.24),'concrete','apartments')

box('Service_UpperFacade',(12.8,8.8,7),(10,9.5,7.3),'plaster','apartments',.06,tile=3)
box('Service_Shutter',(12.7,3.95,1.65),(6.1,.12,2.9),'steel','frontages')
for z in [i*.12+.3 for i in range(23)]:
    box('ShutterRib',(12.7,3.86,z),(6.05,.04,.032),'dark','frontages',.008)
box('Service_Door',(8.9,3.85,1.47),(1.24,.12,2.55),'green','frontages')
box('Service_Sign',(12.8,3.55,3.32),(9.8,.4,.8),'dark','signs')
text('Service_Name','KASETTE  /  ELECTRONICS',(8.42,3.32,3.23),8.7,'ivory',.32)
box('Service_VioletStrip',(12.8,3.31,3.77),(9.7,.05,.05),'violet','signs',.01)
for x in [9.35,12.5,15.65]:
    window('ServiceWindow',x,3.9,6.3,2.0,2.1,'blueglass')
box('Service_Roof',(12.8,8.7,10.85),(10.4,10,.3),'concrete','apartments')
text('Service_Number','B / 04',(8.45,3.7,.65),.9,'ivory',.19)

# Alley framing, service door, vent equipment and a future chunk connector.
box('Alley_BackWall',(5.4,27,5.5),(5,.5,11),'brick','apartments',.035,tile=4)
box('Alley_BackDoor',(5.4,26.65,1.4),(1.65,.15,2.8),'dark','frontages')
box('Alley_Light',(5.4,26.45,3.1),(.7,.08,.08),'amber','signs')
area('AlleyWarm',(5.4,25.9,3.2),(5.4,15,.4),(1,.32,.08),260,1.3)
for x,y,z in [(-7.6,3.37,7.6),(2.75,5.7,9.0),(8,3.65,8.3),(-15.4,3.6,7.2)]:
    box('AC_Unit',(x,y,z),(1.0,.6,.55),'steel')
    for j in range(7):
        box('AC_Louver',(x-.4+j*.13,y-.315,z),(.035,.025,.4),'dark',bevel=.006)
for x in [-8.08,2.5]:
    tube('RainDownpipe',[(x,3.32,16.7),(x,3.32,.6),(x+.2,3.18,.32)],.055,'steel')
for x in [9,16.5]:
    tube('ServicePipe',[(x,3.6,10.8),(x,3.6,4.0),(x+.25,3.55,3.9)],.055,'dark')
box('RoofHVAC',(-5,7,17.35),(2.1,1.4,.85),'steel')
box('RoofHVACVent',(-5,6.27,17.35),(1.85,.03,.60),'dark')
for j in range(12):
    box('RoofHVACFin',(-5.82+j*.15,6.23,17.35),(.035,.04,.52),'steel',bevel=.005)
cylinder('WaterTank',(13,9,12),.85,2,'steel',vertices=24)
for xx in [12.4,13.6]:
    cylinder('WaterTankLeg',(xx,9,11.1),.055,.8,'dark')
for x in [2.78,7.77]:
    for z in [5,8.3,11.6]:
        tube('AlleyCable',[(x,4,z),(x,13,z-.35),(x,25,z+.1)],.022,'dark')
tube('OverheadWire',[(-17.5,1,9.3),(-8,0,8.3),(0,-.1,8.1),(10,1,8.9),(20,2,10)],.018,'dark')
tube('OverheadWireTwin',[(-17.5,1.4,9.6),(-8,.4,8.55),(0,.3,8.35),(10,1.4,9.1),(20,2.4,10.2)],.014,'dark')

# Landmark projecting sign. Reusable mounting, blade and face modules.
box('BladeSign',(2.9,2.93,7.1),(.95,.30,3.9),'green','signs',.06)
for z in [5.22,8.98]:
    box('BladeBorder',(2.9,2.745,z),(.93,.04,.065),'mint','signs',.01)
text('Blade_24','24',(2.58,2.74,7.65),.66,'mint',.48)
text('Blade_H','H',(2.67,2.74,6.82),.48,'mint',.55)
text('Blade_OPEN','OPEN',(2.57,2.74,5.86),.68,'ivory',.22)
for z in [5.5,8.5]:
    tube('BladeBracket',[(2.75,3.9,z),(2.9,3.05,z)],.04,'dark')
box('Alley_StreetSign',(4.9,5,4.8),(3.4,.16,.55),'dark','signs')
text('Alley_StreetLabel','SERVICE  /  04',(3.38,4.89,4.68),2.98,'ivory',.22)

# Vending, utility boxes, sidewalk lamps and bollards give close-range scale.
box('VendingBody',(-8.8,2.75,1.16),(.9,.8,1.9),'green','props',.055)
box('VendingDisplay',(-8.8,2.33,1.42),(.66,.035,1.05),'warmglass','props')
for z in [1.1,1.4,1.7]:
    for x in [-9,-8.78]:
        cylinder('VendingBottle',(x,2.27,z),.055,.18,'amber','props',12)
text('VendingHeader','COLD',(-9.13,2.31,2.02),.67,'mint',.15)
box('VendingSlot',(-8.83,2.28,.56),(.51,.06,.13),'dark','props')
for x in [-11,-7.5,1.5,9.0,16]:
    cylinder('Bollard',(x,.55,.55),.075,.9,'dark','props')
    cylinder('BollardBand',(x,.55,.91),.08,.07,'white','props')
for x in [-18,18.7]:
    cylinder('StreetLamp',(x,.3,3.5),.085,6.8,'dark','props')
    tube('StreetLampArm',[(x,.3,6.8),(x,-.3,7.0),(x,-2,7.0)],.065,'dark','props')
    box('LampHead',(x,-2,6.92),(.65,.9,.12),'dark','props')
    box('LampEmitter',(x,-2,6.84),(.53,.7,.025),'ivory','props')
    area('StreetLampWash',(x,-2,6.75),(x,-2,0),(1,.64,.32),700,1.4)
box('UtilityCabinet',(8.25,9,1.0),(.55,1.2,1.7),'steel','props')
for z in [.5,.7,.9,1.1]:
    box('CabinetVent',(7.96,9,z),(.035,.85,.045),'dark','props',.005)
for x,y in [(-15,1.15),(-10.5,1.15)]:
    cylinder('CafeStool',(x,y,.65),.24,.09,'red','props')
    for dx in [-.13,.13]:
        tube('StoolLeg',[(x+dx,y-.12,.22),(x+dx,y,.62),(x+dx,y+.12,.22)],.021,'steel','props')

# Distant massing is intentionally cheap and visually quiet.
for i in range(17):
    x=-46+i*5.8+rng.uniform(-1,1);y=rng.uniform(33,65)
    w=rng.uniform(4,7);d=rng.uniform(5,10);h=rng.uniform(19,43)
    box('SkylineTower',(x,y,h/2),(w,d,h),'dark','skyline',.04)
    for zz in range(6,int(h)-2,3):
        for xx in range(3):
            if rng.random()>.55:
                box('DistantWindow',(x-w*.3+xx*w*.3,y-d/2-.02,zz),(.45,.03,.8),'warmglass' if rng.random()>.5 else 'blueglass','skyline',0)

area('MartSignWash',(-2.5,2.5,3.25),(-2.5,-1,.3),(.28,1,.74),520,8)
area('MartFrontFill',(-2.8,2.9,3.0),(-2.8,8,1),(.6,1,.8),180,6)
area('NoodleSignWash',(-13,2.8,3.2),(-13,-1,.4),(1,.28,.05),400,6)
area('ServiceSignWash',(12.8,3.0,3.5),(12.8,0,1),(.45,.28,1),170,6)
area('MoonSoftbox',(-10,-6,29),(0,8,5),(.30,.45,.70),3800,22)
area('AlleyRim',(5,18,12),(5,2,3),(.2,.48,.66),900,7)
world=bpy.data.worlds.new('EP_NightWorld');world.use_nodes=True;scene.world=world
bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND')
bg.inputs['Color'].default_value=(.055,.085,.14,1);bg.inputs['Strength'].default_value=.22

def camera(name,loc,target,lens=35):
    data=bpy.data.cameras.new('EP_'+name);data.lens=lens;data.clip_end=300
    ob=bpy.data.objects.new('EP_'+name,data);collections['lighting'].objects.link(ob)
    ob.location=loc;ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    return ob
hero=camera('StreetCamera',(-16,-23,4.2),(-.8,6,6.1),33)
driver=camera('DriverCamera',(-9,-14,1.6),(-.6,5,4.5),26)
overview=camera('KitOverviewCamera',(29,-31,23),(0,7,5.8),39)
scene.camera=hero
scene.render.resolution_x=1440;scene.render.resolution_y=960;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.filepath=str(OUT/'east-port-street.png')
try: scene.render.engine='CYCLES'
except TypeError as exc: print('Engine fallback:',exc);scene.render.engine='BLENDER_EEVEE'
if scene.render.engine=='CYCLES':
    scene.cycles.samples=32;scene.cycles.use_denoising=True
    scene.cycles.max_bounces=6;scene.cycles.diffuse_bounces=3;scene.cycles.glossy_bounces=4
    scene.cycles.transmission_bounces=2;scene.cycles.volume_bounces=0
scene.view_settings.exposure=.35
for area_ui in bpy.context.screen.areas:
    if area_ui.type=='VIEW_3D':
        area_ui.spaces.active.region_3d.view_perspective='CAMERA'
        area_ui.spaces.active.shading.type='MATERIAL'
bpy.context.view_layer.update()
print('CREATED',scene.name,'objects',len(scene.objects),'render',scene.render.engine)
print('POLYHAVEN_TARGETS',{'asphalt':['EP_RoadSurface','EP_AlleySurface'],'brick':['EP_Mart_UpperFacade','EP_Mart_Parapet','EP_Alley_BackWall']})
print('OUTPUT',str(OUT))
