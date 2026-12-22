"""Cabin shell and small parts for authoring/Z31-300ZX-master.blend: floor, mats, pedals, column stalks, pillars,
header, T-top bar and glass, mirror, visors, sills, kick panels, rear bulkhead and cargo deck.

Run in the live Blender through Blender MCP after z31_master_tools.py and the dash, seat and door scripts (materials):
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Measured from rm-es19-11 (single photo, depth assumed, so 2 to 3 cm at best):
  brake pedal centre about (-0.41, -0.64, 0.35), 0.09 m wide; accelerator about (-0.29, -0.64), Z 0.29 to 0.36
  left column stalk tip about (-0.54, -1.07, 0.755)
From the shell hard points (HP_* in 10_INTERIOR, themselves estimates tied to the exterior solve): windscreen base and
top corners, T-top rear corner, beltline, floor pan height, headliner height.
Everything else here is an estimate with no photo behind it: tunnel, toe board, right stalk (mirrored), mirror, visors,
the whole rear cargo area. No photo in the pack shows the roof from inside or the cargo area.
"""
import bpy, bmesh, math
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
COL = '17_CABIN_SHELL'

col = bpy.data.collections.get(COL)
if col:
    for o in list(col.objects):
        d = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if d is not None and d.users == 0 and isinstance(d, bpy.types.Mesh):
            bpy.data.meshes.remove(d)
else:
    col = bpy.data.collections.new(COL)
    bpy.context.scene.collection.children.link(col)


def mat(name, color, rough=.5, metal=0.0, grain=None, bump=.4, dist=.0004, glass=False):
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
    if glass:
        p.inputs['Transmission Weight'].default_value = 1.0
        p.inputs['IOR'].default_value = 1.5
    if grain:
        tc = nt.nodes.new('ShaderNodeTexCoord'); tex = nt.nodes.new('ShaderNodeTexNoise'); b = nt.nodes.new('ShaderNodeBump')
        tex.inputs['Scale'].default_value = grain; tex.inputs['Detail'].default_value = 6
        b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = dist
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector']); nt.links.new(tex.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    m.diffuse_color = (*color, .35 if glass else 1)
    return m


M = {
    'carpet': mat('Z31 door carpet', (.008, .008, .009), .95, grain=4500, bump=1.0, dist=.0012),
    'plastic': mat('Z31 dash moulded plastic', (.020, .020, .021), .58),
    'vinyl': mat('Z31 dash padded vinyl', (.018, .018, .019), .52),
    'gloss': mat('Z31 switch face gloss black', (.006, .006, .007), .2),
    'chrome': mat('Z31 chrome', (.75, .75, .74), .08, 1.0),
    'gold': mat('Z31 seat emblem gold thread', (.62, .44, .14), .55),
    'label': mat('Z31 console legend', (.75, .76, .72), .5),
    'rubber': mat('Z31 pedal rubber', (.012, .012, .012), .75, grain=1200, bump=.3),
    'headliner': mat('Z31 headliner cloth', (.030, .030, .032), .92, grain=3500, bump=.6),
    'glass': mat('Z31 cabin glass', (.82, .88, .86), .0, glass=True),
    'mirror': mat('Z31 mirror glass', (.9, .9, .9), .02, 1.0),
}
BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
HPT = {o.name: z.frame().matrix_world.inverted() @ o.matrix_world.translation for o in bpy.data.objects if o.name.startswith('HP_')}
WB, WT, TR = HPT['HP_windshield_base_near_corner'], HPT['HP_windshield_top_near_corner'], HPT['HP_ttop_rear_near_corner']
BF, BR = HPT['HP_beltline_door_front'], HPT['HP_beltline_door_rear']
FLOOR = HPT['HP_floor_pan_top'].z


def mesh(name, verts, faces, m, bevel=0.0, seg=3, note='', parent=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = parent or z.frame()
    me.materials.append(M[m])
    o.color = M[m].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    o['note'] = note
    return o


def box(name, lo, hi, m, **kw):
    x0, y0, z0 = (min(p, q) for p, q in zip(lo, hi))
    x1, y1, z1 = (max(p, q) for p, q in zip(lo, hi))
    return mesh(name, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], BOXF, m, **kw)


def beam(name, a, b, w, h, m, up=(0, 0, 1), **kw):
    """Rectangular bar from a to b: w across, h along `up`."""
    a, b = Vector(a), Vector(b)
    t = (b - a).normalized()
    s = t.cross(Vector(up)).normalized()
    u = s.cross(t)
    v = [p + s * sx * w / 2 + u * su * h / 2 for p in (a, b) for sx, su in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return mesh(name, v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], m, **kw)


def rod(name, a, b, profile, m, seg=20, **kw):
    """Lathe (radius, fraction along a->b) placed between two points."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    v, f = [], []
    n = len(profile)
    for i in range(seg):
        ang = 2 * math.pi * i / seg
        v += [(r * math.cos(ang), r * math.sin(ang), t * L) for r, t in profile]
    for i in range(seg):
        j = (i + 1) % seg
        f += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    o = mesh(name, v, f, m, **kw)
    o.matrix_local = Matrix.Translation(a) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    return o


# ---------------------------------------------------------------- floor: pan, tunnel, toe board (one carpeted surface)
xs = [-.74 + i * .04 for i in range(38)]
ys = [-.50 - j * .05 for j in range(33)]
fv = []
for y in ys:
    for x in xs:
        h = FLOOR + .13 * math.exp(-(x / .105) ** 4)                         # transmission tunnel under the console
        h += max(0.0, y + .78) * 1.15                                        # toe board rising to the bulkhead
        h += .045 * max(0.0, (abs(x) - .66) / .08)                           # floor turns up to the sills
        fv.append((x, y, h))
nu = len(xs)
mesh('SHELL_floor_carpet', fv, [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(len(ys) - 1) for i in range(nu - 1)], 'carpet',
     note='Floor height from HP_floor_pan_top; tunnel, toe board and sill turn-up estimated')
for tag, s in (('driver', -1), ('passenger', 1)):
    box('SHELL_mat_' + tag, (s * .155, -1.225, FLOOR + .002), (s * .625, -.70, FLOOR + .012), 'carpet', bevel=.004, note='Mat outline estimated')
    box('SHELL_mat_%s_binding' % tag, (s * .150, -1.230, FLOOR + .001), (s * .630, -.695, FLOOR + .008), 'vinyl', bevel=.003)
    V, F = [], []
    for r0, r1 in ((.030, .036), (.018, .021)):
        n = 32
        i0 = len(V)
        V += [(s * .406 + r * math.cos(2 * math.pi * k / n), -.904 + r * math.sin(2 * math.pi * k / n), FLOOR + .0125) for k in range(n) for r in (r0, r1)]
        F += [(i0 + 2 * k, i0 + 2 * k + 1, i0 + (2 * k + 3) % (2 * n), i0 + (2 * k + 2) % (2 * n)) for k in range(n)]
    mesh('SHELL_mat_%s_emblem' % tag, V, F, 'gold', note='Stand-in for the embroidered mat emblem; driver-side position measured, passenger side mirrored')
    box('SHELL_sill_' + tag, (s * .700, -1.86, FLOOR + .03), (s * .745, -.87, FLOOR + .095), 'plastic', bevel=.006, note='Sill scuff plate; estimated')
    box('SHELL_kick_panel_' + tag, (s * .715, -.87, FLOOR), (s * .745, -.50, .84), 'plastic', bevel=.004, note='Estimated')
box('SHELL_bulkhead_front', (-.745, -.50, FLOOR), (.745, -.47, .86), 'carpet', note='Estimated')

# ---------------------------------------------------------------- pedals (driver)
TILT = math.radians(-52)                                                   # pad tops lean forward, faces look up and back
pedal_frame = lambda c: Matrix.Translation(c) @ Matrix.Rotation(TILT, 4, 'X')
for name, c, w, hgt in (('brake', (-.410, -.640, .350), .095, .055), ('accelerator', (-.290, -.640, .325), .045, .105)):
    e = bpy.data.objects.new('SHELL_pedal_%s_pivot' % name, None)
    e.empty_display_size = .03
    col.objects.link(e); e.parent = z.frame(); e.matrix_local = pedal_frame(c)
    e['note'] = 'Pad centre measured in one photo with the depth (y -0.64) assumed'
    box('SHELL_pedal_%s_pad' % name, (-w / 2, -.004, -hgt / 2), (w / 2, .006, hgt / 2), 'rubber', bevel=.003, parent=e)
    nr = 5 if name == 'brake' else 8
    for i in range(nr):
        if name == 'brake':
            x0 = -w / 2 + .008 + i * (w - .016) / nr
            box('SHELL_pedal_%s_rib_%d' % (name, i), (x0, -.0065, -hgt / 2 + .006), (x0 + .006, -.004, hgt / 2 - .006), 'rubber', parent=e)
        else:
            z0 = -hgt / 2 + .008 + i * (hgt - .016) / nr
            box('SHELL_pedal_%s_rib_%d' % (name, i), (-w / 2 + .005, -.0065, z0), (w / 2 - .005, -.004, z0 + .005), 'rubber', parent=e)
    box('SHELL_pedal_%s_arm' % name, (-.008, .006, -.01), (.008, .016, .34), 'gloss', bevel=.002, parent=e, note='Arm length and pivot estimated')

# ---------------------------------------------------------------- column stalks
CX = -.371                                                                 # steering axis
for tag, s in (('turn', -1), ('wiper', 1)):
    root, tip = (CX + s * .050, -1.095, .742), (CX + s * .169, -1.070, .755)
    rod('SHELL_stalk_' + tag, root, tip, [(0, 0), (.0075, 0), (.0085, .45), (.0115, .52), (.0125, .86), (.0105, 1.0), (0, 1.0)], 'gloss', bevel=.001,
        note='Left tip measured; right stalk mirrored about the column' if s < 0 else 'Mirrored from the left stalk; not measured')
    rod('SHELL_stalk_%s_ring' % tag, Vector(root).lerp(Vector(tip), .66), Vector(root).lerp(Vector(tip), .69), [(.0128, 0), (.0128, 1)], 'label')

# ---------------------------------------------------------------- pillars, header, T-top bar, rear hoop
for tag, s in (('left', -1), ('right', 1)):
    m_ = lambda p: (s * p[0], p[1], p[2])
    beam('SHELL_a_pillar_' + tag, m_((WB.x - .01, WB.y, WB.z - .03)), m_((WT.x + .02, WT.y, WT.z)), .055, .060, 'vinyl', bevel=.012, note='Between the windscreen corner hard points')
    beam('SHELL_b_pillar_' + tag, m_((BR.x - .075, BR.y - .06, BR.z - .02)), m_((TR.x + .03, TR.y, TR.z)), .10, .050, 'vinyl', up=(1, 0, 0), bevel=.012, note='Estimated')
    mesh('SHELL_ttop_glass_' + tag, [m_((.065, WT.y - .03, WT.z + .012)), m_((WT.x + .07, WT.y - .03, WT.z - .005)), m_((TR.x + .07, TR.y + .03, TR.z - .005)), m_((.065, TR.y + .03, TR.z + .012))],
         [(0, 1, 2, 3)], 'glass', note='T-top panel between header, centre bar and rear hoop; estimated')
    box('SHELL_visor_' + tag, m_((.10, WT.y + .135, WT.z - .050)), m_((.50, WT.y + .005, WT.z - .034)), 'headliner', bevel=.006, note='Estimated')
    box('SHELL_quarter_trim_' + tag, m_((.700, -2.95, .52)), m_((.745, -1.86, BR.z)), 'plastic', bevel=.006, note='Rear quarter trim; estimated')
beam('SHELL_header', (-WT.x - .03, WT.y, WT.z + .003), (WT.x + .03, WT.y, WT.z + .003), .090, .040, 'headliner', bevel=.012, note='Windscreen header between the top corner hard points')
beam('SHELL_ttop_centre_bar', (0, WT.y, WT.z + .012), (0, TR.y, TR.z + .012), .130, .034, 'headliner', bevel=.010, note='Width estimated')
beam('SHELL_rear_hoop', (-TR.x - .03, TR.y, TR.z + .003), (TR.x + .03, TR.y, TR.z + .003), .110, .040, 'headliner', bevel=.012, note='Estimated')
mesh('SHELL_windscreen', [(-WB.x, WB.y, WB.z), (WB.x, WB.y, WB.z), (WT.x, WT.y + .02, WT.z), (-WT.x, WT.y + .02, WT.z)], [(0, 1, 2, 3)], 'glass', note='Flat stand-in between the four corner hard points')
# mirror on the header
box('SHELL_mirror_housing', (-.115, WT.y + .060, WT.z - .100), (.115, WT.y + .085, WT.z - .040), 'plastic', bevel=.010, note='Estimated')
box('SHELL_mirror_glass', (-.105, WT.y + .058, WT.z - .094), (.105, WT.y + .061, WT.z - .046), 'mirror')
rod('SHELL_mirror_stalk', (0, WT.y + .085, WT.z - .065), (0, WT.y + .13, WT.z - .02), [(0, 0), (.008, 0), (.008, 1), (0, 1)], 'plastic')

# ---------------------------------------------------------------- behind the seats
box('SHELL_rear_bulkhead', (-.70, -2.06, FLOOR), (.70, -2.02, .56), 'carpet', note='Estimated')
box('SHELL_cargo_deck', (-.70, -2.95, .52), (.70, -2.04, .56), 'carpet', bevel=.006, note='Height and length estimated; no photo')
for tag, s in (('left', -1), ('right', 1)):
    box('SHELL_strut_tower_' + tag, (s * .47, -2.50, .55), (s * .70, -2.18, .72), 'carpet', bevel=.03, seg=5, note='Estimated')
beam('SHELL_luggage_bar', (-.47, -2.34, .70), (.47, -2.34, .70), .030, .030, 'gloss', bevel=.008, note='Estimated')

bpy.ops.wm.save_mainfile()
print('shell objects:', len(col.objects))
