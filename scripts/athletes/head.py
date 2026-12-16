"""Fit the Studio hair, earrings and visor to the new skull."""

import numpy as np


def rounded(values, decimals):
    # Preserve the original Wavefront export precision before quantisation.
    return np.char.mod(f"%.{decimals}f", values).astype(float)


def fit(model, vertices, triangles, palette):
    # The gallery cut already matches the CC0 head in bind space.
    # Eyewear starts at the wrap lens. Hoops belong to the face.
    v, faces = vertices, triangles
    tag = v[:, 11].astype(int)
    if not np.isin(tag % 16, (0, 5, 6, 7, 11)).all():
        raise ValueError("Unexpected gallery accessory material")
    visor = np.arange(len(v)) >= np.flatnonzero(tag == 37).min()
    normals = v[:, 3:6].copy()
    normals[np.linalg.norm(normals, axis=1) < .7] = [0, 1, 0]

    # Resolve palette references and the same hair highlights as Studio.
    colors = v[:, 6:9].copy()
    dyed = colors[:, 0] < 0
    colors[dyed] = palette[(-colors[dyed, 0]).astype(int)-1]
    strands = v[:, 6] == -4
    dye = colors[strands]
    colors[strands] += v[strands, 7, None]*(1.01*dye*(1-dye) + [.09, .034, .009])

    result = np.zeros((len(v), 12))
    result[:, :3] = rounded(v[:, :3], 5)
    if model:
        # Bend Zoe's lower braids toward the back of the jersey.
        tail = result[:, 2] < -8
        rise = np.clip((157-result[tail, 1])*.36, 0, 11)
        result[tail, 2] += rise * np.clip((-result[tail, 2]-8.)/15., 0, 1)
    result[:, 3:6] = rounded(normals, 6)
    result[:, 6:9] = rounded(np.clip(colors, 0, 1), 4)
    result[:, 9:11] = rounded(v[:, 9:11], 8)
    result[:, 11] = tag % 16
    return result, faces, visor[faces[:, 0]]
