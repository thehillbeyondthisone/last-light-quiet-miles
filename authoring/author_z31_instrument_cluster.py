"""Instrument cluster for authoring/Z31-300ZX-master.blend (1984 digital dash, US Anniversary car).

Run in the live Blender through Blender MCP after z31_master_tools.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Built in cluster-local coordinates on the empty CLUSTER_pivot: x right, y up the display face, z out of the
face towards the driver, origin at the middle of the display lens. Layout is traced from
evidence/z31-reference/rm-sothebys-es19/rm-es19-13.webp (1920x1440, taken from the driver's seat): pixel
(u, v) maps to local ((u - 1020) * K, (675 - v) * K). K assumes the lens is 0.30 m wide, which is an estimate
from the gap between the two solved switch pods; it is not measured.

The lit display artwork here is a stand-in for Blender renders. In the game the display stays a canvas drawn
by src/z31/z31Instruments.js.
"""
import bpy, bmesh, json, math, os
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
HP = json.load(open(os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json'), encoding='utf8'))
WX = HP['steering_wheel']['centre'][0]
POD = [(a + b) / 2 for a, b in zip(HP['points']['pod_defog_icon'], HP['points']['pod_fog_icon'])]
COL = '12_INSTRUMENT_CLUSTER'
IC = HP.get('instrument_cluster')
if IC:                                                           # solved from rm-es19-11 and rm-es19-13 (size and depth weakly constrained)
    K, ORIGIN, TILT, YAW = IC['metres_per_rm13_pixel'], Vector(IC['lens_centre']), math.radians(IC['lean_deg']), math.radians(IC['yaw_deg'])
else:                                                            # first guess
    K, ORIGIN, TILT, YAW = 0.30 / 1660, Vector((WX, -0.90, 0.785)), math.radians(18), 0.0
SC = K / (0.30 / 1660)                                           # the cowl was first drawn for a 0.30 m lens

col = bpy.data.collections.get(COL)
if col:
    for o in list(col.objects):
        d = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if d is not None and d.users == 0:
            (bpy.data.meshes if isinstance(d, bpy.types.Mesh) else bpy.data.curves).remove(d)
else:
    col = bpy.data.collections.new(COL)
    bpy.context.scene.collection.children.link(col)


def L(u, v, zz=0.0):
    return ((u - 1020) * K, (675 - v) * K, zz)


def mat(name, color, rough=.5, metal=0.0, emit=0.0, trans=0.0, coat=0.0, grid=False, grain=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in [n for n in nt.nodes if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL')]:
        nt.nodes.remove(n)
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Emission Color'].default_value = (*color, 1)
    p.inputs['Emission Strength'].default_value = emit
    p.inputs['Transmission Weight'].default_value = trans
    p.inputs['Coat Weight'].default_value = coat
    if grid:                                                  # faint engraved grid of the display face
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        lines = []
        for ax in ('X', 'Y'):
            mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = 1 / (22 * K)
            fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'
            lt = nt.nodes.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = .07
            nt.links.new(sep.outputs[ax], mul.inputs[0]); nt.links.new(mul.outputs[0], fr.inputs[0]); nt.links.new(fr.outputs[0], lt.inputs[0])
            lines.append(lt)
        mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'
        nt.links.new(lines[0].outputs[0], mx.inputs[0]); nt.links.new(lines[1].outputs[0], mx.inputs[1])
        sc = nt.nodes.new('ShaderNodeMath'); sc.operation = 'MULTIPLY'; sc.inputs[1].default_value = .035
        nt.links.new(mx.outputs[0], sc.inputs[0])
        p.inputs['Emission Color'].default_value = (.6, .7, .7, 1)
        nt.links.new(sc.outputs[0], p.inputs['Emission Strength'])
    if grain:
        tc = nt.nodes.new('ShaderNodeTexCoord'); tex = nt.nodes.new('ShaderNodeTexNoise'); b = nt.nodes.new('ShaderNodeBump')
        tex.inputs['Scale'].default_value = grain; tex.inputs['Detail'].default_value = 4
        b.inputs['Strength'].default_value = .4; b.inputs['Distance'].default_value = .0002
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector']); nt.links.new(tex.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    m.diffuse_color = (*color, 1)
    return m


M = {
    'cowl': mat('Z31 cluster cowl', (.022, .022, .023), .58, grain=2400),
    'lens': mat('Z31 display face', (.004, .005, .005), .25, grid=True),
    'strip': mat('Z31 display lower strip', (.010, .010, .011), .45),
    'glass': mat('Z31 display cover', (1, 1, 1), .04, trans=1.0),
    'green': mat('Z31 display green', (.05, 1.0, .35), .5, emit=1.3),
    'dimgreen': mat('Z31 display green dim', (.03, .55, .22), .5, emit=.45),
    'white': mat('Z31 display white', (.85, .9, .88), .5, emit=.8),
    'grey': mat('Z31 display grey', (.35, .37, .36), .5, emit=.25),
    'red': mat('Z31 display red', (1.0, .12, .05), .5, emit=1.6),
    'orange': mat('Z31 display amber', (1.0, .45, .05), .5, emit=1.6),
    'ink': mat('Z31 display ink', (.01, .01, .01), .6),
    'pod': mat('Z31 switch pod', (.030, .030, .031), .5, grain=3000),
    'cap': mat('Z31 switch cap black', (.006, .006, .007), .22, coat=.5),
    'print': mat('Z31 legend print', (.72, .72, .70), .6),
    'screw': mat('Z31 screw', (.02, .02, .02), .35, metal=.8),
}

pivot = bpy.data.objects.get('CLUSTER_pivot')
if pivot:
    bpy.data.objects.remove(pivot, do_unlink=True)
pivot = bpy.data.objects.new('CLUSTER_pivot', None)
pivot.empty_display_size = .04
col.objects.link(pivot)
pivot.parent = z.frame()
RZ = Matrix.Rotation(YAW, 3, 'Z')
n = RZ @ Vector((0, -math.cos(TILT), math.sin(TILT)))
up = RZ @ Vector((0, math.sin(TILT), math.cos(TILT)))
ex = RZ @ Vector((1, 0, 0))
pivot.matrix_local = Matrix.Translation(ORIGIN) @ Matrix((ex, up, n)).transposed().to_4x4()
pivot['note'] = (IC['basis'] if IC else 'Lens centre and lean are first guesses.')


def mesh(name, verts, faces, m, bevel=0.0, seg=3, smooth=True, note=''):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    col.objects.link(o); o.parent = pivot
    me.materials.append(M[m]); o.color = M[m].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    o['note'] = note
    return o


def block(name, lo, hi, m, **kw):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    return mesh(name, v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, **kw)


# ---------------------------------------------------------------- display face, lower strip, cover
LENS = [L(190, 905), L(1850, 905), L(1795, 690), L(1545, 440), L(450, 440), L(212, 690)]
mesh('CLUSTER_display_face', LENS, [tuple(range(6))], 'lens', smooth=False, note='Outline traced from rm-es19-13')
mesh('CLUSTER_lower_strip', [L(150, 1040, -.002), L(1850, 1040, -.002), L(1855, 908, -.002), L(185, 908, -.002)], [(0, 1, 2, 3)], 'strip', smooth=False)
mesh('CLUSTER_cover', [(x * 1.01, y * 1.02 - .0125 * 0, .004) for x, y, _ in [L(150, 1040), L(1855, 1040), L(1795, 690), L(1545, 440), L(450, 440), L(212, 690)]], [tuple(range(6))], 'glass', smooth=False, note='Clear cover over the display')

# ---------------------------------------------------------------- cowl (deep hood round the display)
HEX = [(x * SC, y * SC) for x, y in [(-.158, -.070), (.158, -.070), (.150, -.003), (.100, .046), (-.100, .046), (-.150, -.003)]]      # lens plus strip, slightly opened
DEPTH = [.045, .045, .085, .110, .110, .085]                                                           # the hood overhangs most at the top
inner = [(x, y, 0.0) for x, y in HEX]
mouth = [(x * 1.16, y * 1.30 + (.012 if y > 0 else -.004), d) for (x, y), d in zip(HEX, DEPTH)]
lip = [(x * 1.25, y * 1.47 + (.016 if y > 0 else -.008), d) for (x, y), d in zip(HEX, DEPTH)]
back = [(x * 1.25, y * 1.47 + (.016 if y > 0 else -.008), -.03) for (x, y) in HEX]
V = inner + mouth + lip + back
F = []
for a in range(3):
    for i in range(6):
        j = (i + 1) % 6
        F.append((a * 6 + i, a * 6 + j, (a + 1) * 6 + j, (a + 1) * 6 + i))
mesh('CLUSTER_cowl', V, F, 'cowl', bevel=.004, seg=4, note='Hood depth and wall angles estimated from rm-es19-13 and wc-08')
for sx in (-1, 1):                                             # two screws in the hood roof
    block('CLUSTER_screw_%d' % sx, (sx * .075 * SC - .004, .066 * SC, .050), (sx * .075 * SC + .004, .066 * SC + .0015, .058), 'screw', bevel=.001)

# ---------------------------------------------------------------- display artwork (stand-in for renders)
quads = {}


def rect(u0, v0, u1, v1, m, zz=.0008):
    q = quads.setdefault(m, ([], []))
    b = len(q[0])
    q[0].extend([L(u0, v1, zz), L(u1, v1, zz), L(u1, v0, zz), L(u0, v0, zz)])
    q[1].append((b, b + 1, b + 2, b + 3))


def poly(pts, m, zz=.0008):
    q = quads.setdefault(m, ([], []))
    b = len(q[0])
    q[0].extend([L(u, v, zz) for u, v in pts])
    q[1].append(tuple(range(b, b + len(pts))))


def frame(u0, v0, u1, v1, m, t=2.5):
    rect(u0, v0, u1, v0 + t, m); rect(u0, v1 - t, u1, v1, m); rect(u0, v0, u0 + t, v1, m); rect(u1 - t, v0, u1, v1, m)


def text(s, u, v, h, m, align='CENTER', shear=0.0, bold=1.0, zz=.0009):
    cu = bpy.data.curves.new('CLUSTER_t', 'FONT')
    cu.body = s; cu.size = h * K * 1.35; cu.align_x = align; cu.shear = shear; cu.extrude = 0; cu.offset = .00003 * bold
    o = bpy.data.objects.new('CLUSTER_text_' + ''.join(c if c.isalnum() else '_' for c in s)[:20], cu)
    col.objects.link(o); o.parent = pivot
    x, y, _ = L(u, v)
    o.location = (x, y - h * K * .45, zz)
    cu.materials.append(M[m]); o.color = M[m].diffuse_color
    return o


# warning lamps
for u0, u1, m, s in ((668, 738, 'red', 'SENSOR'), (755, 823, 'red', 'BRAKE'), (842, 902, 'red', ''), (1080, 1140, 'orange', ''), (1158, 1220, 'orange', 'HEAD'), (1238, 1298, 'orange', 'REAR')):
    rect(u0, 418, u1, 451, m)
    if s:
        text(s, (u0 + u1) / 2, 435, 13, 'ink', zz=.0012)
# speed
frame(670, 498, 1052, 603, 'white')
rect(665, 603, 1265, 606, 'white')
text('0', 895, 537, 66, 'green', shear=.22, bold=6)
text('km/h', 980, 538, 22, 'green', bold=3)
text('SPEED', 598, 592, 24, 'grey', bold=3)
for cx, s in ((560, -1), (1418, 1)):                           # turn arrows
    poly([(cx - 34 * s, 522 - 9), (cx + 4 * s, 522 - 9), (cx + 4 * s, 522 - 20), (cx + 34 * s, 522), (cx + 4 * s, 522 + 20), (cx + 4 * s, 522 + 9), (cx - 34 * s, 522 + 9)][::s], 'grey')
text('CRUISE CONT.', 1178, 573, 13, 'white', bold=2)
frame(1250, 559, 1278, 587, 'white', 2)
# fuel
text('FUEL', 370, 621, 17, 'grey', bold=2)
rect(290, 644, 495, 647, 'white')
frame(380, 668, 487, 818, 'green')
for i in range(12):
    rect(396, 682 + i * 11, 440, 689 + i * 11, 'green')
for s, v in (('F', 682), ('1/2', 744), ('E', 806)):
    text(s, 466, v, 17, 'green', bold=2)
rect(255, 851, 468, 853, 'white')
text('GAL.', 290, 862, 16, 'grey', bold=2)
text('UNLEADED FUEL ONLY', 350, 879, 12, 'grey', bold=1)
# tachometer
rect(662, 652, 770, 708, 'ink')
text('0', 745, 680, 38, 'green', shear=.22, bold=4)
text('x100r/min', 830, 704, 17, 'white', bold=2)
text('TACH', 578, 835, 30, 'white', bold=4)


def curve(u):                                                  # red limit curve read off the photo
    t = (u - 652) / (1272 - 652)
    return 778 - 126 * math.sin(min(t / .80, 1) * math.pi / 2) ** 1.5 + (24 * ((t - .80) / .20) ** 2 if t > .80 else 0)


us = list(range(652, 1273, 10))
for a, b in zip(us, us[1:]):
    poly([(a, curve(a) - 2), (b, curve(b) - 2), (b, curve(b) + 2), (a, curve(a) + 2)][::-1], 'red')
for u in range(672, 1264, 12):
    rect(u, curve(u + 3) + 16, u + 6, 822, 'dimgreen')
rect(646, 780, 649, 852, 'white'); rect(646, 849, 1287, 852, 'white'); rect(1284, 676, 1287, 852, 'white')
for s, u, m in (('0.5', 657, 'white'), ('1', 742, 'white'), ('2', 908, 'white'), ('3', 1071, 'white'), ('4', 1139, 'white'), ('5', 1201, 'white'), ('6', 1238, 'red'), ('7', 1273, 'red')):
    text(s, u, 873, 26, m, bold=3)
text('x1000r/min', 1345, 873, 20, 'white', bold=2)
# temperature, oil pressure, volts
rect(1397, 649, 1680, 652, 'white')
for u0, u1, labels in ((1410, 1508, (('270', 682), ('120', 806))), (1512, 1605, (('90', 682), ('45', 744), ('0', 806))), (1600, 1697, (('16', 694), ('10', 768)))):
    frame(u0, 672, u1, 818, 'green', 2)
    for i in range(12):
        rect(u0 + 10, 682 + i * 11, u0 + 38, 689 + i * 11, 'dimgreen' if i < 10 else 'green')
    for s, v in labels:
        text(s, u1 - 24, v, 16, 'green', bold=2)
rect(1420, 854, 1725, 856, 'white')
for s, u in (('F', 1495), ('lb/in2', 1602), ('V', 1702)):
    text(s, u, 872, 17, 'white', bold=2)
# lower strip: odometer and trip computer
frame(247, 952, 494, 988, 'grey', 2)
text('0 2 3 2 3 9', 325, 969, 20, 'grey', bold=2, zz=-.0012)
text('MILE', 446, 971, 13, 'grey', bold=1, zz=-.0012)
for s, u, v, h, m in (('A', 1467, 947, 13, 'green'), ('0.1', 1552, 947, 22, 'green'), ('B', 1608, 947, 13, 'green'), ('0', 1703, 947, 22, 'green'), ('MPH', 1553, 996, 14, 'green'),
                      ('300', 1637, 992, 24, 'green'), ('MILE', 1695, 996, 14, 'green'), ('AVE. SPEED', 1525, 1030, 12, 'white'), ('DIST. TO EMPTY', 1685, 1030, 12, 'white')):
    text(s, u, v, h, m, shear=.2 if h > 20 else 0, bold=2, zz=-.0012)
rect(1430, 969, 1790, 971, 'green', zz=-.0012)
for m, (v, f) in quads.items():
    mesh('CLUSTER_art_' + m, v, f, m, smooth=False, note='Display artwork stand-in for renders')

# ---------------------------------------------------------------- switch pods either side of the cowl
PZ = (Vector(POD) - ORIGIN).dot(n)                                # pod face height above the lens plane, from the solved icons
PY = (Vector(POD) - ORIGIN).dot(up)
PXR = (Vector(POD) - ORIGIN).dot(ex)                              # right pod from its solved icons
PXL = (Vector((2 * WX - POD[0], POD[1], POD[2])) - ORIGIN).dot(ex) # left pod mirrored about the wheel axis
PX = PXR
for s, nm, rows in ((1, 'right', 3), (-1, 'left', 3)):
    cx = (PXR if s > 0 else PXL) + s * .022                       # the icons sit near the pod's inboard edge
    block('CLUSTER_pod_%s' % nm, (cx - .040, PY - .062, PZ - .075), (cx + .040, PY + .052, PZ), 'pod', bevel=.004, seg=3,
          note='Face position solved from two icons (right pod); left pod mirrored about the wheel axis; box size estimated')
    for r in range(rows):
        cy = PY + .030 - r * .036
        block('CLUSTER_pod_%s_bay_%d' % (nm, r), (cx - .034, cy - .015, PZ - .002), (cx + .034, cy + .015, PZ + .0006), 'ink', bevel=.0006, seg=2)
        bx = cx + s * (-.010)                                      # push button towards the wheel side, icon plate outboard
        block('CLUSTER_pod_%s_cap_%d' % (nm, r), (bx - .020, cy - .012, PZ - .002), (bx + .014, cy + .012, PZ + .006), 'cap', bevel=.0015, seg=3)
        block('CLUSTER_pod_%s_icon_%d' % (nm, r), (cx + s * .019, cy - .009, PZ), (cx + s * .031, cy + .009, PZ + .0012), 'print', bevel=.0004, seg=2,
              note='Plain plate where the printed icon goes; icon artwork not drawn')
bpy.ops.wm.save_mainfile()
print('cluster objects:', len(col.objects), '| pod face offsets', round(PZ, 3), round(PY, 3), round(PX, 3))
