"""Dashboard, centre gauge panel and centre stack for authoring/Z31-300ZX-master.blend.

Run in the live Blender through Blender MCP after z31_master_tools.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Solved from photos (authoring/z31_interior_hardpoints.json): the two round gauge centres, the four corners of
the centre vent, the clock display corners, the heater lever and the button under the clock. Everything else
(dash top, depth, lower edge, module sizes inside the centre stack, glovebox, defroster grille) is estimated
from rm-es19-11, wc-08 and wc-05 and is good to a centimetre or two at best.

The main body is built in the factory frame. The gauge panel hangs on DASH_panel_pivot (x along the gauge
row, y up the face, z out towards the driver, origin midway between the two gauge centres).
"""
import bpy, bmesh, json, math, os
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
HP = json.load(open(os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json'), encoding='utf8'))
P = {k: Vector(v) for k, v in HP['points'].items()}
COL = '13_DASH'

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


def mat(name, color, rough=.5, metal=0.0, emit=0.0, coat=0.0, grain=None, leather=False):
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
        b.inputs['Strength'].default_value = .35
        b.inputs['Distance'].default_value = .0003
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Distance' if leather else 'Fac'], b.inputs['Height'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    m.diffuse_color = (*color, 1)
    return m


M = {
    'vinyl': mat('Z31 dash padded vinyl', (.018, .018, .019), .52, grain=300, leather=True),
    'plastic': mat('Z31 dash moulded plastic', (.020, .020, .021), .58, grain=2600),
    'black': mat('Z31 dash recess black', (.004, .004, .004), .7),
    'louvre': mat('Z31 vent louvre', (.012, .012, .013), .45),
    'gloss': mat('Z31 switch face gloss black', (.006, .006, .007), .2, coat=.6),
    'key': mat('Z31 heater key', (.42, .43, .40), .4),
    'keydark': mat('Z31 radio key', (.09, .09, .09), .4),
    'chrome': mat('Z31 chrome', (.75, .75, .74), .08, metal=1.0),
    'lcd': mat('Z31 clock display', (.28, .42, .30), .3, emit=.5),
    'dial': mat('Z31 gauge dial', (.006, .007, .007), .35),
    'tick': mat('Z31 gauge marking', (.7, .78, .72), .5, emit=.5),
    'needle': mat('Z31 gauge needle', (1.0, .18, .05), .4, emit=1.2),
    'wood': mat('Z31 stack trim dark burl', (.035, .018, .010), .25, coat=.8, grain=40),
    'cut': mat('Z31 cutter', (1, 0, 1), .5),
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


def box(name, lo, hi, m, **kw):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    return mesh(name, v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, **kw)


def prism(name, front, depth_vec, m, **kw):
    """Extrude a planar polygon by a vector."""
    n = len(front)
    v = [Vector(p) for p in front] + [Vector(p) + Vector(depth_vec) for p in front]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return mesh(name, v, f, m, **kw)


def lathe(name, profile, m, seg=48, **kw):
    """Revolve (radius, z) pairs round local z."""
    v, f = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        v += [(r * math.cos(a), r * math.sin(a), zz) for r, zz in profile]
    for i in range(seg):
        j = (i + 1) % seg
        f += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    return mesh(name, v, f, m, **kw)


def cut(target, cutter):
    b = target.modifiers.new('Cut ' + cutter.name, 'BOOLEAN')
    b.operation = 'DIFFERENCE'
    b.object = cutter
    b.solver = 'EXACT'
    target.modifiers.move(len(target.modifiers) - 1, 0)           # cut first, bevel afterwards
    cutter.hide_render = True
    cutter.hide_viewport = True
    cutter.display_type = 'WIRE'


# ---------------------------------------------------------------- gauge panel frame
gl, gr = P['gauge_left_centre'], P['gauge_right_centre']
ex = (gr - gl).normalized()
upf = (P['centre_vent_TL'] - P['centre_vent_BL']).normalized()
nrm = ex.cross(upf).normalized()
if nrm.y > 0:
    nrm = -nrm
ey = nrm.cross(ex).normalized()
O = (gl + gr) / 2
pv = bpy.data.objects.get('DASH_panel_pivot')
if pv:
    bpy.data.objects.remove(pv, do_unlink=True)
pv = bpy.data.objects.new('DASH_panel_pivot', None)
pv.empty_display_size = .04
col.objects.link(pv)
pv.parent = z.frame()
pv.matrix_local = Matrix.Translation(O) @ Matrix((ex, ey, nrm)).transposed().to_4x4()
pv['note'] = 'Plane through the two solved gauge centres and the solved vent edge.'
loc = lambda p: Vector(((p - O).dot(ex), (p - O).dot(ey), (p - O).dot(nrm)))
G = [loc(gl), loc(gr)]
VENT = [loc(P['centre_vent_' + k]) for k in ('BL', 'BR', 'TR', 'TL')]
lean = math.degrees(math.atan2(-nrm.z, -nrm.y))
print('panel faces the driver, leaning %.1f deg; canted %.1f deg; vent corners local %s' % (lean, math.degrees(math.atan2(ex.y, ex.x)), [tuple(round(c, 3) for c in v) for v in VENT]))

# ---------------------------------------------------------------- main body (factory frame)
FACE_T, FACE_B = O + ey * .062 - nrm * .004, O - ey * .060 - nrm * .004
PROFILE = [(-0.655, .845), (-0.80, .862), (FACE_T.y + .012, FACE_T.z + .040), (FACE_T.y - .012, FACE_T.z + .026), (FACE_T.y - .006, FACE_T.z + .006),
           (FACE_T.y, FACE_T.z), (FACE_B.y, FACE_B.z), (FACE_B.y + .020, FACE_B.z - .016), (-0.905, .60), (-0.885, .50), (-0.655, .50)]
HALF = 0.735
RECESS = 0.035                                                             # passenger face sits behind the centre pod (estimate from rm-es19-11)
POD_R = 0.296                                                              # right-hand end of the centre pod
PLAN = 0.05                                                                # how far the windscreen edge sweeps back at the ends (estimate)


def prof(x):
    """Dash section (y, z) at station x: pod face in the middle and on the driver's side, recessed face for the passenger."""
    t = min(1.0, max(0.0, (x - POD_R) / .016))
    r = RECESS * t * t * (3 - 2 * t)
    sweep = PLAN * (x / HALF) ** 2
    out = []
    for i, (y, zz) in enumerate(PROFILE):
        if i == 0:
            y -= sweep
        elif i == 1:
            y -= sweep * .5
        elif 2 <= i <= 7:
            y += r
            zz -= r * .25 if i <= 4 else 0.0
        elif i == 8:
            y += r * .5
        out.append((y, zz))
    return out


def surf_y(x, zz):
    """y of the driver-facing surface at station x and height zz (between the face top and the lower edge)."""
    p = prof(x)[5:10]
    for (y0, z0), (y1, z1) in zip(p, p[1:]):
        if z1 <= zz <= z0:
            return y0 + (y1 - y0) * (z0 - zz) / (z0 - z1)
    return p[0][0]


XS = [-HALF, -.60, -.45, -.30, -.15, 0.0, .15, POD_R, POD_R + .016, .45, .60, HALF]
NP = len(PROFILE)
bv = [(x, y, zz) for x in XS for y, zz in prof(x)]
bf = [(s * NP + i, s * NP + (i + 1) % NP, (s + 1) * NP + (i + 1) % NP, (s + 1) * NP + i) for s in range(len(XS) - 1) for i in range(NP)]
bf += [tuple(range(NP)), tuple(range((len(XS) - 1) * NP, len(XS) * NP))]
body = mesh('DASH_body', bv, bf, 'vinyl', bevel=.006, seg=4,
            note='Lofted over 12 stations: eyebrow, face, lower roll, end caps. Face solved at the centre pod; top, depth, lower edge, '
                 'the 35 mm passenger recess and the 50 mm sweep of the windscreen edge are estimates.')


def end_vent(name, x0, x1, z0, z1, slats=6):
    """Rectangular outlet let into the face: opening, dark back, slats and a thumb tab."""
    xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
    ys = max(surf_y(xm, z0), surf_y(xm, z1))
    c = box('DASH_cut_' + name, (x0, -1.2, z0), (x1, ys + .045, z1), 'cut')
    cut(body, c)
    box('DASH_%s_back' % name, (x0 - .002, ys + .043, z0 - .002), (x1 + .002, ys + .046, z1 + .002), 'black')
    for i in range(slats):
        zc = z0 + (i + .5) * (z1 - z0) / slats
        yf = surf_y(xm, zc) + .004
        mesh('DASH_%s_slat_%d' % (name, i), [(x0, yf, zc - .0011), (x1, yf, zc - .0011), (x1, yf, zc + .0011), (x0, yf, zc + .0011),
                                               (x0, yf + .024, zc - .0061), (x1, yf + .024, zc - .0061), (x1, yf + .024, zc - .0039), (x0, yf + .024, zc - .0039)],
             [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], 'louvre', bevel=.0004, seg=2)
    yt = surf_y(xm, zm)
    box('DASH_%s_tab' % name, (xm - .008, yt - .002, zm - .004), (xm + .008, yt + .008, zm + .004), 'louvre', bevel=.001)


end_vent('vent_left', -.725, -.648, .715, .805)                           # sizes and positions estimated from wc-08 and rm-es19-11
end_vent('vent_right', .615, .715, .725, .800)
# defroster grille on the dash top
gy, gz = -0.745, .856
box('DASH_defrost_recess', (-0.10, gy - .020, gz - .012), (0.30, gy + .020, gz + .0015), 'black', bevel=.002, note='Position and size estimated from rm-es19-11')
for i in range(15):
    y0 = gy - .018 + i * .0025
    box('DASH_defrost_rib_%02d' % i, (-0.098, y0, gz - .008), (0.298, y0 + .0011, gz + .0022), 'louvre')
# glovebox door seam on the passenger side
GX0, GX1, GZ0, GZ1 = .345, .695, .535, .668
for name, lo, hi in (('top', (GX0, GZ1 - .0025), (GX1, GZ1)), ('bottom', (GX0, GZ0), (GX1, GZ0 + .0025)),
                     ('left', (GX0, GZ0), (GX0 + .0025, GZ1)), ('right', (GX1 - .0025, GZ0), (GX1, GZ1))):
    g = box('DASH_cut_glovebox_' + name, (lo[0], -1.2, lo[1]), (hi[0], surf_y(.5, (lo[1] + hi[1]) / 2) + .012, hi[1]), 'cut', note='Glovebox shut line; outline estimated')
    cut(body, g)
gy_ = surf_y(.52, GZ1 - .022)
box('DASH_glovebox_latch', (.495, gy_ - .004, GZ1 - .034), (.545, gy_ + .006, GZ1 - .010), 'plastic', bevel=.002, note='Latch position estimated')
box('DASH_glovebox_lock', (.513, gy_ - .0055, GZ1 - .028), (.527, gy_ + .004, GZ1 - .016), 'chrome', bevel=.003)

# ---------------------------------------------------------------- gauge panel, gauges, vent (panel-local)
X0, X1 = -0.118, max(v.x for v in VENT) + .020
plate = prism('DASH_gauge_panel', [(X0, -.060, .003), (X1, -.060, .003), (X1 - .008, .062, .003), (X0 + .004, .062, .003)], (0, 0, -.014), 'plastic', parent=pv, bevel=.003,
              note='Centre panel carrying the two round gauges and the vent')
for i, g in enumerate(G):
    nm = ('left', 'right')[i]
    c = lathe('DASH_cut_gauge_' + nm, [(.0445, .03), (.0445, -.075)], 'cut', parent=pv)
    c.location = (g.x, g.y, 0)
    cut(plate, c); cut(body, c)
    b = lathe('DASH_gauge_%s_bezel' % nm, [(.0445, -.004), (.050, .001), (.0505, .0055), (.047, .0075), (.0435, .006), (.0415, .001), (.040, -.058), (0, -.058)], 'plastic', parent=pv,
              note='Centre solved; 89 mm opening and 58 mm depth estimated')
    b.location = (g.x, g.y, 0)
    dial = lathe('DASH_gauge_%s_dial' % nm, [(.0, -.050), (.040, -.050)], 'dial', parent=pv)
    dial.location = (g.x, g.y, 0)
    for k in range(24):
        a = 2 * math.pi * k / 24
        r0, r1 = (.028, .036) if k % 6 == 0 else (.032, .036)
        dx, dy = math.cos(a), math.sin(a)
        tx, ty = -dy * .0006, dx * .0006
        mesh('DASH_gauge_%s_tick_%02d' % (nm, k), [(g.x + r0 * dx - tx, g.y + r0 * dy - ty, -.0495), (g.x + r1 * dx - tx, g.y + r1 * dy - ty, -.0495),
                                                     (g.x + r1 * dx + tx, g.y + r1 * dy + ty, -.0495), (g.x + r0 * dx + tx, g.y + r0 * dy + ty, -.0495)], [(0, 1, 2, 3)], 'tick', parent=pv, smooth=False)
    ang = math.radians(60 if i == 0 else 110)
    mesh('DASH_gauge_%s_needle' % nm, [(g.x - .002 * math.sin(ang), g.y + .002 * math.cos(ang), -.049), (g.x + .030 * math.cos(ang), g.y + .030 * math.sin(ang), -.049),
                                        (g.x + .002 * math.sin(ang), g.y - .002 * math.cos(ang), -.049)], [(0, 1, 2)], 'needle', parent=pv, smooth=False)
for s, a in (('N', 90), ('E', 0), ('S', 270), ('W', 180)):                # the right-hand gauge is the compass
    cu = bpy.data.curves.new('DASH_compass_' + s, 'FONT')
    cu.body = s; cu.size = .0065; cu.align_x = 'CENTER'
    o = bpy.data.objects.new('DASH_compass_' + s, cu)
    col.objects.link(o); o.parent = pv
    o.location = (G[1].x + .021 * math.cos(math.radians(a)), G[1].y + .021 * math.sin(math.radians(a)) - .0028, -.0494)
    cu.materials.append(M['tick'])
# vent: solved corners, opened into the panel and body, eight louvres and a centre tab
vc = prism('DASH_cut_vent', [(v.x, v.y, .03) for v in VENT], (0, 0, -.09), 'cut', parent=pv)
cut(plate, vc); cut(body, vc)
prism('DASH_vent_back', [(v.x, v.y, -.045) for v in VENT], (0, 0, -.002), 'black', parent=pv)
BLv, BRv, TRv, TLv = VENT
for i in range(8):
    t = (i + .5) / 8
    a, b = BLv.lerp(TLv, t), BRv.lerp(TRv, t)
    mesh('DASH_vent_louvre_%d' % i, [(a.x, a.y - .0012, -.003), (b.x, b.y - .0012, -.003), (b.x, b.y + .0012, -.003), (a.x, a.y + .0012, -.003),
                                      (a.x, a.y - .0052, -.028), (b.x, b.y - .0052, -.028), (b.x, b.y - .0028, -.028), (a.x, a.y - .0028, -.028)],
         [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], 'louvre', parent=pv, bevel=.0004, seg=2)
mid = (BLv + BRv + TRv + TLv) / 4
box('DASH_vent_tab', (mid.x - .008, mid.y - .004, -.004), (mid.x + .008, mid.y + .004, .004), 'louvre', parent=pv, bevel=.001)

# ---------------------------------------------------------------- centre stack (factory frame, face towards the driver)
# Module layout is read off wc-08 as fractions of the module block (u from the left, v down from the top). The block is about
# as wide as the gauge pod; the solved clock display, clock button and heater lever fix where it sits.
lcd = [P['lcd_' + k] for k in ('BL', 'BR', 'TR', 'TL')]
YF = sum(p.y for p in lcd) / 4 - .004                                      # face plane from the solved clock display
SX0, SX1, SZ0, SZ1 = -0.035, 0.225, 0.468, FACE_B.z - .020
OUT = [(SX0 - .020, SZ0), (SX1 + .012, SZ0), (SX1 + .045, SZ1 + .012), (SX0 - .012, SZ1 + .012)]      # right wall leans outwards towards the top
prism('DASH_stack_surround', [(x, YF - .006, zz) for x, zz in OUT], (0, .16, 0), 'plastic', bevel=.004, note='Surround outline estimated from wc-08')
box('DASH_stack_face', (SX0, YF - .008, SZ0 + .008), (SX1, YF - .0055, SZ1), 'gloss', bevel=.001, note='Face depth from the solved clock display')
sc_ = prism('DASH_cut_stack', [(OUT[0][0], -1.2, SZ0 - .03), (OUT[1][0], -1.2, SZ0 - .03), (OUT[2][0], -1.2, OUT[2][1]), (OUT[3][0], -1.2, OUT[3][1])], (0, 1.2 + YF - .0065, 0), 'cut')
cut(body, sc_)
W, H, TOP = SX1 - SX0, SZ1 - SZ0 - .008, SZ1
fu = lambda x: (x - SX0) / W
fv = lambda zz: (TOP - zz) / H


def on(name, u0, u1, v0, v1, m, proud=.002, **kw):
    """Module on the stack face, in fractions of the block."""
    return box(name, (SX0 + u0 * W, YF - .008 - proud, TOP - v1 * H), (SX0 + u1 * W, YF - .006, TOP - v0 * H), m, **kw)


def knob(name, u, v, r=.0105):
    k = lathe(name, [(0, .014), (r - .0015, .014), (r, .012), (r, 0)], 'keydark', seg=32, bevel=.0008)
    k.location = (SX0 + u * W, YF - .009, TOP - v * H)
    k.rotation_euler = (math.radians(90), 0, 0)


# row A: climate display unit and clock
on('DASH_climate_unit', .02, .70, .02, .27, 'plastic', .003, bevel=.0015, note='Sizes from wc-08')
for i in range(2):
    on('DASH_climate_mode_key_%d' % i, .035, .115, .05 + i * .11, .13 + i * .11, 'key', .0048, bevel=.0008)
on('DASH_climate_window_set', .15, .39, .05, .16, 'lcd', .0036)
on('DASH_climate_window_ambient', .42, .68, .05, .16, 'gloss', .0036)
for i, u in enumerate((.15, .23, .42, .50, .58)):
    on('DASH_climate_key_%d' % i, u, u + .065, .19, .245, 'keydark', .0046, bevel=.0008)
on('DASH_clock_bezel', .725, .99, .02, .27, 'plastic', .003, bevel=.0015)
cu_, cv_ = fu(sum(p.x for p in lcd) / 4), fv(sum(p.z for p in lcd) / 4)
on('DASH_clock_display', cu_ - .0225 / W, cu_ + .0225 / W, cv_ - .009 / H, cv_ + .009 / H, 'lcd', .0036, note='Centre solved; 45 x 18 mm window estimated')
bu = P['button_under_lcd']
on('DASH_clock_button_select', fu(bu.x) - .006 / W, fu(bu.x) + .006 / W, fv(bu.z) - .004 / H, fv(bu.z) + .004 / H, 'key', .0045, bevel=.0008, note='Solved position')
on('DASH_clock_button_reset', .92, .92 + .012 / W, fv(bu.z) - .004 / H, fv(bu.z) + .004 / H, 'key', .0045, bevel=.0008)
# row B: fan keys, cassette, heater lever
on('DASH_fan_plate', .02, .33, .30, .48, 'plastic', .003, bevel=.0015)
for i in range(4):
    u, v = .04 + (i % 2) * .14, .32 + (i // 2) * .08
    on('DASH_fan_key_%d' % i, u, u + .12, v, v + .065, 'key', .0048, bevel=.0008)
on('DASH_cassette_plate', .35, .70, .30, .48, 'wood', .003, bevel=.0015)
on('DASH_cassette_slot', .39, .66, .335, .395, 'black', .0034)
on('DASH_cassette_eject', .39, .47, .42, .46, 'keydark', .0046, bevel=.0008)
lv = P['hvac_lever']
ul, vl = fu(lv.x), fv(lv.z)
on('DASH_lever_slot', .73, .97, .30, .66, 'wood', .003, bevel=.001)
on('DASH_lever_track', ul - .012, ul + .012, .33, .63, 'black', .0034)
on('DASH_lever', ul - .024, ul + .024, vl - .022, vl + .022, 'chrome', .010, bevel=.001, note='Solved position')
# row C: radio
on('DASH_radio_plate', .02, .70, .50, .66, 'plastic', .003, bevel=.0015)
on('DASH_radio_dial_window', .05, .30, .52, .57, 'lcd', .0036)
for i in range(3):
    on('DASH_radio_key_%d' % i, .05 + i * .085, .12 + i * .085, .59, .64, 'keydark', .0046, bevel=.0008)
for i in range(5):
    on('DASH_radio_preset_%d' % i, .335 + i * .072, .395 + i * .072, .535, .63, 'key', .0048, bevel=.0008)
# row D: volume and tone knobs, equaliser
on('DASH_equaliser_plate', .02, .97, .68, .98, 'plastic', .003, bevel=.0015)
knob('DASH_knob_volume', .085, .76)
knob('DASH_knob_tune', .085, .91, .008)
on('DASH_equaliser_panel', .22, .66, .70, .96, 'wood', .0034, bevel=.001)
for i, h in enumerate((.35, .55, .7, .5, .6, .4, .5)):
    u = .255 + i * .058
    on('DASH_equaliser_track_%d' % i, u, u + .012, .73, .93, 'black', .0038)
    v = .93 - h * .2
    on('DASH_equaliser_slider_%d' % i, u - .008, u + .020, v - .012, v + .012, 'key', .0056, bevel=.0006)
for i in range(6):
    u, v = .71 + (i % 3) * .085, .72 + (i // 3) * .12
    on('DASH_tone_key_%d' % i, u, u + .07, v, v + .08, 'keydark', .0046, bevel=.0008)

# ---------------------------------------------------------------- ignition lock (stand-in position)
# The real lock is on the right of the steering column, hidden from the driver's eye by the wheel. Until the column
# shroud carries it, a lock barrel sits on the lower dash face to the right of the wheel so the game has something to click.
IGX, IGZ = -.130, .620
ig = lathe('DASH_ignition_lock', [(0, .012), (.0105, .012), (.0125, .009), (.0165, .009), (.0185, .004), (.0185, 0)], 'chrome', seg=32, bevel=.0008,
           note='Stand-in position on the lower dash face; the real lock is on the column')
ig.location = (IGX, surf_y(IGX, IGZ) + .002, IGZ)
ig.rotation_euler = (math.radians(90), 0, 0)
box('DASH_ignition_key_slot', (IGX - .0015, surf_y(IGX, IGZ) - .0105, IGZ - .006), (IGX + .0015, surf_y(IGX, IGZ) - .009, IGZ + .006), 'black')

# ---------------------------------------------------------------- binnacle: padded hood wrapped round the cluster cowl
# Built in the cluster frame from the cowl's own outer lip, so it follows the cluster wherever the solve puts it.
cp, co = bpy.data.objects.get('CLUSTER_pivot'), bpy.data.objects.get('CLUSTER_cowl')
if cp and co:
    Mx = cp.matrix_world.inverted() @ co.matrix_world
    lip = [Mx @ co.data.vertices[i].co for i in range(12, 18)]              # outer lip ring of the cowl loft
    cen = sum((Vector((p.x, p.y)) for p in lip), Vector((0, 0))) / 6
    off = lambda p, t: Vector((p.x, p.y)) + (Vector((p.x, p.y)) - cen).normalized() * t
    wv = []
    for t, dz in ((-.002, -.004), (.006, .006), (.014, .002), (.018, -.012), (.018, None)):
        for p in lip:
            q = off(p, t)
            wv.append((q.x, q.y, -.06 if dz is None else p.z + dz))
    wf = [(r * 6 + i, r * 6 + (i + 1) % 6, (r + 1) * 6 + (i + 1) % 6, (r + 1) * 6 + i) for r in range(4) for i in range(6)]
    mesh('DASH_binnacle', wv, wf, 'vinyl', parent=cp, bevel=.004, seg=3,
         note='Padded hood: rolled front edge 18 mm outside the cowl lip (estimate), running back into the dash body')
    cc = prism('DASH_cut_cluster', [(*off(p, .015), -.04) for p in lip], (0, 0, .54), 'cut', parent=cp)
    cut(body, cc)
bpy.ops.wm.save_mainfile()
print('dash objects:', len(col.objects))

