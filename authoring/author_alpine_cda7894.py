"""Alpine CDA-7894 head unit and Z31 dash kit, authored in Blender.

An alternate to the factory Z31 stereo. Proportions are estimated from front photos of a
CDA-7894 (DIN nose about 180 x 52 mm); not measured. Printed legends and the VFD are drawn
at runtime (src/z31/alpineDeck.js) from the front-projected UVs exported here.

Run either way:
  blender --background --factory-startup --python authoring/author_alpine_cda7894.py -- PROJECT_ROOT
  or exec in a live Blender with PROJECT_ROOT defined (the blender-mcp add-on socket).

Coordinates are the Z31 center-stack group's local frame (web: X right, Y up, +Z toward the
driver). The blend uses X,-Z,Y like author_driver_geometry.py.
"""
import bpy, bmesh, math, json, sys, pathlib

ROOT = pathlib.Path(globals().get('PROJECT_ROOT') or sys.argv[sys.argv.index('--') + 1])
MM = .001
NW, NH = 180.0, 52.0                 # detachable nose, mm
CX, CY = 0.0, -.060                  # nose center in stack-local meters
Z_KIT, Z_SLEEVE, Z_FACE = .021, .0245, .0345
NOSE_BACK = Z_FACE - .016
KNOB_U, KNOB_V = 55.0, 27.0
DISPLAY = (82.5, 9.25, 162.5, 30.75)  # VFD window, mm (u0, v0, u1, v1)
RELEASE = (2.4, 11.0, 8.0, 28.6)      # tall detach-release key at the left end
LEAN = .25                            # forward-slash lean of the top-row keys, TITLE, MUTE and F

def B(p):
    x, y, z = p
    return (x, -z, y)

def xy(u, v):
    return (CX + (u - NW / 2) * MM, CY - (v - NH / 2) * MM)

# ---- scene ---------------------------------------------------------------------------------
SCENE = 'Alpine CDA-7894'
scene = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
for obj in list(scene.collection.all_objects):
    bpy.data.objects.remove(obj, do_unlink=True)
for coll in list(scene.collection.children):
    bpy.data.collections.remove(coll)
for m in list(bpy.data.meshes):
    if m.users == 0:
        bpy.data.meshes.remove(m)
scene.unit_settings.system = 'METRIC'
coll = bpy.data.collections.new('Alpine CDA-7894 parts')
cutters = bpy.data.collections.new('Alpine cutters')
scene.collection.children.link(coll)
scene.collection.children.link(cutters)
objects = []

def finish(obj, mat, parent, uv, action=None):
    obj['runtime_material'] = mat
    obj['runtime_parent'] = parent
    obj['uv_mode'] = uv
    if action:
        obj['action'] = action
    objects.append(obj)
    return obj

def to_object(name, bm, collection, recalc=True):
    # Closed solids get outward normals; open sheets keep their authored winding.
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for f in me.polygons:
        f.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    collection.objects.link(obj)
    return obj

def rr(u0, v0, u1, v1, r, seg=8):
    """Rounded rectangle outline in stack-local XY, counter-clockwise seen from the driver."""
    (x0, y1), (x1, y0) = xy(u0, v0), xy(u1, v1)
    r *= MM
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def prism_bm(pts, z0, z1):
    bm = bmesh.new()
    back = [bm.verts.new(B((x, y, z0))) for x, y in pts]
    front = [bm.verts.new(B((x, y, z1))) for x, y in pts]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((back[i], back[j], front[j], front[i]))
    return bm

def prism(name, pts, z0, z1, mat, parent, uv='print', bevel=(.5, 3), angle=30, action=None, profile=.5):
    obj = to_object(name, prism_bm(pts, z0, z1), coll)
    if bevel:
        bevel_mod(obj, bevel, angle, profile)
    return finish(obj, mat, parent, uv, action)

def bevel_mod(obj, bevel, angle=30, profile=.5):
    m = obj.modifiers.new('Bevel', 'BEVEL')
    m.width = bevel[0] * MM
    m.segments = bevel[1]
    m.profile = profile
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    m.harden_normals = True
    m.miter_outer = 'MITER_ARC'
    # Bevel runs after any boolean cuts.
    obj.modifiers.move(len(obj.modifiers) - 1, len(obj.modifiers) - 1)

def fillet(corners, seg=6):
    """Outline in nose mm (u right, v down) from [(u, v, r)] corners, each rounded with radius r.
    Works on convex and concave corners; a radius shrinks to fit short neighbouring edges."""
    out, n = [], len(corners)
    for i, (u, v, r) in enumerate(corners):
        au, av, _ = corners[i - 1]
        cu, cv, _ = corners[(i + 1) % n]
        l1, l2 = math.hypot(au - u, av - v), math.hypot(cu - u, cv - v)
        if r <= 0 or l1 < 1e-6 or l2 < 1e-6:
            out.append((u, v))
            continue
        d1, d2 = ((au - u) / l1, (av - v) / l1), ((cu - u) / l2, (cv - v) / l2)
        ang = math.acos(max(-1.0, min(1.0, d1[0] * d2[0] + d1[1] * d2[1])))
        if ang > math.pi - 1e-3:
            out.append((u, v))
            continue
        t = min(r / math.tan(ang / 2), .49 * min(l1, l2))
        re = t * math.tan(ang / 2)
        bx, by = d1[0] + d2[0], d1[1] + d2[1]
        bl = math.hypot(bx, by)
        h = re / math.sin(ang / 2)
        ox, oy = u + bx / bl * h, v + by / bl * h
        a0 = math.atan2(v + d1[1] * t - oy, u + d1[0] * t - ox)
        a1 = math.atan2(v + d2[1] * t - oy, u + d2[0] * t - ox)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        out.extend((ox + re * math.cos(a0 + da * k / seg), oy + re * math.sin(a0 + da * k / seg)) for k in range(seg + 1))
    clean = []
    for p in out:
        if not clean or math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 1e-3:
            clean.append(p)
    if math.hypot(clean[0][0] - clean[-1][0], clean[0][1] - clean[-1][1]) < 1e-3:
        clean.pop()
    return clean

def outline_xy(uv):
    """Nose mm outline -> stack-local XY, counter-clockwise seen from the driver."""
    pts = [xy(u, v) for u, v in uv]
    area = sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))
    return pts[::-1] if area > 0 else pts

def rect(u0, v0, u1, v1, r, grow=0.0):
    """Rectangle corners; r is one radius or (top-left, top-right, bottom-right, bottom-left)."""
    a, b, c, d = r if isinstance(r, (tuple, list)) else (r,) * 4
    g = grow
    return [(u0 - g, v0 - g, a + g), (u1 + g, v0 - g, b + g), (u1 + g, v1 + g, c + g), (u0 - g, v1 + g, d + g)]

def para(u0, v0, u1, v1, r, lean=LEAN):
    """Forward-slash parallelogram: the top edge sits (v1 - v0) * lean further right than the bottom."""
    s = (v1 - v0) * lean
    return [(u0 + s, v0, r), (u1 + s, v0, r), (u1, v1, r), (u0, v1, r)]

def arc(c, r, a0, a1, n, rad=0.0):
    """Points on a circle around c (nose mm); degrees with 0 = +u and 90 = down the face."""
    return [(c[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), c[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)), rad) for i in range(n + 1)]

def circle(c, r, n=96):
    return [(c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]

def shape(name, corners, z0, z1, mat, parent, seg=6, **kw):
    uv = fillet(corners, seg)
    obj = prism(name, outline_xy(uv), z0, z1, mat, parent, **kw)
    obj['outline'] = json.dumps([[round(u, 2), round(v, 2)] for u, v in uv])
    return obj

def cutter(name, pts, z0, z1):
    obj = to_object(name, prism_bm(pts, z0, z1), cutters)
    obj.display_type = 'WIRE'
    obj.hide_render = True
    return obj

def cut(obj, cutter_obj, op='DIFFERENCE'):
    m = obj.modifiers.new(('Join ' if op == 'UNION' else 'Cut ') + cutter_obj.name, 'BOOLEAN')
    m.operation = op
    m.solver = 'EXACT'
    m.object = cutter_obj
    # Keep booleans ahead of the bevel.
    bevel = obj.modifiers.get('Bevel')
    if bevel:
        obj.modifiers.move(obj.modifiers.find(bevel.name), len(obj.modifiers) - 1)

def lathe(name, profile, center, mat, parent, uv='print', segments=96, closed=False, knurl=None):
    """Spin an (r mm, z m) profile about the stack-local Z axis through `center` (x, y)."""
    cx, cy = center
    bm = bmesh.new()
    apex = profile[-1] if profile[-1][0] == 0 else None
    ringed = profile[:-1] if apex else profile
    rings = []
    for k in range(segments):
        a = 2 * math.pi * k / segments
        ring = []
        for i, (r, z) in enumerate(ringed):
            rr_ = r
            if knurl and knurl[0] <= i <= knurl[1]:
                # 40 flat-topped ridges: a grip you can see, not a smooth cylinder.
                rr_ = r - .22 * (1 - abs(math.cos(20 * a)) ** .35)
            ring.append(bm.verts.new(B((cx + rr_ * MM * math.cos(a), cy + rr_ * MM * math.sin(a), z))))
        rings.append(ring)
    n = len(ringed)
    for k in range(segments):
        a, b = rings[k], rings[(k + 1) % segments]
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    if apex:
        top = bm.verts.new(B((cx, cy, apex[1])))
        for k in range(segments):
            bm.faces.new((rings[k][-1], rings[(k + 1) % segments][-1], top))
    if not closed:
        bm.faces.new([ring[0] for ring in reversed(rings)])
    obj = to_object(name, bm, coll)
    return finish(obj, mat, parent, uv)

ku, kv = KNOB_U, KNOB_V
KNOB = xy(ku, kv)

# ---- Z31 dash kit: filler plate with a DIN opening and a lower storage pocket --------------
kit = prism('kit_plate', rr(-37, -19.5, 217, 123.5, 6, 10), .009, Z_KIT, 'alpineKit', 'kit', 'metric', bevel=(1.1, 3), angle=40)
cut(kit, cutter('cut_kit_din', rr(-4.3, -3.3, NW + 4.3, NH + 3.3, 4.4), .0, .03))
KIT_POCKET = (0, 64.0, NW, 110.0)  # mm in nose space: 180 x 46 mm below the radio
cut(kit, cutter('cut_kit_pocket', rr(*KIT_POCKET, 4), .0, .03))
liner = prism('kit_pocket_liner', rr(KIT_POCKET[0] - 1, KIT_POCKET[1] - 1, KIT_POCKET[2] + 1, KIT_POCKET[3] + 1, 5), -.029, Z_KIT - .0006, 'alpineKitInner', 'kit', 'metric', bevel=None)
cut(liner, cutter('cut_pocket_inside', rr(*KIT_POCKET, 4), -.027, .03))
# Ribbed rubber mat on the pocket floor (its lowest wall in the sloped stack).
for n in range(12):
    u = 8 + n * 14.9
    prism(f'kit_mat_rib_{n}', rr(u, KIT_POCKET[3] - 1.6, u + 9, KIT_POCKET[3], .5, 2), -.025, Z_KIT - .004, 'alpineRubberMat', 'kit', 'metric', bevel=None)

# ---- DIN sleeve trim ring and the chassis face behind the nose --------------------------------
sleeve = prism('sleeve_trim', rr(-4, -3, NW + 4, NH + 3, 4.2), Z_KIT - .003, Z_SLEEVE, 'alpineFrame', 'unit', 'metric', bevel=(.9, 3), angle=35)
cut(sleeve, cutter('cut_sleeve', rr(-.6, -.6, NW + .6, NH + .6, 3.6), .0, .04))
chassis = prism('chassis_face', rr(-1.5, -1.5, NW + 1.5, NH + 1.5, 3.5), .006, NOSE_BACK - .001, 'alpineFrame', 'unit', 'metric', bevel=(.3, 2))
cut(chassis, cutter('cut_cd_slot', rr(32, 21.5, 148, 25, 1.4), NOSE_BACK - .007, .04))

# ---- Detachable nose -------------------------------------------------------------------------
F = Z_FACE
K = (KNOB_U, KNOB_V)                 # encoder centre in nose mm
nose = prism('nose_body', rr(0, 0, NW, NH, 3.4, 10), NOSE_BACK, F, 'alpineBody', 'nose', bevel=(.7, 3), angle=30)
# Lower-left chin steps back 1.8 mm under the bass engine / MX / T.CORR / CENTER / TITLE row.
# Its right end leans like TITLE, MUTE and F.
cut(nose, cutter('cut_chin', outline_xy(fillet([(-6, 41.0, 0), (61.8, 41.0, 1.2), (59.4, 57.5, 0), (-6, 57.5, 0)])), F - .0018, F + .01))
# Slot along the top edge for the TUNE, play/pause and DISP keys.
cut(nose, cutter('cut_top_channel', outline_xy(fillet([(5.4, 3.0, 1.0), (46.6, 3.0, 1.0), (45.1, 9.0, 1.0), (3.9, 9.0, 1.0)])), F - .0006, F + .01))
# Pocket for the 2x2 translucent keys; it steps in under BAND where the knob ring comes close.
POCKET = [(10.3, 10.6, 3.2), (41.4, 10.6, 3.2), (41.4, 23.5, 1.6), (38.4, 23.5, .6), (38.4, 36.8, 3.2), (10.3, 36.8, 3.2)]
pocket_cut = cutter('cut_cluster', outline_xy(fillet(POCKET)), F - .0013, F + .01)
cut(nose, pocket_cut)
# VFD window recess; the smoked glass sits in it.
d0, d1, d2, d3 = DISPLAY
display_cut = cutter('cut_display', rr(d0 - .9, d1 - .9, d2 + .9, d3 + .9, 1.5), F - .0009, F + .01)
cut(nose, display_cut)
# Well around the rotary encoder.
well_cut = cutter('cut_knob_well', outline_xy(circle(K, 13.0, 96)), F - .0011, F + .01)
cut(nose, well_cut)

# Raised glossy bezel shared by the key cluster and the encoder: a rounded block joined to a ring.
bezel = shape('bezel', rect(8.6, 9.3, 47.0, 38.6, (3.2, 7.0, 3.0, 3.2)), F - .0025, F + .0016, 'alpineBezel', 'nose', uv='metric', bevel=(.6, 3), angle=30)
cut(bezel, cutter('join_bezel_ring', outline_xy(circle(K, 16.0, 96)), F - .0025, F + .0016), 'UNION')
cut(bezel, pocket_cut)
cut(bezel, well_cut)

# Large smoked window over the display area; its left edge curves round the encoder.
LENS_R, LENS_BOTTOM = 16.8, 38.6
a_bottom = math.degrees(math.asin((LENS_BOTTOM - K[1]) / LENS_R))
lens_pts = [(52.4, 2.4, 1.0), (164.6, 2.4, 1.6), (164.6, LENS_BOTTOM, 1.6)] + arc(K, LENS_R, a_bottom, -98, 40)
lens_pts[3] = (*lens_pts[3][:2], .6)
lens = shape('display_lens', lens_pts, F - .0003, F + .0005, 'alpineLens', 'nose', bevel=(.3, 2), angle=30)
cut(lens, display_cut)

# Tall detach-release key at the left end (printed with its triangle; not a game control).
shape('release_key', rect(*RELEASE, 2.2), F - .0003, F + .0010, 'alpineRubber', 'nose', bevel=(.6, 3), angle=25, profile=.62)

# Display: emissive VFD plane under smoked glass.
bm = bmesh.new()
quad = [bm.verts.new(B((*xy(u, v), Z_FACE - .00075))) for u, v in ((d0, d3), (d2, d3), (d2, d1), (d0, d1))]
bm.faces.new(quad)
finish(to_object('display_screen', bm, coll, recalc=False), 'alpineDisplay', 'nose', 'screen')
prism('display_glass', rr(d0 - .4, d1 - .4, d2 + .4, d3 + .4, 1.1), Z_FACE - .0006, Z_FACE - .00008, 'alpineGlass', 'nose', bevel=(.25, 2))

# Rotary encoder: knurled chrome skirt, spun cap, green light-pipe ring in the well floor.
S = 11.0 / 10.25  # 22 mm skirt, scaled from the first pass's profile
lathe('knob_lightpipe', [(11.2, F - .0011), (12.4, F - .0011), (12.4, F - .0003), (12.1, F + .0002), (11.2, F + .0002)], KNOB, 'alpineLightPipe', 'nose', closed=True, segments=96)
lathe('knob_skirt', [(10.15 * S, F - .0004), (10.25 * S, F + .0006), (10.25 * S, F + .0070), (10.0 * S, F + .0078), (9.35 * S, F + .0083), (8.7 * S, F + .0084)], KNOB, 'alpineChrome', 'knob', segments=128, knurl=(1, 2))
lathe('knob_cap', [(8.7 * S, F + .0084), (8.45 * S, F + .0082), (8.2 * S, F + .0085), (6.0 * S, F + .0089), (3.0 * S, F + .0091), (0, F + .00915)], KNOB, 'alpineKnobCap', 'knob', segments=96)

# Red security LED, just inside the window's top-left corner.
lathe('security_led', [(.85, F + .0003), (.85, F + .0007), (.6, F + .0010), (0, F + .0011)], xy(55.2, 6.0), 'alpineLed', 'nose', segments=24)

# MUTE tucks under the encoder: its top-left edge follows the bezel ring, its right edge leans.
MUTE_R = 16.6
a_top = math.degrees(math.asin((39.6 - K[1]) / MUTE_R))
a_left = math.degrees(math.acos((63.0 - K[0]) / MUTE_R))
mute = [(72.0, 39.6, .9)] + arc(K, MUTE_R, a_top, a_left, 6) + [(62.6, 46.2, .9), (70.6, 46.2, .9)]
mute[1] = (*mute[1][:2], .5)
mute[-3] = (*mute[-3][:2], .5)

CLUSTER = (F - .0015, F + .0020, 'alpineKey', (1.1, 4), .62)
TOP_ROW = (F - .0009, F + .0007, 'alpineRubber', (.4, 3), .6)
PRESET = (F - .0003, F + .0021, 'alpineKey', (.8, 4), .65)
GREY = (F - .0003, F + .0021, 'alpineRubberLight', (.7, 3), .62)
CHIN = (F - .0020, F - .0002, 'alpineRubberLight', (.45, 3), .6)
# Keys: (mesh name, action, corners, (z0, z1, material, bevel, profile))
KEYS = [
    # 2x2 translucent cluster: round outer corners, tight inner ones; UP is narrower for the knob ring.
    ('key_source', 'deckSource', rect(11.1, 11.4, 24.9, 22.7, (2.4, 1.0, .9, 1.0)), CLUSTER),
    ('key_band', 'band', rect(26.1, 11.4, 40.6, 22.7, (1.0, 2.4, 1.0, .9)), CLUSTER),
    ('key_dn', 'trackDown', rect(11.1, 23.9, 24.9, 36.0, (1.0, .9, 1.0, 2.4)), CLUSTER),
    ('key_up', 'trackUp', rect(26.1, 23.9, 37.6, 36.0, (.9, 1.0, 2.4, 1.0)), CLUSTER),
    # top row: leaning keys in the slot
    ('key_tune', 'seek', para(5.0, 3.6, 14.4, 8.4, .8), TOP_ROW),
    ('key_play', 'tape', para(16.0, 3.6, 29.4, 8.4, .8), TOP_ROW),
    ('key_disp', 'deckView', para(30.9, 3.6, 44.3, 8.4, .8), TOP_ROW),
    ('key_mute', 'muted', mute, (F - .0003, F + .0013, 'alpineRubber', (.5, 3), .6)),
    # preset row: F leans to match MUTE
    ('key_f', 'dx', [(74.0, 43.0, 1.2), (80.8, 43.0, 1.7), (80.8, 49.8, 1.7), (72.6, 49.8, 1.2)], PRESET),
] + [
    (f'key_{n + 1}', f'preset{n + 1}', rect(82.6 + n * 12.1, 43.0, 93.4 + n * 12.1, 49.8, 1.7), PRESET)
    for n in range(6)
] + [
    ('key_angle', 'deckAngle', rect(156.4, 42.8, 165.6, 50.0, 1.5), GREY),
    ('key_eject', 'swapTape', rect(166.8, 42.8, 175.4, 50.0, 1.5), GREY),
    # chin row (stepped back 1.8 mm): satin silver keys, TITLE dark with a leaning left end
    ('key_mx', 'metal', rect(12.2, 44.2, 21.4, 49.2, 1.4), CHIN),
    ('key_tcorr', 'bassStep', rect(23.2, 44.2, 33.2, 49.2, 1.4), CHIN),
    ('key_center', 'fadeStep', rect(35.0, 44.2, 45.6, 49.2, 1.4), CHIN),
    ('key_title', 'deckClock', [(49.0, 44.2, .8), (59.6, 44.2, 1.4), (59.6, 49.2, 1.4), (47.8, 49.2, .8)], (F - .0020, F - .0002, 'alpineRubber', (.45, 3), .6)),
]
for name, action, corners, (z0, z1, mat, bev, prof) in KEYS:
    shape(name, corners, z0, z1, mat, 'key', bevel=bev, angle=25, action=action, profile=prof)

# ---- export ----------------------------------------------------------------------------------
# Evaluate modifiers in this scene's own depsgraph (the window may show another scene).
try:
    bpy.context.window.scene = scene
except AttributeError:
    pass
dg = scene.view_layers[0].depsgraph
dg.update()
export = {
    'revision': 'alpine-cda7894-2', 'units': 'meters', 'measured': False,
    'authoring': f'Blender {bpy.app.version_string}; booleans + bevel modifiers, estimated from photos',
    'layout': {'noseSizeMM': [NW, NH], 'center': [CX, CY], 'face': Z_FACE, 'noseBack': NOSE_BACK, 'sleeve': Z_SLEEVE,
               'display': list(DISPLAY), 'knobUV': [KNOB_U, KNOB_V], 'pocket': list(KIT_POCKET), 'release': list(RELEASE)},
    'pivots': {'noseTop': [0, round(CY + NH / 2 * MM, 6), round(NOSE_BACK, 6)],
               'noseBottom': [0, round(CY - NH / 2 * MM, 6), round(NOSE_BACK, 6)],
               'knob': [round(KNOB[0], 6), round(KNOB[1], 6), Z_FACE]},
    'meshes': {},
}
stats = {}
for obj in objects:
    ev = obj.evaluated_get(dg)
    data = ev.to_mesh()
    data.calc_loop_triangles()
    positions, normals, uvs, indices, lookup = [], [], [], [], {}
    mode = obj['uv_mode']
    for tri in data.loop_triangles:
        for li, vi in zip(tri.loops, tri.vertices):
            p = data.vertices[vi].co
            n = data.corner_normals[li].vector
            p = (p.x, p.z, -p.y)
            n = (n.x, n.z, -n.y)
            u = (p[0] - CX) / MM + NW / 2
            v = NH / 2 - (p[1] - CY) / MM
            if mode == 'print':
                t = (u / NW, 1 - v / NH)
            elif mode == 'screen':
                t = ((u - d0) / (d2 - d0), 1 - (v - d1) / (d3 - d1))
            else:
                axis = max(range(3), key=lambda i: abs(n[i]))
                t = (p[2] if axis == 0 else p[0], p[2] if axis == 1 else p[1])
            key = tuple(round(c, 6) for c in p + n + t)
            if key not in lookup:
                lookup[key] = len(positions) // 3
                positions.extend(round(c, 6) for c in p)
                normals.extend(round(c, 4) for c in n)
                uvs.extend(round(c, 5) for c in t)
            indices.append(lookup[key])
    entry = {'material': obj['runtime_material'], 'parent': obj['runtime_parent'],
             'position': positions, 'normal': normals, 'uv': uvs, 'index': indices}
    if obj.get('action'):
        entry['action'] = obj['action']
        entry['outline'] = json.loads(obj['outline'])  # key face in nose mm, for the printed fill
    export['meshes'][obj.name] = entry
    stats[obj.name] = len(indices) // 3
    ev.to_mesh_clear()

out = ROOT / 'src/z31/authored/alpineGeometry.json'
out.write_text(json.dumps(export, separators=(',', ':')), encoding='utf8')

# ---- review materials (the runtime builds its own) ------------------------------------------
REVIEW = {
    'alpineKit': ((.018, .019, .02, 1), .78, 0), 'alpineKitInner': ((.012, .012, .013, 1), .9, 0),
    'alpineRubberMat': ((.008, .008, .009, 1), .95, 0), 'alpineFrame': ((.012, .012, .013, 1), .5, 0),
    'alpineBody': ((.008, .008, .009, 1), .18, 0), 'alpineDisplay': ((.02, .05, .1, 1), .3, 0),
    'alpineGlass': ((.01, .012, .016, 1), .04, 0), 'alpineLightPipe': ((.2, .9, .5, 1), .3, 0),
    'alpineChrome': ((.85, .86, .88, 1), .14, 1), 'alpineKnobCap': ((.75, .76, .78, 1), .3, 1),
    'alpineChromeDark': ((.2, .21, .23, 1), .12, 1), 'alpineLed': ((.8, .02, .02, 1), .2, 0),
    'alpineKey': ((.55, .85, .78, 1), .35, 0), 'alpineRubber': ((.03, .032, .035, 1), .45, 0),
    'alpineRubberLight': ((.42, .43, .45, 1), .35, .5), 'alpineBezel': ((.03, .032, .036, 1), .1, .4),
    'alpineLens': ((.006, .007, .009, 1), .06, 0),
}
for obj in objects:
    name = obj['runtime_material']
    mat = bpy.data.materials.get('review_' + name) or bpy.data.materials.new('review_' + name)
    color, rough, metal = REVIEW[name]
    mat.diffuse_color = color
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if name in ('alpineKey', 'alpineLightPipe', 'alpineLed', 'alpineDisplay'):
        bsdf.inputs['Emission Color'].default_value = color
        bsdf.inputs['Emission Strength'].default_value = .6
    obj.data.materials.clear()
    obj.data.materials.append(mat)

# Review placement: the stack group in the car (see author_driver_geometry.py).
rig = bpy.data.objects.new('Z31 center stack (stack-local origin)', None)
coll.objects.link(rig)
rig.location = (.202, .571, .738)
rig.rotation_euler.x = -.24
for obj in objects + list(cutters.objects):
    obj.parent = rig

blend = ROOT / 'authoring/Alpine-CDA-7894.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend), copy=True)
print(json.dumps({'meshes': len(objects), 'triangles': sum(stats.values()), 'heaviest': sorted(stats.items(), key=lambda kv: -kv[1])[:6],
                  'jsonBytes': out.stat().st_size, 'blend': str(blend)}))
