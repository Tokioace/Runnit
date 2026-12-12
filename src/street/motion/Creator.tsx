import { useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Save, Shuffle, ZoomIn, ZoomOut } from 'lucide-react';
import { Link } from 'react-router-dom';
import { choices, getLook, saveLook, type Identity, type Look } from './settings';
import { api } from '../api';
import Runner from './Runner';
import './motion.css';

const parts: [keyof Look, string][] = [
  ['face', 'Gesicht'], ['skin','Hautton'], ['hair','Frisur'], ['tint','Haarfarbe'], ['build','Körperbau'],
  ['top','Oberteil'], ['legs','Hose'], ['shoes','Schuhe'], ['accessory','Accessoires'], ['accent','Akzente'], ['fabric','Stofffarbe'],
];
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
  const [look, set] = useState(() => getLook(userId));
  const [field, select] = useState<keyof Look>('top');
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
  const [portrait, zoom] = useState(false);
  const index = parts.findIndex(([key]) => key === field);
  function openPart(partIndex: number) {
    const [key] = parts[(partIndex + parts.length) % parts.length];
    select(key);
    zoom(['hair','tint','face','skin','accessory'].includes(key));
  }
  function update(next: Look) { set(next); notify(''); }
  function randomize() {
    const next = { ...look };
    for (const [k] of parts) next[k] = Math.floor(Math.random() * choices[k].length);
    update(next);
  }
  return <main className="aero-page run-kit">
    <div className="aero-wrap">
      <header>
        <Link aria-label="Zurück zum Profil" to="/profile"><ArrowLeft /></Link>
        <h1>Runner Creator</h1>
        <button aria-label="Zufälliger Look" onClick={randomize}><Shuffle /></button>
      </header>
      <section className="run-kit-stage aero-glass" aria-label="Vorschau">
        <Runner look={look} portrait={portrait}/>
        <button aria-label={portrait ? 'Ganzkörperansicht' : 'Nahaufnahme'} onClick={() => zoom(!portrait)}>
          {portrait ? <ZoomOut/> : <ZoomIn/>}
        </button>
      </section>
      <section aria-label="Anpassen" className="aero-glass">
        <div className="run-kit-parts">
          <button aria-label="Vorige Kategorie" onClick={() => openPart(index - 1)}><ChevronLeft/></button>
          <label>
            <select aria-label="Kategorie" value={index} onChange={e => openPart(Number(e.currentTarget.value))}>
              {parts.map(([key,label], i) => <option key={key} value={i}>{label}</option>)}
            </select>
            <ChevronDown size={18} aria-hidden/>
          </label>
          <button aria-label="Nächste Kategorie" onClick={() => openPart(index + 1)}><ChevronRight/></button>
        </div>
        <div className="run-kit-choices" role="group" aria-label={parts[index][1]}>
          {choices[field].map((value, i) => <button key={value} aria-pressed={look[field] === i} onClick={() => update({...look, [field]:i})}
            aria-label={colors[field]?.[i] ?? value}>
            {value.startsWith('#') ? <span style={{background:value}}/> : value}
          </button>)}
        </div>
      </section>
      <button className="aero-cta" onClick={() => notify(saveLook(userId, look) ? 'Auf diesem Gerät gespeichert.' : 'Speichern nicht möglich. Prüfe deinen Browserspeicher.')}>
        <Save size={20}/> Look speichern
      </button>
      <p role="status">{message || 'Nur auf diesem Gerät. Dein Look ändert keine Rennwerte.'}</p>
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
