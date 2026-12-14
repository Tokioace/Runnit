import { useLayoutEffect, useRef, useState } from 'react'
import { courseLocation, type CourseLocation } from '../lib/courseLocation'
import { readPosition } from './position'

// The preview uses its existing auth pulse. The account directory also
// owns its snapshot through the exact login, including same-user relogin.
export function useCourseLocation(session?:AbortSignal) {
  const [search,show]=useState<{session?:AbortSignal;state:CourseLocation}>()
  const owner=useRef<{session?:AbortSignal;toggle:()=>void}>()
  useLayoutEffect(()=>{
    show(undefined)
    const directory=courseLocation(session,state=>show({session,state}),readPosition)
    owner.current={session,toggle:directory.toggle}
    return ()=>{
      owner.current=undefined
      directory.close()
    }
  },[session])
  const state:CourseLocation=search && search.session===session && !session?.aborted ? search.state : {note:''}
  return {...state,toggle:()=>{
    const current=owner.current
    if(current && current.session===session)current.toggle()
  }}
}
