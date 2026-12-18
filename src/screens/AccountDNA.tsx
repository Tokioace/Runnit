import { dnaTabs as tabs, rankingPrivacy } from '../lib/rankingPrivacy';
import { pinRouteAward, routeAward } from '../lib/accountRouteHistory';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, ArrowLeft, ChevronRight, Gauge, History, Medal, Pin, PinOff, Play, RefreshCw, ShieldCheck, Timer, Trophy, Zap } from 'lucide-react';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import type { MouseEvent } from 'react';
import { historySelection } from '../lib/historySelection';
import { closestTimeGap } from '../street/resultPrecision';
import { comparisonTime } from '../street/social/RankingUI';
import { accountSprintProfile } from '../lib/accountSprintProfile';
import { profilePerformance } from '../lib/profilePerformance';
import { formatRaceTime, type RaceHistoryItem, type StoredGhostSession } from '../lib/runnerHistory';
import { RECORDED_DISTANCES, SPRINT_DISTANCES, type SprintDistance } from '../lib/sprintDistance';
import { sprintSelection } from '../street/ui/sprintSelection';
import Runner from '../street/motion/Runner';
import { writePref } from '../street/motion/settings';
import { Crest, pinnedAward } from '../street/ui/Award';
import DnaRadar, { type Comparison } from '../street/social/DnaRadar';
import FormGraph from '../street/social/FormGraph';
import '../street/ui/aero.css';
import '../street/street.css';
import '../street/social/social.css';
import '../styles/accountDNA.css';

type Props = {userId:string; name:string; sessionSignal?:AbortSignal};
type Profile = ReturnType<typeof accountSprintProfile>;
const windowMs = 28 * 86400000;
const date = new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'});
const metric = (value:number|null, unit:string, factor=1) => value===null ? 'Offen' :
  (value*factor).toLocaleString('de-DE',{maximumFractionDigits:2})+' '+unit;

function spread(times:number[]) {
  if (times.length<3) return null;
  const mean = times.reduce((sum,t)=>sum+t,0)/times.length;
  return Math.sqrt(times.reduce((sum,t)=>sum+(t-mean)**2,0)/times.length);
}

// Use the same accepted finishes as Home. Keep duel and Ghost IDs in distinct
// namespaces, and never reconstruct speed or acceleration from a goal time.
function measurements(profile:Profile, races:RaceHistoryItem[], ghosts:StoredGhostSession[], distance:SprintDistance, now:number) {
  const duels = new Map(races.map(r=>[r.id,r]));
  const solo = new Map(ghosts.map(g=>[g.id,g]));
  const sprints = profile.recent.filter(row=>row.distance===distance);
  function performance(rows:Profile['recent']) {
    return profilePerformance(rows.map(row=>{
      if (row.mode==='ghost') return solo.get(row.id)!;
      const r=duels.get(row.id)!;
      return {max_speed_mps:r.maxSpeedMps,max_accel_mps2:r.maxAccelMps2};
    }),[]);
  }
  function period(end:number):Comparison['current'] {
    const within = (r:Profile['recent'][number])=>r.at>end-windowMs && r.at<=end;
    const runs = sprints.filter(within);
    const matches = profile.recent.filter(r=>r.mode==='duel' && within(r));
    const {speed,acceleration} = performance(runs);
    return {speed,acceleration,reaction:null,endurance:null,
      consistency:spread(runs.map(r=>r.ms)),
      competition:matches.length ? matches.filter(r=>duels.get(r.id)?.outcome==='won').length/matches.length : null};
  }
  const form = sprints.filter(r=>r.at>now-windowMs).slice(0,10).map(r=>r.ms).reverse();
  return {form,comparison:{current:period(now),baseline:period(now-windowMs)},...performance(sprints)};
}

export default function AccountDNA({userId,name,sessionSignal}:Props) {
  const expired = useSyncExternalStore(stop=>{
    sessionSignal?.addEventListener('abort',stop);
    return ()=>sessionSignal?.removeEventListener('abort',stop);
  },()=>!!sessionSignal?.aborted,()=>!!sessionSignal?.aborted);
  if (!userId || expired) return <main className="aero-page">
    <p role="status">Bitte melde dich erneut an.</p>
    <Link className="aero-button" to="/home">Zurück zu Home</Link>
  </main>;
  return <PrivateDNA key={userId} userId={userId} name={name} sessionSignal={sessionSignal}/>;
}

function PrivateDNA({userId,name,sessionSignal}:Props) {
  const [query,update] = useSearchParams();
  const tab = tabs.find(([key])=>key===query.get('tab'))?.[0] ?? 'dna';
  // Archive links omit distance. Use the same active sprint as the dock
  // until the runner selects a distance explicitly in this view.
  const {distance} = sprintSelection(query.toString());
  const {races,ghostSessions,now,loading,error,refresh} = useRunnerHistory(userId, false, sessionSignal);
  const [notice,notify] = useState('');
  const profile = useMemo(()=>!loading && !error ? accountSprintProfile(races,ghostSessions,now.getTime(),sessionSignal) : null,
    [loading,error,races,ghostSessions,now,sessionSignal]);
  const data = useMemo(()=>profile && measurements(profile,races,ghostSessions,distance,now.getTime()),
    [profile,races,ghostSessions,distance,now]);
  const pin = pinnedAward(userId,profile?.medals,routeAward(sessionSignal).pinned);
  function select(key:string,value:string) {
    notify('');
    const next = new URLSearchParams(query);
    next.set(key,value);
    update(next,{replace:true,preventScrollReset:true,state:{inPageChoice:true}});
  }
  const distances = <div className="soc-tabs aero-glass" role="group" aria-label="Sprintdistanz">
    {SPRINT_DISTANCES.map(d=><button key={d} aria-pressed={d===distance} onClick={()=>select('distance',String(d))}>{d} m</button>)}
  </div>;

  // Only the chart is limited to 28 days. An older record, measured
  // peaks and the all-distance duel tally can still exist without a chart.
  const best=profile?.records[distance];
  const showMetrics=!!data?.form.length || data?.speed!=null || data?.acceleration!=null || !!profile?.dna.duels;
  const solo=<Link to={'/races?mode=solo&distance='+distance} className="aero-cta">Solo-Sprint wählen · {distance} m</Link>;

  return <main className="aero-page soc-scene soc-identity account-dna">
    <div className="aero-wrap soc">
      <header className="soc-head">
        <Link to="/profile" aria-label="Zurück zum Profil" className="aero-glass"><ArrowLeft/></Link>
        <div><h1 className="aero-title">Deine Runner DNA</h1>
          <div className="soc-caption">
            <Link to={rankingPrivacy(distance,tab)} className="soc-access aero-glass" aria-label="Ranglistenfreigabe verwalten">
              <ShieldCheck size={21} aria-hidden/>
            </Link>
          </div>
        </div>
      </header>
      {loading ? <p role="status">Profil wird geladen …</p> :
        error ? <div role="alert"><p>{error}</p>
          <button className="aero-button" onClick={refresh}><RefreshCw size={18}/>Erneut laden</button>
        </div> : profile && data && <>
          <section className={'soc-bio'+(profile.level>=3?' soc-award-rim':'')}>
            <div className="soc-profile-head">
              <Runner userId={userId} portrait className="soc-avatar"/>
              <div className="aero-glass">
                {pin && <span className="ad-pin" role="img" aria-label={'Dein Abzeichen · '+pin.name}><Crest award={pin}/></span>}
                <h2><bdi>{name.trim() || 'Runner'}</bdi></h2>
                <p>Nur für dich sichtbar</p>
                <div className="soc-progress">
                  <strong>Lvl {profile.level}</strong><progress aria-label="Level-Fortschritt" value={profile.xp%100} max="100"/>
                  <span>{profile.xp} XP</span>
                </div>
              </div>
            </div>
          </section>
          <div className="soc-tabs aero-glass" role="group" aria-label="Profilansicht">
            {tabs.map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>select('tab',key)}>{label}</button>)}
          </div>
          {tab==='dna' && <>
            <section className="soc-records">
              <h2>Gesamt <span>{distance} m</span></h2>
              <dl>
                <div><dt><Timer/>Bestzeit</dt><dd>{formatRaceTime(profile.records[distance])}</dd></div>
                <div><dt><Gauge/>Top-Speed</dt><dd>{metric(data.speed,'km/h',3.6)}</dd></div>
                <div><dt><Zap/>Antritt</dt><dd>{metric(data.acceleration,'m/s²')}</dd></div>
              </dl>
            </section>
            <DnaRadar privateHistory comparison={data.comparison}>{distances}</DnaRadar>
          </>}
          {tab==='form' && <>
            <section className="aero-glass soc-review">
              <div className="soc-lens"><h2><Activity size={21}/> Aktuelle Form</h2>{distances}</div>
              {data.form.length ? <>
                <FormGraph key={distance} form={data.form}/>
                <p className="soc-note">{distance} m · Letzte 28 Tage · Bis zu zehn Läufe</p>
              </> : <>
                <div className="ad-form-start" aria-live="polite" aria-atomic="true">
                  <strong>{distance} m</strong>
                  <p>Keine Zeit in den letzten 28 Tagen.</p>
                  {best!=null&&<b>Bisherige Bestzeit · {formatRaceTime(best)}</b>}
                </div>
                <p className="soc-note">Ab drei Läufen im Diagramm siehst du deine Konstanz.</p>
                {solo}
              </>}
            </section>
            {showMetrics&&<section className="aero-glass soc-power">
              <h2><Zap size={21}/> Leistungsprofil</h2>
              <dl className="soc-metrics">
                {(data.form.length>0||data.speed!=null)&&<div><dt>Top-Speed</dt><dd>{metric(data.speed,'km/h',3.6)}</dd></div>}
                {(data.form.length>0||data.acceleration!=null)&&<div><dt>Antritt</dt><dd>{metric(data.acceleration,'m/s²')}</dd></div>}
                {data.form.length>0&&<div><dt>Konstanz</dt><dd>{metric(spread(data.form),'s',.001)}</dd></div>}
                {(data.form.length>0||profile.dna.duels>0)&&<div><dt>Duellsiege</dt><dd>{profile.dna.duels?profile.dna.wins+'/'+profile.dna.duels:'Offen'}</dd></div>}
              </dl>
              <p className="soc-note">{data.form.length?'Konstanz ab drei Läufen im Diagramm.':'Gesamter geladener Verlauf.'}
                {profile.dna.duels>0&&' Duellsiege über alle Distanzen.'}</p>
            </section>}
          </>}
          {tab==='history' && <HistoryPanel profile={profile} session={sessionSignal}/>}
          {tab==='awards' && <section className="aero-glass soc-awards">
            <h2><Medal size={22}/>{profile.medals.every(m=>m.earned)?'Alle Medaillen gesammelt':
              'Noch '+(100-profile.xp%100)+' XP bis Level '+(profile.level+1)}</h2>
            {profile.medals.some(m=>m.earned) && <p className="soc-note" role="status">
              {notice || 'Wähle ein Abzeichen für dein Profil auf diesem Gerät.'}</p>}
            {profile.medals.map(a=>{
              const pinned=pin?.id===a.id;
              return <div key={a.id} className={'soc-line'+(a.earned?' soc-earned':'')}>
                <Crest award={a}/>
                <div className="soc-grow"><b>{a.name}</b><small>{a.description}</small>
                  {a.earned && <small>{pinned?'Im Profil · ':''}+{a.xp} XP</small>}
                </div>
                {a.earned ? <button className="aero-glass soc-pin" aria-label={a.name+' im Profil'} aria-pressed={pinned}
                  onClick={()=>{
                    if (sessionSignal?.aborted) return;
                    if(a.id==='route'){
                      if(pinRouteAward(sessionSignal,!pinned))notify(pinned?'Temporäres Abzeichen entfernt.':'EXPLORER ist für diese Sitzung dein Abzeichen.');
                      return;
                    }
                    const saved=writePref(userId,'medal',pinned?'':a.id);
                    if(saved)pinRouteAward(sessionSignal,false);
                    notify(saved ? (pinned?'Abzeichen entfernt.':a.name+' ist jetzt dein Abzeichen.') : 'Abzeichen konnte nicht gespeichert werden.');
                  }}>{pinned?<PinOff size={19}/>:<Pin size={19}/>}</button>
                  :<strong><small>Offen</small>{a.xp} XP</strong>}
              </div>;
            })}
            <p className="soc-note">XP zählen einmal pro Medaille. Die Wettkampfwertung bleibt unabhängig.</p>
          </section>}
          {tab!=='history' && tab!=='form' && !best && solo}
          <p className="soc-note">Basis sind die letzten 150 Verlaufseinträge und bis zu 150 Solo-Trainings.</p>
        </>}
    </div>
  </main>;
}

function HistoryPanel({profile,session}: {profile:Profile;session?:AbortSignal}) {
  const navigate=useNavigate();
  const gaps=new Map<number,number>(RECORDED_DISTANCES.map(d=>[d,closestTimeGap(
    profile.recent.filter(r=>r.distance===d).map(r=>r.ms)
  )]));
  type Row=Profile['recent'][number];
  function open(row:Row) {
    return (event:MouseEvent<HTMLAnchorElement>)=>{
      if(!session || event.defaultPrevented || event.button!==0 || event.altKey || event.metaKey ||
        event.ctrlKey || event.shiftKey)return;
      event.preventDefault();
      const state=historySelection(session,row.mode,row.id);
      if(state)navigate('/stats?history=1',{state});
    };
  }
  return <>
    <section className="aero-glass soc-best" aria-label="Bestzeiten">
      <h2><Trophy size={20}/>Bestzeiten</h2>
      <dl className="soc-metrics">
        {RECORDED_DISTANCES.map(d=>{
          const best=profile.records[d];
          if(d===75 && !best)return null;
          const record=best && profile.recent.find(r=>r.distance===d && r.ms===best);
          const time=record && comparisonTime(record.ms,gaps.get(d)??0);
          return <div key={d}>
            <dt>{d} m{d===75?' · Archiv':''}</dt>
            <dd>{record?<Link to={d===75?'/stats?history=1':'/stats?distance='+d}
              onClick={d===75?open(record):undefined}
              aria-label={(d===75?'Archivzeit':'Bestzeit')+' über '+d+' m anzeigen, '+time}>
              {time}<ChevronRight size={16} aria-hidden/>
            </Link>:'—'}</dd>
          </div>;
        })}
      </dl>
    </section>
    <section className="aero-glass soc-recent">
      <h2><History size={21}/>Letzte Läufe<Link to="/stats?history=1">Alle</Link></h2>
      {!profile.recent.length && <p>Hier erscheinen deine abgeschlossenen Läufe.</p>}
      {profile.recent.slice(0,8).map(r=><Link key={r.mode+r.id} className="soc-line"
        to="/stats?history=1" onClick={open(r)}>
        <i className="soc-split" data-mode={r.mode} aria-hidden/>
        <div className="soc-grow"><b>{r.mode==='duel'?'1v1':'Training'} · {r.distance} m{r.distance===75?' · Archiv':''}</b>
          <small>{date.format(r.at)}</small></div>
        <strong>{comparisonTime(r.ms,gaps.get(r.distance)??0)}</strong>
        <Play size={16} fill="currentColor" aria-hidden/>
      </Link>)}
    </section>
  </>;
}
