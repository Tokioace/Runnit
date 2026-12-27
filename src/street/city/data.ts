// Fictional local showcase. Never used by the race engine or written to storage.
import { arcadeRematch } from '../ui/ghostTrial.ts'
import { cityLooks } from './looks.ts'
export const me='street-luca'
const now=Date.now()
const evening=new Date(now)
evening.setHours(18,30,0,0)
if(+evening-now<30*60000)evening.setDate(evening.getDate()+1)
const night=new Date(evening)
night.setDate(night.getDate()+1)
night.setHours(21,0)
export const day=(time:number)=>new Date(time).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})
const roster:[string,string,string,string,number,number,number][]=[
  ['jonas','JonasM','Backnang','DE',6140,7170,10740],
  [me,'Luca','Backnang','DE',6160,7210,10860],
  ['elena','ElenaR','Backnang','DE',6230,7120,10920],
  ['tim','TimK','Backnang','DE',6090,7260,11020],
  ['mai','MaiS','Tokyo','JP',6330,7420,11110],
  ['leo','LeoB','Stuttgart','DE',6490,7580,11320],
  ['nia','NiaK','Zürich','CH',6530,7670,11480],
  ['alex','AlexJ','Stuttgart','DE',6700,7770,11740],
]
export const runners=roster.map(([id,name,city,country,a,b,c])=>({
  id,name,city,country,records:{50:a,60:b,100:c} as Record<number,number>
}))
export const events=[
  {id:'sunset',title:'Sunset Cup',site:'Bleichwiese',distance:60,time:+evening,joined:7,max:12},
  {id:'night',title:'Night Dash',site:'Murrbrücke',distance:100,time:+night,joined:11,max:16},
]
function nextEvent(){
  const event=events.find(e=>e.time>Date.now())
  return event && {room:event.id,title:event.title,time:event.time,distance:event.distance}
}
export const clock=(time:number)=>new Date(time).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})
export const person=(id?:string)=>runners.find(p=>p.id===id)??runners[1]
export const stamp=(n:number)=>(n/1000).toFixed(2).replace('.',',')+' s'
// Demo rankings only use the public part of Luca's history. His faster
// private Ghost remains visible on his own profile.
const timeline=history()
const published=timeline.filter(run=>run.eligible)
function posted(id:string,distance:number){
  return id===me ? Math.min(...published.filter(r=>r.distance===distance).map(r=>r.ms)) : person(id).records[distance]
}
export function board(distance:number,scope='global',season=false){
  // The competition period changes a runner's demonstration time,
  // never their position within a filtered list.
  const times=runners.map((p,i)=>posted(p.id,distance)+(season&&i>3?60*i:0))
  const scores=runners.map((p,i)=>({...p,ms:times[i]}))
    .filter(p=>scope==='country'?p.country==='DE':scope==='city'?p.city==='Backnang':true)
    .sort((a,b)=>a.ms-b.ms).map((p,i)=>({...p,rank:i+1}))
  function group(label:string,indices:number[]){
    return {label,n:indices.length,ms:Math.round(indices.reduce((sum,i)=>sum+times[i],0)/indices.length)}
  }
  const mine=scores.find(p=>p.id===me)!
  const gap=(p:typeof mine)=>Math.abs(p.ms-mine.ms)
  return {scores,mine,similar:scores.filter(p=>p.id!==me).sort((a,b)=>gap(a)-gap(b))[0],
    cities:[group('Backnang',[0,1,2,3]),group('Stuttgart',[5,7])].sort((a,b)=>a.ms-b.ms),
    teams:[group('Murr Crew',[0,1,2,3]),group('Jetstream',[4,6]),group('Neckar Club',[5,7])].sort((a,b)=>a.ms-b.ms)}
}
function history(id=me){
  return [100,60,50,100,60,100].map((distance,i)=>{
    const ms=person(id).records[distance]+[0,0,0,180,90,280][i]
    // These are the original opponents of Luca’s fictional timeline.
    // Other profiles have different sample times and no matching duel.
    const opponent=id===me&&runners.find(p=>p.id===['elena','jonas','elena',null,'jonas','tim'][i])
    const rival=opponent?{id:opponent.id,name:opponent.name}:undefined
    return {id:'sprint-'+i,distance,ms,rival,mode:['duel','ghost','duel','solo','duel','duel'][i],complete:true,eligible:i!==1&&i!==3,
      created:now-[1,5,21,54,93,164][i]*3600000,opponentMs:i===3?undefined:ms+[60,-40,70,0,-80,120][i],
      speed:distance*1200/ms,steps:Math.round(distance/2.1),
      points:Array.from({length:41},(_,k)=>({ms:Math.round(ms*k/40),m:distance*(k/40)**1.17}))}
  })
}
// Fictional rival positions in metres at each 5% of that runner's clock.
// Only an exact City history detail owns a second lane. No reconstruction
// from a result time, current record or navigation state.
const comparisons:Record<string,{name:string,timeMs:number,meters:number[]}>={
  'sprint-0':{name:'ElenaR',timeMs:10920,meters:[
    0,2.5,6.5,11.3,16.4,21.4,26.4,31.5,36.5,40.9,45.1,49.3,53.8,58.8,64.1,69.8,75.8,81.9,87.9,94,100]},
  'sprint-1':{name:'JonasM',timeMs:7170,meters:[
    0,1.1,3,5.3,7.8,10.4,13.1,15.8,18.7,21.7,24.9,28.7,32.7,36.7,40.6,44.5,48.2,51.4,54.4,57.2,60]},
  'sprint-2':{name:'ElenaR',timeMs:6230,meters:[
    0,1.4,3.9,6.4,9,11.5,14,16.5,19,21.5,23.8,25.6,27.4,29.5,31.9,34.6,37.5,40.6,43.7,46.9,50]},
  'sprint-4':{name:'JonasM',timeMs:7220,meters:[
    0,1.2,3.2,5.6,8.1,10.7,13.2,15.9,18.6,21.6,25,28.6,32.5,36.5,40.5,44.2,47.8,51.1,54.2,57.2,60]},
  'sprint-5':{name:'TimK',timeMs:11260,meters:[
    0,2.7,7.2,11.9,17,22.2,27.4,32.5,37.1,41.3,45.3,49.4,53.8,58.7,64,69.4,75.1,81.1,87.4,93.7,100]},
}
function cityReplay(run:ReturnType<typeof history>[number]){
  const track=comparisons[run.id]
  if(!track||track.name!==run.rival?.name||track.timeMs!==run.opponentMs||
    track.meters[track.meters.length-1]!==run.distance||!cityLooks[track.name])return
  const {timeMs,meters}=track
  const points=meters.map((m,i)=>({ms:Math.round(timeMs*i/(meters.length-1)),m}))
  return {ghost:{timeMs,points},rivalLook:{...cityLooks[track.name]}}
}
// Recreate the historical opponent from a local run ID only. A slower
// previous race is not replaced with the rival's current personal best.
export function cityRematch(id:unknown,distance:number){
  // Older history entries carry a pair of times. Match a known race
  // exactly, never use times supplied by navigation for the simulation.
  const legacy=id && typeof id==='object' && 'previous' in id && 'target' in id ? id : undefined
  const run=timeline.find(row=>row.distance===distance&&(legacy
    ? row.ms===legacy.previous&&row.opponentMs===legacy.target : row.id===id))
  if(!run?.rival||!run.opponentMs)return
  const race=arcadeRematch({previous:run.ms,target:run.opponentMs})
  if(!race)return
  const {name}=run.rival
  return {...race,id:run.id,ghost:{name,ms:race.ghost.ms},look:cityLooks[name]}
}
// Fictional strengths, independent of how the leaderboard is ordered.
const traits:Record<string,[acceleration:number,reaction:number,endurance:number,consistency:number,wins:number]>={
  jonas:[4.92,224,3420,95,18],
  [me]:[5.23,187,2840,134,18],
  elena:[4.76,209,5080,74,16],
  tim:[5.12,196,2860,158,19],
  mai:[4.65,231,4120,78,15],
  leo:[4.38,247,3760,129,12],
  nia:[4.83,205,3520,114,16],
  alex:[4.19,252,4620,143,13],
}
// Navigation carries only a roster key and origin. Resolve times locally so
// a copied state cannot invent opponents or change the simulated finish.
export function cityChallenge(source:unknown,distance:number){
  if(!source || typeof source!=='object' || !('id' in source) || ![50,60,100].includes(distance))return
  const p=runners.find(r=>r.id===source.id&&r.id!==me)
  if(!p)return
  const ranking='scope' in source
  const season=ranking && 'season' in source && source.season===true
  const scope=ranking&&typeof source.scope==='string'?source.scope:'global'
  const target=ranking?board(distance,scope,season).scores.find(r=>r.id===p.id)?.ms:p.records[distance]
  if(!target)return
  const ms=traits[p.id][1]
  return {runMs:target-ms,target,ghost:{name:p.name,ms},look:cityLooks[p.name],season,ranking}
}
function dna(id:string,speed:number){
  const [acceleration,reaction,endurance,consistency,wins]=traits[id]
  return {speed,acceleration,reaction,endurance,consistency,competition:wins/24}
}
function profile(id:string,distance:number,compare?:boolean){
  const p=person(id)
  const speeds=Object.fromEntries(Object.entries(p.records).map(([m,time])=>[m,Number(m)*1150/time]))
  const speed=speeds[distance]
  const current=dna(p.id,speed)
  const viewer=compare&&p.id!==me?dna(me,distance*1150/person(me).records[distance]):undefined
  const baseline={speed:speed*.91,acceleration:3.72,reaction:270,endurance:2650,consistency:176,competition:.54}
  const recent=history(id)
  return {...p,distance,speeds,listed:true,xp:2640,level:27,recent,h2h:{wins:3,losses:2,n:5},
    dna:{...current,spread:current.consistency,wins:current.competition*24,duels:24,streak:3},comparison:{current,baseline,viewer},
    form:recent.filter(run=>run.distance===distance).map(run=>run.ms).reverse(),
    medals:[['first-duel','Startklar','Erstes Duell gelaufen'],['record','Blitzstart','Neue persönliche Bestzeit'],
      ['triple-distance','Allrounder','Alle drei Distanzen geschafft'],['steady','Unbesiegt','Fünf Siege in Reihe']]
      .map(([id,name,description],i)=>({id,name,description,earned:i!==3,xp:(i+1)*25}))}
}
type Request={id?:string,distance?:number,scope?:string,season?:boolean,compare?:boolean}
export function localRead(action:string,{id=me,distance=100,scope,season,compare}:Request){
  switch(action){
    case 'session':return {id:me,name:person(me).name}
    case 'social.profile':return profile(id,distance,compare)
    case 'social.board':return board(distance,scope,season)
    case 'social.inbox':return {rooms:[{name:'Murr Crew',unread:3,muted:false}],invites:[],
      notices:[{name:'JonasM',ms:10740,distance:100}],next:nextEvent()}
    case 'summary':return {runs:history()}
    case 'run.read':
    case 'run.review':{
      const runs=history()
      const run=runs.find(r=>r.id===id)
      if(run){
        const prior=runs.filter(r=>r.distance===run.distance && r.created<run.created)
        const pb=prior.length?Math.min(...prior.map(r=>r.ms)):null
        const previous=Math.min(...prior.filter(r=>r.eligible).map(r=>r.ms))
        const rank=(ms:number)=>1+runners.filter(p=>p.id!==me && p.records[run.distance]<ms).length
        const review={complete:true,pb,...(run.eligible?{
          rank:rank(Math.min(previous,run.ms)),previous:Number.isFinite(previous)?rank(previous):null
        }:{})}
        if(action==='run.review')return review
        const replay=cityReplay(run)
        return replay?{...run,review,cityReplay:replay}:{...run,review}
      }
      break
    }
  }
  throw Error('Nur in der Web-Beta verfügbar.')
}
