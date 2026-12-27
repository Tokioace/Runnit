export type ReplayRate=number|'start'
const firstSteps=1500

// Layout cleanup also runs for a look change on the same canvas. Wait
// for React to finish the commit before retiring a detached GL context.
export function releaseDetachedCanvas(node:HTMLCanvasElement,gl:WebGL2RenderingContext){
  queueMicrotask(()=>{
    if(!node.isConnected&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext()
  })
}

export function replaySpeed(rate:ReplayRate,stamp:number){
  return rate==='start'?(stamp<firstSteps ? .25 : 1):rate
}

// Manual quarter speed follows the runner through the whole sprint.
// Both automatic slow cuts can still be exited in a single tap.
export function nextReplaySpeed(pace:number,sprint:boolean){
  if(pace===1)return 2
  if(pace===2)return 5
  if(pace===5)return .5
  if(pace===.5&&sprint)return .25
  return 1
}

// Keep a single time origin across the transition, even if a frame
// straddles the last slow step or arrives late after a stall.
function advance(initial:number,wallTime:number,rate:ReplayRate){
  const speed=replaySpeed(rate,initial)
  if(rate==='start'&&initial<firstSteps){
    const remaining=(firstSteps-initial)/speed
    if(wallTime>=remaining)return firstSteps+(wallTime-remaining)
  }
  return initial+wallTime*speed
}

// Loading can still deliver a set pose. Only a confirmed failure cancels
// the prelude. Notify the active clock without restarting a race in flight.
export class ReplayStart extends EventTarget {
  // One clock per replay. An early paint in one lane cannot release a
  // second lane that is still preparing its own mesh or WebGL context.
  private pending=new Set<object>()
  private failed=new Set<object>()
  // For one or two 3D lanes, enqueue a new frame only after previous
  // draws complete. Never await a GPU or let it own the race clock.
  private draws=new Map<WebGL2RenderingContext,WebGLSync>()
  release(gl:WebGL2RenderingContext){
    const fence=this.draws.get(gl)
    if(!fence)return
    this.draws.delete(gl)
    gl.deleteSync(fence)
  }
  submitted(gl:WebGL2RenderingContext){
    this.release(gl)
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    if(fence)this.draws.set(gl,fence)
  }
  get hasDraws(){return this.draws.size>0}
  busy(){
    for(const [gl,fence] of this.draws){
      if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED)return true
      this.release(gl)
    }
    return false
  }
  private deadline?:number
  // The transport must freeze the same tick as pagehide, including
  // frames coalesced while a previous GPU draw is still pending.
  pause(){this.dispatchEvent(new Event('pause'))}
  get unavailable(){return this.failed.size>0}
  loading=()=>this.pending.size>0&&!this.unavailable
  listen=(refresh:()=>void)=>{
    this.addEventListener('loading',refresh)
    return ()=>this.removeEventListener('loading',refresh)
  }
  private update(lane:object,state:'pending'|'ready'|'failed'){
    const previous=this.loading(),wasUnavailable=this.unavailable
    if(state==='pending')this.pending.add(lane)
    else this.pending.delete(lane)
    if(state==='failed')this.failed.add(lane)
    else this.failed.delete(lane)
    if(!this.pending.size)this.deadline=undefined
    if(previous!==this.loading()||wasUnavailable!==this.unavailable)this.dispatchEvent(new Event('loading'))
  }
  prepare(loading:boolean,lane:object=this){
    this.update(lane,loading?'pending':'ready')
  }
  // Only a request to play starts the bounded wait. A speed change
  // during the same load must not buy another full waiting interval.
  waitUntil(now:number){
    return this.deadline??=now+800
  }
  fail(lane:object=this){
    this.update(lane,'failed')
    this.dispatchEvent(new Event('unavailable'))
  }
}

type Playback={
  model?:ReplayStart
  position:{current:number}
  displayed?:number
  playing:boolean
  duration:number
  firstFinishMs?:number
  rate:ReplayRate
  expanded:()=>boolean
  seek:(time:number)=>void
  stop:(finished:boolean)=>void
}

// The signed position includes only the optional lead-in before Web GO.
// Seeking, speed changes and pause retain a single source of playback time.
export function watchReplay({model,position,displayed,playing,duration,firstFinishMs,rate,expanded,seek,stop}:Playback){
  if(!playing&&position.current>=0)return
  let frame:number|undefined,last=0,next=0
  let start=performance.now(),initial=position.current
  // A tempo change can mount a new clock between two paints. The
  // current position can already be ahead of the committed UI.
  const mountedStamp=displayed??initial
  let retired=false
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  const interval=1000/60
  let retryAfter=150
  let yieldUntil=0
  function canPaint(now:number){
    if(yieldUntil && performance.now()<yieldUntil)return false
    const submitted=model?.hasDraws
    const elapsed=now-(last||start)
    const busy=model?.busy()
    // A stalled two-lane renderer can consume a whole network turn on
    // every draw. A single RAF can already be queued with an old timestamp.
    // Leave 100 ms of actual time for input and consent replies once per
    // delayed pair, even when the driver has missed its retry deadline.
    if(!yieldUntil && firstFinishMs!==undefined && submitted && elapsed>=1000){
      yieldUntil=performance.now()+100
      return false
    }
    // Probe even on a very late frame. Replacing the fence on every
    // missed deadline can queue an entire pair behind a slow driver.
    if(busy){
      if(elapsed<retryAfter)return false
      retryAfter=Math.min(1200,retryAfter*2)
      return true
    }
    retryAfter=150
    // A completed draw may itself have stalled the compositor. Leave
    // one frame for input and network replies. busy() released the fences,
    // so the next tick catches up to the clock without a second yield.
    return !submitted||elapsed<150
  }
  let waiting=playing&&initial<0&&expanded()&&model?.loading()?model.waitUntil(start):0
  function render(now:number){
    if(retired)return
    frame=undefined
    if(document.hidden)return pause()
    if(waiting){
      if(model?.loading()&&now<waiting){
        frame=requestAnimationFrame(render)
        return
      }
      // Paint the first set pose on its own frame. If the model still
      // hasn't arrived, start the position marker at zero instead.
      waiting=0
      start=now
      // Keep the previous negative tick until the GO check below.
      if(model?.loading())initial=0
    }
    const previous=position.current
    position.current=Math.min(duration,advance(initial,Math.max(0,now-start),rate))
    // Opening the dialog changes only the paint cadence.
    const smooth=expanded()&&!reduced.matches
    // Publish GO, the return to normal speed and the first arrival even
    // on skipped frames. A late tick still advances both lanes together.
    const crossed=(previous<0&&position.current>=0)||
      (rate==='start'&&previous<firstSteps&&position.current>=firstSteps)||
      (firstFinishMs!==undefined&&previous<firstFinishMs&&position.current>=firstFinishMs)
    // Allow a quarter of the 60 Hz interval for timestamp jitter. That
    // is half a 120 Hz tick. Keep the target on the original timeline.
    const due=smooth?now+interval/4>=next:now-last>=30
    // Coalesce only ordinary ticks. Keep seeks and race boundaries
    // immediate, and cap the hold if a driver never signals completion.
    if(crossed||position.current===duration||(due&&canPaint(now))){
      yieldUntil=0
      seek(position.current)
      last=now
      // After a stall, skip missed frames instead of queuing.
      next=!crossed&&smooth&&next&&now-next<interval?next+interval:now+interval
    }
    if(position.current<duration)frame=requestAnimationFrame(render)
    else {retire();stop(true)}
  }
  // The supporting pose disappears on failure or reduced motion. Drop
  // only the remaining lead-in, even while paused. Rebase the next
  // animation frame so it cannot put the clock back below zero.
  function skipLeadIn(){
    if(position.current>=0||(!reduced.matches&&!model?.unavailable))return
    waiting=0
    start=performance.now()
    initial=position.current=0
    seek(0)
  }
  if(initial<0){
    model?.addEventListener('unavailable',skipLeadIn)
    reduced.addEventListener('change',skipLeadIn)
    skipLeadIn()
  }
  // A page may enter the back-forward cache before React gets another
  // turn. Retire synchronously, including any already dispatched callback.
  function pause(){
    if(retired)return
    retire()
    // A dialog focus or tap may commit before React applies the last
    // animation update. Reassert the clock with the stop at the same
    // priority, even if a frame already enqueued this exact timestamp.
    if(mountedStamp!==position.current)seek(position.current)
    stop(false)
  }
  function hide(){if(document.hidden)pause()}
  // A scene may return without a matching visibility event. Never count
  // time spent outside RUNNIT or treat a media element as the whole app.
  function sceneChanged(event:Event){if(event.target===document)pause()}
  function retire(){
    retired=true
    if(frame!==undefined)cancelAnimationFrame(frame)
    model?.removeEventListener('pause',pause)
    model?.removeEventListener('unavailable',skipLeadIn)
    reduced.removeEventListener('change',skipLeadIn)
    document.removeEventListener('pause',sceneChanged)
    document.removeEventListener('resume',sceneChanged)
    document.removeEventListener('visibilitychange',hide)
    window.removeEventListener('pagehide',pause)
  }
  if(playing){
    model?.addEventListener('pause',pause)
    window.addEventListener('pagehide',pause)
    document.addEventListener('pause',sceneChanged)
    document.addEventListener('resume',sceneChanged)
    document.addEventListener('visibilitychange',hide)
    if(document.hidden)pause()
    else frame=requestAnimationFrame(render)
  }
  return retire
}
