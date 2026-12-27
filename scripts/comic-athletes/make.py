"""Bake the two clothed comic athletes. See docs/athlete-models.md for inputs."""
from stance import stand
from source import load
import numpy as np
import struct
from pathlib import Path
import kit, shoes, hands, face, hair
import optics,sys
def normals(P,F):
    a,b,c=P[F].transpose(1,0,2)
    n=np.cross(b-a,c-a)
    w=np.repeat(n,3,axis=0)
    out=np.array([np.bincount(F.ravel(),weights=i,minlength=len(P)) for i in w.T]).T
    return out/np.maximum(np.linalg.norm(out,axis=1)[:,None],1e-14)
def build(m, directory):
    v,f=load(m,directory)
    parts=[]
    def add(name,p,t,col):
        p=np.asarray(p,dtype=float);t=np.asarray(t,dtype=int).reshape(-1,3)
        if not len(t):return
        assert p.ndim==2 and p.shape[1]==3 and t.min()>=0 and t.max()<len(p) and np.isfinite(p).all(),name
        parts.append([name,p,t,col,role,variant])
    role=6
    for variant in range(3):
        optics.build(m,add,variant)
    variant=0
    visor=0
    parts.sort(key=lambda r:r[0]=='Hoop')
    hands.relax(m,v,f)
    role=2
    covered=kit.build(m,v,f,add)
    role=3
    feet=shoes.build(m,v,f,add)
    assert covered.dtype==feet.dtype==bool and covered.shape==feet.shape==(len(f),)
    mask=~(covered|feet)
    centers=v[f].mean(axis=1)
    assert not np.any(mask & (centers[:,1]>.75)&(centers[:,1]<1.17)&(abs(centers[:,0])<.105))
    role=1
    face.smile(m,v)
    add('Skin',v,f[mask],['#bc6941','#a95737'][m])
    role=4
    face.build(m,v,f,add)
    role=5
    hair.build(m,v,f,add)
    verts=[];indices=[];k=0
    for name,p,t,col,role,variant in parts:
        if role in [1,2]:p=stand(m,p)
        xyz=np.rint(p*14500).astype(np.int64)
        A,B,C=xyz[t].transpose(1,0,2)
        t=t[np.any(np.cross(B-A,C-A),axis=1)]
        if role==6 and name!='Hoop':visor+=t.size
        ids,ind=np.unique(t.ravel(),return_inverse=True)
        pts=p[ids]
        d=np.zeros((len(ids),16),dtype=np.uint8)
        d[:,:6]=np.round(pts*14500).astype('<i2').view('u1').reshape(-1,6)
        d[:,6:9]=np.round(normals(p,t)[ids]*127).astype('i1').view('u1')
        d[:,9:12]=np.array(list(bytes.fromhex(col.lstrip('#'))))
        d[:,12]=7 if name=='Lens' else 8 if name=='Hoop' else role
        d[:,13]=variant
        if role==4 and name.startswith(('Sclera','Limbus','Iris','Pupil','Catch','Gleam')):d[:,12]=9
        if name.startswith('Lash'):d[:,12]=10
        verts.append(d)
        indices.append(ind+k);k+=len(d)
    out=np.vstack(verts)
    idx=np.concatenate(indices).astype('<u4')
    print(m,len(out),len(idx),visor,flush=True)
    return compact(out,idx,visor)


def compact(vertices,indices,visor):
    header=struct.pack('<III',len(vertices),len(indices),visor)
    out=bytearray(b'RCB2'+header+vertices[:,:14].tobytes())
    for delta in np.diff(indices.astype(int),prepend=0).tolist():
        value=(delta<<1)^(delta>>31)
        while value>=128:
            out.append((value&127)|128)
            value>>=7
        out.append(value)
    return out


if __name__=='__main__':
    if len(sys.argv)!=3 or not __debug__:
        raise SystemExit('python3 -B make.py INPUT_DIRECTORY NEW_OUTPUT_DIRECTORY')
    directory,output=map(Path,sys.argv[1:])
    models=[build(m,directory) for m in (0,1)]
    output.mkdir()
    for name,data in zip(['zak','zoe'],models):
        (output/(name+'-comic.bin')).write_bytes(data)
