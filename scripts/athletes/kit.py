"""Fit the outer layer, shoes and socks to the athletes."""

import numpy as np


def trim(points, faces, distance):
    """Clip the shirt, sleeve and shorts hems, sharing cut vertices on edges."""
    vertices, triangles, edges = list(points), [], {}

    def intersection(a, b):
        key = tuple(sorted((a, b)))
        if key not in edges:
            edges[key] = len(vertices)
            edge = points[b] - points[a]
            vertices.append(points[a] + edge * distance[a] / (distance[a] - distance[b]))
        return edges[key]

    for face in faces:
        polygon = []
        for a, b in zip(face, (face[1], face[2], face[0])):
            if distance[a] > 0:
                polygon.append(a)
            if (distance[a] > 0) != (distance[b] > 0):
                polygon.append(intersection(a, b))
        for k in range(1, len(polygon)-1):
            triangles.append([polygon[0], polygon[k], polygon[k+1]])
    return np.array(vertices), np.array(triangles)


def _sock(model):
    # Return the knit inside the lower leg; the top roll has no exposed edge.
    rings = [(14.12,2.,2.8), (14.,3.36,4.56), (13.82,3.42,4.64),
             (13.36,3.4,4.62), (13.18,3.31,4.55), (12.64,3.32,4.57),
             (12.,3.32,4.61), (10.,3.45,4.98), (8.,3.7,5.36)]
    sides = 24
    angle = np.arange(sides)*2*np.pi/sides
    p = np.zeros((len(rings), sides, 12), dtype=np.float32)
    f = []
    for i, (y, w, d) in enumerate(rings):
        p[i,:,0] = .47 + w*(.94 if model else 1.)*np.sin(angle)
        p[i,:,1] = y
        p[i,:,2] = -.22 + d*(.91 if model else 1.)*np.cos(angle)
        p[i,:,6:9] = [-2.,0.,0.] if i in (3,4) else [.89,.93,.99]
        p[i,:,9] = angle/(2*np.pi)
        p[i,:,10] = i/(len(rings)-1)
        if i:
            for k in range(sides):
                a = i*sides+k
                b = i*sides+(k+1)%sides
                f += [[a-sides,a,b-sides],[b-sides,a,b]]
    xyz = p[:,:,:3]
    n = np.cross(np.gradient(xyz,axis=0), np.roll(xyz,-1,axis=1)-np.roll(xyz,1,axis=1))
    p[:,:,3:6] = n/np.linalg.norm(n, axis=2, keepdims=True)
    return p.reshape(-1,12), np.asarray(f, dtype=np.uint16)


def shoes(model, sample, triangles):
    """Return the pair in Studio vertex format, triangle indices zero-based."""
    shoe = sample.copy()
    # High-top collar folds down below the sock cuff, keeping the outsole flat.
    scale = [.92,.9,.865] if model else [1.01,1.02,1.025]
    shoe[:,:3] *= scale
    shoe[:,3:6] /= scale
    if model:
        high = shoe[:,1] > 9.65
        shoe[high,1] = 9.65 + (shoe[high,1]-9.65)*.525
        shoe[high,4] /= .525
    shoe[:,3:6] /= np.linalg.norm(shoe[:,3:6],axis=1,keepdims=True)
    shoe[:,0] += .44
    shoe[:,1] -= shoe[:,1].min()
    shoe[:,2] += .44 if model else .53
    sock, cuff = _sock(model)
    left = np.vstack([shoe, sock])
    faces = np.vstack([triangles, cuff+len(shoe)])
    pair = []
    for s in (1,-1):
        foot = left.copy()
        c, t = np.cos(np.deg2rad(s*6.)), np.sin(np.deg2rad(s*6.))
        r = np.array([[s*c,0.,-s*t],[0.,1.,0.],[t,0.,c]])
        foot[:,:3] = foot[:,:3] @ r + [s*(11.4 if model else 13.), 0.,
                                    (3.14998365 if model else 1.90971567)-s*2.2]
        foot[:,3:6] = foot[:,3:6] @ r
        pair.append(foot)
    return np.vstack(pair), np.vstack([faces,faces[:,[0,2,1]]+len(left)])
