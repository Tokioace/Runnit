"""Bake the start and running hand corrections offline from the two RCB2 assets.

Run python3 -B scripts/comic-athletes/support.py NEW_OUTPUT_DIRECTORY
with Node 24, NumPy 2.3.5 and SciPy 1.17.0. No Blender or GLB inputs are needed.
The output contains six signed bytes per selected vertex, in RCB2 vertex order.
The first three give bind-space displacement in 0.2 mm units for support
and 0.25 mm for running. The last three give the corrected normal scaled
by 127. There is no file header.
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
from scipy.spatial.transform import Rotation


def export(name):
    """Use the app's model decoder, weight assignment and set pose."""
    script = Path(__file__).with_name('export-support.mjs')
    data = json.loads(subprocess.check_output(['node', str(script), name]))
    vertices = np.frombuffer(b64decode(data['vertices']), dtype='u1').reshape(-1, 14)
    triangles = np.frombuffer(b64decode(data['indices']), dtype=np.uint32).reshape(-1, 3)
    return vertices, triangles, [np.array(hand) for hand in data['hands']]


def support_targets(rest, posed, digits, zoe):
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


def forearm_frame(zoe):
    """Align the bind forearm to the downward axis through the wrist."""
    wrist = np.array([231, 849, 23] if zoe else [274, 841, 69])
    elbow = np.array([211, 1035, -33] if zoe else [256, 1032, -11])
    x, y, z = wrist - elbow
    pitch = Rotation.from_euler('x', np.arctan2(z, np.hypot(x, y)))
    roll = Rotation.from_euler('z', -np.arctan2(x, -y))
    return wrist, pitch.as_matrix() @ roll.as_matrix()


def finger_guides(zoe):
    # Centres at the four fingertips, from little finger to index finger.
    widths = [-20, -2, 14, 30] if zoe else [-39, -19, 0, 19]
    lengths = [140, 163, 172, 164] if zoe else [148, 173, 181, 172]
    return enumerate(zip(widths, lengths), start=1)


def round_pads(result, digits, zoe):
    """Preserve the taper and round the distal pads in the forearm frame."""
    for digit, (width, length) in finger_guides(zoe):
        radius = (6.5 if zoe else 7.5) - (1 if digit == 1 else 0)
        group = np.where(digits == digit)[0]
        pad = result[group]
        depth = pad[:, 1] + length
        # Blend the final centimetre into a round cap without moving the joints.
        centre = np.array([11, radius-length, width])
        v = pad - centre
        v[:, 1] = np.minimum(0, v[:, 1])
        r = np.maximum(1, np.linalg.norm(v, axis=1))
        blend = np.clip((32-depth)/18, 0, 1)
        blend = blend*blend*(3-2*blend)
        result[group] += (.84 * blend * (radius/r-1))[:, None] * v


def soften_knuckles(result, zoe):
    # Carry the slope of the index finger through the thumb web.
    _, y, z = result.T
    depth = np.exp(-((y + 97)/41)**2)
    edge = np.clip((z - (16 if zoe else 2))/18., 0., 1.)
    web = np.clip(((69 if zoe else 57) - z)/27., 0., 1.)
    result[:, 2] -= 6.2 * depth * edge * web


def align_index(result, zoe):
    """Align the index along a single tapered axis, including the web.

    The skin over the proximal phalanx also belongs to the thumb and palm
    joints. Match both contour edges across the full span in millimetres.
    """
    _, y, z = result.T
    reach = -y
    base = 99 if zoe else 109
    # Stations measured from the wrist along the forearm axis.
    if zoe:
        stations = [85, 101, 108, 115, 124, 131, 140, 151, 158]
        outer = [43, 44, 44, 41, 36, 33, 34, 35, 35]
        inner = [23, 23, 23, 23, 22, 22, 22, 23, 23]
        centre = 31.1
    else:
        stations = [94, 108, 116, 124, 131, 139, 149, 159, 166]
        outer = [33, 35, 35, 33, 30, 26, 25, 25, 25]
        inner = [10, 10, 10, 11, 10, 10, 10, 11, 11]
        centre = 19.65
    lo = np.interp(reach, stations, inner)
    hi = np.interp(reach, stations, outer)
    across = np.clip((z-lo)/(hi-lo), 0, 1)
    width = (8.5 if zoe else 10) - .026*(reach-base)
    fade = np.clip((reach-base+37)/37, 0, 1)
    fade *= np.clip((z-lo+4)/4, 0, 1) * np.clip((hi+22-z)/22, 0, 1)
    fade = fade*fade*(3-2*fade)
    result[:, 2] += fade*(centre + (2*across-1)*width - (lo + (hi-lo)*across))
    # Align the dorsal contour in the perpendicular view as well.
    profile = np.interp(reach, stations, [16, 17, 17, 16, 15, 14, 12, 10, 10]
                        if zoe else [18, 19, 19, 18, 16, 15, 13, 11, 10])
    result[:, 0] += fade*(16.5 - .112*(reach-base) - profile)


def run_targets(rest, posed, digits, blend, zoe):
    """Guide the open fingers in 10 mm slices without flattening each pad."""
    anchors = posed.copy()
    strength = np.full(len(rest), .035)
    strength[rest[:, 1] >= 855] = 200
    for digit, (width, length) in finger_guides(zoe):
        group = np.where(digits == digit)[0]
        strength[group] = .015
        y = posed[group, 1]
        for layer in range(7):
            low = -length + 10*layer
            band = group[(y >= low) & (y < low + 10)]
            if not len(band):
                continue
            center = np.mean(posed[band], axis=0)
            anchors[band, 0] += 13 - 1.2*max(0, 2-layer) - center[0]
            anchors[band, 2] += width - center[2]
            strength[band] = .12
        tip = group[np.argmin(y)]
        anchors[tip] = [9, -length, width]
        strength[tip] = 8

    thumb = np.where((blend > .84) & (digits == 5))[0]
    tip = thumb[np.argmin(posed[thumb, 1])]
    anchors[tip] = [-8, -99, 72] if zoe else [-8, -109, 61]
    strength[tip] = 3
    return anchors, strength


def solve(hand, triangles, side, zoe, running):
    """Fit one connected hand using 52 as-rigid-as-possible iterations."""
    # Reflect both hands into the same local frame. Work in millimetres.
    ids = hand[:, 0].astype(int)
    rest = hand[:, 1:4] * 1000
    sign = 2*side - 1
    rest[:, 0] *= sign
    secondary = hand[:, 17]
    digits = np.where(secondary >= 13, secondary - (13 if side else 19), 0)
    if running:
        wrist, frame = forearm_frame(zoe)
        posed = (rest - wrist) @ frame.T
        anchors, strength = run_targets(rest, posed, digits, hand[:, 18], zoe)
    else:
        posed = hand[:, 4:7] * 1000
        posed[:, 0] *= sign
        posed -= np.array([200, 0, 437] if zoe else [239, 0, 448])
        anchors, strength = support_targets(rest, posed, digits, zoe)
    border = rest[:, 1] >= (861 if running else 918)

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
        if not running:
            result[result[:, 1] < .26, 1] = .26
        result[border] = posed[border]

    if running:
        round_pads(result, digits, zoe)
        soften_knuckles(result, zoe)
        align_index(result, zoe)
    diff = result - posed
    if running:
        delta = diff @ frame
        delta[:, 0] *= sign
        return ids, delta
    diff[:, 0] *= sign
    basis = hand[:, 7:16].reshape(-1, 3, 3)
    return ids, (basis @ diff[:, :, None])[:, :, 0]


def bake(name, directory, vertices, triangles, hands, running):
    n = len(vertices)
    rest = vertices[:, :6].view('<i2') / 14.5
    delta = np.zeros((n, 3))
    for side, hand in enumerate(hands):
        ids, correction = solve(hand, triangles, side, name == 'zoe', running)
        delta[ids] = correction

    # One quantisation step separates the opposing surfaces in Zoe's
    # finger webs. Apply before recomputing normals on the final mesh.
    if name == 'zoe':
        if running:
            delta[40178, 0] += .25
            delta[49583, 0] -= .25
        else:
            delta[55534, 1] += .2

    # Normals must match the quantised surface the replay will actually use.
    scale = 4 if running else 5
    delta = np.round(delta * scale) / scale
    posed = rest.copy()
    rig = np.tile(np.eye(3), (n, 1, 1))
    chosen = []
    for hand in hands:
        ids = hand[:, 0].astype(int)
        if running:
            # Running normals are computed on the corrected bind surface.
            posed[ids] = rest[ids] + delta[ids]
        else:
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

    packed = np.column_stack((delta[sel]*scale, np.rint(norm[sel]))).round()
    if not np.isfinite(packed).all() or packed.min() < -128 or packed.max() > 127:
        raise ValueError(f'{name} correction exceeds the signed byte format')
    path = directory / (name + ('-run.bin' if running else '-support.bin'))
    packed.astype('i1').tofile(path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='New directory for all four correction files')
    output = parser.parse_args().output
    if output.exists() or output.is_symlink():
        parser.error('The output directory must be new')
    with TemporaryDirectory() as temp:
        files = []
        for name in ('zak', 'zoe'):
            model = export(name)
            for running in (False, True):
                files.append(bake(name, Path(temp), *model, running=running))
        output.mkdir()
        for path in files:
            data = path.read_bytes()
            with (output / path.name).open('xb') as file:
                file.write(data)
            print(hashlib.sha256(data).hexdigest(), path.name)


if __name__ == '__main__':
    main()
