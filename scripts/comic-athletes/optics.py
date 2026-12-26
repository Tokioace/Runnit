import numpy as np
from math import sin,cos,pi,exp

def build(m,add,style):
    eye=[1.5737,1.5344][m]
    def grid(name,deform,n,h,col):
        pts=np.array([deform(i/n,j/h) for i in range(n+1) for j in range(h+1)])
        a=np.array([i*(h+1)+j for i in range(n) for j in range(h)])
        faces=np.concatenate([np.stack([a,a+h+1,a+1],axis=1),np.stack([a+1,a+h+1,a+h+2],axis=1)])
        add(name,pts,faces,col)
    if m and style==0:
        for s in [-1,1]:
            def hoop(u,t):
                r=.0245+.00215*cos(t*2*pi)
                return (s*(.077+.017*sin(u*2*pi)*(r/.0245)+.0018*sin(t*2*pi)),eye-.056+r*cos(u*2*pi),.044+.017*sin(u*2*pi)*(r/.0245)-.0018*sin(t*2*pi))
            grid('Hoop',hoop,42,8,'#ffb634')
    # Dimensions in mm relative to the eye line. Sweep the entire lens
    # towards the hinge and round its corners before adding the frame.
    pink='#ff279e' if m else '#16caff'
    dark='#130f26'
    width=[81,80,84][style]
    span=[1.31,1.22,1.35][style]
    def shape(u,t,offset=0):
        end=(2*u-1)
        a=span*end*(1-[.12,.18,.13][style]*abs(end)**8*(2*t-1)**4)
        x=width*sin(a)
        r=abs(x)/width
        high=[21+3*r*r-4*r**8,17+12*r*r-5*r**6,25-3*r*r][style]
        low=[-27+21*exp(-(x/15)**2)+15*r**5,
             -23+21*exp(-(x/16)**2)+26*r**4,
             -32+23*exp(-(x/17)**2)+11*r**3][style]
        h=low+(high-low)*t
        z=65+([91,91,96][style]+m*4)*cos(a)-(3+3*m)*t+2*sin(t*pi)
        return np.array([x+offset*sin(a),eye*1000+h,z+offset*cos(a)])*.001
    grid('Lens',shape,60,10,'#ee1888' if m else '#008bff')
    # A continuous nose saddle lines the inner edge and reaches back to the bridge.
    def saddle(u,t):
        p=shape(.5+(u-.5)*.212,0)
        return p+[0,.003*cos(2*pi*t)-.0006,-.005+(.0065+.0035*(style==2))*sin(2*pi*t)-.0035*(style==2)]
    grid('Pad',saddle,26,8,dark)
    for s in [0,1]:
        side=s*2-1
        def gauge(t):
            low,high=[(1.35,2.1),(.85,2.6),(3.3,3.8)][style]
            return low+(high-low)*t
        def rim(u,t):
            d=gauge(s)
            p=shape(u,s,1+d*sin(2*pi*t))
            p[1]+=side*d*cos(2*pi*t)*.001
            return p
        grid('Frame',rim,64,8,'#c7eaff' if style==1 and s==1 else dark)
        def hinge(u,t):
            a=span*(1-[.12,.18,.13][style]*(2*u-1)**4)
            # Rotate the outside of the frame through the upper and lower corner.
            phi=(1-(1-2*u)**4)*pi*.5
            edge=gauge(u)*cos(2*pi*t)*.001
            return shape(s,u,1+gauge(u)*sin(2*pi*t))+[
                side*edge*cos(a)*sin(phi),edge*cos(phi)*(1 if u>.5 else -1),-edge*sin(a)*sin(phi)]
        grid('Hinge',hinge,20,8,dark)
        # Moulded arms taper over the ear. Offset a coloured inset and
        # bright slash just above the surface for the side emblem.
        def rail(u,t):
            start=shape(s,.60)*1000
            h=[8,10,6][style] + u*(7-5*m)-23*u**4
            z=start[2]+3-(start[2]-14)*u
            x=abs(start[0])+(80-abs(start[0]))*sin(u*pi/2)+1.2*sin(pi*u)-3*u**4
            half=[11,7,17][style]*(1-u)**1.5+3
            return np.array([side*(x+3.1*cos(t*pi*2)),eye*1000+h+half*sin(t*pi*2),z])*.001
        grid('Arm',rail,20,10,dark)
        def panel(u,t):
            return rail(.025+.59*u,(t-.5)*.29)+[side*.0006,0,0]
        grid('Panel',panel,18,6,pink)
        for k in range(2):
            def emblem(u,t):
                return panel(.19+.12*t+u*.068+k*.15,.18+.64*t)+[side*.0005,0,0]
            grid('Trim',emblem,3,6,'#edfdff')
