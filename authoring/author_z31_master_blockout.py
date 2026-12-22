"""Cabin proportion blockout for authoring/Z31-300ZX-master.blend.

Run in the live Blender through Blender MCP, after z31_master_tools.py and solve_z31_interior_cameras.py:

    PATH = r'<project>/authoring/author_z31_master_blockout.py'
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Simple coloured volumes placed on the solved hard points (authoring/z31_interior_hardpoints.json). They are
scaffolding for checking proportions against the photos, not final geometry. Every BLK_* object carries a
'basis' note saying which of its dimensions are solved and which are estimates.
"""
import bpy, json, math, os
import numpy as np

z = bpy.app.driver_namespace['z31']
HP = json.load(open(os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json'), encoding='utf8'))
PT = {k: np.array(v) for k, v in HP['points'].items()}
WHEEL = HP['steering_wheel']
INT = '10_INTERIOR'
for o in [o for o in bpy.data.collections[INT].objects if o.name.startswith('BLK_')]:
    data = o.data
    bpy.data.objects.remove(o, do_unlink=True)
    if data is not None and data.users == 0:
        bpy.data.meshes.remove(data)

FLOOR = 0.21          # estimate: sill underside 0.16 m plus floor structure
SEAT_X = abs(WHEEL['centre'][0])


def note(o, basis):
    o['basis'] = basis
    return o


def prism_x(name, profile, x0, x1, color, basis):
    """Extrude a (Y, Z) profile along X."""
    rings = [[(x, y, zz) for (y, zz) in profile] for x in (x0, x1)]
    return note(z.loft(name, rings, INT, color=color), basis)


def quad(name, corners, color, basis):
    return note(z.mesh_object(name, corners, [(0, 1, 2, 3)], INT, color=color), basis)


# ---- floor, console, shifter
note(z.box('BLK_floor', (-0.72, -2.05, FLOOR - .04), (0.72, -0.72, FLOOR), INT, color=(.15, .15, .17, 1)), 'estimate')
sb, kn, lid = PT['shifter_shaft_base'], PT['knob_A'], PT['armrest_lid_front_left']
# Armrest lid corners seen only in rm-es19-11: put them on the lid's solved height.
CAM11, S11 = HP['cameras']['rm11']['params'], tuple(HP['cameras']['rm11']['size'])
lid_fr = z.ray_plane(CAM11, 1206.5, 644, *S11, 2, lid[2])
lid_rr = z.ray_plane(CAM11, 1430, 700, *S11, 2, lid[2])
lid_rl = z.ray_plane(CAM11, 1350, 772.5, *S11, 2, lid[2])
print('armrest lid corners on Z=%.3f: front right %s, rear right %s, rear left %s' % (lid[2], np.round(lid_fr, 3), np.round(lid_rr, 3), np.round(lid_rl, 3)))
# The lid covers only the driver's side of the rear console; the parking brake sits to its right.
CX0, CX1 = float(lid[0]), 0.125
LID_X1 = float((lid_fr[0] + lid_rr[0]) / 2)
LID_REAR = -1.75      # estimate: the seat bolster hides the lid's rear end in the photo (visible to about Y -1.61)
z.mesh_object('BLK_console', [(CX0, -0.97, FLOOR), (CX1, -0.97, FLOOR), (CX1, lid[1], FLOOR), (CX0, lid[1], FLOOR),
                              (CX0, -0.97, sb[2]), (CX1, -0.97, sb[2]), (CX1, lid[1], kn[2] + .005), (CX0, lid[1], kn[2] + .005)],
              [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], INT, color=(.15, .35, .9, 1))['basis'] = 'top heights and left edge solved; right edge and front end estimated'
note(z.box('BLK_armrest', (CX0, LID_REAR, FLOOR), (LID_X1, lid[1], lid[2]), INT, color=(.35, .65, 1, 1)), 'front-left top corner solved; right edge measured in one photo on the solved lid height; rear end estimated')
note(z.box('BLK_console_rear', (LID_X1, LID_REAR, FLOOR), (CX1, lid[1], kn[2] + .005), INT, color=(.15, .35, .9, 1)), 'estimate: console continues beside the lid, carrying the parking brake')
note(z.box('BLK_shifter', (sb[0] - .02, sb[1] - .025, sb[2]), (sb[0] + .02, sb[1] + .025, sb[2] + .17), INT, color=(1, .9, .1, 1)), 'base solved; handle height estimated')
for k in ('knob_A', 'knob_B'):
    p = PT[k]
    note(z.box('BLK_' + k, (p[0] - .015, p[1] - .015, p[2] - .03), (p[0] + .015, p[1] + .015, p[2]), INT, color=(1, 1, 1, 1)), 'solved')

# ---- dash, centre stack, cluster
vt, vb = PT['centre_vent_TL'], PT['centre_vent_BL']
gz = PT['gauge_left_centre'][2]
face_top, face_bot = (vt[1], vt[2] + .02), (vb[1] - .005, vb[2] - .015)
DASH = [(-0.68, .84), (face_top[0] - .01, .845), face_top, face_bot, (face_bot[0] + .045, face_bot[1] - .01), (-0.90, .55), (-0.70, .55)]
prism_x('BLK_dash', DASH, -0.72, 0.72, (1, .5, .1, 1), 'face position from the centre vent and gauges; top, depth and lower edge estimated; real dash is not a straight extrusion')
lc, lev = PT['lcd_TL'], PT['hvac_lever']
z.mesh_object('BLK_stack', [(0.0, lc[1], .69), (0.235, lc[1] + .01, .69), (0.26, lev[1], .49), (-0.03, lev[1] - .01, .49),
                            (0.0, -0.75, .69), (0.235, -0.75, .69), (0.26, -0.75, .49), (-0.03, -0.75, .49)],
              [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], INT, color=(.6, .3, .9, 1))['basis'] = 'face depth from the clock display and heater lever; width and height estimated'
quad('BLK_centre_vent', [PT['centre_vent_' + k] + np.array([0, -.004, 0]) for k in ('TL', 'TR', 'BR', 'BL')], (.2, 1, .3, 1), 'solved corners')
quad('BLK_clock_display', [PT['lcd_' + k] + np.array([0, -.004, 0]) for k in ('TL', 'TR', 'BR', 'BL')], (.2, 1, 1, 1), 'solved corners')
for k in ('gauge_left_centre', 'gauge_right_centre'):
    note(z.torus('BLK_' + k.replace('_centre', ''), PT[k] + np.array([0, -.004, 0]), (0, -1, .35), .045, .004, INT, seg=32, ring=6, color=(.1, .9, 1, 1)), 'centre solved; 90 mm diameter estimated')
pod = (PT['pod_defog_icon'] + PT['pod_fog_icon']) / 2
wx = WHEEL['centre'][0]
half = abs(pod[0] - wx) - .045                       # the cowl sits between the two switch pods
COWL = [(-0.80, .86), (pod[1] - .02, .89), (pod[1] - .02, .715), (-0.80, .715)]
prism_x('BLK_cluster_cowl', COWL, wx - half, wx + half, (.9, .15, .15, 1), 'width from the pod positions; height and depth estimated')
for side, nm in ((1, 'right'), (-1, 'left')):
    cx = wx + side * (pod[0] - wx)
    note(z.box('BLK_pod_' + nm, (cx - .04, pod[1], pod[2] - .055), (cx + .04, pod[1] + .06, pod[2] + .04), INT, color=(1, .5, .8, 1)),
         'right pod face solved from its two icons; left pod mirrored about the wheel axis' if side < 0 else 'face solved from its two icons; box size estimated')

# ---- steering wheel
c, axis = np.array(WHEEL['centre']), np.array(WHEEL['axis'])
note(z.torus('BLK_wheel_rim', c, axis, WHEEL['grip_centre_radius'], .0145, INT, color=(1, 1, 1, 1)), 'solved: centre, axis and radius')
note(z.torus('BLK_wheel_hub', c + .02 * axis, axis, .055, .022, INT, seg=24, ring=8, color=(.6, .6, .6, 1)), 'estimate')
a = np.cross(axis, (1, 0, 0)); a /= np.linalg.norm(a)
col = [[c - t * axis + .03 * (math.cos(q) * np.array([1.0, 0, 0]) + math.sin(q) * a) for q in np.linspace(0, 2 * math.pi, 8, endpoint=False)] for t in (0.0, 0.30)]
note(z.loft('BLK_column', col, INT, color=(.4, .4, .4, 1)), 'direction solved; length estimated')

# ---- seats (single-photo measurements in rm-es19-11 on the assumed seat centre planes)
for side, nm in ((-1, 'driver'), (1, 'passenger')):
    x0, x1 = side * SEAT_X - .25, side * SEAT_X + .25
    CUSHION = [(-1.26, .44), (-1.30, .455), (-1.74, .37), (-1.76, .25), (-1.28, .25)]
    BACK = [(-1.69, .37), (-1.80, .86), (-1.84, 1.04), (-1.94, 1.03), (-1.92, .84), (-1.82, .33)]
    prism_x('BLK_seat_%s_cushion' % nm, CUSHION, x0, x1, (.1, .7, .6, 1), 'front edge and top height measured in one photo on an assumed centre plane; length, width and thickness estimated')
    prism_x('BLK_seat_%s_back' % nm, BACK, x0 + .02, x1 - .02, (.1, .55, .5, 1), 'one point on the back measured in one photo; recline, height and thickness estimated')

# ---- passenger door trim
bz = [PT['door_bezel_' + k] for k in ('TL', 'TR', 'BR', 'BL')]
DX = float(np.mean([b[0] for b in bz]))
quad('BLK_door_passenger_trim', [(DX + .01, -0.80, .30), (DX + .01, -1.86, .30), (DX + .01, -1.86, .845), (DX + .01, -0.80, .825)], (.55, .35, .2, 1), 'plane from the handle bezel (which carries a 0.715 m prior); outline estimated from the exterior shut lines')
quad('BLK_door_handle_bezel', [b + np.array([-.004, 0, 0]) for b in bz], (1, 1, .3, 1), 'solved corners')
sw = (PT['door_switch_rear'] + PT['door_switch_front']) / 2
note(z.box('BLK_door_armrest', (sw[0] - .03, -1.75, sw[2] - .09), (DX + .01, -0.98, sw[2]), INT, color=(.75, .5, .3, 1)), 'top height and inboard edge from the two window switches; length estimated')

# ---- driver eye estimate
e = bpy.data.objects.get('HP_driver_eye')
if e:
    e.location = (wx, -1.60, 1.00)
    e['note'] = 'Estimate: seat cushion top measured at 0.40 to 0.44 m, eye about 0.58 m above it. Not solved.'
bpy.ops.wm.save_mainfile()
print('blockout objects:', sorted(o.name for o in bpy.data.collections[INT].objects if o.name.startswith('BLK_')))
