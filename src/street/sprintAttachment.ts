import type { Progress } from './geometry'

// The web test service already owns the summary and its account binding.
// Attach only the runner's relative progress, never the comparison lane,
// saved look, coordinates, session or other presentation properties.
type Finish = {
  id?:string
  mode:'solo'|'ghost'|'duel'|'route'
  distance:number
  ms:number
  points?:Progress[]
}

export function sprintAttachment({id,mode,distance,ms,points}:Finish){
  return {id,mode,distance,ms,points:points?.map(({ms,m})=>({ms,m}))}
}
