"""Solar Covenant hulls. See docs/DESIGN.md, 'Ship design language'.

Clean, symmetric, slab-sided naval hulls: blunt chamfered 'cliff' prows, stacked armour
belts, a stepped citadel rising to one aft command tower, square engine banks."""
import parts as P
from shipkit import ring_profile, belt_profile

F = 'covenant'


def _sec(x, hw, top, bot, ct=0.0, cb=0.0, y=0.0, z=0.0):
    return (x, ring_profile(hw, top, bot, ct, cb), y, z)


def _belt(x, top, bot, tw, hw, bt, bb, bw_, kw):
    return (x, belt_profile(top, bot, tw, hw, bt, bb, bw_, kw))


def _bridge(s, x, z, w, depth, g='hull', k=1.0):
    """Command bridge: tapered head with a wrap-around window band and a mast (k scales the height)."""
    s.loft([
        _sec(x + 0.4 * k, w * 0.8, z + 0.75 * k, z + 0.1 * k, 0.2 * k, 0.08 * k),
        _sec(x, w, z + 1.05 * k, z, 0.25 * k, 0.12 * k),
        _sec(x - depth, w, z + 1.05 * k, z, 0.25 * k, 0.12 * k),
        _sec(x - depth - 0.45 * k, w * 0.85, z + 0.85 * k, z + 0.1 * k, 0.2 * k, 0.08 * k),
    ], 'hull', g, bevel=0.04 * k, surface=False)
    s.box((0.04 * k, w * 1.55, 0.2 * k), (x + 0.22 * k, 0, z + 0.48 * k), 'window', group=g, rot=(0, -0.55, 0))
    s.box((depth * 0.8, 0.03 * k, 0.14 * k), (x - depth * 0.5, w + 0.005 * k, z + 0.5 * k), 'window', group=g, mirror=True)
    s.box((depth * 1.1, w * 2.1, 0.1 * k), (x - depth * 0.5, 0, z + 1.1 * k), 'accent', group=g, bevel=0.03 * k)


def frigate(s):
    hp = s.spec['hardpoints']
    # ---- main hull: belted naval section, raked undercut prow under a heavy brow
    s.loft([
        _belt(17.2, 1.15, 0.3, 1.35, 1.9, 0.78, 0.5, 1.98, 1.4),
        _belt(16.6, 1.22, -0.7, 2.0, 2.7, 0.3, -0.15, 2.85, 1.6),
        _belt(15.0, 1.27, -1.6, 2.35, 3.1, 0.05, -0.55, 3.35, 1.9),
        _belt(12.0, 1.3, -2.05, 2.6, 3.3, 0.0, -0.65, 3.6, 2.1),
        _belt(6.0, 1.3, -2.1, 2.8, 3.45, 0.0, -0.7, 3.85, 2.3),
        _belt(1.0, 1.3, -2.1, 2.8, 3.45, 0.0, -0.7, 3.85, 2.3),
        _belt(-4.0, 1.3, -2.1, 2.8, 3.45, 0.0, -0.7, 3.85, 2.3),
        _belt(-9.0, 1.3, -2.1, 2.8, 3.45, 0.0, -0.7, 3.85, 2.3),
        _belt(-13.5, 1.28, -2.0, 2.75, 3.4, 0.0, -0.7, 3.8, 2.25),
        _belt(-16.3, 1.2, -1.85, 2.6, 3.3, 0.0, -0.65, 3.6, 2.1),
        _belt(-16.8, 0.92, -1.5, 2.2, 3.0, 0.0, -0.55, 3.2, 1.8),
    ], 'hull', bevel=0.045, panel=(0.06, 0.03))
    # brow face: sensor slot and forward lights
    s.box((0.1, 2.2, 0.3), (17.2, 0, 0.72), 'dark')
    s.box((0.05, 1.8, 0.07), (17.25, 0, 0.72), 'glow')
    s.box((0.1, 0.12, 0.12), (17.18, 1.75, 1.0), 'window', mirror=True)
    # cutwater keel under the prow
    s.prism([(16.7, -0.55), (15.0, -1.75), (11.0, -2.25), (11.0, -1.9)], -0.18, 0.18, 'dark', plane='XZ', bevel=0.03)
    # ---- battery sponsons (hardpoints 0/1 sit on top of them)
    for i in (0, 1):
        fx, lat = hp[i]['offset']
        sg = 1 if -lat > 0 else -1
        s.prism([(fx + 4.4, sg * 3.2), (fx + 3.0, sg * 6.1), (fx - 2.6, sg * 6.1), (fx - 4.4, sg * 3.2)], -0.9, 0.95, 'hull',
                bevel=0.07, surface=True, top_scale=0.97)
        s.prism([(fx + 3.0, sg * 6.0), (fx + 2.2, sg * 6.45), (fx - 2.0, sg * 6.45), (fx - 2.6, sg * 6.0)], -0.7, 0.65, 'accent', bevel=0.05)
        s.box((5.2, 0.08, 0.2), (fx + 0.1, sg * 6.49, -0.1), 'team')
        s.box((0.14, 0.14, 0.1), (fx + 2.2, sg * 6.5, 0.62), 'glow')
        s.prism([(fx + 2.5, -0.9), (fx - 2.5, -0.9), (fx - 1.5, -1.7), (fx + 1.2, -1.7)], sg * 3.6, sg * 5.4, 'dark', plane='XZ')
        # sponson deck: ring of plates around the turret
        for (dx, dy, w, d) in ((3.1, 0.0, 0.9, 1.6), (-2.6, 0.0, 0.7, 1.8)):
            s.deck_plate([(fx + dx - w / 2, sg * (4.6 + dy - d / 2)), (fx + dx + w / 2, sg * (4.6 + dy - d / 2)),
                          (fx + dx + w / 2, sg * (4.6 + dy + d / 2)), (fx + dx - w / 2, sg * (4.6 + dy + d / 2))], 0.08, 'accent')
    # ---- forward deck: spine plate, hatches, pipe runs, point-defence blisters
    s.deck_plate([(14.6, 0.55), (5.8, 0.6), (5.8, -0.6), (14.6, -0.55)], 0.12, 'accent')
    s.deck_plate([(14.2, 0.25), (6.2, 0.25), (6.2, -0.25), (14.2, -0.25)], 0.08, 'dark', lift=0.12)
    for k in range(5):
        x = 13.2 - k * 1.6
        for sg in (1, -1):
            s.deck_plate([(x - 0.55, sg * 1.0), (x + 0.55, sg * 1.0), (x + 0.55, sg * 1.9), (x - 0.55, sg * 1.9)], 0.06,
                         'dark' if k == 2 else 'hull')
    s.cyl(0.09, 9.5, (9.6, 2.45, 1.39), 'X', 'dark', segs=8, mirror=True)
    s.cyl(0.06, 9.5, (9.6, 2.28, 1.36), 'X', 'dark', segs=6, mirror=True)
    for x in (14.6, 5.4):
        s.sphere(0.32, (x, 1.75, 1.3), 'dark', segs=12, rings=4, hemi=True, mirror=True)
    s.box((1.0, 0.45, 0.04), (15.6, 1.3, 1.3), 'team', mirror=True)
    s.box((0.35, 0.45, 0.04), (16.4, 1.3, 1.3), 'team', mirror=True)
    # ---- dorsal citadel: stepped glacis, carries the missile block and shield dome
    s.loft([
        _sec(5.7, 1.5, 1.65, 1.1, 0.2, 0.0),
        _sec(4.6, 1.95, 2.25, 1.1, 0.35, 0.0),
        _sec(3.5, 2.35, 2.62, 1.1, 0.45, 0.0),
        _sec(-0.5, 2.4, 2.65, 1.1, 0.5, 0.0),
        _sec(-4.0, 2.4, 2.65, 1.1, 0.5, 0.0),
        _sec(-9.0, 2.4, 2.65, 1.1, 0.5, 0.0),
        _sec(-13.2, 2.25, 2.5, 1.1, 0.45, 0.0),
        _sec(-14.0, 1.6, 1.95, 1.1, 0.3, 0.0),
    ], 'hull', bevel=0.045, panel=(0.05, 0.025))
    s.plate(3.0, -12.8, 1.25, 1.95, 1, 0.06, 'accent')
    s.plate(2.8, -12.6, 1.97, 2.12, 1, 0.04, 'team')
    s.windows(-12.4, 2.6, 1.6, 0.55, size=(0.26, 0.12), gap_every=5)
    # citadel roof details
    s.deck_plate([(3.2, 1.2), (1.2, 1.2), (1.2, -1.2), (3.2, -1.2)], 0.1, 'accent')
    s.sphere(0.35, (2.2, 0.75, 2.75), 'dark', segs=12, rings=4, hemi=True)
    s.cyl(0.05, 1.2, (2.2, -0.7, 3.3), 'Z', 'dark', segs=6)
    for k in range(3):
        s.vent(-3.3 - k * 0.0, (k - 1) * 0.95, 2.65, 1.2, 0.7, 5)
    s.deck_plate([(-9.4, 1.5), (-13.0, 1.5), (-13.0, -1.5), (-9.4, -1.5)], 0.12, 'accent')
    # ---- command tower and bridge (aft of the shield dome)
    s.prism([(-10.0, 1.15), (-10.0, -1.15), (-12.9, -1.3), (-12.9, 1.3)], 2.6, 4.35, 'hull', bevel=0.06, top_scale=0.88, surface=True)
    s.box((0.04, 1.6, 0.1), (-10.12, 0, 3.6), 'window')
    _bridge(s, -10.0, 4.3, 2.6, 3.0)
    s.cyl(0.07, 2.4, (-12.2, 0.6, 6.5), 'Z', 'dark', segs=6)
    s.cyl(0.05, 1.5, (-12.8, -0.7, 6.0), 'Z', 'dark', segs=6)
    s.box((0.1, 1.6, 0.06), (-12.2, 0.6, 7.2), 'dark')
    s.sphere(0.07, (-12.2, 0.6, 7.75), 'glow', segs=6, rings=3)
    s.sphere(0.3, (-11.8, -1.3, 5.45), 'accent', segs=12, rings=4, hemi=True)
    # ---- ventral keel and sensor blister
    s.prism([(9.0, -2.0), (6.5, -2.85), (-9.0, -2.85), (-12.0, -2.0)], -0.55, 0.55, 'accent', plane='XZ', bevel=0.06)
    s.sphere(0.6, (-3.0, 0, -2.85), 'dark', segs=14, rings=4, scale=(1, 1, -0.6), hemi=True)
    # ---- flank: belt stripe, plates, window rows
    s.plate(15.6, -16.0, -0.55, -0.2, 1, 0.04, 'team')
    s.plate(16.2, 12.6, 0.2, 0.85, 1, 0.06, 'accent')
    s.plate(3.4, -15.9, -1.75, -1.0, 1, 0.06, 'accent')
    s.windows(-14.8, 2.9, 0.55, 0.42, gap_every=6)
    s.windows(-15.2, 2.9, 0.25, 0.84, gap_every=4)
    s.windows(12.6, 16.0, -1.15, 0.45)
    # ---- stern engine bank (bells belong to the engine hardpoint)
    s.box((2.0, 7.4, 3.0), (-16.4, 0, -0.3), 'dark', bevel=0.08)
    g, ex, ey, ez = s.hardpoint(4, 'engine')
    for y in (1.85, -1.85):
        s.engine_bell((-17.35, y, -0.4), 1.15, 1.3, g, segs=20, size=4.6)
    s.engine_bell((-17.2, 0, 0.95), 0.62, 0.9, g, segs=16, size=3.0)
    for y in (3.1, -3.1):
        s.engine_bell((-17.2, y, 0.6), 0.45, 0.7, g, segs=12, size=2.2)
    s.box((2.6, 3.4, 0.3), (ex, ey, ez + 0.12), 'dark', group=g, bevel=0.05)
    for k in range(6):
        s.box((2.3, 0.08, 0.45), (ex, ey + (k - 2.5) * 0.55, ez + 0.48), 'dark', group=g)
    s.box((2.6, 0.12, 0.1), (ex, ey + 1.75, ez + 0.3), 'glow', group=g, mirror=True)
    s.prism([(-12.0, 2.4), (-14.8, 2.4), (-15.4, 4.7), (-13.0, 4.7)], 1.2, 1.36, 'dark', mirror=True, bevel=0.02)
    s.box((0.12, 0.12, 0.12), (-15.3, 4.68, 1.3), 'glow', mirror=True)
    # ---- hardpoints
    for i, h in enumerate(hp):
        if h['kind'] == 'engine':
            continue
        g, x, y, z = s.hardpoint(i, h['kind'])
        if h['kind'] == 'weapon':
            P.weapon(F, s, g, x, y, z, 1.25 if i < 2 else 1.0, h['weapons'])
        elif h['kind'] == 'shield':
            P.shield(F, s, g, x, y, z, 1.05)
    # ---- aft deck walkways either side of the citadel: regular rows of fittings
    def bollard(x, y, z):
        s.box((0.5, 0.35, 0.22), (x, y, z + 0.1), 'dark', mirror=True)
    s.row(-12.5, 2.5, 3.0, 1.5, bollard)
    s.cyl(0.08, 14.5, (-5.0, 2.62, 1.4), 'X', 'dark', segs=6, mirror=True)
    return dict(uv_tile=8.0)


def interceptor(s):
    """Lance: a chisel-nosed dart with a cranked delta, wingtip guns and canted twin fins."""
    s.loft([
        _sec(2.02, 0.12, 0.10, -0.06, 0.03, 0.03),
        _sec(1.6, 0.22, 0.17, -0.12, 0.06, 0.05),
        _sec(0.6, 0.34, 0.26, -0.18, 0.1, 0.07),
        _sec(-0.6, 0.38, 0.28, -0.2, 0.11, 0.08),
        _sec(-1.5, 0.36, 0.26, -0.2, 0.1, 0.08),
        _sec(-1.85, 0.3, 0.22, -0.17, 0.08, 0.06),
    ], 'hull', bevel=0.012)
    # armoured canopy with lit side slits
    s.loft([_sec(1.32, 0.07, 0.2, 0.13, 0.02, 0.0), _sec(0.95, 0.16, 0.36, 0.16, 0.07, 0.0),
            _sec(0.25, 0.17, 0.37, 0.2, 0.08, 0.0), _sec(-0.2, 0.11, 0.3, 0.22, 0.05, 0.0)], 'dark', bevel=0.008, surface=False)
    s.box((0.3, 0.01, 0.03), (0.62, 0.168, 0.3), 'window', mirror=True)
    s.box((0.18, 0.2, 0.03), (-0.05, 0, 0.33), 'accent')
    # cranked delta with a little anhedral
    wing = [(0.45, 0.3), (-0.75, 1.55), (-1.45, 1.65), (-1.5, 0.3)]
    s.prism(wing, -0.06, 0.02, 'hull', bevel=0.01, mirror=True, top_scale=0.97, rot=(-0.12, 0, 0), pivot=(0, 0.3, -0.02))
    s.prism([(-0.62, 1.22), (-0.8, 1.42), (-1.38, 1.47), (-1.32, 1.22)], -0.066, 0.026, 'team', mirror=True, rot=(-0.12, 0, 0), pivot=(0, 0.3, -0.02))
    s.prism([(0.3, 0.42), (-0.3, 0.95), (-0.45, 0.9), (0.1, 0.38)], -0.064, 0.024, 'accent', mirror=True, rot=(-0.12, 0, 0), pivot=(0, 0.3, -0.02))
    # wingtip gun pods
    s.cyl(0.075, 1.25, (-0.85, 1.6, -0.17), 'X', 'dark', segs=8, mirror=True)
    s.cyl(0.03, 0.8, (0.1, 1.6, -0.17), 'X', 'dark', segs=6, mirror=True)
    s.cyl(0.045, 0.12, (0.42, 1.6, -0.17), 'X', 'dark', segs=6, mirror=True)
    s.box((0.06, 0.05, 0.05), (-1.47, 1.6, -0.1), 'glow', mirror=True)
    # canted twin fins
    s.prism([(-0.95, 0.22), (-1.65, 0.78), (-1.92, 0.78), (-1.85, 0.22)], 0.255, 0.3, 'hull', mirror=True, bevel=0.01,
            rot=(-0.32, 0, 0), pivot=(0, 0.28, 0.22))
    s.prism([(-1.55, 0.62), (-1.67, 0.76), (-1.9, 0.76), (-1.88, 0.62)], 0.25, 0.305, 'team', mirror=True,
            rot=(-0.32, 0, 0), pivot=(0, 0.28, 0.22))
    # intakes, spine, nose stripe
    s.flank_box(-0.15, 0.02, (0.7, 0.05, 0.16), 1, 'dark')
    s.deck_plate([(0.0, 0.09), (-1.45, 0.12), (-1.45, -0.12), (0.0, -0.09)], 0.025, 'accent')
    s.plate(1.62, 1.3, -0.02, 0.12, 1, 0.012, 'team')
    s.engine_bell((-1.86, 0, 0.02), 0.19, 0.24, segs=10, size=1.2)
    return dict(uv_tile=3.5)


def bomber(s):
    """Hammer: armoured cockpit hull leading two low-slung ordnance pods on an anhedral wing."""
    s.loft([
        _sec(2.5, 0.2, 0.2, -0.1, 0.05, 0.04),
        _sec(2.05, 0.4, 0.34, -0.22, 0.1, 0.08),
        _sec(0.8, 0.52, 0.44, -0.3, 0.14, 0.1),
        _sec(-1.2, 0.54, 0.44, -0.32, 0.14, 0.1),
        _sec(-2.05, 0.42, 0.34, -0.26, 0.12, 0.08),
    ], 'hull', bevel=0.015)
    s.loft([_sec(2.08, 0.1, 0.38, 0.28, 0.03, 0.0), _sec(1.72, 0.28, 0.58, 0.32, 0.1, 0.0),
            _sec(0.9, 0.31, 0.6, 0.38, 0.11, 0.0), _sec(0.4, 0.2, 0.52, 0.4, 0.07, 0.0)], 'dark', bevel=0.01, surface=False)
    s.box((0.5, 0.01, 0.05), (1.3, 0.292, 0.49), 'window', mirror=True)
    # hammerhead brow: a transverse armour block across the nose carrying the forward guns
    s.loft([_sec(1.95, 0.95, 0.12, -0.2, 0.06, 0.06), _sec(1.55, 1.05, 0.16, -0.24, 0.08, 0.08),
            _sec(1.05, 0.95, 0.1, -0.2, 0.05, 0.05)], 'accent')
    for y in (0.78, -0.78):
        s.cyl(0.04, 0.5, (2.15, y, -0.04), 'X', 'dark', segs=6)
    s.box((0.06, 0.06, 0.05), (1.55, 1.07, 0.0), 'glow', mirror=True)
    # ordnance pods: octagonal, low and set back, chisel fronts with launch tubes
    pod_y, pod_z = 1.55, -0.28
    s.loft([_sec(1.05, 0.2, 0.08, -0.2, 0.07, 0.07, y=pod_y, z=pod_z), _sec(0.75, 0.34, 0.22, -0.34, 0.11, 0.11, y=pod_y, z=pod_z),
            _sec(-1.85, 0.36, 0.24, -0.36, 0.11, 0.11, y=pod_y, z=pod_z), _sec(-2.3, 0.3, 0.18, -0.3, 0.09, 0.09, y=pod_y, z=pod_z)],
           'hull', mirror=True)
    for dy in (-0.09, 0.09):
        s.cyl(0.055, 0.05, (1.07, pod_y + dy, pod_z - 0.05), 'X', 'dark', segs=8, mirror=True)
    s.deck_plate([(0.55, pod_y + 0.13), (-1.75, pod_y + 0.15), (-1.75, pod_y - 0.15), (0.55, pod_y - 0.13)], 0.03, 'team', mirror=True)
    # anhedral wing from the hull, through the pods, to chamfered tips
    wing = [(0.75, 0.4), (0.45, 2.05), (0.05, 2.45), (-1.05, 2.45), (-1.4, 2.05), (-1.4, 0.4)]
    s.prism(wing, -0.06, 0.06, 'hull', bevel=0.012, mirror=True, top_scale=0.97, rot=(-0.16, 0, 0), pivot=(0, 0.4, 0.0))
    s.prism([(0.25, 1.95), (0.2, 2.2), (-1.2, 2.2), (-1.2, 1.95)], -0.066, 0.066, 'accent', mirror=True, rot=(-0.16, 0, 0), pivot=(0, 0.4, 0.0))
    s.box((0.07, 0.07, 0.06), (-1.0, 2.44, -0.3), 'glow', mirror=True)
    # ventral torpedo on pylons
    s.cyl(0.15, 2.1, (0.0, 0, -0.5), 'X', 'dark', segs=8)
    s.cyl(0.15, 0.32, (1.21, 0, -0.5), 'X', 'team', segs=8, r2=0.03)
    for x in (0.6, -0.6):
        s.box((0.35, 0.06, 0.16), (x, 0, -0.37), 'dark')
    # dorsal spine, team band, antenna
    s.deck_plate([(0.3, 0.16), (-1.9, 0.2), (-1.9, -0.2), (0.3, -0.16)], 0.04, 'accent')
    s.plate(0.3, -1.9, -0.12, 0.0, 1, 0.015, 'team')
    s.cyl(0.015, 0.4, (-1.3, 0.12, 0.62), 'Z', 'dark', segs=4)
    for y in (pod_y, -pod_y):
        s.engine_bell((-2.28, y, pod_z), 0.22, 0.26, segs=8, size=1.2)
    s.engine_bell((-2.03, 0, 0.05), 0.2, 0.24, segs=8, size=0.95)
    return dict(uv_tile=3.5)


def corvette(s):
    """Sentinel: a slim belted escort flanked by two outboard engine nacelles."""
    s.loft([
        _belt(8.0, 0.7, 0.3, 0.8, 1.05, 0.5, 0.35, 1.1, 0.6),
        _belt(7.6, 0.74, -0.35, 1.05, 1.35, 0.15, -0.1, 1.45, 0.7),
        _belt(6.4, 0.78, -0.85, 1.15, 1.48, 0.05, -0.25, 1.62, 0.8),
        _belt(2.0, 0.8, -0.95, 1.2, 1.55, 0.0, -0.3, 1.7, 0.85),
        _belt(-7.3, 0.76, -0.9, 1.15, 1.5, 0.0, -0.28, 1.62, 0.8),
        _belt(-7.7, 0.6, -0.72, 0.95, 1.3, 0.0, -0.22, 1.4, 0.65),
    ], 'hull', bevel=0.03, panel=(0.04, 0.02))
    s.box((0.06, 1.3, 0.16), (8.0, 0, 0.5), 'dark')
    s.box((0.04, 1.1, 0.05), (8.03, 0, 0.5), 'glow')
    s.prism([(7.7, -0.3), (6.6, -0.95), (4.0, -1.12), (4.0, -0.88)], -0.08, 0.08, 'dark', plane='XZ')
    # laser sponsons at the forward mounts
    s.prism([(5.4, 1.2), (4.9, 2.65), (3.1, 2.65), (2.6, 1.2)], -0.4, 0.45, 'hull', bevel=0.03, mirror=True, surface=True, top_scale=0.96)
    s.prism([(4.9, 2.6), (4.6, 2.82), (3.3, 2.82), (3.1, 2.6)], -0.3, 0.3, 'accent', mirror=True)
    s.box((1.2, 0.04, 0.1), (3.95, 2.84, -0.05), 'team', mirror=True)
    s.box((0.07, 0.07, 0.06), (4.75, 2.8, 0.32), 'glow', mirror=True)
    # dorsal citadel carrying the two flak turrets, bridge aft
    s.loft([_sec(3.7, 0.6, 1.05, 0.7, 0.1), _sec(3.0, 0.95, 1.32, 0.7, 0.2), _sec(-5.6, 0.95, 1.32, 0.7, 0.2),
            _sec(-6.4, 0.7, 1.1, 0.7, 0.15)], 'hull', bevel=0.03, panel=(0.035, 0.018))
    s.plate(2.8, -5.4, 0.85, 1.12, 1, 0.03, 'team')
    s.windows(-5.2, 2.6, 0.98, 0.3, size=(0.13, 0.06), gap_every=6)
    s.prism([(-3.3, 0.62), (-3.3, -0.62), (-5.5, -0.72), (-5.5, 0.72)], 1.25, 1.95, 'hull', bevel=0.03, top_scale=0.9, surface=True)
    _bridge(s, -3.35, 1.92, 1.0, 1.7, k=0.48)
    s.cyl(0.04, 1.3, (-5.0, 0.3, 2.95), 'Z', 'dark', segs=6)
    s.sphere(0.04, (-5.0, 0.3, 3.62), 'glow', segs=6, rings=2)
    # mounts: lasers forward on the sponsons, flak on the citadel
    for mt in s.spec['mounts']:
        fx, lat = mt['mount']
        z = s.deck(fx, -lat)
        P.turret(F, s, 'hull', fx, -lat, z, 0.55 if mt['kind'] == 'laser' else 0.5, 'laser' if mt['kind'] == 'laser' else 'flak')
    # outboard nacelles on swept pylons
    ny, nz = 2.95, -0.25
    s.prism([(-0.6, 1.3), (-1.6, 2.6), (-4.6, 2.6), (-4.6, 1.3)], -0.42, -0.08, 'hull', bevel=0.02, mirror=True)
    s.loft([_sec(-0.7, 0.3, 0.05, -0.45, 0.12, 0.12, y=ny, z=nz), _sec(-1.3, 0.56, 0.3, -0.72, 0.2, 0.2, y=ny, z=nz),
            _sec(-6.8, 0.6, 0.35, -0.76, 0.22, 0.22, y=ny, z=nz), _sec(-7.4, 0.5, 0.26, -0.66, 0.18, 0.18, y=ny, z=nz)],
           'hull', bevel=0.025, mirror=True)
    s.box((0.08, 0.4, 0.3), (-0.68, ny, nz - 0.2), 'dark', mirror=True)
    s.box((0.05, 0.3, 0.06), (-0.64, ny, nz - 0.2), 'glow', mirror=True)
    s.deck_plate([(-1.6, ny + 0.2), (-6.6, ny + 0.24), (-6.6, ny - 0.24), (-1.6, ny - 0.2)], 0.04, 'accent', mirror=True)
    s.plate(-1.6, -6.7, nz - 0.25, nz - 0.08, 1, 0.025, 'team')
    for k in range(5):
        s.box((0.08, 0.6, 0.22), (-3.0 - k * 0.55, ny, nz + 0.46), 'dark', mirror=True)
    for y in (ny, -ny):
        s.engine_bell((-7.35, y, nz - 0.2), 0.44, 0.55, segs=12, size=2.9)
    s.engine_bell((-7.65, 0, -0.15), 0.5, 0.6, segs=12, size=2.7)
    # deck and flank detail
    for k in range(4):
        x = 7.0 - k * 0.8
        s.deck_plate([(x - 0.3, 0.3), (x + 0.3, 0.3), (x + 0.3, 0.8), (x - 0.3, 0.8)], 0.03, 'dark' if k == 1 else 'accent', mirror=True, bevel=0.0)
    s.deck_plate([(-5.8, 1.0), (-7.4, 1.0), (-7.4, -1.0), (-5.8, -1.0)], 0.05, 'accent')
    s.plate(7.2, -7.4, -0.25, -0.08, 1, 0.025, 'team', reach=2.0)
    s.plate(-0.8, -7.2, -0.75, -0.45, 1, 0.03, 'accent', reach=2.0)
    s.windows(-7.0, 6.6, 0.35, 0.38, size=(0.14, 0.06), gap_every=5, ymax=1.6)
    s.windows(-6.5, 1.8, -0.6, 0.6, size=(0.14, 0.06), gap_every=4, ymax=1.6)
    s.cyl(0.04, 7.0, (-1.8, 1.12, 0.82), 'X', 'dark', segs=6, mirror=True)
    return dict(uv_tile=5.0)


def cruiser(s):
    """Aegis: a long belted hull with broadside battery sponsons, a forward turret, a dorsal
    launch bay on a long citadel and a tall aft tower."""
    hp = s.spec['hardpoints']
    B = _belt
    mid = (2.3, -4.0, 5.0, 6.0, 0.0, -1.3, 6.6, 4.0)
    s.loft([
        B(35.0, 2.0, 0.6, 2.4, 3.4, 1.4, 0.95, 3.5, 2.4),
        B(34.2, 2.15, -1.3, 3.6, 4.8, 0.6, -0.1, 5.0, 2.8),
        B(31.0, 2.25, -3.0, 4.3, 5.5, 0.2, -0.9, 5.9, 3.3),
        B(26.0, 2.3, -3.8, 4.7, 5.8, 0.0, -1.2, 6.3, 3.7),
        B(18.0, *mid), B(8.0, *mid), B(-2.0, *mid), B(-12.0, *mid), B(-22.0, *mid),
        B(-32.5, 2.25, -3.8, 4.9, 5.9, 0.0, -1.25, 6.5, 3.9),
        B(-34.6, 2.1, -3.5, 4.6, 5.7, 0.0, -1.15, 6.2, 3.6),
        B(-35.2, 1.6, -2.8, 3.9, 5.0, 0.0, -0.95, 5.4, 3.0),
    ], 'hull', bevel=0.08, panel=(0.11, 0.05))
    s.box((0.16, 4.6, 0.55), (35.0, 0, 1.45), 'dark')
    s.box((0.08, 3.9, 0.14), (35.08, 0, 1.45), 'glow')
    s.box((0.16, 0.25, 0.25), (35.0, 3.0, 1.75), 'window', mirror=True)
    s.prism([(34.4, -1.1), (31.0, -3.4), (23.0, -4.4), (23.0, -3.9)], -0.35, 0.35, 'dark', plane='XZ', bevel=0.06)
    # ---- broadside battery sponsons (hardpoints 0/1)
    for i in (0, 1):
        fx, lat = hp[i]['offset']
        sg = 1 if -lat > 0 else -1
        s.prism([(fx + 7.5, sg * 5.8), (fx + 5.0, sg * 11.2), (fx - 5.0, sg * 11.2), (fx - 7.5, sg * 5.8)], -1.9, 1.9, 'hull',
                bevel=0.12, surface=True, top_scale=0.97)
        s.prism([(fx + 5.0, sg * 11.0), (fx + 3.8, sg * 11.8), (fx - 3.8, sg * 11.8), (fx - 5.0, sg * 11.0)], -1.5, 1.4, 'accent', bevel=0.08)
        s.box((7.4, 0.12, 0.4), (fx, sg * 11.86, -0.2), 'team')
        s.box((0.25, 0.25, 0.2), (fx + 4.0, sg * 11.85, 1.35), 'glow')
        s.prism([(fx + 5.0, -1.9), (fx - 5.0, -1.9), (fx - 3.0, -3.5), (fx + 2.5, -3.5)], sg * 6.4, sg * 10.0, 'dark', plane='XZ')
        for (dx, w, d) in ((5.6, 1.6, 3.0), (-5.4, 1.2, 3.4)):
            s.deck_plate([(fx + dx - w / 2, sg * 7.0), (fx + dx + w / 2, sg * 7.0), (fx + dx + w / 2, sg * 10.2),
                          (fx + dx - w / 2, sg * 10.2)], 0.14, 'accent')
        s.windows(fx - 4.5, fx + 4.5, 0.7, 0.7, size=(0.4, 0.16), sign=sg, mirror=False, gap_every=4)
    # ---- forward deck
    s.deck_plate([(33.0, 0.9), (30.6, 1.2), (30.6, -1.2), (33.0, -0.9)], 0.16, 'accent')
    s.deck_plate([(25.5, 1.0), (9.0, 1.1), (9.0, -1.1), (25.5, -1.0)], 0.18, 'accent')
    s.deck_plate([(25.0, 0.45), (9.5, 0.45), (9.5, -0.45), (25.0, -0.45)], 0.12, 'dark', lift=0.18)
    for k in range(7):
        x = 24.0 - k * 2.2
        for sg in (1, -1):
            s.deck_plate([(x - 0.8, sg * 1.7), (x + 0.8, sg * 1.7), (x + 0.8, sg * 3.3), (x - 0.8, sg * 3.3)], 0.1,
                         'dark' if k % 3 == 1 else 'hull')
    s.cyl(0.16, 24.0, (20.0, 4.1, 2.36), 'X', 'dark', segs=8, mirror=True)
    s.cyl(0.1, 24.0, (20.0, 3.8, 2.34), 'X', 'dark', segs=6, mirror=True)
    for x in (31.0, 21.0, 9.5):
        s.sphere(0.6, (x, 3.6, 2.28), 'dark', segs=12, rings=4, hemi=True, mirror=True)
    s.box((2.0, 0.9, 0.06), (32.4, 2.4, 2.28), 'team', mirror=True)
    s.box((0.7, 0.9, 0.06), (33.9, 2.4, 2.28), 'team', mirror=True)
    # ---- dorsal citadel: launch bay forward, turret, shield and tower aft
    C = 4.9
    s.loft([
        _sec(8.2, 3.0, 2.9, 2.0, 0.3, 0.0), _sec(6.9, 4.0, 4.3, 2.0, 0.6, 0.0), _sec(5.5, 4.5, C, 2.0, 0.8, 0.0),
        _sec(-4.0, 4.5, C, 2.0, 0.8, 0.0), _sec(-15.0, 4.5, C, 2.0, 0.8, 0.0), _sec(-26.5, 4.5, C, 2.0, 0.8, 0.0),
        _sec(-28.2, 4.0, 4.5, 2.0, 0.7, 0.0), _sec(-29.2, 3.0, 3.5, 2.0, 0.4, 0.0),
    ], 'hull', bevel=0.08, panel=(0.1, 0.05))
    s.plate(5.0, -27.8, 2.3, 3.6, 1, 0.1, 'accent')
    s.plate(4.8, -27.6, 3.65, 3.9, 1, 0.06, 'team')
    s.windows(-27.0, 4.5, 3.0, 0.8, size=(0.42, 0.18), gap_every=6)
    s.windows(-27.0, 4.5, 4.35, 1.2, size=(0.42, 0.18), gap_every=5)
    for k in range(4):
        s.vent(-6.5 - k * 1.7, 2.9, C, 1.4, 1.0, 5, mirror=True)
    s.deck_plate([(-14.5, 3.0), (-17.0, 3.0), (-17.0, -3.0), (-14.5, -3.0)], 0.16, 'accent')
    s.deck_plate([(-23.5, 3.6), (-28.0, 3.6), (-28.0, -3.6), (-23.5, -3.6)], 0.2, 'dark')
    # ---- command tower and bridge
    s.prism([(-22.8, 2.3), (-22.8, -2.3), (-28.0, -2.6), (-28.0, 2.6)], C - 0.05, 8.2, 'hull', bevel=0.1, top_scale=0.88, surface=True)
    s.box((0.06, 3.0, 0.2), (-23.0, 0, 7.0), 'window')
    s.windows(-27.6, -23.4, 6.4, 0.6, size=(0.3, 0.14), ymax=2.8)
    _bridge(s, -22.9, 8.15, 4.2, 5.2, k=1.8)
    s.cyl(0.14, 4.5, (-26.8, 1.2, 12.5), 'Z', 'dark', segs=8)
    s.cyl(0.1, 3.0, (-27.6, -1.4, 11.6), 'Z', 'dark', segs=6)
    s.box((0.2, 3.2, 0.12), (-26.8, 1.2, 13.8), 'dark')
    s.sphere(0.14, (-26.8, 1.2, 14.85), 'glow', segs=8, rings=3)
    s.sphere(0.6, (-25.4, -2.9, 10.3), 'accent', segs=14, rings=4, hemi=True)
    # ---- ventral keel and blister
    s.prism([(20.0, -4.0), (15.0, -5.6), (-20.0, -5.6), (-26.0, -4.0)], -1.1, 1.1, 'accent', plane='XZ', bevel=0.1)
    s.sphere(1.2, (-6.0, 0, -5.6), 'dark', segs=16, rings=4, scale=(1, 1, -0.6), hemi=True)
    # ---- flank belts and windows
    s.plate(33.5, -34.8, -1.15, -0.5, 1, 0.08, 'team')
    s.plate(34.0, 27.0, 0.4, 1.7, 1, 0.1, 'accent')
    s.plate(4.5, -34.6, -3.4, -2.0, 1, 0.1, 'accent')
    s.windows(-33.5, 30.0, 1.15, 0.8, size=(0.4, 0.17), gap_every=7, skip=((4.5, 19.5),))
    s.windows(-34.0, 30.0, 0.5, 1.6, size=(0.4, 0.17), gap_every=4, skip=((4.5, 19.5),))
    s.windows(-30.0, 22.0, -2.6, 1.4, size=(0.36, 0.15), gap_every=5, skip=((4.5, 19.5),))
    # ---- stern engine bank (bells belong to hardpoint 6)
    s.box((3.6, 13.0, 5.6), (-34.0, 0, -0.65), 'dark', bevel=0.14)
    g, ex, ey, ez = s.hardpoint(6, 'engine')
    for y in (3.1, -3.1):
        s.engine_bell((-35.8, y, -1.0), 2.05, 2.3, g, segs=24, size=8.0)
    s.engine_bell((-35.7, 0, 1.45), 1.15, 1.6, g, segs=18, size=5.0)
    for y in (5.55, -5.55):
        s.engine_bell((-35.7, y, 1.0), 0.85, 1.3, g, segs=14, size=3.6)
    s.box((3.2, 10.0, 0.5), (ex, ey, ez + 0.2), 'dark', group=g, bevel=0.08)
    for k in range(9):
        s.box((3.0, 0.14, 0.9), (ex, ey + (k - 4) * 1.05, ez + 0.85), 'dark', group=g)
    s.box((3.2, 0.2, 0.18), (ex, ey + 4.9, ez + 0.5), 'glow', group=g, mirror=True)
    # radiator wings
    s.prism([(-25.0, 5.0), (-30.5, 5.0), (-32.2, 10.8), (-27.0, 10.8)], 2.1, 2.42, 'dark', mirror=True, bevel=0.05)
    for k in range(5):
        s.box((0.12, 5.4, 0.1), (-26.6 - k * 0.9, 7.9, 2.47), 'accent', mirror=True)
    s.box((0.25, 0.25, 0.25), (-32.0, 10.7, 2.35), 'glow', mirror=True)
    # ---- hardpoints
    for i, h in enumerate(hp):
        if h['kind'] == 'engine':
            continue
        g, x, y, z = s.hardpoint(i, h['kind'])
        if h['kind'] == 'weapon':
            P.weapon(F, s, g, x, y, z, 2.1 if i < 2 else 1.6, h['weapons'])
        elif h['kind'] == 'shield':
            P.shield(F, s, g, x, y, z, 1.9)
        elif h['kind'] == 'hangar':
            P.hangar(F, s, g, x, y, z, 1.4, length=11.0, width=5.2)
            # launch mouth on the citadel glacis
            s.box((1.5, 3.8, 0.3), (6.95, 0, 3.7), 'dark', group=g, rot=(0, 0.66, 0))
            s.box((1.2, 3.3, 0.08), (7.02, 0, 3.86), 'glow', group=g, rot=(0, 0.66, 0))
            for sg in (1, -1):
                s.box((1.6, 0.3, 0.5), (6.95, sg * 2.05, 3.8), 'accent', group=g, rot=(0, 0.66, 0))
    # walkways either side of the citadel
    def bollard(x, y, z):
        s.box((0.7, 0.4, 0.3), (x, y, z + 0.14), 'dark', mirror=True)
    s.row(-27.5, 3.5, 4.78, 2.2, bollard)
    s.cyl(0.13, 31.0, (-12.0, 5.25, 2.46), 'X', 'dark', segs=6, mirror=True)
    return dict(uv_tile=12.0)


def _sponson(s, pts, z0, z1, sg, turret_xy, lights=True):
    """Broadside battery deck: chamfered block with an accent lip, team stripe, bracing and lit gallery."""
    s.prism(pts, z0, z1, 'hull', bevel=0.16, surface=True, top_scale=0.97)
    (xa, ya), (xb, yb), (xc, yc), (xd, yd) = pts
    out = yb
    s.prism([(xb - 0.4, out - sg * 0.3), (xb - 1.6, out + sg * 0.9), (xc + 1.6, out + sg * 0.9), (xc + 0.4, out - sg * 0.3)],
            z0 + 0.5, z1 - 0.5, 'accent', bevel=0.1)
    s.box((abs(xb - xc) - 3.6, 0.16, 0.5), ((xb + xc) / 2, out + sg * 0.96, (z0 + z1) / 2 - 0.4), 'team')
    if lights:
        s.box((0.3, 0.3, 0.25), (xb - 1.8, out + sg * 0.95, z1 - 0.55), 'glow')
    s.prism([(xb - 1.0, z0), (xc + 1.0, z0), (xc + 3.0, z0 - 2.0), (xb - 3.0, z0 - 2.0)], ya + sg * 0.8, out - sg * 0.8, 'dark', plane='XZ')
    s.windows(xc + 1.5, xb - 1.5, (z0 + z1) / 2 + 0.5, 1.1, size=(0.55, 0.22), sign=sg, mirror=False, gap_every=4)
    tx, ty = turret_xy
    for (dx, w) in ((6.0, 2.0), (-6.0, 1.6)):
        if min(xb, xa) < tx + dx < max(xb, xa) + 50 and xc + 1 < tx + dx < xb - 1:
            s.deck_plate([(tx + dx - w / 2, ty - 2.8), (tx + dx + w / 2, ty - 2.8), (tx + dx + w / 2, ty + 2.8), (tx + dx - w / 2, ty + 2.8)],
                         0.18, 'accent')


def battleship(s):
    """Sovereign: the largest Line hull. Three stepped battery sponsons a side, a spinal ion
    cannon on the forward deck, a long citadel with a launch bay, a tall aft tower and twin
    square engine banks."""
    hp = s.spec['hardpoints']
    B = _belt
    mid = (3.5, -6.4, 8.0, 9.6, 0.0, -2.2, 10.4, 6.4)
    s.loft([
        B(55.0, 3.0, 1.0, 4.0, 5.4, 2.2, 1.5, 5.6, 3.8),
        B(54.0, 3.2, -2.0, 5.6, 7.4, 1.0, -0.2, 7.7, 4.4),
        B(50.0, 3.4, -4.8, 6.8, 8.6, 0.4, -1.6, 9.2, 5.2),
        B(42.0, 3.5, -6.0, 7.6, 9.2, 0.0, -2.0, 10.0, 6.0),
        B(30.0, *mid), B(15.0, *mid), B(0.0, *mid), B(-15.0, *mid), B(-30.0, *mid), B(-42.0, *mid),
        B(-50.0, 3.4, -6.0, 7.8, 9.4, 0.0, -2.1, 10.1, 6.1),
        B(-53.8, 3.2, -5.4, 7.4, 9.0, 0.0, -1.9, 9.6, 5.7),
        B(-54.8, 2.6, -4.4, 6.4, 8.0, 0.0, -1.6, 8.5, 4.8),
    ], 'hull', bevel=0.12, panel=(0.17, 0.08))
    s.box((0.2, 7.0, 0.8), (55.0, 0, 2.2), 'dark')
    s.box((0.1, 6.2, 0.2), (55.1, 0, 2.2), 'glow')
    s.box((0.2, 0.4, 0.4), (55.0, 4.6, 2.6), 'window', mirror=True)
    s.prism([(54.4, -1.8), (50.0, -5.2), (38.0, -6.8), (38.0, -6.2)], -0.5, 0.5, 'dark', plane='XZ', bevel=0.08)
    # ---- three battery sponsons a side
    for i in (0, 2, 5):
        fx, lat = hp[i]['offset']
        for sg in (1, -1):
            y = sg * abs(lat)
            if i == 0:
                pts = [(fx + 9.0, sg * 9.2), (fx + 5.5, sg * 15.4), (fx - 5.5, sg * 15.4), (fx - 9.0, sg * 9.2)]
            elif i == 2:
                pts = [(fx + 9.0, sg * 9.2), (fx + 6.0, sg * 19.6), (fx - 6.0, sg * 19.6), (fx - 9.0, sg * 9.2)]
            else:
                pts = [(fx + 7.5, sg * 9.2), (fx + 5.0, sg * 17.4), (fx - 5.0, sg * 17.4), (fx - 7.5, sg * 9.2)]
            _sponson(s, pts, -3.0, 3.3, sg, (fx, y))
    # ---- forward deck around the spinal cannon
    s.deck_plate([(53.0, 1.6), (50.5, 2.2), (50.5, -2.2), (53.0, -1.6)], 0.2, 'accent')
    for k in range(6):
        x = 38.0 - k * 2.6
        for sg in (1, -1):
            s.deck_plate([(x - 1.0, sg * 4.6), (x + 1.0, sg * 4.6), (x + 1.0, sg * 7.0), (x - 1.0, sg * 7.0)], 0.14,
                         'dark' if k % 3 == 1 else 'hull')
    s.deck_plate([(39.0, 1.6), (24.0, 1.8), (24.0, -1.8), (39.0, -1.6)], 0.22, 'accent')
    s.cyl(0.22, 30.0, (38.0, 7.6, 3.56), 'X', 'dark', segs=8, mirror=True)
    s.cyl(0.14, 30.0, (38.0, 7.2, 3.54), 'X', 'dark', segs=6, mirror=True)
    for x in (52.0, 40.0, 22.0):
        s.sphere(0.9, (x, 6.6, 3.5), 'dark', segs=12, rings=4, hemi=True, mirror=True)
    s.box((3.0, 1.4, 0.08), (51.5, 4.0, 3.48), 'team', mirror=True)
    s.box((1.0, 1.4, 0.08), (53.8, 4.0, 3.48), 'team', mirror=True)
    # ---- citadel
    C = 8.5
    s.loft([
        _sec(23.5, 5.0, 5.0, 3.3, 0.5, 0.0), _sec(21.5, 6.2, 7.3, 3.3, 1.0, 0.0), _sec(19.5, 6.8, C, 3.3, 1.3, 0.0),
        _sec(5.0, 6.8, C, 3.3, 1.3, 0.0), _sec(-10.0, 6.8, C, 3.3, 1.3, 0.0), _sec(-25.0, 6.8, C, 3.3, 1.3, 0.0),
        _sec(-44.0, 6.8, C, 3.3, 1.3, 0.0), _sec(-46.5, 6.0, 7.6, 3.3, 1.1, 0.0), _sec(-47.6, 4.8, 6.0, 3.3, 0.6, 0.0),
    ], 'hull', bevel=0.12, panel=(0.15, 0.07))
    s.plate(19.0, -46.0, 3.8, 6.0, 1, 0.14, 'accent')
    s.plate(18.8, -45.8, 6.1, 6.5, 1, 0.08, 'team')
    s.windows(-45.0, 18.5, 4.9, 1.1, size=(0.55, 0.24), gap_every=6)
    s.windows(-45.0, 18.5, 7.2, 1.6, size=(0.55, 0.24), gap_every=5)
    # secondary fire-control tower between the bay and the shield
    s.prism([(-2.0, 2.4), (-2.0, -2.4), (-9.0, -2.8), (-9.0, 2.8)], C - 0.05, C + 2.6, 'hull', bevel=0.1, top_scale=0.86, surface=True)
    s.box((0.08, 3.2, 0.24), (-2.25, 0, C + 1.8), 'window')
    s.sphere(1.3, (-5.5, 0, C + 2.55), 'accent', segs=16, rings=5, hemi=True)
    s.cyl(0.12, 3.0, (-7.8, 1.6, C + 4.0), 'Z', 'dark', segs=6)
    for k in range(4):
        s.vent(-13.0 - k * 2.4, 4.4, C, 2.0, 1.4, 5, mirror=True)
    s.deck_plate([(-36.0, 5.2), (-45.5, 5.2), (-45.5, -5.2), (-36.0, -5.2)], 0.24, 'dark')
    # ---- the tall command tower
    s.prism([(-34.8, 3.6), (-34.8, -3.6), (-44.0, -4.2), (-44.0, 4.2)], C - 0.05, 13.0, 'hull', bevel=0.14, top_scale=0.9, surface=True)
    s.prism([(-35.6, 2.9), (-35.6, -2.9), (-43.0, -3.4), (-43.0, 3.4)], 12.9, 16.6, 'hull', bevel=0.12, top_scale=0.9, surface=True)
    s.windows(-43.4, -35.4, 11.0, 0.9, size=(0.45, 0.2), ymax=4.4)
    s.windows(-42.6, -36.2, 14.6, 0.9, size=(0.45, 0.2), ymax=3.6)
    s.box((0.08, 4.6, 0.26), (-35.1, 0, 11.8), 'window')
    _bridge(s, -35.4, 16.5, 6.4, 7.0, k=2.4)
    s.plate(-36.0, -42.0, 13.4, 13.8, 1, 0.08, 'team')
    s.cyl(0.2, 7.0, (-41.2, 2.0, 22.6), 'Z', 'dark', segs=8)
    s.cyl(0.14, 4.6, (-42.4, -2.0, 21.4), 'Z', 'dark', segs=6)
    s.box((0.3, 4.8, 0.18), (-41.2, 2.0, 24.6), 'dark')
    s.box((0.3, 3.2, 0.16), (-41.2, 2.0, 22.8), 'dark')
    s.sphere(0.2, (-41.2, 2.0, 26.2), 'glow', segs=8, rings=3)
    s.sphere(0.16, (-42.4, -2.0, 23.8), 'glow', segs=8, rings=3)
    s.sphere(0.9, (-39.5, -4.2, 19.6), 'accent', segs=14, rings=4, hemi=True)
    # ---- ventral keel, blisters
    s.prism([(36.0, -6.2), (28.0, -8.6), (-30.0, -8.6), (-40.0, -6.2)], -1.8, 1.8, 'accent', plane='XZ', bevel=0.14)
    for x in (16.0, -14.0):
        s.sphere(1.7, (x, 0, -8.6), 'dark', segs=16, rings=4, scale=(1, 1, -0.6), hemi=True)
    # ---- flank belts, windows
    s.plate(53.0, -54.0, -1.9, -0.9, 1, 0.12, 'team')
    s.plate(54.0, 43.0, 0.6, 2.6, 1, 0.14, 'accent')
    s.plate(8.0, -53.5, -5.3, -3.2, 1, 0.12, 'accent')
    s.windows(-53.0, 50.0, 1.8, 1.2, size=(0.5, 0.22), gap_every=7)
    s.windows(-53.0, 50.0, 0.9, 2.4, size=(0.5, 0.22), gap_every=4)
    s.windows(-48.0, 36.0, -4.0, 2.0, size=(0.45, 0.2), gap_every=5)
    # ---- stern: twin square engine banks (hardpoints 9 and 10), a small centre drive
    s.box((3.6, 5.2, 6.0), (-54.0, 0, -1.4), 'dark', bevel=0.14)
    s.engine_bell((-55.6, 0, -1.4), 1.4, 1.8, segs=16, size=5.0)
    for i in (9, 10):
        g, ex, ey, ez = s.hardpoint(i, 'engine')
        s.box((5.0, 9.6, 8.6), (-53.6, ey, -1.2), 'dark', group=g, bevel=0.16)
        s.box((5.2, 0.3, 0.3), (-53.6, ey + (4.85 if ey > 0 else -4.85), 1.8), 'glow', group=g)
        for dy in (2.3, -2.3):
            s.engine_bell((-56.0, ey + dy, -2.6), 2.4, 2.6, g, segs=22, size=9.5)
        s.engine_bell((-56.0, ey, 1.6), 1.5, 1.8, g, segs=16, size=6.0)
        for k in range(7):
            s.box((4.4, 0.2, 1.1), (-53.4, ey + (k - 3) * 1.25, 3.6), 'dark', group=g)
        s.box((4.6, 8.4, 0.3), (-53.4, ey, 3.2), 'accent', group=g, bevel=0.08)
    # radiator wings
    s.prism([(-36.0, 9.4), (-44.0, 9.4), (-47.0, 18.0), (-40.0, 18.0)], 3.2, 3.7, 'dark', mirror=True, bevel=0.08)
    for k in range(6):
        s.box((0.16, 8.0, 0.14), (-38.6 - k * 1.2, 13.7, 3.78), 'accent', mirror=True)
    s.box((0.35, 0.35, 0.35), (-46.6, 17.9, 3.5), 'glow', mirror=True)
    # ---- hardpoints
    for i, h in enumerate(hp):
        if h['kind'] == 'engine':
            continue
        g, x, y, z = s.hardpoint(i, h['kind'])
        if h['kind'] == 'weapon':
            if P.weapon_style(h['weapons']) == 'ion':
                P.spinal(F, s, g, x, y, z, 3.0)
            else:
                P.weapon(F, s, g, x, y, z, 3.0 if i < 4 else 2.4, h['weapons'])
        elif h['kind'] == 'shield':
            P.shield(F, s, g, x, y, z, 2.8)
        elif h['kind'] == 'hangar':
            P.hangar(F, s, g, x, y, z, 2.0, length=15.0, width=8.0)
            s.box((2.2, 6.0, 0.4), (21.6, 0, 6.3), 'dark', group=g, rot=(0, 0.74, 0))
            s.box((1.8, 5.2, 0.1), (21.75, 0, 6.5), 'glow', group=g, rot=(0, 0.74, 0))
            for sg in (1, -1):
                s.box((2.4, 0.5, 0.8), (21.5, sg * 3.3, 6.4), 'accent', group=g, rot=(0, 0.74, 0))
    def bollard(x, y, z):
        s.box((0.9, 0.6, 0.4), (x, y, z + 0.18), 'dark', mirror=True)
    s.row(-46.0, 18.0, 7.4, 3.2, bollard)
    s.cyl(0.18, 60.0, (-14.0, 8.4, 3.56), 'X', 'dark', segs=6, mirror=True)
    return dict(uv_tile=16.0)


def station(s):
    """Citadel: an octagonal hub with a polished shield crown, joined by eight spokes to a broad
    armoured octagonal ring that carries the batteries, flak and launch bays, outward facing."""
    import math
    from mathutils import Vector
    hp = s.spec['hardpoints']
    # ---- hub: stacked chamfered octagon with a long ventral spine
    s.lathe([(0.0, -30.0), (2.6, -28.0), (5.0, -22.0), (9.0, -18.0), (14.0, -12.0), (18.0, -7.0), (20.0, -3.0), (20.0, 3.5),
             (17.0, 7.5), (12.0, 9.5), (0.0, 9.5)], (0, 0, 0), 'Z', 'hull', segs=8, bevel=0.14, surface=True, rot=(0, 0, math.pi / 8))
    s.lathe([(20.4, -2.2), (20.9, -1.6), (20.9, 2.6), (20.4, 3.2)], (0, 0, 0), 'Z', 'accent', segs=8, cap_start=False, cap_end=False,
            rot=(0, 0, math.pi / 8))
    s.lathe([(17.3, 6.6), (18.2, 5.9), (18.2, 6.9), (17.3, 7.6)], (0, 0, 0), 'Z', 'team', segs=8, cap_start=False, cap_end=False,
            rot=(0, 0, math.pi / 8))
    s.lathe([(14.6, -11.0), (15.4, -10.2), (13.0, -14.2), (12.2, -14.6)], (0, 0, 0), 'Z', 'accent', segs=8, cap_start=False,
            cap_end=False, rot=(0, 0, math.pi / 8))
    for z in (-0.8, 1.6):
        s.ring_windows(30.0, z, 48, size=(0.9, 0.36))
    s.ring_windows(30.0, -5.0, 32, size=(0.8, 0.3))
    s.ring_windows(30.0, -10.0, 24, size=(0.7, 0.3))
    s.cyl(1.0, 6.0, (0, 0, -32.0), 'Z', 'dark', segs=8)
    s.sphere(0.8, (0, 0, -35.2), 'glow', segs=8, rings=3)
    # ---- the ring
    ring = [(40.0, -2.6), (41.5, -3.6), (52.0, -3.6), (54.0, -1.6), (54.0, 2.4), (52.0, 3.6), (41.5, 3.6), (40.0, 2.6), (40.0, -2.6)]
    s.lathe(ring, (0, 0, 0), 'Z', 'hull', segs=8, bevel=0.14, surface=True, cap_start=False, cap_end=False)
    s.lathe([(54.2, -0.9), (54.6, -0.6), (54.6, 1.4), (54.2, 1.7)], (0, 0, 0), 'Z', 'team', segs=8, cap_start=False, cap_end=False)
    s.lathe([(52.2, 3.5), (52.6, 3.6), (47.0, 3.9), (46.6, 3.8)], (0, 0, 0), 'Z', 'accent', segs=8, cap_start=False, cap_end=False)
    s.ring_windows(70.0, 0.4, 64, size=(1.0, 0.4), a0=math.pi / 64)
    s.ring_windows(70.0, -1.4, 64, size=(1.0, 0.4), a0=math.pi / 64)
    # ---- spokes, radiators and docking arms
    for k in range(8):
        a = k * math.pi / 4
        m = s.mark()
        heavy = k % 2 == 0
        w, h = (5.0, 3.6) if heavy else (3.2, 2.4)
        s.box((22.0, w, h), (30.0, 0, 0.4), 'hull' if heavy else 'dark', bevel=0.12)
        s.box((20.0, w * 0.4, 0.3), (30.0, 0, 0.4 + h / 2 + 0.1), 'accent')
        s.box((19.0, 0.2, 0.35), (30.0, w / 2 + 0.05, 0.4), 'glow' if heavy else 'window', mirror=True)
        if not heavy:
            for sg in (1, -1):
                s.prism([(23.0, sg * 1.6), (37.0, sg * 1.6), (35.0, sg * 7.0), (25.0, sg * 7.0)], 0.0, 0.3, 'dark', bevel=0.05)
                for j in range(5):
                    s.box((0.2, 4.6, 0.12), (25.2 + j * 2.2, sg * 4.3, 0.36), 'accent')
        s.spin('hull', m, a)
    for k in range(4):
        a = math.pi / 8 + k * math.pi / 2
        m = s.mark()
        s.box((10.0, 1.6, 1.4), (54.0, 0, 0.4), 'dark', bevel=0.08)
        s.box((1.2, 3.0, 2.4), (58.6, 0, 0.4), 'accent', bevel=0.08)
        s.box((0.3, 0.3, 0.3), (59.4, 0, 1.75), 'glow')
        s.spin('hull', m, a)
    # ring deck: plates, vents and lights along each straight segment
    for k in range(8):
        a = math.pi / 8 + k * math.pi / 4
        ca, sa = math.cos(a), math.sin(a)
        def P2(u, v):
            return (u * ca - v * sa, u * sa + v * ca)
        for j, (v0, v1) in enumerate(((-12.0, -6.5), (-5.5, 5.5), (6.5, 12.0))):
            s.prism([P2(41.0, v0), P2(46.5, v0), P2(46.5, v1), P2(41.0, v1)], 3.5, 3.95 if j != 1 else 4.2,
                    'accent' if j == 1 else 'hull', bevel=0.06, top_scale=0.96)
        for j in range(4):
            v = -3.6 + j * 2.4
            s.prism([P2(42.0, v - 0.5), P2(45.5, v - 0.5), P2(45.5, v + 0.5), P2(42.0, v + 0.5)], 4.15, 4.4, 'dark')
        s.prism([P2(47.5, -10.0), P2(49.0, -10.0), P2(49.0, 10.0), P2(47.5, 10.0)], 3.55, 3.75, 'team')
        lx, ly = P2(49.6, 0.0)
        s.box((0.5, 0.5, 0.3), (lx, ly, 3.75), 'glow')
    # ---- shield crown on the hub
    g, x, y, z = s.hardpoint(6, 'shield')
    P.shield(F, s, g, x, y, z, 4.2)
    # ---- ring hardpoints, each on an octagonal plinth, built facing +X then turned outward
    for i, h in enumerate(hp):
        if h['kind'] == 'shield':
            continue
        fx, lat = h['offset']
        bx, by = fx, -lat
        a = math.atan2(by, bx)
        R = math.hypot(bx, by)
        m = s.mark()
        s.cyl(5.6, 1.0, (R, 0, 4.0), 'Z', 'dark', segs=8, r2=5.0, bevel=0.1, surface=True)
        s.cyl(5.8, 0.25, (R, 0, 3.6), 'Z', 'accent', segs=8)
        s.spin('hull', m, a)
        g, x, y, z = s.hardpoint(i, h['kind'])
        gm = s.mark(g)
        if h['kind'] == 'weapon':
            st = P.weapon_style(h['weapons'])
            P.turret(F, s, g, R, 0, z, 3.2 if st == 'heavy' else 2.6, st, barrels=len(h['weapons']) if st == 'laser' else None)
        elif h['kind'] == 'hangar':
            P.hangar(F, s, g, R, 0, z, 1.8, length=9.0, width=7.0)
            s.box((1.0, 6.4, 2.6), (R + 5.2, 0, z + 1.1), 'dark', group=g, bevel=0.08)
            s.box((0.3, 5.6, 1.8), (R + 5.65, 0, z + 1.1), 'glow', group=g)
        s.spin(g, gm, a)
    return dict(uv_tile=16.0)


BUILDERS = {'interceptor': interceptor, 'bomber': bomber, 'corvette': corvette, 'frigate': frigate, 'cruiser': cruiser,
            'battleship': battleship, 'station': station}
