import {useEffect,useRef,useState} from 'react'
import {Download,Share2,X} from 'lucide-react'
import { isBundledIosLocation } from '../../lib/authRedirect'
import { timeCardPath, shareDuelCard, shareTrainingCard, shareRouteCard, type TimeCardMode } from '../../lib/timeCardShare'
import './resultCard.css'

// Only these display fields cross the export boundary. Never send a trace,
// a runner, opponent, location, account ID, date or URL to the image encoder.
type Card={route:true,training:true,duel?:false,event:'Street Routes · GPS',time:string,art:'finish'} |
  {route?:false,event:string,time:string,art:'river'|'duel'|'finish'|'skyline-sprint'} & (
  {training:true,duel?:false}|{training?:false,duel:true}|{training?:false,duel?:false}
)

function label({training,duel}:Card){
  return duel?'1v1':training?'Training':'Web-Beta'
}

async function renderCard(props:Card,current:()=>boolean){
  const {event,time,art:scene}=props
  const canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=1080
  const c=canvas.getContext('2d')
  if(!c)throw Error()
  const art=new Image()
  const logo=new Image()
  logo.src='/street/wordmark.svg'
  art.src='/street/'+scene+'.webp'
  await Promise.all([logo.decode(),art.decode(),document.fonts.ready])
  if(!current())throw Error()
  // Keep the complete finish arch above the angled time strip. A square
  // cover crop cuts both arms off the 3:2 training artwork.
  const scale=1080/(props.route ? art.width : Math.min(art.width,art.height))
  const anchor=scene==='duel'||scene==='skyline-sprint'?1:scene==='river'?.77:.5
  if(props.route){c.fillStyle='#001435';c.fillRect(0,0,1080,1080)}
  c.drawImage(art,(1080-scale*art.width)*anchor,0,art.width*scale,art.height*scale)
  const shade=c.createLinearGradient(0,0,0,1080)
  shade.addColorStop(0,'#02458180');shade.addColorStop(.4,'#00123533');shade.addColorStop(1,'#001435ff')
  c.fillStyle=shade;c.fillRect(0,0,1080,1080)
  if(props.route)c.drawImage(logo,46,34,424,109)
  else c.drawImage(logo,52,52,560,144)
  c.save()
  c.transform(1,-.034,-.24,1,0,660)
  const foil=c.createLinearGradient(0,0,0,287)
  foil.addColorStop(0,'#83deff')
  foil.addColorStop(.025,'#097cbe88')
  foil.addColorStop(.36,'#03254cc9')
  foil.addColorStop(.98,'#001431de')
  foil.addColorStop(1,'#52d6ff')
  c.fillStyle=foil;c.fillRect(0,0,1230,287)
  for(let row=0;row<7;row++)for(let col=0;col<6;col++){
    c.fillStyle=(row+col)%2?'#011734bc':'#f3ffffbb'
    c.fillRect(926+col*41,row*41,41,41)
  }
  c.fillStyle='#caff17';c.fillRect(882,0,23,287)
  c.restore()
  c.font='italic 900 61px "Exo 2", sans-serif';c.fillStyle='#caff17'
  c.fillText(event,64,736,734)
  const chrome=c.createLinearGradient(0,759,0,888)
  chrome.addColorStop(0,'#b3edff')
  chrome.addColorStop(.36,'#fff')
  chrome.addColorStop(.54,'#97bad9')
  chrome.addColorStop(.74,'#fff')
  chrome.addColorStop(1,'#9bdbff')
  c.fillStyle=chrome;c.font='italic 900 158px "Exo 2", sans-serif'
  c.fillText(time,60,885,732)
  c.fillStyle='#fff'
  const note='Persönliche Laufzeit  ·  '+label(props)+'  ·  ungeprüft'
  if(props.route){
    c.font='700 44px "Exo 2", sans-serif'
    c.fillText(note,68,1011,944)
  }else{
    c.font='500 33px "Exo 2", sans-serif'
    c.fillText(note,68,988)
  }
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject()))
  canvas.width=canvas.height=1
  if(!current())throw Error()
  return new File([blob],'RUNNIT.png',{type:'image/png'})
}

type Preview={file:File,url:string,ios?:TimeCardMode,path?:string,webShare:boolean,alt:string}

export default function ResultCard(props:Card){
  const modal=useRef<HTMLDialogElement>(null)
  const [card,set]=useState<Preview>()
  const [message,notify]=useState('')
  const [sending,busy]=useState(false)
  const locked=!!card?.ios && sending
  const generation=useRef(0)
  const source=useRef('')
  function release(){
    generation.current++
    if(source.current)URL.revokeObjectURL(source.current)
    source.current=''
  }
  useEffect(()=>release,[])
  if(props.training && props.duel)return null
  if(props.route && typeof window!=='undefined' && isBundledIosLocation(window.location.href) &&
     !timeCardPath(window.location.href,'route'))return null
  const mode=props.route?'route':props.duel===true?'duel':props.training===true?'training':undefined
  async function prepare(){
    const id=++generation.current
    notify('')
    try{
      const bundled=isBundledIosLocation(window.location.href)
      const ios=bundled?mode:undefined
      const path=ios && timeCardPath(window.location.href,ios)
      const allowed=()=>id===generation.current && modal.current?.open===true && (bundled
        ? !!ios && !!path && document.visibilityState==='visible' && timeCardPath(window.location.href,ios)===path
        : !isBundledIosLocation(window.location.href))
      if(!allowed())throw Error()
      const file=await renderCard(props,allowed)
      if(id!==generation.current||!modal.current?.open)return
      if(!allowed())throw Error()
      let webShare=false
      try{webShare=!ios && typeof navigator.share==='function'&&navigator.canShare?.({files:[file]})===true}catch{}
      source.current=URL.createObjectURL(file)
      // A late opponent time may change the next export, never the open one.
      set({file,url:source.current,ios,path,webShare,alt:props.event+' · '+props.time+' · '+label(props)+', ungeprüft'})
    }catch{
      if(id===generation.current)notify('Bild konnte nicht erstellt werden.')
    }
  }
  // Invoke share synchronously on the second gesture. File encoding can
  // otherwise outlast the transient activation window in mobile Safari.
  async function send(){
    if(!card||sending)return
    const id=generation.current
    busy(true)
    notify('')
    try{
      if(card.ios){
        const {ios,path}=card
        const current=()=>id===generation.current && modal.current?.open===true && source.current===card.url &&
          mode===ios && !!path && timeCardPath(window.location.href,ios)===path
        if(!current())throw Error()
        const share=ios==='route'?shareRouteCard:ios==='duel'?shareDuelCard:shareTrainingCard
        const completed=await share(window,card.file,current)
        if(!current())throw Error()
        if(!completed)return
      }else if(card.webShare)await navigator.share({files:[card.file]})
      else return
      if(id===generation.current)modal.current?.close()
    }catch(error){
      if(id===generation.current&&(error as Error)?.name!=='AbortError')
        notify(card.ios?'Teilen ist gerade nicht möglich. Versuche es erneut.':'Teilen blockiert. Du kannst das Bild speichern.')
    }finally{
      if(id===generation.current)busy(false)
    }
  }
  return <>
    <button className="aero-button" aria-haspopup="dialog" onClick={()=>{
      modal.current?.showModal()
      void prepare()
    }}><Share2 size={16}/>{props.route?'Zeitkarte':'Karte teilen'}</button>
    <dialog className="st-card" ref={modal} aria-label="Deine Zeitkarte" aria-busy={locked}
      onCancel={event=>{if(locked)event.preventDefault()}} onClose={()=>{
      if(!modal.current?.open){release();set(undefined);notify('');busy(false)}
    }}>
      <div className="st-card-name">
        <h3>Deine Zeitkarte</h3>
        <button className="aero-glass" aria-label="Zeitkarte schließen" disabled={locked} onClick={()=>modal.current.close()}><X/></button>
      </div>
      {card&&<img src={card.url} alt={card.alt}/>}
      <p role="status">{message||(card?(props.route?'Nur deine Zeit. Ohne Namen, Strecke oder GPS-Spur.':'Ohne Namen, Standort und GPS-Spur.'):'Bild wird erstellt …')}</p>
      <div className="st-card-actions">
        {card?<>{!card.ios&&<a className={card.webShare?'aero-button':'aero-cta'} download={card.file.name} href={card.url}>
          <Download size={18}/>PNG speichern
        </a>}{(card.ios||card.webShare)&&<button className="aero-cta" disabled={sending} onClick={send}><Share2 size={18}/>{card.ios?'Teilen oder sichern':'Teilen'}</button>}</>
        :message&&<button className="aero-cta" onClick={prepare}>Erneut versuchen</button>}
      </div>
    </dialog>
  </>
}
