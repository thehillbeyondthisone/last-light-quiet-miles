"""Front seats for authoring/Z31-300ZX-master.blend (second pass: sculpted upholstery).

Run in the live Blender through Blender MCP after z31_master_tools.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Measured from rm-es19-11 by projecting pixel picks through SOLVED_cam_rm11_cabin (single photo, 1 to 2 cm on the cushions):
  passenger cushion front edge y -1.215, X 0.206 to 0.586 at Z 0.43; quilt cross centre (0.397, -1.491)
  driver cushion front edge y -1.23, X -0.572 to -0.174; quilt cross centre (-0.377, -1.534); front quilt seam y -1.41
  emblems at (0.397, -1.753, 0.756) and (-0.375, -1.775, 0.777), taking each to lie on its seat's centre line
Recline: the two emblems give 28 to 35 deg depending on where the backrest is taken to meet the cushion; 31 deg is used.
No other photo of this car shows the backrests, so recline, backrest length and headrest height stay estimates.
Estimated: overall width 0.53 m, cushion thickness, bolster and wing depth, everything underneath.

Each seat hangs on SEAT_<side>_pivot (origin on the ground under the middle of the cushion's front edge, x right,
y forward, z up). The backrest and headrest hang on SEAT_<side>_back_pivot (x across, y out of the face, z up the back).
Each cushion is one surface: a height field over a grid that is denser at the seams, wrapped down to a closed base.
"""
import bpy, bmesh, math
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
COL = '15_SEATS'
RECLINE = 31.0
EMBLEM_UP = .355                                                           # emblem centre, metres up the back from the pivot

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


def plain(name, color, rough=.5, metal=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*color, 1)
    return m


def leather(name):
    """Black hide: fine pebble grain plus broad soft creases, with the creases also breaking up the gloss."""
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (.010, .010, .012, 1)
    p.inputs['Coat Weight'].default_value = .15
    tc = nt.nodes.new('ShaderNodeTexCoord')
    grain = nt.nodes.new('ShaderNodeTexVoronoi'); grain.feature = 'DISTANCE_TO_EDGE'; grain.inputs['Scale'].default_value = 380
    crease = nt.nodes.new('ShaderNodeTexNoise'); crease.inputs['Scale'].default_value = 9; crease.inputs['Detail'].default_value = 5
    crease.inputs['Distortion'].default_value = 1.6
    b1 = nt.nodes.new('ShaderNodeBump'); b1.inputs['Strength'].default_value = .25; b1.inputs['Distance'].default_value = .0004
    b2 = nt.nodes.new('ShaderNodeBump'); b2.inputs['Strength'].default_value = .30; b2.inputs['Distance'].default_value = .004
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = .3; mr.inputs['From Max'].default_value = .7
    mr.inputs['To Min'].default_value = .24; mr.inputs['To Max'].default_value = .40
    L = nt.links.new
    L(tc.outputs['Object'], grain.inputs['Vector']); L(tc.outputs['Object'], crease.inputs['Vector'])
    L(crease.outputs['Fac'], b2.inputs['Height']); L(grain.outputs['Distance'], b1.inputs['Height'])
    L(b2.outputs['Normal'], b1.inputs['Normal']); L(b1.outputs['Normal'], p.inputs['Normal'])
    L(crease.outputs['Fac'], mr.inputs['Value']); L(mr.outputs['Result'], p.inputs['Roughness'])
    m.diffuse_color = (.010, .010, .012, 1)
    return m


M = {
    'leather': leather('Z31 seat leather'),
    'plastic': plain('Z31 dash moulded plastic', (.020, .020, .021), .58),
    'chrome': plain('Z31 chrome', (.75, .75, .74), .08, 1.0),
    'gold': plain('Z31 seat emblem gold thread', (.62, .44, .14), .55),
    'thread': plain('Z31 seat stitching thread', (.045, .045, .05), .7),
}
BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
ss = lambda a, b, x: 0.0 if x <= a else 1.0 if x >= b else ((x - a) / (b - a)) ** 2 * (3 - 2 * (x - a) / (b - a))
groove = lambda d, w=.0045: math.exp(-(d / w) ** 2)


def mesh(name, verts, faces, m, parent, bevel=0.0, seg=3, subsurf=0, note=''):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = parent
    me.materials.append(M[m])
    o.color = M[m].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = s.render_levels = subsurf
    o['note'] = note
    return o


def pad(name, lo, hi, m, parent, r=.006, **kw):
    x0, y0, z0 = (min(p, q) for p, q in zip(lo, hi))
    x1, y1, z1 = (max(p, q) for p, q in zip(lo, hi))
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    return mesh(name, v, BOXF, m, parent, bevel=r, seg=4, **kw)


def lines(lo, hi, step, seams, scale=1.0):
    """Grid lines from lo to hi, with extra lines either side of each seam."""
    n = max(2, round((hi - lo) / step))
    out = {round(lo + (hi - lo) * i / n, 5) for i in range(n + 1)}
    for s in seams:
        out |= {round(s + d / scale, 5) for d in (-.012, -.006, -.0025, 0, .0025, .006, .012) if lo < s + d / scale < hi}
    out = sorted(out)
    keep = [out[0]]
    for v in out[1:]:
        if v - keep[-1] > .0019 / scale:
            keep.append(v)
    return keep


def upholster(name, us, vs, point, back, depth, parent, note=''):
    """One closed cushion: `point(u, v)` gives the face; the rim rolls over and runs `depth` along `back` to a flat cap."""
    back = Vector(back).normalized()
    nu, nv = len(us), len(vs)
    V = [Vector(point(u, v)) for v in vs for u in us]
    F = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]
    rim = [i for i in range(nu)] + [j * nu + nu - 1 for j in range(1, nv)] + [(nv - 1) * nu + i for i in range(nu - 2, -1, -1)] + [j * nu for j in range(nv - 2, 0, -1)]
    cen = sum(V, Vector()) / len(V)
    prev = rim
    for out, dep in ((.010, .012), (.014, .035), (.012, depth * .6), (.004, depth)):
        ring = []
        for k in rim:
            d = V[k] - cen
            d -= back * d.dot(back)
            base = V[k] - back * (V[k] - cen).dot(back) * 0 + d.normalized() * out
            ring.append(len(V))
            V.append(base + back * dep)
        n = len(rim)
        if dep == depth:                                                    # flatten the last ring so the cap is planar
            T = max(V[k].dot(back) for k in rim) + depth
            for r_ in ring:
                V[r_] += back * (T - V[r_].dot(back))
        F += [(prev[i], prev[(i + 1) % n], ring[(i + 1) % n], ring[i]) for i in range(n)]
        prev = ring
    F.append(tuple(prev))
    return mesh(name, V, F, 'leather', parent, subsurf=1, note=note)


def tube(name, pts, r, m, parent, seg=8):
    pts = [Vector(p) for p in pts]
    V, F = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))).normalized()
        b = t.cross(a)
        V += [p + (a * math.cos(2 * math.pi * k / seg) + b * math.sin(2 * math.pi * k / seg)) * r for k in range(seg)]
    F = [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for i in range(len(pts) - 1) for k in range(seg)]
    return mesh(name, V, F, m, parent)


def stitches(name, point, lift, seams, parent, m='thread', side=.0058, pitch=.0062, length=.0040, width=.0011):
    """Twin rows of stitches either side of each seam. seams: ((u0, v0), (u1, v1)) straight in the cushion's own (u, v)."""
    lift = Vector(lift)
    V, F = [], []
    for (u0, v0), (u1, v1) in seams:
        a, b = Vector((u0, v0)), Vector((u1, v1))
        L = (b - a).length
        t = (b - a) / L
        n = Vector((-t.y, t.x))
        for s in (-side, side):
            for k in range(int(L / pitch)):
                c = a + t * (k + .5) * pitch + n * s
                q = [c - t * length / 2 - n * width / 2, c + t * length / 2 - n * width / 2, c + t * length / 2 + n * width / 2, c - t * length / 2 + n * width / 2]
                i0 = len(V)
                V += [Vector(point(p.x, p.y)) + lift for p in q]
                F.append((i0, i0 + 1, i0 + 2, i0 + 3))
    return mesh(name, V, F, m, parent)


# ---------------------------------------------------------------- shapes
W = .265                                                                   # half width
QX, QY = .126, (-.165, -.290, -.415)                                       # quilt: side seams, and front / cross / rear seams


def cushion(x, y):
    ax = abs(x)
    inside = ss(.13, .118, ax) * ss(-.150, -.172, y) * ss(-.432, -.410, y)     # 1 on the quilted insert
    front = ss(-.185, -.150, y)                                                # 1 on the thigh panel
    h = .405 + .022 * front + .006 * front * (1 - (x / W) ** 2)
    h += (.040 * ss(.118, .200, ax) - .030 * ss(.225, W, ax)) * (1 - front)    # side bolsters behind the thigh panel
    h -= .020 * ss(.215, W, ax) * front
    h -= .030 * ss(.005, .040, y) + .012 * ss(-.47, -.50, y)                   # front roll, tuck under the backrest
    if inside > 0:
        cu = (ax / QX)
        cv = ((y - QY[1]) / (QY[0] - QY[1])) if y > QY[1] else ((QY[1] - y) / (QY[1] - QY[2]))
        pillow = max(0.0, math.sin(math.pi * min(1, max(0, cu))) * math.sin(math.pi * min(1, max(0, cv)))) ** .45
        h += inside * (.009 * pillow - .004)
    d = 1.0
    if QY[2] - .01 < y < QY[0] + .01:
        d = min(d, abs(ax - QX))                                               # side seams
    if QY[2] < y < QY[0]:
        d = min(d, ax)                                                         # centre seam
    if ax < QX + .01:
        d = min(d, *(abs(y - q) for q in QY))                                  # front, cross and rear seams
    return (x, y, h - .009 * groove(d))


def half_width(v):
    return .262 - .045 * ss(.34, .60, v)


BS = (.030, .300, .548)                                                    # backrest seams up the back: bottom, split, top


def backrest(u, v):
    hw = half_width(v)
    x = u * hw
    ax = abs(x)
    qx = QX * hw / .262
    centre = ss(qx + .007, qx - .006, ax)
    y = .030 + .012 * math.exp(-((v - .17) / .13) ** 2) * centre               # lumbar swell
    wing = (.058 - .034 * ss(.20, .58, v)) * ss(qx - .006, qx + .074, ax) - .040 * ss(hw - .045, hw, ax)
    y += wing
    y -= .035 * ss(.555, .60, v) + .020 * ss(.03, .0, v)
    if centre > 0 and BS[0] < v < BS[2]:
        cv = (v - BS[0]) / (BS[1] - BS[0]) if v < BS[1] else (v - BS[1]) / (BS[2] - BS[1])
        y += centre * .007 * max(0.0, math.sin(math.pi * min(1, ax / qx)) * math.sin(math.pi * cv)) ** .4
    d = min(abs(ax - qx) + (0 if BS[0] - .01 < v < BS[2] + .01 else 1), *(abs(v - q) + (0 if ax < qx + .01 else 1) for q in BS))
    return (x, y - .008 * groove(d), v)


HR = (.600, .770, .132)                                                    # headrest: bottom, top, half width


def headrest(u, v):
    x = u * HR[2]
    cu, cv = abs(u), abs((v - (HR[0] + HR[1]) / 2) / ((HR[1] - HR[0]) / 2))
    y = -.005 + .016 * (1 - cu ** 4) * (1 - cv ** 4)
    d = max(abs(x) - (HR[2] - .028), abs(v - (HR[0] + HR[1]) / 2) - ((HR[1] - HR[0]) / 2 - .026))      # stitched face panel outline
    return (x, y - .005 * groove(abs(d)), v)


def seat(tag, cx, yfront, out):
    """out = +1 when the door is on the +x side (passenger), -1 for the driver."""
    N = 'SEAT_%s_' % tag
    pv = bpy.data.objects.new(N + 'pivot', None)
    pv.empty_display_size = .05
    col.objects.link(pv); pv.parent = z.frame(); pv.location = (cx, yfront, 0)
    # ---- cushion
    xs = lines(-W, W, .022, (-QX, 0, QX))
    ys = lines(-.50, .04, .022, QY)
    upholster(N + 'cushion', xs, ys, cushion, (0, 0, -1), .135, pv,
              note='Front edge, height, quilt cross and front seam measured; width, thickness and bolster height estimated')
    cs = [((-QX, q), (QX, q)) for q in QY] + [((0, QY[2]), (0, QY[0]))]
    stitches(N + 'cushion_stitching', cushion, (0, 0, .0009), cs, pv)
    for i, sx in enumerate((-1, 1)):
        pts = [cushion(sx * QX, QY[2] - .06 + k * .012) for k in range(int((QY[0] - QY[2] + .06) / .012) + 1)]
        tube(N + 'cushion_piping_%d' % i, [(x, y, h + .0075) for x, y, h in pts], .0030, 'leather', pv)
    # ---- underneath: skirt, rails, recliner lever on the door side
    pad(N + 'skirt', (out * .246, -.47, .225), (out * .272, -.03, .300), 'plastic', pv, r=.008, note='Estimated')
    pad(N + 'recliner_lever', (out * .272, -.40, .250), (out * .284, -.24, .278), 'plastic', pv, r=.005, note='Estimated')
    for i, sx in enumerate((-1, 1)):
        pad(N + 'rail_%d' % i, (sx * .19, -.52, .212), (sx * .225, .02, .262), 'plastic', pv, r=.004)
    # ---- backrest, tilted
    bp = bpy.data.objects.new(N + 'back_pivot', None)
    bp.empty_display_size = .05
    col.objects.link(bp); bp.parent = pv
    bp.matrix_local = Matrix.Translation((0, -.359, .455)) @ Matrix.Rotation(math.radians(RECLINE), 4, 'X')
    bp['note'] = 'Backrest frame: x across, y out of the face towards the front, z up the back. Recline 28 to 35 deg from the emblems; 31 used.'
    us = lines(-1, 1, .085, (-QX / .262, QX / .262), scale=.262)
    vs = lines(0, .60, .024, BS)
    upholster(N + 'backrest', us, vs, backrest, (0, -1, 0), .125, bp, note='Emblem height measured; length, wing depth and shoulder taper estimated')
    bx = lambda u, v: backrest(u / half_width(v), v)
    qt = QX * half_width(BS[2]) / .262
    bs = [((-QX, q), (QX, q)) for q in BS[:2]] + [((-qt, BS[2]), (qt, BS[2]))]
    for sx in (-1, 1):
        bs += [((sx * QX, BS[0]), (sx * QX, .34)), ((sx * QX, .34), (sx * qt, BS[2]))]
    stitches(N + 'backrest_stitching', bx, (0, .0009, 0), bs, bp)
    # emblem: laurel wreath round a disc, as raised thread (stand-in for the embroidery)
    ey = bx(0, EMBLEM_UP)[1] + .0008
    V, F = [], []
    for k in range(30):
        a = 2 * math.pi * k / 30
        if abs(a - 1.5 * math.pi) < .25:
            continue                                                        # gap at the bottom of the wreath
        for r0, tilt in ((.026, .55), (.031, -.55)):
            c = Vector((r0 * math.cos(a), r0 * math.sin(a)))
            t = Vector((-math.sin(a + tilt), math.cos(a + tilt)))
            n = Vector((-t.y, t.x))
            q = [c - t * .0045, c + n * .0014, c + t * .0045, c - n * .0014]
            i0 = len(V)
            V += [(p.x, ey, EMBLEM_UP + p.y) for p in q]
            F.append((i0, i0 + 1, i0 + 2, i0 + 3))
    for r0, r1 in ((.0, .010), (.014, .0165), (.019, .0205)):
        n = 28
        i0 = len(V)
        V += [(r * math.cos(2 * math.pi * k / n), ey, EMBLEM_UP + r * math.sin(2 * math.pi * k / n)) for k in range(n) for r in (r0, r1)]
        F += [(i0 + 2 * k, i0 + 2 * k + 1, i0 + (2 * k + 3) % (2 * n), i0 + (2 * k + 2) % (2 * n)) for k in range(n)]
    mesh(N + 'emblem', V, F, 'gold', bp, note='Position measured (centre line assumed). Geometry is a stand-in for the embroidered anniversary emblem.')
    # ---- headrest on two posts
    for i, sx in enumerate((-1, 1)):
        V, F = [], []
        for k in range(12):
            a = 2 * math.pi * k / 12
            V += [(.006 * math.cos(a), .006 * math.sin(a), 0), (.006 * math.cos(a), .006 * math.sin(a), .10)]
        F = [(2 * k, (2 * k + 2) % 24, (2 * k + 3) % 24, 2 * k + 1) for k in range(12)]
        p = mesh(N + 'headrest_post_%d' % i, V, F, 'chrome', bp)
        p.location = (sx * .07, -.065, .55)
    hu = lines(-1, 1, .14, ((HR[2] - .028) / HR[2], -(HR[2] - .028) / HR[2]), scale=HR[2])
    hv = lines(HR[0], HR[1], .02, (HR[0] + .026, HR[1] - .026))
    upholster(N + 'headrest', hu, hv, headrest, (0, -1, 0), .115, bp, note='Size and height estimated')
    hx = lambda u, v: headrest(u / HR[2], v)
    a, b, c, d = -(HR[2] - .028), HR[2] - .028, HR[0] + .026, HR[1] - .026
    stitches(N + 'headrest_stitching', hx, (0, .0009, 0), [((a, c), (b, c)), ((b, c), (b, d)), ((b, d), (a, d)), ((a, d), (a, c))], bp, side=.0045)


seat('passenger', .397, -1.215, +1)
seat('driver', -.375, -1.235, -1)

for o in bpy.data.objects:
    if o.name.startswith('BLK_seat_'):
        o.hide_viewport = o.hide_render = True
bpy.ops.wm.save_mainfile()
print('seat objects:', len(col.objects), 'triangles:', sum(len(o.data.polygons) for o in col.objects if o.type == 'MESH') * 2)
