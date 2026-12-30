import { cancelChatEntry } from './chatEntry.ts';

// One temporary glass layer above the router. No screenshots, profile copies
// or message text survive the current screen.
export function openBubble(button:HTMLElement,session:AbortSignal,enter:()=>void) {
  if(session.aborted || document.querySelector('.orb-passage'))return;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rect=button.getBoundingClientRect();
  const url=location.href;
  const layer=document.createElement('div');
  layer.className='orb-passage';
  layer.setAttribute('aria-hidden','true');
  function add(name:string){
    const part=document.createElement('span');
    part.className='orb-'+name;
    layer.append(part);
    return part;
  }
  const sea=add('sea');
  const film=add('film');
  const halo=add('halo');
  if(!reduced){add('swell');add('swell');}
  const status=add('waiting');
  status.textContent='Chat wird geöffnet …';
  if(!reduced)for(let i=0;i<8;i++)add('bead');
  document.body.append(layer);
  const x=rect.left+rect.width/2-layer.clientWidth/2;
  const y=rect.top+rect.height/2-layer.clientHeight/2;
  const ending=Math.hypot(layer.clientWidth,layer.clientHeight)*1.12;
  const small=rect.width;
  let entered=false,opening=true,closed=false;
  let observer:MutationObserver|undefined;
  let timeout:number|undefined,frame:number|undefined;
  const release=()=>{
    if(closed)return;
    closed=true;
    clearTimeout(timeout);
    if(frame!==undefined)cancelAnimationFrame(frame);
    observer?.disconnect();
    session.removeEventListener('abort',cancel);
    window.removeEventListener('popstate',cancel);
    window.removeEventListener('pagehide',cancel);
    document.removeEventListener('visibilitychange',hidden);
    document.removeEventListener('pause',cancel);
    document.removeEventListener('resume',cancel);
    button.classList.remove('orb-touched');
    layer.remove();
    // The conversation's read clock starts only after the glass has lifted.
    if(entered&&!session.aborted)window.dispatchEvent(new Event('runnit:chat-revealed'));
  };
  function cancel(){
    cancelChatEntry(session);
    entered=false;
    release();
  }
  function hidden(){if(document.hidden)cancel();}
  session.addEventListener('abort',cancel);
  window.addEventListener('popstate',cancel);
  window.addEventListener('pagehide',cancel);
  document.addEventListener('visibilitychange',hidden);
  // Capacitor can suspend the scene without changing document visibility.
  document.addEventListener('pause',cancel);
  document.addEventListener('resume',cancel);
  function reveal(){
    if(!opening||closed)return;
    opening=false;
    observer?.disconnect();
    clearTimeout(timeout);
    // Keep an opaque frame until the replacement React tree has painted.
    frame=requestAnimationFrame(()=>{
      frame=requestAnimationFrame(()=>{
        if(reduced){release();return;}
        layer.classList.add('orb-reveal');
        clearTimeout(timeout);
        timeout=window.setTimeout(release,310);
      });
    });
    timeout=window.setTimeout(release,600);
  }
  function check(){
    if(closed||!opening)return;
    const query=new URLSearchParams(location.search);
    // History can update before React commits the thread. A previous lobby
    // frame must never uncover its loading screen.
    const lobby=location.pathname==='/rivals' && query.get('tab')==='contacts' &&
      !query.has('chat') && !query.has('open');
    if(document.querySelector('.account-chat .soc-conversation,.account-chat .soc-locked') ||
      document.querySelector('.account-contacts .account-social-body > [role=alert]') ||
      (lobby && document.querySelector('.account-contacts [data-inbox-ready]')))reveal();
  }
  function cross(){
    if(closed||entered)return;
    if(session.aborted||document.hidden||url!==location.href||!button.isConnected){cancel();return;}
    entered=true;
    clearTimeout(timeout);
    layer.classList.add('orb-covered');
    observer=new MutationObserver(check);
    observer.observe(document.body,{subtree:true,childList:true,attributeFilter:['data-inbox-ready']});
    timeout=window.setTimeout(()=>{
      // Never send the user to a late, unexpected thread after showing fallback contacts.
      cancelChatEntry(session);
      reveal();
    },1800);
    try {enter();check();} catch (error) {cancel();throw error;}
  }
  if(reduced||!film.animate){
    layer.classList.add('orb-still');
    cross();
    return;
  }
  button.classList.add('orb-touched');
  // The lens starts directly on the tapped circle, deforms once and rolls
  // toward the centre. Its last diameter covers even the far corners.
  const pose=(progress:number,width:number,height=width,angle=0)=>
    'translate3d('+x*(1-progress)+'px,'+y*(1-progress)+'px,0) rotate('+angle+'deg) scale('+width/360+','+height/360+')';
  const duration=530;
  const options={duration,fill:'both' as const};
  const travel=[
    {offset:0,transform:pose(0,small),opacity:.4,easing:'ease-out'},
    {offset:.12,transform:pose(0,small*1.03,small*.78,-7),opacity:.56,easing:'cubic-bezier(.12,.62,.48,1)'},
    {offset:.27,transform:pose(.016,small*1.19,small*1.36,5),opacity:.78,easing:'cubic-bezier(.44,.03,.84,.56)'},
    {offset:.56,transform:pose(.37,ending*.31,ending*.284,-5),opacity:.94,easing:'cubic-bezier(.15,.43,.20,1)'},
    {offset:1,transform:pose(1,ending),opacity:1},
  ];
  try {
    // Let the compositor finish painting before changing routes, even on a
    // cold GPU. This guard is only for a lost animation completion signal.
    timeout=window.setTimeout(cross,1500);
    const flight=film.animate(travel,options);
    halo.animate(travel.map(f=>({...f,opacity:f.offset===1?0:f.opacity})),{...options,delay:58});
    sea.animate([{opacity:0},{opacity:0,offset:.55},{opacity:1,offset:.94},{opacity:1}],options);
    layer.querySelectorAll<HTMLElement>('.orb-bead').forEach((el,i)=>{
      const a=i*Math.PI/4+.17;
      const side=12+(i*37)%29;
      const px=x*.27+Math.cos(a)*layer.clientWidth*.44;
      const py=y*.26+Math.sin(a)*layer.clientHeight*.46;
      el.style.width=el.style.height=side+'px';
      el.animate([
        {transform:'translate('+x+'px,'+y+'px) scale(.05)',opacity:0},
        {opacity:.94,offset:.29},
        {transform:'translate('+px+'px,'+py+'px) scale(1.13)',opacity:.78,offset:.78},
        {transform:'translate('+px*1.2+'px,'+(py*1.2-15)+'px) scale(.95)',opacity:0}
      ],{delay:100+37*(i%4),duration:730+29*i,easing:'cubic-bezier(.2,.48,.42,.98)',fill:'both'});
    });
    void flight.finished.then(cross,cross);
  }catch{cross();}
}
