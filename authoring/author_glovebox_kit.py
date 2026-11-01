"""Z31 glovebox kit, authored in Blender: drop-down door with a tray molded into its inner
face, and the things that live in it (road map, pine air freshener, fortune 8-ball, flip
lighter, briar pipe, owner's manual, spare cassette).

Proportions are everyday-object estimates, not measured. Printed faces (map, manual pages,
freshener card, ball die, cassette label) are drawn at runtime on the planar UVs exported here
(src/z31/gloveboxKit.js). Pivots (door hinge, map folds, lighter lid, manual covers and leaf)
are Blender empties; their rest transforms are exported with the meshes.

Run either way:
  blender --background --factory-startup --python authoring/author_glovebox_kit.py -- PROJECT_ROOT [REVIEW_DIR]
  or exec in a live Blender with PROJECT_ROOT defined (the blender-mcp add-on socket).

Geometry is built in web coordinates (X right, Y up, +Z toward the driver) and stored in the
blend as X,-Z,Y like the other authoring scripts. Exported meshes are in their node's frame.
"""
import bpy, bmesh, math, json, sys, pathlib
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = pathlib.Path(globals().get('PROJECT_ROOT') or ARGS[0])
REVIEW = globals().get('REVIEW_DIR') or (ARGS[1] if len(ARGS) > 1 else None)
PI = math.pi
BM = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # web -> blender
BI = BM.inverted()

def Rx(a): return Matrix.Rotation(a, 4, 'X')
def Ry(a): return Matrix.Rotation(a, 4, 'Y')
def Rz(a): return Matrix.Rotation(a, 4, 'Z')
def T(x, y, z): return Matrix.Translation((x, y, z))

# ---- scene ---------------------------------------------------------------------------------
SCENE = 'Glovebox Kit'
scene = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
for obj in list(scene.collection.all_objects):
    bpy.data.objects.remove(obj, do_unlink=True)
for coll in list(scene.collection.children):
    bpy.data.collections.remove(coll)
scene.unit_settings.system = 'METRIC'
coll = bpy.data.collections.new('Glovebox kit parts')
scene.collection.children.link(coll)
EMPTIES, NODES, OBJECTS, ANCHORS = {}, {}, [], {}

def node(name, parent, M=Matrix.Identity(4)):
    """Pivot empty; M is its local transform in web coordinates."""
    e = bpy.data.objects.new(name, None)
    coll.objects.link(e)
    e.empty_display_size = .012
    e.empty_display_type = 'ARROWS'
    if parent in EMPTIES:
        e.parent = EMPTIES[parent]
    e.matrix_basis = BM @ M @ BI
    e['runtime_parent'] = parent
    EMPTIES[name] = e
    NODES[name] = parent
    return e

def anchor(name, parent, pos, M=Matrix.Identity(4)):
    ANCHORS[name] = (parent, T(*pos) @ M)

# ---- review materials (the runtime builds its own) ------------------------------------------
REVIEW_COLORS = {
    'vinyl': ((.031, .037, .041), .49, 0), 'graphite': ((.038, .043, .046), .46, .08), 'black': ((.008, .01, .012), .58, 0),
    'plastic': ((.022, .026, .029), .43, 0), 'silver': ((.53, .56, .58), .27, .85), 'tray': ((.03, .03, .033), .95, 0),
    'mapPrint': ((.85, .82, .7), .8, 0), 'mapCover': ((.75, .2, .12), .7, 0),
    'freshenerCard': ((.1, .45, .2), .8, 0), 'freshenerEdge': ((.8, .78, .7), .8, 0), 'string': ((.85, .85, .8), .9, 0),
    'ballBlack': ((.005, .005, .006), .08, 0), 'ballGlass': ((.02, .05, .12), .02, 0), 'ballLiquid': ((.01, .03, .12), .3, 0),
    'ballDie': ((.1, .2, .7), .4, 0), 'ballPrint': ((.9, .9, .88), .3, 0),
    'chrome': ((.7, .71, .72), .22, 1), 'steelDark': ((.2, .2, .21), .4, 1), 'wick': ((.75, .7, .6), .9, 0),
    'briar': ((.22, .09, .035), .35, 0), 'vulcanite': ((.01, .01, .01), .15, 0), 'ember': ((.12, .06, .03), .9, 0),
    'manualCoverMat': ((.03, .05, .1), .55, 0), 'manualCover': ((.05, .07, .12), .5, 0), 'pageEdge': ((.85, .83, .76), .9, 0),
    'pageL': ((.92, .9, .84), .9, 0), 'pageR': ((.92, .9, .84), .9, 0), 'leafF': ((.92, .9, .84), .9, 0), 'leafB': ((.92, .9, .84), .9, 0),
    'cassetteShell': ((.16, .2, .22), .35, 0), 'cassetteLabel': ((.85, .82, .72), .7, 0), 'cassetteWindow': ((.03, .03, .035), .1, 0),
    'reel': ((.85, .85, .82), .5, 0),
}
def review_material(name):
    m = bpy.data.materials.get('review_' + name) or bpy.data.materials.new('review_' + name)
    color, rough, metal = REVIEW_COLORS[name]
    m.diffuse_color = (*color, 1)
    m.roughness = rough
    m.metallic = metal
    return m

# ---- mesh helpers (all inputs in web coordinates) -------------------------------------------
def emit(name, bm, parent, mat, uv=None, smooth=True, sharp=32, recalc=True):
    """uv: planar spec {'a','b' axes, 'r':[a0,a1,b0,b1], 'off':[u0,u1,v0,v1], 'flipU','flipV'}
    computed at export; otherwise metric box projection."""
    if recalc:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bmesh.ops.transform(bm, matrix=BM, verts=list(bm.verts))
    for e in bm.edges:
        e.smooth = (not e.is_manifold) or e.calc_face_angle(0) < math.radians(sharp)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for f in me.polygons:
        f.use_smooth = smooth
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    obj.parent = EMPTIES[parent] if parent in EMPTIES else None
    obj['runtime_parent'] = parent
    obj['runtime_material'] = mat
    obj['uv'] = json.dumps(uv) if uv else ''
    me.materials.append(review_material(mat))
    OBJECTS.append(obj)
    return obj

def xform(bm, M):
    bmesh.ops.transform(bm, matrix=M, verts=list(bm.verts))
    return bm

def rbox(size, center=(0, 0, 0), r=0., seg=2, M=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=list(bm.verts))
    if r > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(r, min(size) * .45), segments=seg, affect='EDGES', profile=.5)
    xform(bm, T(*center) @ (M or Matrix.Identity(4)))
    return bm

def cyl(r1, r2, depth, seg=16, M=None):
    """Cylinder/cone along +Z centred on the origin, then M."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=depth)
    return xform(bm, M or Matrix.Identity(4))

def quad(pts, normal):
    """One flat ngon from points, wound to face `normal`."""
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts]
    f = bm.faces.new(vs)
    f.normal_update()
    if f.normal.dot(Vector(normal)) < 0:
        f.normal_flip()
    return bm

def rect_y(x0, x1, z0, z1, y, up=1):
    return quad([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], (0, up, 0))

def lathe(profile, seg=24, M=None, closed=True):
    """Revolve [(r, y)] about +Y. Points with r == 0 become poles."""
    bm = bmesh.new()
    rings = []
    for r, y in profile:
        if r < 1e-7:
            rings.append([bm.verts.new((0, y, 0))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * PI * i / seg), y, -r * math.sin(2 * PI * i / seg))) for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], b[0], a[j]))
            else:
                bm.faces.new((a[i], b[i], b[j], a[j]))
    return xform(bm, M or Matrix.Identity(4))

def tube(points, radii, seg=12, flat=None, caps=True):
    """Sweep along web points; radii per point; flat: per-point z squash (pipe bit)."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    rings, prev = [], None
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized()
        a = t.cross(Vector((0, 0, 1)))
        if a.length < .1:
            a = t.cross(Vector((0, 1, 0)))
        a.normalize()
        b = t.cross(a).normalized()
        sq = flat[k] if flat else 1
        rings.append([bm.verts.new(p + radii[k] * (math.cos(2 * PI * i / seg) * a + sq * math.sin(2 * PI * i / seg) * b)) for i in range(seg)])
    for A, B in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((A[i], A[j], B[j], B[i]))
    if caps:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return bm

def prism(outline, z0, z1):
    """Outline in XY extruded from z0 to z1; returns (front +z, back -z, sides) bmeshes."""
    def cap(z, n):
        return quad([(x, y, z) for x, y in outline], (0, 0, n))
    side = bmesh.new()
    lo = [side.verts.new((x, y, z0)) for x, y in outline]
    hi = [side.verts.new((x, y, z1)) for x, y in outline]
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        side.faces.new((lo[i], lo[j], hi[j], hi[i]))
    return cap(z1, 1), cap(z0, -1), side

def ring_prism(outer, inner, z0, z1):
    """Frame between two matched XY loops, from z0 to z1 (the tray lip)."""
    bm = bmesh.new()
    n = len(outer)
    o0 = [bm.verts.new((x, y, z0)) for x, y in outer]
    o1 = [bm.verts.new((x, y, z1)) for x, y in outer]
    i0 = [bm.verts.new((x, y, z0)) for x, y in inner]
    i1 = [bm.verts.new((x, y, z1)) for x, y in inner]
    for k in range(n):
        j = (k + 1) % n
        bm.faces.new((o0[k], o0[j], o1[j], o1[k]))
        bm.faces.new((i0[k], i1[k], i1[j], i0[j]))
        bm.faces.new((o1[k], o1[j], i1[j], i1[k]))
        bm.faces.new((o0[k], i0[k], i0[j], o0[j]))
    return bm

def merge(*parts):
    bm = bmesh.new()
    for part in parts:
        vmap = {v: bm.verts.new(v.co) for v in part.verts}
        for f in part.faces:
            bm.faces.new([vmap[v] for v in f.verts])
        part.free()
    return bm

def rrect(x0, y0, x1, y1, r, seg=5):
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def planar(a, b, r, off=(0, 1, 0, 1), flipU=False, flipV=False):
    return {'a': a, 'b': b, 'r': list(r), 'off': list(off), 'flipU': flipU, 'flipV': flipV}

# ---- door, tray and dash recess (car frame) -------------------------------------------------
HINGE = (.551, .666, -.646)
DOOR_OPEN = 1.85            # radians about X; past level, so the tray faces the driver
FLOOR = -.018               # tray floor (door-local z); "up" when open is -z
node('car', None)
node('gb_door', 'car', T(*HINGE))
emit('gb_recess', rbox((.389, .209, .015), (.551, .761, -.665), .008, 2), 'car', 'black')
emit('gb_door_skin', rbox((.374, .194, .016), (0, .097, -.008), .006, 3), 'gb_door', 'vinyl')
emit('gb_door_latch', rbox((.061, .012, .017), (.001, .175, .006), .003, 2), 'gb_door', 'graphite')
emit('gb_latch_slot', rbox((.044, .004, .004), (.001, .1735, .0148), .001, 1), 'gb_door', 'black')
emit('gb_tray_liner', rbox((.340, .176, .002), (0, .098, -.017), .0008, 1), 'gb_door', 'tray')
emit('gb_tray_lip', ring_prism(rrect(-.181, .003, .181, .193, .010), rrect(-.174, .010, .174, .186, .004), -.016, -.040), 'gb_door', 'plastic')
for x in (-.15, .15):
    emit(f'gb_hinge_{"L" if x < 0 else "R"}', cyl(.0042, .0042, .032, 12, T(x, .0, -.009) @ Ry(PI / 2)), 'gb_door', 'graphite')

def flat(yaw):          # lying with local +Y up (door -Z)
    return Rx(-PI / 2) @ Ry(yaw)
def face_up(yaw):       # lying with local +Z up (door -Z)
    return Ry(PI) @ Rz(yaw)

# ---- owner's manual ---------------------------------------------------------------------------
W, H, CT, BT = .11, .165, .0012, .0022
node('manual', 'gb_door', T(-.078, .135, FLOOR - .0034) @ flat(PI / 2 + .04))
node('manual_left', 'manual', Rz(-PI))      # front cover half; closed
node('manual_leaf', 'manual')                # turning page; rests on the right half
emit('manual_back_cover', rbox((W + .003, CT, H + .004), ((W + .003) / 2 - .0015, -BT - CT / 2, 0), .0005, 1), 'manual', 'manualCoverMat')
emit('manual_spine', rbox((.003, 2 * (BT + CT), H + .004), (-.0006, 0, 0), .0008, 2), 'manual', 'manualCoverMat')
emit('manual_block_R', rbox((W - .002, BT, H - .002), ((W - .002) / 2 + .0005, -BT / 2, 0), .0003, 1), 'manual', 'pageEdge')
emit('manual_page_R', rect_y(.0005, W - .0015, -H / 2 + .001, H / 2 - .001, .00005), 'manual', 'pageR',
     planar('x', 'z', (.0005, W - .0015, -H / 2 + .001, H / 2 - .001), flipV=True), recalc=False)
emit('manual_front_cover', rbox((W + .003, CT, H + .004), (-(W + .003) / 2 + .0015, -BT - CT / 2, 0), .0005, 1), 'manual_left', 'manualCoverMat')
emit('manual_cover_print', rect_y(-W - .0005, -.0015, -H / 2 - .0005, H / 2 + .0005, -BT - CT - .00006, -1), 'manual_left', 'manualCover',
     planar('x', 'z', (-W - .0005, -.0015, -H / 2 - .0005, H / 2 + .0005), flipU=True, flipV=True), recalc=False)
emit('manual_block_L', rbox((W - .002, BT, H - .002), (-(W - .002) / 2 - .0005, -BT / 2, 0), .0003, 1), 'manual_left', 'pageEdge')
emit('manual_page_L', rect_y(-W + .0015, -.0005, -H / 2 + .001, H / 2 - .001, .00005), 'manual_left', 'pageL',
     planar('x', 'z', (-W + .0015, -.0005, -H / 2 + .001, H / 2 - .001), flipV=True), recalc=False)
emit('manual_leaf_front', rect_y(.0005, W - .0015, -H / 2 + .001, H / 2 - .001, .00016), 'manual_leaf', 'leafF',
     planar('x', 'z', (.0005, W - .0015, -H / 2 + .001, H / 2 - .001), flipV=True), recalc=False)
emit('manual_leaf_back', rect_y(.0005, W - .0015, -H / 2 + .001, H / 2 - .001, .00011, -1), 'manual_leaf', 'leafB',
     planar('x', 'z', (.0005, W - .0015, -H / 2 + .001, H / 2 - .001), flipU=True, flipV=True), recalc=False)

# ---- road map: four accordion panels, folded at rest --------------------------------------------
MW, MH, FOLD = .095, .19, PI - .03
node('map', 'gb_door', T(-.072, .132, FLOOR - .0070) @ flat(PI / 2 + .08))
for i in range(4):
    name = 'map' if i == 0 else f'map_h{i}'
    if i:
        node(name, 'map' if i == 1 else f'map_h{i - 1}', T(MW, 0, 0) @ Ry(0) @ Rz((1 if i % 2 else -1) * FOLD))
    off = (i / 4, (i + 1) / 4, 0, 1)
    emit(f'map_panel{i}_print', rect_y(0, MW, -MH / 2, MH / 2, .00012), name, 'mapPrint',
         planar('x', 'z', (0, MW, -MH / 2, MH / 2), off, flipV=True), recalc=False)
    emit(f'map_panel{i}_cover', rect_y(0, MW, -MH / 2, MH / 2, -.00012, -1), name, 'mapCover',
         planar('x', 'z', (0, MW, -MH / 2, MH / 2), off, flipU=True, flipV=True), recalc=False)

# ---- spare cassette ---------------------------------------------------------------------------
node('cassette', 'gb_door', T(-.105, .154, FLOOR - .0068 - .0062) @ Rx(.07) @ face_up(PI + .05))
emit('cassette_shell', rbox((.1004, .0636, .0118), (0, 0, 0), .0016, 2), 'cassette', 'cassetteShell')
emit('cassette_label', quad([(-.044, -.006, .00596), (.044, -.006, .00596), (.044, .028, .00596), (-.044, .028, .00596)], (0, 0, 1)), 'cassette', 'cassetteLabel',
     planar('x', 'y', (-.044, .044, -.006, .028)), recalc=False)
emit('cassette_window', quad([(-.026, -.0225, .00598), (.026, -.0225, .00598), (.026, -.0085, .00598), (-.026, -.0085, .00598)], (0, 0, 1)), 'cassette', 'cassetteWindow', recalc=False)
for x in (-.0168, .0168):
    emit(f'cassette_hub_{"L" if x < 0 else "R"}', cyl(.0058, .0058, .0012, 16, T(x, -.0155, .0062)), 'cassette', 'reel')
    emit(f'cassette_hub_hole_{"L" if x < 0 else "R"}', cyl(.0029, .0029, .0004, 6, T(x, -.0155, .0070)), 'cassette', 'black')
emit('cassette_ridge', merge(*prism([(-.034, -.0318), (.034, -.0318), (.028, -.0245), (-.028, -.0245)], .0059, .0069)), 'cassette', 'cassetteShell')

# ---- pine air freshener (origin = top of the string, the hang point) ---------------------------
# Crescent-moon card (an original shape): outer disc minus an offset inner disc, hung from its
# upper horn. A small tab carries the punched hole the string loops through.
SL = .068
OC, OR, IC, IR = (0., 0.), .050, (.024, .012), .043
outer = [(OC[0] + OR * math.cos(a), OC[1] + OR * math.sin(a)) for a in (2 * PI * k / 96 for k in range(96))]
inner = [(IC[0] + IR * math.cos(a), IC[1] + IR * math.sin(a)) for a in (2 * PI * k / 96 for k in range(96))]
out_arc = [p for p in outer if math.dist(p, IC) > IR]
in_arc = [p for p in inner if math.dist(p, OC) < OR]
k = max(range(len(out_arc)), key=lambda i: math.dist(out_arc[i], out_arc[i - 1]))  # start after the gap
out_arc = out_arc[k:] + out_arc[:k]
k = max(range(len(in_arc)), key=lambda i: math.dist(in_arc[i], in_arc[i - 1]))
in_arc = in_arc[k:] + in_arc[:k]
moon = out_arc + list(reversed(in_arc))
if sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(moon, moon[1:] + moon[:1])) < 0:
    moon.reverse()
horn = max(moon, key=lambda p: p[1])
moon = [(x - horn[0], y - horn[1] - SL) for x, y in moon]
xs, ys = [p[0] for p in moon], [p[1] for p in moon]
node('freshener', 'gb_door', T(.045, .085, FLOOR - .0145) @ face_up(PI / 2 + .10))
front, back, side = prism(moon, -.0008, .0008)
TR = (min(xs), max(xs), min(ys), max(ys))
emit('freshener_front', front, 'freshener', 'freshenerCard', planar('x', 'y', TR, (0, .5, 0, 1)), recalc=False)
emit('freshener_back', back, 'freshener', 'freshenerCard', planar('x', 'y', TR, (.5, 1, 0, 1), flipU=True), recalc=False)
emit('freshener_edge', side, 'freshener', 'freshenerEdge', smooth=False, recalc=False)
emit('freshener_string', tube([(0, 0, 0), (0, -SL * .5, 0), (0, -SL - .004, 0)], [.0006] * 3, 6), 'freshener', 'string')
emit('freshener_loop', tube([(.0055 * math.sin(2 * PI * k / 16), .0055 + .0055 * math.cos(2 * PI * k / 16), 0) for k in range(17)], [.0006] * 17, 6, caps=False), 'freshener', 'string')
anchor('freshener_hang', 'car', (.100, 1.441, -.638))

# ---- fortune 8-ball (window on +z) -----------------------------------------------------------
BR, WR = .042, .021
node('eightball', 'gb_door', T(.113, .108, FLOOR - BR) @ face_up(.35))
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=24, radius=BR)
zc = BR * math.cos(math.radians(30)) + 1e-5
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v.co.z > zc - 2e-5 for v in f.verts)], context='FACES')
edges = [e for e in bm.edges if e.is_boundary]
ext = bmesh.ops.extrude_edge_only(bm, edges=edges)
for v in [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]:
    v.co.z = .0285
bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
equator = min(bm.faces, key=lambda f: abs(f.calc_center_median().z))
if equator.normal.dot(equator.calc_center_median()) < 0:
    bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
emit('ball_shell', bm, 'eightball', 'ballBlack', sharp=50, recalc=False)
emit('ball_liquid', cyl(WR * .99, WR * .99, .0008, 36, T(0, 0, .0288)), 'eightball', 'ballLiquid')
s3 = .031 / math.sqrt(3)
emit('ball_die', quad([(0, s3, .0312), (-.0155, -s3 / 2, .0312), (.0155, -s3 / 2, .0312)], (0, 0, 1)), 'eightball', 'ballDie',
     planar('x', 'y', (-.0155, .0155, -s3 / 2 - .0034, s3 + .0003)), recalc=False)
cap = [(BR * 1.004 * math.sin(math.radians(a)), BR * 1.004 * math.cos(math.radians(a))) for a in (31, 24, 16, 8, 0)]
emit('ball_window', lathe(list(reversed(cap)), 36, Rx(PI / 2)), 'eightball', 'ballGlass', recalc=False)
pr = [(BR * 1.0025 * math.sin(math.radians(a)), BR * 1.0025 * math.cos(math.radians(a))) for a in (0, 8, 16, 23)]
emit('ball_print', lathe(pr, 32, Rx(-PI / 2)), 'eightball', 'ballPrint', planar('x', 'y', (-.0164, .0164, -.0164, .0164), flipU=True), recalc=False)

# ---- flip lighter (origin = bottom centre; lid hinge on +x) ----------------------------------
LW, LD, LC, LL = .038, .0125, .036, .0215
node('lighter', 'gb_door', T(.035, .117, FLOOR - LD / 2) @ face_up(.12))
node('lighter_lid', 'lighter', T(LW / 2, LC, 0))
emit('lighter_case', rbox((LW, LC, LD), (0, LC / 2, 0), .0028, 3), 'lighter', 'chrome')
emit('lighter_lid_shell', rbox((LW, LL, LD), (-LW / 2, LL / 2 + .0003, 0), .0028, 3), 'lighter_lid', 'chrome')
emit('lighter_hinge', cyl(.0017, .0017, LD * .55, 12, T(LW / 2 + .0006, LC, 0)), 'lighter', 'chrome')
emit('lighter_chimney', rbox((.023, .0165, .0102), (.0055, LC + .0083, 0), .0007, 1), 'lighter', 'chrome')
holes = bmesh.new()
for zs in (1, -1):
    for row in range(2):
        for col in range(4):
            cx, cy = -.0035 + col * .0058, LC + .0058 + row * .0055
            ring = [(cx + .0013 * math.cos(2 * PI * k / 8), cy + .0013 * math.sin(2 * PI * k / 8), zs * .00515) for k in range(8)]
            vs = [holes.verts.new(p) for p in (ring if zs > 0 else list(reversed(ring)))]
            holes.faces.new(vs)
emit('lighter_chimney_holes', holes, 'lighter', 'black', smooth=False, recalc=False)
emit('lighter_wheel', cyl(.0045, .0045, .0058, 18, T(-.0115, LC + .0128, 0)), 'lighter', 'steelDark', sharp=40)
for z in (.0038, -.0038):
    emit(f'lighter_wheel_cheek_{"F" if z > 0 else "B"}', rbox((.0075, .0105, .0007), (-.0115, LC + .0088, z), .0003, 1), 'lighter', 'chrome')
emit('lighter_wick', cyl(.0013, .0011, .0042, 8, T(.0055, LC + .0175, 0) @ Rx(-PI / 2)), 'lighter', 'wick')
anchor('lighter_flame', 'lighter', (.0055, LC + .0235, 0))

# ---- briar pipe (origin = bowl base; bowl axis +y; stem along +x) -------------------------------
node('pipe', 'gb_door', T(.016, .058, FLOOR - .0178) @ Ry(-.095) @ Rx(PI) @ Rz(.0))
bowl = [(0, 0), (.0060, .0006), (.0112, .0032), (.0148, .0085), (.0168, .0165), (.0177, .0265), (.0176, .0360), (.0170, .0436), (.0163, .0452),
        (.0112, .0452), (.0099, .0432), (.0094, .0300), (.0079, .0180), (.0042, .0135), (0, .0128)]
emit('pipe_bowl', lathe(bowl, 28), 'pipe', 'briar', sharp=40)
emit('pipe_shank', cyl(.0072, .0063, .049, 18, T(.0345, .0102, 0) @ Ry(PI / 2)), 'pipe', 'briar')
emit('pipe_band', cyl(.0066, .0066, .0032, 18, T(.0598, .0102, 0) @ Ry(PI / 2)), 'pipe', 'silver')
stem = [(.0612 + .0105 * k, .0102 + .0102 * (k / 8) ** 1.6, 0) for k in range(9)]
emit('pipe_stem', tube(stem, [.0058 - .0018 * k / 8 for k in range(9)], 14, [1 - .45 * max(0, (k - 4) / 4) for k in range(9)]), 'pipe', 'vulcanite')
emit('pipe_ember', lathe([(0, .0372), (.0050, .0369), (.0092, .0356)], 20), 'pipe', 'ember', recalc=False)
anchor('pipe_smoke', 'pipe', (0, .052, 0))

# ---- export ----------------------------------------------------------------------------------
try:
    bpy.context.window.scene = scene
except AttributeError:
    pass
dg = scene.view_layers[0].depsgraph
dg.update()

def web_matrix(M_blender_local):
    return BI @ M_blender_local @ BM

def trs(M):
    p, q, _ = M.decompose()
    return [round(c, 6) for c in p], [round(q.x, 6), round(q.y, 6), round(q.z, 6), round(q.w, 6)]

export = {'revision': 'z31-glovebox-kit-1', 'units': 'meters', 'measured': False,
          'authoring': f'Blender {bpy.app.version_string}; bmesh solids, estimated everyday-object proportions',
          'doorOpen': DOOR_OPEN, 'nodes': {}, 'anchors': {}, 'bounds': {}, 'meshes': {}}
for name, e in EMPTIES.items():
    if name == 'car':
        continue
    pos, quat = trs(web_matrix(e.matrix_basis))
    export['nodes'][name] = {'parent': NODES[name], 'position': pos, 'quaternion': quat}
for name, (parent, M) in ANCHORS.items():
    pos, quat = trs(M)
    export['anchors'][name] = {'parent': parent, 'position': pos, 'quaternion': quat}

def chain(obj_parent):
    out = []
    while obj_parent:
        out.append(obj_parent)
        obj_parent = NODES.get(obj_parent)
    return out

stats = {}
for obj in OBJECTS:
    ev = obj.evaluated_get(dg)
    data = ev.to_mesh()
    data.calc_loop_triangles()
    spec = json.loads(obj['uv']) if obj['uv'] else None
    positions, normals, uvs, indices, lookup = [], [], [], [], {}
    for tri in data.loop_triangles:
        for li, vi in zip(tri.loops, tri.vertices):
            c = data.vertices[vi].co
            n = data.corner_normals[li].vector
            p = (c.x, c.z, -c.y)
            nn = (n.x, n.z, -n.y)
            if spec:
                ax = 'xyz'
                a = (p[ax.index(spec['a'])] - spec['r'][0]) / (spec['r'][1] - spec['r'][0])
                b = (p[ax.index(spec['b'])] - spec['r'][2]) / (spec['r'][3] - spec['r'][2])
                if spec['flipU']: a = 1 - a
                if spec['flipV']: b = 1 - b
                o = spec['off']
                t = (o[0] + a * (o[1] - o[0]), o[2] + b * (o[3] - o[2]))
            else:
                axis = max(range(3), key=lambda i: abs(nn[i]))
                t = (p[2] if axis == 0 else p[0], p[2] if axis == 1 else p[1])
            key = tuple(round(v, 6) for v in p + nn + t)
            if key not in lookup:
                lookup[key] = len(positions) // 3
                positions.extend(round(v, 6) for v in p)
                normals.extend(round(v, 4) for v in nn)
                uvs.extend(round(v, 5) for v in t)
            indices.append(lookup[key])
    export['meshes'][obj.name] = {'parent': obj['runtime_parent'], 'material': obj['runtime_material'],
                                  'position': positions, 'normal': normals, 'uv': uvs, 'index': indices}
    stats[obj.name] = len(indices) // 3
    ev.to_mesh_clear()

# Item-local bounds in the rest pose (for runtime hit volumes), including child pivots.
ITEMS = ['manual', 'map', 'cassette', 'freshener', 'eightball', 'lighter', 'pipe']
def world_web(name):
    M = Matrix.Identity(4)
    while name and name != 'car':
        M = web_matrix(EMPTIES[name].matrix_basis) @ M
        name = NODES[name]
    return M
for item in ITEMS:
    inv = world_web(item).inverted()
    lo, hi = [1e9] * 3, [-1e9] * 3
    for obj in OBJECTS:
        if item not in chain(obj['runtime_parent']):
            continue
        M = inv @ world_web(obj['runtime_parent'])
        for v in obj.data.vertices:
            p = tuple(M @ Vector((v.co.x, v.co.z, -v.co.y)))
            lo = [min(a, b) for a, b in zip(lo, p)]
            hi = [max(a, b) for a, b in zip(hi, p)]
    export['bounds'][item] = {'min': [round(v, 5) for v in lo], 'max': [round(v, 5) for v in hi]}

out = ROOT / 'src/z31/authored/gloveboxGeometry.json'
out.write_text(json.dumps(export, separators=(',', ':')), encoding='utf8')
blend = ROOT / 'authoring/Glovebox-Kit.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(blend), copy=True)

# ---- optional review renders (workbench) -----------------------------------------------------
if REVIEW:
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_specular_highlight = True
    scene.render.resolution_x, scene.render.resolution_y = 1280, 800
    scene.render.film_transparent = False
    world = bpy.data.worlds.get('review') or bpy.data.worlds.new('review')
    world.color = (.18, .19, .2)
    scene.world = world
    cam_data = bpy.data.cameras.new('review_cam')
    cam = bpy.data.objects.new('review_cam', cam_data)
    coll.objects.link(cam)
    scene.camera = cam
    def shoot(path, eye, target, lens=35):
        e, t = BM @ Vector(eye), BM @ Vector(target)
        cam.location = e
        cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
        cam_data.lens = lens
        scene.render.filepath = str(pathlib.Path(REVIEW) / path)
        bpy.ops.render.render(write_still=True, scene=scene.name)
    door = EMPTIES['gb_door']
    door.matrix_basis = BM @ T(*HINGE) @ Rx(DOOR_OPEN) @ BI
    shoot('kit_driver_view.png', (-.36, 1.15, .36), (.55, .70, -.55), 30)
    shoot('kit_overhead.png', (.55, 1.05, -.40), (.55, .70, -.56), 34)
    shoot('kit_close.png', (.40, .86, -.38), (.56, .71, -.57), 36)

print(json.dumps({'meshes': len(OBJECTS), 'triangles': sum(stats.values()), 'heaviest': sorted(stats.items(), key=lambda kv: -kv[1])[:6],
                  'jsonBytes': out.stat().st_size, 'blend': str(blend)}))
