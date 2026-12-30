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

function Award({rank}:{rank:number}) {
  const metal=useId();
  return <svg className="podium-award" viewBox="0 0 56 60" role="img"
    aria-label={rank===1?'Siegerpokal':rank===2?'Silbermedaille':'Bronzemedaille'}>
    <defs>
      <linearGradient id={metal} x1="0" x2="1" y1="0" y2=".24">
        <stop stopColor="var(--shade)"/><stop offset=".24" stopColor="var(--metal)"/>
        <stop offset=".43" stopColor="#fff"/><stop offset=".65" stopColor="var(--metal)"/>
        <stop offset=".84" stopColor="var(--shade)"/><stop offset="1" stopColor="var(--metal)"/>
      </linearGradient>
    </defs>
    {rank===1 ? <g strokeLinejoin="round" fill={'url(#'+metal+')'} stroke="var(--shade)">
      <path d="M16 13H4Q4 33 23 33M40 13H52Q52 33 33 33" fill="none" stroke={'url(#'+metal+')'} strokeWidth="5"/>
      <path d="M11 8H45C45 36 31 30 31 39Q31 44 39 45V49H17V45Q25 44 25 39C25 30 11 36 11 8Z"/>
      <rect x="10" y="6" width="36" height="4" rx="2" stroke="#fff4b7"/>
      <path d="M28 13L30 18L36 19L32 23L33 29L28 26L23 29L24 23L20 19L26 18Z" fill="#fffaab"/>
      <path d="M16 48H40L43 55H13Z" fill="#063057" stroke="#fff0a8" strokeWidth="2"/>
      <path d="M43 0L45 6L51 8L45 10L43 16L41 10L35 8L41 6Z" fill="white" stroke="none"/>
    </g> : <>
      <path d="M5 2L24 34H32L51 2" fill="none" stroke="#f4fcff" strokeWidth="9"/>
      <path d="M5 2L24 34H32L51 2" fill="none" stroke="#02beff" strokeWidth="5"/>
      <circle cx="28" cy="39" r="19" fill={'url(#'+metal+')'} stroke="var(--shade)" strokeWidth="3"/>
      <circle cx="28" cy="39" r="14" fill="none" stroke="#fff" strokeWidth="2"/>
    </>}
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
            <Award rank={score.rank}/>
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
