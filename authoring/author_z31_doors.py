"""Door cards for authoring/Z31-300ZX-master.blend.

Run in the live Blender through Blender MCP after z31_master_tools.py, the dash script and the seat script (materials):
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Passenger door, from rm-es19-11. Solved in three photos (z31_interior_hardpoints.json): handle bezel corners, strap cap and
strap foot, the two window switches. Measured by projecting picks through SOLVED_cam_rm11_cabin onto the door plane
(X 0.715) or the armrest edge (X 0.645):
  chrome strip level at Z 0.57 from y -1.10 rearwards, rising to Z 0.62 at y -0.944
  gathered band between Z 0.575 and 0.685, y -1.15 to about -1.70
  pocket top edge from (y -0.99, Z 0.52) to (y -1.42, Z 0.45); red lamp at (y -1.484, Z 0.433)
Estimated: door outline (from the blockout), sill height, rear end of everything, panel thicknesses, lower edge.
The driver's door is a mirror image: no photo in the pack shows it (the cabin shots were taken through it).
"""
import bpy, bmesh, json, math, os
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
HP = json.load(open(os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json'), encoding='utf8'))
P = {k: Vector(v) for k, v in HP['points'].items()}
COL = '16_DOORS'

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


def mat(name, color, rough=.5, metal=0.0, emit=0.0, grain=None, bump=.4, dist=.0004):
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
    if grain:
        tc = nt.nodes.new('ShaderNodeTexCoord'); tex = nt.nodes.new('ShaderNodeTexNoise'); b = nt.nodes.new('ShaderNodeBump')
        tex.inputs['Scale'].default_value = grain; tex.inputs['Detail'].default_value = 6
        b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = dist
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector']); nt.links.new(tex.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    m.diffuse_color = (*color, 1)
    return m


M = {
    'vinyl': mat('Z31 dash padded vinyl', (.018, .018, .019), .52),
    'plastic': mat('Z31 dash moulded plastic', (.020, .020, .021), .58),
    'leather': mat('Z31 seat leather', (.010, .010, .012), .32),
    'gloss': mat('Z31 switch face gloss black', (.006, .006, .007), .2),
    'chrome': mat('Z31 chrome', (.75, .75, .74), .08, 1.0),
    'wood': mat('Z31 stack trim dark burl', (.035, .018, .010), .25),
    'black': mat('Z31 dash recess black', (.004, .004, .004), .7),
    'gather': mat('Z31 door gathered trim', (.012, .012, .013), .46, grain=700, bump=.25),
    'carpet': mat('Z31 door carpet', (.008, .008, .009), .95, grain=4500, bump=1.0, dist=.0012),
    'lamp': mat('Z31 door courtesy lamp', (.75, .03, .03), .25, emit=.25),
}
BOXF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
lerp = lambda a, b, t: a + (b - a) * t


def mesh(name, verts, faces, m, bevel=0.0, seg=3, subsurf=0, note=''):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = z.frame()
    me.materials.append(M[m])
    o.color = M[m].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = s.render_levels = subsurf
    o['note'] = note
    return o


def door(tag, s):
    """s = +1 passenger (door on the +x side), -1 driver (mirror)."""
    N = 'DOOR_%s_' % tag
    X = lambda v: [(s * x, y, zz) for x, y, zz in v]

    def box(name, lo, hi, m, **kw):
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        return mesh(N + name, X([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]), BOXF, m, **kw)

    def loft(name, stations, m, **kw):
        """stations: list of cross-sections (same point count) -> closed solid."""
        n = len(stations[0])
        v = [p for st in stations for p in st]
        f = [(a * n + i, a * n + (i + 1) % n, (a + 1) * n + (i + 1) % n, (a + 1) * n + i) for a in range(len(stations) - 1) for i in range(n)]
        f += [tuple(range(n)), tuple(range((len(stations) - 1) * n, len(stations) * n))]
        return mesh(N + name, X(v), f, m, **kw)

    Y0, Y1, ZB = -0.870, -1.860, .300                                        # front edge, rear edge, lower edge (estimates)
    sill = lambda y: lerp(.831, .857, (y - Y0) / (Y1 - Y0))                  # beltline hard points
    # ---- backing panel and lower carpet
    mesh(N + 'panel', X([(.716, Y0, ZB), (.736, Y0, ZB), (.736, Y1, ZB), (.716, Y1, ZB), (.716, Y0, sill(Y0)), (.736, Y0, sill(Y0)), (.736, Y1, sill(Y1)), (.716, Y1, sill(Y1))]),
         BOXF, 'plastic', bevel=.004, note='Outline from the blockout; estimated')
    box('lower_carpet', (.706, Y1 + .03, ZB + .012), (.718, Y0 - .03, .525), 'carpet', bevel=.004, note='Lower section; extent estimated')
    # ---- top pad
    box('upper_panel', (.708, Y1 + .012, .686), (.718, Y0 - .012, .762), 'vinyl', bevel=.003, note='Flat band carrying the handle bezel, between the gathered trim and the sill pad')
    loft('top_pad', [[(.716, y, .757), (.699, y, .760), (.690, y, .776), (.690, y, sill(y) - .02), (.702, y, sill(y) - .002), (.716, y, sill(y))] for y in (Y0 - .012, -1.2, -1.5, Y1 + .012)],
         'vinyl', bevel=.008, seg=4, note='Lower edge measured (Z 0.685 to 0.69); sill height from the beltline hard points')
    # ---- gathered band: vertical pleats
    ys = [-1.135 - i * .003 for i in range(int(.585 / .003) + 1)]
    zs = [.574 + j * .0115 for j in range(11)]
    gv = []
    for zz in zs:
        for y in ys:
            ph = 2 * math.pi * y / .021 + 1.3 * math.sin(zz * 55 + y * 9) + .8 * math.sin(y * 37)
            edge = min(1.0, (zz - zs[0]) / .012, (zs[-1] - zz) / .012) if zs[0] < zz < zs[-1] else 0.0
            gv.append((.711 - .0065 * edge * (.5 + .5 * math.sin(ph)), y, zz))
    nu = len(ys)
    gf = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(len(zs) - 1) for i in range(nu - 1)]
    mesh(N + 'gathered_band', X(gv), gf, 'gather', note='Band edges measured; pleat pitch (21 mm) read off the photo')
    box('band_back', (.712, ys[-1] - .01, .570), (.717, ys[0] + .19, .692), 'vinyl')
    # ---- handle bezel (solved corners)
    b = [P['door_bezel_' + k] for k in ('TL', 'TR', 'BR', 'BL')]
    by0, by1 = min(p.y for p in b), max(p.y for p in b)
    bz0, bz1 = min(p.z for p in b), max(p.z for p in b)
    box('handle_bezel', (.700, by0 - .004, bz0 - .004), (.718, by1 + .004, bz1 + .004), 'gloss', bevel=.003, note='Solved corners')
    box('handle_recess', (.6995, by0 + .004, bz0 + .004), (.704, by1 - .004, bz1 - .004), 'black')
    box('handle_lever', (.694, by0 + .030, bz0 + .012), (.701, by1 - .010, bz1 - .012), 'chrome', bevel=.003, note='Lever shape estimated')
    box('handle_lock', (.695, by0 + .008, bz0 + .014), (.701, by0 + .024, bz1 - .014), 'chrome', bevel=.002)
    # ---- armrest with chrome strip along its inner edge
    top = lambda y: .578 + .047 * min(1.0, max(0.0, (y + 1.103) / (-0.944 + 1.103)))      # measured: level, then rising forward of y -1.10
    AY = (-0.940, -1.000, -1.050, -1.103, -1.300, -1.550, -1.780)
    loft('armrest', [[(.718, y, top(y) + .006), (.660, y, top(y) + .004), (.648, y, top(y) - .004), (.648, y, top(y) - .020), (.662, y, top(y) - .052), (.718, y, top(y) - .085)] for y in AY],
         'leather', bevel=.007, seg=4, note='Inner edge and height measured; depth below estimated')
    loft('armrest_chrome_strip', [[(.6485, y, top(y) - .0075), (.6455, y, top(y) - .0075), (.6455, y, top(y) - .0135), (.6485, y, top(y) - .0135)] for y in AY], 'chrome', note='Measured')
    s0, s1 = P['door_switch_front'], P['door_switch_rear']
    wy0, wy1 = s1.y - .026, s0.y + .024
    mesh(N + 'switch_panel', X([(.654, wy0, top(wy0) + .0035), (.706, wy0, top(wy0) + .0035), (.706, wy1, top(wy1) + .0035), (.654, wy1, top(wy1) + .0035),
                                (.654, wy0, top(wy0) + .0065), (.706, wy0, top(wy0) + .0065), (.706, wy1, top(wy1) + .0065), (.654, wy1, top(wy1) + .0065)]), BOXF, 'wood', bevel=.001,
         note='Wood plate round the two window switches')
    for i, sw in enumerate((s0, s1)):
        zt = top(sw.y) + .0065
        box('switch_%d_bezel' % i, (.664, sw.y - .014, zt - .001), (.696, sw.y + .014, zt + .0012), 'black')
        box('switch_%d' % i, (.668, sw.y - .010, zt), (.692, sw.y + .010, zt + .006), 'gloss', bevel=.002, note='Solved position')
    # ---- pull strap (solved ends)
    a, c = P['door_strap_cap'], P['door_strap_bottom']
    a, c = Vector((.690, a.y, a.z)), Vector((.694, c.y, c.z))
    t = (c - a).normalized()
    n = Vector((1, 0, 0))
    w = t.cross(n).normalized()
    sv = []
    for k, off in ((-0.01, 0), (0, -.016), (.5, -.022), (1, -.016), (1.01, 0)):
        pnt = a + (c - a) * k + n * off
        sv.append([tuple(pnt + w * .014 + n * .006), tuple(pnt + w * .014 - n * .006), tuple(pnt - w * .014 - n * .006), tuple(pnt - w * .014 + n * .006)])
    loft('pull_strap', sv, 'leather', bevel=.004, note='Ends solved; standoff and section estimated')
    for nm, pnt in (('cap', a), ('foot', c)):
        box('pull_strap_' + nm, (.700, pnt.y - .020, pnt.z - .020), (.716, pnt.y + .020, pnt.z + .020), 'plastic', bevel=.005)
    # ---- map pocket and courtesy lamp
    mesh(N + 'pocket', X([(.704, -1.430, .345), (.704, -0.985, .345), (.704, -0.985, .522), (.704, -1.430, .452),
                          (.690, -1.420, .352), (.690, -0.995, .352), (.690, -0.995, .508), (.690, -1.420, .442)]), [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)],
         'vinyl', bevel=.006, note='Top edge measured; lower edge estimated')
    box('lamp_bezel', (.700, -1.520, .412), (.708, -1.448, .454), 'black', bevel=.003)
    box('lamp_lens', (.696, -1.515, .416), (.704, -1.453, .450), 'lamp', bevel=.003, note='Centre measured')


door('passenger', +1)
door('driver', -1)
for n_ in ('BLK_door_passenger_trim', 'BLK_door_handle_bezel', 'BLK_door_armrest'):
    o = bpy.data.objects.get(n_)
    if o:
        o.hide_viewport = o.hide_render = True
bpy.ops.wm.save_mainfile()
print('door objects:', len(col.objects))
