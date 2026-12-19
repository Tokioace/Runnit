// Exercise the real tour, including the distinction between preview and selection.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url=new URL(process.env.STREET_QA_ORIGIN??'http://127.0.0.1:5173')
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.protocol,'http:')
const {chromium}=await import(process.env.STREET_QA_PLAYWRIGHT??'playwright')
const output=process.env.STREET_QA_OUTPUT??await mkdtemp(join(tmpdir(),'tour-'))
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({baseURL:url.origin,isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'})
  const errors=[]
  page.setDefaultTimeout(7500)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>new URL(r.request().url()).origin===url.origin?r.continue():r.abort())
  const dialog=page.getByRole('dialog',{name:'Tutorial'})
  const tap=name=>dialog.getByRole('button',{name,exact:true}).tap()
  const key='runnit.home.sprint'
  const original='distance=50&mode=solo'
  const selection=()=>page.evaluate(k=>sessionStorage.getItem(k),key)
  const jump=page.getByRole('navigation',{name:'Kapitel zu den Rennmodi'})
  await page.goto('/races?distance=50&mode=solo')
  await page.waitForFunction(([k,v])=>sessionStorage.getItem(k)===v,[key,original])
  for(const name of ['Zoe','Zak']){
    await page.goto('/coach')
    await tap(name)
    await tap('Los geht’s')
    for(const [width,height] of [[320,504],[320,568],[375,667],[375,696],[430,932],[844,390],[390,844]]){
      await page.setViewportSize({width,height})
      await page.evaluate(()=>document.fonts.ready)
      await jump.waitFor()
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
      await page.screenshot({path:join(output,name+'-'+height+'.jpg'),quality:90})
      const fits=await dialog.evaluate(el=>{
        const bubble=el.querySelector('section').getBoundingClientRect()
        const visible=[...el.querySelectorAll('button')].every(button=>{
          const rect=button.getBoundingClientRect()
          return rect.width>=44&&rect.height>=44&&rect.top>=0&&rect.bottom<=innerHeight+1&&
            button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))
        })
        const cards=el.querySelector('nav').getBoundingClientRect()
        const coach=el.querySelector('.run-guide').getBoundingClientRect()
        const x=coach.left+coach.width*.54,y=coach.top+coach.height*.24
        return visible&&x>0&&y>0&&x<bubble.left&&y<innerHeight&&
          (x<cards.left||y>cards.bottom)&&(cards.bottom<=bubble.top||cards.right<=bubble.left)
      })
      assert.ok(fits,name+' '+width+'x'+height)
    }
    for(const [label,heading] of [['Street Routes','Street Routes'],['Solo Run','Solo'],['Ghost Run','Ghost'],['1v1-Duell','1v1 auf der Karte']]){
      await tap(label+' erklären')
      await dialog.getByRole('heading',{name:heading,exact:true}).waitFor()
      assert.equal(await selection(),original)
      await tap('Zurück')
      await jump.waitFor()
      assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),label+' erklären')
    }
    await tap('1v1-Duell erklären')
    await page.locator('.sr-race-hero[data-mode="live"]').waitFor()
    if(name==='Zoe')await tap('Tutorial überspringen')
    else await page.keyboard.press('Escape')
    await dialog.waitFor({state:'detached'})
    await page.locator('.sr-race-hero[data-mode="solo"]').waitFor()
    assert.equal(await selection(),original)
  }
  await page.getByRole('button',{name:'100 m',exact:true}).tap()
  await page.getByRole('button',{name:'Ghost',exact:true}).tap()
  await page.waitForFunction(k=>sessionStorage.getItem(k)==='distance=100&mode=ghost',key)
  assert.deepEqual(errors,[])
  console.log('PASS both guides, 14 layouts, eight chapter jumps, X and Escape, prior and new sprint selection')
}finally{await browser.close()}
