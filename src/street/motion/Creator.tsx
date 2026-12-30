import { creatorModel, creatorOptions, editCreator, mixCreator, type CreatorDraft } from './creatorChoices';
import {collection} from './studio/collection';
import { cityMode } from '../city/mode';
import { type CSSProperties, type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Columns2, Sparkles, Cloud, GraduationCap, X, Check, ChevronLeft, ChevronRight, Glasses, Palette, PersonStanding, Scissors, TriangleAlert,
  Rotate3D, Shirt, Shuffle, Smile, Undo2, Hand, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { choices, loadPref, parseProfileLook, teamLook, hasVisor, parseLook, saveLook, type Identity, type Look } from './settings';
import {type Frame} from './Runner';
import './motion.css';
import './creator.css';
import Looks from './studio/Looks';
import { teamModel } from './studio/teamLook';
import { useCatalogue } from './studio/useCatalogue';
import Studio, {type Capture} from './studio/Studio';

const parts: [keyof Look, string][] = [
  ['model', 'Modell'], ['face', 'Gesicht'], ['skin','Hautton'], ['hair','Frisur'], ['tint','Haarfarbe'], ['build','Körperbau'],
  ['top','Oberteil'], ['legs','Hose'], ['shoes','Schuhe'], ['accessory','Accessoires'], ['accent','Akzente'], ['fabric','Stofffarbe'],
];
type Option = keyof Look;
type Section = { title:string; icon:LucideIcon|typeof Bottoms; fields:Option[] };
function Bottoms() {
  return <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
    <path d="M6 3H18L21 20H15L12 9 9 20H3ZM6 6H18M5 11 8 8M19 11 16 8"/>
  </svg>;
}
function Trainer() {
  return <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">
    <path d="M3 8Q6 10 9 6L17 13 21 14Q23 15 22 19H2L2 13ZM2 15L12 16H22M12 9 10 11M15 11 13 13"/>
  </svg>;
}
// The collection reuses the same cameras as individual garments. Matching
// an angle across two looks makes back prints and shoe panels comparable.
const views = [
  ['body', 'Ganz', PersonStanding], ['top', 'Top', Shirt],
  ['legs', 'Hose', Bottoms], ['shoes', 'Schuh', Trainer],
] as const;
type View = typeof views[number][0];
const sections:Section[]=[
  {title:'Gesicht',icon:Smile,fields:['face','skin']},
  {title:'Haare',icon:Scissors,fields:['hair','tint']},
  {title:'Körper',icon:PersonStanding,fields:['build']},
  {title:'Oberteil',icon:Shirt,fields:['top']},
  {title:'Hose',icon:Bottoms,fields:['legs']},
  {title:'Schuhe',icon:Trainer,fields:['shoes']},
  {title:'Extras',icon:Glasses,fields:['accessory']},
  {title:'Farben',icon:Palette,fields:['accent','fabric']},
];
const closeup: Record<Option, Frame> = {
  model:'body', face:'portrait', skin:'portrait', hair:'portrait', tint:'portrait', build:'body', top:'top',
  legs:'legs', shoes:'shoes', accessory:'portrait', accent:'top', fabric:'top',
};
const labels = Object.fromEntries(parts) as Record<Option,string>;
const colors: Partial<Record<keyof Look, string[]>> = {
  skin: ['Hell', 'Goldbraun', 'Kupfer', 'Braun', 'Dunkelbraun', 'Tiefbraun'],
  tint: ['Schwarz', 'Braun', 'Blond', 'Silber', 'Petrol', 'Rot'],
  accent: ['Lime', 'Cyan', 'Orange', 'Pink', 'Weiß', 'Lavendel'],
  fabric: ['Marineblau', 'Eisweiß', 'Blau', 'Anthrazit', 'Bordeaux', 'Smaragd'],
};
// Keep the active item in view when the rail shrinks after rotation.
// Reposition only the rail itself. Scrolling the document would move Save
// behind the dock, and re-centering on every render would fight a swipe.
function useRailSelection(rail:React.RefObject<HTMLDivElement>,index:number,field?:Option,model?:number) {
  useLayoutEffect(()=>{
    const host=rail.current;
    const node=host?.children[index];
    if(!host||!(node instanceof HTMLElement))return;
    const slot=field==='top'?host.parentElement:null;
    const center=()=>{
      if(slot){
        // Measure the slot, not the fitted rail. Resizing the rail itself
        // must not feed back into its own row count after rotation or zoom.
        const space=slot.clientHeight;
        if(!space)return;
        const style=getComputedStyle(host),gap=parseFloat(style.rowGap);
        const step=parseFloat(getComputedStyle(node).height)+gap;
        if(!Number.isFinite(step)||step<=0)return;
        const rim=host.offsetHeight-host.clientHeight+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom);
        const rows=Math.max(1,Math.min(host.childElementCount,Math.floor((space-rim+gap)/step)));
        host.style.setProperty('--shirt-height',(rows*step-gap+rim)+'px');
        host.scrollTop=Math.max(0,index-Math.floor(rows/2))*step;
        return;
      }
      const top=node.offsetTop-host.scrollTop;
      // Preserve the familiar order in the category rail as long as
      // the active control fits. A sample rail follows the selected item.
      if(!field&&top>=0&&top+node.offsetHeight<=host.clientHeight)return;
      host.scrollTop=node.offsetTop+(node.offsetHeight-host.clientHeight)/2;
    };
    center();
    if(typeof ResizeObserver==='undefined')return;
    const observer=new ResizeObserver(center);
    observer.observe(slot??host);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[rail,index,field,model]);
}

export type OutfitBackup = {
  target: string;
  description: string;
  transfer: (action:'save'|'load'|'clear', look:Look, signal:AbortSignal) => Promise<unknown>;
};
type Props = Identity & { service?: OutfitBackup };
type SavedDraft={look:Look;raw:string|null|undefined};
// Bind the initial preview to the exact record we may later replace, even
// for partial legacy looks that profileLook expands with model defaults.
function readDraft(userId?:string):SavedDraft|undefined {
  try{
    const raw=loadPref(userId,'runner');
    const look=parseProfileLook(raw);
    if(look)return {look,raw};
  }catch{ /* Keep the recovery screen available without authorizing a write. */ }
}
export default function Creator(props: Props) {
  return <ProfileEditor key={props.userId} {...props}/>;
}
function ProfileEditor(props:Props){
  const [initial,choose]=useState(()=>readDraft(props.userId));
  if(initial)return <Editor initial={initial} {...props}/>;
  return <main className="kit-recover">
    <section className="aero-glass">
      <h1>Runner Creator</h1>
      <p role="status">Dein Look konnte nicht geladen werden. Er bleibt bis zum Speichern unverändert.</p>
      <button className="aero-cta" onClick={()=>choose(readDraft(props.userId))}>Erneut laden</button>
      <button className="aero-button" onClick={()=>choose({look:teamLook(0,false),raw:undefined})}>Neuen Look entwerfen</button>
      <Link className="aero-button" to="/profile">Zurück zum Profil</Link>
    </section>
  </main>;
}
function Editor({ userId, service, initial }: Props & {initial:SavedDraft}) {
  const backup=useRef<HTMLDialogElement>(null);
  const studio=useRef<Capture>(null);
  const [covered,cover]=useState(false);
  const [canTurn,enable]=useState(false);
  const [teamLoading,setTeamLoading]=useState(false);
  const [draft,set]=useState<CreatorDraft>({look:initial.look});
  const {look}=draft;
  // Match the gallery entry. The first swatch changes the team palette
  // without replacing the athlete with a different garment's modular rig.
  const [field, select] = useState<keyof Look>(() => teamModel(look)===undefined?'top':'accent');
  const [history,remember] = useState<CreatorDraft[]>([]);
  const [notice, notify] = useState<{kind:'preview'|'saved'|'error';text:string}>();
  const baseline=useRef(initial.raw);
  const replace=useRef<HTMLDialogElement>(null);
  const [conflict,ask]=useState<SavedDraft>();
  useLayoutEffect(()=>{
    if(conflict&&!replace.current?.open)replace.current?.showModal();
  },[conflict]);
  function save(approval?:SavedDraft){
    if(!approval&&conflict)return;
    if(approval){
      if(!replace.current?.open || approval!==conflict || approval.look!==look)return;
      replace.current.close();
    }
    let raw:string|null;
    try{raw=loadPref(userId,'runner');}
    catch{
      notify({kind:'error',text:'Speicher nicht lesbar. Entwurf bleibt offen.'});
      return;
    }
    if(approval && raw!==approval.raw){
      notify({kind:'error',text:'Look erneut geändert. Bitte nochmals speichern.'});
      return;
    }
    const next=JSON.stringify(parseLook(look));
    if(!approval && raw!==baseline.current && raw!==next && !(baseline.current===undefined && raw===null)){
      notify({kind:'preview',text:'Entwurf bleibt offen. Nichts gespeichert.'});
      ask({look,raw});
      cover(true);
      return;
    }
    if(!saveLook(userId,look,()=>studio.current?.remember())){
      notify({kind:'error',text:'Nicht gespeichert. Prüfe den Gerätespeicher.'});
      return;
    }
    baseline.current=next;
    notify({kind:'saved',text:cityMode?'Für diese Demo übernommen.':'Auf diesem Gerät gespeichert.'});
  }
  const [backupNotice,report]=useState('');
  const [syncing,lock]=useState(false);
  const pending=useRef<AbortController>();
  useLayoutEffect(()=>()=>{pending.current?.abort();pending.current=undefined},[]);
  async function account(action:'save'|'load'|'clear'){
    // Keep the focused action reachable while waiting. The ref also blocks
    // a second activation before React publishes the aria-disabled state.
    if(!service||!userId||!backup.current?.open||pending.current)return;
    if(action==='clear'&&!confirm('Gesicherten Look aus dem '+service.target+' entfernen? Dein Look auf diesem Gerät bleibt erhalten.'))return;
    const request=new AbortController();
    pending.current=request;
    lock(true);
    report(action==='load'?'Vorschau wird geladen …':action==='save'?'Look wird gesichert …':'Sicherung wird gelöscht …');
    try{
      const answer=await service.transfer(action,look,request.signal);
      if(request.signal.aborted||!backup.current?.open)return;
      if(action==='load'){
        if(!answer){report('Noch kein Look im '+service.target+'.');return}
        update(parseLook(answer));
        backup.current.close();
        notify({kind:'preview',text:'Vorschau aus dem Konto geladen. Mit „Look speichern“ übernehmen.'});
      }else report(action==='save'?'Privat im '+service.target+' gesichert.':'Sicherung entfernt.');
    }catch{
      if(!request.signal.aborted)report('Aktion nicht bestätigt. Dein lokaler Look bleibt erhalten.');
    }finally{
      if(pending.current===request){pending.current=undefined;lock(false)}
    }
  }
  const [posing,pose] = useState(false);
  const [detail, zoom] = useState(false);
  const [showOptics,setOptics] = useState(false);
  const [fitting,tryOn]=useState<{index:number; look:Look; newRunner?:boolean}|null>(null);
  const [view,viewFrom]=useState<View>('body');
  const [comparing,compare]=useState(false);
  // Clothing edits follow the runner being tried on. The original draft
  // remains the reference for comparison, cancellation and a single undo.
  const candidate=fitting?.look??look;
  const present=comparing?look:candidate;
  const fashion=useRef<HTMLButtonElement>(null);
  const exit=useRef<HTMLButtonElement>(null);
  const styling=!!fitting;
  const previous=useRef(styling);
  useLayoutEffect(()=>{
    if(!styling)viewFrom('body');
    if(previous.current!==styling)(styling?exit:fashion).current?.focus({preventScroll:true});
    previous.current=styling;
  },[styling]);
  useEffect(()=>{
    if(!styling)return;
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){tryOn(null);compare(false);}
    };
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[styling]);
  function outfit(id:number){
    const index=(id+collection.length)%collection.length;
    tryOn({index,look:{...candidate,...collection[index].outfit},newRunner:fitting?.newRunner});
    compare(false);
  }
  // Save and Undo can sit under fitting actions or the open locker.
  // Ignore only a second pointer click in the same spot during the change.
  const lastTap=useRef<{x:number;y:number;at:number}>();
  function guard(event:MouseEvent){
    if(!event.detail)return;
    const tap={x:event.clientX,y:event.clientY,at:performance.now()};
    const recent=lastTap.current;
    lastTap.current=styling||covered?tap:undefined;
    if(!styling&&!covered&&recent&&tap.at-recent.at<320&&Math.hypot(recent.x-tap.x,recent.y-tap.y)<14){
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function finish(apply=false){
    if(apply&&fitting&&!comparing){
      update(fitting.look);
      zoom(false);
      notify({kind:'preview',text:'Anprobiert · Mit „Look speichern“ übernehmen'});
    }
    tryOn(null);
    compare(false);
  }
  const faceTool=!styling&&detail&&(field==='face'||field==='skin');
  const inspectFace=faceTool&&(hasVisor(look.accessory)||look.accessory===5);
  const section = sections.find(item=>item.fields.includes(field))!;
  const options=creatorOptions(look.model,field);
  const selected=options.indexOf(look[field]);
  const canPose=!styling&&field==='build'&&look.top===3;
  const frame = canPose&&posing ? 'welcome' : styling ? view : detail ? closeup[field] : 'body';
  const swatch = colors[field];
  const strip = useRef<HTMLDivElement>(null);
  const samples=useCatalogue(field,look,canTurn&&!styling,strip,studio,covered);
  const categories=useRef<HTMLDivElement>(null);
  useRailSelection(categories,sections.indexOf(section));
  useRailSelection(strip,Math.max(0,selected),field,look.model);
  function openPart(key: Option) {
    pose(false);
    if(key!=='face'&&key!=='skin')setOptics(false);
    select(key);
    zoom(closeup[key]==='portrait'||key==='shoes');
  }
  function update(next: Look) {
    pose(false);
    remember(old=>[...old.slice(-19),draft]);
    set(editCreator(draft,next));
    notify(undefined);
  }
  function undo() {
    if(!history.length)return;
    pose(false);
    set(history[history.length-1]);
    remember(history.slice(0,-1));
    notify(undefined);
  }
  function pick(index:number){
    const value=options[(index+options.length)%options.length];
    if(look[field] !== value) update({...look,[field]:value});
  }
  function randomize(newRunner:boolean) {
    tryOn({index:-1,look:mixCreator(candidate,newRunner),newRunner:newRunner||fitting?.newRunner});
    compare(false);
  }
  const status=fitting?'preview':notice?.kind;
  const statusText=fitting
    ? comparing?'Dein bisheriger Look · Erneut tippen zum Wechseln':fitting.newRunner?'Zufall · Ändert auch Gesicht, Haare und Körper':'Nur Kleidung und Accessoires · Identität bleibt'
    : notice?.text ?? (inspectFace&&!showOptics?'Die Brille bleibt im gespeicherten Look.':cityMode?'Demo · Look bleibt bis zum Neuladen':'Speichert lokal · Rennwerte unverändert');
  const NoticeIcon=status==='error'?TriangleAlert:status==='saved'?Check:status==='preview'?Shirt:undefined;
  return <main className="aero-page run-kit run-atelier">
    <div className="aero-wrap">
      <section className="kit-studio" onKeyDown={event=>{
        if(event.key==='Enter'&&event.repeat&&(event.target===fashion.current||event.target===exit.current))event.preventDefault();
      }} data-styling={styling||undefined} aria-label="Vorschau"
        style={{'--kit-accent':choices.accent[present.accent]} as CSSProperties}>
        <header>
          {styling?<button ref={exit} className="kit-glass" aria-label="Anprobe abbrechen" onClick={()=>finish()}><X/></button>:<Link className="kit-glass" aria-label="Zurück zum Profil" to="/profile"><ArrowLeft /></Link>}
          <div className="kit-heading">
            {styling?<><h1>Street Collection</h1>
              <button type="button" className="kit-compare" aria-pressed={comparing} onClick={()=>compare(!comparing)}>
                <Columns2 size={17} aria-hidden/>Mein Look
              </button></>:<><h1>Runner Creator</h1>
            <div className="kit-models" role="group" aria-label="Modell">
              {choices.model.map((model,id)=><button key={model}
                aria-pressed={look.model===id}
                onClick={()=>{if(look.model!==id)update(creatorModel(draft,id))}}>{model}</button>)}
            </div></>}
          </div>
          {styling?<button className="kit-glass kit-collection" aria-label="Kleidung mischen" onClick={()=>randomize(false)}><Shuffle size={18}/>Mix</button>:
            <button ref={fashion} className="kit-glass kit-collection" aria-label="Outfits anprobieren" disabled={syncing} onClick={()=>outfit(0)}><Sparkles size={18}/>Sets</button>}
        </header>
        {fitting&&<div className="kit-sets" role="group" aria-label="Outfits">
          {collection.map(({name,outfit:set},id)=><button key={name} aria-label={name} aria-pressed={!comparing&&fitting.index===id}
            style={{'--cloth':choices.fabric[set.fabric],'--trim':choices.accent[set.accent]} as CSSProperties}
            onClick={()=>outfit(id)}><Shirt aria-hidden size={30} fill={choices.fabric[set.fabric]} color={choices.accent[set.accent]}/><span aria-hidden>{'0'+(id+1)}</span></button>)}
        </div>}
        <div ref={categories} className="kit-options" role="group" aria-label="Kategorien">
          {sections.map(({title,icon:Icon,fields})=><button key={title} aria-pressed={fields.includes(field)}
            onClick={()=>openPart(fields[0])}>
            <Icon aria-hidden/><span>{title}</span>
          </button>)}
        </div>
        <Studio faceTool={faceTool} hairTool={!styling&&(field==='hair'||field==='tint')} covered={covered} ref={studio} onAvailable={enable} onTeamLoading={setTeamLoading} userId={userId} look={present} frame={frame} uncovered={inspectFace&&!showOptics}/>
        {inspectFace&&<button type="button" className="kit-fit kit-optics" aria-label="Brille in der Vorschau"
          aria-pressed={showOptics} onClick={()=>setOptics(!showOptics)}>
          <Glasses size={18} aria-hidden/>Brille<span className="kit-switch" aria-hidden/>
        </button>}
        {!styling&&frame==='shoes'&&canTurn&&<button className="kit-fit" aria-label="Am Runner – Ganzkörperansicht" onClick={()=>zoom(false)}>
          <PersonStanding size={19}/> Am Runner
        </button>}
        <div className="kit-gallery">
          {styling&&<div className="kit-views" role="group" aria-label="Kamera">
            {views.map(([id,label,Icon])=><button key={id} type="button" aria-label={'Ansicht '+label}
              aria-pressed={view===id} onClick={()=>viewFrom(id)}>
              <Icon aria-hidden/><span>{label}</span>
            </button>)}
          </div>}
          {canPose&&canTurn&&<button className="kit-glass kit-pose" type="button" aria-label="Begrüßungspose"
            aria-pressed={posing} onClick={()=>pose(value=>!value)}><Hand size={18} aria-hidden/>Pose</button>}
          {field!=='build'&&!(frame==='shoes'&&canTurn)&&<button className="kit-glass kit-zoom" aria-label={detail?'Ganzkörperansicht':'Nahaufnahme'}
            onClick={()=>zoom(!detail)}>{detail?<ZoomOut/>:<ZoomIn/>}</button>}
          <div className="kit-sample-window" data-shirts={field==='top'&&!styling||undefined}>
            <div ref={strip} className="kit-samples" data-section={field} role="group" aria-label={labels[field]}>
              {options.map((id,i)=>{
                const value=choices[field][id],active=selected===i;
                return <button key={value} aria-pressed={active} onClick={()=>pick(i)}
                  className={swatch?'kit-colour':field==='face'?'kit-piece kit-face':'kit-piece'} aria-label={swatch?.[id]??value}>
                  {swatch?<span aria-hidden style={{backgroundColor:value}}/>:
                    <span aria-hidden>{samples[i]?<img src={samples[i]} alt=""/>:<i className="kit-index">{String(i+1).padStart(2,'0')}</i>}
                      {field==='face'&&<b>{value}</b>}</span>}
                  {active&&<Check size={16} aria-hidden/>}
                </button>;
              })}
            </div>
          </div>
          {canTurn?<button className="kit-glass kit-spin" type="button" onClick={()=>studio.current?.rotate()}
            aria-label="Runner um 45 Grad drehen"><Rotate3D aria-hidden size={19}/>360°</button>:<span className="kit-static" aria-hidden>&nbsp;</span>}
        </div>
        {fitting?<div className="kit-selector kit-outfit">
          <div className="kit-current">
            <button aria-label="Voriges Outfit" onClick={()=>outfit(fitting.index<0?-1:fitting.index-1)}><ChevronLeft/></button>
            <strong aria-live="polite">{comparing?'Mein Look':collection[fitting.index]?.name??(fitting.newRunner?'Neuer Runner':'Street Mix')}
              <small>{view==='body'?choices.top[present.top]+' · '+choices.legs[present.legs]:choices[view][present[view]]}</small>
            </strong>
            <button aria-label="Nächstes Outfit" onClick={()=>outfit(fitting.index+1)}><ChevronRight/></button>
          </div>
        </div>:<div className="kit-selector">
          <div role="group" aria-label="Kategorie" className="kit-tabs">
            {section.fields.length>1 ? section.fields.map(key=><button key={key} aria-pressed={key===field}
              onClick={()=>openPart(key)}>{labels[key]}</button>) : <span>{labels[field]} · {look[field]+1}/{options.length}</span>}
          </div>
          <div className="kit-current">
            <button aria-label="Vorige Variante" onClick={()=>pick(Math.max(0,selected)-1)}><ChevronLeft/></button>
            <strong aria-live="polite">
              {swatch?.[look[field]]??choices[field][look[field]]}
              {(field==='face'||field==='hair')&&<small className="kit-choice-number">
                {selected<0?'Bisheriger Look':(selected+1)+' / '+options.length}
              </small>}
            </strong>
            <button aria-label="Nächste Variante" onClick={()=>pick(selected+1)}><ChevronRight/></button>
          </div>
        </div>}
      </section>
      <div className="kit-actions" onClickCapture={guard}>
        {fitting?<><button className="kit-glass kit-cancel" onClick={()=>finish()}>Zurück</button>
          <button className="aero-cta" disabled={comparing||parts.every(([key])=>present[key]===look[key])}
            onClick={()=>finish(true)}>{fitting.newRunner?'Runner übernehmen':'Set übernehmen'}<Check size={20}/></button>
        </>:<><button className="kit-glass" disabled={!history.length} onClick={undo} aria-label="Änderung rückgängig machen"><Undo2/></button>
        <Looks cover={cover} shuffle={()=>randomize(true)} userId={userId} look={look} thumbnail={()=>studio.current?.thumbnail()} apply={(next,id)=>{
          update(next);
          const coach=id==='Zak'||id==='Zoe';
          if(coach){
            openPart('build');
            pose(true);
          }else if(id==='team')openPart('accent');
          zoom(false);
          studio.current?.center(coach?'welcome':'body');
          const title=id==='team'?'Team-Look':typeof id==='number'?'Look '+id:id;
          notify({kind:'preview',text:title+' · Vorschau'});
        }}/>
        <button className="aero-cta" disabled={teamLoading} aria-busy={teamLoading} onClick={()=>save()}>
          Look speichern <Check strokeWidth={3} size={22}/>
        </button>
        {cityMode?<Link className="kit-glass" to="/profile" aria-label="Demo-Profil"><ArrowLeft/></Link>:userId&&service?<button className="kit-glass" aria-haspopup="dialog" aria-label={'Privates Outfit im '+service.target} onClick={()=>{
          report('');backup.current?.showModal();cover(true);
        }}><Cloud size={21}/></button>:<Link className="kit-glass" to="/coach" aria-label="Training mit Zak und Zoe"><GraduationCap/></Link>}</>}
      </div>
      <p role="status" data-notice={status}>
        {NoticeIcon&&<NoticeIcon size={16} aria-hidden/>}
        <span>{statusText}</span>
      </p>
      {conflict&&<dialog ref={replace} className="run-backup aero-glass" aria-labelledby="kit-replace-title"
        aria-describedby="kit-replace-note" onClose={()=>{ask(undefined);cover(false)}}>
        <h2 id="kit-replace-title" className="aero-title">Look ersetzen?</h2>
        <p id="kit-replace-note">{baseline.current===undefined?'Dein bisheriger Look war nicht lesbar.':'Der gespeicherte Look hat sich geändert.'} Möchtest du ihn auf diesem Gerät durch deinen Entwurf ersetzen?</p>
        <div>
          <button type="button" onClick={()=>replace.current?.close()}>Abbrechen</button>
          <button type="button" className="kit-backup-save" onClick={()=>save(conflict)}>Look ersetzen</button>
        </div>
      </dialog>}
      {userId&&service&&!cityMode&&<dialog ref={backup} onCancel={()=>pending.current?.abort()}
        onClose={()=>{if(!backup.current?.open){pending.current?.abort();cover(false)}}} className="run-backup aero-glass" aria-label="Outfit sichern">
        <button className="kit-glass" aria-label="Sicherung schließen" onClick={()=>{pending.current?.abort();backup.current?.close()}}><X/></button>
        <h2 className="aero-title">Privates Outfit</h2>
        <p>Übertrage nur Outfit und Gesichtsoptionen auf ein anderes Gerät. {service.description}</p>
        <div aria-busy={syncing} onKeyDown={event=>{if(event.key==='Enter'&&event.repeat)event.preventDefault()}}>
          <button aria-disabled={syncing} className="kit-backup-save" onClick={()=>account('save')}>Look sichern</button>
          <button aria-disabled={syncing} onClick={()=>account('load')}>Vorschau laden</button>
          <button aria-disabled={syncing} className="kit-backup-clear" onClick={()=>account('clear')}>Sicherung löschen</button>
        </div>
        <p role="status">{backupNotice||(syncing?'Vorherige Anfrage läuft noch.':'')}</p>
        <Link to="/coach">Training mit Zak &amp; Zoe <ChevronRight size={17}/></Link>
      </dialog>}
    </div>
  </main>;
}
