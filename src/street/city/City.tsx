import {useEffect,useRef,useState} from 'react'
import {Link,useLocation,useSearchParams} from 'react-router-dom'
import {Check,ChevronLeft,ChevronRight,Crown,Flag,MapPin,MessageCircle,Route,Send,Users,Zap} from 'lucide-react'
import {Wordmark, SprintNumber} from '../ui/Home'
import Runner from '../motion/Runner'
import {Badge,profilePath} from '../social/shared'
import {board,clock,day,events,me,person,stamp} from './data'
import './city.css'

const tracks=[
  {id:'dash',name:'Stadion',distance:100,x:72,y:45},
  {id:'bank',name:'Uferweg',distance:60,x:25,y:24},
  {id:'jet',name:'City Plaza',distance:50,x:32,y:80},
]
const spots=tracks.map(t=>({...t,leader:board(t.distance).scores[0]}))
const courses=[
  {name:'Bleichwiese Loop',km:'2,84',up:46,record:'10:21',by:'elena',path:'M 42 79 Q 16 48 31 36 T 57 25 L 79 48 Q 76 74 42 79'},
  {name:'Murrtal Rush',km:'3,42',up:72,record:'13:09',by:'jonas',path:'M 14 84 Q 25 61 47 67 T 66 40 L 72 31 L 63 13'},
  {name:'Altstadt Mile',km:'1,61',up:15,record:'5:37',by:'tim',path:'M 18 58 Q 29 30 55 38 L 69 44 L 82 75 L 59 81 L 31 58 Z'},
]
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
        {routes?<svg className="ct-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d={course.path}/><path d={course.path}/><path d={course.path} pathLength="100"/>
        </svg>:<>
        {filter!=='cup'&&spots.map(s=><button key={s.id} className="ct-pin" style={{left:s.x+'%',top:s.y+'%'}}
          aria-pressed={selected===s.id} onClick={()=>select(s.id)}>
          <Crown size={17}/><span>{s.distance} m<strong>{stamp(s.leader.ms)}</strong></span></button>)}
        {filter!=='times'&&events.map((e,i)=><button key={e.id} className="ct-pin ct-cup" style={{left:i?'26%':'74%',top:i?'52%':'76%'}}
          aria-pressed={selected===e.id} onClick={()=>select(e.id)}>
          <Flag size={17}/><span>{e.title}<strong>{clock(e.time)}</strong></span></button>)}
        </>}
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
          <Link className="aero-cta" to={'/demo?duel=1&distance='+race.distance} state={{fromPicker:true}}><Zap fill="currentColor"/>Ghost-Duell</Link></div>
      </section>}
    </div>
  </main>
}
function Post({id,body}:{id:string,body:string}){
  const p=person(id)
  return <div className="ct-post" data-self={id===me}>
    <Link aria-label={p.name+' ansehen'} to={'/community-profile/'+id}>{id===me?<Runner userId={me} head className="soc-badge"/>:<Badge name={p.name}/>}</Link>
    <div><b>{id===me?'Du':p.name}</b> {body}</div>
  </div>
}
function Poll(){
  const [choice,choose]=useState(vote)
  return <div className="aero-glass ct-poll">
    <b>Wann laufen wir die Runde?</b>
    <div>{[0,30,60].map((n,i)=><button key={n} aria-pressed={choice===i}
      className={choice===i?'aero-cta':'aero-button'} onClick={()=>{vote=choice===i?-1:i;choose(vote)}}>
      {clock(events[0].time+60000*(n+30))} · {[2,1,1][i]+Number(i===choice)}<Users size={13}/>
    </button>)}</div>
  </div>
}
function Chat(){
  const [q]=useSearchParams()
  const direct=q.get('to')
  const room=direct||q.get('room')||'crew'
  const event=events.find(e=>e.id===room)??events[0]
  const group=room==='crew'
  const active=direct?person(direct).name:group?'Murr Crew':event.title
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
        <Link aria-current={!!direct} to="/rivals?to=jonas">{direct?active:'JonasM'}</Link>
      </nav>
      <section className="ct-messages" ref={feed} aria-label="Demo-Nachrichten">
        <h1>{active}</h1>
        <small>{direct?'Duell-Chat':group?'4 Mitglieder · 3 online':'Crew-Event · '+event.distance+' m'} · Simulation</small>
        {direct?<><Post id={direct} body="Starker Start! Wollen wir die 60 m noch mal laufen?"/>
          <Post id={me} body="Klar. Diesmal hol ich dich auf den letzten Metern."/>
          <Link className="ct-photo" to="/demo?distance=60&duel=1" state={{fromPicker:true}}><Zap/>60 m · Ghost-Duell</Link></>:
          group?<><Post id="tim" body="Wer läuft nach dem Cup noch eine Runde?"/>
            <Post id="elena" body="Bleichwiese! Die letzte Kurve gehört mir."/>
            <Link className="ct-photo" to="/routes"><Route/>Bleichwiese Loop · 2,84 km</Link>
            <Post id={me} body="Bin dabei. Wann starten wir?"/>
            <Poll/></>:<>
            <Post id="jonas" body={room==='night'?'Unter Flutlicht. Wer knackt meine 10,74?':'60 m an der Bleichwiese. Seid ihr bereit?'}/>
            <Post id="elena" body={room==='night'?'Ich probier’s. Tim bringt die Crew mit!':'7,12 s sind zu schlagen. Wer traut sich?'}/>
            <Link className="ct-photo" to={'/map?pin='+event.id}><Flag/>{day(event.time)} · {event.site} · {clock(event.time)} Uhr</Link>
            <Join event={event}/></>}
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
