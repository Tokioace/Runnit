"""Original curved spikes and plaits for the two Studio models.
Working coordinates are centimetres, with the crown at Y zero.
"""
import numpy as np


def unit(v):
    return v / np.maximum(1.e-9, np.linalg.norm(v, axis=-1, keepdims=True))


def curve(points, count):
    """Sample a Catmull-Rom centreline at near-uniform distances."""
    p = np.array(points, float)
    velocity = np.gradient(p, axis=0)
    t = np.linspace(0, len(p)-1, len(p)*15)
    i = np.minimum(t.astype(int), len(p)-2)
    s = (t-i)[:, None]
    q = p[i] + (p[i+1]-p[i])*s*s*(3-2*s) + s*(1-s)*(
        (1-s)*velocity[i] - s*velocity[i+1])
    d = np.r_[0., np.linalg.norm(np.diff(q, axis=0), axis=1).cumsum()]
    return np.column_stack([np.interp(np.linspace(0, d[-1], count), d, a) for a in q.T])


def basis(p):
    t = unit(np.gradient(p, axis=0))
    u = np.eye(3)[np.argmin(abs(t[0]))]
    result = []
    for axis in t:
        u = u - axis*(u @ axis)
        u /= np.linalg.norm(u)
        result.append(u)
    return np.array(result), np.cross(t, result)


def build(m, v, f, add):
    top = v[:, 1].max()
    batches = {}

    def sheet(rings, color, reverse=False):
        rows, sides, _ = rings.shape
        i = np.arange((rows-1)*sides)
        j = i + 1 - sides*((i+1) % sides == 0)
        faces = np.column_stack((i, j, i+sides, j, j+sides, i+sides)).reshape(-1, 3)
        if reverse:
            faces = faces[:, ::-1]
        entry = batches.setdefault(color, [[], [], 0])
        entry[0].append(rings.reshape(-1, 3))
        entry[1].append(faces + entry[2])
        entry[2] += rows*sides

    def tube(p, r, color, sides=8, flatten=1.):
        a, b = basis(p)
        angle = np.arange(sides)*2*np.pi/sides
        ring = a[:, None]*np.cos(angle)[:, None] + b[:, None]*np.sin(angle)[:, None]*flatten
        sheet(p[:, None]+ring*np.broadcast_to(r, (len(p),))[:, None, None], color)

    # A domed crown, cut back around both ears and tapered to the nape.
    a = np.arange(64)*np.pi/32
    u, w = np.sin(a), np.cos(a)
    cut = np.interp(w, [-1., -.55, -.29, -.09, .11, .33, .45, .68, 1.],
                    [-16., -14.9, -12.7, -9.1, -8.8, -11.9, -8.7, -6.4, -5.3])
    if m:
        cut -= 1.1*(w>.32)*w
    t = np.linspace(.017, 1, 16)[:, None]
    t = t*np.arccos((cut+8.8)/10.25)
    r = np.sin(t)
    r[-1] *= .84
    cap = np.stack((r*u*(8.52 if m else 8.73), -8.8+10.25*np.cos(t),
                    4.12+r*w*np.where(w>0, 10.77, 9.69 if m else 10.69)), axis=-1)
    sheet(cap, '#30181b' if m else '#17121b', True)

    if not m:
        palette = ('#231821', '#2b1d24', '#382323', '#302026')

        def spike(points, radius, k):
            p = curve(points, 9)
            r = radius*np.array([.29, .89, 1., .99, .87, .65, .42, .19, .029])
            tube(p, r, palette[k % 4], 9, .88)
            # Fine raised secondary ridge on the illuminated side of the lock.
            t = unit(np.gradient(p, axis=0))
            normal = unit(p-[0., -8.6, 4.])
            normal = unit(normal - t*np.sum(normal*t, axis=1)[:, None])
            tube(p+.85*r[:, None]*normal, np.maximum(.016, .16*r), '#49302a' if k%3 else '#59362a', 5)

        # The frontal whorl splits off centre. Broad arcs sweep up and away
        # from the forehead, then separate into sharper tips at the temples.
        for sign in (-1, 1):
            for i in range(5):
                y = -4.7 - .72*i + .29*sign*np.sin(3.2*i+sign)
                x = sign*(1.9+i)
                spike([(x*.45+1, y+1.9, 11.6), (x, y+2.55, 13.-i*.39),
                       (sign*(5.2+i*.68), y+3.45-i*.58, 12.2-i*.57),
                       (sign*(7.2+i*.97+.67*np.cos(i*3.1)), y+5.33-i*.94, 11.6-i*1.03)],
                      1.65-i*.115, 3*i+sign)
            for i in range(6):
                z = 9.-i*2.35
                spike([(sign*3.1,-3.3,z), (sign*6.1,-1.85-.53*i,z-.8),
                       (sign*9.1,-1.15-.94*i,z-1.42),
                       (sign*(10.3+1.05*np.sin(i*3.9)),2.41-1.28*i,z-3.5)], 1.95-i*.11, i)
            for i in range(6):
                y = -5.64-i*1.81
                spike([(sign*6.8,y,5.9-i*1.31), (sign*8.01,y+.36,3.8-i*1.27),
                       (sign*(8.9-i*.24),y+.61,.3-i*1.15),
                       (sign*(11.1-i*1.14+.59*np.sin(i*2.7)),y+1.73-.71*i,-4.7-i*.76)],
                      1.54-i*.116, i+1)
            for i in range(3):
                y = -5.13-i*1.16
                spike([(sign*5.4,y,10.45-i), (sign*7.66,y+.31,7.63-i*.92),
                       (sign*8.6,y+.37,5.91-i*.52), (sign*(11.31-i*.39),y+1.14-i*.24,1.48-i*1.76)],
                       1.06, i+2)
        spike([(1.41,-4.91,13.35),(-.29,-1.97,13.41),(-3.96,-.03,12.52),
               (-6.14,3.36,9.81)],1.98,0)
        spike([(2.46,-5.17,13.14),(1.53,-2.26,13.83),(.22,.31,13.53),
               (-2.47,3.98,10.32)],1.72,1)
        for k in range(3):
            for i in range(7-k):
                x = (i-3+k*.5)*1.88+.67*np.sin(i*1.76+1.7*k)
                y = -5.4-k*2.8+.51*np.cos(i*1.81+.9*k)
                a = np.sin(i*2.71+k)
                spike([(x,y,-3.93), (x*.99,y-1.1,-5.04), (x*1.09,y-1.2,-6.69),
                       (x*1.28-1.42+.59*a,y-.21-1.39*k-.76*a,-9.41+.36*abs(x)+.68*a)],
                      1.68-.14*k, i+k)
        for i in range(6):
            z = 12.-i*2.8
            y = -1.35-.26*(i-2.1)**2
            for s in (-1, 1):
                spike([(s*1.24,y-1.8,z), (s*1.9,y+1.22,z-.85),
                       (s*3.1-1.1,y+2.9,z-2.17),
                       (s*4.98-1.8,y+5.28+.57*np.sin(3.2*i+s),z-4.12)], 2.26, i+s)
        for i in range(9):
            x = (i-4)*1.48
            spike([(x,-4.5,-2.1), (x*1.2,-4.75,-4.7),
                   (x*1.23,-4.45,-7.2), (x*1.29,-4.0-.17*i,-10.7+abs(x)*.37)], 1.82, i)
    else:
        def band(p, r, at):
            a = p[at]
            t = unit(p[at+1]-p[at-1])
            for start, end, size, c in ((-.81,.81,1.08,'#c98729'),(-.93,-.62,1.14,'#ffd56d'),
                                        (.62,.93,1.14,'#ffd56d')):
                tube(np.array([a+t*start, a+t*end]), size*r, c, 12)

        def braid(points, width, n, k, gold=(), root=False):
            p = curve(points, n)
            a, b = basis(p)
            t = np.linspace(0, 1, n)
            length = np.linalg.norm(np.diff(p, axis=0), axis=1).sum()
            r = width*(1-.23*t)
            r[-3:] *= [.89, .68, .21]
            if root:
                r[:6] *= [.09, .32, .56, .74, .88, .95]
            colors = ('#47231c','#643021','#51241c','#733820')
            # Two interlocking ropes keep the turns continuous even on
            # the long curved tail, without baking the twist into colour.
            for strand in range(2):
                angle = (t*length/(4.7*width)*2*np.pi+strand*np.pi+k)[:, None]
                offset = .39*np.sin(angle)*a + .39*np.cos(angle)*b
                tube(p+r[:, None]*offset, r*.74, colors[(strand+k)%4], 7)
            for g in gold:
                i = int(g*(n-1))
                band(p, 1.06*r[i], i)

        tie = [0., 2.1, -4.9]
        # Feed the smaller braids under the cap along the hairline, then
        # draw them along the scalp into the common ponytail tie.
        for s in (-1, 1):
            for i in range(9):
                a = .14 + .354*i
                x, z = np.sin(a), np.cos(a)
                y = -6.01 - 1.84*(1-z) - 6.62*max(0.,-z)
                d = np.sqrt(1.-((y+8.8)/10.25)**2)
                braid([(s*x*6.7*d, y-.5, 4.12+9.1*z*d),
                       (s*x*8.14*d,y+.28,4.12+10.20*z*d),
                       (s*x*8.33,y*.48,4.12+9.73*z),
                       (s*x*6.13+.65*s,-1.41+1.3*z,3.68+6.85*z),
                       (s*x*3.63+.9*s,1.34,-1.14+3.46*z), tie], 1.18, 30, i, root=True)
        braid([tie, (.07,1.97,6.), (.98,-2.21,13.51), (-.21,-4.72,14.63),
               (-4.65,-5.51,13.52),(-7.31,-6.47,11.09),
               (-8.66,-7.82,7.27), (-8.99,-8.12,3.54),
               (-7.15,-7.88,-1.)], 1.29, 61, 2)
        braid([tie, (2.91,1.9,6.1), (2.84,-2.36,13.48), (3.13,-4.67,14.29), (6.42,-5.91,13.46),
               (8.98,-8.12,12.5), (10.18,-13.02,13.13), (9.74,-20.47,12.88)],
              1.22, 57, 1, (.91,))
        # Ponytail sweeps out behind the shoulders, with a loose arc and
        # staggered ends. Bands are fitted to the local plait tangent.
        for i in range(11):
            a = i*np.pi*2/11
            x, z = np.sin(a), np.cos(a)
            y = -52-10.1*z-4.3*np.sin(i*4.36)
            braid([tie, (4.6*x, 5.7+z*2.4, -8.1),
                   (6.2*x-1.7, 3.6+z*3.4, -13.1),
                   (7.4*x-4.8, -6., -19.3+z*5.4),
                   (8.5*x-8.5, -24., -23.2+z*5.9),
                   (7.45*x-8., -39., -23.5+z*5.1),
                   (5.*x-4.7, y, -16.6+z*4.1)], 1.7, 91, i,
                  ((.32+.044*(i%4),.79) if i%3==0 else (.63+.061*(i%4),)))
        band(np.array([[0,1,-3.8], tie, [0,4,-7.]]), 3.14, 1)
    for i, (color, (points, faces, _)) in enumerate(batches.items()):
        add(f'hair_{i}', np.vstack(points)*.01+[0,top,0], np.vstack(faces), color)
