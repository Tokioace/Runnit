// A viewport resize can leave Chromium waiting for a frame even after the
// layout has changed. Only the screenshot itself may be retried, once.
export async function captureFinishLayout(prepare, capture, onRetry){
  await prepare()
  try{
    return await capture()
  }catch(error){
    if(error?.name!=='TimeoutError')throw error
    onRetry()
    await prepare()
    return capture()
  }
}

// Browser-side evaluation and DevTools calls can outlive Playwright's
// locator timeout. Only explicit test milestones reset this Node timer.
export async function watchTrainingProgress(run,log=console.log){
  const stalled=Promise.withResolvers()
  let timer,closed=false
  function step(label){
    if(closed)throw Error('Training check already stopped')
    clearTimeout(timer)
    log('[training] '+label)
    timer=setTimeout(()=>{
      closed=true
      stalled.reject(Error('Training check stalled for 180 s at '+label))
    },180000)
  }
  try{
    step('100 m Solo to Ghost')
    return await Promise.race([run(step),stalled.promise])
  }finally{
    closed=true
    clearTimeout(timer)
  }
}
