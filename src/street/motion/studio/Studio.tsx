import {forwardRef} from 'react';
import {profileBody,type Identity,type Look} from '../settings';
import type {AthleteCataloguePart, StudioFrame} from './studioView.ts';
import TeamStudio from './TeamStudio';

export type StudioProps = Identity & { look:Look; frame:StudioFrame; faceTool:boolean; hairTool:boolean; covered:boolean; uncovered:boolean; onAvailable:(enabled:boolean)=>void; onTeamLoading:(loading:boolean)=>void };
export type Capture = { ready:()=>boolean; sample:(field:AthleteCataloguePart,look:Look)=>Promise<string|undefined>|undefined; remember:()=>void; rotate:()=>void; center:(frame:'body'|'welcome')=>void; thumbnail:()=>string|undefined };

// Only a change of athlete requires a new mesh. All clothing and portrait
// edits, including a return to the original outfit, reuse its live canvas.
export default forwardRef<Capture,StudioProps>(function Studio(props,ref){
  const id=profileBody(props.look);
  return <TeamStudio key={id} id={id} ref={ref} {...props}/>;
});
