"""Shared, tileable hull detail textures (generated with numpy, no external assets).

Writes to public/models/tex/:
  <set>_albedo.jpg  grayscale albedo multiplier (panel tone variation, seams, grime)
  <set>_normal.jpg  tangent-space normal map (OpenGL convention): panel seams, hatches, rivets
  <set>_orm.jpg     R = cavity/occlusion, G = roughness, B = metalness variation

Sets: 'cov' (clean, orderly plating) and 'khar' (irregular, scaled, rust-streaked plating).
The game applies these in code to every ship (box-projected UVs), so each texture is
downloaded once, not embedded per GLB.
"""
import os
import numpy as np
import bpy

N = 1024


def _rects(rng, khar):
    """Recursive split of the (wrapping) tile into panels."""
    out = []
    base = 4 if not khar else 3
    cell = N // base
    ox, oy = rng.integers(0, cell, 2)

    def split(x, y, w, h, depth):
        minsz = 40 if khar else 28
        can_x = w > 2 * minsz
        can_y = h > 2 * minsz
        p = 0.92 if depth < 2 else (0.62 if not khar else 0.55)
        if (can_x or can_y) and rng.random() < p:
            vert = can_x and (not can_y or (w > h if rng.random() < 0.75 else rng.random() < 0.5))
            snap = 8
            if vert:
                c = int(rng.uniform(0.3, 0.7) * w) // snap * snap
                c = max(minsz, min(w - minsz, c))
                split(x, y, c, h, depth + 1)
                split(x + c, y, w - c, h, depth + 1)
            else:
                c = int(rng.uniform(0.3, 0.7) * h) // snap * snap
                c = max(minsz, min(h - minsz, c))
                split(x, y, w, c, depth + 1)
                split(x, y + c, w, h - c, depth + 1)
        else:
            out.append((x, y, w, h))

    for i in range(base):
        for j in range(base):
            split(ox + i * cell, oy + j * cell, cell, cell, 0)
    return out


def _fill(a, x, y, w, h, v, op='set'):
    """Write v into a wrapped rectangle of a."""
    xs = np.arange(x, x + w) % N
    ys = np.arange(y, y + h) % N
    if op == 'set':
        a[np.ix_(ys, xs)] = v
    elif op == 'max':
        a[np.ix_(ys, xs)] = np.maximum(a[np.ix_(ys, xs)], v)
    elif op == 'add':
        a[np.ix_(ys, xs)] += v
    elif op == 'mul':
        a[np.ix_(ys, xs)] *= v


def _blur(a, r):
    k = 2 * r + 1
    for ax in (0, 1):
        acc = np.zeros_like(a)
        for d in range(-r, r + 1):
            acc += np.roll(a, d, axis=ax)
        a = acc / k
    return a


def _noise(rng, scale, octaves=4):
    """Tileable value noise."""
    out = np.zeros((N, N), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        g = scale * (2 ** o)
        grid = rng.random((g, g)).astype(np.float32)
        # bilinear upsample with wrap
        t = np.linspace(0, g, N, endpoint=False)
        i0 = np.floor(t).astype(int)
        f = (t - i0).astype(np.float32)
        f = f * f * (3 - 2 * f)
        i1 = (i0 + 1) % g
        rows = grid[i0][:, i0] * (1 - f)[None, :] + grid[i0][:, i1] * f[None, :]
        rows2 = grid[i1][:, i0] * (1 - f)[None, :] + grid[i1][:, i1] * f[None, :]
        layer = rows * (1 - f)[:, None] + rows2 * f[:, None]
        out += layer * amp
        tot += amp
        amp *= 0.5
    return out / tot


def make_set(name, seed, khar):
    rng = np.random.default_rng(seed)
    height = np.zeros((N, N), np.float32)
    albedo = np.ones((N, N), np.float32)
    rough = np.full((N, N), 0.5, np.float32)
    metal = np.full((N, N), 0.5, np.float32)
    seam = 3 if khar else 2
    for (x, y, w, h) in _rects(rng, khar):
        lvl = rng.uniform(0.55, 1.0)
        _fill(height, x + seam, y + seam, w - 2 * seam, h - 2 * seam, lvl)
        tone = rng.uniform(0.80, 1.0) if not khar else rng.uniform(0.66, 1.0)
        _fill(albedo, x, y, w, h, tone)
        _fill(rough, x, y, w, h, rng.uniform(0.38, 0.62) if not khar else rng.uniform(0.45, 0.75))
        _fill(metal, x, y, w, h, rng.uniform(0.35, 0.65))
        r = rng.random()
        if w > 90 and h > 60 and r < 0.22:
            # hatch: inset rectangle, slightly recessed
            m = 10
            _fill(height, x + m, y + m, w - 2 * m, h - 2 * m, lvl - 0.25)
            _fill(height, x + m + 3, y + m + 3, w - 2 * m - 6, h - 2 * m - 6, lvl - 0.1)
        elif w > 60 and h > 40 and r < 0.40:
            # vent / louvres
            n = int((w - 20) // 8)
            for k in range(n):
                _fill(height, x + 10 + k * 8, y + 12, 4, h - 24, lvl - 0.35)
            _fill(albedo, x + 8, y + 10, w - 16, h - 20, 0.75, 'mul')
        elif r < 0.62:
            # rivet line along the long edge
            if w >= h:
                for k in range(6, w - 6, 12):
                    _fill(height, x + k, y + 6, 2, 2, lvl + 0.25)
                    _fill(height, x + k, y + h - 8, 2, 2, lvl + 0.25)
            else:
                for k in range(6, h - 6, 12):
                    _fill(height, x + 6, y + k, 2, 2, lvl + 0.25)
                    _fill(height, x + w - 8, y + k, 2, 2, lvl + 0.25)
    # long structural trenches
    for _ in range(3 if not khar else 2):
        if rng.random() < 0.5:
            yy = int(rng.integers(0, N))
            _fill(height, 0, yy, N, 5, 0.0)
        else:
            xx = int(rng.integers(0, N))
            _fill(height, xx, 0, 5, N, 0.0)
    if khar:
        # diagonal scale cuts across some panels
        for _ in range(60):
            cx, cy = rng.integers(0, N, 2)
            L = int(rng.integers(40, 140))
            for t in range(L):
                _fill(height, cx + t, cy + t // 2, 3, 2, 0.15)
    hs = _blur(height, 1)
    # normals (OpenGL: +Y up in image space means -row direction)
    dx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) * 0.5
    dy = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) * 0.5
    strength = 5.0
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(hs)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack([nx / ln, ny / ln, nz / ln], -1) * 0.5 + 0.5
    # cavity: seams darker
    cav = np.clip(0.55 + 0.45 * (hs / max(1e-3, hs.max())) + (hs - _blur(hs, 4)) * 1.5, 0, 1)
    grime = _noise(rng, 4, 5)
    if khar:
        streak = _blur(_noise(rng, 32, 2), 2)
        # vertical rust streaks (stretched noise along rows)
        streak = np.repeat(streak[::8, :], 8, 0)
        streak = _blur(streak, 3)
        albedo *= 0.78 + 0.32 * grime
        albedo *= 0.85 + 0.25 * streak
        rough = np.clip(rough + (grime - 0.5) * 0.3, 0.2, 0.95)
    else:
        albedo *= 0.9 + 0.12 * grime
        rough = np.clip(rough + (grime - 0.5) * 0.15, 0.2, 0.9)
    albedo *= 0.75 + 0.25 * cav
    albedo = np.clip(albedo, 0, 1)
    orm = np.stack([cav, rough, metal], -1)
    return albedo, normal, orm


def save(arr, path):
    if arr.ndim == 2:
        arr = np.stack([arr] * 3, -1)
    h, w, _ = arr.shape
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :3] = arr
    rgba = rgba[::-1]  # Blender pixel rows are bottom-up
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'JPEG'
    scene = bpy.context.scene
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 88
    scene.render.image_settings.color_management = 'OVERRIDE'
    scene.view_settings.view_transform = 'Standard'
    img.save_render(path, scene=scene)
    bpy.data.images.remove(img)


def build(outdir):
    os.makedirs(outdir, exist_ok=True)
    paths = {}
    for name, seed, khar in (('cov', 11, False), ('khar', 23, True)):
        a, n, o = make_set(name, seed, khar)
        for suffix, arr in (('albedo', a), ('normal', n), ('orm', o)):
            p = os.path.join(outdir, f'{name}_{suffix}.jpg')
            save(arr, p)
            paths[f'{name}_{suffix}'] = p
    return paths


if __name__ == '__main__':
    import sys
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, '..', '..', 'public', 'models', 'tex')
    print(build(os.path.normpath(out)))
