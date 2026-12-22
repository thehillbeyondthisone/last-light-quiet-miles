"""Centre console, shifter, knob box, switch panel, armrest and parking brake for authoring/Z31-300ZX-master.blend.

Run in the live Blender through Blender MCP after z31_master_tools.py and author_z31_dash.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Measured from rm-es19-11 by projecting pixel picks through SOLVED_cam_rm11_cabin onto known heights (good to about a
centimetre): shift plate outline at Z 0.475, knob box top at Z 0.452, switch panel, armrest lid front edge at Z 0.545,
driver-side console edge, shifter handle at Z 0.59, parking brake along X 0.10. Solved in three photos
(z31_interior_hardpoints.json): the two knobs, the two toggles, the lid's front-left corner.
Estimated: everything below the top surfaces, the passenger side, the front run under the dash, the rear end.
"""
import bpy, bmesh, json, math, os
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
HP = json.load(open(os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json'), encoding='utf8'))
P = {k: Vector(v) for k, v in HP['points'].items()}
COL = '14_CONSOLE'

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


def mat(name, color, rough=.5, metal=0.0, emit=0.0, coat=0.0, grain=None, leather=False, bump=.35):
    """Reuse a material the dash already made; otherwise build it."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Emission Color'].default_value = (*color, 1)
    p.inputs['Emission Strength'].default_value = emit
    p.inputs['Coat Weight'].default_value = coat
    if grain:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        tex = nt.nodes.new('ShaderNodeTexVoronoi' if leather else 'ShaderNodeTexNoise')
        b = nt.nodes.new('ShaderNodeBump')
        tex.inputs['Scale'].default_value = grain
        if leather:
            tex.feature = 'DISTANCE_TO_EDGE'
        else:
            tex.inputs['Detail'].default_value = 4
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = .0003
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Distance' if leather else 'Fac'], b.inputs['Height'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    m.diffuse_color = (*color, 1)
    return m


M = {
    'plastic': mat('Z31 dash moulded plastic', (.020, .020, .021), .58, grain=2600),
    'black': mat('Z31 dash recess black', (.004, .004, .004), .7),
    'gloss': mat('Z31 switch face gloss black', (.006, .006, .007), .2, coat=.6),
    'key': mat('Z31 heater key', (.42, .43, .40), .4),
    'keydark': mat('Z31 radio key', (.09, .09, .09), .4),
    'chrome': mat('Z31 chrome', (.75, .75, .74), .08, metal=1.0),
    'wood': mat('Z31 stack trim dark burl', (.035, .018, .010), .25, coat=.8, grain=40),
    'tick': mat('Z31 gauge marking', (.7, .78, .72), .5, emit=.5),
    'leather': mat('Z31 console leather', (.014, .014, .015), .42, grain=220, leather=True, bump=.6),
    'brushed': mat('Z31 console brushed plate', (.33, .33, .34), .38, metal=1.0, grain=900),
    'knurl': mat('Z31 console knurled knob', (.80, .80, .78), .22, metal=1.0, grain=1500, bump=.8),
    'strip': mat('Z31 shift indicator strip', (.07, .075, .07), .35),
    'red': mat('Z31 shift indicator red', (.9, .06, .04), .4, emit=1.2),
    'label': mat('Z31 console legend', (.75, .76, .72), .5),
}


def mesh(name, verts, faces, m, parent=None, bevel=0.0, seg=3, smooth=True, subsurf=0, note=''):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = parent or z.frame()
    me.materials.append(M[m])
    o.color = M[m].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = s.render_levels = subsurf
    o['note'] = note
    return o


BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box(name, lo, hi, m, inset=0.0, **kw):
    """Box; `inset` pulls the top face in on all four sides (draft angle)."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    i = inset
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0 + i, y0 + i, z1), (x1 - i, y0 + i, z1), (x1 - i, y1 - i, z1), (x0 + i, y1 - i, z1)]
    return mesh(name, v, BOXF, m, **kw)


def lathe(name, profile, m, seg=40, **kw):
    v, f = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        v += [(r * math.cos(a), r * math.sin(a), zz) for r, zz in profile]
    for i in range(seg):
        j = (i + 1) % seg
        f += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    return mesh(name, v, f, m, **kw)


def along(o, a, b):
    """Stand a lathe (built up local z) on point a, pointing at b."""
    a, b = Vector(a), Vector(b)
    o.matrix_local = Matrix.Translation(a) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    return (b - a).length


def text(name, body, loc, size, m='label'):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    o = bpy.data.objects.new(name, cu)
    col.objects.link(o); o.parent = z.frame(); o.location = loc
    cu.materials.append(M[m])
    return o


# ---------------------------------------------------------------- console body (loft along the car)
FLOOR = .21
ST = [  # y, left edge x, right edge x, top z
    (-0.905, -.055, .235, .470), (-0.950, -.057, .200, .462), (-1.020, -.062, .095, .440), (-1.225, -.064, .095, .437),
    (-1.300, -.070, .135, .437), (-1.400, -.085, .140, .445), (-1.445, -.090, .140, .470), (-1.760, -.090, .140, .470)]
bv = []
for y, xl, xr, zt in ST:
    bv += [(xl - .030, y, FLOOR), (xl - .005, y, zt - .060), (xl, y, zt), (xr, y, zt), (xr + .005, y, zt - .060), (xr + .030, y, FLOOR)]
bf = [(s * 6 + i, s * 6 + (i + 1) % 6, (s + 1) * 6 + (i + 1) % 6, (s + 1) * 6 + i) for s in range(len(ST) - 1) for i in range(6)]
bf += [tuple(range(6)), tuple(range((len(ST) - 1) * 6, len(ST) * 6))]
mesh('CONSOLE_body', bv, bf, 'plastic', bevel=.008, seg=4,
     note='Driver-side top edge measured (Z 0.44 to 0.49, X -0.06 to -0.09). Passenger side, front run under the dash, rear end and everything below the top are estimates.')

# ---------------------------------------------------------------- shifter module
PX0, PX1, PY0, PY1, PZ = -.025, .057, -1.212, -1.035, .475                 # wood plate, measured
box('CONSOLE_shift_module', (PX0 - .017, PY0 - .016, .430), (PX1 + .018, PY1 + .015, PZ - .004), 'plastic', inset=.008, bevel=.006, seg=4, note='Plate outline measured; wall draft estimated')
box('CONSOLE_shift_plate', (PX0, PY0, PZ - .005), (PX1, PY1, PZ), 'wood', bevel=.0015, note='Measured: 82 x 177 mm at Z 0.475')
SX, SY = .026, -1.070                                                      # where the shaft meets the plate (same photo ray as the solved shaft point, taken at plate height)
box('CONSOLE_shift_gate', (SX - .007, PY0 + .022, PZ - .004), (SX + .007, SY + .012, PZ + .0006), 'black')
for i in range(8):
    y = SY - .012 - i * .0125
    box('CONSOLE_shift_gate_tooth_%d' % i, (SX + .009, y - .004, PZ - .001), (SX + .019, y + .004, PZ + .0012), 'keydark', bevel=.0006)
IX0, IX1 = PX0 + .007, SX - .012
box('CONSOLE_shift_indicator', (IX0, PY0 + .020, PZ - .001), (IX1, SY - .010, PZ + .0010), 'strip', bevel=.0006, note='Indicator strip on the driver side of the gate')
for i, s in enumerate('PRND21'):
    y = SY - .020 - i * .0165
    text('CONSOLE_shift_letter_' + s, s, ((IX0 + IX1) / 2 + .003, y, PZ + .0013), .0085)
box('CONSOLE_shift_position_lamp', (IX0 + .001, SY - .026, PZ + .0010), (IX0 + .006, SY - .014, PZ + .0014), 'red')
for i in range(2):
    x = PX0 + .008 + i * .014
    box('CONSOLE_shift_rocker_%d' % i, (x, PY1 - .026, PZ - .002), (x + .012, PY1 - .006, PZ + .003), 'gloss', inset=.0015, bevel=.001, note='Two small rockers at the front left of the plate')

# shifter: chrome shaft, tapered neck, T-handle lying across the car
HZ = .590                                                                  # handle centre height, measured
s = lathe('CONSOLE_shifter_shaft', [(.0, 0), (.0062, 0), (.0062, .050), (.0078, .052), (.0078, .058), (0, .058)], 'chrome', seg=24, bevel=.0006)
s.location = (SX, SY, PZ - .004)
n = lathe('CONSOLE_shifter_neck', [(0, 0), (.0095, 0), (.0105, .006), (.0125, .030), (.0165, .052), (0, .052)], 'leather', seg=28, bevel=.002)
n.location = (SX, SY, PZ + .050)
HL = .048
hv = [(sx * (HL - (.006 if sz > 0 else .012)), sy * (.019 if sz > 0 else .014), HZ + sz * .018) for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
h = mesh('CONSOLE_shifter_handle', [(SX + .004 + x, SY + y, zz) for x, y, zz in hv], BOXF, 'leather', bevel=.009, seg=5, note='T-handle across the car, about 96 mm long; height and length measured, section estimated')
b = lathe('CONSOLE_shifter_button', [(0, 0), (.007, 0), (.007, .005), (.0055, .0065), (0, .0065)], 'gloss', seg=20)
along(b, (SX + .004 - HL + .010, SY, HZ + .002), (SX + .004 - HL - .010, SY, HZ + .002))

# ---------------------------------------------------------------- knob box
KX0, KX1, KY0, KY1, KZ = -.015, .073, -1.303, -1.226, .452                 # top face, measured
box('CONSOLE_knob_box', (KX0 - .008, KY0 - .008, .425), (KX1 + .008, KY1 + .008, KZ), 'plastic', inset=.006, bevel=.005, seg=4, note='Top outline measured')
box('CONSOLE_knob_plate', (KX0 + .004, KY0 + .004, KZ - .001), (KX1 - .004, KY1 - .004, KZ + .0008), 'brushed', bevel=.0005)
for nm in ('knob_A', 'knob_B'):
    k = lathe('CONSOLE_' + nm, [(0, 0), (.0150, 0), (.0150, .002), (.0128, .003), (.0128, .016), (.0118, .0175), (0, .0175)], 'knurl', seg=40, bevel=.0005, note='Solved position')
    k.location = (P[nm].x, P[nm].y, KZ + .0008)
    r = lathe('CONSOLE_%s_ring' % nm, [(.0165, 0), (.0195, 0), (.0195, .0006), (.0165, .0006)], 'label', seg=40)
    r.location = (P[nm].x, P[nm].y, KZ + .0008)

# ---------------------------------------------------------------- switch panel: two toggles and three rockers
WX0, WX1, WY0, WY1, WZ = -.030, .085, -1.395, -1.315, .455                 # measured, corners rough
box('CONSOLE_switch_plinth', (WX0 - .006, WY0 - .006, .425), (WX1 + .006, WY1 + .006, WZ - .003), 'plastic', inset=.004, bevel=.004)
box('CONSOLE_switch_panel', (WX0, WY0, WZ - .004), (WX1, WY1, WZ), 'wood', bevel=.0012)
t1, t2 = P['window_toggle_1'], P['window_toggle_2']
tx0, tx1 = min(t1.x, t2.x) - .020, max(t1.x, t2.x) + .020
ty0, ty1 = min(t1.y, t2.y) - .015, max(t1.y, t2.y) + .022
for nm, lo, hi in (('f', (tx0, ty1 - .001), (tx1, ty1)), ('r', (tx0, ty0), (tx1, ty0 + .001)), ('l', (tx0, ty0), (tx0 + .001, ty1)), ('rt', (tx1 - .001, ty0), (tx1, ty1))):
    box('CONSOLE_toggle_outline_' + nm, (lo[0], lo[1], WZ), (hi[0], hi[1], WZ + .0004), 'label')
for i, t in enumerate((t1, t2)):
    box('CONSOLE_toggle_%d_well' % i, (t.x - .009, t.y - .013, WZ - .003), (t.x + .009, t.y + .013, WZ + .0008), 'black')
    box('CONSOLE_toggle_%d' % i, (t.x - .0065, t.y - .008, WZ - .002), (t.x + .0065, t.y + .004, t.z + .004), 'chrome', inset=.0015, bevel=.0015, note='Solved position')
    box('CONSOLE_toggle_%d_cap' % i, (t.x - .0055, t.y - .0065, t.z + .001), (t.x + .0055, t.y + .003, t.z + .0055), 'gloss', bevel=.001)
for i, x in enumerate((.067, .038, .009)):                                 # measured: a row across the car at the rear of the panel
    y = -1.372
    box('CONSOLE_rocker_%d_bezel' % i, (x - .014, y - .011, WZ - .001), (x + .014, y + .011, WZ + .0012), 'keydark', bevel=.0008)
    box('CONSOLE_rocker_%d' % i, (x - .012, y - .009, WZ), (x + .012, y + .009, WZ + .0045), 'gloss', inset=.002, bevel=.001)
    box('CONSOLE_rocker_%d_mark' % i, (x - .007, y - .0015, WZ + .0045), (x + .007, y + .0015, WZ + .0049), ('label', 'red', 'label')[i])

# ---------------------------------------------------------------- armrest and lid (driver's half of the rear console)
af = P['armrest_lid_front_left']
LX0, LX1, LY1, LY0, LZ = af.x - .008, .018, af.y + .003, -1.745, af.z
box('CONSOLE_armrest_base', (LX0 + .006, LY0 + .004, .455), (LX1 - .004, LY1 - .006, LZ - .042), 'plastic', bevel=.004)
box('CONSOLE_armrest_lid', (LX0, LY0, LZ - .043), (LX1, LY1, LZ), 'leather', inset=.006, bevel=.012, seg=6, note='Front-left top corner solved; front edge measured; length estimated')
box('CONSOLE_armrest_latch', ((LX0 + LX1) / 2 - .018, LY1 - .002, LZ - .050), ((LX0 + LX1) / 2 + .018, LY1 + .005, LZ - .036), 'plastic', bevel=.002)

# ---------------------------------------------------------------- parking brake along the passenger side
BX = .105
tip, grip_end, pivot = Vector((BX, -1.153, .500)), Vector((BX, -1.262, .486)), Vector((BX, -1.345, .468))
g = lathe('CONSOLE_brake_grip', [(0, 0), (.0150, 0), (.0165, .006), (.0165, .100), (.0140, .108), (0, .108)], 'leather', seg=28, bevel=.002, note='Measured on the plane X 0.10: nearly level at Z 0.49')
along(g, grip_end, tip)
bt = lathe('CONSOLE_brake_button', [(0, 0), (.0075, 0), (.0075, .008), (.006, .010), (0, .010)], 'gloss', seg=20)
along(bt, tip - Vector((0, .002, 0)), tip + Vector((0, .1, .0128)))
st = lathe('CONSOLE_brake_stem', [(0, 0), (.0105, 0), (.0105, .086), (0, .086)], 'gloss', seg=20)
along(st, pivot, grip_end)
bo = [(BX - .030, -1.430, .468), (BX + .030, -1.430, .468), (BX + .030, -1.300, .468), (BX - .030, -1.300, .468),
      (BX - .013, -1.335, .493), (BX + .013, -1.335, .493), (BX + .013, -1.290, .490), (BX - .013, -1.290, .490)]
mesh('CONSOLE_brake_boot', bo, BOXF, 'leather', bevel=.006, seg=4, note='Boot shape estimated')

for n_ in ('BLK_console', 'BLK_armrest', 'BLK_console_rear', 'BLK_shifter', 'BLK_knob_A', 'BLK_knob_B'):
    o = bpy.data.objects.get(n_)
    if o:
        o.hide_viewport = o.hide_render = True
bpy.ops.wm.save_mainfile()
print('console objects:', len(col.objects))
