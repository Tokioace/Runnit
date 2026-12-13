// The foil twists around its own axis. Linear drag slows the initial jet,
// gravity and an individual terminal velocity drive the fall. No DOM per piece.
const foil=[
  ['#bbff09','#f4ffc0','#689900'],['#31dcff','#c6ffff','#0077cc'],
  ['#ffc229','#fff6ae','#d66b0c'],['#bde6ff','#ffffff','#5c87d9'],
  ['#087cff','#8deeff','#193499'],['#fffbd0','#ffffff','#cddee9'],
]

// Unfurl from the sidelines. Each section leaves the cannon slightly
// later, then follows the same arc. Projecting the foil twist gives a
// narrow dark back, the coloured front and a short specular highlight.
function streamers(ctx:CanvasRenderingContext2D,width:number,height:number,scale:number,record:boolean){
  const jets=Array.from({length:8},(_,i)=>({
    right:i%2===1,delay:[0,.13,.43,.65][i>>1]+(i%2)*.045,
    rise:[.47,.36,.41,.31][i>>1],reach:[.27,.14,.18,.24][i>>1],
    launch:.57+Math.random()*.065,phase:Math.random()*6.28,
    length:scale*(94+Math.random()*84),size:scale*(3.3+Math.random()*2.2),
    tint:foil[record?[2,3,2,0][i>>1]:[0,1,3,2][i>>1]]
  }))
  return (time:number)=>{
    for(const j of jets){
      const t=time-j.delay
      if(t<=0||t>=1.64)continue
      const head=Math.min(1,t/.35)
      let lastX=0,lastY=0,lastRadius=0
      for(let k=0;k<=18;k++){
        const along=k/18*head
        const lag=t-along*.35
        const roll=j.phase+t*7-along*10
        const progress=lag/.65
        const flutter=Math.sin(roll)*11*scale*Math.min(1,lag*3)
        const edge=width*(-.025+j.reach*(1-Math.exp(-lag*3.1)))+flutter
        const x=j.right?width-edge:edge
        const y=height*(j.launch-j.rise*progress*(2-progress))+along*j.length*Math.min(1,t*1.6)
        const twist=Math.cos(roll)
        const radius=j.size*(.08+.92*Math.abs(twist))
        if(k&&y>=0&&lastY<=height){
          ctx.globalAlpha=.96*Math.min(1,(1.64-t)*2.8)*(1-.78*Math.min(1,Math.max(0,(y/height-.27)*4)))
          ctx.fillStyle=j.tint[twist<-.22?2:twist>.95?1:0]
          ctx.beginPath()
          ctx.moveTo(lastX-lastRadius,lastY)
          ctx.lineTo(lastX+lastRadius,lastY)
          ctx.lineTo(x+radius,y+.6)
          ctx.lineTo(x-radius,y+.6)
          ctx.fill()
        }
        lastX=x
        lastY=y
        lastRadius=radius
      }
    }
  }
}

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
  const unfurl=loud?streamers(ctx,width,height,scale,kind==='record'):null
  const pieces=Array.from({length:loud?160:kind==='training'?90:62},(_,index)=>{
    const side=index%2?1:-1
    const rain=index%3===0
    const size=scale*(loud?4+Math.random()*6.5:2.5+Math.random()*5.6)
    return {
      x:rain?Math.random()*width:width*(.5-side*.53),
      y:rain?-18-Math.random()*height*.27:height*(.45+Math.random()*.23),
      dx:rain?(Math.random()-.5)*95:side*width*(.23+Math.random()*.85),
      dy:rain?0:height*(loud?.29+Math.random()*.38:.39+Math.random()*.62),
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
    if(ms<2340)unfurl?.(ms/1000)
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
      // Preserve the silhouette in the centre and the split times below.
      const centre=loud&&edge<.13&&y<height*.26
      ctx.globalAlpha=fade*(centre?.24:edge<.29&&y>height*.26?.34:.95)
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
