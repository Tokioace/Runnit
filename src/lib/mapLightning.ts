// A decorative horizon flash. The host owns page and app visibility.
export function stormAtHorizon(bolt:SVGElement){
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let timer:number|undefined;
  let suspended=true,disposed=false;
  const visible=()=>!disposed&&!document.hidden&&!suspended&&!reduced.matches;
  function strike(){
    if(!visible())return;
    const side=Math.random();
    bolt.style.left=(28+side*22)+'%';
    bolt.style.transform=side<.5?'scaleX(-1)':'';
    bolt.toggleAttribute('data-strike',true);
    timer=window.setTimeout(()=>{
      bolt.removeAttribute('data-strike');
      if(visible())timer=window.setTimeout(strike,17_000+Math.random()*18_000);
    },1200);
  }
  function stop(){
    clearTimeout(timer);
    bolt.removeAttribute('data-strike');
  }
  function sync(){
    stop();
    if(visible())timer=window.setTimeout(strike,2300);
  }
  reduced.addEventListener('change',sync);
  return {
    pause(value:boolean){
      if(disposed)return;
      suspended=value;
      sync();
    },
    dispose(){
      disposed=true;
      stop();
      reduced.removeEventListener('change',sync);
    },
  };
}
