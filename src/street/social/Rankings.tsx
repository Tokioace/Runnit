import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Crown, Globe2, MapPin, Swords, UsersRound } from 'lucide-react';
import { Badge, Login, Screen, Tabs, distanceLabels, profilePath, sec, useSocial, type Account, type Person } from './shared';

type Score = Person & {ms:number,rank:number,city:string,country:string};
type Group = {id?:string,label:string,n:number,ms:number};
type Board = {scores:Score[],mine?:Score,similar?:Score,cities:Group[],teams:Group[]};
const scopes:Record<string,string> = {Global:'global',Land:'country',Stadt:'city','Städte':'global',Crew:'global'};

export default function Rankings({userId}:Account) {
  return userId?<Ranking key={userId} me={userId}/>:<Login/>;
}
function Ranking({me}:{me:string}) {
  const [tab,setTab]=useState('Global');
  const [distance,setDistance]=useState(60);
  const [season,setSeason]=useState(true);
  const {value,status}=useSocial<Board>('board',{scope:scopes[tab],distance,season},10000);
  const groups=tab==='Städte'?value?.cities:tab==='Crew'?value?.teams:undefined;
  return <Screen title="Street Rankings">
    <section className="aero-glass soc-hero">
      <div className="soc-profile-head"><Crown size={38}/><div>
        <h2 className="aero-title">{season?new Date().toLocaleDateString('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}):'Ewige Bestenliste'}</h2>
        <p>Eine Bestzeit je Runner und Sprintdistanz.</p>
      </div></div>
      <div className="soc-tools"><button className="aero-button" aria-pressed={season} onClick={()=>setSeason(!season)}>
        <CalendarDays size={18}/> {season?'Ewige Bestenliste':'Aktuelle Season'}</button><Link className="aero-button" to="/routes"><MapPin size={18}/> Streckenrekorde</Link></div>
    </section>
    <Tabs options={distanceLabels} current={distance+' m'} set={t=>setDistance(parseInt(t))}/>
    <Tabs options={['Global','Land','Stadt','Städte','Crew']} current={tab} set={setTab}/>
    {status}
    {!value&&!status&&<p role="status">Rangliste wird geladen …</p>}
    {status&&(tab==='Land'||tab==='Stadt')&&<Link to="/rivals?tab=privacy" className="aero-button">Region und Freigabe bearbeiten</Link>}
    {value&&<>
      <section className="aero-glass">
        <h2>{tab==='Crew'?<UsersRound size={20}/>:<Globe2 size={20}/>} {tab==='Crew'?'Deine Crew-Wertung':tab==='Städte'?'Stadt gegen Stadt':`${tab} · ${distance} m`}</h2>
        {groups?<>
          <p className="soc-note">Durchschnitt der persönlichen Bestzeiten. Eine Stadt oder Crew braucht mindestens zwei gelistete Runner.</p>
          {!groups.length&&<p>Für diese Wertung fehlen noch vergleichbare Zeiten.</p>}
          {groups.map((g,i)=><div className="soc-line" key={g.id||g.label}><b className="soc-rank">{i+1}</b><div className="soc-grow"><b>{g.label}</b><small>{g.n} Runner</small></div><strong>{sec(g.ms)}</strong></div>)}
          {tab==='Crew'&&<Link className="aero-button" to="/rivals?tab=crew">Crews öffnen</Link>}
        </>:<>
          {value.scores.length===0&&<p>Für diese Auswahl gibt es noch keine freigegebenen Wettkampfzeiten.</p>}
          {value.scores.map(s=><Link className={'soc-line'+(s.id===me?' soc-earned':'')} key={s.id} to={profilePath(s.id)}>
            <b className="soc-rank">{s.rank}</b><Badge name={s.name}/><div className="soc-grow"><b>{s.name}</b>
              {(s.city||s.country)&&<small>{[s.city,s.country].filter(Boolean).join(', ')}</small>}
            </div><strong>{sec(s.ms)}</strong></Link>)}
          {value.mine&&value.mine.rank>100&&<p>Dein Platz {value.mine.rank} · {sec(value.mine.ms)}</p>}
        </>}
      </section>
      {!groups&&value.similar&&<section className="aero-glass"><h2><Swords size={19}/> Runner auf Augenhöhe</h2>
        <Link className="soc-line" to={profilePath(value.similar.id)}><Badge name={value.similar.name}/><b className="soc-grow">{value.similar.name}</b><strong>{sec(value.similar.ms)}</strong></Link>
        <Link className="aero-cta" to={'/rivals?duel&to='+encodeURIComponent(value.similar.id)}>Duell anfragen</Link>
      </section>}
      <p className="soc-note">Gewertet werden abgeschlossene, freigegebene Wettkampfzeiten im Testbackend. Solo- und Ghost-Zeiten bleiben persönliche Trainingszeiten.</p>
    </>}
  </Screen>;
}
