"""Reassemble runtime-only cockpit details for native Blender review.
Uses direct data API only. Does not export runtime data or change scene settings.
Source: src/z31/cockpit.js and src/z31/z31Instruments.js.
"""
import bpy, math
from mathutils import Matrix, Vector
from collections import Counter
REVIEW_PREFIX='Review_'
coll=bpy.data.collections.get('Runtime Controls Review')
if coll is None:
    coll=bpy.data.collections.new('Runtime Controls Review')
    bpy.context.scene.collection.children.link(coll)
# This script creates a new independent review set each run; it never edits existing geometry.
names=Counter()
C=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))
I=Matrix.Identity(4)
created=[]
def unique(label):
    names[label]+=1
    return REVIEW_PREFIX+label+(f'_{names[label]:03d}' if names[label]>1 else '')
def mat(name,color,rough=.6,metal=0,emission=0,alpha=1):
    m=bpy.data.materials.new(REVIEW_PREFIX+name)
    m.use_nodes=True
    bs=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value=(*color,alpha)
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Alpha'].default_value=alpha
    if emission:
        bs.inputs['Emission Color'].default_value=(*color,1)
        bs.inputs['Emission Strength'].default_value=emission
    if alpha<1:
        bs.inputs['Transmission Weight'].default_value=.85
        bs.inputs['IOR'].default_value=1.45
    m.diffuse_color=(*color,alpha)
    m['review_only']=True
    return m
mats={
'vinyl':mat('Vinyl',(.026,.029,.033),.67),
'leather':mat('Leather',(.019,.021,.024),.48),
'plastic':mat('ABS',(.017,.020,.023),.73),
'black':mat('Recess',(.003,.006,.008),.9),
'graphite':mat('Graphite',(.012,.016,.018),.58),
'silver':mat('Satin_Metal',(.43,.47,.49),.28,.85),
'gold':mat('Muted_Gold',(.50,.37,.15),.33,.7),
'cap':mat('Pale_Control_Caps',(.22,.26,.24),.63),
'ink':mat('Printed_Ink',(.54,.60,.55),.7),
'teal':mat('Digital_Green',(.025,.65,.30),.38,0,.7),
'dim':mat('Digital_Unlit',(.006,.030,.020),.85),
'grid':mat('Display_Grid',(.018,.027,.026),.95),
'red':mat('Warning_Red',(.40,.025,.012),.45,0,.1),
'clock':mat('LCD_Background',(.34,.31,.18),.75),
'glass':mat('Cabin_Glass',(.10,.16,.18),.13,0,0,.10),
'smoke':mat('Smoked_Ttop_Glass',(.012,.021,.025),.16,0,0,.40),
'mirror':mat('Mirror',(.67,.72,.73),.06,1),
}
def mesh(label,verts,faces,material,M=I,smooth=False):
    name=unique(label);data=bpy.data.meshes.new(name)
    data.from_pydata([tuple((C@M)@Vector(v)) for v in verts],[],faces);data.update()
    ob=bpy.data.objects.new(name,data);coll.objects.link(ob);ob.data.materials.append(mats[material])
    for p in data.polygons:p.use_smooth=smooth
    ob['review_only']=True;ob['source']='Runtime cockpit review; not exported'
    created.append(ob);return ob
def box(label,size,pos,material='plastic',M=I,R=None):
    w,h,d=size;x,y,z=pos
    verts=[(sx*w/2,sy*h/2,sz*d/2) for sx,sy,sz in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]]
    T=M@Matrix.Translation((x,y,z))@(R if R is not None else I)
    return mesh(label,verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],material,T)
def face(label,points,z,material='black',M=I):
    return mesh(label,[(x,y,z) for x,y in points],[tuple(range(len(points)))],material,M)
def cylinder(label,radius,depth,pos,material='plastic',M=I,n=32):
    verts=[(radius*math.cos(i*2*math.pi/n),radius*math.sin(i*2*math.pi/n),s*depth/2) for s in [-1,1] for i in range(n)]
    faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    ob=mesh(label,verts,faces,material,M@Matrix.Translation(pos))
    for p in ob.data.polygons:p.use_smooth=p.index>=2
    return ob
def ring(label,r,t,pos,material='plastic',M=I,n=48,k=8):
    verts=[((r+t*math.cos(j*2*math.pi/k))*math.cos(i*2*math.pi/n),(r+t*math.cos(j*2*math.pi/k))*math.sin(i*2*math.pi/n),t*math.sin(j*2*math.pi/k)) for i in range(n) for j in range(k)]
    faces=[(i*k+j,((i+1)%n)*k+j,((i+1)%n)*k+(j+1)%k,i*k+(j+1)%k) for i in range(n) for j in range(k)]
    return mesh(label,verts,faces,material,M@Matrix.Translation(pos),True)
def beam(label,a,b,r,material='plastic',M=I,n=12):
    a,b=Vector(a),Vector(b);v=b-a;rot=v.to_track_quat('Z','Y').to_matrix().to_4x4()
    return cylinder(label,r,v.length,tuple((a+b)/2),material,M@Matrix.Translation((a+b)/2)@rot@Matrix.Translation(-(a+b)/2),n)
def text(label,body,pos,size,material='ink',M=I,center=True):
    name=unique(label);cu=bpy.data.curves.new(name,'FONT');cu.body=body;cu.size=size
    if center:cu.align_x='CENTER'
    cu.extrude=0;cu.resolution_u=4
    ob=bpy.data.objects.new(name,cu);coll.objects.link(ob);ob.data.materials.append(mats[material])
    ob.matrix_world=C@M@Matrix.Translation(pos);ob['review_only']=True;ob['source']='Runtime printed legend'
    created.append(ob);return ob
def button(label,pos,size=(.025,.018,.010),M=I,legend=None):
    ob=box(label,size,pos,'cap',M)
    if legend:text(label+'_Legend',legend,(pos[0],pos[1]-size[1]*.12,pos[2]+size[2]/2+.00025),min(size[1]*.42,size[0]/max(1,len(legend))*.9),'graphite',M)
    return ob
def trim(label,a,b,width,depth,material='vinyl'):
    a,b=Vector(a),Vector(b);v=b-a;T=Matrix.Translation((a+b)/2)@v.to_track_quat('Y','Z').to_matrix().to_4x4()
    return box(label,(width,v.length,depth),(0,0,0),material,T)
# Screen and vector readouts follow the shared 1536 x 640 instrument artwork.
inner=[(-.370,-.139),(.370,-.139),(.356,-.061),(.308,.057),(.231,.132),(-.229,.132),(-.314,.082),(-.360,-.012)]
face('Recessed_Digital_Cluster',[(-.36+x,.963+y) for x,y in inner],-.638,'black')
def px(x,y,z=-.6376):return (-.730+x*.740/1536,1.095-y*.271/640,z)
def rectpx(label,x,y,w,h,material='grid'):
    p=px(x+w/2,y+h/2)
    return box(label,(w*.740/1536,h*.271/640,.00012),p,material)
def labelpx(body,x,y,size=23,material='ink'):
    return text('Cluster_Legend',body,px(x,y,-.63725),size*.271/640,material,center=False)
for x in range(83,1500,76):rectpx('Cluster_Grid',x,135,1,420)
for y in range(135,567,76):rectpx('Cluster_Grid',70,y,1380,1)
def segpx(value,x,y,h=84):
    w=h*.53;t=h*.095
    shapes=[[(t,0),(w-t,0),(w-2*t,t),(2*t,t)],[(w,0),(w,h*.46),(w-t,h*.42),(w-t,t)],[(w,h*.51),(w,h),(w-t,h-t),(w-t,h*.56)],[(t,h),(w-t,h),(w-2*t,h-t),(2*t,h-t)],[(0,h*.51),(t,h*.56),(t,h-t),(0,h)],[(0,0),(t,t),(t,h*.42),(0,h*.46)],[(t,h*.48),(w-t,h*.48),(w-2*t,h*.54),(2*t,h*.54)]]
    codes={'0':[0,1,2,3,4,5],'1':[1,2],'2':[0,1,6,4,3],'3':[0,1,6,2,3],'4':[5,6,1,2],'5':[0,5,6,2,3],'6':[0,5,6,4,2,3],'7':[0,1,2],'8':list(range(7)),'9':[0,1,2,3,5,6]}
    for i,d in enumerate(str(value)):
        for j,poly in enumerate(shapes):
            coords=[px(x+h*.13+u+i*(w+h*.14)-.13*v,y+v,-.63715) for u,v in poly]
            mesh('Digital_Segment',coords,[tuple(range(len(coords)))],'teal' if j in codes[d] else 'dim')
segpx('0',654,143)
labelpx('km/h',723,213,25,'teal');labelpx('SPEED',329,245,28)
labelpx('CRUISE CONT.',914,231,18);labelpx('SET 55 km/h',914,258,18,'dim')
for x,y,w,h in [(445,134,377,2),(445,251,377,2),(445,134,2,119),(820,134,2,119),(285,274,793,2),(80,570,1370,3)]:
    rectpx('Instrument_Divider',x,y,w,h,'ink')
for x,t in [(445,'SENSOR'),(523,'BRAKE'),(601,'DOOR'),(838,'BELT'),(916,'HEAD'),(994,'REAR')]:
    rectpx('Warning_Window',x,60,65,31,'red' if t=='BRAKE' else 'dim');labelpx(t,x+4,82,13,'ink')
for x in [310,1075]:
    direction=-1 if x==310 else 1
    coords=[px(x+direction*u,171+v,-.63715) for u,v in [(-26,-10),(7,-10),(7,-20),(39,0),(7,20),(7,10),(-26,10)]]
    mesh('Turn_Arrow',coords,[tuple(range(7))],'dim')
segpx('8',488,315,43);labelpx('x100r/min',558,354,22);labelpx('TACH',315,546,26)
for i in range(60):
    x=448+i*9.9;u=(x-444)/596;t=min(u/.82,1);top=503-(29+137*(3*t*t-2*t*t*t))+max(0,u-.82)**2*1200+12
    for yy in range(534,int(top),-12):rectpx('Tach_Segment',x,yy,5,8,'teal' if i<7 else 'dim')
for v,x in [('0.5',448),('1',542),('2',670),('3',802),('4',882),('5',939),('6',988),('7',1030)]:labelpx(v,x,581,27,'red' if v in ['6','7'] else 'ink')
labelpx('x1000r/min',1058,578,19)
for j,x in enumerate([169,1160,1251,1342]):
    for i in range(16):rectpx('Vertical_Gauge_Segment',x,505-i*10,29 if j else 38,7,'teal' if i<[13,7,10,12][j] else 'dim')
for t,x in [('FUEL',139),('TEMP',1150),('OIL',1250),('VOLT',1340)]:labelpx(t,x,284,20)
labelpx('F',225,350,22,'teal');labelpx('E',225,518,22,'teal')
labelpx('UNLEADED FUEL ONLY',88,586,11);labelpx('0 0 0 0 0 0  MILE',82,621,17)
segpx('0000',1240,587,21);labelpx('TRIP',1352,603,13,'teal');labelpx('RANGE',1150,635,12,'teal');segpx('240',1261,616,20)
box('Cluster_Bottom_Sill',(.749,.020,.036),(-.36,.800,-.606),'graphite')
box('Cluster_Metal_Edge',(.745,.002,.007),(-.36,.808,-.586),'silver')
for x in [-.068,-.041]:cylinder('Trip_Knob',.006,.012,(x,.821,-.596),'black')
# Demister and air vents.
box('Demister_Recess',(.91,.004,.045),(.07,1.005,-.878),'black')
for n in range(5):box('Demister_Slat',(.905,.002,.002),(.07,1.009,-.896+n*.009),'graphite')
for n in range(14):box('Demister_Crossbar',(.002,.003,.038),(-.363+n*.066,1.008,-.878),'graphite')
for x in [-.720,.044,.352,.704]:
    h=.083 if x==-.720 else .127;y=.979 if x==-.720 else .960
    w=.068 if x==-.720 else .067 if x==.704 else .049
    box('Vent_Recess',(w,h,.014),(x,y,-.606 if x!=-.720 else -.566),'black')
    for n in range(6 if x==-.720 else 8):
        yy=.944+n*.013 if x==-.720 else .906+n*.015
        box('Vent_Louvre',(w-.006,.003,.008),(x,yy,-.552 if x==-.720 else -.595),'graphite')
for yy,legend in [( .897,'LIGHT'),(.857,'HAZ'),(.816,'WIPE'),(.776,'DIM')]:
    button('Switch_Pod',(-.710,yy,-.542),(.043,.025,.012),legend=legend)
# Posed wheel details.
W=Matrix.Translation((-.36,.774,-.190))@Matrix.Rotation(-.22,4,'X')
ring('Wheel_Seam',.1915,.00065,(0,0,-.0105),'graphite',W,112,4)
for side in [-1,1]:
    box('Wheel_Switch_Rail',(.028,.156,.004),(side*.126,-.008,.047),'black',W,Matrix.Rotation(side*.16,4,'Z'))
    beam('Switch_Wing_Edge',(side*.091,.075,.049),(side*.110,-.070,.049),.0011,'silver',W)
for x,y,w in [(-.126,.030,.024),(-.138,-.024,.024),(-.155,-.077,.011),(-.137,-.077,.011),(.126,.030,.024),(.138,-.024,.024),(.139,-.077,.011),(.157,-.077,.011)]:
    button('Wheel_Control',(x,y,.050),(w,.016,.009),W)
for t,x,y,size in [('SW PLAY',-.126,.047,.0053),('FM/AM SCAN',-.136,-.005,.0045),('VOLUME',-.148,-.059,.0047),('RESUME',.126,.048,.0053),('CANCEL',.138,-.005,.0053),('SET - / +',.148,-.058,.005)]:
    text('Wheel_Legend',t,(x,y,.058),size,'ink',W)
box('Z_Badge_Frame',(.030,.034,.002),(0,-.024,.088),'silver',W)
box('Z_Badge_Back',(.026,.030,.002),(0,-.024,.090),'black',W)
text('Gold_Z','Z',(0,-.032,.092),.025,'gold',W)
beam('Steering_Column',(-.36,.68,-.70),(-.36,.774,-.235),.022,'black')
box('Column_Shroud',(.167,.061,.215),(-.36,.739,-.373),'leather')
cylinder('Ignition_Bezel',.020,.012,(-.081,.770,-.418),'silver')
box('Ignition_Key',(.026,.020,.011),(-.078,.768,-.384),'black')
# Round auxiliary instruments: genuine compass + acceleration/MPG, not vents.
for dial,x in enumerate([.134,.255]):
    mesh('Auxiliary_Bowl',[(x+r*math.cos(i*2*math.pi/48),.962+r*math.sin(i*2*math.pi/48),z) for r,z in [(.038,-.6695),(.049,-.6105)] for i in range(48)],[(i,(i+1)%48,(i+1)%48+48,i+48) for i in range(48)],'black',smooth=True)
    ring('Auxiliary_Ring',.054,.0045,(x,.962,-.608),'plastic')
    cylinder('Auxiliary_Face',.0395,.0006,(x,.962,-.649),'black')
    for i in range(32):
        a=i*2*math.pi/32
        p=(x+math.sin(a)*.033,.962+math.cos(a)*.033,-.6485)
        box('Auxiliary_Tick',(.0006,.004 if i%4 else .007,.0002),p,'teal',R=Matrix.Rotation(-a,4,'Z'))
    if dial:
        for t,dx,dy in [('N',0,.024),('E',.025,-.002),('S',0,-.028),('W',-.025,-.002)]:
            text('Compass_Letter',t,(x+dx,.962+dy,-.6479),.006,'teal')
        mesh('Compass_Needle',[(x-.0015,.962,-.6475),(x+.0015,.962,-.6475),(x,.992,-.6475)],[(0,1,2)],'red')
    else:
        text('Acceleration','ACCELERATION',(x,.955,-.6479),.0039,'teal')
        text('MPG','-- MPG',(x,.941,-.6479),.0065,'teal')
        box('Acceleration_Needle',(.0012,.022,.0003),(x,.974,-.6475),'teal')
# Climate and factory cassette in stack-local pose.
S=Matrix.Translation((.202,.738,-.571))@Matrix.Rotation(-.24,4,'X')
box('Stack_Infill',(.268,.310,.013),(0,0,-.007),'black',S)
box('HVAC_Face',(.256,.143,.011),(0,.077,.009),'graphite',S)
button('Climate_AUTO',(-.105,.115,.028),(.036,.023,.009),S,'AUTO')
button('Climate_DEF',(-.063,.115,.024),(.038,.023,.009),S,'DEF')
for n,t in enumerate(['OFF','LO','HI','REC']):
    x=-.115+n*.023;button('Fan_Key',(x,.059,.026),(.012,.018,.009),S);text('Fan_Label',t,(x,.080,.029),.006,'ink',S)
box('Climate_LCD',(.098,.073,.001),(.010,.099,.023),'black',S)
for t,x,y,size in [('SET 72',-.004,.112,.009),('AMB 68',-.004,.086,.009),('AUTO',.034,.116,.006),('FRESH',.034,.098,.006),('FAN LO',.034,.080,.005)]:
    text('Climate_Readout',t,(x,y,.024),size,'teal',S)
for yy in [.136,.064]:button('Temperature_Key',(-.047,yy,.026),(.009,.011,.009),S)
text('Temperature_Label','SET TEMP',(-.047,.097,.028),.0046,'ink',S)
box('Clock_Bezel',(.061,.032,.007),(.092,.116,.018),'black',S)
box('Clock_LCD',(.054,.023,.001),(.092,.116,.023),'clock',S)
text('Clock_Readout','12:00',(.092,.109,.024),.016,'graphite',S)
for x,t in [(.074,'SELECT'),(.114,'RESET')]:
    text('Clock_Legend',t,(x,.085,.027),.0048,'ink',S);button('Clock_Key',(x,.071,.022),(.010,.010,.006),S)
box('Cassette_Face',(.256,.145,.012),(0,-.086,.011),'graphite',S)
box('Cassette_Inset',(.248,.137,.006),(0,-.086,.020),'black',S)
for n,t in enumerate(['FF','REW','APS','STOP/EJ','PRO']):
    x=-.110+n*.028;button('Transport_Key',(x,-.040,.026),(.025,.020,.008),S,t)
box('Tuner_Display',(.087,.021,.001),(.067,-.046,.028),'black',S)
text('Tuner_Readout','FM 98.1',(.067,-.051,.029),.009,'teal',S)
box('Closed_Cassette_Slot',(.087,.023,.009),(-.070,-.084,.025),'graphite',S)
text('Cassette_Legend','AUTO REVERSE',(-.070,-.086,.031),.0048,'ink',S)
button('Play_Key',(-.013,-.084,.028),(.012,.024,.009),S)
text('Play_Label','PLAY',(-.013,-.064,.035),.005,'ink',S)
cylinder('Volume_Knob',.015,.018,(.022,-.084,.035),'silver',S)
text('Volume_Label','SW VOL',(.026,-.062,.035),.005,'ink',S)
button('Tuning_Rocker',(.073,-.085,.028),(.052,.009,.009),S)
for t,x,y in [('MANUAL',.073,-.071),('SCAN',.073,-.102)]:text('Tuner_Label',t,(x,y,.033),.0047,'ink',S)
for n,t in enumerate(['FM/AM','DX','DOLBY','METAL','DEFEAT']):
    x=-.113+n*.021;button('Radio_Mode_Key',(x,-.137,.025),(.013,.016,.008),S);text('Radio_Mode_Legend',t,(x,-.124,.031),.0034,'ink',S)
for n,t in enumerate(['BASS','TREB','BAL','FAD']):
    x=.025+n*.025;cylinder('Tone_Knob',.0045,.010,(x,-.139,.031),'silver',S,n=20);text('Tone_Legend',t,(x,-.125,.031),.0043,'ink',S)
box('Stereo_Edge',(.236,.0015,.003),(0,-.153,.026),'silver',S)
text('Stereo_Power','OUTPUT 80 WATTS',(.070,-.153,.030),.0042,'ink',S)
# Passenger glovebox face and latch.
box('Glovebox_Seam',(.389,.209,.015),(.551,.761,-.665),'black')
box('Glovebox_Face',(.374,.194,.016),(.551,.763,-.654),'vinyl')
box('Glovebox_Latch',(.061,.012,.017),(.552,.841,-.640),'graphite')
# Automatic selector and Bodysonic tunnel controls.
box('Console_Upper_Edge',(.262,.014,.840),(.188,.476,.071),'graphite')
box('Console_Upper_Surface',(.250,.008,.819),(.188,.486,.075),'plastic')
box('Console_Ashtray',(.231,.009,.076),(.188,.510,-.389),'black')
box('Selector_Frame',(.165,.023,.220),(.183,.509,-.141),'graphite')
box('Selector_Metal_Edge',(.153,.005,.207),(.183,.524,-.141),'silver')
box('Selector_Insert',(.142,.008,.195),(.183,.530,-.141),'black')
box('Lever_Gate',(.016,.012,.139),(.166,.538,-.139),'graphite')
H=Matrix.Translation((.168,.541,-.1977))@Matrix.Rotation(-.12,4,'X')
beam('Shifter_Shaft',(0,0,0),(0,.11,0),.007,'silver',H)
box('Automatic_T_Grip',(.070,.035,.038),(0,.122,0),'leather',H)
box('Shifter_Release',(.013,.019,.027),(-.037,.120,0),'silver',H)
UP=Matrix.Rotation(-math.pi/2,4,'X')
for i,t in enumerate(['P','R','N','D','2','1']):
    text('Selector_Legend',t,(.229,.2097-i*.0269,.0003),.012,'red' if i==0 else 'ink',Matrix.Translation((0,.540,0))@UP)
BP=Matrix.Translation((.188,.509,.186))@UP
box('Bodysonic_Plate',(.214,.191,.010),(0,0,-.004),'graphite',BP)
for x,t in [(-.064,'BODYSONIC'),(.060,'INTENSITY')]:
    cylinder('Bodysonic_Knob',.020,.015,(x,.035,.015),'silver',BP)
    text('Bodysonic_Legend',t,(x,-.002,.017),.0065,'ink',BP)
button('Bodysonic_Select',(.044,-.018,.011),(.050,.017,.007),BP,'SELECT')
button('Map_Lamp',(.044,-.064,.011),(.050,.017,.007),BP,'LAMP')
box('Console_Armrest',(.250,.068,.265),(.188,.490,.410),'leather')
beam('Parking_Brake_Shaft',(.355,.495,.268),(.355,.531,.018),.017,'black')
box('Parking_Brake_Grip',(.044,.030,.105),(.355,.532,.079),'leather')
# Runtime roof surrounds/visors/glass, kept separate from authored new cabin shell.
for side in [-1,1]:
    trim('A_Pillar_Trim',(side*.748,.93,-.975),(side*.700,1.565,-.600),.092,.048)
    trim('Roof_Rail',(side*.703,1.592,-.565),(side*.716,1.626,.800),.088,.046)
    V=Matrix.Translation((side*.355,1.558,-.572))
    box('Folded_Visor',(.345,.024,.152),(0,-.010,.075),'vinyl',V,Matrix.Rotation(-.10,4,'X'))
    beam('Visor_Hinge',(side*.545,1.568,-.565),(side*.53,1.555,-.565),.0045,'graphite')
    box('Visor_Catch',(.020,.016,.026),(side*.172,1.570,-.555),'graphite')
trim('Windshield_Header',(-.705,1.585,-.600),(.705,1.585,-.600),.110,.054)
trim('Center_T_Bar',(0,1.606,-.548),(0,1.636,.812),.262,.040)
box('Rear_Roof_Header',(1.48,.055,.134),(0,1.63,.852),'leather')
for side in [-1,1]:
    box('Smoked_Ttop',(.53,.001,1.33),(side*.40,1.648,.118),'smoke')
    points=[(side*.742,y,z) for z,y in [(-.925,.862),(-.615,1.535),(.785,1.585),(.785,.862)]]
    mesh('Door_Side_Glass',points,[(0,1,2,3)],'glass')
G=Matrix.Translation((0,1.28,-.895))@Matrix.Rotation(.47,4,'X')
box('Windshield_Glass',(1.43,.61,.001),(0,0,0),'glass',G)
beam('Mirror_Stem',(0,1.563,-.577),(0,1.483,-.65),.012,'graphite')
box('Rear_View_Mirror_Housing',(.255,.078,.024),(0,1.479,-.645),'black')
box('Rear_View_Mirror',(.232,.058,.001),(0,1.479,-.632),'mirror')
# Buckles and door handles stay at the existing runtime positions.
for x in [-.36,.50]:
    out=-1 if x<0 else 1;xx=x-out*.230
    box('Inboard_Seatbelt_Buckle',(.024,.028,.043),(xx,.438,.503),'graphite')
    box('Buckle_Release',(.016,.014,.025),(xx,.454,.503),'red')
for side in [-1,1]:
    box('Door_Handle_Recess',(.047,.073,.122),(side*.729,.754,-.235),'black')
    box('Door_Handle',(.029,.013,.089),(side*.702,.758,-.235),'silver')
    beam('Door_Diagonal_Grab',(side*.704,.517,.400),(side*.704,.696,-.055),.018,'graphite')
    if side<0:
        for z in [.033,.083]:
            box('Window_Switch',(.036,.009,.040),(side*.697,.565,z),'cap')
    cylinder('Door_Lock_Pin',.0065,.034,(0,0,0),'silver',Matrix.Translation((side*.726,.884,.585))@Matrix.Rotation(math.pi/2,4,'X'))
print({'review_objects_created':len(created),'mesh_objects':sum(o.type=='MESH' for o in created),'text_objects':sum(o.type=='FONT' for o in created),'collection':coll.name,'review_only':all(o.get('review_only') for o in created)})

# Match the runtime's original embroidered seat crest in the native review scene.
import bpy,json,math,os
from mathutils import Vector
root=r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31'
col=bpy.data.collections['Runtime Controls Review'];anchor=json.load(open(os.path.join(root,'src','z31','authored','driverGeometry.json')))['anchors']['seatCrest']
n=Vector((anchor['normal'][0],-anchor['normal'][2],anchor['normal'][1])).normalized();q=n.to_track_quat('Z','Y');u=q@Vector((1,0,0));v=q@Vector((0,1,0));mat=bpy.data.materials['Review_Muted_Gold']
for seat in [-.36,.50]:
 p=anchor['position'];c=Vector((p[0]+seat,-p[2],p[1]))+n*.0035;tag='Driver' if seat<0 else 'Passenger'
 verts=[];faces=[]
 for i in range(64):
  a=math.tau*i/64
  for rad in [.023,.024]:verts.append(c+(u*math.cos(a)+v*math.sin(a))*rad)
 for i in range(64):faces.append((i*2,i*2+1,((i+1)%64)*2+1,((i+1)%64)*2))
 me=bpy.data.meshes.new('Review_'+tag+'_crest_ring');me.from_pydata(verts,[],faces);me.update();ob=bpy.data.objects.new(me.name,me);col.objects.link(ob);me.materials.append(mat);ob['review_only']=True
 for content,dy,size in [('NISSAN',.009,.0065),('50',-.001,.014),('ANNIVERSARY',-.012,.004)]:
  name='Review_'+tag+'_crest_'+content;cu=bpy.data.curves.new(name,'FONT');cu.body=content;cu.size=size
  for prop in ['align_x','align_y']:
   values=[i.identifier for i in cu.bl_rna.properties[prop].enum_items]
   if 'CENTER' in values:setattr(cu,prop,next(x for x in values if x=='CENTER'))
  ob=bpy.data.objects.new(name,cu);col.objects.link(ob);ob.location=c+v*dy+n*.0003;ob.rotation_euler=q.to_euler();cu.materials.append(mat);ob['review_only']=True
