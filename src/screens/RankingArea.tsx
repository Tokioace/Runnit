import {useEffect, useId, useRef, useState, type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft, Building2, CheckCircle2, ChevronDown, ChevronRight, Flag, Globe2, MapPin, LocateFixed, History, Search, X} from 'lucide-react';
import {createPhotonGeocoder, type RegionHit} from '../lib/rankingGeocoder.ts';
import {locateArea} from '../lib/areaLocation.ts';
import type {Area} from '../lib/rankingVisit.ts';
import type {RankingScope} from '../lib/leaderboardRegion.ts';
import type {SprintRegion} from '../db/sprintPages.ts';
import '../styles/rankingArea.css';

export const world:Area={scope:'global'};
const kinds={global:'Global',country:'Land',city:'Stadt'};
const icons={global:Globe2,country:Flag,city:Building2};

export function areaFilter(area:Area):SprintRegion|undefined{
  if(area.scope==='global')return;
  return {p_scope:area.scope,p_country:area.place.countryCode,p_city:area.scope==='city'?area.place.cityId:null};
}
export function label(area:Area){
  return area.scope==='city'?area.place.cityName:area.scope==='country'?area.place.countryName:'Global';
}

export function AreaButton({area,distance,open}:{area:Area;distance:number;open:()=>void}){
  const Icon=icons[area.scope];
  return <button type="button" className="ranking-area" aria-haspopup="dialog" onClick={open}
    aria-label={'Rangliste wechseln, '+label(area)+' · '+distance+' m'}>
    <Icon size={18} aria-hidden/><bdi>{label(area)}</bdi><ChevronDown size={18} aria-hidden/>
  </button>;
}

type SearchKind='city'|'country';
type Props={area:Area;recent:Area[];distance:number;close:()=>void;choose:(area:Area)=>void};

// Only use location after a deliberate tap. A temporary view never writes
// profile membership, navigation history, coordinates or local preferences.
export function AreaPicker({area,recent,distance,close,choose}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const title=useId();
  const [kind,search]=useState<SearchKind>();
  const [geocoder]=useState(()=>createPhotonGeocoder());
  useEffect(()=>{
    const panel=dialog.current!;
    panel.showModal();
    return ()=>panel.close();
  },[]);
  const place=area.place;
  const gps=useRef<AbortController>();
  const [locating,setLocating]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>()=>gps.current?.abort(),[]);
  const locate=async()=>{
    if(gps.current)return;
    const controller=gps.current=new AbortController();
    setError('');setLocating(true);
    try{
      const hit=await locateArea(createPhotonGeocoder(),controller.signal);
      if(controller.signal.aborted)return;
      const local=hit?.region;
      if(local?.cityId&&local.cityName)choose({scope:'city',place:{...local,cityId:local.cityId,cityName:local.cityName}});
      else setError('Keine Stadt erkannt. Du kannst sie unter „Stadt“ suchen.');
    }catch{
      if(!controller.signal.aborted)setError('Kein Standort verfügbar. Wähle „Stadt“ für die Suche.');
    }finally{
      if(gps.current===controller){gps.current=undefined;setLocating(false);}
    }
  };
  const change=(scope:SearchKind)=>{
    gps.current?.abort();gps.current=undefined;
    setError('');setLocating(false);search(scope);
  };
  const pick=(scope:RankingScope)=>{
    if(scope==='global')return choose({scope,place});
    if(place && scope==='country')return choose({scope,place});
    if(place?.cityId && place.cityName && scope==='city')return choose({scope,place:{...place,cityId:place.cityId,cityName:place.cityName}});
    change(scope);
  };
  return createPortal(<dialog className="ranking-picker" ref={dialog} aria-labelledby={title}
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <div className="ranking-sheet">
      <header>
        {kind && <button className="area-round" type="button" aria-label="Zurück" onClick={()=>search(undefined)}><ArrowLeft/></button>}
        <div><small>{distance} m · Alle Zeiten</small>
          <h2 id={title}>{kind==='city'?'Stadt suchen':kind==='country'?'Land suchen':'Rangliste wählen'}</h2></div>
        <button className="area-round" type="button" aria-label="Schließen" onClick={close}><X/></button>
      </header>
      {kind ? <PlaceSearch kind={kind} geocoder={geocoder} choose={choose} recent={recent}/> :
        <>
          {(['global','country','city'] as const).map(scope=>{
            const Icon=icons[scope],selected=scope===area.scope;
            const name=scope==='global'?'Weltweit':scope==='country'?place?.countryName:place?.cityName;
            return <button key={scope} type="button" className="area-choice" aria-pressed={selected}
              onClick={()=>pick(scope)}>
              <Icon size={27} aria-hidden/>
              <span><strong>{kinds[scope]}</strong><bdi>{name || kinds[scope]+' suchen'}</bdi></span>
              {selected?<CheckCircle2 size={24} aria-hidden/>:<ChevronRight size={24} aria-hidden/>}
            </button>;
          })}
          {place && <div className="area-change">
            <button type="button" onClick={()=>change('country')}>Land ändern</button>
            {place.cityId && <button type="button" onClick={()=>change('city')}>Stadt ändern</button>}
          </div>}
          <button type="button" className="area-near" onClick={locate} aria-describedby={title+'-notice'} disabled={locating}>
            <span><LocateFixed aria-hidden size={29}/></span>
            <strong>{locating?'Suche deine Stadt …':'Meine Stadt erkennen'}</strong>
          </button>
          {error && <p role="status">{error}</p>}
          <p id={title+'-notice'}>Nur beim Antippen geht dein gerundeter Standort an Photon. Dein Profil bleibt gleich.<br/>© OpenStreetMap-Mitwirkende</p>
        </>}
    </div>
  </dialog>,document.body);
}

function PlaceSearch({kind,geocoder,choose,recent}:{recent:Area[];kind:SearchKind;geocoder:ReturnType<typeof createPhotonGeocoder>;choose:Props['choose']}){
  const [input,setInput]=useState('');
  const [results,setResults]=useState<RegionHit[]>([]);
  const [status,setStatus]=useState('');
  const request=useRef<AbortController>();
  const field=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    field.current?.focus();
    return ()=>request.current?.abort();
  },[]);
  const submit=async(e:FormEvent)=>{
    e.preventDefault();
    if(input.trim().length<2||request.current)return;
    const controller=request.current=new AbortController();
    setResults([]);setStatus('Suche läuft …');
    try{
      const hits=await geocoder.search(input,undefined,controller.signal,kind);
      if(controller.signal.aborted)return;
      setResults(hits);
      setStatus(hits.length?'':'Kein Treffer. Prüfe die Schreibweise.');
    }catch{
      if(!controller.signal.aborted)setStatus('Suche nicht verfügbar. Versuche es gleich noch einmal.');
    }finally{
      if(request.current===controller)request.current=undefined;
    }
  };
  return <>
    <form onSubmit={submit}>
      <input type="search" aria-label={kinds[kind]+' suchen'} placeholder={kind==='city'?'Stadt oder Ort':'Land'}
        ref={field} autoComplete="off" maxLength={100} value={input} onChange={event=>{
          request.current?.abort();request.current=undefined;
          setInput(event.target.value);setResults([]);setStatus('');
        }}/>
      <button type="submit" disabled={input.trim().length<2||!!request.current}><Search size={18} aria-hidden/>Suchen</button>
    </form>
    {!input && recent.filter(item=>item.scope===kind).map(item=>
      <button key={JSON.stringify(areaFilter(item))} type="button" className="area-choice" onClick={()=>choose(item)}>
        <History aria-hidden size={20}/><span><strong><bdi>{label(item)}</bdi></strong>
          <bdi>{item.scope==='city'?item.place.countryName+' · ':''}Zuletzt angesehen</bdi></span>
        <ChevronRight size={22} aria-hidden/>
      </button>)}
    {status && <p role="status">{status}</p>}
    {results.map(({region,context})=><button type="button" key={region.cityId??region.countryCode} className="area-choice" onClick={()=>{
      if(kind==='country')choose({scope:kind,place:region});
      else if(region.cityId&&region.cityName)choose({scope:kind,place:{...region,cityId:region.cityId,cityName:region.cityName}});
    }}>
      <MapPin size={22} aria-hidden/><span><strong><bdi>{region.cityName||region.countryName}</bdi></strong>
        <bdi>{[region.cityName&&region.countryName,context].filter(Boolean).join(' · ')}</bdi></span>
      <ChevronRight size={22} aria-hidden/>
    </button>)}
    <p>Suchtext an Photon · © OpenStreetMap-Mitwirkende</p>
  </>;
}
