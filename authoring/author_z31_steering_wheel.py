"""Steering wheel for authoring/Z31-300ZX-master.blend (1984 Anniversary two-spoke audio/cruise wheel).

Run in the live Blender through Blender MCP after z31_master_tools.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Built in wheel-local coordinates on the empty WHEEL_pivot: x right, y up in the rim plane, z along the column
towards the driver, origin at the rim centre. The pivot sits on the solved wheel centre and axis
(authoring/z31_interior_hardpoints.json). Rim size is solved; hub, wing and switch sizes are read off
evidence/interior-research/mecum-1984-ae-wheel-controls.jpg and wc-08 using the rim as the scale, so treat them
as good to a few millimetres, not measured.
"""
import bpy, bmesh, json, math, os
import numpy as np
from mathutils import Matrix, Vector

z = bpy.app.driver_namespace['z31']
HP = json.load(open(os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json'), encoding='utf8'))
W = HP['steering_wheel']
R, TUBE = W['grip_centre_radius'], 0.0145
COL = '11_STEERING_WHEEL'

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

# ---------------------------------------------------------------- materials

def material(name, color, rough, metal=0.0, bump=None, coat=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in [n for n in nt.nodes if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL')]:
        nt.nodes.remove(n)
    p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    if 'Coat Weight' in p.inputs:
        p.inputs['Coat Weight'].default_value = coat
    if bump:
        kind, scale, strength, distance = bump
        tc = nt.nodes.new('ShaderNodeTexCoord')
        tex = nt.nodes.new('ShaderNodeTexVoronoi' if kind == 'leather' else 'ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        if kind == 'leather':
            tex.feature = 'DISTANCE_TO_EDGE'
        else:
            tex.inputs['Detail'].default_value = 4
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = strength
        b.inputs['Distance'].default_value = distance
        nt.links.new(tc.outputs['Object'], tex.inputs['Vector'])
        nt.links.new(tex.outputs['Distance' if kind == 'leather' else 'Fac'], b.inputs['Height'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
        if kind == 'leather':                                   # creases catch a little more light
            ramp = nt.nodes.new('ShaderNodeMapRange')
            ramp.inputs['From Max'].default_value = .08
            ramp.inputs['To Min'].default_value = rough + .12
            ramp.inputs['To Max'].default_value = rough
            nt.links.new(tex.outputs['Distance'], ramp.inputs['Value'])
            nt.links.new(ramp.outputs['Result'], p.inputs['Roughness'])
    m.diffuse_color = (*color, 1)
    return m


M = {
    'leather': material('Z31 wheel leather', (.012, .012, .013), .42, bump=('leather', 420, .35, .0004)),
    'pad': material('Z31 pad grained vinyl', (.014, .014, .015), .55, bump=('grain', 2600, .5, .00025)),
    'wing': material('Z31 wing satin grey', (.040, .040, .039), .46, metal=.10, bump=('grain', 5000, .12, .0001)),
    'shroud': material('Z31 column shroud', (.016, .016, .017), .62, bump=('grain', 2200, .4, .0002)),
    'button': material('Z31 switch cap', (.30, .30, .29), .32, metal=.35),
    'recess': material('Z31 switch recess', (.004, .004, .004), .7),
    'chrome': material('Z31 chrome', (.75, .75, .74), .08, metal=1.0),
    'gold': material('Z31 badge gold', (.80, .62, .28), .22, metal=1.0),
    'enamel': material('Z31 badge enamel', (.16, .012, .015), .12, coat=1.0),
    'print': material('Z31 legend print', (.72, .72, .70), .6),
    'thread': material('Z31 stitch thread', (.03, .03, .032), .8),
}

# ---------------------------------------------------------------- pivot

axis = Vector(W['axis']).normalized()
up = (Vector((0, 0, 1)) - axis * axis.z).normalized()
right = up.cross(axis)
old = bpy.data.objects.get('WHEEL_pivot')
if old:
    bpy.data.objects.remove(old, do_unlink=True)
pivot = bpy.data.objects.new('WHEEL_pivot', None)
pivot.empty_display_size = .05
col.objects.link(pivot)
pivot.parent = z.frame()
pivot.matrix_local = Matrix.Translation(Vector(W['centre'])) @ Matrix((right, up, axis)).transposed().to_4x4()
pivot['note'] = 'Rim centre and column axis from the photo solve. Rotate about local Z to steer. Column pitch %.1f deg is uncertain (12 to 24 deg across three cars).' % W['column_pitch_deg']


def obj(name, verts, faces, mat, bevel=0.0, seg=3, subsurf=0, smooth=True, note=''):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    col.objects.link(o)
    o.parent = pivot
    me.materials.append(M[mat])
    o.color = M[mat].diffuse_color
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL')
        b.width = bevel
        b.segments = seg
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(35)
        b.harden_normals = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF')
        s.levels = s.render_levels = subsurf
    o['note'] = note
    return o


def prism(name, front, back, mat, **kw):
    """front and back: four xyz corners each, same winding."""
    v = list(front) + list(back)
    f = [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, 4 + i, 4 + (i + 1) % 4, (i + 1) % 4) for i in range(4)]
    return obj(name, v, f, mat, **kw)


def slab(name, cx, cy, w, h, z0, z1, mat, tilt=0.0, **kw):
    """Axis-aligned block; tilt lowers the outer (away from x=0) edge of the front face."""
    s = 1 if cx >= 0 else -1
    xs = (cx - w / 2, cx + w / 2)
    def zf(x):
        return z1 - tilt * abs(x) if tilt else z1
    front = [(xs[0], cy - h / 2, zf(xs[0])), (xs[1], cy - h / 2, zf(xs[1])), (xs[1], cy + h / 2, zf(xs[1])), (xs[0], cy + h / 2, zf(xs[0]))]
    back = [(x, y, z0) for x, y, _ in front]
    return prism(name, front, back, mat, **kw)


def torus(name, major, minor, mat, seg=128, ring=20, squash=1.0, zoff=0.0, phase=0.0, **kw):
    v, f = [], []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        for j in range(ring):
            a = 2 * math.pi * j / ring + phase
            r = major + minor * math.cos(a)
            v.append((r * math.cos(t), r * math.sin(t), zoff + minor * squash * math.sin(a)))
    for i in range(seg):
        for j in range(ring):
            f.append((i * ring + j, ((i + 1) % seg) * ring + j, ((i + 1) % seg) * ring + (j + 1) % ring, i * ring + (j + 1) % ring))
    return obj(name, v, f, mat, **kw)


# ---------------------------------------------------------------- rim
torus('WHEEL_rim', R, TUBE, 'leather', squash=1.08, note='Solved radius; 29 mm leather grip, slightly deeper than wide')
# sewn seam along the inner face of the rim: a fine ridge plus individual stitches
torus('WHEEL_rim_seam', R - TUBE * .985, .0007, 'leather', seg=128, ring=6)
sv, sf = [], []
N = 150
for i in range(N):
    t = 2 * math.pi * i / N
    for k, dz in enumerate((-.0026, .0026)):
        c = Vector(((R - TUBE * .97) * math.cos(t), (R - TUBE * .97) * math.sin(t), dz))
        tang = Vector((-math.sin(t), math.cos(t), 0))
        zz = Vector((0, 0, 1))
        d = (tang * .0016 + zz * (.0016 if k == 0 else -.0016))
        rad = Vector((math.cos(t), math.sin(t), 0)) * .0005
        b = len(sv)
        sv += [c - d - rad, c + d - rad, c + d + rad * .2, c - d + rad * .2]
        sf.append((b, b + 1, b + 2, b + 3))
obj('WHEEL_rim_stitches', sv, sf, 'thread', smooth=False, note='150 cross stitches each side of the seam; count estimated')

# ---------------------------------------------------------------- hub pad and wings
PAD_T, PAD_B, Y_T, Y_B = .046, .060, .072, -.098          # half widths top/bottom, top and bottom edge
ZP = .014                                                  # pad face stands proud of the rim plane
prism('WHEEL_pad', [(-PAD_B, Y_B, ZP), (PAD_B, Y_B, ZP), (PAD_T, Y_T, ZP - .004), (-PAD_T, Y_T, ZP - .004)],
      [(-PAD_B - .004, Y_B - .004, -.03), (PAD_B + .004, Y_B - .004, -.03), (PAD_T + .004, Y_T + .004, -.03), (-PAD_T - .004, Y_T + .004, -.03)],
      'pad', bevel=.0045, seg=4, note='Horn pad, grained vinyl')
prism('WHEEL_pad_top_step', [(-PAD_T + .004, Y_T - .002, ZP - .012), (PAD_T - .004, Y_T - .002, ZP - .012), (PAD_T - .010, Y_T + .020, ZP - .020), (-PAD_T + .010, Y_T + .020, ZP - .020)],
      [(-PAD_T + .004, Y_T - .002, -.03), (PAD_T - .004, Y_T - .002, -.03), (PAD_T - .010, Y_T + .020, -.03), (-PAD_T + .010, Y_T + .020, -.03)],
      'pad', bevel=.003, seg=3, note='Stepped ridge above the pad')
WING = .040
for s, nm in ((-1, 'left'), (1, 'right')):
    xi_t, xi_b = s * (PAD_T + .0012), s * (PAD_B + .0012)
    xo_t, xo_b = s * (PAD_T + WING), s * (PAD_B + WING + .006)
    zi, zo = ZP - .003, ZP - .016
    front = [(xi_b, Y_B + .004, zi), (xo_b, Y_B + .010, zo), (xo_t, Y_T + .006, zo - .004), (xi_t, Y_T + .002, zi - .004)]
    back = [(x, y, -.034) for x, y, _ in front]
    if s < 0:
        front, back = front[::-1], back[::-1]
    prism('WHEEL_wing_' + nm, front, back, 'wing', bevel=.003, seg=3, note='Satin grey switch wing, face slopes away from the pad')

    # plane of the wing face, through its inner-bottom, outer-bottom and inner-top corners
    P0, P1, P3 = Vector((xi_b, Y_B + .004, zi)), Vector((xo_b, Y_B + .010, zo)), Vector((xi_t, Y_T + .002, zi - .004))
    wn = (P1 - P0).cross(P3 - P0).normalized()
    if wn.z < 0:
        wn = -wn

    def on_wing(x, y, lift=.0):
        """z of the wing face at a local point."""
        return P0.z - (wn.x * (x - P0.x) + wn.y * (y - P0.y)) / wn.z + lift

    def place(o, cx, cy, lift=0.0):
        """Sit an object built flat around its own origin onto the sloping wing face."""
        xa = (Vector((1, 0, 0)) - wn * wn.x).normalized()      # keep the part's x axis level, no roll
        o.rotation_euler = Matrix((xa, wn.cross(xa), wn)).transposed().to_euler()
        o.location = Vector((cx, cy, on_wing(cx, cy))) + wn * lift
        return o

    def switch(name, cx, cy, w, h, split=False):
        place(slab('WHEEL_sw_%s_recess' % name, 0, 0, w + .003, h + .003, -.004, .0004, 'recess', bevel=.0006, seg=2), cx, cy)
        parts = [(-w / 4, w / 2 - .0012), (w / 4, w / 2 - .0012)] if split else [(0, w)]
        for i, (px, pw) in enumerate(parts):
            place(slab('WHEEL_sw_%s_%d' % (name, i), px, 0, pw, h, -.003, .0024, 'button', bevel=.0009, seg=3), cx, cy)

    def legend(text, cx, cy, size=.0040):
        cu = bpy.data.curves.new('WHEEL_legend_' + text, 'FONT')
        cu.body = text
        cu.size = size
        cu.align_x = 'CENTER'
        cu.extrude = .00008
        o = bpy.data.objects.new('WHEEL_legend_' + text.replace('/', '_').replace(' ', '_'), cu)
        col.objects.link(o)
        o.parent = pivot
        place(o, cx, cy, .0004)
        cu.materials.append(M['print'])
        o.color = M['print'].diffuse_color
        return o

    cxw = lambda y, f=.5: s * (PAD_T + (PAD_B - PAD_T) * (Y_T - y) / (Y_T - Y_B) + WING * f)
    if s < 0:
        for name, y, text in (('sw_play', -.010, 'SW  PLAY'), ('fmam_scan', -.046, 'FM/AM SCAN')):
            switch(name, cxw(y), y, .023, .018, split=True)
            legend(text, cxw(y), y + .0125, .0034)
        switch('volume', cxw(-.081), -.081, .021, .017)
        legend('VOLUME', cxw(-.081), -.081 + .012, .0034)
    else:
        for name, y in (('RESUME', .024), ('ACCEL', -.012), ('SET', -.048)):
            switch(name.lower(), cxw(y), y, .024, .017)
            legend(name, cxw(y), y + .012, .0036)

# ---------------------------------------------------------------- badge
BY = -.018
slab('WHEEL_badge_frame', 0, BY, .030, .038, ZP - .002, ZP + .0016, 'chrome', bevel=.0012, seg=3, note='Badge sits about 2 cm below the rim centre (measured in rm-es19-11)')
slab('WHEEL_badge_gold', 0, BY, .026, .034, ZP - .001, ZP + .0019, 'gold', bevel=.0006, seg=2)
slab('WHEEL_badge_enamel', 0, BY, .019, .026, ZP - .001, ZP + .0023, 'enamel', bevel=.0008, seg=3)
cu = bpy.data.curves.new('WHEEL_badge_Z', 'FONT')
cu.body = 'Z'
cu.size = .019
cu.align_x = 'CENTER'
cu.extrude = .0004
cu.bevel_depth = .00012
zo_ = bpy.data.objects.new('WHEEL_badge_Z', cu)
col.objects.link(zo_)
zo_.parent = pivot
zo_.location = (0, BY - .0066, ZP + .0024)
zo_.scale = (1.25, 1, 1)
cu.materials.append(M['gold'])
zo_.color = M['gold'].diffuse_color

# ---------------------------------------------------------------- spokes, hub body, column shroud
for s, nm in ((-1, 'left'), (1, 'right')):
    ang = math.radians(-28)
    d = Vector((s * math.cos(ang), math.sin(ang), 0))
    n = Vector((-d.y, d.x, 0)) * s
    rings = []
    # the spokes leave from under the lower outer corners of the wings and sit behind the switch faces
    for t, wdt, thk, zc in ((.060, .090, .024, -.034), (.100, .078, .024, -.026), (.140, .060, .022, -.012), (R - .004, .046, .020, -.001)):
        c = d * t + Vector((0, -.020 * (1 - t / R), zc))
        rings.append([c - n * wdt / 2 + Vector((0, 0, thk / 2)), c + n * wdt / 2 + Vector((0, 0, thk / 2)),
                      c + n * wdt / 2 - Vector((0, 0, thk / 2)), c - n * wdt / 2 - Vector((0, 0, thk / 2))])
    v = [p for r in rings for p in r]
    f = [(j * 4 + i, j * 4 + (i + 1) % 4, (j + 1) * 4 + (i + 1) % 4, (j + 1) * 4 + i) for j in range(3) for i in range(4)] + [(3, 2, 1, 0), (12, 13, 14, 15)]
    obj('WHEEL_spoke_' + nm, v, f, 'leather', bevel=.007, seg=4, subsurf=1, note='Leather-wrapped spoke, about 33 deg below horizontal; angle and section estimated')
prism('WHEEL_hub_body', [(-.085, -.088, -.036), (.085, -.088, -.036), (.070, .066, -.036), (-.070, .066, -.036)],
      [(-.050, -.060, -.085), (.050, -.060, -.085), (.045, .050, -.085), (-.045, .050, -.085)], 'shroud', bevel=.008, seg=4, note='Hub moulding behind the pad; estimated')
prism('WHEEL_column_shroud', [(-.058, -.075, -.085), (.058, -.075, -.085), (.052, .048, -.085), (-.052, .048, -.085)],
      [(-.062, -.085, -.26), (.062, -.085, -.26), (.056, .050, -.26), (-.056, .050, -.26)], 'shroud', bevel=.012, seg=4, note='Column shroud; estimated')
bpy.ops.wm.save_mainfile()
print('wheel objects:', len(col.objects), '| triangles:', sum(len(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh().loop_triangles) if False else 0 for o in col.objects))
