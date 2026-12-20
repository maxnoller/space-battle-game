"""Hard-surface ship construction kit for bpy.

Conventions (match src/render/models.ts after glTF's Y-up conversion):
  Blender +X = ship forward, +Z = up, +Y = port (left).  glTF/three: (x, z, -y).
  So a hardpoint offset [forward, lateral] from defs.ts sits at Blender (forward, -lateral).
  Units are sim units (1 = 1 world unit); a ship spans x in [-length/2, length/2].

A Ship collects parts into named groups:
  'hull'        everything that is always there
  'hp_<i>_<k>'  the visual of hardpoint i (k = weapon|shield|engine|hangar); exported as an
                empty at the hardpoint position with the merged mesh under it, so the game
                can hide or char it when the hardpoint is destroyed.
Every part has one of the material keys in MATS. finalize() joins each group into one mesh
(one draw call per material), bakes bevels, sets sharp edges and weighted normals, writes
box-projected UVs, and adds engine_<n> empties (custom property 'size' = glow sprite scale).
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

MATS = ['hull', 'accent', 'dark', 'team', 'glow', 'window']


# ---------------------------------------------------------------- materials

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    return tuple(srgb_to_linear(((h >> s) & 255) / 255) for s in (16, 8, 0))


def make_materials(faction, pal, tex):
    """Principled materials named after the game's material keys.

    `tex` maps 'albedo'/'normal'/'orm' to image paths (shared tiling set) or is None.
    The GLB is exported without images; the game applies the same textures itself."""
    mats = {}
    imgs = {}
    if tex:
        for k, p in tex.items():
            im = bpy.data.images.load(p, check_existing=True)
            im.colorspace_settings.name = 'Non-Color'
            imgs[k] = im
    spec = {
        'hull': dict(color=pal['hull'], metal=0.35 if faction == 'covenant' else 0.6, rough=0.5 if faction == 'covenant' else 0.55, tex=True),
        'accent': dict(color=pal['accent'], metal=0.45, rough=0.45, tex=True),
        'dark': dict(color=pal['dark'], metal=0.75, rough=0.42, tex=True),
        'team': dict(color=pal['team'], metal=0.3, rough=0.4, tex=True),
        'glow': dict(color=pal['glow'], emit=pal['glow'], strength=6.0),
        'window': dict(color=pal['window'], emit=pal['window'], strength=6.0),
    }
    for key, s in spec.items():
        m = bpy.data.materials.new(key)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        col = hex_rgb(s['color'])
        b.inputs['Base Color'].default_value = (*col, 1)
        if 'emit' in s:
            b.inputs['Emission Color'].default_value = (*hex_rgb(s['emit']), 1)
            b.inputs['Emission Strength'].default_value = s['strength']
            b.inputs['Roughness'].default_value = 0.4
        else:
            b.inputs['Metallic'].default_value = s['metal']
            b.inputs['Roughness'].default_value = s['rough']
            if s.get('tex') and imgs:
                uv = nt.nodes.new('ShaderNodeUVMap')
                uv.uv_map = 'UVMap'
                ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = imgs['albedo']
                tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = imgs['normal']
                to = nt.nodes.new('ShaderNodeTexImage'); to.image = imgs['orm']
                for t in (ta, tn, to):
                    nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
                mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
                mul.inputs['Factor'].default_value = 1.0
                mul.inputs[6].default_value = (*col, 1)
                nt.links.new(ta.outputs['Color'], mul.inputs[7])
                nt.links.new(mul.outputs[2], b.inputs['Base Color'])
                nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.0
                nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
                nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
                sep = nt.nodes.new('ShaderNodeSeparateColor')
                nt.links.new(to.outputs['Color'], sep.inputs['Color'])
                # roughness = base * (0.6 + 0.8 * G)
                mr = nt.nodes.new('ShaderNodeMath'); mr.operation = 'MULTIPLY_ADD'
                nt.links.new(sep.outputs['Green'], mr.inputs[0])
                mr.inputs[1].default_value = s['rough'] * 0.8
                mr.inputs[2].default_value = s['rough'] * 0.6
                nt.links.new(mr.outputs[0], b.inputs['Roughness'])
        mats[key] = m
    return mats


# ---------------------------------------------------------------- bmesh helpers

def _bm_box(bm, sx, sy, sz):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=r['verts'])
    return r['verts']


def ring_profile(hw, top, bot, ch_top=0.0, ch_bot=0.0, top_w=None, bot_w=None):
    """Closed cross-section (list of (y, z)) of a chamfered slab, symmetric about y=0.
    hw: half width at the waist; top/bot: deck and keel heights; ch_*: vertical chamfer heights;
    top_w/bot_w: half width of the deck / keel faces (defaults to hw - chamfer)."""
    tw = hw - ch_top if top_w is None else top_w
    bw = hw - ch_bot if bot_w is None else bot_w
    half = [(0.0, top), (tw, top), (hw, top - ch_top), (hw, bot + ch_bot), (bw, bot), (0.0, bot)]
    full = half + [(-y, z) for (y, z) in reversed(half[1:-1])]
    return full


def belt_profile(top, bot, tw, hw, belt_top, belt_bot, belt_w, bw, ch=None):
    """Naval section with a protruding armour belt: deck (half width tw) -> chamfer -> upper
    flank (hw) -> belt ledge (belt_w) between belt_top and belt_bot -> sloped lower hull -> keel (bw)."""
    if ch is None:
        ch = (top - belt_top) * 0.45
    half = [(0.0, top), (tw, top), (hw, top - ch), (hw, belt_top + 0.02), (belt_w, belt_top - 0.12),
            (belt_w, belt_bot), (bw + (belt_w - bw) * 0.35, bot + (belt_bot - bot) * 0.3), (bw, bot), (0.0, bot)]
    return half + [(-y, z) for (y, z) in reversed(half[1:-1])]


def diamond_profile(hw, top, bot, mid=0.0, ridge=0.0, keel=0.0, shoulder=0.35):
    """Khar-style faceted section: ridge on top, sharp chine at the waist, keel below."""
    half = [(0.0, top), (ridge, top), (hw * (1 - shoulder), mid + (top - mid) * 0.55), (hw, mid),
            (hw * (1 - shoulder * 0.8), mid + (bot - mid) * 0.6), (keel, bot), (0.0, bot)]
    return half + [(-y, z) for (y, z) in reversed(half[1:-1])]


# ---------------------------------------------------------------- the ship

class Ship:
    def __init__(self, key, spec, mats, seed=1):
        self.key = key
        self.spec = spec
        self.mats = mats
        self.rng = random.Random(seed)
        self.parts = {}          # group -> [objects]
        self.surface = []        # objects rays may hit for placement
        self.engines = []        # (group, loc, size)
        self.hp_loc = {}         # group -> Vector (pivot of the hardpoint)
        self.col = bpy.data.collections.new(key)
        bpy.context.scene.collection.children.link(self.col)
        self._bvh = None
        self._n = 0
        self.group_tris = {}
        self.part_tris = {}

    # ---- low-level -------------------------------------------------------
    def _new(self, bm, mat, group, bevel, mirror, surface, smooth_angle=32, recalc=True):
        if mirror:
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            bmesh.ops.mirror(bm, geom=geom, axis='Y', merge_dist=0.0005)
        if recalc:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm = _canonical(bm)
        self._n += 1
        name = f'{group}.{mat}.{self._n}'
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        self.col.objects.link(ob)
        me.materials.append(self.mats[mat])
        import traceback
        st = traceback.extract_stack()
        fr = [f for f in st if not f.filename.endswith('shipkit.py')][-1]
        inner = [f for f in st if f.filename.endswith('shipkit.py') and f.name not in ('_new',)]
        ob['src'] = f'{fr.name}:{fr.lineno}' + (f'>{inner[0].name}' if inner else '')
        if bevel and (bevel[0] if isinstance(bevel, tuple) else bevel) < 0.005:
            bevel = 0.0  # sub-pixel at any zoom: not worth the triangles
        if bevel:
            w, seg = bevel if isinstance(bevel, tuple) else (bevel, 1)
            mod = ob.modifiers.new('bevel', 'BEVEL')
            mod.width = w
            mod.segments = seg
            mod.limit_method = 'ANGLE'
            mod.angle_limit = math.radians(smooth_angle)
            mod.use_clamp_overlap = True
            mod.miter_outer = 'MITER_ARC'
        self.parts.setdefault(group, []).append(ob)
        if surface:
            self.surface.append(ob)
            self._bvh = None
        return ob

    def _bvh_tree(self):
        if self._bvh is None:
            dg = bpy.context.evaluated_depsgraph_get()
            bm = bmesh.new()
            for ob in self.surface:
                ev = ob.evaluated_get(dg)
                me = ev.to_mesh()
                tmp = bmesh.new()
                tmp.from_mesh(me)
                tmp.transform(ob.matrix_world)
                m2 = bpy.data.meshes.new('tmp')
                tmp.to_mesh(m2)
                tmp.free()
                bm.from_mesh(m2)
                bpy.data.meshes.remove(m2)
                ev.to_mesh_clear()
            self._bvh = BVHTree.FromBMesh(bm)
            bm.free()
        return self._bvh

    def ray(self, origin, direction, dist=1000.0):
        """First surface hit: (location, normal) or (None, None)."""
        loc, nor, _i, _d = self._bvh_tree().ray_cast(Vector(origin), Vector(direction).normalized(), dist)
        return loc, nor

    def deck(self, x, y, default=0.0):
        """Height of the topmost surface at (x, y)."""
        loc, _ = self.ray((x, y, 200.0), (0, 0, -1))
        return loc.z if loc is not None else default

    def side(self, x, z, sign=1, default=0.0):
        """Outer y of the hull at (x, z) seen from port (sign=1) or starboard (-1)."""
        loc, _ = self.ray((x, sign * 200.0, z), (0, -sign, 0))
        return loc.y if loc is not None else default

    # ---- primitives --------------------------------------------------------
    def box(self, size, loc, mat='hull', rot=(0, 0, 0), group='hull', bevel=0.0, mirror=False, surface=False, taper=None):
        """Axis box of full size (sx, sy, sz) centered at loc. taper=(fy, fz) scales the +X end."""
        bm = bmesh.new()
        verts = _bm_box(bm, *size)
        if taper:
            for v in verts:
                if v.co.x > 0:
                    v.co.y *= taper[0]
                    v.co.z *= taper[1]
        M = Matrix.Translation(loc) @ _rot(rot)
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
        if bevel and min(size) < 0.12:
            bevel = 0.0  # too small to read; save the triangles
        return self._new(bm, mat, group, bevel, mirror, surface)

    def loft(self, sections, mat='hull', group='hull', bevel=0.0, mirror=False, surface=True, cap=True, panel=None, smooth_angle=32):
        """Skin a list of (x, [(y, z), ...]) cross-sections (same point count) along X.
        sections may also be (x, profile, y_offset, z_offset).
        panel=(inset, depth): every large face becomes an inset, slightly recessed plate."""
        bm = bmesh.new()
        rings = []
        for s in sections:
            x, prof = s[0], s[1]
            oy = s[2] if len(s) > 2 else 0.0
            oz = s[3] if len(s) > 3 else 0.0
            rings.append([bm.verts.new((x, y + oy, z + oz)) for (y, z) in prof])
        n = len(rings[0])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                try:
                    bm.faces.new((a[i], a[j], b[j], b[i]))
                except ValueError:
                    pass
        if cap:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bm.normal_update()
        # orient outward
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if panel:
            # bevel the hull edges first, then inset the plates (so seams are not bevelled)
            if bevel:
                w = bevel[0] if isinstance(bevel, tuple) else bevel
                edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(smooth_angle)]
                bmesh.ops.bevel(bm, geom=edges, offset=w, segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
                bevel = 0.0
            self._panelize(bm, *panel)
        return self._new(bm, mat, group, bevel, mirror, surface, smooth_angle)

    def _panelize(self, bm, inset, depth, min_area=None):
        if min_area is None:
            min_area = (inset * 6) ** 2
        faces = [f for f in bm.faces if f.calc_area() > min_area and len(f.verts) == 4]
        if faces:
            bmesh.ops.inset_individual(bm, faces=faces, thickness=inset, depth=-depth, use_even_offset=True)

    def prism(self, pts, z0, z1, mat='hull', group='hull', bevel=0.0, mirror=False, surface=False, top_scale=1.0, plane='XY', offset=0.0,
              rot=None, pivot=(0, 0, 0)):
        """Extrude a 2D polygon. plane 'XY': pts are (x, y), extruded along Z from z0 to z1.
        plane 'XZ': pts are (x, z), extruded along Y from z0 to z1 (side plate / fin).
        top_scale shrinks the far cap toward its centroid (chamfered plinth).
        rot (euler) turns the result about pivot (canted fins, drooped wings)."""
        bm = bmesh.new()
        def P(a, b, h):
            if plane == 'XY':
                return (a, b, h)
            return (a, h, b)
        cx = sum(p[0] for p in pts) / len(pts)
        cy = sum(p[1] for p in pts) / len(pts)
        lo = [bm.verts.new(P(x, y, z0)) for (x, y) in pts]
        hi = [bm.verts.new(P(cx + (x - cx) * top_scale, cy + (y - cy) * top_scale, z1)) for (x, y) in pts]
        n = len(pts)
        bm.faces.new(lo)
        bm.faces.new(list(reversed(hi)))
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((lo[i], hi[i], hi[j], lo[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if rot:
            pv = Vector(pivot)
            bmesh.ops.transform(bm, matrix=Matrix.Translation(pv) @ _rot(rot) @ Matrix.Translation(-pv), verts=bm.verts)
        return self._new(bm, mat, group, bevel, mirror, surface)

    def lathe(self, profile, loc, axis='Z', mat='dark', group='hull', segs=16, bevel=0.0, mirror=False, surface=False, cap_start=True, cap_end=True, rot=None, scale=(1, 1)):
        """Revolve a list of (r, h) points around a local axis. axis 'Z' points up, 'X' forward,
        '-X' backward (engine bells), 'Y' sideways. scale=(sx, sy) makes it elliptical."""
        bm = bmesh.new()
        rings = []
        for (r, h) in profile:
            if r <= 1e-6:
                rings.append([bm.verts.new((0, 0, h))])
                continue
            rings.append([bm.verts.new((math.cos(2 * math.pi * i / segs) * r * scale[0],
                                        math.sin(2 * math.pi * i / segs) * r * scale[1], h)) for i in range(segs)])
        for a, b in zip(rings, rings[1:]):
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                for i in range(segs):
                    bm.faces.new((a[0], b[i], b[(i + 1) % segs]))
            elif len(b) == 1:
                for i in range(segs):
                    bm.faces.new((a[i], b[0], a[(i + 1) % segs]))
            else:
                for i in range(segs):
                    j = (i + 1) % segs
                    bm.faces.new((a[i], b[i], b[j], a[j]))
        if cap_start and len(rings[0]) > 1:
            bm.faces.new(list(reversed(rings[0])))
        if cap_end and len(rings[-1]) > 1:
            bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        R = _axis_rot(axis)
        if rot:
            R = _rot(rot) @ R
        bmesh.ops.transform(bm, matrix=Matrix.Translation(loc) @ R, verts=bm.verts)
        return self._new(bm, mat, group, bevel, mirror, surface)

    def cyl(self, r, length, loc, axis='Z', mat='dark', group='hull', segs=12, r2=None, bevel=0.0, mirror=False, surface=False, rot=None):
        h = length / 2
        return self.lathe([(r, -h), (r if r2 is None else r2, h)], loc, axis, mat, group, segs, bevel, mirror, surface, rot=rot)

    def sphere(self, r, loc, mat='accent', group='hull', segs=16, rings=8, scale=(1, 1, 1), hemi=False, mirror=False):
        prof = []
        lo = 0 if hemi else -rings
        for k in range(lo, rings + 1):
            a = (k / rings) * math.pi / 2
            prof.append((math.cos(a) * r, math.sin(a) * r * scale[2]))
        prof[-1] = (0.0, prof[-1][1])
        if not hemi:
            prof[0] = (0.0, prof[0][1])
        return self.lathe(prof, loc, 'Z', mat, group, segs, 0.0, mirror, False, cap_start=hemi, cap_end=False, scale=(scale[0], scale[1]))

    # ---- details -----------------------------------------------------------
    def engine_bell(self, loc, r, length, group='hull', segs=16, mat='dark', glow=True, size=None, flare=1.25, inner=0.8):
        """Engine nozzle pointing aft (-X) with an emissive throat, plus an engine_<n> empty."""
        x, y, z = loc
        # local +h runs aft (-X) after the '-X' rotation
        prof = [(r * 0.86, -length * 0.15), (r * 0.98, 0.0), (r * flare, length), (r * flare * 0.92, length * 1.02),
                (r * inner, length * 0.5), (r * inner * 0.85, length * 0.15)]
        self.lathe(prof, (x, y, z), '-X_raw', mat, group, segs, 0.0, cap_start=True, cap_end=True)
        if glow:
            self.lathe([(r * inner * 0.9, 0), (0, 0.001)], (x - length * 0.55, y, z), '-X_raw', 'glow', group, segs, cap_start=False, cap_end=False)
        self.engines.append((group, Vector((x - length * 1.05, y, z)), size if size else r * 3.4))

    def greebles(self, xr, yr, n, size, group='hull', mats=('dark',), seed=None, hmax=None, mirror=False, avoid=()):
        """Scatter small boxes and cylinders on top surfaces inside the given rectangle."""
        rng = random.Random(seed if seed is not None else self.rng.random())
        out = 0
        tries = 0
        while out < n and tries < n * 8:
            tries += 1
            x = rng.uniform(*xr)
            y = rng.uniform(*yr)
            if any((x - ax) ** 2 + (y - ay) ** 2 < ar * ar for (ax, ay, ar) in avoid):
                continue
            loc, nor = self.ray((x, y, 200), (0, 0, -1))
            if loc is None or nor.z < 0.85:
                continue
            mat = rng.choice(mats)
            k = rng.random()
            s = size * rng.uniform(0.5, 1.2)
            h = s * rng.uniform(0.2, 0.6) if hmax is None else min(hmax, s * rng.uniform(0.2, 0.6))
            if k < 0.55:
                self.box((s * rng.uniform(0.8, 2.2), s * rng.uniform(0.5, 1.2), h), (x, y, loc.z + h / 2 - 0.01), mat, group=group, mirror=mirror, bevel=s * 0.06)
            elif k < 0.8:
                self.cyl(s * 0.35, h * 1.4, (x, y, loc.z + h * 0.7 - 0.01), 'Z', mat, group, segs=8, mirror=mirror)
            else:
                # pipe run
                L = s * rng.uniform(2, 5)
                self.cyl(s * 0.12, L, (x, y, loc.z + s * 0.12), 'X', mat, group, segs=6, mirror=mirror)
            out += 1

    def windows(self, x0, x1, z, step, size=(0.22, 0.12), sign=1, group='hull', mirror=True, gap_every=0, mat='window', skip=(), ymax=None):
        """A row of lit windows on the hull flank between x0 and x1 at height z.
        ymax: ignore hits further out than this (wings, sponsons in the way)."""
        x = x0
        i = 0
        while x <= x1:
            i += 1
            if gap_every and i % gap_every == 0 or any(a <= x <= b for (a, b) in skip):
                x += step
                continue
            loc, nor = self.ray((x, sign * 200, z), (0, -sign, 0))
            if loc is not None and abs(nor.z) < 0.6 and (ymax is None or abs(loc.y) <= ymax):
                n = nor.normalized()
                p = loc + n * 0.012
                M = Matrix.Translation(p) @ _look(n)
                bm = bmesh.new()
                a, b = size[0] / 2, size[1] / 2
                vs = [bm.verts.new(M @ Vector(c)) for c in ((-a, 0, -b), (a, 0, -b), (a, 0, b), (-a, 0, b))]
                f = bm.faces.new(vs)
                f.normal_update()
                if f.normal.dot(n) < 0:
                    f.normal_flip()
                self._new(bm, mat, group, 0, mirror, False, recalc=False)
            x += step

    def plate(self, x0, x1, z0, z1, sign=1, thick=0.08, mat='accent', group='hull', mirror=True, slant=0.0, reach=200.0):
        """Armour plate hugging the hull flank (projected by rays at both ends).
        reach: start the rays this far out (to skip nacelles or sponsons outboard of the hull)."""
        pts = []
        for (x, z) in ((x0, z0), (x1 + slant, z0), (x1, z1), (x0 + slant, z1)):
            loc, _ = self.ray((x, sign * reach, z), (0, -sign, 0))
            yy = loc.y if loc is not None else 0
            pts.append((x, yy, z))
        bm = bmesh.new()
        lo = [bm.verts.new((x, y, z)) for (x, y, z) in pts]
        hi = [bm.verts.new((x, y + sign * thick, z)) for (x, y, z) in pts]
        bm.faces.new(lo)
        bm.faces.new(list(reversed(hi)))
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._new(bm, mat, group, thick * 0.3, mirror, False)

    def deck_plate(self, pts, thick=0.08, mat='hull', group='hull', mirror=False, lift=0.0, scale=0.92, bevel=None):
        """Raised plate conforming to the deck under polygon pts (x, y): sits on the highest
        deck point under its corners."""
        z = max(self.deck(x, y) for (x, y) in pts) + lift
        return self.prism(pts, z - 0.05, z + thick, mat, group, bevel=thick * 0.35 if bevel is None else bevel,
                          mirror=mirror, top_scale=scale)

    def vent(self, x, y, z, w, d, n=5, group='hull', mat='dark', mirror=False, rot=0.0):
        """Recessed louvre grille: frame + n slats across X, on a deck at height z."""
        self.box((w, d, 0.06), (x, y, z + 0.02), mat, group=group, mirror=mirror, bevel=0.015, rot=(0, 0, rot))
        for k in range(n):
            xx = x + (k - (n - 1) / 2) * w / n
            import math as _m
            c, s_ = _m.cos(rot), _m.sin(rot)
            dx = xx - x
            self.box((w / n * 0.45, d * 0.86, 0.06), (x + dx * c, y + dx * s_, z + 0.07), 'accent', group=group, mirror=mirror, rot=(0, 0, rot))

    def flank_box(self, x, z, size, sign=1, mat='dark', group='hull', mirror=True, out=0.0, taper=None):
        """Box lying on the hull flank at (x, z), local Y along the surface normal (ribs, plates)."""
        loc, nor = self.ray((x, sign * 200, z), (0, -sign, 0))
        if loc is None:
            return None
        n = nor.normalized()
        bm = bmesh.new()
        verts = _bm_box(bm, *size)
        if taper:
            for v in verts:
                if v.co.z > 0:
                    v.co.x *= taper[0]
                    v.co.y *= taper[1]
        M = Matrix.Translation(loc + n * (size[1] / 2 - 0.02 + out)) @ _look(n)
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
        return self._new(bm, mat, group, min(size) * 0.2 if min(size) > 0.12 else 0, mirror, False)

    def row(self, x0, x1, y, step, fn, mirror=False):
        """Call fn(x, y, z_deck) at regular steps along X (structured greebling)."""
        x = x0
        while x <= x1 + 1e-6:
            z = self.deck(x, y)
            fn(x, y, z)
            x += step

    def mark(self, group='hull'):
        """Marker for spin(): how many parts the group has now."""
        return len(self.parts.get(group, []))

    def spin(self, group, since, angle, pivot=(0, 0, 0), axis='Z'):
        """Rotate the parts added to group after mark() about a vertical axis through pivot
        (station modules and turrets facing outward)."""
        pv = Vector(pivot)
        M = Matrix.Translation(pv) @ Matrix.Rotation(angle, 4, axis) @ Matrix.Translation(-pv)
        for ob in self.parts.get(group, [])[since:]:
            ob.data.transform(M)
            if ob in self.surface:
                self._bvh = None

    def ring_windows(self, r, z, n, size=(0.3, 0.14), group='hull', mat='window', a0=0.0, skip=()):
        """Windows around a body of revolution: n rays toward the vertical axis at height z."""
        for k in range(n):
            a = a0 + 2 * math.pi * k / n
            if any(abs(math.atan2(math.sin(a - b), math.cos(a - b))) < w for (b, w) in skip):
                continue
            d = Vector((-math.cos(a), -math.sin(a), 0))
            loc, nor = self.ray((math.cos(a) * r, math.sin(a) * r, z), d, r)
            if loc is None or abs(nor.z) > 0.6:
                continue
            nn = nor.normalized()
            M = Matrix.Translation(loc + nn * 0.015) @ _look(nn)
            bm = bmesh.new()
            ha, hb = size[0] / 2, size[1] / 2
            vs = [bm.verts.new(M @ Vector(c)) for c in ((-ha, 0, -hb), (ha, 0, -hb), (ha, 0, hb), (-ha, 0, hb))]
            f = bm.faces.new(vs)
            f.normal_update()
            if f.normal.dot(nn) < 0:
                f.normal_flip()
            self._new(bm, mat, group, 0, False, False, recalc=False)

    def hardpoint(self, i, kind):
        """Group name + pivot for hardpoint i, sitting on the topmost surface at its offset."""
        hp = self.spec['hardpoints'][i]
        fx, lat = hp['offset']
        g = f'hp_{i}_{kind}'
        z = self.deck(fx, -lat)
        self.hp_loc[g] = Vector((fx, -lat, z))
        return g, fx, -lat, z

    # ---- output ------------------------------------------------------------
    def finalize(self, uv_tile=4.0):
        """Join groups, bake modifiers, normals and UVs; build the export hierarchy.
        Returns (root object, triangle count)."""
        dg = bpy.context.evaluated_depsgraph_get()
        root = bpy.data.objects.new(self.key, None)
        self.col.objects.link(root)
        root.empty_display_size = 2
        tris = 0
        engine_n = 0
        for group, obs in self.parts.items():
            bm = bmesh.new()
            mat_index = {}
            mats_order = []
            for ob in obs:
                ev = ob.evaluated_get(dg)
                me = ev.to_mesh()
                src = ob.get('src', '?')
                self.part_tris[src] = self.part_tris.get(src, 0) + sum(len(p.vertices) - 2 for p in me.polygons)
                m = ob.data.materials[0]
                if m.name not in mat_index:
                    mat_index[m.name] = len(mats_order)
                    mats_order.append(m)
                tmp = bmesh.new()
                tmp.from_mesh(me)
                for f in tmp.faces:
                    f.material_index = mat_index[m.name]
                m2 = bpy.data.meshes.new('tmp')
                tmp.to_mesh(m2)
                tmp.free()
                bm.from_mesh(m2)
                bpy.data.meshes.remove(m2)
                ev.to_mesh_clear()
            pivot = self.hp_loc.get(group, Vector((0, 0, 0)))
            bmesh.ops.translate(bm, vec=-pivot, verts=bm.verts)
            # sharp edges by angle, smooth faces
            for f in bm.faces:
                f.smooth = True
            for e in bm.edges:
                if not e.is_manifold:
                    e.smooth = False
                    continue
                e.smooth = e.calc_face_angle(math.pi) < math.radians(30)
            _box_uv(bm, uv_tile, pivot)
            me = bpy.data.meshes.new(group)
            bm.to_mesh(me)
            gt = sum(len(f.verts) - 2 for f in bm.faces)
            tris += gt
            self.group_tris[group] = gt
            bm.free()
            for m in mats_order:
                me.materials.append(m)
            ob = bpy.data.objects.new(group if group == 'hull' else group + '_mesh', me)
            self.col.objects.link(ob)
            wn = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
            wn.keep_sharp = True
            wn.mode = 'FACE_AREA'
            wn.weight = 50
            _apply_all(ob)
            if group == 'hull':
                ob.parent = root
            else:
                emp = bpy.data.objects.new(group, None)
                emp.empty_display_size = 1
                self.col.objects.link(emp)
                emp.parent = root
                emp.location = pivot
                ob.parent = emp
        for ob in [o for obs in self.parts.values() for o in obs]:
            bpy.data.objects.remove(ob)
        # engine glow anchors
        for (group, loc, size) in self.engines:
            e = bpy.data.objects.new(f'engine_{engine_n}', None)
            engine_n += 1
            e.empty_display_size = 0.5
            self.col.objects.link(e)
            e['size'] = round(size, 3)
            if group in self.hp_loc:
                e.parent = bpy.data.objects[group]
                e.location = loc - self.hp_loc[group]
            else:
                e.parent = root
                e.location = loc
        return root, tris


# ---------------------------------------------------------------- math helpers

def _rot(r):
    from mathutils import Euler
    return Euler(r, 'XYZ').to_matrix().to_4x4()


def _axis_rot(axis):
    if axis == 'Z':
        return Matrix()
    if axis == 'X':
        return Matrix.Rotation(math.pi / 2, 4, 'Y')
    if axis in ('-X', '-X_raw'):
        return Matrix.Rotation(-math.pi / 2, 4, 'Y')
    if axis == 'Y':
        return Matrix.Rotation(-math.pi / 2, 4, 'X')
    if axis == '-Y':
        return Matrix.Rotation(math.pi / 2, 4, 'X')
    raise ValueError(axis)


def _look(n):
    """Rotation whose local +Y points along n (for flat details on a surface)."""
    y = Vector(n).normalized()
    up = Vector((0, 0, 1)) if abs(y.z) < 0.9 else Vector((1, 0, 0))
    x = up.cross(y).normalized()
    z = y.cross(x).normalized()
    M = Matrix((x, y, z)).transposed().to_4x4()
    return M


def _canonical(bm):
    """Rebuild bm with vertices sorted by position and faces in a fixed order, so the output does
    not depend on bmesh operators' internal (pointer-based) ordering: rebuilds are byte-identical."""
    verts = list(bm.verts)
    for i, v in enumerate(verts):
        v.index = i

    def key(v):
        # position first; coincident vertices are told apart by their neighbourhood
        return (round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5),
                tuple(sorted((round(e.other_vert(v).co.x, 5), round(e.other_vert(v).co.y, 5), round(e.other_vert(v).co.z, 5))
                             for e in v.link_edges)))
    order = sorted(verts, key=key)
    rank = {v.index: r for r, v in enumerate(order)}
    faces = []
    for f in bm.faces:
        ids = [rank[v.index] for v in f.verts]
        k = ids.index(min(ids))
        faces.append(ids[k:] + ids[:k])
    faces.sort()
    nb = bmesh.new()
    nv = [nb.verts.new(v.co) for v in order]
    for ids in faces:
        try:
            nb.faces.new([nv[i] for i in ids])
        except ValueError:
            pass
    bm.free()
    return nb


def _box_uv(bm, tile, pivot):
    """Box-projected UVs in world space (tile = world units per texture repeat)."""
    uv = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda k: abs(n[k]))
        for l in f.loops:
            p = l.vert.co + pivot
            if ax == 0:
                u, v = p.y * (1 if n.x > 0 else -1), p.z
            elif ax == 1:
                u, v = p.x * (-1 if n.y > 0 else 1), p.z
            else:
                u, v = p.x, p.y * (1 if n.z > 0 else -1)
            l[uv].uv = (u / tile, v / tile)


def _apply_all(ob):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    ob.select_set(False)
