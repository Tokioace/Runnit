import {withRequestDeadline} from './requestDeadline.ts';

export type WeatherKind='clear'|'clouds'|'overcast'|'fog'|'drizzle'|'rain'|'snow'|'storm';
/** Wind in km/h, temperature in °C, observation time in Unix milliseconds. */
export type WeatherNow={kind:WeatherKind;wind:number;temperature:number;at:number};

// Round before wrapping so that 179.99°, -180° and every repeated world
// share one cell. The key itself contains exactly one decimal per axis.
export function weatherCell(lat:number,lng:number):string|undefined {
  if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng))return;
  const east=Math.round(lng*10);
  if(!Number.isSafeInteger(east))return;
  const wrapped=(east%3600+5400)%3600-1800;
  return (Math.round(lat*10)/10).toFixed(1)+','+(wrapped/10).toFixed(1);
}

// Open-Meteo's WMO interpretation table has gaps. Unknown codes must
// never silently turn into clear skies.
function condition(code:unknown):WeatherKind|undefined {
  switch(code){
    case 0:case 1:return 'clear';
    case 2:return 'clouds';
    case 3:return 'overcast';
    case 45:case 48:return 'fog';
    case 51:case 53:case 55:case 56:case 57:return 'drizzle';
    case 61:case 63:case 65:case 66:case 67:case 80:case 81:case 82:return 'rain';
    case 71:case 73:case 75:case 77:case 85:case 86:return 'snow';
    case 95:case 96:case 99:return 'storm';
  }
}

function record(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value==='object' && !Array.isArray(value);
}

function observation(data:unknown):WeatherNow|undefined {
  if(!record(data)||data.error||!record(data.current))return;
  const units=data.current_units;
  if(units!==undefined && (!record(units)||units.time!=='unixtime'||units.weather_code!=='wmo code'||
     units.wind_speed_10m!=='km/h'||units.temperature_2m!=='°C'))return;
  const {weather_code,time,temperature_2m:temperature,wind_speed_10m:wind}=data.current;
  const kind=condition(weather_code);
  if(!kind || typeof time!=='number' || !Number.isSafeInteger(time) ||
     typeof temperature!=='number' || !Number.isFinite(temperature) || temperature< -100 || temperature>65 ||
     typeof wind!=='number' || !Number.isFinite(wind) || wind<0 || wind>400)return;
  const at=time*1000,age=Date.now()-at;
  if(!Number.isFinite(age)||age< -120_000||age>35*60_000)return;
  return {kind,wind,temperature,at};
}

export async function fetchWeather(cell:string,signal:AbortSignal):Promise<WeatherNow> {
  if(!signal||signal.aborted)throw new DOMException('Weather request aborted','AbortError');
  // Only accept canonical cell keys, including from cached or JS callers.
  if(typeof cell!=='string'||cell.length>12)throw new Error('Invalid weather cell');
  const [latitude,longitude]=cell.split(',');
  if(weatherCell(Number(latitude),Number(longitude))!==cell)throw new Error('Invalid weather cell');
  const query=new URLSearchParams({latitude,longitude,current:'weather_code,temperature_2m,wind_speed_10m',
    timeformat:'unixtime',temperature_unit:'celsius',wind_speed_unit:'kmh'});
  try{
    const now=await withRequestDeadline(async request=>{
      const response=await fetch('https://api.open-meteo.com/v1/forecast?'+query,{
        method:'GET',signal:request,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',redirect:'error',
      });
      if(request.aborted||!response.ok||response.redirected)return;
      return observation(await response.json());
    },10_000,signal);
    if(now&&!signal.aborted)return now;
  }catch{ /* Do not propagate a transport error containing the request URL. */ }
  if(signal.aborted)throw new DOMException('Weather request aborted','AbortError');
  throw new Error('Weather unavailable');
}
