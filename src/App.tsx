import { RankingVisit } from './lib/rankingVisit';
import { MenuChatOrb } from './screens/ChatOrb';
import { chatMenu } from './lib/chatPosition';
import { sprintRouteRedirect } from './lib/sprintNavigation';
import { isRecordLoginTarget } from './lib/recordNavigation';
import type { DuelRematch } from './hooks/useDuelRematch';
import type { SprintGuidance } from './street/ui/AccountRaces';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { Wordmark } from './street/ui/Home';
import { legacySprint60, resolveSprintContract } from './lib/legacySprint60';
import { clearSprintCode, freshSprintCode, readSprintCode, sprintCodeStorage } from './lib/sprintCodeReturn';
import { sprintLoginChoice } from './lib/sprintDistance';
import { startNativeAccount } from './lib/nativeAccountStartup';
import { supabase, ensureAccountClient } from './lib/supabaseClient';
import { launchDestination } from './lib/launchDestination';
import { PortraitProvider } from './street/motion/portraitSession';
import { shouldPlayIntro } from './street/motion/settings';
import { mountButtonSounds } from './street/motion/interfaceSound';
import { leaveRaceMenu, mountAnnouncer, warmAnnouncer } from './street/motion/announcer';
import { stopFans } from './street/motion/openingAudio';
import { useRaceMusic } from './hooks/useRaceMusic';
import { configureLobby, mountBackgroundMusic } from './lib/backgroundMusic';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import './styles/routeLoading.css';
// Keep the original stylesheet order independent of the order in which
// race routes are visited. Only their JavaScript is deferred in this step.
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles/raceArcade.css';
import './styles/ghostRun.css';
import HomeScreen from './screens/HomeScreen';
import DashboardScreen from './screens/DashboardScreen';
import './styles/profileY2k.css';
import './styles/profileHub.css';
import WelcomeAuthScreen from './components/auth/WelcomeAuthScreen';
import AuthCallbackScreen from './components/auth/AuthCallbackScreen';
import { AUTH_CALLBACK_PATH, isNativeAuthRuntime } from './lib/authRedirect';
import { hasPendingWebRegistration, forgetWebRegistration } from './lib/pendingRegistration';
import { maybeRunPreviewSmoke } from './lib/nativePreviewSmoke';
import { raceSessionKey } from './lib/authSessionLifetime';
import { useSoloComparison } from './hooks/useSoloComparison';
import { useSupabaseUser } from './hooks/useSupabaseUser';
import LegalScreen from './screens/LegalScreen';
import { legalPages } from './lib/legalPages';

import Nav from './street/ui/Nav';
const AccountRaces = lazy(() => import('./street/ui/AccountRaces').then(m=>({default:m.SprintMenu})));
const AccountRivals = lazy(() => import('./screens/AccountRivals'));
configureLobby('/street/murr-rush.mp3', .21);
const AccountCreator = lazy(() => import('./screens/AccountCreator'));
const AccountDNA = lazy(() => import('./screens/AccountDNA'));
const AccountProfile = lazy(() => import('./screens/AccountProfile'));
const GuestProfile = lazy(() => import('./screens/AccountProfile').then(m=>({default:m.GuestProfile})));
const Intro = lazy(() => import('./street/motion/Intro'));
const Preferences = lazy(() => import('./street/motion/Preferences'));
const Coach = lazy(() => import('./street/motion/Coach'));
const RacePreview = lazy(() => import('./street/ui/RacePreview'));
const Reaction = lazy(() => import('./street/ui/Reaction'));
const StreetRoutesScreen = lazy(() => import('./screens/StreetRoutesScreen'));
const MapScreen = lazy(() => import('./screens/MapScreen'));
const GhostRunScreen = lazy(() => import('./screens/GhostRunScreen'));
const GpsLabScreen = lazy(() => import('./screens/GpsLabScreen'));
const GpsFieldTestScreen = lazy(() => import('./screens/GpsFieldTestScreen'));
const StrideCalibrationScreen = lazy(() => import('./screens/StrideCalibrationScreen'));
const FusionLabScreen = lazy(() => import('./screens/FusionLabScreen'));
const SprintArenaLabScreen = lazy(() => import('./screens/SprintArenaLabScreen'));
const NativeSensorScreen = lazy(() => import('./screens/NativeSensorScreen'));
const AccountHistory = lazy(() => import('./screens/AccountHistory'));
const StatsScreen = lazy(() => import('./screens/StatsScreen'));
const AccountRankings = lazy(() => import('./screens/AccountRankings'));
const LeaderboardScreen = lazy(() => import('./screens/LeaderboardScreen'));
const ProfileScreen = lazy(() => import('./screens/ProfileScreen'));

const GUEST_SESSION_KEY = 'runnit:guest-mode';
const APP_PATHS = new Set(['/', '/home', '/rivals', '/routes', '/routes?create=1', '/races', '/stats', '/stats?view=week', '/map', '/leaderboard', '/profile', '/gps-lab', '/gps-field-test', '/calibration', '/fusion-lab', '/sprint-lab', '/ghost-run']);

/**
 * Guest mode is a local UI preference, NOT a Supabase authentication identity.
 * Database permissions and RPC checks remain authoritative: guests have no
 * permission to create, join or start a race or access private runner records.
 */
function wasGuestModeChosen(): boolean {
  try {
    return window.sessionStorage.getItem(GUEST_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function safeLoginReturnPath(search: string): string {
  const destinations = new URLSearchParams(search).getAll('next');
  if (destinations.length !== 1) return '/home';
  const next = destinations[0];
  // Only restore explicitly listed destinations and public sprint choices. Never carry invite data,
  // arbitrary URLs or query parameters across an authentication boundary.
  if (next && /^\/(?:(?:map|leaderboard)\?|ghost-run\?mode=(?:solo|ghost)&)distance=(?:50|60|100)$/.test(next)) return next;
  if (next && isRecordLoginTarget(next)) return next;
  return next && APP_PATHS.has(next) ? next : '/home';
}

// A blank editor carries no private data. Never forward a course, a run,
// an invitation or arbitrary query parameters through sign-in.
function routeLoginPath(search: string, hash: string) {
  return search === '?create=1' && !hash ? '/login?next=%2Froutes%3Fcreate%3D1' : '/login?next=/routes';
}

function AppLoadingScreen({ message, menu = false }: { message: string; menu?: boolean }) {
  return <>
    <main role="status" aria-live="polite" className="aero-page run-loading" data-menu={menu || undefined}>
      <div className="run-loading-center">
        <Wordmark/>
        <div className="run-loading-track" aria-hidden="true"/>
        <p>{message}</p>
      </div>
    </main>
    {menu && <Nav account loading/>}
  </>;
}

// Keep ordinary menus navigable while their code loads. The auth gate,
// intro, live races and map flows must never inherit this dock.
const loadingMessages = new Map([
  ['/races', 'Sprint wird geladen …'],
  ['/routes', 'Street Routes werden geladen …'],
  ['/rivals', 'Rivalen werden geladen …'],
  ['/leaderboard', 'Rangliste wird geladen …'],
  ['/profile', 'Profil wird geladen …'],
  ['/runner', 'Runner Creator wird geladen …'],
  ['/settings', 'Einstellungen werden geladen …'],
  ['/stats', 'Deine Rennen werden geladen …'],
  ['/dna', 'Runner DNA wird geladen …'],
]);

function loadingMenu(pathname: string, search: string) {
  const query = new URLSearchParams(search);
  if (query.has('run') || (pathname === '/profile' && query.get('classic') === '1')) return;
  if (pathname === '/stats' && (query.get('view') === 'week' || query.get('classic') === '1')) {
    return 'Wochenstatistik wird geladen …';
  }
  return loadingMessages.get(pathname);
}

// React runs this only when the primary Suspense tree has committed.
// Keep the tutorial mounted across routes, but delay its contextual tips.
function RouteReady({onReady}: {onReady: (path:string|null)=>void}) {
  const {pathname} = useLocation();
  useLayoutEffect(()=>{
    onReady(pathname);
    return ()=>onReady(null);
  }, [pathname, onReady]);
  return null;
}

export default function App() {
  const [startup, setStartup] = useState<'checking' | 'paused' | 'ready'>(supabase ? 'ready' : 'checking');
  const gate = useRef<ReturnType<typeof startNativeAccount>>();
  const ready = startup === 'ready';
  useEffect(() => {
    if (ready) return;
    const current = startNativeAccount(ensureAccountClient, setStartup, window, document);
    gate.current = current;
    return () => {
      gate.current = undefined;
      current.dispose();
    };
  }, [ready]);
  if (ready) return <ConnectedApp />;
  if (startup === 'checking') return <AppLoadingScreen message="Anmeldung prüfen …"/>;
  return <main className="runnit-native-auth-safe aero-page st-login st-confirm">
    <div className="aero-wrap">
      <img className="st-brand" src="/street/wordmark.svg" alt="RUNNIT"/>
      <section className="aero-glass st-box" role="alert" aria-labelledby="vault-retry-title">
        <small>RUNNIT · Street Rivals</small>
        <h1 id="vault-retry-title" className="aero-title">Anmeldung pausiert</h1>
        <p>RUNNIT kann deine gespeicherte Anmeldung gerade nicht lesen. Wenn du zur App zurückkehrst, prüfen wir sie erneut.</p>
        <button type="button" className="aero-cta" onClick={()=>void gate.current?.retry()}>
          <RotateCcw size={18} aria-hidden/> Erneut versuchen
        </button>
      </section>
    </div>
  </main>;
}

function ConnectedApp() {
  const [readyRoute, setReadyRoute] = useState<string|null>(null);
  const [sprint, reportSprint] = useState<SprintGuidance>();
  const auth = useSupabaseUser();
  const solo=useSoloComparison(auth.user);
  // Resolve in parallel with auth. Do not mount a race until the contract
  // has been checked. A retry is only available before a race starts.
  const [sprintChecked, setSprintChecked] = useState(() => !legacySprint60(60));
  useEffect(() => {
    if (sprintChecked) return;
    let mounted = true;
    void resolveSprintContract(supabase).then(() => { if (mounted) setSprintChecked(true); });
    return () => { mounted = false; };
  }, [sprintChecked]);
  const location = useLocation();
  const navigate = useNavigate();
  // The route contains no participant, duel or contact identifier. Discard
  // the selection as soon as the plan or this exact login is left.
  const [rematch,selectRematch]=useState<DuelRematch>();
  const planPath='/rivals?tab=contacts&plan=1';
  const atPlan=location.pathname+location.search===planPath;
  useEffect(()=>{
    // Router navigation can commit after the selection. Clear on an actual
    // route or login change, never on the selection render still on /map.
    selectRematch(value=>atPlan && value?.session===auth.user?.sessionSignal ? value : undefined);
  },[atPlan,location.key,auth.user?.sessionSignal]);
  const openRematch=(draft:DuelRematch)=>{
    if(draft.userId!==auth.user?.id || draft.session!==auth.user.sessionSignal ||
       draft.session.aborted || document.visibilityState!=='visible') return;
    selectRematch(draft);
    navigate(planPath);
  };
  // Play the opening once on cold launch. Back navigation and sign-out must
  // not trigger another film if local storage is unavailable.
  const opening = useRef(location.pathname==='/' && !location.search && !location.hash);
  useEffect(()=>{ if (location.pathname!=='/') opening.current=false; },[location.pathname]);
  const [guestAccess, setGuestAccess] = useState(wasGuestModeChosen);
  const previousSignedInId = useRef<string | null>(null);
  const pendingProfileRead = useRef(false);
  const cleanProfile = location.pathname === '/profile' && !location.search && !location.hash;
  useEffect(() => mountBackgroundMusic(), []);
  const signedIn = Boolean(auth.user);
  const streetSound = signedIn || ['/intro','/coach','/runner','/profile','/settings','/home','/races','/leaderboard'].includes(location.pathname);
  const immersive = streetSound && ['/intro','/demo','/start'].includes(location.pathname);
  // Keep the lobby silent through session restoration and the redirect. An
  // auth failure stays on the launch screen, where menu audio is appropriate.
  const pendingLaunch = opening.current && location.pathname==='/' && !location.search && !location.hash && !auth.loadError;
  useRaceMusic(immersive || pendingLaunch ? 'running' : 'menu');
  useEffect(() => streetSound ? mountAnnouncer() : undefined, [streetSound]);
  useEffect(() => streetSound ? mountButtonSounds() : undefined, [streetSound]);
  useEffect(() => {
    const path = location.pathname;
    if (path !== '/home') stopFans();
    if (path !== '/races') leaveRaceMenu();
    if (streetSound && ['/intro','/races','/demo','/settings','/map','/ghost-run','/routes'].includes(path)) warmAnnouncer();
  }, [signedIn, streetSound, location.pathname]);

  // On navigation, do not retain the previous screen's scroll position.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const accountPage = location.pathname === '/login' || location.pathname === '/register';
  // Only a cold, clean launch can resume a code step. Keep the snapshot
  // through a failed vault read. No history state or credentials are restored.
  const [mailSprint, setMailSprint] = useState(() =>
    opening.current && isNativeAuthRuntime() ? readSprintCode(sprintCodeStorage()) : null);
  const codeReturn = !auth.user && !auth.loading && !auth.loadError && mailSprint &&
    freshSprintCode(mailSprint.issuedAt) ? mailSprint : null;
  const openingCode = pendingLaunch && codeReturn;
  const accountEntry = accountPage ? location.key : null;
  const holdForRetry = !auth.user && auth.loadError && opening.current &&
    location.pathname === '/' && !location.search && !location.hash;
  useLayoutEffect(() => {
    if (!isNativeAuthRuntime() || auth.loading) return;
    if (openingCode || holdForRetry) return;
    // Consume once on arrival, or retire the hint on success, cancellation
    // or another account route. Closing the app itself is not cancellation.
    clearSprintCode(sprintCodeStorage());
    setMailSprint(null);
  }, [openingCode, holdForRetry, accountEntry, auth.loading, auth.user?.id]);

  const enterGuestMode = () => {
    // This is only a browsing preference. It never creates an Auth user.
    try { window.sessionStorage.setItem(GUEST_SESSION_KEY, '1'); } catch { /* Safari can restrict storage. */ }
    forgetWebRegistration();
    setGuestAccess(true);
    const sprint = accountPage ? sprintLoginChoice(safeLoginReturnPath(location.search)) : null;
    if (sprint) navigate(sprint.home, { replace: true });
    else navigate('/home');
  };

  const enterApp = () => {
    if (auth.user) {
      navigate('/home');
    } else {
      enterGuestMode();
    }
  };

  useEffect(() => {
    if (auth.loading) return;
    // Only a real signed-in -> signed-out transition returns to the welcome
    // screen. An unauthenticated first launch is not an implicit logout.
    if (previousSignedInId.current && previousSignedInId.current !== auth.user?.id) stopFans();
    // A failed vault read on resume leaves the profile retry available.
    // Remember only whether a confirmed empty retry must still exit to Home.
    const lostSession = (previousSignedInId.current && !auth.user) ||
      (pendingProfileRead.current && cleanProfile && !auth.user);
    pendingProfileRead.current = Boolean(lostSession && cleanProfile && auth.loadError);
    if (lostSession && !pendingProfileRead.current) navigate('/', { replace: true });
    if (auth.user) forgetWebRegistration();
    previousSignedInId.current = auth.user?.id ?? null;
  }, [auth.loading, auth.user?.id, auth.loadError, cleanProfile, navigate]);

  // Arm only on clean guest startup. The smoke waits for the lazy route itself.
  useEffect(() => {
    // A static Vite condition removes the entire simulator module from signed
    // bundles. A runtime check inside the module alone would still ship it.
    if (import.meta.env.VITE_IOS_PREVIEW_SMOKE === 'true' && opening.current && !auth.loading && !auth.user && !auth.loadError && location.pathname === '/' &&
        !location.search && !location.hash && !hasPendingWebRegistration() && !openingCode) {
      maybeRunPreviewSmoke(import.meta.env.VITE_IOS_PREVIEW_SMOKE);
    }
  }, [auth.loading, auth.user, auth.loadError, location.pathname, location.search, location.hash, openingCode]);

  // Public legal pages must work without a completed authentication request.
  if (legalPages && (location.pathname === '/privacy' || location.pathname === '/terms' || location.pathname === '/imprint')) {
    return <LegalScreen pages={legalPages} page={location.pathname === '/privacy' ? 'privacy' : location.pathname === '/terms' ? 'terms' : 'imprint'} />;
  }

  if (auth.loading) {
    return <AppLoadingScreen message="Deine Anmeldung wird geprüft …" />;
  }

  if (location.pathname === AUTH_CALLBACK_PATH) {
    return auth.user ? <Navigate to="/home" replace /> : <AuthCallbackScreen onContinueAsGuest={enterGuestMode} />;
  }
  if (!sprintChecked) return <AppLoadingScreen message="Sprint wird vorbereitet …" />;

  // Installed web apps may relaunch at manifest start_url while the user
  // checks mail. Restore only the non-secret waiting screen, never a session.
  if (!auth.user && location.pathname === '/' && !isNativeAuthRuntime() && hasPendingWebRegistration()) {
    return <Navigate to="/register" replace />;
  }

  // Keep the clean profile route out of GuestProfile on a failed read.
  // Leave recovery URLs, callbacks and legacy account links alone.
  if (auth.loadError && !auth.user && !location.search && !location.hash &&
      (location.pathname === '/' || location.pathname === '/profile')) {
    return <main className="runnit-native-auth-safe aero-page st-login st-confirm">
      <div className="aero-wrap">
        <img className="st-brand" src="/street/wordmark.svg" alt="RUNNIT"/>
        <section className="aero-glass st-box" role="alert" aria-labelledby="session-retry-title">
          <small>RUNNIT · Street Rivals</small>
          <h1 id="session-retry-title" className="aero-title">{auth.logoutConflict?'Anmeldung geändert':'Sitzung nicht geladen'}</h1>
          <p>{auth.logoutConflict?'Die Abmeldung wurde gestoppt. Prüfe zuerst, mit welchem Konto du angemeldet bist.':
            'Prüfe deine Verbindung oder melde dich mit deinem bestehenden Konto an.'}</p>
          <button type="button" className="aero-cta" onClick={auth.retrySession}>
            <RotateCcw size={18} aria-hidden/> {auth.logoutConflict?'Konto prüfen':'Erneut versuchen'}
          </button>
          <Link className="aero-button" to={location.pathname === '/profile' ? '/login?next=%2Fprofile' : '/login'}>Zur Anmeldung</Link>
        </section>
      </div>
    </main>;
  }

  // Dedicated routes for the two intents. Keep the previous
  // /login?mode=signup link supported for existing bookmarks.
  const accountMode = location.pathname === '/register' ||
    new URLSearchParams(location.search).get('mode') === 'signup' ? 'signup' : 'signin';

  if (openingCode) return <Navigate to={openingCode.path} replace />;

  // Never redirect native callbacks, account-recovery URLs or pending registrations.
  const destination = launchDestination(location, {
    loadError:auth.loadError, opening:opening.current, playIntro:shouldPlayIntro,
  });
  if (destination) return <Navigate to={destination} replace />;

  // Authenticated users do not need a second account or login.
  if (auth.user && accountPage) {
    return <Navigate to={safeLoginReturnPath(location.search)} replace />;
  }

  if (!auth.user && accountPage) {
    return (
      <WelcomeAuthScreen
        key={accountMode + ':' + location.key}
        initialMode={accountMode}
        sprintCodeAt={codeReturn && codeReturn.path === location.pathname + location.search + location.hash
          ? codeReturn.issuedAt : undefined}
        returnPath={safeLoginReturnPath(location.search)}
        signInWithProvider={auth.signInWithProvider}
        sendMagicLink={auth.sendMagicLink}
        verifyEmailOtp={auth.verifyEmailOtp}
        signIn={auth.signIn}
        signUp={auth.signUp}
        resendSignupConfirmation={auth.resendSignupConfirmation}
        loadError={auth.loadError}
        retrySession={auth.retrySession}
        onContinueAsGuest={enterGuestMode}
      />
    );
  }

  // Support saved links from the previous app without reopening its UI.
  const menu = new URLSearchParams(location.search);
  const redirect = sprintRouteRedirect(location.pathname, location.search, false);
  if (redirect) return <Navigate to={redirect} replace />;
  const loadingMessage = loadingMenu(location.pathname, location.search);
  return (
    <div className="dark">
      <PortraitProvider owner={auth.user?.id} signal={auth.user?.sessionSignal}>
      <Suspense key={location.pathname} fallback={<AppLoadingScreen message={loadingMessage ?? 'Ansicht wird geladen …'} menu={Boolean(loadingMessage)} />}>
        <RouteReady onReady={setReadyRoute}/>
        <Routes>
          <Route path="/" element={<HomeScreen isSignedIn={Boolean(auth.user)} guestAccess={guestAccess} onStart={enterApp} onContinueAsGuest={enterGuestMode} />} />
          <Route path="/home" element={<DashboardScreen key={raceSessionKey(auth.user)} displayName={auth.user?.displayName} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal} selectSolo={solo.select} />} />
          <Route path="/stats" element={<>
            {auth.user?.sessionSignal && menu.get('view') !== 'week' && menu.get('classic') !== '1'
              ? <AccountHistory key={raceSessionKey(auth.user)} userId={auth.user.id} session={auth.user.sessionSignal} selectSolo={solo.select}/>
              : <StatsScreen key={raceSessionKey(auth.user)} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal} />}
            <Nav userId={auth.user?.id} account/>
          </>} />
          <Route path="/races" element={<>
            <AccountRaces key={raceSessionKey(auth.user)} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal} reportSprint={reportSprint} comparison={solo.comparison}/>
            <Nav userId={auth.user?.id} account/>
          </>} />
          <Route path="/rivals" element={auth.user ? <>
            <AccountRivals rematch={atPlan?rematch:undefined} key={raceSessionKey(auth.user)} userId={auth.user.id} sessionSignal={auth.user.sessionSignal}/>
            <Nav userId={auth.user.id} account/>
          </> : <Navigate to="/login?next=/rivals" replace/>} />
          <Route path="/demo" element={<RacePreview key={raceSessionKey(auth.user)} userId={auth.user?.id}/>} />
          <Route path="/coach" element={<DashboardScreen key={raceSessionKey(auth.user)} displayName={auth.user?.displayName} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal}/>} />
          <Route path="/start" element={<Reaction key={raceSessionKey(auth.user)} userId={auth.user?.id}/>} />
          <Route path="/routes" element={auth.user?.sessionSignal
            ? <StreetRoutesScreen key={raceSessionKey(auth.user)} userId={auth.user.id} beginAccountMutation={auth.beginAccountMutation} sessionSignal={auth.user.sessionSignal} />
            : <Navigate to={auth.user ? '/home' : routeLoginPath(location.search, location.hash)} replace />} />
          <Route path="/map" element={<MapScreen key={raceSessionKey(auth.user)} auth={auth} onRematch={openRematch} selectSolo={solo.select} />} />
          <Route path="/ghost-run" element={<GhostRunScreen key={raceSessionKey(auth.user)} auth={auth} comparison={solo.comparison} selectSolo={solo.select} />} />
          <Route path="/leaderboard" element={<RankingVisit key={raceSessionKey(auth.user)} session={auth.user?.sessionSignal}>
            {menu.get('view') === 'records' || menu.get('classic') === '1'
              ? <LeaderboardScreen key={raceSessionKey(auth.user)} userId={auth.user?.id} displayName={auth.user?.displayName} sessionSignal={auth.user?.sessionSignal} />
              : <AccountRankings key={raceSessionKey(auth.user)} userId={auth.user?.id} sessionSignal={auth.user?.sessionSignal}/>}
            <Nav userId={auth.user?.id} account/>
          </RankingVisit>} />
          <Route path="/intro" element={<Intro key={auth.user?.id ?? 'guest'} userId={auth.user?.id}/>} />
          <Route path="/settings" element={<>
            <main className="aero-page st-settings"><div className="aero-wrap st-stack">
              <header className="st-sign"><Link to="/profile" className="aero-glass sr-icon" aria-label="Zum Profil"><ArrowLeft/></Link><Wordmark/></header>
              <Preferences key={raceSessionKey(auth.user)} userId={auth.user?.id}/>
            </div></main>
            <Nav userId={auth.user?.id} account/>
          </>} />
          <Route path="/runner" element={<>
            <AccountCreator key={raceSessionKey(auth.user)} auth={auth}/>
            <Nav userId={auth.user?.id} account/>
          </>} />
          <Route path="/dna" element={auth.user ? <>
            <AccountDNA key={raceSessionKey(auth.user)} userId={auth.user.id} name={auth.user.displayName || 'Runner'} sessionSignal={auth.user.sessionSignal}/>
            <Nav userId={auth.user.id} account/>
          </> : <Navigate to="/home" replace/>} />
          <Route path="/profile" element={new URLSearchParams(location.search).get('classic') !== '1' ? <>
            {auth.user ? <AccountProfile key={raceSessionKey(auth.user)} userId={auth.user.id} name={auth.user.displayName || 'Runner'}
              sessionSignal={auth.user.sessionSignal} signOut={auth.signOut}/> : <GuestProfile/>}
            <Nav userId={auth.user?.id} account/>
          </> : <ProfileScreen key={raceSessionKey(auth.user)} auth={auth} />} />
          <Route path="/gps-lab" element={<GpsLabScreen key={raceSessionKey(auth.user)} walkingCalibration={auth.user?.walkingCalibration} />} />
          <Route path="/gps-field-test" element={<GpsFieldTestScreen />} />
          {isNativeAuthRuntime() && <Route path="/native-sensors" element={<NativeSensorScreen />} />}
          <Route path="/calibration" element={<StrideCalibrationScreen key={raceSessionKey(auth.user)} auth={auth} />} />
          <Route path="/fusion-lab" element={<FusionLabScreen />} />
          <Route path="/sprint-lab" element={<SprintArenaLabScreen key={raceSessionKey(auth.user)} userId={auth.user?.id} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      {auth.user?.sessionSignal && readyRoute===location.pathname && chatMenu(location.pathname,menu) &&
        <MenuChatOrb key={raceSessionKey(auth.user)} userId={auth.user.id} session={auth.user.sessionSignal}/>}
      </PortraitProvider>
      {!(location.pathname==='/routes' && new URLSearchParams(location.search).has('run')) && ['/races','/coach','/home','/routes','/rivals','/leaderboard','/profile','/runner'].includes(location.pathname) &&
        <Suspense fallback={null}><Coach hintsReady={readyRoute===location.pathname} sprint={sprint} key={raceSessionKey(auth.user)} userId={auth.user?.id}/></Suspense>}
    </div>
  );
}
