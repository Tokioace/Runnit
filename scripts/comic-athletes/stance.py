"""Symmetric anatomical adjustments shared by skin, jersey and shorts, in metres."""
import numpy as np


def smooth(a,b,t):
    u=np.clip((t-a)/(b-a),0,1)
    return u*u*(3-2*u)


def stand(m,p):
    x,y,z=p.T
    pivotX,pivotY,angle=[(.171,1.321,11.7),(.147,1.273,10.4)][m]
    outside=np.abs(x)
    # Separate arms from torso in bind space. The blend grows with lever
    # length so the shoulder turn cannot fold the inside of the upper arm.
    below=np.clip(1.18-y,0,.316)
    boundary=(.145 if m else .18)+(.081 if m else .127)*below
    boundary+=(.30 if m else .23)*np.clip(1.066-y,0,.205)
    band=.042+.148*below+.023*smooth(1.195,1.31,y)
    shoulderMask=smooth(boundary-band,boundary+band,outside)
    # Keep the wider shorts separate from the hands even where they overlap in height.
    armMask=smooth(.220,.305,outside)
    arm=armMask+smooth(.830,.928,y)*(shoulderMask-armMask)
    weight=arm*smooth(.58,.68,y)*(1-smooth(1.34,1.416,y))
    a=np.deg2rad(angle)*weight
    dx=outside-pivotX
    dy=y-pivotY
    u=pivotX+dx*np.cos(a)+dy*np.sin(a)
    h=pivotY-dx*np.sin(a)+dy*np.cos(a)

    def bell(at,width):
        return np.exp(-((h-at)/width)**2)

    upper=smooth(.845,.946,h)*(1-smooth(1.34,1.415,h))
    shoulder=bell(1.295,.113)
    front=smooth(.006,.103,z)
    if m:
        waist=bell(1.017,.122)
        chest=bell(1.208,.112)
        hip=bell(.819,.123)
        taper=.046*chest-.152*waist+.126*hip
        torsoZ=(z-.018)*(.034*chest-.096*waist+.086*hip)
        torsoZ+=front*(.009*chest-.006*waist)
        lift=.0
        reach=.008*shoulder+.011*bell(1.139,.142)
        bulk=.095*bell(1.155,.117)+.065*bell(1.,.092)
        axis=.189+.192*(1.189-h)
    else:
        waist=bell(1.00,.142)
        chest=bell(1.245,.124)
        taper=.134*chest-.1*waist
        torsoZ=(z-.02)*(.105*chest-.105*waist)
        torsoZ+=front*.018*chest*(.53+.47*smooth(.0,.064,u))
        lift=.009*shoulder*smooth(.081,.185,u)*(1-smooth(1.36,1.416,h))
        reach=.023*shoulder+.025*bell(1.145,.135)
        bulk=.101*shoulder+.397*bell(1.153,.076)+.222*bell(1.018,.068)
        axis=.22+.219*(1.187-h)
    upperX=reach+bulk*(u-axis)
    upperZ=bulk*(z+.014-.177*np.maximum(0,1.119-h))
    bodyX=u+upper*arm*upperX+(1-arm)*u*taper*(1-smooth(1.337,1.416,h))
    bodyZ=z+upper*arm*upperZ+(1-arm)*torsoZ*(1-smooth(1.337,1.416,h))

    # Quads and calves expand about each leg's own axis, with ankle and knee relief.
    quad=bell(.632,.108)*(.196 if m else .19)
    calf=bell(.327,.092)*(.096 if m else .094)
    leg=(1-arm)*smooth(.16,.233,h)*(1-smooth(.686,.785,h))
    legX=quad*(u-(.083 if m else .099))+calf*(u-(.122 if m else .156))
    legZ=quad*(z-.005)+calf*(z+.04)
    bodyX+=leg*legX*smooth(.0,.055,u)
    bodyZ+=leg*legZ
    if m:
        # Keep the new volume in the same coordinate system as the kit.
        # Taper before the neck, groin and hands. Support both sides of
        # the jersey with a single continuous surface over the sternum.
        torso=(1-arm)*(1-smooth(1.33,1.395,h))
        support=np.exp(-((u-.065)/.075)**2)
        bodyZ+=torso*front*bell(1.198,.076)*(.011+.012*support)
        bodyX+=torso*u*bell(1.196,.083)*.042
        # Broad hip extension merges into the hamstrings rather than
        # inflating the waistband or displacing either leg axis.
        rear=1-smooth(-.089,.024,z)
        seat=bell(.813,.099)
        contour=.68+.32*np.exp(-((u-.082)/.073)**2)
        bodyZ-=torso*rear*seat*contour*.021
        bodyX+=torso*u*.015*seat
        thigh=bell(.620,.132)*.061
        lower=bell(.329,.089)*.026
        strength=(1-arm)*smooth(.18,.234,h)*(1-smooth(.70,.784,h))
        bodyX+=strength*smooth(.0,.053,u)*(thigh*(u-.108)+lower*(u-.121))
        bodyZ+=strength*(thigh*(z-.013)+lower*(z+.035))
        # Round the shoulder cap and carry its line towards the elbow.
        cap=bell(1.288,.081)*smooth(.090,.202,u)
        lift+=.007*cap
        bodyX+=.009*cap+.008*arm*bell(1.098,.138)
        bodyZ+=.066*cap*(z+.010)
        # Bring the forearm in about the elbow, with less lateral sweep
        # through the wrist. Feather where the elbow meets the upper arm.
        limb=smooth(.188,.238,outside)*smooth(.59,.68,y)
        limb*=np.maximum(smooth(.225,.285,outside),smooth(.915,1.012,y))
        sweep=limb*smooth(1.132,.99,h)
        angle=.148*sweep
        du,dh=bodyX-.216,h-1.024
        bodyX+=du*(np.cos(angle)-1)+dh*np.sin(angle)
        lift+=dh*(np.cos(angle)-1)-du*np.sin(angle)
        lift+=limb*(.013*smooth(1.32,1.03,h)+.016*smooth(1.02,.824,h))
        palm=smooth(.878,.809,h)*limb
        bodyX+=palm*(.029*(.825-h)-.062*(bodyX-.235))
        bodyZ-=palm*.064*(z-.013)
        lift+=palm*.075*(.835-h)
    return np.stack((np.sign(x)*bodyX,h+lift,bodyZ),axis=-1)
