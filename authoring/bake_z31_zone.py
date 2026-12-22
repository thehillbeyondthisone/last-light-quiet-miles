"""Bake texture maps for the Z31 cabin, zone by zone.

Run in the live Blender through Blender MCP, after z31_master_tools.py, the builders, the refine_* passes and
refine_z31_prebake.py:
    exec(compile(open(PATH, encoding='utf8').read(), PATH, 'exec'), {'__file__': PATH, 'RUN': False})
    zb = bpy.app.driver_namespace['z31_bake']
    zb.start(zb.jobs_for(['driver', 'dash', 'console', 'doors', 'seats', 'shell']))   # runs on a Blender timer
    # progress: authoring/textures/z31/bake_log.txt ('DONE' or 'FAIL' at the end)
Steps per zone (each is one timer job, so MCP calls stay short): prepare, passes (albedo, rmf, pos, nev, ao), compose,
materials. tiles() bakes the shared grain normals once. Every step can also be called directly.

What it does to the scene (and why):
- Applies modifiers on the zone's objects and makes their mesh data single-user. A bevel over UV island seams
  would interpolate UVs across the gaps; shared meshes would share atlas space. Re-running a builder brings the
  modifiers back and drops the UVs and baked materials: run this script again for that zone afterwards.
- UV0 'UVMap': grain UVs at real-world scale (1 unit = 1 m). Rim-like rings get a continuous torus/polar unwrap
  (one seam, hidden at the bottom/back); everything else uses its smart-project islands at metric scale, so the
  grain and its tangent frame are continuous inside each island. (The old per-face box projection flipped the
  tangent frame between faces, which showed as faceting on the rim.)
- UV1 'bake': one packed atlas per zone with uniform density (weighted towards what the driver sees closest).
- Never renames, joins or reparents objects (runtime controls, hit boxes and hinges key on names and parents).
- Leaves the source materials alone. Each slot gets '<source> · <zone>' (driver keeps '<source> · baked');
  the source name is stored in the object's 'z31_bake_src' and the material's 'z31_baked_from'.
- Ambient occlusion: static parts see the cabin, body and closed doors/visors/T-tops (their rest pose) as
  occluders, but not the steering wheel (it turns). Moving groups (wheel, each door, each visor, each T-top latch)
  are baked with only themselves as occluders, so no fixed shadow travels with them or stays behind.
- Exterior zone ('exterior'): body, finish and painted roof frame; occlusion and cavity grime only (all sources are
  flat colours). Per-slot exclusions keep glass, lamps and cutters on their source; the four road wheels share one
  baked mesh; underbody, tyre and black-trim islands get less atlas space (material_weights).
- Not baked (intentionally): glass, lamp lenses, live displays and readouts (cluster surface, clock,
  climate and radio windows), gauge faces/needles/ticks, lamp lenses and indicator lamps, the mirror glass, text
  legends (FONT), the cluster display art. They keep their source materials.

Output: authoring/textures/z31/<zone>_basecolor.png, <zone>_orm.png (R occlusion, G roughness, B metallic),
tile_<family>_normal.png (512, seamless). The glTF export embeds them (JPEG). Crease zones (seats) also write
<zone>_crease_slope.png and public/models/z31-<zone>-crease.png (PNG, not in the GLB) for the runtime crease normal;
crease_slope(zone) regenerates it from the raw passes alone.
Wear: well-kept survivor (estimated, not measured): hand polish on the rim, polished leather/vinyl edges, entry
wear on the driver's outer cushion bolster, a worn heel area on the driver's carpet, faint dust on upward plastic,
cavity grime folded into base colour (three applies aoMap to indirect light only).
"""
import bpy, bmesh, math, os, tempfile, time, traceback
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEX = ROOT / 'authoring' / 'textures' / 'z31'
LOG = TEX / 'bake_log.txt'
# Raw pass data (half-float EXR) so compose() can be re-tuned without re-baking. Kept outside the OneDrive repo.
PASS_DIR = Path(os.environ.get('Z31_BAKE_PASS_DIR') or (Path(tempfile.gettempdir()) / 'z31_bake_passes'))
TILE_RES = 512

# Tiling grain families. size: tile edge (m). feat: features per metre. strength/distance: Bump node.
FAMILIES = {
    'leather':  dict(size=0.06, feat=650, height='voronoi', strength=0.75, distance=0.0004),
    'seatleather': dict(size=0.08, feat=380, height='voronoi', strength=0.6, distance=0.0004),
    'vinyl':    dict(size=0.04, feat=2600, height='noise', strength=0.5, distance=0.00025),
    'padvinyl': dict(size=0.06, feat=300, height='voronoi', strength=0.5, distance=0.0003),
    'plastic':  dict(size=0.04, feat=2400, height='noise', strength=0.4, distance=0.0002),
    'satin':    dict(size=0.03, feat=5000, height='noise', strength=0.12, distance=0.0001),
    'carpet':   dict(size=0.04, feat=2200, height='noise', strength=1.0, distance=0.0012),
    'cloth':    dict(size=0.04, feat=3500, height='noise', strength=0.6, distance=0.0004),
    'rubber':   dict(size=0.04, feat=1200, height='noise', strength=0.3, distance=0.0004),
    'burl':     dict(size=0.10, feat=40, height='noise', strength=0.35, distance=0.0003),
}
# Normal strength per family in the game (glTF normalTexture.scale), tuned in the night drive: at full strength
# the grain read as hammertone on plastic and wet pebbles on seat leather under grazing street light.
GRAIN_GAIN = {'leather': 0.7, 'seatleather': 0.45, 'vinyl': 0.6, 'padvinyl': 0.45, 'plastic': 0.35, 'satin': 0.8,
              'carpet': 0.9, 'cloth': 0.7, 'rubber': 0.6, 'burl': 0.6}
# Source material -> (grain family or None, wear class). Wear classes:
# 0 wheel leather, 1 vinyl, 2 plastic, 3 satin, 4 hard/gloss small parts, 5 carpet, 6 cloth, 7 metal, 8 seat/trim leather
MATERIAL_FAMILY = {
    'Z31 wheel leather': ('leather', 0),
    'Z31 console leather': ('leather', 8),
    'Z31 seat leather': ('seatleather', 8),
    'Z31 pad grained vinyl': ('vinyl', 1),
    'Z31 dash padded vinyl': ('padvinyl', 1),
    'Z31 column shroud': ('plastic', 2),
    'Z31 cluster cowl': ('plastic', 2),
    'Z31 switch pod': ('plastic', 2),
    'Z31 dash moulded plastic': ('plastic', 2),
    'Z31 vent louvre': (None, 2),
    'Z31 pedal rubber': ('rubber', 2),
    'Z31 console knurled knob': (None, 7),
    'Z31 wing satin grey': ('satin', 3),
    'Z31 console brushed plate': ('satin', 7),
    'Z31 door carpet': ('carpet', 5),
    'Z31 headliner cloth': ('cloth', 6),
    'Z31 door gathered trim': ('cloth', 6),
    'Z31 seatbelt woven charcoal': ('cloth', 6),
    'Z31 stack trim dark burl': ('burl', 4),
    'Z31 chrome': (None, 7),
    # Exterior (zone 'exterior'). 9 clear-coated paint, 10 near-black trim/rubber/underbody (grime is invisible there).
    'Z31 paint silver': (None, 9),
    'Z31 paint lower charcoal': (None, 9),
    'Z31 paint gold stripe': (None, 9),
    'Z31 exterior black trim': (None, 10),
    'Z31 tyre rubber': (None, 10),
    'Z31 underbody': (None, 10),
    'Z31 wheel alloy': (None, 7),
    'Z31 wheel machined silver': (None, 7),
    'Z31 wheel gold': (None, 7),
}
GLOBAL_EXCLUDE = ('_cut_', '_glass', 'glass_', 'live_display', 'CLUSTER_art_', 'CLUSTER_cover', 'CLUSTER_display_face',
                  'CLUSTER_lower_strip', 'CLUSTER_screw', 'WHEEL_badge', '_icon_', '_tick_', '_needle', '_dial',
                  'clock_display', 'climate_window', 'radio_dial_window', 'lamp_lens', 'lens_flute', 'shift_indicator',
                  'shift_position_lamp', 'rocker_1_mark', 'mirror_glass')
EXCLUDE_MATERIALS = ('Z31 paint', 'Z31 exterior', 'Z31 roof fitted', 'Z31 clock display', 'Z31 gauge',
                     'Z31 door courtesy lamp', 'Z31 shift indicator', 'Z31 mirror glass', 'Z31 cutter',
                     'Z31 display face', 'Z31 display cover', 'Z31 display lower', 'Z31 display red', 'Z31 display amber',
                     'Z31 display white', 'Z31 display grey', 'Z31 display green',
                     'Z31 runtime instrument', 'Z31 legend print', 'Z31 console legend')
SKINS = ('EXT_fender_blister_', 'EXT_front_pinstripe', 'EXT_rear_pinstripe', 'EXT_front_bumper', 'EXT_rear_bumper',
         'EXT_rear_valance', 'EXT_tail_panel', 'EXT_airdam_corner_', 'BODY_side_skirt_')
ZONES = {
    'driver': dict(collections=('11_STEERING_WHEEL', '12_INSTRUMENT_CLUSTER'), prefixes=('WHEEL_', 'CLUSTER_'),
                   weights=(('WHEEL_rim', 1.5), ('WHEEL_spoke_', 1.2), ('WHEEL_pad', 1.2), ('WHEEL_wing_', 1.15), ('CLUSTER_cowl', 0.8)),
                   res=1024),
    'dash': dict(collections=('13_DASH', '24_INTERIOR_FINISH'), prefixes=('DASH_',),
                 weights=(('DASH_body', 1.0), ('DASH_binnacle', 1.2), ('DASH_finish_knee', 0.6)), res=1024),
    'console': dict(collections=('14_CONSOLE',), prefixes=('CONSOLE_',), weights=(('CONSOLE_body', 0.7),), res=1024),
    'doors': dict(collections=('16_DOORS', '24_INTERIOR_FINISH'), prefixes=('DOOR_',),
                  weights=(('DOOR_driver_lower_carpet', 0.6), ('DOOR_passenger_lower_carpet', 0.6), ('DOOR_passenger_panel', 0.7), ('DOOR_driver_panel', 0.8)), res=1024),
    'seats': dict(collections=('15_SEATS', '24_INTERIOR_FINISH'), prefixes=('SEAT_',),
                  weights=(('SEAT_passenger_', 0.85),), res=1024),
    'shell': dict(collections=('17_CABIN_SHELL', '22_ROOF_FIT', '24_INTERIOR_FINISH'), prefixes=('SHELL_', 'ROOF_inner_', 'ROOF_ttop_'),
                  weights=(('SHELL_cargo', 0.45), ('SHELL_rear_bulkhead', 0.5), ('SHELL_strut', 0.5), ('SHELL_bulkhead_front', 0.6),
                           ('SHELL_floor_carpet', 0.75), ('SHELL_quarter_trim', 0.6), ('SHELL_pedal', 1.6), ('SHELL_stalk', 1.6)), res=1024),
    # Body, finish and the painted roof frame. Every source here is a flat colour, so the bake adds occlusion and
    # cavity grime only (visible on paint, wheels and chrome; invisible on the near-black trim and underbody).
    # Prefixes stay disjoint from the cabin zones (ROOF_inner_ and ROOF_ttop_ belong to 'shell'): restore_excluded()
    # strips baked materials from prefix matches outside the zone.
    'exterior': dict(collections=('21_EXTERIOR_BODY', '22_ROOF_FIT', '23_EXTERIOR_FINISH'),
                     prefixes=('BODY_', 'EXT_', 'WHEEL_FL_', 'ROOF_windscreen_', 'ROOF_front_header', 'ROOF_rear_hoop',
                               'ROOF_center_spine', 'ROOF_door_', 'ROOF_quarter_', 'ROOF_a_pillar', 'ROOF_b_pillar', 'ROOF_hatch_'),
                     # Parked wiper props are hidden at runtime (animated blades replace them): no bake, no occlusion.
                     skip=('EXT_wiper_',),
                     # Per slot: these keep their source material (glass transmission, lamp glow clones its source);
                     # an object is left out only when every slot it uses is one of them.
                     slot_exclude=('Z31 exterior tinted glass', 'Z31 roof fitted', 'Z31 lamp', 'Z31 tail lamp', 'Z31 cutter'),
                     # The four road wheels share one mesh (instanced in the GLB). Bake the front-left set once; the
                     # others keep sharing its data, UVs and materials (wheel AO is self-only, so it is identical).
                     share={'WHEEL_FL_': ('WHEEL_FR_', 'WHEEL_RL_', 'WHEEL_RR_')},
                     # Texel density per source material (BODY_shell is one mesh, so object weights cannot do this).
                     material_weights={'Z31 underbody': 0.05, 'Z31 tyre rubber': 0.4, 'Z31 exterior black trim': 0.5},
                     # Finish parts are layered skins 1.5-20 mm over BODY_shell (measured 2026-11-24) that cross it in
                     # places; each sheet darkens the other along the crossings (blotches). Shell and skins are baked
                     # as separate groups that ignore each other. Members and ignores are name prefixes.
                     ao_groups={'body': (('BODY_shell',), SKINS), 'skins': (SKINS, ('BODY_shell',))},
                     # Flat source colours stay material factors (crisp stripes and trim edges); the atlas carries only
                     # a grey grime multiplier (base colour) and a grey occlusion image ('orm' file, glTF occlusion only;
                     # roughness and metallic stay factors).
                     factor_colours=True,
                     weights=(), ao_distance=0.12, res=1024),
}
# Texel-density weights by name fragment, applied in every zone on top of the zone's own weights. Threads, ribs,
# slats and hidden backs are many tiny islands whose margins would otherwise eat the atlas.
GLOBAL_WEIGHTS = (('_stitching', 0.2), ('rim_stitches', 0.25), ('_piping', 0.6), ('_rib_', 0.5), ('_slat_', 0.6),
                  ('gate_tooth', 0.5), ('_rail_', 0.35), ('_skirt', 0.6), ('recliner', 0.6), ('_back', 0.5),
                  ('_well', 0.6), ('_recess', 0.6), ('_emblem', 1.3), ('_anchor', 0.6), ('_post_', 0.6))
# Parts that move at runtime. Baked with only their own group as occluders. Steering wheel is also kept out of
# every static group's occluders; the others occlude static parts in their rest (closed/stowed) pose.
MOVING = (
    ('wheel', ('WHEEL_rim', 'WHEEL_spoke_', 'WHEEL_hub_body', 'WHEEL_pad', 'WHEEL_wing_', 'WHEEL_sw_'), 'WHEEL_pivot', True),
    ('door_driver', ('DOOR_driver_',), None, False),
    ('door_passenger', ('DOOR_passenger_',), None, False),
    ('visor_left', ('SHELL_visor_left',), None, False),
    ('visor_right', ('SHELL_visor_right',), None, False),
    ('ttop_left', ('ROOF_ttop_left_',), None, False),
    ('ttop_right', ('ROOF_ttop_right_',), None, False),
    # Exterior. Road wheels spin; the door frames, mirrors and handles swing with the doors (the door skin itself is
    # cut out of BODY_shell at runtime, so its shut-line AO travels with it). Headlamp pods are raised whenever the
    # lights are on, so the bonnet is baked without them (hidden from static, like the steering wheel).
    ('roadwheel', ('WHEEL_FL_',), 'WHEEL_FL_pivot', False),
    ('extdoor_left', ('ROOF_door_left_', 'BODY_mirror_L', 'BODY_door_handle_L', 'BODY_door_handle_pull_L'), None, False),
    ('extdoor_right', ('ROOF_door_right_', 'BODY_mirror_R', 'BODY_door_handle_R', 'BODY_door_handle_pull_R'), None, False),
    ('headlamp_left', ('EXT_headlamp_lid_L', 'EXT_headlamp_reflector_L', 'EXT_headlamp_lens_ribs_L', 'EXT_headlamp_lens_L'), 'EXT_headlamp_pivot_L', True),
    ('headlamp_right', ('EXT_headlamp_lid_R', 'EXT_headlamp_reflector_R', 'EXT_headlamp_lens_ribs_R', 'EXT_headlamp_lens_R'), 'EXT_headlamp_pivot_R', True),
)
TORUS = {'WHEEL_rim': 'torus', 'WHEEL_rim_seam': 'polar'}
OCCLUDER_COLLECTIONS = ('11_STEERING_WHEEL', '12_INSTRUMENT_CLUSTER', '13_DASH', '14_CONSOLE', '15_SEATS', '16_DOORS', '17_CABIN_SHELL',
                        '21_EXTERIOR_BODY', '22_ROOF_FIT', '23_EXTERIOR_FINISH', '24_INTERIOR_FINISH')
NOT_OCCLUDER = ('glass', 'cover', 'windscreen', 'live_display', '_cut_', 'CLUSTER_art_', 'display_face', 'lower_strip',
                'EXT_wiper_')
AO_DISTANCE = 0.06
BAKE_LOG = []


def log(*a):
    s = ' '.join(str(x) for x in a)
    BAKE_LOG.append(s)
    print(s)
    try:
        TEX.mkdir(parents=True, exist_ok=True)
        with open(LOG, 'a', encoding='utf8') as f:
            f.write(time.strftime('%H:%M:%S ') + s + '\n')
    except OSError:
        pass


# ---------------------------------------------------------------- context helpers
def view3d_override():
    wm = bpy.context.window_manager
    for w in wm.windows:
        for a in w.screen.areas:
            if a.type == 'VIEW_3D':
                r = next(r for r in a.regions if r.type == 'WINDOW')
                return dict(window=w, screen=w.screen, area=a, region=r)
    raise RuntimeError('no 3D viewport found for operator context')


def select_only(objs, active=None):
    vl = bpy.context.view_layer
    for o in vl.objects:
        if o.select_get():
            o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    vl.objects.active = active or objs[0]


def _excluded_material(name, zone=None):
    """Cabin zones drop an object that uses any EXCLUDE_MATERIALS slot; a zone with 'slot_exclude' keeps the object
    and leaves only those slots on their source material."""
    z = ZONES.get(zone, {})
    return any(name.startswith(p) for p in z.get('slot_exclude', EXCLUDE_MATERIALS))


def _zone_candidate(zone, o):
    z = ZONES[zone]
    return any(o.name.startswith(p) for p in z['prefixes']) and not any(o.name.startswith(p) for p in z.get('skip', ()))


def zone_objects(zone):
    z = ZONES[zone]
    per_slot = 'slot_exclude' in z
    out = []
    for cn in z['collections']:
        for o in bpy.data.collections[cn].objects:
            if o.type != 'MESH' or o.hide_render or o in out:
                continue
            if not _zone_candidate(zone, o):
                continue
            if any(s in o.name for s in GLOBAL_EXCLUDE):
                continue
            src = source_names(o)
            used = used_slots(o)
            if not src or not used or any(not src[i] for i in used):
                continue
            bad = [_excluded_material(src[i], zone) for i in used]
            if (all(bad) if per_slot else any(bad)):
                continue
            out.append(o)
    return sorted(out, key=lambda o: o.name)


def used_slots(o):
    """Material slots that faces actually use (an emptied boolean slot such as DASH_body's cutter is ignored)."""
    idx = np.zeros(len(o.data.polygons), np.int32)
    o.data.polygons.foreach_get('material_index', idx)
    return sorted(i for i in set(idx.tolist()) if i < len(o.material_slots))


def moving_group(o):
    for name, prefixes, pivot, hidden_from_static in MOVING:
        if any(o.name.startswith(p) for p in prefixes):
            return name
    return None


def source_names(o):
    names = o.get('z31_bake_src')
    if names is None:
        return [s.material.name if s.material else '' for s in o.material_slots]
    return list(names)


def source_materials(o):
    if o.get('z31_bake_src') is None:
        o['z31_bake_src'] = source_names(o)
    return [bpy.data.materials.get(n) for n in o['z31_bake_src']]


# ---------------------------------------------------------------- step 1: geometry and UVs
def apply_modifiers(o):
    changed = False
    if o.data.users > 1:
        o.data = o.data.copy()
        changed = True
    if o.get('z31_bake_applied') or not o.modifiers:
        o['z31_bake_applied'] = True
        return changed
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = o.data
    me.name = old.name
    o.modifiers.clear()
    o.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    o['z31_bake_applied'] = True
    return True


def _layers(o):
    me = o.data
    for keep in [u.name for u in me.uv_layers if u.name not in ('UVMap', 'bake')]:
        me.uv_layers.remove(me.uv_layers[keep])
    if 'UVMap' not in me.uv_layers:
        me.uv_layers.new(name='UVMap')
    if 'bake' not in me.uv_layers:
        me.uv_layers.new(name='bake')
    # glTF TEXCOORD order follows layer order: UVMap must stay first.
    assert me.uv_layers[0].name == 'UVMap', o.name


def _ring_uv(o, kind, segments):
    """Continuous unwrap for ring-shaped parts in their local XY plane (Z = column axis, +Y = wheel up).
    Returns per-loop (uv0 metric, uv1 segmented). Seam at the bottom (theta) and at the back of the tube (phi)."""
    me = o.data
    co = np.array([v.co[:] for v in me.vertices])
    rho = np.hypot(co[:, 0], co[:, 1])
    R0 = float(rho.mean())
    r0 = float(np.sqrt(((rho - R0) ** 2 + co[:, 2] ** 2).mean())) or 0.01
    th_v = (np.arctan2(co[:, 0], -co[:, 1])) % (2 * math.pi)        # 0 at the bottom of the wheel
    ph_v = (np.arctan2(rho - R0, -co[:, 2])) % (2 * math.pi)         # 0 at the back of the tube (towards the dash)
    uv0, uv1 = {}, {}
    seg_len = 2 * math.pi / segments
    for p in me.polygons:
        vs = list(p.vertices)
        th = th_v[vs].copy(); ph = ph_v[vs].copy()
        # unwrap within the face around its first corner
        th = th[0] + (th - th[0] + math.pi) % (2 * math.pi) - math.pi
        ph = ph[0] + (ph - ph[0] + math.pi) % (2 * math.pi) - math.pi
        if th.min() < 0:
            th += 2 * math.pi
        if ph.min() < 0:
            ph += 2 * math.pi
        seg = int(min(th.mean() // seg_len, segments - 1))
        for k, li in enumerate(p.loop_indices):
            if kind == 'torus':
                u, v = th[k] * R0, ph[k] * r0
                vv = v
            else:
                u, v = th[k] * R0, rho[vs[k]]
                vv = v
            uv0[li] = (u, v)
            uv1[li] = (u - seg * seg_len * R0, vv + seg * 0.5)
    return uv0, uv1


COLLAPSE = ('_stitching', 'rim_stitches')


def _collapse_uv(o):
    """Thread objects are hundreds of one-face islands; map every face onto one shared square so the object takes a
    single small atlas island (faces overlap only within their own object, which is fine for a uniform thread)."""
    me = o.data
    uv = me.uv_layers['bake'].data
    s = math.sqrt(sum(p.area for p in me.polygons) / max(1, len(me.polygons)))
    for p in me.polygons:
        n = p.loop_total
        for k, li in enumerate(p.loop_indices):
            a = 2 * math.pi * k / n + math.pi / 4
            uv[li].uv = (s * (0.5 + 0.7071 * math.cos(a)), s * (0.5 + 0.7071 * math.sin(a)))


def _set_uv(o, layer, mapping):
    data = o.data.uv_layers[layer].data
    for li, uv in mapping.items():
        data[li].uv = uv


def _uv_area(o, layer):
    me = o.data
    uv = me.uv_layers[layer].data
    a3 = a2 = 0.0
    for p in me.polygons:
        a3 += p.area
        pts = [uv[li].uv for li in p.loop_indices]
        s = 0.0
        for i in range(len(pts)):
            x1, y1 = pts[i]; x2, y2 = pts[(i + 1) % len(pts)]
            s += x1 * y2 - x2 * y1
        a2 += abs(s) / 2
    return a3, a2


def restore_excluded(zone):
    """Parts baked earlier but no longer in the zone get their source materials back."""
    z = ZONES[zone]
    keep = set(zone_objects(zone))
    restored = []
    for cn in z['collections']:
        for o in bpy.data.collections[cn].objects:
            if o.type == 'MESH' and o not in keep and o.get('z31_bake_src') is not None and _zone_candidate(zone, o):
                for i, n in enumerate(o['z31_bake_src']):
                    if n in bpy.data.materials:
                        o.material_slots[i].material = bpy.data.materials[n]
                del o['z31_bake_src']
                restored.append(o.name)
    return restored


def _share_meshes(zone, objs):
    """Zone 'share': followers (same suffix under another prefix) take the leader's applied mesh, so they keep one
    shared mesh (and its UVs and data-linked materials) instead of becoming single-user copies."""
    count = 0
    for lead, followers in ZONES[zone].get('share', {}).items():
        for o in objs:
            if not o.name.startswith(lead):
                continue
            suffix = o.name[len(lead):]
            for fp in followers:
                f = bpy.data.objects.get(fp + suffix)
                if f is None or f.type != 'MESH':
                    raise RuntimeError('missing follower %s%s for %s' % (fp, suffix, o.name))
                if f.data is o.data:
                    continue
                # Followers carried the same modifier stack as the leader on the same shared data (checked
                # 2026-11-24), so the leader's applied mesh is what they evaluated to.
                if any(s.link != 'DATA' for s in f.material_slots):
                    raise RuntimeError('follower %s has object-linked material slots' % f.name)
                old = f.data
                f.modifiers.clear()
                f.data = o.data
                f['z31_bake_applied'] = True
                f['z31_bake_follows'] = o.name
                if old.users == 0:
                    bpy.data.meshes.remove(old)
                count += 1
    return count


def _weight_islands(zone, objs):
    """Zone 'material_weights': after islands are equalised and before packing, scale the faces of each 'bake' UV
    island by their own source material's weight, each weight class about its own centre. UVs are per loop, so a
    class scaled apart detaches into its own island. (Weighting a whole island by its dominant material gave a
    painted quarter panel that shared an island with the underbody 1/20 density and blocky arch shading.)"""
    mw = ZONES[zone].get('material_weights')
    if not mw:
        return
    from bpy_extras.bmesh_utils import bmesh_linked_uv_islands
    scaled = 0
    for o in objs:
        src = source_names(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        uvl = bm.loops.layers.uv['bake']
        for island in bmesh_linked_uv_islands(bm, uvl):
            classes = {}
            for f in island:
                n = src[f.material_index] if f.material_index < len(src) else ''
                w = next((v for p, v in mw.items() if n.startswith(p)), 1.0)
                classes.setdefault(w, []).append(f)
            for w, faces in classes.items():
                if w == 1.0:
                    continue
                pts = [l[uvl].uv.copy() for f in faces for l in f.loops]
                cx = sum(p.x for p in pts) / len(pts); cy = sum(p.y for p in pts) / len(pts)
                for f in faces:
                    for l in f.loops:
                        uv = l[uvl].uv
                        l[uvl].uv = (cx + (uv.x - cx) * w, cy + (uv.y - cy) * w)
                scaled += 1
        bm.to_mesh(o.data)
        bm.free()
    log('weighted', scaled, 'islands by material in', zone)


def prepare(zone):
    restored = restore_excluded(zone)
    if restored:
        log('restored source materials on', restored)
    objs = zone_objects(zone)
    changed = sum(apply_modifiers(o) for o in objs)
    shared = _share_meshes(zone, objs)
    if shared:
        log('shared baked meshes with', shared, 'followers')
    for o in objs:
        source_materials(o)
        _layers(o)
        o.data.uv_layers.active = o.data.uv_layers['bake']
    ov = view3d_override()
    with bpy.context.temp_override(**ov):
        if bpy.context.mode != 'OBJECT':
            bpy.ops.object.mode_set(mode='OBJECT')
        select_only(objs)
        bpy.ops.object.mode_set(mode='EDIT')
        try:
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(ZONES[zone].get('angle', 60)), island_margin=0.0, area_weight=0.0,
                                     correct_aspect=True, scale_to_bounds=False)
        finally:
            bpy.ops.object.mode_set(mode='OBJECT')
    rings = {}
    for o in objs:
        kind = TORUS.get(o.name)
        if kind:
            rings[o.name] = _ring_uv(o, kind, segments=6)
            _set_uv(o, 'bake', rings[o.name][1])
        elif any(f in o.name for f in COLLAPSE):
            _collapse_uv(o)
    with bpy.context.temp_override(**ov):
        select_only(objs)
        bpy.ops.object.mode_set(mode='EDIT')
        try:
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.select_all(action='SELECT')
            bpy.ops.uv.average_islands_scale()
        finally:
            bpy.ops.object.mode_set(mode='OBJECT')
    # Metric scale of the equalised islands -> grain UVs (UV0) for every non-ring object.
    a3 = a2 = 0.0
    for o in objs:
        x, y = _uv_area(o, 'bake'); a3 += x; a2 += y
    k = math.sqrt(a3 / a2) if a2 > 0 else 1.0
    for o in objs:
        if o.name in rings:
            _set_uv(o, 'UVMap', rings[o.name][0])
            continue
        src = o.data.uv_layers['bake'].data
        arr = np.empty(len(src) * 2, np.float32)
        src.foreach_get('uv', arr)
        o.data.uv_layers['UVMap'].data.foreach_set('uv', arr * k)
    _weight_islands(zone, objs)
    weights = ZONES[zone]['weights']
    for o in objs:
        w = next((v for p, v in weights if o.name.startswith(p)), 1.0)
        for frag, gw in GLOBAL_WEIGHTS:
            if frag in o.name:
                w *= gw
                break
        if w != 1.0:
            layer = o.data.uv_layers['bake']
            arr = np.empty(len(layer.data) * 2, np.float32)
            layer.data.foreach_get('uv', arr)
            layer.data.foreach_set('uv', arr * w)
    res = ZONES[zone]['res']
    threads = [o for o in objs if any(f in o.name for f in COLLAPSE) and o.name not in rings]
    packed = [o for o in objs if o not in threads]
    with bpy.context.temp_override(**ov):
        select_only(packed)
        bpy.ops.object.mode_set(mode='EDIT')
        try:
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.select_all(action='SELECT')
            props = bpy.ops.uv.pack_islands.get_rna_type().properties
            kw = dict(rotate=True, rotate_method='ANY', margin=4.0 / res, scale=True, shape_method='CONCAVE',
                      margin_method='FRACTION', udim_source='CLOSEST_UDIM', merge_overlap=False)
            bpy.ops.uv.pack_islands(**{kk: v for kk, v in kw.items() if kk in props})
        finally:
            bpy.ops.object.mode_set(mode='OBJECT')
    if threads:
        # Reserve a strip along the top of the atlas: one small square per thread object.
        cell = 24.0 / res
        strip = cell + 4.0 / res
        for o in packed:
            layer = o.data.uv_layers['bake']
            arr = np.empty(len(layer.data) * 2, np.float32); layer.data.foreach_get('uv', arr)
            layer.data.foreach_set('uv', arr * (1 - strip))
        for j, o in enumerate(threads):
            layer = o.data.uv_layers['bake']
            arr = np.empty(len(layer.data) * 2, np.float32); layer.data.foreach_get('uv', arr); arr = arr.reshape(-1, 2)
            lo, hi = arr.min(0), arr.max(0)
            arr = (arr - lo) / np.maximum(hi - lo, 1e-9)
            arr = arr * (cell - 6.0 / res) + np.array([3.0 / res + j * (cell + 3.0 / res), 1 - strip + 3.0 / res])
            layer.data.foreach_set('uv', arr.astype(np.float32).ravel())
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers['UVMap']
        o.data.uv_layers['UVMap'].active_render = True
        o.select_set(False)
    audit = audit_uv(zone, 256)
    log('prepare', zone, len(objs), 'objects; data changed on', changed, '; metric k %.3f' % k, audit)
    if audit['overlap_px'] > 0 or audit['objects_outside_0_1'] > 0:
        raise RuntimeError('bad atlas for %s: %s' % (zone, audit))
    return audit


def audit_uv(zone, N=256):
    """Raster the atlas: coverage, overlapping texels between objects, and UVs outside 0..1."""
    objs = zone_objects(zone)
    owner = np.full((N, N), -1, np.int32)
    clash = 0; outside = 0
    ys, xs = np.mgrid[0:N, 0:N]
    P = np.stack([(xs + 0.5) / N, (ys + 0.5) / N], -1)
    for i, o in enumerate(objs):
        me = o.data
        me.calc_loop_triangles()
        uv = me.uv_layers['bake'].data
        arr = np.empty(len(uv) * 2, np.float32); uv.foreach_get('uv', arr); arr = arr.reshape(-1, 2)
        if (arr < -1e-4).any() or (arr > 1 + 1e-4).any():
            outside += 1
        for t in me.loop_triangles:
            a, b, c = arr[t.loops[0]], arr[t.loops[1]], arr[t.loops[2]]
            lo = np.floor(np.minimum(np.minimum(a, b), c) * N).astype(int).clip(0, N - 1)
            hi = np.ceil(np.maximum(np.maximum(a, b), c) * N).astype(int).clip(0, N - 1)
            sub = P[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
            def ed(p, q):
                return (q[0] - p[0]) * (sub[..., 1] - p[1]) - (q[1] - p[1]) * (sub[..., 0] - p[0])
            e0, e1, e2 = ed(a, b), ed(b, c), ed(c, a)
            m = ((e0 >= 0) & (e1 >= 0) & (e2 >= 0)) | ((e0 <= 0) & (e1 <= 0) & (e2 <= 0))
            reg = owner[lo[1]:hi[1] + 1, lo[0]:hi[0] + 1]
            clash += int(((reg >= 0) & (reg != i) & m).sum())
            reg[m & (reg < 0)] = i
    return dict(coverage=round(float((owner >= 0).mean()), 3), overlap_px=clash, objects_outside_0_1=outside)


# ---------------------------------------------------------------- step 2: tiling grain normals
def _engine_cycles(scene):
    keep = dict(engine=scene.render.engine, samples=scene.cycles.samples, device=scene.cycles.device,
                margin=scene.render.bake.margin, clear=scene.render.bake.use_clear, target=scene.render.bake.target,
                adaptive=scene.cycles.use_adaptive_sampling, persistent=scene.render.use_persistent_data)
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_adaptive_sampling = False
    scene.render.bake.target = 'IMAGE_TEXTURES'
    return keep


def _engine_restore(scene, keep):
    scene.render.engine = keep['engine']
    scene.cycles.samples = keep['samples']
    scene.cycles.device = keep['device']
    scene.cycles.use_adaptive_sampling = keep['adaptive']
    scene.render.bake.margin = keep['margin']
    scene.render.bake.use_clear = keep['clear']
    scene.render.bake.target = keep['target']
    scene.render.use_persistent_data = keep['persistent']


def new_image(name, res, float_buffer=True, color=(0, 0, 0, 0), colorspace='Non-Color'):
    img = bpy.data.images.get(name)
    if img and (img.size[0] != res or img.is_float != float_buffer):
        bpy.data.images.remove(img)
        img = None
    if not img:
        img = bpy.data.images.new(name, res, res, alpha=True, float_buffer=float_buffer)
    img.source = 'GENERATED'
    img.generated_width = img.generated_height = res
    img.colorspace_settings.name = colorspace
    img.generated_color = color
    return img


def _torus_height(nt, fam):
    """Height that tiles in UV: map (u, v) onto a flat 4D torus (Clifford torus is isometric, so no stretch)."""
    N = fam['size'] * fam['feat']
    R = N / (2 * math.pi)
    uv = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(uv.outputs['UV'], sep.inputs[0])

    def trig(axis, fn):
        m = nt.nodes.new('ShaderNodeMath'); m.operation = 'MULTIPLY'; m.inputs[1].default_value = 2 * math.pi
        nt.links.new(sep.outputs[axis], m.inputs[0])
        t = nt.nodes.new('ShaderNodeMath'); t.operation = fn
        nt.links.new(m.outputs[0], t.inputs[0])
        s = nt.nodes.new('ShaderNodeMath'); s.operation = 'MULTIPLY'; s.inputs[1].default_value = R
        nt.links.new(t.outputs[0], s.inputs[0])
        return s.outputs[0]
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(trig('X', 'COSINE'), comb.inputs[0])
    nt.links.new(trig('X', 'SINE'), comb.inputs[1])
    nt.links.new(trig('Y', 'COSINE'), comb.inputs[2])
    w = trig('Y', 'SINE')
    if fam['height'] == 'voronoi':
        tex = nt.nodes.new('ShaderNodeTexVoronoi'); tex.voronoi_dimensions = '4D'
        feats = [i.identifier for i in tex.bl_rna.properties['feature'].enum_items]
        tex.feature = 'SMOOTH_F1' if 'SMOOTH_F1' in feats else 'F1'
        out = tex.outputs['Distance']
    else:
        tex = nt.nodes.new('ShaderNodeTexNoise'); tex.noise_dimensions = '4D'
        out = tex.outputs['Fac']
    tex.inputs['Scale'].default_value = 1.0
    nt.links.new(comb.outputs[0], tex.inputs['Vector'])
    nt.links.new(w, tex.inputs['W'])
    return out


def _hide_all_but(scene, keep_visible):
    before = {o.name: o.hide_render for o in scene.objects}
    for o in scene.objects:
        o.hide_render = before[o.name] or (o not in keep_visible)
    return before


def _restore_hide(scene, before):
    for o in scene.objects:
        if o.name in before:
            o.hide_render = before[o.name]


def tiles(res=TILE_RES, only=None):
    scene = bpy.context.scene
    TEX.mkdir(parents=True, exist_ok=True)
    keep = _engine_cycles(scene)
    ov = view3d_override()
    made = []
    try:
        for key, fam in FAMILIES.items():
            if only and key not in only:
                continue
            me = bpy.data.meshes.new('Z31 tile bake plane')
            s = fam['size'] / 2
            me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
            me.uv_layers.new(name='UVMap')
            for i, uvv in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
                me.uv_layers['UVMap'].data[i].uv = uvv
            ob = bpy.data.objects.new('Z31 tile bake plane', me)
            ob.location = (0, 0, -50)
            scene.collection.objects.link(ob)
            mat = bpy.data.materials.new('Z31 tile bake ' + key)
            mat.use_nodes = True
            nt = mat.node_tree
            pb = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            bump = nt.nodes.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value = fam['strength']
            bump.inputs['Distance'].default_value = fam['distance']
            nt.links.new(_torus_height(nt, fam), bump.inputs['Height'])
            nt.links.new(bump.outputs['Normal'], pb.inputs['Normal'])
            img = new_image('z31_tile_%s_normal' % key, res, float_buffer=False, color=(0.5, 0.5, 1, 1))
            node = nt.nodes.new('ShaderNodeTexImage'); node.image = img
            nt.nodes.active = node
            me.materials.append(mat)
            before = _hide_all_but(scene, {ob})
            try:
                scene.cycles.samples = 8
                with bpy.context.temp_override(**ov):
                    select_only([ob])
                    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', use_clear=True, margin=0)
                path = TEX / ('tile_%s_normal.png' % key)
                img.filepath_raw = str(path); img.file_format = 'PNG'; img.save()
                img.source = 'FILE'; img.filepath = bpy.path.relpath(str(path)); img.reload()
                made.append(key)
            finally:
                _restore_hide(scene, before)
                bpy.data.objects.remove(ob)
                bpy.data.meshes.remove(me)
                bpy.data.materials.remove(mat)
    finally:
        _engine_restore(scene, keep)
    log('tiles', made)
    return made


# ---------------------------------------------------------------- step 3: data passes
PASSES = ('albedo', 'rmf', 'pos', 'nev', 'ao', 'crease')
CREASE_DARKEN = 0.22   # base-colour darkening at the deepest crease valley (seat leather only)
# Zones whose source materials carry a large crease bump under the grain bump. glTF has one normal slot (the grain
# wins), so the crease height is baked as a scalar and folded into base colour by compose().
CREASE_ZONES = ('seats',)
# Runtime crease normal: compose() also writes the crease height's slope (atlas UV1 space, glTF V-down) as
# <zone>_crease_slope.png and public/models/z31-<zone>-crease.png. R/G = dH/du, dH/dv in noise units per UV unit,
# mapped from [-CREASE_SLOPE_RANGE, +RANGE] to [0, 1]; 0.5 is flat (everything that is not seat leather).
# src/z31/masterCabin.js SEAT_CREASE_SLOPE_RANGE must match.
CREASE_SLOPE_RANGE = 112.0
CREASE_SLOPE_RES = 512


def _crease_height(nt):
    """The Height input source of the largest-distance Bump node fed by a Noise texture, or None."""
    best = None
    for n in nt.nodes:
        if n.type != 'BUMP' or not n.inputs['Height'].is_linked:
            continue
        src = n.inputs['Height'].links[0].from_socket
        if src.node.type != 'TEX_NOISE':
            continue
        d = n.inputs['Distance'].default_value
        if best is None or d > best[0]:
            best = (d, src)
    return best[1] if best else None


def _pass_material(src, pass_name, img, pivot, fid, ao_distance=AO_DISTANCE):
    """A temporary copy of a source material whose surface is an emission of one data signal."""
    m = src.copy()
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
    pb = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = 1.0
    comb = nt.nodes.new('ShaderNodeCombineColor')

    def feed(sock_name, target):
        s = pb.inputs[sock_name]
        if s.is_linked:
            nt.links.new(s.links[0].from_socket, target)
        else:
            target.default_value = s.default_value
    if pass_name == 'albedo':
        feed('Base Color', em.inputs['Color'])
    elif pass_name == 'rmf':
        feed('Roughness', comb.inputs[0])
        feed('Metallic', comb.inputs[1])
        comb.inputs[2].default_value = (fid + 1) / 16.0
        nt.links.new(comb.outputs[0], em.inputs['Color'])
    elif pass_name == 'pos':
        tc = nt.nodes.new('ShaderNodeTexCoord'); tc.object = pivot
        add = nt.nodes.new('ShaderNodeVectorMath'); add.operation = 'ADD'; add.inputs[1].default_value = (4.0, 4.0, 4.0)
        nt.links.new(tc.outputs['Object'], add.inputs[0])
        nt.links.new(add.outputs[0], em.inputs['Color'])
    elif pass_name == 'nev':
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs[0])
        nz = nt.nodes.new('ShaderNodeMath'); nz.operation = 'MULTIPLY_ADD'; nz.inputs[1].default_value = 0.5; nz.inputs[2].default_value = 0.5
        nt.links.new(sep.outputs['Z'], nz.inputs[0])
        # Modelled bevels already round most edges, so compare against a wider bevel and react early.
        bev = nt.nodes.new('ShaderNodeBevel'); bev.samples = 8; bev.inputs['Radius'].default_value = 0.006
        dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
        nt.links.new(bev.outputs['Normal'], dot.inputs[0]); nt.links.new(geo.outputs['Normal'], dot.inputs[1])
        edge = nt.nodes.new('ShaderNodeMapRange'); edge.inputs['From Min'].default_value = 0.998; edge.inputs['From Max'].default_value = 0.95
        nt.links.new(dot.outputs['Value'], edge.inputs['Value'])
        nt.links.new(nz.outputs[0], comb.inputs[0]); nt.links.new(edge.outputs['Result'], comb.inputs[1])
        comb.inputs[2].default_value = 1.0
        nt.links.new(comb.outputs[0], em.inputs['Color'])
    elif pass_name == 'ao':
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples = 16; ao.only_local = False
        ao.inputs['Distance'].default_value = ao_distance
        nt.links.new(ao.outputs['AO'], comb.inputs[0])
        comb.inputs[1].default_value = 1.0
        nt.links.new(comb.outputs[0], em.inputs['Color'])
    elif pass_name == 'crease':
        # R: crease noise height (object space of the bake proxy, the same space the rmf pass sampled, so folds line
        # up with the baked roughness). G: 1 where the slot has a crease bump. Slots without one emit neutral 0.5/0.
        h = _crease_height(nt)
        if h is not None:
            nt.links.new(h, comb.inputs[0])
            comb.inputs[1].default_value = 1.0
        else:
            comb.inputs[0].default_value = 0.5
            comb.inputs[1].default_value = 0.0
        comb.inputs[2].default_value = 1.0
        nt.links.new(comb.outputs[0], em.inputs['Color'])
    for l in list(out.inputs['Surface'].links):
        nt.links.remove(l)
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    for l in list(out.inputs['Displacement'].links):
        nt.links.remove(l)
    node = nt.nodes.new('ShaderNodeTexImage'); node.image = img
    nt.nodes.active = node
    return m


def _occluders():
    out = set()
    for cn in OCCLUDER_COLLECTIONS:
        if cn not in bpy.data.collections:
            continue
        for o in bpy.data.collections[cn].all_objects:
            if o.type in ('MESH', 'FONT', 'CURVE') and not o.hide_render and not any(s in o.name for s in NOT_OCCLUDER):
                out.add(o)
    return out


def _world_box(objs):
    pts = np.array([o.matrix_world @ __import__('mathutils').Vector(c) for o in objs for c in o.bound_box])
    return pts.min(0), pts.max(0)


def _near(occluders, group, pad):
    """Occluders whose bounding box comes within pad of the group's: AO rays stop at AO_DISTANCE anyway,
    and every extra object costs Cycles a re-sync per baked object."""
    lo, hi = _world_box(group)
    lo, hi = lo - pad, hi + pad
    out = set()
    for o in occluders:
        a, b = _world_box([o])
        if (a <= hi).all() and (b >= lo).all():
            out.add(o)
    return out


def _save_pass(img):
    PASS_DIR.mkdir(parents=True, exist_ok=True)
    path = PASS_DIR / (img.name + '.exr')
    img.filepath_raw = str(path)
    img.file_format = 'OPEN_EXR'
    if hasattr(img, 'use_half_precision'):
        img.use_half_precision = True
    img.save()


def _uv_target(objs, name):
    """Cycles bakes into the active (and active render) UV map; the atlas is 'bake', the export default 'UVMap'."""
    for o in objs:
        layer = o.data.uv_layers[name]
        o.data.uv_layers.active = layer
        layer.active_render = True


def _proxy(group, ov):
    """One temporary joined copy of a group (world space, same UVs and slots). Cycles bakes selected objects one by
    one and re-syncs the scene for each, so a single proxy turns N syncs into one. Originals stay untouched."""
    scene = bpy.context.scene
    copies = []
    for o in group:
        c = o.copy()
        c.data = o.data.copy()
        c.parent = None
        c.matrix_world = o.matrix_world.copy()
        for k in list(c.keys()):
            del c[k]
        scene.collection.objects.link(c)
        copies.append(c)
    with bpy.context.temp_override(**ov, active_object=copies[0], selected_editable_objects=copies, selected_objects=copies):
        bpy.ops.object.join()
    proxy = copies[0]
    proxy.name = 'Z31 bake proxy'
    return proxy


def _ao_group(zone, o):
    for gname, (members, _) in ZONES[zone].get('ao_groups', {}).items():
        if any(o.name.startswith(p) for p in members):
            return gname
    return None


def _groups(zone, objs):
    groups = {}
    for o in objs:
        groups.setdefault(moving_group(o) or _ao_group(zone, o) or 'static', []).append(o)
    return groups


def passes(zone, res=None, only=None):
    z = ZONES[zone]
    res = res or z['res']
    scene = bpy.context.scene
    objs = zone_objects(zone)
    groups = _groups(zone, objs)
    frame = bpy.data.objects['FACTORY_frame_origin']
    pivots = {name: bpy.data.objects[p] if p else frame for name, _, p, _ in MOVING}
    pivots['static'] = frame
    ao_groups = z.get('ao_groups', {})
    for gname in ao_groups:
        pivots[gname] = frame
    occl = _occluders()
    hidden = {name for name, _, _, h in MOVING if h}
    never_static = {o for o in occl if moving_group(o) in hidden}
    ao_distance = z.get('ao_distance', AO_DISTANCE)
    keep = _engine_cycles(scene)
    ov = view3d_override()
    temps, proxies = [], {}
    samples = dict(albedo=4, rmf=4, pos=1, nev=24, ao=48, crease=4)
    _uv_target(objs, 'bake')
    try:
        for gname, group in groups.items():
            # Proxy slots carry the source materials, so each pass can swap in its emission copies.
            src_keep = {}
            for o in group:
                src_keep[o.name] = [s.material for s in o.material_slots]
                src = source_materials(o)
                for i, sm in enumerate(src):
                    if sm:
                        o.material_slots[i].material = sm
            try:
                proxies[gname] = _proxy(group, ov)
            finally:
                for o in group:
                    for i, m in enumerate(src_keep[o.name]):
                        o.material_slots[i].material = m
            _uv_target([proxies[gname]], 'bake')
        for p in PASSES:
            if only and p not in only:
                continue
            if p == 'crease' and zone not in CREASE_ZONES:
                continue
            for gname, group in groups.items():
                proxy = proxies[gname]
                img = new_image('z31_%s_%s_%s' % (zone, p, gname), res)
                if p == 'ao':
                    if gname == 'static' or gname in ao_groups:
                        ignore = ao_groups.get(gname, ((), ()))[1]
                        pool = {o for o in occl - never_static if not any(o.name.startswith(p) for p in ignore)}
                        visible = (_near(pool, group, ao_distance + 0.02) - set(group)) | {proxy}
                    else:
                        visible = {proxy}
                else:
                    visible = {proxy}
                before = _hide_all_but(scene, visible)
                slot_src = [s.material for s in proxy.material_slots]
                try:
                    for i, sm in enumerate(slot_src):
                        if sm is None:
                            continue
                        fid = MATERIAL_FAMILY.get(sm.name, (None, 4))[1]
                        m = _pass_material(sm, p, img, pivots[gname], fid, ao_distance)
                        m.name = 'Z31 bake tmp %s %s %s %s' % (zone, p, gname, sm.name)
                        temps.append(m)
                        proxy.material_slots[i].material = m
                    scene.cycles.samples = samples[p]
                    with bpy.context.temp_override(**ov):
                        select_only([proxy])
                        bpy.ops.object.bake(type='EMIT', use_clear=True, margin=0)
                    _save_pass(img)
                finally:
                    _restore_hide(scene, before)
                    for i, sm in enumerate(slot_src):
                        proxy.material_slots[i].material = sm
                log('pass', zone, p, gname, len(group), 'objects')
    finally:
        _uv_target(objs, 'UVMap')
        for proxy in proxies.values():
            me = proxy.data
            bpy.data.objects.remove(proxy)
            if me.users == 0:
                bpy.data.meshes.remove(me)
        for o in objs:
            o.select_set(False)
        for m in temps:
            if m.name in bpy.data.materials:
                bpy.data.materials.remove(m)
        _engine_restore(scene, keep)
    return True


# ---------------------------------------------------------------- step 4: compose wear into base colour and ORM
def _px(name):
    img = bpy.data.images.get(name)
    if img is None:
        img = bpy.data.images.load(str(PASS_DIR / (name + '.exr')), check_existing=False)
        img.name = name
        img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def _dilate(arr, mask, steps=12):
    arr = arr.copy(); m = mask.copy()
    for _ in range(steps):
        acc = np.zeros_like(arr); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            mm = np.roll(np.roll(m, dy, 0), dx, 1)
            acc += np.roll(np.roll(arr, dy, 0), dx, 1) * mm[..., None]
            cnt += mm
        grow = (~m) & (cnt > 0)
        arr[grow] = acc[grow] / cnt[grow][:, None]
        m = m | grow
    # Anything still empty gets the mean, so far mips do not pull in black.
    if (~m).any():
        arr[~m] = arr[m].mean(0)
    return arr


def _to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def _gauss2(x, y, cx, cy, r):
    return np.exp(-0.5 * (((x - cx) ** 2 + (y - cy) ** 2) / (r * r)))


def compose(zone):
    objs = zone_objects(zone)
    groups = _groups(zone, objs)
    cover = None
    acc = {}
    for gname in groups:
        nev = _px('z31_%s_nev_%s' % (zone, gname))
        m = nev[..., 2] > 0.5
        for key in ('albedo', 'rmf', 'pos', 'nev', 'ao') + (('crease',) if zone in CREASE_ZONES else ()):
            a = _px('z31_%s_%s_%s' % (zone, key, gname))
            if key not in acc:
                acc[key] = np.zeros_like(a)
            acc[key][m] = a[m]
        acc.setdefault('wheel', np.zeros(m.shape, bool))
        if gname == 'wheel':
            acc['wheel'] |= m
        cover = m if cover is None else (cover | m)
    alb = acc['albedo'][..., :3]
    rmf = acc['rmf']; nev = acc['nev']; ao = acc['ao'][..., 0].copy()
    pos = acc['pos'][..., :3] - 4.0
    rough, metal = rmf[..., 0].copy(), rmf[..., 1]
    fid = np.rint(rmf[..., 2] * 16 - 1).astype(np.int32)
    up = np.clip((nev[..., 0] * 2 - 1 - 0.5) / 0.5, 0, 1)
    edge = np.clip(nev[..., 1], 0, 1) * np.clip((ao - 0.55) / 0.3, 0, 1)   # convex edges (concave ones are dark in AO)
    cav = np.clip((0.92 - ao) / 0.92, 0, 1)
    base = alb.copy()
    leather = (fid == 0) | (fid == 8)
    soft = leather | (fid == 1)
    hard = (fid == 2) | (fid == 3)
    fabric = (fid == 5) | (fid == 6)
    metalc = fid == 7
    paint = fid == 9
    # Cavity grime folded into colour: three's aoMap only darkens indirect light, and the night cabin is mostly direct.
    # Exterior: lighter on clear-coated paint (washed), none on the near-black trim/rubber (class 10).
    grime = np.where(metalc, 0.22, np.where(paint, 0.30, np.where(fid == 10, 0.0, 0.42)))
    base *= (1 - grime * cav ** 0.8)[..., None]
    rough = np.where(paint, rough + 0.06 * cav, rough)                       # dull film in panel gaps
    rough = np.where(soft | hard, rough + 0.10 * cav, rough)               # dust settles in crevices
    # Leather is semi-matte: the source procedural roughness (about 0.35) read as wet in the night drive.
    rough = np.where(fid == 8, np.maximum(rough, 0.5), rough)
    rough = np.where(fid == 0, np.maximum(rough, 0.45), rough)
    # Survivor wear: polished edges on leather and vinyl, faint scuffs on plastic, dulled metal edges.
    rough = np.where(soft, rough - 0.15 * edge, rough)
    base = np.where(soft[..., None], base * (1 - 0.12 * edge)[..., None], base)
    rough = np.where(hard, rough - 0.10 * edge, rough)
    base = np.where(hard[..., None], base + 0.010 * edge[..., None], base)
    rough = np.where(metalc, rough + 0.06 * edge, rough)
    # Leather facing up (cushions, armrests, lid) is slightly polished by use.
    rough = np.where(leather, rough - 0.06 * up, rough)
    # Faint dust on upward-facing plastic and vinyl.
    dust = 0.05 * up * (hard | (fid == 1))
    base = base * (1 - dust[..., None]) + np.array([0.05, 0.047, 0.043]) * dust[..., None]
    rough = rough + 2.0 * dust
    # Fabric: slightly lighter, flattened pile on the tops of things.
    base = np.where(fabric[..., None], base * (1 + 0.15 * up)[..., None], base)
    if zone == 'driver':
        # Rim: hand polish at 9 and 3, lighter at 10 and 2 and at the bottom (wheel pivot frame: +Y up).
        x, y = pos[..., 0], pos[..., 1]
        r = np.hypot(x, y)
        th = np.degrees(np.arctan2(x, y))
        def g(c, s):
            d = (th - c + 180) % 360 - 180
            return np.exp(-0.5 * (d / s) ** 2)
        hand = np.clip(g(90, 22) + g(-90, 22) + 0.55 * (g(55, 14) + g(-55, 14)) + 0.3 * g(180, 25), 0, 1)
        hand *= (fid == 0) & acc['wheel'] & (r > 0.13) & (r < 0.23)
        rough = rough - 0.28 * hand
        base = base * (1 - 0.18 * hand)[..., None]
    if zone == 'seats':
        # Entry wear on the driver's outer cushion bolster (factory frame: driver at X < 0).
        sx = bpy.data.objects.get('SEAT_driver_cushion')
        cx = sx.matrix_world.translation.x - bpy.data.objects['FACTORY_frame_origin'].matrix_world.translation.x if sx else -0.37
        bol = np.clip((cx - 0.17 - pos[..., 0]) / 0.06, 0, 1) * (pos[..., 2] < 0.55) * leather
        rough = rough - 0.15 * bol
        base = base * (1 + 0.25 * bol)[..., None]
    crease_stats = None
    if 'crease' in acc:
        # Leather folds: no fixed light direction (the cabin light moves), only the valleys of the crease height
        # darken, like the cavity term. Range from the measured percentiles so tuning survives a noise change.
        hc, has = acc['crease'][..., 0], (acc['crease'][..., 1] > 0.5) & (fid == 8) & cover
        if has.any():
            lo, mid, hi = np.percentile(hc[has], (5, 50, 95))
            valley = np.clip((mid - hc) / max(mid - lo, 1e-4), 0, 1) ** 1.5 * has
            base = base * (1 - CREASE_DARKEN * valley)[..., None]
            crease_stats = dict(px=int(has.sum()), p5=round(float(lo), 3), p50=round(float(mid), 3),
                                p95=round(float(hi), 3), valley_mean=round(float(valley[has].mean()), 3),
                                slope=crease_slope(zone, hc, has))
    if zone == 'shell':
        # Heel wear on the driver's carpet, behind the accelerator.
        acc_p = bpy.data.objects.get('SHELL_pedal_accelerator_pad') or bpy.data.objects.get('SHELL_pedal_accelerator_arm')
        if acc_p:
            fr = bpy.data.objects['FACTORY_frame_origin'].matrix_world.translation
            hp = acc_p.matrix_world.translation - fr
            heel = _gauss2(pos[..., 0], pos[..., 1], hp.x - 0.04, hp.y - 0.24, 0.07) * (fid == 5) * up
            base = base * (1 + 0.6 * heel)[..., None]
    rough = np.clip(rough, 0.05, 1.0)
    orm = np.stack([np.clip(ao, 0, 1) ** 0.8, rough, np.clip(metal, 0, 1)], -1)
    if ZONES[zone].get('factor_colours'):
        # Multipliers on the material factors (see baked_material). Both images are grey (R=G=B): the GLB stores
        # JPEG with subsampled chroma, and AO in R alone over constant G/B smeared into 6 cm blocks. 'orm' is then
        # the occlusion image only (roughness and metallic stay factors).
        mult = np.clip(1 - grime * cav ** 0.8, 0, 1)
        base = np.repeat(mult[..., None], 3, -1)
        orm = np.repeat((np.clip(ao, 0, 1) ** 0.8)[..., None], 3, -1)
        # Texels buried inside another part (a marker or lamp pressed into the panel) bake to AO ~0 and leave hard
        # holes that ring after compression; fill them from the visible texels around them.
        buried = cover & (ao < 0.05)
        cover = cover & ~buried
    base = _dilate(base, cover)
    orm = _dilate(orm, cover)
    res = base.shape[0]
    for name, data, cs in (('basecolor', _to_srgb(base), 'sRGB'), ('orm', orm, 'Non-Color')):
        img = new_image('z31_%s_%s' % (zone, name), res, float_buffer=False, color=(0, 0, 0, 1), colorspace=cs)
        rgba = np.concatenate([data, np.ones(data.shape[:2] + (1,), np.float32)], -1).astype(np.float32)
        img.pixels.foreach_set(rgba.ravel())
        path = TEX / ('%s_%s.png' % (zone, name))
        img.filepath_raw = str(path); img.file_format = 'PNG'; img.save()
        img.source = 'FILE'; img.filepath = bpy.path.relpath(str(path)); img.reload()
    stats = dict(cover=round(float(cover.mean()), 3), ao_mean=round(float(ao[cover].mean()), 3),
                 edge_mean=round(float(edge[cover].mean()), 4), rough_mean=round(float(rough[cover].mean()), 3),
                 pos_range=[round(float(pos[cover][:, i].min()), 2) for i in range(3)] + [round(float(pos[cover][:, i].max()), 2) for i in range(3)],
                 crease=crease_stats)
    log('compose', zone, stats)
    return stats


def crease_slope(zone, hc=None, has=None):
    """Write the crease height's slope map for the runtime crease normal (see CREASE_SLOPE_RANGE).

    compose() passes its accumulated height and leather mask. Called alone, it rebuilds both from the raw passes
    in PASS_DIR (no scene objects needed), so the map can be regenerated without re-baking."""
    if hc is None:
        groups = sorted(p.stem[len('z31_%s_crease_' % zone):] for p in PASS_DIR.glob('z31_%s_crease_*.exr' % zone))
        if not groups:
            raise RuntimeError('No crease passes for %s in %s' % (zone, PASS_DIR))
        hc = has = None
        for g in groups:
            m = _px('z31_%s_nev_%s' % (zone, g))[..., 2] > 0.5
            cr, rmf = _px('z31_%s_crease_%s' % (zone, g)), _px('z31_%s_rmf_%s' % (zone, g))
            fid = np.rint(rmf[..., 2] * 16 - 1).astype(np.int32)
            if hc is None:
                hc, has = np.zeros(m.shape, np.float32), np.zeros(m.shape, bool)
            hc[m] = cr[..., 0][m]
            has[m] = (cr[..., 1] > 0.5)[m] & (fid == 8)[m]
    h, w = hc.shape
    # One-sided differences where a neighbour leaves the leather, zero where both do: no fold at chart borders.
    def axis_slope(ax):
        fwd = np.roll(hc, -1, ax) - hc; bwd = hc - np.roll(hc, 1, ax)
        okf = has & np.roll(has, -1, ax); okb = has & np.roll(has, 1, ax)
        return np.where(okf & okb, 0.5 * (fwd + bwd), np.where(okf, fwd, np.where(okb, bwd, 0.0)))
    # Blender rows run bottom-up; glTF V runs top-down, so dH/dV flips sign. Per texel -> per UV unit.
    su, sv = axis_slope(1) * w, -axis_slope(0) * h
    # Feather the mask edge over a few texels so stitching lines do not get a hard ridge.
    f = has.astype(np.float32)
    for _ in range(3):
        f = (f + np.roll(f, 1, 0) + np.roll(f, -1, 0) + np.roll(f, 1, 1) + np.roll(f, -1, 1)) / 5
    f = np.clip(f * 2 - 1, 0, 1) * has
    su, sv = su * f, sv * f
    k = max(1, w // CREASE_SLOPE_RES)
    if k > 1:
        su = su.reshape(h // k, k, w // k, k).mean((1, 3)); sv = sv.reshape(h // k, k, w // k, k).mean((1, 3))
        f = f.reshape(h // k, k, w // k, k).mean((1, 3))
    mag = np.hypot(su, sv)[f > 0.5]
    clip = float((np.abs(np.stack([su, sv])) > CREASE_SLOPE_RANGE).mean())
    enc = np.stack([su, sv], -1) / CREASE_SLOPE_RANGE * 0.5 + 0.5
    rgba = np.concatenate([np.clip(enc, 0, 1), f[..., None], np.ones(f.shape + (1,))], -1).astype(np.float32)
    res = rgba.shape[0]
    img = new_image('z31_%s_crease_slope' % zone, res, float_buffer=False, color=(0.5, 0.5, 0, 1), colorspace='Non-Color')
    img.pixels.foreach_set(rgba.ravel())
    out = []
    for path in (TEX / ('%s_crease_slope.png' % zone), ROOT / 'public' / 'models' / ('z31-%s-crease.png' % zone)):
        img.filepath_raw = str(path); img.file_format = 'PNG'; img.save(); out.append(path.name)
    stats = dict(res=res, files=out, slope_p50=round(float(np.percentile(mag, 50)), 2) if mag.size else 0,
                 slope_p99=round(float(np.percentile(mag, 99)), 2) if mag.size else 0, clipped=round(clip, 5))
    log('crease_slope', zone, stats)
    return stats


# ---------------------------------------------------------------- step 5: baked materials
def gltf_output_group():
    ng = bpy.data.node_groups.get('glTF Material Output')
    if not ng:
        ng = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        ng.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        ng.interface.new_socket(name='Thickness', in_out='INPUT', socket_type='NodeSocketFloat')
    return ng


def baked_name(src_name, zone):
    return src_name + (' · baked' if zone == 'driver' else ' · ' + zone)


def baked_material(src, zone):
    name = baked_name(src.name, zone)
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    spb = next(n for n in src.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (600, 0)
    pb = nt.nodes.new('ShaderNodeBsdfPrincipled'); pb.location = (300, 0)
    nt.links.new(pb.outputs[0], out.inputs['Surface'])
    for s in ('IOR', 'Coat Weight', 'Coat Roughness', 'Specular IOR Level'):
        if s in spb.inputs and s in pb.inputs and not spb.inputs[s].is_linked:
            pb.inputs[s].default_value = spb.inputs[s].default_value
    if MATERIAL_FAMILY.get(src.name, (None,))[0] in ('leather', 'seatleather') and pb.inputs['Coat Weight'].default_value > 0:
        # A mirror-smooth coat (source coat roughness 0.03) gave leather pinpoint highlights in the night drive.
        pb.inputs['Coat Weight'].default_value = min(pb.inputs['Coat Weight'].default_value, 0.1)
        pb.inputs['Coat Roughness'].default_value = max(pb.inputs['Coat Roughness'].default_value, 0.35)
    uvb = nt.nodes.new('ShaderNodeUVMap'); uvb.uv_map = 'bake'; uvb.location = (-700, 200)
    tb = nt.nodes.new('ShaderNodeTexImage'); tb.image = bpy.data.images['z31_%s_basecolor' % zone]; tb.location = (-400, 300)
    to = nt.nodes.new('ShaderNodeTexImage'); to.image = bpy.data.images['z31_%s_orm' % zone]; to.location = (-400, 0)
    nt.links.new(uvb.outputs['UV'], tb.inputs['Vector']); nt.links.new(uvb.outputs['UV'], to.inputs['Vector'])
    sep = nt.nodes.new('ShaderNodeSeparateColor'); sep.location = (-100, 0)
    nt.links.new(to.outputs['Color'], sep.inputs['Color'])
    if ZONES[zone].get('factor_colours'):
        # Texture x source factor; the glTF exporter writes baseColorFactor / roughnessFactor / metallicFactor.
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.location = (0, 300)
        mix.inputs['Factor'].default_value = 1.0
        nt.links.new(tb.outputs['Color'], mix.inputs[6])
        mix.inputs[7].default_value = spb.inputs['Base Color'].default_value
        nt.links.new(mix.outputs[2], pb.inputs['Base Color'])
        for sock in ('Roughness', 'Metallic'):
            pb.inputs[sock].default_value = spb.inputs[sock].default_value
    else:
        nt.links.new(tb.outputs['Color'], pb.inputs['Base Color'])
        nt.links.new(sep.outputs[1], pb.inputs['Roughness'])
        nt.links.new(sep.outputs[2], pb.inputs['Metallic'])
    grp = nt.nodes.new('ShaderNodeGroup'); grp.node_tree = gltf_output_group(); grp.location = (300, -400)
    nt.links.new(sep.outputs[0], grp.inputs['Occlusion'])
    family = MATERIAL_FAMILY.get(src.name, (None, 4))[0]
    if family:
        fam = FAMILIES[family]
        uvm = nt.nodes.new('ShaderNodeUVMap'); uvm.uv_map = 'UVMap'; uvm.location = (-900, -300)
        mp = nt.nodes.new('ShaderNodeMapping'); mp.vector_type = 'POINT'; mp.location = (-700, -300)
        mp.inputs['Scale'].default_value = (1 / fam['size'], 1 / fam['size'], 1)
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.location = (-400, -300)
        tn.image = bpy.data.images['z31_tile_%s_normal' % family]
        tn.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.space = 'TANGENT'; nm.uv_map = 'UVMap'; nm.location = (-100, -300)
        nm.inputs['Strength'].default_value = GRAIN_GAIN.get(family, 1.0)   # exported as normalTexture.scale
        nt.links.new(uvm.outputs['UV'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], tn.inputs['Vector'])
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], pb.inputs['Normal'])
    m['z31_baked_from'] = src.name
    m['z31_zone'] = zone
    return m


def _baked_slots(zone, o):
    """Used slots that take the zone's baked material (per-slot exclusions keep their source)."""
    src = source_names(o)
    if 'slot_exclude' not in ZONES[zone]:
        return used_slots(o)
    return [i for i in used_slots(o) if not _excluded_material(src[i], zone)]


def materials(zone):
    families = {MATERIAL_FAMILY.get(source_names(o)[i], (None,))[0] for o in zone_objects(zone) for i in _baked_slots(zone, o)} - {None}
    images = ['z31_%s_basecolor' % zone, 'z31_%s_orm' % zone] + ['z31_tile_%s_normal' % k for k in families]
    for n in images:
        if n not in bpy.data.images:
            raise RuntimeError('missing image ' + n + ': run tiles() and compose() first')
    objs = zone_objects(zone)
    made = {}
    for o in objs:
        src = source_materials(o)
        for i in _baked_slots(zone, o):
            sm = src[i]
            # The baked copy replaces the source in every slot; without a fake user the source has no users and is
            # purged on save, and the distance-LOD export (which swaps sources back) then embeds the atlas instead.
            sm.use_fake_user = True
            if sm.name not in made:
                made[sm.name] = baked_material(sm, zone)
            o.material_slots[i].material = made[sm.name]
    # Data images are scratch: drop them so the .blend stays small.
    for img in list(bpy.data.images):
        if any(img.name.startswith('z31_%s_%s_' % (zone, p)) for p in PASSES):
            bpy.data.images.remove(img)
    log('materials', zone, len(objs), 'objects', sorted(made))
    return sorted(made)


# ---------------------------------------------------------------- jobs on a Blender timer
def jobs_for(zones, with_tiles=True):
    jobs = [('tiles', tiles, ())] if with_tiles else []
    for z in zones:
        jobs.append(('prepare ' + z, prepare, (z,)))
        for p in PASSES:
            jobs.append(('pass %s %s' % (z, p), passes, (z, None, (p,))))
        jobs.append(('compose ' + z, compose, (z,)))
        jobs.append(('materials ' + z, materials, (z,)))
    return jobs


_STATE = {'jobs': [], 'running': False}


def start(jobs):
    _STATE['jobs'] = list(jobs)
    _STATE['running'] = True
    log('START', len(jobs), 'jobs')

    def tick():
        if not _STATE['jobs']:
            _STATE['running'] = False
            log('DONE')
            return None
        label, fn, args = _STATE['jobs'].pop(0)
        t = time.time()
        try:
            fn(*args)
            log('ok', label, '%.1fs' % (time.time() - t))
        except Exception:
            log('FAIL', label, traceback.format_exc().replace('\n', ' | '))
            _STATE['jobs'] = []
            _STATE['running'] = False
            return None
        return 0.2
    bpy.app.timers.register(tick, first_interval=0.2)
    return len(jobs)


def run(zone='driver'):
    tiles()
    for j in jobs_for([zone], with_tiles=False):
        j[1](*j[2])


class _NS:
    pass


ns = _NS()
for _f in (prepare, tiles, passes, compose, crease_slope, materials, run, zone_objects, audit_uv, jobs_for, start, moving_group, source_names):
    setattr(ns, _f.__name__, _f)
ns.log = BAKE_LOG
ns.state = _STATE
ns.ZONES = ZONES
ns.PASSES = PASSES
ns.PASS_DIR = PASS_DIR
bpy.app.driver_namespace['z31_bake'] = ns

if globals().get('RUN', False):
    run(globals().get('ZONE', 'driver'))
