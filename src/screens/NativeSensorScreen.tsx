import { isSprintDistance, type SprintDistance } from '../lib/sprintDistance.ts';
import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {withRequestDeadline} from '../lib/requestDeadline';
import {ArrowLeft, Activity, Clock3, MapPinOff, ShieldCheck, Smartphone} from 'lucide-react';
import '../street/ui/aero.css';
import '../styles/nativeSensor.css';
import {nativeProbeForWindow,nativeReferenceDifference,nativeStepDifference,type ProbeReport} from '../lib/nativeSensorProbe';
import {assessNativeConsistency,nativeConsistencyReason} from '../lib/nativeSensorConsistency';

const sensorNotice:Record<ProbeReport['status'],string>={
 running:'Messung läuft. Kein Upload, keine Ranglistenwertung.',
 completed:'Messung abgeschlossen.',
 stopped:'Sensortest beendet.',
 interrupted:'Messung unterbrochen.',
 'sensor-error':'Messung wegen eines Sensorfehlers beendet.',
};

export default function NativeSensorScreen(){
 const navigate=useNavigate();
 const returnAfterStart=useRef(false);
 const stopping=useRef(false);
 const unconfirmed=useRef<string|null>(null);
 const [stopBusy,setStopBusy]=useState(false);
 const api=useRef<ReturnType<typeof nativeProbeForWindow>>(null);
 const generation=useRef(0);
 const run=useRef<string|null>(null);
 const starting=useRef(false);
 const mounted=useRef(false);
 const [busy,setBusy]=useState(false);
 const [target,setTarget]=useState<SprintDistance>(50);
 const [reference,setReference]=useState('');
 const [manualSteps,setManualSteps]=useState('');
 const arming=useRef(false);
 const [armBusy,setArmBusy]=useState(false);
 const [report,setReport]=useState<ProbeReport|null>(null);
 const [notice,setNotice]=useState('Bereit für einen lokalen 30-Sekunden-Sensortest.');
 const stop=async ()=>{
  // Repeated stop/pagehide calls must not retire an already pending stop result.
  if(!run.current&&!starting.current)return;
  const ticket=++generation.current;
  const id=run.current;run.current=null;
  // No new capture can start until this run has a terminal response.
  // A retired arm must never unlock the next run's arm request.
  arming.current=false;
  setArmBusy(false);
  if(starting.current&&mounted.current)setNotice('Start unterbrochen. Bitte nach Rückkehr erneut starten.');
  const bridge=api.current;
  if(id&&bridge){
   unconfirmed.current=null;
   stopping.current=true;
   setStopBusy(true);
   setNotice('Sensortest wird beendet …');
   try{
    const result=await withRequestDeadline(()=>bridge.stop(id));
    if(ticket!==generation.current||!mounted.current)return;
    setReport(result);
    setNotice(sensorNotice[result.status]);
    return true;
   }
   catch{if(ticket===generation.current&&mounted.current){setReport(null);setNotice('Stopp nicht bestätigt. Die native Zeitbegrenzung bleibt aktiv.');
    unconfirmed.current=id;
   }}
   finally{stopping.current=false;if(mounted.current)setStopBusy(false);}
  }
 };
 const stopAndReturn=async ()=>{
  if(unconfirmed.current)run.current=unconfirmed.current;
  if(await stop()&&mounted.current&&!document.hidden)navigate('/gps-field-test');
 };
 // Keep a deliberate escape if the native bridge stops responding.
 const [showExit,setShowExit]=useState(false);
 const unresolved=busy||stopBusy||Boolean(unconfirmed.current);
 useEffect(()=>{
  if(!unresolved){setShowExit(false);return;}
  const timer=window.setTimeout(()=>setShowExit(true),30000);
  return ()=>window.clearTimeout(timer);
 },[unresolved]);
 useEffect(()=>{
  mounted.current=true;
  api.current=nativeProbeForWindow();
  const hide=()=>{if(document.hidden){void stop();}};
  const leave=()=>{void stop();};
  document.addEventListener('visibilitychange',hide);
  window.addEventListener('pagehide',leave);
  let reading:number|null=null;
  const timer=window.setInterval(()=>{
   const id=run.current;const ticket=generation.current;const bridge=api.current;
   if(!id||!bridge||reading===ticket||arming.current)return;
   reading=ticket;
   void bridge.read(id).then(value=>{
    if(ticket!==generation.current||id!==run.current||arming.current)return;
    setReport(value);
    if(value.status!=='running'){run.current=null;setNotice(sensorNotice[value.status]);}
   }).catch(()=>{
    if(ticket===generation.current&&id===run.current){setNotice('Sensorverbindung unterbrochen.');void stop();}
   }).finally(()=>{if(reading===ticket)reading=null;});
  },500);
  return ()=>{
   mounted.current=false;
   ++generation.current;
   const id=run.current??unconfirmed.current;run.current=null;unconfirmed.current=null;
   if(id&&api.current)void api.current.stop(id).catch(()=>{});
   window.clearInterval(timer);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',leave);
  };
 },[]);
 const start=async ()=>{
  const bridge=api.current;
  if(!bridge){setNotice('Native Sensorschnittstelle nicht verfügbar.');return;}
  if(starting.current||stopping.current||run.current||unconfirmed.current||document.hidden)return;
  returnAfterStart.current=false;
  starting.current=true;setBusy(true);setReport(null);setReference('');setManualSteps('');
  const ticket=++generation.current;
  try{
   const result=await bridge.start();
   if(ticket!==generation.current||document.hidden){
    if(typeof result==='string')return;
    if(!mounted.current){
     void bridge.stop(result.runId).catch(()=>{});
     return;
    }
    // A delayed start can have activated the hardware even after pagehide.
    // Keep the ID available for a retry if the stop cannot be confirmed.
    starting.current=false;
    run.current=result.runId;
    await stop();
    return;
   }
   if(typeof result==='string'){
    if(returnAfterStart.current){navigate('/gps-field-test');return;}
    setNotice(result==='permission-requested'?'Standortberechtigung bestätigen und erneut starten.':'Standortzugriff verweigert. Bitte iOS-Einstellungen prüfen.');return;
   }
   run.current=result.status==='running'?result.runId:null;setReport(result);
   if(returnAfterStart.current){
    starting.current=false;
    await stopAndReturn();
    return;
   }
   setNotice(sensorNotice[result.status]);
  }catch{if(ticket===generation.current)setNotice('Sensoren konnten nicht gestartet werden.');}
  finally{
   starting.current=false;
   // A background transition retires the generation, not the pending start lock.
   // Release it even when the document is still hidden; otherwise no later
   // foreground event clears busy and the start button stays disabled.
   if(mounted.current)setBusy(false);
  }
 };
 const arm=async ()=>{
  const id=run.current,bridge=api.current;
  if(!id||!bridge||arming.current||document.hidden)return;
  // Retire an earlier poll, including an error that arrives after arming.
  const ticket=++generation.current;
  arming.current=true;setArmBusy(true);
  try{
   const result=await bridge.arm(id,target);
   if(ticket!==generation.current||id!==run.current)return;
   setReport(result);setNotice('Testlauf gestartet. Gerade Strecke, Display nicht während des Laufens beachten.');
  }catch{if(ticket===generation.current)setNotice('Start nicht möglich: frisches GPS-Signal und mindestens 15 s Restzeit erforderlich.');}
  finally{
   if(ticket===generation.current){
    arming.current=false;
    if(mounted.current)setArmBusy(false);
   }
  }
 };
 const sprint=report?.sprint && isSprintDistance(report.sprint.targetM) ? report.sprint : undefined;
 const analysis=report?.motionAnalysis;
 const consistency=report&&report.status!=='running'&&sprint?assessNativeConsistency(report):null;
 const stepDifference=analysis?nativeStepDifference(analysis.candidates,manualSteps):null;
 const difference=nativeReferenceDifference(sprint?.finishMs??null,reference);
 const denied=notice==='Standortzugriff verweigert. Bitte iOS-Einstellungen prüfen.';
 return <main className="aero-page native-probe">
  <div className="aero-wrap">
   <header>
    <Link to="/gps-field-test" className="aero-glass" aria-label="Zurück zum GPS-Feldtest"
      aria-disabled={stopBusy||undefined}
      onClick={event=>{
       if(stopping.current){event.preventDefault();return;}
       if(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
       if(starting.current){
        event.preventDefault();
        returnAfterStart.current=true;
        setNotice('Start wird abgebrochen. Warte auf die Sensorantwort …');
        return;
       }
       if(!run.current&&!unconfirmed.current)return;
       event.preventDefault();
       void stopAndReturn();
      }}><ArrowLeft aria-hidden/>GPS-Feldtest</Link>
    <img src="/street/wordmark.svg" alt="RUNNIT" width="840" height="216"/>
   </header>
   <div className="probe-hero">
    <h1 className="aero-title">Native Sensor-Diagnose</h1>
    <div><span><Clock3 size={17} aria-hidden/>30 Sekunden</span><span><Smartphone size={17} aria-hidden/>Nur im Vordergrund</span></div>
   </div>
   <div className="aero-glass probe-panel">
    <div className="probe-state" data-denied={denied||Boolean(unconfirmed.current)||undefined}>
     {denied?<MapPinOff aria-hidden/>:<Activity aria-hidden/>}
     <p role="status">{notice}</p>
    </div>
    <div className="probe-actions">
     <button type="button" disabled={busy||stopBusy||Boolean(run.current||unconfirmed.current)} onClick={()=>{void start();}} className="aero-cta">Sensortest starten</button>
     <button type="button" disabled={stopBusy||(!unconfirmed.current&&report?.status!=='running')} onClick={()=>{
      if(unconfirmed.current)run.current=unconfirmed.current;
      void stop();
     }} className="aero-button">{unconfirmed.current?'Stopp erneut versuchen':'Beenden'}</button>
    </div>
    {unresolved&&showExit&&<Link className="aero-button mt-3" to="/gps-field-test">
     Ohne Sensorbestätigung zurück
    </Link>}
   </div>
   {report?.status==='running'&&!report.sprint&&<section className="aero-glass space-y-3 p-4">
    <label htmlFor="native-target">Abgemessene Teststrecke</label>
    <select id="native-target" className="w-full rounded-lg bg-[#141b2a] p-3" value={target}
     disabled={armBusy||stopBusy} onChange={e=>setTarget(Number(e.target.value) as SprintDistance)}>
     <option value={50}>50 m</option><option value={60}>60 m</option><option value={100}>100 m</option>
    </select>
    <p className="text-xs text-white/60">Am Startpunkt stillstehen. Innerhalb der ersten 15 s starten, sobald ein frischer Fix vorliegt. Bis hinter die Ziellinie laufen. Nicht aufs Display schauen.</p>
    <button type="button" disabled={armBusy||stopBusy||report.accuracyM===null||report.accuracyM>15||report.elapsedMs>15000}
     onClick={()=>{void arm();}} className="aero-cta w-full">Testlauf starten</button>
   </section>}
   {sprint&&<section className="aero-glass space-y-3 p-4">
    <h2 className="font-bold">Experimenteller {sprint.targetM}-m-Test</h2>
    <p>Luftlinie: {sprint.distanceM.toFixed(1)} m · {sprint.accepted} akzeptiert / {sprint.rejected} verworfen</p>
    <p>{sprint.invalid?'Messung ungültig – erneuter Test nötig.':sprint.finishMs===null?'Keine bestätigte Zielzeit.':'GPS-Zielzeit: '+(sprint.finishMs/1000).toFixed(3)+' s'}</p>
    {sprint.finishMs!==null&&<div className="space-y-2">
     <label htmlFor="native-reference">Unabhängige Referenzzeit in Sekunden</label>
     <input id="native-reference" inputMode="decimal" autoComplete="off" className="w-full rounded-lg bg-[#141b2a] p-3" value={reference} onChange={e=>setReference(e.target.value)} placeholder="7,24"/>
     <p>{difference===null?'Keine auswertbare Referenzzeit.':'GPS minus Referenz: '+(difference>=0?'+':'')+difference.toFixed(3)+' s'}</p>
     <p className="text-xs text-white/60">Gleicher manueller Start und gleiche markierte Ziellinie. GPS-Schätzung, kein offizielles Ergebnis.</p>
    </div>}
   </section>}
   {consistency&&<section className="aero-glass space-y-3 p-4">
    <h2 className="font-bold">GPS + Bewegung · Konsistenztest</h2>
    <p className="font-semibold">{consistency.status==='compatible'?'Messwerte vereinbar':consistency.status==='discrepancy'?'Auffällige Abweichung':'Nicht ausreichend beurteilbar'}</p>
    {consistency.reasons.map(reason=><p key={reason} className="text-sm text-white/75">{nativeConsistencyReason[reason]??reason}</p>)}
    <dl className="grid grid-cols-2 gap-3 text-sm">
     <div><dt>Ø GPS-Tempo</dt><dd>{consistency.averageSpeedMps===null?'—':(consistency.averageSpeedMps*3.6).toFixed(1)+' km/h'}</dd></div>
     <div><dt>Distanz pro Kandidat</dt><dd>{consistency.metersPerCandidate===null?'—':consistency.metersPerCandidate.toFixed(2)+' m'}</dd></div>
     <div><dt>Kandidaten/min</dt><dd>{consistency.candidatesPerMinute===null?'—':consistency.candidatesPerMinute.toFixed(1)}</dd></div>
    </dl>
    <p className="text-xs leading-5 text-white/60">Experimentelle Grenzwerte, nicht validiert. Auffälligkeiten können durch Trageposition, GPS-Fehler oder fehlende Sensorwerte entstehen. Keine Betrugsfeststellung und keine Ranglistenfreigabe.</p>
   </section>}
   {analysis&&<section className="aero-glass space-y-3 p-4">
    <h2 className="font-bold">Bewegungsanalyse · {analysis.window==='sprint'?'Sprintfenster':'Gesamttest'}</h2>
    <p>{analysis.candidates} Schrittkandidaten · {Math.round(analysis.coverage*100)} % Sensorabdeckung</p>
    <p>Kadenz: {analysis.cadenceSpm===null?'nicht bestimmbar':analysis.cadenceSpm.toFixed(1)+' Schritte/min (geschätzt)'}</p>
    <p className="text-xs text-white/60">{analysis.state==='sprint-like'?'Sprintähnlicher Rhythmus':analysis.state==='other-rhythm'?'Anderer regelmäßiger Rhythmus':analysis.state==='incomplete'?'Messabdeckung unzureichend':analysis.state==='irregular'?'Unregelmäßiger Rhythmus':'Zu wenige Bewegungsspitzen'} · keine verifizierten Schritte.</p>
    {report?.status!=='running'&&report?.status!=='interrupted'&&report?.status!=='sensor-error'&&(!sprint||sprint.finishMs!==null)&&<div className="space-y-2">
     <label htmlFor="native-step-reference">Manuell gezählte Schritte im gleichen Messfenster</label>
     <input id="native-step-reference" inputMode="numeric" autoComplete="off" className="w-full rounded-lg bg-[#141b2a] p-3" value={manualSteps} onChange={e=>setManualSteps(e.target.value)} placeholder="z. B. 25"/>
     <p>{stepDifference===null?'Keine Vergleichszahl.':'Kandidaten minus manuelle Zählung: '+(stepDifference>=0?'+':'')+stepDifference}</p>
    </div>}
   </section>}
   {report&&<dl className="aero-glass grid grid-cols-2 gap-4 p-4">
    <div><dt>Messdauer</dt><dd>{(report.elapsedMs/1000).toFixed(1)} s</dd></div>
    <div><dt>GPS-Fixes</dt><dd>{report.gpsFixes}</dd></div>
    <div><dt>GPS-Genauigkeit</dt><dd>{report.accuracyM===null?'—':report.accuracyM.toFixed(1)+' m'}</dd></div>
    <div><dt>Verworfene Fixes</dt><dd>{report.rejectedFixes}</dd></div>
    <div><dt>Motion-Samples</dt><dd>{report.motionSamples}</dd></div>
    <div><dt>Motion-Lücken</dt><dd>{report.motionGaps}</dd></div>
    <div><dt>Motion verfügbar</dt><dd>{report.motionAvailable?'Ja':'Nein'}</dd></div>
    <div><dt>Ø Motion-Rate</dt><dd>{report.elapsedMs>0?(report.motionSamples*1000/report.elapsedMs).toFixed(1):'—'} Hz</dd></div>
   </dl>}
   <aside>
    <h2><ShieldCheck size={21} aria-hidden/>Lokaler Test ohne Wertung</h2>
    <p>GPS und Bewegung werden nur auf deinem iPhone geprüft. Koordinaten, Rohmesswerte und Ergebnisse bleiben auf dem Gerät.</p>
    <p>Für den Test brauchst du eine sichere, gerade und abgemessene Strecke.</p>
   </aside>
  </div>
 </main>;
}
