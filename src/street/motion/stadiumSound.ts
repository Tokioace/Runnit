export type Finish = 'win' | 'record' | 'finish' | 'training';
type Stadium = { left: Float32Array; right: Float32Array; rate: number; trim: number };

/** The caller owns activation, mute, visibility and the shared context.
 * Keep crowd synthesis off the animation thread. Use a single disposable
 * worker per celebration, including when leaving before the sound is ready. */
export function playStadium(ctx:AudioContext,kind:Finish,volume:number):()=>void {
  const silent=()=>{};
  if(!Number.isFinite(volume)||volume<=0||ctx.state==='closed') return silent;
  let worker:Worker|undefined, source:AudioBufferSourceNode|undefined,gain:GainNode|undefined;
  const stop=()=>{
    worker?.terminate(); worker=undefined;
    if(source){
      source.onended=null;
      try { source.stop(); } catch { /* Already stopped or never started. */ }
      source.disconnect();
      source=undefined;
    }
    gain?.disconnect(); gain=undefined;
  };
  try {
    worker=new Worker(new URL('./stadiumWorker.ts',import.meta.url),{type:'module'});
    worker.onerror=stop;
    worker.onmessageerror=stop;
    worker.onmessage=({data}:MessageEvent<Stadium>)=>{
      if(!worker) return;
      worker.terminate(); worker=undefined;
      if(ctx.state==='closed') return;
      try {
        const {left,right,rate,trim}=data;
        const buffer=ctx.createBuffer(2,left.length,rate);
        buffer.getChannelData(0).set(left);
        buffer.getChannelData(1).set(right);
        source=ctx.createBufferSource();
        source.buffer=buffer;
        gain=ctx.createGain();
        gain.gain.value=trim*Math.min(1,volume);
        source.connect(gain).connect(ctx.destination);
        source.onended=stop;
        source.start();
      } catch { stop(); }
    };
    worker.postMessage(kind);
    return stop;
  } catch {
    stop();
    return silent;
  }
}
