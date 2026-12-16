"""Fit the Studio hair, earrings and visor to the new skull."""

import numpy as np


def rounded(values, decimals):
    # Preserve the original Wavefront export precision before quantisation.
    return np.char.mod(f"%.{decimals}f", values).astype(float)


def fit(model, vertices, triangles, palette):
    # Retain hair, hoops and eyewear. Face and ears come from the CC0 model.
    tag = vertices[:, 11].astype(int)
    keep = (tag != 33) & (tag != 40)
    if not np.array_equal(keep[triangles].all(1), keep[triangles].any(1)):
        raise ValueError("Unexpected triangle across Studio face materials")
    faces = keep.cumsum()[triangles[keep[triangles].all(1)]] - 1
    index = np.flatnonzero(keep)
    v, tag = vertices[keep], tag[keep]
    x, y, z = v[:, :3].T
    # Hoops precede the first strand. Eyewear starts at the wrap lens.
    visor = index >= np.min(index[tag == 37])
    hoop = index < np.min(index[tag == 39]) if model else np.zeros(len(v), bool)
    hair = ~(visor | hoop)

    hair_scale = [.91 if model else .89, .90, .95 if model else .983]
    visor_scale = [.94 if model else .937, .96, .947]
    xyz = v[:, :3].copy()
    xyz[hair] = v[hair, :3]*hair_scale + [0, 18.2-10*model, 6.26-1.1*model]
    xyz[visor] = v[visor, :3]*visor_scale + [0, 8.8-10*model, 5.93-1.33*model]
    xyz[visor, 1] += .082*(7-z[visor]) + .69
    xyz[visor, 2] += .55*np.exp(-((x[visor]/4)**2))
    xyz[visor, 1] += .23

    # Adjust roots and forehead spikes while keeping the hanging braids free.
    crown = hair & (tag < 48)
    envelope = np.exp(-((y-177)/6.5)**2)
    xyz[crown, 1] += envelope[crown]*1.39
    xyz[crown, 2] += envelope[crown]*(.41 if model else .87)*np.clip(z[crown]*.35, -.36, 1)
    xyz[crown, 0] *= 1 + .068*envelope[crown]
    front = crown & (z > 4) & (x > 7)
    xyz[front, 0] += np.clip((174-y[front])/5, 0, 1)*1.42
    xyz[front, 2] += np.clip((173-y[front])/5, 0, 1)*1.32

    normals = v[:, 3:6].copy()
    normals[hair] /= hair_scale
    normals[visor] /= visor_scale
    if model:
        # Compact the hoops and turn them away from the jaw.
        sign = np.sign(x[hoop])
        base = np.abs(x[hoop]) - 8.09
        c, s = .775, .632
        xyz[hoop, 0] = sign*(7.93 + .83*(c*base + s*(z[hoop]-.49)))
        xyz[hoop, 2] = 4.19 + .85*(c*(z[hoop]-.49) - s*base)
        xyz[hoop, 1] = 154.36 + .86*(y[hoop]-161.97)
        normals[hoop] /= [.83, .86, .85]
        nx, _, nz = normals[hoop].T
        normals[hoop, 0] = c*nx + s*nz*sign
        normals[hoop, 2] = c*nz - s*nx*sign
    else:
        weight = np.exp(-((y-173.5)/1.65)**2)*np.clip(z/6, 0, 1)
        xyz[crown, 2] -= .31*weight[crown]
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1.e-8)
    normals[np.linalg.norm(normals, axis=1) < .7] = [0, 1, 0]

    # Resolve palette references and the same hair highlights as Studio.
    colors = v[:, 6:9].copy()
    dyed = colors[:, 0] < 0
    colors[dyed] = palette[(-colors[dyed, 0]).astype(int)-1]
    strands = v[:, 6] == -4
    dye = colors[strands]
    colors[strands] += v[strands, 7, None]*(1.01*dye*(1-dye) + [.09, .034, .009])
    colors[tag == 37] = [.986, .106, .805] if model else [.012, .514, .996]

    result = np.zeros((len(v), 12))
    result[:, :3] = rounded(xyz, 5)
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
