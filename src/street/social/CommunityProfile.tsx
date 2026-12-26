import { cityMode } from '../city/mode'
import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Ban, ChevronRight, Play, Gauge, Activity, Flame, Medal, MessageCircle, Swords, Trophy, ShieldCheck, Pin, PinOff, Zap, History, Timer } from 'lucide-react';
import { isSprintDistance, SPRINT_DISTANCES } from '../../lib/sprintDistance';
import RunnerAvatar from '../motion/Runner';
import { Badge, DuelLink, Login, Screen, Tabs, socialDistance, distanceLabels, sec, stamp, useSocial, type Account, type Person, type Result } from './shared';
import FormGraph from './FormGraph';
import DnaRadar, { type Comparison } from './DnaRadar';

import { Crest, pinnedAward, type Award } from '../ui/Award';
import { writePref } from '../motion/settings';
type Runner = Person & {
  private?:boolean, listed:boolean, city:string, country:string, level:number, xp:number,
  dna:{speed:number|null,acceleration:number|null,endurance:number|null,spread:number|null,wins:number,duels:number,streak:number},
  records:Record<number,number>, h2h:{wins:number,losses:number,n:number}, distance:number, form:number[],
  medals:Award[], recent:(Result & {eligible:boolean,routeId?:string|null})[], comparison:Comparison,
};
const number = (value:number|null, unit:string, factor=1) => value===null ? 'Offen' : `${(value*factor).toLocaleString('de-DE',{maximumFractionDigits:2})} ${unit}`;
const sections=new Map([['dna','Runner DNA'],['form','Form'],['history','Verlauf'],['awards','Belohnungen']]);
const modes:Record<string,string> = {duel:'1v1',solo:'Solo',ghost:'Ghost',route:'Street Route'};

function Wreath(){
  return <svg viewBox="0 0 94 52" aria-hidden="true">
    {[1,-1].map(side=><g key={side} transform={side===1?'':'translate(94 0) scale(-1 1)'}>
      <path d="M12 5Q2 35 40 48" stroke="currentColor" fill="none" strokeWidth="1.25"/>
      {[0,1,2,3,4,5].map(i=><g key={i} transform={'rotate('+(28-i*16)+' 43 15)'}>
        <path d="M10 15Q4 14 3 4Q10 7 10 15" fill="currentColor"/>
        <path d="M10 15Q11 7 17 5Q16 12 10 15" fill="#9fedff"/>
      </g>)}
    </g>)}
  </svg>
}

export default function CommunityProfile({userId}:Account) {
  const {id}=useParams();
  return userId ? <Profile key={userId+id} id={id||userId} me={userId}/> : <Login/>;
}
function Profile({id,me}:{id:string,me:string}) {
  const [query,update]=useSearchParams();
  const tab=sections.get(query.get('tab')||'') || 'Runner DNA';
  const distance=socialDistance(query);
  const [notice,notify]=useState('');
  const fromBoard=query.get('from')==='board';
  // Snapshot of the list just opened, never a rank inferred from a personal best.
  const {state}=useLocation();
  function select(key:string,value:string){
    const next=new URLSearchParams(query);
    next.set(key,value);
    update(next,{replace:true,state,preventScrollReset:true});
  }
  const cityPin=cityMode && ['dash','bank','jet'].includes(state?.cityPin) && state.cityPin;
  const placement=fromBoard&&state?.placement;
  const showRank=placement?.id===id&&placement.distance===distance&&placement.scope===query.get('scope');
  const board=new URLSearchParams(query);
  board.delete('from');
  board.delete('tab');
  board.set('distance',String(distance));
  const [versus,setVersus]=useState(false);
  const compare=versus && id!==me && tab==='Runner DNA';
  const {value,lastValue,status,act,busy,setFeedback}=useSocial<Runner>('profile',{id,distance,compare},15000);
  // The parent keys Profile by account and athlete. Keep its header, tabs and
  // radar mounted across distance requests without showing stale measurements.
  const p=value || (!status ? lastValue : undefined);
  const recent=p?.recent?.filter(r=>r.mode==='route'||r.routeId||isSprintDistance(r.distance))??[];
  const own=id===me;
  const pin=own && tab==='Belohnungen' ? pinnedAward(me,p?.medals) : undefined;
  const distances=<Tabs options={distanceLabels} current={distance+' m'} set={t=>select('distance',String(parseInt(t)))}/>;
  const origin={runner:me,dnaDistance:distance};
  const contact=p&&!own&&<div className="soc-tools soc-contact">
          <DuelLink id={id} distance={distance} label="Herausfordern"/>
          <Link className="aero-button" to={'/rivals?to='+encodeURIComponent(id)}><MessageCircle size={19}/> Chat</Link>
          {!cityMode&&<button disabled={busy} className="aero-glass soc-block" aria-label="Blockieren" onClick={()=>{
            if(confirm(p.name+' blockieren? Gemeinsame Chats werden getrennt.')) act('block',{id},()=>setFeedback('Runner blockiert.'));
          }}><Ban size={17}/></button>}
        </div>;
  return <Screen scene="identity" title={own?'Deine Runner DNA':'Runner-Profil'} back={cityPin?'/map?pin='+cityPin:fromBoard?'/leaderboard?'+board:own?'/profile':'/leaderboard'}
    caption={own&&!cityMode&&<Link to="/rivals?tab=privacy" className="soc-access aero-glass" aria-label="Freigaben verwalten"><ShieldCheck size={21}/></Link>}>
    {status}
    {!p&&!status&&<p role="status">Profil wird geladen …</p>}
    {p&&<>
      <section className={'soc-bio'+(p.level>=3?' soc-award-rim':'')}>
        <div className="soc-profile-head">
          {own?<RunnerAvatar userId={me} portrait className="soc-avatar"/>:cityMode?<div className="soc-city-portrait"><Badge name={p.name}/></div>:<div className="soc-public-mark"><Badge name={p.name}/></div>}
          <div className="aero-glass">
            {showRank&&!p.private&&<Link className="soc-podium" to={'/leaderboard?'+board}
              aria-label={`Rang ${placement.rank} · ${placement.scope} · ${placement.period} · ${distance} m`}>
              <span>{placement.scope} · {query.has('all')?'Gesamt':'Monat'}</span><strong>{placement.rank<=3&&<Wreath/>}#{placement.rank}</strong>
            </Link>}
            <h2>{p.name}</h2>
            <p>{p.private?'Privates Profil':[p.city,p.country].filter(Boolean).join(', ') || (own&&!p.listed?'Nur für dich sichtbar':'Street Runner')}</p>
            {!p.private&&<div className="soc-progress">
              <strong>Lvl {p.level}</strong><progress aria-label="Level-Fortschritt" value={p.xp%100} max="100"/>
              <span>{p.xp} XP</span>
            </div>}
          </div>
        </div>
      </section>
      {contact}
      {!p.private&&<>
        <Tabs options={[...sections.values()]} current={tab} set={label=>select('tab',[...sections].find(([,name])=>name===label)?.[0]||'dna')}/>
        {tab==='Runner DNA'&&<>
          <section className="soc-records">
          <h2>Gesamt <span>{distance} m</span></h2>
          <dl>
          <div><dt><Timer/>Bestzeit</dt><dd>{sec(p.records[distance])}</dd></div>
          <div><dt><Gauge/>Top-Speed</dt><dd>{value?number(value.dna.speed,'km/h',3.6):'–'}</dd></div>
          <div><dt><Zap/>Antritt</dt><dd>{value?number(value.dna.acceleration,'m/s²'):'–'}</dd></div>
          </dl>
          </section>
          <DnaRadar comparison={value?.comparison}
            rival={own?undefined:{name:p.name,versus,toggle:()=>setVersus(!versus)}}>{distances}</DnaRadar>
        </>}
        {tab==='Form'&&<>
          <section className="aero-glass soc-review">
            <div className="soc-lens"><h2><Activity size={21}/> Aktuelle Form</h2>{distances}</div>
            {!value?<p role="status">Form wird geladen …</p>:<>
            <FormGraph key={distance} form={p.form}/>
            <p className="soc-note">{distance} m · Letzte 28 Tage · Bis zu zehn Läufe</p></>}
          </section>
          {value&&<section className="aero-glass soc-power"><h2><Zap size={21}/>Leistungsprofil</h2>
            <dl className="soc-metrics"><div><dt>Tempo</dt><dd>{number(p.dna.speed,'km/h',3.6)}</dd></div>
              <div><dt>Antritt</dt><dd>{number(p.dna.acceleration,'m/s²')}</dd></div>
              <div><dt>Konstanz</dt><dd>{number(p.dna.spread,'s',.001)}</dd></div>
              <div><dt>Längste Route</dt><dd>{number(p.dna.endurance,'km',.001)}</dd></div>
              <div><dt>Reaktion</dt><dd>{cityMode?number(p.comparison.current.reaction,'ms'):'Offen'}</dd></div>
              <div><dt>Duellsiege</dt><dd>{p.dna.duels?`${p.dna.wins}/${p.dna.duels}`:'Offen'}</dd></div>
            </dl>
            <p className="soc-note">{cityMode?'Demo · Fiktive Werte':'Konstanz ab 3 Läufen. Reaktion noch ohne Messung.'}</p>
          </section>}
        </>}
        {tab==='Verlauf'&&<>
          <section className="aero-glass soc-best" aria-label="Bestzeiten">
            <h2><Trophy size={20}/> Bestzeiten</h2>
            <dl className="soc-metrics">
              {SPRINT_DISTANCES.map(d=><div key={d}>
                <dt>{d} m</dt>
                <dd>{own&&p.records[d]
                  ?<Link to={'/stats?distance='+d} state={origin} aria-label={'Bestzeit über '+d+' m anzeigen, '+sec(p.records[d])}>
                    {sec(p.records[d])}<ChevronRight size={16}/>
                  </Link>:sec(p.records[d])}</dd>
              </div>)}
            </dl>
          </section>
          {!own&&<section className="aero-glass soc-series" aria-label="Direkte Duelle">
            {p.h2h.n ? <>
              <div className="soc-score">
                <Badge name={p.name}/><b>{p.name}</b>
                <strong aria-label={p.h2h.wins+' zu '+p.h2h.losses}>{p.h2h.wins} <i>:</i> {p.h2h.losses}</strong>
                <b>Du</b><RunnerAvatar userId={me} portrait className="soc-versus"/>
              </div>
              <div className="soc-tally"><span><Swords size={16}/>{p.h2h.n} {p.h2h.n===1?'Duell':'Duelle'}</span>
                {p.h2h.n>p.h2h.wins+p.h2h.losses&&<span>{p.h2h.n-p.h2h.wins-p.h2h.losses} unentschieden</span>}
                {p.dna.streak>0&&<span><Flame size={16}/>{p.name} · {p.dna.streak} {p.dna.streak===1?'Sieg':'Siege'} in Folge</span>}
              </div>
            </>:<p><Swords size={19}/> Ihr habt noch kein gemeinsames Ergebnis.</p>}
          </section>}
          <section className="aero-glass soc-recent">
            <h2><History size={21}/>Letzte Läufe
              {own&&<Link to="/stats" state={origin} aria-label="Laufstatistik öffnen">Alle <ChevronRight size={16}/></Link>}
            </h2>
            {!recent.length&&<p>{own?'Hier erscheinen deine abgeschlossenen Läufe.':'Noch keine freigegebenen Läufe.'}</p>}
            {recent.map(r=>{
              const route=r.mode==='route'||!!r.routeId
              const title=(modes[r.mode]||'Sprint')+' · '+Math.round(r.distance)+' m'
              const content=<>
                <i className="soc-split" data-mode={r.mode} aria-hidden/>
                <div className="soc-grow"><b>{title}</b><small>{stamp(r.created)}{own&&!r.eligible?' · Persönlich':''}</small></div>
                <strong>{sec(r.ms)}</strong>
              </>
              return own
                ?<Link key={r.id} className="soc-line" to={route?'/stats?routes=1':'/stats?distance='+r.distance}
                    state={{...origin,personalRun:r.id}} aria-label={title+', '+sec(r.ms)+', '+stamp(r.created)+' öffnen'}>
                    {content}<Play size={16} fill="currentColor"/>
                  </Link>
                :<div className="soc-line" key={r.id}>{content}
                  {r.routeId&&<Link to={'/routes?id='+encodeURIComponent(r.routeId)} aria-label="Strecke ansehen"><ChevronRight/></Link>}
                </div>
            })}
          </section>
        </>}
        {tab==='Belohnungen'&&<section className="aero-glass soc-awards">
          <h2><Medal size={22}/> Noch {100-p.xp%100} XP bis Level {p.level+1}</h2>
          {own && p.medals.some(m=>m.earned) && <p className="soc-note" role="status">{notice || (cityMode?'Wähle ein Abzeichen für dein Demo-Profil.':'Wähle ein Abzeichen für dein Profil auf diesem Gerät.')}</p>}
          {own && !cityMode && p.medals.some(m=>m.id==='first-ghost'&&!m.earned) &&
            <Link to={'/races?mode=solo&distance='+distance} className="aero-cta">Solo-Sprint wählen · {distance} m</Link>}
          {p.medals.map(a=>{
            const canPin=own && a.earned;
            const pinned=canPin && pin?.id===a.id;
            return <div key={a.id} className={'soc-line'+(a.earned?' soc-earned':'')}>
              <Crest award={a}/>
              <div className="soc-grow"><b>{a.name}</b><small>{a.description}</small>
                {canPin && <small>{pinned?'Im Profil · ':''}+{a.xp} XP</small>}
              </div>
              {canPin ? <button className="aero-glass soc-pin" aria-label={a.name+' im Profil'} aria-pressed={pinned} onClick={()=>{
                const saved=writePref(me,'medal',pinned?'':a.id);
                notify(saved ? (pinned?'Abzeichen entfernt.':a.name+' ist jetzt dein Abzeichen.') : 'Speichern nicht möglich. Prüfe den verfügbaren Speicherplatz.');
              }}>{pinned?<PinOff size={19}/>:<Pin size={19}/>}</button>
                :<strong>{a.earned?'+':<small>Offen</small>}{a.xp} XP</strong>}
            </div>;
          })}
          <p className="soc-note">XP zählen einmal pro Medaille. Die Wettkampfwertung bleibt unabhängig.</p>
          {p.level>=3&&<p className="soc-award-rim">Cyan-Profilrahmen freigeschaltet</p>}
        </section>}
      </>}
    </>}
  </Screen>;
}
