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


def _bridge(s, x, z, w, depth, g='hull'):
    """Command bridge: tapered head with a wrap-around window band and a mast."""
    s.loft([
        _sec(x + 0.4, w * 0.8, z + 0.75, z + 0.1, 0.2, 0.08),
        _sec(x, w, z + 1.05, z, 0.25, 0.12),
        _sec(x - depth, w, z + 1.05, z, 0.25, 0.12),
        _sec(x - depth - 0.45, w * 0.85, z + 0.85, z + 0.1, 0.2, 0.08),
    ], 'hull', g, bevel=0.04, surface=False)
    s.box((0.04, w * 1.55, 0.2), (x + 0.22, 0, z + 0.48), 'window', group=g, rot=(0, -0.55, 0))
    s.box((depth * 0.8, 0.03, 0.14), (x - depth * 0.5, w + 0.005, z + 0.5), 'window', group=g, mirror=True)
    s.box((depth * 1.1, w * 2.1, 0.1), (x - depth * 0.5, 0, z + 1.1), 'accent', group=g, bevel=0.03)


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


BUILDERS = {'frigate': frigate}
