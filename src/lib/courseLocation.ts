import { locationPermission } from './locationPermission.ts';
import { OWN_GPS_MAX_ACCURACY_METERS, OWN_GPS_MAX_FIX_AGE_MS } from './mapOwnGpsProximity.ts'
import { validPoint, type Point } from '../street/geometry.ts'
import { streetAuthPulse } from '../street/sessionPulse.ts'

export type CourseLocation = {point?:Point, pending?:boolean, note:string}
type ReadPosition = typeof import('../street/position.ts').readPosition

// One active request or result per mounted directory. The browser may keep
// a permission dialog open after cancellation, so always check the owner.
export function courseLocation(session:AbortSignal|undefined, show:(state:CourseLocation)=>void, read:ReadPosition) {
  let active:AbortController|undefined
  let suspended=false, closed=false, resumed=0
  const visible=()=>!closed && !session?.aborted && !suspended && document.visibilityState==='visible'
  function clear(note='') {
    active?.abort()
    active=undefined
    if(!closed)show({note})
  }
  function reset(){
    resumed=Date.now()
    clear()
  }
  function hide(){suspended=true;reset()}
  function restore(){suspended=false;reset()}
  const account=(e:StorageEvent)=>{if(e.key===streetAuthPulse||e.key===null)reset()}
  if(!session)window.addEventListener('storage',account)
  window.addEventListener('pagehide',hide)
  window.addEventListener('pageshow',restore)
  document.addEventListener('visibilitychange',reset)
  session?.addEventListener('abort',reset)

  function toggle(){
    if(!visible())return
    if(active)return clear()
    if(!navigator.geolocation||!window.isSecureContext)return clear('Standort nicht verfügbar. Suche nach Namen möglich.')
    const controller=active=new AbortController()
    const {signal}=controller
    const requested=Date.now()
    const timeout=10000
    const current=()=>active===controller && visible()
    const denied=locationPermission().short+' und erneut versuchen.'
    const fail=(error?:GeolocationPositionError)=>{
      if(current())clear(error?.code===1?denied:'Kein aktueller Standort. Tippe erneut auf Nähe.')
    }
    show({pending:true,note:'Suche Standort …'})
    // Some WebViews expose geolocation but no Permissions API. Keep the
    // actual one-shot request on the tap, independent of this optional check.
    if(session) {
      try {
        void navigator.permissions?.query({name:'geolocation'}).then(status=>{
          if(!current())return
          const revoke=()=>{if(current() && status.state!=='granted')clear(denied)}
          status.addEventListener('change',revoke,{signal})
          if(status.state==='denied')revoke()
        }).catch(()=>{})
      } catch { /* The location callback still handles permission denial. */ }
    }
    read(position=>{
      if(!current())return
      if(!position?.coords || !Number.isFinite(position.timestamp))return fail()
      const {coords,timestamp}=position
      const point:Point=[coords.longitude,coords.latitude]
      const now=Date.now(), age=now-timestamp
      if(!validPoint(point)||!Number.isFinite(coords.accuracy)||coords.accuracy<=0||
        !Number.isFinite(age)||age<0||timestamp<resumed||age>=OWN_GPS_MAX_FIX_AGE_MS||
        (session && (timestamp<requested||now-requested>=timeout)))return fail()
      if(session && coords.accuracy>OWN_GPS_MAX_ACCURACY_METERS)
        return clear('Standort zu ungenau. Geh ins Freie und tippe erneut auf Nähe.')
      const expiry=window.setTimeout(()=>{
        if(current())clear('Standort abgelaufen. Tippe erneut auf Nähe.')
      },OWN_GPS_MAX_FIX_AGE_MS-age)
      signal.addEventListener('abort',()=>window.clearTimeout(expiry),{once:true})
      show({point,note:'Luftlinie zum Start · GPS ± '+Math.ceil(coords.accuracy)+' m'})
    },fail,{maximumAge:0,timeout,...(session?{enableHighAccuracy:true}:{})},signal)
  }
  function close(){
    closed=true
    clear()
    session?.removeEventListener('abort',reset)
    if(!session)window.removeEventListener('storage',account)
    window.removeEventListener('pagehide',hide)
    window.removeEventListener('pageshow',restore)
    document.removeEventListener('visibilitychange',reset)
  }
  return {toggle,close}
}
