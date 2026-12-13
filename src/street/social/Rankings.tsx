import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { cityMode } from '../city/mode';
import Runner from '../motion/Runner';
import { CalendarDays, Crown, Globe2, MapPin, Swords, UsersRound, Flag, Landmark, LockKeyhole, ChevronRight } from 'lucide-react';
import { boardMargin, boardClock, Badge, DuelLink, Login, Screen, Tabs, socialDistance, distanceLabels, profilePath, useSocial, type Account, type Person } from './shared';

type Score = Person & {ms:number,rank:number,city:string,country:string};
type Group = {id?:string,label:string,n:number,ms:number};
type Board = {listed?:boolean,scores:Score[],mine?:Score,similar?:Score,cities:Group[],teams:Group[]};
const scopes:Record<string,string> = {Global:'global',Land:'country',Stadt:'city','Städte':'global',Crew:'global'};

export default function Rankings({userId}:Account) {
  return userId?<Ranking key={userId} me={userId}/>:<Login rankings/>;
}
function Ranking({me}:{me:string}) {
  const [query,update]=useSearchParams();
  const tab=Object.keys(scopes).find(t=>t===query.get('scope'))||'Global';
  const distance=socialDistance(query);
  const season=query.get('all')!=='1';
  const {state}=useLocation();
  const [chosen,select]=useState<string|undefined>(()=>{
    if(cityMode&&query.get('rival'))return query.get('rival');
    const target=state?.podium;
    return tab==='Global'&&!season&&target?.viewer===me&&target.distance===distance?target.rival:undefined;
  });
  const filters=(scope=tab,meters:number=distance,monthly=season)=>new URLSearchParams({
    scope,distance:String(meters),...(monthly?{}:{all:'1'})
  });
  const switchBoard=(scope:string,meters:number,monthly:boolean)=>{
    select(undefined);
    update(filters(scope,meters,monthly),{replace:true});
  };
  const period=season?new Date().toLocaleDateString('de-DE',{month:'short',year:'numeric',timeZone:'UTC'}):'Alle Zeiten';
  const profile=(score:Score)=>({
    to:profilePath(score.id)+'?from=board&'+filters(),
    state:{placement:{id:score.id,rank:score.rank,distance,scope:tab,period}}
  });
  const {value,status}=useSocial<Board>('board',{scope:scopes[tab],distance,season},10000);
  const groups=tab==='Städte'?value?.cities:tab==='Crew'?value?.teams:undefined;
  const clock=boardClock(groups??value?.scores??[]);
  const places=new Map<number,number>()
  groups?.forEach((group,i)=>{if(!places.has(group.ms))places.set(group.ms,i+1)})
  const rival=chosen?value?.scores.find(s=>s.id===chosen&&s.id!==me):value?.similar;
  const duelGap=value?.mine&&rival?Math.abs(value.mine.ms-rival.ms):0;
  return <Screen title="Street Rankings" scene="standings" caption={<>
    <button className="soc-season" title={season?'Ewige Bestenliste':'Aktueller Monat'} onClick={()=>switchBoard(tab,distance,!season)}>
      <CalendarDays size={16}/> {period} <span aria-hidden>⇄</span>
    </button>
    <Link to="/routes" aria-label="Streckenrekorde"><MapPin size={16}/>Routen</Link>
  </>}>
    <Tabs options={distanceLabels} current={distance+' m'} set={t=>switchBoard(tab,parseInt(t),season)}/>
    <Tabs options={Object.keys(scopes)} current={tab} set={t=>switchBoard(t,distance,season)}/>
    <div className="soc-results" role="region" aria-label="Ranglistenergebnisse" tabIndex={0} key={tab+distance+season}>
    {status}
    {!value&&!status&&<section className="aero-glass soc-rank-loading" role="status">Rangliste wird geladen …</section>}
    {status&&(tab==='Land'||tab==='Stadt')&&<Link to="/rivals?tab=privacy" className="aero-button">Region und Freigabe bearbeiten</Link>}
    {value&&<>
      {!groups&&!status&&chosen&&value.mine&&!rival&&<p role="status">Dieser Vergleich ist nicht mehr verfügbar. Wähle einen anderen Runner.</p>}
      {!groups&&!status&&value.mine&&rival&&<Match clock={clock} mine={value.mine} rival={rival} distance={distance} profile={profile} board={{scope:scopes[tab],season}}/>}
      <section className="aero-glass soc-league">
        <header>
        <h2>{tab==='Crew'?<UsersRound size={20}/>:tab==='Städte'?<Landmark size={20}/>:<Globe2 size={20}/>} {tab==='Crew'?'Deine Crew-Wertung':tab==='Städte'?'Stadt gegen Stadt':`${tab} · ${distance} m`}</h2>
          {!groups&&value.mine&&<span className="soc-standing">Dein Rang <strong>#{value.mine.rank}</strong></span>}
        </header>
        {groups?<>
          <p className="soc-note">Durchschnitt der persönlichen Bestzeiten. Eine Stadt oder Crew braucht mindestens zwei gelistete Runner.</p>
          {!groups.length&&<p>Für diese Wertung fehlen noch vergleichbare Zeiten.</p>}
          {groups.map(g=><div className="soc-line" key={g.id||g.label}><b className="soc-rank">{places.get(g.ms)}</b><div className="soc-grow"><b>{g.label}</b><small>{g.n} Runner</small></div><strong>{clock(g.ms)}</strong></div>)}
          {tab==='Crew'&&<Link className="aero-button" to="/rivals?tab=crew">Crews öffnen</Link>}
        </>:<>
          {value.scores.length===0&&<div className="soc-unclaimed">
            <div className="soc-open-cup">
              <strong>Hol dir Platz 1</strong>
              <p>Hier ist noch keine 1v1-Zeit sichtbar.</p>
            </div>
            <Link to={'/map?distance='+distance} className="aero-cta"><Flag size={19}/> {distance} m · Duell finden</Link>
          </div>}
          {value.scores.map(s=><div key={s.id} className={'soc-row'+(s.id===me?' soc-earned':'')}>
            <Link className="soc-line" data-rank={s.rank} {...profile(s)}>
            <b className="soc-rank">{s.rank===1&&<Crown size={19}/>}{s.rank}</b>
            {s.id===me?<Runner userId={me} head className="soc-badge"/>:<Badge name={s.name}/>}
            <div className="soc-grow"><b>{s.name}</b>
              {(s.city||s.country)&&<small>{[s.city,s.country].filter(Boolean).join(', ')}</small>}
            </div><strong>{clock(s.ms,s.id===me||s.id===rival?.id?duelGap:0)}</strong></Link>
            {value.mine&&s.id!==me&&<button type="button" className="soc-versus" aria-label={'Mit '+s.name+' vergleichen'}
              aria-pressed={s.id===rival?.id} onClick={e=>{
                select(s.id);
                if(cityMode){
                  const next=new URLSearchParams(query);
                  next.set('rival',s.id);
                  update(next,{replace:true,preventScrollReset:true});
                }
                const panel=e.currentTarget.closest('.soc-results');
                panel?.scrollTo(0,0);
                panel?.querySelector<HTMLElement>('.soc-match')?.focus({preventScroll:true});
              }}><Swords size={19}/></button>}
          </div>)}
          {value.mine&&!value.scores.some(s=>s.id===me)&&<p>Deine Zeit · {clock(value.mine.ms,duelGap)}</p>}
        </>}
      </section>
      {!cityMode&&!groups&&!status&&value.listed===false&&
        <Link to="/rivals?tab=privacy" className="aero-glass soc-board-lock">
          <LockKeyhole size={21} aria-hidden/>
          <span>Dein Profil ist privat<small>Freigaben prüfen</small></span><ChevronRight size={20} aria-hidden/>
        </Link>}
      <p className="soc-note">{cityMode?'Demo · Fiktive Zeiten. Im Ghost-Duell trainierst du gegen einen simulierten Gegner.':'Beste öffentliche 1v1-Zeit je Distanz. Solo und Ghost bleiben privat.'}</p>
    </>}
    </div>
  </Screen>;
}

// Compare exact stored times. Never turn a sub-centisecond gap into a tie.
function Match({mine,rival,distance,profile,board,clock}:{clock:ReturnType<typeof boardClock>,board:{scope:string,season:boolean},mine:Score,rival:Score,distance:number,profile:(score:Score)=>{to:string,state:object}}) {
  const delta=mine.ms-rival.ms;
  const gap=Math.abs(delta);
  const difference=boardMargin(gap);
  return <section className="aero-glass soc-match" tabIndex={-1} aria-label="Direkter Zeitvergleich">
    <div className="soc-duo">
      <Link {...profile(mine)}><Runner userId={mine.id} head className="soc-badge"/>
        <span>Du<strong>{clock(mine.ms,gap)}</strong></span></Link>
      <b aria-hidden>VS</b>
      <Link {...profile(rival)}><span><span className="soc-duo-name">{rival.name}</span><strong>{clock(rival.ms,gap)}</strong></span>
        <Badge name={rival.name}/></Link>
    </div>
    <div className="soc-pressure">
      <strong role="status" aria-atomic="true">{delta===0?'Gleichstand':difference+(delta>0?' zurück':' vorn')}</strong>
      <DuelLink board={board} id={rival.id} distance={distance} label="Duell anfragen"/>
    </div>
  </section>;
}
