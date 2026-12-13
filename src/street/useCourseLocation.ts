import { useEffect, useRef, useState } from 'react'
import { OWN_GPS_MAX_FIX_AGE_MS } from '../lib/mapOwnGpsProximity'
import { validPoint, type Point } from './geometry'
import { readPosition } from './position'
import { streetAuthPulse } from './sessionPulse'

type Search = {point?:Point, pending?:boolean, note:string}

// A user-requested snapshot for local sorting, never a watch. Aborting
// invalidates callbacks even when the browser keeps a prompt open.
export function useCourseLocation() {
  const [search,show]=useState<Search>({note:''})
  const request=useRef<AbortController>()
  const expires=useRef<number>()
  const resumed=useRef(0)

  function cancel(){
    request.current?.abort()
    request.current=undefined
    window.clearTimeout(expires.current)
  }
  useEffect(()=>{
    function clear(){
      cancel()
      resumed.current=Date.now()
      show({note:''})
    }
    const account=(e:StorageEvent)=>{if(e.key===streetAuthPulse||e.key===null)clear()}
    window.addEventListener('storage',account)
    window.addEventListener('pagehide',clear)
    window.addEventListener('pageshow',clear)
    document.addEventListener('visibilitychange',clear)
    return ()=>{
      cancel()
      window.removeEventListener('storage',account)
      window.removeEventListener('pagehide',clear)
      window.removeEventListener('pageshow',clear)
      document.removeEventListener('visibilitychange',clear)
    }
  },[])

  function toggle(){
    if(request.current||search.point){
      cancel()
      show({note:''})
      return
    }
    if(document.visibilityState!=='visible')return
    if(!navigator.geolocation||!window.isSecureContext){
      show({note:'Standort nicht verfügbar. Suche nach Namen möglich.'})
      return
    }
    const controller=request.current=new AbortController()
    show({pending:true,note:'Suche Standort …'})
    function fail(error?:GeolocationPositionError){
      request.current=undefined
      show({note:error?.code===1?'Standort im Browser erlauben und erneut versuchen.':'Kein aktueller Standort. Tippe erneut auf Nähe.'})
    }
    readPosition(({coords,timestamp})=>{
      if(document.visibilityState!=='visible'){cancel();show({note:''});return}
      const point:Point=[coords.longitude,coords.latitude]
      const age=Date.now()-timestamp
      if(!validPoint(point)||!Number.isFinite(coords.accuracy)||coords.accuracy<=0||
        !Number.isFinite(age)||age<0||timestamp<resumed.current||age>=OWN_GPS_MAX_FIX_AGE_MS)return fail()
      request.current=undefined
      show({point,note:'Luftlinie zum Start · GPS ± '+Math.ceil(coords.accuracy)+' m'})
      expires.current=window.setTimeout(()=>{
        show({note:'Standort abgelaufen. Tippe erneut auf Nähe.'})
      },OWN_GPS_MAX_FIX_AGE_MS-age)
    },fail,{maximumAge:0,timeout:10000},controller.signal)
  }
  return {...search,toggle}
}
