import { SPRINT_DISTANCES } from '../lib/sprintDistance.ts';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity, ArrowRight, CalendarDays, Check, ChevronDown, Flag, Footprints, Gauge, History,
  RefreshCw, Route, ShieldCheck, Target, Trophy, Zap
} from 'lucide-react';
import '../street/ui/aero.css';
import { Screen, Tabs } from '../street/social/RankingUI';
import '../styles/statsPerformance.css';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { completeStatisticsEnabled } from '../lib/completeStatisticsMode';
import { useStatsGoal } from '../hooks/useStatsGoal';
import {
  calculateStatsOverview, clampProgress, formatStatsDistance, formatStatsTime, weeklyGoalDisplay
} from '../lib/statsDashboard';
import { performanceHistory } from '../lib/performanceHistory';

type Props = { userId?: string | null; sessionSignal?: AbortSignal };
const goals = [1000,3000,5000,10000] as const;

function ModeTabs({mode,set}:{mode:'duel'|'ghost';set:(mode:'duel'|'ghost')=>void}){
  return <Tabs options={['1v1','Training']} current={mode==='duel'?'1v1':'Training'}
    set={label=>set(label==='1v1'?'duel':'ghost')}/>;
}

function StatTile({icon:Icon,label,value}:{
 icon:typeof Footprints;label:string;value:string
}){
 return <div>
   <span><Icon size={15} aria-hidden/>{label}</span>
   <strong className="whitespace-nowrap tabular-nums">{value}</strong>
 </div>;
}

function ActivityChart({days}:{days:{key:string;label:string;sessions:number}[]}){
 const high=Math.max(1,...days.map(d=>d.sessions));
 return <div className="week-chart" role="img"
     aria-label={'Abgeschlossene Läufe je Wochentag: '+days.map(d=>d.label+': '+d.sessions).join(', ')}>
   <span className="week-chart-label">Läufe pro Tag</span>
   {days.map(d=><div aria-hidden key={d.key}>
     <b>{d.sessions}</b>
     <div><i className={d.sessions===high&&d.sessions?'is-peak':undefined}
       style={{height:d.sessions?Math.max(9,Math.round(d.sessions/high*100))+'%':'0%'}}/></div>
     <span>{d.label}</span>
   </div>)}
 </div>;
}

function SpeedGauge({fraction,active,percent,goalReady}:{
 fraction:number;active:boolean;percent:number|null;goalReady:boolean
}){
 const progress=clampProgress(fraction);
 const radius=77, circumference=2*Math.PI*radius, arc=circumference*230/360;
 const degrees=-115+230*progress;
 return <div className="week-speed" role="img"
   aria-label={!goalReady?'Wochenziel noch nicht bestätigt':percent!==null?'Wochenziel zu '+percent+' Prozent erreicht':'Für diesen Zeitraum ist noch keine Strecke aufgezeichnet'}>
   <svg viewBox="0 0 220 220" className="week-speed-svg" aria-hidden="true">
     <defs>
       <linearGradient id="statsGaugeStroke" x1="0" y1="1" x2="1" y2="0">
         <stop offset="0" stopColor="#1df5ff"/><stop offset=".53" stopColor="#1ef2ed"/>
         <stop offset=".62" stopColor="#c5ff00"/><stop offset="1" stopColor="#e3ff13"/>
       </linearGradient>
       <filter id="statsGaugeGlow"><feGaussianBlur stdDeviation="3"/></filter>
     </defs>
     {Array.from({length:11},(_,i)=><line key={i} x1="110" y1="8" x2="110" y2="20"
       transform={'rotate('+(-115+i*23)+' 110 110)'} stroke="#70c9e1" strokeWidth="2" opacity=".55"/>)}
     <circle cx="110" cy="110" r={radius} className="week-speed-track" strokeDasharray={arc+' '+circumference}/>
     <circle cx="110" cy="110" r={radius} className="week-speed-progress-glow"
       strokeDasharray={circumference} strokeDashoffset={active?circumference-arc*progress:circumference}/>
     <circle cx="110" cy="110" r={radius} className="week-speed-progress"
       strokeDasharray={circumference} strokeDashoffset={active?circumference-arc*progress:circumference}/>
     <g className="week-speed-needle" style={{transform:'rotate('+(active?degrees:-115)+'deg)'}}>
       <path d="M106 113L110 44L114 113Z" fill="#d4ff10" stroke="#efff8e" strokeWidth="1"/>
       <circle cx="110" cy="110" r="7" fill="#d6ff14" stroke="#fff" strokeWidth="1"/>
     </g>
   </svg>
   <div className="week-speed-center" aria-hidden="true">
     <strong>{percent!==null?percent+'%':'—'}</strong>
   </div>
 </div>;
}

export default function StatsScreen({userId,sessionSignal}:Props) {
 const expired=useSyncExternalStore(stop=>{
   sessionSignal?.addEventListener('abort',stop);
   return ()=>sessionSignal?.removeEventListener('abort',stop);
 },()=>!!sessionSignal?.aborted,()=>!!sessionSignal?.aborted);
 if(!userId||expired)return <Screen title="Diese Woche" scene="standings" className="account-week" back="/home">
   <section className="aero-glass soc-gate">
     <h2>Dein Wochenziel</h2>
     <p>Melde dich an, um deine Ergebnisse und Ziele zu sehen.</p>
     <Link className="aero-cta" to="/login?next=%2Fstats%3Fview%3Dweek">Anmelden <ArrowRight size={17}/></Link>
   </section>
 </Screen>;
 return <WeeklyStats userId={userId} sessionSignal={sessionSignal}/>;
}

function WeeklyStats({userId,sessionSignal}:Props){
 const completeMode=completeStatisticsEnabled(import.meta.env.VITE_COMPLETE_STATISTICS_ENABLED, import.meta.env.VITE_HISTORY_PAIR_BATCH_ENABLED);
 const {races,ghostSessions,totals,loading,error,refresh,now,statisticsRaces,statisticsGhostSessions}=useRunnerHistory(userId,completeMode,sessionSignal);
 const goal=useStatsGoal(userId);
 const {search}=useLocation();
 const historyRequested=new URLSearchParams(search).get('history')==='1';
 const [historyOpen,setHistoryOpen]=useState(historyRequested);
 const [historyLimit,setHistoryLimit]=useState(12);
 useEffect(()=>setHistoryLimit(12),[userId]);
 useEffect(()=>{if(historyRequested)setHistoryOpen(true);},[historyRequested]);
 useEffect(()=>{
   if(!historyRequested || !userId || loading || error)return;
   const frame=requestAnimationFrame(()=>document.getElementById('stats-history')?.scrollIntoView({block:'start'}));
   return()=>cancelAnimationFrame(frame);
 },[historyRequested,userId,loading,error]);
 const [goalDraft,setGoalDraft]=useState(goal.goalM);
 const [savedGoal,setSavedGoal]=useState<number|null>(null);
 const [active,setActive]=useState(false);
 const [recordChoice,setRecordMode]=useState<'duel'|'ghost'>();
 const performance=useMemo(()=>performanceHistory(races,ghostSessions,now.getTime()),[races,ghostSessions,now]);
 const [performanceMode,setPerformanceMode]=useState<'duel'|'ghost'>('duel');
 const performanceRows=useMemo(()=>performance.filter(r=>r.mode===performanceMode).slice(0,12),[performance,performanceMode]);
 const stats=useMemo(()=>calculateStatsOverview(statisticsRaces,statisticsGhostSessions,now,totals),[statisticsRaces,statisticsGhostSessions,now,totals]);
 // Prefer a populated sprint row until the runner explicitly chooses a mode.
 const recordMode=recordChoice??(!SPRINT_DISTANCES.some(d=>stats.bestTimes[d]!==null)
   &&SPRINT_DISTANCES.some(d=>stats.ghostBestTimes[d]!==null)?'ghost':'duel');
 useEffect(()=>setGoalDraft(goal.goalM),[goal.goalM]);
 useEffect(()=>{
   if(goal.loading||goal.error||savedGoal!==goal.goalM)setSavedGoal(null);
 },[goal.loading,goal.error,goal.goalM,savedGoal]);
 useEffect(()=>{
   setActive(false);
   if(!userId || loading || error)return;
   const frame=requestAnimationFrame(()=>setActive(true));
   return()=>cancelAnimationFrame(frame);
 },[userId,loading,error]);
 const goalReady=!goal.loading&&!goal.error;
 const goalMeasured=goalReady&&stats.weeklyMeasuredDistanceM!==null;
 const progress=goalMeasured&&stats.weeklyMeasuredDistanceM!==null?stats.weeklyMeasuredDistanceM/goal.goalM:0;
 const saved=goalReady&&!goal.saving&&savedGoal===goal.goalM&&savedGoal===goalDraft;
 const allEntries=useMemo(()=>[
   ...races.map(r=>({id:'d-'+r.id,at:r.occurredAt,
     title:(r.archivedPersonal?'ARCHIV':'1V1')+' · '+r.distanceM+' M',time:formatStatsTime(r.timeMs),
     sub:r.archivedPersonal?'PRIVATE LAUFZEIT · OHNE WERTUNG':r.completed?r.outcome==='won'?'DUELL GEWONNEN':r.outcome==='lost'?'DUELL VERLOREN':r.outcome==='tie'?'REMIS':'ERGEBNIS GESPEICHERT':'DUELL NICHT ABGESCHLOSSEN'})),
   ...ghostSessions.map(g=>({id:'g-'+g.id,at:g.created_at,
     title:'TRAINING · '+g.target_distance_m+' M',time:formatStatsTime(g.elapsed_ms),
     sub:g.run_state==='finished'?'ABGESCHLOSSEN':'TRAINING ABGEBROCHEN'})),
 ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id)),[races,ghostSessions]);
 const entries=useMemo(()=>allEntries.slice(0,historyLimit),[allEntries,historyLimit]);
 const weekly=weeklyGoalDisplay(stats.weeklyMeasuredDistanceM,goalReady?goal.goalM:null);

 const winRate=stats.completedDuels?Math.round(stats.wins/stats.completedDuels*100):null;
 const weekDate=(day:number)=>new Date(stats.days[day].key+'T12:00:00').toLocaleDateString('de-DE',{day:'numeric',month:'short'});
 const saveGoal=async()=>{
   setSavedGoal(null);
   if(await goal.save(goalDraft)){setSavedGoal(goalDraft);}
 };

 return <Screen title="Diese Woche" scene="standings" className="account-week" back="/stats"
   caption={<span className="week-range"><CalendarDays size={16} aria-hidden/>{weekDate(0)} – {weekDate(6)}</span>}>
   {error&&<div role="alert">{error}
     <button type="button" className="aero-button" onClick={refresh}><RefreshCw size={16}/>Erneut laden</button>
   </div>}
   {loading&&<p role="status">Deine Läufe werden geladen …</p>}
   {!loading&&!error&&<>
     <section className="aero-glass week-activity" aria-label="Abgeschlossene Läufe dieser Woche"
       id="stats-week" data-active={active}>
       <div className="week-metrics">
         <StatTile icon={Flag} label="LÄUFE" value={String(totals.weeklySessions)}/>
         <StatTile icon={Footprints} label="SCHRITTE" value={totals.weeklySteps===null?'—':totals.weeklySteps.toLocaleString('de-DE')}/>
         <StatTile icon={Route} label="STRECKE" value={weekly.distance}/>
       </div>
       {totals.weeklyStepSessions < totals.weeklySessions && <p>
         {totals.weeklyStepSessions ? `Schritte aus ${totals.weeklyStepSessions} von ${totals.weeklySessions} Läufen.` : 'Keine Schrittwerte verfügbar.'}
       </p>}
       {totals.weeklySessions>0 ? <ActivityChart days={stats.days}/> :
         <div className="week-opening">
           <p>Noch kein Lauf in dieser Woche.</p>
           <Link className="aero-cta" to="/races">Zum Sprint <ArrowRight size={16} aria-hidden/></Link>
         </div>}
     </section>

     <section className="aero-glass" aria-labelledby="stats-form">
       <h2 id="stats-form"><Target size={22} aria-hidden/>Wochenziel</h2>
       <div className="week-form">
         <SpeedGauge fraction={progress} active={active&&goalReady} percent={weekly.percent} goalReady={goalReady}/>
         <div>
           <strong>{weekly.distance} / {formatStatsDistance(goalReady?goal.goalM:null)}</strong>
           <div className="week-progress" role="progressbar" aria-valuemin={goalReady?0:undefined} aria-valuemax={goalReady?goal.goalM:undefined}
             aria-valuenow={goalMeasured?Math.min(goal.goalM,stats.weeklyMeasuredDistanceM??0):undefined}
             aria-valuetext={weekly.percent===null?undefined:weekly.percent+' Prozent'}
             aria-label={goalReady?'Fortschritt zum persönlichen Wochenziel':'Wochenziel noch nicht bestätigt'}>
             <span style={{transform:'scaleX('+(active?clampProgress(progress):0)+')'}}/>
           </div>
           {weekly.remaining&&<p>{weekly.remaining}</p>}
           <p><CalendarDays size={16} aria-hidden/>{stats.activeDaysThisWeek} von 7 Tagen aktiv</p>
           <p><Zap size={16} aria-hidden/>Serie · {stats.currentStreak===1?'1 Tag':stats.currentStreak+' Tage'}</p>
         </div>
       </div>
       {goal.loading&&<p role="status">Ziel wird geladen …</p>}
       {goal.error&&<div role="alert">{goal.error}
         {!goal.saving&&<button type="button" className="aero-button" onClick={goal.refresh}><RefreshCw size={16}/>Erneut laden</button>}
       </div>}
       {goalReady&&<details className="week-goal">
         <summary className="aero-button">Wochenziel anpassen <ChevronDown aria-hidden size={19}/></summary>
         <div className="week-controls">
           <label htmlFor="stats-goal-select">Distanz pro Woche</label>
           <select id="stats-goal-select" value={goalDraft} disabled={goal.saving}
             onChange={e=>{setGoalDraft(Number(e.target.value));setSavedGoal(null);}}>
             {goals.map(m=><option key={m} value={m}>{(m/1000).toLocaleString('de-DE')} km</option>)}
           </select>
           <button type="button" className="aero-cta" disabled={goal.saving||goalDraft===goal.goalM} onClick={saveGoal}>
             {goal.saving?'Speichert …':saved?'Gespeichert':'Speichern'} {saved&&<Check size={16} aria-hidden/>}
           </button>
         </div>
         <p role="status">{saved?'Dein neues Ziel ist gespeichert.':'Dieses Ziel gilt für dein RUNNIT-Konto.'}</p>
       </details>}
     </section>

     <section className="aero-glass" aria-labelledby="stats-records">
       <h2 id="stats-records"><Trophy size={22} aria-hidden/>Deine Bestzeiten</h2>
       <p>Gesamter {completeMode?'':'geladener '}Verlauf · alle Wochen</p>
       <ModeTabs mode={recordMode} set={setRecordMode}/>
       <div className="week-metrics" aria-live="polite">
         {SPRINT_DISTANCES.map(d=><div key={d}>
           <span>{d} m</span><strong>{formatStatsTime(recordMode==='duel'?stats.bestTimes[d]:stats.ghostBestTimes[d])}</strong>
         </div>)}
       </div>
       {(recordMode==='duel'?stats.bestTimes[75]:stats.ghostBestTimes[75])!==null&&
         <p>Archiv · 75 m · {formatStatsTime(recordMode==='duel'?stats.bestTimes[75]:stats.ghostBestTimes[75])}</p>}
       <p>{recordMode==='duel'?'Nur Duelle mit beiden Zeiten.':'Solo und Ghost · privat, ohne Rangliste.'}</p>
     </section>

     <section className="aero-glass" aria-labelledby="stats-duel">
       <h2 id="stats-duel"><Flag size={22} aria-hidden/>Duellbilanz</h2>
       <div className="week-metrics">
         <div><span>Duelle</span><strong>{stats.completedDuels}</strong></div>
         <div><span>Siege</span><strong>{stats.wins}</strong></div>
         <div><span>Siegquote</span><strong>{winRate===null?'—':winRate+'%'}</strong></div>
       </div>
       <p>Niederlagen · {stats.losses} &nbsp; Remis · {stats.ties}</p>
       <h2><Activity size={22} aria-hidden/>Training</h2>
       <div className="week-metrics">
         <div><span>Läufe</span><strong>{stats.soloTrainings}</strong></div>
         <div><span>Tage</span><strong>{stats.trainingDays}</strong></div>
         <div><span>Strecke</span><strong>{formatStatsDistance(stats.soloMeasuredDistanceM)}</strong></div>
       </div>
       <p>Jeder Tag mit Solo- oder Ghost-Lauf zählt einmal.</p>
     </section>

     <details className="aero-glass week-history" open={historyOpen} onToggle={event=>setHistoryOpen(event.currentTarget.open)}>
       <summary id="stats-history"><History aria-hidden size={21}/>Letzte Läufe ({allEntries.length})<ChevronDown aria-hidden/></summary>
       {entries.length===0?<p>Noch keine Läufe gespeichert.</p>:
         <ol>{entries.map(e=><li key={e.id}><span><strong>{e.title}</strong><small>{e.sub} · {Number.isFinite(Date.parse(e.at))?new Date(e.at).toLocaleDateString('de-DE'):''}</small></span><b>{e.time}</b></li>)}</ol>}
       {entries.length<allEntries.length&&<button type="button" className="aero-button" onClick={()=>setHistoryLimit(n=>n+12)}>Ältere Läufe anzeigen ({allEntries.length-entries.length})</button>}
       {entries.length>12&&<button type="button" className="aero-button" onClick={()=>setHistoryLimit(12)}>Weniger anzeigen</button>}
       {allEntries.length>0&&<p>Bis zu 150 Duell- und Archiveinträge und 150 Trainings. Ältere Daten können fehlen.</p>}
     </details>
     <details className="aero-glass week-history">
       <summary id="stats-performance"><Gauge size={21} aria-hidden/>Leistungsverlauf<ChevronDown aria-hidden/></summary>
       <ModeTabs mode={performanceMode} set={setPerformanceMode}/>
       {performanceRows.length===0?<p>Noch keine gültigen Leistungsmessungen gespeichert.</p>:
         <ol>{performanceRows.map(r=><li key={r.id}><span><strong>{r.distance} m · {new Date(r.at).toLocaleDateString('de-DE')}</strong><small>Max. Beschleunigung · {r.acceleration===null?'—':r.acceleration.toFixed(2).replace('.',',')+' m/s²'}</small></span><b>{r.speed===null?'—':r.speed.toFixed(1).replace('.',',')+' km/h'}</b></li>)}</ol>}
       <p>Letzte 12 Läufe mit Messwerten je Modus. Beta-Spitzenwerte ohne Rekordwertung.</p>
     </details>
     <p className="soc-note"><ShieldCheck aria-hidden size={17}/>
       {completeMode?'':'Nur geladene Läufe. '}GPS und Bewegungssensoren sind experimentell. Ein Strich steht für fehlende Messwerte.
     </p>
   </>}
   <Link to="/map" className="aero-cta"><Gauge size={20}/>Zur Karte <ArrowRight size={19}/></Link>
 </Screen>;
}
