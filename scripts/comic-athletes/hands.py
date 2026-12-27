"""Relax the spread fingers before shoulder adduction. Y up, lengths in mm."""
import numpy as np


def relax(m, v, f):
    # Original Blender Studio landmarks, pinky through index, in one hand's
    # local half-space. The thumb stays opposed. Proximal and distal bends
    # are composed from the tip back up so each pivot is in bind space.
    hand = (np.abs(v[:, 0]) > .30) & (v[:, 1] > .65) & (v[:, 1] < .81)
    side = np.sign(v[hand, 0])
    p = v[hand] * 1000.
    p[:, 0] *= side
    _, y, z = p.T
    base = np.array([
        [[413, 780, 65], [423, 781, 93], [424, 782, 118], [417, 788, 142]],
        [[389, 764, 24], [399, 765, 49], [403, 766, 77], [398, 772, 106]],
    ][m])
    tips = np.array([
        [[425, 723, 62], [426, 715, 112], [432, 721, 143], [419, 743, 167]],
        [[403, 710, 26], [410, 700, 71], [417, 703, 103], [407, 724, 132]],
    ][m])
    # Follow the web spaces as they fan apart. Feather the boundaries
    # in the palm so neighboring knuckles remain joined.
    def smooth(t):
        t = np.clip(t, 0., 1.)
        return t*t*(3.-2.*t)

    gaps = .5*(base[1:] + base[:-1])
    edge = gaps[:, 2] + (gaps[:, 1]-y[:, None])*np.array([.11, .36, .48])
    blend = smooth(.5+(z[:, None]-edge)/10.)
    weights = -np.diff(np.c_[np.ones(len(p)), blend, np.zeros(len(p))], axis=1)
    moved = p.copy()
    for i, (root, tip) in enumerate(zip(base, tips)):
        q = p.copy()
        for t, degrees, span in ((.75, [12, 10, 8, 7], 13),
                                 (.46, [22, 19, 16, 13], 16),
                                 (0., [11, 10, 9, 7], 22)):
            pivot = root + (tip-root)*t
            w = smooth(.5+(pivot[1]-y)/span)
            a = np.deg2rad(degrees[i])*w
            c, s = np.cos(a), np.sin(a)
            dx, dy, dz = (q-pivot).T
            q[:, 0] = pivot[0]+c*dx+s*dy
            q[:, 1] = pivot[1]+c*dy-s*dx
            if t == 0.:
                b = np.deg2rad([16, 4, -5, -12][i])*w
                dy = q[:, 1]-pivot[1]
                q[:, 1] = pivot[1]+np.cos(b)*dy+np.sin(b)*dz
                q[:, 2] = pivot[2]+np.cos(b)*dz-np.sin(b)*dy
        moved += weights[:, i, None]*(q-p)
    moved[:, 0] *= side
    v[hand] = moved*.001
