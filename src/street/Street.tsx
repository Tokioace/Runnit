import { cityMode } from './city/mode'
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { Activity, ArrowLeft, ChevronRight, Dna, History, LogOut, Settings, GraduationCap, Clapperboard, PlayCircle, Shirt, UserPlus } from 'lucide-react'
import { useSupabaseUser } from '../hooks/useSupabaseUser'
import { leaveRaceMenu, mountAnnouncer, warmAnnouncer } from './motion/announcer'
import { stopFans } from './motion/openingAudio'
import { mountButtonSounds } from './motion/interfaceSound'
import { useRaceMusic } from '../hooks/useRaceMusic'
import { configureLobby, mountBackgroundMusic } from '../lib/backgroundMusic'
import { Login, ConfirmLogin, ExpiredSession, type SignInCheck } from './ui/Login'
import { decodeGhost,type SprintGhost } from '../lib/sprintGhost'
import { api, observeSession, sessionEnded } from './api'
import { getCoach, shouldPlayIntro } from './motion/settings'
import Runner from './motion/Runner'
import Mascot from './motion/Mascot'
import Coach from './motion/Coach'
import Home, { Level, useSnapshot, Wordmark, type ProfileSnapshot } from './ui/Home'
import { readPlan } from './privatePlan'
import { requestedSprint } from '../lib/sprintDistance'
import { formatRaceClock } from '../lib/raceTimeDisplay'
import { formatRaceTime } from '../lib/runnerHistory'
import Nav from './ui/Nav'
import { Crest, pinnedAward } from './ui/Award'
import { profilePath } from './social/shared'
import FormGraph from './social/FormGraph'
import './ui/aero.css'
import './street.css'

const HistoryView=lazy(()=>import('./Result').then(module=>({default:module.HistoryView})))

configureLobby('/street/murr-rush.mp3',.21)
const City=lazy(()=>import('./city/City'))
const Reaction=lazy(()=>import('./ui/Reaction'))
const Preview=lazy(()=>import('./ui/RacePreview'))
const Intro=lazy(()=>import('./motion/Intro'))
const Creator=lazy(()=>import('./motion/Creator'))
const Preferences=lazy(()=>import('./motion/Preferences'))
const Ghost=lazy(()=>import('../screens/GhostRunScreen'))
const MapScreen=lazy(async()=>{
  const [screen]=await Promise.all([
    import('../screens/MapScreen'),import('maplibre-gl/dist/maplibre-gl.css'),import('./challengeMap.css'),
  ])
  return screen
})
const Sprint=lazy(()=>import('./ui/Races'))
const Streets=lazy(()=>import('./Routes'))
const CommunityProfile=lazy(()=>import('./social/CommunityProfile'))
const Rankings=lazy(()=>import('./social/Rankings'))
const Rivals=lazy(()=>import('./social/Rivals'))

export type Account={userId?:string,name?:string}
function Loading(){
  return <main className="aero-page st-center st-loading" role="status"><img alt="RUNNIT lädt …" width={240} src="/street/wordmark.svg"/><i aria-hidden/></main>
}

function Invitation({auth}:{auth:ReturnType<typeof useSupabaseUser>}){
  const [query]=useSearchParams()
  const [ghost,accept]=useState<SprintGhost & {name:string,distance:number}>()
  const [failed,fail]=useState(false)
  const room=query.get('room'), post=Number(query.get('post')), distance=Number(query.get('distance'))
  useEffect(()=>{
    const c=new AbortController()
    api('social.challenge',{room,post},c.signal).then(result=>{
      const trace=decodeGhost(distance,result)
      if(!trace||result.distance!==distance||String(distance)!==query.get('distance'))throw Error()
      if(!c.signal.aborted)accept({...trace,distance,name:result.name})
    }).catch(()=>{if(!c.signal.aborted)fail(true)})
    return ()=>c.abort()
  },[room,post,distance])
  if(failed)return <main className="aero-page st-center"><p role="alert">Ghost nicht mehr verfügbar.</p><Link className="aero-cta" to="/rivals">Zu Rivals</Link></main>
  return ghost?<Ghost auth={auth} shared={ghost}/>:<Loading/>
}

// The existing profile response includes the same chronological sprint
// series shown in Form. Keep older snapshots without these fields usable.
function ProfileForm({data,href}:{data:ProfileSnapshot,href:string}){
  const {distance,records,dna,form=[]}=data
  const best=records[distance]
  if(!best&&!form.length&&!dna.duels&&dna.speed==null&&dna.acceleration==null){
    return <Link className="st-records st-first-time" to={'/races?mode=solo&distance='+distance}>
      <strong>Bestzeit · {distance} m</strong>
      Noch keine Zeit
      <span>Zum Solo-Sprint <ChevronRight size={17} aria-hidden/></span>
    </Link>
  }
  function metric(value:number|null|undefined,unit:string,factor=1){
    return value!=null&&Number.isFinite(value)
      ? <>{(value*factor).toLocaleString('de-DE',{maximumFractionDigits:2})} <span>{unit}</span></>
      : 'Offen'
  }
  return <Link className="st-records" to={href+'&tab=form'}>
    <dl>
      <div><dt>Bestzeit · {distance} m</dt><dd>{best ? formatRaceTime(best) : 'Noch offen'}</dd></div>
      <div><dt>Top-Speed</dt><dd>{metric(dna.speed,'km/h',3.6)}</dd></div>
      <div><dt>Antritt</dt><dd>{metric(dna.acceleration,'m/s²')}</dd></div>
      <div><dt>1v1-Siege</dt><dd>{dna.duels?dna.wins+' / '+dna.duels:'Offen'}</dd></div>
    </dl>
    <span className="sr-only">Form über {distance} m öffnen</span>
    <ChevronRight className="st-records-next" size={18} aria-hidden/>
  </Link>
}
function ProfileHighlights({data,href,userId}:{data:ProfileSnapshot,href:string,userId:string}) {
  const {distance,form=[]}=data
  const recent=data.recent?.filter(r=>r.id&&r.ms>0&&r.distance>0).slice(0,2)??[]
  const last=form[form.length-1]
  const delta=last-form[form.length-2]
  const difference=Math.abs(delta)
  const margin=difference%10===0?formatRaceTime(difference):difference+' ms'
  if(!recent.length&&form.length<2)return null
  return <section className="st-highlight" aria-label="Meine Leistung">
    {form.length>1&&<Link className="aero-glass st-form" to={href+'&tab=form'}>
      <h2><Activity aria-hidden/>Form · {distance} m</h2>
      <FormGraph form={form} caption={form.length>=10?"Letzte 10 · 28 Tage":form.length+" Läufe · 28 Tage"}/>
      <strong data-faster={delta<0}>{delta===0?'Gleich schnell':margin+(delta<0?' schneller':' langsamer')}</strong>
      <span className="sr-only"> im letzten Lauf gegenüber dem vorherigen</span>
    </Link>}
    {!!recent.length&&<div className="aero-glass st-last">
      <h2><History aria-hidden/>Letzte Rennen</h2>
      {recent.map(row=>{
        const course=!!row.routeId||row.mode==='route'
        const mode=course?'Route':row.mode==='duel'?'1v1':row.mode==='ghost'?'Ghost':'Solo'
        return <Link key={row.id} to="/stats" state={{profileOwner:userId,personalRun:row.id}}>
          <span>{Math.round(row.distance)} m <small>{mode}</small></span>
          <strong>{course?formatRaceClock(row.ms):formatRaceTime(row.ms)}</strong>
          <PlayCircle aria-hidden/>
        </Link>
      })}
    </div>}
  </section>
}

function Profile({userId,name}:Account){
  const [error,warn]=useState('')
  const {snapshot, failed, refresh} = useSnapshot(userId, false)
  const data = snapshot?.profile
  const pin = pinnedAward(userId,data?.medals)
  const earned = data?.medals?.filter(m=>m.earned).length ?? 0
  const dna = userId ? profilePath(userId)+(data?'?distance='+data.distance:'') : ''
  const coach=getCoach(userId)
  return <main className="aero-page st-club"><div className="aero-wrap st-stack">
    <div className="st-podium">
    <header className="st-sign">
      <Link to="/" className="aero-glass sr-icon" aria-label="Home"><ArrowLeft/></Link>
      <Wordmark/>
      {userId&&!pin&&data?.medals?.length?<Link className="st-award" to={dna+'&tab=awards'}>
        <Crest/><span className="sr-only">Medaillen </span><small>{earned} von {data.medals.length}</small>
      </Link>:null}
    </header>
    <section className="st-identity">
      <div className="st-plinth"><Runner userId={userId} className="st-me"/></div>
      <div className="st-entry">
        {!userId&&<small>RUNNER PROFIL</small>}
        <h1 className={(name?.length??0)>11?'st-long':''}>{name||'Gast'}</h1>
        {!userId&&<p className="st-guest">Gestalte deinen Runner. Mit einem Testkonto kannst du Bestzeiten sammeln und Rivalen herausfordern.</p>}
        {data && <div className="sr-welcome"><Level {...data}/></div>}
        {pin?<Link className="st-award" to={dna+'&tab=awards'}>
          <Crest award={pin}/>
          <span><small>Mein Abzeichen</small>{pin.name}</span>
          <ChevronRight size={17} aria-hidden="true"/>
        </Link>:null}
        {failed && <button className="aero-button" onClick={refresh}>Profil neu laden</button>}
        {data && <ProfileForm data={data} href={dna}/>}
        <Link className="aero-cta" to="/runner"><Shirt size={18}/>Runner Creator</Link>
      </div>
    </section>
    </div>
    <div className="st-locker">
    {userId&&data&&<ProfileHighlights data={data} href={dna} userId={userId}/>}
    {userId ? <nav className="aero-glass st-shortcuts" aria-label="Mein Runner">
      <Link to={dna}><Dna/>Meine DNA &amp; Form</Link>
      <Link to="/stats"><History/>Meine Rennen</Link>
      <Link to="/routes"><PlayCircle/>Street Routes</Link>
    </nav>:<Link to="/login" className="aero-cta"><UserPlus/>Anmelden oder registrieren</Link>}
    <nav className="st-options" aria-label="Profiloptionen">
      <Link to="/settings" className="aero-glass st-sound" aria-label="Coach und Sound">
        <Mascot name={coach} pointing className="st-trainer"/>
        <div><small>{coach}</small>Coach und Sound</div><Settings size={22}/>
      </Link>
      {cityMode?<Link to="/map" className="aero-glass st-lesson">Demo-Karte</Link>:<Link to="/coach" className="aero-glass st-lesson"><GraduationCap size={19}/>Tutorial</Link>}
      <Link to="/intro" className="aero-glass st-cinema"><Clapperboard size={19}/>Intro</Link>
    </nav>
    {!cityMode&&<a href="/city" className="aero-cta">Demo-Welt öffnen · Backnang</a>}
    <footer className="st-session"><small>{cityMode?'Demo · Fiktive Ergebnisse':userId?'Web-Beta · Ohne amtliche Wertung':'Web-Beta · Gastmodus'}</small>
    {userId&&!cityMode&&<button onClick={()=>api('logout').then(()=>window.location.replace('/')).catch(()=>warn('Abmeldung fehlgeschlagen. Verbindung prüfen.'))}><LogOut size={18}/> Abmelden</button>}
    {error&&<p role="alert">{error}</p>}
    </footer>
    </div>
  </div></main>
}

export default function Street(){
  const ended=useSyncExternalStore(observeSession,sessionEnded)
  const {pathname,search}=useLocation()
  if(!ended)return <Session/>
  return <ExpiredSession pathname={pathname} search={search}/>
}

function Session(){
  const auth=useSupabaseUser()
  const {pathname,search,state}=useLocation()
  const [launch]=useState(()=>!cityMode&&pathname==='/'&&shouldPlayIntro())
  const [first,mark]=useState(launch)
  useEffect(()=>mountBackgroundMusic(),[])
  useEffect(mountAnnouncer,[])
  useEffect(mountButtonSounds,[])
  useEffect(()=>{
    if(!cityMode)return
    const reset=(e:PageTransitionEvent)=>{if(e.persisted)window.location.reload()}
    window.addEventListener('pageshow',reset)
    return ()=>window.removeEventListener('pageshow',reset)
  },[])
  const opening=first && pathname==='/'
  useRaceMusic(opening||['/intro','/demo','/start'].includes(pathname)?'running':'menu')
  useEffect(()=>{
    if(pathname!=='/')stopFans()
    if(pathname!=='/races')leaveRaceMenu()
    if(['/intro','/races','/demo','/settings','/map','/ghost-run','/routes'].includes(pathname))warmAnnouncer()
  },[pathname])
  useEffect(()=>{ if(pathname!=='/')mark(false) },[pathname])
  if(auth.loading)return <Loading/>
  const check:SignInCheck|undefined=pathname==='/login'&&!cityMode?window.history.state?.signInCheck:undefined
  if(check)return <ConfirmLogin check={check} id={auth.user?.id} offline={auth.loadError}/>
  if(auth.loadError)return <main className="aero-page st-center"><p role="alert">Testserver nicht erreichbar.</p><button className="aero-button" onClick={()=>location.reload()}>Erneut versuchen</button></main>
  if(opening)return <Navigate replace to="/intro"/>
  const account={userId:auth.user?.id,name:auth.user?.displayName}
  const fullscreen=['/intro','/login','/demo','/start'].includes(pathname)
  const reserved=pathname==='/map'&&new URLSearchParams(search).has('private')
  const login=<Navigate replace to={'/login?next='+encodeURIComponent(reserved?'/rivals':pathname+search)}/>
  const plan=reserved?readPlan(search,state,account.userId):undefined
  const city=<City key={pathname}/>
  return <div className="dark" data-city={cityMode||undefined} key={account.userId||'guest'}>
    <Suspense fallback={<Loading/>}>
      <Routes>
        <Route path="/" element={<Home {...account}/>}/>
        <Route path="/intro" element={<Intro {...account}/>}/>
        <Route path="/coach" element={cityMode?<Home {...account}/>:<Loading/>}/>
        <Route path="/login" element={auth.user?<Navigate to="/" replace/>:<Login/>}/>
        <Route path="/demo" element={<Preview {...account}/>}/>
        <Route path="/start" element={<Reaction {...account}/>}/>
        <Route path="/settings" element={<main className="aero-page st-settings"><div className="aero-wrap st-stack">
          <header className="st-sign"><Link to="/profile" className="aero-glass sr-icon" aria-label="Zum Profil"><ArrowLeft/></Link><Wordmark/></header>
          <Preferences {...account}/>
        </div></main>}/>
        <Route path="/profile" element={<Profile {...account}/>}/>
        <Route path="/runner" element={<Creator {...account}/>}/>
        <Route path="/stats" element={auth.user?<HistoryView {...account}/>:login}/>
        <Route path="/races" element={<Sprint {...account}/>}/>
        <Route path="/routes" element={cityMode?city:<Streets key={JSON.stringify([account.userId,search])} {...account}/>}/>
        <Route path="/rivals" element={cityMode?city:<Rivals {...account}/>}/>
        <Route path="/community-profile/:id" element={auth.user?<CommunityProfile key={pathname} {...account}/>:login}/>
        <Route path="/leaderboard" element={<Rankings {...account}/>}/>
        <Route path="/map" element={cityMode?city:auth.user?reserved&&!plan?<Navigate replace to="/rivals"/>:
          <MapScreen key={plan?JSON.stringify([plan.room,plan.post,plan.slot]):'public'} plan={plan} auth={auth}/>:login}/>
        <Route path="/ghost-run" element={cityMode?<Navigate replace to={'/demo?duel=1&distance='+requestedSprint(search)}/>:auth.user?new URLSearchParams(search).has('post')?<Invitation key={search} auth={auth}/>:<Ghost key={search} auth={auth}/>:login}/>
        <Route path="*" element={<Navigate to="/" replace/>}/>
      </Routes>
    </Suspense>
    {!fullscreen && <Nav userId={account.userId}/>}
    {!cityMode&&<Coach userId={account.userId}/>}
  </div>
}
