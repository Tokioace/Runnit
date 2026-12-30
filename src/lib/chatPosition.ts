import {readPref,writePref} from '../street/motion/settings.ts';

export type ChatPoint=Readonly<{x:number;y:number}>;
type Area={width:number;height:number};
// The dock is outside this rectangle. 54% of the remaining travel puts
// the centre a little above halfway down the display, on the right.
export const chatSpawn:ChatPoint={x:1,y:.54};
export const holdToDismissMs=450;
export function insideChatTarget(start:ChatPoint,area:Area,dx=0,dy=0) {
  // The target centre is 14px above the lowest reachable button centre.
  // Use unclamped travel here. Dragging past the target onto the navigation
  // bar must disarm it, even when the visible bubble has hit its lower limit.
  return Math.hypot((start.x-.5)*area.width+dx,(start.y-1)*area.height+14+dy)<=44;
}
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

type Bounds=Pick<DOMRectReadOnly,'left'|'right'|'top'|'bottom'>;
export type ChatCorner={
  area:Area & Pick<Bounds,'left'|'top'>;
  diameter:number;
  crew?:Bounds;
  map?:Bounds;
  routes?:Bounds;
  hundred?:Bounds;
  results?:Bounds;
  eventPanel?:Bounds;
  studio?:{header:Bounds;gallery:Bounds;sets:Bounds};
};

// Keep the user's preferred point across menus and rotation. Only project a
// resting button that would actually cover one of these corner controls.
export function clearChatCorner(point:ChatPoint,corner?:ChatCorner):ChatPoint {
  if(!corner)return point;
  const {area,diameter,crew,map,routes,hundred,results}=corner;
  if(!area.width || !area.height || !diameter)return point;
  const x=area.left+point.x*area.width,y=area.top+point.y*area.height;
  // Include the tail and reserve the badge footprint even with no unread mail.
  const overlaps=(box?:Bounds,left=x,top=y)=>box && left-4<box.right && left+diameter+5>box.left &&
    top-6<box.bottom && top+diameter+4>box.top;
  // Keep the entire close button clear, not just its centre. Project only
  // while the card is open. Leave the light in the middle of the map free.
  const panel=corner.eventPanel;
  if(panel && overlaps(panel)){
    const right=area.left+area.width;
    if(right-8>=panel.right)return chatSpawn;
    const above=panel.top-diameter-12;
    return {x:point.x<.5?0:1,y:unit((above-area.top)/area.height)};
  }
  // Keep the entire swatch strip and collection button usable. This slot
  // is under the model switch and next to the gallery, above the portrait.
  // Never write this screen-specific adjustment to the user's preference.
  const studio=corner.studio;
  if(studio && (overlaps(studio.gallery)||overlaps(studio.sets))){
    const left=studio.gallery.left-diameter-7,top=studio.header.bottom+8;
    if(left>=area.left && top<=area.top+area.height && !overlaps(studio.sets,left,top))
      return moveChat(point,left-x,top-y,area);
  }
  if(crew && overlaps(crew)){
    const below=crew.bottom+9;
    if(!map || !overlaps(map,x,below))return moveChat(point,0,below-y,area);
    // Short Home layouts leave too little room above the map button.
    return moveChat(point,Math.min(crew.left,map.left)-diameter-8-x,0,area);
  }
  if(map && overlaps(map)){
    const above=map.top-diameter-7;
    const top=above>=area.top && !overlaps(crew,x,above) ? above : map.bottom+9;
    return moveChat(point,0,top-y,area);
  }
  // The duel button, rank and medals share one scrolling panel. Keep the
  // default orb in the reserved slot beside Routes instead of chasing each
  // row as it scrolls. A manually placed orb keeps its preferred position.
  if(routes && hundred && point.x===chatSpawn.x && point.y===chatSpawn.y && overlaps(results)){
    const right=area.left+area.width;
    if(!overlaps(routes,right,area.top) && !overlaps(hundred,right,area.top))return {x:1,y:0};
  }
  if(routes && hundred && (overlaps(routes) || overlaps(hundred))){
    const left=Math.max(x,routes.right+7),top=Math.min(y,hundred.top-diameter-7);
    if(left<=area.left+area.width && top>=area.top)return moveChat(point,left-x,top-y,area);
    // At larger text sizes the upper-right gap can be narrower than the orb.
    return moveChat(point,0,Math.max(routes.bottom,hundred.bottom)+9-y,area);
  }
  return point;
}

export function chatMenu(path:string,query:URLSearchParams) {
  if(path==='/routes' && query.has('run'))return false;
  if(path==='/rivals' && query.get('chat')==='1')return false;
  return ['/leaderboard','/profile','/runner','/dna','/stats','/races','/map','/routes',
    '/rivals','/settings','/ghost-run'].includes(path);
}
