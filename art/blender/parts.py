"""Hardpoint visuals shared by all hulls of a faction: turrets, launchers, shield
emitters, hangar bays. Every function builds around a pivot (x, y, z) on the deck,
into the given group, at scale r (about 1 for a frigate battery)."""
import math

from shipkit import ring_profile, diamond_profile


def weapon_style(weapons):
    w = set(weapons)
    if 'missile' in w or 'torpedo' in w:
        return 'missile'
    if 'ion' in w:
        return 'ion'
    if 'heavyLaser' in w:
        return 'heavy'
    if 'flak' in w and 'laser' not in w:
        return 'flak'
    if 'flak' in w:
        return 'mixed'
    return 'laser'


# ------------------------------------------------------------------ Covenant

def cov_turret(s, g, x, y, z, r, style='laser', barrels=None):
    """Armoured naval turret: round barbette, faceted gunhouse, barrels with muzzle sleeves."""
    heavy = style in ('heavy', 'ion')
    small = r < 0.8  # escort-sized mount: fewer segments, no bevels
    sb, sr, bv = (12, 6, 0.0) if small else (20, 10, 1.0)
    if barrels is None:
        barrels = {'laser': 2, 'heavy': 2, 'flak': 4, 'mixed': 3, 'ion': 1}[style]
    s.cyl(r * 1.05, r * 0.32, (x, y, z + r * 0.12), 'Z', 'dark', g, segs=sb, r2=r * 0.95, bevel=r * 0.03 * bv)
    s.cyl(r * 1.12, r * 0.08, (x, y, z + r * 0.02), 'Z', 'accent', g, segs=sb)
    # gunhouse: sloped front, flat roof, chamfered sides
    hw = r * 0.82
    h0, h1 = z + r * 0.26, z + r * (0.78 if not heavy else 0.85)
    prof_back = ring_profile(hw, h1, h0, ch_top=r * 0.18, ch_bot=r * 0.04)
    prof_front = ring_profile(hw * 0.86, h0 + (h1 - h0) * 0.62, h0, ch_top=r * 0.1, ch_bot=r * 0.04)
    s.loft([(x - r * 0.95, prof_back, y), (x + r * 0.45, prof_back, y), (x + r * 0.95, prof_front, y)], 'hull', g,
           bevel=r * 0.035 * bv, surface=False)
    # roof details: rangefinder + hatch
    s.box((r * 0.5, r * 0.36, r * 0.12), (x - r * 0.45, y, h1 + r * 0.05), 'accent', group=g, bevel=r * 0.02)
    s.cyl(r * 0.09, r * 1.3, (x - r * 0.55, y, h1 + r * 0.06), 'Y', 'dark', g, segs=8)
    s.box((r * 0.1, r * 0.34, r * 0.08), (x - r * 0.98, y, h0 + r * 0.25), 'team', group=g)
    # barrels
    L = r * (2.6 if heavy else (1.15 if style == 'flak' else 1.7))
    br = r * (0.11 if heavy else (0.07 if style == 'flak' else 0.085))
    bz = h0 + (h1 - h0) * (0.42 if style != 'flak' else 0.5)
    spread = r * (0.34 if barrels == 2 else 0.22)
    for i in range(barrels):
        if style == 'flak':
            by = y + ((i % 2) - 0.5) * spread * 1.6
            zz = bz + (i // 2 - 0.5) * r * 0.2
        else:
            by = y + (i - (barrels - 1) / 2) * spread
            zz = bz
        x0 = x + r * 0.8
        s.cyl(br, L, (x0 + L / 2, by, zz), 'X', 'dark', g, segs=sr)
        if not small:
            s.cyl(br * 1.8, r * 0.35, (x0 + r * 0.17, by, zz), 'X', 'dark', g, segs=sr)
            s.cyl(br * 1.45, L * 0.16, (x0 + L * 0.92, by, zz), 'X', 'dark', g, segs=sr)
        if style == 'ion':
            for k in range(3):
                s.cyl(br * 2.1, L * 0.05, (x0 + L * (0.35 + k * 0.17), by, zz), 'X', 'glow', g, segs=12)


def cov_launcher(s, g, x, y, z, r):
    """Vertical-launch missile block: armoured box with a grid of cell hatches."""
    s.box((r * 2.4, r * 1.9, r * 0.5), (x, y, z + r * 0.23), 'dark', group=g, bevel=r * 0.05)
    s.box((r * 2.2, r * 1.7, r * 0.12), (x, y, z + r * 0.53), 'hull', group=g, bevel=r * 0.03)
    for i in range(4):
        for j in range(3):
            cx = x + (i - 1.5) * r * 0.5
            cy = y + (j - 1) * r * 0.5
            mat = 'team' if (i + j) % 5 == 0 else 'accent'
            s.box((r * 0.4, r * 0.4, r * 0.06), (cx, cy, z + r * 0.62), mat, group=g, bevel=r * 0.02)
    # a raised trainable launcher on the aft edge
    s.box((r * 0.7, r * 1.2, r * 0.55), (x - r * 1.35, y, z + r * 0.5), 'hull', group=g, bevel=r * 0.05, rot=(0, -0.25, 0))
    for j in range(3):
        s.cyl(r * 0.13, r * 0.2, (x - r * 1.0, y + (j - 1) * r * 0.36, z + r * 0.6), 'X', 'dark', g, segs=8)


def cov_shield(s, g, x, y, z, r):
    """Shield generator: stepped octagonal plinth, polished dome, glowing emitter ring and vanes."""
    s.cyl(r * 1.5, r * 0.3, (x, y, z + r * 0.12), 'Z', 'dark', g, segs=8, r2=r * 1.35, bevel=r * 0.04)
    s.cyl(r * 1.3, r * 0.14, (x, y, z + r * 0.33), 'Z', 'glow', g, segs=32)
    s.cyl(r * 1.22, r * 0.14, (x, y, z + r * 0.45), 'Z', 'accent', g, segs=32)
    s.sphere(r * 1.1, (x, y, z + r * 0.48), 'accent', g, segs=28, rings=7, scale=(1, 1, 0.78), hemi=True)
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6
        s.box((r * 0.55, r * 0.12, r * 0.5), (x + math.cos(a) * r * 1.35, y + math.sin(a) * r * 1.35, z + r * 0.5), 'dark',
              group=g, rot=(0, 0, a), bevel=r * 0.02)
    s.cyl(r * 0.14, r * 0.5, (x, y, z + r * 1.4), 'Z', 'dark', g, segs=8)
    s.sphere(r * 0.13, (x, y, z + r * 1.7), 'glow', g, segs=10, rings=4)


def cov_hangar(s, g, x, y, z, r, length=4.0, width=3.0):
    """Dorsal launch bay: dark flight deck between armoured door rails, edged with landing lights."""
    s.box((length, width, r * 0.25), (x, y, z + r * 0.05), 'dark', group=g, bevel=r * 0.03)
    for sgn in (-1, 1):
        s.box((length * 1.04, r * 0.35, r * 0.45), (x, y + sgn * width * 0.5, z + r * 0.2), 'accent', group=g, bevel=r * 0.05)
        s.box((length * 0.92, r * 0.1, r * 0.06), (x, y + sgn * width * 0.36, z + r * 0.2), 'glow', group=g)
    for k in range(6):
        s.box((r * 0.12, width * 0.55, r * 0.05), (x + (k - 2.5) * length * 0.16, y, z + r * 0.2), 'window', group=g)
    # retracted door leaves at the aft end, deck centreline stripe
    s.box((length * 0.14, width * 0.9, r * 0.3), (x - length * 0.45, y, z + r * 0.3), 'hull', group=g, bevel=r * 0.04)
    s.box((length * 0.7, r * 0.12, r * 0.04), (x + length * 0.05, y, z + r * 0.19), 'team', group=g)


# ------------------------------------------------------------------ Khar

def khar_turret(s, g, x, y, z, r, style='laser', barrels=None):
    """Predatory gun mount: claw-footed hexagonal base, swept wedge housing, forked barrels."""
    heavy = style in ('heavy', 'ion')
    if barrels is None:
        barrels = {'laser': 2, 'heavy': 2, 'flak': 3, 'mixed': 3, 'ion': 1}[style]
    s.cyl(r * 0.95, r * 0.3, (x, y, z + r * 0.12), 'Z', 'dark', g, segs=6, r2=r * 0.78, bevel=r * 0.03)
    # three claws gripping the deck
    for k in range(3):
        a = k * 2 * math.pi / 3 + math.pi
        s.box((r * 0.9, r * 0.16, r * 0.22), (x + math.cos(a) * r * 0.95, y + math.sin(a) * r * 0.95, z + r * 0.08), 'accent',
              group=g, rot=(0, 0, a), bevel=r * 0.03, taper=(0.4, 0.4))
    h0, h1 = z + r * 0.25, z + r * (0.85 if heavy else 0.75)
    pts = [(x + r * 1.15, y), (x + r * 0.2, y + r * 0.75), (x - r * 0.95, y + r * 0.62), (x - r * 0.7, y), (x - r * 0.95, y - r * 0.62), (x + r * 0.2, y - r * 0.75)]
    s.prism(pts, h0, h1, 'hull', g, bevel=r * 0.04, top_scale=0.72)
    # dorsal blade
    s.prism([(x + r * 0.3, z + r * 0.7), (x - r * 0.9, z + r * 1.25), (x - r * 0.75, z + r * 0.7)], y - r * 0.05, y + r * 0.05, 'accent', g, plane='XZ')
    L = r * (2.8 if heavy else (1.3 if style == 'flak' else 1.9))
    br = r * (0.1 if heavy else 0.075)
    bz = h0 + (h1 - h0) * 0.45
    for i in range(barrels):
        by = y + (i - (barrels - 1) / 2) * r * 0.36
        x0 = x + r * 0.7
        s.cyl(br, L, (x0 + L / 2, by, bz), 'X', 'dark', g, segs=6)
        s.cyl(br * 1.6, L * 0.22, (x0 + L * 0.3, by, bz), 'X', 'dark', g, segs=6)
        # forked muzzle prongs
        for sgn in (-1, 1):
            s.box((L * 0.18, br * 0.5, br * 0.7), (x0 + L * 1.02, by + sgn * br * 0.9, bz), 'dark', group=g, taper=(0.3, 0.6))
        if style == 'ion':
            s.cyl(br * 1.9, L * 0.25, (x0 + L * 0.6, by, bz), 'X', 'glow', g, segs=6)


def khar_launcher(s, g, x, y, z, r):
    """Raked missile pod: angled box with exposed tube mouths and a spine of armour scales."""
    import math as m
    tilt = -0.32
    s.cyl(r * 0.9, r * 0.3, (x, y, z + r * 0.12), 'Z', 'dark', g, segs=6, bevel=r * 0.03)
    pts = [(x + r * 1.1, y + r * 0.85), (x - r * 1.3, y + r * 0.6), (x - r * 1.3, y - r * 0.6), (x + r * 1.1, y - r * 0.85)]
    s.prism(pts, z + r * 0.25, z + r * 0.95, 'hull', g, bevel=r * 0.05, top_scale=0.85)
    for i in range(2):
        for j in range(3):
            s.cyl(r * 0.15, r * 0.25, (x + r * 1.13, y + (j - 1) * r * 0.48, z + r * (0.45 + i * 0.3)), 'X', 'dark', g, segs=6)
            s.cyl(r * 0.1, r * 0.02, (x + r * 1.26, y + (j - 1) * r * 0.48, z + r * (0.45 + i * 0.3)), 'X', 'glow', g, segs=6)
    for k in range(3):
        s.prism([(x + r * (0.6 - k * 0.6), z + r * 0.95), (x + r * (-0.1 - k * 0.6), z + r * 1.35), (x + r * (-0.2 - k * 0.6), z + r * 0.95)],
                y - r * 0.06, y + r * 0.06, 'accent', g, plane='XZ')


def khar_shield(s, g, x, y, z, r):
    """Shield crown: a glowing core caged by hooked claws on a hexagonal plinth."""
    s.cyl(r * 1.35, r * 0.4, (x, y, z + r * 0.15), 'Z', 'dark', g, segs=6, r2=r * 1.05, bevel=r * 0.04)
    s.cyl(r * 1.0, r * 0.18, (x, y, z + r * 0.42), 'Z', 'accent', g, segs=6)
    s.sphere(r * 0.62, (x, y, z + r * 1.05), 'glow', g, segs=16, rings=6)
    s.cyl(r * 0.75, r * 0.08, (x, y, z + r * 0.55), 'Z', 'glow', g, segs=18)
    for k in range(5):
        a = k * 2 * math.pi / 5
        ca, sa = math.cos(a), math.sin(a)
        # curved claw = two segments leaning in
        s.box((r * 0.22, r * 0.16, r * 1.1), (x + ca * r * 0.95, y + sa * r * 0.95, z + r * 0.95), 'dark', group=g,
              rot=(-sa * 0.25, ca * 0.25, 0), bevel=r * 0.03)
        s.box((r * 0.18, r * 0.14, r * 0.7), (x + ca * r * 0.72, y + sa * r * 0.72, z + r * 1.7), 'accent', group=g,
              rot=(sa * 0.6, -ca * 0.6, 0), taper=None, bevel=r * 0.02)


def khar_hangar(s, g, x, y, z, r, length=4.0, width=3.0):
    """Maw-like launch slot: a dark trench with a narrow red-lit throat and jagged rims."""
    s.box((length, width, r * 0.3), (x, y, z + r * 0.05), 'dark', group=g, bevel=r * 0.03)
    s.box((length * 0.82, width * 0.16, r * 0.1), (x, y, z + r * 0.22), 'glow', group=g)
    for sgn in (-1, 1):
        s.box((length * 0.8, r * 0.08, r * 0.06), (x, y + sgn * width * 0.24, z + r * 0.21), 'window', group=g)
    n = 5
    for sgn in (-1, 1):
        for k in range(n):
            xx = x - length / 2 + (k + 0.5) * length / n
            s.box((length / n * 0.8, r * 0.4, r * 0.5), (xx, y + sgn * width * 0.42, z + r * 0.25), 'accent', group=g,
                  rot=(0, 0, sgn * 0.2), taper=(0.4, 0.6), bevel=r * 0.03)
    # hooked lip over the forward end
    s.prism([(x + length * 0.5, y + width * 0.3), (x + length * 0.62, y), (x + length * 0.5, y - width * 0.3),
             (x + length * 0.38, y)], z + r * 0.2, z + r * 0.55, 'dark', g, bevel=r * 0.03, top_scale=0.8)


def cov_spinal(s, g, x, y, z, r):
    """Spinal ion cannon: armoured housing along the centreline, a long barrel ringed with
    glowing accelerator coils, capacitor banks on the flanks."""
    s.loft([
        (x - 2.6 * r, ring_profile(r * 0.6, z + r * 0.9, z - 0.05, r * 0.2, 0.0), y),
        (x - 2.1 * r, ring_profile(r * 0.8, z + r * 1.25, z - 0.05, r * 0.3, 0.0), y),
        (x + 0.6 * r, ring_profile(r * 0.8, z + r * 1.25, z - 0.05, r * 0.3, 0.0), y),
        (x + 1.2 * r, ring_profile(r * 0.55, z + r * 0.95, z - 0.05, r * 0.2, 0.0), y),
    ], 'hull', g, bevel=r * 0.03, surface=False)
    bz = z + r * 0.62
    L = r * 2.7
    x0 = x + r * 0.9
    s.cyl(r * 0.36, r * 0.5, (x0 + r * 0.2, y, bz), 'X', 'dark', g, segs=16)
    s.cyl(r * 0.24, L, (x0 + L / 2, y, bz), 'X', 'dark', g, segs=14)
    s.cyl(r * 0.34, L * 0.12, (x0 + L * 0.95, y, bz), 'X', 'dark', g, segs=14, r2=r * 0.3)
    s.cyl(r * 0.16, 0.02, (x0 + L * 1.01, y, bz), 'X', 'glow', g, segs=12)
    for k in range(4):
        s.cyl(r * 0.33, L * 0.045, (x0 + L * (0.22 + k * 0.17), y, bz), 'X', 'glow', g, segs=16)
        s.cyl(r * 0.36, L * 0.02, (x0 + L * (0.22 + k * 0.17) + L * 0.04, y, bz), 'X', 'accent', g, segs=16)
    for sg in (1, -1):
        s.box((r * 1.6, r * 0.3, r * 0.6), (x - r * 0.9, y + sg * r * 0.9, z + r * 0.4), 'accent', group=g, bevel=r * 0.03)
        s.box((r * 1.4, r * 0.04, r * 0.1), (x - r * 0.9, y + sg * r * 1.06, z + r * 0.5), 'glow', group=g)
    s.box((r * 0.5, r * 1.62, r * 0.05), (x - r * 1.5, y, z + r * 1.26), 'team', group=g)
    s.box((r * 1.2, r * 0.7, r * 0.15), (x - r * 0.4, y, z + r * 1.3), 'accent', group=g, bevel=r * 0.03)


def khar_spinal(s, g, x, y, z, r):
    """Lance cannon: a faceted housing pushing a long barrel between two great prongs, the
    charge glowing along the gap."""
    pts = [(x + r * 1.4, y + r * 0.5), (x - r * 0.6, y + r * 0.95), (x - r * 2.8, y + r * 0.7), (x - r * 2.8, y - r * 0.7),
           (x - r * 0.6, y - r * 0.95), (x + r * 1.4, y - r * 0.5)]
    s.prism(pts, z - r * 0.55, z + r * 0.75, 'hull', g, bevel=r * 0.04, top_scale=0.8)
    s.prism([(x + r * 0.6, z + r * 0.75), (x - r * 2.2, z + r * 1.5), (x - r * 2.4, z + r * 0.75)], y - r * 0.08, y + r * 0.08,
            'accent', g, plane='XZ')
    L = r * 2.4
    x0 = x + r * 1.2
    s.cyl(r * 0.22, L * 0.8, (x0 + L * 0.4, y, z + r * 0.1), 'X', 'dark', g, segs=8)
    s.cyl(r * 0.13, L * 0.75, (x0 + L * 0.45, y, z + r * 0.1), 'X', 'glow', g, segs=8)
    for sg in (1, -1):
        s.box((L, r * 0.22, r * 0.5), (x0 + L / 2, y + sg * r * 0.38, z + r * 0.1), 'dark', group=g, taper=(0.5, 0.4),
              rot=(0, 0, -sg * 0.04))
        s.box((L * 0.5, r * 0.1, r * 0.3), (x0 + L * 0.3, y + sg * r * 0.55, z + r * 0.1), 'accent', group=g, taper=(0.5, 0.6))
    s.box((r * 0.6, r * 1.5, r * 0.06), (x - r * 1.6, y, z + r * 0.76), 'team', group=g)


def spinal(faction, *a, **k):
    return (cov_spinal if faction == 'covenant' else khar_spinal)(*a, **k)


def turret(faction, *a, **k):
    return (cov_turret if faction == 'covenant' else khar_turret)(*a, **k)


def launcher(faction, *a, **k):
    return (cov_launcher if faction == 'covenant' else khar_launcher)(*a, **k)


def shield(faction, *a, **k):
    return (cov_shield if faction == 'covenant' else khar_shield)(*a, **k)


def hangar(faction, *a, **k):
    return (cov_hangar if faction == 'covenant' else khar_hangar)(*a, **k)


def weapon(faction, s, g, x, y, z, r, weapons):
    st = weapon_style(weapons)
    if st == 'missile':
        launcher(faction, s, g, x, y, z, r)
    else:
        turret(faction, s, g, x, y, z, r, st, barrels=len(weapons) if st == 'laser' else None)
