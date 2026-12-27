"""Render the RUNNIT title stem for the first 1.2932 s slot of arcade-en.
Pass the path for the mono WAV as the only argument. No network or TTS needed.
"""
from pathlib import Path
import sys
import numpy as np
from scipy import signal
from scipy.io import wavfile as w

sr,x=w.read(Path(__file__).with_name("street-vocals")/"logo.wav")
# Closure instants measured on this 22.05 kHz take with Praat.
# The large jump skips the original pause and joins the two syllables.
pulses=np.array([471,681,868,1057,1247,1438,1628,1816,2002,2189,2377,2565,2755,2948,3145,3342,3542,3746,3952,4160,4369,4582,4807,5024,5243,5469,5712,5964,6222,11075,11267,11454,11640,11811,11983,12159,12332,12509,12693,12881,13074,13277])
def filt(x,band):
    return signal.sosfilt(signal.butter(2,band,fs=sr,btype='bandpass',output='sos'),x)

def shout():
    pitches=[118,155,198,215,222,224,202,165,196,160,119]
    dur,scale,rattle,echo=.562,1.043,.175,.21
    # Pitch-synchronous overlap-add. Hold the stressed vowel through the
    # rise, shorten the nasal and keep the last consonant unvoiced.
    rng=np.random.default_rng(905)
    voice=np.zeros(round(sr*1.235))
    cursor=0.01
    t=np.arange(len(voice))/sr
    k=0
    while cursor<dur:
        u=cursor/dur
        f=np.interp(u,np.linspace(0,1,len(pitches)),pitches)*(1+.013*np.sin(cursor*43)+rng.normal()*.009)
        idx=np.interp(u,[0,.13,.31,.52,.61,.66,.702,.779,.98,1],[0,2.35,9,16,18,20,23,30,33,36])
        pitchmark=pulses[round(idx)]
        span=min(215,round(sr/f*1.22))
        pos=round(cursor*sr)
        phase=np.arange(-span,span)
        grain=np.interp(pitchmark+phase*scale*(1+.017*rng.normal()+.201*(u>.785)),np.arange(len(x)),x)
        gain=(.20/(.035+np.std(grain))**.81)*np.interp(u,[0,.15,.57,.69,.8,.99],[.8,1.16,1,.97,.56,.45])
        voice[pos+phase]+=np.hanning(len(phase))*grain*gain*(1+(-1)**k*rattle+rng.normal()*.053)
        k+=1
        cursor+=1/f
    voice=filt(voice,[98,9350])
    voice+=.60*filt(voice,[1200,4200])+.14*filt(voice,[180,410])
    voice=np.tanh(voice*4.2)
    voice+=.60*filt(voice,[2450,5300])
    voice+=.33*filt(rng.normal(size=len(t)),[3700,8620])*np.where(t>dur+.025,np.exp(-np.maximum(t-dur-.025,0)*63),0)
    voice*=np.interp(t,[0,.02,dur+.02,dur+.11,1.23],[0,1,1,0,0])
    # Quiet doubles, two stadium reflections and a diffuse tail.
    mix=voice.copy()
    for delay,vol,ratio in [(.016,.16,1.022),(.028,.127,.981),(.122,echo,.995),(.244,echo*.49,1.017)]:
        mix+=vol*np.interp(t-delay,t*ratio,voice,left=0,right=0)
    ir=filt(rng.normal(size=len(t)),[220,5300])*np.exp(-t*6.6)
    ir[:950]=0
    mix+=.217*signal.fftconvolve(voice,ir/np.linalg.norm(ir))[:len(t)]
    mix=.84*np.tanh(1.57*mix)
    mix[-3308:]*=np.linspace(1,0,3308)
    return mix


if __name__=='__main__':
    w.write(sys.argv[1],sr,shout().astype('float32'))
