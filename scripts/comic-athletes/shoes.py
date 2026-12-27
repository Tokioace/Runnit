"""Original sprint flats and crew socks. Modelled in cm around the ankle."""
import numpy as np


def build(m,v,f,add):
    white,ice,navy,black='#f4f9ff','#bed3ed','#162039','#091328'
    accent='#ff298a' if m else '#00edff'
    # Longitudinal last: heel, waist, lateral forefoot and rolled toe.
    stations=[-6.55,-6.2,-5.4,-4,-2,0,3,6,9,12,14,16,18,19.6,20.4,20.85]
    widths=[.1,2.2,3.53,4.1,4.28,4.32,4.32,4.57,5.06,5.52,5.62,5.36,4.63,3.49,2.37,.1]
    heights=[4.5,7.6,9.3,9.44,9.21,9.2,9.4,8.94,7.13,5.54,4.38,3.72,3.27,2.89,2.41,2.]
    floor=-2.0 if m else -2.8
    foot_x,z0,yaw=(12.24,-3.8,.195) if m else (17.36,-5.33,.334)
    scale=.954 if m else 1.
    batches={}
    def sp(a,p):
        return np.sign(a)*np.abs(a)**p
    def grid(color,p,flip=False,loop=False,cap=False,local=True):
        # p is a (longitudinal station, point on rib, xyz) grid.
        rows,n,_=p.shape
        ii=np.arange((rows-1)*n).reshape(-1,n)
        jj=np.roll(ii,-1,axis=1)
        if not loop: ii,jj=ii[:,:-1],jj[:,:-1]
        a,b=ii.ravel(),jj.ravel()
        tri=np.vstack([np.stack([a,b,b+n],1),np.stack([a,b+n,a+n],1)])
        if cap:
            k=np.arange(1,n-1)
            end=np.stack([0*k,k,k+1],1)
            tri=np.vstack([tri,end[:,::-1],end+(rows-1)*n])
        p=p.reshape(-1,3)
        if local:
            x,y,z=p.T
            p=np.stack([foot_x+scale*(x*np.cos(yaw)+z*np.sin(yaw)),
                        y,z0+scale*(z*np.cos(yaw)-x*np.sin(yaw))],1)
        batches.setdefault(color,[]).append((p,tri[:,::-1] if flip else tri))
    def last(z):
        return np.interp(z,stations,widths),np.interp(z,stations,heights)
    def rocker(z):
        return .038*np.maximum(0,z-15.)**2+.117*np.minimum(0,z+4.)**2+.35*np.exp(-((z-4.5)/3.2)**2)
    def upper(z,t,offset=0):
        w,h=last(z)
        x=w*sp(np.cos(t),.82)
        y=h*(.484+.516*sp(np.sin(t),.89))+.035*np.maximum(0,z-15.5)**2
        bend=offset*np.where(z>18.8,.7,np.where(z<-4.1,-.92,0))
        return np.stack([x+offset*np.cos(t),y+offset*np.sin(t)+(.68 if m else 0),z+bend],-1)
    def ring(n):
        return np.arange(n)*2*np.pi/n
    def sheet(z,t):
        return np.meshgrid(z,t,indexing='ij')
    # Split rubber rail. A tapered foam core follows the toe spring.
    def midsole(color,lower,top,wide):
        z=np.array(stations)
        w=np.array(widths)*wide
        x=np.r_[w,-w[::-1]]
        z=np.r_[z,z[::-1]]
        # Width around the shoe is viewed clockwise from above.
        r=np.array([.05,.94,1.,1.,.94,.05])[:,None]
        t=np.array([0.,0.,.23,.77,1.,1.])[:,None]
        pos=7.1+(z-7.1)*(r*.96+.049)
        y=floor+lower+(top-lower)*t+rocker(pos)
        grid(color,np.stack([x*r,y,pos],-1),True,True,True)
    midsole(black,0,.65,1.086)
    midsole(white,.48,2.34,1.065)
    midsole(ice,1.8,3.13,1.014)
    midsole(navy,2.47,3.23,1.05)
    z,t=sheet(np.unique(np.r_[stations,np.linspace(-6.55,20.85,29)]),ring(24))
    grid(white,upper(z,t),False,True,True)
    for side in (-1,1):
        def flank(color,zkeys,lower,top,offset):
            z,u=sheet(np.linspace(zkeys[0],zkeys[-1],22),np.linspace(0,1,5))
            t=np.interp(z,zkeys,lower)*(1-u)+np.interp(z,zkeys,top)*u
            grid(color,upper(z,t if side>0 else np.pi-t,offset),side<0)
        flank(navy,[-6.4,-2,2,7,12,17],[-.51,-.69,-.86,-.66,-.64,-.49],
              [.9,.63,.16,.17,.34,-.45],.12)
        flank(accent,[-6.1,-2,0,5,10,15],[-.25,-.37,-.45,-.61,-.45,-.46],
              [.55,.43,.14,-.17,-.3,-.45],.19)
        flank(ice,[-1,6,9,14],[.28,.05,.05,-.62],[.35,.88,.55,-.57],.21)
        flank(navy,[2,5,10,15],[.31,.54,.49,.36],[.35,1.05,1.08,.71],.23)
        # A reflective fin above the midsole. A thin heel return runs
        # along the tread edge, never floating beyond the foam.
        z,u=sheet(np.linspace(-5.65,6.,16),[0.,1.])
        w,_=last(z)
        y=floor+rocker(z)+.64+.99*u*np.clip((6.-z)/4.2,.08,1.)
        grid(accent,np.stack([side*(w*1.065+.054),y,z],-1),side<0)
    # Forefoot binding wraps over the toe.
    z,t=sheet(np.linspace(18.5,18.98,2),np.linspace(-.28,np.pi+.28,20))
    grid(accent,upper(z,t,.297))
    # Contrast tongue, toe guard and crossed braided laces.
    for color,start,end,angle,offset in [(navy,2.4,14.1,.68,.26),(accent,3.7,5,.31,.34)]:
        z,t=sheet(np.linspace(start,end,12),np.linspace(np.pi/2-angle,np.pi/2+angle,12))
        grid(color,upper(z,t,offset))
    for i in range(5):
        for s in (-1,1):
            u,t=sheet(np.linspace(-1,1,11),ring(5))
            z=5.45+1.69*i+.74*s*u
            lace=upper(z,np.pi/2-.615*u,.44+.078*s)
            lace[...,1]+=.168*np.cos(t)
            lace[...,2]+=.168*np.sin(t)
            grid(white if i else accent,lace,False,True,True)
    # Heel counter and forefoot guard.
    for color,begin,end,arc in [(navy,-6.55,-4.15,2.15),(ice,18.8,20.85,1.95)]:
        z,t=sheet(np.unique(np.r_[np.linspace(begin,end,8),[x for x in stations if begin<=x<=end]]),
                  np.linspace(.5*np.pi-arc,.5*np.pi+arc,18))
        grid(color,upper(z,t,.25 if color==navy else .21))
    # Reinforce the front seam with a radiused bumper.
    h=np.array([.59,.93,1.62,2.38,2.69,2.9,3.12])[:,None]
    x=np.array([.36,.59,.7,.77,.72,.52,.28])[:,None]
    z=np.array([20.62,20.76,20.85,20.85,20.8,20.7,20.4])[:,None]
    t=ring(10)[None]
    grid(ice,np.stack([x*np.sin(t),np.broadcast_to(h+(.68 if m else 0),(len(h),10)),
                         z+.24*np.cos(t)],-1),False,True,True)
    # Lace anchors sewn across the side of the tongue.
    for s in (-1,1):
        for i in range(5):
            z,t=sheet([4.43+1.7*i,5.1+1.7*i],np.linspace(.58,1.11,6))
            grid(ice if i<4 else accent,upper(z,t if s>0 else np.pi-t,.34),s<0)
    # Heel loop and reflective bar.
    for color,levels in [
        (navy,[(1.,1.7,-6.25,.52),(6.2,2.6,-6.1,.66),(8.9,1.4,-5.43,.72),(9.65,1.24,-4.,.64)]),
        (accent,[(2.44,.42,-6.71,.1),(5.9,.62,-6.71,.1),(7.9,.45,-6.28,.19),
                 (9.4,.65,-5.37,.29),(10.55,.78,-4.28,.31),(10.82,.8,-3.58,.42),(9.2,.75,-2.65,.45)])]:
        h,w,c,d=np.array(levels).T[...,None]
        t=ring(10)[None]
        grid(color,np.stack([w*sp(np.sin(t),.6),np.broadcast_to(h,(len(h),10)),c+d*sp(np.cos(t),.7)],-1),
             False,True,True)
    # The sock follows the ankle axis instead of extending the foot's yaw.
    # Keep the first and last rows inside the shoe and the calf.
    def knit(color,rows):
        h,x,z,w,d=np.asarray(rows,float).T[...,None]
        t=ring(28)[None]
        grid(color,np.stack([x+w*np.sin(t),np.broadcast_to(h,(len(h),28)),z+d*np.cos(t)],-1),
             False,True,local=False)
    if m:
        rows=[[6.,12.34,-3.3,3.28,4.22],[8.3,12.32,-3.55,3.6,4.65],[10,12.3,-3.66,3.46,4.33],
              [13.,12.34,-4.,3.08,3.87],[16.,12.45,-4.22,3.54,3.84],[19.6,12.48,-4.36,4.05,4.24],
              [20.1,12.48,-4.36,4.17,4.32],[20.21,12.48,-4.36,3.08,3.44]]
    else:
        rows=[[5.,17.39,-4.86,3.35,4.28],[7.9,17.44,-5.,3.86,4.78],[10.,17.31,-5.32,3.58,4.56],
              [13.,16.96,-5.81,3.24,4.14],[16.,16.77,-6.07,4.08,4.23],[19.6,16.65,-6.,4.51,4.64],
              [20.1,16.65,-6.,4.58,4.72],[20.21,16.65,-6.,3.3,3.65]]
    knit(white,rows)
    def band(color,h1,h2):
        profile=np.asarray(rows)
        lines=np.column_stack([np.interp([h1,h2],profile[:,0],r) for r in profile.T])
        lines[:,3:]+=.064
        knit(color,lines)
    band(navy,16.36,16.87)
    band(accent,17.4,18.93)
    band(navy,19.45,19.76)
    for i,(color,parts) in enumerate(batches.items()):
        verts,faces=[],[]
        count=0
        for p,t in parts:
            verts.append(p)
            faces.append(t+count)
            count+=len(p)
        p=np.vstack(verts)*.01
        t=np.vstack(faces)
        add('Sprint_'+str(i),np.vstack([p,p*[-1,1,1]]),np.vstack([t,t[:,::-1]+count]),color)
    return v[f,1].max(axis=1)<.171
