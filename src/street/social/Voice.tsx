import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';

export default function Voice({send,busy}:{send:(data:string,done:()=>void)=>void,busy:boolean}) {
  const [active,setActive]=useState(false);
  const [error,setError]=useState('');
  const [clip,setClip]=useState('');
  const current=useRef<MediaRecorder>();
  const timer=useRef<number>();
  const owner=useRef(0);
  function close(discard=true) {
    window.clearTimeout(timer.current);
    const recording=current.current;
    if(discard) owner.current++;
    if(recording?.state==='recording') recording.stop();
    recording?.stream.getTracks().forEach(t=>t.stop());
    current.current=undefined;
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden){close();setActive(false)}};
    document.addEventListener('visibilitychange',hide);
    return ()=>{close();document.removeEventListener('visibilitychange',hide)};
  },[]);
  if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined') return <p>Sprachnachrichten sind in diesem Browser nicht verfügbar.</p>;
  async function record() {
    if(active) return;
    const generation=++owner.current;
    setActive(true);setError('');setClip('');
    let stream:MediaStream|undefined;
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(generation!==owner.current) {stream.getTracks().forEach(t=>t.stop());return;}
      const chunks:Blob[]=[];
      const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type=>MediaRecorder.isTypeSupported(type));
      if(!mimeType) throw new Error('Audioformat nicht unterstützt.');
      const recorder=new MediaRecorder(stream,{audioBitsPerSecond:32000,mimeType});
      current.current=recorder;
      recorder.ondataavailable=e=>chunks.push(e.data);
      recorder.onstop=()=>{
        if(generation!==owner.current) return;
        setActive(false);
        const blob=new Blob(chunks,{type:recorder.mimeType.split(';')[0]});
        if(!blob.size || blob.size>160000) {setError('Bitte kürzer aufnehmen.');return;}
        const reader=new FileReader();
        reader.onload=()=>{if(generation===owner.current)setClip(String(reader.result))};
        reader.readAsDataURL(blob);
      };
      recorder.onerror=()=>{if(generation===owner.current){close();setError('Aufnahme fehlgeschlagen.');setActive(false)}};
      recorder.start();
      timer.current=window.setTimeout(()=>close(false),10000);
    } catch {
      stream?.getTracks().forEach(t=>t.stop());
      if(generation===owner.current){setError('Mikrofon nicht verfügbar.');setActive(false);}
    }
  }
  return <div className="soc-tools">
    {active?<button className="aero-button" onClick={()=>{if(current.current) close(false); else {close();setActive(false)}}}><Square size={16}/> Stopp</button>:
      !clip&&<button className="aero-button" onClick={record}><Mic size={16}/> Stimme · 10 s</button>}
    {clip&&<><audio controls src={clip}/><button className="aero-cta" disabled={busy} onClick={()=>send(clip,()=>setClip(''))}>Clip senden</button>
      <button className="aero-button" disabled={busy} aria-label="Verwerfen" onClick={()=>setClip('')}><Trash2 size={16}/></button></>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
