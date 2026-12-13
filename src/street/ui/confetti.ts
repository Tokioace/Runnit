// The foil twists around its own axis. Linear drag slows the initial jet,
// gravity and an individual terminal velocity drive the fall. No DOM per piece.
const foil=[
  ['#bbff09','#f4ffc0','#689900'],['#31dcff','#c6ffff','#0077cc'],
  ['#ffc229','#fff6ae','#d66b0c'],['#bde6ff','#ffffff','#5c87d9'],
  ['#087cff','#8deeff','#193499'],['#fffbd0','#ffffff','#cddee9'],
]

export function burst(canvas:HTMLCanvasElement,kind:'win'|'record'|'finish'|'training'){
  const ctx=canvas.getContext('2d')
  if(!ctx)return
  const loud=kind==='win'||kind==='record'
  const width=canvas.clientWidth,height=canvas.clientHeight
  const density=Math.min(window.devicePixelRatio||1,2,Math.sqrt(1500000/(width*height)))
  if(!width||!height)return
  canvas.width=Math.round(width*density)
  canvas.height=Math.round(height*density)
  ctx.scale(density,density)
  const scale=Math.min(1.35,width/375)
  const pieces=Array.from({length:loud?200:kind==='training'?90:62},(_,index)=>{
    const side=index%2?1:-1
    const rain=index%3===0
    const size=scale*(2.5+Math.random()*5.6)
    return {
      x:rain?Math.random()*width:width*(.5-side*.53),
      y:rain?-18-Math.random()*height*.27:height*(.45+Math.random()*.23),
      dx:rain?(Math.random()-.5)*95:side*width*(.23+Math.random()*.85),
      dy:rain?0:height*(.39+Math.random()*.62),
      size,fall:height*(.17+.28*Math.random()),drag:1.75+Math.random()*1.35,
      start:Math.random()*.13+(rain?.12:index%5===0?.73:0),
      spin:3+Math.random()*10,phase:Math.random()*6.28,side,
      color:foil[kind==='record'&&index%2?2:index%foil.length],
      ribbon:index%11===0,
    }
  })
  let frame=0
  const start=performance.now(),duration=loud?3650:2000
  function draw(now:number){
    const ms=Math.max(0,now-start)
    ctx.clearRect(0,0,width,height)
    if(ms>=duration||document.hidden){canvas.width=canvas.height=1;return}
    const fade=Math.min(1,(duration-ms)/500)
    for(const p of pieces){
      const t=ms/1000-p.start
      if(t<0)continue
      const travelled=1-Math.exp(-p.drag*t)
      const yaw=p.phase+t*p.spin
      const x=p.x+p.dx*travelled+Math.sin(yaw*.56)*22
      const y=p.y-p.dy*travelled+p.fall*(t-travelled/p.drag)
      if(y<-24||y>height+24||x<-24||x>width+24)continue
      const face=Math.sin(yaw)
      const edge=Math.abs(x/width-.5)
      ctx.globalAlpha=fade*(edge<.29&&y>height*.26?.34:.95)
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(p.side*yaw*.48)
      ctx.scale(Math.max(.12,Math.abs(face)),1)
      ctx.fillStyle=p.color[face<-.24?2:face>.74?1:0]
      const w=p.size
      if(p.ribbon){
        ctx.beginPath()
        ctx.moveTo(-w,-2*w)
        ctx.bezierCurveTo(2*w,-w,-2*w,w,w,2*w)
        ctx.strokeStyle=ctx.fillStyle
        ctx.lineWidth=w*.57
        ctx.stroke()
      }else{
        ctx.fillRect(-w*.5,-w,w,w*2)
        ctx.fillStyle=p.color[1]
        ctx.fillRect(-w*.5,-w,w,.21*w)
      }
      ctx.restore()
    }
    frame=requestAnimationFrame(draw)
  }
  frame=requestAnimationFrame(draw)
  return ()=>{cancelAnimationFrame(frame);canvas.width=canvas.height=1}
}
