import {type ReactNode,useEffect,useRef,useState} from 'react'
import {Link,useLocation,useSearchParams} from 'react-router-dom'
import {CalendarClock,Ghost,ArrowUpRight,Check,ChevronLeft,ChevronRight,Crown,Flag,MapPin,MessageCircle,Route,Send,Users,Zap} from 'lucide-react'
import {Wordmark, SprintNumber} from '../ui/Home'
import Runner from '../motion/Runner'
import {Badge,profilePath} from '../social/shared'
import {board,clock,day,events,me,person,stamp} from './data'
import './city.css'

// Photo coordinates, in pixels on track-field.webp. These are illustrative
// paths in the demo, not GPS samples or navigable public courses.
type Point=readonly [number,number]
const position=([x,y]:Point)=>({left:x/850*100+'%',top:y/424*100+'%'})
const locations:Record<string,{anchor:Point,left:number,top:number}>={
  dash:{anchor:[435,162],left:78,top:54},
  bank:{anchor:[337,204],left:22,top:65},
  jet:{anchor:[339,88],left:78,top:25},
  sunset:{anchor:[392,294],left:76,top:84},
  night:{anchor:[190,63],left:20,top:35},
}
const tracks=[
  {id:'dash',name:'Stadion',distance:100},
  {id:'bank',name:'Uferweg',distance:60},
  {id:'jet',name:'City Plaza',distance:50},
]
const spots=tracks.map(t=>({...t,leader:board(t.distance).scores[0]}))
const courses=[
  {name:'Bleichwiese Loop',km:'2,84',up:46,record:'10:21',by:'elena',focus:42,
    start:[330,192],finish:null,
    path:'M330 192 L354 234 374 266 Q396 304 422 338 L438 355 483 391 Q474 359 489 337 Q495 328 521 309 L456 278 Q435 273 394 272 L375 266 Q383 254 400 246 L434 229 437 222 409 205 391 183 417 174 420 166 378 134 Q354 148 343 174 L333 173 Z'},
  {name:'Murrtal Rush',km:'3,42',up:72,record:'13:09',by:'jonas',focus:34,
    start:[484,391],finish:[191,63],
    path:'M484 391 L468 379 Q446 361 433 349 L419 333 Q391 295 375 266 L352 232 330 192 Q322 177 312 170 L298 156 285 146 274 137 264 122 Q255 112 248 105 L232 92 214 80 206 71 191 63'},
  {name:'Altstadt Mile',km:'1,61',up:15,record:'5:37',by:'tim',focus:42,
    start:[265,123],finish:[523,114],
    path:'M265 123 L280 140 298 156 312 170 Q325 179 330 192 L353 231 374 266 Q383 254 402 245 L434 228 436 222 410 205 392 183 418 174 419 162 429 150 Q430 135 446 127 L475 115 496 113 523 114'},
] as const
function RoutePreview({course}:{course:typeof courses[number]}){
  return <>
    <svg className="ct-route" viewBox="0 0 850 424" aria-hidden>
      <path d={course.path}/><path d={course.path}/><path d={course.path}/><path d={course.path} pathLength="100"/>
    </svg>
    <div className="ct-waypoint" data-east={course.start[0]<300} style={position(course.start)}><span>{course.finish?'Start':'Start / Ziel'}</span></div>
    {course.finish&&<div className="ct-waypoint ct-finish" data-east={course.finish[0]<300} style={position(course.finish)}><span>Ziel</span></div>}
  </>
}
function Site({id,active,cup,onClick,children}:{id:string,active:boolean,cup?:boolean,onClick:()=>void,children:React.ReactNode}){
  const {anchor,left,top}=locations[id]
  const point=position(anchor)
  // The text is positioned in the visible frame, the dot is fixed on the
  // photo. The line joins both through the shared 30% / 50% crop origin.
  const x='calc(30% + '+(left-30)+'cqw)',y='calc(50% + '+(top-50)+'cqh)'
  return <div className={'ct-site'+(cup?' ct-cup':'')} data-active={active}>
    <svg className="ct-tether" aria-hidden>
      <line x1={point.left} y1={point.top} x2={x} y2={y}/>
      <line x1={point.left} y1={point.top} x2={x} y2={y}/>
      <circle cx={point.left} cy={point.top} r={active?7:5}/>
    </svg>
    <button className="ct-pin" style={{left:x,top:y}} aria-pressed={active} onClick={onClick}>{children}</button>
  </div>
}
const entries=new Set<string>()
const texts=new Map<string,string[]>()
let vote=-1
function Top({chat=false}:{chat?:boolean}){
  return <header className="ct-head">
    <Link to="/" className="aero-glass sr-icon" aria-label="Home"><ChevronLeft/></Link>
    <Wordmark/>
    <Link to={chat?'/map':'/rivals'} className="aero-glass sr-icon" aria-label={chat?'Karte öffnen':'Crew-Chat'}>{chat?<MapPin/>:<MessageCircle/>}</Link>
  </header>
}
function Join({event}:{event:typeof events[number]}){
  const [yes,set]=useState(entries.has(event.id))
  return <button className={yes?'aero-button':'aero-cta'} aria-pressed={yes} onClick={()=>{
    if(yes)entries.delete(event.id)
    else entries.add(event.id)
    set(!yes)
  }}>{yes?<Check/>:<Users/>}{yes?'Dabei':'Zusagen'} · {event.joined+Number(yes)}/{event.max}</button>
}
function Board(){
  const [q,set]=useSearchParams()
  const routes=useLocation().pathname==='/routes'
  const race=spots.find(s=>s.id===q.get('pin'))??spots.find(s=>s.distance===Number(q.get('distance')))??spots[0]
  const filter=q.get('filter')
  const event=filter==='times'?undefined:events.find(e=>e.id===q.get('pin'))??(filter==='cup'?events[0]:undefined)
  const course=courses[Number(q.get('route'))]??courses[0]
  const focus=routes?course.focus:30
  const selected=event?.id??race.id
  const gap=person(me).records[race.distance]-race.leader.ms
  function select(pin:string,next=filter){
    set({pin,...next?{filter:next}:{}},{replace:true})
  }
  return <main className="aero-page ct">
    <div className="ct-board ct-discovery">
      <Top/>
      <nav className="ct-tabs aero-glass" aria-label="Kartenauswahl">
        <Link aria-current={!routes&&!filter} to={'/map?pin='+selected}>Alle</Link>
        <Link aria-current={!routes&&filter==='times'} to={'/map?filter=times&pin='+race.id}>Rekorde</Link>
        <Link aria-current={!routes&&filter==='cup'} to={'/map?filter=cup&pin='+(event??events[0]).id}>Events</Link>
        <Link aria-current={routes} to="/routes">Routen</Link>
      </nav>
      <section className="ct-air" aria-label="Illustrative Demo-Karte von Backnang">
        <b>Backnang <small>· Demo-Karte</small></b>
        <div className="ct-atlas" data-river={routes&&course===courses[1]} style={{left:focus+'%',transform:'translate(-'+focus+'%,-50%)'}}>
          {routes?<RoutePreview course={course}/>:<>
            {filter!=='cup'&&spots.map(s=><Site key={s.id} id={s.id} active={selected===s.id} onClick={()=>select(s.id)}>
              <Crown size={17}/><span>{s.distance} m<strong>{stamp(s.leader.ms)}</strong></span></Site>)}
            {filter!=='times'&&events.map(e=><Site key={e.id} id={e.id} active={selected===e.id} cup onClick={()=>select(e.id)}>
              <Flag size={17}/><span>{e.title}<strong>{clock(e.time)}</strong></span></Site>)}
          </>}
        </div>
      </section>
      {routes?<section className="aero-glass ct-detail">
        <div className="ct-choices">{courses.map((c,i)=><button key={c.name} className={c===course?'aero-cta':'aero-button'}
          aria-pressed={c===course} onClick={()=>set({route:String(i)},{replace:true})}>{c.km} km</button>)}</div>
        <h1>{course.name}</h1>
        <p><Route size={16}/> {course.up} m Anstieg · Rekord {course.record} · {person(course.by).name}</p>
        <div className="ct-actions"><Link className="aero-button" to={'/community-profile/'+course.by}>Profil</Link><Link className="aero-cta" to="/rivals?room=crew"><MessageCircle/> Crew-Chat</Link></div>
      </section>:event?<section className="aero-glass ct-detail ct-venue" key={event.id}>
        <small><Flag size={15}/> Crew-Event · {event.distance} m</small>
        <h1>{event.title}</h1>
        <p>{event.site} · {day(event.time)} · {clock(event.time)} Uhr</p>
        <div className="ct-actions"><Link className="aero-button" to={'/rivals?room='+event.id}><MessageCircle/>Chat</Link><Join event={event}/></div>
      </section>:<section className="aero-glass ct-detail ct-venue ct-record" key={race.id}>
        <small><Crown size={16}/> Streckenrekord · {race.name}</small>
        <div className="ct-time"><SprintNumber distance={race.distance}/><strong>{stamp(race.leader.ms)}</strong></div>
        <Link className="ct-leader" to={profilePath(race.leader.id)+'?distance='+race.distance} state={{cityPin:race.id}}>
          <Badge name={race.leader.name}/>
          <span>{race.leader.name}<small>{gap===0?'Gleichauf':stamp(gap)+' vor dir'}</small></span>
          <ChevronRight size={17} aria-hidden/>
        </Link>
        <div className="ct-actions"><Link className="aero-button" to={'/leaderboard?distance='+race.distance}>Rangliste</Link>
          <Link className="aero-cta" to={'/demo?duel=1&distance='+race.distance} state={{fromPicker:true,fromMap:true,cityRival:{id:race.leader.id,scope:'global'}}}><Zap fill="currentColor"/>Ghost-Duell</Link></div>
      </section>}
    </div>
  </main>
}
function Post({id,body,children,distance}:{id:string,body:string,children?:ReactNode,distance?:number}){
  const p=person(id)
  return <div className="ct-post" data-self={id===me}>
    <Link aria-label={p.name+' ansehen'} to={profilePath(id)+(distance?'?distance='+distance:'')}>{id===me?<Runner userId={me} head className="soc-badge"/>:<Badge name={p.name}/>}</Link>
    <div><b>{id===me?'Du':p.name}</b> {body}{children}</div>
  </div>
}
function MeetingPoint({event}:{event?:typeof events[number]}){
  const [x,y]=event?locations[event.id].anchor:[412,262]
  // Use the same photo and anchors as the discovery map. The crop follows
  // the venue, including the bridge near the north edge of the aerial.
  const viewport=event?[x-150,y-62,300,124]:[x-232,y-148,464,296]
  return <Link className="ct-meeting" to={event?'/map?pin='+event.id:'/routes'}>
    <div>
      <small>{event?<Flag size={15}/>:<Route size={16}/>}{event?'Treffpunkt':'Street Route'}</small>
      <b>{event?.site??courses[0].name}</b>
      <span>{event?day(event.time)+' · '+clock(event.time)+' Uhr':<>
        {courses[0].km} km · <ArrowUpRight size={15} aria-label="Anstieg"/> {courses[0].up} m
      </>}</span>
    </div>
    <svg viewBox={viewport.join(' ')} aria-hidden="true">
      <image width="850" height="424" href="/street/track-field.webp"/>
      {event?<g fill="#ccff13" stroke="#031e3f" strokeWidth="4">
        <circle cx={x} cy={y} r={31} opacity=".45"/>
        <circle cx={x} cy={y} r={14}/>
      </g>:<path d={courses[0].path} stroke="#caff17" fill="none" strokeWidth="7" strokeLinejoin="round"/>}
    </svg>
    <ChevronRight size={22} aria-hidden/>
  </Link>
}
function Poll({choice,choose}:{choice:number,choose:(index:number)=>void}){
  // One choice per person. The three fictional teammates have voted.
  const totals=[2,1,0].map((n,i)=>n+Number(i===choice))
  const times=[30,60,90].map(minutes=>clock(events[0].time+60000*minutes))
  const leaders=times.filter((_,i)=>totals[i]===Math.max(...totals))
  return <div className="aero-glass ct-poll">
    <div><b><CalendarClock size={18} aria-hidden/>Startzeit · {day(events[0].time)}</b>
      <span><Users size={15} aria-hidden/>{choice<0?3:4} / 4</span></div>
    <div>{times.map((time,i)=><button key={time} aria-pressed={choice===i}
      aria-label={time+' Uhr · '+totals[i]+(totals[i]===1?' Stimme':' Stimmen')}
      className={choice===i?'aero-cta':'aero-button'} onClick={()=>{vote=choice===i?-1:i;choose(vote)}}>
      <span>{time}{choice===i&&<Check size={15} aria-hidden/>}</span>
      <span className="ct-tally" aria-hidden>{Array.from({length:4},(_,j)=><i key={j} data-filled={j<totals[i]}/>)}</span>
    </button>)}</div>
    <small role="status">{choice<0?'Wann laufen wir die Runde?':leaders.length>1?'Gleichstand · '+leaders.join(' und '):leaders[0]+' Uhr führt mit '+Math.max(...totals)+' Stimmen'}</small>
  </div>
}
function Chat(){
  const [q]=useSearchParams()
  const partner=person(q.get('to')??'')
  const direct=partner.id===me?undefined:partner.id
  const room=direct||events.find(e=>e.id===q.get('room'))?.id||'crew'
  const event=events.find(e=>e.id===room)??events[0]
  const group=room==='crew'
  const active=direct?person(direct).name:group?'Murr Crew':event.title
  const [choice,choose]=useState(vote)
  const [messages,show]=useState(()=>texts.get(room)??[])
  const feed=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(messages.length)feed.current?.scrollTo(0,feed.current.scrollHeight)
  },[messages])
  const send=(text:string)=>{
    const next=[...messages,text].slice(-30)
    texts.set(room,next)
    show(next)
  }
  return <main className="aero-page ct ct-social">
    <div className="ct-board">
      <Top chat/>
      <nav className="ct-tabs aero-glass" aria-label="Chats">
        <Link aria-current={group} to="/rivals">Crew</Link>
        <Link aria-current={room==='sunset'} to="/rivals?room=sunset">Sunset</Link>
        <Link aria-current={room==='night'} to="/rivals?room=night">Night</Link>
        <Link aria-current={!!direct} to={'/rivals?to='+(direct||'jonas')}>{direct?active:'JonasM'}</Link>
      </nav>
      <div className="ct-banner">
        {group?<button type="button" className="ct-jump" aria-label={active+' · Zur Abstimmung · '+(choice<0?3:4)+' von 4'} onClick={()=>{
          const poll=feed.current?.querySelector<HTMLDivElement>('.ct-poll')
          if(!poll)return
          poll.scrollIntoView({block:'nearest'})
          poll.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus({preventScroll:true})
          if(choice<0)poll.querySelector('button')?.focus({preventScroll:true})
        }}>
          <b>{active}</b>
          <small><CalendarClock size={14} aria-hidden/>Abstimmung · {choice<0?3:4}/4</small>
        </button>:<div>
          <h1>{active}</h1>
          <small>{direct?'Duell-Chat':'Crew-Event · '+event.distance+' m'} · Simulation</small>
        </div>}
        {group?<div className="ct-members">{['tim','elena','jonas'].map(id=>
          <Link key={id} to={'/rivals?to='+id} aria-label={'Chat mit '+person(id).name}><Badge name={person(id).name}/></Link>
        )}</div>:direct?<Link to={profilePath(direct)+'?distance=60'} aria-label={active+' ansehen'}><Badge name={active}/></Link>:<Flag size={28}/>}
      </div>
      <section className="ct-messages" ref={feed} aria-label="Demo-Nachrichten">
        {direct?<><Post id={direct} distance={60} body="Starker Start! Wollen wir die 60 m noch mal laufen?"/>
          <Post id={me} distance={60} body="Klar. Diesmal hol ich dich auf den letzten Metern."/>
          <Link className="ct-versus" to="/demo?distance=60&duel=1"
            state={{fromPicker:true,fromChat:true,cityRival:{id:direct}}}>
            <img src={'/street/kit/city-'+active+'.webp'} width="110" height="110" alt=""/>
            <span><small><Ghost size={17} aria-hidden/> {active} · 60 m</small>
              <strong>{stamp(partner.records[60])}</strong>
              <b>Ghost-Duell <ChevronRight size={19} aria-hidden/></b>
            </span>
          </Link></>:
          group?<><h1 className="sr-only">Murr Crew · 4 Mitglieder · Simulation</h1><Post id="tim" body="Wer läuft nach dem Cup noch eine Runde?"/>
            <Post id="elena" body="Bleichwiese! Die letzte Kurve gehört mir."><MeetingPoint/></Post>
            <Post id={me} body="Bin dabei. Wann starten wir?"/>
            <Poll choice={choice} choose={choose}/></>:<>
            <Post id="jonas" body={room==='night'?'Unter Flutlicht. Wer knackt meine 10,74?':'60 m an der Bleichwiese. Seid ihr bereit?'}/>
            <Post id="elena" body={room==='night'?'Ich probier’s. Tim bringt die Crew mit!':'7,12 s sind zu schlagen. Wer traut sich?'}/>
            <MeetingPoint event={event}/>
            <div className="ct-actions">
              <Link className="aero-button" to={'/demo?distance='+event.distance} state={{fromPicker:true}}><Zap size={16}/>{event.distance} m testen</Link>
              <Join event={event}/>
            </div></>}
        {messages.map((text,i)=><Post key={i} id={me} body={text}/>)}
      </section>
      <form className="ct-compose" onSubmit={e=>{
        e.preventDefault()
        const input=e.currentTarget.elements.namedItem('message') as HTMLInputElement
        if(input.value.trim()){send(input.value.trim());input.value=''}
      }}>
        <input aria-label="Lokale Demo-Nachricht" name="message" maxLength={300} autoComplete="off" placeholder="Demo · Bleibt nur hier …"/>
        <button className="aero-cta" aria-label="In der Demo senden"><Send/></button>
      </form>
    </div>
  </main>
}
export default function City(){
  const {pathname,search}=useLocation()
  return pathname==='/rivals'?<Chat key={search}/>:<Board/>
}
