"""Exterior body, glass, lamps, trim and wheels for authoring/Z31-300ZX-master.blend.

Run in the live Blender through Blender MCP after z31_master_tools.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

The body is a loft over cross-sections. The section sizes come from the phase 2 blockout stations, which were fitted to
rm-es19-05 and rm-es19-07 through the two solved exterior cameras (outline within a few pixels). Paint, glass, the lower
two-tone band and the gold stripe are face materials on that one surface, split by section segment and by station.
Estimated (read by eye from the two photos, not measured): wheel-arch radius, glass edges, lamp and trim positions,
door shut lines, spoiler, scoop, mirror, wheel design. The roof stays at the photographed height (about 1.23 m).
"""
import bpy, bmesh, json, math
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
COL = '21_EXTERIOR_BODY'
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


def mat(name, color, rough=.5, metal=0.0, coat=0.0, emit=0.0, glass=False):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Emission Color'].default_value = (*color, 1)
    p.inputs['Emission Strength'].default_value = emit
    if glass:
        p.inputs['Transmission Weight'].default_value = 1.0
        p.inputs['IOR'].default_value = 1.02
    m.diffuse_color = (*color, 1)
    return m


M = {
    'silver': mat('Z31 paint silver', (.56, .57, .58), .30, .9, coat=1.0),
    'dark': mat('Z31 paint lower charcoal', (.030, .030, .034), .32, .8, coat=1.0),
    'gold': mat('Z31 paint gold stripe', (.55, .40, .15), .35, .9),
    'trim': mat('Z31 exterior black trim', (.008, .008, .009), .45),
    'under': mat('Z31 underbody', (.004, .004, .004), .9),
    'glass': mat('Z31 exterior tinted glass', (.10, .12, .12), .02, glass=True),
    'red': mat('Z31 tail lamp red', (.45, .01, .01), .15, coat=1.0, emit=.05),
    'amber': mat('Z31 lamp amber', (.85, .30, .02), .15, coat=1.0, emit=.05),
    'clear': mat('Z31 lamp clear', (.8, .8, .8), .1, coat=1.0),
    'tyre': mat('Z31 tyre rubber', (.012, .012, .012), .85),
    'alloy': mat('Z31 wheel alloy', (.70, .70, .70), .25, 1.0),
    'wgold': mat('Z31 wheel gold', (.60, .47, .22), .35, 1.0),
    'chrome': mat('Z31 chrome', (.75, .75, .74), .08, 1.0),
    'cut': mat('Z31 cutter', (1, 0, 1), .5),
}
MI = {k: i for i, k in enumerate(M)}

# ---------------------------------------------------------------- sections
KEYS = json.loads(bpy.data.objects['BLOCK_body']['stations'])               # Y, w, zb, zm, wb, zbelt, wt, zte, zt
KEYS.sort(key=lambda s: -s[0])


def params(Y):
    for a, b in zip(KEYS, KEYS[1:]):
        if b[0] <= Y <= a[0]:
            t = (a[0] - Y) / (a[0] - b[0])
            return [a[i] + (b[i] - a[i]) * t for i in range(1, 9)]
    return (KEYS[0] if Y > KEYS[0][0] else KEYS[-1])[1:]


def half_ring(Y):
    w, zb, zm, wb, zbelt, wt, zte, zt = params(Y)
    zs = min(.380, zb + (zm - zb) * .60)                                    # top of the charcoal lower band: measured Z 0.38 to 0.39 on rm-es19-05
    zc = max(zs + .03, min(.548, zm))                                       # body-side crease line: measured Z 0.548
    return [(0, zb), (max(w - .12, w * .7), zb), (w - .030, zb + .012), (w - .006, zs), (w - .004, zs + .013), (w, zc),
            (wb + .012, zbelt - .06), (wb, zbelt), (wt + .012, max(zbelt + .004, zte - .035)), (max(.09, wt - .03), zte + .004),
            (max(.08, wt * .55), zt - (zt - zte) * .12), (.075, zt - (zt - zte) * .01), (0, zt)]


NP = 13
YS = [.945, .94, .93, .90, .85, .80, .60, .40, .20, 0, -.20, -.45, -.60, -.74, -.80, -.95, -1.10, -1.27, -1.33, -1.45, -1.60, -1.78, -1.92, -1.98, -2.05, -2.20,
      -2.32, -2.50, -2.65, -2.80, -2.90, -3.00, -3.15, -3.25, -3.34, -3.38, -3.39]


def face_material(k, Y):
    """k = segment between section points k and k+1; Y = middle of the two stations."""
    if k <= 1:
        return 'under'
    if k == 2:
        return 'dark'
    if k == 3:
        return 'gold'
    if k in (4, 5, 6):
        return 'silver'
    if k == 7:                                                              # belt to roof rail: side glass
        if -1.92 < Y < -0.80 or -2.80 < Y < -1.98:                          # door glass; quarter glass (measured -1.98 to -2.78)
            return 'glass'
        return 'trim' if -1.98 <= Y <= -1.92 else 'silver'
    if k == 8:                                                              # roof rail / pillar
        return 'trim' if -2.90 < Y < -0.74 else 'silver'
    if Y > -0.74:
        return 'silver'                                                     # bonnet
    if Y > -1.27:
        return 'glass'                                                      # windscreen
    if Y > -1.33:
        return 'silver'                                                     # header
    if Y > -1.92:
        return 'silver' if k == 11 else 'glass'                             # T-top panels either side of the centre bar
    if Y > -2.05:
        return 'silver'                                                     # roof hoop
    if Y > -3.00:
        return 'glass'                                                      # hatch glass
    return 'silver'


rings = []
V = []
for Y in YS:
    h = half_ring(Y)
    full = [(x, Y, zz) for x, zz in h] + [(-x, Y, zz) for x, zz in reversed(h[1:-1])]
    rings.append(list(range(len(V), len(V) + len(full))))
    V += full
NR = 2 * NP - 2
me = bpy.data.meshes.new('BODY_shell')
faces, fmat = [], []
for s in range(len(YS) - 1):
    Ym = (YS[s] + YS[s + 1]) / 2
    for i in range(NR):
        faces.append((rings[s][i], rings[s][(i + 1) % NR], rings[s + 1][(i + 1) % NR], rings[s + 1][i]))
        k = i if i < NP - 1 else NR - 1 - i
        fmat.append(MI[face_material(k, Ym)])
for r_, Ye in ((rings[0], YS[0]), (rings[-1], YS[-1])):                    # end caps as left-right strips, so each keeps its band's material
    for k in range(NP - 1):
        if k == 0:
            faces.append((r_[0], r_[1], r_[NR - 1]))
        elif k == NP - 2:
            faces.append((r_[k], r_[k + 1], r_[NR - k]))
        else:
            faces.append((r_[k], r_[k + 1], r_[NR - k - 1], r_[NR - k]))
        fmat.append(MI[face_material(k, 0.0 if k < 7 else Ye)])
me.from_pydata(V, [], faces)
for m in M.values():
    me.materials.append(m)
for p, mi in zip(me.polygons, fmat):
    p.material_index = mi
    p.use_smooth = True
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
# crease lines: along the car on the stripe, side crease, belt and roof rail; across it at the nose and tail faces
cl = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
ALONG = {2: .4, 3: .6, 4: .6, 5: .8, 7: .85, 8: .5, 9: .6}
NS = len(YS)
for e_ in bm.edges:
    a_, b_ = e_.verts[0].index, e_.verts[1].index
    sa, ia, sb, ib = a_ // NR, a_ % NR, b_ // NR, b_ % NR
    ka, kb = (ia if ia < NP else NR - ia), (ib if ib < NP else NR - ib)
    if ia == ib and sa != sb:
        e_[cl] = ALONG.get(ka, 0.0)
    elif sa == sb and abs(ka - kb) == 1 and (ia - ib) % NR in (1, NR - 1):
        e_[cl] = .9 if sa in (0, NS - 1) else .35 if sa in (1, NS - 2) else 0.0
bm.to_mesh(me); bm.free()
body = bpy.data.objects.new('BODY_shell', me)
col.objects.link(body); body.parent = z.frame()
body['note'] = 'One lofted surface, 37 sections; section sizes from the photo-fitted blockout. Materials split by segment and station.'
sub = body.modifiers.new('Subsurf', 'SUBSURF'); sub.levels = sub.render_levels = 2


def obj(name, verts, faces, m, bevel=0.0, seg=3, note='', parent=None, smooth=True):
    d = bpy.data.meshes.new(name)
    d.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    b_ = bmesh.new(); b_.from_mesh(d); bmesh.ops.recalc_face_normals(b_, faces=list(b_.faces)); b_.to_mesh(d); b_.free()
    for p in d.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, d)
    col.objects.link(o); o.parent = parent or z.frame()
    d.materials.append(M[m]); o.color = M[m].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    o['note'] = note
    return o


BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box(name, lo, hi, m, **kw):
    x0, y0, z0 = (min(p, q) for p, q in zip(lo, hi))
    x1, y1, z1 = (max(p, q) for p, q in zip(lo, hi))
    return obj(name, [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], BOXF, m, **kw)


def lathe(name, profile, m, seg=48, axis='X', **kw):
    """Revolve (radius, offset along the axis) pairs round local x."""
    v, f = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        v += [(t, r * math.cos(a), r * math.sin(a)) for r, t in profile]
    for i in range(seg):
        j = (i + 1) % seg
        f += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    return obj(name, v, f, m, **kw)


def cut(cutter):
    b = body.modifiers.new('Cut ' + cutter.name, 'BOOLEAN')
    b.operation = 'DIFFERENCE'; b.object = cutter; b.solver = 'EXACT'
    if hasattr(b, 'material_mode'):
        b.material_mode = 'TRANSFER'
    cutter.hide_render = cutter.hide_viewport = True
    cutter.display_type = 'WIRE'


def top_z(x, Y):
    """Height of the upper surface at (x, Y), from the section polyline."""
    h = half_ring(Y)[8:]
    ax = abs(x)
    for (x0, z0), (x1, z1) in zip(h, h[1:]):
        if x1 <= ax <= x0:
            return z0 + (z1 - z0) * (x0 - ax) / max(1e-6, x0 - x1)
    return h[-1][1]


def side_x(Y, zz):
    """Half width of the body side at height zz."""
    h = half_ring(Y)[2:9]
    for (x0, z0), (x1, z1) in zip(h, h[1:]):
        if z0 <= zz <= z1:
            return x0 + (x1 - x0) * (zz - z0) / max(1e-6, z1 - z0)
    return h[-1][0]


def patch(name, corners, m, lift=.004, **kw):
    """Quad lying on the upper surface: corners (x, Y)."""
    return obj(name, [(x, Y, top_z(x, Y) + lift) for x, Y in corners] + [(x, Y, top_z(x, Y) - .01) for x, Y in corners], BOXF, m, **kw)


def side_patch(name, s, y0, y1, z0, z1, m, proud=.003, **kw):
    """Rectangle lying on the body side (s = +1 right, -1 left)."""
    v = [(s * (side_x(y, zz) + proud), y, zz) for y, zz in ((y0, z0), (y1, z0), (y1, z1), (y0, z1))] + [(s * (side_x(y, zz) - .012), y, zz) for y, zz in ((y0, z0), (y1, z0), (y1, z1), (y0, z1))]
    return obj(name, v, BOXF, m, **kw)


# ---------------------------------------------------------------- wheel arches, wheels
WHEELS = {'FR': (.7075, 0.0), 'FL': (-.7075, 0.0), 'RR': (.7175, -2.32), 'RL': (-.7175, -2.32)}
R_TYRE, R_ARCH = .295, .345                                               # arch tops measured at Z 0.634 (front) and 0.66 (rear)
for tag, (wx, wy) in WHEELS.items():
    s = 1 if wx > 0 else -1
    c = lathe('BODY_cut_arch_' + tag, [(0, -.28), (R_ARCH, -.28), (R_ARCH, .28), (0, .28)], 'under', seg=64)
    c.location = (wx, wy, R_TYRE)
    cut(c)
    # flared lip round the opening
    lv, lf = [], []
    xo = side_x(wy, .50) + .004
    N_ = 40
    for i in range(N_ + 1):
        a = math.radians(-12 + 204 * i / N_)
        for r, dx in ((R_ARCH - .004, -.012), (R_ARCH + .016, -.004), (R_ARCH + .020, .006), (R_ARCH + .004, .012), (R_ARCH - .004, .008)):
            lv.append((s * (xo + dx), wy + r * math.cos(a), R_TYRE + r * math.sin(a)))
    for i in range(N_):
        lf += [(i * 5 + k, i * 5 + (k + 1) % 5, (i + 1) * 5 + (k + 1) % 5, (i + 1) * 5 + k) for k in range(5)]
    obj('BODY_arch_lip_' + tag, lv, lf, 'silver', note='Flare size estimated')
    # wheel
    e = bpy.data.objects.new('WHEEL_%s_pivot' % tag, None)
    e.empty_display_size = .1
    col.objects.link(e); e.parent = z.frame()
    e.matrix_local = Matrix.Translation((wx, wy, R_TYRE)) @ (Matrix.Rotation(math.pi, 4, 'Z') if s < 0 else Matrix.Identity(4))
    T, RR = .1025, .192                                                     # half tread width, rim radius (15 inch)
    lathe('WHEEL_%s_tyre' % tag, [(RR, -T + .012), (RR + .03, -T), (R_TYRE - .022, -T), (R_TYRE - .004, -T + .016), (R_TYRE, -T + .04), (R_TYRE, T - .04), (R_TYRE - .004, T - .016),
                                  (R_TYRE - .022, T), (RR + .03, T), (RR, T - .012)], 'tyre', seg=64, parent=e, bevel=.004, note='205-section tyre, 0.59 m diameter from the blockout')
    lathe('WHEEL_%s_rim' % tag, [(RR, -T + .012), (RR + .006, -T + .02), (RR - .01, -T + .03), (RR - .012, T - .035), (RR + .002, T - .012), (RR + .008, T - .006), (RR + .008, T),
                                 (RR - .004, T + .002), (RR - .012, T - .012), (RR - .014, T - .034), (.105, T - .034), (.100, T - .012), (.060, T - .004), (0, T - .002)], 'alloy', seg=64, parent=e,
          note='Turbine-style alloy; design read by eye from the photos')
    lathe('WHEEL_%s_gold_ring' % tag, [(.102, T - .0285), (.186, T - .0285)], 'wgold', seg=48, parent=e, note='Gold-painted recess behind the fins')
    fv, ff = [], []
    for i in range(20):
        a = 2 * math.pi * i / 20
        q = [(da, r, dx) for dx in (-.029, -.012) for da, r in ((-.045, .104), (.045, .104), (.115, .184), (.045, .184))]
        i0 = len(fv)
        fv += [(T + dx, r * math.cos(a + da), r * math.sin(a + da)) for da, r, dx in q]
        ff += [tuple(i0 + k for k in f_) for f_ in BOXF]
    obj('WHEEL_%s_fins' % tag, fv, ff, 'alloy', parent=e, smooth=False, note='Twenty slanted machined fins over the gold recess')
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        n_ = lathe('WHEEL_%s_nut_%d' % (tag, i), [(0, 0), (.011, 0), (.011, .006), (0, .006)], 'trim', seg=12, parent=e)
        n_.location = (T - .004, .052 * math.cos(a), .052 * math.sin(a))
    lathe('WHEEL_%s_cap' % tag, [(0, T + .002), (.022, T + .001), (.026, T - .004)], 'chrome', seg=24, parent=e)
    wv = [(t_, (R_ARCH - .002) * math.cos(math.radians(a_)), (R_ARCH - .002) * math.sin(math.radians(a_))) for a_ in range(-20, 201, 10) for t_ in (-.25, .10)]
    obj('WHEEL_%s_well' % tag, wv, [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(len(wv) // 2 - 1)], 'under', parent=e, note='Arch liner over the top of the tyre only')
    lathe('WHEEL_%s_disc' % tag, [(0, -.03), (.14, -.03), (.14, -.02), (0, -.02)], 'under', seg=32, parent=e)

# ---------------------------------------------------------------- front
for s in (-1, 1):
    t = 'R' if s > 0 else 'L'
    patch('BODY_headlamp_slot_' + t, [(s * .40, .845), (s * .66, .80), (s * .66, .70), (s * .40, .735)], 'trim', lift=.002, bevel=.004, note='Half-open pop-up lamp aperture; outline estimated')
    patch('BODY_headlamp_glass_' + t, [(s * .43, .825), (s * .64, .79), (s * .64, .745), (s * .43, .775)], 'clear', lift=.004)
    box('BODY_turn_signal_' + t, (s * .40, .915, .400), (s * .60, .952, .455), 'amber', bevel=.004, note='Height measured (Z 0.40 to 0.455); width roughly')
    side_patch('BODY_marker_front_' + t, s, .592, .458, .456, .494, 'amber', bevel=.002, note='Measured on rm-es19-05')
    side_patch('BODY_marker_rear_' + t, s, -2.88, -3.00, .504, .539, 'red', bevel=.002, note='Measured on rm-es19-05')
    # mirror, door handle, anniversary badge, fuel door, side skirt, door shut lines (all measured on the right side, mirrored to the left)
    box('BODY_mirror_' + t, (s * (side_x(-.92, .86) - .01), -1.06, .810), (s * (side_x(-.92, .86) + .125), -.80, .905), 'trim', bevel=.02, seg=4, note='Extent measured; shape is a block')
    side_patch('BODY_door_handle_' + t, s, -1.683, -1.845, .689, .763, 'trim', bevel=.004, note='Measured')
    side_patch('BODY_door_handle_pull_' + t, s, -1.70, -1.80, .705, .745, 'chrome', proud=.006, bevel=.003)
    bd = [(-.503 + .036 * math.cos(2 * math.pi * k / 20), .455 + .036 * math.sin(2 * math.pi * k / 20)) for k in range(20)]
    obj('BODY_anniversary_badge_' + t, [(s * (side_x(y, zz) + .003), y, zz) for y, zz in bd] + [(s * (side_x(y, zz) - .01), y, zz) for y, zz in bd],
        [tuple(range(20)), tuple(range(39, 19, -1))] + [(k, (k + 1) % 20, 20 + (k + 1) % 20, 20 + k) for k in range(20)], 'gold', note='Centre measured (-0.503, 0.455); stand-in disc for the fender badge')
    if s > 0:
        side_patch('BODY_fuel_door', s, -2.44, -2.62, .680, .815, 'silver', proud=.002, bevel=.012, seg=4, note='Measured; right side only')
    side_patch('BODY_side_skirt_' + t, s, -.42, -1.95, .195, .262, 'trim', proud=.010, bevel=.006, note='Black skirt under the charcoal band; rocker bottom measured at Z 0.253')
    for nm, y in (('front', -.657), ('rear', -1.880)):
        c = box('BODY_cut_door_%s_%s' % (nm, t), (s * .55, y - .0015, .19), (s * 1.0, y + .0015, .865), 'trim')
        cut(c)
box('BODY_number_plate_front', (-.17, .935, .403), (.17, .955, .492), 'trim', bevel=.003, note='Height measured')
box('BODY_air_dam', (-.68, .70, .165), (.68, .885, .205), 'trim', bevel=.012, seg=4, note='Estimated')
sc = [(-.42, -.02), (-.24, -.02), (-.24, -.30), (-.42, -.30)]
obj('BODY_bonnet_scoop', [(x, Y, top_z(x, Y) - .004) for x, Y in sc] + [(x * (1 if i in (0, 1) else 1), Y, top_z(x, Y) + (.030 if i in (0, 1) else .004)) for i, (x, Y) in enumerate(sc)], BOXF, 'silver',
    bevel=.008, seg=4, note='Offset turbo scoop; position and size estimated')
box('BODY_bonnet_scoop_mouth', (-.41, -.012, top_z(-.33, -.02) + .004), (-.25, -.025, top_z(-.33, -.02) + .026), 'trim')

# ---------------------------------------------------------------- rear
YR = YS[-1]
box('BODY_tail_panel', (-.60, YR - .002, .605), (.60, YR + .010, .800), 'trim', bevel=.004, note='Estimated')
for s in (-1, 1):
    t = 'R' if s > 0 else 'L'
    box('BODY_tail_lamp_' + t, (s * .19, YR - .006, .672), (s * .585, YR + .006, .792), 'red', bevel=.004, note='Estimated')
    box('BODY_tail_lamp_amber_' + t, (s * .43, YR - .006, .612), (s * .585, YR + .006, .667), 'amber', bevel=.004)
    box('BODY_tail_lamp_reverse_' + t, (s * .19, YR - .006, .612), (s * .42, YR + .006, .667), 'clear', bevel=.004)
box('BODY_number_plate_rear', (-.165, YR - .005, .630), (.165, YR + .004, .760), 'trim', bevel=.003)
box('BODY_rear_bumper', (-.74, YR - .006, .445), (.74, YR + .080, .577), 'silver', bevel=.04, seg=5, note='Top edge measured at Z 0.577; projection estimated')
box('BODY_rear_valance', (-.72, YR - .004, .300), (.72, YR + .080, .440), 'dark', bevel=.04, seg=5, note='Estimated')
sp = [(x, Y, top_z(x * .9, Y) + dz) for Y, dz in ((-3.02, .020), (-3.14, .052)) for x in (-.64, .64)]
obj('BODY_spoiler', [sp[0], sp[1], sp[3], sp[2]] + [(x, Y, zz + .014) for x, Y, zz in (sp[0], sp[1], sp[3], sp[2])], BOXF, 'trim', bevel=.005, note='Hatch lip spoiler; estimated')
ex = lathe('BODY_exhaust', [(.028, 0), (.032, 0), (.032, .22), (.028, .22)], 'chrome', seg=24)
ex.matrix_local = Matrix.Translation((.42, YR + .15, .25)) @ Matrix.Rotation(math.radians(-90), 4, 'Z')

for o in bpy.data.objects:
    if o.name.startswith('BLOCK_'):
        o.hide_viewport = o.hide_render = True
bpy.ops.wm.save_mainfile()
print('exterior objects:', len(col.objects))
