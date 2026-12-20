"""Cycles preview sheet: 3/4 front, side, top and a close-up, composed into one PNG."""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

W, H = 640, 480


def _bounds(root):
    lo = Vector((1e9, 1e9, 1e9))
    hi = -lo
    stack = [root]
    while stack:
        o = stack.pop()
        stack.extend(o.children)
        if o.type == 'MESH':
            for c in o.bound_box:
                p = o.matrix_world @ Vector(c)
                lo = Vector(map(min, lo, p))
                hi = Vector(map(max, hi, p))
    return lo, hi


def _look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def _setup(scene):
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.render.resolution_x = W
    scene.render.resolution_y = H
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.image_settings.file_format = 'PNG'
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes['Background']
    grad = nt.nodes.new('ShaderNodeTexGradient')
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mapn = nt.nodes.new('ShaderNodeMapping')
    mapn.inputs['Rotation'].default_value = (0, -math.pi / 2, 0)
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.004, 0.005, 0.008, 1)
    ramp.color_ramp.elements[1].color = (0.05, 0.07, 0.12, 1)
    nt.links.new(coord.outputs['Generated'], mapn.inputs['Vector'])
    nt.links.new(mapn.outputs['Vector'], grad.inputs['Vector'])
    nt.links.new(grad.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.5
    sun.data.color = (1.0, 0.95, 0.88)
    sun.data.angle = math.radians(1.5)
    sun.rotation_euler = (math.radians(50), math.radians(-25), math.radians(120))
    scene.collection.objects.link(sun)
    rim = bpy.data.objects.new('rim', bpy.data.lights.new('rim', 'SUN'))
    rim.data.energy = 1.2
    rim.data.color = (0.55, 0.7, 1.0)
    rim.rotation_euler = (math.radians(-60), math.radians(10), math.radians(-60))
    scene.collection.objects.link(rim)


def sheet(root, spec, path):
    scene = bpy.context.scene
    _setup(scene)
    lo, hi = _bounds(root)
    c = (lo + hi) / 2
    size = hi - lo
    L = max(size.x, size.y)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    shots = []
    # 1. three-quarter front, from above starboard bow (starboard = -Y)
    shots.append(('persp', c + Vector((L * 0.62, -L * 0.62, L * 0.4)), c, 34))
    # 2. side elevation from starboard (orthographic)
    shots.append(('ortho', c + Vector((0, -L * 3, 0)), c, max(size.x, size.z * W / H) * 1.08))
    # 3. top plan (orthographic)
    shots.append(('ortho', c + Vector((0, 0, L * 3)), c, max(size.x, size.y * W / H) * 1.08))
    # 4. close-up on the forward weapons / command area, low angle from port quarter
    hps = spec['hardpoints']
    if hps:
        t = Vector((hps[0]['offset'][0] * 0.55, 0, c.z + size.z * 0.25))
    else:
        t = Vector((c.x + size.x * 0.15, 0, c.z))
    shots.append(('persp', t + Vector((-L * 0.3, L * 0.38, L * 0.12)), t, 35))
    tiles = []
    base = os.path.splitext(path)[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for i, (kind, pos, tgt, p) in enumerate(shots):
        cam.location = pos
        if kind == 'ortho':
            cam.data.type = 'ORTHO'
            cam.data.ortho_scale = p
        else:
            cam.data.type = 'PERSP'
            cam.data.lens = p
        cam.data.clip_end = L * 20
        if i == 2:
            cam.rotation_euler = (0, 0, 0)  # bow to the right
        else:
            _look_at(cam, tgt)
        f = f'{base}_{i}.png'
        scene.render.filepath = f
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(f)
        a = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
        tiles.append(a)
        bpy.data.images.remove(img)
        os.remove(f)
    top = np.concatenate([tiles[2], tiles[3]], 1)  # blender rows are bottom-up
    bot = np.concatenate([tiles[0], tiles[1]], 1)
    full = np.concatenate([top, bot], 0)
    # thin separators
    full[H - 1:H + 1, :, :3] = 0.25
    full[:, W - 1:W + 1, :3] = 0.25
    out = bpy.data.images.new('sheet', W * 2, H * 2, alpha=False)
    out.pixels.foreach_set(full.ravel())
    out.filepath_raw = path
    out.file_format = 'PNG'
    out.save()
    print('[preview]', path)
