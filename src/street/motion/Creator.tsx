import { useState } from 'react';
import { ArrowLeft, ChevronRight, Save, Shuffle, ZoomIn, ZoomOut } from 'lucide-react';
import { Link } from 'react-router-dom';
import { choices, getLook, saveLook, type Identity, type Look } from './settings';
import Runner from './Runner';
import './motion.css';

const parts: [keyof Look, string][] = [
  ['face', 'Gesicht'], ['skin','Hautton'], ['hair','Frisur'], ['tint','Haarfarbe'], ['build','Körperbau'],
  ['top','Oberteil'], ['legs','Hose'], ['shoes','Schuhe'], ['accessory','Accessoires'], ['accent','Akzente'], ['fabric','Stofffarbe'],
];
export default function Creator({ userId }: Identity) {
  const [look, set] = useState(() => getLook(userId));
  const [field, select] = useState<keyof Look>('top');
  const [message, notify] = useState('');
  const [portrait, zoom] = useState(false);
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
          {parts.map(([k,label]) => <button key={k} aria-pressed={field === k} onClick={e => {
            select(k); zoom(['hair','tint','face','skin','accessory'].includes(k));
            e.currentTarget.scrollIntoView({inline:'center', block:'nearest'});
          }}>{label}</button>)}
        </div>
        <div className="run-kit-choices">
          {choices[field].map((value, i) => <button key={value} aria-pressed={look[field] === i} onClick={() => update({...look, [field]:i})}
            aria-label={value.startsWith('#') ? parts.find(([key]) => key === field)?.[1] + ' ' + (i + 1) : value}>
            {value.startsWith('#') ? <span style={{background:value}}/> : value}
          </button>)}
        </div>
      </section>
      <button className="aero-cta" onClick={() => notify(saveLook(userId, look) ? 'Auf diesem Gerät gespeichert.' : 'Speichern nicht möglich. Prüfe deinen Browserspeicher.')}>
        <Save size={20}/> Look speichern
      </button>
      <p role="status">{message || 'Nur auf diesem Gerät. Dein Look ändert keine Rennwerte.'}</p>
      <Link to="/coach">Training mit Zak & Zoe <ChevronRight size={17}/></Link>
    </div>
  </main>;
}
