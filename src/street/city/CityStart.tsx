import type { ComponentProps } from 'react'
import { useLocation } from 'react-router-dom'
import GhostStart from '../ui/GhostStart'
import { cityChallenge } from './data'

export default function CityStart(props:ComponentProps<typeof GhostStart>){
  const {state}=useLocation()
  const rival=cityChallenge(state?.cityRival,props.distance)
  return <GhostStart {...props} rematch={undefined} key={rival?.ghost.name} rival={rival}/>
}
