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
  socialTitle?:Bounds;
  map?:Bounds;
  rail?:Bounds;
  ranking?:boolean;
  eventPanel?:Bounds;
  course?:Bounds;
  mapTools?:readonly Bounds[];
  studio?:{header:Bounds;gallery:Bounds;sets:Bounds};
};

// Keep the user's preferred point across menus and rotation. Only project a
// resting button that would actually cover one of these corner controls.
export function clearChatCorner(point:ChatPoint,corner?:ChatCorner):ChatPoint {
  if(!corner)return point;
  const {area,diameter,crew,map}=corner;
  if(!area.width || !area.height || !diameter)return point;
  const x=area.left+point.x*area.width,y=area.top+point.y*area.height;
  // The default bubble can mask duel results, contact filters or Crew controls.
  // Use the free space beside the title only for the default position.
  if(corner.socialTitle && point.x===chatSpawn.x && point.y===chatSpawn.y){
    const center=(corner.socialTitle.top+corner.socialTitle.bottom)/2;
    // On small phones the bubble is taller than the title. Keep its tail
    // above the row of links that follows the heading.
    const top=Math.min(center-diameter/2,corner.socialTitle.bottom-diameter-6);
    return {x:1,y:unit((top-area.top)/area.height)};
  }
  // Include the tail and reserve the badge footprint even with no unread mail.
  const overlaps=(box?:Bounds,left=x,top=y)=>box && left-4<box.right && left+diameter+5>box.left &&
    top-6<box.bottom && top+diameter+4>box.top;
  // A rotation can put the same saved position on a different control.
  // Reserve the entire tool column (the compass can sit below the 3D button).
  const {eventPanel:panel,mapTools=[]}=corner;
  if(overlaps(panel) || mapTools.some(box=>overlaps(box))){
    const right=area.left+area.width;
    const clear=(left:number,top:number)=>!overlaps(panel,left,top) &&
      !mapTools.some(box=>overlaps(box,left,top));
    const course=corner.course;
    if(course){
      // In the editor, moving below the tool column would cover the next
      // form row. Prefer the fixed left margin under Locate, above the scale.
      const edge=Math.min(right,Math.max(area.left,course.left+9));
      const first=Math.max(area.top,course.top+10);
      const last=Math.min(area.top+area.height,course.bottom-diameter-28);
      const slots=[first,last,...mapTools.map(box=>box.bottom+12)].sort((a,b)=>a-b);
      for(const top of slots)if(top>=first && top<=last && clear(edge,top))
        return moveChat(point,edge-x,top-y,area);
      // When A or B fills that margin, try the gap next to the zoom tools.
      const inset=Math.min(right,course.right-66-diameter);
      for(const top of slots)if(inset>=area.left && top>=first && top<=last && clear(inset,top))
        return moveChat(point,inset-x,top-y,area);
      // After scrolling the whole map offscreen, keep inputs and save
      // controls reachable using a gap on either side of the visible form.
      for(const left of point.x<.5?[area.left,right]:[right,area.left])
        for(const top of [area.top,...slots])
          if(top>=area.top && top<=area.top+area.height && clear(left,top))
            return moveChat(point,left-x,top-y,area);
    }
    const onCard=panel && overlaps(panel);
    const sideCard=panel && right-8>=panel.right;
    if(onCard && sideCard && clear(right,area.top+area.height*chatSpawn.y))
      return chatSpawn;
    const left=onCard?(sideCard || point.x>=.5?right:area.left):x;
    const below=Math.max(...mapTools.map(box=>box.bottom))+10;
    if(mapTools.length && below<=area.top+area.height && clear(left,below))
      return moveChat(point,left-x,below-y,area);
    // A tile-only warning is docked at the bottom, leaving room between
    // the two rows of camera controls and the warning itself.
    if(!panel && !course)for(const top of mapTools.map(box=>box.bottom+10).sort((a,b)=>a-b))
      if(top>=area.top && top<=area.top+area.height && clear(left,top))
        return moveChat(point,left-x,top-y,area);
    // A compact portrait may not fit a full bubble between tools and card.
    // Stay on a free outer edge above it, without moving onto the beacon.
    const above=Math.max(area.top,(panel?.top??y+diameter+12)-diameter-12);
    for(const edge of point.x<.5?[area.left,right]:[right,area.left])
      if(clear(edge,above))return {x:edge===right?1:0,y:unit((above-area.top)/area.height)};
    // In landscape the Ghost actions can fill the right column, while the
    // distance picker on the left overlaps the same height. Try the gaps
    // between controls on the opposite edge before keeping an overlap.
    if(!panel && !course){
      const opposite=point.x<.5?right:area.left;
      const slots=[area.top,...mapTools.flatMap(box=>[box.bottom+10,box.top-diameter-8])];
      for(const top of slots.sort((a,b)=>Math.abs(a-y)-Math.abs(b-y)))
        if(top>=area.top && top<=area.top+area.height && clear(opposite,top))
          return moveChat(point,opposite-x,top-y,area);
    }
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
  // The default position would cover the podium. A dragged position is
  // projected into the free title slot only if it blocks the controls.
  if(corner.ranking){
    if(point.x===chatSpawn.x && point.y===chatSpawn.y)return {x:1,y:0};
    const rail=corner.rail;
    if(rail && overlaps(rail)){
      // In landscape the toolbar is in the left column. Keep the saved
      // horizontal position when a rotation brings it across that column.
      if(rail.right<area.left+area.width*.75 && rail.top>area.top+diameter+5)
        return {x:point.x,y:0};
      return {x:1,y:0};
    }
  }
  return point;
}

export function chatMenu(path:string,query:URLSearchParams) {
  if(path==='/routes' && query.has('run'))return false;
  if(path==='/rivals' && (query.get('chat')==='1' || (['contacts','crew'].includes(query.get('tab')??'') && query.get('open')==='inbox')))return false;
  return ['/leaderboard','/profile','/runner','/dna','/stats','/races','/map','/routes',
    '/rivals','/settings','/ghost-run'].includes(path);
}
