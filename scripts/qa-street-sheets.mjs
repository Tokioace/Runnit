// Compact review sheets for the offline fixtures. Only read the named
// synthetic browser outputs. Never include app storage or diagnostic logs.
import {createRequire} from 'node:module'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const {chromium}=createRequire(import.meta.url)(process.env.STREET_QA_PLAYWRIGHT||'playwright')
const root=resolve(process.argv[2])
const browser=await chromium.launch({executablePath:process.env.STREET_QA_BROWSER})
try{
  const page=await browser.newPage({offline:true})
  async function sheet(name,files,width){
    const sources=await Promise.all(files.map(async file=>
      'data:image/png;base64,'+await readFile(resolve(root,file+'.png'),'base64')))
    const result=await page.evaluate(async ({sources,width})=>{
      const images=await Promise.all(sources.map(async src=>{
        const image=new Image()
        image.src=src
        await image.decode()
        return image
      }))
      const canvas=document.createElement('canvas')
      const heights=images.map(image=>Math.round(image.height*width/image.width))
      canvas.width=images.length*(width+4)
      canvas.height=Math.max(...heights)+4
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#05172c'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.imageSmoothingQuality='high'
      images.forEach((image,i)=>ctx.drawImage(image,i*(width+4)+2,2,width,heights[i]))
      return canvas.toDataURL('image/webp',.86).split(',')[1]
    },{sources,width})
    await writeFile(resolve(root,name+'.webp'),Buffer.from(result,'base64'))
  }
  for (const width of [320,390]) {
    await sheet('training-consent-'+width,['training/ready-'+width,'training/safety-only-'+width],width)
  }
  await sheet('training-access',['training/unknown-slot-390','training/missing-slot-390','training/missing-slot-320'],300)
  await sheet('finish',['training/history-ghost-finish-390','training/route-card-390','training/history-ghost-finish-insets-390','training/route-card-320'],222)
  await sheet('map',['map/map-classic-denied-390','map/map-classic-ready-390','map/map-retry-390','map/map-list-390'],260)
  await sheet('account',['account/account-profile','account/account-creator'],240)
  await sheet('retry',['login/ios-sim-retry-320','login/ios-sim-retry-390'],280)
  await sheet('team-colors',['studio/team-Zak-color','studio/team-Zoe-color'],390)
  await sheet('team-extras',['studio/team-Zoe-hoops','studio/team-Zoe-plain'],300)
  await sheet('rankings-return',['rankings/rankings-return-320','rankings/rankings-return-390'],320)
  await sheet('replay-compact',['duel/60-replay-320','duel/60-peer-replay-320'],320)
  await sheet('duel-interrupted',['duel/100-result','duel/100-peer-result'],390)
  await sheet('replay-start',['duel/60-peer-start-Zak','duel/60-start-Zoe'],320)
  await sheet('replay-drive',['duel/60-peer-drive-Zak','duel/60-drive-Zoe'],320)
  await sheet('replay-line',['duel/60-peer-line-Zak','duel/60-line-Zoe'],320)
  await sheet('replay-team',['duel/60-peer-team-Zak','duel/60-team-Zoe'],390)
  // The same scenes, in the same order, at both viewport sizes. Keep
  // unscaled rows in a separate artifact and only use named test captures.
  const groups=[
    ['menus','home races-solo races-ghost races-live trial stadium'],
    ['menus','reaction rivals track-draft track-confirm solo-tip loading'],
    ['studio','creator creator-second outfit-backup settings intro-title tutorial'],
    ['map','map-classic-denied map-classic-ready map-retry map-ready map-list map-host'],
    ['training','running history history-ghost-finish route-card history-explorer history-explorer-profile'],
    ['realtime','realtime-list realtime-private realtime-abandoned realtime-pending finish-waiting finish-pair'],
    ['rankings','rankings rankings-versus rankings-records rankings-ladder rankings-rivals rankings-100'],
    ['rankings','rankings-loading rankings-error rankings-empty rankings-unavailable ranking-consent ranking-private'],
    ['history','history-profile history-all history-detail history-duel history-week history-trend'],
    ['history','stats-empty stats-60 history-empty-form profile-clock dna-history history-goal-close'],
    ['training','ready permission history-ghost finish history-explorer-cleared history/history-week-legacy-link'],
    ['calendar','calendar calendar-detail calendar-denied calendar-retry calendar-empty calendar-switched'],
    ['gps-duel','map/map-missing map/map-poor map/map-stale realtime/realtime-silent-offer realtime/finish-stale realtime/realtime-list-unavailable'],
    ['identity','studio/profile rankings/dna-form history/history-older-form rankings/dna-consent rankings/ranking-uncertain rankings/rankings-guest'],
    ['duel-entry','map/guest-empty map/map-poor map/map-stale map/map-ready legacy/legacy-host legacy/active-host'],
    ['duel-pair','legacy/paired-host legacy/paired-peer'],
    ['duel-ready','legacy/ready-checking legacy/ready-retry']
  ]
  await mkdir(resolve(root,'design'),{recursive:true})
  for(const [index,[area,names]] of groups.entries()){
    for(const width of [320,390]){
      const files=names.split(' ').map(scene=>(scene.includes('/')?scene:area+'/'+scene)+'-'+width)
      await sheet('design/'+String(index+1).padStart(2,'0')+'-'+area+'-'+width,files,width)
    }
  }
  await sheet('design/ghost-compact',['races-solo','saved-solo','races-ghost','saved-ghost'].map(name=>'menus/'+name+'-320'),320)
  // Compare unavailable and healthy clock probes before the shared start.
  await sheet('design/duel-60',['lobby','peer-lobby','countdown','live','waiting','result'].map(name=>'duel/60-'+name),390)
}finally{await browser.close()}
