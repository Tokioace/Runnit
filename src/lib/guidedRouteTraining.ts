import {meters,validPoint,type Point} from '../street/geometry.ts';
import {createAccountRouteTraining,type RouteTrainingClock,type RouteTrainingState} from './accountRouteTraining.ts';
import {duelClockDiscontinuous} from './duelClock.ts';
import {ghostFixOrder} from './ghostGpsReadiness.ts';
import {bearingToStart} from './routeStartGuide.ts';
import {isFreshLiveGpsFix,MAX_ACCURACY_M,MAX_LIVE_FIX_AGE_MS,type GpsSample} from './sprintGps.ts';

type Training=ReturnType<typeof createAccountRouteTraining>;
export type GuidedRouteState=RouteTrainingState & Readonly<{
  stage?:'map'|'lobby'|'arming';
  near?:boolean;
  sample?:GpsSample;
}>;

// The caller still owns permission, the account slot and the GPS watch.
// No approach observation reaches the route tracker or its elapsed clock.
export function createGuidedRouteTraining(points:Point[], start:Parameters<typeof createAccountRouteTraining>[1]){
  // Use the ordinary engine's admission checks and cancellation reasons.
  let engine=createAccountRouteTraining(points,start);
  const path=structuredClone(points);
  const {sessionSignal,wallMs:openedWall,monoMs:openedMono}=start;
  const empty={...engine.snapshot(),stage:'map',near:false} as const;
  let state:GuidedRouteState=Object.freeze(empty);
  let lastWall=openedWall,lastMono=openedMono,lastUsable=openedMono;
  let latest:number|null=null;
  let armed:RouteTrainingClock|undefined;

  function snapshot():GuidedRouteState{
    if(sessionSignal.aborted)state=engine.snapshot();
    return state;
  }
  function stop(reason?:Parameters<Training['stop']>[0]):GuidedRouteState{
    sessionSignal.removeEventListener('abort',snapshot);
    if(state.phase!=='stopped')state=engine.stop(reason);
    return snapshot();
  }
  sessionSignal.addEventListener('abort',snapshot,{once:true});
  function end(notice:string){
    return state=Object.freeze({...stop(),notice});
  }
  function reset(notice:string,fixAgeMs:number|null=null){
    armed=undefined;
    return state=Object.freeze({...empty,notice,fixAgeMs});
  }

  function tick(clock:RouteTrainingClock):GuidedRouteState{
    if(snapshot().phase==='stopped')return state;
    if(state.phase!=='waiting')return state=engine.tick(clock);
    if(clock?.visible!==true)return stop('background');
    const {wallMs,monoMs}=clock;
    if(wallMs<lastWall || monoMs<lastMono || duelClockDiscontinuous(openedWall-openedMono,wallMs,monoMs))
      return end('Zeitbasis unterbrochen.');
    lastWall=wallMs;
    lastMono=monoMs;
    if(monoMs-openedMono>=15*60_000)return end('Start A nach 15 Minuten noch nicht bestätigt.');
    if(monoMs-lastUsable>=45_000)return end('Seit 45 Sekunden kein zuverlässiges GPS-Signal.');
    if(state.sample){
      const fixAgeMs=wallMs-state.sample.timestampMs;
      if(fixAgeMs>MAX_LIVE_FIX_AGE_MS || monoMs-lastUsable>MAX_LIVE_FIX_AGE_MS)
        return reset('Position veraltet. Warte auf GPS …',fixAgeMs);
      state=Object.freeze({...state,fixAgeMs});
    }
    return state;
  }

  function fix(sample:GpsSample,clock:RouteTrainingClock):GuidedRouteState{
    if(snapshot().phase==='stopped')return state;
    if(state.phase!=='waiting')return state=engine.fix(sample,clock);
    if(tick(clock).phase!=='waiting')return state;
    if(!sample)return reset(empty.notice);
    const order=ghostFixOrder(latest,sample,clock.wallMs);
    if(order.ignore)return state;
    latest=order.timestampMs;
    const {longitude,latitude,timestampMs,accuracyM}=sample;
    const point:Point=[longitude,latitude];
    if(!isFreshLiveGpsFix(sample,clock.wallMs) || timestampMs<openedWall || !validPoint(point))
      return reset('Warte auf eine aktuelle GPS-Position.');
    const fixAgeMs=clock.wallMs-timestampMs;
    if(!Number.isFinite(accuracyM) || accuracyM<=0 || accuracyM>MAX_ACCURACY_M)
      return reset('Benötigt ± '+MAX_ACCURACY_M+' m oder besser.',fixAgeMs);

    lastUsable=clock.monoMs;
    const distance=meters(point,path[0]),radiusM=accuracyM+3;
    const near=distance<=radiusM;
    if(!near)armed=undefined;
    if(armed && timestampMs>=armed.wallMs){
      // The first observation after the tap is time zero, even when its
      // callback was delayed. Keep the existing running watchdog unchanged.
      sessionSignal.removeEventListener('abort',snapshot);
      engine=createAccountRouteTraining(path,{...armed,confirmed:true,sessionSignal});
      return state=engine.fix(sample,clock);
    }
    const approach=near?undefined:Object.freeze({
      distanceM:Math.ceil(distance),bearingDeg:bearingToStart(point,path[0]),radiusM,
    });
    const stage=near?state.stage:'map';
    const notice=approach?'Noch '+approach.distanceM+' m bis Start A.':
      stage==='map'?'':state.notice;
    return state=Object.freeze({...empty,stage,near,approach,notice,accuracyM,fixAgeMs,
      sample:Object.freeze({longitude,latitude,accuracyM,timestampMs})});
  }

  function enter(clock:RouteTrainingClock){
    if(tick(clock).stage==='map' && state.near)
      state=Object.freeze({...state,stage:'lobby',notice:'Bereit bei Start A.'});
    return state;
  }
  function back(clock:RouteTrainingClock){
    if(tick(clock).near){
      armed=undefined;
      state=Object.freeze({...state,stage:'map',notice:''});
    }
    return state;
  }
  function launch(clock:RouteTrainingClock){
    if(tick(clock).stage==='lobby' && state.near){
      armed={...clock};
      state=Object.freeze({...state,stage:'arming',notice:'Warte auf neuen GPS-Fix bei A …'});
    }
    return state;
  }
  function interrupt(clock:RouteTrainingClock){
    if(tick(clock).phase==='running')return stop('gps');
    if(state.phase!=='waiting')return state;
    latest=clock.wallMs;
    return reset('GPS kurzzeitig nicht verfügbar. Warte auf neuen Standort bei A …');
  }
  return {fix,tick,stop,snapshot,enter,back,launch,interrupt};
}
