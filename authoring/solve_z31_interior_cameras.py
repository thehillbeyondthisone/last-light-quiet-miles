"""Solve the interior photo cameras and matched cabin points for authoring/Z31-300ZX-master.blend.

Run in the live Blender through Blender MCP, after z31_master_tools.py has been loaded:

    PATH = r'<project>/authoring/solve_z31_interior_cameras.py'
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH})

Photos
  rm11  evidence/z31-reference/rm-sothebys-es19/rm-es19-11.webp   master car, Nikon D4S, 24 mm, centred 4:3 crop
  wc14  evidence/z31-reference/wikimedia-commons/wc-14.jpg        another 1984 Anniversary car, iPhone XR, 1.85x zoom
  rm07  exterior, already solved; shows the top of the steering wheel through the driver's window (same car, same day)
  rm05  exterior, already solved; shows the passenger door mirror

All pixel picks were read by eye from gridded crops, so expect 2 to 4 px of noise in rm11 and 5 to 12 px in wc14.
"""
import bpy, math, json
import numpy as np

z = bpy.app.driver_namespace['z31']
S11, S14, SEXT = (1920, 1440), (3840, 2560), (1920, 1440)
IMG11, IMG14 = 'rm-sothebys-es19/rm-es19-11.webp', 'wikimedia-commons/wc-14.jpg'
cam05 = z.camera_params('SOLVED_cam_rm05_front_right')[0]
cam07 = z.camera_params('SOLVED_cam_rm07_rear_left')[0]
F11 = 24 / 36 * (1440 * 4000 / 2662)                    # EXIF 24 mm on a 36 mm sensor, full frame 2164 px wide at this scale
F14 = 4.25 / 0.0014 * (63 / 34) * (3840 / 4032)         # iPhone XR 4.25 mm, 1.4 um pixels, digital zoom 63/34

# Steering wheel rim, centre line of the grip, eight points round the ellipse.
RIM11 = [(530, 208), (348, 278), (287, 500), (358, 713), (520, 782), (689, 690), (763, 470), (670, 270)]
RIM14 = [(860, 724), (322, 1000), (174, 1600), (444, 2180), (960, 2360), (1440, 2040), (1546, 1500), (1340, 938)]
# rm07: highlight along the outer edge of the rim, seen through the driver's window.
ARC07 = [(818, 930), (820, 920), (825, 911.25), (832.5, 905), (842.5, 901.5), (852.5, 902), (862.5, 906.25), (870, 912.5), (876.25, 921.25), (880, 930)]

# Matched fixed cabin features: name -> (pixel in rm11, pixel in wc14, sigma rm11, sigma wc14)
SHARED = {
    'gauge_left_centre':   ((700.8, 259.2), (1438, 950), 5, 14),
    'gauge_right_centre':  ((776.2, 224.2), (1683, 875), 5, 14),
    'centre_vent_TL':      ((800.0, 158.3), (1762, 682), 3, 10),
    'centre_vent_TR':      ((837.3, 144.0), (1895, 650), 3, 10),
    'centre_vent_BR':      ((880.7, 234.0), (2012, 938), 3, 10),
    'centre_vent_BL':      ((843.3, 252.7), (1885, 982), 3, 10),
    'pod_defog_icon':      ((563.3, 300.7), (1000, 1005), 3, 8),
    'pod_fog_icon':        ((581.0, 333.3), (1040, 1108), 3, 8),
    'lcd_TL':              ((770.0, 322.7), (1648, 1165), 3, 9),
    'lcd_TR':              ((808.3, 306.0), (1762, 1128), 3, 9),
    'lcd_BR':              ((813.3, 326.7), (1772, 1200), 3, 9),
    'lcd_BL':              ((774.0, 344.0), (1656, 1227), 3, 9),
    'button_under_lcd':    ((783.3, 356.7), (1681, 1265), 3, 9),
    'hvac_lever':          ((790.0, 396.7), (1705, 1395), 4, 12),
    'knob_A':              ((1033.5, 648.5), (2393, 2188), 3, 9),
    'knob_B':              ((1011.5, 671.0), (2308, 2238), 3, 9),
    'shifter_shaft_top':   ((851.0, 562.5), (1850, 1895), 4, 12),
    'shifter_shaft_base':  ((861.5, 592.5), (1872, 2015), 4, 12),
    'window_toggle_1':     ((1100.0, 680.0), (2600, 2285), 4, 12),
    'window_toggle_2':     ((1077.5, 702.5), (2520, 2350), 4, 12),
    'armrest_lid_front_left': ((1156.5, 711.5), (2713, 2332), 4, 12),
    'shift_plate_rear_right': ((987.5, 625.0), (2240, 2110), 5, 14),
    'door_strap_cap':      ((1183.0, 178.5), (2986, 832), 3, 9),
    'door_bezel_TL':       ((1266.5, 141.0), (3252, 712), 3, 9),
    'door_bezel_TR':       ((1362.5, 159.0), (3565, 760), 3, 9),
    'door_bezel_BR':       ((1356.0, 199.0), (3543, 890), 3, 9),
    'door_bezel_BL':       ((1264.0, 186.0), (3257, 850), 3, 9),
    'door_switch_rear':    ((1174.0, 269.0), (2972, 1103), 4, 12),
    'door_switch_front':   ((1135.0, 247.5), (2850, 1032), 4, 12),
    'door_strap_bottom':   ((1272.5, 322.5), (3290, 1283), 5, 15),
}
# Dropped: the passenger side vent ends. The same corners could not be identified reliably in both photos.

# Third photo for checking: wc08, Canon EOS 600D (22.3 mm wide sensor), 33 mm, another 1984/85 car with a red interior.
IMG08, S08 = 'wikimedia-commons/wc-08.jpg', (3840, 2560)
F08 = 33 / 22.3 * 3840
SHARED08 = {
    'gauge_left_centre': ((2835, 766), 14), 'gauge_right_centre': ((3163, 704), 14),
    'centre_vent_TL': ((3305, 502), 10), 'centre_vent_TR': ((3485, 475), 10), 'centre_vent_BR': ((3580, 810), 10), 'centre_vent_BL': ((3412, 842), 10),
    'pod_defog_icon': ((2275, 758), 8), 'pod_fog_icon': ((2305, 870), 8),
    'lcd_TL': ((3116, 1054), 9), 'lcd_TR': ((3256, 1030), 9), 'lcd_BR': ((3266, 1086), 9), 'lcd_BL': ((3124, 1114), 9),
    'button_under_lcd': ((3140, 1164), 9), 'hvac_lever': ((3160, 1320), 14), 'shifter_shaft_base': ((3220, 2040), 14),
}

# Position priors for matched points (name, axis, value, sigma in metres). The two cameras stand only about
# 0.25 m apart, so depth is weak without them. The passenger door trim sits inboard of the glass plane (X 0.80).
POINT_PRIORS = [
    ('door_bezel_TL', 0, 0.715, 0.03), ('door_bezel_TR', 0, 0.715, 0.03), ('door_bezel_BR', 0, 0.715, 0.03), ('door_bezel_BL', 0, 0.715, 0.03),
    ('door_strap_cap', 0, 0.70, 0.04), ('door_switch_rear', 0, 0.63, 0.05), ('door_switch_front', 0, 0.63, 0.05),
    ('knob_A', 0, 0.0, 0.08), ('knob_B', 0, 0.0, 0.08), ('armrest_lid_front_left', 0, -0.08, 0.05),
]

# Shell ties (from the exterior solve). The inner belt line of the passenger door, front and rear.
BELT_A, BELT_B = (0.755, -0.972, 0.830), (0.755, -1.847, 0.856)
BELT11 = [(1100, 34), (1220, 46), (1315, 56), (1420, 70)]
BELT14 = [(2900, 408), (3300, 432), (3700, 462)]
WINDOW_CORNER = ((0.775, -0.972, 0.828), (2812, 402))     # passenger glass, front lower corner, seen in wc14
MIRROR05, MIRROR14 = (817, 909), (3010, 300)              # passenger door mirror, housing centre / glass centre

# wc08 steering wheel rim (read from a half-size view, so about 15 px of noise)
RIM08 = [(1834, 374), (1277, 637), (1043, 1248), (1229, 1853), (1920, 2185), (2557, 1939), (2723, 1229), (2473, 649)]

# Options; pre-set them in the globals passed to exec() to try alternatives.
R_GRIP = globals().get('R_GRIP', 0.176)                    # grip centre-line radius to start from
R_SIGMA = globals().get('R_SIGMA', 0.005)                  # how firmly to hold it
DOOR_SIGMA_SCALE = globals().get('DOOR_SIGMA_SCALE', 1.0)  # loosen the door trim prior
APPLY = globals().get('APPLY', True)                       # write cameras, empties and JSON
POINT_PRIORS = [(n, a, v, s * DOOR_SIGMA_SCALE if n.startswith('door') else s) for n, a, v, s in POINT_PRIORS]

XW, PITCH0, R_OUTER_EXTRA = -0.365, math.radians(22), 0.014
top = z.ray_plane(cam07, 846, 901, *SEXT, 0, XW)
PW0 = top - (R_GRIP + R_OUTER_EXTRA) * np.array([0, math.sin(PITCH0), math.cos(PITCH0)])
print('rm07 rim top on X=%.3f: %s  ->  wheel centre start %s' % (XW, np.round(top, 3), np.round(PW0, 3)))


def build(stage, start=None, points=None):
    p = z.Problem()
    if start is None:
        C11 = PW0 + np.array([-0.40, -0.70, 0.65])
        C14 = PW0 + np.array([-0.63, -0.90, 0.36])
        p.add('cam11', list(C11) + z.look_at(C11, PW0 + np.array([0.42, -0.15, -0.30])) + [F11, 0, 0])
        p.add('cam14', list(C14) + z.look_at(C14, PW0 + np.array([0.365, 0.25, -0.05])) + [F14, 0, 0])
        p.add('wheel', PW0)
        p.add('wheel_n', [PITCH0, 0])
        p.add('wheel_r', [R_GRIP])
        p.add('wheel14', PW0)
        p.add('wheel14_n', [PITCH0, 0])
        p.add('mirror', [0.95, -0.93, 0.90])
    else:
        for k in ('cam11', 'cam14', 'wheel', 'wheel_n', 'wheel_r', 'wheel14', 'wheel14_n', 'mirror'):
            p.add(k, start.get(k))
    # intrinsics
    p.prior('cam11', 6, F11, 20, 'rm11 focal prior')
    p.prior('cam11', 7, 0, 10, 'rm11 cx prior')
    p.prior('cam11', 8, 0, 10, 'rm11 cy prior')
    p.prior('cam14', 6, F14, 100, 'wc14 focal prior')
    p.prior('cam14', 7, 0, 30, 'wc14 cx prior')
    p.prior('cam14', 8, 0, 150, 'wc14 cy prior')
    # steering wheel
    tight = stage == 1
    p.prior('wheel', 0, XW, 0.02, 'wheel centre X prior')
    if tight:
        p.prior('wheel', 1, PW0[1], 0.01, 'wheel centre Y start')
        p.prior('wheel', 2, PW0[2], 0.01, 'wheel centre Z start')
    p.prior('wheel_r', 0, R_GRIP, R_SIGMA, 'grip radius prior')
    for blk in ('wheel_n', 'wheel14_n'):
        p.prior(blk, 0, PITCH0, math.radians(5 if tight else 10), blk + ' pitch prior')
        p.prior(blk, 1, 0, math.radians(2), blk + ' yaw prior')
    p.tie('wheel14', 'wheel', 0.02, 'wc14 wheel near rm11 wheel')
    for i, uv in enumerate(RIM11):
        p.circle('cam11', S11, 'wheel', 'wheel_n', ('wheel_r', 0), uv, .004, 'rm11 rim %d' % i)
    for i, uv in enumerate(RIM14):
        p.circle('cam14', S14, 'wheel14', 'wheel14_n', ('wheel_r', 0), uv, .004, 'wc14 rim %d' % i)
    for i, uv in enumerate(ARC07):
        p.circle(cam07, SEXT, 'wheel', 'wheel_n', ('wheel_r', R_OUTER_EXTRA), uv, .006, 'rm07 rim arc %d' % i)
    # shell ties
    for i, uv in enumerate(BELT11):
        p.line('cam11', S11, BELT_A, BELT_B, uv, 15, 'rm11 belt line %d' % i)
    for i, uv in enumerate(BELT14):
        p.line('cam14', S14, BELT_A, BELT_B, uv, 40, 'wc14 belt line %d' % i)
    p.obs('cam14', S14, WINDOW_CORNER[0], WINDOW_CORNER[1], 50, 'wc14 window corner')
    p.obs(cam05, SEXT, 'mirror', MIRROR05, 6, 'rm05 mirror')
    p.obs('cam14', S14, 'mirror', MIRROR14, 60, 'wc14 mirror')
    p.prior('mirror', 0, 0.97, 0.06, 'mirror X prior')
    if points is not None:
        for name, (uv11, uv14, s11, s14) in SHARED.items():
            p.add('pt:' + name, points[name])
            p.obs('cam11', S11, 'pt:' + name, uv11, s11, 'rm11 ' + name)
            p.obs('cam14', S14, 'pt:' + name, uv14, s14, 'wc14 ' + name)
        for name, axis, value, sigma in POINT_PRIORS:
            p.prior('pt:' + name, axis, value, sigma, 'prior %s %s' % (name, 'XYZ'[axis]))
    return p


def show(p, title):
    print('=====', title)
    p.report(10)
    for k, S in (('cam11', S11), ('cam14', S14)):
        c = p.get(k)
        print('%s C %s  euler %s  f %.1f  pp %s' % (k, np.round(c[:3], 3), np.round(np.degrees(c[3:6]), 1), c[6], np.round(c[7:9], 1)))
    print('wheel centre %s  pitch %.1f yaw %.1f  grip radius %.4f' % (np.round(p.get('wheel'), 3), *np.degrees(p.get('wheel_n')), p.get('wheel_r')[0]))
    print('wc14 wheel   %s  pitch %.1f yaw %.1f' % (np.round(p.get('wheel14'), 3), *np.degrees(p.get('wheel14_n'))))
    print('mirror', np.round(p.get('mirror'), 3))


p1 = build(1)
p1.solve()
show(p1, 'stage 1: cameras from the wheel and shell ties')

tri = {}
for name, (uv11, uv14, s11, s14) in SHARED.items():
    r1 = z.ray(p1.get('cam11'), uv11[0], uv11[1], *S11)
    r2 = z.ray(p1.get('cam14'), uv14[0], uv14[1], *S14)
    tri[name] = z.triangulate([r1, r2])

p2 = build(2, start=p1, points=tri)
p2.solve()
show(p2, 'stage 2: cameras and matched points together')
print('--- matched points (X right, Y forward from front axle, Z up from ground), pixel error rm11 / wc14')
RESULT = {}
for name, (uv11, uv14, s11, s14) in SHARED.items():
    P = p2.get('pt:' + name)
    e11 = np.linalg.norm(z.project(p2.get('cam11'), P, *S11)[0] - np.array(uv11))
    e14 = np.linalg.norm(z.project(p2.get('cam14'), P, *S14)[0] - np.array(uv14))
    RESULT[name] = [float(v) for v in P]
    print('  %-26s %7.3f %7.3f %7.3f    %5.1f / %5.1f' % (name, P[0], P[1], P[2], e11, e14))
bpy.app.driver_namespace['z31_interior_solve'] = p2
bpy.app.driver_namespace['z31_interior_points'] = RESULT

# ---- independent check: fit only the camera of a third photo to the points found above
def pnp08(points, sigma_scale=1.0):
    best = None
    for C0 in ((-1.0, -1.75, 1.05), (-1.2, -1.6, 1.0), (-0.9, -2.0, 1.2), (-1.3, -1.9, 0.9)):
        q = z.Problem()
        q.add('cam08', list(C0) + z.look_at(C0, (0.0, -0.95, 0.75)) + [F08, 0, 0])
        q.prior('cam08', 6, F08, 60, 'wc08 focal prior')
        q.prior('cam08', 7, 0, 20, 'wc08 cx prior')
        q.prior('cam08', 8, 0, 20, 'wc08 cy prior')
        for name, (uv, s) in SHARED08.items():
            q.obs('cam08', S08, points[name], uv, s * sigma_scale, 'wc08 ' + name)
        q.solve()
        cost = float(np.sum(q.residuals(q.x) ** 2))
        if best is None or cost < best[0]:
            best = (cost, q)
    return best[1]


q = pnp08({k: np.array(v) for k, v in RESULT.items()})
print('===== check: wc08 camera fitted to the two-photo points (points held fixed)')
q.report(16)
c = q.get('cam08')
print('cam08 C %s  euler %s  f %.1f  pp %s' % (np.round(c[:3], 3), np.round(np.degrees(c[3:6]), 1), c[6], np.round(c[7:9], 1)))
bpy.app.driver_namespace['z31_cam08_check'] = q
CHECK_RMS = float(np.sqrt(np.mean([np.sum((z.project(c, RESULT[n], *S08)[0] - np.array(uv)) ** 2) for n, (uv, s) in SHARED08.items()])))
print('wc08 check: rms distance %.1f px over %d points' % (CHECK_RMS, len(SHARED08)))

# ---- stage 3: all three photos together
p3 = build(2, start=p2, points={k: np.array(v) for k, v in RESULT.items()})
p3.add('cam08', q.get('cam08'))
p3.prior('cam08', 6, F08, 60, 'wc08 focal prior')
p3.prior('cam08', 7, 0, 20, 'wc08 cx prior')
p3.prior('cam08', 8, 0, 20, 'wc08 cy prior')
for name, (uv, s) in SHARED08.items():
    p3.obs('cam08', S08, 'pt:' + name, uv, s, 'wc08 ' + name)
p3.add('wheel08', p2.get('wheel'))
p3.add('wheel08_n', p2.get('wheel14_n'))
p3.tie('wheel08', 'wheel', 0.02, 'wc08 wheel near rm11 wheel')
p3.prior('wheel08_n', 0, PITCH0, math.radians(10), 'wheel08_n pitch prior')
p3.prior('wheel08_n', 1, 0, math.radians(2), 'wheel08_n yaw prior')
for i, uv in enumerate(RIM08):
    p3.circle('cam08', S08, 'wheel08', 'wheel08_n', ('wheel_r', 0), uv, .006, 'wc08 rim %d' % i)
p3.solve()
show(p3, 'stage 3: three photos together')


def rim_rms(prefix):
    v = [float(np.atleast_1d(f(p3.x))[0] * sigma) for f, label, unit, sigma in p3.res if label.startswith(prefix)]
    return 1000 * float(np.sqrt(np.mean(np.square(v)))), 1000 * float(np.mean(v))


for prefix in ('rm11 rim', 'wc14 rim', 'wc08 rim', 'rm07 rim arc'):
    print('%-14s rim fit: rms %.1f mm, mean %+.1f mm (positive = photo rim larger than model)' % ((prefix,) + rim_rms(prefix)))
print('wc08 wheel   %s  pitch %.1f yaw %.1f' % (np.round(p3.get('wheel08'), 3), *np.degrees(p3.get('wheel08_n'))))
print('SUMMARY grip radius %.4f | door bezel X %.3f | gauge spacing %.3f | cost %.1f' % (
    p3.get('wheel_r')[0], np.mean([p3.get('pt:door_bezel_' + k)[0] for k in ('TL', 'TR', 'BR', 'BL')]),
    np.linalg.norm(p3.get('pt:gauge_left_centre') - p3.get('pt:gauge_right_centre')), float(np.sum(p3.residuals(p3.x) ** 2))))
c = p3.get('cam08')
print('cam08 C %s  euler %s  f %.1f  pp %s' % (np.round(c[:3], 3), np.round(np.degrees(c[3:6]), 1), c[6], np.round(c[7:9], 1)))
print('--- matched points, pixel error rm11 / wc14 / wc08, and movement from the two-photo result in mm')
FINAL = {}
for name, (uv11, uv14, s11, s14) in SHARED.items():
    P = p3.get('pt:' + name)
    e11 = np.linalg.norm(z.project(p3.get('cam11'), P, *S11)[0] - np.array(uv11))
    e14 = np.linalg.norm(z.project(p3.get('cam14'), P, *S14)[0] - np.array(uv14))
    e08 = np.linalg.norm(z.project(p3.get('cam08'), P, *S08)[0] - np.array(SHARED08[name][0])) if name in SHARED08 else float('nan')
    FINAL[name] = [round(float(v), 4) for v in P]
    print('  %-26s %7.3f %7.3f %7.3f    %5.1f / %5.1f / %5.1f    %5.1f' % (name, P[0], P[1], P[2], e11, e14, e08, 1000 * np.linalg.norm(P - np.array(RESULT[name]))))
bpy.app.driver_namespace['z31_interior_solve3'] = p3
bpy.app.driver_namespace['z31_interior_final'] = FINAL

# ---- write the result into the open master file and a JSON side file
import os
import mathutils

NOTE = 'Solved with solve_z31_interior_cameras.py from rm-es19-11, wc-14 and wc-08. Depth along the view direction is the weak axis (all three cameras stand near the driver-side B-pillar); expect 1 to 3 cm.'


def apply_result():
    INT = bpy.data.collections['10_INTERIOR']
    z.make_camera('SOLVED_cam_rm11_cabin', p3.get('cam11'), S11, IMG11, NOTE)
    z.make_camera('SOLVED_cam_wc14_cabin', p3.get('cam14'), S14, IMG14, NOTE)
    z.make_camera('SOLVED_cam_wc08_cabin', p3.get('cam08'), S08, IMG08, NOTE)
    for o in [o for o in INT.objects if o.name.startswith('PT_') or o.name in ('HP_steering_wheel_centre',)]:
        bpy.data.objects.remove(o, do_unlink=True)
    old = bpy.data.objects.get('REF_cam_rm19_cabin')
    if old:
        bpy.data.objects.remove(old, do_unlink=True)

    def empty(name, loc, note, basis, size=.012, kind='SPHERE'):
        e = bpy.data.objects.new(name, None)
        e.empty_display_type = kind
        e.empty_display_size = size
        e.parent = z.frame()
        e.location = [float(v) for v in loc]
        e['note'] = note
        e['basis'] = basis
        INT.objects.link(e)
        return e

    for name, P in FINAL.items():
        empty('PT_' + name, P, 'Matched in rm-es19-11 and wc-14' + (' and wc-08' if name in SHARED08 else ''), 'three-photo solve' if name in SHARED08 else 'two-photo solve')
    wheel = {'centre': [round(float(v), 4) for v in p3.get('wheel')], 'column_pitch_deg': round(float(np.degrees(p3.get('wheel_n')[0])), 2),
             'yaw_deg': round(float(np.degrees(p3.get('wheel_n')[1])), 2), 'grip_centre_radius': round(float(p3.get('wheel_r')[0]), 4),
             'axis': [round(float(v), 4) for v in z.circle_normal(p3.get('wheel_n'))]}
    w = empty('PT_steering_wheel_centre', wheel['centre'], 'Rim ellipse in rm-es19-11 plus the rim top seen from outside in rm-es19-07. Column pitch %.1f deg, grip centre radius %.3f m.' % (wheel['column_pitch_deg'], wheel['grip_centre_radius']), 'photo solve', wheel['grip_centre_radius'], 'CIRCLE')
    w.rotation_euler = mathutils.Vector(wheel['axis']).to_track_quat('Z', 'Y').to_euler()
    empty('PT_passenger_mirror', p3.get('mirror'), 'Passenger door mirror, housing centre', 'rm-es19-05 and wc-14')
    out = {
        'frame': 'Factory frame: origin on the ground under the front axle centre, X right, Y forward, Z up, metres. Heights are as photographed (roof about 1.22 to 1.235 m).',
        'source': 'authoring/solve_z31_interior_cameras.py',
        'accuracy': NOTE,
        'checks': {'wc08_camera_only_fit_rms_px': round(CHECK_RMS, 1),
                   'three_photo_pixel_rms': round(float(np.sqrt(np.mean([float(np.sum((np.atleast_1d(f(p3.x)) * s) ** 2)) for f, lab, unit, s in p3.res if unit == 'px']))), 2),
                   'rim_fit_mm': {k: [round(v, 1) for v in rim_rms(k)] for k in ('rm11 rim', 'wc14 rim', 'wc08 rim', 'rm07 rim arc')}},
        'steering_wheel': wheel,
        'cameras': {k: {'params': [round(float(v), 5) for v in p3.get(b)], 'size': list(S), 'image': img} for k, b, S, img in
                    (('rm11', 'cam11', S11, IMG11), ('wc14', 'cam14', S14, IMG14), ('wc08', 'cam08', S08, IMG08))},
        'points': FINAL,
    }
    hardpoints_path = os.path.join(z.ROOT, 'authoring', 'z31_interior_hardpoints.json')
    # The cluster is solved independently. A cabin-camera solve must not erase
    # that fit and silently send the cluster builder back to its first guess.
    if os.path.exists(hardpoints_path):
        with open(hardpoints_path, encoding='utf8') as fh:
            previous = json.load(fh)
        for key, value in previous.items():
            if key not in out:
                out[key] = value
    with open(hardpoints_path, 'w', encoding='utf8') as fh:
        json.dump(out, fh, indent=1)
    bpy.ops.wm.save_mainfile()
    print('saved cameras, %d point empties and authoring/z31_interior_hardpoints.json' % (len(FINAL) + 2))


if APPLY:
    apply_result()
else:
    print('APPLY is False: nothing written')
