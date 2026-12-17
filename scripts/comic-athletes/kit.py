"""Race kit for the Blender Studio bodies. Metres, Y up, Z toward audience."""
import numpy as np

def unit(v):
    return v/np.maximum(1.e-12,np.linalg.norm(v,axis=1,keepdims=True))

def clip(a,f,d):
    # Shared edge interpolation keeps cut lines crisp on the curved panel.
    inside=d>=0
    n=inside[f].sum(1)
    triangles=[f[n==3]]
    extra=[]
    at={}
    def cut(i,j):
        key=(min(i,j),max(i,j))
        if key not in at:
            at[key]=len(a)+len(extra)
            extra.append(a[i]+(a[j]-a[i])*d[i]/(d[i]-d[j]))
        return at[key]
    flat=[]
    for t in f[(n>0)&(n<3)]:
        ring=[]
        for i,j in zip(t,[t[1],t[2],t[0]]):
            if inside[i]: ring.append(i)
            if inside[i]!=inside[j]: ring.append(cut(i,j))
        for k in range(1,len(ring)-1):
            flat.append([ring[0],ring[k],ring[k+1]])
    if extra: a=np.vstack((a,extra))
    if flat: triangles.append(np.array(flat))
    v,r=np.unique(np.vstack(triangles),return_inverse=True)
    return a[v],r.reshape(-1,3)

def build(m,v,f,add):
    navy='#162039'
    short='#0c152b'
    line='#ff298a' if m else '#00edff'
    white='#eaf7ff'
    # Work in modelling centimetres. Relax small skin details under the fabric.
    p=v*100
    i,j,k=f.T
    src=np.r_[i,j,k,j,k,i]
    dst=np.r_[j,k,i,i,j,k]
    cnt=np.bincount(dst,minlength=len(p)).clip(min=1)
    q=p.copy()
    for step in range(13):
        q=.44*q+.56*np.stack([np.bincount(dst,c[src],minlength=len(p))/cnt for c in q.T],1)
    nr=np.zeros_like(q)
    cross=np.cross(q[j]-q[i],q[k]-q[i])
    for col in f.T: np.add.at(nr,col,cross)
    nr=unit(nr)
    X,y,z=p.T
    x=np.abs(X)
    def bell(d,w): return np.exp(-(d/w)**2)
    def ramp(t): return np.clip(t,0,1)
    # Relax the fabric in the waist and over the chest. Keep hems near skin.
    low=91 if m else 92
    side=(15.25 if m else 19.25)+5*ramp((109-y)/13)
    cuff=y-(113.9 if m else 115.4)-.44*(x-(15.25 if m else 19.25))
    sleeve=np.maximum(side-x,cuff)
    neck=(141 if m else 144)-6.2*ramp((z-1.2)/6.2)+.052*np.minimum(56,X**2)-y
    waist=y-low+.65*np.cos(X*.28)+.5*np.sin(z*.52)
    # Overall hem. The side vents rise towards the outer quadriceps.
    hem=y-(62.5 if m else 63.8)-2.25*ramp((x-12)/6)**2+.35*np.sin(X*.72)
    foot=low+2.5-y
    ds=np.minimum.reduce([hem,foot,25-x])
    dt=np.minimum.reduce([neck,waist,sleeve])
    # Skin overlaps the underside of each edge; suppress covered triangles.
    hidden=(dt[f].min(axis=1)>1.4)|(ds[f].min(axis=1)>1.4)
    hidden|=(y[f].mean(1)>low-3)&(y[f].mean(1)<low+5)&(x[f].mean(1)<22)
    def emit(name,a,t,color):
        if not len(t):return
        pos=a[:,:3]*.01
        # Tiny slivers at panel intersections can collapse at RCB1 precision.
        # Merge equal encoded points so these can't leave zero-area normals.
        quantized=np.rint(pos*14500).astype(np.int64)
        pack,ix,inv=np.unique(quantized,axis=0,return_index=True,return_inverse=True)
        faces=inv.ravel()[t]
        A,B,C=pack[faces].transpose(1,0,2)
        faces=faces[np.any(np.cross(B-A,C-A),axis=1)]
        used,tris=np.unique(faces,return_inverse=True)
        if len(used):add(name,pos[ix[used]],tris.reshape(-1,3),color)
    def separate(a,t,d):
        return clip(a,t,d),clip(a,t,-d)
    def close(name,a,t):
        edges=np.vstack((t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]))
        _,ii,c=np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True)
        ids,inv=np.unique(edges[ii[c==1]],return_inverse=True)
        u,w=inv.reshape(-1,2).T
        n=len(ids)
        outer=a[ids,:3]
        inner=a[ids,3:6]-.47*a[ids,6:9]
        # Return the underside into the leg, away from the visible seam.
        if name=='Shorts Lining':
            inner[:,1]=np.where(outer[:,1]<75,outer[:,1]+1.27,inner[:,1])
        emit(name,np.vstack((outer,inner)),np.vstack((np.stack([w,u,u+n],1),np.stack([w,u+n,w+n],1))),short)
    for top in (False,True):
        if top:
            folds=.52*np.sin(1.62*y+.28*X+.15*z)+.35*np.sin(.73*y-.41*X)+.23*np.cos(.88*X+.44*z)
            ripple=bell(y-low-8-.37*x,9)*folds+.34*bell(y-125,9)*np.sin(.81*y+.91*X-.4*z)
            shell=(1.07+.65*bell(y-low-5,9)+.84*bell(y-low,4)+.72*ripple)
            shell+=.39*bell(sleeve-1.4,.78)+.32*bell(neck-.81,.73)
            cloth=.3*p+.7*q+nr*shell[:,None]
            # Bridge the shallow hollow at the front centre.
            cloth[:,2]+=(1.64 if m else .7)*bell(X,5.3)*bell(y-(118 if m else 122),6)*ramp(z/8)
            # Cut cuffs and drape after smoothing, so the hem stays continuous.
            xx,yy,zz=cloth.T
            dtop=(141 if m else 144)-5.5*ramp((zz-1.2)/7.6)+.042*np.minimum(60,xx**2)-yy
            arm=np.maximum(side-x,yy-(113.9 if m else 115.4)-.44*(abs(xx)-(15.25 if m else 19.25)))
            dh=yy-low+.39*np.cos(xx*.39)+.47*np.sin(zz*.24)
            d=np.minimum.reduce([dtop,arm,dh])
        else:
            fold=(.36*np.cos(.87*X+.3*y+.49*z)+.23*np.sin(.64*y-.53*X))
            shell=1.18+(.98+fold)*bell(hem-1,10)+.21*bell(foot-4,2)
            cloth=.15*p+.85*q+nr*shell[:,None]
            cloth[:,2]+=ramp(z/5)*bell(y-79,7)*bell(X,7)*.64
            # Ease across the front and rear seat. Do not preserve anatomical grooves.
            for direction in (1,-1):
                extent=direction*cloth[:,2]
                guide=(11.65 if m else 12.8) if direction==1 else 11.3
                soft=bell(X,8.4)*ramp((y-72)/7)*ramp((92-y)/5)*ramp(extent/5)
                cloth[:,2]+=direction*soft*np.maximum(0,guide+.012*X**2-extent)
            xx,yy,zz=cloth.T
            leg=yy-(62.3 if m else 63.7)-2.6*ramp((abs(xx)-14)/7)**2+.29*np.sin(xx*.53)
            d=np.minimum.reduce([leg,foot,25-x])
        attrib=np.column_stack([cloth,p,nr,d,neck,sleeve,waist,hem,foot])
        if top: attrib[:,10:13]=np.stack([dtop,arm,dh],1)
        else: attrib[:,13]=leg
        a,t=clip(attrib,f,d)
        close('Lining' if top else 'Shorts Lining',a,t)
        if top:
            edge=np.minimum.reduce([a[:,10]-1.1,a[:,11]-2.2,a[:,12]-.69])
            (a,t),(b,r)=separate(a,t,edge)
            (b,r),(c,s)=separate(b,r,b[:,11]-.53)
            emit('Cuff white',c,s,white)
            emit('Race piping',b,r,line)
            # Runner insignia, projected to the chest and lifted one millimetre.
            for index,poly in enumerate([
                [(0,0),(.253,0),(.253,.99),(0,.99)],
                [(.25,.99),(.76,.99),(.91,.83),(.25,.83)],
                [(.68,.83),(.91,.83),(.91,.55),(.68,.55)],
                [(.25,.55),(.91,.55),(.72,.39),(.25,.39)],
                [(.34,.39),(.64,.39),(.96,0),(.64,0)],
                [(-.08,-.15),(.66,-.15),(.47,-.08),(.03,-.08)]
            ]):
                o,u=clip(a,t,a[:,2]-3.)
                for idx in range(len(poly)):
                    x0,y0=poly[idx]
                    x1,y1=poly[(idx+1)%len(poly)]
                    cx=np.mean([p[0] for p in poly]);cy=np.mean([p[1] for p in poly])
                    oy=(o[:,1]-(123.2 if m else 127.6))/4.55
                    ox=(o[:,0]-(4.85 if m else 6.72))/5.1-.225*oy
                    sense=np.sign((cx-x0)*(y1-y0)-(cy-y0)*(x1-x0))
                    o,u=clip(o,u,sense*((ox-x0)*(y1-y0)-(oy-y0)*(x1-x0)))
                o[:,2]+=.102
                emit('R'+str(index),o,u,line if index==5 else white)
            xx,yy,zz=a[:,:3].T
            # Racing chevron across the chest and back.
            stripe=yy-(114.9 if m else 119.4)-.34*np.abs(xx)
            (a,t),(b,r)=separate(a,t,np.abs(stripe)-1.55-.02*abs(xx))
            emit('Flight',b,r,line)
            xx,yy,zz=a[:,:3].T
            for sign in (-1,1):
                b,r=clip(a,t,zz-5.2)
                for predicate in (
                    lambda X,Y: X-4.8,
                    lambda X,Y: (13.7 if m else 16.2)-X,
                    lambda X,Y: Y-(111.96 if m else 116.46)-.31*X,
                    lambda X,Y: (112.78 if m else 117.28)+.277*X-Y,
                ):
                    b,r=clip(b,r,predicate(sign*b[:,0],b[:,1]))
                b[:,2]+=.105
                emit('Light track'+str(sign),b,r,white)
            emit('Jersey',a,t,navy)
        else:
            (a,t),(b,r)=separate(a,t,a[:,13]-.96)
            emit('Split hem',b,r,line)
            (a,t),(b,r)=separate(a,t,abs(a[:,2]-1.5-.31*(a[:,1]-73))-1.67+np.maximum(0,13-abs(a[:,0]))*2.4)
            emit('Race line',b,r,line)
            emit('Split',a,t,short)
    return hidden
