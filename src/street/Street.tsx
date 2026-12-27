import { sprintRouteRedirect } from '../lib/sprintNavigation'
import { cityMode } from './city/mode'
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft, LogOut } from 'lucide-react'
import { useSupabaseUser } from '../hooks/useSupabaseUser'
import { leaveRaceMenu, mountAnnouncer, warmAnnouncer } from './motion/announcer'
import { stopFans } from './motion/openingAudio'
import { mountButtonSounds } from './motion/interfaceSound'
import { useRaceMusic } from '../hooks/useRaceMusic'
import { configureLobby, mountBackgroundMusic } from '../lib/backgroundMusic'
import { Login, ConfirmLogin, ExpiredSession, type SignInCheck } from './ui/Login'
import { decodeGhost,type SprintGhost } from '../lib/sprintGhost'
import { api, observeSession, sessionEnded } from './api'
import { shouldPlayIntro } from './motion/settings'
import Coach from './motion/Coach'
import type { SprintGuidance } from './ui/AccountRaces'
import { ProfileView } from './ui/ProfileView'
import Home, { useSnapshot, Wordmark } from './ui/Home'
import { readPlan } from './privatePlan'
import { requestedSprint } from '../lib/sprintDistance'
import Nav from './ui/Nav'
import './ui/aero.css'
import './street.css'

const HistoryView=lazy(()=>import('./Result').then(module=>({default:module.HistoryView})))

configureLobby('/street/murr-rush.mp3',.21)
const City=lazy(()=>import('./city/City'))
const Reaction=lazy(()=>import('./ui/Reaction'))
const Preview=lazy(()=>import('./ui/RacePreview'))
const Intro=lazy(()=>import('./motion/Intro'))
const Creator=lazy(()=>import('./motion/PreviewCreator'))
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

function Profile({userId,name}:Account){
  const [error,warn]=useState('')
  const {snapshot, failed, refresh} = useSnapshot(userId, false)
  const data = snapshot?.profile
  return <ProfileView userId={userId} name={name} data={data} failed={failed} refresh={refresh} session={<>
    {!cityMode&&<a href="/city" className="aero-cta">Demo-Welt öffnen · Backnang</a>}
    <footer className="st-session"><small>{cityMode?'Demo · Fiktive Ergebnisse':userId?'Web-Beta · Ohne amtliche Wertung':'Web-Beta · Gastmodus'}</small>
    {userId&&!cityMode&&<button onClick={()=>api('logout').then(()=>window.location.replace('/')).catch(()=>warn('Abmeldung fehlgeschlagen. Verbindung prüfen.'))}><LogOut size={18}/> Abmelden</button>}
    {error&&<p role="alert">{error}</p>}
    </footer>
  </>}/>
}

export default function Street(){
  const ended=useSyncExternalStore(observeSession,sessionEnded)
  const {pathname,search}=useLocation()
  const redirect=sprintRouteRedirect(pathname,search)
  if(redirect)return <Navigate replace to={redirect}/>
  if(!ended)return <Session/>
  return <ExpiredSession pathname={pathname} search={search}/>
}

function Session(){
  const auth=useSupabaseUser()
  const [sprint,reportSprint]=useState<SprintGuidance>()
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
        <Route path="/races" element={<Sprint {...account} reportSprint={reportSprint}/>}/>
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
    {!cityMode&&<Coach userId={account.userId} sprint={sprint}/>}
  </div>
}
