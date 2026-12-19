"""Blender 4.3: --background --factory-startup --python-exit-code 1 --python scripts/ue5/check-creator.py -- SM_Runnit_*.glb"""
from pathlib import Path
import sys

import bpy
import numpy as np


def array(items, key, dimensions, dtype=np.float32):
    values = np.empty(len(items) * dimensions, dtype=dtype)
    items.foreach_get(key, values)
    assert np.isfinite(values).all(), key
    return values.reshape(len(items), dimensions)


def check(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    result = bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    assert 'FINISHED' in result
    body, = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    assert body.find_armature() is None
    mesh = body.data
    points = array(mesh.vertices, 'co', 3)
    assert 0 < len(points) <= 65535
    height = np.ptp(points[:, 2])
    assert 1.7 < height < 2.1 and abs(points[:, 2].min()) < .015
    assert len(mesh.uv_layers) == 1 and len(mesh.color_attributes) >= 1
    # The face inset lives in the top-left quadrant. Blender flips V.
    uv = array(mesh.uv_layers.active.data, 'uv', 2)
    face = mesh.materials['MI_Runnit_Face']
    slot = mesh.materials.find(face.name)
    assert slot >= 0
    assert len(mesh.loops) == 3 * len(mesh.polygons)
    slots = array(mesh.polygons, 'material_index', 1, np.int32).ravel()
    face_uv = uv.reshape(-1, 3, 2)[slots == slot].reshape(-1, 2)
    assert len(face_uv) and (face_uv[:, 0] < .5).all() and (face_uv[:, 1] > .5).all()
    images = [node.image for node in face.node_tree.nodes if node.type == 'TEX_IMAGE']
    image, = images
    assert tuple(image.size) == (1024, 1024)
    pixels = np.empty(1024 * 1024 * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    assert np.isfinite(pixels).all()
    # Use the actual embedded texture. A missing portrait can still leave
    # a complete, correctly skinned mesh with a flat complexion.
    inset = pixels.reshape(1024, 1024, 4)[::-1][160:480, 96:416, :3]
    for x in (98, 222):
        eye = inset[80:104, x-20:x+20]
        assert np.ptp(eye.mean(axis=2)) > .12, 'missing iris or catchlight'
    print(f'{path.name} OK, {len(points)} vertices, {len(face_uv)//3} face triangles, height {height:.3f} m')


paths = sys.argv[sys.argv.index('--') + 1:]
assert paths, 'Pass one or more static Creator GLBs after --'
for filename in paths:
    check(Path(filename))
