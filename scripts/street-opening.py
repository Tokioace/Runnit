"""RUNNIT • Slipstream. Original 120 bpm, 8-bar title score and entrance crowd.
Usage: python3 scripts/street-opening.py [optional WAV output directory]
All signals synthesized here, no sample inputs. Requires numpy, scipy, ffmpeg.
"""
import sys
import subprocess
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io.wavfile import write

sr=44100
rng=np.random.default_rng(1086)
tau=2*np.pi
def time(n):
    return np.arange(round(n*sr))/sr
def env(t,attack,release):
    return np.minimum(np.clip(t/attack,0,1),np.clip((t[-1]-t)/release,0,1))
def filt(x,band):
    return signal.sosfilt(signal.butter(2,band,fs=sr,btype='bandpass',output='sos'),x)
def air(t,lo,hi):
    x=filt(rng.normal(size=len(t)),[lo,hi])
    return x/np.std(x)
def hz(n):
    return 440*2**((n-69)/12)
def put(bus,start,x,pan=0):
    i=round(start*sr)
    n=min(len(bus)-i,len(x))
    if n>0:
        bus[i:i+n]+=x[:n,None]*np.sqrt([1-pan,1+pan])
def echoes(bus,times):
    out=bus.copy()
    for dt,gain in times:
        jump=round(dt*sr)
        out[jump:]+=gain*bus[:-jump,::-1]
    return out
def render(name,mix):
    out=Path(__file__).resolve().parents[1]/'public/street'/(name+'.mp3')
    if len(sys.argv)>1:
        write(str(Path(sys.argv[1])/(name+'.wav')),sr,(mix*32767).astype('<i2'))
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(sr),'-ac','2','-i','-',
        '-c:a','libmp3lame','-b:a','160k','-metadata','artist=RUNNIT','-metadata','title='+name.title(),str(out)],
        input=mix.astype('<f4').tobytes(),check=True)

def opening():
    drums,low,wide,hook,fx=[np.zeros((16*sr,2)) for _ in range(5)]
    pump=np.ones(len(drums))
    def kick(s,v=1):
        t=time(.38)
        thud=np.sin(tau*(49*t+2.17*(1-np.exp(-87*t))))
        hit=1.48*thud*np.exp(-11*t)+.47*air(t,1200,6000)*np.exp(-340*t)
        put(drums,s,v*.78*np.tanh(hit)*env(t,.0006,.03))
        at=round(s*sr)
        pump[at:at+len(t)]*=1-v*.74*np.exp(-14*t)
    def snare(s,v=1):
        t=time(.27)
        ring=np.sin(tau*(178*t+1.23*(1-np.exp(-98*t))))*np.exp(-23*t)
        x=air(t,1100,9100)*(.55*np.exp(-t*14)+.46*np.exp(-np.mod(t,.009)*190-t*46))
        put(drums,s,.68*v*np.tanh(1.2*ring+x)*env(t,.001,.056))
        for pan in [-.72,.72]:
            put(drums,s+.012+.004*pan,v*.14*air(t,730,6800)*np.exp(-t*19),pan)
    def bass(s,n,d):
        t=time(d)
        phase=tau*hz(n)*(t+.00091*(1-np.exp(-155*t)))
        sub=.59*np.sin(phase)
        edge=np.sin(phase*2+2.4*np.sin(phase)*np.exp(-t*14))
        layer=.28*np.tanh(2.1*edge+np.sin(phase*3.012))
        put(low,s,(sub+layer)*env(t,.005,.033))
    def chord(s,notes,d,vol,rise=.01):
        t=time(d)
        for k,n in enumerate(notes):
            for pan in [-.83,.83]:
                p=tau*hz(n)*(t*(1+.0052*pan)+.00013*np.sin(31*t+k))
                saw=sum(np.sin(h*p+pan*.15*h)/h for h in range(1,13))
                put(wide,s,.093*vol*env(t,rise,.065)*saw,pan)
    def pluck(s,n,d,v=1,pan=0):
        t=time(d+.095)
        ph=tau*hz(n)*(t-.0018*np.exp(-t*94)+.00011*np.sin(33*t))
        x=np.sin(ph+.82*np.sin(2.003*ph)*np.exp(-12*t))
        x+=.43*np.sin(2.005*ph)+.23*np.sin(3.008*ph)+.31*np.sin(.994*ph)
        put(hook,s,.222*v*env(t,.004,.094)*np.exp(-t*2.7)*x,pan)
    def sweep(s,d,v,reverse=False):
        t=time(d)
        u=t/d if reverse else 1-t/d
        for pan in [-.76,.76]:
            x=air(t,340,3600)+air(t,5600,13400)*u
            put(fx,s,x*(u**2.2)*env(t,.012,.014)*v,pan)
    # Scan • two syncopated answers as Zak and Zoe appear.
    kick(0,.82)
    sweep(0,.73,.079,True)
    chord(0,[50,55,58,65,69],1.96,.68,.26)
    bass(.72,31,.64)
    for k,n in enumerate([79,86,81,82,74,77]):
        pluck(.75+.1875*k,n,.11,.73,(-1)**k*.44)
    kick(2)
    bass(2,39,.63)
    bass(2.75,39,.235)
    bass(3,34,.5)
    snare(2.5)
    snare(3.5)
    kick(2.75,.74)
    kick(3.125)
    chord(2,[51,58,62,67],.68,1)
    chord(2.75,[53,58,62,69],.52,1)
    for i,n in enumerate([74,77,79,82,81,77,74]):
        pluck(2+[0,.25,.375,.75,1,1.375,1.625][i],n,.15,.96,.29*(-1)**i)
    # Starting lights. Snare roll tightens, then two sixteenths of space.
    chord(4,[53,60,63,67,69],1.73,.79,.53)
    for i in range(3):
        kick(4.25+.5*i,.72)
        bass(4.25+.5*i,29,.19)
    for i in range(12):
        snare(4.75+i*.078125,.145+.035*i)
    sweep(4,1.794,.145,True)
    # Breakbeat and wide synth hook. The two close-ups cut across the beat.
    for j in [0,1]:
        start=6+2*j
        for i in ([0,3,6,8,11,14] if j==0 else [0,3,7,8,10,14]):
            kick(start+i/8,.75 if i%2 else 1)
        for i in [2,4,7,10,12,15]:
            snare(start+i/8,1 if i in (4,12) else .23)
        for k in range(16):
            t=time(.175)
            put(drums,start+k/8+.006*(k%2),(.126 if k%4==2 else .064)*air(t,6650,16200)*np.exp(-t*(17 if k%4==2 else 52)),.41*(-1)**k)
    for at,root,notes in [(6,31,[55,58,62,69]),(7,34,[53,58,62,65]),(8,39,[51,58,62,67]),(9,29,[53,57,60,67])]:
        bass(at,root,.34)
        bass(at+.375,root+12,.185)
        bass(at+.625,root,.35)
        chord(at,notes,.345,.9)
        chord(at+.375,notes,.184,.9)
        chord(at+.625,notes,.37,.9)
    for i,n,d in [(0,79,3),(3,74,2),(6,82,2),(8,81,3),(11,77,2),(14,74,1),
                  (16,79,2),(19,82,3),(22,86,1),(24,84,3),(27,81,2),(30,77,2)]:
        pluck(6+i/8,n,d/8,1.06)
        pluck(6+i/8+.006,n-12,d/8,.76,-.23)
    sweep(6,.94,.096)
    sweep(8,.42,.108)
    sweep(9,1,.119,True)
    # Ribbon, flash, logo. Leave the centre channel clear for the spoken tag.
    kick(10)
    bass(10,31,.92)
    chord(10,[55,58,62,69,74],.96,1.35)
    sweep(10,1.61,.12)
    for i,n in enumerate([86,82,81,79,74,70,67,62]):
        pluck(10+.094*i,n,.096,.76,(-1)**i*.51)
    sweep(11,.97,.097,True)
    kick(12)
    bass(12,31,.53)
    chord(12,[50,55,58,65],1.49,.77)
    for i,n in enumerate([79,86,81,82]):
        pluck(13.25+i*.125,n,.125,.86)
    snare(13.5,.7)
    kick(14)
    chord(14,[50,55,59,62,69],1.67,.88)
    bass(14,31,.74)
    sweep(14,1.15,.079)
    pluck(14,86,.65,1)
    pluck(14.03,79,.78,.85)
    full=time(16)
    mix=drums+fx+(low+echoes(wide,[(.023,.21),(.25,.12)])+echoes(hook,[(.1875,.29),(.375,.16),(.75,.075)]))*pump[:,None]
    mix=echoes(mix,[(.041,.048),(.086,.042),(.145,.042)])
    duck=np.interp(full,[0,12.27,12.48,13.13,13.28,14.2,16],[1,1,.41,.41,1,1,0])
    render('slipstream',.88*np.tanh(mix*1.36)*duck[:,None])




def crowd():
    """Terraces, a few nearby voices, hand claps and whistles. No fanfare."""
    t=time(2.84)
    mix=np.zeros((len(t),2))
    rand=rng.uniform
    for i in range(16):
        # A diffuse bank of distant, moving vowel formants.
        x=rng.normal(size=len(t))
        band=rand(.77,1.3)
        diffuse=sum(w*filt(x,[a*band,b*band]) for a,b,w in
                    [(260,500,1.05),(520,830,1.5),(1060,1560,.9),(2150,3800,.47),(4500,8840,.15)])
        movement=1+.14*np.sin(tau*t*rand(.52,1.79)+i)
        put(mix,rand(0,.1),.093*diffuse*movement,rand(-1,1))
    # Individual supporters. Vocal folds excite different formants as pitch bends.
    for i in range(104):
        s=rand(.01,.56) if i<76 else rand(.62,1.83)
        dur=rand(.46,1.64)
        u=time(dur)
        f=rand(157,353)
        bend=np.interp(u/dur,[0,.09,.28,.7,1],[.81,1,rand(1.16,1.87),rand(1,1.54),.85])
        pitch=f*bend*(1+.024*np.sin(tau*rand(4,8)*u)+.027*np.interp(u,time(dur)[::1050],rng.normal(size=len(u[::1050]))))
        scale=rand(.86,1.22)
        wave=tau*np.cumsum(pitch)/sr
        tone=np.zeros(len(u))
        for h in range(1,10):
            partial=pitch*h/scale
            v=.17/h+.64*np.exp(-((partial-710)/232)**2)+.32*np.exp(-((partial-1270)/288)**2)+.15*np.exp(-((partial-2660)/410)**2)
            tone+=np.sin(h*wave)*v
        put(mix,s,tone*env(u,.069,dur*.32)*rand(.021,.055),rand(-.89,.89))
    for s,pan,f in [(.016,-.6,325),(.26,.65,254),(.87,-.25,287)]:
        u=time(.88)
        p=f*np.interp(u,[0,.12,.29,.5,.75,.88],[.86,1.4,1.95,1.89,1.37,1.2])
        phase=tau*np.cumsum(p*(1+.015*np.sin(32*u)))/sr
        put(mix,s,.178*(np.sin(phase)+.28*np.sin(phase*2))*env(u,.08,.28),pan)
    for s,pan in [(.45,.3),(.72,-.78),(1.6,.41)]:
        u=time(.37)
        f=rand(1650,2220)*(1+.025*np.sin(110*u)-.24*np.exp(-u*21)-.09*(u/.37)**3)
        put(mix,s,.11*env(u,.048,.12)*np.sin(tau*np.cumsum(f)/sr),pan)
    for i in range(48):
        start=rand(0,.46)
        spacing=rand(.165,.318)
        pan=rand(-1,1)
        level=rand(.045,.151)
        u=time(.052)
        clap=.83*air(u,900,7400)+.76*air(u,880,1710)
        clap*=env(u,.0006,.009)*(np.exp(-u*174)+.47*np.exp(-np.abs(u-.007)*279))
        for s in np.arange(start,2.7,spacing):
            put(mix,s+rand(0,.016),clap*level,pan)
    for i in range(2):
        u=time(.52)
        ir=air(u,210,6300)*np.exp(-u*7.7)
        ir[:1800]=0
        mix[:,i]+=.47*signal.fftconvolve(mix[:,i],ir/np.linalg.norm(ir))[:len(t)]
    shape=np.interp(t,[0,.011,.14,.4,.99,1.43,2.44,2.84],[0,.32,.82,1,.95,.8,.18,0])
    render('terraces',.86*np.tanh(1.12*mix)*shape[:,None])


if __name__=='__main__':
    opening()
    crowd()
