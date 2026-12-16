"""Blender 4.3: --background --factory-startup --python-exit-code 1 --python scripts/ue5/check-replay.py -- SK_Runnit_*.glb"""
from pathlib import Path
import sys

import bpy
import numpy as np


def check(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 60
    scene.render.fps_base = 1
    result = bpy.ops.import_scene.gltf(filepath=str(path.resolve()), disable_bone_shape=True)
    assert 'FINISHED' in result
    rig, = [o for o in scene.objects if o.type == 'ARMATURE']
    body, = [o for o in scene.objects if o.type == 'MESH']
    assert body.find_armature() == rig
    bones = rig.data.bones
    root, = [b for b in bones if not b.parent]
    assert root.name == 'Root' and 14 < len(bones) <= 129
    assert {'Torso', 'Head', 'FootNear', 'FootFar', 'ShinNear', 'ShinFar'} <= set(bones.keys())
    action, = list(bpy.data.actions)
    start, end = action.frame_range
    assert abs(start - round(start)) < 1e-4 and abs(end - start - 30) < 1e-4
    assert any(tuple(img.size) == (1024, 1024) for img in bpy.data.images)
    assert body.data.uv_layers and body.data.color_attributes

    # Use the imported weights to follow each shoe through support and flight.
    feet = []
    for name in ('FootNear', 'FootFar'):
        group = body.vertex_groups[name].index
        ids = [v.index for v in body.data.vertices
               if any(g.group == group and g.weight > .99 for g in v.groups)]
        assert len(ids) > 10, name
        feet.append(ids)

    contact = []
    for frame in range(31):
        scene.frame_set(round(start) + frame)
        obj = body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        vertices = obj.data.vertices
        local = np.empty((len(vertices), 3), dtype=np.float32)
        vertices.foreach_get('co', local.ravel())
        matrix = np.asarray(obj.matrix_world)
        # Blender converts the glTF Y-up animation to Z-up on import.
        world = local @ matrix[:3, :3].T + matrix[:3, 3]
        assert np.isfinite(world).all(), frame
        x, y, z = np.abs(world).max(axis=0)
        assert x < .9 and y < .5 and 1.7 < z < 2.1, (frame, x, y, z)
        floor = world[:, 2].min()
        assert -.0001 <= floor < .35, (frame, floor)
        contact.append([world[ids, 2].min() for ids in feet])
        if frame == 0:
            first = world
    seam = np.linalg.norm(world - first, axis=1).max()
    assert seam < .0001, seam
    soles = np.asarray(contact)
    assert (soles.min(axis=0) < .002).all() and (soles.max(axis=0) > .3).all()
    for side in (0, 1):
        assert ((soles[:, side] < .002) & (soles[:, 1 - side] > .1)).any(), side
    assert soles.min(axis=1).max() > .1, 'missing flight phase'
    print(f'{path.name} OK, {len(bones)} bones, {len(world)} vertices, '
          f'31 poses, min Z {soles.min():.6f} m, loop error {seam:.6f} m')


paths = sys.argv[sys.argv.index('--') + 1:]
assert paths, 'Pass one or more animated replay GLBs after --'
for filename in paths:
    check(Path(filename))
