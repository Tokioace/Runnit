import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Crown, Dna, MessageCircleMore, Shield, Swords, UsersRound } from 'lucide-react';
import { Screen } from '../street/social/RankingUI';
import '../styles/accountSocial.css';

type Section='contacts'|'calendar'|'crew';

// Keep the four destinations on the hub and the Crew and calendar screens.
// The inbox opens the conversation picker without selecting a recipient.
export function RivalNav({current}:{current?:Section}){
  return <nav className="rival-nav" aria-label="Rivalen">
    <Link to="/rivals?tab=contacts&open=inbox" state={{fromRivals:true}}>
      <MessageCircleMore size={22} aria-hidden/>Chat-Lobby<span className="rival-nav-count rival-inbox-count"/>
    </Link>
    <Link to="/rivals?tab=contacts" aria-current={current==='contacts'?'page':undefined}
      aria-label="Kontakte" aria-describedby={current?undefined:'rival-requests'}>
      <UsersRound size={22} aria-hidden/>Kontakte
      {!current && <span id="rival-requests" className="rival-nav-count rival-request-count"/>}
    </Link>
    <Link to="/rivals?tab=crew" aria-current={current==='crew'?'page':undefined}>
      <Shield size={22} aria-hidden/>Crews
    </Link>
    <Link to="/rivals?tab=calendar" aria-current={current==='calendar'?'page':undefined}
      aria-label="Termine" aria-describedby={current?undefined:'rival-plans'}>
      <CalendarDays size={21} aria-hidden/>Termine
      {!current && <span id="rival-plans" className="rival-nav-count rival-plan-count"/>}
    </Link>
  </nav>;
}

export default function AccountSocial({tab,children}:{tab:Section;children:ReactNode}){
  const crew=tab==='crew';
  return <Screen title={crew?'Crews':tab==='contacts'?'Kontakte':'Termine'} scene={crew?'crew':'rivals'}
    className={'account-social account-'+(crew?'crews':tab)} back="/rivals"
    caption={tab!=='contacts' && <RivalNav current={tab}/>}>
    <div className="account-social-body">{children}</div>
    {tab!=='contacts' && <nav className="rival-more aero-glass" aria-label="Weitere Ziele">
      <Link to="/rivals"><Swords size={17} aria-hidden/>Duellbilanz</Link>
      <Link to="/dna"><Dna size={17} aria-hidden/>Meine DNA</Link>
      <Link to="/leaderboard"><Crown size={17} aria-hidden/>Ranglisten</Link>
    </nav>}
  </Screen>;
}
