"""Bake the start-pose hand corrections offline from the two local RCB2 assets.

Run python3 -B scripts/comic-athletes/support.py NEW_OUTPUT_DIRECTORY
with Node 24, NumPy 2.3.5 and SciPy 1.17.0. No Blender or GLB inputs are needed.
The output contains six signed bytes per selected vertex, in RCB2 vertex order.
The first three give bind-space displacement in 0.2 mm units, the last three
give the corrected normal scaled by 127. There is no file header.
"""
import argparse
from base64 import b64decode
import hashlib
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import factorized


def export(name):
    """Use the app's model decoder, weight assignment and set pose."""
    script = Path(__file__).with_name('export-support.mjs')
    data = json.loads(subprocess.check_output(['node', str(script), name]))
    vertices = np.frombuffer(b64decode(data['vertices']), dtype='u1').reshape(-1, 14)
    triangles = np.frombuffer(b64decode(data['indices']), dtype=np.uint32).reshape(-1, 3)
    return vertices, triangles, [np.array(hand) for hand in data['hands']]


def targets(rest, posed, digits, zoe):
    """Soft shape constraints and fixed support points in millimetres."""
    anchors = posed.copy()
    strength = np.full(len(rest), .008)
    x, y, z = rest.T
    strength[y >= 916] = 200
    strength[y >= 922] = 10000

    # Digits 1 through 4 run from little finger to index. The knuckles
    # stay raised while each pad has a single strong ground constraint.
    for d in range(4):
        group = digits == d + 1
        along = rest[group, 1]
        low = along.min()
        h = np.clip((along - low) / (along.max() - low), 0., 1.)
        knuckle = ([78, 81, 78, 72] if zoe else [89, 92, 92, 84])[d]
        span = [43, 54, 58, 56][d] + (0 if zoe else 4)
        top = ([37, 36, 34, 30] if zoe else [42, 40, 38, 35])[d]
        anchors[group, 0] = knuckle + span * (1 - h)
        anchors[group, 1] = 6 + top * h**1.4
        anchors[group, 2] = 6 + 21*d + (1 - h)*2
        strength[group] = .02

        pad = np.where(group)[0][h < .11]
        tip = pad[np.argmin(posed[pad, 1])]
        anchors[tip] = [knuckle + span, .32, 8 + 21*d]
        strength[tip] = 18
        root = np.where(group)[0][h > .75]
        for axis, target in enumerate([knuckle, top + 5, 21*d]):
            anchors[root, axis] = posed[root, axis] + (target - np.mean(posed[root, axis]))
        strength[root] = .13

    # Keep the thumb pad connected to the web and lift the index root.
    thumb = (z > (98 if zoe else 141)) & (x < (244 if zoe else 280)) & (y > (784 if zoe else 766))
    tip = np.where(thumb)[0][np.argmin(posed[thumb, 1])]
    strength[thumb] = .023
    anchors[tip] = [-32, .22, 58]
    strength[tip] = 10
    web = (digits == 5) & ~thumb
    strength[web] = .007
    anchors[web, 1] = np.maximum(anchors[web, 1], 28)
    return anchors, strength


def solve(hand, triangles, side, zoe):
    """Fit one connected hand using 52 as-rigid-as-possible iterations."""
    # Reflect both hands into the same local frame. Work in millimetres.
    ids = hand[:, 0].astype(int)
    rest = hand[:, 1:4] * 1000
    posed = hand[:, 4:7] * 1000
    sign = 2*side - 1
    rest[:, 0] *= sign
    posed[:, 0] *= sign
    posed -= np.array([200, 0, 437] if zoe else [239, 0, 448])
    secondary = hand[:, 17]
    digits = np.where(secondary >= 13, secondary - (13 if side else 19), 0)
    anchors, strength = targets(rest, posed, digits, zoe)

    # Restrict connectivity to this hand. Visit each directed edge once.
    n = len(ids)
    local = np.full(np.max(triangles) + 1, -1)
    local[ids] = np.arange(n)
    faces = local[triangles]
    faces = faces[faces.min(axis=1) >= 0]
    edges = np.vstack([faces[:, [k, (k+1) % 3]] for k in range(3)])
    i, j = np.unique(np.vstack([edges, edges[:, ::-1]]), axis=0).T
    vectors = rest[i] - rest[j]
    lengths = np.linalg.norm(vectors, axis=1)
    weights = np.minimum(2, 5 / np.maximum(2.5, lengths))
    adjacency = coo_matrix((weights, (i, j)), shape=(n, n)).tocsr()
    laplacian = diags(adjacency.sum(axis=1).A1) - adjacency
    fit = factorized((laplacian + diags(strength)).tocsc())

    def accumulate(values):
        rows = values.reshape(len(i), -1)
        return np.column_stack([np.bincount(i, weights=v, minlength=n) for v in rows.T])

    result = posed.copy()
    for _ in range(52):
        # Fit a proper rotation at each vertex, rejecting reflections.
        weighted = weights[:, None, None] * (result[i] - result[j])[:, :, None]
        covariance = accumulate(weighted * vectors[:, None, :]).reshape(-1, 3, 3)
        left, _, right = np.linalg.svd(covariance)
        left[:, :, -1] *= np.linalg.det(left @ right)[:, None]
        rotation = left @ right

        # Reconstruct positions from rotated edges and pin the wrist border.
        rotated = ((rotation[i] + rotation[j]) * .5 @ vectors[:, :, None])[:, :, 0]
        result = fit(accumulate(weights[:, None] * rotated) + strength[:, None] * anchors)
        result[result[:, 1] < .26, 1] = .26
        result[rest[:, 1] >= 918] = posed[rest[:, 1] >= 918]

    diff = result - posed
    diff[:, 0] *= sign
    basis = hand[:, 7:16].reshape(-1, 3, 3)
    return ids, (basis @ diff[:, :, None])[:, :, 0]


def bake(name, directory):
    vertices, triangles, hands = export(name)
    n = len(vertices)
    rest = vertices[:, :6].view('<i2') / 14.5
    delta = np.zeros((n, 3))
    for side, hand in enumerate(hands):
        ids, correction = solve(hand, triangles, side, name == 'zoe')
        delta[ids] = correction

    # Normals must match the quantised surface the replay will actually use.
    delta = np.round(delta * 5) / 5
    posed = rest.copy()
    rig = np.tile(np.eye(3), (n, 1, 1))
    chosen = []
    for hand in hands:
        ids = hand[:, 0].astype(int)
        basis = hand[:, 7:16].reshape(-1, 3, 3)
        rig[ids] = basis
        posed[ids] = hand[:, 4:7]*1000 + (delta[ids, None, :] @ basis)[:, 0]
        chosen.extend(ids)

    sel = np.sort(chosen)
    faces = triangles[np.all(np.isin(triangles, sel), axis=1)]
    a, b, c = posed[faces].transpose(1, 0, 2)
    cross = np.cross(b - a, c - a)
    area = np.array([np.bincount(faces.ravel(), weights=w, minlength=n)
                     for w in np.repeat(cross, 3, axis=0).T]).T
    mapped = (rig @ area[:, :, None])[:, :, 0]
    mapped *= 127 / np.maximum(1e-6, np.linalg.norm(mapped, axis=1))[:, None]
    enabled = (rest[:, 1] < 912) & np.isin(np.arange(n), sel)
    norm = vertices[:, 6:9].view('i1').astype(float)
    norm[enabled] = mapped[enabled]

    packed = np.column_stack((delta[sel]*5, np.rint(norm[sel]))).round()
    if not np.isfinite(packed).all() or packed.min() < -128 or packed.max() > 127:
        raise ValueError(f'{name} correction exceeds the signed byte format')
    path = directory / (name + '-support.bin')
    packed.astype('i1').tofile(path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='New directory for both support files')
    output = parser.parse_args().output
    if output.exists() or output.is_symlink():
        parser.error('The output directory must be new')
    with TemporaryDirectory() as temp:
        files = [bake(name, Path(temp)) for name in ('zak', 'zoe')]
        output.mkdir()
        for path in files:
            data = path.read_bytes()
            with (output / path.name).open('xb') as file:
                file.write(data)
            print(hashlib.sha256(data).hexdigest(), path.name)


if __name__ == '__main__':
    main()
