import { useEffect, useId, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, LockKeyhole, Swords } from 'lucide-react';
import { movementLabel } from '../lib/rankingMovement';
import type { PublicStandings } from '../db/homeStandings';
import Runner, { useSavedOutfit } from '../street/motion/Runner';
import { isRunnerImage, matchesArt, profileBody, type Look } from '../street/motion/settings';
import { Laurel, PodiumDeck, PodiumSky } from './PodiumStage.tsx';
import { BoardRank } from '../street/social/RankingUI';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/rankingPodium.css';

type Place=Pick<PublicStandings['scores'][number],'id'|'name'|'rank'|'look'>;

export function RankChange({delta}:{delta?:number}) {
  if (!delta) return null;
  const Icon=delta>0?ArrowUp:ArrowDown;
  const count=Math.abs(delta);
  const label=movementLabel(delta);
  return <span className="rank-change" data-up={delta>0} role="img" aria-label={label} title={label}>
    <Icon size={14} strokeWidth={3} aria-hidden/>{count}
  </span>;
}

// Keep a verified local still or the crest visible while the pose loads.
// Never retain a pose across changes of rank, appearance or sharing.
function Figure({score,look,local=false}:{score:Place;look?:Look;local?:boolean}){
  const {rank}=score;
  const [pose,setPose]=useState<{look:Look;rank:number;src?:string}>();
  useEffect(()=>{
    if(!look||typeof WebGL2RenderingContext==='undefined')return;
    const controller=new AbortController();
    const {signal}=controller;
    void import('../street/motion/studio/podiumStill').then(({podiumStill})=>
      signal.aborted?undefined:podiumStill(look,rank,signal)
    ).catch(()=>undefined).then(src=>{
      if(!signal.aborted)setPose({look,rank,src:isRunnerImage(src)?src:undefined});
    });
    return ()=>controller.abort();
  },[look,rank]);
  const current=pose && pose.look===look && pose.rank===rank ? pose : undefined;
  return <>
    <Runner {...(local?{userId:score.id}:{look})} className="podium-runner"
      renderMissing={!!current&&!current.src}/>
    {current?.src && <img className={'podium-pose'+(rank===1?' podium-champion':'')}
      data-model={profileBody(current.look)} src={current.src}
      onError={()=>setPose(s=>s===current?{...s,src:undefined}:s)}
      alt={rank===1?'Runner mit Pokal':rank===2?'Runner mit erhobenem Arm':'Runner mit Händen an der Hüfte'}/>}
  </>;
}

function OwnerFigure({score}:{score:Place}) {
  // The fallback Runner watches image exports separately. Keep the pose
  // until the saved look itself changes.
  const {saved}=useSavedOutfit(score.id,'podium');
  // The published pose still wins. Only an identical saved outfit may
  // supply the owner's verified Creator image while 3D is unavailable.
  const local=!score.look || matchesArt(score.look,saved,null);
  return <Figure score={score} look={score.look??saved} local={local}/>;
}

function Trophy() {
  const id=useId();
  const gold='url(#'+id+'-cup)';
  const rim='url(#'+id+'-trim)';
  return <svg className="podium-trophy" viewBox="0 0 56 60" role="img" aria-label="Siegerpokal">
    <defs>
      <linearGradient id={id+'-cup'} x2=".99" y2=".11">
        <stop stopColor="#88420a"/><stop offset=".09" stopColor="#ffba11"/>
        <stop offset=".23" stopColor="#fff576"/><stop offset=".3" stopColor="#fff"/>
        <stop offset=".41" stopColor="#ffde49"/><stop offset=".64" stopColor="#ffac04"/>
        <stop offset=".83" stopColor="#a44202"/><stop offset=".92" stopColor="#ffcc25"/>
        <stop offset="1" stopColor="#fff79e"/>
      </linearGradient>
      <linearGradient id={id+'-trim'} x2="0" y2="1">
        <stop stopColor="#fff"/><stop offset=".26" stopColor="#ffef80"/>
        <stop offset=".52" stopColor="#ffc114"/><stop offset=".84" stopColor="#d66502"/>
        <stop offset="1" stopColor="#fff47a"/>
      </linearGradient>
    </defs>
    <g strokeLinejoin="round" fill={gold} stroke="#773204" strokeWidth=".8">
      <path d="M16 11Q-2 2 2 16Q6 32 23 32L21 28Q10 26 7 15Q6 11 15 16ZM40 11Q58 2 54 16Q50 32 33 32L35 28Q46 26 49 15Q50 11 41 16Z" fill={rim}/>
      <path d="M11 8H45C45 35 31 30 31 39Q31 43 40 45V49H16V45Q25 43 25 39C25 30 11 35 11 8Z"/>
      <path d="M13 14Q24 17 42 13Q39 23 15 24Z" fill="#fff" opacity=".27" stroke="none"/>
      <path d="M11 7Q28 3 45 7V11Q28 14 11 11Z" fill={rim}/>
      <ellipse cx="28" cy="7" rx="17.5" ry="3" fill="#9c4603" stroke="#fff9ac" strokeWidth="1.5"/>
      <path d="M28 13L30.7 18.4L37 19L32.5 23.2L34 29L28 26L22 29L23.5 23.2L19 19L25.3 18.4Z"
        fill="#fffede" stroke="#943601" strokeWidth="1.3"/>
      <rect x="22" y="35" width="12" height="3" rx="1.5" fill={rim}/>
      <rect x="15" y="44" width="26" height="4" rx="1" fill={rim}/>
      <path d="M15 48H41L43 55H13Z" fill="#051d4b"/>
      <rect x="20" y="49" width="16" height="5" rx="1" stroke="none"/>
      <rect x="11" y="55" width="34" height="3" rx="1" fill={rim}/>
      <path d="M42 0L44 6L51 8L44 10L42 17L40 10L33 8L40 6Z" fill="white" stroke="none"/>
    </g>
  </svg>;
}

// Draw the engraved digits as outlines so the slant, open counters and
// weight survive at podium scale, including while the app font is loading.
const awards=[
  {name:'Goldmedaille',digit:'M41 66L54 56H63L57 89H45L49 69L39 75Z'},
  {name:'Silbermedaille',digit:'M36 67Q38 55 54 55Q71 55 66 67Q64 73 51 79L48 81H64L62 89H32L33 82Q35 76 48 71Q56 67 55 65Q52 61 47 67Z'},
  {name:'Bronzemedaille',digit:'M38 61Q44 54 55 55Q69 55 66 65Q65 70 59 72Q65 74 63 81Q60 91 45 90Q34 90 32 82L42 78Q43 82 48 82Q54 82 53 76H43L45 69H52Q58 69 55 64Q51 61 46 66Z'},
];

function Medal({rank}:{rank:number}) {
  const id=useId();
  const award=awards[rank-1];
  if(!award)return null;
  const relief='url(#'+id+'-rim)';
  return <svg className="podium-medal" viewBox="0 0 100 120" role="img" aria-label={award.name}>
    <defs>
      <linearGradient id={id+'-rim'} x1=".2" y1="0" x2=".82" y2="1">
        <stop stopColor="var(--shade)"/><stop offset=".18" stopColor="#fff"/>
        <stop offset=".33" stopColor="var(--metal)"/><stop offset=".59" stopColor="var(--shade)"/>
        <stop offset=".75" stopColor="var(--metal)"/><stop offset=".84" stopColor="#fff"/>
        <stop offset="1" stopColor="var(--shade)"/>
      </linearGradient>
      <linearGradient id={id+'-face'} x1=".15" y1="0" x2=".65" y2="1">
        <stop stopColor="#fff"/><stop offset=".28" stopColor="var(--glint)"/>
        <stop offset=".49" stopColor="var(--metal)"/><stop offset=".9" stopColor="var(--glint)"/>
        <stop offset="1" stopColor="var(--metal)"/>
      </linearGradient>
      <linearGradient id={id+'-band'} x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#053163"/><stop offset=".35" stopColor="#00caff"/>
        <stop offset="1" stopColor="#023299"/>
      </linearGradient>
    </defs>
    <g className="podium-band" fill="none" strokeLinejoin="round">
      <path d="M25 8Q16 10 24 20L50 51L76 20Q84 10 75 8" stroke="#031e41" strokeWidth="17"/>
      <path d="M25 8Q16 10 24 20L50 51L76 20Q84 10 75 8" stroke={'url(#'+id+'-band)'} strokeWidth="14"/>
      <path d="M18 10Q15 16 22 23L50 57L78 23Q85 16 82 10" stroke="#efffff" strokeWidth="3.5"/>
      <path d="M25 11L26 16L50 45L74 16L75 11" stroke="var(--metal)" strokeWidth="3"/>
      <rect x="39" y="32" width="22" height="14" rx="4" fill={relief} stroke="var(--engraving)" strokeWidth="2"/>
    </g>
    <circle cx="50" cy="76" r="41" fill="var(--engraving)"/>
    <circle cx="50" cy="73" r="40" fill={relief} stroke="var(--shade)" strokeWidth="2"/>
    <circle cx="50" cy="73" r="36" fill="none" stroke="var(--glint)" strokeWidth="3" strokeDasharray="2 4"/>
    <circle cx="50" cy="73" r="32" fill={'url(#'+id+'-face)'} stroke="var(--shade)" strokeWidth="3"/>
    <path d={award.digit} transform="translate(0 2)" stroke="#fff" strokeWidth="2" fill="#fff"/>
    <path d={award.digit} fill="var(--engraving)"/>
    <path d="M25 39L28 47L37 49L28 52L25 61L22 52L13 49L22 47Z" fill="#fff"/>
  </svg>;
}

type Props<Score extends Place>={
  leaders:Score[];mine?:Score;rival?:Score;changes?:ReadonlyMap<string,number>;unchecked?:boolean;
  time:(score:Score)=>string; compare?:(id:string)=>void; detail?:(score:Score)=>string;
};
export function RankingPodium<Score extends Place>({leaders,mine,rival,time,changes,compare,detail,unchecked}:Props<Score>) {
  // A published snapshot wins even on its owner's device. A later change
  // in the Creator cannot alter the figure that other viewers see.
  const ownPlace=leaders.find(score=>score===mine);
  return <div className="ranking-podium" data-count={leaders.length} role="group" aria-label="Siegerehrung">
    <PodiumSky/>
    <div className="podium-places">
      {leaders.map(score=><div key={score.id} className={'soc-row podium-place'+(score===mine?' soc-earned':'')} data-place={score.rank}>
        <div className="soc-line" data-rank={score.rank}>
          <div className="podium-figure">
            {score===mine ? <OwnerFigure score={score}/> : score.look && <Figure score={score} look={score.look}/>}
            <RaceCrest name={score.name} className="podium-crest"/>
            {score.rank===1 && <Trophy/>}
            <Medal rank={score.rank}/>
            <PodiumDeck/>
          </div>
          <div className="podium-plinth">
            <div className="podium-insignia"><Laurel/><BoardRank rank={score.rank} tied={false}/><Laurel/></div>
            <bdi title={score.name}>{score.name}</bdi>
            <strong>{time(score)}</strong>
            {detail && <small>{detail(score)}</small>}
          </div>
          <RankChange delta={changes?.get(score.id)}/>
        </div>
        {compare && mine && score!==mine && <button className="soc-versus" type="button" aria-label={'Mit '+score.name+' vergleichen'}
          aria-pressed={score===rival} onClick={()=>compare(score.id)}><Swords size={16} aria-hidden/></button>}
      </div>)}
    </div>
    {ownPlace && <small className="podium-visibility">
      {unchecked ? 'Dein Look · Freigabe ungeprüft' :
        ownPlace.look ? <><Camera size={15} aria-hidden/>Dein Look · Öffentliche Momentaufnahme</> :
        <><LockKeyhole size={15} aria-hidden/>Dein Look · Nur für dich</>}
    </small>}
  </div>;
}
