import { useEffect, useId, useState } from 'react';
import { ArrowDown, ArrowUp, Camera, LockKeyhole, Swords } from 'lucide-react';
import type { PublicStandings } from '../db/homeStandings';
import Runner, { useSavedOutfit } from '../street/motion/Runner';
import { isRunnerImage, profileBody, type Look } from '../street/motion/settings';
import { BoardRank } from '../street/social/RankingUI';
import RaceCrest from '../street/ui/RaceCrest';
import '../styles/rankingPodium.css';

type Score=PublicStandings['scores'][number];

export function RankChange({delta}:{delta?:number}) {
  if (!delta) return null;
  const Icon=delta>0?ArrowUp:ArrowDown;
  const count=Math.abs(delta);
  const label=count+(count===1?' Platz':' Plätze')+(delta>0?' gestiegen':' gefallen')+' seit dem letzten Abruf';
  return <span className="rank-change" data-up={delta>0} role="img" aria-label={label} title={label}>
    <Icon size={14} strokeWidth={3} aria-hidden/>{count}
  </span>;
}

// The same articulated salute as the Creator. Capture once, then release the
// mesh and context. Neither the pose nor the frame is written to the profile.
function Champion({look}:{look:Look}) {
  const [pose,setPose]=useState<{look:Look;src:string}>();
  useEffect(()=>{
    if (typeof WebGL2RenderingContext==='undefined') return;
    const controller=new AbortController();
    const {signal}=controller;
    async function capture(){
      const {openAthlete}=await import('../street/motion/studio/athleteView');
      if (signal.aborted) return;
      const canvas=document.createElement('canvas');
      const view=await openAthlete(canvas,profileBody(look),signal);
      if (!view) return;
      try {
        if (signal.aborted || !view.draw(.35,false,false,0,0,{frame:'welcome',look,width:162,height:288})) return;
        const src=canvas.toDataURL('image/webp',.94);
        if (!signal.aborted && isRunnerImage(src)) setPose({look,src});
      } finally {
        view.dispose();
        view.releaseDetached();
      }
    }
    void capture().catch(()=>{ /* The verified still or monogram stays visible. */ });
    return ()=>controller.abort();
  },[look]);
  return pose?.look===look ? <img className="podium-champion" data-model={profileBody(look)} src={pose.src} alt="Runner mit erhobenem Arm"/> : null;
}

function PrivateFigure({score}:{score:Score}) {
  const {saved}=useSavedOutfit(score.id);
  return <>
    <Runner userId={score.id} className="podium-runner"/>
    {saved && score.rank===1 && <Champion look={saved}/>}
  </>;
}

function Trophy() {
  const metal=useId();
  return <svg className="podium-trophy" viewBox="0 0 56 60" role="img"
    aria-label="Siegerpokal">
    <defs>
      <linearGradient id={metal} x1="0" x2="1" y1="0" y2=".24">
        <stop stopColor="var(--shade)"/><stop offset=".24" stopColor="var(--metal)"/>
        <stop offset=".43" stopColor="#fff"/><stop offset=".65" stopColor="var(--metal)"/>
        <stop offset=".84" stopColor="var(--shade)"/><stop offset="1" stopColor="var(--metal)"/>
      </linearGradient>
    </defs>
    <g strokeLinejoin="round" fill={'url(#'+metal+')'} stroke="var(--shade)">
      <path d="M16 13H4Q4 33 23 33M40 13H52Q52 33 33 33" fill="none" stroke={'url(#'+metal+')'} strokeWidth="5"/>
      <path d="M11 8H45C45 36 31 30 31 39Q31 44 39 45V49H17V45Q25 44 25 39C25 30 11 36 11 8Z"/>
      <rect x="10" y="6" width="36" height="4" rx="2" stroke="#fff4b7"/>
      <path d="M28 13L30 18L36 19L32 23L33 29L28 26L23 29L24 23L20 19L26 18Z" fill="#fffaab"/>
      <path d="M16 48H40L43 55H13Z" fill="#063057" stroke="#fff0a8" strokeWidth="2"/>
      <path d="M43 0L45 6L51 8L45 10L43 16L41 10L35 8L41 6Z" fill="white" stroke="none"/>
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

type Props={
  leaders:Score[];mine?:Score;rival?:Score;changes?:ReadonlyMap<string,number>;
  time:(score:Score)=>string; compare:(id:string)=>void;
};
export function RankingPodium({leaders,mine,rival,time,changes,compare}:Props) {
  // A published snapshot wins even on its owner's device. A later change
  // in the Creator cannot alter the figure that other viewers see.
  const ownPlace=leaders.find(score=>score===mine);
  return <div className="ranking-podium" data-count={leaders.length} role="group" aria-label="Siegerehrung">
    <div className="podium-places">
      {leaders.map(score=><div key={score.id} className={'soc-row podium-place'+(score===mine?' soc-earned':'')} data-place={score.rank}>
        <div className="soc-line" data-rank={score.rank}>
          <div className="podium-figure">
            {score.look ? <>
              <Runner className="podium-runner" look={score.look}/>
              {score.rank===1 && <Champion look={score.look}/>}
            </> : score===mine && <PrivateFigure score={score}/>}
            <RaceCrest name={score.name} className="podium-crest"/>
            {score.rank===1 && <Trophy/>}
            <Medal rank={score.rank}/>
          </div>
          <div className="podium-plinth">
            <BoardRank rank={score.rank} tied={false}/>
            <bdi title={score.name}>{score.name}</bdi>
            <strong>{time(score)}</strong>
          </div>
          <RankChange delta={changes?.get(score.id)}/>
        </div>
        {mine && score!==mine && <button className="soc-versus" type="button" aria-label={'Mit '+score.name+' vergleichen'}
          aria-pressed={score===rival} onClick={()=>compare(score.id)}><Swords size={16} aria-hidden/></button>}
      </div>)}
    </div>
    {ownPlace && <small className="podium-visibility">
      {ownPlace.look ? <><Camera size={15} aria-hidden/>Dein Look · Öffentliche Momentaufnahme</> :
        <><LockKeyhole size={15} aria-hidden/>Dein Look · Nur für dich</>}
    </small>}
  </div>;
}
