"""Project Studio face tiles onto eye, nose and lip landmarks."""

import numpy as np


def smooth(a, b, t):
    f = np.clip((t-a)/(b-a), 0, 1)
    return f*f*(3-2*f)


def project(model, points, joints, visible):
    _, ey, ez = joints["joint-l-eye"]
    x, y, z = (points-[0, ey, ez]).T
    h = -y
    side = np.abs(x)
    eye = (.25, .05)[model]
    nose = (4.61, 3.76)[model]
    mouth = (7.31, 6.43)[model]

    # Local offsets are measured in cm, target coordinates in a 320 px tile.
    eyes_u = np.interp(side, [0, 1.7, 3.1, 4.46, 6.7], [0, 30, 62, 102, 153])
    lip_u = np.interp(side, [0, 1.37, (2.42, 2.27)[model], 3.93, 6.88], [0, 38, 65, 97, 153])
    nose_u = np.interp(side, [0, 1.28, 1.96, 4.46, 6.7], [0, 26, 42, 102, 153])
    lip = (smooth(nose-.55, mouth-.1, h) * (1-smooth(mouth+.8, mouth+3.48, h))
           * (1-smooth(2.98, 5.03, side)))
    u = eyes_u + (nose_u-eyes_u)*smooth(1., nose-.6, h)
    u += (lip_u-u)*lip
    u = 160 + np.sign(x)*u
    heights = [-5, -1.5, eye-.41, eye, eye+.36, nose-1.03, nose,
               nose+.48, mouth-.82, mouth, mouth+.84, mouth+2.89]
    rows = [0, 60, 82, 92, 102, 161, 181, 192, 211, (227, 225)[model], (256, 259)[model], 320]
    v = np.interp(h, heights, rows)
    v -= (4.8, 5.6)[model]*smooth(.66, 2.86, side)*lip
    v += np.clip((3.1-side)*3, -4, 5)*(1-smooth(.34, 1.57, abs(h-eye)))

    # Fade the transfer across the cheeks, temple and underside of the jaw.
    active = np.zeros(len(u))
    active[np.unique(visible)] = 1
    mask = smooth(0, 41, v)*(1-smooth(268, 309, v))*(1-smooth(100, 148, abs(u-160)))
    cheek = smooth(nose-.5, nose+1.15, h)
    mask *= 1 - .73*cheek*smooth(79, 121, abs(u-160))
    mask *= 1 - .35*smooth(mouth+1.15, mouth+2.5, h)
    mask *= active*smooth(-4.67, -1.93, z)
    return np.clip(np.column_stack((u/320, v/320, mask)), 0, 1).astype("float32")
