import numpy as np


def _unit(p):
    return p / np.linalg.norm(p)


def _frame(axis, across):
    axis = _unit(axis)
    normal = _unit(np.cross(axis, across))
    return np.column_stack((axis, np.cross(normal, axis), normal))


def _smooth(t):
    t = np.clip(t, 0., 1.)
    return t*t*(3.-2.*t)


def arms(model, v, j, body):
    """Pose only the body mesh in cm. The input helper joints stay in bind space."""
    out = v.copy()
    ids = np.unique([i for f in body for i in f])
    for side, sign in [('l', 1), ('r', -1)]:
        flip = np.array([sign, 1., 1.])
        def joint(key):
            return j['joint-' + side + '-' + key] * flip
        shoulder, elbow, wrist = [joint(k) for k in ('shoulder', 'elbow', 'hand')]
        # In the bind pose, part of the hip overlaps the hand in height.
        # Require an extra lateral clearance there so only the arm moves.
        x, y = v[ids, 0]*sign, v[ids, 1]
        active = ids[(x > shoulder[0]-1.5) & (y > wrist[1]-18) &
                     ((y > shoulder[1]-19) | (x > shoulder[0]+8)) &
                     (y < shoulder[1]+10)]
        pts = v[active] * flip
        upper, lower = elbow-shoulder, wrist-elbow
        # Preserve both bone lengths. The elbow sits slightly behind the
        # shoulder. The forearm inclines forward and clears the shorts.
        elbow_delta = np.array([7.4, 0., -1.24])
        elbow_delta[1] = -np.sqrt(upper @ upper - elbow_delta @ elbow_delta)
        rest = shoulder + elbow_delta
        forearm = _unit(np.array([.07 if model else .02, -1., .18]))
        palm = _unit(np.array([-.023, -1., .082]))
        # Use knuckles for the radial direction, so the original finger
        # articulation survives the rotation of the whole hand.
        across = joint('finger-2-1') - joint('finger-5-1')
        middle = (joint('finger-3-1')+joint('finger-4-1'))*.5-wrist
        front = np.array([.09, 0., 1.])
        a = _frame(elbow_delta, [0.,0.,1.]) @ _frame(upper, [0.,0.,1.]).T
        b = _frame(forearm, front) @ _frame(lower, across).T
        c = _frame(palm, front) @ _frame(middle, across).T
        p = (pts-shoulder) @ a.T + shoulder
        q = (pts-elbow) @ b.T + rest
        r = (pts-wrist) @ c.T + rest + np.linalg.norm(lower)*forearm
        # Blend only near joint pivots. The elbow plane bisects both
        # bone directions and the clavicle remains fixed.
        bend = _smooth(.5 + (pts-elbow) @ _unit(_unit(upper)+_unit(lower))/11.)[:,None]
        hand = _smooth(.5 + (pts-wrist) @ _unit(lower)/6.)[:,None]
        posed = p + (q-p)*bend + (r-q)*hand
        x = pts[:,0] - shoulder[0]
        influence = _smooth((x+1.5)/8.) * _smooth((shoulder[1]+9.-pts[:,1])/10.)
        out[active] = (pts+(posed-pts)*influence[:,None])*flip
    return out
