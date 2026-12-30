import {lazy, Suspense, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Globe, LockKeyhole, ShieldAlert} from 'lucide-react';
import {sharedCourses, SharedCoursesUnavailable} from '../db/sharedCourses';
import {supabase} from '../lib/supabaseClient';
import {clearRouteHistory} from '../lib/accountRouteHistory';
import type {DraftCourse} from '../lib/sessionCourses';
import CourseDirectory, {courseCard} from '../street/CourseDirectory';
import CourseHeading from '../street/CourseHeading';
import Nav from '../street/ui/Nav';
import {CopyCourseCode,OpenCourseCode} from './SharedCourseCode';
import AccountCourseHistory, { UnavailableTraining } from './AccountCourseHistory';
import {useTrainingVisit} from './VisibleCourse';

const RouteMap = lazy(() => import('../street/RouteMap'));
const Elevation = lazy(() => import('../street/ui/Elevation'));
const Training = lazy(() => import('./AccountRouteTraining'));
type Account = {userId:string;sessionSignal:AbortSignal;beginAccountMutation:()=>()=>void};

type Owner = Account & {course:DraftCourse};
export function Publication(props:Owner){
  const [open,setOpen]=useState(false);
  // Mounted inside the owner's visible private detail only.
  if(props.sessionSignal.aborted)return null;
  return open?<OwnerAccess {...props}/>:<button type="button" className="aero-button rt-manage"
    onClick={()=>setOpen(true)}><Globe size={18}/> Freigabe verwalten</button>;
}

function OwnerAccess({course,userId,sessionSignal,beginAccountMutation}:Owner) {
  const [published,setPublished]=useState<string|null>(null);
  const [state,setState]=useState<'checking'|'ready'|'confirm'|'saving'|'unknown'|'missing'>('checking');
  const [notice,say]=useState('');
  const lifetime=useRef<AbortController>();
  const writing=useRef(false);

  async function read(signal:AbortSignal,expected?:string|null) {
    try {
      const {links}=await sharedCourses(supabase,userId,sessionSignal,{action:'mine'},signal);
      if(signal.aborted)return;
      const current=links.find(item=>item.course_id===course.id)?.id??null;
      if(expected && !current){
        setState('unknown');
        return;
      }
      setPublished(current);
      setState('ready');
      say(expected!==undefined && expected!==current?'Änderung nicht bestätigt. Prüfe die aktuelle Freigabe.':'');
    } catch(error) {
      if(!signal.aborted)setState(error instanceof SharedCoursesUnavailable?'missing':'unknown');
    }
  }
  useLayoutEffect(()=>{
    const request=lifetime.current=new AbortController();
    const stop=()=>request.abort();
    sessionSignal.addEventListener('abort',stop);
    if(!sessionSignal.aborted)void read(request.signal);
    return ()=>{sessionSignal.removeEventListener('abort',stop);stop();};
  },[course.id,userId,sessionSignal]);

  async function change(){
    const signal=lifetime.current?.signal;
    if(!signal || signal.aborted || sessionSignal.aborted || writing.current ||
      document.visibilityState!=='visible' || state!==(published?'ready':'confirm'))return;
    writing.current=true;
    setState('saving');
    say('');
    try{
      const current=beginAccountMutation();
      const id=published??crypto.randomUUID();
      const request=published?{action:'withdraw' as const,id}:{action:'publish' as const,id,course:course.id};
      // A timeout is ambiguous. Read ownership after either outcome and
      // never replay a publication or withdrawal automatically.
      try {await sharedCourses(supabase,userId,sessionSignal,request,signal);} catch { /* read back below */ }
      if(signal.aborted)return;
      current();
      await read(signal,published?null:id);
    }catch{if(!signal.aborted)setState('unknown');}
    finally{writing.current=false;}
  }

  if(state==='missing')return <p className="rt-retention">Freigaben sind hier noch nicht verfügbar.</p>;
  if(state==='unknown')return <><p role="alert" className="rt-retention">Sichtbarkeit nicht bestätigt.</p><button className="aero-button" onClick={()=>{
    const signal=lifetime.current?.signal;
    if(signal&&!signal.aborted){setState('checking');void read(signal);}
  }}>Freigabestatus erneut prüfen</button></>;
  if(state==='checking'||state==='saving')return <p role="status" className="rt-retention">Freigabe wird geprüft …</p>;
  return <section className="aero-glass st-box rt-sharing" aria-label="Sichtbarkeit">
    {published?<><strong><Globe size={20}/>Für RUNNIT-Mitglieder sichtbar</strong>
      <CopyCourseCode key={published} id={published} session={sessionSignal}/>
      <Link className="aero-button" to={'?id=shared-'+published}>Community-Ansicht</Link>
      <button className="aero-button" onClick={change}>Freigabe zurückziehen</button></>
    :state==='confirm'?<>
      <strong><Globe size={20}/>Diese Version freigeben?</strong>
      <p>Andere Mitglieder sehen den Namen und den genauen Weg mit Start und Ziel. Meide Privatadressen und prüfe den Weg vor Ort. Bereits angefertigte Kopien bleiben nach dem Widerruf bestehen.</p>
      <button className="aero-cta" onClick={change}>Jetzt freigeben</button>
      <button className="aero-button" onClick={()=>setState('ready')}>Privat behalten</button>
    </>:<><strong><LockKeyhole size={19}/>Nur für dich</strong>
      <button className="aero-button" onClick={()=>{say('');setState('confirm');}}>Strecke freigeben</button></>}
    {notice&&<p role="status">{notice}</p>}
  </section>;
}

// Keep every active share reachable, even if the original is outside the
// personal directory and its public link has fallen out of the recent feed.
function MyShares({userId,sessionSignal}:{userId:string;sessionSignal:AbortSignal}){
  const [open,toggle]=useState(false);
  const [links,setLinks]=useState<Awaited<ReturnType<typeof sharedCourses>>['links']>();
  const [failed,fail]=useState(false);
  const [limit,more]=useState(20);
  useLayoutEffect(()=>{
    if(!open||sessionSignal.aborted)return;
    const controller=new AbortController();
    const stop=()=>controller.abort();
    sessionSignal.addEventListener('abort',stop);
    sharedCourses(supabase,userId,sessionSignal,{action:'mine'},controller.signal).then(
      result=>{if(!controller.signal.aborted)setLinks(result.links);},
      ()=>{if(!controller.signal.aborted)fail(true);}
    );
    return ()=>{sessionSignal.removeEventListener('abort',stop);stop();};
  },[open,userId,sessionSignal]);
  return <div className="rt-share-list">
    <button type="button" className="aero-button" aria-expanded={open}
      onClick={()=>{setLinks(undefined);fail(false);toggle(!open);more(20);}}>Meine Freigaben</button>
    {open&&(failed?<p role="alert">Freigaben konnten nicht geladen werden.</p>:
      !links?<p role="status">Freigaben laden …</p>:
      !links.length?<p>Du hast keine Strecke freigegeben.</p>:<>
        {links.slice(0,limit).map(({id,course_id,name})=>
          <Link className="st-row rt-course" key={id} to={'?id='+course_id}
            aria-label={name+' verwalten'}><Globe size={19}/><span>{name}<small>Verwalten · {id.slice(-8)}</small></span></Link>)}
        {links.length>limit&&<button className="aero-button" onClick={()=>more(n=>n+20)}>Mehr anzeigen</button>}
      </>)}
  </div>;
}

type View = Account & {id:string|null;training:boolean};
export default function SharedRoutes(props:View) {
  const [attempt,retry]=useState(0);
  // Browsing already retires in StreetRoutesScreen. In training the slot
  // lease, not an offline event, determines when a run must end.
  return <main className="aero-page rt-page account-routes" data-route-view={props.training?'run':props.id?'detail':'directory'}>
    <div className="aero-wrap st-stack">
      <Community key={attempt} {...props} retry={()=>retry(n=>n+1)}/>
    </div>
    {!props.training&&<Nav userId={props.userId} account/>}
  </main>;
}

function Community({userId,sessionSignal,id,training,beginAccountMutation,retry}:View & {retry:()=>void}){
  const [rows,load]=useState<DraftCourse[]>();
  const [failed,fail]=useState(false);
  const [owner,manage]=useState<string>();
  const [report,confirm]=useState<'idle'|'ask'|'busy'|'error'>('idle');
  const navigate=useNavigate();
  const lifetime=useRef<AbortController>();
  const reporting=useRef(false);
  const publicId=id?.slice('shared-'.length);
  const course=rows?.[0];
  const visit=useTrainingVisit(sessionSignal,training);
  const holdRead=visit==='hidden' && !course;
  const review=useMemo(()=>training && course && publicId ? async (signal:AbortSignal)=>{
    const {courses}=await sharedCourses(supabase,userId,sessionSignal,{action:'get',id:publicId},signal);
    const latest=courses[0];
    return latest.name===course.name && latest.meters===course.meters &&
      JSON.stringify(latest.points)===JSON.stringify(course.points);
  } : undefined,[training,course,publicId,userId,sessionSignal]);
  useLayoutEffect(()=>{
    if(holdRead)return;
    const controller=lifetime.current=new AbortController();
    const {signal}=controller;
    const stop=()=>controller.abort();
    sessionSignal.addEventListener('abort',stop);
    async function fetchCourses(){
      try{
        const {courses}=await sharedCourses(supabase,userId,sessionSignal,id===null?{action:'list'}:{action:'get',id:publicId!},signal);
        if(signal.aborted)return;
        if(id && !training){
          const {links}=await sharedCourses(supabase,userId,sessionSignal,{action:'mine'},signal);
          if(signal.aborted)return;
          manage(links.find(link=>link.id===publicId)?.course_id);
        }
        load(courses.map(c=>({...c,id:'shared-'+c.id})));
      }catch{if(!signal.aborted)fail(true);}
    }
    if(!sessionSignal.aborted)void fetchCourses();
    return ()=>{sessionSignal.removeEventListener('abort',stop);stop();};
  },[userId,id,publicId,training,sessionSignal,holdRead]);

  const cards=useMemo(()=>rows?.map(c=>courseCard(c,'Community',false))??[],[rows]);
  const stops=useMemo(()=>course&&[course.points[0],course.points[course.points.length-1]],[course]);
  if(holdRead)return null;
  // Hide the path and its actions immediately. A lost acknowledgement can
  // mean this version is already blocked for the reporting account.
  if(report==='busy'||report==='error')return <section className="aero-glass st-box rt-sharing rt-disconnected">
    {report==='busy'?<p role="status">Meldung wird gesendet …</p>:<>
      <p role="alert">Meldung nicht bestätigt. Die Strecke bleibt bis zur Prüfung ausgeblendet.</p>
      <button className="aero-cta" onClick={retry}>Zugriff erneut prüfen</button>
      <Link className="aero-button" to="/routes?discover=1">Community-Strecken</Link>
    </>}
  </section>;
  if(failed || (rows && id && !course))return <section className="aero-glass st-box rt-sharing">
    <h1>{id?'Strecke nicht verfügbar':'Community-Strecken nicht verfügbar'}</h1>
    {!id&&<>
      <OpenCourseCode session={sessionSignal}/>
      <MyShares userId={userId} sessionSignal={sessionSignal}/>
    </>}
    <button className="aero-button" onClick={retry}>Erneut prüfen</button>
    {id && !training && <UnavailableTraining id={id} session={sessionSignal}/>}
    <Link className="aero-button" to="/routes">Meine Strecken</Link>
  </section>;
  if(!rows)return <p role="status" className="rt-retention">Strecken laden …</p>;
  if(!id)return <CourseDirectory community cards={cards} sessionSignal={sessionSignal}>
    <p>Bis zu 50 neue Freigaben. Prüfe jeden Weg vor Ort.</p>
    <OpenCourseCode session={sessionSignal}/>
    <MyShares userId={userId} sessionSignal={sessionSignal}/>
  </CourseDirectory>;
  if(!course)return null;
  // Keep the access check mounted while the selected view loads. Hiding
  // Community itself would restart its layout effect and read the share twice.
  const loading=<p role="status">Streckenansicht lädt …</p>;
  if(training)return <Suspense fallback={loading}><Training course={course} visit={visit} userId={userId} sessionSignal={sessionSignal}
    beginAccountMutation={beginAccountMutation} reviewOnReturn={review} verifyAccess={async signal=>{
      // The owner can withdraw while the runner reads the safety notice.
      // Discard the old preview before any GPS or slot request on failure.
      try{
        if(review && await review(signal))return true;
      }catch{ /* a missing or inconclusive read cannot admit the attempt */ }
      if(!signal.aborted && !sessionSignal.aborted){load(undefined);fail(true);}
      return false;
    }}/></Suspense>;

  async function sendReport(){
    const signal=lifetime.current?.signal;
    if(!publicId || !signal || signal.aborted || sessionSignal.aborted || owner || reporting.current ||
       report!=='ask' || document.visibilityState!=='visible')return;
    reporting.current=true;
    confirm('busy');
    try{
      const current=beginAccountMutation();
      await sharedCourses(supabase,userId,sessionSignal,{action:'report',id:publicId},signal);
      if(signal.aborted)return;
      current();
      clearRouteHistory(sessionSignal,'shared-'+publicId);
      navigate('/routes?discover=1',{replace:true});
    }catch{if(!signal.aborted)confirm('error');}
    finally{reporting.current=false;}
  }
  return <Suspense fallback={loading}>
    <CourseHeading course={course} visibility="Community" editable={false}/>
    <RouteMap userId={userId} points={course.points} stops={stops} requireMapConsent sessionSignal={sessionSignal}/>
    <p className="rt-retention">Von Mitgliedern geteilt. Prüfe den Weg vor Ort. Bei Gefahr abbrechen.</p>
    <AccountCourseHistory course={course} userId={userId} sessionSignal={sessionSignal}/>
    <Elevation points={course.points} sessionSignal={sessionSignal}/>
    {owner?<Link className="aero-button" to={'?id='+owner}>Freigabe verwalten</Link>:
      <section className="aero-glass st-box rt-sharing">
        {report==='ask'?<>
          <p>Eine unsichere Strecke oder private Adresse entdeckt? Die Meldung blendet diese Version für dich aus.</p>
          <button className="aero-cta" onClick={sendReport}>Melden und ausblenden</button>
          <button className="aero-button" onClick={()=>confirm('idle')}>Abbrechen</button>
        </>:<button className="aero-button" onClick={()=>confirm('ask')}>
          <ShieldAlert size={18}/>Strecke melden
        </button>}
      </section>}
  </Suspense>;
}
