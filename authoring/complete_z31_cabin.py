# Authored through Blender MCP; references: local RM Sotheby's 1984 Anniversary cabin.
# Shapes are photo estimates, not factory measured. Web basis X right,Y up,Z rear.
import bpy, bmesh, math, json, os
from mathutils import Vector
ROOT=r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31'
NAME='Cabin Completion'
old=bpy.data.collections.get(NAME)
if old:
    for ob in list(old.objects): bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.collections.remove(old)
COL=bpy.data.collections.new(NAME);bpy.context.scene.collection.children.link(COL)
OBJECTS=[]
COL['reference']='RM Sothebys US 1984 Nissan 300ZX Turbo 50th Anniversary automatic'
COL['measured']=False
COL['notes']='Reference guided enclosure; rear cargo and hidden profiles are estimates.'
MATS={}
for key,col,rough,metal in [
 ('vinyl',(.031,.037,.041),.49,0),('leather',(.024,.029,.032),.40,0),
 ('plastic',(.022,.026,.029),.43,0),('graphite',(.038,.043,.046),.46,.08),
 ('black',(.008,.010,.012),.58,0),('silver',(.53,.56,.58),.27,.85),
 ('carpet',(.016,.019,.021),.96,0),('gold',(.38,.26,.085),.41,.65)]:
 m=bpy.data.materials.get(key) or bpy.data.materials.new(key);m.use_nodes=True;m.diffuse_color=(*col,1)
 p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(*col,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
 if key in ['vinyl','leather','carpet']:
  noise=m.node_tree.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=480 if key!='carpet' else 690;noise.inputs['Detail'].default_value=2
  bump=m.node_tree.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.17 if key!='carpet' else .35;bump.inputs['Distance'].default_value=.00065 if key!='carpet' else .0011
  m.node_tree.links.new(noise.outputs['Fac'],bump.inputs['Height']);m.node_tree.links.new(bump.outputs['Normal'],p.inputs['Normal'])
 MATS[key]=m
m=bpy.data.materials.get('cabinGlass') or bpy.data.materials.new('cabinGlass');m.use_nodes=True
p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(.13,.22,.24,1);p.inputs['Roughness'].default_value=.065;p.inputs['Transmission Weight'].default_value=.94;p.inputs['IOR'].default_value=1.47
MATS['cabinGlass']=m

def xyz(p):return (p[0],-p[2],p[1])
def origin(parent):
 if parent=='doorL':return Vector((-.782,0,-.57))
 if parent=='doorR':return Vector((.782,0,-.57))
 return Vector((0,0,0))
def mesh(name,verts,faces,mat='plastic',parent='car',smooth=False):
 base=origin(parent);d=bpy.data.meshes.new(name);d.from_pydata([xyz(Vector(p)-base) for p in verts],[],faces);d.update()
 bm=bmesh.new();bm.from_mesh(d);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
 if all(e.is_manifold for e in bm.edges) and bm.calc_volume(signed=True)<0:bmesh.ops.reverse_faces(bm,faces=list(bm.faces))
 bm.to_mesh(d);bm.free()
 ob=bpy.data.objects.new(name,d);COL.objects.link(ob);ob.location=xyz(base);ob.data.materials.append(MATS[mat]);ob['runtime_material']=mat;ob['runtime_parent']=parent;ob['cabin_completion']=True
 if '_buckled' in parent:ob.hide_set(True);ob.hide_render=True
 for f in d.polygons:f.use_smooth=smooth
 OBJECTS.append(ob);return ob

def box(name,center,size,mat='plastic',bevel=.005,parent='car'):
 c=Vector(center);sx,sy,sz=[v/2 for v in size]
 vs=[c+Vector((x,y,z)) for x,y,z in [(-sx,-sy,-sz),(sx,-sy,-sz),(sx,sy,-sz),(-sx,sy,-sz),(-sx,-sy,sz),(sx,-sy,sz),(sx,sy,sz),(-sx,sy,sz)]]
 ob=mesh(name,vs,[(0,3,2,1),(4,5,6,7),(0,1,5,4),(3,7,6,2),(0,4,7,3),(1,2,6,5)],mat,parent)
 if bevel:
  bm=bmesh.new();bm.from_mesh(ob.data);bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(bevel,min(size)*.45),segments=3);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(ob.data);bm.free();ob.data.update()
 return ob

def loft(name,rings,mat='plastic',parent='car',cap=True,smooth=True):
 n=len(rings[0]);vs=[p for r in rings for p in r];fs=[]
 for j in range(len(rings)-1):
  for i in range(n):fs.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
 if cap:fs += [tuple(range(n-1,-1,-1)),tuple((len(rings)-1)*n+i for i in range(n))]
 return mesh(name,vs,fs,mat,parent,smooth)

def tube(name,points,r=.006,mat='black',parent='car',segments=8):
 rings=[]
 for j,p in enumerate(points):
  t=(Vector(points[min(j+1,len(points)-1)])-Vector(points[max(0,j-1)])).normalized();a=t.cross(Vector((0,1,0)))
  if a.length<.01:a=t.cross(Vector((1,0,0)))
  a.normalize();b=t.cross(a).normalized()
  rings.append([Vector(p)+r*(math.cos(i*math.tau/segments)*a+math.sin(i*math.tau/segments)*b) for i in range(segments)])
 return loft(name,rings,mat,parent,smooth=True)

def sidepanel(name,side,points,xin,xout,mat='vinyl',parent='car'):
 n=len(points);vs=[(side*x,y,z) for x in [xin,xout] for z,y in points]
 fs=[tuple(range(n-1,-1,-1)),tuple(n+i for i in range(n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
 return mesh(name,vs,fs,mat,parent)

def ribbon(name,points,width=.044,mat='black',parent='car'):
 rings=[]
 for j,p in enumerate(points):
  t=Vector(points[min(j+1,len(points)-1)])-Vector(points[max(0,j-1)])
  a=Vector((-t.y,t.x,0)).normalized()*width/2
  if a.length<.001:a=Vector((width/2,0,0))
  rings.append([Vector(p)-a+Vector((0,0,-.001)),Vector(p)+a+Vector((0,0,-.001)),Vector(p)+a+Vector((0,0,.001)),Vector(p)-a+Vector((0,0,.001))])
 return loft(name,rings,mat,parent,smooth=False)

# One closed molded carpet pan: rising toe board, side returns, continuous seat bay.
rings=[]
for z,y,w in [(-1.035,.335,.742),(-.91,.260,.742),(-.72,.143,.751),(-.53,.103,.753),(.10,.103,.753),(.66,.103,.753),(.875,.112,.742)]:
 pts=[(-w,.326),(-w+.025,.329),(-w+.050,y+.042),(-w+.095,y),(.69,y),(.72,y+.04),(.742,.329),(.777,.326),(.777,.065),(-w,.065)]
 rings.append([(x,yy,z) for x,yy in pts])
loft('Cabin_closed_carpet_pan',rings,'carpet',smooth=False)
box('Cabin_full_firewall',(0,.465,-1.034),(1.47,.37,.052),'carpet',.015)
for side in [-1,1]:
 sidepanel('Cabin_toeboard_kick_'+str(side),side,[(-1.025,.63),(-.77,.61),(-.55,.34),(-.50,.14),(-.89,.16),(-1.025,.33)],.713,.753,'carpet')
 # Lower dash closes the space above the pedal/footwell without blocking leg room.
 box('Cabin_under_dash_return_'+str(side),(side*.44,.621,-.894),(.52,.035,.23),'plastic',.012)
 # Rolled sill and bright entry scuff plate.
 rings=[]
 for z,f in [(-.62,.6),(-.56,1),(.73,1),(.85,.55)]:
  rings.append([(side*x,y,z) for x,y in [(.711,.13),(.731,.284),(.747,.316),(.790,.316),(.802,.292),(.798,.097),(.745,.097)]])
 loft('Cabin_molded_sill_'+str(side),rings,'vinyl',smooth=False)
 box('Cabin_entry_scuff_'+str(side),(side*.762,.323,.135),(.041,.005,1.16),'silver',.002)
 for k in [-1,0,1]:box('Cabin_scuff_rib_'+str(side)+'_'+str(k),(side*.762+k*.009,.327,.135),(.0012,.0013,1.08),'graphite',.0004)
 box('Cabin_sill_anniversary_inlay_'+str(side),(side*.762,.330,.17),(.030,.002,.16),'black',.001)
 # Continuous front door-jamb to rear B-pillar weather seal.
 tube('Cabin_door_aperture_seal_'+str(side),[(side*.778,.328,-.58),(side*.778,.69,-.615),(side*.756,.929,-.954),(side*.704,1.565,-.600),(side*.716,1.626,.790),(side*.732,1.36,.81),(side*.757,.87,.81),(side*.783,.35,.81),(side*.778,.328,-.58)],.0085,'black')
 # Long carpet mats, stitched binding and separate rubber heel reinforcement.
 x=-.38 if side<0 else .465
 box('Cabin_bound_floor_mat_'+str(side),(x,.116,-.085),(.500,.013,.59),'black',.022)
 box('Cabin_carpet_mat_face_'+str(side),(x,.124,-.085),(.483,.007,.573),'carpet',.019)
 tube('Cabin_mat_binding_'+str(side),[(x-.237,.129,-.365),(x+.237,.129,-.365),(x+.237,.129,.194),(x-.237,.129,.194),(x-.237,.129,-.365)],.0020,'graphite',segments=6)
 if side<0:
  box('Cabin_rubber_heel_pad',(x,.132,-.315),(.195,.007,.125),'black',.008)
  for j in range(9):box('Cabin_heel_pad_rib_'+str(j),(x-.08+j*.020,.137,-.315),(.003,.003,.107),'graphite',.001)
# Closed raised bulkhead, cargo deck, wheelhouse enclosures and hatch inner edge.
box('Cabin_rear_bulkhead',(0,.302,.899),(1.47,.391,.055),'carpet',.013)
loft('Cabin_cargo_carpet_deck',[[(-.722,.467,z),(.722,.467,z),(.722,.430,z),(-.722,.430,z)] for z in [.91,1.48,1.97]],'carpet',smooth=False)
box('Cabin_hatch_lower_wall',(0,.647,1.978),(1.35,.386,.067),'carpet',.020)
for side in [-1,1]:
 sidepanel('Cabin_rear_quarter_lower_'+str(side),side,[(.82,.43),(.82,.87),(1.10,.88),(1.79,.80),(2.0,.75),(2.0,.44)],.686,.754,'vinyl')
 box('Cabin_cargo_wheelhouse_'+str(side),(side*.626,.552,1.31),(.22,.181,.71),'carpet',.067)
 sidepanel('Cabin_B_pillar_trim_'+str(side),side,[(.783,.38),(.783,1.62),(.906,1.598),(.958,1.49),(.957,.41)],.684,.743,'vinyl')
 sidepanel('Cabin_C_pillar_trim_'+str(side),side,[(.898,1.59),(.99,1.61),(1.96,.88),(1.98,.76),(1.78,.81)],.629,.737,'vinyl')
 # Genuine open quarter-window shape with separate glass and a continuous rubber seal.
 window=[(.949,.874),(.949,1.462),(1.704,.897),(1.724,.845)]
 sidepanel('Cabin_quarter_window_'+str(side),side,window,.723,.725,'cabinGlass')
 tube('Cabin_quarter_window_rubber_'+str(side),[(side*.722,y,z) for z,y in window+[window[0]]],.009,'black')
 # Belt D-ring, anchor foot and open slot; stowed webbing is a flat woven ribbon.
 box('Cabin_belt_anchor_plinth_'+str(side),(side*.690,1.207,.822),(.023,.070,.055),'black',.010)
 tube('Cabin_belt_D_ring_'+str(side),[(side*.675,1.218,.805),(side*.675,1.236,.773),(side*.675,1.197,.755),(side*.675,1.185,.792),(side*.675,1.218,.805)],.004,'graphite')
 # Recessed cargo access covers and rear storage lips.
 box('Cabin_cargo_access_panel_'+str(side),(side*.29,.474,1.45),(.505,.008,.615),'graphite',.015)
 box('Cabin_cargo_access_carpet_'+str(side),(side*.29,.479,1.45),(.490,.005,.596),'carpet',.012)
 box('Cabin_cargo_pull_recess_'+str(side),(side*.29,.484,1.68),(.076,.008,.027),'black',.006)
 for z in [1.05,1.82]:
  tube('Cabin_cargo_tiedown_'+str(side)+'_'+str(z),[(side*.548,.491,z-.022),(side*.548,.510,z-.022),(side*.548,.510,z+.022),(side*.548,.491,z+.022)],.0035,'graphite')
# Hatch glass is a deliberate window; lower enclosure and frame prevent the old open-back hole.
front=[(-.626,1.575,.963),(.626,1.575,.963)]
rear=[(-.624,.891,1.955),(.624,.891,1.955)]
mesh('Cabin_hatch_glass',[front[0],front[1],rear[1],rear[0],(front[0][0],front[0][1]-.004,front[0][2]),(front[1][0],front[1][1]-.004,front[1][2]),(rear[1][0],rear[1][1]-.004,rear[1][2]),(rear[0][0],rear[0][1]-.004,rear[0][2])],[(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],'cabinGlass')
tube('Cabin_hatch_inner_weatherstrip',[front[0],front[1],rear[1],rear[0],front[0]],.018,'black')
for i in range(1,11):
 t=i/12;y=1.575+(.891-1.575)*t;z=.963+(1.955-.963)*t
 tube('Cabin_hatch_demister_'+str(i),[(-.600,y-.006,z),(.600,y-.006,z)],.00065,'gold',segments=4)
box('Cabin_hatch_latch_cover',(0,.790,1.945),(.184,.076,.042),'plastic',.012)
box('Cabin_hatch_latch_recess',(0,.819,1.918),(.063,.016,.030),'black',.003)
# Narrow seals along the fixed T-top opening; no opaque fill over removable panes.
for side in [-1,1]:
 for x in [.145,.670]:
  tube('Cabin_Ttop_long_seal_'+str(side)+'_'+str(x),[(side*x,1.630,-.544),(side*x,1.650,.785)],.007,'black')
 for z,y in [(-.554,1.626),(.803,1.653)]:
  tube('Cabin_Ttop_end_seal_'+str(side)+'_'+str(z),[(side*.145,y,z),(side*.674,y,z)],.0065,'black')
 box('Cabin_Ttop_fixed_locator_'+str(side),(side*.639,1.612,.746),(.047,.025,.050),'graphite',.004)
# Seat runners and manual adjustment hardware below original seats.
for x in [-.36,.50]:
 side=-1 if x<0 else 1
 for dx in [-.155,.155]:
  box('Cabin_seat_track_'+str(x)+'_'+str(dx),(x+dx,.202,.441),(.025,.034,.54),'black',.004)
  box('Cabin_seat_track_upper_'+str(x)+'_'+str(dx),(x+dx,.229,.452),(.020,.025,.43),'graphite',.003)
 tube('Cabin_seat_release_bar_'+str(x),[(x-.16,.247,.202),(x-.16,.232,.145),(x+.16,.232,.145),(x+.16,.247,.202)],.006,'black')
 box('Cabin_seat_recline_cover_'+str(x),(x+side*.216,.410,.695),(.022,.135,.14),'plastic',.014)
 tube('Cabin_seat_recline_lever_'+str(x),[(x+side*.232,.449,.713),(x+side*.232,.492,.671),(x+side*.232,.494,.638)],.009,'graphite')
 # Outer shoulder anchor to inboard buckle. Belts share the runtime dynamic groups.
 id='beltL' if x<0 else 'beltR';upper=(side*.675,1.205,.785);buckle=(-.130 if x<0 else .246,.458,.503)
 ribbon('Cabin_'+id+'_shoulder_webbing',[upper,(x+side*.11,.907,.494),(x-side*.15,.737,.420),buckle],.044,'black',id+'_buckled')
 ribbon('Cabin_'+id+'_lap_webbing',[(x+side*.215,.463,.525),(x,.464,.422),buckle],.044,'black',id+'_buckled')
 ribbon('Cabin_'+id+'_stowed_webbing',[upper,(side*.681,1.165,.779),(side*.711,.775,.770),(side*.717,.394,.748)],.044,'black',id+'_stowed')
 box('Cabin_belt_lower_anchor_'+str(x),(side*.716,.341,.747),(.036,.047,.061),'graphite',.006)
# Automatic transmission has a broad brake and a narrow accelerator, plus the dead pedal.
# Pedals are closed, beveled solids with transverse rubber tread and visible arms.
for name,x,y,z,w,h in [('brake',-.405,.291,-.708,.162,.088),('accelerator',-.231,.249,-.681,.045,.142),('dead_pedal',-.655,.225,-.695,.085,.180)]:
 box('Cabin_'+name+'_pedal',(x,y,z),(w,h,.022),'black',.008)
 for j in range(5 if name=='brake' else 7):
  n=5 if name=='brake' else 7;yy=y-h*.35+j*h*.70/(n-1)
  box('Cabin_'+name+'_tread_'+str(j),(x,yy,z+.014),(w*.82,.0035,.004),'graphite',.001)
 if name!='dead_pedal':tube('Cabin_'+name+'_pedal_arm',[(x,y+.016,z-.015),(x,y+.16,z-.12),(x,.515,-.994)],.008,'graphite',segments=6)
# Sculpted door cards. Every item is exported in its actual hinge-local coordinate frame.
for side in [-1,1]:
 par='doorL' if side<0 else 'doorR';tag='left' if side<0 else 'right'
 outline=[(-.575,.807),(-.51,.844),(.674,.848),(.769,.801),(.769,.337),(.708,.299),(-.506,.299),(-.566,.350)]
 sidepanel('Cabin_'+tag+'_closed_door_card',side,outline,.725,.784,'vinyl',par)
 sidepanel('Cabin_'+tag+'_upper_padded_panel',side,[(-.53,.720),(-.53,.808),(.69,.815),(.734,.779),(.722,.720)],.704,.735,'leather',par)
 # Gathered leather is one continuous surface, pinched at its stitched edges.
 verts=[];faces=[];N=96;M=8
 for j in range(M+1):
  v=j/M;y=.538+.179*v
  for i in range(N+1):
   u=i/N;z=-.269+.898*u;fade=math.sin(math.pi*v)**.7*min(1,u*15,(1-u)*15)
   fold=(.004*math.sin(u*math.tau*24)+.0018*math.sin(u*math.tau*43+v*1.6))*fade
   verts.append((side*(.707-fold-.004*math.sin(v*math.pi)),y,z))
 for j in range(M):
  for i in range(N):a=j*(N+1)+i;faces.append((a,a+1,a+N+2,a+N+1))
 ob=mesh('Cabin_'+tag+'_gathered_leather_insert',verts,faces,'leather',par,True)
 # Backing makes the insert a closed solid rather than a floating sheet.
 sol=ob.modifiers.new('Leather backing','SOLIDIFY');sol.thickness=.003
 for y in [.536,.719]:tube('Cabin_'+tag+'_insert_stitched_binding_'+str(y),[(side*.704,y,-.269),(side*.704,y,.629)],.002,'graphite',par,6)
 # Padded armrest: tapered rounded cross sections in world door frame.
 rings=[]
 for z,scale in [(-.145,.62),(-.118,1),(.45,1),(.513,.68)]:
  cx=side*.701;cy=.520
  rings.append([(cx+side*dx*scale,cy+dy*scale,z) for dx,dy in [(-.040,-.020),(-.044,.010),(-.029,.039),(.011,.037),(.039,.009),(.032,-.024)]])
 loft('Cabin_'+tag+'_rolled_armrest',rings,'leather',par,True,True)
 # A real open pocket, with a recessed rear wall, molded front lip and end returns.
 box('Cabin_'+tag+'_pocket_recess',(side*.718,.385,.14),(.010,.110,.862),'black',.009,par)
 box('Cabin_'+tag+'_pocket_front',(side*.683,.357,.14),(.018,.067,.862),'plastic',.013,par)
 box('Cabin_'+tag+'_pocket_bottom',(side*.702,.326,.14),(.057,.012,.838),'plastic',.006,par)
 for z in [-.281,.561]:box('Cabin_'+tag+'_pocket_end_'+str(z),(side*.701,.366,z),(.056,.087,.017),'plastic',.007,par)
 tube('Cabin_'+tag+'_pocket_rolled_lip',[(side*.673,.388,-.271),(side*.673,.398,-.22),(side*.673,.398,.51),(side*.673,.388,.551)],.0055,'vinyl',par)
 tube('Cabin_'+tag+'_upper_bright_line',[(side*.705,.822,-.498),(side*.705,.824,.683)],.0021,'silver',par,6)
 tube('Cabin_'+tag+'_top_padded_roll',[(side*.740,.855,-.543),(side*.736,.861,-.49),(side*.736,.861,.686),(side*.744,.846,.729)],.019,'vinyl',par,10)
 # Discrete fixing heads at the lower card, with original-sized slot recesses.
 for z in [-.48,.66]:
  tube('Cabin_'+tag+'_trim_fastener_'+str(z),[(side*.711,.326,z),(side*.704,.326,z)],.0045,'graphite',par,10)
# Close the actual interfaces between the separately authored dashboard, doors
# and floor. These are fitted closed solids, not a screen-space/backface patch.
# Fixed jambs stay on the body; the leading door returns use the door hinge frame.
for side in [-1,1]:
 tag='left' if side<0 else 'right';par='doorL' if side<0 else 'doorR'
 sidepanel('Cabin_'+tag+'_continuous_hinge_jamb',side,
  [(-1.048,.285),(-1.048,.961),(-.958,.973),(-.925,.858),(-.599,.858),(-.599,.294)],
  .727,.795,'vinyl')
 # The end cheek joins the molded dash end to the jamb behind the switch pod.
 # Its inboard edge is outboard of the controls, retaining their hand clearance.
 sidepanel('Cabin_'+tag+'_dash_end_cheek',side,
  [(-.962,.641),(-.962,.970),(-.811,.981),(-.676,.930),(-.594,.851),(-.594,.611),(-.749,.600)],
  .735,.781,'vinyl')
 # Continue the kick panel up to the underside of the dashboard and into the sill.
 sidepanel('Cabin_'+tag+'_kick_to_jamb_return',side,
  [(-1.040,.143),(-1.040,.669),(-.598,.669),(-.545,.363),(-.501,.143)],
  .712,.755,'carpet')
 sidepanel('Cabin_'+tag+'_door_leading_return',side,
  [(-.593,.303),(-.593,.849),(-.535,.860),(-.479,.839),(-.479,.299)],
  .724,.790,'vinyl',par)
 # A compressed rubber seam overlaps the joint, but the body never spans the door.
 tube('Cabin_'+tag+'_front_door_compression_seal',
  [(side*.778,.309,-.597),(side*.778,.576,-.597),(side*.775,.827,-.597),(side*.757,.859,-.621),(side*.750,.861,-.908)],
  .009,'black',segments=8)
 # Seal the small lower-front triangle between the A-pillar foot and door top.
 sidepanel('Cabin_'+tag+'_A_pillar_foot_gusset',side,
  [(-.982,.926),(-.946,1.003),(-.887,.888),(-.835,.857),(-.951,.853)],
  .726,.782,'vinyl')
# Hidden upper firewall closes the join beneath the back of the padded dash.
box('Cabin_upper_firewall_return',(0,.776,-1.041),(1.515,.366,.046),'plastic',.005)
# The windshield's bottom edge is y=1.008,z=-1.033; the padded dash ended
# below it. A tapered cowl bridges the full width while leaving the demister clear.
loft('Cabin_windshield_lower_cowl',[
 [(x,.933,-1.062),(x,1.011,-1.041),(x,1.009,-1.010),(x,.959,-.984),(x,.928,-1.005)]
 for x in [-.765,-.710,0,.710,.765]],'vinyl',smooth=False)

# Full-cabin audit: roof frame to pane reveals and the hatch transition.
# The panes remain removable. Only their narrow perimeter sits on these lips.
for side in [-1,1]:
 tag='left' if side<0 else 'right'
 for label,x0,x1 in [('inner',.123,.151),('outer',.652,.699)]:
  loft('Cabin_'+tag+'_Ttop_'+label+'_frame_lip',[
   [(side*x0,1.626,z),(side*x1,1.626,z),(side*x1,1.660,z),(side*x0,1.660,z)]
   for z in [-.560,.790,.821]],'vinyl',smooth=False)
 for label,z in [('front',-.550),('rear',.798)]:
  box('Cabin_'+tag+'_Ttop_'+label+'_frame_lip',(side*.41,1.645,z),(.574,.038,.044),'vinyl',.004)
 # Side glazing and roof rail were independently sloped. Close their join
 # above the glass, without extending opaque trim into the window aperture.
 loft('Cabin_'+tag+'_side_window_upper_reveal',[
  [(side*x,y,z) for x,y in [(.727,1.535+(z+.615)*.05/1.4-.006),(.761,1.535+(z+.615)*.05/1.4-.006),(.761,1.634),(.727,1.634)]]
  for z in [-.616,-.50,0,.50,.795]],'vinyl',smooth=False)
 # Join the front side-glass edge to the raked A-pillar, not across the glass.
 sidepanel('Cabin_'+tag+'_A_pillar_glazing_reveal',side,
  [(-.946,.864),(-.628,1.560),(-.589,1.560),(-.608,1.532),(-.919,.857)],
  .724,.769,'vinyl')
 # C-pillar's lower contour did not meet the triangular quarter-glass seal.
 sidepanel('Cabin_'+tag+'_quarter_glass_upper_reveal',side,
  [(.936,1.570),(.940,1.458),(1.712,.881),(1.795,.807)],
  .688,.737,'vinyl')
 # Behind the seat: bridge the sill, B-pillar foot and raised cargo bulkhead.
 sidepanel('Cabin_'+tag+'_rear_sill_riser',side,
  [(.777,.100),(.777,.429),(.944,.486),(1.002,.473),(1.002,.100)],
  .710,.782,'carpet')
# Front header and rear header are raked transitions, rather than floating bars.
loft('Cabin_front_header_roof_return',[
 [(x,1.572,-.642),(x,1.610,-.642),(x,1.664,-.550),(x,1.664,-.527),(x,1.621,-.527),(x,1.572,-.602)]
 for x in [-.736,0,.736]],'vinyl',smooth=False)
loft('Cabin_rear_header_hatch_return',[
 [(x,1.607,.896),(x,1.656,.896),(x,1.596,.980),(x,1.566,.980),(x,1.572,.953)]
 for x in [-.694,0,.694]],'vinyl',smooth=False)
box('Cabin_hatch_lower_sill_return',(0,.859,1.971),(1.40,.090,.067),'vinyl',.012)

# The original tunnel was a constant-width offset extrusion and intersected
# the passenger cushion. Taper its upper deck into the center gap aft of the shifter.
def console_taper(z):
 t=max(0,min(1,(z+.10)/.33));return t*t*(3-2*t)
for label,mat,width,low,high in [('edge','graphite',.262,.469,.483),('top','plastic',.250,.482,.490)]:
 rings=[]
 for z in [-.349,-.10,0,.10,.23,.49]:
  t=console_taper(z);cx=.188-.088*t;w=width*(1-.2*t)/2
  rings.append([(cx-w,low,z),(cx+w,low,z),(cx+w,high,z),(cx-w,high,z)])
 loft('Cabin_tapered_console_deck_'+label,rings,mat,smooth=False)

# Keep scene organized and preserve the exact reference choice and limitations in the asset.
print('Cabin authored parts:',len(OBJECTS),'triangles before evaluation:',sum(sum(len(f.vertices)-2 for f in ob.data.polygons) for ob in OBJECTS))

# Repair inherited empty boolean material slot on the original dash.
ob=bpy.data.objects.get('continuous_padded_dash')
if ob:
 ob.data.materials.clear();ob.data.materials.append(MATS['vinyl'])
 for face in ob.data.polygons:face.material_index=0

# Export additions by runtime parent/material, retaining editable individual parts in Blender.
def export_cabin():
 export={'revision':'blender-cabin-audited-3','units':'meters','measured':False,'authoring':'Blender MCP only; reference-guided original meshes','referenceTrim':'US 1984 Z31 Turbo 50th Anniversary automatic','limits':'Photo-based dimensions; rear hidden surfaces estimated; no factory-dimensional certification.','meshes':{}}
 deps=bpy.context.evaluated_depsgraph_get();groups={};source_counts={}
 for ob in sorted(COL.objects,key=lambda o:o.name):
  if ob.type!='MESH' or not ob.get('cabin_completion'):continue
  key='Cabin_'+ob['runtime_parent']+'_'+ob['runtime_material'];parent=ob['runtime_parent'];mat=ob['runtime_material']
  if key not in groups:groups[key]={'material':mat,'parent':parent,'position':[],'normal':[],'uv':[],'index':[],'sourceNames':[]}
  part=groups[key];part['sourceNames'].append(ob.name);look={}
  ev=ob.evaluated_get(deps);data=ev.to_mesh();data.calc_loop_triangles()
  for tri in data.loop_triangles:
   for li,vi in zip(tri.loops,tri.vertices):
    p=data.vertices[vi].co;n=data.corner_normals[li].vector;p=(p.x,p.z,-p.y);n=(n.x,n.z,-n.y)
    axis=max(range(3),key=lambda i:abs(n[i]));uv=(p[2] if axis==0 else p[0],p[2] if axis==1 else p[1]);hashkey=tuple(round(x,6) for x in p+n+uv)
    if hashkey not in look:
     idx=len(part['position'])//3;look[hashkey]=idx;part['position'].extend(round(x,6) for x in p);part['normal'].extend(round(x,6) for x in n);part['uv'].extend(round(x,6) for x in uv)
    part['index'].append(look[hashkey])
  ev.to_mesh_clear()
 export['meshes']=groups
 p=os.path.join(ROOT,'src','z31','authored','cabinGeometry.json');open(p,'w',encoding='utf8').write(json.dumps(export,separators=(',',':')))
 stats={'parts':sum(len(v['sourceNames']) for v in groups.values()),'batchedMeshes':len(groups),'triangles':sum(len(v['index'])//3 for v in groups.values()),'jsonBytes':os.path.getsize(p),'parents':sorted(set(v['parent'] for v in groups.values()))}
 print('Export:',json.dumps(stats));return stats
# Match the inherited quilt panels to black Anniversary leather in the native scene.
m=bpy.data.materials.get('quiltMat')
if m:
 m.use_nodes=True;p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(.025,.028,.031,1);p.inputs['Roughness'].default_value=.46
stat=export_cabin()
