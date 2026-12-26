import numpy as np
import struct,json,hashlib
def load(m, directory):
    b=(directory / ['male.glb','female.glb'][m]).read_bytes()
    if hashlib.sha1(f'blob {len(b)}\0'.encode()+b).hexdigest()!=['87404403d0a8d246bb0bf111c9576fd0d850aadd','df189d7ff267ab47fd6069232395401391399868'][m]:
        raise ValueError('Unexpected Blender Studio input')
    end=20+struct.unpack_from('<I',b,12)[0]
    meta=json.loads(b[20:end])
    def arr(i):
        a=meta['accessors'][i]
        buf=meta['bufferViews'][a['bufferView']]
        k=end+8+buf.get('byteOffset',0)+a.get('byteOffset',0)
        return np.frombuffer(b,{5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']],count=a['count']*(3 if i==0 else 1),offset=k).reshape(-1,3)
    return arr(0).astype(float),arr(2).astype(int)
