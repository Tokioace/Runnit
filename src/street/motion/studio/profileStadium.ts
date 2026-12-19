import type {Look} from '../settings'
import type {TrackAthlete} from './teamStadium'
import {prepareHeads} from './athleteModel'
import {preparePortrait} from './garments'
import {sprintModel} from './mesh'
import {profileBinding} from './profileStride'
import {renderer} from './renderer'
import {teamPaletteSize} from './teamStride'

// Share the track's WebGL2 context. The two passes and both lanes use
// the same immutable Creator geometry and atlas but separate pose arrays.
export async function openProfileAthlete(canvas:HTMLCanvasElement,look:Look,request:AbortController):Promise<TrackAthlete|undefined>{
  const id=look.model===1?1:0
  const {signal}=request
  if(signal.aborted)return
  const [ready,heads]=await Promise.all([preparePortrait(id),prepareHeads(request,id)])
  if(signal.aborted||!ready||!heads[id])return
  const gl=canvas.getContext('webgl2')
  if(!gl||gl.isContextLost())return
  const program=gl.getParameter(gl.CURRENT_PROGRAM)
  if(!program)return
  const {model,sides}=sprintModel(look,heads[id])
  const binding=profileBinding(model,sides,id)
  const poses=[new Float32Array(teamPaletteSize),new Float32Array(teamPaletteSize)]
  // openTrack leaves its program, vertex array and texture units bound.
  // Snapshot once before fitting, with no GPU state queries in the frame loop.
  const vao=gl.getParameter(gl.VERTEX_ARRAY_BINDING)
  const buffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING)
  const active=gl.getParameter(gl.ACTIVE_TEXTURE)
  gl.activeTexture(gl.TEXTURE0)
  const texture=gl.getParameter(gl.TEXTURE_BINDING_2D)
  function restore(){
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.activeTexture(active)
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
    gl.bindVertexArray(vao)
    gl.useProgram(program)
  }
  let device:ReturnType<typeof renderer>
  let closed=false,first=true
  function close(){
    if(closed)return
    closed=true
    device?.dispose()
  }
  try{
    device=renderer(canvas,true,false,model,undefined,{weights:binding.weights,fitted:true,stadium:true})
    if(!device)return
    device.fit(look)
    if(signal.aborted||gl.isContextLost()){close();return}
  }catch{close();return}
  finally{restore()}
  return {
    get live(){return !first&&!closed&&!signal.aborted},
    step(meters,total,rival=false){
      if(closed||signal.aborted)return
      const palette=poses[rival?1:0]
      const {rise,phase}=binding.pose(meters,total,palette)
      return {
        phase,
        draw(shot,reflection,x=0,lane=0){
          if(closed||signal.aborted)return false
          try{
            gl.activeTexture(gl.TEXTURE0)
            device.stadium(palette,rise,shot,reflection,rival,x,lane)
            if(first&&gl.getError()!==gl.NO_ERROR)throw Error('Stadium profile unavailable')
            first=false
            return true
          }catch{close();return false}
          finally{restore()}
        }
      }
    },
    close
  }
}
