import { SPRINT_DISTANCES } from '../lib/sprintDistance.ts';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Activity, ArrowRight, CalendarDays, Check, Flag, Footprints, Gauge,
  RefreshCw, Route, ShieldCheck, Target, Trophy, Zap
} from 'lucide-react';
import BottomNav from '../components/ui/BottomNav';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { completeStatisticsEnabled } from '../lib/completeStatisticsMode';
import { useStatsGoal } from '../hooks/useStatsGoal';
import {
  calculateStatsOverview, clampProgress, formatStatsDistance, formatStatsTime
} from '../lib/statsDashboard';
import { performanceHistory } from '../lib/performanceHistory';

type Props = { userId?: string | null; sessionSignal?: AbortSignal };
const goals = [1000,3000,5000,10000] as const;

function Headline({children,detail,id}: {children:ReactNode,detail?:ReactNode,id?:string}){
  return <div className="stats-v2-section-head"><span aria-hidden="true" className="stats-v2-stripes">///</span><h2 id={id}>{children}</h2>{detail&&<span className="stats-v2-head-detail">{detail}</span>}</div>;
}
function StatTile({icon:Icon,label,value,foot}:{
 icon:typeof Footprints;label:string;value:string;foot:string
}){
 return <div className="stats-v2-tile">
   <Icon className="stats-v2-tile-icon" aria-hidden="true"/>
   <div><span className="stats-v2-tile-label">{label}</span>
    <strong className="stats-v2-tile-value whitespace-nowrap tabular-nums">{value}</strong>
    <small>{foot}</small></div>
 </div>;
}

function ActivityChart({days}:{
 days:{key:string;label:string;sessions:number}[]
}){
 const high=Math.max(1,...days.map(d=>d.sessions));
 return <div className="stats-v2-chart" role="img"
     aria-label={'Abgeschlossene Läufe je Wochentag: '+days.map(d=>d.label+': '+d.sessions).join(', ')}>
   <div className="stats-v2-chart-lines" aria-hidden="true"><i/><i/><i/><i/></div>
   <div className="stats-v2-bars" aria-hidden="true">
    {days.map(d=><div className="stats-v2-bar-slot" key={d.key}>
      <div className="stats-v2-bar-track">
        <div className={'stats-v2-bar-fill'+(d.sessions===high && d.sessions>0?' is-peak':'')}
          style={{'--bar-height':d.sessions?Math.max(9,Math.round(d.sessions/high*100))+'%':'0%'} as CSSProperties}>
          {d.sessions>0&&<span className="stats-v2-bar-label">{d.sessions}</span>}
        </div>
      </div>
      <strong>{d.label}</strong>
    </div>)}
   </div>
 </div>;
}

function SpeedGauge({fraction,active,measured,goalReady}:{
 fraction:number;active:boolean;measured:boolean;goalReady:boolean
}){
 const progress=clampProgress(fraction);
 const radius=77, circumference=2*Math.PI*radius;
 const degrees=-115+230*progress;
 return <div className="stats-v2-speed" role="img"
   aria-label={!goalReady?'Wochenziel noch nicht bestätigt':measured?'Wochenziel zu '+Math.round(progress*100)+' Prozent erreicht':'Für diesen Zeitraum ist noch keine Strecke aufgezeichnet'}>
   <svg viewBox="0 0 220 220" className="stats-v2-speed-svg" aria-hidden="true">
     <defs>
       <linearGradient id="statsGaugeStroke" x1="0" y1="1" x2="1" y2="0">
         <stop offset="0" stopColor="#1df5ff"/><stop offset=".53" stopColor="#1ef2ed"/>
         <stop offset=".62" stopColor="#c5ff00"/><stop offset="1" stopColor="#e3ff13"/>
       </linearGradient>
       <filter id="statsGaugeGlow"><feGaussianBlur stdDeviation="3"/></filter>
     </defs>
     {Array.from({length:11},(_,i)=><line key={i} x1="110" y1="8" x2="110" y2="20"
       transform={'rotate('+(-115+i*23)+' 110 110)'} stroke="#70c9e1" strokeWidth="2" opacity=".55"/>)}
     <circle cx="110" cy="110" r={radius} className="stats-v2-speed-track"/>
     <circle cx="110" cy="110" r={radius} className="stats-v2-speed-progress-glow"
       strokeDasharray={circumference} strokeDashoffset={active?circumference*(1-progress):circumference}/>
     <circle cx="110" cy="110" r={radius} className="stats-v2-speed-progress"
       strokeDasharray={circumference} strokeDashoffset={active?circumference*(1-progress):circumference}/>
     <g className="stats-v2-speed-needle" style={{transform:'rotate('+(active?degrees:-115)+'deg)'}}>
       <path d="M106 113L110 44L114 113Z" fill="#d4ff10" stroke="#efff8e" strokeWidth="1"/>
       <circle cx="110" cy="110" r="7" fill="#d6ff14" stroke="#fff" strokeWidth="1"/>
     </g>
   </svg>
   <div className="stats-v2-speed-center" aria-hidden="true">
     <Zap size={19}/><strong>{measured?Math.round(progress*100)+'%':'—'}</strong>
     <span>WOCHENZIEL</span>
   </div>
 </div>;
}

export default function StatsScreen({userId,sessionSignal}:Props) {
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
 const [recordMode,setRecordMode]=useState<'duel'|'ghost'>('duel');
 const performance=useMemo(()=>performanceHistory(races,ghostSessions,now.getTime()),[races,ghostSessions,now]);
 const [performanceMode,setPerformanceMode]=useState<'duel'|'ghost'>('duel');
 const performanceRows=useMemo(()=>performance.filter(r=>r.mode===performanceMode).slice(0,12),[performance,performanceMode]);
 const stats=useMemo(()=>calculateStatsOverview(statisticsRaces,statisticsGhostSessions,now,totals),[statisticsRaces,statisticsGhostSessions,now,totals]);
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
     title:'1V1 · '+r.distanceM+' M',time:formatStatsTime(r.timeMs),
     sub:r.archivedPersonal?'PRIVATE LAUFZEIT · OHNE WERTUNG':r.completed?r.outcome==='won'?'DUELL GEWONNEN':r.outcome==='lost'?'DUELL VERLOREN':r.outcome==='tie'?'REMIS':'ERGEBNIS GESPEICHERT':'DUELL NICHT ABGESCHLOSSEN'})),
   ...ghostSessions.map(g=>({id:'g-'+g.id,at:g.created_at,
     title:'GHOST · '+g.target_distance_m+' M',time:formatStatsTime(g.elapsed_ms),
     sub:g.run_state==='finished'?'SOLO-TRAINING · ABGESCHLOSSEN':'TRAINING ABGEBROCHEN'})),
 ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id)),[races,ghostSessions]);
 const entries=useMemo(()=>allEntries.slice(0,historyLimit),[allEntries,historyLimit]);

 const winRate=stats.completedDuels?Math.round(stats.wins/stats.completedDuels*100):null;
 const saveGoal=async()=>{
   setSavedGoal(null);
   if(await goal.save(goalDraft)){setSavedGoal(goalDraft);}
 };

 return <main className="runnit-game-home runnit-stats-screen runnit-stats-v2 text-white">
   <div className="stats-v2-scene" aria-hidden="true"/>
   <div className="stats-v2-stage" data-active={active?'true':'false'}>
     <header className="stats-v2-hero">
       <div className="stats-v2-brand" role="img" aria-label="RUNNIT" />
       <h1>DEINE <em>STATS.</em></h1>
       <p className="stats-v2-kicker">DEIN PROTOKOLL · SERVERGESPEICHERT</p>
       <p className="stats-v2-intro">Deine Läufe, Bestzeiten und Trainingsdaten – aus deinem RUNNIT-Konto.</p>
     </header>

     {!userId ? <section className="stats-v2-panel stats-v2-login" role="status">
       <Headline>DEIN <em>PROTOKOLL</em></Headline>
       <p>Melde dich an, um deine gespeicherten Ergebnisse und Ziele zu sehen.</p>
       <Link className="stats-v2-link" to="/login?next=%2Fstats">ANMELDEN <ArrowRight size={17}/></Link>
     </section>:
     <>
      {(error||goal.error)&&<div role="alert" className="stats-v2-error">
       <span>{error||goal.error}</span>
       <button type="button" onClick={()=>{refresh();goal.refresh();}}><RefreshCw size={15}/> ERNEUT LADEN</button>
      </div>}
      {(loading||goal.loading)&&<div role="status" className="stats-v2-panel stats-v2-loading">
        <Activity size={19}/> DEINE DATEN WERDEN GELADEN …
      </div>}
      {!loading&&!error&&<>
       <section className="stats-v2-panel" aria-labelledby="stats-week">
         <Headline id="stats-week" detail="NUR RUNNIT-LÄUFE">DIESE <span>WOCHE</span></Headline>
         <div className="stats-v2-week-tiles">
           <StatTile icon={Footprints} label="LÄUFE" value={String(totals.weeklySessions)} foot="abgeschlossen"/>
           <StatTile icon={Activity} label="SCHRITTE" value={totals.weeklySteps===null?'—':totals.weeklySteps.toLocaleString('de-DE')} foot="aufgezeichnet"/>
           <StatTile icon={Route} label="STRECKE" value={formatStatsDistance(totals.weeklyDistanceM)} foot="gemessen"/>
         </div>
       </section>

       <section className="stats-v2-panel" aria-labelledby="stats-activity">
         <Headline id="stats-activity" detail="LÄUFE PRO TAG">AKTIVITÄT</Headline>
         <ActivityChart days={stats.days}/>
       </section>

       <section className="stats-v2-panel" aria-labelledby="stats-duel">
         <Headline id="stats-duel">DUELLE <em>VS</em> SOLO</Headline>
         <div className="stats-v2-compare">
           <div className="stats-v2-compare-card">
             <h3><Flag size={22}/> DUELL-<span>BILANZ</span></h3>
             <div className="stats-v2-compare-values">
               <div><strong>{stats.completedDuels}</strong><small>DUELLE</small></div>
               <div><strong>{stats.wins}</strong><small>SIEGE</small></div>
               <div><strong>{stats.losses}</strong><small>NIED.</small></div>
               <div><strong>{winRate===null?'—':winRate+'%'}</strong><small>SIEGQUOTE</small></div>
             </div>
           </div>
           <div className="stats-v2-compare-card stats-v2-compare-card--solo">
             <h3><Footprints size={22}/> SOLO</h3>
             <div className="stats-v2-compare-values">
               <div><strong>{stats.soloTrainings}</strong><small>TRAININGS</small></div>
               <div><strong>{stats.ghostTrainings}</strong><small>GHOST</small></div>
               <div className="stats-v2-span-two"><strong>{formatStatsDistance(stats.soloMeasuredDistanceM)}</strong><small>SOLO-STRECKE</small></div>
             </div>
           </div>
         </div>
         <p className="stats-v2-caption">Ghost zählt nur als Solo · Remis: {stats.ties}</p>
       </section>

       <section className="stats-v2-panel" aria-labelledby="stats-records">
         <Headline id="stats-records" detail={<Trophy size={17} aria-hidden="true" />}>PERSÖNLICHE BESTZEITEN</Headline>
         <div className="stats-v2-record-grid">
           {SPRINT_DISTANCES.map(d=><div className="stats-v2-record" key={d}>
             <span>{d} m</span><strong>{formatStatsTime(recordMode==='duel'?stats.bestTimes[d]:stats.ghostBestTimes[d])}</strong>
           </div>)}
           <button type="button" className="stats-v2-record" aria-label="Bestzeiten zwischen Duell und Ghost wechseln" onClick={()=>setRecordMode(mode=>mode==='duel'?'ghost':'duel')}><span>MODUS ↻</span><strong>{recordMode==='duel'?'1V1':'GHOST'}</strong></button>
         </div>
         {(recordMode==='duel'?stats.bestTimes[75]:stats.ghostBestTimes[75])!==null &&
           <p className="stats-v2-caption">Archiv · 75 m · {formatStatsTime(recordMode==='duel'?stats.bestTimes[75]:stats.ghostBestTimes[75])}</p>}
         <p className="stats-v2-caption">{recordMode==='duel'?'Beidseitig erfasste Duelle · Modus antippen für Ghost.':'Private Ghost-Bestzeiten · keine Ranglistenwertung.'}</p>
       </section>

       <section className="stats-v2-panel stats-v2-form" aria-labelledby="stats-form">
         <Headline id="stats-form">AKTUELLE <em>FORM</em></Headline>
         <div className="stats-v2-form-body">
           <SpeedGauge fraction={progress} active={active&&goalReady} measured={goalMeasured} goalReady={goalReady}/>
           <div className="stats-v2-form-info">
             <div className="stats-v2-form-line"><CalendarDays aria-hidden="true"/><div><span>AKTIVE TAGE · DIESE WOCHE</span><strong>{stats.activeDaysThisWeek} TAGE</strong></div></div>
             <div className="stats-v2-form-line"><Zap aria-hidden="true"/><div><span>LAUF-SERIE</span><strong>{stats.currentStreak} TAGE AM STÜCK</strong></div></div>
             <div className="stats-v2-goal-copy"><Target aria-hidden="true"/><div><span>WOCHENZIEL</span><strong>{formatStatsDistance(stats.weeklyMeasuredDistanceM)} / {formatStatsDistance(goalReady?goal.goalM:null)}</strong></div></div>
             <div className="stats-v2-progress" role="progressbar" aria-valuemin={goalReady?0:undefined} aria-valuemax={goalReady?goal.goalM:undefined}
               aria-valuenow={goalMeasured?Math.min(goal.goalM,stats.weeklyMeasuredDistanceM??0):undefined}
               aria-label={goalReady?'Fortschritt zum persönlichen Wochenziel':'Wochenziel noch nicht bestätigt'}>
               <span style={{transform:'scaleX('+(active?clampProgress(progress):0)+')'}}/>
             </div>
           </div>
         </div>
         <details className="stats-v2-goal-details">
           <summary>WOCHENZIEL ANPASSEN <span aria-hidden="true">⌄</span></summary>
           <div className="stats-v2-goal-controls">
             <label htmlFor="stats-goal-select">ZIEL-DISTANZ</label>
             <select id="stats-goal-select" value={goalDraft} disabled={goal.saving||goal.loading}
               onChange={e=>{setGoalDraft(Number(e.target.value));setSavedGoal(null);}}>
               {goals.map(m=><option key={m} value={m}>{(m/1000).toLocaleString('de-DE')} km</option>)}
             </select>
             <button type="button" disabled={goal.saving||goal.loading||goalDraft===goal.goalM} onClick={saveGoal}>
               {goal.saving?'SPEICHERT …':saved?'GESPEICHERT':'SPEICHERN'} {saved?<Check size={15}/>:null}
             </button>
           </div>
           <p className="stats-v2-caption">Dein Wochenziel wird für dein Konto in Supabase gespeichert. Der Tacho startet bei jedem Öffnen neu.</p>
         </details>
       </section>

       <details className="stats-v2-panel stats-v2-history" aria-labelledby="stats-history" open={historyOpen} onToggle={event=>setHistoryOpen(event.currentTarget.open)}>
         <summary><Headline id="stats-history" detail={allEntries.length+' GELADEN'}>LETZTE <em>LÄUFE</em></Headline></summary>
         {entries.length===0?<p className="stats-v2-caption">Noch keine Läufe gespeichert.</p>:
         <ol>{entries.map(e=><li key={e.id}><span><strong>{e.title}</strong><small>{e.sub} · {Number.isFinite(Date.parse(e.at))?new Date(e.at).toLocaleDateString('de-DE'):''}</small></span><b>{e.time}</b></li>)}</ol>}
         {entries.length<allEntries.length&&<button type="button" className="stats-v2-link" onClick={()=>setHistoryLimit(n=>n+12)}>ÄLTERE LÄUFE ANZEIGEN ({allEntries.length-entries.length})</button>}
         {entries.length>12&&<button type="button" className="stats-v2-link" onClick={()=>setHistoryLimit(12)}>WENIGER ANZEIGEN</button>}
         {allEntries.length>0&&<p className="stats-v2-caption">Bis zu 150 geladene Duell-/Archiveinträge und 150 Ghost Runs. Ältere Daten können fehlen.</p>}
       </details>
       <details className="stats-v2-panel stats-v2-history" aria-labelledby="stats-performance">
         <summary><Headline id="stats-performance" detail={<Gauge size={17} aria-hidden="true"/>}>LEISTUNGS<em>VERLAUF</em></Headline></summary>
         <button type="button" className="stats-v2-link" onClick={()=>setPerformanceMode(m=>m==='duel'?'ghost':'duel')}>MODUS: {performanceMode==='duel'?'1V1':'GHOST'} ↻</button>
         {performanceRows.length===0?<p className="stats-v2-caption">Noch keine gültigen Leistungsmessungen gespeichert.</p>:
          <ol>{performanceRows.map(r=><li key={r.id}><span><strong>{r.distance} M · {new Date(r.at).toLocaleDateString('de-DE')}</strong><small>MAX. BESCHLEUNIGUNG: {r.acceleration===null?'—':r.acceleration.toFixed(2).replace('.',',')+' m/s²'}</small></span><b>{r.speed===null?'—':r.speed.toFixed(1).replace('.',',')+' km/h'}</b></li>)}</ol>}
         <p className="stats-v2-caption">Letzte 12 Läufe mit Messwerten je Modus. Beta-Spitzenwerte, keine verifizierten Rekorde. Fehlende Messwerte bleiben leer.</p>
       </details>
       <p className="stats-v2-safety"><ShieldCheck aria-hidden="true" size={18}/>
         Die Anzeige basiert auf gespeicherten Beta-Renndaten. GPS-/IMU-Messungen sind noch nicht unabhängig manipulationssicher.
       </p>
      </>}
     </>}
     <Link to="/map" className="stats-v2-next"><Gauge size={20}/> ZUM NÄCHSTEN LAUF <ArrowRight size={19}/></Link>
   </div>
   <BottomNav/>
 </main>;
}
