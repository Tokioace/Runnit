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
