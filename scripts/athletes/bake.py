"""Build the dressed Studio athletes offline, from the application root."""

import argparse
import hashlib
from pathlib import Path
import struct
import subprocess

import numpy as np

from arms import arms
from face import project
from head import fit
from kit import shoes, trim
from legs import legs
from source import load, read_source, studio


def normals(points, triangles):
    a, b, c = points[triangles].transpose(1, 0, 2)
    vectors = np.cross(b-a, c-a)
    result = np.zeros_like(points)
    for corner in triangles.T:
        np.add.at(result, corner, vectors)
    return result / np.maximum(np.linalg.norm(result, axis=1)[:, None], 1.e-8)


def triangles(quads):
    return np.asarray(quads)[:, [0, 1, 2, 2, 3, 0]].reshape(-1, 3)


def build(model, data):
    base, joints, groups = load(model, data)
    body, outer = groups["body"], groups["helper-tights"]
    points = arms(model, legs(model, base, joints), joints, body+outer)
    vertices, indices = [], []

    def add(attributes, faces):
        # Compact each surface independently, preserving its vertex order.
        used, remap = np.unique(faces, return_inverse=True)
        indices.append(remap.reshape(-1, 3) + sum(map(len, vertices)))
        vertices.append(attributes[used])

    # Keep the skin visible at neck, arms and legs. Compute normals before
    # cropping to avoid seams at the fabric edges.
    scale = (1., 170/180)[model]
    visible = body + groups["helper-l-eye"] + groups["helper-r-eye"]
    skin = triangles(visible)
    layer = project(model, base, joints, visible)
    attrs = np.zeros((len(points), 12))
    attrs[:, :3] = points
    attrs[:, 3:6] = normals(points, skin)
    attrs[:, 6] = model
    attrs[:, 7] = layer[:, 2]
    attrs[:, 9:11] = layer[:, :2] * .625 + [.1875, .3125]
    attrs[:, 11] = 13
    x, y, _ = base[skin].mean(1).T / scale
    x = abs(x)
    keep = ((y > 145) & (x < 15)) | ((x > 24) & (y > 88) & (y < 137)) | ((y < 74) & (y > 5))
    add(attrs, skin[keep])

    # Material 12 uses bind-pose coordinates for its procedural kit design.
    cloth = np.zeros_like(attrs)
    faces = triangles(outer)
    cloth[:, :3] = points
    cloth[:, 3:6] = normals(points, faces)
    x, y, z = (base/scale).T
    x = abs(x)
    neckline = 152.6 - 4.7*np.clip((z-2.)/6., 0, 1) + .073*np.minimum(49, x*x)
    sleeve = np.maximum(20.-x, (y-131.4)-.77*(x-28.))
    # A wide quadriceps can cross the lateral sleeve cut. Below the waist
    # use only the shorts hem and exclude the outstretched hand helpers.
    sleeve = np.where((y < 105) & (x < 28), 50., sleeve)
    distance = np.minimum(np.minimum(y-69.4, neckline-y), sleeve)
    cloth[:, :3] += cloth[:, 3:6] * (.4 + .32*np.exp(-((y-140.)/5)**2))[:, None]
    cloth[:, 1] += np.clip(105-y, 0, 1)*np.sin(x*.76+z*.3)*.08
    cloth[:, 6:9] = np.column_stack((x, y, z))
    cloth[:, 9] = distance
    cloth[:, 10] = model
    cloth[:, 11] = 12
    add(*trim(cloth, faces, distance))

    head, facets, palette, shoe, outsole = studio(model)
    fitted, faces, visor = fit(model, head, facets, palette)
    add(fitted, faces)
    add(*shoes(model, shoe, outsole))

    # Draw or hide the entire optical assembly by skipping the index prefix.
    skin, kit, hair, feet = indices
    faces = np.vstack((hair[visor], skin, kit, hair[~visor], feet))
    return pack(np.vstack(vertices).astype("<f4"), faces, hair[visor].size)


def pack(points, faces, optics):
    """RNH1 header, signed fixed-point attributes and unsigned triangle indices."""
    if len(points) > 65535 or faces.min() < 0 or faces.max() >= len(points):
        raise ValueError("Invalid 16-bit mesh index")
    if not optics or not np.isin(points[faces[:optics//3], 11], (5, 6)).all():
        raise ValueError("Missing or invalid visor prefix")
    scales = np.array([128]*3 + [30000]*3 + [4096]*3 + [30000, 30000, 1])
    values = points * scales
    kit = points[:, 11] == 12
    values[kit, 6:10] = points[kit, 6:10] * 128
    values = np.rint(values)
    if not np.isfinite(values).all() or values.min() < -32768 or values.max() > 32767:
        raise ValueError("Invalid 16-bit vertex attribute")
    header = struct.pack("<4sIII", b"RNH1", len(points), faces.size, optics)
    return header + values.astype("<i2").tobytes() + faces.astype("<u2").tobytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="directory with exactly the seven verified CC0 files")
    parser.add_argument("output", type=Path, help="new directory outside the application")
    args = parser.parse_args()
    if not Path("src/street/motion/studio/mesh.ts").is_file():
        parser.error("Run from the application root")
    if np.__version__.split(".")[0] != "2":
        parser.error("NumPy 2.x is required")
    try:
        source, output = args.source.resolve(), args.output.resolve()
        if output.is_relative_to(Path.cwd()) or output.is_relative_to(source):
            parser.error("Output must be outside the application and source directories")
        if output.exists() or args.output.is_symlink():
            parser.error("Output must be a new directory")
        data = read_source(source)
        files = {name: build(m, data) for m, name in enumerate(("zak.bin", "zoe.bin"))}
        output.mkdir()
        for name, content in files.items():
            with (output / name).open("xb") as handle:
                handle.write(content)
            print(hashlib.sha256(content).hexdigest(), name)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
