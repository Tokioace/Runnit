import {readPref,writePref} from '../street/motion/settings.ts';

export type ChatPoint=Readonly<{x:number;y:number}>;
type Area={width:number;height:number};
const remembered=new WeakMap<AbortSignal,ChatPoint>();
const unit=(n:number)=>Math.min(1,Math.max(0,n));

// Coordinates refer to the free travel inside the safe area, excluding
// the button diameter and the navigation bar. No viewport or account data.
export function chatPosition(userId:string,session:AbortSignal):ChatPoint|undefined {
  if(session.aborted)return;
  const cached=remembered.get(session);
  if(cached)return cached;
  try {
    const point=JSON.parse(readPref(userId,'chatPosition')??'null');
    if(point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
       unit(point.x)===point.x && unit(point.y)===point.y)return {x:point.x,y:point.y};
  } catch { /* Invalid device preferences fall back to a clear spot. */ }
}

export function saveChatPosition(userId:string,session:AbortSignal,{x,y}:ChatPoint) {
  if(session.aborted || !Number.isFinite(x) || !Number.isFinite(y))return;
  const point={x:unit(x),y:unit(y)};
  remembered.set(session,point);
  writePref(userId,'chatPosition',JSON.stringify(point));
}

export function moveChat(point:ChatPoint,dx:number,dy:number,{width,height}:Area):ChatPoint {
  return {
    x:width>0 ? unit(point.x+dx/width) : point.x,
    y:height>0 ? unit(point.y+dy/height) : point.y,
  };
}

export function chatMenu(path:string,query:URLSearchParams) {
  if(path==='/routes' && query.has('run'))return false;
  if(path==='/rivals' && query.get('chat')==='1')return false;
  return ['/leaderboard','/profile','/runner','/dna','/stats','/races','/map','/routes',
    '/rivals','/settings','/ghost-run'].includes(path);
}
