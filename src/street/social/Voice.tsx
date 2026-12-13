import { useLayoutEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';

const limit = 10_000;

export default function Voice({send,busy}:{send:(data:string,nonce:string,done:()=>void)=>void,busy:boolean}) {
  const [phase,setPhase]=useState<'idle'|'permission'|'live'|'encoding'>('idle');
  const [elapsed,setElapsed]=useState(0);
  const [error,setError]=useState('');
  const [playable,setPlayable]=useState(false);
  const [clip,setClip]=useState('');
  const clipId=useRef('');
  const panel=useRef<HTMLDivElement>(null);
  const current=useRef<MediaRecorder>();
  const timer=useRef<number>();
  const clock=useRef<number>();
  const owner=useRef(0);

  function release(discard=true) {
    window.clearTimeout(timer.current);
    window.clearInterval(clock.current);
    if(discard)owner.current++;
    const recording=current.current;
    current.current=undefined;
    if(!recording)return;
    try {
      if(recording.state!=='inactive')recording.stop();
    } catch {
      if(!discard) {
        owner.current++;
        setError('Aufnahme konnte nicht beendet werden. Bitte erneut versuchen.');
        setPhase('idle');
      }
    } finally {
      recording.stream.getTracks().forEach(t=>t.stop());
    }
  }

  function cancel(){
    release();
    setPhase('idle');
    panel.current?.querySelector('audio')?.pause();
  }

  function finish(){
    if(!current.current)return;
    setPhase('encoding');
    release(false);
  }

  useLayoutEffect(()=>{
    // A native disclosure stays mounted while closed. Retire both the
    // pending permission and the recorder before a late grant can land.
    const tray=panel.current?.closest('details');
    const changed=()=>{if(document.hidden||!tray?.open)cancel()};
    const observer=new MutationObserver(changed);
    if(tray)observer.observe(tray,{attributes:true,attributeFilter:['open']});
    document.addEventListener('visibilitychange',changed);
    window.addEventListener('pagehide',cancel);
    return ()=>{
      observer.disconnect();
      document.removeEventListener('visibilitychange',changed);
      window.removeEventListener('pagehide',cancel);
      release();
    };
  },[]);

  if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined') return <p>Sprachnachrichten sind in diesem Browser nicht verfügbar.</p>;
  const visible=()=>!document.hidden && panel.current?.closest('details')?.open;
  async function record() {
    if(phase!=='idle'||busy||!visible())return;
    const generation=++owner.current;
    const owns=()=>generation===owner.current;
    const fail=(message:string)=>{
      if(!owns())return;
      cancel();
      setError(message);
    };
    setPhase('permission');setError('');setClip('');setPlayable(false);setElapsed(0);
    let stream:MediaStream|undefined;
    try {
      const player=document.createElement('audio');
      const mimeType=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus']
        .find(type=>MediaRecorder.isTypeSupported(type)&&player.canPlayType(type));
      if(!mimeType){fail('Audioformat nicht unterstützt.');return;}
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!owns()||!visible()) {
        stream.getTracks().forEach(t=>t.stop());
        if(owns())cancel();
        return;
      }
      const chunks:Blob[]=[];
      const recorder=new MediaRecorder(stream,{audioBitsPerSecond:32000,mimeType});
      current.current=recorder;
      recorder.ondataavailable=e=>{if(owns())chunks.push(e.data)};
      recorder.onstop=()=>{
        if(!owns())return;
        // The input can end by itself, e.g. when disconnecting a headset.
        if(current.current===recorder)release(false);
        if(!owns())return;
        setPhase('encoding');
        const blob=new Blob(chunks,{type:recorder.mimeType.split(';')[0]});
        if(!blob.size || blob.size>160000) {fail('Aufnahme leer oder zu groß. Bitte erneut versuchen.');return;}
        const reader=new FileReader();
        reader.onerror=()=>fail('Vorschau konnte nicht geladen werden.');
        reader.onload=()=>{
          if(!owns())return;
          clipId.current=crypto.randomUUID();
          setClip(String(reader.result));
          setPhase('idle');
        };
        reader.readAsDataURL(blob);
      };
      recorder.onerror=()=>fail('Aufnahme fehlgeschlagen.');
      recorder.start();
      const start=performance.now();
      setPhase('live');
      clock.current=window.setInterval(()=>{
        if(owns())setElapsed(Math.min(limit,performance.now()-start));
      },100);
      timer.current=window.setTimeout(()=>{if(owns())finish()},limit);
    } catch {
      stream?.getTracks().forEach(t=>t.stop());
      fail('Mikrofon nicht verfügbar.');
    }
  }

  return <div ref={panel} className="soc-tools soc-voice" data-phase={phase} data-clip={!!clip}>
    {phase==='permission'&&<>
      <span role="status">Mikrofon freigeben …</span>
      <button className="aero-button" onClick={cancel}>Abbrechen</button>
    </>}
    {phase==='live'&&<>
      <div className="soc-rec">
        <b><Mic size={17} aria-hidden/>Aufnahme</b>
        <span role="timer">{(elapsed/1000).toFixed(1).replace('.',',')} / 10 s</span>
        <progress value={elapsed} max={limit} aria-label="Aufnahmedauer"/>
      </div>
      <button type="button" className="aero-button" onClick={finish}><Square size={14} fill="currentColor"/>Stopp</button>
      <small>Zuklappen verwirft die Aufnahme.</small>
    </>}
    {phase==='encoding'&&<span role="status">Vorschau wird vorbereitet …</span>}
    {phase==='idle'&&!clip&&<button className="aero-button" disabled={busy} onClick={record}><Mic size={16}/> Stimme · 10 s</button>}
    {clip&&<>
      <audio controls preload="auto" aria-label="Sprachnachricht vor dem Senden anhören" src={clip}
        onCanPlay={()=>setPlayable(true)}
        onError={()=>{
          setPlayable(false);
          setClip('');
          setError('Vorschau nicht abspielbar. Bitte erneut aufnehmen.');
        }}/>
      {!playable&&<small role="status">Bitte die Vorschau laden oder abspielen.</small>}
      <button className="aero-cta" disabled={busy||!playable} onClick={()=>send(clip,clipId.current,()=>setClip(''))}>Clip senden</button>
      <button className="aero-button" disabled={busy} aria-label="Verwerfen" onClick={()=>setClip('')}><Trash2 size={16}/></button>
    </>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
