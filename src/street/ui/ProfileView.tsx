import { useId, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowLeft, ChevronRight, Dna, History, Settings, GraduationCap, Clapperboard, PlayCircle, Shirt, UserPlus } from 'lucide-react'
import { cityMode } from '../city/mode'
import { getCoach } from '../motion/settings'
import Runner from '../motion/Runner'
import Mascot from '../motion/Mascot'
import { Level, Wordmark, type ProfileSnapshot } from './Home'
import { comparisonSeconds, formatRaceClock } from '../../lib/raceTimeDisplay'
import { formatRaceTime } from '../../lib/runnerHistory'
import { isSprintDistance } from '../../lib/sprintDistance'
import { Crest, pinnedAward } from './Award'
import { profilePath } from '../social/shared'
import FormGraph from '../social/FormGraph'

// Filter before slicing so a retired sprint cannot displace a route or change
// the clock precision of the two visible runs.
function profileRuns(data:ProfileSnapshot) {
  return data.recent?.filter(r=>r.id&&r.ms>0&&r.distance>0&&
    (r.mode==='route'||r.routeId||isSprintDistance(r.distance))).slice(0,2)??[]
}

// Use one clock for the record and the two recent sprint rows. Never
// compare different distances, route times or unrelated archive records.
function profileClock(data:ProfileSnapshot){
  const {distance,form=[],records}=data
  const values=profileRuns(data).filter(r=>r.distance===distance&&r.mode!=='route'&&!r.routeId).map(r=>r.ms)
  const best=records[distance]
  const last=form[form.length-1],previous=form[form.length-2]
  if(last && previous && Math.abs(last-previous)%10!==0)return comparisonSeconds(last,previous,true)
  if(best)values.push(best)
  for(let i=0;i<values.length;i++)for(let j=0;j<i;j++){
    const gap=Math.abs(values[i]-values[j])
    if(gap>0 && gap<10)return comparisonSeconds(values[i],values[j])
  }
  return formatRaceTime
}

// The existing profile response includes the same chronological sprint
// series shown in Form. Keep older snapshots without these fields usable.
function ProfileForm({data,href,clock,account}:{data:ProfileSnapshot,href:string,clock:(ms:number)=>string,account:boolean}){
  const {distance,records,dna,form=[]}=data
  const best=records[distance]
  const balance = !account ? dna : isSprintDistance(distance) ? data.duelsByDistance?.[distance] : undefined
  if(!best&&!form.length&&!balance?.duels&&dna.speed==null&&dna.acceleration==null){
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
      <div><dt>Bestzeit · {distance} m</dt><dd>{best ? clock(best) : 'Noch offen'}</dd></div>
      <div><dt>Top-Speed</dt><dd>{metric(dna.speed,'km/h',3.6)}</dd></div>
      <div><dt>Antritt</dt><dd>{metric(dna.acceleration,'m/s²')}</dd></div>
      <div><dt>1v1-Siege{account && <span className="sr-only"> über {distance} m</span>}</dt>
        <dd>{balance?.duels?balance.wins+' / '+balance.duels:'Offen'}</dd></div>
    </dl>
    <span className="sr-only">Form über {distance} m öffnen</span>
    <ChevronRight className="st-records-next" size={18} aria-hidden/>
  </Link>
}
type OpenRun=(mode:string,id:string)=>void
function ProfileHighlights({data,href,userId,account,openRun,clock}:{clock:(ms:number)=>string;openRun?:OpenRun;account:boolean;data:ProfileSnapshot,href:string,userId:string}) {
  const {distance}=data
  const form=isSprintDistance(distance)?data.form??[]:[]
  const recent=profileRuns(data)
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
        const mode=course?'Route':row.mode==='duel'?'1v1':account?'Training':row.mode==='ghost'?'Ghost':'Solo'
        return <Link key={row.mode+row.id} to={account?'/stats?history=1':'/stats'} onClick={account && openRun ? e=>{
            if(!row.id || e.defaultPrevented || e.button!==0 || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey)return
            e.preventDefault()
            openRun(row.mode,row.id)
          }:undefined} state={account?undefined:{profileOwner:userId,personalRun:row.id}}>
          <span>{Math.round(row.distance)} m <small>{mode}</small></span>
          <strong>{course?formatRaceClock(row.ms):row.distance===distance?clock(row.ms):formatRaceTime(row.ms)}</strong>
          <PlayCircle aria-hidden/>
        </Link>
      })}
    </div>}
  </section>
}

// The light follows the podium, independent of the outfit and camera.
function PodiumLight(){
  const id=useId()
  return <svg className="st-orbit" viewBox="0 0 200 400" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={id} x2=".22" y2="1">
        <stop stopColor="#e9ffff"/>
        <stop offset=".18" stopColor="#30eeff"/>
        <stop offset=".47" stopColor="#328aff" stopOpacity=".15"/>
        <stop offset=".72" stopColor="#00d9ff"/>
        <stop offset=".92" stopColor="#f5ffff"/>
        <stop offset="1" stopColor="#55bcff" stopOpacity="0"/>
      </linearGradient>
    </defs>
    <path d="M56 373C-71 319 89 41 166 48Q194 51 187 107C194 8 81 108 34 245Q2 341 56 373Z"
      fill={'url(#'+id+')'}/>
    <path d="M30 357C-64 243 166 -64 193 82M169 153Q189 119 189 89M9 304Q10 260 40 206"
      stroke="#d7ffff" strokeWidth="1.5" opacity=".8" fill="none"/>
    <path fill="var(--aero-lime)" d="M18 281Q16 347 55 367Q12 356 18 281Z"/>
    <path className="st-glint" fill="white" d="M159 32L161 47L175 49L161 51L159 66L157 51L142 49L157 47Z"/>
  </svg>
}

export function ProfileView({userId,name,data,failed,refresh,account=false,session,sessionRoute,openRun}:{
  userId?:string;name?:string;data?:ProfileSnapshot;failed:boolean;refresh:()=>void;account?:boolean;session:ReactNode;sessionRoute?:boolean;openRun?:OpenRun
}){
  const pin = pinnedAward(userId,data?.medals,account ? !!sessionRoute : undefined)
  const earned = data?.medals?.filter(m=>m.earned).length ?? 0
  const dna = userId ? (account ? '/dna' : profilePath(userId))+(isSprintDistance(data?.distance)?'?distance='+data.distance:'') : ''
  const awards=dna+(dna.includes('?')?'&':'?')+'tab=awards'
  const clock=account&&data?profileClock(data):formatRaceTime
  const coach=getCoach(userId)
  return <main className="aero-page st-club" data-profile={account?(userId?'member':'guest'):undefined}><div className="aero-wrap st-stack">
    <div className="st-podium">
    <header className="st-sign">
      <Link to={account?'/home':'/'} className="aero-glass sr-icon" aria-label="Home"><ArrowLeft/></Link>
      <Wordmark/>
      {userId&&!pin&&data?.medals?.length?<Link className="st-award" to={awards}>
        <Crest/><span className="sr-only">Medaillen </span><small>{earned} von {data.medals.length}</small>
      </Link>:null}
    </header>
    <section className="st-identity">
      <div className="st-plinth">
        <Runner userId={userId} className="st-me" preparePortrait={account}/>
        <PodiumLight/>
      </div>
      <div className="st-entry">
        {!userId&&<small>RUNNER PROFIL</small>}
        <div className={data?'st-identity-band':undefined}>
          <h1 className={(name?.length??0)>11?'st-long':''}>{name||'Gast'}</h1>
          {data && <div className="sr-welcome"><Level {...data}/></div>}
        </div>
        {!userId&&<p className="st-guest">{account?'Gestalte deinen Runner. Dein Look bleibt auf diesem Gerät.':'Gestalte deinen Runner. Mit einem Testkonto kannst du Bestzeiten sammeln und Rivalen herausfordern.'}</p>}
        {pin?<Link className="st-award" to={awards}>
          <Crest award={pin}/>
          <span><small>Mein Abzeichen</small>{pin.name}</span>
          <ChevronRight size={17} aria-hidden="true"/>
        </Link>:null}
        {failed && <button className="aero-button" onClick={refresh}>Profil neu laden</button>}
        {data && isSprintDistance(data.distance) && <ProfileForm data={data} href={dna} clock={clock} account={account}/>}
        <Link className="aero-cta" to="/runner"><Shirt size={18}/>Runner Creator</Link>
      </div>
    </section>
    </div>
    <div className="st-locker">
    {userId&&data&&<ProfileHighlights clock={clock} openRun={openRun} account={account} data={data} href={dna} userId={userId}/>}
    {userId ? <nav className="aero-glass st-shortcuts" aria-label="Mein Runner">
      <Link to={dna}><Dna/>Meine DNA &amp; Form</Link>
      <Link to="/stats"><History/>Meine Rennen</Link>
      <Link to="/routes"><PlayCircle/>Street Routes</Link>
    </nav>:account?<Link className="st-join aero-glass" to="/login?next=%2Fprofile" aria-label="Anmelden oder registrieren">
      <span>Bestzeiten sammeln.<br/>Rivalen herausfordern.</span>
      <strong className="aero-cta"><UserPlus aria-hidden/>Anmelden oder registrieren</strong>
    </Link>:<Link to="/login" className="aero-cta"><UserPlus/>Anmelden oder registrieren</Link>}
    <nav className="st-options" aria-label="Profiloptionen">
      <Link to="/settings" className="aero-glass st-sound" aria-label="Coach und Sound">
        <Mascot name={coach} pointing className="st-trainer"/>
        <div><small>{coach}</small>Coach und Sound</div><Settings size={22}/>
      </Link>
      {cityMode?<Link to="/map" className="aero-glass st-lesson">Demo-Karte</Link>:<Link to="/coach" className="aero-glass st-lesson"><GraduationCap size={19}/>Tutorial</Link>}
      <Link to="/intro" className="aero-glass st-cinema"><Clapperboard size={19}/>Intro</Link>
    </nav>
    {session}
    </div>
  </div></main>
}
