"""Khar Ascendancy hulls. See docs/DESIGN.md, 'Ship design language'.

Predatory and asymmetric: forked mandible prows, faceted diamond-section spines with
exposed ribs, crescent blade wings swept aft (one side always larger), an offset
hooded bridge, clustered flared engines. Dark bronze and rust with oxblood plates."""
import parts as P
from shipkit import diamond_profile

F = 'khar'


def _d(x, hw, top, bot, mid=0.0, ridge=0.35, keel=0.3, shoulder=0.35, y=0.0, z=0.0):
    return (x, diamond_profile(hw, top, bot, mid, ridge, keel, shoulder), y, z)


def _hooded_bridge(s, x, y, z, length=3.2, w=1.0, g='hull', k=1.0):
    """Raked, hooded command head with slit windows, like a raptor's skull (k scales it)."""
    s.loft([
        _d(x + 0.9 * k, 0.12 * k, z + 0.55 * k, z + 0.35 * k, z + 0.45 * k, 0.05 * k, 0.05 * k, y=y),
        _d(x, w * 0.8, z + 1.0 * k, z, z + 0.4 * k, 0.2 * k, 0.2 * k, y=y),
        _d(x - length * 0.6, w, z + 1.15 * k, z - 0.05 * k, z + 0.45 * k, 0.25 * k, 0.25 * k, y=y),
        _d(x - length, w * 0.75, z + 0.9 * k, z + 0.1 * k, z + 0.45 * k, 0.2 * k, 0.2 * k, y=y),
    ], 'hull', g, bevel=0.04 * k, surface=False)
    for sg in (1, -1):
        s.box((0.9 * k, 0.03 * k, 0.07 * k), (x - 0.35 * k, y + sg * w * 0.74, z + 0.62 * k), 'window', group=g, rot=(0, -0.12, sg * 0.35))
    s.box((length * 0.7, 0.12 * k, 0.35 * k), (x - length * 0.55, y, z + 1.25 * k), 'accent', group=g, taper=(0.3, 0.4))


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
    # crimson clan marks: a chevron on each wing (larger on the scythe) and on the port mandible
    s.deck_plate([(-6.2, -5.0), (-7.4, -6.6), (-9.6, -7.4), (-8.2, -5.6)], 0.06, 'team', scale=0.92)
    s.deck_plate([(-9.8, -6.5), (-10.6, -7.6), (-11.8, -8.0), (-11.0, -6.9)], 0.06, 'team', scale=0.92)
    s.deck_plate([(-5.8, 4.2), (-6.8, 5.3), (-8.4, 5.8), (-7.4, 4.6)], 0.06, 'team', scale=0.92)
    s.plate(13.2, 9.6, 0.25, 0.55, 1, 0.05, 'team', mirror=False)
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


def _scales(s, a, b, sg, n, w, thick, mat='accent', taper=0.6, lift=0.0):
    """A band of overlapping armour scales along a blade edge from a to b (sg: +1 port, -1 starboard,
    the scales grow inboard of the edge)."""
    for k in range(n):
        t0, t1 = k / n, min(1.0, (k + 1.15) / n)
        x0, y0 = a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0
        x1, y1 = a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1
        ww = w * (1 - taper * t0)
        s.deck_plate([(x0 + w * 0.2, y0), (x1, y1), (x1 - ww * 0.9, y1 - sg * ww * 0.6), (x0 - ww, y0 - sg * ww)], thick,
                     mat, scale=0.94, lift=lift, bevel=0.0 if thick < 0.05 else None)


def interceptor(s):
    """Razorwing: a beaked dart between two forward-hooking sickle blades, the starboard one longer."""
    s.loft([
        _d(2.05, 0.03, 0.03, -0.03, 0.0, 0.01, 0.01),
        _d(1.4, 0.2, 0.15, -0.12, 0.0, 0.04, 0.04),
        _d(0.3, 0.34, 0.27, -0.2, 0.0, 0.06, 0.06),
        _d(-0.9, 0.38, 0.3, -0.22, 0.0, 0.08, 0.08),
        _d(-1.72, 0.26, 0.2, -0.16, 0.0, 0.05, 0.05),
    ], 'hull', bevel=0.01)
    # hooded cockpit, offset to port, amber slit
    s.loft([_d(1.15, 0.03, 0.2, 0.16, 0.18, 0.01, 0.01, y=0.06), _d(0.6, 0.14, 0.38, 0.17, 0.27, 0.04, 0.04, y=0.07),
            _d(-0.1, 0.16, 0.42, 0.22, 0.3, 0.05, 0.05, y=0.07), _d(-0.55, 0.08, 0.34, 0.26, 0.3, 0.02, 0.02, y=0.06)],
           'dark', bevel=0.008, surface=False)
    s.box((0.4, 0.01, 0.03), (0.45, 0.205, 0.3), 'window', rot=(0, -0.1, 0.25))
    # sickle blades hooking forward
    stbd = [(0.3, -0.28), (-1.3, -0.3), (-1.15, -1.3), (-0.3, -2.35), (1.15, -2.8), (0.45, -2.2), (-0.25, -1.35)]
    port = [(0.3, 0.28), (-1.2, 0.3), (-1.0, 1.1), (-0.4, 1.7), (0.75, 2.0), (0.2, 1.55), (-0.35, 1.0)]
    for pts, sg in ((stbd, -1), (port, 1)):
        s.prism(pts, -0.04, 0.035, 'hull', bevel=0.008, top_scale=0.96, surface=True)
        s.box((0.07, 0.06, 0.05), (pts[4][0] - 0.12, pts[4][1] + sg * 0.03, 0.05), 'glow')
        _scales(s, pts[6], pts[4], -sg * -1, 4, 0.18, 0.025)
    # crimson clan mark on the long blade, iron ribs across both roots
    s.deck_plate([(-0.35, -1.55), (-0.05, -1.85), (-0.55, -2.05), (-0.75, -1.75)], 0.02, 'team', scale=0.9)
    for x in (0.9, 0.45, -0.95, -1.35):
        s.flank_box(x, 0.05, (0.08, 0.05, 0.32), 1, 'dark')
    # dorsal blade fin to starboard
    s.prism([(-0.55, 0.18), (-1.45, 0.72), (-1.72, 0.66), (-1.38, 0.18)], -0.14, -0.105, 'accent', plane='XZ',
            rot=(0.22, 0, 0), pivot=(0, -0.12, 0.18))
    s.engine_bell((-1.72, 0, 0.0), 0.18, 0.24, segs=10, size=1.2, flare=1.4)
    s.cyl(0.08, 0.7, (-1.25, 0.36, -0.06), 'X', 'dark', segs=6)
    s.engine_bell((-1.6, 0.36, -0.06), 0.08, 0.14, segs=8, size=0.55, flare=1.4)
    return dict(uv_tile=3.5)


def bomber(s):
    """Talon: a heavy faceted body whose two mandible pods cradle a glowing plasma charge."""
    s.loft([
        _d(1.35, 0.18, 0.18, -0.14, 0.0, 0.05, 0.05),
        _d(0.9, 0.5, 0.42, -0.36, 0.0, 0.1, 0.1),
        _d(-0.5, 0.7, 0.56, -0.46, 0.0, 0.14, 0.12),
        _d(-1.8, 0.62, 0.46, -0.4, 0.0, 0.12, 0.1),
        _d(-2.32, 0.4, 0.28, -0.25, 0.0, 0.08, 0.07),
    ], 'hull', bevel=0.015)
    # mandible pods, the starboard one longer
    s.loft([_d(-2.0, 0.28, 0.24, -0.28, y=1.0), _d(-0.5, 0.36, 0.3, -0.35, y=1.12), _d(1.0, 0.3, 0.25, -0.3, y=1.1),
            _d(1.85, 0.13, 0.11, -0.13, ridge=0.04, keel=0.04, y=0.85), _d(2.3, 0.03, 0.03, -0.03, ridge=0.01, keel=0.01, y=0.5)],
           'hull')
    s.loft([_d(-2.0, 0.28, 0.24, -0.28, y=-1.0), _d(-0.5, 0.38, 0.32, -0.36, y=-1.14), _d(1.2, 0.32, 0.26, -0.3, y=-1.12),
            _d(2.05, 0.14, 0.12, -0.14, ridge=0.04, keel=0.04, y=-0.85), _d(2.5, 0.03, 0.03, -0.03, ridge=0.01, keel=0.01, y=-0.45)],
           'hull')
    s.sphere(0.22, (1.72, 0, -0.04), 'glow', segs=10, rings=3)
    for sg in (1, -1):
        # iron yoke binding the pod to the body
        s.prism([(0.6, sg * 0.4), (0.2, sg * 1.0), (-1.2, sg * 1.0), (-1.5, sg * 0.4)], -0.16, 0.12, 'dark')
        s.flank_box(0.3, 0.05, (1.2, 0.05, 0.24), sg, 'accent', mirror=False, taper=(0.7, 1.0))
    # short swept blades aft, unequal
    port = [(-0.5, 1.2), (-1.6, 2.6), (-2.3, 2.85), (-1.95, 2.15), (-2.25, 1.2)]
    stbd = [(-0.3, -1.2), (-1.4, -2.9), (-2.4, -3.3), (-1.9, -2.3), (-2.25, -1.2)]
    for pts, sg in ((port, 1), (stbd, -1)):
        s.prism(pts, -0.05, 0.05, 'hull', bevel=0.01, top_scale=0.95, surface=True)
        _scales(s, pts[0], pts[2], sg, 3, 0.22, 0.03)
        s.box((0.07, 0.07, 0.06), (pts[2][0] + 0.1, pts[2][1] - sg * 0.04, 0.06), 'glow')
    s.deck_plate([(-1.55, -2.3), (-1.85, -2.75), (-2.1, -2.7), (-1.9, -2.3)], 0.025, 'team', scale=0.9)
    # hooded cockpit offset to port, ribs, crimson marks
    s.loft([_d(0.95, 0.04, 0.45, 0.38, 0.42, 0.01, 0.01, y=0.15), _d(0.45, 0.2, 0.68, 0.42, 0.55, 0.05, 0.05, y=0.17),
            _d(-0.3, 0.24, 0.72, 0.5, 0.6, 0.06, 0.06, y=0.17), _d(-0.8, 0.12, 0.62, 0.52, 0.57, 0.03, 0.03, y=0.15)],
           'dark', bevel=0.008, surface=False)
    s.box((0.42, 0.01, 0.035), (0.3, 0.38, 0.6), 'window', rot=(0, -0.08, 0.2))
    for x in (0.2, -0.45, -1.1, -1.75):
        s.flank_box(x, 0.1, (0.12, 0.06, 0.6), 1, 'dark')
    s.plate(-0.9, -1.7, -0.15, 0.05, -1, 0.015, 'team', mirror=False)
    s.prism([(-0.9, 0.5), (-1.9, 1.05), (-2.15, 1.0), (-1.75, 0.45)], -0.27, -0.22, 'accent', plane='XZ',
            rot=(0.2, 0, 0), pivot=(0, -0.25, 0.45))
    s.engine_bell((-2.3, 0, 0.0), 0.26, 0.3, segs=10, size=1.4, flare=1.4)
    for y in (1.0, -1.0):
        s.engine_bell((-2.0, y, -0.02), 0.16, 0.2, segs=8, size=0.75, flare=1.4)
    return dict(uv_tile=3.5)


def corvette(s):
    """Viper: a long needle spine with a short forked beak, one big starboard scythe and a
    small port blade."""
    s.loft([
        _d(6.7, 0.25, 0.2, -0.2, 0.0, 0.05, 0.05),
        _d(5.0, 0.9, 0.7, -0.6, 0.0, 0.3, 0.12),
        _d(1.5, 1.35, 1.05, -0.9, 0.0, 0.55, 0.18),
        _d(-3.5, 1.5, 1.15, -1.0, 0.0, 0.55, 0.2),
        _d(-7.0, 1.15, 0.85, -0.75, 0.0, 0.3, 0.14),
        _d(-7.7, 0.75, 0.55, -0.5, 0.0, 0.12, 0.1),
    ], 'hull', bevel=0.03, panel=(0.04, 0.02))
    # forked beak
    s.loft([_d(3.0, 0.5, 0.4, -0.45, y=1.0), _d(5.5, 0.55, 0.42, -0.45, y=1.2),
            _d(7.3, 0.3, 0.22, -0.25, ridge=0.06, keel=0.06, y=0.95), _d(8.3, 0.04, 0.04, -0.04, ridge=0.01, keel=0.01, y=0.4)],
           'hull', bevel=0.02, mirror=True)
    s.box((0.06, 0.62, 0.36), (6.62, 0, 0.0), 'glow')
    s.flank_box(5.6, 0.05, (1.8, 0.06, 0.45), 1, 'accent', taper=(0.8, 1.0), out=0.01)
    # laser shoulders at the forward mounts
    s.prism([(5.2, 0.9), (4.6, 2.6), (3.3, 2.5), (2.5, 0.9)], -0.3, 0.55, 'hull', bevel=0.03, mirror=True, surface=True, top_scale=0.86)
    s.prism([(4.6, 2.55), (5.6, 2.95), (3.9, 2.6)], -0.1, 0.18, 'accent', mirror=True)
    s.box((0.07, 0.07, 0.06), (5.45, 2.9, 0.2), 'glow', mirror=True)
    for mt in s.spec['mounts']:
        fx, lat = mt['mount']
        z = s.deck(fx, -lat)
        P.turret(F, s, 'hull', fx, -lat, z, 0.55 if mt['kind'] == 'laser' else 0.5, 'laser' if mt['kind'] == 'laser' else 'flak')
    # unequal blades
    stbd = [(0.0, -1.3), (-3.0, -3.8), (-7.6, -6.0), (-5.6, -3.3), (-7.0, -1.3)]
    port = [(-1.0, 1.3), (-3.6, 2.9), (-6.6, 3.8), (-5.4, 2.4), (-6.6, 1.3)]
    for pts, sg in ((stbd, -1), (port, 1)):
        s.prism(pts, -0.14, 0.14, 'hull', bevel=0.02, top_scale=0.94, surface=True)
        _scales(s, pts[0], pts[2], sg, 4, 0.5, 0.04)
        s.box((0.6, 0.06, 0.06), (pts[2][0] + 0.3, pts[2][1], 0), 'dark', taper=(0.1, 0.1))
        s.box((0.08, 0.08, 0.08), (pts[2][0] - 0.1, pts[2][1], 0.12), 'glow')
    s.deck_plate([(-3.4, -2.9), (-4.0, -3.6), (-5.2, -4.1), (-4.6, -3.3)], 0.03, 'team', scale=0.9, bevel=0.0)
    # hooded bridge to port, dorsal blade to starboard
    s.prism([(-2.9, 0.15), (-3.1, 0.9), (-4.7, 0.9), (-5.0, 0.15)], 0.9, 1.45, 'dark', bevel=0.02, top_scale=0.85, surface=True)
    _hooded_bridge(s, -2.8, 0.55, 1.42, length=1.9, w=0.45, k=0.45)
    s.prism([(-3.8, 0.95), (-6.6, 2.5), (-7.1, 2.35), (-6.3, 0.9)], -0.62, -0.52, 'accent', plane='XZ', bevel=0.015)
    s.box((0.06, 0.06, 0.06), (-6.85, -0.57, 2.4), 'glow')
    # ribs, slit windows, keel
    for x in (3.6, 2.8, 2.0, -0.6, -1.4, -2.2, -5.2, -6.0):
        s.flank_box(x, 0.35, (0.16, 0.1, 0.8), 1, 'dark')
    s.windows(-6.5, 4.5, -0.2, 0.42, size=(0.16, 0.04), gap_every=4, ymax=1.6)
    s.prism([(3.0, -0.7), (1.0, -1.25), (-5.5, -1.15), (-6.6, -0.6)], -0.07, 0.07, 'accent', plane='XZ')
    s.cyl(0.04, 5.0, (0.5, 0.45, 1.13), 'X', 'dark', segs=5)
    # clustered engines
    s.prism([(-6.6, 1.1), (-7.7, 1.25), (-7.7, -1.25), (-6.6, -1.1)], -0.6, 0.45, 'dark', bevel=0.02)
    s.engine_bell((-7.7, 0, -0.05), 0.55, 0.65, segs=12, size=3.4, flare=1.4)
    for sg in (1, -1):
        s.engine_bell((-7.55, sg * 0.98, -0.35), 0.3, 0.4, segs=8, size=1.9, flare=1.4)
    s.engine_bell((-7.4, -0.65, 0.55), 0.2, 0.3, segs=8, size=1.2, flare=1.4)
    for sg in (1, -1):
        s.box((1.2, 0.08, 0.3), (-7.0, sg * 0.6, 0.6), 'accent', taper=(0.4, 0.5))
    return dict(uv_tile=5.0)


def cruiser(s):
    """Dread: a broad faceted spine between long forked mandibles, battery shoulders, a maw-like
    launch slot, a port-offset hooded bridge, a starboard blade fin and unequal crescent wings."""
    hp = s.spec['hardpoints']
    s.loft([
        _d(31.8, 1.4, 1.0, -1.0, 0.0, 0.3, 0.3),
        _d(27.0, 3.4, 2.6, -2.5, 0.0, 1.2, 0.6),
        _d(18.0, 5.2, 3.6, -3.4, 0.0, 2.2, 0.8),
        _d(6.0, 6.4, 4.4, -3.8, 0.0, 3.2, 1.0),
        _d(-6.0, 7.0, 4.8, -4.0, 0.0, 3.4, 1.0),
        _d(-18.0, 6.8, 4.6, -3.9, 0.0, 3.3, 1.0),
        _d(-28.0, 6.0, 4.0, -3.4, 0.0, 2.6, 0.8),
        _d(-34.4, 4.4, 2.6, -2.2, 0.0, 1.4, 0.5),
    ], 'hull', bevel=0.1, panel=(0.13, 0.06))
    # forked mandibles hooking inward past the spine tip
    s.loft([
        _d(10.0, 2.6, 2.0, -2.2, y=4.8), _d(18.0, 3.0, 2.2, -2.3, y=6.6), _d(25.0, 2.3, 1.8, -1.8, y=6.6),
        _d(31.0, 1.3, 1.1, -1.1, ridge=0.3, keel=0.3, y=5.3), _d(35.4, 0.15, 0.2, -0.2, ridge=0.04, keel=0.04, y=3.0),
    ], 'hull', bevel=0.08, mirror=True, panel=(0.1, 0.05))
    for k, (x0, x1) in enumerate(((31.0, 25.0), (25.6, 19.4), (20.0, 13.8))):
        s.flank_box((x0 + x1) / 2, 0.3, (x0 - x1, 0.2, 2.0 - k * 0.1), 1, 'accent', taper=(0.85, 1.0), out=0.04)
    s.box((0.2, 2.2, 1.6), (31.6, 0, 0.0), 'glow')
    for z in (0.9, -0.9):
        for yy in (0.8, -0.8):
            s.box((1.8, 0.32, 0.32), (32.4, yy, z * 0.9), 'dark', taper=(0.2, 0.2))
    s.plate(28.0, 20.0, 0.3, 0.9, 1, 0.1, 'team', mirror=False)
    # ---- battery shoulders (hardpoints 0/1)
    for i in (0, 1):
        fx, lat = hp[i]['offset']
        sg = 1 if -lat > 0 else -1
        s.prism([(fx + 5.5, sg * 6.0), (fx + 3.2, sg * 12.2), (fx - 3.2, sg * 11.8), (fx - 6.8, sg * 6.0)], -1.2, 1.9, 'hull',
                bevel=0.1, surface=True, top_scale=0.86)
        s.prism([(fx + 3.2, sg * 12.0), (fx + 7.2, sg * 13.6), (fx - 0.8, sg * 12.5)], -0.3, 0.6, 'accent', bevel=0.06)
        s.box((0.3, 0.3, 0.2), (fx + 6.6, sg * 13.4, 0.65), 'glow')
        for k in range(3):
            s.flank_box(fx + 2.2 - k * 2.2, 0.4, (0.5, 0.3, 2.4), sg, 'dark', mirror=False)
    # ---- crescent wings, the starboard scythe much longer
    port = [(-2.0, 6.5), (-14.0, 12.5), (-27.0, 15.0), (-23.5, 11.5), (-26.5, 9.5), (-29.0, 6.5)]
    stbd = [(0.0, -6.5), (-16.0, -17.0), (-34.0, -22.5), (-26.0, -13.0), (-30.5, -6.5)]
    for pts, sg in ((port, 1), (stbd, -1)):
        s.prism(pts, -0.7, 0.7, 'hull', bevel=0.1, top_scale=0.94, surface=True)
        tip = pts[2]
        s.box((3.2, 0.25, 0.25), (tip[0] + 1.4, tip[1], 0), 'dark', taper=(0.1, 0.1))
        s.box((0.3, 0.3, 0.3), (tip[0] - 0.4, tip[1], 0.55), 'glow')
        _scales(s, pts[0], pts[2], sg, 6, 1.8, 0.12)
        c = pts[-2]
        for k in range(4):
            s.deck_plate([(c[0] + 1.8, c[1] - sg * (0.6 + k * 1.5)), (c[0] - 1.2, c[1] - sg * (0.6 + k * 1.5)),
                          (c[0] - 1.2, c[1] - sg * (1.4 + k * 1.5)), (c[0] + 1.8, c[1] - sg * (1.4 + k * 1.5))], 0.1, 'dark')
    s.deck_plate([(-12.0, -10.6), (-14.6, -13.6), (-19.4, -15.2), (-16.6, -11.6)], 0.12, 'team', scale=0.92)
    s.deck_plate([(-20.0, -14.2), (-21.6, -16.4), (-24.0, -17.2), (-22.4, -14.8)], 0.12, 'team', scale=0.92)
    s.deck_plate([(-11.6, 9.0), (-13.6, 11.0), (-16.8, 12.0), (-14.8, 9.6)], 0.12, 'team', scale=0.92)
    # ---- exposed ribs and slit windows
    for x in (22.0, 19.0, 16.0, 7.0, 4.0, 1.0, -2.0, -8.0, -11.0, -14.0, -23.0, -26.0, -29.0):
        s.flank_box(x, 1.8, (0.6, 0.4, 3.6), 1, 'dark')
        s.flank_box(x, -1.9, (0.5, 0.3, 2.2), 1, 'dark')
    s.windows(-30.0, 24.0, 0.2, 1.2, size=(0.7, 0.14), gap_every=4, ymax=7.4)
    s.windows(-26.0, 18.0, -2.0, 1.8, size=(0.6, 0.12), gap_every=3, ymax=7.4)
    s.windows(-28.0, 20.0, 2.6, 1.5, size=(0.6, 0.12), gap_every=5, ymax=7.4)
    # ---- hooded bridge to port, blade fin to starboard
    s.prism([(-22.4, 1.6), (-23.0, 5.2), (-27.6, 5.2), (-28.8, 1.6)], 4.4, 6.8, 'dark', bevel=0.1, top_scale=0.85, surface=True)
    _hooded_bridge(s, -21.8, 3.4, 6.75, length=6.4, w=2.0, k=2.0)
    s.cyl(0.12, 3.8, (-26.8, 3.8, 10.6), 'Z', 'dark', segs=6)
    s.box((2.0, 0.1, 0.1), (-27.4, 3.8, 12.1), 'dark', rot=(0, 0.4, 0))
    s.sphere(0.12, (-26.8, 3.8, 12.6), 'glow', segs=6, rings=2)
    s.prism([(-17.0, 4.6), (-31.0, 11.8), (-32.8, 10.8), (-29.6, 4.0)], -3.3, -2.8, 'accent', plane='XZ', bevel=0.08)
    s.box((0.25, 0.25, 0.25), (-32.0, -3.05, 11.2), 'glow')
    s.prism([(14.0, -3.4), (6.0, -5.4), (-24.0, -5.0), (-28.0, -3.2)], -0.4, 0.4, 'accent', plane='XZ', bevel=0.06)
    # ---- stern and engines (hardpoint 6)
    s.prism([(-30.0, 5.2), (-35.0, 6.0), (-35.0, -6.0), (-30.0, -5.2)], -2.6, 1.9, 'dark', bevel=0.12)
    g, ex, ey, ez = s.hardpoint(6, 'engine')
    s.engine_bell((-35.0, 0, -0.1), 2.5, 3.0, g, segs=24, size=10.0, flare=1.35)
    for sg in (1, -1):
        s.engine_bell((-34.6, sg * 4.3, -1.1), 1.35, 2.0, g, segs=16, size=6.0, flare=1.4)
        s.engine_bell((-34.4, sg * 2.6, 1.75), 0.85, 1.4, g, segs=12, size=3.6, flare=1.4)
    s.prism([(ex + 3.2, ey + 2.8), (ex - 3.0, ey + 3.4), (ex - 3.0, ey - 3.4), (ex + 3.2, ey - 2.8)], ez - 0.1, ez + 0.7, 'dark', g,
            bevel=0.08, top_scale=0.8)
    for sg in (1, -1):
        s.box((4.4, 0.35, 1.2), (ex - 0.6, ey + sg * 2.3, ez + 0.8), 'accent', group=g, taper=(0.4, 0.5))
    s.box((4.6, 0.2, 0.2), (ex - 0.4, ey, ez + 0.85), 'glow', group=g)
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
            P.hangar(F, s, g, x, y, z, 1.4, length=10.0, width=5.2)
    # ---- spine scales and conduits
    for k, x in enumerate((24.0, 21.0, 17.5, 14.5, -5.0, -8.0, -15.5, -24.5, -27.5)):
        w = 1.1 if x > 10 else 1.5
        s.deck_plate([(x + 1.0, 0), (x - 1.8, w), (x - 2.2, 0), (x - 1.8, -w)], 0.2, 'accent' if k % 2 else 'dark', scale=0.85)
    s.cyl(0.18, 26.0, (8.0, 2.9, 4.62), 'X', 'dark', segs=6)
    s.cyl(0.14, 18.0, (-16.0, -3.1, 4.75), 'X', 'dark', segs=6)
    return dict(uv_tile=14.0)


def battleship(s):
    """Leviathan: a vast faceted spine between hooked mandibles that carry the forward batteries,
    a lance cannon thrust through the maw, shoulder batteries, wing-root flak, a hooded bridge on
    a tall port tower, a starboard blade fin, a huge starboard scythe and two engine clusters."""
    hp = s.spec['hardpoints']
    s.loft([
        _d(44.0, 2.6, 2.0, -2.0, 0.0, 0.6, 0.5),
        _d(38.0, 6.0, 4.4, -4.2, 0.0, 2.4, 1.0),
        _d(24.0, 9.0, 6.0, -5.6, 0.0, 4.0, 1.4),
        _d(6.0, 11.5, 7.2, -6.6, 0.0, 5.2, 1.6),
        _d(-12.0, 12.5, 7.6, -7.0, 0.0, 5.6, 1.6),
        _d(-30.0, 12.0, 7.2, -6.6, 0.0, 5.2, 1.5),
        _d(-44.0, 10.0, 6.0, -5.6, 0.0, 4.2, 1.2),
        _d(-52.5, 7.4, 4.2, -3.8, 0.0, 2.6, 0.8),
        _d(-54.5, 5.6, 3.0, -2.8, 0.0, 1.6, 0.6),
    ], 'hull', bevel=0.14, panel=(0.2, 0.09))
    # hooked mandibles; the forward batteries ride on them
    s.loft([
        _d(18.0, 4.0, 3.0, -3.2, ridge=1.6, y=8.5), _d(30.0, 4.6, 3.4, -3.4, ridge=2.4, y=11.8), _d(42.0, 3.4, 2.6, -2.6, ridge=1.2, y=11.2),
        _d(51.0, 1.8, 1.5, -1.5, ridge=0.4, keel=0.4, y=8.4), _d(57.5, 0.2, 0.3, -0.3, ridge=0.05, keel=0.05, y=4.2),
    ], 'hull', bevel=0.12, mirror=True, panel=(0.16, 0.07))
    for k, (x0, x1) in enumerate(((52.0, 45.0), (46.0, 38.0), (39.0, 30.0), (31.0, 22.0))):
        s.flank_box((x0 + x1) / 2, 0.4, (x0 - x1, 0.3, 3.4 - k * 0.15), 1, 'accent', taper=(0.85, 1.0), out=0.05, mirror=True)
    s.box((0.3, 3.6, 2.6), (44.0, 0, 0.0), 'glow')
    for z in (1.4, -1.4):
        for yy in (1.6, -1.6, 0.0):
            s.box((2.6, 0.5, 0.5), (45.4, yy, z), 'dark', taper=(0.2, 0.2))
    s.plate(42.0, 30.0, 0.4, 1.4, 1, 0.14, 'team', mirror=False)
    # ---- shoulder batteries (hardpoints 2/3) and wing-root pods (5/6)
    for i in (2, 3):
        fx, lat = hp[i]['offset']
        sg = 1 if -lat > 0 else -1
        s.prism([(fx + 8.0, sg * 10.5), (fx + 4.5, sg * 19.6), (fx - 4.6, sg * 19.0), (fx - 10.0, sg * 10.5)], -2.0, 3.2, 'hull',
                bevel=0.14, surface=True, top_scale=0.86)
        s.prism([(fx + 4.5, sg * 19.3), (fx + 10.0, sg * 21.6), (fx - 1.0, sg * 19.9)], -0.4, 0.9, 'accent', bevel=0.08)
        s.box((0.4, 0.4, 0.3), (fx + 9.2, sg * 21.3, 0.95), 'glow')
        for k in range(3):
            s.flank_box(fx + 3.0 - k * 3.0, 0.6, (0.7, 0.4, 3.6), sg, 'dark', mirror=False)
    for i in (5, 6):
        fx, lat = hp[i]['offset']
        sg = 1 if -lat > 0 else -1
        s.prism([(fx + 5.0, sg * 10.8), (fx + 2.6, sg * 17.0), (fx - 3.4, sg * 16.6), (fx - 6.0, sg * 10.8)], -1.4, 2.4, 'hull',
                bevel=0.12, surface=True, top_scale=0.84)
    # ---- crescent wings: a short notched port blade and a vast starboard scythe
    port = [(-6.0, 11.0), (-24.0, 22.0), (-44.0, 30.0), (-38.0, 22.0), (-44.0, 18.0), (-48.0, 11.0)]
    stbd = [(-4.0, -11.0), (-26.0, -28.0), (-54.0, -42.0), (-42.0, -24.0), (-49.0, -11.0)]
    for pts, sg in ((port, 1), (stbd, -1)):
        s.prism(pts, -1.0, 1.0, 'hull', bevel=0.14, top_scale=0.95, surface=True)
        tip = pts[2]
        s.box((4.6, 0.4, 0.4), (tip[0] + 2.0, tip[1], 0), 'dark', taper=(0.1, 0.1))
        s.box((0.45, 0.45, 0.45), (tip[0] - 0.6, tip[1], 0.8), 'glow')
        _scales(s, pts[0], pts[2], sg, 7, 2.8, 0.18)
        c = pts[-2]
        for k in range(5):
            s.deck_plate([(c[0] + 2.6, c[1] - sg * (0.8 + k * 2.0)), (c[0] - 1.8, c[1] - sg * (0.8 + k * 2.0)),
                          (c[0] - 1.8, c[1] - sg * (1.9 + k * 2.0)), (c[0] + 2.6, c[1] - sg * (1.9 + k * 2.0))], 0.14, 'dark')
    s.deck_plate([(-16.0, -17.0), (-20.0, -21.6), (-28.0, -24.4), (-23.4, -18.4)], 0.18, 'team', scale=0.92)
    s.deck_plate([(-30.0, -24.0), (-32.6, -27.6), (-37.0, -29.6), (-34.4, -25.4)], 0.18, 'team', scale=0.92)
    s.deck_plate([(-18.0, 13.4), (-21.0, 16.6), (-26.0, 18.2), (-23.0, 14.6)], 0.18, 'team', scale=0.92)
    # ---- ribs and slit windows
    for x in (34.0, 30.0, 26.0, 12.0, 8.0, -6.0, -10.0, -14.0, -18.0, -36.0, -40.0, -44.0, -48.0):
        s.flank_box(x, 2.6, (0.9, 0.6, 5.0), 1, 'dark')
        s.flank_box(x, -3.0, (0.8, 0.5, 3.0), 1, 'dark')
    s.windows(-50.0, 38.0, 0.3, 1.6, size=(1.0, 0.2), gap_every=4, ymax=13.0)
    s.windows(-46.0, 30.0, -3.2, 2.4, size=(0.9, 0.18), gap_every=3, ymax=13.0)
    s.windows(-48.0, 34.0, 4.0, 2.0, size=(0.9, 0.18), gap_every=5, ymax=13.0)
    # ---- tall port tower with a hooded bridge; starboard blade fin
    s.prism([(-34.0, 2.0), (-35.0, 10.0), (-44.0, 10.0), (-46.0, 2.0)], 6.8, 12.4, 'dark', bevel=0.14, top_scale=0.82, surface=True)
    s.prism([(-35.6, 3.8), (-36.4, 8.6), (-43.0, 8.6), (-44.4, 3.8)], 12.3, 14.6, 'hull', bevel=0.12, top_scale=0.86, surface=True)
    _hooded_bridge(s, -33.6, 6.2, 14.55, length=9.6, w=3.0, k=3.0)
    for x in (-36.0, -38.5, -41.0, -43.5):
        s.flank_box(x, 10.0, (0.5, 0.3, 3.4), 1, 'accent', mirror=False)
    s.cyl(0.18, 6.0, (-41.6, 6.8, 22.0), 'Z', 'dark', segs=6)
    s.box((3.4, 0.16, 0.16), (-42.6, 6.8, 24.2), 'dark', rot=(0, 0.4, 0))
    s.sphere(0.2, (-41.6, 6.8, 25.1), 'glow', segs=6, rings=2)
    s.prism([(-26.0, 7.0), (-48.0, 21.0), (-51.0, 19.6), (-46.0, 6.4)], -6.3, -5.5, 'accent', plane='XZ', bevel=0.1)
    s.box((0.4, 0.4, 0.4), (-49.6, -5.9, 20.4), 'glow')
    s.prism([(24.0, -5.4), (12.0, -8.6), (-34.0, -8.0), (-42.0, -5.0)], -0.6, 0.6, 'accent', plane='XZ', bevel=0.08)
    # ---- stern block and the two engine clusters (hardpoints 9/10)
    s.prism([(-48.0, 6.4), (-55.0, 7.2), (-55.0, -7.2), (-48.0, -6.4)], -3.6, 3.0, 'dark', bevel=0.14)
    s.engine_bell((-55.0, 0, -0.2), 1.6, 1.8, segs=14, size=5.5, flare=1.4)
    for i in (9, 10):
        g, ex, ey, ez = s.hardpoint(i, 'engine')
        sg = 1 if ey > 0 else -1
        s.prism([(-44.0, ey - sg * 3.0), (-46.0, ey + sg * 4.6), (-55.6, ey + sg * 4.4), (-55.6, ey - sg * 3.4)], -4.2, 3.4, 'dark',
                g, bevel=0.14, top_scale=0.86)
        s.engine_bell((-55.6, ey, -0.6), 2.6, 3.0, g, segs=20, size=10.5, flare=1.35)
        s.engine_bell((-55.2, ey + sg * 2.6, -3.0), 1.2, 1.8, g, segs=12, size=5.0, flare=1.4)
        s.engine_bell((-55.2, ey - sg * 1.4, 2.4), 1.0, 1.6, g, segs=12, size=4.2, flare=1.4)
        if sg > 0:
            s.engine_bell((-55.0, ey + sg * 3.4, 1.8), 0.7, 1.2, g, segs=10, size=3.0, flare=1.4)
        for k in range(3):
            s.box((6.0, 0.5, 1.8), (-49.0, ey + sg * (k - 1) * 1.8, 3.9), 'accent', group=g, taper=(0.4, 0.5))
        s.box((7.0, 0.3, 0.3), (-49.5, ey + sg * 4.4, 0.6), 'glow', group=g)
    # ---- hardpoints
    for i, h in enumerate(hp):
        if h['kind'] == 'engine':
            continue
        g, x, y, z = s.hardpoint(i, h['kind'])
        if h['kind'] == 'weapon':
            if P.weapon_style(h['weapons']) == 'ion':
                P.spinal(F, s, g, x, y, z, 3.0)
            else:
                P.weapon(F, s, g, x, y, z, 2.9 if i < 4 else 2.3, h['weapons'])
        elif h['kind'] == 'shield':
            P.shield(F, s, g, x, y, z, 2.8)
        elif h['kind'] == 'hangar':
            P.hangar(F, s, g, x, y, z, 2.0, length=15.0, width=7.5)
    # ---- spine scales and conduits
    for k, x in enumerate((34.0, 29.5, 25.0, 3.0, -1.5, -6.0, -10.5, -17.0, -21.5)):
        w = 1.8 if x > 20 else 2.4
        s.deck_plate([(x + 1.6, 0), (x - 2.8, w), (x - 3.4, 0), (x - 2.8, -w)], 0.3, 'accent' if k % 2 else 'dark', scale=0.85)
    s.cyl(0.26, 40.0, (4.0, 4.4, 7.4), 'X', 'dark', segs=6)
    s.cyl(0.2, 30.0, (-26.0, -4.6, 7.4), 'X', 'dark', segs=6)
    return dict(uv_tile=18.0)


def station(s):
    """Spire: a hexagonal spire crowned by the caged shield core, four scythe arms swept like a
    pinwheel to the batteries and four hooked pod arms carrying flak and launch maws."""
    import math
    hp = s.spec['hardpoints']
    # ---- spire: hex section, flaring to a crown, long ventral stinger
    s.lathe([(0.0, -42.0), (1.6, -38.0), (4.0, -30.0), (8.0, -20.0), (12.0, -11.0), (15.0, -4.0), (16.0, 1.0), (13.0, 5.0),
             (9.0, 8.0), (0.0, 8.0)], (0, 0, 0), 'Z', 'hull', segs=6, bevel=0.14, surface=True)
    s.lathe([(16.3, -2.0), (16.8, -1.2), (16.8, 0.6), (16.3, 1.4)], (0, 0, 0), 'Z', 'accent', segs=6, cap_start=False, cap_end=False)
    s.lathe([(12.4, -9.0), (13.1, -8.0), (10.6, -14.0), (9.9, -14.6)], (0, 0, 0), 'Z', 'dark', segs=6, cap_start=False, cap_end=False)
    s.sphere(0.9, (0, 0, -42.4), 'glow', segs=6, rings=2)
    s.ring_windows(30.0, -1.0, 24, size=(1.6, 0.26))
    s.ring_windows(30.0, -6.0, 18, size=(1.4, 0.24))
    s.ring_windows(30.0, -16.0, 12, size=(1.2, 0.22))
    # hooked ribs climbing the spire
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6
        m = s.mark()
        s.prism([(9.0, -22.0), (15.6, -6.0), (17.4, 2.0), (16.0, 4.0), (14.4, -4.0), (7.8, -20.0)], -0.7, 0.7, 'dark', plane='XZ',
                bevel=0.08)
        s.spin('hull', m, a)
    # ---- four scythe arms to the batteries (pinwheel), four pod arms on the diagonals
    for i, h in enumerate(hp):
        if h['kind'] == 'shield':
            continue
        fx, lat = h['offset']
        bx, by = fx, -lat
        a = math.atan2(by, bx)
        R = math.hypot(bx, by)
        m = s.mark()
        if R > 43.5:
            # scythe blade, curving toward +a (pinwheel)
            s.prism([(10.0, 5.0), (28.0, 8.6), (44.0, 7.6), (57.0, 11.5), (55.0, 4.0), (49.0, -3.6), (34.0, -6.4), (12.0, -5.0)],
                    -2.2, 2.6, 'hull', bevel=0.14, top_scale=0.94, surface=True)
            s.prism([(R - 5.5, -5.0), (R + 4.0, -4.6), (R + 6.0, 0.0), (R + 4.0, 5.0), (R - 5.5, 5.4), (R - 7.5, 0.0)],
                    2.4, 3.6, 'dark', bevel=0.1, top_scale=0.86, surface=True)
            for j in range(5):
                t = j / 5
                s.prism([(14.0 + t * 28, 4.8 + t * 3.6), (19.0 + t * 28, 6.0 + t * 3.0), (16.0 + t * 28, 1.4 + t * 2.6)], 2.4, 3.0,
                        'accent', bevel=0.05)
            s.box((4.0, 0.5, 0.5), (58.0, 11.5, 0.2), 'dark', taper=(0.1, 0.1))
            s.box((0.6, 0.6, 0.6), (56.6, 11.0, 2.4), 'glow')
            s.prism([(24.0, -6.0), (30.0, -6.2), (28.0, -4.0)], 2.5, 2.8, 'team')
            for x in (16.0, 22.0, 28.0, 34.0):
                s.box((0.8, 14.0, 5.4), (x, 1.2, 0.2), 'dark', bevel=0.08)
        else:
            # hooked pod arm with a hex platform at its end
            s.prism([(12.0, 2.6), (34.0, 3.6), (38.0, 2.4), (38.0, -2.4), (34.0, -3.6), (12.0, -2.6)], -1.6, 1.8, 'hull', bevel=0.1,
                    top_scale=0.9)
            s.cyl(7.0, 3.4, (R, 0, 0.6), 'Z', 'hull', segs=6, r2=6.0, bevel=0.12, surface=True)
            s.cyl(7.3, 0.6, (R, 0, -0.6), 'Z', 'accent', segs=6)
            s.prism([(R + 5.0, 3.0), (R + 11.0, 6.2), (R + 6.0, 1.0)], -0.6, 0.6, 'accent', bevel=0.06)
            s.box((0.5, 0.5, 0.5), (R + 10.6, 6.0, 0.8), 'glow')
            s.cyl(2.4, 3.0, (R, 0, -2.8), 'Z', 'dark', segs=6, r2=0.8)
        s.spin('hull', m, a)
        g, x, y, z = s.hardpoint(i, h['kind'])
        gm = s.mark(g)
        if h['kind'] == 'weapon':
            st = P.weapon_style(h['weapons'])
            P.turret(F, s, g, R, 0, z, 3.1 if st == 'heavy' else 2.6, st, barrels=len(h['weapons']) if st == 'laser' else None)
        elif h['kind'] == 'hangar':
            P.hangar(F, s, g, R, 0, z, 1.8, length=8.0, width=6.0)
        s.spin(g, gm, a)
    # slit windows on the arms' flanks (radial rays from far out)
    s.ring_windows(80.0, 0.0, 72, size=(1.2, 0.22), a0=0.02)
    # ---- the caged core on the crown
    g, x, y, z = s.hardpoint(6, 'shield')
    P.shield(F, s, g, x, y, z, 4.4)
    return dict(uv_tile=18.0)


BUILDERS = {'interceptor': interceptor, 'bomber': bomber, 'corvette': corvette, 'frigate': frigate, 'cruiser': cruiser,
            'battleship': battleship, 'station': station}
