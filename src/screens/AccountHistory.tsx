declare const __RUNNIT_REVIEWED_REPLAY__:boolean;
import { pendingReplayWithdrawals } from '../lib/duelReplayView';
import TrainingRecovery from '../components/race/TrainingRecovery';
import HistoryWithdrawal from '../components/race/HistoryWithdrawal';
import {legacySprint60} from '../lib/legacySprint60';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChartNoAxesCombined, ChevronRight, Flag, History, Play, RotateCcw, Timer } from 'lucide-react';
import { useRunnerHistory } from '../hooks/useRunnerHistory';
import { duelComparison, formatRaceClock, trainingTime } from '../lib/raceTimeDisplay';
import type { SelectSolo } from '../hooks/useSoloComparison';
import { rememberedCourses } from '../lib/accountRouteHistory';
import { km } from '../street/courseUnits';
import { accountHistory, type HistoryRun } from '../lib/accountHistory';
import { closeHistorySelection, selectedRun } from '../lib/historySelection';
import { isSprintDistance, SPRINT_DISTANCES } from '../lib/sprintDistance';
import { closestTimeGap } from '../street/resultPrecision';
import { boardMargin, comparisonTime } from '../street/social/RankingUI';
import FormGraph from '../street/social/FormGraph';
import { DuelSoloGoal, FinishHero, FinishMetrics, FinishPair } from '../street/ui/FinishBoard';
import FirstRun from '../street/ui/FirstRun';
import ResultCard from '../street/ui/ResultCard';
import '../street/street.css';
import '../styles/accountHistory.css';

type Props={userId:string;session:AbortSignal;
  selectSolo?:SelectSolo};
const mode=(run:HistoryRun)=>run.mode==='duel'?'1v1':run.mode==='archive'?'Eigenzeit':'Training';
const archived=(run:HistoryRun)=>run.mode==='archive';
const stamp=(run:HistoryRun)=>new Date(run.created).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
const rowKey=(run:HistoryRun)=>run.mode+':'+run.id;
const status=(run:HistoryRun)=>archived(run)?'Archiv':run.outcome==='won'?'Sieg':run.outcome==='lost'?'Niederlage':
  run.outcome==='tie'?'Gleichstand':'Persönlich';
function next(run:HistoryRun){
  if(!isSprintDistance(run.distance))return '/races';
  if(run.mode==='duel' && legacySprint60(run.distance))return '/races?mode=live&distance=60';
  return run.mode==='duel'?'/map?distance='+run.distance:'/races?mode=solo&distance='+run.distance;
}

// Only the confirmed measurements survive a historical read. No derived
// trace, simulated opponent, inferred peak speed or new result submission.
function HistoricalFinish({run,gap,retry,selectSolo}:{
  run:HistoryRun;gap:number;retry:React.MouseEventHandler<HTMLAnchorElement>;selectSolo?:SelectSolo
}){
  const {opponentMs,ms,distance,outcome}=run;
  // A complete pair keeps the live finish precision on reopening and export,
  // independent of which other runs happen to be in the loaded list.
  const pair=opponentMs===null?null:duelComparison(ms,opponentMs);
  const time=pair?.mine??(run.mode==='ghost' ? trainingTime(ms) : comparisonTime(ms,gap));
  const winner=outcome==='won';
  const heading=winner?'Sieg':outcome==='lost'?'Niederlage':outcome==='tie'?'Gleichstand':'Deine Zeit';
  const focus=pair?.gap?pair.gap+(winner?' voraus':' zurück'):'';
  return <section className="st-result" data-long-training={run.mode==='ghost' && time.length>=8 || undefined}>
    <FinishHero mode={mode(run)} distance={distance} label={archived(run)?'Archiv':'Gespeichert'}
      heading={heading} time={time} compared={opponentMs!==null} win={winner} focus={focus}/>
    <div className="st-classification">
      {pair&&opponentMs!==null&&<FinishPair ms={ms} opponentMs={opponentMs} finishTime={value=>value===ms?pair.mine:pair.rival}
        label="Zeitvergleich" opponent="Rivale"/>}
      <FinishMetrics profile={'/dna?distance='+distance}
        steps={run.steps} speed={null} peak={false}/>
    </div>
    <div className="st-duo">
      {archived(run)?<Link className="aero-button" to="/profile">Profil</Link>:
        run.mode==='duel'?<ResultCard duel event={'1V1  /  '+distance+' M'} art="duel" time={time}/>:
        <ResultCard training event={'TRAINING  /  '+distance+' M'} art="finish" time={time}/>}
      <Link className="aero-cta" to={next(run)} onClick={retry}><RotateCcw size={16}/>
        {run.mode==='duel'&&legacySprint60(distance)?'Distanz wählen':run.mode==='duel'?'Neues 1v1':'Nochmal'}</Link>
    </div>
    {run.mode==='duel' && pair && !legacySprint60(distance) &&
      <DuelSoloGoal distance={distance} ms={ms} selectSolo={selectSolo}/>}
  </section>;
}

export default function AccountHistory({userId,session,selectSolo}:Props){
  const expired=useSyncExternalStore(stop=>{
    session.addEventListener('abort',stop);
    return ()=>session.removeEventListener('abort',stop);
  },()=>session.aborted,()=>session.aborted);
  if(!userId||expired)return <main className="aero-page"><p role="alert">Bitte erneut anmelden.</p></main>;
  return <PersonalRuns userId={userId} session={session} selectSolo={selectSolo}/>;
}

function PersonalRuns({userId,session,selectSolo}:Props){
  const {races,ghostSessions,now,loading,error,refresh}=useRunnerHistory(userId,false,session,'times');
  const [query,change]=useSearchParams();
  const {state}=useLocation();
  const distance=SPRINT_DISTANCES.find(d=>String(d)===query.get('distance'));
  const routes=!distance&&query.has('routes');
  const runs=useMemo(()=>accountHistory(races,ghostSessions,now.getTime()),[races,ghostSessions,now]);
  const visible=runs.filter(row=>distance?row.distance===distance:!routes);
  const hint=query.get('history')==='1'?selectedRun(session,state):undefined;
  const [selection,choose]=useState<{session:AbortSignal;key:string}|null>();
  const key=selection===undefined&&hint?hint.mode+':'+hint.id:selection?.session===session?selection.key:null;
  const ready=!loading&&!error;
  const canCompare=(run:HistoryRun)=>ready && !session.aborted && !!selectSolo &&
    run.mode==='ghost' && !legacySprint60(run.distance) &&
    ghostSessions.some(row=>row.id===run.id && row.interrupted===false);
  const retry=(run:HistoryRun)=>(event:React.MouseEvent<HTMLAnchorElement>)=>{
    if(canCompare(run))selectSolo?.(event,run.distance,run.ms);
  };
  const selected=ready&&key?visible.find(row=>rowKey(row)===key):undefined;
  // Training is optional and session-only. A missing sprint list must
  // neither hide these entries nor turn them into ranked results.
  const courses=rememberedCourses(session);
  const showCourses=!distance&&!selected&&courses.length>0;
  // Keep one control per duel across filters and refreshes, including
  // when a failed read temporarily removes the selected result.
  const withdrawals=new Map<string,{distance:number;date:string}>();
  if(selected?.mode==='duel' && selected.opponentMs!==null)
    withdrawals.set(selected.id,{distance:selected.distance,date:stamp(selected)});
  for(const action of pendingReplayWithdrawals(session)){
    if(withdrawals.has(action.duelId))continue;
    const run=ready&&runs.find(row=>row.mode==='duel'&&row.id===action.duelId);
    withdrawals.set(action.duelId,{distance:action.distance,
      date:run?stamp(run):'Replay-Aktion um '+new Date(action.at).toLocaleTimeString('de-DE')});
  }
  const choice=distance?distance+' m':routes?'Routen':'Alle';
  const options=['Alle',...SPRINT_DISTANCES.map(d=>d+' m'),'Routen'];
  // A single filtered training is a suggested comparison, never a claim
  // that this is the only run outside the bounded history window.
  const single=!selected&&!routes&&visible.length===1?visible[0]:undefined;
  const feature=single&&(!distance||canCompare(single))?single:undefined;
  // Loaded windows are bounded. Never claim an all-time PB or compare
  // unrelated distances, removed opponents or unconfirmed performances.
  const comparable=distance?visible.filter(row=>row.mode!=='archive'):[];
  const fastest=comparable.reduce<HistoryRun|undefined>((best,row)=>!best||row.ms<best.ms?row:best,undefined);
  const trend=comparable.slice(0,10).map(r=>r.ms).reverse();
  const delta=trend.length>1?comparable[0].ms-comparable[1].ms:null;
  // Keep close finishes distinguishable on the unfiltered list too.
  const gaps=useMemo(()=>new Map(SPRINT_DISTANCES.map(meters=>[meters,
    closestTimeGap(runs.filter(r=>r.distance===meters).map(r=>r.ms))
  ])),[runs]);
  const gap=(row:HistoryRun)=>{
    const listedGap=gaps.get(row.distance)??0;
    const diff=row.opponentMs?Math.abs(row.ms-row.opponentMs):0;
    return diff&&(!listedGap||diff<listedGap)?diff:listedGap;
  };
  const time=(row:HistoryRun)=>{
    if(row.mode==='ghost')return trainingTime(row.ms);
    const separation=gap(row);
    // Keep distinct entries legible, including personal finishes closer
    // together than the difference to the opponent in either duel.
    return row.opponentMs!==null && !(separation>0&&separation<10)
      ? duelComparison(row.ms,row.opponentMs).mine
      : comparisonTime(row.ms,separation);
  };
  const quick=useRef<HTMLButtonElement>(null);
  const exit=useRef<HTMLButtonElement>(null);
  const buttons=useRef(new Map<string,HTMLButtonElement>());
  const anchor=useRef<{key:string;top:number;quick?:boolean}>();
  const restoring=useRef(false);
  function open(row:HistoryRun,button:HTMLButtonElement){
    anchor.current={key:rowKey(row),top:button.getBoundingClientRect().top,quick:button===quick.current};
    choose({session,key:rowKey(row)});
  }
  function close(){
    closeHistorySelection(session,state);
    restoring.current=true;
    if(!anchor.current && selected)anchor.current={key:rowKey(selected),top:80};
    choose(null);
  }
  // The minute clock rebuilds every row. Focus only when a detail becomes
  // visible or is explicitly opened, including another tap on the same row.
  const selectedKey=selected&&rowKey(selected);
  const quickKey=!selected&&!feature&&fastest?rowKey(fastest):null;
  useLayoutEffect(()=>{
    if(selectedKey){
      exit.current?.focus({preventScroll:true});
      window.scrollTo(0,0);
    }else if(restoring.current&&anchor.current&&ready){
      const {key,top,quick:fromQuick}=anchor.current;
      restoring.current=false;
      anchor.current=undefined;
      // A faster run may have arrived while the old best was open.
      const button=(fromQuick&&quickKey===key&&quick.current)||buttons.current.get(key);
      if(!button)return;
      const box=button.getBoundingClientRect();
      const bottom=document.querySelector('.aero-base')?.getBoundingClientRect().top||innerHeight;
      const page=button.closest('main');
      const safeTop=page?parseFloat(getComputedStyle(page).paddingTop):10;
      const displaced=fromQuick&&quickKey!==key;
      const target=displaced?(safeTop+bottom-box.height)/2:top;
      if(!displaced||box.top<safeTop||box.bottom>bottom-4)
        window.scrollBy(0,box.top-Math.max(safeTop,Math.min(target,bottom-box.height-4)));
      button.focus({preventScroll:true});
    }
  },[selectedKey,selection,ready,quickKey]);
  function filter(label:string){
    if(label===choice)return;
    closeHistorySelection(session,state);
    choose(null);
    anchor.current=undefined;
    const params=new URLSearchParams();
    if(label==='Routen')params.set('routes','1');
    else if(label!=='Alle')params.set('distance',label.split(' ')[0]);
    change(params,{replace:true,state:state?.fromHome?{fromHome:true}:null});
  }
  return <main className="aero-page st-history account-history"><div className="aero-wrap st-stack">
    <header className="st-history-head">
      {selected?<button className="aero-glass" aria-label="Zurück zum Verlauf" ref={exit} onClick={close}><ArrowLeft/></button>:
        <Link className="aero-glass" to={state?.fromHome?'/home':'/profile'} aria-label={state?.fromHome?'Home':'Profil'}><ArrowLeft/></Link>}
      <div><small><History size={17} aria-hidden/>{choice==='Alle'?'Verlauf':choice}</small><h1>Meine Rennen</h1></div>
      {selected?<time dateTime={new Date(selected.created).toISOString()}>{stamp(selected)}</time>:
        ready&&quickKey&&fastest&&<button ref={quick} className="st-quickest" onClick={e=>open(fastest,e.currentTarget)}
          aria-label={'Schnellsten Lauf der Liste öffnen, '+time(fastest)}>
          <span><Timer size={16} aria-hidden/>Beste Zeit der Liste</span><strong>{time(fastest)}<Play size={16} fill="currentColor"/></strong>
        </button>}
    </header>
    {!selected&&!routes&&!distance&&<TrainingRecovery userId={userId} session={session} onConfirmed={refresh}/>}
    {error?<p role="alert" className={routes?'aero-glass account-sprint-retry':courses.length?'aero-glass st-box st-stack':undefined}>
      {routes?<span>Sprintzeiten nicht geladen.</span>:
        courses.length?'Sprintzeiten konnten nicht geladen werden. Deine Trainings bleiben unter „Routen“ verfügbar.':error}
      {' '}<button className="aero-button" onClick={refresh}>Erneut laden</button></p>:
      loading?<p role="status">Läufe werden geladen …</p>:<>
      {selection===undefined&&query.get('history')==='1'&&state?.historyTicket===null&&
        <p role="status">Direktauswahl nicht verfügbar.{visible.length>0?' Wähle einen Lauf aus der Liste.':''}</p>}
      {key&&!selected&&<p role="status">Der Lauf ist nicht mehr in der aktuellen Liste.</p>}
      {selected&&<HistoricalFinish key={rowKey(selected)} run={selected} gap={gap(selected)}
        retry={retry(selected)} selectSolo={selectSolo}/>}
    </>}
    {/* Keep session training reachable from a distance filter while sprint reads are pending or failed. */}
    {(routes||courses.length>0||error||(ready&&runs.length>0))&&<div className="aero-glass st-filters" role="group" aria-label="Läufe anzeigen">
      {options.map(label=><button key={label} aria-pressed={choice===label} onClick={()=>filter(label)}>{label}</button>)}
    </div>}
    {/* A sprint outage must not block the way back to the course directory after clearing the last training. */}
    {routes&&!showCourses&&<section className="aero-glass st-box st-ledger">
      <h2>Deine Street Routes</h2>
      <p>Hier erscheinen deine gemerkten Streckentrainings bis zum Abmelden oder App-Neustart.</p>
      <Link to="/routes" className="aero-cta"><Flag aria-hidden/>Strecken öffnen</Link>
    </section>}
    {ready&&!routes&&<>
      {!selected&&delta!==null&&<section className="aero-glass st-trend">
        <FormGraph form={trend} caption={<>
          <span>Letzter Vergleich<small>{distance} m · {trend.length} Zeiten</small></span>
          <strong>{delta===0?'Gleich schnell':boardMargin(Math.abs(delta))+(delta<0?' schneller':' langsamer')}</strong>
        </>}/>
      </section>}
      {!visible.length&&showCourses?null:!runs.length?<FirstRun key={distance??0} search={query.toString()}/>:
        <section className="aero-glass st-box st-ledger">
          {!feature&&visible.length>0&&<small>{visible.length} {visible.length===1?'Lauf':'Läufe'} · Geladene Zeiten</small>}
          {!visible.length&&<>
            <h2>{distance?'Keine geladene Zeit über '+distance+' m':'Keine Läufe geladen'}</h2>
            <Link to={distance?'/races?distance='+distance:'/races'} className="aero-cta">
                <Flag/>Zum Start</Link>
          </>}
          {visible.map(row=><button className="st-row" key={rowKey(row)} aria-pressed={row===selected}
            ref={el=>{if(el)buttons.current.set(rowKey(row),el);else buttons.current.delete(rowKey(row));}}
            onClick={e=>open(row,e.currentTarget)}>
            {feature?<span className="st-keepsake" data-mode={row.mode==='duel'?'duel':'solo'}>
              <small><Flag size={14} aria-hidden/>{status(row)}</small>
              <span className="st-verdict" id="history-feature-time"><em>{row.distance} m · {mode(row)}</em><b>{time(row)}</b></span>
              <span className="st-stamp"><time dateTime={new Date(row.created).toISOString()}>{stamp(row)}</time>
                Ergebnis öffnen<ChevronRight size={18} aria-hidden/></span>
            </span>:<>
              <i data-mode={row.mode} aria-hidden/>
              <span>{row.distance} m · {mode(row)}<small>{stamp(row)}</small></span>
              <strong>{comparable.length>1 && !archived(row) && row.ms===fastest?.ms &&
                <Timer size={15} role="img" aria-label="Beste Zeit der Liste"/>}{time(row)}<small>{status(row)}</small></strong>
              <ChevronRight size={16}/>
            </>}
          </button>)}
          {feature&&<Link key={rowKey(feature)+':'+feature.ms+':'+feature.distance} className="aero-cta"
            aria-describedby={distance?'history-feature-time':undefined} to={next(feature)} onClick={retry(feature)}><RotateCcw size={19} aria-hidden/>
            {distance?'Zeit übernehmen':feature.mode==='duel'&&legacySprint60(feature.distance)?'Distanz für 1v1 wählen':feature.mode==='duel'?'Neues 1v1 · '+feature.distance+' m':feature.distance+' m erneut laufen'}
            <ChevronRight size={18} aria-hidden/>
          </Link>}
        </section>}
    </>}
    {showCourses&&<section className="aero-glass st-box st-ledger account-courses" aria-label="Gemerkte Streckentrainings">
      <h2>Streckentraining</h2>
      <p>Nur diese Sitzung · Ohne Wertung</p>
      {courses.map(({id,meters,lastMs,bestMs})=>
        <Link key={id} className="st-row" state={{trainingHistory:routes?'routes':'all'}} to={'/routes?id='+encodeURIComponent(id)}>
          <i data-mode="route" aria-hidden/>
          <span>{km(meters)}<small>{id.startsWith('local-')?'Entwurf':id.startsWith('shared-')?'Community':'Privat'}</small></span>
          <strong><small>Zuletzt</small>{formatRaceClock(lastMs)}</strong>
          <strong><small>Bestzeit</small>{formatRaceClock(bestMs)}</strong>
          <ChevronRight size={16} aria-hidden/>
        </Link>)}
      <Link to="/routes" className="aero-button"><Flag size={17} aria-hidden/>Alle Strecken</Link>
    </section>}
  </div>
  <footer><Link to="/stats?view=week" className="aero-glass account-stats"><ChartNoAxesCombined size={20}/>Statistik und Wochenziel<ChevronRight size={18}/></Link>
    {/* A failed probe may suspend a new share, never an existing withdrawal. */}
    {((import.meta.env.VITE_IOS_PREVIEW_SMOKE === 'true' &&
       import.meta.env.VITE_SUPABASE_URL === 'https://runnit-preview.invalid') ||
      (typeof __RUNNIT_REVIEWED_REPLAY__ !== 'undefined' && __RUNNIT_REVIEWED_REPLAY__)) &&
      Array.from(withdrawals,([duelId,info])=><HistoryWithdrawal key={duelId}
        userId={userId} session={session} duelId={duelId} {...info}/>)}
  </footer>
  </main>;
}
