// One lazily allocated 112 × 140 target. Never interrupt the live view,
// re-upload the athlete or create another WebGL context for a thumbnail.
export function catalogueTarget(gl:WebGL2RenderingContext,exportCatalogue=false){
  const target=document.createElement('canvas');
  // Only the offline gallery exports larger clothing thumbnails.
  const width=target.width=exportCatalogue?192:112, height=target.height=exportCatalogue?240:140;
  const view=target.getContext('2d');
  const frame=gl.createFramebuffer(),color=gl.createRenderbuffer(),depth=gl.createRenderbuffer();
  const pack=gl.createBuffer();
  let cancel:(()=>void)|undefined;
  function dispose(){
    cancel?.();
    gl.deleteBuffer(pack);
    gl.deleteFramebuffer(frame);
    gl.deleteRenderbuffer(color);
    gl.deleteRenderbuffer(depth);
    target.width=target.height=1;
  }
  if(!frame||!color||!depth||!pack||!view){dispose();return null;}
  gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
  for(const [buffer,format,attachment] of [
    [color,gl.RGBA8,gl.COLOR_ATTACHMENT0],[depth,gl.DEPTH_COMPONENT16,gl.DEPTH_ATTACHMENT]
  ] as const){
    gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
    gl.renderbufferStorage(gl.RENDERBUFFER,format,width,height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,attachment,gl.RENDERBUFFER,buffer);
  }
  gl.bindRenderbuffer(gl.RENDERBUFFER,null);
  const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  if(gl.getError()!==gl.NO_ERROR||!complete){dispose();return null;}
  const picture=view.createImageData(width,height);
  const bytes=new Uint8Array(picture.data.buffer);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
  gl.bufferData(gl.PIXEL_PACK_BUFFER,bytes.byteLength,gl.STREAM_READ);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
  if(gl.getError()!==gl.NO_ERROR){dispose();return null;}
  function take(draw:(width:number,height:number)=>void){
    cancel?.();
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
    try {
      draw(width,height);
      // Do not wait on this frame or on earlier athlete draws. Transfer only
      // after the GPU signals completion. The next request reuses this PBO.
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,0);
    } finally {
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    }
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(gl.getError()!==gl.NO_ERROR||!fence){
      if(fence)gl.deleteSync(fence);
      return;
    }
    gl.flush();
    return new Promise<string|undefined>(resolve=>{
      // A stalled driver must not keep scheduling frames for a thumbnail.
      // A late frame may still have a completed transfer. Only limit polling.
      const deadline=performance.now()+1500;
      let raf=requestAnimationFrame(collect);
      function finish(image?:string){
        cancel=undefined;
        gl.deleteSync(fence);
        resolve(image);
      }
      cancel=()=>{ cancelAnimationFrame(raf); finish(); };
      function collect(){
        if(gl.isContextLost()){finish();return;}
        const status=gl.clientWaitSync(fence,0,0);
        if(status===gl.TIMEOUT_EXPIRED){
          if(performance.now()>=deadline)finish();
          else raf=requestAnimationFrame(collect);
          return;
        }
        if(status===gl.WAIT_FAILED||gl.isContextLost()){finish();return;}
        try{
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER,pack);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER,0,bytes);
          // WebGL can report a failed copy without throwing. Never publish
          // the previous tile still held in the reused pixel buffer.
          if(gl.getError()!==gl.NO_ERROR){finish();return;}
          view.putImageData(picture,0,0);
          finish(target.toDataURL('image/webp',.94));
        }catch{finish();}
        finally{gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);}
      }
    });
  }
  return {take,dispose};
}
