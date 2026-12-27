import { cityMode } from '../city/mode'
import { requestedSprint } from '../../lib/sprintDistance'
import { sprintSelection, sprintMenuDistance, watchSprint } from './sprintSelection'
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { letsRace } from '../motion/announcer'
import { House, Trophy, UserRound, UsersRound, MapPin, X, Headphones, Gamepad2, LogOut } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

function RaceFlag({size}:{size:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <g transform="skewX(-11) translate(3 0)">
      <path d="M1 22V2" stroke="currentColor" strokeLinecap="round" strokeWidth="2"/>
      <path d="M2 3Q6 1 11 3T20 3V15Q16 17 11 15T2 15Z" stroke="currentColor" fill="none" strokeLinejoin="round"/>
      <path d="M2 3Q4 2 6.5 2V6Q4 6 2 7ZM6.5 6Q9 6 11 7V11Q9 10 6.5 10ZM11 3Q13 4 15.5 4V8Q13 8 11 7ZM15.5 8Q18 8 20 7V11Q18 12 15.5 12ZM2 11Q4 10 6.5 10V14Q4 14 2 15ZM11 11Q13 12 15.5 12V16Q13 16 11 15Z"/>
    </g>
  </svg>
}

const tabs = [
  { href: '/', label: 'Home', icon: House, also: ['/home', '/dashboard'] },
  { href: '/map', label: 'Karte', icon: MapPin, also: [] },
  { href: '/races', label: 'Rennen', icon: RaceFlag, also: ['/routes', '/ghost-run'] },
  { href: '/leaderboard', label: 'Rangliste', icon: Trophy, also: [] },
  { href: '/rivals', label: 'Rivalen', icon: UsersRound, also: ['/community-profile'] },
  { href: '/profile', label: 'Profil', icon: UserRound, also: ['/runner', '/dna', '/stats', '/coach', '/settings'] },
];

// Suspense replaces its fallback during the same commit. Transfer only
// focus held within that dock, never focus from the page or another route.
function useLoadingDock(loading: boolean) {
  const dock = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = dock.current;
    if (!loading || !node) return;
    const path = window.location.pathname + window.location.search;
    return () => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLAnchorElement) || !node.contains(focused)) return;
      const label = focused.getAttribute('aria-label');
      queueMicrotask(() => {
        if (node.isConnected || document.activeElement !== document.body ||
            window.location.pathname + window.location.search !== path) return;
        const links = document.querySelectorAll<HTMLAnchorElement>('.aero-dock a[aria-label]');
        Array.from(links).find(link => link.getAttribute('aria-label') === label)?.focus({preventScroll:true});
      });
    };
  }, [loading]);
  return dock;
}

export default function Nav({userId,account=false,loading=false}:{userId?:string;account?:boolean;loading?:boolean}) {
  const dock = useLoadingDock(loading);
  const { pathname, search, state } = useLocation();
  const reserved=pathname==='/map'&&new URLSearchParams(search).has('private');
  // Home changes its selection in place. Keep the link current without scrolling.
  // An old map link with no valid distance opens at 50 m. Tapping the
  // active tab must not silently replace that choice with a saved sprint.
  const distance = useSyncExternalStore(watchSprint, () => pathname === '/map' ? requestedSprint(search) : sprintSelection(
    pathname === '/' || pathname === '/home' ? '' : search,
    pathname === '/races' ? sprintMenuDistance : undefined
  ).distance);
  const map = reserved?pathname+search:'/map?distance='+distance;
  const mapHref = account || userId || cityMode ? map : '/login?next='+encodeURIComponent(map);
  const panel = useRef<HTMLDialogElement>(null);
  const close = () => panel.current?.close();
  const ownProfile = userId && pathname==='/community-profile/'+encodeURIComponent(userId);
  const base = ownProfile ? '/profile' : '/' + pathname.split('/')[1];
  return (
    <div className="aero-base">
      <nav ref={dock} className="aero-dock" aria-label="Hauptnavigation">
        {tabs.map(({ href, label, icon: Icon, also }) => {
          const active = href === base || also.includes(base);
          const pending = loading && href === pathname;
          return (
            <Link key={href} onClick={pending ? event=>{
              if(event.button===0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) event.preventDefault();
            } : href==='/races'?letsRace:undefined} state={reserved&&href==='/map'?state:undefined} to={href==='/map'?mapHref:account && href==='/'?'/home':href} aria-label={label} aria-current={active ? 'page' : undefined}>
              <Icon size={22} strokeWidth={active ? 2.6 : 2} aria-hidden />
              <span>{label==='Rangliste'?<>Rang<span className="dock-suffix">liste</span></>:label}</span>
            </Link>
          );
        })}
        {cityMode && <button className="city-toggle" type="button" aria-haspopup="dialog"
          aria-label="Demo-Menü" onClick={()=>panel.current?.showModal()}>
          <Gamepad2 size={22} aria-hidden/><span>Demo</span>
        </button>}
      </nav>
      {cityMode && <dialog key={pathname} ref={panel} className="city-switch" aria-labelledby="city-title"
        onClick={e=>{if(e.target===e.currentTarget) close()}}>
        <div>
          <header><h2 id="city-title">City Demo</h2>
            <button type="button" aria-label="Menü schließen" onClick={close}><X size={23}/></button>
          </header>
          <p>Alle Zeiten, Chats und Events sind fiktiv.</p>
          <Link to="/intro" onClick={close}><Gamepad2 size={22} aria-hidden/>Intro abspielen</Link>
          <Link to="/settings" onClick={close}><Headphones size={22} aria-hidden/>Sound einstellen</Link>
          <a href="/" onClick={e=>{e.preventDefault();window.location.replace('/')}}><LogOut size={21} aria-hidden/>Demo beenden</a>
        </div>
      </dialog>}
    </div>
  );
}
