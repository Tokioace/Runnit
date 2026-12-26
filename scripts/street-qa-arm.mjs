// Keep the local reaction clock deterministic. Leave UUIDs, credentials
// and every other source of entropy intact, even when pressing Enter fails.
export async function armForReplay(page,pad){
  await page.evaluate(()=>{
    const draw=crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues=buffer=>buffer instanceof Uint32Array && buffer.length===1 ? buffer.fill(0) : draw(buffer)
  })
  try { await pad.press('Enter') }
  finally { await page.evaluate(()=>{delete crypto.getRandomValues}) }
}
