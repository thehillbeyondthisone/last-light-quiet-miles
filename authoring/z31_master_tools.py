"""Helpers for authoring/Z31-300ZX-master.blend. Run inside the live Blender through Blender MCP:

    PATH = r'<project>/authoring/z31_master_tools.py'
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Afterwards everything is reachable as bpy.app.driver_namespace['z31'].

Frames: all 3D coordinates are metres in the factory frame, the object FACTORY_frame_origin
(ground under the front axle centre, X right, +Y forward, Z up). Photo pixels are (u right, v down)
from the top-left corner of the full-resolution photo.

Camera parameter vector (9): Cx, Cy, Cz, euler X, euler Y, euler Z (Blender XYZ, radians),
focal length in pixels, principal point offset right, principal point offset down (pixels).
"""
import bpy, bmesh, os, json, math, types
import numpy as np
from mathutils import Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, 'evidence', 'z31-reference')
OVERLAYS = os.path.join(REF, 'overlays')
FRAME = 'FACTORY_frame_origin'

# ---------------------------------------------------------------- images

def image_path(rel):
    return rel if os.path.isabs(rel) else os.path.join(REF, *rel.split('/'))


def load_px(rel):
    """Photo as float32 H x W x 4, row 0 at the top."""
    img = bpy.data.images.load(image_path(rel), check_existing=True)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[::-1].copy()


def save_px(arr, path):
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1), np.float32)], axis=2)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img = bpy.data.images.new('z31_tmp', w, h, alpha=False)
    img.pixels.foreach_set(np.ascontiguousarray(arr[::-1], dtype=np.float32).ravel())
    img.file_format = 'PNG'
    img.filepath_raw = path
    img.save()
    bpy.data.images.remove(img)
    return path


_FONT = {'0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111',
         '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001001001001',
         '8': '111101111101111', '9': '111101111001111', '-': '000000111000000', '.': '000000000000010'}


def draw_text(a, x, y, text, col=(1, 1, 0), s=2):
    text = str(text)
    x, y = int(x), int(y)
    H, W = a.shape[:2]
    a[max(0, y - 1):min(H, y + 5 * s + 1), max(0, x - 1):min(W, x + len(text) * 4 * s)] *= 0.25
    for ch in text:
        g = _FONT.get(ch)
        if g:
            for r in range(5):
                for c in range(3):
                    if g[r * 3 + c] == '1':
                        y0, x0 = y + r * s, x + c * s
                        if 0 <= y0 < H - s and 0 <= x0 < W - s:
                            a[y0:y0 + s, x0:x0 + s, :3] = col
        x += 4 * s


def draw_cross(a, x, y, col=(0, 1, 1), r=9):
    x, y = int(round(x)), int(round(y))
    H, W = a.shape[:2]
    if 0 <= x < W and 0 <= y < H:
        a[max(0, y - r):min(H, y + r + 1), x, :3] = col
        a[y, max(0, x - r):min(W, x + r + 1), :3] = col


def crop(arr, x0, y0, x1, y1, scale=2, out=None, marks=(), grid=50, step=1, tick=10):
    """Crop with a labelled coordinate grid in SOURCE pixels. `scale` enlarges, `step` subsamples.
    marks: (u, v, label[, colour])."""
    x0, y0 = max(0, int(x0)), max(0, int(y0))
    x1, y1 = min(arr.shape[1], int(x1)), min(arr.shape[0], int(y1))
    c = np.repeat(np.repeat(arr[y0:y1:step, x0:x1:step, :3], scale, 0), scale, 1).copy()
    H, W = c.shape[:2]
    k = scale / step
    yel = np.array((1, 1, 0), np.float32)
    for x in range(-(-x0 // tick) * tick, x1, tick):
        px = min(W - 1, int(round((x - x0) * k)))
        major = x % grid == 0
        L = 12 if major else 4
        c[:L, px] = yel
        c[H - L:, px] = yel
        if major:
            c[::6, px] = c[::6, px] * .45 + yel * .55
    for y in range(-(-y0 // tick) * tick, y1, tick):
        py = min(H - 1, int(round((y - y0) * k)))
        major = y % grid == 0
        L = 12 if major else 4
        c[py, :L] = yel
        c[py, W - L:] = yel
        if major:
            c[py, ::6] = c[py, ::6] * .45 + yel * .55
    for x in range(-(-x0 // grid) * grid, x1, grid):
        draw_text(c, (x - x0) * k + 3, 14, x)
    for y in range(-(-y0 // grid) * grid, y1, grid):
        draw_text(c, 15, (y - y0) * k + 3, y)
    for m in marks:
        col = m[3] if len(m) > 3 else (0, 1, 1)
        px, py = (m[0] - x0) * k, (m[1] - y0) * k
        draw_cross(c, px, py, col)
        if len(m) > 2 and m[2] is not None:
            draw_text(c, px + 5, py + 5, m[2], col)
    return save_px(c, out) if out else c


def align_offset(a, b, ratio, nominal, search=40, region=(300, 200, 1600, 1000), stride=7):
    """Find (ox, oy) so that pixel (u, v) of image `a` matches pixel ((u + ox) / ratio, (v - oy) / ratio) of `b`."""
    ga = a[:, :, :3].mean(2)
    gb = b[:, :, :3].mean(2)
    us, vs = np.meshgrid(np.arange(region[0], region[2], stride), np.arange(region[1], region[3], stride))
    us = us.ravel().astype(float)
    vs = vs.ravel().astype(float)
    sa = ga[vs.astype(int), us.astype(int)]
    sa = (sa - sa.mean()) / (sa.std() + 1e-9)
    best = (-2, 0, 0)
    for oy in range(int(nominal[1]) - search, int(nominal[1]) + search + 1):
        for ox in range(int(nominal[0]) - search, int(nominal[0]) + search + 1):
            ub = (us + ox) / ratio
            vb = (vs - oy) / ratio
            ok = (ub >= 0) & (ub < gb.shape[1] - 1) & (vb >= 0) & (vb < gb.shape[0] - 1)
            if ok.sum() < ok.size * .6:
                continue
            iu = ub[ok].astype(int)
            iv = vb[ok].astype(int)
            fu = ub[ok] - iu
            fv = vb[ok] - iv
            sb = gb[iv, iu] * (1 - fu) * (1 - fv) + gb[iv, iu + 1] * fu * (1 - fv) + gb[iv + 1, iu] * (1 - fu) * fv + gb[iv + 1, iu + 1] * fu * fv
            sb = (sb - sb.mean()) / (sb.std() + 1e-9)
            score = float((sa[ok] * sb).mean())
            if score > best[0]:
                best = (score, ox, oy)
    return best

# ---------------------------------------------------------------- camera maths

def euler_R(e):
    return np.array(Euler((float(e[0]), float(e[1]), float(e[2])), 'XYZ').to_matrix())


def cam9(c):
    c = list(np.asarray(c, float))
    return np.array(c + [0.0] * (9 - len(c)))


def project(cam, P, W, H):
    cam = cam9(cam)
    P = np.atleast_2d(np.asarray(P, float))
    pc = (P - cam[0:3]) @ euler_R(cam[3:6])
    z = -pc[:, 2]
    z = np.where(np.abs(z) < 1e-9, 1e-9, z)
    return np.stack([W / 2 + cam[7] + cam[6] * pc[:, 0] / z, H / 2 + cam[8] - cam[6] * pc[:, 1] / z], 1)


def ray(cam, u, v, W, H):
    cam = cam9(cam)
    d = euler_R(cam[3:6]) @ np.array([(u - W / 2 - cam[7]) / cam[6], -(v - H / 2 - cam[8]) / cam[6], -1.0])
    return cam[0:3].copy(), d / np.linalg.norm(d)


def ray_plane(cam, u, v, W, H, axis, value):
    """Point where the pixel ray meets the plane coordinate[axis] == value."""
    o, d = ray(cam, u, v, W, H)
    return o + (value - o[axis]) / d[axis] * d


def ray_plane_general(cam, u, v, W, H, point, normal):
    o, d = ray(cam, u, v, W, H)
    n = np.asarray(normal, float)
    return o + ((np.asarray(point, float) - o) @ n) / (d @ n) * d


def look_at(C, T):
    from mathutils import Vector
    return list((Vector(T) - Vector(C)).to_track_quat('-Z', 'Y').to_euler('XYZ'))


def vanishing_point(cam, direction, W, H):
    cam = cam9(cam)
    dc = np.asarray(direction, float) @ euler_R(cam[3:6])
    w = -dc[2]
    return np.array([cam[6] * dc[0] + (W / 2 + cam[7]) * w, -cam[6] * dc[1] + (H / 2 + cam[8]) * w, w])

# ---------------------------------------------------------------- least squares

def lm(fun, x0, iters=400):
    x = np.array(x0, float)
    r = fun(x)
    cost = float(r @ r)
    lam = 1e-3
    for _ in range(iters):
        J = np.empty((r.size, x.size))
        for k in range(x.size):
            h = 1e-6 * max(1.0, abs(x[k]))
            xp = x.copy()
            xp[k] += h
            J[:, k] = (fun(xp) - r) / h
        A = J.T @ J
        g = J.T @ r
        improved = False
        dx = np.zeros_like(x)
        for _ in range(14):
            try:
                dx = np.linalg.solve(A + lam * (np.diag(np.diag(A)) + 1e-12 * np.eye(x.size)), -g)
            except np.linalg.LinAlgError:
                lam *= 10
                continue
            xn = x + dx
            rn = fun(xn)
            cn = float(rn @ rn)
            if np.isfinite(cn) and cn < cost:
                rel = (cost - cn) / max(cost, 1e-30)
                x, r, cost = xn, rn, cn
                lam = max(lam * .3, 1e-10)
                improved = True
                break
            lam *= 5
        if not improved or (improved and rel < 1e-12):
            break
    return x, r


class Problem:
    """Small bundle adjustment: named parameter blocks plus weighted residuals."""

    def __init__(self):
        self.x0 = []
        self.index = {}
        self.res = []
        self.x = None

    def add(self, name, values):
        self.index[name] = (len(self.x0), len(values))
        self.x0 += [float(v) for v in values]
        return name

    def get(self, name, x=None):
        x = self.x if x is None else x
        if x is None:
            x = np.array(self.x0)
        i, n = self.index[name]
        return np.array(x[i:i + n])

    def _point(self, p, x):
        return self.get(p, x) if isinstance(p, str) else np.asarray(p, float)

    def _cam(self, c, x):
        """A camera is a block name (free) or a fixed parameter vector."""
        return self.get(c, x) if isinstance(c, str) else cam9(c)

    @staticmethod
    def _name(c):
        return c if isinstance(c, str) else 'fixed'

    def obs(self, cam, size, point, uv, sigma=2.0, label=None):
        """Pixel observation of a 3D point (a block name or a fixed xyz)."""
        W, H = size
        uv = np.asarray(uv, float)
        self.res.append((lambda x: (project(self._cam(cam, x), self._point(point, x), W, H)[0] - uv) / sigma,
                         label or ('obs %s %s' % (self._name(cam), point if isinstance(point, str) else 'anchor')), 'px', sigma))

    def prior(self, name, idx, value, sigma, label=None):
        self.res.append((lambda x: np.array([(self.get(name, x)[idx] - value) / sigma]),
                         label or ('prior %s[%d]' % (name, idx)), 'unit', sigma))

    def tie(self, a, b, sigma, label=None):
        """Two blocks should be equal within sigma."""
        self.res.append((lambda x: (self.get(a, x) - self.get(b, x)) / sigma, label or ('tie %s %s' % (a, b)), 'unit', sigma))

    def direction(self, cam, size, axis, p1, p2, sigma=1.5, label=None):
        """Image segment p1-p2 is parallel to the 3D direction `axis`."""
        W, H = size
        p1 = np.array([p1[0], p1[1], 1.0])
        p2 = np.array([p2[0], p2[1], 1.0])
        m = (p1 + p2) / 2

        def f(x):
            l = np.cross(m, vanishing_point(self._cam(cam, x), axis, W, H))
            return np.array([(l @ p1) / max(1e-12, math.hypot(l[0], l[1])) / sigma])
        self.res.append((f, label or ('dir %s' % self._name(cam)), 'px', sigma))

    def line(self, cam, size, A, B, uv, sigma=3.0, label=None):
        """Pixel uv lies on the image of the 3D line through A and B (block names or fixed xyz)."""
        W, H = size
        uvh = np.array([uv[0], uv[1], 1.0])

        def f(x):
            c = self._cam(cam, x)
            pa = project(c, self._point(A, x), W, H)[0]
            pb = project(c, self._point(B, x), W, H)[0]
            l = np.cross([pa[0], pa[1], 1.0], [pb[0], pb[1], 1.0])
            return np.array([(l @ uvh) / max(1e-12, math.hypot(l[0], l[1])) / sigma])
        self.res.append((f, label or ('line %s' % self._name(cam)), 'px', sigma))

    def circle(self, cam, size, centre, normal_angles, radius, uv, sigma=.004, label=None):
        """Rim point of a circle. normal_angles block: (pitch, yaw); see circle_normal.
        radius: a number, or (block name, offset)."""
        W, H = size

        def f(x):
            c = self._point(centre, x)
            n = circle_normal(self.get(normal_angles, x))
            rad = radius if isinstance(radius, (int, float)) else self.get(radius[0], x)[0] + radius[1]
            q = ray_plane_general(self._cam(cam, x), uv[0], uv[1], W, H, c, n)
            return np.array([(np.linalg.norm(q - c) - rad) / sigma])
        self.res.append((f, label or ('circle %s' % self._name(cam)), 'm', sigma))

    def residuals(self, x):
        return np.concatenate([np.atleast_1d(f(x)) for f, *_ in self.res])

    def solve(self, iters=400):
        self.x, r = lm(self.residuals, self.x0, iters)
        return self.x

    def report(self, worst=12):
        rows = []
        for f, label, unit, sigma in self.res:
            v = np.atleast_1d(f(self.x)) * sigma
            rows.append((float(np.linalg.norm(v)), label, unit))
        px = [r[0] for r in rows if r[2] == 'px']
        print('residuals: %d terms, pixel rms %.2f, max %.2f' % (len(rows), float(np.sqrt(np.mean(np.square(px)))) if px else 0, max(px) if px else 0))
        for v, label, unit in sorted(rows, key=lambda r: -r[0] if r[2] == 'px' else 0)[:worst]:
            print('   %8.3f %-4s %s' % (v, unit, label))
        return rows


def circle_normal(a):
    """Axis of a rear-facing circle such as the steering wheel: pitch tilts it upwards, yaw turns it about Z."""
    pitch, yaw = float(a[0]), float(a[1])
    n = np.array([0.0, -math.cos(pitch), math.sin(pitch)])
    c, s = math.cos(yaw), math.sin(yaw)
    return np.array([c * n[0] - s * n[1], s * n[0] + c * n[1], n[2]])


def triangulate(rays):
    """Least-squares point closest to several rays [(origin, direction), ...]."""
    A = np.zeros((3, 3))
    b = np.zeros(3)
    for o, d in rays:
        d = np.asarray(d, float) / np.linalg.norm(d)
        M = np.eye(3) - np.outer(d, d)
        A += M
        b += M @ np.asarray(o, float)
    return np.linalg.solve(A, b)

# ---------------------------------------------------------------- Blender objects

def frame():
    return bpy.data.objects[FRAME]


def make_camera(name, cam, size, image_rel=None, note='', collection='00_REFERENCE'):
    cam = cam9(cam)
    W, H = size
    old = bpy.data.objects.get(name)
    if old:
        data = old.data
        bpy.data.objects.remove(old, do_unlink=True)
        if data.users == 0:
            bpy.data.cameras.remove(data)
    cd = bpy.data.cameras.new(name)
    cd.sensor_fit = 'HORIZONTAL'
    cd.sensor_width = 36
    cd.lens = cam[6] * 36 / W
    cd.shift_x = -cam[7] / W
    cd.shift_y = cam[8] / W
    cd.clip_start = .05
    cd.clip_end = 300
    o = bpy.data.objects.new(name, cd)
    bpy.data.collections[collection].objects.link(o)
    o.parent = frame()
    o.location = cam[0:3]
    o.rotation_euler = Euler(cam[3:6], 'XYZ')
    o['z31_cam'] = json.dumps({'cam': [float(v) for v in cam], 'size': [W, H], 'image': image_rel})
    o['note'] = note
    if image_rel:
        img = bpy.data.images.load(image_path(image_rel), check_existing=True)
        cd.show_background_images = True
        bg = cd.background_images.new()
        bg.image = img
        bg.alpha = .6
    return o


def camera_params(name):
    d = json.loads(bpy.data.objects[name]['z31_cam'])
    return np.array(d['cam']), tuple(d['size']), d['image']


def overlay(cam_name, out_name, collections=('20_EXTERIOR',), mode='single', color=(.1, 1, .2), fill=.28, scale=2, hide=()):
    """Render the given collections through a solved camera and composite them over its photo."""
    cam, (W, H), image_rel = camera_params(cam_name)
    sc = bpy.context.scene
    sc.camera = bpy.data.objects[cam_name]
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W // scale, H // scale, 100
    try:
        sc.render.engine = 'BLENDER_WORKBENCH'
    except TypeError as e:
        print(e)
    sc.render.film_transparent = True
    sh = sc.display.shading
    sh.light = 'FLAT'
    sh.color_type = 'SINGLE' if mode == 'single' else 'OBJECT'
    sh.single_color = (1, 1, 1)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    state = {c.name: c.hide_render for c in sc.collection.children}
    hidden = [o for o in bpy.data.objects if o.name in hide and not o.hide_render]
    for c in sc.collection.children:
        c.hide_render = c.name not in collections
    for o in hidden:
        o.hide_render = True
    tmp = os.path.join(bpy.app.tempdir, 'z31_overlay_tmp.png')
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    for c in sc.collection.children:
        c.hide_render = state[c.name]
    for o in hidden:
        o.hide_render = False
    r = bpy.data.images.load(tmp, check_existing=False)
    w, h = r.size
    a = np.empty(w * h * 4, np.float32)
    r.pixels.foreach_get(a)
    a = a.reshape(h, w, 4)[::-1]
    bpy.data.images.remove(r)
    photo = load_px(image_rel)[::scale, ::scale, :3][:h, :w].copy()
    mask = a[:, :, 3] > .5
    rgb = a[:, :, :3]
    diff = np.zeros(mask.shape, bool)
    for dy, dx in ((1, 0), (0, 1)):
        d = (np.abs(rgb - np.roll(rgb, (dy, dx), (0, 1))).sum(2) > .06) | (mask != np.roll(mask, (dy, dx), (0, 1)))
        diff |= d
    edge = diff.copy()
    edge[1:, :] |= diff[:-1, :]
    edge[:, 1:] |= diff[:, :-1]
    out = photo.copy()
    if mode == 'single':
        col = np.array(color, np.float32)
        out[mask] = out[mask] * (1 - fill) + col * fill
        out[edge] = col
    else:
        out[mask] = out[mask] * (1 - fill) + rgb[mask] * fill
        em = edge & (mask | np.roll(mask, 1, 0) | np.roll(mask, 1, 1))
        bright = np.clip(rgb * 1.0, 0, 1)
        out[em] = np.where(mask[em][:, None], bright[em], 1.0)
    return save_px(out, os.path.join(OVERLAYS, out_name + '.png'))

# ---------------------------------------------------------------- exterior blockout

def build_body(stations, name='BLOCK_body', note=''):
    """Loft a proportion shell. station = (Y, w, zb, zm, wb, zbelt, wt, zte, zt): max half width, underside,
    height of max width, shoulder half width and height, top-edge half width and height, top centre height."""
    old = bpy.data.objects.get(name)
    if old:
        me = old.data
        bpy.data.objects.remove(old, do_unlink=True)
        if me.users == 0:
            bpy.data.meshes.remove(me)
    bm = bmesh.new()
    rings = []
    for (Y, w, zb, zm, wb, zbelt, wt, zte, zt) in stations:
        half = [(0, zb), (max(w - .06, w * .8), zb), (w, zb + (zm - zb) * .45), (w, zm), (wb, zbelt), (wt, zte), (wt * .5, zt - (zt - zte) * .25), (0, zt)]
        rings.append([bm.verts.new((x, Y, z)) for x, z in half] + [bm.verts.new((-x, Y, z)) for x, z in reversed(half[1:-1])])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.data.collections['20_EXTERIOR'].objects.link(o)
    o.parent = frame()
    m = o.modifiers.new('Subsurf', 'SUBSURF')
    m.levels = 2
    m.render_levels = 2
    o['note'] = note
    o['stations'] = json.dumps([list(s) for s in stations])
    return o

# ---------------------------------------------------------------- generic primitives for blockouts

def _replace(name):
    old = bpy.data.objects.get(name)
    if old:
        data = old.data
        bpy.data.objects.remove(old, do_unlink=True)
        if data is not None and data.users == 0 and isinstance(data, bpy.types.Mesh):
            bpy.data.meshes.remove(data)


def mesh_object(name, verts, faces, collection, color=(.8, .8, .8, 1), note='', smooth=False, subsurf=0):
    _replace(name)
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    bpy.data.collections[collection].objects.link(o)
    o.parent = frame()
    o.color = color
    o['note'] = note
    if subsurf:
        m = o.modifiers.new('Subsurf', 'SUBSURF')
        m.levels = subsurf
        m.render_levels = subsurf
    return o


def loft(name, rings, collection, cap=True, closed=True, **kw):
    """rings: list of equally long point lists."""
    n = len(rings[0])
    verts = [p for r in rings for p in r]
    faces = []
    for j in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            faces.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
    if cap and closed:
        faces += [tuple(range(n - 1, -1, -1)), tuple((len(rings) - 1) * n + i for i in range(n))]
    return mesh_object(name, verts, faces, collection, **kw)


def box(name, lo, hi, collection, **kw):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return mesh_object(name, v, f, collection, **kw)


def torus(name, centre, normal, major, minor, collection, seg=48, ring=10, **kw):
    n = np.asarray(normal, float)
    n /= np.linalg.norm(n)
    a = np.cross(n, (1, 0, 0))
    if np.linalg.norm(a) < 1e-6:
        a = np.cross(n, (0, 1, 0))
    a /= np.linalg.norm(a)
    b = np.cross(n, a)
    c = np.asarray(centre, float)
    rings = []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        radial = math.cos(t) * a + math.sin(t) * b
        rings.append([c + (major + minor * math.cos(2 * math.pi * j / ring)) * radial + minor * math.sin(2 * math.pi * j / ring) * n for j in range(ring)])
    rings.append(rings[0])
    return loft(name, rings, collection, cap=False, smooth=True, **kw)


ns = types.SimpleNamespace(**{k: v for k, v in globals().items() if not k.startswith('__')})
bpy.app.driver_namespace['z31'] = ns
print('z31 tools loaded from', __file__)
