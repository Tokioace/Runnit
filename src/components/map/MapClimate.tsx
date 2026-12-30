import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {CloudSun,Cloud,CloudRain,CloudFog,CloudLightning,CloudSnow,Sun,Moon} from 'lucide-react';
import type {Map as GLMap} from 'maplibre-gl';
import {readPref,writePref} from '../../street/motion/settings';
import {mapNight,solarPosition} from '../../lib/mapSolar';
import {mapMoon} from '../../lib/mapMoon';
import {forgetWeather,watchForecast,type Forecast} from '../../lib/mapForecast';
import MapWeatherSky from './MapWeatherSky';
import MapFirmament from './MapFirmament';
import {startAirTraffic} from '../../lib/mapAirTraffic';
import {attachTerrain} from '../../lib/mapTerrain';
import {watchMapDetails,type DetailStatus} from '../../lib/mapDetailWatch';
import './mapClimate.css';

const preference='localWeather-v1';
const terrainPref='localTerrain-v1';
const detailPref='localMapDetails-v1';
const detailText={loading:'Details werden geladen …',overview:'Für Details näher heranzoomen.',
  unavailable:'Details gerade nicht verfügbar. Die Grundkarte bleibt nutzbar.',
  ready:'Kartierte Details sind eingeblendet.',empty:'Keine zusätzlichen Einträge für diesen Ausschnitt.'};
const conditions={clear:'Klar',clouds:'Wolkig',overcast:'Bedeckt',fog:'Nebel',drizzle:'Nieselregen',
  rain:'Regen',snow:'Schnee',storm:'Gewitter'};
const icons={clear:Sun,clouds:CloudSun,overcast:Cloud,fog:CloudFog,drizzle:CloudRain,rain:CloudRain,snow:CloudSnow,storm:CloudLightning};
const messages={overview:'Für Wetter näher heranzoomen',loading:'Wetter wird geladen …',unavailable:'Wetter gerade nicht verfügbar'};
type Props={map:GLMap;userId:string;course?:boolean;obscured?:boolean;session?:AbortSignal};

// The celestial bodies share the map's narrow decorative horizon. Height
// and phase are astronomical. Screen x is a composition choice, not a compass.
function light(map:GLMap){
  const {lat,lng}=map.getCenter();
  const now=Date.now();
  return {night:mapNight(map),sun:solarPosition(lat,lng,now),moon:mapMoon(lat,lng,now),
    visible:map.getPitch()>58 && map.getZoom()>14,opacity:Math.min(1,(map.getPitch()-58)/10,map.getZoom()-14)};
}
function Horizon({sky}:{sky:ReturnType<typeof light>}){
  const {sun,moon}=sky;
  if(!sky.visible)return null;
  if(sun.altitude>=-.83){
    const progress=Math.min(1,(sun.altitude+.83)/12);
    return <span aria-hidden className="map-sun" data-phase={progress===1?'day':sun.rising?'rise':'set'}
      style={{opacity:sky.opacity*Math.min(1,progress*10),left:(50+(sun.rising?-7:7)*(1-progress))+'%',
        top:'calc(var(--runnit-map-tools-top) + '+(50-progress*31)+'px)'}}/>;
  }
  if(sun.altitude>=-3||moon.altitude<=0||moon.illumination<.005)return null;
  const edge=1-2*moon.illumination;
  const cut=Math.abs(edge)<.0001?'L0 -10':'A'+Math.abs(edge*10)+' 10 0 0 '+(edge<0?1:0)+' 0 -10';
  return <svg className="map-moon" aria-hidden viewBox="-11 -11 22 22" data-phase={moon.waxing?'waxing':'waning'}
    style={{opacity:sky.opacity*Math.min(1,moon.altitude/3,(-sun.altitude-3)/4),
      top:'calc(var(--runnit-map-tools-top) + '+(41-Math.min(27,moon.altitude*.72))+'px)',
      transform:'translate(-50%,-50%) rotate('+moon.angle+'deg)'}}>
    <circle r="10" fill="#193565"/>
    <path d={'M0 -10A10 10 0 0 1 0 10'+cut+'Z'} fill="#eaffff"/>
  </svg>;
}

export default function MapClimate({map,userId,course,obscured,session}:Props){
  const permitted=()=>!session?.aborted&&readPref(userId,preference)==='on';
  const [enabled,setEnabled]=useState(permitted);
  const [relief,setRelief]=useState(()=>!session?.aborted&&readPref(userId,terrainPref)==='on');
  const [missing,setMissing]=useState(false);
  const [details,setDetails]=useState(()=>!session?.aborted&&readPref(userId,detailPref)==='on');
  const [detailStatus,setDetailStatus]=useState<DetailStatus>('loading');
  const [forecast,setForecast]=useState<Forecast>('loading');
  const [sky,setSky]=useState(()=>light(map));
  const [error,warn]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const data=enabled&&typeof forecast==='object'?forecast:undefined;
  const clear=!enabled||data?.kind==='clear';
  useLayoutEffect(()=>{
    const sync=()=>{
      setEnabled(permitted());
      setRelief(!session?.aborted&&readPref(userId,terrainPref)==='on');
      setDetails(!session?.aborted&&readPref(userId,detailPref)==='on');
    };
    sync();
    window.addEventListener('storage',sync);
    session?.addEventListener('abort',sync);
    return ()=>{
      window.removeEventListener('storage',sync);
      session?.removeEventListener('abort',sync);
    };
  },[userId,session]);
  useEffect(()=>startAirTraffic(map),[map]);
  useLayoutEffect(()=>{
    const allowed=()=>!session?.aborted&&readPref(userId,detailPref)==='on';
    if(!details||!allowed())return;
    const release=watchMapDetails(map,allowed,setDetailStatus);
    session?.addEventListener('abort',release,{once:true});
    return ()=>{session?.removeEventListener('abort',release);release()};
  },[details,map,userId,session]);
  useLayoutEffect(()=>{
    setMissing(false);
    if(relief&&!session?.aborted&&readPref(userId,terrainPref)==='on'){
      const release=attachTerrain(map,()=>setMissing(true));
      session?.addEventListener('abort',release,{once:true});
      return ()=>{session?.removeEventListener('abort',release);release()};
    }
  },[relief,session,userId,map]);
  useEffect(()=>{
    if(enabled)return watchForecast(map,userId,setForecast,permitted);
    setForecast('loading');
  },[map,userId,session,enabled]);
  useLayoutEffect(()=>{
    const surface=map.getCanvasContainer();
    // Refresh the moon even at midnight, when the palette is constant.
    const update=()=>{if(!document.hidden)setSky(light(map))};
    const timer=window.setInterval(update,30_000);
    update();
    map.on('moveend',update);
    document.addEventListener('visibilitychange',update);
    document.addEventListener('resume',update);
    surface.addEventListener('runnit:twilight',update);
    return ()=>{
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',update);
      document.removeEventListener('resume',update);
      surface.removeEventListener('runnit:twilight',update);
      map.off('moveend',update);
    };
  },[map]);
  useLayoutEffect(()=>{
    const style=map.getCanvasContainer().style;
    if(!clear)style.setProperty('--visible-dusk','0');
    return ()=>{style.removeProperty('--visible-dusk')};
  },[map,clear]);
  function toggle(){
    if(!writePref(userId,preference,enabled?'off':'on')){warn(true);return}
    if(enabled)forgetWeather();
    setEnabled(!enabled);
    warn(false);
    dialog.current?.close();
  }
  function toggleRelief(){
    if(!writePref(userId,terrainPref,relief?'off':'on')){warn(true);return}
    setRelief(!relief);
    warn(false);
    dialog.current?.close();
  }
  function toggleDetails(){
    if(!writePref(userId,detailPref,details?'off':'on')){warn(true);return}
    setDetails(!details);
    warn(false);
    dialog.current?.close();
  }
  const status=data?conditions[data.kind]+' · '+Math.round(data.temperature)+' °C':
    typeof forecast==='string'?messages[forecast]:'Wetter';
  const Icon=data?data.kind==='clear'&&sky.night>.5?Moon:icons[data.kind]:CloudSun;
  return <>
    {!course && sky.visible && !obscured &&
      <MapFirmament night={sky.night} altitude={sky.sun.altitude} opacity={sky.opacity} clear={clear} storm={data?.kind==='storm'}/>}
    {!course && clear && !obscured && <Horizon sky={sky}/>}
    {data && <MapWeatherSky quiet={course||obscured} kind={data.kind} night={sky.night} wind={data.wind}/>}
    {course && (data||relief) && <span className="rt-weather-source">{data&&'Wetter · Open-Meteo'}{data&&relief&&' · '}
      {relief&&(missing?'Relief fehlt':<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen Terrain</a>)}</span>}
    {!course && !obscured && <>
      <button type="button" className="map-weather-switch" aria-label={enabled?'Wetter und Gelände · '+status:'Wetter und Gelände'}
        aria-haspopup="dialog" onClick={()=>{dialog.current?.showModal();dialog.current?.scrollTo(0,0)}}>
        <Icon size={20} aria-hidden/>
        {enabled && <span>{data?Math.round(data.temperature)+' °C':forecast==='loading'?'…':'–'}<small>Open-Meteo</small></span>}
        {missing && <small>Kein Relief</small>}
      </button>
      <dialog ref={dialog} className="map-weather-sheet" aria-label="Wetter auf der Karte">
        <h2><Icon size={25} aria-hidden/>{enabled?status:'Wetter auf der Karte'}</h2>
        {data && <p>Wind {Math.round(data.wind)} km/h · Stand {new Date(data.at).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})} Uhr (Gerätezeit)</p>}
        <p>Für das Wetter auf der Stadt- und Streckenkarte erhält Open-Meteo deine IP-Adresse und die Kartenmitte, gerundet auf 0,1° (etwa 7 × 11 km in Deutschland).</p>
        <p>Alle 15 Minuten und beim Ortswechsel auf sichtbaren Karten. Die Blitze sind ein visueller Effekt.</p>
        <p><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Wetterdaten von Open-Meteo</a> · Modellwerte, keine Unwetterwarnung.</p>
        {error && <p role="alert">Einstellung konnte nicht gespeichert werden.</p>}
        <button type="button" className="aero-cta" onClick={toggle}>{enabled?'Wetter ausschalten':'Wetter einschalten'}</button>
        <section className="map-relief">
          <h2>Gelände</h2>
          <p>Für echte Höhen auf Stadt- und Streckenkarten erhält AWS deine IP-Adresse und Kachel-IDs. Sie können die ungefähre Lage privater Strecken verraten.</p>
          <p><a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer">Mapzen Terrain · Datenquellen</a></p>
          {missing && <p role="status">Höhen fehlen. Die flache Karte bleibt verfügbar.</p>}
          <button type="button" className="aero-button" onClick={toggleRelief}>{relief?'Relief ausschalten':'Relief einschalten'}</button>
        </section>
        <section className="map-relief">
          <h2>Stadtdetails</h2>
          <p>Mehr Gassen, Garagen, Bäume, Gärten und Zäune, soweit in OpenStreetMap erfasst. Einfahrten und Wege mit Zugangsbeschränkung sind grau gestrichelt. Auch andere Wege können privat sein.</p>
          <p>Beim Heranzoomen auf der Stadt- und Streckenkarte erhält Overpass deine IP-Adresse und den Ausschnitt um die auf 0,01° gerundete Kartenmitte. Das kann deinen ungefähren Standort verraten.</p>
          <p>Höchstens eine Anfrage pro Minute. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap-Mitwirkende</a></p>
          {details&&<p role="status">{detailText[detailStatus]}</p>}
          <button type="button" className="aero-button" onClick={toggleDetails}>{details?'Stadtdetails ausschalten':'Stadtdetails einschalten'}</button>
        </section>
        <p>Die Einstellungen gelten für dieses Konto auf diesem Gerät.</p>
        <button type="button" className="aero-button" onClick={()=>dialog.current?.close()}>Schließen</button>
      </dialog>
    </>}
  </>;
}
