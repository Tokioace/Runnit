import numpy as np
def stand(m,p):
    x,y,z=p.T
    pivotX,pivotY,angle=[(.171,1.321,11.7),(.147,1.273,10.4)][m]
    def smooth(a,b,t):
        u=np.clip((t-a)/(b-a),0,1)
        return u*u*(3-2*u)
    # Symmetric adduction at both shoulders. Blend only the deltoid.
    # Deform jersey and skin in the same frame and leave the hips alone.
    outside=np.abs(x)
    boundary=pivotX+.018+.09*np.maximum(0,(pivotY-.15-y))
    band=.012+.067*smooth(pivotY-.19,pivotY+.05,y)
    weight=smooth(boundary-band,boundary+band,outside)*smooth(.58,.68,y)
    a=np.deg2rad(angle)*weight
    dx=outside-pivotX
    dy=y-pivotY
    return np.stack((np.sign(x)*(pivotX+dx*np.cos(a)+dy*np.sin(a)),pivotY-dx*np.sin(a)+dy*np.cos(a),z),axis=-1)
