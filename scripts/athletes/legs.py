"""A mild staggered stance for the two MakeHuman samples, in centimetres."""
import numpy as np


def _unit(v):
    return v / np.linalg.norm(v)


def _s(x):
    t = np.clip(x, 0., 1.)
    return (3. - 2.*t)*t*t


def _turn(a, b):
    a, b = _unit(a), _unit(b)
    x, y, z = np.cross(a, b)
    m = np.array([[0., -z, y], [z, 0., -x], [-y, x, 0.]])
    return np.eye(3) + m + m @ m / (1. + a @ b)


def stance(model, j, side):
    """Return hip, knee, ankle and additional yaw in radians. Left is +X."""
    s = 1 if side == 'l' else -1
    joint = lambda name: j['joint-' + side + '-' + name]
    h, k, a = map(joint, ('upper-leg', 'knee', 'ankle'))
    target = np.array([s*(13., 11.4)[model], a[1], a[2] - s*2.2])
    axis = _unit(target - h)
    d = np.linalg.norm(target - h)
    femur2 = (k-h) @ (k-h)
    tibia2 = (a-k) @ (a-k)
    t = (d*d + femur2 - tibia2)/(2*d)
    forward = _unit(np.array([0., 0., 1.]) - axis*axis[2])
    bend = h + t*axis + np.sqrt(max(0., femur2 - t*t))*forward
    toe = joint('foot-2') - a
    angle = np.deg2rad(s*6.) - np.arctan2(toe[0], toe[2])
    return h, bend, target, angle


def legs(model, v, j):
    """Preserve the input, face order and all vertices at or above the hip."""
    result = v.copy()
    for side, s in [('l', 1), ('r', -1)]:
        h, bend, target, yaw = stance(model, j, side)
        k, a = j['joint-'+side+'-knee'], j['joint-'+side+'-ankle']
        mask = (v[:, 1] < h[1]) & (v[:, 0]*s > 0.) & (v[:, 0]*s < 35.)
        p = v[mask]
        y = p[:, 1:2]
        # Feather the hip only below the pelvis and away from its centre seam.
        hip = _s((h[1]-y)/14.) * _s(np.abs(p[:, :1])/5.5)
        knee = _s((k[1]+7.-y)/14.)
        ankle = _s((a[1]+10.-y)/7.)
        thigh = h + (p-h) @ _turn(k-h, bend-h).T
        shin = bend + (p-k) @ _turn(a-k, target-bend).T
        c, u = np.cos(yaw), np.sin(yaw)
        foot = target + (p-a) @ np.array([[c, 0., -u], [0., 1., 0.], [u, 0., c]])
        q = thigh + knee*(shin-thigh)
        q += ankle*(foot-q)
        result[mask] = p + hip*(q-p)
    return result
