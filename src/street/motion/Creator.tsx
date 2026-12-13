import { useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Glasses, Palette, PersonStanding, Scissors,
  Rotate3D, Shirt, Shuffle, Smile, Undo2, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { choices, getLook, saveLook, type Identity, type Look } from './settings';
import { api } from '../api';
import {type Frame} from './Runner';
import './motion.css';
import './creator.css';
import Studio, {type Capture} from './studio/Studio';

const parts: [keyof Look, string][] = [
  ['face', 'Gesicht'], ['skin','Hautton'], ['hair','Frisur'], ['tint','Haarfarbe'], ['build','Körperbau'],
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
  face:'portrait', skin:'portrait', hair:'portrait', tint:'portrait', build:'body', top:'top',
  legs:'legs', shoes:'shoes', accessory:'portrait', accent:'top', fabric:'top',
};
const labels = Object.fromEntries(parts) as Record<Option,string>;
const colors: Partial<Record<keyof Look, string[]>> = {
  skin: ['Hell', 'Goldbraun', 'Kupfer', 'Braun', 'Dunkelbraun', 'Tiefbraun'],
  tint: ['Schwarz', 'Braun', 'Blond', 'Silber', 'Petrol', 'Rot'],
  accent: ['Lime', 'Cyan', 'Orange', 'Pink', 'Weiß', 'Lavendel'],
  fabric: ['Marineblau', 'Eisweiß', 'Blau', 'Anthrazit', 'Bordeaux', 'Smaragd'],
};
export default function Creator({ userId }: Identity) {
  return <Editor key={userId} userId={userId}/>;
}
function Editor({ userId }: Identity) {
  const studio=useRef<Capture>(null);
  const [canTurn,enable]=useState(false);
  const [look, set] = useState(() => getLook(userId));
  const [field, select] = useState<keyof Look>('top');
  const [history,remember] = useState<Look[]>([]);
  const [message, notify] = useState('');
  const [syncing,lock]=useState(false);
  async function account(action:'save'|'load'|'clear'){
    if(!userId||syncing)return;
    if(action==='clear'&&!confirm('Gesicherten Look aus dem Testkonto entfernen? Dein Look auf diesem Gerät bleibt erhalten.'))return;
    lock(true);
    try{
      const answer=await api('outfit.'+action,action==='save'?{look}:{});
      if(action==='load'){
        if(!answer){notify('Noch kein Look im Testkonto.');return}
        update(answer);
        notify('Vorschau aus dem Konto geladen. Mit „Look speichern“ auf diesem Gerät übernehmen.');
      }else notify(action==='save'?'Privat im Testkonto gesichert.':'Sicherung entfernt.');
    }catch{notify('Konto nicht erreichbar. Dein lokaler Look bleibt erhalten.')}
    finally{lock(false)}
  }
  const [detail, zoom] = useState(false);
  const section = sections.find(item=>item.fields.includes(field))!;
  const options = choices[field];
  const frame = detail ? closeup[field] : 'body';
  const swatch = colors[field];
  function openPart(key: Option) {
    select(key);
    zoom(closeup[key]==='portrait'||key==='shoes');
  }
  function update(next: Look) {
    remember(old=>[...old.slice(-19), look]);
    set(next);
    notify('');
  }
  function undo() {
    if(!history.length)return;
    set(history[history.length-1]);
    remember(history.slice(0,-1));
    notify('');
  }
  function pick(index:number){
    const value=(index+options.length)%options.length;
    if(look[field] !== value) update({...look,[field]:value});
  }
  function randomize() {
    const next = { ...look };
    for (const [k] of parts) next[k] = Math.floor(Math.random() * choices[k].length);
    update(next);
    zoom(false);
  }
  return <main className="aero-page run-kit run-atelier">
    <div className="aero-wrap">
      <section className="kit-studio" aria-label="Vorschau">
        <header>
          <Link className="kit-glass" aria-label="Zurück zum Profil" to="/profile"><ArrowLeft /></Link>
          <h1>Runner Creator</h1>
          <button className="kit-glass" aria-label="Zufälliger Look" onClick={randomize}><Shuffle /></button>
        </header>
        <div className="kit-options" role="group" aria-label="Kategorien">
          {sections.map(({title,icon:Icon,fields})=><button key={title} aria-pressed={fields.includes(field)}
            onClick={()=>openPart(fields[0])}>
            <Icon aria-hidden/><span>{title}</span>
          </button>)}
        </div>
        <Studio ref={studio} onAvailable={enable} userId={userId} look={look} frame={frame}/>
        <div className="kit-gallery">
          {field!=='build'&&<button className="kit-glass kit-zoom" aria-label={detail?'Ganzkörperansicht':'Nahaufnahme'}
            onClick={()=>zoom(!detail)}>{detail?<ZoomOut/>:<ZoomIn/>}</button>}
          <div className="kit-samples" role="group" aria-label={labels[field]}>
            {options.map((value,i)=>{
              const active=look[field]===i;
              return <button key={value} aria-pressed={active} onClick={()=>pick(i)}
                className={swatch?'kit-colour':'kit-piece'} aria-label={swatch?.[i]??value}>
                {swatch?<span aria-hidden style={{backgroundColor:value}}/>:
                  <span aria-hidden><img src={`/street/kit/${field}-${i}.webp`} alt=""/></span>}
                {active&&<Check size={16} aria-hidden/>}
              </button>;
            })}
          </div>
          {canTurn?<button className="kit-glass kit-spin" type="button" onClick={()=>studio.current?.rotate()}
            aria-label="Runner um 45 Grad drehen"><Rotate3D aria-hidden size={19}/>360°</button>:<span className="kit-static">2D</span>}
        </div>
        <div className="kit-selector">
          <div role="group" aria-label="Kategorie" className="kit-tabs">
            {section.fields.length>1 ? section.fields.map(key=><button key={key} aria-pressed={key===field}
              onClick={()=>openPart(key)}>{labels[key]}</button>) : <span>{labels[field]}</span>}
          </div>
          <div className="kit-current">
            <button aria-label="Vorige Variante" onClick={()=>pick(look[field]-1)}><ChevronLeft/></button>
            <strong aria-live="polite">{swatch?.[look[field]]??options[look[field]]}</strong>
            <button aria-label="Nächste Variante" onClick={()=>pick(look[field]+1)}><ChevronRight/></button>
          </div>
        </div>
      </section>
      <div className="kit-actions">
        <button className="kit-glass" disabled={!history.length} onClick={undo} aria-label="Änderung rückgängig machen"><Undo2/></button>
        <button className="aero-cta" onClick={() => {
          if(!saveLook(userId,look)){notify('Speichern nicht möglich. Prüfe deinen Browserspeicher.');return;}
          studio.current?.remember();
          notify('Auf diesem Gerät gespeichert.');
        }}>
          Look speichern <Check strokeWidth={3} size={22}/>
        </button>
      </div>
      <p role="status">{message || 'Nur auf diesem Gerät · Keine Änderung der Rennwerte'}</p>
      {userId&&<details className="run-backup aero-glass">
        <summary>Privates Outfit im Testkonto</summary>
        <p>Übertrage nur die Outfit- und Gesichtsoptionen auf ein anderes Gerät. Die Sicherung gilt bis zum Neustart des Testservers.</p>
        <div><button disabled={syncing} onClick={()=>account('save')}>Look sichern</button>
        <button disabled={syncing} onClick={()=>account('load')}>Vorschau laden</button>
        <button disabled={syncing} onClick={()=>account('clear')}>Sicherung löschen</button></div>
      </details>}
      <Link to="/coach">Training mit Zak & Zoe <ChevronRight size={17}/></Link>
    </div>
  </main>;
}
