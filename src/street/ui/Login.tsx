import { sprintRouteRedirect } from '../../lib/sprintNavigation'
import {useEffect,useState,type ReactNode} from 'react'
import {Link,Navigate,useSearchParams} from 'react-router-dom'
import {ArrowLeft,ChevronRight,Eye,EyeOff} from 'lucide-react'
import {getAccountDisplayNameError,normalizeDisplayName} from '../../lib/accountProfile'
import {requestedSprint} from '../../lib/sprintDistance'
import {api} from '../api'

function publicDestination(pathname:string,search:string){
  // Never carry private route, room, post or runner IDs to another login.
  // The direct conversation is bound to the old runner. Sending the
  // next account to a public map would silently change the audience.
  if(pathname==='/map'&&new URLSearchParams(search).has('private'))return '/rivals'
  const distance=requestedSprint(search)
  const ghost=pathname==='/ghost-run'
  const mode=new URLSearchParams(search).get('mode')==='ghost'?'ghost':'solo'
  return pathname==='/map'?'/map?distance='+distance:ghost?
    '/ghost-run?mode='+mode+'&distance='+distance:'/'
}

function loginDestination(next:string|null){
  const candidate=next?.startsWith('/') && /^\/[a-z0-9-]+(?:\?[a-zA-Z0-9&=_-]+)?$/.test(next)?next:'/'
  const [route,query='']=candidate.split('?')
  const target=sprintRouteRedirect(route,query)??candidate
  const [path,search='']=target.split('?')
  const sprint=path==='/ghost-run'||path==='/map'
  const mode=path==='/map'?'1v1':new URLSearchParams(search).get('mode')==='ghost'?'Ghost':'Solo'
  const distance=requestedSprint(search)
  const back=sprint?'/races?distance='+distance+'&mode='+(mode==='1v1'?'live':mode.toLowerCase()):'/'
  return {target,sprint,mode,distance,back,publicTarget:publicDestination(path,search)}
}

// The hard reload retires the guest's account lifetime. Keep a one-use
// comparison in this history entry only, never a password, token or raw ID.
// It cannot authenticate anyone. The HTTP-only cookie is authoritative.
async function accountTag(id:string,nonce:string){
  const bytes=new TextEncoder().encode(nonce+'|'+id)
  const digest=await crypto.subtle.digest('SHA-256',bytes)
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
}
export type SignInCheck={nonce:string;tag:string;registered:boolean}

export function ConfirmLogin({check,id,offline}:{check:SignInCheck;id?:string;offline:boolean}){
  const [query]=useSearchParams()
  const {target,sprint,mode,distance,publicTarget}=loginDestination(query.get('next'))
  const [matches,setMatches]=useState<boolean>()
  useEffect(()=>{
    if(!id)return
    let cancelled=false
    accountTag(id,check.nonce).then(tag=>{
      if(!cancelled)setMatches(tag===check.tag)
    },()=>{if(!cancelled)setMatches(false)})
    return ()=>{cancelled=true}
  },[id,check])
  if(id&&matches===undefined)return <main className="aero-page st-center st-loading" role="status">Sitzung wird geprüft …</main>
  if(id&&matches)return <Navigate to={target} replace/>
  const changed=!!id
  return <SessionMessage label={sprint?mode+' · '+distance+' m':'Street Rivals'}>
    <h1>{changed?'Konto gewechselt':offline?'Verbindung fehlt':'Sitzung fehlt'}</h1>
    {changed?<p>Ein anderes Testkonto ist aktiv. Dein vorheriges Ziel wurde verworfen.</p>:<>
      <p>{check.registered?'Dein Testkonto wurde erstellt.':'Deine Anmeldung wurde bestätigt.'} {offline?
        'Der Testserver antwortet gerade nicht.': 'Die Vorschau findet die Sitzung gerade nicht. Das kann nach einem Serverwechsel passieren.'}</p>
      <button type="button" className="aero-cta" onClick={()=>window.location.reload()}>Sitzung erneut prüfen <ChevronRight size={18}/></button>
    </>}
    <button type="button" className="st-switch" onClick={()=>window.location.replace(
      changed?'/profile':'/login?next='+encodeURIComponent(publicTarget)
    )}>{changed?'Zum aktuellen Profil':'Anders anmelden'}</button>
  </SessionMessage>
}

function SessionMessage({label,children}:{label:string;children:ReactNode}){
  return <main className="aero-page st-login st-confirm">
    <div className="aero-wrap">
      <img className="st-brand" src="/street/wordmark.svg" alt="RUNNIT"/>
      <section className="aero-glass st-box" role="alert">
        <small>Web-Beta · {label}</small>
        {children}
      </section>
    </div>
  </main>
}

export function ExpiredSession({pathname,search}:{pathname:string;search:string}){
  const destination=publicDestination(pathname,search)
  const {sprint,mode,distance}=loginDestination(destination)
  return <SessionMessage label={sprint?mode+' · '+distance+' m':'Street Rivals'}>
    <h1>Testsitzung unterbrochen</h1>
    <p>Du wurdest abgemeldet oder das Konto hat gewechselt. Prüfe, wer angemeldet ist.</p>
    <button type="button" className="aero-cta" onClick={()=>window.location.replace('/login?next='+encodeURIComponent(destination))}>
      {pathname==='/ghost-run'?'Anmeldung neu laden':'Konto prüfen'} <ChevronRight size={18}/>
    </button>
    <button type="button" className="st-switch" onClick={()=>window.location.replace('/')}>Zur Startseite</button>
  </SessionMessage>
}

export function Login(){
  const [query]=useSearchParams()
  const register=query.get('register')==='1'
  const [error,warn]=useState('')
  const [busy,lock]=useState(false)
  const [confirmed,markConfirmed]=useState(false)
  const [visible,reveal]=useState(false)
  const {target,sprint,mode,distance,back}=loginDestination(query.get('next'))
  return <main className="aero-page st-login">
    <div className="aero-wrap">
      <Link to={back} onClick={e=>{if(busy)e.preventDefault()}} className="aero-glass st-back"><ArrowLeft size={18}/>{sprint?'Rennen':'Home'}</Link>
      <img className="st-brand" src="/street/wordmark.svg" alt="RUNNIT"/>
      {confirmed?<section className="aero-glass st-box" role="alert">
        <h1>{register?'Testkonto erstellt':'Anmeldung bestätigt'}</h1>
        <p>Die automatische Prüfung ist fehlgeschlagen. Prüfe dein Profil vor dem Start.</p>
        <a className="aero-cta" href="/profile">Zum Profil <ChevronRight size={18}/></a>
      </section>:<form className="aero-glass st-box" onSubmit={async e=>{
        e.preventDefault()
        if(busy)return
        const form=e.currentTarget
        const destination=window.location.href
        const fd=new FormData(form)
        const name=normalizeDisplayName(String(fd.get('name')))
        const invalid=getAccountDisplayNameError(name)
        if(invalid){warn(invalid);return}
        warn('');lock(true)
        let id:string
        try{
          const result=await api<{id:string}>(register?'register':'login',{name,password:fd.get('password')})
          id=result?.id
        }catch(e){warn(e.message);lock(false);return}
        // A successful POST must never lead to a second registration, even
        // if the local browser cannot write its history or compute a tag.
        try{
          form.reset()
          if(!id){markConfirmed(true);return}
          const nonce=crypto.randomUUID()
          const signInCheck:SignInCheck={nonce,tag:await accountTag(id,nonce),registered:register}
          if(!form.isConnected||destination!==window.location.href){
            window.location.reload()
            return
          }
          window.history.replaceState({...window.history.state,signInCheck},'')
          window.location.reload()
        }catch{markConfirmed(true)}
      }}>
        <small>WEB-BETA · {sprint?mode+' · '+distance+' m':'STREET RIVALS'}</small>
        <h1 className="aero-title">{register?'Konto erstellen':'Anmelden'}</h1>
        <label>Runner-Name<input name="name" autoComplete="username" required minLength={3} maxLength={24} placeholder="Dein Spitzname"/></label>
        <div className="st-password">
          <label htmlFor="test-secret">Testpasswort</label>
          <input id="test-secret" name="password" type={visible?'text':'password'} autoComplete={register?'new-password':'current-password'} minLength={8} maxLength={128} required placeholder="Mindestens 8 Zeichen"/>
          <button type="button" onClick={()=>reveal(!visible)} aria-label={visible?'Passwort ausblenden':'Passwort anzeigen'}>
            {visible?<EyeOff size={20}/>:<Eye size={20}/>}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="aero-cta">{busy?'Einen Moment …':register?'Konto erstellen':'Anmelden'} <ChevronRight size={18}/></button>
        <Link className="st-switch" onClick={e=>{if(busy)e.preventDefault();else{warn('');reveal(false)}}} to={'/login?register='+(register?'0':'1')+'&next='+encodeURIComponent(target)}>
          {register?'Ich habe ein Testkonto':'Neues Testkonto'}</Link>
        <p>Nur Testdaten verwenden. Ein Serverneustart löscht Testkonten und Läufe.</p>
      </form>}
    </div>
  </main>
}
