"""Khar Ascendancy hulls. See docs/DESIGN.md, 'Ship design language'.

Predatory and asymmetric: forked mandible prows, faceted diamond-section spines with
exposed ribs, crescent blade wings swept aft (one side always larger), an offset
hooded bridge, clustered flared engines. Dark bronze and rust with oxblood plates."""
import parts as P
from shipkit import diamond_profile

F = 'khar'


def _d(x, hw, top, bot, mid=0.0, ridge=0.35, keel=0.3, shoulder=0.35, y=0.0, z=0.0):
    return (x, diamond_profile(hw, top, bot, mid, ridge, keel, shoulder), y, z)


def _hooded_bridge(s, x, y, z, length=3.2, w=1.0, g='hull'):
    """Raked, hooded command head with slit windows, like a raptor's skull."""
    s.loft([
        _d(x + 0.9, 0.12, z + 0.55, z + 0.35, z + 0.45, 0.05, 0.05, y=y),
        _d(x, w * 0.8, z + 1.0, z, z + 0.4, 0.2, 0.2, y=y),
        _d(x - length * 0.6, w, z + 1.15, z - 0.05, z + 0.45, 0.25, 0.25, y=y),
        _d(x - length, w * 0.75, z + 0.9, z + 0.1, z + 0.45, 0.2, 0.2, y=y),
    ], 'hull', g, bevel=0.04, surface=False)
    for sg in (1, -1):
        s.box((0.9, 0.03, 0.07), (x - 0.35, y + sg * w * 0.74, z + 0.62), 'window', group=g, rot=(0, -0.12, sg * 0.35))
    s.box((length * 0.7, 0.12, 0.35), (x - length * 0.55, y, z + 1.25), 'accent', group=g, taper=(0.3, 0.4))


def frigate(s):
    hp = s.spec['hardpoints']
    # ---- spine: faceted diamond section, mass aft
    s.loft([
        _d(11.2, 1.1, 0.8, -0.8),
        _d(8.0, 2.3, 1.55, -1.45),
        _d(3.0, 3.0, 2.1, -1.8, 0.05),
        _d(-3.0, 3.4, 2.5, -2.0, 0.1),
        _d(-9.0, 3.3, 2.4, -1.9, 0.1),
        _d(-13.5, 2.9, 2.0, -1.6, 0.05),
        _d(-16.6, 2.1, 1.25, -1.05),
    ], 'hull', bevel=0.05, panel=(0.07, 0.035))
    # ---- forked prow: two mandibles hooking inward
    s.loft([
        _d(2.5, 1.2, 0.9, -1.0, y=2.5),
        _d(8.0, 1.5, 1.05, -1.1, y=3.4),
        _d(12.0, 1.1, 0.85, -0.85, y=3.35),
        _d(15.0, 0.6, 0.5, -0.5, ridge=0.15, keel=0.12, y=2.7),
        _d(17.0, 0.08, 0.1, -0.1, ridge=0.02, keel=0.02, y=1.6),
    ], 'hull', bevel=0.04, mirror=True, panel=(0.05, 0.03))
    # mandible armour scales and a red-lit maw between them
    for k, (x0, x1) in enumerate(((14.6, 11.4), (11.8, 8.4), (8.8, 5.2))):
        s.flank_box((x0 + x1) / 2, 0.15, (x0 - x1, 0.1, 0.9 - k * 0.05), 1, 'accent', taper=(0.85, 1.0), out=0.02)
    s.box((0.1, 1.3, 0.7), (11.05, 0, 0.0), 'glow')
    for z in (0.5, -0.5):
        for yy in (0.45, -0.45):
            s.box((0.9, 0.16, 0.16), (11.5, yy, z * 0.9), 'dark', taper=(0.2, 0.2))
    # ---- battery shoulders carrying hardpoints 0/1
    for i in (0, 1):
        fx, lat = hp[i]['offset']
        sg = 1 if -lat > 0 else -1
        s.prism([(fx + 2.8, sg * 3.5), (fx + 1.6, sg * 6.3), (fx - 1.6, sg * 6.1), (fx - 3.4, sg * 3.5)], -0.55, 0.95, 'hull',
                bevel=0.06, surface=True, top_scale=0.86)
        s.prism([(fx + 1.6, sg * 6.2), (fx + 3.6, sg * 7.0), (fx - 0.4, sg * 6.35)], -0.15, 0.3, 'accent', bevel=0.03)
        s.box((0.14, 0.14, 0.1), (fx + 3.3, sg * 6.9, 0.32), 'glow')
    # ---- crescent blade wings, deliberately unequal: a long starboard scythe, a shorter
    # notched port blade
    port = [(-1.0, 2.9), (-7.0, 6.0), (-13.4, 7.4), (-11.6, 5.6), (-13.0, 4.6), (-14.4, 3.0)]
    stbd = [(0.2, -3.0), (-8.0, -8.3), (-17.0, -11.0), (-12.9, -6.4), (-15.2, -3.0)]
    for pts, sg in ((port, 1), (stbd, -1)):
        s.prism(pts, -0.32, 0.32, 'hull', bevel=0.05, top_scale=0.94, surface=True)
        tip = pts[2]
        s.box((1.6, 0.12, 0.12), (tip[0] + 0.7, tip[1], 0), 'dark', taper=(0.1, 0.1))
        s.box((0.15, 0.15, 0.15), (tip[0] - 0.2, tip[1], 0.25), 'glow')
        # oxblood leading-edge armour: a band of overlapping scales from root to tip
        a, b = pts[0], pts[2]
        n = 5
        for k in range(n):
            t0, t1 = k / n, (k + 1.15) / n
            x0, y0 = a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0
            x1, y1 = a[0] + (b[0] - a[0]) * min(1, t1), a[1] + (b[1] - a[1]) * min(1, t1)
            w = 0.9 * (1 - 0.6 * t0)
            s.deck_plate([(x0 + 0.2, y0), (x1, y1), (x1 - w * 0.9, y1 - sg * w * 0.6), (x0 - w, y0 - sg * w)], 0.06,
                         'accent', scale=0.94, lift=0.0)
        # trailing-edge heat vanes
        c = pts[-2]
        for k in range(3):
            s.deck_plate([(c[0] + 0.9 - k * 0.0, c[1] - sg * (0.3 + k * 0.8)), (c[0] - 0.6, c[1] - sg * (0.3 + k * 0.8)),
                          (c[0] - 0.6, c[1] - sg * (0.75 + k * 0.8)), (c[0] + 0.9, c[1] - sg * (0.75 + k * 0.8))], 0.05, 'dark')
    # ---- starboard dorsal blade fin (the bridge sits to port)
    s.prism([(-9.0, 2.2), (-15.6, 5.6), (-16.4, 5.0), (-14.6, 1.8)], -1.42, -1.18, 'accent', plane='XZ', bevel=0.04)
    s.box((0.12, 0.12, 0.12), (-15.9, -1.3, 5.45), 'glow')
    # ---- exposed ribs over the flanks
    for x in (6.2, 4.8, 3.4, 2.0, -2.6, -4.0, -5.4, -9.2, -10.6, -12.0):
        s.flank_box(x, 0.9, (0.32, 0.2, 2.0), 1, 'dark')
        s.flank_box(x, -0.95, (0.28, 0.16, 1.2), 1, 'dark')
    # sparse amber slit windows
    s.windows(-14.0, 7.0, 0.05, 0.62, size=(0.34, 0.07), gap_every=4, ymax=3.6)
    s.windows(-12.0, 4.0, -1.0, 0.9, size=(0.3, 0.06), gap_every=3, ymax=3.6)
    # ---- hooded bridge, offset to port
    s.prism([(-9.4, 1.0), (-9.8, 2.4), (-11.8, 2.4), (-12.4, 1.0)], 2.0, 3.3, 'dark', bevel=0.05, top_scale=0.85, surface=True)
    _hooded_bridge(s, -9.0, 1.7, 3.25)
    s.cyl(0.05, 1.8, (-11.6, 1.9, 5.0), 'Z', 'dark', segs=6)
    s.box((0.9, 0.05, 0.05), (-11.9, 1.9, 5.7), 'dark', rot=(0, 0.4, 0))
    # ventral keel blade
    s.prism([(6.0, -1.6), (2.0, -2.6), (-12.0, -2.4), (-14.0, -1.5)], -0.18, 0.18, 'accent', plane='XZ', bevel=0.03)
    # ---- stern engines (hardpoint 4)
    s.prism([(-14.6, 2.6), (-17.0, 3.0), (-17.0, -3.0), (-14.6, -2.6)], -1.3, 0.9, 'dark', bevel=0.06)
    g, ex, ey, ez = s.hardpoint(4, 'engine')
    s.engine_bell((-17.0, 0, 0.0), 1.25, 1.5, g, segs=18, size=5.2, flare=1.35)
    for sg in (1, -1):
        s.engine_bell((-16.8, sg * 2.15, -0.55), 0.68, 1.0, g, segs=12, size=3.0, flare=1.4)
    s.prism([(ex + 1.6, ey + 1.3), (ex - 1.8, ey + 1.6), (ex - 1.8, ey - 1.6), (ex + 1.6, ey - 1.3)], ez - 0.05, ez + 0.35, 'dark', g,
            bevel=0.05, top_scale=0.8)
    for sg in (1, -1):
        s.box((2.2, 0.18, 0.6), (ex - 0.3, ey + sg * 1.1, ez + 0.4), 'accent', group=g, taper=(0.4, 0.5))
    s.box((2.4, 0.1, 0.1), (ex - 0.2, ey, ez + 0.42), 'glow', group=g)
    # ---- hardpoints
    for i, h in enumerate(hp):
        if h['kind'] == 'engine':
            continue
        g, x, y, z = s.hardpoint(i, h['kind'])
        if h['kind'] == 'weapon':
            P.weapon(F, s, g, x, y, z, 1.2 if i < 2 else 1.0, h['weapons'])
        elif h['kind'] == 'shield':
            P.shield(F, s, g, x, y, z, 1.05)
    # spine-top detail: armour scales stepping aft, conduit
    for k, x in enumerate((6.5, 4.8, 3.1, -3.0, -4.6, -9.6, -11.2, -12.8)):
        w = 0.55 if x > 0 else 0.7
        s.deck_plate([(x + 0.5, 0), (x - 0.9, w), (x - 1.1, 0), (x - 0.9, -w)], 0.1, 'accent' if k % 2 else 'dark', scale=0.85)
    s.cyl(0.08, 9.0, (2.0, 1.05, 1.95), 'X', 'dark', segs=6, rot=(0, -0.07, 0))
    return dict(uv_tile=8.0)


BUILDERS = {'frigate': frigate}
