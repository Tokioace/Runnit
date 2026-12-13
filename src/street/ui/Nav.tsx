import { cityMode } from '../city/mode'
import { MapPin, X, Headphones } from 'lucide-react'
import { letsRace } from '../motion/announcer'
import { House, Trophy, UserRound, UsersRound } from 'lucide-react';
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
  { href: '/races', label: 'Rennen', icon: RaceFlag, also: ['/routes', '/map', '/ghost-run'] },
  { href: '/leaderboard', label: 'Rangliste', icon: Trophy, also: [] },
  { href: '/rivals', label: 'Rivalen', icon: UsersRound, also: ['/community-profile'] },
  { href: '/profile', label: 'Profil', icon: UserRound, also: ['/runner', '/stats', '/coach', '/settings'] },
];

export default function Nav({userId}:{userId?:string}) {
  const { pathname } = useLocation();
  const ownProfile = userId && pathname==='/community-profile/'+encodeURIComponent(userId);
  const base = ownProfile ? '/profile' : '/' + pathname.split('/')[1];
  return (
    <div className="aero-base">
      {cityMode&&<div className="city-switch">
        <Link to="/map"><MapPin size={16}/>Karte</Link>
        <Link to="/settings" aria-label="Sound einstellen"><Headphones size={17}/>Sound</Link>
        <a href="/" onClick={e=>{e.preventDefault();window.location.replace('/')}}>Demo beenden <X size={15}/></a>
      </div>}
      <nav className="aero-dock" aria-label="Hauptnavigation">
      {tabs.map(({ href, label, icon: Icon, also }) => {
        const active = href === base || also.includes(base);
        return (
          <Link key={href} onClick={href==='/races'?letsRace:undefined} to={href} aria-current={active ? 'page' : undefined}>
            <Icon size={22} strokeWidth={active ? 2.6 : 2} aria-hidden />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav></div>
  );
}
