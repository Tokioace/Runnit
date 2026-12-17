import numpy as np
from math import sin,cos,pi,exp

def build(m,v,f,add):
    eye=[1.5737,1.5344][m]
    def grid(name,deform,n,h,col):
        pts=np.array([deform(i/n,j/h) for i in range(n+1) for j in range(h+1)])
        a=np.array([i*(h+1)+j for i in range(n) for j in range(h)])
        faces=np.concatenate([np.stack([a,a+h+1,a+1],axis=1),np.stack([a+1,a+h+1,a+h+2],axis=1)])
        add(name,pts,faces,col)
    if m:
        for s in [-1,1]:
            def hoop(u,t):
                r=.0245+.00215*cos(t*2*pi)
                return (s*(.077+.017*sin(u*2*pi)*(r/.0245)+.0018*sin(t*2*pi)),eye-.056+r*cos(u*2*pi),.044+.017*sin(u*2*pi)*(r/.0245)-.0018*sin(t*2*pi))
            grid('Hoop',hoop,42,8,'#ffb634')
    def shape(u,t,p=0):
        a=(u-.5)*2*1.41
        x=sin(a)*.0875
        z=.048+(.121+p)*cos(a)-.009*t
        high=.021+.005*sin(a)**2-.002*cos(a*3.2)
        low=-.032+.026*exp(-((x/.014)**2))+.012*abs(sin(a))**4
        return (x+p*sin(a),eye+low+(high-low)*t,z)
    grid('Lens',shape,76,10,'#ee1888' if m else '#008bff')
    for s in [0,1]:
        def rim(u,t):
            return shape(u,s+(.09 if s else .076)*cos(2*pi*t),.002+.0032*sin(2*pi*t))
        grid('Frame',rim,76,9,'#18112d')
        side=s*2-1
        def rail(u,t):
            return (side*(.0864+.0029*cos(t*pi*2)-.009*u*u),eye+.006+.0087*sin(2*pi*t)-.003*u,.076-.070*u)
        grid('Arm',rail,9,10,'#101735')
        def line(u,t):
            return (side*(.0895-.009*u*u),eye+.004+.004*t,.075-.047*u)
        grid('Edge',line,9,1,'#ff298a' if m else '#00edff')
