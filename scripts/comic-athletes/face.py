"""Original cel-shaded features in the local coordinates of the Studio heads."""
import numpy as np


def smile(m, v):
    """Raise the corners of the neutral mouth and soften the cheeks in place."""
    x,y,z=v.T*1000
    y=y-(1465.8 if m else 1501.9)
    half=(30.5,27.)[m]
    weight=np.exp(-((abs(x)-half)/16.5)**2-(y/21)**2)*np.clip((z-75)/43,0,1)
    lift=(5.7 if m else 5.3)+(.91 if not m else -1.)*x/half
    v[:,1]+=.001*(weight*lift)
    v[:,2]-=.001*(weight*1.85)


def build(m, v, f, add):
    origin=(1540,1500)[m]
    def patch(name, color, fn, nx, ny):
        u,w=np.meshgrid(np.linspace(0,1,nx+1),np.linspace(0,1,ny+1))
        p=np.stack(np.broadcast_arrays(*fn(u,w)),-1)
        p[:,:,1]+=origin
        a=np.arange((nx+1)*(ny+1)).reshape(u.shape)[:-1,:-1].ravel()
        b=a+nx+1
        tri=np.column_stack((a,a+1,b,b,a+1,b+1)).reshape(-1,3)
        pts=p.reshape(-1,3)*.001
        cross=np.cross(pts[tri[:,1]]-pts[tri[:,0]],pts[tri[:,2]]-pts[tri[:,0]])
        tri=tri[np.linalg.norm(cross,axis=1)>1.e-14]
        if np.sum(cross[:,2])<0:
            tri=tri[:,::-1]
        add(name,pts,tri.copy(),color)

    # Project thin brow strokes onto the curved forehead. Local distances in mm.
    xyz=v*1000-[0,origin,0]
    surface=xyz[f]
    face=surface[(surface[:,:,2].min(1)>112)&(surface[:,:,1].max(1)>24)&(surface[:,:,1].min(1)<68)]
    def forehead(x,y):
        z=np.zeros_like(x)+100
        for a,b,c in face:
            ab=b-a;ac=c-a
            det=ab[0]*ac[1]-ac[0]*ab[1]
            if abs(det)<.0001:continue
            r=((x-a[0])*ac[1]-(y-a[1])*ac[0])/det
            q=((y-a[1])*ab[0]-(x-a[0])*ab[1])/det
            np.maximum(z,np.where((r>=0)&(q>=0)&(r+q<=1),a[2]+r*ab[2]+q*ac[2],0.),out=z)
        return z
    for side,tag in ((-1,'R'),(1,'L')):
        cx,cy=((32.35,33.16),(32.15,34.95))[m]
        def eye(x,y):
            return 132.5-.168*(x-cx)-.048*(x-cx)**2-.043*(y-cy)**2
        def globe(t,h):
            x=33.1+17.6*(2*t-1)
            y=cy+11*(2*h-1)
            return side*x,y,eye(x,y)
        patch('Sclera'+tag,'#ede4d5',globe,20,12)
        def disc(name,color,dx,dy,rad,height):
            def cap(t,h):
                a=t*2*np.pi
                x=cx+dx*side+rad*h*np.cos(a)
                y=cy+dy+rad*h*np.sin(a)
                return x*side,y,eye(x,y)+height+.5*(1-((x-cx)**2+(y-cy)**2)/36)
            patch(name+tag,color,cap,26,3)
        disc('Limbus','#261724',0,0,5.78,.24)
        disc('Iris','#824022' if not m else '#8f502a',0,0,5.05,.36)
        disc('Pupil','#120e19',0,.49,3.44,.5)
        disc('Catch','#fffafa',-1.75,1.75,1.19,.66)
        disc('Gleam','#f0c892',2.12,-1.36,.50,.68)
        def brow(t,h):
            x=15+40*t
            arch=np.sin(np.pi*t)
            y=(46+2.4*m)+(4 if m else 3.4)*t+(5.4 if m else 3.2)*arch-6.7*t**6
            y+=np.sin(np.pi*t)*side*.86
            width=(6.1 if m else 7.7)*(1-t**2.2)**.68*(.59+.41*np.clip(t*7,0,1))
            y+=(h-.45)*width
            z=forehead(side*x,y)+.64+.71*np.sin(h*np.pi)
            return side*x,y,z
        patch('Brow'+tag,'#311c25' if m else '#251923',brow,24,4)
        def lash(t,h):
            x=18+(33 if m else 31)*t
            y0=(29.8 if not m else 31.5)+t*(1.5 if m else .9)
            y=y0+(7.5 if not m else 7.65)*np.sin(np.pi*t)**.87
            if m:y+=4.75*t**8
            y+=(h-.4)*(.15+np.sin(np.pi*t)**.43*(1.9+1.0*m+1.3*t))
            z=np.maximum(eye(x,y)+.89,forehead(side*x,y)+.39)
            return side*x,y,z
        patch('Lash'+tag,'#281322',lash,32,3)
    # Paired arched lips meet at the corners. Deckle the upper silhouette
    # slightly at the philtrum and give each coach a different leading cheek.
    skin=['#aa5139','#9b3040'][m]
    half=(30.5,27.)[m]
    centre=(-38.1,-34.2)[m]
    def mouth(t):
        a=t*2-1
        x=half*a
        y=centre+4.6*a*a+(.91 if not m else -1.)*a
        d=(1-a*a)**.82
        z=np.interp(abs(x),[0,5,10,15,20,25,30,33],([155.7,155.6,154.6,152.4,149,144,140.2,138],[157.8,157.3,155.8,153.1,149,144.7,141.1,139])[m])
        return x,y,z-1.62*np.exp(-((abs(x)-half)/16.5)**2),d
    def lips(t,h,upper):
        x,y,z,d=mouth(t)
        if upper:
            bow=1.55*np.exp(-((abs(x)-5)/3.7)**2)
            y+=d*(2.78+h*(4.34+bow+m*1.65))
            z+=d*(1.36*np.sin(h*np.pi)-2.85*h**6)
        else:
            y-=d*(3.62+h*(4.24+2.02*m))
            z+=d*(1.65*np.sin(h*np.pi)-.68-5.4*h**4)
        return x,y,z
    patch('UpperLip','#873c32' if not m else '#932039',lambda t,h:lips(t,h,True),42,5)
    patch('LowerLip','#ca654a' if not m else '#d73c60',lambda t,h:lips(t,h,False),42,6)
    def opening(t,h):
        x,y,z,d=mouth(t)
        return x,y+d*(-3.62+h*6.4),z-.68*d*(1-h)-.35*d*np.sin(np.pi*h)
    patch('Smile','#441624',opening,42,4)
    def teeth(t,h):
        x,y,z,d=mouth(.119+.762*t)
        c=np.sin(t*np.pi)**.46
        return x,y+d*(1.99-4.07*c*(1-h)),z+d*(.02-.48*(1-h))
    patch('Enamel','#fff0d8',teeth,40,3)
    def gloss(t,h):
        x,y,z,d=mouth(.36+.24*t)
        return x,y-d*(5.03+.66*np.sin(np.pi*t)*h),z+d*1.04
    patch('Sheen','#ef977b' if not m else '#ff99a1',gloss,15,1)
