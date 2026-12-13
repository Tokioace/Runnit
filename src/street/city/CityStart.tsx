import type { ComponentProps } from 'react'
import { useLocation } from 'react-router-dom'
import GhostStart from '../ui/GhostStart'
import { cityChallenge,cityRematch } from './data'

export default function CityStart(props:ComponentProps<typeof GhostStart>){
  const {state}=useLocation()
  const rival=cityChallenge(state?.cityRival,props.distance)
  const rematch=state?.cityRival?undefined:cityRematch(state?.rematch,props.distance)
  return <GhostStart {...props} rematch={rematch} key={rematch?.id??rival?.ghost.name} rival={rival}/>
}
