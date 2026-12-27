import type {Look} from '../settings'
import {prepareHeads} from './athleteModel'
import {preparePortrait} from './garments'
import {sprintModel} from './mesh'
import {renderer} from './renderer'
import {teamPaletteSize} from './teamStride'
import {profileBinding} from './profileStride'

// Use the same fitted head, idle mesh, material tiles and optics as Studio.
// Only a separate set of skinning weights and the pose uniforms are new.
export async function openProfileReplay(node:HTMLCanvasElement,look:Look,request:AbortController,marks:SVGPathElement){
  const id=look.model===1?1:0
  const [ready,heads]=await Promise.all([preparePortrait(id),prepareHeads(request,id)])
  if(request.signal.aborted||!ready||!heads[id])return
  const {model,sides}=sprintModel(look,heads[id])
  const binding=profileBinding(model,sides,id)
  const device=renderer(node,true,false,model,undefined,{weights:binding.weights,fitted:true})
  if(!device)return
  const gl=node.getContext('webgl2')!
  const palette=new Float32Array(teamPaletteSize)
  let first=true
  try{device.fit(look)}
  catch(error){device.dispose();throw error}
  return {
    paint(meters:number,distance:number,ready=1){
      const frame=binding.pose(meters,distance,palette,ready)
      device.sprint(palette,frame)
      if(first&&gl.getError()!==gl.NO_ERROR)throw Error('Profile replay unavailable')
      first=false
      marks.setAttribute('transform','matrix('+frame.marks.join(' ')+')')
      return frame.shadows
    },
    close(){
      device.dispose()
      node.width=node.height=1
    }
  }
}
