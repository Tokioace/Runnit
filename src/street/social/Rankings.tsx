import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { requestedSprint } from '../../lib/sprintDistance';
import Runner from '../motion/Runner';
import { CalendarDays, Crown, Globe2, MapPin, Swords, UsersRound, Flag, Landmark } from 'lucide-react';
import { Badge, Login, Screen, Tabs, distanceLabels, profilePath, sec, useSocial, type Account, type Person } from './shared';

type Score = Person & {ms:number,rank:number,city:string,country:string};
type Group = {id?:string,label:string,n:number,ms:number};
type Board = {scores:Score[],mine?:Score,similar?:Score,cities:Group[],teams:Group[]};
const scopes:Record<string,string> = {Global:'global',Land:'country',Stadt:'city','Städte':'global',Crew:'global'};

export default function Rankings({userId}:Account) {
  return userId?<Ranking key={userId} me={userId}/>:<Login rankings/>;
}
function Ranking({me}:{me:string}) {
  const [tab,setTab]=useState('Global');
  const {search}=useLocation();
  const [distance,setDistance]=useState<number>(()=>new URLSearchParams(search).has('distance')?requestedSprint(search):60);
  const [season,setSeason]=useState(()=>new URLSearchParams(search).get('all')!=='1');
  const {value,status}=useSocial<Board>('board',{scope:scopes[tab],distance,season},10000);
  const groups=tab==='Städte'?value?.cities:tab==='Crew'?value?.teams:undefined;
  return <Screen title="Street Rankings" scene="standings"
    caption={<><Crown size={17}/>{season?new Date().toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}):'Ewige Bestenliste'}</>}>
    <div className="soc-season">
      <button onClick={()=>setSeason(!season)}><CalendarDays size={18}/> {season?'Ewige Bestenliste':'Aktuelle Season'}</button>
      <Link to="/routes"><MapPin size={18}/> Streckenrekorde</Link>
    </div>
    <Tabs options={distanceLabels} current={distance+' m'} set={t=>setDistance(parseInt(t))}/>
    <Tabs options={['Global','Land','Stadt','Städte','Crew']} current={tab} set={setTab}/>
    <div className="soc-results" role="region" aria-label="Ranglistenergebnisse" tabIndex={0} key={tab+distance+season}>
    {status}
    {!value&&!status&&<section className="aero-glass soc-rank-loading" role="status">Rangliste wird geladen …</section>}
    {status&&(tab==='Land'||tab==='Stadt')&&<Link to="/rivals?tab=privacy" className="aero-button">Region und Freigabe bearbeiten</Link>}
    {value&&<>
      <section className="aero-glass soc-league">
        <header>
        <h2>{tab==='Crew'?<UsersRound size={20}/>:tab==='Städte'?<Landmark size={20}/>:<Globe2 size={20}/>} {tab==='Crew'?'Deine Crew-Wertung':tab==='Städte'?'Stadt gegen Stadt':`${tab} · ${distance} m`}</h2>
          {!groups&&value.mine&&<span className="soc-standing">Dein Rang <strong>#{value.mine.rank}</strong></span>}
        </header>
        {groups?<>
          <p className="soc-note">Durchschnitt der persönlichen Bestzeiten. Eine Stadt oder Crew braucht mindestens zwei gelistete Runner.</p>
          {!groups.length&&<p>Für diese Wertung fehlen noch vergleichbare Zeiten.</p>}
          {groups.map((g,i)=><div className="soc-line" key={g.id||g.label}><b className="soc-rank">{i+1}</b><div className="soc-grow"><b>{g.label}</b><small>{g.n} Runner</small></div><strong>{sec(g.ms)}</strong></div>)}
          {tab==='Crew'&&<Link className="aero-button" to="/rivals?tab=crew">Crews öffnen</Link>}
        </>:<>
          {value.scores.length===0&&<div className="soc-unclaimed">
            <p>Für diese Auswahl gibt es noch keine freigegebenen Wettkampfzeiten.</p>
            <Link to={'/map?distance='+distance} className="aero-cta"><Flag size={19}/> {distance} m · Duell finden</Link>
          </div>}
          {value.scores.map(s=><Link className={'soc-line'+(s.id===me?' soc-earned':'')} key={s.id} data-rank={s.rank} to={profilePath(s.id)}>
            <b className="soc-rank">{s.rank===1&&<Crown size={19}/>}{s.rank}</b>
            {s.id===me?<Runner userId={me} head className="soc-badge"/>:<Badge name={s.name}/>}
            <div className="soc-grow"><b>{s.name}</b>
              {(s.city||s.country)&&<small>{[s.city,s.country].filter(Boolean).join(', ')}</small>}
            </div><strong>{sec(s.ms)}</strong></Link>)}
          {value.mine&&value.mine.rank>100&&<p>Deine Zeit · {sec(value.mine.ms)}</p>}
        </>}
      </section>
      {!groups&&value.similar&&<section className="aero-glass soc-match"><h2><Swords size={19}/> Runner auf Augenhöhe</h2>
        <Link className="soc-line" to={profilePath(value.similar.id)}><Badge name={value.similar.name}/><b className="soc-grow">{value.similar.name}</b><strong>{sec(value.similar.ms)}</strong></Link>
        <Link className="aero-cta" to={'/rivals?duel&to='+encodeURIComponent(value.similar.id)}>Duell anfragen</Link>
      </section>}
      <p className="soc-note">Pro Distanz zählt die beste freigegebene Wettkampfzeit im Testkonto. Solo und Ghost bleiben persönliche Trainingsläufe.</p>
    </>}
    </div>
  </Screen>;
}
