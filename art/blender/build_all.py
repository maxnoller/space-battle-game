"""Rebuild every ship model and export GLBs.

  npm run models                          # all ships (runs dump_specs.mjs first)
  blender -b --factory-startup --python art/blender/build_all.py -- [options]

Options:
  --only covenant_frigate,khar_frigate    build a subset
  --preview DIR                           also render a Cycles preview sheet per ship into DIR
  --blend DIR                             also save the .blend per ship into DIR
  --no-textures                           skip regenerating the shared hull textures
"""
import json
import zlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import shipkit  # noqa: E402
import textures  # noqa: E402
import covenant  # noqa: E402
import khar  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models')
TEX = os.path.join(OUT, 'tex')

BUDGET = {'interceptor': 1500, 'bomber': 1500, 'corvette': 5000, 'frigate': 12000, 'cruiser': 25000,
          'battleship': 35000, 'station': 45000, 'mine': 8000}


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'only': None, 'preview': None, 'blend': None, 'textures': True}
    i = 0
    while i < len(a):
        if a[i] == '--only':
            o['only'] = a[i + 1].split(','); i += 1
        elif a[i] == '--preview':
            o['preview'] = a[i + 1]; i += 1
        elif a[i] == '--blend':
            o['blend'] = a[i + 1]; i += 1
        elif a[i] == '--no-textures':
            o['textures'] = False
        i += 1
    return o


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def export(root, path):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    stack = [root]
    while stack:
        o = stack.pop()
        o.select_set(True)
        stack.extend(o.children)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_image_format='NONE', export_materials='EXPORT', export_extras=True,
        export_texcoords=True, export_normals=True, export_tangents=False,
        export_vertex_color='NONE', export_attributes=False,
        export_animations=False, export_cameras=False, export_lights=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )


def main():
    o = args()
    specs = json.load(open(os.path.join(HERE, 'specs.json')))
    pal = specs.pop('_palettes')
    if o['textures']:
        reset()
        textures.build(TEX)
    builders = {}
    for f, mod in (('covenant', covenant), ('khar', khar)):
        for role, fn in mod.BUILDERS.items():
            builders[f'{f}_{role}'] = fn
    keys = [k for k in specs if k in builders and (not o['only'] or k in o['only'])]
    os.makedirs(OUT, exist_ok=True)
    stats_path = os.path.join(OUT, 'stats.json')
    stats = json.load(open(stats_path)) if os.path.exists(stats_path) else {}
    for key in keys:
        t0 = time.time()
        reset()
        spec = specs[key]
        f = spec['faction']
        tset = 'cov' if f == 'covenant' else 'khar'
        tex = {k: os.path.join(TEX, f'{tset}_{k}.jpg') for k in ('albedo', 'normal', 'orm')}
        mats = shipkit.make_materials(f, {k: v for k, v in pal[f].items() if isinstance(v, int)}, tex)
        ship = shipkit.Ship(key, spec, mats, seed=zlib.crc32(key.encode()) & 0xffff)
        opts = builders[key](ship) or {}
        root, tris = ship.finalize(opts.get('uv_tile', 4.0))
        path = os.path.join(OUT, f'{key}.glb')
        export(root, path)
        size = os.path.getsize(path)
        budget = BUDGET[spec['role']]
        stats[key] = {'triangles': tris, 'budget': budget, 'bytes': size}
        flag = 'OK' if tris <= budget else 'OVER BUDGET'
        print(f'[models] {key}: {tris} tris (budget {budget}, {flag}), {size / 1024:.0f} KiB, {time.time() - t0:.1f}s')
        if os.environ.get('TRIS_DEBUG'):
            print('  groups:', ship.group_tris)
            for k, v in sorted(ship.part_tris.items(), key=lambda kv: -kv[1])[:25]:
                print(f'   {v:6d} {k}')
        if o['blend']:
            os.makedirs(o['blend'], exist_ok=True)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.join(o['blend'], f'{key}.blend'))
        if o['preview']:
            import preview
            preview.sheet(root, spec, os.path.join(o['preview'], f'{key}.png'))
    stats = {k: stats[k] for k in sorted(stats) if os.path.exists(os.path.join(OUT, f'{k}.glb'))}
    manifest = {
        'models': list(stats),
        'textures': {f: {k: f'tex/{t}_{k}.jpg' for k in ('albedo', 'normal', 'orm')} for f, t in (('covenant', 'cov'), ('khar', 'khar'))},
    }
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    json.dump(stats, open(stats_path, 'w'), indent=1)
    total = sum(v['bytes'] for v in stats.values())
    total += sum(os.path.getsize(os.path.join(TEX, n)) for n in os.listdir(TEX))
    print(f'[models] total download (GLBs + shared textures): {total / 1024 / 1024:.2f} MiB')


main()
