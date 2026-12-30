import {useLayoutEffect,useRef} from 'react';

// Paint only on resize or a change of sky. The horizon is decorative, the
// street geometry, labels and all geographic points stay in the map.
export default function MapFirmament({night,altitude,opacity,clear,storm}:{
  night:number;altitude:number;opacity:number;clear:boolean;storm:boolean;
}){
  const node=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const canvas=node.current,ctx=canvas?.getContext('2d');
    if(!canvas||!ctx)return;
    const paint=()=>{
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      const scale=Math.min(2,window.devicePixelRatio||1);
      canvas.width=w*scale;canvas.height=h*scale;
      ctx.scale(scale,scale);
      let seed=421;
      const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const dusk=clear?Math.max(0,1-Math.abs(altitude)/8):0;
      const backdrop=(colors:string[],alpha:number)=>{
        if(alpha<=0)return;
        ctx.globalAlpha=alpha;
        const gradient=ctx.createLinearGradient(0,0,0,h*.78);
        colors.forEach((v,i)=>gradient.addColorStop(i/(colors.length-1),v));
        ctx.fillStyle=gradient;
        ctx.fillRect(0,0,w,h);
      };
      backdrop(['#036ee9','#16bdf9','#99edff','#e9ffff'],1);
      backdrop(['#030925','#0a2064','#254dae','#24d4f8'],night);
      backdrop(['#4e42b2','#eb83b8','#ffac75','#fff3bf'],dusk);
      if(!clear)backdrop(['#0b1852','#36498c','#96c4ed'],storm?.95:.36);
      if(clear&&night>.25){
        for(let i=0;i<w*.37;i++){
          const x=random()*w,y=random()*h*.66,r=random()**3;
          ctx.globalAlpha=night*(.46+.54*random());
          ctx.fillStyle=i%4?'#fff':'#9aefff';
          ctx.beginPath();ctx.arc(x,y,.38+.92*r,0,2*Math.PI);ctx.fill();
          if(r>.87){
            const glow=ctx.createRadialGradient(x,y,0,x,y,8);
            glow.addColorStop(0,'#fff');glow.addColorStop(.21,'#83deff94');glow.addColorStop(1,'#5589ff00');
            ctx.fillStyle=glow;ctx.fillRect(x-8,y-8,16,16);
            ctx.fillStyle='#ddfaff';ctx.fillRect(x-.36,y-3.7,.72,7.4);ctx.fillRect(x-2.65,y-.36,5.3,.72);
          }
        }
      }
      // Clouds have a bright rounded rim, a shaded body and a flat base.
      // Keep the solar and lunar disc clear under fair skies.
      if(clear&&night>.99)return;
      for(let i=0;i<11;i++){
        const side=i%2;
        const x=w*(side?1:-.01)+(side?-1:1)*random()*w*(clear?.31:.58);
        const y=h*(.15+.46*random()),size=h*(.055+.16*random());
        ctx.globalAlpha=clear?(1-night)*(.45+.44*random()):.85;
        const g=ctx.createLinearGradient(x,y-size,x,y+size*.7);
        g.addColorStop(0,storm?'#819edd':clear?dusk>.3?'#fff3c8':'#fff':'#d7f0ff');
        g.addColorStop(.4,storm?'#414779':clear?dusk>.3?'#ffbf95':'#ddfaff':'#98c6e7');
        g.addColorStop(.94,storm?'#0c174400':'#6aaaff00');
        ctx.fillStyle=g;
        ctx.beginPath();
        for(let j=-4;j<=4;j++){
          const radius=size*(.35+.7*random())*(1-Math.abs(j)*.14);
          const cx=x+j*size*.64;
          ctx.moveTo(cx+radius*1.52,y);
          ctx.ellipse(cx,y,1.52*radius,radius,0,0,2*Math.PI);
        }
        ctx.fill();
      }
    };
    const observer=new ResizeObserver(paint);observer.observe(canvas);
    paint();
    return ()=>observer.disconnect();
  },[night,altitude,clear,storm]);
  return <canvas aria-hidden ref={node} className="map-firmament" style={{opacity}}/>;
}
