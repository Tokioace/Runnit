import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { Check, Shuffle, Layers, Plus, Shirt, Trash2, X } from 'lucide-react';
import Athletes from './Athletes';
import { teamLook } from './teamLook';
import Runner from '../Runner';
import { currentRunnerArt, runnerArtVersion, choices, coachLooks, parseLook, loadPref, writePref, type CoachName, type Identity, type Look } from '../settings';

type Entry = {look: Look; art?: string; raw:string};
type Slot = Entry | null | undefined;
type Props = Identity & {cover:(active:boolean)=>void; look:Look; shuffle:()=>void; thumbnail:()=>string|undefined; apply:(next:Look,id:number|CoachName|'team')=>void};
const slots=[1,2,3];
const coaches=['Zak','Zoe'] as const;
const fields=Object.keys(choices) as (keyof Look)[];
const same=(a:Look,b:Look)=>fields.every(key=>a[key]===b[key]);

// A slot is one atomic local preference. The small body render is optional,
// and is never written to the active portrait cache or account backup.
function readSlot(userId:string|undefined,id:number):Slot {
  try {
    const raw=loadPref(userId,'locker-'+id);
    if(!raw)return null;
    const data=JSON.parse(raw);
    if(!data?.look)return;
    const look=parseLook(data.look);
    if(!same(look,data.look))return;
    const art=currentRunnerArt(look,data)?data.art:undefined;
    return typeof art==='string' && art.length<300000 && /^data:image\/(webp|png);base64,[a-zA-Z0-9+/]+=*$/.test(art)
      ? {look,art,raw} : {look,raw};
  } catch {return;}
}

export default function Looks({cover,userId,look,thumbnail,apply,shuffle}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [preview,show]=useState(false);
  const launch=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    if(!preview&&dialog.current?.open)launch.current?.focus({preventScroll:true});
  },[preview]);
  const [items,set]=useState<Slot[]>([]);
  const [pending,remove]=useState<number>();
  const [status,notify]=useState('');
  function refresh(){set(slots.map(id=>readSlot(userId,id)));}
  // A truncated image may pass the URL check. Retire only that read,
  // keeping the exact outfit and storage snapshot for the slot controls.
  function missingImage(index:number,item:Entry){
    set(previous=>previous[index]===item
      ?previous.map(slot=>slot===item?{look:item.look,raw:item.raw}:slot)
      :previous);
  }
  function tryTeam(model:0|1,hidden=false,style=0){
    dialog.current?.close();
    cover(false);
    apply(teamLook(model,hidden,style),'team');
  }
  // The dialog can outlive a slot change in another window. Recheck the
  // exact snapshot after thumbnail capture and before the quota retry.
  function unchanged(id:number){
    const shown=items[id-1];
    try{
      if(shown!==undefined && (loadPref(userId,'locker-'+id)||null)===(shown?.raw??null))return true;
    }catch{ /* A failed read cannot establish that the slot is empty. */ }
    remove(undefined);
    refresh();
    notify('Platz geändert oder nicht lesbar. Bitte erneut prüfen.');
    return false;
  }
  function store(id:number,clear=false){
    const name='locker-'+id;
    const value=clear?'':JSON.stringify({look,art:thumbnail(),...runnerArtVersion});
    if(!unchanged(id))return;
    let ok=writePref(userId,name,value);
    if(!clear&&!ok){
      if(!unchanged(id))return;
      ok=writePref(userId,name,JSON.stringify({look}));
    }
    remove(undefined);
    refresh();
    notify(ok?'Look '+id+(clear?' entfernt.':' auf diesem Gerät abgelegt.'):'Kein Zugriff auf den Gerätespeicher.');
  }
  return <>
    <button className="kit-glass kit-closet" aria-label="Meine Looks" aria-haspopup="dialog"
      onClick={()=>{refresh();remove(undefined);notify('');dialog.current?.showModal();cover(true);}}>
      <Layers size={19}/>Looks
    </button>
    <dialog ref={dialog} onClose={()=>{if(!dialog.current?.open){show(false);cover(false);}}}
      className="kit-looks aero-glass" data-athletes={preview||undefined} aria-label={preview?'Athleten in 3D':'Meine Looks'}>
      {preview?<Athletes back={()=>show(false)} close={()=>dialog.current?.close()} tryTeam={tryTeam}/>:<>
      <div className="kit-title">
        <h2 className="aero-title">Meine Looks</h2>
        <button className="kit-glass" aria-label="Looks schließen" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <div className="athlete-launch">
        <p>Drei Plätze auf diesem Gerät.</p>
        <button ref={launch} type="button" className="kit-glass" onClick={()=>show(true)}>Athleten in 3D</button>
      </div>
      <div className="kit-slots">
        {items.map((item,index)=>{
          const id=slots[index];
          const current=item&&same(look,item.look);
          const title='Look '+id;
          return <Fragment key={id}>
            <button className="kit-slot" aria-current={current||undefined}
              aria-label={title+(item?' anprobieren':item===null?' ablegen':' neu laden')}
              onClick={()=>{
                if(item===null){store(id);return;}
                if(!unchanged(id)||!item)return;
                dialog.current?.close();
                if(!current)apply(item.look,id);
              }}>
              <b>0{id} {current&&<Check size={17} strokeWidth={3}/>}</b>
              <span className="kit-stage" aria-hidden>
                {item?item.art?<img key={fields.map(key=>item.look[key]).join('.')} src={item.art} alt=""
                  onError={()=>missingImage(index,item)}/>:<Runner userId={userId} look={item.look} frame="body"/>:item===null?<Plus size={32}/>:null}
              </span>
              <strong>{item?choices.top[item.look.top]:item===null?'Ablegen':'Neu laden'}</strong>
              {item&&<span className="kit-stripes" style={{backgroundColor:choices.fabric[item.look.fabric],
                borderColor:choices.accent[item.look.accent]}}/>}
              {!item&&<span className="kit-stripes" aria-hidden/>}
            </button>
            {item&&<button className="kit-remove" style={{gridColumn:id}} aria-label={title+' entfernen'}
              aria-expanded={pending===id} onClick={()=>remove(pending===id?undefined:id)}>
              <Trash2 size={17} aria-hidden/>0{id}
            </button>}
          </Fragment>;
        })}
      </div>
      {!pending&&items.length===slots.length&&<div className="kit-inspiration" role="group" aria-label="Ganze Figur anprobieren">
        {coaches.map(name=><button key={name} className="kit-glass"
          aria-label={name+' Team-Look anprobieren'} onClick={()=>tryTeam(name==='Zak'?0:1)}>
          <img src={'/street/'+name.toLowerCase()+'-welcome.webp'} alt=""/>
          <strong>{name}<small>Team</small></strong>
        </button>)}
        {coaches.map(name=><button key={name} className="kit-glass kit-hoodie"
          aria-label={name+' im Hoodie anprobieren'} onClick={()=>{
            dialog.current?.close();
            apply({...coachLooks[name]},name);
          }}>
          <Shirt size={18} aria-hidden/><strong>{name}<small>Hoodie</small></strong>
        </button>)}
        <button className="kit-glass kit-mix" aria-label="Zufalls-Runner mit neuer Identität" onClick={()=>{
          // Switching to sets unmounts Looks before the queued close event.
          dialog.current?.close();
          cover(false);
          shuffle();
        }}>
          <Shuffle size={18} aria-hidden/><span>Mix</span>
        </button>
      </div>}
      {pending?<div className="kit-confirm">
        <span>Look {pending} entfernen?</span>
        <button onClick={()=>remove(undefined)}>Nein</button>
        <button onClick={()=>store(pending,true)}>Ja</button>
      </div>:<p role="status">{status||'Dein Profil ändert sich erst mit „Look speichern“.'}</p>}
      </>}
    </dialog>
  </>;
}
