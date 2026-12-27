"""RUNNIT • Murr Rush. Render from scratch with Python, numpy, scipy and ffmpeg.
32 bars, 128 BPM. No audio files, MIDI, samples, instruments or network inputs.
Usage: python3 scripts/street-lobby.py [destination.mp3] [optional-master.wav]
"""
from pathlib import Path
import subprocess
import sys
import numpy as np
from scipy import signal
from scipy.io.wavfile import write

rate = 44100
beat = 60/128
size = round(32 * 4 * beat * rate)
pi = np.pi
rng = np.random.default_rng(31175)
drums, bass, keys, lead = [np.zeros((size,2),np.float32) for i in range(4)]
pump = np.ones(size,np.float32)
def clock(length):
    return np.arange(round(length*rate))/rate
def hz(midi):
    return 440*2**((midi-69)/12)
def noise(t,low,high):
    sos = signal.butter(2,[low,high],btype='bandpass',fs=rate,output='sos')
    x = signal.sosfilt(sos,rng.normal(size=len(t)))
    return x/np.std(x)
def put(bus,start,x,pan=0):
    i = round(start*beat*rate)
    at = (i+np.arange(len(x)))%size
    x = x*np.clip((len(x)-1-np.arange(len(x)))/260,0,1)
    bus[at] += x[:,None]*np.sqrt([1-pan,1+pan])
def grid(bar,k):
    return bar*4 + (k + (.094 if k%2 else 0))/4
def kick(start):
    t = clock(.36)
    click = .19*noise(t,2300,7600)*np.exp(-t*410)
    sub = np.sin(2*pi*(49*t+2.55*(1-np.exp(-66*t))))
    put(drums,start,.8*np.tanh(1.7*sub*np.exp(-t*12))+click)
    idx = (round(start*beat*rate)+np.arange(len(t)))%size
    pump[idx] = 1-.71*np.exp(-t*13)
def snare(start,v):
    t = clock(.24)
    tone = np.sin(2*pi*(188*t+.79*(1-np.exp(-90*t))))*np.exp(-t*22)
    clap = sum(np.where(t>u,np.exp(-92*(t-u)),0) for u in [0,.009,.019])
    hiss = noise(t,910,8960)*(.21*clap+.33*np.exp(-t*17))
    put(drums,start,v*np.tanh(tone+hiss)*.64)
def hat(start,v,opened=False):
    t = clock(.23 if opened else .095)
    x = noise(t,6800,15000) + .43*np.sin(2*pi*8330*t+2*np.sin(t*17340))
    put(drums,start,v*x*np.exp(-t*(16 if opened else 53)),rng.uniform(-.45,.45))
def low(start,n,dur):
    t = clock(dur*beat+.056)
    ph = 2*pi*hz(n)*(t+.00088*(1-np.exp(-t*240)))
    env = (1-np.exp(-t*600))*np.exp(-t*1.25)*np.exp(-np.maximum(t-dur*beat,0)*90)
    growl = np.sin(ph+.87*np.sin(ph)*np.exp(-t*7))+.22*np.sin(3*ph)*np.exp(-t*6)
    put(bass,start,.49*env*np.tanh(1.6*growl))
def shine(start,n,dur,vol,pan,soft=False):
    t = clock(dur*beat+.31)
    ph = 2*pi*hz(n)*(t+.00012*np.sin(27*t)+.00086*np.exp(-t*75))
    env = (1-np.exp(-t*(38 if soft else 490)))*np.exp(-t*(1 if soft else 4))
    env *= np.exp(-np.maximum(t-dur*beat,0)*15)
    x = np.sin(ph+(1.15 if soft else 2.45)*np.sin(2.002*ph)*np.exp(-t*14))
    x += .46*np.sin(ph*1.005)+.27*np.sin(2*ph*.998)
    put(keys if soft else lead,start,env*x*vol,pan)
# Voicings in F# minor. Bass drops the octave at the turnaround.
changes = [(30,[57,61,64,68]),(38,[57,61,64,66]),(33,[56,59,61,64]),(28,[54,59,62,68]),
           (30,[57,61,64,68]),(38,[54,57,61,64]),(35,[57,61,62,66]),(37,[56,59,62,65])]
theme = [
 [(0,73,3),(3,76,2),(6,68,4),(12,69,2),(14,73,1)],
 [(2,71,1),(4,69,2),(7,66,5)],
 [(1,64,2),(3,68,1),(6,71,3),(10,73,2),(14,76,2)],
 [(1,74,1),(3,71,2),(6,68,3),(11,66,2),(14,64,1)],
 [(0,73,3),(3,76,2),(6,78,3),(10,80,2),(14,76,1)],
 [(1,73,1),(3,69,2),(6,66,3),(12,64,1)],
 [(0,62,2),(3,66,2),(6,69,2),(9,73,2),(12,71,2)],
 [(1,68,3),(5,65,2),(8,61,3),(14,68,1)]]
for bar in range(32):
    b = bar%8
    root,voicing = changes[b]
    drop = bar in (7,15,23,31)
    air = 16<=bar<20
    for k in ([0,10] if air else [0,6,10] if drop else [0,3,7,10,14] if b%2 else [0,6,8,11]):
        kick(grid(bar,k))
    for k in ([4,10,12,13,14,15] if drop else [4,12]):
        snare(grid(bar,k),.86 if k in [4,12] else .36)
    if not air:
        snare(grid(bar,9),.16)
        for k in range(16):
            if k%2 and k not in (3,7,13,15): continue
            hat(grid(bar,k),(.1 if k%4==2 else .043)*rng.uniform(.8,1.08),k in [6,14])
    notes = [(0,0,5),(6,12,1),(8,0,2),(11,7,2),(14,12,1)] if b%2==0 else [(0,0,3),(3,0,2),(7,7,2),(10,12,3),(14,0,1)]
    for k,n,d in notes:
        if not ((air and k not in [0,8]) or (drop and k>10)):
            low(grid(bar,k),root+n,d/4)
    for i,n in enumerate(voicing):
        shine(bar*4+i*.017,n,2.77 if air else 1.15,.077,(i-1.5)*.49,True)
        shine(grid(bar,6)+i*.009,n+12,.28,.044,(1.5-i)*.54,True)
        if not drop: shine(grid(bar,11)+i*.01,n,.65,.063,(1.5-i)*.37,True)
    if bar<8 or 12<=bar<16 or bar>=24:
        for k,n,d in theme[b]:
            shine(grid(bar,k),n,d/4,.125,.11)
            if bar>=24: shine(grid(bar,k)+.011,n-12,d/4,.063,-.28)
    else:
        for i,k in enumerate([2,5,8,11,14] if not air else [3,9,13]):
            shine(grid(bar,k),voicing[(i+b)%4]+12,.35,.078,(-1)**i*.6)
    if drop:
        t = clock(beat*2)
        put(keys,bar*4+2,noise(t,1300,9500)*.09*(t/t[-1])**3)
# Stereo tap returns wrap past the downbeat into bar one.
for bus in (keys,lead):
    for delay,level in [(.75,.26),(1.5,.12),(2.25,.06)]:
        bus += np.roll(bus[:,::-1],round(beat*rate*delay),axis=0)*level
mix = drums+(bass+keys+lead)*pump[:,None]
mix = np.tanh(mix*1.37)*.91
if len(sys.argv)>2:
    write(sys.argv[2],rate,(32767*mix).astype('<i2'))
out = sys.argv[1] if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'public/street/murr-rush.mp3'
subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(rate),'-ac','2','-i','-',
                '-c:a','libmp3lame','-b:a','144k','-metadata','title=Murr Rush','-metadata','artist=RUNNIT',str(out)],
               input=mix.astype('<f4').tobytes(),check=True)
