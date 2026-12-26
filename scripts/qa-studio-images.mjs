// Serialized into the browser by Playwright. No Node dependencies.
export async function settleStudioImages(){
  scrollTo(0,0)
  await document.fonts.ready
  // Idle WebGL catalogue captures replace static samples during a resize.
  // Retry only entries whose node or source changed, never broken assets.
  const frame=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
  const decoded=new WeakMap()
  const images=()=>[...document.images].filter(el=>el.isConnected&&(el.currentSrc||el.getAttribute('src')))
  const source=el=>[el.src,el.currentSrc].join('\n')
  await frame()
  for(let pass=0;pass<16;pass++){
    await Promise.all(images().map(async el=>{
      const before=source(el)
      const same=()=>el.isConnected&&source(el)===before
      if(decoded.get(el)===before||!same())return
      try { await el.decode() }
      catch (err) {
        await frame()
        if(!same())return
        const asset=new URL(el.currentSrc||el.src)
        const label=asset.origin===location.origin?asset.pathname:asset.protocol
        throw Error('Image decode failed for '+label+' ('+err.name+')')
      }
      if(same())decoded.set(el,before)
    }))
    await frame()
    if(images().every(el=>decoded.get(el)===source(el)))return
  }
  throw Error('Studio image sources did not settle')
}
